// Major Trauma Tool — Service Worker v3.7
// Network-first: every load fetches the latest files when online and only falls back to the cache offline.
// (The previous cache-first worker never re-fetched cached files, so installed users stayed on old versions.)
const CACHE_NAME = 'trauma-tool-v3.7';
// Only look in, and only tidy up, this tool's own caches: another tool may share the same web address
const CACHE_PREFIX = 'trauma-tool-';
const fromCache = request => caches.open(CACHE_NAME).then(cache => cache.match(request));
const ASSETS = [
  './',
  './index.html',
  './script.js',
  './styles.css',
  './manifest.json'
];
// The page's layout comes from this script on another site, so it is kept for offline use as well
const TAILWIND = 'https://cdn.tailwindcss.com/';
const cacheTailwind = cache => fetch(TAILWIND, { mode: 'no-cors' }).then(r => cache.put(TAILWIND, r)).catch(() => {});

// Install: pre-cache core assets for offline use
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS.map(a => new Request(a, { cache: 'reload' }))).then(() => cacheTailwind(cache)))
  );
  self.skipWaiting();
});

// Activate: delete this tool's old caches (including the stale v2.7 cache) and take control immediately
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Fetch: network-first for same-origin GET requests, falling back to the cache when offline or when the server fails
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if(e.request.url === TAILWIND) {
    e.respondWith(fetch(e.request).catch(() => fromCache(TAILWIND).then(cached => cached || Response.error())));
    return;
  }
  if(e.request.method !== 'GET' || url.origin !== location.origin) return;
  const cachedCopy = () => fromCache(e.request).then(cached => cached || (e.request.mode === 'navigate' ? fromCache('./index.html') : undefined));
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(response => {
      // A server error is still an answer, so it never reaches catch(): use the saved copy instead of the error page
      if(response && response.status >= 500) return cachedCopy().then(cached => cached || response);
      if(response && response.status === 200) {
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
      }
      return response;
    }).catch(() => cachedCopy().then(cached => cached || Response.error()))
  );
});
