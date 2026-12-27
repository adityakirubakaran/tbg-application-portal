/** The only email domain allowed to sign in. Intentionally not configurable. */
export const ALLOWED_EMAIL_DOMAIN = "berkeley.edu";

export function isBerkeleyEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  // Exactly one "@", non-empty local part, and the domain must be exactly berkeley.edu.
  const at = e.indexOf("@");
  if (at <= 0 || at !== e.lastIndexOf("@")) return false;
  return e.slice(at + 1) === ALLOWED_EMAIL_DOMAIN && /^[a-z0-9._%+-]+$/.test(e.slice(0, at));
}

export const SESSION_COOKIE = "tbg_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export const DECISIONS = ["PENDING", "INTERVIEW", "ACCEPTED", "WAITLISTED", "REJECTED"] as const;
export const DECISION_LABELS: Record<(typeof DECISIONS)[number], string> = {
  PENDING: "Pending",
  INTERVIEW: "Interview",
  ACCEPTED: "Accepted",
  WAITLISTED: "Waitlisted",
  REJECTED: "Rejected",
};

export const FORM_KIND_LABELS = { INTEREST: "Interest form", APPLICATION: "Application", EXTERNAL: "External (imported)", OTHER: "Other" } as const;
export const FORM_STATUS_LABELS = { DRAFT: "Draft", OPEN: "Open", CLOSED: "Closed" } as const;
export const ROLE_LABELS = { APPLICANT: "Applicant", REVIEWER: "Reviewer", ADMIN: "Admin" } as const;

/** Shared profile fields. Answers to questions tagged with one of these keys pre-fill on every other form. */
export const PROFILE_KEYS = {
  full_name: { label: "Full name", pii: true },
  preferred_name: { label: "Preferred name", pii: true },
  pronouns: { label: "Pronouns", pii: true },
  phone: { label: "Phone number", pii: true },
  linkedin: { label: "LinkedIn URL", pii: true },
  major: { label: "Major(s)", pii: false },
  minor: { label: "Minor(s)", pii: false },
  class_year: { label: "Class standing", pii: false },
  graduation_term: { label: "Expected graduation", pii: false },
} as const;
export type ProfileKey = keyof typeof PROFILE_KEYS;
export const PROFILE_KEY_LIST = Object.keys(PROFILE_KEYS) as ProfileKey[];
