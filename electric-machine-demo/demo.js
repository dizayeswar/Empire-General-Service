/* Electricity machine demo. Pretend money, made-up apartments, no connection to any server. */
(function () {
  var NOTES = [1000, 5000, 10000, 25000, 50000];
  var BUILDINGS = ['A', 'B', 'C', 'D'];
  var FLOORS = 20, PER_FLOOR = 8;          // made up: 101 to 2008
  var IDLE_AFTER = 60, IDLE_COUNT = 15;    // seconds
  var RESULT_CLOSE = 40;
  var WORK_MS = 3500;

  var lang = 'en', s, payments = [], idleSecs = 0, counting = false;
  function $(id) { return document.getElementById(id); }
  function t(k) { return TEXT[lang][k]; }
  function num(n) { return n.toLocaleString('en-US'); }
  function money(n) { return '<bdi>' + num(n) + '</bdi> ' + t('iqd'); }
  function fresh() { return { view: 'home', building: '', apt: '', type: '', cash: 0, msg: '', pay: null }; }
  function unit() { return s.building + '-' + s.apt; }
  function floorOf(apt) { return Math.floor(Number(apt) / 100); }
  function aptExists(apt) {
    var f = floorOf(apt), n = Number(apt) % 100;
    return f >= 1 && f <= FLOORS && n >= 1 && n <= PER_FLOOR;
  }
  function online() { return !$('offline').checked; }
  function go(view) { s.view = view; s.msg = ''; render(); }
  function home() { s = fresh(); lang = 'en'; render(); }

  var VIEWS = {
    home: function () {
      if (!online()) {
        return '<div class="center">' + ['ckb', 'ar', 'en'].map(function (l) {
          return '<div lang="' + l + '" dir="' + TEXT[l].dir + '"><h2>' + TEXT[l].offTitle + '</h2><p>' + TEXT[l].offSub + '</p></div>';
        }).join('') + '</div>';
      }
      return '<div class="langs">' +
        '<button class="big" data-do="lang" data-v="ckb" lang="ckb">کوردی</button>' +
        '<button class="big" data-do="lang" data-v="ar" lang="ar">العربية</button>' +
        '<button class="big" data-do="lang" data-v="en">English</button></div>';
    },
    apt: function () {
      return '<h2>' + t('aptTitle') + '</h2>' +
        '<div class="label">' + t('building') + '</div><div class="choices">' + BUILDINGS.map(function (b) {
          return '<button data-do="building" data-v="' + b + '" aria-pressed="' + (s.building === b) + '">' + b + '</button>';
        }).join('') + '</div>' +
        '<div class="label">' + t('aptNo') + '</div><div class="number">' + s.apt + '</div>' +
        (s.msg ? '<p class="error">' + t(s.msg) + '</p>' : '') +
        '<div class="keys">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (n) {
          return '<button data-do="key" data-v="' + n + '">' + n + '</button>';
        }).join('') + '<span></span><button data-do="key" data-v="0">0</button>' +
        '<button data-do="del" aria-label="' + t('del') + '">⌫</button></div>' +
        '<button class="big primary" data-do="aptNext"' + (s.building && s.apt.length >= 3 ? '' : ' disabled') + '>' + t('next') + '</button>';
    },
    confirm: function () {
      return '<h2>' + t('confTitle') + '</h2><div class="place"><b>' + unit() + '</b><span>' +
        t('building') + ' <bdi>' + s.building + '</bdi>' + (lang === 'en' ? ', ' : '، ') +
        t('floor') + ' <bdi>' + floorOf(s.apt) + '</bdi></span></div>' +
        '<p>' + t('confWarn') + '</p>' +
        '<button class="big push" data-do="go" data-v="apt">' + t('no') + '</button>' +
        '<button class="big primary" data-do="go" data-v="type">' + t('yes') + '</button>';
    },
    type: function () {
      return '<h2>' + t('typeTitle') + '</h2><div class="types">' +
        '<button data-do="type" data-v="national">' + t('national') + '<small>T1</small></button>' +
        '<button data-do="type" data-v="generator">' + t('generator') + '<small>T2</small></button></div>' +
        '<button class="big push" data-do="go" data-v="confirm">' + t('back') + '</button>';
    },
    cash: function () {
      return '<h2>' + t('cashTitle') + '</h2><p>' + t('cashSub') + '</p>' +
        '<div class="where"><bdi>' + unit() + '</bdi> · ' + t(s.type) + '</div>' +
        '<div class="sum"><span>' + t('inserted') + '</span><b>' + money(s.cash) + '</b></div>' +
        (s.msg ? '<p class="error">' + t(s.msg) + '</p>' : '') +
        (s.cash
          ? '<p>' + t('noCancel') + '</p><button class="big primary" data-do="charge">' + t('charge') + '</button>'
          : '<div class="pair"><button class="big" data-do="go" data-v="type">' + t('back') + '</button>' +
            '<button class="big primary" disabled>' + t('first') + '</button></div>');
    },
    work: function () {
      return '<div class="center"><div class="spin"></div><h2>' + t('workTitle') + '</h2><p>' + t('workSub') + '</p></div>';
    },
    result: function () {
      var p = s.pay, ok = p.status === 'done';
      function line(a, b) { return '<div><span>' + a + '</span><b>' + b + '</b></div>'; }
      return '<div class="result ' + (ok ? 'ok' : 'wait') + '"><h2>' + t(ok ? 'okTitle' : 'waitTitle') + '</h2><p>' + t(ok ? 'okSub' : 'waitSub') + '</p></div>' +
        '<div class="paper"><h3>' + t('receipt') + ' <bdi>' + p.no + '</bdi></h3>' +
        line(t('apartment'), '<bdi>' + p.unit + '</bdi>') + line(t('type'), t(p.type)) +
        line(t('amount'), money(p.amount)) + line(t('time'), '<bdi>' + p.time + '</bdi>') +
        line(t('status'), t(ok ? 'stOk' : 'stWait')) + '</div>' +
        '<button class="big primary push" data-do="home">' + t('finish') + '</button>';
    }
  };
  var STEP = { apt: 1, confirm: 2, type: 3, cash: 4 };

  function render() {
    var scr = $('screen');
    scr.lang = lang; scr.dir = TEXT[lang].dir;
    $('view').innerHTML = VIEWS[s.view]();
    var step = STEP[s.view] || 0;
    $('steps').style.visibility = step ? 'visible' : 'hidden';
    Array.prototype.forEach.call($('steps').children, function (el, i) { el.className = i < step ? 'on' : ''; });
    $('cancelBtn').textContent = t('cancel');
    $('cancelBtn').hidden = !step || s.cash > 0;
    renderDesk();
  }

  function renderDesk() {
    var ready = s.view === 'cash';
    $('cashHint').textContent = ready ? 'Tap a note to put it in the machine.' : 'The cash slot opens at the last step, after you choose an apartment on the screen.';
    Array.prototype.forEach.call($('notes').children, function (b) { b.disabled = !ready; });
    function sum(list) { return num(list.reduce(function (a, p) { return a + p.amount; }, 0)) + ' IQD'; }
    // Notes already inserted are in the box even before the tenant finishes.
    var open = s.pay ? [] : [{ amount: s.cash }];
    $('tBox').textContent = sum(payments.concat(open));
    $('tDone').textContent = sum(payments.filter(function (p) { return p.status === 'done'; }));
    $('tWait').textContent = sum(payments.filter(function (p) { return p.status === 'wait'; }));
    var label = { work: 'Charging now', done: 'Charged', wait: 'Not confirmed' };
    $('rows').innerHTML = payments.length ? payments.slice().reverse().map(function (p) {
      return '<div class="row"><span>' + p.unit + ', ' + TEXT.en[p.type] + '</span><b>' + num(p.amount) + ' IQD</b>' +
        '<small>' + p.no + ', ' + p.time + '</small><small class="st-' + p.status + '">' + (p.byStaff ? 'Charged, checked by staff' : label[p.status]) + '</small>' +
        (p.status === 'wait' ? '<button type="button" data-fix="' + p.no + '">Staff checked it, now charged</button>' : '') + '</div>';
    }).join('') : '<p class="hint">No payments yet.</p>';
  }

  function insert(value) {
    if (s.view !== 'cash') return;
    stillHere();
    s.msg = '';
    if (!online()) s.msg = 'noNet';
    else if (!value) s.msg = 'badNote';
    else s.cash += value;
    render();
  }

  // The payment is saved before charging starts, and a charge is tried once only.
  function charge() {
    if (s.view !== 'cash' || !s.cash) return;
    var p = {
      no: 'D-' + String(payments.length + 1).padStart(4, '0'), unit: unit(), type: s.type, amount: s.cash,
      time: new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), status: 'work'
    };
    payments.push(p);
    s.pay = p;
    go('work');
    setTimeout(function () {
      p.status = online() && !$('failNext').checked ? 'done' : 'wait';
      idleSecs = 0;
      go('result');
    }, WORK_MS);
  }

  var ACTIONS = {
    lang: function (v) { lang = v; go('apt'); },
    building: function (v) { s.building = v; go('apt'); },
    key: function (v) { if (s.apt.length < 4 && !(v === '0' && !s.apt)) s.apt += v; go('apt'); },
    del: function () { s.apt = s.apt.slice(0, -1); go('apt'); },
    aptNext: function () { if (aptExists(s.apt)) go('confirm'); else { s.msg = 'aptBad'; render(); } },
    go: go,
    type: function (v) { s.type = v; go('cash'); },
    charge: charge,
    home: home
  };

  function stillHere() { idleSecs = 0; counting = false; $('idle').hidden = true; }
  function tick() {
    if (s.view === 'home' || s.view === 'work') { stillHere(); return; }
    idleSecs++;
    if (s.view === 'result') { if (idleSecs >= RESULT_CLOSE) { stillHere(); home(); } return; }
    var left = IDLE_AFTER + IDLE_COUNT - idleSecs;
    if (left <= 0) { stillHere(); if (s.cash) charge(); else home(); return; }
    if (idleSecs < IDLE_AFTER) return;
    $('idleTitle').textContent = t('idleTitle');
    $('idleText').textContent = t(s.cash ? 'idlePay' : 'idleHome').replace('{n}', left);
    $('idleBtn').textContent = t('idleBtn');
    if (!counting) { counting = true; $('idle').hidden = false; $('idleBtn').focus(); }
  }

  $('notes').innerHTML = NOTES.map(function (n) { return '<button type="button" data-note="' + n + '">' + num(n) + '</button>'; }).join('') +
    '<button type="button" data-note="0">Damaged note</button>';
  $('notes').addEventListener('click', function (e) {
    var b = e.target.closest('[data-note]'); if (b) insert(Number(b.dataset.note));
  });
  $('view').addEventListener('click', function (e) {
    var b = e.target.closest('[data-do]'); if (b && !b.disabled) ACTIONS[b.dataset.do](b.dataset.v);
  });
  $('screen').addEventListener('pointerdown', function () { if (!counting) idleSecs = 0; });
  $('idleBtn').addEventListener('click', stillHere);
  $('cancelBtn').addEventListener('click', home);
  $('offline').addEventListener('change', render);
  $('rows').addEventListener('click', function (e) {
    var b = e.target.closest('[data-fix]'); if (!b) return;
    var p = payments.find(function (x) { return x.no === b.dataset.fix; });
    p.status = 'done'; p.byStaff = true; renderDesk();
  });
  home();
  setInterval(tick, 1000);
})();
