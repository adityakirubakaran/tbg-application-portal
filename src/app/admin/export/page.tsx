import { ExportBuilder } from "@/components/admin/ExportBuilder";
import { Card, PageHeader } from "@/components/ui";
import { CopyButton } from "@/components/ui/client";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { decodeFilter, resolveAudience } from "@/server/audience";
import { getTags } from "@/server/queries";

export default async function ExportPage({ searchParams }: PageProps<"/admin/export">) {
  await requireRole("ADMIN");
  const sp = await searchParams;
  const raw = typeof sp.f === "string" ? sp.f : null;
  const filter = decodeFilter(raw) ?? { match: "ALL" as const, conditions: [] };
  const [forms, people, tags] = await Promise.all([
    db.form.findMany({ orderBy: { createdAt: "desc" }, select: { id: true, title: true, kind: true, cycle: true } }),
    resolveAudience(filter),
    getTags(),
  ]);
  const encoded = Buffer.from(JSON.stringify(filter)).toString("base64url");

  return (
    <>
      <PageHeader
        title="Email export"
        description="Build a list of applicants by what they've filled out, then download a CSV or copy the emails straight into BCC."
      />
      <div className="grid items-start gap-6 xl:grid-cols-[420px_1fr]">
        <ExportBuilder forms={forms} initial={filter} tags={tags} />
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 px-5 py-4">
            <div>
              <div className="text-2xl font-bold text-navy-950">{people.length}</div>
              <div className="text-[13px] text-zinc-500">{filter.conditions.length ? "matching applicants" : "applicants (no filters)"}</div>
            </div>
            <div className="flex gap-2">
              <CopyButton value={people.map((p) => p.email).join(", ")} label="Copy emails" />
              <a href={`/api/admin/export?f=${encoded}`} className="inline-flex h-10 items-center rounded-lg bg-navy-700 px-4 text-sm font-semibold text-white hover:bg-navy-800">Download CSV</a>
            </div>
          </div>
          <div className="max-h-[560px] overflow-y-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Name</th>
                </tr>
              </thead>
              <tbody>
                {people.slice(0, 200).map((p) => (
                  <tr key={p.id}>
                    <td className="font-mono text-[13px]">{p.email}</td>
                    <td>{p.name || <span className="text-zinc-400">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {people.length > 200 ? <p className="px-5 py-3 text-center text-xs text-zinc-500">Showing 200 of {people.length}. The CSV includes everyone.</p> : null}
          </div>
        </Card>
      </div>
    </>
  );
}
