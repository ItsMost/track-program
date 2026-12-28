// Lets the athlete page (/athlete/) open without internet.
// - Page: network first, so a new version shows at once; the saved one if there is no answer.
// - Code, styles, fonts: their names change with every version, so the saved copy is always right.
// - Data is not handled here; the page keeps its own copy (src/athlete/api.js).
const CACHE = 'tracklab-athlete-v1';
const PAGE = '/athlete/';
const EXTRAS = ['/athlete-manifest.json', '/icon.png'];
const PAGE_WAIT_MS = 4000;

const assetsIn = (html) => [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
// Only the fonts this page can show: Latin and Arabic.
const fontsIn = (css) => [...new Set([...css.matchAll(/url\(["']?([^"')]+\.woff2)["']?\)/g)].map((m) => m[1]))]
  .filter((u) => /-(latin|arabic)-\d+/.test(u));

// Copies a file unless it is already there; false when it can't be downloaded.
const keep = async (cache, url) => {
  const saved = await cache.match(url, { ignoreVary: true });
  if (saved) return saved;
  const res = await fetch(url);
  if (!res.ok) return null;
  await cache.put(url, res.clone());
  return res;
};

// The saved page is replaced only when all of its files are here.
const savePage = async (html) => {
  const cache = await caches.open(CACHE);
  const files = assetsIn(html);
  if (!files.some((f) => f.endsWith('.js'))) return; // not our page (e.g. a Wi-Fi sign-in page)
  const got = await Promise.all(files.map((f) => keep(cache, f)));
  if (got.some((r) => !r)) return;
  const styles = await Promise.all(files.map((f, i) => (f.endsWith('.css') ? got[i].text() : '')));
  const fonts = styles.flatMap(fontsIn);
  await Promise.allSettled([...fonts, ...EXTRAS].map((f) => keep(cache, f)));

  const old = await cache.match(PAGE);
  const oldFiles = old ? assetsIn(await old.text()) : [];
  await cache.put(PAGE, new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
  // Keep this version and the one before it (a page may still be open on it).
  const wanted = new Set([PAGE, ...EXTRAS, ...files, ...oldFiles, ...fonts].map((u) => new URL(u, self.location.origin).href));
  await Promise.all((await cache.keys()).filter((r) => !wanted.has(r.url)).map((r) => cache.delete(r)));
};

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const res = await fetch(PAGE);
    if (!res.ok) throw new Error('Athlete page not available');
    await savePage(await res.text());
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('tracklab-athlete-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

const openPage = async (event) => {
  const saved = await (await caches.open(CACHE)).match(PAGE);
  const live = fetch(event.request).then((res) => {
    if (!res.ok && saved) throw new Error('bad answer');
    return res;
  });
  const update = live.then(async (res) => { if (res.ok) await savePage(await res.clone().text()); }).catch(() => {});
  event.waitUntil(update);
  if (!saved) return live;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => resolve(saved), PAGE_WAIT_MS); });
  return Promise.race([live.catch(() => saved), late]).finally(() => clearTimeout(timer));
};

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    if (/^\/athlete(\/(index\.html)?)?$/.test(url.pathname)) event.respondWith(openPage(event));
    return;
  }
  if (url.pathname.startsWith('/assets/') || EXTRAS.includes(url.pathname)) {
    event.respondWith((async () => {
      const saved = await (await caches.open(CACHE)).match(url.pathname, { ignoreVary: true });
      return saved || fetch(request);
    })());
  }
});
