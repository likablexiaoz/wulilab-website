'use strict';
/*
 * 批量导入 GeoGebra 章资源包（用户提供的 27 个 HTML）。
 * 流程：预检格式 → 识别分类 → 检测重复 → 复制资源到 web/geogebra/ → 写入 CMS 内容记录。
 * 异常项跳过并记录原因，不影响其它资源。
 * 运行：node scripts/import-geogebra-chapters.js [--apply]
 *   不带 --apply 时只做预检并输出报告，不写文件与数据库。
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');
const repo = require('../src/repository');

const LEGACY_SRC_DIR = 'E:/A教学/教学目录/数字化教学材料/html版本';
const WEB_GEO = path.join(__dirname, '..', '..', 'web', 'geogebra');
// 服务器上没有用户本地源目录时，直接使用随包发布的 web/geogebra/<slug>.html
function sourcePath(item) {
  const legacy = path.join(LEGACY_SRC_DIR, item.file);
  if (fs.existsSync(legacy)) return legacy;
  return path.join(WEB_GEO, item.slug + '.html');
}
const BOOTSTRAP_RE = /<script id="geobox-bootstrap" type="application\/json">([\s\S]*?)<\/script>/;
const APPLY = process.argv.includes('--apply');

// 文件名 → 分类 slug（与图片目录的章一一对应）
const FILE_TO_SLUG = {
  '必修1-1': 'bx1-ch1', '必修1-2': 'bx1-ch2', '必修1-3': 'bx1-ch3', '必修1-4': 'bx1-ch4',
  '必修2-5': 'bx2-ch5', '必修2-6': 'bx2-ch6', '必修2-7': 'bx2-ch7', '必修2-8': 'bx2-ch8',
  '必修3-9': 'bx3-ch9', '必修3-10': 'bx3-ch10', '必修3-11': 'bx3-ch11',
  '必修3-12': 'bx3-ch12', '必修3-13': 'bx3-ch13',
  '选修1-1': 'xxbx1-ch1', '选修1-2': 'xxbx1-ch2', '选修1-3': 'xxbx1-ch3', '选修1-4': 'xxbx1-ch4',
  '选修2-1': 'xxbx2-ch1', '选修2-2': 'xxbx2-ch2', '选修2-3': 'xxbx2-ch3',
  '选修2-4': 'xxbx2-ch4', '选修2-5': 'xxbx2-ch5',
  '选修3-1': 'xxbx3-ch1', '选修3-2': 'xxbx3-ch2', '选修3-3': 'xxbx3-ch3',
  '选修3-4': 'xxbx3-ch4', '选修3-5': 'xxbx3-ch5'
};

const problems = [];
const successes = [];
const skipped = [];
const dist = {};

const CN_NUM = ['零','一','二','三','四','五','六','七','八','九','十','十一','十二','十三'];
const BOOK_SHORT = {
  '01必修第1册': '必修一', '02必修第2册': '必修二', '03必修第3册': '必修三',
  '04选择性必修1': '选择性必修一', '05选择性必修2': '选择性必修二', '06选择性必修3': '选择性必修三'
};
function bookShortOf(cat) {
  if (!cat.parent_id) return cat.name;
  const book = db.prepare('SELECT name FROM categories WHERE id=?').get(cat.parent_id);
  return book ? (BOOK_SHORT[book.name] || book.name) : cat.name;
}
function displayTitleOf(cat) {
  const book = bookShortOf(cat);
  const m = String(cat.name).match(/^第(\d+)章\s*(.*)$/);
  return m ? book + '-第' + CN_NUM[Number(m[1])] + '章-' + m[2].trim() : cat.name;
}

function addProblem(file, reason) { problems.push({ file, reason }); }

// 从 bootstrap 提取动画清单与元信息
function inspectFile(fullPath) {
  const raw = fs.readFileSync(fullPath, 'utf8');
  const m = raw.match(BOOTSTRAP_RE);
  if (!m) throw new Error('缺少 geobox-bootstrap 配置');
  let boot;
  try { boot = JSON.parse(m[1]); }
  catch (e) { throw new Error('bootstrap JSON 解析失败：' + e.message); }
  if (!Array.isArray(boot.pages) || !boot.pages.length) throw new Error('bootstrap 无 pages');
  const animations = boot.pages
    .filter(function (p) { return p.type === 'ggb' && typeof p.contentBase64 === 'string' && p.contentBase64.length; })
    .map(function (p) { return p.title || '(未命名)'; });
  if (!animations.length) throw new Error('没有任何 ggb 动画页面');
  return {
    pages: boot.pages.length,
    animations: animations,
    fileType: boot.fileType || '',
    version: boot.versionText || ''
  };
}

// 预检全部目标文件
const files = Object.keys(FILE_TO_SLUG).map(function (key) {
  return { key, slug: FILE_TO_SLUG[key], file: key + '.html', full: '' };
});

files.forEach(function (item) {
  item.full = sourcePath(item);
  if (!fs.existsSync(item.full)) { addProblem(item.file, '源文件不存在'); return; }
  const cat = db.prepare('SELECT * FROM categories WHERE slug=?').get(item.slug);
  if (!cat) { addProblem(item.file, '未找到对应分类：' + item.slug); return; }
  let info;
  try { info = inspectFile(item.full); }
  catch (e) { addProblem(item.file, e.message); return; }
  item.cat = cat;
  item.info = info;
  const dup = db.prepare('SELECT id,title FROM contents WHERE title=?').get(displayTitleOf(cat));
  if (dup) { skipped.push({ file: item.file, reason: '已存在同名内容 #' + dup.id + '，跳过' }); return; }
  successes.push(item);
  dist[cat.name] = (dist[cat.name] || 0) + 1;
});

console.log('=== 预检报告 ===');
console.log('目标文件:', files.length, '可导入:', successes.length, '跳过:', skipped.length, '异常:', problems.length);
if (problems.length) console.table(problems);
if (skipped.length) console.table(skipped);

if (!APPLY) {
  console.log('\n[预检模式] 未写文件与数据库。加 --apply 执行导入。');
  console.log('\n=== 分类分布（预检）===');
  Object.keys(dist).forEach(function (k) { console.log(' ', k, dist[k]); });
  process.exit(0);
}

// 执行导入
if (!fs.existsSync(WEB_GEO)) fs.mkdirSync(WEB_GEO, { recursive: true });
let imported = 0;
successes.forEach(function (item) {
  const target = path.join(WEB_GEO, item.slug + '.html');
  if (path.resolve(item.full) !== path.resolve(target)) fs.copyFileSync(item.full, target);
  // 册次标签与展示标题统一由章分类父级推导
  const bookTag = bookShortOf(item.cat);
  const displayTitle = displayTitleOf(item.cat);
  const animList = item.info.animations.map(function (t, i) { return (i + 1) + '. ' + t; }).join('\n');
  const body = '本章 GeoGebra 动画资源包，共 ' + item.info.animations.length + ' 个动画。\n\n' + animList;
  const htmlCode = '<iframe src="/geogebra/' + item.slug + '.html" title="' +
    item.cat.name.replace(/"/g, '&quot;') + '" style="width:100%;height:100%;min-height:70vh;border:0" allowfullscreen></iframe>';
  const payload = {
    title: displayTitle,
    body: body,
    summary: 'GeoGebra 动画 ' + item.info.animations.length + ' 个 · ' + item.file,
    category_id: item.cat.id,
    status: 'published',
    tags: ['物理', 'GeoGebra', bookTag, item.key, item.cat.name],
    render_mode: 'html',
    html_code: htmlCode
  };
  const created = repo.createContent(payload);
  item.createdId = created.id;
  imported++;
  console.log('导入', item.file, '-> #' + created.id, item.cat.name, '(' + item.info.animations.length + ' 动画)');
});

console.log('\n=== 导入结果汇总 ===');
console.log('成功数量:', imported);
console.log('失败项:', problems.length + skipped.length);
if (problems.length) console.table(problems);
if (skipped.length) console.table(skipped);
console.log('\n=== 分类分布 ===');
Object.keys(dist).forEach(function (k) { console.log(' ', k, dist[k]); });
