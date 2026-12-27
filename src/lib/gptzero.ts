import "server-only";
import { db } from "./db";
import { sha256Hex } from "./crypto";
import { toQuestionDef } from "./forms/questions";
import { getGptZeroKey, getPortalSettings } from "./settings";

const ENDPOINT = "https://api.gptzero.me/v2/predict/text";

export type DetectionResult =
  | { ok: true; aiProbability: number | null; predictedClass: string | null; raw: unknown }
  | { ok: false; error: string };

/** Call GPTZero for a single document. The API key never leaves the server. */
export async function detectText(apiKey: string, text: string): Promise<DetectionResult> {
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "x-api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ document: text.slice(0, 50_000), multilingual: false }),
      signal: AbortSignal.timeout(25_000),
      cache: "no-store",
    });
    if (res.status === 401 || res.status === 403) return { ok: false, error: "GPTZero rejected the API key" };
    if (res.status === 429) return { ok: false, error: "GPTZero rate limit reached — try again later" };
    if (!res.ok) return { ok: false, error: `GPTZero returned HTTP ${res.status}` };
    const data = (await res.json()) as {
      documents?: Array<{
        class_probabilities?: { ai?: number; human?: number; mixed?: number };
        completely_generated_prob?: number;
        predicted_class?: string;
      }>;
    };
    const doc = data.documents?.[0];
    if (!doc) return { ok: false, error: "Unexpected GPTZero response" };
    const ai =
      typeof doc.class_probabilities?.ai === "number"
        ? doc.class_probabilities.ai
        : typeof doc.completely_generated_prob === "number"
          ? doc.completely_generated_prob
          : null;
    // Keep a trimmed copy of the response (drop per-sentence detail to save space).
    const { class_probabilities, completely_generated_prob, predicted_class } = doc;
    return {
      ok: true,
      aiProbability: ai,
      predictedClass: typeof doc.predicted_class === "string" ? doc.predicted_class : null,
      raw: { class_probabilities, completely_generated_prob, predicted_class },
    };
  } catch (err) {
    const msg = err instanceof Error && err.name === "TimeoutError" ? "GPTZero timed out" : "Could not reach GPTZero";
    return { ok: false, error: msg };
  }
}

/**
 * Run detection on every AI-flagged text answer in a submission. Skips answers whose text
 * hasn't changed since the last successful check. Safe to call repeatedly.
 */
export async function runAiChecksForSubmission(submissionId: string, opts: { force?: boolean } = {}) {
  const apiKey = await getGptZeroKey();
  if (!apiKey) return { ran: 0, skipped: 0, errors: 0, reason: "no-key" as const };
  const { aiMinChars } = await getPortalSettings();

  const submission = await db.submission.findUnique({
    where: { id: submissionId },
    include: { answers: { include: { question: true } }, aiChecks: true },
  });
  if (!submission || submission.status !== "SUBMITTED") return { ran: 0, skipped: 0, errors: 0, reason: "not-submitted" as const };

  let ran = 0;
  let skipped = 0;
  let errors = 0;
  for (const a of submission.answers) {
    const q = toQuestionDef(a.question);
    if (!q.aiCheck || (q.type !== "LONG_TEXT" && q.type !== "SHORT_TEXT")) continue;
    const text = typeof a.value === "string" ? a.value : "";
    const textHash = sha256Hex(text);
    const prior = submission.aiChecks.find((c) => c.questionId === q.id);
    if (!opts.force && prior && prior.textHash === textHash && prior.status === "ok") {
      skipped++;
      continue;
    }
    if (text.trim().length < aiMinChars) {
      await db.aiCheck.upsert({
        where: { submissionId_questionId: { submissionId, questionId: q.id } },
        create: { submissionId, questionId: q.id, status: "skipped", error: `Under ${aiMinChars} characters`, textHash },
        update: { status: "skipped", error: `Under ${aiMinChars} characters`, textHash, aiProbability: null, predictedClass: null },
      });
      skipped++;
      continue;
    }
    const r = await detectText(apiKey, text);
    const data = r.ok
      ? { status: "ok", aiProbability: r.aiProbability, predictedClass: r.predictedClass, raw: r.raw as object, error: null, textHash }
      : { status: "error", error: r.error, textHash, aiProbability: null, predictedClass: null };
    await db.aiCheck.upsert({
      where: { submissionId_questionId: { submissionId, questionId: q.id } },
      create: { submissionId, questionId: q.id, ...data },
      update: data,
    });
    if (r.ok) ran++;
    else errors++;
  }
  return { ran, skipped, errors, reason: "done" as const };
}
