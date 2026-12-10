const CACHE_NAME = 'pila-control-v4';
const ASSETS = [
  '/control/control.html',
  '/control/control.css',
  '/control/index.js',
  '/control/ui.js',
  '/shared/checkout.js',
  '/control/checkoutAdvice.js',
  '/control/connection.js',
  '/control/handlers.js',
  '/control/gameState.js',
  '/control/manifest.webmanifest',
  '/control/icons/icon-192.png',
  '/control/icons/icon-512.png',
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS)));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys =>
        Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const { request } = event;

  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    (async () => {
      try {
        const networkResponse = await fetch(request);
        if (networkResponse && networkResponse.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch (err) {
        const cached = await caches.match(request);
        if (cached) {
          return cached;
        }
        throw err;
      }
    })()
  );
});
