// Keeps Selah opening even with a weak or missing connection.
// App files: network first (so updates show up), falling back to the saved copy.
// Cross-reference data: saved copy first (it's big and rarely changes).
const VERSION = "selah-v4";
const SHELL = [
  "./", "index.html", "styles.css", "config.js", "manifest.webmanifest",
  "js/main.js", "js/data.js", "js/api.js", "js/store.js", "js/feed.js", "js/views.js", "js/ui.js", "js/journal.js",
  "data/BookContext.json", "data/ReadingPlans.json", "icons/icon-180.png", "icons/icon-192.png",
];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("selah-v") && k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;   // API.Bible calls go straight to the network

  if (url.pathname.endsWith("CrossReferences.json")) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
    return;
  }

  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(hit => hit || caches.match("index.html")))
  );
});
