"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Download, Search, Sparkles, Users, X } from "lucide-react";
import { Badge, Button, Card, EmptyState, Notice, buttonClass, decisionTone } from "@/components/ui";
import { DECISIONS, DECISION_LABELS } from "@/lib/constants";
import { cn, formatDate } from "@/lib/utils";
import { assignReviewers, autoAssign, removeAssignment, runAiChecksForForm, setDecisions, type AdminResult } from "@/server/admin-actions";
import type { ResponseRow, ReviewerOption } from "@/server/queries";
import { TagChip } from "./RankingTable";

export function ResponsesTable({
  formId,
  rows,
  reviewers,
  hasRubric,
  aiEnabled,
}: {
  formId: string;
  rows: ResponseRow[];
  reviewers: ReviewerOption[];
  hasRubric: boolean;
  aiEnabled: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"SUBMITTED" | "DRAFT" | "ALL">("SUBMITTED");
  const [decisionFilter, setDecisionFilter] = useState<string>("ALL");
  const [panel, setPanel] = useState<"assign" | "auto" | null>(null);
  const [pickReviewers, setPickReviewers] = useState<Set<string>>(new Set());
  const [perApp, setPerApp] = useState(2);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (statusFilter === "ALL" || r.status === statusFilter) &&
        (decisionFilter === "ALL" || r.decision === decisionFilter) &&
        (!needle || r.name.toLowerCase().includes(needle) || r.email.includes(needle)),
    );
  }, [rows, q, statusFilter, decisionFilter]);

  const submittedSelected = [...selected].filter((id) => rows.find((r) => r.submissionId === id)?.status === "SUBMITTED");
  const allChecked = filtered.length > 0 && filtered.every((r) => selected.has(r.submissionId));

  const run = (fn: () => Promise<AdminResult>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      setMsg(res.error ? { tone: "red", text: res.error } : { tone: "green", text: res.message ?? "Done" });
      if (!res.error) after?.();
      router.refresh();
    });

  const counts = {
    submitted: rows.filter((r) => r.status === "SUBMITTED").length,
    draft: rows.filter((r) => r.status === "DRAFT").length,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="input pl-9" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="input w-auto">
          <option value="SUBMITTED">Submitted ({counts.submitted})</option>
          <option value="DRAFT">In progress ({counts.draft})</option>
          <option value="ALL">All ({rows.length})</option>
        </select>
        <select value={decisionFilter} onChange={(e) => setDecisionFilter(e.target.value)} className="input w-auto">
          <option value="ALL">Any decision</option>
          {DECISIONS.map((d) => <option key={d} value={d}>{DECISION_LABELS[d]}</option>)}
        </select>
        <Button variant="secondary" onClick={() => setPanel(panel === "auto" ? null : "auto")}><Users className="h-4 w-4" /> Auto-assign</Button>
        {aiEnabled ? (
          <Button variant="secondary" disabled={pending} onClick={() => run(() => runAiChecksForForm(formId))}><Sparkles className="h-4 w-4" /> Run AI checks</Button>
        ) : null}
        <a href={`/api/admin/forms/${formId}/export?type=responses`} className={buttonClass("secondary")}><Download className="h-4 w-4" /> CSV</a>
      </div>

      {!hasRubric ? <Notice tone="amber">This form has no rubric yet. Add one in the Rubric tab so reviewers can score.</Notice> : null}
      {msg ? (
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1"><Notice tone={msg.tone}>{msg.text}</Notice></div>
          <button onClick={() => setMsg(null)} aria-label="Dismiss" className="mt-2 text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
        </div>
      ) : null}

      {panel === "auto" ? (
        <Card className="p-5">
          <h3 className="font-bold text-navy-950">Auto-assign reviewers</h3>
          <p className="mt-1 text-[13px] text-zinc-600">
            Gives every submitted application this many reviewers, always choosing whoever has the fewest assignments on this form. Existing assignments are kept.
          </p>
          <div className="mt-4 flex flex-wrap items-end gap-4">
            <label className="text-xs font-semibold text-zinc-600">
              Reviewers per application
              <select className="input mt-1 w-28" value={perApp} onChange={(e) => setPerApp(Number(e.target.value))}>
                {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
            <ReviewerPicker reviewers={reviewers} picked={pickReviewers} onChange={setPickReviewers} hint="Leave empty to use all active reviewers." />
            <Button disabled={pending} onClick={() => run(() => autoAssign(formId, perApp, [...pickReviewers]), () => setPanel(null))}>
              {pending ? "Assigning…" : "Assign"}
            </Button>
          </div>
        </Card>
      ) : null}

      {selected.size > 0 ? (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-sm text-white shadow-lg">
          <span className="font-semibold">{selected.size} selected</span>
          <span className="mx-1 text-white/30">|</span>
          <button className="rounded-md px-2 py-1 font-semibold hover:bg-white/10" onClick={() => setPanel(panel === "assign" ? null : "assign")}>Assign reviewers</button>
          <label className="flex items-center gap-2">
            <span className="text-white/70">Decision:</span>
            <select
              className="rounded-md bg-white/10 px-2 py-1 text-white"
              value=""
              onChange={(e) => e.target.value && run(() => setDecisions([...selected], e.target.value))}
            >
              <option value="" className="text-zinc-900">Set…</option>
              {DECISIONS.map((d) => <option key={d} value={d} className="text-zinc-900">{DECISION_LABELS[d]}</option>)}
            </select>
          </label>
          <button className="ml-auto rounded-md px-2 py-1 text-white/70 hover:bg-white/10" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      ) : null}

      {panel === "assign" && selected.size > 0 ? (
        <Card className="p-5">
          <h3 className="font-bold text-navy-950">Assign {submittedSelected.length} submitted application(s)</h3>
          {submittedSelected.length < selected.size ? <p className="mt-1 text-[13px] text-amber-700">In-progress drafts are skipped.</p> : null}
          <div className="mt-3 flex flex-wrap items-end gap-4">
            <ReviewerPicker reviewers={reviewers} picked={pickReviewers} onChange={setPickReviewers} />
            <Button
              disabled={pending || pickReviewers.size === 0 || submittedSelected.length === 0}
              onClick={() => run(() => assignReviewers(submittedSelected, [...pickReviewers]), () => { setPanel(null); setSelected(new Set()); })}
            >
              Assign
            </Button>
          </div>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState title={rows.length ? "No responses match these filters" : "No responses yet"} body={rows.length ? undefined : "Share the form link or QR code to start collecting responses."} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all"
                      className="h-4 w-4 accent-navy-700"
                      checked={allChecked}
                      onChange={(e) => setSelected(e.target.checked ? new Set(filtered.map((r) => r.submissionId)) : new Set())}
                    />
                  </th>
                  <th>Applicant</th>
                  <th>Status</th>
                  <th>Decision</th>
                  <th>Reviewers</th>
                  <th className="text-right">Avg score</th>
                  {aiEnabled ? <th className="text-right">AI</th> : null}
                  <th>Linked forms</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.submissionId} className={cn("hover:bg-zinc-50/70", selected.has(r.submissionId) && "bg-navy-50/50")}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`Select ${r.email}`}
                        className="h-4 w-4 accent-navy-700"
                        checked={selected.has(r.submissionId)}
                        onChange={(e) => {
                          const next = new Set(selected);
                          if (e.target.checked) next.add(r.submissionId);
                          else next.delete(r.submissionId);
                          setSelected(next);
                        }}
                      />
                    </td>
                    <td className="max-w-[240px]">
                      <Link href={`/admin/applicants/${r.userId}`} className="block truncate font-semibold text-zinc-900 hover:text-navy-700">{r.name || r.email.split("@")[0]}</Link>
                      <div className="truncate text-[13px] text-zinc-500">{r.email}</div>
                    </td>
                    <td>
                      {r.status === "SUBMITTED" ? (
                        <div>
                          <Badge tone="green">Submitted</Badge>
                          <div className="mt-0.5 text-xs text-zinc-500">{formatDate(r.submittedAt, true)}</div>
                        </div>
                      ) : (
                        <div>
                          <Badge tone="gray">In progress</Badge>
                          <div className="mt-0.5 text-xs text-zinc-500">Edited {formatDate(r.updatedAt)}</div>
                        </div>
                      )}
                    </td>
                    <td>
                      <select
                        aria-label="Decision"
                        value={r.decision}
                        disabled={pending}
                        onChange={(e) => run(() => setDecisions([r.submissionId], e.target.value))}
                        className={cn(
                          "rounded-full border-0 py-0.5 pl-2.5 pr-7 text-xs font-semibold ring-1 ring-inset",
                          {
                            gray: "bg-zinc-100 text-zinc-700 ring-zinc-200",
                            blue: "bg-sky-50 text-sky-700 ring-sky-200",
                            green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
                            amber: "bg-amber-50 text-amber-800 ring-amber-200",
                            red: "bg-red-50 text-red-700 ring-red-200",
                          }[decisionTone[r.decision] as "gray"],
                        )}
                      >
                        {DECISIONS.map((d) => <option key={d} value={d}>{DECISION_LABELS[d]}</option>)}
                      </select>
                      {r.decision === "REJECTED" ? <div className="mt-0.5 text-[11px] text-red-700">at {r.rejectedStage ?? "application review"}</div> : null}
                      {r.tags.length ? (
                        <div className="mt-1 flex flex-wrap gap-1">{r.tags.map((t) => <TagChip key={t.id} tag={t} />)}</div>
                      ) : null}
                    </td>
                    <td>
                      <div className="flex max-w-[260px] flex-wrap gap-1">
                        {r.reviewers.length === 0 ? <span className="text-xs text-zinc-400">Unassigned</span> : null}
                        {r.reviewers.map((rv) => (
                          <span
                            key={rv.assignmentId}
                            className={cn(
                              "group inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset",
                              rv.status === "SUBMITTED" ? "bg-emerald-50 text-emerald-800 ring-emerald-200" : rv.status === "DRAFT" ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-white text-zinc-600 ring-zinc-200",
                            )}
                            title={rv.status === "SUBMITTED" ? `Scored ${rv.total ?? "—"}` : rv.status === "DRAFT" ? "In progress" : "Not started"}
                          >
                            {rv.name}
                            {rv.total !== null ? <span className="font-bold">{Math.round(rv.total)}</span> : null}
                            <button
                              aria-label={`Unassign ${rv.name}`}
                              className="hidden text-zinc-400 hover:text-red-600 group-hover:inline"
                              onClick={() => {
                                if (rv.status !== "NOT_STARTED" && !window.confirm(`${rv.name} has already started this review. Remove it?`)) return;
                                run(() => removeAssignment(rv.assignmentId));
                              }}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="text-right font-bold text-navy-900">
                      {r.avg !== null ? r.avg.toFixed(1) : <span className="font-normal text-zinc-400">—</span>}
                      {r.penalized ? <div className="text-[11px] font-semibold text-red-600" title="See the Ranking tab for the final score">penalized</div> : null}
                    </td>
                    {aiEnabled ? (
                      <td className="text-right">
                        {r.aiMax === null ? <span className="text-zinc-400">—</span> : <AiPill p={r.aiMax} />}
                      </td>
                    ) : null}
                    <td>
                      <div className="flex max-w-[220px] flex-wrap gap-1">
                        {r.otherForms.length === 0 ? <span className="text-xs text-zinc-400">—</span> : null}
                        {r.otherForms.map((o, i) => (
                          <Badge key={i} tone={o.status === "SUBMITTED" ? "navy" : "gray"}>{o.title}</Badge>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

export function AiPill({ p }: { p: number }) {
  const pct = Math.round(p * 100);
  const tone = pct >= 70 ? "red" : pct >= 40 ? "amber" : "green";
  return <Badge tone={tone}>{pct}% AI</Badge>;
}

function ReviewerPicker({
  reviewers,
  picked,
  onChange,
  hint,
}: {
  reviewers: ReviewerOption[];
  picked: Set<string>;
  onChange: (s: Set<string>) => void;
  hint?: string;
}) {
  if (reviewers.length === 0) {
    return (
      <p className="text-sm text-zinc-600">
        No reviewers yet. <Link href="/admin/users" className="font-semibold text-navy-700 hover:underline">Add reviewers</Link>
      </p>
    );
  }
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 text-xs font-semibold text-zinc-600">Reviewers {hint ? <span className="font-normal text-zinc-400">— {hint}</span> : null}</div>
      <div className="flex flex-wrap gap-1.5">
        {reviewers.map((r) => {
          const on = picked.has(r.id);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                const next = new Set(picked);
                if (on) next.delete(r.id);
                else next.add(r.id);
                onChange(next);
              }}
              className={cn("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition", on ? "bg-navy-700 text-white ring-navy-700" : "bg-white text-zinc-700 ring-zinc-300 hover:ring-navy-300")}
              title={r.email}
            >
              {r.name} <span className={on ? "text-white/70" : "text-zinc-400"}>· {r.load}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
