/* HR Bonus tab — 2026-12-06.
 * Line managers ask for a bonus for their own employees (HR staff: for anyone). The director approves,
 * rejects, or changes the amount and approves; the director's decision is final.
 * Server: empire-api listHrBonus / addHrBonus / decideHrBonus / cancelHrBonus (table hr_bonus_requests).
 *
 * The HR-F-06 files (hr-leave.html, empire-hr.css, empire-hr-leave.js) are locked, so this file adds its own
 * menu button and page at run time and does not change them. It is loaded by empire-company-hr.js.
 * It only reads the page's helpers (hrIsLine_, hrIsDirector_, hrIsHrStaff_, hrToken_, fetchJSONRetry). */
(function () {
  'use strict';

  var PANE_ID = 'bonus';
  var BTN_ID = 'tabBtnBonus';
  var _b = { loaded: false, loading: false, data: null, filter: '', open: '', search: '', act: '', busy: false, msg: '', msgOk: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fn(name) { return typeof window[name] === 'function' ? window[name] : null; }
  function role(name) { var f = fn(name); try { return f ? !!f() : false; } catch (e) { return false; } }
  function token() { var f = fn('hrToken_'); return f ? f() : ''; }
  function canSee() {
    if (!token()) return false;
    return role('hrIsHrStaff_') || role('hrIsLine_') || role('hrIsDirector_');
  }

  function money(n, cur) {
    if (n == null || n === '') return '—';
    var v = Number(n);
    if (!isFinite(v)) return '—';
    var s = v.toLocaleString('en-US', { maximumFractionDigits: cur === 'IQD' ? 0 : 2 });
    return cur === 'USD' ? '$' + s : s + ' IQD';
  }
  function niceDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
    return d.getDate() + ' ' + m + ' ' + d.getFullYear();
  }
  /* "250000" → "250,000" while typing. Keeps up to 2 decimals for USD. */
  function groupDigits(raw, cur) {
    var s = String(raw || '').replace(/[^\d.]/g, '');
    var parts = s.split('.');
    var whole = parts[0].replace(/^0+(?=\d)/, '');
    var out = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (cur === 'USD' && parts.length > 1) out += '.' + parts.slice(1).join('').slice(0, 2);
    return out;
  }
  function plain(raw) { return String(raw || '').replace(/,/g, '').trim(); }

  /* ---------- styles ---------- */
  (function style() {
    if (document.getElementById('hrBonusStyle')) return;
    var s = document.createElement('style');
    s.id = 'hrBonusStyle';
    s.textContent =
      '#bonus .hb-card{border:1px solid #eadbe4;border-radius:14px;background:#fff;padding:14px;margin:0 0 12px}' +
      '#bonus .hb-card h3{margin:0 0 10px;font-size:16px;color:#3b0a2c}' +
      '#bonus .hb-people{display:flex;flex-direction:column;gap:6px;max-height:360px;overflow:auto}' +
      '#bonus .hb-person{all:unset;box-sizing:border-box;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;' +
      'padding:10px 12px;border:1px solid #eee;border-radius:10px;background:#faf8f9}' +
      '#bonus .hb-person.on{border-color:#8d015d;background:#fbf2f7}' +
      '#bonus .hb-person small{display:block;color:#777;font-size:12px;margin-top:2px}' +
      '#bonus .hb-person .hb-plus{color:#8d015d;font-weight:700;font-size:20px;line-height:1}' +
      '#bonus .hb-form{border:1px solid #8d015d;border-top:0;border-radius:0 0 10px 10px;margin:-8px 0 4px;padding:14px 12px 12px;background:#fff}' +
      '#bonus .hb-row{display:flex;gap:8px;align-items:stretch;margin-bottom:10px}' +
      '#bonus .hb-amount{flex:1;min-width:0;font-size:20px;font-weight:600;padding:10px 12px;border:1px solid #ccc;border-radius:10px}' +
      '#bonus .hb-cur{display:flex;border:1px solid #ccc;border-radius:10px;overflow:hidden;flex:none}' +
      '#bonus .hb-cur button{all:unset;cursor:pointer;padding:0 14px;display:flex;align-items:center;font-weight:600;color:#555}' +
      '#bonus .hb-cur button.on{background:#8d015d;color:#fff}' +
      '#bonus textarea.hb-note{width:100%;box-sizing:border-box;min-height:60px;padding:10px;border:1px solid #ccc;border-radius:10px;font:inherit;margin-bottom:10px}' +
      '#bonus .hb-acts{display:flex;gap:8px;flex-wrap:wrap}' +
      '#bonus .hb-btn{all:unset;box-sizing:border-box;cursor:pointer;padding:10px 16px;border-radius:10px;font-weight:600;text-align:center;' +
      'border:1px solid #ccc;background:#fff;color:#333}' +
      '#bonus .hb-btn[disabled]{opacity:.5;pointer-events:none}' +
      '#bonus .hb-btn.pri{background:#8d015d;border-color:#8d015d;color:#fff}' +
      '#bonus .hb-btn.ok{background:#16794a;border-color:#16794a;color:#fff}' +
      '#bonus .hb-btn.no{background:#fff;border-color:#c0392b;color:#c0392b}' +
      '#bonus .hb-btn.grow{flex:1}' +
      '#bonus .hb-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 12px}' +
      '#bonus .hb-tabs button{all:unset;cursor:pointer;padding:7px 12px;border-radius:999px;border:1px solid #e6cddc;background:#faf6f8;color:#8d015d;font-size:14px}' +
      '#bonus .hb-tabs button.on{background:#8d015d;color:#fff;border-color:#8d015d}' +
      '#bonus .hb-req{border:1px solid #eee;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff}' +
      '#bonus .hb-req-top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}' +
      '#bonus .hb-req-name{font-weight:700;color:#222}' +
      '#bonus .hb-req-sub{font-size:12px;color:#777;margin-top:2px}' +
      '#bonus .hb-req-amt{font-size:20px;font-weight:700;margin:8px 0 4px;color:#3b0a2c}' +
      '#bonus .hb-req-amt s{color:#999;font-weight:500;font-size:15px;margin-right:6px}' +
      '#bonus .hb-req-line{font-size:13px;color:#555;margin-top:4px}' +
      '#bonus .hb-badge{flex:none;font-size:12px;font-weight:700;padding:4px 9px;border-radius:999px;white-space:nowrap}' +
      '#bonus .hb-badge.pending_director{background:#fff4d6;color:#8a6100}' +
      '#bonus .hb-badge.approved{background:#e3f5ec;color:#16794a}' +
      '#bonus .hb-badge.rejected{background:#fde8e6;color:#c0392b}' +
      '#bonus .hb-badge.cancelled{background:#eee;color:#666}' +
      '#bonus .hb-msg{margin:8px 0;font-size:14px;color:#c0392b}' +
      '#bonus .hb-msg.ok{color:#16794a}' +
      '#bonus .hb-totals{font-size:13px;color:#555;margin:-4px 0 10px}' +
      '#bonus .hb-search{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #ccc;border-radius:10px;margin-bottom:8px;font:inherit}' +
      '#' + BTN_ID + ' .hb-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;' +
      'border-radius:999px;background:#c0392b;color:#fff;font-size:11px;font-weight:700;margin-left:6px;box-sizing:border-box}' +
      '#' + BTN_ID + ' .hb-count[hidden]{display:none}' +
      'body.hr-field-nav #' + BTN_ID + '{position:relative}' +
      'body.hr-field-nav #' + BTN_ID + ' .hb-count{position:absolute;top:2px;right:18%;margin:0}';
    document.head.appendChild(s);
  })();

  /* ---------- menu button + page ---------- */
  var ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>';

  function ensureDom() {
    var nav = document.querySelector('.side-nav');
    var main = document.querySelector('.main-area');
    if (!nav || !main) return false;
    if (!document.getElementById(BTN_ID)) {
      var btn = document.createElement('button');
      btn.className = 'tab-btn';
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.style.display = 'none';
      btn.innerHTML = '<span class="nav-icon">' + ICON + '</span><span class="lbl">Bonus</span><span class="hb-count" hidden></span>';
      btn.addEventListener('click', function (ev) { open(ev); });
      var after = document.getElementById('tabBtnTeam');
      if (after && after.parentNode === nav) nav.insertBefore(btn, after.nextSibling);
      else nav.appendChild(btn);
    }
    if (!document.getElementById(PANE_ID)) {
      var pane = document.createElement('div');
      pane.id = PANE_ID;
      pane.className = 'tab-content';
      pane.innerHTML = '<div class="form-section"><h2>Bonus</h2><div id="hrBonusHost"><p>Loading…</p></div></div>';
      main.appendChild(pane);
    }
    return true;
  }

  function syncNav() {
    if (!ensureDom()) return;
    var btn = document.getElementById(BTN_ID);
    var want = canSee() ? '' : 'none';
    if (btn.style.display !== want) btn.style.display = want;
    if (want === 'none') {
      var pane = document.getElementById(PANE_ID);
      if (pane && pane.classList.contains('active')) pane.classList.remove('active');
    }
  }

  function open(ev) {
    if (!canSee()) return;
    var close = fn('hrCloseSettings_');
    try { if (close) close(); } catch (e) {}
    document.querySelectorAll('.tab-content').forEach(function (el) { el.classList.remove('active'); });
    document.querySelectorAll('.tab-btn').forEach(function (el) { el.classList.remove('active'); });
    document.getElementById(PANE_ID).classList.add('active');
    document.getElementById(BTN_ID).classList.add('active');
    if (ev && ev.preventDefault) ev.preventDefault();
    try { window.scrollTo(0, 0); } catch (e) {}
    _b.msg = '';
    load(true);
  }

  function isActive() {
    var pane = document.getElementById(PANE_ID);
    return !!(pane && pane.classList.contains('active'));
  }

  /* ---------- data ---------- */
  function api(body) {
    body.token = token();
    var f = fn('fetchJSONRetry');
    if (!f) return Promise.reject(new Error('The page is still loading. Try again.'));
    return f(body, 1, 45000).then(function (d) {
      if (!d || d.ok === false) throw new Error((d && (d.message || d.error)) || 'Something went wrong.');
      return d;
    });
  }

  function load(force) {
    if (_b.loading) return;
    if (_b.loaded && !force) { render(); return; }
    _b.loading = true;
    if (!_b.loaded) render();
    api({ action: 'listHrBonus' }).then(function (d) {
      _b.data = d;
      _b.loaded = true;
      if (!_b.filter) _b.filter = d.canDecide ? 'pending_director' : 'all';
    }).catch(function (err) {
      _b.msg = err.message || 'Could not load bonus requests.';
      _b.msgOk = false;
    }).then(function () {
      _b.loading = false;
      render();
      badge();
    });
  }

  function badge() {
    var btn = document.getElementById(BTN_ID);
    if (!btn) return;
    var el = btn.querySelector('.hb-count');
    var d = _b.data;
    var n = 0;
    if (d && d.canDecide) n = (d.rows || []).filter(function (r) { return r.status === 'pending_director'; }).length;
    el.textContent = n > 99 ? '99+' : String(n);
    el.hidden = !n;
  }

  /* ---------- drawing ---------- */
  var STATUS_LABEL = {
    pending_director: 'Waiting for director',
    approved: 'Approved',
    rejected: 'Rejected',
    cancelled: 'Cancelled'
  };

  function render() {
    var host = document.getElementById('hrBonusHost');
    if (!host) return;
    if (!_b.loaded) {
      host.innerHTML = _b.loading ? '<p>Loading…</p>' : '<p class="hb-msg">' + esc(_b.msg || 'Could not load.') + '</p>' +
        '<button type="button" class="hb-btn" data-hb="reload">Try again</button>';
      return;
    }
    var d = _b.data || {};
    var h = '';
    if (d.canDecide) {
      h += '<p class="hr-tab-help">Bonus requests from the line managers and HR. Approve, reject, or change the amount and approve. Your decision is final.</p>';
    } else {
      h += '<p class="hr-tab-help">Tap an employee, type the bonus amount, and send it to the director. The director approves, rejects, or changes the amount.</p>';
    }
    if (_b.msg) h += '<p class="hb-msg' + (_b.msgOk ? ' ok' : '') + '">' + esc(_b.msg) + '</p>';
    if (d.message) h += '<p class="hb-msg">' + esc(d.message) + '</p>';
    if (d.canRequest) h += askCard(d);
    h += listCard(d);
    host.innerHTML = h;
    var amt = host.querySelector('.hb-amount');
    if (amt && _b.focusAmount) { _b.focusAmount = false; try { amt.focus(); } catch (e) {} }
  }

  function askCard(d) {
    var people = d.people || [];
    var h = '<div class="hb-card"><h3>' + (d.isStaff ? 'Ask for a bonus' : 'My employees') + '</h3>';
    if (!people.length) return h + '<p>' + (d.isStaff ? 'No employees on the list.' : 'No employees are assigned to you.') + '</p></div>';
    if (people.length > 8) {
      h += '<input type="search" class="hb-search" data-hb-input="search" placeholder="Search name or code" value="' + esc(_b.search) + '" autocomplete="off">';
    }
    var q = _b.search.toLowerCase();
    var shown = people.filter(function (p) {
      if (!q) return true;
      return [p.code, p.name, p.job, p.department].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    h += '<div class="hb-people">';
    if (!shown.length) h += '<p>No employee matches.</p>';
    shown.forEach(function (p) {
      var on = _b.open === p.code;
      h += '<button type="button" class="hb-person' + (on ? ' on' : '') + '" data-hb="pick" data-code="' + esc(p.code) + '">' +
        '<span><strong>' + esc(p.name) + '</strong><small>' + esc([p.code, p.job].filter(Boolean).join(' · ')) + '</small></span>' +
        '<span class="hb-plus">' + (on ? '−' : '+') + '</span></button>';
      if (on) h += askForm(p);
    });
    h += '</div></div>';
    return h;
  }

  function askForm(p) {
    var f = _b.form || (_b.form = { amount: '', currency: 'IQD', reason: '' });
    return '<div class="hb-form">' +
      '<div class="hb-row">' +
      '<input class="hb-amount" data-hb-input="amount" inputmode="decimal" placeholder="Amount" autocomplete="off" value="' + esc(f.amount) + '">' +
      '<div class="hb-cur">' +
      '<button type="button" data-hb="cur" data-cur="IQD" class="' + (f.currency === 'IQD' ? 'on' : '') + '">IQD</button>' +
      '<button type="button" data-hb="cur" data-cur="USD" class="' + (f.currency === 'USD' ? 'on' : '') + '">USD</button>' +
      '</div></div>' +
      '<textarea class="hb-note" data-hb-input="reason" placeholder="Reason (optional)">' + esc(f.reason) + '</textarea>' +
      '<div class="hb-acts"><button type="button" class="hb-btn pri grow" data-hb="send" data-code="' + esc(p.code) + '"' + (_b.busy ? ' disabled' : '') + '>' +
      (_b.busy ? 'Sending…' : 'Send to director') + '</button>' +
      '<button type="button" class="hb-btn" data-hb="pick" data-code="' + esc(p.code) + '">Cancel</button></div>' +
      '</div>';
  }

  function listCard(d) {
    var rows = d.rows || [];
    var count = function (st) { return rows.filter(function (r) { return r.status === st; }).length; };
    var tabs = [
      ['pending_director', 'Waiting (' + count('pending_director') + ')'],
      ['approved', 'Approved'],
      ['rejected', 'Rejected'],
      ['all', 'All']
    ];
    var h = '<div class="hb-card"><h3>' + (d.canDecide ? 'Bonus requests' : 'My bonus requests') + '</h3><div class="hb-tabs">';
    tabs.forEach(function (t) {
      h += '<button type="button" data-hb="filter" data-f="' + t[0] + '" class="' + (_b.filter === t[0] ? 'on' : '') + '">' + esc(t[1]) + '</button>';
    });
    h += '</div>';
    var list = _b.filter === 'all' ? rows : rows.filter(function (r) { return r.status === _b.filter; });
    if (_b.filter === 'approved' && list.length) {
      var sum = {};
      list.forEach(function (r) { sum[r.currency] = (sum[r.currency] || 0) + Number(r.amountApproved || 0); });
      h += '<p class="hb-totals">Total approved: ' + Object.keys(sum).map(function (c) { return esc(money(sum[c], c)); }).join(' + ') + '</p>';
    }
    if (!list.length) h += '<p>No requests here.</p>';
    list.forEach(function (r) { h += reqCard(r, d); });
    return h + '</div>';
  }

  function reqCard(r, d) {
    var changed = r.status === 'approved' && r.amountApproved != null && r.amountApproved !== r.amountRequested;
    var amt = r.status === 'approved'
      ? (changed ? '<s>' + esc(money(r.amountRequested, r.currency)) + '</s>' : '') + esc(money(r.amountApproved, r.currency))
      : esc(money(r.amountRequested, r.currency));
    var h = '<div class="hb-req"><div class="hb-req-top"><div>' +
      '<div class="hb-req-name">' + esc(r.empName) + '</div>' +
      '<div class="hb-req-sub">' + esc([r.no, r.empCode, r.empJob].filter(Boolean).join(' · ')) + '</div></div>' +
      '<span class="hb-badge ' + esc(r.status) + '">' + esc(changed ? 'Approved — amount changed' : (STATUS_LABEL[r.status] || r.status)) + '</span></div>' +
      '<div class="hb-req-amt">' + amt + '</div>';
    if (r.reason) h += '<div class="hb-req-line"><strong>Reason:</strong> ' + esc(r.reason) + '</div>';
    h += '<div class="hb-req-line">Asked by ' + esc(r.requestedByName || r.requestedBy) + (r.requestedAs === 'hr' ? ' (HR)' : '') + ' · ' + esc(niceDate(r.createdAt)) + '</div>';
    if (r.status === 'approved' || r.status === 'rejected') {
      h += '<div class="hb-req-line">' + (r.status === 'approved' ? 'Approved' : 'Rejected') + ' by ' + esc(r.directorName || 'director') + ' · ' + esc(niceDate(r.decidedAt)) + '</div>';
    }
    if (r.directorNote) h += '<div class="hb-req-line"><strong>Director:</strong> ' + esc(r.directorNote) + '</div>';
    if (r.status === 'pending_director') {
      if (d.canDecide) h += decideBox(r);
      else if (r.mine || d.isStaff) {
        h += '<div class="hb-acts" style="margin-top:10px"><button type="button" class="hb-btn no" data-hb="cancel" data-id="' + esc(r.id) + '"' + (_b.busy ? ' disabled' : '') + '>Take back request</button></div>';
      }
    }
    return h + '</div>';
  }

  function decideBox(r) {
    var dis = _b.busy ? ' disabled' : '';
    var mode = _b.act && _b.act.id === r.id ? _b.act.mode : '';
    if (mode === 'change') {
      return '<div style="margin-top:10px"><div class="hb-row">' +
        '<input class="hb-amount" data-hb-input="newAmount" data-cur="' + esc(r.currency) + '" inputmode="decimal" value="' + esc(_b.act.amount) + '">' +
        '<div class="hb-cur"><button type="button" class="on">' + esc(r.currency) + '</button></div></div>' +
        '<textarea class="hb-note" data-hb-input="note" placeholder="Note (optional)">' + esc(_b.act.note || '') + '</textarea>' +
        '<div class="hb-acts"><button type="button" class="hb-btn ok grow" data-hb="approveNew" data-id="' + esc(r.id) + '"' + dis + '>Approve new amount</button>' +
        '<button type="button" class="hb-btn" data-hb="actClose"' + dis + '>Back</button></div></div>';
    }
    if (mode === 'reject') {
      return '<div style="margin-top:10px">' +
        '<textarea class="hb-note" data-hb-input="note" placeholder="Why? (optional)">' + esc(_b.act.note || '') + '</textarea>' +
        '<div class="hb-acts"><button type="button" class="hb-btn no grow" data-hb="rejectGo" data-id="' + esc(r.id) + '"' + dis + '>Reject request</button>' +
        '<button type="button" class="hb-btn" data-hb="actClose"' + dis + '>Back</button></div></div>';
    }
    return '<div class="hb-acts" style="margin-top:10px">' +
      '<button type="button" class="hb-btn ok grow" data-hb="approve" data-id="' + esc(r.id) + '"' + dis + '>Approve</button>' +
      '<button type="button" class="hb-btn grow" data-hb="change" data-id="' + esc(r.id) + '"' + dis + '>Change amount</button>' +
      '<button type="button" class="hb-btn no grow" data-hb="reject" data-id="' + esc(r.id) + '"' + dis + '>Reject</button></div>';
  }

  /* ---------- actions ---------- */
  function rowById(id) {
    var rows = (_b.data && _b.data.rows) || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
    return null;
  }
  function putRow(row) {
    if (!_b.data || !row) return;
    var rows = _b.data.rows || (_b.data.rows = []);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].id === row.id) { rows[i] = row; return; }
    }
    rows.unshift(row);
  }
  function run(body, okText, after) {
    if (_b.busy) return;
    _b.busy = true;
    _b.msg = '';
    render();
    api(body).then(function (d) {
      putRow(d.row);
      _b.msg = okText;
      _b.msgOk = true;
      if (after) after(d);
    }).catch(function (err) {
      _b.msg = err.message || 'Something went wrong.';
      _b.msgOk = false;
      // Someone else may have decided it already: show the latest.
      if (/already/i.test(_b.msg)) setTimeout(function () { load(true); }, 0);
    }).then(function () {
      _b.busy = false;
      render();
      badge();
    });
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('#bonus [data-hb]') : null;
    if (!t) return;
    var what = t.getAttribute('data-hb');
    var id = t.getAttribute('data-id') || '';
    if (what === 'reload') { load(true); return; }
    if (what === 'filter') { _b.filter = t.getAttribute('data-f'); _b.msg = ''; render(); return; }
    if (what === 'pick') {
      var code = t.getAttribute('data-code');
      if (_b.open === code) { _b.open = ''; }
      else { _b.open = code; _b.form = { amount: '', currency: (_b.form && _b.form.currency) || 'IQD', reason: '' }; _b.focusAmount = true; }
      _b.msg = '';
      render();
      return;
    }
    if (what === 'cur') {
      if (!_b.form) return;
      _b.form.currency = t.getAttribute('data-cur') === 'USD' ? 'USD' : 'IQD';
      _b.form.amount = groupDigits(_b.form.amount, _b.form.currency);
      render();
      return;
    }
    if (what === 'send') {
      var f = _b.form || {};
      var amount = plain(f.amount);
      if (!amount || !(Number(amount) > 0)) { _b.msg = 'Type the bonus amount.'; _b.msgOk = false; render(); return; }
      var person = ((_b.data && _b.data.people) || []).filter(function (p) { return p.code === t.getAttribute('data-code'); })[0];
      if (!confirm('Send a bonus request of ' + money(amount, f.currency) + ' for ' + (person ? person.name : 'this employee') + ' to the director?')) return;
      run({ action: 'addHrBonus', empCode: t.getAttribute('data-code'), amount: amount, currency: f.currency, reason: f.reason || '' },
        'Sent to the director.', function () { _b.open = ''; _b.form = null; _b.filter = 'pending_director'; });
      return;
    }
    if (what === 'cancel') {
      if (!confirm('Take back this bonus request?')) return;
      run({ action: 'cancelHrBonus', bonusId: id }, 'Request taken back.');
      return;
    }
    if (what === 'approve') {
      var r = rowById(id);
      if (!r) return;
      if (!confirm('Approve ' + money(r.amountRequested, r.currency) + ' for ' + r.empName + '?')) return;
      run({ action: 'decideHrBonus', bonusId: id, decision: 'approve' }, 'Approved.');
      return;
    }
    if (what === 'change') {
      var rc = rowById(id);
      if (!rc) return;
      _b.act = { id: id, mode: 'change', amount: groupDigits(String(rc.amountRequested), rc.currency), note: '' };
      _b.msg = '';
      render();
      return;
    }
    if (what === 'reject') { _b.act = { id: id, mode: 'reject', note: '' }; _b.msg = ''; render(); return; }
    if (what === 'actClose') { _b.act = ''; render(); return; }
    if (what === 'approveNew') {
      var rn = rowById(id);
      var na = plain(_b.act && _b.act.amount);
      if (!rn || !na || !(Number(na) > 0)) { _b.msg = 'Type the new amount.'; _b.msgOk = false; render(); return; }
      if (!confirm('Approve ' + money(na, rn.currency) + ' for ' + rn.empName + ' (asked ' + money(rn.amountRequested, rn.currency) + ')?')) return;
      run({ action: 'decideHrBonus', bonusId: id, decision: 'approve', amount: na, note: _b.act.note || '' }, 'Approved with the new amount.',
        function () { _b.act = ''; });
      return;
    }
    if (what === 'rejectGo') {
      var rr = rowById(id);
      if (!rr || !confirm('Reject the bonus for ' + rr.empName + '?')) return;
      run({ action: 'decideHrBonus', bonusId: id, decision: 'reject', note: (_b.act && _b.act.note) || '' }, 'Rejected.',
        function () { _b.act = ''; });
    }
  });

  /* Typing does not redraw the page (keeps the phone keyboard open); it only remembers the value. */
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || !t.closest || !t.closest('#bonus')) return;
    var k = t.getAttribute('data-hb-input');
    if (!k) return;
    if (k === 'amount' || k === 'newAmount') {
      var cur = k === 'amount' ? ((_b.form && _b.form.currency) || 'IQD') : (t.getAttribute('data-cur') || 'IQD');
      var before = t.value;
      var pos = t.selectionStart;
      var digitsBefore = before.slice(0, pos == null ? before.length : pos).replace(/,/g, '').length;
      var next = groupDigits(before, cur);
      if (next !== before) {
        t.value = next;
        // Keep the cursor after the same digit.
        var i = 0, seen = 0;
        while (i < next.length && seen < digitsBefore) { if (next[i] !== ',') seen++; i++; }
        try { t.setSelectionRange(i, i); } catch (e) {}
      }
      if (k === 'amount' && _b.form) _b.form.amount = next;
      if (k === 'newAmount' && _b.act) _b.act.amount = next;
      return;
    }
    if (k === 'reason' && _b.form) _b.form.reason = t.value;
    if (k === 'note' && _b.act) _b.act.note = t.value;
    if (k === 'search') {
      _b.search = t.value;
      var at = t.selectionStart;
      render();
      var s = document.querySelector('#bonus .hb-search');
      if (s) { s.focus(); try { s.setSelectionRange(at, at); } catch (e) {} }
    }
  });

  /* The page's Refresh button also reloads Bonus when it is open. */
  function hookRefresh() {
    var r = fn('hrRefresh_');
    if (!r || r.__hb) return;
    var wrapped = function () {
      if (isActive()) load(true);
      return r.apply(this, arguments);
    };
    wrapped.__hb = true;
    window.hrRefresh_ = wrapped;
  }

  /* Count of waiting requests on the director's button, checked now and then. */
  var _lastBadge = 0;
  function tick() {
    syncNav();
    hookRefresh();
    if (!canSee()) return;
    if (_b.wantOpen) {
      _b.wantOpen = false;
      open(null);
      return;
    }
    if (role('hrIsDirector_') && !_b.loading && !isActive() && Date.now() - _lastBadge > 120000) {
      _lastBadge = Date.now();
      api({ action: 'listHrBonus' }).then(function (d) { _b.data = d; _b.loaded = true; if (!_b.filter) _b.filter = 'pending_director'; badge(); }).catch(function () {});
    }
  }

  // A tap on a "Bonus request" alert opens hr-leave.html#bonus.
  if (String(location.hash || '').toLowerCase() === '#bonus') _b.wantOpen = true;
  window.addEventListener('hashchange', function () {
    if (String(location.hash || '').toLowerCase() === '#bonus') { _b.wantOpen = true; tick(); }
  });

  window.hrBonusOpen_ = function () { open(null); };

  function start() {
    tick();
    setInterval(tick, 1000);
    if (typeof MutationObserver === 'function') {
      var side = document.querySelector('.sidebar');
      if (side) {
        var mo = new MutationObserver(function () { mo.takeRecords(); syncNav(); });
        mo.observe(side, { attributes: true, attributeFilter: ['style', 'class'], subtree: true });
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
