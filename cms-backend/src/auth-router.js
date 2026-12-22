'use strict';
const { ok, readJson, assert, CODE, ApiError } = require('./http');
const auth = require('./auth');
const db = require('./db');
const config = require('./config');

function done(res, data, message) { ok(res, data, message); return true; }
function requireAdmin(req) {
  const allowed = req.user && req.user.role === 'admin';
  if (!allowed) throw new ApiError(CODE.FORBIDDEN, '需要管理员权限');
}
function publicUser(u) {
  return { id: u.id, username: u.username, role: u.role, display_name: u.display_name };
}
function registrationSettings() {
  const row = db.prepare("SELECT value FROM app_settings WHERE key='registration'").get();
  return Object.assign({}, config.registration, row ? JSON.parse(row.value) : {});
}
function saveRegistrationSettings(value) {
  db.prepare("INSERT INTO app_settings(key,value) VALUES('registration',?) " +
    "ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(value));
}

/*
 * 认证相关路由。req.user 由 router 的鉴权中间件注入（可能为 null）。
 * 返回 true 表示已处理。
 */
async function handle(req, res, path, method) {
  // 登录（公开）
  if (path === '/api/auth/login' && method === 'POST') {
    const b = await readJson(req);
    assert(b.username && b.password, CODE.VALIDATION, '用户名与密码必填');
    const hash = auth.getPasswordHash(String(b.username).trim());
    if (!hash || !auth.verifyPassword(b.password, hash)) {
      throw new ApiError(CODE.UNAUTHORIZED, '用户名或密码错误');
    }
    const user = auth.getUserByUsername(String(b.username).trim());
    if (!user || user.status !== 'active') throw new ApiError(CODE.UNAUTHORIZED, '账号不可用');
    auth.updateLoginAt(user.id);
    return done(res, { token: auth.signToken(user), user: publicUser(user) }, '登录成功');
  }

  // 公开注册配置：只暴露启用状态与密码长度，不暴露管理员接口或令牌信息
  if (path === '/api/auth/register/config' && method === 'GET') {
    const s = registrationSettings();
    return done(res, { enabled: s.enabled, minPasswordLength: s.minPasswordLength, teacherCodeRequired: true });
  }

  // 公开注册：学生可直接注册；教师需要邀请码；管理员只能由后台创建
  if (path === '/api/auth/register' && method === 'POST') {
    const s = registrationSettings();
    assert(s.enabled, CODE.FORBIDDEN, '注册已关闭');
    const b = await readJson(req);
    const username = String(b.username || '').trim();
    const displayName = String(b.display_name || '').trim();
    const password = String(b.password || '');
    const role = b.role || 'student';
    assert(/^[A-Za-z0-9_@.-]{3,64}$/.test(username), CODE.VALIDATION, '用户名需为 3-64 位字母、数字、@ 或 _ . -');
    assert(displayName.length >= 2 && displayName.length <= 40, CODE.VALIDATION, '显示名需为 2-40 个字符');
    assert(password.length >= s.minPasswordLength, CODE.VALIDATION, '密码至少 ' + s.minPasswordLength + ' 位');
    assert(!auth.getUserByUsername(username), CODE.CONFLICT, '用户名已存在');
    assert(['student', 'teacher'].includes(role), CODE.VALIDATION, '注册角色不合法');
    if (role === 'teacher') {
      assert(String(b.code || '') === String(s.teacherCode), CODE.FORBIDDEN, '教师邀请码不正确');
    }
    const info = db.prepare(
      `INSERT INTO users (username,password_hash,role,display_name,status,created_at)
       VALUES (?,?,?,?,?,?)`
    ).run(username, auth.hashPassword(password), role, displayName, 'active', new Date().toISOString());
    const user = auth.getUserById(Number(info.lastInsertRowid));
    return done(res, { token: auth.signToken(user), user: publicUser(user) }, '注册成功');
  }

  // 当前用户（需鉴权，由 router 保证）
  if (path === '/api/auth/me' && method === 'GET') {
    const u = req.user ? auth.getUserById(req.user.uid) : null;
    assert(u, CODE.UNAUTHORIZED, '未登录或令牌已失效');
    return done(res, publicUser(u));
  }

  // 个人设置：读取与更新当前账号资料
  if (path === '/api/auth/profile' && method === 'GET') {
    const u = req.user ? auth.getUserById(req.user.uid) : null;
    assert(u, CODE.UNAUTHORIZED, '未登录或令牌已失效');
    return done(res, {
      id: u.id, username: u.username, role: u.role,
      display_name: u.display_name, status: u.status,
      created_at: u.created_at, last_login_at: u.last_login_at
    });
  }
  if (path === '/api/auth/profile' && method === 'PUT') {
    const u = req.user ? auth.getUserById(req.user.uid) : null;
    assert(u, CODE.UNAUTHORIZED, '未登录或令牌已失效');
    const b = await readJson(req);
    const sets = [];
    const vals = [];
    if (b.display_name !== undefined) {
      const name = String(b.display_name).trim();
      assert(name.length >= 2 && name.length <= 40, CODE.VALIDATION, '显示名需为 2-40 个字符');
      sets.push('display_name=?'); vals.push(name);
    }
    if (b.current_password || b.new_password) {
      assert(b.current_password && b.new_password, CODE.VALIDATION, '请填写当前密码与新密码');
      assert(auth.verifyPassword(String(b.current_password), auth.getPasswordHash(u.username)),
        CODE.UNAUTHORIZED, '当前密码不正确');
      assert(String(b.new_password).length >= 6, CODE.VALIDATION, '新密码至少 6 位');
      sets.push('password_hash=?'); vals.push(auth.hashPassword(String(b.new_password)));
    }
    assert(sets.length, CODE.VALIDATION, '没有可更新的字段');
    vals.push(u.id);
    db.prepare('UPDATE users SET ' + sets.join(',') + ' WHERE id=?').run(...vals);
    const updated = auth.getUserById(u.id);
    return done(res, {
      id: updated.id, username: updated.username, role: updated.role,
      display_name: updated.display_name, status: updated.status,
      created_at: updated.created_at, last_login_at: updated.last_login_at
    }, '个人资料已保存');
  }

  // 登出（无状态令牌，前端丢弃即可）
  if (path === '/api/auth/logout' && method === 'POST') {
    return done(res, null, '已登出');
  }

  // ---------- 用户管理（仅 admin） ----------
  if (path === '/api/users/registration' && method === 'GET') {
    requireAdmin(req);
    return done(res, registrationSettings());
  }
  if (path === '/api/users/registration' && method === 'PUT') {
    requireAdmin(req);
    const b = await readJson(req);
    const next = registrationSettings();
    if (b.enabled !== undefined) {
      assert(typeof b.enabled === 'boolean', CODE.VALIDATION, '注册开关格式不正确');
      next.enabled = b.enabled;
    }
    if (b.teacherCode !== undefined) {
      const code = String(b.teacherCode).trim();
      assert(code.length >= 4 && code.length <= 40, CODE.VALIDATION, '教师邀请码需为 4-40 个字符');
      next.teacherCode = code;
    }
    saveRegistrationSettings(next);
    return done(res, { enabled: next.enabled, teacherCode: next.teacherCode, minPasswordLength: next.minPasswordLength }, '注册设置已保存');
  }
  if (path === '/api/users' && method === 'GET') {
    requireAdmin(req);
    return done(res, auth.listUsers());
  }
  if (path === '/api/users' && method === 'POST') {
    requireAdmin(req);
    const b = await readJson(req);
    assert(b.username && b.password, CODE.VALIDATION, '用户名与密码必填');
    assert(!auth.getUserByUsername(b.username), CODE.CONFLICT, '用户名已存在');
    assert(['admin', 'teacher', 'student'].includes(b.role || 'teacher'), CODE.VALIDATION, '角色不合法');
    const info = db.prepare(
      `INSERT INTO users (username,password_hash,role,display_name,status,created_at)
       VALUES (?,?,?,?,?,?)`
    ).run(String(b.username).trim(), auth.hashPassword(b.password), b.role || 'teacher',
      b.display_name || '', 'active', new Date().toISOString());
    return done(res, auth.getUserById(Number(info.lastInsertRowid)), '用户已创建');
  }
  let m = path.match(/^\/api\/users\/(\d+)$/);
  if (m && method === 'PUT') {
    requireAdmin(req);
    const id = Number(m[1]);
    assert(auth.getUserById(id), CODE.NOT_FOUND, '用户不存在');
    const b = await readJson(req);
    const sets = [];
    const vals = [];
    if (b.display_name !== undefined) {
      assert(typeof b.display_name === 'string', CODE.VALIDATION, '显示名称格式不正确');
      sets.push('display_name=?'); vals.push(b.display_name.trim());
    }
    if (b.role !== undefined) {
      assert(['admin', 'teacher', 'student'].includes(b.role), CODE.VALIDATION, '角色不合法');
      assert(id !== req.user.uid || b.role === 'admin', CODE.VALIDATION, '不能降级当前登录账号');
      sets.push('role=?'); vals.push(b.role);
    }
    if (b.status !== undefined) {
      assert(['active', 'disabled'].includes(b.status), CODE.VALIDATION, '状态不合法');
      assert(id !== req.user.uid || b.status === 'active', CODE.VALIDATION, '不能停用当前登录账号');
      sets.push('status=?'); vals.push(b.status);
    }
    if (b.password !== undefined && String(b.password) !== '') {
      assert(String(b.password).length >= 6, CODE.VALIDATION, '密码至少 6 位');
      sets.push('password_hash=?'); vals.push(auth.hashPassword(b.password));
    }
    if (!sets.length) throw new ApiError(CODE.VALIDATION, '没有可更新的字段');
    vals.push(id);
    db.prepare('UPDATE users SET ' + sets.join(',') + ' WHERE id=?').run(...vals);
    return done(res, auth.getUserById(id), '用户已更新');
  }
  if (m && method === 'DELETE') {
    requireAdmin(req);
    const id = Number(m[1]);
    assert(id !== req.user.uid, CODE.VALIDATION, '不能删除当前登录账号');
    const info = db.prepare('DELETE FROM users WHERE id=?').run(id);
    assert(info.changes > 0, CODE.NOT_FOUND, '用户不存在');
    return done(res, null, '用户已删除');
  }

  return false;
}

module.exports = { handle };
