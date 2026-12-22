'use strict';
// 认证与权限端到端测试
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

async function call(method, p, body, token) {
  const opt = { method, headers: {} };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  if (token) opt.headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(BASE + p, opt);
  return { http: res.status, ...(await res.json()) };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 认证与权限端到端测试 ==');

  // 登录
  const login = await call('POST', '/api/auth/login', { username: 'admin', password: 'admin123' });
  check('管理员登录', login.code === 0 && login.data.token && login.data.user.role === 'admin');
  const token = login.data.token;
  // 当前演示内容可能已被删除，测试自建临时内容作为关联对象
  const fixture = await call('POST', '/api/contents', { title: '权限测试内容 ' + Date.now(), body: 'x' }, token);
  const cid = fixture.data.id;

  // 错误凭据
  check('错误密码', (await call('POST', '/api/auth/login', { username: 'admin', password: 'no' })).http === 401);
  check('不存在的用户', (await call('POST', '/api/auth/login', { username: 'nobody', password: 'x' })).http === 401);
  check('缺少字段', (await call('POST', '/api/auth/login', { username: 'admin' })).code === 1002);

  // 令牌
  const me = await call('GET', '/api/auth/me', undefined, token);
  check('me 返回当前用户', me.code === 0 && me.data.username === 'admin');
  check('无效令牌', (await call('GET', '/api/auth/me', undefined, 'bad.token')).http === 401);
  check('无令牌', (await call('GET', '/api/auth/me')).http === 401);

  // 受保护写操作
  check('未登录写内容被拒', (await call('POST', '/api/contents', { title: 'x', body: 'x' })).http === 401);
  check('未登录看板被拒', (await call('GET', '/api/dashboard')).http === 401);
  check('未登录上传被拒', (await call('POST', '/api/assets/upload', { content_id: 2, zip_base64: 'x' })).http === 401);

  // 前台匿名接口不受影响
  check('匿名读内容', (await call('GET', '/api/contents')).http === 200);
  check('匿名读题目', (await call('GET', '/api/learning/questions?content_id=' + cid)).http === 200);
  const vid = 'auth-test-' + Date.now();
  check('匿名写学习进度', (await call('PUT', '/api/learning/progress', { visitor_id: vid, content_id: cid, status: 'in_progress' })).code === 0);

  // 角色权限：创建 teacher 并用其访问用户管理
  const uname = 'teacher_' + Date.now();
  const created = await call('POST', '/api/users', { username: uname, password: 'pass123', role: 'teacher' }, token);
  check('admin 创建用户', created.code === 0 && created.data.role === 'teacher');
  const tLogin = await call('POST', '/api/auth/login', { username: uname, password: 'pass123' });
  check('teacher 登录', tLogin.code === 0);
  const tToken = tLogin.data.token;
  check('teacher 访问用户列表被拒', (await call('GET', '/api/users', undefined, tToken)).http === 403);
  const tContent = await call('POST', '/api/contents', { title: 'teacher创建', body: 'x' }, tToken);
  check('teacher 可写内容', tContent.code === 0);
  check('teacher 删除内容被拒', (await call('DELETE', '/api/contents/' + tContent.data.id, undefined, tToken)).http === 403);
  check('teacher 删除分类被拒', (await call('DELETE', '/api/categories/1', undefined, tToken)).http === 403);
  check('teacher 删除资源被拒', (await call('DELETE', '/api/assets/1', undefined, tToken)).http === 403);
  check('teacher 可写题目', (await call('POST', '/api/learning/questions',
    { content_id: cid, type: 'single', stem: '权限测试题', options: ['A', 'B'], answer: [0] }, tToken)).code === 0);
  check('teacher 可读看板', (await call('GET', '/api/dashboard', undefined, tToken)).code === 0);
  check('admin 可删除内容', (await call('DELETE', '/api/contents/' + tContent.data.id, undefined, token)).code === 0);

  // 角色变更应立即反映到已有令牌
  const db = require('../src/db');
  db.prepare("UPDATE users SET role='student' WHERE username=?").run(uname);
  check('角色降级后旧令牌失去写权限', (await call('POST', '/api/contents',
    { title: 'student创建', body: 'x' }, tToken)).http === 403);
  db.prepare("UPDATE users SET role='teacher' WHERE username=?").run(uname);

  // 清理创建的用户、内容与题目
  const contents = db.prepare("SELECT id FROM contents WHERE title IN ('teacher创建','student创建')").all();
  db.prepare('DELETE FROM contents WHERE id=?').run(cid);
  contents.forEach((c) => db.prepare('DELETE FROM contents WHERE id=?').run(c.id));
  db.prepare("DELETE FROM questions WHERE stem='权限测试题'").run();
  db.prepare('DELETE FROM users WHERE username=?').run(uname);
  db.prepare('DELETE FROM progress WHERE visitor_id=?').run(vid);
  check('清理完成', db.prepare('SELECT COUNT(*) c FROM users WHERE username=?').get(uname).c === 0);

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
