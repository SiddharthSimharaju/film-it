// Filmroom service worker. Two jobs, both same-origin GETs only (the API, Google, Dodo and analytics are never touched):
//  1. LOOKS: keep the film-look files (luts/*.png, about 18 MB in all) after their first download, so later visits load them from disk, even offline.
//     The page asks for luts/<name>.png?v=<LUT_VER>. When a look file changes: bump LUT_VER in index.html AND LUTS here (the old cache is deleted).
//  2. SHELL: so the installed app opens offline. The page and its small static files are fetched NETWORK-FIRST (you always get the newest version
//     when online, so a deploy is never hidden behind a stale cache) and the last good copy is the fallback when the network is down.
const LUTS = 'filmroom-luts-1';
const SHELL = 'filmroom-shell-1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) {
    if ((k.startsWith('filmroom-luts-') && k !== LUTS) || (k.startsWith('filmroom-shell-') && k !== SHELL)) await caches.delete(k);
  }
  await self.clients.claim();
})()));

const isLut = u => /\/luts\/[a-z0-9-]+\.png$/.test(u.pathname);
// the page, the legal pages, and the small static files the page needs (images, icons, the HEIC converter and decoders)
const isShell = (u, req) => req.mode === 'navigate' || /^\/(assets|vendor)\//.test(u.pathname) || /\.(css|js|webmanifest|svg|ico|png|jpg|webp|html)$/.test(u.pathname);

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== self.location.origin) return;             // anything else: the browser handles it as usual
  if (isLut(u)) {
    e.respondWith((async () => {
      const cache = await caches.open(LUTS), hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone()).catch(() => {});                        // only complete, successful responses are kept
      return res;
    })());
    return;
  }
  if (!isShell(u, req)) return;
  e.respondWith((async () => {
    const cache = await caches.open(SHELL);
    try {
      const res = await fetch(req);
      if (res.ok && res.type === 'basic' && !res.redirected) cache.put(req.mode === 'navigate' ? u.pathname : req, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      // offline: the same page if we have it, otherwise the home page (query strings such as ?source=pwa or a checkout return are ignored)
      const hit = await cache.match(req.mode === 'navigate' ? u.pathname : req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') { const home = await cache.match('/', { ignoreSearch: true }); if (home) return home; }
      throw err;
    }
  })());
});
