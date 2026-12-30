/** How long a line manager's leave request is, checked and written for the "days out" box of the paper:
 *    "1 day", "3 days", "Half day (morning)", "2.5 days (half day: afternoon)",
 *    "0.3 day (2 hours)", "2 days and 3 hours".
 *  The days-left code (parseLeaveDays) reads the FIRST number as days ("2 hours" alone would take 2 days), so the
 *  total in days comes first. Only "2 days and 3 hours" is read whole, by daysAndHours below (= 2.4 days). A working day is 8 hours, and days left are kept to one decimal. */
export const HOURS_PER_DAY = 8;

type Amount =
  | { ok: true; start: string; end: string; text: string; days: number }
  | { ok: false; error: string; message: string };

function dayNumber(raw: unknown): number | null {
  const s = String(raw ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const t = Date.parse(s + "T00:00:00Z");
  if (!Number.isFinite(t) || new Date(t).toISOString().slice(0, 10) !== s) return null;
  return t / 86400000;
}

/** "1 day", "1.5 day", "3 days". */
export function dayWords(n: number): string {
  return n + (n < 2 ? " day" : " days");
}
/** Requests sent with the first wordings of 2026-12-30, "1" or "5.3 days (5 days 2.5 hours)": write them the new way. */
export function withDayWord(daysOut: unknown): string {
  const s = String(daysOut ?? "").trim();
  const m = s.match(/^[\d.]+ days? \((\d+ days?) ([\d.]+ hours?)\)$/);
  if (m) return m[1] + " and " + m[2];
  return /^\d+(\.\d+)?$/.test(s) ? dayWords(Number(s)) : s;
}
/** Whole hours only, 1 to 7 (user, 2026-12-30). */
function hoursOf(raw: unknown): number | null {
  const h = Number(raw);
  return h >= 1 && h < HOURS_PER_DAY && h === Math.round(h) ? h : null;
}
function hourWords(h: number): string {
  return h + (h === 1 ? " hour" : " hours");
}
function hoursAsDays(h: number): number {
  return Math.round((h / HOURS_PER_DAY) * 10) / 10;
}
/** "5 days and 2.5 hours" → 5.3 days; null for any other text. */
export function daysAndHours(text: unknown): number | null {
  const m = String(text ?? "").trim().toLowerCase().match(/^(\d+) days? and (\d+(?:\.\d+)?) hours?$/);
  return m ? Math.round((Number(m[1]) + hoursAsDays(Number(m[2]))) * 10) / 10 : null;
}
const BAD_HOURS = { ok: false as const, error: "bad_hours", message: "Choose whole hours, from 1 to 7." };
const BAD_PART = {
  ok: false as const,
  error: "bad_part",
  message: "Choose morning or afternoon for the half day. If you cannot see that choice, close the app and open it again.",
};

export function leaveAmountText(body: Record<string, unknown>): Amount {
  const start = String(body.startDate ?? "").trim();
  const a = dayNumber(start);
  if (a == null) return { ok: false, error: "bad_start", message: "Choose the start date." };
  const unit = String(body.unit || "days");
  const part = body.part === "am" ? "morning" : body.part === "pm" ? "afternoon" : "";
  if (unit === "half") {
    if (!part) return BAD_PART;
    return { ok: true, start, end: start, text: "Half day (" + part + ")", days: 0.5 };
  }
  if (unit === "hours") {
    const h = hoursOf(body.hours);
    if (h == null) return BAD_HOURS;
    const days = hoursAsDays(h);
    return { ok: true, start, end: start, text: dayWords(days) + " (" + hourWords(h) + ")", days };
  }
  if (unit !== "days") return { ok: false, error: "bad_unit", message: "Choose full days, half day or hours." };
  const end = String(body.endDate ?? "").trim();
  const b = dayNumber(end);
  if (b == null) return { ok: false, error: "bad_end", message: "Choose the end date." };
  if (b < a) return { ok: false, error: "end_before_start", message: "The end date is before the start date." };
  const span = b - a + 1;
  if (span > 366) return { ok: false, error: "too_long", message: "The leave is longer than one year. Check the dates." };
  // Whole days, plus an optional half day or some hours on one more day inside the dates.
  const n = Number(body.days);
  const extra = String(body.extra || "none");
  if (n > 0 && n % 1 === 0.5 && extra === "none") return BAD_PART; // an old open page: 2.5 without morning/afternoon
  if (!(n >= 1) || n !== Math.round(n) || n + (extra === "none" ? 0 : 1) > span) {
    return { ok: false, error: "bad_days", message: "The number of days does not match the dates." };
  }
  if (extra === "none") return { ok: true, start, end, text: dayWords(n), days: n };
  if (extra === "half") {
    if (!part) return BAD_PART;
    return { ok: true, start, end, text: dayWords(n + 0.5) + " (half day: " + part + ")", days: n + 0.5 };
  }
  if (extra !== "hours") return { ok: false, error: "bad_unit", message: "Choose half day or hours." };
  const h = hoursOf(body.hours);
  if (h == null) return BAD_HOURS;
  const days = Math.round((n + hoursAsDays(h)) * 10) / 10;
  return { ok: true, start, end, text: dayWords(n) + " and " + hourWords(h), days };
}
