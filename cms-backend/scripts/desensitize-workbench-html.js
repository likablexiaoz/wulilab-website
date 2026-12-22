'use strict';
/*
 * desensitize-workbench-html.js
 * 基于「班主任智慧工作台」正式版 v2.5 单文件 HTML，生成功能完整但数据脱敏的版本。
 *
 * 脱敏范围：
 *   - window.__CLASS_DATA__：学生姓名 / 考号 / 学号 / 学校 / 班级
 *   - window.__GOLDEN__：期末派生与缺考名单中的姓名、sha256
 *   - 全文裸出现的真实姓名、学校名、考号
 *   - 重新计算 __DATA_SHA256__ 并同步 __GOLDEN__.sha256，保持内部一致
 * 保留：全部应用逻辑、UI、图表、成绩数值、5 场考试、座位等 24 个模块功能。
 *
 * 用法：node scripts/desensitize-workbench-html.js
 * 输出：cms-backend/web-assets/班主任智慧工作台_脱敏版.html
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..', '..');
const SRC = path.join(ROOT, '.migration-tmp', '01_工作台应用', '班主任智慧工作台.html');
const DATA_JSON = path.join(ROOT, '.migration-tmp', '02_主数据', 'students_data.json');
const OUT_DIR = path.join(__dirname, '..', 'web-assets');
const OUT = path.join(OUT_DIR, '班主任智慧工作台_脱敏版.html');

const html = fs.readFileSync(SRC, 'utf8');
const seed = JSON.parse(fs.readFileSync(DATA_JSON, 'utf8'));

// ---------- 建立脱敏映射（与数据库合并一致的编号规则）----------
const anonMap = new Map();   // 真实姓名 -> 学生NNNN
const sidMap = new Map();    // 考号 -> ANON-NNNN
(seed['学生'] || []).forEach((s, i) => {
  const n = String(i + 1).padStart(4, '0');
  if (s['姓名']) anonMap.set(String(s['姓名']).trim(), '学生' + n);
  if (s['考号']) sidMap.set(String(s['考号']).trim(), 'ANON-' + n);
});
// 异体字别名，保证全文替换不漏
const aliases = { '夏翀羽': '夏翀宇', '胡浩然': '胡皓然', '李妍宣': '李妍萱', '谢依航': '谢依杭' };
Object.keys(aliases).forEach((a) => {
  if (anonMap.has(aliases[a]) && !anonMap.has(a)) anonMap.set(a, anonMap.get(aliases[a]));
});
const names = Array.from(anonMap.keys()).sort((a, b) => b.length - a.length);
const SCHOOL_REAL = seed['学校'] || '蕲春县第一高级中学';
const CLASS_REAL = seed['班级'] || '高二年级20班';
const SCHOOL_ANON = '示例中学';
const CLASS_ANON = '高二示例班';
// 正文里还使用了简称，需一并替换（标题、顶栏、地点字段等）
const SCHOOL_SHORT = '蕲春一中';
const CLASS_SHORT = '高二20班';

function scrubText(text) {
  let s = String(text == null ? '' : text);
  names.forEach((n) => { if (n) s = s.split(n).join(anonMap.get(n)); });
  // 9 位考号 -> 匿名（用映射优先，兜底正则）
  // 用负向数字断言而非 \b：源码里假考号紧跟在字面 \t 的字母 t 后，\b 不生效
  s = s.replace(/(?<!\d)\d{9}(?!\d)/g, (m) => sidMap.get(m) || 'ANON-0000');
  s = s.split(SCHOOL_REAL).join(SCHOOL_ANON);
  s = s.split(SCHOOL_SHORT).join(SCHOOL_ANON);
  s = s.split(CLASS_REAL).join(CLASS_ANON);
  s = s.split(CLASS_SHORT).join(CLASS_ANON);
  s = s.replace(/1[3-9]\d{9}/g, '手机号已脱敏');
  return s;
}

// ---------- 定位并替换内嵌数据段 ----------
function extractAssign(key, src) {
  const re = new RegExp('window\\.' + key + '\\s*=\\s*(\\{[\\s\\S]*?\\});');
  const m = src.match(re);
  if (!m) throw new Error('未找到 ' + key + ' 赋值');
  return { full: m[0], json: m[1], start: m.index };
}

const cd = extractAssign('__CLASS_DATA__', html);
const classData = JSON.parse(cd.json);
classData['学校'] = SCHOOL_ANON;
classData['班级'] = CLASS_ANON;
(classData['学生'] || []).forEach((s) => {
  if (s['姓名']) s['姓名'] = anonMap.get(String(s['姓名']).trim()) || s['姓名'];
  if (s['考号']) s['考号'] = sidMap.get(String(s['考号']).trim()) || 'ANON-0000';
  if (s['学号']) s['学号'] = s['考号'] ? '-' + s['考号'] : '';
  if (s['备注']) s['备注'] = scrubText(s['备注']);
});
const newClassJson = JSON.stringify(classData);

const gd = extractAssign('__GOLDEN__', html);
const golden = JSON.parse(gd.json);
// 派生名单与缺考名单中的姓名替换
function scrubNamesIn(obj) {
  if (Array.isArray(obj)) return obj.map(scrubNamesIn);
  if (obj && typeof obj === 'object') {
    const o = {};
    Object.keys(obj).forEach((k) => { o[k] = scrubNamesIn(obj[k]); });
    return o;
  }
  if (typeof obj === 'string') return scrubText(obj);
  return obj;
}
const goldenClean = scrubNamesIn(golden);

// 重新计算数据指纹（原规则：紧凑 JSON 的 sha256）。脱敏后同步两个位置。
const dataSha = crypto.createHash('sha256').update(newClassJson).digest('hex');
const goldenWithSha = Object.assign({}, goldenClean, { sha256: dataSha });
const newGoldenJson = JSON.stringify(goldenWithSha);

// ---------- 写回 HTML ----------
let out = html;
out = out.replace(cd.full, 'window.__CLASS_DATA__ = ' + newClassJson + ';');
// GOLDEN 段在 CLASS_DATA 之后，位置已变，重新按新内容定位
const gd2 = extractAssign('__GOLDEN__', out);
out = out.replace(gd2.full, 'window.__GOLDEN__ = ' + newGoldenJson + ';');
// 顶层指纹变量
out = out.replace(/window\.__DATA_SHA256__\s*=\s*"[^"]*"/, 'window.__DATA_SHA256__ = "' + dataSha + '"');
// 正文中残留的真实姓名 / 学校 / 班级 / 考号（-title、提示语等）
out = scrubText(out);
// 上面全局替换可能已再次改动 JSON 中的值，重新同步指纹以保持一致
const cd3 = extractAssign('__CLASS_DATA__', out);
const finalSha = crypto.createHash('sha256').update(cd3.json).digest('hex');
out = out.replace(/window\.__DATA_SHA256__\s*=\s*"[^"]*"/, 'window.__DATA_SHA256__ = "' + finalSha + '"');
const gd3 = extractAssign('__GOLDEN__', out);
const g3 = JSON.parse(gd3.json);
g3['sha256'] = finalSha;
out = out.replace(gd3.full, 'window.__GOLDEN__ = ' + JSON.stringify(g3) + ';');

// ---------- 脱敏自检 ----------
const leaks = [];
names.forEach((n) => { if (n && out.includes(n)) leaks.push('姓名:' + n); });
if (out.includes(SCHOOL_REAL)) leaks.push('学校:' + SCHOOL_REAL);
if (out.includes(SCHOOL_SHORT)) leaks.push('学校简称:' + SCHOOL_SHORT);
if (out.includes(CLASS_REAL)) leaks.push('班级:' + CLASS_REAL);
if (out.includes(CLASS_SHORT)) leaks.push('班级简称:' + CLASS_SHORT);
if (/(?<!\d)\d{9}(?!\d)/.test(out)) leaks.push('9位考号');
console.log('\n== 脱敏报告 ==');
console.log('源:', path.basename(SRC));
console.log('映射学生:', anonMap.size, '名');
console.log('指纹(重算):', finalSha.slice(0, 16) + '…');
console.log('脱敏自检:', leaks.length ? '失败 -> ' + leaks.slice(0, 10).join(', ') : '通过');
if (leaks.length) { console.error('存在未脱敏内容，终止输出。'); process.exit(1); }

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, out, 'utf8');
console.log('输出:', OUT);
console.log('大小:', Buffer.byteLength(out, 'utf8'), '字节（源', Buffer.byteLength(html, 'utf8'), '字节）');
