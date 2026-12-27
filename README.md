# TBG Application Portal

Recruiting portal for **The Berkeley Group**: interest forms, applications, blind rubric review, AI-writing checks, ranking with penalties, stage tags, and email exports. Everything an applicant submits is tied to a single account keyed by their **@berkeley.edu** Google login.

Built with Next.js 16 (App Router, Server Actions), Prisma 7 + PostgreSQL, Tailwind CSS 4, and Zod.

## Roles

| Role | Can do |
| --- | --- |
| **Applicant** (default) | Sign in with Berkeley Google, fill out open forms (drafts autosave), upload files, see their own submissions. |
| **Reviewer** | See only applications assigned to them, **anonymized** (anon code instead of name/email; PII questions and filenames removed on the server). Score against the rubric, add notes. |
| **Admin** | Everything: build forms, share links/QR codes, define rubrics, assign reviewers, see all scores unblinded, rank with penalties, tag stages, export CSVs, manage the team, set the GPTZero key, read the audit log. |

Every new account is an **Applicant**. Only admins change roles: reviewers and admins are added by email in **Admin → Team & roles**, and get access the first time they sign in with that Berkeley Google account. `ADMIN_EMAILS` only bootstraps — it makes those people admin on their *first* sign-in (or if no active admin exists at all), and never overrides a later change made by an admin.

## Key flows

- **Forms**: Google Forms–style builder (short/long text, number, URL, phone, multiple choice, checkboxes, dropdown, date, linear scale, file upload, section headers). Per question: required, *hide from reviewers (PII)*, *AI-writing check*, and *profile field* (pre-fills the same answer on other forms, e.g. name/major/year).
- **Interest form → application**: both are tied to the same user. Admins see every submission for a person on their profile, and the Responses table shows each applicant's other forms.
- **Share & QR**: every form has a `/f/<slug>` link and downloadable QR (PNG/SVG). Scanning → Berkeley Google sign-in → account auto-created → fill the form.
- **Review**: assign reviewers manually or auto-balance N reviewers per application. Reviewers get a split screen: application on the left, clickable rubric + notes on the right.
- **Ranking** (form → Ranking tab): ranked by **final score** = weighted reviewer average − deductions, or **0 if zeroed out**. Reviewer scores are never modified.
  - *Penalize* any applicant (or a selection): zero out or deduct points, with a required reason. Removable, audit-logged.
  - *GPTZero auto-zero rule*: zero out anyone whose highest AI likelihood ≥ X%. Per-applicant *exempt* for false positives.
  - *Cutoff: top N* draws a line and selects everyone above it; then *Add tag* (e.g. Indv. Interview, Group Interview, Meet & Greet; create your own under *Tags*).
- **External applications (CSV import)**: for applications run elsewhere (e.g. the URM application with partner clubs), create a form of type *External (imported)* with a *ranking flag* such as `URM`. On its **Import CSV** tab, upload the sheet and map each column to an existing question, a new question (created from the header), or the applicant's email / name / timestamp. Rows are matched to **@berkeley.edu accounts**: existing applicants are linked automatically, new Berkeley emails get an account (claimed on first Google sign-in), and personal emails are flagged so you can pick a name-matched suggestion, type their Berkeley email, or skip. Re-importing updates answers; each import can be undone. External forms have their own rubric and reviewers, can't be filled out in the portal, and don't show on applicants' dashboards. Try it with `docs/sample-external-import.csv`.
- **Overall ranking** (sidebar): every candidate in a recruiting cycle across all scored forms, with flags (e.g. `URM`). Each form keeps its own rubric; per-form final scores are combined (best / average / sum when someone is in several forms). A zero on any form zeroes the candidate. Bulk tag / decide / reject applies to all of a candidate's submissions.
- **Reject at stage**: rejecting records the stage the applicant was at — by default their latest stage tag, or pick it explicitly ("Reject at stage" in bulk, or on the applicant page). Badges read e.g. *Rejected · Indv. Interview*.
- **Email export**: build an audience from conditions (submitted / started / not started a specific form or *any form*, decision, **stage tags**, **rejected at stage**), copy emails for BCC or download CSV. Presets include "Interested, hasn't applied", one per tag, and "Rejected at …" per stage for stage-specific rejection emails.
- **AI detection**: paste the semester's GPTZero key in **Settings**. It's encrypted at rest and never sent to the browser. Flagged long answers are checked on submit (or on demand).

## Local setup

```bash
npm install
cp .env.example .env          # then fill in DATABASE_URL, APP_SECRET, etc.
createdb tbg_portal
npm run db:migrate            # applies migrations
npm run db:seed               # optional demo data
npm run dev
```

With `DEV_LOGIN_ENABLED="true"` (ignored when `NODE_ENV=production`) the login page shows one-click demo logins:
`admin@berkeley.edu`, `reviewer1@berkeley.edu`, `oski@berkeley.edu`. Demo AI-detection scores in seeded data are simulated.

> After changing `prisma/schema.prisma`, run `npm run db:migrate` and **restart `npm run dev`**: the dev server caches the Prisma client across hot reloads.

### Fonts

The UI uses **Proxima Nova**. It's a licensed font, so it isn't bundled. Either:
- set `NEXT_PUBLIC_ADOBE_FONTS_KIT_ID` to an Adobe Fonts kit that includes Proxima Nova, or
- have it installed locally (it's picked up as `"Proxima Nova"`).

Otherwise it falls back to Montserrat (self-hosted at build time).

### Google sign-in

1. Google Cloud Console → APIs & Services → Credentials → **OAuth client ID** (Web application).
2. Authorized redirect URI: `${APP_URL}/api/auth/google/callback`.
3. Set `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.

Only accounts whose ID token has `hd = berkeley.edu`, `email_verified = true` and an `@berkeley.edu` address can sign in. The allowed domain is a constant in code, not an env var.

## Security

- **AuthN**: Google OIDC with state + PKCE; hosted-domain and email checks enforced server-side. Sessions are random 256-bit tokens; only a SHA-256 hash is stored. Cookie is `HttpOnly`, `SameSite=Lax`, `Secure` + `__Host-` prefix over HTTPS. Sessions expire after 7 days, and role changes or disabling an account revoke that user's sessions.
- **AuthZ**: every page, Server Action and Route Handler re-checks the role (`requireRole`). Object-level checks prevent IDOR: reviewers can only load their own assignments, applicants only their own submissions and files. Unauthorized admin routes return 404.
- **Blind review**: PII questions, names, emails and original filenames are stripped on the server before anything is sent to a reviewer's browser.
- **CSRF**: Server Actions verify `Origin`; the proxy additionally rejects any cross-origin or Origin-less non-GET request; upload route checks `Origin` too.
- **XSS / headers**: React escaping, no `dangerouslySetInnerHTML`, nonce-based CSP with `strict-dynamic`, `frame-ancestors 'none'`, HSTS, `nosniff`, strict Referrer-Policy, Permissions-Policy; API responses get a sandboxed CSP.
- **Input validation**: Zod on every action. Answers are validated against the question definition server-side (types, options, lengths, ranges).
- **Uploads**: size limits, file type detected by **magic bytes** (never the browser's MIME type), random storage keys outside the web root, downloads only via an authorized route with `nosniff`.
- **Secrets**: the GPTZero key is AES-256-GCM encrypted with a key derived from `APP_SECRET`.
- **Other**: CSV formula-injection escaping, open-redirect-safe `next` param, rate limiting on login/uploads/saves, audit log of sensitive actions, SQL via Prisma (parameterized).

### Before going to production

- Use a managed Postgres and set `APP_URL` to the HTTPS origin.
- Move file storage from local disk (`src/lib/storage.ts`) to S3/R2 if you deploy serverless or to multiple instances.
- The rate limiter is in-memory (per instance); swap in Redis/Upstash if you scale out.
- Keep `DEV_LOGIN_ENABLED` unset/false (it's ignored in production builds anyway).
