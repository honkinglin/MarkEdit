/* MarkEdit service worker. Generated at build time: VERSION and PRECACHE are filled in by Vite. */
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;
const SHELL = `markedit-shell-${VERSION}`;
const RUNTIME = `markedit-runtime-${VERSION}`;

self.addEventListener('install', (event) => {
  // Wait for the page to ask before taking over, so open tabs are not switched mid-edit.
  event.waitUntil(caches.open(SHELL).then((cache) => cache.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('markedit-') && key !== SHELL && key !== RUNTIME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
  // Files the page loaded before this worker controlled it (first visit).
  if (event.data?.type === 'CACHE_URLS' && Array.isArray(event.data.urls)) {
    const urls = event.data.urls.filter((value) => {
      try {
        const url = new URL(value);
        return url.origin === self.location.origin && url.pathname.startsWith('/assets/');
      } catch {
        return false;
      }
    });
    event.waitUntil(
      caches.open(RUNTIME).then((cache) =>
        Promise.all(
          urls.map(async (url) => {
            if (!(await caches.match(url, { ignoreVary: true }))) await cache.add(url);
          }),
        ),
      ),
    );
  }
});

async function fromNetwork(request, cacheName) {
  const response = await fetch(request);
  if (response.ok && response.type === 'basic') {
    const cache = await caches.open(cacheName);
    await cache.put(request, response.clone());
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Pages: prefer the network for the latest app, fall back to the cached shell offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      fromNetwork(request, SHELL).catch(async () => {
        const cache = await caches.open(SHELL);
        const options = { ignoreVary: true, ignoreSearch: true };
        return (
          (await cache.match('/index.html', options)) ??
          (await cache.match('/', options)) ??
          Response.error()
        );
      }),
    );
    return;
  }

  // Hashed build assets never change: serve from cache, filling it on first use.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      // Module scripts send an Origin header and servers may answer with `Vary: Origin`;
      // hashed files are identical either way, so ignore Vary when matching.
      caches
        .match(request, { ignoreVary: true })
        .then((cached) => cached ?? fromNetwork(request, RUNTIME)),
    );
    return;
  }

  // Icons and the manifest: serve cached copies, refresh in the background.
  event.respondWith(
    caches.match(request, { ignoreVary: true }).then((cached) => {
      const refresh = fromNetwork(request, RUNTIME).catch(() => cached ?? Response.error());
      if (cached) event.waitUntil(refresh);
      return cached ?? refresh;
    }),
  );
});
