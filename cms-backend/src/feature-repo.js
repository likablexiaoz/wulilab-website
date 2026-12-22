'use strict';
/*
 * feature-repo.js — 教学闭环扩展数据访问
 * 统一搜索、演示邻接、分步讲解、错题/变式、章节地图、审核流、备课与作业。
 */
const db = require('./db');
const urls = require('./urls');

function now() { return new Date().toISOString(); }
function arr(v) { try { return JSON.parse(v || '[]'); } catch (_) { return []; } }
function json(v) { return JSON.stringify(v == null ? [] : v); }
function userWhere(visitorId, userId) {
  if (userId) return { sql: 'user_id=?', args: [Number(userId)] };
  return { sql: 'visitor_id=?', args: [String(visitorId || '')] };
}

// ---------- 统一搜索 ----------
function unifiedSearch(keyword, limit) {
  const kw = '%' + String(keyword || '').trim() + '%';
  const n = Math.min(50, Math.max(1, Number(limit) || 12));
  const contents = db.prepare(
    `SELECT c.id,c.title,c.summary,cat.name AS category_name,c.difficulty,c.knowledge_points,c.book,c.chapter,
       c.seo_no,c.seo_slug
     FROM contents c LEFT JOIN categories cat ON c.category_id=cat.id
     WHERE c.status='published' AND (c.title LIKE ? OR c.summary LIKE ? OR c.tags LIKE ? OR c.knowledge_points LIKE ? OR c.book LIKE ?)
     ORDER BY c.published_at DESC LIMIT ?`
  ).all(kw, kw, kw, kw, kw, n).map(function (r) {
    return Object.assign({}, r, { type: '演示', knowledge_points: arr(r.knowledge_points), href: urls.contentUrl(r) });
  });
  const questions = db.prepare(
    `SELECT q.id,q.stem,q.knowledge_points,c.title AS content_title,c.id AS content_id
     FROM questions q LEFT JOIN contents c ON q.content_id=c.id
     WHERE q.stem LIKE ? OR q.knowledge_points LIKE ? ORDER BY q.id DESC LIMIT ?`
  ).all(kw, kw, n).map(function (r) {
    return Object.assign({}, r, { type: '题目', knowledge_points: arr(r.knowledge_points), href: '/learn?qd=' + r.id });
  });
  const courses = db.prepare(
    `SELECT id,title,grade,goal,seo_no,seo_slug FROM courses WHERE title LIKE ? OR goal LIKE ? ORDER BY id DESC LIMIT ?`
  ).all(kw, kw, n).map(function (r) { return Object.assign({}, r, { type: '课程', href: urls.courseUrl(r) }); });
  const categories = db.prepare(
    `SELECT id,name,slug FROM categories WHERE name LIKE ? OR slug LIKE ? ORDER BY sort_order ASC LIMIT ?`
  ).all(kw, kw, n).map(function (r) { return Object.assign({}, r, { type: '分类', href: urls.categoryUrl(r) }); });
  return { keyword: keyword, contents: contents, questions: questions, courses: courses, categories: categories,
    total: contents.length + questions.length + courses.length + categories.length };
}

// ---------- 演示页邻接与教学信息 ----------
function contentNeighbors(id) {
  const cur = db.prepare(
    `SELECT c.id,c.title,c.summary,c.category_id,cat.name AS category_name,c.book,c.chapter,c.difficulty,c.knowledge_points,c.classroom_tips
     FROM contents c LEFT JOIN categories cat ON c.category_id=cat.id WHERE c.id=?`
  ).get(id);
  if (!cur) return null;
  const scope = cur.chapter > 0
    ? ' AND c.chapter=' + Number(cur.chapter) + ' AND c.book=\'' + String(cur.book || '').replace(/'/g, "''") + '\''
    : (cur.category_id ? ' AND c.category_id=' + Number(cur.category_id) : '');
  const prev = db.prepare(
    `SELECT c.id,c.title,c.seo_no,c.seo_slug FROM contents c WHERE c.status='published' ${scope} AND c.id<? ORDER BY c.id DESC LIMIT 1`
  ).get(id);
  const next = db.prepare(
    `SELECT c.id,c.title,c.seo_no,c.seo_slug FROM contents c WHERE c.status='published' ${scope} AND c.id>? ORDER BY c.id ASC LIMIT 1`
  ).get(id);
  if (prev) prev.url = urls.contentUrl(prev);
  if (next) next.url = urls.contentUrl(next);
  const chapterContents = db.prepare(
    `SELECT c.id,c.title,c.seo_no,c.seo_slug FROM contents c WHERE c.status='published' ${scope} ORDER BY c.id ASC LIMIT 200`
  ).all().map(function (r) { r.url = urls.contentUrl(r); return r; });
  return Object.assign({}, cur, { knowledge_points: arr(cur.knowledge_points),
    prev: prev || null, next: next || null, chapter_contents: chapterContents });
}

// ---------- 分步讲解 ----------
function listSteps(contentId) {
  return db.prepare('SELECT * FROM demo_steps WHERE content_id=? ORDER BY order_index,id').all(contentId)
    .map(function (r) {
      return Object.assign({}, r, { key_frames: arr(r.key_frames), params: arr(r.params) });
    });
}
function replaceSteps(contentId, steps) {
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM demo_steps WHERE content_id=?').run(contentId);
    const ins = db.prepare(
      `INSERT INTO demo_steps (content_id,order_index,phase,title,prompt,narration,key_frames,params,duration,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`
    );
    (steps || []).forEach(function (s, i) {
      ins.run(contentId, Number(s.order_index || i), s.phase || 'observe', s.title || '', s.prompt || '',
        s.narration || '', json(s.key_frames), json(s.params), Number(s.duration) || 0, now(), now());
    });
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  return listSteps(contentId);
}

// ---------- 变式训练 ----------
function listVariations(filter) {
  const where = [];
  const args = [];
  if (filter.question_id) { where.push('question_id=?'); args.push(Number(filter.question_id)); }
  if (filter.content_id) { where.push('content_id=?'); args.push(Number(filter.content_id)); }
  const sql = 'SELECT * FROM variations' + (where.length ? ' WHERE ' + where.join(' AND ') : '') +
    ' ORDER BY sort_order,id';
  return db.prepare(sql).all(...args);
}
function saveVariation(v) {
  const fields = ['question_id', 'content_id', 'stem', 'answer', 'target', 'difficulty', 'sort_order'];
  if (v.id) {
    const sets = fields.map(function (k) { return k + '=?'; }).concat(['updated_at=?']);
    db.prepare('UPDATE variations SET ' + sets.join(',') + ' WHERE id=?')
      .run(...fields.map(function (k) { return v[k] == null ? (k.indexOf('_id') >= 0 || k === 'sort_order' ? null : '') : v[k]; }), now(), v.id);
    return db.prepare('SELECT * FROM variations WHERE id=?').get(v.id);
  }
  const info = db.prepare(
    `INSERT INTO variations (question_id,content_id,stem,answer,target,difficulty,sort_order,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).run(v.question_id || null, v.content_id || null, v.stem || '', v.answer || '', v.target || '',
    v.difficulty || 'medium', Number(v.sort_order) || 0, now(), now());
  return db.prepare('SELECT * FROM variations WHERE id=?').get(Number(info.lastInsertRowid));
}
function deleteVariation(id) { return db.prepare('DELETE FROM variations WHERE id=?').run(id).changes > 0; }

// ---------- 错题本 ----------
function addMistake(payload) {
  const uid = payload.user_id ? Number(payload.user_id) : null;
  const vid = String(payload.visitor_id || '');
  const existing = db.prepare(
    `SELECT id,attempts FROM mistakes WHERE question_id=? AND resolved_at IS NULL AND
     ${uid ? 'user_id=?' : 'visitor_id=?'} ORDER BY id DESC LIMIT 1`
  ).get(Number(payload.question_id), uid || vid);
  if (existing) {
    db.prepare('UPDATE mistakes SET attempts=attempts+1,wrong_choice=? WHERE id=?')
      .run(json(payload.wrong_choice || []), existing.id);
    return db.prepare('SELECT * FROM mistakes WHERE id=?').get(existing.id);
  }
  const info = db.prepare(
    `INSERT INTO mistakes (visitor_id,user_id,question_id,wrong_choice,attempts,created_at)
     VALUES (?,?,?,?,1,?)`
  ).run(vid, uid, Number(payload.question_id), json(payload.wrong_choice || []), now());
  return db.prepare('SELECT * FROM mistakes WHERE id=?').get(Number(info.lastInsertRowid));
}
function listMistakes(visitorId, userId) {
  const w = userWhere(visitorId, userId);
  return db.prepare(
    `SELECT m.*,q.stem,q.answer,q.knowledge_points,c.title AS content_title,c.id AS content_id
     FROM mistakes m JOIN questions q ON m.question_id=q.id LEFT JOIN contents c ON q.content_id=c.id
     WHERE ${w.sql} AND m.resolved_at IS NULL ORDER BY m.id DESC LIMIT 200`
  ).all(...w.args).map(function (r) { return Object.assign({}, r, { knowledge_points: arr(r.knowledge_points), wrong_choice: arr(r.wrong_choice) }); });
}
function resolveMistake(id) {
  return db.prepare('UPDATE mistakes SET resolved_at=? WHERE id=? AND resolved_at IS NULL').run(now(), id).changes > 0;
}

// ---------- 学习周报 ----------
function weeklyReport(visitorId, userId) {
  const w = userWhere(visitorId, userId);
  const since = new Date(Date.now() - 7 * 86400000).toISOString();
  const count = function (sql, args) { return db.prepare(sql).get(...(args || [])).c; };
  const progress = count(`SELECT COUNT(*) c FROM progress WHERE ${w.sql} AND updated_at>=?`, w.args.concat([since]));
  const notes = count(`SELECT COUNT(*) c FROM notes WHERE ${w.sql} AND created_at>=?`, w.args.concat([since]));
  const favorites = count(`SELECT COUNT(*) c FROM favorites WHERE ${w.sql} AND created_at>=?`, w.args.concat([since]));
  const mistakes = count(`SELECT COUNT(DISTINCT question_id) c FROM answers WHERE ${w.sql} AND correct=0 AND created_at>=?`, w.args.concat([since]));
  const resolved = count(`SELECT COUNT(DISTINCT question_id) c FROM answers WHERE ${w.sql} AND correct=1 AND created_at>=?`, w.args.concat([since]));
  const mastered = count(`SELECT COUNT(*) c FROM mastery_ratings WHERE ${w.sql} AND level>=3 AND updated_at>=?`, w.args.concat([since]));
  const daily = db.prepare(
    `SELECT substr(created_at,1,10) AS day, COUNT(*) c FROM notes WHERE ${w.sql} AND created_at>=? GROUP BY day ORDER BY day`
  ).all(...w.args, since);
  return { range: '最近7天', progress: progress, notes: notes, favorites: favorites,
    mistakes: mistakes, resolved: resolved, mastered: mastered, daily_notes: daily,
    suggestion: mistakes > resolved ? '错题尚未清零，建议先看对应演示再做变式。' : '保持节奏，可尝试新的章节演示。' };
}

// ---------- 章节地图 ----------
function chapterMap(book) {
  const books = db.prepare(
    `SELECT name,slug FROM categories WHERE parent_id IS NULL ORDER BY sort_order`
  ).all();
  const chapters = db.prepare(
    `SELECT c.id,c.name,c.slug,c.sort_order,parent.name AS book_name
     FROM categories c LEFT JOIN categories parent ON c.parent_id=parent.id
     WHERE c.parent_id IS NOT NULL AND (?='' OR parent.name=?) ORDER BY parent.sort_order,c.sort_order`
  ).all(book || '', book || '');
  return chapters.map(function (c) {
    const demos = db.prepare(
      `SELECT id,title,difficulty,knowledge_points,seo_no,seo_slug FROM contents
       WHERE status='published' AND category_id=? ORDER BY id LIMIT 200`
    ).all(c.id).map(function (d) {
      return Object.assign({}, d, { knowledge_points: arr(d.knowledge_points), url: urls.contentUrl(d) });
    });
    return Object.assign({}, c, { demos: demos, progress: 0, url: urls.categoryUrl(c) });
  });
}

// ---------- 内容审核 ----------
function reviewQueue() {
  return db.prepare(
    `SELECT c.id,c.title,c.status,c.review_status,c.updated_at,cat.name AS category_name
     FROM contents c LEFT JOIN categories cat ON c.category_id=cat.id
     WHERE c.review_status!='approved' OR c.status='draft' ORDER BY c.updated_at DESC LIMIT 200`
  ).all();
}
function reviewContent(id, action, note, actorId) {
  const cur = db.prepare('SELECT id,status,review_status FROM contents WHERE id=?').get(id);
  if (!cur) return null;
  const next = action === 'approve' ? { status: 'published', review_status: 'approved' }
    : action === 'reject' ? { status: 'draft', review_status: 'rejected' }
      : { status: 'draft', review_status: 'pending' };
  db.prepare('UPDATE contents SET status=?,review_status=?,published_at=COALESCE(published_at,?) WHERE id=?')
    .run(next.status, next.review_status, next.status === 'published' ? now() : null, id);
  db.prepare(
    `INSERT INTO review_events (content_id,from_status,to_status,actor_id,note,created_at) VALUES (?,?,?,?,?,?)`
  ).run(id, cur.status + '/' + cur.review_status, next.status + '/' + next.review_status, actorId || null, note || '', now());
  return db.prepare('SELECT id,status,review_status FROM contents WHERE id=?').get(id);
}
function reviewHistory(id) {
  return db.prepare('SELECT * FROM review_events WHERE content_id=? ORDER BY id DESC LIMIT 100').all(id);
}

// ---------- 备课夹与作业 ----------
function listFolders(userId) {
  return db.prepare('SELECT * FROM prep_folders WHERE user_id=? ORDER BY updated_at DESC').all(userId);
}
function createFolder(userId, b) {
  const t = now();
  const info = db.prepare(
    `INSERT INTO prep_folders (user_id,title,description,book,chapter,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`
  ).run(userId, b.title || '未命名备课夹', b.description || '', b.book || '', Number(b.chapter) || 0, t, t);
  return db.prepare('SELECT * FROM prep_folders WHERE id=?').get(Number(info.lastInsertRowid));
}
function updateFolder(userId, id, b) {
  db.prepare('UPDATE prep_folders SET title=?,description=?,book=?,chapter=?,updated_at=? WHERE id=? AND user_id=?')
    .run(b.title || '未命名备课夹', b.description || '', b.book || '', Number(b.chapter) || 0, now(), id, userId);
  return db.prepare('SELECT * FROM prep_folders WHERE id=?').get(id);
}
function deleteFolder(userId, id) {
  return db.prepare('DELETE FROM prep_folders WHERE id=? AND user_id=?').run(id, userId).changes > 0;
}
function listItems(folderId) {
  return db.prepare(
    `SELECT pi.*,c.title AS content_title,c.summary,c.difficulty,c.knowledge_points,
            q.stem AS question_stem
     FROM prep_items pi LEFT JOIN contents c ON pi.content_id=c.id
     LEFT JOIN questions q ON pi.question_id=q.id
     WHERE pi.folder_id=? ORDER BY pi.sort_order,pi.id`
  ).all(folderId).map(function (r) { return Object.assign({}, r, { knowledge_points: arr(r.knowledge_points) }); });
}
function addItem(userId, b) {
  const folder = db.prepare('SELECT id FROM prep_folders WHERE id=? AND user_id=?').get(Number(b.folder_id), userId);
  if (!folder) return null;
  const info = db.prepare(
    `INSERT INTO prep_items (folder_id,content_id,question_id,note,sort_order,created_at) VALUES (?,?,?,?,?,?)`
  ).run(folder.id, b.content_id || null, b.question_id || null, b.note || '', Number(b.sort_order) || 0, now());
  db.prepare('UPDATE prep_folders SET updated_at=? WHERE id=?').run(now(), folder.id);
  return db.prepare('SELECT * FROM prep_items WHERE id=?').get(Number(info.lastInsertRowid));
}
function deleteItem(userId, id) {
  const info = db.prepare(
    `DELETE FROM prep_items WHERE id=? AND folder_id IN (SELECT id FROM prep_folders WHERE user_id=?)`
  ).run(id, userId);
  return info.changes > 0;
}
function listAssignments(teacherId) {
  return db.prepare('SELECT * FROM assignments WHERE teacher_id=? ORDER BY created_at DESC').all(teacherId)
    .map(function (r) { return Object.assign({}, r, { content_ids: arr(r.content_ids) }); });
}
function saveAssignment(teacherId, b) {
  const t = now();
  if (b.id) {
    db.prepare('UPDATE assignments SET title=?,description=?,content_ids=?,due_at=?,updated_at=? WHERE id=? AND teacher_id=?')
      .run(b.title || '未命名任务', b.description || '', json(b.content_ids), b.due_at || null, t, b.id, teacherId);
    return db.prepare('SELECT * FROM assignments WHERE id=?').get(b.id);
  }
  const info = db.prepare(
    `INSERT INTO assignments (teacher_id,title,description,content_ids,due_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`
  ).run(teacherId, b.title || '未命名任务', b.description || '', json(b.content_ids), b.due_at || null, t, t);
  return db.prepare('SELECT * FROM assignments WHERE id=?').get(Number(info.lastInsertRowid));
}
function deleteAssignment(teacherId, id) {
  return db.prepare('DELETE FROM assignments WHERE id=? AND teacher_id=?').run(id, teacherId).changes > 0;
}

// ---------- 班主任工作台 ----------
function listStudents(teacherId) {
  return db.prepare('SELECT * FROM class_students WHERE teacher_id=? ORDER BY student_no,name,id').all(teacherId);
}
function ensureStudent(teacherId, name, studentNo, isSample) {
  const clean = String(name || '').trim();
  if (!clean) return null;
  const found = db.prepare('SELECT * FROM class_students WHERE teacher_id=? AND name=?').get(teacherId, clean);
  if (found) return found;
  const info = db.prepare(
    'INSERT INTO class_students (teacher_id,name,student_no,is_sample,created_at) VALUES (?,?,?,?,?)'
  ).run(teacherId, clean, String(studentNo || '').trim(), isSample ? 1 : 0, now());
  return db.prepare('SELECT * FROM class_students WHERE id=?').get(Number(info.lastInsertRowid));
}
// 删除学生并清理其关联的违纪/请假记录，避免孤儿数据污染汇总
function deleteStudent(teacherId, name) {
  const clean = String(name || '').trim();
  if (!clean) return false;
  db.prepare('DELETE FROM discipline_records WHERE teacher_id=? AND student_name=?').run(teacherId, clean);
  db.prepare('DELETE FROM leave_records WHERE teacher_id=? AND student_name=?').run(teacherId, clean);
  return db.prepare('DELETE FROM class_students WHERE teacher_id=? AND name=?').run(teacherId, clean).changes > 0;
}
function listDiscipline(teacherId) {
  return db.prepare('SELECT * FROM discipline_records WHERE teacher_id=? ORDER BY occurred_at DESC,id DESC LIMIT 300').all(teacherId);
}
function saveDiscipline(teacherId, b) {
  const name = String(b.student_name || '').trim();
  if (!name) return null;
  const student = ensureStudent(teacherId, name, b.student_no, b.is_sample);
  const occurred = b.occurred_at || now();
  if (b.id) {
    db.prepare(`UPDATE discipline_records SET student_id=?,student_name=?,occurred_at=?,category=?,severity=?,
      description=?,handling=?,updated_at=? WHERE id=? AND teacher_id=?`)
      .run(student ? student.id : null, name, occurred, b.category || '课堂纪律', b.severity || '一般',
        b.description || '', b.handling || '待跟进', now(), b.id, teacherId);
    return db.prepare('SELECT * FROM discipline_records WHERE id=?').get(b.id);
  }
  const info = db.prepare(`INSERT INTO discipline_records
    (teacher_id,student_id,student_name,occurred_at,category,severity,description,handling,is_sample,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(teacherId, student ? student.id : null, name, occurred, b.category || '课堂纪律', b.severity || '一般',
      b.description || '', b.handling || '待跟进', b.is_sample ? 1 : 0, now(), now());
  return db.prepare('SELECT * FROM discipline_records WHERE id=?').get(Number(info.lastInsertRowid));
}
function deleteDiscipline(teacherId, id) {
  return db.prepare('DELETE FROM discipline_records WHERE id=? AND teacher_id=?').run(id, teacherId).changes > 0;
}
function listLeave(teacherId) {
  return db.prepare('SELECT * FROM leave_records WHERE teacher_id=? ORDER BY start_at DESC,id DESC LIMIT 300').all(teacherId);
}
function saveLeave(teacherId, b) {
  const name = String(b.student_name || '').trim();
  if (!name) return null;
  const student = ensureStudent(teacherId, name, b.student_no, b.is_sample);
  if (b.id) {
    db.prepare(`UPDATE leave_records SET student_id=?,student_name=?,start_at=?,end_at=?,leave_type=?,reason=?,
      status=?,updated_at=? WHERE id=? AND teacher_id=?`)
      .run(student ? student.id : null, name, b.start_at, b.end_at, b.leave_type || '事假',
        b.reason || '', b.status || '待确认', now(), b.id, teacherId);
    return db.prepare('SELECT * FROM leave_records WHERE id=?').get(b.id);
  }
  const info = db.prepare(`INSERT INTO leave_records
    (teacher_id,student_id,student_name,start_at,end_at,leave_type,reason,status,is_sample,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
    .run(teacherId, student ? student.id : null, name, b.start_at, b.end_at, b.leave_type || '事假',
      b.reason || '', b.status || '待确认', b.is_sample ? 1 : 0, now(), now());
  return db.prepare('SELECT * FROM leave_records WHERE id=?').get(Number(info.lastInsertRowid));
}
function deleteLeave(teacherId, id) {
  return db.prepare('DELETE FROM leave_records WHERE id=? AND teacher_id=?').run(id, teacherId).changes > 0;
}
function classSummary(teacherId) {
  const students = listStudents(teacherId);
  const disciplines = listDiscipline(teacherId);
  const leaves = listLeave(teacherId);
  const today = now().slice(0, 10);
  const rows = students.map(function (s) {
    const ds = disciplines.filter(function (d) { return d.student_name === s.name; });
    const ls = leaves.filter(function (l) { return l.student_name === s.name; });
    const days = ls.reduce(function (sum, l) {
      const a = new Date(l.start_at), b = new Date(l.end_at);
      return sum + (isNaN(a) || isNaN(b) ? 0 : Math.max(1, Math.round((b - a) / 86400000) + 1));
    }, 0);
    return Object.assign({}, s, {
      discipline_count: ds.length, leave_count: ls.length, leave_days: days,
      last_discipline: ds.length ? ds[0].occurred_at : null,
      last_leave: ls.length ? ls[0].start_at : null
    });
  }).sort(function (a, b) { return b.discipline_count - a.discipline_count || b.leave_count - a.leave_count; });
  const todayDiscipline = disciplines.filter(function (d) { return String(d.occurred_at).slice(0, 10) === today; });
  const pendingLeave = leaves.filter(function (l) { return l.status === '待确认'; });
  const overdueLeave = leaves.filter(function (l) { return l.status !== '已销假' && String(l.end_at).slice(0, 10) < today; });
  const pendingHandling = disciplines.filter(function (d) { return d.handling === '待跟进'; });
  return { students: rows, discipline_count: disciplines.length, leave_count: leaves.length,
    today_discipline: todayDiscipline, pending_leave: pendingLeave, overdue_leave: overdueLeave,
    pending_handling: pendingHandling, disciplines: disciplines, leaves: leaves };
}
function seedClassSamples(teacherId) {
  const students = ['示例学生A', '示例学生B', '示例学生C', '示例学生D'];
  students.forEach(function (n, i) { ensureStudent(teacherId, n, 'S' + (i + 1), true); });
  const d = new Date();
  const iso = function (offset) { return new Date(d.getTime() + offset * 86400000).toISOString(); };
  if (!listDiscipline(teacherId).length) {
    saveDiscipline(teacherId, { student_name: students[0], occurred_at: iso(0), category: '课堂纪律',
      severity: '一般', description: '示例：课堂上与同桌交谈', handling: '待跟进', is_sample: true });
    saveDiscipline(teacherId, { student_name: students[1], occurred_at: iso(-2), category: '作业',
      severity: '较重', description: '示例：未按时提交作业', handling: '已教育', is_sample: true });
    saveDiscipline(teacherId, { student_name: students[2], occurred_at: iso(-5), category: '迟到',
      severity: '一般', description: '示例：早读迟到', handling: '已联系家长', is_sample: true });
  }
  if (!listLeave(teacherId).length) {
    saveLeave(teacherId, { student_name: students[3], start_at: iso(-4), end_at: iso(-2),
      leave_type: '病假', reason: '示例：身体不适回家休息', status: '待确认', is_sample: true });
    saveLeave(teacherId, { student_name: students[0], start_at: iso(0), end_at: iso(1),
      leave_type: '事假', reason: '示例：家庭事务', status: '已批准', is_sample: true });
  }
  return classSummary(teacherId);
}
function clearClassSamples(teacherId) {
  db.prepare('DELETE FROM discipline_records WHERE teacher_id=? AND is_sample=1').run(teacherId);
  db.prepare('DELETE FROM leave_records WHERE teacher_id=? AND is_sample=1').run(teacherId);
  db.prepare(`DELETE FROM class_students WHERE teacher_id=? AND is_sample=1 AND
    name NOT IN (SELECT student_name FROM discipline_records WHERE teacher_id=?) AND
    name NOT IN (SELECT student_name FROM leave_records WHERE teacher_id=?)`).run(teacherId, teacherId, teacherId);
  return classSummary(teacherId);
}

function teachingDashboard() {
  const count = function (sql, args) { return db.prepare(sql).get(...(args || [])).c; };
  return {
    demo_steps: count('SELECT COUNT(*) c FROM demo_steps'),
    step_demos: count('SELECT COUNT(DISTINCT content_id) c FROM demo_steps'),
    variations: count('SELECT COUNT(*) c FROM variations'),
    mistakes: count('SELECT COUNT(*) c FROM answers WHERE correct=0'),
    corrected: count('SELECT COUNT(*) c FROM answers WHERE correct=1'),
    pending_review: count("SELECT COUNT(*) c FROM contents WHERE review_status='pending' OR review_status='rejected'"),
    chapters: count('SELECT COUNT(*) c FROM categories WHERE parent_id IS NOT NULL'),
    backups: count('SELECT COUNT(*) c FROM backups')
  };
}

module.exports = {
  unifiedSearch, contentNeighbors,
  listSteps, replaceSteps,
  listVariations, saveVariation, deleteVariation,
  addMistake, listMistakes, resolveMistake,
  weeklyReport, chapterMap,
  reviewQueue, reviewContent, reviewHistory,
  listFolders, createFolder, updateFolder, deleteFolder, listItems, addItem, deleteItem,
  listAssignments, saveAssignment, deleteAssignment,
  listStudents, ensureStudent, deleteStudent, listDiscipline, saveDiscipline, deleteDiscipline,
  listLeave, saveLeave, deleteLeave, classSummary, seedClassSamples, clearClassSamples,
  teachingDashboard
};
