'use strict';
// 后台按钮样式与入口回归
const fs = require('fs');
const path = require('path');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 后台按钮测试 ==');
  const root = path.join(__dirname, '..', '..', 'cms-backend', 'admin');
  const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
  const auth = fs.readFileSync(path.join(root, 'auth-client.js'), 'utf8');
  const stats = fs.readFileSync(path.join(root, 'stats.html'), 'utf8');
  check('表格操作按钮已 pill 化', css.indexOf('.link-btn {') >= 0 && css.indexOf('min-height: 30px') >= 0);
  check('站点入口突出显示', auth.indexOf("site-link") >= 0 && css.indexOf('.top-link.site-link') >= 0);
  check('主次按钮层级明确', css.indexOf('.btn.sm') >= 0 && css.indexOf('.btn.danger') >= 0 &&
    stats.indexOf('btn sm primary') >= 0 && stats.indexOf('btn sm" id="refreshBtn') >= 0);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
