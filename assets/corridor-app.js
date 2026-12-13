/* Corridor Penalties — supervisor reports (phone) → CCTV attaches the clip → invoice closes the case (desk). */
var CR_PROJECTS = [
  { key: 'ra', short: 'RA', name: 'Royal Apartment' },
  { key: 'ww', short: 'WW', name: 'West Wing' },
  { key: 'wd', short: 'WD', name: 'West Diamond' },
  { key: 'es', short: 'ES', name: 'Empire Square' }
];
/* Where a supervisor reports: the cleaning projects set on the account. West Wing = 1–11, (New) West Wing = 12–15. */
var CR_AREAS = [
  { key: 'ra', project: 'ra', short: 'RA', name: 'Royal Apartment' },
  { key: 'ww', project: 'ww', short: 'WW', name: 'West Wing' },
  { key: 'ww2', project: 'ww', short: 'WW', name: '(New) West Wing' },
  { key: 'wd', project: 'wd', short: 'WD', name: 'West Diamond' },
  { key: 'es', project: 'es', short: 'ES', name: 'Empire Square' }
];
var CR_PROBLEMS = [{ key: 'trash', icon: '🗑️' }, { key: 'items', icon: '📦' }, { key: 'dirty', icon: '🧽' }];
var CR_STATUS = {
  new: 'New', seen: 'Seen by CCTV', confirmed: 'Waiting for invoice', no_proof: 'No proof', closed: 'Closed'
};
var CR_MAX_PHOTOS = 4;
var CR_MAX_BYTES = 50 * 1024 * 1024;
var CR_POLL_MS = 60000;
var CR_URL_MS = 60 * 60000;          /* links last 2 hours; reuse them for 1 so photos are not downloaded again */
var CR_VIDEO_EXT = ['mp4', 'mov', 'm4v', 'webm', 'avi', 'mkv'];
var CR_INVOICE_EXT = ['pdf', 'jpg', 'jpeg', 'png', 'webp'];

var _crMode = '';
var _crCodes = [];
var _crAreas = null;                 /* CR_AREAS this account may report in; null until the server answers */
var _crPlacesPromise = null;
var _crCases = [];
var _crBin = [];
var _crMine = [];
var _crMeta = {};
var _crFilter = '';
var _crPoll = null;
var _crPhotoUrls = {};
var _crOpen = null;
var _crUploading = false;
var _crPh = null;

function crEsc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function crEl_(id) { return document.getElementById(id); }
function crMe_() { return String(empireGetUser() || '').trim().toLowerCase(); }
function crAdmin_() { return empireIsAdminRole(); }
function crLevel_(k) { return crAdmin_() ? 'write' : empireModuleLevel(k); }
function crCanDesk_() { return crLevel_('corridor_cctv') !== 'none' || crLevel_('corridor_invoice') !== 'none'; }
function crCanReport_() { return crLevel_('corridor_report') === 'write'; }
function crPretty_(u) {
  return String(u || '').split(/[_.\s]+/).filter(Boolean).map(function (p) { return p.charAt(0).toUpperCase() + p.slice(1); }).join(' ');
}
function crWhen_(v) {
  var d = new Date(v || '');
  if (isNaN(d.getTime())) return '';
  var z = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
}
function crPlace_(r) { return [String(r.project).toUpperCase(), r.building, r.floor].join('-'); }
function crProblem_(k) { return CR_STRINGS.en[k] || k; }
function crMoney_(n) { return Number(n || 0).toLocaleString('en-US') + ' IQD'; }
function crMsg_(id, text, bad) {
  var el = crEl_(id);
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('dt-msg-error', !!bad);
}
function crUuid_() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, function () { return Math.floor(Math.random() * 16).toString(16); });
}
function crApi_(action, extra) {
  var body = { action: action, token: empireGetToken() };
  Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
  return fetchJSONRetry(body, 2, 45000).then(function (d) {
    if (!d || d.ok === false) {
      var e = new Error((d && (d.message || d.error)) || 'Request failed');
      e.server = true;
      throw e;
    }
    return d;
  });
}

/** Keep the first link of each photo for an hour, so refreshing the list does not download every photo again. */
function crKeepUrls_(rows) {
  var now = Date.now();
  rows.forEach(function (r) {
    var old = _crPhotoUrls[r.id];
    if (old && now - old.at < CR_URL_MS && old.urls.length >= r.photos.length) r.photos = old.urls;
    else _crPhotoUrls[r.id] = { at: now, urls: r.photos };
  });
  return rows;
}

// ---------------------------------------------------------------------------
// Buildings, floors, apartments
// ---------------------------------------------------------------------------

function crPlaces_() {
  if (_crPlacesPromise) return _crPlacesPromise;
  _crPlacesPromise = crApi_('getCorridorPlaces').then(function (d) { 
    _crCodes = d.codes || [];
    _crAreas = CR_AREAS.filter(function (a) { return (d.reportAreas || []).indexOf(a.key) !== -1; });
  });
  _crPlacesPromise.catch(function () { _crPlacesPromise = null; });
  return _crPlacesPromise;
}

/** Choices for part n of the code (1 building, 2 floor, 3 apartment) below the given start, e.g. "RA-A1-". */
function crNext_(prefix, n) {
  var seen = {};
  var out = [];
  _crCodes.forEach(function (c) {
    if (c.indexOf(prefix) !== 0) return;
    var v = c.split('-')[n];
    if (!seen[v]) { seen[v] = 1; out.push(v); }
  });
  return out.sort(function (a, b) {
    if (n === 2 && (a === 'G') !== (b === 'G')) return a === 'G' ? -1 : 1;
    return a.localeCompare(b, 'en', { numeric: true });
  });
}

function crOptions_(list, value, first) {
  return '<option value="">' + crEsc_(first) + '</option>' + list.map(function (v) {
    return '<option value="' + crEsc_(v) + '"' + (v === value ? ' selected' : '') + '>' + crEsc_(v) + '</option>';
  }).join('');
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

/** Get a one-time link, then send the file straight to private storage. Resolves with the stored path. */
function crUpload_(kind, file, ext, caseId, onProgress) {
  return crApi_('getCorridorUpload', { kind: kind, ext: ext, size: file.size, id: caseId || '' }).then(function (d) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open('PUT', d.signedUrl);
      x.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
      if (onProgress) x.upload.onprogress = function (e) { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      x.onload = function () {
        if (x.status >= 200 && x.status < 300) { resolve(d.path); return; }
        reject(new Error(x.status === 413 ? 'The file is too big.' : 'Upload failed (' + x.status + '). Try again.'));
      };
      x.onerror = function () { reject(new Error('Upload stopped. Check the internet and try again.')); };
      x.send(file);
    });
  });
}

function crExt_(file) {
  var m = String(file.name || '').match(/\.([a-z0-9]+)$/i);
  return m ? m[1].toLowerCase() : '';
}

// ---------------------------------------------------------------------------
// Login and mode
// ---------------------------------------------------------------------------

function crHandleLogin_(e) { empireAuthLogin(e, 'auto', { onSuccess: crEnter_ }).catch(function () {}); }

function crLogout_() {
  if (_crPoll) clearInterval(_crPoll);
  empireAuthLogout({ reload: true });
}

function crEnter_() {
  if (!crCanDesk_() && !crCanReport_()) {
    crEl_('loginPage').classList.add('show');
    empireAuthMarkLoginVisible(true);
    empireShowLoginMessage(crEl_('loginMessage'), 'This account has no Corridor Penalties access. Ask an admin to enable it.', true);
    return;
  }
  crEl_('loginPage').classList.remove('show');
  empireAuthMarkLoginVisible(false);
  crSwitchMode_(crCanDesk_() ? 'desk' : 'phone');
}

function crSwitchMode_(mode) {
  _crMode = mode;
  crEl_('crDeskApp').classList.toggle('show', mode === 'desk');
  crEl_('crPhoneApp').classList.toggle('show', mode === 'phone');
  crEl_('crToPhoneBtn').style.display = crCanReport_() ? '' : 'none';
  crEl_('crDeskWho').textContent = 'Signed in as ' + crPretty_(crMe_());
  if (_crPoll) clearInterval(_crPoll);
  _crPoll = setInterval(function () { if (!document.hidden) crReload_(); }, CR_POLL_MS);
  if (mode === 'desk') {
    document.documentElement.lang = 'en';
    crEl_('crProject').innerHTML = '<option value="">All projects</option>' + CR_PROJECTS.map(function (p) {
      return '<option value="' + p.key + '">' + p.short + ' — ' + crEsc_(p.name) + '</option>';
    }).join('');
    crEl_('crDashProject').innerHTML = crEl_('crProject').innerHTML;
    crSetView_(_crView);
    crLoadDesk_(true);
    crPushSync_();
    // Tapping an alert opens corridor.html?job=<case id>: show that case once.
    var job = new URLSearchParams(location.search).get('job');
    if (job) {
      history.replaceState(null, '', location.pathname);
      crOpenCase_(job);
    }
  } else {
    crPhoneInit_();
  }
}

function crReload_() {
  if (_crMode === 'desk') crLoadDesk_(false);
  else if (_crMode === 'phone') crLoadMine_(false);
}

// ---------------------------------------------------------------------------
// Phone: cleaning supervisor
// ---------------------------------------------------------------------------

function crPhoneBlank_() {
  _crPh = { id: crUuid_(), area: '', building: '', floor: '', apartment: '', problem: '', photos: [], reading: false, busy: false };
  crPhoneArea_();
}

function crArea_() { return (_crAreas || []).filter(function (a) { return a.key === _crPh.area; })[0] || null; }

/** One project on the account: it is set and cannot be changed. Several: start on the last one used. */
function crPhoneArea_() {
  if (!_crAreas || crArea_()) return;
  var last = '';
  try { last = localStorage.getItem('cr_project_' + crMe_()) || ''; } catch (e) {}
  _crPh.area = _crAreas.length === 1 ? _crAreas[0].key : last;
  if (!crArea_()) _crPh.area = '';
}

function crPhoneInit_() {
  if (!_crPh) crPhoneBlank_();
  crPhoneText_();
  crPlaces_().then(function () {
    crPhoneArea_();
    crPhoneText_();
    if (!_crAreas.length) crPhResult_(crT_('noProject'), 'bad');
  }).catch(function (err) { crPhResult_(err.message, 'bad'); });
  crLoadMine_(true);
}

function crToggleLang_() { crSetLang_(_crLang === 'ckb' ? 'en' : 'ckb'); crPhoneText_(); crRenderMine_(); }

function crPhoneBack_() {
  if (crCanDesk_()) crSwitchMode_('desk');
  else location.href = empireIsCleaningSupervisor() ? 'cleaning-mobile.html' : 'index.html';
}

function crPhoneText_() {
  document.documentElement.lang = _crLang;
  crEl_('crPhoneApp').classList.toggle('cr-rtl', _crLang === 'ckb');
  Array.prototype.forEach.call(document.querySelectorAll('[data-cr]'), function (el) { el.textContent = crT_(el.getAttribute('data-cr')); });
  crEl_('crPhoneBack').textContent = crT_(crCanDesk_() ? 'desk' : (empireIsCleaningSupervisor() ? 'back' : 'hub'));
  crEl_('crPhProjects').innerHTML = (_crAreas || []).map(function (p) {
    var inner = '<strong>' + p.short + '</strong><span>' + crEsc_(p.name) + '</span>';
    if (_crAreas.length === 1) return '<div class="cp-opt cr-fixed" data-v="' + p.key + '">' + inner + '</div>';
    return '<button type="button" class="cp-opt" data-v="' + p.key + '" onclick="crPhPick_(\'area\',\'' + p.key + '\')">' + inner + '</button>';
  }).join('');
  crEl_('crPhProblems').innerHTML = CR_PROBLEMS.map(function (p) {
    return '<button type="button" class="cp-opt" data-v="' + p.key + '" onclick="crPhPick_(\'problem\',\'' + p.key + '\')"><strong>' + p.icon + '</strong><span>' + crEsc_(crT_(p.key)) + '</span></button>';
  }).join('');
  crPhoneSync_();
}

function crPhPick_(k, v) {
  if (_crPh.busy) return;
  _crPh[k] = v;
  if (k === 'area') {
    _crPh.building = _crPh.floor = _crPh.apartment = '';
    try { localStorage.setItem('cr_project_' + crMe_(), v); } catch (e) {}
  }
  if (k === 'building') _crPh.floor = _crPh.apartment = '';
  if (k === 'floor') _crPh.apartment = '';
  crPhoneSync_();
}

function crPhoneSync_() {
  var s = _crPh;
  [['crPhProjects', s.area], ['crPhProblems', s.problem]].forEach(function (x) {
    Array.prototype.forEach.call(crEl_(x[0]).children, function (b) {
      var on = b.getAttribute('data-v') === x[1];
      b.classList.toggle('on', on);
      if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  });
  var area = crArea_();
  var p1 = area ? area.short + '-' : '';
  var buildings = p1 ? crNext_(p1, 1).filter(function (b) {
    return area.project !== 'ww' || (Number(b) >= 12) === (area.key === 'ww2');
  }) : [];
  var p2 = p1 && s.building ? p1 + s.building + '-' : '';
  var p3 = p2 && s.floor ? p2 + s.floor + '-' : '';
  crEl_('crPhBuilding').innerHTML = crOptions_(buildings, s.building, crT_('pick'));
  crEl_('crPhFloor').innerHTML = crOptions_(p2 ? crNext_(p2, 2) : [], s.floor, crT_('pick'));
  crEl_('crPhApt').innerHTML = crOptions_(p3 ? crNext_(p3, 3) : [], s.apartment, crT_('notSure'));
  crEl_('crPhBuilding').disabled = !p1;
  crEl_('crPhFloor').disabled = !p2;
  crEl_('crPhApt').disabled = !p3;
  crEl_('crPhPhotos').innerHTML = s.photos.map(function (p, i) {
    return '<div class="cr-ph-photo"><img src="' + p.preview + '" alt="" onclick="crBig_(this.src)"><button type="button" aria-label="' + crEsc_(crT_('remove')) + '" onclick="crDropPhoto_(' + i + ')">×</button></div>';
  }).join('');
  var pb = crEl_('crPhPhotoBtn');
  pb.textContent = crT_(s.photos.length ? 'morePhoto' : 'takePhoto');
  pb.style.display = s.photos.length >= CR_MAX_PHOTOS ? 'none' : '';
  var send = crEl_('crPhSend');
  send.textContent = crT_(s.busy ? 'sending' : 'send');
  send.disabled = !(area && s.building && s.floor && s.problem && s.photos.length) || s.reading || s.busy;
}

function crPickPhoto_() {
  crEl_(/Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') ? 'crPhotoCamera' : 'crPhotoGallery').click();
}

function crDropPhoto_(i) {
  if (_crPh.busy) return;
  URL.revokeObjectURL(_crPh.photos[i].preview);
  _crPh.photos.splice(i, 1);
  crPhoneSync_();
}

function crPhotoFile_(ev) {
  var file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file || _crPh.busy) return;
  var s = _crPh;
  s.reading = true;
  crMsg_('crPhPhotoMsg', '');
  crPhoneSync_();
  crShrink_(file).then(function (blob) {
    s.photos.push({ blob: blob, preview: URL.createObjectURL(blob), path: '' });
  }).catch(function () { crMsg_('crPhPhotoMsg', crT_('photoFail'), true); }).then(function () {
    s.reading = false;
    crPhoneSync_();
  });
}

function crShrink_(file) {
  return new Promise(function (resolve, reject) {
    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('photo')); };
    img.onload = function () {
      var k = Math.min(1, 1400 / Math.max(img.width, img.height));
      var c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function (b) { if (b) resolve(b); else reject(new Error('photo')); }, 'image/jpeg', 0.75);
    };
    img.src = url;
  });
}

function crPhResult_(text, kind) {
  var el = crEl_('crPhResult');
  el.className = 'cp-result cp-result-' + kind;
  el.textContent = text;
  el.style.display = text ? '' : 'none';
}

function crSend_() {
  var s = _crPh;
  var area = crArea_();
  if (s.busy || !area) return;
  s.busy = true;
  crPhResult_('', 'ok');
  crMsg_('crPhPhotoMsg', crT_('uploading'));
  crPhoneSync_();
  // Photos that already arrived keep their path, so a second try sends only what is missing.
  s.photos.reduce(function (prev, p) {
    return prev.then(function () {
      if (p.path) return null;
      return crUpload_('photo', p.blob, 'jpg').then(function (path) { p.path = path; });
    });
  }, Promise.resolve()).then(function () {
    return crApi_('addCorridorCase', {
      id: s.id, project: area.project, building: s.building, floor: s.floor,
      apartment: s.apartment ? [area.short, s.building, s.floor, s.apartment].join('-') : '',
      problem: s.problem, note: crEl_('crPhNote').value.trim(), photos: s.photos.map(function (p) { return p.path; })
    });
  }).then(function (d) {
    s.photos.forEach(function (p) { URL.revokeObjectURL(p.preview); });
    crPhoneBlank_();
    crEl_('crPhNote').value = '';
    crPhResult_('✓ #' + d.case.num + ' — ' + crT_('sent'), 'ok');
    crLoadMine_(false);
  }).catch(function (err) {
    s.busy = false;
    crPhResult_(err.server ? err.message : crT_('sendFail'), 'bad');
  }).then(function () {
    crMsg_('crPhPhotoMsg', '');
    crPhoneSync_();
    window.scrollTo(0, 0);
  });
}

function crLoadMine_(first) {
  if (first && !_crMine.length) crEl_('crPhList').innerHTML = empireLoadingHtml();
  return crApi_('getMyCorridorCases').then(function (d) {
    _crMine = crKeepUrls_(d.cases || []);
    crRenderMine_();
  }).catch(function (err) { if (first) crEl_('crPhList').innerHTML = empireErrorHtml(err.message); });
}

function crRenderMine_() {
  crEl_('crPhList').innerHTML = _crMine.length ? _crMine.map(function (r) {
    return '<div class="dt-card cp-card">' +
      (r.photos[0] ? '<img class="cp-card-img" src="' + crEsc_(r.photos[0]) + '" alt="" loading="lazy" onclick="crBig_(this.src)">' : '') +
      '<div class="cp-card-body"><div class="dt-card-top"><strong dir="ltr">' + crEsc_(r.reportedApartment || crPlace_(r)) + '</strong>' +
      '<span class="cr-st cr-st-' + crEsc_(r.status) + '">' + crEsc_(crT_('st_' + r.status)) + '</span></div>' +
      '<div class="dt-card-issues">' + crEsc_(crT_(r.problem)) + '</div>' +
      '<div class="dt-card-meta"><bdi dir="ltr">#' + r.num + ' · ' + crEsc_(crWhen_(r.createdAt)) + '</bdi></div></div></div>';
  }).join('') : empireEmptyHtml(crT_('none'), crT_('noneSub'));
}

// ---------------------------------------------------------------------------
// Desk: list
// ---------------------------------------------------------------------------

/** The first one is where the account starts: CCTV on unchecked reports, the invoice user on cases waiting for an invoice. */
function crFilters_() {
  var cctv = crLevel_('corridor_cctv') !== 'none';
  var f = [];
  if (cctv) f.push(['check', 'To check', ['new', 'seen']]);
  f.push(['confirmed', 'Waiting for invoice', ['confirmed']]);
  f.push(['closed', 'Closed', ['closed']]);
  if (cctv) f.push(['no_proof', 'No proof', ['no_proof']]);
  if (crAdmin_()) f.push(['bin', 'Recycle bin', []]);
  return f;
}

function crLoadDesk_(first) {
  if (first && !_crCases.length) crEl_('crList').innerHTML = empireLoadingHtml();
  var jobs = [crApi_('getCorridorCases')];
  if (_crFilter === 'bin') jobs.push(crApi_('getCorridorCases', { deleted: true }));
  return Promise.all(jobs).then(function (res) {
    _crMeta = res[0];
    _crCases = crKeepUrls_(res[0].cases || []);
    if (res[1]) _crBin = crKeepUrls_(res[1].cases || []);
    crRenderList_();
    crDashLoad_();
  }).catch(function (err) {
    if (first) crEl_('crList').innerHTML = empireErrorHtml(err.message);
    else crMsg_('crDeskMsg', 'Could not refresh: ' + err.message, true);
  });
}

function crSetFilter_(k) {
  _crFilter = k;
  crMsg_('crDeskMsg', '');
  crRenderList_();
  if (k === 'bin') crLoadDesk_(false);
}

function crBadge_(st) { return '<span class="cr-st cr-st-' + crEsc_(st) + '">' + crEsc_(CR_STATUS[st] || st) + '</span>'; }

function crRenderList_() {
  var filters = crFilters_();
  var cur = filters.filter(function (f) { return f[0] === _crFilter; })[0] || filters[0];
  _crFilter = cur[0];
  crEl_('crChips').innerHTML = filters.map(function (f) {
    var n = _crCases.filter(function (r) { return f[2].indexOf(r.status) !== -1; }).length;
    return '<button type="button" class="cr-chip' + (f === cur ? ' on' : '') + '" aria-pressed="' + (f === cur) + '" onclick="crSetFilter_(\'' + f[0] + '\')">' + f[1] + (f[0] === 'bin' ? '' : '<b>' + n + '</b>') + '</button>';
  }).join('');
  var bin = cur[0] === 'bin';
  var proj = crEl_('crProject').value;
  var q = crEl_('crSearch').value.trim().toLowerCase();
  var rows = (bin ? _crBin : _crCases).filter(function (r) {
    if (!bin && cur[2].indexOf(r.status) === -1) return false;
    if (proj && r.project !== proj) return false;
    return !q || ['#' + r.num, crPlace_(r), r.reportedApartment, r.apartmentCode, crPretty_(r.reportedBy), r.reportedBy, r.note].join(' ').toLowerCase().indexOf(q) !== -1;
  });
  if (!rows.length) {
    crEl_('crList').innerHTML = empireEmptyHtml('Nothing here', q || proj ? 'Change the project or the search.' : 'Cases at this step will show here.');
    return;
  }
  var money = _crMeta.seesInvoice && cur[0] === 'closed';
  crEl_('crList').innerHTML = '<div class="dt-table-wrap"><table><thead><tr><th>#</th><th>Photo</th><th>Place</th><th>Problem</th><th>Reported</th><th>Status</th>' +
    (money ? '<th>Penalty</th>' : '') + '<th></th></tr></thead><tbody>' + rows.map(function (r) {
      return '<tr>' +
        '<td><strong>' + r.num + '</strong></td>' +
        '<td>' + (r.photos[0] ? '<img class="cp-thumb" src="' + crEsc_(r.photos[0]) + '" alt="" loading="lazy">' : '') + '</td>' +
        '<td><strong>' + crEsc_(r.apartmentCode || crPlace_(r)) + '</strong>' +
        (!r.apartmentCode ? '<div class="dt-sub">' + (r.reportedApartment ? 'Reported: ' + crEsc_(r.reportedApartment) : 'Apartment not known') + '</div>' : '') + '</td>' +
        '<td>' + crEsc_(crProblem_(r.problem)) + '</td>' +
        '<td>' + crEsc_(crWhen_(r.createdAt)) + '<div class="dt-sub">' + crEsc_(crPretty_(r.reportedBy)) + '</div></td>' +
        '<td>' + crBadge_(r.status) + (bin ? '<div class="dt-sub">Deleted by ' + crEsc_(crPretty_(r.deletedBy)) + '</div>' : '') + '</td>' +
        (money ? '<td>' + crMoney_(r.amountIqd) + '</td>' : '') +
        '<td>' + (bin
          ? '<button type="button" onclick="crRestore_(\'' + crEsc_(r.id) + '\', this)">Restore</button>'
          : '<button type="button" class="dt-primary" onclick="crOpenCase_(\'' + crEsc_(r.id) + '\')">Open</button>') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

// ---------------------------------------------------------------------------
// Desk: one case
// ---------------------------------------------------------------------------

function crOpenCase_(id) {
  _crOpen = null;
  crEl_('crModalBody').innerHTML = empireLoadingHtml();
  crEl_('crModal').classList.add('show');
  Promise.all([crApi_('openCorridorCase', { id: id }), crPlaces_()]).then(function (res) {
    if (!crEl_('crModal').classList.contains('show')) return;
    _crOpen = res[0].case;
    crRenderCase_();
    crLoadDesk_(false);
  }).catch(function (err) { crEl_('crModalBody').innerHTML = empireErrorHtml(err.message); });
}

function crCloseModal_() {
  if (_crUploading) { crMsg_('crStepMsg', 'Wait until the file is saved.', true); return; }
  // Emptying the box also stops a clip that is playing.
  crEl_('crModal').classList.remove('show');
  crEl_('crModalBody').innerHTML = '';
  _crOpen = null;
  crDropClear_();
}

function crKv_(label, html) { return html ? '<div><span>' + label + '</span><span>' + html + '</span></div>' : ''; }

function crRenderCase_() {
  var r = _crOpen;
  var by = function (u, t) { return u ? crEsc_(crPretty_(u)) + ' · ' + crEsc_(crWhen_(t)) : ''; };
  var h = '<h2>Case #' + r.num + ' ' + crBadge_(r.status) + '</h2>' +
    '<div class="cr-photos" style="margin-top:14px">' + r.photos.map(function (u) { return '<img src="' + crEsc_(u) + '" alt="Reported photo" onclick="crBig_(this.src)">'; }).join('') + '</div>' +
    '<div class="cp-kv">' +
    crKv_('Place', crEsc_(crPlace_(r))) +
    crKv_('Supervisor thinks', crEsc_(r.reportedApartment)) +
    crKv_('Problem', crEsc_(crProblem_(r.problem))) +
    crKv_('Reported', by(r.reportedBy, r.createdAt)) +
    crKv_('Note', crEsc_(r.note)) +
    crKv_('Apartment on camera', r.apartmentCode ? '<strong>' + crEsc_(r.apartmentCode) + '</strong>' : '') +
    crKv_('CCTV', by(r.cctvBy, r.cctvAt)) +
    crKv_(r.status === 'no_proof' ? 'Why no proof' : 'CCTV note', crEsc_(r.cctvNote)) +
    (r.amountIqd ? crKv_('Penalty', '<strong>' + crMoney_(r.amountIqd) + '</strong>') + crKv_('Closed', by(r.closedBy, r.closedAt)) : '') +
    '</div>';
  if (r.hasVideo) {
    h += r.videoUrl
      ? '<video class="cr-video" controls preload="metadata" src="' + crEsc_(r.videoUrl) + '"></video><p class="dt-hint">Video does not play here? <a href="' + crEsc_(r.videoUrl) + '" target="_blank" rel="noopener">Open or download it</a>.</p>'
      : '<div class="cp-error-box">The video file could not be found.</div>';
  }
  if (r.invoiceUrl) h += '<p style="margin:12px 0"><a href="' + crEsc_(r.invoiceUrl) + '" target="_blank" rel="noopener"><strong>📄 Open the invoice paper</strong></a></p>';

  if ((r.status === 'new' || r.status === 'seen') && _crMeta.canCctv) {
    h += '<div class="cr-step"><h3>Check the camera</h3><div class="form-row" id="crAptPick"></div>' +
      '<div class="form-group"><label for="crFile">CCTV video (up to 50 MB)</label><div class="cr-drop" id="crDrop"></div></div>' +
      '<div class="form-group"><label for="crNote">Note (needed only when there is no proof)</label><textarea id="crNote" rows="2" maxlength="1000"></textarea></div>' +
      '<div class="cr-bar" id="crBar"><i></i></div><p id="crStepMsg" class="dt-msg" aria-live="polite"></p>' +
      '<div class="dt-actions"><button type="button" class="dt-primary" onclick="crConfirm_()">Confirm and send for invoice</button>' +
      '<button type="button" onclick="crNoProof_()">Close — no proof</button></div></div>';
  }
  if (r.status === 'confirmed' && _crMeta.canInvoice) {
    h += '<div class="cr-step"><h3>Penalty invoice</h3>' +
      '<div class="form-group"><label for="crAmount">Amount (IQD)</label><input type="text" inputmode="numeric" id="crAmount" autocomplete="off" placeholder="e.g. 50,000" oninput="crAmountType_(this)"></div>' +
      '<div class="form-group"><label for="crFile">Invoice paper (photo or PDF)</label><div class="cr-drop" id="crDrop"></div></div>' +
      '<div class="cr-bar" id="crBar"><i></i></div><p id="crStepMsg" class="dt-msg" aria-live="polite"></p>' +
      '<div class="dt-actions"><button type="button" class="dt-primary" onclick="crCloseCase_()">Attach invoice and close case</button></div></div>';
  }
  if (_crMeta.admin) h += '<div class="dt-actions"><button type="button" class="dt-danger" onclick="crDelete_(this)">Delete case</button></div>';
  crEl_('crModalBody').innerHTML = h;
  crDropClear_();
  if (crEl_('crAptPick')) {
    // Start from the reported place; CCTV may find that it came from another floor or building.
    var apt = r.reportedApartment ? r.reportedApartment.split('-')[3] : '';
    crAptDraw_([r.project.toUpperCase(), r.building, r.floor, apt]);
  }
}

function crAptDraw_(v) {
  crEl_('crAptPick').innerHTML = ['Project', 'Building', 'Floor', 'Apartment'].map(function (label, n) {
    var ready = n === 0 || v.slice(0, n).every(Boolean);
    var list = n === 0 ? CR_PROJECTS.map(function (p) { return p.short; }) : (ready ? crNext_(v.slice(0, n).join('-') + '-', n) : []);
    return '<div class="form-group"><label for="crApt' + n + '">' + label + '</label><select id="crApt' + n + '"' + (ready ? '' : ' disabled') +
      ' onchange="crAptChange_(' + n + ')">' + crOptions_(list, v[n], 'Choose…') + '</select></div>';
  }).join('');
}
function crAptValues_() { return [0, 1, 2, 3].map(function (n) { return crEl_('crApt' + n).value; }); }
function crAptChange_(n) { crAptDraw_(crAptValues_().map(function (x, i) { return i <= n ? x : ''; })); }

function crAmountType_(el) {
  var d = el.value.replace(/[٠-٩]/g, function (c) { return c.charCodeAt(0) - 0x660; })
    .replace(/[۰-۹]/g, function (c) { return c.charCodeAt(0) - 0x6F0; }).replace(/\D/g, '').slice(0, 10);
  el.value = d ? Number(d).toLocaleString('en-US') : '';
}

/** Lock the step while it is being saved; the typed values stay if it fails. */
function crRunStep_(text, job, done) {
  if (_crUploading) return;
  _crUploading = true;
  var lock = function (on) {
    Array.prototype.forEach.call(document.querySelectorAll('#crModalBody button'), function (b) { b.disabled = on; });
  };
  lock(true);
  crMsg_('crStepMsg', text);
  job().then(function () {
    _crUploading = false;
    crCloseModal_();
    crMsg_('crDeskMsg', done);
    crLoadDesk_(false);
  }).catch(function (err) {
    _crUploading = false;
    lock(false);
    crEl_('crBar').classList.remove('show');
    crMsg_('crStepMsg', err.message, true);
  });
}

// The attach box: click it, drag a file onto the case window, or paste with Ctrl+V.
var _crFile = null;      /* the checked file that will be uploaded */
var _crFileUrl = '';     /* its local preview */

function crIsVideoStep_() { return !!crEl_('crAptPick'); }

/** Says why a file cannot be used, or ''. */
function crFileProblem_(f) {
  var video = crIsVideoStep_();
  var allowed = video ? CR_VIDEO_EXT : CR_INVOICE_EXT;
  if (allowed.indexOf(crExt_(f)) === -1) return 'This file type is not allowed. Use: ' + allowed.join(', ');
  if (f.size > CR_MAX_BYTES) return 'This file is ' + Math.ceil(f.size / 1048576) + ' MB. The limit is 50 MB' + (video ? ' — export a shorter clip.' : '.');
  return f.size ? '' : 'This file is empty.';
}

function crTakeFiles_(files) {
  if (_crUploading || !crEl_('crDrop') || !files || !files.length) return;
  var bad = files.length > 1 ? 'Attach one file only.' : crFileProblem_(files[0]);
  if (bad) { crMsg_('crStepMsg', bad, true); crEl_('crFile').value = ''; return; }
  crDropClear_();
  _crFile = files[0];
  _crFileUrl = URL.createObjectURL(_crFile);
  crMsg_('crStepMsg', '');
  crDropDraw_();
}

function crDropClear_() {
  if (_crFileUrl) URL.revokeObjectURL(_crFileUrl);
  _crFile = null;
  _crFileUrl = '';
  crDropDraw_();
}

function crDropDraw_() {
  var box = crEl_('crDrop');
  if (!box) return;
  var video = crIsVideoStep_();
  var input = '<input type="file" id="crFile" class="cr-drop-input" accept="' + (video ? 'video/*,.mkv,.avi' : 'image/*,application/pdf') + '" onchange="crTakeFiles_(this.files)">';
  box.classList.toggle('has-file', !!_crFile);
  if (!_crFile) {
    box.innerHTML = input + '<label for="crFile" class="cr-drop-empty"><b>' + (video ? '🎥 Click to choose the video' : '📄 Click to choose the invoice') + '</b>' +
      '<span>or drag it here, or copy the file and press Ctrl+V</span></label>';
    return;
  }
  // A preview that this browser cannot show (some .avi / .mkv clips) is hidden; the file still uploads.
  var preview = video ? '<video controls preload="metadata" src="' + _crFileUrl + '" onerror="this.remove()"></video>'
    : crExt_(_crFile) === 'pdf' ? '' : '<img src="' + _crFileUrl + '" alt="Invoice preview" onerror="this.remove()">';
  box.innerHTML = input + preview + '<div class="cr-drop-file"><span><b>✓ ' + crEsc_(_crFile.name) + '</b> ' +
    (_crFile.size < 1048576 ? Math.ceil(_crFile.size / 1024) + ' KB' : (_crFile.size / 1048576).toFixed(1) + ' MB') + '</span>' +
    '<button type="button" onclick="crEl_(\'crFile\').click()">Change</button><button type="button" onclick="crDropClear_()">Remove</button></div>';
}

document.addEventListener('paste', function (e) {
  var d = e.clipboardData;
  if (!crEl_('crDrop') || !d || !d.files.length) return;
  // Text copied from Word or Excel also carries a picture: typing fields still get the text.
  if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && d.getData('text/plain')) return;
  e.preventDefault();
  crTakeFiles_(d.files);
});
['dragover', 'dragleave', 'drop'].forEach(function (type) {
  document.addEventListener(type, function (e) {
    var box = crEl_('crDrop');
    if (!box || !e.dataTransfer || Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') === -1) return;
    // Anywhere in the window counts, so a missed drop does not open the video in place of the page.
    e.preventDefault();
    box.classList.toggle('over', type === 'dragover');
    if (type === 'drop') crTakeFiles_(e.dataTransfer.files);
  });
});

function crPickedFile_(what) {
  if (!_crFile) crMsg_('crStepMsg', 'Attach the ' + what + ' first.', true);
  return _crFile;
}

function crProgress_(p) {
  crEl_('crBar').classList.add('show');
  crEl_('crBar').firstChild.style.width = Math.round(p * 100) + '%';
  crMsg_('crStepMsg', p < 1 ? 'Uploading… ' + Math.round(p * 100) + '%' : 'Saving…');
}

function crConfirm_() {
  var v = crAptValues_();
  if (!v.every(Boolean)) { crMsg_('crStepMsg', 'Pick the apartment you saw on the camera.', true); return; }
  var f = crPickedFile_('CCTV video');
  if (!f) return;
  var id = _crOpen.id;
  var note = crEl_('crNote').value.trim();
  crRunStep_('Uploading…', function () {
    return crUpload_('video', f, crExt_(f), id, crProgress_).then(function (path) {
      return crApi_('confirmCorridorCase', { id: id, apartment: v.join('-'), videoPath: path, note: note });
    });
  }, 'Case #' + _crOpen.num + ' confirmed for ' + v.join('-') + '. It is now waiting for the invoice.');
}

function crNoProof_() {
  var note = crEl_('crNote').value.trim();
  if (!note) { crMsg_('crStepMsg', 'Write in the note why there is no proof.', true); crEl_('crNote').focus(); return; }
  if (!confirm('Close case #' + _crOpen.num + ' without a penalty?')) return;
  var id = _crOpen.id;
  crRunStep_('Saving…', function () { return crApi_('noProofCorridorCase', { id: id, note: note }); }, 'Case #' + _crOpen.num + ' closed. No proof.');
}

function crCloseCase_() {
  var amount = Number(crEl_('crAmount').value.replace(/\D/g, ''));
  if (!amount) { crMsg_('crStepMsg', 'Write the penalty amount in IQD.', true); crEl_('crAmount').focus(); return; }
  var f = crPickedFile_('invoice paper');
  if (!f) return;
  var id = _crOpen.id;
  crRunStep_('Uploading…', function () {
    return crUpload_('invoice', f, crExt_(f), id, crProgress_).then(function (path) {
      return crApi_('closeCorridorCase', { id: id, amountIqd: amount, invoicePath: path });
    });
  }, 'Case #' + _crOpen.num + ' closed with a ' + crMoney_(amount) + ' penalty.');
}

function crDelete_(btn) {
  var num = _crOpen.num;
  if (!confirm('Move case #' + num + ' to the recycle bin?')) return;
  btn.disabled = true;
  crApi_('deleteCorridorCase', { id: _crOpen.id }).then(function () {
    crCloseModal_();
    crMsg_('crDeskMsg', 'Case #' + num + ' moved to the recycle bin.');
    crLoadDesk_(false);
  }).catch(function (err) { btn.disabled = false; alert(err.message); });
}

function crRestore_(id, btn) {
  btn.disabled = true;
  crApi_('restoreCorridorCase', { id: id }).then(function () {
    crMsg_('crDeskMsg', 'Case restored.');
    return crLoadDesk_(false);
  }).catch(function (err) { btn.disabled = false; crMsg_('crDeskMsg', err.message, true); });
}

// ---------------------------------------------------------------------------
// Alerts for the invoice user (web push, same keys as the HR leave alerts)
// ---------------------------------------------------------------------------

function crPushShow_(text, canAsk) {
  crEl_('crPushBar').hidden = !text;
  crEl_('crPushText').textContent = text || '';
  crEl_('crPushBtn').hidden = !canAsk;
  crEl_('crPushBtn').disabled = false;
}

/** Only invoice accounts. Already allowed: register this device quietly. Otherwise show how to turn alerts on. */
function crPushSync_() {
  if (empireModuleLevel('corridor_invoice') !== 'write' || crAdmin_()) { crPushShow_(''); return; }
  var ios = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches;
  if (ios && !installed) { crPushShow_('To get alerts on this iPhone: tap Share, then Add to Home Screen, and open the app from there.'); return; }
  if (typeof Notification === 'undefined' || !('PushManager' in window) || !('serviceWorker' in navigator)) {
    crPushShow_('This browser cannot show alerts. Open this page in Chrome.');
    return;
  }
  if (Notification.permission === 'granted') crPushSave_();
  else if (Notification.permission === 'denied') crPushShow_('Alerts are blocked. Allow notifications for this site in the browser settings.');
  else crPushShow_('Get an alert on this device when a new case is waiting for an invoice.', true);
}

function crPushSave_() {
  return navigator.serviceWorker.ready.then(function (reg) {
    return reg.pushManager.getSubscription().then(function (old) {
      if (old) return old;
      var b64 = (HR_PUSH_VAPID_KEY + '='.repeat((4 - HR_PUSH_VAPID_KEY.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
      var key = Uint8Array.from(atob(b64), function (c) { return c.charCodeAt(0); });
      return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    });
  }).then(function (sub) {
    return crApi_('saveCorridorPushToken', { subscription: JSON.stringify(sub.toJSON()) });
  }).then(function () { crPushShow_(''); }).catch(function (err) {
    crPushShow_('Alerts could not be turned on: ' + err.message, true);
  });
}

function crPushEnable_() {
  crEl_('crPushBtn').disabled = true;
  Notification.requestPermission().then(crPushSync_);
}

function crBig_(src) { crEl_('crImgBig').src = src; crEl_('crImgModal').classList.add('show'); }

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

(function () {
  function boot() { empireAuthPageBoot({ dept: 'corridor', sendToHomeLogin: false, onEnter: crEnter_ }); }
  function run() {
    if (!empireGetToken() || empireCanAccessDept('corridor')) {
      boot();
      if (empireGetToken()) empireAuthRefreshPerms();
      return;
    }
    // No access saved on this device: ask the server first, an admin may have just ticked it for this account.
    Promise.resolve(empireAuthRefreshPerms()).then(boot);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (crEl_('crImgModal').classList.contains('show')) crEl_('crImgModal').classList.remove('show');
    else if (crEl_('crModal').classList.contains('show')) crCloseModal_();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) crReload_(); });
  window.addEventListener('beforeunload', function (e) { if (_crUploading || (_crPh && _crPh.busy)) e.preventDefault(); });
})();
