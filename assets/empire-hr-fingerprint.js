/* Fingerprint tab (HR department) — 2026-11-30
 * HR / admin: everyone for the month, plus fingerprint IDs that are not on the Employees list.
 * Line manager: own fingerprint and the people assigned to them. Employee: own fingerprint only.
 * Data comes from empire-api getHrFingerprint (table hr_fingerprint). Read only. */

var _hrFp = { loaded: false, loading: false, month: '', months: [], people: [], view: '', message: '', open: {} };

(function hrFpStyle_() {
  if (document.getElementById('hrFpStyle')) return;
  var s = document.createElement('style');
  s.id = 'hrFpStyle';
  s.textContent =
    '.hr-fp-row{cursor:pointer}' +
    '.hr-fp-row:hover td{background:rgba(141,1,93,.06)}' +
    '.hr-fp-row .hr-fp-arrow{display:inline-block;width:1em;transition:transform .15s}' +
    '.hr-fp-row.open .hr-fp-arrow{transform:rotate(90deg)}' +
    '.hr-fp-days{margin:6px 0 14px}' +
    '@media screen and (max-width:840px){' +
    '.hr-list-table tr.hr-fp-detail{border:0;padding:0;background:none;margin-top:-4px}' +
    '.hr-list-table tr.hr-fp-detail>td{display:block;padding:0}' +
    '.hr-list-table tr.hr-fp-detail>td::before{display:none}' +
    '.hr-fp-days .hr-list-table tr{margin-bottom:8px}' +
    '}' +
    '.hr-fp-one{color:#b45309;font-weight:600}' +
    '.hr-fp-off{opacity:.75}' +
    '.hr-fp-tag{display:inline-block;font-size:11px;padding:1px 7px;border-radius:10px;background:#fde68a;color:#78350f;margin-left:6px;vertical-align:middle}' +
    '.hr-fp-me{display:inline-block;font-size:11px;padding:1px 7px;border-radius:10px;background:#8d015d;color:#fff;margin-left:6px;vertical-align:middle}' +
    '.hr-fp-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px;margin:8px 0 14px}' +
    '.hr-fp-card{border:1px solid rgba(127,127,127,.25);border-radius:10px;padding:10px 12px}' +
    '.hr-fp-card b{display:block;font-size:20px}' +
    '.hr-fp-card span{font-size:12px;opacity:.75}';
  document.head.appendChild(s);
})();

function hrFpEsc_(s) {
  return typeof hrEsc_ === 'function' ? hrEsc_(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function hrFpHours_(min) {
  min = Math.round(Number(min) || 0);
  var h = Math.floor(min / 60), m = min % 60;
  return h + ':' + (m < 10 ? '0' : '') + m;
}

function hrFpMonthLabel_(ym) {
  var m = String(ym || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return ym || '';
  var names = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return names[Number(m[2]) - 1] + ' ' + m[1];
}

function hrFpDate_(iso) {
  var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] : iso;
}

function hrFpAvgTime_(list) {
  var t = list.filter(Boolean).map(function (s) { var p = s.split(':'); return Number(p[0]) * 60 + Number(p[1]); });
  if (!t.length) return '—';
  var a = Math.round(t.reduce(function (x, y) { return x + y; }, 0) / t.length);
  var h = Math.floor(a / 60), m = a % 60;
  return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
}

/* days: [date, weekday, firstPunch, lastPunch, minutes] */
function hrFpStats_(p) {
  var days = p.days || [];
  var one = days.filter(function (d) { return d[2] && d[2] === d[3]; });
  var full = days.filter(function (d) { return !(d[2] && d[2] === d[3]); });
  return {
    days: days.length,
    one: one.length,
    minutes: days.reduce(function (s, d) { return s + (Number(d[4]) || 0); }, 0),
    avgIn: hrFpAvgTime_(full.map(function (d) { return d[2]; })),
    avgOut: hrFpAvgTime_(full.map(function (d) { return d[3]; }))
  };
}

function hrFpLoad_(month) {
  var host = document.getElementById('hrFpHost');
  if (_hrFp.loading) return;
  _hrFp.loading = true;
  if (host) host.innerHTML = '<p>Loading…</p>';
  fetchJSONRetry({ action: 'getHrFingerprint', token: hrToken_(), month: month || '' }, 1, 60000).then(function (d) {
    if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Could not load fingerprint.');
    _hrFp.loaded = true;
    _hrFp.month = d.month || '';
    _hrFp.months = Array.isArray(d.months) ? d.months : [];
    _hrFp.people = Array.isArray(d.people) ? d.people : [];
    _hrFp.view = d.view || '';
    _hrFp.message = d.message || '';
    _hrFp.open = {};
    if (_hrFp.view !== 'hr') {
      _hrFp.people.forEach(function (p) { if (p.mine) _hrFp.open[p.code] = true; });
    }
    hrFpFillFilters_();
  }).catch(function (err) {
    if (host) host.innerHTML = '<p>' + hrFpEsc_(err.message || 'Could not load fingerprint.') + '</p>';
  }).then(function () {
    _hrFp.loading = false;
    if (_hrFp.loaded) hrRenderFingerprint_();
  });
}

function hrFpFillFilters_() {
  var ms = document.getElementById('hrFpMonth');
  if (ms) {
    ms.innerHTML = _hrFp.months.length
      ? _hrFp.months.map(function (m) { return '<option value="' + hrFpEsc_(m) + '"' + (m === _hrFp.month ? ' selected' : '') + '>' + hrFpEsc_(hrFpMonthLabel_(m)) + '</option>'; }).join('')
      : '<option value="">—</option>';
  }
  var isHr = _hrFp.view === 'hr';
  ['hrFpDeptWrap', 'hrFpShowWrap'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.style.display = isHr ? '' : 'none';
  });
  var ds = document.getElementById('hrFpDept');
  if (ds) {
    var keep = ds.value;
    var seen = {};
    _hrFp.people.forEach(function (p) { if (p.department) seen[p.department] = 1; });
    ds.innerHTML = '<option value="">All departments</option>' + Object.keys(seen).sort().map(function (d) {
      return '<option value="' + hrFpEsc_(d) + '">' + hrFpEsc_(d) + '</option>';
    }).join('');
    ds.value = seen[keep] ? keep : '';
  }
}

function hrFpChangeMonth_() {
  hrFpLoad_(hrVal_('hrFpMonth'));
}

function hrFpToggle_(code) {
  _hrFp.open[code] = !_hrFp.open[code];
  hrRenderFingerprint_();
}

function hrRenderFingerprint_() {
  var host = document.getElementById('hrFpHost');
  var summary = document.getElementById('hrFpSummary');
  if (!host) return;
  if (!_hrFp.loaded) { hrFpLoad_(''); return; }
  var isHr = _hrFp.view === 'hr';
  var q = hrVal_('hrFpSearch').toLowerCase();
  var dept = isHr ? hrVal_('hrFpDept') : '';
  var show = isHr ? (hrVal_('hrFpShow') || 'list') : 'all';
  var rows = _hrFp.people.filter(function (p) {
    if (show === 'list' && !p.onList) return false;
    if (show === 'aside' && p.onList) return false;
    if (dept && p.department !== dept) return false;
    if (!q) return true;
    return [p.code, p.name, p.job, p.department, p.section].join(' ').toLowerCase().indexOf(q) !== -1;
  });
  var aside = _hrFp.people.filter(function (p) { return !p.onList; }).length;
  if (summary) {
    summary.textContent = hrFpMonthLabel_(_hrFp.month) + ' — ' + rows.length + ' employee' + (rows.length === 1 ? '' : 's') +
      (isHr && aside ? ' · ' + aside + ' ID' + (aside === 1 ? '' : 's') + ' not in HR' : '');
  }
  if (!_hrFp.month) {
    host.innerHTML = '<p>No fingerprint has been imported yet.</p>';
    return;
  }
  if (!rows.length) {
    host.innerHTML = '<p>' + hrFpEsc_(_hrFp.message || 'No fingerprint for this selection.') + '</p>';
    return;
  }
  var h = '';
  var me = !isHr ? rows.filter(function (p) { return p.mine; })[0] : null;
  if (me) {
    var st = hrFpStats_(me);
    h += '<div class="hr-fp-cards">' +
      '<div class="hr-fp-card"><b>' + st.days + '</b><span>Days with fingerprint</span></div>' +
      '<div class="hr-fp-card"><b>' + hrFpHours_(st.minutes) + '</b><span>Total hours</span></div>' +
      '<div class="hr-fp-card"><b>' + st.avgIn + '</b><span>Usual first punch</span></div>' +
      '<div class="hr-fp-card"><b>' + st.avgOut + '</b><span>Usual last punch</span></div>' +
      '<div class="hr-fp-card"><b class="' + (st.one ? 'hr-fp-one' : '') + '">' + st.one + '</b><span>Days with one punch only</span></div>' +
      '</div>';
  }
  h += '<div class="hr-table-wrap"><table class="hr-list-table hr-fp-table"><thead><tr>' +
    '<th>Code</th><th>Name</th><th>Department</th><th>Days</th><th>Total hours</th><th>Usual in</th><th>Usual out</th><th>One punch only</th>' +
    '</tr></thead><tbody>';
  rows.forEach(function (p) {
    var st = hrFpStats_(p);
    var open = !!_hrFp.open[p.code];
    h += '<tr class="hr-fp-row' + (open ? ' open' : '') + '" onclick="hrFpToggle_(\'' + hrFpEsc_(String(p.code).replace(/'/g, '')) + '\')">' +
      '<td><span class="hr-fp-arrow">▸</span> ' + hrFpEsc_(p.code) + '</td>' +
      '<td><strong>' + hrFpEsc_(p.name || '—') + '</strong>' +
      (p.mine ? '<span class="hr-fp-me">You</span>' : '') +
      (isHr && !p.onList ? '<span class="hr-fp-tag">Not in HR</span>' : '') + '</td>' +
      '<td>' + hrFpEsc_(p.department || '—') + '</td>' +
      '<td>' + st.days + '</td>' +
      '<td>' + hrFpHours_(st.minutes) + '</td>' +
      '<td>' + st.avgIn + '</td>' +
      '<td>' + st.avgOut + '</td>' +
      '<td' + (st.one ? ' class="hr-fp-one"' : '') + '>' + st.one + '</td></tr>';
    if (open) {
      h += '<tr class="hr-fp-detail"><td colspan="8">' + hrFpDaysTable_(p) + '</td></tr>';
    }
  });
  h += '</tbody></table></div>';
  host.innerHTML = h;
  if (typeof hrLabelListTables_ === 'function') hrLabelListTables_(host);
}

function hrFpDaysTable_(p) {
  var days = p.days || [];
  if (!days.length) return '<p class="hr-fp-days">No fingerprint this month.</p>';
  var h = '<div class="hr-fp-days"><table class="hr-list-table"><thead><tr><th>Date</th><th>Day</th><th>First punch</th><th>Last punch</th><th>Hours</th></tr></thead><tbody>';
  days.forEach(function (d) {
    var one = d[2] && d[2] === d[3];
    var wk = String(d[1] || '');
    h += '<tr><td>' + hrFpEsc_(hrFpDate_(d[0])) + '</td><td>' + hrFpEsc_(wk) + '</td>' +
      '<td>' + hrFpEsc_(d[2] || '—') + '</td>' +
      '<td>' + (one ? '<span class="hr-fp-one">One punch only</span>' : hrFpEsc_(d[3] || '—')) + '</td>' +
      '<td>' + (one ? '—' : hrFpHours_(d[4])) + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}

function hrFpRefresh_() {
  _hrFp.loaded = false;
  hrFpLoad_(_hrFp.month);
}
