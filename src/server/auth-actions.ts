"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { homeFor } from "@/lib/auth/dal";
import { LoginError, upsertUserForLogin } from "@/lib/auth/login";
import { createSession, destroyCurrentSession } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { isBerkeleyEmail } from "@/lib/constants";
import { env } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/utils";

export async function signOut() {
  await destroyCurrentSession();
  redirect("/login");
}

export type DevLoginState = { error?: string };

/** Development-only sign-in. Hard-disabled in production builds (see env.devLoginEnabled). */
export async function devLogin(_prev: DevLoginState, formData: FormData): Promise<DevLoginState> {
  if (!env.devLoginEnabled) return { error: "Dev login is disabled." };
  if (!rateLimit(`devlogin:${await clientIp()}`, 30, 60_000)) return { error: "Too many attempts. Wait a minute." };

  const parsed = z
    .object({ email: z.string().trim().toLowerCase().max(254), next: z.string().max(512).optional() })
    .safeParse({ email: formData.get("email"), next: formData.get("next") ?? undefined });
  if (!parsed.success || !isBerkeleyEmail(parsed.data.email)) return { error: "Use an @berkeley.edu email address." };

  let destination: string;
  try {
    const user = await upsertUserForLogin({ email: parsed.data.email });
    await createSession(user.id, (await headers()).get("user-agent"));
    await audit(user.id, "auth.dev_login", { type: "user", id: user.id });
    destination = safeNextPath(parsed.data.next, homeFor(user.role));
  } catch (err) {
    if (err instanceof LoginError) return { error: err.message };
    throw err;
  }
  redirect(destination);
}
