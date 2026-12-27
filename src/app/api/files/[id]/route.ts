import { getCurrentUser } from "@/lib/auth/dal";
import { db } from "@/lib/db";
import { getObject } from "@/lib/storage";

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

/**
 * Authorised file download.
 *  - Admins: any file.
 *  - Applicants: their own files.
 *  - Reviewers: only files on submissions assigned to them, on questions not marked PII,
 *    and with a neutral filename (original names often contain the applicant's name).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  if (!/^[a-z0-9]{10,40}$/.test(id)) return notFound();
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });

  const upload = await db.upload.findUnique({ where: { id } });
  if (!upload) return notFound();

  let filename = upload.originalName;
  if (user.role === "ADMIN") {
    // allowed
  } else if (user.role === "APPLICANT") {
    if (upload.userId !== user.id) return notFound();
  } else if (user.role === "REVIEWER") {
    if (!upload.submissionId) return notFound();
    const [assignment, question] = await Promise.all([
      db.assignment.findFirst({ where: { submissionId: upload.submissionId, reviewerId: user.id } }),
      db.question.findUnique({ where: { id: upload.questionId }, select: { isPii: true } }),
    ]);
    if (!assignment || !question || question.isPii) return notFound();
    const ext = upload.originalName.match(/\.[a-z0-9]+$/i)?.[0] ?? "";
    filename = `attachment-${upload.id.slice(-6)}${ext}`;
  } else {
    return notFound();
  }

  let data: Buffer;
  try {
    data = await getObject(upload.storageKey);
  } catch {
    return notFound();
  }

  const download = new URL(request.url).searchParams.get("download") === "1";
  const inline = !download && (upload.mimeType === "application/pdf" || upload.mimeType.startsWith("image/"));
  const asciiName = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": upload.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
