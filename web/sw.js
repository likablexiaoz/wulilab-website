/*
 * sw.js — 物理动画实验室 PWA Service Worker
 * 策略：
 *  - 导航请求（页面）：网络优先，失败回退已缓存页面 / offline.html
 *  - 静态资源（css/js/图标/图片）：stale-while-revalidate（先返回缓存并后台更新）
 *  - 接口 / 受保护动画源码 / 文件包 / 管理端 / 第三方：一律直连网络，不缓存
 *  - 更新：版本号变更后清理旧缓存并接管页面
 */
'use strict';
var VERSION = 'wulilab-pwa-v2';
var SHELL_CACHE = VERSION + '-shell';
var ASSET_CACHE = VERSION + '-assets';
var PAGE_CACHE = VERSION + '-pages';

var PRECACHE = [
  '/offline.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/css/tokens.css',
  '/css/base.css',
  '/css/layout.css',
  '/css/theme.css',
  '/css/design-system.css',
  '/css/responsive.css',
  '/css/pages.css',
  '/js/layout.js',
  '/js/visitor.js',
  '/js/toast.js',
  '/js/pwa.js'
];

var PRECACHE_PAGES = [
  ['/', '/index.html'],
  ['/app', '/app.html'],
  ['/demo', '/demo.html'],
  ['/learn', '/learn.html'],
  ['/login', '/login.html'],
  ['/register', '/register.html']
];

self.addEventListener('install', function (event) {
  event.waitUntil((async function () {
    var cache = await caches.open(SHELL_CACHE);
    await Promise.allSettled(PRECACHE.map(function (u) {
      return cache.add(new Request(u, { cache: 'reload' })).catch(function () { return null; });
    }));
    // 页面用 pretty 地址抓取（避免 *.html 301 后的重定向响应），同时缓存 .html 别名
    await Promise.allSettled(PRECACHE_PAGES.map(function (pair) {
      var pretty = pair[0], alias = pair[1];
      return fetch(new Request(pretty, { cache: 'reload' })).then(function (res) {
        if (!res || !res.ok) return null;
        return cache.put(pretty, res.clone()).then(function () {
          if (alias) return cache.put(alias, res.clone());
          return null;
        });
      }).catch(function () { return null; });
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', function (event) {
  event.waitUntil((async function () {
    var keys = await caches.keys();
    await Promise.all(keys.map(function (k) {
      if (k.indexOf('wulilab-pwa-') === 0 && [SHELL_CACHE, ASSET_CACHE, PAGE_CACHE].indexOf(k) < 0) {
        return caches.delete(k);
      }
      return null;
    }));
    await self.clients.claim();
  })());
});

self.addEventListener('message', function (event) {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isExcluded(pathname) {
  return /^\/(?:api|protected|assets|admin|geogebra|thumbs|physics-demo|phet\/sims|__trap|downloads)(?:\/|$)/.test(pathname);
}

function isStaticAsset(pathname) {
  return /\.(?:css|js|png|jpe?g|gif|svg|webp|ico|woff2?|webmanifest)$/i.test(pathname) || pathname === '/manifest.webmanifest';
}

async function navigationHandler(request) {
  try {
    var response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      var copy = response.clone();
      caches.open(PAGE_CACHE).then(function (c) { c.put(request, copy).catch(function () {}); });
    }
    return response;
  } catch (err) {
    var cached = await caches.match(request, { ignoreSearch: true });
    if (cached) return cached;
    var offline = await caches.match('/offline.html');
    if (offline) return offline;
    return new Response(
      '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>网络不可用 · 物理动画实验室</title></head>' +
      '<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#f4faf6;color:#023c2d;font:15px/1.7 system-ui,sans-serif">' +
      '<main style="text-align:center;padding:24px"><h1 style="font-size:20px">网络暂时不可用</h1><p>请恢复网络后刷新重试</p><button onclick="location.reload()" style="padding:10px 20px;border:0;border-radius:10px;background:#147a4e;color:#fff;font-size:15px">重新加载</button></main></body></html>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
    );
  }
}

async function assetHandler(request) {
  var cached = await caches.match(request, { ignoreSearch: true });
  var network = fetch(request).then(function (response) {
    if (response && response.ok && response.type === 'basic') {
      var copy = response.clone();
      caches.open(ASSET_CACHE).then(function (c) { c.put(request, copy).catch(function () {}); });
    }
    return response;
  }).catch(function () { return cached; });
  return cached || network;
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (isExcluded(url.pathname)) return;
  if (request.mode === 'navigate') {
    event.respondWith(navigationHandler(request));
    return;
  }
  if (isStaticAsset(url.pathname)) {
    event.respondWith(assetHandler(request));
  }
});
