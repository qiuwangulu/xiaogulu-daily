/* ============================================================
 * 小咕噜的日常 —— 离线缓存 Service Worker（v3.6.96 起）
 * ------------------------------------------------------------
 * 目标：首次联网打开后把静态资源缓存到手机，之后打开秒开、
 *       断网也能看已有界面；家庭云同步/AI/天气/推送保持实时。
 *
 * 核心安全原则（务必遵守，改动前先读）：
 *   1. 只缓存【同源】的静态资源（app.js / index.html / 配置 / 图标 / lame）。
 *   2. 所有【跨源】请求（Supabase 云端、DeepSeek/通义 AI、open-meteo
 *      天气、wttr.in、PushPlus、讯飞语音）一律不接管、不缓存，
 *      交给浏览器走原生网络 —— 保证家庭数据共享实时、绝不读到旧数据。
 *   3. 导航请求 network-first：联网优先拿最新 index.html（新版缓存戳在
 *      这里），离线才回退缓存 —— 保证发版后家人能更新到新版本。
 *   4. 带版本号戳的静态资源 cache-first：URL 变化即新 key，天然避旧。
 *
 * 版本更新：每次发版改 CACHE_VERSION 与 PRECACHE 里带戳的资源路径。
 * ============================================================ */

const CACHE_VERSION = 'xiaogulu-v3.6.96';

// 首次安装时预缓存的核心静态资源（同源相对路径）
const PRECACHE = [
  './',
  './index.html',
  './app.js?v=v3.6.96',
  './app-config.js?v=v3.5.130',
  './std-config.js?v=v3.5.130',
  './favicon.svg',
  './assets/favicon.png',
  './assets/pwa-icon-192.webp'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('xiaogulu-') && k !== CACHE_VERSION)
            .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (_) { return; }

  // 【铁律】跨源请求一律不接管 —— 云端数据/AI/天气/推送必须实时联网
  if (url.origin !== self.location.origin) return;

  // 导航请求（打开页面）：network-first，保证能拿到最新版本
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req));
    return;
  }

  // 同源静态资源：cache-first（带版本号戳，URL 变即新版）
  event.respondWith(cacheFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE_VERSION);
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (_) {
    const cached = await cache.match(req) || await cache.match('./index.html');
    if (cached) return cached;
    return new Response('离线且无缓存', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE_VERSION);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res && res.ok) cache.put(req, res.clone());
  return res;
}
