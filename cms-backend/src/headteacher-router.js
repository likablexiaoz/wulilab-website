'use strict';
/*
 * headteacher-router.js — 班主任工作台个人工作区接口
 * 每个登录用户仅能读写自己的那一份工作区数据（按 req.user.uid 隔离），
 * 页面文件不内置任何他人/示例数据；不同账号之间互不可见、互不影响。
 */
const crypto = require('crypto');
const { ok, readJsonLarge, assert, CODE, ApiError } = require('./http');
const db = require('./db');

const MAX_PAYLOAD = 4 * 1024 * 1024; // 4MB，足够完整台账 + 多场成绩

function getRow(uid) {
  return db.prepare('SELECT * FROM ht_workspaces WHERE user_id=?').get(uid);
}

function shape(row) {
  if (!row) return null;
  let payload = {};
  try { payload = JSON.parse(row.payload_json || '{}'); } catch (_) { payload = {}; }
  return {
    id: row.id,
    slug: row.slug,
    revision: row.rev,
    profile: {
      workbench_name: row.workbench_name || '',
      school: row.school || '',
      class_name: row.class_name || '',
      teacher_name: row.teacher_name || ''
    },
    seed_sample: !!row.seed_sample,
    payload: payload,
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function cleanStr(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max || 80);
}

function newSlug() {
  return 'w' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

async function handle(req, res, path, method) {
  // 当前登录用户的个人工作区
  if (path === '/api/headteacher/workspace' && method === 'GET') {
    const row = getRow(req.user.uid);
    ok(res, { exists: !!row, workspace: shape(row) });
    return true;
  }

  // 新建 / 保存（整包写入；服务端只保留每位用户最新一份，revision 自增）
  if (path === '/api/headteacher/workspace' && method === 'PUT') {
    const b = await readJsonLarge(req, MAX_PAYLOAD);
    assert(isPlainObject(b), CODE.VALIDATION, '请求体不合法');
    const payload = b.payload;
    assert(isPlainObject(payload), CODE.VALIDATION, 'payload 必须为对象');
    if (payload.data !== undefined) assert(isPlainObject(payload.data), CODE.VALIDATION, 'payload.data 必须为对象');
    if (payload.tpl !== undefined) assert(isPlainObject(payload.tpl), CODE.VALIDATION, 'payload.tpl 必须为对象');
    const json = JSON.stringify(payload);
    assert(Buffer.byteLength(json, 'utf8') <= MAX_PAYLOAD, CODE.VALIDATION, '工作区数据过大（超过 4MB）');

    const profile = isPlainObject(b.profile) ? b.profile : {};
    const now = new Date().toISOString();
    let row = getRow(req.user.uid);
    if (!row) {
      const info = db.prepare(
        `INSERT INTO ht_workspaces
           (user_id, slug, workbench_name, school, class_name, teacher_name, seed_sample, payload_json, rev, created_at, updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,?)`
      ).run(
        req.user.uid, newSlug(),
        cleanStr(profile.workbench_name, 60), cleanStr(profile.school, 60),
        cleanStr(profile.class_name, 60), cleanStr(profile.teacher_name, 40),
        b.seed_sample ? 1 : 0, json, 1, now, now
      );
      row = db.prepare('SELECT * FROM ht_workspaces WHERE id=?').get(Number(info.lastInsertRowid));
      ok(res, { workspace: shape(row) }, '工作区已创建');
      return true;
    }

    db.prepare(
      `UPDATE ht_workspaces SET
         workbench_name = ?, school = ?, class_name = ?, teacher_name = ?,
         seed_sample = ?, payload_json = ?, rev = rev + 1, updated_at = ?
       WHERE user_id = ?`
    ).run(
      profile.workbench_name !== undefined ? cleanStr(profile.workbench_name, 60) : row.workbench_name,
      profile.school !== undefined ? cleanStr(profile.school, 60) : row.school,
      profile.class_name !== undefined ? cleanStr(profile.class_name, 60) : row.class_name,
      profile.teacher_name !== undefined ? cleanStr(profile.teacher_name, 40) : row.teacher_name,
      b.seed_sample !== undefined ? (b.seed_sample ? 1 : 0) : row.seed_sample,
      json, now, req.user.uid
    );
    row = getRow(req.user.uid);
    ok(res, { workspace: shape(row) }, '工作区已保存');
    return true;
  }

  // 清空当前用户自己的工作区（仅影响本人）
  if (path === '/api/headteacher/workspace' && method === 'DELETE') {
    db.prepare('DELETE FROM ht_workspaces WHERE user_id=?').run(req.user.uid);
    ok(res, { deleted: true }, '工作区已清空');
    return true;
  }

  if (path.startsWith('/api/headteacher')) {
    throw new ApiError(CODE.NOT_FOUND, '接口不存在');
  }
  return false;
}

module.exports = { handle, _shape: shape };
