'use strict';
/* announcement-repo.js — 教学公告数据访问层（零依赖） */
const db = require('./db');
const config = require('./config');
const urls = require('./urls');

const FIELDS = 'id,title,summary,body,category,status,pinned,author,published_at,created_at,updated_at,seo_no,seo_slug';
function now() { return new Date().toISOString(); }

function list(q) {
  const where = [];
  const args = [];
  if (q.status && q.status !== 'all') { where.push('status = ?'); args.push(q.status); }
  if (q.category) { where.push('category = ?'); args.push(q.category); }
  if (q.keyword) {
    where.push('(title LIKE ? OR summary LIKE ? OR body LIKE ?)');
    const kw = '%' + q.keyword + '%';
    args.push(kw, kw, kw);
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) c FROM announcements ${whereSql}`).get(...args).c;

  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(config.pageSize.max, Math.max(1, Number(q.pageSize) || config.pageSize.default));
  const offset = (page - 1) * pageSize;
  // 置顶优先，其次按发布时间/创建时间倒序；id 作为稳定兜底键
  const rows = db.prepare(
    `SELECT ${FIELDS} FROM announcements ${whereSql}
     ORDER BY pinned DESC, COALESCE(published_at, created_at) DESC, id DESC
     LIMIT ? OFFSET ?`
  ).all(...args, pageSize, offset);
  return {
    list: rows.map(function (r) { r.url = urls.noticeUrl(r); return r; }),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) || 0 }
  };
}

function get(id) {
  const r = db.prepare(`SELECT ${FIELDS} FROM announcements WHERE id=?`).get(id);
  if (r) r.url = urls.noticeUrl(r);
  return r || null;
}

function getBySeoNo(no) {
  const r = db.prepare(`SELECT ${FIELDS} FROM announcements WHERE seo_no=?`).get(Number(no));
  if (r) r.url = urls.noticeUrl(r);
  return r || null;
}

function create(data) {
  const ts = now();
  const publishedAt = data.status === 'published' ? (data.published_at || ts) : (data.published_at || null);
  const info = db.prepare(
    `INSERT INTO announcements
      (title,summary,body,category,status,pinned,author,published_at,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`
  ).run(
    data.title, data.summary || '', data.body || '', data.category || '通知',
    data.status || 'draft', data.pinned ? 1 : 0, data.author || '', publishedAt, ts, ts
  );
  return get(Number(info.lastInsertRowid));
}

function update(id, data) {
  const cur = get(id);
  if (!cur) return null;
  const merged = Object.assign({}, cur, data);
  let publishedAt = cur.published_at;
  if (data.published_at !== undefined) publishedAt = data.published_at || null;
  else if (merged.status === 'published' && !publishedAt) publishedAt = now();
  else if (merged.status !== 'published') publishedAt = null;

  db.prepare(
    `UPDATE announcements SET
      title=?,summary=?,body=?,category=?,status=?,pinned=?,author=?,published_at=?,updated_at=?
     WHERE id=?`
  ).run(
    merged.title, merged.summary || '', merged.body || '', merged.category || '通知',
    merged.status, merged.pinned ? 1 : 0, merged.author || '', publishedAt, now(), id
  );
  return get(id);
}

function setStatus(id, status) {
  return update(id, { status });
}

function remove(id) {
  return db.prepare('DELETE FROM announcements WHERE id=?').run(id).changes > 0;
}

function statusCounts() {
  const rows = db.prepare('SELECT status, COUNT(*) c FROM announcements GROUP BY status').all();
  const out = { all: 0, draft: 0, published: 0, archived: 0 };
  rows.forEach(function (r) { out[r.status] = r.c; out.all += r.c; });
  return out;
}

function categoryCounts(status) {
  const rows = db.prepare(
    `SELECT category, COUNT(*) c FROM announcements WHERE status=? GROUP BY category`
  ).all(status || 'published');
  const out = {};
  rows.forEach(function (r) { out[r.category] = r.c; });
  return out;
}

module.exports = {
  getBySeoNo, FIELDS, list, get, create, update, setStatus, remove, statusCounts, categoryCounts };
