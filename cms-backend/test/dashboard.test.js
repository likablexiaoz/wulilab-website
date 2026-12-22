'use strict';
// 后台数据看板聚合测试：写入数据 -> dashboard 统计随之变化 -> 清理
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const VID = 'dash-' + Date.now();
let CID = null;

const { authHeaders } = require('./_auth');
async function call(method, p, body) {
  const opt = { method, headers: await authHeaders() };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const res = await fetch(BASE + p, opt);
  return { http: res.status, ...(await res.json()) };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 后台数据看板聚合测试 ==');
  // 自建内容与题目，避免依赖可能已删除的演示内容
  const dbFixture = require('../src/db');
  const ts = new Date().toISOString();
  const c = dbFixture.prepare("INSERT INTO contents (title,body,status,created_at,updated_at) VALUES (?,?,'published',?,?)")
    .run('看板测试内容 ' + Date.now(), 'fixture', ts, ts);
  CID = Number(c.lastInsertRowid);
  dbFixture.prepare("INSERT INTO questions (content_id,type,stem,options,answer,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .run(CID, 'single', '看板测试题', '["A","B"]', '[0]', ts, ts);

  const before = (await call('GET', '/api/dashboard')).data;
  check('dashboard 结构完整', ['generated_at', 'content', 'category_dist', 'learning', 'popular', 'trend', 'recent'].every((k) => k in before));
  check('趋势为 7 天', before.trend.length === 7);
  // 分类目录随教材版本变化，断言为「与当前分类数一致」而非固定数值
  const catCount = (await call('GET', '/api/categories')).data.length;
  check('分类分布覆盖当前分类', before.category_dist.length === catCount);

  // 写入：进度(完成) + 收藏 + 笔记
  await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: CID, status: 'completed', time_spent: 30 });
  await call('POST', '/api/learning/favorites', { visitor_id: VID, content_id: CID });
  await call('POST', '/api/learning/notes', { visitor_id: VID, content_id: CID, body: '看板测试笔记' });
  const qs = await call('GET', '/api/learning/questions?content_id=' + CID);
  await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qs.data[0].id, choice: qs.data[0].answer });

  const after = (await call('GET', '/api/dashboard')).data;
  check('完成学习数 +1', after.learning.completed === before.learning.completed + 1);
  check('收藏数 +1', after.learning.favorites === before.learning.favorites + 1);
  check('笔记数 +1', after.learning.notes === before.learning.notes + 1);
  check('答题数 +1', after.learning.answers === before.learning.answers + 1);
  check('访客数 +1', after.learning.visitors === before.learning.visitors + 1);
  check('热门内容互动数含新数据', after.popular.some((p) => p.id === CID && p.interactions >= 4));
  check('最近活动含新记录', after.recent.some((r) => r.content_id === CID));
  check('趋势今日有数据', after.trend[6].favorite >= 1 && after.trend[6].note >= 1 && after.trend[6].answer >= 1);

  // 清理
  const db = require('../src/db');
  ['progress', 'favorites', 'notes', 'answers'].forEach((t) => db.prepare('DELETE FROM ' + t + ' WHERE visitor_id=?').run(VID));
  db.prepare('DELETE FROM contents WHERE id=?').run(CID);
  const cleaned = (await call('GET', '/api/dashboard')).data;
  check('清理后统计回落', cleaned.learning.completed === before.learning.completed && cleaned.learning.favorites === before.learning.favorites);

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
