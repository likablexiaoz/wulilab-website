'use strict';
// 伪静态与 SEO 回归
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 伪静态测试 ==');
  const NEW_DEMO = '/demo/1-lun-bai-xian-lun-zi-bian-yuan-dian-de-gui-ji';
  const NEW_COURSE = '/course/1-bi-xiu-di-yi-ce-yun-dong-yu-li-ji-chu';
  for (const p of [NEW_DEMO, NEW_COURSE, '/category/bx1-ch1',
    '/question/1-2025-qi-zhong-t10-qing-gan-liang-duan-xiao-qiu-qing-dao-de-nei', '/courses', '/learn']) {
    const r = await fetch(BASE + p);
    check('SEO 详情路径可访问 ' + p, r.status === 200, r.status);
  }
  // 旧数字链接统一 301 到「顺序编号-slug」新地址
  for (const [legacyPath, expectPrefix, expectTail] of [
    ['/demo/429', '/demo/1-', ''], ['/course/1', '/course/1-', ''],
    ['/category/7', '/category/bx1-ch1', ''], ['/question/1', '/question/1-', ''],
    ['/demo/1', '/demo/1-', '']
  ]) {
    const res = await fetch(BASE + legacyPath, { redirect: 'manual' });
    const loc = res.headers.get('location') || '';
    check('旧链接 301 归一 ' + legacyPath, res.status === 301 &&
      loc.indexOf(expectPrefix) === 0 && loc.indexOf('?') < 0, res.status + ' ' + loc);
  }
  const legacy = await fetch(BASE + '/demo.html?id=429&vid=x', { redirect: 'manual' });
  check('旧查询链接 301 直达新规范', legacy.status === 301 &&
    (legacy.headers.get('location') || '').indexOf('/demo/1-') === 0 &&
    (legacy.headers.get('location') || '').indexOf('vid=x') >= 0, legacy.headers.get('location'));
  const wrongSlug = await fetch(BASE + '/demo/1-wrong-slug', { redirect: 'manual' });
  check('错误 slug 301 到规范地址', wrongSlug.status === 301 &&
    (wrongSlug.headers.get('location') || '') === NEW_DEMO, wrongSlug.headers.get('location'));

  const demoHtml = await fetch(BASE + NEW_DEMO).then((r) => r.text());
  check('详情页服务端直出 canonical 与 og:url', demoHtml.indexOf('rel="canonical" href="' + BASE + NEW_DEMO + '"') >= 0 &&
    demoHtml.indexOf('property="og:url" content="' + BASE + NEW_DEMO + '"') >= 0);
  const api = await fetch(BASE + '/api/contents?status=published&pageSize=100').then((r) => r.json());
  check('内容列表返回 SEO 链接', (api.data.list || []).length > 0 &&
    api.data.list.every((x) => /^\/demo\/\d+-[a-z0-9-]+$/.test(x.url || '')));
  const bySeo = await fetch(BASE + '/api/contents/by-seo/1').then((r) => r.json());
  check('内容按 SEO 编号可读取', bySeo.code === 0 && bySeo.data && bySeo.data.url === NEW_DEMO &&
    bySeo.data.seo_no === 1 && bySeo.data.id === 429);

  const sitemap = await fetch(BASE + '/sitemap.xml').then((r) => r.text());
  check('站点地图使用新规范链接', sitemap.includes(NEW_DEMO) && sitemap.includes(NEW_COURSE) &&
    sitemap.includes('/category/bx1-ch1') && sitemap.includes('/question/1-') &&
    !sitemap.includes('/demo.html?id=') && !sitemap.includes('/demo/429<'));

  const server = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  const seo = fs.readFileSync(path.join(__dirname, '..', '..', 'web/js/seo.js'), 'utf8');
  check('服务端重写规则存在', server.indexOf('function rewritePretty') >= 0 &&
    server.indexOf('function redirectLegacy') >= 0);
  check('canonical 使用 SEO 详情路径', seo.indexOf('function canonicalPath()') >= 0 &&
    seo.indexOf("if (path === '/demo.html') return '/demo'") >= 0 &&
    seo.indexOf("return String(path || '/').replace(") >= 0);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
