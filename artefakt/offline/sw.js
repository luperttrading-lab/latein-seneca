// Service Worker der Offline-App „Latein Satz für Satz“ (GitHub Pages, Repo Latein-satz): eigene Dateien
// „Netz zuerst“, damit Updates ankommen (Skill app-update-iphone). Quelle: offline/sw.js im Repo latein-seneca.
// Alle Pages des Kontos teilen sich eine Adresse (luperttrading-lab.github.io) und damit den Cache-Speicher:
// nur eigene Caches räumen.
const CACHE = 'latein-satz-app';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // 'latein-satz-fuer-satz': Cache der Vorabfassung unter latein-seneca/latein/ (nie veröffentlicht)
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => (k.startsWith('latein-satz-app') && k !== CACHE) || k === 'latein-satz-fuer-satz').map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;   // nur eigene Dateien
  e.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
  );
});
