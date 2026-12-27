import { notFound } from "next/navigation";
import { FormSettingsForm } from "@/components/admin/FormSettingsForm";
import { Card } from "@/components/ui";
import { ConfirmButton, SubmitButton } from "@/components/ui/client";
import { buttonClass } from "@/components/ui";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { dateToPacificInput } from "@/lib/time";
import { deleteForm, duplicateForm } from "@/server/form-actions";

export default async function FormSettingsPage({ params }: PageProps<"/admin/forms/[id]/settings">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const form = await db.form.findUnique({ where: { id }, include: { _count: { select: { submissions: true } } } });
  if (!form) notFound();

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
      <FormSettingsForm
        formId={form.id}
        initial={{
          title: form.title,
          description: form.description,
          kind: form.kind,
          status: form.status,
          rankingFlag: form.rankingFlag,
          cycle: form.cycle,
          slug: form.slug,
          opensAt: dateToPacificInput(form.opensAt),
          closesAt: dateToPacificInput(form.closesAt),
          confirmationMessage: form.confirmationMessage,
          allowEditAfterSubmit: form.allowEditAfterSubmit,
        }}
      />
      <div className="space-y-4">
        <Card className="p-5">
          <h3 className="font-bold text-navy-950">Duplicate</h3>
          <p className="mt-1 text-[13px] text-zinc-500">Copy questions and rubric into a new draft — handy for next semester.</p>
          <form action={duplicateForm.bind(null, form.id)} className="mt-3">
            <SubmitButton variant="secondary" pendingLabel="Duplicating…">Duplicate form</SubmitButton>
          </form>
        </Card>
        <Card className="border-red-200 p-5">
          <h3 className="font-bold text-red-700">Delete form</h3>
          <p className="mt-1 text-[13px] text-zinc-500">
            Permanently deletes the form and its {form._count.submissions} submission(s), reviews and files. This cannot be undone.
          </p>
          <form action={deleteForm.bind(null, form.id)} className="mt-3">
            <ConfirmButton
              type="submit"
              message={`Delete "${form.title}" and all ${form._count.submissions} submissions? This cannot be undone.`}
              className={buttonClass("danger")}
            >
              Delete form
            </ConfirmButton>
          </form>
        </Card>
      </div>
    </div>
  );
}
