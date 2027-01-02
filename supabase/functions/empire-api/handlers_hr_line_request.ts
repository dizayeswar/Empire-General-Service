/* ---------- Leave requests made by line managers — 2026-12-30 ----------
 * A line manager asks for leave for one of their own employees. The HR-F-06 paper is filled from the
 * Employees list and carries the manager's e-signature (Line Manager box). It waits for HR as "pending_hr":
 *   HR approves → pending_director (the manager does not sign again), then the normal director step.
 *   HR rejects  → rejected, with the reason in the paper's HR comment.
 * Anyone who works on the leave page (line manager, Employee access, HR staff) can also ask for their OWN leave: the e-signature goes in the Employee box, and when HR approves,
 * it goes to the director. A line manager's own paper never needs another line manager. An employee whose Employees
 * list entry has a line manager still gets that manager's signature first, like the papers HR makes.
 * A pending_hr paper is kept out of the normal lists (handleGetHrLeaveRequests) until HR approves it, so the old
 * "confirm / assign line manager" buttons can never act on it. Days left change only at the director's confirm.
 * E2 only for now. On a paper for an employee the Employee box stays empty. */

import { AuthOk, getUser } from "./auth.ts";
import { isoNow, sb } from "./db.ts";
import { notifyUsers_ } from "./fcm.ts";
import { companiesForUser, currentCompany } from "./company.ts";
import { isAdminAccount, moduleLevel, normalizeRole, normalizeWorkerId, parseModuleAccess } from "./helpers.ts";
import {
  entitlementsJson,
  findPersonForAccount,
  grantHrLineAccess,
  leaveDaysProblem,
  type HrPerson,
  LEAVE_TYPES,
  nextLeaveNo,
  parseEntitlements,
  readHrEmployees,
  resolveAssignee,
  rowToApi,
} from "./handlers_hr.ts";
import { leaveAmountText, withDayWord } from "./hr_leave_amount.ts";

const TABLE = "hr_leave_requests";
const PAGE = "hr-leave.html";
/** created_by of these papers: not a plain username, because "created by me" means "my own leave" elsewhere. */
const BY_SUFFIX = " (line request)";
const COLS = "id,num,emp_name,emp_code,emp_department,emp_division,emp_job_title,start_date,end_date,days_out," +
  "leave_type,leave_other,line_manager_name,line_manager_signed_at,line_manager_status,director_name," +
  "director_signed_at,director_status,hr_comment,status,created_by,created_at,updated_at";

function isStaff(auth: AuthOk): boolean {
  return normalizeRole(auth.role) === "admin" || moduleLevel(auth.moduleAccess, "hr") === "write";
}
function isLine(auth: AuthOk): boolean {
  return moduleLevel(auth.moduleAccess, "hr_line") !== "none";
}
/** Own leave: line managers, HR staff and accounts with Employee access (the ones that stamp the Employee box). */
function canAskOwn(auth: AuthOk): boolean {
  return isLine(auth) || isStaff(auth) || moduleLevel(auth.moduleAccess, "hr_emp") === "write";
}
function fail(error: string, message: string) {
  return { ok: false, success: false, error, message };
}
function cleanText(raw: unknown, max: number): string {
  return String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}
function teamOf(people: HrPerson[], me: HrPerson | null): HrPerson[] {
  if (!me) return [];
  return people
    .filter((p) => p.active && p.route === "line" && p.managerCode === me.code && p.code !== me.code)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Who signs as line manager after HR approves an own-leave paper; null = straight to the director. */
function nextManager(people: HrPerson[], r: Record<string, unknown>): HrPerson | null {
  const req = (parseEntitlements(r.entitlements) as Record<string, unknown>).__lineReq as Record<string, unknown> | undefined;
  if (!isOwn(r) || req?.direct === true) return null;
  const code = r.emp_code;
  const p = people.find((x) => x.active && x.code === String(code || ""));
  if (!p || p.route !== "line") return null;
  return people.find((x) => x.active && x.code === p.managerCode && x.code !== p.code) || null;
}
/** A request for the person's own leave. */
function isOwn(r: Record<string, unknown>): boolean {
  return ((parseEntitlements(r.entitlements) as Record<string, unknown>).__lineReq as Record<string, unknown> | undefined)?.self === true;
}
const forPage = (p: HrPerson) => ({ code: p.code, name: p.name, job: p.job, department: p.department, daysBalance: p.daysBalance });

/** HR staff of this company (admins only when nobody else has the HR role). */
async function hrUsernames(): Promise<string[]> {
  const { data, error } = await sb().from("users").select("username,role,module_access,companies");
  if (error) throw error;
  const company = currentCompany();
  const here = (data || []).filter((u) => companiesForUser(u.companies, u.role, u.module_access).includes(company));
  const isAdmin = (u: Record<string, unknown>) => isAdminAccount(u.role, u.module_access);
  const staff = here.filter((u) => !isAdmin(u) && parseModuleAccess(u.module_access).hr === "write");
  return (staff.length ? staff : here.filter(isAdmin)).map((u) => normalizeWorkerId(u.username)).filter(Boolean);
}

async function alertTo(to: string[], title: string, row: Record<string, unknown>, event: string) {
  try {
    await notifyUsers_(to, title, String(row.emp_name || "") + " — " + String(row.leave_type || "Leave"), {
      // Same type as the other leave alerts: the phone's service worker shows only the types it knows.
      type: "hr_assign",
      event,
      deptPage: PAGE,
      issueId: String(row.id || ""),
    });
  } catch (_e) { /* a missed alert must not undo the request */ }
}

export async function handleListHrLineRequests(_body: Record<string, unknown>, auth: AuthOk) {
  const staff = isStaff(auth);
  const line = isLine(auth);
  if (!canAskOwn(auth)) return fail("not_allowed", "Not allowed.");
  if (currentCompany() !== "E2") {
    return { ok: true, success: true, enabled: false, isStaff: staff, isLine: line, canRequest: false, people: [], mine: [], waiting: [] };
  }
  const me = normalizeWorkerId(auth.username);
  const people = await readHrEmployees();
  const person = findPersonForAccount(people, auth.username);
  // HR staff who are not on the Employees list only approve.
  const canRequest = !staff || line || !!person;

  let mine: Record<string, unknown>[] = [];
  let hasSignature = true;
  if (canRequest) {
    const [rows, account] = await Promise.all([
      sb().from(TABLE).select(COLS).eq("company", currentCompany()).eq("created_by", me + BY_SUFFIX)
        .order("num", { ascending: false }).limit(100),
      getUser(auth.username),
    ]);
    if (rows.error) throw rows.error;
    mine = (rows.data || []) as unknown as Record<string, unknown>[];
    hasSignature = !!String(account?.signature || "").trim();
  }
  let waiting: Record<string, unknown>[] = [];
  if (staff) {
    // Full rows: HR sees the filled paper with the manager's signature on it.
    const { data, error } = await sb().from(TABLE).select("*").eq("company", currentCompany())
      .eq("status", "pending_hr").order("num", { ascending: true }).limit(200);
    if (error) throw error;
    waiting = (data || []) as Record<string, unknown>[];
  }
  return {
    ok: true,
    success: true,
    enabled: true,
    isStaff: staff,
    isLine: line,
    canRequest,
    onList: !canRequest || !!person,
    hasSignature,
    leaveTypes: LEAVE_TYPES,
    self: person && person.active ? forPage(person) : null,
    people: line ? teamOf(people, person).map(forPage) : [],
    mine: mine.map((r) => rowToApi(r, { slim: true })),
    waiting: waiting.map((r) => ({
      ...rowToApi({ ...r, days_out: withDayWord(r.days_out) }),
      // Own leave of someone who has a line manager: that manager signs after HR, then the director.
      nextLine: nextManager(people, r)?.name || "",
    })),
  };
}

export async function handleAddHrLineRequest(body: Record<string, unknown>, auth: AuthOk) {
  if (!canAskOwn(auth)) return fail("not_allowed", "This account cannot request leave.");
  if (currentCompany() !== "E2") return fail("wrong_company", "Leave requests from this page are only for E2 for now.");

  const leaveType = LEAVE_TYPES.find((t) => t === String(body.leaveType || ""));
  if (!leaveType) return fail("bad_type", "Choose the type of leave.");
  const leaveOther = leaveType === "Other" ? cleanText(body.leaveOther, 80) : "";
  if (leaveType === "Other" && !leaveOther) return fail("bad_other", "Write what kind of leave it is.");
  const amount = leaveAmountText(body);
  if (!amount.ok) return fail(amount.error, amount.message);

  const people = await readHrEmployees();
  const person = findPersonForAccount(people, auth.username);
  if (!person) return fail("not_on_list", "Your login is not on the Employees list. Ask HR.");
  const code = cleanText(body.empCode, 40);
  const own = person.active && code === person.code;
  const emp = own ? person : isLine(auth) ? teamOf(people, person).find((p) => p.code === code) : undefined;
  if (!emp) {
    return isLine(auth)
      ? fail("not_your_team", "You can request leave only for yourself and your own employees.")
      : fail("only_own", "You can request only your own leave.");
  }

  const me = normalizeWorkerId(auth.username);
  const account = await getUser(auth.username);
  const signature = String(account?.signature || "").trim();
  if (!signature) {
    return fail("missing_signature", "Your e-signature is not on this account yet. Ask admin to upload it on Users.");
  }

  // The page sends one id per form, so a double tap or a retry never makes two papers.
  const id = "hrlr-" + (/^[0-9a-z-]{8,60}$/i.test(String(body.requestId || "")) ? String(body.requestId) : crypto.randomUUID());
  const { data: ex, error: exErr } = await sb().from(TABLE).select("*").eq("id", id).maybeSingle();
  if (exErr) throw exErr;
  if (ex) {
    if (String(ex.created_by || "") !== me + BY_SUFFIX) return fail("not_allowed", "Not allowed.");
    return { ok: true, success: true, id, row: rowToApi(ex, { slim: true }), deduped: true };
  }

  const now = isoNow();
  const row: Record<string, unknown> = {
    id,
    num: await nextLeaveNo(),
    company: currentCompany(),
    emp_name: emp.name,
    emp_code: emp.code,
    emp_department: emp.department,
    emp_division: emp.section,
    emp_job_title: emp.job,
    start_date: amount.start,
    end_date: amount.end,
    days_out: amount.text,
    leave_type: leaveType,
    leave_other: leaveOther,
    ...(own ? { emp_signed_at: now.slice(0, 10) } : {
      line_manager_name: person.name,
      line_manager_signed_at: now.slice(0, 10),
      line_manager_status: "approved",
    }),
    entitlements: entitlementsJson({
      ...(own ? { __sigs: { emp: signature }, __signers: { emp: me } } : {
        __sigs: { line: signature },
        __signers: { line: me },
        __assign: { username: me, name: person.name },
      }),
      __lineReq: { by: me, name: person.name, at: now, self: own, direct: own && isLine(auth) },
      __daysCharged: false,
    }),
    status: "pending_hr",
    created_by: me + BY_SUFFIX,
    created_at: now,
    updated_at: now,
  };
  const { error } = await sb().from(TABLE).insert(row);
  if (error) throw error;
  let to: string[] = [];
  try { to = (await hrUsernames()).filter((u) => u !== me); } catch (_e) { /* alert only */ }
  await alertTo(to, "Leave request from " + person.name, row, "line_request");
  return { ok: true, success: true, id, row: rowToApi(row, { slim: true }) };
}

export async function handleDecideHrLineRequest(body: Record<string, unknown>, auth: AuthOk) {
  if (!isStaff(auth)) return fail("not_allowed", "Only HR can approve or reject this request.");
  const decision = String(body.decision || "");
  if (decision !== "approve" && decision !== "reject") return fail("bad_decision", "Approve or reject.");
  const reason = cleanText(body.reason, 300);
  if (decision === "reject" && !reason) return fail("missing_reason", "Write why you reject it.");
  const id = String(body.id || "").trim();
  const { data: ex, error: exErr } = await sb().from(TABLE).select("*")
    .eq("id", id).eq("company", currentCompany()).maybeSingle();
  if (exErr) throw exErr;
  if (!ex) return fail("not_found", "This leave request was not found.");
  if (ex.status !== "pending_hr") return fail("bad_status", "This leave request was already decided.");

  const me = normalizeWorkerId(auth.username);
  const now = isoNow();
  const ents = parseEntitlements(ex.entitlements) as Record<string, unknown>;
  ents.__hrReview = { by: me, at: now, decision };
  let status = decision === "approve" ? "pending_director" : "rejected";
  let manager = { username: "", name: "" };
  const people = decision === "approve" ? await readHrEmployees() : [];
  const problem = decision === "approve" ? leaveDaysProblem(ex, people) : "";
  if (problem) return fail("days_problem", problem + " Then approve it again.");
  if (decision === "approve" && isOwn(ex)) {
    const mgr = nextManager(people, ex);
    if (mgr) {
      const to = await resolveAssignee({ lineManagerName: mgr.name });
      if (!to.ok) return fail("missing_assignee", to.message);
      manager = { username: to.username, name: to.name };
      status = "pending_line";
      ents.__assign = manager;
    } else ents.__assign = { skipLine: true };
  }
  const patch: Record<string, unknown> = {
    status,
    entitlements: entitlementsJson(ents),
    updated_at: now,
  };
  if (manager.username) Object.assign(patch, { line_manager_name: manager.name, line_manager_signed_at: "", line_manager_status: "" });
  if (decision === "reject") patch.hr_comment = reason;
  else patch.days_out = withDayWord(ex.days_out);
  // Only the first decision wins (two people, two taps).
  const { data, error } = await sb().from(TABLE).update(patch).eq("id", id).eq("status", "pending_hr").select("*");
  if (error) throw error;
  const saved = (data || [])[0] as Record<string, unknown> | undefined;
  if (!saved) return fail("bad_status", "This leave request was already decided.");
  if (manager.username) {
    try { await grantHrLineAccess(manager.username); } catch (_e) { /* the account may not exist yet */ }
    await alertTo([manager.username], "Leave paper assigned", saved, "line_assigned");
  }
  const by = normalizeWorkerId((ents.__lineReq as Record<string, unknown> | undefined)?.by);
  await alertTo(
    [by].filter((u) => u && u !== me),
    decision === "approve" ? "HR approved the leave request" : "HR rejected the leave request",
    saved,
    decision === "approve" ? "hr_approved" : "hr_rejected",
  );
  return { ok: true, success: true, id, row: rowToApi(saved, { slim: true }) };
}
