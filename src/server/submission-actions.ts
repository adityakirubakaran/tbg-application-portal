"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { requireUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { toQuestionDef, validateAnswers, type AnswerMap, type QuestionDef } from "@/lib/forms/questions";
import { runAiChecksForSubmission } from "@/lib/gptzero";
import { rateLimit } from "@/lib/rate-limit";
import { getPortalSettings } from "@/lib/settings";
import { deleteObject } from "@/lib/storage";
import { isAcceptingResponses } from "@/lib/time";

export type SubmitResult = { ok?: boolean; error?: string; fieldErrors?: Record<string, string>; savedAt?: string };

const inputSchema = z.object({
  formId: z.string().min(10).max(40),
  answers: z.record(z.string().max(40), z.unknown()).refine((r) => Object.keys(r).length <= 300),
});

async function loadContext(formId: string, userId: string) {
  const form = await db.form.findUnique({
    where: { id: formId },
    include: { questions: { orderBy: { position: "asc" } } },
  });
  if (!form) return null;
  const submission = await db.submission.findUnique({ where: { formId_userId: { formId, userId } } });
  return { form, questions: form.questions.map(toQuestionDef), submission };
}

/** Every referenced upload must belong to this user, this form, and the exact question. */
async function verifyUploads(userId: string, formId: string, questions: QuestionDef[], values: AnswerMap) {
  const errors: Record<string, string> = {};
  for (const q of questions) {
    if (q.type !== "FILE_UPLOAD") continue;
    const v = values[q.id];
    if (!v || typeof v !== "object" || Array.isArray(v)) continue;
    const ids = v.files;
    if (!ids.length) continue;
    const found = await db.upload.count({ where: { id: { in: ids }, userId, formId, questionId: q.id } });
    if (found !== ids.length) errors[q.id] = "One of these files is missing. Please re-upload it.";
  }
  return errors;
}

async function persistAnswers(
  tx: Prisma.TransactionClient,
  submissionId: string,
  questions: QuestionDef[],
  values: AnswerMap,
  onlyProvided: Set<string> | null,
) {
  for (const q of questions) {
    if (q.type === "SECTION") continue;
    if (onlyProvided && !onlyProvided.has(q.id)) continue;
    const v = values[q.id];
    if (v === null || v === undefined) {
      await tx.answer.deleteMany({ where: { submissionId, questionId: q.id } });
    } else {
      await tx.answer.upsert({
        where: { submissionId_questionId: { submissionId, questionId: q.id } },
        create: { submissionId, questionId: q.id, value: v as Prisma.InputJsonValue },
        update: { value: v as Prisma.InputJsonValue },
      });
    }
    if (q.type === "FILE_UPLOAD" && v && typeof v === "object" && !Array.isArray(v)) {
      await tx.upload.updateMany({ where: { id: { in: v.files } }, data: { submissionId } });
    }
  }
}

function guard(user: { role: string }, ctx: NonNullable<Awaited<ReturnType<typeof loadContext>>>): string | null {
  if (user.role !== "APPLICANT") return "Only applicant accounts can submit forms. You're viewing a preview.";
  if (ctx.form.kind === "EXTERNAL") return "This form isn't filled out in the portal.";
  if (!isAcceptingResponses(ctx.form)) return "This form is not accepting responses right now.";
  if (ctx.submission?.status === "SUBMITTED" && !ctx.form.allowEditAfterSubmit) return "You've already submitted this form.";
  return null;
}

/** Autosave. Saves every valid answer it receives; invalid ones are reported but don't block the rest. */
export async function saveDraft(input: { formId: string; answers: Record<string, unknown> }): Promise<SubmitResult> {
  const user = await requireUser();
  if (!rateLimit(`draft:${user.id}`, 60, 60_000)) return { error: "Saving too often — slow down a little." };
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid request" };

  const ctx = await loadContext(parsed.data.formId, user.id);
  if (!ctx) return { error: "Form not found" };
  const blocked = guard(user, ctx);
  if (blocked) return { error: blocked };
  // Once submitted, edits go through submitForm so they're fully validated.
  if (ctx.submission?.status === "SUBMITTED") return { ok: true };

  const provided = new Set(Object.keys(parsed.data.answers));
  const { values, errors } = validateAnswers(ctx.questions, parsed.data.answers, false);
  const uploadErrors = await verifyUploads(user.id, ctx.form.id, ctx.questions, values);
  const fieldErrors = { ...errors, ...uploadErrors };
  for (const id of Object.keys(fieldErrors)) provided.delete(id);

  await db.$transaction(async (tx) => {
    const sub =
      ctx.submission ??
      (await tx.submission.upsert({
        where: { formId_userId: { formId: ctx.form.id, userId: user.id } },
        create: { formId: ctx.form.id, userId: user.id },
        update: {},
      }));
    await persistAnswers(tx, sub.id, ctx.questions, values, provided);
    await tx.submission.update({ where: { id: sub.id }, data: { updatedAt: new Date() } });
  });
  return { ok: true, fieldErrors, savedAt: new Date().toISOString() };
}

export async function submitForm(input: { formId: string; answers: Record<string, unknown> }): Promise<SubmitResult> {
  const user = await requireUser();
  if (!rateLimit(`submit:${user.id}`, 10, 60_000)) return { error: "Too many attempts. Wait a minute and try again." };
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "Invalid request" };

  const ctx = await loadContext(parsed.data.formId, user.id);
  if (!ctx) return { error: "Form not found" };
  const blocked = guard(user, ctx);
  if (blocked) return { error: blocked };

  const { values, errors } = validateAnswers(ctx.questions, parsed.data.answers, true);
  const uploadErrors = await verifyUploads(user.id, ctx.form.id, ctx.questions, values);
  const fieldErrors = { ...errors, ...uploadErrors };
  if (Object.keys(fieldErrors).length) return { error: "Please fix the highlighted questions.", fieldErrors };

  const now = new Date();
  const submission = await db.$transaction(async (tx) => {
    const sub = await tx.submission.upsert({
      where: { formId_userId: { formId: ctx.form.id, userId: user.id } },
      create: { formId: ctx.form.id, userId: user.id },
      update: {},
    });
    await persistAnswers(tx, sub.id, ctx.questions, values, null);

    // Carry shared answers (name, major, year…) into the applicant's profile so other forms pre-fill.
    const profileUpdates: Record<string, unknown> = {};
    for (const q of ctx.questions) {
      const v = values[q.id];
      if (q.profileKey && v !== null && v !== undefined && typeof v !== "object") profileUpdates[q.profileKey] = v;
      if (q.profileKey && Array.isArray(v)) profileUpdates[q.profileKey] = v;
    }
    if (Object.keys(profileUpdates).length) {
      const u = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: { profile: true } });
      const merged = { ...((u.profile as object) ?? {}), ...profileUpdates } as Prisma.InputJsonValue;
      const fullName = typeof profileUpdates.full_name === "string" ? profileUpdates.full_name : undefined;
      await tx.user.update({ where: { id: user.id }, data: { profile: merged, ...(fullName ? { name: fullName } : {}) } });
    }

    return tx.submission.update({
      where: { id: sub.id },
      data: { status: "SUBMITTED", submittedAt: sub.submittedAt ?? now },
    });
  });

  // Remove uploads for this form that the final submission no longer references.
  const referenced = new Set(
    Object.values(values).flatMap((v) => (v && typeof v === "object" && !Array.isArray(v) ? v.files : [])),
  );
  const orphans = await db.upload.findMany({
    where: { userId: user.id, formId: ctx.form.id, id: { notIn: [...referenced] } },
  });
  if (orphans.length) {
    await db.upload.deleteMany({ where: { id: { in: orphans.map((o) => o.id) } } });
    for (const o of orphans) await deleteObject(o.storageKey);
  }

  await audit(user.id, ctx.submission?.status === "SUBMITTED" ? "submission.resubmit" : "submission.submit", {
    type: "submission",
    id: submission.id,
  });

  if (ctx.questions.some((q) => q.aiCheck)) {
    const { aiAutoCheck } = await getPortalSettings();
    if (aiAutoCheck) {
      after(async () => {
        try {
          await runAiChecksForSubmission(submission.id);
        } catch (err) {
          console.error("AI check failed", submission.id, err);
        }
      });
    }
  }

  revalidatePath("/dashboard");
  return { ok: true };
}
