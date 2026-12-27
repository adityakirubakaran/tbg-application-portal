import Link from "next/link";
import { notFound } from "next/navigation";
import { AnswerList, type AnswerItem } from "@/components/AnswerList";
import { SubmissionAdminControls } from "@/components/admin/SubmissionAdminControls";
import { Badge, Card, PageHeader, roleTone } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { PROFILE_KEYS, ROLE_LABELS, type ProfileKey } from "@/lib/constants";
import { db } from "@/lib/db";
import { toQuestionDef, type FileRef } from "@/lib/forms/questions";
import { average, finalScore } from "@/lib/scoring";
import { getTags } from "@/server/queries";
import { formatDate } from "@/lib/utils";

export default async function ApplicantPage({ params }: PageProps<"/admin/applicants/[id]">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const user = await db.user.findUnique({
    where: { id },
    include: {
      submissions: {
        orderBy: { createdAt: "asc" },
        include: {
          form: { include: { questions: { orderBy: { position: "asc" } }, rubric: { orderBy: { position: "asc" } } } },
          answers: true,
          uploads: true,
          aiChecks: true,
          assignments: { include: { reviewer: { select: { name: true, email: true } }, review: true } },
          adjustments: { include: { createdBy: { select: { email: true } } }, orderBy: { createdAt: "asc" } },
          tags: { select: { tagId: true } },
        },
      },
    },
  });
  if (!user) notFound();
  const allTags = await getTags();

  const profile = (user.profile ?? {}) as Record<string, unknown>;
  const profileRows = (Object.keys(PROFILE_KEYS) as ProfileKey[])
    .filter((k) => profile[k] !== undefined && profile[k] !== "")
    .map((k) => [PROFILE_KEYS[k].label, Array.isArray(profile[k]) ? (profile[k] as string[]).join(", ") : String(profile[k])]);

  return (
    <>
      <Link href="/admin/applicants" className="text-[13px] font-semibold text-zinc-500 hover:text-navy-700">← Applicants</Link>
      <div className="mt-2">
        <PageHeader
          title={(profile.full_name as string) || user.name || user.email}
          description={
            <span className="flex flex-wrap items-center gap-2">
              <a href={`mailto:${user.email}`} className="font-semibold text-navy-700 hover:underline">{user.email}</a>
              <Badge tone={roleTone[user.role]}>{ROLE_LABELS[user.role]}</Badge>
              <span className="text-zinc-400">·</span>
              <span className="text-sm">Reviewer code <span className="font-mono">{user.anonCode}</span></span>
              <span className="text-zinc-400">·</span>
              <span className="text-sm">Joined {formatDate(user.createdAt)}</span>
            </span>
          }
        />
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-6">
          {user.submissions.length === 0 ? <Card className="p-6 text-sm text-zinc-500">This person hasn&apos;t started any forms yet.</Card> : null}
          {user.submissions.map((s) => {
            const answers = new Map(s.answers.map((a) => [a.questionId, a.value]));
            const ai = new Map(s.aiChecks.map((c) => [c.questionId, c]));
            const items: AnswerItem[] = s.form.questions.map(toQuestionDef).map((q) => ({
              q,
              value: answers.get(q.id) ?? null,
              files: s.uploads.filter((u) => u.questionId === q.id).map((u): FileRef => ({ id: u.id, name: u.originalName, size: u.size, mimeType: u.mimeType })),
              ai: q.aiCheck ? (ai.get(q.id) ?? null) : null,
            }));
            const done = s.assignments.filter((a) => a.review?.status === "SUBMITTED");
            const avg = average(done.map((a) => a.review!.totalScore));
            const aiVals = s.aiChecks.filter((c) => c.status === "ok" && typeof c.aiProbability === "number").map((c) => c.aiProbability as number);
            const aiMax = aiVals.length ? Math.max(...aiVals) : null;
            const adjustments = s.adjustments.map((a) => ({ id: a.id, type: a.type, points: a.points, reason: a.reason, by: a.createdBy?.email ?? null }));
            const fin = finalScore(avg, adjustments, { max: aiMax, threshold: s.form.aiZeroThreshold, exempt: s.aiRuleExempt });
            return (
              <Card key={s.id} className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-3 border-b border-zinc-100 bg-zinc-50/60 px-6 py-4">
                  <div className="min-w-0 flex-1">
                    <Link href={`/admin/forms/${s.form.id}/responses`} className="font-bold text-navy-950 hover:underline">{s.form.title}</Link>
                    <div className="text-[13px] text-zinc-500">
                      {s.status === "SUBMITTED" ? `Submitted ${formatDate(s.submittedAt, true)}` : `Draft · last edited ${formatDate(s.updatedAt, true)}`}
                    </div>
                  </div>
                  {fin.final !== null ? (
                    <div className="text-right">
                      <div className={fin.zeroed ? "text-2xl font-bold text-red-700" : "text-2xl font-bold text-navy-900"}>{fin.final.toFixed(1)}</div>
                      <div className="text-[11px] text-zinc-500">
                        {fin.adjusted ? <>final · reviewer avg <span className="line-through">{avg?.toFixed(1) ?? "—"}</span></> : `avg of ${done.length}`}
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_280px]">
                  <div className="p-6">
                    <AnswerList items={items} />
                  </div>
                  <div className="border-t border-zinc-100 bg-zinc-50/40 p-5 lg:border-l lg:border-t-0">
                    <SubmissionAdminControls
                      submissionId={s.id}
                      submitted={s.status === "SUBMITTED"}
                      scored={s.form.rubric.length > 0}
                      decision={s.decision}
                      rejectedStageId={s.rejectedStageId}
                      notes={s.adminNotes}
                      canRunAi={s.status === "SUBMITTED" && s.form.questions.some((q) => q.aiCheck)}
                      adjustments={adjustments}
                      tags={allTags}
                      appliedTagIds={s.tags.map((t) => t.tagId)}
                      ai={{ threshold: s.form.aiZeroThreshold, max: aiMax, exempt: s.aiRuleExempt, autoZero: fin.autoZero }}
                    />
                  </div>
                </div>

                {s.assignments.length > 0 ? (
                  <div className="border-t border-zinc-100 px-6 py-5">
                    <h3 className="mb-3 text-sm font-bold text-zinc-800">Reviews</h3>
                    <div className="overflow-x-auto">
                      <table className="table-base">
                        <thead>
                          <tr>
                            <th>Reviewer</th>
                            <th>Status</th>
                            {s.form.rubric.map((c) => <th key={c.id} className="text-right" title={c.label}><span className="block max-w-[90px] truncate">{c.label}</span></th>)}
                            <th className="text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {s.assignments.map((a) => {
                            const sc = (a.review?.scores ?? {}) as Record<string, number>;
                            return (
                              <tr key={a.id}>
                                <td>
                                  <div className="font-semibold">{a.reviewer.name ?? a.reviewer.email.split("@")[0]}</div>
                                  {a.review?.notes ? <p className="mt-1 max-w-md whitespace-pre-wrap text-[13px] text-zinc-600">“{a.review.notes}”</p> : null}
                                </td>
                                <td>{a.review?.status === "SUBMITTED" ? <Badge tone="green">Submitted</Badge> : a.review ? <Badge tone="amber">Draft</Badge> : <Badge>Not started</Badge>}</td>
                                {s.form.rubric.map((c) => <td key={c.id} className="text-right tabular-nums">{sc[c.id] ?? "—"}<span className="text-zinc-400">/{c.maxScore}</span></td>)}
                                <td className="text-right font-bold text-navy-900">{a.review?.totalScore?.toFixed(1) ?? "—"}</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}
              </Card>
            );
          })}
        </div>

        <Card className="p-5 xl:sticky xl:top-6">
          <h3 className="font-bold text-navy-950">Shared profile</h3>
          <p className="mt-1 text-[13px] text-zinc-500">Carried between forms via profile fields.</p>
          {profileRows.length === 0 ? (
            <p className="mt-3 text-sm text-zinc-400">Nothing yet.</p>
          ) : (
            <dl className="mt-3 space-y-2.5 text-sm">
              {profileRows.map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{k}</dt>
                  <dd className="text-zinc-900">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="mt-5 border-t border-zinc-100 pt-4 text-[13px] text-zinc-500">
            Last sign-in: {formatDate(user.lastLoginAt, true)}
          </div>
        </Card>
      </div>
    </>
  );
}
