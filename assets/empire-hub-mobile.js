/* Empire General Service — hub on phones: app look.
 * Adds a greeting header, a brand hero card, round department shortcuts, an Account tab
 * and a bottom tab bar (Home / Departments / Account). Shown only at phone width
 * (see empire-hub-mobile.css); the desktop hub does not change.
 * Needs (from index.html): categories, canSeeHubTile, renderCompanySwitch-style helpers, hubLogout.
 */

var HM_ICONS = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>',
  grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
  building: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M16 6h.01M12 6h.01M8 10h.01M16 10h.01M12 10h.01M8 14h.01M16 14h.01M12 14h.01"/></svg>'
};

var HM_SHORT = {
  'cleaning': 'Cleaning',
  'civil department,civil issue': 'Civil',
  'hse': 'HSE',
  'electrical department,electric issue': 'Electrical',
  'charging': 'Charging',
  'ups': 'UPS',
  'warehouse': 'Warehouse',
  'asaas': 'A.S.A.A.S',
  'application': 'Application',
  'hr': 'HR',
  'send task': 'Send Task',
  'car park': 'Car Park',
  'e3 maintenance': 'E3 Maintenance',
  'corridor': 'Corridor',
  '__admin__': 'Admin'
};

function hmEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function hmGreeting() {
  var h = new Date().getHours();
  return h < 12 ? 'Good morning' : (h < 18 ? 'Good afternoon' : 'Good evening');
}

function hmSetTab(tab) {
  var view = document.getElementById('adminView');
  if (!view) return;
  view.setAttribute('data-mtab', tab);
  document.querySelectorAll('.m-tab').forEach(function (b) {
    b.setAttribute('aria-selected', b.getAttribute('data-tab') === tab ? 'true' : 'false');
  });
  try { sessionStorage.setItem('hub_mtab', tab); } catch (e) {}
  window.scrollTo(0, 0);
}

function hmOpenCleaning() {
  hmSetTab('depts');
  var tile = document.getElementById('hubCleaningTile');
  if (tile && typeof setCleaningExpanded === 'function') {
    setTimeout(function () {
      setCleaningExpanded(tile, true);
      tile.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 30);
  }
}

function hmThemeRowHtml() {
  var dark = document.documentElement.getAttribute('data-theme') === 'dark';
  return (dark ? HM_ICONS.sun : HM_ICONS.moon) + ' Theme <span class="m-row-end">' + (dark ? 'Dark' : 'Light') + '</span>';
}

function hmCompanyHtml() {
  if (typeof empireCanSwitchCompany !== 'function' || !empireCanSwitchCompany()) return '';
  var cur = empireGetCompany();
  return '<div class="company-switch" role="group" aria-label="Company">' + empireGetCompanies().map(function (c) {
    return '<button type="button" data-m-company="' + c + '" aria-pressed="' + (c === cur ? 'true' : 'false') + '">' + c + '</button>';
  }).join('') + '</div>';
}

/* Build the phone-only parts once; fill them on every hub render. */
function hmEnsureShell() {
  var view = document.getElementById('adminView');
  if (!view || document.getElementById('mHead')) return;
  var main = view.querySelector('.hub-main');

  var head = document.createElement('div');
  head.className = 'm-head m-only';
  head.id = 'mHead';
  view.insertBefore(head, main);

  var home = document.createElement('div');
  home.className = 'm-home m-only';
  home.id = 'mHome';
  main.insertBefore(home, main.firstChild);

  var account = document.createElement('div');
  account.className = 'm-account m-only';
  account.id = 'mAccount';
  main.appendChild(account);

  var bar = document.createElement('nav');
  bar.className = 'm-tabbar m-only';
  bar.setAttribute('aria-label', 'Main');
  bar.innerHTML = [
    ['home', 'Home', HM_ICONS.home],
    ['depts', 'Departments', HM_ICONS.grid],
    ['account', 'Account', HM_ICONS.user]
  ].map(function (t) {
    return '<button type="button" class="m-tab" data-tab="' + t[0] + '" aria-selected="false"><span class="m-tab-ico">' + t[2] + '</span>' + t[1] + '</button>';
  }).join('');
  view.appendChild(bar);
  bar.addEventListener('click', function (e) {
    var b = e.target.closest('.m-tab');
    if (b) hmSetTab(b.getAttribute('data-tab'));
  });

  view.addEventListener('click', function (e) {
    var co = e.target.closest('[data-m-company]');
    if (co) {
      var c = co.getAttribute('data-m-company');
      if (c !== empireGetCompany()) { empireSetCompany(c); showAdminHub(); }
      return;
    }
    if (e.target.closest('[data-m-theme]')) {
      toggleTheme();
      hmRender();
      return;
    }
    if (e.target.closest('[data-m-logout]')) { hubLogout(); return; }
    if (e.target.closest('[data-m-depts]')) { hmSetTab('depts'); return; }
    if (e.target.closest('[data-m-cleaning]')) { e.preventDefault(); hmOpenCleaning(); return; }
    if (e.target.closest('[data-m-install-x]')) {
      try { localStorage.setItem('hub_install_hint_off', String(Date.now())); } catch (e2) {}
      var hint = document.getElementById('mInstall');
      if (hint) hint.remove();
      return;
    }
  });

  var saved = '';
  try { saved = sessionStorage.getItem('hub_mtab') || ''; } catch (e) {}
  hmSetTab(location.hash === '#cleaning' ? 'depts' : (saved || 'home'));
}

function hmIsInstalled() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}

function hmInstallHtml() {
  if (hmIsInstalled()) return '';
  try {
    var off = Number(localStorage.getItem('hub_install_hint_off') || 0);
    if (off && Date.now() - off < 7 * 864e5) return '';
  } catch (e) {}
  /* iPhone only: Android already gets the install banner from empire-pwa.js. */
  if (!/iPhone|iPad|iPod/i.test(navigator.userAgent)) return '';
  var text = 'Tap <b>Share</b> then <b>Add to Home Screen</b> to open it full screen.';
  var action = '';
  return '<div class="m-install" id="mInstall"><img src="icons/icon-192.png" alt="">' +
    '<div style="flex:1;min-width:0;"><strong>Get the Empire EGS app</strong>' + text + '</div>' +
    action + '<button type="button" class="m-install-x" data-m-install-x aria-label="Hide">×</button></div>';
}

function hmRender() {
  hmEnsureShell();
  var user = empireGetUser() || 'user';
  var role = empireGetRole() || '';
  var company = empireGetCompany();
  var initial = user.charAt(0).toUpperCase();
  var dark = document.documentElement.getAttribute('data-theme') === 'dark';

  var head = document.getElementById('mHead');
  if (head) {
    head.innerHTML =
      '<div class="m-avatar">' + hmEsc(initial) + '</div>' +
      '<div class="m-hello"><small>' + hmGreeting() + ',</small><strong>' + hmEsc(user) + '</strong></div>' +
      '<div class="m-head-actions">' + hmCompanyHtml() +
        '<button type="button" class="m-icon-btn" data-m-theme aria-label="Toggle dark or light mode">' + (dark ? HM_ICONS.sun : HM_ICONS.moon) + '</button>' +
      '</div>';
  }

  var tiles = (typeof categories !== 'undefined' ? categories : []).filter(function (c) {
    return canSeeHubTile(c.accessDept, c);
  });
  var home = document.getElementById('mHome');
  if (home) {
    var shortcuts = tiles.map(function (c) {
      var attrs = c.expandable ? ' data-m-cleaning' : '';
      return '<a class="m-sc" href="' + c.link + '"' + attrs + '><span class="m-sc-ico">' + c.icon + '</span>' +
        '<span class="m-sc-name">' + hmEsc(HM_SHORT[c.accessDept] || c.name) + '</span></a>';
    }).join('');
    var dateStr = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Baghdad', weekday: 'long', day: 'numeric', month: 'long' });
    home.innerHTML =
      hmInstallHtml() +
      '<div class="m-hero">' +
        '<div class="m-hero-top"><span class="m-hero-mark"><img src="logo-light.png" alt=""></span>' +
          '<span class="m-hero-brand">Empire General Service</span><span class="m-hero-co">' + hmEsc(company) + '</span></div>' +
        '<h2 class="m-hero-title">Today at a glance</h2>' +
        '<div class="m-hero-sub">' + hmEsc(dateStr) + ' · ' + tiles.length + ' department' + (tiles.length === 1 ? '' : 's') + '</div>' +
        '<button type="button" class="m-hero-btn" data-m-depts>Open my departments</button>' +
      '</div>' +
      (tiles.length ? '<div class="m-section-title">Departments <button type="button" data-m-depts>See all</button></div>' +
        '<div class="m-shortcuts">' + shortcuts + '</div>' : '') +
      '<div class="m-section-title">Today</div>';
  }

  var account = document.getElementById('mAccount');
  if (account) {
    account.innerHTML =
      '<div class="m-account-card"><div class="m-avatar">' + hmEsc(initial) + '</div>' +
        '<strong>' + hmEsc(user) + '</strong><span>' + hmEsc(role) + (role ? ' · ' : '') + hmEsc(company) + '</span></div>' +
      '<div class="m-list">' +
        '<button type="button" data-m-theme>' + hmThemeRowHtml() + '</button>' +
        '<button type="button" data-m-depts>' + HM_ICONS.building + ' My departments <span class="m-row-end">' + tiles.length + '</span></button>' +
        '<button type="button" class="m-danger" data-m-logout>' + HM_ICONS.logout + ' Log out</button>' +
      '</div>';
  }
}
