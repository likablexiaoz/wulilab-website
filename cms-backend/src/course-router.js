'use strict';
/**
 * course-router.js — 课程（教学单元）接口
 */
const { ok, ApiError, CODE, readJson, assert } = require('./http');
const cr = require('./course-repo');

function done(res, data, message) { ok(res, data, message); return true; }
function parseId(seg) {
  const id = Number(seg);
  assert(Number.isInteger(id) && id > 0, CODE.NOT_FOUND, '资源不存在');
  return id;
}
function parseQuery(url) {
  const q = {}; url.searchParams.forEach((v, k) => { q[k] = v; }); return q;
}

async function handle(req, res, path, method, url) {
  const q = parseQuery(url);

  // 课程列表（公开）
  if (path === '/api/courses' && method === 'GET') {
    return done(res, cr.listCourses(q));
  }
  // 新建课程（鉴权由外层 needsAuth 保证）
  if (path === '/api/courses' && method === 'POST') {
    const b = await readJson(req);
    assert(b.title && String(b.title).trim(), CODE.VALIDATION, '课程标题必填', { title: '请输入课程标题' });
    if (b.status) assert(['draft','published','archived'].includes(b.status), CODE.VALIDATION, '状态值不合法');
    return done(res, cr.createCourse(b), '课程已创建');
  }

  // 按 SEO 顺序编号读取课程（地址为 /course/<no>-<slug>）
  let m = path.match(/^\/api\/courses\/by-seo\/(\d+)$/);
  if (m && method === 'GET') {
    const c = cr.getCourseBySeoNo(parseId(m[1]));
    assert(c && c.status === 'published', CODE.NOT_FOUND, '课程不存在');
    return done(res, c);
  }

  // 课程进度（公开，前台按 visitor_id 查看）
  m = path.match(/^\/api\/courses\/(\d+)\/progress$/);
  if (m && method === 'GET') {
    const id = parseId(m[1]);
    assert(cr.getCourse(id, false), CODE.NOT_FOUND, '课程不存在');
    const v = q.visitor_id;
    assert(typeof v === 'string' && v.trim(), CODE.VALIDATION, 'visitor_id 必填');
    return done(res, cr.courseProgress(id, v.trim()));
  }

  // 章节编排（鉴权）
  m = path.match(/^\/api\/courses\/(\d+)\/items$/);
  if (m) {
    const id = parseId(m[1]);
    assert(cr.getCourse(id, false), CODE.NOT_FOUND, '课程不存在');
    if (method === 'GET') return done(res, { items: cr.listCourseItems(id) });
    if (method === 'PUT' || method === 'POST') {
      const b = await readJson(req);
      assert(Array.isArray(b.content_ids), CODE.VALIDATION, 'content_ids 必须是数组', { content_ids: '请提供章节内容 ID 数组' });
      return done(res, cr.setCourseItems(id, b.content_ids), '章节已保存');
    }
  }

  // 课程详情 / 编辑 / 删除
  m = path.match(/^\/api\/courses\/(\d+)$/);
  if (m) {
    const id = parseId(m[1]);
    if (method === 'GET') {
      const c = cr.getCourse(id);
      assert(c, CODE.NOT_FOUND, '课程不存在');
      return done(res, c);
    }
    if (method === 'PUT') {
      assert(cr.getCourse(id, false), CODE.NOT_FOUND, '课程不存在');
      const b = await readJson(req);
      if (b.title !== undefined) assert(String(b.title).trim(), CODE.VALIDATION, '课程标题必填');
      if (b.status) assert(['draft','published','archived'].includes(b.status), CODE.VALIDATION, '状态值不合法');
      return done(res, cr.updateCourse(id, b), '课程已更新');
    }
    if (method === 'DELETE') {
      assert(cr.deleteCourse(id), CODE.NOT_FOUND, '课程不存在');
      return done(res, null, '课程已删除');
    }
  }

  return false;
}

module.exports = { handle };
