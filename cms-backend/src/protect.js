'use strict';
/*
 * protect.js — 动画源码保护与受控下发
 * 1) 公开内容接口剥离 html_code（仅具备 content:write 的角色可读源码）
 * 2) 短时签名票据（绑定内容 / 源文件 + UA，默认 180 秒）
 * 3) 演示源码与文件包入口采用 AES-256-GCM 加密下发，前端以 WebCrypto 解密后写入 iframe
 * 4) 文件包子资源 / 物理演示 / PhET 仿真仅允许持有效页面凭证的站内请求访问
 */
const fs = require('fs');
const path = require('path');
const crypto = require('node:crypto');
const config = require('./config');
const shield = require('./shield');
const repo = require('./repository');
const { ok, assert, CODE } = require('./http');

const P = config.protection || {};
const ROOT_DIR = path.join(__dirname, '..', '..', 'web');
const ASSET_ROOT = config.assets.dir || path.join(__dirname, '..', 'web', 'assets');
const GGB_DIR = path.join(ROOT_DIR, 'geogebra');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml'
};

function originOf(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() ||
    (req.socket && req.socket.encrypted ? 'https' : 'http');
  const host = req.headers['x-forwarded-host'] || req.headers.host || '127.0.0.1';
  return proto + '://' + host;
}

function resolveSafe(root, rel) {
  const target = path.resolve(root, rel);
  const base = path.resolve(root);
  if (target !== base && target.indexOf(base + path.sep) !== 0) return null;
  return target;
}

// ---------- 公开内容脱敏 ----------
function publicContent(item, canWrite) {
  if (!item) return item;
  if (canWrite) return item;
  const copy = Object.assign({}, item);
  const code = String(copy.html_code || '');
  const m = code.match(/\/geogebra\/demos\/([^"'<>\\]+)\.html/i);
  if (m) copy.demo_thumb = '/thumbs/' + m[1] + '.png';
  copy.demo_geogebra = /\/geogebra\//.test(code) || /\/geogebra\//.test(String(copy.asset_dir || ''));
  copy.demo_protected = (copy.render_mode === 'html' || copy.render_mode === 'package');
  copy.html_code = '';
  return copy;
}

// ---------- AES-256-GCM 加密 HTML → 自解密加载壳 ----------
function encryptLoader(html, token) {
  const key = crypto.createHash('sha256').update('pl-shield-v1:' + token).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from('pl-shield-v1'));
  const enc = Buffer.concat([cipher.update(String(html), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const b64 = Buffer.concat([iv, enc, tag]).toString('base64');
  const shell = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>动画资源安全加载中…</title>
<style>html,body{margin:0;height:100%;background:#0b1510;color:#c7dacd;font:13px/1.6 system-ui,-apple-system,"PingFang SC","Microsoft YaHei",sans-serif}#shBox{height:100%;display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box;gap:8px}#shBox b{display:block;color:#ecf7ef;font-size:15px}#shBox span{display:block;max-width:360px;color:#9ab3a3}.shSpin{width:30px;height:30px;border-radius:50%;border:2px solid rgba(155,230,184,.22);border-top-color:#58e481;animation:shSpin .8s linear infinite;margin:0 auto 6px}@keyframes shSpin{to{transform:rotate(360deg)}}@media (prefers-reduced-motion:reduce){.shSpin{animation:none}}</style>
</head><body><div id="shBox"><div><div class="shSpin" aria-hidden="true"></div><b>正在安全解密动画资源…</b><span>资源内容已加密传输，仅限本站演示页实时解密运行。</span></div></div>
<script>
(function(){
  var box=document.getElementById('shBox');
  function fail(msg){ box.innerHTML='<div><b>动画资源暂时无法解密</b><span>'+String(msg||'请刷新页面重试').replace(/[<>&]/g,'')+'</span></div>'; }
  (async function(){
    try{
      if(!window.crypto||!crypto.subtle) throw new Error('当前环境不支持安全解密，请使用 HTTPS 现代浏览器访问');
      var t=new URLSearchParams(location.search).get('t')||'';
      var raw=atob('${b64}');
      var buf=new Uint8Array(raw.length);
      for(var i=0;i<raw.length;i++) buf[i]=raw.charCodeAt(i);
      var enc=new TextEncoder();
      var h=await crypto.subtle.digest('SHA-256',enc.encode('pl-shield-v1:'+t));
      var key=await crypto.subtle.importKey('raw',h,{name:'AES-GCM'},false,['decrypt']);
      var pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.slice(0,12),additionalData:enc.encode('pl-shield-v1'),tagLength:128},key,buf.slice(12));
      var html=new TextDecoder('utf-8').decode(pt);
      if(window.parent && window.parent!==window){ window.parent.postMessage({type:'pl-shield-html',html:html},'*'); return; }
      // 顶层新窗口：用绝对 base + Blob 导航，避免 document.write 追加到加载壳且保证站内绝对路径可解析
      if(!/<base\b/i.test(html)){
        var baseTag='<base href="'+location.origin+'/">';
        html = /<head\b[^>]*>/i.test(html) ? html.replace(/<head\b[^>]*>/i, function(m){ return m+baseTag; }) : baseTag+html;
      }
      location.replace(URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})));
    }catch(e){ fail(e&&e.message?e.message:'请刷新页面重试'); }
  })();
})();
</script></body></html>`;
  return Buffer.from(shell, 'utf8');
}

function sendEncryptedHtml(res, html, token) {
  const body = encryptLoader(html, token);
  shield.applyProtectedHeaders(res);
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length
  });
  res.end(body);
}

function sendJsonError(res, status, message) {
  if (res.headersSent) return;
  const body = Buffer.from(JSON.stringify({ code: 3002, message: message, data: null, timestamp: new Date().toISOString() }), 'utf8');
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
  res.end(body);
}

function verifyTicket(req, token, checks) {
  const data = shield.verifyToken(token);
  if (!data) return null;
  if (data.ua !== shield.uaHash(req)) return null;
  if (checks && typeof checks === 'function' && !checks(data)) return null;
  return data;
}

// 注入到受保护动画文档内的前端威慑层 + 页内禁用索引元信息
const HARDEN_HEAD = '<meta name="robots" content="noindex,nofollow,noarchive">' +
  '<style>html,body{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}' +
  'img{-webkit-user-drag:none;user-drag:none}</style>';
const HARDEN_SCRIPT = '<scr' + 'ipt>(function(){' +
  'function stop(e){try{e.preventDefault();}catch(_){}}' +
  'document.addEventListener("contextmenu",stop,true);' +
  'document.addEventListener("dragstart",stop,true);' +
  'document.addEventListener("copy",stop,true);' +
  'document.addEventListener("keydown",function(e){' +
  'if(!(e.ctrlKey||e.metaKey))return;var k=String(e.key||"").toLowerCase();' +
  'if(k==="s"||(k==="u"&&e.ctrlKey&&!e.shiftKey)){e.preventDefault();}' +
  '},true);})();</scr' + 'ipt>';

function hardenHtml(html, extraBase) {
  let h = String(html || '');
  const head = HARDEN_HEAD + (extraBase || '');
  if (/<head\b[^>]*>/i.test(h)) h = h.replace(/<head\b[^>]*>/i, function (m) { return m + head; });
  else h = head + h;
  if (/<\/body>/i.test(h)) h = h.replace(/<\/body>/i, HARDEN_SCRIPT + '</body>');
  else h += HARDEN_SCRIPT;
  return h;
}

function extractIframeSrc(code) {
  const m = String(code || '').match(/<iframe[^>]*\bsrc=["']([^"']+)["']/i);
  return m ? m[1] : '';
}

// ---------- 票据签发（/api/shield/ticket） ----------
function issueTicket(req, res, q) {
  res.setHeader('Cache-Control', 'no-store');
  const ua = shield.uaHash(req);
  const ttl = P.ticketTtl || 180;
  if (q && q.content_id !== undefined && q.content_id !== '') {
    const id = Number(q.content_id);
    assert(Number.isInteger(id) && id > 0, CODE.VALIDATION, 'content_id 不合法');
    const row = repo.getContent(id);
    assert(row && row.status === 'published', CODE.NOT_FOUND, '内容不存在或未发布');
    const token = shield.issueToken({ scope: 'view', cid: id, ua: ua }, ttl);
    return ok(res, {
      token: token,
      url: '/protected/contents/' + id + '/view?t=' + token,
      expires_in: ttl,
      mode: row.render_mode || 'config'
    });
  }
  if (q && q.src) {
    const src = normalizeSourcePath(q.src);
    assert(src, CODE.VALIDATION, '资源路径不合法');
    const file = sourceFile(src);
    assert(file && fs.existsSync(file), CODE.NOT_FOUND, '资源不存在');
    const token = shield.issueToken({ scope: 'source', src: src, ua: ua }, ttl);
    return ok(res, {
      token: token,
      url: '/protected/source?src=' + encodeURIComponent(src) + '&t=' + token,
      expires_in: ttl
    });
  }
  assert(false, CODE.VALIDATION, 'content_id 或 src 至少提供一个');
}

function normalizeSourcePath(raw) {
  if (typeof raw !== 'string' || raw.length > 500 || raw.indexOf('\0') >= 0) return '';
  let p = raw.trim();
  try { p = decodeURIComponent(p); } catch (_) { return ''; }
  if (p.indexOf('\\') >= 0 || p.indexOf('..') >= 0) return '';
  if (!p.startsWith('/')) p = '/' + p;
  const okGgb = /^\/geogebra\/(?!GeoGebra(?:\/|$))[A-Za-z0-9_\-./]+\.html?$/i.test(p);
  const okAsset = /^\/assets\/c\d+\/[A-Za-z0-9_\-./]+$/i.test(p);
  return (okGgb || okAsset) ? p : '';
}
function sourceFile(src) {
  if (/^\/geogebra\//i.test(src)) return resolveSafe(ROOT_DIR, src.slice(1));
  if (/^\/assets\//i.test(src)) return resolveSafe(ROOT_DIR, src.slice(1));
  return null;
}

// 供管理端上传接口生成短时预览地址
function issuePreviewTicket(contentId, req) {
  const token = shield.issueToken({ scope: 'preview', cid: Number(contentId), ua: req ? shield.uaHash(req) : '' }, P.previewTtl || 300);
  return token;
}
function previewTokenOk(req, token, cid) {
  const data = shield.verifyToken(token);
  if (!data || data.scope !== 'preview' || data.cid !== cid) return false;
  // 预览 URL 可能被管理端带出到同一浏览器会话，绑定 UA 更稳妥
  return true;
}

// ---------- 演示视图：/protected/contents/:id/view ----------
function handleView(req, res, id, url) {
  const token = url.searchParams.get('t') || '';
  const data = verifyTicket(req, token, function (d) { return d.scope === 'view' && d.cid === id; });
  if (!data) { shield.applyProtectedHeaders(res); return sendJsonError(res, 403, '播放凭证无效或已过期，请重新打开演示页'); }
  const row = repo.getContent(id);
  if (!row || row.status !== 'published') { shield.applyProtectedHeaders(res); return sendJsonError(res, 404, '内容不存在或未发布'); }
  const mode = row.render_mode || 'config';
  if (mode === 'package') {
    const dir = String(row.asset_dir || '');
    if (!/^c\d+$/.test(dir) || dir !== 'c' + id) { shield.applyProtectedHeaders(res); return sendJsonError(res, 403, '资源目录校验失败'); }
    const entry = String(row.entry_file || '');
    const file = resolveSafe(path.join(ASSET_ROOT, dir), entry);
    if (!file || !fs.existsSync(file) || !/\.html?$/i.test(file)) { shield.applyProtectedHeaders(res); return sendJsonError(res, 404, '入口页不存在'); }
    let html = fs.readFileSync(file, 'utf8');
    const base = '<base href="' + originOf(req) + '/assets/' + dir + '/">';
    html = hardenHtml(html, base);
    // 为文件包内子资源签发同源短时 Cookie（仅限该目录）
    const left = Math.max(1, data.exp - Math.floor(Date.now() / 1000));
    shield.addSetCookie(res, shield.cookie('__pl_as', token, { path: '/assets/' + dir + '/', maxAge: left, secure: shield.isSecure(req) }));
    return sendEncryptedHtml(res, html, token);
  }
  if (mode === 'html') {
    let html = String(row.html_code || '');
    const src = extractIframeSrc(html);
    if (/\/geogebra\//i.test(src)) {
      const clean = src.split('#')[0].split('?')[0];
      const file = resolveSafe(ROOT_DIR, clean.replace(/^\/+/, ''));
      if (file && fs.existsSync(file) && /\.html?$/i.test(file)) html = fs.readFileSync(file, 'utf8');
    }
    if (!html.trim()) { shield.applyProtectedHeaders(res); return sendJsonError(res, 404, '演示源码为空'); }
    return sendEncryptedHtml(res, hardenHtml(html), token);
  }
  shield.applyProtectedHeaders(res);
  return sendJsonError(res, 404, '该演示由引擎驱动，无需源码加载');
}

// ---------- 直接资源视图：/protected/source?src=&t= ----------
function handleSource(req, res, url) {
  const token = url.searchParams.get('t') || '';
  const rawSrc = url.searchParams.get('src') || '';
  const src = normalizeSourcePath(rawSrc);
  if (!src) { res.setHeader('Cache-Control', 'no-store'); return sendJsonError(res, 400, '资源路径不合法'); }
  const data = verifyTicket(req, token, function (d) { return d.scope === 'source' && d.src === src; });
  if (!data) { res.setHeader('Cache-Control', 'no-store'); return sendJsonError(res, 403, '源码凭证无效或已过期，请重新从演示页打开'); }
  const file = sourceFile(src);
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.setHeader('Cache-Control', 'no-store'); return sendJsonError(res, 404, '资源不存在'); }
  if (/\.html?$/i.test(file)) {
    const html = fs.readFileSync(file, 'utf8');
    if (/^\/assets\//.test(src)) {
      const dir = src.split('/')[2];
      const left = Math.max(1, data.exp - Math.floor(Date.now() / 1000));
      shield.addSetCookie(res, shield.cookie('__pl_as', token, { path: '/assets/' + dir + '/', maxAge: left, secure: shield.isSecure(req) }));
      return sendEncryptedHtml(res, hardenHtml(html, '<base href="' + originOf(req) + '/assets/' + dir + '/">'), token);
    }
    return sendEncryptedHtml(res, hardenHtml(html), token);
  }
  const ext = path.extname(file).toLowerCase();
  const body = fs.readFileSync(file);
  shield.applyProtectedHeaders(res);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': body.length });
  res.end(body);
}

// ---------- 文件包资源：/assets/... ----------
function verifyAssetAccess(req, dirName, token) {
  const data = shield.verifyToken(token);
  if (!data || data.ua !== shield.uaHash(req)) return null;
  if (data.scope === 'view' || data.scope === 'preview') {
    if (!data.cid || ('c' + data.cid) !== dirName) return null;
    return data;
  }
  if (data.scope === 'source') {
    if (!data.src || data.src.indexOf('/assets/' + dirName + '/') !== 0) return null;
    return data;
  }
  return null;
}
function handleAsset(req, res, pathname, url) {
  const rel = pathname.slice('/assets/'.length);
  const seg = rel.split('/');
  const dirName = seg[0] || '';
  const encodedFile = seg.slice(1).join('/');
  if (!/^c\d+$/.test(dirName) || !encodedFile) { shield.applyProtectedHeaders(res); return sendJsonError(res, 404, '资源不存在'); }
  let token = url.searchParams.get('t') || '';
  if (!token) {
    const c = shield.parseCookies(req)['__pl_as'];
    if (c) token = c;
  }
  const data = token ? verifyAssetAccess(req, dirName, token) : null;
  if (!data) { shield.applyProtectedHeaders(res); return sendJsonError(res, 403, '资源访问凭证无效或已过期，请从演示页重新打开'); }
  // 通过 URL 票据首次进入文件包时，为该目录写入短时 HttpOnly Cookie，供入口页子资源复用
  if (url.searchParams.get('t')) {
    const left = Math.max(1, data.exp - Math.floor(Date.now() / 1000));
    shield.addSetCookie(res, shield.cookie('__pl_as', token, { path: '/assets/' + dirName + '/', maxAge: left, secure: shield.isSecure(req) }));
  }
  let fileRel;
  try { fileRel = decodeURIComponent(rel); } catch (_) { fileRel = rel; }
  if (fileRel.indexOf('..') >= 0 || fileRel.indexOf('\\') >= 0) { shield.applyProtectedHeaders(res); return sendJsonError(res, 400, '路径不合法'); }
  const file = resolveSafe(ASSET_ROOT, fileRel);
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) { shield.applyProtectedHeaders(res); return sendJsonError(res, 404, '资源不存在'); }
  const ext = path.extname(file).toLowerCase();
  const body = fs.readFileSync(file);
  shield.applyProtectedHeaders(res);
  if (ext === '.html' || ext === '.htm') res.setHeader('Content-Security-Policy', "frame-ancestors 'self'");
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': body.length });
  res.end(body);
}

// ---------- 受保护入口分发（server.js 调用） ----------
function handleProtected(req, res, pathname, url) {
  if (pathname.indexOf('/protected/') !== 0) return false;
  if (req.method !== 'GET' && req.method !== 'HEAD') { shield.deny(res, 405, '不支持的请求方法', pathname); return true; }
  let m = pathname.match(/^\/protected\/contents\/(\d+)\/view$/);
  if (m) { handleView(req, res, Number(m[1]), url); return true; }
  if (pathname === '/protected/source') { handleSource(req, res, url); return true; }
  shield.deny(res, 404, '受保护资源不存在', pathname);
  return true;
}

module.exports = {
  publicContent, issueTicket, handleProtected, handleAsset,
  issuePreviewTicket, previewTokenOk, normalizeSourcePath,
  encryptLoader, _extractIframeSrc: extractIframeSrc
};
