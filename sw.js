// Offline support: app shell is served stale-while-revalidate, dictionary data cache-first.
const SHELL = 'jpdict-shell-v2';
const DATA = 'jpdict-data-v1';
const SHELL_FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/builtin.js', 'js/kana.js', 'js/mdict.js', 'js/store.js', 'js/yomitan.js',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const DATA_FILES = ['data/index.txt', 'data/heads.txt', 'data/meta.json'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    await (await caches.open(SHELL)).addAll(SHELL_FILES);
    await (await caches.open(DATA)).addAll(DATA_FILES);
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![SHELL, DATA].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.includes('/data/')) {
    e.respondWith((async () => {
      const c = await caches.open(DATA);
      const hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => null);
    return hit || (await net) || new Response('离线', { status: 503 });
  })());
});
