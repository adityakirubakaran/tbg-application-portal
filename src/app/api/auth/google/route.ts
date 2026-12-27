import { generateCodeVerifier, generateState } from "arctic";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { googleClient } from "@/lib/auth/google";
import { env } from "@/lib/env";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { safeNextPath } from "@/lib/utils";

const secure = env.APP_URL.startsWith("https://");

export async function GET(request: NextRequest) {
  if (!env.googleEnabled) return NextResponse.redirect(new URL("/login?error=config", env.APP_URL));
  if (!rateLimit(`oauth:${await clientIp()}`, 20, 60_000)) {
    return NextResponse.redirect(new URL("/login?error=rate", env.APP_URL));
  }

  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const url = googleClient().createAuthorizationURL(state, codeVerifier, ["openid", "email", "profile"]);
  // hd is only a UI hint for Google's account chooser; the callback re-verifies the hd claim.
  url.searchParams.set("hd", "berkeley.edu");
  url.searchParams.set("prompt", "select_account");

  const jar = await cookies();
  const opts = { httpOnly: true, secure, sameSite: "lax" as const, path: "/", maxAge: 600 };
  jar.set("oauth_state", state, opts);
  jar.set("oauth_verifier", codeVerifier, opts);
  jar.set("oauth_next", safeNextPath(request.nextUrl.searchParams.get("next"), ""), opts);

  return NextResponse.redirect(url);
}
