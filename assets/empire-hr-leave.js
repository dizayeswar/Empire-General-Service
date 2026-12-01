/* HR Department — leave request HR-F-06 */

var HR_DEPT = 'hr';
var HR_LEAVE_TYPES = [
  { id: 'Lateness', label: 'Lateness' },
  { id: 'Annual Leave', label: 'Annual leave' },
  { id: 'Sick leave', label: 'Sick leave' },
  { id: 'Unpaid Leave', label: 'Unpaid Leave' },
  { id: 'Bereavement', label: 'Bereavement' },
  { id: 'Marriage Leave', label: 'Marriage Leave' },
  { id: 'Other', label: 'Other' }
];
var HR_ENTITLE_KEYS = [
  { key: 'lateness', label: 'Lateness', type: 'Lateness' },
  { key: 'annual', label: 'Annual Leave', type: 'Annual Leave' },
  { key: 'sick', label: 'Sick leave', type: 'Sick leave' },
  { key: 'unpaid', label: 'Unpaid Leave', type: 'Unpaid Leave' },
  { key: 'bereavement', label: 'Bereavement', type: 'Bereavement' },
  { key: 'marriage', label: 'Marriage Leave', type: 'Marriage Leave' },
  { key: 'other', label: 'Other', type: 'Other' }
];
function hrT(key, fallback, params) {
  if (typeof hrFieldT === 'function') return hrFieldT(key, fallback, params);
  if (typeof fallback === 'function') return fallback(params || {});
  return fallback != null ? String(fallback) : String(key || '');
}
function hrStatusText_(st) {
  return hrT('st_' + String(st || ''), HR_STATUS_LABEL[st] || st || '');
}
function hrLeaveTypeText_(id) {
  var map = {
    'Lateness': 'typeLateness',
    'Annual Leave': 'typeAnnual',
    'Sick leave': 'typeSick',
    'Unpaid Leave': 'typeUnpaid',
    'Bereavement': 'typeBereavement',
    'Marriage Leave': 'typeMarriage',
    'Other': 'typeOther'
  };
  var key = map[String(id || '')];
  return key ? hrT(key, id) : (id || '—');
}
function hrToggleTheme_() {
  if (typeof toggleTheme === 'function') toggleTheme();
  if (typeof hrApplyFieldLang === 'function') hrApplyFieldLang();
}
var HR_STATUS_LABEL = {
  submitted: 'Submitted',
  pending_line: 'Pending line manager',
  line_approved: 'Line manager approved',
  pending_director: 'Pending Director',
  director_approved: 'Completed',
  completed: 'Completed',
  processed: 'Completed',
  rejected: 'Rejected'
};
var HR_STAGES = [
  { id: 'inbox', label: 'Leave requests' },
  { id: 'pending_director', label: 'Pending Director' },
  { id: 'completed', label: 'Completed' },
  { id: 'rejected', label: 'Rejected' }
];
var HR_ARCHIVE_SECTIONS = [
  { id: 'annual', label: 'Annual leave' },
  { id: 'bereavement', label: 'Bereavement' },
  { id: 'lateness', label: 'Lateness vacations' },
  { id: 'marriage', label: 'Marriage leave' },
  { id: 'sick', label: 'Sick leave' },
  { id: 'unpaid', label: 'Unpaid' },
  { id: 'other', label: 'Others' }
];
var HR_ARCHIVE_ALL = { id: 'all', label: '(all)' };
var HR_SAVED_PAGE_COUNT = 28;

var _hrRows = [];
var _hrSaving = false;
var _hrCanWrite = true;
var _hrListEditing = false;
var _hrReturnTab = 'list';
var _hrSigs = { emp: '', line: '', director: '', hr: '' };
var _hrScan = { url: '', directorSig: '', x: 0.695, y: 0.402, w: 0.175, h: 0.036 };
var _hrScanDrag = null;
var _hrPaperTemplate = null;
var _hrPapersReady = false;
var _hrSelectMode = false;
var _hrSelected = {};
var _hrBulkBusy = false;
var _hrDoneSelectMode = false;
var _hrDoneSelected = {};
var _hrConfirmedSelectMode = false;
var _hrConfirmedSelected = {};
var _hrArchiveSection = '';
var _hrArchiveSelectMode = false;
var _hrArchiveSelected = {};
var _hrFileBusy = false;

function hrSelectedIds_() {
  return Object.keys(_hrSelected).filter(function (id) { return !!_hrSelected[id]; });
}

function hrToggleSelectMode_(on) {
  if (_hrBulkBusy) return;
  _hrSelectMode = on === undefined ? !_hrSelectMode : !!on;
  if (!_hrSelectMode) _hrSelected = {};
  hrRenderTable_();
}

function hrToggleRowSelect_(id, ev) {
  if (ev) ev.stopPropagation();
  if (_hrBulkBusy) return;
  id = String(id || '');
  if (!id) return;
  if (_hrSelected[id]) delete _hrSelected[id];
  else _hrSelected[id] = true;
  var box = document.getElementById('hrSel-' + id);
  if (box) box.checked = !!_hrSelected[id];
  var row = box && box.closest('tr');
  if (row) row.classList.toggle('hr-row-selected', !!_hrSelected[id]);
  var n = hrSelectedIds_().length;
  var count = document.getElementById('hrSelectCount');
  if (count) count.textContent = n ? n + ' selected' : 'Select papers';
  var boxes = document.querySelectorAll('input[data-hr-sel]');
  var allPicked = boxes.length > 0 && n === boxes.length;
  var all = document.getElementById('hrSelAll');
  if (all) all.checked = allPicked;
  var top = document.getElementById('hrSelAllTop');
  if (top) top.checked = allPicked;
}

function hrSelectableStage_() {
  if (hrIsDirectorOnly_()) return 'pending_director';
  if (hrIsLineOnly_()) return 'pending_line';
  return 'inbox';
}

function hrUsesPaperList_() {
  return hrIsDirectorOnly_() || hrIsLineOnly_() || hrIsEmployeeOnly_();
}

function hrCanSelectRow_(r) {
  var stage = hrStageOf_(r);
  if (hrIsEmployeeOnly_()) return hrCanEmpStampRow_(r);
  if (hrIsDirectorOnly_()) return stage === 'pending_director';
  if (hrLineCanSign_(r)) return true;
  if (hrDualEmpLine_() && hrCanWrite_() && stage === 'inbox') return true;
  if (hrIsLineOnly_()) return false;
  return hrCanWrite_() && stage === 'inbox';
}

function hrSelectAllVisible_(ev) {
  if (_hrBulkBusy) return;
  var on = !!(ev && ev.target && ev.target.checked);
  _hrSelected = {};
  if (on) {
    (hrUsesPaperList_() ? hrPaperList_() : hrFiltered_()).forEach(function (r) {
      if (hrCanSelectRow_(r)) _hrSelected[String(r.id)] = true;
    });
  }
  hrRenderTable_();
}

/* Top "Select all" box: turns on Select and picks every paper you can sign, or clears them. */
function hrSelectAllTop_(ev) {
  if (_hrBulkBusy) return;
  var on = !!(ev && ev.target && ev.target.checked);
  _hrSelected = {};
  if (on) {
    _hrSelectMode = true;
    (hrUsesPaperList_() ? hrPaperList_() : hrFiltered_()).forEach(function (r) {
      if (hrCanSelectRow_(r)) _hrSelected[String(r.id)] = true;
    });
  }
  hrRenderTable_();
}

function hrDoneSelectedIds_() {
  return Object.keys(_hrDoneSelected).filter(function (id) { return !!_hrDoneSelected[id]; });
}

function hrCompletedRows_() {
  return (_hrRows || []).filter(function (r) { return hrStageOf_(r) === 'completed'; });
}

function hrArchiveKey_(row) {
  var a = row && row.entitlements && row.entitlements.__archive;
  return String(a || '').trim().toLowerCase();
}

function hrFiledOn_(row) {
  var ents = row && row.entitlements;
  var stored = String((ents && ents.__filedOn) || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(stored)) return stored;
  var updated = String((row && row.updatedAt) || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(updated)) return updated;
  return '';
}

function hrFiledDaySummary_(rows) {
  var counts = {};
  (rows || []).forEach(function (r) {
    var day = hrFiledOn_(r);
    if (!day) return;
    counts[day] = (counts[day] || 0) + 1;
  });
  var today = hrToday_();
  return Object.keys(counts).sort().reverse().map(function (day) {
    var n = counts[day];
    var when = (day === today ? 'Today, ' : '') + hrFmtDate_(day);
    return when + ' — ' + n + ' moved here';
  }).join('<br>');
}

function hrArchiveMeta_(id) {
  id = String(id || '').trim().toLowerCase();
  if (id === 'all') return HR_ARCHIVE_ALL;
  return HR_ARCHIVE_SECTIONS.find(function (t) { return t.id === id; }) || null;
}

function hrMatchNameOrId_(row, q) {
  q = String(q || '').trim().toLowerCase();
  if (!q) return true;
  var name = String((row && row.empName) || '').toLowerCase();
  var code = String((row && row.empCode) || '').toLowerCase();
  return name.indexOf(q) !== -1 || code.indexOf(q) !== -1;
}

function hrUnfiledCompletedRows_() {
  return hrCompletedRows_().filter(function (r) { return !hrArchiveKey_(r); });
}

function hrFiledRows_(key) {
  key = String(key || '').trim().toLowerCase();
  if (key === 'all') {
    return hrCompletedRows_().filter(function (r) { return !!hrArchiveKey_(r); });
  }
  return hrCompletedRows_().filter(function (r) { return hrArchiveKey_(r) === key; });
}

function hrArchiveVisibleRows_() {
  return hrFiledRows_(_hrArchiveSection).filter(function (r) {
    return hrMatchNameOrId_(r, hrVal_('hrArchiveSearch'));
  });
}

function hrDoneVisibleCompleted_() {
  return hrUnfiledCompletedRows_().filter(function (r) {
    return hrMatchNameOrId_(r, hrVal_('hrDoneSearch'));
  });
}

function hrDoneVisibleRejected_() {
  return (_hrRows || []).filter(function (r) {
    return hrStageOf_(r) === 'rejected' && hrMatchNameOrId_(r, hrVal_('hrDoneSearch'));
  });
}

function hrArchiveSelectedIds_() {
  return Object.keys(_hrArchiveSelected).filter(function (id) { return !!_hrArchiveSelected[id]; });
}

function hrToggleDoneSelectMode_(on) {
  _hrDoneSelectMode = on === undefined ? !_hrDoneSelectMode : !!on;
  if (!_hrDoneSelectMode) _hrDoneSelected = {};
  hrRenderDoneTable_();
}

function hrToggleDoneRowSelect_(id, ev) {
  if (ev) ev.stopPropagation();
  id = String(id || '');
  if (!id) return;
  if (_hrDoneSelected[id]) delete _hrDoneSelected[id];
  else _hrDoneSelected[id] = true;
  var box = document.getElementById('hrDoneSel-' + id);
  if (box) box.checked = !!_hrDoneSelected[id];
  var row = box && box.closest('tr');
  if (row) row.classList.toggle('hr-row-selected', !!_hrDoneSelected[id]);
  var n = hrDoneSelectedIds_().length;
  var count = document.getElementById('hrDoneSelectCount');
  if (count) count.textContent = n ? n + ' selected' : 'Select papers';
  var all = document.getElementById('hrDoneSelAll');
  if (all) {
    var boxes = document.querySelectorAll('input[data-hr-done-sel]');
    all.checked = boxes.length > 0 && n === boxes.length;
  }
}

function hrSelectAllDone_(ev) {
  var on = !!(ev && ev.target && ev.target.checked);
  _hrDoneSelected = {};
  if (on) {
    hrDoneVisibleCompleted_().forEach(function (r) { _hrDoneSelected[String(r.id)] = true; });
  }
  hrRenderDoneTable_();
}

function hrConfirmedSelectedIds_() {
  return Object.keys(_hrConfirmedSelected).filter(function (id) { return !!_hrConfirmedSelected[id]; });
}

function hrToggleConfirmedSelectMode_(on) {
  _hrConfirmedSelectMode = on === undefined ? !_hrConfirmedSelectMode : !!on;
  if (!_hrConfirmedSelectMode) _hrConfirmedSelected = {};
  hrRenderConfirmedTable_();
}

function hrToggleConfirmedRowSelect_(id, ev) {
  if (ev) ev.stopPropagation();
  id = String(id || '');
  if (!id) return;
  if (_hrConfirmedSelected[id]) delete _hrConfirmedSelected[id];
  else _hrConfirmedSelected[id] = true;
  var box = document.getElementById('hrConfirmedSel-' + id);
  if (box) box.checked = !!_hrConfirmedSelected[id];
  var row = box && box.closest('tr');
  if (row) row.classList.toggle('hr-row-selected', !!_hrConfirmedSelected[id]);
  var n = hrConfirmedSelectedIds_().length;
  var count = document.getElementById('hrConfirmedSelectCount');
  if (count) count.textContent = n ? n + ' selected' : 'Select papers';
  var all = document.getElementById('hrConfirmedSelAll');
  if (all) {
    var boxes = document.querySelectorAll('input[data-hr-confirmed-sel]');
    all.checked = boxes.length > 0 && n === boxes.length;
  }
}

function hrSelectAllConfirmed_(ev) {
  var on = !!(ev && ev.target && ev.target.checked);
  _hrConfirmedSelected = {};
  if (on) {
    hrCompletedRows_().forEach(function (r) { _hrConfirmedSelected[String(r.id)] = true; });
  }
  hrRenderConfirmedTable_();
}

function hrToggleArchiveSelectMode_(on) {
  _hrArchiveSelectMode = on === undefined ? !_hrArchiveSelectMode : !!on;
  if (!_hrArchiveSelectMode) _hrArchiveSelected = {};
  hrRenderArchiveTable_();
}

function hrToggleArchiveRowSelect_(id, ev) {
  if (ev) ev.stopPropagation();
  id = String(id || '');
  if (!id) return;
  if (_hrArchiveSelected[id]) delete _hrArchiveSelected[id];
  else _hrArchiveSelected[id] = true;
  var box = document.getElementById('hrArchiveSel-' + id);
  if (box) box.checked = !!_hrArchiveSelected[id];
  var row = box && box.closest('tr');
  if (row) row.classList.toggle('hr-row-selected', !!_hrArchiveSelected[id]);
  var n = hrArchiveSelectedIds_().length;
  var count = document.getElementById('hrArchiveSelectCount');
  if (count) count.textContent = n ? n + ' selected' : 'Select papers';
  var all = document.getElementById('hrArchiveSelAll');
  if (all) {
    var boxes = document.querySelectorAll('input[data-hr-archive-sel]');
    all.checked = boxes.length > 0 && n === boxes.length;
  }
}

function hrSelectAllArchive_(ev) {
  var on = !!(ev && ev.target && ev.target.checked);
  _hrArchiveSelected = {};
  if (on) {
    hrArchiveVisibleRows_().forEach(function (r) { _hrArchiveSelected[String(r.id)] = true; });
  }
  hrRenderArchiveTable_();
}

function hrWaitImages_(root, cb) {
  var finished = false;
  var finish = function () {
    if (finished) return;
    finished = true;
    cb();
  };
  var imgs = root ? root.querySelectorAll('img') : [];
  var left = imgs.length;
  if (!left) {
    finish();
    return;
  }
  var tick = function () {
    left--;
    if (left <= 0) finish();
  };
  for (var i = 0; i < imgs.length; i++) {
    if (imgs[i].complete) tick();
    else {
      imgs[i].addEventListener('load', tick);
      imgs[i].addEventListener('error', tick);
    }
  }
  setTimeout(finish, 5000);
}

function hrBatchScanPage_(row) {
  var scan = hrRowScan_(row);
  if (!scan || !scan.url) return hrBatchFormPage_(row, 0);
  var page = document.createElement('div');
  page.className = 'hr-batch-page hr-batch-scan-page';
  var stage = document.createElement('div');
  stage.className = 'hr-scan-stage';
  var img = document.createElement('img');
  img.className = 'hr-batch-scan-img';
  img.alt = row.empName || 'Scanned leave form';
  img.src = hrScanSrc_(scan.url);
  stage.appendChild(img);
  hrMountDirSig_(stage, scan, row);
  page.appendChild(stage);
  return page;
}

function hrBatchFormPage_(row, i) {
  var page = document.createElement('div');
  page.className = 'hr-batch-page';
  var clone = hrMakePaperClone_('hr-batch-' + i + '-' + String(row.id || '').replace(/[^a-zA-Z0-9_-]/g, ''), row.leaveType);
  if (clone) {
    hrFillPaperClone_(clone, row);
    page.appendChild(hrBakePrintClone_(clone));
  }
  return page;
}

function hrClearBatchPrint_() {
  document.body.classList.remove('hr-print-batch');
  var host = document.getElementById('hrBatchPrint');
  if (host) {
    host.innerHTML = '';
    host.hidden = true;
    host.style.cssText = '';
  }
}

function hrPrintRowsByIds_(ids, emptyMsg) {
  ids = ids || [];
  if (!ids.length) {
    alert(emptyMsg || 'Select at least one paper first.');
    return;
  }
  Promise.all(ids.map(function (id) { return hrEnsureFullRow_(id); })).then(function () {
  var rows = ids.map(function (id) {
    return _hrRows.find(function (r) { return String(r.id) === String(id); });
  }).filter(Boolean);
  if (!rows.length) {
    alert(emptyMsg || 'Select at least one paper first.');
    return;
  }
  hrPickPrintMode_().then(function (mode) {
    if (!mode) return;
    hrSnapshotPaperTemplate_();
    var wrap = document.createElement('div');
    rows.forEach(function (row, i) {
      hrRepairRowScan_(row);
      var scan = hrRowScan_(row);
      wrap.appendChild(scan && scan.url ? hrBatchScanPage_(row) : hrBatchFormPage_(row, i));
    });
    hrMsg_('Preparing ' + rows.length + ' paper' + (rows.length === 1 ? '' : 's') + '…', true);
    if (mode === 'print') hrPrintViaPage_(wrap);
    else hrRunPrintFrame_(wrap.innerHTML, rows.length === 1 ? 'Leave Request' : 'Leave Requests', mode);
  });
  });
}

function hrPrintCompletedByIds_(ids, emptyMsg) {
  hrPrintRowsByIds_(ids, emptyMsg);
}

function hrPdfPageUrl_(n) {
  return 'assets/hr-vacation-pages/page-' + (n < 10 ? '0' : '') + n + '.jpg?v=2026-09-06-28';
}

/* 2026-11-30: the 28 scans are no longer public files. The address above stays as the paper's saved
 * name (rows keep it); the picture itself comes from a private link the server gives after login. */
var _hrVacSigned = {};
var _hrVacSignedAt = 0;

function hrLoadVacScanUrls_() {
  if (_hrVacSignedAt && Date.now() - _hrVacSignedAt < 6 * 3600 * 1000) return Promise.resolve();
  if (typeof fetchJSONRetry !== 'function') return Promise.resolve();
  return fetchJSONRetry({ action: 'getHrVacScanUrls', token: hrToken_() }, 1, 30000).then(function (d) {
    if (d && d.ok !== false && d.urls) {
      _hrVacSigned = d.urls;
      _hrVacSignedAt = Date.now();
    }
  }).catch(function () { /* scans show empty until the next refresh */ });
}

function hrScanSrc_(url) {
  var s = String(url || '');
  var m = s.match(/hr-vacation-pages\/page-(\d+)/i);
  if (!m) return s;
  return _hrVacSigned[String(parseInt(m[1], 10))] || '';
}

function hrVac2Id_(n) {
  return 'egs-vac2-' + (n < 10 ? '0' : '') + n;
}

function hrVac2Num_(id) {
  var m = String(id || '').match(/^egs-vac2-(\d+)$/);
  return m ? parseInt(m[1], 10) : 0;
}

/* Per-page Director cell on Annual leave scans (page-01…28). Crops differ. */
var HR_VAC2_DIR_MEDIAN = { x: 0.7053, y: 0.4409, w: 0.1633, h: 0.027 };
var HR_VAC2_DIR_BOX = {
  1: { x: 0.7053, y: 0.4409, w: 0.1633, h: 0.027 },
  2: { x: 0.7017, y: 0.4073, w: 0.1685, h: 0.028 },
  3: { x: 0.7076, y: 0.4382, w: 0.163, h: 0.0273 },
  4: { x: 0.7013, y: 0.4084, w: 0.1681, h: 0.0273 },
  5: { x: 0.7074, y: 0.4459, w: 0.1633, h: 0.0273 },
  6: { x: 0.7052, y: 0.4082, w: 0.1685, h: 0.028 },
  7: { x: 0.701, y: 0.4073, w: 0.1669, h: 0.0275 },
  8: { x: 0.7053, y: 0.4457, w: 0.1633, h: 0.027 },
  9: { x: 0.7036, y: 0.4459, w: 0.1629, h: 0.027 },
  10: { x: 0.7048, y: 0.4462, w: 0.1629, h: 0.0267 },
  11: { x: 0.7053, y: 0.4409, w: 0.1633, h: 0.027 },
  12: { x: 0.7043, y: 0.408, w: 0.1691, h: 0.0277 },
  13: { x: 0.703, y: 0.4077, w: 0.1685, h: 0.028 },
  14: { x: 0.7062, y: 0.4401, w: 0.1635, h: 0.0273 },
  15: { x: 0.7056, y: 0.4409, w: 0.1628, h: 0.0267 },
  16: { x: 0.7016, y: 0.408, w: 0.1679, h: 0.0279 },
  17: { x: 0.7053, y: 0.4461, w: 0.1631, h: 0.027 },
  18: { x: 0.7024, y: 0.4412, w: 0.1629, h: 0.0273 },
  19: { x: 0.7069, y: 0.4443, w: 0.1631, h: 0.027 },
  20: { x: 0.7028, y: 0.4452, w: 0.1684, h: 0.0273 },
  21: { x: 0.709, y: 0.4421, w: 0.1633, h: 0.027 },
  22: { x: 0.7056, y: 0.4422, w: 0.1626, h: 0.0269 },
  23: { x: 0.7082, y: 0.442, w: 0.1635, h: 0.027 },
  24: { x: 0.7048, y: 0.4404, w: 0.1629, h: 0.0269 },
  25: { x: 0.7062, y: 0.4408, w: 0.1633, h: 0.0269 },
  26: { x: 0.7053, y: 0.4409, w: 0.1633, h: 0.027 },
  27: { x: 0.7085, y: 0.4422, w: 0.1632, h: 0.027 },
  28: { x: 0.7062, y: 0.4398, w: 0.1638, h: 0.0269 }
};

function hrVac2DirBox_(n) {
  var box = HR_VAC2_DIR_BOX[Number(n) || 0] || HR_VAC2_DIR_MEDIAN;
  return { x: box.x, y: box.y, w: box.w, h: box.h };
}

function hrVac2PageOf_(scan, row) {
  var n = hrVac2Num_(row && row.id);
  if (n) return n;
  var url = String((scan && scan.url) || '');
  var m = url.match(/hr-vacation-pages\/page-(\d+)/i);
  if (m) return parseInt(m[1], 10);
  return hrVac2Num_(typeof hrVal_ === 'function' ? hrVal_('hr-id') : '');
}

function hrVac2Scan_(n, extra) {
  var pos = hrVac2DirBox_(n);
  return Object.assign({
    url: hrPdfPageUrl_(n),
    directorSig: '',
    x: pos.x,
    y: pos.y,
    w: pos.w,
    h: pos.h
  }, extra || {});
}

function hrRowScan_(row) {
  if (!row) return null;
  var scan = (row.entitlements && row.entitlements.__scan && typeof row.entitlements.__scan === 'object')
    ? Object.assign({}, row.entitlements.__scan)
    : {};
  var n = hrVac2Num_(row.id);
  if (!scan.url && n) scan.url = hrPdfPageUrl_(n);
  if (!scan.directorSig && row.entitlements && row.entitlements.__sigs) {
    scan.directorSig = row.entitlements.__sigs.director || '';
  }
  if (!scan.url) return null;
  return scan;
}

function hrRepairRowScan_(row) {
  if (!row) return row;
  var scan = hrRowScan_(row);
  if (!scan) return row;
  row.entitlements = row.entitlements || {};
  row.entitlements.__scan = Object.assign({}, row.entitlements.__scan || {}, scan);
  var n = hrVac2Num_(row.id);
  if (n) row.entitlements.__vac2 = n;
  return row;
}

function hrFindVac2Row_(n) {
  var id = hrVac2Id_(n);
  return (_hrRows || []).find(function (r) { return String(r.id) === id; }) || null;
}

var _hrVac2Seeding = false;

function hrSeedVac2IfNeeded_() {
  if (_hrVac2Seeding || !hrIsHrStaff_()) return Promise.resolve();
  var missing = [];
  var i;
  for (i = 1; i <= HR_SAVED_PAGE_COUNT; i++) {
    if (!hrFindVac2Row_(i)) missing.push(i);
  }
  if (!missing.length) return Promise.resolve();
  _hrVac2Seeding = true;
  var seq = Promise.resolve();
  missing.forEach(function (n) {
    seq = seq.then(function () {
      return fetchJSONRetry({
        action: 'addHrLeaveRequest',
        token: hrToken_(),
        id: hrVac2Id_(n),
        empName: 'Paper ' + n,
        startDate: hrToday_(),
        endDate: hrToday_(),
        leaveType: 'Annual Leave',
        status: 'submitted',
        entitlements: { __scan: hrVac2Scan_(n), __vac2: n }
      }, 1, 45000);
    });
  });
  return seq.then(function () {
    return fetchJSONRetry({ action: 'getHrLeaveRequests', token: hrToken_() }, 1, 45000).then(function (d) {
      if (d && d.ok !== false) _hrRows = Array.isArray(d.rows) ? d.rows : (Array.isArray(d) ? d : _hrRows);
    });
  }).catch(function () {
    return null;
  }).then(function () {
    _hrVac2Seeding = false;
  });
}

function hrVac2VisibleRows_() {
  var out = [];
  var i;
  for (i = 1; i <= HR_SAVED_PAGE_COUNT; i++) {
    var row = hrFindVac2Row_(i);
    if (hrIsDirectorOnly_()) {
      if (row && hrStageOf_(row) === 'pending_director') out.push(row);
      continue;
    }
    if (row) {
      if (hrStageOf_(row) === 'completed' || hrStageOf_(row) === 'rejected') continue;
      out.push(row);
    } else {
      out.push({
        id: hrVac2Id_(i),
        empName: 'Paper ' + i,
        status: 'submitted',
        entitlements: { __scan: hrVac2Scan_(i) }
      });
    }
  }
  return out;
}

function hrPrintPdfPages_(nums) {
  nums = (nums || []).filter(function (n) { return n >= 1 && n <= HR_SAVED_PAGE_COUNT; });
  if (!nums.length) return;
  hrPickPrintMode_().then(function (mode) {
    if (!mode) return;
    var wrap = document.createElement('div');
    nums.forEach(function (n) {
      var row = hrFindVac2Row_(n);
      var scan = row && row.entitlements && row.entitlements.__scan;
      if (scan && scan.url) {
        wrap.appendChild(hrBatchScanPage_(row));
        wrap.lastElementChild.className = 'hr-print-page';
      } else {
        var page = document.createElement('div');
        page.className = 'hr-print-page';
        var img = document.createElement('img');
        img.src = hrScanSrc_(hrPdfPageUrl_(n));
        img.alt = 'Leave Request';
        img.style.cssText = 'display:block;width:210mm;height:297mm;object-fit:fill;';
        page.appendChild(img);
        wrap.appendChild(page);
      }
    });
    hrMsg_('Preparing ' + nums.length + ' paper' + (nums.length === 1 ? '' : 's') + '…', true);
    hrWaitImages_(wrap, function () {
      hrRunPrintFrame_(wrap.innerHTML, nums.length === 1 ? 'Leave Request' : 'Leave Requests', mode);
    });
  });
}

function hrPdfPageCard_(row) {
  var n = hrVac2Num_(row && row.id) || 0;
  var st = String((row && row.status) || 'submitted');
  var stage = hrStageOf_(row);
  var card = document.createElement('div');
  card.className = 'hr-saved-filled-card hr-pdf-paper';
  var bar = document.createElement('div');
  bar.className = 'hr-saved-type-bar';
  var html = '<h3>Paper ' + n + '</h3>' +
    '<span class="hr-badge hr-badge-' + hrEsc_(st) + '">' + hrEsc_(HR_STATUS_LABEL[st] || st) + '</span>';
  var real = !!(row && row.id && hrFindVac2Row_(n));
  if (real && hrIsHrStaff_() && !hrIsSignerOnly_() && stage === 'inbox') {
    html += '<button type="button" class="hr-btn-confirm" data-hr-confirm="1">Confirm</button>';
  }
  if (real && hrLineCanSign_(row)) {
    html += '<button type="button" class="hr-btn-confirm" data-hr-confirm="1">Confirm</button>';
  }
  if (real && hrIsDirectorOnly_() && stage === 'pending_director') {
    html += '<button type="button" data-hr-sign="1">Sign</button>';
    html += '<button type="button" class="hr-btn-confirm" data-hr-confirm="1">Confirm</button>';
  }
  html += '<button type="button" data-hr-pdf-print="1">Print / PDF</button>';
  bar.innerHTML = html;
  var confirmBtn = bar.querySelector('[data-hr-confirm]');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      hrConfirmRow_(row.id);
    });
  }
  var signBtn = bar.querySelector('[data-hr-sign]');
  if (signBtn) {
    signBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      hrOpenScanRow_(row.id);
    });
  }
  var printBtn = bar.querySelector('[data-hr-pdf-print]');
  if (printBtn) {
    printBtn.addEventListener('click', function (ev) {
      ev.stopPropagation();
      hrPrintPdfPages_([n]);
    });
  }
  var paper = document.createElement('div');
  paper.className = 'hr-pdf-a4';
  var img = document.createElement('img');
  var scan = row && row.entitlements && row.entitlements.__scan;
  img.src = hrScanSrc_((scan && scan.url) || hrPdfPageUrl_(n));
  img.alt = 'Leave Request paper ' + n;
  paper.appendChild(img);
  if (scan && scan.directorSig) {
    paper.style.position = 'relative';
    hrMountDirSig_(paper, scan, row);
  }
  card.appendChild(bar);
  card.appendChild(paper);
  return card;
}

function hrPrintVisibleSaved_() {
  var nums = hrVac2VisibleRows_().map(function (r) { return hrVac2Num_(r.id); }).filter(Boolean);
  hrPrintPdfPages_(nums);
}

function hrPrintSelectedCompleted_() {
  if (hrIsDirectorOnly_()) return;
  hrPrintCompletedByIds_(hrDoneSelectedIds_(), 'Select at least one completed paper first.');
}

function hrPrintSelectedConfirmed_() {
  hrPrintCompletedByIds_(hrConfirmedSelectedIds_(), 'Select at least one confirmed paper first.');
}

function hrPrintSelectedArchive_() {
  hrPrintCompletedByIds_(hrArchiveSelectedIds_(), 'Select at least one paper first.');
}

function hrFileSectionOptions_(exceptId) {
  exceptId = String(exceptId || '');
  return HR_ARCHIVE_SECTIONS.map(function (t) {
    if (t.id === exceptId) return '';
    return '<option value="' + hrEsc_(t.id) + '">' + hrEsc_(t.label) + '</option>';
  }).join('');
}

function hrFileProgress_(done, total) {
  var text = 'Moving ' + done + ' of ' + total + '…';
  ['hrDoneSummary', 'hrArchiveSummary'].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    var tab = el.closest && el.closest('.tab-content');
    if (tab && !tab.classList.contains('active')) return;
    el.textContent = text;
  });
}

function hrFileErrorText_(err, moved) {
  if (moved) {
    return 'Moved ' + moved + ' paper' + (moved === 1 ? '' : 's') + '. Press Move again for the ones still on this list.';
  }
  var msg = (err && err.message) || 'Could not move papers.';
  if (/took too long|timed out|timeout/i.test(msg)) return 'The move took too long. Press Move again.';
  return msg;
}

function hrFileRequests_(ids, archive) {
  ids = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  archive = String(archive || '').trim().toLowerCase();
  if (!ids.length) return Promise.reject(new Error('Select at least one paper first.'));
  if (_hrFileBusy) return Promise.reject(new Error('Already moving papers.'));
  _hrFileBusy = true;
  var CHUNK = 20;
  var filed = 0;
  var index = 0;
  function step() {
    if (index >= ids.length) return Promise.resolve({ ok: true, filed: filed });
    var chunk = ids.slice(index, index + CHUNK);
    index += chunk.length;
    hrFileProgress_(Math.min(index, ids.length), ids.length);
    return fetchJSONRetry({
      action: 'fileHrLeaveRequests',
      token: hrToken_(),
      ids: chunk,
      archive: archive
    }, 1, 50000).then(function (d) {
      if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) {
        throw new Error('Session expired');
      }
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Could not move papers');
      filed += (d && typeof d.filed === 'number') ? d.filed : chunk.length;
      chunk.forEach(function (id) {
        delete _hrDoneSelected[id];
        delete _hrArchiveSelected[id];
      });
      return step();
    });
  }
  return step().then(function (d) {
    _hrFileBusy = false;
    return d;
  }).catch(function (err) {
    _hrFileBusy = false;
    if (err && err.filed == null) err.filed = filed;
    throw err;
  });
}

function hrFileSelectedCompleted_() {
  if (hrIsDirectorOnly_() || !hrCanWrite_() || _hrFileBusy) return;
  var sel = document.getElementById('hrFileSection');
  var archive = sel ? String(sel.value || '').trim() : '';
  var ids = hrDoneSelectedIds_();
  if (!ids.length) { alert('Select at least one completed paper first.'); return; }
  if (!archive) { alert('Choose a leave section first.'); return; }
  var meta = hrArchiveMeta_(archive);
  hrFileRequests_(ids, archive).then(function (d) {
    _hrDoneSelectMode = false;
    _hrDoneSelected = {};
    return hrLoad_(true).then(function () {
      hrOpenArchive_(null, archive);
      var n = (d && d.filed) || ids.length;
      var title = document.getElementById('hrArchiveSummary');
      if (title) title.textContent = 'Moved ' + n + ' paper' + (n === 1 ? '' : 's') + ' to ' + (meta ? meta.label : archive) + '.';
    });
  }).catch(function (err) {
    var moved = err && err.filed ? Number(err.filed) : 0;
    var reload = moved ? hrLoad_(true) : Promise.resolve();
    reload.then(function () {
      alert(hrFileErrorText_(err, moved));
    });
  });
}

function hrFileSelectedArchive_() {
  if (hrIsDirectorOnly_() || !hrCanWrite_() || _hrFileBusy) return;
  var sel = document.getElementById('hrArchiveFileSection');
  var archive = sel ? String(sel.value || '').trim() : '';
  var ids = hrArchiveSelectedIds_();
  if (!ids.length) { alert('Select at least one paper first.'); return; }
  if (!archive) { alert('Choose a leave section first.'); return; }
  var meta = hrArchiveMeta_(archive);
  hrFileRequests_(ids, archive).then(function (d) {
    _hrArchiveSelectMode = false;
    _hrArchiveSelected = {};
    return hrLoad_(true).then(function () {
      hrOpenArchive_(null, archive);
      var n = (d && d.filed) || ids.length;
      var title = document.getElementById('hrArchiveSummary');
      if (title) title.textContent = 'Moved ' + n + ' paper' + (n === 1 ? '' : 's') + ' to ' + (meta ? meta.label : archive) + '.';
    });
  }).catch(function (err) {
    var moved = err && err.filed ? Number(err.filed) : 0;
    var reload = moved ? hrLoad_(true) : Promise.resolve();
    reload.then(function () {
      alert(hrFileErrorText_(err, moved));
    });
  });
}

function hrReturnSelectedArchive_() {
  if (hrIsDirectorOnly_() || !hrCanWrite_() || _hrFileBusy) return;
  var ids = hrArchiveSelectedIds_();
  if (!ids.length) { alert('Select at least one paper first.'); return; }
  hrFileRequests_(ids, '').then(function () {
    _hrArchiveSelectMode = false;
    _hrArchiveSelected = {};
    return hrLoad_(true).then(function () {
      hrSwitchTab_(null, 'done');
    });
  }).catch(function (err) {
    var moved = err && err.filed ? Number(err.filed) : 0;
    var reload = moved ? hrLoad_(true) : Promise.resolve();
    reload.then(function () {
      alert(moved
        ? ('Returned ' + moved + ' paper' + (moved === 1 ? '' : 's') + '. Press Return again for the ones still here.')
        : hrFileErrorText_(err, 0));
    });
  });
}

function hrOpenArchive_(ev, key) {
  var meta = hrArchiveMeta_(key);
  if (!meta) return;
  if (!hrArchiveAllowed_(meta.id)) return;
  _hrArchiveSection = meta.id;
  _hrArchiveSelectMode = false;
  _hrArchiveSelected = {};
  hrSwitchTab_(ev, 'archive');
}

function hrDirectorConfirmRequest_(id) {
  id = String(id || '').trim();
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  if (!row || hrStageOf_(row) !== 'pending_director') {
    return Promise.reject(new Error('That paper is not waiting for the director.'));
  }
  var sig = hrDirectorSigForConfirm_(row);
  if (sig) {
    _hrSigs.director = sig;
    if (hrVal_('hr-id') === id) hrRenderSig_('director');
  }
  var extra = {
    action: 'confirmHrLeaveRequest',
    token: hrToken_(),
    id: id,
    directorName: (hrVal_('hr-id') === id ? hrVal_('hr-directorName') : row.directorName) ||
      (typeof empireGetUser === 'function' ? empireGetUser() : ''),
    directorSignedAt: (hrVal_('hr-id') === id ? hrVal_('hr-directorSignedAt') : row.directorSignedAt) || hrToday_(),
    scanPlace: hrDirectorCellPos_()
  };
  return fetchJSONRetry(extra, 1, 30000).then(function (d) {
    if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) {
      throw new Error('Session expired');
    }
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Confirm failed');
    return d;
  });
}

function hrDirectorRejectRequest_(id) {
  id = String(id || '').trim();
  return fetchJSONRetry({ action: 'rejectHrLeaveRequest', token: hrToken_(), id: id }, 1, 30000).then(function (d) {
    if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) {
      throw new Error('Session expired');
    }
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Reject failed');
    return d;
  });
}

function hrSelectedLineIds_() {
  return hrSelectedIds_().filter(function (id) {
    var row = _hrRows.find(function (r) { return String(r.id) === String(id); });
    return row && hrLineCanSign_(row);
  });
}

function hrCompactKey_(raw) {
  return String(raw || '').trim().toLowerCase().replace(/[._\-\s]+/g, '');
}

function hrFoldPersonKey_(raw) {
  return hrCompactKey_(raw)
    .replace(/muhammad|mohammed|mohammad|muhamad|mohamad|muhamed|mohamed/g, 'mohd')
    .replace(/hersh/g, 'herish');
}

function hrPersonWords_(raw) {
  return String(raw || '').toLowerCase().split(/\s+/).map(hrFoldPersonKey_).filter(Boolean);
}

function hrWordsArePrefix_(shorter, longer) {
  if (!shorter.length || shorter.length > longer.length) return false;
  for (var i = 0; i < shorter.length; i++) {
    if (shorter[i] !== longer[i]) return false;
  }
  return true;
}

function hrAliasMatchesName_(alias, name) {
  var aw = hrPersonWords_(alias);
  var nw = hrPersonWords_(name);
  if (!aw.length || !nw.length) return false;
  return hrWordsArePrefix_(aw, nw) || hrWordsArePrefix_(nw, aw);
}

var HR_ACCOUNT_PERSON_ALIASES = {
  muhamadlawyer: ['mohammed abdulkhaliq', 'mohammed abdulkhaliq hamasharif', '101786'],
  delanapp: ['dilan abdulsatar', 'dilan abdulsatar jawhar', '101447'],
  adnanblbas: ['adnan abdulrahman', 'adnan abdulrahman sulaiman', '100115'],
  herish: ['hersh adnan', 'herish adnan', 'hersh adnan abdulrahman', '100060'],
  delanmahdi: ['delan mahdi', 'delan mahdi fard', '100733']
};

function hrUsernameMatchesEmployee_(username, name, extra) {
  extra = extra || {};
  var user = String(username || '').trim().toLowerCase();
  if (!user) return false;
  var ck = hrCompactKey_(user);
  var foldedUser = hrFoldPersonKey_(user);
  var code = hrCompactKey_(extra.code);
  if (code && (ck === code || user === code)) return true;
  var nameCompact = hrCompactKey_(name);
  var nameFolded = hrFoldPersonKey_(name);
  var aliases = HR_ACCOUNT_PERSON_ALIASES[user] || [];
  for (var i = 0; i < aliases.length; i++) {
    var ac = hrCompactKey_(aliases[i]);
    if (!ac) continue;
    if (code && ac === code) return true;
    if (hrAliasMatchesName_(aliases[i], name)) return true;
  }
  var label = String(name || '').trim();
  if (!label) return false;
  var parts = label.toLowerCase().split(/\s+/).filter(Boolean);
  var first = parts[0] || '';
  var last = parts[parts.length - 1] || '';
  if (ck === nameCompact || foldedUser === nameFolded) return true;
  if (first && last && (user === first + last || user === first + '.' + last || ck === hrCompactKey_(first + last))) return true;
  if (first && last && first !== last) {
    var ff = hrFoldPersonKey_(first);
    var fl = hrFoldPersonKey_(last);
    // Username must START with the first name: "hersh.adnan.abdulrahman" is not "Adnan Abdulrahman".
    if (ff && fl && foldedUser.startsWith(ff) && foldedUser.indexOf(fl, ff.length) !== -1) return true;
  }
  if (parts.length >= 2) {
    var a = hrFoldPersonKey_(parts[0]);
    var b = hrFoldPersonKey_(parts[1]);
    if (a && b && a !== b && foldedUser.startsWith(a) && foldedUser.indexOf(b, a.length) !== -1) return true;
  }
  var job = hrCompactKey_(extra.job);
  var foldedJob = hrFoldPersonKey_(extra.job);
  var foldedFirst = hrFoldPersonKey_(first);
  if (foldedFirst.length >= 4 && foldedUser.startsWith(foldedFirst)) {
    var rest = foldedUser.slice(foldedFirst.length);
    if (rest) {
      if (parts.some(function (p) { return hrFoldPersonKey_(p) === rest; })) return true;
      if (foldedJob && rest === foldedJob) return true;
      if (job && rest === job) return true;
    }
  }
  return false;
}

function hrPaperIsMineEmp_(row) {
  if (!row) return false;
  var me = hrMe_();
  if (!me) return false;
  if (String(row.createdBy || '').trim().toLowerCase() === me) return true;
  return hrUsernameMatchesEmployee_(me, row.empName, { code: row.empCode, job: row.empJobTitle });
}

function hrSigners_(row) {
  var raw = row && row.entitlements && row.entitlements.__signers;
  if (!raw || typeof raw !== 'object') return { emp: '', line: '', director: '' };
  return {
    emp: String(raw.emp || '').trim().toLowerCase(),
    line: String(raw.line || '').trim().toLowerCase(),
    director: String(raw.director || '').trim().toLowerCase()
  };
}

function hrHasEmpStamp_(row) {
  var sigs = row && row.entitlements && row.entitlements.__sigs;
  return !!(String((sigs && sigs.emp) || '').trim() || String((row && row.empSignedAt) || '').trim());
}

function hrHasLineStamp_(row) {
  var sigs = row && row.entitlements && row.entitlements.__sigs;
  var st = String((row && row.lineManagerStatus) || '').trim().toLowerCase();
  return !!(String((sigs && sigs.line) || '').trim() || String((row && row.lineManagerSignedAt) || '').trim() || st === 'approved');
}

function hrUserSignedPaper_(row) {
  if (!row) return false;
  var me = hrMe_();
  if (!me) return false;
  var signers = hrSigners_(row);
  if (signers.emp === me || signers.line === me || signers.director === me) return true;
  if (hrPaperIsMineEmp_(row) && hrHasEmpStamp_(row)) return true;
  if (hrPaperAssignedToMe_(row) && hrHasLineStamp_(row)) return true;
  return false;
}

function hrUserSignedSlot_(row) {
  var me = hrMe_();
  var signers = hrSigners_(row);
  if (signers.emp === me && signers.line === me) return hrT('slotBoth', 'Employee / Line Manager');
  if (signers.emp === me) return hrT('slotEmp', 'Employee');
  if (signers.line === me) return hrT('slotLine', 'Line Manager');
  if (signers.director === me) return hrT('slotDirector', 'Director');
  if (hrPaperIsMineEmp_(row) && hrHasEmpStamp_(row)) return hrT('slotEmp', 'Employee');
  if (hrPaperAssignedToMe_(row) && hrHasLineStamp_(row)) return hrT('slotLine', 'Line Manager');
  return hrT('slotSig', 'E-signature');
}

function hrUserSignedAt_(row) {
  var me = hrMe_();
  var signers = hrSigners_(row);
  var slot = '';
  if (signers.emp === me) slot = 'emp';
  else if (signers.line === me) slot = 'line';
  else if (signers.director === me) slot = 'director';
  else if (hrPaperIsMineEmp_(row) && hrHasEmpStamp_(row)) slot = 'emp';
  else if (hrPaperAssignedToMe_(row) && hrHasLineStamp_(row)) slot = 'line';
  if (slot === 'emp') return row.empSignedAt || '';
  if (slot === 'line') return row.lineManagerSignedAt || '';
  if (slot === 'director') return row.directorSignedAt || '';
  return row.empSignedAt || row.lineManagerSignedAt || '';
}

function hrSignedDirectorState_(row) {
  var stage = hrStageOf_(row);
  if (stage === 'completed') return { id: 'confirmed', label: hrT('directorConfirmed', 'Director confirmed'), badge: 'completed' };
  if (stage === 'rejected') return { id: 'rejected', label: hrT('st_rejected', 'Rejected'), badge: 'rejected' };
  if (stage === 'pending_director') return { id: 'pending', label: hrT('st_pending_director', 'Pending Director'), badge: 'pending_director' };
  if (stage === 'pending_line') return { id: 'pending', label: hrT('pending', 'Pending'), badge: 'pending_line' };
  return { id: 'pending', label: hrT('pending', 'Pending'), badge: String(row && row.status || 'submitted') };
}

function hrAfterSignTab_() {
  return hrCanSeeTab_('signed') ? 'signed' : 'list';
}

function hrCanEmpStampRow_(row) {
  if (!row) return false;
  var stage = hrStageOf_(row);
  if (hrIsHrStaff_() && !hrIsSignerOnly_() && stage === 'inbox') return true;
  if (!hrIsEmployeeWrite_()) return false;
  if (hrIsEmployeeOnly_()) {
    return hrPaperIsMineEmp_(row) && (stage === 'inbox' || stage === 'pending_line');
  }
  if (stage === 'inbox') return hrCanWrite_();
  if (stage === 'pending_line' && hrDualEmpLine_()) return hrLineCanSign_(row) || hrCanWrite_();
  return false;
}

function hrSelectedEmpIds_() {
  return hrSelectedIds_().filter(function (id) {
    var row = _hrRows.find(function (r) { return String(r.id) === String(id); });
    return row && hrCanEmpStampRow_(row);
  });
}

var _hrBoxPick = null;

function hrBoxPickClose_() {
  var wrap = document.getElementById('hrBoxPick');
  if (wrap) wrap.hidden = true;
  var finish = _hrBoxPick;
  _hrBoxPick = null;
  if (finish) finish(null);
}

function hrBoxPickChoose_(slot) {
  slot = String(slot || '').trim().toLowerCase();
  if (slot === 'employee') slot = 'emp';
  if (slot !== 'emp' && slot !== 'line') slot = '';
  var wrap = document.getElementById('hrBoxPick');
  if (wrap) wrap.hidden = true;
  var finish = _hrBoxPick;
  _hrBoxPick = null;
  if (finish) finish(slot || null);
}

function hrPickSignBox_() {
  return new Promise(function (resolve) {
    var wrap = document.getElementById('hrBoxPick');
    if (!wrap) {
      resolve(null);
      return;
    }
    _hrBoxPick = resolve;
    wrap.hidden = false;
  });
}

var _hrPrintPick = null;

function hrPrintPickClose_() {
  var wrap = document.getElementById('hrPrintPick');
  if (wrap) wrap.hidden = true;
  var finish = _hrPrintPick;
  _hrPrintPick = null;
  if (finish) finish(null);
}

function hrPrintPickChoose_(mode) {
  mode = String(mode || '').trim().toLowerCase();
  if (mode !== 'print' && mode !== 'pdf') mode = '';
  var wrap = document.getElementById('hrPrintPick');
  if (wrap) wrap.hidden = true;
  var finish = _hrPrintPick;
  _hrPrintPick = null;
  if (finish) finish(mode || null);
}

function hrPickPrintMode_() {
  return new Promise(function (resolve) {
    var wrap = document.getElementById('hrPrintPick');
    if (!wrap) {
      resolve('print');
      return;
    }
    if (_hrPrintPick) _hrPrintPick(null);
    _hrPrintPick = resolve;
    wrap.hidden = false;
  });
}

function hrMarkSelectedSigned_(row, slot, when, sig, me) {
  if (!row.entitlements || typeof row.entitlements !== 'object') row.entitlements = {};
  if (!row.entitlements.__sigs || typeof row.entitlements.__sigs !== 'object') row.entitlements.__sigs = {};
  if (!row.entitlements.__signers || typeof row.entitlements.__signers !== 'object') row.entitlements.__signers = {};
  if (slot === 'line') {
    row.status = 'pending_director';
    row.lineManagerStatus = 'approved';
    row.lineManagerSignedAt = when;
    if (!row.lineManagerName) row.lineManagerName = hrAssignedName_(row);
    if (sig) row.entitlements.__sigs.line = sig;
    if (me) row.entitlements.__signers.line = me;
    return;
  }
  if (!row.empSignedAt) row.empSignedAt = when;
  if (sig) row.entitlements.__sigs.emp = sig;
  if (me) row.entitlements.__signers.emp = me;
  if (String(row.status || '') === 'pending_line' && hrPaperAssignedToMe_(row)) row.status = 'pending_director';
}

function hrConfirmSelectedBatch_(ids, slot) {
  if (_hrBulkBusy) return;
  ids = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  if (!ids.length) return;
  var sig = String(hrAccountSig_() || (_hrSigs && (slot === 'line' ? _hrSigs.line : _hrSigs.emp)) || '').trim();
  if (!sig) {
    hrMsg_(hrT('needSig', 'Your e-signature is not on this account yet. Ask admin to upload it on Users, or open a paper and upload it once.'), false);
    return;
  }
  var n = ids.length;
  var when = hrToday_();
  var me = hrMe_();
  _hrBulkBusy = true;
  ids.forEach(function (id) {
    var row = (_hrRows || []).find(function (r) { return String(r.id) === id; });
    if (row) hrMarkSelectedSigned_(row, slot, when, sig, me);
  });
  _hrSelectMode = false;
  _hrSelected = {};
  hrRefreshLists_();
  hrSwitchTab_(null, hrAfterSignTab_());
  var done = slot === 'line'
    ? hrT('signedLine', 'Signed ' + n + '. Sent to the director.', { n: n })
    : (hrIsEmployeeOnly_()
      ? hrT('signedEmp', 'Employee e-signature placed on ' + n + '.', { n: n })
      : hrT('signedEmpDirector', 'Employee e-signature placed on ' + n + '. Sent to the director.', { n: n }));
  hrMsg_(done, true);
  fetchJSONRetry({
    action: 'confirmHrLeaveRequests',
    token: hrToken_(),
    ids: ids,
    signatureSlot: slot,
    lineManagerSignedAt: when
  }, 1, 60000).then(function (d) {
    if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) return;
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Confirm failed');
    var failed = d.failed && d.failed.length ? d.failed.length : 0;
    if (failed) {
      hrMsg_(hrT('partialSigned', (d.confirmed || 0) + ' signed, ' + failed + ' could not be signed.', { ok: d.confirmed || 0, bad: failed }), false);
      return hrLoad_(true);
    }
  }).catch(function (err) {
    hrMsg_(err.message || hrT('confirmFailed', 'Confirm failed'), false);
    return hrLoad_(true);
  }).then(function () {
    _hrBulkBusy = false;
  });
}

function hrRunSelectedEmp_(ids) {
  ids = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  if (_hrBulkBusy) return;
  if (!ids.length) {
    hrMsg_(hrT('selectEmpFirst', 'Select papers first, then choose Employee box or Line Manager box.'), false);
    return;
  }
  hrConfirmSelectedBatch_(ids, 'emp');
}

function hrRunSelectedLine_(ids) {
  if (_hrBulkBusy) return;
  ids = Array.isArray(ids) ? ids : hrSelectedLineIds_();
  ids = ids.map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  if (!ids.length) {
    hrMsg_(hrT('selectLineFirst', 'Select papers waiting for you as line manager.'), false);
    return;
  }
  var n = ids.length;
  var go = function () {
    hrConfirmSelectedBatch_(ids, 'line');
  };
  if (hrDualEmpLine_()) {
    go();
    return;
  }
  if (typeof uiConfirm === 'function') {
    uiConfirm('Confirm ' + n + ' paper' + (n === 1 ? '' : 's') + '? Your e-signature goes in the Line Manager box and each paper goes to the director.').then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm('Confirm ' + n + ' papers?')) go();
}

function hrDualSlotForRow_(row) {
  if (!row) return '';
  if (hrPaperIsMineEmp_(row)) return 'emp';
  if (hrLineCanSign_(row)) return 'line';
  if (hrCanEmpStampRow_(row)) return 'emp';
  return '';
}

function hrConfirmMixed_(empIds, lineIds) {
  if (_hrBulkBusy) return;
  empIds = empIds || [];
  lineIds = lineIds || [];
  var sig = String(hrAccountSig_() || (_hrSigs && (_hrSigs.emp || _hrSigs.line)) || '').trim();
  if (!sig) {
    hrMsg_(hrT('needSig', 'Your e-signature is not on this account yet. Ask admin to upload it on Users, or open a paper and upload it once.'), false);
    return;
  }
  var when = hrToday_();
  var me = hrMe_();
  var groups = [];
  if (empIds.length) groups.push({ slot: 'emp', ids: empIds });
  if (lineIds.length) groups.push({ slot: 'line', ids: lineIds });
  _hrBulkBusy = true;
  groups.forEach(function (g) {
    g.ids.forEach(function (id) {
      var row = (_hrRows || []).find(function (r) { return String(r.id) === id; });
      if (row) hrMarkSelectedSigned_(row, g.slot, when, sig, me);
    });
  });
  _hrSelectMode = false;
  _hrSelected = {};
  hrRefreshLists_();
  hrSwitchTab_(null, hrAfterSignTab_());
  var n = empIds.length + lineIds.length;
  hrMsg_(hrT('signedMixed', 'Signed ' + n + '. Your own papers used the Employee box. The others used the Line Manager box.', { n: n }), true);
  Promise.all(groups.map(function (g) {
    return fetchJSONRetry({
      action: 'confirmHrLeaveRequests',
      token: hrToken_(),
      ids: g.ids,
      signatureSlot: g.slot,
      lineManagerSignedAt: when
    }, 1, 60000);
  })).then(function (results) {
    var failed = 0;
    var badSession = false;
    results.forEach(function (d) {
      if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) badSession = true;
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Confirm failed');
      failed += d.failed && d.failed.length ? d.failed.length : 0;
    });
    if (badSession) return;
    if (failed) {
      hrMsg_(hrT('partialSigned', (n - failed) + ' signed, ' + failed + ' could not be signed.', { ok: n - failed, bad: failed }), false);
      return hrLoad_(true);
    }
  }).catch(function (err) {
    hrMsg_(err.message || hrT('confirmFailed', 'Confirm failed'), false);
    return hrLoad_(true);
  }).then(function () {
    _hrBulkBusy = false;
  });
}

function hrRunDualAutoConfirm_(ids) {
  if (_hrBulkBusy) return;
  ids = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  var empIds = [];
  var lineIds = [];
  ids.forEach(function (id) {
    var row = (_hrRows || []).find(function (r) { return String(r.id) === id; });
    var slot = hrDualSlotForRow_(row);
    if (slot === 'line') lineIds.push(id);
    else if (slot === 'emp') empIds.push(id);
  });
  if (!empIds.length && !lineIds.length) {
    hrMsg_(hrT('selectFirst', 'Select papers first.'), false);
    return;
  }
  if (empIds.length && lineIds.length) {
    hrConfirmMixed_(empIds, lineIds);
    return;
  }
  if (empIds.length) hrRunSelectedEmp_(empIds);
  else hrRunSelectedLine_(lineIds);
}

function hrRunSelectedConfirm_() {
  if (_hrBulkBusy) return;
  if (hrIsDirectorOnly_()) {
    hrRunSelectedPending_('confirm');
    return;
  }
  var lineIds = hrSelectedLineIds_();
  var empIds = hrSelectedEmpIds_();
  if (hrDualEmpLine_()) {
    hrRunDualAutoConfirm_(hrSelectedIds_());
    return;
  }
  if (lineIds.length && hrIsLine_()) {
    hrRunSelectedLine_(lineIds);
    return;
  }
  if (hrIsEmployeeOnly_()) {
    if (empIds.length) {
      hrRunSelectedEmp_(empIds);
      return;
    }
    if (lineIds.length) {
      hrRunSelectedLine_(lineIds);
      return;
    }
    hrMsg_('Select your papers first.', false);
    return;
  }
  if (hrIsHrStaff_() && !hrIsSignerOnly_()) {
    hrRunSelectedInbox_('confirm');
    return;
  }
  if (lineIds.length) {
    hrRunSelectedLine_(lineIds);
    return;
  }
  hrMsg_('Select papers that still need Confirm.', false);
}

function hrRunSelectedPending_(kind) {
  if (_hrBulkBusy || !hrIsDirectorOnly_()) return;
  var ids = hrSelectedIds_();
  if (!ids.length) {
    hrMsg_('Select at least one paper first.', false);
    return;
  }
  if (kind === 'confirm' && !hrAccountSig_() && !(_hrSigs && _hrSigs.director)) {
    hrMsg_(hrT('needSig', 'Your e-signature is not on this account yet. Ask admin to upload it on Users, or open a paper and upload it once.'), false);
    return;
  }
  var n = ids.length;
  var verb = kind === 'reject' ? 'Reject' : 'Confirm';
  var detail = kind === 'reject'
    ? verb + ' ' + n + ' selected paper' + (n === 1 ? '' : 's') + '? They go to HR as Rejected, with no e-signature.'
    : verb + ' ' + n + ' selected paper' + (n === 1 ? '' : 's') + '? Your e-signature is applied to each.';
  var go = function () {
    if (kind === 'confirm') {
      hrDirectorConfirmSelected_(ids);
      return;
    }
    hrRunBulkIds_(ids, hrDirectorRejectRequest_, {
      working: 'Rejecting ' + n + '…',
      done: 'Sent ' + n + ' back to HR as Rejected, without an e-signature.',
      tab: 'list'
    });
  };
  if (typeof uiConfirm === 'function') {
    uiConfirm(detail).then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm(detail)) go();
}

function hrDirectorConfirmSelected_(ids) {
  ids = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  if (!ids.length || _hrBulkBusy) return;
  var n = ids.length;
  var who = typeof empireGetUser === 'function' ? empireGetUser() : '';
  var when = hrToday_();
  var sig = hrAccountDirectorSig_();
  _hrBulkBusy = true;
  hrMsg_('Confirming ' + n + '…', true);
  ids.forEach(function (id) {
    var row = _hrRows.find(function (r) { return String(r.id) === id; });
    if (!row || hrStageOf_(row) !== 'pending_director') return;
    row.status = 'completed';
    row.directorStatus = 'approved';
    row.directorName = who;
    row.directorSignedAt = when;
    if (sig) {
      if (!row.entitlements || typeof row.entitlements !== 'object') row.entitlements = {};
      if (!row.entitlements.__sigs || typeof row.entitlements.__sigs !== 'object') row.entitlements.__sigs = {};
      row.entitlements.__sigs.director = sig;
    }
  });
  _hrSelectMode = false;
  _hrSelected = {};
  hrSwitchTab_(null, 'list');
  hrRenderTable_();
  hrRenderConfirmedTable_();
  var extra = {
    action: 'confirmHrLeaveRequests',
    token: hrToken_(),
    ids: ids,
    directorName: who,
    directorSignedAt: when
  };
  var place = hrDirectorCellPos_();
  extra.scanPlace = place;
  // Send in groups of 80 (one request each), one after another; add up what was confirmed.
  var CHUNK = 80;
  var total = 0;
  var sendChunk = function (start) {
    if (start >= ids.length) return Promise.resolve({ ok: true, confirmed: total });
    var body = Object.assign({}, extra, { ids: ids.slice(start, start + CHUNK) });
    if (ids.length > CHUNK) hrMsg_('Confirming ' + Math.min(start + CHUNK, n) + ' of ' + n + '…', true);
    return fetchJSONRetry(body, 1, 90000).then(function (d) {
      if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) return d;
      if (!d || d.ok === false) {
        var err = new Error((d && (d.message || d.error)) || 'Confirm failed');
        if (total) err.message += ' (' + total + ' were confirmed before this.)';
        throw err;
      }
      total += Number(d.confirmed || (d.ids && d.ids.length) || 0);
      return sendChunk(start + CHUNK);
    });
  };
  sendChunk(0)
    .then(function (d) {
      if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) return;
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Confirm failed');
      var got = Number(d.confirmed || n);
      hrMsg_('Director confirmed ' + got + (got === 1 ? ' paper.' : ' papers.'), true);
      hrRefreshLists_();
      hrSwitchTab_(null, 'list');
      return;
    })
    .catch(function (err) {
      hrMsg_(err.message || hrT('confirmFailed', 'Confirm failed'), false);
      return hrLoad_(true);
    })
    .then(function () {
      _hrBulkBusy = false;
    });
}

function hrStaffConfirmRequest_(id, assignee, sendToDirector) {
  id = String(id || '').trim();
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  if (!row || hrStageOf_(row) !== 'inbox') {
    return Promise.reject(new Error('That paper cannot be confirmed.'));
  }
  var body = { action: 'confirmHrLeaveRequest', token: hrToken_(), id: id };
  if (sendToDirector) {
    body.sendToDirector = true;
  } else if (assignee) {
    body.lineManagerName = assignee.name;
    body.lineManagerUser = assignee.username;
  }
  return fetchJSONRetry(body, 1, 30000).then(function (d) {
    if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) {
      throw new Error('Session expired');
    }
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Confirm failed');
    return d;
  });
}

function hrEmpConfirmRequest_(id) {
  id = String(id || '').trim();
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  if (!row || !hrCanEmpStampRow_(row)) {
    return Promise.reject(new Error('That paper cannot be signed in the Employee box.'));
  }
  var sig = String(hrAccountSig_() || (_hrSigs && _hrSigs.emp) || '').trim();
  if (sig) {
    _hrSigs.emp = sig;
    if (hrVal_('hr-id') === id) hrRenderSig_('emp');
  }
  return fetchJSONRetry({
    action: 'confirmHrLeaveRequest',
    token: hrToken_(),
    id: id,
    signatureSlot: 'emp'
  }, 1, 30000).then(function (d) {
    if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) {
      throw new Error('Session expired');
    }
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Confirm failed');
    return d;
  });
}

function hrLineConfirmRequest_(id) {
  id = String(id || '').trim();
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  if (!row || !hrLineCanSign_(row)) {
    return Promise.reject(new Error('That paper is not waiting for you.'));
  }
  var sig = String(hrAccountSig_() || (_hrSigs && _hrSigs.line) || '').trim();
  if (sig) {
    _hrSigs.line = sig;
    if (hrVal_('hr-id') === id) hrRenderSig_('line');
  }
  return fetchJSONRetry({
    action: 'confirmHrLeaveRequest',
    token: hrToken_(),
    id: id,
    signatureSlot: 'line',
    lineManagerName: hrAssignedName_(row) || (typeof empireGetUser === 'function' ? empireGetUser() : ''),
    lineManagerSignedAt: hrToday_()
  }, 1, 30000).then(function (d) {
    if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) {
      throw new Error('Session expired');
    }
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Confirm failed');
    return d;
  });
}

var _hrLineManagers = [];
var _hrAssignPick = null;
var _hrAssignChosen = null;

function hrLoadLineManagers_() {
  if (_hrLineManagers.length) return Promise.resolve(_hrLineManagers);
  return fetchJSONRetry({ action: 'listHrLineManagers', token: hrToken_() }, 1, 30000).then(function (d) {
    if (d && d.ok && Array.isArray(d.items)) _hrLineManagers = d.items;
    return _hrLineManagers;
  }).catch(function () { return _hrLineManagers; });
}

var _hrRoutePick = null;

function hrRoutePickClose_() {
  var wrap = document.getElementById('hrRoutePick');
  if (wrap) wrap.hidden = true;
  var finish = _hrRoutePick;
  _hrRoutePick = null;
  if (finish) finish(null);
}

function hrRoutePickChoose_(route) {
  route = String(route || '').trim().toLowerCase();
  if (route !== 'assign' && route !== 'director') route = '';
  var wrap = document.getElementById('hrRoutePick');
  if (wrap) wrap.hidden = true;
  var finish = _hrRoutePick;
  _hrRoutePick = null;
  if (finish) finish(route || null);
}

function hrPickConfirmRoute_() {
  return new Promise(function (resolve) {
    var wrap = document.getElementById('hrRoutePick');
    if (!wrap) {
      resolve('assign');
      return;
    }
    if (_hrRoutePick) _hrRoutePick(null);
    _hrRoutePick = resolve;
    wrap.hidden = false;
  });
}

var _hrEmployees = [];
var _hrEmployeesLoaded = false;
var HR_MANAGER_LOGINS = { '100060': 'hersh.adnan.abdulrahman', '100115': 'adnan.abdulrahman.sulaiman', '100733': 'delan.mahdi.fard' };

function hrEnsureEmployees_() {
  if (_hrEmployeesLoaded) return Promise.resolve(_hrEmployees);
  return fetchJSONRetry({ action: 'listHrEmployees', token: hrToken_() }, 1, 30000).then(function (d) {
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Could not load employees.');
    _hrEmployees = Array.isArray(d.people) ? d.people : [];
    _hrEmployeesLoaded = true;
    return _hrEmployees;
  });
}

function hrReloadEmployees_() {
  _hrEmployeesLoaded = false;
  return hrEnsureEmployees_();
}

function hrFindEmployee_(row) {
  var code = String((row && row.empCode) || '').trim();
  var name = String((row && row.empName) || '').trim().toLowerCase().replace(/\s+/g, ' ');
  var list = _hrEmployees || [];
  if (code) {
    var byCode = list.find(function (p) { return String(p.code) === code && p.active !== false; });
    if (byCode) return byCode;
  }
  if (!name) return null;
  return list.find(function (p) {
    return String(p.name || '').trim().toLowerCase().replace(/\s+/g, ' ') === name && p.active !== false;
  }) || null;
}

function hrRuleForEmployee_(person) {
  if (!person) return null;
  if (person.route !== 'line' || !person.managerCode) return { director: true };
  var mgr = (_hrEmployees || []).find(function (p) {
    return String(p.code) === String(person.managerCode) && p.active !== false;
  });
  if (!mgr) return { missingManager: person.managerName || person.name };
  return {
    assignee: {
      name: mgr.name,
      username: HR_MANAGER_LOGINS[String(mgr.code)] || ''
    }
  };
}

function hrConfirmDoneText_(jobs) {
  var directors = jobs.filter(function (job) { return job.rule.director; }).length;
  var names = {};
  jobs.forEach(function (job) {
    if (job.rule.director) return;
    names[job.rule.assignee.name] = (names[job.rule.assignee.name] || 0) + 1;
  });
  var parts = [];
  if (directors) parts.push(directors + (directors === 1 ? ' sent to the director' : ' sent to the director'));
  Object.keys(names).forEach(function (name) {
    parts.push(names[name] + ' assigned to ' + name);
  });
  return parts.join('. ') + '.';
}

function hrStaffConfirmAsk_(ids) {
  ids = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  if (!ids.length) return;
  var n = ids.length;
  hrPickConfirmRoute_().then(function (route) {
    if (!route) return;
    if (route === 'director') {
      hrRunBulkIds_(ids, function (id) { return hrStaffConfirmRequest_(id, null, true); }, {
        working: n === 1 ? 'Sending to the director…' : ('Sending ' + n + ' to the director…'),
        done: n === 1
          ? 'Sent to the director. No line manager needed.'
          : ('Sent ' + n + ' to the director. No line manager needed.'),
        tab: 'list'
      });
      return;
    }
    return hrPickLineManager_().then(function (assignee) {
      if (!assignee) return;
      hrRunBulkIds_(ids, function (id) { return hrStaffConfirmRequest_(id, assignee); }, {
        working: n === 1
          ? ('Assigning to ' + assignee.name + '…')
          : ('Assigning ' + n + ' to ' + assignee.name + '…'),
        done: n === 1
          ? ('Assigned to ' + assignee.name + '. They sign next, then it goes to the director.')
          : ('Assigned ' + n + ' to ' + assignee.name + '.'),
        tab: 'list'
      });
    });
  }).catch(function (err) {
    hrMsg_(err.message || hrT('confirmFailed', 'Confirm failed'), false);
  });
}

function hrStaffConfirmFromDirectory_(ids) {
  var unknown = [];
  var jobs = [];
  var blocked = '';
  ids.forEach(function (id) {
    var row = _hrRows.find(function (r) { return String(r.id) === String(id); });
    var person = hrFindEmployee_(row || {});
    if (!person) {
      unknown.push(id);
      return;
    }
    var rule = hrRuleForEmployee_(person);
    if (rule && rule.missingManager) {
      blocked = person.name;
      return;
    }
    jobs.push({ id: id, rule: rule });
  });
  if (blocked) {
    hrMsg_(blocked + ' needs a line manager who is still on the Employees list. Open Employees and update that person.', false);
    return;
  }
  if (!jobs.length) {
    hrStaffConfirmAsk_(unknown.length ? unknown : ids);
    return;
  }
  hrRunBulkIds_(jobs.map(function (job) { return job.id; }), function (id) {
    var job = jobs.find(function (item) { return item.id === id; });
    if (job.rule.director) return hrStaffConfirmRequest_(id, null, true);
    return hrStaffConfirmRequest_(id, job.rule.assignee);
  }, {
    working: 'Confirming ' + jobs.length + '…',
    done: hrConfirmDoneText_(jobs) + (unknown.length ? ' ' + unknown.length + ' not on the Employees list — select those again to choose.' : ''),
    tab: 'list'
  });
}

function hrStaffConfirmInbox_(ids) {
  ids = (ids || []).map(function (id) { return String(id || '').trim(); }).filter(Boolean);
  if (!ids.length) return;
  hrEnsureEmployees_().then(function () {
    hrStaffConfirmFromDirectory_(ids);
  }).catch(function () {
    hrStaffConfirmAsk_(ids);
  });
}

function hrEmployeeGroups_() {
  var seen = {};
  var out = [];
  (_hrEmployees || []).forEach(function (p) {
    var g = String(p.group || 'Employees');
    if (seen[g]) return;
    seen[g] = true;
    out.push(g);
  });
  return out;
}

function hrFitPhone_() {
  if (!window.matchMedia || !window.matchMedia('(max-width: 840px)').matches) return;
  var sb = document.getElementById('sidebar');
  if (!sb) return;
  var saved = '';
  try { saved = localStorage.getItem('empire_sidebar_collapsed') || ''; } catch (e) {}
  if (saved !== '0') sb.classList.add('collapsed');
}

function hrLabelListTables_(root) {
  if (!root || !root.querySelectorAll) return;
  root.querySelectorAll('table.hr-list-table').forEach(function (table) {
    var heads = [];
    table.querySelectorAll('thead th').forEach(function (th) {
      heads.push(String(th.textContent || '').replace(/\s+/g, ' ').trim());
    });
    table.querySelectorAll('tbody tr').forEach(function (tr) {
      var cells = tr.children;
      for (var i = 0; i < cells.length; i++) {
        if (heads[i]) cells[i].setAttribute('data-label', heads[i]);
      }
    });
  });
}

function hrFmtDays_(n) {
  if (n == null || n === '') return '—';
  var x = Number(n);
  if (!isFinite(x)) return '—';
  return String(Math.round(x * 10) / 10);
}

function hrEmployeeManagerLabel_(p) {
  if (!p || p.route !== 'line' || !p.managerCode) return 'Director';
  if (p.managerName && p.managerActive === false) return p.managerName + ' (removed)';
  return p.managerName || 'Director';
}

var _hrTeam = [];
var _hrTeamLoaded = false;
var _hrTeamNote = '';

function hrRenderTeam_() {
  var host = document.getElementById('hrTeamHost');
  var summary = document.getElementById('hrTeamSummary');
  if (!host) return;
  if (!_hrTeamLoaded) {
    host.innerHTML = '<p>Loading…</p>';
    fetchJSONRetry({ action: 'listHrTeam', token: hrToken_() }, 1, 45000).then(function (d) {
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Could not load your employees.');
      _hrTeam = Array.isArray(d.people) ? d.people : [];
      _hrTeamNote = d.message || '';
      _hrTeamLoaded = true;
      hrRenderTeam_();
    }).catch(function (err) {
      host.innerHTML = '<p>' + hrEsc_(err.message || 'Could not load your employees.') + '</p>';
    });
    return;
  }
  var q = hrVal_('hrTeamSearch').toLowerCase();
  var rows = _hrTeam.filter(function (p) {
    if (!q) return true;
    var hay = [p.code, p.name, p.job, p.department, p.section].join(' ').toLowerCase();
    return hay.indexOf(q) !== -1;
  });
  if (summary) {
    summary.textContent = hrT('teamCount', rows.length + ' employee' + (rows.length === 1 ? '' : 's'), { n: rows.length });
  }
  if (!rows.length) {
    host.innerHTML = '<p>' + hrEsc_(_hrTeamNote || hrT('teamEmpty', 'No employees are assigned to you.')) + '</p>';
    return;
  }
  var h = '<div class="hr-table-wrap"><table class="hr-list-table"><thead><tr>' +
    '<th>' + hrEsc_(hrT('colCode', 'Code')) + '</th><th>' + hrEsc_(hrT('colName', 'Name')) + '</th><th>' + hrEsc_(hrT('colJob', 'Job title')) + '</th><th>' + hrEsc_(hrT('colDepartment', 'Department')) + '</th><th>' + hrEsc_(hrT('colDivision', 'Division')) + '</th><th>' + hrEsc_(hrT('colSig', 'E-signature')) + '</th><th>' + hrEsc_(hrT('colDaysLeft', 'Days left')) + '</th><th>' + hrEsc_(hrT('colJoining', 'Joining')) + '</th>' +
    '</tr></thead><tbody>';
  rows.forEach(function (p) {
    var sig = String(p.signature || '');
    var sigCell = sig.indexOf('data:image/') === 0
      ? '<img class="hr-team-sig" alt="" src="' + hrEsc_(sig) + '">'
      : '—';
    h += '<tr><td>' + hrEsc_(p.code) + '</td><td><strong>' + hrEsc_(p.name) + '</strong></td><td>' +
      hrEsc_(p.job || '—') + '</td><td>' + hrEsc_(p.department || '—') + '</td><td>' +
      hrEsc_(p.section || '—') + '</td><td>' + sigCell + '</td><td class="hr-days-left">' +
      hrEsc_(hrFmtDays_(p.daysBalance)) + '</td><td>' + hrEsc_(hrFmtDate_(p.joiningDate)) + '</td></tr>';
  });
  h += '</tbody></table></div>';
  host.innerHTML = h;
  hrLabelListTables_(host);
}

function hrRenderEmployees_() {
  var host = document.getElementById('hrEmployeesHost');
  var summary = document.getElementById('hrEmployeesSummary');
  if (!host) return;
  if (!_hrEmployeesLoaded) {
    host.innerHTML = '<p>Loading…</p>';
    hrEnsureEmployees_().then(function () { hrRenderEmployees_(); }).catch(function (err) {
      host.innerHTML = '<p>' + hrEsc_(err.message || 'Could not load employees.') + '</p>';
    });
    return;
  }
  var q = hrVal_('hrEmpSearch').toLowerCase();
  var group = hrVal_('hrEmpGroup');
  var rows = (_hrEmployees || []).filter(function (p) {
    if (p.active === false) return false;
    if (group && String(p.group || '') !== group) return false;
    if (!q) return true;
    var hay = [p.code, p.name, p.job, p.department, p.section, hrEmployeeManagerLabel_(p)].join(' ').toLowerCase();
    return hay.indexOf(q) !== -1;
  });
  if (summary) summary.textContent = rows.length + ' employee' + (rows.length === 1 ? '' : 's');
  var groupSel = document.getElementById('hrEmpGroup');
  if (groupSel && groupSel.getAttribute('data-ready') !== '1') {
    var keep = groupSel.value;
    groupSel.innerHTML = '<option value="">All sections</option>' + hrEmployeeGroups_().map(function (g) {
      return '<option value="' + hrEsc_(g) + '">' + hrEsc_(g) + '</option>';
    }).join('');
    groupSel.value = keep;
    groupSel.setAttribute('data-ready', '1');
  }
  if (!rows.length) {
    host.innerHTML = '<p>No employees match.</p>';
    return;
  }
  var h = '<div class="hr-table-wrap"><table class="hr-list-table"><thead><tr>' +
    '<th>Code</th><th>Name</th><th>Job title</th><th>Department</th><th>Division</th><th>Days left</th><th>Joining</th><th>Line manager</th><th>Updated</th><th></th>' +
    '</tr></thead><tbody>';
  rows.forEach(function (p) {
    h += '<tr><td>' + hrEsc_(p.code) + '</td><td><strong>' + hrEsc_(p.name) + '</strong></td><td>' + hrEsc_(p.job || '—') +
      '</td><td>' + hrEsc_(p.department || '—') + '</td><td>' + hrEsc_(p.section || '—') + '</td><td>' +
      hrEsc_(hrFmtDays_(p.daysBalance)) + '</td><td>' + hrEsc_(hrFmtDate_(p.joiningDate)) + '</td><td>' +
      hrEsc_(hrEmployeeManagerLabel_(p)) + '</td><td>' + hrEsc_(p.updatedAt || '') + '</td><td><div class="hr-row-acts">' +
      '<button type="button" class="hr-btn-edit" onclick="hrEditEmployee_(\'' + hrEsc_(p.code) + '\')">Edit</button>' +
      '<button type="button" class="hr-btn-del" onclick="hrRemoveEmployee_(\'' + hrEsc_(p.code) + '\')">Remove</button>' +
      '</div></td></tr>';
  });
  h += '</tbody></table></div>';
  host.innerHTML = h;
  hrLabelListTables_(host);
}

function hrFillManagerSelect_(selected, skipCode) {
  var sel = document.getElementById('hrEmpEditManager');
  if (!sel) return;
  var html = '<option value="">Director — no line manager</option>';
  (_hrEmployees || []).forEach(function (p) {
    if (p.active === false) return;
    if (skipCode && String(p.code) === String(skipCode)) return;
    html += '<option value="' + hrEsc_(p.code) + '">' + hrEsc_(p.name) + ' (' + hrEsc_(p.code) + ')</option>';
  });
  sel.innerHTML = html;
  sel.value = selected || '';
}

function hrEditEmployee_(code) {
  code = String(code || '');
  var person = code ? (_hrEmployees || []).find(function (p) { return String(p.code) === code; }) : null;
  var wrap = document.getElementById('hrEmpEdit');
  if (!wrap) return;
  document.getElementById('hrEmpEditPrev').value = person ? person.code : '';
  document.getElementById('hrEmpEditCode').value = person ? person.code : '';
  document.getElementById('hrEmpEditName').value = person ? person.name : '';
  document.getElementById('hrEmpEditJob').value = person ? (person.job || '') : '';
  document.getElementById('hrEmpEditDept').value = person ? (person.department || '') : '';
  document.getElementById('hrEmpEditSection').value = person ? (person.section || '') : '';
  document.getElementById('hrEmpEditGroup').value = person ? (person.group || '') : '';
  document.getElementById('hrEmpEditDays').value = person && person.daysBalance != null && person.daysBalance !== '' ? hrFmtDays_(person.daysBalance) : '';
  hrFillManagerSelect_(person && person.route === 'line' ? person.managerCode : '', person ? person.code : '');
  var title = document.getElementById('hrEmpEditTitle');
  if (title) title.textContent = person ? 'Edit employee' : 'Add employee';
  hrEmpSigReset_(person ? person.code : '');
  wrap.hidden = false;
}

/* E-signature on Edit employee: upload a photo, it is cleaned into a stamp,
   and saved on the linked account (or the saved signatures list) on Save. */
var _hrEmpSig = { code: '', orig: '', cur: '', origRole: '', account: '', loading: false };

function hrEmpSigShow_() {
  var img = document.getElementById('hrEmpSigPreview');
  var none = document.getElementById('hrEmpSigNone');
  var clear = document.getElementById('hrEmpSigClear');
  var note = document.getElementById('hrEmpSigNote');
  var url = _hrEmpSig.cur;
  if (img) {
    if (url) img.src = url; else img.removeAttribute('src');
    img.hidden = !url;
  }
  if (none) {
    none.hidden = !!url;
    none.textContent = _hrEmpSig.loading ? 'Loading e-signature…' : 'No e-signature yet.';
  }
  if (clear) clear.hidden = !url;
  if (note) {
    note.textContent = _hrEmpSig.loading ? '' : _hrEmpSig.failed
      ? 'Could not load the saved e-signature. Uploading a new one replaces it.'
      : (_hrEmpSig.account
      ? 'Saved on login account “' + _hrEmpSig.account + '”. It is used when this person signs.'
      : 'No login account found for this person. It is kept in Saved e-signatures under the employee code.');
  }
}

function hrEmpSigSetRole_(role) {
  var sel = document.getElementById('hrEmpEditSigRole');
  if (!sel) return;
  Array.prototype.slice.call(sel.querySelectorAll('option[data-extra]')).forEach(function (o) { o.remove(); });
  if (role && role !== 'emp' && role !== 'line') {
    var labels = { director: 'Director box (set on Users)', hr: 'HR box (set on Users)' };
    var opt = document.createElement('option');
    opt.value = role;
    opt.textContent = labels[role] || role;
    opt.setAttribute('data-extra', '1');
    sel.appendChild(opt);
  }
  sel.value = role || 'emp';
}

function hrEmpSigReset_(code) {
  _hrEmpSig = { code: code, orig: '', cur: '', origRole: '', account: '', loading: !!code };
  hrEmpSigSetRole_('');
  hrEmpSigShow_();
  if (!code) return;
  fetchJSONRetry({ action: 'getHrEmployeeSignature', token: hrToken_(), code: code }, 1, 30000).then(function (d) {
    if (_hrEmpSig.code !== code) return;
    _hrEmpSig.loading = false;
    if (d && d.ok !== false) {
      var sig = String(d.signature || '');
      _hrEmpSig.orig = sig;
      if (!_hrEmpSig.cur) _hrEmpSig.cur = sig;
      _hrEmpSig.origRole = String(d.signatureRole || '');
      _hrEmpSig.account = String(d.account || '');
      hrEmpSigSetRole_(_hrEmpSig.origRole);
    }
    hrEmpSigShow_();
  }).catch(function () {
    if (_hrEmpSig.code !== code) return;
    _hrEmpSig.loading = false;
    _hrEmpSig.failed = true;
    hrEmpSigShow_();
  });
}

function hrEmpSigFile_(e) {
  var file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function () {
    var raw = String(reader.result || '');
    var done = function (url) {
      if (!url) {
        hrMsg_('No signature lines were found in that photo. Take a closer photo of the signature on plain paper.', false);
        return;
      }
      _hrEmpSig.cur = url;
      _hrEmpSig.loading = false;
      hrEmpSigShow_();
    };
    if (typeof empireCleanSignature === 'function') empireCleanSignature(raw, done);
    else hrProcessSigImage_(raw, done);
  };
  reader.readAsDataURL(file);
}

function hrEmpSigClear_() {
  _hrEmpSig.cur = '';
  hrEmpSigShow_();
}

function hrEmpEditClose_() {
  var wrap = document.getElementById('hrEmpEdit');
  if (wrap) wrap.hidden = true;
}

function hrEmpEditSave_() {
  var prev = hrVal_('hrEmpEditPrev');
  var managerCode = hrVal_('hrEmpEditManager');
  var daysRaw = hrVal_('hrEmpEditDays');
  // Negative days are allowed (someone who took more leave than they had, e.g. -8.5).
  if (daysRaw && !/^-?\d+(\.\d+)?$/.test(daysRaw)) {
    hrMsg_('Days left must be a number, such as 20, 18.5 or -8.5.', false);
    return;
  }
  var body = {
    action: 'saveHrEmployee',
    token: hrToken_(),
    prevCode: prev,
    code: hrVal_('hrEmpEditCode'),
    name: hrVal_('hrEmpEditName'),
    job: hrVal_('hrEmpEditJob'),
    department: hrVal_('hrEmpEditDept'),
    section: hrVal_('hrEmpEditSection'),
    group: hrVal_('hrEmpEditGroup') || hrVal_('hrEmpEditDept') || 'Employees',
    route: managerCode ? 'line' : 'director',
    managerCode: managerCode,
    daysBalance: hrVal_('hrEmpEditDays')
  };
  var sigRole = hrVal_('hrEmpEditSigRole');
  if (!_hrEmpSig.loading && (_hrEmpSig.cur !== _hrEmpSig.orig || (_hrEmpSig.cur && sigRole !== _hrEmpSig.origRole))) {
    body.signature = _hrEmpSig.cur;
    body.signatureRole = sigRole;
  }
  hrMsg_('Saving employee…', true);
  fetchJSONRetry(body, 1, 30000).then(function (d) {
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Save failed');
    hrEmpEditClose_();
    var groupSel = document.getElementById('hrEmpGroup');
    if (groupSel) groupSel.removeAttribute('data-ready');
    return hrReloadEmployees_().then(function () {
      hrMsg_(d.signatureNote === 'account'
        ? 'Employee and e-signature saved. The updated date is today.'
        : d.signatureNote === 'list'
          ? 'Employee saved. The e-signature is kept in Saved e-signatures until this person has a login account.'
          : 'Employee saved. The updated date is today.', true);
      hrRenderEmployees_();
    });
  }).catch(function (err) {
    hrMsg_(err.message || 'Save failed.', false);
  });
}

function hrRemoveEmployee_(code) {
  var person = (_hrEmployees || []).find(function (p) { return String(p.code) === String(code); });
  var label = person ? person.name : code;
  var go = function () {
    fetchJSONRetry({ action: 'removeHrEmployee', token: hrToken_(), code: code }, 1, 30000).then(function (d) {
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Remove failed');
      return hrReloadEmployees_().then(function () {
        hrMsg_(label + ' removed from the employee list.', true);
        hrRenderEmployees_();
      });
    }).catch(function (err) {
      hrMsg_(err.message || 'Remove failed.', false);
    });
  };
  var msg = 'Remove ' + label + ' from the employee list? Old leave papers stay. New leave requests will no longer find this name.';
  if (typeof uiConfirm === 'function') {
    uiConfirm(msg, { danger: true }).then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm(msg)) go();
}

function hrApplyEmployee_(person) {
  if (!person) return;
  hrSet_('hr-empName', person.name || '');
  hrSet_('hr-empCode', person.code || '');
  hrSet_('hr-empJobTitle', person.job || '');
  hrSet_('hr-empDepartment', person.department || '');
  hrSet_('hr-empDivision', person.section || '');
  var scan = document.getElementById('hr-scanEmpName');
  if (scan) scan.value = person.name || '';
  var box = document.getElementById('hrEmpSuggest');
  if (box) box.hidden = true;
}

function hrShowEmpSuggest_(input) {
  var box = document.getElementById('hrEmpSuggest');
  if (!box || !input) return;
  var q = String(input.value || '').trim().toLowerCase();
  if (q.length < 2) {
    box.hidden = true;
    return;
  }
  var hits = (_hrEmployees || []).filter(function (p) {
    if (p.active === false) return false;
    var hay = (String(p.name || '') + ' ' + String(p.code || '')).toLowerCase();
    return hay.indexOf(q) !== -1;
  }).slice(0, 8);
  if (!hits.length) {
    box.hidden = true;
    return;
  }
  box.innerHTML = hits.map(function (p) {
    return '<button type="button" data-code="' + hrEsc_(p.code) + '"><strong>' + hrEsc_(p.name) +
      '</strong><span>' + hrEsc_(p.code) + ' · ' + hrEsc_(p.job || '') + ' · ' + hrEsc_(p.department || '') +
      (p.section ? ' · ' + hrEsc_(p.section) : '') + '</span></button>';
  }).join('');
  var rect = input.getBoundingClientRect();
  box.style.left = Math.max(8, rect.left) + 'px';
  box.style.top = (rect.bottom + 4) + 'px';
  box.style.width = Math.max(rect.width, 280) + 'px';
  box.hidden = false;
  box.querySelectorAll('button').forEach(function (btn) {
    btn.addEventListener('mousedown', function (ev) {
      ev.preventDefault();
      var person = (_hrEmployees || []).find(function (p) { return String(p.code) === btn.getAttribute('data-code'); });
      hrApplyEmployee_(person);
    });
  });
}

function hrBindEmpSuggest_() {
  ['hr-empName', 'hr-scanEmpName'].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el || el.getAttribute('data-hr-suggest')) return;
    el.setAttribute('data-hr-suggest', '1');
    el.setAttribute('autocomplete', 'off');
    el.addEventListener('input', function () { hrShowEmpSuggest_(el); });
    el.addEventListener('focus', function () {
      if (String(el.value || '').trim().length >= 2) hrShowEmpSuggest_(el);
    });
  });
  if (document.body.getAttribute('data-hr-suggest-doc')) return;
  document.body.setAttribute('data-hr-suggest-doc', '1');
  document.addEventListener('click', function (ev) {
    var box = document.getElementById('hrEmpSuggest');
    if (!box || box.hidden) return;
    if (ev.target.closest && ev.target.closest('#hrEmpSuggest, #hr-empName, #hr-scanEmpName')) return;
    box.hidden = true;
  });
}

function hrAssignCancel_() {
  var wrap = document.getElementById('hrAssignPick');
  if (wrap) wrap.hidden = true;
  var finish = _hrAssignPick;
  _hrAssignPick = null;
  _hrAssignChosen = null;
  if (finish) finish(null);
}

function hrAssignOk_() {
  var finish = _hrAssignPick;
  var chosen = _hrAssignChosen;
  if (!chosen) {
    hrMsg_('Choose who should sign as line manager.', false);
    return;
  }
  var wrap = document.getElementById('hrAssignPick');
  if (wrap) wrap.hidden = true;
  _hrAssignPick = null;
  _hrAssignChosen = null;
  if (finish) finish(chosen);
}

function hrRenderAssignList_(q) {
  var list = document.getElementById('hrAssignList');
  if (!list) return;
  q = String(q || '').trim().toLowerCase();
  var html = '';
  _hrLineManagers.forEach(function (it) {
    var name = String(it.name || '');
    var user = String(it.username || '');
    var hay = (name + ' ' + user).toLowerCase();
    if (q && hay.indexOf(q) === -1) return;
    var selected = _hrAssignChosen && _hrAssignChosen.name === name;
    html += '<button type="button" class="hr-sig-pick-person' + (selected ? ' is-on' : '') + '" data-name="' + hrEsc_(name) + '">' +
      '<span><strong>' + hrEsc_(name) + '</strong><small>' +
      (it.hasAccount ? ('Account: ' + hrEsc_(user)) : 'No login matched yet — create their user with this name') +
      '</small></span></button>';
  });
  list.innerHTML = html || '<p class="hr-sig-pick-help">No names match.</p>';
  list.querySelectorAll('[data-name]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var name = btn.getAttribute('data-name');
      _hrAssignChosen = _hrLineManagers.find(function (it) { return it.name === name; }) || null;
      hrRenderAssignList_(document.getElementById('hrAssignSearch') ? document.getElementById('hrAssignSearch').value : '');
    });
  });
}

function hrPickLineManager_() {
  return hrLoadLineManagers_().then(function (items) {
    if (!items.length) {
      return Promise.reject(new Error('Could not load the line manager list.'));
    }
    return new Promise(function (resolve) {
      _hrAssignPick = resolve;
      _hrAssignChosen = null;
      var wrap = document.getElementById('hrAssignPick');
      var search = document.getElementById('hrAssignSearch');
      if (search) search.value = '';
      hrRenderAssignList_('');
      if (wrap) wrap.hidden = false;
      if (search) setTimeout(function () { search.focus(); }, 30);
    });
  });
}

function hrDeleteRequest_(id) {
  id = String(id || '').trim();
  return fetchJSONRetry({ action: 'deleteHrLeaveRequest', token: hrToken_(), id: id }, 1, 30000).then(function (d) {
    if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) {
      throw new Error('Session expired');
    }
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Delete failed');
    if (hrVal_('hr-id') === id) hrClearForm_();
    return d;
  });
}

function hrRunBulkIds_(ids, requestFn, msgs) {
  _hrBulkBusy = true;
  hrMsg_(msgs.working, true);
  var n = ids.length;
  var i = 0;
  var fail = 0;
  var lastErr = '';
  var step = function () {
    if (i >= ids.length) {
      _hrBulkBusy = false;
      _hrSelectMode = false;
      _hrSelected = {};
      hrSetListEditing_(false);
      hrRefreshLists_();
      if (msgs.tab) hrSwitchTab_(null, msgs.tab);
      if (fail) hrMsg_((n - fail) + ' done, ' + fail + ' failed' + (lastErr ? ': ' + lastErr : '.'), false);
      else hrMsg_(msgs.done, true);
      return;
    }
    requestFn(ids[i++]).then(function (d) {
      if (d && d.row) hrApplyServerRow_(d.row);
      step();
    }).catch(function (err) {
      fail++;
      lastErr = err && err.message ? err.message : String(err || 'failed');
      step();
    });
  };
  step();
}

function hrRunSelectedInbox_(kind) {
  if (_hrBulkBusy || !hrCanWrite_() || hrIsSignerOnly_()) return;
  var confirmKind = kind === 'confirm';
  var ids = hrSelectedIds_().filter(function (id) {
    var row = _hrRows.find(function (r) { return String(r.id) === String(id); });
    if (!row) return false;
    if (confirmKind) return hrStageOf_(row) === 'inbox';
    return hrCanSelectRow_(row);
  });
  if (!ids.length) {
    hrMsg_(confirmKind ? 'Select papers that still need Confirm.' : 'Select at least one paper first.', false);
    return;
  }
  var n = ids.length;
  if (!confirmKind) {
    var delMsg = 'Delete ' + n + ' selected paper' + (n === 1 ? '' : 's') + '? They move to the Recycle Bin.';
    var goDel = function () {
      hrRunBulkIds_(ids, hrDeleteRequest_, {
        working: 'Deleting ' + n + '…',
        done: 'Moved ' + n + ' to the Recycle Bin.'
      });
    };
    if (typeof uiConfirm === 'function') {
      uiConfirm(delMsg, { danger: true }).then(function (ok) { if (ok) goDel(); });
      return;
    }
    if (confirm(delMsg)) goDel();
    return;
  }
  hrStaffConfirmInbox_(ids);
  return;
}

function hrToken_() { return empireGetToken() || ''; }

function hrEsc_(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function hrVal_(id) {
  var el = document.getElementById(id);
  return el ? String(el.value || '').trim() : '';
}
function hrSet_(id, v) {
  var el = document.getElementById(id);
  if (el) el.value = v == null ? '' : String(v);
  if (el) hrSyncPaperDate_(el);
  if (id === 'hr-daysOut') hrAutosizeDaysOut_(el);
}
function hrAutosizeDaysOut_(el) {
  el = el || document.getElementById('hr-daysOut');
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = Math.max(22, el.scrollHeight) + 'px';
}
function hrIsHrStaff_() {
  return typeof empireModuleLevel === 'function' && empireModuleLevel('hr') === 'write';
}
// Per-button HR menu access from Admin → Users (HR Department → Leave requests).
// No button set at all = the normal HR menu, exactly as before. Once any button is set,
// a button on No Access is hidden. This only hides; it never shows a tab the role cannot use.
var HR_TAB_ACCESS_KEYS = {
  form: 'hr_tab_form', scan: 'hr_tab_scan', list: 'hr_tab_saved', signed: 'hr_tab_signed',
  confirmed: 'hr_tab_confirmed', done: 'hr_tab_done',
  team: 'hr_tab_team', employees: 'hr_tab_employees', report: 'hr_tab_report'
};
var HR_ARCHIVE_ACCESS_KEYS = {
  annual: 'hr_tab_arch_annual', bereavement: 'hr_tab_arch_bereavement', lateness: 'hr_tab_arch_lateness',
  marriage: 'hr_tab_arch_marriage', sick: 'hr_tab_arch_sick', unpaid: 'hr_tab_arch_unpaid',
  other: 'hr_tab_arch_other', all: 'hr_tab_arch_all'
};
function hrTabLevel_(key) {
  return typeof empireModuleLevel === 'function' ? empireModuleLevel(key) : 'none';
}
function hrTabAccessSet_() {
  var all = Object.keys(HR_TAB_ACCESS_KEYS).map(function (t) { return HR_TAB_ACCESS_KEYS[t]; })
    .concat(Object.keys(HR_ARCHIVE_ACCESS_KEYS).map(function (t) { return HR_ARCHIVE_ACCESS_KEYS[t]; }));
  return all.some(function (k) { return hrTabLevel_(k) !== 'none'; });
}
function hrArchiveAllowed_(section) {
  if (!hrTabAccessSet_()) return true;
  var key = HR_ARCHIVE_ACCESS_KEYS[String(section || '')];
  return !!key && hrTabLevel_(key) !== 'none';
}
function hrTabAllowed_(tab) {
  if (!hrTabAccessSet_()) return true;
  if (tab === 'archive') {
    return Object.keys(HR_ARCHIVE_ACCESS_KEYS).some(function (s) { return hrArchiveAllowed_(s); });
  }
  var key = HR_TAB_ACCESS_KEYS[tab];
  if (!key) return true;
  return hrTabLevel_(key) !== 'none';
}
// Leave requests on Read with no signer role: a viewer. They only see the list tabs
// that Admin → Users turned on for them. The server already blocks every change.
function hrIsHrViewer_() {
  return hrTabLevel_('hr') === 'read' && !hrIsDirector_() && !hrIsLine_() &&
    hrTabLevel_('hr_emp') === 'none' && hrTabAccessSet_();
}
var HR_VIEWER_TABS = { list: 1, confirmed: 1, done: 1, archive: 1 };
function hrCanSeeTab_(tab) {
  tab = String(tab || '');
  if (tab === 'settings') return true;
  if (!hrTabAllowed_(tab)) return false;
  if (HR_VIEWER_TABS[tab] && hrIsHrViewer_()) return true;
  if (tab === 'form') return hrIsHrStaff_() || (hrIsEmployeeWrite_() && !hrIsEmployeeOnly_());
  if (tab === 'scan') return hrIsHrStaff_();
  if (tab === 'list') return hrIsHrStaff_() || hrIsDirector_() || hrIsLine_() || hrIsEmployeeOnly_();
  if (tab === 'signed') return (hrIsLine_() || hrIsEmployeeWrite_()) && !hrIsHrStaff_();
  // Director confirmed tab removed (2026-11-09): those papers are in Saved requests / Completed request.
  if (tab === 'confirmed') return false;
  if (tab === 'done' || tab === 'archive') return hrIsHrStaff_();
  if (tab === 'employees') return hrIsHrStaff_() && !hrIsSignerOnly_();
  if (tab === 'team') return hrIsLine_() && !hrIsHrStaff_();
  if (tab === 'fingerprint') return hrIsHrStaff_() || hrIsLine_() || hrIsEmployee_();
  if (tab === 'report') return typeof hrIsAdmin_ === 'function' && hrIsAdmin_();
  return false;
}

function hrHomeTab_() {
  var home = hrRoleHomeTab_();
  if (hrCanSeeTab_(home)) return home;
  var order = ['form', 'list', 'scan', 'signed', 'confirmed', 'done', 'archive', 'team', 'employees', 'report'];
  for (var i = 0; i < order.length; i++) {
    if (hrCanSeeTab_(order[i])) return order[i];
  }
  return 'settings';
}

function hrRoleHomeTab_() {
  if (hrIsHrStaff_()) return 'form';
  if (hrIsLine_() || hrIsEmployeeOnly_()) return 'list';
  if (hrIsEmployeeWrite_()) return 'form';
  if (hrIsDirector_()) return 'list';
  return 'form';
}

function hrApplyNavAccess_() {
  var show = function (id, on) {
    var el = document.getElementById(id);
    if (el) el.style.display = on ? '' : 'none';
  };
  // Scan paper removed from the menu (2026-11-09). Old scans still open from their paper row.
  show('tabBtnScan', false);
  show('tabBtnList', hrCanSeeTab_('list'));
  show('tabBtnSigned', hrCanSeeTab_('signed'));
  show('tabBtnConfirmed', hrCanSeeTab_('confirmed'));
  show('tabBtnDone', hrCanSeeTab_('done'));
  var leaveAny = ['form', 'scan', 'list', 'signed', 'confirmed', 'done', 'archive'].some(hrCanSeeTab_);
  show('tabBtnForm', (hrIsHrStaff_() || hrIsHrViewer_()) && leaveAny);
  show('tabBtnEmployees', hrCanSeeTab_('employees'));
  show('tabBtnTeam', hrCanSeeTab_('team'));
  show('tabBtnFingerprint', hrCanSeeTab_('fingerprint'));
  show('tabBtnReport', hrCanSeeTab_('report'));
  var archiveNav = document.getElementById('hrArchiveNav');
  if (archiveNav) archiveNav.style.display = hrCanSeeTab_('archive') ? '' : 'none';
  Object.keys(HR_ARCHIVE_ACCESS_KEYS).forEach(function (section) {
    show('tabBtnArchive-' + section, hrArchiveAllowed_(section));
  });
  document.querySelectorAll('[data-hr-form-only]').forEach(function (el) {
    if (el.id === 'hrScanCardOnForm' || (el.getAttribute && el.getAttribute('onclick') && String(el.getAttribute('onclick')).indexOf("'scan'") !== -1)) {
      el.style.display = hrIsHrStaff_() ? '' : 'none';
    } else {
      el.style.display = (hrCanSeeTab_('form') && hrCanWrite_()) ? '' : 'none';
    }
  });
  var scanOnForm = document.getElementById('hrScanCardOnForm');
  if (scanOnForm) scanOnForm.style.display = hrIsHrStaff_() ? '' : 'none';
  hrListHelp_();
  hrSyncSavedFilters_();
  document.body.classList.toggle('hr-field-nav', !hrIsHrStaff_() && (hrIsLine_() || hrIsEmployeeWrite_() || hrIsDirectorOnly_()));
  if (typeof hrTourSyncButtons_ === 'function') hrTourSyncButtons_();
  if (typeof hrApplyFieldLang === 'function') hrApplyFieldLang();
  if (typeof hrTourMaybeOffer_ === 'function') hrTourMaybeOffer_();
  hrPushSync_();
}

function hrPushWant_() {
  return hrIsLine_() && !hrIsHrStaff_();
}

function hrPushShow_(mode) {
  var bar = document.getElementById('hrPushBar');
  var text = document.getElementById('hrPushText');
  var btn = document.getElementById('hrPushBtn');
  if (!bar) return;
  if (!mode) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  if (text) {
    text.textContent = mode === 'home'
      ? hrT('pushHome', 'On iPhone, tap Share, then Add to Home Screen. Open Leave from that icon and tap Allow.')
      : hrT('pushAsk', 'Allow notifications when HR assigns you a paper.');
  }
  if (btn) btn.hidden = mode !== 'ask';
}

function hrPushIos_() {
  var ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

function hrPushInstalled_() {
  if (window.navigator.standalone === true) return true;
  if (!window.matchMedia) return false;
  return window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches;
}

function hrPushSync_() {
  if (!hrPushWant_()) {
    hrPushShow_('');
    return;
  }
  if (hrPushIos_() && !hrPushInstalled_()) {
    hrPushShow_('home');
    return;
  }
  if (typeof Notification === 'undefined' || !('PushManager' in window) || !('serviceWorker' in navigator)) {
    hrPushShow_('home');
    return;
  }
  if (Notification.permission === 'granted') {
    hrPushShow_('');
    hrPushSave_(true);
    return;
  }
  if (Notification.permission === 'denied') {
    hrPushShow_('');
    return;
  }
  hrPushShow_('ask');
}

function hrPushKeyBytes_() {
  var key = typeof HR_PUSH_VAPID_KEY === 'string' ? HR_PUSH_VAPID_KEY : '';
  if (!key) return null;
  var pad = '='.repeat((4 - key.length % 4) % 4);
  var b64 = (key + pad).replace(/-/g, '+').replace(/_/g, '/');
  var raw = atob(b64);
  var out = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function hrPushSubscribe_() {
  var key = hrPushKeyBytes_();
  if (!key) return Promise.reject(new Error('Push key missing'));
  return navigator.serviceWorker.ready.then(function (reg) {
    return reg.pushManager.getSubscription().then(function (existing) {
      if (existing) return existing;
      return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    });
  }).then(function (sub) {
    return sub ? JSON.stringify(sub.toJSON()) : '';
  });
}

function hrPushSave_(silent) {
  var user = typeof empireGetUser === 'function' ? String(empireGetUser() || '').trim().toLowerCase() : '';
  var token = hrToken_();
  if (!user || !token) return;
  hrPushSubscribe_().then(function (sub) {
    if (!sub) return;
    return fetchJSONRetry({
      action: 'saveWorkerPushToken',
      token: token,
      username: user,
      fcmToken: sub,
      platform: 'web-push'
    }, 1, 30000);
  }).then(function () {
    if (!silent) hrPushShow_('');
  }).catch(function () {
    if (!silent) hrPushShow_('ask');
  });
}

function hrPushEnable_() {
  if (!hrPushWant_() || typeof Notification === 'undefined') {
    hrPushShow_('home');
    return;
  }
  Notification.requestPermission().then(function (perm) {
    if (perm === 'granted') hrPushSave_(false);
    else hrPushShow_('');
  }).catch(function () {
    hrPushShow_('ask');
  });
}

function hrListHelp_() {
  var el = document.querySelector('#list .hr-tab-help');
  if (!el) return;
  if (hrDualEmpLine_()) {
    el.innerHTML = hrT('listHelpDual', 'Select papers and <strong>Confirm selected</strong>. Your own paper is stamped in the <strong>Employee box</strong>. Someone else’s paper is stamped in the <strong>Line Manager box</strong>. Confirmed papers are saved in <strong>My e-signatures</strong>.');
  } else if (hrIsEmployeeOnly_()) {
    el.innerHTML = hrT('listHelpEmp', 'Your leave papers, and papers HR assigned to you. Stamp the <strong>Employee box</strong> on your own paper. After you confirm, the paper is saved in <strong>My e-signatures</strong> with the days, dates, and whether the director confirmed.');
  } else if (hrIsLineOnly_()) {
    el.innerHTML = hrT('listHelpLine', 'Papers HR assigned to you. <strong>Confirm selected</strong> puts your e-signature in the Line Manager box, then each paper is saved in <strong>My e-signatures</strong> and goes to the director.');
  } else if (hrIsDirectorOnly_()) {
    el.innerHTML = hrT('listHelpDirector', 'Sign papers waiting for you as director. After you confirm, they come back to HR as Completed request.');
  } else {
    el.innerHTML = 'Confirm uses the Employees list. A line manager is assigned automatically. People with no line manager go straight to the director. After the director signs, the paper comes back to Completed request.';
  }
}
function hrIsDirector_() {
  return typeof empireModuleLevel === 'function' && empireModuleLevel('hr_director') !== 'none';
}
function hrIsDirectorOnly_() {
  return hrIsDirector_() && !hrIsHrStaff_();
}
function hrIsLine_() {
  return typeof empireModuleLevel === 'function' && empireModuleLevel('hr_line') !== 'none';
}
function hrIsEmployee_() {
  return typeof empireModuleLevel === 'function' && empireModuleLevel('hr_emp') !== 'none';
}
function hrIsEmployeeWrite_() {
  return typeof empireModuleLevel === 'function' && empireModuleLevel('hr_emp') === 'write';
}
function hrDualEmpLine_() {
  return hrIsEmployeeWrite_() && hrIsLine_();
}
function hrIsEmployeeOnly_() {
  return hrIsEmployeeWrite_() && !hrIsHrStaff_() && !hrIsDirector_() && !hrIsLine_();
}
function hrIsLineOnly_() {
  return hrIsLine_() && !hrIsHrStaff_() && !hrIsDirector_();
}
function hrIsSignerOnly_() {
  return hrIsDirectorOnly_() || (hrIsLineOnly_() && !hrIsEmployeeWrite_());
}
function hrMe_() {
  return typeof empireGetUser === 'function' ? String(empireGetUser() || '').trim().toLowerCase() : '';
}
function hrAssignedUser_(row) {
  var assign = row && row.entitlements && row.entitlements.__assign;
  if (assign && (assign.skipLine || assign.skip)) return '';
  var from = row && row.lineManagerUser;
  if (from) return String(from).trim().toLowerCase();
  return assign && assign.username ? String(assign.username).trim().toLowerCase() : '';
}
function hrPaperAssignedToMe_(row) {
  var me = hrMe_();
  if (!me) return false;
  if (hrAssignedUser_(row) === me) return true;
  return hrUsernameMatchesEmployee_(me, hrAssignedName_(row), {});
}
function hrAssignedName_(row) {
  var assign = row && row.entitlements && row.entitlements.__assign;
  if (assign && (assign.skipLine || assign.skip)) return '';
  if (assign && assign.name) return String(assign.name);
  return String((row && row.lineManagerName) || '');
}
function hrAccountSig_() {
  return typeof empireGetSignature === 'function' ? String(empireGetSignature() || '').trim() : '';
}
function hrAccountDirectorSig_() {
  return hrAccountSig_();
}
function hrAccountSigSlot_() {
  if (hrDualEmpLine_()) return '';
  var role = typeof empireGetSignatureRole === 'function' ? empireGetSignatureRole() : '';
  role = String(role || '').trim().toLowerCase();
  if (role === 'employee') role = 'emp';
  if (role === 'line_manager' || role === 'manager') role = 'line';
  if (role === 'emp' || role === 'line' || role === 'director' || role === 'hr') return role;
  if (hrIsDirector_()) return 'director';
  if (hrIsLine_()) return 'line';
  if (hrIsEmployeeWrite_()) return 'emp';
  if (hrIsHrStaff_()) return 'hr';
  return '';
}

var _hrSavedSigs = [];
var _hrSavedSigsLoaded = false;
var _hrSigPickSlot = '';

function hrLoadSavedSigs_(cb) {
  if (_hrSavedSigsLoaded) {
    if (cb) cb(_hrSavedSigs);
    return;
  }
  var token = hrToken_();
  if (!token) {
    if (cb) cb([]);
    return;
  }
  fetchJSONRetry({ action: 'listHrSignatures', token: token }, 1, 30000)
    .then(function (d) {
      _hrSavedSigsLoaded = true;
      _hrSavedSigs = (d && d.ok && Array.isArray(d.signatures)) ? d.signatures : [];
      if (cb) cb(_hrSavedSigs);
    })
    .catch(function () {
      if (cb) cb(_hrSavedSigs);
    });
}

function hrSigsForSlot_(slot) {
  return (_hrSavedSigs || []).filter(function (s) {
    return s && s.signature && String(s.signatureRole || '') === slot;
  });
}

function hrStampSlot_(slot, url, who) {
  url = String(url || '').trim();
  if (!url || !slot) return;
  _hrSigs[slot] = url;
  if (slot === 'director') {
    if (_hrScan && _hrScan.url) {
      hrApplyDirectorOnly_(url, false);
      return;
    }
    hrRenderSig_('director');
    if (!hrVal_('hr-directorName')) {
      hrSet_('hr-directorName', who || (typeof empireGetUser === 'function' ? empireGetUser() : ''));
    }
    if (!hrVal_('hr-directorSignedAt')) hrSet_('hr-directorSignedAt', hrToday_());
    hrSet_('hr-directorStatus', 'approved');
    return;
  }
  hrRenderSig_(slot);
  if (hrDualEmpLine_() && url) {
    if (slot === 'emp' && _hrSigs.line === url) {
      _hrSigs.line = '';
      hrRenderSig_('line');
    }
    if (slot === 'line' && _hrSigs.emp === url) {
      _hrSigs.emp = '';
      hrRenderSig_('emp');
    }
  }
  if (slot === 'emp' && !hrVal_('hr-empSignedAt')) hrSet_('hr-empSignedAt', hrToday_());
  if (slot === 'line') {
    if (who && !hrVal_('hr-lineManagerName')) hrSet_('hr-lineManagerName', who);
    if (!hrVal_('hr-lineManagerSignedAt')) hrSet_('hr-lineManagerSignedAt', hrToday_());
    if (!hrVal_('hr-lineManagerStatus')) hrSet_('hr-lineManagerStatus', 'approved');
  }
  if (slot === 'hr' && !hrVal_('hr-hrSignedAt')) hrSet_('hr-hrSignedAt', hrToday_());
}

function hrSigPickClose_() {
  _hrSigPickSlot = '';
  var el = document.getElementById('hrSigPick');
  if (el) el.hidden = true;
}

function hrSigPickUpload_(slot) {
  slot = slot || _hrSigPickSlot;
  hrSigPickClose_();
  if (!slot) return;
  var inp = document.getElementById('hr-sig-file');
  if (!inp) return;
  inp.setAttribute('data-slot', slot);
  inp.click();
}

function hrSigPickChoose_(username) {
  var slot = _hrSigPickSlot;
  var found = (_hrSavedSigs || []).find(function (s) {
    return s && String(s.username || '') === String(username || '');
  });
  hrSigPickClose_();
  if (!slot || !found || !found.signature) return;
  hrStampSlot_(slot, found.signature, found.username);
  hrMsg_('Placed ' + found.username + '’s account e-signature.', true);
}

function hrSigPickOpen_(slot, choices) {
  _hrSigPickSlot = slot;
  var labels = { emp: 'Employee', line: 'Line Manager', director: 'Director', hr: 'HR' };
  var wrap = document.getElementById('hrSigPick');
  var title = document.getElementById('hrSigPickTitle');
  var help = document.getElementById('hrSigPickHelp');
  var list = document.getElementById('hrSigPickList');
  if (!wrap || !list) {
    hrSigPickUpload_(slot);
    return;
  }
  if (title) title.textContent = (labels[slot] || 'Signature') + ' e-signature';
  if (help) help.textContent = 'Pick a saved account, or upload a photo.';
  list.innerHTML = choices.map(function (s) {
    var name = String(s.username || '');
    return '<button type="button" class="hr-sig-pick-person" data-user="' + hrEsc_(name) + '">' +
      '<img src="' + hrEsc_(s.signature) + '" alt="">' +
      '<span>' + hrEsc_(name) + '</span></button>';
  }).join('');
  list.querySelectorAll('[data-user]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      hrSigPickChoose_(btn.getAttribute('data-user'));
    });
  });
  wrap.hidden = false;
}

function hrCanStampSlot_(slot) {
  if (slot === 'director') return hrDirectorCanSign_() || (hrIsHrStaff_() && !hrPaperLocked_());
  if (slot === 'hr') return hrIsHrStaff_() && !hrIsSignerOnly_() && !hrPaperLocked_();
  if (slot === 'line') return hrLineCanSign_() || (hrIsHrStaff_() && !hrIsSignerOnly_() && !hrPaperLocked_());
  if (slot === 'emp') {
    if (!(hrIsEmployeeWrite_() || (hrIsHrStaff_() && !hrIsSignerOnly_()))) return false;
    if (hrIsEmployeeOnly_()) {
      var openId = hrVal_('hr-id');
      var openRow = openId && (_hrRows || []).find(function (r) { return String(r.id) === String(openId); });
      return hrCanEmpStampRow_(openRow);
    }
    return !hrPaperLocked_();
  }
  return false;
}

function hrOwnStampForClickedBox_(slot) {
  if (!hrAccountSig_()) return false;
  if (slot === 'emp') {
    if (!hrIsEmployeeWrite_()) return false;
    if (hrIsEmployeeOnly_()) {
      var openId = hrVal_('hr-id');
      var openRow = openId && (_hrRows || []).find(function (r) { return String(r.id) === String(openId); });
      return hrCanEmpStampRow_(openRow);
    }
    return !hrPaperLocked_();
  }
  if (slot === 'line') return hrLineCanSign_();
  if (slot === 'director') return hrDirectorCanSign_();
  if (slot === 'hr') return hrIsHrStaff_() && !hrIsSignerOnly_() && !hrPaperLocked_();
  return false;
}

function hrRememberAccountSig_(url) {
  url = String(url || '').trim();
  if (!url) return;
  if (typeof empireSetSignature === 'function') empireSetSignature(url);
  else if (typeof empireAuthSet === 'function') empireAuthSet('signature', url);
  var token = hrToken_();
  if (!token) return;
  fetchJSONRetry({ action: 'saveMySignature', token: token, signature: url }, 1, 30000)
    .then(function (d) {
      if (d && d.ok && d.signature) {
        if (typeof empireSetSignature === 'function') empireSetSignature(d.signature);
        else if (typeof empireAuthSet === 'function') empireAuthSet('signature', String(d.signature));
      }
    })
    .catch(function () {});
}

function hrApplyAccountDirectorSig_(row) {
  if (!hrDirectorCanSign_(row)) return;
  var saved = hrAccountSig_();
  if (!saved) return;
  _hrSigs.director = saved;
  if (_hrScan && _hrScan.url && !_hrScan.directorSig) {
    var pos = hrDirectorBoxPos_();
    _hrScan.directorSig = saved;
    if (hrScanLooksDefault_(_hrScan)) {
      _hrScan.x = pos.x;
      _hrScan.y = pos.y;
      _hrScan.w = pos.w;
      _hrScan.h = pos.h;
    }
  }
  if (!hrVal_('hr-directorName')) {
    hrSet_('hr-directorName', typeof empireGetUser === 'function' ? empireGetUser() : '');
  }
  if (!hrVal_('hr-directorSignedAt')) hrSet_('hr-directorSignedAt', hrToday_());
  hrSet_('hr-directorStatus', 'approved');
}

function hrApplyAccountHrSig_(row) {
  if (!hrIsHrStaff_() || hrIsSignerOnly_()) return;
  if (hrPaperLocked_(row)) return;
  if (hrAccountSigSlot_() && hrAccountSigSlot_() !== 'hr') return;
  if (_hrSigs.hr) return;
  var saved = hrAccountSig_();
  if (!saved) return;
  _hrSigs.hr = saved;
  if (!hrVal_('hr-hrSignedAt')) hrSet_('hr-hrSignedAt', hrToday_());
}

function hrApplyAccountSlotSig_(row) {
  if (hrDualEmpLine_()) return;
  var slot = hrAccountSigSlot_();
  var saved = hrAccountSig_();
  if (!slot || !saved) return;
  if (slot === 'director') {
    hrApplyAccountDirectorSig_(row);
    return;
  }
  if (slot === 'line') {
    hrApplyAccountLineSig_(row);
    return;
  }
  if (slot === 'hr') {
    hrApplyAccountHrSig_(row);
    return;
  }
  if (slot !== 'emp') return;
  if (hrIsEmployeeOnly_()) {
    if (!row || !row.id || !hrCanEmpStampRow_(row)) return;
  } else if (hrPaperLocked_(row)) {
    return;
  }
  if (_hrSigs[slot]) return;
  hrStampSlot_(slot, saved, typeof empireGetUser === 'function' ? empireGetUser() : '');
}

function hrApplyAccountLineSig_(row) {
  if (!hrLineCanSign_(row)) return;
  var saved = hrAccountSig_();
  if (!saved) return;
  _hrSigs.line = saved;
  var who = hrAssignedName_(row) || (typeof empireGetUser === 'function' ? empireGetUser() : '');
  if (who && !hrVal_('hr-lineManagerName')) hrSet_('hr-lineManagerName', who);
  if (!hrVal_('hr-lineManagerSignedAt')) hrSet_('hr-lineManagerSignedAt', hrToday_());
  hrSet_('hr-lineManagerStatus', 'approved');
  hrRenderSig_('line');
}

function hrStageOf_(r) {
  var s = String((r && r.status) || 'submitted');
  if (s === 'pending_line') return 'pending_line';
  if (s === 'pending_director') return 'pending_director';
  if (s === 'completed' || s === 'processed' || s === 'director_approved') return 'completed';
  if (s === 'rejected') return 'rejected';
  return 'inbox';
}
function hrPaperLocked_(row) {
  var st = row ? String(row.status || '') : hrVal_('hr-status');
  return hrStageOf_({ status: st }) !== 'inbox';
}
function hrDirectorCanSign_(row) {
  var st = row ? String(row.status || '') : hrVal_('hr-status');
  return hrIsDirector_() && st === 'pending_director';
}
function hrLineCanSign_(row) {
  row = row || _hrRows.find(function (r) { return String(r.id) === String(hrVal_('hr-id') || ''); });
  var st = row ? String(row.status || '') : hrVal_('hr-status');
  if (st !== 'pending_line') return false;
  return hrPaperAssignedToMe_(row || {});
}

var HR_DIR_CELL = { x: 0.695, y: 0.402, w: 0.175, h: 0.036 };
var HR_DIR_SIG_PLACE_KEY = 'egs-hr-dir-sig-place';

function hrDirectorCellPos_() {
  return { x: HR_DIR_CELL.x, y: HR_DIR_CELL.y, w: HR_DIR_CELL.w, h: HR_DIR_CELL.h };
}

function hrScanPlaceTooLow_(scan) {
  var y = Number(scan && scan.y);
  return isFinite(y) && y > 0.445;
}

function hrScanNeedsSnap_(scan) {
  return hrScanLooksDefault_(scan) || hrScanPlaceOversized_(scan) || hrScanPlaceTooLow_(scan);
}

function hrLockDirectorStampPlace_(place, row) {
  var cell = hrDirectorCellPos_();
  var n = hrVac2PageOf_(place, row);
  var pos = n ? hrVac2DirBox_(n) : (place || cell);
  var x = Number(pos && pos.x);
  var y = Number(pos && pos.y);
  if (!isFinite(x)) x = cell.x;
  if (!isFinite(y)) y = cell.y;
  x = Math.max(0, Math.min(1 - cell.w, x));
  y = Math.max(0, Math.min(1 - cell.h, y));
  return { x: x, y: y, w: cell.w, h: cell.h };
}

function hrDirectorBoxPos_() {
  var n = hrVac2PageOf_(_hrScan);
  if (n) return hrLockDirectorStampPlace_(hrVac2DirBox_(n));
  return hrDirectorCellPos_();
}

function hrNormScanPlace_(raw) {
  raw = raw || {};
  var cell = hrDirectorCellPos_();
  var x = Number(raw.x);
  var y = Number(raw.y);
  var w = Number(raw.w);
  var h = Number(raw.h);
  if (!isFinite(x)) x = cell.x;
  if (!isFinite(y)) y = cell.y;
  if (!isFinite(w) || w <= 0) w = cell.w;
  if (!isFinite(h) || h <= 0) h = cell.h;
  w = Math.max(0.04, Math.min(0.8, w));
  h = Math.max(0.02, Math.min(0.5, h));
  x = Math.max(0, Math.min(1 - w, x));
  y = Math.max(0, Math.min(1 - h, y));
  return { x: x, y: y, w: w, h: h };
}

function hrScanLooksDefault_(scan) {
  var x = Number(scan && scan.x);
  var y = Number(scan && scan.y);
  var w = Number(scan && scan.w);
  var h = Number(scan && scan.h);
  if (!isFinite(x) || !isFinite(y)) return true;
  if (x === 0.56 && y === 0.36) return true;
  if (x === 0.55 && y === 0.40 && (!isFinite(w) || w === 0.22 || w === 0.2)) return true;
  if (h === 0.08 && (x === 0.55 || x === 0.56)) return true;
  return false;
}

function hrScanPlaceOversized_(scan) {
  var w = Number(scan && scan.w);
  var h = Number(scan && scan.h);
  var x = Number(scan && scan.x);
  if (isFinite(h) && h > 0.055) return true;
  if (isFinite(w) && w > 0.28) return true;
  if (isFinite(x) && x < 0.60) return true;
  return false;
}

function hrScanDisplayPlace_(scan, row) {
  var n = hrVac2PageOf_(scan, row);
  if (n) return hrLockDirectorStampPlace_(hrVac2DirBox_(n), row);
  return hrDirectorCellPos_();
}

function hrMountDirSig_(parent, scan, row) {
  if (!parent || !scan || !scan.directorSig) return null;
  var pos = hrScanDisplayPlace_(scan, row);
  var box = document.createElement('div');
  box.className = 'hr-scan-dir-box hr-scan-dir-locked';
  box.style.left = (pos.x * 100) + '%';
  box.style.top = (pos.y * 100) + '%';
  box.style.width = (pos.w * 100) + '%';
  box.style.height = (pos.h * 100) + '%';
  var sig = document.createElement('img');
  sig.className = 'hr-scan-dir-sig';
  sig.alt = 'Director e-signature';
  sig.draggable = false;
  sig.src = scan.directorSig;
  box.appendChild(sig);
  parent.appendChild(box);
  return box;
}

function hrLoadDirSigPlace_() {
  try {
    var o = JSON.parse(localStorage.getItem(HR_DIR_SIG_PLACE_KEY) || '');
    if (!o || typeof o !== 'object') return null;
    return hrLockDirectorStampPlace_(o);
  } catch (err) {
    return null;
  }
}

function hrSaveDirSigPlace_(place) {
  try {
    localStorage.setItem(HR_DIR_SIG_PLACE_KEY, JSON.stringify(hrLockDirectorStampPlace_(place || _hrScan)));
  } catch (err) { /* ignore */ }
}

function hrScanPayloadForConfirm_(row, sig) {
  hrRepairRowScan_(row);
  var rowScan = hrRowScan_(row);
  var samePaper = !!(row && _hrScan && _hrScan.url && (
    String(hrVal_('hr-id') || '') === String(row.id || '') ||
    (rowScan && String(_hrScan.url) === String(rowScan.url))
  ));
  var live = samePaper && _hrScan.url;
  var scan = live ? _hrScan : rowScan;
  if (!scan || !scan.url) return null;
  var pos = hrLockDirectorStampPlace_(hrScanDisplayPlace_(scan, row), row);
  hrSaveDirSigPlace_(pos);
  var url = String(scan.url || '');
  if ((!url || url.indexOf('data:') === 0) && rowScan && rowScan.url && rowScan.url.indexOf('data:') !== 0) {
    url = rowScan.url;
  }
  return {
    url: url,
    x: pos.x,
    y: pos.y,
    w: pos.w,
    h: pos.h
  };
}

function hrDirectorSigForConfirm_(row) {
  var sig = hrAccountDirectorSig_();
  if (sig) return sig;
  if (row && String(hrVal_('hr-id') || '') === String(row.id || '') && _hrSigs && _hrSigs.director) {
    return String(_hrSigs.director || '').trim();
  }
  if (row && row.entitlements && row.entitlements.__sigs) {
    return String(row.entitlements.__sigs.director || '').trim();
  }
  return '';
}
function hrCanWrite_() {
  if (hrIsHrViewer_()) return false;
  if (hrIsDirectorOnly_()) return false;
  if (hrIsEmployeeOnly_()) return false;
  if (hrIsEmployeeWrite_()) return true;
  if (hrIsSignerOnly_()) return false;
  var p = typeof empireGetPerms === 'function' ? empireGetPerms() : {};
  if (p.add === false && p.edit === false) return false;
  return _hrCanWrite;
}
var HR_MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
var HR_MONTHS_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function hrToday_() {
  var d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function hrFmtPaperDate_(iso) {
  var s = String(iso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  var day = parseInt(s.slice(8, 10), 10);
  var month = parseInt(s.slice(5, 7), 10);
  if (!day || month < 1 || month > 12) return '';
  return day + '-' + HR_MONTHS_SHORT[month - 1] + '-' + s.slice(0, 4);
}
function hrFmtAbsenceDate_(iso) {
  var s = String(iso || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  var day = parseInt(s.slice(8, 10), 10);
  var month = parseInt(s.slice(5, 7), 10);
  if (!day || month < 1 || month > 12) return '';
  return day + '-' + HR_MONTHS_TITLE[month - 1] + '-' + s.slice(2, 4);
}
function hrFmtDate_(iso) {
  return hrFmtPaperDate_(iso) || String(iso || '').trim() || '—';
}
// 2026-12-01: Saved requests list "Created date" column (list only, paper unchanged).
function hrCreatedCellHtml_(raw) {
  var s = String(raw || '').trim();
  if (!s) return '—';
  var d = new Date(s);
  if (isNaN(d.getTime())) return hrEsc_(hrFmtDate_(s.slice(0, 10)));
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var ymd = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  var time = /\d{1,2}:\d{2}/.test(s) ? pad(d.getHours()) + ':' + pad(d.getMinutes()) : '';
  return hrEsc_(hrFmtDate_(ymd)) +
    (time ? '<div style="color:var(--text-soft);font-size:12px;">' + hrEsc_(time) + '</div>' : '');
}
function hrSyncPaperDate_(el) {
  if (!el || !el.id) return;
  var view = document.getElementById(el.id + '-view');
  if (!view) return;
  view.value = (el.id === 'hr-startDate' || el.id === 'hr-endDate')
    ? hrFmtAbsenceDate_(el.value)
    : hrFmtPaperDate_(el.value);
}
function hrSyncAllPaperDates_() {
  ['hr-startDate', 'hr-endDate', 'hr-hrSignedAt'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) hrSyncPaperDate_(el);
  });
}
function hrOpenPaperDate_(id) {
  if (id === 'hr-hrSignedAt') return;
  if (!hrCanWrite_()) return;
  var el = document.getElementById(id);
  if (!el) return;
  if (typeof el.showPicker === 'function') {
    try { el.showPicker(); return; } catch (err) { /* fall through */ }
  }
  el.focus();
}
function hrDaysNum_(raw) {
  var s = String(raw || '').trim().toLowerCase();
  if (!s) return 0;
  if (s.indexOf('half') !== -1) return 0.5;
  var hour = s.match(/^(\d+(?:\.\d+)?)\s*h/);
  if (hour) return parseFloat(hour[1]) / 8;
  var min = s.match(/^(\d+(?:\.\d+)?)\s*m/);
  if (min) return parseFloat(min[1]) / (8 * 60);
  var n = parseFloat(s);
  return isNaN(n) ? 0 : n;
}
function hrSelectedLeaveType_() {
  return hrVal_('hr-leaveType');
}
function hrMsg_(text, ok) {
  ['hrFormMsg', 'hrScanMsg', 'hrListMsg'].forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.className = 'hr-form-msg' + (text ? (ok ? ' ok' : ' err') : '');
    el.textContent = text || '';
  });
}

function hrRenderLeaveTypes_(selected) {
  var sel = document.getElementById('hr-leaveType');
  var want = selected || 'Lateness';
  if (sel) {
    sel.innerHTML = HR_LEAVE_TYPES.map(function (t) {
      return '<option value="' + hrEsc_(t.id) + '">' + hrEsc_(t.label) + '</option>';
    }).join('');
    sel.value = want;
    if (sel.value !== want) sel.value = 'Lateness';
  }
  hrOnLeaveType_();
}

function hrEmptySigs_() {
  return { emp: '', line: '', director: '', hr: '' };
}

function hrStampImgHtml_(url) {
  url = String(url || '').trim();
  if (!url) return '';
  return '<img src="' + url + '" alt="" draggable="false">';
}

function hrRenderSig_(slot) {
  var pad = document.getElementById('hr-sig-' + slot);
  if (!pad) return;
  pad.innerHTML = hrStampImgHtml_(_hrSigs[slot] || '');
}

function hrRenderAllSigs_() {
  ['emp', 'line', 'director', 'hr'].forEach(hrRenderSig_);
}

function hrOpenSig_(slot) {
  if (_hrSigs[slot] && hrPaperLocked_()) {
    hrMsg_('This e-signature is locked on this paper.', true);
    return;
  }
  if (!hrCanStampSlot_(slot)) {
    if (hrIsEmployeeOnly_() && slot !== 'emp') {
      hrMsg_('This account can only stamp the Employee box.', false);
      return;
    }
    if (slot === 'line' && hrIsLine_() && !hrLineCanSign_()) {
      hrMsg_('This paper is not waiting for you as line manager. Use the Employee box if you are signing as the employee.', false);
    }
    return;
  }
  var ownSig = hrAccountSig_();
  if (ownSig && hrOwnStampForClickedBox_(slot)) {
    hrStampSlot_(slot, ownSig, typeof empireGetUser === 'function' ? empireGetUser() : '');
    if (slot === 'emp') hrMsg_('Your e-signature was placed in the Employee box.', true);
    else if (slot === 'line') hrMsg_('Your e-signature was placed in the Line Manager box.', true);
    else hrMsg_('Your account e-signature was placed.', true);
    return;
  }
  var ownSlot = hrAccountSigSlot_() === slot;
  var directorSelf = slot === 'director' && hrDirectorCanSign_();
  var lineSelf = slot === 'line' && hrLineCanSign_();
  if (ownSig && ownSlot && (slot !== 'director' || directorSelf) && (slot !== 'line' || lineSelf || hrIsHrStaff_())) {
    hrStampSlot_(slot, ownSig, typeof empireGetUser === 'function' ? empireGetUser() : '');
    hrMsg_('Your account e-signature was placed.', true);
    return;
  }
  // 2026-11-09 (E2 + E3): Employee / Line Manager boxes never open the list of other people's
  // signatures. Only the person themselves stamps their own box with their own account.
  if (slot === 'emp' || slot === 'line') {
    var mine = ownSlot || hrOwnStampForClickedBox_(slot) || (slot === 'line' && lineSelf);
    if (mine && !ownSig) {
      hrMsg_('Upload your e-signature once. It is saved on this account for next time.', true);
      hrSigPickUpload_(slot);
      return;
    }
    hrMsg_(slot === 'emp'
      ? 'Only the employee can sign the Employee box, with their own account.'
      : 'Only the line manager can sign the Line Manager box, with their own account.', false);
    return;
  }
  hrLoadSavedSigs_(function () {
    var choices = hrSigsForSlot_(slot);
    if (slot === 'director' && !directorSelf) choices = [];
    if (slot === 'line' && lineSelf) choices = [];
    if (choices.length) {
      hrSigPickOpen_(slot, choices);
      return;
    }
    if ((ownSlot || hrOwnStampForClickedBox_(slot)) && !ownSig) {
      hrMsg_('Upload your e-signature once. It is saved on this account for next time.', true);
    }
    hrSigPickUpload_(slot);
  });
}

function hrProcessSigImage_(dataUrl, cb) {
  var img = new Image();
  img.onload = function () {
    try {
      var maxW = 900;
      var maxH = 360;
      var w = img.naturalWidth || img.width;
      var h = img.naturalHeight || img.height;
      var scale = Math.min(1, maxW / w, maxH / h);
      var cw = Math.max(1, Math.round(w * scale));
      var ch = Math.max(1, Math.round(h * scale));
      var canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.clearRect(0, 0, cw, ch);
      ctx.drawImage(img, 0, 0, cw, ch);
      var imageData = ctx.getImageData(0, 0, cw, ch);
      var d = imageData.data;
      var minX = cw;
      var minY = ch;
      var maxX = 0;
      var maxY = 0;
      var found = false;
      for (var i = 0; i < d.length; i += 4) {
        var r = d[i];
        var g = d[i + 1];
        var b = d[i + 2];
        var a = d[i + 3];
        if (a < 8) {
          d[i + 3] = 0;
          continue;
        }
        var lum = 0.299 * r + 0.587 * g + 0.114 * b;
        var ink = Math.max(0, Math.min(1, (205 - lum) / 95));
        if (ink < 0.12) {
          d[i] = 0;
          d[i + 1] = 0;
          d[i + 2] = 0;
          d[i + 3] = 0;
          continue;
        }
        d[i] = 16;
        d[i + 1] = 38;
        d[i + 2] = 125;
        d[i + 3] = Math.round(Math.pow(ink, 0.85) * 255);
        var px = (i / 4) % cw;
        var py = Math.floor((i / 4) / cw);
        if (px < minX) minX = px;
        if (py < minY) minY = py;
        if (px > maxX) maxX = px;
        if (py > maxY) maxY = py;
        found = true;
      }
      ctx.putImageData(imageData, 0, 0);
      if (!found) {
        cb(canvas.toDataURL('image/png'));
        return;
      }
      var pad = 4;
      minX = Math.max(0, minX - pad);
      minY = Math.max(0, minY - pad);
      maxX = Math.min(cw - 1, maxX + pad);
      maxY = Math.min(ch - 1, maxY + pad);
      var tw = Math.max(1, maxX - minX + 1);
      var th = Math.max(1, maxY - minY + 1);
      var out = document.createElement('canvas');
      out.width = tw;
      out.height = th;
      var octx = out.getContext('2d');
      octx.clearRect(0, 0, tw, th);
      octx.drawImage(canvas, minX, minY, tw, th, 0, 0, tw, th);
      cb(out.toDataURL('image/png'));
    } catch (err) {
      cb(dataUrl);
    }
  };
  img.onerror = function () { cb(dataUrl); };
  img.src = dataUrl;
}

function hrOnSigFile_(e) {
  var file = e.target.files && e.target.files[0];
  var slot = e.target.getAttribute('data-slot');
  e.target.value = '';
  if (!file || !slot) return;
  var reader = new FileReader();
  reader.onload = function () {
    var raw = String(reader.result || '');
    var place = function (url) {
      if (slot === 'line' || slot === 'director') {
        hrStampSlot_(slot, url, typeof empireGetUser === 'function' ? empireGetUser() : '');
      } else {
        _hrSigs[slot] = url;
        hrRenderSig_(slot);
        if (slot === 'hr' && !hrVal_('hr-hrSignedAt')) hrSet_('hr-hrSignedAt', hrToday_());
        if (slot === 'emp' && !hrVal_('hr-empSignedAt')) hrSet_('hr-empSignedAt', hrToday_());
      }
      if (hrAccountSigSlot_() === slot) {
        hrRememberAccountSig_(url);
        hrMsg_('E-signature saved on your account.', true);
      }
    };
    place(raw);
  };
  reader.readAsDataURL(file);
}

function hrEmptyEntitlements_() {
  var o = {};
  HR_ENTITLE_KEYS.forEach(function (r) {
    o[r.key] = { annualBalance: '', available: '', requested: '', remaining: '' };
  });
  return o;
}

function hrRenderEntitlements_(data) {
  data = data || hrEmptyEntitlements_();
  var body = document.getElementById('hrEntitleBody');
  if (!body) return;
  body.innerHTML = HR_ENTITLE_KEYS.filter(function (r) { return r.key !== 'lateness'; }).map(function (r) {
    var row = data[r.key] || {};
    return '<tr>' +
      '<td class="lab"><span class="hr-lbl">' + hrEsc_(r.label) + '</span></td>' +
      '<td><input class="hr-cell-input" data-ent="' + r.key + '" data-col="annualBalance" value="' + hrEsc_(row.annualBalance || '') + '" readonly tabindex="-1"></td>' +
      '<td><input class="hr-cell-input" data-ent="' + r.key + '" data-col="available" value="' + hrEsc_(row.available || '') + '" readonly tabindex="-1"></td>' +
      '<td><input class="hr-cell-input" data-ent="' + r.key + '" data-col="requested" value="' + hrEsc_(row.requested || '') + '" readonly tabindex="-1"></td>' +
      '<td><input class="hr-cell-input" data-ent="' + r.key + '" data-col="remaining" value="' + hrEsc_(row.remaining || '') + '" readonly tabindex="-1"></td>' +
      '</tr>';
  }).join('');
}

function hrReadEntitlements_() {
  var out = hrEmptyEntitlements_();
  document.querySelectorAll('#hrEntitleBody input[data-ent]').forEach(function (el) {
    var k = el.getAttribute('data-ent');
    var c = el.getAttribute('data-col');
    if (out[k] && c) out[k][c] = String(el.value || '').trim();
  });
  if (_hrSigs.emp || _hrSigs.line || _hrSigs.director || _hrSigs.hr) {
    out.__sigs = {
      emp: _hrSigs.emp || '',
      line: _hrSigs.line || '',
      director: _hrSigs.director || '',
      hr: _hrSigs.hr || ''
    };
  }
  if (_hrScan.url) {
    out.__scan = {
      url: _hrScan.url,
      directorSig: _hrScan.directorSig || _hrSigs.director || '',
      x: _hrScan.x,
      y: _hrScan.y,
      w: _hrScan.w,
      h: _hrScan.h
    };
  }
  var currentId = hrVal_('hr-id');
  var current = (_hrRows || []).find(function (r) { return String(r.id) === String(currentId); });
  if (current && current.entitlements && current.entitlements.__archive) {
    out.__archive = current.entitlements.__archive;
  }
  return out;
}

function hrRecalcRemain_(_key) {
  return;
}

function hrOnLeaveType_() {
  var type = hrSelectedLeaveType_();
  var other = document.getElementById('hr-leaveOther');
  if (other) other.style.display = type === 'Other' ? '' : 'none';
}

function hrOnDatesChange_() {
  var start = hrVal_('hr-startDate');
  var end = hrVal_('hr-endDate') || start;
  if (!start) return;
  if (end && end < start) hrSet_('hr-endDate', start);
  end = hrVal_('hr-endDate') || start;
  if (hrVal_('hr-daysOut')) return;
  var a = new Date(start + 'T00:00:00');
  var b = new Date(end + 'T00:00:00');
  if (isNaN(a.getTime()) || isNaN(b.getTime())) return;
  var days = Math.round((b - a) / 86400000) + 1;
  if (days > 0) hrSet_('hr-daysOut', String(days));
  hrOnLeaveType_();
}

function hrCollect_() {
  return {
    id: hrVal_('hr-id'),
    empName: hrVal_('hr-empName'),
    empDepartment: hrVal_('hr-empDepartment'),
    empCode: hrVal_('hr-empCode'),
    empDivision: hrVal_('hr-empDivision'),
    empJobTitle: hrVal_('hr-empJobTitle'),
    replacement: hrVal_('hr-replacement'),
    startDate: hrVal_('hr-startDate'),
    endDate: hrVal_('hr-endDate'),
    daysOut: hrVal_('hr-daysOut'),
    leaveType: hrSelectedLeaveType_(),
    leaveOther: hrVal_('hr-leaveOther'),
    empSignature: hrVal_('hr-empSignature'),
    empSignedAt: hrVal_('hr-empSignedAt'),
    lineManagerName: hrVal_('hr-lineManagerName'),
    lineManagerSignedAt: hrVal_('hr-lineManagerSignedAt'),
    lineManagerStatus: hrVal_('hr-lineManagerStatus'),
    directorName: hrVal_('hr-directorName'),
    directorSignedAt: hrVal_('hr-directorSignedAt'),
    directorStatus: hrVal_('hr-directorStatus'),
    entitlements: hrReadEntitlements_(),
    hrComment: hrVal_('hr-hrComment'),
    hrSignature: hrVal_('hr-hrSignature'),
    hrSignedAt: hrVal_('hr-hrSignedAt'),
    status: hrVal_('hr-status') || 'submitted'
  };
}

function hrFillForm_(row) {
  row = row || {};
  hrSet_('hr-id', row.id || '');
  hrSet_('hr-empName', row.empName || '');
  hrSet_('hr-empDepartment', row.empDepartment || '');
  hrSet_('hr-empCode', row.empCode || '');
  hrSet_('hr-empDivision', row.empDivision || '');
  hrSet_('hr-empJobTitle', row.empJobTitle || '');
  hrSet_('hr-replacement', row.replacement || '');
  hrSet_('hr-startDate', row.startDate || '');
  hrSet_('hr-endDate', row.endDate || '');
  hrSet_('hr-daysOut', row.daysOut || '');
  hrRenderLeaveTypes_(row.leaveType || 'Lateness');
  hrSet_('hr-leaveOther', row.leaveOther || '');
  hrSet_('hr-empSignature', row.empSignature || '');
  hrSet_('hr-empSignedAt', row.empSignedAt || hrToday_());
  hrSet_('hr-lineManagerName', row.lineManagerName || '');
  hrSet_('hr-lineManagerSignedAt', row.lineManagerSignedAt || '');
  hrSet_('hr-lineManagerStatus', row.lineManagerStatus || '');
  hrSet_('hr-directorName', row.directorName || '');
  hrSet_('hr-directorSignedAt', row.directorSignedAt || '');
  hrSet_('hr-directorStatus', row.directorStatus || '');
  hrRepairRowScan_(row);
  var ents = row.entitlements || {};
  _hrSigs = Object.assign(hrEmptySigs_(), ents.__sigs || {});
  _hrScan = hrEmptyScan_();
  if (ents.__scan && ents.__scan.url) {
    _hrScan.url = ents.__scan.url || '';
    _hrScan.directorSig = ents.__scan.directorSig || _hrSigs.director || '';
    if (ents.__scan.x != null) _hrScan.x = Number(ents.__scan.x) || _hrScan.x;
    if (ents.__scan.y != null) _hrScan.y = Number(ents.__scan.y) || _hrScan.y;
    if (ents.__scan.w != null) _hrScan.w = Number(ents.__scan.w) || _hrScan.w;
    if (ents.__scan.h != null) _hrScan.h = Number(ents.__scan.h) || _hrScan.h;
    if (_hrScan.directorSig && !_hrSigs.director) _hrSigs.director = _hrScan.directorSig;
    var locked = hrLockDirectorStampPlace_(_hrScan, row);
    _hrScan.x = locked.x;
    _hrScan.y = locked.y;
    _hrScan.w = locked.w;
    _hrScan.h = locked.h;
  }
  if (hrStageOf_(row) === 'rejected') {
    _hrSigs.director = '';
    if (_hrScan) _hrScan.directorSig = '';
  }
  hrApplyAccountDirectorSig_(row);
  hrApplyAccountSlotSig_(row);
  hrRenderEntitlements_(ents);
  hrRenderAllSigs_();
  hrRenderScan_();
  hrSyncScanFields_();
  hrSet_('hr-hrComment', row.hrComment || '');
  hrSet_('hr-hrSignature', row.hrSignature || '');
  hrSet_('hr-hrSignedAt', row.hrSignedAt || '');
  hrSet_('hr-status', row.status || 'submitted');
  hrSet_('hrFormNo', row.num ? String(row.num) : '');
  hrSyncAllPaperDates_();
  var title = document.getElementById('hrFormTitle');
  if (title) title.textContent = row.id ? 'Leave Request (editing saved)' : 'Leave Request';
  var delBtn = document.getElementById('hrDeleteBtn');
  if (delBtn) delBtn.style.display = row.id && hrCanWrite_() ? '' : 'none';
  var saveBtn = document.getElementById('hrSaveBtn');
  var saveBtn2 = document.getElementById('hrSaveBtn2');
  if (saveBtn) saveBtn.style.display = hrCanWrite_() ? '' : 'none';
  if (saveBtn2) saveBtn2.style.display = hrCanWrite_() ? '' : 'none';
  hrMsg_('', true);
  hrAutosizeDaysOut_();
  hrApplyPaperLock_();
}

function hrClearForm_() {
  if (!hrCanWrite_()) return;
  _hrSigs = hrEmptySigs_();
  _hrScan = hrEmptyScan_();
  hrFillForm_({
    status: 'submitted',
    empSignedAt: hrToday_(),
    entitlements: hrEmptyEntitlements_()
  });
}

function hrOpenRow_(id) {
  hrEditInList_(id);
}

function hrSetListEditing_(on) {
  _hrListEditing = !!on;
  var browse = document.getElementById('hrListBrowse');
  var editor = document.getElementById('hrListEditor');
  var app = document.getElementById('hrApp');
  var home = document.getElementById('form');
  if (on) {
    if (browse) browse.hidden = true;
    if (editor) editor.hidden = false;
    if (app && editor && app.parentNode !== editor) editor.appendChild(app);
    document.querySelectorAll('.tab-content').forEach(function (el) { el.classList.remove('active'); });
    document.querySelectorAll('.tab-btn').forEach(function (el) { el.classList.remove('active'); });
    var stayBtn = document.getElementById(hrTabBtnId_(_hrReturnTab));
    if (stayBtn) stayBtn.classList.add('active');
  } else {
    if (browse) browse.hidden = false;
    if (editor) editor.hidden = true;
    if (app && home && app.parentNode !== home) home.appendChild(app);
  }
  document.querySelectorAll('[data-hr-form-only]').forEach(function (el) {
    el.style.display = on ? 'none' : '';
  });
  var ret = document.getElementById('hrReturnBtn');
  var ret2 = document.getElementById('hrReturnBtn2');
  if (ret) {
    ret.style.display = on ? '' : 'none';
    if (on) ret.textContent = hrReturnBtnLabel_();
  }
  if (ret2) {
    ret2.style.display = on ? '' : 'none';
    if (on) ret2.textContent = hrReturnBtnLabel_();
  }
  var title = document.getElementById('hrFormTitle');
  if (title && on) {
    if (hrDirectorCanSign_()) title.textContent = 'Sign leave request';
    else if (hrPaperLocked_()) title.textContent = 'View leave request';
    else title.textContent = hrCanWrite_() ? 'Edit leave request' : 'View leave request';
  }
  hrApplyPaperLock_();
  if (on) setTimeout(hrAutosizeDaysOut_, 0);
}

function hrRefreshLists_() {
  hrRenderTable_();
  hrRenderSignedTable_();
  hrRenderDoneTable_();
  hrRenderConfirmedTable_();
  hrRenderArchiveTable_();
}

function hrApplyServerRow_(row) {
  if (!row || !row.id) return;
  var i = -1;
  var n;
  for (n = 0; n < _hrRows.length; n++) {
    if (String(_hrRows[n].id) === String(row.id)) { i = n; break; }
  }
  if (i < 0) {
    _hrRows.unshift(row);
    return;
  }
  var prev = _hrRows[i];
  if (row.lite && prev && !prev.lite) {
    prev.status = row.status || prev.status;
    prev.empSignedAt = row.empSignedAt || prev.empSignedAt;
    prev.lineManagerName = row.lineManagerName;
    prev.lineManagerUser = row.lineManagerUser;
    prev.lineManagerSignedAt = row.lineManagerSignedAt;
    prev.lineManagerStatus = row.lineManagerStatus;
    prev.directorName = row.directorName;
    prev.directorSignedAt = row.directorSignedAt;
    prev.directorStatus = row.directorStatus;
    prev.updatedAt = row.updatedAt || prev.updatedAt;
    prev.entitlements = prev.entitlements || {};
    var nextEnt = row.entitlements || {};
    if (nextEnt.__assign) prev.entitlements.__assign = nextEnt.__assign;
    if (nextEnt.__signers) prev.entitlements.__signers = nextEnt.__signers;
    return;
  }
  _hrRows[i] = row;
}

function hrEnsureFullRow_(id) {
  var row = (_hrRows || []).find(function (r) { return String(r.id) === String(id); });
  if (!row || !row.lite) return Promise.resolve(row || null);
  return fetchJSONRetry({ action: 'getHrLeaveRequest', token: hrToken_(), id: String(id) }, 1, 30000).then(function (d) {
    if (!d || d.ok === false || !d.row) return row;
    d.row.lite = false;
    hrApplyServerRow_(hrRepairRowScan_(d.row));
    return (_hrRows || []).find(function (r) { return String(r.id) === String(id); }) || d.row;
  }).catch(function () {
    return row;
  });
}

function hrEditInList_(id, fromTab) {
  var row = _hrRows.find(function (r) { return String(r.id) === String(id); });
  if (row && row.lite) {
    hrEnsureFullRow_(id).then(function (full) {
      if (!full || full.lite) {
        hrMsg_(hrT('openFailed', 'Could not open this paper.'), false);
        return;
      }
      hrEditInList_(id, fromTab);
    });
    return;
  }
  if (!row) return;
  hrRepairRowScan_(row);
  if (fromTab) _hrReturnTab = fromTab;
  else if (hrStageOf_(row) === 'completed') _hrReturnTab = hrIsHrStaff_() ? 'done' : 'list';
  else if (hrStageOf_(row) === 'rejected') _hrReturnTab = 'done';
  else _hrReturnTab = 'list';
  if (hrRowScan_(row)) {
    hrOpenScanRow_(id, _hrReturnTab);
    return;
  }
  hrFillForm_(row);
  hrSetListEditing_(true);
}

function hrReturnToList_() {
  if (_hrReturnTab === 'archive') {
    hrSetListEditing_(false);
    hrOpenArchive_(null, _hrArchiveSection);
    return;
  }
  var tab = _hrReturnTab === 'done' || _hrReturnTab === 'confirmed' || _hrReturnTab === 'signed' ? _hrReturnTab : 'list';
  hrSetListEditing_(false);
  hrSwitchTab_(null, tab);
}

function hrReturnBtnLabel_() {
  if (_hrReturnTab === 'done') return 'Return to completed request';
  if (_hrReturnTab === 'confirmed') return 'Return to director confirmed';
  if (_hrReturnTab === 'signed') return hrT('returnSigned', 'Return to my e-signatures');
  if (_hrReturnTab === 'archive') {
    var meta = hrArchiveMeta_(_hrArchiveSection);
    return meta ? 'Return to ' + meta.label : 'Return to section';
  }
  return hrT('returnSaved', 'Return to saved requests');
}

function hrTabBtnId_(tab) {
  if (tab === 'form') return 'tabBtnForm';
  if (tab === 'scan') return 'tabBtnScan';
  if (tab === 'done') return 'tabBtnDone';
  if (tab === 'confirmed') return 'tabBtnConfirmed';
  if (tab === 'signed') return 'tabBtnSigned';
  if (tab === 'employees') return 'tabBtnEmployees';
  if (tab === 'team') return 'tabBtnTeam';
  if (tab === 'report') return 'tabBtnReport';
  if (tab === 'fingerprint') return 'tabBtnFingerprint';
  if (tab === 'archive') return 'tabBtnArchive-' + (_hrArchiveSection || 'annual');
  if (tab === 'settings') return 'hrSettingsBtn';
  return 'tabBtnList';
}

function hrPrintRow_(id) {
  hrPrintRowsByIds_([id], 'This paper could not be printed.');
}

function hrDeleteRow_(id) {
  id = String(id || hrVal_('hr-id') || '').trim();
  if (!id || !hrCanWrite_()) return;
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  var label = row && row.empName ? row.empName : 'this leave request';
  var go = function () {
    hrDeleteRequest_(id)
      .then(function () {
        hrSetListEditing_(false);
        hrSwitchTab_(null, 'list');
        return hrLoad_(true);
      })
      .catch(function (err) {
        hrMsg_(err.message || 'Delete failed.', false);
      });
  };
  var msg = 'Delete the leave request for ' + label + '? It will move to the Recycle Bin.';
  if (typeof uiConfirm === 'function') {
    uiConfirm(msg).then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm(msg)) go();
}

/* Trash can beside View (admins + HR_PAPER_DELETERS). Any status; days go back if they were taken;
 * logged in Report. Keep HR_PAPER_DELETERS in step with handlers_hr.ts. */
var HR_PAPER_DELETERS = ['bekhal.azeez.khatar'];

function hrCanTrash_() {
  if (typeof hrIsAdmin_ === 'function' && hrIsAdmin_()) return true;
  var me = typeof empireGetUser === 'function' ? String(empireGetUser() || '').trim().toLowerCase() : '';
  return !!me && HR_PAPER_DELETERS.indexOf(me) !== -1;
}

function hrTrashBtnHtml_(id) {
  if (!hrCanTrash_()) return '';
  var safe = hrEsc_(String(id || ''));
  return '<button type="button" class="hr-btn-del hr-btn-trash" title="Delete" aria-label="Delete" ' +
    'onclick="event.stopPropagation();hrTrashRow_(\'' + safe + '\')">' +
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg></button>';
}

function hrTrashRow_(id) {
  id = String(id || '').trim();
  if (!id || !hrCanTrash_()) return;
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  var no = row ? (row.no || row.num || '') : '';
  var label = (no ? '#' + no + ' — ' : '') + ((row && row.empName) || 'this paper');
  var msg = 'Delete leave paper ' + label + '? It moves to the Recycle Bin, any leave days it took go back to the employee, and it shows in the Report.';
  var go = function () {
    hrDeleteRequest_(id)
      .then(function () {
        _hrRows = _hrRows.filter(function (r) { return String(r.id) !== id; });
        if (typeof _hrReport !== 'undefined') _hrReport = null;
        hrMsg_('Deleted ' + label + '.', true);
        return hrLoad_(true);
      })
      .catch(function (err) { hrMsg_(err.message || 'Delete failed.', false); });
  };
  if (typeof uiConfirm === 'function') {
    uiConfirm(msg).then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm(msg)) go();
}

function hrOpenLeaveNav_() {
  var sub = document.getElementById('hrLeaveSub');
  var parent = document.getElementById('tabBtnForm');
  if (sub) sub.hidden = false;
  if (parent) parent.classList.add('hr-nav-open');
}

function hrClickLeaveNav_(ev) {
  hrOpenLeaveNav_();
  hrCloseSettings_();
  if (hrCanSeeTab_('form') && (hrIsHrStaff_() || (hrIsEmployeeWrite_() && !hrIsEmployeeOnly_())) && !hrIsLine_()) {
    hrSwitchTab_(ev, 'form');
    return;
  }
  if (hrCanSeeTab_('list')) {
    hrSwitchTab_(null, 'list');
    return;
  }
  if (hrCanSeeTab_('form')) {
    hrSwitchTab_(ev, 'form');
    return;
  }
  var subs = ['scan', 'signed', 'confirmed', 'done'];
  for (var i = 0; i < subs.length; i++) {
    if (hrCanSeeTab_(subs[i])) { hrSwitchTab_(null, subs[i]); return; }
  }
  if (hrCanSeeTab_('archive')) {
    var firstArch = Object.keys(HR_ARCHIVE_ACCESS_KEYS).filter(hrArchiveAllowed_)[0];
    if (firstArch) hrOpenArchive_(null, firstArch);
  }
}

function hrCloseSettings_() {}

function hrToggleSettings_(e) {
  hrSwitchTab_(e, 'settings');
}

function hrSwitchTab_(ev, tab) {
  if (!hrCanSeeTab_(tab)) {
    tab = hrHomeTab_();
    ev = null;
  }
  if (_hrListEditing && (tab === 'list' || tab === 'done' || tab === 'confirmed' || tab === 'signed' || tab === 'archive') && ev && ev.currentTarget) hrSetListEditing_(false);
  else if (tab !== 'list' && tab !== 'done' && tab !== 'confirmed' && tab !== 'signed' && tab !== 'archive' && _hrListEditing) hrSetListEditing_(false);
  document.querySelectorAll('.tab-content').forEach(function (el) { el.classList.remove('active'); });
  document.querySelectorAll('.tab-btn').forEach(function (el) { el.classList.remove('active'); });
  var pane = document.getElementById(tab);
  if (pane) pane.classList.add('active');
  if (ev && ev.currentTarget) ev.currentTarget.classList.add('active');
  else {
    var btn = document.getElementById(hrTabBtnId_(tab));
    if (btn) btn.classList.add('active');
  }
  if (tab === 'form' || tab === 'scan' || tab === 'list' || tab === 'done' || tab === 'confirmed' || tab === 'signed' || tab === 'archive') {
    hrOpenLeaveNav_();
  }
  if (tab === 'form' && !hrVal_('hr-id') && !hrVal_('hr-empSignedAt')) {
    hrSet_('hr-empSignedAt', hrToday_());
  }
  if (tab === 'form') setTimeout(hrAutosizeDaysOut_, 0);
  if (tab === 'scan') {
    hrSyncScanFields_();
    hrRenderScan_();
  }
  if (tab === 'list' && !_hrListEditing) hrRenderTable_();
  if (tab === 'signed' && !_hrListEditing) hrRenderSignedTable_();
  if (tab === 'done' && !_hrListEditing) hrRenderDoneTable_();
  if (tab === 'confirmed' && !_hrListEditing) hrRenderConfirmedTable_();
  if (tab === 'archive' && !_hrListEditing) hrRenderArchiveTable_();
  if (tab === 'employees') hrRenderEmployees_();
  if (tab === 'team') hrRenderTeam_();
  if (tab === 'report') hrReportLoad_(false);
  if (tab === 'fingerprint' && typeof hrRenderFingerprint_ === 'function') hrRenderFingerprint_();
}

function hrSyncSavedFilters_() {
  var box = document.getElementById('hrSavedFilters');
  if (box) box.hidden = !hrIsHrStaff_();
}

function hrUniqueDepts_() {
  var seen = {};
  var out = [];
  (_hrRows || []).forEach(function (r) {
    var d = String(r.empDepartment || '').trim();
    if (!d || seen[d.toLowerCase()]) return;
    seen[d.toLowerCase()] = true;
    out.push(d);
  });
  out.sort(function (a, b) { return a.localeCompare(b); });
  return out;
}

function hrFiltered_() {
  var status = hrVal_('hrFilterStatus');
  var type = hrVal_('hrFilterType');
  var dept = hrVal_('hrFilterDept');
  var month = hrVal_('hrFilterMonth');
  var q = hrVal_('hrFilterSearch').toLowerCase();
  return (_hrRows || []).filter(function (r) {
    if (status && String(r.status || '') !== status) return false;
    if (type && String(r.leaveType || '') !== type) return false;
    if (dept && String(r.empDepartment || '') !== dept) return false;
    if (month && String(r.startDate || '').slice(0, 7) !== month) return false;
    if (hrStageOf_(r) === 'completed' || hrStageOf_(r) === 'rejected') return false;
    if (q) {
      var hay = [r.no, r.empName, r.empCode, r.empDepartment, r.empJobTitle, r.leaveType, r.replacement, r.daysOut]
        .join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
}

function hrPaperList_() {
  var status = hrVal_('hrFilterStatus');
  var type = hrVal_('hrFilterType');
  var dept = hrVal_('hrFilterDept');
  var month = hrVal_('hrFilterMonth');
  var q = hrVal_('hrFilterSearch').toLowerCase();
  return (_hrRows || []).filter(function (r) {
    var stage = hrStageOf_(r);
    if (hrIsDirectorOnly_() && stage !== 'pending_director') return false;
    if (hrIsEmployeeOnly_()) {
      if (stage === 'completed' || stage === 'rejected') return false;
      if (hrUserSignedPaper_(r) && !hrLineCanSign_(r)) return false;
    } else if (hrIsLineOnly_()) {
      var mine = hrLineCanSign_(r);
      var ownInbox = hrDualEmpLine_() && stage === 'inbox';
      if (!mine && !ownInbox) return false;
    }
    if (status === 'completed') {
      if (stage !== 'completed') return false;
    } else if (status) {
      if (String(r.status || '') !== status) return false;
    } else if (stage === 'rejected') {
      return false;
    }
    if (type && String(r.leaveType || '') !== type) return false;
    if (dept && String(r.empDepartment || '') !== dept) return false;
    if (month && String(r.startDate || '').slice(0, 7) !== month) return false;
    if (q) {
      var hay = [r.no, r.empName, r.empCode, r.empDepartment, r.empJobTitle, r.leaveType, r.replacement, r.daysOut]
        .join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  });
}

function hrTypeLabel_(id) {
  var found = HR_LEAVE_TYPES.find(function (t) { return t.id === id; });
  return found ? found.label : (id || 'Other');
}

function hrGroupedByStage_(list) {
  var groups = {};
  HR_STAGES.forEach(function (st) { groups[st.id] = []; });
  list.forEach(function (r) {
    var k = hrStageOf_(r);
    if (!groups[k]) groups[k] = [];
    groups[k].push(r);
  });
  var stages = hrIsDirectorOnly_()
    ? HR_STAGES.filter(function (st) { return st.id === 'pending_director'; })
    : HR_STAGES.filter(function (st) { return st.id === 'inbox' || st.id === 'pending_director'; });
  return stages.map(function (st) {
    return { type: st.id, label: st.label, rows: groups[st.id] || [] };
  });
}

function hrApplyPaperLock_() {
  var root = document.getElementById('hrPrintRoot');
  var locked = hrPaperLocked_();
  var directorSign = hrDirectorCanSign_();
  var lineSign = hrLineCanSign_();
  var empOnly = hrIsEmployeeOnly_();
  var openRow = (_hrRows || []).find(function (r) { return String(r.id) === String(hrVal_('hr-id')); });
  var empSign = empOnly && hrCanEmpStampRow_(openRow);
  var freeze = (locked || empOnly) && !directorSign && !lineSign;
  if (root) {
    root.classList.toggle('hr-paper-locked', freeze);
    root.classList.toggle('hr-paper-director-sign', directorSign);
    root.classList.toggle('hr-paper-line-sign', lineSign);
    root.classList.toggle('hr-paper-emp-sign', !!empSign);
    root.querySelectorAll('input, select, textarea').forEach(function (el) {
      var id = el.id || '';
      var blank = !!(el.closest && el.closest('.hr-f06-blank')) || !!el.getAttribute('data-ent') ||
        id === 'hr-hrComment' || id === 'hr-hrSignature' || id === 'hr-hrSignedAt' || id === 'hr-hrSignedAt-view';
      var directorField = id === 'hr-directorName' || id === 'hr-directorSignedAt' || id === 'hr-directorSignedAt-view';
      var lineField = id === 'hr-lineManagerName' || id === 'hr-lineManagerSignedAt' || id === 'hr-lineManagerSignedAt-view';
      var block = blank || freeze || (directorSign && !directorField) || (lineSign && !lineField);
      if (el.tagName === 'SELECT') el.disabled = block;
      else el.readOnly = block;
    });
  }
  var statusEl = document.getElementById('hr-status');
  if (statusEl) statusEl.disabled = locked || directorSign || lineSign || hrIsSignerOnly_() || empOnly;
  var saveBtn = document.getElementById('hrSaveBtn');
  var saveBtn2 = document.getElementById('hrSaveBtn2');
  var delBtn = document.getElementById('hrDeleteBtn');
  var confirmBtn = document.getElementById('hrConfirmBtn');
  var confirmBtn2 = document.getElementById('hrConfirmBtn2');
  var rejectBtn = document.getElementById('hrRejectBtn');
  var rejectBtn2 = document.getElementById('hrRejectBtn2');
  var st = hrVal_('hr-status');
  var showSave = hrCanWrite_() && !locked;
  var showDel = hrIsHrStaff_() && !locked && !!hrVal_('hr-id');
  var showConfirm = (!!hrVal_('hr-id')) && (
    (hrIsHrStaff_() && !hrIsSignerOnly_() && hrStageOf_({ status: st }) === 'inbox') ||
    (hrIsDirector_() && st === 'pending_director') ||
    hrLineCanSign_(openRow) ||
    (empOnly && hrCanEmpStampRow_(openRow))
  );
  var showReject = (!!hrVal_('hr-id')) && hrIsDirector_() && st === 'pending_director';
  if (saveBtn) saveBtn.style.display = showSave ? '' : 'none';
  if (saveBtn2) saveBtn2.style.display = showSave ? '' : 'none';
  if (delBtn) delBtn.style.display = showDel ? '' : 'none';
  if (confirmBtn) confirmBtn.style.display = showConfirm ? '' : 'none';
  if (confirmBtn2) confirmBtn2.style.display = showConfirm ? '' : 'none';
  var scanConfirm = document.getElementById('hrScanConfirmBtn');
  if (scanConfirm) scanConfirm.style.display = showConfirm ? '' : 'none';
  if (rejectBtn) rejectBtn.style.display = showReject ? '' : 'none';
  if (rejectBtn2) rejectBtn2.style.display = showReject ? '' : 'none';
  hrSyncScanChrome_();
  hrSyncDualSignBtns_();
}

function hrSyncDualSignBtns_() {
  var dual = hrDualEmpLine_();
  var showEmp = dual && hrCanStampSlot_('emp');
  var showLine = dual && hrCanStampSlot_('line');
  ['hrSignEmpBtn', 'hrSignEmpBtn2'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.style.display = showEmp ? '' : 'none';
  });
  ['hrSignLineBtn', 'hrSignLineBtn2'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.style.display = showLine ? '' : 'none';
  });
  var help = document.getElementById('hrDualSignHelp');
  if (help) help.style.display = dual ? '' : 'none';
}

function hrConfirmRow_(id) {
  id = String(id || hrVal_('hr-id') || '').trim();
  if (!id) return;
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  var stage = hrStageOf_(row || { status: hrVal_('hr-status') });
  if (hrDualEmpLine_() && (hrCanEmpStampRow_(row) || hrLineCanSign_(row))) {
    var slot = hrDualSlotForRow_(row);
    if (slot === 'emp') hrRunSelectedEmp_([id]);
    else if (slot === 'line') hrRunSelectedLine_([id]);
    return;
  }
  if (hrIsEmployeeOnly_() && hrCanEmpStampRow_(row)) {
    hrRunSelectedEmp_([id]);
    return;
  }
  if (hrLineCanSign_(row)) {
    hrMsg_('Signing Line Manager box…', true);
    hrLineConfirmRequest_(id)
      .then(function (d) {
        hrMsg_('Line manager signed. Sent to the director.', true);
        hrSetListEditing_(false);
        if (d && d.row) hrApplyServerRow_(d.row);
        hrRefreshLists_();
        hrSwitchTab_(null, hrAfterSignTab_());
        return;
      })
      .catch(function (err) {
        hrMsg_(err.message || hrT('confirmFailed', 'Confirm failed'), false);
      });
    return;
  }
  if (hrIsDirector_() && stage === 'pending_director') {
    hrMsg_('Signing Director box…', true);
    hrDirectorConfirmRequest_(id)
      .then(function (d) {
        hrMsg_('Director e-signature placed. Sent back to HR as Completed.', true);
        hrSetListEditing_(false);
        if (d && d.row) hrApplyServerRow_(d.row);
        hrRefreshLists_();
        hrSwitchTab_(null, hrIsDirectorOnly_() ? 'confirmed' : 'done');
        return;
      })
      .catch(function (err) {
        if (String(err && err.message || '').indexOf('e-signature') !== -1 && hrVal_('hr-id') !== id) {
          var need = _hrRows.find(function (r) { return String(r.id) === id; });
          if (need && need.entitlements && need.entitlements.__scan && need.entitlements.__scan.url) hrOpenScanRow_(id);
          else hrEditInList_(id);
        }
        hrMsg_(err.message || hrT('confirmFailed', 'Confirm failed'), false);
      });
    return;
  }
  if (!(hrIsHrStaff_() && !hrIsSignerOnly_() && stage === 'inbox')) return;
  hrStaffConfirmInbox_([id]);
}

function hrRejectRow_(id) {
  id = String(id || hrVal_('hr-id') || '').trim();
  if (!id || !hrIsDirectorOnly_()) return;
  var row = _hrRows.find(function (r) { return String(r.id) === id; });
  if (hrStageOf_(row || { status: hrVal_('hr-status') }) !== 'pending_director') return;
  var label = row && row.empName ? row.empName : 'this leave request';
  var go = function () {
    hrMsg_('Rejecting…', true);
    hrDirectorRejectRequest_(id)
      .then(function () {
        if (hrVal_('hr-id') === id) {
          _hrSigs.director = '';
          hrSet_('hr-directorName', '');
          hrSet_('hr-directorSignedAt', '');
          hrSet_('hr-directorStatus', 'rejected');
          hrRenderSig_('director');
        }
        hrMsg_('Sent back to HR as Rejected, without an e-signature.', true);
        hrSetListEditing_(false);
        hrSwitchTab_(null, 'list');
        return hrLoad_(true);
      })
      .catch(function (err) {
        hrMsg_(err.message || 'Reject failed.', false);
      });
  };
  var msg = 'Reject the leave request for ' + label + '? It goes to HR as Rejected, with no director e-signature.';
  if (typeof uiConfirm === 'function') {
    uiConfirm(msg).then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm(msg)) go();
}

function hrNewPaper_(typeId) {
  if (!hrCanWrite_() || !hrCanSeeTab_('form')) return;
  hrSetListEditing_(false);
  hrClearForm_();
  hrRenderLeaveTypes_(typeId || 'Lateness');
  hrSwitchTab_(null, 'form');
}

function hrSnapshotPaperTemplate_() {
  var src = document.getElementById('hrPrintRoot');
  if (!src) return;
  var body = document.getElementById('hrEntitleBody');
  if (body && !body.children.length) hrRenderEntitlements_(hrEmptyEntitlements_());
  src = document.getElementById('hrPrintRoot');
  if (!src) return;
  _hrPaperTemplate = src.cloneNode(true);
  _hrPaperTemplate.classList.remove('hr-layout-on', 'hr-layout-dragging');
  _hrPaperTemplate.querySelectorAll('.hr-layout-sel').forEach(function (el) {
    el.classList.remove('hr-layout-sel');
  });
}

function hrMakePaperClone_(prefix, typeId) {
  if (!_hrPaperTemplate) hrSnapshotPaperTemplate_();
  if (!_hrPaperTemplate) return null;
  var clone = _hrPaperTemplate.cloneNode(true);
  clone.id = prefix;
  clone.classList.add('hr-paper-pdf');
  clone.querySelectorAll('[id]').forEach(function (el) {
    el.setAttribute('data-hr-id', el.id);
    el.id = prefix + '-' + el.id;
  });
  ['onclick', 'onchange', 'oninput', 'onpaste'].forEach(function (a) {
    clone.querySelectorAll('[' + a + ']').forEach(function (el) { el.removeAttribute(a); });
  });
  clone.querySelectorAll('input, select, textarea, button').forEach(function (el) {
    el.tabIndex = -1;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') el.readOnly = true;
  });
  var typeSel = clone.querySelector('[data-hr-id="hr-leaveType"]');
  if (typeSel && typeId) {
    typeSel.value = typeId;
    if (typeSel.value !== typeId) {
      var opt = document.createElement('option');
      opt.value = typeId;
      opt.textContent = hrTypeLabel_(typeId);
      typeSel.appendChild(opt);
      typeSel.value = typeId;
    }
  }
  return clone;
}

function hrCloneSet_(root, id, v) {
  var el = root.querySelector('[data-hr-id="' + id + '"]');
  var val = v == null ? '' : String(v);
  if (el) el.value = val;
  var view = root.querySelector('[data-hr-id="' + id + '-view"]');
  if (view) {
    view.value = (id === 'hr-startDate' || id === 'hr-endDate')
      ? (hrFmtAbsenceDate_(val) || val)
      : (hrFmtPaperDate_(val) || val);
  }
}

function hrFillPaperClone_(root, row) {
  if (!root || !row) return;
  hrCloneSet_(root, 'hr-empName', row.empName);
  hrCloneSet_(root, 'hr-empDepartment', row.empDepartment);
  hrCloneSet_(root, 'hr-empCode', row.empCode);
  hrCloneSet_(root, 'hr-empDivision', row.empDivision);
  hrCloneSet_(root, 'hr-empJobTitle', row.empJobTitle);
  hrCloneSet_(root, 'hr-replacement', row.replacement);
  hrCloneSet_(root, 'hr-startDate', row.startDate);
  hrCloneSet_(root, 'hr-endDate', row.endDate);
  hrCloneSet_(root, 'hr-daysOut', row.daysOut);
  hrCloneSet_(root, 'hr-leaveType', row.leaveType);
  hrCloneSet_(root, 'hr-leaveOther', row.leaveOther);
  hrCloneSet_(root, 'hr-empSignature', row.empSignature);
  hrCloneSet_(root, 'hr-empSignedAt', row.empSignedAt);
  hrCloneSet_(root, 'hr-lineManagerName', row.lineManagerName);
  hrCloneSet_(root, 'hr-lineManagerSignedAt', row.lineManagerSignedAt);
  hrCloneSet_(root, 'hr-directorName', row.directorName);
  hrCloneSet_(root, 'hr-directorSignedAt', row.directorSignedAt);
  hrCloneSet_(root, 'hr-hrComment', row.hrComment);
  hrCloneSet_(root, 'hr-hrSignature', row.hrSignature);
  hrCloneSet_(root, 'hr-hrSignedAt', row.hrSignedAt);
  var other = root.querySelector('[data-hr-id="hr-leaveOther"]');
  if (other) other.style.display = String(row.leaveType || '') === 'Other' ? '' : 'none';
  var ents = row.entitlements || {};
  var sigs = Object.assign({ emp: '', line: '', director: '', hr: '' }, ents.__sigs || {});
  if (!sigs.director && ents.__scan && ents.__scan.directorSig) sigs.director = ents.__scan.directorSig;
  ['emp', 'line', 'director', 'hr'].forEach(function (slot) {
    var pad = root.querySelector('[data-hr-id="hr-sig-' + slot + '"]') ||
      root.querySelector('#hr-sig-' + slot);
    if (pad) pad.innerHTML = hrStampImgHtml_(sigs[slot]);
  });
  HR_ENTITLE_KEYS.forEach(function (r) {
    var d = ents[r.key] || {};
    root.querySelectorAll('input[data-ent="' + r.key + '"]').forEach(function (el) {
      var col = el.getAttribute('data-col');
      if (col) el.value = d[col] || '';
    });
  });
  var days = root.querySelector('[data-hr-id="hr-daysOut"]');
  if (days && days.style) {
    days.style.height = 'auto';
    days.style.height = Math.max(22, days.scrollHeight || 22) + 'px';
  }
}

function hrBuildBakedSavedPaper_(r) {
  var page = document.createElement('div');
  page.className = 'hr-saved-filled-card';
  var clone = hrMakePaperClone_('hr-saved-' + String(r.id || '').replace(/[^a-zA-Z0-9_-]/g, ''), r.leaveType);
  if (!clone) return page;
  hrFillPaperClone_(clone, r);
  page.appendChild(hrBakePrintClone_(clone));
  return page;
}

function hrBuildBlankSavedPaper_(prefix) {
  var page = document.createElement('div');
  page.className = 'hr-saved-filled-card';
  var clone = hrMakePaperClone_(prefix || 'hr-saved-blank', '');
  if (!clone) return page;
  page.appendChild(hrBakePrintClone_(clone));
  return page;
}

function hrEnsureSavedPapers_() {
  var host = document.getElementById('hrSavedPapers');
  if (!host || _hrPapersReady) return;
  hrSnapshotPaperTemplate_();
  host.innerHTML = '';
  HR_LEAVE_TYPES.forEach(function (t) {
    var sec = document.createElement('section');
    sec.className = 'hr-saved-type';
    sec.setAttribute('data-type', t.id);
    var slug = String(t.id).replace(/\s+/g, '-');
    sec.innerHTML =
      '<div class="hr-saved-type-bar">' +
        '<h3>' + hrEsc_(t.label) + '</h3>' +
        '<button type="button" data-hr-new="' + hrEsc_(t.id) + '">New paper</button>' +
      '</div>' +
      '<div class="hr-saved-filled" id="hr-filled-' + slug + '"></div>';
    var btn = sec.querySelector('[data-hr-new]');
    if (btn) btn.addEventListener('click', function () { hrNewPaper_(t.id); });
    host.appendChild(sec);
  });
  _hrPapersReady = true;
}

function hrRenderSavedFilledPapers_(list) {
  hrEnsureSavedPapers_();
  var write = hrCanWrite_();
  HR_LEAVE_TYPES.forEach(function (t) {
    var slug = String(t.id).replace(/\s+/g, '-');
    var box = document.getElementById('hr-filled-' + slug);
    var sec = box && box.closest('.hr-saved-type');
    if (!box) return;
    box.innerHTML = '';
    var rows = (list || []).filter(function (r) {
      var s = String(r.leaveType || '').trim();
      return s === t.id || s.toLowerCase() === t.id.toLowerCase() || s.toLowerCase() === t.label.toLowerCase();
    });
    if (sec) sec.style.display = '';
    rows.forEach(function (r) {
      var card = document.createElement('div');
      card.className = 'hr-saved-filled-card';
      var st = String(r.status || 'submitted');
      card.innerHTML =
        '<div class="hr-saved-type-bar">' +
          '<h3>' + hrEsc_(r.empName || t.label) +
            (r.no || r.num ? ' (#' + hrEsc_(r.no || r.num) + ')' : '') + '</h3>' +
          '<span class="hr-badge hr-badge-' + hrEsc_(st) + '">' + hrEsc_(HR_STATUS_LABEL[st] || st) + '</span>' +
          '<button type="button" data-hr-edit="' + hrEsc_(r.id) + '">' + (write ? 'Edit' : 'View') + '</button>' +
          (write ? '<button type="button" class="hr-btn-del" data-hr-del="' + hrEsc_(r.id) + '">Delete</button>' : '') +
          '<button type="button" data-hr-print="' + hrEsc_(r.id) + '">Print / PDF</button>' +
        '</div>';
      var clone = hrMakePaperClone_('hr-saved-' + String(r.id).replace(/[^a-zA-Z0-9_-]/g, ''), r.leaveType);
      if (clone) {
        hrFillPaperClone_(clone, r);
        card.appendChild(clone);
      }
      var editBtn = card.querySelector('[data-hr-edit]');
      var delBtn = card.querySelector('[data-hr-del]');
      var printBtn = card.querySelector('[data-hr-print]');
      if (editBtn) editBtn.addEventListener('click', function (ev) { ev.stopPropagation(); hrEditInList_(r.id); });
      if (delBtn) delBtn.addEventListener('click', function (ev) { ev.stopPropagation(); hrDeleteRow_(r.id); });
      if (printBtn) printBtn.addEventListener('click', function (ev) {
        ev.stopPropagation();
        hrPrintRow_(r.id);
      });
      card.addEventListener('click', function (ev) {
        if (ev.target.closest('button')) return;
        hrEditInList_(r.id);
      });
      box.appendChild(card);
    });
  });
}

function hrRenderKpis_(list) {
  var host = document.getElementById('hrKpiRow');
  if (!host) return;
  var all = _hrRows || [];
  var pendingDir = all.filter(function (r) { return hrStageOf_(r) === 'pending_director'; }).length;
  var pendingLine = all.filter(function (r) { return hrStageOf_(r) === 'pending_line'; }).length;
  var completed = all.filter(function (r) { return hrStageOf_(r) === 'completed'; }).length;
  var inbox = all.filter(function (r) { return hrStageOf_(r) === 'inbox'; }).length;
  host.innerHTML =
    (hrIsSignerOnly_()
      ? ''
      : '<div class="hr-kpi hr-kpi-inbox"><b>' + inbox + '</b><span>Leave requests</span></div>') +
    (hrIsDirectorOnly_()
      ? ''
      : '<div class="hr-kpi"><b>' + pendingLine + '</b><span>Pending line manager</span></div>') +
    (hrIsLineOnly_() || hrIsEmployeeOnly_()
      ? ''
      : '<div class="hr-kpi"><b>' + pendingDir + '</b><span>' + hrEsc_(hrT('st_pending_director', 'Pending Director')) + '</span></div>') +
    (hrIsLineOnly_() || hrIsEmployeeOnly_()
      ? ''
      : '<div class="hr-kpi" role="button" tabindex="0" onclick="hrSwitchTab_(null,\'done\')" style="cursor:pointer;"><b>' + completed + '</b><span>' + hrEsc_(hrT('directorConfirmed', 'Director confirmed')) + '</span></div>');
}

function hrRenderTable_() {
  var host = document.getElementById('hrTableHost');
  var summary = document.getElementById('hrSummary');
  if (!host) return;
  hrSyncSavedFilters_();
  var deptEl = document.getElementById('hrFilterDept');
  if (deptEl && hrIsHrStaff_()) {
    var keep = deptEl.value;
    deptEl.innerHTML = '<option value="">All departments</option>' + hrUniqueDepts_().map(function (d) {
      return '<option value="' + hrEsc_(d) + '">' + hrEsc_(d) + '</option>';
    }).join('');
    if (keep) deptEl.value = keep;
  }
  var rows = hrUsesPaperList_() ? hrPaperList_() : hrFiltered_();
  hrListHelp_();
  hrRenderKpis_(hrFiltered_());
  if (summary) {
    summary.textContent = hrT('savedCount', rows.length + ' saved request' + (rows.length === 1 ? '' : 's'), { n: rows.length });
  }
  var h = '<section class="hr-stage">';
  h += '<div class="hr-stage-head hr-saved-head">';
  h += '<h3 class="hr-stage-title">' + hrEsc_(hrT('stageSaved', 'Saved requests (' + rows.length + ')', { n: rows.length })) + '</h3>';
  var selectable = rows.filter(hrCanSelectRow_);
  var showSel = _hrSelectMode && selectable.length;
  var selN = hrSelectedIds_().length;
  var groupSelN = selectable.filter(function (r) { return !!_hrSelected[String(r.id)]; }).length;
  if (selectable.length) {
    h += '<div class="hr-stage-acts">';
    // 2026-11-15: one box on top selects every paper you can sign (works on phones too).
    var allOn = showSel && groupSelN === selectable.length;
    h += '<label class="hr-selall-top" style="display:inline-flex;align-items:center;gap:6px;font-weight:700;cursor:pointer;' +
      'padding:6px 12px;border:1px solid #e6cddc;border-radius:50px;background:#faf6f8;color:#8d015d;">' +
      '<input type="checkbox" id="hrSelAllTop" style="width:18px;height:18px;margin:0;cursor:pointer;" onclick="hrSelectAllTop_(event)"' +
      (allOn ? ' checked' : '') + '> ' + hrEsc_('Select all (' + selectable.length + ')') + '</label>';
    if (showSel) {
      h += '<span class="hr-select-count" id="hrSelectCount">' + hrEsc_(hrT('selectedCount', selN ? selN + ' selected' : 'Select papers', { n: selN })) + '</span>';
      if (hrIsDirectorOnly_()) {
        h += '<button type="button" class="hr-btn-confirm" id="hrListConfirmBtn" onclick="hrRunSelectedPending_(\'confirm\')">' + hrEsc_(hrT('confirmSelected', 'Confirm selected')) + '</button>';
      } else {
        h += '<button type="button" class="hr-btn-confirm" id="hrListConfirmBtn" onclick="hrRunSelectedConfirm_()">' + hrEsc_(hrT('confirmSelected', 'Confirm selected')) + '</button>';
        if (hrIsHrStaff_() && !hrIsSignerOnly_() && !hrIsLineOnly_()) {
          h += '<button type="button" class="hr-btn-reject" onclick="hrRunSelectedInbox_(\'delete\')">Delete selected</button>';
        }
      }
      h += '<button type="button" onclick="hrToggleSelectMode_(false)">' + hrEsc_(hrT('cancel', 'Cancel')) + '</button>';
    } else {
      h += '<button type="button" id="hrListSelectBtn" onclick="hrToggleSelectMode_(true)">' + hrEsc_(hrT('select', 'Select')) + '</button>';
    }
    h += '</div>';
  }
  h += '</div>';
  if (!rows.length) {
    h += '<p class="hr-stage-empty" id="hrListEmpty">' + hrEsc_(hrIsDirectorOnly_()
      ? hrT('listEmptyDirector', 'When the line manager signs, the paper appears here for you to sign.')
      : (hrIsEmployeeOnly_()
        ? hrT('listEmptyEmp', 'When HR saves a leave paper with your name, it appears here. Stamp the Employee box only — you cannot fill a new leave request.')
        : (hrIsLineOnly_()
        ? (hrDualEmpLine_()
          ? hrT('listEmptyDual', 'Your leave requests and papers waiting for you as line manager appear here. Your own paper is stamped in the Employee box. Someone else’s paper is stamped in the Line Manager box.')
          : hrT('listEmptyLine', 'When HR assigns a paper to you, it appears here to sign. After you confirm, it goes to the director.'))
        : hrT('listEmpty', 'No saved requests yet.')))) + '</p></section>';
    host.innerHTML = h;
  hrLabelListTables_(host);
    return;
  }
  h += '<div class="hr-table-wrap"><table class="hr-list-table hr-board-table"><thead><tr>' +
    (showSel ? '<th class="hr-sel-col"><input type="checkbox" id="hrSelAll" onclick="hrSelectAllVisible_(event)"' + (selectable.length && groupSelN === selectable.length ? ' checked' : '') + '></th>' : '') +
    '<th>' + hrEsc_(hrT('colHash', '#')) + '</th><th>' + hrEsc_(hrT('colEmployee', 'Employee')) + '</th><th>' + hrEsc_(hrT('colDepartment', 'Department')) + '</th><th>' + hrEsc_(hrT('colType', 'Type')) + '</th><th>' + hrEsc_(hrT('colDates', 'Dates')) + '</th><th>' + hrEsc_(hrT('colDays', 'Days')) + '</th><th>' + hrEsc_(hrT('colStatus', 'Status')) + '</th><th>' + hrEsc_(hrT('colCreated', 'Created date')) + '</th><th></th>' +
    '</tr></thead><tbody>';
  rows.forEach(function (r) {
    var id = hrEsc_(r.id);
    var stage = hrStageOf_(r);
    var st = String(r.status || 'submitted');
    var canHrConfirm = hrIsHrStaff_() && !hrIsSignerOnly_() && stage === 'inbox';
    var canDirConfirm = hrIsDirector_() && stage === 'pending_director';
    var canLineConfirm = hrLineCanSign_(r);
    var canEmpConfirm = hrCanEmpStampRow_(r) && (hrIsEmployeeOnly_() || hrDualEmpLine_());
    var canSel = showSel && hrCanSelectRow_(r);
    var picked = !!_hrSelected[String(r.id)];
    var waitingName = hrAssignedName_(r);
    if (!waitingName && stage === 'pending_line' && r.entitlements && r.entitlements.__assign && (r.entitlements.__assign.skipLine || r.entitlements.__assign.skip)) {
      waitingName = r.empName || '';
    }
    var statusCell = (canHrConfirm || canDirConfirm || canLineConfirm || canEmpConfirm) && !showSel
      ? '<button type="button" class="hr-btn-confirm-board" onclick="event.stopPropagation();hrConfirmRow_(\'' + id + '\')">' + hrEsc_(hrT('confirm', 'Confirm')) + '</button>'
      : '<span class="hr-badge hr-badge-' + hrEsc_(st) + '">' +
        (stage === 'pending_line' && waitingName
          ? hrEsc_(hrT('waitingFor', 'Waiting for ' + waitingName, { name: waitingName }))
          : hrEsc_(hrStatusText_(st))) +
        '</span>';
    var openFn = (r.entitlements && r.entitlements.__scan && r.entitlements.__scan.url)
      ? 'hrOpenScanRow_'
      : 'hrEditInList_';
    h += '<tr' + (canSel && picked ? ' class="hr-row-selected"' : '') + '>' +
      (showSel
        ? '<td class="hr-sel-col">' + (canSel
          ? '<input type="checkbox" id="hrSel-' + id + '" data-hr-sel="1" onclick="hrToggleRowSelect_(\'' + id + '\',event)"' + (picked ? ' checked' : '') + '>'
          : '') + '</td>'
        : '') +
      '<td>' + hrEsc_(r.no || r.num || '') + '</td>' +
      '<td><strong>' + hrEsc_(r.empName || '—') + '</strong><div style="color:var(--text-soft);font-size:12px;">' + hrEsc_(r.empCode || '') + '</div></td>' +
      '<td>' + hrEsc_(r.empDepartment || '—') + '</td>' +
      '<td>' + hrEsc_(hrLeaveTypeText_(r.leaveType) || '—') + '</td>' +
      '<td>' + hrEsc_(hrFmtDate_(r.startDate)) + (r.endDate && r.endDate !== r.startDate ? ' – ' + hrEsc_(hrFmtDate_(r.endDate)) : '') + '</td>' +
      '<td>' + hrEsc_(r.daysOut || '—') + '</td>' +
      '<td>' + statusCell + '</td>' +
      '<td>' + hrCreatedCellHtml_(r.createdAt || r.created_at) + '</td>' +
      '<td class="hr-phone-acts"><div class="hr-row-acts">' +
        '<button type="button" class="hr-btn-edit" onclick="event.stopPropagation();' + openFn + '(\'' + id + '\',\'list\')">' + hrEsc_(hrT('view', 'View')) + '</button>' +
        hrTrashBtnHtml_(r.id) +
        (!showSel ? '<button type="button" onclick="event.stopPropagation();hrPrintRow_(\'' + id + '\')">' + hrEsc_(hrT('printPdf', 'Print / PDF')) + '</button>' : '') +
      '</div></td></tr>';
  });
  h += '</tbody></table></div></section>';
  host.innerHTML = h;
  hrLabelListTables_(host);
}

function hrRenderDoneTable_() {
  var host = document.getElementById('hrDoneHost');
  var summary = document.getElementById('hrDoneSummary');
  if (!host) return;
  var completedAll = hrUnfiledCompletedRows_();
  var rejectedAll = (_hrRows || []).filter(function (r) { return hrStageOf_(r) === 'rejected'; });
  var completed = hrDoneVisibleCompleted_();
  var rejected = hrDoneVisibleRejected_();
  var q = hrVal_('hrDoneSearch');
  var rows = completed.concat(rejected);
  if (summary) {
    if (q) {
      summary.textContent = completed.length + ' of ' + completedAll.length + ' waiting to file, ' +
        rejected.length + ' of ' + rejectedAll.length + ' rejected';
    } else {
      summary.textContent = completed.length + ' waiting to file, ' + rejected.length + ' rejected';
    }
  }
  function rowHtml(r, showSel) {
    var rejectedRow = hrStageOf_(r) === 'rejected';
    var picked = !!_hrDoneSelected[String(r.id)];
    return '<tr' + (showSel && picked ? ' class="hr-row-selected"' : '') + '>' +
      (showSel
        ? '<td class="hr-sel-col"><input type="checkbox" id="hrDoneSel-' + hrEsc_(r.id) + '" data-hr-done-sel="1" onclick="hrToggleDoneRowSelect_(\'' + hrEsc_(r.id) + '\',event)"' + (picked ? ' checked' : '') + '></td>'
        : '') +
      '<td>' + hrEsc_(r.no || r.num || '') + '</td>' +
      '<td><strong>' + hrEsc_(r.empName || '—') + '</strong><div style="color:var(--text-soft);font-size:12px;">' + hrEsc_(r.empCode || '') + '</div></td>' +
      '<td>' + hrEsc_(r.empDepartment || '—') + '</td>' +
      '<td>' + hrEsc_(r.leaveType || '—') + '</td>' +
      '<td>' + hrEsc_(hrFmtDate_(r.startDate)) + (r.endDate && r.endDate !== r.startDate ? ' – ' + hrEsc_(hrFmtDate_(r.endDate)) : '') + '</td>' +
      '<td>' + hrEsc_(r.daysOut || '—') + '</td>' +
      '<td><span class="hr-badge hr-badge-' + (rejectedRow ? 'rejected' : 'completed') + '">' + (rejectedRow ? 'Rejected' : 'Completed') + '</span></td>' +
      '<td class="hr-phone-acts"><div class="hr-row-acts">' +
        '<button type="button" class="hr-btn-edit" onclick="hrEditInList_(\'' + hrEsc_(r.id) + '\',\'done\')">View</button>' +
        hrTrashBtnHtml_(r.id) +
        (!showSel ? '<button type="button" onclick="hrPrintRow_(\'' + hrEsc_(r.id) + '\')">Print / PDF</button>' : '') +
      '</div></td></tr>';
  }
  function rejectedHtml(list) {
    var h = '<section class="hr-stage hr-stage-rejected">';
    h += '<h3 class="hr-stage-title">Rejected <span>(' + list.length + ')</span></h3>';
    if (!list.length) {
      h += '<p class="hr-stage-empty">' + (q
        ? 'No rejected papers match that name or ID.'
        : 'Papers the director rejected come here, with no e-signature.') + '</p></section>';
      return h;
    }
    h += '<div class="hr-table-wrap"><table class="hr-list-table"><thead><tr>' +
      '<th>#</th><th>Employee</th><th>Department</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th></th>' +
      '</tr></thead><tbody>';
    list.forEach(function (r) { h += rowHtml(r, false); });
    h += '</tbody></table></div></section>';
    return h;
  }
  var showSel = !hrIsDirectorOnly_() && _hrDoneSelectMode && completed.length;
  var selN = hrDoneSelectedIds_().length;
  var groupSelN = completed.filter(function (r) { return !!_hrDoneSelected[String(r.id)]; }).length;
  var h = '<section class="hr-stage hr-stage-completed">';
  h += '<div class="hr-stage-head">';
  h += '<h3 class="hr-stage-title">Completed request <span>(' + completed.length + (q && completed.length !== completedAll.length ? ' of ' + completedAll.length : '') + ')</span></h3>';
  if (completedAll.length && !hrIsDirectorOnly_()) {
    h += '<div class="hr-stage-acts">';
    if (_hrDoneSelectMode) {
      h += '<span class="hr-select-count" id="hrDoneSelectCount">' + (selN ? selN + ' selected' : 'Select papers') + '</span>';
      if (hrCanWrite_()) {
        h += '<select id="hrFileSection" class="hr-file-select"><option value="">Move to…</option>' + hrFileSectionOptions_('') + '</select>';
        h += '<button type="button" class="hr-btn-confirm" onclick="hrFileSelectedCompleted_()">Move</button>';
      }
      h += '<button type="button" class="hr-btn-confirm" onclick="hrPrintSelectedCompleted_()">Print / PDF</button>';
      h += '<button type="button" onclick="hrToggleDoneSelectMode_(false)">Cancel</button>';
    } else {
      h += '<button type="button" onclick="hrToggleDoneSelectMode_(true)">Select</button>';
    }
    h += '</div>';
  }
  h += '</div>';
  if (!completedAll.length) {
    h += '<p class="hr-stage-empty">Papers the director has signed come here. Select them and move them into a leave type in the sidebar.</p></section>';
  } else if (!completed.length) {
    h += '<p class="hr-stage-empty">No papers match that name or ID.</p></section>';
  } else {
    h += '<div class="hr-table-wrap"><table class="hr-list-table"><thead><tr>' +
      (showSel ? '<th class="hr-sel-col"><input type="checkbox" id="hrDoneSelAll" onclick="hrSelectAllDone_(event)"' + (completed.length && groupSelN === completed.length ? ' checked' : '') + '></th>' : '') +
      '<th>#</th><th>Employee</th><th>Department</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th></th>' +
      '</tr></thead><tbody>';
    completed.forEach(function (r) { h += rowHtml(r, showSel); });
    h += '</tbody></table></div></section>';
  }
  if (!rows.length) {
    host.innerHTML = h + rejectedHtml([]);
    return;
  }
  host.innerHTML = h + rejectedHtml(rejected);
}

function hrRenderArchiveTable_() {
  var host = document.getElementById('hrArchiveHost');
  var summary = document.getElementById('hrArchiveSummary');
  var title = document.getElementById('hrArchiveTitle');
  var help = document.getElementById('hrArchiveHelp');
  if (!host) return;
  var meta = hrArchiveMeta_(_hrArchiveSection) || HR_ARCHIVE_SECTIONS[0];
  if (!hrArchiveAllowed_(meta.id)) {
    var firstOk = Object.keys(HR_ARCHIVE_ACCESS_KEYS).filter(hrArchiveAllowed_)[0];
    if (firstOk) meta = hrArchiveMeta_(firstOk) || meta;
  }
  _hrArchiveSection = meta.id;
  var isAll = meta.id === 'all';
  if (title) title.textContent = meta.label;
  if (help) {
    help.innerHTML = isAll
      ? 'Every paper you move into a leave type also appears here. Search by name or ID.'
      : 'Papers moved here from Completed request. Use <strong>Select</strong> then <strong>Print / PDF</strong> — choose Print or Save as PDF, move them to another type, or return them to Completed request.';
  }
  var allRows = hrFiledRows_(meta.id);
  var rows = hrArchiveVisibleRows_();
  var q = hrVal_('hrArchiveSearch');
  if (summary) {
    var base = q
      ? (rows.length + ' of ' + allRows.length + ' paper' + (allRows.length === 1 ? '' : 's') + ' matching “' + q + '”')
      : (allRows.length + ' paper' + (allRows.length === 1 ? '' : 's') + ' in ' + meta.label);
    var days = hrFiledDaySummary_(allRows);
    summary.innerHTML = hrEsc_(base) + (days ? '<span class="hr-filed-days">' + days + '</span>' : '');
  }
  var showSel = !hrIsDirectorOnly_() && _hrArchiveSelectMode && rows.length;
  var selN = hrArchiveSelectedIds_().length;
  var groupSelN = rows.filter(function (r) { return !!_hrArchiveSelected[String(r.id)]; }).length;
  var h = '<section class="hr-stage hr-stage-completed">';
  h += '<div class="hr-stage-head">';
  h += '<h3 class="hr-stage-title">' + hrEsc_(meta.label) + ' <span>(' + rows.length + (q && rows.length !== allRows.length ? ' of ' + allRows.length : '') + ')</span></h3>';
  if (allRows.length && !hrIsDirectorOnly_()) {
    h += '<div class="hr-stage-acts">';
    if (_hrArchiveSelectMode) {
      h += '<span class="hr-select-count" id="hrArchiveSelectCount">' + (selN ? selN + ' selected' : 'Select papers') + '</span>';
      if (hrCanWrite_()) {
        h += '<select id="hrArchiveFileSection" class="hr-file-select"><option value="">Move to…</option>' + hrFileSectionOptions_(isAll ? '' : meta.id) + '</select>';
        h += '<button type="button" class="hr-btn-confirm" onclick="hrFileSelectedArchive_()">Move</button>';
        h += '<button type="button" onclick="hrReturnSelectedArchive_()">Return to completed</button>';
      }
      h += '<button type="button" class="hr-btn-confirm" onclick="hrPrintSelectedArchive_()">Print / PDF</button>';
      h += '<button type="button" onclick="hrToggleArchiveSelectMode_(false)">Cancel</button>';
    } else {
      h += '<button type="button" onclick="hrToggleArchiveSelectMode_(true)">Select</button>';
    }
    h += '</div>';
  }
  h += '</div>';
  if (!allRows.length) {
    h += '<p class="hr-stage-empty">' + (isAll
      ? 'No filed papers yet. Move papers from Completed request into a leave type, and they also appear here.'
      : 'No papers in ' + hrEsc_(meta.label) + ' yet. Select papers in Completed request and move them here.') + '</p></section>';
    host.innerHTML = h;
  hrLabelListTables_(host);
    return;
  }
  if (!rows.length) {
    h += '<p class="hr-stage-empty">No papers match that name or ID.</p></section>';
    host.innerHTML = h;
  hrLabelListTables_(host);
    return;
  }
  h += '<div class="hr-table-wrap"><table class="hr-list-table"><thead><tr>' +
    (showSel ? '<th class="hr-sel-col"><input type="checkbox" id="hrArchiveSelAll" onclick="hrSelectAllArchive_(event)"' + (rows.length && groupSelN === rows.length ? ' checked' : '') + '></th>' : '') +
    '<th>#</th><th>Employee</th><th>Department</th>' + (isAll ? '<th>Section</th>' : '') + '<th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th></th>' +
    '</tr></thead><tbody>';
  rows.forEach(function (r) {
    var picked = !!_hrArchiveSelected[String(r.id)];
    var sec = hrArchiveMeta_(hrArchiveKey_(r));
    h += '<tr' + (showSel && picked ? ' class="hr-row-selected"' : '') + '>' +
      (showSel
        ? '<td class="hr-sel-col"><input type="checkbox" id="hrArchiveSel-' + hrEsc_(r.id) + '" data-hr-archive-sel="1" onclick="hrToggleArchiveRowSelect_(\'' + hrEsc_(r.id) + '\',event)"' + (picked ? ' checked' : '') + '></td>'
        : '') +
      '<td>' + hrEsc_(r.no || r.num || '') + '</td>' +
      '<td><strong>' + hrEsc_(r.empName || '—') + '</strong><div style="color:var(--text-soft);font-size:12px;">' + hrEsc_(r.empCode || '') + '</div></td>' +
      '<td>' + hrEsc_(r.empDepartment || '—') + '</td>' +
      (isAll ? '<td>' + hrEsc_(sec ? sec.label : hrArchiveKey_(r) || '—') + '</td>' : '') +
      '<td>' + hrEsc_(r.leaveType || '—') + '</td>' +
      '<td>' + hrEsc_(hrFmtDate_(r.startDate)) + (r.endDate && r.endDate !== r.startDate ? ' – ' + hrEsc_(hrFmtDate_(r.endDate)) : '') + '</td>' +
      '<td>' + hrEsc_(r.daysOut || '—') + '</td>' +
      '<td><span class="hr-badge hr-badge-completed">Completed</span></td>' +
      '<td class="hr-phone-acts"><div class="hr-row-acts">' +
        '<button type="button" class="hr-btn-edit" onclick="hrEditInList_(\'' + hrEsc_(r.id) + '\',\'archive\')">View</button>' +
        hrTrashBtnHtml_(r.id) +
        (!showSel ? '<button type="button" onclick="hrPrintRow_(\'' + hrEsc_(r.id) + '\')">Print / PDF</button>' : '') +
      '</div></td></tr>';
  });
  h += '</tbody></table></div></section>';
  host.innerHTML = h;
  hrLabelListTables_(host);
}

function hrRenderConfirmedTable_() {
  var host = document.getElementById('hrConfirmedHost');
  var summary = document.getElementById('hrConfirmedSummary');
  if (!host) return;
  var completed = hrCompletedRows_();
  if (summary) {
    summary.textContent = completed.length + ' confirmed paper' + (completed.length === 1 ? '' : 's');
  }
  var showSel = _hrConfirmedSelectMode && completed.length;
  var selN = hrConfirmedSelectedIds_().length;
  var groupSelN = completed.filter(function (r) { return !!_hrConfirmedSelected[String(r.id)]; }).length;
  var h = '<section class="hr-stage hr-stage-completed">';
  h += '<div class="hr-stage-head">';
  h += '<h3 class="hr-stage-title">Director confirmed <span>(' + completed.length + ')</span></h3>';
  if (completed.length) {
    h += '<div class="hr-stage-acts">';
    if (_hrConfirmedSelectMode) {
      h += '<span class="hr-select-count" id="hrConfirmedSelectCount">' + (selN ? selN + ' selected' : 'Select papers') + '</span>';
      h += '<button type="button" class="hr-btn-confirm" onclick="hrPrintSelectedConfirmed_()">Print / PDF</button>';
      h += '<button type="button" onclick="hrToggleConfirmedSelectMode_(false)">Cancel</button>';
    } else {
      h += '<button type="button" onclick="hrToggleConfirmedSelectMode_(true)">Select</button>';
    }
    h += '</div>';
  }
  h += '</div>';
  if (!completed.length) {
    h += '<p class="hr-stage-empty">Papers the director confirms appear here.</p></section>';
    host.innerHTML = h;
  hrLabelListTables_(host);
    return;
  }
  h += '<div class="hr-table-wrap"><table class="hr-list-table"><thead><tr>' +
    (showSel ? '<th class="hr-sel-col"><input type="checkbox" id="hrConfirmedSelAll" onclick="hrSelectAllConfirmed_(event)"' + (completed.length && groupSelN === completed.length ? ' checked' : '') + '></th>' : '') +
    '<th>#</th><th>Employee</th><th>Department</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th></th>' +
    '</tr></thead><tbody>';
  completed.forEach(function (r) {
    var picked = !!_hrConfirmedSelected[String(r.id)];
    h += '<tr' + (showSel && picked ? ' class="hr-row-selected"' : '') + '>' +
      (showSel
        ? '<td class="hr-sel-col"><input type="checkbox" id="hrConfirmedSel-' + hrEsc_(r.id) + '" data-hr-confirmed-sel="1" onclick="hrToggleConfirmedRowSelect_(\'' + hrEsc_(r.id) + '\',event)"' + (picked ? ' checked' : '') + '></td>'
        : '') +
      '<td>' + hrEsc_(r.no || r.num || '') + '</td>' +
      '<td><strong>' + hrEsc_(r.empName || '—') + '</strong><div style="color:var(--text-soft);font-size:12px;">' + hrEsc_(r.empCode || '') + '</div></td>' +
      '<td>' + hrEsc_(r.empDepartment || '—') + '</td>' +
      '<td>' + hrEsc_(r.leaveType || '—') + '</td>' +
      '<td>' + hrEsc_(hrFmtDate_(r.startDate)) + (r.endDate && r.endDate !== r.startDate ? ' – ' + hrEsc_(hrFmtDate_(r.endDate)) : '') + '</td>' +
      '<td>' + hrEsc_(r.daysOut || '—') + '</td>' +
      '<td><span class="hr-badge hr-badge-completed">Confirmed</span></td>' +
      '<td class="hr-phone-acts"><div class="hr-row-acts">' +
        '<button type="button" class="hr-btn-edit" onclick="hrEditInList_(\'' + hrEsc_(r.id) + '\',\'confirmed\')">View</button>' +
        (!showSel ? '<button type="button" onclick="hrPrintRow_(\'' + hrEsc_(r.id) + '\')">Print / PDF</button>' : '') +
      '</div></td></tr>';
  });
  h += '</tbody></table></div></section>';
  host.innerHTML = h;
  hrLabelListTables_(host);
}

function hrSignedRows_() {
  var status = hrVal_('hrSignedFilter');
  var q = hrVal_('hrSignedSearch').toLowerCase();
  return (_hrRows || []).filter(function (r) {
    if (!hrUserSignedPaper_(r)) return false;
    var state = hrSignedDirectorState_(r);
    if (status === 'pending' && state.id !== 'pending') return false;
    if (status === 'confirmed' && state.id !== 'confirmed') return false;
    if (q) {
      var hay = [r.no, r.num, r.empName, r.empCode, r.empDepartment, r.empJobTitle, r.leaveType, r.daysOut, r.replacement, hrUserSignedSlot_(r), state.label]
        .join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }).sort(function (a, b) {
    var da = String(hrUserSignedAt_(b) || b.updatedAt || '');
    var db = String(hrUserSignedAt_(a) || a.updatedAt || '');
    if (da !== db) return da < db ? -1 : 1;
    return (Number(b.num) || 0) - (Number(a.num) || 0);
  });
}

function hrRenderSignedTable_() {
  var host = document.getElementById('hrSignedHost');
  var summary = document.getElementById('hrSignedSummary');
  if (!host) return;
  var rows = hrSignedRows_();
  var pendingN = rows.filter(function (r) { return hrSignedDirectorState_(r).id === 'pending'; }).length;
  var confirmedN = rows.filter(function (r) { return hrSignedDirectorState_(r).id === 'confirmed'; }).length;
  if (summary) {
    summary.textContent = hrT('signedSummary', rows.length
      ? (rows.length + ' signed paper' + (rows.length === 1 ? '' : 's') +
        ' · ' + pendingN + ' pending · ' + confirmedN + ' director confirmed')
      : 'No signed papers yet.', { n: rows.length, pending: pendingN, confirmed: confirmedN });
  }
  var h = '<section class="hr-stage">';
  h += '<div class="hr-stage-head hr-saved-head">';
  h += '<h3 class="hr-stage-title">' + hrEsc_(hrT('signedHead', 'My e-signatures (' + rows.length + ')', { n: rows.length })) + '</h3>';
  h += '</div>';
  if (!rows.length) {
    h += '<p class="hr-stage-empty">' + hrEsc_(hrT('signedEmpty', 'When you confirm an e-signature, that paper is saved here with the ID, dates, days, and whether the director has confirmed.')) + '</p></section>';
    host.innerHTML = h;
  hrLabelListTables_(host);
    return;
  }
  h += '<div class="hr-signed-list">';
  rows.forEach(function (r) {
    var id = hrEsc_(r.id);
    var state = hrSignedDirectorState_(r);
    var openFn = (r.entitlements && r.entitlements.__scan && r.entitlements.__scan.url)
      ? 'hrOpenScanRow_'
      : 'hrEditInList_';
    var dates = hrFmtDate_(r.startDate) + (r.endDate && r.endDate !== r.startDate ? ' – ' + hrFmtDate_(r.endDate) : '');
    h += '<article class="hr-signed-card">';
    h += '<div class="hr-signed-card-top">';
    h += '<strong>#' + hrEsc_(r.no || r.num || '') + '</strong>';
    h += '<span class="hr-badge hr-badge-' + hrEsc_(state.badge) + '">' + hrEsc_(state.label) + '</span>';
    h += '</div>';
    h += '<h4 class="hr-signed-name">' + hrEsc_(r.empName || '—') + '</h4>';
    h += '<dl class="hr-signed-dl">';
    h += '<div><dt>' + hrEsc_(hrT('id', 'ID')) + '</dt><dd>' + hrEsc_(r.empCode || '—') + '</dd></div>';
    h += '<div><dt>' + hrEsc_(hrT('colDepartment', 'Department')) + '</dt><dd>' + hrEsc_(r.empDepartment || '—') + '</dd></div>';
    h += '<div><dt>' + hrEsc_(hrT('colJob', 'Job title')) + '</dt><dd>' + hrEsc_(r.empJobTitle || '—') + '</dd></div>';
    h += '<div><dt>' + hrEsc_(hrT('colType', 'Type')) + '</dt><dd>' + hrEsc_(hrLeaveTypeText_(r.leaveType) || '—') + '</dd></div>';
    h += '<div><dt>' + hrEsc_(hrT('colDates', 'Dates')) + '</dt><dd>' + hrEsc_(dates || '—') + '</dd></div>';
    h += '<div><dt>' + hrEsc_(hrT('colDays', 'Days')) + '</dt><dd>' + hrEsc_(r.daysOut || '—') + '</dd></div>';
    h += '<div><dt>' + hrEsc_(hrT('signedAs', 'Signed as')) + '</dt><dd>' + hrEsc_(hrUserSignedSlot_(r)) + '</dd></div>';
    h += '<div><dt>' + hrEsc_(hrT('signedOn', 'Signed on')) + '</dt><dd>' + hrEsc_(hrFmtDate_(hrUserSignedAt_(r)) || '—') + '</dd></div>';
    if (r.replacement) h += '<div><dt>' + hrEsc_(hrT('replacement', 'Replacement')) + '</dt><dd>' + hrEsc_(r.replacement) + '</dd></div>';
    if (state.id === 'confirmed' && r.directorSignedAt) {
      h += '<div><dt>' + hrEsc_(hrT('directorSigned', 'Director signed')) + '</dt><dd>' + hrEsc_(hrFmtDate_(r.directorSignedAt)) + '</dd></div>';
    }
    h += '</dl>';
    h += '<div class="hr-row-acts hr-phone-acts">';
    h += '<button type="button" class="hr-btn-edit" onclick="' + openFn + '(\'' + id + '\',\'signed\')">' + hrEsc_(hrT('view', 'View')) + '</button>';
    h += '<button type="button" onclick="hrPrintRow_(\'' + id + '\')">' + hrEsc_(hrT('printPdf', 'Print / PDF')) + '</button>';
    h += '</div></article>';
  });
  h += '</div></section>';
  host.innerHTML = h;
  hrLabelListTables_(host);
}

function hrSpinRefresh_(on) {
  var icon = document.getElementById('navRefreshIcon');
  if (icon) icon.classList.toggle('spinning', !!on);
  var btn = icon && icon.closest ? icon.closest('button') : null;
  if (btn) btn.setAttribute('aria-busy', on ? 'true' : 'false');
}

function hrFetchTeam_() {
  if (!hrCanSeeTab_('team')) return Promise.resolve();
  _hrTeamLoaded = false;
  return fetchJSONRetry({ action: 'listHrTeam', token: hrToken_() }, 1, 45000).then(function (d) {
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Could not load your employees.');
    _hrTeam = Array.isArray(d.people) ? d.people : [];
    _hrTeamNote = d.message || '';
    _hrTeamLoaded = true;
    var team = document.getElementById('team');
    if (team && team.classList.contains('active')) hrRenderTeam_();
  }).catch(function () {
    _hrTeamLoaded = false;
  });
}

function hrRefresh_() {
  return hrLoad_(true, true);
}

function hrLoad_(force, spin) {
  if (spin) {
    var iconBusy = document.getElementById('navRefreshIcon');
    if (iconBusy && iconBusy.classList.contains('spinning')) return;
    hrSpinRefresh_(true);
  }
  if (force) {
    _hrEmployeesLoaded = false;
    _hrTeamLoaded = false;
  }
  var spinStarted = spin ? Date.now() : 0;
  function stopSpin_() {
    if (!spin) return;
    var wait = Math.max(0, 800 - (Date.now() - spinStarted));
    setTimeout(function () { hrSpinRefresh_(false); }, wait);
  }
  hrRenderTable_();
  return fetchJSONRetry({ action: 'getHrLeaveRequests', token: hrToken_() }, force ? 1 : 2, 45000)
    .then(function (d) {
      if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) return;
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Could not load');
      _hrRows = (Array.isArray(d.rows) ? d.rows : (Array.isArray(d) ? d : [])).map(function (r) {
        return hrRepairRowScan_(r);
      });
      return Promise.all([hrSeedVac2IfNeeded_(), hrLoadVacScanUrls_()]).then(function () {
        if (hrIsHrStaff_() && !hrIsSignerOnly_()) hrLoadLineManagers_();
        if (hrCanSeeTab_('employees') || hrCanSeeTab_('form')) {
          hrEnsureEmployees_().then(function () {
            if (document.getElementById('employees') && document.getElementById('employees').classList.contains('active')) hrRenderEmployees_();
          }).catch(function () { /* suggest stays empty until refresh */ });
        }
        hrRenderTable_();
        hrRenderSignedTable_();
        hrRenderDoneTable_();
        hrRenderConfirmedTable_();
        hrRenderArchiveTable_();
        if (spin) return hrFetchTeam_();
        if (document.getElementById('team') && document.getElementById('team').classList.contains('active')) hrRenderTeam_();
      });
    })
    .catch(function (err) {
      hrRenderTable_();
      var errHtml = typeof empireErrorHtml === 'function'
        ? empireErrorHtml(err.message || 'Could not load leave requests.', 'Try Refresh.')
        : '<p>' + hrEsc_(err.message || 'Load failed') + '</p>';
      var doneHost = document.getElementById('hrDoneHost');
      if (doneHost) doneHost.innerHTML = errHtml;
      var confirmedHost = document.getElementById('hrConfirmedHost');
      if (confirmedHost) confirmedHost.innerHTML = errHtml;
      var archiveHost = document.getElementById('hrArchiveHost');
      if (archiveHost) archiveHost.innerHTML = errHtml;
      var signedHost = document.getElementById('hrSignedHost');
      if (signedHost) signedHost.innerHTML = errHtml;
    })
    .then(function () {
      stopSpin_();
      if (typeof hrTourMaybeOffer_ === 'function') hrTourMaybeOffer_();
    }, function () { stopSpin_(); });
}

function hrEmptyScan_() {
  var pos = hrDirectorBoxPos_();
  return { url: '', directorSig: '', x: pos.x, y: pos.y, w: pos.w, h: pos.h };
}

function hrSyncScanFields_() {
  var nameEl = document.getElementById('hr-scanEmpName');
  var dateEl = document.getElementById('hr-scanStartDate');
  if (nameEl) nameEl.value = hrVal_('hr-empName');
  if (dateEl) dateEl.value = hrVal_('hr-startDate');
}

function hrScanStatusText_() {
  if (!_hrScan.url) return 'No scan yet';
  return _hrScan.directorSig ? 'Scan attached — director signed' : 'Scan attached — add director e-signature';
}

function hrScanCanEdit_() {
  if (!_hrScan.directorSig) return false;
  var st = hrVal_('hr-status');
  var stage = hrStageOf_({ status: st });
  if (stage === 'completed' || stage === 'rejected') return false;
  return hrCanWrite_() || hrDirectorCanSign_();
}

function hrApplyScanSigBox_() {
  var box = document.getElementById('hrScanDirBox');
  var sig = document.getElementById('hrScanDirSig');
  var target = document.getElementById('hrScanTarget');
  var pos = hrLockDirectorStampPlace_(hrDirectorBoxPos_());
  _hrScan.x = pos.x;
  _hrScan.y = pos.y;
  _hrScan.w = pos.w;
  _hrScan.h = pos.h;
  if (target) {
    target.style.left = (pos.x * 100) + '%';
    target.style.top = (pos.y * 100) + '%';
    target.style.width = (pos.w * 100) + '%';
    target.style.height = (pos.h * 100) + '%';
    target.style.display = _hrScan.directorSig ? 'none' : '';
  }
  if (!box) return;
  box.style.left = (pos.x * 100) + '%';
  box.style.top = (pos.y * 100) + '%';
  box.style.width = (pos.w * 100) + '%';
  box.style.height = (pos.h * 100) + '%';
  box.classList.remove('hr-scan-dir-edit');
  box.classList.add('hr-scan-dir-locked');
  if (sig) {
    sig.removeAttribute('style');
    sig.draggable = false;
  }
}

function hrRenderScan_() {
  var wrap = document.getElementById('hrScanStageWrap');
  var img = document.getElementById('hrScanImg');
  var sig = document.getElementById('hrScanDirSig');
  var box = document.getElementById('hrScanDirBox');
  var hint = document.getElementById('hrScanHint');
  var status = document.getElementById('hrScanFormStatus');
  if (status) status.textContent = hrScanStatusText_();
  if (!wrap || !img) return;
  if (!_hrScan.url) {
    wrap.style.display = 'none';
    img.removeAttribute('src');
    if (box) box.hidden = true;
    if (sig) { sig.hidden = true; sig.removeAttribute('src'); }
    if (hint) hint.textContent = 'No paper yet. Scan or upload the leave form, then put your account e-signature on the Director box.';
    return;
  }
  wrap.style.display = '';
  var hrSrc = hrScanSrc_(_hrScan.url);
  if (!hrSrc) img.removeAttribute('src');
  else if (img.src !== hrSrc) img.src = hrSrc;
  if (!img.getAttribute('data-hr-sig-load')) {
    img.setAttribute('data-hr-sig-load', '1');
    img.addEventListener('load', function () { hrApplyScanSigBox_(); });
  }
  if (sig && _hrScan.directorSig) {
    if (sig.getAttribute('src') !== _hrScan.directorSig) sig.src = _hrScan.directorSig;
    sig.hidden = false;
    if (box) box.hidden = false;
  } else {
    if (sig) { sig.hidden = true; sig.removeAttribute('src'); }
    if (box) box.hidden = true;
  }
  hrApplyScanSigBox_();
  if (hint) {
    if (!_hrScan.directorSig) hint.textContent = 'Scan loaded. Add your account e-signature on the Director box.';
    else if (hrScanCanEdit_()) hint.textContent = 'Director e-signature placed.';
    else hint.textContent = 'Director e-signature is locked on this paper.';
  }
  hrSyncScanChrome_();
}

function hrApplyDirectorOnly_(dataUrl, openPickerDone) {
  var url = String(dataUrl || '').trim();
  if (!url) return;
  _hrSigs.director = url;
  _hrScan.directorSig = url;
  var pos = hrLockDirectorStampPlace_(hrDirectorBoxPos_());
  _hrScan.x = pos.x;
  _hrScan.y = pos.y;
  _hrScan.w = pos.w;
  _hrScan.h = pos.h;
  hrSet_('hr-directorSignedAt', hrToday_());
  hrSet_('hr-directorStatus', 'approved');
  hrRenderSig_('director');
  hrRenderScan_();
  if (openPickerDone) hrMsg_('Director e-signature placed.', true);
}

function hrOpenScanDirectorSig_() {
  if (!_hrScan.url) { hrMsg_('Scan or upload the paper first.', false); return; }
  if (_hrScan.directorSig) {
    hrMsg_('Director e-signature is locked on this paper.', true);
    return;
  }
  var saved = hrAccountSig_();
  if (saved) {
    hrApplyDirectorOnly_(saved, false);
    return;
  }
  if (!hrCanWrite_() && !hrDirectorCanSign_()) {
    hrMsg_('Your e-signature is not on this account yet. Ask admin to upload it on Users.', false);
    return;
  }
  hrMsg_('Upload your e-signature once. It is saved on this account for next time.', true);
  var inp = document.getElementById('hr-scan-dir-sig');
  if (inp) inp.click();
}

function hrOnScanDirectorSig_(e) {
  var file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!hrCanWrite_() && !hrDirectorCanSign_()) return;
  var reader = new FileReader();
  reader.onload = function () {
    var url = String(reader.result || '');
    hrApplyDirectorOnly_(url, true);
    if (hrDirectorCanSign_()) {
      hrRememberAccountSig_(url);
      hrMsg_('E-signature saved on your account.', true);
    }
  };
  reader.readAsDataURL(file);
}

function hrCompressScan_(file) {
  return new Promise(function (resolve, reject) {
    var kind = String(file && file.type || '');
    if (kind === 'application/pdf') {
      reject(new Error('Please photograph or upload a JPG/PNG of the paper.'));
      return;
    }
    if (!file || kind.indexOf('image/') !== 0) {
      reject(new Error('Please photograph or upload a picture of the paper.'));
      return;
    }
    var r = new FileReader();
    r.onerror = function () { reject(new Error('Could not read the scan.')); };
    r.onload = function (ev) {
      var img = new Image();
      img.onerror = function () { reject(new Error('Could not read that image.')); };
      img.onload = function () {
        var max = 1600;
        var s = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * s));
        c.height = Math.max(1, Math.round(img.height * s));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        var dataUrl = c.toDataURL('image/jpeg', 0.72);
        c.toBlob(function (b) {
          resolve({ blob: b, dataUrl: dataUrl });
        }, 'image/jpeg', 0.72);
      };
      img.src = ev.target.result;
    };
    r.readAsDataURL(file);
  });
}

function hrOnScanFile_(e) {
  var file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file || !hrCanWrite_()) return;
  hrMsg_('Loading scan…', true);
  hrCompressScan_(file).then(function (out) {
    _hrScan.url = out.dataUrl;
    if (!_hrScan.directorSig) {
      var pos = hrDirectorBoxPos_();
      _hrScan.x = pos.x;
      _hrScan.y = pos.y;
      _hrScan.w = pos.w;
      _hrScan.h = pos.h;
    }
    hrRenderScan_();
    var finish = function (url) {
      if (url) _hrScan.url = url;
      hrRenderScan_();
      hrMsg_('Scan loaded. Add your account e-signature on the Director box.', true);
      setTimeout(hrOpenScanDirectorSig_, 250);
    };
    if (out.blob && typeof empireUploadPhotoAsync === 'function') {
      return empireUploadPhotoAsync(out.blob, 'hr-leave-scans').then(function (url) {
        finish(url || out.dataUrl);
      });
    }
    finish(out.dataUrl);
  }).catch(function (err) {
    hrMsg_(err.message || 'Could not load the scan.', false);
  });
}

function hrClearScan_() {
  if (!hrCanWrite_()) return;
  _hrScan = hrEmptyScan_();
  hrRenderScan_();
  hrMsg_('Scan removed. Director e-signature on the paper was cleared; the digital Director box is unchanged.', true);
}

function hrSaveFromScan_() {
  var scanName = hrVal_('hr-scanEmpName');
  var scanDate = hrVal_('hr-scanStartDate');
  if (scanName) hrSet_('hr-empName', scanName);
  if (scanDate) hrSet_('hr-startDate', scanDate);
  if (!hrVal_('hr-startDate')) hrSet_('hr-startDate', hrToday_());
  if (!hrVal_('hr-endDate')) hrSet_('hr-endDate', hrVal_('hr-startDate'));
  if (!_hrScan.url) { hrMsg_('Scan or upload the paper first.', false); return; }
  hrSave_();
}

function hrOpenScanRow_(id, fromTab) {
  var row = _hrRows.find(function (r) { return String(r.id) === String(id); });
  if (row && row.lite) {
    hrEnsureFullRow_(id).then(function (full) {
      if (!full || full.lite) {
        hrMsg_(hrT('openFailed', 'Could not open this paper.'), false);
        return;
      }
      hrOpenScanRow_(id, fromTab);
    });
    return;
  }
  if (!row) return;
  hrRepairRowScan_(row);
  if (fromTab) _hrReturnTab = fromTab;
  else if (hrStageOf_(row) === 'completed') _hrReturnTab = hrIsDirectorOnly_() ? 'list' : 'done';
  else if (hrStageOf_(row) === 'rejected') _hrReturnTab = 'done';
  else _hrReturnTab = 'list';
  hrFillForm_(row);
  hrSetListEditing_(false);
  hrSwitchTab_(null, 'scan');
  hrSyncScanChrome_();
}

function hrSyncScanChrome_() {
  var writeActs = document.getElementById('hrScanWriteActs');
  var ret = document.getElementById('hrScanReturnBtn');
  var dirBtn = document.getElementById('hrScanDirBtn');
  var st = hrVal_('hr-status');
  var stage = hrStageOf_({ status: st });
  var canWriteScan = hrCanWrite_() && stage === 'inbox';
  var canPlace = !!_hrScan.url && (hrScanCanEdit_() || hrDirectorCanSign_());
  if (writeActs) writeActs.style.display = canWriteScan ? '' : 'none';
  if (dirBtn) dirBtn.style.display = canPlace ? '' : 'none';
  if (ret) {
    ret.style.display = hrVal_('hr-id') ? '' : 'none';
    ret.textContent = hrReturnBtnLabel_();
  }
}

function hrPrintScan_() {
  if (!_hrScan.url) { hrMsg_('Scan or upload the paper first.', false); return; }
  var id = hrVal_('hr-id');
  var row = id && (_hrRows || []).find(function (r) { return String(r.id) === String(id); });
  if (row && hrStageOf_(row) === 'completed') {
    hrPrintRow_(id);
    return;
  }
  hrPickPrintMode_().then(function (mode) {
    if (!mode) return;
    var scanRow = row || {
      empName: hrVal_('hr-empName'),
      entitlements: { __scan: _hrScan }
    };
    if (!row) {
      scanRow.entitlements = { __scan: _hrScan };
    }
    var page = hrBatchScanPage_(scanRow);
    page.className = 'hr-print-page hr-batch-scan-page';
    hrWaitImages_(page, function () {
      hrRunPrintFrame_(page.outerHTML, 'Leave Request', mode);
    });
  });
}

function hrScanDirPointerDown_(ev, handle) {
  return;
}

function hrScanDirPointerMove_(ev) {
  if (!_hrScanDrag) return;
  var rec = _hrScanDrag.stage.getBoundingClientRect();
  if (!rec.width || !rec.height) return;
  var px = (ev.clientX - rec.left) / rec.width;
  var py = (ev.clientY - rec.top) / rec.height;
  var dx = px - _hrScanDrag.px;
  var dy = py - _hrScanDrag.py;
  var x = _hrScanDrag.x;
  var y = _hrScanDrag.y;
  var w = _hrScanDrag.w;
  var h = _hrScanDrag.h;
  var handle = _hrScanDrag.handle;
  if (handle === 'move') {
    x = _hrScanDrag.x + dx;
    y = _hrScanDrag.y + dy;
  } else {
    return;
  }
  var next = hrLockDirectorStampPlace_({ x: x, y: y, w: w, h: h });
  _hrScan.x = next.x;
  _hrScan.y = next.y;
  _hrScan.w = next.w;
  _hrScan.h = next.h;
  hrApplyScanSigBox_();
}

function hrScanDirPointerUp_() {
  _hrScanDrag = null;
}

function hrBindScanDrag_() {
  var box = document.getElementById('hrScanDirBox');
  if (!box || box.getAttribute('data-bound')) return;
  box.setAttribute('data-bound', '1');
  box.addEventListener('dragstart', function (ev) { ev.preventDefault(); });
  box.addEventListener('pointerdown', function (ev) {
    var handle = ev.target && ev.target.getAttribute && ev.target.getAttribute('data-handle');
    hrScanDirPointerDown_(ev, handle || 'move');
  });
  window.addEventListener('pointermove', hrScanDirPointerMove_);
  window.addEventListener('pointerup', hrScanDirPointerUp_);
  window.addEventListener('pointercancel', hrScanDirPointerUp_);
}

var HR_TRASH_SHEETS = ['HrLeaveRequests'];

function hrShowStaffTools_() {
  var show = hrIsHrStaff_() && !hrIsSignerOnly_();
  var trash = document.getElementById('btnHrTrash');
  var reset = document.getElementById('btnHrReset');
  if (trash) trash.style.display = show ? '' : 'none';
  if (reset) reset.style.display = show ? '' : 'none';
}

function hrRbOpen_() {
  if (!hrIsHrStaff_()) return;
  var m = document.getElementById('hrRbModal');
  if (m) m.style.display = 'flex';
  hrRbLoad_();
}

function hrRbClose_() {
  var m = document.getElementById('hrRbModal');
  if (m) m.style.display = 'none';
}

function hrRbItemHtml_(it) {
  var when = String(it.deletedAt || '').replace('T', ' ').slice(0, 16);
  var how = it.reason === 'reset'
    ? '<span class="rb-how reset">Reset</span>'
    : '<span class="rb-how">Delete</span>';
  var title = hrEsc_(it.preview || it.empName || 'Leave request');
  var ref = it.num ? ('<span class="rb-ref">#' + hrEsc_(String(it.num)) + '</span> ') : '';
  var st = String(it.status || '');
  var status = st
    ? '<span class="rb-status open">' + hrEsc_(HR_STATUS_LABEL[st] || st) + '</span>'
    : '';
  var locParts = [];
  if (it.empCode) locParts.push(String(it.empCode));
  if (it.leaveType) locParts.push(String(it.leaveType));
  var loc = hrEsc_(locParts.join(' · '));
  var tid = hrEsc_(it.trashId);
  return '<div class="rb-item">'
    + '<div class="rb-body">'
    + '<div class="rb-title">' + ref + title + ' ' + status + '</div>'
    + (loc ? '<div class="rb-loc">' + loc + '</div>' : '')
    + '<div class="rb-meta">' + hrEsc_(when) + (it.deletedBy ? (' · ' + hrEsc_(it.deletedBy)) : '') + ' · ' + how + '</div>'
    + '</div>'
    + '<div class="rb-actions">'
    + '<button type="button" class="rb-restore" onclick="hrRbRestore_(\'' + tid + '\')">Restore</button>'
    + '<button type="button" class="rb-purge" onclick="hrRbPurge_(\'' + tid + '\')" title="Delete forever">✕</button>'
    + '</div></div>';
}

function hrRbLoad_() {
  var box = document.getElementById('hrRbList');
  if (!box) return;
  box.innerHTML = '<p style="color:var(--text-faint);">Loading…</p>';
  fetchJSONRetry({
    action: 'getTrash',
    dept: HR_DEPT,
    sheets: HR_TRASH_SHEETS,
    token: hrToken_()
  }, 1, 30000).then(function (d) {
    if (d && d.ok === false) throw new Error(d.message || d.error || 'Could not load bin');
    var items = Array.isArray(d) ? d : (Array.isArray(d.items) ? d.items : []);
    if (!items.length) {
      box.innerHTML = '<p style="color:var(--text-faint);">The bin is empty.</p>';
      return;
    }
    box.innerHTML = '<div class="rb-items">' + items.map(hrRbItemHtml_).join('') + '</div>';
  }).catch(function (e) {
    box.innerHTML = '<p style="color:#C5504F;">' + hrEsc_(e.message || 'Could not load') + '</p>';
  });
}

function hrRbRestore_(id) {
  var go = function () {
    fetchJSONRetry({
      action: 'restoreTrash',
      dept: HR_DEPT,
      sheets: HR_TRASH_SHEETS,
      trashIds: [id],
      token: hrToken_()
    }, 1, 30000).then(function (d) {
      if (d && d.ok === false) throw new Error(d.message || d.error || 'Restore failed');
      hrRbLoad_();
      return hrLoad_(true);
    }).catch(function (e) {
      hrMsg_(e.message || 'Restore failed.', false);
    });
  };
  if (typeof uiConfirm === 'function') {
    uiConfirm('Restore this leave request?').then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm('Restore this leave request?')) go();
}

function hrRbPurge_(id) {
  var go = function () {
    fetchJSONRetry({
      action: 'purgeTrash',
      dept: HR_DEPT,
      sheets: HR_TRASH_SHEETS,
      trashIds: [id],
      token: hrToken_()
    }, 1, 30000).then(function (d) {
      if (d && d.ok === false) throw new Error(d.message || d.error || 'Delete forever failed');
      hrRbLoad_();
    }).catch(function (e) {
      hrMsg_(e.message || 'Delete forever failed.', false);
    });
  };
  var msg = 'Delete this record forever? This cannot be undone.';
  if (typeof uiConfirm === 'function') {
    uiConfirm(msg, { danger: true }).then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm(msg)) go();
}

function hrRbRestoreAll_() {
  var go = function () {
    fetchJSONRetry({
      action: 'restoreTrash',
      dept: HR_DEPT,
      sheets: HR_TRASH_SHEETS,
      token: hrToken_()
    }, 1, 60000).then(function (d) {
      if (d && d.ok === false) throw new Error(d.message || d.error || 'Restore failed');
      hrRbLoad_();
      return hrLoad_(true);
    }).catch(function (e) {
      hrMsg_(e.message || 'Restore failed.', false);
    });
  };
  if (typeof uiConfirm === 'function') {
    uiConfirm('Restore everything in the bin?').then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm('Restore everything in the bin?')) go();
}

function hrRbEmpty_() {
  var go = function () {
    fetchJSONRetry({
      action: 'purgeTrash',
      dept: HR_DEPT,
      sheets: HR_TRASH_SHEETS,
      token: hrToken_()
    }, 1, 60000).then(function (d) {
      if (d && d.ok === false) throw new Error(d.message || d.error || 'Empty bin failed');
      hrRbLoad_();
    }).catch(function (e) {
      hrMsg_(e.message || 'Empty bin failed.', false);
    });
  };
  var msg = 'Empty the Recycle Bin? This deletes every item forever.';
  if (typeof uiConfirm === 'function') {
    uiConfirm(msg, { danger: true }).then(function (ok) { if (ok) go(); });
    return;
  }
  if (confirm(msg)) go();
}

function hrOpenResetModal_() {
  if (!hrCanWrite_()) return;
  var m = document.getElementById('hrResetModal');
  var pw = document.getElementById('hrResetPwInput');
  var msg = document.getElementById('hrResetMsg');
  if (pw) pw.value = '';
  if (msg) msg.textContent = '';
  if (m) m.style.display = 'flex';
  if (pw) setTimeout(function () { pw.focus(); }, 50);
}

function hrCloseResetModal_() {
  var m = document.getElementById('hrResetModal');
  if (m) m.style.display = 'none';
}

function hrDoReset_() {
  var pwEl = document.getElementById('hrResetPwInput');
  var msg = document.getElementById('hrResetMsg');
  if (!pwEl || !msg) return;
  var pw = String(pwEl.value || '');
  if (!pw) {
    msg.style.color = '#C5504F';
    msg.textContent = 'Please enter the password.';
    return;
  }
  msg.style.color = 'var(--text-soft)';
  msg.textContent = 'Moving to Recycle Bin…';
  fetchJSONRetry({
    action: 'clearHrLeaveRequests',
    token: hrToken_(),
    resetPassword: pw,
    username: typeof empireGetUser === 'function' ? empireGetUser() : ''
  }, 1, 60000).then(function (d) {
    if (d && d.error === 'bad_password') {
      msg.style.color = '#C5504F';
      msg.textContent = 'Wrong password — nothing was deleted.';
      return;
    }
    if (d && d.error === 'not_allowed') {
      msg.style.color = '#C5504F';
      msg.textContent = 'Not allowed.';
      return;
    }
    if (d && d.ok === false) {
      msg.style.color = '#C5504F';
      msg.textContent = d.message || d.error || 'Reset failed';
      return;
    }
    msg.style.color = '#1d9e75';
    msg.textContent = 'Moved ' + (d.cleared || 0) + ' leave request(s) to the Recycle Bin.';
    hrLoad_(true);
    setTimeout(hrCloseResetModal_, 900);
  }).catch(function (e) {
    msg.style.color = '#C5504F';
    msg.textContent = e.message || 'Reset failed';
  });
}

function hrSave_() {
  if (_hrSaving || !hrCanWrite_()) return;
  var body = hrCollect_();
  if (!body.empName) { hrMsg_('Employee name is required.', false); return; }
  if (!body.startDate) { hrMsg_('Start date is required.', false); return; }
  if (!body.leaveType) { hrMsg_('Select a type of leave.', false); return; }
  if (body.lineManagerStatus === 'rejected' || body.directorStatus === 'rejected') {
    if (body.status !== 'rejected') body.status = 'rejected';
  }
  _hrSaving = true;
  hrMsg_('Saving…', true);
  var action = body.id ? 'updateHrLeaveRequest' : 'addHrLeaveRequest';
  fetchJSONRetry(Object.assign({ action: action, token: hrToken_() }, body), 1, 45000)
    .then(function (d) {
      if (typeof empireAuthHandleInvalidSession_ === 'function' && empireAuthHandleInvalidSession_(d)) return;
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Save failed');
      hrMsg_('Saved.', true);
      if (d.row) hrFillForm_(d.row);
      var stay = _hrListEditing;
      return hrLoad_(true).then(function () {
        if (stay) hrSetListEditing_(true);
      });
    })
    .catch(function (err) {
      hrMsg_(err.message || 'Save failed.', false);
    })
    .finally(function () {
      _hrSaving = false;
    });
}

function hrDelete_() {
  hrDeleteRow_(hrVal_('hr-id'));
}

function hrPrintFieldText_(el) {
  if (!el) return '';
  if (el.tagName === 'SELECT') {
    var opt = el.options[el.selectedIndex];
    return opt ? String(opt.text || '') : String(el.value || '');
  }
  return String(el.value || '');
}

function hrPaperFieldKey_(el) {
  return (el && (el.getAttribute('data-hr-id') || el.id)) || '';
}

function hrBakePrintClone_(src) {
  var clone = src.cloneNode(true);
  var srcFields = src.querySelectorAll('input, select, textarea');
  var destFields = clone.querySelectorAll('input, select, textarea');
  var i;
  for (i = 0; i < srcFields.length; i++) {
    var el = srcFields[i];
    var dest = destFields[i];
    if (!dest || !dest.parentNode) continue;
    var key = hrPaperFieldKey_(el);
    if (el.classList.contains('hr-date-native') || el.type === 'hidden' || el.type === 'file' || key === 'hr-lineManagerName' || key === 'hr-empSignature' || key === 'hr-hrSignature') {
      dest.parentNode.removeChild(dest);
      continue;
    }
    var span = document.createElement('span');
    span.className = (dest.className || 'hr-cell-input').replace(/\bhr-date-native\b/g, '').trim() || 'hr-cell-input';
    if (key === 'hr-startDate-view' || key === 'hr-endDate-view') {
      var nativeKey = key.replace(/-view$/, '');
      var native = src.querySelector('[data-hr-id="' + nativeKey + '"]');
      if (!native && el.id) native = src.querySelector('[id="' + el.id.replace(/-view$/, '').replace(/"/g, '') + '"]');
      span.textContent = hrFmtAbsenceDate_(native && native.value) || hrPrintFieldText_(el);
    } else {
      span.textContent = hrPrintFieldText_(el);
    }
    if (el.style && el.style.display) span.style.display = el.style.display;
    dest.parentNode.replaceChild(span, dest);
  }
  clone.querySelectorAll('.hr-date-native').forEach(function (el) {
    if (el.parentNode) el.parentNode.removeChild(el);
  });
  clone.classList.remove('hr-layout-on', 'hr-layout-dragging');
  clone.querySelectorAll('.hr-layout-sel').forEach(function (el) {
    el.classList.remove('hr-layout-sel');
  });
  return clone;
}

function hrPrintFrameCss_() {
  return '@page{size:A4 portrait;margin:0;}'
    + 'html,body{margin:0;padding:0;width:210mm;background:#fff;color:#000;}'
    + '*{color:#000;-webkit-text-fill-color:#000;box-sizing:border-box;}'
    + 'th,td,.hr-lbl,.hr-f06-sec td,.hr-f06-sec th{color:#000!important;-webkit-text-fill-color:#000!important;text-transform:none!important;background:#fff!important;}'
    + 'html,body,html *,body *{visibility:visible!important;}'
    + 'html,body{font-family:Calibri,Arial,Helvetica,sans-serif;font-size:10pt;line-height:1.15;}'
    + 'table{border-collapse:collapse;border-spacing:0;table-layout:fixed;empty-cells:show;}'
    + '.hr-f06-emp col:nth-child(1){width:23.16%;}.hr-f06-emp col:nth-child(2){width:30.52%;}'
    + '.hr-f06-emp col:nth-child(3),.hr-f06-emp col:nth-child(4){width:23.16%;}'
    + '.hr-f06-absence col.c-start,.hr-f06-absence col.c-days{width:34.55%;}.hr-f06-absence col.c-end{width:30.91%;}'
    + '.hr-f06-approvals col.c-lm-lab{width:17.27%;}.hr-f06-approvals col.c-lm-sig{width:32.73%;}'
    + '.hr-f06-approvals col.c-dir-lab{width:16.36%;}.hr-f06-approvals col.c-dir-sig{width:33.64%;}'
    + '.hr-f06-entitle col.c-type{width:16.45%;}.hr-f06-entitle col.c-ann{width:19.93%;}.hr-f06-entitle col.c-avail{width:21.83%;}'
    + '.hr-f06-entitle col.c-req{width:19.10%;}.hr-f06-entitle col.c-rem{width:22.69%;}'
    + '.hr-f06-grid th,.hr-f06-grid td,.hr-f06-entitle th,.hr-f06-entitle td,.hr-f06-hr td{padding:0 5.4pt;height:18pt;min-height:18pt;vertical-align:middle;font-size:10pt;}'
    + '.hr-f06-sec td,.hr-f06-sec th{font-size:12pt;font-weight:700;height:22.3pt;min-height:22.3pt;}'
    + '.hr-f06-absence .hr-f06-sec td{height:24.05pt;min-height:24.05pt;}'
    + '.hr-f06-approvals .hr-f06-sec td{height:22.7pt;min-height:22.7pt;}'
    + '.hr-f06-entitle .hr-f06-sec td{height:21.85pt;min-height:21.85pt;}'
    + '.hr-f06-hr .hr-f06-sec td{height:24.9pt;min-height:24.9pt;}'
    + '.hr-sig-row td{height:28.95pt;min-height:28.95pt;}.hr-approve-row td{height:32.1pt;min-height:32.1pt;}'
    + '.hr-f06-hr tr.hr-f06-hr-foot td{height:24.45pt;min-height:24.45pt;}'
    + '.hr-f06-head{position:absolute;}.hr-f06-doc-foot{position:absolute;}'
    + '.hr-center{text-align:center;}.hr-lbl{font-weight:400;}'
    + '.hr-batch-scan-page,.hr-batch-scan-page .hr-scan-stage{width:210mm;height:297mm;overflow:hidden;}'
    + '.hr-batch-scan-img{display:block;width:210mm!important;height:297mm!important;object-fit:contain!important;}'
    + '.hr-print-page,.hr-batch-page{position:relative!important;width:210mm;height:297mm;overflow:hidden;page-break-after:always;break-after:page;box-sizing:border-box;}'
    + '.hr-print-page:last-child,.hr-batch-page:last-child{page-break-after:auto;break-after:auto;}'
    + '.hr-note{width:210mm!important;height:297mm!important;min-height:297mm!important;max-width:210mm!important;padding:0!important;margin:0!important;border:none!important;box-shadow:none!important;box-sizing:border-box!important;overflow:hidden!important;position:relative!important;background:#fff!important;}'
    + '.hr-f06-sheet{position:absolute!important;left:0!important;top:0!important;width:210mm!important;height:297mm!important;min-height:297mm!important;padding:33.27mm 16.26mm 25.4mm 17.52mm!important;box-sizing:border-box!important;transform:scale(0.94)!important;transform-origin:center center!important;}'
    + '.hr-f06-head{position:absolute!important;top:7mm!important;left:17.52mm!important;margin:0!important;transform:translate(2mm,4.5mm) scale(0.94)!important;transform-origin:top left!important;}'
    + '.hr-f06-logo{width:51.22mm!important;height:25.30mm!important;}'
    + '.hr-f06-title{margin:0!important;padding:0!important;height:14pt!important;line-height:14pt!important;font-size:14pt!important;font-weight:400!important;color:#0d0d0d!important;text-align:center!important;width:100%!important;display:block!important;position:relative!important;left:auto!important;top:auto!important;}'
    + '.hr-f06-grid,.hr-f06-entitle,.hr-f06-hr{width:174.63mm!important;max-width:174.63mm!important;box-sizing:border-box!important;margin:0!important;border:none!important;}'
    + '.hr-f06-emp{margin:7.6mm 0 0!important;transform:translate(1mm,-1.5mm)!important;}'
    + '.hr-f06-absence,.hr-f06-approvals{margin:0 auto!important;}'
    + '.hr-f06-absence{transform:translate(0,2.5mm)!important;}'
    + '.hr-f06-approvals{transform:translate(0,5.5mm)!important;}'
    + '.hr-f06-entitle{width:174.54mm!important;max-width:174.54mm!important;margin:1.87mm auto 0!important;transform:translate(0,7.5mm)!important;}'
    + '.hr-f06-hr{transform:translate(0,13.5mm)!important;}'
    + '.hr-f06-grid th,.hr-f06-grid td,.hr-f06-entitle th,.hr-f06-entitle td,.hr-f06-hr td{border:0.5pt solid #808080!important;background:#fff!important;}'
    + '.hr-f06-grid tr:not(.hr-f06-sec) td:first-child,.hr-f06-entitle tr:not(.hr-f06-sec) th:first-child,.hr-f06-entitle tr:not(.hr-f06-sec) td:first-child,.hr-f06-hr tr:not(.hr-f06-sec) td:first-child{border-left-style:solid!important;}'
    + '.hr-f06-grid tr:not(.hr-f06-sec) td:last-child,.hr-f06-entitle tr:not(.hr-f06-sec) th:last-child,.hr-f06-entitle tr:not(.hr-f06-sec) td:last-child,.hr-f06-hr tr:not(.hr-f06-sec) td:last-child{border-right-style:solid!important;}'
    + '.hr-f06-sec+tr td,.hr-f06-sec+tr th{border-top-style:solid!important;}'
    + '.hr-f06-grid tr:last-child td,.hr-f06-entitle tbody tr:last-child td,.hr-f06-hr tr:last-child td{border-bottom-style:solid!important;}'
    + '.hr-f06-sec td,.hr-f06-sec th{border:none!important;border-bottom:0.5pt solid #808080!important;}'
    + '.hr-f06-approvals .hr-f06-sec td{border-bottom-style:solid!important;}'
    + '.hr-f06-hr tr.hr-f06-hr-foot td{border-top-style:solid!important;border-right-style:solid!important;border-bottom-style:solid!important;border-left-style:solid!important;}'
    + '.hr-f06-hr td.hr-f06-comment{height:68.1pt!important;min-height:68.1pt!important;vertical-align:top!important;}'
    + '.hr-f06-doc-foot{right:16.26mm!important;bottom:6mm!important;transform:translate(0,-13mm)!important;}'
    + '.hr-cell-input,.hr-date-view{color:#000!important;-webkit-text-fill-color:#000!important;display:inline-block;width:100%;font:inherit;background:#fff!important;}'
    + 'input::placeholder{color:transparent!important;opacity:0!important;}'
    + '.hr-days-out{display:block;white-space:pre-wrap;overflow:hidden!important;resize:none!important;height:auto;text-align:center;appearance:none!important;-webkit-appearance:none!important;}'
    + '.hr-days-out::-webkit-resizer,.hr-days-out::-webkit-scrollbar,.hr-days-out::-webkit-inner-spin-button,.hr-days-out::-webkit-outer-spin-button{display:none!important;}'
    + '.hr-date-native,select,input,textarea,button{display:none!important;}'
    + '.hr-scan-stage{position:relative;width:100%;}'
    + '.hr-scan-dir-box{position:absolute;box-sizing:border-box;overflow:visible;pointer-events:none;}'
    + '.hr-scan-dir-box .hr-scan-dir-sig{position:absolute!important;left:0!important;top:50%!important;transform:translateY(-50%)!important;width:100%!important;height:56pt!important;max-width:100%!important;max-height:56pt!important;object-fit:contain!important;object-position:center!important;}'
    + '.hr-scan-dir-sig{position:absolute;max-width:100%;max-height:56pt;object-fit:contain;}'
    + '.hr-scan-handle,.hr-scan-target{display:none!important;}'
    + '.hr-f06-emp,.hr-f06-approvals,.hr-f06-hr{overflow:visible!important;clip-path:inset(-18pt -8pt)!important;}'
    + '.hr-sig-pad,.hr-sig-pad-line,.hr-sig-pad-director,.hr-f06-hr-foot .hr-sig-pad-inline{overflow:visible!important;position:relative!important;z-index:3!important;}'
    + '.hr-sig-pad-line,.hr-sig-pad-director{width:100%!important;height:32.1pt!important;min-height:32.1pt!important;max-height:32.1pt!important;}'
    + '.hr-sig-row .hr-sig-pad{width:100%!important;height:28.95pt!important;min-height:28.95pt!important;max-height:28.95pt!important;}'
    + '.hr-f06-hr-foot .hr-sig-pad-inline{width:52%!important;height:24.45pt!important;min-height:24.45pt!important;}'
    + '.hr-sig-pad img,.hr-sig-pad-line img,.hr-sig-pad-director img{position:absolute!important;left:0!important;top:50%!important;transform:translateY(-50%)!important;width:100%!important;height:56pt!important;max-width:100%!important;max-height:56pt!important;margin:0!important;object-fit:contain!important;object-position:center!important;display:block!important;overflow:visible!important;}'
    + '.hr-sig-row .hr-sig-pad img{left:50%!important;transform:translate(-50%,-50%)!important;width:100%!important;max-width:100%!important;height:40pt!important;max-height:40pt!important;object-position:center!important;}'
    + '.hr-f06-hr-foot .hr-sig-pad img{left:0!important;transform:translateY(-50%)!important;object-position:left center!important;}'
    + '.sig-cell .hr-sig-ghost,.sig-line .hr-sig-ghost,.hr-approve-row .hr-sig-ghost{display:none!important;height:0!important;min-height:0!important;overflow:hidden!important;padding:0!important;margin:0!important;}'
    + '.hr-sig-row td.sig-cell,.hr-approve-row td.sig-cell,.hr-approve-row td.sig-cell-director,.hr-f06-hr-foot td.sig-line{overflow:visible!important;clip-path:none!important;}';
}

function hrLayoutInit_() {
  try { localStorage.removeItem('egs-hr-f06-layout-v1'); } catch (err) { /* ignore */ }
}

function hrHidePrintFrame_() {
  var frame = document.getElementById('hrPrintFrame');
  if (!frame) return;
  frame.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;border:0;';
  try { frame.removeAttribute('srcdoc'); } catch (err) { /* ignore */ }
}

function hrBuildPrintHtml_(bodyHtml, title) {
  var base = location.origin + location.pathname.replace(/[^/]+$/, '');
  return '<!DOCTYPE html><html class="hr-print-frame"><head><meta charset="UTF-8"><title>'
    + hrEsc_(title || 'Leave Request') + '</title>'
    + '<base href="' + String(base).replace(/"/g, '') + '">'
    + '<style>' + hrPrintFrameCss_() + '</style></head>'
    + '<body class="hr-print-frame">' + (bodyHtml || '') + '</body></html>';
}

function hrPdfLib_() {
  return (window.jspdf && window.jspdf.jsPDF) || window.jsPDF || null;
}

function hrEnsurePdfLibs_(cb) {
  if (window.html2canvas && hrPdfLib_()) {
    cb(true);
    return;
  }
  var left = 2;
  var tick = function () {
    left--;
    if (left > 0) return;
    cb(!!(window.html2canvas && hrPdfLib_()));
  };
  function add(src) {
    var s = document.createElement('script');
    s.src = src;
    s.onload = tick;
    s.onerror = tick;
    document.head.appendChild(s);
  }
  add('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js');
  add('https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js');
}

function hrPinPrintPage_(pages, current) {
  var n;
  for (n = 0; n < pages.length; n++) {
    var el = pages[n];
    var on = el === current;
    el.style.display = on ? 'block' : 'none';
    el.style.position = on ? 'absolute' : 'relative';
    el.style.left = on ? '0' : '';
    el.style.top = on ? '0' : '';
    el.style.margin = '0';
  }
  var doc = current && current.ownerDocument;
  if (doc) {
    if (doc.documentElement) doc.documentElement.scrollTop = 0;
    if (doc.body) doc.body.scrollTop = 0;
    if (doc.defaultView && doc.defaultView.scrollTo) doc.defaultView.scrollTo(0, 0);
  }
}

function hrLockPrintTitleClone_(cloned) {
  var titles = cloned.querySelectorAll('.hr-f06-title');
  var t;
  for (t = 0; t < titles.length; t++) {
    titles[t].style.setProperty('text-align', 'center', 'important');
    titles[t].style.setProperty('margin', '0', 'important');
    titles[t].style.setProperty('width', '100%', 'important');
    titles[t].style.setProperty('display', 'block', 'important');
    titles[t].style.setProperty('position', 'relative', 'important');
    titles[t].style.setProperty('left', 'auto', 'important');
    titles[t].style.setProperty('top', 'auto', 'important');
  }
  var heads = cloned.querySelectorAll('.hr-f06-head');
  var h;
  for (h = 0; h < heads.length; h++) {
    heads[h].style.setProperty('position', 'absolute', 'important');
    heads[h].style.setProperty('top', '7mm', 'important');
    heads[h].style.setProperty('left', '17.52mm', 'important');
  }
}

function hrSavePrintPdf_(doc, title, cb) {
  var JsPDF = hrPdfLib_();
  if (!window.html2canvas || !JsPDF) {
    cb(false);
    return;
  }
  var pages = Array.prototype.slice.call(doc.querySelectorAll('.hr-batch-page, .hr-print-page, .hr-batch-scan-page'));
  if (!pages.length) pages = [doc.body];
  var pdf = new JsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  var i = 0;
  var pxW = Math.round(210 * 96 / 25.4);
  var pxH = Math.round(297 * 96 / 25.4);
  function next() {
    if (i >= pages.length) {
      var name = String(title || 'Leave-Request').replace(/[^\w\- ]+/g, '').trim() || 'Leave-Request';
      pdf.save(name + '.pdf');
      cb(true);
      return;
    }
    var page = pages[i++];
    hrPinPrintPage_(pages, page);
    window.html2canvas(page, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      scrollX: 0,
      scrollY: 0,
      x: 0,
      y: 0,
      windowWidth: pxW,
      windowHeight: pxH,
      onclone: hrLockPrintTitleClone_
    }).then(function (canvas) {
      var img = canvas.toDataURL('image/jpeg', 0.93);
      if (i > 1) pdf.addPage('a4', 'portrait');
      pdf.addImage(img, 'JPEG', 0, 0, 210, 297);
      next();
    }).catch(function () {
      cb(false);
    });
  }
  next();
}

function hrOpenPrintFrame_(bodyHtml, title) {
  hrPickPrintMode_().then(function (mode) {
    if (!mode) return;
    hrRunPrintFrame_(bodyHtml, title, mode);
  });
}

function hrPrintViaPage_(source) {
  hrClearBatchPrint_();
  var frame = document.getElementById('hrPrintFrame');
  if (!frame) {
    frame = document.createElement('iframe');
    frame.id = 'hrPrintFrame';
    frame.setAttribute('title', 'Print preview');
    document.body.appendChild(frame);
  }
  frame.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;border:0;background:#fff;z-index:2147483646;';
  var printed = false;
  var start = function () {
    if (printed) return;
    var live = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
    var win = frame.contentWindow;
    if (!live || !live.body || !win) return;
    if (live.body.innerHTML.indexOf('hr-print-') === -1) return;
    if (!live.body.querySelector('.hr-batch-page, .hr-print-page, .hr-note, img')) {
      if (source && source.nodeType === 1) {
        while (source.firstChild) live.body.appendChild(source.firstChild);
      } else if (source) {
        live.body.innerHTML += String(source);
      }
    }
    var pages = live.body.querySelectorAll('.hr-batch-page, .hr-print-page');
    if (!pages.length && !live.body.querySelector('.hr-note, img')) {
      printed = true;
      hrMsg_('Could not prepare the paper.', false);
      hrHidePrintFrame_();
      return;
    }
    printed = true;
    var n = pages.length;
    hrMsg_('Opening print… ' + (n || '') + (n === 1 ? ' paper' : ' papers'), true);
    hrWaitImages_(live.body, function () {
      setTimeout(function () {
        try {
          win.focus();
          win.print();
        } catch (err) {
          hrMsg_('Could not open print.', false);
          hrHidePrintFrame_();
          return;
        }
        hrMsg_('Print window opened.', true);
        if (win.addEventListener) {
          win.addEventListener('afterprint', function () {
            setTimeout(hrHidePrintFrame_, 800);
          });
        }
        setTimeout(hrHidePrintFrame_, 180000);
      }, 300);
    });
  };
  frame.onload = start;
  frame.srcdoc = hrBuildPrintHtml_('<!--hr-print-' + Date.now() + '-->', 'Leave Requests');
  setTimeout(start, 400);
  return true;
}

function hrRunPrintFrame_(bodyHtml, title, mode) {
  mode = String(mode || '').trim().toLowerCase();
  if (mode !== 'pdf') mode = 'print';
  if (mode === 'print') {
    hrPrintViaPage_(bodyHtml);
    return;
  }
  hrMsg_('Saving PDF…', true);
  var html = hrBuildPrintHtml_(bodyHtml, title);
  var frame = document.getElementById('hrPrintFrame');
  if (!frame) {
    frame = document.createElement('iframe');
    frame.id = 'hrPrintFrame';
    frame.setAttribute('title', 'Print preview');
    document.body.appendChild(frame);
  }
  frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;background:#fff;';
  var win = frame.contentWindow;
  var doc = frame.contentDocument || (win && win.document);
  if (!doc || !win) {
    if (mode === 'print') window.print();
    else hrMsg_('Could not save PDF. Try Print instead.', false);
    return;
  }
  var done = false;
  var finish = function (savedPdf) {
    if (done) return;
    done = true;
    hrHidePrintFrame_();
    if (mode === 'pdf' && savedPdf) hrMsg_('PDF saved.', true);
    else if (mode === 'pdf') hrMsg_('Could not save PDF. Try Print instead.', false);
  };
  var started = false;
  var start = function () {
    if (started) return;
    var live = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
    if (!live || !live.body || !live.body.childNodes.length) return;
    started = true;
    hrWaitImages_(live.body, function () {
    if (mode === 'print') {
      try {
        win.focus();
        win.print();
        if (win.addEventListener) {
          win.addEventListener('afterprint', function () {
            setTimeout(function () { finish(false); }, 400);
          });
        }
      } catch (err) {
        window.print();
        setTimeout(function () { finish(false); }, 400);
      }
      setTimeout(function () { finish(false); }, 120000);
      hrMsg_('Print window opened.', true);
      return;
    }
    hrEnsurePdfLibs_(function (ready) {
      if (!ready) {
        hrMsg_('Could not save PDF here. Opening print instead.', false);
        try {
          win.focus();
          win.print();
        } catch (err) {
          window.print();
        }
        if (win.addEventListener) {
          win.addEventListener('afterprint', function () {
            setTimeout(function () { finish(false); }, 400);
          });
        }
        setTimeout(function () { finish(false); }, 120000);
        return;
      }
      hrSavePrintPdf_(doc, title, finish);
    });
    });
  };
  frame.onload = start;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(start, 400);
}

function hrPrint_() {
  var id = hrVal_('hr-id');
  if (id) {
    hrPrintRowsByIds_([id]);
    return;
  }
  var src = document.getElementById('hrPrintRoot');
  if (!src) {
    hrPickPrintMode_().then(function (mode) {
      if (!mode) return;
      if (mode === 'pdf') hrMsg_('Open this paper first, then Save as PDF.', false);
      else window.print();
    });
    return;
  }
  hrPickPrintMode_().then(function (mode) {
    if (!mode) return;
    var page = document.createElement('div');
    page.className = 'hr-batch-page';
    page.appendChild(hrBakePrintClone_(src));
    hrWaitImages_(page, function () {
      hrRunPrintFrame_(page.outerHTML, 'Leave Request', mode);
    });
  });
}

function hrEnterApp_() {
  var loginPage = document.getElementById('loginPage');
  var main = document.getElementById('mainContainer');
  if (loginPage) loginPage.classList.remove('show');
  if (main) main.classList.add('show');
  if (typeof empireAuthMarkLoginVisible === 'function') empireAuthMarkLoginVisible(false);
  var who = document.getElementById('whoLabel');
  if (who) who.textContent = 'Logged in as: ' + (empireGetUser() || '');
  hrFitPhone_();
  if (typeof empireAuthRefreshPerms === 'function') {
    empireAuthRefreshPerms(function () {
      _hrCanWrite = hrCanWrite_();
      hrShowStaffTools_();
      hrApplyNavAccess_();
      var openId = hrVal_('hr-id');
      var openRow = openId && (_hrRows || []).find(function (r) { return String(r.id) === String(openId); });
      if (hrDirectorCanSign_(openRow || undefined)) {
        hrApplyAccountDirectorSig_(openRow);
        hrRenderSig_('director');
      }
      if (!hrDualEmpLine_() && hrLineCanSign_(openRow || undefined)) {
        hrApplyAccountLineSig_(openRow);
        hrRenderSig_('line');
      }
      hrApplyAccountSlotSig_(openRow || undefined);
      hrRenderAllSigs_();
      hrLoadSavedSigs_();
    });
  }
  _hrCanWrite = hrCanWrite_();
  if (!hrVal_('hr-id') && hrCanSeeTab_('form') && hrCanWrite_()) {
    hrClearForm_();
  }
  hrApplyPaperLock_();
  hrApplyNavAccess_();
  hrOpenLeaveNav_();
  hrSwitchTab_(null, hrHomeTab_());
  hrShowStaffTools_();
  hrRenderScan_();
  hrLoad_(true);
}

function hrHandleLogin_(e) {
  empireAuthLogin(e, HR_DEPT, {
    onSuccess: function () { hrEnterApp_(); }
  });
}

function hrLogout_() {
  empireAuthLogout({ redirect: 'index.html', reload: false });
}

function hrInit_() {
  hrBindScanDrag_();
  hrBindEmpSuggest_();
  hrLayoutInit_();
  hrRenderEntitlements_(hrEmptyEntitlements_());
  window.addEventListener('afterprint', function () {
    document.body.classList.remove('hr-print-scan');
    hrClearBatchPrint_();
  });
  if (!empireAuthPageBoot({
    dept: HR_DEPT,
    sendToHomeLogin: false,
    onEnter: hrEnterApp_
  })) return;
}

document.addEventListener('DOMContentLoaded', hrInit_);
