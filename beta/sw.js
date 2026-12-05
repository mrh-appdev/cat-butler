const CACHE_NAME = 'catbutler-v6.0.32';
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
      Promise.all(keys.map((k) => k === CACHE_NAME ? null : caches.delete(k)))
    ).then(() => self.clients.claim()).then(() => {
      return self.clients.matchAll({ type: 'window' }).then((clients) => {
        clients.forEach((c) => c.postMessage({ type: 'CB_SW_ACTIVATED', version: CACHE_NAME }));
      });
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

/** Prefer cached shell immediately; refresh from network in background when online. */
function staleWhileRevalidate(req, cacheKey) {
  return caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(cacheKey || req);
    const networkPromise = fetch(req)
      .then((res) => {
        if (res && res.ok) {
          cache.put(cacheKey || req, res.clone()).catch(() => {});
        }
        return res;
      })
      .catch(() => null);
    if (cached) {
      networkPromise.catch(() => {});
      return cached;
    }
    const net = await networkPromise;
    if (net) return net;
    return new Response(
      '<!DOCTYPE html><html><body style="font-family:system-ui;padding:2rem;text-align:center;background:#FAF7F2;color:#3D3632"><h1>CatButler</h1><p>Offline — open once online to cache the app, then it will start instantly.</p></body></html>',
      { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.searchParams.has('_cb') || url.searchParams.has('v')) return;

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

  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate' || url.pathname.endsWith('.html') || url.pathname === '/' || url.pathname.endsWith('/')) {
    event.respondWith(staleWhileRevalidate(req, './index.html'));
    return;
  }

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
