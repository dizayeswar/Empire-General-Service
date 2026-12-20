/* Warehouse managers' phone guide (same idea as the HR leave phone tour).
 * Offers itself once per account, then opens from Settings > Guide. It moves between the real
 * tabs and lights up the real buttons; it never presses View / Print and changes no data.
 * English, Arabic, Kurdish. Button names stay in English because the screens are in English.
 * Needs (from warehouse.html): whSwitchTab, whmCloseSettings_, body.wh-team-app.
 */
(function () {
  var LANG_KEY = 'empire_whm_guide_lang';
  var LANGS = [['en', 'English'], ['ar', 'العربية'], ['ku', 'کوردی']];
  var _open = false, _offer = false, _offered = false, _index = 0, _tick = null, _el = null;

  var UI = {
    en: { offerT: 'Guide', offerB: 'A short guide to your Warehouse screens. It only shows you around and does not change anything.', start: 'Start', later: 'Not now', back: 'Back', next: 'Next', close: 'Close', done: 'Done', step: 'Step {i} of {n}', again: 'You can open this guide again any time: Settings, then Guide.' },
    ar: { offerT: 'الدليل', offerB: 'دليل قصير لشاشات المستودع الخاصة بك. يعرض لك الشاشات فقط ولا يغيّر أي شيء.', start: 'ابدأ', later: 'ليس الآن', back: 'رجوع', next: 'التالي', close: 'إغلاق', done: 'تم', step: 'الخطوة {i} من {n}', again: 'يمكنك فتح هذا الدليل في أي وقت: Settings ثم Guide.' },
    ku: { offerT: 'ڕێبەر', offerB: 'ڕێبەرێکی کورت بۆ شاشەکانی کۆگا. تەنها شاشەکانت پیشان دەدات و هیچ شتێک ناگۆڕێت.', start: 'دەستپێکردن', later: 'ئێستا نا', back: 'گەڕانەوە', next: 'دواتر', close: 'داخستن', done: 'تەواو', step: 'هەنگاوی {i} لە {n}', again: 'هەر کاتێک بتەوێت دەتوانیت ئەم ڕێبەرە بکەیتەوە: Settings پاشان Guide.' }
  };

  /* tab = screen to open, at = what to light up (first one that is visible) */
  var STEPS = [
    { tab: 'dash', at: ['#whmDock'],
      en: ['The bottom bar', 'Move between your screens here: Dashboard, Goods issue, WH invoices and Settings.'],
      ar: ['الشريط السفلي', 'تنقّل بين شاشاتك من هنا: Dashboard و Goods issue و WH invoices و Settings.'],
      ku: ['شریتی خوارەوە', 'لێرەوە لە نێوان شاشەکانت بگۆڕە: Dashboard، Goods issue، WH invoices و Settings.'] },
    { tab: 'dash', at: ['#whmPeriodDash'],
      en: ['Choose the month', 'A month runs from the 26th to the 25th. The month you choose here is used on all your screens.'],
      ar: ['اختر الشهر', 'يبدأ الشهر من يوم 26 وينتهي يوم 25. الشهر الذي تختاره هنا يُستخدم في كل شاشاتك.'],
      ku: ['مانگ هەڵبژێرە', 'مانگ لە ڕۆژی 26 دەست پێدەکات تا ڕۆژی 25. ئەو مانگەی لێرە هەڵیدەبژێریت لە هەموو شاشەکانت بەکاردێت.'] },
    { tab: 'dash', at: ['#whmDash .whm-tiles', '#whmDash'],
      en: ['Month totals', 'Your issue notes, invoices, and invoice amounts in IQD and USD. ▲ is more than last month, ▼ is less.'],
      ar: ['مجاميع الشهر', 'عدد أوراق الصرف والفواتير، ومبالغ الفواتير بالدينار والدولار. ▲ أكثر من الشهر الماضي، ▼ أقل.'],
      ku: ['کۆی مانگ', 'ژمارەی Issue notes و پسوولەکان، لەگەڵ بڕی پسوولەکان بە دینار و دۆلار. ▲ زیاترە لە مانگی پێشوو، ▼ کەمترە.'] },
    { tab: 'dash', at: ['#whmDash .whm-donut-wrap', '#whmDash'],
      en: ['Internal / External', 'How many of the month\'s issue notes are Internal and how many are External.'],
      ar: ['Internal / External', 'كم من أوراق الصرف في هذا الشهر داخلية (Internal) وكم منها خارجية (External).'],
      ku: ['Internal / External', 'چەند لە Issue notes ی ئەم مانگە ناوخۆیین (Internal) و چەندیان دەرەکین (External).'] },
    { tab: 'dash', at: ['#whmDash .whm-trend', '#whmDash'],
      en: ['Last 6 months', 'Tap a month to see its number. Issue notes shows how many notes; IQD shows the invoice amounts.'],
      ar: ['آخر 6 أشهر', 'اضغط على أي شهر لترى رقمه. Issue notes يعرض عدد الأوراق، و IQD يعرض مبالغ الفواتير.'],
      ku: ['6 مانگی کۆتایی', 'پەنجە لە مانگێک بدە بۆ بینینی ژمارەکەی. Issue notes ژمارەی کاغەزەکان پیشان دەدات، IQD بڕی پسوولەکان.'] },
    { tab: 'dash', at: ['#whmDash .whm-dash-card:nth-of-type(4)', '#whmDash'],
      en: ['Top spare parts', 'The 5 items your team took most this month. The number is the quantity, not the price.'],
      ar: ['أكثر المواد استخدامًا', 'أكثر 5 مواد أخذها فريقك هذا الشهر. الرقم هو الكمية وليس السعر.'],
      ku: ['زۆرترین پارچەکان', 'ئەو 5 پارچەیەی تیمەکەت لەم مانگەدا زۆرترین بڕی لێ بردووە. ژمارەکە بڕە، نرخ نییە.'] },
    { tab: 'team', at: ['#whmTypeSeg'],
      en: ['Goods issue', 'Your team\'s finished issue notes. Show All, only Internal, or only External.'],
      ar: ['Goods issue', 'أوراق الصرف المنتهية لفريقك. اعرض الكل (All) أو Internal فقط أو External فقط.'],
      ku: ['Goods issue', 'Issue notes ی تەواوبووی تیمەکەت. هەمووی (All)، یان تەنها Internal، یان تەنها External پیشان بدە.'] },
    { tab: 'team', at: ['#whTeamSearch'],
      en: ['Find a note', 'Type the requester\'s name, the request number or the property.'],
      ar: ['ابحث عن ورقة', 'اكتب اسم مقدّم الطلب أو رقم الطلب أو رقم العقار.'],
      ku: ['گەڕان بۆ کاغەزێک', 'ناوی داواکار، ژمارەی داواکاری یان ژمارەی موڵکەکە بنووسە.'] },
    { tab: 'team', at: ['#whTeamList .whm-card', '#whTeamList'],
      en: ['Open a note', 'Each card is one note. View shows its items and quantities. Print prints the full paper. You cannot change a note here.'],
      ar: ['افتح ورقة', 'كل بطاقة هي ورقة واحدة. View يعرض المواد والكميات، و Print يطبع الورقة كاملة. لا يمكنك تغيير الورقة من هنا.'],
      ku: ['کردنەوەی کاغەزێک', 'هەر کارتێک یەک کاغەزە. View پارچەکان و بڕەکانیان پیشان دەدات، Print کاغەزەکە بە تەواوی چاپ دەکات. لێرە ناتوانیت کاغەز بگۆڕیت.'] },
    { tab: 'spusage', at: ['#wh-tab-spusage .whm-seg'],
      en: ['SP usage', 'Tap SP usage to see every spare part in your team\'s notes for the month, added up by item code.'],
      ar: ['SP usage', 'اضغط SP usage لترى كل قطع الغيار في أوراق فريقك لهذا الشهر، مجموعة حسب رمز المادة.'],
      ku: ['SP usage', 'پەنجە لە SP usage بدە بۆ بینینی هەموو پارچەکانی ناو کاغەزەکانی تیمەکەت لەم مانگەدا، کۆکراوە بەپێی کۆدی پارچە.'] },
    { tab: 'teaminv', at: ['#whmInvTotals .whm-count', '#whmInvTotals', '#whmInvSeg'],
      en: ['WH invoices', 'Your department\'s invoices and their totals. Green means more than last month, red means less.'],
      ar: ['WH invoices', 'فواتير قسمك ومجاميعها. الأخضر يعني أكثر من الشهر الماضي، والأحمر يعني أقل.'],
      ku: ['WH invoices', 'پسوولەکانی بەشەکەت و کۆی گشتییان. سەوز واتە زیاتر لە مانگی پێشوو، سوور واتە کەمتر.'] },
    { tab: 'teaminv', at: ['#whmInvList .whm-card', '#whmInvList'],
      en: ['Open an invoice', 'Tap View to see the amount, the property and the spare parts. Use the search box above to find an invoice.'],
      ar: ['افتح فاتورة', 'اضغط View لترى المبلغ والعقار وقطع الغيار. استخدم مربع البحث في الأعلى للعثور على فاتورة.'],
      ku: ['کردنەوەی پسوولەیەک', 'پەنجە لە View بدە بۆ بینینی بڕی پارە، موڵکەکە و پارچەکان. بۆ دۆزینەوەی پسوولە، خانەی گەڕانی سەرەوە بەکاربهێنە.'] },
    { tab: 'teaminv', at: ['#whmRefresh'],
      en: ['Refresh', 'Tap this to load the newest notes or invoices.'],
      ar: ['تحديث', 'اضغط هنا لتحميل أحدث الأوراق أو الفواتير.'],
      ku: ['نوێکردنەوە', 'پەنجە لێرە بدە بۆ هێنانی نوێترین کاغەز یان پسوولە.'] },
    { tab: 'dash', at: ['#whmDock [data-whm="settings"]'], last: true,
      en: ['Settings', 'Change between light and dark, go back to the Portal, or log out.'],
      ar: ['Settings', 'غيّر بين الوضع الفاتح والداكن، أو ارجع إلى Portal، أو سجّل الخروج.'],
      ku: ['Settings', 'گۆڕین لە نێوان ڕووناک و تاریک، گەڕانەوە بۆ Portal، یان چوونەدەرەوە.'] }
  ];

  var CSS =
    '.wht[hidden],.wht [hidden]{display:none!important;}' +
    '.wht{position:fixed;inset:0;z-index:100050;touch-action:none;overscroll-behavior:contain;}' +
    '.wht-shade{position:absolute;inset:0;background:rgba(16,8,20,.6);}' +
    '.wht.has-hole .wht-shade{background:transparent;}' +
    '.wht-hole{position:fixed;border-radius:18px;box-shadow:0 0 0 9999px rgba(16,8,20,.6);outline:2px solid #fff;pointer-events:none;}' +
    '.wht-card{position:fixed;left:12px;right:12px;max-width:420px;margin:0 auto;box-sizing:border-box;padding:16px;background:#fff;color:#1a1020;border-radius:18px;box-shadow:0 12px 32px rgba(0,0,0,.3);}' +
    '[data-theme="dark"] .wht-card{background:#232a3d;color:#f3f4f8;}' +
    '.wht-top{display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 8px;}' +
    '.wht-kick{font-size:12px;font-weight:700;opacity:.7;}' +
    '.wht-langs{display:flex;gap:2px;margin-inline-start:auto;}' +
    '.wht .wht-langs button{margin:0;padding:6px 9px;border:0;border-radius:999px;background:transparent;color:inherit;font-size:12px!important;font-weight:700;box-shadow:none;transform:none;}' +
    '.wht .wht-langs button[aria-pressed="true"]{background:rgba(141,1,93,.14);color:#8d015d;}' +
    '[data-theme="dark"] .wht .wht-langs button[aria-pressed="true"]{background:rgba(243,182,216,.2);color:#f3b6d8;}' +
    '.wht-card h3{margin:0 0 6px;font-size:18px!important;line-height:1.35;color:inherit;}' +
    '.wht-card p{margin:0;font-size:15px;line-height:1.5;color:inherit;}' +
    '.wht-card p.wht-again{margin-top:8px;font-weight:700;}' +
    '.wht-acts{display:flex;gap:8px;margin-top:14px;}' +
    '.wht .wht-acts button{flex:1 1 0;margin:0;min-height:44px;padding:8px;border:1px solid #d9b3cb;background:transparent;color:#8d015d;font-weight:700;box-shadow:none;transform:none;}' +
    '[data-theme="dark"] .wht .wht-acts button{color:#f3b6d8;border-color:#6b5266;}' +
    '.wht .wht-acts button.wht-go,[data-theme="dark"] .wht .wht-acts button.wht-go{background:#8d015d;border-color:#8d015d;color:#fff;}' +
    '@media print{.wht{display:none!important;}}';

  function onPhone() {
    return document.body.classList.contains('wh-team-app') && window.matchMedia('(max-width:840px)').matches;
  }
  function seenKey() {
    var u = typeof empireGetUser === 'function' ? (empireGetUser() || '') : '';
    return 'empire_whm_guide_v1:' + String(u).toLowerCase();
  }
  function seen() { try { return localStorage.getItem(seenKey()) === '1'; } catch (e) { return false; } }
  function markSeen() { try { localStorage.setItem(seenKey(), '1'); } catch (e) {} }
  function lang() {
    var l = '';
    try { l = localStorage.getItem(LANG_KEY); } catch (e) {}
    return UI[l] ? l : 'en';
  }

  function build() {
    if (_el) return;
    var s = document.createElement('style');
    s.textContent = CSS;
    document.head.appendChild(s);
    _el = document.createElement('div');
    _el.className = 'wht no-print';
    _el.hidden = true;
    _el.innerHTML = '<div class="wht-shade"></div><div class="wht-hole" hidden></div>' +
      '<div class="wht-card" role="dialog" aria-modal="true" aria-labelledby="whtTitle" aria-describedby="whtBody">' +
        '<div class="wht-top"><span class="wht-kick"></span><div class="wht-langs">' +
          LANGS.map(function (l) { return '<button type="button" data-l="' + l[0] + '">' + l[1] + '</button>'; }).join('') +
        '</div></div>' +
        '<h3 id="whtTitle"></h3><p id="whtBody"></p><p class="wht-again" hidden></p>' +
        '<div class="wht-acts"><button type="button" data-a="back"></button><button type="button" data-a="close"></button>' +
        '<button type="button" data-a="next" class="wht-go"></button></div></div>';
    document.body.appendChild(_el);
    _el.addEventListener('click', function (e) {
      e.stopPropagation();
      var b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-l')) {
        try { localStorage.setItem(LANG_KEY, b.getAttribute('data-l')); } catch (err) {}
        text(); place(true);
        return;
      }
      var a = b.getAttribute('data-a');
      if (a === 'close') finish();
      else if (a === 'back') show(_index - 1);
      else if (_offer) begin();
      else if (_index === STEPS.length - 1) finish();
      else show(_index + 1);
    });
  }
  function q(sel) { return _el.querySelector(sel); }

  function text() {
    var l = lang(), u = UI[l], st = STEPS[_index], rtl = l !== 'en';
    var card = q('.wht-card');
    card.dir = rtl ? 'rtl' : 'ltr';
    card.lang = l === 'ku' ? 'ckb' : l;
    _el.querySelectorAll('[data-l]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-l') === l ? 'true' : 'false');
    });
    q('.wht-kick').textContent = _offer ? '' : u.step.replace('{i}', _index + 1).replace('{n}', STEPS.length);
    q('#whtTitle').textContent = _offer ? u.offerT : st[l][0];
    q('#whtBody').textContent = _offer ? u.offerB : st[l][1];
    var ag = q('.wht-again');
    ag.hidden = _offer || !st.last;
    ag.textContent = u.again;
    var back = q('[data-a="back"]');
    back.hidden = _offer || _index === 0;
    back.textContent = u.back;
    q('[data-a="close"]').textContent = _offer ? u.later : u.close;
    q('[data-a="close"]').hidden = !_offer && !!st.last;
    q('[data-a="next"]').textContent = _offer ? u.start : (st.last ? u.done : u.next);
  }

  function target() {
    if (_offer) return null;
    var at = STEPS[_index].at;
    for (var i = 0; i < at.length; i++) {
      var el = document.querySelector(at[i]);
      if (el && el.getClientRects().length && el.offsetHeight > 0) return el;
    }
    return null;
  }

  /* Lights up the target and puts the card on the side with more room.
     Runs again while a step is open, because lists and charts finish loading late. */
  function place(scroll) {
    if (!_open) return;
    var card = q('.wht-card'), hole = q('.wht-hole'), el = target();
    var vh = window.innerHeight, ch = card.offsetHeight;
    _el.classList.toggle('has-hole', !!el);
    hole.hidden = !el;
    if (!el) {
      card.style.bottom = 'auto';
      card.style.top = Math.max(12, (vh - ch) / 2) + 'px';
      return;
    }
    var fixed = !!el.closest('#whmDock');
    var r = el.getBoundingClientRect();
    if (!fixed && (scroll || r.top < 0 || r.top > vh - ch - 60)) {
      window.scrollBy({ top: r.top - 76, behavior: 'instant' });
      r = el.getBoundingClientRect();
    }
    var below = vh - r.bottom >= r.top;
    if (below) { card.style.top = 'auto'; card.style.bottom = 'calc(12px + env(safe-area-inset-bottom,0px))'; }
    else { card.style.bottom = 'auto'; card.style.top = 'calc(12px + env(safe-area-inset-top,0px))'; }
    var c = card.getBoundingClientRect();
    var top = Math.max(4, r.top - 6), bottom = Math.min(vh - 4, r.bottom + 6);
    if (below) bottom = Math.min(bottom, c.top - 10); else top = Math.max(top, c.bottom + 10);
    hole.style.left = Math.max(4, r.left - 6) + 'px';
    hole.style.width = Math.min(window.innerWidth - 8, r.width + 12) + 'px';
    hole.style.top = top + 'px';
    hole.style.height = Math.max(24, bottom - top) + 'px';
  }

  function show(i) {
    if (i < 0 || i >= STEPS.length) return;
    _index = i;
    var pane = document.getElementById('wh-tab-' + STEPS[i].tab);
    if (pane && !pane.classList.contains('active')) {
      whSwitchTab(null, STEPS[i].tab);
      window.scrollTo(0, 0);
    }
    text();
    place(true);
    q('[data-a="next"]').focus({ preventScroll: true });
  }

  function openLayer() {
    build();
    _open = true;
    _el.hidden = false;
    clearInterval(_tick);
    _tick = setInterval(function () {
      if (!document.body.classList.contains('wh-team-app')) { finish(); return; }
      place(false);
    }, 300);
  }
  function begin() {
    if (!onPhone()) return;
    _offer = false;
    markSeen();
    if (typeof whmCloseSettings_ === 'function') whmCloseSettings_();
    /* an open note / invoice hides the lists, so go back to the list first */
    if (typeof whmNoteCloseDetail_ === 'function') whmNoteCloseDetail_();
    if (typeof whmInvCloseDetail_ === 'function') whmInvCloseDetail_();
    openLayer();
    show(0);
  }
  function finish() {
    if (!_open) return;
    clearInterval(_tick);
    _open = false;
    _offer = false;
    markSeen();
    _el.hidden = true;
    whSwitchTab(null, 'dash');
    window.scrollTo(0, 0);
  }

  window.whmGuideStart_ = begin;
  window.whmGuideMaybeOffer_ = function () {
    if (_open || _offered || !onPhone() || seen()) return;
    _offered = true;
    _offer = true;
    openLayer();
    text();
    place(false);
    q('[data-a="next"]').focus({ preventScroll: true });
  };

  document.addEventListener('keydown', function (e) { if (_open && e.key === 'Escape') finish(); });
  window.addEventListener('resize', function () { place(false); });
})();
