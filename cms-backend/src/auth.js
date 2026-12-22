'use strict';
/*
 * auth.js — 认证核心（零依赖）
 * 密码：scrypt 加盐哈希，存 salt:hash；令牌：HMAC-SHA256 签名，含到期时间。
 */
const crypto = require('crypto');
const db = require('./db');
const config = require('./config');

const SECRET = config.auth.secret;
const TTL = config.auth.tokenTtl;

// ---------- 密码 ----------
function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return salt + ':' + hash;
}
function verifyPassword(password, stored) {
  if (!stored || stored.indexOf(':') < 0) return false;
  const parts = stored.split(':');
  const salt = parts[0], expected = parts[1];
  let actual;
  try { actual = crypto.scryptSync(String(password), salt, 64).toString('hex'); }
  catch (_) { return false; }
  const a = Buffer.from(actual, 'hex'), b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- 令牌 ----------
function b64url(buf) { return Buffer.from(buf).toString('base64url'); }
function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const payload = { uid: user.id, username: user.username, role: user.role, iat: now, exp: now + TTL };
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return body + '.' + sig;
}
function verifyToken(token) {
  if (typeof token !== 'string' || token.indexOf('.') < 0) return null;
  const parts = token.split('.');
  const body = parts[0], sig = parts[1];
  const expected = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  let payload;
  try { payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')); }
  catch (_) { return null; }
  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) return null;
  // 令牌未过期不代表账号仍可用：停用或改角色的用户必须立即生效
  const u = db.prepare('SELECT status, role FROM users WHERE id=?').get(payload.uid);
  if (!u || u.status !== 'active') return null;
  return Object.assign({}, payload, { role: u.role });
}

// ---------- 用户查询 ----------
function rowUser(r) {
  if (!r) return null;
  return { id: r.id, username: r.username, role: r.role, display_name: r.display_name,
    status: r.status, created_at: r.created_at, last_login_at: r.last_login_at };
}
function getUserByUsername(username) {
  return rowUser(db.prepare('SELECT * FROM users WHERE username=?').get(username));
}
function getUserById(id) {
  return rowUser(db.prepare('SELECT * FROM users WHERE id=?').get(id));
}
function getPasswordHash(username) {
  const r = db.prepare('SELECT password_hash FROM users WHERE username=?').get(username);
  return r ? r.password_hash : null;
}
function listUsers() {
  return db.prepare('SELECT * FROM users ORDER BY id').all().map(rowUser);
}
function updateLoginAt(id) {
  db.prepare('UPDATE users SET last_login_at=? WHERE id=?').run(new Date().toISOString(), id);
}

// ---------- 默认管理员种子 ----------
function seedAdmin() {
  const n = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (n > 0) return;
  const a = config.auth.defaultAdmin;
  db.prepare(
    `INSERT INTO users (username,password_hash,role,display_name,status,created_at)
     VALUES (?,?,?,?,?,?)`
  ).run(a.username, hashPassword(a.password), 'admin', '系统管理员', 'active', new Date().toISOString());
  console.log('[auth] 已创建默认管理员：' + a.username + '（请在生产环境修改密码）');
}
seedAdmin();

module.exports = {
  hashPassword, verifyPassword, signToken, verifyToken,
  getUserByUsername, getUserById, getPasswordHash, listUsers, updateLoginAt, seedAdmin
};
