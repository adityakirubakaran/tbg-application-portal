export const PORTAL_TZ = "America/Los_Angeles";

function tzOffsetMs(date: Date, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const p = Object.fromEntries(dtf.formatToParts(date).map((x) => [x.type, x.value]));
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - date.getTime();
}

/** "2027-01-15T17:00" interpreted as Pacific time → Date. */
export function pacificInputToDate(s: string | null | undefined): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(s);
  if (!m) return null;
  const naive = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const guess = naive - tzOffsetMs(new Date(naive), PORTAL_TZ);
  return new Date(naive - tzOffsetMs(new Date(guess), PORTAL_TZ));
}

/** Date → "YYYY-MM-DDTHH:mm" in Pacific time, for <input type="datetime-local">. */
export function dateToPacificInput(d: Date | null | undefined): string {
  if (!d) return "";
  const local = new Date(d.getTime() + tzOffsetMs(d, PORTAL_TZ));
  return local.toISOString().slice(0, 16);
}

export function isAcceptingResponses(form: { status: string; opensAt: Date | null; closesAt: Date | null }, now = new Date()) {
  if (form.status !== "OPEN") return false;
  if (form.opensAt && form.opensAt > now) return false;
  if (form.closesAt && form.closesAt <= now) return false;
  return true;
}
