'use strict';
/*
 * rename-question-demos.js — 按题干信息重命名题目演示，并把源文件名改为 ASCII 编码名
 * 幂等：已迁移的记录直接跳过；旧文件存在时自动改名。
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');
const catalog = require('./question-demo-catalog');

const DIR = path.join(__dirname, '..', '..', 'web', 'geogebra', 'questions');

console.log('\n== 重命名题目演示 ==');
let updated = 0, skipped = 0;
catalog.forEach(function (d) {
  const oldPath = path.join(DIR, d.old_file);
  const newPath = path.join(DIR, d.file);
  if (fs.existsSync(oldPath) && !fs.existsSync(newPath)) {
    fs.renameSync(oldPath, newPath);
    console.log('  FILE  ' + d.old_file + ' → ' + d.file);
  }
  const row = db.prepare('SELECT id,source_file FROM question_demos WHERE source_file IN (?,?)')
    .get(d.old_file, d.file);
  if (!row) { console.log('  SKIP  未找到记录：' + d.file); skipped++; return; }
  if (row.source_file === d.file) {
    const same = db.prepare('SELECT title FROM question_demos WHERE id=?').get(row.id).title === d.title;
    if (same) { skipped++; console.log('  SKIP  已是新名称：' + d.file); return; }
  }
  db.prepare(
    `UPDATE question_demos SET
      title=?,summary=?,subject=?,exam_source=?,difficulty=?,knowledge_points=?,tags=?,source_file=?,updated_at=?
     WHERE id=?`
  ).run(
    d.title, d.summary, d.subject, d.exam_source, d.difficulty,
    JSON.stringify(d.knowledge_points), JSON.stringify(d.tags), d.file,
    new Date().toISOString(), row.id
  );
  updated++;
  console.log('  UPD   #' + row.id + ' ' + d.title);
});

const bad = db.prepare('SELECT id,source_file FROM question_demos').all()
  .filter(function (r) { return /[^\x00-\x7F]/.test(r.source_file); });
if (bad.length) {
  console.log('  FAIL  仍有非 ASCII 文件名：' + JSON.stringify(bad));
  process.exitCode = 1;
} else {
  console.log('  PASS  题目演示 ' + catalog.length + ' 条已重命名，更新 ' + updated + '，跳过 ' + skipped + '，文件名均为 ASCII');
}
console.log('\n== 重命名结束 ==');
