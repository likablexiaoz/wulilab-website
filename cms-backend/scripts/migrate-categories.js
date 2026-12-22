'use strict';
// 一次性迁移：把现有扁平分类替换为教材两级目录，并将演示内容挂到对应章。
const db = require('../src/db');

const SEEDS = [
  ['01必修第1册', 'book-bx1', 1, ''], ['02必修第2册', 'book-bx2', 2, ''],
  ['03必修第3册', 'book-bx3', 3, ''], ['04选择性必修1', 'book-xxbx1', 4, ''],
  ['05选择性必修2', 'book-xxbx2', 5, ''], ['06选择性必修3', 'book-xxbx3', 6, ''],
  ['第1章 运动的描述', 'bx1-ch1', 1, 'book-bx1'],
  ['第2章 匀变速直线运动的研究', 'bx1-ch2', 2, 'book-bx1'],
  ['第3章 相互作用—力', 'bx1-ch3', 3, 'book-bx1'],
  ['第4章 运动和力的关系', 'bx1-ch4', 4, 'book-bx1'],
  ['第5章 抛体运动', 'bx2-ch5', 1, 'book-bx2'],
  ['第6章 圆周运动', 'bx2-ch6', 2, 'book-bx2'],
  ['第7章 万有引力与宇宙航行', 'bx2-ch7', 3, 'book-bx2'],
  ['第8章 机械能守恒定律', 'bx2-ch8', 4, 'book-bx2'],
  ['第9章 静电场及其应用', 'bx3-ch9', 1, 'book-bx3'],
  ['第10章 静电场中的能量', 'bx3-ch10', 2, 'book-bx3'],
  ['第11章 电路及其应用', 'bx3-ch11', 3, 'book-bx3'],
  ['第12章 电能 能量守恒定律', 'bx3-ch12', 4, 'book-bx3'],
  ['第13章 电磁感应与电磁波初步', 'bx3-ch13', 5, 'book-bx3'],
  ['第1章 动量守恒定律', 'xxbx1-ch1', 1, 'book-xxbx1'],
  ['第2章 机械振动', 'xxbx1-ch2', 2, 'book-xxbx1'],
  ['第3章 机械波', 'xxbx1-ch3', 3, 'book-xxbx1'],
  ['第4章 光', 'xxbx1-ch4', 4, 'book-xxbx1'],
  ['第1章 安培力与洛伦兹力', 'xxbx2-ch1', 1, 'book-xxbx2'],
  ['第2章 电磁感应', 'xxbx2-ch2', 2, 'book-xxbx2'],
  ['第3章 交变电流', 'xxbx2-ch3', 3, 'book-xxbx2'],
  ['第4章 电磁振荡与电磁波', 'xxbx2-ch4', 4, 'book-xxbx2'],
  ['第5章 传感器', 'xxbx2-ch5', 5, 'book-xxbx2'],
  ['第1章 分子动理论', 'xxbx3-ch1', 1, 'book-xxbx3'],
  ['第2章 气体、固体和液体', 'xxbx3-ch2', 2, 'book-xxbx3'],
  ['第3章 热力学定律', 'xxbx3-ch3', 3, 'book-xxbx3'],
  ['第4章 原子结构和波粒二象性', 'xxbx3-ch4', 4, 'book-xxbx3'],
  ['第5章 原子核', 'xxbx3-ch5', 5, 'book-xxbx3']
];
const CONTENT_TO_CHAPTER = { 2: 'bx1-ch2', 64: 'xxbx1-ch4', 65: 'bx3-ch12' };
const OLD_SLUGS = ['mechanics', 'optics', 'electromagnetism', 'thermodynamics'];

const now = new Date().toISOString();
const idBySlug = {};
const insert = db.prepare(
  'INSERT INTO categories (name, slug, description, sort_order, parent_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
);

db.exec('BEGIN');
try {
  // 先删旧分类，再无条件按图片目录补种，保证最终分类体系与图片完全一致
  const del = db.prepare('DELETE FROM categories WHERE slug=?');
  OLD_SLUGS.forEach(function (slug) { del.run(slug); });
  SEEDS.filter(function (s) { return !s[3]; }).forEach(function (s) {
    const info = insert.run(s[0], s[1], '', s[2], null, now);
    idBySlug[s[1]] = Number(info.lastInsertRowid);
  });
  SEEDS.filter(function (s) { return s[3]; }).forEach(function (s) {
    insert.run(s[0], s[1], '', s[2], idBySlug[s[3]], now);
  });

  const mapStmt = db.prepare('UPDATE contents SET category_id=? WHERE id=?');
  Object.keys(CONTENT_TO_CHAPTER).forEach(function (key) {
    const cid = idBySlug[CONTENT_TO_CHAPTER[key]];
    if (cid) mapStmt.run(cid, Number(key));
  });

  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}

console.log('categories:', db.prepare('SELECT COUNT(*) AS c FROM categories').get().c);
console.log('books:', db.prepare('SELECT COUNT(*) AS c FROM categories WHERE parent_id IS NULL').get().c);
console.log('chapters:', db.prepare('SELECT COUNT(*) AS c FROM categories WHERE parent_id IS NOT NULL').get().c);
console.table(db.prepare('SELECT id, title, category_id FROM contents ORDER BY id').all());
