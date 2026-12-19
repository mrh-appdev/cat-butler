/* CatButler service worker — offline shell, Cache API only */
/* Bump CACHE_NAME on every release so activate drops stale shells. */
const CACHE_NAME = 'catbutler-v7.8.0';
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
  './sync-trystero.js'
];

self.addEventListener('install', (event) => {
  // Phase 1 B1: do not skipWaiting on install — page must call SKIP_WAITING after user consent.
  // Clients still on older page bundles may stay on the previous controller until hard refresh / unregister.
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
    ).then(() =>
      // Tell open pages a new worker is waiting (CACHE_NAME for dismiss / banner version key)
      self.clients.matchAll({ type: 'window' }).then((clients) => {
        clients.forEach((c) => {
          try { c.postMessage({ type: 'SW_WAITING', version: CACHE_NAME }); } catch (_) {}
        });
      })
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.map((k) => (k === CACHE_NAME ? null : caches.delete(k))))
    ).then(() => self.clients.claim()).then(() =>
      self.clients.matchAll({ type: 'window' }).then((clients) => {
        clients.forEach((c) => {
          try {
            // Canonical + legacy alias so older page bundles still recognise activation
            c.postMessage({ type: 'SW_ACTIVATED', version: CACHE_NAME });
            c.postMessage({ type: 'CB_SW_ACTIVATED', version: CACHE_NAME });
          } catch (_) {}
        });
      })
    )
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  const type = data.type;

  if (type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (type === 'CLIENT_CLAIM') {
    event.waitUntil(self.clients.claim());
    return;
  }

  if (type === 'CLEAR_CACHES') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
    return;
  }

  // Phase 0 protocol: page asks SW for CACHE_NAME / version info
  if (type === 'GET_VERSION') {
    const reply = {
      type: 'VERSION',
      version: CACHE_NAME,
      // schemaVersion is an app/IDB concern; SW only knows cache label.
      schemaVersion: null
    };
    // Prefer event.source (the client that asked); fall back to all window clients.
    // Fallback broadcasts VERSION to every tab — idempotent and harmless for diagnostics.
    // Phase 1+: if VERSION becomes an actionable signal, switch to targeted reply or add requestId.
    try {
      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage(reply);
        return;
      }
    } catch (_) {}
    event.waitUntil(
      self.clients.matchAll({ type: 'window' }).then((clients) => {
        clients.forEach((c) => {
          try { c.postMessage(reply); } catch (_) {}
        });
      })
    );
    return;
  }

  // PINNED_VERSION_CHANGED is page-side / reserved; SW ignores if echoed
});

// Local notification click → focus or open the app
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./');
    })
  );
});

/**
 * Cache-first HTML for fast installed startup.
 * Background revalidate keeps the cache warm; actual version bumps are driven by
 * the page's version.json check + hard refresh (_cb bypass).
 */
function cacheFirstHtml(req, cacheKey) {
  const key = cacheKey || './index.html';
  return caches.open(CACHE_NAME).then(async (cache) => {
    const cached = await cache.match(key) || await cache.match(req);
    if (cached) {
      // Revalidate in background (do not block first paint)
      fetch(req, { cache: 'no-store' })
        .then((res) => {
          if (res && res.ok) cache.put(key, res.clone()).catch(() => {});
        })
        .catch(() => {});
      return cached;
    }
    try {
      const res = await fetch(req, { cache: 'no-store' });
      if (res && res.ok) {
        try { await cache.put(key, res.clone()); } catch (_) {}
      }
      return res;
    } catch (_) {
      return new Response(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>CatButler</title></head><body style="font-family:system-ui,sans-serif;padding:2rem;text-align:center;background:#FAF7F2;color:#2E2240"><h1>CatButler</h1><p>Offline — open once online to cache the app.</p></body></html>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
      );
    }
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

  // Bypass SW entirely for cache-buster queries (forced update reload)
  if (url.searchParams.has('_cb') || url.searchParams.has('v')) return;

  if (url.origin !== self.location.origin) return;

  // Always network for version metadata (tiny, drives update decisions)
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

  // HTML / navigation: cache-first (fast open); updates via version.json + _cb reload
  if (
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('/') ||
    url.pathname === '/' ||
    /\/index\.html$/i.test(url.pathname)
  ) {
    event.respondWith(cacheFirstHtml(req, './index.html'));
    return;
  }

  event.respondWith(staleWhileRevalidate(req));
});
