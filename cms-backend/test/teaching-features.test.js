'use strict';
// 教学闭环新增功能回归
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
async function get(p, auth) {
  const headers = auth ? await authHeaders() : {};
  return fetch(BASE + p, { headers }).then((r) => r.json());
}
async function req(method, p, body) {
  const headers = await authHeaders();
  const opt = { method, headers };
  if (body !== undefined) { headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(BASE + p, opt).then((r) => r.json());
}

(async () => {
  console.log('\n== 教学闭环功能测试 ==');
  const search = await get('/api/search?q=' + encodeURIComponent('轮摆线'));
  check('统一搜索可用', search.code === 0 && search.data.total > 0, JSON.stringify(search).slice(0, 160));

  const neighbors = await get('/api/contents/429/neighbors');
  check('演示邻接信息可用', neighbors.code === 0 && !!neighbors.data &&
    Array.isArray(neighbors.data.chapter_contents));

  const db = require('../src/db');
  const temp = db.prepare(
    "INSERT INTO contents (title,body,status,created_at,updated_at,book,chapter) VALUES (?,?,'published',?,?,?,?)"
  ).run('邻接测试内容', 'fixture', new Date().toISOString(), new Date().toISOString(), '01必修第1册', 1);
  const tempId = Number(temp.lastInsertRowid);
  const withBook = await get('/api/contents/' + tempId + '/neighbors');
  check('含册次字段的邻接查询可用', withBook.code === 0 && Array.isArray(withBook.data.chapter_contents),
    JSON.stringify(withBook).slice(0, 160));
  db.prepare('DELETE FROM contents WHERE id=?').run(tempId);

  const steps = await get('/api/demo-steps?content_id=429');
  const vars = await get('/api/variations?content_id=429');
  const weekly = await get('/api/learning/weekly?visitor_id=test');
  const map = await get('/api/chapter-map');
  check('分步讲解接口可用', steps.code === 0 && Array.isArray(steps.data));
  const phases = (steps.data || []).map((s) => s.phase).join(',');
  check('分步讲解为完整五步', (steps.data || []).length === 5 &&
    phases === 'predict,observe,explain,verify,transfer' &&
    steps.data.every((s) => s.title && s.prompt && s.narration),
    'phases=' + phases);
  const detail = await get('/api/contents/429');
  const kp = (detail.data && detail.data.knowledge_points) || [];
  check('演示讲解注释完整', kp.length >= 3 && (detail.data.classroom_tips || '').length > 20 &&
    ['【核心概念】', '【动画过程与关键步骤】', '【观察与思考】', '【易错提醒】', '【资源信息】']
      .every((k) => (detail.data.body || '').indexOf(k) >= 0), 'kp=' + kp.length);
  const pub = db.prepare("SELECT COUNT(*) c FROM contents WHERE status='published'").get().c;
  const noNote = db.prepare(
    "SELECT COUNT(*) c FROM contents WHERE status='published' AND (knowledge_points IS NULL OR knowledge_points IN ('','[]') OR classroom_tips IS NULL OR classroom_tips='' OR body NOT LIKE '%【核心概念】%')"
  ).get().c;
  const fiveStep = db.prepare(
    "SELECT COUNT(*) c FROM (SELECT content_id FROM demo_steps GROUP BY content_id HAVING COUNT(DISTINCT phase)=5) s JOIN contents c ON c.id=s.content_id WHERE c.status='published'"
  ).get().c;
  check('全部已发布动画均有讲解注释与五步讲解', noNote === 0 && fiveStep === pub && pub > 0,
    'noNote=' + noNote + ' fiveStep=' + fiveStep + '/' + pub);
  check('变式训练接口可用', vars.code === 0 && Array.isArray(vars.data));
  check('学习周报接口可用', weekly.code === 0 && weekly.data.range.indexOf('7') >= 0);
  check('章节地图接口可用', map.code === 0 && map.data.chapters.length > 0);

  const dashboard = await get('/api/dashboard/teaching', true);
  check('教学看板接口可用', dashboard.code === 0 && 'demo_steps' in dashboard.data);

  const created = await req('POST', '/api/prep/folders', { title: '测试备课夹' });
  check('教师备课夹创建', created.code === 0 && created.data.id, JSON.stringify(created));
  if (created.code === 0) {
    const removed = await req('DELETE', '/api/prep/folders/' + created.data.id);
    check('备课夹删除', removed.code === 0);
  }

  for (const p of ['/map', '/workbench']) {
    const r = await fetch(BASE + p);
    check('页面可访问 ' + p, r.status === 200 && (await r.text()).indexOf('<main') >= 0);
  }

  const root = path.join(__dirname, '..', '..');
  const files = ['web/map.html', 'web/workbench.html', 'web/js/map-app.js', 'web/js/workbench-app.js',
    'web/js/teaching-app.js', 'cms-backend/admin/teaching.html', 'cms-backend/admin/review.html',
    'cms-backend/scripts/backup.sh'];
  check('新增功能文件齐全', files.every((f) => fs.existsSync(path.join(root, f))), files.join(','));
  const teachJs = fs.readFileSync(path.join(root, 'web/js/teaching-app.js'), 'utf8');
  const demoHtml = fs.readFileSync(path.join(root, 'web/demo.html'), 'utf8');
  check('演示页展示讲解注释与五步讲解', teachJs.indexOf('renderNotes') >= 0 && teachJs.indexOf('动画讲解') >= 0 &&
    teachJs.indexOf('核心概念') >= 0 && demoHtml.indexOf('teaching-app.js?v=notes1') >= 0);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
