/* Empire General Service — admin-only "Mobile view" on the computer.
 * Adds a button to the hub toolbar. It opens the site in a phone-size frame (390 × 844),
 * so the phone CSS runs exactly as on a phone, and the admin can tap through every page
 * without picking up the phone. Pages inside the frame never show the button again.
 * Needs: empire-auth.js (empireIsAdminRole / empireIsAdminSession).
 */
(function () {
  var W = 390, H = 844;
  var ICON = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>';

  function inFrame() {
    try { return window.self !== window.top; } catch (e) { return true; }
  }

  function isAdmin() {
    if (typeof empireIsAdminRole === 'function' && empireIsAdminRole()) return true;
    return typeof empireIsAdminSession === 'function' && !!empireIsAdminSession();
  }

  function addStyles() {
    if (document.getElementById('ppStyles')) return;
    var css =
      '.pp-overlay{position:fixed;inset:0;z-index:100000;background:rgba(15,15,25,.72);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:16px;}' +
      '.pp-bar{display:flex;gap:8px;align-items:center;}' +
      '.pp-bar button{background:#fff;color:#8d015d;border:0;padding:8px 14px;border-radius:50px;font-weight:600;cursor:pointer;font-size:14px;}' +
      '.pp-bar button.pp-close{background:#8d015d;color:#fff;}' +
      '.pp-phone{background:#111;border-radius:44px;padding:12px;box-shadow:0 20px 60px rgba(0,0,0,.5);transform-origin:center center;}' +
      '.pp-phone iframe{display:block;border:0;border-radius:32px;background:#fff;}' +
      'body.pp-open{overflow:hidden;}';
    var s = document.createElement('style');
    s.id = 'ppStyles';
    s.textContent = css;
    document.head.appendChild(s);
  }

  function fitPhone(phone) {
    var room = window.innerHeight - 90;
    var full = H + 24;
    var k = Math.min(1, room / full);
    phone.style.transform = k < 1 ? 'scale(' + k.toFixed(3) + ')' : '';
    phone.style.margin = k < 1 ? (-(full * (1 - k)) / 2) + 'px 0' : '';
  }

  function close() {
    var o = document.getElementById('ppOverlay');
    if (o) o.remove();
    document.body.classList.remove('pp-open');
    window.removeEventListener('resize', onResize);
    document.removeEventListener('keydown', onKey);
  }

  function onResize() {
    var p = document.querySelector('#ppOverlay .pp-phone');
    if (p) fitPhone(p);
  }

  function onKey(e) { if (e.key === 'Escape') close(); }

  function open() {
    addStyles();
    close();
    var o = document.createElement('div');
    o.id = 'ppOverlay';
    o.className = 'pp-overlay';
    o.innerHTML =
      '<div class="pp-bar">' +
        '<button type="button" data-pp="back">‹ Back</button>' +
        '<button type="button" data-pp="home">Home</button>' +
        '<button type="button" data-pp="reload">Reload</button>' +
        '<button type="button" data-pp="close" class="pp-close">Close mobile view</button>' +
      '</div>' +
      '<div class="pp-phone"><iframe title="Mobile view" width="' + W + '" height="' + H + '"></iframe></div>';
    document.body.appendChild(o);
    document.body.classList.add('pp-open');
    var frame = o.querySelector('iframe');
    frame.src = location.pathname + location.search;
    o.addEventListener('click', function (e) {
      if (e.target === o) return close();
      var b = e.target.closest && e.target.closest('[data-pp]');
      if (!b) return;
      var act = b.getAttribute('data-pp');
      try {
        if (act === 'close') close();
        else if (act === 'back') frame.contentWindow.history.back();
        else if (act === 'home') frame.src = 'index.html';
        else if (act === 'reload') frame.contentWindow.location.reload();
      } catch (err) { frame.src = 'index.html'; }
    });
    fitPhone(o.querySelector('.pp-phone'));
    window.addEventListener('resize', onResize);
    document.addEventListener('keydown', onKey);
  }

  /* Puts the button into the given toolbar (or removes it when the account is not admin). */
  window.empirePhonePreviewMount = function (container) {
    var old = document.getElementById('ppBtn');
    if (inFrame() || !isAdmin() || !container) { if (old) old.remove(); return; }
    if (old) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'ppBtn';
    b.className = 'theme-btn';
    b.setAttribute('aria-label', 'Open mobile view');
    b.innerHTML = '<span class="nav-icon">' + ICON + '</span> <span class="lbl">Mobile view</span>';
    b.addEventListener('click', open);
    container.insertBefore(b, container.querySelector('.theme-btn') || null);
  };

  window.empirePhonePreviewOpen = open;
})();
