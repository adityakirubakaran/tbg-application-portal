import Link from "next/link";
import { Badge, Card, EmptyState, Field, PageHeader, formStatusTone } from "@/components/ui";
import { SubmitButton } from "@/components/ui/client";
import { requireRole } from "@/lib/auth/dal";
import { FORM_KIND_LABELS, FORM_STATUS_LABELS } from "@/lib/constants";
import { db } from "@/lib/db";
import { getPortalSettings } from "@/lib/settings";
import { formatDate } from "@/lib/utils";
import { createForm } from "@/server/form-actions";

export default async function FormsPage() {
  await requireRole("ADMIN");
  const [forms, settings] = await Promise.all([
    db.form.findMany({
      orderBy: [{ createdAt: "desc" }],
      include: {
        _count: { select: { questions: true } },
        submissions: { select: { status: true } },
      },
    }),
    getPortalSettings(),
  ]);

  return (
    <>
      <PageHeader title="Forms" description="Interest forms, applications, and anything else you need to collect. Each form gets a shareable link and QR code." />

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card className="overflow-hidden">
          {forms.length === 0 ? (
            <div className="p-6">
              <EmptyState title="No forms yet" body="Create your first form with the panel on the right." />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="table-base">
                <thead>
                  <tr>
                    <th>Form</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th className="text-right">Submitted</th>
                    <th className="text-right">In progress</th>
                    <th>Updated</th>
                  </tr>
                </thead>
                <tbody>
                  {forms.map((f) => {
                    const submitted = f.submissions.filter((s) => s.status === "SUBMITTED").length;
                    return (
                      <tr key={f.id} className="hover:bg-zinc-50/70">
                        <td>
                          <Link href={`/admin/forms/${f.id}`} className="font-semibold text-zinc-900 hover:text-navy-700">{f.title}</Link>
                          <div className="text-[13px] text-zinc-500">{f.cycle || "No cycle"} · {f._count.questions} questions</div>
                        </td>
                        <td className="text-zinc-600">{FORM_KIND_LABELS[f.kind]}</td>
                        <td><Badge tone={formStatusTone[f.status]}>{FORM_STATUS_LABELS[f.status]}</Badge></td>
                        <td className="text-right font-semibold">{submitted}</td>
                        <td className="text-right text-zinc-500">{f.submissions.length - submitted}</td>
                        <td className="text-zinc-500">{formatDate(f.updatedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card className="h-fit p-5">
          <h2 className="font-bold text-navy-950">New form</h2>
          <p className="mt-1 text-[13px] text-zinc-500">Starts with sensible questions you can edit.</p>
          <form action={createForm} className="mt-4 space-y-4">
            <Field label="Title" htmlFor="title" required>
              <input id="title" name="title" required maxLength={200} className="input" placeholder="Spring 2027 Interest Form" />
            </Field>
            <Field label="Type" htmlFor="kind">
              <select id="kind" name="kind" className="input" defaultValue="INTEREST">
                <option value="INTEREST">Interest form</option>
                <option value="APPLICATION">Application (with rubric)</option>
                <option value="EXTERNAL">External, imported from CSV (e.g. URM)</option>
                <option value="OTHER">Other</option>
              </select>
            </Field>
            <Field label="Recruiting cycle" htmlFor="cycle" hint="Shown to applicants and used to group forms.">
              <input id="cycle" name="cycle" maxLength={60} className="input" defaultValue={settings.semester} placeholder="Spring 2027" />
            </Field>
            <Field label="Ranking flag" htmlFor="rankingFlag" hint="Optional. Shown on these candidates in the overall ranking, e.g. URM.">
              <input id="rankingFlag" name="rankingFlag" maxLength={20} className="input" placeholder="URM" />
            </Field>
            <SubmitButton className="w-full" pendingLabel="Creating…">Create form</SubmitButton>
          </form>
        </Card>
      </div>
    </>
  );
}
