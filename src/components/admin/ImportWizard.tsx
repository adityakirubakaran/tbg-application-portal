"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, FileUp, Trash2, UserPlus, Users } from "lucide-react";
import { Badge, Button, Card, Notice } from "@/components/ui";
import { CsvError, parseCsv } from "@/lib/csv-parse";
import { NEW_QUESTION_TYPES, suggestMapping, type ColumnMapping, type RowOverride, type RowPreview } from "@/lib/import";
import { QUESTION_TYPE_LABELS, type QuestionType } from "@/lib/forms/questions";
import { cn, formatDate } from "@/lib/utils";
import { commitImport, deleteImportBatch, previewImport, type ImportResult } from "@/server/import-actions";

type Batch = { id: string; filename: string; createdAt: string; created: number; updated: number; skipped: number; accounts: number; live: number };
type Q = { id: string; label: string; type: string };

const KIND_OPTIONS: { value: string; label: string }[] = [
  { value: "ignore", label: "Don't import" },
  { value: "email", label: "Applicant email (used to match accounts)" },
  { value: "name", label: "Full name" },
  { value: "firstName", label: "First name" },
  { value: "lastName", label: "Last name" },
  { value: "submittedAt", label: "Submission timestamp" },
];

function mappingValue(m: ColumnMapping): string {
  if (m.kind === "question") return `q:${m.questionId}`;
  if (m.kind === "new") return `new:${m.type}`;
  return m.kind;
}

export function ImportWizard({ formId, formKind, hasRubric, questions, batches }: { formId: string; formKind: string; hasRubric: boolean; questions: Q[]; batches: Batch[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [csv, setCsv] = useState("");
  const [filename, setFilename] = useState("import.csv");
  const [table, setTable] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping[]>([]);
  const [preview, setPreview] = useState<RowPreview[] | null>(null);
  const [overrides, setOverrides] = useState<Record<string, RowOverride>>({});
  const [emailDrafts, setEmailDrafts] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [showAll, setShowAll] = useState(false);

  const headers = table?.[0] ?? [];
  const rows = useMemo(() => table?.slice(1) ?? [], [table]);

  const load = (text: string, name: string) => {
    setError(null);
    if (text.length > 5_000_000) return setError("That file is over 5 MB. Split it into smaller files.");
    try {
      const t = parseCsv(text);
      if (t.length < 2) return setError("The CSV needs a header row and at least one response.");
      setCsv(text);
      setFilename(name);
      setTable(t);
      setMapping(suggestMapping(t[0], t.slice(1), questions));
      setPreview(null);
      setOverrides({});
      setStep(2);
    } catch (e) {
      setError(e instanceof CsvError ? e.message : "Couldn't read that file as CSV.");
    }
  };

  const setCol = (i: number, value: string) => {
    setMapping((ms) =>
      ms.map((m, j) => {
        if (j !== i) return m;
        if (value.startsWith("q:")) return { kind: "question", questionId: value.slice(2) };
        if (value.startsWith("new:")) {
          const type = value.slice(4) as (typeof NEW_QUESTION_TYPES)[number];
          return { kind: "new", type, label: m.kind === "new" ? m.label : headers[i] || `Column ${i + 1}`, isPii: m.kind === "new" ? m.isPii : false, aiCheck: type === "LONG_TEXT" && (m.kind === "new" ? m.aiCheck : false) };
        }
        return { kind: value } as ColumnMapping;
      }),
    );
    setPreview(null);
  };

  const runPreview = () =>
    start(async () => {
      setError(null);
      const r = await previewImport({ formId, csv, mapping });
      if (r.error) return setError(r.error);
      setPreview(r.rows ?? []);
      setOverrides({});
      setStep(3);
    });

  const effective = (r: RowPreview): "ok" | "needs" | "skip" => {
    const o = overrides[r.index];
    if (o?.action === "skip") return "skip";
    if (o) return "ok";
    if (r.status === "matched" || r.status === "new") return "ok";
    if (r.status === "duplicate") return "skip";
    return "needs";
  };
  const counts = preview
    ? {
        matched: preview.filter((r) => r.status === "matched" && !overrides[r.index]).length,
        created: preview.filter((r) => r.status === "new" && !overrides[r.index]).length,
        resolved: preview.filter((r) => overrides[r.index] && overrides[r.index].action !== "skip").length,
        needs: preview.filter((r) => effective(r) === "needs").length,
        skipped: preview.filter((r) => effective(r) === "skip").length,
        updates: preview.filter((r) => r.existingSubmission && effective(r) === "ok").length,
      }
    : null;
  const importable = preview ? preview.filter((r) => effective(r) === "ok").length : 0;

  const commit = () =>
    start(async () => {
      setError(null);
      const r = await commitImport({ formId, csv, mapping, filename, overrides });
      if (r.error) return setError(r.error);
      setResult(r);
      setStep(4);
      router.refresh();
    });

  const attention = preview?.filter((r) => r.status === "needs_match" || r.status === "staff" || r.status === "duplicate") ?? [];
  const listed = showAll ? (preview ?? []) : attention;

  return (
    <div className="space-y-6">
      {formKind !== "EXTERNAL" ? (
        <Notice tone="navy">
          Importing into a portal-native form. For applications run elsewhere (e.g. the URM application with partner clubs), create a form of type <strong>External (imported)</strong> so applicants can&apos;t fill it here and it gets its own rubric and ranking flag.
        </Notice>
      ) : null}

      <ol className="flex flex-wrap gap-2 text-sm">
        {["Upload", "Map columns", "Match applicants", "Done"].map((s, i) => (
          <li key={s} className={cn("flex items-center gap-2 rounded-full px-3 py-1 font-semibold", step === i + 1 ? "bg-navy-700 text-white" : step > i + 1 ? "bg-navy-50 text-navy-700" : "bg-zinc-100 text-zinc-500")}>
            <span>{i + 1}</span> {s}
          </li>
        ))}
      </ol>

      {error ? <Notice tone="red">{error}</Notice> : null}

      {step === 1 ? (
        <Card className="p-6">
          <h2 className="font-bold text-navy-950">Upload the responses</h2>
          <p className="mt-1 text-sm text-zinc-600">From Google Forms: Responses → the Sheets icon → File → Download → Comma-separated values (.csv). The first row must be the column headers.</p>
          <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50/50 px-6 py-10 text-center transition hover:border-navy-400 hover:bg-navy-50/40">
            <FileUp className="h-7 w-7 text-navy-600" />
            <span className="mt-2 text-sm font-semibold text-zinc-800">Choose a .csv file</span>
            <span className="text-xs text-zinc-500">Up to 5 MB · 5,000 rows</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) load(await f.text(), f.name);
              }}
            />
          </label>
          <details className="mt-4">
            <summary className="cursor-pointer text-sm font-semibold text-navy-700">Or paste CSV text</summary>
            <PasteBox onLoad={(t) => load(t, "pasted.csv")} />
          </details>
        </Card>
      ) : null}

      {step === 2 && table ? (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-5 py-4">
            <div>
              <h2 className="font-bold text-navy-950">Map {headers.length} columns from {filename}</h2>
              <p className="text-[13px] text-zinc-500">{rows.length} responses. Pick an existing question, create a new one, or skip each column. We guessed based on the headers.</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
              <Button onClick={runPreview} disabled={pending}>{pending ? "Matching…" : "Match applicants →"}</Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Sample values</th>
                  <th className="w-[360px]">Import as</th>
                </tr>
              </thead>
              <tbody>
                {headers.map((h, i) => {
                  const m = mapping[i];
                  return (
                    <tr key={i} className={m.kind === "ignore" ? "opacity-60" : undefined}>
                      <td className="max-w-[240px] font-semibold text-zinc-900"><span className="line-clamp-2">{h || `Column ${i + 1}`}</span></td>
                      <td className="max-w-[320px] text-[13px] text-zinc-500">
                        {rows.slice(0, 3).map((r, k) => <div key={k} className="truncate">{r[i] || <span className="italic text-zinc-300">empty</span>}</div>)}
                      </td>
                      <td>
                        <select className="input h-9 py-1 text-sm" value={mappingValue(m)} onChange={(e) => setCol(i, e.target.value)} aria-label={`Import ${h} as`}>
                          <optgroup label="Applicant">
                            {KIND_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                          </optgroup>
                          {questions.length ? (
                            <optgroup label="Existing question">
                              {questions.map((q) => <option key={q.id} value={`q:${q.id}`}>{q.label.slice(0, 70)}</option>)}
                            </optgroup>
                          ) : null}
                          <optgroup label="Create a new question">
                            {NEW_QUESTION_TYPES.map((t) => <option key={t} value={`new:${t}`}>New: {QUESTION_TYPE_LABELS[t as QuestionType]}</option>)}
                          </optgroup>
                        </select>
                        {m.kind === "new" ? (
                          <div className="mt-2 space-y-1.5">
                            <input
                              className="input h-8 py-0 text-[13px]"
                              value={m.label}
                              maxLength={500}
                              aria-label="New question title"
                              onChange={(e) => setMapping((ms) => ms.map((x, j) => (j === i && x.kind === "new" ? { ...x, label: e.target.value } : x)))}
                            />
                            <div className="flex gap-4 text-xs text-zinc-600">
                              <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-navy-700" checked={m.isPii} onChange={(e) => setMapping((ms) => ms.map((x, j) => (j === i && x.kind === "new" ? { ...x, isPii: e.target.checked } : x)))} /> Hide from reviewers</label>
                              {m.type === "LONG_TEXT" ? (
                                <label className="inline-flex items-center gap-1.5"><input type="checkbox" className="accent-navy-700" checked={m.aiCheck} onChange={(e) => setMapping((ms) => ms.map((x, j) => (j === i && x.kind === "new" ? { ...x, aiCheck: e.target.checked } : x)))} /> AI check</label>
                              ) : null}
                            </div>
                          </div>
                        ) : m.kind === "email" ? (
                          <p className="mt-1 text-xs text-zinc-500">Matched to Berkeley accounts; also saved (hidden from reviewers) as “Email (as submitted)”.</p>
                        ) : m.kind === "name" || m.kind === "firstName" || m.kind === "lastName" ? (
                          <p className="mt-1 text-xs text-zinc-500">Saved as the hidden “Full name” question and used to suggest matches.</p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ) : null}

      {step === 3 && preview && counts ? (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat icon={<Users className="h-4 w-4" />} label="Matched to existing accounts" value={counts.matched} />
            <Stat icon={<UserPlus className="h-4 w-4" />} label="New Berkeley accounts" value={counts.created} />
            <Stat icon={<CheckCircle2 className="h-4 w-4" />} label="Matched by you" value={counts.resolved} />
            <Stat icon={<AlertTriangle className="h-4 w-4" />} label="Need matching" value={counts.needs} warn={counts.needs > 0} />
            <Stat label="Skipped" value={counts.skipped} />
          </div>
          {counts.updates ? <Notice tone="amber">{counts.updates} applicant(s) already have a submission on this form; their mapped answers will be updated. Reviews are kept.</Notice> : null}

          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-5 py-4">
              <div>
                <h2 className="font-bold text-navy-950">{showAll ? "All rows" : attention.length ? "Rows that need your attention" : "Every row matched"}</h2>
                <p className="text-[13px] text-zinc-500">
                  Applicants who used a personal email elsewhere need to be matched to their <strong>@berkeley.edu</strong> account: pick a suggested match, type their Berkeley email (an account is created if needed), or skip the row.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-sm text-zinc-600"><input type="checkbox" className="accent-navy-700" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show all {preview.length} rows</label>
            </div>
            {listed.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-zinc-500">Nothing to fix. {importable} applicants are ready to import.</p>
            ) : (
              <div className="max-h-[560px] overflow-y-auto">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th className="w-14">Row</th>
                      <th>From the CSV</th>
                      <th>Status</th>
                      <th className="w-[420px]">Match to account</th>
                    </tr>
                  </thead>
                  <tbody>
                    {listed.map((r) => {
                      const o = overrides[r.index];
                      const eff = effective(r);
                      return (
                        <tr key={r.index} className={cn(eff === "needs" && "bg-amber-50/50", eff === "skip" && "opacity-50")}>
                          <td className="text-zinc-400">{r.index + 2}</td>
                          <td>
                            <div className="font-semibold text-zinc-900">{r.name || <span className="italic text-zinc-400">no name</span>}</div>
                            <div className="font-mono text-[12px] text-zinc-500">{r.email || "no email"}</div>
                          </td>
                          <td>
                            <RowBadge r={r} o={o} />
                          </td>
                          <td>
                            {o && o.action !== "skip" ? (
                              <div className="flex items-center justify-between gap-2 text-sm">
                                <span className="font-medium text-emerald-800">→ {o.action === "email" ? o.email : r.suggestions.find((s) => s.id === o.userId)?.email ?? "selected account"}</span>
                                <button
                                  className="text-xs font-semibold text-zinc-500 hover:underline"
                                  onClick={() =>
                                    setOverrides((x) => {
                                      const next = { ...x };
                                      delete next[r.index];
                                      return next;
                                    })
                                  }
                                >
                                  Undo
                                </button>
                              </div>
                            ) : o?.action === "skip" && r.status !== "matched" && r.status !== "new" ? (
                              <div className="flex items-center justify-between gap-2 text-sm text-zinc-500">
                                <span>Skipped — not imported</span>
                                <button
                                  className="text-xs font-semibold text-zinc-500 hover:underline"
                                  onClick={() =>
                                    setOverrides((x) => {
                                      const next = { ...x };
                                      delete next[r.index];
                                      return next;
                                    })
                                  }
                                >
                                  Undo
                                </button>
                              </div>
                            ) : r.status === "duplicate" ? (
                              <span className="text-sm text-zinc-500">Same applicant as an earlier row — skipped automatically</span>
                            ) : r.status === "matched" || r.status === "new" ? (
                              <div className="flex items-center justify-between gap-2 text-sm text-zinc-600">
                                <span>{r.status === "matched" ? `${r.user?.name} · ${r.user?.email}` : `Create ${r.email}`}</span>
                                <button className="text-xs font-semibold text-zinc-500 hover:underline" onClick={() =>
                                    setOverrides((x) => {
                                      const next = { ...x };
                                      if (o?.action === "skip") delete next[r.index];
                                      else next[r.index] = { action: "skip" };
                                      return next;
                                    })
                                  }>
                                  {o?.action === "skip" ? "Include" : "Skip"}
                                </button>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {r.suggestions.length ? (
                                  <div className="flex flex-wrap gap-1.5">
                                    {r.suggestions.map((s) => (
                                      <button key={s.id} type="button" onClick={() => setOverrides((x) => ({ ...x, [r.index]: { action: "user", userId: s.id } }))} className="rounded-full bg-navy-50 px-2.5 py-0.5 text-xs font-semibold text-navy-800 ring-1 ring-navy-200 hover:bg-navy-100" title="Name match">
                                        Use {s.name} · {s.email}
                                      </button>
                                    ))}
                                  </div>
                                ) : null}
                                <div className="flex gap-1.5">
                                  <input
                                    className="input h-8 py-0 font-mono text-[13px]"
                                    placeholder="their@berkeley.edu"
                                    value={emailDrafts[r.index] ?? ""}
                                    onChange={(e) => setEmailDrafts((d) => ({ ...d, [r.index]: e.target.value }))}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        const v = (emailDrafts[r.index] ?? "").trim().toLowerCase();
                                        if (/^[a-z0-9._%+-]+@berkeley\.edu$/.test(v)) setOverrides((x) => ({ ...x, [r.index]: { action: "email", email: v } }));
                                      }
                                    }}
                                  />
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    disabled={!/^[a-z0-9._%+-]+@berkeley\.edu$/i.test((emailDrafts[r.index] ?? "").trim())}
                                    onClick={() => setOverrides((x) => ({ ...x, [r.index]: { action: "email", email: (emailDrafts[r.index] ?? "").trim().toLowerCase() } }))}
                                  >
                                    Match
                                  </Button>
                                  <Button size="sm" variant="ghost" onClick={() => setOverrides((x) => ({ ...x, [r.index]: { action: "skip" } }))}>Skip</Button>
                                </div>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 bg-zinc-50/60 px-5 py-4">
              <span className="text-sm text-zinc-600">
                {counts.needs ? <span className="font-semibold text-amber-800">{counts.needs} row(s) still need a match and will be skipped. </span> : null}
                Ready to import <strong>{importable}</strong> applicant(s).
              </span>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setStep(2)}>Back to columns</Button>
                <Button onClick={commit} disabled={pending || importable === 0}>{pending ? "Importing…" : `Import ${importable} applicant(s)`}</Button>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {step === 4 && result ? (
        <Card className="p-6">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="mt-0.5 h-6 w-6 text-emerald-600" />
            <div>
              <h2 className="text-lg font-bold text-navy-950">Import complete</h2>
              <p className="mt-1 text-sm text-zinc-600">
                {result.created} new submission(s), {result.updated} updated, {result.accounts} new applicant account(s), {result.skipped} row(s) skipped.
              </p>
              {result.skippedRows?.length ? (
                <ul className="mt-3 max-h-48 list-disc overflow-y-auto pl-5 text-[13px] text-zinc-600">
                  {result.skippedRows.map((s) => <li key={s.row}>Row {s.row}: {s.reason}</li>)}
                </ul>
              ) : null}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link href={`/admin/forms/${formId}/responses`} className="inline-flex h-10 items-center rounded-lg bg-navy-700 px-4 text-sm font-semibold text-white hover:bg-navy-800">Assign reviewers</Link>
                {!hasRubric ? <Link href={`/admin/forms/${formId}/rubric`} className="inline-flex h-10 items-center rounded-lg border border-zinc-300 bg-white px-4 text-sm font-semibold text-zinc-800 hover:bg-zinc-50">Set up the rubric</Link> : null}
                <Button variant="secondary" onClick={() => { setStep(1); setTable(null); setResult(null); }}>Import another file</Button>
              </div>
            </div>
          </div>
        </Card>
      ) : null}

      {batches.length ? (
        <Card className="overflow-hidden">
          <div className="border-b border-zinc-100 px-5 py-3"><h3 className="font-bold text-navy-950">Past imports</h3></div>
          <table className="table-base">
            <thead>
              <tr>
                <th>File</th>
                <th>When</th>
                <th className="text-right">New</th>
                <th className="text-right">Updated</th>
                <th className="text-right">Accounts</th>
                <th className="text-right">Skipped</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => (
                <tr key={b.id}>
                  <td className="font-medium">{b.filename}</td>
                  <td className="text-zinc-500">{formatDate(b.createdAt, true)}</td>
                  <td className="text-right">{b.created}</td>
                  <td className="text-right">{b.updated}</td>
                  <td className="text-right">{b.accounts}</td>
                  <td className="text-right">{b.skipped}</td>
                  <td className="text-right">
                    <button
                      disabled={pending}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-zinc-500 hover:bg-red-50 hover:text-red-700"
                      onClick={() =>
                        window.confirm(`Delete the ${b.live} submission(s) from this import, including any reviews? Applicant accounts are kept.`) &&
                        start(async () => {
                          const r = await deleteImportBatch(b.id);
                          if (r.error) setError(r.error);
                          router.refresh();
                        })
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Undo import
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      ) : null}
    </div>
  );
}

function PasteBox({ onLoad }: { onLoad: (t: string) => void }) {
  const [t, setT] = useState("");
  return (
    <div className="mt-2 space-y-2">
      <textarea value={t} onChange={(e) => setT(e.target.value)} rows={6} className="input font-mono text-xs" placeholder={"Timestamp,Email Address,Full Name,Why do you want to join?\n..."} />
      <Button size="sm" variant="secondary" disabled={!t.trim()} onClick={() => onLoad(t)}>Use pasted text</Button>
    </div>
  );
}

function Stat({ label, value, icon, warn }: { label: string; value: number; icon?: React.ReactNode; warn?: boolean }) {
  return (
    <div className={cn("card p-4", warn && "border-amber-300 bg-amber-50/60")}>
      <div className="flex items-center gap-1.5 text-[12px] font-semibold text-zinc-500">{icon}{label}</div>
      <div className={cn("mt-1 text-2xl font-bold", warn ? "text-amber-800" : "text-navy-950")}>{value}</div>
    </div>
  );
}

function RowBadge({ r, o }: { r: RowPreview; o?: RowOverride }) {
  if (o?.action === "skip") return <Badge>Skipped</Badge>;
  if (o) return <Badge tone="green">Matched by you</Badge>;
  switch (r.status) {
    case "matched":
      return <Badge tone="green">{r.existingSubmission ? "Matched · will update" : "Matched"}</Badge>;
    case "new":
      return <Badge tone="blue">New account</Badge>;
    case "duplicate":
      return <Badge>Duplicate row</Badge>;
    case "staff":
      return <Badge tone="red">Staff email</Badge>;
    default:
      return <Badge tone="amber">{r.email ? "Not a Berkeley email" : "No email"}</Badge>;
  }
}
