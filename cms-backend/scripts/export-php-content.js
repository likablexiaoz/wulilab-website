'use strict';
/*
 * export-php-content.js — 把 Node 版内容导出为 PHP 版可导入的 JSON 种子
 * 运行：node scripts/export-php-content.js
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');

const OUT_DIR = path.join(__dirname, '..', '..', 'php-site', 'seed');
const DEMOS_PATH = path.join(__dirname, '..', '..', 'physics-demo', 'js', 'demos.js');

function chapterFile(html) {
  const m = String(html || '').match(/\/geogebra\/([^"']+\.html)/i);
  return m ? m[1] : '';
}

const chapters = db.prepare(`
  SELECT c.id,c.title,c.summary,c.body,c.tags,cat.name cat_name,cat.slug cat_slug,
         b.name book_name,b.slug book_slug,b.sort_order book_order,cat.sort_order cat_order,
         c.html_code
  FROM contents c
  JOIN categories cat ON cat.id=c.category_id
  JOIN categories b ON b.id=cat.parent_id
  ORDER BY b.sort_order, cat.sort_order, c.id
`).all().map(function (r) {
  return {
    id: r.id, title: r.title, summary: r.summary, body: r.summary || r.body || '',
    book_name: r.book_name, book_slug: r.book_slug,
    category_name: r.cat_name, category_slug: r.cat_slug,
    file: chapterFile(r.html_code), tags: JSON.parse(r.tags || '[]'),
    sort_order: r.book_order * 100 + r.cat_order
  };
});

const questionDemos = db.prepare('SELECT * FROM question_demos ORDER BY sort_order,id').all().map(function (r) {
  return {
    id: r.id, title: r.title, summary: r.summary, subject: r.subject,
    exam_source: r.exam_source, knowledge_points: JSON.parse(r.knowledge_points || '[]'),
    difficulty: r.difficulty, tags: JSON.parse(r.tags || '[]'),
    file: r.source_file, sort_order: r.sort_order
  };
});

const courses = db.prepare(
  "SELECT id,title,description,grade,weeks,goal,status,sort_order FROM courses WHERE status='published' ORDER BY sort_order,id"
).all().map(function (c) {
  return Object.assign({}, c, {
    items: db.prepare('SELECT content_id FROM course_items WHERE course_id=? ORDER BY sort_order,id')
      .all(c.id).map(function (x) { return x.content_id; })
  });
});

// 旧版演示配置：PHP import.php 仍需该文件作为入口，保持空配置兼容
global.window = global;
if (fs.existsSync(DEMOS_PATH)) require(DEMOS_PATH);
const demos = global.DEMOS || {};

if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'demos.json'), JSON.stringify(demos, null, 2));
fs.writeFileSync(path.join(OUT_DIR, 'chapters.json'), JSON.stringify(chapters, null, 2));
fs.writeFileSync(path.join(OUT_DIR, 'question-demos.json'), JSON.stringify(questionDemos, null, 2));
fs.writeFileSync(path.join(OUT_DIR, 'courses.json'), JSON.stringify(courses, null, 2));
console.log('导出完成：旧演示 ' + Object.keys(demos).length + '，章节 ' + chapters.length +
  '，题目演示 ' + questionDemos.length + '，课程 ' + courses.length);
