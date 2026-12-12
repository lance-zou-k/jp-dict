// Offline support: app shell is network-first (falls back to cache offline), dictionary data cache-first.
// Requests bypass the browser HTTP cache: GitHub Pages sets max-age=600, which would otherwise
// let an old copy be stored as the "new" version.
const SHELL = 'jpdict-shell-v25';
const GAMEIMG = 'jpdict-gameimg-v1';
const DATA = 'jpdict-data-v1';
const SHELL_FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/builtin.js', 'js/kana.js', 'js/mdict.js', 'js/store.js', 'js/yomitan.js', 'js/quiz.js', 'js/sync.js', 'js/game.js', 'js/listen.js', 'js/tts.js', 'css/game.css',
  'game/data/asakusa.js', 'game/data/asakusa-map.js', 'game/data/world.js', 'game/data/story.js', 'game/data/tabi.js', 'game/data/tabi-photos.js', 'game/data/credits.json',
  'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const DATA_FILES = ['data/index.txt', 'data/heads.txt', 'data/meta.json'];

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const fresh = (u) => new Request(u, { cache: 'reload' });
    await (await caches.open(SHELL)).addAll(SHELL_FILES.map(fresh));
    const data = await caches.open(DATA);
    for (const u of DATA_FILES) if (!(await data.match(u))) await data.add(fresh(u));
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (![SHELL, DATA, GAMEIMG].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const isImg = url.pathname.includes('/game/img/');
  if (isImg || (url.pathname.includes('/data/') && !url.pathname.includes('/game/'))) {
    e.respondWith((async () => {
      const c = await caches.open(isImg ? GAMEIMG : DATA);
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
    try {
      const r = await Promise.race([
        fetch(e.request, { cache: 'no-cache' }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 4000)),
      ]);
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch {
      return (await c.match(e.request, { ignoreSearch: true })) || new Response('离线', { status: 503 });
    }
  })());
});
