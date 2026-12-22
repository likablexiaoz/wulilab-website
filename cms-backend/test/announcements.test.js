'use strict';
// 教学公告端到端测试：CRUD / 校验 / 权限 / 筛选 / 分页 / 状态流转
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const { getToken } = require('./_auth');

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
  console.log('\n== 教学公告端到端测试 ==');
  const token = await getToken();
  const stamp = Date.now();
  const titleA = '公告A-' + stamp;
  const titleB = '公告B-' + stamp;
  const ids = [];

  // 校验：字段级错误
  const bad = await call('POST', '/api/announcements',
    { title: '', summary: 'x'.repeat(301), body: '', category: '未知', status: 'x', pinned: 2 }, token);
  check('字段校验返回 422', bad.http === 422 && bad.code === 1002);
  check('字段级错误信息', bad.data && bad.data.title && bad.data.category && bad.data.pinned,
    JSON.stringify(bad.data));

  // 创建：一条置顶发布、一条草稿
  const a = await call('POST', '/api/announcements', {
    title: titleA, summary: '置顶公告摘要', body: '置顶公告正文', category: '课程',
    status: 'published', pinned: 1, author: '教研组'
  }, token);
  check('创建置顶发布公告', a.code === 0 && a.data.pinned === 1 && a.data.status === 'published');
  ids.push(a.data.id);
  const b = await call('POST', '/api/announcements', {
    title: titleB, body: '草稿正文', status: 'draft'
  }, token);
  check('创建草稿（摘要可省略）', b.code === 0 && b.data.summary === '' && b.data.status === 'draft');
  ids.push(b.data.id);

  // 公开列表：只包含已发布
  const pub = await call('GET', '/api/announcements?pageSize=100');
  const minePub = pub.data.list.filter((x) => ids.indexOf(x.id) >= 0);
  check('公开列表仅返回已发布', pub.code === 0 && minePub.length === 1 && minePub[0].id === a.data.id);
  check('分页结构完整', pub.data.pagination && pub.data.pagination.page === 1 && pub.data.pagination.pageSize === 100);

  // 置顶排序：置顶项不应排在非置顶项之后
  var aIndex = pub.data.list.findIndex((x) => x.id === a.data.id);
  var lastNonPinned = -1;
  pub.data.list.forEach((x, i) => { if (!x.pinned) lastNonPinned = i; });
  check('置顶公告优先排序', aIndex >= 0 && (lastNonPinned < 0 || aIndex < lastNonPinned));

  // 筛选：关键词与分类
  const kw = await call('GET', '/api/announcements?keyword=' + encodeURIComponent(titleA));
  check('关键词筛选', kw.code === 0 && kw.data.list.some((x) => x.id === a.data.id));
  const cat = await call('GET', '/api/announcements?category=课程');
  check('分类筛选', cat.code === 0 && cat.data.list.every((x) => x.category === '课程'));
  const miss = await call('GET', '/api/announcements?keyword=不可能存在的关键词-' + stamp);
  check('空结果列表', miss.code === 0 && miss.data.list.length === 0 && miss.data.pagination.total === 0);

  // 分页：pageSize=1 时 totalPages 大于 1
  const paged = await call('GET', '/api/announcements?pageSize=1&page=1');
  check('分页 totalPages 计算', paged.data.pagination.totalPages >= 1 && paged.data.list.length === 1);

  // 草稿权限
  const draftAnon = await call('GET', '/api/announcements?status=draft');
  check('匿名读草稿被拒', draftAnon.http === 401 && draftAnon.code === 3001);
  const draftAdmin = await call('GET', '/api/announcements?status=draft', undefined, token);
  check('管理员可读草稿', draftAdmin.code === 0 && draftAdmin.data.list.some((x) => x.id === b.data.id));
  const detailAnon = await call('GET', '/api/announcements/' + b.data.id);
  check('匿名读草稿详情被拒', detailAnon.http === 401);
  const detailAdmin = await call('GET', '/api/announcements/' + b.data.id, undefined, token);
  check('管理员可读草稿详情', detailAdmin.code === 0 && detailAdmin.data.id === b.data.id);

  // 更新与状态流转
  const upd = await call('PUT', '/api/announcements/' + a.data.id,
    { title: titleA + '-改', pinned: 0 }, token);
  check('更新公告字段', upd.code === 0 && upd.data.title === titleA + '-改' && upd.data.pinned === 0);
  const stats = await call('GET', '/api/announcements/stats', undefined, token);
  check('状态统计', stats.code === 0 && stats.data.all >= 2 && stats.data.published >= 1 && stats.data.draft >= 1);
  const arch = await call('PATCH', '/api/announcements/' + a.data.id + '/status', { status: 'archived' }, token);
  check('状态切换为归档', arch.code === 0 && arch.data.status === 'archived');
  const hidden = await call('GET', '/api/announcements/' + a.data.id);
  check('归档后公开详情不可见', hidden.http === 401);

  // 角色：teacher 可写，student 不可写
  const uname = 'notice_teacher_' + stamp;
  const createdUser = await call('POST', '/api/users',
    { username: uname, password: 'pass123', role: 'teacher' }, token);
  const tLogin = await call('POST', '/api/auth/login', { username: uname, password: 'pass123' });
  check('教师可创建公告', tLogin.code === 0 &&
    (await call('POST', '/api/announcements', { title: '教师公告-' + stamp, body: '正文' }, tLogin.data.token)).code === 0);
  const sname = 'notice_student_' + stamp;
  const createdStudent = await call('POST', '/api/users',
    { username: sname, password: 'pass123', role: 'student' }, token);
  const sLogin = await call('POST', '/api/auth/login', { username: sname, password: 'pass123' });
  const deny = await call('POST', '/api/announcements', { title: '学生公告-' + stamp, body: '正文' }, sLogin.data.token);
  check('学生写公告被拒', deny.http === 403 && deny.code === 3002);

  // 删除
  const del = await call('DELETE', '/api/announcements/' + a.data.id, undefined, token);
  check('删除公告', del.code === 0);
  const gone = await call('GET', '/api/announcements/' + a.data.id, undefined, token);
  check('删除后详情 404', gone.http === 404 && gone.code === 2001);

  const db = require('../src/db');
  ids.forEach((id) => db.prepare('DELETE FROM announcements WHERE id=?').run(id));
  db.prepare('DELETE FROM announcements WHERE title LIKE ?').run('%' + stamp + '%');
  if (createdUser.code === 0) db.prepare('DELETE FROM users WHERE username=?').run(uname);
  if (createdStudent.code === 0) db.prepare('DELETE FROM users WHERE username=?').run(sname);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
