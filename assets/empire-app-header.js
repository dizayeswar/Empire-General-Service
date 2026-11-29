/* Empire General Service — shared app header for department pages on phones.
 * Adds: back arrow + department name + E2/E3, a card with the signed-in person's name and job title
 * (empire-api getMyProfile, read from the HR Employees list), and the hub's bottom tab bar.
 * The page's own sections become one swipeable row of pills (CSS in empire-app-header.css).
 * Shown only at phone width; computers keep the old sidebar. Not used on HR or Charging pages.
 */
(function () {
  var PROFILE_KEY = 'empire_my_profile_v1';
  var ICONS = {
    back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="m12 19-7-7 7-7"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function token() { return typeof empireGetToken === 'function' ? empireGetToken() : ''; }
  function user() { return (typeof empireGetUser === 'function' && empireGetUser()) || ''; }
  function company() { return typeof empireGetCompany === 'function' ? empireGetCompany() : 'E2'; }

  /* "akam.edris.abbas" → "Akam Edris Abbas" */
  function prettyName(u) {
    return String(u || '').split(/[._\-\s]+/).filter(Boolean).map(function (w) {
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join(' ');
  }

  function initials(name) {
    var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    return (parts[0].charAt(0) + (parts.length > 1 ? parts[1].charAt(0) : '')).toUpperCase();
  }

  function roleLabel() {
    var r = (typeof empireGetRole === 'function' && empireGetRole()) || '';
    return r ? r.charAt(0).toUpperCase() + r.slice(1) : '';
  }

  function cacheKey() { return PROFILE_KEY + ':' + user() + ':' + company(); }

  function readCache() {
    try {
      var o = JSON.parse(sessionStorage.getItem(cacheKey()) || 'null');
      return o && o.at && Date.now() - o.at < 6 * 3600e3 ? o.profile : null;
    } catch (e) { return null; }
  }

  function writeCache(p) {
    try { sessionStorage.setItem(cacheKey(), JSON.stringify({ at: Date.now(), profile: p })); } catch (e) {}
  }

  function fetchProfile() {
    var body = { action: 'getMyProfile', token: token() };
    var req = typeof fetchJSONRetry === 'function'
      ? fetchJSONRetry(body, 1, 20000)
      : fetch(GOOGLE_SCRIPT_URL, { method: 'POST', body: JSON.stringify(Object.assign(body, { company: company() })) }).then(function (r) { return r.json(); });
    return req.then(function (d) {
      if (!d || d.ok === false) return null;
      var p = d.found ? { name: d.name || '', jobTitle: d.jobTitle || '' } : { name: '', jobTitle: '' };
      writeCache(p);
      return p;
    }).catch(function () { return null; });
  }

  function personCardHtml(p) {
    var name = (p && p.name) || prettyName(user()) || 'User';
    var sub = (p && p.jobTitle) || roleLabel();
    return '<span class="eh-avatar">' + esc(initials(name)) + '</span>' +
      '<span class="eh-person-text"><strong>' + esc(name) + '</strong>' +
      (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span>';
  }

  var TITLES = { 'cleaning-dashboard.html': 'Cleaning' };

  function deptTitle() {
    var page = location.pathname.split('/').pop();
    if (TITLES[page]) return TITLES[page];
    var h = document.querySelector('.side-title h1') || document.querySelector('.dt-desk-head h1') || document.querySelector('h1');
    var t = h ? h.textContent : document.title.split('—')[0];
    return String(t || '').replace(/^[^A-Za-z0-9؀-ۿ]+/, '').trim();
  }

  function goHub(tab) {
    try { sessionStorage.setItem('hub_mtab', tab); } catch (e) {}
    location.href = 'index.html';
  }

  function build() {
    if (document.getElementById('ehHead')) return true;
    if (!token()) return false;
    var shell = document.querySelector('.app-shell');
    if (!shell || shell.offsetParent === null) return false;

    document.body.classList.add('eh-on');
    var head = document.createElement('div');
    head.id = 'ehHead';
    head.className = 'eh-head';
    head.innerHTML =
      '<div class="eh-row">' +
        '<a class="eh-back" href="index.html" aria-label="Back to home">' + ICONS.back + '</a>' +
        '<h1 class="eh-title">' + esc(deptTitle()) + '</h1>' +
        '<span class="eh-co">' + esc(company()) + '</span>' +
      '</div>' +
      '<div class="eh-person" id="ehPerson">' + personCardHtml(readCache()) + '</div>';
    shell.parentNode.insertBefore(head, shell);

    var bar = document.createElement('nav');
    bar.className = 'eh-tabbar';
    bar.setAttribute('aria-label', 'Main');
    bar.innerHTML =
      '<button type="button" data-hub="home"><span class="eh-tab-ico">' + ICONS.home + '</span>Home</button>' +
      '<button type="button" data-hub="depts" aria-current="page"><span class="eh-tab-ico">' + ICONS.grid + '</span>Departments</button>' +
      '<button type="button" data-hub="account"><span class="eh-tab-ico">' + ICONS.user + '</span>Account</button>';
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('[data-hub]');
      if (b) goHub(b.getAttribute('data-hub'));
    });
    document.body.appendChild(bar);

    if (!readCache()) {
      fetchProfile().then(function (p) {
        var box = document.getElementById('ehPerson');
        if (box && p) box.innerHTML = personCardHtml(p);
      });
    }
    return true;
  }

  function boot() {
    if (build()) return;
    /* Pages show the app after their own login check; wait for it (up to 2 minutes). */
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (build() || tries > 240) clearInterval(t);
    }, 500);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
