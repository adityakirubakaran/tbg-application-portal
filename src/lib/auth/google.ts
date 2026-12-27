import "server-only";
import { Google } from "arctic";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/constants";
import { env } from "@/lib/env";

export function googleClient() {
  if (!env.googleEnabled) throw new Error("Google OAuth is not configured");
  return new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, `${env.APP_URL}/api/auth/google/callback`);
}

export type GoogleIdClaims = {
  iss: string;
  aud: string;
  exp: number;
  sub: string;
  email?: string;
  email_verified?: boolean;
  hd?: string;
  name?: string;
};

/**
 * The ID token arrives directly from Google's token endpoint over TLS in exchange for our client
 * secret + PKCE verifier, so per OIDC Core §3.1.3.7 we validate claims rather than the signature.
 * The hosted-domain (hd) claim is what proves this is a Berkeley-managed Google account.
 */
export function verifyGoogleClaims(claims: GoogleIdClaims): { email: string; sub: string; name: string | null } {
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("bad iss");
  if (claims.aud !== env.GOOGLE_CLIENT_ID) throw new Error("bad aud");
  if (!claims.exp || claims.exp * 1000 < Date.now()) throw new Error("expired");
  if (claims.email_verified !== true) throw new Error("email not verified");
  if (claims.hd !== ALLOWED_EMAIL_DOMAIN) throw new Error("not a berkeley.edu account");
  if (!claims.email || !claims.sub) throw new Error("missing claims");
  return { email: claims.email.toLowerCase(), sub: claims.sub, name: claims.name ?? null };
}
