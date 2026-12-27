"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Prisma } from "@/generated/prisma/client";
import { requireRole } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { isBerkeleyEmail } from "@/lib/constants";
import { anonCode } from "@/lib/crypto";
import { CsvError, parseCsv } from "@/lib/csv-parse";
import { db } from "@/lib/db";
import { runAiChecksForSubmission } from "@/lib/gptzero";
import { columnMappingSchema, rowOverrideSchema, type ColumnMapping, type RowPreview } from "@/lib/import";
import { rateLimit } from "@/lib/rate-limit";
import { getPortalSettings } from "@/lib/settings";

const MAX_CSV_CHARS = 5_000_000;
const id = z.string().min(10).max(40);
const baseInput = z.object({
  formId: id,
  csv: z.string().min(1).max(MAX_CSV_CHARS),
  mapping: z.array(columnMappingSchema).max(200),
});

const normName = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z ]+/g, "").replace(/\s+/g, " ").trim();

type Parsed = { headers: string[]; rows: string[][]; mapping: ColumnMapping[] };

/** Re-parse and re-validate on the server; never trust the browser's parse. */
function parseAndCheck(csv: string, mapping: ColumnMapping[]): Parsed | { error: string } {
  let table: string[][];
  try {
    table = parseCsv(csv);
  } catch (e) {
    return { error: e instanceof CsvError ? e.message : "Couldn't read that CSV" };
  }
  const [headers, ...rows] = table;
  if (!rows.length) return { error: "The CSV has a header row but no data" };
  if (mapping.length !== headers.length) return { error: "Column mapping is out of date — re-upload the file" };
  const count = (k: ColumnMapping["kind"]) => mapping.filter((m) => m.kind === k).length;
  if (count("email") > 1) return { error: "Only one column can be the applicant email" };
  if (count("name") > 1 || count("firstName") > 1 || count("lastName") > 1) return { error: "Map each name column only once" };
  if (count("submittedAt") > 1) return { error: "Only one column can be the timestamp" };
  if (!count("email") && !count("name") && !count("firstName")) return { error: "Map an email or name column so rows can be matched to applicants" };
  const qIds = mapping.flatMap((m) => (m.kind === "question" ? [m.questionId] : []));
  if (new Set(qIds).size !== qIds.length) return { error: "Two columns are mapped to the same question" };
  return { headers, rows, mapping };
}

function rowIdentity(p: Parsed, row: string[]) {
  const col = (k: ColumnMapping["kind"]) => p.mapping.findIndex((m) => m.kind === k);
  const e = col("email");
  const n = col("name");
  const f = col("firstName");
  const l = col("lastName");
  const email = e >= 0 ? (row[e] ?? "").trim().toLowerCase() : "";
  const name = (n >= 0 ? row[n] ?? "" : [f >= 0 ? row[f] : "", l >= 0 ? row[l] : ""].join(" ")).replace(/\s+/g, " ").trim();
  return { email, name };
}

async function loadMatchingContext(formId: string) {
  const [users, existing] = await Promise.all([
    db.user.findMany({ select: { id: true, email: true, name: true, role: true, profile: true } }),
    db.submission.findMany({ where: { formId }, select: { userId: true } }),
  ]);
  const byEmail = new Map(users.map((u) => [u.email, u]));
  const byName = new Map<string, typeof users>();
  for (const u of users) {
    if (u.role !== "APPLICANT") continue;
    const names = new Set([u.name, (u.profile as Record<string, unknown>)?.full_name].filter((x): x is string => typeof x === "string" && !!x).map(normName));
    for (const n of names) byName.set(n, [...(byName.get(n) ?? []), u]);
  }
  return { byEmail, byName, existingUsers: new Set(existing.map((s) => s.userId)) };
}

function label(u: { id: string; email: string; name: string | null; profile?: unknown }) {
  const full = (u.profile as Record<string, unknown> | undefined)?.full_name;
  return { id: u.id, email: u.email, name: (typeof full === "string" && full) || u.name || u.email.split("@")[0] };
}

export async function previewImport(input: z.input<typeof baseInput>): Promise<{ error?: string; rows?: RowPreview[] }> {
  const admin = await requireRole("ADMIN");
  if (!rateLimit(`import-preview:${admin.id}`, 30, 60_000)) return { error: "Too many previews — wait a minute." };
  const p0 = baseInput.safeParse(input);
  if (!p0.success) return { error: p0.error.issues[0]?.message ?? "Invalid import" };
  const p = parseAndCheck(p0.data.csv, p0.data.mapping);
  if ("error" in p) return { error: p.error };

  const ctx = await loadMatchingContext(p0.data.formId);
  const seen = new Set<string>();
  const out: RowPreview[] = p.rows.map((row, index) => {
    const { email, name } = rowIdentity(p, row);
    const u = email ? ctx.byEmail.get(email) : undefined;
    const suggestions = (ctx.byName.get(normName(name)) ?? []).slice(0, 3).map(label);
    let status: RowPreview["status"];
    let user: RowPreview["user"] = null;
    if (u && u.role !== "APPLICANT") status = "staff";
    else if (u) {
      status = "matched";
      user = label(u);
    } else if (email && isBerkeleyEmail(email)) status = "new";
    else status = "needs_match";
    const key = user?.id ?? (status === "new" ? email : "");
    if (key && seen.has(key)) status = "duplicate";
    if (key) seen.add(key);
    return { index, email, name, status, user, existingSubmission: !!user && ctx.existingUsers.has(user.id), suggestions };
  });
  return { rows: out };
}

const commitInput = baseInput.extend({
  filename: z.string().max(200).default("import.csv"),
  overrides: z.record(z.string().regex(/^\d+$/), rowOverrideSchema).default({}),
});

function coerce(type: string, raw: string): Prisma.InputJsonValue | null {
  const v = raw.replace(/\r\n/g, "\n").trim().slice(0, 20000);
  if (!v) return null;
  if (type === "CHECKBOXES") return v.split(/\s*[;,]\s*/).filter(Boolean);
  if (type === "NUMBER" || type === "LINEAR_SCALE") {
    const n = Number(v);
    return Number.isFinite(n) ? n : v;
  }
  return v;
}

export type ImportResult = { error?: string; ok?: boolean; created?: number; updated?: number; skipped?: number; accounts?: number; skippedRows?: { row: number; reason: string }[] };

export async function commitImport(input: z.input<typeof commitInput>): Promise<ImportResult> {
  const admin = await requireRole("ADMIN");
  if (!rateLimit(`import-commit:${admin.id}`, 10, 60_000)) return { error: "Too many imports — wait a minute." };
  const p0 = commitInput.safeParse(input);
  if (!p0.success) return { error: p0.error.issues[0]?.message ?? "Invalid import" };
  const p = parseAndCheck(p0.data.csv, p0.data.mapping);
  if ("error" in p) return { error: p.error };
  const { formId, overrides } = p0.data;

  const found = await db.form.findUnique({ where: { id: formId }, include: { questions: { orderBy: { position: "asc" } } } });
  if (!found) return { error: "Form not found" };
  const form = found;
  const qById = new Map(form.questions.map((q) => [q.id, q]));
  for (const m of p.mapping) {
    if (m.kind !== "question") continue;
    const q = qById.get(m.questionId);
    if (!q) return { error: "A mapped question no longer exists — reload the page" };
    if (q.type === "FILE_UPLOAD" || q.type === "SECTION") return { error: `"${q.label}" can't receive imported values` };
  }

  // 1) Resolve every row to an applicant account (or a skip reason) before writing anything.
  const ctx = await loadMatchingContext(formId);
  type Resolved = { row: number; userId?: string; createEmail?: string; name: string; email: string };
  const resolved: Resolved[] = [];
  const skippedRows: { row: number; reason: string }[] = [];
  const claimed = new Set<string>();
  for (const [index, row] of p.rows.entries()) {
    const { email, name } = rowIdentity(p, row);
    const o = overrides[String(index)];
    const skip = (reason: string) => skippedRows.push({ row: index + 2, reason });
    let target: { userId?: string; createEmail?: string } | null = null;
    if (o?.action === "skip") {
      skip("Skipped by admin");
      continue;
    } else if (o?.action === "user") {
      const u = [...ctx.byEmail.values()].find((x) => x.id === o.userId);
      if (!u || u.role !== "APPLICANT") {
        skip("Chosen account is not an applicant");
        continue;
      }
      target = { userId: u.id };
    } else {
      const e = o?.action === "email" ? o.email : email;
      const u = e ? ctx.byEmail.get(e) : undefined;
      if (u && u.role !== "APPLICANT") {
        skip(`${e} belongs to a reviewer/admin`);
        continue;
      }
      if (u) target = { userId: u.id };
      else if (e && isBerkeleyEmail(e)) target = { createEmail: e };
      else {
        skip(email ? `${email} isn't a Berkeley email — match it to an account first` : "No email to match");
        continue;
      }
    }
    const key = target.userId ?? target.createEmail!;
    if (claimed.has(key)) {
      skip("Duplicate of an earlier row for the same applicant");
      continue;
    }
    claimed.add(key);
    resolved.push({ row: index, ...target, name, email });
  }
  if (!resolved.length) return { error: "No rows can be imported yet — resolve the highlighted rows first.", skippedRows };

  // 2) Create any new questions + the name/email questions, appended after existing ones.
  let position = (form.questions.at(-1)?.position ?? -1) + 1;
  const colQuestion: (string | null)[] = [];
  const ensure = async (match: (q: (typeof form.questions)[number]) => boolean, data: Omit<Prisma.QuestionUncheckedCreateInput, "formId" | "position">) => {
    const found = form.questions.find(match);
    if (found) return found.id;
    const q = await db.question.create({ data: { ...data, formId, position: position++ } });
    form.questions.push(q);
    return q.id;
  };
  const hasName = p.mapping.some((m) => m.kind === "name" || m.kind === "firstName" || m.kind === "lastName");
  const nameQ = hasName
    ? await ensure((q) => q.profileKey === "full_name", { type: "SHORT_TEXT", label: "Full name", isPii: true, profileKey: "full_name", config: { maxLength: 200 } })
    : null;
  for (const m of p.mapping) {
    if (m.kind === "question") colQuestion.push(m.questionId);
    else if (m.kind === "email") {
      colQuestion.push(await ensure((q) => q.label === "Email (as submitted)", { type: "SHORT_TEXT", label: "Email (as submitted)", isPii: true, helpText: "Imported from the external form." }));
    } else if (m.kind === "new") {
      const q = await db.question.create({
        data: {
          formId,
          position: position++,
          type: m.type,
          label: m.label,
          isPii: m.isPii,
          aiCheck: m.type === "LONG_TEXT" ? m.aiCheck : false,
          config: m.type === "LONG_TEXT" ? { maxLength: 20000 } : m.type === "SHORT_TEXT" ? { maxLength: 2000 } : {},
        },
      });
      form.questions.push(q);
      colQuestion.push(q.id);
    } else colQuestion.push(null);
  }
  const typeOf = new Map(form.questions.map((q) => [q.id, q.type as string]));
  const tsCol = p.mapping.findIndex((m) => m.kind === "submittedAt");

  // 3) Write submissions.
  const batch = await db.importBatch.create({
    data: { formId, filename: p0.data.filename, rowCount: p.rows.length, mapping: p.mapping as Prisma.InputJsonValue, createdById: admin.id },
  });
  let created = 0;
  let updated = 0;
  let accounts = 0;
  const submissionIds: string[] = [];
  for (const r of resolved) {
    const row = p.rows[r.row];
    let userId = r.userId;
    if (!userId) {
      const u = await db.user.upsert({
        where: { email: r.createEmail! },
        create: { email: r.createEmail!, name: r.name || null, role: "APPLICANT", anonCode: anonCode(), profile: r.name ? { full_name: r.name } : {} },
        update: {},
      });
      if (u.role !== "APPLICANT") continue;
      userId = u.id;
      accounts++;
    } else if (r.name) {
      const u = await db.user.findUnique({ where: { id: userId }, select: { name: true, profile: true } });
      const prof = (u?.profile ?? {}) as Record<string, unknown>;
      if (u && (!u.name || !prof.full_name)) {
        await db.user.update({ where: { id: userId }, data: { name: u.name ?? r.name, profile: { ...prof, full_name: prof.full_name ?? r.name } as Prisma.InputJsonValue } });
      }
    }

    const ts = tsCol >= 0 ? Date.parse(row[tsCol] ?? "") : NaN;
    const submittedAt = Number.isFinite(ts) ? new Date(ts) : new Date();
    const existing = await db.submission.findUnique({ where: { formId_userId: { formId, userId } } });
    const sub = await db.submission.upsert({
      where: { formId_userId: { formId, userId } },
      create: { formId, userId, status: "SUBMITTED", submittedAt, importBatchId: batch.id },
      update: { status: "SUBMITTED", submittedAt: existing?.submittedAt ?? submittedAt, importBatchId: batch.id },
    });
    if (existing) updated++;
    else created++;
    submissionIds.push(sub.id);

    const answers: { questionId: string; value: Prisma.InputJsonValue }[] = [];
    if (nameQ && r.name) answers.push({ questionId: nameQ, value: r.name });
    for (const [col, qid] of colQuestion.entries()) {
      if (!qid || qid === nameQ) continue;
      const v = coerce(typeOf.get(qid) ?? "SHORT_TEXT", row[col] ?? "");
      if (v !== null) answers.push({ questionId: qid, value: v });
    }
    for (const a of answers) {
      await db.answer.upsert({
        where: { submissionId_questionId: { submissionId: sub.id, questionId: a.questionId } },
        create: { submissionId: sub.id, ...a },
        update: { value: a.value },
      });
    }
  }

  await db.importBatch.update({ where: { id: batch.id }, data: { created, updated, skipped: skippedRows.length, accounts } });
  await audit(admin.id, "import.commit", { type: "form", id: formId }, { batch: batch.id, created, updated, skipped: skippedRows.length, accounts });

  if (form.questions.some((q) => q.aiCheck)) {
    const { aiAutoCheck } = await getPortalSettings();
    if (aiAutoCheck) {
      after(async () => {
        for (const sid of submissionIds) {
          try {
            await runAiChecksForSubmission(sid);
          } catch (err) {
            console.error("AI check failed", sid, err);
          }
        }
      });
    }
  }

  revalidatePath(`/admin/forms/${formId}`, "layout");
  revalidatePath("/admin/applicants");
  return { ok: true, created, updated, skipped: skippedRows.length, accounts, skippedRows };
}

/** Deletes the submissions created/updated by a batch (and their reviews). Accounts are kept. */
export async function deleteImportBatch(batchId: string): Promise<{ ok?: boolean; error?: string; message?: string }> {
  const admin = await requireRole("ADMIN");
  if (!id.safeParse(batchId).success) return { error: "Invalid request" };
  const batch = await db.importBatch.findUnique({ where: { id: batchId } });
  if (!batch) return { error: "Import not found" };
  const res = await db.submission.deleteMany({ where: { importBatchId: batchId } });
  await db.importBatch.delete({ where: { id: batchId } });
  await audit(admin.id, "import.delete", { type: "form", id: batch.formId }, { batch: batchId, submissions: res.count });
  revalidatePath(`/admin/forms/${batch.formId}`, "layout");
  return { ok: true, message: `Removed ${res.count} imported submission(s)` };
}
