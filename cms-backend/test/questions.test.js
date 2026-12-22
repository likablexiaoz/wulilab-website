'use strict';
// 题目接口端到端测试（阶段 3）：node test/questions.test.js
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const db = require('../src/db');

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
  console.log('\n== 题目接口端到端测试（阶段 3）==');

  // 准备内容（种子题目随演示内容删除，测试自建题目验证题型与答案格式）
  const c = await call('POST', '/api/contents', { title: '题目接口测试内容', body: 'x', status: 'published' });
  const cid = c.data.id;
  const seedC = await call('POST', '/api/contents', { title: '题目格式测试内容', body: 'x', status: 'published' });
  const seedCid = seedC.data.id;
  await call('POST', '/api/learning/questions', {
    content_id: seedCid, type: 'single', stem: '测试单选', options: ['A', 'B'], answer: [0]
  });
  await call('POST', '/api/learning/questions', {
    content_id: seedCid, type: 'multiple', stem: '测试多选', options: ['A', 'B'], answer: [0, 1]
  });
  const seeded = await call('GET', '/api/learning/questions');
  check('题目列表可读', seeded.code === 0 && seeded.data.length >= 2, JSON.stringify(seeded.data && seeded.data.length));
  check('含单选与多选', seeded.data.some(function (q) { return q.type === 'single'; }) && seeded.data.some(function (q) { return q.type === 'multiple'; }));
  check('答案以下标存储', seeded.data.every(function (q) { return q.answer.every(function (a) { return typeof a === 'number'; }); }));

  // 新增题目
  const q1 = await call('POST', '/api/learning/questions', {
    content_id: cid, type: 'single', stem: '测试题：1+1=?',
    options: ['1', '2', '3'], answer: [1], explanation: '答案是 2', sort_order: 1
  });
  check('新增题目', q1.code === 0 && q1.data.id > 0, JSON.stringify(q1));
  check('选项/答案为数组', Array.isArray(q1.data.options) && Array.isArray(q1.data.answer));
  const qid = q1.data.id;

  // 编辑
  const q2 = await call('PUT', '/api/learning/questions/' + qid, { stem: '测试题：2+2=?', answer: [0] });
  check('编辑题目', q2.code === 0 && q2.data.stem.indexOf('2+2') >= 0 && q2.data.answer[0] === 0);

  // 按内容查询
  const ql = await call('GET', '/api/learning/questions?content_id=' + cid);
  check('按内容查题', ql.code === 0 && ql.data.length === 1);
  const testQidBeforeDel = ql.data[0].id;

  // 判分（数字下标）
  const VID = 'qtest-' + Date.now();
  const a1 = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qid, choice: [0] });
  check('判分正确', a1.code === 0 && a1.data.correct === true);
  const a2 = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qid, choice: ['1'] });
  check('数字字符串下标兼容', a2.code === 0 && a2.data.correct === false);
  const a3 = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qid, choice: '1' });
  check('choice 非数组被拒', a3.code === 1002);

  // 校验错误分支
  const bad1 = await call('POST', '/api/learning/questions', { content_id: cid, stem: '缺选项', options: ['only'], answer: [0] });
  check('选项不足校验', bad1.code === 1002);
  const bad2 = await call('POST', '/api/learning/questions', { content_id: cid, type: 'single', stem: '单选多答案', options: ['a', 'b'], answer: [0, 1] });
  check('单选唯一答案校验', bad2.code === 1002);
  const bad3 = await call('POST', '/api/learning/questions', { content_id: cid, stem: '答案越界', options: ['a', 'b'], answer: [5] });
  check('答案下标范围校验', bad3.code === 1002);

  // 删除
  const del = await call('DELETE', '/api/learning/questions/' + qid);
  check('删除题目', del.code === 0);
  const after = await call('GET', '/api/learning/questions?content_id=' + cid);
  check('删除后为空', after.data.length === 0);

  // 清理
  db.prepare('DELETE FROM answers WHERE visitor_id=?').run(VID);
  db.prepare('DELETE FROM questions WHERE content_id=?').run(cid);
  db.prepare('DELETE FROM contents WHERE id=?').run(cid);
  db.prepare('DELETE FROM contents WHERE id=?').run(seedCid);

  console.log('\n== 测试结束 ==');
})().catch(function (e) { console.error('测试异常:', e); process.exitCode = 1; });
