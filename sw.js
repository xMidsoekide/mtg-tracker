/* Service worker — makes the tracker installable + offline-capable.
   Strategy (network-first across the whole shell so it updates ATOMICALLY):
   - App shell (this origin) is precached on install for offline.
   - ALL same-origin GETs: network-first, cached copy only as offline fallback. The previous
     split — navigations network-first, assets stale-while-revalidate — served a fresh
     index.html (inline CSS) with a one-version-old app.js on every deploy: new styles
     driving old markup rendered visibly broken until a second reload. Same version rule:
     either everything fresh (online) or everything from the same precache (offline).
   - Cross-origin (Scryfall images, api.github.com gist sync) is NOT intercepted: those need
     live network + auth, and caching them here would only get in the way.
   - All shell fetches bypass the browser's HTTP cache (cache: no-cache / reload): GitHub
     Pages serves max-age=600, so a plain fetch() happily returns a 10-minute-old app.js
     "from the network" — the third cache layer that kept re-creating version skew. no-cache
     revalidates with ETags, so unchanged files are still cheap 304s.
   Bump VERSION whenever the shell changes so old caches are cleared on activate. */
const VERSION = "v24";
const CACHE = `mtg-tracker-${VERSION}`;

const PRECACHE = [
  ".",
  "index.html",
  "manifest.json",
  "js/app.js",
  "js/link.js",
  "js/live.js",
  "js/merge.js",
  "js/metrics.js",
  "js/qr.js",
  "js/scryfall.js",
  "js/storage.js",
  "js/sync.js",
  "data/players.json",
  "data/decks.json",
  "data/games.json",
  "icons/icon-192.png",
  "icons/icon-512.png",
];

self.addEventListener("install", e => {
  // cache:"reload" — precache straight from the server, never from the HTTP cache
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(PRECACHE.map(u => new Request(u, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// settings screen asks which shell version this device actually runs
self.addEventListener("message", e => {
  if (e.data === "version") e.ports[0]?.postMessage(VERSION);
});

self.addEventListener("fetch", e => {
  const { request } = e;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;   // let Scryfall / GitHub go straight to network

  e.respondWith(
    fetch(request, { cache: "no-cache" })   // revalidate with the server; never trust max-age
      .then(r => {
        // only cache good responses — a transient 500 must never become the offline copy
        if (r.ok) e.waitUntil(caches.open(CACHE).then(c => c.put(request, r.clone())));
        return r;
      })
      .catch(() => caches.match(request).then(r => r || (request.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});
