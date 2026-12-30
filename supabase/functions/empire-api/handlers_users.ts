import bcrypt from "https://esm.sh/bcryptjs@2.4.3";
import { AuthOk } from "./auth.ts";
import { BCRYPT_ROUNDS, TOKEN_TTL_MS } from "./config.ts";
import { sb, isoNow } from "./db.ts";
import {
  normalizeDeptField,
  normalizeRole,
  normalizeTrade,
  normalizeWorkerId,
  parseWarehouseSigSections,
  warehouseSigSectionsCsv,
  ensureWarehouseInDept,
  isWarehouseSigner,
  isWarehouseStaff,
  parseModuleAccess,
  resolveModuleAccessForUser,
  deriveAccountFromModuleAccess,
  moduleAccessToJson,
  moduleLevel,
  type ModuleAccessMap,
} from "./helpers.ts";
import { companiesForUser, companiesToText } from "./company.ts";

function moduleAccessHasDirector_(raw: unknown): boolean {
  return moduleLevel(raw, "hr_director") !== "none";
}

// One HR director per company (E2 and E3 each have their own).
async function assertSingleHrDirector(access: ModuleAccessMap, exceptUsername?: string, companies?: unknown, role?: unknown) {
  if (!moduleAccessHasDirector_(access)) return null;
  const { data, error } = await sb().from("users").select("username,role,module_access,companies");
  if (error) throw error;
  const mine = companiesForUser(companies, role, access);
  const other = (data || []).find((u) => {
    const name = normalizeWorkerId(u.username);
    if (exceptUsername && name === exceptUsername) return false;
    if (!moduleAccessHasDirector_(u.module_access)) return false;
    const theirs = companiesForUser(u.companies, u.role, u.module_access);
    return theirs.some((c) => mine.indexOf(c) !== -1);
  });
  if (!other) return null;
  return {
    ok: false as const,
    success: false as const,
    error: "director_taken",
    message: "Only one user can have HR Pending Director. It is already on " + String(other.username) + ".",
  };
}

function isAdminAuth(auth: AuthOk) {
  if (normalizeRole(auth.role) === "admin") return true;
  return moduleLevel(auth.moduleAccess, "admin") === "write";
}

const SIG_MAX_CHARS = 280000;

export function parseUserSignature(raw: unknown): { ok: true; value: string } | { ok: false; message: string } {
  const s = String(raw || "").trim();
  if (!s) return { ok: true, value: "" };
  if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(s)) {
    return { ok: false, message: "E-signature must be a PNG or JPG image." };
  }
  if (s.length > SIG_MAX_CHARS) {
    return { ok: false, message: "E-signature image is too large." };
  }
  return { ok: true, value: s };
}

const SIG_ROLES = ["emp", "line", "director", "hr"] as const;

export function parseSignatureRole(raw: unknown): string {
  const s = String(raw || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "employee") return "emp";
  if (s === "line_manager" || s === "manager") return "line";
  if (s === "human_resources") return "hr";
  if ((SIG_ROLES as readonly string[]).includes(s)) return s;
  return "";
}

function publicUser(row: Record<string, unknown>) {
  const moduleAccess = resolveModuleAccessForUser(row);
  const derived = deriveAccountFromModuleAccess(moduleAccess, { hide: row.hide });
  const role = normalizeRole(row.role || derived.role);
  const warehouseSigSections = parseWarehouseSigSections(
    row.warehouse_sig_sections || derived.warehouseSigSections.join(","),
    role,
  );
  const signature = String(row.signature || "");
  const signatureRole = parseSignatureRole(row.signature_role);
  return {
    username: String(row.username || ""),
    dept: String(row.dept || derived.dept || ""),
    role,
    hide: String(row.hide || ""),
    projects: String(row.projects || ""),
    trade: String(row.trade || ""),
    hideElectrical: String(row.hide_electrical || ""),
    warehouseSigSections,
    warehouseSigSectionsRaw: warehouseSigSections.join(","),
    moduleAccess: moduleAccessToJson(moduleAccess),
    hasSignature: !!signature,
    signature,
    signatureRole,
    companies: companiesToText(row.companies),
    empCodeE3: String(row.emp_code_e3 || ""),
    empCodeE2: String(row.emp_code_e2 || ""),
    updatedAt: String(row.updated_at || ""),
  };
}

function requireAdmin(auth: AuthOk) {
  if (!isAdminAuth(auth)) {
    return {
      ok: false as const,
      success: false as const,
      error: "not_allowed",
      message: "Only an admin can manage users.",
    };
  }
  return null;
}

function validateUsername(raw: unknown) {
  const u = normalizeWorkerId(raw);
  if (!u || u.length < 2) return { ok: false as const, message: "Username must be at least 2 characters." };
  if (!/^[a-z0-9._-]+$/.test(u)) {
    return { ok: false as const, message: "Username may only use letters, numbers, . _ -" };
  }
  return { ok: true as const, username: u };
}

function validateDept(raw: unknown) {
  const d = normalizeDeptField(raw);
  if (!d) return { ok: false as const, message: "Department is required (e.g. civil issue, cleaning, all)." };
  return { ok: true as const, dept: d };
}

function validateRole(raw: unknown) {
  const role = normalizeRole(raw);
  if (!["admin", "editor", "viewer", "worker", "cleaning_supervisor", "warehouse_receiver"].includes(role)) {
    return { ok: false as const, message: "Invalid role." };
  }
  return { ok: true as const, role };
}

function bodyHasModuleAccess(body: Record<string, unknown>) {
  return body.moduleAccess != null || body.module_access != null;
}

function moduleAccessFromBody(body: Record<string, unknown>): ModuleAccessMap {
  return parseModuleAccess(body.moduleAccess != null ? body.moduleAccess : body.module_access);
}

function missingSignatureRoleColumn(error: { message?: string } | null | undefined) {
  return String(error?.message || "").toLowerCase().includes("signature_role");
}

type LoginDevice = { kind: string; label: string; loginAt: number; lastSeen: number };

/** Every login still valid, per username. No tokens. null = device columns missing (SQL not run) or read failed. */
async function readLoginDevices(): Promise<Map<string, LoginDevice[]> | null> {
  const out = new Map<string, LoginDevice[]>();
  const size = 1000;
  for (let from = 0; ; from += size) {
    const { data, error } = await sb().from("sessions")
      .select("username,device_kind,device_label,login_at,last_seen")
      .gte("created_at", Date.now() - TOKEN_TTL_MS)
      .order("token")
      .range(from, from + size - 1);
    if (error) return null;
    for (const r of data || []) {
      const u = String(r.username || "");
      const list = out.get(u) || [];
      list.push({
        kind: String(r.device_kind || ""),
        label: String(r.device_label || ""),
        loginAt: Number(r.login_at) || 0,
        lastSeen: Number(r.last_seen) || 0,
      });
      out.set(u, list);
    }
    if ((data || []).length < size) break;
  }
  for (const list of out.values()) list.sort((a, b) => b.lastSeen - a.lastSeen);
  return out;
}

export async function handleListUsers(auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;
  const devicesP = readLoginDevices().catch(() => null);
  const cols =
    "username,dept,role,hide,projects,trade,hide_electrical,warehouse_sig_sections,module_access,signature,signature_role,companies,updated_at";
  // emp_code_e3 (E3 employee code) is read when the column exists; before its SQL runs the list still loads.
  // emp_code_e2 (E2 employee code, 2026-12-05) the same way.
  let { data, error } = await sb().from("users").select(cols + ",emp_code_e3,emp_code_e2").order("username");
  if (error && String(error.message || "").includes("emp_code_e2")) {
    const again = await sb().from("users").select(cols + ",emp_code_e3").order("username");
    data = again.data as typeof data;
    error = again.error;
  }
  if (error && String(error.message || "").includes("emp_code_e3")) {
    const again = await sb().from("users").select(cols).order("username");
    data = again.data as typeof data;
    error = again.error;
  }
  if (error && missingSignatureRoleColumn(error)) {
    const retry = await sb()
      .from("users")
      .select("username,dept,role,hide,projects,trade,hide_electrical,warehouse_sig_sections,module_access,signature,updated_at")
      .order("username");
    data = retry.data;
    error = retry.error;
  }
  if (error) throw error;
  const devices = await devicesP;
  return {
    ok: true,
    hasDevices: !!devices,
    users: (data || []).map((r) => {
      const u = publicUser(r as Record<string, unknown>);
      return { ...u, devices: devices?.get(u.username) || [] };
    }),
  };
}

export async function handleCreateUser(body: Record<string, unknown>, auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;

  const vu = validateUsername(body.username || body.targetUsername);
  if (!vu.ok) return { ok: false, success: false, error: "bad_username", message: vu.message };

  const password = String(body.password || "").trim();
  if (password.length < 4) {
    return { ok: false, success: false, error: "bad_password", message: "Password must be at least 4 characters." };
  }

  let role: string;
  let dept: string;
  let sections: string[];
  let moduleAccessJson: Record<string, string>;

  if (bodyHasModuleAccess(body)) {
    const access = moduleAccessFromBody(body);
    const derived = deriveAccountFromModuleAccess(access, { hide: body.hide });
    role = derived.role;
    dept = derived.dept;
    sections = derived.warehouseSigSections;
    moduleAccessJson = moduleAccessToJson(access);
    if (!dept && role !== "admin") {
      return {
        ok: false,
        success: false,
        error: "bad_access",
        message: "Pick at least one module with Read or Read/Write.",
      };
    }
    if (role === "admin" && !dept) dept = "all";
  } else {
    const vd = validateDept(body.dept);
    if (!vd.ok) return { ok: false, success: false, error: "bad_dept", message: vd.message };
    const vr = validateRole(body.role);
    if (!vr.ok) return { ok: false, success: false, error: "bad_role", message: vr.message };
    role = vr.role;
    dept = vd.dept;
    sections = parseWarehouseSigSections(
      body.warehouseSigSections != null ? body.warehouseSigSections : body.warehouse_sig_sections,
      role,
    );
    if (isWarehouseStaff(role, dept)) sections = [];
    const signer = isWarehouseSigner(role, sections.join(","), dept);
    dept = ensureWarehouseInDept(dept, signer);
    const synthesized = resolveModuleAccessForUser({
      role,
      dept,
      warehouse_sig_sections: warehouseSigSectionsCsv(sections),
      module_access: {},
    });
    moduleAccessJson = moduleAccessToJson(synthesized);
  }

  const companies = companiesToText(body.companies);
  const directorLock = await assertSingleHrDirector(parseModuleAccess(moduleAccessJson), undefined, companies, role);
  if (directorLock) return directorLock;

  const trade = role === "worker" ? normalizeTrade(body.trade) : "";
  if (role === "worker" && !trade) {
    const d = dept.replace(/\s/g, "");
    if (d !== "asaas") {
      return {
        ok: false,
        success: false,
        error: "trade_required",
        message: "Worker accounts need a trade (plumber, painting, tiles, wood, or electric).",
      };
    }
  }

  const existing = await sb().from("users").select("username").eq("username", vu.username).maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data) {
    return { ok: false, success: false, error: "exists", message: "That username already exists." };
  }

  const sigIn = parseUserSignature(body.signature);
  if (!sigIn.ok) return { ok: false, success: false, error: "bad_signature", message: sigIn.message };

  const row = {
    username: vu.username,
    password_hash: bcrypt.hashSync(password, BCRYPT_ROUNDS),
    dept,
    role,
    hide: String(body.hide || "").trim(),
    projects: String(body.projects || "").trim().toLowerCase(),
    trade,
    hide_electrical: String(body.hideElectrical || body.hide_electrical || "").trim(),
    warehouse_sig_sections: warehouseSigSectionsCsv(sections),
    module_access: moduleAccessJson,
    signature: sigIn.value,
    signature_role: parseSignatureRole(body.signatureRole != null ? body.signatureRole : body.signature_role),
    companies,
    updated_at: isoNow(),
  };
  const { error } = await sb().from("users").insert(row);
  if (error && missingSignatureRoleColumn(error)) {
    const { signature_role: _role, ...rest } = row;
    const retry = await sb().from("users").insert(rest);
    if (retry.error) throw retry.error;
  } else if (error) throw error;
  try {
    await markLibraryAssigned(body.signatureLibraryId || body.signature_library_id, vu.username, auth);
  } catch (_e) { /* library tag is best-effort */ }
  return { ok: true, success: true, user: publicUser(row), message: "User created." };
}

export async function handleUpdateUser(body: Record<string, unknown>, auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;

  const vu = validateUsername(body.username || body.targetUsername);
  if (!vu.ok) return { ok: false, success: false, error: "bad_username", message: vu.message };

  const { data: existing, error: findErr } = await sb().from("users").select("*").eq("username", vu.username).maybeSingle();
  if (findErr) throw findErr;
  if (!existing) return { ok: false, success: false, error: "not_found", message: "User not found." };

  const patch: Record<string, unknown> = { updated_at: isoNow() };

  if (bodyHasModuleAccess(body)) {
    const access = moduleAccessFromBody(body);
    const derived = deriveAccountFromModuleAccess(access, {
      hide: body.hide != null ? body.hide : existing.hide,
    });
    if (!derived.dept && derived.role !== "admin") {
      return {
        ok: false,
        success: false,
        error: "bad_access",
        message: "Pick at least one module with Read or Read/Write.",
      };
    }
    patch.module_access = moduleAccessToJson(access);
    patch.role = derived.role;
    patch.dept = derived.role === "admin" && !derived.dept ? "all" : derived.dept;
    patch.warehouse_sig_sections = warehouseSigSectionsCsv(derived.warehouseSigSections);
  } else {
    if (body.dept != null) {
      const vd = validateDept(body.dept);
      if (!vd.ok) return { ok: false, success: false, error: "bad_dept", message: vd.message };
      patch.dept = vd.dept;
    }
    if (body.role != null) {
      const vr = validateRole(body.role);
      if (!vr.ok) return { ok: false, success: false, error: "bad_role", message: vr.message };
      patch.role = vr.role;
    }
    if (body.warehouseSigSections != null || body.warehouse_sig_sections != null) {
      const nextRole = normalizeRole(patch.role != null ? patch.role : existing.role);
      const sections = parseWarehouseSigSections(
        body.warehouseSigSections != null ? body.warehouseSigSections : body.warehouse_sig_sections,
        nextRole,
      );
      patch.warehouse_sig_sections = warehouseSigSectionsCsv(sections);
    }
  }

  if (body.hide != null) patch.hide = String(body.hide || "").trim();
  if (body.companies != null) patch.companies = companiesToText(body.companies);
  if (body.projects != null) patch.projects = String(body.projects || "").trim().toLowerCase();
  if (body.trade != null || body.role != null || bodyHasModuleAccess(body)) {
    const nextRole = normalizeRole(patch.role != null ? patch.role : existing.role);
    patch.trade = nextRole === "worker"
      ? normalizeTrade(body.trade != null ? body.trade : existing.trade)
      : "";
  }
  if (body.hideElectrical != null || body.hide_electrical != null) {
    patch.hide_electrical = String(body.hideElectrical || body.hide_electrical || "").trim();
  }

  const password = String(body.password || "").trim();
  if (password) {
    if (password.length < 4) {
      return { ok: false, success: false, error: "bad_password", message: "Password must be at least 4 characters." };
    }
    patch.password_hash = bcrypt.hashSync(password, BCRYPT_ROUNDS);
  }

  if (body.signature !== undefined) {
    const sigIn = parseUserSignature(body.signature);
    if (!sigIn.ok) return { ok: false, success: false, error: "bad_signature", message: sigIn.message };
    patch.signature = sigIn.value;
  }
  if (body.signatureRole !== undefined || body.signature_role !== undefined) {
    patch.signature_role = parseSignatureRole(body.signatureRole != null ? body.signatureRole : body.signature_role);
  }

  const nextRole = normalizeRole(patch.role != null ? patch.role : existing.role);
  if (nextRole === "worker") {
    const trade = String(patch.trade != null ? patch.trade : existing.trade || "");
    const dept = normalizeDeptField(patch.dept != null ? patch.dept : existing.dept).replace(/\s/g, "");
    if (!trade && dept !== "asaas") {
      return {
        ok: false,
        success: false,
        error: "trade_required",
        message: "Worker accounts need a trade (plumber, painting, tiles, wood, or electric).",
      };
    }
  }

  if (!bodyHasModuleAccess(body)) {
    let sections = parseWarehouseSigSections(
      patch.warehouse_sig_sections != null ? patch.warehouse_sig_sections : existing.warehouse_sig_sections,
      nextRole,
    );
    const baseDept = String(patch.dept != null ? patch.dept : existing.dept || "");
    const nextAccess = resolveModuleAccessForUser({
      ...existing,
      ...patch,
      warehouse_sig_sections: warehouseSigSectionsCsv(sections),
    });
    if (isWarehouseStaff(nextRole, baseDept, nextAccess)) {
      sections = [];
      patch.warehouse_sig_sections = "";
    }
    const signer = isWarehouseSigner(nextRole, sections.join(","), baseDept, nextAccess);
    patch.dept = ensureWarehouseInDept(baseDept, signer);
    patch.module_access = moduleAccessToJson(nextAccess);
  }

  // Don't demote yourself out of admin (lock-out protection)
  const selfAdmin =
    moduleLevel(auth.moduleAccess, "admin") === "write" || normalizeRole(auth.role) === "admin";
  if (vu.username === normalizeWorkerId(auth.username) && selfAdmin) {
    const nextAccess = parseModuleAccess(patch.module_access != null ? patch.module_access : existing.module_access);
    const nextIsAdmin = nextRole === "admin" || moduleLevel(nextAccess, "admin") === "write";
    if (!nextIsAdmin) {
      return {
        ok: false,
        success: false,
        error: "not_allowed",
        message: "You cannot remove admin from your own account.",
      };
    }
  }

  const nextAccessForDirector = parseModuleAccess(
    patch.module_access != null ? patch.module_access : existing.module_access,
  );
  const directorLock = await assertSingleHrDirector(
    nextAccessForDirector,
    vu.username,
    patch.companies != null ? patch.companies : existing.companies,
    nextRole,
  );
  if (directorLock) return directorLock;

  const { error } = await sb().from("users").update(patch).eq("username", vu.username);
  if (error && missingSignatureRoleColumn(error)) {
    const fallback = { ...patch };
    delete fallback.signature_role;
    const retry = await sb().from("users").update(fallback).eq("username", vu.username);
    if (retry.error) throw retry.error;
  } else if (error) throw error;

  if (password) {
    await sb().from("sessions").delete().eq("username", vu.username);
  }

  const { data: updated } = await sb().from("users").select("*").eq("username", vu.username).maybeSingle();
  try {
    await markLibraryAssigned(body.signatureLibraryId || body.signature_library_id, vu.username, auth);
  } catch (_e) { /* library tag is best-effort */ }
  return {
    ok: true,
    success: true,
    user: publicUser((updated || { ...existing, ...patch }) as Record<string, unknown>),
    message: password ? "User updated. Their sessions were signed out." : "User updated.",
  };
}

export async function handleSaveMySignature(body: Record<string, unknown>, auth: AuthOk) {
  const sigIn = parseUserSignature(body.signature);
  if (!sigIn.ok) return { ok: false, success: false, error: "bad_signature", message: sigIn.message };
  if (!sigIn.value) {
    return { ok: false, success: false, error: "bad_signature", message: "Choose a signature image first." };
  }
  const username = normalizeWorkerId(auth.username);
  const { error } = await sb()
    .from("users")
    .update({ signature: sigIn.value, updated_at: isoNow() })
    .eq("username", username);
  if (error) throw error;
  return {
    ok: true,
    success: true,
    signature: sigIn.value,
    message: "E-signature saved to your account.",
  };
}

function canViewHrSignatures(auth: AuthOk) {
  if (isAdminAuth(auth)) return true;
  if (moduleLevel(auth.moduleAccess, "hr") !== "none") return true;
  if (moduleLevel(auth.moduleAccess, "hr_director") !== "none") return true;
  if (moduleLevel(auth.moduleAccess, "hr_line") !== "none") return true;
  return false;
}

export async function handleListHrSignatures(auth: AuthOk) {
  if (!canViewHrSignatures(auth)) {
    return { ok: false, success: false, error: "not_allowed", message: "Not allowed." };
  }
  let { data, error } = await sb()
    .from("users")
    .select("username,signature,signature_role")
    .order("username");
  if (error && missingSignatureRoleColumn(error)) {
    const retry = await sb().from("users").select("username,signature").order("username");
    data = retry.data;
    error = retry.error;
  }
  if (error) throw error;
  const signatures = (data || [])
    .map((r) => {
      const signature = String(r.signature || "").trim();
      const signatureRole = parseSignatureRole(r.signature_role);
      return {
        username: String(r.username || ""),
        signatureRole,
        signature,
      };
    })
    .filter((r) => r.username && r.signature);
  return { ok: true, signatures };
}

export async function handleDeleteUser(body: Record<string, unknown>, auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;

  const vu = validateUsername(body.username || body.targetUsername);
  if (!vu.ok) return { ok: false, success: false, error: "bad_username", message: vu.message };

  if (vu.username === normalizeWorkerId(auth.username)) {
    return { ok: false, success: false, error: "not_allowed", message: "You cannot delete your own account." };
  }

  const { data: existing, error: findErr } = await sb().from("users").select("username,role,module_access").eq("username", vu.username).maybeSingle();
  if (findErr) throw findErr;
  if (!existing) return { ok: false, success: false, error: "not_found", message: "User not found." };

  const targetIsAdmin =
    normalizeRole(existing.role) === "admin" ||
    moduleLevel(existing.module_access, "admin") === "write";
  if (targetIsAdmin) {
    const { data: users, error: aErr } = await sb().from("users").select("username,role,module_access");
    if (aErr) throw aErr;
    const admins = (users || []).filter((u) =>
      normalizeRole(u.role) === "admin" || moduleLevel(u.module_access, "admin") === "write"
    );
    if (admins.length <= 1) {
      return { ok: false, success: false, error: "not_allowed", message: "Cannot delete the last admin account." };
    }
  }

  await sb().from("sessions").delete().eq("username", vu.username);
  const { error } = await sb().from("users").delete().eq("username", vu.username);
  if (error) throw error;
  try {
    const items = await readAccountLib();
    const next = items.map((it) => it.assignedTo === vu.username ? { ...it, assignedTo: "" } : it);
    await writeAccountLib(next, auth);
  } catch (_e) { /* library tag is best-effort */ }
  return { ok: true, success: true, message: "User deleted." };
}

const ACCOUNT_SIG_LIB_KEY = "account_signatures";
const ACCOUNT_SIG_LIB_MAX = 80;

type AccountLibSig = {
  id: string;
  label: string;
  image: string;
  role: string;
  assignedTo: string;
  createdAt: string;
};

function normalizeAccountLib(raw: unknown): AccountLibSig[] {
  const settings = (raw && typeof raw === "object") ? raw as Record<string, unknown> : {};
  const items = Array.isArray(settings.items) ? settings.items : (Array.isArray(raw) ? raw : []);
  return items.map((it, i) => {
    const row = (it && typeof it === "object") ? it as Record<string, unknown> : {};
    return {
      id: String(row.id || `acsig-${i}`),
      label: String(row.label || row.name || "Signature").trim() || "Signature",
      image: String(row.image || ""),
      role: parseSignatureRole(row.role),
      assignedTo: normalizeWorkerId(row.assignedTo || row.assigned_to || ""),
      createdAt: String(row.createdAt || row.created_at || ""),
    };
  }).filter((s) => !!s.image);
}

function normalizeSkippedIds(raw: unknown): string[] {
  const settings = (raw && typeof raw === "object") ? raw as Record<string, unknown> : {};
  const arr = Array.isArray(settings.skippedIds) ? settings.skippedIds : [];
  const out: string[] = [];
  const seen: Record<string, number> = {};
  for (const item of arr) {
    const id = String(item || "").trim();
    if (!id || seen[id]) continue;
    seen[id] = 1;
    out.push(id);
  }
  return out;
}

async function readAccountLibRow(): Promise<{ items: AccountLibSig[]; skippedIds: string[] }> {
  const { data, error } = await sb().from("ui_settings").select("settings").eq("key", ACCOUNT_SIG_LIB_KEY).maybeSingle();
  if (error) throw error;
  return {
    items: normalizeAccountLib(data?.settings),
    skippedIds: normalizeSkippedIds(data?.settings),
  };
}

async function readAccountLib(): Promise<AccountLibSig[]> {
  return (await readAccountLibRow()).items;
}

async function writeAccountLib(items: AccountLibSig[], auth: AuthOk, skippedIds?: string[]) {
  const skipped = skippedIds || (await readAccountLibRow()).skippedIds;
  const now = isoNow();
  const { error } = await sb().from("ui_settings").upsert({
    key: ACCOUNT_SIG_LIB_KEY,
    settings: { items, skippedIds: skipped, updatedBy: String(auth.username || "") },
    updated_at: now,
  });
  if (error) throw error;
  return now;
}

async function markLibraryAssigned(rawId: unknown, username: string, auth: AuthOk) {
  const id = String(rawId || "").trim();
  if (!id || !username) return;
  const items = await readAccountLib();
  const next = items.map((it) => {
    if (it.id === id) return { ...it, assignedTo: username };
    if (it.assignedTo === username) return { ...it, assignedTo: "" };
    return it;
  });
  await writeAccountLib(next, auth);
}

export async function handleListAccountSigs(auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;
  const row = await readAccountLibRow();
  return { ok: true, items: row.items, skippedIds: row.skippedIds };
}

export async function handleAddAccountSig(body: Record<string, unknown>, auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;
  const sigIn = parseUserSignature(body.image != null ? body.image : body.signature);
  if (!sigIn.ok) return { ok: false, success: false, error: "bad_signature", message: sigIn.message };
  if (!sigIn.value) {
    return { ok: false, success: false, error: "bad_signature", message: "Choose a signature image first." };
  }
  const label = String(body.label || body.name || "").trim() || "Signature";
  const items = await readAccountLib();
  if (items.length >= ACCOUNT_SIG_LIB_MAX) {
    return { ok: false, success: false, error: "too_many", message: "Maximum " + ACCOUNT_SIG_LIB_MAX + " saved signatures." };
  }
  const row: AccountLibSig = {
    id: "acsig-" + crypto.randomUUID(),
    label,
    image: sigIn.value,
    role: parseSignatureRole(body.role != null ? body.role : body.signatureRole),
    assignedTo: "",
    createdAt: isoNow(),
  };
  items.push(row);
  await writeAccountLib(items, auth);
  return { ok: true, success: true, item: row, items, message: "Signature saved. Attach it when you create the user." };
}

export async function handleDeleteAccountSig(body: Record<string, unknown>, auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id", message: "Signature id is required." };
  const row = await readAccountLibRow();
  const items = row.items.filter((it) => it.id !== id);
  const skippedIds = row.skippedIds.includes(id) ? row.skippedIds : row.skippedIds.concat([id]);
  await writeAccountLib(items, auth, skippedIds);
  return { ok: true, success: true, items, message: "Removed from saved signatures." };
}

export async function handleUpdateAccountSig(body: Record<string, unknown>, auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id", message: "Signature id is required." };
  const items = await readAccountLib();
  const idx = items.findIndex((it) => it.id === id);
  if (idx < 0) return { ok: false, success: false, error: "not_found", message: "Saved signature not found." };
  const next = items.slice();
  const label = String(body.label != null ? body.label : body.name || next[idx].label).trim() || next[idx].label;
  const role = (body.role !== undefined || body.signatureRole !== undefined)
    ? parseSignatureRole(body.role != null ? body.role : body.signatureRole)
    : next[idx].role;
  next[idx] = { ...next[idx], label, role };
  await writeAccountLib(next, auth);
  return { ok: true, success: true, items: next, message: "Stamp updated." };
}

export async function handleImportAccountSigs(body: Record<string, unknown>, auth: AuthOk) {
  const denied = requireAdmin(auth);
  if (denied) return denied;
  const incoming = Array.isArray(body.items) ? body.items : [];
  if (!incoming.length) {
    return { ok: false, success: false, error: "empty", message: "No signatures to import." };
  }
  const row = await readAccountLibRow();
  const items = row.items.slice();
  const byId = new Map(items.map((it) => [it.id, it]));
  const skipped = row.skippedIds.slice();
  const markSkipped = (id: string) => {
    if (id && !skipped.includes(id)) skipped.push(id);
  };
  let added = 0;
  let replaced = 0;
  for (const raw of incoming) {
    const recIn = (raw && typeof raw === "object") ? raw as Record<string, unknown> : {};
    const sigIn = parseUserSignature(recIn.image != null ? recIn.image : recIn.signature);
    if (!sigIn.ok || !sigIn.value) continue;
    const wantedId = String(recIn.id || "").trim();
    const id = /^[a-zA-Z0-9._-]{3,80}$/.test(wantedId) ? wantedId : ("acsig-" + crypto.randomUUID());
    if (byId.has(id)) {
      if (recIn.replace === true) {
        const prev = byId.get(id)!;
        prev.image = sigIn.value;
        const who = normalizeWorkerId(recIn.username || prev.assignedTo);
        if (who) {
          await sb().from("users").update({ signature: sigIn.value, updated_at: isoNow() }).eq("username", who);
          if (!prev.assignedTo) prev.assignedTo = who;
        }
        replaced++;
      }
      markSkipped(id);
      continue;
    }
    if (items.length >= ACCOUNT_SIG_LIB_MAX) break;
    const rec: AccountLibSig = {
      id,
      label: String(recIn.label || recIn.name || "Signature").trim() || "Signature",
      image: sigIn.value,
      role: parseSignatureRole(recIn.role != null ? recIn.role : recIn.signatureRole),
      assignedTo: "",
      createdAt: isoNow(),
    };
    items.push(rec);
    byId.set(id, rec);
    markSkipped(id);
    added++;
  }
  if (added || replaced || skipped.length !== row.skippedIds.length) await writeAccountLib(items, auth, skipped);
  return {
    ok: true,
    success: true,
    items,
    added,
    replaced,
    skippedIds: skipped,
    message: added ? (added + " e-signature(s) saved. Attach each one to a user.") : "Those stamps are already saved.",
  };
}
