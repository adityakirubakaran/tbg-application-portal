import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/client";
import { readSessionToken, validateSessionToken } from "./session";

export type CurrentUser = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  anonCode: string;
};

/** Data Access Layer entry point: resolves the signed-in user once per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = await readSessionToken();
  if (!token) return null;
  const session = await validateSessionToken(token);
  if (!session) return null;
  const { id, email, name, role, anonCode } = session.user;
  return { id, email, name, role, anonCode };
});

export async function requireUser(nextPath?: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(nextPath ? `/login?next=${encodeURIComponent(nextPath)}` : "/login");
  return user;
}

/**
 * Role gate for pages, Server Actions and Route Handlers.
 * Unauthorized roles get a 404 so we don't reveal which admin routes exist.
 */
export async function requireRole(...roles: Role[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) notFound();
  return user;
}

export function homeFor(role: Role): string {
  if (role === "ADMIN") return "/admin";
  if (role === "REVIEWER") return "/review";
  return "/dashboard";
}
