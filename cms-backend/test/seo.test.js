'use strict';
// SEO 基础项回归：元信息、robots、sitemap、语义结构
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const fs = require('fs');
const path = require('path');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
async function text(p) {
  const r = await fetch(BASE + p);
  return { status: r.status, body: await r.text(), headers: r.headers };
}
async function json(p) {
  const r = await fetch(BASE + p);
  return r.json();
}

(async () => {
  console.log('\n== SEO 基础项测试 ==');
  const pages = ['/', '/category', '/learn', '/curate', '/courses', '/roadmap', '/notices', '/demo/429', '/course/1'];
  for (const p of pages) {
    const r = await text(p);
    const hasTitle = /<title>[^<]+<\/title>/.test(r.body);
    const hasDesc = r.body.includes('name="description"');
    const hasKeywords = r.body.includes('name="keywords"');
    const hasCanonical = r.body.includes('rel="canonical"');
    const hasOg = r.body.includes('property="og:title"') && r.body.includes('property="og:image"');
    check('页面元信息完整 ' + p, r.status === 200 && hasTitle && hasDesc && hasKeywords && hasCanonical && hasOg);
  }

  const profile = await text('/profile');
  check('个人页 noindex', profile.body.includes('name="robots"') && profile.body.includes('noindex'));

  const missingPage = await text('/__seo_verify.html');
  check('缺失页面返回 HTML 404', missingPage.status === 404 &&
    (missingPage.headers.get('content-type') || '').includes('text/html') &&
    missingPage.body.includes('页面未找到'));
  const missingApi = await text('/api/nope');
  check('缺失接口仍返回 JSON 404', missingApi.status === 404 &&
    (missingApi.headers.get('content-type') || '').includes('application/json'));

  const robots = await text('/robots.txt');
  check('robots 含站点地图', robots.status === 200 && robots.body.includes('Sitemap:') &&
    robots.body.includes('Disallow: /admin/') && robots.body.includes('Disallow: /api/'));

  const sitemap = await text('/sitemap.xml');
  check('sitemap 格式正确', sitemap.status === 200 && sitemap.body.includes('<urlset') &&
    sitemap.body.includes('<loc>') && sitemap.body.includes('</urlset>'));
  check('sitemap 覆盖静态页', sitemap.body.includes('/learn') && sitemap.body.includes('/category'));
  const published = await json('/api/contents?status=published&pageSize=100');
  const demoCount = (sitemap.body.match(/\/demo\/\d+/g) || []).length;
  check('sitemap 演示数与已发布内容一致', demoCount === published.data.pagination.total);

  const root = path.join(__dirname, '..', '..');
  ['web/js/seo.js', 'web/images/og-cover.png'].forEach(function (f) {
    check('SEO 资源存在 ' + f, fs.existsSync(path.join(root, f)));
  });

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
