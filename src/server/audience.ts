import "server-only";
import { z } from "zod";
import { DECISIONS } from "@/lib/constants";
import { db } from "@/lib/db";

export const audienceSchema = z.object({
  match: z.enum(["ALL", "ANY"]).default("ALL"),
  conditions: z
    .array(
      z.object({
        /** A form id, or "ANY" = any form (e.g. main application OR the URM application). */
        formId: z.union([z.literal("ANY"), z.string().min(10).max(40)]),
        state: z.enum(["SUBMITTED", "DRAFT", "STARTED", "NOT_STARTED"]),
        decisions: z.array(z.enum(DECISIONS)).max(5).default([]),
        /** Has ANY of these stage tags on that form's submission. */
        tags: z.array(z.string().min(10).max(40)).max(20).default([]),
        /** Rejected at one of these stages ("none" = application review, otherwise a tag id). Implies decision = REJECTED. */
        rejectedStages: z.array(z.union([z.literal("none"), z.string().min(10).max(40)])).max(20).default([]),
      }),
    )
    .max(10)
    .default([]),
});
export type AudienceFilter = z.infer<typeof audienceSchema>;

export function decodeFilter(raw: string | null | undefined): AudienceFilter | null {
  if (!raw || raw.length > 4000) return null;
  try {
    const json = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    const p = audienceSchema.safeParse(json);
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

/** Applicants matching every (or any) condition. Callers must have verified the ADMIN role. */
export async function resolveAudience(filter: AudienceFilter) {
  const users = await db.user.findMany({
    where: { role: "APPLICANT", disabled: false },
    orderBy: { email: "asc" },
    select: {
      id: true,
      email: true,
      name: true,
      profile: true,
      submissions: { select: { formId: true, status: true, decision: true, rejectedStageId: true, submittedAt: true, tags: { select: { tagId: true } } } },
    },
  });

  type Sub = (typeof users)[number]["submissions"][number];
  type Cond = AudienceFilter["conditions"][number];
  const subOk = (s: Sub, c: Cond) => {
    const tagOk = c.tags.length === 0 || s.tags.some((t) => c.tags.includes(t.tagId));
    switch (c.state) {
      case "NOT_STARTED":
        return false;
      case "STARTED":
        return tagOk;
      case "DRAFT":
        return s.status === "DRAFT" && tagOk;
      case "SUBMITTED": {
        if (s.status !== "SUBMITTED" || !tagOk) return false;
        if (c.rejectedStages.length) {
          return s.decision === "REJECTED" && c.rejectedStages.includes(s.rejectedStageId ?? "none");
        }
        return c.decisions.length === 0 || c.decisions.includes(s.decision);
      }
    }
  };
  const test = (u: (typeof users)[number], c: Cond) => {
    const subs = c.formId === "ANY" ? u.submissions : u.submissions.filter((x) => x.formId === c.formId);
    if (c.state === "NOT_STARTED") return subs.length === 0;
    return subs.some((s) => subOk(s, c));
  };

  const matched = filter.conditions.length
    ? users.filter((u) => (filter.match === "ALL" ? filter.conditions.every((c) => test(u, c)) : filter.conditions.some((c) => test(u, c))))
    : users;

  return matched.map((u) => {
    const profile = (u.profile ?? {}) as Record<string, unknown>;
    return {
      id: u.id,
      email: u.email,
      name: (typeof profile.full_name === "string" && profile.full_name) || u.name || "",
      submissions: u.submissions,
    };
  });
}
