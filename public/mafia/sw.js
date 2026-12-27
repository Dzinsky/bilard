// Aplikacja działa bez internetu: najpierw sieć, bez sieci (albo przy słabej) z pamięci.
const CACHE = 'mafia-v1'
const FILES = ['./', 'app.js', 'style.css', 'manifest.webmanifest', 'icon-192.png', 'limelight.woff2', 'limelight-ext.woff2', 'jost-400.woff2', 'jost-600.woff2', 'jost-ext-400.woff2', 'jost-ext-600.woff2']
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())))
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    const hit = await cache.match(req, { ignoreSearch: true })
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res })
    if (!hit) return net
    const slow = new Promise((r) => setTimeout(() => r(hit), 2500))
    return Promise.race([net.catch(() => hit), slow])
  })())
})
