'use strict';
/*
 * rename-textbook-demos.js
 * 把教材动画演示按「册次-章-演示名」重命名，例如：必修一-第一章-运动的描述
 * 幂等：按分类推导目标标题，已是新标题则跳过。
 */
const db = require('../src/db');

const CN = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十'];
const BOOK = {
  '01必修第1册': '必修一',
  '02必修第2册': '必修二',
  '03必修第3册': '必修三',
  '04选择性必修1': '选择性必修一',
  '05选择性必修2': '选择性必修二',
  '06选择性必修3': '选择性必修三'
};
const OLD_BOOK_TAGS = ['必修第1册', '必修第2册', '必修第3册', '选择性必修1', '选择性必修2', '选择性必修3'];

function cn(n) { return CN[n] || String(n); }
function parseTags(raw) {
  try { const v = JSON.parse(raw || '[]'); return Array.isArray(v) ? v : []; }
  catch (_) { return []; }
}

function targetFor(row) {
  const book = BOOK[row.book_name];
  const m = String(row.cat_name).match(/^第(\d+)章\s*(.*)$/);
  if (!book || !m) return null;
  const chapter = '第' + cn(Number(m[1])) + '章';
  const topic = m[2].trim();
  return {
    title: book + '-' + chapter + '-' + topic,
    shortBook: book
  };
}

console.log('\n== 教材演示按册次章重命名 ==');
const rows = db.prepare(`
  SELECT c.id,c.title,c.tags,cat.name cat_name,b.name book_name
  FROM contents c
  JOIN categories cat ON cat.id=c.category_id
  JOIN categories b ON b.id=cat.parent_id
  ORDER BY b.sort_order, cat.sort_order, c.id
`).all();

let updated = 0, skipped = 0, failed = 0;
rows.forEach(function (row) {
  const t = targetFor(row);
  if (!t) { console.log('  SKIP  无法推导：#' + row.id + ' ' + row.title); failed++; return; }
  if (row.title === t.title) { skipped++; console.log('  SKIP  已是新名称：' + t.title); return; }
  const tags = parseTags(row.tags)
    .filter(function (x) { return OLD_BOOK_TAGS.indexOf(x) < 0; })
    .concat([t.shortBook]);
  db.prepare('UPDATE contents SET title=?,tags=?,updated_at=? WHERE id=?')
    .run(t.title, JSON.stringify(tags), new Date().toISOString(), row.id);
  updated++;
  console.log('  REN   #' + row.id + ' → ' + t.title);
});
const remain = db.prepare(`
  SELECT COUNT(*) c FROM contents c
  JOIN categories cat ON cat.id=c.category_id
  WHERE cat.parent_id IS NOT NULL AND c.title NOT LIKE '%-%-%'
`).get().c;
if (remain || failed) {
  console.log('  FAIL  未处理 ' + (remain + failed) + ' 条');
  process.exitCode = 1;
} else {
  console.log('  PASS  共 ' + rows.length + ' 条，更新 ' + updated + '，跳过 ' + skipped);
}
console.log('\n== 重命名结束 ==');
