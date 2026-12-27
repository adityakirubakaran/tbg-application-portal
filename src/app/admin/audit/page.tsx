import { Card, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";

export default async function AuditPage() {
  await requireRole("ADMIN");
  const logs = await db.auditLog.findMany({ orderBy: { createdAt: "desc" }, take: 300, include: { actor: { select: { email: true } } } });
  return (
    <>
      <PageHeader title="Audit log" description="The last 300 security-relevant events: sign-ins, role changes, exports, decisions, and settings changes." />
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr>
                <th>When</th>
                <th>Who</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap text-zinc-500">{formatDate(l.createdAt, true)}</td>
                  <td className="text-zinc-800">{l.actor?.email ?? "system"}</td>
                  <td><code className="rounded bg-zinc-100 px-1.5 py-0.5 text-xs">{l.action}</code></td>
                  <td className="text-xs text-zinc-500">{l.targetType ? `${l.targetType}:${l.targetId?.slice(-8)}` : "—"}</td>
                  <td className="max-w-[360px] truncate font-mono text-xs text-zinc-500">{JSON.stringify(l.meta) === "{}" ? "" : JSON.stringify(l.meta)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
