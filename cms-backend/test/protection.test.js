'use strict';
// 反爬取 / 限流 / 源码加密保护回归
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const crypto = require('node:crypto');
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
function aesDecrypt(shell, token) {
  const m = shell.match(/atob\('([^']+)'\)/);
  if (!m) return '';
  const buf = Buffer.from(m[1], 'base64');
  const iv = buf.subarray(0, 12), tag = buf.subarray(buf.length - 16), enc = buf.subarray(12, buf.length - 16);
  const key = crypto.createHash('sha256').update('pl-shield-v1:' + token).digest();
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(Buffer.from('pl-shield-v1'));
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]).toString('utf8');
}

(async () => {
  console.log('\n== 反爬取与源码加密保护测试 ==');

  // 1) 公开内容接口不泄露 html_code
  const pub = await fetch(BASE + '/api/contents?status=published&pageSize=5').then((r) => r.json());
  const list = (pub.data && pub.data.list) || [];
  check('公开列表剥离 html_code', list.length > 0 && list.every((c) => !c.html_code));
  const withThumb = list.find((c) => c.demo_thumb || c.demo_geogebra);
  check('公开列表保留安全缩略引用', !!withThumb && !!withThumb.demo_thumb);
  if (withThumb) {
    const detail = await fetch(BASE + '/api/contents/' + withThumb.id).then((r) => r.json());
    check('公开详情不泄露源码', detail.code === 0 && !detail.data.html_code);
    const adminH = await authHeaders();
    const adminDetail = await fetch(BASE + '/api/contents/' + withThumb.id, { headers: adminH }).then((r) => r.json());
    check('管理端仍可读取源码编辑', adminDetail.code === 0 && typeof adminDetail.data.html_code === 'string' &&
      adminDetail.data.html_code.length > 20);
  }

  // 2) 直接访问 GeoGebra 源码 / 物理演示 / PhET 资源被拒
  const rawGgb = await fetch(BASE + '/geogebra/demos/tb-eeccdee9adf2c84d.html');
  check('GeoGebra 源码直链被拒', rawGgb.status === 403);
  const rawQ = await fetch(BASE + '/geogebra/questions/qd-09-space-particle-detector.html');
  check('题目动画直链被拒', rawQ.status === 403);
  const rawEngine = await fetch(BASE + '/geogebra/GeoGebra/deployggb.js');
  check('GeoGebra 引擎脚本仍可加载', rawEngine.status === 200);

  // 3) 短时票据 + 加密下发 + 可解密验证
  check('缺少参数不签发票据', (await fetch(BASE + '/api/shield/ticket')) .status === 422);
  if (withThumb) {
    const tk = await fetch(BASE + '/api/shield/ticket?content_id=' + withThumb.id).then((r) => r.json());
    check('演示票据签发成功', tk.code === 0 && tk.data && tk.data.expires_in === 180 &&
      /^\/protected\/contents\/\d+\/view\?t=/.test(tk.data.url));
    if (tk.code === 0) {
      const token = tk.data.token.split('?t=')[0];
      const view = await fetch(BASE + tk.data.url);
      const shell = await view.text();
      check('受保护视图加密返回', view.status === 200 && shell.indexOf('正在安全解密动画资源') >= 0 &&
        shell.indexOf('pl-shield-html') >= 0 && shell.indexOf('ggbBase64') < 0 &&
        /private, no-store/.test(view.headers.get('cache-control') || '') &&
        /noindex/.test(view.headers.get('x-robots-tag') || ''));
      // 用与服务端一致的 AES-256-GCM 参数验证密文可还原
      const tokenFromUrl = decodeURIComponent(new URL(BASE + tk.data.url).searchParams.get('t'));
      const html = aesDecrypt(shell, tokenFromUrl);
      check('密文可用票据密钥还原', html.length > 50 && /<html/i.test(html) &&
        !/^\s*$/.test(html));
      // 篡改票据被拒绝
      const bad = await fetch(BASE + tk.data.url + 'x');
      check('篡改票据被拒绝', bad.status === 403);
    }
  }
  // 源码票据 + 加密
  const srcTk = await fetch(BASE + '/api/shield/ticket?src=' + encodeURIComponent('/geogebra/questions/qd-09-space-particle-detector.html')).then((r) => r.json());
  check('源码票据签发成功', srcTk.code === 0 && /^\/protected\/source\?src=/.test(srcTk.data.url));
  if (srcTk.code === 0) {
    const sv = await fetch(BASE + srcTk.data.url);
    const sh = await sv.text();
    check('源码加密视图不暴露明文', sv.status === 200 && sh.indexOf('ggbBase64') < 0 && sh.indexOf('pl-shield-html') >= 0);
  }

  // 4) 自动化工具 UA 拦截
  const bot = await fetch(BASE + '/', { headers: { 'User-Agent': 'Scrapy/2.11 (+http://scrapy.org)', 'X-Forwarded-For': '203.0.113.21' } });
  check('爬虫 UA 被拒绝', bot.status === 403);
  const healthy = await fetch(BASE + '/api/health', { headers: { 'User-Agent': 'curl/8.0' } });
  check('健康检查不被 UA 拦截', healthy.status === 200);

  // 5) 蜜罐链接 + 临时封禁（使用独立 XFF，避免影响其它测试）
  const trap = await fetch(BASE + '/__trap/crawl', { headers: { 'X-Forwarded-For': '203.0.113.77' } });
  check('蜜罐访问被拒绝', trap.status === 403);
  const after = await fetch(BASE + '/', { headers: { 'X-Forwarded-For': '203.0.113.77' } });
  check('触发蜜罐后 IP 被临时封禁', after.status === 429);

  // 6) 敏感路径与下载后缀拦截（XFF 独立）
  const zip = await fetch(BASE + '/data/backup.zip', { headers: { 'X-Forwarded-For': '203.0.113.88' } });
  check('压缩包下载路径被拦截', zip.status === 404);
  const git = await fetch(BASE + '/.git/config', { headers: { 'X-Forwarded-For': '203.0.113.88' } });
  check('版本库探测被拦截', git.status === 404);

  // 7) 分桶限流纯逻辑验证
  const shield = require('../src/shield');
  shield._reset();
  const ip = '198.51.100.9';
  const r1 = shield.hitLimit(ip, 'test', 2, 60000);
  const r2 = shield.hitLimit(ip, 'test', 2, 60000);
  const r3 = shield.hitLimit(ip, 'test', 2, 60000);
  check('分桶限流阈值生效', r1.allowed && r2.allowed && !r3.allowed && r3.count === 3);
  shield._reset();

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
