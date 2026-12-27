import { getCurrentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { csvResponse, toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { answerToText, toQuestionDef, type FileRef } from "@/lib/forms/questions";
import { getRankingRows } from "@/server/queries";

export async function GET(request: Request, ctx: RouteContext<"/api/admin/forms/[id]/export">) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return new Response("Not found", { status: 404 });
  const { id } = await ctx.params;
  const type = new URL(request.url).searchParams.get("type") === "scores" ? "scores" : "responses";

  const form = await db.form.findUnique({
    where: { id },
    include: { questions: { orderBy: { position: "asc" } }, rubric: { orderBy: { position: "asc" } } },
  });
  if (!form) return new Response("Not found", { status: 404 });

  const subs = await db.submission.findMany({
    where: { formId: id, ...(type === "scores" ? { status: "SUBMITTED" } : {}) },
    orderBy: { submittedAt: "asc" },
    include: {
      user: { select: { email: true, name: true, profile: true } },
      answers: true,
      uploads: true,
      assignments: { include: { reviewer: { select: { email: true } }, review: true } },
    },
  });

  const date = new Date().toISOString().slice(0, 10);
  await audit(user.id, `export.form_${type}`, { type: "form", id }, { rows: subs.length });

  if (type === "responses") {
    const qs = form.questions.map(toQuestionDef).filter((q) => q.type !== "SECTION");
    const header = ["Email", "Name", "Status", "Submitted at", "Decision", ...qs.map((q) => q.label)];
    const rows = subs.map((s) => {
      const files = new Map<string, FileRef>(s.uploads.map((u) => [u.id, { id: u.id, name: u.originalName, size: u.size, mimeType: u.mimeType }]));
      const byQ = new Map(s.answers.map((a) => [a.questionId, a.value]));
      const profile = (s.user.profile ?? {}) as Record<string, unknown>;
      return [
        s.user.email,
        (profile.full_name as string) ?? s.user.name ?? "",
        s.status,
        s.submittedAt?.toISOString() ?? "",
        s.decision,
        ...qs.map((q) => answerToText(q, byQ.get(q.id), files)),
      ];
    });
    return csvResponse(`${form.slug}-responses-${date}.csv`, toCsv(header, rows));
  }

  // Ranking export: one row per applicant, in final-score order.
  const ranking = await getRankingRows(id);
  if (!ranking) return new Response("Not found", { status: 404 });
  const reviewsBySub = new Map(subs.map((s) => [s.id, s.assignments.filter((a) => a.review?.status === "SUBMITTED")]));
  const header = [
    "Rank",
    "Email",
    "Name",
    "Final score (0-100)",
    "Reviewer average",
    "Zeroed",
    "Points deducted",
    "Penalty reasons",
    "Max AI likelihood",
    "Stage tags",
    "Decision",
    "Reviews submitted",
    ...ranking.criteria.map((c) => `Avg: ${c.label} (/${c.maxScore})`),
    "Reviewer scores",
    "Reviewer notes",
  ];
  const rows = ranking.rows.map((r) => {
    const reviews = reviewsBySub.get(r.submissionId) ?? [];
    return [
      r.rank || "",
      r.email,
      r.name,
      r.final ?? "",
      r.avg ?? "",
      r.zeroed ? "YES" : "",
      r.deduction || "",
      [...(r.autoZero ? [`AI rule (${Math.round((r.aiMax ?? 0) * 100)}%)`] : []), ...r.adjustments.map((a) => (a.type === "ZERO" ? `Zeroed: ${a.reason}` : `-${a.points}: ${a.reason}`))].join("; "),
      r.aiMax !== null ? `${Math.round(r.aiMax * 100)}%` : "",
      r.tags.map((t) => t.name).join("; "),
      r.decision,
      r.reviewsDone,
      ...r.perCriterion.map((v) => v ?? ""),
      reviews.map((a) => `${a.reviewer.email}: ${a.review!.totalScore ?? ""}`).join("; "),
      reviews.filter((a) => a.review!.notes).map((a) => `${a.reviewer.email}: ${a.review!.notes}`).join(" | "),
    ];
  });
  return csvResponse(`${form.slug}-ranking-${date}.csv`, toCsv(header, rows));
}
