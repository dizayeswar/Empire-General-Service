import { AuthOk, getUser } from "./auth.ts";
import { resetPasswordOk } from "./config.ts";
import { fmtDate, isoNow, sb, selectAllRows, trashRows } from "./db.ts";
import { notifyUsers_ } from "./fcm.ts";
import { companiesForUser, companyKey, currentCompany } from "./company.ts";
import { parseSignatureRole, parseUserSignature } from "./handlers_users.ts";
import {
  deriveAccountFromModuleAccess,
  isAdminAccount,
  moduleAccessToJson,
  moduleLevel,
  normalizeRole,
  normalizeWorkerId,
  parseModuleAccess,
} from "./helpers.ts";
import { daysLeftWords, leaveDaysOf, leaveDaysOldRule, readLeaveDays, roundDays } from "./hr_leave_amount.ts";

export const LEAVE_TYPES = [
  "Lateness",
  "Annual Leave",
  "Sick leave",
  "Unpaid Leave",
  "Bereavement",
  "Marriage Leave",
  "Other",
] as const;

const STATUSES = [
  "submitted",
  "pending_line",
  "line_approved",
  "pending_director",
  "director_approved",
  "completed",
  "processed",
  "rejected",
] as const;

export const LINE_MANAGER_ROSTER = [
  "Marwan Deyab",
  "Bekhal Azeez",
  "Hoshang Ali",
  "Delan Mahdi",
  "Evan Mansour",
  "Dilan Abdulsatar",
  "Mohammed Abdulkhaliq",
  "Hersh Adnan",
  "Adnan Abdulrahman",
  "Akam Edris",
  "Kasro Khasro",
  "Abdulstar Ahmed",
  "Barzan Sherzad",
  "Karzan Jamal",
  "Kaify Mohammad",
  "Mahmood Jamal",
  "Fadhil Khasrow",
  "Aso Assad",
  "Himdad Omar",
  "Barzi Law",
  "Sangar Salah",
] as const;

function isHrStaff(auth: AuthOk): boolean {
  if (normalizeRole(auth.role) === "admin") return true;
  return moduleLevel(auth.moduleAccess, "hr") === "write";
}

function isHrDirector(auth: AuthOk): boolean {
  return moduleLevel(auth.moduleAccess, "hr_director") !== "none";
}

function isHrLine(auth: AuthOk): boolean {
  return moduleLevel(auth.moduleAccess, "hr_line") !== "none";
}

function isHrEmp(auth: AuthOk): boolean {
  return moduleLevel(auth.moduleAccess, "hr_emp") !== "none";
}

function isHrEmpWrite(auth: AuthOk): boolean {
  return moduleLevel(auth.moduleAccess, "hr_emp") === "write";
}

function isDirectorOnly(auth: AuthOk): boolean {
  return isHrDirector(auth) && !isHrStaff(auth);
}

function isLineOnly(auth: AuthOk): boolean {
  return isHrLine(auth) && !isHrStaff(auth) && !isHrDirector(auth);
}

function isHrEmpOnly(auth: AuthOk): boolean {
  return isHrEmpWrite(auth) && !isHrStaff(auth) && !isHrDirector(auth) && !isHrLine(auth);
}

function foldPersonKey(raw: unknown): string {
  return compactKey(raw)
    .replace(/muhammad|mohammed|mohammad|muhamad|mohamad|muhamed|mohamed/g, "mohd")
    .replace(/hersh/g, "herish");
}

function personWords(raw: unknown): string[] {
  return String(raw || "")
    .toLowerCase()
    .split(/\s+/)
    .map((w) => foldPersonKey(w))
    .filter(Boolean);
}

function wordsArePrefix(shorter: string[], longer: string[]): boolean {
  if (!shorter.length || shorter.length > longer.length) return false;
  for (let i = 0; i < shorter.length; i++) {
    if (shorter[i] !== longer[i]) return false;
  }
  return true;
}

function aliasMatchesName(alias: string, name: string): boolean {
  const aw = personWords(alias);
  const nw = personWords(name);
  if (!aw.length || !nw.length) return false;
  return wordsArePrefix(aw, nw) || wordsArePrefix(nw, aw);
}

/* Employee codes on accounts (users.emp_code_e3 since 2026-12-02, users.emp_code_e2 since 2026-12-05).
 * In each company an account that has that company's code IS that person: no guessing from the username.
 * Accounts without a code keep the name rules. E2 and E3 have separate employee lists, so separate columns.
 * Loaded once per HR request (cached 30 s) by loadAccountCodes(); index.ts calls it before every HR action. */
type CodeCtx = {
  byUser: Map<string, string>; // username -> code
  byCode: Map<string, string>; // compact code -> username
  nameOf: Map<string, string>; // compact code -> employee name (E3 list)
  codeByName: Map<string, string>; // folded employee name -> code ("" when two people share the name)
  at: number;
};
const ACCOUNT_CODES: Record<string, CodeCtx | null> = { E2: null, E3: null };

/** users column that holds this company's employee code. */
function empCodeColumn(): "emp_code_e2" | "emp_code_e3" {
  return currentCompany() === "E3" ? "emp_code_e3" : "emp_code_e2";
}

export async function loadAccountCodes(force = false): Promise<void> {
  const company = currentCompany();
  const col = empCodeColumn();
  const cached = ACCOUNT_CODES[company];
  if (!force && cached && Date.now() - cached.at < 30000) return;
  const ctx: CodeCtx = { byUser: new Map(), byCode: new Map(), nameOf: new Map(), codeByName: new Map(), at: Date.now() };
  try {
    const rows = await selectAllRows<Record<string, unknown>>("users", {
      columns: "username," + col,
      filter: (q) => q.neq(col, ""),
    });
    for (const r of rows) {
      const user = normalizeWorkerId(r.username);
      const code = cleanPersonText(r[col]);
      if (!user || !code) continue;
      ctx.byUser.set(user, code);
      ctx.byCode.set(compactKey(code), user);
    }
    // No coded account in this company yet: name rules only, no need to read the Employees list.
    const people = ctx.byUser.size ? await readHrEmployees() : [];
    for (const p of people.filter((x) => x.active)) {
      ctx.nameOf.set(compactKey(p.code), p.name);
      const k = foldPersonKey(p.name);
      if (!k) continue;
      ctx.codeByName.set(k, ctx.codeByName.has(k) ? "" : p.code);
    }
  } catch (_e) {
    // Column not added yet (SQL not run): behave exactly as before.
  }
  ACCOUNT_CODES[company] = ctx;
}

function codeCtx(): CodeCtx | null {
  const ctx = ACCOUNT_CODES[currentCompany()];
  if (!ctx || !ctx.byUser.size) return null;
  return ctx;
}

function codeForName(ctx: CodeCtx, name: unknown): string {
  return ctx.codeByName.get(foldPersonKey(name)) || "";
}

const ACCOUNT_PERSON_ALIASES: Record<string, string[]> = {
  muhamadlawyer: ["mohammed abdulkhaliq", "mohammed abdulkhaliq hamasharif", "101786"],
  delanapp: ["dilan abdulsatar", "dilan abdulsatar jawhar", "101447"],
  adnanblbas: ["adnan abdulrahman", "adnan abdulrahman sulaiman", "100115"],
  herish: ["hersh adnan", "herish adnan", "hersh adnan abdulrahman", "100060"],
  delanmahdi: ["delan mahdi", "delan mahdi fard", "100733"],
};

function usernameMatchesEmployee(
  username: string,
  name: string,
  extra?: { code?: unknown; job?: unknown },
): boolean {
  const ctx = codeCtx();
  if (ctx) {
    const mine = ctx.byUser.get(normalizeWorkerId(username)) || "";
    const theirs = cleanPersonText(extra?.code) || codeForName(ctx, name);
    if (mine) {
      // This account has a code: it is exactly that person.
      if (theirs) return compactKey(theirs) === compactKey(mine);
      const own = ctx.nameOf.get(compactKey(mine)) || "";
      return !!own && (foldPersonKey(own) === foldPersonKey(name) || aliasMatchesName(String(name || ""), own));
    }
    // That person has their own account (by code): no other account is them.
    if (theirs && ctx.byCode.has(compactKey(theirs))) return false;
  }
  return nameGuessMatches(username, name, extra);
}

/** The name rules: is this username that employee? Used for accounts that have no code yet. */
function nameGuessMatches(
  username: string,
  name: string,
  extra?: { code?: unknown; job?: unknown },
): boolean {
  const user = normalizeWorkerId(username);
  if (!user) return false;
  const ck = compactKey(user);
  const foldedUser = foldPersonKey(user);
  const code = compactKey(extra?.code || "");
  if (code && (ck === code || user === code)) return true;

  const nameCompact = compactKey(name);
  const nameFolded = foldPersonKey(name);
  for (const alias of (ACCOUNT_PERSON_ALIASES[user] || [])) {
    const ac = compactKey(alias);
    if (!ac) continue;
    if (code && ac === code) return true;
    if (aliasMatchesName(alias, String(name || ""))) return true;
  }

  const label = String(name || "").trim();
  if (!label) return false;
  const parts = label.toLowerCase().split(/\s+/).filter(Boolean);
  const first = parts[0] || "";
  const last = parts[parts.length - 1] || "";
  if (ck === nameCompact || foldedUser === nameFolded) return true;
  if (user === rosterSlug(label)) return true;
  if (first && last && (user === first + last || user === first + "." + last || ck === compactKey(first + last))) return true;
  if (first && last && first !== last) {
    const ff = foldPersonKey(first);
    const fl = foldPersonKey(last);
    // Username must START with the first name: "hersh.adnan.abdulrahman" is not "Adnan Abdulrahman".
    if (ff && fl && foldedUser.startsWith(ff) && foldedUser.indexOf(fl, ff.length) !== -1) return true;
  }
  if (parts.length >= 2) {
    const a = foldPersonKey(parts[0]);
    const b = foldPersonKey(parts[1]);
    if (a && b && a !== b && foldedUser.startsWith(a) && foldedUser.indexOf(b, a.length) !== -1) return true;
  }
  const job = compactKey(extra?.job || "");
  const foldedJob = foldPersonKey(extra?.job || "");
  const foldedFirst = foldPersonKey(first);
  if (foldedFirst.length >= 4 && foldedUser.startsWith(foldedFirst)) {
    const rest = foldedUser.slice(foldedFirst.length);
    if (rest && (parts.some((p) => foldPersonKey(p) === rest) || (foldedJob && rest === foldedJob) || (job && rest === job))) {
      return true;
    }
  }
  return false;
}

function employeeOwnsPaper(row: Record<string, unknown>, me: string): boolean {
  const user = normalizeWorkerId(me);
  if (!user) return false;
  const created = normalizeWorkerId(row.createdBy || row.created_by);
  if (created && created === user) return true;
  return usernameMatchesEmployee(user, String(row.empName || row.emp_name || ""), {
    code: row.empCode || row.emp_code,
    job: row.empJobTitle || row.emp_job_title,
  });
}

function canWrite(auth: AuthOk): boolean {
  if (isDirectorOnly(auth)) return false;
  if (isHrEmpOnly(auth)) return false;
  if (isLineOnly(auth) && !isHrEmpWrite(auth)) return false;
  if (normalizeRole(auth.role) === "viewer" && !isHrEmpWrite(auth)) return false;
  return isHrStaff(auth) || isHrEmpWrite(auth) || normalizeRole(auth.role) === "editor";
}

function isLockedStatus(status: unknown): boolean {
  const s = String(status || "").trim().toLowerCase();
  return s === "pending_hr" || s === "pending_line" || s === "pending_director" || s === "completed" || s === "processed" || s === "director_approved" || s === "rejected";
}

export function parseEntitlements(raw: unknown): Record<string, Record<string, string>> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, Record<string, string>>;
  }
  const s = String(raw || "").trim();
  if (!s) return {};
  try {
    const o = JSON.parse(s);
    return o && typeof o === "object" ? o : {};
  } catch {
    return {};
  }
}

export function entitlementsJson(raw: unknown): string {
  const o = parseEntitlements(raw);
  return Object.keys(o).length ? JSON.stringify(o) : "";
}

function compactKey(raw: unknown): string {
  return normalizeWorkerId(raw).replace(/[._\-\s]+/g, "");
}

function rosterSlug(name: string): string {
  return name.toLowerCase().trim().split(/\s+/).filter(Boolean).join(".");
}

function rosterEntry(raw: unknown): string {
  const want = String(raw || "").trim().toLowerCase();
  if (!want) return "";
  const compact = compactKey(want);
  const found = LINE_MANAGER_ROSTER.find((n) => {
    const low = n.toLowerCase();
    return low === want || want.startsWith(low + " ") || compactKey(n) === compact || rosterSlug(n) === normalizeWorkerId(want);
  });
  return found || "";
}

function assignFromRow(r: Record<string, unknown>): { username: string; name: string } {
  const ents = parseEntitlements(r.entitlements) as Record<string, unknown>;
  const assign = ents.__assign && typeof ents.__assign === "object" && !Array.isArray(ents.__assign)
    ? ents.__assign as Record<string, unknown>
    : {};
  if (assign.skipLine === true || assign.skip === true) {
    return { username: "", name: "" };
  }
  return {
    username: normalizeWorkerId(assign.username || r.lineManagerUser || r.line_manager_user || ""),
    name: String(assign.name || r.lineManagerName || r.line_manager_name || "").trim(),
  };
}

function uniqueRosterFirstNames(): Set<string> {
  const counts = new Map<string, number>();
  for (const n of LINE_MANAGER_ROSTER) {
    const first = String(n).toLowerCase().trim().split(/\s+/).filter(Boolean)[0] || "";
    if (!first) continue;
    counts.set(first, (counts.get(first) || 0) + 1);
  }
  const out = new Set<string>();
  for (const [first, n] of counts) {
    if (n === 1) out.add(first);
  }
  return out;
}

function matchRosterUser(
  name: string,
  users: Array<{ username: string }>,
): { username: string; name: string } {
  const label = rosterEntry(name) || String(name || "").trim();
  const ctx = codeCtx();
  if (ctx) {
    // The line manager's own account, found by their employee code (this company's list).
    const code = codeForName(ctx, label);
    const acct = code ? ctx.byCode.get(compactKey(code)) || "" : "";
    if (acct && users.some((u) => normalizeWorkerId(u.username) === acct)) return { username: acct, name: label };
  }
  const parts = label.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const first = parts[0] || "";
  const last = parts[parts.length - 1] || "";
  const compact = compactKey(label);
  const slug = rosterSlug(label);
  const uniqueFirst = uniqueRosterFirstNames();
  const scored = users.map((u) => {
    const uk = normalizeWorkerId(u.username);
    const ck = compactKey(uk);
    let score = 0;
    const foldedUk = foldPersonKey(uk);
    const foldedFirst = foldPersonKey(first);
    if (ck === compact || uk === slug || uk === first + last || uk === first + "." + last || foldedUk === foldPersonKey(label)) score = 5;
    else if (first && last && first !== last && ck.startsWith(compactKey(first)) && ck.indexOf(compactKey(last), compactKey(first).length) !== -1) score = 4;
    else if (usernameMatchesEmployee(uk, label)) score = 4;
    else if (first && uniqueFirst.has(first) && (uk.startsWith(first) || (foldedFirst.length >= 4 && foldedUk.startsWith(foldedFirst))) && uk !== first) score = 3;
    else if (uk === first) score = 2;
    return { username: uk, score };
  }).filter((x) => x.score && x.username);
  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];
  if (best && (best.score >= 4 || scored.filter((x) => x.score === best.score).length === 1)) {
    return { username: best.username, name: label };
  }
  return { username: slug, name: label };
}

function paperAssignedToUser(row: Record<string, unknown>, me: string): boolean {
  const user = normalizeWorkerId(me);
  if (!user) return false;
  if (normalizeWorkerId(row.lineManagerUser || row.line_manager_user) === user) return true;
  const assign = assignFromRow(row);
  if (normalizeWorkerId(assign.username) === user) return true;
  const name = assign.name || String(row.lineManagerName || row.line_manager_name || "");
  return usernameMatchesEmployee(user, name);
}

function stampMap(row: Record<string, unknown>): Record<string, string> {
  const ents = parseEntitlements(row.entitlements) as Record<string, unknown>;
  const sigs = ents.__sigs;
  if (sigs && typeof sigs === "object" && !Array.isArray(sigs)) return sigs as Record<string, string>;
  return {};
}

function signerMap(row: Record<string, unknown>): Record<string, string> {
  const ents = parseEntitlements(row.entitlements) as Record<string, unknown>;
  const raw = ents.__signers;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const s = raw as Record<string, unknown>;
  return {
    emp: normalizeWorkerId(s.emp),
    line: normalizeWorkerId(s.line),
    director: normalizeWorkerId(s.director),
  };
}

function setSignerSlot(ents: Record<string, unknown>, slot: string, username: string) {
  const prev = ents.__signers && typeof ents.__signers === "object" && !Array.isArray(ents.__signers)
    ? { ...(ents.__signers as Record<string, string>) }
    : {};
  const user = normalizeWorkerId(username);
  if (user) prev[slot] = user;
  ents.__signers = prev;
}

function hasEmpStamp(row: Record<string, unknown>): boolean {
  const sigs = stampMap(row);
  return !!(String(sigs.emp || "").trim() || String(row.empSignedAt || row.emp_signed_at || "").trim());
}

function empSigRole(raw: unknown): string {
  const s = String(raw || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "employee") return "emp";
  if (s === "line_manager" || s === "manager") return "line";
  if (s === "human_resources") return "hr";
  return s;
}

function needsEmployeeBoxStamp(raw: Record<string, unknown>, directorCodes: Set<string>): boolean {
  if (String(stampMap(raw).emp || "").trim()) return false;
  if (hasLineStamp(raw)) return false;
  if (paperSkipsLine(raw)) return true;
  const code = String(raw.emp_code || "").trim();
  if (code && directorCodes.has(code)) return true;
  if (String(raw.status || "").trim().toLowerCase() !== "pending_director") return false;
  return !String(raw.line_manager_name || raw.lineManagerName || "").trim();
}

function sigRoleRank(role: string): number {
  if (role === "emp") return 0;
  if (!role) return 1;
  if (role === "line") return 2;
  return 3;
}

async function loadEmployeeSigAccounts(): Promise<Array<{ username: string; signatureRole: string }>> {
  const full = await sb().from("users").select("username,signature_role");
  const missingRole = full.error && String(full.error.message || "").toLowerCase().includes("signature_role");
  const data = missingRole
    ? (await sb().from("users").select("username")).data
    : full.data;
  if (full.error && !missingRole) throw full.error;
  return (data || []).map((row) => ({
    username: normalizeWorkerId(row.username),
    signatureRole: empSigRole((row as { signature_role?: unknown }).signature_role),
  })).filter((row) => !!row.username);
}

async function loadSignatureLibrary(): Promise<Array<{ label: string; image: string; role: string; assignedTo: string }>> {
  const { data, error } = await sb().from("ui_settings").select("settings").eq("key", "account_signatures").maybeSingle();
  if (error || !data) return [];
  const settings = data.settings && typeof data.settings === "object" ? data.settings as Record<string, unknown> : {};
  const items = Array.isArray(settings.items) ? settings.items : [];
  return items.map((it) => {
    const row = it && typeof it === "object" ? it as Record<string, unknown> : {};
    return {
      label: String(row.label || row.name || "").trim(),
      image: String(row.image || "").trim(),
      role: empSigRole(row.role),
      assignedTo: normalizeWorkerId(row.assignedTo || row.assigned_to || ""),
    };
  }).filter((item) => !!item.image);
}

async function employeeAccountStamp(
  name: string,
  code: string,
  accounts?: Array<{ username: string; signatureRole: string }>,
  sigCache?: Map<string, string>,
  library?: Array<{ label: string; image: string; role: string; assignedTo: string }>,
): Promise<{ username: string; signature: string } | null> {
  const list = accounts || await loadEmployeeSigAccounts();
  const hits = list.filter((account) => usernameMatchesEmployee(account.username, name, { code }));
  hits.sort((a, b) => sigRoleRank(a.signatureRole) - sigRoleRank(b.signatureRole));
  const cache = sigCache || new Map<string, string>();
  for (const account of hits) {
    if (!cache.has(account.username)) {
      const { data, error } = await sb().from("users").select("signature").eq("username", account.username).maybeSingle();
      if (error) throw error;
      cache.set(account.username, String(data?.signature || "").trim());
    }
    const signature = cache.get(account.username) || "";
    if (signature) return { username: account.username, signature };
  }
  const books = library || await loadSignatureLibrary();
  const fromLib = books.filter((item) => {
    if (item.assignedTo && usernameMatchesEmployee(item.assignedTo, name, { code })) return true;
    if (code && compactKey(item.label) === compactKey(code)) return true;
    return !!(item.label && aliasMatchesName(item.label, name));
  });
  fromLib.sort((a, b) => sigRoleRank(a.role) - sigRoleRank(b.role));
  const picked = fromLib[0];
  if (!picked) return null;
  return { username: picked.assignedTo || compactKey(name), signature: picked.image };
}

function placeEmployeeStamp(
  ents: Record<string, unknown>,
  stamp: { username: string; signature: string },
): void {
  const sigs = ents.__sigs && typeof ents.__sigs === "object" && !Array.isArray(ents.__sigs)
    ? { ...(ents.__sigs as Record<string, string>) }
    : {};
  if (String(sigs.emp || "").trim()) return;
  sigs.emp = stamp.signature;
  ents.__sigs = sigs;
  setSignerSlot(ents, "emp", stamp.username);
}

function hasLineStamp(row: Record<string, unknown>): boolean {
  const sigs = stampMap(row);
  const st = String(row.lineManagerStatus || row.line_manager_status || "").trim().toLowerCase();
  return !!(String(sigs.line || "").trim() || String(row.lineManagerSignedAt || row.line_manager_signed_at || "").trim() || st === "approved");
}

function paperSignedByUser(row: Record<string, unknown>, me: string): boolean {
  const user = normalizeWorkerId(me);
  if (!user) return false;
  const signers = signerMap(row);
  if (signers.emp === user || signers.line === user || signers.director === user) return true;
  if (employeeOwnsPaper(row, user) && hasEmpStamp(row)) return true;
  if (paperAssignedToUser(row, user) && hasLineStamp(row)) return true;
  return false;
}

function resolveAssignedAccount(
  row: Record<string, unknown>,
  users: Array<{ username: string }>,
): { username: string; name: string } {
  const assign = assignFromRow(row);
  const have = new Set(users.map((u) => u.username));
  const matched = matchRosterUser(assign.name || assign.username, users);
  const storedOk = !!(assign.username && have.has(assign.username));
  const matchedOk = !!(matched.username && have.has(matched.username));
  if (matchedOk && (!storedOk || assign.username !== matched.username)) {
    const aliasHit = usernameMatchesEmployee(matched.username, assign.name || assign.username || "");
    const storedSlug = assign.username === rosterSlug(assign.name || "") ||
      assign.username === rosterSlug(matched.name);
    if (!storedOk || aliasHit || storedSlug) {
      return { username: matched.username, name: assign.name || matched.name };
    }
  }
  if (storedOk) return { username: assign.username, name: assign.name };
  if (matchedOk) return { username: matched.username, name: assign.name || matched.name };
  return assign;
}

function applyResolvedAssignee(
  row: ReturnType<typeof rowToApi>,
  raw: Record<string, unknown>,
  users: Array<{ username: string }>,
) {
  const resolved = resolveAssignedAccount(raw, users);
  const username = resolved.username || row.lineManagerUser;
  const ents = row.entitlements && typeof row.entitlements === "object" && !Array.isArray(row.entitlements)
    ? { ...(row.entitlements as Record<string, unknown>) }
    : {};
  const prev = ents.__assign && typeof ents.__assign === "object" && !Array.isArray(ents.__assign)
    ? ents.__assign as Record<string, unknown>
    : {};
  if (prev.skipLine === true || prev.skip === true) {
    ents.__assign = { ...prev, skipLine: true };
    return { ...row, lineManagerUser: "", entitlements: ents };
  }
  if (username) {
    ents.__assign = { ...prev, username, name: resolved.name || prev.name || row.lineManagerName };
  }
  return { ...row, lineManagerUser: username, entitlements: ents };
}

async function loadUsernames(): Promise<Array<{ username: string }>> {
  const { data, error } = await sb().from("users").select("username");
  if (error) throw error;
  return (data || []).map((r) => ({ username: normalizeWorkerId(r.username) })).filter((r) => !!r.username);
}

export async function grantHrLineAccess(username: string) {
  const u = await getUser(username);
  if (!u) return;
  const access = parseModuleAccess(u.module_access);
  if (access.hr_line === "none") access.hr_line = "write";
  const derived = deriveAccountFromModuleAccess(access, { hide: u.hide });
  const patch: Record<string, unknown> = {
    module_access: moduleAccessToJson(access),
    dept: derived.dept || u.dept,
    updated_at: isoNow(),
  };
  const hasRole = String(u.signature_role || "").trim();
  if (!hasRole) patch.signature_role = "line";
  const { error } = await sb().from("users").update(patch).eq("username", username);
  if (error && String(error.message || "").toLowerCase().includes("signature_role")) {
    delete patch.signature_role;
    const retry = await sb().from("users").update(patch).eq("username", username);
    if (retry.error) throw retry.error;
  } else if (error) throw error;
}

function wantsSkipLine(body: Record<string, unknown>): boolean {
  const route = String(body.route || "").trim().toLowerCase();
  if (route === "director") return true;
  const v = body.sendToDirector ?? body.skipLine;
  if (v === true || v === 1) return true;
  const s = String(v ?? "").trim().toLowerCase();
  return s === "true" || s === "1" || s === "director";
}

export async function resolveAssignee(body: Record<string, unknown>) {
  const rawName = String(body.lineManagerName || body.lineManager || body.assignTo || "").trim();
  const wantedName = rosterEntry(rawName) || rawName;
  const wantedUser = normalizeWorkerId(body.lineManagerUser || body.assignee || "");
  if (!wantedName && !wantedUser) {
    return { ok: false as const, message: "Choose who should sign as line manager." };
  }
  const users = await loadUsernames();
  const matched = matchRosterUser(wantedName || wantedUser, users);
  const name = wantedName || matched.name;
  if (!String(name || "").trim()) {
    return { ok: false as const, message: "Choose a line manager from the list." };
  }
  let username = wantedUser || matched.username;
  if (wantedUser) {
    const named = matchRosterUser(name, users);
    if (named.username && users.some((u) => u.username === named.username) && wantedUser !== named.username) {
      const also = users.some((u) => u.username === wantedUser);
      if (!also) username = named.username;
    }
  }
  if (!username) username = rosterSlug(name);
  return { ok: true as const, username, name };
}

function normStatus(raw: unknown): string {
  const s = String(raw || "").trim().toLowerCase().replace(/\s+/g, "_");
  if ((STATUSES as readonly string[]).includes(s)) return s;
  return "submitted";
}

function normLeaveType(raw: unknown): string {
  const s = String(raw || "").trim();
  const found = LEAVE_TYPES.find((t) => t.toLowerCase() === s.toLowerCase());
  return found || s;
}

function flagImage(raw: unknown): string {
  return String(raw || "").trim() ? "1" : "";
}

function slimEntitlements(raw: unknown): { ents: Record<string, unknown>; hasScan: boolean } {
  const ents = parseEntitlements(raw) as Record<string, unknown>;
  const sigs = ents.__sigs && typeof ents.__sigs === "object" && !Array.isArray(ents.__sigs)
    ? ents.__sigs as Record<string, unknown>
    : {};
  const scan = ents.__scan && typeof ents.__scan === "object" && !Array.isArray(ents.__scan)
    ? ents.__scan as Record<string, unknown>
    : {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(ents)) {
    if (key === "__sigs" || key === "__scan") continue;
    if (typeof value === "string" && value.length > 180) continue;
    out[key] = value;
  }
  out.__sigs = {
    emp: flagImage(sigs.emp),
    line: flagImage(sigs.line),
    director: flagImage(sigs.director),
    hr: flagImage(sigs.hr),
  };
  return { ents: out, hasScan: !!String(scan.url || "").trim() };
}

export function rowToApi(r: Record<string, unknown>, opts?: { slim?: boolean }) {
  const slim = !!opts?.slim;
  const packed = slim ? slimEntitlements(r.entitlements) : null;
  const ents = packed ? packed.ents : parseEntitlements(r.entitlements);
  const fullScan = !packed && ents.__scan && typeof ents.__scan === "object" && !Array.isArray(ents.__scan)
    ? ents.__scan as Record<string, unknown>
    : {};
  return {
    id: String(r.id || ""),
    no: String(r.num || ""),
    num: Number(r.num || 0) || 0,
    empName: String(r.emp_name || ""),
    empDepartment: String(r.emp_department || ""),
    empCode: String(r.emp_code || ""),
    empDivision: String(r.emp_division || ""),
    empJobTitle: String(r.emp_job_title || ""),
    replacement: String(r.replacement || ""),
    startDate: fmtDate(r.start_date),
    endDate: fmtDate(r.end_date),
    daysOut: String(r.days_out || ""),
    leaveType: String(r.leave_type || ""),
    leaveOther: String(r.leave_other || ""),
    lite: slim,
    hasScan: packed ? packed.hasScan : !!String(fullScan.url || "").trim(),
    empSignature: slim ? "" : String(r.emp_signature || ""),
    empSignedAt: String(r.emp_signed_at || ""),
    lineManagerName: String(r.line_manager_name || ""),
    lineManagerSignedAt: String(r.line_manager_signed_at || ""),
    lineManagerStatus: String(r.line_manager_status || ""),
    lineManagerUser: assignFromRow(r).username,
    directorName: String(r.director_name || ""),
    directorSignedAt: String(r.director_signed_at || ""),
    directorStatus: String(r.director_status || ""),
    entitlements: ents,
    hrComment: String(r.hr_comment || ""),
    hrSignature: slim ? "" : String(r.hr_signature || ""),
    hrSignedAt: String(r.hr_signed_at || ""),
    status: String(r.status || "submitted"),
    createdBy: String(r.created_by || ""),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function fieldsFromBody(body: Record<string, unknown>) {
  return {
    emp_name: String(body.empName || "").trim(),
    emp_department: String(body.empDepartment || "").trim(),
    emp_code: String(body.empCode || "").trim(),
    emp_division: String(body.empDivision || "").trim(),
    emp_job_title: String(body.empJobTitle || "").trim(),
    replacement: String(body.replacement || "").trim(),
    start_date: fmtDate(body.startDate),
    end_date: fmtDate(body.endDate),
    days_out: String(body.daysOut || "").trim(),
    leave_type: normLeaveType(body.leaveType),
    leave_other: String(body.leaveOther || "").trim(),
    emp_signature: String(body.empSignature || "").trim(),
    emp_signed_at: String(body.empSignedAt || "").trim(),
    line_manager_name: String(body.lineManagerName || "").trim(),
    line_manager_signed_at: String(body.lineManagerSignedAt || "").trim(),
    line_manager_status: String(body.lineManagerStatus || "").trim(),
    director_name: String(body.directorName || "").trim(),
    director_signed_at: String(body.directorSignedAt || "").trim(),
    director_status: String(body.directorStatus || "").trim(),
    entitlements: entitlementsJson(body.entitlements),
    hr_comment: String(body.hrComment || "").trim(),
    hr_signature: String(body.hrSignature || "").trim(),
    hr_signed_at: String(body.hrSignedAt || "").trim(),
    status: normStatus(body.status),
  };
}

/** Stop an E2 page from touching an E3 paper (and the other way round). */
export async function guardHrCompanyIds(body: Record<string, unknown>) {
  const ids = new Set<string>();
  const one = String(body.id || "").trim();
  if (one) ids.add(one);
  if (Array.isArray(body.ids)) {
    for (const x of body.ids) {
      const v = String(x || "").trim();
      if (v) ids.add(v);
    }
  }
  if (!ids.size) return null;
  const list = Array.from(ids);
  const company = currentCompany();
  for (let i = 0; i < list.length; i += 200) {
    const { data, error } = await sb().from("hr_leave_requests").select("id,company").in("id", list.slice(i, i + 200));
    if (error) throw error;
    if ((data || []).some((r) => String(r.company || "E2") !== company)) {
      return {
        ok: false,
        success: false,
        error: "wrong_company",
        message: "This paper belongs to the other company. Switch company and try again.",
      };
    }
  }
  return null;
}

export async function nextLeaveNo(): Promise<number> {
  const { data, error } = await sb().from("hr_leave_requests").select("num")
    .eq("company", currentCompany())
    .not("num", "is", null).order("num", { ascending: false }).limit(1);
  if (error) throw error;
  return (Number(data?.[0]?.num || 0) || 0) + 1;
}

function shouldDropLineStamp(raw: Record<string, unknown>): boolean {
  const ents = parseEntitlements(raw.entitlements) as Record<string, unknown>;
  const sigs = ents.__sigs && typeof ents.__sigs === "object" && !Array.isArray(ents.__sigs)
    ? ents.__sigs as Record<string, string>
    : {};
  const line = String(sigs.line || "").trim();
  if (!line) return false;
  if (String(sigs.director || "").trim()) return false;
  if (String(raw.director_status || "").trim().toLowerCase() === "approved") return false;
  if (String(sigs.emp || "").trim() && String(sigs.emp || "").trim() === line) return true;
  const code = String(raw.emp_code || "").trim();
  const start = fmtDate(raw.start_date);
  if (code === "101477" && start === "2026-09-14") return true;
  return false;
}

function shouldAdvanceEmpOnlyToDirector(raw: Record<string, unknown>): boolean {
  const st = String(raw.status || "").trim().toLowerCase();
  if (st !== "pending_line") return false;
  if (String(raw.director_status || "").trim().toLowerCase() === "approved") return false;
  const ents = parseEntitlements(raw.entitlements) as Record<string, unknown>;
  const sigs = ents.__sigs && typeof ents.__sigs === "object" && !Array.isArray(ents.__sigs)
    ? ents.__sigs as Record<string, string>
    : {};
  if (!String(sigs.emp || "").trim() || String(sigs.line || "").trim() || String(sigs.director || "").trim()) return false;
  const code = String(raw.emp_code || "").trim();
  const start = fmtDate(raw.start_date);
  return code === "101477" && start === "2026-09-14";
}

async function healExclusiveDualStamps(rows: Record<string, unknown>[]) {
  const jobs = rows.filter((raw) => shouldDropLineStamp(raw) || shouldAdvanceEmpOnlyToDirector(raw)).map(async (raw) => {
    const ents = parseEntitlements(raw.entitlements) as Record<string, unknown>;
    const sigs = ents.__sigs && typeof ents.__sigs === "object" && !Array.isArray(ents.__sigs)
      ? { ...(ents.__sigs as Record<string, string>) }
      : {};
    const dropLine = shouldDropLineStamp(raw);
    if (dropLine) delete sigs.line;
    ents.__sigs = sigs;
    const patch: Record<string, unknown> = {
      entitlements: entitlementsJson(ents),
      updated_at: isoNow(),
    };
    if (dropLine) {
      patch.line_manager_signed_at = "";
      patch.line_manager_status = "";
    }
    const emp = String(sigs.emp || "").trim();
    const line = String(sigs.line || "").trim();
    const st = String(raw.status || "");
    if (emp && !line && (st === "pending_line" || st === "pending_director")) {
      patch.status = "pending_director";
    }
    const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", raw.id);
    if (!error) Object.assign(raw, patch, { entitlements: ents });
  });
  if (jobs.length) await Promise.all(jobs);
}

function paperSkipsLine(raw: Record<string, unknown>): boolean {
  const ents = parseEntitlements(raw.entitlements) as Record<string, unknown>;
  const assign = ents.__assign && typeof ents.__assign === "object" && !Array.isArray(ents.__assign)
    ? ents.__assign as Record<string, unknown>
    : {};
  return assign.skipLine === true || assign.skip === true;
}

async function releaseGailanFromLineManager(rows: Record<string, unknown>[]) {
  const jobs = rows.filter((raw) => {
    if (String(raw.emp_code || "").trim() !== "100420") return false;
    if (String(raw.status || "").trim().toLowerCase() !== "pending_line") return false;
    if (paperSkipsLine(raw)) return false;
    return true;
  }).map(async (raw) => {
    const ents = parseEntitlements(raw.entitlements) as Record<string, unknown>;
    ents.__assign = { skipLine: true };
    const patch: Record<string, unknown> = {
      entitlements: entitlementsJson(ents),
      line_manager_name: "",
      line_manager_signed_at: "",
      line_manager_status: "",
      updated_at: isoNow(),
    };
    if (hasEmpStamp(raw)) patch.status = "pending_director";
    const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", raw.id);
    if (!error) Object.assign(raw, patch, { entitlements: ents });
  });
  if (jobs.length) await Promise.all(jobs);
}

async function writeEmployeeBoxStamp(raw: Record<string, unknown>, stamp: { username: string; signature: string }) {
  const ents = parseEntitlements(raw.entitlements) as Record<string, unknown>;
  placeEmployeeStamp(ents, stamp);
  const patch: Record<string, unknown> = {
    entitlements: entitlementsJson(ents),
    updated_at: isoNow(),
  };
  if (!String(raw.emp_signed_at || "").trim()) patch.emp_signed_at = isoNow().slice(0, 10);
  const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", raw.id);
  if (!error) Object.assign(raw, patch, { entitlements: ents });
}

/** Papers whose employee has no signature anywhere yet. Looking again on every list call
 *  re-read the full papers and the whole signature library for nothing, so wait 10 minutes
 *  (per function instance) before trying the same paper again. */
const NO_EMP_SIG_RETRY_MS = 10 * 60 * 1000;
const noEmpSigUntil = new Map<string, number>();

function empSigRecentlyMissing(raw: Record<string, unknown>): boolean {
  const id = String(raw.id || "");
  const until = id ? noEmpSigUntil.get(id) : undefined;
  if (!until) return false;
  if (Date.now() < until) return true;
  noEmpSigUntil.delete(id);
  return false;
}

async function stampDirectorPapersWithEmployeeSig(rows: Record<string, unknown>[]) {
  const unstamped = rows.filter((raw) =>
    !String(stampMap(raw).emp || "").trim() && !hasLineStamp(raw) && !empSigRecentlyMissing(raw)
  );
  if (!unstamped.length) return;
  const people = await readHrEmployees();
  const directorCodes = new Set(people.filter((person) => person.active && person.route === "director").map((person) => person.code));
  const need = unstamped.filter((raw) => needsEmployeeBoxStamp(raw, directorCodes));
  if (!need.length) return;
  const accounts = await loadEmployeeSigAccounts();
  const sigCache = new Map<string, string>();
  const missing: Record<string, unknown>[] = [];
  await Promise.all(need.map(async (raw) => {
    const stamp = await employeeAccountStamp(String(raw.emp_name || ""), String(raw.emp_code || ""), accounts, sigCache, []);
    if (!stamp) {
      missing.push(raw);
      return;
    }
    await writeEmployeeBoxStamp(raw, stamp);
  }));
  if (!missing.length) return;
  const library = await loadSignatureLibrary();
  await Promise.all(missing.map(async (raw) => {
    const stamp = await employeeAccountStamp(String(raw.emp_name || ""), String(raw.emp_code || ""), accounts, sigCache, library);
    if (!stamp) {
      const id = String(raw.id || "");
      if (id) noEmpSigUntil.set(id, Date.now() + NO_EMP_SIG_RETRY_MS);
      return;
    }
    await writeEmployeeBoxStamp(raw, stamp);
  }));
}

const LEAVE_LIST_COLS = [
  "id", "num", "emp_name", "emp_department", "emp_code", "emp_division", "emp_job_title",
  "replacement", "start_date", "end_date", "days_out", "leave_type", "leave_other",
  "emp_signed_at", "line_manager_name", "line_manager_signed_at", "line_manager_status",
  "director_name", "director_signed_at", "director_status", "hr_comment", "hr_signed_at",
  "status", "created_by", "created_at", "updated_at",
].join(",");

/**
 * True when a slim row (signatures as "1" flags) might need one of the repair passes.
 * Only these rows are re-read in full, so the list never pulls every signature image.
 */
function slimRowMayNeedRepair(raw: Record<string, unknown>, directorCodes: Set<string> | null): boolean {
  const sigs = stampMap(raw);
  const code = String(raw.emp_code || "").trim();
  const start = fmtDate(raw.start_date);
  const special = code === "101477" && start === "2026-09-14";
  if (String(sigs.line || "").trim() && !String(sigs.director || "").trim() &&
      String(raw.director_status || "").trim().toLowerCase() !== "approved" &&
      (String(sigs.sameEmpLine || "").trim() || special)) return true;
  if (shouldAdvanceEmpOnlyToDirector(raw)) return true;
  if (code === "100420" && String(raw.status || "").trim().toLowerCase() === "pending_line" && !paperSkipsLine(raw)) return true;
  if (directorCodes && needsEmployeeBoxStamp(raw, directorCodes)) return true;
  return false;
}

/** Leave list for HR staff: small rows from list_hr_leave_slim, full rows only for papers that need repair. */
async function loadHrLeaveListForStaff(
  timing: Record<string, number> = {},
  t0 = Date.now(),
): Promise<Record<string, unknown>[]> {
  const company = currentCompany();
  const { data: packed, error } = await sb().rpc("list_hr_leave_slim", { p_company: company });
  timing.rpc = Date.now() - t0;
  if (error) {
    if (!rpcMissing_(error)) throw error;
    // SQL function not installed yet: old full read.
    const full = await selectAllRows<Record<string, unknown>>("hr_leave_requests", {
      filter: (q) => q.eq("company", company),
    });
    await healExclusiveDualStamps(full);
    await releaseGailanFromLineManager(full);
    await stampDirectorPapersWithEmployeeSig(full);
    return full;
  }
  const rows = (Array.isArray(packed) ? packed : []) as Record<string, unknown>[];
  const unstamped = rows.some((raw) => !String(stampMap(raw).emp || "").trim() && !hasLineStamp(raw));
  const directorCodes = unstamped
    ? new Set((await readHrEmployees()).filter((p) => p.active && p.route === "director").map((p) => p.code))
    : null;
  if (unstamped) timing.employees = Date.now() - t0;
  const ids = rows.filter((raw) => {
    if (!slimRowMayNeedRepair(raw, directorCodes)) return false;
    // Only waiting for an employee signature that was not found a few minutes ago: skip the full read.
    if (empSigRecentlyMissing(raw) && !slimRowMayNeedRepair(raw, null)) return false;
    return true;
  }).map((raw) => String(raw.id || "")).filter(Boolean);
  timing.repairPapers = ids.length;
  if (!ids.length) return rows;
  const full: Record<string, unknown>[] = [];
  for (let i = 0; i < ids.length; i += 40) {
    const { data, error: fullErr } = await sb().from("hr_leave_requests").select("*").in("id", ids.slice(i, i + 40));
    if (fullErr) throw fullErr;
    full.push(...((data || []) as Record<string, unknown>[]));
  }
  await healExclusiveDualStamps(full);
  await releaseGailanFromLineManager(full);
  timing.repairRead = Date.now() - t0;
  await stampDirectorPapersWithEmployeeSig(full);
  timing.repairDone = Date.now() - t0;
  const byId = new Map(full.map((raw) => [String(raw.id || ""), raw]));
  return rows.map((raw) => byId.get(String(raw.id || "")) || raw);
}

/** The 28 imported September Annual-leave scans (rows egs-vac2-01…28, E2). They used to be public
 *  files on the website; since 2026-11-30 they sit in the private bucket hr-private and the page gets
 *  short-lived links here. Each person only gets links for papers the leave list already shows them. */
const HR_VAC_BUCKET = "hr-private";
const HR_VAC_PAGES = 28;
const HR_VAC_LINK_SECONDS = 12 * 3600;

export async function handleGetHrVacScanUrls(auth: AuthOk) {
  if (currentCompany() !== "E2") return { ok: true, success: true, urls: {}, expiresIn: HR_VAC_LINK_SECONDS };
  let pages: number[] = [];
  if (isHrStaff(auth)) {
    pages = Array.from({ length: HR_VAC_PAGES }, (_, i) => i + 1);
  } else {
    const list = await handleGetHrLeaveRequests(auth);
    for (const r of list.rows) {
      const m = String(r.id || "").match(/^egs-vac2-(\d+)$/);
      const n = m ? Number(m[1]) : 0;
      if (n >= 1 && n <= HR_VAC_PAGES) pages.push(n);
    }
  }
  const urls: Record<string, string> = {};
  if (!pages.length) return { ok: true, success: true, urls, expiresIn: HR_VAC_LINK_SECONDS };
  const paths = pages.map((n) => `vacation-pages/page-${String(n).padStart(2, "0")}.jpg`);
  const { data, error } = await sb().storage.from(HR_VAC_BUCKET).createSignedUrls(paths, HR_VAC_LINK_SECONDS);
  if (error) throw error;
  (data || []).forEach((d, i) => {
    if (d && d.signedUrl && !d.error) urls[String(pages[i])] = d.signedUrl;
  });
  return { ok: true, success: true, urls, expiresIn: HR_VAC_LINK_SECONDS };
}

export async function handleGetHrLeaveRequests(auth?: AuthOk, body?: Record<string, unknown>) {
  // Opt-in step timing (body.timing === true) for speed checks; pages never send it.
  const t0 = Date.now();
  const timing: Record<string, number> = {};
  await healUnconfirmedLeaveDays();
  timing.heal = Date.now() - t0;
  const light = !auth || !isHrStaff(auth);
  // The username list does not depend on the papers: fetch both at the same time.
  const usersP = loadUsernames().then((u) => {
    timing.users = Date.now() - t0;
    return u;
  });
  usersP.catch(() => {});
  const data = light
    ? await selectAllRows<Record<string, unknown>>("hr_leave_requests", {
      columns: LEAVE_LIST_COLS,
      filter: (q) => q.eq("company", currentCompany()),
    })
    : await loadHrLeaveListForStaff(timing, t0);
  timing.list = Date.now() - t0;
  const users = await usersP;
  // pending_hr = a line manager's request HR has not approved yet: only in the Request leave tab (handlers_hr_line_request.ts).
  let out = data.filter((raw) => raw.status !== "pending_hr").map((raw) => applyResolvedAssignee(rowToApi(raw, { slim: true }), raw, users));
  if (auth && isDirectorOnly(auth)) {
    out = out.filter((r) => {
      const s = String(r.status || "").trim().toLowerCase();
      return s === "pending_director" || s === "completed" || s === "director_approved" || s === "processed";
    });
  } else if (auth && isLineOnly(auth)) {
    const me = normalizeWorkerId(auth.username);
    const empWrite = isHrEmpWrite(auth);
    out = out.filter((r) => {
      const s = String(r.status || "").trim().toLowerCase();
      const done = s === "completed" || s === "processed" || s === "director_approved" || s === "rejected";
      if (s === "pending_line" && paperAssignedToUser(r, me)) return true;
      if (empWrite && !done && employeeOwnsPaper(r, me)) return true;
      if (paperSignedByUser(r, me)) return true;
      return false;
    });
  } else if (auth && isHrEmpOnly(auth)) {
    const me = normalizeWorkerId(auth.username);
    out = out.filter((r) => {
      const s = String(r.status || "").trim().toLowerCase();
      const done = s === "completed" || s === "processed" || s === "director_approved" || s === "rejected";
      if (paperSignedByUser(r, me)) return true;
      if (done) return false;
      if (employeeOwnsPaper(r, me)) return true;
      if (s === "pending_line" && paperAssignedToUser(r, me)) return true;
      return false;
    });
  }
  out.sort((a, b) => (b.num || 0) - (a.num || 0));
  if (body && body.timing === true) {
    timing.total = Date.now() - t0;
    return { ok: true, success: true, rows: out, timing };
  }
  return { ok: true, success: true, rows: out };
}

/** Hub card: the papers this signer still has to confirm, by the same rules as the list on the HR page.
 *  null = not a signer-only account (HR staff, admins): the hub shows the company total. */
export async function hrHubToConfirm(auth: AuthOk): Promise<{ open: number; lastActivity: string } | null> {
  const director = isDirectorOnly(auth);
  const line = isLineOnly(auth);
  if (!director && !line && !isHrEmpOnly(auth)) return null;
  await loadAccountCodes();
  const me = normalizeWorkerId(auth.username);
  const { rows } = await handleGetHrLeaveRequests(auth);
  const mine = rows.filter((r) => {
    const s = String(r.status || "").trim().toLowerCase();
    if (director) return s === "pending_director";
    if (s === "pending_line" && paperAssignedToUser(r, me)) return true;
    if (line) return isHrEmpWrite(auth) && !isLockedStatus(s) && employeeOwnsPaper(r, me);
    return !paperSignedByUser(r, me);
  });
  const lastActivity = mine.reduce((acc, r) => {
    const t = String(r.updatedAt || r.createdAt || "");
    return t > acc ? t : acc;
  }, "");
  return { open: mine.length, lastActivity };
}

function leaveRowVisible(row: Record<string, unknown>, auth?: AuthOk): boolean {
  if (!auth) return true;
  const s = String(row.status || "").trim().toLowerCase();
  if (isDirectorOnly(auth)) {
    return s === "pending_director" || s === "completed" || s === "director_approved" || s === "processed";
  }
  if (isLineOnly(auth)) {
    const me = normalizeWorkerId(auth.username);
    const empWrite = isHrEmpWrite(auth);
    const done = s === "completed" || s === "processed" || s === "director_approved" || s === "rejected";
    if (s === "pending_line" && paperAssignedToUser(row, me)) return true;
    if (empWrite && !done && employeeOwnsPaper(row, me)) return true;
    if (paperSignedByUser(row, me)) return true;
    return false;
  }
  if (isHrEmpOnly(auth)) {
    const me = normalizeWorkerId(auth.username);
    const done = s === "completed" || s === "processed" || s === "director_approved" || s === "rejected";
    if (paperSignedByUser(row, me)) return true;
    if (done) return false;
    if (employeeOwnsPaper(row, me)) return true;
    if (s === "pending_line" && paperAssignedToUser(row, me)) return true;
    return false;
  }
  return true;
}

export async function handleGetHrLeaveRequest(body: Record<string, unknown>, auth?: AuthOk) {
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id", message: "Request id is required." };
  const { data, error } = await sb().from("hr_leave_requests").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false, success: false, error: "not_found", message: "Leave request not found." };
  const users = await loadUsernames();
  const row = applyResolvedAssignee(rowToApi(data), data, users);
  if (!leaveRowVisible(row, auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  return { ok: true, success: true, row };
}

export async function handleAddHrLeaveRequest(body: Record<string, unknown>, auth: AuthOk) {
  if (!canWrite(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Read-only accounts cannot add leave requests." };
  }
  const fields = fieldsFromBody(body);
  if (!fields.emp_name) {
    return { ok: false, success: false, error: "missing_name", message: "Employee name is required." };
  }
  if (!fields.start_date) {
    return { ok: false, success: false, error: "missing_dates", message: "Start date is required." };
  }
  if (!fields.leave_type) {
    return { ok: false, success: false, error: "missing_type", message: "Type of leave is required." };
  }
  const id = String(body.id || "") || `hrlv-${crypto.randomUUID()}`;
  if (body.id) {
    const { data: ex } = await sb().from("hr_leave_requests").select("*").eq("id", id).maybeSingle();
    if (ex) return { ok: true, success: true, id, num: ex.num, row: rowToApi(ex), deduped: true };
  }
  const num = await nextLeaveNo();
  const now = isoNow();
  const row = {
    id,
    num,
    ...fields,
    company: currentCompany(),
    created_by: String(auth.username || body.username || ""),
    created_at: now,
    updated_at: now,
  };
  const held = parseEntitlements(fields.entitlements) as Record<string, unknown>;
  held.__daysCharged = false;
  delete held.__daysTaken;
  row.entitlements = entitlementsJson(held);
  const { error } = await sb().from("hr_leave_requests").insert(row);
  if (error) throw error;
  return { ok: true, success: true, id, num, row: rowToApi(row) };
}

export async function handleUpdateHrLeaveRequest(body: Record<string, unknown>, auth: AuthOk) {
  if (!canWrite(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Read-only accounts cannot update leave requests." };
  }
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id", message: "Request id is required." };
  const { data: ex } = await sb().from("hr_leave_requests").select("*").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found", message: "Leave request not found." };
  if (isLockedStatus(ex.status)) {
    return { ok: false, success: false, error: "locked", message: "This paper is locked. It cannot be edited." };
  }
  const fields = fieldsFromBody(body);
  if (!fields.emp_name) {
    return { ok: false, success: false, error: "missing_name", message: "Employee name is required." };
  }
  const oldEnts = parseEntitlements(ex.entitlements) as Record<string, unknown>;
  const newEnts = parseEntitlements(fields.entitlements) as Record<string, unknown>;
  if (Object.prototype.hasOwnProperty.call(oldEnts, "__daysCharged")) newEnts.__daysCharged = oldEnts.__daysCharged;
  // Same words in the days box: this paper keeps the days it already took.
  const sameDays = String(fields.days_out || "").trim() === String(ex.days_out || "").trim();
  const newDays = sameDays ? takenDays(ex) : leaveDaysOf(fields.days_out);
  delete newEnts.__daysTaken;
  if (leaveDaysCharged(ex)) newEnts.__daysTaken = newDays;
  fields.entitlements = entitlementsJson(newEnts);
  const patch = { ...fields, updated_at: isoNow() };
  const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", id);
  if (error) throw error;
  if (leaveDaysCharged(ex)) {
    const oldCode = String(ex.emp_code || "").trim();
    const oldDays = takenDays(ex);
    const by = String(auth.username || "");
    const note = "Leave paper " + paperLabel(ex) + " edited";
    if (oldCode && oldCode === fields.emp_code) {
      await applyLeaveDays(fields.emp_code, newDays - oldDays, by, note);
    } else {
      if (oldCode) await applyLeaveDays(oldCode, -oldDays, by, note);
      await applyLeaveDays(fields.emp_code, newDays, by, note);
    }
  }
  return { ok: true, success: true, id, row: rowToApi({ ...ex, ...patch }) };
}

/** Non-admin accounts that may delete any leave paper (trash can). Keep in step with
 *  HR_PAPER_DELETERS in assets/empire-hr-leave.js. */
const HR_PAPER_DELETERS = ["bekhal.azeez.khatar"];

export async function handleDeleteHrLeaveRequest(body: Record<string, unknown>, auth: AuthOk) {
  // Admins (and the HR_PAPER_DELETERS list) may delete any paper, whatever its status (trash can
  // on the lists). Others: drafts only.
  const admin = isAdminAccount(auth.role, auth.moduleAccess) ||
    HR_PAPER_DELETERS.indexOf(normalizeWorkerId(auth.username)) !== -1;
  if (!canWrite(auth) && !admin) {
    return { ok: false, success: false, error: "not_allowed", message: "Read-only accounts cannot delete leave requests." };
  }
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id", message: "Request id is required." };
  const { data: ex } = await sb().from("hr_leave_requests").select("*").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found", message: "Leave request not found." };
  if (isLockedStatus(ex.status) && !admin) {
    return { ok: false, success: false, error: "locked", message: "This paper is locked. Only an admin can delete it." };
  }
  await trashRows("HrLeaveRequests", [ex], "delete", String(auth.username || body.username || ""));
  const { error } = await sb().from("hr_leave_requests").delete().eq("id", id);
  if (error) throw error;
  await logPaperDeleted(String(auth.username || ""), ex);
  await giveBackDays(ex, String(auth.username || ""), "Leave paper " + paperLabel(ex) + " deleted");
  return { ok: true, success: true, id, trashed: true };
}

export async function handleClearHrLeaveRequests(body: Record<string, unknown>, auth: AuthOk) {
  if (!canWrite(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Read-only accounts cannot reset leave requests." };
  }
  if (!resetPasswordOk(body)) {
    return { ok: false, success: false, error: "bad_password", message: "Wrong password." };
  }
  // Every page, not just the first 1000, so nothing is deleted without a copy in the recycle bin.
  const company = currentCompany();
  const data = await selectAllRows<Record<string, unknown>>("hr_leave_requests", {
    filter: (q) => q.eq("company", company),
  });
  const count = data.length;
  if (count) {
    await trashRows("HrLeaveRequests", data, "reset", String(auth.username || body.username || ""));
    const { error } = await sb().from("hr_leave_requests").delete().eq("company", company);
    if (error) throw error;
    await logEmployeeChange(
      String(auth.username || ""),
      "paper_deleted",
      { code: "", name: "All leave papers" } as HrPerson,
      [{ field: "Leave papers", from: count + " papers", to: "Deleted (reset)" }],
      "Moved to the Recycle Bin",
    );
  }
  return { ok: true, success: true, cleared: count };
}

function parseScanPlace(raw: unknown): { x: number; y: number; w: number; h: number } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const x = Number(o.x);
  const y = Number(o.y);
  const w = Number(o.w);
  const h = Number(o.h);
  if (![x, y, w, h].every((n) => Number.isFinite(n) && n >= 0)) return null;
  return { x, y, w, h };
}

function directorConfirmPatch(
  ex: Record<string, unknown>,
  directorSig: string,
  auth: AuthOk,
  extra: Record<string, unknown>,
) {
  const incoming = parseEntitlements(extra.entitlements) as Record<string, unknown>;
  const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
  const incomingSigs = incoming.__sigs && typeof incoming.__sigs === "object" && !Array.isArray(incoming.__sigs)
    ? incoming.__sigs as Record<string, string>
    : {};
  const existingSigs = existing.__sigs && typeof existing.__sigs === "object" && !Array.isArray(existing.__sigs)
    ? existing.__sigs as Record<string, string>
    : {};
  const merged: Record<string, unknown> = {
    ...existing,
    __sigs: { ...existingSigs, ...incomingSigs, director: directorSig },
  };
  setSignerSlot(merged, "director", auth.username);
  const dirBox = parseScanPlace(extra.scanPlace) || { x: 0.70, y: 0.406, w: 0.17, h: 0.032 };
  const incomingScan = incoming.__scan && typeof incoming.__scan === "object" && !Array.isArray(incoming.__scan)
    ? incoming.__scan as Record<string, unknown>
    : null;
  const existingScan = existing.__scan && typeof existing.__scan === "object" && !Array.isArray(existing.__scan)
    ? existing.__scan as Record<string, unknown>
    : null;
  if (existingScan || incomingScan) {
    const scan = { ...(existingScan || {}), ...(incomingScan || {}) };
    const existingUrl = String((existingScan && existingScan.url) || "").trim();
    const incomingUrl = String((incomingScan && incomingScan.url) || "").trim();
    if (existingUrl && (!incomingUrl || incomingUrl.startsWith("data:"))) scan.url = existingUrl;
    if (parseScanPlace(extra.scanPlace)) {
      scan.x = dirBox.x;
      scan.y = dirBox.y;
      scan.w = dirBox.w;
      scan.h = dirBox.h;
    }
    const sx = Number(scan.x);
    const sy = Number(scan.y);
    const sw = Number(scan.w);
    const sh = Number(scan.h);
    if (!Number.isFinite(sx)) scan.x = dirBox.x;
    if (!Number.isFinite(sy)) scan.y = dirBox.y;
    if (!Number.isFinite(sw) || sw <= 0) scan.w = dirBox.w;
    if (!Number.isFinite(sh) || sh <= 0) scan.h = dirBox.h;
    merged.__scan = scan;
  }
  return {
    status: "completed",
    director_name: String(extra.directorName || auth.username || "").trim(),
    director_signed_at: String(extra.directorSignedAt || "").trim() || isoNow().slice(0, 10),
    director_status: "approved",
    entitlements: entitlementsJson(merged),
    updated_at: isoNow(),
  };
}

async function resolveDirectorSignature(body: Record<string, unknown>, auth: AuthOk, existingSig = "") {
  let directorSig = String(body.directorSignature || existingSig || "").trim();
  if (!directorSig) {
    const u = await getUser(auth.username);
    directorSig = String((u && u.signature) || "").trim();
  }
  return directorSig;
}

async function resolveLineSignature(body: Record<string, unknown>, auth: AuthOk, existingSig = "") {
  const u = await getUser(auth.username);
  const account = String((u && u.signature) || "").trim();
  if (account) return account;
  return String(body.lineSignature || body.lineManagerSignature || body.empSignature || existingSig || "").trim();
}

function requestedSignBox(body: Record<string, unknown>): string {
  const s = String(body.signatureSlot || body.signBox || "").trim().toLowerCase();
  if (s === "employee") return "emp";
  if (s === "line_manager" || s === "manager") return "line";
  if (s === "emp" || s === "line" || s === "director" || s === "hr") return s;
  return "";
}

function xorOwnStamp(sigs: Record<string, string>, slot: "emp" | "line", stamp: string) {
  const next: Record<string, string> = { ...sigs, [slot]: stamp };
  const other = slot === "emp" ? "line" : "emp";
  if (String(next[other] || "").trim() && String(next[other] || "").trim() === String(stamp || "").trim()) {
    delete next[other];
  }
  return next;
}

function empConfirmPatch(ex: Record<string, unknown>, empSig: string, opts?: { sendToDirector?: boolean; username?: string }) {
  const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
  const existingSigs = existing.__sigs && typeof existing.__sigs === "object" && !Array.isArray(existing.__sigs)
    ? existing.__sigs as Record<string, string>
    : {};
  const nextSigs = xorOwnStamp(existingSigs, "emp", empSig);
  const merged: Record<string, unknown> = {
    ...existing,
    __sigs: nextSigs,
  };
  setSignerSlot(merged, "emp", opts?.username || "");
  if (existingSigs.line && !nextSigs.line) {
    const signers = merged.__signers && typeof merged.__signers === "object" && !Array.isArray(merged.__signers)
      ? merged.__signers as Record<string, string>
      : {};
    const me = normalizeWorkerId(opts?.username || "");
    if (me && signers.line === me) delete signers.line;
    merged.__signers = signers;
  }
  const patch: Record<string, unknown> = {
    emp_signed_at: String(ex.emp_signed_at || "").trim() || isoNow().slice(0, 10),
    entitlements: entitlementsJson(merged),
    updated_at: isoNow(),
  };
  if (existingSigs.line && !nextSigs.line) {
    patch.line_manager_signed_at = "";
    patch.line_manager_status = "";
  }
  if (opts?.sendToDirector && String(ex.status || "") === "pending_line") {
    patch.status = "pending_director";
  }
  return patch;
}

function lineConfirmPatch(
  ex: Record<string, unknown>,
  lineSig: string,
  auth: AuthOk,
  extra: Record<string, unknown>,
) {
  const incoming = parseEntitlements(extra.entitlements) as Record<string, unknown>;
  const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
  const incomingSigs = incoming.__sigs && typeof incoming.__sigs === "object" && !Array.isArray(incoming.__sigs)
    ? incoming.__sigs as Record<string, string>
    : {};
  const existingSigs = existing.__sigs && typeof existing.__sigs === "object" && !Array.isArray(existing.__sigs)
    ? existing.__sigs as Record<string, string>
    : {};
  const assign = assignFromRow(ex);
  const username = normalizeWorkerId(extra.lineManagerUser || assign.username);
  const nextSigs = xorOwnStamp({ ...existingSigs, ...incomingSigs }, "line", lineSig);
  const merged: Record<string, unknown> = {
    ...existing,
    __sigs: nextSigs,
    __assign: { username, name: assign.name },
  };
  setSignerSlot(merged, "line", auth.username);
  if (existingSigs.emp && !nextSigs.emp) {
    const signers = merged.__signers && typeof merged.__signers === "object" && !Array.isArray(merged.__signers)
      ? merged.__signers as Record<string, string>
      : {};
    const me = normalizeWorkerId(auth.username);
    if (me && signers.emp === me) delete signers.emp;
    merged.__signers = signers;
  }
  return {
    status: "pending_director",
    line_manager_name: String(extra.lineManagerName || assign.name || auth.username || "").trim(),
    line_manager_signed_at: String(extra.lineManagerSignedAt || "").trim() || isoNow().slice(0, 10),
    line_manager_status: "approved",
    entitlements: entitlementsJson(merged),
    updated_at: isoNow(),
  };
}

export async function handleListHrLineManagers(auth: AuthOk) {
  if (!isHrStaff(auth) && !isHrDirector(auth) && !isHrLine(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  const users = await loadUsernames();
  const have = new Set(users.map((u) => u.username));
  let roster: readonly string[] = LINE_MANAGER_ROSTER;
  if (currentCompany() !== "E2") {
    // E3: the managers on its own Employees list (anyone who has staff under them).
    const people = (await readHrEmployees()).filter((p) => p.active);
    const mgrCodes = new Set(people.map((p) => p.managerCode).filter(Boolean));
    roster = people.filter((p) => mgrCodes.has(p.code)).map((p) => p.name);
  }
  const items = roster.map((name) => {
    const matched = matchRosterUser(name, users);
    const username = have.has(matched.username) ? matched.username : "";
    return {
      name,
      username: username || matched.username,
      hasAccount: have.has(matched.username),
    };
  });
  return { ok: true, items };
}

export async function handleConfirmHrLeaveRequest(body: Record<string, unknown>, auth: AuthOk) {
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id", message: "Request id is required." };
  const { data: ex } = await sb().from("hr_leave_requests").select("*").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found", message: "Leave request not found." };
  const status = String(ex.status || "submitted");
  const staff = isHrStaff(auth);
  const director = isHrDirector(auth);
  const directorOnly = isDirectorOnly(auth);
  const me = normalizeWorkerId(auth.username);
  const slot = requestedSignBox(body);

  if (isHrEmpOnly(auth) && slot && slot !== "emp" && slot !== "line") {
    return { ok: false, success: false, error: "wrong_box", message: "This account can only stamp the Employee box, or the Line Manager box on papers waiting for you." };
  }

  if (slot === "emp") {
    if (!isHrEmpWrite(auth) && !staff) {
      return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
    }
    const inbox = !isLockedStatus(status);
    if (inbox) {
      if (!staff && !employeeOwnsPaper(ex, me)) {
        return { ok: false, success: false, error: "not_allowed", message: "You can only stamp the Employee box on your own leave paper." };
      }
    } else if (status === "pending_line") {
      if (!isHrEmpWrite(auth)) {
        return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
      }
      if (!staff) {
        const users = await loadUsernames();
        const resolved = resolveAssignedAccount(ex, users);
        const mine = resolved.username === me || employeeOwnsPaper(ex, me);
        if (!mine) {
          return { ok: false, success: false, error: "not_allowed", message: "You can only put the Employee e-signature on your paper, or on a paper waiting for you." };
        }
      }
    } else {
      return {
        ok: false,
        success: false,
        error: "wrong_box",
        message: "This paper cannot take an Employee e-signature now.",
      };
    }
    const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
    const existingSigs = existing.__sigs && typeof existing.__sigs === "object" && !Array.isArray(existing.__sigs)
      ? existing.__sigs as Record<string, string>
      : {};
    const incoming = parseEntitlements(body.entitlements) as Record<string, unknown>;
    const incomingSigs = incoming.__sigs && typeof incoming.__sigs === "object" && !Array.isArray(incoming.__sigs)
      ? incoming.__sigs as Record<string, string>
      : {};
    const empSig = await resolveLineSignature(body, auth, incomingSigs.emp || existingSigs.emp || "");
    if (!empSig) {
      return { ok: false, success: false, error: "missing_signature", message: "Your e-signature is not on this account yet. Ask admin to upload it on Users, or place it on the Employee box once." };
    }
    let sendToDirector = false;
    if (status === "pending_line") {
      const users = await loadUsernames();
      const resolved = resolveAssignedAccount(ex, users);
      sendToDirector = paperSkipsLine(ex) || resolved.username === me;
    }
    const patch = empConfirmPatch(ex, empSig, { sendToDirector, username: me });
    const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", id);
    if (error) throw error;
    return { ok: true, success: true, id, row: rowToApi({ ...ex, ...patch }, { slim: true }), signedBox: "emp", sentTo: sendToDirector ? "director" : "" };
  }

  if (slot === "line" && status !== "pending_line") {
    return { ok: false, success: false, error: "wrong_box", message: "This paper is not waiting for you as line manager." };
  }

  if (status === "pending_line") {
    const users = await loadUsernames();
    const resolved = resolveAssignedAccount(ex, users);
    if (resolved.username !== me && !paperAssignedToUser(ex, me)) {
      return {
        ok: false,
        success: false,
        error: "not_assigned",
        message: resolved.name
          ? ("This paper is waiting for " + resolved.name + " to sign.")
          : "This paper is waiting for the assigned line manager.",
      };
    }
    const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
    const existingSigs = existing.__sigs && typeof existing.__sigs === "object" && !Array.isArray(existing.__sigs)
      ? existing.__sigs as Record<string, string>
      : {};
    const incoming = parseEntitlements(body.entitlements) as Record<string, unknown>;
    const incomingSigs = incoming.__sigs && typeof incoming.__sigs === "object" && !Array.isArray(incoming.__sigs)
      ? incoming.__sigs as Record<string, string>
      : {};
    const lineSig = await resolveLineSignature(body, auth, incomingSigs.line || existingSigs.line || "");
    if (!lineSig) {
      return { ok: false, success: false, error: "missing_signature", message: "Your e-signature is not on this account yet. Ask admin to upload it on Users, or place it on the Line Manager box once." };
    }
    const patch = lineConfirmPatch(ex, lineSig, auth, { ...body, lineManagerUser: resolved.username });
    const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", id);
    if (error) throw error;
    return { ok: true, success: true, id, row: rowToApi({ ...ex, ...patch }, { slim: true }), sentTo: "director" };
  }

  if (staff && !directorOnly && status === "line_approved") {
    const patch = { status: "pending_director", updated_at: isoNow() };
    const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", id);
    if (error) throw error;
    return { ok: true, success: true, id, row: rowToApi({ ...ex, ...patch }, { slim: true }) };
  }

  if (staff && !directorOnly && !isLockedStatus(status) && status !== "line_approved") {
    const problem = leaveDaysProblem(ex, await readHrEmployees());
    if (problem) return { ok: false, success: false, error: "days_problem", message: problem + " Then send the paper again." };
    const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
    if (wantsSkipLine(body)) {
      existing.__assign = { skipLine: true };
      const patch: Record<string, unknown> = {
        status: "pending_director",
        line_manager_signed_at: "",
        line_manager_status: "",
        updated_at: isoNow(),
      };
      if (!String(stampMap(ex).emp || "").trim()) {
        const stamp = await employeeAccountStamp(String(ex.emp_name || ""), String(ex.emp_code || ""));
        if (stamp) {
          placeEmployeeStamp(existing, stamp);
          if (!String(ex.emp_signed_at || "").trim()) patch.emp_signed_at = isoNow().slice(0, 10);
        }
      }
      patch.entitlements = entitlementsJson(existing);
      const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", id);
      if (error) throw error;
      return {
        ok: true,
        success: true,
        id,
        row: rowToApi({ ...ex, ...patch }, { slim: true }),
        sentTo: "director",
        skippedLine: true,
      };
    }
    const assignee = await resolveAssignee(body);
    if (!assignee.ok) {
      return { ok: false, success: false, error: "missing_assignee", message: assignee.message };
    }
    existing.__assign = { username: assignee.username, name: assignee.name };
    const patch = {
      status: "pending_line",
      line_manager_name: assignee.name,
      line_manager_signed_at: "",
      line_manager_status: "",
      entitlements: entitlementsJson(existing),
      updated_at: isoNow(),
    };
    const { error } = await sb().from("hr_leave_requests").update(patch).eq("id", id);
    if (error) throw error;
    try {
      await grantHrLineAccess(assignee.username);
    } catch (_e) { /* account may not exist yet */ }
    try {
      const emp = String(ex.emp_name || "").trim();
      const kind = String(ex.leave_type || "Leave").trim() || "Leave";
      await notifyUsers_([assignee.username], "Leave paper assigned", emp ? emp + " — " + kind : kind, {
        type: "hr_assign",
        deptPage: "hr-leave.html",
        issueId: id,
      });
    } catch (_e) { /* a missed alert must not undo the assignment */ }
    return {
      ok: true,
      success: true,
      id,
      row: rowToApi({ ...ex, ...patch }, { slim: true }),
      assignedTo: assignee.username,
      assignedName: assignee.name,
    };
  }

  if (director && status === "pending_director") {
    await healUnconfirmedLeaveDays();
    const { data: fresh } = await sb().from("hr_leave_requests").select("*").eq("id", id).maybeSingle();
    const paper = (fresh || ex) as Record<string, unknown>;
    const existing = parseEntitlements(paper.entitlements) as Record<string, unknown>;
    const existingSigs = existing.__sigs && typeof existing.__sigs === "object" && !Array.isArray(existing.__sigs)
      ? existing.__sigs as Record<string, string>
      : {};
    const incoming = parseEntitlements(body.entitlements) as Record<string, unknown>;
    const incomingSigs = incoming.__sigs && typeof incoming.__sigs === "object" && !Array.isArray(incoming.__sigs)
      ? incoming.__sigs as Record<string, string>
      : {};
    const directorSig = await resolveDirectorSignature(body, auth, incomingSigs.director || existingSigs.director || "");
    if (!directorSig) {
      return { ok: false, success: false, error: "missing_signature", message: "Your e-signature is not on this account yet. Ask admin to upload it on Users, or place it on the Director box once." };
    }
    if (String(paper.status || "") !== "pending_director") {
      return { ok: false, success: false, error: "bad_status", message: "This paper is not waiting for the director." };
    }
    const problem = leaveDaysProblem(paper, await readHrEmployees());
    if (problem) return { ok: false, success: false, error: "days_problem", message: daysProblemForDirector(problem) };
    const patch = directorConfirmPatch(paper, directorSig, auth, body);
    const by = String(auth.username || "");
    const saved = await saveDirectorConfirm_(paper, patch, by, await takeLeaveDays(chargeOf(paper), by));
    if (!saved) {
      return { ok: false, success: false, error: "bad_status", message: "This paper is not waiting for the director." };
    }
    try {
      const users = await loadUsernames();
      const signers = signerMap(paper);
      const assigned = resolveAssignedAccount(paper, users);
      const created = normalizeWorkerId(paper.created_by);
      const notify = [signers.line, assigned.username, signers.emp, created].filter((u) => u && u !== me);
      const emp = String(paper.emp_name || "").trim();
      const kind = String(paper.leave_type || "Leave").trim() || "Leave";
      await notifyUsers_(notify, "Director confirmed", emp ? emp + " — " + kind : kind, {
        type: "hr_assign",
        event: "director_approved",
        deptPage: "hr-leave.html",
        issueId: id,
      });
    } catch (_e) { /* a missed alert must not undo the director's confirm */ }
    return { ok: true, success: true, id, row: rowToApi({ ...paper, ...patch }, { slim: true }) };
  }

  if (!staff && !director && !isHrLine(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  return { ok: false, success: false, error: "bad_status", message: "This paper cannot be confirmed in its current status." };
}

function confirmSignerPatch(
  ex: Record<string, unknown>,
  body: Record<string, unknown>,
  auth: AuthOk,
  slot: "emp" | "line",
  users: Array<{ username: string }>,
  sig: string,
): { ok: true; patch: Record<string, unknown> } | { ok: false; message: string } {
  const status = String(ex.status || "submitted");
  const staff = isHrStaff(auth);
  const me = normalizeWorkerId(auth.username);
  if (!sig) {
    return { ok: false, message: "Your e-signature is not on this account yet. Ask admin to upload it on Users, or place it on the box once." };
  }
  if (slot === "emp") {
    if (!isHrEmpWrite(auth) && !staff) return { ok: false, message: "Not allowed." };
    const inbox = !isLockedStatus(status);
    if (inbox) {
      if (!staff && !employeeOwnsPaper(ex, me)) {
        return { ok: false, message: "You can only stamp the Employee box on your own leave paper." };
      }
    } else if (status === "pending_line") {
      if (!isHrEmpWrite(auth)) return { ok: false, message: "Not allowed." };
      if (!staff) {
        const resolved = resolveAssignedAccount(ex, users);
        if (resolved.username !== me && !employeeOwnsPaper(ex, me)) {
          return { ok: false, message: "You can only put the Employee e-signature on your paper, or on a paper waiting for you." };
        }
      }
    } else {
      return { ok: false, message: "This paper cannot take an Employee e-signature now." };
    }
    let sendToDirector = false;
    if (status === "pending_line") {
      const resolved = resolveAssignedAccount(ex, users);
      sendToDirector = paperSkipsLine(ex) || resolved.username === me;
    }
    return { ok: true, patch: empConfirmPatch(ex, sig, { sendToDirector, username: me }) };
  }
  if (status !== "pending_line") {
    return { ok: false, message: "This paper is not waiting for you as line manager." };
  }
  const resolved = resolveAssignedAccount(ex, users);
  if (resolved.username !== me && !paperAssignedToUser(ex, me)) {
    return {
      ok: false,
      message: resolved.name
        ? ("This paper is waiting for " + resolved.name + " to sign.")
        : "This paper is waiting for the assigned line manager.",
    };
  }
  const assign = assignFromRow(ex);
  return {
    ok: true,
    patch: lineConfirmPatch(ex, sig, auth, {
      lineManagerUser: resolved.username,
      lineManagerName: assign.name || String(ex.line_manager_name || ""),
      lineManagerSignedAt: String(body.lineManagerSignedAt || "").trim(),
    }),
  };
}

async function confirmSignerBatch(body: Record<string, unknown>, auth: AuthOk, slot: "emp" | "line") {
  const raw = Array.isArray(body.ids) ? body.ids : [];
  const ids = [...new Set(raw.map((v) => String(v || "").trim()).filter(Boolean))].slice(0, 80);
  if (!ids.length) return { ok: false, success: false, error: "missing_id", message: "Select at least one paper." };
  const sig = await resolveLineSignature(body, auth, "");
  if (!sig) {
    return { ok: false, success: false, error: "missing_signature", message: "Your e-signature is not on this account yet. Ask admin to upload it on Users, or place it on the box once." };
  }
  const users = await loadUsernames();
  const { data: rows, error } = await sb().from("hr_leave_requests").select("*").in("id", ids);
  if (error) throw error;
  const byId = new Map((rows || []).map((r) => [String(r.id || ""), r]));
  const confirmed: string[] = [];
  const failed: Array<{ id: string; message: string }> = [];
  await Promise.all(ids.map(async (id) => {
    const ex = byId.get(id);
    if (!ex) {
      failed.push({ id, message: "Leave request not found." });
      return;
    }
    const decided = confirmSignerPatch(ex, body, auth, slot, users, sig);
    if (!decided.ok) {
      failed.push({ id, message: decided.message });
      return;
    }
    const { error: upErr } = await sb().from("hr_leave_requests").update(decided.patch).eq("id", id);
    if (upErr) {
      failed.push({ id, message: "Could not save." });
      return;
    }
    confirmed.push(id);
  }));
  if (!confirmed.length) {
    return {
      ok: false,
      success: false,
      error: "confirm_failed",
      message: (failed[0] && failed[0].message) || "Confirm failed",
      confirmed: 0,
      failed,
    };
  }
  return { ok: true, success: true, confirmed: confirmed.length, ids: confirmed, failed };
}

export async function handleConfirmHrLeaveRequests(body: Record<string, unknown>, auth: AuthOk) {
  const slot = requestedSignBox(body);
  if (slot === "emp" || slot === "line") return confirmSignerBatch(body, auth, slot);
  if (!isHrDirector(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Only the director can confirm these papers." };
  }
  await healUnconfirmedLeaveDays();
  const raw = Array.isArray(body.ids) ? body.ids : [];
  const ids = [...new Set(raw.map((v) => String(v || "").trim()).filter(Boolean))].slice(0, 200);
  if (!ids.length) return { ok: false, success: false, error: "missing_id", message: "Select at least one paper." };
  const directorSig = await resolveDirectorSignature(body, auth);
  if (!directorSig) {
    return { ok: false, success: false, error: "missing_signature", message: "Your e-signature is not on this account yet. Ask admin to upload it on Users, or place it on the Director box once." };
  }
  const { data: rows, error } = await sb().from("hr_leave_requests").select("*").in("id", ids);
  if (error) throw error;
  const pending = (rows || []).filter((r) => String(r.status || "") === "pending_director");
  const extra = {
    directorName: String(body.directorName || auth.username || "").trim(),
    directorSignedAt: String(body.directorSignedAt || "").trim(),
    scanPlace: body.scanPlace,
  };
  const confirmed: string[] = [];
  const failed: Array<{ id: string; message: string }> = [];
  const by = String(auth.username || "");
  const people = await readHrEmployees();
  const ready = pending.filter((ex) => {
    const problem = leaveDaysProblem(ex, people);
    if (problem) failed.push({ id: String(ex.id || ""), message: paperLabel(ex) + ": " + problem });
    return !problem;
  });
  // Leave days for all these papers in one Employees save, then the papers.
  const taken = await takeLeaveDays(ready.flatMap(chargeOf), by);
  // Save the papers in small parallel groups (fast, without flooding the database).
  for (let i = 0; i < ready.length; i += 20) {
    await Promise.all(ready.slice(i, i + 20).map(async (ex) => {
      const patch = directorConfirmPatch(ex, directorSig, auth, extra);
      try {
        if (await saveDirectorConfirm_(ex, patch, by, taken)) confirmed.push(String(ex.id || ""));
      } catch (err) {
        console.error("director confirm failed", err);
        failed.push({ id: String(ex.id || ""), message: paperLabel(ex) + ": could not be saved, confirm it again." });
      }
    }));
  }
  if (failed.length) {
    // Not ok, so the page shows this message and loads the list again: the papers left are still there.
    const n = confirmed.length;
    return {
      ok: false,
      success: false,
      error: "some_not_confirmed",
      message: (n ? n + (n === 1 ? " paper" : " papers") + " confirmed. " : "") + "Not confirmed: " +
        failed.slice(0, 3).map((f) => f.message).join(" ") + (failed.length > 3 ? " And " + (failed.length - 3) + " more." : "") +
        " Tell HR.",
      confirmed: n,
      ids: confirmed,
      failed,
    };
  }
  return { ok: true, success: true, confirmed: confirmed.length, ids: confirmed };
}

export async function handleRejectHrLeaveRequest(body: Record<string, unknown>, auth: AuthOk) {
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id", message: "Request id is required." };
  if (!isHrDirector(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Only the director can reject a pending paper." };
  }
  await healUnconfirmedLeaveDays();
  const { data: ex } = await sb().from("hr_leave_requests").select("*").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found", message: "Leave request not found." };
  if (String(ex.status || "") !== "pending_director") {
    return { ok: false, success: false, error: "bad_status", message: "Only Pending Director papers can be rejected." };
  }
  const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
  const existingSigs = existing.__sigs && typeof existing.__sigs === "object" && !Array.isArray(existing.__sigs)
    ? { ...(existing.__sigs as Record<string, string>) }
    : {};
  existingSigs.director = "";
  const merged: Record<string, unknown> = { ...existing, __sigs: existingSigs, __daysCharged: false };
  if (existing.__scan && typeof existing.__scan === "object" && !Array.isArray(existing.__scan)) {
    const scan = { ...(existing.__scan as Record<string, unknown>) };
    scan.directorSig = "";
    merged.__scan = scan;
  }
  const patch = {
    status: "rejected",
    director_name: "",
    director_signed_at: "",
    director_status: "rejected",
    entitlements: entitlementsJson(merged),
    updated_at: isoNow(),
  };
  const { data: rejected, error } = await sb().from("hr_leave_requests").update(patch).eq("id", id).eq("status", "pending_director").select("id");
  if (error) throw error;
  if (rejected && rejected.length) {
    await giveBackDays(ex, String(auth.username || ""), "Director rejected paper " + paperLabel(ex));
  }
  return { ok: true, success: true, id, row: rowToApi({ ...ex, ...patch }, { slim: true }) };
}

const ARCHIVE_KEYS = new Set([
  "annual",
  "bereavement",
  "lateness",
  "marriage",
  "sick",
  "unpaid",
  "other",
]);

const FILE_COMPLETED = new Set(["completed", "processed", "director_approved"]);

function rpcMissing_(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "");
  return code === "PGRST202" || /could not find the function/i.test(msg) || /schema cache/i.test(msg);
}

/** Used only if the file_hr_leave_requests SQL function is not installed yet. */
async function fileHrLeaveRequestsFallback_(ids: string[], archive: string, now: string): Promise<number> {
  const filedOn = now.slice(0, 10);
  let filed = 0;
  for (let i = 0; i < ids.length; i += 40) {
    const chunk = ids.slice(i, i + 40);
    const { data: rows, error } = await sb().from("hr_leave_requests").select("id,status,entitlements").in("id", chunk);
    if (error) throw error;
    const jobs = (rows || []).filter((ex) => FILE_COMPLETED.has(String(ex.status || "").trim().toLowerCase()));
    for (let j = 0; j < jobs.length; j += 8) {
      const slice = jobs.slice(j, j + 8);
      await Promise.all(slice.map(async (ex) => {
        const existing = parseEntitlements(ex.entitlements) as Record<string, unknown>;
        const merged: Record<string, unknown> = { ...existing };
        if (archive) {
          merged.__archive = archive;
          merged.__filedOn = filedOn;
        } else {
          delete merged.__archive;
          delete merged.__filedOn;
        }
        const { error: upErr } = await sb().from("hr_leave_requests").update({
          entitlements: entitlementsJson(merged),
          updated_at: now,
        }).eq("id", ex.id);
        if (upErr) throw upErr;
      }));
      filed += slice.length;
    }
  }
  return filed;
}

export async function handleFileHrLeaveRequests(body: Record<string, unknown>, auth: AuthOk) {
  if (!canWrite(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Read-only accounts cannot file leave requests." };
  }
  const rawIds = Array.isArray(body.ids) ? body.ids : [];
  const ids = rawIds.map((x) => String(x || "").trim()).filter(Boolean);
  const archive = String(body.archive || "").trim().toLowerCase();
  if (!ids.length) {
    return { ok: false, success: false, error: "missing_ids", message: "Select at least one paper." };
  }
  if (ids.length > 500) {
    return { ok: false, success: false, error: "too_many", message: "Move fewer papers at a time." };
  }
  if (archive && !ARCHIVE_KEYS.has(archive)) {
    return { ok: false, success: false, error: "bad_section", message: "Choose a leave section." };
  }
  const now = isoNow();
  const { data, error } = await sb().rpc("file_hr_leave_requests", {
    p_ids: ids,
    p_archive: archive,
    p_filed_on: now.slice(0, 10),
    p_updated_at: now,
  });
  if (error) {
    if (!rpcMissing_(error)) throw error;
    const filed = await fileHrLeaveRequestsFallback_(ids, archive, now);
    return { ok: true, success: true, filed };
  }
  return { ok: true, success: true, filed: Number(data) || 0 };
}

type PdfAnnualPerson = {
  empName: string;
  empDepartment: string;
  empCode: string;
  empDivision: string;
  empJobTitle: string;
  daysOut: string;
  requested: string;
};

const PDF_ANNUAL_PEOPLE: PdfAnnualPerson[] = [
  { empName: "Barzi Law Braim Ali", empDepartment: "MEP", empCode: "101807", empDivision: "Electrical", empJobTitle: "Electrical Engineer", daysOut: "1 day (due to Lateness)", requested: "1" },
  { empName: "Hoshang Ali Ibrahim", empDepartment: "Head Office", empCode: "100489", empDivision: "Procurement", empJobTitle: "HOP", daysOut: "1 day (due to Lateness)", requested: "1" },
  { empName: "Barzan Sherzad Burhan", empDepartment: "Civil & Infrastructure", empCode: "100106", empDivision: "Civil", empJobTitle: "Camp Supervisor", daysOut: "1 day (due to Lateness)", requested: "1" },
  { empName: "Aso Assad Heni Ahmed", empDepartment: "MEP", empCode: "101477", empDivision: "Electrical", empJobTitle: "Administration Coordinator", daysOut: "3 days (due to not compline with F.P and Lateness)", requested: "3" },
  { empName: "Dilan Abdulsatar Jawhar", empDepartment: "Head Office", empCode: "101447", empDivision: "", empJobTitle: "Data Entry Associate", daysOut: "1 day (due to not compline with F.P and Lateness)", requested: "1" },
  { empName: "Delan Mahdi Fard", empDepartment: "Head Office", empCode: "100733", empDivision: "", empJobTitle: "Administrative Assistant", daysOut: "3.5 days (due to not compline with F.P and Lateness)", requested: "3.5" },
  { empName: "Farman Fareed Hussain", empDepartment: "Head Office", empCode: "100068", empDivision: "Procurement", empJobTitle: "Driver", daysOut: "half day (due to not compline with F.P and Lateness)", requested: "0.5" },
  { empName: "Mohammed Abdulkhaliq Hamasharif", empDepartment: "Head Office", empCode: "101786", empDivision: "", empJobTitle: "Lawyer", daysOut: "1 day (due to Lateness)", requested: "1" },
  { empName: "Marwan Deyab Saeed", empDepartment: "Head Office", empCode: "100195", empDivision: "", empJobTitle: "Operation Coordinator", daysOut: "2 days (due to not compline with F.P and Lateness)", requested: "2" },
  { empName: "Ibrahim Mahdi Nader", empDepartment: "Civil & Infrastructure", empCode: "100635", empDivision: "Cleaning", empJobTitle: "Cleaning T.L", daysOut: "2.5 days (due to not compline with F.P)", requested: "2.5" },
  { empName: "Karzan Jamal Omer", empDepartment: "MEP", empCode: "100264", empDivision: "Mechanical", empJobTitle: "Supervisor", daysOut: "3 days (due to not compline with F.P and Lateness)", requested: "3" },
  { empName: "Mahmood Jamal Hashim", empDepartment: "MEP", empCode: "100988", empDivision: "HVAC", empJobTitle: "Supervisor", daysOut: "3 days (due to Lateness)", requested: "3" },
  { empName: "Abdulstar Ahmed Maaroof", empDepartment: "MEP", empCode: "100054", empDivision: "Power", empJobTitle: "Sub-Station Supervisor", daysOut: "3 days (due to not compline with F.P and Lateness)", requested: "3" },
  { empName: "Adnan Abdulrahman Sulaiman", empDepartment: "Landscape", empCode: "100115", empDivision: "", empJobTitle: "HOD", daysOut: "3 days (due to not compline with F.P and Lateness)", requested: "3" },
  { empName: "Adnan Ahmed Khdhir", empDepartment: "Civil & Infrastructure", empCode: "100184", empDivision: "Civil", empJobTitle: "Skilled Worker", daysOut: "2 days (due to not compline with F.P)", requested: "2" },
];

function pdfAnnualId(n: number): string {
  return `hrlv-pdf-annual-${String(n).padStart(2, "0")}`;
}

function pdfAnnualEntitlements(requested: string): string {
  const empty = { annualBalance: "", available: "", requested: "", remaining: "" };
  return JSON.stringify({
    lateness: { ...empty },
    annual: { annualBalance: "", available: "", requested, remaining: "" },
    sick: { ...empty },
    unpaid: { ...empty },
    bereavement: { ...empty },
    marriage: { ...empty },
    other: { ...empty },
  });
}

export async function handleSeedHrPdfAnnualPapers(_body: Record<string, unknown>, auth: AuthOk) {
  if (!canWrite(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Read-only accounts cannot save leave requests." };
  }
  if (currentCompany() !== "E2") {
    return { ok: false, success: false, error: "not_allowed", message: "The PDF annual papers belong to E2." };
  }
  const ids = PDF_ANNUAL_PEOPLE.map((_, i) => pdfAnnualId(i + 1));
  const { data: existingRows, error: existingErr } = await sb().from("hr_leave_requests").select("*").in("id", ids);
  if (existingErr) throw existingErr;
  const byId = new Map((existingRows || []).map((r) => [String(r.id), r as Record<string, unknown>]));
  const allRows = await selectAllRows<Record<string, unknown>>("hr_leave_requests", {
    columns: "id,num,emp_name,emp_code,leave_type,start_date",
  });
  let maxNum = 0;
  for (const r of allRows) {
    const n = Number(r.num || 0);
    if (n > maxNum) maxNum = n;
  }
  const now = isoNow();
  const upserts: Record<string, unknown>[] = [];
  for (let i = 0; i < PDF_ANNUAL_PEOPLE.length; i++) {
    const p = PDF_ANNUAL_PEOPLE[i];
    const id = ids[i];
    const ex = byId.get(id);
    if (!ex) continue;
    const existingNum = Number(ex?.num || 0);
    const num = existingNum > 0 ? existingNum : ++maxNum;
    const n = i + 1;
    upserts.push({
      id,
      num,
      emp_name: p.empName,
      emp_department: p.empDepartment,
      emp_code: p.empCode,
      emp_division: p.empDivision,
      emp_job_title: p.empJobTitle,
      replacement: "",
      start_date: "2026-08-01",
      end_date: "2026-08-30",
      days_out: p.daysOut,
      leave_type: "Annual Leave",
      leave_other: "",
      emp_signature: String(ex?.emp_signature || ""),
      emp_signed_at: String(ex?.emp_signed_at || "2026-08-01"),
      line_manager_name: String(ex?.line_manager_name || ""),
      line_manager_signed_at: String(ex?.line_manager_signed_at || ""),
      line_manager_status: String(ex?.line_manager_status || ""),
      director_name: String(ex?.director_name || ""),
      director_signed_at: String(ex?.director_signed_at || ""),
      director_status: String(ex?.director_status || ""),
      entitlements: pdfAnnualEntitlements(p.requested),
      hr_comment: `PDF page ${n} of 15 — Lateness vcations`,
      hr_signature: String(ex?.hr_signature || ""),
      hr_signed_at: String(ex?.hr_signed_at || ""),
      status: String(ex?.status || "submitted") || "submitted",
      created_by: String(ex?.created_by || auth.username || ""),
      created_at: String(ex?.created_at || now),
      updated_at: now,
    });
  }
  if (upserts.length) {
    const { error } = await sb().from("hr_leave_requests").upsert(upserts);
    if (error) throw error;
  }

  const extraIds = allRows
    .filter((r) => {
      const id = String(r.id || "");
      if (ids.includes(id)) return false;
      return String(r.emp_name || "") === "Barzi Law Braim Ali"
        && String(r.leave_type || "") === "Annual Leave"
        && String(r.start_date || "") === "2026-08-01";
    })
    .map((r) => String(r.id));
  if (extraIds.length) {
    const { error: delErr } = await sb().from("hr_leave_requests").delete().in("id", extraIds);
    if (delErr) throw delErr;
  }

  return { ok: true, success: true, updated: upserts.length, removed: extraIds.length };
}

const HR_EMPLOYEES_KEY = "hr_employees_v1";

export type HrPerson = {
  code: string;
  name: string;
  job: string;
  department: string;
  section: string;
  group: string;
  route: "line" | "director";
  managerCode: string;
  daysBalance: number | null;
  active: boolean;
  updatedAt: string;
  /** YYYY-MM-DD; empty = not saved on the person. */
  joiningDate?: string;
};

function cleanIsoDate(raw: unknown): string {
  const s = String(raw ?? "").trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : "";
}

/** Days this paper really took from days left (saved when it was confirmed; older papers: the old rule). */
function takenDays(ex: Record<string, unknown>): number {
  const taken = (parseEntitlements(ex.entitlements) as Record<string, unknown>).__daysTaken;
  return typeof taken === "number" && Number.isFinite(taken) ? taken : leaveDaysOldRule(ex.days_out);
}

function parseDaysBalance(raw: unknown): number | null {
  if (raw == null || String(raw).trim() === "") return null;
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n)) return null;
  return roundDays(n);
}

function cleanPersonText(raw: unknown): string {
  return String(raw || "").trim().replace(/\s+/g, " ");
}

/** Days left and joining dates used to come from fixed tables in this folder (public on GitHub).
 *  2026-11-30: they were copied into the saved Employees list once, so the list is the only source now. */
function withDaysLeft(person: HrPerson): HrPerson {
  return person;
}

function asHrPerson(raw: Record<string, unknown>): HrPerson {
  const managerCode = cleanPersonText(raw.managerCode);
  const route = managerCode && String(raw.route || "").trim().toLowerCase() !== "director" ? "line" : "director";
  return {
    code: cleanPersonText(raw.code),
    name: cleanPersonText(raw.name),
    job: cleanPersonText(raw.job),
    department: cleanPersonText(raw.department),
    section: cleanPersonText(raw.section),
    group: cleanPersonText(raw.group) || cleanPersonText(raw.department) || "Employees",
    route: route === "line" && managerCode ? "line" : "director",
    managerCode: route === "line" ? managerCode : "",
    daysBalance: parseDaysBalance(raw.daysBalance),
    active: raw.active !== false,
    updatedAt: String(raw.updatedAt || "").slice(0, 10),
    joiningDate: cleanIsoDate(raw.joiningDate),
  };
}

export async function readHrEmployees(): Promise<HrPerson[]> {
  const key = companyKey(HR_EMPLOYEES_KEY);
  return (await loadEmployeeList(key)).people;
}

type EmployeeList = { key: string; people: HrPerson[]; settings: Record<string, unknown>; exists: boolean; stamp: string | null };

async function loadEmployeeList(key = companyKey(HR_EMPLOYEES_KEY)): Promise<EmployeeList> {
  const { data, error } = await sb().from("ui_settings").select("settings,updated_at").eq("key", key).maybeSingle();
  if (error) throw error;
  const settings = (data?.settings || {}) as Record<string, unknown>;
  const stored = Array.isArray(settings.people) ? settings.people as Record<string, unknown>[] : null;
  const list = { key, settings, exists: !!data, stamp: data?.updated_at ? String(data.updated_at) : null };
  // E3 has its own list: no E2 seed, no E2 fixes, no E2 days-left table.
  if (currentCompany() !== "E2") return { ...list, people: stored ? stored.map((row) => asHrPerson(row)) : [] };
  if (stored) {
    const people = stored.map((row) => asHrPerson(row));
    const fixed = people.map((person) => {
      let next = person;
      if (person.code === "101501" && person.name.trim().toLowerCase() === "hamat hasan ahmad rasool") {
        next = { ...next, name: "Halmat Hasan Ahmad Rasool", updatedAt: "2026-09-27" };
      }
      if (next.code === "100420" && next.route !== "director") {
        next = { ...next, route: "director" as const, managerCode: "", updatedAt: "2026-09-27" };
      }
      return withDaysLeft(next);
    });
    // Saved with the next change of the list; until then every read corrects it the same way.
    return { ...list, people: fixed };
  }
  // The first-install list (names of every employee) was removed from GitHub on 2026-11-30.
  // The saved list has existed since 2026-09-26, so an empty answer here means the row is missing.
  return { ...list, people: [] };
}

/** Saves the list only when nobody else saved it after it was read. false = somebody did. */
async function saveEmployeeList(list: EmployeeList, people: HrPerson[], extra: Record<string, unknown>): Promise<boolean> {
  const settings = { ...list.settings, ...extra, people };
  const old = list.stamp ? Date.parse(list.stamp) : NaN;
  const updated_at = new Date(Number.isFinite(old) ? Math.max(Date.now(), old + 1) : Date.now()).toISOString();
  if (!list.exists) {
    const { error } = await sb().from("ui_settings").insert({ key: list.key, settings, updated_at });
    if (error && String((error as { code?: string }).code || "") === "23505") return false;
    if (error) throw error;
    return true;
  }
  const q = sb().from("ui_settings").update({ settings, updated_at }).eq("key", list.key);
  const { data, error } = await (list.stamp ? q.eq("updated_at", list.stamp) : q.is("updated_at", null)).select("key");
  if (error) throw error;
  return Array.isArray(data) && data.length > 0;
}

/** Papers whose days were taken: [paper id, employee code, days]. Saved in the same row as the days left,
 *  so a confirm that is tried again can never take the days twice. */
type TakenMark = [string, string, number];
const TAKEN_MARKS_KEPT = 400;

/** The only way to change the Employees list (2027-01-02). Two people saving at the same moment: the second
 *  one reads the list again and makes its change on top, so nothing is lost. Short connection faults are retried.
 *  `change` may run more than once: it must only work on what it is given. */
async function changeHrEmployees<T>(
  change: (people: HrPerson[], taken: TakenMark[]) => { save: boolean; out: T },
): Promise<T> {
  let fault: unknown = null;
  let sent: { rev: string; out: T } | null = null;
  for (let turn = 0; turn < 8; turn++) {
    if (turn) await new Promise((r) => setTimeout(r, Math.min(1000, 30 * 2 ** turn) * (0.5 + Math.random() / 2)));
    try {
      const list = await loadEmployeeList();
      // The last save was written although its answer never came back.
      if (sent && list.settings.rev === sent.rev) return sent.out;
      const taken = (Array.isArray(list.settings.taken) ? list.settings.taken : []) as TakenMark[];
      const { save, out } = change(list.people, taken);
      if (!save) return out;
      sent = { rev: crypto.randomUUID(), out };
      if (await saveEmployeeList(list, list.people, { taken: taken.slice(-TAKEN_MARKS_KEPT), rev: sent.rev })) return out;
      sent = null;
      fault = null;
    } catch (err) {
      fault = err;
    }
  }
  throw fault || new Error("The Employees list is busy. Try again.");
}

function leaveDaysCharged(ex: Record<string, unknown>): boolean {
  const ents = parseEntitlements(ex.entitlements) as Record<string, unknown>;
  const flag = ents.__daysCharged;
  if (flag === false || flag === "false" || flag === 0) return false;
  return true;
}

function markDaysCharged(entitlements: unknown, days?: number): string {
  const ents = parseEntitlements(entitlements) as Record<string, unknown>;
  ents.__daysCharged = true;
  if (days != null) ents.__daysTaken = days;
  return entitlementsJson(ents);
}

type DaysCharge = { id: string; code: string; days: number; note: string };

/* Takes the days of these papers off the Employees list, all in one save. Done BEFORE the papers are saved as
 * confirmed: if that save fails, the papers still wait for the director and the next try does not take the days
 * again (TakenMark). Gives back the days taken per paper id. */
async function takeLeaveDays(charges: DaysCharge[], by = ""): Promise<Map<string, number>> {
  const list = charges.filter((c) => c.code && c.days);
  if (!list.length) return new Map();
  const done = await changeHrEmployees((people, taken) => {
    const days = new Map<string, number>();
    const logs: Array<{ person: HrPerson; from: number; to: number; note: string }> = [];
    for (const c of list) {
      const mark = taken.find((m) => m[0] === c.id);
      if (mark) {
        days.set(c.id, mark[2]);
        continue;
      }
      const person = people.find((row) => row.code === c.code && row.active);
      if (!person || person.daysBalance == null) continue;
      const from = person.daysBalance;
      person.daysBalance = roundDays(from - c.days);
      taken.push([c.id, c.code, c.days]);
      days.set(c.id, c.days);
      logs.push({ person: { ...person }, from, to: person.daysBalance, note: c.note });
    }
    return { save: logs.length > 0, out: { days, logs } };
  });
  for (const l of done.logs) {
    await logEmployeeChange(by, "days", l.person, [{ field: "Days left", from: daysLeftWords(l.from), to: daysLeftWords(l.to) }], l.note);
  }
  return done.days;
}

/** A paper that is deleted or rejected gives back exactly the days it took (nothing when it took none). */
async function giveBackDays(ex: Record<string, unknown>, by: string, note: string) {
  const id = String(ex.id || "");
  const log = await changeHrEmployees((people, taken) => {
    const at = taken.findIndex((m) => m[0] === id);
    const mark = at >= 0 ? taken[at] : null;
    if (at >= 0) taken.splice(at, 1);
    const days = leaveDaysCharged(ex) ? takenDays(ex) : mark ? mark[2] : 0;
    const code = String(ex.emp_code || "").trim() || (mark ? mark[1] : "");
    const person = days ? people.find((row) => row.code === code && row.active) : undefined;
    if (!person || person.daysBalance == null) return { save: !!mark, out: null };
    const from = person.daysBalance;
    person.daysBalance = roundDays(from + days);
    return { save: true, out: { person: { ...person }, from, to: person.daysBalance } };
  });
  if (log) await logEmployeeChange(by, "days", log.person, [{ field: "Days left", from: daysLeftWords(log.from), to: daysLeftWords(log.to) }], note);
}

/** Why this paper cannot take its days ("" = it can). E2 only: E3 does not keep days left for everyone. */
export function leaveDaysProblem(ex: Record<string, unknown>, people: HrPerson[]): string {
  if (currentCompany() !== "E2" || leaveDaysCharged(ex)) return "";
  const code = String(ex.emp_code || "").trim();
  const name = String(ex.emp_name || "").trim() || "This employee";
  if (!code) return name + " has no employee code on this paper.";
  const person = people.find((row) => row.code === code && row.active);
  if (!person) return name + " (code " + code + ") is not on the Employees list. Add this employee, or correct the code on the paper.";
  if (person.daysBalance == null) return person.name + " has no days left number. Write it on the Employees list first.";
  const text = String(ex.days_out || "").trim();
  if (readLeaveDays(text) == null) {
    return (text ? "The app cannot read \u201c" + text + "\u201d as days." : "The number of days is empty.") +
      " Write it like: 3 days, half day, 2 hours, or 2 days and 3 hours.";
  }
  return "";
}
function daysProblemForDirector(problem: string): string {
  return problem + " The paper is still waiting for you. Tell HR, or reject it so HR can correct it.";
}

/** Saves one confirmed paper whose days were already taken. */
async function saveDirectorConfirm_(
  ex: Record<string, unknown>,
  patch: Record<string, unknown>,
  by: string,
  taken: Map<string, number>,
): Promise<boolean> {
  const id = String(ex.id || "").trim();
  patch.entitlements = markDaysCharged(patch.entitlements, leaveDaysCharged(ex) ? undefined : taken.get(id) ?? leaveDaysOf(ex.days_out));
  let fault: unknown = null;
  for (let turn = 0; turn < 3; turn++) {
    if (turn) await new Promise((r) => setTimeout(r, 150 * turn));
    const { data, error } = await sb()
      .from("hr_leave_requests")
      .update(patch)
      .eq("id", id)
      .eq("status", "pending_director")
      .select("id");
    if (!error && Array.isArray(data) && data.length > 0) return true;
    fault = error;
    const now = await sb().from("hr_leave_requests").select("status,updated_at").eq("id", id).maybeSingle();
    if (now.error) continue;
    const status = String(now.data?.status || "");
    if (status === "pending_director") continue;
    if (FILE_COMPLETED.has(status)) {
      // Ours, when only the answer was lost; otherwise somebody confirmed it a moment earlier.
      return !!error && Date.parse(String(now.data?.updated_at)) === Date.parse(String(patch.updated_at));
    }
    // Rejected or deleted while it was being confirmed.
    await giveBackDays({ ...ex, entitlements: JSON.stringify({ __daysCharged: false }) }, by, "Paper " + paperLabel(ex) + " was not confirmed");
    return false;
  }
  throw fault || new Error("Could not save. Try again.");
}

function chargeOf(ex: Record<string, unknown>): DaysCharge[] {
  return leaveDaysCharged(ex) ? [] : [{
    id: String(ex.id || "").trim(),
    code: String(ex.emp_code || "").trim(),
    days: leaveDaysOf(ex.days_out),
    note: "Director confirmed paper " + paperLabel(ex),
  }];
}

const DAYS_ON_CONFIRM_KEY = "hr_days_on_director_confirm";

/** Set once the one-time heal below has finished; it never needs to run again in this instance. */
let healLeaveDaysDone = false;

async function healUnconfirmedLeaveDays() {
  if (currentCompany() !== "E2") return;
  if (healLeaveDaysDone) return;
  const { data: flagRow, error: flagErr } = await sb().from("ui_settings").select("settings, updated_at").eq("key", DAYS_ON_CONFIRM_KEY).maybeSingle();
  if (flagErr) throw flagErr;
  const flagged = flagRow && flagRow.settings && typeof flagRow.settings === "object"
    ? flagRow.settings as { done?: boolean }
    : null;
  if (flagged && flagged.done) {
    healLeaveDaysDone = true;
    return;
  }
  if (flagRow) {
    const started = Date.parse(String(flagRow.updated_at || ""));
    if (Number.isFinite(started) && Date.now() - started < 120000) return;
  } else {
    const { error: claimErr } = await sb().from("ui_settings").insert({
      key: DAYS_ON_CONFIRM_KEY,
      settings: { done: false },
      updated_at: isoNow(),
    });
    if (claimErr) return;
  }
  const rows = await selectAllRows<Record<string, unknown>>("hr_leave_requests", {
    columns: "id,status,emp_code,days_out,entitlements",
  });
  const back: Array<{ code: string; days: number }> = [];
  for (const row of rows) {
    const ents = parseEntitlements(row.entitlements) as Record<string, unknown>;
    if (Object.prototype.hasOwnProperty.call(ents, "__daysCharged")) continue;
    const status = String(row.status || "").trim().toLowerCase();
    const kept = status === "completed" || status === "processed" || status === "director_approved";
    ents.__daysCharged = kept;
    const next = entitlementsJson(ents);
    const { error: stampErr } = await sb()
      .from("hr_leave_requests")
      .update({ entitlements: next })
      .eq("id", String(row.id || ""));
    if (stampErr) throw stampErr;
    if (kept) continue;
    const code = String(row.emp_code || "").trim();
    const days = leaveDaysOldRule(row.days_out);
    if (!code || !days) continue;
    back.push({ code, days });
  }
  if (back.length) {
    await changeHrEmployees((people) => {
      for (const b of back) {
        const person = people.find((p) => p.code === b.code && p.active);
        if (person && person.daysBalance != null) person.daysBalance = roundDays(person.daysBalance + b.days);
      }
      return { save: true, out: null };
    });
  }
  const { error: doneErr } = await sb().from("ui_settings").upsert({
    key: DAYS_ON_CONFIRM_KEY,
    settings: { done: true },
    updated_at: isoNow(),
  });
  if (doneErr) throw doneErr;
  healLeaveDaysDone = true;
}

async function applyLeaveDays(code: string, delta: number, by = "", note = "") {
  const days = roundDays(Number(delta));
  if (!code || !days) return;
  const log = await changeHrEmployees((people) => {
    const person = people.find((row) => row.code === code && row.active);
    if (!person || person.daysBalance == null) return { save: false, out: null };
    const from = person.daysBalance;
    person.daysBalance = roundDays(from - days);
    return { save: true, out: { person: { ...person }, from, to: person.daysBalance } };
  });
  if (log) await logEmployeeChange(by, "days", log.person, [{ field: "Days left", from: daysLeftWords(log.from), to: daysLeftWords(log.to) }], note);
}

function paperLabel(ex: Record<string, unknown>): string {
  const num = String(ex.num ?? "").trim();
  return num ? "#" + num : String(ex.id || "");
}

type HrChange = { field: string; from: string; to: string };

// The change log must never block saving an employee or confirming a paper.
async function logEmployeeChange(by: string, action: string, person: HrPerson, changes: HrChange[], note = "") {
  try {
    const { error } = await sb().from("hr_employee_changes").insert({
      by_user: String(by || ""),
      action,
      emp_code: person.code,
      emp_name: person.name,
      changes,
      note,
      company: currentCompany(),
    });
    if (error) console.error("hr_employee_changes insert failed", error.message);
  } catch (err) {
    console.error("hr_employee_changes insert failed", err);
  }
}

/** Report log: one line per deleted leave paper (what it was, who deleted it). */
async function logPaperDeleted(by: string, ex: Record<string, unknown>) {
  const start = fmtDate(ex.start_date);
  const end = fmtDate(ex.end_date);
  const dates = start && end && end !== start ? start + " → " + end : start;
  const type = String(ex.leave_type || "").trim() === "Other" && String(ex.leave_other || "").trim()
    ? "Other (" + String(ex.leave_other).trim() + ")"
    : String(ex.leave_type || "").trim();
  const status = String(ex.status || "").trim().replace(/_/g, " ");
  const paper = [paperLabel(ex), type, dates, String(ex.days_out || "").trim(), status].filter(Boolean).join(" · ");
  await logEmployeeChange(
    by,
    "paper_deleted",
    { code: String(ex.emp_code || "").trim(), name: String(ex.emp_name || "").trim() } as HrPerson,
    [{ field: "Leave paper", from: paper, to: "Deleted" }],
    "Moved to the Recycle Bin",
  );
}

function managerLabel(code: string, all: HrPerson[]): string {
  if (!code) return "Director";
  const mgr = all.find((row) => row.code === code);
  return mgr ? mgr.name : code;
}

function diffHrPerson(prev: HrPerson, next: HrPerson, all: HrPerson[]): HrChange[] {
  const out: HrChange[] = [];
  const add = (field: string, a: unknown, b: unknown) => {
    const from = a == null ? "" : String(a);
    const to = b == null ? "" : String(b);
    if (from !== to) out.push({ field, from, to });
  };
  add("Code", prev.code, next.code);
  add("Name", prev.name, next.name);
  add("Job title", prev.job, next.job);
  add("Department", prev.department, next.department);
  add("Division", prev.section, next.section);
  add("Section", prev.group, next.group);
  add("Line manager", managerLabel(prev.managerCode, all), managerLabel(next.managerCode, all));
  if (prev.daysBalance !== next.daysBalance) add("Days left", daysLeftWords(prev.daysBalance), daysLeftWords(next.daysBalance));
  add("Joining date", prev.joiningDate || "", next.joiningDate || "");
  return out;
}

/** Joining date: saved on the person (E2 dates were copied into the saved list on 2026-11-30). */
function joiningDateFor(person: HrPerson): string {
  return person.joiningDate || "";
}

function publishHrPerson(person: HrPerson, all: HrPerson[]) {
  const mgr = all.find((row) => row.code === person.managerCode);
  return {
    code: person.code,
    name: person.name,
    job: person.job,
    department: person.department,
    section: person.section,
    group: person.group,
    route: person.route,
    managerCode: person.managerCode,
    managerName: mgr ? mgr.name : "",
    managerActive: !!(mgr && mgr.active),
    daysBalance: person.daysBalance,
    joiningDate: joiningDateFor(person),
    active: person.active,
    updatedAt: person.updatedAt,
  };
}

function canReadHrEmployees(auth: AuthOk): boolean {
  return isHrStaff(auth) || isHrEmpWrite(auth) || isHrLine(auth) || isHrDirector(auth);
}

function canEditHrEmployees(auth: AuthOk): boolean {
  return isHrStaff(auth) && !isDirectorOnly(auth);
}

export function findPersonForAccount(people: HrPerson[], username: string): HrPerson | null {
  const user = normalizeWorkerId(username);
  if (!user) return null;
  const active = people.filter((p) => p.active);
  const ctx = codeCtx();
  const mine = ctx ? ctx.byUser.get(user) || "" : "";
  if (mine) return active.find((p) => compactKey(p.code) === compactKey(mine)) || null;
  const byCode = active.find((p) => compactKey(p.code) === compactKey(user));
  if (byCode) return byCode;
  const hits = active.filter((p) => usernameMatchesEmployee(user, p.name, { code: p.code, job: p.job }));
  if (hits.length === 1) return hits[0];
  if (!hits.length) return null;
  const managers = hits.filter((p) => active.some((row) => row.managerCode === p.code && row.code !== p.code));
  return managers.length === 1 ? managers[0] : hits[0];
}

function accountIsThisPerson(username: string, person: HrPerson): boolean {
  const user = normalizeWorkerId(username);
  if (!user) return false;
  const ctx = codeCtx();
  if (ctx) {
    const mine = ctx.byUser.get(user) || "";
    if (mine) return compactKey(mine) === compactKey(person.code);
    if (ctx.byCode.has(compactKey(person.code))) return false;
  }
  const ck = compactKey(user);
  const code = compactKey(person.code);
  if (code && (ck === code || user === code)) return true;
  const label = String(person.name || "").trim();
  if (!label) return false;
  if (ck === compactKey(label) || foldPersonKey(user) === foldPersonKey(label)) return true;
  if (user === rosterSlug(label)) return true;
  for (const alias of (ACCOUNT_PERSON_ALIASES[user] || [])) {
    if (code && compactKey(alias) === code) return true;
    if (personWords(alias).length >= 2 && aliasMatchesName(alias, label)) return true;
  }
  return false;
}

function signatureForPerson(
  person: HrPerson,
  accounts: Array<{ username: string; signature: string }>,
): string {
  const hit = accounts.find((a) => !!a.signature && accountIsThisPerson(a.username, person));
  return hit ? hit.signature : "";
}

/* Leave calendar (2026-11-16): READ-ONLY. Approved leave papers of one person.
 * Who may see whom (checked here, not in the page):
 *   admin / HR staff / director -> anyone in this company
 *   line manager                -> themselves + people whose line manager they are
 *   employee                    -> themselves only */
const CAL_APPROVED = ["completed", "processed", "director_approved"];

export async function handleGetHrLeaveCalendar(body: Record<string, unknown>, auth: AuthOk) {
  const people = (await readHrEmployees()).filter((p) => p.active);
  const seeAll = isAdminAccount(auth.role, auth.moduleAccess) || isHrStaff(auth) || isHrDirector(auth);
  const me = findPersonForAccount(people, auth.username);
  let allowed: HrPerson[];
  if (seeAll) allowed = people;
  else if (me) allowed = [me, ...people.filter((p) => p.managerCode === me.code && p.code !== me.code)];
  else allowed = [];
  const list = allowed.map((p) => ({ code: p.code, name: p.name, department: p.department, mine: !!me && p.code === me.code }));
  const want = cleanPersonText(body.code) || (me ? me.code : "");
  const person = allowed.find((p) => p.code === want) || null;
  if (!person) {
    return {
      ok: true,
      success: true,
      people: list,
      person: null,
      papers: [],
      message: want && !seeAll ? "You can only see your own calendar and your staff." : "",
    };
  }
  const { data, error } = await sb()
    .from("hr_leave_requests")
    .select("id,num,leave_type,leave_other,start_date,end_date,days_out,status")
    .eq("company", currentCompany())
    .eq("emp_code", person.code)
    .in("status", CAL_APPROVED)
    .order("start_date", { ascending: false })
    .limit(1000);
  if (error) throw error;
  const papers = (data || []).map((r) => ({
    id: String(r.id || ""),
    num: r.num,
    type: String(r.leave_type || "").trim(),
    other: String(r.leave_other || "").trim(),
    start: fmtDate(r.start_date),
    end: fmtDate(r.end_date) || fmtDate(r.start_date),
    daysText: String(r.days_out || "").trim(),
    days: leaveDaysOf(r.days_out),
    status: String(r.status || ""),
  }));
  return {
    ok: true,
    success: true,
    people: list,
    person: { code: person.code, name: person.name, department: person.department, job: person.job, daysBalance: person.daysBalance },
    papers,
  };
}

export async function handleListHrTeam(auth: AuthOk) {
  await healUnconfirmedLeaveDays();
  if (!isHrLine(auth) && !isHrStaff(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  const people = await readHrEmployees();
  const me = findPersonForAccount(people, auth.username);
  if (!me) {
    return {
      ok: true,
      success: true,
      managerName: "",
      people: [],
      message: "Your login is not on the Employees list, so your team cannot be shown.",
    };
  }
  const team = people
    .filter((row) => row.active && row.route === "line" && row.managerCode === me.code && row.code !== me.code)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (me.active) team.unshift(me);
  const { data, error } = await sb().from("users").select("username, signature");
  if (error) throw error;
  const accounts = (data || []).map((row) => ({
    username: normalizeWorkerId(row.username),
    signature: String(row.signature || "").trim(),
  })).filter((row) => row.username);
  return {
    ok: true,
    success: true,
    managerName: me.name,
    people: team.map((row) => ({
      code: row.code,
      name: row.name,
      job: row.job,
      department: row.department,
      section: row.section,
      daysBalance: row.daysBalance,
      joiningDate: joiningDateFor(row),
      signature: signatureForPerson(row, accounts),
    })),
  };
}


/* ---------- Fingerprint (attendance) — 2026-11-30 ----------
 * HR staff: everyone in the company for the month, plus IDs that are not on the Employees list.
 * Line manager: own row and the people assigned to them. Employee: own row only. Read only. */

async function hrFingerprintMonths(): Promise<string[]> {
  const months: string[] = [];
  let below = "";
  for (let i = 0; i < 60; i++) {
    let q = sb().from("hr_fingerprint").select("month").eq("company", currentCompany());
    if (below) q = q.lt("month", below);
    const { data, error } = await q.order("month", { ascending: false }).limit(1);
    if (error) throw error;
    const m = data && data[0] ? String(data[0].month || "") : "";
    if (!m) break;
    months.push(m);
    below = m;
  }
  return months;
}

export async function handleGetHrFingerprint(body: Record<string, unknown>, auth: AuthOk) {
  const staff = isHrStaff(auth);
  if (!staff && !isHrLine(auth) && !isHrEmp(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  const people = await readHrEmployees();
  let scope: HrPerson[] = [];
  let message = "";
  if (staff) {
    scope = people.filter((p) => p.active);
  } else {
    const me = findPersonForAccount(people, auth.username);
    if (!me) {
      message = "Your login is not on the Employees list, so your fingerprint cannot be shown.";
    } else {
      scope = [me];
      if (isHrLine(auth)) {
        scope = scope.concat(people
          .filter((p) => p.active && p.route === "line" && p.managerCode === me.code && p.code !== me.code)
          .sort((a, b) => a.name.localeCompare(b.name)));
      }
    }
  }
  const months = await hrFingerprintMonths();
  const want = String(body.month || "").trim();
  const month = months.indexOf(want) !== -1 ? want : (months[0] || "");
  const codes = scope.map((p) => p.code);
  type FpRow = { emp_code: string; first_name: string; department: string; work_date: string; weekday: string; first_punch: string | null; last_punch: string | null; total_minutes: number };
  let rows: FpRow[] = [];
  if (month && (staff || codes.length)) {
    rows = await selectAllRows<FpRow>("hr_fingerprint", {
      columns: "emp_code, first_name, department, work_date, weekday, first_punch, last_punch, total_minutes",
      filter: (q) => {
        let f = q.eq("company", currentCompany()).eq("month", month);
        if (!staff) f = f.in("emp_code", codes);
        return f.order("emp_code").order("work_date");
      },
    });
  }
  const known: Record<string, HrPerson> = {};
  people.forEach((p) => { known[p.code] = p; });
  const hhmm = (t: string | null) => (t ? String(t).slice(0, 5) : "");
  const byCode: Record<string, { code: string; name: string; job: string; department: string; section: string; managerCode: string; onList: boolean; mine: boolean; days: [string, string, string, string, number][] }> = {};
  const myCode = staff ? "" : (scope[0] ? scope[0].code : "");
  const add = (code: string, fpName: string, fpDept: string) => {
    if (byCode[code]) return byCode[code];
    const p = known[code];
    byCode[code] = {
      code,
      name: p ? p.name : fpName,
      job: p ? p.job : "",
      department: p ? p.department : fpDept,
      section: p ? p.section : "",
      // 2026-12-07: line manager code, so the calendar can use a team's own late time (Marwan 100195 = 08:00).
      managerCode: p && p.route === "line" ? String(p.managerCode || "") : "",
      onList: !!(p && p.active),
      mine: code === myCode,
      days: [],
    };
    return byCode[code];
  };
  if (!staff) scope.forEach((p) => add(p.code, p.name, p.department));
  for (const r of rows) {
    add(r.emp_code, r.first_name, r.department).days.push([
      String(r.work_date).slice(0, 10), r.weekday || "", hhmm(r.first_punch), hhmm(r.last_punch), Number(r.total_minutes) || 0,
    ]);
  }
  const order = staff ? Object.keys(byCode).sort() : scope.map((p) => p.code);
  return {
    ok: true,
    success: true,
    month,
    months,
    view: staff ? "hr" : (isHrLine(auth) ? "line" : "emp"),
    message,
    people: order.map((c) => byCode[c]).filter(Boolean),
  };
}
export async function handleListHrEmployees(auth: AuthOk) {
  await healUnconfirmedLeaveDays();
  if (!canReadHrEmployees(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  const people = await readHrEmployees();
  return {
    ok: true,
    success: true,
    people: people.filter((row) => row.active).map((row) => publishHrPerson(row, people)),
  };
}

/* ---------- Employee e-signature (set from HR > Employees > Edit) ---------- */

type EmpSigAccount = { username: string; signature: string; signatureRole: string };

async function employeeSigAccounts(person: HrPerson): Promise<EmpSigAccount[]> {
  const full = await sb().from("users").select("username,signature,signature_role");
  const missingRole = full.error && String(full.error.message || "").toLowerCase().includes("signature_role");
  const res = missingRole ? await sb().from("users").select("username,signature") : full;
  if (res.error) throw res.error;
  const hits = (res.data || []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      username: normalizeWorkerId(r.username),
      signature: String(r.signature || "").trim(),
      signatureRole: parseSignatureRole(r.signature_role),
    };
  }).filter((a) => a.username && accountIsThisPerson(a.username, person));
  const code = compactKey(person.code);
  hits.sort((a, b) => Number(compactKey(b.username) === code) - Number(compactKey(a.username) === code));
  return hits;
}

const EMP_SIG_LIB_KEY = "account_signatures";

async function readEmpSigLib(): Promise<{ settings: Record<string, unknown>; items: Array<Record<string, unknown>> }> {
  const { data, error } = await sb().from("ui_settings").select("settings").eq("key", EMP_SIG_LIB_KEY).maybeSingle();
  if (error) throw error;
  const settings = data?.settings && typeof data.settings === "object" ? { ...(data.settings as Record<string, unknown>) } : {};
  const items = Array.isArray(settings.items) ? (settings.items as Array<Record<string, unknown>>).slice() : [];
  return { settings, items };
}

/** E2 keeps the bare employee code; E3 codes get "E3-" so the two lists never clash. */
function sigLibLabel(code: string): string {
  return currentCompany() === "E2" ? code : "E3-" + code;
}

function libItemForCode(items: Array<Record<string, unknown>>, code: string): number {
  const ck = compactKey(sigLibLabel(code));
  return items.findIndex((it) => it && !String(it.assignedTo || it.assigned_to || "").trim() && compactKey(String(it.label || "")) === ck);
}

export async function handleGetHrEmployeeSignature(body: Record<string, unknown>, auth: AuthOk) {
  if (!canEditHrEmployees(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  const code = cleanPersonText(body.code);
  const people = await readHrEmployees();
  const person = people.find((p) => p.code === code);
  if (!person) return { ok: true, success: true, signature: "", signatureRole: "", account: "" };
  const accounts = await employeeSigAccounts(person);
  const acc = accounts.find((a) => a.signature) || accounts[0];
  if (acc && acc.signature) {
    return { ok: true, success: true, signature: acc.signature, signatureRole: acc.signatureRole, account: acc.username };
  }
  const lib = await readEmpSigLib();
  const i = libItemForCode(lib.items, person.code);
  const item = i >= 0 ? lib.items[i] : null;
  return {
    ok: true,
    success: true,
    signature: item ? String(item.image || "") : "",
    signatureRole: item ? parseSignatureRole(item.role) : (acc ? acc.signatureRole : ""),
    account: acc ? acc.username : "",
  };
}

async function saveEmployeeSignature(person: HrPerson, body: Record<string, unknown>, auth: AuthOk): Promise<string> {
  const sigIn = parseUserSignature(body.signature);
  if (!sigIn.ok) throw new Error(sigIn.message);
  const roleRaw = String(body.signatureRole || "").trim();
  const role = roleRaw ? parseSignatureRole(roleRaw) : "";
  const accounts = await employeeSigAccounts(person);
  if (accounts.length) {
    const acc = accounts[0];
    const patch: Record<string, unknown> = { signature: sigIn.value };
    if (role) patch.signature_role = role;
    let { error } = await sb().from("users").update(patch).eq("username", acc.username);
    if (error && String(error.message || "").toLowerCase().includes("signature_role")) {
      delete patch.signature_role;
      ({ error } = await sb().from("users").update(patch).eq("username", acc.username));
    }
    if (error) throw error;
    return acc.username;
  }
  const lib = await readEmpSigLib();
  const i = libItemForCode(lib.items, person.code);
  if (!sigIn.value) {
    if (i >= 0) lib.items.splice(i, 1);
  } else if (i >= 0) {
    lib.items[i] = { ...lib.items[i], image: sigIn.value, role: role || parseSignatureRole(lib.items[i].role) };
  } else {
    lib.items.push({
      id: "acsig-" + crypto.randomUUID(),
      label: sigLibLabel(person.code),
      image: sigIn.value,
      role,
      assignedTo: "",
      createdAt: isoNow(),
    });
  }
  const { error } = await sb().from("ui_settings").upsert({
    key: EMP_SIG_LIB_KEY,
    settings: { ...lib.settings, items: lib.items, updatedBy: String(auth.username || "") },
    updated_at: isoNow(),
  });
  if (error) throw error;
  return "";
}

/* 2026-11-10: when an employee's line manager changes, papers still waiting for the line manager
 * (pending_line, not signed by a line manager yet) follow the new manager. Changed to Director:
 * those papers go straight to the director. Signed / later papers are never touched. */
async function reassignWaitingPapers(person: HrPerson, people: HrPerson[], prevCode: string): Promise<number> {
  const codes = Array.from(new Set([person.code, prevCode].filter(Boolean)));
  if (!codes.length) return 0;
  const { data, error } = await sb()
    .from("hr_leave_requests")
    .select("id,status,emp_name,emp_code,leave_type,line_manager_name,line_manager_signed_at,line_manager_status,entitlements")
    .eq("company", currentCompany())
    .eq("status", "pending_line")
    .in("emp_code", codes);
  if (error) throw error;
  const rows = (data || []) as Record<string, unknown>[];
  if (!rows.length) return 0;

  const mgr = person.route === "line" && person.managerCode
    ? people.find((p) => p.code === person.managerCode && p.active) || null
    : null;
  let assignee: { username: string; name: string } | null = null;
  if (mgr) {
    const resolved = await resolveAssignee({ lineManagerName: mgr.name });
    if (!resolved.ok) return 0;
    assignee = { username: resolved.username, name: resolved.name };
  }

  let moved = 0;
  const notifyRows: Record<string, unknown>[] = [];
  for (const row of rows) {
    if (hasLineStamp(row)) continue;
    const ents = parseEntitlements(row.entitlements) as Record<string, unknown>;
    const cur = assignFromRow(row);
    const patch: Record<string, unknown> = { updated_at: isoNow() };
    if (assignee) {
      const same = normalizeWorkerId(cur.username) === normalizeWorkerId(assignee.username) &&
        String(row.line_manager_name || "").trim() === assignee.name;
      if (same) continue;
      ents.__assign = { username: assignee.username, name: assignee.name };
      patch.line_manager_name = assignee.name;
      patch.line_manager_signed_at = "";
      patch.line_manager_status = "";
      notifyRows.push(row);
    } else {
      ents.__assign = { skipLine: true };
      patch.status = "pending_director";
      patch.line_manager_name = "";
      patch.line_manager_signed_at = "";
      patch.line_manager_status = "";
    }
    patch.entitlements = entitlementsJson(ents);
    const { error: upErr } = await sb()
      .from("hr_leave_requests")
      .update(patch)
      .eq("id", String(row.id || ""))
      .eq("status", "pending_line");
    if (upErr) throw upErr;
    moved++;
  }
  if (assignee && notifyRows.length) {
    try {
      await grantHrLineAccess(assignee.username);
    } catch (_e) { /* account may not exist yet */ }
    for (const row of notifyRows) {
      try {
        const emp = String(row.emp_name || "").trim();
        const kind = String(row.leave_type || "Leave").trim() || "Leave";
        await notifyUsers_([assignee.username], "Leave paper assigned", emp ? emp + " — " + kind : kind, {
          type: "hr_assign",
          deptPage: "hr-leave.html",
          issueId: String(row.id || ""),
        });
      } catch (_e) { /* a missed alert must not undo the move */ }
    }
  }
  return moved;
}

export async function handleSaveHrEmployee(body: Record<string, unknown>, auth: AuthOk) {
  if (!canEditHrEmployees(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  const next = asHrPerson(body);
  const prevCode = cleanPersonText(body.prevCode) || next.code;
  if (!/^\d{3,}$/.test(next.code)) {
    return { ok: false, success: false, error: "bad_code", message: "Employee code is required." };
  }
  if (!next.name) {
    return { ok: false, success: false, error: "bad_name", message: "Employee name is required." };
  }
  if (next.route === "line" && next.managerCode === next.code) {
    return { ok: false, success: false, error: "bad_manager", message: "A person cannot be their own line manager." };
  }
  next.updatedAt = isoNow().slice(0, 10);
  next.active = true;
  const typed = { ...next };
  type SaveOut =
    | { fail: { ok: false; success: false; error: string; message: string } }
    | { next: HrPerson; prev: HrPerson | null; people: HrPerson[] };
  const done = await changeHrEmployees<SaveOut>((people) => {
    const stop = (error: string, message: string) => ({ save: false, out: { fail: { ok: false as const, success: false as const, error, message } } });
    const next = { ...typed };
    if (next.route === "line" && !people.some((row) => row.code === next.managerCode && row.active && row.code !== prevCode)) {
      return stop("bad_manager", "Choose a line manager from the employee list, or send the leave to the director.");
    }
    if (people.some((row) => row.code === next.code && row.code !== prevCode)) {
      return stop("duplicate_code", "That employee code is already on the list.");
    }
    const idx = people.findIndex((row) => row.code === prevCode);
    const prev = idx >= 0 ? { ...people[idx] } : null;
    // The Edit form does not send a joining date: keep the saved one unless a new one is sent.
    if (body.joiningDate === undefined && prev) next.joiningDate = prev.joiningDate || "";
    // A page opened before 2026-12-31 shows and sends days left with one decimal (17.8 for 17.75): that is not an edit.
    if (prev && prev.daysBalance != null && next.daysBalance === Math.round(prev.daysBalance * 10) / 10) next.daysBalance = prev.daysBalance;
    // HR did not touch the days box: keep the number saved now (a paper may have been confirmed since the form was opened).
    if (prev && body.daysWas !== undefined && parseDaysBalance(body.daysWas) === typed.daysBalance) next.daysBalance = prev.daysBalance;
    if (idx >= 0) people[idx] = next;
    else people.push(next);
    if (prevCode !== next.code) {
      people.forEach((row) => {
        if (row.managerCode === prevCode) row.managerCode = next.code;
      });
    }
    return { save: true, out: { next, prev, people } };
  });
  if ("fail" in done) return done.fail;
  const { prev, people } = done;
  Object.assign(next, done.next);
  if (prev && prev.active) {
    const changes = diffHrPerson(prev, next, people);
    if (changes.length) await logEmployeeChange(auth.username, "edited", next, changes);
  } else {
    const blank = { ...next, code: "", name: "", job: "", department: "", section: "", group: "", managerCode: "", daysBalance: null };
    await logEmployeeChange(auth.username, "added", next, diffHrPerson(blank, next, people).filter((c) => c.field !== "Line manager" || c.to !== "Director"));
  }
  let signatureAccount = "";
  let signatureNote = "";
  if (body.signature !== undefined) {
    try {
      signatureAccount = await saveEmployeeSignature(next, body, auth);
      signatureNote = signatureAccount ? "account" : "list";
    } catch (err) {
      return {
        ok: false,
        success: false,
        error: "bad_signature",
        message: "Employee saved, but the e-signature was not: " + String((err as Error)?.message || err),
      };
    }
  }
  let reassigned = 0;
  try {
    reassigned = await reassignWaitingPapers(next, people, prevCode);
  } catch (err) {
    console.error("reassignWaitingPapers failed", err);
  }
  return { ok: true, success: true, person: publishHrPerson(next, people), signatureAccount, signatureNote, reassigned };
}

export async function handleRemoveHrEmployee(body: Record<string, unknown>, auth: AuthOk) {
  if (!canEditHrEmployees(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  const code = cleanPersonText(body.code);
  const gone = await changeHrEmployees((people) => {
    const idx = people.findIndex((row) => row.code === code && row.active);
    if (idx < 0) return { save: false, out: null };
    people[idx] = { ...people[idx], active: false, updatedAt: isoNow().slice(0, 10) };
    return { save: true, out: people[idx] };
  });
  if (!gone) {
    return { ok: false, success: false, error: "not_found", message: "That employee is not on the list." };
  }
  await logEmployeeChange(auth.username, "removed", gone, []);
  return { ok: true, success: true, code };
}

/* Print position of the leave paper, per company (admins adjust it on the E3 paper).
 * E2 never uses this: its paper stays locked. page = whole sheet offset (mm),
 * logo = logo offset (mm) and size (%). */
const PAPER_ADJUST_KEY = "hr_paper_adjust";

function clampNum(raw: unknown, min: number, max: number): number | null {
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.min(max, Math.max(min, n)) * 10) / 10;
}

export async function handleGetHrPaperAdjust() {
  if (currentCompany() === "E2") return { ok: true, success: true, company: "E2", adjust: null };
  const { data, error } = await sb().from("ui_settings").select("settings,updated_at").eq("key", companyKey(PAPER_ADJUST_KEY)).maybeSingle();
  if (error) throw error;
  return { ok: true, success: true, company: currentCompany(), adjust: data?.settings || null, updatedAt: data?.updated_at || "" };
}

export async function handleSaveHrPaperAdjust(body: Record<string, unknown>, auth: AuthOk) {
  if (!isAdminAccount(auth.role, auth.moduleAccess)) {
    return { ok: false, success: false, error: "not_allowed", message: "Only an admin can adjust the paper." };
  }
  if (currentCompany() === "E2") {
    return { ok: false, success: false, error: "locked", message: "The E2 paper is locked." };
  }
  const raw = (body.adjust && typeof body.adjust === "object" ? body.adjust : {}) as Record<string, unknown>;
  if (raw.reset === true) {
    const { error } = await sb().from("ui_settings").delete().eq("key", companyKey(PAPER_ADJUST_KEY));
    if (error) throw error;
    return { ok: true, success: true, adjust: null };
  }
  const page = (raw.page && typeof raw.page === "object" ? raw.page : {}) as Record<string, unknown>;
  const logo = (raw.logo && typeof raw.logo === "object" ? raw.logo : {}) as Record<string, unknown>;
  const adjust = {
    page: { x: clampNum(page.x, -40, 40), y: clampNum(page.y, -40, 40) },
    logo: { x: clampNum(logo.x, -60, 120), y: clampNum(logo.y, -40, 60), size: clampNum(logo.size, 20, 300) },
    by: String(auth.username || ""),
  };
  if ([adjust.page.x, adjust.page.y, adjust.logo.x, adjust.logo.y, adjust.logo.size].some((v) => v == null)) {
    return { ok: false, success: false, error: "bad_values", message: "Every value must be a number." };
  }
  const { error } = await sb().from("ui_settings").upsert({ key: companyKey(PAPER_ADJUST_KEY), settings: adjust, updated_at: isoNow() });
  if (error) throw error;
  return { ok: true, success: true, adjust };
}

/** Admin Report: every leave paper (for counts) and the Employees change log. */
export async function handleGetHrReport(auth: AuthOk) {
  if (!isAdminAccount(auth.role, auth.moduleAccess)) {
    return { ok: false, success: false, error: "not_allowed", message: "Only admin can open the Report." };
  }
  const papers = await selectAllRows<Record<string, unknown>>("hr_leave_requests", {
    columns: "id,num,emp_name,emp_code,emp_department,emp_division,leave_type,leave_other,start_date,days_out,status,created_by,created_at",
    filter: (q) => q.eq("company", currentCompany()),
  });
  const { data: changes, error } = await sb()
    .from("hr_employee_changes")
    .select("id,created_at,by_user,action,emp_code,emp_name,changes,note")
    .eq("company", currentCompany())
    .order("created_at", { ascending: false })
    .limit(5000);
  const people = await readHrEmployees();
  return {
    ok: true,
    success: true,
    papers: papers.map((r) => ({
      id: r.id,
      num: r.num,
      name: r.emp_name,
      code: r.emp_code,
      department: r.emp_department,
      division: r.emp_division,
      leaveType: r.leave_type,
      leaveOther: r.leave_other,
      startDate: fmtDate(r.start_date),
      days: leaveDaysOf(r.days_out),
      status: r.status,
      createdBy: r.created_by,
      createdAt: r.created_at,
    })),
    changes: error ? [] : (changes || []),
    changesError: error ? error.message : "",
    employees: people.filter((p) => p.active).length,
  };
}

/** Hub / department header: the signed-in person's name and job title from the HR Employees list.
 *  Read only. Not found → found:false, and the site shows the username and role instead. */
export async function handleGetMyProfile(auth: AuthOk) {
  const people = await readHrEmployees();
  const me = findPersonForAccount(people, auth.username);
  if (!me) return { ok: true, found: false };
  return {
    ok: true,
    found: true,
    name: me.name,
    jobTitle: me.job,
    department: me.department,
    code: me.code,
  };
}

/* ---------------------------------------------------------------------------------------------------------
 * Admin → Users: put each account's employee code on it, copied from HR → Employees of the company
 * (E3 → emp_code_e3, E2 → emp_code_e2). Suggestions use the name rules once; the admin checks them and
 * saves. index.ts runs these inside the company (getE3CodeSuggestions in E3, getE2CodeSuggestions in E2).
 * ------------------------------------------------------------------------------------------------------- */
function e3CodesDenied(auth: AuthOk) {
  if (isAdminAccount(auth.role, auth.moduleAccess)) return null;
  return { ok: false, success: false, error: "not_allowed", message: "Only an admin can set employee codes." };
}

export async function handleGetEmpCodeSuggestions(auth: AuthOk) {
  const denied = e3CodesDenied(auth);
  if (denied) return denied;
  const company = currentCompany();
  const col = empCodeColumn();
  const people = (await readHrEmployees()).filter((p) => p.active);
  const { data, error } = await sb().from("users").select("username,role,module_access,companies," + col)
    .order("username");
  if (error) throw error;
  const rows = (data || []) as Array<Record<string, unknown>>;
  const usedBy = new Map<string, string>();
  for (const u of rows) {
    const c = cleanPersonText(u[col]);
    if (c) usedBy.set(compactKey(c), normalizeWorkerId(u.username));
  }
  const byCode = new Map(people.map((p) => [compactKey(p.code), p]));
  const accounts = rows
    .filter((u) => companiesForUser(u.companies, u.role, u.module_access).includes(company))
    .map((u) => {
      const username = normalizeWorkerId(u.username);
      const current = cleanPersonText(u[col]);
      const hits = current ? [] : people.filter((p) => nameGuessMatches(username, p.name, { code: p.code, job: p.job }));
      const cur = current ? byCode.get(compactKey(current)) : undefined;
      return {
        username,
        admin: String(u.role || "").toLowerCase() === "admin",
        current,
        currentName: cur ? cur.name : "",
        candidates: hits.map((p) => ({
          code: p.code,
          name: p.name,
          department: p.department,
          job: p.job,
          takenBy: usedBy.get(compactKey(p.code)) || "",
        })),
      };
    });
  return {
    ok: true,
    success: true,
    company,
    accounts,
    people: people.map((p) => ({ code: p.code, name: p.name, department: p.department, job: p.job }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}

/**
 * body.codes = { username: "100264" | "" }. A code is on one account only. It may be someone who is not in the
 * company's Employees list (e.g. the E3 director, Bayar Hawree Hawar 100225): it is saved as typed and reported back in offList.
 */
export async function handleSaveEmpCodes(body: Record<string, unknown>, auth: AuthOk) {
  const denied = e3CodesDenied(auth);
  if (denied) return denied;
  const company = currentCompany();
  const col = empCodeColumn();
  const want = body.codes && typeof body.codes === "object" ? body.codes as Record<string, unknown> : {};
  const people = (await readHrEmployees()).filter((p) => p.active);
  const known = new Map(people.map((p) => [compactKey(p.code), p]));
  const { data, error } = await sb().from("users").select("username," + col);
  if (error) throw error;
  const final = new Map<string, string>();
  for (const u of (data || []) as Array<Record<string, unknown>>) {
    final.set(normalizeWorkerId(u.username), cleanPersonText(u[col]));
  }
  const changes: Array<[string, string]> = [];
  const offList: string[] = [];
  for (const [rawUser, rawCode] of Object.entries(want)) {
    const user = normalizeWorkerId(rawUser);
    if (!final.has(user)) return { ok: false, success: false, error: "bad_input", message: "Unknown account: " + rawUser };
    const code = cleanPersonText(rawCode).slice(0, 30);
    if (code && !/^[A-Za-z0-9-]+$/.test(code)) {
      return { ok: false, success: false, error: "bad_input", message: "Code \"" + code + "\" (" + user + "): use only letters and numbers." };
    }
    const p = code ? known.get(compactKey(code)) : undefined;
    const clean = p ? p.code : code;
    if (clean && !p) offList.push(user + " = " + clean);
    if (final.get(user) !== clean) changes.push([user, clean]);
    final.set(user, clean);
  }
  const seen = new Map<string, string>();
  for (const [user, code] of final) {
    if (!code) continue;
    const k = compactKey(code);
    if (seen.has(k)) {
      const p = known.get(k);
      return {
        ok: false,
        success: false,
        error: "duplicate",
        message: code + (p ? " (" + p.name + ")" : "") + " is on two accounts: " + seen.get(k) + " and " + user + ".",
      };
    }
    seen.set(k, user);
  }
  // Clear first, then set, so moving a code between two accounts never trips the one-account-per-code rule.
  const now = isoNow();
  for (const [user] of changes) {
    const { error: e } = await sb().from("users").update({ [col]: "", updated_at: now }).eq("username", user);
    if (e) throw e;
  }
  for (const [user, code] of changes) {
    if (!code) continue;
    const { error: e } = await sb().from("users").update({ [col]: code, updated_at: now }).eq("username", user);
    if (e) throw e;
  }
  ACCOUNT_CODES[company] = null;
  return { ok: true, success: true, company, saved: changes.length, offList };
}

/** Old names (E3 only before 2026-12-05). */
export const handleGetE3CodeSuggestions = handleGetEmpCodeSuggestions;
export const handleSaveE3EmpCodes = handleSaveEmpCodes;
