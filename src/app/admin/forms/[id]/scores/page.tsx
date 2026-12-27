import { notFound } from "next/navigation";
import { RankingTable } from "@/components/admin/RankingTable";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { getRankingRows, getTags } from "@/server/queries";

export default async function RankingPage({ params }: PageProps<"/admin/forms/[id]/scores">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const [data, tags, aiChecked] = await Promise.all([
    getRankingRows(id),
    getTags(),
    db.aiCheck.count({ where: { submission: { formId: id }, status: "ok" } }),
  ]);
  if (!data) notFound();
  return (
    <RankingTable
      formId={id}
      rows={data.rows}
      criteria={data.criteria.map((c) => ({ id: c.id, label: c.label, maxScore: c.maxScore }))}
      tags={tags}
      aiZeroThreshold={data.aiZeroThreshold}
      aiChecked={aiChecked}
    />
  );
}
