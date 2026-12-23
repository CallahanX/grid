// Ana ekrana eklenen GRID'in hızlı açılması için küçük önbellek. Veriler ve fotoğraflar önbelleğe alınmaz.
const CACHE = 'grid-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x.startsWith('grid-') && x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  const save = (r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then((x) => x.put(request, c))); } return r; };
  if (url.pathname.includes('/assets/')) e.respondWith(caches.match(request).then((r) => r || fetch(request).then(save)));
  else if (request.mode === 'navigate') e.respondWith(fetch(request).then(save).catch(() => caches.match(request, { ignoreSearch: true })));
});
