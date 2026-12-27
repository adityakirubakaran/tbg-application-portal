import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge, ButtonLink, Card, EmptyState, PageHeader, StatCard, formStatusTone } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { FORM_KIND_LABELS, FORM_STATUS_LABELS } from "@/lib/constants";
import { db } from "@/lib/db";
import { getPortalSettings } from "@/lib/settings";
import { formatDate } from "@/lib/utils";

export default async function AdminOverview() {
  const admin = await requireRole("ADMIN");
  const [applicants, reviewers, forms, assignments, completed, settings, recent] = await Promise.all([
    db.user.count({ where: { role: "APPLICANT" } }),
    db.user.count({ where: { role: "REVIEWER", disabled: false } }),
    db.form.findMany({
      orderBy: { updatedAt: "desc" },
      take: 8,
      include: { _count: { select: { submissions: { where: { status: "SUBMITTED" } } } } },
    }),
    db.assignment.count(),
    db.review.count({ where: { status: "SUBMITTED" } }),
    getPortalSettings(),
    db.submission.findMany({
      where: { status: "SUBMITTED" },
      orderBy: { submittedAt: "desc" },
      take: 6,
      include: { user: { select: { id: true, email: true, name: true } }, form: { select: { title: true } } },
    }),
  ]);

  return (
    <>
      <PageHeader
        eyebrow={settings.semester || "TBG Recruiting"}
        title={`Welcome back${admin.name ? `, ${admin.name.split(" ")[0]}` : ""}`}
        description="Everything happening across forms, applicants, and reviews."
        actions={<ButtonLink href="/admin/forms">Manage forms</ButtonLink>}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Applicant accounts" value={applicants} />
        <StatCard label="Active reviewers" value={reviewers} />
        <StatCard label="Reviews completed" value={`${completed}/${assignments}`} sub={assignments ? `${Math.round((completed / assignments) * 100)}% of assignments` : "No assignments yet"} />
        <StatCard
          label="AI detection"
          value={settings.gptzeroConfigured ? "On" : "Off"}
          sub={settings.gptzeroConfigured ? `GPTZero key ${settings.gptzeroKeyHint}` : <Link className="font-semibold text-navy-700 hover:underline" href="/admin/settings">Add a GPTZero key</Link>}
        />
      </div>

      <div className="mt-8 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
        <Card>
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
            <h2 className="font-bold text-navy-950">Forms</h2>
            <Link href="/admin/forms" className="text-sm font-semibold text-navy-700 hover:underline">View all</Link>
          </div>
          {forms.length === 0 ? (
            <div className="p-5">
              <EmptyState title="No forms yet" body="Create an interest form or application to get started." action={<ButtonLink href="/admin/forms">Create a form</ButtonLink>} />
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {forms.map((f) => (
                <li key={f.id}>
                  <Link href={`/admin/forms/${f.id}`} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-zinc-50">
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold text-zinc-900">{f.title}</div>
                      <div className="text-[13px] text-zinc-500">{FORM_KIND_LABELS[f.kind]}{f.cycle ? ` · ${f.cycle}` : ""}</div>
                    </div>
                    <Badge tone={formStatusTone[f.status]}>{FORM_STATUS_LABELS[f.status]}</Badge>
                    <div className="w-24 text-right text-sm"><span className="font-bold text-zinc-900">{f._count.submissions}</span> <span className="text-zinc-500">submitted</span></div>
                    <ArrowRight className="h-4 w-4 text-zinc-300" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <div className="border-b border-zinc-100 px-5 py-4">
            <h2 className="font-bold text-navy-950">Latest submissions</h2>
          </div>
          {recent.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-zinc-500">No submissions yet.</p>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {recent.map((s) => (
                <li key={s.id}>
                  <Link href={`/admin/applicants/${s.user.id}`} className="block px-5 py-3 transition hover:bg-zinc-50">
                    <div className="flex items-center justify-between gap-3">
                      <span className="truncate font-semibold text-zinc-900">{s.user.name ?? s.user.email}</span>
                      <span className="shrink-0 text-xs text-zinc-500">{formatDate(s.submittedAt, true)}</span>
                    </div>
                    <div className="truncate text-[13px] text-zinc-500">{s.form.title}</div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
