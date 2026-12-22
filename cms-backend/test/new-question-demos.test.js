'use strict';
// 新增题目演示回归
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 新增题目演示测试 ==');
  const root = path.join(__dirname, '..', '..');
  const files = ['qd-09-space-particle-detector.html', 'qd-10-electric-magnetic-deflection.html'];
  check('演示资源文件存在', files.every(function (f) {
    return fs.existsSync(path.join(root, 'web/geogebra/questions', f));
  }));
  const catalog = fs.readFileSync(path.join(root, 'cms-backend/scripts/question-demo-catalog.js'), 'utf8');
  check('目录包含新演示元数据', catalog.indexOf('qd-09-space-particle-detector.html') >= 0 &&
    catalog.indexOf('qd-10-electric-magnetic-deflection.html') >= 0);

  const r = await fetch(BASE + '/api/question-demos?pageSize=100').then((x) => x.json());
  const list = r.data.list || [];
  check('接口包含两个新演示',
    list.some((d) => d.source_file === files[0]) && list.some((d) => d.source_file === files[1]));
  for (const f of files) {
    const src = '/geogebra/questions/' + f;
    // 源码直链已封禁：必须通过短时票据 + 加密视图打开
    const direct = await fetch(BASE + src);
    check('题目源码直链被封禁 ' + f, direct.status === 403);
    const tk = await fetch(BASE + '/api/shield/ticket?src=' + encodeURIComponent(src)).then((x) => x.json());
    check('题目演示签发短时票据 ' + f, tk.code === 0 && !!tk.data && /^\/protected\/source\?/.test(tk.data.url));
    if (tk.code === 0) {
      const res = await fetch(BASE + tk.data.url);
      const html = await res.text();
      check('演示可加密打开 ' + f, res.status === 200 && html.indexOf('<html') >= 0 &&
        html.indexOf('pl-shield-html') >= 0 && html.indexOf('ggbBase64') < 0);
    }
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
