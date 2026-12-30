/** How long a line manager's leave request is, checked and written for the "days out" box of the paper.
 *  Full days: "3" (or "2.5"). Half day: "Half day". Hours: "0.3 day (2 hours)", because the days-left
 *  code reads the FIRST number as days: "2 hours" alone would take 2 days. A working day is 8 hours,
 *  and days left are kept to one decimal. */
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

export function leaveAmountText(body: Record<string, unknown>): Amount {
  const start = String(body.startDate ?? "").trim();
  const a = dayNumber(start);
  if (a == null) return { ok: false, error: "bad_start", message: "Choose the start date." };
  const unit = String(body.unit || "days");
  if (unit === "half") return { ok: true, start, end: start, text: "Half day", days: 0.5 };
  if (unit === "hours") {
    const h = Number(body.hours);
    if (!(h >= 1 && h < HOURS_PER_DAY) || h * 2 !== Math.round(h * 2)) {
      return { ok: false, error: "bad_hours", message: "Choose between 1 and 7.5 hours." };
    }
    const days = Math.round((h / HOURS_PER_DAY) * 10) / 10;
    return { ok: true, start, end: start, text: days + " day (" + h + (h === 1 ? " hour)" : " hours)"), days };
  }
  if (unit !== "days") return { ok: false, error: "bad_unit", message: "Choose full days, half day or hours." };
  const end = String(body.endDate ?? "").trim();
  const b = dayNumber(end);
  if (b == null) return { ok: false, error: "bad_end", message: "Choose the end date." };
  if (b < a) return { ok: false, error: "end_before_start", message: "The end date is before the start date." };
  const span = b - a + 1;
  if (span > 366) return { ok: false, error: "too_long", message: "The leave is longer than one year. Check the dates." };
  const n = Number(body.days);
  if (!(n >= 0.5) || n > span || n * 2 !== Math.round(n * 2)) {
    return { ok: false, error: "bad_days", message: "The number of days does not match the dates." };
  }
  return { ok: true, start, end, text: String(n), days: n };
}
