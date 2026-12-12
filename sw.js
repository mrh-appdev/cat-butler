/* CatButler service worker — offline shell, Cache API only */
/* Bump CACHE_NAME on every release so activate drops stale shells. */
const CACHE_NAME = 'catbutler-v7.5.2';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './tailwind.min.js',
  './icons/favicon-32.png',
  './icons/favicon-64.png',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './images/trip-default-cover.jpg',
  './images/trip-wizard-hero.jpg',
  './sync-trystero.js'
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
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((k) => (k === CACHE_NAME ? null : caches.delete(k))))
    ).then(() => self.clients.claim()).then(() =>
      self.clients.matchAll({ type: 'window' }).then((clients) => {
        clients.forEach((c) => {
          try { c.postMessage({ type: 'CB_SW_ACTIVATED', version: CACHE_NAME }); } catch (_) {}
        });
      })
    )
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (data.type === 'CLIENT_CLAIM') {
    event.waitUntil(self.clients.claim());
  }
  if (data.type === 'CLEAR_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

/** Network-first HTML so deploys land quickly; cache as offline fallback. */
function networkFirstHtml(req, cacheKey) {
  return fetch(req, { cache: 'no-store' })
    .then(async (res) => {
      if (res && res.ok) {
        try {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(cacheKey || req, res.clone());
        } catch (_) {}
        return res;
      }
      const cached = await caches.match(cacheKey || req);
      return cached || res;
    })
    .catch(async () => {
      const cached = await caches.match(cacheKey || './index.html');
      if (cached) return cached;
      return new Response(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CatButler</title></head><body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center;background:#FAF7F2;color:#2E2240"><h1>CatButler</h1><p>Offline — open once online to cache the app.</p></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    });
}

/** Stale-while-revalidate for static assets. */
function staleWhileRevalidate(req) {
  return caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(req);
    const networkPromise = fetch(req)
      .then((res) => {
        if (res && res.ok) {
          cache.put(req, res.clone()).catch(() => {});
        }
        return res;
      })
      .catch(() => null);
    if (cached) {
      networkPromise.catch(() => {});
      return cached;
    }
    const net = await networkPromise;
    return net || Response.error();
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // Bypass SW entirely for cache-buster queries (update reload)
  if (url.searchParams.has('_cb') || url.searchParams.has('v')) return;

  if (url.origin !== self.location.origin) return;

  // Never serve stale version metadata from Cache API
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('version.json')) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then((res) => res)
        .catch(async () => {
          const cached = await caches.match('./version.json');
          return cached || new Response(JSON.stringify({ version: CACHE_NAME.replace('catbutler-v', 'CatButler-') }), {
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
        })
    );
    return;
  }

  // Never cache the service worker script through this SW
  if (url.pathname.endsWith('/sw.js') || url.pathname.endsWith('sw.js')) {
    event.respondWith(fetch(req, { cache: 'no-store' }).catch(() => caches.match(req)));
    return;
  }

  // HTML / navigation: network-first
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/') ||
    url.pathname === '/' ||
    /\/index\.html$/i.test(url.pathname)
  ) {
    event.respondWith(networkFirstHtml(req, './index.html'));
    return;
  }

  event.respondWith(staleWhileRevalidate(req));
});
