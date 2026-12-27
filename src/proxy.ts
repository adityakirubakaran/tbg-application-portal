import { NextResponse, type NextRequest } from "next/server";

/**
 * Runs before every page request:
 *  1. Generates a per-request CSP nonce (Next.js applies it to its own scripts automatically).
 *  2. Rejects cross-origin state-changing requests (defence in depth on top of Server Actions' own Origin check).
 */
export function proxy(request: NextRequest) {
  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const origin = request.headers.get("origin");
    const expected = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    let originHost: string | null = null;
    try {
      originHost = origin ? new URL(origin).host : null;
    } catch {
      originHost = null;
    }
    if (!originHost || !expected || originHost !== expected) {
      return new NextResponse("Forbidden", { status: 403 });
    }
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV === "development";
  const kit = process.env.NEXT_PUBLIC_ADOBE_FONTS_KIT_ID;
  const typekitStyle = kit ? " https://use.typekit.net https://p.typekit.net" : "";
  const typekitFont = kit ? " https://use.typekit.net" : "";

  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    // Inline style attributes are needed by React; scripts remain nonce-locked.
    `style-src 'self' 'unsafe-inline'${typekitStyle}`,
    "img-src 'self' blob: data:",
    `font-src 'self'${typekitFont}`,
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|brand/).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
