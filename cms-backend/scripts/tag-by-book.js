'use strict';
/*
 * 为所有演示内容按册次补打标签：必修第1册 / 必修第2册 / 必修第3册 /
 * 选择性必修1 / 选择性必修2 / 选择性必修3。
 * 标签取自内容所属章分类的父级册次名称，保留原有标签。
 * 运行：node scripts/tag-by-book.js
 */
const db = require('../src/db');
const repo = require('../src/repository');

const BOOK_TAGS = {
  'book-bx1': '必修第1册', 'book-bx2': '必修第2册', 'book-bx3': '必修第3册',
  'book-xxbx1': '选择性必修1', 'book-xxbx2': '选择性必修2', 'book-xxbx3': '选择性必修3'
};

const books = {};
db.prepare('SELECT * FROM categories WHERE parent_id IS NULL').all().forEach(function (c) {
  books[c.id] = BOOK_TAGS[c.slug] || c.name;
});
const chapters = {};
db.prepare('SELECT * FROM categories WHERE parent_id IS NOT NULL').all().forEach(function (c) {
  chapters[c.id] = c.parent_id;
});

let updated = 0, unchanged = 0, unclassified = [];
const contents = db.prepare('SELECT id, title, tags, category_id FROM contents ORDER BY id').all();
contents.forEach(function (c) {
  const bookId = chapters[c.category_id];
  const tag = books[bookId];
  if (!tag) { unclassified.push({ id: c.id, title: c.title }); return; }
  let tags = [];
  try { tags = JSON.parse(c.tags || '[]'); } catch (_) { tags = []; }
  if (tags.indexOf(tag) >= 0) { unchanged++; return; }
  // 去掉旧的册次标签（若存在），保持唯一
  const bookTagSet = {};
  Object.keys(BOOK_TAGS).forEach(function (k) { bookTagSet[BOOK_TAGS[k]] = true; });
  tags = tags.filter(function (t) { return !bookTagSet[t]; });
  tags.push(tag);
  repo.updateContent(c.id, { tags: tags });
  updated++;
});

console.log('=== 册次标签结果 ===');
console.log('内容总数:', contents.length, '新增标签:', updated, '已有标签:', unchanged, '未分类:', unclassified.length);
if (unclassified.length) console.table(unclassified);
console.log('\n=== 标签分布 ===');
Object.keys(BOOK_TAGS).forEach(function (slug) {
  const name = BOOK_TAGS[slug];
  const n = contents.filter(function (c) {
    const bid = chapters[c.category_id];
    return books[bid] === name;
  }).length;
  console.log(' ', name, n);
});
