import { notFound } from "next/navigation";
import { RubricEditor } from "@/components/admin/RubricEditor";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";

export default async function RubricPage({ params }: PageProps<"/admin/forms/[id]/rubric">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const form = await db.form.findUnique({
    where: { id },
    include: { rubric: { orderBy: { position: "asc" } }, _count: { select: { submissions: true } } },
  });
  if (!form) notFound();
  const reviewCount = await db.review.count({ where: { assignment: { submission: { formId: id } } } });

  return (
    <RubricEditor
      formId={form.id}
      reviewCount={reviewCount}
      initial={form.rubric.map((c) => ({
        id: c.id,
        label: c.label,
        description: c.description,
        maxScore: c.maxScore,
        weight: c.weight,
        levels: Array.isArray(c.levels) ? (c.levels as unknown[]).filter((x): x is string => typeof x === "string") : [],
      }))}
    />
  );
}
