"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { builderQuestionSchema, type BuilderQuestion } from "@/lib/forms/questions";
import { computeTotal } from "@/lib/scoring";
import { pacificInputToDate } from "@/lib/time";
import { slugify } from "@/lib/utils";
import { randomToken } from "@/lib/crypto";

const idSchema = z.string().min(10).max(40);

async function uniqueSlug(base: string, excludeId?: string): Promise<string> {
  const root = slugify(base) || "form";
  let candidate = root;
  for (let i = 0; i < 20; i++) {
    const clash = await db.form.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!clash || clash.id === excludeId) return candidate;
    candidate = `${root}-${randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, "")}`;
  }
  return `${root}-${Date.now().toString(36)}`;
}

export async function createForm(formData: FormData) {
  const admin = await requireRole("ADMIN");
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(200),
      kind: z.enum(["INTEREST", "APPLICATION", "EXTERNAL", "OTHER"]),
      cycle: z.string().trim().max(60).default(""),
      rankingFlag: z.string().trim().max(20).default(""),
    })
    .safeParse({ title: formData.get("title"), kind: formData.get("kind"), cycle: formData.get("cycle") ?? "", rankingFlag: formData.get("rankingFlag") ?? "" });
  if (!parsed.success) redirect("/admin/forms?error=invalid");

  const { title, kind, cycle, rankingFlag } = parsed.data;
  const form = await db.form.create({
    data: {
      title,
      kind,
      cycle,
      rankingFlag,
      // External forms are filled out elsewhere and imported; they're never open in the portal.
      status: kind === "EXTERNAL" ? "CLOSED" : "DRAFT",
      slug: await uniqueSlug(!cycle || title.toLowerCase().includes(cycle.toLowerCase()) ? title : `${cycle} ${title}`),
      createdById: admin.id,
      confirmationMessage:
        kind === "INTEREST"
          ? "Thanks for your interest in TBG! We'll email you about upcoming recruiting events."
          : "Thanks for applying to The Berkeley Group! We'll be in touch by email.",
      questions:
        kind === "INTEREST"
          ? {
              create: [
                { position: 0, type: "SHORT_TEXT", label: "Full name", required: true, isPii: true, profileKey: "full_name", config: { maxLength: 120 } },
                { position: 1, type: "DROPDOWN", label: "Class standing", required: true, profileKey: "class_year", options: ["Freshman", "Sophomore", "Junior", "Senior", "Graduate"] },
                { position: 2, type: "SHORT_TEXT", label: "Intended or declared major(s)", required: true, profileKey: "major", config: { maxLength: 200 } },
                { position: 3, type: "CHECKBOXES", label: "How did you hear about TBG?", options: ["Calapalooza", "Instagram", "A friend", "Class announcement", "Other"] },
              ],
            }
          : kind === "APPLICATION"
            ? {
                create: [
                  { position: 0, type: "SECTION", label: "About you", helpText: "Basic information. Hidden from reviewers." },
                  { position: 1, type: "SHORT_TEXT", label: "Full name", required: true, isPii: true, profileKey: "full_name", config: { maxLength: 120 } },
                  { position: 2, type: "DROPDOWN", label: "Class standing", required: true, profileKey: "class_year", options: ["Freshman", "Sophomore", "Junior", "Senior", "Graduate"] },
                  { position: 3, type: "SHORT_TEXT", label: "Major(s)", required: true, profileKey: "major", config: { maxLength: 200 } },
                  { position: 4, type: "SECTION", label: "Short answers" },
                  { position: 5, type: "LONG_TEXT", label: "Why do you want to join The Berkeley Group?", required: true, aiCheck: true, config: { maxLength: 3000, maxWords: 300 } },
                  { position: 6, type: "FILE_UPLOAD", label: "Resume", helpText: "PDF only. Mark as PII if you want reviewers to score blind.", required: true, isPii: true, config: { maxFiles: 1, maxSizeMB: 5, accept: ["pdf"] } },
                ],
              }
            : undefined,
      rubric:
        kind === "APPLICATION" || kind === "EXTERNAL"
          ? {
              create: [
                { position: 0, label: "Passion for social impact", description: "Genuine, specific motivation to serve the social sector.", maxScore: 5 },
                { position: 1, label: "Problem solving", description: "Structured, creative thinking in their responses.", maxScore: 5 },
                { position: 2, label: "Communication", description: "Clear, concise, and compelling writing.", maxScore: 5 },
              ],
            }
          : undefined,
    },
  });
  await audit(admin.id, "form.create", { type: "form", id: form.id }, { title, kind });
  redirect(kind === "EXTERNAL" ? `/admin/forms/${form.id}/import` : `/admin/forms/${form.id}`);
}

export type ActionResult = { ok?: boolean; error?: string; message?: string };

export async function updateFormSettings(formId: string, _prev: ActionResult, formData: FormData): Promise<ActionResult> {
  const admin = await requireRole("ADMIN");
  if (!idSchema.safeParse(formId).success) return { error: "Invalid form" };

  const parsed = z
    .object({
      title: z.string().trim().min(1, "Title is required").max(200),
      description: z.string().max(5000).default(""),
      kind: z.enum(["INTEREST", "APPLICATION", "EXTERNAL", "OTHER"]),
      status: z.enum(["DRAFT", "OPEN", "CLOSED"]),
      rankingFlag: z.string().trim().max(20, "Keep the flag under 20 characters").default(""),
      cycle: z.string().trim().max(60).default(""),
      slug: z
        .string()
        .trim()
        .toLowerCase()
        .regex(/^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/, "Use lowercase letters, numbers and dashes"),
      opensAt: z.string().max(20).default(""),
      closesAt: z.string().max(20).default(""),
      confirmationMessage: z.string().max(2000).default(""),
      allowEditAfterSubmit: z.boolean(),
    })
    .safeParse({
      title: formData.get("title"),
      description: formData.get("description") ?? "",
      kind: formData.get("kind"),
      status: formData.get("status"),
      rankingFlag: formData.get("rankingFlag") ?? "",
      cycle: formData.get("cycle") ?? "",
      slug: formData.get("slug"),
      opensAt: formData.get("opensAt") ?? "",
      closesAt: formData.get("closesAt") ?? "",
      confirmationMessage: formData.get("confirmationMessage") ?? "",
      allowEditAfterSubmit: formData.get("allowEditAfterSubmit") === "on",
    });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const d = parsed.data;

  const opensAt = pacificInputToDate(d.opensAt);
  const closesAt = pacificInputToDate(d.closesAt);
  if (opensAt && closesAt && closesAt <= opensAt) return { error: "Close date must be after the open date" };

  const clash = await db.form.findUnique({ where: { slug: d.slug }, select: { id: true } });
  if (clash && clash.id !== formId) return { error: "That link is already used by another form" };

  const form = await db.form.update({
    where: { id: formId },
    data: {
      title: d.title,
      description: d.description,
      kind: d.kind,
      status: d.kind === "EXTERNAL" ? "CLOSED" : d.status,
      rankingFlag: d.rankingFlag,
      cycle: d.cycle,
      slug: d.slug,
      opensAt,
      closesAt,
      confirmationMessage: d.confirmationMessage,
      allowEditAfterSubmit: d.allowEditAfterSubmit,
    },
  });
  await audit(admin.id, "form.update_settings", { type: "form", id: form.id }, { status: d.status });
  revalidatePath(`/admin/forms/${formId}`, "layout");
  return { ok: true, message: "Settings saved" };
}

export async function saveQuestions(formId: string, input: BuilderQuestion[]): Promise<ActionResult & { ids?: string[] }> {
  const admin = await requireRole("ADMIN");
  if (!idSchema.safeParse(formId).success) return { error: "Invalid form" };

  const parsed = z.array(builderQuestionSchema).max(200).safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const idx = typeof issue?.path[0] === "number" ? ` (question ${issue.path[0] + 1})` : "";
    return { error: `${issue?.message ?? "Invalid questions"}${idx}` };
  }
  const questions = parsed.data;

  for (const [i, q] of questions.entries()) {
    if (["MULTIPLE_CHOICE", "CHECKBOXES", "DROPDOWN"].includes(q.type) && q.options.length === 0) {
      return { error: `Question ${i + 1} needs at least one option` };
    }
    if (q.type === "FILE_UPLOAD" && (!q.config.accept || q.config.accept.length === 0)) {
      return { error: `Question ${i + 1} must accept at least one file type` };
    }
  }

  const existing = await db.question.findMany({ where: { formId }, select: { id: true } });
  const existingIds = new Set(existing.map((q) => q.id));
  // Any client-supplied id must already belong to THIS form (prevents editing another form's questions).
  for (const q of questions) {
    if (q.id && !existingIds.has(q.id)) return { error: "Questions are out of date. Reload and try again." };
  }
  const keepIds = new Set(questions.filter((q) => q.id).map((q) => q.id!));
  const removed = [...existingIds].filter((id) => !keepIds.has(id));

  const ids = await db.$transaction(async (tx) => {
    if (removed.length) await tx.question.deleteMany({ where: { formId, id: { in: removed } } });
    const out: string[] = [];
    for (const [position, q] of questions.entries()) {
      const data = {
        position,
        type: q.type,
        label: q.label,
        helpText: q.helpText,
        required: q.type === "SECTION" ? false : q.required,
        options: ["MULTIPLE_CHOICE", "CHECKBOXES", "DROPDOWN"].includes(q.type) ? q.options : [],
        config: q.config,
        isPii: q.isPii,
        aiCheck: q.type === "LONG_TEXT" || q.type === "SHORT_TEXT" ? q.aiCheck : false,
        profileKey: q.type === "FILE_UPLOAD" || q.type === "SECTION" ? null : q.profileKey,
      };
      if (q.id) {
        await tx.question.update({ where: { id: q.id }, data });
        out.push(q.id);
      } else {
        const created = await tx.question.create({ data: { ...data, formId } });
        out.push(created.id);
      }
    }
    await tx.form.update({ where: { id: formId }, data: { updatedAt: new Date() } });
    return out;
  });

  await audit(admin.id, "form.save_questions", { type: "form", id: formId }, { count: questions.length, removed: removed.length });
  revalidatePath(`/admin/forms/${formId}`, "layout");
  return { ok: true, ids, message: "Saved" };
}

const criterionSchema = z.object({
  id: z.string().max(40).optional(),
  label: z.string().trim().min(1, "Each criterion needs a name").max(200),
  description: z.string().max(2000).default(""),
  maxScore: z.number().int().min(2).max(10),
  weight: z.number().min(0.1).max(10),
  levels: z.array(z.string().max(300)).max(10).default([]),
});
export type CriterionInput = z.infer<typeof criterionSchema>;

export async function saveRubric(formId: string, input: CriterionInput[]): Promise<ActionResult & { ids?: string[] }> {
  const admin = await requireRole("ADMIN");
  if (!idSchema.safeParse(formId).success) return { error: "Invalid form" };
  const parsed = z.array(criterionSchema).max(30).safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid rubric" };

  const existing = await db.rubricCriterion.findMany({ where: { formId }, select: { id: true } });
  const existingIds = new Set(existing.map((c) => c.id));
  for (const c of parsed.data) if (c.id && !existingIds.has(c.id)) return { error: "Rubric is out of date. Reload and try again." };
  const keep = new Set(parsed.data.filter((c) => c.id).map((c) => c.id!));

  const ids = await db.$transaction(async (tx) => {
    await tx.rubricCriterion.deleteMany({ where: { formId, id: { in: [...existingIds].filter((id) => !keep.has(id)) } } });
    const out: string[] = [];
    for (const [position, c] of parsed.data.entries()) {
      const data = { position, label: c.label, description: c.description, maxScore: c.maxScore, weight: c.weight, levels: c.levels.slice(0, c.maxScore) };
      if (c.id) {
        await tx.rubricCriterion.update({ where: { id: c.id }, data });
        out.push(c.id);
      } else {
        out.push((await tx.rubricCriterion.create({ data: { ...data, formId } })).id);
      }
    }
    return out;
  });

  // Rubric changes can invalidate existing totals — recompute them.
  const criteria = await db.rubricCriterion.findMany({ where: { formId }, orderBy: { position: "asc" } });
  const reviews = await db.review.findMany({ where: { assignment: { submission: { formId } } } });
  for (const r of reviews) {
    const total = computeTotal(criteria, (r.scores ?? {}) as Record<string, unknown>);
    if (total !== r.totalScore) await db.review.update({ where: { id: r.id }, data: { totalScore: total } });
  }

  await audit(admin.id, "form.save_rubric", { type: "form", id: formId }, { count: parsed.data.length });
  revalidatePath(`/admin/forms/${formId}`, "layout");
  return { ok: true, ids, message: "Rubric saved" };
}

export async function duplicateForm(formId: string) {
  const admin = await requireRole("ADMIN");
  const src = await db.form.findUnique({ where: { id: formId }, include: { questions: true, rubric: true } });
  if (!src) redirect("/admin/forms");
  const copy = await db.form.create({
    data: {
      title: `${src.title} (copy)`,
      description: src.description,
      kind: src.kind,
      status: src.kind === "EXTERNAL" ? "CLOSED" : "DRAFT",
      rankingFlag: src.rankingFlag,
      cycle: src.cycle,
      slug: await uniqueSlug(`${src.slug}-copy`),
      allowEditAfterSubmit: src.allowEditAfterSubmit,
      confirmationMessage: src.confirmationMessage,
      createdById: admin.id,
      questions: {
        create: src.questions.map((q) => ({
          position: q.position,
          type: q.type,
          label: q.label,
          helpText: q.helpText,
          required: q.required,
          options: q.options ?? [],
          config: q.config ?? {},
          isPii: q.isPii,
          aiCheck: q.aiCheck,
          profileKey: q.profileKey,
        })),
      },
      rubric: {
        create: src.rubric.map((c) => ({
          position: c.position,
          label: c.label,
          description: c.description,
          maxScore: c.maxScore,
          weight: c.weight,
          levels: c.levels ?? [],
        })),
      },
    },
  });
  await audit(admin.id, "form.duplicate", { type: "form", id: copy.id }, { from: formId });
  redirect(`/admin/forms/${copy.id}`);
}

export async function deleteForm(formId: string) {
  const admin = await requireRole("ADMIN");
  const form = await db.form.findUnique({ where: { id: formId }, include: { _count: { select: { submissions: true } } } });
  if (!form) redirect("/admin/forms");
  await db.form.delete({ where: { id: formId } });
  await audit(admin.id, "form.delete", { type: "form", id: formId }, { title: form.title, submissions: form._count.submissions });
  redirect("/admin/forms");
}
