import Link from "next/link";
import { Search } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader, decisionTone } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";

export default async function ApplicantsPage({ searchParams }: PageProps<"/admin/applicants">) {
  await requireRole("ADMIN");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";

  const users = await db.user.findMany({
    where: {
      role: "APPLICANT",
      ...(q ? { OR: [{ email: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }] } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: 500,
    include: { submissions: { include: { form: { select: { title: true } } }, orderBy: { createdAt: "asc" } } },
  });

  return (
    <>
      <PageHeader title="Applicants" description="Every applicant account, with all of their submissions linked together." />
      <form className="mb-4 flex max-w-md items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input name="q" defaultValue={q} placeholder="Search name or email" className="input pl-9" />
        </div>
      </form>
      <Card className="overflow-hidden">
        {users.length === 0 ? (
          <div className="p-6"><EmptyState title={q ? "No matches" : "No applicants yet"} /></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Applicant</th>
                  <th>Submissions</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-zinc-50/70">
                    <td>
                      <Link href={`/admin/applicants/${u.id}`} className="font-semibold text-zinc-900 hover:text-navy-700">{u.name ?? u.email.split("@")[0]}</Link>
                      <div className="text-[13px] text-zinc-500">{u.email}</div>
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {u.submissions.length === 0 ? <span className="text-xs text-zinc-400">Account only</span> : null}
                        {u.submissions.map((s) => (
                          <Badge key={s.id} tone={s.status === "DRAFT" ? "gray" : decisionTone[s.decision] === "gray" ? "navy" : decisionTone[s.decision]}>
                            {s.form.title}{s.status === "DRAFT" ? " (draft)" : s.decision !== "PENDING" ? ` · ${s.decision.toLowerCase()}` : ""}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className="text-zinc-500">{formatDate(u.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
