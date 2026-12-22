'use strict';
/* practice-repo.js — 练习会话与题目标记数据访问 */
const db = require('./db');
const lr = require('./learning-repo');
function now() { return new Date().toISOString(); }
function arr(v, d) { try { const x = JSON.parse(v); return Array.isArray(x) ? x : d; } catch (_) { return d; } }

function getSession(id) {
  const s = db.prepare('SELECT * FROM practice_sessions WHERE id=?').get(id);
  if (!s) return null;
  const items = db.prepare('SELECT * FROM practice_session_items WHERE session_id=? ORDER BY order_index,id').all(id);
  return Object.assign({}, s, { question_ids: arr(s.question_ids, []), items: items });
}
function listSessions(visitorId, contentId) {
  const rows = contentId
    ? db.prepare('SELECT * FROM practice_sessions WHERE visitor_id=? AND content_id=? ORDER BY started_at DESC').all(visitorId, contentId)
    : db.prepare('SELECT * FROM practice_sessions WHERE visitor_id=? ORDER BY started_at DESC').all(visitorId);
  return rows.map(function (s) { return Object.assign({}, s, { question_ids: arr(s.question_ids, []) }); });
}

// 依据模式选题：order 顺序；random 随机；mistakes 取该访客答错的题
function pickQuestions(contentId, mode, visitorId, limit) {
  let list = lr.listQuestions(contentId);
  if (mode === 'mistakes') {
    const wrong = db.prepare(
      `SELECT DISTINCT question_id FROM answers WHERE visitor_id=? AND content_id=? AND correct=0`
    ).all(visitorId, contentId).map(function (r) { return r.question_id; });
    list = list.filter(function (q) { return wrong.indexOf(q.id) >= 0; });
  } else if (mode === 'random') {
    list = list.slice().sort(function () { return Math.random() - 0.5; });
  }
  const max = Math.max(1, Math.min(200, Number(limit) || list.length || 1));
  return list.slice(0, max).map(function (q) { return q.id; });
}

function createSession(visitorId, contentId, mode, limit, explicitIds) {
  // 指定题目时按传入顺序建会话；否则按模式选题
  const ids = Array.isArray(explicitIds) && explicitIds.length
    ? explicitIds.slice()
    : pickQuestions(contentId, mode, visitorId, limit);
  const ts = now();
  const info = db.prepare(
    `INSERT INTO practice_sessions (visitor_id,content_id,mode,status,question_ids,total,started_at)
     VALUES (?,?,?,?,?,?,?)`
  ).run(visitorId, contentId, mode, 'ongoing', JSON.stringify(ids), ids.length, ts);
  const sid = Number(info.lastInsertRowid);
  const stmt = db.prepare(
    'INSERT INTO practice_session_items (session_id,question_id,order_index) VALUES (?,?,?)'
  );
  ids.forEach(function (qid, i) { stmt.run(sid, qid, i); });
  return getSession(sid);
}

function answerItem(sessionId, questionId, choice, correct) {
  const row = db.prepare(
    'SELECT * FROM practice_session_items WHERE session_id=? AND question_id=?'
  ).get(sessionId, questionId);
  if (!row) return null;
  db.prepare(
    `UPDATE practice_session_items SET choice=?,correct=?,attempts=attempts+1,answered_at=? WHERE id=?`
  ).run(JSON.stringify(choice), correct ? 1 : 0, now(), row.id);
  return db.prepare('SELECT * FROM practice_session_items WHERE id=?').get(row.id);
}

function submitSession(sessionId, timeSpent) {
  const s = getSession(sessionId);
  if (!s) return null;
  if (s.status !== 'submitted') {
    db.prepare(
      `UPDATE practice_sessions SET status='submitted',correct=?,time_spent=?,submitted_at=? WHERE id=?`
    ).run(s.items.filter(function (i) { return i.correct; }).length, Number(timeSpent) || 0, now(), sessionId);
  }
  return getSession(sessionId);
}

// 练习报告：按步骤聚合薄弱点
function report(sessionId) {
  const s = getSession(sessionId);
  if (!s) return null;
  const weak = [];
  s.items.forEach(function (it) {
    if (it.correct) return;
    const q = lr.getQuestion(it.question_id);
    weak.push({
      question_id: it.question_id,
      stem: q ? q.stem : '',
      step_index: q ? q.step_index : null,
      explanation: q ? q.explanation : ''
    });
  });
  const total = s.total || 0;
  return {
    id: s.id, content_id: s.content_id, mode: s.mode,
    total: total, correct: s.correct || 0,
    accuracy: total ? Math.round((s.correct || 0) / total * 100) : 0,
    time_spent: s.time_spent || 0,
    started_at: s.started_at, submitted_at: s.submitted_at,
    weak_steps: weak,
    items: s.items
  };
}

function toggleMark(visitorId, questionId) {
  const cur = db.prepare('SELECT id FROM question_marks WHERE visitor_id=? AND question_id=?').get(visitorId, questionId);
  if (cur) { db.prepare('DELETE FROM question_marks WHERE id=?').run(cur.id); return { marked: false }; }
  db.prepare('INSERT INTO question_marks (visitor_id,question_id,created_at) VALUES (?,?,?)').run(visitorId, questionId, now());
  return { marked: true };
}
function listMarks(visitorId) {
  return db.prepare(
    `SELECT m.question_id, q.stem, q.type FROM question_marks m
     LEFT JOIN questions q ON q.id=m.question_id
     WHERE m.visitor_id=? ORDER BY m.created_at DESC`
  ).all(visitorId);
}

module.exports = {
  getSession, listSessions, createSession, answerItem, submitSession, report,
  toggleMark, listMarks
};
