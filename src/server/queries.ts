import "server-only";
import { db } from "@/lib/db";
import { average, finalScore, stdev } from "@/lib/scoring";

/** Rows for the admin Responses table. Callers must already have verified the ADMIN role. */
export async function getResponseRows(formId: string) {
  const subs = await db.submission.findMany({
    where: { formId },
    orderBy: [{ status: "desc" }, { submittedAt: "desc" }, { updatedAt: "desc" }],
    include: {
      user: { select: { id: true, email: true, name: true, profile: true } },
      assignments: { include: { reviewer: { select: { id: true, name: true, email: true } }, review: true } },
      aiChecks: { where: { status: "ok" }, select: { aiProbability: true } },
      tags: { include: { tag: true }, orderBy: { createdAt: "asc" } },
      rejectedStage: { select: { name: true } },
      _count: { select: { adjustments: true } },
    },
  });
  const userIds = subs.map((s) => s.userId);
  const others = await db.submission.findMany({
    where: { userId: { in: userIds }, formId: { not: formId } },
    select: { userId: true, status: true, form: { select: { title: true, kind: true } } },
  });
  const othersByUser = new Map<string, { title: string; kind: string; status: string }[]>();
  for (const o of others) {
    const list = othersByUser.get(o.userId) ?? [];
    list.push({ title: o.form.title, kind: o.form.kind, status: o.status });
    othersByUser.set(o.userId, list);
  }

  return subs.map((s) => {
    const totals = s.assignments.map((a) => (a.review?.status === "SUBMITTED" ? a.review.totalScore : null));
    const profile = (s.user.profile ?? {}) as Record<string, unknown>;
    const ai = s.aiChecks.map((c) => c.aiProbability).filter((x): x is number => typeof x === "number");
    return {
      submissionId: s.id,
      userId: s.user.id,
      name: (typeof profile.full_name === "string" && profile.full_name) || s.user.name || "",
      email: s.user.email,
      status: s.status,
      submittedAt: s.submittedAt?.toISOString() ?? null,
      updatedAt: s.updatedAt.toISOString(),
      decision: s.decision,
      reviewers: s.assignments.map((a) => ({
        assignmentId: a.id,
        reviewerId: a.reviewer.id,
        name: a.reviewer.name ?? a.reviewer.email.split("@")[0],
        status: a.review ? a.review.status : "NOT_STARTED",
        total: a.review?.status === "SUBMITTED" ? a.review.totalScore : null,
      })),
      avg: average(totals),
      aiMax: ai.length ? Math.max(...ai) : null,
      otherForms: othersByUser.get(s.userId) ?? [],
      tags: s.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })),
      penalized: s._count.adjustments > 0,
      rejectedStage: s.decision === "REJECTED" ? (s.rejectedStage?.name ?? null) : null,
    };
  });
}
export type ResponseRow = Awaited<ReturnType<typeof getResponseRows>>[number];

export async function getReviewerOptions(formId?: string) {
  const reviewers = await db.user.findMany({
    where: { role: "REVIEWER", disabled: false },
    orderBy: [{ name: "asc" }, { email: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      _count: { select: { assignments: formId ? { where: { submission: { formId } } } : true } },
    },
  });
  return reviewers.map((r) => ({ id: r.id, name: r.name ?? r.email.split("@")[0], email: r.email, load: r._count.assignments }));
}
export type ReviewerOption = Awaited<ReturnType<typeof getReviewerOptions>>[number];

/** Ranked list for a form: reviewer averages, admin adjustments, AI auto-zero, final score, tags. ADMIN only. */
export async function getRankingRows(formId: string) {
  const form = await db.form.findUnique({
    where: { id: formId },
    select: { aiZeroThreshold: true, rubric: { orderBy: { position: "asc" } } },
  });
  if (!form) return null;
  const subs = await db.submission.findMany({
    where: { formId, status: "SUBMITTED" },
    include: {
      user: { select: { id: true, name: true, email: true, profile: true } },
      assignments: { include: { reviewer: { select: { name: true, email: true } }, review: true }, orderBy: { createdAt: "asc" } },
      adjustments: { include: { createdBy: { select: { email: true } } }, orderBy: { createdAt: "asc" } },
      aiChecks: { where: { status: "ok" }, select: { aiProbability: true } },
      tags: { include: { tag: true }, orderBy: { createdAt: "asc" } },
      rejectedStage: { select: { name: true } },
    },
  });

  const rows = subs.map((s) => {
    const done = s.assignments.filter((a) => a.review?.status === "SUBMITTED");
    const totals = done.map((a) => a.review!.totalScore);
    const avg = average(totals);
    const ai = s.aiChecks.map((c) => c.aiProbability).filter((x): x is number => typeof x === "number");
    const aiMax = ai.length ? Math.max(...ai) : null;
    const adjustments = s.adjustments.map((a) => ({
      id: a.id,
      type: a.type,
      points: a.points,
      reason: a.reason,
      by: a.createdBy?.email ?? null,
      at: a.createdAt.toISOString(),
    }));
    const f = finalScore(avg, adjustments, { max: aiMax, threshold: form.aiZeroThreshold, exempt: s.aiRuleExempt });
    const profile = (s.user.profile ?? {}) as Record<string, unknown>;
    return {
      submissionId: s.id,
      userId: s.user.id,
      name: (typeof profile.full_name === "string" && profile.full_name) || s.user.name || s.user.email.split("@")[0],
      email: s.user.email,
      decision: s.decision,
      reviewsDone: done.length,
      reviewsAssigned: s.assignments.length,
      avg,
      spread: stdev(totals.filter((x): x is number => typeof x === "number")),
      perCriterion: form.rubric.map((c) =>
        average(done.map((a) => {
          const v = (a.review!.scores as Record<string, unknown>)[c.id];
          return typeof v === "number" ? v : null;
        })),
      ),
      reviewers: s.assignments.map((a) => ({
        name: a.reviewer.name ?? a.reviewer.email.split("@")[0],
        total: a.review?.status === "SUBMITTED" ? a.review.totalScore : null,
      })),
      adjustments,
      aiMax,
      aiRuleExempt: s.aiRuleExempt,
      ...f,
      tags: s.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })),
      rejectedStage: s.decision === "REJECTED" ? (s.rejectedStage?.name ?? null) : null,
      rank: 0,
    };
  });

  rows.sort((a, b) => (b.final ?? -1) - (a.final ?? -1) || (b.avg ?? -1) - (a.avg ?? -1) || a.name.localeCompare(b.name));
  let rank = 0;
  for (const r of rows) r.rank = r.final !== null && !r.zeroed ? ++rank : 0;
  return { rows, criteria: form.rubric, aiZeroThreshold: form.aiZeroThreshold };
}
export type RankingRow = NonNullable<Awaited<ReturnType<typeof getRankingRows>>>["rows"][number];

export async function getTags() {
  return db.tag.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, name: true, color: true } });
}

export type Combine = "max" | "avg" | "sum";

/**
 * One row per candidate across every scored form in a cycle (e.g. main application + URM application).
 * Each form keeps its own rubric; per-form final scores (0–100) are combined with `combine`.
 * A zero in any included form (penalty or AI rule) zeroes the candidate. ADMIN only.
 */
export async function getOverallRanking(opts: { cycle: string | null; combine: Combine; exclude: string[] }) {
  const scored = await db.form.findMany({
    where: { rubric: { some: {} } },
    orderBy: [{ createdAt: "asc" }],
    select: { id: true, title: true, cycle: true, kind: true, rankingFlag: true },
  });
  const cycles = Array.from(new Set(scored.map((f) => f.cycle)));
  const cycle = opts.cycle !== null && cycles.includes(opts.cycle) ? opts.cycle : (cycles.at(-1) ?? "");
  const inCycle = scored.filter((f) => f.cycle === cycle);
  const included = inCycle.filter((f) => !opts.exclude.includes(f.id));

  type Source = { formId: string; title: string; flag: string; submissionId: string; final: number | null; avg: number | null; zeroed: boolean; adjusted: boolean; decision: string; rejectedStage: string | null };
  type TagLite = { id: string; name: string; color: string };
  type Person = { userId: string; name: string; email: string; sources: Source[]; tags: Map<string, TagLite> };
  const people = new Map<string, Person>();

  for (const f of included) {
    const data = await getRankingRows(f.id);
    if (!data) continue;
    for (const r of data.rows) {
      const p: Person = people.get(r.userId) ?? { userId: r.userId, name: r.name, email: r.email, sources: [], tags: new Map() };
      p.sources.push({ formId: f.id, title: f.title, flag: f.rankingFlag, submissionId: r.submissionId, final: r.final, avg: r.avg, zeroed: r.zeroed, adjusted: r.adjusted, decision: r.decision, rejectedStage: r.rejectedStage });
      for (const t of r.tags) p.tags.set(t.id, t);
      people.set(r.userId, p);
    }
  }

  const rows = [...people.values()].map((p) => {
    const zeroed = p.sources.some((s) => s.zeroed);
    const vals = p.sources.map((s) => s.final).filter((x): x is number => typeof x === "number");
    let overall: number | null = null;
    if (zeroed) overall = 0;
    else if (vals.length) {
      const sum = vals.reduce((a, b) => a + b, 0);
      overall = Math.round((opts.combine === "max" ? Math.max(...vals) : opts.combine === "sum" ? sum : sum / vals.length) * 10) / 10;
    }
    return {
      userId: p.userId,
      name: p.name,
      email: p.email,
      sources: p.sources,
      flags: Array.from(new Set(p.sources.map((s) => s.flag).filter(Boolean))),
      tags: [...p.tags.values()],
      overall,
      zeroed,
      rank: 0,
    };
  });
  rows.sort((a, b) => (b.overall ?? -1) - (a.overall ?? -1) || a.name.localeCompare(b.name));
  let rank = 0;
  for (const r of rows) r.rank = r.overall !== null && !r.zeroed ? ++rank : 0;

  return { cycle, cycles, forms: inCycle, included: included.map((f) => f.id), rows };
}
export type OverallRow = Awaited<ReturnType<typeof getOverallRanking>>["rows"][number];
