'use strict';
// 学习路径页回归：页面存在、课程数据完整、站点地图已收录
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 学习路径测试 ==');
  const page = await fetch(BASE + '/roadmap.html');
  const html = await page.text();
  check('学习路径页面可访问', page.status === 200 && html.includes('高中物理学习路径'));
  check('页面引入路径脚本', html.includes('/js/roadmap-app.js'));
  check('页面包含 SEO 元信息', html.includes('rel="canonical"') && html.includes('og:image'));

  const courses = await fetch(BASE + '/api/courses?status=published').then((r) => r.json());
  check('六门课程可用于路径', courses.data.length === 6);
  check('课程含周期与目标字段', courses.data.every((c) => c.weeks > 0 && !!c.goal));

  const sitemap = await fetch(BASE + '/sitemap.xml').then((r) => r.text());
  check('站点地图包含学习路径', sitemap.includes('/roadmap'));
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
