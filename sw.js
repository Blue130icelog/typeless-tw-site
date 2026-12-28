// Typeless TW Web v3.2.0 — Safe Offline Service Worker
// - 同源 data/*.tsv 字庫與品牌圖示採版本化 Cache-First（離線秒查 96,840 字注音與嘸蝦米）
// - 同源 HTML/CSS/JS 採 Network-First（2.5 秒逾時秒退快取，杜絕 GitHub Pages 發版後舊快取卡死）
// - 所有非同源外部請求（Gemini / Groq / Deepgram / Google Drive / OAuth / 媠聲）100% 跳過零快取
const CACHE_SHELL = 'ttw-shell-v389';
const CACHE_DATA = 'ttw-data-v303';
const DATA_ASSETS = [
  './data/cns_zhuyin_tw.tsv?v=300',
  './data/boshiamy_table.tsv?v=300',
  './data/opencc_ts_pure.tsv?v=320',
  './shared-spec-data.js?v=389',
  './assets/favicon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    try {
      const c = await caches.open(CACHE_DATA);
      await Promise.allSettled(DATA_ASSETS.map(u => c.add(u)));
    } catch {}
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([CACHE_SHELL, CACHE_DATA]);
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => !keep.has(k)).map(k => caches.delete(k)));
    self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  // 嚴格排除所有外部 API 與非同源請求
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json')) return;

  const isStaticData = !url.pathname.endsWith('_catalog.json') && !url.pathname.endsWith('/changelog_archive.json') && (url.pathname.includes('/data/') || url.pathname.includes('/assets/icon-') || url.pathname.endsWith('/favicon.svg'));
  if (isStaticData) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_DATA);
      const hit = await cache.match(req);
      if (hit) return hit;
      const fresh = await fetch(req);
      if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
      return fresh;
    })());
    return;
  }

  // HTML / CSS / JS：Network-First（2.5 秒逾時退回快取）
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_SHELL);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2500);
    try {
      const fresh = await fetch(req, { cache: 'no-cache', signal: ctrl.signal });
      clearTimeout(timer);
      if (fresh && fresh.ok) cache.put(req, fresh.clone()).catch(() => {});
      return fresh;
    } catch {
      clearTimeout(timer);
      const hit = await cache.match(req, { ignoreSearch: false }) || await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      return new Response('目前處於離線狀態且尚未快取此頁面，請連網後重試。', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
  })());
});
