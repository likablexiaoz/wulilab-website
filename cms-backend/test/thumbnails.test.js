'use strict';
// 演示卡片真实截图回归
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const db = require('../src/db');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 演示截图测试 ==');
  const root = path.join(__dirname, '..', '..');
  const thumbDir = path.join(root, 'web/thumbs');
  const count = fs.readdirSync(thumbDir).filter((f) => f.endsWith('.png')).length;
  check('截图文件数量充足', count >= 1000, String(count));

  const total = db.prepare("SELECT COUNT(*) c FROM contents WHERE status='published'").get().c;
  const withDemo = db.prepare("SELECT COUNT(*) c FROM contents WHERE html_code LIKE '%/geogebra/demos/%'").get().c;
  check('内容指向逐动画演示', total >= 1000 && withDemo >= 1000, JSON.stringify({ total, withDemo }));

  const r = await fetch(BASE + '/api/contents?status=published&pageSize=3').then((x) => x.json());
  const first = (r.data.list || [])[0];
  // 公开接口不再返回 html_code 源码，只返回截图引用 demo_thumb
  const m = first && String(first.demo_thumb || '').match(/^\/thumbs\/([^/]+)\.png$/);
  check('首页内容返回截图引用且不泄露源码', !!m && !first.html_code, first && first.title);
  if (m) {
    const res = await fetch(BASE + first.demo_thumb);
    const bytes = (await res.arrayBuffer()).byteLength;
    check('对应截图可访问', res.status === 200 && bytes > 1000, String(bytes));
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
