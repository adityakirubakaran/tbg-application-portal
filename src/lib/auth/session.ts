import "server-only";
import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_TTL_MS } from "@/lib/constants";
import { randomToken, sha256Hex } from "@/lib/crypto";
import { db } from "@/lib/db";
import { env } from "@/lib/env";

const secureCookies = env.APP_URL.startsWith("https://");
/** __Host- prefix pins the cookie to this exact origin (Secure, Path=/, no Domain). */
export const sessionCookieName = secureCookies ? `__Host-${SESSION_COOKIE}` : SESSION_COOKIE;

export async function createSession(userId: string, userAgent?: string | null) {
  const token = randomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.session.create({
    data: { id: sha256Hex(token), userId, expiresAt, userAgent: userAgent?.slice(0, 300) ?? null },
  });
  const jar = await cookies();
  jar.set(sessionCookieName, token, {
    httpOnly: true,
    secure: secureCookies,
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function readSessionToken(): Promise<string | null> {
  const jar = await cookies();
  const token = jar.get(sessionCookieName)?.value;
  if (!token || token.length > 100 || !/^[A-Za-z0-9_-]+$/.test(token)) return null;
  return token;
}

export async function validateSessionToken(token: string) {
  const session = await db.session.findUnique({
    where: { id: sha256Hex(token) },
    include: { user: true },
  });
  if (!session) return null;
  if (session.expiresAt.getTime() <= Date.now() || session.user.disabled) {
    await db.session.delete({ where: { id: session.id } }).catch(() => {});
    return null;
  }
  return session;
}

export async function destroyCurrentSession() {
  const token = await readSessionToken();
  if (token) await db.session.deleteMany({ where: { id: sha256Hex(token) } });
  const jar = await cookies();
  jar.delete(sessionCookieName);
}

export async function destroyAllSessionsForUser(userId: string) {
  await db.session.deleteMany({ where: { userId } });
}
