/* Empire EGS — service worker (cache + Firebase background push) */
var CACHE_VERSION = '2026-12-16-fresh-pages';
var CACHE_NAME = 'empire-egs-' + CACHE_VERSION;
var NOTIFY_ICON = 'https://dizayeswar.github.io/Empire-General-Service/icons/icon-192.png';
var NOTIFY_BASE = 'https://dizayeswar.github.io/Empire-General-Service/civil-issue.html';

function notifyUrlForData_(data) {
  var page = data && (data.deptPage || data.jobPage);
  if (page) {
    if (String(page).indexOf('.html') === -1) page = String(page) + '.html';
    var base = 'https://dizayeswar.github.io/Empire-General-Service/' + page;
    var issueId = data && (data.issueId || data.jobId);
    if (issueId) return base + '?job=' + encodeURIComponent(String(issueId));
    return base;
  }
  var issueId2 = data && (data.issueId || data.jobId);
  if (issueId2) return NOTIFY_BASE + '?job=' + encodeURIComponent(String(issueId2));
  return NOTIFY_BASE;
}

importScripts('./assets/firebase-sw-config.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

self.addEventListener('push', function (event) {
  var data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) { return; }
  if (!data || (data.type !== 'hr_assign' && data.type !== 'dtask_assign' && data.type !== 'e3m_task' && data.type !== 'corridor_case')) return;
  var issueId = data.issueId || data.jobId || '';
  var url = notifyUrlForData_(data);
  event.waitUntil(self.registration.showNotification(data.title || (data.type === 'dtask_assign' || data.type === 'e3m_task' ? 'New task' : data.type === 'corridor_case' ? 'New penalty case' : 'Leave paper assigned'), {
    body: data.body || '',
    icon: NOTIFY_ICON,
    badge: NOTIFY_ICON,
    data: { url: url, issueId: issueId },
    tag: issueId ? ('empire-' + issueId) : 'empire-hr',
    renotify: true
  }));
});

if (typeof FIREBASE_SW_CONFIG !== 'undefined' && FIREBASE_SW_CONFIG && FIREBASE_SW_CONFIG.apiKey) {
  firebase.initializeApp(FIREBASE_SW_CONFIG);
  firebase.messaging().onBackgroundMessage(function (payload) {
    var data = payload && payload.data;
    // A web-push alert (E3 Maintenance, HR, Send Task) is already shown by the 'push' listener above.
    // Firebase sees it too but without its details: showing it again gave a second, empty "New job assigned".
    if (!data || !data.title) return;
    var title = data.title;
    var body = (data && data.body) || '';
    var issueId = (data && (data.issueId || data.jobId)) || '';
    var url = notifyUrlForData_(data || {});
    return self.registration.showNotification(title, {
      body: body,
      icon: NOTIFY_ICON,
      badge: NOTIFY_ICON,
      data: { url: url, issueId: issueId },
      tag: issueId ? ('empire-' + issueId) : 'empire-job',
      renotify: true
    });
  });
}

var PRECACHE = [
  './',
  './index.html',
  './civil-issue.html',
  './electric-issue.html',
  './electrical.html',
  './civil-department.html',
  './cleaning-dashboard.html',
  './cleaning-mobile.html',
  './admin.html',
  './admin-users.html',
  './asaas.html',
  './ups.html',
  './hr-department.html',
  './hr-leave.html',
  './charging-electricity.html',
  './config.js',
  './manifest.webmanifest',
  './logo.png',
  './logo-light.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './firebase-messaging-sw.js',
  './service-worker.js',
  './assets/firebase-sw-config.js',
  './assets/empire.css',
  './assets/empire-hub.css',
  './assets/empire-dept.css',
  './assets/empire-civil-worker.css',
  './assets/empire-cleaning.css',
  './assets/cleaning-mobile.css',
  './assets/empire-core.js',
  './assets/empire-api.js',
  './assets/empire-auth.js',
  './assets/empire-storage.js',
  './assets/empire-hub-stats.js',
  './assets/empire-pwa.js',
  './assets/empire-sw-update.js',
  './assets/empire-push.js',
  './assets/empire-offline-queue.js',
  './assets/issue-tracker.js',
  './assets/issue-configs.js',
  './assets/empire-worker-field-report.js',
  './assets/empire-worker-i18n.js',
  './assets/cleaning-mobile-app.js',
  './assets/cleaning-mobile-i18n.js',
  './assets/empire-ups.css',
  './assets/empire-ups-app.js',
  './assets/ups-seed.json',
  './assets/empire-hr.css',
  './assets/empire-hr-leave.js',
  './assets/empire-hr-field-i18n.js',
  './assets/empire-hr-tour.js',
  './assets/empire-charging.css',
  './assets/empire-charging.js',
  /* Newer pages (added 2026-12-01) so they open offline too */
  './application.html',
  './car-park.html',
  './cleaning.html',
  './e3-maintenance.html',
  './fire-issue.html',
  './hse-department.html',
  './hse-inspection.html',
  './warehouse.html',
  './assets/application.css',
  './assets/empire-app-header.css',
  './assets/application-app.js',
  './assets/application-portal-sync.js',
  './assets/empire-app-header.js',
  './assets/car-park.css',
  './assets/car-park-app.js',
  './assets/e3-maintenance.css',
  './assets/e3-maintenance-i18n.js',
  './assets/e3-maintenance-app.js',
  './assets/issue-excel-export.js',
  './assets/issue-recycle-bin.js',
  './assets/empire-hse.css',
  './assets/empire-hse-app.js',
  './assets/empire-warehouse.css',
  './assets/empire-warehouse-sp.js',
  './assets/empire-storage.js',
  './send-task.html',
  './assets/send-task.css',
  './assets/send-task-app.js',
  './corridor.html',
  './assets/corridor.css',
  './assets/corridor-i18n.js',
  './assets/corridor-app.js',
  './assets/corridor-dash.js'
];

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var nd = event.notification.data || {};
  var url = nd.url || NOTIFY_BASE;
  var issueId = nd.issueId || '';
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) {
          try {
            list[i].postMessage({ type: 'EMPUSH_OPEN_JOB', issueId: issueId, url: url });
          } catch (e) {}
          if ('navigate' in list[i]) {
            return list[i].navigate(url).then(function () { return list[i].focus(); });
          }
          return list[i].focus();
        }
      }
      if (clients.openWindow) return clients.openWindow(url);
    })
  );
});

self.addEventListener('message', function (event) {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data.type !== 'EMPUSH_SHOW') return;
  event.waitUntil(self.registration.showNotification(event.data.title || 'Empire EGS', {
    body: event.data.body || '',
    icon: NOTIFY_ICON,
    badge: NOTIFY_ICON,
    data: {
      url: event.data.url || NOTIFY_BASE,
      issueId: event.data.issueId || ''
    },
    tag: 'empire-job',
    renotify: true
  }));
});

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.all(PRECACHE.map(function (url) {
        return cache.add(url).catch(function () {});
      }));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  var isUpdate = false;
  event.waitUntil(
    caches.keys().then(function (keys) {
      var old = keys.filter(function (key) { return key.indexOf('empire-egs-') === 0 && key !== CACHE_NAME; });
      isUpdate = old.length > 0;
      return Promise.all(old.map(function (key) { return caches.delete(key); }));
    }).then(function () {
      return self.clients.claim();
    }).then(function () {
      /* First install (first open from the home screen): pages are already fresh, no reload.
         Update: refresh pages in the background only; the open page reloads itself
         (empire-sw-update.js) once nobody is typing. */
      if (!isUpdate) return [];
      return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    }).then(function (list) {
      return Promise.all(list.map(function (client) {
        if (client.focused || client.visibilityState === 'visible') return;
        if (client.navigate) return client.navigate(client.url);
      }));
    })
  );
});

function isApiRequest(url) {
  return url.hostname.indexOf('script.google.com') !== -1 ||
    url.hostname.indexOf('googleusercontent.com') !== -1 ||
    url.hostname.indexOf('api.imgbb.com') !== -1 ||
    url.hostname.indexOf('supabase.co') !== -1;
}

function isCodeAsset(pathname) {
  return /\.(?:css|js)$/i.test(pathname);
}

function putCleanCache_(request, response) {
  if (!response || !response.ok) return Promise.resolve();
  var path = '';
  try { path = new URL(request.url).pathname; } catch (e) { return Promise.resolve(); }
  var isCss = /\.css$/i.test(path);
  var isJs = /\.js$/i.test(path);
  var prepared = (isCss || isJs)
    ? response.clone().text().then(function (text) {
        if (!text) return null;
        if (isCss && text.indexOf('{') === -1) return null;
        var headers = new Headers();
        headers.set('Content-Type', isCss ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8');
        return new Response(text, { status: 200, statusText: 'OK', headers: headers });
      })
    : Promise.resolve(response.clone());
  return prepared.then(function (body) {
    if (!body) return;
    return caches.open(CACHE_NAME).then(function (cache) { return cache.put(request, body); });
  }).catch(function () {});
}

function networkFirst_(request, timeoutMs) {
  var fresh = new Request(request.url, { cache: 'no-cache', credentials: 'same-origin' });
  return fetchWithSwTimeout_(fresh, timeoutMs || 12000).then(function (response) {
    if (response && response.ok) putCleanCache_(request, response);
    if (response && response.ok) return response;
    throw new Error('bad response');
  }).catch(function () {
    return caches.match(request).then(function (hit) {
      return hit || new Response('', { status: 504, statusText: 'Offline' });
    });
  });
}

/* Pages: always ask the server if there is a newer copy (no 10-minute browser reuse).
 * An unchanged page answers "not modified", so this stays fast. */
function freshPage_(request) {
  var fresh;
  try {
    fresh = new Request(request.url, { cache: 'no-cache', credentials: 'same-origin', redirect: 'follow' });
  } catch (e) {
    return fetchWithSwTimeout_(request, 15000);
  }
  return fetchWithSwTimeout_(fresh, 15000).then(function (response) {
    // A redirected answer cannot be used for a page load in some browsers — load the normal way then.
    if (response && response.redirected) return fetchWithSwTimeout_(request, 15000);
    return response;
  });
}

function fetchWithSwTimeout_(request, ms) {
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () { reject(new Error('timeout')); }, ms || 15000);
    fetch(request).then(function (response) {
      clearTimeout(timer);
      resolve(response);
    }).catch(function (err) {
      clearTimeout(timer);
      reject(err);
    });
  });
}

function offlineRetryPage_(path) {
  var again = String(path || './').replace(/["<>]/g, '');
  var html = '<!doctype html><meta charset="utf-8"><title>Empire EGS</title>' +
    '<p style="font-family:Calibri,sans-serif;padding:28px;font-size:16px">Connection problem. You are still signed in on this computer. ' +
    '<a href="' + again + '">Try again</a>.</p>';
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}

function matchPageOrRetry_(url, path) {
  return caches.match(url).then(function (hit) { return hit || offlineRetryPage_(path); });
}

function isHtmlAsset(pathname) {
  return /\.html$/i.test(pathname) || pathname === '/' || /\/$/.test(pathname);
}

function offlineNavigateFallback_(request) {
  var path = new URL(request.url).pathname;
  return caches.match(request).then(function (cached) {
    if (cached) return cached;
    if (path.indexOf('electric-issue') !== -1) return matchPageOrRetry_('./electric-issue.html', path);
    if (path.indexOf('civil-issue') !== -1) return matchPageOrRetry_('./civil-issue.html', path);
    if (path.indexOf('civil-department') !== -1) return matchPageOrRetry_('./civil-department.html', path);
    if (path.indexOf('cleaning-dashboard') !== -1) return matchPageOrRetry_('./cleaning-dashboard.html', path);
    if (path.indexOf('cleaning-mobile') !== -1) return matchPageOrRetry_('./cleaning-mobile.html', path);
    if (path.indexOf('asaas') !== -1) return matchPageOrRetry_('./asaas.html', path);
    if (path.indexOf('electrical') !== -1) return matchPageOrRetry_('./electrical.html', path);
    if (path.indexOf('hr-leave') !== -1) return matchPageOrRetry_('./hr-leave.html', path);
    if (path.indexOf('hr-department') !== -1) return matchPageOrRetry_('./hr-department.html', path);
    if (path.indexOf('charging-electricity') !== -1) return matchPageOrRetry_('./charging-electricity.html', path);
    if (path.indexOf('application') !== -1) return matchPageOrRetry_('./application.html', path);
    if (path.indexOf('car-park') !== -1) return matchPageOrRetry_('./car-park.html', path);
    if (path.indexOf('corridor') !== -1) return matchPageOrRetry_('./corridor.html', path);
    if (path.indexOf('e3-maintenance') !== -1) return matchPageOrRetry_('./e3-maintenance.html', path);
    if (path.indexOf('fire-issue') !== -1) return matchPageOrRetry_('./fire-issue.html', path);
    if (path.indexOf('hse-department') !== -1) return matchPageOrRetry_('./hse-department.html', path);
    if (path.indexOf('hse-inspection') !== -1) return matchPageOrRetry_('./hse-inspection.html', path);
    if (path.indexOf('warehouse') !== -1) return matchPageOrRetry_('./warehouse.html', path);
    if (path.indexOf('cleaning.html') !== -1) return matchPageOrRetry_('./cleaning.html', path);
    if (path.indexOf('index.html') !== -1 || /\/$/.test(path)) return matchPageOrRetry_('./index.html', path);
    return offlineRetryPage_(path);
  });
}

self.addEventListener('fetch', function (event) {
  if (event.request.method !== 'GET') return;
  var url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (isApiRequest(url)) return;

  if (isCodeAsset(url.pathname)) {
    event.respondWith(networkFirst_(event.request, 12000));
    return;
  }

  if (event.request.mode === 'navigate' || isHtmlAsset(url.pathname)) {
    event.respondWith(
      freshPage_(event.request)
        .then(function (response) {
          if (response && response.ok) {
            var copy = response.clone();
            caches.open(CACHE_NAME).then(function (cache) { cache.put(event.request, copy); });
            return response;
          }
          throw new Error('navigate failed');
        })
        .catch(function () {
          return offlineNavigateFallback_(event.request);
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then(function (cached) {
      var network = fetch(event.request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) { cache.put(event.request, copy); });
        }
        return response;
      });
      return cached || network;
    })
  );
});
