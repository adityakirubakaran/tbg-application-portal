"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui";
import { computeTotal } from "@/lib/scoring";
import { cn } from "@/lib/utils";
import { saveReview } from "@/server/review-actions";

type Criterion = { id: string; label: string; description: string; maxScore: number; weight: number; levels: string[] };

export function ScoringPanel({
  assignmentId,
  criteria,
  initial,
  nextHref,
}: {
  assignmentId: string;
  criteria: Criterion[];
  initial: { scores: Record<string, number>; notes: string; status: "DRAFT" | "SUBMITTED" | null; total: number | null };
  nextHref: string | null;
}) {
  const [scores, setScores] = useState<Record<string, number>>(initial.scores);
  const [notes, setNotes] = useState(initial.notes);
  const [status, setStatus] = useState(initial.status);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [draftState, setDraftState] = useState<"idle" | "saving" | "saved">("idle");
  const [pending, start] = useTransition();
  const stateRef = useRef({ scores, notes });
  useEffect(() => {
    stateRef.current = { scores, notes };
  }, [scores, notes]);

  const total = computeTotal(criteria, scores);
  const scoredCount = criteria.filter((c) => typeof scores[c.id] === "number").length;
  const submitted = status === "SUBMITTED";

  const saveDraft = useCallback(async () => {
    if (submitted) return;
    setDraftState("saving");
    const res = await saveReview({ assignmentId, ...stateRef.current, submit: false });
    if (res.error) setMsg({ tone: "err", text: res.error });
    else {
      setStatus(res.status ?? "DRAFT");
      setDirty(false);
    }
    setDraftState("saved");
  }, [assignmentId, submitted]);

  useEffect(() => {
    if (!dirty || submitted) return;
    const t = setTimeout(() => void saveDraft(), 1500);
    return () => clearTimeout(t);
  }, [dirty, submitted, scores, notes, saveDraft]);

  const submit = () =>
    start(async () => {
      setMsg(null);
      const res = await saveReview({ assignmentId, scores, notes, submit: true });
      if (res.error) return setMsg({ tone: "err", text: res.error });
      setStatus("SUBMITTED");
      setDirty(false);
      setMsg({ tone: "ok", text: submitted ? "Review updated" : "Review submitted" });
    });

  const set = (id: string, v: number) => {
    setScores((s) => ({ ...s, [id]: v }));
    setDirty(true);
    setMsg(null);
  };

  if (criteria.length === 0) {
    return <div className="card p-6 text-sm text-zinc-600">No rubric has been set up for this form yet. Ask an admin to add one.</div>;
  }

  return (
    <div className="card flex max-h-[calc(100vh-9rem)] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-zinc-100 bg-navy-900 px-5 py-4 text-white">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-navy-200">Scoring rubric</div>
          <div className="text-sm text-white/70">{scoredCount}/{criteria.length} scored</div>
        </div>
        <div className="text-right">
          <div className="text-3xl font-bold tabular-nums">{total !== null ? total.toFixed(1) : "—"}</div>
          <div className="text-[11px] text-white/60">out of 100</div>
        </div>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
        {criteria.map((c, i) => {
          const v = scores[c.id];
          const level = typeof v === "number" ? c.levels[v - 1] : undefined;
          return (
            <div key={c.id}>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-zinc-900">
                  <span className="mr-1.5 text-navy-500">{i + 1}.</span>
                  {c.label}
                </h3>
                {c.weight !== 1 ? <span className="shrink-0 text-[11px] font-semibold text-zinc-400">×{c.weight}</span> : null}
              </div>
              {c.description ? <p className="mt-0.5 text-[13px] leading-snug text-zinc-500">{c.description}</p> : null}
              <div className="mt-2.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label={c.label}>
                {Array.from({ length: c.maxScore }, (_, k) => k + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={v === n}
                    aria-label={c.levels[n - 1] ? `${n} – ${c.levels[n - 1]}` : String(n)}
                    title={c.levels[n - 1] || undefined}
                    onClick={() => set(c.id, n)}
                    className={cn(
                      "h-10 min-w-10 flex-1 rounded-lg border text-sm font-bold transition",
                      v === n ? "border-navy-700 bg-navy-700 text-white shadow-sm" : "border-zinc-200 bg-white text-zinc-700 hover:border-navy-300 hover:bg-navy-50",
                    )}
                  >
                    {n}
                  </button>
                ))}
              </div>
              {level ? <p className="mt-1.5 rounded-md bg-navy-50 px-2.5 py-1.5 text-[12px] text-navy-800">{level}</p> : null}
            </div>
          );
        })}

        <div>
          <label htmlFor="notes" className="text-[15px] font-semibold text-zinc-900">
            Notes <span className="font-normal text-zinc-400">(optional)</span>
          </label>
          <textarea
            id="notes"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              setDirty(true);
            }}
            rows={5}
            maxLength={5000}
            placeholder="Strengths, concerns, questions for an interview…"
            className="input mt-2 text-sm"
          />
          <p className="mt-1 text-[11px] text-zinc-400">Visible to admins only.</p>
        </div>
      </div>

      <div className="border-t border-zinc-100 bg-zinc-50/80 px-5 py-4">
        {msg ? (
          <p className={cn("mb-3 flex items-center gap-1.5 text-sm font-medium", msg.tone === "ok" ? "text-emerald-700" : "text-red-600")}>
            {msg.tone === "ok" ? <CheckCircle2 className="h-4 w-4" /> : null}
            {msg.text}
          </p>
        ) : null}
        <div className="flex items-center gap-3">
          <span className="flex-1 text-[12px] text-zinc-500">
            {submitted ? (dirty ? "Unsaved changes — click Update" : "Submitted") : draftState === "saving" ? "Saving draft…" : draftState === "saved" && !dirty ? "Draft saved" : "Drafts save automatically"}
          </span>
          <Button onClick={submit} disabled={pending || scoredCount < criteria.length || (submitted && !dirty)}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {submitted ? "Update review" : "Submit review"}
          </Button>
        </div>
        {submitted && !dirty && nextHref ? (
          <Link href={nextHref} className="mt-3 block rounded-lg bg-navy-700 px-4 py-2.5 text-center text-sm font-semibold text-white hover:bg-navy-800">
            Next application →
          </Link>
        ) : null}
      </div>
    </div>
  );
}
