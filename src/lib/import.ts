import { z } from "zod";

export const NEW_QUESTION_TYPES = ["SHORT_TEXT", "LONG_TEXT", "NUMBER", "URL", "PHONE"] as const;

export const columnMappingSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ignore") }),
  z.object({ kind: z.literal("email") }),
  z.object({ kind: z.literal("name") }),
  z.object({ kind: z.literal("firstName") }),
  z.object({ kind: z.literal("lastName") }),
  z.object({ kind: z.literal("submittedAt") }),
  z.object({ kind: z.literal("question"), questionId: z.string().min(10).max(40) }),
  z.object({
    kind: z.literal("new"),
    type: z.enum(NEW_QUESTION_TYPES),
    label: z.string().trim().min(1).max(500),
    isPii: z.boolean(),
    aiCheck: z.boolean(),
  }),
]);
export type ColumnMapping = z.infer<typeof columnMappingSchema>;

export const rowOverrideSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("skip") }),
  z.object({ action: z.literal("email"), email: z.string().trim().toLowerCase().max(254) }),
  z.object({ action: z.literal("user"), userId: z.string().min(10).max(40) }),
]);
export type RowOverride = z.infer<typeof rowOverrideSchema>;

export type RowStatus = "matched" | "new" | "needs_match" | "staff" | "duplicate";
export type RowPreview = {
  index: number;
  email: string;
  name: string;
  status: RowStatus;
  user: { id: string; email: string; name: string } | null;
  existingSubmission: boolean;
  suggestions: { id: string; email: string; name: string }[];
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Best-guess mapping from header text + sample values. Admins can change every choice. */
export function suggestMapping(headers: string[], rows: string[][], questions: { id: string; label: string }[]): ColumnMapping[] {
  let haveEmail = false;
  let haveName = false;
  return headers.map((h, col) => {
    const n = norm(h);
    const samples = rows.slice(0, 50).map((r) => r[col] ?? "").filter(Boolean);
    const q = questions.find((x) => norm(x.label) === n);
    if (!haveEmail && /\b(e ?mail)\b/.test(n)) {
      haveEmail = true;
      return { kind: "email" };
    }
    if (/^(timestamp|submitted|submission date|date submitted)/.test(n)) return { kind: "submittedAt" };
    if (/^first( name)?$/.test(n)) return { kind: "firstName" };
    if (/^last( name)?$|^surname$/.test(n)) return { kind: "lastName" };
    if (!haveName && /^(full )?name$|^(your )?(full )?name\b/.test(n)) {
      haveName = true;
      return { kind: "name" };
    }
    if (q) return { kind: "question", questionId: q.id };
    const long = samples.some((s) => s.length > 180);
    const allNumbers = samples.length > 0 && samples.every((s) => /^-?\d+(\.\d+)?$/.test(s.trim()));
    const pii = /\b(phone|address|pronouns?|linkedin|gender|ethnicity|ethnic|race|birth|sid|student id)\b/.test(n);
    return {
      kind: "new",
      type: long ? "LONG_TEXT" : allNumbers ? "NUMBER" : /linkedin|url|website|portfolio/.test(n) ? "URL" : /phone/.test(n) ? "PHONE" : "SHORT_TEXT",
      label: h.trim().slice(0, 500) || `Column ${col + 1}`,
      isPii: pii,
      aiCheck: long,
    };
  });
}
