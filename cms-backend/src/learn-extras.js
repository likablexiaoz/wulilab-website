'use strict';
/* learn-extras.js — 讲解与练习增强数据访问 */
const db = require('./db');
function now() { return new Date().toISOString(); }
function rows(v) { try { const x = JSON.parse(v || '[]'); return Array.isArray(x) ? x : []; } catch (_) { return []; } }

/* ---------- 公式收藏 ---------- */
function listFormulaBookmarks(visitorId) {
  return db.prepare('SELECT * FROM formula_bookmarks WHERE visitor_id=? ORDER BY created_at DESC').all(visitorId);
}
function toggleFormulaBookmark(visitorId, name, expression, note) {
  const cur = db.prepare('SELECT id FROM formula_bookmarks WHERE visitor_id=? AND name=?').get(visitorId, name);
  if (cur) { db.prepare('DELETE FROM formula_bookmarks WHERE id=?').run(cur.id); return { marked: false }; }
  db.prepare('INSERT INTO formula_bookmarks (visitor_id,name,expression,note,created_at) VALUES (?,?,?,?,?)')
    .run(visitorId, name, expression, note || '', now());
  return { marked: true };
}

/* ---------- 步骤批注 ---------- */
function listStepNotes(visitorId, contentId) {
  return db.prepare(
    'SELECT * FROM step_notes WHERE visitor_id=? AND content_id=? ORDER BY step_index, created_at'
  ).all(visitorId, contentId);
}
function saveStepNote(visitorId, contentId, stepIndex, body) {
  const cur = db.prepare(
    'SELECT id FROM step_notes WHERE visitor_id=? AND content_id=? AND step_index=?'
  ).get(visitorId, contentId, stepIndex);
  if (cur) {
    db.prepare('UPDATE step_notes SET body=?, updated_at=? WHERE id=?').run(body, now(), cur.id);
    return db.prepare('SELECT * FROM step_notes WHERE id=?').get(cur.id);
  }
  const info = db.prepare(
    'INSERT INTO step_notes (visitor_id,content_id,step_index,body,created_at,updated_at) VALUES (?,?,?,?,?,?)'
  ).run(visitorId, contentId, stepIndex, body, now(), now());
  return db.prepare('SELECT * FROM step_notes WHERE id=?').get(Number(info.lastInsertRowid));
}
function deleteStepNote(visitorId, id) {
  return db.prepare('DELETE FROM step_notes WHERE id=? AND visitor_id=?').run(id, visitorId).changes > 0;
}

/* ---------- 掌握度自评 ---------- */
function listMastery(visitorId, contentId) {
  return db.prepare('SELECT * FROM mastery_ratings WHERE visitor_id=? AND content_id=? ORDER BY step_index')
    .all(visitorId, contentId);
}
function rateMastery(visitorId, contentId, stepIndex, level) {
  db.prepare(
    `INSERT INTO mastery_ratings (visitor_id,content_id,step_index,level,updated_at) VALUES (?,?,?,?,?)
     ON CONFLICT(visitor_id,content_id,step_index) DO UPDATE SET level=excluded.level, updated_at=excluded.updated_at`
  ).run(visitorId, contentId, stepIndex, level, now());
  return db.prepare('SELECT * FROM mastery_ratings WHERE visitor_id=? AND content_id=? AND step_index=?')
    .get(visitorId, contentId, stepIndex);
}

/* ---------- 实验数据记录 ---------- */
function listExperimentLogs(visitorId, contentId) {
  return db.prepare('SELECT * FROM experiment_logs WHERE visitor_id=? AND content_id=? ORDER BY updated_at DESC')
    .all(visitorId, contentId).map(function (r) { return Object.assign({}, r, { rows: rows(r.rows_json) }); });
}
function withRows(r) { return r ? Object.assign({}, r, { rows: rows(r.rows_json) }) : null; }
function saveExperimentLog(visitorId, contentId, title, dataRows, id) {
  const payload = JSON.stringify(Array.isArray(dataRows) ? dataRows : []);
  if (id) {
    const cur = db.prepare('SELECT * FROM experiment_logs WHERE id=? AND visitor_id=?').get(id, visitorId);
    if (!cur) return null;
    db.prepare('UPDATE experiment_logs SET title=?,rows_json=?,updated_at=? WHERE id=?')
      .run(title || cur.title, payload, now(), id);
    return withRows(db.prepare('SELECT * FROM experiment_logs WHERE id=?').get(id));
  }
  const info = db.prepare(
    'INSERT INTO experiment_logs (visitor_id,content_id,title,rows_json,created_at,updated_at) VALUES (?,?,?,?,?,?)'
  ).run(visitorId, contentId, title || '实验记录', payload, now(), now());
  return withRows(db.prepare('SELECT * FROM experiment_logs WHERE id=?').get(Number(info.lastInsertRowid)));
}
function deleteExperimentLog(visitorId, id) {
  return db.prepare('DELETE FROM experiment_logs WHERE id=? AND visitor_id=?').run(id, visitorId).changes > 0;
}

module.exports = {
  listFormulaBookmarks, toggleFormulaBookmark,
  listStepNotes, saveStepNote, deleteStepNote,
  listMastery, rateMastery,
  listExperimentLogs, saveExperimentLog, deleteExperimentLog
};
