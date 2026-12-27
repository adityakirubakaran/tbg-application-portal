"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { detectText } from "@/lib/gptzero";
import { rateLimit } from "@/lib/rate-limit";
import { SETTING_KEYS, deleteSetting, getGptZeroKey, setGptZeroKey, setSetting } from "@/lib/settings";

export type SettingsResult = { ok?: boolean; error?: string; message?: string };

export async function saveGeneralSettings(_prev: SettingsResult, formData: FormData): Promise<SettingsResult> {
  const admin = await requireRole("ADMIN");
  const p = z
    .object({
      semester: z.string().trim().max(60),
      aiAutoCheck: z.boolean(),
      aiMinChars: z.coerce.number().int().min(50).max(5000),
    })
    .safeParse({
      semester: formData.get("semester") ?? "",
      aiAutoCheck: formData.get("aiAutoCheck") === "on",
      aiMinChars: formData.get("aiMinChars") ?? 250,
    });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Invalid settings" };
  await setSetting(SETTING_KEYS.semester, p.data.semester, admin.id);
  await setSetting(SETTING_KEYS.aiAutoCheck, String(p.data.aiAutoCheck), admin.id);
  await setSetting(SETTING_KEYS.aiMinChars, String(p.data.aiMinChars), admin.id);
  await audit(admin.id, "settings.update", null, p.data);
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Settings saved" };
}

export async function saveGptZeroKey(_prev: SettingsResult, formData: FormData): Promise<SettingsResult> {
  const admin = await requireRole("ADMIN");
  const key = String(formData.get("apiKey") ?? "").trim();
  if (key.length < 10 || key.length > 200 || !/^[\x21-\x7e]+$/.test(key)) return { error: "That doesn't look like a valid API key" };
  await setGptZeroKey(key, admin.id);
  // Never log the key itself — only that it changed and its last 4 chars.
  await audit(admin.id, "settings.gptzero_key_set", null, { hint: key.slice(-4) });
  revalidatePath("/admin", "layout");
  return { ok: true, message: "GPTZero key saved (encrypted)." };
}

export async function removeGptZeroKey(): Promise<SettingsResult> {
  const admin = await requireRole("ADMIN");
  await deleteSetting(SETTING_KEYS.gptzeroKey);
  await audit(admin.id, "settings.gptzero_key_removed");
  revalidatePath("/admin", "layout");
  return { ok: true, message: "Key removed" };
}

export async function testGptZeroKey(): Promise<SettingsResult> {
  const admin = await requireRole("ADMIN");
  if (!rateLimit(`gptzero-test:${admin.id}`, 5, 60_000)) return { error: "Too many tests — wait a minute." };
  const key = await getGptZeroKey();
  if (!key) return { error: "No key saved" };
  const r = await detectText(
    key,
    "The Berkeley Group is a student-run consulting organization at UC Berkeley that partners with nonprofits and social enterprises. Each semester, teams of students work with a client to scope a project, research the problem, and deliver recommendations that help the organization grow its impact in the community.",
  );
  if (!r.ok) return { error: r.error };
  return { ok: true, message: `Key works. Sample text scored ${r.aiProbability !== null ? Math.round(r.aiProbability * 100) + "% AI" : "OK"}.` };
}
