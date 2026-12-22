'use strict';
// 用户注册 API 回归：学生注册、教师邀请码、重复用户名与管理设置
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const fs = require('fs');
const path = require('path');
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
async function post(path, body, headers) {
  const r = await fetch(BASE + path, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify(body)
  });
  return r.json();
}
async function api(path, method, body) {
  const opt = { method, headers: await authHeaders() };
  if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const r = await fetch(BASE + path, opt);
  return r.json();
}

(async () => {
  console.log('\n== 用户注册测试 ==');
  const cfg = await fetch(BASE + '/api/auth/register/config').then((r) => r.json());
  check('注册配置可公开读取', cfg.code === 0 && cfg.data.enabled === true && cfg.data.minPasswordLength >= 6,
    JSON.stringify(cfg));

  const adminCfg = await api('/api/users/registration', 'GET');
  check('管理员可读取邀请码', adminCfg.code === 0 && !!adminCfg.data.teacherCode, JSON.stringify(adminCfg));

  const stamp = Date.now().toString().slice(-8);
  const student = 'reg_s_' + stamp;
  const teacher = 'reg_t_' + stamp;
  const s = await post('/api/auth/register', {
    username: student, password: 'Student@2026', display_name: '测试学生', role: 'student'
  });
  check('学生注册成功', s.code === 0 && s.data.user.role === 'student' && !!s.data.token, JSON.stringify(s));
  const dup = await post('/api/auth/register', {
    username: student, password: 'Student@2026', display_name: '测试学生', role: 'student'
  });
  check('重复用户名被拒绝', dup.code !== 0, JSON.stringify(dup));

  const noCode = await post('/api/auth/register', {
    username: teacher, password: 'Teacher@2026', display_name: '测试教师', role: 'teacher'
  });
  check('教师无邀请码被拒绝', noCode.code !== 0, JSON.stringify(noCode));
  const withCode = await post('/api/auth/register', {
    username: teacher, password: 'Teacher@2026', display_name: '测试教师', role: 'teacher',
    code: adminCfg.data.teacherCode
  });
  check('教师凭邀请码注册成功', withCode.code === 0 && withCode.data.user.role === 'teacher', JSON.stringify(withCode));

  const emailName = 'test_' + stamp + '@qq.com';
  const emailReg = await post('/api/auth/register', {
    username: emailName, password: 'Student@2026', display_name: '邮箱用户', role: 'student'
  });
  check('邮箱格式用户名可注册', emailReg.code === 0 && emailReg.data.user.username === emailName,
    JSON.stringify(emailReg));

  const login = await post('/api/auth/login', { username: student, password: 'Student@2026' });
  check('统一登录接口可用', login.code === 0 && login.data.user.role === 'student' && !!login.data.token,
    JSON.stringify(login));

  if (emailReg.code === 0 && emailReg.data.user) await api('/api/users/' + emailReg.data.user.id, 'DELETE');
  if (s.data && s.data.user) await api('/api/users/' + s.data.user.id, 'DELETE');
  if (withCode.data && withCode.data.user) await api('/api/users/' + withCode.data.user.id, 'DELETE');

  const root = path.join(__dirname, '..', '..');
  const page = fs.readFileSync(path.join(root, 'web/register.html'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'web/js/register-app.js'), 'utf8');
  const adminPage = fs.readFileSync(path.join(root, 'cms-backend/admin/users.html'), 'utf8');
  check('教师邀请码处显示微信号', page.indexOf('id="wechatId">centoschat') >= 0 &&
    app.indexOf("'centoschat'") >= 0 && adminPage.indexOf('centoschat') >= 0);
  const utils = fs.readFileSync(path.join(root, 'web/js/utils.js'), 'utf8');
  check('接口错误显示服务器消息', utils.indexOf('JSON.parse(txt)') >= 0);

  const loginResponse = await fetch(BASE + '/login');
  const loginHtml = await loginResponse.text();
  const layout = fs.readFileSync(path.join(root, 'web/js/layout.js'), 'utf8');
  const loginApp = fs.readFileSync(path.join(root, 'web/js/login-app.js'), 'utf8');
  check('登录页与入口存在', loginResponse.status === 200 && loginHtml.indexOf('id="loginForm"') >= 0 &&
    layout.indexOf("href: '/login'") >= 0 && page.indexOf('href="/login"') >= 0 &&
    loginApp.indexOf("'/api/auth/login'") >= 0);
  check('页头操作精简', layout.indexOf("['管理后台']") < 0 &&
    layout.indexOf("!isAuthed && !authPage") >= 0);
  check('登录后一体化工作台', loginHtml.indexOf('id="workspace"') >= 0 &&
    loginHtml.indexOf('id="workspaceFrame"') >= 0 && loginApp.indexOf('function openWorkspace') >= 0 &&
    loginApp.indexOf("user.role === 'admin' ? '/admin' : '/profile'") >= 0);

  const adminLogin = fs.readFileSync(path.join(root, 'cms-backend/admin/login.html'), 'utf8');
  const adminAuth = fs.readFileSync(path.join(root, 'cms-backend/admin/auth-client.js'), 'utf8');
  check('后台登录统一到 /login', adminLogin.indexOf("/login?next=/admin") >= 0 &&
    adminAuth.indexOf("/login?next=") >= 0);
  check('管理员令牌与角色分流', loginApp.indexOf("localStorage.setItem('cms_admin_token'") >= 0 &&
    loginApp.indexOf("role === 'admin'") >= 0);

  const profile = await fetch(BASE + '/profile').then((r) => r.text());
  const profileApp = fs.readFileSync(path.join(root, 'web/js/profile-app.js'), 'utf8');
  check('用户后台入口与账号摘要', profile.indexOf('用户后台') >= 0 &&
    profile.indexOf('id="accountBar"') >= 0 && profileApp.indexOf('renderAccount') >= 0 &&
    profileApp.indexOf("进入管理后台") >= 0);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
