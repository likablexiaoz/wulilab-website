'use strict';
/*
 * shield.js — 站点反爬取 / 防盗链 / 访问限流 / 签名令牌基础层
 * 纯 Node 标准库（crypto / net），不引入外部依赖。
 * 职责：
 *   1) 全局安全响应头（nosniff / 同源嵌入 / 来源策略）
 *   2) 坏爬虫 UA 拦截、敏感路径/下载后缀拦截、蜜罐陷阱封禁
 *   3) 分桶限流（页面 / API / 敏感资源 / 登录）与批量遍历演示封禁
 *   4) HMAC 签名短时令牌（页面访问 Cookie、播放凭证、源码访问凭证）
 */
const crypto = require('node:crypto');
const config = require('./config');

const P = config.protection || {};
const SECRET = P.secret || process.env.SHIELD_SECRET || process.env.AUTH_SECRET || 'phy-lab-shield-secret-change-me';

// ---------- 基础编码 ----------
function b64url(buf) {
  return Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function unb64url(str) {
  const s = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  return Buffer.from(s + '='.repeat((4 - s.length % 4) % 4), 'base64');
}
function sha256Hex(v) { return crypto.createHash('sha256').update(String(v)).digest('hex'); }
function nowSec() { return Math.floor(Date.now() / 1000); }

// ---------- 令牌签发 / 校验 ----------
function sign(body) {
  return b64url(crypto.createHmac('sha256', SECRET).update(body).digest());
}
function issueToken(payload, ttlSec) {
  const data = Object.assign({}, payload, {
    exp: nowSec() + (ttlSec || 180),
    n: crypto.randomBytes(8).toString('hex')
  });
  const body = b64url(JSON.stringify(data));
  return body + '.' + sign(body);
}
function verifyToken(token) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const i = token.indexOf('.');
  if (i <= 0 || i !== token.lastIndexOf('.')) return null;
  const body = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expect = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expect);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let data;
  try { data = JSON.parse(unb64url(body).toString('utf8')); } catch (_) { return null; }
  if (!data || typeof data !== 'object' || typeof data.exp !== 'number') return null;
  if (data.exp < nowSec()) return null;
  return data;
}

// ---------- 请求信息 ----------
function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  let ip = xff ? String(xff).split(',')[0].trim() : (req.socket && req.socket.remoteAddress) || '';
  ip = ip.replace(/^::ffff:/, '');
  if (ip === '::1') ip = '127.0.0.1';
  return ip || 'unknown';
}
function uaOf(req) { return String(req.headers['user-agent'] || ''); }
function uaHash(req) { return sha256Hex(uaOf(req)).slice(0, 16); }
function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie;
  if (!raw) return out;
  String(raw).split(';').forEach(function (part) {
    const i = part.indexOf('=');
    if (i <= 0) return;
    const k = part.slice(0, i).trim();
    let v = part.slice(i + 1).trim();
    try { v = decodeURIComponent(v); } catch (_) { /* 保留原值 */ }
    out[k] = v;
  });
  return out;
}
function addSetCookie(res, cookie) {
  const prev = res.getHeader('Set-Cookie');
  if (!prev) res.setHeader('Set-Cookie', [cookie]);
  else if (Array.isArray(prev)) res.setHeader('Set-Cookie', prev.concat(cookie));
  else res.setHeader('Set-Cookie', [prev, cookie]);
}
function cookie(name, value, opts) {
  const o = opts || {};
  let s = name + '=' + encodeURIComponent(value) + '; Path=' + (o.path || '/') + '; HttpOnly; SameSite=' + (o.sameSite || 'Lax');
  if (o.maxAge !== undefined) s += '; Max-Age=' + Math.max(0, Math.floor(o.maxAge));
  if (o.secure) s += '; Secure';
  return s;
}
function isSecure(req) {
  return req.socket && req.socket.encrypted ||
    String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}

// ---------- 安全响应头 ----------
function applyHeaders(req, res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
}
function applyProtectedHeaders(res) {
  res.setHeader('Cache-Control', 'private, no-store, no-cache, must-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('Content-Disposition', 'inline');
}

// ---------- 响应拒绝 ----------
function deny(res, status, message, pathname) {
  if (res.headersSent) return;
  const isApi = String(pathname || '').indexOf('/api/') === 0;
  const body = Buffer.from(isApi
    ? JSON.stringify({ code: status >= 500 ? 5001 : 3002, message: message || '访问受限', data: null, timestamp: new Date().toISOString() })
    : '<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>访问受限</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f4faf6;color:#023c2d;font:15px/1.7 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}main{max-width:420px;padding:28px 30px;border:1px solid #d3e5d8;border-radius:18px;background:#fff;box-shadow:0 18px 44px rgba(2,60,45,.10);text-align:center}b{display:block;margin-bottom:6px;font-size:18px}p{margin:0;color:#3b564a}</style></head><body><main><b>' + (message || '访问受限') + '</b><p>请从网站页面正常访问，稍后再试。</p></main></body></html>', 'utf8');
  res.writeHead(status, {
    'Content-Type': isApi ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

// ---------- 爬虫 UA 特征 ----------
const BOT_UA = /(scrapy|httrack|wget|curl\/|python-requests|python-urllib|aiohttp|libwww|aria2|axel\b|go-http-client|postmanruntime|insomnia|apache-httpclient|okhttp|java\/|jakarta|flashget|thunder|xunlei|sitesucker|webcopier|teleport\s*pro|offline\s*explorer|webreaper|download\s*master|internet\s*download\s*manager|\bidm\b|httrack|winhttp|mozilla\/4\.0\s*\(compatible;\s*msie\s*6)/i;
// 正规搜索引擎爬虫白名单：只按 UA 精确识别主流索引爬虫，避免误伤导致 noindex/429
const SEARCH_BOT_UA = /(bingbot|bingpreview|msnbot|adidxbot|googlebot|google-inspectiontool|google-extended|storebot-google|baiduspider|sogou|360spider|haosouspider|yandexbot|yandeximages|duckduckbot|applebot|slurp|petalbot|seznambot|qwantify|mojeekbot|naverbot|daumoa)/i;
function isBotUA(ua) { return BOT_UA.test(String(ua || '')); }
function isSearchBotUA(ua) { return SEARCH_BOT_UA.test(String(ua || '')); }

// ---------- 敏感路径与下载后缀 ----------
function isSuspiciousPath(pathname) {
  const p = String(pathname || '');
  if (/\/(?:\.git|\.svn|\.hg|\.env|wp-admin|wp-login|wp-content|phpmyadmin|pma|xmlrpc\.php|vendor\/phpunit|cgi-bin)(?:\/|$)/i.test(p)) return true;
  if (/\/\.(?:DS_Store|htaccess|htpasswd|env[^/]*)$/i.test(p)) return true;
  if (/\.(?:zip|rar|7z|tar|tgz|gz|bak|old|sql|sqlite|db|env|ini|log|ggb|map)$/i.test(p)) return true;
  if (/\.(?:php|jsp|asp|aspx|sh|bash|exe|dll)$/i.test(p)) return true;
  return false;
}

// ---------- 蜜罐 ----------
function isTrapPath(pathname) {
  return /^\/__trap(?:\/|$)/.test(String(pathname || '')) || /^\/__crawl-trap(?:\/|$)/.test(String(pathname || ''));
}

// ---------- 限流与封禁 ----------
const buckets = new Map();
const bans = new Map();      // ip -> until(ms)
const crawl = new Map();     // ip -> [timestamps]

function hitLimit(ip, bucket, max, windowMs) {
  const now = Date.now();
  const key = ip + '|' + bucket;
  let b = buckets.get(key);
  if (!b || now - b.start >= windowMs) { b = { start: now, count: 0 }; buckets.set(key, b); }
  b.count++;
  if (buckets.size > 8000) {
    for (const [k, v] of buckets) {
      if (now - v.start > 300000) buckets.delete(k);
    }
  }
  return { allowed: b.count <= max, count: b.count, limit: max, resetAt: b.start + windowMs };
}
function ban(ip, ms) { bans.set(ip, Date.now() + ms); }
function isBanned(ip) {
  const until = bans.get(ip);
  if (!until) return false;
  if (until <= Date.now()) { bans.delete(ip); return false; }
  return true;
}
function hitCrawl(ip) {
  const now = Date.now();
  const arr = (crawl.get(ip) || []).filter(function (t) { return now - t < 60000; });
  arr.push(now);
  crawl.set(ip, arr);
  if (crawl.size > 5000) {
    for (const [k, v] of crawl) {
      if (!v.length || now - v[v.length - 1] > 120000) crawl.delete(k);
    }
  }
  const max = (P.crawl && P.crawl.maxPerMinute) || 100;
  return { allowed: arr.length <= max, count: arr.length };
}

function bucketFor(pathname) {
  if (/^\/api\/shield\//.test(pathname) || /^\/(?:protected|assets)\//.test(pathname) ||
      /^\/geogebra\//.test(pathname) || /^\/physics-demo\//.test(pathname) || /^\/phet\/sims\//.test(pathname)) {
    return { name: 'source', max: (P.sourceLimit && P.sourceLimit.max) || 240, windowMs: 60000 };
  }
  if (/^\/api\/auth\/(?:login|register)/.test(pathname)) {
    return { name: 'auth', max: (P.authLimit && P.authLimit.max) || 240, windowMs: 300000 };
  }
  if (/^\/api\//.test(pathname)) {
    return { name: 'api', max: (P.apiLimit && P.apiLimit.max) || 6000, windowMs: 60000 };
  }
  return { name: 'page', max: (P.pageLimit && P.pageLimit.max) || 600, windowMs: 60000 };
}

function isPageRequest(req, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  if (/^\/(?:api|admin|assets|geogebra|protected|physics-demo|phet\/sims|__trap)(?:\/|$)/.test(pathname)) return false;
  if (/\.[a-z0-9]{1,8}$/i.test(pathname) && !/\.html?$/i.test(pathname)) return false;
  return true;
}

// 每次页面访问签发短时页面凭证 Cookie，供引擎页面 / 物理演示校验来源
function ensurePageCookie(req, res) {
  const token = issueToken({ scope: 'page', ua: uaHash(req) }, P.pageCookieTtl || 900);
  addSetCookie(res, cookie('__pl_pg', token, {
    path: '/', maxAge: P.pageCookieTtl || 900, secure: isSecure(req)
  }));
  return token;
}
function validPage(req) {
  const c = parseCookies(req)['__pl_pg'];
  if (!c) return null;
  const data = verifyToken(c);
  if (!data || data.scope !== 'page' || data.ua !== uaHash(req)) return null;
  return data;
}
// 校验请求确实来自本站页面上下文（iframe / 站内点击），阻断直接拖走链接
function isSameOriginRequest(req) {
  const sfs = String(req.headers['sec-fetch-site'] || '');
  if (sfs === 'same-origin' || sfs === 'same-site') return true;
  const ref = req.headers.referer;
  if (ref) {
    try {
      const u = new URL(ref);
      const host = String(req.headers.host || '');
      return u.host === host && u.protocol.indexOf('http') === 0;
    } catch (_) { return false; }
  }
  return false;
}
function allowGatedPage(req, res) {
  if (!validPage(req)) { deny(res, 403, '动画资源受保护，请从演示页打开'); return false; }
  if (!isSameOriginRequest(req)) { deny(res, 403, '检测到非站内引用，已拒绝直接访问'); return false; }
  return true;
}

// 入口：返回 false 表示已拦截并结束响应
function inspect(req, res, pathname) {
  applyHeaders(req, res);
  if (P.enabled === false) return true;
  const ua = uaOf(req);
  // 搜索引擎爬虫（Bingbot / Googlebot / Baiduspider 等）直接放行：不限流、不封禁、不触发蜜罐，
  // 避免被反爬层返回 429/403（含 noindex）导致必应判定「不允许编制索引」
  if (isSearchBotUA(ua)) {
    if (isSuspiciousPath(pathname)) { deny(res, 404, '页面不存在', pathname); return false; }
    return true;
  }
  const ip = clientIp(req);

  if (isTrapPath(pathname)) {
    ban(ip, 24 * 3600 * 1000);
    deny(res, 403, '访问受限');
    return false;
  }
  if (isBanned(ip)) {
    deny(res, 429, '访问过于频繁，请稍后再试');
    return false;
  }
  // 放行健康检查 / 站点地图，避免运维探针与搜索引擎正常抓取站点地图被 UA 拦截
  const isMeta = /^\/(?:api\/health|robots\.txt|sitemap\.xml)$/.test(pathname);
  if (!isMeta && isBotUA(ua)) {
    deny(res, 403, '检测到自动化抓取工具，访问已被拒绝');
    return false;
  }
  if (isSuspiciousPath(pathname)) {
    deny(res, 404, '页面不存在');
    return false;
  }

  const b = bucketFor(pathname);
  const lim = hitLimit(ip, b.name, b.max, b.windowMs);
  if (!lim.allowed) {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((lim.resetAt - Date.now()) / 1000))));
    deny(res, 429, '请求过于频繁，请稍后再试');
    return false;
  }
  res.setHeader('X-RateLimit-Limit', String(lim.limit));

  // 批量遍历演示 / 源码：60 秒内超过阈值直接封禁
  if (/^\/demo\/\d+/.test(pathname) || /^\/protected\/(?:contents|source)\b/.test(pathname) ||
      /^\/geogebra\/(?!GeoGebra(?:\/|$))/.test(pathname)) {
    const c = hitCrawl(ip);
    if (!c.allowed) {
      ban(ip, (P.banMs && P.banMs.crawl) || 10 * 60 * 1000);
      deny(res, 429, '检测到批量抓取行为，访问已暂时封禁');
      return false;
    }
  }

  if (isPageRequest(req, pathname)) ensurePageCookie(req, res);
  return true;
}

module.exports = {
  b64url, unb64url, issueToken, verifyToken, sha256Hex,
  clientIp, uaOf, uaHash, parseCookies, addSetCookie, cookie, isSecure,
  applyHeaders, applyProtectedHeaders, deny,
  isBotUA, isSearchBotUA, isSuspiciousPath, isTrapPath, hitLimit, ban, isBanned, hitCrawl,
  ensurePageCookie, validPage, isSameOriginRequest, allowGatedPage, inspect,
  _reset: function () { buckets.clear(); bans.clear(); crawl.clear(); }
};
