/* Cleaning supervisor mobile app */
(function () {
  var TASK_FOLDER = 'cleaning/tasks';
  var MAX_PHOTOS = 3;
  var EXTRA_PHOTOS = 5;
  var EXTRA_TASK = 'Extra';
  var PROJECT_NAMES = {
    ec: 'Empire Complex',
    es: 'Empire Square',
    wd: 'West Diamond',
    ww: 'West Wing',
    ww2: '(New) West Wing',
    ra: 'Royal Apartment',
    e3: 'E3 Towers (T2, T3, T4, T5)'
  };
  /* E3 company: one project for the four towers T2–T5, one supervisor. All other projects are E2. */
  var PROJECT_COMPANY = { e3: 'E3' };
  function projectCompany(p) { return PROJECT_COMPANY[p] || 'E2'; }
  var TASK_MAP = {
    ec: { groups: [
      { labelKey: 'dailyTasks', daily: true, freq: 'daily', tasks: ['Cleaning area', 'Cleaning road', 'Floor mopping', 'Elevator mopping', 'Cleaning basement', 'Ground mopping', 'Around building cleaning (ride-on scrubber dryer)'] },
      { labelKey: 'extraTasks', extra: true, daily: false, freq: 'extra', tasks: ['Extra'] }
    ]},
    es: { groups: [
      { labelKey: 'dailyTasks', daily: true, freq: 'daily', tasks: ['Cleaning area', 'Cleaning road', 'Floor mopping', 'Elevator mopping', 'Cleaning balcony', 'Cleaning basement', 'Ground cleaning (ride-on scrubber dryer)', 'Around building cleaning (ride-on scrubber dryer)'] },
      { labelKey: 'extraTasks', extra: true, daily: false, freq: 'extra', tasks: ['Extra'] }
    ]},
    wd: { groups: [
      { labelKey: 'dailyTasks', daily: true, freq: 'daily', tasks: ['Cleaning garden', 'Cleaning area', 'Cleaning road', 'Floor mopping', 'Rooftops cleaning', 'Elevator mopping', 'Cleaning basement', 'Ground cleaning (ride-on scrubber dryer)', 'Around building cleaning (ride-on scrubber dryer)', 'Restaurant floor cleaning (ride-on scrubber dryer)', 'Washing garbage room', 'Cleaning glass'] },
      { labelKey: 'extraTasks', extra: true, daily: false, freq: 'extra', tasks: ['Extra'] }
    ]},
    ww: { groups: [
      { labelKey: 'dailyTasks', daily: true, freq: 'daily', tasks: ['Elevator mopping', 'Floor mopping', 'Ground mopping and washing', 'Basement mopping and washing', 'Cleaning trash can', 'Cleaning garden', 'Cleaning area', 'Cleaning road', 'Cleaning basement'] },
      { labelKey: 'extraTasks', extra: true, daily: false, freq: 'extra', tasks: ['Extra'] }
    ]},
    ww2: { groups: [
      { labelKey: 'dailyTasks', daily: true, freq: 'daily', tasks: ['Elevator mopping', 'Floor mopping', 'Ground mopping and washing', 'Basement mopping and washing', 'Cleaning trash can', 'Cleaning garden', 'Cleaning area', 'Cleaning road', 'Cleaning basement', 'Ground cleaning (ride-on scrubber dryer)', 'Basement garbage room washing (WW12-WW15)'] },
      { labelKey: 'extraTasks', extra: true, daily: false, freq: 'extra', tasks: ['Extra'] }
    ]},
    ra: { groups: [
      { labelKey: 'dailyTasks', daily: true, freq: 'daily', tasks: ['Cleaning garden', 'Cleaning area', 'Cleaning road', 'Cleaning trash can', 'Cleaning basement', 'Ground mopping', 'Elevator mopping', 'Floor mopping'] },
      { labelKey: 'extraTasks', extra: true, daily: false, freq: 'extra', tasks: ['Extra'] }
    ]},
    e3: { groups: [
      { labelKey: 'dailyTasks', daily: true, freq: 'daily', tasks: ['Cleaning basement', 'Cleaning grounds', 'Cleaning road and area', 'Cleaning floors', 'Cleaning elevators', 'Carwash floors', 'Washing around buildings'] },
      { labelKey: 'extraTasks', extra: true, daily: false, freq: 'extra', tasks: ['Extra'] }
    ]}
  };

  var state = {
    view: 'projects',
    project: null,
    week: {},
    photos: [],
    pending: {},
    tab: 'tasks',
    lastGps: null,
    gpsWatch: null,
    weekNotifySent: {},
    syncing: false,
    saving: false,
    stickyPhotos: [],
    loginGraceUntil: 0,
    photoLoadTries: 0
  };

  function isSupervisorRole(role) {
    if (typeof empireIsCleaningSupervisorRole === 'function') {
      return empireIsCleaningSupervisorRole(role);
    }
    role = String(role || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
    return role === 'cleaning_supervisor' || role === 'supervisor';
  }

  function t(key, params) {
    return typeof cleaningT === 'function' ? cleaningT(key, params) : key;
  }

  function taskLabel(englishName) {
    return typeof cleaningTaskLabel === 'function' ? cleaningTaskLabel(englishName) : String(englishName || '');
  }

  function groupLabel(g) {
    if (!g) return t('otherTasks');
    if (g.labelKey) return t(g.labelKey);
    if (g.label && typeof cleaningGroupLabel === 'function') return cleaningGroupLabel(g.label);
    return g.label || t('otherTasks');
  }

  /* ---- Server clock: weeks and "today" follow the server's time, so changing the phone's date does not help. ---- */
  var _srvAt = 0;      // server time (ms) at the last sync
  var _srvPerf = 0;    // performance.now() at the last sync (does not move when the phone's clock is changed)
  var _clockOffset = (function () {
    try { return Number(localStorage.getItem('cm_clock_offset') || 0) || 0; } catch (e) { return 0; }
  })();

  function noteServerTime(serverNow) {
    serverNow = Number(serverNow) || 0;
    if (!serverNow) return;
    _srvAt = serverNow;
    _srvPerf = (typeof performance !== 'undefined' && performance.now) ? performance.now() : 0;
    _clockOffset = serverNow - Date.now();
    try { localStorage.setItem('cm_clock_offset', String(_clockOffset)); } catch (e) {}
  }

  function nowMs() {
    if (_srvAt && _srvPerf && typeof performance !== 'undefined' && performance.now) {
      return _srvAt + (performance.now() - _srvPerf);
    }
    return Date.now() + _clockOffset;
  }

  function todayStr() {
    return new Date(nowMs() + 3 * 3600000).toISOString().slice(0, 10);
  }

  function reportMonthOfDate(d) {
    d = String(d || todayStr());
    var yr = parseInt(d.slice(0, 4), 10);
    var mo = parseInt(d.slice(5, 7), 10);
    var dy = parseInt(d.slice(8, 10), 10);
    if (dy >= 26) {
      mo += 1;
      if (mo > 12) { mo = 1; yr += 1; }
    }
    return yr + '-' + String(mo).padStart(2, '0');
  }

  function reportPeriodBounds(rm) {
    if (!rm) return null;
    var p = String(rm).split('-');
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10);
    var pm = m - 1, py = y;
    if (pm < 1) { pm = 12; py--; }
    var z = function (n) { return String(n).padStart(2, '0'); };
    return { from: py + '-' + z(pm) + '-26', to: y + '-' + z(m) + '-25' };
  }

  function reportPeriodLabel(rm) {
    var b = reportPeriodBounds(rm);
    if (!b) return String(rm || '');
    return rm + ' · 26th–25th';
  }

  function curMonth() { return reportMonthOfDate(todayStr()); }

  function userProjects() {
    var scoped = typeof empireGetProjects === 'function' ? empireGetProjects() : null;
    var list;
    if (scoped && scoped.length) {
      list = scoped.map(function (p) { return String(p || '').trim().toLowerCase(); }).filter(function (p) { return !!TASK_MAP[p]; });
    } else if (typeof empireIsCleaningSupervisor === 'function' && empireIsCleaningSupervisor()) {
      // Cleaning supervisors must be assigned projects in Users sheet — never show all.
      return [];
    } else {
      list = Object.keys(TASK_MAP);
    }
    // E2 / E3: show only the chosen company's projects. A supervisor whose projects are all in the
    // other company (e.g. the E3 supervisor on an E2 login) still sees his own projects.
    var company = typeof empireGetCompany === 'function' ? empireGetCompany() : 'E2';
    var inCompany = list.filter(function (p) { return projectCompany(p) === company; });
    return inCompany.length || !(scoped && scoped.length) ? inCompany : list;
  }

  function dailyGroup(p) {
    return (TASK_MAP[p].groups || []).find(function (g) { return g.daily; });
  }

  function canonicalizePhotoPeriod(x) {
    var date = String((x && x.date) || '');
    var p = String((x && x.period) || '');
    var freq = String((x && x.freq) || '');
    var rm = /^\d{4}-\d{2}-\d{2}/.test(date) ? reportMonthOfDate(date) : (p.split('#')[0] || '');
    if (!rm) return p;
    var isDaily = freq.toLowerCase() === 'daily' || freq.toLowerCase() === 'extra' || /#\d+/.test(p);
    if (isDaily) {
      var m = p.match(/#(\d+)/);
      var w = m ? parseInt(m[1], 10) : 1;
      if (!w || w < 1) w = 1;
      if (w > 4) w = 4;
      return rm + '#' + w;
    }
    return rm;
  }

  function mapPhotoPeriod(x) {
    if (!x) return x;
    var per = canonicalizePhotoPeriod(x);
    if (per === x.period) return x;
    return Object.assign({}, x, { period: per });
  }

  function weekScoped(g) { return !!(g && (g.daily || g.extra)); }

  function photoLimit(g) {
    return (g && g.extra) ? EXTRA_PHOTOS : MAX_PHOTOS;
  }

  /* ---- One photo per normal task per day (Iraq time). Extra tasks and admins are not limited. ---- */
  function iraqDayOf(v) {
    var t = Date.parse(String(v || ''));
    if (!isFinite(t)) return '';
    return new Date(t + 3 * 3600000).toISOString().slice(0, 10);
  }

  function iraqToday() { return iraqDayOf(new Date(nowMs()).toISOString()); }

  function oneADayApplies(g) {
    if (g && g.extra) return false;
    // Same rule as the server: only the admin role may add more than 1 photo a day.
    if (typeof empireGetRole === 'function' && String(empireGetRole() || '').toLowerCase() === 'admin') return false;
    return true;
  }

  /** Photos of this task (any week) saved or queued today. */
  function photosAddedToday(p, task) {
    var taskName = String(task || '').trim();
    var today = iraqToday();
    var seen = {};
    var n = 0;
    state.photos.forEach(function (x) {
      if (String(x.project).toLowerCase() !== String(p).toLowerCase()) return;
      if (isExtraPhoto(x) || String(x.task || '').trim() !== taskName) return;
      var day = x.createdAt ? iraqDayOf(x.createdAt) : '';
      if (!day && (x._offline || /^(offline|sticky|tmp)-/.test(String(x.id || '')))) day = String(x.date || '');
      if (day !== today) return;
      var k = String(x.image || x.id || '');
      if (k && seen[k]) return;
      if (k) seen[k] = 1;
      n++;
    });
    return n;
  }

  /** How many more photos may be added to this task right now (pending ones included). */
  function roomNow(p, g, task, savedCount, pendingCount) {
    var room = photoLimit(g) - savedCount - pendingCount;
    if (oneADayApplies(g)) room = Math.min(room, 1 - photosAddedToday(p, task) - pendingCount);
    return room;
  }

  function isExtraPhoto(x) {
    var freq = String((x && x.freq) || '').toLowerCase();
    var task = String((x && x.task) || '').trim().toLowerCase();
    return freq === 'extra' || task === 'extra';
  }

  function photosFor(p, g, task, wk) {
    var period = weekScoped(g) ? (curMonth() + '#' + wk) : curMonth();
    var monthPeriod = curMonth();
    var taskName = String(task || '').trim();
    var seen = {};
    var out = [];
    state.photos.forEach(function (x) {
      if (String(x.project).toLowerCase() !== String(p).toLowerCase()) return;
      if (g && g.extra) {
        if (!isExtraPhoto(x)) return;
      } else if (String(x.task || '').trim() !== taskName) return;
      var got = canonicalizePhotoPeriod(x);
      if (got !== period && !(g.extra && got === monthPeriod)) return;
      var img = String(x.image || '');
      var key = x.id ? ('id:' + x.id) : ('img:' + img);
      if (img && seen['img:' + img]) return;
      if (seen[key]) return;
      if (img) seen['img:' + img] = 1;
      seen[key] = 1;
      out.push(x);
    });
    return out;
  }

  function dedupePhotoList(list) {
    var seenId = {};
    var seenImg = {};
    var out = [];
    (list || []).forEach(function (x) {
      if (!x) return;
      var id = String(x.id || '');
      var img = String(x.image || '');
      var isOffline = id.indexOf('offline-') === 0 || !!x._offline;
      if (!isOffline && id && seenId[id]) return;
      if (img && seenImg[img]) return;
      if (!isOffline && id) seenId[id] = 1;
      if (img) seenImg[img] = 1;
      out.push(x);
    });
    return out;
  }

  function dailyCovered(p, wk) {
    var dg = dailyGroup(p);
    if (!dg) return 0;
    return dg.tasks.filter(function (task) { return photosFor(p, dg, task, wk).length > 0; }).length;
  }

  function dailyComplete(p, wk) {
    var dg = dailyGroup(p);
    return dg && dailyCovered(p, wk) === dg.tasks.length;
  }

  /** Week N of the 26th–25th month starts 7·(N−1) days after the 26th (Week 4 runs to the 25th). */
  function weekStartDate(wk) {
    var b = reportPeriodBounds(curMonth());
    if (!b) return '';
    var d = new Date(b.from + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + 7 * (wk - 1));
    return d.toISOString().slice(0, 10);
  }

  function isAdminRole() {
    return typeof empireGetRole === 'function' && String(empireGetRole() || '').toLowerCase() === 'admin';
  }

  /** Which week (1–4) today falls in. */
  function currentDateWeek() {
    var today = iraqToday();
    for (var w = 4; w >= 2; w--) {
      if (today >= weekStartDate(w)) return w;
    }
    return 1;
  }

  function weekOpenByDate(wk) {
    return isAdminRole() || wk <= currentDateWeek();
  }

  /** Supervisors can view the current week and past weeks; admins can view any week. */
  function weekAccessible(p, wk) {
    return isAdminRole() || wk <= currentDateWeek();
  }

  /** Supervisors add photos only in the current week: a past week is closed once the next week starts. */
  function weekWritable(wk) {
    return isAdminRole() || wk === currentDateWeek();
  }

  function firstIncompleteWeek(p) {
    if (!isAdminRole()) return currentDateWeek();
    for (var w = 1; w <= 4; w++) {
      if (!dailyComplete(p, w)) return w;
    }
    return 4;
  }

  function selectedWeek(p) {
    if (!state.week[p] || !weekAccessible(p, state.week[p])) {
      state.week[p] = firstIncompleteWeek(p);
    }
    return state.week[p];
  }

  function pendingSlot(p, gi) {
    var g = TASK_MAP[p] && TASK_MAP[p].groups && TASK_MAP[p].groups[gi];
    if (!g) return 'x';
    return weekScoped(g) ? String(selectedWeek(p)) : 'm';
  }

  function pendingKey(p, gi, ti, slot) {
    if (slot == null) slot = pendingSlot(p, gi);
    return p + '|' + gi + '|' + ti + '|' + slot;
  }

  function parsePendingKey(key) {
    var parts = String(key || '').split('|');
    return {
      p: parts[0],
      gi: Number(parts[1]),
      ti: Number(parts[2]),
      slot: parts[3] != null ? parts[3] : '1'
    };
  }

  function ensurePending(key) {
    if (!state.pending[key]) state.pending[key] = [];
    return state.pending[key];
  }

  function taskGroup(p, gi) {
    return TASK_MAP[p] && TASK_MAP[p].groups ? TASK_MAP[p].groups[gi] : null;
  }

  function setMsg(el, text, isError) {
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('error', !!isError);
  }

  function showView(id) {
    var login = document.getElementById('cmLogin');
    var app = document.getElementById('cmApp');
    if (id === 'login') {
      if (login) login.classList.add('show');
      if (app) app.classList.remove('show');
    } else {
      if (login) login.classList.remove('show');
      if (app) app.classList.add('show');
    }
  }

  function applyLangUi() {
    if (typeof cleaningApplyI18n === 'function') cleaningApplyI18n(document);
    var toggle = document.getElementById('cmLangBtn');
    if (toggle) toggle.textContent = t('langToggle');
    renderAll();
  }

  function toggleLang() {
    var next = (typeof cleaningGetLang === 'function' && cleaningGetLang() === 'ckb') ? 'en' : 'ckb';
    if (typeof cleaningSetLang === 'function') cleaningSetLang(next);
    applyLangUi();
  }

  function toggleTheme() {
    var cur = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', cur);
    try { localStorage.setItem('empire_theme', cur); } catch (e) {}
  }

  function bootTheme() {
    try {
      var th = localStorage.getItem('empire_theme');
      if (th === 'dark' || th === 'light') document.documentElement.setAttribute('data-theme', th);
    } catch (e) {}
  }

  async function api(body, tries) {
    return fetchJSONRetry(Object.assign({ token: empireGetToken() || '' }, body), tries == null ? 2 : tries);
  }

  /** Mutating writes must not retry — a timeout after success would duplicate rows. */
  async function apiWrite(body) {
    return api(body, 1);
  }

  var _photosRefreshTimer = null;
  var _photosRefreshing = false;
  var _lastPhotosSyncAt = 0;
  var _pickingPhoto = false;
  var _pickPhotoTimer = null;
  var _syncStartedAt = 0;
  var _wantSyncAfterSave = false;
  var SYNC_STUCK_MS = 25000;

  function photosCacheKey() {
    var user = (typeof empireGetUser === 'function' && empireGetUser()) || '';
    return 'cm_photos_' + String(user || 'x').toLowerCase() + '_' + curMonth();
  }

  function readLocalPhotos() {
    try {
      var raw = localStorage.getItem(photosCacheKey());
      if (!raw) return [];
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list.map(mapPhotoPeriod) : [];
    } catch (e) {
      return [];
    }
  }

  function writeLocalPhotos(list) {
    try {
      var slim = (list || []).filter(function (x) {
        var img = String((x && x.image) || '');
        return x && img.indexOf('http') === 0 && !x._offline;
      }).slice(-250);
      localStorage.setItem(photosCacheKey(), JSON.stringify(slim));
    } catch (e) {}
  }

  function readResetEpoch() {
    try { return Number(localStorage.getItem('cm_reset_epoch') || 0) || 0; } catch (e) { return 0; }
  }

  function writeResetEpoch(n) {
    try { localStorage.setItem('cm_reset_epoch', String(n || 0)); } catch (e) {}
  }

  function clearLocalPhotoCaches() {
    try {
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('cm_photos_') === 0) localStorage.removeItem(k);
      });
    } catch (e) {}
    state.photos = [];
    state.stickyPhotos = [];
    state.pending = {};
    state.week = {};
  }

  async function wipeCleaningOfflineQueue() {
    if (typeof empireOfflineQueueAll !== 'function' || typeof empireOfflineQueueDelete !== 'function') return;
    try {
      var rows = await empireOfflineQueueAll();
      for (var i = 0; i < (rows || []).length; i++) {
        if (isCleaningQueueItem(rows[i])) {
          try { await empireOfflineQueueDelete(rows[i].id); } catch (eDel) {}
        }
      }
    } catch (e) {}
  }

  async function applyServerResetIfNeeded(resetEpoch) {
    resetEpoch = Number(resetEpoch) || 0;
    if (!resetEpoch) return false;
    if (resetEpoch <= readResetEpoch()) return false;
    clearLocalPhotoCaches();
    await wipeCleaningOfflineQueue();
    writeResetEpoch(resetEpoch);
    return true;
  }

  function parseTaskPhotosResponse(d) {
    if (Array.isArray(d)) return { photos: d, resetEpoch: 0 };
    if (d && Array.isArray(d.photos)) return { photos: d.photos, resetEpoch: Number(d.resetEpoch) || 0 };
    return null;
  }

  function beginPhotoPick() {
    _pickingPhoto = true;
    if (_pickPhotoTimer) clearTimeout(_pickPhotoTimer);
    _pickPhotoTimer = setTimeout(function () { _pickingPhoto = false; }, 120000);
  }

  function endPhotoPick() {
    _pickingPhoto = false;
    if (_pickPhotoTimer) {
      clearTimeout(_pickPhotoTimer);
      _pickPhotoTimer = null;
    }
  }

  function hasPendingPhotos() {
    var pending = state.pending || {};
    var keys = Object.keys(pending);
    for (var i = 0; i < keys.length; i++) {
      if (pending[keys[i]] && pending[keys[i]].length) return true;
    }
    return false;
  }

  async function loadPhotos(force) {
    if (!empireGetToken()) return;
    if (state.saving || state.syncing) return;
    if (_pickingPhoto) return;
    if (_photosRefreshing) return;
    var now = Date.now();
    if (!force && now - _lastPhotosSyncAt < 12000) return;
    _photosRefreshing = true;
    var mv = curMonth();
    try {
      var d = await api({ action: 'getTaskPhotos', periodPrefix: mv, force: true });
      if (d && d.ok === false) {
        console.warn('getTaskPhotos rejected', d);
        var err = String(d.error || '').toLowerCase();
        var bar = document.getElementById('cmOfflineBanner');
        if (bar) {
          bar.style.display = 'flex';
          if (err === 'password_changed' || err === 'invalid token' || err === 'token expired' || err === 'no token' || err === 'not authenticated') {
            bar.innerHTML = '<span>Server auth error: ' + String(d.message || d.error || 'unknown') +
              ' — Logout and Sign in again.</span>' +
              '<button type="button" class="cm-btn" id="cmReLoginBtn" style="padding:8px 12px;font-size:12px;">Sign in again</button>';
            var rb = document.getElementById('cmReLoginBtn');
            if (rb) {
              rb.onclick = function () {
                if (typeof empireClearSession === 'function') empireClearSession();
                showView('login');
                setMsg(document.getElementById('cmLoginMsg'), 'Sign in again to refresh your session.', true);
              };
            }
          } else {
            bar.innerHTML = '<span>Could not refresh tasks: ' +
              String(d.message || d.error || 'server error') +
              '. Pull refresh to retry.</span>';
          }
        }
        return;
      }
      if (state.saving || state.syncing || _pickingPhoto) return;
      state.photoLoadTries = 0;
      _lastPhotosSyncAt = Date.now();
      if (d && d.serverNow) noteServerTime(d.serverNow);
      var parsed = parseTaskPhotosResponse(d);
      var list = parsed ? parsed.photos : null;
      var wiped = parsed ? await applyServerResetIfNeeded(parsed.resetEpoch) : false;
      var allowed = userProjects();
      var fromServer = (list || []).map(mapPhotoPeriod).filter(function (x) {
        if (!allowed.length) return true;
        return allowed.indexOf(String(x.project || '').trim().toLowerCase()) !== -1;
      });
      if (wiped) {
        writeLocalPhotos(fromServer);
        state.photos = dedupePhotoList(fromServer);
        await refreshOfflineBanner();
        if (_pickingPhoto) return;
        renderAll();
        return;
      }
      if (!parsed) {
        // Bad/unknown reply: keep what the phone already has.
        var cached = readLocalPhotos();
        fromServer = cached.length ? cached : state.photos.slice();
      } else {
        // A valid reply is the truth, even when empty (admin deleted the photos in the portal).
        writeLocalPhotos(fromServer);
      }
      state.photos = dedupePhotoList(mergeStickyIntoPhotos(fromServer));
      await restoreOfflinePlaceholders();
      state.photos = dedupePhotoList(state.photos);
      writeLocalPhotos(state.photos);
      await refreshOfflineBanner();
      if (_pickingPhoto) return;
      if (hasPendingPhotos() && state.project) renderTasks();
      else renderAll();
    } catch (e) {
      console.warn(e);
    } finally {
      _photosRefreshing = false;
    }
  }

  function startPhotosAutoSync() {
    if (_photosRefreshTimer) return;
    var tick = function () {
      if (document.visibilityState !== 'visible') return;
      if (state.view === 'login') return;
      if (!empireGetToken()) return;
      if (state.saving || state.syncing || _pickingPhoto) return;
      loadPhotos(false);
    };
    _photosRefreshTimer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') {
        if (_pickingPhoto || hasPendingPhotos()) return;
        loadPhotos(true);
      }
    });
    window.addEventListener('focus', function () {
      if (!state.saving && !state.syncing && !_pickingPhoto && !hasPendingPhotos()) loadPhotos(true);
    });
  }

  function normalizeSource(v) {
    return String(v || 'camera').toLowerCase() === 'gallery' ? 'gallery' : 'camera';
  }

  function rememberStickyPhotos(rows) {
    state.stickyPhotos = (state.stickyPhotos || []).filter(function (x) {
      return x && x.image;
    });
    (rows || []).forEach(function (row) {
      if (!row || !row.image) return;
      var exists = state.stickyPhotos.some(function (x) { return x.image === row.image; });
      if (exists) return;
      state.stickyPhotos.push(Object.assign({}, row, { _stickyAt: Date.now() }));
    });
    if (state.stickyPhotos.length > 80) state.stickyPhotos = state.stickyPhotos.slice(-80);
  }

  function mergeStickyIntoPhotos(list) {
    var out = (list || []).slice();
    var serverImgs = {};
    out.forEach(function (x) {
      if (x && x.image) serverImgs[String(x.image)] = 1;
    });
    var stickyMaxAge = 3 * 60 * 1000;
    state.stickyPhotos = (state.stickyPhotos || []).filter(function (x) {
      if (!x || !x.image) return false;
      if (serverImgs[String(x.image)]) return false;
      // Just-saved photos bridge the gap until the server lists them; after that, the server wins
      // (so a photo the admin deleted does not stay on the phone).
      if (x._stickyAt && Date.now() - x._stickyAt > stickyMaxAge) return false;
      return true;
    });
    state.stickyPhotos.forEach(function (sticky) {
      if (out.some(function (x) { return String(x.image || '') === String(sticky.image || ''); })) return;
      out.push({
        id: sticky.id || ('sticky-' + sticky.image),
        project: sticky.project,
        freq: sticky.freq,
        task: sticky.task,
        date: sticky.date,
        period: sticky.period,
        image: sticky.image,
        source: sticky.source || 'camera'
      });
    });
    return out;
  }

  function compressPreview(file, source) {
    return new Promise(function (resolve) {
      if (!file) return resolve(null);
      var type = String(file.type || '').toLowerCase();
      var name = String(file.name || '').toLowerCase();
      var isJpeg = type === 'image/jpeg' || type === 'image/jpg' || /\.jpe?g$/.test(name);
      var isPng = type === 'image/png' || /\.png$/.test(name);
      var isWebp = type === 'image/webp' || /\.webp$/.test(name);
      var MAX = 1280;
      var QUALITY = 0.72;

      function asItem(blob) {
        if (!blob) return resolve(null);
        resolve({
          preview: URL.createObjectURL(blob),
          blob: blob,
          remote: null,
          source: normalizeSource(source),
          gps: state.lastGps ? Object.assign({}, state.lastGps) : null
        });
      }

      function fallbackOriginal() {
        if (isJpeg || isPng || isWebp) return asItem(file);
        resolve(null);
      }

      function drawToJpeg(src, w, h) {
        var s = Math.min(1, MAX / Math.max(w || 1, h || 1));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(w * s));
        c.height = Math.max(1, Math.round(h * s));
        try {
          c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
        } catch (e) {
          fallbackOriginal();
          return;
        }
        if (src && typeof src.close === 'function') {
          try { src.close(); } catch (e2) {}
        }
        c.toBlob(function (blob) {
          if (blob) asItem(blob);
          else fallbackOriginal();
        }, 'image/jpeg', QUALITY);
      }

      if (isJpeg && file.size < 450000) {
        asItem(file);
        return;
      }

      function loadViaImg() {
        var url = URL.createObjectURL(file);
        var img = new Image();
        img.onload = function () {
          URL.revokeObjectURL(url);
          drawToJpeg(img, img.naturalWidth || img.width, img.naturalHeight || img.height);
        };
        img.onerror = function () {
          URL.revokeObjectURL(url);
          fallbackOriginal();
        };
        img.src = url;
      }

      if (typeof createImageBitmap === 'function') {
        var opts = { imageOrientation: 'from-image' };
        createImageBitmap(file, opts).then(function (bmp) {
          drawToJpeg(bmp, bmp.width, bmp.height);
        }).catch(function () {
          createImageBitmap(file).then(function (bmp) {
            drawToJpeg(bmp, bmp.width, bmp.height);
          }).catch(loadViaImg);
        });
        return;
      }
      loadViaImg();
    });
  }

  async function uploadBlob(blob) {
    if (typeof empireUploadPhotoAsync === 'function') {
      return empireUploadPhotoAsync(blob, TASK_FOLDER);
    }
    return null;
  }

  function updateGpsChip() {
    var el = document.getElementById('cmGpsChip');
    if (!el) return;
    if (state.lastGps) {
      el.className = 'cm-chip ok';
      el.textContent = t('gpsOn');
    } else {
      el.className = 'cm-chip warn';
      el.textContent = t('gpsOff');
    }
  }

  function startGps() {
    if (!navigator.geolocation) return;
    var onPos = function (pos) {
      state.lastGps = {
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy
      };
      updateGpsChip();
      reportLiveGps(false);
    };
    var onErr = function () {
      state.lastGps = null;
      updateGpsChip();
    };
    navigator.geolocation.getCurrentPosition(onPos, onErr, { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 });
    if (state.gpsWatch != null) {
      try { navigator.geolocation.clearWatch(state.gpsWatch); } catch (e) {}
    }
    state.gpsWatch = navigator.geolocation.watchPosition(onPos, onErr, {
      enableHighAccuracy: true,
      timeout: 20000,
      maximumAge: 15000
    });
  }

  var _lastLiveGpsAt = 0;
  function reportLiveGps(force) {
    if (!state.lastGps || !empireGetToken()) return;
    var now = Date.now();
    if (!force && now - _lastLiveGpsAt < 45000) return;
    _lastLiveGpsAt = now;
    api({
      action: 'reportWorkerLocation',
      lat: state.lastGps.lat,
      lng: state.lastGps.lng,
      accuracy: state.lastGps.accuracy
    }).catch(function () {});
  }

  function localNotify(title, body) {
    try {
      if (!('Notification' in window)) return;
      if (Notification.permission === 'granted') {
        new Notification(title, { body: body, icon: 'icons/icon-192.png' });
      }
    } catch (e) {}
  }

  function maybeNotifyWeekUnlock(p, completedWeek) {
    if (completedWeek < 1 || completedWeek >= 4) return;
    var next = completedWeek + 1;
    var key = p + '|' + curMonth() + '|' + next;
    if (state.weekNotifySent[key]) return;
    state.weekNotifySent[key] = 1;
    try { localStorage.setItem('cm_week_notify_' + key, '1'); } catch (e) {}
    localNotify(t('weekUnlockedPush', { n: next }), PROJECT_NAMES[p] || p);
    api({
      action: 'notifyCleaningWeekUnlock',
      week: next,
      project: p
    }).catch(function () {});
  }

  function checkWeekCompletionAfterSave(p) {
    for (var w = 1; w <= 4; w++) {
      if (dailyComplete(p, w) && (w >= 4 || weekAccessible(p, w + 1))) maybeNotifyWeekUnlock(p, w);
    }
  }

  async function enqueueOffline(p, freq, task, period, date, items) {
    var id = 'oq-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
    var blobs = [];
    var imageDataUrls = [];
    var remoteUrls = [];
    var photoGps = [];
    var photoSources = [];
    for (var i = 0; i < items.length; i++) {
      photoGps.push(items[i].gps || null);
      photoSources.push(normalizeSource(items[i].source));
      if (items[i].remote) {
        remoteUrls.push(items[i].remote);
      } else if (items[i].blob) {
        blobs.push(items[i].blob);
      } else if (items[i].preview && String(items[i].preview).indexOf('data:') === 0) {
        imageDataUrls.push(items[i].preview);
      }
    }
    var record = {
      id: id,
      type: 'cleaning_task_photos',
      createdAt: Date.now(),
      project: p,
      freq: freq,
      task: task,
      date: date,
      period: period,
      blobs: blobs,
      imageDataUrls: imageDataUrls,
      remoteUrls: remoteUrls,
      photoGps: photoGps,
      photoSources: photoSources
    };
    try {
      await empireOfflineQueuePut(record);
    } catch (ePut) {
      record.blobs = [];
      for (var j = 0; j < blobs.length; j++) {
        if (blobs[j] && typeof empireOfflineBlobToDataUrl === 'function') {
          imageDataUrls.push(await empireOfflineBlobToDataUrl(blobs[j]));
        }
      }
      record.imageDataUrls = imageDataUrls;
      await empireOfflineQueuePut(record);
    }
    items.forEach(function (it, idx) {
      state.photos.push({
        id: 'offline-' + id + '-' + idx,
        project: p,
        freq: freq,
        task: task,
        date: date,
        period: period,
        image: it.preview || it.remote,
        source: normalizeSource(it.source),
        _offline: true,
        _queueId: id
      });
    });
    await refreshOfflineBanner();
  }

  function isCleaningQueueItem(r) {
    if (!r) return false;
    if (r.type === 'cleaning_task_photos') return true;
    if (r.type) return false;
    var hasImgs = (r.imageDataUrls && r.imageDataUrls.length) ||
      (r.remoteUrls && r.remoteUrls.length) ||
      (r.blobs && r.blobs.length);
    return !!(r.project && hasImgs);
  }

  function isSyncableQueueItem(r) {
    return isCleaningQueueItem(r) && !r.unreadable && !r.overLimit && r.dailyBlockedDay !== iraqToday();
  }

  function remapQueueTask(item) {
    var freq = String((item && item.freq) || '').toLowerCase();
    var task = String((item && item.task) || '').trim();
    if (freq === 'extra' || task.toLowerCase() === 'extra') {
      return { freq: 'extra', task: EXTRA_TASK };
    }
    return { freq: freq || 'daily', task: task };
  }

  function previewFromQueuePart(part) {
    if (!part) return '';
    if (typeof part === 'string') return part;
    try { return URL.createObjectURL(part); } catch (e) { return ''; }
  }

  async function restoreOfflinePlaceholders() {
    if (typeof empireOfflineQueueAll !== 'function') return;
    var rows = await empireOfflineQueueAll();
    var serverImgs = {};
    state.photos.forEach(function (x) {
      if (x && x.image && !x._offline) serverImgs[String(x.image)] = 1;
    });
    for (var qi = 0; qi < rows.length; qi++) {
      var item = rows[qi];
      if (!isCleaningQueueItem(item)) continue;
      var remotes = item.remoteUrls || [];
      var datas = item.imageDataUrls || [];
      var blobs = item.blobs || [];
      if (remotes.length && remotes.every(function (u) { return serverImgs[String(u)]; }) &&
          !datas.length && !blobs.length) {
        try { await empireOfflineQueueDelete(item.id); } catch (eDel) {}
        continue;
      }
      if (state.photos.some(function (x) { return x._queueId === item.id; })) continue;
      var idx = 0;
      function pushPlaceholder(image, sourceIdx) {
        if (!image) return;
        state.photos.push({
          id: 'offline-' + item.id + '-' + idx,
          project: item.project,
          freq: item.freq,
          task: item.task,
          date: item.date,
          period: item.period,
          image: image,
          source: normalizeSource((item.photoSources || [])[sourceIdx] || (item.photoSources || [])[idx]),
          _offline: true,
          _queueId: item.id
        });
        idx++;
      }
      blobs.forEach(function (blob, bi) {
        pushPlaceholder(previewFromQueuePart(blob), remotes.length + bi);
      });
      datas.forEach(function (dataUrl, di) {
        var s = String(dataUrl || '');
        if (s.indexOf('http') === 0) {
          if (!serverImgs[s]) pushPlaceholder(s, remotes.length + blobs.length + di);
          return;
        }
        pushPlaceholder(s, remotes.length + blobs.length + di);
      });
      remotes.forEach(function (url) {
        if (!url || serverImgs[String(url)]) return;
        pushPlaceholder(url, idx);
      });
    }
  }

  async function cleaningQueueCount() {
    if (typeof empireOfflineQueueAll !== 'function') return 0;
    try {
      var rows = await empireOfflineQueueAll();
      return (rows || []).filter(isSyncableQueueItem).length;
    } catch (e) {
      return 0;
    }
  }

  async function refreshOfflineBanner() {
    var bar = document.getElementById('cmOfflineBanner');
    if (!bar) return;
    var n = await cleaningQueueCount();
    if (!n && !state.syncing) {
      bar.style.display = 'none';
      bar.innerHTML = '';
      return;
    }
    bar.style.display = 'flex';
    var label = state.syncing ? t('syncing') : t('sync');
    var waiting = n ? t('offlineWaiting', { count: n }) : t('syncing');
    bar.innerHTML = '<span>' + waiting + '</span>' +
      '<button type="button" class="cm-btn" id="cmSyncBtn" style="padding:8px 12px;font-size:12px;"' +
      (state.syncing ? ' disabled' : '') + '>' + label + '</button>';
    var btn = document.getElementById('cmSyncBtn');
    if (btn) {
      btn.onclick = function () { syncOffline(false); };
    }
  }

  async function persistQueueProgress(item, remoteUrls, leftoverBlobs, leftoverDataUrls) {
    item.remoteUrls = remoteUrls || [];
    item.blobs = leftoverBlobs || [];
    item.imageDataUrls = leftoverDataUrls || [];
    await empireOfflineQueuePut(item);
  }

  async function syncOneQueueItem(item) {
    var mapped = remapQueueTask(item);
    var remoteUrls = [];
    var photoSources = item.photoSources || [];
    var photoGps = item.photoGps || [];
    var seen = {};
    (item.remoteUrls || []).forEach(function (u) {
      u = String(u || '');
      if (!u || seen[u]) return;
      if (u.indexOf('http') !== 0) return;
      seen[u] = 1;
      remoteUrls.push(u);
    });

    var leftoverData = [];
    var toUpload = [];
    var blobs = item.blobs || [];
    var i;
    for (i = 0; i < blobs.length; i++) {
      if (blobs[i]) toUpload.push(blobs[i]);
    }
    var dataUrls = item.imageDataUrls || [];
    for (i = 0; i < dataUrls.length; i++) {
      var s = String(dataUrls[i] || '');
      if (!s) continue;
      if (s.indexOf('http://') === 0 || s.indexOf('https://') === 0) {
        if (!seen[s]) {
          seen[s] = 1;
          remoteUrls.push(s);
        }
        continue;
      }
      var blob = typeof empireOfflineDataUrlToBlob === 'function' ? empireOfflineDataUrlToBlob(s) : null;
      if (blob) toUpload.push(blob);
      else leftoverData.push(s);
    }

    if (toUpload.length) {
      var results = await Promise.all(toUpload.map(function (b) {
        return uploadBlob(b).then(function (url) { return url || null; }).catch(function () { return null; });
      }));
      var leftoverBlobs = [];
      results.forEach(function (url, ri) {
        if (url && !seen[url]) {
          seen[url] = 1;
          remoteUrls.push(url);
        } else if (!url) {
          leftoverBlobs.push(toUpload[ri]);
        }
      });
    } else {
      var leftoverBlobs = [];
    }

    try {
      await persistQueueProgress(item, remoteUrls, leftoverBlobs, leftoverData);
    } catch (ePersist) {}

    if (!remoteUrls.length) {
      if (leftoverData.length && !leftoverBlobs.length) {
        item.unreadable = true;
        try { await empireOfflineQueuePut(item); } catch (eU) {}
        throw new Error(t('syncOldUnreadable'));
      }
      throw new Error((typeof _lastEmpireUploadError === 'string' && _lastEmpireUploadError) || t('photoFailed'));
    }

    var cap = mapped.freq === 'extra' ? EXTRA_PHOTOS : MAX_PHOTOS;
    if (oneADayApplies(mapped.freq === 'extra' ? { extra: true } : null)) cap = 1;
    var send = remoteUrls.slice(0, cap);
    var batch = await apiWrite({
      action: 'addTaskPhotos',
      project: item.project,
      freq: mapped.freq,
      task: mapped.task,
      date: item.date,
      period: item.period,
      offlineQueued: true,
      images: send,
      photoGps: photoGps,
      photoSources: photoSources
    });
    if (batch && batch.ok === false) {
      var err = new Error(batch.message || batch.error || 'save failed');
      err.code = batch.error;
      if (batch.error === 'photo_limit') {
        item.overLimit = true;
        try { await empireOfflineQueuePut(item); } catch (eOL) {}
      }
      if (batch.error === 'week_locked') {
        // The week closed (or has not started) by the server clock: stop retrying this queued photo.
        item.overLimit = true;
        try { await empireOfflineQueuePut(item); } catch (eWL) {}
      }
      if (batch.error === 'daily_limit') {
        // Today's photo for this task is already saved: keep it queued and try again tomorrow.
        item.dailyBlockedDay = iraqToday();
        err.message = t('dailyPhotoDone');
        try { await empireOfflineQueuePut(item); } catch (eDL) {}
      }
      throw err;
    }
    var batchItems = (batch && batch.items) || [];
    var kept = batchItems.filter(function (x) { return x && !x.dailyLimit && (x.skipped || x.image || x.id); });
    if (!kept.length && send.length) throw new Error(batch && batch.message ? batch.message : 'Save failed');
    rememberStickyPhotos(send.map(function (u, idx) {
      var row = batchItems[idx] || {};
      if (row.dailyLimit) return null;
      return {
        createdAt: new Date(nowMs()).toISOString(),
        id: row.id || ('tmp-' + Date.now() + '-' + idx),
        project: item.project,
        freq: mapped.freq,
        task: mapped.task,
        date: item.date,
        period: item.period,
        image: row.image || u,
        source: row.source || photoSources[idx] || 'camera'
      };
    }));
    state.photos = state.photos.filter(function (x) { return x._queueId !== item.id; });
    leftoverData.forEach(function (dataUrl, di) {
      state.photos.push({
        id: 'offline-' + item.id + '-old-' + di,
        project: item.project,
        freq: item.freq,
        task: item.task,
        date: item.date,
        period: item.period,
        image: dataUrl,
        _offline: true,
        _queueId: item.id
      });
    });
    leftoverBlobs.forEach(function (blob, bi) {
      state.photos.push({
        id: 'offline-' + item.id + '-blob-' + bi,
        project: item.project,
        freq: item.freq,
        task: item.task,
        date: item.date,
        period: item.period,
        image: previewFromQueuePart(blob),
        _offline: true,
        _queueId: item.id
      });
    });
    if (leftoverBlobs.length || leftoverData.length) {
      item.unreadable = leftoverData.length && !leftoverBlobs.length;
      try { await persistQueueProgress(item, [], leftoverBlobs, leftoverData); } catch (eL) {}
    } else {
      await empireOfflineQueueDelete(item.id);
    }
    checkWeekCompletionAfterSave(item.project);
  }

  async function syncOffline(silent) {
    if (state.saving) {
      _wantSyncAfterSave = true;
      return;
    }
    if (state.syncing) {
      if (_syncStartedAt && (Date.now() - _syncStartedAt > SYNC_STUCK_MS)) {
        state.syncing = false;
      } else {
        await refreshOfflineBanner();
        return;
      }
    }
    if (!navigator.onLine) {
      if (!silent) alert(t('noConnection'));
      return;
    }
    if (typeof empireOfflineQueueAll !== 'function') {
      if (!silent) alert(t('syncFailedGeneric'));
      return;
    }
    state.syncing = true;
    _syncStartedAt = Date.now();
    await refreshOfflineBanner();
    var synced = 0;
    var failed = 0;
    var lastErr = '';
    try {
      var rows = await empireOfflineQueueAll();
      var items = (rows || []).filter(isSyncableQueueItem);
      items.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
      for (var qi = 0; qi < items.length; qi++) {
        try {
          await syncOneQueueItem(items[qi]);
          synced++;
        } catch (e) {
          failed++;
          lastErr = (e && e.message) ? e.message : String(e);
          console.warn('offline sync failed', e);
        }
      }
    } catch (eAll) {
      lastErr = (eAll && eAll.message) ? eAll.message : String(eAll);
      if (!failed && !synced) failed = 1;
    } finally {
      state.syncing = false;
      _syncStartedAt = 0;
    }
    if (synced) {
      try { await loadPhotos(true); } catch (eLoad) {}
      localNotify(t('synced', { count: synced }), '');
    }
    await refreshOfflineBanner();
    if (state.project) renderTasks();
    if (!silent) {
      if (synced && !failed) alert(t('synced', { count: synced }));
      else if (synced && failed) alert(t('syncPartial', { ok: synced, fail: failed }));
      else if (failed) alert(t('syncFailed', { count: failed }) + (lastErr ? ('\n' + lastErr) : ''));
    }
  }

  async function confirmSave(p, gi, ti) {
    var g = taskGroup(p, gi);
    if (!g || !g.tasks || !g.tasks[ti]) return;
    var key = pendingKey(p, gi, ti);
    var items = ensurePending(key);
    if (!items.length || state.saving) return;
    var task = g.extra ? EXTRA_TASK : g.tasks[ti];
    var freq = g.daily ? 'daily' : (g.extra ? 'extra' : (g.freq || 'weekly'));
    var wk = selectedWeek(p);
    if (weekScoped(g) && !weekWritable(wk)) {
      alert(t('weekClosed', { n: wk }));
      renderTasks();
      return;
    }
    var period = weekScoped(g) ? (curMonth() + '#' + wk) : curMonth();
    var date = todayStr();
    var btn = document.querySelector('[data-confirm="' + key + '"]');
    if (btn) { btn.disabled = true; btn.textContent = t('saving'); }
    state.saving = true;

    if (!navigator.onLine) {
      try {
        await enqueueOffline(p, freq, task, period, date, items);
        delete state.pending[key];
        renderTasks();
        alert(t('savedOffline'));
      } catch (e) {
        alert(e.message || String(e));
      }
      state.saving = false;
      if (btn) { btn.disabled = false; btn.textContent = t('confirmSave'); }
      if (_wantSyncAfterSave) { _wantSyncAfterSave = false; syncOffline(true); }
      return;
    }

    var serverSaved = false;
    try {
      var cap = photoLimit(g);
      var uploadJobs = items.map(function (it) {
        return (async function () {
          var url = it.remote;
          if (!url) {
            url = await uploadBlob(it.blob);
            if (!url) {
              var why = (typeof _lastEmpireUploadError === 'string' && _lastEmpireUploadError) ? _lastEmpireUploadError : '';
              throw new Error(why || t('photoFailed'));
            }
            it.remote = url;
          }
          return {
            url: url,
            gps: it.gps || state.lastGps || null,
            source: normalizeSource(it.source)
          };
        })();
      });
      if (btn) btn.textContent = t('uploading');
      var uploaded = await Promise.all(uploadJobs);
      var remoteUrls = [];
      var photoGps = [];
      var photoSources = [];
      var seenUrl = {};
      uploaded.forEach(function (u) {
        if (!u || !u.url || seenUrl[u.url]) return;
        seenUrl[u.url] = 1;
        remoteUrls.push(u.url);
        photoGps.push(u.gps);
        photoSources.push(u.source);
      });
      if (!remoteUrls.length) throw new Error('No photos');
      if (oneADayApplies(g)) cap = 1;
      if (remoteUrls.length > cap) {
        remoteUrls = remoteUrls.slice(0, cap);
        photoGps = photoGps.slice(0, cap);
        photoSources = photoSources.slice(0, cap);
      }
      var batch = await apiWrite({
        action: 'addTaskPhotos',
        project: p,
        freq: freq,
        task: task,
        date: date,
        period: period,
        images: remoteUrls,
        photoGps: photoGps,
        photoSources: photoSources
      });
      if (batch && batch.ok === false) {
        var saveErr = new Error(batch.error === 'daily_limit' ? t('dailyPhotoDone') : (batch.message || batch.error || 'Save failed'));
        saveErr.code = batch.error;
        throw saveErr;
      }
      var batchItems = (batch && batch.items) || [];
      var kept = batchItems.filter(function (x) { return x && !x.dailyLimit && (x.skipped || x.image || x.id); });
      if (!kept.length) throw new Error(batch && batch.message ? batch.message : 'Save failed');
      serverSaved = true;
      var stickyRows = remoteUrls.map(function (u, idx) {
        var row = (batch && batch.items && batch.items[idx]) || {};
        if (row.dailyLimit) return null;
        return {
          id: row.id || ('tmp-' + Date.now() + '-' + idx),
          project: p,
          freq: freq,
          task: task,
          date: date,
          period: period,
          image: row.image || u,
          source: row.source || photoSources[idx] || 'camera',
          createdAt: new Date(nowMs()).toISOString()
        };
      }).filter(Boolean);
      rememberStickyPhotos(stickyRows);
      stickyRows.forEach(function (row) {
        if (!state.photos.some(function (x) { return String(x.image || '') === String(row.image || ''); })) {
          state.photos.push(row);
        }
      });
      writeLocalPhotos(state.photos);
      items.forEach(function (it) {
        if (it.preview && String(it.preview).indexOf('blob:') === 0) {
          try { URL.revokeObjectURL(it.preview); } catch (e) {}
        }
      });
      delete state.pending[key];
      checkWeekCompletionAfterSave(p);
      state.photos = dedupePhotoList(state.photos);
      renderTasks();
      state.saving = false;
      setTimeout(function () { loadPhotos(true); }, 800);
      renderTasks();
    } catch (e) {
      if (!serverSaved) {
        if (e && (e.code === 'photo_limit' || e.code === 'daily_limit' || e.code === 'week_locked')) {
          alert(e.message || String(e));
        } else {
          try {
            await enqueueOffline(p, freq, task, period, date, items);
            delete state.pending[key];
            renderTasks();
            alert(t('savedOffline'));
          } catch (err) {
            alert(e.message || String(e));
          }
        }
      } else {
        delete state.pending[key];
        try { setTimeout(function () { loadPhotos(true); }, 800); } catch (e2) {}
        renderTasks();
      }
    } finally {
      state.saving = false;
      if (btn) { btn.disabled = false; btn.textContent = t('confirmSave'); }
      if (_wantSyncAfterSave) { _wantSyncAfterSave = false; syncOffline(true); }
    }
  }

  async function onPhotoFiles(p, gi, ti, files, source) {
    endPhotoPick();
    if (!files || !files.length) return;
    var g = taskGroup(p, gi);
    if (!g || !g.tasks || !g.tasks[ti]) return;
    var key = pendingKey(p, gi, ti);
    var list = ensurePending(key);
    var existing = photosFor(p, g, g.tasks[ti], selectedWeek(p)).length;
    var cap = photoLimit(g);
    var room = roomNow(p, g, g.tasks[ti], existing, list.length);
    if (room <= 0) {
      if (oneADayApplies(g) && cap - existing - list.length > 0) alert(t('dailyPhotoDone'));
      else alert(t('photoMax', { max: cap }));
      return;
    }
    var arr = Array.prototype.slice.call(files, 0, room);
    var failed = 0;
    for (var i = 0; i < arr.length; i++) {
      var item = await compressPreview(arr[i], source);
      if (item) list.push(item);
      else failed++;
    }
    if (failed) alert(t('photoFailed'));
    renderTasks();
    if (list.length) confirmSave(p, gi, ti);
  }

  function sourceBadgeHtml(source) {
    if (normalizeSource(source) === 'gallery') {
      return '<span class="photo-source-badge photo-source-gallery">' + t('sourceUploaded') + '</span>';
    }
    return '<span class="photo-source-badge photo-source-camera">' + t('sourceTaken') + '</span>';
  }

  function photoInputId(kind, p, gi, ti, slot) {
    return 'cm' + kind + '-' + p + '-' + gi + '-' + ti + '-' + slot;
  }

  function openPhotoPicker(p, gi, ti) {
    beginPhotoPick();
    var slot = pendingSlot(p, gi);
    var cam = document.getElementById(photoInputId('Cam', p, gi, ti, slot));
    var gal = document.getElementById(photoInputId('Gal', p, gi, ti, slot));
    if (typeof empireWorkerShowPhotoChoice === 'function') {
      empireWorkerShowPhotoChoice({
        title: t('addPhoto'),
        onCamera: function () {
          if (typeof empireWorkerClickFileInput === 'function') empireWorkerClickFileInput(cam);
          else if (cam) cam.click();
        },
        onGallery: function () {
          if (typeof empireWorkerClickFileInput === 'function') empireWorkerClickFileInput(gal);
          else if (gal) gal.click();
        }
      });
      return;
    }
    if (cam) cam.click();
  }

  function removePending(p, gi, ti, idx) {
    var key = pendingKey(p, gi, ti);
    var list = ensurePending(key);
    var it = list[idx];
    if (it && it.preview && String(it.preview).indexOf('blob:') === 0) {
      try { URL.revokeObjectURL(it.preview); } catch (e) {}
    }
    list.splice(idx, 1);
    renderTasks();
  }

  function openModal(src) {
    var m = document.getElementById('cmModal');
    var img = document.getElementById('cmModalImg');
    if (!m || !img) return;
    img.src = src;
    m.classList.add('show');
  }

  function closeModal() {
    var m = document.getElementById('cmModal');
    if (m) m.classList.remove('show');
  }

  function renderProjects() {
    var host = document.getElementById('cmProjects');
    if (!host) return;
    var list = userProjects();
    if (!list.length) {
      host.innerHTML = '<div class="cm-empty">' + t('noProjects') + '</div>';
      return;
    }
    host.innerHTML = list.map(function (p) {
      var dg = dailyGroup(p);
      var wk = selectedWeek(p);
      var done = dg ? dailyCovered(p, wk) : 0;
      var total = dg ? dg.tasks.length : 0;
      var active = state.project === p ? ' active' : '';
      return '<button type="button" class="cm-project-btn' + active + '" data-project="' + p + '">' +
        '<strong>' + (PROJECT_NAMES[p] || p) + '</strong>' +
        '<span>' + t('progress') + ': ' + t('weekProgress', { done: done, total: total }) + ' · ' + t('week', { n: wk }) + '</span>' +
        '</button>';
    }).join('');
    host.querySelectorAll('[data-project]').forEach(function (btn) {
      btn.onclick = function () {
        state.project = btn.getAttribute('data-project');
        state.view = 'tasks';
        state.tab = 'tasks';
        renderAll();
      };
    });
  }

  function renderTaskCard(p, gi, ti) {
    var g = taskGroup(p, gi);
    if (!g || !g.tasks || !g.tasks[ti]) return '';
    var task = g.tasks[ti];
    var wk = selectedWeek(p);
    var saved = photosFor(p, g, task, wk);
    var slot = pendingSlot(p, gi);
    var key = pendingKey(p, gi, ti, slot);
    var pending = ensurePending(key);
    var done = saved.length > 0;
    var offlineOnly = done && saved.every(function (x) {
      return !!x._offline || String(x.id || '').indexOf('offline-') === 0 || String(x.id || '').indexOf('sticky-') === 0;
    });
    var cap = photoLimit(g);
    var html = '<div class="cm-task" data-project="' + p + '" data-gi="' + gi + '" data-ti="' + ti + '" data-slot="' + slot + '">' +
      '<div class="cm-task-top">' +
        '<div>' + (g.extra
          ? ('<div class="cm-task-meta">' + (done
              ? (offlineOnly ? ('⏳ ' + t('photosCount', { count: saved.length }) + ' · sync') : t('photosCount', { count: saved.length }))
              : t('noPhotosYet')) + ' · ' + t('weekProgress', { done: saved.length, total: cap }) + '</div>')
          : ('<div class="cm-task-title">' + taskLabel(task) + '</div>' +
            '<div class="cm-task-meta">' + (done
              ? (offlineOnly ? ('⏳ ' + t('photosCount', { count: saved.length }) + ' · sync') : t('photosCount', { count: saved.length }))
              : t('noPhotosYet')) + '</div>')) + '</div>' +
        '<div class="cm-done-dot' + (done ? ' on' : '') + (offlineOnly ? ' pending' : '') + '"></div>' +
      '</div>';
    if (saved.length || pending.length) {
      html += '<div class="cm-thumbs">';
      saved.forEach(function (ph) {
        html += '<div class="cm-thumb"><img src="' + ph.image + '" alt="" data-open="' + encodeURIComponent(ph.image) + '">' +
          sourceBadgeHtml(ph.source) + '</div>';
      });
      pending.forEach(function (it, idx) {
        html += '<div class="cm-thumb"><img src="' + it.preview + '" alt="">' +
          sourceBadgeHtml(it.source) +
          '<button type="button" data-rm="' + key + '" data-idx="' + idx + '" aria-label="' + t('removePhoto') + '">×</button></div>';
      });
      html += '</div>';
    }
    var daily = oneADayApplies(g);
    var room = roomNow(p, g, task, saved.length, pending.length);
    var weekClosed = weekScoped(g) && !weekWritable(wk);
    var lockedToday = !weekClosed && daily && !pending.length && saved.length < cap && room <= 0;
    html += '<div class="cm-actions">';
    if (room > 0 && !weekClosed) {
      var camId = photoInputId('Cam', p, gi, ti, slot);
      var galId = photoInputId('Gal', p, gi, ti, slot);
      html += '<button type="button" class="cm-btn cm-btn-soft" data-addphoto="' + key + '">' + t('addPhoto') + '</button>';
      html += '<input id="' + camId + '" class="cm-file" type="file" accept="image/*" capture="environment" data-cam="' + key + '" data-source="camera">';
      html += '<input id="' + galId + '" class="cm-file" type="file" accept="image/*" data-cam="' + key + '" data-source="gallery"' + (daily ? '' : ' multiple') + '>';
    }
    if (pending.length && !weekClosed) {
      html += '<button type="button" class="cm-btn" data-confirm=""' + key + '">' + t('confirmSave') + '</button>';
    }
    html += '</div>';
    if (weekClosed) html += '<div class="cm-task-meta cm-daily-lock">🔒 ' + t('weekClosed', { n: wk }) + '</div>';
    if (lockedToday) html += '<div class="cm-task-meta cm-daily-lock">🔒 ' + t('dailyPhotoDone') + '</div>';
    html += '<div class="cm-task-meta">' + (daily ? t('onePhotoPerDay', { max: cap }) : t('cameraOrUpload', { max: cap })) + '</div></div>';
    return html;
  }

  function renderTasks() {
    var host = document.getElementById('cmTaskPane');
    if (!host) return;
    var p = state.project;
    if (!p || !TASK_MAP[p]) {
      host.innerHTML = '<div class="cm-empty">' + t('myProjects') + '</div>';
      return;
    }
    var dg = dailyGroup(p);
    var wk = selectedWeek(p);
    var html = '<div class="cm-card"><button type="button" class="cm-btn cm-btn-ghost" id="cmBackProjects">' + t('back') + '</button>' +
      '<h2 style="margin:12px 0 4px;font-size:1.15rem;">' + (PROJECT_NAMES[p] || p) + '</h2>' +
      '<p class="cm-hint">' + t('taskDoneHint') + '</p>' +
      '<p class="cm-hint">' + t('billingMonth') + ': ' + reportPeriodLabel(curMonth()) + '</p>';

    html += '<div class="cm-week-row">';
    for (var w = 1; w <= 4; w++) {
      var acc = weekAccessible(p, w);
      var sel = wk === w;
      var cnt = dg ? dailyCovered(p, w) : 0;
      var total = dg ? dg.tasks.length : 0;
      html += '<button type="button" class="cm-week' + (sel ? ' active' : '') + (acc ? '' : ' locked') + '" data-week="' + w + '"' + (acc ? '' : ' disabled') + '>' +
        (acc ? '' : '🔒 ') + t('week', { n: w }) + ' ' + t('weekProgress', { done: cnt, total: total }) +
        '</button>';
    }
    html += '</div>';
    if (dg && dailyComplete(p, wk)) {
      html += '<p class="cm-hint" style="color:var(--cm-ok);">' + t('weekComplete') + '</p>';
      if (wk < 4 && !weekOpenByDate(wk + 1) && weekWritable(wk)) {
        html += '<p class="cm-hint">🔒 ' + t('weekOpensOn', { n: wk + 1, date: weekStartDate(wk + 1) }) + '</p>';
      }
    }

    (TASK_MAP[p].groups || []).forEach(function (g, gi) {
      if (g.daily) {
        html += '<h3 style="margin:16px 0 8px;font-size:0.95rem;">' + t('dailyTasks') + ' — ' + t('week', { n: wk }) + '</h3>';
        g.tasks.forEach(function (_task, ti) { html += renderTaskCard(p, gi, ti); });
      } else {
        html += '<h3 style="margin:16px 0 8px;font-size:0.95rem;">' + groupLabel(g) +
          (g.extra ? (' — ' + t('week', { n: wk })) : '') + '</h3>';
        g.tasks.forEach(function (_task, ti) { html += renderTaskCard(p, gi, ti); });
      }
    });
    html += '</div>';
    host.innerHTML = html;

    var back = document.getElementById('cmBackProjects');
    if (back) back.onclick = function () { state.project = null; state.view = 'projects'; renderAll(); };

    host.querySelectorAll('[data-week]').forEach(function (btn) {
      btn.onclick = function () {
        var w = Number(btn.getAttribute('data-week'));
        if (!weekAccessible(p, w)) return;
        state.week[p] = w;
        renderTasks();
      };
    });
    host.querySelectorAll('[data-addphoto]').forEach(function (btn) {
      btn.onclick = function () {
        var pk = parsePendingKey(btn.getAttribute('data-addphoto'));
        openPhotoPicker(pk.p, pk.gi, pk.ti);
      };
    });
    host.querySelectorAll('[data-cam]').forEach(function (inp) {
      inp.onchange = function () {
        var pk = parsePendingKey(inp.getAttribute('data-cam'));
        onPhotoFiles(pk.p, pk.gi, pk.ti, inp.files, inp.getAttribute('data-source') || 'camera');
        inp.value = '';
      };
    });
    host.querySelectorAll('[data-confirm]').forEach(function (btn) {
      btn.onclick = function () {
        var pk = parsePendingKey(btn.getAttribute('data-confirm'));
        confirmSave(pk.p, pk.gi, pk.ti);
      };
    });
    host.querySelectorAll('[data-rm]').forEach(function (btn) {
      btn.onclick = function () {
        var pk = parsePendingKey(btn.getAttribute('data-rm'));
        removePending(pk.p, pk.gi, pk.ti, Number(btn.getAttribute('data-idx')));
      };
    });
    host.querySelectorAll('[data-open]').forEach(function (img) {
      img.onclick = function () { openModal(decodeURIComponent(img.getAttribute('data-open'))); };
    });
  }

  function nonDailyCovered(p, g) {
    if (!g || !g.tasks) return 0;
    return g.tasks.filter(function (task) { return photosFor(p, g, task, 1).length > 0; }).length;
  }

  function renderAnalytics() {
    var host = document.getElementById('cmAnalytics');
    if (!host) return;
    var list = userProjects();
    var html = '<div class="cm-card"><h2 style="margin:0 0 10px;font-size:1.1rem;">' + t('analytics') + ' — ' + curMonth() + '</h2>';
    if (!list.length) {
      html += '<div class="cm-empty">' + t('noProjects') + '</div></div>';
      host.innerHTML = html;
      return;
    }
    list.forEach(function (p) {
      var dg = dailyGroup(p);
      html += '<div style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--cm-border);">' +
        '<strong>' + (PROJECT_NAMES[p] || p) + '</strong>';
      for (var w = 1; w <= 4; w++) {
        var done = dg ? dailyCovered(p, w) : 0;
        var total = dg ? dg.tasks.length : 0;
        html += '<div class="cm-task-meta">' + t('week', { n: w }) + ': ' + t('weekProgress', { done: done, total: total }) +
          (weekAccessible(p, w) ? '' : ' 🔒') + '</div>';
      }
      (TASK_MAP[p].groups || []).forEach(function (g) {
        if (g.daily) return;
        if (g.extra) {
          for (var ew = 1; ew <= 4; ew++) {
            var eCnt = photosFor(p, g, EXTRA_TASK, ew).length;
            html += '<div class="cm-task-meta">' + t('extraTasks') + ' · ' + t('week', { n: ew }) + ': ' +
              t('weekProgress', { done: eCnt, total: EXTRA_PHOTOS }) + '</div>';
          }
          return;
        }
        var nDone = nonDailyCovered(p, g);
        html += '<div class="cm-task-meta">' + groupLabel(g) + ': ' +
          t('weekProgress', { done: nDone, total: g.tasks.length }) + '</div>';
      });
      html += '</div>';
    });
    html += '</div>';
    host.innerHTML = html;
  }

  function renderMonthlyTaskRow(p, g, task, wk) {
    var ph = photosFor(p, g, task, wk);
    var html = '<div class="cm-task">';
    if (!g.extra) {
      html += '<div class="cm-task-title">' + taskLabel(task) +
        (g.daily ? (' <span class="cm-task-meta">· ' + t('week', { n: wk }) + '</span>') : '') +
        '</div>';
    }
    html += '<div class="cm-task-meta">' + (ph.length ? t('photosCount', { count: ph.length }) : t('noPhotosYet')) + '</div>';
    if (ph.length) {
      html += '<div class="cm-thumbs">';
      ph.forEach(function (x) {
        html += '<div class="cm-thumb"><img src="' + x.image + '" data-open="' + encodeURIComponent(x.image) + '" alt="">' +
          sourceBadgeHtml(x.source) + '</div>';
      });
      html += '</div>';
    }
    html += '</div>';
    return html;
  }

  function renderMonthly() {
    var host = document.getElementById('cmMonthly');
    if (!host) return;
    var list = userProjects();
    var html = '<div class="cm-card"><h2 style="margin:0 0 10px;font-size:1.1rem;">' + t('monthly') + ' — ' + curMonth() + '</h2>';
    if (!list.length) {
      html += '<div class="cm-empty">' + t('noProjects') + '</div></div>';
      host.innerHTML = html;
      return;
    }
    list.forEach(function (p) {
      var groups = TASK_MAP[p].groups || [];
      html += '<h3 style="margin:14px 0 8px;">' + (PROJECT_NAMES[p] || p) + '</h3>';
      groups.forEach(function (g) {
        html += '<div class="cm-task-meta" style="margin-bottom:6px;font-weight:600;">' +
          groupLabel(g) + '</div>';
        if (weekScoped(g)) {
          for (var w = 1; w <= 4; w++) {
            html += '<div class="cm-task-meta" style="margin:8px 0 4px;">' + t('week', { n: w }) +
              ' — ' + t('weekProgress', { done: g.daily ? dailyCovered(p, w) : photosFor(p, g, g.tasks[0], w).length, total: g.daily ? g.tasks.length : (g.extra ? EXTRA_PHOTOS : g.tasks.length) }) + '</div>';
            g.tasks.forEach(function (task) {
              html += renderMonthlyTaskRow(p, g, task, w);
            });
          }
        } else {
          g.tasks.forEach(function (task) {
            html += renderMonthlyTaskRow(p, g, task, 1);
          });
        }
      });
    });
    html += '</div>';
    host.innerHTML = html;
    host.querySelectorAll('[data-open]').forEach(function (img) {
      img.onclick = function () { openModal(decodeURIComponent(img.getAttribute('data-open'))); };
    });
  }

  function renderAll() {
    var userEl = document.getElementById('cmUserLabel');
    if (userEl) userEl.textContent = (empireGetUser() || '') + ' · ' + t('appSub');

    document.querySelectorAll('.cm-tab').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === state.tab);
    });

    var proj = document.getElementById('cmProjectsWrap');
    var tasks = document.getElementById('cmTasksWrap');
    var analytics = document.getElementById('cmAnalyticsWrap');
    var monthly = document.getElementById('cmMonthlyWrap');
    if (proj) proj.style.display = state.tab === 'tasks' && !state.project ? '' : 'none';
    if (tasks) tasks.style.display = state.tab === 'tasks' && state.project ? '' : 'none';
    if (analytics) analytics.style.display = state.tab === 'analytics' ? '' : 'none';
    if (monthly) monthly.style.display = state.tab === 'monthly' ? '' : 'none';

    if (state.tab === 'tasks') {
      if (state.project) renderTasks();
      else renderProjects();
    } else if (state.tab === 'analytics') renderAnalytics();
    else if (state.tab === 'monthly') renderMonthly();

    updateGpsChip();
    refreshOfflineBanner();
  }

  function setupPush() {
    var chip = document.getElementById('cmPushChip');
    var btn = document.getElementById('cmPushBtn');
    function markReady() {
      if (chip) { chip.className = 'cm-chip ok'; chip.textContent = t('pushReady'); chip.style.display = ''; }
      if (btn) btn.style.display = 'none';
    }
    function markNeed() {
      if (chip) { chip.className = 'cm-chip warn'; chip.textContent = t('pushHint'); chip.style.display = ''; }
      if (btn) btn.style.display = '';
    }
    try {
      if (localStorage.getItem('empire_push_ok_' + String(empireGetUser() || '').toLowerCase()) === '1') {
        markReady();
        return;
      }
    } catch (e) {}
    markNeed();
    if (!btn) return;
    btn.onclick = function () {
      enableCleaningPush().then(markReady).catch(function () { alert(t('pushHint')); });
    };
  }

  function enableCleaningPush() {
    if (typeof FIREBASE_CONFIG === 'undefined' || !FIREBASE_CONFIG.apiKey) {
      return Promise.reject(new Error('Firebase not configured'));
    }
    if (!('Notification' in window)) return Promise.reject(new Error('No Notification API'));
    return Notification.requestPermission().then(function (perm) {
      if (perm !== 'granted') throw new Error('denied');
      if (typeof firebase === 'undefined') throw new Error('firebase missing');
      return navigator.serviceWorker.register('./firebase-messaging-sw.js', { scope: './', updateViaCache: 'none' })
        .then(function () { return navigator.serviceWorker.ready; })
        .then(function (reg) {
          if (!firebase.apps || !firebase.apps.length) firebase.initializeApp(FIREBASE_CONFIG);
          return firebase.messaging().getToken({ vapidKey: FIREBASE_VAPID_KEY, serviceWorkerRegistration: reg });
        })
        .then(function (fcmToken) {
          return api({
            action: 'saveWorkerPushToken',
            username: empireGetUser(),
            fcmToken: fcmToken,
            platform: 'web-fcm'
          }).then(function (d) {
            if (d && (d.ok || d.success)) {
              try { localStorage.setItem('empire_push_ok_' + String(empireGetUser() || '').toLowerCase(), '1'); } catch (e) {}
              scheduleDailyLocalReminder();
              return true;
            }
            throw new Error((d && d.message) || 'save failed');
          });
        });
    });
  }

  function scheduleDailyLocalReminder() {
    try {
      var key = 'cm_daily_' + todayStr() + '_' + String(empireGetUser() || '').toLowerCase();
      if (localStorage.getItem(key) === '1') return;
      if (Notification.permission === 'granted') {
        // Soft daily nudge when app opens in the morning hours
        var h = new Date().getHours();
        if (h >= 7 && h <= 11) {
          localNotify(t('appTitle'), "Don't forget today's cleaning tasks.");
          localStorage.setItem(key, '1');
        }
      }
    } catch (e) {}
  }

  function canUseCleaningMobile(d) {
    // Dedicated supervisor page: any successful login stays in.
    return !!(d && (d.ok || d.success) && d.token);
  }

  /* Corridor Penalties button: only for accounts with "Report problems" ticked. Access is read again from the
     server, so it shows without a new login after the admin ticks it. */
  function setupCorridorBtn() {
    var btn = document.getElementById('cmCorridorBtn');
    if (!btn) return;
    function draw() { btn.style.display = empireModuleLevel('corridor_report') === 'write' ? 'block' : 'none'; }
    draw();
    fetchJSONRetry({ action: 'getPerms', token: empireGetToken() }, 1, 20000, { skipAuthLogout: true }).then(function (d) {
      if (!d || !d.ok || !d.moduleAccess) return;
      empireAuthSet('moduleAccess', JSON.stringify(d.moduleAccess));
      draw();
    }).catch(function () {});
  }

  function enterApp() {
    document.body.classList.add('cleaning-supervisor-mode');
    showView('app');
    if (typeof cleaningSetLang === 'function') cleaningSetLang(cleaningGetLang());
    applyLangUi();
    setupPush();
    setupCorridorBtn();
    scheduleDailyLocalReminder();
    var cached = readLocalPhotos();
    state.photos = dedupePhotoList(mergeStickyIntoPhotos(cached));
    if (cached.length) renderAll();
    // No signal: photos still waiting to upload must show on their task right away,
    // not only after the server answers.
    restoreOfflinePlaceholders().catch(function () {}).then(function () {
      state.photos = dedupePhotoList(state.photos);
      if (state.photos.length) renderAll();
      return loadPhotos(true);
    }).then(function () { syncOffline(true); });
    startPhotosAutoSync();
    setTimeout(function () { startGps(); }, 2500);
    if (typeof empireApplySectionNav === 'function') empireApplySectionNav();
  }

  function handleLogin(e) {
    if (e) {
      if (e.preventDefault) e.preventDefault();
      if (e.stopPropagation) e.stopPropagation();
    }
    var msg = document.getElementById('cmLoginMsg');
    var btn = document.getElementById('cmLoginBtn');
    var userEl = document.getElementById('cmUsername');
    var passEl = document.getElementById('cmPassword');
    var username = userEl ? String(userEl.value || '').replace(/\s+/g, '').toLowerCase() : '';
    var password = passEl ? String(passEl.value || '') : '';
    if (!username || !password) {
      setMsg(msg, 'Enter username and password.', true);
      return false;
    }
    if (btn) btn.disabled = true;
    setMsg(msg, t('signingIn'), false);
    empireLogin({
      username: username,
      password: password,
      dept: 'cleaning',
      messageEl: msg
    }).then(function (d) {
      if (!canUseCleaningMobile(d)) {
        setMsg(msg, t('notSupervisor') + ' (role: ' + String((d && d.role) || 'none') + ')', true);
        if (btn) btn.disabled = false;
        return;
      }
      empireSetSession(username, d);
      empireClearLegacyKeys();
      if (typeof empireAuthSet === 'function') {
        empireAuthSet('role', 'cleaning_supervisor');
        if (d.perms) empireAuthSet('perms', JSON.stringify(d.perms));
      }
      state.loginGraceUntil = Date.now() + 15000;
      state.photoLoadTries = 0;
      enterApp();
      if (btn) btn.disabled = false;
    }).catch(function (err) {
      if (btn) btn.disabled = false;
      setMsg(msg, '❌ ' + ((err && err.message) || 'Login failed'), true);
    });
    return false;
  }

  function boot() {
    bootTheme();
    if (typeof cleaningSetLang === 'function') cleaningSetLang(cleaningGetLang());
    empireMigrateSession();

    var btn = document.getElementById('cmLoginBtn');
    if (btn) btn.onclick = function (ev) { handleLogin(ev); return false; };
    var passEl = document.getElementById('cmPassword');
    if (passEl) {
      passEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          handleLogin(ev);
        }
      });
    }
    var userEl = document.getElementById('cmUsername');
    if (userEl) {
      userEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          var p = document.getElementById('cmPassword');
          if (p) p.focus();
        }
      });
    }
    var langBtn = document.getElementById('cmLangBtn');
    if (langBtn) langBtn.onclick = toggleLang;
    var langBtn2 = document.getElementById('cmLangBtn2');
    if (langBtn2) langBtn2.onclick = toggleLang;
    var themeBtn = document.getElementById('cmThemeBtn');
    if (themeBtn) themeBtn.onclick = toggleTheme;
    var logoutBtn = document.getElementById('cmLogoutBtn');
    if (logoutBtn) {
      logoutBtn.onclick = function () {
        empireAuthWorkerLogout({
          beforeLogout: function () {
            if (state.gpsWatch != null) {
              try { navigator.geolocation.clearWatch(state.gpsWatch); } catch (e) {}
            }
          },
          redirect: 'cleaning-mobile.html',
          reload: false
        });
      };
    }
    var refreshBtn = document.getElementById('cmRefreshBtn');
    if (refreshBtn) refreshBtn.onclick = function () {
      loadPhotos(true);
      syncOffline(false);
      reportLiveGps(true);
    };
    document.querySelectorAll('.cm-tab').forEach(function (tabBtn) {
      tabBtn.onclick = function () {
        state.tab = tabBtn.getAttribute('data-tab');
        if (state.tab !== 'tasks') state.project = null;
        renderAll();
      };
    });
    var modal = document.getElementById('cmModal');
    if (modal) modal.onclick = closeModal;

    window.addEventListener('online', function () { syncOffline(true); });

    // Dedicated page: any existing token stays logged in (no role gate that sends you back).
    if (empireGetToken()) {
      if (typeof empireAuthSet === 'function') empireAuthSet('role', 'cleaning_supervisor');
      state.loginGraceUntil = Date.now() + 15000;
      enterApp();
      return;
    }
    showView('login');
    applyLangUi();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
