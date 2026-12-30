// Keeps a copy of the site so it opens with no internet. The whole app is one page, so there's little to keep.
const NAME = 'matterlab', HOME = './', FILES = [HOME, 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png']
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' }))))) })
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return e.respondWith(caches.open(NAME).then(c => c.match(e.request)).then(r => r ?? fetch(e.request)))
  // The newest version if it arrives within 3 seconds, else the kept copy. A slow download still finishes, ready for next time.
  const kept = () => caches.open(NAME).then(c => c.match(HOME))
  const fresh = fetch(HOME, { cache: 'no-cache' }).then(async r => {
    if (!r.ok) throw new Error(`The site answered ${r.status}`)
    await (await caches.open(NAME)).put(HOME, r); return kept()
  })
  e.waitUntil(fresh.catch(() => {}))
  e.respondWith(Promise.race([fresh, new Promise(ok => setTimeout(ok, 3000)).then(kept).then(r => r ?? fresh)]).catch(async () => (await kept()) ?? Response.error()))
})
