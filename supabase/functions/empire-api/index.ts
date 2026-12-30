import { DEPT_BY_ACTION, TRASH_ACTIONS } from "./config.ts";
import {
  AuthOk,
  enrichAuthRole,
  handleGetPerms,
  handleLogin,
  handleLogout,
  verifyPassword,
  verifyToken,
  verifyTokenSession,
} from "./auth.ts";
import { isCivilWorkerId, isCleaningSupervisorRole, isElectricWorkerId, moduleLevel, normalizeRole, normalizeWorkerId } from "./helpers.ts";
import * as cleaning from "./handlers_cleaning.ts";
import * as issues from "./handlers_issues.ts";
import * as jobs from "./handlers_jobs.ts";
import * as misc from "./handlers_misc.ts";
import * as asaasLeave from "./handlers_asaas_leave.ts";
import * as ups from "./handlers_ups.ts";
import * as minus from "./handlers_minus.ts";
import * as warehouse from "./handlers_warehouse.ts";
import * as hr from "./handlers_hr.ts";
import * as hrBonus from "./handlers_hr_bonus.ts";
import * as hrLineReq from "./handlers_hr_line_request.ts";
import * as charging from "./handlers_charging.ts";
import * as storage from "./handlers_storage.ts";
import * as users from "./handlers_users.ts";
import * as dtasks from "./handlers_dtasks.ts";
import * as carpark from "./handlers_carpark.ts";
import * as hse from "./handlers_hse.ts";
import * as e3m from "./handlers_e3m.ts";
import * as corridor from "./handlers_corridor.ts";
import * as portalSync from "./handlers_portal_sync.ts";
import { pickCompany, runWithCompany } from "./company.ts";
import { runWithUserAgent } from "./devices.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

// HR runs inside one company (E2 or E3). Every HR action goes through here.
const HR_ACTIONS: Record<string, (b: Record<string, unknown>, a: AuthOk) => Promise<unknown>> = {
  getHrLeaveRequests: (b, a) => hr.handleGetHrLeaveRequests(a, b),
  getHrLeaveRequest: (b, a) => hr.handleGetHrLeaveRequest(b, a),
  getHrVacScanUrls: (_b, a) => hr.handleGetHrVacScanUrls(a),
  addHrLeaveRequest: (b, a) => hr.handleAddHrLeaveRequest(b, a),
  updateHrLeaveRequest: (b, a) => hr.handleUpdateHrLeaveRequest(b, a),
  deleteHrLeaveRequest: (b, a) => hr.handleDeleteHrLeaveRequest(b, a),
  confirmHrLeaveRequest: (b, a) => hr.handleConfirmHrLeaveRequest(b, a),
  confirmHrLeaveRequests: (b, a) => hr.handleConfirmHrLeaveRequests(b, a),
  listHrLineManagers: (_b, a) => hr.handleListHrLineManagers(a),
  listHrEmployees: (_b, a) => hr.handleListHrEmployees(a),
  listHrTeam: (_b, a) => hr.handleListHrTeam(a),
  getHrFingerprint: (b, a) => hr.handleGetHrFingerprint(b, a),
  listHrBonus: (b, a) => hrBonus.handleListHrBonus(b, a),
  addHrBonus: (b, a) => hrBonus.handleAddHrBonus(b, a),
  decideHrBonus: (b, a) => hrBonus.handleDecideHrBonus(b, a),
  cancelHrBonus: (b, a) => hrBonus.handleCancelHrBonus(b, a),
  deleteHrBonus: (b, a) => hrBonus.handleDeleteHrBonus(b, a),
  doneHrBonus: (b, a) => hrBonus.handleDoneHrBonus(b, a),
  listHrLineRequests: (b, a) => hrLineReq.handleListHrLineRequests(b, a),
  addHrLineRequest: (b, a) => hrLineReq.handleAddHrLineRequest(b, a),
  decideHrLineRequest: (b, a) => hrLineReq.handleDecideHrLineRequest(b, a),
  saveHrEmployee: (b, a) => hr.handleSaveHrEmployee(b, a),
  getHrEmployeeSignature: (b, a) => hr.handleGetHrEmployeeSignature(b, a),
  removeHrEmployee: (b, a) => hr.handleRemoveHrEmployee(b, a),
  getHrReport: (_b, a) => hr.handleGetHrReport(a),
  getHrPaperAdjust: (_b, _a) => hr.handleGetHrPaperAdjust(),
  getHrLeaveCalendar: (b, a) => hr.handleGetHrLeaveCalendar(b, a),
  saveHrPaperAdjust: (b, a) => hr.handleSaveHrPaperAdjust(b, a),
  rejectHrLeaveRequest: (b, a) => hr.handleRejectHrLeaveRequest(b, a),
  fileHrLeaveRequests: (b, a) => hr.handleFileHrLeaveRequests(b, a),
  seedHrPdfAnnualPapers: (b, a) => hr.handleSeedHrPdfAnnualPapers(b, a),
  clearHrLeaveRequests: (b, a) => hr.handleClearHrLeaveRequests(b, a),
};

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

Deno.serve((req) => runWithUserAgent(req.headers.get("user-agent") || "", () => handleRequest(req)));

async function handleRequest(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method === "GET") {
    return json({ ok: true, msg: "Empire API running (Supabase)", version: "2026-12-30-leave-days-and-hours"});
  }
  if (req.method !== "POST") return json({ ok: false, error: "Method not allowed" }, 405);

  try {
    const body = await req.json() as Record<string, unknown>;
    const action = String(body.action || "");

    // Fast path (no dept token required beyond what's in handler)
    if (action === "saveWorkerPushToken") return json(await misc.handleSaveWorkerPushToken(body));
    if (action === "testWorkerPush") return json(await misc.handleTestWorkerPush());
    if (action === "debugWorkerPush") return json(await misc.handleDebugWorkerPush());
    if (action === "getChargingBotEnabled") return json(await charging.handleGetChargingBotEnabled());
    if (action === "login" || action === "verifyLogin") return json(await handleLogin(body));
    if (action === "logout") return json(await handleLogout(body));
    if (action === "verifyPassword") return json(await verifyPassword(body));
    if (action === "sessionPing") {
      const ping = await verifyTokenSession(String(body.token || ""));
      if (!ping.ok) return json(ping);
      return json({ ok: true });
    }
    if (action === "getPerms") return json(await handleGetPerms(body));
    if (action === "saveMySignature") {
      let sigAuth = await verifyTokenSession(String(body.token || ""));
      if (!sigAuth.ok) return json(sigAuth);
      sigAuth = await enrichAuthRole(sigAuth as AuthOk);
      return json(await users.handleSaveMySignature(body, sigAuth as AuthOk));
    }
    if (action === "listHrSignatures") {
      let sigAuth = await verifyTokenSession(String(body.token || ""));
      if (!sigAuth.ok) return json(sigAuth);
      sigAuth = await enrichAuthRole(sigAuth as AuthOk);
      return json(await users.handleListHrSignatures(sigAuth as AuthOk));
    }
    if (action === "getSummary") return json(await misc.handleGetSummary(body));
    if (action === "getMyProfile") {
      let meAuth = await verifyTokenSession(String(body.token || ""));
      if (!meAuth.ok) return json(meAuth);
      meAuth = await enrichAuthRole(meAuth as AuthOk);
      const meCompany = pickCompany(body.company, (meAuth as AuthOk).companies);
      return json(await runWithCompany(meCompany, async () => {
        await hr.loadAccountCodes();
        return await hr.handleGetMyProfile(meAuth as AuthOk);
      }));
    }
    if (action === "getSignedUpload") {
      let upAuth = await verifyTokenSession(String(body.token || ""));
      if (!upAuth.ok) return json(upAuth);
      upAuth = await enrichAuthRole(upAuth as AuthOk);
      return json(await storage.handleGetSignedUpload(body, upAuth as AuthOk));
    }

    const adminUserActions: Record<string, number> = {
      listUsers: 1,
      createUser: 1,
      updateUser: 1,
      deleteUser: 1,
      listAccountSigs: 1,
      addAccountSig: 1,
      deleteAccountSig: 1,
      updateAccountSig: 1,
      importAccountSigs: 1,
      getE3CodeSuggestions: 1,
      saveE3EmpCodes: 1,
      getE2CodeSuggestions: 1,
      saveE2EmpCodes: 1,
    };
    if (adminUserActions[action]) {
      let adminAuth = await verifyTokenSession(String(body.token || ""));
      if (!adminAuth.ok) return json(adminAuth);
      adminAuth = await enrichAuthRole(adminAuth as AuthOk);
      const a = adminAuth as AuthOk;
      if (action === "listUsers") return json(await users.handleListUsers(a));
      if (action === "createUser") return json(await users.handleCreateUser(body, a));
      if (action === "updateUser") return json(await users.handleUpdateUser(body, a));
      if (action === "deleteUser") return json(await users.handleDeleteUser(body, a));
      if (action === "listAccountSigs") return json(await users.handleListAccountSigs(a));
      if (action === "addAccountSig") return json(await users.handleAddAccountSig(body, a));
      if (action === "deleteAccountSig") return json(await users.handleDeleteAccountSig(body, a));
      if (action === "updateAccountSig") return json(await users.handleUpdateAccountSig(body, a));
      if (action === "importAccountSigs") return json(await users.handleImportAccountSigs(body, a));
      if (action === "getE3CodeSuggestions") return json(await runWithCompany("E3", () => hr.handleGetE3CodeSuggestions(a)));
      if (action === "saveE3EmpCodes") return json(await runWithCompany("E3", () => hr.handleSaveE3EmpCodes(body, a)));
      if (action === "getE2CodeSuggestions") return json(await runWithCompany("E2", () => hr.handleGetEmpCodeSuggestions(a)));
      if (action === "saveE2EmpCodes") return json(await runWithCompany("E2", () => hr.handleSaveEmpCodes(body, a)));
    }

    const dtaskHandlers: Record<string, (b: Record<string, unknown>, a: AuthOk) => Promise<unknown>> = {
      getDtaskLocations: dtasks.handleGetDtaskLocations,
      getDtaskApartments: dtasks.handleGetDtaskApartments,
      addDtaskLocation: dtasks.handleAddDtaskLocation,
      getDtaskIssueTypes: dtasks.handleGetDtaskIssueTypes,
      getDtasks: dtasks.handleGetDtasks,
      getDtask: dtasks.handleGetDtask,
      createDtask: dtasks.handleCreateDtask,
      acceptDtask: dtasks.handleAcceptDtask,
      updateDtaskItem: dtasks.handleUpdateDtaskItem,
      completeDtask: dtasks.handleCompleteDtask,
      reopenDtask: dtasks.handleReopenDtask,
      cancelDtask: dtasks.handleCancelDtask,
      closeDtask: dtasks.handleCloseDtask,
      setDtaskRefundable: dtasks.handleSetDtaskRefundable,
      addDtaskVoice: dtasks.handleAddDtaskVoice,
      addDtaskNote: dtasks.handleAddDtaskNote,
      addDtaskPhoto: dtasks.handleAddDtaskPhoto,
    };
    if (dtaskHandlers[action]) {
      let dtAuth = await verifyTokenSession(String(body.token || ""));
      if (!dtAuth.ok) return json(dtAuth);
      dtAuth = await enrichAuthRole(dtAuth as AuthOk);
      return json(await dtaskHandlers[action](body, dtAuth as AuthOk));
    }

    const carparkHandlers: Record<string, (b: Record<string, unknown>, a: AuthOk) => Promise<unknown>> = {
      getCarparkApartments: carpark.handleGetCarparkApartments,
      saveCarparkApartment: carpark.handleSaveCarparkApartment,
      importCarparkApartments: carpark.handleImportCarparkApartments,
      lookupCarparkPlate: carpark.handleLookupCarparkPlate,
      addCarparkReport: carpark.handleAddCarparkReport,
      getCarparkReports: carpark.handleGetCarparkReports,
      resendCarparkWhatsApp: carpark.handleResendCarparkWhatsApp,
      linkCarparkReport: carpark.handleLinkCarparkReport,
      deleteCarparkReport: carpark.handleDeleteCarparkReport,
      getDeletedCarparkReports: carpark.handleGetDeletedCarparkReports,
      restoreCarparkReport: carpark.handleRestoreCarparkReport,
    };
    if (carparkHandlers[action]) {
      let cpAuth = await verifyTokenSession(String(body.token || ""));
      if (!cpAuth.ok) return json(cpAuth);
      cpAuth = await enrichAuthRole(cpAuth as AuthOk);
      return json(await carparkHandlers[action](body, cpAuth as AuthOk));
    }

    // HSE department: observations, incidents / alarms, monthly numbers. Access is checked in handlers_hse.ts.
    const hseHandlers: Record<string, (b: Record<string, unknown>, a: AuthOk) => Promise<unknown>> = {
      getHseData: hse.handleGetHseData,
      saveHseObservation: hse.handleSaveHseObservation,
      setHseObservationStatus: hse.handleSetHseObservationStatus,
      deleteHseObservation: hse.handleDeleteHseObservation,
      saveHseEvent: hse.handleSaveHseEvent,
      deleteHseEvent: hse.handleDeleteHseEvent,
      saveHseMonth: hse.handleSaveHseMonth,
    };
    if (hseHandlers[action]) {
      let hseAuth = await verifyTokenSession(String(body.token || ""));
      if (!hseAuth.ok) return json(hseAuth);
      hseAuth = await enrichAuthRole(hseAuth as AuthOk);
      return json(await hseHandlers[action](body, hseAuth as AuthOk));
    }

    // E3 Maintenance: technician checklists + tasks from the portal. Access is checked in handlers_e3m.ts.
    const e3mHandlers: Record<string, (b: Record<string, unknown>, a: AuthOk) => Promise<unknown>> = {
      getE3mSetup: e3m.handleGetE3mSetup,
      getE3mChecks: e3m.handleGetE3mChecks,
      saveE3mCheck: e3m.handleSaveE3mCheck,
      getE3mProblems: e3m.handleGetE3mProblems,
      setE3mProblemFixed: e3m.handleSetE3mProblemFixed,
      getE3mTasks: e3m.handleGetE3mTasks,
      createE3mTask: e3m.handleCreateE3mTask,
      completeE3mTask: e3m.handleCompleteE3mTask,
      setE3mTaskStatus: e3m.handleSetE3mTaskStatus,
      saveE3mPushToken: e3m.handleSaveE3mPushToken,
      deleteE3mCheck: e3m.handleDeleteE3mCheck,
      deleteE3mProblem: e3m.handleDeleteE3mProblem,
      getE3mBin: e3m.handleGetE3mBin,
      restoreE3mItem: e3m.handleRestoreE3mItem,
      purgeE3mItem: e3m.handlePurgeE3mItem,
    };
    if (e3mHandlers[action]) {
      let e3mAuth = await verifyTokenSession(String(body.token || ""));
      if (!e3mAuth.ok) return json(e3mAuth);
      e3mAuth = await enrichAuthRole(e3mAuth as AuthOk);
      return json(await e3mHandlers[action](body, e3mAuth as AuthOk));
    }

    // Corridor Penalties: report → CCTV → invoice. Access is checked in handlers_corridor.ts.
    const corridorHandlers: Record<string, (b: Record<string, unknown>, a: AuthOk) => Promise<unknown>> = {
      getCorridorPlaces: corridor.handleGetCorridorPlaces,
      getCorridorUpload: corridor.handleGetCorridorUpload,
      addCorridorCase: corridor.handleAddCorridorCase,
      getMyCorridorCases: corridor.handleGetMyCorridorCases,
      getCorridorCases: corridor.handleGetCorridorCases,
      getCorridorStats: corridor.handleGetCorridorStats,
      openCorridorCase: corridor.handleOpenCorridorCase,
      confirmCorridorCase: corridor.handleConfirmCorridorCase,
      noProofCorridorCase: corridor.handleNoProofCorridorCase,
      closeCorridorCase: corridor.handleCloseCorridorCase,
      deleteCorridorCase: corridor.handleDeleteCorridorCase,
      restoreCorridorCase: corridor.handleRestoreCorridorCase,
      saveCorridorPushToken: corridor.handleSaveCorridorPushToken,
    };
    if (corridorHandlers[action]) {
      let crAuth = await verifyTokenSession(String(body.token || ""));
      if (!crAuth.ok) return json(crAuth);
      crAuth = await enrichAuthRole(crAuth as AuthOk);
      return json(await corridorHandlers[action](body, crAuth as AuthOk));
    }

    const portalSyncHandlers: Record<string, (b: Record<string, unknown>, a: AuthOk) => Promise<unknown>> = {
      getPortalSyncRequests: portalSync.handleGetPortalSyncRequests,
      addPortalSyncRequest: portalSync.handleAddPortalSyncRequest,
      cancelPortalSyncRequest: portalSync.handleCancelPortalSyncRequest,
      getPortalSyncWork: portalSync.handleGetPortalSyncWork,
      updatePortalSyncRequest: portalSync.handleUpdatePortalSyncRequest,
    };
    if (portalSyncHandlers[action]) {
      let psAuth = await verifyTokenSession(String(body.token || ""));
      if (!psAuth.ok) return json(psAuth);
      psAuth = await enrichAuthRole(psAuth as AuthOk);
      return json(await portalSyncHandlers[action](body, psAuth as AuthOk));
    }

    const requiredDept = TRASH_ACTIONS[action] ? String(body.dept || "") : DEPT_BY_ACTION[action];
    if (!requiredDept) return json({ ok: false, error: "Unknown action" });

    const electricIssueActions: Record<string, number> = {
      addElectricIssue: 1, updateElectricIssue: 1, getElectricIssues: 1, markElectricFixed: 1,
      clearElectricIssues: 1, deleteElectricIssue: 1, assignElectricIssue: 1, markElectricNotDept: 1,
      restoreElectricIssue: 1, setElectricFixDelay: 1,
    };
    const civilIssueActions: Record<string, number> = {
      addCivilIssue: 1, updateCivilIssue: 1, getCivilIssues: 1, markCivilFixed: 1,
      clearCivilIssues: 1, deleteCivilIssue: 1, assignCivilIssue: 1, markCivilNotDept: 1,
      restoreCivilIssue: 1, setCivilFixDelay: 1,
    };

    let auth;
    if (action === "getWorkerLocations" || action === "reportWorkerLocation") {
      auth = await verifyToken(String(body.token || ""), "civil issue");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "civil department");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "electric issue");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "electrical department");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "cleaning");
    } else if (action === "getElectricWorkerReports" || action === "transferElectricIssueCompletion" || action === "listElectricWorkers") {
      auth = await verifyToken(String(body.token || ""), "electrical department");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "electric issue");
    } else if (
      action === "getCivilWorkerReports" ||
      action === "transferCivilIssueCompletion" ||
      action === "transferCivilWorkerReport"
    ) {
      auth = await verifyToken(String(body.token || ""), "civil department");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "civil issue");
    } else if (electricIssueActions[action]) {
      auth = await verifyToken(String(body.token || ""), "electric issue");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "electrical department");
    } else if (civilIssueActions[action]) {
      auth = await verifyToken(String(body.token || ""), "civil issue");
      if (!auth.ok) auth = await verifyToken(String(body.token || ""), "civil department");
    } else {
      auth = await verifyToken(String(body.token || ""), requiredDept);
    }
    if (!auth.ok) return json(auth);
    auth = await enrichAuthRole(auth as AuthOk);

    body.username = auth.username;
    body._authRole = String(auth.role || "").toLowerCase();
    body._authTrade = String(auth.trade || "").toLowerCase();

    if (body._authRole === "worker") {
      const workerBlocked: Record<string, number> = {
        addCivilIssue: 1, updateCivilIssue: 1, deleteCivilIssue: 1, clearCivilIssues: 1,
        assignCivilIssue: 1, markCivilNotDept: 1, restoreCivilIssue: 1, setCivilFixDelay: 1,
        getWorkerLocations: 1, addElectricIssue: 1, updateElectricIssue: 1, deleteElectricIssue: 1,
        clearElectricIssues: 1, assignElectricIssue: 1, markElectricNotDept: 1, restoreElectricIssue: 1,
        setElectricFixDelay: 1, deleteElectricWorkerReport: 1, deleteCivilWorkerReport: 1,
        addFireIssue: 1, updateFireIssue: 1, deleteFireIssue: 1, clearFireIssues: 1,
      };
      if (workerBlocked[action]) {
        return json({ ok: false, success: false, error: "not_allowed", message: "Not allowed for worker accounts." });
      }
    }
    if (isCleaningSupervisorRole(body._authRole)) {
      const blocked: Record<string, number> = {
        clearAll: 1, resetTasks: 1, getTrash: 1, restoreTrash: 1, purgeTrash: 1,
        deleteReport: 1, deleteTaskPhoto: 1, saveUiSettings: 1, sendCleaningReminder: 1,
      };
      if (blocked[action]) {
        return json({
          ok: false, success: false, error: "not_allowed",
          message: "Not allowed for cleaning supervisor accounts.",
        });
      }
    }
    if (
      action === "reportWorkerLocation" &&
      body._authRole !== "worker" &&
      !isCleaningSupervisorRole(body._authRole)
    ) {
      return json({
        ok: false, success: false, error: "not_allowed",
        message: "Only worker or cleaning supervisor accounts can report location.",
      });
    }
    if (action === "addElectricWorkerReport" || action === "updateElectricWorkerReportInvoice") {
      if (body._authRole !== "worker") {
        return json({ ok: false, success: false, error: "not_allowed", message: "Only electric workers can submit field reports." });
      }
      // Any worker account with Trade = electric (set in Admin users) can submit, plus the original team list.
      if (!isElectricWorkerId(String(body.username)) && body._authTrade !== "electric") {
        return json({ ok: false, success: false, error: "not_allowed", message: "This account is not an electric field worker." });
      }
    }
    if (action === "addCivilWorkerReport" || action === "updateCivilWorkerReportInvoice") {
      if (body._authRole !== "worker") {
        return json({ ok: false, success: false, error: "not_allowed", message: "Only civil workers can submit field reports." });
      }
      if (!isCivilWorkerId(String(body.username))) {
        return json({ ok: false, success: false, error: "not_allowed", message: "This account is not a civil field worker." });
      }
    }

    const adminOnly: Record<string, number> = {
      saveUiSettings: 1, clearElectricalJobs: 1, clearCivilJobs: 1, clearCivilIssues: 1,
      clearElectricIssues: 1, clearFireIssues: 1, clearAll: 1,
      clearWarehouseGins: 1,
      getTrash: 1, restoreTrash: 1, purgeTrash: 1,
    };
    if (adminOnly[action] && normalizeRole(auth.role) !== "admin") {
      const sheets = Array.isArray(body.sheets) ? body.sheets.map((s) => String(s)) : [];
      const chargingTrashOnly = TRASH_ACTIONS[action] && sheets.length === 1 && sheets[0] === "ChargingRequests";
      const binLvl = moduleLevel(auth.moduleAccess, "charging_bin");
      const chargingBinOk = chargingTrashOnly && (
        (action === "getTrash" && binLvl !== "none") ||
        ((action === "restoreTrash" || action === "purgeTrash") && binLvl === "write")
      );
      if (!chargingBinOk) {
        return json({ ok: false, success: false, error: "not_allowed", message: "Only an admin can do that." });
      }
      body._chargingBinOnly = true;
    }

    const a = auth as AuthOk;
    // Manager accounts with only "Warehouse → My team" may read their own team's Done notes, nothing else.
    if (String(requiredDept).toLowerCase() === "warehouse" && warehouse.warehouseTeamOnlyBlocked(action, a)) {
      return json({
        ok: false, success: false, error: "forbidden",
        message: "This account can only see its own team's Goods Issue Notes.",
      });
    }
    if (HR_ACTIONS[action]) {
      const company = pickCompany(body.company, a.companies);
      return await runWithCompany(company, async () => {
        const blocked = await hr.guardHrCompanyIds(body);
        if (blocked) return json(blocked);
        await hr.loadAccountCodes();
        return json(await HR_ACTIONS[action](body, a));
      });
    }
    switch (action) {
      case "saveReport": return json(await cleaning.handleSaveReport(body));
      case "getReports": return json(await cleaning.handleGetReports(body));
      case "deleteReport": return json(await cleaning.handleDeleteReport(body));
      case "saveTasks": return json(await cleaning.handleSaveTasks(body));
      case "getTasks": return json(await cleaning.handleGetTasks(body));
      case "setTask": return json(await cleaning.handleSetTask(body));
      case "resetTasks": return json(await cleaning.handleResetTasks(body));
      case "clearAll": return json(await cleaning.handleClearAll(body));
      case "getWeekCoverage": return json(await cleaning.handleGetWeekCoverage(body));
      case "markTaskWeek": return json(await cleaning.handleMarkTaskWeek(body));
      case "getRangeCoverage": return json(await cleaning.handleGetRangeCoverage(body));
      case "getTaskPhotos": return json(await cleaning.handleGetTaskPhotos(body));
      case "addTaskPhoto": return json(await cleaning.handleAddTaskPhoto(body));
      case "addTaskPhotos": return json(await cleaning.handleAddTaskPhotos(body));
      case "deleteTaskPhoto": return json(await cleaning.handleDeleteTaskPhoto(body));
      case "logTask": return json(await cleaning.handleLogTask(body));
      case "getTaskLog": return json(await cleaning.handleGetTaskLog(body));
      case "sendCleaningReminder": return json(await misc.handleSendCleaningReminder(body));
      case "notifyCleaningWeekUnlock": return json(await misc.handleNotifyCleaningWeekUnlock());
      case "getUiSettings": return json(await misc.handleGetUiSettings());
      case "saveUiSettings": return json(await misc.handleSaveUiSettings(body));

      case "addCivilIssue": return json(await issues.handleAddIssue(body, "civil_issues"));
      case "updateCivilIssue": return json(await issues.handleUpdateIssue(body, "civil_issues"));
      case "getCivilIssues": return json(await issues.handleGetIssues(body, "civil_issues", a));
      case "assignCivilIssue": return json(await issues.handleAssignCivilIssue(body, a));
      case "markCivilNotDept": return json(await issues.handleRouteCivilNotDept(body, a));
      case "restoreCivilIssue": return json(await issues.handleRestoreCivilIssue(body, a));
      case "setCivilFixDelay": return json(await issues.handleSetCivilFixDelay(body, a));
      case "markCivilWhatsAppSent": return json(await issues.handleMarkCivilWhatsAppSent(body, a));
      case "reportWorkerLocation": return json(await misc.handleReportWorkerLocation(body, a));
      case "getWorkerLocations": return json(await misc.handleGetWorkerLocations(body, a));
      case "markCivilFixed": return json(await issues.handleMarkFixed(body, "civil_issues", a));
      case "clearCivilIssues": return json(await issues.handleClearIssues(body, "civil_issues"));
      case "deleteCivilIssue": return json(await issues.handleDeleteIssue(body, "civil_issues"));

      case "addElectricIssue": return json(await issues.handleAddIssue(body, "electric_issues"));
      case "updateElectricIssue": return json(await issues.handleUpdateIssue(body, "electric_issues"));
      case "getElectricIssues": return json(await issues.handleGetIssues(body, "electric_issues", a));
      case "assignElectricIssue": return json(await issues.handleAssignElectricIssue(body, a));
      case "markElectricNotDept": return json(await issues.handleRouteElectricNotDept(body, a));
      case "restoreElectricIssue": return json(await issues.handleRestoreElectricIssue(body, a));
      case "setElectricFixDelay": return json(await issues.handleSetElectricFixDelay(body, a));
      case "markElectricWhatsAppSent": return json(await issues.handleMarkElectricWhatsAppSent(body, a));
      case "markElectricFixed": return json(await issues.handleMarkFixed(body, "electric_issues", a));
      case "clearElectricIssues": return json(await issues.handleClearIssues(body, "electric_issues"));
      case "deleteElectricIssue": return json(await issues.handleDeleteIssue(body, "electric_issues"));

      case "addFireIssue": return json(await issues.handleAddIssue(body, "fire_issues"));
      case "updateFireIssue": return json(await issues.handleUpdateIssue(body, "fire_issues"));
      case "getFireIssues": return json(await issues.handleGetIssues(body, "fire_issues"));
      case "markFireWhatsAppSent": return json(await issues.handleMarkFireWhatsAppSent(body, a));
      case "markFireFixed": return json(await issues.handleMarkFixed(body, "fire_issues", a));
      case "clearFireIssues": return json(await issues.handleClearIssues(body, "fire_issues"));
      case "deleteFireIssue": return json(await issues.handleDeleteIssue(body, "fire_issues"));

      case "addElectricalJob": return json(await jobs.handleAddElectricalJob(body));
      case "getElectricalJobs": return json(await jobs.handleGetElectricalJobs(body));
      case "updateElectricalJob": return json(await jobs.handleUpdateElectricalJob(body));
      case "deleteElectricalJob": return json(await jobs.handleDeleteElectricalJob(body));
      case "clearElectricalJobs": return json(await jobs.handleClearElectricalJobs(body));
      case "getElectricalMinus": return json(await minus.handleGetElectricalMinus());
      case "addElectricalMinus": return json(await minus.handleAddElectricalMinus(body, a));
      case "deleteElectricalMinus": return json(await minus.handleDeleteElectricalMinus(body));
      case "getElectricalSummary": return json(await jobs.handleGetElectricalSummary(body));
      case "saveElectricalSummary": return json(await jobs.handleSaveElectricalSummary(body));
      case "getElectricWorkerReports": return json(await jobs.handleGetElectricWorkerReports(body, a));
      case "listElectricWorkers": return json(await jobs.handleListElectricWorkers());
      case "addElectricWorkerReport": return json(await jobs.handleAddElectricWorkerReport(body, a));
      case "updateElectricWorkerReportInvoice": return json(await jobs.handleUpdateElectricWorkerReportInvoice(body, a));
      case "deleteElectricWorkerReport": return json(await jobs.handleDeleteElectricWorkerReport(body, a));
      case "transferElectricWorkerReport": return json(await jobs.handleTransferElectricWorkerReport(body, a));
      case "transferElectricIssueCompletion": return json(await jobs.handleTransferElectricIssueCompletion(body, a));
      case "transferCivilIssueCompletion": return json(await jobs.handleTransferCivilIssueCompletion(body, a));
      case "getCivilWorkerReports": return json(await jobs.handleGetCivilWorkerReports(body, a));
      case "addCivilWorkerReport": return json(await jobs.handleAddCivilWorkerReport(body, a));
      case "updateCivilWorkerReportInvoice": return json(await jobs.handleUpdateCivilWorkerReportInvoice(body, a));
      case "deleteCivilWorkerReport": return json(await jobs.handleDeleteCivilWorkerReport(body, a));
      case "transferCivilWorkerReport": return json(await jobs.handleTransferCivilWorkerReport(body, a));

      case "addCivilJob": return json(await jobs.handleAddCivilJob(body));
      case "getCivilJobs": return json(await jobs.handleGetCivilJobs(body));
      case "updateCivilJob": return json(await jobs.handleUpdateCivilJob(body));
      case "deleteCivilJob": return json(await jobs.handleDeleteCivilJob(body));
      case "clearCivilJobs": return json(await jobs.handleClearCivilJobs(body));
      case "getCivilSummary": return json(await jobs.handleGetCivilSummary(body));
      case "saveCivilSummary": return json(await jobs.handleSaveCivilSummary(body));

      case "getAsaasItems": return json(await misc.handleGetAsaasItems());
      case "addAsaasItem": return json(await misc.handleAddAsaasItem(body, a));
      case "updateAsaasItem": return json(await misc.handleUpdateAsaasItem(body, a));
      case "markAsaasReturned": return json(await misc.handleMarkAsaasReturned(body, a));
      case "deleteAsaasItem": return json(await misc.handleDeleteAsaasItem(body));
      case "clearAsaasItems": return json(await misc.handleClearAsaasItems());
      case "getAsaasLeaveRequests": return json(await asaasLeave.handleGetAsaasLeaveRequests(body, a));
      case "getAsaasLeaveRequest": return json(await asaasLeave.handleGetAsaasLeaveRequest(body));
      case "confirmAsaasLeaveRequest": return json(await asaasLeave.handleConfirmAsaasLeaveRequest(body, a));
      case "signAsaasLeaveRequest": return json(await asaasLeave.handleSignAsaasLeaveRequest(body, a));
      case "rejectAsaasLeaveRequest": return json(await asaasLeave.handleRejectAsaasLeaveRequest(body, a));
      case "getAsaasLeaveTrash": return json(await asaasLeave.handleGetAsaasLeaveTrash(body, a));
      case "restoreAsaasLeaveTrash": return json(await asaasLeave.handleRestoreAsaasLeaveTrash(body, a));
      case "purgeAsaasLeaveTrash": return json(await asaasLeave.handlePurgeAsaasLeaveTrash(body, a));
      case "fileAsaasLeaveRequests": return json(await asaasLeave.handleFileAsaasLeaveRequests(body, a));
      case "saveAsaasLeaveRequest": return json(await asaasLeave.handleSaveAsaasLeaveRequest(body, a));
      case "deleteAsaasLeaveRequest": return json(await asaasLeave.handleDeleteAsaasLeaveRequest(body, a));

      case "getApplicationChecks": return json(await misc.handleGetApplicationChecks(body));
      case "getApplicationCheckMeta": return json(await misc.handleGetApplicationCheckMeta());
      case "getApplicationCheckDetail": return json(await misc.handleGetApplicationCheckDetail(body));
      case "getApplicationPendingDaily": return json(await misc.handleGetApplicationPendingDaily(body));
      case "getApplicationIssues": return json(await misc.handleGetApplicationIssues(body));
      case "addApplicationIssue": return json(await misc.handleAddApplicationIssue(body, a));
      case "markApplicationIssueFixed": return json(await misc.handleMarkApplicationIssueFixed(body, a));
      case "markApplicationIssueSeen": return json(await misc.handleMarkApplicationIssueSeen(body, a));
      case "deleteApplicationIssue": return json(await misc.handleDeleteApplicationIssue(body, a));
      case "clearApplicationIssues": return json(await misc.handleClearApplicationIssues(body, a));
      case "updateApplicationCheck": return json(await misc.handleUpdateApplicationCheck(body, a));
      case "importApplicationChecks": return json(await misc.handleImportApplicationChecks(body, a));
      case "clearApplicationChecks": return json(await misc.handleClearApplicationChecks(body, a));

      case "getUpsChecks": return json(await ups.handleGetUpsChecks(body));
      case "getUpsCheckDetail": return json(await ups.handleGetUpsCheckDetail(body));
      case "getUpsHistory": return json(await ups.handleGetUpsHistory(body));
      case "updateUpsCheck": return json(await ups.handleUpdateUpsCheck(body, a));
      case "saveUpsInspection": return json(await ups.handleSaveUpsInspection(body, a));
      case "addUpsCheck": return json(await ups.handleAddUpsCheck(body, a));
      case "deleteUpsCheck": return json(await ups.handleDeleteUpsCheck(body, a));
      case "importUpsChecks": return json(await ups.handleImportUpsChecks(body, a));
      case "clearUpsChecks": return json(await ups.handleClearUpsChecks(body, a));

      case "getWarehouseGins": return json(await warehouse.handleGetWarehouseGins(body, a));
      case "getWarehouseTeam": return json(await warehouse.handleGetWarehouseTeam(body, a));
      case "saveWarehouseRequesterNames": return json(await warehouse.handleSaveWarehouseRequesterNames(body, a));
      case "setWarehouseGinRequester": return json(await warehouse.handleSetWarehouseGinRequester(body, a));
      case "saveWarehouseGin": return json(await warehouse.handleSaveWarehouseGin(body, a));
      case "deleteWarehouseGin": return json(await warehouse.handleDeleteWarehouseGin(body, a));
      case "getWarehouseTrash": return json(await warehouse.handleGetWarehouseTrash(body, a));
      case "restoreWarehouseTrash": return json(await warehouse.handleRestoreWarehouseTrash(body, a));
      case "purgeWarehouseTrash": return json(await warehouse.handlePurgeWarehouseTrash(body, a));
      case "clearWarehouseGins": return json(await warehouse.handleClearWarehouseGins(body, a));
      case "markWarehouseGinDone": return json(await warehouse.handleMarkWarehouseGinDone(body, a));
      case "markWarehouseSapDone": return json(await warehouse.handleMarkWarehouseSapDone(body, a));
      case "reopenWarehouseGin": return json(await warehouse.handleReopenWarehouseGin(body, a));
      case "closeWarehouseGin": return json(await warehouse.handleCloseWarehouseGin(body, a));
      case "assignWarehouseGin": return json(await warehouse.handleAssignWarehouseGin(body, a));
      case "listWarehouseAssignees": return json(await warehouse.handleListWarehouseAssignees(body, a));
      case "saveWarehouseGinReceivedSig": return json(await warehouse.handleSaveWarehouseGinReceivedSig(body, a));
      case "getWarehouseLayout": return json(await warehouse.handleGetWarehouseLayout(body));
      case "saveWarehouseLayout": return json(await warehouse.handleSaveWarehouseLayout(body, a));
      case "getWarehouseSignatures": return json(await warehouse.handleGetWarehouseSignatures(body));
      case "saveWarehouseSignatures": return json(await warehouse.handleSaveWarehouseSignatures(body, a));
      case "getWarehouseInvoices": return json(await warehouse.handleGetWarehouseInvoices(body, a));
      case "saveWarehouseInvoice": return json(await warehouse.handleSaveWarehouseInvoice(body, a));
      case "deleteWarehouseInvoice": return json(await warehouse.handleDeleteWarehouseInvoice(body, a));
      case "getWarehouseInvoiceBooks": return json(await warehouse.handleGetWarehouseInvoiceBooks(body, a));
      case "getWarehouseApartments": return json(await warehouse.handleGetWarehouseApartments(body, a));
      case "saveWarehouseInvoiceBooks": return json(await warehouse.handleSaveWarehouseInvoiceBooks(body, a));


      case "getChargingRequests": return json(await charging.handleGetChargingRequests(body, a));
      case "getChargingRetryQueue": return json(await charging.handleGetChargingRetryQueue(body, a));
      case "getChargingBotStatus": return json(await charging.handleGetChargingBotStatus(body, a));
      case "setChargingBotEnabled": return json(await charging.handleSetChargingBotEnabled(body, a));
      case "saveChargingRequest": return json(await charging.handleSaveChargingRequest(body, a));
      case "requestChargingRetry": return json(await charging.handleRequestChargingRetry(body, a));
      case "markChargingManual": return json(await charging.handleMarkChargingManual(body, a));
      case "deleteChargingRequest": return json(await charging.handleDeleteChargingRequest(body, a));
      case "clearChargingRequests": return json(await charging.handleClearChargingRequests(body, a));

      case "getTrash": return json(await misc.handleGetTrash(body));
      case "restoreTrash": return json(await misc.handleRestoreTrash(body));
      case "purgeTrash": return json(await misc.handlePurgeTrash(body));

      default:
        return json({ ok: false, error: "Unhandled action" });
    }
  } catch (err) {
    const message = errorText(err);
    console.error("empire-api error:", message);
    return json({ ok: false, error: message });
  }
}

/** Supabase errors are plain objects, not Error, so String() gives "[object Object]". */
function errorText(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === "object") {
    const e = err as Record<string, unknown>;
    const parts = [e.message, e.details, e.hint].map((v) => String(v || "").trim()).filter(Boolean);
    const code = String(e.code || "").trim();
    if (parts.length) return parts.join(" — ") + (code ? " (" + code + ")" : "");
    try { return JSON.stringify(err); } catch (_) { /* fall through */ }
  }
  return String(err);
}

// keep verifyTokenSession available for summary
void verifyTokenSession;
void normalizeWorkerId;
