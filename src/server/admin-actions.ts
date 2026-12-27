"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { DECISIONS } from "@/lib/constants";
import { db } from "@/lib/db";
import { runAiChecksForSubmission } from "@/lib/gptzero";
import { getGptZeroKey } from "@/lib/settings";

export type AdminResult = { ok?: boolean; error?: string; message?: string };

const id = z.string().min(10).max(40);
const ids = z.array(id).min(1).max(1000);
const decision = z.enum(DECISIONS);

function revalidateForm(formId: string) {
  revalidatePath(`/admin/forms/${formId}`, "layout");
  revalidatePath("/admin/applicants", "layout");
  revalidatePath("/admin/assignments");
  revalidatePath("/admin/ranking");
}

/**
 * Set decisions. When rejecting, `stage` records where the applicant was cut:
 *  "auto" (default) = their most recently applied stage tag, "none" = application review, or a tag id.
 */
export async function setDecisions(submissionIds: string[], value: string, stage: string = "auto"): Promise<AdminResult> {
  const admin = await requireRole("ADMIN");
  const p = z
    .object({ ids, value: decision, stage: z.union([z.literal("auto"), z.literal("none"), id]) })
    .safeParse({ ids: submissionIds, value, stage });
  if (!p.success) return { error: "Invalid request" };
  const subs = await db.submission.findMany({
    where: { id: { in: p.data.ids } },
    select: { id: true, formId: true, tags: { orderBy: { createdAt: "desc" }, take: 1, select: { tagId: true } } },
  });
  if (p.data.value === "REJECTED") {
    if (p.data.stage !== "auto" && p.data.stage !== "none" && !(await db.tag.findUnique({ where: { id: p.data.stage } }))) {
      return { error: "That stage no longer exists" };
    }
    await db.$transaction(
      subs.map((s) =>
        db.submission.update({
          where: { id: s.id },
          data: {
            decision: "REJECTED",
            rejectedStageId: p.data.stage === "auto" ? (s.tags[0]?.tagId ?? null) : p.data.stage === "none" ? null : p.data.stage,
          },
        }),
      ),
    );
  } else {
    await db.submission.updateMany({ where: { id: { in: subs.map((s) => s.id) } }, data: { decision: p.data.value, rejectedStageId: null } });
  }
  await audit(admin.id, "submission.set_decision", null, { ids: subs.map((s) => s.id), decision: p.data.value, stage: p.data.value === "REJECTED" ? p.data.stage : undefined });
  new Set(subs.map((s) => s.formId)).forEach(revalidateForm);
  return { ok: true, message: `Updated ${subs.length} decision(s)` };
}

export async function assignReviewers(submissionIds: string[], reviewerIds: string[]): Promise<AdminResult> {
  const admin = await requireRole("ADMIN");
  const p = z.object({ s: ids, r: z.array(id).min(1).max(100) }).safeParse({ s: submissionIds, r: reviewerIds });
  if (!p.success) return { error: "Pick at least one application and one reviewer" };

  const [subs, reviewers] = await Promise.all([
    db.submission.findMany({ where: { id: { in: p.data.s }, status: "SUBMITTED" }, select: { id: true, formId: true } }),
    db.user.findMany({ where: { id: { in: p.data.r }, role: "REVIEWER", disabled: false }, select: { id: true } }),
  ]);
  if (!subs.length) return { error: "Only submitted applications can be assigned" };
  if (!reviewers.length) return { error: "No valid reviewers selected" };

  const res = await db.assignment.createMany({
    data: subs.flatMap((s) => reviewers.map((r) => ({ submissionId: s.id, reviewerId: r.id, assignedById: admin.id }))),
    skipDuplicates: true,
  });
  await audit(admin.id, "assignment.create", null, { submissions: subs.length, reviewers: reviewers.length, created: res.count });
  new Set(subs.map((s) => s.formId)).forEach(revalidateForm);
  return { ok: true, message: `Created ${res.count} new assignment(s)` };
}

/** Give every submitted application in a form `perApp` reviewers, always picking the least-loaded reviewer. */
export async function autoAssign(formId: string, perApp: number, reviewerIds: string[]): Promise<AdminResult> {
  const admin = await requireRole("ADMIN");
  const p = z.object({ formId: id, perApp: z.number().int().min(1).max(10), r: z.array(id).max(100) }).safeParse({ formId, perApp, r: reviewerIds });
  if (!p.success) return { error: "Invalid request" };

  const reviewers = await db.user.findMany({
    where: { role: "REVIEWER", disabled: false, ...(p.data.r.length ? { id: { in: p.data.r } } : {}) },
    select: { id: true, _count: { select: { assignments: { where: { submission: { formId } } } } } },
  });
  if (reviewers.length < p.data.perApp) return { error: `Need at least ${p.data.perApp} active reviewer(s); found ${reviewers.length}` };

  const load = new Map(reviewers.map((r) => [r.id, r._count.assignments]));
  const subs = await db.submission.findMany({
    where: { formId, status: "SUBMITTED" },
    select: { id: true, assignments: { select: { reviewerId: true } } },
    orderBy: { submittedAt: "asc" },
  });

  const toCreate: { submissionId: string; reviewerId: string; assignedById: string }[] = [];
  for (const s of subs) {
    const have = new Set(s.assignments.map((a) => a.reviewerId));
    let need = p.data.perApp - have.size;
    while (need > 0) {
      const candidates = [...load.entries()].filter(([rid]) => !have.has(rid)).sort((a, b) => a[1] - b[1] || Math.random() - 0.5);
      if (!candidates.length) break;
      const [rid] = candidates[0];
      toCreate.push({ submissionId: s.id, reviewerId: rid, assignedById: admin.id });
      have.add(rid);
      load.set(rid, (load.get(rid) ?? 0) + 1);
      need--;
    }
  }
  const res = await db.assignment.createMany({ data: toCreate, skipDuplicates: true });
  await audit(admin.id, "assignment.auto", { type: "form", id: formId }, { perApp: p.data.perApp, created: res.count });
  revalidateForm(formId);
  return { ok: true, message: res.count ? `Created ${res.count} assignment(s) across ${subs.length} application(s)` : "Every application already has enough reviewers" };
}

export async function removeAssignment(assignmentId: string): Promise<AdminResult> {
  const admin = await requireRole("ADMIN");
  if (!id.safeParse(assignmentId).success) return { error: "Invalid request" };
  const a = await db.assignment.findUnique({ where: { id: assignmentId }, include: { submission: { select: { formId: true } }, review: true } });
  if (!a) return { error: "Assignment not found" };
  await db.assignment.delete({ where: { id: assignmentId } });
  await audit(admin.id, "assignment.delete", { type: "assignment", id: assignmentId }, { hadReview: Boolean(a.review) });
  revalidateForm(a.submission.formId);
  return { ok: true };
}

export async function saveAdminNotes(submissionId: string, _prev: AdminResult, formData: FormData): Promise<AdminResult> {
  const admin = await requireRole("ADMIN");
  const notes = String(formData.get("notes") ?? "").slice(0, 10000);
  if (!id.safeParse(submissionId).success) return { error: "Invalid request" };
  const s = await db.submission.update({ where: { id: submissionId }, data: { adminNotes: notes }, select: { userId: true } });
  await audit(admin.id, "submission.admin_notes", { type: "submission", id: submissionId });
  revalidatePath(`/admin/applicants/${s.userId}`);
  return { ok: true, message: "Notes saved" };
}

export async function runAiCheck(submissionId: string): Promise<AdminResult> {
  const admin = await requireRole("ADMIN");
  if (!id.safeParse(submissionId).success) return { error: "Invalid request" };
  if (!(await getGptZeroKey())) return { error: "Add a GPTZero API key in Settings first" };
  const r = await runAiChecksForSubmission(submissionId, { force: true });
  await audit(admin.id, "ai.check_submission", { type: "submission", id: submissionId }, r);
  const s = await db.submission.findUnique({ where: { id: submissionId }, select: { userId: true, formId: true } });
  if (s) {
    revalidatePath(`/admin/applicants/${s.userId}`);
    revalidateForm(s.formId);
  }
  if (r.errors) return { error: `${r.errors} check(s) failed — see details on the answers` };
  return { ok: true, message: `Checked ${r.ran} answer(s)${r.skipped ? `, skipped ${r.skipped}` : ""}` };
}

export async function runAiChecksForForm(formId: string): Promise<AdminResult> {
  const admin = await requireRole("ADMIN");
  if (!id.safeParse(formId).success) return { error: "Invalid request" };
  if (!(await getGptZeroKey())) return { error: "Add a GPTZero API key in Settings first" };
  const subs = await db.submission.findMany({ where: { formId, status: "SUBMITTED" }, select: { id: true } });
  await audit(admin.id, "ai.check_form", { type: "form", id: formId }, { submissions: subs.length });
  after(async () => {
    for (const s of subs) {
      try {
        await runAiChecksForSubmission(s.id);
      } catch (err) {
        console.error("AI check failed", s.id, err);
      }
    }
  });
  return { ok: true, message: `Checking ${subs.length} application(s) in the background. Refresh in a minute.` };
}
