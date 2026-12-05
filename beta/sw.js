/* FamCare Service Worker v4.11.0 — network-first shell, reliable updates */
const CACHE = 'famcare-v4.11.0';
const LOCAL_CORE = [
  './',
  './index.html',
  './manifest.json',
  './app.js',
  './sw.js',
  './favicon.png',
  './icon-32.png',
  './icon-48.png',
  './icon-192.png',
  './icon-512.png',
  './icon-192-maskable.png',
  './icon-512-maskable.png',
  './apple-touch-icon.png',
  './vendor/react.production.min.js',
  './vendor/react-dom.production.min.js',
  './vendor/tailwindcss.js',
  './wm-childcare.png',
  './wm-illness.png',
  './wm-medicine.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      for (const url of LOCAL_CORE) {
        try { await cache.add(url); } catch (e) {}
      }
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
  if (data.type === 'CLEAR_ALL_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

function shellName(url) {
  const name = (url.pathname || '').split('/').pop() || '';
  return (
    name === '' ||
    name === 'index.html' ||
    name === 'app.js' ||
    name === 'sw.js' ||
    name === 'manifest.json' ||
    url.pathname.endsWith('/')
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    event.respondWith(fetch(req).catch(() => new Response('', { status: 503 })));
    return;
  }

  const navigate = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  const isShell = navigate || shellName(url);

  // App shell: always try network first (ignore query string for cache key of app.js)
  if (isShell) {
    event.respondWith((async () => {
      try {
        const net = await fetch(req, { cache: 'no-store' });
        if (net && net.ok) {
          const cache = await caches.open(CACHE);
          // Store under both the request URL and clean path for offline
          try { await cache.put(req, net.clone()); } catch (_) {}
          if (url.pathname.endsWith('app.js') || url.pathname.endsWith('/app.js')) {
            try {
              const clean = new Request(new URL('app.js', self.registration.scope).href, { credentials: 'same-origin' });
              await cache.put(clean, net.clone());
            } catch (_) {}
          }
          if (navigate || url.pathname.endsWith('index.html') || url.pathname.endsWith('/')) {
            try {
              const cleanIdx = new Request(new URL('index.html', self.registration.scope).href, { credentials: 'same-origin' });
              await cache.put(cleanIdx, net.clone());
              await cache.put(new Request(self.registration.scope), net.clone());
            } catch (_) {}
          }
          return net;
        }
      } catch (_) {}
      // Offline fallback
      const cached = await caches.match(req);
      if (cached) return cached;
      if (url.pathname.endsWith('app.js')) {
        const c = await caches.match('./app.js') || await caches.match(new URL('app.js', self.registration.scope).href);
        if (c) return c;
      }
      if (navigate) {
        const c = await caches.match('./index.html') || await caches.match(self.registration.scope);
        if (c) return c;
      }
      return new Response('Offline', { status: 503, statusText: 'Offline' });
    })());
    return;
  }

  // Static assets: cache-first + background refresh
  event.respondWith(
    caches.match(req).then((cached) => {
      const refresh = fetch(req).then((res) => {
        if (res && res.ok) {
          caches.open(CACHE).then((c) => c.put(req, res.clone())).catch(() => {});
        }
        return res;
      }).catch(() => null);
      if (cached) {
        refresh.catch(() => {});
        return cached;
      }
      return refresh.then((res) => res || new Response('Offline', { status: 503 }));
    })
  );
});
