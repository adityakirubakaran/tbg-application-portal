import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1),
  APP_URL: z.string().url(),
  APP_SECRET: z.string().min(32, "APP_SECRET must be at least 32 characters"),
  GOOGLE_CLIENT_ID: z.string().default(""),
  GOOGLE_CLIENT_SECRET: z.string().default(""),
  ADMIN_EMAILS: z.string().default(""),
  DEV_LOGIN_ENABLED: z.string().default("false"),
  UPLOAD_DIR: z.string().default("./storage/uploads"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Fail fast at boot with a readable message, without echoing secret values.
  const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
  throw new Error(`Invalid environment configuration — ${issues}`);
}

const e = parsed.data;

export const env = {
  ...e,
  isProd: e.NODE_ENV === "production",
  googleEnabled: Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET),
  /** Dev login can never be active in a production build, whatever the flag says. */
  devLoginEnabled: e.NODE_ENV !== "production" && e.DEV_LOGIN_ENABLED === "true",
  adminEmails: new Set(
    e.ADMIN_EMAILS.split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  ),
};
