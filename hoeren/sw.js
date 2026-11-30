// Service Worker der Vokabel-App: eigene Dateien „Netz zuerst“, damit Updates ankommen (Skill app-update-iphone).
// Der Ton wird beim ersten Hören mitgespeichert, danach läuft die App auch ohne Netz.
const CACHE = 'latein-hoeren';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // Nur eigene alte Speicher löschen: Unter luperttrading-lab.github.io liegen die Speicher aller Apps nebeneinander.
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k.startsWith('latein-hoeren') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin === self.location.origin) {
    // 'no-cache' = beim Server nachfragen; der Cache ist nur die Rückfallebene für offline.
    e.respondWith(
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
        return res;
      }).catch(() => caches.match(req).then(hit => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
    );
  } else {
    // Fremde Dateien (Schriften) ändern sich nicht – Cache zuerst.
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
  }
});
