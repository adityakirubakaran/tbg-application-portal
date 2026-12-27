import { EyeOff, FileText, Sparkles } from "lucide-react";
import type { FileRef, QuestionDef } from "@/lib/forms/questions";
import { cn } from "@/lib/utils";

export type AiInfo = { status: string; aiProbability: number | null; predictedClass: string | null; error: string | null };
export type AnswerItem = { q: QuestionDef; value: unknown; files?: FileRef[]; ai?: AiInfo | null; redacted?: boolean };

/** Read-only rendering of a submission. Server component — used by both reviewer (redacted) and admin views. */
export function AnswerList({ items, neutralFileNames = false }: { items: AnswerItem[]; neutralFileNames?: boolean }) {
  return (
    <div className="space-y-5">
      {items.map(({ q, value, files, ai, redacted }) =>
        q.type === "SECTION" ? (
          <div key={q.id} className="border-b border-zinc-200 pb-2 pt-3">
            <h3 className="text-[13px] font-bold uppercase tracking-[0.12em] text-navy-600">{q.label}</h3>
          </div>
        ) : (
          <div key={q.id}>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-[15px] font-semibold text-zinc-900">{q.label}</h4>
              {q.isPii && !redacted ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-200">
                  <EyeOff className="h-3 w-3" /> Hidden from reviewers
                </span>
              ) : null}
              {ai ? <AiBadge ai={ai} /> : null}
            </div>
            <div className="mt-1.5">
              {redacted ? (
                <p className="text-sm italic text-zinc-400">Hidden for blind review</p>
              ) : (
                <AnswerValueView q={q} value={value} files={files ?? []} neutral={neutralFileNames} />
              )}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

function AnswerValueView({ q, value, files, neutral }: { q: QuestionDef; value: unknown; files: FileRef[]; neutral: boolean }) {
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
    return <p className="text-sm italic text-zinc-400">No answer</p>;
  }
  if (q.type === "FILE_UPLOAD") {
    return (
      <ul className="space-y-1.5">
        {files.map((f, i) => (
          <li key={f.id}>
            <a href={`/api/files/${f.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm font-medium text-navy-800 hover:border-navy-300 hover:bg-navy-50">
              <FileText className="h-4 w-4" />
              {neutral ? `Attachment ${i + 1} (${f.mimeType === "application/pdf" ? "PDF" : f.mimeType.startsWith("image/") ? "image" : "document"})` : f.name}
              <span className="text-xs font-normal text-zinc-500">{Math.max(1, Math.round(f.size / 1024))} KB</span>
            </a>
          </li>
        ))}
      </ul>
    );
  }
  if (Array.isArray(value)) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {value.map((v) => (
          <span key={String(v)} className="rounded-full bg-navy-50 px-2.5 py-0.5 text-sm text-navy-800 ring-1 ring-navy-100">{String(v)}</span>
        ))}
      </div>
    );
  }
  if (q.type === "URL" && typeof value === "string") {
    return (
      <a href={value} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-[15px] text-navy-700 underline">
        {value}
      </a>
    );
  }
  if (q.type === "LINEAR_SCALE") {
    return (
      <p className="text-[15px] text-zinc-800">
        <strong>{String(value)}</strong> <span className="text-zinc-500">on a {q.config.scaleMin ?? 1}–{q.config.scaleMax ?? 5} scale</span>
      </p>
    );
  }
  const text = String(value);
  return (
    <div className={cn("whitespace-pre-wrap break-words text-[15px] leading-relaxed text-zinc-800", q.type === "LONG_TEXT" && "rounded-lg bg-zinc-50 px-4 py-3")}>
      {text}
    </div>
  );
}

export function AiBadge({ ai }: { ai: AiInfo }) {
  if (ai.status === "error") {
    return <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-600" title={ai.error ?? ""}><Sparkles className="h-3 w-3" /> AI check failed</span>;
  }
  if (ai.status === "skipped" || ai.aiProbability === null) {
    return <span className="inline-flex items-center gap-1 rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-semibold text-zinc-500" title={ai.error ?? ""}><Sparkles className="h-3 w-3" /> Too short for AI check</span>;
  }
  const pct = Math.round(ai.aiProbability * 100);
  const tone = pct >= 70 ? "bg-red-50 text-red-700 ring-red-200" : pct >= 40 ? "bg-amber-50 text-amber-800 ring-amber-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200";
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset", tone)}
      title="GPTZero estimate of AI-generated text. An indicator only — not proof."
    >
      <Sparkles className="h-3 w-3" /> {pct}% likely AI{ai.predictedClass ? ` · ${ai.predictedClass}` : ""}
    </span>
  );
}
