/* global self, caches, SUDOKU_CACHE, SUDOKU_FILES */
const scope = new URL(self.registration.scope);
const shell = new URL("index.html", scope).href;
const requestPaths = new Map(SUDOKU_FILES.map((file) => {
  const url = new URL(file, scope);
  return [url.pathname, url.href];
}));
const cachePrefix = `sudoku-shell-${scope.pathname}-`;
const cacheName = `${cachePrefix}${SUDOKU_CACHE}`;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) =>
    cache.addAll([...requestPaths.values()].map((path) => new Request(path, { cache: "reload", redirect: "error" })))));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(cachePrefix) && key !== cacheName)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate" && (url.pathname === scope.pathname || url.pathname === new URL(shell).pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { signal: AbortSignal.timeout(2500) });
        if (response.status < 500) return response;
        return await (await caches.open(cacheName)).match(shell) ?? response;
      } catch {
        return await (await caches.open(cacheName)).match(shell) ?? Response.error();
      }
    })());
  } else if (requestPaths.has(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async (cache) => await cache.match(requestPaths.get(url.pathname)) ?? fetch(request)));
  }
});
