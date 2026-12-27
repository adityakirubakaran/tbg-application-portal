import { notFound } from "next/navigation";
import { FormBuilder } from "@/components/admin/FormBuilder";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { toQuestionDef } from "@/lib/forms/questions";

export default async function BuilderPage({ params }: PageProps<"/admin/forms/[id]">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const form = await db.form.findUnique({
    where: { id },
    include: {
      questions: { orderBy: { position: "asc" }, include: { _count: { select: { answers: true } } } },
    },
  });
  if (!form) notFound();

  return (
    <FormBuilder
      formId={form.id}
      initial={form.questions.map((q) => ({ ...toQuestionDef(q), answerCount: q._count.answers }))}
    />
  );
}
