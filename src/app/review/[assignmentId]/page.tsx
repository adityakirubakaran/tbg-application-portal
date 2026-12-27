import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { AnswerList, type AnswerItem } from "@/components/AnswerList";
import { ScoringPanel } from "@/components/review/ScoringPanel";
import { Notice } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { toQuestionDef, type FileRef } from "@/lib/forms/questions";

export const metadata: Metadata = { title: "Review" };

export default async function ReviewPage({ params }: PageProps<"/review/[assignmentId]">) {
  const reviewer = await requireRole("REVIEWER");
  const { assignmentId } = await params;
  if (!/^[a-z0-9]{10,40}$/.test(assignmentId)) notFound();

  // Scoped to the signed-in reviewer — another reviewer's assignment id returns 404.
  const assignment = await db.assignment.findFirst({
    where: { id: assignmentId, reviewerId: reviewer.id, submission: { status: "SUBMITTED" } },
    include: {
      review: true,
      submission: {
        select: {
          id: true,
          // NOTE: deliberately no name/email/profile — reviewers only ever get the anonymous code.
          user: { select: { anonCode: true } },
          form: { select: { id: true, title: true, questions: { orderBy: { position: "asc" } }, rubric: { orderBy: { position: "asc" } } } },
          answers: { select: { questionId: true, value: true } },
          uploads: { select: { id: true, questionId: true, size: true, mimeType: true } },
          aiChecks: { select: { questionId: true, status: true, aiProbability: true, predictedClass: true, error: true } },
        },
      },
    },
  });
  if (!assignment) notFound();

  const sub = assignment.submission;
  const answers = new Map(sub.answers.map((a) => [a.questionId, a.value]));
  const ai = new Map(sub.aiChecks.map((c) => [c.questionId, c]));
  const piiCount = sub.form.questions.filter((q) => q.isPii).length;

  // Server-side redaction: PII questions are dropped entirely, never sent to the browser.
  const items: AnswerItem[] = sub.form.questions
    .filter((q) => !q.isPii)
    .map(toQuestionDef)
    .map((q) => {
      const files: FileRef[] =
        q.type === "FILE_UPLOAD"
          ? sub.uploads.filter((u) => u.questionId === q.id).map((u) => ({ id: u.id, name: "", size: u.size, mimeType: u.mimeType }))
          : [];
      return { q, value: answers.get(q.id) ?? null, files, ai: q.aiCheck ? (ai.get(q.id) ?? null) : null };
    })
    // Drop section headers that end up with nothing under them.
    .filter((item, i, arr) => item.q.type !== "SECTION" || (arr[i + 1] && arr[i + 1].q.type !== "SECTION"));

  const siblings = await db.assignment.findMany({
    where: { reviewerId: reviewer.id, submission: { status: "SUBMITTED" } },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  const idx = siblings.findIndex((s) => s.id === assignment.id);
  const prev = idx > 0 ? siblings[idx - 1].id : null;
  const next = idx >= 0 && idx < siblings.length - 1 ? siblings[idx + 1].id : null;

  const criteria = sub.form.rubric.map((c) => ({
    id: c.id,
    label: c.label,
    description: c.description,
    maxScore: c.maxScore,
    weight: c.weight,
    levels: Array.isArray(c.levels) ? (c.levels as unknown[]).map((x) => (typeof x === "string" ? x : "")) : [],
  }));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/review" className="text-[13px] font-semibold text-zinc-500 hover:text-navy-700">← Review queue</Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-navy-950">
            Applicant <span className="font-mono">{sub.user.anonCode}</span>
          </h1>
          <p className="text-sm text-zinc-500">{sub.form.title} · {idx + 1} of {siblings.length}</p>
        </div>
        <div className="flex gap-2">
          {prev ? <Link href={`/review/${prev}`} className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50"><ChevronLeft className="h-4 w-4" /> Previous</Link> : null}
          {next ? <Link href={`/review/${next}`} className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-semibold text-zinc-700 hover:bg-zinc-50">Next <ChevronRight className="h-4 w-4" /></Link> : null}
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
        <section className="card p-6 sm:p-8">
          {piiCount ? (
            <div className="mb-6">
              <Notice tone="navy">{piiCount} question(s) with personal information are hidden so you can score blind.</Notice>
            </div>
          ) : null}
          <AnswerList items={items} neutralFileNames />
        </section>
        <aside className="lg:sticky lg:top-6">
          <ScoringPanel
            assignmentId={assignment.id}
            criteria={criteria}
            initial={{
              scores: (assignment.review?.scores ?? {}) as Record<string, number>,
              notes: assignment.review?.notes ?? "",
              status: assignment.review?.status ?? null,
              total: assignment.review?.totalScore ?? null,
            }}
            nextHref={next ? `/review/${next}` : null}
          />
        </aside>
      </div>
    </div>
  );
}
