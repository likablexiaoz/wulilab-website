'use strict';
/*
 * 种子题目导入：为已落库的演示内容配置题库。
 * 幂等：按 (content_id, stem) 判重，重复运行不产生重复题目。
 * 运行：node scripts/import-questions.js
 */
const db = require('../src/db');

// 按 demo 关联的内容标题定位（演示落库时标题为 meta.title）
const TARGET_TITLE = '自由落体与空气阻力';

// 答案统一用选项下标（数字，从 0 开始）
const QUESTIONS = [
  {
    type: 'single',
    stem: '在真空中，一片羽毛和一个铁球从同一高度同时释放，谁先落地？',
    options: ['铁球先落地', '羽毛先落地', '同时落地', '取决于初始姿态'],
    answer: [2],
    explanation: '真空中没有空气阻力，只受重力，加速度 a = g 与质量无关，因此轻重物体同时落地。',
    sort_order: 1
  },
  {
    type: 'single',
    stem: '物体下落时开启空气阻力，随着速度增大，其加速度如何变化？',
    options: ['保持不变', '逐渐增大', '逐渐减小', '先增大后减小'],
    answer: [2],
    explanation: '由 a = g − (k/m)·v² 可知，速度 v 增大时阻力项增大，合加速度逐渐减小，直至达到终端速度时为零。',
    sort_order: 2
  },
  {
    type: 'single',
    stem: '月球表面的重力加速度约为地球的 1/6。同一物体在月球上从相同高度自由下落，与地球相比：',
    options: ['下落更快', '下落更慢', '一样快', '不会下落'],
    answer: [1],
    explanation: '下落时间 t = √(2H/g)，g 越小 t 越大，月球上重力小，因此下落更慢。',
    sort_order: 3
  },
  {
    type: 'multiple',
    stem: '关于终端速度，下列说法正确的有哪些？',
    options: [
      '出现于重力与阻力平衡时',
      '此时物体加速度为零',
      '质量越大、阻力系数越小，终端速度越大',
      '真空中的物体也会达到终端速度'
    ],
    answer: [0, 1, 2],
    explanation: '终端速度满足 mg = k·v²，此时合力为零、加速度为零；vₜ = √(mg/k) 随质量增大、阻力系数减小而增大。真空中 k = 0，不存在终端速度。',
    sort_order: 4
  }
];

const content = db.prepare('SELECT id FROM contents WHERE title=?').get(TARGET_TITLE);
if (!content) {
  console.log('目标内容「' + TARGET_TITLE + '」已从站点移除，跳过种子题目导入。');
  process.exit(0);
}
const cid = content.id;
const existing = db.prepare('SELECT stem FROM questions WHERE content_id=?').all(cid).map(function (r) { return r.stem; });
const ts = new Date().toISOString();
let created = 0, skipped = 0;

const insert = db.prepare(
  `INSERT INTO questions (content_id,type,stem,options,answer,explanation,sort_order,created_at,updated_at)
   VALUES (?,?,?,?,?,?,?,?,?)`
);
db.exec('BEGIN');
try {
  QUESTIONS.forEach(function (q) {
    if (existing.indexOf(q.stem) >= 0) { skipped++; return; }
    insert.run(cid, q.type, q.stem, JSON.stringify(q.options), JSON.stringify(q.answer),
      q.explanation, q.sort_order, ts, ts);
    created++;
  });
  db.exec('COMMIT');
} catch (e) { db.exec('ROLLBACK'); throw e; }

console.log('题目导入完成（内容 #' + cid + '）：新增 ' + created + '，跳过 ' + skipped + '。');
