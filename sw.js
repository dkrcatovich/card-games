// Offline support: cache the game files so it works without a connection once installed.
// Bump VERSION whenever you change a game file so players get the update.
const VERSION = 'card-table-v4';
const FILES = [
  './',
  'index.html',
  'style.css',
  'app.js',
  'engine/cards.js',
  'engine/table.js',
  'engine/cloud.js',
  'games/klondike.js',
  'games/trick-ui.js',
  'games/hearts-rules.js',
  'games/hearts.js',
  'games/spades-rules.js',
  'games/spades.js',
  'games/cribbage-rules.js',
  'games/cribbage.js',
  'manifest.webmanifest',
  'assets/icons/icon-192.png',
  'assets/icons/icon-512.png',
  'assets/icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's own HTTP cache, so we never store stale copies.
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first, fall back to cache, so updates show up right away when online.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // Only handle this site's own files. Firebase sign-in and database traffic goes straight through.
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    // cache: 'no-cache' makes the browser check the server for a newer file every time.
    fetch(e.request, { cache: 'no-cache' })
      .then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
