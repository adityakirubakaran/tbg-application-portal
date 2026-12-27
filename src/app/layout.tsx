import type { Metadata } from "next";
import { Montserrat } from "next/font/google";
import { headers } from "next/headers";
import "./globals.css";

// Self-hosted at build time; only used if Proxima Nova isn't available.
const fallback = Montserrat({ subsets: ["latin"], variable: "--font-fallback", display: "swap" });

export const metadata: Metadata = {
  title: { default: "TBG Application Portal", template: "%s · TBG Portal" },
  description: "Apply to The Berkeley Group — UC Berkeley's student-run social impact consulting organization.",
  robots: { index: false, follow: false },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Reading request headers keeps every page dynamically rendered so the CSP nonce applies.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const kit = process.env.NEXT_PUBLIC_ADOBE_FONTS_KIT_ID;
  return (
    <html lang="en" className={`${fallback.variable} h-full`}>
      <head>
        {kit && /^[a-z0-9]{5,12}$/.test(kit) ? (
          <link rel="stylesheet" href={`https://use.typekit.net/${kit}.css`} nonce={nonce} />
        ) : null}
      </head>
      <body className="min-h-full font-sans">{children}</body>
    </html>
  );
}
