'use strict';
// 迭代轮 2：草稿可见性与统计接口鉴权回归
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
async function call(method, path, body, auth) {
  const opt = { method, headers: auth ? await authHeaders() : {} };
  if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, opt);
  let json = {};
  try { json = await res.json(); } catch (_) { /* ignore */ }
  return { http: res.status, ...json };
}

(async () => {
  console.log('\n== 迭代安全测试 ==');
  const anonStats = await call('GET', '/api/stats', undefined, false);
  check('匿名读取统计被拒绝', anonStats.http === 401 && anonStats.code === 3001, JSON.stringify(anonStats));

  const created = await call('POST', '/api/contents', {
    title: '迭代测试草稿', body: '仅用于可见性回归', status: 'draft'
  }, true);
  check('测试草稿创建成功', created.code === 0 && created.data.id > 0, JSON.stringify(created));
  const id = created.data && created.data.id;
  try {
    const anon = await call('GET', '/api/contents/' + id, undefined, false);
    check('匿名无法读取草稿', anon.http === 404 && anon.code === 2001, JSON.stringify(anon));
    const admin = await call('GET', '/api/contents/' + id, undefined, true);
    check('管理端可读取草稿', admin.code === 0 && admin.data.id === id, JSON.stringify(admin));
  } finally {
    if (id) await call('DELETE', '/api/contents/' + id, undefined, true);
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
