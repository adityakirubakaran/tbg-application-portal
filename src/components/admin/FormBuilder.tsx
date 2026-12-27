"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Copy, EyeOff, GripVertical, Plus, Sparkles, Trash2, Link2, X } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { PROFILE_KEYS, PROFILE_KEY_LIST } from "@/lib/constants";
import {
  CHOICE_TYPES,
  FILE_KINDS,
  FILE_KIND_LIST,
  QUESTION_TYPES,
  QUESTION_TYPE_LABELS,
  defaultsFor,
  type FileKind,
  type QuestionDef,
  type QuestionType,
} from "@/lib/forms/questions";
import { cn } from "@/lib/utils";
import { saveQuestions } from "@/server/form-actions";

type Draft = Omit<QuestionDef, "id"> & { id?: string; _key: string; answerCount?: number };

let keySeq = 0;
const newKey = () => `k${Date.now().toString(36)}${(keySeq++).toString(36)}`;

function blank(type: QuestionType = "SHORT_TEXT"): Draft {
  return {
    _key: newKey(),
    type,
    label: type === "SECTION" ? "New section" : "",
    helpText: "",
    required: false,
    isPii: false,
    aiCheck: false,
    profileKey: null,
    ...defaultsFor(type),
  };
}

export function FormBuilder({ formId, initial }: { formId: string; initial: Array<QuestionDef & { answerCount?: number }> }) {
  const [items, setItems] = useState<Draft[]>(() => initial.map((q) => ({ ...q, _key: newKey() })));
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  const update = useCallback((key: string, patch: Partial<Draft>) => {
    setItems((xs) => xs.map((q) => (q._key === key ? { ...q, ...patch } : q)));
    setDirty(true);
    setStatus(null);
  }, []);

  const changeType = (key: string, type: QuestionType) => {
    setItems((xs) =>
      xs.map((q) => {
        if (q._key !== key) return q;
        const keepOptions = CHOICE_TYPES.includes(type) && CHOICE_TYPES.includes(q.type) && q.options.length > 0;
        const d = defaultsFor(type);
        return {
          ...q,
          type,
          options: keepOptions ? q.options : d.options,
          config: d.config,
          aiCheck: type === "LONG_TEXT" ? q.aiCheck : false,
          profileKey: type === "FILE_UPLOAD" || type === "SECTION" ? null : q.profileKey,
          required: type === "SECTION" ? false : q.required,
        };
      }),
    );
    setDirty(true);
  };

  const insertAfter = (index: number, type: QuestionType = "SHORT_TEXT") => {
    const q = blank(type);
    setItems((xs) => [...xs.slice(0, index + 1), q, ...xs.slice(index + 1)]);
    setActiveKey(q._key);
    setDirty(true);
  };

  const move = (index: number, dir: -1 | 1) => {
    setItems((xs) => {
      const j = index + dir;
      if (j < 0 || j >= xs.length) return xs;
      const copy = [...xs];
      [copy[index], copy[j]] = [copy[j], copy[index]];
      return copy;
    });
    setDirty(true);
  };

  const duplicate = (index: number) => {
    setItems((xs) => {
      const src = xs[index];
      const copy: Draft = { ...src, id: undefined, _key: newKey(), answerCount: 0, label: `${src.label} (copy)`, options: [...src.options], config: { ...src.config } };
      return [...xs.slice(0, index + 1), copy, ...xs.slice(index + 1)];
    });
    setDirty(true);
  };

  const remove = (index: number) => {
    const q = itemsRef.current[index];
    if (q.answerCount && !window.confirm(`"${q.label}" has ${q.answerCount} saved answer(s). Deleting it permanently deletes those answers when you save. Continue?`)) return;
    setItems((xs) => xs.filter((_, i) => i !== index));
    setDirty(true);
  };

  const save = useCallback(() => {
    const snapshot = itemsRef.current;
    startTransition(async () => {
      const res = await saveQuestions(
        formId,
        snapshot.map((q) => ({
          id: q.id,
          type: q.type,
          label: q.label,
          helpText: q.helpText,
          required: q.required,
          options: q.options.map((o) => o.trim()).filter(Boolean),
          config: q.config,
          isPii: q.isPii,
          aiCheck: q.aiCheck,
          profileKey: q.profileKey as never,
        })),
      );
      if (res.error) {
        setStatus({ tone: "error", text: res.error });
        return;
      }
      if (res.ids) {
        const idByKey = new Map(snapshot.map((q, i) => [q._key, res.ids![i]]));
        setItems((xs) => xs.map((q) => (idByKey.has(q._key) ? { ...q, id: idByKey.get(q._key) } : q)));
      }
      setDirty(false);
      setStatus({ tone: "ok", text: "All changes saved" });
    });
  }, [formId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        save();
      }
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [dirty, save]);

  return (
    <div className="mx-auto max-w-3xl pb-28">
      <div className="mb-4 rounded-lg border border-navy-100 bg-navy-50/60 px-4 py-3 text-[13px] text-navy-900">
        Applicants sign in with their Berkeley Google account, so you don&apos;t need to ask for an email.{" "}
        <span className="inline-flex items-center gap-1 font-semibold"><EyeOff className="h-3.5 w-3.5" /> PII</span> questions are hidden from reviewers.{" "}
        <span className="inline-flex items-center gap-1 font-semibold"><Link2 className="h-3.5 w-3.5" /> Profile</span> fields pre-fill across forms.
      </div>

      {items.length === 0 ? (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <p className="font-semibold text-zinc-800">This form has no questions yet.</p>
          <Button onClick={() => insertAfter(-1)}><Plus className="h-4 w-4" /> Add your first question</Button>
        </div>
      ) : null}

      <ol className="space-y-3">
        {items.map((q, i) => (
          <li key={q._key}>
            <QuestionCard
              q={q}
              index={i}
              total={items.length}
              active={activeKey === q._key}
              onActivate={() => setActiveKey(q._key)}
              onChange={(patch) => update(q._key, patch)}
              onType={(t) => changeType(q._key, t)}
              onMove={(d) => move(i, d)}
              onDuplicate={() => duplicate(i)}
              onRemove={() => remove(i)}
            />
            {activeKey === q._key ? (
              <div className="mt-2 flex justify-center gap-2">
                <button type="button" onClick={() => insertAfter(i)} className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold text-zinc-600 shadow-xs hover:border-navy-300 hover:text-navy-700">
                  <Plus className="h-3.5 w-3.5" /> Question below
                </button>
                <button type="button" onClick={() => insertAfter(i, "SECTION")} className="inline-flex items-center gap-1 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs font-semibold text-zinc-600 shadow-xs hover:border-navy-300 hover:text-navy-700">
                  <Plus className="h-3.5 w-3.5" /> Section below
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ol>

      {items.length > 0 ? (
        <div className="mt-5 flex justify-center">
          <Button variant="secondary" onClick={() => insertAfter(items.length - 1)}><Plus className="h-4 w-4" /> Add question</Button>
        </div>
      ) : null}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-zinc-200 bg-white/90 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
          <div className="text-sm">
            {status ? (
              <span className={status.tone === "ok" ? "font-medium text-emerald-700" : "font-medium text-red-600"}>{status.text}</span>
            ) : dirty ? (
              <span className="font-medium text-amber-700">Unsaved changes</span>
            ) : (
              <span className="text-zinc-500">{items.length} item(s) · ⌘S to save</span>
            )}
          </div>
          <Button onClick={save} disabled={pending || !dirty}>{pending ? "Saving…" : "Save questions"}</Button>
        </div>
      </div>
    </div>
  );
}

function QuestionCard({
  q,
  index,
  total,
  active,
  onActivate,
  onChange,
  onType,
  onMove,
  onDuplicate,
  onRemove,
}: {
  q: Draft;
  index: number;
  total: number;
  active: boolean;
  onActivate: () => void;
  onChange: (patch: Partial<Draft>) => void;
  onType: (t: QuestionType) => void;
  onMove: (d: -1 | 1) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const isSection = q.type === "SECTION";
  const cfg = q.config;
  const setCfg = (patch: Partial<Draft["config"]>) => onChange({ config: { ...cfg, ...patch } });

  return (
    <div
      onFocusCapture={onActivate}
      onClick={onActivate}
      className={cn(
        "card relative overflow-hidden transition",
        active ? "ring-2 ring-navy-200" : "hover:border-zinc-300",
        isSection && "bg-navy-50/40",
      )}
    >
      <div className={cn("absolute inset-y-0 left-0 w-1", active ? "bg-navy-700" : isSection ? "bg-navy-300" : "bg-transparent")} />
      <div className="flex items-start gap-3 p-4 pl-5">
        <GripVertical className="mt-2.5 h-4 w-4 shrink-0 text-zinc-300" aria-hidden />
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={q.label}
              onChange={(e) => onChange({ label: e.target.value })}
              placeholder={isSection ? "Section title" : "Question"}
              maxLength={500}
              aria-label="Question title"
              className={cn("input flex-1", isSection ? "text-[17px] font-bold" : "font-semibold")}
            />
            <select value={q.type} onChange={(e) => onType(e.target.value as QuestionType)} className="input sm:w-48" aria-label="Question type">
              {QUESTION_TYPES.map((t) => (
                <option key={t} value={t}>{QUESTION_TYPE_LABELS[t]}</option>
              ))}
            </select>
          </div>

          {!active ? (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              {!isSection ? <span className="text-zinc-500">{QUESTION_TYPE_LABELS[q.type]}</span> : null}
              {q.required ? <Badge tone="red">Required</Badge> : null}
              {q.isPii ? <Badge tone="amber"><EyeOff className="h-3 w-3" /> PII</Badge> : null}
              {q.aiCheck ? <Badge tone="violet"><Sparkles className="h-3 w-3" /> AI check</Badge> : null}
              {q.profileKey ? <Badge tone="blue"><Link2 className="h-3 w-3" /> {PROFILE_KEYS[q.profileKey as keyof typeof PROFILE_KEYS]?.label}</Badge> : null}
              {CHOICE_TYPES.includes(q.type) ? <span className="text-zinc-400">· {q.options.length} options</span> : null}
            </div>
          ) : (
            <>
              <textarea
                value={q.helpText}
                onChange={(e) => onChange({ helpText: e.target.value })}
                placeholder={isSection ? "Description (optional)" : "Help text (optional)"}
                rows={2}
                maxLength={2000}
                className="input resize-y text-sm"
              />

              {CHOICE_TYPES.includes(q.type) ? <OptionsEditor type={q.type} options={q.options} onChange={(options) => onChange({ options })} /> : null}

              {(q.type === "SHORT_TEXT" || q.type === "LONG_TEXT") && (
                <div className="grid grid-cols-2 gap-3">
                  <NumField label="Max characters" value={cfg.maxLength} min={1} max={20000} onChange={(v) => setCfg({ maxLength: v })} />
                  <NumField label="Max words" value={cfg.maxWords} min={1} max={5000} onChange={(v) => setCfg({ maxWords: v })} />
                </div>
              )}
              {q.type === "NUMBER" && (
                <div className="grid grid-cols-2 gap-3">
                  <NumField label="Minimum" value={cfg.min} onChange={(v) => setCfg({ min: v })} />
                  <NumField label="Maximum" value={cfg.max} onChange={(v) => setCfg({ max: v })} />
                </div>
              )}
              {q.type === "CHECKBOXES" && (
                <div className="w-1/2 pr-1.5">
                  <NumField label="Max selections" value={cfg.maxSelect} min={1} max={50} onChange={(v) => setCfg({ maxSelect: v })} />
                </div>
              )}
              {q.type === "LINEAR_SCALE" && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <label className="text-xs font-semibold text-zinc-600">
                    From
                    <select className="input mt-1" value={cfg.scaleMin ?? 1} onChange={(e) => setCfg({ scaleMin: Number(e.target.value) })}>
                      <option value={0}>0</option>
                      <option value={1}>1</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-zinc-600">
                    To
                    <select className="input mt-1" value={cfg.scaleMax ?? 5} onChange={(e) => setCfg({ scaleMax: Number(e.target.value) })}>
                      {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-zinc-600">
                    Low label
                    <input className="input mt-1" maxLength={60} value={cfg.minLabel ?? ""} onChange={(e) => setCfg({ minLabel: e.target.value || undefined })} />
                  </label>
                  <label className="text-xs font-semibold text-zinc-600">
                    High label
                    <input className="input mt-1" maxLength={60} value={cfg.maxLabel ?? ""} onChange={(e) => setCfg({ maxLabel: e.target.value || undefined })} />
                  </label>
                </div>
              )}
              {q.type === "FILE_UPLOAD" && (
                <div className="space-y-3">
                  <div>
                    <div className="mb-1.5 text-xs font-semibold text-zinc-600">Allowed file types</div>
                    <div className="flex flex-wrap gap-2">
                      {FILE_KIND_LIST.map((k) => {
                        const on = (cfg.accept ?? []).includes(k);
                        return (
                          <button
                            type="button"
                            key={k}
                            onClick={() => setCfg({ accept: on ? (cfg.accept ?? []).filter((x) => x !== k) : [...(cfg.accept ?? []), k as FileKind] })}
                            className={cn("rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset", on ? "bg-navy-700 text-white ring-navy-700" : "bg-white text-zinc-600 ring-zinc-300")}
                          >
                            {FILE_KINDS[k].label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <NumField label="Max files" value={cfg.maxFiles} min={1} max={5} onChange={(v) => setCfg({ maxFiles: v ?? 1 })} />
                    <NumField label="Max size (MB)" value={cfg.maxSizeMB} min={1} max={10} onChange={(v) => setCfg({ maxSizeMB: v ?? 10 })} />
                  </div>
                </div>
              )}

              {!isSection && (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-zinc-100 pt-3">
                  <Toggle label="Required" checked={q.required} onChange={(v) => onChange({ required: v })} />
                  <Toggle label="Hide from reviewers (PII)" checked={q.isPii} onChange={(v) => onChange({ isPii: v })} />
                  {(q.type === "LONG_TEXT" || q.type === "SHORT_TEXT") && (
                    <Toggle label="AI-writing check" checked={q.aiCheck} onChange={(v) => onChange({ aiCheck: v })} />
                  )}
                  {q.type !== "FILE_UPLOAD" && (
                    <label className="ml-auto flex items-center gap-2 text-[13px] font-medium text-zinc-600">
                      Profile field
                      <select
                        className="input h-8 w-44 py-0 text-[13px]"
                        value={q.profileKey ?? ""}
                        onChange={(e) => {
                          const key = e.target.value || null;
                          const pii = key ? PROFILE_KEYS[key as keyof typeof PROFILE_KEYS].pii : q.isPii;
                          onChange({ profileKey: key, isPii: key ? pii : q.isPii });
                        }}
                      >
                        <option value="">None</option>
                        {PROFILE_KEY_LIST.map((k) => (
                          <option key={k} value={k}>{PROFILE_KEYS[k].label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
              {q.answerCount ? <p className="text-xs text-zinc-500">{q.answerCount} saved answer(s). Changing the type or options can make old answers invalid.</p> : null}
            </>
          )}
        </div>

        <div className="flex shrink-0 flex-col gap-0.5">
          <IconBtn label="Move up" disabled={index === 0} onClick={() => onMove(-1)}><ArrowUp /></IconBtn>
          <IconBtn label="Move down" disabled={index === total - 1} onClick={() => onMove(1)}><ArrowDown /></IconBtn>
          <IconBtn label="Duplicate" onClick={onDuplicate}><Copy /></IconBtn>
          <IconBtn label="Delete" onClick={onRemove} danger><Trash2 /></IconBtn>
        </div>
      </div>
    </div>
  );
}

function OptionsEditor({ type, options, onChange }: { type: QuestionType; options: string[]; onChange: (o: string[]) => void }) {
  const marker = type === "CHECKBOXES" ? "rounded-[4px]" : type === "DROPDOWN" ? "" : "rounded-full";
  return (
    <div className="space-y-2">
      {options.map((opt, i) => (
        <div key={i} className="flex items-center gap-2">
          {type === "DROPDOWN" ? (
            <span className="w-4 text-right text-xs font-semibold text-zinc-400">{i + 1}.</span>
          ) : (
            <span className={cn("h-4 w-4 shrink-0 border-2 border-zinc-300", marker)} />
          )}
          <input
            value={opt}
            maxLength={200}
            onChange={(e) => onChange(options.map((o, j) => (j === i ? e.target.value : o)))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onChange([...options.slice(0, i + 1), "", ...options.slice(i + 1)]);
              }
            }}
            className="input h-9 flex-1 py-1 text-sm"
            aria-label={`Option ${i + 1}`}
          />
          <button type="button" onClick={() => onChange(options.filter((_, j) => j !== i))} className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700" aria-label="Remove option">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...options, `Option ${options.length + 1}`])} className="ml-6 text-sm font-semibold text-navy-700 hover:underline">
        + Add option
      </button>
    </div>
  );
}

function NumField({ label, value, onChange, min, max }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; min?: number; max?: number }) {
  return (
    <label className="block text-xs font-semibold text-zinc-600">
      {label}
      <input
        type="number"
        className="input mt-1 h-9 py-1 text-sm"
        value={value ?? ""}
        min={min}
        max={max}
        placeholder="No limit"
        onChange={(e) => {
          const raw = e.target.value;
          if (raw === "") return onChange(undefined);
          let n = Number(raw);
          if (!Number.isFinite(n)) return;
          if (min !== undefined) n = Math.max(min, n);
          if (max !== undefined) n = Math.min(max, n);
          onChange(Math.round(n));
        }}
      />
    </label>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-zinc-700">
      <span className="relative inline-flex">
        <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className="h-5 w-9 rounded-full bg-zinc-300 transition peer-checked:bg-navy-700 peer-focus-visible:ring-2 peer-focus-visible:ring-navy-300" />
        <span className="absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
      </span>
      {label}
    </label>
  );
}

function IconBtn({ children, label, onClick, disabled, danger }: { children: React.ReactNode; label: string; onClick: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={cn(
        "rounded-md p-1.5 text-zinc-400 transition hover:bg-zinc-100 disabled:opacity-30 [&>svg]:h-4 [&>svg]:w-4",
        danger ? "hover:text-red-600" : "hover:text-zinc-700",
      )}
    >
      {children}
    </button>
  );
}
