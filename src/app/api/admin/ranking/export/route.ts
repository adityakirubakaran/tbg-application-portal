import { getCurrentUser } from "@/lib/auth/dal";
import { audit } from "@/lib/audit";
import { csvResponse, toCsv } from "@/lib/csv";
import { getOverallRanking, type Combine } from "@/server/queries";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "ADMIN") return new Response("Not found", { status: 404 });
  const sp = new URL(request.url).searchParams;
  const combine: Combine = sp.get("combine") === "avg" || sp.get("combine") === "sum" ? (sp.get("combine") as Combine) : "max";
  const exclude = (sp.get("exclude") ?? "").split(",").filter((x) => /^[a-z0-9]{10,40}$/.test(x)).slice(0, 50);
  const data = await getOverallRanking({ cycle: sp.get("cycle"), combine, exclude });
  const forms = data.forms.filter((f) => data.included.includes(f.id));
  const header = ["Rank", "Email", "Name", "Overall score", "Zeroed", "Flags", "Stage tags", ...forms.flatMap((f) => [`${f.title} — final`, `${f.title} — decision`])];
  const rows = data.rows.map((r) => [
    r.rank || "",
    r.email,
    r.name,
    r.overall ?? "",
    r.zeroed ? "YES" : "",
    r.flags.join("; "),
    r.tags.map((t) => t.name).join("; "),
    ...forms.flatMap((f) => {
      const s = r.sources.find((x) => x.formId === f.id);
      return [s?.final ?? "", s ? (s.decision === "REJECTED" ? `REJECTED (${s.rejectedStage ?? "application review"})` : s.decision) : ""];
    }),
  ]);
  await audit(user.id, "export.overall_ranking", null, { cycle: data.cycle, rows: rows.length });
  return csvResponse(`overall-ranking-${(data.cycle || "all").replace(/\s+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(header, rows));
}
