import Image from "next/image";
import Link from "next/link";

export function Logo({ href = "/", size = "md", label = true }: { href?: string; size?: "sm" | "md" | "lg"; label?: boolean }) {
  const w = size === "lg" ? 112 : size === "sm" ? 56 : 72;
  return (
    <Link href={href} className="flex items-center gap-3">
      <Image src="/brand/tbg-logo-white.png" alt="The Berkeley Group" width={w} height={Math.round(w * 0.6)} priority />
      {label ? (
        <span className="hidden border-l border-white/25 pl-3 text-[11px] font-semibold uppercase leading-tight tracking-[0.16em] text-white/80 sm:block">
          Application
          <br />
          Portal
        </span>
      ) : null}
    </Link>
  );
}
