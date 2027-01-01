// Offline fallback: newest files when online, saved copies when not.
const CACHE = "battle-world-v21";
const SHELL = ["./", "./index.html", "./styles.css", "./app.js", "./card.js", "./royale.js", "./live-royale.js", "./match-options.js", "./arena.js", "./gauntlet.js", "./settings-page.js", "./royale-arenas.js", "./assets/volcano.jpg", "./assets/ice.jpg", "./assets/celestial.jpg", "./assets/void.jpg", "./assets/neon.jpg", "./assets/orb.jpg", "./firebase.js", "./assets/icon.jpg", "./assets/splash.jpg"];
const HOSTS = [self.location.host, "www.gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com", "cdnjs.cloudflare.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || !HOSTS.includes(url.host) || url.pathname.startsWith("/api/") || url.pathname.endsWith(".m4a")) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const network = fetch(e.request).then(res => {
      if (res.ok) cache.put(e.request, res.clone());
      return res;
    });
    const saved = await cache.match(e.request);
    if (!saved) {
      return network.catch(async () => (e.request.mode === "navigate" && await cache.match("./index.html")) || Response.error());
    }
    // Weak signal: don't wait more than 4 seconds when a saved copy exists.
    const slow = new Promise(done => setTimeout(() => done(saved), 4000));
    return Promise.race([network.catch(() => saved), slow]);
  })());
});
