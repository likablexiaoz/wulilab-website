'use strict';
// 测试辅助：登录获取管理员令牌（供需鉴权的写操作使用）
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
let cached = null;

async function getToken() {
  if (cached) return cached;
  const res = await fetch(BASE + '/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' })
  });
  const data = await res.json();
  if (data.code !== 0) throw new Error('测试登录失败：' + data.message);
  cached = data.data.token;
  return cached;
}

// 返回带 Authorization 的 headers 对象
async function authHeaders(extra) {
  const token = await getToken();
  return Object.assign({}, extra || {}, { 'Authorization': 'Bearer ' + token });
}

module.exports = { getToken, authHeaders };
