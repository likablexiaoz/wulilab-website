'use strict';
/*
 * screenshot-features.js — 为主页「功能总览」板块生成各功能页面的真实配图
 *
 * 流程：
 *   1. 无头 Chrome 以 1200x750 打开各功能页面并截图（含管理员登录后的后台页）
 *   2. 用 Python PIL 统一压缩为 960x600 JPEG，输出到 web/images/features/
 *   3. 删除临时登录辅助页与临时文件
 *
 * 说明：静态页面用命令行 --screenshot + 虚拟时间即可；演示页（/demo/737）
 * 内嵌 GeoGebra 动画会持续占用虚拟时钟，因此改用 CDP 在真实时间下等待加载。
 *
 * 用法：
 *   node scripts/screenshot-features.js
 *   node scripts/screenshot-features.js --only=demo,phet
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawn } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const WEB = path.join(ROOT, 'web');
const OUT = path.join(WEB, 'images', 'features');
const TMP = path.join(os.tmpdir(), 'feature-shots');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.SITE_BASE || 'http://127.0.0.1:8787';
const HELPER_NAME = '__feature_shot_login.html';
const HELPER_FILE = path.join(WEB, HELPER_NAME);

const SPECS = [
  { name: 'demo', url: '/demo/737', cdp: true, ready: "document.getElementById('renderLoading').style.display==='none' && !!document.querySelector('#renderStage iframe')", desc: '动画演示页' },
  { name: 'category', url: '/category', wait: 8000, desc: '知识点分类页' },
  { name: 'courses', url: '/courses', wait: 8000, desc: '系统课程列表页' },
  { name: 'roadmap', url: '/roadmap', wait: 8000, desc: '学习路径页' },
  { name: 'map', url: '/map', wait: 8000, desc: '章节地图页' },
  { name: 'phet', url: '/phet', wait: 9000, desc: 'PhET 仿真库页' },
  { name: 'learn', url: '/learn', wait: 9000, desc: '题目演示页' },
  { name: 'curate', url: '/curate', wait: 7000, desc: '演示编排器页' },
  { name: 'headteacher', url: '/headteacher', wait: 9000, desc: '班主任工作台页' },
  { name: 'notices', url: '/notices', wait: 8000, desc: '教学公告页' },
  { name: 'admin', url: '/admin/', auth: true, wait: 11000, desc: '管理员后台' },
  { name: 'profile', url: '/profile', wait: 8000, desc: '用户后台页' },
  { name: 'login', url: '/login', wait: 6000, desc: '统一登录页' },
  { name: 'register', url: '/register', wait: 6000, desc: '注册账号页' }
];

const onlyArg = process.argv.find((a) => a.startsWith('--only='));
const ONLY = onlyArg ? onlyArg.split('=')[1].split(',').map((s) => s.trim()).filter(Boolean) : null;
const todo = ONLY ? SPECS.filter((s) => ONLY.includes(s.name)) : SPECS;

function writeHelper() {
  fs.writeFileSync(HELPER_FILE, `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><title>local shot login</title></head>
<body><p>logging in…</p>
<script>
(async function () {
  var to = new URLSearchParams(location.search).get('to') || '/admin/';
  try {
    var r = await fetch('/api/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin123' })
    });
    var j = await r.json();
    if (j.code === 0) {
      localStorage.setItem('cms_admin_token', j.data.token);
      localStorage.setItem('cms_user_token', j.data.token);
      localStorage.setItem('cms_user', JSON.stringify(j.data.user));
    }
  } catch (e) { /* ignore */ }
  location.replace(to);
})();
</script></body></html>`, 'utf8');
}

function shotCli(spec) {
  const png = path.join(TMP, spec.name + '.png');
  const profile = path.join(TMP, 'profile-' + spec.name);
  const url = spec.auth
    ? BASE + '/' + HELPER_NAME + '?to=' + encodeURIComponent(spec.url)
    : BASE + spec.url;
  const args = [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--virtual-time-budget=' + (spec.wait || 8000),
    '--window-size=1200,750',
    '--user-data-dir=' + profile,
    '--screenshot=' + png,
    url
  ];
  try {
    execFileSync(CHROME, args, { timeout: 60000, stdio: 'ignore', windowsHide: true });
  } catch (e) { /* 通过产物判断 */ }
  return fs.existsSync(png) && fs.statSync(png).size >= 12000 ? png : null;
}

// CDP 截图：真实时间等待页面异步加载与 iframe 渲染
async function shotCdp(spec) {
  const png = path.join(TMP, spec.name + '.png');
  const port = 9340 + (todo.indexOf(spec) % 30);
  const profile = path.join(TMP, 'cdp-profile-' + spec.name);
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--window-size=1200,750', '--remote-debugging-port=' + port,
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: 'ignore', windowsHide: true });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  let ws;
  try {
    let target = null;
    for (let i = 0; i < 60 && !target; i++) {
      try {
        const list = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
        target = list.find((x) => x.type === 'page') || null;
      } catch (_) { /* Chrome 尚未就绪 */ }
      if (!target) await sleep(250);
    }
    if (!target) throw new Error('CDP 未就绪');
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej); });
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('message', (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
    });
    const send = (method, params) => new Promise((res) => {
      const id = ++seq; pending.set(id, res);
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 750, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: BASE + spec.url });
    for (let i = 0; i < 60; i++) {
      await sleep(400);
      const r = await send('Runtime.evaluate', { expression: '!!(' + spec.ready + ')', returnByValue: true });
      if (r.result && r.result.result && r.result.result.value === true) break;
    }
    await sleep(1800); // 让动画首帧与字体稳定
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (!shot.result || !shot.result.data) throw new Error('截图数据为空');
    fs.writeFileSync(png, Buffer.from(shot.result.data, 'base64'));
    return fs.existsSync(png) && fs.statSync(png).size >= 12000 ? png : null;
  } catch (e) {
    return null;
  } finally {
    try { if (ws) ws.close(); } catch (_) { /* ignore */ }
    chrome.kill();
    await sleep(400);
  }
}

function convert(names) {
  const py = `
import os, sys
from PIL import Image
tmp, out = sys.argv[1], sys.argv[2]
names = sys.argv[3:]
os.makedirs(out, exist_ok=True)
for name in names:
    src = os.path.join(tmp, name + '.png')
    dst = os.path.join(out, name + '.jpg')
    im = Image.open(src).convert('RGB').resize((960, 600), Image.LANCZOS)
    im.save(dst, 'JPEG', quality=84, optimize=True, progressive=True)
    print('  ' + name + '.jpg', os.path.getsize(dst) // 1024, 'KB')
`;
  execFileSync('python', ['-c', py, TMP, OUT].concat(names), { stdio: 'inherit', windowsHide: true });
}

async function main() {
  if (!fs.existsSync(CHROME)) throw new Error('未找到 Chrome：' + CHROME);
  fs.mkdirSync(TMP, { recursive: true });
  fs.mkdirSync(OUT, { recursive: true });
  if (todo.some((s) => s.auth)) writeHelper();
  try {
    const ok = [];
    const failed = [];
    for (const spec of todo) {
      process.stdout.write('截取 ' + spec.name + ' (' + spec.desc + ') … ');
      let png = null;
      try { png = spec.cdp ? await shotCdp(spec) : shotCli(spec); }
      catch (_) { png = null; }
      if (png) { console.log('OK'); ok.push(spec.name); }
      else { console.log('FAIL'); failed.push(spec.name); }
    }
    if (ok.length) convert(ok);
    if (failed.length) {
      console.log('以下页面截图失败：' + failed.join(', '));
      process.exitCode = 1;
    } else {
      console.log('全部配图已生成：' + OUT);
    }
  } finally {
    try { fs.rmSync(HELPER_FILE, { force: true }); } catch (_) { /* 忽略 */ }
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
