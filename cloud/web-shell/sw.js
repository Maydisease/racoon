// Racoon Cloud Zero-Knowledge PWA Service Worker (v2.45.0)
// ONLY caches static app shell assets (HTML, manifest, icons, local collab & lazy Monaco scripts).
// NEVER caches /api/* or /mtls/* requests (encrypted sync data is managed by IndexedDB cipher cache).

const SHELL_CACHE = 'racoon-pwa-shell-v2.45.0';
// Keep install precache lean so SW activates immediately on mobile networks
const PRECACHE_URLS = [
  '/',
  '/app.css',
  '/i18n.js',
  '/md-ast.bundle.js',
  '/crypto-idb.js',
  '/ios-keyboard.js',
  '/offline-sync.js',
  '/bookmarks-web.js',
  '/vault-web.js',
  '/app.js',
  '/manifest.webmanifest',
  '/yjs.bundle.js',
  '/collab-core.js',
  '/whiteboard-web.js',
  '/apple-touch-icon.png',
  '/icon-192.png',
  '/icon-512.png',
];
// Heavy editor assets (Monaco + WYSIWYG) are cached lazily on first Edit-mode load
const RUNTIME_SHELL_URLS = [
  ...PRECACHE_URLS,
  '/monaco-md.bundle.css',
  '/monaco-md.bundle.js',
  '/wysiwyg-md.bundle.js',
];

async function notifyClients(msg) {
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of clients) {
      c.postMessage(msg);
    }
  } catch {}
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => Promise.all(PRECACHE_URLS.map((u) =>
        fetch(new Request(u, { cache: 'no-store', credentials: 'same-origin' }))
          .then((resp) => (resp && resp.ok ? cache.put(u, resp) : null))
          .catch(() => null)
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const stale = keys.filter((k) => k !== SHELL_CACHE);
    await Promise.all(stale.map((k) => caches.delete(k)));
    await self.clients.claim();
    if (stale.length > 0) {
      await notifyClients({ type: 'RACOON_SHELL_UPDATED' });
    }
  })());
});

self.addEventListener('message', (event) => {
  const t = event?.data?.type;
  if (t === 'RACOON_SKIP_WAITING') {
    self.skipWaiting();
  } else if (t === 'RACOON_PURGE_SHELL') {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
    );
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Never intercept or cache API calls or one-time mTLS certificate claim downloads
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/mtls/')) return;

  // Navigation requests (HTML shell): network-first with fast 1.8s cache fallback so redeploys
  // atomically load the matching version-locked CSS/JS on the very first refresh, while offline/slow
  // cold starts still open immediately from SHELL_CACHE.
  if (req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html') {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match('/');

      const netFetch = fetch(new Request('/', { cache: 'no-store', credentials: 'same-origin' }))
        .then(async (resp) => {
          if (resp && resp.ok) {
            await cache.put('/', resp.clone());
            return resp;
          }
          if (resp && resp.status === 403) {
            // Strict mTLS gate active: purge cached shell immediately and notify open windows
            await cache.delete('/');
            await notifyClients({ type: 'RACOON_MTLS_DENIED' });
            return resp;
          }
          return null;
        })
        .catch(() => null);

      if (cached) {
        const raced = await Promise.race([
          netFetch,
          new Promise((resolve) => setTimeout(() => resolve(null), 1800)),
        ]);
        if (raced) return raced;
        event.waitUntil(netFetch);
        return cached;
      }
      const netResp = await netFetch;
      return netResp || new Response('Offline', { status: 503, statusText: 'Offline' });
    })());
    return;
  }

  // Static PWA manifest, scripts, lazy Monaco/WYSIWYG bundles & icons: cache-first with no-store background refresh
  if (RUNTIME_SHELL_URLS.includes(url.pathname)) {
    const cacheKey = url.pathname + url.search;
    event.respondWith((async () => {
      const cache = await caches.open(SHELL_CACHE);
      const cached = await cache.match(cacheKey);
      const net = fetch(new Request(cacheKey, { cache: 'no-store', credentials: 'same-origin' }))
        .then(async (resp) => {
          if (resp && resp.ok) {
            await cache.put(cacheKey, resp.clone());
          }
          return resp;
        })
        .catch(() => cached);
      if (cached) {
        event.waitUntil(net);
        return cached;
      }
      return net;
    })());
  }
});
