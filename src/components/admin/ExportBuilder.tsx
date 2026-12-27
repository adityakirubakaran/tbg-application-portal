"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { DECISIONS, DECISION_LABELS } from "@/lib/constants";
import { TAG_CLASSES, tagColor, type TagOption } from "@/lib/tags";
import { cn } from "@/lib/utils";

type Cond = { formId: string; state: "SUBMITTED" | "DRAFT" | "STARTED" | "NOT_STARTED"; decisions: string[]; tags: string[]; rejectedStages: string[] };
type Filter = { match: "ALL" | "ANY"; conditions: Cond[] };

const STATES: Record<Cond["state"], string> = {
  SUBMITTED: "submitted",
  DRAFT: "started but didn't submit",
  STARTED: "started (any)",
  NOT_STARTED: "has not started",
};

function encode(f: Filter) {
  const bytes = new TextEncoder().encode(JSON.stringify(f));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function ExportBuilder({ forms, initial, tags }: { forms: { id: string; title: string; kind: string; cycle: string }[]; initial: Filter; tags: TagOption[] }) {
  const router = useRouter();
  const [f, setF] = useState<Filter>(initial);
  const [pending, start] = useTransition();
  const apply = (next: Filter) => {
    setF(next);
    start(() => router.replace(`/admin/export?f=${encode(next)}`, { scroll: false }));
  };
  const patch = (i: number, p: Partial<Cond>) => apply({ ...f, conditions: f.conditions.map((c, j) => (j === i ? { ...c, ...p } : c)) });

  const presets: { label: string; build: () => Filter | null }[] = [
    {
      label: "Interested, hasn't applied",
      build: () => {
        const interest = forms.find((x) => x.kind === "INTEREST");
        const app = forms.find((x) => x.kind === "APPLICATION");
        if (!interest || !app) return null;
        return { match: "ALL", conditions: [{ formId: interest.id, state: "SUBMITTED", decisions: [], tags: [], rejectedStages: [] }, { formId: app.id, state: "NOT_STARTED", decisions: [], tags: [], rejectedStages: [] }] };
      },
    },
    {
      label: "Unfinished applications",
      build: () => {
        const app = forms.find((x) => x.kind === "APPLICATION");
        return app ? { match: "ALL", conditions: [{ formId: app.id, state: "DRAFT", decisions: [], tags: [], rejectedStages: [] }] } : null;
      },
    },
    {
      label: "Invited to interview",
      build: () => {
        const app = forms.find((x) => x.kind === "APPLICATION");
        return app ? { match: "ALL", conditions: [{ formId: app.id, state: "SUBMITTED", decisions: ["INTERVIEW"], tags: [], rejectedStages: [] }] } : null;
      },
    },
    ...tags.map((t) => ({
      label: `Tagged “${t.name}”`,
      build: (): Filter => ({ match: "ALL", conditions: [{ formId: "ANY", state: "SUBMITTED", decisions: [], tags: [t.id], rejectedStages: [] }] }),
    })),
    {
      label: "Rejected at application review",
      build: (): Filter => ({ match: "ALL", conditions: [{ formId: "ANY", state: "SUBMITTED", decisions: [], tags: [], rejectedStages: ["none"] }] }),
    },
    ...tags.map((t) => ({
      label: `Rejected at ${t.name}`,
      build: (): Filter => ({ match: "ALL", conditions: [{ formId: "ANY", state: "SUBMITTED", decisions: [], tags: [], rejectedStages: [t.id] }] }),
    })),
  ];

  return (
    <Card className={cn("p-5 transition", pending && "opacity-70")}>
      <h2 className="font-bold text-navy-950">Filters</h2>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {presets.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => {
              const built = p.build();
              if (built) apply(built);
              else window.alert("Create an interest form and an application first.");
            }}
            className="rounded-full bg-navy-50 px-3 py-1 text-xs font-semibold text-navy-700 ring-1 ring-navy-100 hover:bg-navy-100"
          >
            {p.label}
          </button>
        ))}
      </div>

      {f.conditions.length > 1 ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-zinc-700">
          Match
          <select className="input h-8 w-auto py-0 text-sm" value={f.match} onChange={(e) => apply({ ...f, match: e.target.value as Filter["match"] })}>
            <option value="ALL">all</option>
            <option value="ANY">any</option>
          </select>
          of these conditions
        </div>
      ) : null}

      <div className="mt-4 space-y-3">
        {f.conditions.length === 0 ? <p className="text-sm text-zinc-500">No filters — every applicant account is included.</p> : null}
        {f.conditions.map((c, i) => (
          <div key={i} className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3">
            <div className="flex items-start gap-2">
              <div className="flex-1 space-y-2">
                <select className="input h-9 py-1 text-sm" value={c.formId} onChange={(e) => patch(i, { formId: e.target.value })} aria-label="Form">
                  <option value="ANY">Any form (e.g. main or URM application)</option>
                  {forms.map((x) => <option key={x.id} value={x.id}>{x.title}{x.cycle ? ` (${x.cycle})` : ""}</option>)}
                </select>
                <select className="input h-9 py-1 text-sm" value={c.state} onChange={(e) => patch(i, { state: e.target.value as Cond["state"], decisions: [], rejectedStages: [], tags: e.target.value === "NOT_STARTED" ? [] : c.tags })} aria-label="State">
                  {Object.entries(STATES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                {c.state === "SUBMITTED" ? (
                  <div className="flex flex-wrap gap-1">
                    {DECISIONS.map((d) => {
                      const on = c.decisions.includes(d);
                      return (
                        <button
                          key={d}
                          type="button"
                          onClick={() => patch(i, { decisions: on ? c.decisions.filter((x) => x !== d) : [...c.decisions, d] })}
                          className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", on ? "bg-navy-700 text-white ring-navy-700" : "bg-white text-zinc-600 ring-zinc-300")}
                        >
                          {DECISION_LABELS[d]}
                        </button>
                      );
                    })}
                    <span className="self-center text-[11px] text-zinc-400">{c.rejectedStages?.length ? "(ignored: filtering by rejection stage)" : c.decisions.length ? "" : "any decision"}</span>
                  </div>
                ) : null}
                {c.state === "SUBMITTED" ? (
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[11px] font-semibold text-zinc-500">Rejected at:</span>
                    {[{ id: "none", name: "Application review" }, ...tags].map((t) => {
                      const on = (c.rejectedStages ?? []).includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => patch(i, { rejectedStages: on ? c.rejectedStages.filter((x) => x !== t.id) : [...(c.rejectedStages ?? []), t.id] })}
                          className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", on ? "bg-red-600 text-white ring-red-600" : "bg-white text-zinc-500 ring-zinc-300")}
                        >
                          {t.name}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
                {c.state !== "NOT_STARTED" && tags.length ? (
                  <div className="flex flex-wrap gap-1">
                    {tags.map((t) => {
                      const on = (c.tags ?? []).includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => patch(i, { tags: on ? c.tags.filter((x) => x !== t.id) : [...(c.tags ?? []), t.id] })}
                          className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", on ? TAG_CLASSES[tagColor(t.color)] : "bg-white text-zinc-400 ring-zinc-200")}
                        >
                          {on ? "✓ " : ""}{t.name}
                        </button>
                      );
                    })}
                    <span className="self-center text-[11px] text-zinc-400">{(c.tags ?? []).length ? "has any of these tags" : "any tags"}</span>
                  </div>
                ) : null}
              </div>
              <button type="button" aria-label="Remove condition" onClick={() => apply({ ...f, conditions: f.conditions.filter((_, j) => j !== i) })} className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700">
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
      <Button
        variant="secondary"
        size="sm"
        className="mt-3"
        disabled={forms.length === 0 || f.conditions.length >= 10}
        onClick={() => apply({ ...f, conditions: [...f.conditions, { formId: forms[0].id, state: "SUBMITTED", decisions: [], tags: [], rejectedStages: [] }] })}
      >
        <Plus className="h-4 w-4" /> Add condition
      </Button>
    </Card>
  );
}
