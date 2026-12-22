'use strict';
/*
 * 批量生成演示卡片截图（Chrome DevTools Protocol）
 * 用法：先启动带 --remote-debugging-port 的 Chrome，再运行本脚本
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');

const ROOT = path.join(__dirname, '..', '..');
const THUMB_DIR = path.join(ROOT, 'web', 'thumbs');
const BASE = 'http://127.0.0.1:8787';
const CDP = 'http://127.0.0.1:9223';
const WORKERS = 10;
const LIMIT = process.argv.includes('--limit')
  ? Number(process.argv[process.argv.indexOf('--limit') + 1]) : 0;

if (!fs.existsSync(THUMB_DIR)) fs.mkdirSync(THUMB_DIR, { recursive: true });

const rows = db.prepare("SELECT id,title,html_code FROM contents WHERE render_mode='html' ORDER BY id").all()
  .map(function (r) {
    const m = String(r.html_code || '').match(/\/geogebra\/demos\/([^"']+\.html)/);
    return m ? { id: r.id, title: r.title, file: m[1] } : null;
  }).filter(Boolean);
const items = LIMIT ? rows.slice(0, LIMIT) : rows;

function connect(wsUrl) {
  return new Promise(function (resolve, reject) {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    ws.onopen = function () {
      resolve({
        ws: ws,
        send: function (method, params) {
          return new Promise(function (res, rej) {
            const id = ++seq;
            pending.set(id, { res: res, rej: rej });
            ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
          });
        }
      });
    };
    ws.onerror = reject;
    ws.onmessage = function (e) {
      const msg = JSON.parse(e.data);
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id); pending.delete(msg.id);
        if (msg.error) p.rej(new Error(JSON.stringify(msg.error))); else p.res(msg.result);
      }
    };
  });
}

async function newTab() {
  const r = await fetch(CDP + '/json/new?about:blank', { method: 'PUT' });
  return r.json();
}

function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

async function capture(client, item) {
  const out = path.join(THUMB_DIR, path.basename(item.file, '.html') + '.png');
  if (fs.existsSync(out) && fs.statSync(out).size > 14000) return 'skip';
  const url = BASE + '/geogebra/demos/' + item.file;
  await client.send('Page.navigate', { url: url });
  for (let i = 0; i < 30; i++) {
    await wait(500);
    const r = await client.send('Runtime.evaluate', {
      expression: "document.readyState === 'complete' && (!!document.querySelector('canvas') || (document.body && document.body.innerText.trim().length > 20))",
      returnByValue: true
    });
    if (r.result && r.result.value) break;
  }
  await wait(1200);
  let shot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
  let size = fs.statSync(out).size;
  if (size <= 14000) {
    await wait(2500);
    shot = await client.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    size = fs.statSync(out).size;
  }
  return size;
}

(async function () {
  console.log('目标演示:', items.length);
  let done = 0;
  const tabs = [];
  for (let i = 0; i < WORKERS; i++) tabs.push(await newTab());
  const clients = await Promise.all(tabs.map(function (t) { return connect(t.webSocketDebuggerUrl); }));
  await Promise.all(clients.map(function (c) { return c.send('Page.enable'); }));

  let cursor = 0;
  async function worker(client) {
    while (cursor < items.length) {
      const item = items[cursor++];
      try {
        const size = await capture(client, item);
        done++;
        if (done % 25 === 0) console.log('已处理', done, '/', items.length, '最后:', item.title, size);
      } catch (e) {
        console.error('失败', item.id, item.title, e.message);
      }
    }
  }
  await Promise.all(clients.map(worker));
  for (const c of clients) {
    try { await c.send('Page.close'); } catch (_) { /* 忽略关闭失败 */ }
    c.ws.close();
  }
  console.log('截图生成完成:', done);
})().catch(function (e) { console.error(e); process.exitCode = 1; });
