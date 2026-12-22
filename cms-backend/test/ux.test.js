'use strict';
// 交互增强回归：全局搜索、快捷键脚本、轻提示与视觉层级样式
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 交互增强测试 ==');
  const layout = await fetch(BASE + '/js/layout.js').then((r) => r.text());
  check('页头含搜索入口', layout.indexOf('search-trigger') >= 0);
  check('支持 Ctrl+K 面板构建', layout.indexOf('buildQuickSearch') >= 0);
  check('按需加载交互脚本', layout.indexOf('/js/toast.js') >= 0 && layout.indexOf('/js/quick-search.js') >= 0);

  const search = await fetch(BASE + '/js/quick-search.js').then((r) => r.text());
  check('检索覆盖四类数据', search.indexOf('/api/search') >= 0 &&
    ['演示', '题目', '课程', '分类'].every((t) => search.indexOf(t) >= 0));
  check('包含键盘导航', search.indexOf('ArrowDown') >= 0 && search.indexOf('ArrowUp') >= 0 && search.indexOf("toLowerCase() === 'k'") >= 0);
  check('包含无结果反馈', search.indexOf('没有找到相关内容') >= 0);

  const toast = await fetch(BASE + '/js/toast.js').then((r) => r.text());
  check('轻提示接口存在', toast.indexOf('window.Toast') >= 0 && toast.indexOf('data-toast') >= 0);

  const css = await fetch(BASE + '/css/layout.css').then((r) => r.text());
  check('搜索面板样式存在', css.indexOf('.qs-dialog') >= 0 && css.indexOf('.qs-item') >= 0);
  check('焦点与提示样式存在', css.indexOf(':focus-visible') >= 0 && css.indexOf('.toast-stack') >= 0);
  check('响应式规则存在', css.indexOf('@media (max-width: 640px)') >= 0);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
