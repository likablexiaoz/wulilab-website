'use strict';
// 角色权限边界回归：学生/教师/管理员只能访问各自允许的接口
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
async function login(username, password) {
  const r = await json('POST', '/api/auth/login', { username, password });
  return r.body.code === 0 ? r.body.data.token : null;
}

(async () => {
  console.log('\n== 权限边界测试 ==');
  const adminHeaders = await authHeaders();
  const stamp = Date.now().toString().slice(-6);
  const student = { username: 'boundary_s' + stamp, password: 'Boundary@2026', role: 'student' };
  const teacher = { username: 'boundary_t' + stamp, password: 'Boundary@2026', role: 'teacher' };
  const s = await json('POST', '/api/users', student, adminHeaders);
  const t = await json('POST', '/api/users', teacher, adminHeaders);
  check('边界测试用户创建成功', s.body.code === 0 && t.body.code === 0);

  const studentToken = await login(student.username, student.password);
  const teacherToken = await login(teacher.username, teacher.password);
  const studentH = { Authorization: 'Bearer ' + studentToken };
  const teacherH = { Authorization: 'Bearer ' + teacherToken };

  const r1 = await json('GET', '/api/class/summary', undefined, studentH);
  check('学生不能访问班主任接口', r1.status === 403);
  const r2 = await json('GET', '/api/users/registration', undefined, teacherH);
  check('教师不能访问用户管理设置', r2.status === 403);
  const r3 = await json('GET', '/api/class/summary', undefined, teacherH);
  check('教师可访问班主任接口', r3.status === 200);
  const r4 = await json('GET', '/api/users/registration', undefined, adminHeaders);
  check('管理员可访问用户管理设置', r4.status === 200);
  const r5 = await json('GET', '/api/search?q=%E8%BD%AE%E6%91%86%E7%BA%BF');
  check('公开搜索无需登录', r5.status === 200);

  if (s.body.code === 0) await json('DELETE', '/api/users/' + s.body.data.id, undefined, adminHeaders);
  if (t.body.code === 0) await json('DELETE', '/api/users/' + t.body.data.id, undefined, adminHeaders);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
