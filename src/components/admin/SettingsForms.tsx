"use client";

import { useActionState, useState, useTransition } from "react";
import { KeyRound, ShieldCheck } from "lucide-react";
import { Button, Card, Field, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { removeGptZeroKey, saveGeneralSettings, saveGptZeroKey, testGptZeroKey, type SettingsResult } from "@/server/settings-actions";

export function GeneralSettingsForm({ semester, aiAutoCheck, aiMinChars }: { semester: string; aiAutoCheck: boolean; aiMinChars: number }) {
  const [state, action] = useActionState<SettingsResult, FormData>(saveGeneralSettings, {});
  return (
    <Card className="p-6">
      <h2 className="font-bold text-navy-950">General</h2>
      <form action={action} className="mt-4 space-y-4">
        {state.error ? <Notice tone="red">{state.error}</Notice> : null}
        {state.ok ? <Notice tone="green">{state.message}</Notice> : null}
        <Field label="Current semester" htmlFor="semester" hint="Default cycle for new forms, shown on the dashboard.">
          <input id="semester" name="semester" defaultValue={semester} maxLength={60} className="input" placeholder="Spring 2027" />
        </Field>
        <label className="flex items-start gap-3">
          <input type="checkbox" name="aiAutoCheck" defaultChecked={aiAutoCheck} className="mt-1 h-4 w-4 accent-navy-700" />
          <span>
            <span className="block text-sm font-semibold text-zinc-800">Run AI checks automatically on submit</span>
            <span className="block text-[13px] text-zinc-500">Only for questions with “AI-writing check” turned on.</span>
          </span>
        </label>
        <Field label="Minimum characters to check" htmlFor="aiMinChars" hint="Shorter answers are skipped; detectors are unreliable on short text.">
          <input id="aiMinChars" name="aiMinChars" type="number" min={50} max={5000} defaultValue={aiMinChars} className="input max-w-[160px]" />
        </Field>
        <SubmitButton>Save</SubmitButton>
      </form>
    </Card>
  );
}

export function GptZeroCard({ configured, hint, updated }: { configured: boolean; hint: string | null; updated: string | null }) {
  const [state, action] = useActionState<SettingsResult, FormData>(saveGptZeroKey, {});
  const [msg, setMsg] = useState<SettingsResult | null>(null);
  const [pending, start] = useTransition();
  const shown = msg ?? state;
  return (
    <Card className="p-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-violet-50 text-violet-700"><KeyRound className="h-5 w-5" /></div>
        <div>
          <h2 className="font-bold text-navy-950">GPTZero AI detection</h2>
          <p className="text-[13px] text-zinc-500">{configured ? <>Key {hint} · updated {updated}</> : "No key configured"}</p>
        </div>
      </div>
      <p className="mt-4 text-[13px] leading-relaxed text-zinc-600">
        Paste this semester&apos;s API key from <span className="font-semibold">app.gptzero.me → API</span>. It&apos;s encrypted (AES-256-GCM) before it&apos;s stored and is never sent to the browser.
        Treat scores as a signal, not proof.
      </p>
      <form action={(fd) => { setMsg(null); action(fd); }} className="mt-4 space-y-3">
        {shown?.error ? <Notice tone="red">{shown.error}</Notice> : null}
        {shown?.ok ? <Notice tone="green">{shown.message}</Notice> : null}
        <input name="apiKey" type="password" autoComplete="off" required placeholder={configured ? "Paste a new key to replace" : "GPTZero API key"} className="input font-mono" />
        <div className="flex flex-wrap gap-2">
          <SubmitButton>{configured ? "Replace key" : "Save key"}</SubmitButton>
          {configured ? (
            <>
              <Button type="button" variant="secondary" disabled={pending} onClick={() => start(async () => setMsg(await testGptZeroKey()))}>
                <ShieldCheck className="h-4 w-4" /> {pending ? "Testing…" : "Test key"}
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={pending}
                onClick={() => window.confirm("Remove the GPTZero key? AI checks will stop.") && start(async () => setMsg(await removeGptZeroKey()))}
              >
                Remove
              </Button>
            </>
          ) : null}
        </div>
      </form>
    </Card>
  );
}
