import { notFound } from "next/navigation";
import { ImportWizard } from "@/components/admin/ImportWizard";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";

export default async function ImportPage({ params }: PageProps<"/admin/forms/[id]/import">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const form = await db.form.findUnique({
    where: { id },
    include: {
      questions: { orderBy: { position: "asc" }, select: { id: true, label: true, type: true } },
      imports: { orderBy: { createdAt: "desc" }, include: { _count: { select: { submissions: true } } } },
      _count: { select: { rubric: true } },
    },
  });
  if (!form) notFound();
  return (
    <ImportWizard
      formId={form.id}
      formKind={form.kind}
      hasRubric={form._count.rubric > 0}
      questions={form.questions.filter((q) => q.type !== "SECTION" && q.type !== "FILE_UPLOAD")}
      batches={form.imports.map((b) => ({
        id: b.id,
        filename: b.filename,
        createdAt: b.createdAt.toISOString(),
        created: b.created,
        updated: b.updated,
        skipped: b.skipped,
        accounts: b.accounts,
        live: b._count.submissions,
      }))}
    />
  );
}
