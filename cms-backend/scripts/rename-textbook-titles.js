'use strict';
/*
 * 为已导入的教材演示补上“册次-章-原文件名”前缀，幂等。
 * 运行：node scripts/rename-textbook-titles.js [--apply]
 */
const db = require('../src/db');
const APPLY = process.argv.includes('--apply');

const BOOK_SHORT = {
  'book-bx1': '必修一', 'book-bx2': '必修二', 'book-bx3': '必修三',
  'book-xxbx1': '选择性必修一', 'book-xxbx2': '选择性必修二', 'book-xxbx3': '选择性必修三'
};

const rows = db.prepare(`
  SELECT c.id, c.title, cat.name AS chapter_name, cat.slug AS chapter_slug, b.slug AS book_slug
  FROM contents c
  JOIN categories cat ON cat.id = c.category_id
  JOIN categories b ON b.id = cat.parent_id
  ORDER BY c.id
`).all();

let changed = 0;
for (const r of rows) {
  const m = String(r.chapter_name).match(/第\s*(\d+)\s*章/);
  if (!m) continue;
  const prefix = (BOOK_SHORT[r.book_slug] || r.book_slug) + '-第' + m[1] + '章-';
  if (r.title.startsWith(prefix)) continue;
  const raw = r.title.replace(/^(必修一|必修二|必修三|选择性必修一|选择性必修二|选择性必修三)-第\d+章-/, '');
  const next = prefix + raw;
  if (APPLY) db.prepare('UPDATE contents SET title=?, updated_at=? WHERE id=?').run(next, new Date().toISOString(), r.id);
  changed++;
}
console.log((APPLY ? '已重命名 ' : '预检将重命名 ') + changed + ' / ' + rows.length + ' 条');
if (!APPLY) console.log('加 --apply 执行。');
