import { AuthOk } from "./auth.ts";
import { nextCounter, sb, selectAllRows } from "./db.ts";
import { notifyUsers_, sendWebPush_ } from "./fcm.ts";
import { type AlertLang, e3mItemName, E3M_WORDS } from "./e3m_i18n.ts";
import {
  type AccessLevel,
  isAdminAccount,
  type ModuleAccessKey,
  moduleLevel,
  normalizeWorkerId,
  parseModuleAccess,
} from "./helpers.ts";

type Body = Record<string, unknown>;
type Row = Record<string, unknown>;

// E3 Maintenance: technicians fill a checklist per tower + floor (mechanical: per tower) on the phone,
// and receive jobs ("tasks") the engineer sends from the portal. E3 has towers T2–T5, Ground + 22 floors.
// The checklist lists live here only; the page gets them from getE3mSetup.

export const E3M_PORTAL_KEY: ModuleAccessKey = "e3_maint";
const SECTIONS = ["painter", "carpenter", "electrical", "plumber", "mechanical"] as const;
type Section = (typeof SECTIONS)[number];
const SECTION_KEY: Record<Section, ModuleAccessKey> = {
  painter: "e3_maint_painter",
  carpenter: "e3_maint_carpenter",
  electrical: "e3_maint_electrical",
  plumber: "e3_maint_plumber",
  mechanical: "e3_maint_mechanical",
};
const SECTION_LABEL: Record<Section, string> = {
  painter: "Painter",
  carpenter: "Carpenter",
  electrical: "Electrical",
  plumber: "Plumber",
  mechanical: "Mechanical room",
};
const TOWERS = ["T2", "T3", "T4", "T5"];
// The mechanical room is shared: one room for T3 + T4 and one for T2 + T5 (checked per room, not per tower).
const MECH_ROOMS = ["T3-T4", "T2-T5"];
const FLOORS = ["G", ...Array.from({ length: 22 }, (_, i) => String(i + 1))];
/** Every floor (Ground too) has 7 offices. */
const OFFICES = ["1", "2", "3", "4", "5", "6", "7"];
const STATUSES = ["good", "fixed", "problem"];
// "low" is no longer offered for new tasks (2026-12-06); old low tasks keep it.
const PRIORITIES = ["urgent", "high", "normal"];
const MAX_PHOTOS = 10;

type Item = { key: string; label: string };
function items(labels: string[]): Item[] {
  return labels.map((label) => ({
    key: label.toLowerCase().replace(/\(.*?\)/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
    label,
  }));
}
const PAINTER_FULL = items([
  "WC-1", "WC-2", "Corridor paint", "Smoking area-1", "Smoking area-2",
  "Service entrance elevator", "Service stairs-1", "Service stairs-2",
]);
const PAINTER_SHORT = PAINTER_FULL.filter((i) => !i.key.startsWith("smoking_area"));
const CARPENTER = items([
  "Service stairs-1", "Service stairs-2", "Lock water", "Garbage container", "Corridor garbage",
  "Balcony AC", "AC timer", "Electric timer", "Service elevator-1", "Service elevator-2",
  "Balcony-1", "Balcony-2", "Toilet-1", "Toilet-2",
]);
const ELECTRICAL = items([
  "Basement", "Water room", "Garbage room", "Electric room", "Stairs", "Corridors", "WC men", "WC women",
  "Outdoor-1", "Outdoor-2", "Outdoor-3", "Smoking area-1", "Smoking area-2",
  "Lighting", "Switch plug lighting", "Switch plug", "Fan",
]);
const PLUMBER = items([
  "Flush tank", "Toilet seat cover", "Hand bidet sprayer", "Sink", "Stone vanity top", "Faucet",
  "Soap holder", "Toilet paper holder", "Toilet bowl (WC pan)", "Angle valve",
]);
const MECH = items(["Submersible pump", "Electric submersible pump"]);

/** The checklist for one section in one tower. */
function checklistFor(section: Section, tower: string): Item[] {
  if (section === "painter") return tower === "T3" || tower === "T4" ? PAINTER_FULL : PAINTER_SHORT;
  if (section === "carpenter") return CARPENTER;
  if (section === "electrical") return ELECTRICAL;
  if (section === "plumber") return PLUMBER;
  return MECH;
}
/** The places a section is checked in: towers, or the two shared rooms for mechanical. */
function towersFor(section: Section): string[] {
  return section === "mechanical" ? MECH_ROOMS : TOWERS;
}
function hasFloors(section: Section) {
  return section !== "mechanical";
}

/**
 * A task can be for several floors: saved as "3,4,7" (in building order). Accepts a list or "3,4,7".
 * Unknown floors are dropped.
 */
function parseFloors(v: unknown): string {
  const raw = Array.isArray(v) ? v : String(v ?? "").split(/[\s,;]+/);
  const want = new Set(raw.map((x) => String(x || "").trim().toUpperCase()).filter(Boolean));
  return FLOORS.filter((f) => want.has(f)).join(",");
}
/** Offices of a task, saved as "1,3". They are on its floors, so without a floor there are none. */
function parseOffices(v: unknown, floor: string): string {
  if (!floor) return "";
  const raw = Array.isArray(v) ? v : String(v ?? "").split(/[\s,;]+/);
  const want = new Set(raw.map((x) => String(x || "").trim()));
  return OFFICES.filter((o) => want.has(o)).join(",");
}
function officesText(offices: string, lang: AlertLang): string {
  const list = String(offices || "").split(",").filter(Boolean);
  const w = E3M_WORDS[lang];
  if (!list.length) return "";
  if (list.length === OFFICES.length) return w.allOffices;
  return (list.length === 1 ? w.office : w.offices) + " " + list.join(w.sep);
}
function floorsText(floor: string, lang: AlertLang): string {
  const list = String(floor || "").split(",").filter(Boolean);
  const w = E3M_WORDS[lang];
  if (!list.length) return "";
  if (list.length === FLOORS.length) return w.allFloors;
  const one = (f: string) => f === "G" ? w.ground : f;
  if (list.length === 1) return list[0] === "G" ? w.ground : w.floor + " " + list[0];
  return w.floors + " " + list.map(one).join(w.sep);
}

function fail(message: string, error = "not_allowed") {
  return { ok: false, success: false, error, message };
}
function str(v: unknown, max = 500): string {
  return String(v ?? "").trim().slice(0, max);
}
function iso(v: unknown): string {
  if (!v) return "";
  const d = new Date(String(v));
  return isNaN(d.getTime()) ? "" : d.toISOString();
}
function day(v: unknown): string {
  const t = str(v, 30);
  return /^\d{4}-\d{2}-\d{2}$/.test(t) && !isNaN(new Date(t + "T00:00:00Z").getTime()) ? t : "";
}
function addDays(d: string, n: number): string {
  const x = new Date(d + "T00:00:00Z");
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}
function todayBaghdad(): string {
  return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10);
}
/** Day (Baghdad) and time a checklist was filled. Bad, future or older than 3 days → now. */
function filledWhen(v: unknown): { day: string; at: string } {
  const nowMs = Date.now();
  const t = new Date(str(v, 40)).getTime();
  const ms = isFinite(t) && t <= nowMs + 10 * 60000 && t >= nowMs - 3 * 86400000 ? Math.min(t, nowMs) : nowMs;
  return { day: new Date(ms + 3 * 3600 * 1000).toISOString().slice(0, 10), at: new Date(ms).toISOString() };
}
/**
 * Checklist month: the 26th starts the next month (26 Nov – 25 Dec = December), same rule as Cleaning.
 * Painter / carpenter / electrical / plumber check each floor once a month; mechanical is daily.
 */
function monthOf(d: string): { start: string; end: string; key: string } {
  let y = Number(d.slice(0, 4));
  let m = Number(d.slice(5, 7));
  if (Number(d.slice(8, 10)) >= 26) {
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  const pm = m === 1 ? 12 : m - 1;
  const py = m === 1 ? y - 1 : y;
  const two = (n: number) => String(n).padStart(2, "0");
  return { start: `${py}-${two(pm)}-26`, end: `${y}-${two(m)}-25`, key: `${y}-${two(m)}` };
}
function isFriday(d: string): boolean {
  return new Date(d + "T00:00:00Z").getUTCDay() === 5;
}
function photoList(v: unknown): string[] {
  const arr = Array.isArray(v) ? v : [];
  return arr.map((u) => str(u, 600)).filter((u) => /^https:\/\//i.test(u)).slice(0, MAX_PHOTOS);
}
/** One voice note (uploaded audio file link) or "". */
function voiceUrl(v: unknown): string {
  const u = str(v, 600);
  return /^https:\/\//i.test(u) ? u : "";
}
function asSection(v: unknown): Section | "" {
  const s = str(v, 30).toLowerCase();
  return (SECTIONS as readonly string[]).includes(s) ? s as Section : "";
}

function isAdmin(auth: AuthOk) {
  return isAdminAccount(auth.role, auth.moduleAccess);
}
function portalLevel(auth: AuthOk): AccessLevel {
  return isAdmin(auth) ? "write" : moduleLevel(auth.moduleAccess, E3M_PORTAL_KEY);
}
/** Sections this account fills on the phone. Admins can fill every section. */
function mySections(auth: AuthOk): Section[] {
  if (isAdmin(auth)) return [...SECTIONS];
  return SECTIONS.filter((s) => moduleLevel(auth.moduleAccess, SECTION_KEY[s]) === "write");
}

function checkToApi(r: Row) {
  return {
    id: r.id,
    section: r.section,
    tower: r.tower,
    floor: r.floor || "",
    day: r.check_day,
    items: Array.isArray(r.items) ? r.items : [],
    good: Number(r.good_count) || 0,
    fixed: Number(r.fixed_count) || 0,
    problem: Number(r.problem_count) || 0,
    checkedBy: r.checked_by || "",
    createdAt: iso(r.created_at),
    updatedBy: r.updated_by || "",
    updatedAt: iso(r.updated_at),
  };
}
function problemToApi(r: Row) {
  return {
    id: r.id,
    num: Number(r.num) || 0,
    section: r.section,
    tower: r.tower,
    floor: r.floor || "",
    itemKey: r.item_key,
    itemLabel: r.item_label || "",
    note: r.note || "",
    voice: r.voice || "",
    photos: Array.isArray(r.photos) ? r.photos : [],
    foundOn: r.found_on || "",
    foundBy: r.found_by || "",
    status: r.status || "open",
    taskId: r.task_id || "",
    fixedAt: iso(r.fixed_at),
    fixedBy: r.fixed_by || "",
    fixedHow: r.fixed_how || "",
  };
}
function taskToApi(r: Row) {
  return {
    id: r.id,
    num: Number(r.num) || 0,
    section: r.section,
    tower: r.tower,
    floor: r.floor || "",
    offices: r.offices || "",
    location: r.location || "",
    description: r.description || "",
    voice: r.voice || "",
    priority: r.priority || "normal",
    photos: Array.isArray(r.photos) ? r.photos : [],
    problemId: r.problem_id || "",
    status: r.status || "open",
    doneBy: r.done_by || "",
    doneAt: iso(r.done_at),
    doneNote: r.done_note || "",
    doneVoice: r.done_voice || "",
    donePhotos: Array.isArray(r.done_photos) ? r.done_photos : [],
    createdBy: r.created_by || "",
    createdAt: iso(r.created_at),
  };
}

/** What the page needs to draw itself: checklists, towers, floors, and what this account may do. */
export async function handleGetE3mSetup(_body: Body, auth: AuthOk) {
  const portal = portalLevel(auth);
  const secs = mySections(auth);
  if (portal === "none" && !secs.length) return fail("This account has no E3 Maintenance access.");
  const checklists: Record<string, Record<string, Item[]>> = {};
  for (const s of SECTIONS) {
    checklists[s] = {};
    for (const t of towersFor(s)) checklists[s][t] = checklistFor(s, t);
  }
  const today = todayBaghdad();
  return {
    ok: true,
    success: true,
    portal,
    canWrite: portal === "write",
    isAdmin: isAdmin(auth),
    mySections: secs,
    sections: SECTIONS.map((s) => ({ key: s, label: SECTION_LABEL[s], floors: hasFloors(s), towers: towersFor(s) })),
    towers: TOWERS,
    floors: FLOORS,
    offices: OFFICES,
    checklists,
    today,
    todayIsFriday: isFriday(today),
    month: monthOf(today),
  };
}

/** Portal: checks between from and to (default: last 31 days). Phone: today's checks of my sections. */
export async function handleGetE3mChecks(body: Body, auth: AuthOk) {
  const portal = portalLevel(auth);
  const secs = mySections(auth);
  if (portal === "none" && !secs.length) return fail("This account has no E3 Maintenance access.");
  const today = todayBaghdad();
  let from: string, to: string;
  let sections: string[] = [...SECTIONS];
  if (portal !== "none" && str(body.mode) !== "phone") {
    to = day(body.to) || today;
    from = day(body.from) || addDays(to, -30);
    if (from > to) [from, to] = [to, from];
    if (new Date(to).getTime() - new Date(from).getTime() > 400 * 86400000) from = addDays(to, -400);
  } else {
    // Phone: this month's floor checks (one per floor per month) and the mechanical checks; the page
    // shows a mechanical room as done only for today's check.
    from = monthOf(today).start;
    to = today;
    sections = secs;
  }
  if (!sections.length) return { ok: true, success: true, checks: [], from, to };
  const rows = await selectAllRows("e3m_checks", {
    filter: (q) => q.is("deleted_at", null).gte("check_day", from).lte("check_day", to).in("section", sections)
      .order("check_day", { ascending: false }).order("updated_at", { ascending: false }),
  });
  return { ok: true, success: true, checks: rows.map(checkToApi), from, to, today };
}

/**
 * Save the checklist for one section + tower + floor and day. Saving again the same day replaces it.
 * filledAt (optional): when the technician pressed Save. A phone with no signal keeps the checklist and
 * sends it later; it still counts for the day it was filled (up to 3 days back), and it never replaces
 * a copy of the same floor that was saved after it.
 */
export async function handleSaveE3mCheck(body: Body, auth: AuthOk) {
  const section = asSection(body.section);
  if (!section) return fail("Choose the section.", "bad_input");
  if (!mySections(auth).includes(section)) return fail("You cannot fill the " + SECTION_LABEL[section] + " checklist.");
  const tower = str(body.tower, 5).toUpperCase();
  if (!towersFor(section).includes(tower)) return fail("Choose the tower.", "bad_input");
  const floor = hasFloors(section) ? str(body.floor, 3).toUpperCase() : "";
  if (hasFloors(section) && !FLOORS.includes(floor)) return fail("Choose the floor.", "bad_input");

  const list = checklistFor(section, tower);
  const sent: Record<string, Row> = {};
  for (const it of Array.isArray(body.items) ? body.items as Row[] : []) {
    if (it && typeof it === "object") sent[str(it.key, 60)] = it;
  }
  const out: Row[] = [];
  for (const def of list) {
    const it = sent[def.key];
    const status = it ? str(it.status, 10) : "";
    if (!STATUSES.includes(status)) return fail(def.label + ": choose Good, Fixed or Problem.", "bad_input");
    const note = str(it.note, 1000);
    const voice = voiceUrl(it.voice);
    const photos = photoList(it.photos);
    if (section === "mechanical" && !photos.length) return fail(def.label + ": take the photo of the box.", "bad_input");
    if (status === "fixed" && !photos.length) return fail(def.label + ": Fixed needs a photo.", "bad_input");
    if (status === "problem" && !note && !voice) {
      return fail(def.label + ": write or record what the problem is.", "bad_input");
    }
    out.push({ key: def.key, label: def.label, status, note, voice, photos });
  }
  const count = (s: string) => out.filter((i) => i.status === s).length;
  const { day: today, at: now } = filledWhen(body.filledAt);
  const row: Row = {
    items: out,
    good_count: count("good"),
    fixed_count: count("fixed"),
    problem_count: count("problem"),
    updated_by: auth.username,
    updated_at: now,
  };

  // Floor sections keep one checklist per floor per month (saving again replaces it); mechanical one per day.
  let find = sb().from("e3m_checks").select("*")
    .eq("section", section).eq("tower", tower).eq("floor", floor).is("deleted_at", null);
  if (hasFloors(section)) {
    const mo = monthOf(today);
    find = find.gte("check_day", mo.start).lte("check_day", mo.end);
  } else {
    find = find.eq("check_day", today);
  }
  const { data: found, error: e1 } = await find.order("updated_at", { ascending: false }).limit(1);
  if (e1) throw e1;
  const existing = ((found || []) as Row[])[0] || null;
  if (existing && new Date(String(existing.updated_at)).getTime() > new Date(now).getTime()) {
    // A newer copy of this floor is already saved: keep it, the late one is not needed any more.
    return { ok: true, success: true, stale: true, check: checkToApi(existing as Row) };
  }
  let saved: Row;
  if (existing) {
    const { data, error } = await sb().from("e3m_checks").update(row).eq("id", existing.id).select("*").single();
    if (error) throw error;
    saved = data as Row;
  } else {
    const { data, error } = await sb().from("e3m_checks").insert({
      ...row, section, tower, floor, check_day: today, checked_by: auth.username,
    }).select("*").single();
    if (error) throw error;
    saved = data as Row;
  }

  // Keep the Problems list in step: a Problem opens one (or updates the open one);
  // Good / Fixed closes the open one for that item.
  const { data: openRows, error: e2 } = await sb().from("e3m_problems").select("*")
    .eq("section", section).eq("tower", tower).eq("floor", floor).eq("status", "open").is("deleted_at", null);
  if (e2) throw e2;
  const openByKey: Record<string, Row> = {};
  for (const p of (openRows || []) as Row[]) openByKey[String(p.item_key)] = p;
  for (const it of out) {
    const open = openByKey[String(it.key)];
    if (it.status === "problem") {
      if (open) {
        const { error } = await sb().from("e3m_problems").update({ note: it.note, voice: it.voice, photos: it.photos, updated_at: now })
          .eq("id", open.id);
        if (error) throw error;
      } else {
        const num = await nextCounter("e3m_problem");
        const { error } = await sb().from("e3m_problems").insert({
          num, section, tower, floor, item_key: it.key, item_label: it.label, note: it.note, voice: it.voice, photos: it.photos,
          found_on: today, found_by: auth.username,
        });
        if (error) throw error;
      }
    } else if (open) {
      const { error } = await sb().from("e3m_problems").update({
        status: "fixed", fixed_at: now, fixed_by: auth.username, fixed_how: "checklist", updated_at: now,
      }).eq("id", open.id);
      if (error) throw error;
    }
  }
  return { ok: true, success: true, check: checkToApi(saved) };
}

/** Portal: open problems and the ones fixed in the last 60 days. */
export async function handleGetE3mProblems(_body: Body, auth: AuthOk) {
  if (portalLevel(auth) === "none") return fail("This account has no E3 Maintenance portal access.");
  const since = new Date(Date.now() - 60 * 86400000).toISOString();
  const rows = await selectAllRows("e3m_problems", {
    filter: (q) => q.is("deleted_at", null).or(`status.eq.open,fixed_at.gte."${since}"`)
      .order("num", { ascending: false }),
  });
  return { ok: true, success: true, problems: rows.map(problemToApi) };
}

/** Portal: mark a problem fixed by hand. */
export async function handleSetE3mProblemFixed(body: Body, auth: AuthOk) {
  if (portalLevel(auth) !== "write") return fail("You can view E3 Maintenance but not change it.");
  const now = new Date().toISOString();
  const { data, error } = await sb().from("e3m_problems").update({
    status: "fixed", fixed_at: now, fixed_by: auth.username, fixed_how: "portal", updated_at: now,
  }).eq("id", str(body.id, 80)).eq("status", "open").is("deleted_at", null).select("*").maybeSingle();
  if (error) throw error;
  if (!data) return fail("Problem not found or already fixed.", "not_found");
  return { ok: true, success: true, problem: problemToApi(data as Row) };
}

/**
 * Admin only: delete a checklist or a problem that was entered by mistake. The row is kept but hidden
 * (deleted_at), like a deleted task. Deleting a checklist frees that floor (or mechanical day) to be filled again;
 * the problems it opened stay until they are deleted too.
 */
export async function handleDeleteE3mCheck(body: Body, auth: AuthOk) {
  if (!isAdmin(auth)) return fail("Only an admin can delete a checklist.");
  const now = new Date().toISOString();
  const { data, error } = await sb().from("e3m_checks").update({ deleted_at: now, deleted_by: auth.username })
    .eq("id", str(body.id, 80)).is("deleted_at", null).select("id").maybeSingle();
  if (error) throw error;
  if (!data) return fail("Checklist not found or already deleted.", "not_found");
  return { ok: true, success: true };
}
export async function handleDeleteE3mProblem(body: Body, auth: AuthOk) {
  if (!isAdmin(auth)) return fail("Only an admin can delete a problem.");
  const now = new Date().toISOString();
  const { data, error } = await sb().from("e3m_problems").update({ deleted_at: now, deleted_by: auth.username })
    .eq("id", str(body.id, 80)).is("deleted_at", null).select("id").maybeSingle();
  if (error) throw error;
  if (!data) return fail("Problem not found or already deleted.", "not_found");
  return { ok: true, success: true };
}

/** Portal: every task (open first). Phone: tasks of my sections — open, and done this month (26th–25th). */
export async function handleGetE3mTasks(body: Body, auth: AuthOk) {
  const portal = portalLevel(auth);
  const secs = mySections(auth);
  if (portal === "none" && !secs.length) return fail("This account has no E3 Maintenance access.");
  const phone = portal === "none" || str(body.mode) === "phone";
  let rows: Row[];
  if (phone) {
    if (!secs.length) return { ok: true, success: true, tasks: [] };
    const since = new Date(monthOf(todayBaghdad()).start + "T00:00:00+03:00").toISOString();
    rows = await selectAllRows("e3m_tasks", {
      filter: (q) => q.is("deleted_at", null).in("section", secs).or(`status.eq.open,done_at.gte."${since}"`)
        .order("num", { ascending: false }),
    });
  } else {
    rows = await selectAllRows("e3m_tasks", {
      filter: (q) => q.is("deleted_at", null).order("num", { ascending: false }),
    });
  }
  return { ok: true, success: true, tasks: rows.map(taskToApi) };
}

/**
 * A technician's problem as a task body: place, item, note, voice and photos always come from the saved report,
 * whatever the page sent. The office only adds the priority and its own note ("Office: …" under the report).
 */
export function taskBodyFromProblem(p: Row, body: Body): Body {
  const note = str(p.note, 1000);
  let office = str(body.officeNote, 900);
  if (body.officeNote === undefined) {
    // A page opened before 2026-12-20's update sends both notes in one text.
    const sent = str(body.description, 2000);
    const head = (note ? note + "\n" : "") + "Office: ";
    if (sent.startsWith(head)) office = sent.slice(head.length, head.length + 900);
  }
  return {
    section: p.section,
    tower: p.tower,
    floor: p.floor || "",
    location: p.item_label || "",
    description: [note, office ? "Office: " + office : ""].filter(Boolean).join("\n"),
    voice: p.voice || "",
    photos: p.photos,
    priority: body.priority,
  };
}

/** Portal: send a job to a section. With problemId the task is that technician's report, unchanged. */
export async function handleCreateE3mTask(rawBody: Body, auth: AuthOk) {
  if (portalLevel(auth) !== "write") return fail("You can view E3 Maintenance but not send tasks.");
  const problemId = str(rawBody.problemId, 80);
  let body = rawBody;
  if (problemId) {
    const { data: p, error } = await sb().from("e3m_problems").select("*").eq("id", problemId)
      .is("deleted_at", null).maybeSingle();
    if (error) throw error;
    if (!p) return fail("Problem not found.", "not_found");
    if (p.status !== "open") return fail("This problem is already fixed.", "bad_input");
    if (p.task_id) return fail("A task has already been sent for this problem.", "bad_input");
    body = taskBodyFromProblem(p as Row, rawBody);
  }
  const section = asSection(body.section);
  if (!section) return fail("Choose the section.", "bad_input");
  const tower = str(body.tower, 5).toUpperCase();
  // Mechanical tasks may name a shared room (T3-T4 / T2-T5) or one tower.
  const places = section === "mechanical" ? [...MECH_ROOMS, ...TOWERS] : TOWERS;
  if (!places.includes(tower)) return fail("Choose the tower.", "bad_input");
  const floor = parseFloors(body.floors ?? body.floor);
  const offices = parseOffices(body.offices, floor);
  const description = str(body.description, 2000);
  const voice = voiceUrl(body.voice);
  if (!description && !voice) return fail("Write or record what needs to be done.", "bad_input");
  const priority = PRIORITIES.includes(str(body.priority)) ? str(body.priority) : "normal";
  const num = await nextCounter("e3m_task");
  const { data, error } = await sb().from("e3m_tasks").insert({
    num, section, tower, floor,
    ...(offices ? { offices } : {}),
    location: str(body.location, 200),
    description, priority, voice,
    photos: photoList(body.photos),
    problem_id: problemId || null,
    created_by: auth.username,
    updated_by: auth.username,
  }).select("*").single();
  if (error) throw error;
  if (problemId) {
    const now = new Date().toISOString();
    const { data: linked, error: e2 } = await sb().from("e3m_problems").update({ task_id: data.id, updated_at: now })
      .eq("id", problemId).eq("status", "open").is("deleted_at", null).is("task_id", null)
      .select("id").maybeSingle();
    if (e2) throw e2;
    if (!linked) {
      // Another sender linked the problem first; hide the unalerted task we just created.
      const { error: cleanup } = await sb().from("e3m_tasks").update({
        deleted_at: now, deleted_by: auth.username, updated_by: auth.username, updated_at: now,
      }).eq("id", data.id);
      if (cleanup) throw cleanup;
      return fail("A task has already been sent for this problem.", "bad_input");
    }
  }
  const alerted = await alertSection(section, data as Row);
  return { ok: true, success: true, task: taskToApi(data as Row), alerted };
}

/** Accounts that fill this section on the phone (admins left out, like Send Task). */
/** Accounts that work in a section: everyone with its phone key, admins included (admins have every section). */
async function sectionPeople(section: Section): Promise<{ username: string; admin: boolean }[]> {
  const rows = await selectAllRows<Row>("users", { columns: "username,module_access,role" });
  return rows
    .filter((u) => String(u.role || "").toLowerCase() === "admin" ||
      parseModuleAccess(u.module_access)[SECTION_KEY[section]] === "write")
    .map((u) => ({ username: normalizeWorkerId(u.username), admin: String(u.role || "").toLowerCase() === "admin" }))
    .filter((u) => !!u.username);
}

/**
 * Phone: this phone tapped "Allow" on the E3 Maintenance page. Every phone is kept (many per account);
 * a phone that signs in with another account moves to that account.
 */
export async function handleSaveE3mPushToken(body: Body, auth: AuthOk) {
  const raw = str(body.subscription, 4000);
  let endpoint = "";
  try {
    endpoint = String((JSON.parse(raw) as { endpoint?: string }).endpoint || "");
  } catch {
    endpoint = "";
  }
  if (!/^https:\/\//i.test(endpoint)) return fail("This phone did not give a push address.", "bad_input");
  const lang = ["en", "ckb", "ar"].includes(str(body.lang, 5)) ? str(body.lang, 5) : "en";
  const row: Row = {
    endpoint,
    username: normalizeWorkerId(auth.username),
    subscription: raw,
    lang,
    updated_at: new Date().toISOString(),
  };
  let { error } = await sb().from("e3m_push_tokens").upsert(row, { onConflict: "endpoint" });
  if (error && String(error.message || "").includes("lang")) {
    // Language column not added yet (SQL not run): keep the phone without it.
    delete row.lang;
    ({ error } = await sb().from("e3m_push_tokens").upsert(row, { onConflict: "endpoint" }));
  }
  if (error) throw error;
  return { ok: true, success: true };
}

/** Title and text of a task alert in one language. The typed description is sent as typed. */
function alertText(t: Row, lang: AlertLang): { title: string; body: string } {
  const w = E3M_WORDS[lang];
  const where = [
    String(t.tower || ""),
    floorsText(String(t.floor || ""), lang),
    officesText(String(t.offices || ""), lang),
    t.location ? e3mItemName(String(t.location), lang) : "",
  ].map((x) => x.trim()).filter(Boolean).join(" · ");
  const desc = String(t.description || "").replace(/\s+/g, " ").trim() || (t.voice ? w.voice : "");
  const sec = w[String(t.section)] || String(t.section || "");
  const pr = t.priority === "urgent" || t.priority === "high" ? " · " + w[String(t.priority)] : "";
  return {
    title: (t.priority === "urgent" ? "⚠️ " : "") + "🛠️ T-" + t.num + " · " + w.newTask + " · " + sec + pr,
    body: where + (desc ? " — " + (desc.length > 120 ? desc.slice(0, 117) + "…" : desc) : ""),
  };
}

/**
 * Lock-screen alert to every phone of the section's people that allowed alerts on the E3 page,
 * each in the language that phone's E3 page is set to. Technicians with no phone on that list yet
 * still get it on their older (HR list) phone, with the title in all three languages.
 * Returns how many phones got it.
 */
async function alertSection(section: Section, t: Row): Promise<number> {
  try {
    const data = { type: "e3m_task", deptPage: "e3-maintenance.html", issueId: String(t.id) };
    const people = await sectionPeople(section);
    if (!people.length) return 0;
    const names = people.map((p) => p.username);
    let phones: Row[];
    try {
      phones = await selectAllRows<Row>("e3m_push_tokens", {
        columns: "endpoint,username,subscription,lang",
        filter: (q) => q.in("username", names),
      });
    } catch (_e) {
      // Language column not added yet: everyone gets English.
      phones = await selectAllRows<Row>("e3m_push_tokens", {
        columns: "endpoint,username,subscription",
        filter: (q) => q.in("username", names),
      });
    }
    let sent = 0;
    const withPhone = new Set<string>();
    for (const ph of phones) {
      withPhone.add(String(ph.username));
      const lang = (["en", "ckb", "ar"].includes(String(ph.lang)) ? String(ph.lang) : "en") as AlertLang;
      const msg = alertText(t, lang);
      try {
        if (await sendWebPush_(String(ph.subscription), JSON.stringify({ ...data, title: msg.title, body: msg.body }))) sent++;
      } catch (e) {
        // 404 / 410: the phone's address is gone (uninstalled, browser data cleared): forget it.
        const code = Number((e as { statusCode?: number })?.statusCode) || 0;
        if (code === 404 || code === 410) {
          await sb().from("e3m_push_tokens").delete().eq("endpoint", String(ph.endpoint));
        }
      }
    }
    // Technicians who allowed alerts before this list existed: their phone is on the older list.
    const older = people.filter((p) => !p.admin && !withPhone.has(p.username)).map((p) => p.username);
    if (older.length) {
      const en = alertText(t, "en");
      const title = en.title.replace(" · " + E3M_WORDS.en.newTask, " · New task · ئەرکی نوێ · مهمة جديدة");
      sent += await notifyUsers_(older, title, en.body, data);
    }
    return sent;
  } catch (_e) {
    return 0; // a missed alert must not undo the task
  }
}

/** Phone: the technician closes a task with at least one photo. Closes its problem too. */
export async function handleCompleteE3mTask(body: Body, auth: AuthOk) {
  const id = str(body.id, 80);
  const { data: t, error: e1 } = await sb().from("e3m_tasks").select("*").eq("id", id).is("deleted_at", null)
    .maybeSingle();
  if (e1) throw e1;
  if (!t) return fail("Task not found.", "not_found");
  if (!mySections(auth).includes(t.section as Section)) return fail("This task is for another section.");
  if (t.status !== "open") return fail("This task is not open any more.", "bad_input");
  const photos = photoList(body.photos);
  if (!photos.length) return fail("Take a photo of the finished work.", "bad_input");
  const now = new Date().toISOString();
  const { data, error } = await sb().from("e3m_tasks").update({
    status: "done", done_by: auth.username, done_at: now, done_note: str(body.note, 2000), done_voice: voiceUrl(body.voice), done_photos: photos,
    updated_by: auth.username, updated_at: now,
  }).eq("id", id).eq("status", "open").select("*").maybeSingle();
  if (error) throw error;
  if (!data) return fail("This task is not open any more.", "bad_input");
  if (t.problem_id) {
    const { error: e2 } = await sb().from("e3m_problems").update({
      status: "fixed", fixed_at: now, fixed_by: auth.username, fixed_how: "task", updated_at: now,
    }).eq("id", t.problem_id).eq("status", "open");
    if (e2) throw e2;
  }
  return { ok: true, success: true, task: taskToApi(data as Row) };
}

/** Portal: reopen (done/cancelled → open), cancel (open → cancelled) or delete a task. */
export async function handleSetE3mTaskStatus(body: Body, auth: AuthOk) {
  if (portalLevel(auth) !== "write") return fail("You can view E3 Maintenance but not change tasks.");
  const id = str(body.id, 80);
  const what = str(body.status, 20);
  const now = new Date().toISOString();
  let problemToReopen = "";
  let patch: Row;
  if (what === "open") {
    patch = { status: "open", done_by: "", done_at: null, done_note: "", done_voice: "", done_photos: [] };
    const { data: task, error: taskErr } = await sb().from("e3m_tasks").select("id,problem_id")
      .eq("id", id).is("deleted_at", null).maybeSingle();
    if (taskErr) throw taskErr;
    if (!task) return fail("Task not found.", "not_found");
    if (task.problem_id) {
      const { data: problem, error: problemErr } = await sb().from("e3m_problems")
        .select("id,status,task_id,fixed_how,deleted_at")
        .eq("id", task.problem_id).maybeSingle();
      if (problemErr) throw problemErr;
      if (problem && !problem.deleted_at) {
        const linkedTask = String(problem.task_id || "");
        const canOwnProblem = !linkedTask || linkedTask === id;
        const canReopenProblem = problem.status === "open" ||
          (problem.status === "fixed" && problem.fixed_how === "task");
        if (!canOwnProblem || !canReopenProblem) {
          return fail("This problem was changed after the task was closed. Refresh before reopening it.", "bad_input");
        }
        problemToReopen = String(problem.id || "");
      }
    }
  } else if (what === "cancelled") {
    patch = { status: "cancelled" };
  } else if (what === "deleted") {
    if (!isAdmin(auth)) return fail("Only an admin can delete a task.");
    patch = { deleted_at: now, deleted_by: auth.username };
  } else {
    return fail("Unknown status.", "bad_input");
  }
  const { data, error } = await sb().from("e3m_tasks").update({ ...patch, updated_by: auth.username, updated_at: now })
    .eq("id", id).is("deleted_at", null).select("*").maybeSingle();
  if (error) throw error;
  if (!data) return fail("Task not found.", "not_found");
  if (what === "open" && problemToReopen) {
    const { error: e3 } = await sb().from("e3m_problems").update({
      status: "open", task_id: id, fixed_at: null, fixed_by: "", fixed_how: "", updated_at: now,
    }).eq("id", problemToReopen).is("deleted_at", null);
    if (e3) throw e3;
  }
  if (what !== "open" && data.problem_id) {
    // The problem is still not fixed: free it so a new task can be sent.
    await sb().from("e3m_problems").update({ task_id: null, updated_at: now }).eq("id", data.problem_id)
      .eq("status", "open");
  }
  return { ok: true, success: true, task: taskToApi(data as Row) };
}

/* ---------------------------------------------------------------------------------------------------------
 * Admin: recycle bin. Deleted checklists, problems and tasks (deleted_at set) can be restored or removed for good.
 * ------------------------------------------------------------------------------------------------------- */
const BIN_TABLES: Record<string, string> = { check: "e3m_checks", problem: "e3m_problems", task: "e3m_tasks" };

export async function handleGetE3mBin(_body: Body, auth: AuthOk) {
  if (!isAdmin(auth)) return fail("Only an admin can open the recycle bin.");
  const deleted = (q: any) => q.not("deleted_at", "is", null).order("deleted_at", { ascending: false });
  const [checks, problems, tasks] = await Promise.all([
    selectAllRows<Row>("e3m_checks", { filter: deleted }),
    selectAllRows<Row>("e3m_problems", { filter: deleted }),
    selectAllRows<Row>("e3m_tasks", { filter: deleted }),
  ]);
  const when = (r: Row) => ({ deletedAt: iso(r.deleted_at), deletedBy: String(r.deleted_by || "") });
  return {
    ok: true,
    success: true,
    checks: checks.map((r) => ({ ...checkToApi(r), ...when(r) })),
    problems: problems.map((r) => ({ ...problemToApi(r), ...when(r) })),
    tasks: tasks.map((r) => ({ ...taskToApi(r), ...when(r) })),
  };
}

/** body.kind = check | problem | task, body.id. */
export async function handleRestoreE3mItem(body: Body, auth: AuthOk) {
  if (!isAdmin(auth)) return fail("Only an admin can restore.");
  const table = BIN_TABLES[str(body.kind, 10)];
  if (!table) return fail("Unknown item.", "bad_input");
  const { data, error } = await sb().from(table).update({ deleted_at: null, deleted_by: "" })
    .eq("id", str(body.id, 80)).not("deleted_at", "is", null).select("id").maybeSingle();
  if (error) {
    if (String(error.code || "") === "23505") {
      return fail("That floor (or mechanical day) was filled again after this checklist was deleted. Delete the newer one first if this one should come back.", "conflict");
    }
    throw error;
  }
  if (!data) return fail("Not found in the recycle bin.", "not_found");
  return { ok: true, success: true };
}

export async function handlePurgeE3mItem(body: Body, auth: AuthOk) {
  if (!isAdmin(auth)) return fail("Only an admin can delete for good.");
  const kind = str(body.kind, 10);
  const table = BIN_TABLES[kind];
  if (!table) return fail("Unknown item.", "bad_input");
  const id = str(body.id, 80);
  if (kind === "problem") {
    // Tasks sent from this problem stay; they just lose the link.
    await sb().from("e3m_tasks").update({ problem_id: null }).eq("problem_id", id);
  }
  if (kind === "task") {
    await sb().from("e3m_problems").update({ task_id: null }).eq("task_id", id);
  }
  const { data, error } = await sb().from(table).delete().eq("id", id).not("deleted_at", "is", null).select("id");
  if (error) throw error;
  if (!data || !data.length) return fail("Not found in the recycle bin.", "not_found");
  return { ok: true, success: true };
}
