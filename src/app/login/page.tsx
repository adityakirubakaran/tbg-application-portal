import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/shell/Logo";
import { Notice } from "@/components/ui";
import { getCurrentUser, homeFor } from "@/lib/auth/dal";
import { env } from "@/lib/env";
import { safeNextPath } from "@/lib/utils";
import { DevLoginForm } from "./DevLoginForm";

export const metadata: Metadata = { title: "Sign in" };

// Fixed messages only — never reflect query-string text into the page.
const ERRORS: Record<string, string> = {
  domain: "Only @berkeley.edu Google accounts can sign in. Switch to your Berkeley account and try again.",
  state: "Your sign-in session expired. Please try again.",
  oauth: "Google sign-in failed. Please try again.",
  disabled: "This account has been disabled. Contact a TBG admin.",
  linked: "That email is linked to a different Google account. Contact a TBG admin.",
  rate: "Too many sign-in attempts. Please wait a minute.",
  config: "Google sign-in isn't configured yet.",
};

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = safeNextPath(typeof sp.next === "string" ? sp.next : null, "");
  const user = await getCurrentUser();
  if (user) redirect(next || homeFor(user.role));

  const errorKey = typeof sp.error === "string" ? sp.error : "";
  const googleHref = `/api/auth/google${next ? `?next=${encodeURIComponent(next)}` : ""}`;

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden bg-navy-900 p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -right-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-navy-700/60 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 h-[26rem] w-[26rem] rounded-full bg-navy-600/30 blur-3xl" />
        <div className="relative">
          <Logo size="lg" />
        </div>
        <div className="relative max-w-md">
          <p className="eyebrow !text-navy-300">The Berkeley Group</p>
          <h1 className="mt-3 text-4xl font-bold leading-[1.1] tracking-tight">
            Consulting for the social sector, built by Berkeley students.
          </h1>
          <p className="mt-4 text-[15px] leading-relaxed text-white/70">
            Sign in with your Berkeley Google account to express interest, apply, and track your application — all in one place.
          </p>
        </div>
        <p className="relative text-xs text-white/40">© {new Date().getFullYear()} The Berkeley Group at UC Berkeley</p>
      </section>

      <section className="flex flex-col">
        <div className="bg-navy-900 px-6 py-4 lg:hidden">
          <Logo size="sm" />
        </div>
        <div className="flex flex-1 items-center justify-center px-6 py-12">
          <div className="w-full max-w-sm">
            <h2 className="text-2xl font-bold tracking-tight text-navy-950">Sign in</h2>
            <p className="mt-1.5 text-[15px] text-zinc-600">Use your <strong>@berkeley.edu</strong> account. New here? Signing in creates your account.</p>

            {errorKey && ERRORS[errorKey] ? (
              <div className="mt-5">
                <Notice tone="red">{ERRORS[errorKey]}</Notice>
              </div>
            ) : null}

            <div className="mt-6">
              {env.googleEnabled ? (
                <a
                  href={googleHref}
                  className="flex h-12 w-full items-center justify-center gap-3 rounded-lg border border-zinc-300 bg-white text-[15px] font-semibold text-zinc-800 shadow-xs transition hover:border-zinc-400 hover:bg-zinc-50"
                >
                  <GoogleMark />
                  Continue with Berkeley Google
                </a>
              ) : (
                <Notice tone="amber">
                  Google sign-in isn&apos;t configured. Set <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code>.
                </Notice>
              )}
            </div>

            {env.devLoginEnabled ? <DevLoginForm next={next} /> : null}

            <p className="mt-8 text-xs leading-relaxed text-zinc-500">
              We only use your Berkeley email to identify you and keep your interest form, application, and decisions together.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}
