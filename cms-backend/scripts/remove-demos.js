'use strict';
/*
 * remove-demos.js — 从站点内容库移除三个指定演示动画
 * 部署到服务器后运行一次即可；脚本幂等，重复运行不会报错。
 */
const db = require('../src/db');

const TITLES = ['自由落体与空气阻力', '光的折射与全反射', '欧姆定律与电功率'];

console.log('\n== 移除指定演示动画 ==');
db.exec('PRAGMA foreign_keys = ON;');
let removed = 0;
TITLES.forEach(function (title) {
  const rows = db.prepare('SELECT id FROM contents WHERE title=?').all(title);
  if (!rows.length) { console.log('  SKIP  不存在：' + title); return; }
  rows.forEach(function (r) {
    // 外键级联会清理配置、题目、作答、进度、收藏、笔记、课程章节等关联数据
    db.prepare('DELETE FROM contents WHERE id=?').run(r.id);
    removed++;
    console.log('  DEL   #' + r.id + ' ' + title);
  });
});
const left = db.prepare(
  'SELECT COUNT(*) c FROM contents WHERE title IN (?,?,?)'
).get(...TITLES).c;
if (left !== 0) { console.log('  FAIL  仍有残留内容 ' + left + ' 条'); process.exitCode = 1; }
else console.log('  PASS  已移除 ' + removed + ' 条，当前残留 0 条');
console.log('\n== 移除结束 ==');
