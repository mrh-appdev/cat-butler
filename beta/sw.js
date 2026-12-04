const CACHE_NAME = 'catbutler-v5.3.36';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './version.json',
  './tailwind.min.js',
  './icons/favicon-32.png',
  './icons/favicon-64.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './images/trip-default-cover.jpg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        APP_SHELL.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch((err) => {
            console.warn('SW cache miss on install:', url, err);
            return null;
          })
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Bypass cache completely during update reloads
  if (url.searchParams.has('_cb') || url.searchParams.has('v')) return;

  // version.json: network-first, never serve stale
  if (url.pathname.endsWith('/version.json') || url.pathname === '/version.json') {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => res)
        .catch(async () => {
          const cached = await caches.match('./version.json');
          return cached || new Response('{"version":"offline"}', {
            headers: { 'Content-Type': 'application/json' }
          });
        })
    );
    return;
  }

  // Cross-origin: do not intercept (no CDN dependency left)
  if (url.origin !== self.location.origin) return;

  // HTML navigations: network-first with offline fallback to cached shell
  if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/' || url.pathname.endsWith('/')) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy)).catch(() => {});
          }
          return res;
        })
        .catch(async () => {
          const cached = (await caches.match('./index.html')) || (await caches.match('./'));
          return cached || new Response(
            '<!DOCTYPE html><html><body style="font-family:system-ui;padding:2rem;text-align:center;background:#FAF7F2;color:#3D3632"><h1>CatButler</h1><p>Offline — please reconnect once to install the app shell, then it will work offline.</p></body></html>',
            { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
          );
        })
    );
    return;
  }

  // All same-origin assets (JS, icons, etc.): cache-first
  event.respondWith(
    caches.match(req).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached || Response.error());
      return cached || networkFetch;
    })
  );
});
