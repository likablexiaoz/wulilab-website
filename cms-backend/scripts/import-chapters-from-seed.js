'use strict';
/*
 * import-chapters-from-seed.js — 从 php-site/seed/chapters.json 恢复逐动画内容
 * 用于线上误导入章节级内容后，恢复为 1079 个独立动画条目及其课程关联。
 * 用法：node scripts/import-chapters-from-seed.js
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');

const ROOT = path.join(__dirname, '..', '..');
const chapters = JSON.parse(fs.readFileSync(path.join(ROOT, 'php-site/seed/chapters.json'), 'utf8'));
const courses = JSON.parse(fs.readFileSync(path.join(ROOT, 'php-site/seed/courses.json'), 'utf8'));
const ts = new Date().toISOString();

function chapterNo(name) {
  const m = String(name || '').match(/第\s*(\d+)\s*章/);
  return m ? Number(m[1]) : 0;
}
function escAttr(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

let ok = 0, miss = 0;
db.exec('PRAGMA foreign_keys = ON;');
db.exec('DELETE FROM contents;');

const insert = db.prepare(`
  INSERT INTO contents
    (id,title,body,summary,category_id,status,review_status,published_at,author,cover,tags,
     render_mode,html_code,asset_dir,entry_file,difficulty,knowledge_points,classroom_tips,book,chapter,
     created_at,updated_at)
  VALUES (?,?,?,?,?,'published','approved',?,?,?,?, 'html',?,'','','medium','[]','',?,?,?,?)
`);

chapters.forEach(function (c) {
  const cat = db.prepare('SELECT id FROM categories WHERE slug=?').get(c.book_slug ? c.category_slug : c.category_slug);
  if (!cat) { miss++; console.log('  MISS 分类不存在：' + c.category_slug); return; }
  const file = '/geogebra/' + String(c.file || '').replace(/^\/+/, '');
  const html = '<iframe src="' + escAttr(file) + '" title="' + escAttr(c.title) +
    '" style="width:100%;height:100%;min-height:72vh;border:0" allowfullscreen></iframe>';
  insert.run(c.id, c.title, c.body || '', c.summary || '', cat.id, ts, '教材配套可视化', '',
    JSON.stringify(c.tags || []), html, c.book_name || '', chapterNo(c.category_name), ts, ts);
  ok++;
});

// 课程章节关联：按 seed 中的原始 content id 恢复
db.exec('DELETE FROM course_items;');
const courseItem = db.prepare('INSERT OR IGNORE INTO course_items(course_id,content_id,sort_order) VALUES (?,?,?)');
courses.forEach(function (c) {
  (c.items || []).forEach(function (cid, i) { courseItem.run(c.id, cid, i); });
});

console.log('恢复逐动画内容:', ok, '跳过:', miss);
console.log('当前内容总数:', db.prepare('SELECT COUNT(*) c FROM contents').get().c);
console.log('当前课程关联:', db.prepare('SELECT COUNT(*) c FROM course_items').get().c);
if (miss) process.exitCode = 1;
