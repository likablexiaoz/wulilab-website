'use strict';
/*
 * screenshot-phet.js — 为每个 PhET 仿真截取真实动画配图
 * 用无头 Chrome 加载本地仿真，截取 800x500 初始化画面作为卡片缩略图。
 * 用法：
 *   node scripts/screenshot-phet.js --limit=5     # 试运行
 *   node scripts/screenshot-phet.js               # 全部
 */
const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const INDEX = path.join(ROOT, 'web', 'phet', 'index.json');
const OUT = path.join(ROOT, 'web', 'phet', 'thumbs');
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = 'http://127.0.0.1:8787';
const items = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
const LIMIT = process.argv.find((a) => a.startsWith('--limit='))
  ? Number(process.argv.find((a) => a.startsWith('--limit=')).split('=')[1]) : 0;
const todo = LIMIT ? items.slice(0, LIMIT) : items;

function shot(item) {
  const name = item.id + '.png';
  const dest = path.join(OUT, name);
  const url = BASE + '/phet/' + item.file;
  const profile = path.join(require('os').tmpdir(), 'phet-shot-' + item.id.replace(/[^a-z0-9]/gi, ''));
  const args = [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    '--virtual-time-budget=10000', '--window-size=800,500',
    '--user-data-dir=' + profile,
    '--screenshot=' + dest,
    url
  ];
  return new Promise((resolve) => {
    execFile(CHROME, args, { timeout: 45000, windowsHide: true }, (err) => {
      let ok = false;
      try {
        if (fs.existsSync(dest)) {
          const size = fs.statSync(dest).size;
          // 真实截图通常 > 15KB；过小多为空白/加载失败
          ok = size > 15000;
        }
      } catch (_) { /* 忽略 */ }
      resolve({ item, ok });
    });
  });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  console.log('=== 截图阶段：共', todo.length, '个 ===');
  let done = 0, failed = 0;
  const CONC = 3; // 并发 3，避免资源竞争导致截图空白
  for (let i = 0; i < todo.length; i += CONC) {
    const batch = todo.slice(i, i + CONC);
    const results = await Promise.all(batch.map(shot));
    results.forEach((r) => {
      if (r.ok) done++;
      else { failed++; console.log('  失败:', r.item.id); }
    });
    if ((i + CONC) % 15 === 0 || i + CONC >= todo.length)
      console.log('  进度', Math.min(i + CONC, todo.length), '/', todo.length, ' 成功', done, ' 失败', failed);
  }
  console.log('截图完成：成功', done, ' 失败', failed);
}

main().catch((e) => { console.error(e); process.exit(1); });
