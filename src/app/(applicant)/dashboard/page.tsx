import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, CheckCircle2, Clock, FileText } from "lucide-react";
import { Badge, Card, EmptyState } from "@/components/ui";
import { homeFor, requireUser } from "@/lib/auth/dal";
import { FORM_KIND_LABELS, PROFILE_KEYS, type ProfileKey } from "@/lib/constants";
import { db } from "@/lib/db";
import { isAcceptingResponses } from "@/lib/time";
import { formatDate } from "@/lib/utils";

export const metadata: Metadata = { title: "My applications" };

export default async function Dashboard() {
  const user = await requireUser("/dashboard");
  if (user.role !== "APPLICANT") redirect(homeFor(user.role));

  const [forms, mine, me] = await Promise.all([
    db.form.findMany({ where: { status: "OPEN", kind: { not: "EXTERNAL" } }, orderBy: [{ kind: "asc" }, { closesAt: "asc" }] }),
    db.submission.findMany({ where: { userId: user.id, form: { kind: { not: "EXTERNAL" } } }, include: { form: true }, orderBy: { updatedAt: "desc" } }),
    db.user.findUnique({ where: { id: user.id }, select: { profile: true, name: true } }),
  ]);
  const mineByForm = new Map(mine.map((s) => [s.formId, s]));
  const open = forms.filter((f) => isAcceptingResponses(f));
  const past = mine.filter((s) => !open.some((f) => f.id === s.formId));
  const profile = (me?.profile ?? {}) as Record<string, unknown>;
  const profileEntries = (Object.keys(PROFILE_KEYS) as ProfileKey[])
    .filter((k) => profile[k] !== undefined && profile[k] !== "")
    .map((k) => [PROFILE_KEYS[k].label, Array.isArray(profile[k]) ? (profile[k] as string[]).join(", ") : String(profile[k])] as const);

  const firstName = (typeof profile.preferred_name === "string" && profile.preferred_name) || (typeof profile.full_name === "string" ? profile.full_name.split(" ")[0] : null) || me?.name?.split(" ")[0];

  return (
    <div className="space-y-10">
      <section>
        <p className="eyebrow">The Berkeley Group</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-navy-950">{firstName ? `Hi, ${firstName}` : "Welcome"}</h1>
        <p className="mt-2 max-w-2xl text-[15px] text-zinc-600">
          Everything you submit is saved to <strong>{user.email}</strong>, so your interest form, application, and any follow-ups stay connected.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-lg font-bold text-navy-950">Open now</h2>
        {open.length === 0 ? (
          <EmptyState title="Nothing is open right now" body="We'll email you when recruiting opens. Follow TBG on Instagram for event dates." />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {open.map((f) => {
              const s = mineByForm.get(f.id);
              const state = s?.status === "SUBMITTED" ? "submitted" : s ? "progress" : "new";
              return (
                <Link key={f.id} href={`/f/${f.slug}`} className="card group flex flex-col p-5 transition hover:border-navy-300 hover:shadow-md">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-navy-50 text-navy-700"><FileText className="h-5 w-5" /></div>
                    {state === "submitted" ? <Badge tone="green"><CheckCircle2 className="h-3 w-3" /> Submitted</Badge> : state === "progress" ? <Badge tone="amber"><Clock className="h-3 w-3" /> In progress</Badge> : <Badge tone="navy">Not started</Badge>}
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-zinc-900">{f.title}</h3>
                  <p className="text-sm text-zinc-500">{FORM_KIND_LABELS[f.kind]}{f.cycle ? ` · ${f.cycle}` : ""}</p>
                  {f.description ? <p className="mt-2 line-clamp-2 text-sm text-zinc-600">{f.description}</p> : null}
                  <div className="mt-auto flex items-center justify-between pt-5 text-sm">
                    <span className="text-zinc-500">{f.closesAt ? `Due ${formatDate(f.closesAt, true)} PT` : "No deadline"}</span>
                    <span className="inline-flex items-center gap-1 font-semibold text-navy-700">
                      {state === "submitted" ? (f.allowEditAfterSubmit ? "View or edit" : "View") : state === "progress" ? "Continue" : "Start"}
                      <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid gap-6 md:grid-cols-[1fr_320px]">
        <section>
          <h2 className="mb-3 text-lg font-bold text-navy-950">Your history</h2>
          {past.length === 0 && mine.length === 0 ? (
            <Card className="p-6 text-sm text-zinc-500">No submissions yet.</Card>
          ) : (
            <Card className="divide-y divide-zinc-100">
              {mine.map((s) => (
                <Link key={s.id} href={`/f/${s.form.slug}`} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-zinc-50">
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-zinc-900">{s.form.title}</div>
                    <div className="text-[13px] text-zinc-500">{s.status === "SUBMITTED" ? `Submitted ${formatDate(s.submittedAt, true)}` : `Last edited ${formatDate(s.updatedAt, true)}`}</div>
                  </div>
                  <Badge tone={s.status === "SUBMITTED" ? "green" : "amber"}>{s.status === "SUBMITTED" ? "Submitted" : "Draft"}</Badge>
                </Link>
              ))}
            </Card>
          )}
        </section>
        <section>
          <h2 className="mb-3 text-lg font-bold text-navy-950">Saved profile</h2>
          <Card className="p-5">
            {profileEntries.length === 0 ? (
              <p className="text-sm text-zinc-500">Details like your name and major will appear here after your first submission, and pre-fill future forms.</p>
            ) : (
              <dl className="space-y-2.5 text-sm">
                {profileEntries.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-semibold uppercase tracking-wide text-zinc-500">{k}</dt>
                    <dd className="text-zinc-900">{v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </Card>
        </section>
      </div>
    </div>
  );
}
