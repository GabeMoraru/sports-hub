/* Offline launch from the Home Screen, and no network round trip for files that never change (the same in every app).
   Registered by src/kit/update.ts `registerServiceWorker` in production builds. All paths are relative to this file:
   GitHub Pages serves the app under /<slug>/, so only URLs inside this worker's scope are handled. Leaves alone:
   other sites, other apps on the same origin (another repo's GitHub Pages), and requests made with cache: 'no-store'
   (src/kit/update.ts asks the server which build is live).
   - pages: the network first, revalidated past the HTTP cache (GitHub Pages says max-age=600, which would otherwise
     relaunch the old build for 10 minutes); the last copy when offline, or when the network takes over
     NAVIGATION_TIMEOUT_MS (it still refreshes the copy)
   - assets/ (content-hashed names): the cached copy, fetched once; copies unused for 30 days (older builds') are
     dropped, unless the cached page still uses them
   - everything else here (icons, launch screens, manifest): the cached copy at once, refreshed in the background */
// CACHE_NAME (one cache per app: every GitHub Pages project of an account shares one origin's Cache Storage) and
// PRECACHE_FILES (every file of the build, lazy chunks too, so a part never opened online still opens offline) come
// from sw-config.js, which scripts/app-shell.js writes from app.config.ts at build time.
importScripts('./sw-config.js');
// one copy per URL: a server's Vary (Origin, Accept-Encoding) would make module and font requests miss
const MATCH_IGNORING_VARY = {ignoreVary: true};
const UNUSED_ASSET_KEEP_MS = 30 * 864e5,
  ONE_DAY_MS = 864e5;
// on a weak signal a launch shows the last copy instead of a blank screen
const NAVIGATION_TIMEOUT_MS = 2500;

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(cacheLoaded(PRECACHE_FILES.map((file) => new URL(file, self.registration.scope).href)));
});
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

/** inside this app: same origin and under this worker's scope (the folder sw.js is served from) */
const isInsideAppScope = (url) =>
  url.origin === location.origin && url.href.startsWith(self.registration.scope) && !url.pathname.includes('/__/');
const isHashedAsset = (url) => url.href.startsWith(new URL('assets/', self.registration.scope).href);

self.addEventListener('fetch', (event) => {
  const request = event.request,
    url = new URL(request.url);
  if (request.method !== 'GET' || request.cache === 'no-store' || !isInsideAppScope(url)) return;
  if (request.mode === 'navigate') event.respondWith(networkFirst(event));
  else if (isHashedAsset(url)) event.respondWith(cacheFirst(event));
  else event.respondWith(staleWhileRevalidate(event));
});

// the page that registered this worker loaded before it was in control: it lists what it loaded, to cache now
self.addEventListener('message', (event) => {
  const urls = event.data?.cache;
  if (Array.isArray(urls)) event.waitUntil(cacheLoaded(urls));
});
async function cacheLoaded(urls) {
  const cache = await caches.open(CACHE_NAME);
  for (const href of urls) {
    const url = new URL(href, location.href);
    if (!isInsideAppScope(url)) continue;
    url.search = '';
    url.hash = '';
    if (await cache.match(url.href, MATCH_IGNORING_VARY)) continue;
    const response = await fetch(url.href).catch(() => null);
    if (response && isCacheable(response)) await cache.put(url.href, await stampedWithCacheTime(response));
  }
}

const isCacheable = (response) => response.ok && response.type === 'basic';
const stampedWithCacheTime = async (response) => {
  // when it was cached, for pruning (a Response's own headers are read-only)
  const headers = new Headers(response.headers);
  headers.set('x-cached-at', String(Date.now()));
  // the body below is already decoded
  headers.delete('content-encoding');
  headers.delete('content-length');
  return new Response(await response.blob(), {status: response.status, statusText: response.statusText, headers});
};

async function networkFirst(event) {
  const cache = await caches.open(CACHE_NAME);
  // one copy of the page whatever its query or hash
  const page = new URL(event.request.url);
  page.search = '';
  page.hash = '';
  let saved = Promise.resolve();
  // no-cache: the HTTP cache may answer only once the server confirms its copy (a cheap 304) or sends the new page
  const fromNetwork = fetch(new Request(event.request, {cache: 'no-cache'})).then((response) => {
    // cloned before the page reads the body; saved even when the cached copy was shown first
    if (isCacheable(response))
      saved = stampedWithCacheTime(response.clone()).then((copy) => cache.put(page.href, copy).then(pruneOldAssets));
    return response;
  });
  event.waitUntil(fromNetwork.then(() => saved).catch(() => {}));
  const cached = await cache.match(page.href, MATCH_IGNORING_VARY);
  if (!cached) return fromNetwork;
  return Promise.race([
    fromNetwork.catch(() => cached),
    new Promise((resolve) => setTimeout(resolve, NAVIGATION_TIMEOUT_MS, cached)),
  ]);
}

async function cacheFirst(event) {
  const request = event.request,
    cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, MATCH_IGNORING_VARY);
  if (cached) {
    // still in use: stamp it again (once a day at most) so pruning keeps it
    if (Date.now() - Number(cached.headers.get('x-cached-at')) > ONE_DAY_MS)
      event.waitUntil(stampedWithCacheTime(cached.clone()).then((copy) => cache.put(request, copy)));
    return cached;
  }
  const response = await fetch(request);
  if (isCacheable(response)) await cache.put(request, await stampedWithCacheTime(response.clone()));
  return response;
}

async function staleWhileRevalidate(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(event.request, MATCH_IGNORING_VARY);
  const fresh = fetch(event.request).then(async (response) => {
    if (isCacheable(response)) await cache.put(event.request, await stampedWithCacheTime(response.clone()));
    return response;
  });
  if (!cached) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return cached;
}

/** drops hashed assets not used for UNUSED_ASSET_KEEP_MS (older builds' files), except those the cached page still
    loads: after a long break a launch's own files may not be stamped again yet, and the next offline launch needs them */
async function pruneOldAssets() {
  const cache = await caches.open(CACHE_NAME);
  const expired = [];
  for (const request of await cache.keys()) {
    if (!isHashedAsset(new URL(request.url))) continue;
    const response = await cache.match(request, MATCH_IGNORING_VARY);
    if (Date.now() - Number(response?.headers.get('x-cached-at') ?? 0) > UNUSED_ASSET_KEEP_MS) expired.push(request);
  }
  if (!expired.length) return;
  const fileNamesInUse = await fileNamesTheCachedPagesUse(cache);
  for (const request of expired) if (!fileNamesInUse.has(fileNameOf(request.url))) await cache.delete(request);
}
const fileNameOf = (href) => new URL(href).pathname.split('/').pop();
/** the file names the cached pages refer to, and those their cached scripts and styles refer to in turn
    (the entry script names every lazy chunk) */
async function fileNamesTheCachedPagesUse(cache) {
  const requestByFileName = new Map(),
    textsToScan = [];
  for (const request of await cache.keys()) {
    requestByFileName.set(fileNameOf(request.url), request);
    const response = await cache.match(request, MATCH_IGNORING_VARY);
    if (response?.headers.get('content-type')?.includes('text/html')) textsToScan.push(await response.text());
  }
  const used = new Set();
  while (textsToScan.length)
    for (const name of textsToScan.pop().match(/[\w.-]+\.(?:js|css|woff2?|png|jpg|svg|webp|glb)\b/g) ?? []) {
      if (used.has(name)) continue;
      used.add(name);
      const response =
        /\.(?:js|css)$/.test(name) &&
        requestByFileName.has(name) &&
        (await cache.match(requestByFileName.get(name), MATCH_IGNORING_VARY));
      if (response) textsToScan.push(await response.text());
    }
  return used;
}
