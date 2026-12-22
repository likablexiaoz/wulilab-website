'use strict';
// 动画资源双通道端到端测试：node test/assets.test.js
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const fs = require('fs');
const path = require('path');
const zlib = require('node:zlib');

const { authHeaders } = require('./_auth');
async function call(method, p, body) {
  const opt = { method, headers: await authHeaders() };
  if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  const res = await fetch(BASE + p, opt);
  let j; try { j = await res.json(); } catch (_) { j = { code: -1, message: 'non-json' }; }
  return { http: res.status, ...j };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

// 纯 JS 构造 ZIP（stored 方式，无需 python）
function makeZip(entries) {
  const chunks = []; let offset = 0;
  const central = [];
  entries.forEach(function (e) {
    const nameBuf = Buffer.from(e.name, 'utf8');
    const data = Buffer.from(e.data, 'utf8');
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 8); local.writeUInt16LE(0, 10); local.writeUInt16LE(0, 12);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26); local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, data);
    const cen = Buffer.alloc(46);
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6);
    cen.writeUInt16LE(0, 10); cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0, 14);
    cen.writeUInt32LE(data.length, 20); cen.writeUInt32LE(data.length, 24);
    cen.writeUInt16LE(nameBuf.length, 28); cen.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([cen, nameBuf]));
    offset += local.length + nameBuf.length + data.length;
  });
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8); eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12); eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, centralBuf, eocd]).toString('base64');
}

(async () => {
  console.log('\n== 动画资源双通道端到端测试 ==');
  const ids = [];

  // 1. HTML 模式
  const c1 = await call('POST', '/api/contents', { title: 'HTML模式测试', body: 'x', status: 'published' });
  const id1 = c1.data.id; ids.push(id1);
  const html = '<!DOCTYPE html><html><body><h1>物理动画 HTML</h1></body></html>';
  const upd = await call('PUT', '/api/contents/' + id1, { render_mode: 'html', html_code: html });
  check('HTML 模式写入', upd.code === 0 && upd.data.render_mode === 'html');
  const got = await call('GET', '/api/contents/' + id1);
  check('HTML 代码读回', got.data.html_code === html);

  // 2. ZIP 上传成功
  const c2 = await call('POST', '/api/contents', { title: 'ZIP模式测试', body: 'x', status: 'published' });
  const id2 = c2.data.id; ids.push(id2);
  const zip = makeZip([
    { name: 'index.html', data: '<html><body>包内动画</body></html>' },
    { name: 'js/main.js', data: 'console.log(1)' }
  ]);
  const up = await call('POST', '/api/assets/upload', { content_id: id2, zip_base64: zip });
  check('ZIP 上传解压', up.code === 0 && up.data.entry_file === 'index.html');
  const detail2 = await call('GET', '/api/contents/' + id2);
  check('内容标记 package', detail2.data.render_mode === 'package' && !!detail2.data.asset_dir);
  const pv = await fetch(BASE + up.data.preview_url);
  const pvText = await pv.text();
  check('预览 URL 可访问', pv.status === 200 && pvText.includes('包内动画'));

  // 3. 安全边界
  const c3 = await call('POST', '/api/contents', { title: '安全测试', body: 'x' });
  const id3 = c3.data.id; ids.push(id3);
  const slip = await call('POST', '/api/assets/upload', { content_id: id3, zip_base64: makeZip([{ name: '../../evil.html', data: 'x' }]) });
  check('ZipSlip 拒绝', slip.code === 1002, JSON.stringify(slip));
  const ext = await call('POST', '/api/assets/upload', { content_id: id3, zip_base64: makeZip([{ name: 'a.html', data: 'x' }, { name: 'b.php', data: 'x' }]) });
  // 新行为：危险文件跳过而非整包拒绝，其余文件正常解压
  check('危险文件跳过而非整包拒绝', ext.code === 0 && ext.data.skipped && ext.data.skipped.some(s => s.name === 'b.php') && !ext.data.files.includes('b.php'), JSON.stringify(ext.data));
  const abs = await call('POST', '/api/assets/upload', { content_id: id3, zip_base64: makeZip([{ name: '/etc/evil.html', data: 'x' }]) });
  check('绝对路径拒绝', abs.code === 1002);
  const big = await call('POST', '/api/assets/upload', { content_id: id3, zip_base64: Buffer.alloc(13 * 1024 * 1024).toString('base64') });
  // 入口层(readJson 2MB)或模块层(12MB)拒绝都可接受，关键是没被接收
  check('体积上限拒绝', big.code === 1001 || big.code === 1002, JSON.stringify(big));

  // 4. render_mode 校验
  const badMode = await call('PUT', '/api/contents/' + id1, { render_mode: 'evil' });
  check('渲染模式校验', badMode.code === 1002);

  // 5. 清理资源
  for (const id of ids) {
    await call('DELETE', '/api/assets?content_id=' + id, { content_id: id });
    await call('DELETE', '/api/contents/' + id);
  }
  const left = await call('GET', '/api/contents?pageSize=100');
  check('测试数据已清理', !left.data.list.some((c) => ids.indexOf(c.id) >= 0));

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
