'use strict';

// 业务错误码约定：0 成功；1xxx 参数/校验；2xxx 资源；3xxx 认证；5xxx 服务端
const CODE = {
  OK: 0,
  BAD_REQUEST: 1001,
  VALIDATION: 1002,
  NOT_FOUND: 2001,
  CONFLICT: 2002,
  UNAUTHORIZED: 3001,
  FORBIDDEN: 3002,
  SERVER_ERROR: 5001
};

const HTTP_STATUS = {
  [CODE.OK]: 200,
  [CODE.BAD_REQUEST]: 400,
  [CODE.VALIDATION]: 422,
  [CODE.NOT_FOUND]: 404,
  [CODE.CONFLICT]: 409,
  [CODE.UNAUTHORIZED]: 401,
  [CODE.FORBIDDEN]: 403,
  [CODE.SERVER_ERROR]: 500
};

class ApiError extends Error {
  constructor(code, message, data) {
    super(message);
    this.code = code;
    this.data = data || null;
  }
}

function send(res, code, message, data, httpStatus) {
  const status = httpStatus || HTTP_STATUS[code] || 200;
  const payload = { code, message, data: data === undefined ? null : data, timestamp: new Date().toISOString() };
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization'
  });
  res.end(body);
}

const ok = (res, data, message) => send(res, CODE.OK, message || 'ok', data);
const fail = (res, err) => {
  if (err instanceof ApiError) return send(res, err.code, err.message, err.data);
  // 非预期错误：打印堆栈便于排障，但不向客户端暴露细节
  if (console && console.error) console.error('[unexpected]', err && err.stack ? err.stack : err);
  return send(res, CODE.SERVER_ERROR, '服务器内部错误', null, 500);
};

// 统一 JSON 请求体读取；maxBytes 默认 2MB，上传接口可传更大值
function readJson(req, maxBytes) {
  const limit = maxBytes || 2 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let buf = '';
    let tooLarge = false;
    req.on('data', (chunk) => {
      if (tooLarge) return;
      buf += chunk;
      if (buf.length > limit) {
        tooLarge = true;
        reject(new ApiError(CODE.BAD_REQUEST, '请求体过大'));
      }
    });
    req.on('end', () => {
      if (tooLarge) return;
      if (!buf.trim()) return resolve({});
      try { resolve(JSON.parse(buf)); }
      catch (_) { reject(new ApiError(CODE.BAD_REQUEST, '请求体不是合法 JSON')); }
    });
    req.on('error', reject);
  });
}
// 兼容既有调用：大体积读取（文件上传）
function readJsonLarge(req, maxBytes) {
  return readJson(req, maxBytes || 16 * 1024 * 1024);
}

// ---------- 字段校验 ----------
function assert(cond, code, message, data) {
  if (!cond) throw new ApiError(code, message, data);
}

function validateContent(input, isCreate) {
  const d = input || {};
  const errors = {};
  if (isCreate || d.title !== undefined) {
    if (typeof d.title !== 'string' || !d.title.trim()) errors.title = '标题不能为空';
    else if (d.title.length > 200) errors.title = '标题不能超过 200 字符';
  }
  if (isCreate || d.body !== undefined) {
    if (typeof d.body !== 'string') errors.body = '正文必须是字符串';
  }
  if (d.summary !== undefined && typeof d.summary !== 'string') errors.summary = '摘要必须是字符串';
  if (d.category_id !== undefined && d.category_id !== null && !Number.isInteger(Number(d.category_id))) {
    errors.category_id = '分类 ID 必须是整数';
  }
  if (d.status !== undefined && !['draft', 'published', 'archived'].includes(d.status)) {
    errors.status = '状态必须是 draft / published / archived 之一';
  }
  if (d.published_at !== undefined && d.published_at !== null && Number.isNaN(Date.parse(d.published_at))) {
    errors.published_at = '发布时间格式不合法（需为 ISO 8601）';
  }
  if (d.tags !== undefined && !Array.isArray(d.tags)) errors.tags = '标签必须是数组';
  if (d.render_mode !== undefined && !['config', 'html', 'package'].includes(d.render_mode)) {
    errors.render_mode = '渲染模式必须是 config / html / package 之一';
  }
  if (d.html_code !== undefined && typeof d.html_code !== 'string') errors.html_code = 'HTML 代码必须是字符串';
  if (Object.keys(errors).length) throw new ApiError(CODE.VALIDATION, '字段校验失败', errors);
  return d;
}

module.exports = { CODE, ApiError, send, ok, fail, readJson, readJsonLarge, assert, validateContent };
