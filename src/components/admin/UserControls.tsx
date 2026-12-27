"use client";

import { useRouter } from "next/navigation";
import { useActionState, useTransition } from "react";
import { Card, Field, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { addTeamMember, changeRole, setDisabled, type UserResult } from "@/server/user-actions";

export function AddTeamForm() {
  const [state, action] = useActionState<UserResult, FormData>(addTeamMember, {});
  return (
    <Card className="h-fit p-5">
      <h2 className="font-bold text-navy-950">Add team members</h2>
      <form action={action} className="mt-4 space-y-4">
        {state.error ? <Notice tone="red">{state.error}</Notice> : null}
        {state.ok ? <Notice tone="green">{state.message}</Notice> : null}
        <Field label="Berkeley emails" htmlFor="emails" hint="One per line, or separated by commas.">
          <textarea id="emails" name="emails" rows={4} required className="input font-mono text-sm" placeholder={"oski@berkeley.edu\ngolden.bear@berkeley.edu"} />
        </Field>
        <Field label="Role" htmlFor="role">
          <select id="role" name="role" className="input" defaultValue="REVIEWER">
            <option value="REVIEWER">Reviewer — scores assigned applications, blind</option>
            <option value="ADMIN">Admin — full access</option>
          </select>
        </Field>
        <SubmitButton className="w-full" pendingLabel="Adding…">Add</SubmitButton>
      </form>
    </Card>
  );
}

export function UserRowActions({ userId, role, disabled }: { userId: string; role: string; disabled: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<UserResult>) =>
    start(async () => {
      const r = await fn();
      if (r.error) window.alert(r.error);
      router.refresh();
    });
  return (
    <div className="flex items-center justify-end gap-2">
      <select
        aria-label="Change role"
        className="input h-8 w-auto py-0 text-[13px]"
        value={role}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          if (window.confirm(`Change this person's role to ${next.toLowerCase()}? They'll be signed out.`)) run(() => changeRole(userId, next));
        }}
      >
        <option value="REVIEWER">Reviewer</option>
        <option value="ADMIN">Admin</option>
        <option value="APPLICANT">Applicant</option>
      </select>
      <button
        disabled={pending}
        onClick={() => run(() => setDisabled(userId, !disabled))}
        className="rounded-md px-2 py-1 text-[13px] font-semibold text-zinc-600 hover:bg-zinc-100"
      >
        {disabled ? "Enable" : "Disable"}
      </button>
    </div>
  );
}
