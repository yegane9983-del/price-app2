const VERSION = 'v2';
const SHELL_CACHE = `price-app-shell-${VERSION}`;
const RUNTIME_CACHE = `price-app-runtime-${VERSION}`;
const FONT_CACHE = `price-app-fonts-${VERSION}`;

const SHELL_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// ---- install: precache the app shell ----
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

// ---- activate: drop any cache from a previous version ----
self.addEventListener('activate', event => {
  const keep = new Set([SHELL_CACHE, RUNTIME_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// ---- allow the page to trigger an immediate update ----
self.addEventListener('message', event => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function isFontRequest(url){
  return url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
}

async function networkFirst(request, cacheName){
  const cache = await caches.open(cacheName);
  try{
    const fresh = await fetch(request);
    if(fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  }catch(err){
    const cached = await cache.match(request);
    if(cached) return cached;
    throw err;
  }
}

async function cacheFirst(request, cacheName){
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if(cached) return cached;
  const fresh = await fetch(request);
  if(fresh && fresh.ok) cache.put(request, fresh.clone());
  return fresh;
}

// stale-while-revalidate: serve cached instantly, refresh in background
async function staleWhileRevalidate(request, cacheName){
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request).then(fresh => {
    if(fresh && fresh.ok) cache.put(request, fresh.clone());
    return fresh;
  }).catch(() => null);
  return cached || network;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if(req.method !== 'GET') return;
  const url = new URL(req.url);

  // App shell / navigation: try the network first so updates arrive quickly,
  // fall back to cache when offline.
  if(req.mode === 'navigate' || SHELL_ASSETS.includes('./' + url.pathname.split('/').pop())){
    event.respondWith(networkFirst(req, SHELL_CACHE));
    return;
  }

  // Fonts: instant from cache, refreshed quietly in the background.
  if(isFontRequest(url)){
    event.respondWith(staleWhileRevalidate(req, FONT_CACHE));
    return;
  }

  // Same-origin static assets (icons, etc.): cache first, they rarely change.
  if(url.origin === self.location.origin){
    event.respondWith(cacheFirst(req, RUNTIME_CACHE));
    return;
  }

  // Everything else: best effort network, cached fallback if available.
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
