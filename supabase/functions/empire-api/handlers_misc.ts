import { AuthOk, getUser, projectsForUser } from "./auth.ts";
import { resetPasswordOk, SHEET_TO_TABLE } from "./config.ts";
import { hseHubStats } from "./handlers_hse.ts";
import { fmtDate, isoNow, nextCounter, sb, selectAllRows, trashRows } from "./db.ts";
import {
  isCleaningSupervisorRole,
  normalizeTrade,
  normalizeWorkerId,
  summaryAllowedForToken,
} from "./helpers.ts";

function isAsaasGuard(username: string): boolean {
  return normalizeWorkerId(username) === "asaas_guard1";
}

function asaasToApi(r: Record<string, unknown>) {
  return {
    id: r.id,
    num: r.num,
    date: fmtDate(r.date),
    building: r.building,
    floor: r.floor,
    spot: r.spot,
    itemDescription: r.item_description,
    photo: r.photo,
    apartment: r.apartment,
    status: r.status,
    warehouseNote: r.warehouse_note,
    removedBy: r.removed_by,
    removedByName: r.removed_by_name,
    createdAt: r.created_at,
    returnedAt: r.returned_at,
    returnedTo: r.returned_to,
    returnApartment: r.return_apartment,
    returnPhoto: r.return_photo,
    returnNote: r.return_note,
    updatedAt: r.updated_at,
    photo2: r.photo2,
  };
}

export async function handleGetAsaasItems() {
  const { data, error } = await sb().from("asaas_items").select("*");
  if (error) throw error;
  const out = (data || []).map(asaasToApi);
  out.sort((a, b) => String(b.createdAt || b.date || "").localeCompare(String(a.createdAt || a.date || "")));
  return out;
}

export async function handleAddAsaasItem(body: Record<string, unknown>, auth: AuthOk) {
  const building = String(body.building || "").trim();
  const floor = String(body.floor || "").trim();
  const spot = String(body.spot || "").trim();
  const itemDescription = String(body.itemDescription || body.item || "").trim();
  const photo = String(body.photo || "").trim();
  const apartment = String(body.apartment || "").trim();
  if (!itemDescription && !photo) {
    return { ok: false, success: false, error: "empty_item", message: "Add a description or photo before saving." };
  }
  if (!building || !floor) {
    return { ok: false, success: false, error: "missing_location", message: "Building and floor are required." };
  }
  if (!photo) {
    return { ok: false, success: false, error: "missing_photo", message: "A corridor photo is required." };
  }
  const id = String(body.id || "") || `asaas-${Date.now()}`;
  if (body.id) {
    const { data: ex } = await sb().from("asaas_items").select("id,num").eq("id", id).maybeSingle();
    if (ex) return { ok: true, success: true, id, num: ex.num || null, deduped: true };
  }
  const num = await nextCounter("asanum_AsaasItems");
  const now = isoNow();
  const { error } = await sb().from("asaas_items").insert({
    id,
    num,
    date: now.slice(0, 10),
    building,
    floor,
    spot,
    item_description: itemDescription,
    photo,
    apartment,
    status: "in_warehouse",
    warehouse_note: "",
    removed_by: normalizeWorkerId(auth.username),
    removed_by_name: String(body.removedByName || body.displayName || auth.username || "").trim(),
    created_at: now,
    returned_at: "",
    returned_to: "",
    return_apartment: "",
    return_photo: "",
    return_note: "",
    updated_at: now,
    photo2: "",
  });
  if (error) throw error;
  return { ok: true, success: true, id, num };
}

export async function handleUpdateAsaasItem(body: Record<string, unknown>, auth: AuthOk) {
  if (!isAsaasGuard(auth.username)) {
    return { ok: false, success: false, error: "not_allowed", message: "Only the mobile guard can update warehouse items." };
  }
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: row } = await sb().from("asaas_items").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, success: false, error: "not_found" };
  if (String(row.status).toLowerCase() === "returned") {
    return { ok: false, success: false, error: "already_returned" };
  }
  const sticker = String(body.photo2 || "").trim();
  if (!sticker) return { ok: false, success: false, error: "not_allowed", message: "Sticker photo is required." };
  if (body.apartment != null || body.warehouseNote != null || body.itemDescription != null) {
    return { ok: false, success: false, error: "not_allowed", message: "Mobile guard can only add the sticker photo." };
  }
  await sb().from("asaas_items").update({ photo2: sticker, updated_at: isoNow() }).eq("id", id);
  return { ok: true, success: true, id };
}

export async function handleMarkAsaasReturned(body: Record<string, unknown>, auth: AuthOk) {
  if (!isAsaasGuard(auth.username)) {
    return { ok: false, success: false, error: "not_allowed", message: "Only the mobile guard can mark items returned." };
  }
  const id = String(body.id || "").trim();
  const returnedTo = String(body.returnedTo || "").trim();
  const returnPhoto = String(body.returnPhoto || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  if (!returnedTo) return { ok: false, success: false, error: "missing_name" };
  if (!returnPhoto) return { ok: false, success: false, error: "missing_photo" };
  const { data: row } = await sb().from("asaas_items").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, success: false, error: "not_found" };
  if (String(row.status).toLowerCase() === "returned") {
    return { ok: false, success: false, error: "already_returned" };
  }
  const now = isoNow();
  await sb().from("asaas_items").update({
    status: "returned",
    returned_at: now,
    returned_to: returnedTo,
    return_apartment: String(body.returnApartment || body.apartment || "").trim(),
    return_photo: returnPhoto,
    return_note: String(body.returnNote || "").trim(),
    updated_at: now,
  }).eq("id", id);
  return { ok: true, success: true, id };
}

export async function handleDeleteAsaasItem(body: Record<string, unknown>) {
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data } = await sb().from("asaas_items").delete().eq("id", id).select("id");
  if (!data?.length) return { ok: false, success: false, error: "not_found" };
  return { ok: true, success: true, id };
}

export async function handleClearAsaasItems() {
  const { count } = await sb().from("asaas_items").select("*", { count: "exact", head: true });
  await sb().from("asaas_items").delete().gte("id", "");
  return { ok: true, success: true, deleted: count || 0 };
}

export async function handleGetApplicationCheckMeta() {
  const data = await selectAllRows<{ project?: string; status?: string }>("application_checks", {
    columns: "project,status",
  });
  const projects = new Set<string>();
  const statuses = new Set<string>();
  for (const r of data) {
    if (r.project) projects.add(String(r.project));
    if (r.status) statuses.add(String(r.status));
  }
  return { ok: true, projects: [...projects].sort(), statuses: [...statuses].sort() };
}

export async function handleGetApplicationChecks(body: Record<string, unknown>) {
  const data = await selectAllRows<Record<string, unknown>>("application_checks", {
    filter: (q) => {
      if (body.project) q = q.eq("project", String(body.project));
      if (body.status) q = q.eq("status", String(body.status));
      return q;
    },
  });
  return data.map((r) => ({
    id: r.id,
    project: r.project,
    propertyId: r.property_id,
    phone: r.phone,
    status: r.status,
    note: r.note,
    updatedAt: r.updated_at,
    updatedBy: r.updated_by,
  }));
}

export async function handleGetApplicationCheckDetail(body: Record<string, unknown>) {
  const id = String(body.id || "");
  const { data: row } = await sb().from("application_checks").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, error: "not_found" };
  const { data: hist } = await sb().from("application_check_history").select("*").eq("check_id", id);
  const history = (hist || [])
    .map((h) => ({
      id: h.id,
      checkId: h.check_id,
      field: h.field,
      oldValue: h.old_value,
      newValue: h.new_value,
      changedAt: h.changed_at,
      changedBy: h.changed_by,
    }))
    .sort((a, b) => String(b.changedAt).localeCompare(String(a.changedAt)));
  return {
    ok: true,
    id: row.id,
    project: row.project,
    propertyId: row.property_id,
    phone: row.phone,
    status: row.status,
    note: row.note,
    updatedAt: row.updated_at,
    updatedBy: row.updated_by,
    history,
  };
}

const APP_PENDING_TZ = "Asia/Baghdad";
const APP_PENDING_DAY_COUNT = 14;

function ymdInTimeZone_(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function addDaysYmd_(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const z = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${z(dt.getUTCMonth() + 1)}-${z(dt.getUTCDate())}`;
}

/** Unique apartments whose account status was changed to PENDING, grouped by local day. */
export async function handleGetApplicationPendingDaily(body: Record<string, unknown>) {
  const hist = await selectAllRows<{ check_id?: string; new_value?: string; changed_at?: string }>(
    "application_check_history",
    {
      columns: "check_id,new_value,changed_at",
      filter: (q) => q.eq("field", "status").ilike("new_value", "PENDING"),
    },
  );
  const today = ymdInTimeZone_(new Date().toISOString(), APP_PENDING_TZ);
  const byDate: Record<string, { ids: Set<string>; byProject: Record<string, Set<string>> }> = {};
  for (const h of hist) {
    if (String(h.new_value || "").trim().toUpperCase() !== "PENDING") continue;
    const day = ymdInTimeZone_(String(h.changed_at || ""), APP_PENDING_TZ);
    if (!day) continue;
    const checkId = String(h.check_id || "");
    if (!checkId) continue;
    const project = checkId.split("|")[0].toUpperCase();
    if (!byDate[day]) byDate[day] = { ids: new Set(), byProject: {} };
    byDate[day].ids.add(checkId);
    if (project) {
      if (!byDate[day].byProject[project]) byDate[day].byProject[project] = new Set();
      byDate[day].byProject[project].add(checkId);
    }
  }
  const days: Array<{ date: string; total: number; byProject: Record<string, number> }> = [];
  for (let i = 0; i < APP_PENDING_DAY_COUNT; i++) {
    const date = addDaysYmd_(today, -i);
    const bucket = byDate[date];
    const byProject: Record<string, number> = {};
    if (bucket) {
      for (const [p, set] of Object.entries(bucket.byProject)) byProject[p] = set.size;
    }
    days.push({
      date,
      total: bucket ? bucket.ids.size : 0,
      byProject,
    });
  }
  const project = String(body.project || "").trim().toUpperCase();
  if (project) {
    for (const day of days) {
      day.total = day.byProject[project] || 0;
    }
  }
  return {
    ok: true,
    timezone: APP_PENDING_TZ,
    today,
    todayCount: days[0] ? days[0].total : 0,
    days,
  };
}

export async function handleUpdateApplicationCheck(body: Record<string, unknown>, auth: AuthOk) {
  let id = String(body.id || "").trim();
  if (!id) {
    const project = String(body.project || "").trim().toUpperCase();
    const propertyId = String(body.propertyId || "").trim().toUpperCase();
    id = `${project}|${propertyId}`;
  }
  const { data: row } = await sb().from("application_checks").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, error: "not_found" };
  const patch: Record<string, unknown> = {
    updated_at: isoNow(),
    updated_by: auth.username,
  };
  const hist: unknown[] = [];
  const log = async (field: string, oldV: string, newV: string) => {
    if (oldV === newV) return;
    const hid = crypto.randomUUID();
    await sb().from("application_check_history").insert({
      id: hid,
      check_id: id,
      field,
      old_value: oldV,
      new_value: newV,
      changed_at: isoNow(),
      changed_by: auth.username,
    });
    hist.push({ id: hid, field, oldValue: oldV, newValue: newV });
  };
  if (body.phone != null) {
    const phone = String(body.phone).replace(/\D/g, "");
    await log("phone", String(row.phone || ""), phone);
    patch.phone = phone;
  }
  if (body.status != null) {
    const status = String(body.status || "").trim().toUpperCase().replace(/\s+/g, " ");
    await log("status", String(row.status || ""), status);
    patch.status = status;
  }
  if (body.note != null) patch.note = String(body.note || "");
  await sb().from("application_checks").update(patch).eq("id", id);
  const detail = await handleGetApplicationCheckDetail({ id });
  return { ok: true, success: true, ...detail };
}

export async function handleImportApplicationChecks(body: Record<string, unknown>, auth: AuthOk) {
  if (String(auth.role).toLowerCase() !== "admin") {
    return { ok: false, success: false, error: "not_allowed" };
  }
  const items = (body.items || []) as Array<Record<string, unknown>>;
  let inserted = 0, updated = 0, skipped = 0;
  for (const it of items) {
    const project = String(it.project || "").trim().toUpperCase();
    const propertyId = String(it.propertyId || "").trim().toUpperCase();
    if (!project || !propertyId) { skipped++; continue; }
    const id = `${project}|${propertyId}`;
    const { data: ex } = await sb().from("application_checks").select("id").eq("id", id).maybeSingle();
    const row = {
      id,
      project,
      property_id: propertyId,
      phone: String(it.phone || "").replace(/\D/g, ""),
      status: String(it.status || "").trim().toUpperCase().replace(/\s+/g, " "),
      note: String(it.note || ""),
      updated_at: isoNow(),
      updated_by: auth.username,
    };
    await sb().from("application_checks").upsert(row);
    if (ex) updated++;
    else inserted++;
  }
  return { ok: true, success: true, inserted, updated, skipped, processed: inserted + updated + skipped };
}

export async function handleClearApplicationChecks(body: Record<string, unknown>, auth: AuthOk) {
  if (String(auth.role).toLowerCase() !== "admin") {
    return { ok: false, success: false, error: "not_allowed" };
  }
  await sb().from("application_check_history").delete().gte("id", "");
  await sb().from("application_checks").delete().gte("id", "");
  return { ok: true, success: true };
}

function normalizeAppIssueKind_(raw: unknown): "customer" | "portal" {
  return String(raw || "").trim().toLowerCase() === "portal" ? "portal" : "customer";
}

const APP_ISSUE_EXTRA_MARK = "\n<!--egs-issue-extra-->";

function packAppIssueNote_(title: string, problem: string, solution: string): string {
  const extra = { problem: String(problem || ""), solution: String(solution || "") };
  if (!extra.problem && !extra.solution) return title;
  return title + APP_ISSUE_EXTRA_MARK + JSON.stringify(extra);
}

function unpackAppIssueNote_(note: string): { note: string; problem: string; solution: string } {
  const raw = String(note || "");
  const i = raw.indexOf(APP_ISSUE_EXTRA_MARK);
  if (i < 0) return { note: raw, problem: "", solution: "" };
  try {
    const extra = JSON.parse(raw.slice(i + APP_ISSUE_EXTRA_MARK.length)) as Record<string, unknown>;
    return {
      note: raw.slice(0, i),
      problem: String(extra.problem || ""),
      solution: String(extra.solution || ""),
    };
  } catch {
    return { note: raw, problem: "", solution: "" };
  }
}

function parseAppIssuePhotos_(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((u) => String(u || "").trim()).filter(Boolean);
  }
  const s = String(raw || "").trim();
  if (!s) return [];
  if (s.startsWith("[")) {
    try {
      const a = JSON.parse(s);
      if (Array.isArray(a)) return parseAppIssuePhotos_(a);
    } catch { /* ignore */ }
  }
  if (s.includes("\n")) return s.split(/\n+/).map((u) => u.trim()).filter(Boolean);
  return [s];
}

function packAppIssuePhotos_(urls: string[]): string {
  if (!urls.length) return "";
  if (urls.length === 1) return urls[0];
  return JSON.stringify(urls);
}

function parseAppIssueSeen_(raw: unknown): { username: string; at: string }[] {
  let v: unknown = raw;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return [];
    try { v = JSON.parse(t); } catch { return []; }
  }
  if (!Array.isArray(v)) return [];
  const out: { username: string; at: string }[] = [];
  const seen: Record<string, number> = {};
  for (const item of v) {
    let username = "";
    let at = "";
    if (typeof item === "string") username = item.trim();
    else if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      username = String(rec.username || rec.user || "").trim();
      at = String(rec.at || rec.seenAt || "");
    }
    const key = username.toLowerCase();
    if (!username || seen[key]) continue;
    seen[key] = 1;
    out.push({ username, at });
  }
  return out;
}

function appIssueToApi_(r: Record<string, unknown>) {
  const packed = unpackAppIssueNote_(String(r.note || ""));
  return {
    id: String(r.id || ""),
    num: Number(r.num || 0) || 0,
    kind: normalizeAppIssueKind_(r.kind),
    project: String(r.project || ""),
    propertyId: String(r.property_id || ""),
    phone: String(r.phone || "").replace(/\D/g, ""),
    note: packed.note,
    problem: String(r.problem || packed.problem || ""),
    solution: String(r.solution || packed.solution || ""),
    photo: packAppIssuePhotos_(parseAppIssuePhotos_(r.photo)),
    photos: parseAppIssuePhotos_(r.photo),
    status: String(r.status || "open").toLowerCase() === "fixed" ? "fixed" : "open",
    createdBy: String(r.created_by || ""),
    createdAt: r.created_at,
    fixedBy: String(r.fixed_by || ""),
    fixedAt: r.fixed_at,
    seenBy: parseAppIssueSeen_(r.seen_by ?? r.seenBy),
  };
}

export async function handleGetApplicationIssues(body: Record<string, unknown>) {
  const kind = String(body.kind || "").trim().toLowerCase();
  const data = await selectAllRows<Record<string, unknown>>("application_issues", {
    filter: (q) => {
      if (kind === "customer" || kind === "portal") q = q.eq("kind", kind);
      return q;
    },
  });
  return {
    ok: true,
    issues: data.map(appIssueToApi_).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
  };
}

export async function handleAddApplicationIssue(body: Record<string, unknown>, auth: AuthOk) {
  const kind = normalizeAppIssueKind_(body.kind);
  const propertyId = String(body.propertyId || "").trim().toUpperCase();
  const project = String(body.project || "").trim().toUpperCase()
    || (propertyId.indexOf("-") > 0 ? propertyId.split("-")[0] : "");
  const note = String(body.note || body.title || "").trim();
  const problem = String(body.problem || "").trim();
  const solution = String(body.solution || "").trim();
  const phone = String(body.phone || "").replace(/\D/g, "");
  const photo = packAppIssuePhotos_(parseAppIssuePhotos_(body.photos ?? body.photo));
  if (kind === "customer" && !propertyId) {
    return { ok: false, success: false, error: "missing_apartment", message: "Pick an apartment for a customer issue." };
  }
  if (!note) {
    return { ok: false, success: false, error: "missing_note", message: "Write the issue first." };
  }
  const num = await nextCounter("issnum_ApplicationIssues");
  const now = isoNow();
  let row: Record<string, unknown> = {
    id: `appiss-${crypto.randomUUID()}`,
    num,
    kind,
    project,
    property_id: propertyId,
    note,
    problem,
    solution,
    phone,
    photo,
    status: "open",
    created_by: auth.username,
    created_at: now,
    fixed_by: "",
    fixed_at: "",
    seen_by: "[]",
  };
  let current: Record<string, unknown> = { ...row };
  let lastErr: { message?: string } | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const res = await sb().from("application_issues").insert(current);
    if (!res.error) {
      lastErr = null;
      row = current;
      break;
    }
    lastErr = res.error;
    const msg = String(res.error.message || "");
    if (/seen_by/i.test(msg) && "seen_by" in current) {
      delete current.seen_by;
      continue;
    }
    if (/phone/i.test(msg) && "phone" in current) {
      delete current.phone;
      continue;
    }
    if (/problem|solution/i.test(msg) && ("problem" in current || "solution" in current)) {
      current.note = packAppIssueNote_(
        String(row.note || ""),
        String(row.problem || ""),
        String(row.solution || ""),
      );
      delete current.problem;
      delete current.solution;
      continue;
    }
    throw res.error;
  }
  if (lastErr) throw lastErr;
  return { ok: true, success: true, issue: appIssueToApi_(row) };
}

export async function handleMarkApplicationIssueFixed(body: Record<string, unknown>, auth: AuthOk) {
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: row } = await sb().from("application_issues").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, success: false, error: "not_found" };
  const now = isoNow();
  const patch = {
    status: "fixed",
    fixed_by: auth.username,
    fixed_at: now,
  };
  const { error } = await sb().from("application_issues").update(patch).eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, issue: appIssueToApi_({ ...row, ...patch }) };
}

export async function handleMarkApplicationIssueSeen(body: Record<string, unknown>, auth: AuthOk) {
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const username = String(auth.username || body.username || "").trim();
  if (!username) return { ok: false, success: false, error: "missing_user" };
  const { data: row } = await sb().from("application_issues").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, success: false, error: "not_found" };
  const seen = parseAppIssueSeen_(row.seen_by);
  const key = username.toLowerCase();
  if (!seen.some((s) => s.username.toLowerCase() === key)) {
    seen.push({ username, at: isoNow() });
    const payload = JSON.stringify(seen);
    const { error } = await sb().from("application_issues").update({ seen_by: payload }).eq("id", id);
    if (error && /seen_by/i.test(String(error.message || ""))) {
      return { ok: true, success: true, issue: appIssueToApi_(row), seenBy: seen.slice(0, -1) };
    }
    if (error) throw error;
    return { ok: true, success: true, issue: appIssueToApi_({ ...row, seen_by: payload }) };
  }
  return { ok: true, success: true, issue: appIssueToApi_({ ...row, seen_by: JSON.stringify(seen) }) };
}

export async function handleDeleteApplicationIssue(body: Record<string, unknown>, auth: AuthOk) {
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: row } = await sb().from("application_issues").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, success: false, error: "not_found" };
  await trashRows("ApplicationIssues", [row], "delete", auth.username);
  const { error } = await sb().from("application_issues").delete().eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id };
}

export async function handleClearApplicationIssues(body: Record<string, unknown>, auth: AuthOk) {
  if (!resetPasswordOk(body)) {
    return { ok: false, success: false, error: "bad_password", message: "Wrong password." };
  }
  const rows = await selectAllRows<Record<string, unknown>>("application_issues");
  const count = rows.length;
  if (count) {
    await trashRows("ApplicationIssues", rows, "reset", String(auth.username || body.username || ""));
    const { error } = await sb().from("application_issues").delete().gte("id", "");
    if (error) throw error;
  }
  return { ok: true, success: true, cleared: count };
}

function parseTrashRowJson_(raw: unknown): unknown {
  let v: unknown = raw;
  if (typeof v === "string") {
    const t = v.trim();
    if (!t) return raw;
    try { v = JSON.parse(t); } catch { return raw; }
  }
  return v;
}

function unknownColumnName_(message: string): string {
  const m = String(message || "").match(/Could not find the '([^']+)' column/i)
    || String(message || "").match(/column ['\"]([^'\"]+)['\"] of relation/i)
    || String(message || "").match(/\b([a-z_][a-z0-9_]*) does not exist/i);
  return m ? m[1] : "";
}

async function upsertIgnoringUnknownColumns_(table: string, payload: Record<string, unknown>) {
  let current = { ...payload };
  let lastErr: { message?: string } | null = null;
  for (let attempt = 0; attempt < 12; attempt++) {
    const { error } = await sb().from(table).upsert(current);
    if (!error) return;
    lastErr = error;
    const col = unknownColumnName_(String(error.message || ""));
    if (col && col in current) {
      delete current[col];
      continue;
    }
    const msg = String(error.message || "");
    if (/seen_by/i.test(msg) && "seen_by" in current) { delete current.seen_by; continue; }
    if (/phone/i.test(msg) && "phone" in current) { delete current.phone; continue; }
    if (/problem|solution/i.test(msg) && ("problem" in current || "solution" in current)) {
      delete current.problem;
      delete current.solution;
      continue;
    }
    throw error;
  }
  if (lastErr) throw lastErr;
}

function applicationIssueFromTrash_(raw: unknown): Record<string, unknown> | null {
  const parsed = parseTrashRowJson_(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  const r = parsed as Record<string, unknown>;
  const id = String(r.id || "").trim();
  if (!id) return null;
  const seenRaw = r.seen_by ?? r.seenBy;
  return {
    id,
    num: Number(r.num || 0) || 0,
    kind: String(r.kind || "customer") || "customer",
    project: String(r.project || ""),
    property_id: String(r.property_id || r.propertyId || ""),
    note: String(r.note || ""),
    photo: String(r.photo || ""),
    status: String(r.status || "open") || "open",
    created_by: String(r.created_by || r.createdBy || ""),
    created_at: String(r.created_at || r.createdAt || ""),
    fixed_by: String(r.fixed_by || r.fixedBy || ""),
    fixed_at: String(r.fixed_at || r.fixedAt || ""),
    phone: String(r.phone || "").replace(/\D/g, ""),
    problem: String(r.problem || ""),
    solution: String(r.solution || ""),
    seen_by: typeof seenRaw === "string" ? seenRaw : JSON.stringify(parseAppIssueSeen_(seenRaw)),
  };
}

export async function handleGetTrash(body: Record<string, unknown>) {
  const filter = body.sheets as string[] | null;
  const chargingOnly = body._chargingBinOnly === true;
  const data = await selectAllRows("trash");
  const out = [];
  for (const row of data) {
    const src = String(row.source_sheet);
    if (chargingOnly && src !== "ChargingRequests") continue;
    if (filter && filter.indexOf(src) === -1) continue;
    let preview = "";
    let meta: Record<string, unknown> = {};
    try {
      const arr = parseTrashRowJson_(row.row_json);
      if (Array.isArray(arr) && (src === "CivilIssues" || src === "ElectricIssues" || src === "FireIssues")) {
        meta = {
          num: Number(arr[15] || 0) || 0,
          issueType: String(arr[5] || ""),
          building: String(arr[2] || ""),
          floor: String(arr[3] || ""),
          spot: String(arr[4] || ""),
          project: String(arr[1] || ""),
          photo: String(arr[8] || ""),
          fixedPhoto: String(arr[9] || ""),
          status: String(arr[10] || ""),
        };
        const parts = [];
        if (meta.num) parts.push("#" + meta.num);
        if (meta.issueType) parts.push(String(meta.issueType));
        if (meta.building || meta.floor) parts.push(`${meta.building || ""}-${meta.floor || ""}`);
        preview = parts.join("  ·  ");
      } else if (arr && typeof arr === "object") {
        if (src === "WarehouseGoodsIssues") {
          const r = arr as Record<string, unknown>;
          const payload = (r.payload && typeof r.payload === "object") ? r.payload as Record<string, unknown> : {};
          const requestNo = String(r.request_no || payload.requestNo || "").trim();
          const requester = String(r.requester || payload.requester || "").trim();
          const company = String(r.company || payload.company || "").trim();
          const num = Number(r.num || 0) || 0;
          const parts = [];
          if (num) parts.push("#" + num);
          if (requestNo) parts.push(requestNo);
          if (requester) parts.push(requester);
          if (company) parts.push(company);
          preview = parts.join(" · ") || "Goods Issue Note";
          meta = {
            num,
            requestNo,
            requester,
            company,
            issueType: String(r.issue_type || payload.issueType || ""),
            done: payload.done === true || payload.status === "done",
          };
        } else if (src === "ApplicationIssues") {
          const r = arr as Record<string, unknown>;
          const title = String(r.note || "").trim();
          const apt = String(r.property_id || r.propertyId || "").trim();
          const kind = String(r.kind || "customer");
          const parts = [];
          if (apt) parts.push(apt);
          if (title) parts.push(title);
          preview = parts.join(" · ") || "Application issue";
          meta = {
            propertyId: apt,
            issueType: title,
            project: String(r.project || ""),
            photo: parseAppIssuePhotos_(r.photo)[0] || "",
            status: String(r.status || ""),
            kind,
            problem: String(r.problem || ""),
            solution: String(r.solution || ""),
            phone: String(r.phone || ""),
          };
        } else if (src === "ChargingRequests") {
          const r = arr as Record<string, unknown>;
          const ru = String(r.ru || "").trim();
          const unit = String(r.unit_id || r.unitId || "").trim();
          const status = String(r.status || "").trim();
          const amount = String(r.amount || "").trim();
          const parts = [];
          if (ru) parts.push(ru);
          if (unit) parts.push(unit);
          if (status) parts.push(status);
          if (amount) parts.push(amount);
          preview = parts.join(" · ") || "Charge request";
          meta = {
            ru,
            unitId: unit,
            status,
            amount,
            invoiceUrl: String(r.invoice_url || r.invoiceUrl || ""),
          };
        } else if (src === "HrLeaveRequests") {
          const r = arr as Record<string, unknown>;
          const name = String(r.emp_name || "").trim();
          const code = String(r.emp_code || "").trim();
          const type = String(r.leave_type || "").trim();
          const status = String(r.status || "").trim();
          const num = Number(r.num || 0) || 0;
          const parts = [];
          if (num) parts.push("#" + num);
          if (name) parts.push(name);
          if (code) parts.push(code);
          if (type) parts.push(type);
          preview = parts.join(" · ") || "Leave request";
          meta = { num, empName: name, empCode: code, leaveType: type, status };
        } else {
          preview = JSON.stringify(arr).slice(0, 120);
        }
      }
    } catch { /* ignore */ }
    const item: Record<string, unknown> = {
      trashId: row.trash_id,
      sourceSheet: src,
      preview,
      deletedBy: row.deleted_by,
      deletedAt: row.deleted_at,
      reason: row.reason,
      batchId: row.batch_id,
    };
    Object.assign(item, meta);
    out.push(item);
  }
  out.reverse();
  return out;
}

export async function handleRestoreTrash(body: Record<string, unknown>) {
  const ids = (body.trashIds as string[]) || (body.trashId ? [String(body.trashId)] : null);
  const batchId = body.batchId ? String(body.batchId) : null;
  const sheets = body.sheets as string[] | null;
  const chargingOnly = body._chargingBinOnly === true;
  const data = await selectAllRows("trash");
  let restored = 0;
  const toDelete: string[] = [];
  for (const row of data) {
    const src = String(row.source_sheet);
    if (chargingOnly && src !== "ChargingRequests") continue;
    let match = false;
    if (ids) match = ids.indexOf(String(row.trash_id)) !== -1;
    else if (batchId) match = String(row.batch_id) === batchId;
    else if (sheets) match = sheets.indexOf(src) !== -1;
    if (!match) continue;
    const table = SHEET_TO_TABLE[src];
    if (!table || table === "trash") continue;
    const arr = parseTrashRowJson_(row.row_json);
    try {
      if (src === "ApplicationIssues") {
        const payload = applicationIssueFromTrash_(arr);
        if (!payload) throw new Error("bad_application_issue");
        await upsertIgnoringUnknownColumns_(table, payload);
      } else if (Array.isArray(arr) && (src === "CivilIssues" || src === "ElectricIssues" || src === "FireIssues")) {
        // restore from sheet column array into object
        const obj: Record<string, unknown> = {
          id: String(arr[0] || ""),
          project: String(arr[1] || ""),
          building: String(arr[2] || ""),
          floor: String(arr[3] || ""),
          spot: String(arr[4] || ""),
          issue_type: String(arr[5] || ""),
          note: String(arr[6] || ""),
          date: String(arr[7] || ""),
          photo: String(arr[8] || ""),
          fixed_photo: String(arr[9] || ""),
          status: String(arr[10] || "open"),
          created_by: String(arr[11] || ""),
          created_at: String(arr[12] || ""),
          fixed_by: String(arr[13] || ""),
          fixed_at: String(arr[14] || ""),
          num: Number(arr[15] || 0) || null,
        };
        if (src === "CivilIssues" || src === "ElectricIssues") {
          Object.assign(obj, {
            assigned_group: String(arr[16] || ""),
            workers_required: Number(arr[17] || 1) || 1,
            worker_completions: typeof arr[18] === "string" ? JSON.parse(arr[18] || "[]") : (arr[18] || []),
            assigned_workers: typeof arr[19] === "string" ? JSON.parse(arr[19] || "[]") : (arr[19] || []),
            disposition: String(arr[20] || ""),
            fix_delay: String(arr[21] || ""),
            assign_voice_note: arr[22] || null,
            monthly_transfer_status: String(arr[23] || ""),
            transferred_job_id: String(arr[24] || ""),
            edited_job_note: String(arr[25] || ""),
            transferred_at: String(arr[26] || ""),
            transferred_by: String(arr[27] || ""),
          });
        }
        await upsertIgnoringUnknownColumns_(table, obj);
      } else if (arr && typeof arr === "object" && !Array.isArray(arr)) {
        await upsertIgnoringUnknownColumns_(table, arr as Record<string, unknown>);
      } else {
        throw new Error("bad_trash_row");
      }
      restored++;
      toDelete.push(String(row.trash_id || ""));
    } catch { /* skip bad rows */ }
  }
  if (toDelete.length) await sb().from("trash").delete().in("trash_id", toDelete.filter(Boolean));
  if (!restored) {
    return { ok: false, success: false, restored: 0, error: "restore_failed", message: "Could not restore. The issue data did not match the table." };
  }
  return { ok: true, success: true, restored };
}

export async function handlePurgeTrash(body: Record<string, unknown>) {
  const ids = (body.trashIds as string[]) || (body.trashId ? [String(body.trashId)] : null);
  const batchId = body.batchId ? String(body.batchId) : null;
  const sheets = body.sheets as string[] | null;
  const chargingOnly = body._chargingBinOnly === true;
  const data = await selectAllRows("trash");
  const toDelete: string[] = [];
  const liveIdsByTable: Record<string, string[]> = {};
  for (const row of data) {
    const src = String(row.source_sheet);
    if (chargingOnly && src !== "ChargingRequests") continue;
    let match = false;
    if (ids) match = ids.indexOf(String(row.trash_id)) !== -1;
    else if (batchId) match = String(row.batch_id) === batchId;
    else if (sheets) match = sheets.indexOf(src) !== -1;
    if (!match) continue;
    toDelete.push(row.trash_id);
    // If a "deleted" row somehow still exists in the live table, remove it too.
    const table = SHEET_TO_TABLE[src];
    if (!table || table === "trash") continue;
    const rj = row.row_json;
    let liveId = "";
    if (Array.isArray(rj) && rj[0]) liveId = String(rj[0]);
    else if (rj && typeof rj === "object" && !Array.isArray(rj)) {
      liveId = String((rj as Record<string, unknown>).id || "");
    }
    if (liveId) {
      if (!liveIdsByTable[table]) liveIdsByTable[table] = [];
      liveIdsByTable[table].push(liveId);
    }
  }
  for (const table of Object.keys(liveIdsByTable)) {
    const liveIds = [...new Set(liveIdsByTable[table])];
    for (let i = 0; i < liveIds.length; i += 100) {
      const chunk = liveIds.slice(i, i + 100);
      await sb().from(table).delete().in("id", chunk);
    }
  }
  if (toDelete.length) await sb().from("trash").delete().in("trash_id", toDelete);
  return { ok: true, success: true, purged: toDelete.length };
}

export async function handleReportWorkerLocation(body: Record<string, unknown>, auth: AuthOk) {
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { ok: false, error: "bad_coords" };
  }
  let trade = normalizeTrade(auth.trade);
  if (isCleaningSupervisorRole(auth.role)) trade = "cleaning";
  const updatedAt = isoNow();
  await sb().from("worker_locations").upsert({
    username: normalizeWorkerId(auth.username),
    trade,
    lat,
    lng,
    accuracy: body.accuracy != null ? Number(body.accuracy) : null,
    updated_at: updatedAt,
  });
  return { ok: true, success: true, updatedAt };
}

export async function handleGetWorkerLocations(body: Record<string, unknown>, auth: AuthOk) {
  if (String(auth.role).toLowerCase() === "worker") {
    return { ok: false, success: false, error: "not_allowed" };
  }
  const { data, error } = await sb().from("worker_locations").select("*");
  if (error) throw error;
  let workers = (data || []).map((r) => ({
    username: r.username,
    trade: r.trade,
    lat: r.lat,
    lng: r.lng,
    accuracy: r.accuracy,
    updatedAt: r.updated_at,
  }));
  const filter = body.tradeFilter as string[] | undefined;
  if (filter?.length) {
    const set = new Set(filter.map((t) => normalizeTrade(t)));
    workers = workers.filter((w) => set.has(normalizeTrade(w.trade)));
  }
  workers.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { ok: true, success: true, workers };
}

export async function handleSaveWorkerPushToken(body: Record<string, unknown>) {
  const username = normalizeWorkerId(body.username);
  const fcm = String(body.fcmToken || body.pushToken || "").trim();
  if (!username || !fcm) return { ok: false, error: "missing" };
  await sb().from("worker_push_tokens").upsert({
    username,
    fcm_token: fcm,
    platform: String(body.platform || "web-fcm"),
    updated_at: isoNow(),
  });
  return { ok: true, success: true };
}

export async function handleGetUiSettings() {
  const { data } = await sb().from("ui_settings").select("*").eq("key", "uiSettings_cleaning").maybeSingle();
  return { ok: true, success: true, settings: data?.settings || null };
}

export async function handleSaveUiSettings(body: Record<string, unknown>) {
  await sb().from("ui_settings").upsert({
    key: "uiSettings_cleaning",
    settings: body.settings || {},
    updated_at: isoNow(),
  });
  return { ok: true, success: true };
}

async function issueStats(table: string) {
  const openRes = await sb().from(table).select("*", { count: "exact", head: true }).neq("status", "fixed");
  const { data: recent } = await sb()
    .from(table)
    .select("created_at,fixed_at")
    .order("created_at", { ascending: false })
    .limit(1);
  const row = recent && recent[0];
  const last = row ? String(row.fixed_at || row.created_at || "") : "";
  return { open: openRes.count || 0, total: 0, lastActivity: last };
}

export async function handleGetSummary(body: Record<string, unknown>) {
  const { verifyTokenSession } = await import("./auth.ts");
  const sess = await verifyTokenSession(String(body.token || ""));
  if (!sess.ok) return sess;
  const summary: Record<string, unknown> = {};
  const allow = (section: string) => summaryAllowedForToken(sess.dept, section, sess.role);
  // Each section only reads; run them at the same time instead of one after another.
  const tasks: Promise<void>[] = [];

  if (allow("cleaning")) tasks.push((async () => {
    const allowed = projectsForUser(await getUser(sess.username));
    let n = 0;
    let last = "";
    if (!allowed.length) {
      const countRes = await sb().from("cleaning_reports").select("*", { count: "exact", head: true });
      n = countRes.count || 0;
      const { data } = await sb().from("cleaning_reports").select("created_at").order("created_at", { ascending: false }).limit(1);
      if (data && data[0] && data[0].created_at) last = String(data[0].created_at);
    } else {
      const { data } = await sb().from("cleaning_reports").select("created_at,project").order("created_at", { ascending: false });
      for (const r of data || []) {
        const proj = String(r.project || "").toLowerCase();
        if (allowed.indexOf(proj) === -1) continue;
        n++;
        if (!last && r.created_at) last = String(r.created_at);
      }
    }
    summary.cleaning = { open: n, level: n ? "ok" : "muted", label: n + " reports", lastActivity: last };
  })());
  if (allow("civil issue")) tasks.push((async () => {
    const s = await issueStats("civil_issues");
    summary.civilIssue = { open: s.open, level: s.open ? "warn" : "muted", label: s.open + " open", lastActivity: s.lastActivity };
  })());
  if (allow("electric issue")) tasks.push((async () => {
    const s = await issueStats("electric_issues");
    summary.electricIssue = { open: s.open, level: s.open ? "warn" : "muted", label: s.open + " open", lastActivity: s.lastActivity };
  })());
  if (allow("fire")) tasks.push((async () => {
    const s = await issueStats("fire_issues");
    summary.fire = { open: s.open, level: s.open ? "warn" : "muted", label: s.open + " open", lastActivity: s.lastActivity };
  })());
  if (allow("hse")) tasks.push((async () => {
    const s = await hseHubStats();
    summary.hse = { open: s.open, level: s.open ? "warn" : "muted", label: s.open + " open", lastActivity: s.lastActivity };
  })());
  if (allow("asaas")) tasks.push((async () => {
    const { count } = await sb().from("asaas_items").select("*", { count: "exact", head: true }).neq("status", "returned");
    const { data } = await sb().from("asaas_items").select("created_at").order("created_at", { ascending: false }).limit(1);
    const last = data && data[0] && data[0].created_at ? String(data[0].created_at) : "";
    const inWarehouse = count || 0;
    summary.asaas = { open: inWarehouse, level: inWarehouse ? "warn" : "muted", label: inWarehouse + " in warehouse", lastActivity: last };
  })());
  if (allow("application")) tasks.push((async () => {
    const { count } = await sb().from("application_checks").select("*", { count: "exact", head: true });
    const { count: openIssues } = await sb().from("application_issues").select("*", { count: "exact", head: true }).eq("status", "open");
    const open = openIssues || 0;
    summary.application = {
      open: open || (count || 0),
      level: open ? "warn" : "muted",
      label: open ? open + " open issues" : (count || 0) + " properties",
      lastActivity: "",
    };
  })());
  if (allow("ups")) tasks.push((async () => {
    const rows = await selectAllRows<{ ups_status?: string; battery_status?: string; updated_at?: string }>("ups_checks", {
      columns: "ups_status,battery_status,updated_at",
    });
    const faulty = rows.filter((r) => {
      const u = String(r.ups_status || "").toLowerCase();
      const b = String(r.battery_status || "").toLowerCase();
      return u === "faulty" || b === "faulty";
    }).length;
    const last = rows.reduce((acc, r) => {
      const t = String(r.updated_at || "");
      return t > acc ? t : acc;
    }, "");
    summary.ups = {
      open: faulty,
      level: faulty ? "warn" : "muted",
      label: faulty ? faulty + " faulty" : rows.length + " UPS units",
      lastActivity: last,
    };
  })());
  if (allow("hr")) tasks.push((async () => {
    const { pickCompany, runWithCompany } = await import("./company.ts");
    const { hrHubToConfirm } = await import("./handlers_hr.ts");
    const company = pickCompany(body.company, sess.companies);
    // Managers, director and employee signers: only their own papers still to confirm.
    const own = await runWithCompany(company, () => hrHubToConfirm(sess));
    if (own) {
      summary.hr = {
        open: own.open,
        level: own.open ? "warn" : "muted",
        label: own.open ? own.open + " to confirm" : "Nothing to confirm",
        lastActivity: own.lastActivity,
      };
      return;
    }
    const rows = await selectAllRows<{ status?: string; updated_at?: string; created_at?: string }>("hr_leave_requests", {
      columns: "status,updated_at,created_at",
      filter: (q) => q.eq("company", company),
    });
    const pending = rows.filter((r) => {
      const st = String(r.status || "").toLowerCase();
      return st !== "processed" && st !== "rejected";
    }).length;
    const last = rows.reduce((acc, r) => {
      const t = String(r.updated_at || r.created_at || "");
      return t > acc ? t : acc;
    }, "");
    summary.hr = {
      open: pending,
      level: pending ? "warn" : "muted",
      label: pending ? pending + " pending" : rows.length + " leave requests",
      lastActivity: last,
    };
  })());
  if (allow("charging")) tasks.push((async () => {
    try {
      const rows = await selectAllRows<{
        status?: string;
        retry_requested?: boolean;
        updated_at?: string;
        created_at?: string;
      }>("charging_requests", {
        columns: "status,retry_requested,updated_at,created_at",
      });
      const waiting = rows.filter((r) => String(r.status || "") !== "charged").length;
      const last = rows.reduce((acc, r) => {
        const t = String(r.updated_at || r.created_at || "");
        return t > acc ? t : acc;
      }, "");
      summary.charging = {
        open: waiting,
        level: waiting ? "warn" : "muted",
        label: waiting
          ? waiting + " waiting"
          : rows.length
          ? rows.length + " charged"
          : "No charges yet",
        lastActivity: last,
      };
    } catch {
      summary.charging = { open: 0, level: "muted", label: "Charging desk", lastActivity: "" };
    }
  })());
  await Promise.all(tasks);
  // Same key order as before (sections finish in any order).
  const ordered: Record<string, unknown> = {};
  for (const k of ["cleaning", "civilIssue", "electricIssue", "fire", "hse", "asaas", "application", "ups", "hr", "charging"]) {
    if (k in summary) ordered[k] = summary[k];
  }
  for (const k of Object.keys(summary)) if (!(k in ordered)) ordered[k] = summary[k];
  return { ok: true, summary: ordered, generatedAt: isoNow() };
}

// stubs for push (v1)
export async function handleSendCleaningReminder(body: Record<string, unknown>) {
  const targets = (body.usernames as string[]) || (body.username ? [String(body.username)] : []);
  return { ok: true, success: true, sent: 0, targets: targets.length };
}
export async function handleNotifyCleaningWeekUnlock() {
  return { ok: true, success: true, sent: 0 };
}
export async function handleTestWorkerPush() {
  return { ok: true, success: true, sent: 0 };
}
export async function handleDebugWorkerPush() {
  return { ok: true, success: true, debug: { fcmConfigured: false } };
}
