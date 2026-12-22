'use strict';
// 配置一致性守卫：防止导航、SEO canonical、sitemap 与测试页面清单互相漂移
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
function read(p) { return fs.readFileSync(path.join(ROOT, p), 'utf8'); }
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
function sameSet(a, b) {
  return a.length === b.length && a.every((x) => b.includes(x));
}

const NAV_PAGES = [
  '/index.html', '/category', '/courses', '/map', '/roadmap', '/demo',
  '/phet', '/learn', '/curate', '/notices', '/profile'
];
const SITEMAP_PAGES = [
  '/', '/category', '/learn', '/curate', '/courses', '/map', '/roadmap', '/notices', '/app'
];

(async () => {
  console.log('\n== 配置一致性测试 ==');
  const layout = read('web/js/layout.js');
  const navBlock = layout.slice(layout.indexOf('var NAV'), layout.indexOf('var SITE'));
  const navHrefs = Array.from(navBlock.matchAll(/href:\s*'([^']+)'/g), (m) => m[1]);
  check('导航清单完整', sameSet(navHrefs, NAV_PAGES), navHrefs.join(','));

  const seo = read('web/js/seo.js');
  check('canonical 使用 SEO 详情路径', seo.indexOf('function canonicalPath()') >= 0 &&
    seo.indexOf("if (path === '/demo.html') return '/demo'") >= 0 &&
    seo.indexOf("if (path === '/index.html') return '/'") >= 0 &&
    seo.indexOf("replace(/\\/+$/, '')") >= 0);

  const server = read('cms-backend/server.js');
  const sitemapLine = server.split('\n').find((line) => line.includes("'/category', '/learn'")) || '';
  const serverPages = Array.from(sitemapLine.matchAll(/'(\/[^']+)'/g), (m) => m[1]);
  check('sitemap 静态页与配置一致', sameSet(['/'].concat(serverPages), SITEMAP_PAGES), serverPages.join(','));

  const seoTest = read('cms-backend/test/seo.test.js');
  const testLine = seoTest.split('\n').find((line) => line.includes('const pages =')) || '';
  const testPages = Array.from(testLine.matchAll(/'(\/[^']*)'/g), (m) => m[1]);
  check('SEO 测试页面清单一致', testPages.length === 9 && testPages.every((p) => p !== '/profile'), testPages.join(','));

  const adminAuth = read('cms-backend/admin/auth-client.js');
  const adminNavBlock = adminAuth.slice(adminAuth.indexOf('var ADMIN_NAV'), adminAuth.indexOf('function injectNav'));
  const adminLabels = Array.from(adminNavBlock.matchAll(/label:\s*'([^']+)'/g), (m) => m[1]);
  check('后台导航集中定义', adminLabels.length === 11 && adminLabels[0] === '内容' && adminLabels[10] === '查看站点', adminLabels.join(','));
  check('后台导航运行时渲染', adminAuth.indexOf('function injectNav') >= 0 && adminAuth.indexOf('initChrome()') >= 0);

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
