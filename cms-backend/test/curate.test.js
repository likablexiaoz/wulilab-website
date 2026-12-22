'use strict';
// 演示编排器回归：页面、脚本、SEO 与站点地图入口
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 演示编排器测试 ==');
  const page = await fetch(BASE + '/curate.html');
  const html = await page.text();
  check('编排器页面可访问', page.status === 200 && html.includes('把物理题编排成交互演示'));
  check('页面引入编排脚本', html.includes('/js/curate-app.js'));
  check('页面包含 SEO 元信息', html.includes('rel="canonical"') && html.includes('og:image'));

  const script = await fetch(BASE + '/js/curate-app.js');
  const js = await script.text();
  check('生成函数存在', js.indexOf('function buildPlan') >= 0);
  check('五段讲解齐全', ['predict', 'observe', 'explain', 'verify', 'transfer'].every((s) => js.indexOf(s) >= 0));
  check('输出包含 JSON 与 Markdown', js.indexOf('JSON.stringify(currentPlan') >= 0 && js.indexOf('function renderMarkdown') >= 0);

  const sitemap = await fetch(BASE + '/sitemap.xml').then((r) => r.text());
  check('站点地图收录编排器', sitemap.includes('/curate'));
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
