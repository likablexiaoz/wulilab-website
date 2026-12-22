'use strict';
// 题目演示工作台端到端测试：公开列表 / 个人痕迹 / 管理 CRUD / 题目关联
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const fs = require('fs');
const path = require('path');
const { getToken } = require('./_auth');

async function call(method, p, body, token) {
  const o = { method, headers: {} };
  if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
  if (token) o.headers['Authorization'] = 'Bearer ' + token;
  const r = await fetch(BASE + p, o);
  return { http: r.status, ...(await r.json()) };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 题目演示工作台测试 ==');
  const token = await getToken();
  const stamp = Date.now();
  const vid = 'qdtest-' + stamp;
  const testFile = '__test_demo_' + stamp + '.html';
  const filePath = path.join(__dirname, '..', '..', 'web', 'geogebra', 'questions', testFile);
  let demoId = null;

  const list = await call('GET', '/api/question-demos?pageSize=100');
  check('公开列表不少于 10 条', list.code === 0 && list.data.pagination.total >= 10);
  check('字段结构完整', list.data.list.every((x) =>
    x.id && x.title && x.subject && x.src && Array.isArray(x.knowledge_points) && Array.isArray(x.tags)));
  const mechanics = await call('GET', '/api/question-demos?subject=力学');
  check('学科筛选', mechanics.code === 0 && mechanics.data.list.length === 2 &&
    mechanics.data.list.every((x) => x.subject === '力学'));
  const kw = await call('GET', '/api/question-demos?keyword=' + encodeURIComponent('圆弧槽'));
  check('关键词筛选', kw.code === 0 && kw.data.list.length === 1);
  const detail = await call('GET', '/api/question-demos/1');
  check('详情可读', detail.code === 0 && detail.data.src.indexOf('/geogebra/questions/') === 0);

  // 个人痕迹
  const fav = await call('POST', '/api/question-demos/1/favorite', { visitor_id: vid });
  check('收藏可切换', fav.code === 0 && fav.data.marked === true);
  const favState = await call('GET', '/api/question-demos/1/favorite?visitor_id=' + vid);
  check('收藏状态可查询', favState.code === 0 && favState.data.marked === true);
  const favOff = await call('DELETE', '/api/question-demos/1/favorite?visitor_id=' + vid);
  check('取消收藏', favOff.code === 0 && favOff.data.marked === false);
  const note = await call('POST', '/api/question-demos/1/notes', { visitor_id: vid, body: '测试笔记' });
  check('笔记可创建', note.code === 0 && note.data.body === '测试笔记');
  const notes = await call('GET', '/api/question-demos/1/notes?visitor_id=' + vid);
  check('笔记可查询', notes.code === 0 && notes.data.length === 1);
  const progress = await call('POST', '/api/question-demos/1/progress', { visitor_id: vid });
  check('观看记录可累加', progress.code === 0 && progress.data.views === 1);
  const overview = await call('GET', '/api/question-demos/overview?visitor_id=' + vid);
  check('访客概览', overview.code === 0 && overview.data.progress.length === 1);

  // 权限
  check('匿名创建被拒', (await call('POST', '/api/question-demos', {})).http === 401);
  const uname = 'qd_teacher_' + stamp;
  const createdUser = await call('POST', '/api/users',
    { username: uname, password: 'pass123', role: 'teacher' }, token);
  const tLogin = await call('POST', '/api/auth/login', { username: uname, password: 'pass123' });
  check('教师可进入管理接口', tLogin.code === 0 &&
    (await call('GET', '/api/question-demos/files', undefined, tLogin.data.token)).code === 0);

  // 上传 + CRUD
  fs.writeFileSync(filePath, '<!doctype html><html><body>test</body></html>');
  const up = await call('POST', '/api/question-demos/upload',
    { filename: testFile, content_base64: Buffer.from('<html></html>').toString('base64') }, token);
  check('HTML 文件上传', up.code === 0 && up.data.source_file === testFile);
  const bad = await call('POST', '/api/question-demos', {
    title: '', source_file: '../evil.html', subject: '未知'
  }, token);
  check('字段校验返回字段错误', bad.http === 422 && bad.data.title && bad.data.source_file && bad.data.subject);
  const created = await call('POST', '/api/question-demos', {
    title: '测试演示-' + stamp, summary: '摘要', subject: '电磁学', exam_source: '测试',
    knowledge_points: ['洛伦兹力'], difficulty: '提高', tags: ['测试'], source_file: testFile
  }, token);
  check('创建题目演示', created.code === 0 && created.data.knowledge_points[0] === '洛伦兹力');
  demoId = created.data.id;
  const updated = await call('PUT', '/api/question-demos/' + demoId, { title: '测试演示改-' + stamp }, token);
  check('更新题目演示', updated.code === 0 && updated.data.title === '测试演示改-' + stamp);
  const archived = await call('PATCH', '/api/question-demos/' + demoId + '/status', { status: 'archived' }, token);
  check('状态切换', archived.code === 0 && archived.data.status === 'archived');
  const hidden = await call('GET', '/api/question-demos/' + demoId);
  check('归档后公开不可见', hidden.http === 404);

  // 题目关联双向（自建题目，避免依赖已删除的种子题目）
  const dbx = require('../src/db');
  const ts2 = new Date().toISOString();
  const c = dbx.prepare("INSERT INTO contents (title,body,status,created_at,updated_at) VALUES (?,?,'published',?,?)")
    .run('题目演示关联测试内容 ' + stamp, 'fixture', ts2, ts2);
  const qid = Number(dbx.prepare(
    "INSERT INTO questions (content_id,type,stem,options,answer,created_at,updated_at) VALUES (?,?,?,?,?,?,?)"
  ).run(Number(c.lastInsertRowid), 'single', '关联测试题', '["A","B"]', '[0]', ts2, ts2).lastInsertRowid);

  const link = await call('PUT', '/api/question-demos/' + demoId + '/questions', { question_ids: [qid] }, token);
  check('演示关联题目', link.code === 0 && link.data.length === 1 && link.data[0].id === qid);
  const byQ = await call('GET', '/api/question-demos/by-question/' + qid);
  check('按题目反查演示', byQ.code === 0 && byQ.data.some((d) => d.id === demoId));
  const unlink = await call('PUT', '/api/question-demos/by-question/' + qid, { demo_ids: [] }, token);
  check('取消题目关联', unlink.code === 0 && !unlink.data.some((d) => d.id === demoId));

  // 删除与级联
  const del = await call('DELETE', '/api/question-demos/' + demoId, undefined, token);
  check('删除题目演示', del.code === 0);
  const db = require('../src/db');
  check('删除后个人痕迹清理',
    db.prepare('SELECT COUNT(*) c FROM question_demo_notes WHERE demo_id=?').get(demoId).c === 0 &&
    db.prepare('SELECT COUNT(*) c FROM question_demo_favorites WHERE demo_id=?').get(demoId).c === 0 &&
    db.prepare('SELECT COUNT(*) c FROM question_demo_progress WHERE demo_id=?').get(demoId).c === 0);
  db.prepare("DELETE FROM question_demo_notes WHERE visitor_id=?").run(vid);
  db.prepare("DELETE FROM question_demo_favorites WHERE visitor_id=?").run(vid);
  db.prepare("DELETE FROM question_demo_progress WHERE visitor_id=?").run(vid);
  db.prepare("DELETE FROM users WHERE username=?").run(uname);
  db.prepare('DELETE FROM contents WHERE id=?').run(Number(c.lastInsertRowid));
  if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
