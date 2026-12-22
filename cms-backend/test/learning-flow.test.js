'use strict';
// 阶段 4 学习闭环端到端测试：写入（收藏/笔记/进度/答题）→ 读回 → 汇总 → 清理
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const VID = 'flow-' + Date.now();
let CID = null; // 测试自建内容，避免依赖可能已删除的演示内容

async function call(method, p, body) {
  const opt = { method, headers: {} };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const res = await fetch(BASE + p, opt);
  return { http: res.status, ...(await res.json()) };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
const vq = (p) => p + (p.indexOf('?') >= 0 ? '&' : '?') + 'visitor_id=' + encodeURIComponent(VID);

(async () => {
  console.log('\n== 阶段 4 学习闭环测试 ==');
  const db = require('../src/db');
  const ts = new Date().toISOString();
  const c = db.prepare("INSERT INTO contents (title,body,status,created_at,updated_at) VALUES (?,?,'published',?,?)")
    .run('学习闭环测试内容 ' + Date.now(), 'fixture', ts, ts);
  CID = Number(c.lastInsertRowid);
  db.prepare("INSERT INTO questions (content_id,type,stem,options,answer,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .run(CID, 'single', '学习闭环测试题', '["A","B","C","D"]', '[0]', ts, ts);

  // 1. 写入进度（模拟演示页上报）
  const p1 = await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: CID, status: 'in_progress', last_pos: 3.2, time_spent: 12 });
  check('进度写入', p1.code === 0 && p1.data.status === 'in_progress');
  const p2 = await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: CID, status: 'completed', last_pos: 0, time_spent: 8 });
  check('进度更新为完成', p2.data.status === 'completed' && p2.data.time_spent === 20);

  // 2. 收藏
  const f = await call('POST', '/api/learning/favorites', { visitor_id: VID, content_id: CID });
  check('收藏写入', f.code === 0 && f.data.favorited === true);
  const fl = await call('GET', vq('/api/learning/favorites'));
  check('收藏读回', fl.data.length === 1 && fl.data[0].content_id === CID);

  // 3. 笔记
  const n = await call('POST', '/api/learning/notes', { visitor_id: VID, content_id: CID, title: '', body: '加速阶段阻力随速度上升' });
  check('笔记写入', n.code === 0 && n.data.body.indexOf('阻力') >= 0);
  const nu = await call('PUT', '/api/learning/notes/' + n.data.id, { visitor_id: VID, body: '改为：终端速度时合力为零' });
  check('笔记编辑', nu.data.body.indexOf('终端速度') >= 0);
  const nl = await call('GET', vq('/api/learning/notes'));
  check('笔记读回', nl.data.length === 1 && nl.data[0].body.indexOf('终端速度') >= 0);

  // 4. 答题轨迹（用正式种子题）
  const qs = await call('GET', '/api/learning/questions?content_id=' + CID);
  check('测试题可读', qs.data.length >= 1);
  const a = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qs.data[0].id, choice: qs.data[0].answer });
  check('答题写入', a.code === 0 && a.data.correct === true);
  const al = await call('GET', vq('/api/learning/answers'));
  check('轨迹读回', al.data.length === 1 && al.data[0].correct === true);

  // 5. 汇总（学习中心统计位）
  const sum = await call('GET', vq('/api/learning/summary'));
  check('汇总数据正确', sum.data.learned === 1 && sum.data.favorites === 1 && sum.data.notes === 1 && sum.data.answers === 1 && sum.data.correct === 1, JSON.stringify(sum.data));

  // 6. 取消收藏 + 删笔记后汇总更新
  await call('DELETE', vq('/api/learning/favorites?content_id=' + CID));
  await call('DELETE', vq('/api/learning/notes/' + n.data.id));
  const sum2 = await call('GET', vq('/api/learning/summary'));
  check('删除后汇总更新', sum2.data.favorites === 0 && sum2.data.notes === 0);

  // 7. 清理
  ['progress', 'favorites', 'notes', 'answers'].forEach(function (t) { db.prepare('DELETE FROM ' + t + ' WHERE visitor_id=?').run(VID); });
  db.prepare('DELETE FROM contents WHERE id=?').run(CID);
  const final = await call('GET', vq('/api/learning/summary'));
  check('测试数据已清理', final.data.learned === 0 && final.data.answers === 0);

  console.log('\n== 测试结束 ==');
})().catch(function (e) { console.error('测试异常:', e); process.exitCode = 1; });
