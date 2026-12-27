import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "Review queue" };

export default async function ReviewQueue() {
  const reviewer = await requireRole("REVIEWER");
  const assignments = await db.assignment.findMany({
    where: { reviewerId: reviewer.id, submission: { status: "SUBMITTED" } },
    orderBy: { createdAt: "asc" },
    include: {
      review: { select: { status: true, totalScore: true, updatedAt: true } },
      // Only non-identifying fields: the anonymous code, never name or email.
      submission: { select: { form: { select: { id: true, title: true, cycle: true } }, user: { select: { anonCode: true } } } },
    },
  });

  const groups = new Map<string, { title: string; cycle: string; items: typeof assignments }>();
  for (const a of assignments) {
    const f = a.submission.form;
    const g = groups.get(f.id) ?? { title: f.title, cycle: f.cycle, items: [] };
    g.items.push(a);
    groups.set(f.id, g);
  }
  const done = assignments.filter((a) => a.review?.status === "SUBMITTED").length;
  const nextUp = assignments.find((a) => a.review?.status !== "SUBMITTED");

  return (
    <>
      <PageHeader
        eyebrow="Reviewer"
        title="Your review queue"
        description="Applications are anonymized — names, emails and anything marked as personal information are hidden. Score each one against the rubric."
        actions={nextUp ? <Link href={`/review/${nextUp.id}`} className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy-700 px-4 text-sm font-semibold text-white hover:bg-navy-800">Start next review <ArrowRight className="h-4 w-4" /></Link> : null}
      />

      {assignments.length === 0 ? (
        <EmptyState title="Nothing assigned yet" body="An admin will assign applications to you. Check back soon." />
      ) : (
        <>
          <Card className="mb-6 p-5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-zinc-800">{done} of {assignments.length} reviews submitted</span>
              <span className="text-zinc-500">{Math.round((done / assignments.length) * 100)}%</span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100">
              <div className="h-full rounded-full bg-navy-700 transition-all" style={{ width: `${(done / assignments.length) * 100}%` }} />
            </div>
          </Card>

          {[...groups.entries()].map(([fid, g]) => (
            <section key={fid} className="mb-8">
              <h2 className="mb-3 text-lg font-bold text-navy-950">{g.title} {g.cycle ? <span className="text-sm font-medium text-zinc-500">· {g.cycle}</span> : null}</h2>
              <Card className="overflow-hidden">
                <table className="table-base">
                  <thead>
                    <tr>
                      <th>Applicant</th>
                      <th>Status</th>
                      <th>Assigned</th>
                      <th className="text-right">Your score</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {g.items.map((a) => (
                      <tr key={a.id} className="hover:bg-zinc-50/70">
                        <td className="font-mono text-[13px] font-semibold text-zinc-900">{a.submission.user.anonCode}</td>
                        <td>
                          {a.review?.status === "SUBMITTED" ? <Badge tone="green">Submitted</Badge> : a.review ? <Badge tone="amber">Draft</Badge> : <Badge tone="gray">Not started</Badge>}
                        </td>
                        <td className="text-zinc-500">{formatDate(a.createdAt)}</td>
                        <td className="text-right font-bold text-navy-900">{a.review?.status === "SUBMITTED" && a.review.totalScore !== null ? a.review.totalScore.toFixed(1) : "—"}</td>
                        <td className="text-right">
                          <Link href={`/review/${a.id}`} className="font-semibold text-navy-700 hover:underline">
                            {a.review?.status === "SUBMITTED" ? "View" : a.review ? "Continue" : "Review"}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Card>
            </section>
          ))}
        </>
      )}
    </>
  );
}
