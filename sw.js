/* Hors connexion + notifications. Monter le numéro en même temps que les ?v= de index.html. */
var CACHE = 'gardes-v1';
var FICHIERS = ['./', 'config.js', 'manifest.json', 'data/calendrier.js', 'assets/style.css', 'assets/app.js', 'assets/repartir.js', 'assets/icon.svg', 'assets/icon-192.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FICHIERS); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('gardes-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }));
  self.clients.claim();
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(function (r) {
    if (r.ok && !/[?&]i=/.test(u.search)) { var k = r.clone(); caches.open(CACHE).then(function (c) { c.put(u.origin + u.pathname, k); }); }
    return r;
  }).catch(function () { return caches.match(u.origin + u.pathname); }));
});
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data.json(); } catch (x) {}
  e.waitUntil(self.registration.showNotification(d.titre || 'Gardes SAU', { body: d.texte || 'Vous avez un nouveau message.', icon: 'assets/icon-192.png', data: { lien: d.lien || '' } }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var lien = (e.notification.data && e.notification.data.lien) || '#';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    if (l.length) { l[0].postMessage({ lien: lien }); return l[0].focus(); }
    return self.clients.openWindow(self.registration.scope + lien);
  }));
});
