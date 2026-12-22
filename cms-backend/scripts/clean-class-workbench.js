'use strict';
/*
 * clean-class-workbench.js — 清理班主任工作台脏数据
 *   1. 删除测试遗留学生（接口验收*）及示例学生（示例学生*）与关联记录
 *   2. 把脱敏历史违纪（学生####）由「待跟进」统一改为「已处理」，避免堆积在待办
 *   3. 清洗违纪正文噪音（原始记录：/【待人工补录日期】...等）
 *   4. 请假占位学生（学生0000）的历史请假设为已销假
 * 幂等，可重复执行。
 */
const db = require('../src/db');
const TID = 1;

function run(sql, ...args) { return db.prepare(sql).run(...args).changes; }

console.log('\n== 工作台数据清理 ==');

// 1) 收集要删除的脏学生（测试 + 示例）
const dirty = db.prepare(
  "SELECT name FROM class_students WHERE teacher_id=? AND (name LIKE '接口验收%' OR name LIKE '示例学生%')"
).all(TID).map((r) => r.name);
let removed = 0;
dirty.forEach((name) => {
  run('DELETE FROM discipline_records WHERE teacher_id=? AND student_name=?', TID, name);
  run('DELETE FROM leave_records WHERE teacher_id=? AND student_name=?', TID, name);
  removed += run('DELETE FROM class_students WHERE teacher_id=? AND name=?', TID, name);
});
console.log('清理脏学生:', dirty.length, '名（含关联记录）');

// 2) 历史脱敏违纪改为已处理
const fixed = run(
  "UPDATE discipline_records SET handling='已处理', updated_at=? WHERE teacher_id=? AND student_name GLOB '学生[0-9][0-9][0-9][0-9]' AND handling='待跟进'",
  new Date().toISOString(), TID
);
console.log('历史违纪标记已处理:', fixed, '条');

// 3) 清洗正文噪音
function scrubDesc(text) {
  let s = String(text || '');
  // 去掉「；原始记录：...」重复段
  s = s.replace(/[；;]\s*原始记录[:：].*$/, '');
  // 去掉以「原始记录：」开头的前缀
  s = s.replace(/^原始记录[:：]\s*/, '');
  // 去掉待人工补录说明块
  s = s.replace(/[；;]?\s*【待人工补录日期】.*$/, '');
  return s.trim();
}
let cleaned = 0;
db.prepare("SELECT id,description FROM discipline_records WHERE teacher_id=? AND student_name GLOB '学生[0-9][0-9][0-9][0-9]'").all(TID).forEach((r) => {
  const next = scrubDesc(r.description);
  if (next !== r.description) {
    run('UPDATE discipline_records SET description=? WHERE id=?', next, r.id);
    cleaned++;
  }
});
console.log('清洗正文噪音:', cleaned, '条');

// 4) 请假占位学生历史记录设为已销假
const leaveFixed = run(
  "UPDATE leave_records SET status='已销假', updated_at=? WHERE teacher_id=? AND student_name='学生0000' AND status<>'已销假'",
  new Date().toISOString(), TID
);
console.log('占位请假标记已销假:', leaveFixed, '条');

// 汇总
const c = {
  students: db.prepare('SELECT COUNT(*) n FROM class_students WHERE teacher_id=?').get(TID).n,
  discipline: db.prepare('SELECT COUNT(*) n FROM discipline_records WHERE teacher_id=?').get(TID).n,
  leave: db.prepare('SELECT COUNT(*) n FROM leave_records WHERE teacher_id=?').get(TID).n,
  pending: db.prepare("SELECT COUNT(*) n FROM discipline_records WHERE teacher_id=? AND handling='待跟进'").get(TID).n
};
console.log('清理后总量:', JSON.stringify(c));
