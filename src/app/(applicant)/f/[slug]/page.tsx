import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FormFiller } from "@/components/applicant/FormFiller";
import { Notice } from "@/components/ui";
import { requireUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { toQuestionDef, type AnswerMap, type FileRef } from "@/lib/forms/questions";
import { isAcceptingResponses } from "@/lib/time";
import { formatDate } from "@/lib/utils";

export async function generateMetadata({ params }: PageProps<"/f/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const form = await db.form.findUnique({ where: { slug }, select: { title: true, status: true } });
  return { title: form && form.status !== "DRAFT" ? form.title : "Form" };
}

export default async function FillFormPage({ params }: PageProps<"/f/[slug]">) {
  const { slug } = await params;
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) notFound();
  const user = await requireUser(`/f/${slug}`);

  const form = await db.form.findUnique({
    where: { slug },
    include: { questions: { orderBy: { position: "asc" } } },
  });
  // Draft forms are invisible to everyone except admins previewing them.
  if (!form || ((form.status === "DRAFT" || form.kind === "EXTERNAL") && user.role !== "ADMIN")) notFound();

  const isApplicant = user.role === "APPLICANT";
  const [submission, me] = await Promise.all([
    isApplicant
      ? db.submission.findUnique({
          where: { formId_userId: { formId: form.id, userId: user.id } },
          include: { answers: true, uploads: true },
        })
      : null,
    db.user.findUnique({ where: { id: user.id }, select: { profile: true } }),
  ]);

  const questions = form.questions.map(toQuestionDef);
  const profile = (me?.profile ?? {}) as Record<string, unknown>;
  const answers: AnswerMap = {};
  const byQ = new Map(submission?.answers.map((a) => [a.questionId, a.value]) ?? []);
  for (const q of questions) {
    if (q.type === "SECTION") continue;
    if (byQ.has(q.id)) answers[q.id] = byQ.get(q.id) as AnswerMap[string];
    else if (q.profileKey && profile[q.profileKey] !== undefined) answers[q.id] = profile[q.profileKey] as AnswerMap[string];
  }
  const files: Record<string, FileRef> = {};
  for (const u of submission?.uploads ?? []) files[u.id] = { id: u.id, name: u.originalName, size: u.size, mimeType: u.mimeType };

  const accepting = isAcceptingResponses(form);
  const submitted = submission?.status === "SUBMITTED";
  const canEdit = isApplicant && accepting && (!submitted || form.allowEditAfterSubmit);
  const mode = !isApplicant ? "preview" : canEdit ? "edit" : "readonly";

  if (isApplicant && !accepting && !submission) {
    const notYet = form.opensAt && form.opensAt > new Date();
    return (
      <div className="mx-auto max-w-2xl">
        <div className="card overflow-hidden">
          <div className="h-2 bg-navy-700" />
          <div className="p-8">
            <h1 className="text-2xl font-bold text-navy-950">{form.title}</h1>
            <p className="mt-3 text-zinc-600">
              {notYet ? `This form opens ${formatDate(form.opensAt, true)} PT.` : "This form is no longer accepting responses."}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl">
      {mode === "preview" ? (
        <div className="mb-4">
          <Notice tone="amber">
            <strong>Preview mode.</strong> You&apos;re signed in as a{user.role === "ADMIN" ? "n admin" : " reviewer"}, so submissions are disabled. Applicants see exactly this form.
          </Notice>
        </div>
      ) : null}
      <FormFiller
        form={{
          id: form.id,
          title: form.title,
          description: form.description,
          cycle: form.cycle,
          confirmationMessage: form.confirmationMessage,
          closesAt: form.closesAt?.toISOString() ?? null,
          allowEditAfterSubmit: form.allowEditAfterSubmit,
        }}
        email={user.email}
        questions={questions}
        initialAnswers={answers}
        initialFiles={files}
        mode={mode}
        submittedAt={submission?.submittedAt?.toISOString() ?? null}
      />
    </div>
  );
}
