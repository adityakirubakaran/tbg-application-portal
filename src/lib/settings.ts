import "server-only";
import { db } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";

export const SETTING_KEYS = {
  semester: "semester",
  gptzeroKey: "gptzero_api_key",
  aiAutoCheck: "ai_auto_check",
  aiMinChars: "ai_min_chars",
} as const;

export async function getSetting(key: string): Promise<string | null> {
  const row = await db.setting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string, actorId: string) {
  await db.setting.upsert({
    where: { key },
    create: { key, value, updatedById: actorId },
    update: { value, updatedById: actorId },
  });
}

export async function deleteSetting(key: string) {
  await db.setting.deleteMany({ where: { key } });
}

export async function getGptZeroKey(): Promise<string | null> {
  const enc = await getSetting(SETTING_KEYS.gptzeroKey);
  return enc ? decryptSecret(enc) : null;
}

export async function setGptZeroKey(apiKey: string, actorId: string) {
  await setSetting(SETTING_KEYS.gptzeroKey, encryptSecret(apiKey), actorId);
}

export async function getPortalSettings() {
  const rows = await db.setting.findMany();
  const map = new Map(rows.map((r) => [r.key, r]));
  const keyRow = map.get(SETTING_KEYS.gptzeroKey);
  const key = keyRow ? decryptSecret(keyRow.value) : null;
  return {
    semester: map.get(SETTING_KEYS.semester)?.value ?? "",
    gptzeroConfigured: Boolean(key),
    gptzeroKeyHint: key ? `••••${key.slice(-4)}` : null,
    gptzeroUpdatedAt: keyRow?.updatedAt ?? null,
    aiAutoCheck: (map.get(SETTING_KEYS.aiAutoCheck)?.value ?? "true") === "true",
    aiMinChars: Number(map.get(SETTING_KEYS.aiMinChars)?.value ?? 250) || 250,
  };
}
