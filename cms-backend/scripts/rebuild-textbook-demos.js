'use strict';
/*
 * 清空旧演示，并按教材目录重建网站演示内容。
 * 用法：node scripts/rebuild-textbook-demos.js [--apply] [--source D:/...]
 * 不带 --apply 时只做预检，不写数据库与文件。
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const db = require('../src/db');
const repo = require('../src/repository');

const DEFAULT_SOURCE = 'D:/01教材配套可视化（ggb950+html106）';
const sourceRoot = (function () {
  const i = process.argv.indexOf('--source');
  return i >= 0 ? process.argv[i + 1] : DEFAULT_SOURCE;
})();
const APPLY = process.argv.includes('--apply');
const WEB = path.join(__dirname, '..', '..', 'web');
const DEMO_DIR = path.join(WEB, 'geogebra', 'demos');

const BOOKS = [
  { dir: '01必修第1册', slug: 'book-bx1', name: '必修一' },
  { dir: '02必修第2册', slug: 'book-bx2', name: '必修二' },
  { dir: '03必修第3册', slug: 'book-bx3', name: '必修三' },
  { dir: '04选择性必修1', slug: 'book-xxbx1', name: '选择性必修一' },
  { dir: '05选择性必修2', slug: 'book-xxbx2', name: '选择性必修二' },
  { dir: '06选择性必修3', slug: 'book-xxbx3', name: '选择性必修三' }
];

function escAttr(s) {
  return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}
function categoryFor(book, chapterDir) {
  const m = String(chapterDir).match(/第\s*(\d+)\s*章/);
  if (!m) return null;
  const parent = db.prepare('SELECT id FROM categories WHERE slug=?').get(book.slug);
  if (!parent) return null;
  const child = db.prepare(
    'SELECT * FROM categories WHERE parent_id=? AND name LIKE ?'
  ).get(parent.id, '第' + Number(m[1]) + '章%');
  return child || null;
}
function walk(dir) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) out.push.apply(out, walk(full));
    else out.push(full);
  }
  return out;
}
function safeId(rel) {
  return 'tb-' + crypto.createHash('sha1').update(rel).digest('hex').slice(0, 16);
}
function ggbWrapper(base64) {
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>html,body{margin:0;height:100%;overflow:hidden}#ggb{width:100%;height:100%}</style>' +
    '<script src="/geogebra/GeoGebra/deployggb.js"></script></head><body><div id="ggb"></div>' +
    '<script>var p={ggbBase64:"' + base64 + '",width:document.documentElement.clientWidth,height:document.documentElement.clientHeight,showToolBar:true,' +
    'showAlgebraInput:true,showMenuBar:true,enableShiftDragZoom:true,appName:"classic"};' +
    'var a=new GGBApplet(p,true);window.addEventListener("load",function(){a.inject("ggb");});' +
    'var lw=p.width,lh=p.height,rt;window.addEventListener("resize",function(){' +
    'var w=document.documentElement.clientWidth,h=document.documentElement.clientHeight;' +
    'if(Math.abs(w-lw)<24&&Math.abs(h-lh)<24)return;clearTimeout(rt);' +
    'rt=setTimeout(function(){location.reload();},260);});</script>' +
    '</body></html>';
}

const problems = [];
const items = [];
const dist = {};

for (const book of BOOKS) {
  const bookDir = path.join(sourceRoot, book.dir);
  if (!fs.existsSync(bookDir)) { problems.push({ file: book.dir, reason: '教材目录不存在' }); continue; }
  for (const full of walk(bookDir)) {
    const ext = path.extname(full).toLowerCase();
    if (ext !== '.ggb' && ext !== '.html' && ext !== '.htm') continue;
    const rel = path.relative(sourceRoot, full).replace(/\\/g, '/');
    const chapterDir = path.relative(bookDir, full).split(/[/\\]/)[0];
    const cat = categoryFor(book, chapterDir);
    if (!cat) { problems.push({ file: rel, reason: '未匹配章节分类：' + chapterDir }); continue; }
    const rawName = path.basename(full, ext);
    const chNum = (String(chapterDir).match(/第\s*(\d+)\s*章/) || [])[1] || '';
    const displayTitle = book.name + '-第' + chNum + '章-' + rawName;
    items.push({
      id: safeId(rel),
      book: book,
      category: cat,
      chapter: chapterDir,
      title: displayTitle,
      type: ext === '.ggb' ? 'GeoGebra' : 'HTML',
      source: full,
      rel: rel
    });
    const key = book.name + ' / ' + cat.name;
    dist[key] = (dist[key] || 0) + 1;
  }
}

console.log('=== 预检报告 ===');
console.log('源文件:', items.length, '异常:', problems.length);
if (problems.length) console.table(problems.slice(0, 30));
console.log('\n=== 分类分布 ===');
Object.keys(dist).forEach((k) => console.log(' ', k, dist[k]));

if (!APPLY) {
  console.log('\n[预检模式] 未清空数据库、未写文件。加 --apply 执行重建。');
  process.exit(0);
}

console.log('\n=== 开始重建 ===');
db.exec('PRAGMA foreign_keys = ON;');
const before = db.prepare('SELECT COUNT(*) c FROM contents').get().c;
db.exec('DELETE FROM contents;');
console.log('已清空旧演示内容:', before, '条（关联课程章节与学习痕迹按外键级联清理）');

if (!fs.existsSync(DEMO_DIR)) fs.mkdirSync(DEMO_DIR, { recursive: true });
for (const f of fs.readdirSync(DEMO_DIR)) {
  const p = path.join(DEMO_DIR, f);
  if (fs.statSync(p).isFile()) fs.unlinkSync(p);
}

let created = 0;
const courseRows = db.prepare('SELECT id FROM courses ORDER BY id').all();
for (const item of items) {
  const target = path.join(DEMO_DIR, item.id + '.html');
  if (item.type === 'GeoGebra') {
    const b64 = fs.readFileSync(item.source).toString('base64');
    fs.writeFileSync(target, ggbWrapper(b64), 'utf8');
  } else {
    fs.copyFileSync(item.source, target);
  }
  const content = repo.createContent({
    title: item.title,
    body: '教材：' + item.book.dir + '\n章节：' + item.chapter + '\n原始文件：' +
      path.basename(item.source) + '\n类型：' + item.type,
    summary: item.book.name + ' · ' + item.chapter + ' · ' + item.type,
    category_id: item.category.id,
    status: 'published',
    published_at: new Date().toISOString(),
    author: '教材配套可视化',
    tags: ['物理', item.book.name, item.chapter, item.type],
    render_mode: 'html',
    html_code: '<iframe src="/geogebra/demos/' + item.id + '.html" title="' +
      escAttr(item.title) + '" style="width:100%;height:100%;min-height:72vh;border:0" allowfullscreen></iframe>'
  });
  const bookIndex = BOOKS.findIndex((b) => b.dir === item.book.dir);
  const course = courseRows[bookIndex];
  if (course) {
    db.prepare('INSERT OR IGNORE INTO course_items(course_id, content_id, sort_order) VALUES (?,?,?)')
      .run(course.id, content.id, created);
  }
  created++;
}
console.log('导入完成:', created, '条');
console.log('当前内容总数:', db.prepare('SELECT COUNT(*) c FROM contents').get().c);
console.log('当前课程关联:', db.prepare('SELECT COUNT(*) c FROM course_items').get().c);
