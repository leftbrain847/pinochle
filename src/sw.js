// Offline copy of the hosted site: everything is cached on the first visit and served from the cache after that.
// 'reload' skips the browser's own cache, so a new version never stores an old page.
const PREFIX = 'pinochle-';
const CACHE = `${PREFIX}VERSION`;
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method === 'GET') e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: CACHE }).then((hit) => hit ?? fetch(e.request)));
});
