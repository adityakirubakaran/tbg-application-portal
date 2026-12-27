import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { Badge, formStatusTone } from "@/components/ui";
import { NavLink } from "@/components/ui/client";
import { requireRole } from "@/lib/auth/dal";
import { FORM_KIND_LABELS, FORM_STATUS_LABELS } from "@/lib/constants";
import { db } from "@/lib/db";

export default async function FormLayout({ children, params }: LayoutProps<"/admin/forms/[id]">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const form = await db.form.findUnique({
    where: { id },
    select: { id: true, title: true, status: true, kind: true, slug: true, cycle: true, rankingFlag: true },
  });
  if (!form) notFound();

  const base = `/admin/forms/${form.id}`;
  const tabs = [
    { href: base, label: "Questions", exact: true },
    { href: `${base}/settings`, label: "Settings" },
    { href: `${base}/share`, label: "Share & QR" },
    { href: `${base}/rubric`, label: "Rubric" },
    { href: `${base}/responses`, label: "Responses" },
    { href: `${base}/import`, label: "Import CSV" },
    { href: `${base}/scores`, label: "Ranking" },
  ];

  return (
    <>
      <div className="mb-5">
        <Link href="/admin/forms" className="text-[13px] font-semibold text-zinc-500 hover:text-navy-700">← All forms</Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="text-[26px] font-bold tracking-tight text-navy-950">{form.title}</h1>
          <Badge tone={formStatusTone[form.status]}>{FORM_STATUS_LABELS[form.status]}</Badge>
          <Badge tone="navy">{FORM_KIND_LABELS[form.kind]}</Badge>
          {form.rankingFlag ? <Badge tone="violet">Flag: {form.rankingFlag}</Badge> : null}
          {form.cycle ? <span className="text-sm text-zinc-500">{form.cycle}</span> : null}
          <Link href={`/f/${form.slug}`} target="_blank" className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-navy-700 hover:underline">
            Preview form <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
      <div className="mb-6 flex gap-1 overflow-x-auto border-b border-zinc-200">
        {tabs.map((t) => (
          <NavLink
            key={t.href}
            href={t.href}
            exact={t.exact}
            className="-mb-px whitespace-nowrap border-b-2 border-transparent px-3.5 py-2.5 text-sm font-semibold text-zinc-500 transition hover:text-zinc-900"
            activeClassName="!border-navy-700 !text-navy-800"
          >
            {t.label}
          </NavLink>
        ))}
      </div>
      {children}
    </>
  );
}
