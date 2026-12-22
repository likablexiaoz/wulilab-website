'use strict';
/*
 * download-phet.js — 下载 PhET HTML5 仿真到本地（自包含单文件）
 * 用法：
 *   node scripts/download-phet.js --probe         # 先探测每个仿真的可用 URL（生成 resolved.json）
 *   node scripts/download-phet.js --download      # 按 resolved.json 并发下载
 *   node scripts/download-phet.js --limit=10      # 限制数量（试运行）
 * 说明：仅下载 HTML5 自包含单文件（约 2-4MB/个），遵守 CC BY-NC 4.0，需官方署名。
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.join(__dirname, '..', '..');
const TMP = path.join(ROOT, '.phet-tmp');
const OUT = path.join(ROOT, 'web', 'phet', 'sims');
const HOST = 'https://phet.colorado.edu';
const manifest = JSON.parse(fs.readFileSync(path.join(TMP, 'manifest.json'), 'utf8'));
const LIMIT = process.argv.find((a) => a.startsWith('--limit='))
  ? Number(process.argv.find((a) => a.startsWith('--limit=')).split('=')[1]) : 0;
const items = LIMIT ? manifest.slice(0, LIMIT) : manifest;

function fetch(url, opts) {
  opts = opts || {};
  return new Promise((resolve, reject) => {
    const headers = { 'User-Agent': 'Mozilla/5.0 (educational local mirror)' };
    if (opts.range) headers.Range = opts.range;
    const req = https.get(url, { headers }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return resolve(fetch(new URL(res.headers.location, url).toString(), opts));
      }
      if (opts.headOnly) { res.resume(); return resolve({ status: res.statusCode, size: Number(res.headers['content-length'] || 0), headers: res.headers }); }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks), headers: res.headers }));
    });
    req.on('error', reject);
    req.setTimeout(30000, () => req.destroy(new Error('timeout')));
  });
}
function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// 候选 URL：latest 路径优先，文件名取 metadata 里的 basename
function candidates(item) {
  const file = item.path; // 如 buoyancy_zh_CN.html
  const names = new Set([item.id]);
  // 项目名 = 原始 downloadUrl 的目录段（从 manifest 的 URL 反推）
  const m = item.downloadUrl.match(/^\/sims\/([^/]+)\//);
  if (m) names.add(m[1]);
  const urls = [];
  names.forEach((n) => urls.push('/sims/html/' + n + '/latest/' + file));
  // 再试英文文件名（有些仿真无中文版）
  const enFile = file.replace(/_zh_CN\.html$/, '_en.html');
  names.forEach((n) => urls.push('/sims/html/' + n + '/latest/' + enFile));
  return urls;
}

async function probeOne(item) {
  for (const u of candidates(item)) {
    try {
      // 服务器用 Chunked 传输，content-length 缺失，改用小范围 GET 取前 8KB 判断
      const r = await fetch(HOST + u, { range: 'bytes=0-8191' });
      if (r.status === 200 || r.status === 206) {
        const head = r.body.toString('utf8', 0, 2000).toLowerCase();
        // 真 HTML5 仿真含 PhET 标记；404 页含 "page not found"
        if (head.indexOf('<!doctype html') >= 0 && head.indexOf('phet') >= 0 &&
            head.indexOf('not found') < 0) {
          return { item, url: u, size: 0 };
        }
      }
    } catch (_) { /* 继续下一个候选 */ }
  }
  return { item, url: null, size: 0 };
}

async function probe() {
  console.log('=== 探测阶段：解析每个仿真的真实 HTML5 URL ===');
  const resolved = [];
  for (let i = 0; i < items.length; i++) {
    const r = await probeOne(items[i]);
    resolved.push({ ...r.item, resolvedUrl: r.url, size: r.size });
    if ((i + 1) % 20 === 0) console.log('  已探测', i + 1, '/', items.length);
  }
  const ok = resolved.filter((x) => x.resolvedUrl).length;
  console.log('探测完成：可下载', ok, '/', resolved.length, ' 失败', resolved.length - ok);
  fs.writeFileSync(path.join(TMP, 'resolved.json'), JSON.stringify(resolved, null, 2), 'utf8');
  const failed = resolved.filter((x) => !x.resolvedUrl).map((x) => x.id);
  if (failed.length) console.log('失败项:', failed.slice(0, 30).join(', '));
}

async function downloadOne(item, idx, total) {
  const file = path.basename(item.resolvedUrl);
  const dest = path.join(OUT, file);
  if (fs.existsSync(dest) && fs.statSync(dest).size > 200000) return { ok: true, cached: true, item };
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetch(HOST + item.resolvedUrl);
      if (r.status === 200 && r.body.length > 200000 &&
          /<html/i.test(r.body.toString('utf8', 0, 500))) {
        fs.writeFileSync(dest, r.body);
        return { ok: true, cached: false, item };
      }
    } catch (_) { /* 重试 */ }
    await sleep(500 * attempt);
  }
  return { ok: false, item };
}

async function download() {
  const resolvedPath = path.join(TMP, 'resolved.json');
  if (!fs.existsSync(resolvedPath)) { console.error('请先运行 --probe'); process.exit(1); }
  const all = JSON.parse(fs.readFileSync(resolvedPath, 'utf8'));
  const list = all.filter((x) => x.resolvedUrl);
  const todo = LIMIT ? list.slice(0, LIMIT) : list;
  fs.mkdirSync(OUT, { recursive: true });
  console.log('=== 下载阶段：共', todo.length, '个 ===');
  let done = 0, failed = 0, bytes = 0;
  const CONC = 6;
  for (let i = 0; i < todo.length; i += CONC) {
    const batch = todo.slice(i, i + CONC);
    const results = await Promise.all(batch.map((x, j) => downloadOne(x, i + j, todo.length)));
    results.forEach((r) => {
      if (r.ok) { done++; if (!r.cached) bytes += r.item.size; }
      else { failed++; console.log('  失败:', r.item.id, r.item.resolvedUrl); }
    });
    if ((i + CONC) % 30 === 0 || i + CONC >= todo.length)
      console.log('  进度', Math.min(i + CONC, todo.length), '/', todo.length, ' 已下载', (bytes / 1048576).toFixed(1) + 'MB');
  }
  console.log('下载完成：成功', done, ' 失败', failed, ' 总计', (bytes / 1048576).toFixed(1) + 'MB');
}

(async () => {
  if (process.argv.includes('--probe')) await probe();
  else if (process.argv.includes('--download')) await download();
  else console.log('用法: --probe | --download [--limit=N]');
})().catch((e) => { console.error(e); process.exit(1); });
