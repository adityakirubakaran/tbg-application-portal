"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/dal";
import { destroyAllSessionsForUser } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { isBerkeleyEmail } from "@/lib/constants";
import { anonCode } from "@/lib/crypto";
import { db } from "@/lib/db";

export type UserResult = { ok?: boolean; error?: string; message?: string };
const role = z.enum(["APPLICANT", "REVIEWER", "ADMIN"]);

/** Pre-provision (or promote) a Berkeley account. The person claims it the first time they sign in. */
export async function addTeamMember(_prev: UserResult, formData: FormData): Promise<UserResult> {
  const admin = await requireRole("ADMIN");
  const raw = String(formData.get("emails") ?? "");
  const r = role.safeParse(formData.get("role"));
  if (!r.success || r.data === "APPLICANT") return { error: "Choose Reviewer or Admin" };

  const emails = Array.from(new Set(raw.split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean))).slice(0, 200);
  if (!emails.length) return { error: "Enter at least one email" };
  const bad = emails.filter((e) => !isBerkeleyEmail(e));
  if (bad.length) return { error: `Not @berkeley.edu: ${bad.slice(0, 5).join(", ")}` };

  let created = 0;
  let updated = 0;
  for (const email of emails) {
    const existing = await db.user.findUnique({ where: { email } });
    if (existing) {
      if (existing.id === admin.id && r.data !== "ADMIN") continue;
      if (existing.role !== r.data) {
        await db.user.update({ where: { id: existing.id }, data: { role: r.data, disabled: false } });
        updated++;
      }
    } else {
      await db.user.create({ data: { email, role: r.data, anonCode: anonCode() } });
      created++;
    }
  }
  await audit(admin.id, "user.add_team", null, { role: r.data, emails, created, updated });
  revalidatePath("/admin/users");
  return { ok: true, message: `Added ${created} new and updated ${updated} existing account(s) as ${r.data.toLowerCase()}s.` };
}

export async function changeRole(userId: string, newRole: string): Promise<UserResult> {
  const admin = await requireRole("ADMIN");
  const r = role.safeParse(newRole);
  if (!r.success || !/^[a-z0-9]{10,40}$/.test(userId)) return { error: "Invalid request" };
  if (userId === admin.id) return { error: "You can't change your own role." };

  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "User not found" };
  if (target.role === "ADMIN" && r.data !== "ADMIN") {
    const admins = await db.user.count({ where: { role: "ADMIN", disabled: false } });
    if (admins <= 1) return { error: "There must be at least one admin." };
  }
  await db.user.update({ where: { id: userId }, data: { role: r.data } });
  // Force re-authentication so no session keeps stale privileges in any cached view.
  await destroyAllSessionsForUser(userId);
  await audit(admin.id, "user.change_role", { type: "user", id: userId }, { from: target.role, to: r.data });
  revalidatePath("/admin/users");
  return { ok: true, message: "Role updated" };
}

export async function setDisabled(userId: string, disabled: boolean): Promise<UserResult> {
  const admin = await requireRole("ADMIN");
  if (!/^[a-z0-9]{10,40}$/.test(userId)) return { error: "Invalid request" };
  if (userId === admin.id) return { error: "You can't disable yourself." };
  const target = await db.user.findUnique({ where: { id: userId } });
  if (!target) return { error: "User not found" };
  if (disabled && target.role === "ADMIN") {
    const admins = await db.user.count({ where: { role: "ADMIN", disabled: false } });
    if (admins <= 1) return { error: "There must be at least one active admin." };
  }
  await db.user.update({ where: { id: userId }, data: { disabled } });
  if (disabled) await destroyAllSessionsForUser(userId);
  await audit(admin.id, disabled ? "user.disable" : "user.enable", { type: "user", id: userId });
  revalidatePath("/admin/users");
  return { ok: true };
}
