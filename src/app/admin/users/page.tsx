import { Badge, Card, PageHeader, roleTone } from "@/components/ui";
import { AddTeamForm, UserRowActions } from "@/components/admin/UserControls";
import { requireRole } from "@/lib/auth/dal";
import { ROLE_LABELS } from "@/lib/constants";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";

export default async function UsersPage() {
  const me = await requireRole("ADMIN");
  const team = await db.user.findMany({
    where: { role: { in: ["ADMIN", "REVIEWER"] } },
    orderBy: [{ role: "asc" }, { email: "asc" }],
    include: {
      _count: { select: { assignments: true } },
      assignments: { select: { review: { select: { status: true } } } },
    },
  });

  return (
    <>
      <PageHeader
        title="Team & roles"
        description="Add reviewers and admins by their @berkeley.edu email. They get access the moment they sign in with that Google account."
      />
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Role</th>
                  <th className="text-right">Reviews</th>
                  <th>Last sign-in</th>
                  <th className="text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {team.map((u) => {
                  const done = u.assignments.filter((a) => a.review?.status === "SUBMITTED").length;
                  return (
                    <tr key={u.id} className={u.disabled ? "opacity-50" : undefined}>
                      <td>
                        <div className="font-semibold text-zinc-900">{u.name ?? u.email.split("@")[0]} {u.id === me.id ? <span className="text-xs font-normal text-zinc-400">(you)</span> : null}</div>
                        <div className="text-[13px] text-zinc-500">{u.email}</div>
                      </td>
                      <td>
                        <Badge tone={roleTone[u.role]}>{ROLE_LABELS[u.role]}</Badge>
                        {u.disabled ? <Badge tone="red" className="ml-1">Disabled</Badge> : null}
                        {!u.lastLoginAt ? <Badge tone="gray" className="ml-1">Invited</Badge> : null}
                      </td>
                      <td className="text-right tabular-nums">{u.role === "REVIEWER" ? `${done}/${u._count.assignments}` : "—"}</td>
                      <td className="text-zinc-500">{formatDate(u.lastLoginAt, true)}</td>
                      <td className="text-right">
                        {u.id !== me.id ? <UserRowActions userId={u.id} role={u.role} disabled={u.disabled} /> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
        <AddTeamForm />
      </div>
    </>
  );
}
