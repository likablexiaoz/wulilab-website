'use strict';
/* question-demo-router.js — 题目演示动画库接口：公开只读 + 个人痕迹 + 管理端 CRUD */
const fs = require('fs');
const nodePath = require('path');
const { ok, ApiError, CODE, readJson, assert } = require('./http');
const qr = require('./question-demo-repo');
const permissions = require('./permissions');

const STATUSES = ['draft', 'published', 'archived'];
const SUBJECTS = ['力学', '电磁学', '综合'];
const DIFFICULTIES = ['', '基础', '提高', '压轴'];
const FILE_DIR = nodePath.join(__dirname, '..', '..', 'web', 'geogebra', 'questions');

function done(res, data, message) { ok(res, data, message); return true; }
function parseId(seg) {
  const id = Number(seg);
  assert(Number.isInteger(id) && id > 0, CODE.NOT_FOUND, '题目演示不存在');
  return id;
}
function visitorOf(q, body) {
  const v = (body && body.visitor_id) || q.visitor_id;
  assert(typeof v === 'string' && v.trim() && v.length <= 128,
    CODE.VALIDATION, 'visitor_id 必填且长度不超过 128', { visitor_id: '访客标识不能为空' });
  return v.trim();
}
function requireManager(req) {
  if (!req.user) throw new ApiError(CODE.UNAUTHORIZED, '未登录或令牌已失效');
  if (!permissions.can(req.user.role, 'question_demo:write')) {
    throw new ApiError(CODE.FORBIDDEN, '当前角色无权管理题目演示');
  }
}
// 题目演示字段校验：创建时必填项更严格，更新时按合并后的数据校验
function validate(data, isCreate) {
  const d = data || {}, errors = {}, out = {};
  if (isCreate || d.title !== undefined) {
    if (typeof d.title !== 'string' || !d.title.trim()) errors.title = '标题不能为空';
    else if (d.title.trim().length > 200) errors.title = '标题不能超过 200 字符';
    else out.title = d.title.trim();
  }
  if (d.summary !== undefined) {
    if (typeof d.summary !== 'string') errors.summary = '摘要必须是字符串';
    else if (d.summary.length > 300) errors.summary = '摘要不能超过 300 字符';
    else out.summary = d.summary.trim();
  }
  if (d.subject !== undefined) {
    if (!SUBJECTS.includes(d.subject)) errors.subject = '学科不合法';
    else out.subject = d.subject;
  }
  if (d.exam_source !== undefined) {
    if (typeof d.exam_source !== 'string' || d.exam_source.length > 50) errors.exam_source = '出处不能超过 50 字符';
    else out.exam_source = d.exam_source.trim();
  }
  if (d.difficulty !== undefined) {
    if (!DIFFICULTIES.includes(d.difficulty)) errors.difficulty = '难度不合法';
    else out.difficulty = d.difficulty;
  }
  if (d.knowledge_points !== undefined) {
    if (!Array.isArray(d.knowledge_points) || d.knowledge_points.some(function (x) { return typeof x !== 'string'; })) {
      errors.knowledge_points = '知识点必须是字符串数组';
    } else out.knowledge_points = d.knowledge_points;
  }
  if (d.tags !== undefined) {
    if (!Array.isArray(d.tags)) errors.tags = '标签必须是数组';
    else out.tags = d.tags;
  }
  if (d.status !== undefined) {
    if (!STATUSES.includes(d.status)) errors.status = '状态值不合法';
    else out.status = d.status;
  }
  if (d.sort_order !== undefined) {
    if (!Number.isFinite(Number(d.sort_order))) errors.sort_order = '排序值必须是数字';
    else out.sort_order = Number(d.sort_order);
  }
  if (isCreate || d.source_file !== undefined) {
    const f = String(d.source_file || '');
    if (!f || f !== nodePath.basename(f) || !/\.(html|htm)$/i.test(f) || f.indexOf('..') >= 0) {
      errors.source_file = '源文件必须是安全的 HTML 文件名';
    } else if (!fs.existsSync(nodePath.join(FILE_DIR, f))) {
      errors.source_file = '源文件不存在，请先上传';
    } else out.source_file = f;
  }
  if (Object.keys(errors).length) throw new ApiError(CODE.VALIDATION, '字段校验失败', errors);
  return out;
}

async function handle(req, res, path, method, q) {
  if (path === '/api/question-demos' && method === 'GET') return done(res, qr.list(q));
  let sm = path.match(/^\/api\/question-demos\/by-seo\/(\d+)$/);
  if (sm && method === 'GET') {
    const item = qr.getBySeoNo(parseId(sm[1]));
    assert(item && item.status === 'published', CODE.NOT_FOUND, '题目演示不存在');
    return done(res, item);
  }
  if (path === '/api/question-demos/subjects' && method === 'GET') return done(res, qr.subjects());
  if (path === '/api/question-demos/sources' && method === 'GET') return done(res, qr.sources());
  if (path === '/api/question-demos/overview' && method === 'GET') {
    const v = visitorOf(q);
    return done(res, { favorites: qr.listFavorites(v), progress: qr.listProgress(v) });
  }
  if (path === '/api/question-demos/files' && method === 'GET') {
    requireManager(req);
    const files = fs.readdirSync(FILE_DIR).filter(function (f) { return /\.(html|htm)$/i.test(f); }).sort();
    return done(res, files);
  }
  if (path === '/api/question-demos/upload' && method === 'POST') {
    requireManager(req);
    const b = await readJson(req, 4 * 1024 * 1024);
    const name = nodePath.basename(String(b.filename || ''));
    assert(name && name === String(b.filename || '') && !name.includes('..') && /\.(html|htm)$/i.test(name),
      CODE.VALIDATION, '文件名必须是安全的 HTML 文件名');
    const buf = Buffer.from(String(b.content_base64 || ''), 'base64');
    assert(buf.length > 0 && buf.length <= 2 * 1024 * 1024, CODE.VALIDATION, '文件大小必须在 2MB 以内');
    fs.writeFileSync(nodePath.join(FILE_DIR, name), buf);
    return done(res, { source_file: name }, '动画文件已上传');
  }
  if (path === '/api/question-demos' && method === 'POST') {
    requireManager(req);
    return done(res, qr.create(validate(await readJson(req), true)), '题目演示已创建');
  }

  let m = path.match(/^\/api\/question-demos\/(\d+)\/favorite$/);
  if (m) {
    const id = parseId(m[1]);
    assert(qr.get(id), CODE.NOT_FOUND, '题目演示不存在');
    // 新增与取消收藏都读取请求体中的访客标识，兼容仅通过 query 传入的旧调用
    const body = (method === 'POST' || method === 'DELETE') ? await readJson(req) : null;
    const v = visitorOf(q, body);
    if (method === 'GET') return done(res, { marked: qr.isFavorite(v, id) });
    if (method === 'POST') return done(res, qr.toggleFavorite(v, id), '收藏状态已更新');
    if (method === 'DELETE') {
      if (qr.isFavorite(v, id)) qr.toggleFavorite(v, id);
      return done(res, { marked: false }, '已取消收藏');
    }
  }

  m = path.match(/^\/api\/question-demos\/(\d+)\/notes\/(\d+)$/);
  if (m && method === 'DELETE') {
    const id = parseId(m[1]);
    assert(qr.get(id), CODE.NOT_FOUND, '题目演示不存在');
    const v = visitorOf(q);
    assert(qr.deleteNote(v, parseId(m[2])), CODE.NOT_FOUND, '笔记不存在');
    return done(res, null, '笔记已删除');
  }

  m = path.match(/^\/api\/question-demos\/(\d+)\/notes$/);
  if (m) {
    const id = parseId(m[1]);
    assert(qr.get(id), CODE.NOT_FOUND, '题目演示不存在');
    if (method === 'GET') return done(res, qr.listNotes(visitorOf(q), id));
    if (method === 'POST') {
      const b = await readJson(req);
      const v = visitorOf(q, b);
      assert(typeof b.body === 'string' && b.body.trim(), CODE.VALIDATION, '笔记正文不能为空', { body: '请输入笔记内容' });
      return done(res, qr.createNote(v, id, b.body.trim()), '笔记已保存');
    }
  }

  m = path.match(/^\/api\/question-demos\/(\d+)\/progress$/);
  if (m && method === 'POST') {
    const id = parseId(m[1]);
    assert(qr.get(id), CODE.NOT_FOUND, '题目演示不存在');
    const b = await readJson(req);
    return done(res, qr.markViewed(visitorOf(q, b), id), '观看记录已保存');
  }

  m = path.match(/^\/api\/question-demos\/(\d+)\/status$/);
  if (m && method === 'PATCH') {
    requireManager(req);
    const id = parseId(m[1]);
    assert(qr.get(id), CODE.NOT_FOUND, '题目演示不存在');
    const b = await readJson(req);
    assert(STATUSES.includes(b.status), CODE.VALIDATION, '状态值不合法', { status: '请选择合法状态' });
    return done(res, qr.update(id, { status: b.status }), '状态已更新');
  }

  m = path.match(/^\/api\/question-demos\/by-question\/(\d+)$/);
  if (m) {
    const qid = parseId(m[1]);
    if (method === 'GET') return done(res, qr.linkedDemos(qid));
    if (method === 'PUT') {
      requireManager(req);
      const b = await readJson(req);
      assert(Array.isArray(b.demo_ids), CODE.VALIDATION, 'demo_ids 必须是数组');
      return done(res, qr.setLinkedDemos(qid, b.demo_ids), '演示关联已更新');
    }
  }

  m = path.match(/^\/api\/question-demos\/(\d+)\/questions$/);
  if (m) {
    const id = parseId(m[1]);
    assert(qr.get(id), CODE.NOT_FOUND, '题目演示不存在');
    if (method === 'GET') return done(res, qr.linkedQuestions(id));
    if (method === 'PUT') {
      requireManager(req);
      const b = await readJson(req);
      assert(Array.isArray(b.question_ids), CODE.VALIDATION, 'question_ids 必须是数组');
      assert(b.question_ids.every(function (x) { return Number.isInteger(Number(x)) && Number(x) > 0; }),
        CODE.VALIDATION, '题目 ID 不合法');
      return done(res, qr.setLinkedQuestions(id, b.question_ids), '关联题目已更新');
    }
  }

  m = path.match(/^\/api\/question-demos\/(\d+)$/);
  if (m) {
    const id = parseId(m[1]);
    if (method === 'GET') {
      const item = qr.get(id);
      assert(item && item.status === 'published', CODE.NOT_FOUND, '题目演示不存在');
      return done(res, item);
    }
    if (method === 'PUT') {
      requireManager(req);
      assert(qr.get(id), CODE.NOT_FOUND, '题目演示不存在');
      return done(res, qr.update(id, validate(await readJson(req), false)), '题目演示已更新');
    }
    if (method === 'DELETE') {
      requireManager(req);
      assert(qr.remove(id), CODE.NOT_FOUND, '题目演示不存在');
      return done(res, null, '题目演示已删除');
    }
  }

  return false;
}

module.exports = { handle };
