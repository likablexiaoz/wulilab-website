'use strict';
/*
 * import-question-demos.js — 导入题目演示动画到独立题库演示表
 * 元数据来自 question-demo-catalog.js；按 source_file 幂等判重。
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');
const catalog = require('./question-demo-catalog');

const SRC_DIR = path.join(__dirname, '..', '..', 'web', 'geogebra', 'questions');

console.log('\n== 导入题目演示动画（独立库） ==');
let created = 0, skipped = 0;
catalog.forEach(function (d, i) {
  const file = path.join(SRC_DIR, d.file);
  if (!fs.existsSync(file)) { console.log('  SKIP  文件不存在：' + d.file); return; }
  const exists = db.prepare('SELECT id FROM question_demos WHERE source_file=?').get(d.file);
  if (exists) { skipped++; console.log('  SKIP  已存在：' + d.file); return; }
  const ts = new Date().toISOString();
  const info = db.prepare(
    `INSERT INTO question_demos
      (title,summary,subject,exam_source,knowledge_points,difficulty,tags,view_count,source_file,status,sort_order,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    d.title, d.summary, d.subject, d.exam_source,
    JSON.stringify(d.knowledge_points), d.difficulty, JSON.stringify(d.tags),
    0, d.file, 'published', i + 1, ts, ts
  );
  created++;
  console.log('  ADD   #' + info.lastInsertRowid + ' ' + d.title);
});
const count = db.prepare('SELECT COUNT(*) c FROM question_demos').get().c;
if (count < catalog.length) { console.log('  FAIL  题目演示数量不足：' + count); process.exitCode = 1; }
else console.log('  PASS  题目演示共 ' + count + ' 条，新增 ' + created + '，跳过 ' + skipped);
console.log('\n== 导入结束 ==');
