// sw.js — Workbench service worker
// Cache-first strategy with network fallback.
// Cache name: workbench-v1

const CACHE_NAME = 'workbench-v1';

const PRECACHE_URLS = [
  './variants/v4-hybrid/index.html',
  './variants/v4-hybrid/app.js',
  './variants/v4-hybrid/db.js',
  './variants/v4-hybrid/styles.css',
  './variants/v4-hybrid/mechanics/dual-n-back.js',
  './variants/v4-hybrid/mechanics/corsi-block.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

// Install: pre-cache all listed assets
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
  );
  // Take effect immediately without waiting for old SW to be discarded
  self.skipWaiting();
});

// Activate: delete any old caches whose name !== current CACHE_NAME
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keyList) =>
      Promise.all(
        keyList
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

// Fetch: cache-first, fall back to network
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        // Cache successful responses for future use
        if (response && response.status === 200 && response.type === 'basic') {
          const toCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, toCache));
        }
        return response;
      });
    })
  );
});
