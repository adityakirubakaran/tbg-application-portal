import "server-only";
import { audit } from "@/lib/audit";
import { isBerkeleyEmail } from "@/lib/constants";
import { anonCode } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

export class LoginError extends Error {}

/**
 * Find or create the account for a verified @berkeley.edu identity.
 * Reviewers/admins are pre-provisioned by email, so their first login simply claims that row.
 */
export async function upsertUserForLogin(input: { email: string; name?: string | null; googleSub?: string | null }) {
  const email = input.email.trim().toLowerCase();
  if (!isBerkeleyEmail(email)) throw new LoginError("Only @berkeley.edu accounts can sign in.");

  // ADMIN_EMAILS only bootstraps: it applies when the account is first created, or as a recovery
  // path when there is no active admin at all. After that, roles change only through admin actions.
  const listed = env.adminEmails.has(email);
  const existing = await db.user.findUnique({ where: { email } });
  const bootstrapAdmin =
    listed && (!existing || (await db.user.count({ where: { role: "ADMIN", disabled: false } })) === 0);

  if (existing) {
    if (existing.disabled) throw new LoginError("This account has been disabled. Contact a TBG admin.");
    if (input.googleSub && existing.googleSub && existing.googleSub !== input.googleSub) {
      throw new LoginError("This email is linked to a different Google account.");
    }
    const user = await db.user.update({
      where: { id: existing.id },
      data: {
        lastLoginAt: new Date(),
        name: existing.name ?? input.name ?? null,
        googleSub: existing.googleSub ?? input.googleSub ?? null,
        ...(bootstrapAdmin && existing.role !== "ADMIN" ? { role: "ADMIN" as const } : {}),
      },
    });
    if (bootstrapAdmin && existing.role !== "ADMIN") {
      await audit(user.id, "user.bootstrap_admin", { type: "user", id: user.id });
    }
    return user;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const user = await db.user.create({
        data: {
          email,
          name: input.name ?? null,
          googleSub: input.googleSub ?? null,
          role: bootstrapAdmin ? "ADMIN" : "APPLICANT",
          anonCode: anonCode(),
          lastLoginAt: new Date(),
        },
      });
      await audit(user.id, "user.created_on_login", { type: "user", id: user.id });
      return user;
    } catch (err: unknown) {
      // Retry only on anonCode collision; a concurrent create for the same email falls through to lookup.
      const code = (err as { code?: string }).code;
      if (code !== "P2002") throw err;
      const raced = await db.user.findUnique({ where: { email } });
      if (raced) return raced;
    }
  }
  throw new LoginError("Could not create account. Please try again.");
}
