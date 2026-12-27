import { Card, EmptyState, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { average } from "@/lib/scoring";

export default async function AssignmentsPage() {
  await requireRole("ADMIN");
  const reviewers = await db.user.findMany({
    where: { role: "REVIEWER" },
    orderBy: { email: "asc" },
    include: { assignments: { include: { review: { select: { status: true, totalScore: true } } } } },
  });
  const allTotals = reviewers.flatMap((r) => r.assignments.map((a) => (a.review?.status === "SUBMITTED" ? a.review.totalScore : null)));
  const overall = average(allTotals);

  return (
    <>
      <PageHeader
        title="Review progress"
        description="Who has finished their queue, and how each reviewer's average compares to everyone else's (useful for spotting harsh or lenient scorers)."
      />
      {reviewers.length === 0 ? (
        <EmptyState title="No reviewers yet" body="Add reviewers from Team & roles." />
      ) : (
        <Card className="overflow-hidden">
          <table className="table-base">
            <thead>
              <tr>
                <th>Reviewer</th>
                <th>Progress</th>
                <th className="text-right">Submitted</th>
                <th className="text-right">Drafts</th>
                <th className="text-right">Not started</th>
                <th className="text-right">Avg score given</th>
              </tr>
            </thead>
            <tbody>
              {reviewers.map((r) => {
                const total = r.assignments.length;
                const done = r.assignments.filter((a) => a.review?.status === "SUBMITTED").length;
                const drafts = r.assignments.filter((a) => a.review?.status === "DRAFT").length;
                const avg = average(r.assignments.map((a) => (a.review?.status === "SUBMITTED" ? a.review.totalScore : null)));
                const delta = avg !== null && overall !== null ? Math.round((avg - overall) * 10) / 10 : null;
                return (
                  <tr key={r.id}>
                    <td>
                      <div className="font-semibold text-zinc-900">{r.name ?? r.email.split("@")[0]}</div>
                      <div className="text-[13px] text-zinc-500">{r.email}</div>
                    </td>
                    <td className="w-56">
                      <div className="h-2 overflow-hidden rounded-full bg-zinc-100">
                        <div className="h-full rounded-full bg-navy-700" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
                      </div>
                      <div className="mt-1 text-xs text-zinc-500">{total ? Math.round((done / total) * 100) : 0}% of {total}</div>
                    </td>
                    <td className="text-right font-semibold">{done}</td>
                    <td className="text-right text-amber-700">{drafts}</td>
                    <td className="text-right text-zinc-500">{total - done - drafts}</td>
                    <td className="text-right">
                      {avg !== null ? (
                        <span className="font-semibold">
                          {avg.toFixed(1)}{" "}
                          {delta !== null && delta !== 0 ? <span className={delta > 0 ? "text-emerald-700" : "text-red-600"}>({delta > 0 ? "+" : ""}{delta})</span> : null}
                        </span>
                      ) : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
