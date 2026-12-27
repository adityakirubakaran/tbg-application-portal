"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { CheckCircle2, FileText, Loader2, Lock, Paperclip, Upload, X } from "lucide-react";
import { Button, Notice } from "@/components/ui";
import {
  FILE_KINDS,
  validateAnswer,
  wordCount,
  type AnswerMap,
  type AnswerValue,
  type FileRef,
  type QuestionDef,
} from "@/lib/forms/questions";
import { cn, formatDate } from "@/lib/utils";
import { saveDraft, submitForm } from "@/server/submission-actions";

type Mode = "edit" | "preview" | "readonly";

export function FormFiller({
  form,
  email,
  questions,
  initialAnswers,
  initialFiles,
  mode,
  submittedAt,
}: {
  form: {
    id: string;
    title: string;
    description: string;
    cycle: string;
    confirmationMessage: string;
    closesAt: string | null;
    allowEditAfterSubmit: boolean;
  };
  email: string;
  questions: QuestionDef[];
  initialAnswers: AnswerMap;
  initialFiles: Record<string, FileRef>;
  mode: Mode;
  submittedAt: string | null;
}) {
  const router = useRouter();
  const [answers, setAnswers] = useState<AnswerMap>(initialAnswers);
  const [files, setFiles] = useState<Record<string, FileRef>>(initialFiles);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [done, setDone] = useState<null | "submitted" | "updated">(null);
  const [submitting, startSubmit] = useTransition();
  const dirtyRef = useRef<Set<string>>(new Set());
  const answersRef = useRef(answers);
  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const editable = mode === "edit";
  const alreadySubmitted = Boolean(submittedAt);
  const autosave = editable && !alreadySubmitted;

  const flush = useCallback(async () => {
    if (!autosave || dirtyRef.current.size === 0) return;
    const keys = [...dirtyRef.current];
    dirtyRef.current.clear();
    const payload: Record<string, unknown> = {};
    for (const k of keys) payload[k] = answersRef.current[k] ?? null;
    setSaveState("saving");
    try {
      const res = await saveDraft({ formId: form.id, answers: payload });
      if (res.error) {
        setSaveState("error");
        setFormError(res.error);
      } else {
        setSaveState("saved");
      }
    } catch {
      keys.forEach((k) => dirtyRef.current.add(k));
      setSaveState("error");
    }
  }, [autosave, form.id]);

  useEffect(() => {
    if (!autosave) return;
    const t = setInterval(() => void flush(), 2000);
    const onHide = () => void flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      clearInterval(t);
      window.removeEventListener("pagehide", onHide);
    };
  }, [autosave, flush]);

  const setAnswer = (q: QuestionDef, v: AnswerValue) => {
    setAnswers((a) => ({ ...a, [q.id]: v }));
    dirtyRef.current.add(q.id);
    if (errors[q.id]) {
      const r = validateAnswer(q, v, false);
      setErrors((e) => {
        const n = { ...e };
        if ("error" in r) n[q.id] = r.error;
        else delete n[q.id];
        return n;
      });
    }
  };

  const onBlurValidate = (q: QuestionDef) => {
    const r = validateAnswer(q, answersRef.current[q.id], false);
    setErrors((e) => {
      const n = { ...e };
      if ("error" in r) n[q.id] = r.error;
      else delete n[q.id];
      return n;
    });
  };

  const submit = () => {
    setFormError(null);
    const errs: Record<string, string> = {};
    for (const q of questions) {
      const r = validateAnswer(q, answers[q.id], true);
      if ("error" in r) errs[q.id] = r.error;
    }
    setErrors(errs);
    if (Object.keys(errs).length) {
      setFormError("Please fix the highlighted questions.");
      document.getElementById(`q-${Object.keys(errs)[0]}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    startSubmit(async () => {
      const res = await submitForm({ formId: form.id, answers });
      if (res.error) {
        setFormError(res.error);
        if (res.fieldErrors) {
          setErrors(res.fieldErrors);
          const first = Object.keys(res.fieldErrors)[0];
          if (first) document.getElementById(`q-${first}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        return;
      }
      dirtyRef.current.clear();
      setDone(alreadySubmitted ? "updated" : "submitted");
      window.scrollTo({ top: 0, behavior: "smooth" });
      router.refresh();
    });
  };

  const required = questions.filter((q) => q.required && q.type !== "SECTION");
  const answeredRequired = required.filter((q) => "value" in validateAnswer(q, answers[q.id], true)).length;

  if (done) {
    return (
      <div className="card overflow-hidden">
        <div className="h-2 bg-navy-700" />
        <div className="p-8 text-center sm:p-10">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" />
          <h1 className="mt-4 text-2xl font-bold text-navy-950">{done === "updated" ? "Changes saved" : "Submitted!"}</h1>
          <p className="mx-auto mt-3 max-w-md whitespace-pre-line text-zinc-600">{form.confirmationMessage || "Thanks — your response has been recorded."}</p>
          <p className="mt-3 text-sm text-zinc-500">Saved to {email}.</p>
          <div className="mt-6 flex justify-center gap-2">
            <Link href="/dashboard" className="inline-flex h-10 items-center rounded-lg bg-navy-700 px-4 text-sm font-semibold text-white hover:bg-navy-800">Back to my applications</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="h-2 bg-navy-700" />
        <div className="p-6 sm:p-8">
          {form.cycle ? <p className="eyebrow">{form.cycle}</p> : null}
          <h1 className="mt-1 text-[28px] font-bold leading-tight tracking-tight text-navy-950">{form.title}</h1>
          {form.description ? <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed text-zinc-700">{form.description}</p> : null}
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-zinc-100 pt-4 text-[13px] text-zinc-500">
            <span className="inline-flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" /> Responding as <strong className="text-zinc-800">{email}</strong></span>
            {form.closesAt ? <span>Due {formatDate(form.closesAt, true)} PT</span> : null}
            {required.length ? <span className="text-red-600">* Required</span> : null}
          </div>
        </div>
      </div>

      {mode === "readonly" ? (
        <Notice tone="green">
          You submitted this {submittedAt ? `on ${formatDate(submittedAt, true)} PT` : ""}. {form.allowEditAfterSubmit ? "This form is closed to edits now." : "Your answers are below."}
        </Notice>
      ) : alreadySubmitted && editable ? (
        <Notice tone="navy">You&apos;ve already submitted this form. You can update your answers and resubmit until it closes.</Notice>
      ) : null}

      {questions.map((q) =>
        q.type === "SECTION" ? (
          <div key={q.id} className="pt-4">
            <div className="rounded-xl bg-navy-800 px-6 py-4 text-white">
              <h2 className="text-lg font-bold">{q.label}</h2>
              {q.helpText ? <p className="mt-1 whitespace-pre-line text-sm text-white/75">{q.helpText}</p> : null}
            </div>
          </div>
        ) : (
          <div key={q.id} id={`q-${q.id}`} className={cn("card scroll-mt-24 p-6", errors[q.id] && "border-red-300 ring-1 ring-red-200")}>
            <label htmlFor={`in-${q.id}`} className="block text-[16px] font-semibold text-zinc-900">
              {q.label}
              {q.required ? <span className="ml-1 text-red-600">*</span> : null}
            </label>
            {q.helpText ? <p className="mt-1 whitespace-pre-line text-sm text-zinc-500">{q.helpText}</p> : null}
            <div className="mt-4">
              <QuestionInput
                q={q}
                formId={form.id}
                value={answers[q.id] ?? null}
                files={files}
                disabled={!editable}
                preview={mode === "preview"}
                onChange={(v) => setAnswer(q, v)}
                onBlur={() => onBlurValidate(q)}
                onFile={(f) => setFiles((x) => ({ ...x, [f.id]: f }))}
              />
            </div>
            {errors[q.id] ? <p className="mt-2 text-sm font-medium text-red-600">{errors[q.id]}</p> : null}
          </div>
        ),
      )}

      {editable ? (
        <div className="sticky bottom-0 z-10 -mx-4 border-t border-zinc-200 bg-canvas/95 px-4 py-4 backdrop-blur sm:mx-0 sm:rounded-xl sm:border sm:bg-white/95 sm:px-6">
          {formError ? <p className="mb-3 text-sm font-medium text-red-600">{formError}</p> : null}
          <div className="flex items-center justify-between gap-4">
            <div className="text-[13px] text-zinc-500">
              {required.length ? `${answeredRequired}/${required.length} required answered` : null}
              {autosave ? (
                <span className="ml-2">
                  {saveState === "saving" ? "· Saving…" : saveState === "saved" ? "· Draft saved" : saveState === "error" ? <span className="text-red-600">· Couldn&apos;t save draft</span> : "· Drafts save automatically"}
                </span>
              ) : null}
            </div>
            <Button size="lg" onClick={submit} disabled={submitting}>
              {submitting ? <><Loader2 className="h-4 w-4 animate-spin" /> Submitting…</> : alreadySubmitted ? "Resubmit" : "Submit"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function QuestionInput({
  q,
  formId,
  value,
  files,
  disabled,
  preview,
  onChange,
  onBlur,
  onFile,
}: {
  q: QuestionDef;
  formId: string;
  value: AnswerValue;
  files: Record<string, FileRef>;
  disabled: boolean;
  preview: boolean;
  onChange: (v: AnswerValue) => void;
  onBlur: () => void;
  onFile: (f: FileRef) => void;
}) {
  const id = `in-${q.id}`;
  const c = q.config;
  const str = typeof value === "string" ? value : typeof value === "number" ? String(value) : "";

  switch (q.type) {
    case "SHORT_TEXT":
    case "URL":
    case "PHONE":
      return (
        <input
          id={id}
          type={q.type === "URL" ? "url" : q.type === "PHONE" ? "tel" : "text"}
          className="input"
          value={str}
          disabled={disabled}
          maxLength={q.type === "SHORT_TEXT" ? (c.maxLength ?? 300) : 500}
          placeholder={q.type === "URL" ? "https://" : q.type === "PHONE" ? "(510) 555-0123" : "Your answer"}
          autoComplete={q.profileKey === "full_name" ? "name" : q.type === "PHONE" ? "tel" : "off"}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
        />
      );
    case "LONG_TEXT": {
      const max = c.maxLength ?? 5000;
      const words = wordCount(str);
      return (
        <div>
          <textarea id={id} className="input min-h-40 resize-y leading-relaxed" value={str} disabled={disabled} maxLength={max} placeholder="Your answer" onChange={(e) => onChange(e.target.value)} onBlur={onBlur} />
          <div className="mt-1 flex justify-end gap-3 text-xs text-zinc-500">
            <span className={c.maxWords && words > c.maxWords ? "font-semibold text-red-600" : undefined}>{words}{c.maxWords ? ` / ${c.maxWords}` : ""} words</span>
            <span>{str.length} / {max} characters</span>
          </div>
        </div>
      );
    }
    case "NUMBER":
      return <input id={id} type="number" className="input max-w-xs" value={str} disabled={disabled} min={c.min} max={c.max} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} onBlur={onBlur} />;
    case "DATE":
      return <input id={id} type="date" className="input max-w-xs" value={str} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} onBlur={onBlur} />;
    case "DROPDOWN":
      return (
        <select id={id} className="input max-w-md" value={str} disabled={disabled} onChange={(e) => onChange(e.target.value || null)} onBlur={onBlur}>
          <option value="">Choose…</option>
          {q.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      );
    case "MULTIPLE_CHOICE":
      return (
        <div role="radiogroup" className="space-y-2">
          {q.options.map((o) => (
            <label key={o} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 transition", value === o ? "border-navy-400 bg-navy-50" : "border-zinc-200 hover:border-zinc-300", disabled && "cursor-default")}>
              <input type="radio" name={q.id} className="h-4 w-4 accent-navy-700" checked={value === o} disabled={disabled} onChange={() => onChange(o)} />
              <span className="text-[15px]">{o}</span>
            </label>
          ))}
        </div>
      );
    case "CHECKBOXES": {
      const arr = Array.isArray(value) ? value : [];
      return (
        <div className="space-y-2">
          {q.options.map((o) => {
            const on = arr.includes(o);
            return (
              <label key={o} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 transition", on ? "border-navy-400 bg-navy-50" : "border-zinc-200 hover:border-zinc-300", disabled && "cursor-default")}>
                <input type="checkbox" className="h-4 w-4 accent-navy-700" checked={on} disabled={disabled} onChange={() => onChange(on ? arr.filter((x) => x !== o) : [...arr, o])} />
                <span className="text-[15px]">{o}</span>
              </label>
            );
          })}
          {c.maxSelect ? <p className="text-xs text-zinc-500">Choose up to {c.maxSelect}.</p> : null}
        </div>
      );
    }
    case "LINEAR_SCALE": {
      const lo = c.scaleMin ?? 1;
      const hi = c.scaleMax ?? 5;
      return (
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {c.minLabel ? <span className="mr-1 text-sm text-zinc-500">{c.minLabel}</span> : null}
            {Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map((n) => (
              <button
                key={n}
                type="button"
                disabled={disabled}
                onClick={() => onChange(n)}
                aria-pressed={value === n}
                className={cn("h-11 w-11 rounded-lg border text-[15px] font-semibold transition", value === n ? "border-navy-700 bg-navy-700 text-white" : "border-zinc-300 bg-white text-zinc-700 hover:border-navy-400")}
              >
                {n}
              </button>
            ))}
            {c.maxLabel ? <span className="ml-1 text-sm text-zinc-500">{c.maxLabel}</span> : null}
          </div>
        </div>
      );
    }
    case "FILE_UPLOAD":
      return <FileInput q={q} formId={formId} value={value} files={files} disabled={disabled} preview={preview} onChange={onChange} onFile={onFile} />;
    default:
      return null;
  }
}

function FileInput({
  q,
  formId,
  value,
  files,
  disabled,
  preview,
  onChange,
  onFile,
}: {
  q: QuestionDef;
  formId: string;
  value: AnswerValue;
  files: Record<string, FileRef>;
  disabled: boolean;
  preview: boolean;
  onChange: (v: AnswerValue) => void;
  onFile: (f: FileRef) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const ids = value && typeof value === "object" && !Array.isArray(value) ? value.files : [];
  const accept = (q.config.accept ?? ["pdf"]).flatMap((k) => [...FILE_KINDS[k].ext, ...FILE_KINDS[k].mime]).join(",");
  const max = q.config.maxFiles ?? 1;

  const upload = async (file: File) => {
    setErr(null);
    const limit = (q.config.maxSizeMB ?? 10) * 1024 * 1024;
    if (file.size > limit) return setErr(`That file is over ${q.config.maxSizeMB ?? 10} MB.`);
    setBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      fd.set("formId", formId);
      fd.set("questionId", q.id);
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as Partial<FileRef> & { error?: string };
      if (!res.ok || !data.id) return setErr(data.error ?? "Upload failed. Try again.");
      onFile(data as FileRef);
      onChange({ files: max === 1 ? [data.id] : [...ids, data.id] });
    } catch {
      setErr("Upload failed. Check your connection.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div>
      {ids.length > 0 ? (
        <ul className="mb-3 space-y-2">
          {ids.map((fid) => {
            const f = files[fid];
            return (
              <li key={fid} className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2">
                <FileText className="h-5 w-5 shrink-0 text-navy-600" />
                <a href={`/api/files/${fid}`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-800 hover:underline">
                  {f?.name ?? "Uploaded file"}
                </a>
                {f ? <span className="text-xs text-zinc-500">{Math.max(1, Math.round(f.size / 1024))} KB</span> : null}
                {!disabled ? (
                  <button type="button" aria-label="Remove file" className="rounded p-1 text-zinc-400 hover:bg-zinc-200 hover:text-zinc-700" onClick={() => onChange(ids.length > 1 ? { files: ids.filter((x) => x !== fid) } : null)}>
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {!disabled && ids.length < max ? (
        <label className={cn("flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-zinc-300 bg-zinc-50/50 px-6 py-7 text-center transition hover:border-navy-400 hover:bg-navy-50/40", busy && "pointer-events-none opacity-60")}>
          {busy ? <Loader2 className="h-6 w-6 animate-spin text-navy-600" /> : <Upload className="h-6 w-6 text-navy-600" />}
          <span className="mt-2 text-sm font-semibold text-zinc-800">{busy ? "Uploading…" : ids.length ? "Replace or add a file" : "Choose a file"}</span>
          <span className="mt-0.5 text-xs text-zinc-500">
            {(q.config.accept ?? ["pdf"]).map((k) => FILE_KINDS[k].label).join(", ")} · up to {q.config.maxSizeMB ?? 10} MB{max > 1 ? ` · ${max} files max` : ""}
          </span>
          <input ref={inputRef} type="file" className="sr-only" accept={accept} onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </label>
      ) : null}
      {preview ? (
        <div className="flex items-center gap-2 rounded-xl border-2 border-dashed border-zinc-200 px-6 py-6 text-sm text-zinc-400">
          <Paperclip className="h-4 w-4" /> File upload ({(q.config.accept ?? ["pdf"]).map((k) => FILE_KINDS[k].label).join(", ")})
        </div>
      ) : null}
      {err ? <p className="mt-2 text-sm font-medium text-red-600">{err}</p> : null}
    </div>
  );
}
