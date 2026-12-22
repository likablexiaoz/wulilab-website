'use strict';
const db = require('./db');

function now() { return new Date().toISOString(); }
function parseArr(v) { try { return JSON.parse(v || '[]'); } catch (_) { return []; } }

// ---------- 进度 ----------
// 上报即 upsert：同一 visitor+content 只保留一条，累计时长
function upsertProgress(visitorId, contentId, data) {
  const cur = db.prepare('SELECT * FROM progress WHERE visitor_id=? AND content_id=?').get(visitorId, contentId);
  const ts = now();
  if (cur) {
    // 播放过程中的 in_progress 上报不能把已完成状态回退
    const status = (cur.status === 'completed' && data.status === 'in_progress')
      ? 'completed'
      : (data.status !== undefined ? data.status : cur.status);
    const lastPos = data.last_pos !== undefined ? Number(data.last_pos) : cur.last_pos;
    const addTime = data.time_spent !== undefined ? Number(data.time_spent) : 0;
    db.prepare(
      `UPDATE progress SET status=?,last_pos=?,time_spent=?,updated_at=? WHERE id=?`
    ).run(status, lastPos, cur.time_spent + addTime, ts, cur.id);
  } else {
    db.prepare(
      `INSERT INTO progress (visitor_id,content_id,status,last_pos,time_spent,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?)`
    ).run(visitorId, contentId, data.status || 'in_progress', Number(data.last_pos) || 0,
      Number(data.time_spent) || 0, ts, ts);
  }
  return getProgress(visitorId, contentId);
}
function getProgress(visitorId, contentId) {
  const r = db.prepare(
    `SELECT p.*, c.title AS content_title FROM progress p
     LEFT JOIN contents c ON p.content_id=c.id
     WHERE p.visitor_id=? AND p.content_id=?`
  ).get(visitorId, contentId);
  return r || null;
}
function listProgress(visitorId) {
  return db.prepare(
    `SELECT p.*, c.title AS content_title FROM progress p
     LEFT JOIN contents c ON p.content_id=c.id
     WHERE p.visitor_id=? ORDER BY p.updated_at DESC`
  ).all(visitorId);
}

// ---------- 收藏 ----------
function addFavorite(visitorId, contentId) {
  const cur = db.prepare('SELECT id FROM favorites WHERE visitor_id=? AND content_id=?').get(visitorId, contentId);
  if (cur) return { favorited: true, id: cur.id, duplicated: true };
  const info = db.prepare(
    'INSERT INTO favorites (visitor_id,content_id,created_at) VALUES (?,?,?)'
  ).run(visitorId, contentId, now());
  return { favorited: true, id: Number(info.lastInsertRowid), duplicated: false };
}
function removeFavorite(visitorId, contentId) {
  const info = db.prepare('DELETE FROM favorites WHERE visitor_id=? AND content_id=?').run(visitorId, contentId);
  return info.changes > 0;
}
function listFavorites(visitorId) {
  return db.prepare(
    `SELECT f.id, f.content_id, f.created_at, c.title, c.summary, c.status, c.category_id
     FROM favorites f LEFT JOIN contents c ON f.content_id=c.id
     WHERE f.visitor_id=? ORDER BY f.created_at DESC`
  ).all(visitorId);
}

// ---------- 笔记 ----------
function createNote(visitorId, contentId, data) {
  const ts = now();
  const info = db.prepare(
    `INSERT INTO notes (visitor_id,content_id,title,body,created_at,updated_at) VALUES (?,?,?,?,?,?)`
  ).run(visitorId, contentId, data.title || '', data.body || '', ts, ts);
  return getNote(visitorId, Number(info.lastInsertRowid));
}
function getNote(visitorId, id) {
  return db.prepare('SELECT * FROM notes WHERE id=? AND visitor_id=?').get(id, visitorId) || null;
}
function listNotes(visitorId, contentId) {
  if (contentId) {
    return db.prepare('SELECT * FROM notes WHERE visitor_id=? AND content_id=? ORDER BY updated_at DESC').all(visitorId, contentId);
  }
  return db.prepare('SELECT * FROM notes WHERE visitor_id=? ORDER BY updated_at DESC').all(visitorId);
}
function updateNote(visitorId, id, data) {
  const cur = getNote(visitorId, id);
  if (!cur) return null;
  // 未提交的字段保持原值，避免只改标题却把正文清空
  db.prepare('UPDATE notes SET title=?,body=?,updated_at=? WHERE id=? AND visitor_id=?')
    .run(data.title !== undefined ? data.title : cur.title,
      data.body !== undefined ? data.body : cur.body, now(), id, visitorId);
  return getNote(visitorId, id);
}
function deleteNote(visitorId, id) {
  const info = db.prepare('DELETE FROM notes WHERE id=? AND visitor_id=?').run(id, visitorId);
  return info.changes > 0;
}

// ---------- 题目 ----------
function parseObj(v) { try { const x = JSON.parse(v || '{}'); return (x && typeof x === 'object') ? x : {}; } catch (_) { return {}; } }
function rowQuestion(r) {
  if (!r) return null;
  return Object.assign({}, r, {
    options: parseArr(r.options), answer: parseArr(r.answer),
    option_explanations: parseObj(r.option_explanations)
  });
}
function createQuestion(contentId, data) {
  const ts = now();
  const info = db.prepare(
    `INSERT INTO questions (content_id,type,stem,options,answer,explanation,step_index,option_explanations,allow_retry,sort_order,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(contentId, data.type || 'single', data.stem,
    JSON.stringify(data.options || []), JSON.stringify(data.answer || []),
    data.explanation || '',
    data.step_index !== undefined && data.step_index !== null && data.step_index !== '' ? Number(data.step_index) : null,
    JSON.stringify(data.option_explanations || {}),
    data.allow_retry ? 1 : 0,
    Number(data.sort_order) || 0, ts, ts);
  return getQuestion(Number(info.lastInsertRowid));
}
function getQuestion(id) {
  return rowQuestion(db.prepare('SELECT * FROM questions WHERE id=?').get(id));
}
function listQuestions(contentId) {
  const rows = contentId
    ? db.prepare('SELECT * FROM questions WHERE content_id=? ORDER BY sort_order,id').all(contentId)
    : db.prepare('SELECT * FROM questions ORDER BY content_id,sort_order,id').all();
  return rows.map(rowQuestion);
}
function updateQuestion(id, data) {
  if (!getQuestion(id)) return null;
  const cur = getQuestion(id);
  db.prepare(
    `UPDATE questions SET type=?,stem=?,options=?,answer=?,explanation=?,step_index=?,option_explanations=?,allow_retry=?,sort_order=?,updated_at=? WHERE id=?`
  ).run(
    data.type !== undefined ? data.type : cur.type,
    data.stem !== undefined ? data.stem : cur.stem,
    JSON.stringify(data.options !== undefined ? data.options : cur.options),
    JSON.stringify(data.answer !== undefined ? data.answer : cur.answer),
    data.explanation !== undefined ? data.explanation : cur.explanation,
    data.step_index !== undefined ? (data.step_index === '' || data.step_index === null ? null : Number(data.step_index)) : cur.step_index,
    JSON.stringify(data.option_explanations !== undefined ? data.option_explanations : cur.option_explanations),
    data.allow_retry !== undefined ? (data.allow_retry ? 1 : 0) : cur.allow_retry,
    data.sort_order !== undefined ? Number(data.sort_order) : cur.sort_order,
    now(), id
  );
  return getQuestion(id);
}
function deleteQuestion(id) {
  const info = db.prepare('DELETE FROM questions WHERE id=?').run(id);
  return info.changes > 0;
}

// ---------- 题目关联动画 ----------
function listAnimations(questionId) {
  return db.prepare(
    'SELECT * FROM question_animations WHERE question_id=? ORDER BY sort_order ASC, id ASC'
  ).all(questionId);
}
function getAnimation(id) {
  return db.prepare('SELECT * FROM question_animations WHERE id=?').get(id) || null;
}
function createAnimation(questionId, data) {
  const ts = now();
  const info = db.prepare(
    `INSERT INTO question_animations (question_id,title,source_type,content,sort_order,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?)`
  ).run(questionId, data.title || '', data.source_type || 'html', data.content || '',
    Number(data.sort_order) || 0, ts, ts);
  return getAnimation(Number(info.lastInsertRowid));
}
function updateAnimation(id, data) {
  const cur = getAnimation(id);
  if (!cur) return null;
  db.prepare(
    `UPDATE question_animations SET title=?,source_type=?,content=?,sort_order=?,updated_at=? WHERE id=?`
  ).run(
    data.title !== undefined ? data.title : cur.title,
    data.source_type !== undefined ? data.source_type : cur.source_type,
    data.content !== undefined ? data.content : cur.content,
    data.sort_order !== undefined ? Number(data.sort_order) : cur.sort_order,
    now(), id
  );
  return getAnimation(id);
}
function deleteAnimation(id) {
  return db.prepare('DELETE FROM question_animations WHERE id=?').run(id).changes > 0;
}
function countAnimationsByQuestion() {
  const rows = db.prepare('SELECT question_id, COUNT(*) n FROM question_animations GROUP BY question_id').all();
  const out = {};
  rows.forEach(function (r) { out[r.question_id] = r.n; });
  return out;
}

// ---------- 答题记录 ----------
// 答案约定为选项下标（数字）；规范化为数字后比较，兼容前端传字符串数字
function normalizeIdx(arr) {
  return (Array.isArray(arr) ? arr : []).map(Number).filter(function (n) { return Number.isFinite(n); }).sort(function (a, b) { return a - b; });
}
function submitAnswer(visitorId, questionId, choice) {
  const q = getQuestion(questionId);
  if (!q) return null;
  let ans, correct;
  if (q.type === 'blank') {
    // 填空：忽略大小写与首尾空格，命中任一可接受答案即判对
    ans = (Array.isArray(choice) ? choice : [choice]).map(function (x) { return String(x == null ? '' : x).trim(); });
    const accepted = (q.answer || []).map(function (x) { return String(x).trim().toLowerCase(); });
    correct = ans.length > 0 && ans.every(function (a) { return accepted.indexOf(a.toLowerCase()) >= 0; }) ? 1 : 0;
  } else {
    ans = normalizeIdx(choice);
    const expected = normalizeIdx(q.answer);
    correct = JSON.stringify(ans) === JSON.stringify(expected) ? 1 : 0;
  }
  const info = db.prepare(
    `INSERT INTO answers (visitor_id,question_id,content_id,choice,correct,created_at) VALUES (?,?,?,?,?,?)`
  ).run(visitorId, questionId, q.content_id, JSON.stringify(ans), correct, now());
  return {
    id: Number(info.lastInsertRowid), visitor_id: visitorId, question_id: questionId,
    content_id: q.content_id, choice: ans, correct: !!correct,
    answer: q.answer, explanation: q.explanation,
    option_explanations: q.option_explanations || {}, step_index: q.step_index || null
  };
}
function listAnswers(visitorId, contentId) {
  const rows = contentId
    ? db.prepare('SELECT * FROM answers WHERE visitor_id=? AND content_id=? ORDER BY created_at DESC').all(visitorId, contentId)
    : db.prepare('SELECT * FROM answers WHERE visitor_id=? ORDER BY created_at DESC').all(visitorId);
  return rows.map(function (r) {
    return Object.assign({}, r, { choice: parseArr(r.choice), correct: !!r.correct });
  });
}
function answerStats(visitorId) {
  const r = db.prepare(
    `SELECT COUNT(*) AS total, SUM(correct) AS correct FROM answers WHERE visitor_id=?`
  ).get(visitorId);
  return { total: r.total, correct: r.correct || 0 };
}

// ---------- 汇总（供学习中心）----------
function summary(visitorId) {
  const learned = db.prepare("SELECT COUNT(*) AS c FROM progress WHERE visitor_id=? AND status='completed'").get(visitorId).c;
  const fav = db.prepare('SELECT COUNT(*) AS c FROM favorites WHERE visitor_id=?').get(visitorId).c;
  const note = db.prepare('SELECT COUNT(*) AS c FROM notes WHERE visitor_id=?').get(visitorId).c;
  const ans = answerStats(visitorId);
  return {
    learned: learned, favorites: fav, notes: note,
    answers: ans.total, correct: ans.correct
  };
}

module.exports = {
  upsertProgress, getProgress, listProgress,
  addFavorite, removeFavorite, listFavorites,
  createNote, getNote, listNotes, updateNote, deleteNote,
  createQuestion, getQuestion, listQuestions, updateQuestion, deleteQuestion,
  listAnimations, getAnimation, createAnimation, updateAnimation, deleteAnimation, countAnimationsByQuestion,
  submitAnswer, listAnswers, answerStats, summary
};
