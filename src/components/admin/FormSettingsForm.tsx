"use client";

import { useActionState } from "react";
import { Card, Field, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { updateFormSettings, type ActionResult } from "@/server/form-actions";

type Initial = {
  title: string;
  description: string;
  kind: string;
  status: string;
  rankingFlag: string;
  cycle: string;
  slug: string;
  opensAt: string;
  closesAt: string;
  confirmationMessage: string;
  allowEditAfterSubmit: boolean;
};

export function FormSettingsForm({ formId, initial }: { formId: string; initial: Initial }) {
  const [state, action] = useActionState<ActionResult, FormData>(updateFormSettings.bind(null, formId), {});
  return (
    <Card className="p-6">
      <form action={action} className="space-y-5">
        {state.error ? <Notice tone="red">{state.error}</Notice> : null}
        {state.ok ? <Notice tone="green">{state.message}</Notice> : null}

        <div className="grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Title" htmlFor="title" required>
              <input id="title" name="title" defaultValue={initial.title} required maxLength={200} className="input" />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label="Description" htmlFor="description" hint="Shown at the top of the form. Plain text; line breaks are kept.">
              <textarea id="description" name="description" defaultValue={initial.description} rows={4} maxLength={5000} className="input" />
            </Field>
          </div>
          <Field label="Status" htmlFor="status" hint={initial.kind === "EXTERNAL" ? "External forms are never filled out in the portal." : "Applicants can only submit while the form is Open."}>
            <select id="status" name="status" defaultValue={initial.status} className="input">
              <option value="DRAFT">Draft (hidden)</option>
              <option value="OPEN">Open</option>
              <option value="CLOSED">Closed</option>
            </select>
          </Field>
          <Field label="Type" htmlFor="kind">
            <select id="kind" name="kind" defaultValue={initial.kind} className="input">
              <option value="INTEREST">Interest form</option>
              <option value="APPLICATION">Application</option>
              <option value="EXTERNAL">External (imported from CSV)</option>
              <option value="OTHER">Other</option>
            </select>
          </Field>
          <Field label="Opens (Pacific time)" htmlFor="opensAt" hint="Optional.">
            <input id="opensAt" name="opensAt" type="datetime-local" defaultValue={initial.opensAt} className="input" />
          </Field>
          <Field label="Closes (Pacific time)" htmlFor="closesAt" hint="Optional. Submissions stop automatically.">
            <input id="closesAt" name="closesAt" type="datetime-local" defaultValue={initial.closesAt} className="input" />
          </Field>
          <Field label="Ranking flag" htmlFor="rankingFlag" hint="Shown on candidates from this form in the overall ranking, e.g. URM.">
            <input id="rankingFlag" name="rankingFlag" defaultValue={initial.rankingFlag} maxLength={20} className="input" placeholder="URM" />
          </Field>
          <Field label="Recruiting cycle" htmlFor="cycle" hint="Forms in the same cycle are combined in the overall ranking.">
            <input id="cycle" name="cycle" defaultValue={initial.cycle} maxLength={60} className="input" placeholder="Spring 2027" />
          </Field>
          <Field label="Link" htmlFor="slug" hint="Lowercase letters, numbers and dashes.">
            <div className="flex items-center">
              <span className="rounded-l-lg border border-r-0 border-zinc-300 bg-zinc-50 px-3 py-2 text-[15px] text-zinc-500">/f/</span>
              <input id="slug" name="slug" defaultValue={initial.slug} required maxLength={60} className="input rounded-l-none" />
            </div>
          </Field>
          <div className="sm:col-span-2">
            <Field label="Confirmation message" htmlFor="confirmationMessage" hint="Shown after an applicant submits.">
              <textarea id="confirmationMessage" name="confirmationMessage" defaultValue={initial.confirmationMessage} rows={3} maxLength={2000} className="input" />
            </Field>
          </div>
          <label className="flex items-start gap-3 sm:col-span-2">
            <input type="checkbox" name="allowEditAfterSubmit" defaultChecked={initial.allowEditAfterSubmit} className="mt-1 h-4 w-4 accent-navy-700" />
            <span>
              <span className="block text-sm font-semibold text-zinc-800">Let applicants edit after submitting</span>
              <span className="block text-[13px] text-zinc-500">They can update answers until the form closes.</span>
            </span>
          </label>
        </div>
        <div className="flex justify-end border-t border-zinc-100 pt-5">
          <SubmitButton>Save settings</SubmitButton>
        </div>
      </form>
    </Card>
  );
}
