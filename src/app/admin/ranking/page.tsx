import Link from "next/link";
import { OverallRankingTable } from "@/components/admin/OverallRankingTable";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { getPortalSettings } from "@/lib/settings";
import { getOverallRanking, getTags, type Combine } from "@/server/queries";

export default async function OverallRankingPage({ searchParams }: PageProps<"/admin/ranking">) {
  await requireRole("ADMIN");
  const sp = await searchParams;
  const settings = await getPortalSettings();
  const combine: Combine = sp.combine === "avg" || sp.combine === "sum" ? sp.combine : "max";
  const exclude = typeof sp.exclude === "string" ? sp.exclude.split(",").filter((x) => /^[a-z0-9]{10,40}$/.test(x)).slice(0, 50) : [];
  const [data, tags] = await Promise.all([
    getOverallRanking({ cycle: typeof sp.cycle === "string" ? sp.cycle : settings.semester || null, combine, exclude }),
    getTags(),
  ]);

  return (
    <>
      <PageHeader
        title="Overall ranking"
        description="Every candidate in a recruiting cycle across all scored forms, such as the main application and partner applications like URM. Each form is graded on its own rubric; final scores (0–100, after penalties) are combined here."
      />
      {data.forms.length === 0 ? (
        <EmptyState title="No scored forms yet" body={<>Add a rubric to an application form. <Link className="font-semibold text-navy-700" href="/admin/forms">Go to forms</Link></>} />
      ) : (
        <OverallRankingTable data={data} combine={combine} tags={tags} />
      )}
    </>
  );
}
