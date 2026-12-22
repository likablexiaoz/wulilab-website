'use strict';
// 学习数据接口端到端测试：node test/learning.test.js （需先启动服务）
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const VID = 'test-visitor-' + Date.now();

const { authHeaders } = require('./_auth');
async function call(method, path, body) {
  const opt = { method, headers: await authHeaders() };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const res = await fetch(BASE + path, opt);
  const json = await res.json();
  return { http: res.status, ...json };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 学习数据接口端到端测试 ==');

  // 准备：建一条内容 + 一道题
  const c = await call('POST', '/api/contents', {
    title: '学习数据测试内容', body: '测试正文', status: 'published'
  });
  check('准备内容', c.code === 0, JSON.stringify(c));
  const cid = c.data.id;
  // 题库写入接口本阶段只读，测试题目通过直接入库准备
  const db = require('../src/db');
  const ts = new Date().toISOString();
  const qinfo = db.prepare(
    `INSERT INTO questions (content_id,type,stem,options,answer,explanation,sort_order,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?)`
  ).run(cid, 'single', '真空中铁球与羽毛谁先落地？',
    JSON.stringify(['铁球', '羽毛', '同时']), JSON.stringify([2]), '真空无阻力', 0, ts, ts);
  const qid = Number(qinfo.lastInsertRowid);

  const qs = await call('GET', '/api/learning/questions?content_id=' + cid);
  check('题目查询', qs.code === 0 && qs.data.length >= 1 && Array.isArray(qs.data[0].options));
  const realQid = qs.data[0].id;

  // 进度：上报 + 幂等 + 查询
  const p1 = await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: cid, status: 'in_progress', last_pos: 3.5, time_spent: 10 });
  check('进度上报', p1.code === 0 && p1.data.status === 'in_progress');
  const p2 = await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: cid, status: 'completed', last_pos: 8, time_spent: 5 });
  check('进度 upsert 不新增', p2.code === 0 && p2.data.id === p1.data.id);
  check('进度时长累计', p2.data.time_spent === 15);
  const pl = await call('GET', '/api/learning/progress?visitor_id=' + VID);
  check('进度列表', pl.code === 0 && pl.data.length === 1 && pl.data[0].status === 'completed');

  // 收藏：增 + 幂等 + 列表 + 删
  const f1 = await call('POST', '/api/learning/favorites', { visitor_id: VID, content_id: cid });
  check('新增收藏', f1.code === 0 && f1.data.favorited === true);
  const f2 = await call('POST', '/api/learning/favorites', { visitor_id: VID, content_id: cid });
  check('收藏幂等', f2.data.duplicated === true && f2.data.id === f1.data.id);
  const fl = await call('GET', '/api/learning/favorites?visitor_id=' + VID);
  check('收藏列表含标题', fl.code === 0 && fl.data.length === 1 && fl.data[0].title === '学习数据测试内容');
  const fd = await call('DELETE', '/api/learning/favorites?visitor_id=' + VID + '&content_id=' + cid);
  check('取消收藏', fd.code === 0);
  const fl2 = await call('GET', '/api/learning/favorites?visitor_id=' + VID);
  check('取消后列表为空', fl2.data.length === 0);

  // 笔记：增改查删
  const n1 = await call('POST', '/api/learning/notes', { visitor_id: VID, content_id: cid, title: '我的笔记', body: '第一条' });
  check('新增笔记', n1.code === 0 && n1.data.body === '第一条');
  const n2 = await call('PUT', '/api/learning/notes/' + n1.data.id, { visitor_id: VID, title: '改后标题', body: '改后正文' });
  check('编辑笔记', n2.code === 0 && n2.data.body === '改后正文');
  const nl = await call('GET', '/api/learning/notes?visitor_id=' + VID);
  check('笔记列表', nl.code === 0 && nl.data.length === 1);
  const nd = await call('DELETE', '/api/learning/notes/' + n1.data.id + '?visitor_id=' + VID);
  check('删除笔记', nd.code === 0);

  // 答题：提交正确 + 错误 + 记录
  const a1 = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: realQid, choice: [2] });
  check('答对判定', a1.code === 0 && a1.data.correct === true);
  const a2 = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: realQid, choice: [0] });
  check('答错判定', a2.code === 0 && a2.data.correct === false);
  const al = await call('GET', '/api/learning/answers?visitor_id=' + VID);
  check('答题记录', al.code === 0 && al.data.length === 2);

  // 汇总
  const sum = await call('GET', '/api/learning/summary?visitor_id=' + VID);
  check('学习汇总', sum.code === 0 && sum.data.learned === 1 && sum.data.answers === 2 && sum.data.correct === 1, JSON.stringify(sum.data));

  // 校验错误分支
  const badV = await call('GET', '/api/learning/summary');
  check('visitor_id 必填校验', badV.code === 1002 && !!badV.data.visitor_id);
  const badNote = await call('POST', '/api/learning/notes', { visitor_id: VID, content_id: cid, body: '' });
  check('笔记正文校验', badNote.code === 1002);
  const badChoice = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: realQid, choice: 'A' });
  check('选项数组校验', badChoice.code === 1002);

  // 清理
  db.prepare('DELETE FROM answers WHERE visitor_id=?').run(VID);
  db.prepare('DELETE FROM progress WHERE visitor_id=?').run(VID);
  db.prepare('DELETE FROM favorites WHERE visitor_id=?').run(VID);
  db.prepare('DELETE FROM notes WHERE visitor_id=?').run(VID);
  db.prepare('DELETE FROM questions WHERE content_id=?').run(cid);
  db.prepare('DELETE FROM contents WHERE id=?').run(cid);

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
