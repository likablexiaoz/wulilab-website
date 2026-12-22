'use strict';
/*
 * urls.js — SEO 友好链接统一生成器
 * 详情页统一为「顺序编号-语义 slug」：
 *   /demo/<no>-<slug>、/course/<no>-<slug>、/question/<no>-<slug>、/notice/<no>-<slug>
 *   /category/<slug>（分类已有语义 slug：bx1-ch1 等）
 * 旧数字 ID 链接由 seo-urls.js 301 到新地址；内部业务仍使用数据库自增 id。
 */
function cleanSlug(v) {
  return String(v == null ? '' : v).trim().replace(/^[-_]+|[-_]+$/g, '');
}
function contentUrl(row) {
  if (!row) return '/demo';
  if (row.seo_no) return '/demo/' + row.seo_no + '-' + (cleanSlug(row.seo_slug) || 'item');
  return '/demo/' + row.id;
}
function courseUrl(row) {
  if (!row) return '/courses';
  if (row.seo_no) return '/course/' + row.seo_no + '-' + (cleanSlug(row.seo_slug) || 'course');
  return '/course/' + row.id;
}
function questionUrl(row) {
  if (!row) return '/learn';
  if (row.seo_no) return '/question/' + row.seo_no + '-' + (cleanSlug(row.seo_slug) || 'item');
  return '/question/' + row.id;
}
function noticeUrl(row) {
  if (!row) return '/notices';
  if (row.seo_no) return '/notice/' + row.seo_no + '-' + (cleanSlug(row.seo_slug) || 'notice');
  return '/notice/' + row.id;
}
function categoryUrl(row) {
  if (!row) return '/category';
  return '/category/' + encodeURIComponent(cleanSlug(row.slug) || String(row.id));
}
// 解析新式「编号-slug」片段；纯数字旧链接返回 {no, slug:null}
function parseSeoSegment(seg) {
  const m = String(seg || '').match(/^(\d+)(?:-([a-z0-9]+(?:-[a-z0-9]+)*))?$/i);
  if (!m) return null;
  return { no: Number(m[1]), slug: m[2] ? m[2].toLowerCase() : null };
}
// 新内容尚无预生成 slug 时的降级：仅保留 ASCII 字母数字，避免出现空 slug
function fallbackSlug(title) {
  const s = String(title || '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return s.slice(0, 48).replace(/-+$/g, '') || 'item';
}
module.exports = { contentUrl, courseUrl, questionUrl, noticeUrl, categoryUrl, parseSeoSegment, fallbackSlug, cleanSlug };
