import { getCurrentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { csvResponse, toCsv } from "@/lib/csv";
import { db } from "@/lib/db";
import { decodeFilter, resolveAudience } from "@/server/audience";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return new Response("Not found", { status: 404 });

  const filter = decodeFilter(new URL(request.url).searchParams.get("f")) ?? { match: "ALL" as const, conditions: [] };
  const people = await resolveAudience(filter);
  const anyForm = filter.conditions.some((c) => c.formId === "ANY");
  const formIds = anyForm
    ? (await db.form.findMany({ where: { rubric: { some: {} } }, select: { id: true } })).map((f) => f.id)
    : Array.from(new Set(filter.conditions.map((c) => c.formId)));
  const [forms, tags] = await Promise.all([
    db.form.findMany({ where: { id: { in: formIds } }, select: { id: true, title: true } }),
    db.tag.findMany({ select: { id: true, name: true } }),
  ]);
  const tagName = new Map(tags.map((t) => [t.id, t.name]));

  const header = ["Email", "Name", ...forms.flatMap((f) => [`${f.title} — status`, `${f.title} — decision`, `${f.title} — rejected at`, `${f.title} — tags`])];
  const rows = people.map((p) => [
    p.email,
    p.name,
    ...forms.flatMap((f) => {
      const s = p.submissions.find((x) => x.formId === f.id);
      return [
        s ? s.status : "NOT_STARTED",
        s?.status === "SUBMITTED" ? s.decision : "",
        s?.decision === "REJECTED" ? (s.rejectedStageId ? (tagName.get(s.rejectedStageId) ?? "") : "Application review") : "",
        s ? s.tags.map((t) => tagName.get(t.tagId) ?? "").filter(Boolean).join("; ") : "",
      ];
    }),
  ]);
  await audit(user.id, "export.emails", null, { count: people.length, filter });
  return csvResponse(`tbg-emails-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(header, rows));
}
