"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Ban, Download, MinusCircle, Search, Sparkles, Tag as TagIcon, Tags, X } from "lucide-react";
import { Button, Card, DecisionBadge, EmptyState, Notice, buttonClass } from "@/components/ui";
import { DECISIONS, DECISION_LABELS } from "@/lib/constants";
import { TAG_CLASSES, TAG_COLORS, TAG_DOT, tagColor, type TagOption } from "@/lib/tags";
import { cn, formatDate } from "@/lib/utils";
import { setDecisions } from "@/server/admin-actions";
import {
  addAdjustment,
  createTag,
  deleteTag,
  removeAdjustment,
  setAiRuleExempt,
  setAiZeroThreshold,
  setTags,
  type RankResult,
} from "@/server/ranking-actions";
import type { RankingRow } from "@/server/queries";

type Panel = null | { kind: "penalty"; ids: string[]; label: string } | { kind: "tags" } | { kind: "ai" };

export function TagChip({ tag, onRemove }: { tag: TagOption; onRemove?: () => void }) {
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset", TAG_CLASSES[tagColor(tag.color)])}>
      {tag.name}
      {onRemove ? (
        <button type="button" aria-label={`Remove ${tag.name}`} onClick={onRemove} className="opacity-50 hover:opacity-100">
          <X className="h-3 w-3" />
        </button>
      ) : null}
    </span>
  );
}

export function RankingTable({
  formId,
  rows,
  criteria,
  tags,
  aiZeroThreshold,
  aiChecked,
}: {
  formId: string;
  rows: RankingRow[];
  criteria: { id: string; label: string; maxScore: number }[];
  tags: TagOption[];
  aiZeroThreshold: number | null;
  aiChecked: number;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [panel, setPanel] = useState<Panel>(null);
  const [q, setQ] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [hideZeroed, setHideZeroed] = useState(false);
  const [showCriteria, setShowCriteria] = useState(false);
  const [cutoff, setCutoff] = useState<number | "">("");

  const run = (fn: () => Promise<RankResult>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      setMsg(r.error ? { tone: "red", text: r.error } : { tone: "green", text: r.message ?? "Done" });
      if (!r.error) after?.();
      router.refresh();
    });

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (!needle || r.name.toLowerCase().includes(needle) || r.email.includes(needle)) &&
        (!tagFilter || (tagFilter === "__none" ? r.tags.length === 0 : r.tags.some((t) => t.id === tagFilter))) &&
        (!hideZeroed || !r.zeroed),
    );
  }, [rows, q, tagFilter, hideZeroed]);

  const selIds = [...selected];
  const allChecked = visible.length > 0 && visible.every((r) => selected.has(r.submissionId));
  const cutoffN = typeof cutoff === "number" && cutoff > 0 ? cutoff : null;
  const zeroedCount = rows.filter((r) => r.zeroed).length;

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="input pl-9" />
        </div>
        <select value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} className="input w-auto" aria-label="Filter by tag">
          <option value="">All tags</option>
          <option value="__none">No tags</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm">
          <span className="font-semibold text-zinc-700">Cutoff: top</span>
          <input
            type="number"
            min={1}
            max={rows.length || 1}
            value={cutoff}
            onChange={(e) => setCutoff(e.target.value === "" ? "" : Math.max(1, Number(e.target.value)))}
            className="w-14 rounded border border-zinc-200 px-1.5 py-0.5 text-sm"
            aria-label="Cutoff rank"
          />
          <button
            type="button"
            disabled={!cutoffN}
            onClick={() => setSelected(new Set(rows.filter((r) => r.rank > 0 && r.rank <= (cutoffN ?? 0)).map((r) => r.submissionId)))}
            className="font-semibold text-navy-700 hover:underline disabled:text-zinc-400 disabled:no-underline"
          >
            Select
          </button>
        </div>
        <Button variant="secondary" onClick={() => setPanel(panel?.kind === "ai" ? null : { kind: "ai" })}>
          <Sparkles className="h-4 w-4" /> AI rule{aiZeroThreshold !== null ? `: ≥${Math.round(aiZeroThreshold * 100)}%` : ""}
        </Button>
        <Button variant="secondary" onClick={() => setPanel(panel?.kind === "tags" ? null : { kind: "tags" })}><Tags className="h-4 w-4" /> Tags</Button>
        <a href={`/api/admin/forms/${formId}/export?type=scores`} className={buttonClass("secondary")}><Download className="h-4 w-4" /> CSV</a>
      </div>

      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-zinc-600">
        <span>Ranked by <strong>final score</strong>: reviewer average minus penalties (zeroed = 0). Reviewers&apos; own scores are never changed.</span>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-navy-700" checked={hideZeroed} onChange={(e) => setHideZeroed(e.target.checked)} /> Hide zeroed ({zeroedCount})</label>
        <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-navy-700" checked={showCriteria} onChange={(e) => setShowCriteria(e.target.checked)} /> Show rubric breakdown</label>
      </div>

      {msg ? (
        <div className="flex items-start gap-3">
          <div className="flex-1"><Notice tone={msg.tone}>{msg.text}</Notice></div>
          <button onClick={() => setMsg(null)} aria-label="Dismiss" className="mt-2 text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
        </div>
      ) : null}

      {panel?.kind === "ai" ? <AiRulePanel formId={formId} threshold={aiZeroThreshold} aiChecked={aiChecked} pending={pending} run={run} onClose={() => setPanel(null)} /> : null}
      {panel?.kind === "tags" ? <TagManager tags={tags} pending={pending} run={run} /> : null}
      {panel?.kind === "penalty" ? (
        <PenaltyPanel ids={panel.ids} label={panel.label} pending={pending} run={run} onClose={() => setPanel(null)} />
      ) : null}

      {/* Bulk actions */}
      {selected.size > 0 ? (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-sm text-white shadow-lg">
          <span className="font-semibold">{selected.size} selected</span>
          <span className="mx-1 text-white/30">|</span>
          <BulkSelect
            label="Add tag"
            icon={<TagIcon className="h-3.5 w-3.5" />}
            options={tags.map((t) => ({ value: t.id, label: t.name }))}
            onPick={(tid) => run(() => setTags(selIds, [tid], "add"))}
          />
          <BulkSelect label="Remove tag" options={tags.map((t) => ({ value: t.id, label: t.name }))} onPick={(tid) => run(() => setTags(selIds, [tid], "remove"))} />
          <button className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-semibold hover:bg-white/10" onClick={() => setPanel({ kind: "penalty", ids: selIds, label: `${selIds.length} selected` })}>
            <MinusCircle className="h-3.5 w-3.5" /> Penalize
          </button>
          <BulkSelect label="Decision" options={DECISIONS.filter((d) => d !== "REJECTED").map((d) => ({ value: d, label: DECISION_LABELS[d] }))} onPick={(d) => run(() => setDecisions(selIds, d))} />
          <BulkSelect
            label="Reject at stage"
            options={[{ value: "auto", label: "Current stage (latest tag)" }, { value: "none", label: "Application review" }, ...tags.map((t) => ({ value: t.id, label: t.name }))]}
            onPick={(stage) => window.confirm(`Reject ${selIds.length} applicant(s)?`) && run(() => setDecisions(selIds, "REJECTED", stage))}
          />
          <button className="ml-auto rounded-md px-2 py-1 text-white/70 hover:bg-white/10" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      ) : null}

      <Card className="overflow-hidden">
        {visible.length === 0 ? (
          <div className="p-6"><EmptyState title={rows.length ? "No applications match these filters" : "No submitted applications yet"} /></div>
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
                      onChange={(e) => setSelected(e.target.checked ? new Set(visible.map((r) => r.submissionId)) : new Set())}
                    />
                  </th>
                  <th className="w-12">#</th>
                  <th>Applicant</th>
                  <th className="text-right">Final</th>
                  <th className="text-right">Reviewer avg</th>
                  <th>Penalties</th>
                  {showCriteria
                    ? criteria.map((c) => (
                        <th key={c.id} className="text-right" title={c.label}>
                          <span className="block max-w-[100px] truncate">{c.label}</span>
                        </th>
                      ))
                    : null}
                  <th>Reviewers</th>
                  <th>Tags</th>
                  <th>Decision</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => {
                  const prev = visible[i - 1];
                  const showCut = cutoffN !== null && prev && prev.rank > 0 && prev.rank <= cutoffN && (r.rank === 0 || r.rank > cutoffN);
                  return (
                    <RowFragment key={r.submissionId} showCut={showCut} cutoffN={cutoffN} colSpan={10 + (showCriteria ? criteria.length : 0)}>
                      <tr className={cn("align-top hover:bg-zinc-50/70", selected.has(r.submissionId) && "bg-navy-50/50", r.zeroed && "bg-red-50/40")}>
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
                        <td className="font-semibold text-zinc-400">{r.rank || "—"}</td>
                        <td className="max-w-[220px]">
                          <Link href={`/admin/applicants/${r.userId}`} className="block truncate font-semibold text-zinc-900 hover:text-navy-700">{r.name}</Link>
                          <div className="truncate text-[13px] text-zinc-500">{r.email}</div>
                        </td>
                        <td className="text-right">
                          <span className={cn("text-base font-bold", r.zeroed ? "text-red-700" : "text-navy-900")}>{r.final !== null ? r.final.toFixed(1) : "—"}</span>
                        </td>
                        <td className="text-right tabular-nums">
                          <span className={cn(r.adjusted ? "text-zinc-400 line-through" : "text-zinc-700")}>{r.avg !== null ? r.avg.toFixed(1) : "—"}</span>
                          <div className="text-[11px] text-zinc-400">
                            {r.reviewsDone}/{r.reviewsAssigned} reviews{r.spread !== null && r.spread >= 15 ? <span className="ml-1 font-semibold text-amber-700">±{r.spread}</span> : null}
                          </div>
                        </td>
                        <td className="min-w-[200px]">
                          <div className="flex flex-wrap gap-1">
                            {r.autoZero ? (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800" title="Zeroed by the form's GPTZero rule">
                                <Sparkles className="h-3 w-3" /> AI rule · {Math.round((r.aiMax ?? 0) * 100)}%
                                <button className="ml-0.5 underline decoration-dotted" onClick={() => run(() => setAiRuleExempt(r.submissionId, true))}>exempt</button>
                              </span>
                            ) : null}
                            {r.aiRuleExempt && aiZeroThreshold !== null ? (
                              <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-600">
                                AI exempt
                                <button className="opacity-60 hover:opacity-100" aria-label="Remove AI exemption" onClick={() => run(() => setAiRuleExempt(r.submissionId, false))}><X className="h-3 w-3" /></button>
                              </span>
                            ) : null}
                            {r.adjustments.map((a) => (
                              <span
                                key={a.id}
                                title={`${a.reason}${a.by ? ` — ${a.by}` : ""}, ${formatDate(a.at, true)}`}
                                className={cn(
                                  "inline-flex max-w-[220px] items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset",
                                  a.type === "ZERO" ? "bg-red-50 text-red-800 ring-red-200" : "bg-amber-50 text-amber-900 ring-amber-200",
                                )}
                              >
                                {a.type === "ZERO" ? <Ban className="h-3 w-3 shrink-0" /> : null}
                                <span className="shrink-0">{a.type === "ZERO" ? "Zeroed" : `−${a.points}`}</span>
                                <span className="truncate font-normal">· {a.reason}</span>
                                <button
                                  className="shrink-0 opacity-50 hover:opacity-100"
                                  aria-label="Remove penalty"
                                  onClick={() => window.confirm(`Remove this penalty?\n\n${a.reason}`) && run(() => removeAdjustment(a.id!))}
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                            {!r.adjusted && !r.aiRuleExempt ? <span className="text-xs text-zinc-300">—</span> : null}
                          </div>
                        </td>
                        {showCriteria ? r.perCriterion.map((v, j) => <td key={j} className="text-right tabular-nums text-zinc-700">{v?.toFixed(1) ?? "—"}</td>) : null}
                        <td className="min-w-[160px]">
                          <div className="flex flex-wrap gap-1">
                            {r.reviewers.length === 0 ? <span className="text-xs text-zinc-400">Unassigned</span> : null}
                            {r.reviewers.map((rv, k) => (
                              <span key={k} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-700">
                                {rv.name} <strong>{rv.total !== null ? Math.round(rv.total) : "…"}</strong>
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="min-w-[140px]">
                          <div className="flex flex-wrap gap-1">
                            {r.tags.map((t) => <TagChip key={t.id} tag={t} onRemove={() => run(() => setTags([r.submissionId], [t.id], "remove"))} />)}
                          </div>
                        </td>
                        <td><DecisionBadge decision={r.decision} stage={r.rejectedStage} /></td>
                        <td className="text-right">
                          <button
                            className="whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold text-zinc-600 hover:bg-zinc-100 hover:text-red-700"
                            onClick={() => setPanel({ kind: "penalty", ids: [r.submissionId], label: r.name })}
                          >
                            Penalize
                          </button>
                        </td>
                      </tr>
                    </RowFragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

function RowFragment({ children, showCut, cutoffN, colSpan }: { children: React.ReactNode; showCut: boolean; cutoffN: number | null; colSpan: number }) {
  return (
    <>
      {showCut ? (
        <tr aria-hidden>
          <td colSpan={colSpan} className="!border-b-0 !py-0">
            <div className="relative my-1 border-t-2 border-dashed border-navy-400">
              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-bold uppercase tracking-wider text-navy-600">Cutoff · top {cutoffN}</span>
            </div>
          </td>
        </tr>
      ) : null}
      {children}
    </>
  );
}

function BulkSelect({ label, options, onPick, icon }: { label: string; options: { value: string; label: string }[]; onPick: (v: string) => void; icon?: React.ReactNode }) {
  return (
    <label className="inline-flex items-center gap-1 rounded-md px-1 hover:bg-white/10">
      {icon}
      <select className="cursor-pointer bg-transparent py-1 font-semibold text-white" value="" onChange={(e) => e.target.value && onPick(e.target.value)} aria-label={label}>
        <option value="" className="text-zinc-900">{label}</option>
        {options.map((o) => <option key={o.value} value={o.value} className="text-zinc-900">{o.label}</option>)}
      </select>
    </label>
  );
}

function PenaltyPanel({ ids, label, pending, run, onClose }: { ids: string[]; label: string; pending: boolean; run: (fn: () => Promise<RankResult>, after?: () => void) => void; onClose: () => void }) {
  const [type, setType] = useState<"ZERO" | "DEDUCT">("ZERO");
  const [points, setPoints] = useState(10);
  const [reason, setReason] = useState("");
  const presets = type === "ZERO" ? ["Red flag in application", "AI-generated responses", "Plagiarism", "Incomplete / ineligible"] : ["Over word limit", "Late submission", "Missing materials"];
  return (
    <Card className="border-red-200 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-navy-950">Penalize {label}</h3>
          <p className="mt-0.5 text-[13px] text-zinc-500">Changes the final score and ranking only. Reviewer scores stay as submitted, and you can remove the penalty later.</p>
        </div>
        <button onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {(["ZERO", "DEDUCT"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            className={cn("rounded-lg border px-3 py-2 text-sm font-semibold transition", type === t ? "border-navy-700 bg-navy-700 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:border-zinc-400")}
          >
            {t === "ZERO" ? "Zero out (final score = 0)" : "Deduct points"}
          </button>
        ))}
        {type === "DEDUCT" ? (
          <label className="flex items-center gap-2 text-sm font-semibold text-zinc-700">
            <input type="number" min={0.5} max={100} step={0.5} value={points} onChange={(e) => setPoints(Number(e.target.value))} className="input h-10 w-24" />
            points (out of 100)
          </label>
        ) : null}
      </div>
      <div className="mt-3">
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder="Reason (required, visible to admins)" className="input" />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {presets.map((p) => (
            <button key={p} type="button" onClick={() => setReason(p)} className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 hover:bg-zinc-200">{p}</button>
          ))}
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button disabled={pending || !reason.trim()} onClick={() => run(() => addAdjustment(ids, type, type === "ZERO" ? 0 : points, reason), onClose)}>
          {type === "ZERO" ? `Zero out ${ids.length > 1 ? `${ids.length} applications` : ""}` : `Deduct ${points}`}
        </Button>
      </div>
    </Card>
  );
}

function AiRulePanel({ formId, threshold, aiChecked, pending, run, onClose }: { formId: string; threshold: number | null; aiChecked: number; pending: boolean; run: (fn: () => Promise<RankResult>, after?: () => void) => void; onClose: () => void }) {
  const [pct, setPct] = useState(threshold !== null ? Math.round(threshold * 100) : 80);
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-bold text-navy-950">GPTZero auto-zero rule</h3>
          <p className="mt-0.5 max-w-2xl text-[13px] text-zinc-500">
            Zero out any application whose highest GPTZero AI probability (across AI-checked answers) meets the threshold. Applied live, so changing the threshold re-ranks instantly.
            Detectors produce false positives, so you can exempt individual applicants from the ranking list. {aiChecked === 0 ? "No answers have been AI-checked on this form yet." : `${aiChecked} answer(s) checked so far.`}
          </p>
        </div>
        <button onClick={onClose} aria-label="Close" className="text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm font-semibold text-zinc-700">
          Zero out if AI likelihood ≥
          <input type="number" min={1} max={100} value={pct} onChange={(e) => setPct(Math.min(100, Math.max(1, Number(e.target.value) || 1)))} className="input h-10 w-20" />%
        </label>
        <Button disabled={pending} onClick={() => run(() => setAiZeroThreshold(formId, pct), onClose)}>{threshold === null ? "Turn on" : "Update"}</Button>
        {threshold !== null ? <Button variant="secondary" disabled={pending} onClick={() => run(() => setAiZeroThreshold(formId, null), onClose)}>Turn off</Button> : null}
      </div>
    </Card>
  );
}

function TagManager({ tags, pending, run }: { tags: TagOption[]; pending: boolean; run: (fn: () => Promise<RankResult>, after?: () => void) => void }) {
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>("blue");
  return (
    <Card className="p-5">
      <h3 className="font-bold text-navy-950">Stage tags</h3>
      <p className="mt-0.5 text-[13px] text-zinc-500">Select applicants in the list, then use “Add tag” to move them to a stage. Tags are shared across forms and filterable in Email export.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {tags.map((t) => (
          <TagChip key={t.id} tag={t} onRemove={() => window.confirm(`Delete the "${t.name}" tag everywhere it's applied?`) && run(() => deleteTag(t.id))} />
        ))}
        {tags.length === 0 ? <span className="text-sm text-zinc-400">No tags yet.</span> : null}
      </div>
      <form
        className="mt-4 flex flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) run(() => createTag(name, color), () => setName(""));
        }}
      >
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="New tag, e.g. Final Round" className="input h-9 w-56 py-1 text-sm" />
        <div className="flex gap-1">
          {TAG_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c}
              onClick={() => setColor(c)}
              className={cn("h-6 w-6 rounded-full ring-2 ring-offset-1", TAG_DOT[c], color === c ? "ring-navy-700" : "ring-transparent")}
            />
          ))}
        </div>
        <Button size="sm" type="submit" disabled={pending || !name.trim()}>Create tag</Button>
      </form>
    </Card>
  );
}
