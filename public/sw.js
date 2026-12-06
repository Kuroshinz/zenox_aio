const CACHE_NAME = 'zenox-pwa-v2';
const CORE_FILES = ['/manifest.webmanifest', '/apple-touch-icon.png', '/icon-192.png'];
const isAppRoute = (path) => path === '/' || /^\/(workspace|app|dashboard|landing)(\/|$)/i.test(path);
const isBuildAsset = (url) => url.origin === self.location.origin && url.pathname.startsWith('/assets/');

async function cacheShell(response) {
  if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('App shell unavailable');
  const cache = await caches.open(CACHE_NAME);
  const html = await response.clone().text();
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[\w./-]+)"/g)].map((match) => match[1]))];
  const hits = await Promise.all(assets.map((path) => cache.match(path)));
  const missing = assets.filter((_, index) => !hits[index]);
  if (missing.length) await cache.addAll(missing);
  await cache.put('/index.html', response);
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    await cacheShell(await fetch('/index.html', { cache: 'reload' }));
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(CORE_FILES.map((path) => cache.add(path)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('zenox-pwa-') && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type !== 'CACHE_VISITED_ASSETS' || !Array.isArray(event.data.urls)) return;
  const assets = event.data.urls.filter((value) => {
    if (typeof value !== 'string') return false;
    try { return isBuildAsset(new URL(value)); } catch { return false; }
  });
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled([...new Set(assets)].map(async (asset) => {
      if (!await cache.match(asset)) await cache.add(asset);
    }));
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate' && isAppRoute(url.pathname)) {
    const network = fetch(request);
    event.waitUntil(network.then((response) => cacheShell(response.clone())).catch(() => undefined));
    event.respondWith(network.catch(async () => (await caches.open(CACHE_NAME)).match('/index.html').then((cached) => cached ?? Response.error())));
    return;
  }

  if (isBuildAsset(url) || CORE_FILES.includes(url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) await cache.put(request, response.clone()).catch(() => undefined);
      return response;
    })());
  }
});
