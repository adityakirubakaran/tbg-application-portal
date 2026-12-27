import Link from "next/link";
import type { CurrentUser } from "@/lib/auth/dal";
import { signOut } from "@/server/auth-actions";
import { Logo } from "./Logo";

export function ApplicantHeader({ user }: { user: CurrentUser | null }) {
  return (
    <header className="bg-navy-900">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
        <Logo href={user ? "/dashboard" : "/"} />
        {user ? (
          <div className="flex items-center gap-3 text-sm">
            <Link href="/dashboard" className="hidden font-medium text-white/80 hover:text-white sm:block">
              My applications
            </Link>
            <span className="hidden text-white/30 sm:block">|</span>
            <span className="hidden max-w-[220px] truncate text-white/60 md:block">{user.email}</span>
            <form action={signOut}>
              <button className="rounded-lg border border-white/20 px-3 py-1.5 text-[13px] font-medium text-white/90 hover:bg-white/10">
                Sign out
              </button>
            </form>
          </div>
        ) : null}
      </div>
    </header>
  );
}
