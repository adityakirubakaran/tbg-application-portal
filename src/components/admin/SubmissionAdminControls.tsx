"use client";

import { useRouter } from "next/navigation";
import { useActionState, useState, useTransition } from "react";
import { Ban, Sparkles, X } from "lucide-react";
import { Button, Notice } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { DECISIONS, DECISION_LABELS } from "@/lib/constants";
import { TAG_CLASSES, tagColor, type TagOption } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { runAiCheck, saveAdminNotes, setDecisions, type AdminResult } from "@/server/admin-actions";
import { addAdjustment, removeAdjustment, setAiRuleExempt, setTags } from "@/server/ranking-actions";

type Adj = { id: string; type: "DEDUCT" | "ZERO"; points: number; reason: string; by: string | null };

export function SubmissionAdminControls({
  submissionId,
  submitted,
  scored,
  decision,
  rejectedStageId,
  notes,
  canRunAi,
  adjustments,
  tags,
  appliedTagIds,
  ai,
}: {
  submissionId: string;
  submitted: boolean;
  /** Form has a rubric, so penalties are meaningful. */
  scored: boolean;
  decision: string;
  rejectedStageId: string | null;
  notes: string;
  canRunAi: boolean;
  adjustments: Adj[];
  tags: TagOption[];
  appliedTagIds: string[];
  ai: { threshold: number | null; max: number | null; exempt: boolean; autoZero: boolean };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<AdminResult | null>(null);
  const [noteState, noteAction] = useActionState<AdminResult, FormData>(saveAdminNotes.bind(null, submissionId), {});
  const [penalty, setPenalty] = useState<null | "ZERO" | "DEDUCT">(null);
  const [points, setPoints] = useState(10);
  const [reason, setReason] = useState("");

  const run = (fn: () => Promise<AdminResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r);
      if (!r.error) after?.();
      router.refresh();
    });

  return (
    <div className="space-y-5">
      <label className="block">
        <span className="label">Decision</span>
        <select className="input" value={decision} disabled={pending} onChange={(e) => run(() => setDecisions([submissionId], e.target.value))}>
          {DECISIONS.map((d) => <option key={d} value={d}>{DECISION_LABELS[d]}</option>)}
        </select>
      </label>
      {decision === "REJECTED" ? (
        <label className="block">
          <span className="label">Rejected at stage</span>
          <select className="input" value={rejectedStageId ?? "none"} disabled={pending} onChange={(e) => run(() => setDecisions([submissionId], "REJECTED", e.target.value))}>
            <option value="none">Application review</option>
            {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          <span className="hint">Used to email rejections by stage from Email export.</span>
        </label>
      ) : null}

      {submitted ? (
        <div>
          <span className="label">Stage tags</span>
          <div className="flex flex-wrap gap-1.5">
            {tags.map((t) => {
              const on = appliedTagIds.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => setTags([submissionId], [t.id], on ? "remove" : "add"))}
                  className={cn(
                    "rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset transition",
                    on ? TAG_CLASSES[tagColor(t.color)] : "bg-white text-zinc-400 ring-zinc-200 hover:text-zinc-700",
                  )}
                  aria-pressed={on}
                >
                  {on ? "✓ " : "+ "}{t.name}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {submitted && scored ? (
        <div>
          <span className="label">Score penalties</span>
          <div className="space-y-1.5">
            {ai.autoZero ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800">
                <span className="inline-flex items-center gap-1 font-semibold"><Sparkles className="h-3 w-3" /> Zeroed by AI rule ({Math.round((ai.max ?? 0) * 100)}% ≥ {Math.round((ai.threshold ?? 0) * 100)}%)</span>
                <button className="font-semibold underline" disabled={pending} onClick={() => run(() => setAiRuleExempt(submissionId, true))}>Exempt</button>
              </div>
            ) : null}
            {ai.exempt && ai.threshold !== null ? (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-zinc-100 px-2.5 py-1.5 text-xs text-zinc-700">
                <span>Exempt from AI rule</span>
                <button className="font-semibold underline" disabled={pending} onClick={() => run(() => setAiRuleExempt(submissionId, false))}>Undo</button>
              </div>
            ) : null}
            {adjustments.map((a) => (
              <div key={a.id} className={cn("flex items-start justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs", a.type === "ZERO" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900")}>
                <span>
                  <strong className="inline-flex items-center gap-1">{a.type === "ZERO" ? <><Ban className="h-3 w-3" /> Zeroed</> : `−${a.points} pts`}</strong> · {a.reason}
                  {a.by ? <span className="block opacity-60">{a.by}</span> : null}
                </span>
                <button aria-label="Remove penalty" disabled={pending} className="mt-0.5 opacity-50 hover:opacity-100" onClick={() => window.confirm("Remove this penalty?") && run(() => removeAdjustment(a.id))}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            {!ai.autoZero && adjustments.length === 0 ? <p className="text-xs text-zinc-400">None. Reviewer scores are used as-is.</p> : null}
          </div>

          {penalty ? (
            <div className="mt-2 space-y-2 rounded-lg border border-zinc-200 bg-white p-3">
              {penalty === "DEDUCT" ? (
                <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700">
                  Deduct <input type="number" min={0.5} max={100} step={0.5} value={points} onChange={(e) => setPoints(Number(e.target.value))} className="input h-8 w-20 py-0 text-sm" /> pts
                </label>
              ) : (
                <p className="text-xs font-semibold text-red-700">Final score will be 0 regardless of reviewer scores.</p>
              )}
              <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason (required)" className="input h-9 py-1 text-sm" />
              <div className="flex gap-2">
                <Button size="sm" disabled={pending || !reason.trim()} onClick={() => run(() => addAdjustment([submissionId], penalty, penalty === "ZERO" ? 0 : points, reason), () => { setPenalty(null); setReason(""); })}>
                  Apply
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPenalty(null)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant="danger" onClick={() => setPenalty("ZERO")}><Ban className="h-3.5 w-3.5" /> Zero out</Button>
              <Button size="sm" variant="secondary" onClick={() => setPenalty("DEDUCT")}>Deduct points</Button>
            </div>
          )}
        </div>
      ) : null}

      <form action={noteAction} className="space-y-2">
        <label htmlFor={`notes-${submissionId}`} className="label">Admin notes</label>
        <textarea id={`notes-${submissionId}`} name="notes" defaultValue={notes} rows={4} maxLength={10000} className="input text-sm" placeholder="Private to admins" />
        {noteState.ok ? <p className="text-xs font-medium text-emerald-700">{noteState.message}</p> : null}
        {noteState.error ? <p className="text-xs font-medium text-red-600">{noteState.error}</p> : null}
        <SubmitButton size="sm" variant="secondary">Save notes</SubmitButton>
      </form>
      {canRunAi ? (
        <Button variant="secondary" size="sm" disabled={pending} onClick={() => run(() => runAiCheck(submissionId))}>
          <Sparkles className="h-4 w-4" /> {pending ? "Working…" : "Re-run AI check"}
        </Button>
      ) : null}
      {msg?.error ? <Notice tone="red">{msg.error}</Notice> : msg?.message ? <Notice tone="green">{msg.message}</Notice> : null}
    </div>
  );
}
