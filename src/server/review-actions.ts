"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { requireRole } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { computeTotal } from "@/lib/scoring";

export type ReviewResult = { ok?: boolean; error?: string; status?: "DRAFT" | "SUBMITTED"; total?: number | null; savedAt?: string };

const input = z.object({
  assignmentId: z.string().min(10).max(40),
  scores: z.record(z.string().max(40), z.number().int().min(1).max(10)).refine((r) => Object.keys(r).length <= 30),
  notes: z.string().max(5000).default(""),
  submit: z.boolean(),
});

export async function saveReview(raw: z.input<typeof input>): Promise<ReviewResult> {
  const reviewer = await requireRole("REVIEWER");
  if (!rateLimit(`review:${reviewer.id}`, 120, 60_000)) return { error: "Slow down a little and try again." };
  const p = input.safeParse(raw);
  if (!p.success) return { error: "Invalid scores" };

  // Ownership check: the assignment must belong to the signed-in reviewer.
  const assignment = await db.assignment.findFirst({
    where: { id: p.data.assignmentId, reviewerId: reviewer.id },
    include: { review: true, submission: { select: { status: true, formId: true } } },
  });
  if (!assignment) return { error: "Assignment not found" };
  if (assignment.submission.status !== "SUBMITTED") return { error: "This application is no longer available" };

  const criteria = await db.rubricCriterion.findMany({ where: { formId: assignment.submission.formId }, orderBy: { position: "asc" } });
  if (criteria.length === 0) return { error: "This form has no rubric yet. Ask an admin to add one." };

  const scores: Record<string, number> = {};
  for (const c of criteria) {
    const v = p.data.scores[c.id];
    if (v !== undefined) {
      if (v < 1 || v > c.maxScore) return { error: `Score for "${c.label}" must be 1–${c.maxScore}` };
      scores[c.id] = v;
    }
  }
  const total = computeTotal(criteria, scores);
  const wasSubmitted = assignment.review?.status === "SUBMITTED";

  if (p.data.submit && total === null) return { error: "Score every criterion before submitting." };
  // After submitting, only explicit "update" saves are accepted (no silent draft overwrites).
  if (!p.data.submit && wasSubmitted) return { ok: true, status: "SUBMITTED", total: assignment.review!.totalScore };

  const status = p.data.submit ? "SUBMITTED" : "DRAFT";
  const data = {
    scores: scores as Prisma.InputJsonValue,
    notes: p.data.notes,
    status,
    totalScore: total,
    ...(p.data.submit ? { submittedAt: new Date() } : {}),
  } as const;
  await db.review.upsert({
    where: { assignmentId: assignment.id },
    create: { assignmentId: assignment.id, ...data },
    update: data,
  });

  if (p.data.submit) {
    await audit(reviewer.id, wasSubmitted ? "review.update" : "review.submit", { type: "assignment", id: assignment.id }, { total });
    revalidatePath("/review");
  }
  return { ok: true, status, total, savedAt: new Date().toISOString() };
}
