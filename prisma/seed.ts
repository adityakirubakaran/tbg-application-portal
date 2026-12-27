/**
 * Demo data for local development. Refuses to run in production and skips if forms already exist.
 *   npm run db:seed        (or `npm run db:reset` to wipe + reseed)
 */
import "dotenv/config";
import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type Decision } from "../src/generated/prisma/client";

if (process.env.NODE_ENV === "production" && process.env.SEED_FORCE !== "1") {
  console.error("Refusing to seed demo data in production.");
  process.exit(1);
}

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const anon = () => "A-" + Array.from(randomBytes(6), (b) => ALPHA[b % ALPHA.length]).join("");
const days = (n: number) => new Date(Date.now() + n * 86_400_000);

const people = [
  ["Maya Chen", "Sophomore", "Economics", "maya.chen"],
  ["Jordan Alvarez", "Freshman", "Political Science", "jordan.alvarez"],
  ["Priya Natarajan", "Sophomore", "Business Administration", "priya.n"],
  ["Ethan Brooks", "Junior", "Data Science", "ethan.brooks"],
  ["Sofia Rossi", "Freshman", "Public Health", "sofia.rossi"],
  ["Daniel Kim", "Sophomore", "Computer Science", "dkim"],
  ["Amara Okafor", "Junior", "Sociology", "amara.okafor"],
  ["Lucas Martin", "Freshman", "Undeclared", "lucas.martin"],
  ["Hana Suzuki", "Sophomore", "Environmental Economics", "hana.suzuki"],
  ["Noah Patel", "Freshman", "Cognitive Science", "noah.patel"],
  ["Isabella Garcia", "Sophomore", "Legal Studies", "isabella.g"],
  ["Ryan O'Connor", "Junior", "Industrial Engineering", "ryan.oconnor"],
] as const;

const essays = [
  "Growing up, I volunteered at my local food bank every weekend and watched the director juggle donor spreadsheets, volunteer schedules and grant reports by herself. When I learned TBG helps organizations like hers build sustainable systems, I knew I wanted to be part of it. I want to learn how to structure messy problems and turn that into real impact for the communities I care about.",
  "I'm drawn to TBG because it sits at the intersection of two things I love: analytical problem solving and service. In my economics classes we model incentives in the abstract, but I want to apply those tools to help a nonprofit decide which programs to scale. I also want to learn from upperclassmen who have done this work across dozens of clients.",
  "Last summer I interned at a youth literacy nonprofit and helped redesign their volunteer onboarding, which cut drop-off by a third. That project showed me how much leverage a small team with fresh eyes can have. TBG would let me keep doing that kind of work every semester, with a team that pushes me to be more rigorous.",
  "Consulting for the social sector is a career path I want to explore seriously. TBG is the only organization at Berkeley that focuses exclusively on nonprofits, and I value that clarity of mission. I bring strong research and writing skills from debate, and I'm excited to grow in client communication and project management.",
  "I believe that the organizations doing the most important work are often the ones with the fewest resources to step back and plan. My family's church runs a tutoring program that has struggled to measure its outcomes, and I want to learn the frameworks that could help groups like it. TBG's mentorship culture and focus on community stood out to me at Calapalooza.",
  "In today's rapidly evolving landscape, it is essential to leverage innovative solutions to drive meaningful impact. The Berkeley Group represents a unique opportunity to synergize analytical rigor with a passion for social good. I am confident that my diverse skill set and unwavering commitment to excellence will enable me to contribute effectively to transformative projects that empower communities.",
];

function demoPdf(title: string): Buffer {
  const text = `BT /F1 18 Tf 72 720 Td (${title.replace(/[()\\]/g, "")}) Tj ET`;
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

async function main() {
  if ((await db.form.count()) > 0) {
    console.log("Forms already exist — skipping seed. Run `npm run db:reset` to start fresh.");
    return;
  }
  const uploadDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR ?? "./storage/uploads");
  await mkdir(uploadDir, { recursive: true, mode: 0o700 });

  await db.setting.upsert({ where: { key: "semester" }, create: { key: "semester", value: "Spring 2027" }, update: {} });

  const admin = await db.user.create({ data: { email: "admin@berkeley.edu", name: "Alex Admin", role: "ADMIN", anonCode: anon() } });
  const reviewers = await Promise.all(
    [
      ["reviewer1@berkeley.edu", "Riley Reviewer"],
      ["reviewer2@berkeley.edu", "Sam Scorer"],
      ["reviewer3@berkeley.edu", "Taylor Tran"],
    ].map(([email, name]) => db.user.create({ data: { email, name, role: "REVIEWER", anonCode: anon() } })),
  );

  const interest = await db.form.create({
    data: {
      slug: "spring-2027-interest",
      title: "Spring 2027 Interest Form",
      description: "Interested in The Berkeley Group? Drop your info and we'll keep you posted on info sessions, coffee chats, and when applications open.",
      kind: "INTEREST",
      status: "OPEN",
      cycle: "Spring 2027",
      createdById: admin.id,
      confirmationMessage: "Thanks for your interest in TBG! We'll email you about upcoming recruiting events.",
      questions: {
        create: [
          { position: 0, type: "SHORT_TEXT", label: "Full name", required: true, isPii: true, profileKey: "full_name", config: { maxLength: 120 } },
          { position: 1, type: "DROPDOWN", label: "Class standing", required: true, profileKey: "class_year", options: ["Freshman", "Sophomore", "Junior", "Senior", "Graduate"] },
          { position: 2, type: "SHORT_TEXT", label: "Intended or declared major(s)", required: true, profileKey: "major", config: { maxLength: 200 } },
          { position: 3, type: "CHECKBOXES", label: "How did you hear about TBG?", options: ["Calapalooza", "Instagram", "A friend", "Class announcement", "Other"] },
          { position: 4, type: "LINEAR_SCALE", label: "How familiar are you with consulting?", config: { scaleMin: 1, scaleMax: 5, minLabel: "Not at all", maxLabel: "Very" } },
        ],
      },
    },
    include: { questions: { orderBy: { position: "asc" } } },
  });

  const application = await db.form.create({
    data: {
      slug: "spring-2027-application",
      title: "Spring 2027 Application",
      description: "Thanks for applying to The Berkeley Group! There's no “ideal candidate” — we're looking for people with a relentless passion for giving back. Plan on about 30 minutes. Your answers save automatically.",
      kind: "APPLICATION",
      status: "OPEN",
      cycle: "Spring 2027",
      closesAt: days(21),
      createdById: admin.id,
      confirmationMessage: "Thanks for applying to The Berkeley Group! We'll reach out by email about next steps.",
      questions: {
        create: [
          { position: 0, type: "SECTION", label: "About you", helpText: "The basics. We already have your Berkeley email from sign-in." },
          { position: 1, type: "SHORT_TEXT", label: "Full name", required: true, isPii: true, profileKey: "full_name", config: { maxLength: 120 } },
          { position: 2, type: "PHONE", label: "Phone number", isPii: true, profileKey: "phone" },
          { position: 3, type: "DROPDOWN", label: "Class standing", required: true, profileKey: "class_year", options: ["Freshman", "Sophomore", "Junior", "Senior", "Graduate"] },
          { position: 4, type: "SHORT_TEXT", label: "Major(s)", required: true, profileKey: "major", config: { maxLength: 200 } },
          { position: 5, type: "SECTION", label: "Short answers", helpText: "Please keep each response under 250 words." },
          { position: 6, type: "LONG_TEXT", label: "Why do you want to join The Berkeley Group?", required: true, aiCheck: true, config: { maxLength: 2500, maxWords: 250 } },
          { position: 7, type: "LONG_TEXT", label: "Tell us about a time you tackled a problem with no obvious answer.", required: true, aiCheck: true, config: { maxLength: 2500, maxWords: 250 } },
          { position: 8, type: "MULTIPLE_CHOICE", label: "Which project area excites you most?", required: true, options: ["Strategy & growth", "Marketing & outreach", "Operations", "Impact measurement", "Fundraising"] },
          { position: 9, type: "SECTION", label: "Documents" },
          { position: 10, type: "FILE_UPLOAD", label: "Resume", helpText: "PDF, 5 MB max. Hidden from reviewers for blind review.", required: true, isPii: true, config: { maxFiles: 1, maxSizeMB: 5, accept: ["pdf"] } },
          { position: 11, type: "URL", label: "LinkedIn (optional)", isPii: true, profileKey: "linkedin" },
        ],
      },
      rubric: {
        create: [
          { position: 0, label: "Passion for social impact", description: "Genuine, specific motivation to serve the social sector.", maxScore: 5, weight: 1.5, levels: ["Generic or absent", "Some interest, few specifics", "Clear motivation", "Specific and personal", "Exceptional, compelling story"] },
          { position: 1, label: "Problem solving", description: "Structured, creative approach to ambiguous problems.", maxScore: 5, weight: 1, levels: [] },
          { position: 2, label: "Communication", description: "Clear, concise, well-organized writing.", maxScore: 5, weight: 1, levels: [] },
          { position: 3, label: "Team & culture add", description: "Would they make the TBG community better?", maxScore: 5, weight: 1, levels: [] },
        ],
      },
    },
    include: { questions: { orderBy: { position: "asc" } }, rubric: { orderBy: { position: "asc" } } },
  });

  const iq = interest.questions;
  const aq = application.questions;
  const decisions: Decision[] = ["PENDING", "PENDING", "INTERVIEW", "PENDING", "INTERVIEW", "PENDING", "ACCEPTED", "PENDING", "WAITLISTED", "PENDING"];

  for (const [i, [name, year, major, handle]] of people.entries()) {
    const user = await db.user.create({
      data: {
        email: `${handle}@berkeley.edu`,
        name,
        anonCode: anon(),
        profile: { full_name: name, class_year: year, major, ...(i % 3 === 0 ? { phone: `(510) 555-01${10 + i}` } : {}) },
        lastLoginAt: days(-i),
        createdAt: days(-30 + i),
      },
    });

    await db.submission.create({
      data: {
        formId: interest.id,
        userId: user.id,
        status: "SUBMITTED",
        submittedAt: days(-28 + i),
        answers: {
          create: [
            { questionId: iq[0].id, value: name },
            { questionId: iq[1].id, value: year },
            { questionId: iq[2].id, value: major },
            { questionId: iq[3].id, value: i % 2 ? ["Calapalooza"] : ["Instagram", "A friend"] },
            { questionId: iq[4].id, value: (i % 5) + 1 },
          ],
        },
      },
    });

    if (i >= 10) continue; // the last two only filled out the interest form
    const isDraft = i === 9;
    const sub = await db.submission.create({
      data: {
        formId: application.id,
        userId: user.id,
        status: isDraft ? "DRAFT" : "SUBMITTED",
        submittedAt: isDraft ? null : days(-10 + i),
        decision: isDraft ? "PENDING" : decisions[i],
        answers: {
          create: [
            { questionId: aq[1].id, value: name },
            { questionId: aq[3].id, value: year },
            { questionId: aq[4].id, value: major },
            { questionId: aq[6].id, value: essays[i % essays.length] },
            ...(isDraft ? [] : [
              { questionId: aq[7].id, value: essays[(i + 2) % essays.length] },
              { questionId: aq[8].id, value: aq[8].options && Array.isArray(aq[8].options) ? (aq[8].options as string[])[i % 5] : "Operations" },
            ]),
          ],
        },
      },
    });

    if (!isDraft) {
      // Simulated GPTZero results so the AI badges / auto-zero rule can be demoed without an API key.
      for (const [qi, text] of [[6, essays[i % essays.length]], [7, essays[(i + 2) % essays.length]]] as const) {
        const generic = text === essays[5];
        const p = generic ? 0.97 : Math.round((0.02 + ((i * 7 + qi) % 13) / 100) * 100) / 100;
        await db.aiCheck.create({
          data: {
            submissionId: sub.id,
            questionId: aq[qi].id,
            status: "ok",
            aiProbability: p,
            predictedClass: generic ? "ai" : "human",
            raw: { simulated: true },
            textHash: createHash("sha256").update(text).digest("hex"),
          },
        });
      }

      const pdf = demoPdf(`${name} — Resume (demo)`);
      const storageKey = randomBytes(24).toString("base64url");
      await writeFile(path.join(uploadDir, storageKey), pdf, { mode: 0o600 });
      const up = await db.upload.create({
        data: {
          userId: user.id,
          formId: application.id,
          questionId: aq[10].id,
          submissionId: sub.id,
          originalName: `${name.replace(/[^A-Za-z]+/g, "_")}_Resume.pdf`,
          mimeType: "application/pdf",
          size: pdf.length,
          sha256: createHash("sha256").update(pdf).digest("hex"),
          storageKey,
        },
      });
      await db.answer.create({ data: { submissionId: sub.id, questionId: aq[10].id, value: { files: [up.id] } } });

      // Assign the first 7 to two reviewers each; leave the rest unassigned for the admin to try auto-assign.
      if (i < 7) {
        for (const [k, rv] of [reviewers[i % 3], reviewers[(i + 1) % 3]].entries()) {
          const a = await db.assignment.create({ data: { submissionId: sub.id, reviewerId: rv.id, assignedById: admin.id } });
          if (i < 5 && !(i === 4 && k === 1)) {
            const base = [4, 3, 5, 2, 4, 3, 5][i];
            const scores: Record<string, number> = {};
            application.rubric.forEach((c, j) => (scores[c.id] = Math.max(1, Math.min(5, base + ((j + k) % 3) - 1))));
            const wSum = application.rubric.reduce((s, c) => s + c.weight, 0);
            const total = Math.round((application.rubric.reduce((s, c) => s + (scores[c.id] / c.maxScore) * c.weight, 0) / wSum) * 1000) / 10;
            await db.review.create({
              data: {
                assignmentId: a.id,
                scores,
                totalScore: total,
                status: "SUBMITTED",
                submittedAt: days(-2),
                notes: k === 0 ? "Specific, personal motivation. Would love to hear more about their leadership in an interview." : "",
              },
            });
          }
        }
      }
    }
  }

  // A fresh applicant who only did the interest form, to try the "tied" application flow end to end.
  const oski = await db.user.create({
    data: { email: "oski@berkeley.edu", name: "Oski Bear", anonCode: anon(), profile: { full_name: "Oski Bear", class_year: "Freshman", major: "Undeclared" } },
  });
  await db.submission.create({
    data: {
      formId: interest.id,
      userId: oski.id,
      status: "SUBMITTED",
      submittedAt: days(-3),
      answers: { create: [{ questionId: iq[0].id, value: "Oski Bear" }, { questionId: iq[1].id, value: "Freshman" }, { questionId: iq[2].id, value: "Undeclared" }] },
    },
  });

  console.log("Seeded demo data:");
  console.log("  admin@berkeley.edu (admin) · reviewer1-3@berkeley.edu (reviewers) · oski@berkeley.edu (applicant)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
