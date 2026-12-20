/* ---------- HR Bonus requests — 2026-12-06 ----------
 * A line manager asks for a bonus for one of their own employees; HR staff can ask for anyone.
 * Amount + currency (IQD or USD) + optional reason. The request goes to the director, who approves it,
 * rejects it, or changes the amount and approves. The director's decision is final.
 * Table: hr_bonus_requests (SQL 20261206). E2 and E3 are kept apart by the company column.
 * Runs inside the company like every HR action (index.ts HR_ACTIONS). No leave-paper code is touched.
 * 2026-12-20: HR staff / admin mark an approved bonus as done (paid) → Done folder; Move back undoes it (SQL 20261220). */

import { AuthOk } from "./auth.ts";
import { isoNow, sb, selectAllRows, trashRows } from "./db.ts";
import { notifyUsers_ } from "./fcm.ts";
import { companiesForUser, currentCompany } from "./company.ts";
import { isAdminAccount, moduleLevel, normalizeRole, normalizeWorkerId, parseModuleAccess } from "./helpers.ts";
import { findPersonForAccount, type HrPerson, readHrEmployees } from "./handlers_hr.ts";

const TABLE = "hr_bonus_requests";
const CURRENCIES = ["IQD", "USD"] as const;
const MAX_AMOUNT = 1_000_000_000;
const PAGE = "hr-leave.html#bonus";

type BonusRow = {
  id: string;
  num: number;
  company: string;
  emp_code: string;
  emp_name: string;
  emp_job: string;
  emp_department: string;
  amount_requested: number | string;
  amount_approved: number | string | null;
  currency: string;
  reason: string;
  status: string;
  requested_by: string;
  requested_by_name: string;
  requested_as: string;
  director_by: string;
  director_name: string;
  director_note: string;
  decided_at: string | null;
  done_at?: string | null;
  done_by?: string;
  done_by_name?: string;
  created_at: string;
  updated_at: string;
};

function isStaff(auth: AuthOk): boolean {
  if (normalizeRole(auth.role) === "admin") return true;
  return moduleLevel(auth.moduleAccess, "hr") === "write";
}
function isDirector(auth: AuthOk): boolean {
  return moduleLevel(auth.moduleAccess, "hr_director") !== "none";
}
/** Mark done (paid) / move back: HR staff and admins. */
function canMarkDone(auth: AuthOk): boolean {
  return isStaff(auth) || isAdminAccount(auth.role, auth.moduleAccess);
}
function isLine(auth: AuthOk): boolean {
  return moduleLevel(auth.moduleAccess, "hr_line") !== "none";
}

function denied(message = "Not allowed.") {
  return { ok: false, success: false, error: "not_allowed", message };
}

function cleanText(raw: unknown, max: number): string {
  return String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function cleanCurrency(raw: unknown): string {
  const s = String(raw || "").trim().toUpperCase();
  return (CURRENCIES as readonly string[]).includes(s) ? s : "";
}

/** Amount from the phone: "250,000" / "250000" / "150.5". IQD has no fils, so it is whole. */
function cleanAmount(raw: unknown, currency: string): number | null {
  const s = String(raw ?? "").replace(/[,\s]/g, "").trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  let n = Number(s);
  if (!Number.isFinite(n) || n <= 0 || n > MAX_AMOUNT) return null;
  if (currency === "IQD") n = Math.round(n);
  else n = Math.round(n * 100) / 100;
  return n > 0 ? n : null;
}

function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function rowToApi(r: BonusRow, me: string) {
  return {
    id: r.id,
    no: "B-" + String(r.num || 0).padStart(3, "0"),
    empCode: r.emp_code,
    empName: r.emp_name,
    empJob: r.emp_job,
    empDepartment: r.emp_department,
    amountRequested: num(r.amount_requested),
    amountApproved: num(r.amount_approved),
    currency: r.currency,
    reason: r.reason,
    status: r.status,
    requestedBy: r.requested_by,
    requestedByName: r.requested_by_name,
    requestedAs: r.requested_as,
    directorName: r.director_name,
    directorNote: r.director_note,
    decidedAt: r.decided_at || "",
    doneAt: r.done_at || "",
    doneByName: r.done_by_name || r.done_by || "",
    createdAt: r.created_at,
    mine: normalizeWorkerId(r.requested_by) === me,
  };
}

/** Who this account may ask a bonus for: HR staff = every active employee; line manager = own team. */
function requestablePeople(auth: AuthOk, people: HrPerson[], me: HrPerson | null): HrPerson[] {
  const active = people.filter((p) => p.active);
  if (isStaff(auth)) return active;
  if (isLine(auth) && me) {
    return active.filter((p) => p.route === "line" && p.managerCode === me.code && p.code !== me.code);
  }
  return [];
}

async function nextBonusNo(): Promise<number> {
  const { data, error } = await sb().from(TABLE).select("num")
    .eq("company", currentCompany()).order("num", { ascending: false }).limit(1);
  if (error) throw error;
  return (Number(data?.[0]?.num || 0) || 0) + 1;
}

/** Accounts that hold the director role (hr_director) in this company. */
async function directorUsernames(): Promise<string[]> {
  const { data, error } = await sb().from("users").select("username,role,module_access,companies");
  if (error) throw error;
  const company = currentCompany();
  return (data || [])
    .filter((u) => parseModuleAccess(u.module_access).hr_director !== "none")
    .filter((u) => companiesForUser(u.companies, u.role, u.module_access).includes(company))
    .map((u) => normalizeWorkerId(u.username))
    .filter(Boolean);
}

function fmtMoney(n: number | null, currency: string): string {
  if (n == null) return "";
  const whole = currency === "IQD" ? Math.round(n) : n;
  const s = whole.toLocaleString("en-US", { maximumFractionDigits: currency === "IQD" ? 0 : 2 });
  return currency === "USD" ? "$" + s : s + " IQD";
}

async function getRow(id: string): Promise<BonusRow | null> {
  if (!id) return null;
  const { data, error } = await sb().from(TABLE).select("*").eq("id", id).eq("company", currentCompany()).maybeSingle();
  if (error) throw error;
  return (data as BonusRow) || null;
}

export async function handleListHrBonus(_body: Record<string, unknown>, auth: AuthOk) {
  const staff = isStaff(auth);
  const director = isDirector(auth);
  const line = isLine(auth);
  if (!staff && !director && !line) return denied();
  const me = normalizeWorkerId(auth.username);
  const people = await readHrEmployees();
  const person = findPersonForAccount(people, auth.username);
  const canAsk = requestablePeople(auth, people, person);
  const teamCodes = new Set(canAsk.map((p) => p.code));

  const rows = await selectAllRows<BonusRow>(TABLE, {
    filter: (q) => q.eq("company", currentCompany()).order("created_at", { ascending: false }),
  });
  // HR staff and the director see every request; a line manager sees the ones they sent
  // and any request for one of their own employees.
  const visible = (staff || director)
    ? rows
    : rows.filter((r) => normalizeWorkerId(r.requested_by) === me || teamCodes.has(r.emp_code));

  let message = "";
  if (!staff && line && !person) {
    message = "Your login is not on the Employees list, so your employees cannot be shown.";
  }
  return {
    ok: true,
    success: true,
    canRequest: staff || line,
    canDecide: director,
    isStaff: staff,
    canDelete: isAdminAccount(auth.role, auth.moduleAccess),
    canMarkDone: canMarkDone(auth),
    message,
    currencies: CURRENCIES,
    people: canAsk
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => ({ code: p.code, name: p.name, job: p.job, department: p.department, section: p.section })),
    rows: visible.map((r) => rowToApi(r, me)),
  };
}

export async function handleAddHrBonus(body: Record<string, unknown>, auth: AuthOk) {
  const staff = isStaff(auth);
  if (!staff && !isLine(auth)) return denied("Only line managers and HR can ask for a bonus.");
  const currency = cleanCurrency(body.currency);
  if (!currency) return { ok: false, success: false, error: "bad_currency", message: "Choose IQD or USD." };
  const amount = cleanAmount(body.amount, currency);
  if (amount == null) return { ok: false, success: false, error: "bad_amount", message: "Type a bonus amount greater than 0." };
  const code = cleanText(body.empCode, 40);
  if (!code) return { ok: false, success: false, error: "missing_employee", message: "Choose an employee." };

  const people = await readHrEmployees();
  const person = findPersonForAccount(people, auth.username);
  const emp = requestablePeople(auth, people, person).find((p) => p.code === code);
  if (!emp) {
    return denied(staff ? "This employee is not on the Employees list." : "You can ask a bonus only for your own employees.");
  }

  const me = normalizeWorkerId(auth.username);
  const row = {
    num: await nextBonusNo(),
    company: currentCompany(),
    emp_code: emp.code,
    emp_name: emp.name,
    emp_job: emp.job,
    emp_department: emp.department,
    amount_requested: amount,
    currency,
    reason: cleanText(body.reason, 500),
    status: "pending_director",
    requested_by: me,
    requested_by_name: person ? person.name : me,
    requested_as: staff ? "hr" : "line",
    updated_at: isoNow(),
  };
  const { data, error } = await sb().from(TABLE).insert(row).select("*").single();
  if (error) throw error;
  try {
    const to = (await directorUsernames()).filter((u) => u !== me);
    await notifyUsers_(to, "Bonus request", emp.name + " — " + fmtMoney(amount, currency), {
      type: "hr_bonus",
      event: "bonus_requested",
      deptPage: PAGE,
    });
  } catch (_e) { /* a missed alert must not undo the request */ }
  return { ok: true, success: true, row: rowToApi(data as BonusRow, me) };
}

export async function handleDecideHrBonus(body: Record<string, unknown>, auth: AuthOk) {
  if (!isDirector(auth)) return denied("Only the director can approve or reject a bonus.");
  const id = cleanText(body.bonusId, 80);
  const ex = await getRow(id);
  if (!ex) return { ok: false, success: false, error: "not_found", message: "This bonus request was not found." };
  if (ex.status !== "pending_director") {
    return { ok: false, success: false, error: "bad_status", message: "This bonus request was already decided." };
  }
  const decision = String(body.decision || "").trim().toLowerCase();
  if (decision !== "approve" && decision !== "reject") {
    return { ok: false, success: false, error: "bad_decision", message: "Approve or reject." };
  }
  const me = normalizeWorkerId(auth.username);
  const people = await readHrEmployees();
  const person = findPersonForAccount(people, auth.username);
  const patch: Record<string, unknown> = {
    status: decision === "approve" ? "approved" : "rejected",
    director_by: me,
    director_name: person ? person.name : me,
    director_note: cleanText(body.note, 500),
    decided_at: isoNow(),
    updated_at: isoNow(),
  };
  if (decision === "approve") {
    const asked = num(ex.amount_requested);
    let approved = asked;
    if (body.amount != null && String(body.amount).trim() !== "") {
      approved = cleanAmount(body.amount, ex.currency);
      if (approved == null) {
        return { ok: false, success: false, error: "bad_amount", message: "Type an amount greater than 0." };
      }
    }
    patch.amount_approved = approved;
  }
  // Only the first decision wins (two taps / two phones).
  const { data, error } = await sb().from(TABLE).update(patch)
    .eq("id", ex.id).eq("company", currentCompany()).eq("status", "pending_director").select("*");
  if (error) throw error;
  const saved = (data || [])[0] as BonusRow | undefined;
  if (!saved) return { ok: false, success: false, error: "bad_status", message: "This bonus request was already decided." };
  try {
    const asked = num(saved.amount_requested);
    const got = num(saved.amount_approved);
    let title = "Bonus rejected";
    let text = saved.emp_name;
    if (saved.status === "approved") {
      const changed = asked != null && got != null && got !== asked;
      title = changed ? "Bonus approved (amount changed)" : "Bonus approved";
      text = saved.emp_name + " — " + fmtMoney(got, saved.currency);
    }
    await notifyUsers_([saved.requested_by].filter((u) => u && normalizeWorkerId(u) !== me), title, text, {
      type: "hr_bonus",
      event: "bonus_" + saved.status,
      deptPage: PAGE,
    });
  } catch (_e) { /* a missed alert must not undo the decision */ }
  return { ok: true, success: true, row: rowToApi(saved, me) };
}

/** The requester (or HR staff / admin) takes back a request the director has not decided yet. */
export async function handleCancelHrBonus(body: Record<string, unknown>, auth: AuthOk) {
  const id = cleanText(body.bonusId, 80);
  const ex = await getRow(id);
  if (!ex) return { ok: false, success: false, error: "not_found", message: "This bonus request was not found." };
  const me = normalizeWorkerId(auth.username);
  const own = normalizeWorkerId(ex.requested_by) === me;
  if (!own && !isStaff(auth) && !isAdminAccount(auth.role, auth.moduleAccess)) return denied();
  if (ex.status !== "pending_director") {
    return { ok: false, success: false, error: "bad_status", message: "The director already decided this request." };
  }
  const { data, error } = await sb().from(TABLE).update({ status: "cancelled", updated_at: isoNow() })
    .eq("id", ex.id).eq("company", currentCompany()).eq("status", "pending_director").select("*");
  if (error) throw error;
  const saved = (data || [])[0] as BonusRow | undefined;
  if (!saved) return { ok: false, success: false, error: "bad_status", message: "The director already decided this request." };
  return { ok: true, success: true, row: rowToApi(saved, me) };
}

/** Admin only (2026-12-07): remove a bonus request in any status. A copy goes to the shared trash table
 *  (source "HrBonusRequests") first, so it can be put back if it was deleted by mistake. */
export async function handleDeleteHrBonus(body: Record<string, unknown>, auth: AuthOk) {
  if (!isAdminAccount(auth.role, auth.moduleAccess)) return denied("Only an admin can delete a bonus request.");
  const id = cleanText(body.bonusId, 80);
  const ex = await getRow(id);
  if (!ex) return { ok: false, success: false, error: "not_found", message: "This bonus request was not found." };
  await trashRows("HrBonusRequests", [ex], "delete", normalizeWorkerId(auth.username));
  const { error } = await sb().from(TABLE).delete().eq("id", ex.id).eq("company", currentCompany());
  if (error) throw error;
  return { ok: true, success: true, id: ex.id };
}

/** HR staff / admin (2026-12-20): done = true → an approved bonus was paid, it moves to the Done folder.
 *  done = false → Move back (not paid yet). Only one of two taps wins. */
export async function handleDoneHrBonus(body: Record<string, unknown>, auth: AuthOk) {
  if (!canMarkDone(auth)) return denied("Only HR staff and admins can mark a bonus as done.");
  const id = cleanText(body.bonusId, 80);
  const ex = await getRow(id);
  if (!ex) return { ok: false, success: false, error: "not_found", message: "This bonus request was not found." };
  if (ex.status !== "approved") {
    return { ok: false, success: false, error: "not_approved", message: "Only an approved bonus can be marked as done." };
  }
  const done = body.done !== false && String(body.done) !== "false";
  const me = normalizeWorkerId(auth.username);
  let q;
  if (done) {
    if (ex.done_at) return { ok: false, success: false, error: "already_done", message: "This bonus is already marked as done." };
    const people = await readHrEmployees();
    const person = findPersonForAccount(people, auth.username);
    q = sb().from(TABLE).update({ done_at: isoNow(), done_by: me, done_by_name: person ? person.name : me, updated_at: isoNow() })
      .eq("id", ex.id).eq("company", currentCompany()).eq("status", "approved").is("done_at", null);
  } else {
    if (!ex.done_at) return { ok: false, success: false, error: "not_done", message: "This bonus is not in the Done folder." };
    q = sb().from(TABLE).update({ done_at: null, done_by: "", done_by_name: "", updated_at: isoNow() })
      .eq("id", ex.id).eq("company", currentCompany()).eq("status", "approved").not("done_at", "is", null);
  }
  const { data, error } = await q.select("*");
  if (error) throw error;
  const saved = (data || [])[0] as BonusRow | undefined;
  if (!saved) {
    return done
      ? { ok: false, success: false, error: "already_done", message: "This bonus is already marked as done." }
      : { ok: false, success: false, error: "not_done", message: "This bonus is not in the Done folder." };
  }
  return { ok: true, success: true, row: rowToApi(saved, me) };
}
