'use strict';
// 必应抓取增强回归
const fs = require('fs');
const path = require('path');
const http = require('http');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const config = require('../src/config');
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 必应 SEO 测试 ==');
  const robots = await fetch(BASE + '/robots.txt').then((r) => r.text());
  check('robots 包含 bingbot 与站点地图', robots.indexOf('User-agent: bingbot') >= 0 &&
    robots.indexOf('Sitemap: ' + config.siteBaseUrl.replace(/\/+$/, '') + '/sitemap.xml') >= 0 &&
    robots.indexOf('Disallow: /login') >= 0);

  const sitemap = await fetch(BASE + '/sitemap.xml').then((r) => r.text());
  check('站点地图含更新频率与动态页面', sitemap.indexOf('<changefreq>') >= 0 &&
    sitemap.indexOf('/demo/') >= 0 && sitemap.indexOf('/question/') >= 0 &&
    sitemap.indexOf('/category/') >= 0 && sitemap.indexOf('/app</loc>') >= 0);

  const keyFile = '/bing-' + config.indexNow.key + '.txt';
  const keyRes = await fetch(BASE + keyFile);
  const keyText = await keyRes.text();
  check('IndexNow 密钥文件可访问', keyRes.status === 200 && keyText.trim() === config.indexNow.key);

  const cfg = await fetch(BASE + '/api/seo/config').then((r) => r.json());
  check('SEO 配置接口可用', cfg.code === 0 && cfg.data.indexNowEnabled === true);

  const headers = await authHeaders();
  headers['Content-Type'] = 'application/json';
  const bad = await fetch(BASE + '/api/indexnow', {
    method: 'POST', headers: headers,
    body: JSON.stringify({ urls: ['https://example.com/'] })
  }).then((r) => r.json());
  check('IndexNow 拒绝站外地址', bad.code === 1002, JSON.stringify(bad));

  // 搜索引擎白名单 / 规范化域名 / 必应验证文件（修复必应“不允许编制索引”）
  const shield = require('../src/shield');
  check('搜索引擎爬虫 UA 白名单识别', shield.isSearchBotUA('Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)') === true &&
    shield.isSearchBotUA('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)') === true &&
    shield.isSearchBotUA('curl/8.0') === false && shield.isSearchBotUA('Scrapy/2.11') === false);

  const baseUrl = String(config.siteBaseUrl || 'http://127.0.0.1:8787').replace(/\/+$/, '');
  const bingRes = await fetch(BASE + '/', { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)' } });
  const bingHtml = await bingRes.text();
  check('必应爬虫首页可正常抓取且无 noindex/蜜罐', bingRes.status === 200 &&
    !bingRes.headers.get('x-robots-tag') && bingHtml.indexOf('crawl-trap') < 0 &&
    bingHtml.indexOf('<link rel="canonical" href="' + baseUrl + '/"') >= 0,
    'status=' + bingRes.status + ' robots=' + bingRes.headers.get('x-robots-tag'));
  const humanRes = await fetch(BASE + '/');
  const humanHtml = await humanRes.text();
  check('普通访客页面 canonical 绝对化且保留蜜罐', humanRes.status === 200 &&
    humanHtml.indexOf('<link rel="canonical" href="' + baseUrl + '/"') >= 0 &&
    humanHtml.indexOf('crawl-trap') >= 0);

  const authRes = await fetch(BASE + '/BingSiteAuth.xml');
  const authTxt = await authRes.text();
  check('必应站点验证文件可访问', authRes.status === 200 && authTxt.indexOf('E0288F1CA4A6D61ED49D0A08BED98F76') >= 0);

  function rawHead(host, proto, pathname) {
    return new Promise((resolve, reject) => {
      const u = new URL(BASE);
      const req = http.request({ hostname: u.hostname, port: u.port, path: pathname || '/', method: 'GET',
        headers: { Host: host, 'X-Forwarded-Proto': proto, 'User-Agent': 'Mozilla/5.0 Chrome/126.0' } }, (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode, location: res.headers.location || '' }));
      });
      req.on('error', reject);
      req.end();
    });
  }
  const r1 = await rawHead('wulilab.cn', 'https', '/demo');
  check('非 www 域名 301 到 www 规范域名', r1.status === 301 && r1.location === 'https://www.wulilab.cn/demo', JSON.stringify(r1));
  const seo = fs.readFileSync(path.join(__dirname, '..', '..', 'web/js/seo.js'), 'utf8');
  check('必应验证元信息可注入', seo.indexOf('msvalidate.01') >= 0 && seo.indexOf('/api/seo/config') >= 0);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
