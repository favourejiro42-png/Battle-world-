
// BATTLE WORLD offline service worker
const CACHE = "battle-world-v8";

const SHELL = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./card.js",
  "./royale.js",
  "./live-royale.js",
  "./firebase.js",
  "./assets/icon.jpg",
  "./assets/splash.jpg"
];

const HOSTS = [
  self.location.host,
  "www.gstatic.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdnjs.cloudflare.com"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => Promise.allSettled(
        SHELL.map(file => cache.add(file))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys
          .filter(key =>
            key.startsWith("battle-world-") && key !== CACHE
          )
          .map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const url = new URL(event.request.url);

  if (
    event.request.method !== "GET" ||
    !HOSTS.includes(url.host) ||
    url.pathname.startsWith("/api/")
  ) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);

    try {
      const response = await fetch(event.request);

      if (response.ok) {
        await cache.put(event.request, response.clone());
      }

      return response;
    } catch (error) {
      const saved = await cache.match(event.request);

      if (saved) return saved;

      if (event.request.mode === "navigate") {
        return await cache.match("./index.html") || Response.error();
      }

      return Response.error();
    }
  })());
});
