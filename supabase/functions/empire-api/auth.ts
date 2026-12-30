import bcrypt from "https://esm.sh/bcryptjs@2.4.3";
import { TOKEN_TTL_MS } from "./config.ts";
import { sb, isoNow } from "./db.ts";
import {
  applyHideTokens,
  computePerms,
  deptListAllows,
  isCleaningSupervisorRole,
  normalizeDeptField,
  normalizeProjectsField,
  normalizeRole,
  normalizeTrade,
  normalizeWorkerId,
  tokenDeptAllows,
  parseWarehouseSigSections,
  isWarehouseSigner,
  resolveModuleAccessForUser,
  deriveAccountFromModuleAccess,
  moduleAccessToJson,
  type ModuleAccessMap,
} from "./helpers.ts";
import { companiesForUser, type Company } from "./company.ts";
import { currentDevice, SEEN_EVERY_MS } from "./devices.ts";

export type AuthOk = {
  ok: true;
  username: string;
  dept: string;
  role: string;
  trade: string;
  perms?: Record<string, boolean>;
  warehouseSigSections?: string[];
  moduleAccess?: ModuleAccessMap;
  /** E2 / E3 this account may open. */
  companies?: Company[];
};

export type AuthFail = { ok: false; error: string; message?: string; success?: false };

export async function getUser(username: string) {
  const u = normalizeWorkerId(username);
  const { data, error } = await sb().from("users").select("*").eq("username", u).maybeSingle();
  if (error) throw error;
  return data;
}

/** Only the columns the login check reads — no signature image, no password hash.
 *  verifyTokenSession and enrichAuthRole both read the same user within one request,
 *  so keep the row for 3 seconds in this function instance to avoid the second trip. */
const AUTH_USER_COLS = "username,dept,role,hide,projects,trade,warehouse_sig_sections,module_access,companies";
const AUTH_USER_TTL_MS = 3000;
const authUserCache = new Map<string, { at: number; row: Promise<Record<string, unknown> | null> }>();

async function getAuthUser(username: string): Promise<Record<string, unknown> | null> {
  const u = normalizeWorkerId(username);
  const now = Date.now();
  const hit = authUserCache.get(u);
  if (hit && now - hit.at < AUTH_USER_TTL_MS) return hit.row;
  const row = (async () => {
    const { data, error } = await sb().from("users").select(AUTH_USER_COLS).eq("username", u).maybeSingle();
    if (error) throw error;
    return data as Record<string, unknown> | null;
  })();
  authUserCache.set(u, { at: now, row });
  row.catch(() => authUserCache.delete(u));
  if (authUserCache.size > 500) {
    for (const [k, v] of authUserCache) if (now - v.at >= AUTH_USER_TTL_MS) authUserCache.delete(k);
  }
  return row;
}

export function projectsForUser(user: Record<string, unknown> | null): string[] {
  if (!user) return [];
  return normalizeProjectsField(user.projects, user.dept);
}

export function tradeForUser(user: Record<string, unknown> | null): string {
  if (!user) return "";
  return normalizeTrade(user.trade);
}

export function signatureRoleForUser(user: Record<string, unknown> | null): string {
  const s = String(user?.signature_role || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (s === "employee") return "emp";
  if (s === "line_manager" || s === "manager") return "line";
  if (s === "human_resources") return "hr";
  if (s === "emp" || s === "line" || s === "director" || s === "hr") return s;
  return "";
}

export async function projectAllowedForUser(username: string, project: unknown): Promise<boolean> {
  const user = await getUser(username);
  const projects = projectsForUser(user);
  if (!projects.length) return true;
  return projects.indexOf(String(project || "").trim().toLowerCase()) !== -1;
}

function passwordMatches(password: string, hash: string): Promise<boolean> {
  if (!password || !hash) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      bcrypt.compare(password, hash, (err: unknown, ok: boolean) => {
        resolve(!err && !!ok);
      });
    } catch (_e) {
      resolve(false);
    }
  });
}

export async function verifyPassword(body: Record<string, unknown>) {
  const username = normalizeWorkerId(body.username);
  const password = String(body.password || "").trim();
  const user = await getUser(username);
  if (!user) {
    return { ok: false, success: false, error: "bad_password", message: "Wrong password." };
  }
  const hash = String(user.password_hash || "");
  if (!await passwordMatches(password, hash)) {
    return { ok: false, success: false, error: "bad_password", message: "Wrong password." };
  }
  return { ok: true, success: true };
}

export async function handleLogin(body: Record<string, unknown>) {
  const username = normalizeWorkerId(body.username);
  const password = String(body.password || "").trim();
  let requestedDept = normalizeDeptField(body.dept);
  const autoLogin = requestedDept === "auto" || requestedDept === "home";
  if (!requestedDept && !autoLogin) requestedDept = "cleaning";

  const user = await getUser(username);
  if (!user) {
    return {
      ok: false,
      success: false,
      message: "Invalid username or password",
      error: "Invalid username, password, or department",
    };
  }
  const hash = String(user.password_hash || "");
  const passOk = await passwordMatches(password, hash);
  if (!passOk) {
    return {
      ok: false,
      success: false,
      message: "Invalid username or password",
      error: "Invalid username, password, or department",
    };
  }

  const access = resolveModuleAccessForUser(user as Record<string, unknown>);
  const derived = deriveAccountFromModuleAccess(access, { hide: user.hide });
  const userDept = normalizeDeptField(derived.dept || user.dept);
  if (!userDept) {
    return {
      ok: false,
      success: false,
      message:
        'No module access set for this user. In Admin → Users, set Read or Read/Write on at least one module.',
      error: "department_not_set",
    };
  }
  if (!autoLogin && !deptListAllows(userDept, requestedDept)) {
    return {
      ok: false,
      success: false,
      message: "This login is not allowed for this section",
      error: "This login is not allowed for this section",
    };
  }

  const rp = { role: derived.role, perms: derived.perms };
  const projects = projectsForUser({ ...user, dept: userDept });
  const trade = tradeForUser(user);
  if (rp.role === "worker" && !trade) {
    if (!deptListAllows(userDept, "asaas") || String(userDept || "").replace(/\s/g, "") !== "asaas") {
      return {
        ok: false,
        success: false,
        message: "Worker account needs a trade (plumber, painting, tiles, wood, or electric).",
        error: "trade_not_set",
      };
    }
  }

  const token = crypto.randomUUID();
  const now = Date.now();
  const sessionRow = {
    token,
    username,
    dept: userDept,
    created_at: now,
    role: rp.role,
    pw_digest: "",
  };
  const dev = currentDevice();
  const { error: devError } = await sb().from("sessions").insert({
    ...sessionRow,
    device_kind: dev?.kind || "",
    device_label: dev?.label || "",
    login_at: now,
    last_seen: now,
  });
  if (devError) {
    // Device details must never stop a login (for example before their SQL has run).
    const { error } = await sb().from("sessions").insert(sessionRow);
    if (error) throw error;
  }

  const electricalHide = String(user.hide_electrical || "");
  const electricalPerms = { ...rp.perms };
  applyHideTokens(electricalPerms, electricalHide);

  const loginFcm = String(body.fcmToken || body.pushToken || "").trim();
  if (loginFcm && (rp.role === "worker" || isCleaningSupervisorRole(rp.role))) {
    await sb().from("worker_push_tokens").upsert({
      username,
      fcm_token: loginFcm,
      platform: String(body.platform || "web-fcm"),
      updated_at: isoNow(),
    });
  }

  return {
    ok: true,
    success: true,
    token,
    username,
    dept: userDept,
    role: rp.role,
    perms: rp.perms,
    electricalHide,
    electricalPerms,
    projects,
    trade,
    warehouseSigSections: derived.warehouseSigSections.length
      ? derived.warehouseSigSections
      : parseWarehouseSigSections(user.warehouse_sig_sections, rp.role),
    moduleAccess: moduleAccessToJson(access),
    companies: companiesForUser(user.companies, rp.role, access),
    signature: String(user.signature || ""),
    signatureRole: signatureRoleForUser(user as Record<string, unknown>),
    message: "Login successful",
  };
}

export async function handleGetPerms(body: Record<string, unknown>) {
  if (!body.token) return { ok: false, error: "No token" };
  const sess = await verifyTokenSession(String(body.token));
  if (!sess.ok) return sess;
  const user = await getUser(sess.username);
  if (!user) return { ok: false, error: "User not found" };
  const access = resolveModuleAccessForUser(user as Record<string, unknown>);
  const derived = deriveAccountFromModuleAccess(access, { hide: user.hide });
  const electricalHide = String(user.hide_electrical || "");
  const electricalPerms = { ...derived.perms };
  applyHideTokens(electricalPerms, electricalHide);
  return {
    ok: true,
    role: derived.role,
    dept: normalizeDeptField(derived.dept || user.dept),
    perms: derived.perms,
    electricalHide,
    electricalPerms,
    projects: projectsForUser({ ...user, dept: derived.dept }),
    trade: tradeForUser(user),
    warehouseSigSections: derived.warehouseSigSections.length
      ? derived.warehouseSigSections
      : parseWarehouseSigSections(user.warehouse_sig_sections, derived.role),
    moduleAccess: moduleAccessToJson(access),
    companies: companiesForUser(user.companies, derived.role, access),
    signature: String(user.signature || ""),
    signatureRole: signatureRoleForUser(user as Record<string, unknown>),
  };
}

/** Unix seconds (~1e9) from older rows, or Date.now() milliseconds (~1e12). */
function sessionCreatedMs(raw: unknown): number {
  const n = Number(raw) || 0;
  if (!n || !isFinite(n)) return 0;
  if (n < 1e11) return Math.round(n * 1000);
  return n;
}

/** Users page: remember the device and the last use of this login. Not awaited, and never fails the request. */
function noteSessionDevice(row: Record<string, unknown>) {
  if (!("last_seen" in row)) return; // its SQL has not run yet
  const now = Date.now();
  if (row.device_kind && now - (Number(row.last_seen) || 0) < SEEN_EVERY_MS) return;
  const dev = currentDevice();
  if (!dev) return;
  sb().from("sessions")
    .update({ device_kind: dev.kind, device_label: dev.label, last_seen: now })
    .eq("token", String(row.token))
    .then(() => {}, () => {});
}

/** Logout button: end this one login on the server too. Other devices stay logged in. */
export async function handleLogout(body: Record<string, unknown>) {
  const token = String(body.token || "");
  if (!token) return { ok: false, error: "No token" };
  const { error } = await sb().from("sessions").delete().eq("token", token);
  if (error) throw error;
  return { ok: true };
}

export async function verifyTokenSession(token: string): Promise<AuthOk | AuthFail> {
  if (!token) return { ok: false, error: "No token" };
  const { data, error } = await sb().from("sessions").select("*").eq("token", token).maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false, error: "Invalid token" };
  const created = sessionCreatedMs(data.created_at);
  const age = Date.now() - created;
  if (!created || age > TOKEN_TTL_MS) {
    return { ok: false, error: "Token expired" };
  }
  // Desk PCs stay logged in for weeks. Refresh the clock while they are still using the app
  // so a 30-day login does not die mid-shift. Idle sessions still expire after TOKEN_TTL_MS.
  // Do not await: a slow clock update must not stall the request that proved the session.
  if (age > 12 * 60 * 60 * 1000) {
    sb().from("sessions").update({ created_at: Date.now() }).eq("token", token).then(() => {}).catch(() => {});
  }
  noteSessionDevice(data as Record<string, unknown>);
  const user = await getAuthUser(String(data.username));
  const access = user ? resolveModuleAccessForUser(user as Record<string, unknown>) : undefined;
  const derived = access
    ? deriveAccountFromModuleAccess(access, { hide: user?.hide })
    : null;
  return {
    ok: true,
    username: normalizeWorkerId(data.username),
    dept: normalizeDeptField(derived?.dept || data.dept),
    role: normalizeRole(derived?.role || data.role || user?.role),
    trade: tradeForUser(user),
    warehouseSigSections: derived?.warehouseSigSections?.length
      ? derived.warehouseSigSections
      : parseWarehouseSigSections(user?.warehouse_sig_sections, data.role || user?.role),
    moduleAccess: access,
    perms: derived?.perms,
    companies: companiesForUser(user?.companies, derived?.role || data.role || user?.role, access),
  };
}

export async function verifyToken(
  token: string,
  requiredDept: string,
): Promise<AuthOk | AuthFail> {
  const sess = await verifyTokenSession(token);
  if (!sess.ok) return sess;
  if (
    requiredDept &&
    !tokenDeptAllows(sess.dept, requiredDept) &&
    normalizeRole(sess.role) !== "admin"
  ) {
    return { ok: false, error: "This login is not allowed for this section" };
  }
  return sess;
}

export async function enrichAuthRole(auth: AuthOk): Promise<AuthOk> {
  const user = await getAuthUser(auth.username);
  if (user) {
    const access = resolveModuleAccessForUser(user as Record<string, unknown>);
    const derived = deriveAccountFromModuleAccess(access, { hide: user.hide });
    auth.role = derived.role;
    auth.dept = normalizeDeptField(derived.dept || auth.dept);
    auth.trade = tradeForUser(user);
    auth.warehouseSigSections = derived.warehouseSigSections.length
      ? derived.warehouseSigSections
      : parseWarehouseSigSections(user.warehouse_sig_sections, auth.role);
    auth.moduleAccess = access;
    auth.perms = derived.perms;
    auth.companies = companiesForUser(user.companies, derived.role, access);
  }
  return auth;
}
