'use strict';
/* question-demo-repo.js — 题目演示动画库（与教材动画演示 contents 分离） */
const db = require('./db');
const config = require('./config');
const urls = require('./urls');

const FIELDS = `id,title,summary,subject,exam_source,knowledge_points,difficulty,tags,view_count,
  source_file,status,sort_order,seo_no,seo_slug,created_at,updated_at`;
function now() { return new Date().toISOString(); }
function parseJson(v, fallback) { try { const x = JSON.parse(v); return x == null ? fallback : x; } catch (_) { return fallback; } }
function shape(r) {
  if (!r) return null;
  return Object.assign({}, r, {
    knowledge_points: parseJson(r.knowledge_points, []),
    tags: parseJson(r.tags, []),
    url: urls.questionUrl(r)
  });
}

function list(q) {
  const where = ['status = ?'];
  const args = [q.status || 'published'];
  if (q.subject) { where.push('subject = ?'); args.push(q.subject); }
  if (q.exam_source) { where.push('exam_source = ?'); args.push(q.exam_source); }
  if (q.keyword) {
    where.push('(title LIKE ? OR summary LIKE ? OR knowledge_points LIKE ?)');
    const kw = '%' + q.keyword + '%';
    args.push(kw, kw, kw);
  }
  const whereSql = 'WHERE ' + where.join(' AND ');
  const total = db.prepare(`SELECT COUNT(*) c FROM question_demos ${whereSql}`).get(...args).c;
  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(config.pageSize.max, Math.max(1, Number(q.pageSize) || config.pageSize.default));
  const offset = (page - 1) * pageSize;
  const rows = db.prepare(
    `SELECT ${FIELDS}, '/geogebra/questions/' || source_file AS src
     FROM question_demos ${whereSql}
     ORDER BY sort_order, id LIMIT ? OFFSET ?`
  ).all(...args, pageSize, offset);
  return { list: rows.map(shape), pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) || 0 } };
}

function get(id) {
  return shape(db.prepare(
    `SELECT ${FIELDS}, '/geogebra/questions/' || source_file AS src FROM question_demos WHERE id=?`
  ).get(id));
}

function getBySeoNo(no) {
  return shape(db.prepare(
    `SELECT ${FIELDS}, '/geogebra/questions/' || source_file AS src FROM question_demos WHERE seo_no=?`
  ).get(Number(no)));
}

function create(data) {
  const ts = now();
  const info = db.prepare(
    `INSERT INTO question_demos
      (title,summary,subject,exam_source,knowledge_points,difficulty,tags,view_count,source_file,status,sort_order,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    data.title, data.summary || '', data.subject || '综合', data.exam_source || '',
    JSON.stringify(data.knowledge_points || []), data.difficulty || '',
    JSON.stringify(data.tags || []), 0, data.source_file,
    data.status || 'published', Number(data.sort_order) || 0, ts, ts
  );
  return get(Number(info.lastInsertRowid));
}

function update(id, data) {
  const cur = get(id);
  if (!cur) return null;
  const merged = Object.assign({}, cur, data);
  db.prepare(
    `UPDATE question_demos SET
      title=?,summary=?,subject=?,exam_source=?,knowledge_points=?,difficulty=?,tags=?,
      source_file=?,status=?,sort_order=?,updated_at=?
     WHERE id=?`
  ).run(
    merged.title, merged.summary || '', merged.subject || '综合', merged.exam_source || '',
    JSON.stringify(merged.knowledge_points || []), merged.difficulty || '',
    JSON.stringify(merged.tags || []), merged.source_file, merged.status,
    Number(merged.sort_order) || 0, now(), id
  );
  return get(id);
}

function remove(id) {
  return db.prepare('DELETE FROM question_demos WHERE id=?').run(id).changes > 0;
}

function subjects() {
  return db.prepare(
    `SELECT subject, COUNT(*) c FROM question_demos WHERE status='published' GROUP BY subject ORDER BY c DESC`
  ).all();
}
function sources() {
  return db.prepare(
    `SELECT exam_source, COUNT(*) c FROM question_demos WHERE status='published' AND exam_source<>'' GROUP BY exam_source ORDER BY c DESC`
  ).all();
}

/* ---------- 个人痕迹 ---------- */
function isFavorite(visitorId, demoId) {
  return !!db.prepare('SELECT id FROM question_demo_favorites WHERE visitor_id=? AND demo_id=?').get(visitorId, demoId);
}
function toggleFavorite(visitorId, demoId) {
  if (isFavorite(visitorId, demoId)) {
    db.prepare('DELETE FROM question_demo_favorites WHERE visitor_id=? AND demo_id=?').run(visitorId, demoId);
    return { marked: false };
  }
  db.prepare('INSERT INTO question_demo_favorites (visitor_id,demo_id,created_at) VALUES (?,?,?)')
    .run(visitorId, demoId, now());
  return { marked: true };
}
function listFavorites(visitorId) {
  return db.prepare(
    `SELECT f.demo_id, d.title FROM question_demo_favorites f
     JOIN question_demos d ON d.id=f.demo_id
     WHERE f.visitor_id=? ORDER BY f.created_at DESC`
  ).all(visitorId);
}

function listNotes(visitorId, demoId) {
  return db.prepare(
    'SELECT id,demo_id,body,created_at,updated_at FROM question_demo_notes WHERE visitor_id=? AND demo_id=? ORDER BY updated_at DESC'
  ).all(visitorId, demoId);
}
function createNote(visitorId, demoId, body) {
  const ts = now();
  const info = db.prepare(
    'INSERT INTO question_demo_notes (visitor_id,demo_id,body,created_at,updated_at) VALUES (?,?,?,?,?)'
  ).run(visitorId, demoId, body, ts, ts);
  return db.prepare('SELECT id,demo_id,body,created_at,updated_at FROM question_demo_notes WHERE id=?')
    .get(Number(info.lastInsertRowid));
}
function deleteNote(visitorId, noteId) {
  return db.prepare('DELETE FROM question_demo_notes WHERE id=? AND visitor_id=?').run(noteId, visitorId).changes > 0;
}

function markViewed(visitorId, demoId) {
  const ts = now();
  db.prepare(
    `INSERT INTO question_demo_progress (visitor_id,demo_id,views,last_viewed_at) VALUES (?,?,1,?)
     ON CONFLICT(visitor_id,demo_id) DO UPDATE SET views=views+1, last_viewed_at=excluded.last_viewed_at`
  ).run(visitorId, demoId, ts);
  db.prepare('UPDATE question_demos SET view_count=view_count+1 WHERE id=?').run(demoId);
  return db.prepare('SELECT * FROM question_demo_progress WHERE visitor_id=? AND demo_id=?').get(visitorId, demoId);
}
function listProgress(visitorId) {
  return db.prepare(
    'SELECT demo_id,views,last_viewed_at FROM question_demo_progress WHERE visitor_id=? ORDER BY last_viewed_at DESC'
  ).all(visitorId);
}

/* ---------- 题目关联 ---------- */
function linkedQuestions(demoId) {
  return db.prepare(
    `SELECT q.id,q.stem,q.type FROM question_demo_links l
     JOIN questions q ON q.id=l.question_id
     WHERE l.demo_id=? ORDER BY q.id`
  ).all(demoId);
}
function linkedDemos(questionId) {
  return db.prepare(
    `SELECT d.id,d.title,d.exam_source FROM question_demo_links l
     JOIN question_demos d ON d.id=l.demo_id
     WHERE l.question_id=? ORDER BY d.id`
  ).all(questionId);
}
function setLinkedDemos(questionId, demoIds) {
  db.prepare('DELETE FROM question_demo_links WHERE question_id=?').run(questionId);
  const stmt = db.prepare('INSERT INTO question_demo_links (demo_id,question_id,created_at) VALUES (?,?,?)');
  const ts = now();
  (demoIds || []).forEach(function (did) { stmt.run(Number(did), questionId, ts); });
  return linkedDemos(questionId);
}
function setLinkedQuestions(demoId, questionIds) {
  db.prepare('DELETE FROM question_demo_links WHERE demo_id=?').run(demoId);
  const stmt = db.prepare('INSERT INTO question_demo_links (demo_id,question_id,created_at) VALUES (?,?,?)');
  const ts = now();
  (questionIds || []).forEach(function (qid) { stmt.run(demoId, Number(qid), ts); });
  return linkedQuestions(demoId);
}

module.exports = {
  getBySeoNo,
  FIELDS, list, get, create, update, remove, subjects, sources,
  isFavorite, toggleFavorite, listFavorites,
  listNotes, createNote, deleteNote,
  markViewed, listProgress,
  linkedQuestions, setLinkedQuestions, linkedDemos, setLinkedDemos
};
