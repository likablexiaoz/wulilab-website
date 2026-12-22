'use strict';
/*
 * assets.js — 零依赖动画资源资产模块
 * 职责：base64 解码、ZIP 解压（内置 zlib）、安全校验、写入隔离目录、入口文件发现。
 * 安全：ZipSlip 防护、扩展名白名单、体积/数量上限、目录隔离。
 */
const fs = require('fs');
const path = require('path');
const zlib = require('node:zlib');
const config = require('./config');

const LIMIT = config.assets;
const ASSET_ROOT = LIMIT.dir;

// 自定义错误，带业务语义
class AssetError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function ensureRoot() {
  fs.mkdirSync(ASSET_ROOT, { recursive: true });
}

// ---------- 安全校验 ----------
function checkName(rawName) {
  if (typeof rawName !== 'string' || !rawName.length) throw new AssetError('BAD_NAME', '条目名为空');
  // 目录条目（以 / 或 \ 结尾）必须在清理路径前识别，否则末尾斜杠被过滤后会变成普通文件名
  if (/\/$/.test(rawName) || /\\$/.test(rawName)) return null;
  // 统一反斜杠为正斜杠后再判定，堵住 Windows 分隔符绕过
  const name = rawName.replace(/\\/g, '/');
  if (name.startsWith('/') || /^[a-zA-Z]:/.test(name)) throw new AssetError('ABS_PATH', '拒绝绝对路径');
  const parts = name.split('/');
  if (parts.some(function (p) { return p === '..'; })) throw new AssetError('ZIP_SLIP', '拒绝目录穿越（..）');
  // 移除 ./ 前缀
  const clean = parts.filter(function (p) { return p !== '.' && p !== ''; }).join('/');
  if (!clean) throw new AssetError('BAD_NAME', '无效条目路径');
  return clean;
}

// 返回危险扩展名（需跳过），否则返回 null。未知扩展名放行。
function dangerousExt(name) {
  const base = path.basename(name).toLowerCase();
  // 提取所有扩展名片段：evil.php.png -> ['.php','.png']，防双重扩展名绕过
  const segments = base.split('.').slice(1).map(function (s) { return '.' + s; });
  // 仅拦截黑名单中的危险类型（可执行/服务端脚本/配置）
  return segments.find(function (s) { return LIMIT.deniedExt.indexOf(s) >= 0; }) || null;
}

// ---------- base64 ----------
function decodeBase64(b64) {
  if (typeof b64 !== 'string' || !b64.trim()) throw new AssetError('BAD_BASE64', '文件内容为空');
  // 支持 data:...;base64,xxx 形式
  const comma = b64.indexOf(',');
  const pure = b64.slice(0, 12).indexOf('data:') === 0 && comma >= 0 ? b64.slice(comma + 1) : b64;
  let buf;
  try { buf = Buffer.from(pure, 'base64'); }
  catch (_) { throw new AssetError('BAD_BASE64', 'base64 解码失败'); }
  if (!buf.length) throw new AssetError('BAD_BASE64', '文件内容为空');
  if (buf.length > LIMIT.maxZipBytes) throw new AssetError('TOO_LARGE', '压缩包超过 ' + Math.round(LIMIT.maxZipBytes / 1048576) + 'MB 上限');
  return buf;
}

// ---------- ZIP 解析（基于 central directory） ----------
function findEOCD(buf) {
  // EOCD 签名 0x06054b50，从尾部向前最多搜 66KB
  const min = Math.max(0, buf.length - 65557);
  for (let i = buf.length - 22; i >= min; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) return i;
  }
  throw new AssetError('BAD_ZIP', '不是有效的 ZIP 文件（未找到 EOCD）');
}

function parseEntries(buf) {
  const eocd = findEOCD(buf);
  const total = buf.readUInt16LE(eocd + 10);
  let off = buf.readUInt32LE(eocd + 16); // central directory 起始偏移
  const entries = [];
  for (let i = 0; i < total; i++) {
    if (buf.readUInt32LE(off) !== 0x02014b50) throw new AssetError('BAD_ZIP', '中央目录项损坏');
    const method = buf.readUInt16LE(off + 10);
    const compSize = buf.readUInt32LE(off + 20);
    const uncompSize = buf.readUInt32LE(off + 24);
    const nameLen = buf.readUInt16LE(off + 28);
    const extraLen = buf.readUInt16LE(off + 30);
    const commentLen = buf.readUInt16LE(off + 32);
    const localOff = buf.readUInt32LE(off + 42);
    const rawName = buf.toString('utf8', off + 46, off + 46 + nameLen);
    entries.push({ method, compSize, uncompSize, rawName, localOff });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

function extractOne(buf, entry) {
  // 定位 local header 取真实数据起点
  const lo = entry.localOff;
  if (buf.readUInt32LE(lo) !== 0x04034b50) throw new AssetError('BAD_ZIP', '本地文件头损坏');
  const nameLen = buf.readUInt16LE(lo + 26);
  const extraLen = buf.readUInt16LE(lo + 28);
  const dataStart = lo + 30 + nameLen + extraLen;
  const comp = buf.subarray(dataStart, dataStart + entry.compSize);
  if (entry.method === 0) return comp;
  if (entry.method === 8) {
    try { return zlib.inflateRawSync(comp); }
    catch (_) { throw new AssetError('BAD_ZIP', '解压失败：' + entry.rawName); }
  }
  throw new AssetError('BAD_METHOD', '不支持的压缩方式：' + entry.method);
}

// ---------- 主入口：解压到隔离目录 ----------
function extractZip(b64, contentId) {
  const buf = decodeBase64(b64);
  const entries = parseEntries(buf);
  if (entries.length > LIMIT.maxFiles) throw new AssetError('TOO_MANY_FILES', '文件数超过 ' + LIMIT.maxFiles + ' 上限');

  let total = 0;
  const plan = [];
  const skipped = [];   // 被安全策略跳过的危险文件
  entries.forEach(function (e) {
    const name = checkName(e.rawName);
    if (name === null || name.endsWith('/')) return; // 目录条目跳过
    // 危险文件（php/exe 等）不落盘，仅记录并跳过，不阻断整个包
    const bad = dangerousExt(name);
    if (bad) { skipped.push({ name: name, reason: bad }); return; }
    if (e.uncompSize > LIMIT.maxFileBytes) throw new AssetError('TOO_LARGE', '单文件超过 8MB：' + name);
    total += e.uncompSize;
    if (total > LIMIT.maxTotalBytes) throw new AssetError('TOO_LARGE', '解压后总量超过 30MB 上限');
    plan.push({ name: name, entry: e });
  });
  if (!plan.length) throw new AssetError('NO_FILES', '压缩包内没有可解压的安全文件（危险文件已被跳过）');

  const dirName = 'c' + Number(contentId);
  const target = path.join(ASSET_ROOT, dirName);
  // 目录必须在 ASSET_ROOT 之内
  if (!target.startsWith(ASSET_ROOT)) throw new AssetError('BAD_PATH', '目标目录越界');

  // 先解压到临时目录，全部成功后再替换，避免半包残留
  ensureRoot();
  const tmp = path.join(ASSET_ROOT, '_tmp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8));
  fs.mkdirSync(tmp, { recursive: true });
  try {
    let written = 0;
    plan.forEach(function (p) {
      const dest = path.join(tmp, p.name);
      if (!dest.startsWith(tmp)) throw new AssetError('BAD_PATH', '写入路径越界');
      const data = extractOne(buf, p.entry);
      // 中央目录里的大小可伪造，解压后必须二次校验，防止 ZIP 炸弹
      if (data.length > LIMIT.maxFileBytes) throw new AssetError('TOO_LARGE', '单文件超过 8MB：' + p.name);
      written += data.length;
      if (written > LIMIT.maxTotalBytes) throw new AssetError('TOO_LARGE', '解压后总量超过 30MB 上限');
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
    });
    // 替换旧目录
    if (fs.existsSync(target)) fs.rmSync(target, { recursive: true, force: true });
    fs.renameSync(tmp, target);
  } catch (e) {
    if (fs.existsSync(tmp)) fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }

  const htmlFiles = plan.filter(function (p) { return /\.html?$/i.test(p.name); }).map(function (p) { return p.name; });
  return {
    asset_dir: dirName,
    files: plan.map(function (p) { return p.name; }),
    html_entries: htmlFiles,
    skipped: skipped
  };
}

// 写入单文件 HTML（方式 A 可选：也可存文件，这里提供能力）
function writeHtml(contentId, html) {
  if (typeof html !== 'string' || !html.trim()) throw new AssetError('BAD_HTML', 'HTML 内容为空');
  const buf = Buffer.from(html, 'utf8');
  if (buf.length > LIMIT.maxFileBytes) throw new AssetError('TOO_LARGE', 'HTML 超过 8MB 上限');
  const dirName = 'c' + Number(contentId);
  const target = path.join(ASSET_ROOT, dirName);
  ensureRoot();
  if (!target.startsWith(ASSET_ROOT)) throw new AssetError('BAD_PATH', '目标目录越界');
  fs.mkdirSync(target, { recursive: true });
  const file = path.join(target, 'index.html');
  fs.writeFileSync(file, buf);
  return { asset_dir: dirName, entry_file: 'index.html', html_entries: ['index.html'] };
}

function removeAssets(contentId) {
  const target = path.join(ASSET_ROOT, 'c' + Number(contentId));
  if (fs.existsSync(target) && target.startsWith(ASSET_ROOT)) {
    fs.rmSync(target, { recursive: true, force: true });
    return true;
  }
  return false;
}

function listAssets(contentId) {
  const target = path.join(ASSET_ROOT, 'c' + Number(contentId));
  if (!fs.existsSync(target)) return [];
  const out = [];
  (function walk(dir, prefix) {
    fs.readdirSync(dir, { withFileTypes: true }).forEach(function (ent) {
      const rel = prefix ? prefix + '/' + ent.name : ent.name;
      if (ent.isDirectory()) walk(path.join(dir, ent.name), rel);
      else out.push(rel);
    });
  })(target, '');
  return out;
}

module.exports = { AssetError, extractZip, writeHtml, removeAssets, listAssets, ASSET_ROOT };
