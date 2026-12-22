'use strict';
// 教学增强端到端测试：课程 CRUD / 章节编排 / 课程进度 / 错题本
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const VID = 'course-' + Date.now();
const { authHeaders } = require('./_auth');

async function call(method, p, body, auth) {
  const opt = { method, headers: auth ? await authHeaders() : {} };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const res = await fetch(BASE + p, opt);
  return { http: res.status, ...(await res.json()) };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 教学增强（课程 / 错题本）端到端测试 ==');
  // 公开读取
  const pub = await call('GET', '/api/courses', undefined, false);
  check('课程列表公开可读', pub.code === 0 && Array.isArray(pub.data));
  // 未登录写操作被拒
  const noAuth = await call('POST', '/api/courses', { title: 'x' }, false);
  check('课程写操作需鉴权', noAuth.http === 401, JSON.stringify(noAuth));

  // 课程测试自建内容，避免依赖可能已删除的演示内容
  const db = require('../src/db');
  const now = new Date().toISOString();
  function mkContent(title) {
    const r = db.prepare("INSERT INTO contents (title,body,status,created_at,updated_at) VALUES (?,?,'published',?,?)")
      .run(title, '课程测试内容', now, now);
    return Number(r.lastInsertRowid);
  }
  const C1 = mkContent('课程测试内容甲 ' + Date.now());
  const C2 = mkContent('课程测试内容乙 ' + Date.now());
  db.prepare("INSERT INTO questions (content_id,type,stem,options,answer,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .run(C1, 'single', '课程测试题', '["A","B","C","D"]', '[0]', now, now);

  // 创建课程
  const c = await call('POST', '/api/courses', {
    title: '初中力学入门', description: '系统学习力学', grade: '初二', status: 'published', sort_order: 1
  }, true);
  check('创建课程', c.code === 0 && c.data.id > 0, JSON.stringify(c));
  const cid = c.data.id;

  // 章节编排
  const items = await call('PUT', '/api/courses/' + cid + '/items', { content_ids: [C1, C2, C1] }, true);
  check('章节编排与去重', items.code === 0 && items.data.items.length === 2, JSON.stringify(items.data && items.data.items));
  check('章节含内容标题', items.data.items.some(x => x.content_title && x.content_title.length > 0));

  // 详情
  const detail = await call('GET', '/api/contents/' + C1, undefined, false);
  check('详情接口仍正常（无回归）', detail.code === 0);

  // 课程进度（初始）
  const p0 = await call('GET', '/api/courses/' + cid + '/progress?visitor_id=' + VID, undefined, false);
  check('初始进度', p0.code === 0 && p0.data.total === 2 && p0.data.completed === 0 && p0.data.percent === 0, JSON.stringify(p0.data));

  // 完成一个章节 → 进度更新
  await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: C1, status: 'completed', time_spent: 30 }, false);
  const p1 = await call('GET', '/api/courses/' + cid + '/progress?visitor_id=' + VID, undefined, false);
  check('完成章节后进度更新', p1.data.completed === 1 && p1.data.percent === 50, JSON.stringify(p1.data));

  // 错题本：先制造一次答错
  const qs = await call('GET', '/api/learning/questions?content_id=' + C1, undefined, false);
  check('题目可读', qs.code === 0 && qs.data.length >= 1);
  const wrongAnswer = qs.data[0].answer.map(x => (Number(x) + 1) % 4);
  await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qs.data[0].id, choice: wrongAnswer }, false);
  const mis = await call('GET', '/api/learning/mistakes?visitor_id=' + VID, undefined, false);
  check('错题本归集答错题', mis.code === 0 && mis.data.length === 1 && mis.data[0].wrong_count === 1, JSON.stringify(mis.data));
  check('错题含题干与正确答案', mis.data[0].stem && Array.isArray(mis.data[0].answer));

  // 之后答对 → 标记已攻克
  await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qs.data[0].id, choice: qs.data[0].answer }, false);
  const mis2 = await call('GET', '/api/learning/mistakes?visitor_id=' + VID, undefined, false);
  check('答对后标记已攻克', mis2.data[0].corrected === true, JSON.stringify(mis2.data[0]));

  // 编辑与删除
  const up = await call('PUT', '/api/courses/' + cid, { title: '初中力学（修订）', grade: '初一' }, true);
  check('编辑课程', up.code === 0 && up.data.title.indexOf('修订') >= 0);
  const del = await call('DELETE', '/api/courses/' + cid, undefined, true);
  check('删除课程', del.code === 0);
  const after = await call('GET', '/api/courses/' + cid, undefined, false);
  check('删除后不可查', after.code === 2001);

  // 清理学习数据
  ['progress','answers'].forEach(t => db.prepare('DELETE FROM ' + t + ' WHERE visitor_id=?').run(VID));
  [C1, C2].forEach(id => db.prepare('DELETE FROM contents WHERE id=?').run(id));
  console.log('清理完成');
})().catch(e => { console.error('测试异常:', e); process.exitCode = 1; });
