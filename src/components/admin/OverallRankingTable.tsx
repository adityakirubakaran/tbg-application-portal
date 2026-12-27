"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Download, Search, Tag as TagIcon, X } from "lucide-react";
import { Card, DecisionBadge, EmptyState, Notice, buttonClass } from "@/components/ui";
import { DECISIONS, DECISION_LABELS } from "@/lib/constants";
import type { TagOption } from "@/lib/tags";
import { cn } from "@/lib/utils";
import { setDecisions } from "@/server/admin-actions";
import { setTags, type RankResult } from "@/server/ranking-actions";
import type { Combine, OverallRow } from "@/server/queries";
import { TagChip } from "./RankingTable";

type Data = {
  cycle: string;
  cycles: string[];
  forms: { id: string; title: string; kind: string; rankingFlag: string }[];
  included: string[];
  rows: OverallRow[];
};

export function OverallRankingTable({ data, combine, tags }: { data: Data; combine: Combine; tags: TagOption[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [q, setQ] = useState("");
  const [flag, setFlag] = useState("");
  const [tagFilter, setTagFilter] = useState("");
  const [hideZeroed, setHideZeroed] = useState(false);
  const [cutoff, setCutoff] = useState<number | "">("");

  const included = data.forms.filter((f) => data.included.includes(f.id));
  const flags = Array.from(new Set(data.forms.map((f) => f.rankingFlag).filter(Boolean)));

  const nav = (patch: Partial<{ cycle: string; combine: Combine; exclude: string[] }>) => {
    const params = new URLSearchParams();
    params.set("cycle", patch.cycle ?? data.cycle);
    params.set("combine", patch.combine ?? combine);
    const ex = patch.exclude ?? data.forms.filter((f) => !data.included.includes(f.id)).map((f) => f.id);
    if (ex.length) params.set("exclude", ex.join(","));
    setSelected(new Set());
    start(() => router.replace(`${pathname}?${params.toString()}`, { scroll: false }));
  };
  const exportHref = (() => {
    const params = new URLSearchParams({ cycle: data.cycle, combine });
    const ex = data.forms.filter((f) => !data.included.includes(f.id)).map((f) => f.id);
    if (ex.length) params.set("exclude", ex.join(","));
    return `/api/admin/ranking/export?${params.toString()}`;
  })();

  const run = (fn: () => Promise<RankResult>) =>
    start(async () => {
      const r = await fn();
      setMsg(r.error ? { tone: "red", text: r.error } : { tone: "green", text: r.message ?? "Done" });
      router.refresh();
    });

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return data.rows.filter(
      (r) =>
        (!needle || r.name.toLowerCase().includes(needle) || r.email.includes(needle)) &&
        (!flag || (flag === "__none" ? r.flags.length === 0 : r.flags.includes(flag))) &&
        (!tagFilter || r.tags.some((t) => t.id === tagFilter)) &&
        (!hideZeroed || !r.zeroed),
    );
  }, [data.rows, q, flag, tagFilter, hideZeroed]);

  // Bulk actions apply to every included-form submission of the selected candidates.
  const selectedSubs = data.rows.filter((r) => selected.has(r.userId)).flatMap((r) => r.sources.map((s) => s.submissionId));
  const cutoffN = typeof cutoff === "number" && cutoff > 0 ? cutoff : null;
  const allChecked = visible.length > 0 && visible.every((r) => selected.has(r.userId));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="input w-auto" value={data.cycle} onChange={(e) => nav({ cycle: e.target.value, exclude: [] })} aria-label="Recruiting cycle">
          {data.cycles.map((c) => <option key={c} value={c}>{c || "No cycle"}</option>)}
        </select>
        <select className="input w-auto" value={combine} onChange={(e) => nav({ combine: e.target.value as Combine })} aria-label="Combine scores">
          <option value="max">If in several forms: best score</option>
          <option value="avg">If in several forms: average</option>
          <option value="sum">If in several forms: sum</option>
        </select>
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="input pl-9" />
        </div>
        {flags.length ? (
          <select className="input w-auto" value={flag} onChange={(e) => setFlag(e.target.value)} aria-label="Filter by flag">
            <option value="">All candidates</option>
            {flags.map((f) => <option key={f} value={f}>{f} only</option>)}
            <option value="__none">No flag</option>
          </select>
        ) : null}
        <select className="input w-auto" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} aria-label="Filter by tag">
          <option value="">All tags</option>
          {tags.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
        <div className="flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm">
          <span className="font-semibold text-zinc-700">Cutoff: top</span>
          <input type="number" min={1} value={cutoff} onChange={(e) => setCutoff(e.target.value === "" ? "" : Math.max(1, Number(e.target.value)))} className="w-14 rounded border border-zinc-200 px-1.5 py-0.5 text-sm" aria-label="Cutoff rank" />
          <button type="button" disabled={!cutoffN} onClick={() => setSelected(new Set(data.rows.filter((r) => r.rank > 0 && r.rank <= (cutoffN ?? 0)).map((r) => r.userId)))} className="font-semibold text-navy-700 hover:underline disabled:text-zinc-400 disabled:no-underline">
            Select
          </button>
        </div>
        <a href={exportHref} className={buttonClass("secondary")}><Download className="h-4 w-4" /> CSV</a>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-[13px] text-zinc-600">
        <span className="font-semibold">Forms included:</span>
        {data.forms.map((f) => {
          const on = data.included.includes(f.id);
          return (
            <button
              key={f.id}
              type="button"
              onClick={() => nav({ exclude: on ? [...data.forms.filter((x) => !data.included.includes(x.id)).map((x) => x.id), f.id] : data.forms.filter((x) => !data.included.includes(x.id) && x.id !== f.id).map((x) => x.id) })}
              className={cn("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset transition", on ? "bg-navy-700 text-white ring-navy-700" : "bg-white text-zinc-500 ring-zinc-300")}
            >
              {on ? "✓ " : ""}{f.title}{f.rankingFlag ? ` · ${f.rankingFlag}` : ""}
            </button>
          );
        })}
        <label className="ml-2 inline-flex items-center gap-1.5"><input type="checkbox" className="accent-navy-700" checked={hideZeroed} onChange={(e) => setHideZeroed(e.target.checked)} /> Hide zeroed</label>
        <span className="text-zinc-400">· A zero on any form zeroes the candidate.</span>
      </div>

      {msg ? (
        <div className="flex items-start gap-3">
          <div className="flex-1"><Notice tone={msg.tone}>{msg.text}</Notice></div>
          <button onClick={() => setMsg(null)} aria-label="Dismiss" className="mt-2 text-zinc-400 hover:text-zinc-700"><X className="h-4 w-4" /></button>
        </div>
      ) : null}

      {selected.size > 0 ? (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-xl bg-navy-900 px-4 py-2.5 text-sm text-white shadow-lg">
          <span className="font-semibold">{selected.size} candidate(s)</span>
          <span className="text-white/50">({selectedSubs.length} submissions)</span>
          <span className="mx-1 text-white/30">|</span>
          <Bulk label="Add tag" icon={<TagIcon className="h-3.5 w-3.5" />} options={tags.map((t) => ({ value: t.id, label: t.name }))} onPick={(v) => run(() => setTags(selectedSubs, [v], "add"))} />
          <Bulk label="Remove tag" options={tags.map((t) => ({ value: t.id, label: t.name }))} onPick={(v) => run(() => setTags(selectedSubs, [v], "remove"))} />
          <Bulk label="Decision" options={DECISIONS.filter((d) => d !== "REJECTED").map((d) => ({ value: d, label: DECISION_LABELS[d] }))} onPick={(v) => run(() => setDecisions(selectedSubs, v))} />
          <Bulk
            label="Reject at stage"
            options={[{ value: "auto", label: "Current stage (latest tag)" }, { value: "none", label: "Application review" }, ...tags.map((t) => ({ value: t.id, label: t.name }))]}
            onPick={(v) => window.confirm(`Reject ${selected.size} candidate(s)?`) && run(() => setDecisions(selectedSubs, "REJECTED", v))}
          />
          <button className="ml-auto rounded-md px-2 py-1 text-white/70 hover:bg-white/10" onClick={() => setSelected(new Set())}>Clear</button>
        </div>
      ) : null}

      <Card className={cn("overflow-hidden transition", pending && "opacity-70")}>
        {visible.length === 0 ? (
          <div className="p-6"><EmptyState title={data.rows.length ? "No candidates match these filters" : "No submitted applications in this cycle yet"} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th className="w-10">
                    <input type="checkbox" aria-label="Select all" className="h-4 w-4 accent-navy-700" checked={allChecked} onChange={(e) => setSelected(e.target.checked ? new Set(visible.map((r) => r.userId)) : new Set())} />
                  </th>
                  <th className="w-12">#</th>
                  <th>Candidate</th>
                  <th className="text-right">Overall</th>
                  {included.map((f) => (
                    <th key={f.id} className="text-right">
                      <Link href={`/admin/forms/${f.id}/scores`} className="block max-w-[140px] truncate hover:text-navy-700" title={f.title}>{f.title}</Link>
                    </th>
                  ))}
                  <th>Tags</th>
                  <th>Decision</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => {
                  const prev = visible[i - 1];
                  const showCut = cutoffN !== null && prev && prev.rank > 0 && prev.rank <= cutoffN && (r.rank === 0 || r.rank > cutoffN);
                  const decisions = Array.from(new Map(r.sources.map((s) => [`${s.decision}|${s.rejectedStage}`, s])).values());
                  return (
                    <Frag key={r.userId} cut={showCut ? cutoffN : null} span={6 + included.length}>
                      <tr className={cn("hover:bg-zinc-50/70", selected.has(r.userId) && "bg-navy-50/50", r.zeroed && "bg-red-50/40")}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={`Select ${r.email}`}
                            className="h-4 w-4 accent-navy-700"
                            checked={selected.has(r.userId)}
                            onChange={(e) => {
                              const next = new Set(selected);
                              if (e.target.checked) next.add(r.userId);
                              else next.delete(r.userId);
                              setSelected(next);
                            }}
                          />
                        </td>
                        <td className="font-semibold text-zinc-400">{r.rank || "—"}</td>
                        <td className="max-w-[260px]">
                          <div className="flex items-center gap-1.5">
                            <Link href={`/admin/applicants/${r.userId}`} className="truncate font-semibold text-zinc-900 hover:text-navy-700">{r.name}</Link>
                            {r.flags.map((f) => <span key={f} className="shrink-0 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-violet-800">{f}</span>)}
                          </div>
                          <div className="truncate text-[13px] text-zinc-500">{r.email}</div>
                        </td>
                        <td className="text-right"><span className={cn("text-base font-bold", r.zeroed ? "text-red-700" : "text-navy-900")}>{r.overall?.toFixed(1) ?? "—"}</span></td>
                        {included.map((f) => {
                          const s = r.sources.find((x) => x.formId === f.id);
                          return (
                            <td key={f.id} className="text-right tabular-nums">
                              {!s ? <span className="text-zinc-300">—</span> : (
                                <span className={cn(s.zeroed ? "font-semibold text-red-700" : "text-zinc-700")} title={s.adjusted && s.avg !== null ? `Reviewer avg ${s.avg.toFixed(1)}` : undefined}>
                                  {s.final?.toFixed(1) ?? "unscored"}{s.adjusted && !s.zeroed ? "*" : ""}
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="min-w-[140px]"><div className="flex flex-wrap gap-1">{r.tags.map((t) => <TagChip key={t.id} tag={t} />)}</div></td>
                        <td><div className="flex flex-wrap gap-1">{decisions.map((s) => <DecisionBadge key={s.submissionId} decision={s.decision} stage={s.rejectedStage} />)}</div></td>
                      </tr>
                    </Frag>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <p className="text-xs text-zinc-500">* penalized on that form. Penalties and the GPTZero rule are managed on each form&apos;s Ranking tab; this page combines the resulting final scores.</p>
    </div>
  );
}

function Frag({ children, cut, span }: { children: React.ReactNode; cut: number | null; span: number }) {
  return (
    <>
      {cut !== null ? (
        <tr aria-hidden>
          <td colSpan={span} className="!border-b-0 !py-0">
            <div className="relative my-1 border-t-2 border-dashed border-navy-400">
              <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 bg-white px-2 text-[11px] font-bold uppercase tracking-wider text-navy-600">Cutoff · top {cut}</span>
            </div>
          </td>
        </tr>
      ) : null}
      {children}
    </>
  );
}

function Bulk({ label, options, onPick, icon }: { label: string; options: { value: string; label: string }[]; onPick: (v: string) => void; icon?: React.ReactNode }) {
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
