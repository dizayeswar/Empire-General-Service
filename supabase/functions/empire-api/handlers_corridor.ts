import { AuthOk } from "./auth.ts";
import { nextCounter, sb, selectAllRows } from "./db.ts";
import { type AccessLevel, isAdminAccount, moduleLevel } from "./helpers.ts";

type Body = Record<string, unknown>;
type Row = Record<string, unknown>;

// Corridor Penalties. Three steps, three kinds of account:
//   corridor_report  cleaning supervisor: photos + building + floor. Afterwards sees only the status of
//                    their own reports — never the clip, the invoice, the amount or the apartment CCTV found.
//   corridor_cctv    security / CCTV: finds the apartment on the camera and attaches the clip, or closes as no proof.
//   corridor_invoice finance: sees confirmed cases with the clip, attaches the penalty invoice and closes.
// Admins see and can do everything.

const BUCKET = "corridor-private";
const PROJECTS: Record<string, string> = { ra: "Royal Apartment", ww: "West Wing", wd: "West Diamond", es: "Empire Square" };
const PROBLEMS = ["trash", "items", "dirty"];
const MAX_PHOTOS = 4;
const MAX_BYTES = 50 * 1024 * 1024;
const LINK_SECONDS = 2 * 3600;
const CLOSED_LIMIT = 300;
const MY_LIMIT = 50;

type FileKind = "photo" | "video" | "invoice";
const FILE_EXT: Record<FileKind, string[]> = {
  photo: ["jpg", "jpeg", "png", "webp"],
  video: ["mp4", "mov", "m4v", "webm", "avi", "mkv"],
  invoice: ["pdf", "jpg", "jpeg", "png", "webp"],
};

type Who = { admin: boolean; report: AccessLevel; cctv: AccessLevel; invoice: AccessLevel };

function who(auth: AuthOk): Who {
  const admin = isAdminAccount(auth.role, auth.moduleAccess);
  return {
    admin,
    report: admin ? "write" : moduleLevel(auth.moduleAccess, "corridor_report"),
    cctv: admin ? "write" : moduleLevel(auth.moduleAccess, "corridor_cctv"),
    invoice: admin ? "write" : moduleLevel(auth.moduleAccess, "corridor_invoice"),
  };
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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** "RA-A1-G-1" → its parts. Anything without project, building, floor and unit is not a corridor apartment. */
export function splitCode(code: unknown) {
  const p = String(code ?? "").trim().toUpperCase().split("-");
  if (p.length !== 4 || p.some((x) => !x) || !PROJECTS[p[0].toLowerCase()]) return null;
  return { project: p[0].toLowerCase(), building: p[1], floor: p[2], unit: p[3] };
}

async function apartmentExists(code: string): Promise<boolean> {
  const { data, error } = await sb().from("carpark_apartments").select("code").eq("code", code).maybeSingle();
  if (error) throw error;
  return !!data;
}

async function floorExists(project: string, building: string, floor: string): Promise<boolean> {
  const { data, error } = await sb().from("carpark_apartments").select("code")
    .like("code", `${project.toUpperCase()}-${building}-${floor}-%`).limit(1);
  if (error) throw error;
  return !!(data && data.length);
}

async function getCase(id: unknown): Promise<Row | null> {
  const { data, error } = await sb().from("corridor_cases").select("*").eq("id", str(id, 80)).is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data as Row | null;
}

function photoPaths(r: Row): string[] {
  return Array.isArray(r.photos) ? (r.photos as unknown[]).map(String) : [];
}

/** Short links for private files; a file that is missing is simply left out. */
async function signAll(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const list = [...new Set(paths.filter(Boolean))];
  for (let i = 0; i < list.length; i += 500) {
    const part = list.slice(i, i + 500);
    const { data, error } = await sb().storage.from(BUCKET).createSignedUrls(part, LINK_SECONDS);
    if (error) throw error;
    (data || []).forEach((d, j) => {
      if (d && d.signedUrl && !d.error) out.set(part[j], d.signedUrl);
    });
  }
  return out;
}

/** What the cleaning supervisor may know: their own report and its status. */
export function reporterView(r: Row, urls: Map<string, string>): Row {
  return {
    id: r.id,
    num: Number(r.num) || 0,
    project: r.project || "",
    building: r.building || "",
    floor: r.floor || "",
    reportedApartment: r.reported_apartment || "",
    problem: r.problem || "",
    note: r.note || "",
    status: r.status || "new",
    createdAt: iso(r.created_at),
    photos: photoPaths(r).map((p) => urls.get(p) || "").filter(Boolean),
  };
}

/** Desk view. Invoice and amount go only to the invoice user and admins. */
export function deskView(r: Row, urls: Map<string, string>, w: Who): Row {
  const out: Row = {
    ...reporterView(r, urls),
    reportedBy: r.reported_by || "",
    seenBy: r.seen_by || "",
    seenAt: iso(r.seen_at),
    apartmentCode: r.apartment_code || "",
    hasVideo: !!r.video_path,
    cctvNote: r.cctv_note || "",
    cctvBy: r.cctv_by || "",
    cctvAt: iso(r.cctv_at),
    closedAt: iso(r.closed_at),
  };
  if (w.invoice !== "none") {
    out.amountIqd = Number(r.amount_iqd) || 0;
    out.hasInvoice = !!r.invoice_path;
    out.closedBy = r.closed_by || "";
  }
  if (w.admin) {
    out.deletedAt = iso(r.deleted_at);
    out.deletedBy = r.deleted_by || "";
  }
  return out;
}

/** CCTV works on every case; the invoice user gets a case only after CCTV confirmed it. */
function canOpen(r: Row, w: Who): boolean {
  if (w.cctv !== "none") return true;
  return w.invoice !== "none" && (r.status === "confirmed" || r.status === "closed");
}

/** Every apartment code, so the page can offer project → building → floor → apartment. */
export async function handleGetCorridorPlaces(_body: Body, auth: AuthOk) {
  const w = who(auth);
  if (w.report === "none" && w.cctv === "none" && w.invoice === "none") return fail("No access to Corridor Penalties.");
  const rows = await selectAllRows<Row>("carpark_apartments", { columns: "code", filter: (q) => q.order("code") });
  return { ok: true, success: true, codes: rows.map((r) => String(r.code)).filter((c) => splitCode(c)) };
}

/**
 * One-time upload link to the private bucket. Photos are uploaded before the report is saved, so they go in
 * the account's own folder; clips and invoices belong to a case that is at the right step.
 */
export async function handleGetCorridorUpload(body: Body, auth: AuthOk) {
  const w = who(auth);
  const kind = str(body.kind) as FileKind;
  if (!FILE_EXT[kind]) return fail("Unknown file type.", "bad_input");
  const ext = str(body.ext, 10).toLowerCase().replace(/^\./, "");
  if (!FILE_EXT[kind].includes(ext)) return fail("This file type is not allowed. Use: " + FILE_EXT[kind].join(", "), "bad_type");
  if ((Number(body.size) || 0) > MAX_BYTES) return fail("The file is bigger than 50 MB. Cut a shorter clip.", "too_big");

  let folder = "";
  if (kind === "photo") {
    if (w.report !== "write") return fail("This account cannot report corridors.");
    folder = photoFolder(auth);
  } else {
    if (kind === "video" && w.cctv !== "write") return fail("This account cannot attach CCTV videos.");
    if (kind === "invoice" && w.invoice !== "write") return fail("This account cannot attach invoices.");
    const r = await getCase(body.id);
    if (!r) return fail("Case not found.", "not_found");
    const open = kind === "video" ? ["new", "seen"] : ["confirmed"];
    if (!open.includes(String(r.status))) return fail("This case already moved to another step. Refresh the page.", "stale");
    folder = `${kind}/${r.id}`;
  }
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await sb().storage.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) return fail(error?.message || "Could not create the upload link.", "upload_sign_failed");
  return { ok: true, success: true, path, signedUrl: data.signedUrl };
}

function photoFolder(auth: AuthOk): string {
  return "photo/" + (String(auth.username || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "user");
}

/** True when the path is in the folder it must be in and the file really arrived. */
async function uploaded(path: string, folder: string): Promise<boolean> {
  if (!path.startsWith(folder + "/") || path.includes("..")) return false;
  return (await signAll([path])).has(path);
}

export async function handleAddCorridorCase(body: Body, auth: AuthOk) {
  const w = who(auth);
  if (w.report !== "write") return fail("This account cannot report corridors.");
  const id = str(body.id, 80).toLowerCase();
  if (!UUID.test(id)) return fail("Refresh the page and try again.", "bad_input");

  // The answer to an earlier try may have been lost: give back the saved report, do not add a second one.
  const { data: old, error: oldErr } = await sb().from("corridor_cases").select("*").eq("id", id).maybeSingle();
  if (oldErr) throw oldErr;
  if (old) {
    if ((old as Row).reported_by !== auth.username) return fail("Refresh the page and try again.", "bad_input");
    return { ok: true, success: true, case: reporterView(old as Row, new Map()) };
  }

  const project = str(body.project).toLowerCase();
  const building = str(body.building, 20).toUpperCase();
  const floor = str(body.floor, 20).toUpperCase();
  if (!PROJECTS[project]) return fail("Pick the project.", "bad_input");
  if (!/^[A-Z0-9]+$/.test(building)) return fail("Pick the building.", "bad_input");
  if (!/^[A-Z0-9]+$/.test(floor)) return fail("Pick the floor.", "bad_input");
  if (!(await floorExists(project, building, floor))) return fail("That building and floor were not found.", "bad_input");
  const apartment = str(body.apartment, 40).toUpperCase();
  if (apartment) {
    const c = splitCode(apartment);
    if (!c || c.project !== project || c.building !== building || c.floor !== floor || !(await apartmentExists(apartment))) {
      return fail("That apartment is not on this floor.", "bad_input");
    }
  }
  const problem = str(body.problem);
  if (!PROBLEMS.includes(problem)) return fail("Pick what the problem is.", "bad_input");

  const photos = [...new Set((Array.isArray(body.photos) ? body.photos : []).map((p) => str(p, 300)).filter(Boolean))];
  if (!photos.length) return fail("Take a photo first.", "bad_input");
  if (photos.length > MAX_PHOTOS) return fail(`At most ${MAX_PHOTOS} photos.`, "bad_input");
  for (const p of photos) {
    if (!(await uploaded(p, photoFolder(auth)))) return fail("A photo did not upload. Take it again.", "bad_input");
  }

  const num = await nextCounter("corridor_cases");
  const { data, error } = await sb().from("corridor_cases").insert({
    id,
    num,
    project,
    building,
    floor,
    reported_apartment: apartment,
    problem,
    note: str(body.note, 1000),
    photos,
    status: "new",
    reported_by: auth.username,
  }).select("*").single();
  if (error) throw error;
  return { ok: true, success: true, case: reporterView(data as Row, new Map()) };
}

/** The signed-in account's own reports, status only. */
export async function handleGetMyCorridorCases(_body: Body, auth: AuthOk) {
  if (who(auth).report === "none") return fail("This account cannot report corridors.");
  const { data, error } = await sb().from("corridor_cases").select("*").eq("reported_by", auth.username)
    .is("deleted_at", null).order("created_at", { ascending: false }).limit(MY_LIMIT);
  if (error) throw error;
  const rows = (data || []) as Row[];
  const urls = await signAll(rows.flatMap(photoPaths));
  return { ok: true, success: true, cases: rows.map((r) => reporterView(r, urls)) };
}

/** Desk list: every open case and the newest finished ones. `deleted: true` is the admin recycle bin. */
export async function handleGetCorridorCases(body: Body, auth: AuthOk) {
  const w = who(auth);
  if (w.cctv === "none" && w.invoice === "none") return fail("No access to the Corridor Penalties desk.");
  let rows: Row[];
  if (body.deleted === true) {
    if (!w.admin) return fail("Only admins can open the recycle bin.");
    const { data, error } = await sb().from("corridor_cases").select("*").not("deleted_at", "is", null)
      .order("deleted_at", { ascending: false }).limit(CLOSED_LIMIT);
    if (error) throw error;
    rows = (data || []) as Row[];
  } else {
    const [open, done] = await Promise.all([
      selectAllRows<Row>("corridor_cases", {
        filter: (q) => q.is("deleted_at", null).in("status", ["new", "seen", "confirmed"]).order("created_at", { ascending: false }),
      }),
      sb().from("corridor_cases").select("*").is("deleted_at", null).in("status", ["no_proof", "closed"])
        .order("created_at", { ascending: false }).limit(CLOSED_LIMIT),
    ]);
    if (done.error) throw done.error;
    rows = [...open, ...((done.data || []) as Row[])].filter((r) => canOpen(r, w))
      .sort((a, b) => iso(b.created_at).localeCompare(iso(a.created_at)));
  }
  const urls = await signAll(rows.flatMap(photoPaths));
  return {
    ok: true,
    success: true,
    canCctv: w.cctv === "write",
    canInvoice: w.invoice === "write",
    seesInvoice: w.invoice !== "none",
    admin: w.admin,
    cases: rows.map((r) => deskView(r, urls, w)),
  };
}

/** Open one case with its files. The first CCTV opening marks it as seen; the supervisor sees that status. */
export async function handleOpenCorridorCase(body: Body, auth: AuthOk) {
  const w = who(auth);
  if (w.cctv === "none" && w.invoice === "none") return fail("No access to the Corridor Penalties desk.");
  let r = await getCase(body.id);
  if (!r || !canOpen(r, w)) return fail("Case not found.", "not_found");
  // An admin looking around is not CCTV: only a CCTV account marks a report as seen.
  if (r.status === "new" && w.cctv === "write" && !w.admin) {
    const { data, error } = await sb().from("corridor_cases")
      .update({ status: "seen", seen_by: auth.username, seen_at: new Date().toISOString() })
      .eq("id", r.id).eq("status", "new").select("*").maybeSingle();
    if (error) throw error;
    r = (data as Row | null) || (await getCase(r.id)) || r;
  }
  const invoicePath = w.invoice !== "none" ? str(r.invoice_path) : "";
  const urls = await signAll([...photoPaths(r), str(r.video_path), invoicePath]);
  return {
    ok: true,
    success: true,
    case: {
      ...deskView(r, urls, w),
      videoUrl: urls.get(str(r.video_path)) || "",
      ...(w.invoice !== "none" ? { invoiceUrl: urls.get(invoicePath) || "" } : {}),
    },
  };
}

/** Move a case on only if it is still at the step we expect, so two people cannot both finish it. */
async function moveCase(id: unknown, from: string[], patch: Row, w: Who) {
  const { data, error } = await sb().from("corridor_cases").update(patch).eq("id", id).in("status", from)
    .is("deleted_at", null).select("*").maybeSingle();
  if (error) throw error;
  if (!data) return fail("Someone else already finished this step. Refresh the page.", "stale");
  return { ok: true, success: true, case: deskView(data as Row, new Map(), w) };
}

export async function handleConfirmCorridorCase(body: Body, auth: AuthOk) {
  const w = who(auth);
  if (w.cctv !== "write") return fail("This account cannot confirm cases.");
  const r = await getCase(body.id);
  if (!r) return fail("Case not found.", "not_found");
  const code = str(body.apartment, 40).toUpperCase();
  if (!splitCode(code) || !(await apartmentExists(code))) return fail("Pick the apartment you saw on the camera.", "bad_input");
  const video = str(body.videoPath, 300);
  if (!video || !(await uploaded(video, `video/${r.id}`))) return fail("Attach the CCTV video first.", "bad_input");
  const now = new Date().toISOString();
  return await moveCase(r.id, ["new", "seen"], {
    status: "confirmed",
    apartment_code: code,
    video_path: video,
    cctv_note: str(body.note, 1000),
    cctv_by: auth.username,
    cctv_at: now,
    ...(r.seen_at ? {} : { seen_by: auth.username, seen_at: now }),
  }, w);
}

export async function handleNoProofCorridorCase(body: Body, auth: AuthOk) {
  const w = who(auth);
  if (w.cctv !== "write") return fail("This account cannot close cases without proof.");
  const r = await getCase(body.id);
  if (!r) return fail("Case not found.", "not_found");
  const note = str(body.note, 1000);
  if (!note) return fail("Write why there is no proof.", "bad_input");
  const now = new Date().toISOString();
  return await moveCase(r.id, ["new", "seen"], {
    status: "no_proof",
    cctv_note: note,
    cctv_by: auth.username,
    cctv_at: now,
    closed_at: now,
    ...(r.seen_at ? {} : { seen_by: auth.username, seen_at: now }),
  }, w);
}

export async function handleCloseCorridorCase(body: Body, auth: AuthOk) {
  const w = who(auth);
  if (w.invoice !== "write") return fail("This account cannot add penalty invoices.");
  const r = await getCase(body.id);
  if (!r) return fail("Case not found.", "not_found");
  const amount = Number(body.amountIqd);
  if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 1_000_000_000) return fail("Write the penalty amount in IQD.", "bad_input");
  const invoice = str(body.invoicePath, 300);
  if (!invoice || !(await uploaded(invoice, `invoice/${r.id}`))) return fail("Attach the invoice paper first.", "bad_input");
  return await moveCase(r.id, ["confirmed"], {
    status: "closed",
    amount_iqd: amount,
    invoice_path: invoice,
    closed_by: auth.username,
    closed_at: new Date().toISOString(),
  }, w);
}

/** Admins only. The case goes to the recycle bin; its files stay, so it can be restored. */
export async function handleDeleteCorridorCase(body: Body, auth: AuthOk) {
  if (!who(auth).admin) return fail("Only admins can delete cases.");
  const { data, error } = await sb().from("corridor_cases")
    .update({ deleted_at: new Date().toISOString(), deleted_by: auth.username })
    .eq("id", str(body.id, 80)).is("deleted_at", null).select("id").maybeSingle();
  if (error) throw error;
  return data ? { ok: true, success: true } : fail("Case not found.", "not_found");
}

export async function handleRestoreCorridorCase(body: Body, auth: AuthOk) {
  if (!who(auth).admin) return fail("Only admins can restore cases.");
  const { data, error } = await sb().from("corridor_cases").update({ deleted_at: null, deleted_by: "" })
    .eq("id", str(body.id, 80)).not("deleted_at", "is", null).select("id").maybeSingle();
  if (error) throw error;
  return data ? { ok: true, success: true } : fail("Case not found in the recycle bin.", "not_found");
}
