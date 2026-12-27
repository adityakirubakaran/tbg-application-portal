import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { Card, Notice, buttonClass } from "@/components/ui";
import { CopyButton } from "@/components/ui/client";
import { requireRole } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { env } from "@/lib/env";
import { isAcceptingResponses } from "@/lib/time";

export default async function SharePage({ params }: PageProps<"/admin/forms/[id]/share">) {
  await requireRole("ADMIN");
  const { id } = await params;
  const form = await db.form.findUnique({ where: { id } });
  if (!form) notFound();

  const url = `${env.APP_URL}/f/${form.slug}`;
  const color = { dark: "#191f50", light: "#ffffff" };
  const [svg, png] = await Promise.all([
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color }),
    QRCode.toDataURL(url, { width: 1200, margin: 2, errorCorrectionLevel: "M", color }),
  ]);
  const svgData = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;
  const live = isAcceptingResponses(form);

  return (
    <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
      <Card className="p-6">
        <div className="rounded-2xl bg-navy-900 p-5">
          <div className="rounded-xl bg-white p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={svgData} alt={`QR code linking to ${url}`} className="aspect-square w-full" />
          </div>
          <p className="mt-4 text-center text-sm font-semibold text-white">{form.title}</p>
          <p className="text-center text-xs text-white/60">Scan · sign in with Berkeley Google · done</p>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <a href={png} download={`${form.slug}-qr.png`} className={buttonClass("primary", "md", "w-full")}>PNG</a>
          <a href={svgData} download={`${form.slug}-qr.svg`} className={buttonClass("secondary", "md", "w-full")}>SVG</a>
        </div>
      </Card>

      <div className="space-y-4">
        {!live ? (
          <Notice tone="amber">
            This form isn&apos;t accepting responses right now (status: {form.status.toLowerCase()}). Open it from the Settings tab before sharing.
          </Notice>
        ) : (
          <Notice tone="green">This form is live and accepting responses.</Notice>
        )}
        <Card className="p-6">
          <h2 className="font-bold text-navy-950">Shareable link</h2>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <input readOnly value={url} className="input font-mono text-sm" aria-label="Form link" />
            <CopyButton value={url} label="Copy link" />
          </div>
          <h3 className="mt-6 text-sm font-bold text-zinc-800">How it works</h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm text-zinc-600">
            <li>Applicants scan the QR code (e.g. at Calapalooza or an info session) or open the link.</li>
            <li>They sign in with their <strong>@berkeley.edu</strong> Google account. First-timers get an account automatically.</li>
            <li>Their answers save to that account, so a later application links back to this submission.</li>
          </ol>
        </Card>
      </div>
    </div>
  );
}
