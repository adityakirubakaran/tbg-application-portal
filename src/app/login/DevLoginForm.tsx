"use client";

import { useActionState } from "react";
import { devLogin, type DevLoginState } from "@/server/auth-actions";
import { SubmitButton } from "@/components/ui/client";

const DEMO = [
  { email: "admin@berkeley.edu", label: "Admin" },
  { email: "reviewer1@berkeley.edu", label: "Reviewer" },
  { email: "oski@berkeley.edu", label: "Applicant" },
];

export function DevLoginForm({ next }: { next: string }) {
  const [state, action] = useActionState<DevLoginState, FormData>(devLogin, {});
  return (
    <div className="mt-8 rounded-xl border border-dashed border-amber-300 bg-amber-50/60 p-4">
      <p className="text-xs font-bold uppercase tracking-wider text-amber-800">Local development login</p>
      <p className="mt-1 text-[13px] text-amber-900/80">Disabled automatically in production. Any @berkeley.edu email works.</p>
      <form action={action} className="mt-3 space-y-2">
        <input type="hidden" name="next" value={next} />
        <input name="email" type="email" required placeholder="you@berkeley.edu" className="input" autoComplete="off" />
        {state.error ? <p className="text-[13px] font-medium text-red-600">{state.error}</p> : null}
        <SubmitButton className="w-full" pendingLabel="Signing in…">Sign in (dev)</SubmitButton>
      </form>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {DEMO.map((d) => (
          <form key={d.email} action={action}>
            <input type="hidden" name="next" value={next} />
            <input type="hidden" name="email" value={d.email} />
            <button className="rounded-md bg-white px-2 py-1 text-xs font-semibold text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100">
              {d.label}
            </button>
          </form>
        ))}
      </div>
    </div>
  );
}
