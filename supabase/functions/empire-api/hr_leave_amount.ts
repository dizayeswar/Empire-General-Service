/** How long a line manager's leave request is, checked and written for the "days out" box of the paper:
 *    "1 day", "3 days", "Half day (morning)", "2.5 days (half day: afternoon)", "2 hours", "2 days and 3 hours".
 *  leaveDaysOf reads those words back as days. A working day is 8 hours. Days are kept exact
 *  (2 hours = 0.25) and shown as "17 days and 6 hours" (user, 2026-12-30). */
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
/** Requests sent with the first wordings of 2026-12-30, "1", "0.3 day (2 hours)" or "5.3 days (5 days 2.5 hours)":
 *  write them the new way. Any other text stays as it is. */
export function withDayWord(daysOut: unknown): string {
  const s = String(daysOut ?? "").trim();
  const m = s.match(/^[\d.]+ days? \((?:(\d+ days?) )?([\d.]+ hours?)\)$/);
  if (m) return m[1] ? m[1] + " and " + m[2] : m[2];
  return /^\d+(\.\d+)?$/.test(s) ? dayWords(Number(s)) : s;
}
/** Exact enough for hours (1 hour = 0.125) without long tails like 17.749999. */
export function roundDays(n: number): number {
  return Math.round(n * 10000) / 10000;
}
/** One letter wrong, missing or extra, or two swapped: "daya", "gay", "dya". */
function almost(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y.slice(1) || x.slice(1) === y || x === y.slice(1) ||
    (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
/** Days in one unit word, 0 when it is not a unit. A week is 7 days (user, 2027-01-02). */
function unitDays(word: string): number {
  if (/^(d|ds)$/.test(word)) return 1;
  if (/^(h|hs|hr|hrs)$/.test(word)) return 1 / HOURS_PER_DAY;
  if (/^(w|wk|wks)$/.test(word)) return 7;
  if (["day", "days"].some((u) => almost(word, u))) return 1;
  if (["hour", "hours"].some((u) => almost(word, u))) return 1 / HOURS_PER_DAY;
  if (["week", "weeks"].some((u) => almost(word, u))) return 7;
  return 0;
}
const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** HR can type the days box by hand, so this reads the usual ways of writing it: "3", "3 days", "half day",
 *  "2h", "2 hours (due to lateness)", "1 day 2 hours", "1 and half day", "1 week". Words after the amount and
 *  anything in brackets are a note. null = no amount in it (the paper is then stopped, not taken as 0). */
export function readLeaveDays(daysOut: unknown): number | null {
  const s = withDayWord(daysOut).toLowerCase()
    .replace(/[\u0660-\u0669]/g, (c) => String(c.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (c) => String(c.charCodeAt(0) - 0x6f0))
    .replace(/\([^)]*\)?/g, " ")
    .replace(/(\d)[,\u066b](\d)/g, "$1.$2")
    .replace(/\bh(?:al|la|l)f\b/g, "half")
    .replace(/(\d+) 1\/2\b/g, (_m, n) => n + ".5").replace(/\b1\/2\b|\u00bd/g, "half")
    .replace(new RegExp("\\b(" + NUMBER_WORDS.join("|") + ")\\b", "g"), (w) => String(NUMBER_WORDS.indexOf(w)))
    .replace(/\s+/g, " ").trim()
    .replace(/^an? (?!half)/, "1 ");
  // "2 hours per day" does not say how much it is altogether.
  if (/\b(per|each|every|daily)\b/.test(s)) return null;
  if (/^\d+(\.\d+)?\.?$/.test(s)) return roundDays(parseFloat(s));
  // Amounts one after another from the first number on: "1 day and 3 hours", "2 days and a half".
  const first = s.search(/\d|\bhalf\b/);
  if (first < 0) return null;
  let rest = s.slice(first);
  let total = 0;
  const used: number[] = [];
  const half = (r: string) => r.match(/^(?:an? )?half\b(?: an?\b)?/);
  for (;;) {
    rest = rest.replace(/^(?:\s|,|\+|&|and\b)+/, "");
    let n: number, len: number;
    const h = half(rest);
    if (h) {
      n = 0.5;
      len = h[0].length;
    } else {
      const d = rest.match(/^(\d+(?:\.\d+)?)\.?/);
      if (!d) break;
      n = Number(d[1]);
      len = d[0].length;
      const more = rest.slice(len).match(/^ (?:and|&|\+) (?:an? )?half\b/); // "1 and half day"
      if (more) {
        n += 0.5;
        len += more[0].length;
      }
    }
    const word = rest.slice(len).match(/^ ?([a-z]+)\b/);
    let unit = word ? unitDays(word[1]) : 0;
    if (unit) len += word![0].length;
    else if (h && used.length) unit = used[used.length - 1]; // "2 days and a half"
    else if (h && !rest.slice(len).trim()) unit = 1; // "half"
    else break;
    // The same unit twice ("2 days, 1 day") is not clear.
    if (used.includes(unit) && !h) return null;
    used.push(unit);
    total += n * unit;
    rest = rest.slice(len);
  }
  return used.length ? roundDays(total) : null;
}
/** The days a paper takes. 0 when the text has no amount. */
export function leaveDaysOf(daysOut: unknown): number {
  return readLeaveDays(daysOut) ?? 0;
}
/** What papers took before 2026-12-31: the first number, to one decimal ("2 hours" took 2 days).
 *  Only for giving back days of a paper with no saved __daysTaken. */
export function leaveDaysOldRule(daysOut: unknown): number {
  const s = String(daysOut || "").trim().toLowerCase();
  if (/^half\b/.test(s)) return 0.5;
  const d = s.match(/\d+(?:\.\d+)?/);
  return d ? Math.round(Number(d[0]) * 10) / 10 : 0;
}
/** 17.75 → "17 days and 6 hours". An old balance like 17.3 shows the nearest hour. */
export function daysLeftWords(n: number | null | undefined): string {
  if (n == null) return "";
  const total = Math.round(Math.abs(n) * HOURS_PER_DAY);
  const d = Math.floor(total / HOURS_PER_DAY);
  const h = total % HOURS_PER_DAY;
  const text = h ? (d ? dayCount(d) + " and " : "") + hourWords(h) : dayCount(d);
  return (n < 0 && total ? "minus " : "") + text;
}
function dayCount(d: number): string {
  return d + (d === 1 ? " day" : " days");
}
/** Whole hours only, 1 to 7 (user, 2026-12-30). */
function hoursOf(raw: unknown): number | null {
  const h = Number(raw);
  return h >= 1 && h < HOURS_PER_DAY && h === Math.round(h) ? h : null;
}
function hourWords(h: number): string {
  return h + (h === 1 ? " hour" : " hours");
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
    return { ok: true, start, end: start, text: hourWords(h), days: h / HOURS_PER_DAY };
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
  return { ok: true, start, end, text: dayWords(n) + " and " + hourWords(h), days: n + h / HOURS_PER_DAY };
}
