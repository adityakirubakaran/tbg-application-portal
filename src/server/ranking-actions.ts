"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { db } from "@/lib/db";
import { TAG_COLORS } from "@/lib/tags";

export type RankResult = { ok?: boolean; error?: string; message?: string };

const id = z.string().min(10).max(40);
const ids = z.array(id).min(1).max(1000);

async function revalidateSubs(submissionIds: string[]) {
  const subs = await db.submission.findMany({ where: { id: { in: submissionIds } }, select: { formId: true, userId: true } });
  for (const f of new Set(subs.map((s) => s.formId))) revalidatePath(`/admin/forms/${f}`, "layout");
  for (const u of new Set(subs.map((s) => s.userId))) revalidatePath(`/admin/applicants/${u}`);
  revalidatePath("/admin/ranking");
}

/** Penalise one or more submissions. Never touches reviewer scores — only the final/ranked score. */
export async function addAdjustment(submissionIds: string[], type: "DEDUCT" | "ZERO", points: number, reason: string): Promise<RankResult> {
  const admin = await requireRole("ADMIN");
  const p = z
    .object({
      ids,
      type: z.enum(["DEDUCT", "ZERO"]),
      points: z.number().min(0).max(100),
      reason: z.string().trim().min(1, "Add a short reason so other admins know why").max(300),
    })
    .safeParse({ ids: submissionIds, type, points, reason });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Invalid penalty" };
  if (p.data.type === "DEDUCT" && p.data.points <= 0) return { error: "Deduct at least 0.5 points" };

  const subs = await db.submission.findMany({ where: { id: { in: p.data.ids }, status: "SUBMITTED" }, select: { id: true } });
  if (!subs.length) return { error: "Only submitted applications can be penalised" };
  await db.scoreAdjustment.createMany({
    data: subs.map((s) => ({
      submissionId: s.id,
      type: p.data.type,
      points: p.data.type === "ZERO" ? 0 : Math.round(p.data.points * 10) / 10,
      reason: p.data.reason,
      createdById: admin.id,
    })),
  });
  await audit(admin.id, p.data.type === "ZERO" ? "score.zero_out" : "score.deduct", null, {
    ids: subs.map((s) => s.id),
    points: p.data.points,
    reason: p.data.reason,
  });
  await revalidateSubs(subs.map((s) => s.id));
  return { ok: true, message: p.data.type === "ZERO" ? `Zeroed out ${subs.length} application(s)` : `Deducted ${p.data.points} from ${subs.length} application(s)` };
}

export async function removeAdjustment(adjustmentId: string): Promise<RankResult> {
  const admin = await requireRole("ADMIN");
  if (!id.safeParse(adjustmentId).success) return { error: "Invalid request" };
  const adj = await db.scoreAdjustment.findUnique({ where: { id: adjustmentId } });
  if (!adj) return { error: "Penalty not found" };
  await db.scoreAdjustment.delete({ where: { id: adjustmentId } });
  await audit(admin.id, "score.adjustment_removed", { type: "submission", id: adj.submissionId }, { type: adj.type, points: adj.points, reason: adj.reason });
  await revalidateSubs([adj.submissionId]);
  return { ok: true, message: "Penalty removed" };
}

export async function setAiRuleExempt(submissionId: string, exempt: boolean): Promise<RankResult> {
  const admin = await requireRole("ADMIN");
  if (!id.safeParse(submissionId).success) return { error: "Invalid request" };
  await db.submission.update({ where: { id: submissionId }, data: { aiRuleExempt: exempt } });
  await audit(admin.id, exempt ? "score.ai_rule_exempt" : "score.ai_rule_unexempt", { type: "submission", id: submissionId });
  await revalidateSubs([submissionId]);
  return { ok: true, message: exempt ? "Exempted from the AI rule" : "AI rule applies again" };
}

/** percent = null turns the rule off. */
export async function setAiZeroThreshold(formId: string, percent: number | null): Promise<RankResult> {
  const admin = await requireRole("ADMIN");
  const p = z.object({ formId: id, percent: z.number().int().min(1).max(100).nullable() }).safeParse({ formId, percent });
  if (!p.success) return { error: "Threshold must be between 1 and 100%" };
  await db.form.update({ where: { id: formId }, data: { aiZeroThreshold: p.data.percent === null ? null : p.data.percent / 100 } });
  await audit(admin.id, "form.ai_zero_threshold", { type: "form", id: formId }, { percent: p.data.percent });
  revalidatePath(`/admin/forms/${formId}`, "layout");
  return { ok: true, message: p.data.percent === null ? "AI auto-zero rule turned off" : `Applications with GPTZero ≥ ${p.data.percent}% are now zeroed out` };
}

export async function createTag(name: string, color: string): Promise<RankResult & { tag?: { id: string; name: string; color: string } }> {
  const admin = await requireRole("ADMIN");
  const p = z.object({ name: z.string().trim().min(1).max(40), color: z.enum(TAG_COLORS) }).safeParse({ name, color });
  if (!p.success) return { error: "Tag names must be 1–40 characters" };
  const existing = await db.tag.findFirst({ where: { name: { equals: p.data.name, mode: "insensitive" } } });
  if (existing) return { error: "A tag with that name already exists" };
  if ((await db.tag.count()) >= 50) return { error: "Tag limit reached (50)" };
  const tag = await db.tag.create({ data: p.data, select: { id: true, name: true, color: true } });
  await audit(admin.id, "tag.create", { type: "tag", id: tag.id }, p.data);
  revalidatePath("/admin", "layout");
  return { ok: true, tag };
}

export async function deleteTag(tagId: string): Promise<RankResult> {
  const admin = await requireRole("ADMIN");
  if (!id.safeParse(tagId).success) return { error: "Invalid request" };
  const tag = await db.tag.findUnique({ where: { id: tagId }, include: { _count: { select: { submissions: true } } } });
  if (!tag) return { error: "Tag not found" };
  await db.tag.delete({ where: { id: tagId } });
  await audit(admin.id, "tag.delete", { type: "tag", id: tagId }, { name: tag.name, applied: tag._count.submissions });
  revalidatePath("/admin", "layout");
  return { ok: true, message: `Deleted "${tag.name}"` };
}

export async function setTags(submissionIds: string[], tagIds: string[], mode: "add" | "remove"): Promise<RankResult> {
  const admin = await requireRole("ADMIN");
  const p = z.object({ ids, tags: z.array(id).min(1).max(20), mode: z.enum(["add", "remove"]) }).safeParse({ ids: submissionIds, tags: tagIds, mode });
  if (!p.success) return { error: "Pick at least one application and one tag" };
  const [subs, tags] = await Promise.all([
    db.submission.findMany({ where: { id: { in: p.data.ids } }, select: { id: true } }),
    db.tag.findMany({ where: { id: { in: p.data.tags } }, select: { id: true, name: true } }),
  ]);
  if (!subs.length || !tags.length) return { error: "Nothing to update" };
  if (p.data.mode === "add") {
    await db.submissionTag.createMany({
      data: subs.flatMap((s) => tags.map((t) => ({ submissionId: s.id, tagId: t.id, createdById: admin.id }))),
      skipDuplicates: true,
    });
  } else {
    await db.submissionTag.deleteMany({ where: { submissionId: { in: subs.map((s) => s.id) }, tagId: { in: tags.map((t) => t.id) } } });
  }
  await audit(admin.id, p.data.mode === "add" ? "tag.apply" : "tag.remove", null, { submissions: subs.length, tags: tags.map((t) => t.name) });
  await revalidateSubs(subs.map((s) => s.id));
  return {
    ok: true,
    message: `${p.data.mode === "add" ? "Tagged" : "Untagged"} ${subs.length} application(s) ${p.data.mode === "add" ? "with" : "from"} ${tags.map((t) => `"${t.name}"`).join(", ")}`,
  };
}
