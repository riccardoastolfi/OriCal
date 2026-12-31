/* OriCal service worker: offline shell, tiles and results cache. */
const CACHE = "orical-shell-v17";
const TILE_CACHE = "orical-tiles-v2";
const API_CACHE = "orical-api-v1";
const MAX_TILES = 1800;
const CORE = [
  "/",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/maplibre-gl-worker.mjs",
  "/gifs/compass.gif",
  "/gifs/flame.gif",
  "/gifs/medal.gif",
  "/gifs/confetti.gif",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.allSettled(CORE.map((url) => cache.add(url))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => ![CACHE, TILE_CACHE, API_CACHE].includes(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  if (event.data === "CLEAR_CACHES") {
    // Keep the tile cache: saved maps must survive the "Aggiorna" button.
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => k !== TILE_CACHE).map((k) => caches.delete(k))))
        .then(() => self.skipWaiting()),
    );
  }
});

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length <= max) return;
  for (const req of keys.slice(0, keys.length - max)) {
    await cache.delete(req);
  }
}

function cacheTile(req) {
  return fetch(req)
    .then((res) => {
      if (res && (res.ok || res.type === "opaque")) {
        const copy = res.clone();
        caches
          .open(TILE_CACHE)
          .then((cache) => cache.put(req, copy))
          .then(() => trimCache(TILE_CACHE, MAX_TILES))
          .catch(() => {});
      }
      return res;
    })
    .catch(() => caches.match(req).then((hit) => hit || Response.error()));
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // Map data from OpenFreeMap (cross-origin: style, vector tiles, glyphs, sprites):
  // cache first, then network, so viewed areas stay available offline.
  if (url.hostname === "tiles.openfreemap.org") {
    event.respondWith(caches.match(req).then((hit) => hit || cacheTile(req)));
    return;
  }
  if (url.origin !== self.location.origin) return;

  // Results API: network first, cached copy when offline.
  if (url.pathname.startsWith("/api/")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches
              .open(API_CACHE)
              .then((cache) => cache.put(req, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((hit) => hit || Response.json({ available: false, classes: [], total: 0 })),
        ),
    );
    return;
  }

  // Page navigations: network first, cached shell when offline.
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put("/", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/").then((hit) => hit || Response.error())),
    );
    return;
  }

  // Search shards and rankings: network first, cached copy when offline.
  if (url.pathname.startsWith("/search/") || url.pathname.startsWith("/rankings/")) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || Response.error())),
    );
    return;
  }

  // Static assets and build chunks: cache first.
  event.respondWith(
    caches.match(req).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (
          res.ok &&
          (url.pathname.startsWith("/_next/static/") ||
            url.pathname.startsWith("/icons/") ||
            url.pathname.startsWith("/fonts/") ||
            url.pathname === "/maplibre-gl-worker.mjs" ||
            url.pathname === "/manifest.webmanifest")
        ) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
        }
        return res;
      });
    }),
  );
});
