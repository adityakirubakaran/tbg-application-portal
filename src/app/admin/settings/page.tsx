import { PageHeader } from "@/components/ui";
import { GeneralSettingsForm, GptZeroCard } from "@/components/admin/SettingsForms";
import { requireRole } from "@/lib/auth/dal";
import { getPortalSettings } from "@/lib/settings";
import { formatDate } from "@/lib/utils";

export default async function SettingsPage() {
  await requireRole("ADMIN");
  const s = await getPortalSettings();
  return (
    <>
      <PageHeader title="Settings" description="Semester-level configuration for the portal." />
      <div className="grid max-w-5xl gap-6 lg:grid-cols-2">
        <GeneralSettingsForm semester={s.semester} aiAutoCheck={s.aiAutoCheck} aiMinChars={s.aiMinChars} />
        <GptZeroCard configured={s.gptzeroConfigured} hint={s.gptzeroKeyHint} updated={s.gptzeroUpdatedAt ? formatDate(s.gptzeroUpdatedAt, true) : null} />
      </div>
    </>
  );
}
