// Keeps a copy of the app so it opens offline. The network comes first, so a new version is used as soon as it's published.
var NAME = 'life-dashboard-0.8.0', FILES = ['./', 'style.css?v=0.8.0', 'app.js?v=0.8.0', 'figtree.woff2', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(NAME).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('life-dashboard-') === 0 && n !== NAME; }).map(function (n) { return caches.delete(n); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).catch(function () { return caches.match(e.request, { ignoreSearch: e.request.mode === 'navigate' }).then(function (r) { return r || (e.request.mode === 'navigate' ? caches.match('./') : Response.error()); }); }));
});
