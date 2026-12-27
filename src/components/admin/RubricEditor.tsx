"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Button, Card, Notice } from "@/components/ui";
import { cn } from "@/lib/utils";
import { saveRubric, type CriterionInput } from "@/server/form-actions";

type Row = CriterionInput & { _key: string; showLevels: boolean };
let seq = 0;
const key = () => `r${Date.now().toString(36)}${seq++}`;

export function RubricEditor({ formId, initial, reviewCount }: { formId: string; initial: CriterionInput[]; reviewCount: number }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map((c) => ({ ...c, _key: key(), showLevels: c.levels.some(Boolean) })));
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ tone: "green" | "red"; text: string } | null>(null);
  const [pending, start] = useTransition();

  const patch = (k: string, p: Partial<Row>) => {
    setRows((rs) => rs.map((r) => (r._key === k ? { ...r, ...p } : r)));
    setDirty(true);
    setMsg(null);
  };
  const move = (i: number, d: -1 | 1) => {
    setRows((rs) => {
      const j = i + d;
      if (j < 0 || j >= rs.length) return rs;
      const c = [...rs];
      [c[i], c[j]] = [c[j], c[i]];
      return c;
    });
    setDirty(true);
  };

  const totalWeight = rows.reduce((a, r) => a + (r.weight || 0), 0);

  const save = () =>
    start(async () => {
      const res = await saveRubric(
        formId,
        rows.map((r) => ({
          id: r.id,
          label: r.label,
          description: r.description,
          maxScore: r.maxScore,
          weight: r.weight,
          levels: r.showLevels ? r.levels.slice(0, r.maxScore) : [],
        })),
      );
      if (res.error) setMsg({ tone: "red", text: res.error });
      else {
        const snapshot = rows;
        const idByKey = new Map(snapshot.map((r, i) => [r._key, res.ids?.[i]]));
        setRows((rs) => rs.map((r) => (idByKey.get(r._key) ? { ...r, id: idByKey.get(r._key) } : r)));
        setMsg({ tone: "green", text: "Rubric saved" });
        setDirty(false);
      }
    });

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        {reviewCount > 0 ? (
          <Notice tone="amber">
            {reviewCount} review(s) already use this rubric. Removing a criterion drops its scores; changing max scores can make existing totals incomplete.
          </Notice>
        ) : null}
        {msg ? <Notice tone={msg.tone}>{msg.text}</Notice> : null}

        {rows.length === 0 ? (
          <Card className="p-8 text-center text-sm text-zinc-500">No criteria yet. Reviewers need a rubric to score applications.</Card>
        ) : null}

        {rows.map((r, i) => (
          <Card key={r._key} className="p-5">
            <div className="flex items-start gap-3">
              <span className="mt-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-navy-50 text-sm font-bold text-navy-700">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-3">
                <input value={r.label} onChange={(e) => patch(r._key, { label: e.target.value })} placeholder="Criterion (e.g. Passion for social impact)" maxLength={200} className="input font-semibold" />
                <textarea value={r.description} onChange={(e) => patch(r._key, { description: e.target.value })} placeholder="What should reviewers look for?" rows={2} maxLength={2000} className="input text-sm" />
                <div className="flex flex-wrap items-end gap-4">
                  <label className="text-xs font-semibold text-zinc-600">
                    Scale
                    <select className="input mt-1 h-9 w-28 py-1 text-sm" value={r.maxScore} onChange={(e) => patch(r._key, { maxScore: Number(e.target.value) })}>
                      {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>1 – {n}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-zinc-600">
                    Weight
                    <input type="number" min={0.1} max={10} step={0.1} className="input mt-1 h-9 w-24 py-1 text-sm" value={r.weight} onChange={(e) => patch(r._key, { weight: Math.min(10, Math.max(0.1, Number(e.target.value) || 1)) })} />
                  </label>
                  <label className="mb-2 inline-flex items-center gap-2 text-[13px] font-medium text-zinc-700">
                    <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={r.showLevels} onChange={(e) => patch(r._key, { showLevels: e.target.checked })} />
                    Describe each score
                  </label>
                </div>
                {r.showLevels ? (
                  <div className="grid gap-2">
                    {Array.from({ length: r.maxScore }, (_, s) => (
                      <div key={s} className="flex items-center gap-2">
                        <span className="w-6 text-right text-sm font-bold text-navy-700">{s + 1}</span>
                        <input
                          className="input h-9 py-1 text-sm"
                          maxLength={300}
                          placeholder={s === 0 ? "e.g. Generic, no specifics" : s === r.maxScore - 1 ? "e.g. Exceptional, specific and compelling" : ""}
                          value={r.levels[s] ?? ""}
                          onChange={(e) => {
                            const levels = [...r.levels];
                            while (levels.length < r.maxScore) levels.push("");
                            levels[s] = e.target.value;
                            patch(r._key, { levels });
                          }}
                        />
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
              <div className="flex flex-col gap-0.5">
                <button type="button" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)} className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                <button type="button" aria-label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)} className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                <button type="button" aria-label="Delete criterion" onClick={() => { setRows((rs) => rs.filter((x) => x._key !== r._key)); setDirty(true); }} className="rounded p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
              </div>
            </div>
          </Card>
        ))}

        <div className="flex items-center justify-between">
          <Button
            variant="secondary"
            onClick={() => {
              setRows((rs) => [...rs, { _key: key(), label: "", description: "", maxScore: 5, weight: 1, levels: [], showLevels: false }]);
              setDirty(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add criterion
          </Button>
          <Button onClick={save} disabled={pending || !dirty}>{pending ? "Saving…" : "Save rubric"}</Button>
        </div>
      </div>

      <Card className="h-fit p-5">
        <h3 className="font-bold text-navy-950">How scoring works</h3>
        <p className="mt-2 text-[13px] leading-relaxed text-zinc-600">
          Reviewers click a score for every criterion. Each score is scaled to its maximum, weighted, and combined into a total out of 100.
        </p>
        <div className="mt-4 space-y-2">
          {rows.map((r) => (
            <div key={r._key}>
              <div className="flex justify-between text-xs font-semibold text-zinc-600">
                <span className="truncate pr-2">{r.label || "Untitled"}</span>
                <span>{totalWeight ? Math.round((r.weight / totalWeight) * 100) : 0}%</span>
              </div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                <div className={cn("h-full rounded-full bg-navy-600")} style={{ width: `${totalWeight ? (r.weight / totalWeight) * 100 : 0}%` }} />
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
