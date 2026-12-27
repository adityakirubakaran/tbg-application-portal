/**
 * Question types, builder schemas and answer validation.
 * Shared by client (instant feedback) and server (authoritative validation) — keep it free of server-only imports.
 */
import { z } from "zod";
import { PROFILE_KEY_LIST } from "@/lib/constants";

export const QUESTION_TYPES = [
  "SECTION",
  "SHORT_TEXT",
  "LONG_TEXT",
  "NUMBER",
  "URL",
  "PHONE",
  "MULTIPLE_CHOICE",
  "CHECKBOXES",
  "DROPDOWN",
  "DATE",
  "LINEAR_SCALE",
  "FILE_UPLOAD",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  SECTION: "Section header",
  SHORT_TEXT: "Short answer",
  LONG_TEXT: "Paragraph",
  NUMBER: "Number",
  URL: "Link (URL)",
  PHONE: "Phone number",
  MULTIPLE_CHOICE: "Multiple choice",
  CHECKBOXES: "Checkboxes",
  DROPDOWN: "Dropdown",
  DATE: "Date",
  LINEAR_SCALE: "Linear scale",
  FILE_UPLOAD: "File upload",
};

export const CHOICE_TYPES: QuestionType[] = ["MULTIPLE_CHOICE", "CHECKBOXES", "DROPDOWN"];
export const TEXT_TYPES: QuestionType[] = ["SHORT_TEXT", "LONG_TEXT"];

export const FILE_KINDS = {
  pdf: { label: "PDF", mime: ["application/pdf"], ext: [".pdf"] },
  docx: {
    label: "Word (.docx)",
    mime: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ext: [".docx"],
  },
  png: { label: "PNG image", mime: ["image/png"], ext: [".png"] },
  jpg: { label: "JPEG image", mime: ["image/jpeg"], ext: [".jpg", ".jpeg"] },
} as const;
export type FileKind = keyof typeof FILE_KINDS;
export const FILE_KIND_LIST = Object.keys(FILE_KINDS) as FileKind[];

export const questionConfigSchema = z
  .object({
    maxLength: z.number().int().min(1).max(20000).optional(),
    maxWords: z.number().int().min(1).max(5000).optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    scaleMin: z.number().int().min(0).max(1).optional(),
    scaleMax: z.number().int().min(2).max(10).optional(),
    minLabel: z.string().max(60).optional(),
    maxLabel: z.string().max(60).optional(),
    maxSelect: z.number().int().min(1).max(50).optional(),
    maxFiles: z.number().int().min(1).max(5).optional(),
    maxSizeMB: z.number().int().min(1).max(10).optional(),
    accept: z.array(z.enum(FILE_KIND_LIST as [FileKind, ...FileKind[]])).max(4).optional(),
  })
  .strict();
export type QuestionConfig = z.infer<typeof questionConfigSchema>;

export const builderQuestionSchema = z.object({
  id: z.string().max(40).optional(),
  type: z.enum(QUESTION_TYPES),
  label: z.string().trim().min(1, "Every question needs a title").max(500),
  helpText: z.string().max(2000).default(""),
  required: z.boolean().default(false),
  options: z.array(z.string().trim().min(1).max(200)).max(100).default([]),
  config: questionConfigSchema.default({}),
  isPii: z.boolean().default(false),
  aiCheck: z.boolean().default(false),
  profileKey: z.enum(PROFILE_KEY_LIST as [string, ...string[]]).nullable().default(null),
});
export type BuilderQuestion = z.infer<typeof builderQuestionSchema>;

/** A question as the renderer/validator sees it. */
export type QuestionDef = {
  id: string;
  type: QuestionType;
  label: string;
  helpText: string;
  required: boolean;
  options: string[];
  config: QuestionConfig;
  isPii: boolean;
  aiCheck: boolean;
  profileKey: string | null;
};

export type FileRef = { id: string; name: string; size: number; mimeType: string };
export type AnswerValue = string | number | string[] | { files: string[] } | null;
export type AnswerMap = Record<string, AnswerValue>;

export function defaultsFor(type: QuestionType): Pick<QuestionDef, "options" | "config"> {
  switch (type) {
    case "SHORT_TEXT":
      return { options: [], config: { maxLength: 300 } };
    case "LONG_TEXT":
      return { options: [], config: { maxLength: 5000 } };
    case "MULTIPLE_CHOICE":
    case "CHECKBOXES":
    case "DROPDOWN":
      return { options: ["Option 1"], config: {} };
    case "LINEAR_SCALE":
      return { options: [], config: { scaleMin: 1, scaleMax: 5 } };
    case "FILE_UPLOAD":
      return { options: [], config: { maxFiles: 1, maxSizeMB: 10, accept: ["pdf"] } };
    default:
      return { options: [], config: {} };
  }
}

/** Coerce stored JSON into a typed question definition (defensive against legacy/malformed rows). */
export function toQuestionDef(q: {
  id: string;
  type: string;
  label: string;
  helpText: string;
  required: boolean;
  options: unknown;
  config: unknown;
  isPii: boolean;
  aiCheck: boolean;
  profileKey: string | null;
}): QuestionDef {
  const options = Array.isArray(q.options) ? q.options.filter((o): o is string => typeof o === "string") : [];
  const cfg = questionConfigSchema.safeParse(q.config ?? {});
  return {
    id: q.id,
    type: q.type as QuestionType,
    label: q.label,
    helpText: q.helpText,
    required: q.required,
    options,
    config: cfg.success ? cfg.data : {},
    isPii: q.isPii,
    aiCheck: q.aiCheck,
    profileKey: q.profileKey,
  };
}

export function wordCount(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).length : 0;
}

const PHONE_RE = /^[+()\d\s.-]{7,25}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isEmpty(v: AnswerValue | undefined): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim() === "";
  if (Array.isArray(v)) return v.length === 0;
  if (typeof v === "object") return !v.files || v.files.length === 0;
  return false;
}

/**
 * Validate and normalise one answer. Returns { value } or { error }.
 * `requireFilled` = false lets drafts save with required fields still empty.
 */
export function validateAnswer(
  q: QuestionDef,
  raw: unknown,
  requireFilled: boolean,
): { value: AnswerValue } | { error: string } {
  if (q.type === "SECTION") return { value: null };
  const v = raw as AnswerValue | undefined;

  if (isEmpty(v)) {
    if (requireFilled && q.required) return { error: "This question is required" };
    return { value: null };
  }

  const c = q.config;
  switch (q.type) {
    case "SHORT_TEXT":
    case "LONG_TEXT": {
      if (typeof v !== "string") return { error: "Invalid answer" };
      const s = v.replace(/\r\n/g, "\n");
      const maxLen = c.maxLength ?? (q.type === "SHORT_TEXT" ? 300 : 5000);
      if (s.length > maxLen) return { error: `Keep it under ${maxLen} characters` };
      if (c.maxWords && wordCount(s) > c.maxWords) return { error: `Keep it under ${c.maxWords} words` };
      return { value: s };
    }
    case "URL": {
      if (typeof v !== "string" || v.length > 500) return { error: "Enter a valid link" };
      try {
        const u = new URL(v.trim());
        if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "Links must start with https://" };
        return { value: u.toString() };
      } catch {
        return { error: "Enter a valid link, including https://" };
      }
    }
    case "PHONE": {
      if (typeof v !== "string" || !PHONE_RE.test(v.trim())) return { error: "Enter a valid phone number" };
      return { value: v.trim() };
    }
    case "NUMBER": {
      const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
      if (!Number.isFinite(n)) return { error: "Enter a number" };
      if (c.min !== undefined && n < c.min) return { error: `Must be at least ${c.min}` };
      if (c.max !== undefined && n > c.max) return { error: `Must be at most ${c.max}` };
      return { value: n };
    }
    case "DATE": {
      if (typeof v !== "string" || !DATE_RE.test(v) || Number.isNaN(Date.parse(v))) return { error: "Enter a valid date" };
      return { value: v };
    }
    case "MULTIPLE_CHOICE":
    case "DROPDOWN": {
      if (typeof v !== "string" || !q.options.includes(v)) return { error: "Choose one of the options" };
      return { value: v };
    }
    case "CHECKBOXES": {
      if (!Array.isArray(v) || v.some((x) => typeof x !== "string" || !q.options.includes(x))) {
        return { error: "Choose from the listed options" };
      }
      const unique = Array.from(new Set(v));
      if (c.maxSelect && unique.length > c.maxSelect) return { error: `Choose at most ${c.maxSelect}` };
      return { value: unique };
    }
    case "LINEAR_SCALE": {
      const n = typeof v === "number" ? v : Number(v);
      const lo = c.scaleMin ?? 1;
      const hi = c.scaleMax ?? 5;
      if (!Number.isInteger(n) || n < lo || n > hi) return { error: `Pick a value from ${lo} to ${hi}` };
      return { value: n };
    }
    case "FILE_UPLOAD": {
      if (typeof v !== "object" || v === null || Array.isArray(v) || !Array.isArray(v.files)) {
        return { error: "Invalid upload" };
      }
      const ids = v.files.filter((x): x is string => typeof x === "string" && /^[a-z0-9]{10,40}$/.test(x));
      if (ids.length !== v.files.length) return { error: "Invalid upload" };
      if (ids.length > (c.maxFiles ?? 1)) return { error: `Upload at most ${c.maxFiles ?? 1} file(s)` };
      return { value: { files: Array.from(new Set(ids)) } };
    }
  }
  return { error: "Unsupported question" };
}

export function validateAnswers(questions: QuestionDef[], raw: Record<string, unknown>, requireFilled: boolean) {
  const values: AnswerMap = {};
  const errors: Record<string, string> = {};
  for (const q of questions) {
    if (q.type === "SECTION") continue;
    const r = validateAnswer(q, raw[q.id], requireFilled);
    if ("error" in r) errors[q.id] = r.error;
    else values[q.id] = r.value;
  }
  return { values, errors, ok: Object.keys(errors).length === 0 };
}

/** Human-readable rendering of an answer for tables/CSV. */
export function answerToText(q: Pick<QuestionDef, "type">, v: unknown, files?: Map<string, FileRef>): string {
  if (v === null || v === undefined) return "";
  if (q.type === "FILE_UPLOAD" && typeof v === "object" && v && "files" in v) {
    const ids = (v as { files: string[] }).files ?? [];
    return ids.map((id) => files?.get(id)?.name ?? "file").join("; ");
  }
  if (Array.isArray(v)) return v.join("; ");
  return String(v);
}
