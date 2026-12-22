'use strict';
/*
 * seed-highschool-courses.js — 按高中教材册次建立 6 门系统课程并编排章节
 * 幂等：按课程标题判重，重复执行只更新字段与章节顺序。
 */
const db = require('../src/db');
const repo = require('../src/course-repo');

const COURSES = [
  {
    title: '必修第一册·运动与力基础', grade: '高一上', weeks: 8, sort_order: 1,
    description: '从运动描述到牛顿运动定律，建立高中物理最基础的模型与分析方法。',
    goal: '掌握运动学图象、受力分析与牛顿第二定律的综合应用',
    book: '01必修第1册'
  },
  {
    title: '必修第二册·曲线运动与能量', grade: '高一下', weeks: 8, sort_order: 2,
    description: '把直线运动规律推广到曲线运动，并建立功和能的分析视角。',
    goal: '掌握抛体、圆周、万有引力与机械能守恒的解题思路',
    book: '02必修第2册'
  },
  {
    title: '必修第三册·电场与电磁基础', grade: '高一下衔接高二上', weeks: 10, sort_order: 3,
    description: '完成静电场、恒定电流、电能与电磁感应初步的知识建构。',
    goal: '建立电场与电路模型，理解电磁感应的基本规律',
    book: '03必修第3册'
  },
  {
    title: '选择性必修第一册·动量振动波光', grade: '高二上', weeks: 8, sort_order: 4,
    description: '围绕动量守恒、机械振动、机械波与光的波动性展开系统学习。',
    goal: '突破动量守恒与波动模型，理解光的干涉、衍射和偏振',
    book: '04选择性必修1'
  },
  {
    title: '选择性必修第二册·电磁场进阶', grade: '高二下', weeks: 10, sort_order: 5,
    description: '深入学习安培力、洛伦兹力、电磁感应、交变电流与传感器。',
    goal: '掌握带电粒子在电磁场中的运动与电磁感应综合问题',
    book: '05选择性必修2'
  },
  {
    title: '选择性必修第三册·热学与近代物理', grade: '高三上', weeks: 8, sort_order: 6,
    description: '覆盖热学、原子结构与原子核，完成高中物理知识版图。',
    goal: '形成热学与近代物理的完整框架，支撑高考综合复习',
    book: '06选择性必修3'
  }
];

function contentIdsForBook(bookName) {
  const book = db.prepare('SELECT id FROM categories WHERE name=?').get(bookName);
  if (!book) return [];
  const chapters = db.prepare(
    'SELECT id,name FROM categories WHERE parent_id=? ORDER BY sort_order,id'
  ).all(book.id);
  return chapters.map(function (ch) {
    const c = db.prepare(
      'SELECT id FROM contents WHERE category_id=? ORDER BY id LIMIT 1'
    ).get(ch.id);
    if (!c) { console.log('  WARN  章缺少内容：' + ch.name); return null; }
    return c.id;
  }).filter(Boolean);
}

console.log('\n== 写入高中系统课程 ==');
// 清理历史测试课程（仅这一条，且无章节时）
const testCourse = db.prepare("SELECT id FROM courses WHERE title='初中力学入门'").get();
if (testCourse) {
  const n = db.prepare('SELECT COUNT(*) c FROM course_items WHERE course_id=?').get(testCourse.id).c;
  if (n === 0) {
    db.prepare('DELETE FROM courses WHERE id=?').run(testCourse.id);
    console.log('  DEL   测试课程「初中力学入门」');
  } else {
    console.log('  SKIP  测试课程已有章节，保留：#' + testCourse.id);
  }
}

COURSES.forEach(function (c) {
  const ids = contentIdsForBook(c.book);
  if (!ids.length) { console.log('  FAIL  ' + c.book + ' 未找到章节内容'); process.exitCode = 1; return; }
  const payload = {
    title: c.title, description: c.description, grade: c.grade,
    weeks: c.weeks, goal: c.goal, status: 'published', sort_order: c.sort_order
  };
  let course = repo.listCourses({ keyword: c.title }).find((x) => x.title === c.title);
  if (course) {
    repo.updateCourse(course.id, payload);
    console.log('  UPD   #' + course.id + ' ' + c.title);
  } else {
    course = repo.createCourse(payload);
    console.log('  ADD   #' + course.id + ' ' + c.title);
  }
  repo.setCourseItems(course.id, ids);
  console.log('        ' + ids.length + ' 个章节：' + ids.join(', '));
});

const total = db.prepare("SELECT COUNT(*) c FROM courses WHERE status='published'").get().c;
const items = db.prepare('SELECT COUNT(*) c FROM course_items').get().c;
if (total !== 6 || items !== 27) {
  console.log('  FAIL  课程 ' + total + ' 门，章节 ' + items + ' 个，期望 6/27');
  process.exitCode = 1;
} else {
  console.log('  PASS  6 门课程，27 个章节已就绪');
}
console.log('\n== 写入结束 ==');
