'use strict';
/*
 * migrate-question-demos.js
 * 把上一轮以 contents 形态导入的 8 条题目演示迁移到独立 question_demos 表，
 * 并从通用内容库中删除，确保它们不再出现在首页、分类页与动画演示选择器。
 */
const db = require('../src/db');

function parseTags(raw) {
  try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; }
  catch (_) { return []; }
}
function sourceFile(html) {
  const m = String(html || '').match(/\/geogebra\/questions\/([^"']+)/);
  return m ? decodeURIComponent(m[1]) : '';
}

console.log('\n== 迁移题目演示到独立表 ==');
const rows = db.prepare("SELECT * FROM contents WHERE tags LIKE '%题目演示%'").all();
let moved = 0, skipped = 0;
rows.forEach(function (c) {
  const file = sourceFile(c.html_code);
  if (!file) { console.log('  SKIP  未找到源文件：#' + c.id + ' ' + c.title); skipped++; return; }
  const exists = db.prepare('SELECT id FROM question_demos WHERE source_file=?').get(file);
  if (!exists) {
    const tags = parseTags(c.tags);
    const subject = tags.indexOf('力学') >= 0 ? '力学' : tags.indexOf('电磁学') >= 0 ? '电磁学' : '综合';
    db.prepare(
      `INSERT INTO question_demos
        (title,summary,subject,source_file,status,sort_order,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?)`
    ).run(c.title, c.summary || '', subject, file, 'published', c.id, c.created_at, c.updated_at);
  }
  db.prepare('DELETE FROM contents WHERE id=?').run(c.id);
  moved++;
  console.log('  MOVE  #' + c.id + ' → ' + file);
});
const remain = db.prepare("SELECT COUNT(*) c FROM contents WHERE tags LIKE '%题目演示%'").get().c;
const demos = db.prepare('SELECT COUNT(*) c FROM question_demos').get().c;
if (remain !== 0 || demos !== 8) {
  console.log('  FAIL  迁移结果不符：残留内容 ' + remain + '，题目演示 ' + demos);
  process.exitCode = 1;
} else {
  console.log('  PASS  迁移完成：题目演示 ' + demos + ' 条，通用内容库残留 0 条');
}
console.log('\n== 迁移结束 ==');
