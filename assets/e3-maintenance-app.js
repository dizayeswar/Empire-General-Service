/* E3 Maintenance — technicians fill checklists per tower + floor on the phone and close tasks;
   the portal shows today's coverage, the report, open problems, and sends tasks. */
var EM_LOGIN_DEPT = 'e3 maintenance';
var EM_PORTAL_KEY = 'e3_maint';
var EM_SECTION_KEYS = {
  painter: 'e3_maint_painter', carpenter: 'e3_maint_carpenter', electrical: 'e3_maint_electrical',
  plumber: 'e3_maint_plumber', mechanical: 'e3_maint_mechanical'
};
var EM_SECTION_ICON = { painter: '', carpenter: '🪚', electrical: '⚡', plumber: '🚰', mechanical: '⚙️' };
var EM_MARKS = [
  { key: 'good', icon: '✅', label: 'Good' },
  { key: 'fixed', icon: '🔧', label: 'Fixed' },
  { key: 'problem', icon: '⚠️', label: 'Problem' }
];
// "Low" was removed for new tasks (2026-12-06); old low tasks still show it.
var EM_PRIORITIES = [
  { key: 'urgent', label: 'Urgent' }, { key: 'high', label: 'High' }, { key: 'normal', label: 'Normal' }
];
var EM_POLL_MS = 60000;

var _emMode = '';
var _emSetup = null;
var _emPollTimer = null;
var _emToday = [];
var _emTodayDay = '';
var _emReport = [];
var _emReportLoaded = false;
var _emProblems = [];
var _emProblemsLoaded = false;
var _emTasks = [];
var _emChecksById = {};
var _emPhotos = {};          // listId -> [{ id, url, preview, busy, error }]
var _emPhotoTarget = '';
var _emPhotoSeq = 0;
var _emPh = { tab: 'check', section: '', tower: '', floor: '', marks: {}, notes: {}, busy: false };
var _emPhChecks = [];

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function emEsc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function emMe_() { return String(empireGetUser() || '').trim().toLowerCase(); }
function emIsAdmin_() { return typeof empireIsAdminRole === 'function' && empireIsAdminRole(); }
function emCanPortal_() { return emIsAdmin_() || empireModuleLevel(EM_PORTAL_KEY) !== 'none'; }
function emMySectionsLocal_() {
  if (emIsAdmin_()) return Object.keys(EM_SECTION_KEYS);
  return Object.keys(EM_SECTION_KEYS).filter(function (s) { return empireModuleLevel(EM_SECTION_KEYS[s]) === 'write'; });
}
function emCanPhone_() { return emMySectionsLocal_().length > 0; }
function emPretty_(u) {
  return String(u || '').split(/[_.\s]+/).filter(Boolean).map(function (p) {
    return p.charAt(0).toUpperCase() + p.slice(1);
  }).join(' ');
}
function emZ_(n) { return String(n).padStart(2, '0'); }
function emWhen_(isoStr) {
  if (!isoStr) return '';
  var d = new Date(isoStr);
  if (isNaN(d.getTime())) return '';
  return d.getFullYear() + '-' + emZ_(d.getMonth() + 1) + '-' + emZ_(d.getDate()) + ' ' + emZ_(d.getHours()) + ':' + emZ_(d.getMinutes());
}
function emTime_(isoStr) {
  var d = new Date(isoStr);
  return isNaN(d.getTime()) ? '' : emZ_(d.getHours()) + ':' + emZ_(d.getMinutes());
}
/** Checklist month: the 26th starts the next month (26 Nov – 25 Dec = 2026-12), same rule as Cleaning. */
function emMonthOf_(day) {
  var y = +day.slice(0, 4), m = +day.slice(5, 7);
  if (+day.slice(8, 10) >= 26) { m++; if (m > 12) { m = 1; y++; } }
  var pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y;
  return { start: py + '-' + emZ_(pm) + '-26', end: y + '-' + emZ_(m) + '-25', key: y + '-' + emZ_(m) };
}
var EM_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function emShortDay_(day) { return (+day.slice(8, 10)) + ' ' + EM_MONTHS[+day.slice(5, 7) - 1]; }
/** Floor sections count a check for the whole month; mechanical only for its own day. */
function emCountsNow_(section, day) {
  if (!emSection_(section).floors) return day === _emSetup.today;
  var mo = emMonthOf_(_emSetup.today);
  return day >= mo.start && day <= mo.end;
}
function emAddDays_(day, n) {
  var d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
function emIsFriday_(day) { return new Date(day + 'T00:00:00Z').getUTCDay() === 5; }
function emSection_(k) {
  var list = (_emSetup && _emSetup.sections) || [];
  for (var i = 0; i < list.length; i++) if (list[i].key === k) return list[i];
  return { key: k, label: k, floors: k !== 'mechanical' };
}
function emSectionLabel_(k) { return ((EM_SECTION_ICON[k] || '') + ' ' + emT('sec_' + k)).trim(); }
/** Painter has no fitting emoji, so it gets a small paint-roller drawing. */
var EM_ROLLER_SVG = '<svg class="em-ico" viewBox="0 0 24 24" aria-hidden="true">' +
  '<rect x="2.5" y="3" width="14" height="6.5" rx="2" fill="#f2b134" stroke="#9a6a10" stroke-width="1.2"/>' +
  '<path d="M16.5 6.25h3.5v5.5h-8.5v3" fill="none" stroke="#555" stroke-width="1.7" stroke-linejoin="round"/>' +
  '<rect x="10" y="14" width="3" height="7.5" rx="1.3" fill="#444"/></svg>';
function emIconHtml_(k) { return k === 'painter' ? EM_ROLLER_SVG : emEsc_(EM_SECTION_ICON[k] || ''); }
function emSectionHtml_(k) { return emIconHtml_(k) + ' ' + emEsc_(emT('sec_' + k)); }
function emFloorLabel_(f) { return !f ? '' : (f === 'G' ? emT('ground') : emT('floorN', { n: f })); }
/** A task's floors: "3,4,7" → "Floors 3, 4, 7"; every floor → "All floors"; one floor → "Floor 3". */
function emFloorsLabel_(floor) {
  var list = String(floor || '').split(',').filter(Boolean);
  if (list.length <= 1) return emFloorLabel_(list[0] || '');
  if (_emSetup && list.length === _emSetup.floors.length) return emT('allFloors');
  return emT('floorsList', { list: list.map(function (f) { return f === 'G' ? emT('ground') : f; }).join(emIsRtl_() ? '، ' : ', ') });
}
/** A task's offices: "1,3" → "Offices 1, 3"; all 7 → "All offices"; none chosen → "". */
function emOfficesLabel_(offices) {
  var list = String(offices || '').split(',').filter(Boolean);
  if (!list.length) return '';
  if (list.length === 1) return emT('officeN', { n: list[0] });
  if (list.length === 7) return emT('allOffices');
  return emT('officesList', { list: list.join(emIsRtl_() ? '، ' : ', ') });
}
function emWhere_(r) {
  return [r.tower, emFloorsLabel_(r.floor), emOfficesLabel_(r.offices), r.location ? emItemName_(r.location) : ''].filter(Boolean).join(' · ');
}
function emChecklist_(section, tower) {
  return (_emSetup && _emSetup.checklists[section] && _emSetup.checklists[section][tower]) || [];
}
function emSetMsg_(id, text, isError) {
  var el = document.getElementById(id);
  if (!el) return;
  el.textContent = text || '';
  el.classList.toggle('dt-msg-error', !!isError);
}
function emMarkBadge_(st) {
  for (var i = 0; i < EM_MARKS.length; i++) {
    if (EM_MARKS[i].key === st) return '<span class="em-badge em-b-' + st + '">' + EM_MARKS[i].icon + ' ' + emEsc_(emT(st)) + '</span>';
  }
  return '';
}
function emPriorityBadge_(p) {
  var lbl = emT('pr_' + p);
  return '<span class="em-badge em-p-' + emEsc_(p) + '">' + emEsc_(lbl) + '</span>';
}
function emTaskStatusBadge_(t) {
  return '<span class="em-badge em-t-' + emEsc_(t.status) + '">' + emEsc_(emT('st_' + t.status)) + '</span>';
}
function emThumbs_(urls) {
  return (urls || []).map(function (u) {
    return '<img class="em-thumb" src="' + emEsc_(u) + '" alt="" loading="lazy" onclick="event.stopPropagation();emBigImg_(this.src)">';
  }).join('');
}
function emApi_(action, extra) {
  var body = { action: action, token: empireGetToken() };
  Object.keys(extra || {}).forEach(function (k) { body[k] = extra[k]; });
  return fetchJSONRetry(body, 2, 45000).then(function (d) {
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Request failed');
    return d;
  });
}
function emOpenModal_(html) {
  document.getElementById('emModalBody').innerHTML = html;
  document.getElementById('emModal').classList.add('show');
}
function emCloseModal_() {
  if (_emRec && _emRec.key.indexOf('it_') !== 0) emVoiceStop_(false);
  document.getElementById('emModal').classList.remove('show');
}
function emBigImg_(src) {
  document.getElementById('emImgBig').src = src;
  document.getElementById('emImgModal').classList.add('show');
}
function emOptions_(list, withAll, allLabel) {
  return (withAll ? '<option value="">' + emEsc_(allLabel || 'All') + '</option>' : '') + list.map(function (o) {
    return '<option value="' + emEsc_(o.value) + '">' + emEsc_(o.label) + '</option>';
  }).join('');
}
function emSectionOpts_() { return _emSetup.sections.map(function (s) { return { value: s.key, label: emSectionLabel_(s.key) }; }); }
/** Towers a section is checked in (mechanical: the shared rooms T3-T4 and T2-T5). */
function emTowersFor_(section) {
  var s = emSection_(section);
  return (s && s.towers && s.towers.length) ? s.towers : _emSetup.towers;
}
/** Filter by tower: T3 also finds the shared mechanical room T3-T4. */
function emTowerMatch_(value, want) {
  return !want || value === want || String(value || '').split('-').indexOf(want) !== -1;
}
function emTowerOpts_(section) {
  var list = section ? emTowersFor_(section) : _emSetup.towers;
  if (section === 'mechanical') list = list.concat(_emSetup.towers.filter(function (t) { return list.indexOf(t) === -1; }));
  return list.map(function (t) { return { value: t, label: t }; });
}
function emFloorOpts_() { return _emSetup.floors.map(function (f) { return { value: f, label: emFloorLabel_(f) }; }); }

// ---------------------------------------------------------------------------
// Photos (one list per item / form). Each photo uploads as soon as it is picked.
// ---------------------------------------------------------------------------

function emPhotoList_(id) { return _emPhotos[id] || (_emPhotos[id] = []); }
function emPhotoUrls_(id) { return emPhotoList_(id).filter(function (p) { return p.url; }).map(function (p) { return p.url; }); }
function emPhotoBusy_(id) { return emPhotoList_(id).some(function (p) { return p.busy; }); }
/** Photos that count: uploaded, or kept on the phone until there is internet. */
function emPhotoCount_(id) { return emPhotoList_(id).filter(function (p) { return p.url || p.local; }).length; }
function emSetPhotos_(id, urls) {
  _emPhotos[id] = (urls || []).map(function (u) { return { id: ++_emPhotoSeq, url: u, preview: u, busy: false, error: '' }; });
}
function emPhotoBoxHtml_(id, addLabel) {
  return '<div class="em-photos" id="emPB_' + emEsc_(id) + '">' + emPhotoBoxInner_(id, addLabel) + '</div>';
}
function emPhotoBoxInner_(id, addLabel) {
  var h = emPhotoList_(id).map(function (p, i) {
    return '<div class="em-photo' + (p.error ? ' em-photo-err' : '') + '">' +
      '<img src="' + emEsc_(p.preview || p.url) + '" alt="" onclick="emBigImg_(this.src)">' +
      (p.busy ? '<span class="em-photo-busy">' + emEsc_(emT('uploading')) + '</span>' : '') +
      (p.error ? '<span class="em-photo-busy">' + emEsc_(emT('uploadFailed')) + '</span>' : '') +
      (p.local ? '<span class="em-photo-busy em-photo-local">' + emEsc_(emT('photoOnPhone')) + '</span>' : '') +
      '<button type="button" class="em-photo-x" onclick="emRemovePhoto_(\'' + emEsc_(id) + '\',' + i + ')" aria-label="' + emEsc_(emT('removePhoto')) + '">×</button></div>';
  }).join('');
  h += '<button type="button" class="em-photo-add" data-label="' + emEsc_(addLabel || '') + '" onclick="emAddPhoto_(\'' + emEsc_(id) + '\')">📷 ' + emEsc_(addLabel || emT('addPhoto')) + '</button>';
  return h;
}
function emRenderPhotoBox_(id) {
  var box = document.getElementById('emPB_' + id);
  if (!box) return;
  var btn = box.querySelector('.em-photo-add');
  box.innerHTML = emPhotoBoxInner_(id, btn ? btn.getAttribute('data-label') : '');
}
function emAddPhoto_(id) {
  _emPhotoTarget = id;
  var useCamera = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  document.getElementById(useCamera ? 'emPhotoCamera' : 'emPhotoGallery').click();
}
function emRemovePhoto_(id, i) {
  emPhotoList_(id).splice(i, 1);
  emRenderPhotoBox_(id);
  emAfterPhotoChange_(id);
}
function emAfterPhotoChange_(id) {
  if (id.indexOf('it_') === 0) emPhSync_();
}
function emPhotoPicked_(ev) {
  var input = ev.target;
  var files = Array.prototype.slice.call(input.files || []);
  input.value = '';
  var id = _emPhotoTarget;
  if (!id || !files.length) return;
  var list = emPhotoList_(id);
  files.slice(0, Math.max(0, 10 - list.length)).forEach(function (file) {
    var p = { id: ++_emPhotoSeq, url: '', preview: '', busy: true, error: '' };
    try { p.preview = URL.createObjectURL(file); } catch (e) {}
    list.push(p);
    var keepLocal = id.indexOf('it_') === 0;
    emShrinkImage_(file).then(function (blob) {
      if (keepLocal && !emOnline_()) { p.blob = blob; p.local = true; return; }
      return emUploadBlob_(blob, _emPh.section).then(function (url) {
        p.url = url;
      }, function (err) {
        // No signal: a checklist photo stays on the phone and is uploaded when the checklist is sent.
        if (keepLocal && emIsNetErr_(err)) { p.blob = blob; p.local = true; return; }
        throw err;
      });
    }).catch(function (err) {
      p.error = (err && err.message) || 'Photo upload failed.';
    }).then(function () {
      p.busy = false;
      emRenderPhotoBox_(id);
      emAfterPhotoChange_(id);
    });
  });
  emRenderPhotoBox_(id);
  emAfterPhotoChange_(id);
}
function emShrinkImage_(file) {
  return new Promise(function (resolve, reject) {
    var r = new FileReader();
    r.onerror = function () { reject(new Error('Could not read the photo.')); };
    r.onload = function (e) {
      var img = new Image();
      img.onerror = function () { reject(new Error('Could not open the photo.')); };
      img.onload = function () {
        var k = Math.min(1, 1400 / Math.max(img.width, img.height));
        var c = document.createElement('canvas');
        c.width = Math.round(img.width * k);
        c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error('Could not compress the photo.')); }, 'image/jpeg', 0.7);
      };
      img.src = e.target.result;
    };
    r.readAsDataURL(file);
  });
}

// ---------------------------------------------------------------------------
// Login and mode
// ---------------------------------------------------------------------------

function emHandleLogin_(e) {
  empireAuthLogin(e, 'auto', { onSuccess: function () { emEnter_(); } }).catch(function () {});
}

function emLogout_() {
  if (_emPollTimer) clearInterval(_emPollTimer);
  if (_emMode === 'phone' && typeof empireAuthWorkerLogout === 'function') {
    empireAuthWorkerLogout({ requirePassword: true, reload: true });
    return;
  }
  empireAuthLogout({ reload: true });
}

function emShowLoginError_(msg) {
  document.getElementById('loginPage').classList.add('show');
  empireAuthMarkLoginVisible(true);
  empireShowLoginMessage(document.getElementById('loginMessage'), msg, true);
}

function emEnter_() {
  document.getElementById('loginPage').classList.remove('show');
  empireAuthMarkLoginVisible(false);
  if (!emCanPortal_() && !emCanPhone_()) {
    emShowLoginError_('This account has no E3 Maintenance access. Ask an admin to enable it.');
    return;
  }
  emApi_('getE3mSetup').then(function (d) {
    emCacheSet_('em_setup_', d);
    return d;
  }).catch(function (err) {
    // No signal: use what this phone saved last time (only for the technician view).
    var cached = emIsNetErr_(err) ? emCacheGet_('em_setup_') : null;
    if (!cached || !(cached.mySections || []).length) throw err;
    cached.today = emBaghdadToday_();
    cached.todayIsFriday = new Date(cached.today + 'T00:00:00Z').getUTCDay() === 5;
    cached.portal = 'none';
    cached.offline = true;
    return cached;
  }).then(function (d) {
    _emSetup = d;
    var saved = '';
    try { saved = localStorage.getItem('em_mode_' + emMe_()) || ''; } catch (e) {}
    var canDesk = d.portal !== 'none';
    var canPhone = (d.mySections || []).length > 0;
    var mode = canDesk ? 'desk' : 'phone';
    if (saved === 'phone' && canPhone) mode = 'phone';
    if (saved === 'desk' && canDesk) mode = 'desk';
    emSwitchMode_(mode);
  }).catch(function (err) {
    emShowLoginError_(err.message);
  });
}

function emSwitchMode_(mode) {
  _emMode = mode;
  try { localStorage.setItem('em_mode_' + emMe_(), mode); } catch (e) {}
  var canDesk = _emSetup.portal !== 'none';
  var canPhone = (_emSetup.mySections || []).length > 0;
  document.getElementById('emDeskApp').classList.toggle('show', mode === 'desk');
  document.getElementById('emPhoneApp').classList.toggle('show', mode === 'phone');
  document.getElementById('emToPhoneBtn').style.display = (mode === 'desk' && canPhone) ? '' : 'none';
  document.getElementById('emToDeskBtn').style.display = (mode === 'phone' && canDesk) ? '' : 'none';
  document.getElementById('emDeskWho').textContent = 'Signed in as ' + emPretty_(emMe_()) + ' · E3 Towers T2–T5';
  if (_emPollTimer) clearInterval(_emPollTimer);
  if (mode === 'desk') {
    document.getElementById('emModal').setAttribute('dir', 'ltr');
    emPushShow_('');
    document.documentElement.setAttribute('lang', 'en');
    emDeskInit_();
    _emPollTimer = setInterval(function () {
      if (document.hidden) return;
      emLoadProblems_(false);
      emLoadTasks_(false);
    }, EM_POLL_MS);
  } else {
    emPhoneInit_();
    _emPollTimer = setInterval(function () {
      if (document.hidden) return;
      emPhLoadTasks_(false);
      emPendingSendAll_(true);
    }, EM_POLL_MS);
  }
}

// ---------------------------------------------------------------------------
// Voice notes: one per item / form, next to the written note. Uploaded as soon as recording stops.
// A checklist voice note recorded with no signal stays on the phone and goes with the checklist.
// ---------------------------------------------------------------------------

var EM_VOICE_MAX_SEC = 120;
var _emVoice = {};   // key -> { url, data, blob, busy, error }
var _emRec = null;   // the one recording going on: { key, rec, stream, chunks, sec, timer }

/** v: a link, or a kept copy { url } / { data } / { blob }, or nothing. */
function emSetVoice_(key, v) {
  if (_emRec && _emRec.key === key) emVoiceStop_(false);
  if (!v) { delete _emVoice[key]; return; }
  if (typeof v === 'string') _emVoice[key] = { url: v };
  else _emVoice[key] = { url: v.url || '', data: v.data || '', blob: v.blob || null };
}
function emVoiceHtml_(key, section) {
  return '<div class="em-voice" id="emVo_' + key + '" data-sec="' + emEsc_(section || 'tasks') + '">' + emVoiceInner_(key) + '</div>';
}
function emVoiceClock_(sec) { return Math.floor(sec / 60) + ':' + emZ_(sec % 60); }
function emVoiceInner_(key) {
  if (_emRec && _emRec.key === key) {
    return '<span class="em-rec-dot"></span><span class="em-rec-time" dir="ltr">' + emVoiceClock_(_emRec.sec) + '</span>' +
      '<button type="button" class="em-voice-stop" onclick="emVoiceStop_(true)">■ ' + emEsc_(emT('voiceStop')) + '</button>' +
      '<button type="button" class="em-voice-x" onclick="emVoiceStop_(false)" title="' + emEsc_(emT('voiceCancel')) + '">✕</button>';
  }
  var v = _emVoice[key];
  if (v && v.busy) return '<span class="dt-hint">🎤 ' + emEsc_(emT('voiceUploading')) + '</span>';
  if (v && (v.url || v.data || v.blob)) {
    if (v.blob && !v.obj) v.obj = URL.createObjectURL(v.blob);
    return '<span class="em-voice-ico">🎤</span><audio controls preload="metadata" src="' + emEsc_(v.url || v.data || v.obj) + '"></audio>' +
      (v.url ? '' : '<span class="dt-sub">' + emEsc_(emT('photoOnPhone')) + '</span>') +
      '<button type="button" class="em-voice-x" onclick="emVoiceRemove_(\'' + key + '\')" title="' + emEsc_(emT('voiceDelete')) + '">🗑</button>';
  }
  return '<button type="button" class="em-voice-rec" onclick="emVoiceStart_(\'' + key + '\')">🎤 ' + emEsc_(emT('voiceRecord')) + '</button>' +
    (v && v.error ? '<span class="em-voice-err">' + emEsc_(v.error) + '</span>' : '');
}
function emVoiceRender_(key) {
  var el = document.getElementById('emVo_' + key);
  if (el) el.innerHTML = emVoiceInner_(key);
}
function emVoiceChanged_(key) { if (key.indexOf('it_') === 0) emPhSync_(); }
function emVoiceStart_(key) {
  if (_emRec) emVoiceStop_(true);
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
    _emVoice[key] = { error: emT('voiceNotSupported') };
    emVoiceRender_(key);
    return;
  }
  navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
    var mime = ['audio/webm', 'audio/mp4', 'audio/ogg'].filter(function (m) { return MediaRecorder.isTypeSupported(m); })[0] || '';
    var rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    var chunks = [];
    rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
    rec.start();
    _emRec = { key: key, rec: rec, stream: stream, chunks: chunks, sec: 0 };
    _emRec.timer = setInterval(function () {
      if (!_emRec) return;
      _emRec.sec++;
      if (_emRec.sec >= EM_VOICE_MAX_SEC) { emVoiceStop_(true); return; }
      emVoiceRender_(_emRec.key);
    }, 1000);
    emVoiceRender_(key);
    emVoiceChanged_(key);
  }).catch(function () {
    _emVoice[key] = { error: emT('voiceNoMic') };
    emVoiceRender_(key);
  });
}
/** keep = false throws the recording away. */
function emVoiceStop_(keep) {
  var r = _emRec;
  if (!r) return;
  _emRec = null;
  clearInterval(r.timer);
  r.stream.getTracks().forEach(function (t) { t.stop(); });
  var done = function () {
    if (!keep || r.sec < 1 || !r.chunks.length) {
      if (keep) _emVoice[r.key] = { error: emT('voiceTooShort') };
      emVoiceRender_(r.key);
      emVoiceChanged_(r.key);
      return;
    }
    emVoiceUpload_(r.key, new Blob(r.chunks, { type: r.rec.mimeType || 'audio/webm' }));
  };
  if (r.rec.state !== 'inactive') { r.rec.onstop = done; r.rec.stop(); } else done();
}
function emVoiceUpload_(key, blob) {
  var v = { blob: blob, busy: true };
  _emVoice[key] = v;
  emVoiceRender_(key);
  emVoiceChanged_(key);
  var el = document.getElementById('emVo_' + key);
  var folder = 'e3m/' + ((el && el.getAttribute('data-sec')) || 'tasks') + '/voice';
  var up = emOnline_() ? empireUploadAudioAsync(blob, folder) : Promise.resolve(null);
  up.then(function (url) {
    if (_emVoice[key] !== v) return;
    v.busy = false;
    if (url) v.url = url;
    else if (key.indexOf('it_') !== 0) _emVoice[key] = { error: emT('voiceFailed') };
    // A checklist voice note that could not upload stays on the phone (blob) and goes with the checklist.
    emVoiceRender_(key);
    emVoiceChanged_(key);
  });
}
function emVoiceRemove_(key) {
  delete _emVoice[key];
  emVoiceRender_(key);
  emVoiceChanged_(key);
}
function emVoiceBusy_(key) { return !!((_emRec && _emRec.key === key) || (_emVoice[key] && _emVoice[key].busy)); }
function emVoiceUrl_(key) { var v = _emVoice[key]; return v && v.url ? v.url : ''; }
function emVoiceHas_(key) { var v = _emVoice[key]; return !!(v && (v.url || v.data || v.blob)); }
/** What a checklist keeps for an item's voice note: { url } or the recording itself, or null. */
function emVoiceKeep_(key) {
  var v = _emVoice[key];
  if (!v) return null;
  if (v.url) return { url: v.url };
  if (v.blob) return { blob: v.blob };
  if (v.data) return { data: v.data };
  return null;
}
/** A saved voice note to listen to. */
function emVoicePlayer_(url) {
  return url ? '<div class="em-voice em-voice-play"><span class="em-voice-ico">🎤</span><audio controls preload="none" src="' + emEsc_(url) + '"></audio></div>' : '';
}

// ---------------------------------------------------------------------------
// Desk
// ---------------------------------------------------------------------------

var _emDeskReady = false;
function emDeskInit_() {
  if (!_emDeskReady) {
    _emDeskReady = true;
    var today = _emSetup.today;
    document.getElementById('emTodayDay').value = emMonthOf_(today).key;
    document.getElementById('emRepTo').value = today;
    document.getElementById('emRepFrom').value = today.slice(0, 8) + '01';
    ['emRepSection', 'emPrSection', 'emTkSection'].forEach(function (id) {
      document.getElementById(id).innerHTML = emOptions_(emSectionOpts_(), true, 'All sections');
    });
    ['emRepTower', 'emPrTower', 'emTkTower'].forEach(function (id) {
      document.getElementById(id).innerHTML = emOptions_(emTowerOpts_(), true, 'All towers');
    });
    document.getElementById('emRepFloor').innerHTML = emOptions_(emFloorOpts_(), true, 'All floors');
    document.getElementById('emNewTaskBar').style.display = _emSetup.canWrite ? '' : 'none';
    document.getElementById('emTabBin').style.display = _emSetup.isAdmin ? '' : 'none';
  }
  emLoadToday_(true);
  emLoadProblems_(true);
  emLoadTasks_(true);
}

function emDeskTab_(tab) {
  [['today', 'emTabToday', 'emPaneToday'], ['report', 'emTabReport', 'emPaneReport'],
    ['problems', 'emTabProblems', 'emPaneProblems'], ['tasks', 'emTabTasks', 'emPaneTasks'], ['bin', 'emTabBin', 'emPaneBin']].forEach(function (t) {
    document.getElementById(t[1]).classList.toggle('active', t[0] === tab);
    document.getElementById(t[2]).classList.toggle('active', t[0] === tab);
  });
  if (tab === 'report' && !_emReportLoaded) emLoadReport_(true);
  if (tab === 'bin') emLoadBin_();
}

// ---- Recycle bin (admin) ----

var _emBin = null;
function emLoadBin_() {
  var host = document.getElementById('emBinList');
  host.innerHTML = empireLoadingHtml();
  return emApi_('getE3mBin').then(function (d) {
    _emBin = d;
    emRenderBin_();
  }).catch(function (err) { host.innerHTML = empireErrorHtml(err.message); });
}
function emBinActs_(kind, id) {
  return '<td class="em-actions-cell"><button type="button" onclick="emBinRestore_(\'' + kind + '\',\'' + emEsc_(id) + '\', this)">↩ Restore</button> ' +
    '<button type="button" class="dt-danger" onclick="emBinPurge_(\'' + kind + '\',\'' + emEsc_(id) + '\', this)">Delete forever</button></td>';
}
function emBinWho_(r) {
  return '<td>' + emEsc_(emWhen_(r.deletedAt)) + '<div class="dt-sub">' + emEsc_(emPretty_(r.deletedBy)) + '</div></td>';
}
function emRenderBin_() {
  var d = _emBin || { checks: [], problems: [], tasks: [] };
  var h = '';
  var sec = function (title, rows, head, row) {
    h += '<h3 class="em-bin-h">' + title + ' <span class="dt-sub">' + rows.length + '</span></h3>';
    if (!rows.length) { h += '<p class="dt-hint">Empty.</p>'; return; }
    h += '<div class="table-wrap"><table class="data-table"><thead><tr>' + head + '<th>Deleted</th><th></th></tr></thead><tbody>' +
      rows.map(row).join('') + '</tbody></table></div>';
  };
  sec('Checklists', d.checks, '<th>Day</th><th>Section</th><th>Where</th><th>Result</th>', function (c) {
    _emChecksById[c.id] = c;
    return '<tr><td>' + emEsc_(c.day) + '</td><td>' + emSectionHtml_(c.section) + '</td><td>' + emEsc_(c.tower + (c.floor ? ' · ' + emFloorLabel_(c.floor) : '')) + '</td>' +
      '<td><button type="button" class="em-link" onclick="emOpenCheck_(\'' + emEsc_(c.id) + '\')">' + c.good + ' good · ' + c.fixed + ' fixed · ' + c.problem + ' problem</button></td>' +
      emBinWho_(c) + emBinActs_('check', c.id) + '</tr>';
  });
  sec('Problems', d.problems, '<th>#</th><th>Section</th><th>Where</th><th>Item / note</th>', function (p) {
    return '<tr><td><strong>P-' + p.num + '</strong></td><td>' + emSectionHtml_(p.section) + '</td><td>' + emEsc_(p.tower + (p.floor ? ' · ' + emFloorLabel_(p.floor) : '')) + '</td>' +
      '<td>' + emEsc_(p.itemLabel) + (p.note ? '<div class="dt-sub">' + emEsc_(p.note) + '</div>' : '') + '</td>' + emBinWho_(p) + emBinActs_('problem', p.id) + '</tr>';
  });
  sec('Tasks', d.tasks, '<th>#</th><th>Section</th><th>Where</th><th>What</th>', function (t) {
    return '<tr><td><strong>T-' + t.num + '</strong></td><td>' + emSectionHtml_(t.section) + '</td><td>' + emEsc_(emWhere_(t)) + '</td>' +
      '<td class="em-note-cell">' + emEsc_(t.description || (t.voice ? '🎤 Voice note' : '')) + '</td>' + emBinWho_(t) + emBinActs_('task', t.id) + '</tr>';
  });
  document.getElementById('emBinList').innerHTML = h;
}
function emBinAfter_(kind) {
  return Promise.all([
    emLoadBin_(),
    kind === 'task' ? emLoadTasks_(false) : null,
    kind === 'problem' || kind === 'task' ? emLoadProblems_(false) : null,
    kind === 'check' ? emLoadToday_(false) : null,
    kind === 'check' && _emReportLoaded ? emLoadReport_(false) : null
  ]);
}
function emBinRestore_(kind, id, btn) {
  if (btn) btn.disabled = true;
  emApi_('restoreE3mItem', { kind: kind, id: id }).then(function () { return emBinAfter_(kind); }).catch(function (err) {
    if (btn) btn.disabled = false;
    alert(err.message);
  });
}
function emBinPurge_(kind, id, btn) {
  if (!confirm('Delete this for good? It cannot be brought back after this.')) return;
  if (btn) btn.disabled = true;
  emApi_('purgeE3mItem', { kind: kind, id: id }).then(function () { return emLoadBin_(); }).catch(function (err) {
    if (btn) btn.disabled = false;
    alert(err.message);
  });
}

function emRemember_(checks) {
  checks.forEach(function (c) { _emChecksById[c.id] = c; });
}

// ---- Today ----

function emLoadToday_(showLoading) {
  var key = document.getElementById('emTodayDay').value || emMonthOf_(_emSetup.today).key;
  var mo = emMonthOf_(key + '-01');
  document.getElementById('emMonthRange').textContent = emShortDay_(mo.start) + ' – ' + emShortDay_(mo.end);
  var host = document.getElementById('emToday');
  if (showLoading) host.innerHTML = empireLoadingHtml();
  return emApi_('getE3mChecks', { from: mo.start, to: mo.end }).then(function (d) {
    _emToday = d.checks || [];
    _emTodayDay = mo;
    emRemember_(_emToday);
    emRenderToday_();
  }).catch(function (err) { host.innerHTML = empireErrorHtml(err.message); });
}

/**
 * Square colour for a saved check: red = a problem still open; half red / half green = it had a problem that is now
 * fixed (Mark fixed, its task done, or checked again); blue = the technician fixed something; green = all good.
 */
function emCheckClass_(c) {
  if (c.problem) {
    var open = _emProblems.some(function (p) {
      return p.status === 'open' && p.section === c.section && p.tower === c.tower && (p.floor || '') === (c.floor || '');
    });
    return (open || !_emProblemsLoaded) ? 'em-c-bad' : 'em-c-solved';
  }
  return c.fixed ? 'em-c-fixed' : 'em-c-ok';
}

function emRenderToday_() {
  var mo = _emTodayDay;
  if (!mo || !mo.start) return;
  var today = _emSetup.today;
  // Floors: the newest check of the month. Mechanical: one per room per day.
  var by = {};
  _emToday.forEach(function (c) {
    var k = c.section + '|' + c.tower + '|' + c.floor + (emSection_(c.section).floors ? '' : '|' + c.day);
    if (!by[k] || String(c.updatedAt) > String(by[k].updatedAt)) by[k] = c;
  });
  var days = [];
  for (var d = mo.start; d <= mo.end; d = emAddDays_(d, 1)) days.push(d);
  var floors = _emSetup.floors;
  var h = '';
  _emSetup.sections.forEach(function (s) {
    h += '<div class="em-today-card"><h3>' + emSectionHtml_(s.key) + '</h3>';
    if (s.floors) {
      _emSetup.towers.forEach(function (t) {
        var done = 0;
        var cells = floors.map(function (f) {
          var c = by[s.key + '|' + t + '|' + f];
          if (!c) return '<span class="em-cell em-c-none" title="' + emEsc_(t + ' ' + emFloorLabel_(f) + ' · not checked') + '">' + emEsc_(f) + '</span>';
          done++;
          var cls = emCheckClass_(c);
          return '<button type="button" class="em-cell ' + cls + '" title="' + emEsc_(t + ' ' + emFloorLabel_(f) + ' · ' + emPretty_(c.checkedBy)) + '" onclick="emOpenCheck_(\'' + emEsc_(c.id) + '\')">' + emEsc_(f) + '</button>';
        }).join('');
        h += '<div class="em-tower-row"><div class="em-tower-name"><strong>' + t + '</strong><span>' + done + '/' + floors.length + '</span></div><div class="em-cells">' + cells + '</div></div>';
      });
    } else {
      // Mechanical is daily (not Friday): one square per day of the month.
      emTowersFor_(s.key).forEach(function (t) {
        var done = 0, due = 0;
        var cells = days.map(function (d) {
          var n = +d.slice(8, 10);
          var c = by[s.key + '|' + t + '||' + d];
          var fri = emIsFriday_(d);
          if (c) {
            done++;
            if (!fri) due++;
            return '<button type="button" class="em-cell ' + emCheckClass_(c) + '" title="' + emEsc_(t + ' · ' + d + ' · ' + emPretty_(c.checkedBy) + ' ' + emTime_(c.updatedAt)) + '" onclick="emOpenCheck_(\'' + emEsc_(c.id) + '\')">' + n + '</button>';
          }
          if (d > today) return '<span class="em-cell em-c-none em-c-future" title="' + emEsc_(d) + '">' + n + '</span>';
          if (fri) return '<span class="em-cell em-c-none em-c-fri" title="' + emEsc_(d + ' · Friday') + '">' + n + '</span>';
          due++;
          return '<span class="em-cell em-c-missday" title="' + emEsc_(t + ' · ' + d + ' · not checked') + '">' + n + '</span>';
        }).join('');
        h += '<div class="em-tower-row"><div class="em-tower-name"><strong>' + t + '</strong><span>' + done + '/' + due + ' days</span></div><div class="em-cells">' + cells + '</div></div>';
      });
    }
    h += '</div>';
  });
  document.getElementById('emToday').innerHTML = h;
}

// ---- One saved checklist ----

function emOpenCheck_(id) {
  var c = _emChecksById[id];
  if (!c) return;
  var h = '<h2>' + emSectionHtml_(c.section) + '</h2>' +
    '<div class="cp-kv">' +
    '<div><span>Where</span><strong>' + emEsc_(c.tower + (c.floor ? ' · ' + emFloorLabel_(c.floor) : '')) + '</strong></div>' +
    '<div><span>Day</span><strong>' + emEsc_(c.day) + '</strong></div>' +
    '<div><span>Checked by</span><strong>' + emEsc_(emPretty_(c.checkedBy)) + ' · ' + emEsc_(emTime_(c.createdAt)) + '</strong></div>' +
    (c.updatedAt && c.updatedAt !== c.createdAt ? '<div><span>Last change</span><strong>' + emEsc_(emPretty_(c.updatedBy)) + ' · ' + emEsc_(emTime_(c.updatedAt)) + '</strong></div>' : '') +
    '<div><span>Result</span><strong>' + c.good + ' good · ' + c.fixed + ' fixed · ' + c.problem + ' problem</strong></div>' +
    '</div><div class="em-check-items">';
  c.items.forEach(function (it) {
    h += '<div class="em-check-item em-ci-' + emEsc_(it.status) + '"><div class="em-ci-top"><strong>' + emEsc_(it.label) + '</strong>' + emMarkBadge_(it.status) + '</div>' +
      (it.note ? '<div class="em-ci-note">' + emEsc_(it.note) + '</div>' : '') + emVoicePlayer_(it.voice) +
      (it.photos && it.photos.length ? '<div class="em-ci-photos">' + emThumbs_(it.photos) + '</div>' : '') + '</div>';
  });
  h += '</div>';
  if (_emSetup.isAdmin) {
    h += '<div class="dt-actions"><button type="button" class="dt-danger" onclick="emDeleteCheck_(\'' + emEsc_(c.id) + '\', this)">🗑 Delete checklist</button></div>' +
      '<p id="emModalMsg" class="dt-msg" aria-live="polite"></p>';
  }
  emOpenModal_(h);
}

/** Admin: delete a checklist entered by mistake. The floor (or mechanical day) can then be filled again. */
function emDeleteCheck_(id, btn) {
  var c = _emChecksById[id];
  var where = c ? emSection_(c.section).label + ' · ' + c.tower + (c.floor ? ' · ' + emFloorLabel_(c.floor) : '') + ' · ' + c.day : '';
  if (!confirm('Delete this checklist?\n' + where + '\n\nThe problems it opened stay in Problems (delete them there if they are wrong too).')) return;
  if (btn) btn.disabled = true;
  emSetMsg_('emModalMsg', 'Deleting…');
  emApi_('deleteE3mCheck', { id: id }).then(function () {
    delete _emChecksById[id];
    _emToday = _emToday.filter(function (x) { return x.id !== id; });
    _emReport = _emReport.filter(function (x) { return x.id !== id; });
    emCloseModal_();
    emRenderToday_();
    emRenderReport_();
  }).catch(function (err) {
    if (btn) btn.disabled = false;
    emSetMsg_('emModalMsg', err.message, true);
  });
}

// ---- Report ----

function emLoadReport_(showLoading) {
  var from = document.getElementById('emRepFrom').value;
  var to = document.getElementById('emRepTo').value;
  var host = document.getElementById('emRepList');
  if (showLoading) host.innerHTML = empireLoadingHtml();
  return emApi_('getE3mChecks', { from: from, to: to }).then(function (d) {
    _emReport = d.checks || [];
    _emReportLoaded = true;
    document.getElementById('emRepFrom').value = d.from;
    document.getElementById('emRepTo').value = d.to;
    emRemember_(_emReport);
    emRenderReport_();
  }).catch(function (err) { host.innerHTML = empireErrorHtml(err.message); });
}

function emReportRows_() {
  var sec = document.getElementById('emRepSection').value;
  var tower = document.getElementById('emRepTower').value;
  var floor = document.getElementById('emRepFloor').value;
  var mark = document.getElementById('emRepMark').value;
  return _emReport.filter(function (c) {
    if (sec && c.section !== sec) return false;
    if (!emTowerMatch_(c.tower, tower)) return false;
    if (floor && c.floor !== floor) return false;
    if (mark === 'problem' && !c.problem) return false;
    if (mark === 'fixed' && !c.fixed) return false;
    return true;
  });
}

function emRenderReport_() {
  if (!_emReportLoaded) return;
  var rows = emReportRows_();
  var t = { checks: rows.length, good: 0, fixed: 0, problem: 0, days: {} };
  rows.forEach(function (c) { t.good += c.good; t.fixed += c.fixed; t.problem += c.problem; t.days[c.day] = 1; });
  document.getElementById('emRepSummary').innerHTML = '<div class="stats-grid em-stats">' +
    '<div class="stat-card"><div class="stat-value">' + t.checks + '</div><div class="stat-label">Checklists saved</div></div>' +
    '<div class="stat-card"><div class="stat-value">' + Object.keys(t.days).length + '</div><div class="stat-label">Days with checks</div></div>' +
    '<div class="stat-card cp-stat-ok"><div class="stat-value">' + t.good + '</div><div class="stat-label">Items good</div></div>' +
    '<div class="stat-card cp-stat-1"><div class="stat-value">' + t.fixed + '</div><div class="stat-label">Items fixed</div></div>' +
    '<div class="stat-card cp-stat-bad"><div class="stat-value">' + t.problem + '</div><div class="stat-label">Items with a problem</div></div>' +
    '</div>';
  var host = document.getElementById('emRepList');
  if (!rows.length) {
    host.innerHTML = empireEmptyHtml('No checklists', 'Nothing was saved for these filters.');
    return;
  }
  var h = '<div class="dt-table-wrap"><table><thead><tr><th>Day</th><th>Section</th><th>Tower</th><th>Floor</th><th>Good</th><th>Fixed</th><th>Problem</th><th>Checked by</th><th></th></tr></thead><tbody>';
  rows.forEach(function (c) {
    h += '<tr>' +
      '<td>' + emEsc_(c.day) + '<div class="dt-sub">' + emEsc_(emTime_(c.updatedAt)) + '</div></td>' +
      '<td>' + emSectionHtml_(c.section) + '</td>' +
      '<td><strong>' + emEsc_(c.tower) + '</strong></td>' +
      '<td>' + emEsc_(c.floor || '—') + '</td>' +
      '<td>' + c.good + '</td>' +
      '<td>' + (c.fixed ? '<strong class="em-num-fixed">' + c.fixed + '</strong>' : '0') + '</td>' +
      '<td>' + (c.problem ? '<strong class="em-num-problem">' + c.problem + '</strong>' : '0') + '</td>' +
      '<td>' + emEsc_(emPretty_(c.checkedBy)) + '</td>' +
      '<td><button type="button" onclick="emOpenCheck_(\'' + emEsc_(c.id) + '\')">View</button></td></tr>';
  });
  h += '</tbody></table></div>';
  host.innerHTML = h;
}

var _emXlsxPromise = null;
function emLoadXlsx_() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (_emXlsxPromise) return _emXlsxPromise;
  _emXlsxPromise = new Promise(function (resolve, reject) {
    var s = document.createElement('script');
    s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    s.onload = function () { resolve(window.XLSX); };
    s.onerror = function () { _emXlsxPromise = null; reject(new Error('Could not load Excel library. Check your internet connection.')); };
    document.head.appendChild(s);
  });
  return _emXlsxPromise;
}

function emExportReport_() {
  var rows = emReportRows_();
  if (!rows.length) { emSetMsg_('emRepMsg', 'Nothing to download.', true); return; }
  emSetMsg_('emRepMsg', 'Preparing…');
  emLoadXlsx_().then(function (XLSX) {
    var aoa = [['Day', 'Section', 'Tower', 'Floor', 'Item', 'Mark', 'Note', 'Photos', 'Checked by', 'Saved at', 'Voice note']];
    rows.slice().reverse().forEach(function (c) {
      c.items.forEach(function (it) {
        aoa.push([c.day, emSection_(c.section).label, c.tower, c.floor ? emFloorLabel_(c.floor) : '', it.label,
          it.status === 'good' ? 'Good' : it.status === 'fixed' ? 'Fixed' : 'Problem',
          it.note || '', (it.photos || []).join('\n'), emPretty_(c.checkedBy), emWhen_(c.updatedAt), it.voice || '']);
      });
    });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 11 }, { wch: 15 }, { wch: 6 }, { wch: 9 }, { wch: 24 }, { wch: 8 }, { wch: 40 }, { wch: 50 }, { wch: 18 }, { wch: 16 }];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Checklists');
    XLSX.writeFile(wb, 'E3-Maintenance-' + document.getElementById('emRepFrom').value + '-to-' + document.getElementById('emRepTo').value + '.xlsx');
    emSetMsg_('emRepMsg', '');
  }).catch(function (err) { emSetMsg_('emRepMsg', err.message, true); });
}

// ---- Problems ----

function emLoadProblems_(showLoading) {
  var host = document.getElementById('emPrList');
  if (showLoading && !_emProblems.length) host.innerHTML = empireLoadingHtml();
  return emApi_('getE3mProblems').then(function (d) {
    _emProblems = d.problems || [];
    _emProblemsLoaded = true;
    emRenderProblems_();
    if (_emMode === 'desk' && _emTodayDay) emRenderToday_();
  }).catch(function (err) { if (showLoading) host.innerHTML = empireErrorHtml(err.message); });
}

function emFindProblem_(id) {
  for (var i = 0; i < _emProblems.length; i++) if (_emProblems[i].id === id) return _emProblems[i];
  return null;
}
function emFindTask_(id) {
  for (var i = 0; i < _emTasks.length; i++) if (_emTasks[i].id === id) return _emTasks[i];
  return null;
}

function emRenderProblems_() {
  var open = _emProblems.filter(function (p) { return p.status === 'open'; }).length;
  var b = document.getElementById('emProblemCount');
  b.textContent = String(open);
  b.style.display = open ? '' : 'none';
  var st = document.getElementById('emPrStatus').value;
  var sec = document.getElementById('emPrSection').value;
  var tower = document.getElementById('emPrTower').value;
  var rows = _emProblems.filter(function (p) {
    if (st && p.status !== st) return false;
    if (sec && p.section !== sec) return false;
    if (!emTowerMatch_(p.tower, tower)) return false;
    return true;
  });
  var host = document.getElementById('emPrList');
  if (!rows.length) {
    host.innerHTML = empireEmptyHtml(st === 'open' ? 'No open problems' : 'No problems', 'Problems marked on the checklists show here.');
    return;
  }
  var h = '<div class="dt-table-wrap"><table><thead><tr><th>#</th><th>Found</th><th>Section</th><th>Where</th><th>Item</th><th>Problem</th><th>Photos</th><th>Status</th><th></th></tr></thead><tbody>';
  rows.forEach(function (p) {
    var task = p.taskId ? emFindTask_(p.taskId) : null;
    var status;
    if (p.status === 'fixed') {
      var how = { checklist: 'on the checklist', task: 'by task', portal: 'in the portal' }[p.fixedHow] || '';
      status = '<span class="em-badge em-t-done">✓ Fixed</span><div class="dt-sub">' + emEsc_(emPretty_(p.fixedBy)) + ' ' + emEsc_(how) + ' · ' + emEsc_(emWhen_(p.fixedAt)) + '</div>';
    } else if (task) {
      status = '<span class="em-badge em-t-open">Task T-' + task.num + ' sent</span>';
    } else if (p.taskId) {
      status = '<span class="em-badge em-t-open">Task sent</span>';
    } else {
      status = '<span class="em-badge em-b-problem">Open</span>';
    }
    var actions = '';
    if (_emSetup.canWrite && p.status === 'open') {
      if (!p.taskId) actions += '<button type="button" class="dt-primary" onclick="emOpenTaskForm_(\'' + emEsc_(p.id) + '\')">Send as task</button> ';
      actions += '<button type="button" onclick="emProblemFixed_(\'' + emEsc_(p.id) + '\', this)">Mark fixed</button>';
    }
    if (_emSetup.isAdmin) actions += ' <button type="button" class="dt-danger" onclick="emDeleteProblem_(\'' + emEsc_(p.id) + '\', this)">🗑 Delete</button>';
    h += '<tr>' +
      '<td><strong>P-' + p.num + '</strong></td>' +
      '<td>' + emEsc_(p.foundOn) + '<div class="dt-sub">' + emEsc_(emPretty_(p.foundBy)) + '</div></td>' +
      '<td>' + emSectionHtml_(p.section) + '</td>' +
      '<td><strong>' + emEsc_(p.tower) + '</strong>' + (p.floor ? ' · ' + emEsc_(emFloorLabel_(p.floor)) : '') + '</td>' +
      '<td>' + emEsc_(p.itemLabel) + '</td>' +
      '<td class="em-note-cell">' + emEsc_(p.note) + emVoicePlayer_(p.voice) + '</td>' +
      '<td><div class="em-ci-photos">' + emThumbs_(p.photos) + '</div></td>' +
      '<td>' + status + '</td>' +
      '<td class="em-actions-cell">' + actions + '</td></tr>';
  });
  h += '</tbody></table></div>';
  host.innerHTML = h;
}

function emProblemFixed_(id, btn) {
  if (!confirm('Mark this problem as fixed?')) return;
  if (btn) btn.disabled = true;
  emApi_('setE3mProblemFixed', { id: id }).then(function () {
    return emLoadProblems_(false);
  }).catch(function (err) {
    if (btn) btn.disabled = false;
    alert(err.message);
  });
}

/** Admin: delete a problem entered by mistake. */
function emDeleteProblem_(id, btn) {
  var p = emFindProblem_(id);
  if (!confirm('Delete problem ' + (p ? 'P-' + p.num + ' (' + p.itemLabel + ', ' + p.tower + ')' : '') + '?')) return;
  if (btn) btn.disabled = true;
  emApi_('deleteE3mProblem', { id: id }).then(function () {
    return emLoadProblems_(false);
  }).catch(function (err) {
    if (btn) btn.disabled = false;
    alert(err.message);
  });
}

// ---- Tasks (desk) ----

function emLoadTasks_(showLoading) {
  var host = document.getElementById('emTkList');
  if (showLoading && !_emTasks.length) host.innerHTML = empireLoadingHtml();
  return emApi_('getE3mTasks', { mode: 'desk' }).then(function (d) {
    _emTasks = d.tasks || [];
    emRenderTasks_();
    emRenderProblems_();
  }).catch(function (err) { if (showLoading) host.innerHTML = empireErrorHtml(err.message); });
}

/** Tasks matching the Status / Section / Tower filters (the list and the Excel use the same rows). */
function emTaskRows_() {
  var st = document.getElementById('emTkStatus').value;
  var sec = document.getElementById('emTkSection').value;
  var tower = document.getElementById('emTkTower').value;
  return _emTasks.filter(function (t) {
    if (st && t.status !== st) return false;
    if (sec && t.section !== sec) return false;
    if (!emTowerMatch_(t.tower, tower)) return false;
    return true;
  });
}

/** Excel of the tasks shown (same filters), one row per task, oldest first. */
function emExportTasks_() {
  var rows = emTaskRows_();
  if (!rows.length) { emSetMsg_('emTkMsg', 'Nothing to download.', true); return; }
  emSetMsg_('emTkMsg', 'Preparing…');
  emLoadXlsx_().then(function (XLSX) {
    var status = { open: 'Open', done: 'Done', cancelled: 'Cancelled' };
    var aoa = [['Task', 'Sent', 'Sent by', 'Section', 'Tower', 'Floor', 'Offices', 'Place', 'What to do', 'Priority', 'Status',
      'Done at', 'Done by', 'Hours to finish', 'Done note', 'Photos sent', 'Done photos', 'From problem', 'Voice note', 'Done voice note']];
    rows.slice().sort(function (a, b) { return a.num - b.num; }).forEach(function (t) {
      var p = t.problemId ? emFindProblem_(t.problemId) : null;
      var hours = '';
      if (t.status === 'done' && t.doneAt && t.createdAt) {
        hours = Math.round((new Date(t.doneAt) - new Date(t.createdAt)) / 360000) / 10;
      }
      aoa.push(['T-' + t.num, emWhen_(t.createdAt), emPretty_(t.createdBy), emSection_(t.section).label, t.tower,
        emFloorsLabel_(t.floor), emOfficesLabel_(t.offices), t.location, t.description, emT('pr_' + t.priority),
        status[t.status] || t.status, t.status === 'done' ? emWhen_(t.doneAt) : '', t.status === 'done' ? emPretty_(t.doneBy) : '',
        hours, t.doneNote || '', (t.photos || []).join('\n'), (t.donePhotos || []).join('\n'),
        p ? 'P-' + p.num : (t.problemId ? 'Yes' : ''), t.voice || '', t.doneVoice || '']);
    });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 7 }, { wch: 16 }, { wch: 16 }, { wch: 15 }, { wch: 6 }, { wch: 9 }, { wch: 14 }, { wch: 18 }, { wch: 45 },
      { wch: 8 }, { wch: 10 }, { wch: 16 }, { wch: 16 }, { wch: 9 }, { wch: 30 }, { wch: 40 }, { wch: 40 }, { wch: 9 }];
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Tasks');
    var st = document.getElementById('emTkStatus').value;
    XLSX.writeFile(wb, 'E3-Maintenance-Tasks' + (st ? '-' + (status[st] || st) : '') + '-' + _emSetup.today + '.xlsx');
    emSetMsg_('emTkMsg', '');
  }).catch(function (err) { emSetMsg_('emTkMsg', err.message, true); });
}

function emRenderTasks_() {
  var open = _emTasks.filter(function (t) { return t.status === 'open'; }).length;
  var b = document.getElementById('emTaskCount');
  b.textContent = String(open);
  b.style.display = open ? '' : 'none';
  var rows = emTaskRows_();
  var host = document.getElementById('emTkList');
  if (!rows.length) {
    host.innerHTML = empireEmptyHtml('No tasks', _emSetup.canWrite ? 'Press “Send a task” to send a job to a section.' : 'Tasks sent to the sections show here.');
    return;
  }
  var h = '<div class="dt-table-wrap"><table><thead><tr><th>#</th><th>Sent</th><th>Section</th><th>Where</th><th>What</th><th>Priority</th><th>Status</th><th></th></tr></thead><tbody>';
  rows.forEach(function (t) {
    h += '<tr>' +
      '<td><strong>T-' + t.num + '</strong></td>' +
      '<td>' + emEsc_(emWhen_(t.createdAt)) + '<div class="dt-sub">' + emEsc_(emPretty_(t.createdBy)) + '</div></td>' +
      '<td>' + emSectionHtml_(t.section) + '</td>' +
      '<td>' + emEsc_(emWhere_(t)) + '</td>' +
      '<td class="em-note-cell">' + emEsc_(t.description) + emVoicePlayer_(t.voice) + '</td>' +
      '<td>' + emPriorityBadge_(t.priority) + '</td>' +
      '<td>' + emTaskStatusBadge_(t) + (t.status === 'done' ? '<div class="dt-sub">' + emEsc_(emPretty_(t.doneBy)) + ' · ' + emEsc_(emWhen_(t.doneAt)) + '</div>' : '') + '</td>' +
      '<td><button type="button" onclick="emOpenTask_(\'' + emEsc_(t.id) + '\')">Open</button></td></tr>';
  });
  h += '</tbody></table></div>';
  host.innerHTML = h;
}

function emTaskDetailHtml_(t) {
  var h = '<h2>' + emEsc_(emT('task')) + ' T-' + t.num + ' ' + emTaskStatusBadge_(t) + '</h2>' +
    '<div class="cp-kv em-box em-box-info">' +
    '<div><span>' + emEsc_(emT('section')) + '</span><strong>' + emSectionHtml_(t.section) + '</strong></div>' +
    '<div><span>' + emEsc_(emT('where')) + '</span><strong>' + emEsc_(emWhere_(t)) + '</strong></div>' +
    '<div><span>' + emEsc_(emT('priority')) + '</span>' + emPriorityBadge_(t.priority) + '</div>' +
    '<div><span>' + emEsc_(emT('sent')) + '</span><strong>' + emEsc_(emWhen_(t.createdAt)) + ' · ' + emEsc_(emPretty_(t.createdBy)) + '</strong></div>' +
    '</div>' +
    '<div class="em-box em-box-todo"><h3>' + emEsc_(emT('whatToDo')) + '</h3>' + (t.description ? '<p class="em-desc">' + emEsc_(t.description) + '</p>' : '') + emVoicePlayer_(t.voice) +
    (t.photos.length ? '<div class="em-ci-photos">' + emThumbs_(t.photos) + '</div>' : '') + '</div>';
  if (t.status === 'done') {
    h += '<div class="em-box em-box-done"><h3>' + emEsc_(emT('done')) + '</h3><p class="dt-hint">' + emEsc_(emPretty_(t.doneBy)) + ' · ' + emEsc_(emWhen_(t.doneAt)) + '</p>' +
      (t.doneNote ? '<p class="em-desc">' + emEsc_(t.doneNote) + '</p>' : '') + emVoicePlayer_(t.doneVoice) +
      '<div class="em-ci-photos">' + emThumbs_(t.donePhotos) + '</div></div>';
  }
  return h;
}

function emOpenTask_(id) {
  var t = emFindTask_(id);
  if (!t) return;
  var h = emTaskDetailHtml_(t);
  if (_emSetup.canWrite) {
    h += '<div class="dt-actions">';
    if (t.status === 'open') h += '<button type="button" onclick="emSetTaskStatus_(\'' + emEsc_(t.id) + '\',\'cancelled\')">Cancel task</button>';
    else h += '<button type="button" onclick="emSetTaskStatus_(\'' + emEsc_(t.id) + '\',\'open\')">Reopen</button>';
    if (_emSetup.isAdmin) h += '<button type="button" class="dt-danger" onclick="emSetTaskStatus_(\'' + emEsc_(t.id) + '\',\'deleted\')">🗑 Delete</button>';
    h += '</div>';
  }
  h += '<p id="emModalMsg" class="dt-msg" aria-live="polite"></p>';
  emOpenModal_(h);
}

function emSetTaskStatus_(id, status) {
  var ask = { cancelled: 'Cancel this task? The technicians will no longer see it as open.', open: 'Reopen this task? The done photos and note are cleared.', deleted: 'Delete this task?' }[status];
  if (!confirm(ask)) return;
  emSetMsg_('emModalMsg', 'Working…');
  emApi_('setE3mTaskStatus', { id: id, status: status }).then(function () {
    return emLoadTasks_(false).then(function () {
      if (status === 'deleted') emCloseModal_();
      else emOpenTask_(id);
      emLoadProblems_(false);
    });
  }).catch(function (err) { emSetMsg_('emModalMsg', err.message, true); });
}

function emPriorityField_() {
  return '<div class="form-group"><label for="emTfPriority">Priority</label><select id="emTfPriority">' + EM_PRIORITIES.map(function (x) { return '<option value="' + x.key + '"' + (x.key === 'normal' ? ' selected' : '') + '>' + x.label + '</option>'; }).join('') + '</select></div>';
}

/**
 * A technician's problem sent as a task: the report is the technician's, so it is shown read-only.
 * The office only picks the priority and may add a note of its own.
 */
function emOpenProblemTaskForm_(p) {
  emOpenModal_('<h2>Send problem P-' + p.num + ' as a task</h2>' +
    '<div class="em-box em-box-info"><h3>🔒 Technician’s report</h3><div class="cp-kv">' +
    '<div><span>Section</span><strong>' + emSectionHtml_(p.section) + '</strong></div>' +
    '<div><span>Where</span><strong>' + emEsc_(p.tower + (p.floor ? ' · ' + emFloorLabel_(p.floor) : '')) + '</strong></div>' +
    '<div><span>Item</span><strong>' + emEsc_(p.itemLabel) + '</strong></div>' +
    '<div><span>Found</span><strong>' + emEsc_(p.foundOn) + ' · ' + emEsc_(emPretty_(p.foundBy)) + '</strong></div></div>' +
    (p.note ? '<p class="em-desc em-report-note">' + emEsc_(p.note) + '</p>' : '') + emVoicePlayer_(p.voice) +
    (p.photos && p.photos.length ? '<div class="em-ci-photos">' + emThumbs_(p.photos) + '</div>' : '') + '</div>' +
    '<div class="form-row">' + emPriorityField_() + '</div>' +
    '<div class="form-group"><label for="emTfDesc">Office note (optional)</label><textarea id="emTfDesc" rows="3" maxlength="900" placeholder="Added under the technician’s report"></textarea></div>' +
    '<div class="dt-actions"><button type="button" class="dt-primary" id="emTfSend" onclick="emSendTask_(\'' + emEsc_(p.id) + '\')">Send task</button></div>' +
    '<p id="emModalMsg" class="dt-msg" aria-live="polite"></p>');
}

function emOpenTaskForm_(problemId) {
  if (problemId) {
    var p = emFindProblem_(problemId);
    if (p) emOpenProblemTaskForm_(p);
    return;
  }
  emSetPhotos_('task', []);
  emSetVoice_('task', null);
  var h = '<h2>Send a task</h2>' +
    '<div class="form-row">' +
    '<div class="form-group"><label for="emTfSection">Section</label><select id="emTfSection" onchange="emTfSectionChanged_()">' + emOptions_(emSectionOpts_(), true, 'Choose…') + '</select></div>' +
    '<div class="form-group"><label for="emTfTower">Tower</label><select id="emTfTower">' + emOptions_(emTowerOpts_(), true, 'Choose…') + '</select></div>' +
    '<div class="form-group em-tf-floors"><label>Floors <span class="dt-sub" id="emTfFloorsSum">none</span></label><div class="em-floor-pick" id="emTfFloors">' +
    _emSetup.floors.map(function (f) { return '<button type="button" class="em-fp" data-f="' + f + '" onclick="emTfFloorToggle_(this)">' + f + '</button>'; }).join('') +
    '</div><div class="em-fp-acts"><button type="button" onclick="emTfFloorsAll_(true)">All floors</button><button type="button" onclick="emTfFloorsAll_(false)">Clear</button></div></div>' +
    // Offices show once the server knows them (getE3mSetup sends the list).
    ((_emSetup.offices || []).length ? '<div class="form-group em-tf-offices"><label>Offices <span class="dt-sub" id="emTfOfficesSum"></span></label><div class="em-floor-pick" id="emTfOffices">' +
    _emSetup.offices.map(function (o) { return '<button type="button" class="em-fp" data-o="' + o + '" onclick="emTfOfficeToggle_(this)">' + o + '</button>'; }).join('') +
    '</div><div class="em-fp-acts" id="emTfOfficeActs"><button type="button" onclick="emTfOfficesAll_(true)">All offices</button><button type="button" onclick="emTfOfficesAll_(false)">Clear</button></div></div>' : '') +
    '</div>' +
    '<div class="form-row">' +
    '<div class="form-group"><label for="emTfLocation">Place (optional)</label><input type="text" id="emTfLocation" maxlength="200" placeholder="e.g. WC-1, service stairs, pump room"></div>' +
    emPriorityField_() +
    '</div>' +
    '<div class="form-group"><label for="emTfDesc">What needs to be done</label><textarea id="emTfDesc" rows="4" maxlength="2000" placeholder="Type it, or record a voice note below"></textarea>' +
    emVoiceHtml_('task', 'tasks') + '</div>' +
    '<label>Photos (optional)</label>' + emPhotoBoxHtml_('task', 'Add photo') +
    '<div class="dt-actions"><button type="button" class="dt-primary" id="emTfSend" onclick="emSendTask_(\'\')">Send task</button></div>' +
    '<p id="emModalMsg" class="dt-msg" aria-live="polite"></p>';
  emOpenModal_(h);
  emTfOfficesSync_();
}

/** Task form floors: tap to pick as many as needed (none = the whole tower / no floor). */
function emTfFloorToggle_(btn) {
  btn.classList.toggle('on');
  emTfFloorsSum_();
}
function emTfFloorsAll_(on) {
  Array.prototype.forEach.call(document.querySelectorAll('#emTfFloors .em-fp'), function (b) { b.classList.toggle('on', on); });
  emTfFloorsSum_();
}
function emTfFloorsSet_(list) {
  Array.prototype.forEach.call(document.querySelectorAll('#emTfFloors .em-fp'), function (b) {
    b.classList.toggle('on', list.indexOf(b.getAttribute('data-f')) !== -1);
  });
  emTfFloorsSum_();
}
function emTfFloorsGet_() {
  return Array.prototype.filter.call(document.querySelectorAll('#emTfFloors .em-fp'), function (b) { return b.classList.contains('on'); })
    .map(function (b) { return b.getAttribute('data-f'); });
}
function emTfFloorsSum_() {
  var list = emTfFloorsGet_();
  document.getElementById('emTfFloorsSum').textContent = !list.length ? 'none' : (list.length === _emSetup.floors.length ? 'all ' + list.length : list.length + ' picked');
  emTfOfficesSync_();
}

/** Task form offices (optional): on every picked floor, so they open only when a floor is picked. */
function emTfOfficeBtns_() { return Array.prototype.slice.call(document.querySelectorAll('#emTfOffices .em-fp')); }
function emTfOfficeToggle_(btn) {
  btn.classList.toggle('on');
  emTfOfficesSync_();
}
function emTfOfficesAll_(on) {
  emTfOfficeBtns_().forEach(function (b) { b.classList.toggle('on', on); });
  emTfOfficesSync_();
}
function emTfOfficesGet_() {
  return emTfOfficeBtns_().filter(function (b) { return b.classList.contains('on'); }).map(function (b) { return b.getAttribute('data-o'); });
}
function emTfOfficesSync_() {
  var btns = emTfOfficeBtns_();
  if (!btns.length) return;
  var floors = emTfFloorsGet_().length;
  btns.forEach(function (b) {
    if (!floors) b.classList.remove('on');
    b.disabled = !floors;
  });
  Array.prototype.forEach.call(document.querySelectorAll('#emTfOfficeActs button'), function (b) { b.disabled = !floors; });
  var n = emTfOfficesGet_().length;
  document.getElementById('emTfOfficesSum').textContent = !floors ? 'optional · pick a floor first'
    : !n ? 'optional · none' : (n === btns.length ? 'all ' + n : n + ' picked') + (floors > 1 ? ' · on each of the ' + floors + ' floors' : '');
}

/** Task form: mechanical can be sent to a shared room (T3-T4 / T2-T5) as well as a tower. */
function emTfSectionChanged_() {
  var sel = document.getElementById('emTfTower');
  var keep = sel.value;
  var opts = emTowerOpts_(document.getElementById('emTfSection').value);
  sel.innerHTML = emOptions_(opts, true, 'Choose…');
  if (opts.some(function (o) { return o.value === keep; })) sel.value = keep;
}

function emSendTask_(problemId) {
  var p = problemId ? emFindProblem_(problemId) : null;
  if (problemId && !p) { emSetMsg_('emModalMsg', 'This problem is not in the list any more. Refresh and try again.', true); return; }
  var office = document.getElementById('emTfDesc').value.trim();
  // From a problem: everything is the technician's own report; only the priority and the office note are added.
  var body = p ? {
    section: p.section,
    tower: p.tower,
    floors: p.floor ? [p.floor] : [],
    location: p.itemLabel,
    priority: document.getElementById('emTfPriority').value,
    description: [p.note, office ? 'Office: ' + office : ''].filter(Boolean).join('\n'),
    photos: p.photos || [],
    voice: p.voice || '',
    officeNote: office,
    problemId: p.id
  } : {
    section: document.getElementById('emTfSection').value,
    tower: document.getElementById('emTfTower').value,
    floors: emTfFloorsGet_(),
    offices: emTfOfficesGet_(),
    location: document.getElementById('emTfLocation').value.trim(),
    priority: document.getElementById('emTfPriority').value,
    description: office,
    photos: emPhotoUrls_('task'),
    voice: emVoiceUrl_('task'),
    problemId: ''
  };
  if (!body.section) { emSetMsg_('emModalMsg', 'Choose the section.', true); return; }
  if (!body.tower) { emSetMsg_('emModalMsg', 'Choose the tower.', true); return; }
  if (!p && emVoiceBusy_('task')) { emSetMsg_('emModalMsg', 'Stop the recording and wait for the voice note to upload.', true); return; }
  if (!body.description && !body.voice) { emSetMsg_('emModalMsg', 'Write or record what needs to be done.', true); return; }
  if (!p && emPhotoBusy_('task')) { emSetMsg_('emModalMsg', 'Wait for the photos to finish uploading.', true); return; }
  var btn = document.getElementById('emTfSend');
  btn.disabled = true;
  emSetMsg_('emModalMsg', 'Sending…');
  emApi_('createE3mTask', body).then(function (d) {
    emCloseModal_();
    emDeskTab_('tasks');
    document.getElementById('emTkStatus').value = 'open';
    return Promise.all([emLoadTasks_(false), emLoadProblems_(false)]).then(function () {
      var n = Number(d.alerted) || 0;
      alert('Task T-' + d.task.num + ' sent to ' + emSection_(d.task.section).label + '.\n' +
        (n ? 'Alert sent to ' + n + ' phone' + (n === 1 ? '' : 's') + '.' : 'No ' + emSection_(d.task.section).label + ' technician has alerts turned on yet, so no alert was sent. They will see it in Tasks.'));
    });
  }).catch(function (err) {
    btn.disabled = false;
    emSetMsg_('emModalMsg', err.message, true);
  });
}

// ---------------------------------------------------------------------------
// Phone
// ---------------------------------------------------------------------------

function emPhoneInit_() {
  var secs = _emSetup.mySections || [];
  var savedSec = '', savedTower = '';
  try {
    savedSec = localStorage.getItem('em_section_' + emMe_()) || '';
    savedTower = localStorage.getItem('em_tower_' + emMe_()) || '';
  } catch (e) {}
  _emPh.section = secs.indexOf(savedSec) !== -1 ? savedSec : (secs.length === 1 ? secs[0] : '');
  _emPh.tower = (_emPh.section && emTowersFor_(_emPh.section).indexOf(savedTower) !== -1) ? savedTower : '';
  _emPh.floor = '';
  document.getElementById('emPhSectionWrap').style.display = secs.length > 1 ? '' : 'none';
  emPhApplyLang_();
  emPhTab_(_emPh.tab);
  emPhRenderAll_();
  if (_emSetup.offline) emPhSetText_('emPhNetMsg', emT('offlineOpen'));
  emPendingLoad_().then(function () { emPhRenderAll_(); });
  emPhLoadChecks_().then(function () { emPendingSendAll_(true); });
  emPhLoadTasks_(true);
  emPushSync_();
}

// ---- Language (English / Kurdish / Arabic) ----

function emPhSetText_(id, text) {
  var el = document.getElementById(id);
  if (el) el.textContent = text;
}

/** Labels that are written in the page itself, plus right-to-left for Kurdish and Arabic. */
function emPhApplyLang_() {
  var rtl = emIsRtl_();
  var dir = rtl ? 'rtl' : 'ltr';
  document.getElementById('emPhoneApp').setAttribute('dir', dir);
  document.getElementById('emModal').setAttribute('dir', dir);
  document.documentElement.setAttribute('lang', _emLang === 'ar' ? 'ar' : (_emLang === 'ckb' ? 'ckb' : 'en'));
  emPhSetText_('emPhTitle', emT('appTitle'));
  emPhSetText_('emPhTabCheckTxt', emT('tabCheck'));
  emPhSetText_('emPhTabTasksTxt', emT('tabTasks'));
  emPhSetText_('emPhStepSection', emT('section'));
  emPhSetText_('emPhStepTower', emT('tower'));
  emPhSetText_('emPhStepFloor', emT('floor'));
  emPhSetText_('emPhFriday', emT('fridayNote'));
  emPhSetText_('emPhAllGood', emT('markRestGood'));
  emPhSetText_('emPhMyTasks', emT('myTasks'));
  emPhSetText_('emToDeskBtn', emT('portal'));
  emPhSetText_('emPhLogoutBtn', emT('logout'));
  if (!_emPh.busy) emPhSetText_('emPhSave', emT('saveChecklist'));
  var langBtn = document.getElementById('emPhLangBtn');
  langBtn.textContent = emT('langNext');
  langBtn.setAttribute('aria-label', emT('langAria'));
  document.getElementById('emPhRefreshBtn').setAttribute('aria-label', emT('refresh'));
  if (!document.getElementById('emPushBar').hidden) emPushSync_();
  document.getElementById('emPhSections').innerHTML = (_emSetup.mySections || []).map(function (s) {
    return '<button type="button" class="cp-opt" data-section="' + s + '" onclick="emPhPickSection_(\'' + s + '\')"><strong>' + emIconHtml_(s) + '</strong><span>' + emEsc_(emT('sec_' + s)) + '</span></button>';
  }).join('');
}

/** English → کوردی → عربي → English. Answers already marked on the open checklist are kept. */
function emPhToggleLang_() {
  var i = EM_LANGS.indexOf(_emLang);
  _emLang = EM_LANGS[(i + 1) % EM_LANGS.length];
  try { localStorage.setItem(EM_LANG_KEY, _emLang); } catch (e) {}
  // Task alerts on this phone switch to the new language too.
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted' && emPushSupported_()) {
    _emPushSaved = false;
    emPushSave_(true);
  }
  emPhApplyLang_();
  emPhRenderAll_();
  if (document.getElementById('emPhItemsWrap').style.display !== 'none') {
    emPhRenderItemsTitle_();
    emChecklist_(_emPh.section, _emPh.tower).forEach(function (it) { emPhRenderItem_(it); });
    emPhSync_();
  }
  emPhRenderTasks_();
  emRenderPending_();
}

// ---- Refresh (spins until today's checklists and the tasks are loaded again) ----

function emPhRefresh_() {
  var btn = document.getElementById('emPhRefreshBtn');
  var icon = document.getElementById('emPhRefreshIcon');
  if (btn.disabled) return;
  btn.disabled = true;
  icon.classList.add('spinning');
  emPhSetText_('emPhNetMsg', '');
  var started = Date.now();
  var setup = emApi_('getE3mSetup').then(function (d) {
    _emSetup.today = d.today;
    _emSetup.todayIsFriday = d.todayIsFriday;
    _emSetup.checklists = d.checklists;
  });
  Promise.all([setup, emPhLoadChecks_(true), emPhLoadTasks_(false, true)]).then(function () {
    if (_emSetup.offline) { _emSetup.offline = false; emPhSetText_('emPhNetMsg', ''); }
    return emPendingSendAll_(false);
  }, function () {
    emPhSetText_('emPhNetMsg', emT('noInternet'));
  }).then(function () {
    // Keep it spinning a moment so a quick reload is still visible.
    setTimeout(function () {
      icon.classList.remove('spinning');
      btn.disabled = false;
      emPhRenderAll_();
    }, Math.max(0, 600 - (Date.now() - started)));
  });
}

function emPhTab_(tab) {
  if (tab === 'tasks' && _emPh.tab !== 'tasks') _emPh.taskView = 'todo';
  _emPh.tab = tab;
  document.getElementById('emPhTabCheck').classList.toggle('on', tab === 'check');
  document.getElementById('emPhTabTasks').classList.toggle('on', tab === 'tasks');
  document.getElementById('emPhCheck').style.display = tab === 'check' ? '' : 'none';
  document.getElementById('emPhTasks').style.display = tab === 'tasks' ? '' : 'none';
  if (tab === 'tasks') emPhLoadTasks_(false);
}

function emPhLoadChecks_(throwErrors) {
  return emApi_('getE3mChecks', { mode: 'phone' }).then(function (d) {
    _emPhChecks = d.checks || [];
    if (d.today) _emSetup.today = d.today;
    emPhCacheChecks_();
    emPhRenderTowers_();
    emPhRenderFloors_();
  }).catch(function (err) {
    var c = emCacheGet_('em_checks_');
    if (!_emPhChecks.length && c && c.today && emMonthOf_(c.today).key === emMonthOf_(_emSetup.today).key) {
      _emPhChecks = c.checks || [];
      emPhRenderTowers_();
      emPhRenderFloors_();
    }
    if (throwErrors) throw err;
  });
}

/** This month's check of a floor (mechanical: today's), the newest one. */
function emPhFindCheck_(section, tower, floor) {
  var found = null;
  _emPhChecks.forEach(function (c) {
    if (c.section === section && c.tower === tower && c.floor === floor && emCountsNow_(section, c.day) &&
        (!found || String(c.updatedAt) > String(found.updatedAt))) found = c;
  });
  return found;
}

function emPhPickSection_(s) {
  _emPh.section = s;
  _emPh.floor = '';
  if (emTowersFor_(s).indexOf(_emPh.tower) === -1) _emPh.tower = '';
  try { localStorage.setItem('em_section_' + emMe_(), s); } catch (e) {}
  emPhRenderAll_();
}

function emPhPickTower_(t) {
  _emPh.tower = t;
  _emPh.floor = '';
  try { localStorage.setItem('em_tower_' + emMe_(), t); } catch (e) {}
  emPhRenderAll_();
  if (!emSection_(_emPh.section).floors) emPhOpenChecklist_();
}

function emPhPickFloor_(f) {
  _emPh.floor = f;
  emPhRenderFloors_();
  emPhOpenChecklist_();
  var el = document.getElementById('emPhItemsWrap');
  try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
}

function emPhRenderAll_() {
  Array.prototype.forEach.call(document.querySelectorAll('#emPhSections .cp-opt'), function (b) {
    b.classList.toggle('on', b.getAttribute('data-section') === _emPh.section);
  });
  emPhRenderTowers_();
  var sec = _emPh.section ? emSection_(_emPh.section) : null;
  document.getElementById('emPhFloorWrap').style.display = (sec && sec.floors && _emPh.tower) ? '' : 'none';
  document.getElementById('emPhFriday').style.display = (sec && !sec.floors && _emSetup.todayIsFriday) ? '' : 'none';
  emPhRenderFloors_();
  var open = sec && _emPh.tower && (!sec.floors || _emPh.floor);
  document.getElementById('emPhItemsWrap').style.display = open ? '' : 'none';
}

/** Floor sections: the result box sits above the floors (ready for the next floor). Mechanical: below Save. */
function emPhPlaceResult_(top) {
  var res = document.getElementById('emPhResult');
  var anchor = top ? document.getElementById('emPhSavedTop') : document.getElementById('emPhItemsWrap');
  anchor.parentNode.insertBefore(res, anchor.nextSibling);
}

function emPhRenderTowers_() {
  var host = document.getElementById('emPhTowers');
  if (!_emPh.section) { host.innerHTML = '<p class="dt-hint">' + emEsc_(emT('chooseSectionFirst')) + '</p>'; return; }
  var sec = emSection_(_emPh.section);
  host.innerHTML = emTowersFor_(_emPh.section).map(function (t) {
    var sub;
    if (sec.floors) {
      var done = {};
      _emPhChecks.forEach(function (c) { if (c.section === _emPh.section && c.tower === t && emCountsNow_(c.section, c.day)) done[c.floor] = 1; });
      _emPending.forEach(function (p) { if (p.section === _emPh.section && p.tower === t && emCountsNow_(p.section, p.day)) done[p.floor] = 1; });
      sub = emT('floorsMonth', { n: Object.keys(done).length, total: _emSetup.floors.length });
    } else if (emPhPendingNewer_(_emPh.section, t, '')) {
      sub = '⏳ ' + emT('waitingShort');
    } else {
      sub = emPhFindCheck_(_emPh.section, t, '') ? emT('doneToday') : (_emSetup.todayIsFriday ? emT('friday') : emT('notDone'));
    }
    return '<button type="button" class="cp-opt' + (t === _emPh.tower ? ' on' : '') + '" onclick="emPhPickTower_(\'' + t + '\')"><strong>' + t + '</strong><span>' + emEsc_(sub) + '</span></button>';
  }).join('');
}

function emPhRenderFloors_() {
  var host = document.getElementById('emPhFloors');
  if (!_emPh.section || !_emPh.tower || !emSection_(_emPh.section).floors) { host.innerHTML = ''; return; }
  host.innerHTML = _emSetup.floors.map(function (f) {
    var c = emPhFindCheck_(_emPh.section, _emPh.tower, f);
    var w = emPhPendingNewer_(_emPh.section, _emPh.tower, f);
    var cls = 'em-floor' + (w ? ' em-floor-wait' : c ? (c.problem ? ' em-floor-bad' : ' em-floor-done') : '') + (f === _emPh.floor ? ' on' : '');
    return '<button type="button" class="' + cls + '" onclick="emPhPickFloor_(\'' + f + '\')">' + (w ? '⏳ ' : c ? '✓ ' : '') + emEsc_(f) + '</button>';
  }).join('');
}

/** Title and "saved today by…" line above the item list. */
function emPhRenderItemsTitle_() {
  var sec = emSection_(_emPh.section);
  var saved = emPhFindCheck_(_emPh.section, _emPh.tower, sec.floors ? _emPh.floor : '');
  var waiting = emPhPendingNewer_(_emPh.section, _emPh.tower, sec.floors ? _emPh.floor : '');
  document.getElementById('emPhItemsTitle').textContent = emT('sec_' + _emPh.section) + ' · ' + _emPh.tower + (sec.floors ? ' · ' + emFloorLabel_(_emPh.floor) : '');
  document.getElementById('emPhSavedInfo').textContent = waiting
    ? emT('waitingInfo', { time: emTime_(waiting.filledAt) })
    : saved
    ? emT('savedBy', { who: emPretty_(saved.updatedBy || saved.checkedBy), time: emWhen_(saved.updatedAt) })
    : (sec.floors ? '' : emT('boxHint'));
}

/** Show the item list for the chosen section + tower (+ floor), filled with today's saved answers if any. */
function emPhOpenChecklist_() {
  var sec = emSection_(_emPh.section);
  var list = emChecklist_(_emPh.section, _emPh.tower);
  var saved = emPhPendingNewer_(_emPh.section, _emPh.tower, sec.floors ? _emPh.floor : '') ||
    emPhFindCheck_(_emPh.section, _emPh.tower, sec.floors ? _emPh.floor : '');
  _emPh.marks = {};
  _emPh.notes = {};
  if (_emRec) emVoiceStop_(false);
  list.forEach(function (it) {
    var s = null;
    if (saved) saved.items.forEach(function (x) { if (x.key === it.key) s = x; });
    _emPh.marks[it.key] = s ? s.status : '';
    _emPh.notes[it.key] = s ? (s.note || '') : '';
    emSetVoice_('it_' + it.key, s ? s.voice : null);
    _emPhotos['it_' + it.key] = (s ? s.photos : []).map(function (ph) {
      if (typeof ph === 'string') return { id: ++_emPhotoSeq, url: ph, preview: ph, busy: false, error: '' };
      if (ph.url) return { id: ++_emPhotoSeq, url: ph.url, preview: ph.url, busy: false, error: '' };
      return { id: ++_emPhotoSeq, url: '', data: ph.data, preview: ph.data, local: true, busy: false, error: '' };
    });
  });
  emPhRenderItemsTitle_();
  document.getElementById('emPhResult').style.display = 'none';
  document.getElementById('emPhAllGood').parentNode.style.display = '';
  document.getElementById('emPhItems').innerHTML = list.map(function (it) { return '<div class="em-item" id="emIt_' + it.key + '"></div>'; }).join('');
  list.forEach(function (it) { emPhRenderItem_(it); });
  emPhRenderAll_();
  emPhSync_();
}

function emPhItemDef_(key) {
  var list = emChecklist_(_emPh.section, _emPh.tower);
  for (var i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
  return null;
}

function emPhRenderItem_(it) {
  var el = document.getElementById('emIt_' + it.key);
  if (!el) return;
  var st = _emPh.marks[it.key] || '';
  var mech = _emPh.section === 'mechanical';
  var name = emItemName_(it.label);
  el.className = 'em-item' + (st ? ' em-item-' + st : '');
  var h = '<div class="em-item-head"><strong>' + emEsc_(name) + '</strong>' +
    (name !== it.label ? '<span class="em-item-en" dir="ltr">' + emEsc_(it.label) + '</span>' : '') + '</div><div class="em-marks">' +
    EM_MARKS.map(function (m) {
      return '<button type="button" class="em-mark em-mark-' + m.key + (st === m.key ? ' on' : '') + '" onclick="emPhMark_(\'' + it.key + '\',\'' + m.key + '\')">' + m.icon + ' ' + emEsc_(emT(m.key)) + '</button>';
    }).join('') + '</div>';
  if (st === 'fixed' || st === 'problem' || mech) {
    var ph = mech ? emT('phNote') : st === 'problem' ? emT('phProblem') : emT('phFixed');
    var photoLabel = mech ? emT('photoBox') : st === 'fixed' ? emT('photoFix') : emT('photoOptional');
    h += '<div class="em-item-extra">' + emPhotoBoxHtml_('it_' + it.key, photoLabel) +
      '<textarea rows="2" maxlength="1000" placeholder="' + emEsc_(ph) + '" oninput="emPhNote_(\'' + it.key + '\', this)">' + emEsc_(_emPh.notes[it.key] || '') + '</textarea>' +
      emVoiceHtml_('it_' + it.key, _emPh.section) + '</div>';
  }
  el.innerHTML = h;
}

function emPhMark_(key, st) {
  _emPh.marks[key] = st;
  var it = emPhItemDef_(key);
  if (it) emPhRenderItem_(it);
  emPhSync_();
}

function emPhNote_(key, el) {
  _emPh.notes[key] = el.value;
  emPhSync_();
}

function emPhAllGood_() {
  emChecklist_(_emPh.section, _emPh.tower).forEach(function (it) {
    if (!_emPh.marks[it.key]) { _emPh.marks[it.key] = 'good'; emPhRenderItem_(it); }
  });
  emPhSync_();
}

/** What still blocks Save: one line per item. */
function emPhMissing_() {
  var mech = _emPh.section === 'mechanical';
  var out = [];
  emChecklist_(_emPh.section, _emPh.tower).forEach(function (it) {
    var st = _emPh.marks[it.key];
    var photos = emPhotoCount_('it_' + it.key);
    var name = emItemName_(it.label);
    if (emPhotoBusy_('it_' + it.key) || emVoiceBusy_('it_' + it.key)) out.push(name + ': ' + emT('needUploading'));
    else if (!st) out.push(name + ': ' + emT('needMark'));
    else if (mech && !photos) out.push(name + ': ' + emT('needBox'));
    else if (st === 'fixed' && !photos) out.push(name + ': ' + emT('needFixPhoto'));
    else if (st === 'problem' && !String(_emPh.notes[it.key] || '').trim() && !emVoiceHas_('it_' + it.key)) out.push(name + ': ' + emT('needProblem'));
  });
  return out;
}

function emPhSync_() {
  if (document.getElementById('emPhItemsWrap').style.display === 'none') return;
  var missing = emPhMissing_();
  var el = document.getElementById('emPhMissing');
  el.innerHTML = missing.length ? emEsc_(emT('stillNeeded')) + ': ' + missing.slice(0, 4).map(emEsc_).join(' · ') +
    (missing.length > 4 ? ' · ' + emEsc_(emT('more', { n: missing.length - 4 })) : '') : '';
  document.getElementById('emPhSave').disabled = !!missing.length || _emPh.busy;
  var anyEmpty = emChecklist_(_emPh.section, _emPh.tower).some(function (it) { return !_emPh.marks[it.key]; });
  document.getElementById('emPhAllGood').disabled = !anyEmpty;
}

function emPhSave_() {
  if (_emPh.busy || emPhMissing_().length) return;
  var sec = emSection_(_emPh.section);
  var item = {
    id: 'em' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    user: emMe_(),
    section: _emPh.section,
    tower: _emPh.tower,
    floor: sec.floors ? _emPh.floor : '',
    day: _emSetup.today,
    filledAt: new Date().toISOString(),
    error: '',
    items: emChecklist_(_emPh.section, _emPh.tower).map(function (it) {
      return {
        key: it.key,
        label: it.label,
        status: _emPh.marks[it.key],
        note: String(_emPh.notes[it.key] || '').trim(),
        voice: (_emPh.marks[it.key] === 'good' && _emPh.section !== 'mechanical') ? null : emVoiceKeep_('it_' + it.key),
        photos: emPhotoList_('it_' + it.key).filter(function (ph) { return ph.url || ph.local; }).map(function (ph) {
          return ph.url ? { url: ph.url } : (ph.blob ? { blob: ph.blob } : { data: ph.data });
        })
      };
    })
  };
  _emPh.busy = true;
  var btn = document.getElementById('emPhSave');
  btn.textContent = emT('saving');
  emPhSync_();
  var res = document.getElementById('emPhResult');
  res.style.display = 'none';
  var where = item.tower + (item.floor ? ' · ' + emFloorLabel_(item.floor) : '');
  var done = function () {
    if (sec.floors) {
      // Ready for the next floor.
      _emPh.floor = '';
      emPhPlaceResult_(true);
      emPhRenderAll_();
      try { res.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) {}
    } else {
      emPhPlaceResult_(false);
      emPhRenderTowers_();
      emPhRenderItemsTitle_();
    }
  };
  var keepOnPhone = function () {
    return emPendingQueue_(item).then(function () {
      res.className = 'cp-result cp-result-warn';
      res.innerHTML = '<strong>' + emEsc_(emT('savedOnPhoneTitle', { where: where })) + '</strong><br>' + emEsc_(emT('savedOnPhoneText'));
      res.style.display = '';
      done();
    }, function (err) {
      emPhPlaceResult_(false);
      res.className = 'cp-result cp-result-bad';
      res.innerHTML = '<strong>' + emEsc_(emT('notSaved')) + '</strong> ' + emEsc_(emT('couldNotKeep')) + ' ' + emEsc_(err && err.message ? err.message : '') + '<br>' + emEsc_(emT('answersKept'));
      res.style.display = '';
    });
  };
  var go = !emOnline_() ? keepOnPhone() : emSendCheck_(item, false).then(function (d) {
    var c = d.check;
    return emPhAfterSent_(item, c).then(function () {
      res.className = 'cp-result ' + (c.problem ? 'cp-result-warn' : 'cp-result-ok');
      res.innerHTML = '<strong>' + emEsc_(emT('savedTitle', { where: where })) + '</strong><br>' +
        emEsc_(emT('counts', c)) + (c.problem ? '<br>' + emEsc_(emT('problemsSent')) : '');
      res.style.display = '';
      done();
    });
  }, function (err) {
    if (emIsNetErr_(err)) return keepOnPhone();
    emPhPlaceResult_(false);
    res.className = 'cp-result cp-result-bad';
    res.innerHTML = '<strong>' + emEsc_(emT('notSaved')) + '</strong> ' + emEsc_(err.message) + '<br>' + emEsc_(emT('answersKept'));
    res.style.display = '';
  });
  go.then(function () {
    _emPh.busy = false;
    btn.textContent = emT('saveChecklist');
    emPhSync_();
  });
}

// ---- Phone: tasks ----

function emPhLoadTasks_(showLoading, throwErrors) {
  var host = document.getElementById('emPhTaskList');
  if (showLoading) host.innerHTML = empireLoadingHtml();
  return emApi_('getE3mTasks', { mode: 'phone' }).then(function (d) {
    _emTasks = d.tasks || [];
    emPhRenderTasks_();
    emPhOpenPendingJob_();
  }).catch(function (err) {
    if (showLoading) host.innerHTML = emIsNetErr_(err) ? empireEmptyHtml('📵', emT('noInternet')) : empireErrorHtml(err.message);
    if (throwErrors) throw err;
  });
}

function emPhRenderTasks_() {
  var open = _emTasks.filter(function (t) { return t.status === 'open'; });
  var b = document.getElementById('emPhTaskCount');
  b.textContent = String(open.length);
  b.style.display = open.length ? '' : 'none';
  var host = document.getElementById('emPhTaskList');
  var rank = { urgent: 0, high: 1, normal: 2, low: 3 };
  open.sort(function (a, b2) { return (rank[a.priority] - rank[b2.priority]) || (a.num - b2.num); });
  // Done (and cancelled) jobs sit in their own box below, newest first.
  var monthStart = emMonthOf_(_emSetup.today).start;
  var closed = _emTasks.filter(function (t) {
    if (t.status === 'open') return false;
    var when = emWhen_(t.doneAt || t.updatedAt || t.createdAt).slice(0, 10);
    return !when || when >= monthStart;
  }).sort(function (a, b2) {
    return String(b2.doneAt || b2.updatedAt || b2.createdAt).localeCompare(String(a.doneAt || a.updatedAt || a.createdAt));
  });
  if (!open.length && !closed.length) { host.innerHTML = empireEmptyHtml(emT('noTasks'), emT('noTasksHint')); return; }
  // Two tabs, like Checklist / Tasks: To do (opens first) and Done.
  var view = _emPh.taskView === 'done' ? 'done' : 'todo';
  var list = view === 'done' ? closed : open;
  host.innerHTML =
    '<div class="em-ph-tabs em-task-tabs">' +
    '<button type="button" class="em-tt-todo' + (view === 'todo' ? ' on' : '') + '" onclick="emPhTaskView_(\'todo\')">⏳ ' + emEsc_(emT('tasksTodo')) + ' <span class="em-task-n">' + open.length + '</span></button>' +
    '<button type="button" class="em-tt-done' + (view === 'done' ? ' on' : '') + '" onclick="emPhTaskView_(\'done\')">✓ ' + emEsc_(emT('tasksDone')) + ' <span class="em-task-n">' + closed.length + '</span></button>' +
    '</div><div class="em-task-group">' +
    (list.length ? list.map(emPhTaskCard_).join('') : '<p class="dt-hint em-task-empty">' + emEsc_(emT(view === 'done' ? 'noDone' : 'noTodo')) + '</p>') +
    '</div>';
}

function emPhTaskView_(view) {
  _emPh.taskView = view;
  emPhRenderTasks_();
}

function emPhTaskCard_(t) {
    return '<button type="button" class="dt-card em-task-card' + (t.status === 'open' ? '' : ' em-task-closed') + '" onclick="emPhOpenTask_(\'' + emEsc_(t.id) + '\')">' +
      '<div class="dt-card-top"><strong>T-' + t.num + '</strong>' + emPriorityBadge_(t.priority) + emTaskStatusBadge_(t) + '</div>' +
      '<div class="em-task-where">' + emSectionHtml_(t.section) + ' · ' + emEsc_(emWhere_(t)) + '</div>' +
      '<div class="dt-card-issues">' + (t.voice ? '🎤 ' : '') + emEsc_(t.description || (t.voice ? emT('voiceNote') : '')) + '</div>' +
      '<div class="dt-card-meta"><span dir="ltr">' + emEsc_(emWhen_(t.createdAt)) + '</span> · ' + emEsc_(emPretty_(t.createdBy)) +
      (t.status === 'done' && t.doneAt ? ' · ✓ <span dir="ltr">' + emEsc_(emWhen_(t.doneAt)) + '</span>' : '') + '</div></button>';
}

function emPhOpenTask_(id) {
  var t = emFindTask_(id);
  if (!t) return;
  var h = emTaskDetailHtml_(t);
  if (t.status === 'open') {
    emSetPhotos_('done', []);
    emSetVoice_('done', null);
    h += '<div class="em-box em-box-finish"><h3>' + emEsc_(emT('finishJob')) + '</h3>' + emPhotoBoxHtml_('done', emT('photoFinished')) +
      '<textarea id="emDoneNote" rows="3" maxlength="2000" placeholder="' + emEsc_(emT('phNote')) + '"></textarea>' +
      emVoiceHtml_('done', t.section) +
      '<button type="button" id="emDoneBtn" class="dt-primary dt-wide" onclick="emPhCompleteTask_(\'' + emEsc_(t.id) + '\')">' + emEsc_(emT('markDone')) + '</button></div>';
  }
  h += '<p id="emModalMsg" class="dt-msg" aria-live="polite"></p>';
  emOpenModal_(h);
}

function emPhCompleteTask_(id) {
  if (emPhotoBusy_('done') || emVoiceBusy_('done')) { emSetMsg_('emModalMsg', emT('waitUpload'), true); return; }
  var photos = emPhotoUrls_('done');
  if (!photos.length) { emSetMsg_('emModalMsg', emT('needFinishedPhoto'), true); return; }
  var btn = document.getElementById('emDoneBtn');
  btn.disabled = true;
  emSetMsg_('emModalMsg', emT('saving'));
  emApi_('completeE3mTask', { id: id, photos: photos, note: document.getElementById('emDoneNote').value.trim(), voice: emVoiceUrl_('done') }).then(function () {
    emCloseModal_();
    return emPhLoadTasks_(false);
  }).catch(function (err) {
    btn.disabled = false;
    emSetMsg_('emModalMsg', err.message, true);
  });
}

// ---------------------------------------------------------------------------
// Phone: offline checklists. With no signal a saved checklist (and its photos) is kept in this
// phone's IndexedDB and sent later — automatically when internet is back, or with Send now.
// The server files it under the day it was filled (filledAt).
// ---------------------------------------------------------------------------

var EM_PENDING_DB = 'empire_e3m_pending';
var _emPendingDb = null;
var _emPending = [];
var _emPendingBusy = false;

function emOnline_() { return typeof navigator === 'undefined' || navigator.onLine !== false; }

/** A network problem (no internet / timeout), not the server saying no. */
function emIsNetErr_(err) {
  if (!emOnline_()) return true;
  var m = String((err && err.message) || err || '');
  return /load failed|failed to fetch|networkerror|network request|took too long|timed out|timeout|internet|offline|^HTTP 5\d\d|^HTTP 0|abort/i.test(m);
}

function emUploadBlob_(blob, section) {
  return new Promise(function (resolve, reject) {
    empireUploadPhoto(blob, 'e3m/' + (section || 'tasks'), function (url) {
      if (url) resolve(url);
      else reject(new Error((typeof _lastEmpireUploadError !== 'undefined' && _lastEmpireUploadError) || 'Photo upload failed.'));
    });
  });
}
function emBlobToDataUrl_(blob) {
  return new Promise(function (resolve, reject) {
    var r = new FileReader();
    r.onload = function () { resolve(r.result); };
    r.onerror = function () { reject(new Error('Could not keep the photo on this phone.')); };
    r.readAsDataURL(blob);
  });
}
function emDataUrlToBlob_(dataUrl) {
  var parts = String(dataUrl).split(',');
  var mime = (/data:([^;]+)/.exec(parts[0]) || [])[1] || 'image/jpeg';
  var raw = atob(parts[1] || '');
  var arr = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function emPendingDb_() {
  if (_emPendingDb) return _emPendingDb;
  _emPendingDb = new Promise(function (resolve, reject) {
    if (!window.indexedDB) { reject(new Error('This phone cannot keep checklists offline.')); return; }
    var req = indexedDB.open(EM_PENDING_DB, 1);
    req.onupgradeneeded = function (e) { e.target.result.createObjectStore('checks', { keyPath: 'id' }); };
    req.onsuccess = function (e) { resolve(e.target.result); };
    req.onerror = function () { reject(req.error || new Error('Could not open phone storage.')); };
  });
  _emPendingDb.catch(function () { _emPendingDb = null; });
  return _emPendingDb;
}
function emPendingTx_(mode, fn) {
  return emPendingDb_().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction('checks', mode);
      var out = fn(tx.objectStore('checks'));
      tx.oncomplete = function () { resolve(out && out.result !== undefined ? out.result : undefined); };
      tx.onerror = function () { reject(tx.error || new Error('Phone storage error.')); };
    });
  });
}
function emPendingLoad_() {
  return emPendingTx_('readonly', function (st) { return st.getAll(); }).then(function (rows) {
    var me = emMe_();
    _emPending = (rows || []).filter(function (r) { return r.user === me; })
      .sort(function (a, b) { return String(a.filledAt).localeCompare(String(b.filledAt)); });
    emRenderPending_();
    return _emPending;
  }).catch(function () { _emPending = []; emRenderPending_(); return []; });
}
function emPendingPut_(item) { return emPendingTx_('readwrite', function (st) { st.put(item); }); }
function emPendingDel_(id) { return emPendingTx_('readwrite', function (st) { st['delete'](id); }); }

/** One waiting copy per floor per month (mechanical: per room per day). */
function emPendingKey_(r) {
  var when = emSection_(r.section).floors ? emMonthOf_(r.day).key : r.day;
  return [r.section, r.tower, r.floor || '', when].join('|');
}
/** This month's waiting checklist for this floor (mechanical: today's), newest, or null. */
function emPhFindPending_(section, tower, floor) {
  var found = null;
  _emPending.forEach(function (p) {
    if (p.section === section && p.tower === tower && (p.floor || '') === floor && emCountsNow_(section, p.day) &&
        (!found || String(p.filledAt) > String(found.filledAt))) found = p;
  });
  return found;
}
/** A waiting copy counts only when it is newer than what the server has. */
function emPhPendingNewer_(section, tower, floor) {
  var p = emPhFindPending_(section, tower, floor);
  if (!p) return null;
  var c = emPhFindCheck_(section, tower, floor);
  return (!c || String(p.filledAt) > String(c.updatedAt)) ? p : null;
}

/** Keep a checklist on this phone: photos not uploaded yet are stored as data. Older copies of the floor go. */
function emPendingQueue_(item) {
  var jobs = [];
  item.items.forEach(function (it) {
    it.photos.forEach(function (ph) {
      if (ph.blob) jobs.push(emBlobToDataUrl_(ph.blob).then(function (d) { ph.data = d; delete ph.blob; }));
    });
    var vo = it.voice;
    if (vo && vo.blob) jobs.push(emBlobToDataUrl_(vo.blob).then(function (d) { vo.data = d; delete vo.blob; }));
  });
  return Promise.all(jobs).then(function () {
    var key = emPendingKey_(item);
    var old = _emPending.filter(function (p) { return emPendingKey_(p) === key && p.id !== item.id; });
    return Promise.all(old.map(function (p) { return emPendingDel_(p.id); })).then(function () {
      return emPendingPut_(item);
    });
  }).then(function () { return emPendingLoad_(); });
}

/** Upload the photos still on the phone, then save the checklist. Progress is kept if it stops half way. */
function emSendCheck_(item, stored) {
  var chain = Promise.resolve();
  item.items.forEach(function (it) {
    it.photos.forEach(function (ph) {
      if (ph.url) return;
      chain = chain.then(function () {
        return emUploadBlob_(ph.blob || emDataUrlToBlob_(ph.data), item.section).then(function (url) {
          ph.url = url;
          delete ph.blob;
          delete ph.data;
          if (stored) return emPendingPut_(item).catch(function () {});
        });
      });
    });
    var vo = it.voice;
    if (vo && !vo.url) {
      chain = chain.then(function () {
        return empireUploadAudioAsync(vo.blob || emDataUrlToBlob_(vo.data), 'e3m/' + item.section + '/voice').then(function (url) {
          if (!url) throw new Error((typeof _lastEmpireUploadError !== 'undefined' && _lastEmpireUploadError) || 'Voice note upload failed.');
          vo.url = url;
          delete vo.blob;
          delete vo.data;
          if (stored) return emPendingPut_(item).catch(function () {});
        });
      });
    }
  });
  return chain.then(function () {
    return emApi_('saveE3mCheck', {
      section: item.section, tower: item.tower, floor: item.floor, filledAt: item.filledAt,
      items: item.items.map(function (it) {
        return { key: it.key, status: it.status, note: it.note, voice: it.voice && it.voice.url ? it.voice.url : '', photos: it.photos.map(function (ph) { return ph.url; }) };
      })
    });
  });
}

/** The server copy replaces the phone's: update ticks and drop waiting copies it covers. */
function emPhAfterSent_(item, check) {
  if (emCountsNow_(check.section, check.day)) {
    // This month's list (mechanical: today's): this copy replaces the floor's old one.
    // A late copy from an earlier month (or day, for mechanical) changes nothing here.
    _emPhChecks = _emPhChecks.filter(function (x) {
      return x.id !== check.id && !(x.section === check.section && x.tower === check.tower && x.floor === check.floor && x.day === check.day);
    });
    _emPhChecks.unshift(check);
    emPhCacheChecks_();
  }
  var key = emPendingKey_(item);
  var gone = _emPending.filter(function (p) { return emPendingKey_(p) === key && String(p.filledAt) <= String(item.filledAt); });
  return Promise.all(gone.map(function (p) { return emPendingDel_(p.id).catch(function () {}); })).then(function () {
    return emPendingLoad_();
  });
}

/** Send every waiting checklist, one by one. auto = skip the ones the server refused before. */
function emPendingSendAll_(auto) {
  if (_emPendingBusy || _emMode !== 'phone' || !_emPending.length || !emOnline_()) return Promise.resolve();
  _emPendingBusy = true;
  var list = _emPending.filter(function (p) { return !auto || !p.error; });
  var sent = 0;
  var stop = false;
  emSetMsg_('emPendMsg', list.length ? emT('sendingWaiting') : '');
  emRenderPending_();
  var chain = Promise.resolve();
  list.forEach(function (item) {
    chain = chain.then(function () {
      if (stop) return;
      return emSendCheck_(item, true).then(function (d) {
        sent++;
        return emPhAfterSent_(item, d.check);
      }).catch(function (err) {
        if (emIsNetErr_(err)) { stop = true; return; }
        item.error = err.message;
        item.triedAt = new Date().toISOString();
        return emPendingPut_(item).catch(function () {});
      });
    });
  });
  return chain.then(function () {
    _emPendingBusy = false;
    return emPendingLoad_();
  }).then(function () {
    emSetMsg_('emPendMsg', sent ? emT('sentWaiting', { n: sent }) : (stop ? emT('noInternet') : ''), !sent && stop);
    emPhRenderTowers_();
    emPhRenderFloors_();
    if (document.getElementById('emPhItemsWrap').style.display !== 'none' && document.getElementById('emPhItems').children.length) emPhRenderItemsTitle_();
  });
}

function emPendingDelete_(id) {
  if (!confirm(emT('deleteWaitingConfirm'))) return;
  emPendingDel_(id).then(emPendingLoad_).then(function () {
    emPhRenderTowers_();
    emPhRenderFloors_();
  });
}

function emRenderPending_() {
  var wrap = document.getElementById('emPhPending');
  if (!wrap) return;
  wrap.style.display = _emPending.length ? '' : 'none';
  document.getElementById('emPhPendingTitle').textContent = emT('waitingTitle');
  document.getElementById('emPhPendingCount').textContent = String(_emPending.length);
  document.getElementById('emPhPendingHint').textContent = emT('waitingHint');
  var all = document.getElementById('emPhSendAll');
  all.textContent = emT('sendNow');
  all.disabled = _emPendingBusy;
  document.getElementById('emPhPendingList').innerHTML = _emPending.map(function (p) {
    var n = { good: 0, fixed: 0, problem: 0 };
    p.items.forEach(function (it) { n[it.status] = (n[it.status] || 0) + 1; });
    return '<div class="dt-card em-pend-card">' +
      '<div class="dt-card-top"><strong>' + emSectionHtml_(p.section) + '</strong><span class="em-badge em-t-open">⏳ ' + emEsc_(emT('waitingShort')) + '</span></div>' +
      '<div class="em-task-where">' + emEsc_(p.tower + (p.floor ? ' · ' + emFloorLabel_(p.floor) : '')) + '</div>' +
      '<div class="dt-card-meta"><span dir="ltr">' + emEsc_(emWhen_(p.filledAt)) + '</span> · ' + emEsc_(emT('counts', n)) + '</div>' +
      (p.error ? '<div class="em-pend-err">' + emEsc_(p.error) + '</div>' : '') +
      '<div class="em-pend-btns"><button type="button" class="dt-danger"' + (_emPendingBusy ? ' disabled' : '') + ' onclick="emPendingDelete_(\'' + emEsc_(p.id) + '\')">' + emEsc_(emT('deleteWaiting')) + '</button></div></div>';
  }).join('');
}

// ---- What the phone remembers so the page opens with no signal ----

function emCacheGet_(key) {
  try { return JSON.parse(localStorage.getItem(key + emMe_()) || 'null'); } catch (e) { return null; }
}
function emCacheSet_(key, val) {
  try { localStorage.setItem(key + emMe_(), JSON.stringify(val)); } catch (e) {}
}
function emBaghdadToday_() { return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); }
function emPhCacheChecks_() { emCacheSet_('em_checks_', { today: _emSetup.today, checks: _emPhChecks }); }

// ---------------------------------------------------------------------------
// Phone: task alerts (web push, same keys as the HR leave alerts)
// ---------------------------------------------------------------------------

var _emPushSaved = false;
var _emPendingJob = '';

function emPushSupported_() {
  return typeof Notification !== 'undefined' && 'PushManager' in window && 'serviceWorker' in navigator &&
    typeof HR_PUSH_VAPID_KEY === 'string' && !!HR_PUSH_VAPID_KEY;
}
function emPushIos_() {
  var ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}
function emPushInstalled_() {
  if (window.navigator.standalone === true) return true;
  return !!(window.matchMedia && (window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches));
}

/** mode: '' (hidden), 'ask' (Allow button), 'home' (iPhone: add to home screen), 'blocked'. */
function emPushShow_(mode) {
  var bar = document.getElementById('emPushBar');
  if (!bar) return;
  bar.hidden = !mode;
  if (!mode) return;
  document.getElementById('emPushText').textContent = emT(mode === 'home' ? 'pushHome' : mode === 'blocked' ? 'pushBlocked' : 'pushAsk');
  var btn = document.getElementById('emPushBtn');
  btn.textContent = emT('pushAllow');
  btn.hidden = mode !== 'ask';
  btn.disabled = false;
  bar.classList.toggle('em-push-bar-off', mode === 'blocked');
}

/** Phone view only: show the bar, or (already allowed) quietly register this phone for this account. */
function emPushSync_() {
  if (_emMode !== 'phone') { emPushShow_(''); return; }
  if (emPushIos_() && !emPushInstalled_()) { emPushShow_('home'); return; }
  if (!emPushSupported_()) { emPushShow_(''); return; }
  if (Notification.permission === 'granted') {
    emPushShow_('');
    if (!_emPushSaved) emPushSave_(true);
    return;
  }
  emPushShow_(Notification.permission === 'denied' ? 'blocked' : 'ask');
}

function emPushKeyBytes_() {
  var key = HR_PUSH_VAPID_KEY;
  var b64 = (key + '='.repeat((4 - key.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  var raw = atob(b64);
  var out = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function emPushSave_(silent) {
  var user = emMe_();
  if (!user || !empireGetToken()) return Promise.resolve();
  return navigator.serviceWorker.ready.then(function (reg) {
    return reg.pushManager.getSubscription().then(function (existing) {
      return existing || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: emPushKeyBytes_() });
    });
  }).then(function (sub) {
    if (!sub) throw new Error('No subscription');
    var raw = JSON.stringify(sub.toJSON());
    // E3's own list keeps every phone of an account (and admins); the older list keeps one phone per account.
    return fetchJSONRetry({ action: 'saveE3mPushToken', token: empireGetToken(), subscription: raw, lang: _emLang }, 1, 30000).then(function (d) {
      if (!d || d.ok === false) throw new Error('Not saved');
      return fetchJSONRetry({
        action: 'saveWorkerPushToken', token: empireGetToken(), username: user,
        fcmToken: raw, platform: 'web-push'
      }, 1, 30000).catch(function () { return { ok: true }; });
    });
  }).then(function (d) {
    if (!d || d.ok === false) throw new Error('Not saved');
    _emPushSaved = true;
    emPushShow_('');
  }).catch(function () {
    if (!silent) emPushShow_('ask');
  });
}

function emPushEnable_() {
  if (!emPushSupported_()) { emPushShow_(emPushIos_() ? 'home' : ''); return; }
  document.getElementById('emPushBtn').disabled = true;
  Notification.requestPermission().then(function (perm) {
    if (perm === 'granted') return emPushSave_(false);
    emPushShow_(perm === 'denied' ? 'blocked' : 'ask');
  }).catch(function () { emPushShow_('ask'); });
}

/** Tapping an alert opens e3-maintenance.html?job=<task id>: show that task once the list is loaded. */
function emPhOpenPendingJob_() {
  if (!_emPendingJob || _emMode !== 'phone') return;
  var t = emFindTask_(_emPendingJob);
  if (!t) return;
  _emPendingJob = '';
  emPhTab_('tasks');
  emPhOpenTask_(t.id);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

(function emBoot_() {
  function run() {
    empireAuthPageBoot({ dept: EM_LOGIN_DEPT, sendToHomeLogin: false, onEnter: emEnter_ });
  }
  try { _emPendingJob = new URLSearchParams(location.search).get('job') || ''; } catch (e) {}
  if (_emPendingJob && window.history && history.replaceState) {
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', function (ev) {
      var m = ev.data || {};
      if (m.type !== 'EMPUSH_OPEN_JOB' || !m.issueId || String(m.url || '').indexOf('e3-maintenance') === -1) return;
      _emPendingJob = String(m.issueId);
      if (_emMode === 'phone') emPhLoadTasks_(false);
    });
  }
  window.addEventListener('online', function () {
    if (_emMode !== 'phone') return;
    emPhSetText_('emPhNetMsg', '');
    setTimeout(function () { emPendingSendAll_(true); }, 1500);
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') emCloseModal_(); });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden || !_emMode) return;
    if (_emMode === 'phone') { emPhLoadTasks_(false); emPhLoadChecks_(); }
    else { emLoadProblems_(false); emLoadTasks_(false); }
  });
})();
