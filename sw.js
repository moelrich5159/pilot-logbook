const CACHE = 'helicopter-logbook-v36.6';
const ASSETS = ['./', './index.html', './styles.css', './app.js', './gps-convert.js', './part95.js', './airports-icao.js', './manifest.webmanifest', './google-apps-script.gs', './reconciled-seed.json', './qrgen.js', './hmgb.js', './solar.js', './supabase-sync.js',
  './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png',
  './favicon.ico', './favicon-32.png', './icon-1024.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // never cache Google sync traffic
  // Network-first for app shell so updates arrive, falling back to cache when offline.
  e.respondWith(fetch(req).then((res) => {
    if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then((c) => c.put(req, cp)); }
    return res;
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => hit || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))));
});
