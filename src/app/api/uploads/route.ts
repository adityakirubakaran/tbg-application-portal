import { createHash } from "node:crypto";
import { getCurrentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { MAX_UPLOAD_BYTES } from "@/lib/constants";
import { db } from "@/lib/db";
import { FILE_KINDS, toQuestionDef } from "@/lib/forms/questions";
import { isSameOrigin, json } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { mimeFor, putObject, sanitizeFilename, sniffKind } from "@/lib/storage";
import { isAcceptingResponses } from "@/lib/time";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return json({ error: "Forbidden" }, 403);
  const user = await getCurrentUser();
  if (!user) return json({ error: "Sign in again to upload." }, 401);
  if (user.role !== "APPLICANT") return json({ error: "Uploads are disabled in preview mode." }, 403);
  if (!rateLimit(`upload:${user.id}`, 20, 60_000)) return json({ error: "Too many uploads. Wait a minute." }, 429);

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_UPLOAD_BYTES + 64 * 1024) return json({ error: "File is too large (10 MB max)." }, 413);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "Invalid upload" }, 400);
  }
  const file = form.get("file");
  const formId = String(form.get("formId") ?? "");
  const questionId = String(form.get("questionId") ?? "");
  if (!(file instanceof File) || !formId || !questionId) return json({ error: "Invalid upload" }, 400);

  const question = await db.question.findFirst({ where: { id: questionId, formId }, include: { form: true } });
  if (!question || question.type !== "FILE_UPLOAD") return json({ error: "Invalid upload" }, 400);
  if (question.form.kind === "EXTERNAL" || !isAcceptingResponses(question.form)) return json({ error: "This form is closed." }, 403);

  const existing = await db.submission.findUnique({ where: { formId_userId: { formId, userId: user.id } } });
  if (existing?.status === "SUBMITTED" && !question.form.allowEditAfterSubmit) return json({ error: "Already submitted." }, 403);

  const q = toQuestionDef(question);
  const maxBytes = Math.min((q.config.maxSizeMB ?? 10) * 1024 * 1024, MAX_UPLOAD_BYTES);
  if (file.size === 0) return json({ error: "That file is empty." }, 400);
  if (file.size > maxBytes) return json({ error: `File is too large (${q.config.maxSizeMB ?? 10} MB max).` }, 413);

  const pending = await db.upload.count({ where: { userId: user.id, questionId, submissionId: null } });
  if (pending >= 15) return json({ error: "Too many unsaved uploads for this question. Submit or reload the page." }, 429);

  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniffKind(buf);
  const accept = q.config.accept ?? ["pdf"];
  if (!kind || !accept.includes(kind)) {
    return json({ error: `Unsupported file. Allowed: ${accept.map((k) => FILE_KINDS[k].label).join(", ")}` }, 415);
  }

  const storageKey = await putObject(buf);
  const ext = FILE_KINDS[kind].ext[0];
  let name = sanitizeFilename(file.name);
  if (!name.toLowerCase().endsWith(ext) && !(kind === "jpg" && /\.jpe?g$/i.test(name))) name = `${name}${ext}`;

  const upload = await db.upload.create({
    data: {
      userId: user.id,
      formId,
      questionId,
      originalName: name,
      mimeType: mimeFor(kind),
      size: buf.length,
      sha256: createHash("sha256").update(buf).digest("hex"),
      storageKey,
    },
  });
  await audit(user.id, "upload.create", { type: "upload", id: upload.id }, { size: buf.length, kind });
  return json({ id: upload.id, name: upload.originalName, size: upload.size, mimeType: upload.mimeType });
}
