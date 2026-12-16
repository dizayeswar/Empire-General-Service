import { AuthOk, verifyPassword } from "./auth.ts";
import { isoNow, nextCounter, sb, selectAllRows, trashRows } from "./db.ts";
import { resetPasswordOk } from "./config.ts";
import {
  isWarehouseSigner,
  parseWarehouseSigSections,
  canWriteWarehouseDesk,
  canWriteWarehouseInvoices,
  isAdminAccount,
  isWarehouseTeamOnly,
  moduleLevel,
  type WarehouseSigSlot,
} from "./helpers.ts";

type GinPayload = Record<string, unknown>;

function authSigSections(auth: AuthOk): WarehouseSigSlot[] {
  return parseWarehouseSigSections(auth.warehouseSigSections?.join(",") || "", auth.role);
}

function isWarehouseSignerAuth(auth: AuthOk): boolean {
  return isWarehouseSigner(
    auth.role,
    auth.warehouseSigSections?.join(",") || "",
    auth.dept,
    auth.moduleAccess,
  );
}

function denyViewOnly_(message?: string) {
  return {
    ok: false,
    success: false,
    error: "forbidden",
    message: message || "View only — this account cannot change warehouse data.",
  };
}

function canWriteDeskAuth(auth: AuthOk): boolean {
  return canWriteWarehouseDesk(
    auth.role,
    auth.dept,
    auth.moduleAccess,
    auth.warehouseSigSections?.join(","),
  );
}

function canWriteInvoicesAuth(auth: AuthOk): boolean {
  return canWriteWarehouseInvoices(
    auth.role,
    auth.dept,
    auth.moduleAccess,
    auth.warehouseSigSections?.join(","),
  );
}

function payloadIsSap_(p: GinPayload) {
  return String(p.kind || "").trim().toLowerCase() === "sap";
}

function sapIdForSource_(id: string) {
  const s = String(id || "").trim();
  if (!s) return "";
  return s.indexOf("whsap-") === 0 ? s : "whsap-" + s;
}

function ginIsDoneOrClosed_(p: GinPayload) {
  return p.done === true || p.status === "done" || p.closed === true || p.status === "closed";
}

function stripWorkflowFlags_(p: GinPayload) {
  const next = { ...p };
  delete next.done;
  delete next.doneAt;
  delete next.doneBy;
  delete next.closed;
  delete next.closedAt;
  delete next.closedBy;
  delete next.assignedTo;
  delete next.assignedAt;
  if (next.status === "done" || next.status === "closed") delete next.status;
  return next;
}

function sapPayloadFromRow_(row: Record<string, unknown>, auth: AuthOk, now: string): GinPayload {
  const src = (row.payload && typeof row.payload === "object")
    ? JSON.parse(JSON.stringify(row.payload)) as GinPayload
    : {};
  const next = stripWorkflowFlags_(src);
  next.kind = "sap";
  next.sapSourceId = String(row.id || "");
  next.sapCreatedAt = String(src.sapCreatedAt || now);
  next.sapCreatedBy = String(src.sapCreatedBy || auth.username || "");
  return next;
}

function denySapCopy_(message?: string) {
  return {
    ok: false,
    success: false,
    error: "sap_copy",
    message: message || "SAP copies are separate. Open SAP to edit them — Assignment and other forms stay unchanged.",
  };
}

async function insertSapCopy_(row: Record<string, unknown>, auth: AuthOk) {
  const id = String(row.id || "").trim();
  if (!id) return null;
  const payload = (row.payload && typeof row.payload === "object") ? row.payload as GinPayload : {};
  if (payloadIsSap_(payload)) return null;
  const sapId = sapIdForSource_(id);
  const now = isoNow();
  const insert = {
    id: sapId,
    num: Number(row.num || 0) || 0,
    request_no: String(row.request_no || ""),
    request_date: String(row.request_date || ""),
    requester: String(row.requester || ""),
    company: String(row.company || ""),
    issue_type: String(row.issue_type || ""),
    property_code: String(row.property_code || ""),
    store_keeper: String(row.store_keeper || ""),
    payload: sapPayloadFromRow_(row, auth, now),
    created_by: String(auth.username || ""),
    created_at: now,
    updated_at: now,
  };
  const { error } = await sb().from("warehouse_goods_issues").insert(insert);
  if (error) {
    const code = String((error as { code?: string }).code || "");
    const msg = String(error.message || "");
    if (code === "23505" || /duplicate/i.test(msg)) return null;
    throw error;
  }
  return insert;
}

async function ensureSapCopies_(rows: Record<string, unknown>[], auth: AuthOk) {
  const sapIds = new Set<string>();
  const sapSources = new Set<string>();
  for (const r of rows) {
    const p = (r.payload && typeof r.payload === "object") ? r.payload as GinPayload : {};
    if (!payloadIsSap_(p)) continue;
    sapIds.add(String(r.id || ""));
    const src = String(p.sapSourceId || "");
    if (src) sapSources.add(src);
  }
  const created: Record<string, unknown>[] = [];
  for (const r of rows) {
    const p = (r.payload && typeof r.payload === "object") ? r.payload as GinPayload : {};
    if (payloadIsSap_(p) || !ginIsDoneOrClosed_(p)) continue;
    const id = String(r.id || "");
    if (!id) continue;
    if (sapSources.has(id) || sapIds.has(sapIdForSource_(id))) continue;
    const inserted = await insertSapCopy_(r, auth);
    if (inserted) {
      created.push(inserted);
      sapIds.add(String(inserted.id || ""));
      sapSources.add(id);
    }
  }
  return created;
}

function rowToApi(r: Record<string, unknown>) {
  const payload = (r.payload && typeof r.payload === "object") ? r.payload as GinPayload : {};
  const isSap = payloadIsSap_(payload);
  const done = !isSap && (payload.done === true || payload.status === "done");
  const closed = !isSap && (payload.closed === true || payload.status === "closed");
  return {
    id: String(r.id || ""),
    num: Number(r.num || 0) || 0,
    requestNo: String(r.request_no || ""),
    requestDate: String(r.request_date || ""),
    requester: String(r.requester || ""),
    company: String(r.company || ""),
    issueType: String(r.issue_type || ""),
    propertyCode: String(r.property_code || ""),
    storeKeeper: String(r.store_keeper || ""),
    createdBy: String(r.created_by || ""),
    createdAt: String(r.created_at || ""),
    updatedAt: String(r.updated_at || ""),
    kind: isSap ? "sap" : "",
    sapSourceId: String(payload.sapSourceId || ""),
    sapDone: isSap && payload.sapDone === true,
    sapDoneAt: isSap ? String(payload.sapDoneAt || "") : "",
    sapDoneBy: isSap ? String(payload.sapDoneBy || "") : "",
    done,
    doneAt: String(payload.doneAt || ""),
    doneBy: String(payload.doneBy || ""),
    closed,
    closedAt: String(payload.closedAt || ""),
    closedBy: String(payload.closedBy || ""),
    assignedTo: String(payload.assignedTo || ""),
    assignedAt: String(payload.assignedAt || ""),
    payload,
  };
}

// ---------- Requester → manager (Done notes go to the requester's manager) ----------
// Managers and their ID codes live in ui_settings (not in this public repo):
// { managers: [{ id, name, company: "E2"|"E3", code }], names: { "<normalized spelling>": managerId } }
const REQ_MAP_KEY = "warehouse_requester_map_v1";

type WhManager = { id: string; name: string; company: string; code: string };
type WhReqMap = { managers: WhManager[]; names: Record<string, string>; updatedAt: string; updatedBy: string };

export function whNormRequester(s: unknown): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

async function loadReqMap_(): Promise<WhReqMap> {
  const { data } = await sb().from("ui_settings").select("settings,updated_at").eq("key", REQ_MAP_KEY).maybeSingle();
  const raw = (data?.settings && typeof data.settings === "object") ? data.settings as Record<string, unknown> : {};
  const managers: WhManager[] = (Array.isArray(raw.managers) ? raw.managers : []).map((m) => {
    const r = (m && typeof m === "object") ? m as Record<string, unknown> : {};
    return {
      id: String(r.id || "").trim(),
      name: String(r.name || "").trim(),
      company: String(r.company || "E2").trim().toUpperCase() === "E3" ? "E3" : "E2",
      code: String(r.code || "").trim(),
    };
  }).filter((m) => !!m.id);
  const ids = new Set(managers.map((m) => m.id));
  const names: Record<string, string> = {};
  const rawNames = (raw.names && typeof raw.names === "object") ? raw.names as Record<string, unknown> : {};
  for (const k of Object.keys(rawNames)) {
    const n = whNormRequester(k);
    const v = String(rawNames[k] || "").trim();
    if (n && ids.has(v)) names[n] = v;
  }
  return {
    managers,
    names,
    updatedAt: String(data?.updated_at || ""),
    updatedBy: String(raw.updatedBy || ""),
  };
}

function managerForRequester_(map: WhReqMap, requester: unknown): string {
  const n = whNormRequester(requester);
  return n ? (map.names[n] || "") : "";
}

/** Manager ids whose ID code matches this account's E2 / E3 employee code. */
async function myManagerIds_(map: WhReqMap, auth: AuthOk): Promise<string[]> {
  const me = String(auth.username || "").trim();
  if (!me || !map.managers.length) return [];
  const { data } = await sb().from("users").select("emp_code_e2,emp_code_e3").eq("username", me).maybeSingle();
  const e2 = String((data as Record<string, unknown> | null)?.emp_code_e2 || "").trim();
  const e3 = String((data as Record<string, unknown> | null)?.emp_code_e3 || "").trim();
  return map.managers.filter((m) =>
    !!m.code && ((m.company === "E3" && e3 && m.code === e3) || (m.company !== "E3" && e2 && m.code === e2))
  ).map((m) => m.id);
}

function isTeamOnlyAuth(auth: AuthOk): boolean {
  return isWarehouseTeamOnly(auth.role, auth.moduleAccess, auth.warehouseSigSections?.join(",") || "", auth.dept);
}

/** Actions a "My team" manager account may call (everything else in warehouse is refused). */
export const WAREHOUSE_TEAM_ACTIONS: Record<string, number> = {
  getWarehouseGins: 1,
  getWarehouseLayout: 1,
  getWarehouseTeam: 1,
  getWarehouseInvoices: 1,
};
export function warehouseTeamOnlyBlocked(action: string, auth: AuthOk): boolean {
  return isTeamOnlyAuth(auth) && !WAREHOUSE_TEAM_ACTIONS[action];
}

function canEditReqMap_(auth: AuthOk): boolean {
  return isAdminAccount(auth.role, auth.moduleAccess) || (canWriteDeskAuth(auth) && !isWarehouseSignerAuth(auth));
}

export async function handleGetWarehouseTeam(_body: Record<string, unknown>, auth: AuthOk) {
  const map = await loadReqMap_();
  const mine = await myManagerIds_(map, auth);
  const teamOnly = isTeamOnlyAuth(auth);
  const canEdit = canEditReqMap_(auth);
  return {
    ok: true,
    success: true,
    teamOnly,
    canEdit,
    hasTeamAccess: moduleLevel(auth.moduleAccess, "warehouse_team") !== "none",
    myManagerIds: mine,
    // Team-only accounts get their own manager rows only; codes are never sent to them.
    managers: map.managers
      .filter((m) => !teamOnly || mine.includes(m.id))
      .map((m) => canEdit ? m : { id: m.id, name: m.name, company: m.company, code: "" }),
    names: teamOnly
      ? Object.fromEntries(Object.entries(map.names).filter(([, v]) => mine.includes(v)))
      : map.names,
    updatedAt: map.updatedAt,
    updatedBy: map.updatedBy,
  };
}

/** Save which spelling of a Requester goes to which manager. Managers list itself is kept as is. */
export async function handleSaveWarehouseRequesterNames(body: Record<string, unknown>, auth: AuthOk) {
  if (!canEditReqMap_(auth)) return denyViewOnly_("Only admins and warehouse desk staff can match Requester names.");
  const map = await loadReqMap_();
  if (!map.managers.length) {
    return { ok: false, success: false, error: "no_managers", message: "The managers list is empty. Run the managers SQL first." };
  }
  const ids = new Set(map.managers.map((m) => m.id));
  const changes = (body.names && typeof body.names === "object") ? body.names as Record<string, unknown> : {};
  const next: Record<string, string> = { ...map.names };
  for (const k of Object.keys(changes)) {
    const n = whNormRequester(k);
    if (!n) continue;
    const v = String(changes[k] || "").trim();
    if (!v) delete next[n];
    else if (ids.has(v)) next[n] = v;
  }
  const now = isoNow();
  const { error } = await sb().from("ui_settings").upsert({
    key: REQ_MAP_KEY,
    settings: { managers: map.managers, names: next, updatedBy: String(auth.username || "") },
    updated_at: now,
  });
  if (error) throw error;
  return { ok: true, success: true, names: next, updatedAt: now };
}

/** Fix the Requester name on one note (also on a Done note) and on its SAP copy. Old spelling is kept in payload.requesterOriginal. */
export async function handleSetWarehouseGinRequester(body: Record<string, unknown>, auth: AuthOk) {
  if (!canEditReqMap_(auth)) return denyViewOnly_("Only admins and warehouse desk staff can change the Requester.");
  const id = String(body.id || "").trim();
  const requester = String(body.requester || "").trim().slice(0, 120);
  if (!id) return { ok: false, success: false, error: "missing_id" };
  if (!requester) return { ok: false, success: false, error: "empty", message: "Choose a Requester name." };
  const now = isoNow();
  const ids = id.indexOf("whsap-") === 0 ? [id] : [id, sapIdForSource_(id)];
  let changed = 0;
  for (const rid of ids) {
    const { data: row } = await sb().from("warehouse_goods_issues").select("id,requester,payload").eq("id", rid).maybeSingle();
    if (!row) continue;
    const payload = (row.payload && typeof row.payload === "object") ? { ...(row.payload as GinPayload) } : {} as GinPayload;
    const old = String(row.requester || "");
    if (old !== requester && !payload.requesterOriginal) payload.requesterOriginal = old;
    payload.requester = requester;
    payload.requesterFixedBy = String(auth.username || "");
    payload.requesterFixedAt = now;
    const { error } = await sb().from("warehouse_goods_issues").update({ requester, payload }).eq("id", rid);
    if (error) throw error;
    changed++;
  }
  if (!changed) return { ok: false, success: false, error: "not_found", message: "Note not found." };
  return { ok: true, success: true, id, requester, changed };
}

export async function handleGetWarehouseGins(_body: Record<string, unknown>, auth: AuthOk) {
  if (isTeamOnlyAuth(auth)) {
    const map = await loadReqMap_();
    const mine = await myManagerIds_(map, auth);
    if (!mine.length) return { ok: true, success: true, items: [] };
    const rows = await selectAllRows<Record<string, unknown>>("warehouse_goods_issues");
    const items = rows.map(rowToApi)
      .filter((it) => it.kind !== "sap" && (it.done || it.closed))
      .map((it) => ({ ...it, managerId: managerForRequester_(map, it.requester) }))
      .filter((it) => mine.includes(it.managerId));
    items.sort((a, b) =>
      String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""))
    );
    return { ok: true, success: true, items };
  }
  let data = await selectAllRows<Record<string, unknown>>("warehouse_goods_issues");
  if (canWriteDeskAuth(auth) && !isWarehouseSignerAuth(auth)) {
    const extra = await ensureSapCopies_(data, auth);
    if (extra.length) data = data.concat(extra);
  }
  let out = data.map(rowToApi);
  if (isWarehouseSignerAuth(auth)) {
    const me = String(auth.username || "").trim().toLowerCase();
    out = out.filter((it) => {
      if (it.kind === "sap") return false;
      if (!it.done) return false;
      return String(it.assignedTo || "").trim().toLowerCase() === me;
    });
  }
  out.sort((a, b) =>
    String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""))
  );
  return { ok: true, success: true, items: out };
}

export async function handleSaveWarehouseGin(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return {
      ok: false,
      success: false,
      error: "forbidden",
      message: "Warehouse signer accounts can only upload their allowed signature on notes assigned to them.",
    };
  }
  if (!canWriteDeskAuth(auth)) return denyViewOnly_();
  const payload = (body.payload && typeof body.payload === "object")
    ? body.payload as GinPayload
    : {};
  const requestNo = String(body.requestNo || payload.requestNo || "").trim();
  const requestDate = String(body.requestDate || payload.requestDate || "").trim();
  const requester = String(body.requester || payload.requester || "").trim();
  const company = String(body.company || payload.company || "").trim();
  const issueType = String(body.issueType || payload.issueType || "").trim();
  const propertyCode = String(body.propertyCode || payload.property || "").trim();
  const storeKeeper = String(body.storeKeeper || payload.storeKeeper || "").trim();

  if (!requester && !requestNo) {
    return {
      ok: false,
      success: false,
      error: "empty",
      message: "Enter at least Requester or Request No. before saving.",
    };
  }

  const now = isoNow();
  let id = String(body.id || "").trim();
  if (id) {
    const { data: ex } = await sb().from("warehouse_goods_issues").select("id,num,payload").eq("id", id).maybeSingle();
    if (ex) {
      const existingPayload = (ex.payload && typeof ex.payload === "object")
        ? ex.payload as GinPayload
        : {};
      const isSap = payloadIsSap_(existingPayload) || id.indexOf("whsap-") === 0;
      if (!isSap && (existingPayload.done === true || existingPayload.status === "done" ||
          existingPayload.closed === true || existingPayload.status === "closed")) {
        return {
          ok: false,
          success: false,
          error: "done",
          message: "This Goods Issue Note is marked Done and cannot be edited.",
        };
      }
      const nextPayload = isSap ? stripWorkflowFlags_({ ...payload }) : { ...payload };
      if (isSap) {
        nextPayload.kind = "sap";
        nextPayload.sapSourceId = String(existingPayload.sapSourceId || "").trim() ||
          (id.indexOf("whsap-") === 0 ? id.slice(6) : "");
        if (existingPayload.sapCreatedAt) nextPayload.sapCreatedAt = existingPayload.sapCreatedAt;
        if (existingPayload.sapCreatedBy) nextPayload.sapCreatedBy = existingPayload.sapCreatedBy;
        if (existingPayload.sapDone === true || nextPayload.sapDone === true) {
          nextPayload.sapDone = true;
          if (existingPayload.sapDoneAt) nextPayload.sapDoneAt = existingPayload.sapDoneAt;
          if (existingPayload.sapDoneBy) nextPayload.sapDoneBy = existingPayload.sapDoneBy;
        } else {
          delete nextPayload.sapDone;
          delete nextPayload.sapDoneAt;
          delete nextPayload.sapDoneBy;
        }
      } else {
        delete nextPayload.done;
        delete nextPayload.doneAt;
        delete nextPayload.doneBy;
        delete nextPayload.status;
        delete nextPayload.kind;
        delete nextPayload.sapSourceId;
      }
      const { error } = await sb().from("warehouse_goods_issues").update({
        request_no: requestNo,
        request_date: requestDate,
        requester,
        company,
        issue_type: issueType,
        property_code: propertyCode,
        store_keeper: storeKeeper,
        payload: nextPayload,
        updated_at: now,
      }).eq("id", id);
      if (error) throw error;
      return { ok: true, success: true, id, num: Number(ex.num || 0) || 0, updated: true, sap: isSap };
    }
    if (id.indexOf("whsap-") === 0) {
      return { ok: false, success: false, error: "not_found", message: "SAP copy not found." };
    }
  }

  id = id || `whgin-${Date.now()}`;
  const num = await nextCounter("whgin_WarehouseGoodsIssues");
  const insertPayload = stripWorkflowFlags_({ ...payload });
  delete insertPayload.kind;
  delete insertPayload.sapSourceId;
  delete insertPayload.sapCreatedAt;
  delete insertPayload.sapCreatedBy;
  const { error } = await sb().from("warehouse_goods_issues").insert({
    id,
    num,
    request_no: requestNo,
    request_date: requestDate,
    requester,
    company,
    issue_type: issueType,
    property_code: propertyCode,
    store_keeper: storeKeeper,
    payload: insertPayload,
    created_by: String(auth.username || ""),
    created_at: now,
    updated_at: now,
  });
  if (error) throw error;
  return { ok: true, success: true, id, num };
}

export async function handleDeleteWarehouseGin(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Receiver accounts cannot delete notes." };
  }
  if (!canWriteDeskAuth(auth)) return denyViewOnly_();
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: row } = await sb().from("warehouse_goods_issues").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, success: false, error: "not_found" };
  await trashRows("WarehouseGoodsIssues", [row], "delete", String(auth.username || body.username || ""));
  const { error } = await sb().from("warehouse_goods_issues").delete().eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id, trashed: true };
}

function warehouseTrashPreview_(rowJson: unknown): Record<string, unknown> {
  const r = (rowJson && typeof rowJson === "object" && !Array.isArray(rowJson))
    ? rowJson as Record<string, unknown>
    : {};
  const payload = (r.payload && typeof r.payload === "object") ? r.payload as GinPayload : {};
  const done = payload.done === true || payload.status === "done";
  const requestNo = String(r.request_no || payload.requestNo || "").trim();
  const requester = String(r.requester || payload.requester || "").trim();
  const company = String(r.company || payload.company || "").trim();
  const num = Number(r.num || 0) || 0;
  const parts: string[] = [];
  if (num) parts.push("#" + num);
  if (requestNo) parts.push(requestNo);
  if (requester) parts.push(requester);
  if (company) parts.push(company);
  return {
    preview: parts.join(" · ") || "Goods Issue Note",
    num,
    requestNo,
    requester,
    company,
    issueType: String(r.issue_type || payload.issueType || ""),
    requestDate: String(r.request_date || payload.requestDate || ""),
    done,
    status: done ? "done" : "open",
  };
}

export async function handleGetWarehouseTrash(_body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Not allowed." };
  }
  const role = String(auth.role || "").toLowerCase();
  if (role !== "admin") {
    return { ok: false, success: false, error: "not_allowed", message: "Only an admin can open the Recycle Bin." };
  }
  const data = await selectAllRows<Record<string, unknown>>("trash");
  const out = data
    .filter((row) => String(row.source_sheet || "") === "WarehouseGoodsIssues")
    .map((row) => {
      const meta = warehouseTrashPreview_(row.row_json);
      return {
        trashId: String(row.trash_id || ""),
        sourceSheet: "WarehouseGoodsIssues",
        deletedBy: String(row.deleted_by || ""),
        deletedAt: String(row.deleted_at || ""),
        reason: String(row.reason || "delete"),
        batchId: String(row.batch_id || ""),
        ...meta,
      };
    });
  out.reverse();
  return { ok: true, success: true, items: out };
}

async function requireWarehouseRestorePassword_(body: Record<string, unknown>, auth: AuthOk) {
  const password = String(body.password || body.resetPassword || "").trim();
  if (!password) {
    return { ok: false as const, success: false as const, error: "bad_password", message: "Password required to restore." };
  }
  const check = await verifyPassword({ username: auth.username, password });
  if (!check.ok) {
    return { ok: false as const, success: false as const, error: "bad_password", message: "Wrong password." };
  }
  return { ok: true as const };
}

export async function handleRestoreWarehouseTrash(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Not allowed." };
  }
  if (String(auth.role || "").toLowerCase() !== "admin") {
    return { ok: false, success: false, error: "not_allowed", message: "Only an admin can restore from the Recycle Bin." };
  }
  const pw = await requireWarehouseRestorePassword_(body, auth);
  if (!pw.ok) return pw;

  const ids = (body.trashIds as string[]) || (body.trashId ? [String(body.trashId)] : null);
  const restoreAll = !ids || !ids.length;
  const data = await selectAllRows<Record<string, unknown>>("trash");
  let restored = 0;
  const toDelete: string[] = [];
  for (const row of data) {
    if (String(row.source_sheet || "") !== "WarehouseGoodsIssues") continue;
    const tid = String(row.trash_id || "");
    if (!restoreAll && ids!.indexOf(tid) === -1) continue;
    const arr = row.row_json;
    if (!arr || typeof arr !== "object" || Array.isArray(arr)) continue;
    try {
      await sb().from("warehouse_goods_issues").upsert(arr as Record<string, unknown>);
      restored++;
      toDelete.push(tid);
    } catch { /* skip bad rows */ }
  }
  if (toDelete.length) await sb().from("trash").delete().in("trash_id", toDelete);
  return { ok: true, success: true, restored };
}

export async function handlePurgeWarehouseTrash(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Not allowed." };
  }
  if (String(auth.role || "").toLowerCase() !== "admin") {
    return { ok: false, success: false, error: "not_allowed", message: "Only an admin can empty the Recycle Bin." };
  }
  const ids = (body.trashIds as string[]) || (body.trashId ? [String(body.trashId)] : null);
  const purgeAll = !ids || !ids.length;
  const data = await selectAllRows<Record<string, unknown>>("trash");
  const toDelete: string[] = [];
  for (const row of data) {
    if (String(row.source_sheet || "") !== "WarehouseGoodsIssues") continue;
    const tid = String(row.trash_id || "");
    if (!purgeAll && ids!.indexOf(tid) === -1) continue;
    toDelete.push(tid);
  }
  if (toDelete.length) await sb().from("trash").delete().in("trash_id", toDelete);
  return { ok: true, success: true, purged: toDelete.length };
}

/** Wipe all GINs into recycle bin. Does NOT touch form layout or saved signatures. */
export async function handleClearWarehouseGins(body: Record<string, unknown>, auth: AuthOk) {
  if (String(auth.role || "").toLowerCase() !== "admin") {
    return { ok: false, success: false, error: "not_allowed", message: "Only an admin can reset warehouse data." };
  }
  if (!resetPasswordOk(body)) {
    return { ok: false, success: false, error: "bad_password", message: "Wrong password." };
  }
  const { data } = await sb().from("warehouse_goods_issues").select("*");
  const count = data?.length || 0;
  if (count) {
    await trashRows("WarehouseGoodsIssues", data!, "reset", String(auth.username || body.username || ""));
    await sb().from("warehouse_goods_issues").delete().gte("id", "");
  }
  await sb().from("id_counters").upsert({ key: "whgin_WarehouseGoodsIssues", value: 0 });
  // Intentionally leave warehouse_gin_layout + signatures untouched.
  return { ok: true, success: true, cleared: count };
}

export async function handleMarkWarehouseGinDone(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Receiver accounts cannot mark notes Done." };
  }
  if (!canWriteDeskAuth(auth)) return denyViewOnly_();
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: ex } = await sb().from("warehouse_goods_issues").select("*").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found" };
  const existingPayload = (ex.payload && typeof ex.payload === "object")
    ? ex.payload as GinPayload
    : {};
  if (payloadIsSap_(existingPayload) || id.indexOf("whsap-") === 0) {
    return denySapCopy_("SAP copies cannot be marked Done. They stay in SAP only.");
  }
  if (existingPayload.done === true || existingPayload.status === "done") {
    await insertSapCopy_(ex, auth);
    return {
      ok: true,
      success: true,
      id,
      alreadyDone: true,
      assignedTo: String(existingPayload.assignedTo || ""),
    };
  }
  const now = isoNow();
  const payload = {
    ...existingPayload,
    done: true,
    status: "done",
    doneAt: now,
    doneBy: String(auth.username || ""),
  };
  const { error } = await sb().from("warehouse_goods_issues").update({
    payload,
    updated_at: now,
  }).eq("id", id);
  if (error) throw error;
  await insertSapCopy_({ ...ex, payload }, auth);
  return { ok: true, success: true, id, done: true, doneAt: now };
}

/** SAP-only Done mark. Does not move or change Assignment / Saved Notes / invoices. */
export async function handleMarkWarehouseSapDone(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return {
      ok: false,
      success: false,
      error: "forbidden",
      message: "Receiver accounts cannot mark SAP copies Done.",
    };
  }
  if (!canWriteDeskAuth(auth)) return denyViewOnly_();
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: ex } = await sb().from("warehouse_goods_issues").select("id,payload").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found" };
  const existingPayload = (ex.payload && typeof ex.payload === "object")
    ? ex.payload as GinPayload
    : {};
  if (!payloadIsSap_(existingPayload) && id.indexOf("whsap-") !== 0) {
    return {
      ok: false,
      success: false,
      error: "not_sap",
      message: "Only SAP copies can use this Done mark. Assignment is unchanged.",
    };
  }
  if (existingPayload.sapDone === true) {
    return { ok: true, success: true, id, alreadySapDone: true };
  }
  const now = isoNow();
  const payload = stripWorkflowFlags_({ ...existingPayload });
  payload.kind = "sap";
  if (existingPayload.sapSourceId) payload.sapSourceId = existingPayload.sapSourceId;
  if (existingPayload.sapCreatedAt) payload.sapCreatedAt = existingPayload.sapCreatedAt;
  if (existingPayload.sapCreatedBy) payload.sapCreatedBy = existingPayload.sapCreatedBy;
  payload.sapDone = true;
  payload.sapDoneAt = now;
  payload.sapDoneBy = String(auth.username || "");
  const { error } = await sb().from("warehouse_goods_issues").update({
    payload,
    updated_at: now,
  }).eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id, sapDone: true, sapDoneAt: now };
}

/** Move a Done (Assignment) note back to Saved Notes so warehouse can edit it again. */
export async function handleReopenWarehouseGin(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return {
      ok: false,
      success: false,
      error: "forbidden",
      message: "Receiver accounts cannot move notes back to Saved Notes.",
    };
  }
  if (!canWriteDeskAuth(auth)) return denyViewOnly_();
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: ex } = await sb().from("warehouse_goods_issues").select("id,payload").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found" };
  const existingPayload = (ex.payload && typeof ex.payload === "object")
    ? ex.payload as GinPayload
    : {};
  if (payloadIsSap_(existingPayload) || id.indexOf("whsap-") === 0) {
    return denySapCopy_("SAP copies stay in SAP. Assignment notes are returned from Assignment.");
  }
  if (existingPayload.closed === true || existingPayload.status === "closed") {
    return {
      ok: false,
      success: false,
      error: "closed",
      message: "This note is already in Done (signed). It cannot go back to Saved Notes.",
    };
  }
  if (!(existingPayload.done === true || existingPayload.status === "done")) {
    return { ok: true, success: true, id, alreadyOpen: true };
  }
  const payload = { ...existingPayload };
  delete payload.done;
  delete payload.doneAt;
  delete payload.doneBy;
  delete payload.assignedTo;
  delete payload.assignedAt;
  if (payload.status === "done") delete payload.status;
  const now = isoNow();
  const { error } = await sb().from("warehouse_goods_issues").update({
    payload,
    updated_at: now,
  }).eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id, reopened: true };
}

/** Move an assigned note into Done (view-only). Only the assigned signer can do this after signing. */
export async function handleCloseWarehouseGin(body: Record<string, unknown>, auth: AuthOk) {
  if (!isWarehouseSignerAuth(auth)) {
    return {
      ok: false,
      success: false,
      error: "forbidden",
      message: "Only the assigned signer can click Done after signing.",
    };
  }
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: ex } = await sb().from("warehouse_goods_issues").select("id,payload").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found" };
  const existingPayload = (ex.payload && typeof ex.payload === "object")
    ? ex.payload as GinPayload
    : {};
  if (payloadIsSap_(existingPayload) || id.indexOf("whsap-") === 0) {
    return denySapCopy_("SAP copies cannot be closed. Sign the Assignment note instead.");
  }
  if (!(existingPayload.done === true || existingPayload.status === "done")) {
    return {
      ok: false,
      success: false,
      error: "not_done",
      message: "This note is not ready yet.",
    };
  }
  if (existingPayload.closed === true || existingPayload.status === "closed") {
    return { ok: true, success: true, id, alreadyClosed: true };
  }
  const assignedTo = String(existingPayload.assignedTo || "").trim().toLowerCase();
  const me = String(auth.username || "").trim().toLowerCase();
  if (!assignedTo || assignedTo !== me) {
    return {
      ok: false,
      success: false,
      error: "forbidden",
      message: "This note is not assigned to you.",
    };
  }
  const sections = authSigSections(auth);
  if (!sections.length) {
    return {
      ok: false,
      success: false,
      error: "missing_sig_slots",
      message: "Your account has no signature section configured. Ask an admin to set Authorized / Issued / Received.",
    };
  }
  const sigs = (existingPayload.sigs && typeof existingPayload.sigs === "object")
    ? existingPayload.sigs as Record<string, unknown>
    : {};
  const isRealSig = (v: unknown) => {
    const s = String(v || "").trim();
    if (!s || s.length < 80) return false;
    return true;
  };
  const missing = sections.filter((slot) => !isRealSig(sigs[slot]));
  if (missing.length) {
    return {
      ok: false,
      success: false,
      error: "missing_sig",
      message: "Upload your signature (" + missing.join(", ") + ") before clicking Done.",
    };
  }
  const now = isoNow();
  const payload = {
    ...existingPayload,
    closed: true,
    status: "closed",
    closedAt: now,
    closedBy: String(auth.username || ""),
  };
  const { error } = await sb().from("warehouse_goods_issues").update({
    payload,
    updated_at: now,
  }).eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id, closed: true, closedAt: now };
}

export async function handleAssignWarehouseGin(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Receiver accounts cannot assign notes." };
  }
  if (!canWriteDeskAuth(auth)) return denyViewOnly_();
  const id = String(body.id || "").trim();
  const assignedTo = String(body.assignedTo || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  if (!assignedTo) {
    return {
      ok: false,
      success: false,
      error: "missing_assignee",
      message: "Choose an account to assign this Done note to (Received by).",
    };
  }
  const { data: ex } = await sb().from("warehouse_goods_issues").select("id,payload").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found" };
  const existingPayload = (ex.payload && typeof ex.payload === "object")
    ? ex.payload as GinPayload
    : {};
  if (payloadIsSap_(existingPayload) || id.indexOf("whsap-") === 0) {
    return denySapCopy_("SAP copies cannot be assigned. Assign from Assignment.");
  }
  if (!(existingPayload.done === true || existingPayload.status === "done")) {
    return {
      ok: false,
      success: false,
      error: "not_done",
      message: "Mark the note Done in Saved Notes before assigning.",
    };
  }
  if (existingPayload.closed === true || existingPayload.status === "closed") {
    return {
      ok: false,
      success: false,
      error: "closed",
      message: "This note is already in Done (view only). It cannot be reassigned.",
    };
  }
  const now = isoNow();
  const payload = {
    ...existingPayload,
    assignedTo,
    assignedAt: now,
  };
  const { error } = await sb().from("warehouse_goods_issues").update({
    payload,
    updated_at: now,
  }).eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id, assignedTo, assignedAt: now };
}

export async function handleListWarehouseAssignees(_body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: true, success: true, users: [] };
  }
  const { data, error } = await sb()
    .from("users")
    .select("username,dept,role,warehouse_sig_sections,module_access")
    .order("username");
  if (error) throw error;
  const users = (data || [])
    .map((u) => {
      const role = String(u.role || "").trim().toLowerCase();
      const dept = String(u.dept || "").trim().toLowerCase();
      const sections = parseWarehouseSigSections(u.warehouse_sig_sections, role);
      const signer = isWarehouseSigner(role, sections.join(","), dept, u.module_access);
      if (!signer) return null;
      if (!dept) return null;
      const deptOk = dept === "all" || dept === "warehouse" ||
        dept.split(",").map((x) => x.trim()).includes("warehouse");
      if (!deptOk) return null;
      return {
        username: String(u.username || ""),
        role: String(u.role || ""),
        dept: String(u.dept || ""),
        warehouseSigSections: sections,
      };
    })
    .filter((u): u is NonNullable<typeof u> => !!u && !!u.username);
  return { ok: true, success: true, users };
}

export async function handleSaveWarehouseGinReceivedSig(body: Record<string, unknown>, auth: AuthOk) {
  const id = String(body.id || "").trim();
  const slotRaw = String(body.slot || body.which || "received").trim().toLowerCase();
  const slot = (["auth", "issued", "received"].includes(slotRaw) ? slotRaw : "received") as WarehouseSigSlot;
  const image = String(
    body[slot] || body.image || body.received || body.auth || body.issued || "",
  ).trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  if (!image) {
    return {
      ok: false,
      success: false,
      error: "missing_sig",
      message: "Choose a signature image first.",
    };
  }
  if (image.length > 900000) {
    return { ok: false, success: false, error: "too_large", message: "Signature image is too large." };
  }
  const { data: ex } = await sb().from("warehouse_goods_issues").select("id,payload").eq("id", id).maybeSingle();
  if (!ex) return { ok: false, success: false, error: "not_found" };
  const existingPayload = (ex.payload && typeof ex.payload === "object")
    ? ex.payload as GinPayload
    : {};
  if (payloadIsSap_(existingPayload) || id.indexOf("whsap-") === 0) {
    return denySapCopy_("Sign the Assignment note. SAP copies keep their own fields.");
  }
  const done = existingPayload.done === true || existingPayload.status === "done";
  if (!done) {
    return { ok: false, success: false, error: "not_done", message: "Only Done notes can receive a signature." };
  }
  if (existingPayload.closed === true || existingPayload.status === "closed") {
    return {
      ok: false,
      success: false,
      error: "closed",
      message: "This note is already in Done (view only). Signatures cannot be changed.",
    };
  }
  const assignedTo = String(existingPayload.assignedTo || "").trim().toLowerCase();
  const me = String(auth.username || "").trim().toLowerCase();
  const role = String(auth.role || "").toLowerCase();
  const sections = authSigSections(auth);
  const signer = isWarehouseSignerAuth(auth);
  const canStaff = (role === "admin" || role === "editor") && !signer;
  if (signer) {
    if (!assignedTo || assignedTo !== me) {
      return { ok: false, success: false, error: "forbidden", message: "This note is not assigned to you." };
    }
    if (!sections.includes(slot)) {
      return {
        ok: false,
        success: false,
        error: "forbidden",
        message: "Your account is not allowed to sign \"" + slot + "\".",
      };
    }
  } else if (!canStaff) {
    return { ok: false, success: false, error: "forbidden", message: "Not allowed." };
  }
  const prevSigs = (existingPayload.sigs && typeof existingPayload.sigs === "object")
    ? existingPayload.sigs as Record<string, unknown>
    : {};
  const now = isoNow();
  const nextSigs = {
    auth: String(prevSigs.auth || ""),
    issued: String(prevSigs.issued || ""),
    received: String(prevSigs.received || ""),
  };
  nextSigs[slot] = image;
  const payload: GinPayload = {
    ...existingPayload,
    sigs: nextSigs,
  };
  if (slot === "received") {
    payload.receivedSignedAt = now;
    payload.receivedSignedBy = String(auth.username || "");
  } else if (slot === "auth") {
    payload.authSignedAt = now;
    payload.authSignedBy = String(auth.username || "");
  } else if (slot === "issued") {
    payload.issuedSignedAt = now;
    payload.issuedSignedBy = String(auth.username || "");
  }
  const { error } = await sb().from("warehouse_goods_issues").update({
    payload,
    updated_at: now,
  }).eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id, slot, signedAt: now };
}

const LAYOUT_KEY = "warehouse_gin_layout";
const SIGS_KEY = "warehouse_signatures";

export async function handleGetWarehouseLayout(_body: Record<string, unknown>) {
  const { data } = await sb().from("ui_settings").select("settings,updated_at").eq("key", LAYOUT_KEY).maybeSingle();
  const layout = (data?.settings && typeof data.settings === "object")
    ? data.settings as Record<string, unknown>
    : {};
  return {
    ok: true,
    success: true,
    layout,
    updatedAt: String(data?.updated_at || ""),
  };
}

export async function handleSaveWarehouseLayout(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth) || !canWriteDeskAuth(auth)) return denyViewOnly_();
  const layout = (body.layout && typeof body.layout === "object")
    ? body.layout as Record<string, unknown>
    : {};
  const now = isoNow();
  const { error } = await sb().from("ui_settings").upsert({
    key: LAYOUT_KEY,
    settings: layout,
    updated_at: now,
  });
  if (error) throw error;
  return {
    ok: true,
    success: true,
    updatedAt: now,
    savedBy: String(auth.username || ""),
  };
}

type WhSig = {
  id: string;
  name: string;
  image: string;
  createdBy: string;
  createdAt: string;
  passSalt?: string;
  passHash?: string;
};

function normalizeSigList(raw: unknown): WhSig[] {
  const settings = (raw && typeof raw === "object") ? raw as Record<string, unknown> : {};
  const items = Array.isArray(settings.items) ? settings.items : (Array.isArray(raw) ? raw : []);
  return items.map((it, i) => {
    const row = (it && typeof it === "object") ? it as Record<string, unknown> : {};
    const out: WhSig = {
      id: String(row.id || `whsig-${i}`),
      name: String(row.name || "Signature"),
      image: String(row.image || ""),
      createdBy: String(row.createdBy || ""),
      createdAt: String(row.createdAt || ""),
    };
    const salt = String(row.passSalt || "").trim();
    const hash = String(row.passHash || "").trim();
    if (salt && hash) {
      out.passSalt = salt;
      out.passHash = hash;
    }
    return out;
  }).filter((s) => !!s.image);
}

export async function handleGetWarehouseSignatures(_body: Record<string, unknown>) {
  const { data } = await sb().from("ui_settings").select("settings,updated_at").eq("key", SIGS_KEY).maybeSingle();
  const items = normalizeSigList(data?.settings);
  return {
    ok: true,
    success: true,
    items,
    updatedAt: String(data?.updated_at || ""),
  };
}

export async function handleSaveWarehouseSignatures(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth) || !canWriteDeskAuth(auth)) {
    return denyViewOnly_("View only — this account cannot change saved signatures.");
  }
  const items = normalizeSigList({ items: body.items });
  // Cap size / count to protect ui_settings row
  if (items.length > 40) {
    return { ok: false, success: false, error: "too_many", message: "Maximum 40 saved signatures." };
  }
  for (const it of items) {
    if (it.image.length > 900000) {
      return {
        ok: false,
        success: false,
        error: "too_large",
        message: "One signature image is too large. Use a smaller PNG/JPG.",
      };
    }
  }
  const now = isoNow();
  const { error } = await sb().from("ui_settings").upsert({
    key: SIGS_KEY,
    settings: {
      items,
      updatedBy: String(auth.username || ""),
    },
    updated_at: now,
  });
  if (error) throw error;
  return { ok: true, success: true, items, updatedAt: now };
}

type InvPayload = Record<string, unknown>;

function invNormNo_(s: unknown) {
  return String(s || "").trim().toLowerCase().replace(/\s+/g, "");
}

async function loadDeptLinkedInvoiceNos_() {
  const civil = new Set<string>();
  const mep = new Set<string>();
  const add = (set: Set<string>, rows: Record<string, unknown>[]) => {
    for (const r of rows || []) {
      const n = invNormNo_(r.invoice_no || r.invoiceNo);
      if (n) set.add(n);
    }
  };
  try {
    const [civilRep, civilJobs, elecRep, elecJobs] = await Promise.all([
      selectAllRows<Record<string, unknown>>("civil_worker_reports", { columns: "invoice_no" }),
      selectAllRows<Record<string, unknown>>("civil_jobs", { columns: "invoice_no" }),
      selectAllRows<Record<string, unknown>>("electric_worker_reports", { columns: "invoice_no" }),
      selectAllRows<Record<string, unknown>>("electrical_jobs", { columns: "invoice_no" }),
    ]);
    add(civil, civilRep);
    add(civil, civilJobs);
    add(mep, elecRep);
    add(mep, elecJobs);
  } catch (_e) {
    // Columns may not exist until migration is applied — leave sets empty (all pending).
  }
  return { civil, mep };
}

function invHasAmount_(usd: string, iqd: string): boolean {
  const parse = (s: string) => {
    const n = Number(String(s || "").replace(/,/g, "").replace(/[^\d.-]/g, "").trim());
    return Number.isFinite(n) ? n : 0;
  };
  return parse(usd) > 0 || parse(iqd) > 0;
}

function invRowToApi(r: Record<string, unknown>, linked?: { civil: Set<string>; mep: Set<string> }) {
  const payload = (r.payload && typeof r.payload === "object") ? r.payload as InvPayload : {};
  const department = String(payload.department || "").trim().toUpperCase();
  const invoiceNo = String(r.invoice_no || "");
  let linkStatus = "";
  if (department === "CAI") {
    linkStatus = linked && linked.civil.has(invNormNo_(invoiceNo)) ? "linked" : "pending";
  } else if (department === "MEP") {
    linkStatus = linked && linked.mep.has(invNormNo_(invoiceNo)) ? "linked" : "pending";
  }
  return {
    id: String(r.id || ""),
    num: Number(r.num || 0) || 0,
    invoiceNo,
    date: String(r.invoice_date || ""),
    company: String(r.company || ""),
    department: String(payload.department || ""),
    name: String(r.name || ""),
    propertyCode: String(r.property_code || ""),
    amountUsd: String(r.amount_usd || ""),
    amountIqd: String(r.amount_iqd || ""),
    createdBy: String(r.created_by || ""),
    createdAt: String(r.created_at || ""),
    updatedAt: String(r.updated_at || ""),
    edited: payload.edited === true || Number(payload.editedCount) > 0,
    editedAt: String(payload.editedAt || ""),
    editedBy: String(payload.editedBy || ""),
    linkStatus,
    payload,
  };
}

/** Which manager sees each invoice department in "My team" (EGS: nobody — desk/admin only). */
const INV_DEPT_MANAGER: Record<string, string> = { CAI: "akam", MEP: "himdad", AC: "mahmood", MDM: "karzan" };

export async function handleGetWarehouseInvoices(_body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Signers cannot view warehouse invoices." };
  }
  if (isTeamOnlyAuth(auth)) {
    // Managers: only invoices of their own department(s), read only.
    const map = await loadReqMap_();
    const mine = await myManagerIds_(map, auth);
    const depts = Object.keys(INV_DEPT_MANAGER).filter((d) => mine.includes(INV_DEPT_MANAGER[d]));
    if (!depts.length) return { ok: true, success: true, items: [], depts: [] };
    const rows = await selectAllRows<Record<string, unknown>>("warehouse_invoices");
    const items = rows.map((r) => invRowToApi(r))
      .filter((it) => depts.includes(String(it.department || "").trim().toUpperCase()));
    items.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
    return { ok: true, success: true, items, depts };
  }
  const data = await selectAllRows<Record<string, unknown>>("warehouse_invoices");
  const linked = await loadDeptLinkedInvoiceNos_();
  const out = data.map((r) => invRowToApi(r, linked));
  out.sort((a, b) =>
    String(b.updatedAt || b.createdAt || "").localeCompare(String(a.updatedAt || a.createdAt || ""))
  );
  return { ok: true, success: true, items: out };
}

export async function handleSaveWarehouseInvoice(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Signers cannot save warehouse invoices." };
  }
  if (!canWriteInvoicesAuth(auth)) return denyViewOnly_();
  const payload = (body.payload && typeof body.payload === "object")
    ? body.payload as InvPayload
    : {};
  const invoiceNo = String(body.invoiceNo || payload.invoiceNo || "").trim();
  const date = String(body.date || payload.date || "").trim();
  const company = String(body.company || payload.company || "").trim();
  const department = String(body.department || payload.department || "").trim();
  const name = String(body.name || payload.name || "").trim();
  const propertyCode = String(body.propertyCode || payload.propertyCode || "").trim();
  const amountUsd = String(body.amountUsd || payload.amountUsd || "").trim();
  const amountIqd = String(body.amountIqd || payload.amountIqd || "").trim();
  if (!invoiceNo) {
    return { ok: false, success: false, error: "missing_invoice_no", message: "Invoice number is required." };
  }
  if (!date) {
    return { ok: false, success: false, error: "missing_date", message: "Date is required." };
  }
  if (!invHasAmount_(amountUsd, amountIqd)) {
    return { ok: false, success: false, error: "missing_amount", message: "Amount is required." };
  }
  const deptCode = department.toUpperCase();
  if (!["CAI", "MEP", "AC", "MDM", "EGS"].includes(deptCode)) {
    return { ok: false, success: false, error: "missing_department", message: "Department is required." };
  }
  let id = String(body.id || "").trim();
  const now = isoNow();
  const rowPayload: InvPayload = {
    ...payload,
    invoiceNo,
    date,
    company,
    department: deptCode,
    name,
    propertyCode,
    amountUsd,
    amountIqd,
  };

  if (id) {
    const { data: ex } = await sb().from("warehouse_invoices").select("id,num,payload").eq("id", id).maybeSingle();
    if (!ex) return { ok: false, success: false, error: "not_found" };
    const prev = (ex.payload && typeof ex.payload === "object") ? ex.payload as InvPayload : {};
    rowPayload.edited = true;
    rowPayload.editedAt = now;
    rowPayload.editedBy = String(auth.username || "");
    rowPayload.editedCount = (Number(prev.editedCount) || 0) + 1;
    const { error } = await sb().from("warehouse_invoices").update({
      invoice_no: invoiceNo,
      invoice_date: date,
      company,
      name,
      property_code: propertyCode,
      amount_usd: amountUsd,
      amount_iqd: amountIqd,
      payload: rowPayload,
      updated_at: now,
    }).eq("id", id);
    if (error) throw error;
    return { ok: true, success: true, id, num: Number(ex.num || 0) || 0, edited: true };
  }

  id = `whinv-${Date.now()}`;
  const num = await nextCounter("whinv_WarehouseInvoices");
  delete rowPayload.edited;
  delete rowPayload.editedAt;
  delete rowPayload.editedBy;
  delete rowPayload.editedCount;
  const { error } = await sb().from("warehouse_invoices").insert({
    id,
    num,
    invoice_no: invoiceNo,
    invoice_date: date,
    company,
    name,
    property_code: propertyCode,
    amount_usd: amountUsd,
    amount_iqd: amountIqd,
    payload: rowPayload,
    created_by: String(auth.username || ""),
    created_at: now,
    updated_at: now,
  });
  if (error) throw error;
  return { ok: true, success: true, id, num };
}

export async function handleDeleteWarehouseInvoice(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Signers cannot delete warehouse invoices." };
  }
  if (!canWriteInvoicesAuth(auth)) return denyViewOnly_();
  const id = String(body.id || "").trim();
  if (!id) return { ok: false, success: false, error: "missing_id" };
  const { data: row } = await sb().from("warehouse_invoices").select("*").eq("id", id).maybeSingle();
  if (!row) return { ok: false, success: false, error: "not_found" };
  await trashRows("WarehouseInvoices", [row], "delete", String(auth.username || body.username || ""));
  const { error } = await sb().from("warehouse_invoices").delete().eq("id", id);
  if (error) throw error;
  return { ok: true, success: true, id, trashed: true };
}

const INV_BOOKS_KEY = "warehouse_invoice_books";

type InvBookSaved = {
  id: string;
  startRv: number;
  endRv: number;
  pageCount: number;
  handled: boolean;
  handledAt: string;
  handledBy: string;
};

function sanitizeInvBooks_(raw: unknown, auth: AuthOk, now: string): InvBookSaved[] {
  const arr = Array.isArray(raw) ? raw : [];
  const out: InvBookSaved[] = [];
  for (const row of arr) {
    if (!row || typeof row !== "object") continue;
    const b = row as Record<string, unknown>;
    const start = Math.floor(Number(b.startRv) || 0);
    if (start < 1) continue;
    let pages = Math.floor(Number(b.pageCount) || 0);
    if (pages !== 48 && pages !== 49 && pages !== 50) pages = 50;
    let end = Math.floor(Number(b.endRv) || 0);
    if (end < start) end = start + pages - 1;
    out.push({
      id: String(b.id || `whbook-${start}`).slice(0, 80),
      startRv: start,
      endRv: end,
      pageCount: pages,
      handled: b.handled !== false,
      handledAt: String(b.handledAt || now).slice(0, 40),
      handledBy: String(b.handledBy || auth.username || "").slice(0, 80),
    });
    if (out.length >= 400) break;
  }
  out.sort((a, b) => a.startRv - b.startRv);
  return out;
}

/** Apartment codes for the invoice Property field (codes only — no phones or owner names). */
export async function handleGetWarehouseApartments(_body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth) || !canWriteInvoicesAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Only invoice staff can load the apartments list." };
  }
  const rows = await selectAllRows<Record<string, unknown>>("carpark_apartments", { columns: "code", filter: (q) => q.order("code") });
  const codes = rows.map((r) => String(r.code || "").trim()).filter(Boolean);
  return { ok: true, success: true, codes };
}

export async function handleGetWarehouseInvoiceBooks(_body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Signers cannot view warehouse invoices." };
  }
  const { data } = await sb().from("ui_settings").select("settings,updated_at").eq("key", INV_BOOKS_KEY).maybeSingle();
  const settings = (data?.settings && typeof data.settings === "object")
    ? data.settings as Record<string, unknown>
    : {};
  const books = sanitizeInvBooks_(settings.books, auth, "");
  return {
    ok: true,
    success: true,
    books,
    updatedAt: String(data?.updated_at || ""),
  };
}

export async function handleSaveWarehouseInvoiceBooks(body: Record<string, unknown>, auth: AuthOk) {
  if (isWarehouseSignerAuth(auth)) {
    return { ok: false, success: false, error: "forbidden", message: "Signers cannot change warehouse invoices." };
  }
  if (!canWriteInvoicesAuth(auth)) return denyViewOnly_();
  const now = isoNow();
  const books = sanitizeInvBooks_(body.books, auth, now);
  const { error } = await sb().from("ui_settings").upsert({
    key: INV_BOOKS_KEY,
    settings: { books },
    updated_at: now,
  });
  if (error) throw error;
  return { ok: true, success: true, books, updatedAt: now, savedBy: String(auth.username || "") };
}
