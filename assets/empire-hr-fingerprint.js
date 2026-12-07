/* Fingerprint tab (HR department) — 2026-11-30, calendar version.
 * Looks like the Leave calendar: one person, one month, one box per day.
 * The box shows the first punch. Green = in by 08:15. Red = after 08:15 (late).
 * 2026-12-07: some line managers' teams start earlier (HR_FP_LATE_BY_MANAGER). Marwan Deyab Saeed (100195):
 *   his direct team = in by 08:00, 08:01 is late. Marwan himself and everyone else stay at 08:15.
 * Amber = the machine has one punch only that day. Grey = no fingerprint.
 * Who sees whom is decided by empire-api getHrFingerprint:
 *   HR / admin = everyone (also IDs not on the Employees list), line manager = self + own staff, employee = self.
 * This file builds the whole tab itself, so the locked hr-leave.html only holds the empty section. */

var HR_FP_LATE_AFTER = 8 * 60 + 15; // 08:15 — later than this is late
/* Line manager code -> late time (minutes after midnight) for that manager's direct team.
 * Who is in the team comes from the HR Employees list (line manager field), sent by getHrFingerprint. */
var HR_FP_LATE_BY_MANAGER = { '100195': 8 * 60 }; // Marwan Deyab Saeed — team in by 08:00
function hrFpLateAfter_(p) {
  var m = p && p.managerCode ? String(p.managerCode) : '';
  return Object.prototype.hasOwnProperty.call(HR_FP_LATE_BY_MANAGER, m) ? HR_FP_LATE_BY_MANAGER[m] : HR_FP_LATE_AFTER;
}
function hrFpClock_(min) { return hrFpPad_(Math.floor(min / 60)) + ':' + hrFpPad_(min % 60); }
var HR_FP_COLORS = { ok: '#1f9e5a', late: '#d9534f', one: '#f0ad4e', none: '#f4f6fb', leave: '#2a7de1' };
var HR_FP_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var HR_FP_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

var _hrFp = { loaded: false, loading: false, month: '', months: [], people: [], view: '', message: '', code: '', day: '', search: '' };

function hrFpEsc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function hrFpPad_(n) { return (n < 10 ? '0' : '') + n; }
function hrFpMin_(t) {
  var m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function hrFpHours_(min) {
  min = Math.round(Number(min) || 0);
  return Math.floor(min / 60) + 'h ' + hrFpPad_(min % 60) + 'm';
}
function hrFpMonthLabel_(ym) {
  var m = /^(\d{4})-(\d{2})$/.exec(String(ym || ''));
  return m ? HR_FP_MONTHS[Number(m[2]) - 1] + ' ' + m[1] : String(ym || '');
}
function hrFpNiceDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return String(iso || '');
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return HR_FP_DAYS[d.getDay()] + ' ' + Number(m[3]) + ' ' + HR_FP_MONTHS[Number(m[2]) - 1].slice(0, 3) + ' ' + m[1];
}

/* d = [date, weekday, firstPunch, lastPunch, minutes] */
function hrFpKind_(d, lateAfter) {
  if (!d) return 'none';
  if (d[2] && d[2] === d[3]) return 'one';
  var first = hrFpMin_(d[2]);
  if (first == null) return 'none';
  return first > (lateAfter == null ? HR_FP_LATE_AFTER : lateAfter) ? 'late' : 'ok';
}

/* ---------- leave days (blue) ---------- */
/* 2026-11-30: approved leave papers come from getHrLeaveCalendar (same as the Leave calendar).
 * Whole day off and no punch = blue. Leave AND a punch the same day (e.g. 2 hours leave) = half blue,
 * half the punch colour. Hourly / half-day leave without a punch = half blue, half grey.
 * Deductions (lateness, F.P. not complete, whole-month spans) are not days off and are skipped. */
var _hrFpLeave = {}; // code -> { loading, papers: [] }

function hrFpLeaveDates_(p) {
  var out = [];
  var s = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.start || '');
  if (!s) return out;
  var e = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.end || '') || s;
  var d = new Date(Number(s[1]), Number(s[2]) - 1, Number(s[3]));
  var end = new Date(Number(e[1]), Number(e[2]) - 1, Number(e[3]));
  if (end < d) end = d;
  for (var g = 0; d <= end && g < 400; g++) {
    out.push(d.getFullYear() + '-' + hrFpPad_(d.getMonth() + 1) + '-' + hrFpPad_(d.getDate()));
    d.setDate(d.getDate() + 1);
  }
  return out;
}
function hrFpIsDeduction_(p, span) {
  var txt = String(p.daysText || '') + ' ' + String(p.other || '');
  if (p.type === 'Lateness') return true;
  if (/lateness|\blate\b|deduct|f\.?\s?p\b|not compl/i.test(txt)) return true;
  var days = Math.max(1, Math.ceil(Number(p.days) || 0));
  return span >= 7 && span > days * 2;
}
function hrFpLeaveLabel_(p) {
  var t = p.type === 'Other' && p.other ? 'Other (' + p.other + ')' : (p.type || 'Leave');
  return t + (p.daysText ? ' — ' + p.daysText : '') + (p.num ? ' #' + p.num : '');
}
/* date -> { partial: bool, papers: [] } for one person */
function hrFpLeaveMap_(code) {
  var c = _hrFpLeave[code];
  var map = {};
  if (!c || !c.papers) return map;
  c.papers.forEach(function (p) {
    var dates = hrFpLeaveDates_(p);
    if (!dates.length || hrFpIsDeduction_(p, dates.length)) return;
    var txt = String(p.daysText || '').toLowerCase();
    var partial = dates.length === 1 && (/hour|\bhrs?\b|^\s*\d+(\.\d+)?\s*h\b|half/.test(txt) || (Number(p.days) > 0 && Number(p.days) < 1));
    dates.forEach(function (d) {
      var cell = map[d] = map[d] || { partial: true, papers: [] };
      cell.papers.push(p);
      if (!partial) cell.partial = false;
    });
  });
  return map;
}
function hrFpLoadLeave_(code) {
  if (!code || _hrFpLeave[code]) return;
  _hrFpLeave[code] = { loading: true, papers: [] };
  fetchJSONRetry({ action: 'getHrLeaveCalendar', token: hrToken_(), code: code }, 1, 30000).then(function (d) {
    var ok = d && d.ok !== false && d.person && d.person.code === code;
    _hrFpLeave[code] = { loading: false, papers: ok && Array.isArray(d.papers) ? d.papers : [] };
  }).catch(function () {
    _hrFpLeave[code] = { loading: false, papers: [] };
  }).then(function () {
    if (_hrFp.code === code && _hrAttMode === 'fp') hrRenderFingerprint_();
  });
}

function hrFpPerson_() {
  for (var i = 0; i < _hrFp.people.length; i++) if (_hrFp.people[i].code === _hrFp.code) return _hrFp.people[i];
  return null;
}

/* ---------- load ---------- */
function hrFpLoad_(month) {
  if (_hrFp.loading) return;
  _hrFp.loading = true;
  hrRenderFingerprint_();
  fetchJSONRetry({ action: 'getHrFingerprint', token: hrToken_(), month: month || '' }, 1, 60000).then(function (d) {
    if (!d || d.ok === false) {
      var m = (d && (d.message || d.error)) || 'Could not load fingerprint.';
      if (/unknown action/i.test(m)) m = 'The server is not updated yet (empire-api deploy needed).';
      throw new Error(m);
    }
    _hrFp.loaded = true;
    _hrFp.month = d.month || '';
    _hrFp.months = Array.isArray(d.months) ? d.months : [];
    _hrFp.view = d.view || '';
    _hrFp.message = d.message || '';
    var people = Array.isArray(d.people) ? d.people : [];
    if (_hrFp.view === 'hr') {
      // HR list: Employees-list people by name, then IDs not in HR.
      people.sort(function (a, b) {
        if (a.onList !== b.onList) return a.onList ? -1 : 1;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
    }
    _hrFp.people = people;
    var keep = hrFpPerson_();
    if (!keep) {
      var mine = people.filter(function (p) { return p.mine; })[0];
      _hrFp.code = mine ? mine.code : (people[0] ? people[0].code : '');
    }
    _hrFp.day = '';
  }).catch(function (err) {
    _hrFp.loaded = true;
    _hrFp.people = [];
    _hrFp.message = err.message || 'Could not load fingerprint.';
  }).then(function () {
    _hrFp.loading = false;
    hrRenderFingerprint_();
  });
}

function hrFpRefresh_() {
  _hrFp.loaded = false;
  _hrFpLeave = {};
  hrFpLoad_(_hrFp.month);
}

/* ---------- draw ---------- */
function hrFpBtn_(primary, disabled) {
  return 'border:1px solid ' + (primary ? '#8d015d' : '#e6cddc') + ';background:' + (primary ? '#8d015d' : '#faf6f8') +
    ';color:' + (primary ? '#fff' : '#8d015d') + ';border-radius:50px;padding:6px 14px;font-weight:700;cursor:pointer;' +
    'box-shadow:none;transform:none;font-size:14px;' + (disabled ? 'opacity:.35;cursor:default;' : '');
}

/* ---------- Attendance page: Fingerprint | Leave calendar ---------- */
var _hrAttMode = (function () { try { return localStorage.getItem('hrAttMode') === 'leave' ? 'leave' : 'fp'; } catch (e) { return 'fp'; } })();

function hrAttSkeleton_() {
  var pane = document.getElementById('fingerprint');
  if (!pane) return null;
  if (!document.getElementById('hrAttFp')) {
    pane.innerHTML = '<div class="form-section" style="max-width:760px;">' +
      '<h2 style="margin:0 0 10px;">Attendance</h2>' +
      '<div id="hrAttSwitch" role="tablist" style="display:flex;gap:4px;padding:4px;border-radius:50px;background:#f3e8ef;margin-bottom:14px;"></div>' +
      '<div id="hrAttFp"></div><div id="hrAttCal"></div></div>';
  }
  var sw = document.getElementById('hrAttSwitch');
  var seg = function (mode, label) {
    var on = _hrAttMode === mode;
    return '<button type="button" role="tab" aria-selected="' + on + '" onclick="hrAttMode_(\'' + mode + '\')" style="all:unset;box-sizing:border-box;' +
      'flex:1;text-align:center;cursor:pointer;padding:9px 6px;border-radius:50px;font-weight:700;font-size:14px;' +
      (on ? 'background:#8d015d;color:#fff;' : 'color:#8d015d;') + '">' + label + '</button>';
  };
  sw.innerHTML = seg('fp', 'Fingerprint') + seg('leave', 'Leave calendar');
  document.getElementById('hrAttFp').style.display = _hrAttMode === 'fp' ? '' : 'none';
  document.getElementById('hrAttCal').style.display = _hrAttMode === 'leave' ? '' : 'none';
  return pane;
}

function hrAttMode_(mode) {
  if (mode === _hrAttMode) return;
  // keep the same person when switching
  if (_hrAttMode === 'leave' && typeof hrLeaveCalendarCode_ === 'function') {
    var c = hrLeaveCalendarCode_();
    if (c && _hrFp.people.some(function (x) { return x.code === c; })) { _hrFp.code = c; _hrFp.day = ''; }
  }
  _hrAttMode = mode;
  try { localStorage.setItem('hrAttMode', mode); } catch (e) {}
  hrRenderFingerprint_();
}

function hrRenderFingerprint_() {
  if (!hrAttSkeleton_()) return;
  if (_hrAttMode === 'leave') {
    var host = document.getElementById('hrAttCal');
    if (typeof hrShowLeaveCalendarIn_ === 'function') hrShowLeaveCalendarIn_(host, _hrFp.code);
    else host.innerHTML = '<p style="color:#5b6478;">Loading…</p>';
    return;
  }
  var pane = document.getElementById('hrAttFp');
  if (!_hrFp.loaded && !_hrFp.loading) { hrFpLoad_(''); return; }

  var h = '<div>';
  var p = hrFpPerson_();
  h += '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">' +
    '<h3 style="margin:0;flex:1;min-width:160px;font-size:18px;color:#185fa5;">Fingerprint</h3>' +
    '<button type="button" onclick="hrFpRefresh_()" style="' + hrFpBtn_(false) + '">Reload</button></div>';

  if (_hrFp.loading) {
    pane.innerHTML = h + '<p style="color:#5b6478;">Loading…</p></div>';
    return;
  }

  // employee picker (HR and line managers)
  if (_hrFp.people.length > 1) {
    var q = _hrFp.search.toLowerCase();
    var list = _hrFp.people.filter(function (x) {
      if (!q || x.code === _hrFp.code) return true;
      return [x.code, x.name, x.department].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    if (_hrFp.view === 'hr') {
      h += '<input type="search" placeholder="Search name or ID…" value="' + hrFpEsc_(_hrFp.search) + '" ' +
        'oninput="hrFpSearch_(this.value)" autocomplete="off" style="width:100%;box-sizing:border-box;height:38px;border:1px solid #d5d8e0;' +
        'border-radius:10px;padding:0 12px;font:inherit;font-size:14px;margin-bottom:8px;">';
    }
    h += '<select id="hrFpPick" onchange="hrFpPick_(this.value)" style="width:100%;height:40px;border:1px solid #d5d8e0;border-radius:10px;' +
      'padding:0 10px;font:inherit;font-size:15px;margin-bottom:12px;">' +
      list.map(function (x) {
        return '<option value="' + hrFpEsc_(x.code) + '"' + (x.code === _hrFp.code ? ' selected' : '') + '>' +
          hrFpEsc_((x.name || x.code) + (x.mine ? ' (me)' : '') + ' — ' + x.code + (x.onList ? '' : ' — not in HR')) + '</option>';
      }).join('') + '</select>';
  }

  if (!_hrFp.month) {
    pane.innerHTML = h + '<p style="color:#5b6478;">' + hrFpEsc_(_hrFp.message || 'No fingerprint has been imported yet.') + '</p></div>';
    return;
  }
  if (!p) {
    pane.innerHTML = h + '<p style="color:#a23a39;">' + hrFpEsc_(_hrFp.message || 'No employee found for this account.') + '</p></div>';
    return;
  }

  h += '<div style="font-size:16px;font-weight:700;">' + hrFpEsc_(p.name || p.code) +
    (!p.onList && _hrFp.view === 'hr' ? ' <span style="font-size:11px;padding:1px 8px;border-radius:10px;background:#fde68a;color:#78350f;vertical-align:middle;">Not in HR</span>' : '') + '</div>' +
    '<div style="color:#5b6478;font-size:13px;margin:2px 0 12px;">' + hrFpEsc_([p.code, p.job, p.department].filter(Boolean).join(' · ')) + '</div>';

  // month header
  var mi = _hrFp.months.indexOf(_hrFp.month); // months are newest first
  var older = mi >= 0 && mi < _hrFp.months.length - 1;
  var newer = mi > 0;
  h += '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">' +
    '<button type="button" aria-label="Previous month" onclick="hrFpMonthStep_(1)" ' + (older ? '' : 'disabled ') + 'style="' + hrFpBtn_(false, !older) + '">◀</button>' +
    '<strong style="font-size:16px;">' + hrFpEsc_(hrFpMonthLabel_(_hrFp.month)) + '</strong>' +
    '<button type="button" aria-label="Next month" onclick="hrFpMonthStep_(-1)" ' + (newer ? '' : 'disabled ') + 'style="' + hrFpBtn_(false, !newer) + '">▶</button></div>';

  // grid
  var byDate = {};
  (p.days || []).forEach(function (d) { byDate[d[0]] = d; });
  if (p.onList !== false) hrFpLoadLeave_(p.code);
  var leaveMap = hrFpLeaveMap_(p.code);
  var lateAfter = hrFpLateAfter_(p), lateClock = hrFpClock_(lateAfter);
  var leaveDays = 0;
  var ym = /^(\d{4})-(\d{2})$/.exec(_hrFp.month);
  var year = Number(ym[1]), month = Number(ym[2]) - 1;
  var first = new Date(year, month, 1).getDay();
  var count = new Date(year, month + 1, 0).getDate();
  var n = { ok: 0, late: 0, one: 0 }, minutes = 0, lateMin = 0;
  h += '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;">';
  HR_FP_DAYS.forEach(function (d) {
    h += '<div style="text-align:center;font-size:11px;font-weight:700;color:#8a90a0;padding:2px 0;">' + d + '</div>';
  });
  for (var i = 0; i < first; i++) h += '<div></div>';
  for (var day = 1; day <= count; day++) {
    var iso = year + '-' + hrFpPad_(month + 1) + '-' + hrFpPad_(day);
    var rec = byDate[iso];
    var kind = hrFpKind_(rec, lateAfter);
    if (kind !== 'none') n[kind]++;
    if (rec && kind !== 'one') minutes += Number(rec[4]) || 0;
    if (kind === 'late') lateMin += hrFpMin_(rec[2]) - lateAfter;
    var bg = HR_FP_COLORS[kind];
    var fg = kind === 'none' ? '#232a3d' : '#fff';
    var lv = leaveMap[iso];
    if (lv) {
      leaveDays++;
      if (kind === 'none' && !lv.partial) bg = HR_FP_COLORS.leave;
      else bg = 'linear-gradient(135deg,' + HR_FP_COLORS.leave + ' 50%,' + HR_FP_COLORS[kind] + ' 50%)';
      fg = '#fff';
    }
    var timeFg = lv && kind === 'none' ? '#232a3d' : fg;
    var sel = iso === _hrFp.day;
    h += '<button type="button" onclick="hrFpDay_(\'' + iso + '\')" style="all:unset;box-sizing:border-box;cursor:pointer;min-height:48px;' +
      'border-radius:10px;background:' + bg + ';color:' + fg + ';padding:4px 5px;display:flex;flex-direction:column;justify-content:space-between;' +
      (sel ? 'outline:3px solid #185fa5;outline-offset:-1px;' : '') + '">' +
      '<span style="font-size:13px;font-weight:700;line-height:1;">' + day + '</span>' +
      (rec && rec[2] ? '<span style="font-size:11px;font-weight:600;text-align:right;line-height:1;color:' + timeFg + ';">' + hrFpEsc_(rec[2]) + '</span>' : '') +
      '</button>';
  }
  h += '</div>';

  // legend
  var sq = function (c, bd) {
    return '<span style="width:12px;height:12px;border-radius:3px;background:' + c + ';border:1px solid ' + (bd || c) + ';display:inline-block;"></span>';
  };
  h += '<div style="display:flex;flex-wrap:wrap;gap:12px;margin:10px 0 2px;font-size:12px;color:#5b6478;">' +
    '<span style="display:inline-flex;align-items:center;gap:5px;">' + sq(HR_FP_COLORS.ok) + 'In by ' + lateClock + '</span>' +
    '<span style="display:inline-flex;align-items:center;gap:5px;">' + sq(HR_FP_COLORS.late) + 'Late (after ' + lateClock + ')</span>' +
    '<span style="display:inline-flex;align-items:center;gap:5px;">' + sq(HR_FP_COLORS.one) + 'One punch only</span>' +
    '<span style="display:inline-flex;align-items:center;gap:5px;">' + sq(HR_FP_COLORS.leave) + 'On leave</span>' +
    '<span style="display:inline-flex;align-items:center;gap:5px;">' + sq('linear-gradient(135deg,' + HR_FP_COLORS.leave + ' 50%,' + HR_FP_COLORS.ok + ' 50%)', HR_FP_COLORS.leave) + 'Leave + fingerprint</span>' +
    '<span style="display:inline-flex;align-items:center;gap:5px;">' + sq(HR_FP_COLORS.none, '#d5d8e0') + 'No fingerprint</span></div>';

  // chosen day
  if (_hrFp.day) {
    var r = byDate[_hrFp.day];
    var k = hrFpKind_(r, lateAfter);
    h += '<div style="border:1px solid #ead7e3;background:#f3e8ef;border-radius:14px;padding:10px 12px;margin-top:12px;">' +
      '<strong>' + hrFpEsc_(hrFpNiceDate_(_hrFp.day)) + '</strong>';
    var lvd = leaveMap[_hrFp.day];
    if (lvd) {
      h += lvd.papers.map(function (x) {
        return '<div style="color:' + HR_FP_COLORS.leave + ';margin-top:4px;font-weight:600;">On leave: ' + hrFpEsc_(hrFpLeaveLabel_(x)) + '</div>';
      }).join('');
    }
    if (!r) {
      h += '<div style="color:#5b6478;margin-top:4px;">No fingerprint this day.</div>';
    } else {
      h += '<div style="display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:6px;">' +
        '<span>In: <strong style="color:' + (k === 'late' ? HR_FP_COLORS.late : k === 'ok' ? HR_FP_COLORS.ok : '#232a3d') + ';">' + hrFpEsc_(r[2] || '—') + '</strong>' +
        (k === 'late' ? ' <span style="color:' + HR_FP_COLORS.late + ';">(' + (hrFpMin_(r[2]) - lateAfter) + ' min late)</span>' : '') + '</span>' +
        '<span>Out: <strong>' + (k === 'one' ? '—' : hrFpEsc_(r[3] || '—')) + '</strong></span>' +
        '<span>Hours: <strong>' + (k === 'one' ? '—' : hrFpHours_(r[4])) + '</strong></span></div>' +
        (k === 'one' ? '<div style="color:#b26a00;margin-top:4px;">One punch only (' + hrFpEsc_(r[2]) + ') — the other punch is missing.</div>' : '');
    }
    h += '</div>';
  } else {
    h += '<p style="color:#8a90a0;font-size:12px;margin:8px 0 0;">Tap a day to see in, out and hours.</p>';
  }

  // month totals
  var tile = function (num, lbl, c) {
    return '<div style="flex:1 1 90px;border:1px solid #efe8ed;border-radius:10px;padding:8px 10px;">' +
      '<div style="font-size:18px;font-weight:800;' + (c ? 'color:' + c + ';' : '') + '">' + num + '</div>' +
      '<div style="font-size:12px;color:#5b6478;">' + lbl + '</div></div>';
  };
  h += '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">' +
    tile(n.ok, 'On time', HR_FP_COLORS.ok) +
    tile(n.late, 'Late' + (lateMin ? ' (' + lateMin + ' min)' : ''), HR_FP_COLORS.late) +
    tile(n.one, 'One punch only', '#b26a00') +
    tile(leaveDays, 'Leave days', HR_FP_COLORS.leave) +
    tile(hrFpHours_(minutes), 'Total hours') + '</div>';

  h += '</div>';
  pane.innerHTML = h;
}

/* ---------- actions ---------- */
function hrFpPick_(code) {
  _hrFp.code = code;
  _hrFp.day = '';
  hrRenderFingerprint_();
}
function hrFpSearch_(v) {
  _hrFp.search = v;
  var q = String(v || '').toLowerCase();
  // jump to the first match so the calendar follows the search
  if (q) {
    var hit = _hrFp.people.filter(function (x) {
      return [x.code, x.name, x.department].join(' ').toLowerCase().indexOf(q) !== -1;
    })[0];
    if (hit) { _hrFp.code = hit.code; _hrFp.day = ''; }
  }
  hrRenderFingerprint_();
  var box = document.querySelector('#fingerprint input[type=search]');
  if (box) { box.focus(); try { box.setSelectionRange(box.value.length, box.value.length); } catch (e) {} }
}
function hrFpDay_(iso) {
  _hrFp.day = _hrFp.day === iso ? '' : iso;
  hrRenderFingerprint_();
}
function hrFpMonthStep_(step) {
  var i = _hrFp.months.indexOf(_hrFp.month) + step;
  if (i < 0 || i >= _hrFp.months.length) return;
  _hrFp.loaded = false;
  hrFpLoad_(_hrFp.months[i]);
}

/* One menu button "Attendance" (this tab). The calendar's own "Leave calendar" button stays only for
 * people who cannot open Attendance (e.g. a director with no line/employee role). */
function hrAttSyncNav_() {
  var att = document.getElementById('tabBtnFingerprint');
  if (att) {
    var lbl = att.querySelector('.lbl');
    if (lbl && lbl.textContent !== 'Attendance') lbl.textContent = 'Attendance';
  }
  var cal = document.getElementById('tabBtnLeaveCal');
  if (cal && att) {
    var attOn = att.style.display !== 'none';
    var want = attOn ? 'none' : '';
    if (cal.style.display !== want) cal.style.display = want;
  }
}
setInterval(hrAttSyncNav_, 1000);
hrAttSyncNav_();
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hrAttSyncNav_);
else hrAttSyncNav_();

/* Phone menu (body.hr-field-nav): Refresh moves from the bottom bar to the top-right of the header,
 * across from the logo. On the computer layout it stays in the side menu. */
(function hrHeadRefreshStyle_() {
  if (document.getElementById('hrHeadRefreshStyle')) return;
  var s = document.createElement('style');
  s.id = 'hrHeadRefreshStyle';
  s.textContent =
    'body.hr-field-nav .sidebar-top{display:flex;align-items:center;justify-content:space-between;gap:10px}' +
    '.sidebar-top .hr-head-refresh{all:unset;box-sizing:border-box;cursor:pointer;width:44px;height:44px;border-radius:50%;' +
    'display:inline-flex;align-items:center;justify-content:center;border:1px solid #e6cddc;background:#faf6f8;color:#8d015d;flex:none}' +
    '.sidebar-top .hr-head-refresh:active{background:#f3e8ef}' +
    '.sidebar-top .hr-head-refresh .lbl{display:none !important}' +
    '.sidebar-top .hr-head-refresh .nav-icon{display:inline-flex;margin:0}' +
    '.sidebar-top .hr-head-refresh svg{width:22px;height:22px}' +
    '.sidebar-top .hr-head-refresh .spinning svg{animation:hrHeadSpin .8s linear infinite;transform-origin:50% 50%}' +
    '@keyframes hrHeadSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}';
  document.head.appendChild(s);
})();

function hrHeadRefreshSync_() {
  var icon = document.getElementById('navRefreshIcon');
  var btn = icon && icon.closest('button');
  var top = document.querySelector('.sidebar-top');
  var home = document.getElementById('hrSettingsWrap');
  if (!btn || !top || !home) return;
  var phone = document.body.classList.contains('hr-field-nav');
  if (phone && btn.parentNode !== top) {
    btn.classList.add('hr-head-refresh');
    btn.setAttribute('aria-label', 'Refresh');
    top.appendChild(btn);
  } else if (!phone && btn.parentNode !== home) {
    btn.classList.remove('hr-head-refresh');
    home.insertBefore(btn, home.firstChild);
  }
  hrDockEven_(phone);
}

/* Phone bottom bar: the CSS gives each group a fixed share (menu 3, sub-menu 2, Settings 2), so Settings
 * alone took a wide space. Give every group a share equal to its visible buttons, so all buttons are equal. */
function hrDockEven_(phone) {
  var dock = document.querySelector('.hr-mobile-dock');
  if (!dock) return;
  var shown = function (el) { return el.getClientRects().length > 0 && getComputedStyle(el).display !== 'none'; };
  var weigh = function (el) {
    if (el.tagName === 'BUTTON') return shown(el) ? 1 : 0;
    var n = 0;
    for (var i = 0; i < el.children.length; i++) {
      var c = el.children[i];
      var w = weigh(c);
      if (c.tagName !== 'BUTTON') {
        var g = phone ? String(w) : '', b = phone ? '0%' : '';
        if (c.style.flexGrow !== g) c.style.flexGrow = g;
        if (c.style.flexBasis !== b) c.style.flexBasis = b;
      }
      n += w;
    }
    return n;
  };
  if (phone || dock.__even) { weigh(dock); dock.__even = phone; }
}
setInterval(hrHeadRefreshSync_, 1000);
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', hrHeadRefreshSync_);
else hrHeadRefreshSync_();

/* 2026-12-01: the old menu (Leave calendar button, Refresh in the bottom bar, uneven spaces) showed for
 * about a second on open, because the fixes above only ran once a second. Now they also run the moment
 * the menu or the page layout changes (before the screen is drawn). The 1-second timers stay as a backup. */
(function hrNavWatch_() {
  var busy = false;
  var run = function () {
    if (busy) return;
    busy = true;
    try { hrAttSyncNav_(); hrHeadRefreshSync_(); } catch (e) {}
    busy = false;
  };
  var start = function () {
    run();
    if (typeof MutationObserver !== 'function') return;
    var mo = new MutationObserver(function () { run(); mo.takeRecords(); });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    var side = document.querySelector('.sidebar');
    if (side) mo.observe(side, { attributes: true, attributeFilter: ['style', 'class', 'hidden'], childList: true, subtree: true });
    var main = document.getElementById('mainContainer');
    if (main) mo.observe(main, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
