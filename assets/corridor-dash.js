/* Corridor Penalties — dashboard and monthly report (loads after corridor-app.js).
   Seen by CCTV accounts and admins. Everything about money is for admins only.
   It counts every case (getCorridorStats); the case list itself keeps only the newest finished ones. */
var CR_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

var _crView = 'cases';
var _crDashMonth = null;             /* '2026-12', or '' for all months; null until the dashboard is opened */
var _crXlsx = null;
var _crStats = null;                 /* every case, without files; null until loaded */

function crCanDash_() { return crLevel_('corridor_cctv') !== 'none'; }
function crMonthOf_(v) { return crWhen_(v).slice(0, 7); }
function crMonthName_(m) { return m ? CR_MONTHS[Number(m.slice(5)) - 1] + ' ' + m.slice(0, 4) : 'All months'; }
function crMonthMove_(m, n) {
  var k = Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1 + n;
  return Math.floor(k / 12) + '-' + String(k % 12 + 1).padStart(2, '0');
}
function crSum_(rows) { return rows.reduce(function (t, r) { return t + (Number(r.amountIqd) || 0); }, 0); }
function crAreaName_(r) {
  var key = r.project === 'ww' && Number(r.building) >= 12 ? 'ww2' : r.project;
  var a = CR_AREAS.filter(function (x) { return x.key === key; })[0];
  return a ? a.name : String(r.project).toUpperCase();
}

function crSetView_(v) {
  _crView = crCanDash_() ? v : 'cases';
  crEl_('crViews').hidden = !crCanDash_();
  crEl_('crCasesView').hidden = _crView !== 'cases';
  crEl_('crDashView').hidden = _crView !== 'dash';
  ['cases', 'dash'].forEach(function (k) {
    crEl_('crView_' + k).classList.toggle('on', k === _crView);
    crEl_('crView_' + k).setAttribute('aria-pressed', String(k === _crView));
  });
  if (_crView === 'dash') crDashLoad_();
}

/** Get the numbers again and draw. Only while the dashboard is open. */
function crDashLoad_() {
  if (_crView !== 'dash') return Promise.resolve();
  if (!_crStats) crEl_('crDashBody').innerHTML = empireLoadingHtml();
  return crApi_('getCorridorStats').then(function (d) {
    _crStats = d.cases || [];
    crMsg_('crDashMsg', '');
    crDash_();
  }).catch(function (err) {
    if (_crStats) crMsg_('crDashMsg', 'Could not refresh: ' + err.message, true);
    else crEl_('crDashBody').innerHTML = empireErrorHtml(err.message);
  });
}

/** Count rows by a key, biggest first. money: add the penalty amounts instead of counting. */
function crGroup_(rows, keyOf, money) {
  var by = {};
  rows.forEach(function (r) {
    var k = keyOf(r);
    if (!k) return;
    if (!by[k]) by[k] = { label: k, n: 0, rows: [] };
    by[k].n += money ? Number(r.amountIqd) || 0 : 1;
    by[k].rows.push(r);
  });
  return Object.keys(by).map(function (k) { return by[k]; }).sort(function (a, b) {
    return b.n - a.n || a.label.localeCompare(b.label, 'en', { numeric: true });
  });
}

function crSteps_(rows) {
  var n = function (list) { return rows.filter(function (r) { return list.indexOf(r.status) !== -1; }).length; };
  return { sent: rows.length, check: n(['new', 'seen']), wait: n(['confirmed']), closed: n(['closed']), none: n(['no_proof']) };
}

/** Everything the dashboard, the paper report and the Excel file show for one month and project. */
function crDashData_() {
  var m = _crDashMonth;
  var project = crEl_('crDashProject').value;
  var all = _crStats.filter(function (r) { return !project || r.project === project; });
  var sentIn = function (k) { return all.filter(function (r) { return crMonthOf_(r.createdAt) === k; }); };
  var paidIn = function (k) { return all.filter(function (r) { return r.status === 'closed' && (!k || crMonthOf_(r.closedAt) === k); }); };
  var proven = function (rows) { return rows.filter(function (r) { return r.apartmentCode && (r.status === 'confirmed' || r.status === 'closed'); }); };
  var rows = m ? sentIn(m) : all;
  var total = {};
  crGroup_(proven(all), function (r) { return r.apartmentCode; }).forEach(function (g) { total[g.label] = g; });
  var months = [];
  var last = m || crMonthOf_(new Date());
  for (var i = 11; i >= 0; i--) {
    var k = crMonthMove_(last, -i);
    months.push({ key: k, steps: crSteps_(sentIn(k)), paid: crSum_(paidIn(k)), invoices: paidIn(k).length });
  }
  return {
    month: m, project: project, rows: rows, steps: crSteps_(rows), months: months,
    before: m ? crSteps_(sentIn(crMonthMove_(m, -1))).sent : 0,
    older: m ? crSteps_(all.filter(function (r) { return crMonthOf_(r.createdAt) < m; })) : null,
    apartments: crGroup_(proven(rows), function (r) { return r.apartmentCode; }).map(function (g) {
      g.total = total[g.label].n;
      return g;
    }).sort(function (a, b) { return b.n - a.n || b.total - a.total || a.label.localeCompare(b.label, 'en', { numeric: true }); }),
    paid: paidIn(m), paidBefore: m ? crSum_(paidIn(crMonthMove_(m, -1))) : 0
  };
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

function crTile_(label, value, sub) {
  return '<div class="cr-tile"><span>' + label + '</span><strong>' + value + '</strong>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>';
}

function crBars_(list, show, none) {
  if (!list.length) return '<p class="dt-hint">' + (none || 'Nothing in this period.') + '</p>';
  var max = list[0].n || 1;
  return '<div class="cr-bars">' + list.map(function (g) {
    return '<div><span>' + crEsc_(g.label) + '</span><i><b style="width:' + (g.n / max * 100) + '%"></b></i><em>' + show(g.n) + '</em></div>';
  }).join('') + '</div>';
}

function crColumns_(months, valueOf, short, full) {
  var max = Math.max.apply(null, months.map(valueOf).concat(1));
  return '<div class="cr-cols">' + months.map(function (x) {
    var v = valueOf(x);
    return '<div title="' + crMonthName_(x.key) + ': ' + full(v) + '"' + (x.key === _crDashMonth ? ' class="on"' : '') + '><em>' + (v ? short(v) : '') + '</em>' +
      '<i><b style="height:' + (v / max * 100) + '%"></b></i><span>' + CR_MONTHS[Number(x.key.slice(5)) - 1].slice(0, 3) + '</span></div>';
  }).join('') + '</div>';
}

function crShort_(n) { return n >= 1e6 ? +(n / 1e6).toFixed(1) + 'M' : n >= 1000 ? Math.round(n / 1000) + 'K' : String(n); }
function crCount_(n) { return n + (n === 1 ? ' report' : ' reports'); }
function crStepCells_(s) { return [s.sent, s.check, s.wait, s.closed, s.none].map(function (n) { return '<td>' + n + '</td>'; }).join(''); }
var CR_STEP_HEAD = '<th>Sent</th><th>To check</th><th>Waiting for invoice</th><th>Closed</th><th>No proof</th>';
function crBox_(title, html, cls) { return '<section class="form-section cr-box ' + (cls || '') + '"><h2>' + title + '</h2>' + html + '</section>'; }

function crDash_() {
  if (_crView !== 'dash' || !_crStats) return;
  var now = crMonthOf_(new Date());
  if (_crDashMonth === null) _crDashMonth = now;
  var first = _crStats.reduce(function (a, r) { var k = crMonthOf_(r.createdAt); return k && k < a ? k : a; }, now);
  if (_crDashMonth && _crDashMonth < first) first = _crDashMonth;
  var opts = '<option value="">All months</option>';
  for (var k = now; k >= first; k = crMonthMove_(k, -1)) opts += '<option value="' + k + '">' + crMonthName_(k) + '</option>';
  crEl_('crDashMonth').innerHTML = opts;
  crEl_('crDashMonth').value = _crDashMonth;

  var d = crDashData_();
  var s = d.steps;
  var h = '<div class="cr-print-head"><h1>Corridor Penalties — ' + crMonthName_(d.month) + '</h1><p>' +
    (d.project ? crEsc_(d.project.toUpperCase()) : 'All projects') + ' · printed ' + crWhen_(new Date()) + '</p></div>';
  var diff = s.sent - d.before;
  h += '<div class="cr-tiles">' +
    crTile_('Reports sent', s.sent, d.month ? (diff ? Math.abs(diff) + (diff > 0 ? ' more' : ' fewer') + ' than ' : 'Same as ') + crMonthName_(crMonthMove_(d.month, -1)) : '') +
    crTile_('To check by CCTV', s.check) + crTile_('Waiting for invoice', s.wait) +
    crTile_('Closed with penalty', s.closed) + crTile_('Closed, no proof', s.none) + '</div>';
  if (d.older && d.older.check + d.older.wait) {
    h += '<p class="cr-older">Still open from earlier months: <b>' + d.older.check + '</b> to check, <b>' + d.older.wait + '</b> waiting for invoice.</p>';
  }

  if (crAdmin_()) {
    var sum = crSum_(d.paid);
    h += crBox_('Penalty invoices <span class="cr-lock">🔒 Only admins see this</span>',
      '<div class="cr-tiles">' +
      crTile_(d.month ? 'Total ' + crMonthName_(d.month) : 'Total, all months', crMoney_(sum), d.month ? crMonthName_(crMonthMove_(d.month, -1)) + ': ' + crMoney_(d.paidBefore) : '') +
      crTile_('Invoices attached', d.paid.length) +
      crTile_('Average invoice', crMoney_(d.paid.length ? Math.round(sum / d.paid.length) : 0)) + '</div>' +
      '<div class="cr-grid"><div><h3>Amount each month (IQD)</h3>' + crColumns_(d.months, function (x) { return x.paid; }, crShort_, crMoney_) + '</div>' +
      '<div><h3>By project</h3>' + crBars_(crGroup_(d.paid, crAreaName_, true), crMoney_, 'No invoices in this period.') +
      '<h3>Apartments with the highest penalties</h3>' + crBars_(crGroup_(d.paid, function (r) { return r.apartmentCode; }, true).slice(0, 5), crMoney_, 'No invoices in this period.') + '</div></div>' +
      '<p class="dt-hint">An invoice counts in the month it was attached, also when the report was sent earlier.</p>');
  }

  h += crBox_('Apartments that cause problems',
    d.apartments.length
      ? '<div class="dt-table-wrap"><table><thead><tr><th>Apartment</th><th>Cases' + (d.month ? ' this month' : '') + '</th>' + (d.month ? '<th>Cases in total</th>' : '') + '<th>Trash</th><th>Items</th><th>Dirty</th><th>Last case</th><th></th></tr></thead><tbody>' +
        d.apartments.slice(0, 20).map(function (g) {
          var n = function (p) { return g.rows.filter(function (r) { return r.problem === p; }).length || '–'; };
          var last = g.rows.reduce(function (a, r) { return r.createdAt > a ? r.createdAt : a; }, '');
          return '<tr><td><strong>' + crEsc_(g.label) + '</strong>' + (g.total > 1 ? ' <span class="cr-st cr-st-confirmed">↻ Repeated</span>' : '') + '</td><td><strong>' + g.n + '</strong></td>' +
            (d.month ? '<td>' + g.total + '</td>' : '') + '<td>' + n('trash') + '</td><td>' + n('items') + '</td><td>' + n('dirty') + '</td><td style="white-space:nowrap">' + crWhen_(last).slice(0, 10) + '</td>' +
            '<td><button type="button" onclick="crAptCases_(\'' + crEsc_(g.label) + '\')">Show cases</button></td></tr>';
        }).join('') + '</tbody></table></div>' + (d.apartments.length > 20 ? '<p class="dt-hint">The 20 apartments with the most cases. The Excel file has all ' + d.apartments.length + '.</p>' : '')
      : '<p class="dt-hint">No apartment was confirmed on camera in this period.</p>') ;

  h += '<div class="cr-grid">' +
    crBox_('Reports each month', crColumns_(d.months, function (x) { return x.steps.sent; }, String, crCount_)) +
    crBox_('Kind of problem', crBars_(crGroup_(d.rows, function (r) { return crProblem_(r.problem); }), String)) +
    crBox_('Buildings with the most reports', crBars_(crGroup_(d.rows, function (r) { return String(r.project).toUpperCase() + '-' + r.building; }).slice(0, 8), String)) +
    crBox_('Who sent the reports', crBars_(crGroup_(d.rows, function (r) { return crPretty_(r.reportedBy); }).slice(0, 8), String)) + '</div>';

  h += crBox_('By project', '<div class="dt-table-wrap"><table><thead><tr><th>Project</th>' + CR_STEP_HEAD + '</tr></thead><tbody>' +
    CR_AREAS.filter(function (a) { return !d.project || a.project === d.project; }).map(function (a) {
      return '<tr><td>' + crEsc_(a.name) + '</td>' + crStepCells_(crSteps_(d.rows.filter(function (r) { return crAreaName_(r) === a.name; }))) + '</tr>';
    }).join('') + '<tr class="cr-total"><td>Total</td>' + crStepCells_(s) + '</tr></tbody></table></div>');

  h += crBox_('By month', '<div class="dt-table-wrap"><table><thead><tr><th>Month</th>' + CR_STEP_HEAD + '</tr></thead><tbody>' +
    d.months.slice().reverse().filter(function (x, i) { return !i || x.steps.sent; }).map(function (x) {
      return '<tr><td>' + crMonthName_(x.key) + '</td>' + crStepCells_(x.steps) + '</tr>';
    }).join('') + '</tbody></table></div><p class="dt-hint">Each row is the reports sent in that month and where they are now.</p>');

  if (d.month) {
    h += crBox_('All reports in ' + crMonthName_(d.month), d.rows.length
      ? '<div class="dt-table-wrap"><table><thead><tr><th>#</th><th>Place</th><th>Problem</th><th>Sent</th><th>By</th><th>Status</th></tr></thead><tbody>' + d.rows.map(function (r) {
        return '<tr><td>' + r.num + '</td><td>' + crEsc_(r.apartmentCode || crPlace_(r)) + '</td><td>' + crEsc_(crProblem_(r.problem)) + '</td><td>' + crWhen_(r.createdAt) + '</td><td>' + crEsc_(crPretty_(r.reportedBy)) + '</td><td>' + crBadge_(r.status) + '</td></tr>';
      }).join('') + '</tbody></table></div>'
      : '<p class="dt-hint">No reports in this month.</p>');
  }
  crEl_('crDashBody').innerHTML = h;
}

/** Every confirmed case of one apartment, newest first. */
function crAptCases_(code) {
  var rows = _crStats.filter(function (r) { return r.apartmentCode === code && (r.status === 'confirmed' || r.status === 'closed'); });
  crEl_('crModalBody').innerHTML = '<h2>' + crEsc_(code) + '</h2><p class="dt-hint">' + rows.length + (rows.length === 1 ? ' case' : ' cases') + ' in total</p>' +
    '<div class="dt-table-wrap"><table><thead><tr><th>#</th><th>Sent</th><th>Problem</th><th>Status</th><th></th></tr></thead><tbody>' + rows.map(function (r) {
      return '<tr><td>' + r.num + '</td><td>' + crWhen_(r.createdAt) + '</td><td>' + crEsc_(crProblem_(r.problem)) + '</td><td>' + crBadge_(r.status) + '</td>' +
        '<td><button type="button" class="dt-primary" onclick="crOpenCase_(\'' + crEsc_(r.id) + '\')">Open</button></td></tr>';
    }).join('') + '</tbody></table></div>';
  crEl_('crModal').classList.add('show');
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

function crLoadXlsx_() {
  if (window.XLSX) return Promise.resolve(window.XLSX);
  if (!_crXlsx) {
    _crXlsx = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
      s.onload = function () { resolve(window.XLSX); };
      s.onerror = function () { _crXlsx = null; reject(new Error('Could not load the Excel tool. Check the internet.')); };
      document.head.appendChild(s);
    });
  }
  return _crXlsx;
}

/** Sheet name → rows. Money only for admins. */
function crReportSheets_() {
  var d = crDashData_();
  var admin = crAdmin_();
  var head = ['Sent', 'To check', 'Waiting for invoice', 'Closed', 'No proof'];
  var cells = function (s) { return [s.sent, s.check, s.wait, s.closed, s.none]; };
  var out = {
    Summary: [['Corridor Penalties', crMonthName_(d.month)], ['Project', d.project ? d.project.toUpperCase() : 'All projects'], [], ['Project'].concat(head)]
      .concat(CR_AREAS.filter(function (a) { return !d.project || a.project === d.project; }).map(function (a) {
        return [a.name].concat(cells(crSteps_(d.rows.filter(function (r) { return crAreaName_(r) === a.name; }))));
      })).concat([['Total'].concat(cells(d.steps))]),
    Months: [['Month'].concat(head, admin ? ['Invoices attached', 'Penalties (IQD)'] : [])].concat(d.months.map(function (x) {
      return [crMonthName_(x.key)].concat(cells(x.steps), admin ? [x.invoices, x.paid] : []);
    })),
    Apartments: [['Apartment', 'Cases in this period', 'Cases in total']].concat(d.apartments.map(function (g) { return [g.label, g.n, g.total]; })),
    Reports: [['Case', 'Place', 'Apartment on camera', 'Problem', 'Sent', 'Sent by', 'Status']].concat(d.rows.map(function (r) {
      return [r.num, crPlace_(r), r.apartmentCode, crProblem_(r.problem), crWhen_(r.createdAt), crPretty_(r.reportedBy), CR_STATUS[r.status] || r.status];
    }))
  };
  if (admin) {
    out.Invoices = [['Case', 'Apartment', 'Project', 'Invoice attached', 'By', 'Amount (IQD)']].concat(d.paid.map(function (r) {
      return [r.num, r.apartmentCode, crAreaName_(r), crWhen_(r.closedAt), crPretty_(r.closedBy), Number(r.amountIqd) || 0];
    })).concat([['Total', '', '', '', '', crSum_(d.paid)]]);
  }
  return out;
}

function crDashExcel_(btn) {
  if (!_crStats) return;
  btn.disabled = true;
  crMsg_('crDashMsg', '');
  crLoadXlsx_().then(function (XLSX) {
    var sheets = crReportSheets_();
    var wb = XLSX.utils.book_new();
    Object.keys(sheets).forEach(function (name) {
      var ws = XLSX.utils.aoa_to_sheet(sheets[name]);
      ws['!cols'] = sheets[name][sheets[name].length > 3 && name === 'Summary' ? 3 : 0].map(function () { return { wch: 20 }; });
      XLSX.utils.book_append_sheet(wb, ws, name);
    });
    var project = crEl_('crDashProject').value;
    XLSX.writeFile(wb, 'Corridor-Report-' + (_crDashMonth || 'all') + (project ? '-' + project.toUpperCase() : '') + '.xlsx');
  }).catch(function (err) { crMsg_('crDashMsg', err.message, true); }).then(function () { btn.disabled = false; });
}
