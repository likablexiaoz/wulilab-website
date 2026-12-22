'use strict';
/* announcement-router.js — 教学公告接口：公开只读 + 管理端增删改查 */
const { ok, ApiError, CODE, readJson, assert } = require('./http');
const ar = require('./announcement-repo');
const permissions = require('./permissions');

const STATUSES = ['draft', 'published', 'archived'];
const CATEGORIES = ['通知', '课程', '活动', '系统'];

function done(res, data, message) { ok(res, data, message); return true; }

function parseId(seg) {
  const id = Number(seg);
  assert(Number.isInteger(id) && id > 0, CODE.NOT_FOUND, '公告不存在');
  return id;
}

function requireManager(req) {
  if (!req.user) throw new ApiError(CODE.UNAUTHORIZED, '未登录或令牌已失效');
  if (!permissions.can(req.user.role, 'announcement:write')) {
    throw new ApiError(CODE.FORBIDDEN, '当前角色无权管理公告');
  }
}

// 字段级校验：返回规范化后的可写字段，供仓储层合并
function validate(input, isCreate) {
  const d = input || {};
  const errors = {};
  const out = {};

  if (isCreate || d.title !== undefined) {
    if (typeof d.title !== 'string' || !d.title.trim()) errors.title = '标题不能为空';
    else if (d.title.trim().length > 200) errors.title = '标题不能超过 200 字符';
    else out.title = d.title.trim();
  }
  if (d.summary === undefined) {
    if (isCreate) out.summary = '';
  } else if (typeof d.summary !== 'string') errors.summary = '摘要必须是字符串';
  else if (d.summary.length > 300) errors.summary = '摘要不能超过 300 字符';
  else out.summary = d.summary.trim();
  if (isCreate || d.body !== undefined) {
    if (typeof d.body !== 'string' || !d.body.trim()) errors.body = '正文不能为空';
    else out.body = d.body;
  }
  if (d.category !== undefined) {
    if (!CATEGORIES.includes(d.category)) errors.category = '分类必须是 通知/课程/活动/系统 之一';
    else out.category = d.category;
  } else if (isCreate) out.category = '通知';

  if (d.status !== undefined) {
    if (!STATUSES.includes(d.status)) errors.status = '状态值不合法';
    else out.status = d.status;
  } else if (isCreate) out.status = 'draft';

  if (d.pinned !== undefined) {
    if (![0, 1, true, false].includes(d.pinned)) errors.pinned = '置顶值必须是布尔或 0/1';
    else out.pinned = d.pinned === 1 || d.pinned === true ? 1 : 0;
  } else if (isCreate) out.pinned = 0;

  if (d.author !== undefined) {
    if (typeof d.author !== 'string') errors.author = '作者必须是字符串';
    else out.author = d.author.trim().slice(0, 80);
  }
  if (d.published_at !== undefined && d.published_at !== null && d.published_at !== '') {
    if (Number.isNaN(Date.parse(d.published_at))) errors.published_at = '发布时间格式不合法（需为 ISO 8601）';
    else out.published_at = new Date(d.published_at).toISOString();
  } else if (d.published_at === null || d.published_at === '') {
    out.published_at = null;
  }

  if (Object.keys(errors).length) throw new ApiError(CODE.VALIDATION, '字段校验失败', errors);
  return out;
}

async function handle(req, res, path, method, q) {
  if (path === '/api/announcements' && method === 'GET') {
    const status = q.status || 'published';
    // 草稿与归档仅管理员/教师可见，公开接口默认只返回已发布
    if (status !== 'published') requireManager(req);
    return done(res, ar.list(Object.assign({}, q, { status })));
  }

  if (path === '/api/announcements/stats' && method === 'GET') {
    requireManager(req);
    return done(res, ar.statusCounts());
  }

  if (path === '/api/announcements/categories' && method === 'GET') {
    return done(res, ar.categoryCounts('published'));
  }

  let bm = path.match(/^\/api\/announcements\/by-seo\/(\d+)$/);
  if (bm && method === 'GET') {
    const item = ar.getBySeoNo(parseId(bm[1]));
    assert(item, CODE.NOT_FOUND, '公告不存在');
    if (item.status !== 'published') requireManager(req);
    return done(res, item);
  }

  if (path === '/api/announcements' && method === 'POST') {
    requireManager(req);
    const data = validate(await readJson(req), true);
    return done(res, ar.create(data), '公告已创建');
  }

  let m = path.match(/^\/api\/announcements\/(\d+)\/status$/);
  if (m && method === 'PATCH') {
    requireManager(req);
    const id = parseId(m[1]);
    assert(ar.get(id), CODE.NOT_FOUND, '公告不存在');
    const b = await readJson(req);
    assert(STATUSES.includes(b.status), CODE.VALIDATION, '状态值不合法', { status: '请选择合法状态' });
    return done(res, ar.setStatus(id, b.status), '公告状态已更新');
  }

  m = path.match(/^\/api\/announcements\/(\d+)$/);
  if (m) {
    const id = parseId(m[1]);
    if (method === 'GET') {
      const item = ar.get(id);
      assert(item, CODE.NOT_FOUND, '公告不存在');
      if (item.status !== 'published') requireManager(req);
      return done(res, item);
    }
    if (method === 'PUT') {
      requireManager(req);
      assert(ar.get(id), CODE.NOT_FOUND, '公告不存在');
      const data = validate(await readJson(req), false);
      return done(res, ar.update(id, data), '公告已更新');
    }
    if (method === 'DELETE') {
      requireManager(req);
      assert(ar.remove(id), CODE.NOT_FOUND, '公告不存在');
      return done(res, null, '公告已删除');
    }
  }

  return false;
}

module.exports = { handle };
