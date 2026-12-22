'use strict';
/**
 * course-repo.js — 课程（教学单元）与错题本数据访问
 */
const db = require('./db');
const urls = require('./urls');
function now() { return new Date().toISOString(); }
function arr(v, d) { try { const x = JSON.parse(v); return Array.isArray(x) ? x : d; } catch (_) { return d; } }

function mapCourse(r) {
  if (!r) return null;
  return {
    id: r.id, title: r.title, description: r.description, category_id: r.category_id,
    cover: r.cover, grade: r.grade, weeks: r.weeks || 0, goal: r.goal || '',
    status: r.status, sort_order: r.sort_order,
    created_at: r.created_at, updated_at: r.updated_at,
    category_name: r.category_name || null,
    item_count: r.item_count === undefined ? undefined : r.item_count,
    seo_no: r.seo_no || null, seo_slug: r.seo_slug || '',
    url: urls.courseUrl(r)
  };
}

function listCourses(q) {
  q = q || {};
  const where = []; const args = [];
  if (q.status) { where.push('c.status=?'); args.push(q.status); }
  if (q.category_id) { where.push('c.category_id=?'); args.push(Number(q.category_id)); }
  if (q.keyword) { where.push('(c.title LIKE ? OR c.description LIKE ?)'); args.push('%'+q.keyword+'%','%'+q.keyword+'%'); }
  const wsql = where.length ? ('WHERE ' + where.join(' AND ')) : '';
  const rows = db.prepare(
    `SELECT c.*, cat.name AS category_name,
       (SELECT COUNT(*) FROM course_items ci WHERE ci.course_id=c.id) AS item_count
     FROM courses c LEFT JOIN categories cat ON c.category_id=cat.id
     ${wsql} ORDER BY c.sort_order ASC, c.id ASC`
  ).all(...args);
  return rows.map(mapCourse);
}

function getCourse(id, withItems) {
  const r = db.prepare(
    `SELECT c.*, cat.name AS category_name,
       (SELECT COUNT(*) FROM course_items ci WHERE ci.course_id=c.id) AS item_count
     FROM courses c LEFT JOIN categories cat ON c.category_id=cat.id WHERE c.id=?`
  ).get(id);
  const course = mapCourse(r);
  if (course && withItems !== false) course.items = listCourseItems(id);
  return course;
}

function listCourseItems(courseId) {
  return db.prepare(
    `SELECT ci.id, ci.content_id, ci.sort_order, ct.title AS content_title,
       ct.summary AS content_summary, ct.render_mode, ct.status,
       ct.seo_no AS content_seo_no, ct.seo_slug AS content_seo_slug
     FROM course_items ci LEFT JOIN contents ct ON ci.content_id=ct.id
     WHERE ci.course_id=? ORDER BY ci.sort_order ASC, ci.id ASC`
  ).all(courseId).map(function (r) {
    r.content_url = urls.contentUrl({ id: r.content_id, seo_no: r.content_seo_no, seo_slug: r.content_seo_slug });
    return r;
  });
}

function getCourseBySeoNo(no) {
  const r = db.prepare(
    `SELECT c.*, cat.name AS category_name,
       (SELECT COUNT(*) FROM course_items ci WHERE ci.course_id=c.id) AS item_count
     FROM courses c LEFT JOIN categories cat ON c.category_id=cat.id WHERE c.seo_no=?`
  ).get(Number(no));
  const course = mapCourse(r);
  if (course) course.items = listCourseItems(course.id);
  return course;
}

function createCourse(data) {
  const ts = now();
  const info = db.prepare(
    `INSERT INTO courses (title,description,category_id,cover,grade,weeks,goal,status,sort_order,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`
  ).run(data.title, data.description || '', data.category_id || null, data.cover || '',
    data.grade || '', Number(data.weeks) || 0, data.goal || '',
    data.status || 'published', Number(data.sort_order) || 0, ts, ts);
  return getCourse(Number(info.lastInsertRowid));
}

function updateCourse(id, data) {
  const cur = getCourse(id, false);
  if (!cur) return null;
  const m = Object.assign({}, cur, data);
  db.prepare(
    `UPDATE courses SET title=?,description=?,category_id=?,cover=?,grade=?,weeks=?,goal=?,status=?,sort_order=?,updated_at=? WHERE id=?`
  ).run(m.title, m.description || '', m.category_id || null, m.cover || '', m.grade || '',
    Number(m.weeks) || 0, m.goal || '', m.status, Number(m.sort_order) || 0, now(), id);
  return getCourse(id);
}

function deleteCourse(id) {
  return db.prepare('DELETE FROM courses WHERE id=?').run(id).changes > 0;
}

// 重建课程章节：事务内先清空再按传入 ID 顺序写入，保证章节顺序稳定
function setCourseItems(id, contentIds) {
  if (!Array.isArray(contentIds)) return null;
  // node:sqlite 用显式事务语句（无 transaction() 方法）
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM course_items WHERE course_id=?').run(id);
    const stmt = db.prepare('INSERT INTO course_items (course_id,content_id,sort_order) VALUES (?,?,?)');
    const seen = new Set();
    contentIds.forEach((cid, i) => {
      const n = Number(cid);
      if (!n || seen.has(n)) return;
      seen.add(n);
      stmt.run(id, n, i);
    });
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return getCourse(id);
}

// 课程学习进度：已完成的章节数 / 总章节数
// 课程进度：已完成章节数/总章节数/百分比，按访客 ID 独立统计
function courseProgress(courseId, visitorId) {
  const items = listCourseItems(courseId);
  const total = items.length;
  let completed = 0;
  if (total) {
    const ids = items.map(x => x.content_id);
    const ph = ids.map(() => '?').join(',');
    const rows = db.prepare(
      `SELECT content_id, status FROM progress WHERE visitor_id=? AND content_id IN (${ph})`
    ).all(visitorId, ...ids);
    const doneSet = new Set(rows.filter(r => r.status === 'completed').map(r => r.content_id));
    completed = items.filter(x => doneSet.has(x.content_id)).length;
  }
  return { course_id: courseId, total: total, completed: completed,
    percent: total ? Math.round(completed / total * 100) : 0 };
}

// 错题本：聚合答错的题目（按题目去重，记录最近一次错误与错误次数）
function mistakes(visitorId, contentId) {
  const where = ['a.visitor_id=?', 'a.correct=0'];
  const args = [visitorId];
  if (contentId) { where.push('a.content_id=?'); args.push(Number(contentId)); }
  const rows = db.prepare(
    `SELECT a.question_id, a.content_id,
       MAX(a.created_at) AS last_wrong, COUNT(*) AS wrong_count,
       q.stem, q.type, q.options, q.answer, q.explanation, c.title AS content_title
     FROM answers a
     LEFT JOIN questions q ON a.question_id=q.id
     LEFT JOIN contents c ON a.content_id=c.id
     WHERE ${where.join(' AND ')}
     GROUP BY a.question_id, a.content_id
     ORDER BY last_wrong DESC`
  ).all(...args);
  return rows.map(r => ({
    question_id: r.question_id, content_id: r.content_id, content_title: r.content_title,
    stem: r.stem, type: r.type, options: arr(r.options, []), answer: arr(r.answer, []),
    explanation: r.explanation, last_wrong: r.last_wrong, wrong_count: r.wrong_count,
    // 该生此题是否已答对过（用于标记"已攻克"）
    corrected: !!db.prepare(
      'SELECT 1 FROM answers WHERE visitor_id=? AND question_id=? AND correct=1 LIMIT 1'
    ).get(visitorId, r.question_id)
  }));
}

module.exports = {
  listCourses, getCourse, getCourseBySeoNo, listCourseItems, createCourse, updateCourse, deleteCourse,
  setCourseItems, courseProgress, mistakes
};
