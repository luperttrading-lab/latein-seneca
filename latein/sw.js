// Service Worker der Offline-App „Latein Satz für Satz“: eigene Dateien „Netz zuerst“, damit Updates ankommen
// (Skill app-update-iphone). Gilt für diesen Ordner; die Seneca-Web-App eine Ebene höher hat ihren eigenen.
const CACHE = 'latein-satz-fuer-satz';
const ASSETS = ['./', './index.html', './manifest.webmanifest', '../style.css', '../app.js', '../daten.js', '../pruefung.js',
  '../werkstatt.js', '../icon-192.png', '../apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // nur eigene alte Caches räumen – der Cache der Seneca-Web-App gehört nicht hierher
  e.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(k => k.startsWith('latein-satz') && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;   // Fremdes unberührt durchlassen
  e.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
  );
});
