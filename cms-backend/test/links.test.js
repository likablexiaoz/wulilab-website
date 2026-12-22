'use strict';
// 全站资源巡检：前台 HTML 引用的本地页面/脚本/样式应返回 200
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const WEB = path.join(__dirname, '..', '..', 'web');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 全站资源巡检 ==');
  const pages = fs.readdirSync(WEB).filter((f) => f.endsWith('.html') && !f.startsWith('__'));
  const refs = new Set();
  for (const page of pages) {
    const html = fs.readFileSync(path.join(WEB, page), 'utf8');
    const found = Array.from(html.matchAll(/(?:src|href)="(\/[^"#?]+)(?:\?[^"]*)?"/g), (m) => m[1]);
    found.forEach((r) => refs.add(r));
  }
  const broken = [];
  for (const ref of refs) {
    const res = await fetch(BASE + ref);
    if (res.status !== 200) broken.push(ref + ' -> ' + res.status);
  }
  check('共巡检 ' + refs.size + ' 个本地引用', broken.length === 0, broken.join('; '));

  const css = await fetch(BASE + '/css/layout.css');
  const html = await fetch(BASE + '/index.html');
  check('静态资源启用缓存', (css.headers.get('cache-control') || '').includes('max-age'));
  check('页面保持不缓存', (html.headers.get('cache-control') || '').includes('no-cache'));
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
