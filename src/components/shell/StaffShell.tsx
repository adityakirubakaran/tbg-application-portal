import type { ReactNode } from "react";
import type { CurrentUser } from "@/lib/auth/dal";
import { ROLE_LABELS } from "@/lib/constants";
import { signOut } from "@/server/auth-actions";
import { NavLink } from "@/components/ui/client";
import { Logo } from "./Logo";

export type NavItem = { href: string; label: string; exact?: boolean; icon?: ReactNode };

export function StaffShell({ user, nav, children }: { user: CurrentUser; nav: NavItem[]; children: ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-navy-900 text-white lg:flex">
        <div className="px-6 pb-6 pt-7">
          <Logo href={nav[0]?.href ?? "/"} />
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {nav.map((item) => (
            <NavLink
              key={item.href}
              href={item.href}
              exact={item.exact}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] font-medium text-white/70 transition hover:bg-white/5 hover:text-white"
              activeClassName="!bg-white/10 !text-white"
            >
              <span className="text-white/60 [&>svg]:h-[18px] [&>svg]:w-[18px]">{item.icon}</span>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <UserFooter user={user} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex items-center justify-between gap-4 bg-navy-900 px-4 py-3 lg:hidden">
          <Logo href={nav[0]?.href ?? "/"} size="sm" label={false} />
          <nav className="flex gap-1 overflow-x-auto">
            {nav.map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                exact={item.exact}
                className="whitespace-nowrap rounded-md px-2.5 py-1.5 text-[13px] font-medium text-white/70"
                activeClassName="!bg-white/10 !text-white"
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}

function UserFooter({ user }: { user: CurrentUser }) {
  return (
    <div className="border-t border-white/10 p-4">
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-sm font-bold uppercase">
          {(user.name ?? user.email).slice(0, 1)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">{user.name ?? user.email.split("@")[0]}</div>
          <div className="truncate text-[12px] text-white/50">{ROLE_LABELS[user.role]} · {user.email}</div>
        </div>
      </div>
      <form action={signOut} className="mt-3">
        <button className="w-full rounded-lg border border-white/15 px-3 py-1.5 text-[13px] font-medium text-white/80 transition hover:bg-white/5 hover:text-white">
          Sign out
        </button>
      </form>
    </div>
  );
}
