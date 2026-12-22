'use strict';
// 个人设置接口回归
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
async function json(method, path, body, headers) {
  const opt = { method, headers: Object.assign({}, headers || {}) };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const r = await fetch(BASE + path, opt);
  return { status: r.status, body: await r.json() };
}

(async () => {
  console.log('\n== 个人设置测试 ==');
  const admin = await authHeaders();
  const stamp = Date.now().toString().slice(-6);
  const user = { username: 'profile_' + stamp, password: 'Profile@2026', display_name: '原始昵称', role: 'teacher' };
  const created = await json('POST', '/api/users', user, admin);
  check('测试用户创建', created.body.code === 0, JSON.stringify(created.body));
  if (created.body.code !== 0) return;

  const login = await json('POST', '/api/auth/login', { username: user.username, password: user.password });
  const h = { Authorization: 'Bearer ' + login.body.data.token };
  const get = await json('GET', '/api/auth/profile', undefined, h);
  check('读取个人资料', get.body.code === 0 && get.body.data.username === user.username &&
    get.body.data.display_name === '原始昵称');

  const update = await json('PUT', '/api/auth/profile', { display_name: '更新后的昵称' }, h);
  check('修改显示名', update.body.code === 0 && update.body.data.display_name === '更新后的昵称');

  const wrong = await json('PUT', '/api/auth/profile', {
    display_name: '不应保存', current_password: 'wrong', new_password: 'NewPass2026'
  }, h);
  check('当前密码错误被拒绝', wrong.body.code === 3002 || wrong.body.code === 3001, JSON.stringify(wrong.body));

  const changed = await json('PUT', '/api/auth/profile', {
    display_name: '更新后的昵称', current_password: user.password, new_password: 'NewPass2026'
  }, h);
  check('验证当前密码后改密', changed.body.code === 0);
  const oldLogin = await json('POST', '/api/auth/login', { username: user.username, password: user.password });
  const newLogin = await json('POST', '/api/auth/login', { username: user.username, password: 'NewPass2026' });
  check('旧密码失效新密码可用', oldLogin.body.code !== 0 && newLogin.body.code === 0);

  const after = await json('GET', '/api/auth/profile', undefined, h);
  check('昵称持久化', after.body.code === 0 && after.body.data.display_name === '更新后的昵称');

  await json('DELETE', '/api/users/' + created.body.data.id, undefined, admin);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
