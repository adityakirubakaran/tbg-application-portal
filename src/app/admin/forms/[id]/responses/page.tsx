import { notFound } from "next/navigation";
import { ResponsesTable } from "@/components/admin/ResponsesTable";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { getPortalSettings } from "@/lib/settings";
import { getResponseRows, getReviewerOptions } from "@/server/queries";

export default async function ResponsesPage({ params }: PageProps<"/admin/forms/[id]/responses">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const form = await db.form.findUnique({
    where: { id },
    select: { id: true, kind: true, _count: { select: { rubric: true } }, questions: { where: { aiCheck: true }, select: { id: true } } },
  });
  if (!form) notFound();
  const [rows, reviewers, settings] = await Promise.all([getResponseRows(id), getReviewerOptions(id), getPortalSettings()]);

  return (
    <ResponsesTable
      formId={form.id}
      rows={rows}
      reviewers={reviewers}
      hasRubric={form._count.rubric > 0}
      aiEnabled={settings.gptzeroConfigured && form.questions.length > 0}
    />
  );
}
