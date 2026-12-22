'use strict';
/*
 * seo-urls.js — 详情页 SEO 链接解析与旧链接 301 归一
 * 新规范：/<type>/<顺序编号>-<语义slug>；旧 /<type>/<内部ID> 永久 301 到新规范。
 * 浏览器地址保持新规范，服务端内部重写仍可携带内部 ID 供页面脚本/接口使用。
 */
const db = require('./db');
const urls = require('./urls');

const ENTITY = {
  demo: { table: 'contents', page: '/demo.html', param: 'id', prefix: '/demo/', canonical: urls.contentUrl },
  course: { table: 'courses', page: '/course.html', param: 'id', prefix: '/course/', canonical: urls.courseUrl },
  question: { table: 'question_demos', page: '/learn.html', param: 'qd', prefix: '/question/', canonical: urls.questionUrl },
  notice: { table: 'announcements', page: '/notices.html', param: 'id', prefix: '/notice/', canonical: urls.noticeUrl }
};

function queryString(u, dropKeys) {
  const q = new URLSearchParams(u.searchParams);
  (dropKeys || []).forEach(function (k) { q.delete(k); });
  const s = q.toString();
  return s ? '?' + s : '';
}
function redirect(res, location) {
  res.writeHead(301, { Location: location, 'Cache-Control': 'public, max-age=86400' });
  res.end();
  return false;
}
function rewrite(req, u, page, param, value) {
  u.pathname = page;
  if (param) u.searchParams.set(param, String(value));
  req.url = u.pathname + u.search;
  return page;
}
function canonicalWithQuery(u, path, dropKeys) {
  return path + queryString(u, dropKeys);
}
function rowById(table, id) {
  return db.prepare('SELECT * FROM ' + table + ' WHERE id=?').get(Number(id)) || null;
}
function rowBySeoNo(table, no) {
  return db.prepare('SELECT * FROM ' + table + ' WHERE seo_no=?').get(Number(no)) || null;
}
function rowCategoryBySlug(slug) {
  return db.prepare('SELECT * FROM categories WHERE slug=?').get(String(slug)) || null;
}

// 解析 /<prefix>/<seg> 详情路径；返回重写后的页面路径，false 表示已发送 301/结束响应，null 表示不匹配
function resolveDetail(req, res, pathname, u) {
  const clean = String(pathname || '').replace(/\/+$/, '') || '/';
  const m = clean.match(/^\/(demo|course|question|notice)\/([^/]+)$/);
  if (m) {
    const cfg = ENTITY[m[1]];
    const seg = decodeURIComponent(m[2]);
    const parsed = urls.parseSeoSegment(seg);
    if (!parsed) return null;
    if (parsed.slug) {
      // 新规范：编号-slug（要求与库中 slug 一致，否则 301 到规范地址）
      const row = rowBySeoNo(cfg.table, parsed.no);
      if (!row || row.status !== 'published') return null;
      const canonical = cfg.canonical(row);
      if (row.seo_slug !== parsed.slug) return redirect(res, canonicalWithQuery(u, canonical));
      req._seoCanonical = canonical;
      return rewrite(req, u, cfg.page, cfg.param, row.id);
    }
    // 纯数字：优先认为是旧内部 ID（旧链接永久归一）；否则视为省略 slug 的新编号
    let row = rowById(cfg.table, parsed.no);
    if (row) {
      if (row.status !== 'published') return null;
      const canonical = cfg.canonical(row);
      if (canonical === clean) { req._seoCanonical = canonical; return rewrite(req, u, cfg.page, cfg.param, row.id); }
      return redirect(res, canonicalWithQuery(u, canonical));
    }
    row = rowBySeoNo(cfg.table, parsed.no);
    if (row && row.status === 'published') {
      return redirect(res, canonicalWithQuery(u, cfg.canonical(row)));
    }
    return null;
  }
  // 分类：新规范 /category/<slug>；旧 /category/<数字ID> 301
  const cm = clean.match(/^\/category\/([^/]+)$/);
  if (cm) {
    const seg = decodeURIComponent(cm[1]);
    if (/^\d+$/.test(seg)) {
      const row = rowById('categories', seg);
      if (!row) return null;
      return redirect(res, canonicalWithQuery(u, urls.categoryUrl(row), ['cat']));
    }
    const row = rowCategoryBySlug(seg);
    if (!row) return null;
    req._seoCanonical = urls.categoryUrl(row);
    return rewrite(req, u, '/category.html', 'cat', row.id);
  }
  return null;
}

// 旧 .html?id= 等入口的目标地址：优先 301 到新规范链接，找不到则退回旧伪静态
function legacyTarget(prefix, value) {
  const type = String(prefix || '').replace(/^\/|\/$/g, '');
  if (type === 'category') {
    const c = rowById('categories', value);
    return c ? urls.categoryUrl(c) : '/category/' + value;
  }
  const cfg = ENTITY[type];
  if (cfg) {
    const row = rowById(cfg.table, value);
    if (row) return cfg.canonical(row);
  }
  return prefix + value;
}

// 旧筛选查询（/learn?qd=1、/notices?id=1、/category?cat=7）301 到新规范详情
function redirectLegacyQuery(req, res, pathname, u) {
  if (pathname === '/learn' && /^\d+$/.test(u.searchParams.get('qd') || '')) {
    const row = rowById('question_demos', u.searchParams.get('qd'));
    if (row && row.status === 'published') return redirect(res, canonicalWithQuery(u, urls.questionUrl(row), ['qd']));
  }
  if (pathname === '/notices' && /^\d+$/.test(u.searchParams.get('id') || '')) {
    const row = rowById('announcements', u.searchParams.get('id'));
    if (row && row.status === 'published') return redirect(res, canonicalWithQuery(u, urls.noticeUrl(row), ['id']));
  }
  if (pathname === '/category' && /^\d+$/.test(u.searchParams.get('cat') || '')) {
    const row = rowById('categories', u.searchParams.get('cat'));
    if (row) return redirect(res, canonicalWithQuery(u, urls.categoryUrl(row), ['cat']));
  }
  return false;
}

module.exports = { resolveDetail, legacyTarget, redirectLegacyQuery };
