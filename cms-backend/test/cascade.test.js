'use strict';
// 内容删除的级联清理核对：确保学习数据与关联题目不留孤儿记录
const db = require('../src/db');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
function count(table, where, args) {
  return db.prepare('SELECT COUNT(*) c FROM ' + table + ' WHERE ' + where).get(...(args || [])).c;
}

console.log('\n== 内容级联删除测试 ==');
const ts = 'cascade-' + Date.now();
const vid = ts + '-visitor';
let cid, qid, sid, courseId;
try {
  const now = new Date().toISOString();
  const c = db.prepare(
    `INSERT INTO contents (title,body,status,render_mode,created_at,updated_at) VALUES (?,?,?,?,?,?)`
  ).run('级联测试内容 ' + ts, 'body', 'draft', 'config', now, now);
  cid = Number(c.lastInsertRowid);
  const q = db.prepare(
    `INSERT INTO questions (content_id,type,stem,options,answer,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`
  ).run(cid, 'single', '级联测试题', '["A","B"]', '[0]', now, now);
  qid = Number(q.lastInsertRowid);

  db.prepare('INSERT INTO demo_configs (content_id,demo_key,updated_at) VALUES (?,?,?)').run(cid, 'cascade', now);
  db.prepare('INSERT INTO progress (visitor_id,content_id,created_at,updated_at) VALUES (?,?,?,?)').run(vid, cid, now, now);
  db.prepare('INSERT INTO favorites (visitor_id,content_id,created_at) VALUES (?,?,?)').run(vid, cid, now);
  db.prepare('INSERT INTO notes (visitor_id,content_id,body,created_at,updated_at) VALUES (?,?,?,?,?)').run(vid, cid, 'note', now, now);
  db.prepare('INSERT INTO question_animations (question_id,title,created_at,updated_at) VALUES (?,?,?,?)').run(qid, 'anim', now, now);
  db.prepare('INSERT INTO answers (visitor_id,question_id,content_id,choice,correct,created_at) VALUES (?,?,?,?,?,?)').run(vid, qid, cid, '[0]', 1, now);
  db.prepare('INSERT INTO question_marks (visitor_id,question_id,created_at) VALUES (?,?,?)').run(vid, qid, now);
  db.prepare('INSERT INTO step_notes (visitor_id,content_id,step_index,body,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(vid, cid, 0, 'step', now, now);
  db.prepare('INSERT INTO mastery_ratings (visitor_id,content_id,step_index,level,updated_at) VALUES (?,?,?,?,?)').run(vid, cid, 0, 2, now);
  db.prepare('INSERT INTO experiment_logs (visitor_id,content_id,title,rows_json,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(vid, cid, 'exp', '[]', now, now);
  const s = db.prepare(
    `INSERT INTO practice_sessions (visitor_id,content_id,started_at) VALUES (?,?,?)`
  ).run(vid, cid, now);
  sid = Number(s.lastInsertRowid);
  db.prepare('INSERT INTO practice_session_items (session_id,question_id,order_index) VALUES (?,?,?)').run(sid, qid, 0);
  const course = db.prepare(
    `INSERT INTO courses (title,created_at,updated_at) VALUES (?,?,?)`
  ).run('级联测试课程 ' + ts, now, now);
  courseId = Number(course.lastInsertRowid);
  db.prepare('INSERT INTO course_items (course_id,content_id,sort_order) VALUES (?,?,?)').run(courseId, cid, 0);

  const prepared = count('questions', 'content_id=?', [cid]) === 1 &&
    count('practice_session_items', 'session_id=?', [sid]) === 1;
  check('关联数据已建立', prepared);

  db.prepare('PRAGMA foreign_keys = ON;');
  db.prepare('DELETE FROM contents WHERE id=?').run(cid);

  const checks = [
    ['演示配置', 'demo_configs', 'content_id=?', cid],
    ['学习进度', 'progress', 'content_id=?', cid],
    ['收藏', 'favorites', 'content_id=?', cid],
    ['笔记', 'notes', 'content_id=?', cid],
    ['题目', 'questions', 'content_id=?', cid],
    ['题目动画', 'question_animations', 'question_id=?', qid],
    ['作答记录', 'answers', 'content_id=?', cid],
    ['题目标记', 'question_marks', 'question_id=?', qid],
    ['步骤批注', 'step_notes', 'content_id=?', cid],
    ['掌握度', 'mastery_ratings', 'content_id=?', cid],
    ['实验记录', 'experiment_logs', 'content_id=?', cid],
    ['练习会话', 'practice_sessions', 'content_id=?', cid],
    ['会话明细', 'practice_session_items', 'session_id=?', sid],
    ['课程章节', 'course_items', 'content_id=?', cid]
  ];
  checks.forEach(function (x) { check('删除内容后清理' + x[0], count(x[1], x[2], [x[3]]) === 0); });
} catch (e) {
  check('级联测试执行', false, e.message);
} finally {
  if (cid) db.prepare('DELETE FROM contents WHERE id=?').run(cid);
  if (courseId) db.prepare('DELETE FROM courses WHERE id=?').run(courseId);
  db.prepare('DELETE FROM progress WHERE visitor_id=?').run(vid);
  db.prepare('DELETE FROM favorites WHERE visitor_id=?').run(vid);
  db.prepare('DELETE FROM notes WHERE visitor_id=?').run(vid);
  db.prepare('DELETE FROM answers WHERE visitor_id=?').run(vid);
  db.prepare('DELETE FROM step_notes WHERE visitor_id=?').run(vid);
  db.prepare('DELETE FROM mastery_ratings WHERE visitor_id=?').run(vid);
  db.prepare('DELETE FROM experiment_logs WHERE visitor_id=?').run(vid);
}
console.log('\n== 测试结束 ==');
