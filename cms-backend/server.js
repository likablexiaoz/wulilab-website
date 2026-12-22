'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const config = require('./src/config');
const { handle } = require('./src/router');
const { send, CODE } = require('./src/http');
const assets = require('./src/assets');
const shield = require('./src/shield');
const protect = require('./src/protect');
const seoUrls = require('./src/seo-urls');
const urls = require('./src/urls');
const db = require('./src/db'); // 初始化数据库与表结构

const ROOT_DIR = path.join(__dirname, '..', 'web');   // 前台站点
const ADMIN_DIR = path.join(__dirname, 'admin');      // 管理端
const PHYSICS_DEMO_DIR = path.join(__dirname, '..', 'physics-demo'); // 引擎演示
const GGB_DIR = path.join(__dirname, '..', 'web', 'geogebra'); // GeoGebra 引擎与章资源
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.gif': 'image/gif', '.webp': 'image/webp', '.mp4': 'video/mp4',
  '.ggb': 'application/octet-stream', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive'
};

// 通用静态托管：prefix 为 URL 前缀，rootDir 为磁盘根目录
// 输入：请求方法、解码后的路径、URL 前缀与磁盘根目录；输出：静态文件内容或 404
function serveStatic(req, res, pathname, prefix, rootDir, noStore) {
  let rel = pathname.slice(prefix.length) || '/';
  if (rel === '/' || rel === '') rel = '/index.html';
  const safe = path.normalize(rel).replace(/^([/\\]|\.\.[/\\])+/, '');
  const file = path.join(rootDir, safe);
  if (!file.startsWith(rootDir)) return send(res, CODE.NOT_FOUND, '未找到', null, 404);
  fs.readFile(file, (err, data) => {
    if (err) {
      // 页面类请求返回友好的 404 页面；静态资源与接口仍保持 JSON 404
      const isPage = /\.html?$/i.test(pathname) || !path.extname(pathname);
      if (isPage && rootDir === ROOT_DIR) {
        return fs.readFile(path.join(ROOT_DIR, '404.html'), (e2, html) => {
          if (e2) return send(res, CODE.NOT_FOUND, '未找到', null, 404);
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8',
            'X-Robots-Tag': 'noindex' });
          res.end(html);
        });
      }
      return send(res, CODE.NOT_FOUND, '未找到', null, 404);
    }
    var ext = path.extname(file).toLowerCase();
    var isSw = pathname === '/sw.js' || pathname === '/manifest.webmanifest';
    var headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': noStore ? 'private, no-store'
        : (isSw || ext === '.webmanifest' ? 'no-cache, must-revalidate'
          : (/^(?:\.css|\.js|\.png|\.jpe?g|\.gif|\.svg|\.webp|\.ico|\.woff2?)$/.test(ext) ? 'public, max-age=3600' : 'no-cache'))
    };
    if (pathname === '/sw.js') headers['Service-Worker-Allowed'] = '/';
    if (noStore) {
      headers['X-Robots-Tag'] = 'noindex, nofollow, noarchive';
      headers['Content-Disposition'] = 'inline';
      headers['Cross-Origin-Resource-Policy'] = 'same-origin';
    }
    // 根站点 HTML 注入隐藏蜜罐链接：正常用户不可见，批量抓取器会跟随并触发封禁
    if (rootDir === ROOT_DIR && ext === '.html' && !noStore && !/^\/(?:phet\/sims|physics-demo)\//.test(pathname)) {
      var html = data.toString('utf8');
      // 服务端直出 canonical / og:url 绝对地址（详情页用 SEO 规范路径，其余页面把相对 canonical 补全为正式域名）
      var baseUrl = String(config.siteBaseUrl || 'http://127.0.0.1:8787').replace(/\/+$/, '');
      var canonTarget = req._seoCanonical || '';
      if (!canonTarget) {
        var canMatch = html.match(/<link\b[^>]*rel=["']canonical["'][^>]*href=["']([^"']*)["']/i);
        if (canMatch && canMatch[1] && canMatch[1].charAt(0) === '/') canonTarget = canMatch[1];
      }
      if (canonTarget) {
        var fullUrl = baseUrl + canonTarget;
        var safeUrl = fullUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
        html = html.replace(/(<link\b[^>]*rel=["']canonical["'][^>]*href=["'])[^"']*(["'])/i, '$1' + safeUrl + '$2');
        html = html.replace(/(<meta\b[^>]*property=["']og:url["'][^>]*content=["'])[^"']*(["'])/i, '$1' + safeUrl + '$2');
      }
      var isSearchBot = shield.isSearchBotUA(String(req.headers['user-agent'] || ''));
      if (!isSearchBot && (html.indexOf('</body>') >= 0 || html.indexOf('</BODY>') >= 0)) {
        var trap = '<a href="/__trap/crawl" class="crawl-trap" aria-hidden="true" tabindex="-1" rel="nofollow noindex" style="position:absolute;left:-9999px;top:auto;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none">资源索引</a>';
        data = Buffer.from(html.replace(/<\/body>/i, trap + '</body>'), 'utf8');
      } else {
        data = Buffer.from(html, 'utf8');
      }
    }
    res.writeHead(200, headers);
    res.end(data);
  });
}

// 伪静态：语义化路径 → 内部页面参数；浏览器地址不变，便于收录与分享
const PRETTY = [
  { re: /^\/category$/, page: '/category.html' },
  { re: /^\/courses$/, page: '/courses.html' },
  { re: /^\/roadmap$/, page: '/roadmap.html' },
  { re: /^\/demo$/, page: '/demo.html' },
  { re: /^\/learn$/, page: '/learn.html' },
  { re: /^\/curate$/, page: '/curate.html' },
  { re: /^\/notices$/, page: '/notices.html' },
  { re: /^\/profile$/, page: '/profile.html' },
  { re: /^\/register$/, page: '/register.html' },
  { re: /^\/login$/, page: '/login.html' },
  { re: /^\/map$/, page: '/map.html' },
  { re: /^\/workbench$/, page: '/workbench.html' },
  { re: /^\/headteacher$/, page: '/headteacher.html' },
  { re: /^\/phet$/, page: '/phet.html' },
  { re: /^\/app$/, page: '/app.html' },
];
function rewritePretty(req, pathname) {
  const u = new URL(req.url, 'http://localhost');
  for (const rule of PRETTY) {
    const m = pathname.match(rule.re);
    if (!m) continue;
    u.pathname = rule.page;
    if (rule.param && !u.searchParams.has(rule.param)) u.searchParams.set(rule.param, m[1]);
    req.url = u.pathname + u.search;
    return rule.page;
  }
  return pathname;
}
// 旧查询参数链接 301 到伪静态地址，保留其它参数（course / vid / keyword 等）
function redirectLegacy(req, res, pathname) {
  const u = new URL(req.url, 'http://localhost');
  const rule = {
    '/demo.html': { param: 'id', prefix: '/demo/', list: '/demo' },
    '/course.html': { param: 'id', prefix: '/course/', list: null },
    '/notices.html': { param: 'id', prefix: '/notice/', list: '/notices' },
    '/category.html': { param: 'cat', prefix: '/category/', list: '/category' },
    '/learn.html': { param: 'qd', prefix: '/question/', list: '/learn' },
    '/courses.html': { param: null, prefix: null, list: '/courses' },
    '/roadmap.html': { param: null, prefix: null, list: '/roadmap' },
    '/curate.html': { param: null, prefix: null, list: '/curate' },
    '/profile.html': { param: null, prefix: null, list: '/profile' },
    '/register.html': { param: null, prefix: null, list: '/register' },
    '/login.html': { param: null, prefix: null, list: '/login' },
    '/map.html': { param: null, prefix: null, list: '/map' },
    '/workbench.html': { param: null, prefix: null, list: '/workbench' },
    '/headteacher.html': { param: null, prefix: null, list: '/headteacher' },
    '/phet.html': { param: null, prefix: null, list: '/phet' }
  }[pathname];
  if (!rule) return false;
  let target;
  const value = rule.param ? u.searchParams.get(rule.param) : null;
  if (value && /^\d+$/.test(value) && rule.prefix) {
    u.searchParams.delete(rule.param);
    target = seoUrls.legacyTarget(rule.prefix, value) + (u.search === '?' ? '' : u.search);
  } else if (rule.list) {
    target = rule.list + (u.search === '?' ? '' : u.search);
  } else {
    return false;
  }
  res.writeHead(301, { Location: target, 'Cache-Control': 'public, max-age=86400' });
  res.end();
  return true;
}

// SEO：站点地图与 robots。公开地址由 SITE_URL 配置，避免硬编码域名。
// xmlEscape 负责把数据库文本转成合法的 XML 文本节点
function xmlEscape(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[m];
  });
}
// 汇总静态页、已发布演示/课程/公告，生成 sitemap.xml 字符串
function buildSitemap() {
  const base = config.siteBaseUrl.replace(/\/+$/, '');
  const stamp = new Date().toISOString().slice(0, 10);
  const entries = [];
  function add(pathname, lastmod, priority, changefreq) {
    const mod = String(lastmod || stamp).slice(0, 10);
    entries.push('  <url><loc>' + xmlEscape(base + pathname) + '</loc><lastmod>' +
      xmlEscape(mod) + '</lastmod><changefreq>' + (changefreq || 'weekly') +
      '</changefreq><priority>' + priority + '</priority></url>');
  }
  add('/', stamp, '1.0', 'daily');
  ['/category', '/learn', '/curate', '/courses', '/map', '/roadmap', '/notices', '/app'].forEach(function (p) {
    add(p, stamp, '0.8', 'weekly');
  });
  // 分类页（册次 + 章）便于必应按教材层级抓取
  db.prepare('SELECT id,slug,created_at FROM categories ORDER BY sort_order,id').all()
    .forEach(function (r) { add(urls.categoryUrl(r), r.created_at, '0.6', 'weekly'); });
  db.prepare("SELECT id,seo_no,seo_slug,updated_at FROM contents WHERE status='published' ORDER BY seo_no,id").all()
    .forEach(function (r) { add(urls.contentUrl(r), r.updated_at, '0.7', 'weekly'); });
  db.prepare("SELECT id,seo_no,seo_slug,updated_at FROM courses WHERE status='published' ORDER BY seo_no,id").all()
    .forEach(function (r) { add(urls.courseUrl(r), r.updated_at, '0.6', 'weekly'); });
  db.prepare("SELECT id,seo_no,seo_slug,updated_at FROM question_demos WHERE status='published' ORDER BY seo_no,id").all()
    .forEach(function (r) { add(urls.questionUrl(r), r.updated_at, '0.7', 'weekly'); });
  db.prepare("SELECT id,seo_no,seo_slug,updated_at FROM announcements WHERE status='published' ORDER BY seo_no,id").all()
    .forEach(function (r) { add(urls.noticeUrl(r), r.updated_at, '0.5', 'monthly'); });
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries.join('\n') + '\n</urlset>\n';
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, CODE.OK, 'ok', null, 204);
  const rawPath = new URL(req.url, 'http://localhost').pathname;
  // 统一规范化域名：wulilab.cn → www.wulilab.cn（301，权重集中到唯一规范域名；HTTP→HTTPS 由 Nginx 80 端口跳转）
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase();
  const reqHost = hostHeader.split(',')[0].trim().split(':')[0];
  if (reqHost === 'wulilab.cn' && !/^\/\.well-known\//.test(rawPath)) {
    res.writeHead(301, { Location: 'https://www.wulilab.cn' + req.url, 'Cache-Control': 'public, max-age=86400' });
    return res.end();
  }
  // 中文文件名在 URL 中是百分号编码，静态托管前必须解码，否则找不到文件
  let pathname = rawPath;
  try { pathname = decodeURIComponent(rawPath); } catch (_) { /* 非法编码按原路径处理 */ }

  // 反爬取 / 限流 / 蜜罐 / 安全响应头（所有请求先过保护层）
  if (!shield.inspect(req, res, pathname)) return;
  if (req.method === 'TRACE' || req.method === 'TRACK') return shield.deny(res, 405, '不支持的请求方法', pathname);

  if (pathname === '/api' || pathname.startsWith('/api/')) return handle(req, res);
  // 受保护的演示视图与源码下发（签名票据 + AES-GCM 加密）
  if (protect.handleProtected(req, res, pathname, new URL(req.url, 'http://localhost'))) return;
  if (redirectLegacy(req, res, pathname)) return;
  const uPretty = new URL(req.url, 'http://localhost');
  if (seoUrls.redirectLegacyQuery(req, res, pathname, uPretty)) return;
  const detailPage = seoUrls.resolveDetail(req, res, pathname, uPretty);
  if (detailPage === false) return;
  pathname = detailPage || rewritePretty(req, pathname);
  if (pathname === '/sitemap.xml') {
    const body = Buffer.from(buildSitemap(), 'utf8');
    res.writeHead(200, { 'Content-Type': 'application/xml; charset=utf-8',
      'X-Robots-Tag': 'noindex', 'Content-Length': body.length });
    return res.end(body);
  }
  if (pathname === '/robots.txt') {
    const base = config.siteBaseUrl.replace(/\/+$/, '');
    const privatePaths = ['/api/', '/admin/', '/assets/', '/protected/', '/geogebra/', '/physics-demo/',
      '/login', '/register', '/profile', '/workbench', '/headteacher', '/phet/sims/', '/__trap'];
    const disallow = privatePaths.map(function (p) { return 'Disallow: ' + p; }).join('\n');
    const body = Buffer.from(
      '# Bing / bingbot: full site access except private areas\n' +
      'User-agent: bingbot\nAllow: /\n' + disallow + '\n\n' +
      'User-agent: *\nAllow: /\n' + disallow + '\n\n' +
      'Sitemap: ' + base + '/sitemap.xml\n', 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8',
      'X-Robots-Tag': 'noindex', 'Content-Length': body.length });
    return res.end(body);
  }
  if (pathname === '/admin' || pathname.startsWith('/admin/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return serveStatic(req, res, pathname, '/admin', ADMIN_DIR);
  }
  // 动画资源包：必须携带短时票据或目录 Cookie，禁止直接下载
  if (pathname === '/assets' || pathname.startsWith('/assets/')) {
    return protect.handleAsset(req, res, pathname, new URL(req.url, 'http://localhost'));
  }
  // 引擎交互演示（physics-demo）：仅允许持有页面凭证的站内上下文访问
  if (pathname === '/physics-demo' || pathname.startsWith('/physics-demo/')) {
    if (!shield.allowGatedPage(req, res)) return;
    return serveStatic(req, res, pathname, '/physics-demo', PHYSICS_DEMO_DIR, true);
  }
  // PhET 仿真：仅允许站内页面/iframe 加载，阻断直接下载与外链
  if (pathname === '/phet/sims' || pathname.startsWith('/phet/sims/')) {
    if (!shield.allowGatedPage(req, res)) return;
    return serveStatic(req, res, pathname, '', ROOT_DIR, true);
  }
  // GeoGebra：仅开放引擎运行时；动画源码 HTML 全部走 /protected 加密下发
  if (pathname === '/geogebra/GeoGebra' || pathname.startsWith('/geogebra/GeoGebra/')) {
    return serveStatic(req, res, pathname, '/geogebra', GGB_DIR);
  }
  if (pathname === '/geogebra' || pathname.startsWith('/geogebra/')) {
    return shield.deny(res, 403, '动画源码受保护，请从演示页打开');
  }
  // 私人页面不进入搜索引擎索引
  if (/^\/(login|register|profile|workbench)(\.html)?\/?$/.test(pathname)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  // 其余走前台站点（根路径）
  return serveStatic(req, res, pathname, '', ROOT_DIR);
});

server.listen(config.port, config.host, () => {
  console.log(`站点首页: http://${config.host}:${config.port}/`);
  console.log(`管理端界面: http://${config.host}:${config.port}/admin`);
  console.log(`CMS API: http://${config.host}:${config.port}/api`);
});
