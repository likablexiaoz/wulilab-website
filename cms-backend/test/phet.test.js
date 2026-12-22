'use strict';
// PhET 仿真库板块回归
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== PhET 仿真库板块测试 ==');
  const phetDir = path.join(ROOT, 'web', 'phet');
  const index = JSON.parse(fs.readFileSync(path.join(phetDir, 'index.json'), 'utf8'));
  check('仿真索引条数充足', index.length >= 140, '实际 ' + index.length);
  check('索引字段完整', index.every((x) => x.id && x.title && x.file && x.subject));
  check('细分学科字段存在', index.filter((x) => x.subSubject).length >= 130,
    '有细分的 ' + index.filter((x) => x.subSubject).length + ' 条');
  // 配图：每个索引项都有对应缩略图
  const missingThumb = index.filter((x) => {
    const p = path.join(phetDir, x.thumb || '');
    return !x.thumb || !fs.existsSync(p) || fs.statSync(p).size < 10000;
  });
  check('仿真配图齐全', missingThumb.length === 0, '缺失 ' + missingThumb.length);
  // 每个索引项文件存在且非空
  const missing = index.filter((x) => {
    const p = path.join(phetDir, x.file);
    return !fs.existsSync(p) || fs.statSync(p).size < 100000;
  });
  check('索引对应文件齐全', missing.length === 0, '缺失 ' + missing.length);
  // 署名合规：CC BY-NC 出现在页面
  const page = fs.readFileSync(path.join(ROOT, 'web', 'phet.html'), 'utf8');
  check('CC BY-NC 署名存在', page.indexOf('CC BY-NC 4.0') >= 0 &&
    page.indexOf('University of Colorado Boulder') >= 0);
  check('板块页接入Bento风格', page.indexOf('/css/phet.css') >= 0 && page.indexOf('/css/bento-lab.css') >= 0);
  // 导航含 PhET 入口
  const layout = fs.readFileSync(path.join(ROOT, 'web', 'js', 'layout.js'), 'utf8');
  check('导航含PhET入口', layout.indexOf("href: '/phet'") >= 0);
  // 路由与资源（需服务运行）
  const health = await fetch(BASE + '/api/health').then((r) => r.json()).catch(() => null);
  if (health && health.code === 0) {
    const forPaths = ['/phet', '/phet/index.json', '/css/phet.css', '/js/phet-app.js'];
    for (const p of forPaths) {
      const code = await fetch(BASE + p).then((r) => r.status).catch(() => 0);
      check('HTTP ' + p, code === 200, 'status ' + code);
    }
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
