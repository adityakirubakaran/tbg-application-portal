import { decodeIdToken } from "arctic";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { homeFor } from "@/lib/auth/dal";
import { googleClient, verifyGoogleClaims, type GoogleIdClaims } from "@/lib/auth/google";
import { LoginError, upsertUserForLogin } from "@/lib/auth/login";
import { createSession } from "@/lib/auth/session";
import { audit } from "@/lib/audit";
import { safeEqual } from "@/lib/crypto";
import { env } from "@/lib/env";
import { safeNextPath } from "@/lib/utils";

function fail(code: string) {
  return NextResponse.redirect(new URL(`/login?error=${code}`, env.APP_URL));
}

export async function GET(request: NextRequest) {
  const jar = await cookies();
  const storedState = jar.get("oauth_state")?.value;
  const verifier = jar.get("oauth_verifier")?.value;
  const next = jar.get("oauth_next")?.value;
  jar.delete("oauth_state");
  jar.delete("oauth_verifier");
  jar.delete("oauth_next");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  if (!code || !state || !storedState || !verifier || !safeEqual(state, storedState)) return fail("state");

  let identity: { email: string; sub: string; name: string | null };
  try {
    const tokens = await googleClient().validateAuthorizationCode(code, verifier);
    identity = verifyGoogleClaims(decodeIdToken(tokens.idToken()) as GoogleIdClaims);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    return fail(msg.includes("berkeley") ? "domain" : "oauth");
  }

  try {
    const user = await upsertUserForLogin({ email: identity.email, name: identity.name, googleSub: identity.sub });
    await createSession(user.id, request.headers.get("user-agent"));
    await audit(user.id, "auth.google_login", { type: "user", id: user.id });
    return NextResponse.redirect(new URL(safeNextPath(next, homeFor(user.role)), env.APP_URL));
  } catch (err) {
    if (err instanceof LoginError) {
      if (err.message.includes("disabled")) return fail("disabled");
      if (err.message.includes("different Google")) return fail("linked");
      return fail("domain");
    }
    console.error("login failed", err);
    return fail("oauth");
  }
}
