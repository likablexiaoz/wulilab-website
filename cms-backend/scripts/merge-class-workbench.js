'use strict';
/*
 * merge-class-workbench.js
 * 将「班主任工作台迁移包」合并进系统班主任工作台模块，全程数据脱敏。
 *
 * 脱敏策略：
 *   - 学生姓名 → 匿名学号（学生0001…），不保留真实姓名
 *   - 考号/学号 → 丢弃，系统 student_no 写入 ANON-0001 形式匿名编号
 *   - 违纪记录 → 经 sid(考号) 映射到匿名学生，保持汇总关联；正文中的真实姓名全部替换
 *   - 请假记录 → 源数据姓名已遮蔽，统一挂到占位匿名学生
 *   - 成绩 / 家校电话地址 / 档案等敏感且系统无对应表的数据 → 不导入
 *
 * 用法：
 *   node scripts/merge-class-workbench.js            # 预演（dry-run），只打印脱敏报告
 *   node scripts/merge-class-workbench.js --apply     # 实际写入数据库（幂等，可重复执行）
 */
const fs = require('fs');
const path = require('path');

const SRC_DIR = process.argv.find((a) => a.startsWith('--src='))
  ? process.argv.find((a) => a.startsWith('--src=')).slice(6)
  : path.join(__dirname, '..', '..', '.migration-tmp', '02_主数据');
const APPLY = process.argv.includes('--apply');
const TEACHER_ID = 1; // 数据归集到管理员/班主任账号

const db = require('../src/db');

function readJson(name) {
  return JSON.parse(fs.readFileSync(path.join(SRC_DIR, name), 'utf8'));
}

// ---------- 脱敏工具 ----------
let anonMap = new Map();   // 真实姓名 -> 匿名名
let sidMap = new Map();    // 考号 -> 匿名名
let nameList = [];         // 所有真实姓名（长名优先，避免短名误替换）

function buildMap(students) {
  // 按原顺序编号，稳定可复现
  students.forEach((s, i) => {
    const anon = '学生' + String(i + 1).padStart(4, '0');
    if (s.姓名) anonMap.set(String(s.姓名).trim(), anon);
    if (s.考号) sidMap.set(String(s.考号).trim(), anon);
  });
  // 补充迁移说明中记录的异体字别名，保证正文替换不漏网
  const aliases = { '夏翀羽': '夏翀宇', '胡浩然': '胡皓然', '李妍宣': '李妍萱', '谢依航': '谢依杭' };
  Object.keys(aliases).forEach((alias) => {
    if (anonMap.has(aliases[alias]) && !anonMap.has(alias)) anonMap.set(alias, anonMap.get(aliases[alias]));
  });
  nameList = Array.from(anonMap.keys()).sort((a, b) => b.length - a.length);
}

// 把正文里的真实姓名、9位考号替换为匿名标记
function scrub(text) {
  let out = String(text == null ? '' : text);
  nameList.forEach((name) => {
    if (name) out = out.split(name).join(anonMap.get(name));
  });
  out = out.replace(/\b\d{9}\b/g, '考号已脱敏');
  out = out.replace(/1[3-9]\d{9}/g, '手机号已脱敏');
  // 清洗台账噪音：原始记录前缀、待人工补录说明块
  out = out.replace(/[；;]\s*原始记录[:：].*$/, '');
  out = out.replace(/^原始记录[:：]\s*/, '');
  out = out.replace(/[；;]?\s*【待人工补录日期】.*$/, '');
  return out.trim();
}

function anonFromSid(sid) {
  return sidMap.get(String(sid || '').trim()) || null;
}

// ---------- 读取源数据 ----------
const studentsData = readJson('students_data.json');
const disciplineTpl = readJson('违纪台账_可导入.json').tpl;
buildMap(studentsData.学生 || []);

const PLACEHOLDER = '学生0000'; // 请假占位匿名学生（源姓名已遮蔽，无法还原真实身份）

// 学生表：66 名匿名学生 + 1 名请假占位
const students = (studentsData.学生 || []).map((s, i) => ({
  name: '学生' + String(i + 1).padStart(4, '0'),
  student_no: 'ANON-' + String(i + 1).padStart(4, '0')
}));
students.push({ name: PLACEHOLDER, student_no: 'ANON-0000' });

// 违纪台账：49 条，sid → 匿名学生
const rawDiscipline = disciplineTpl['违纪明细'] || [];
const discipline = [];
const unmapped = [];
rawDiscipline.forEach((r) => {
  const anon = anonFromSid(r.sid);
  if (!anon) { unmapped.push(r.id || r.sid); return; }
  discipline.push({
    student_name: anon,
    student_no: students.find((s) => s.name === anon).student_no,
    // 源数据个别记录日期缺失（标注【待人工补录日期】）。不可留空，否则 saveDiscipline
    // 会回退到 now()，导致该记录每天被误判为「今日违纪」制造假待办。统一给中性历史占位日期。
    occurred_at: r['日期'] || '2026-09-30',
    category: r['类型'] || '课堂纪律',
    severity: '一般',
    description: scrub((r['内容'] || '') + (r['备注'] ? '；' + r['备注'] : '')),
    // 迁移的是已归档的历史台账，标记已处理，避免 49 条旧记录全部堆积在「今天要处理」
    handling: '已处理',
    is_sample: false
  });
});

// 请假台账：源姓名已遮蔽，统一挂占位学生
const rawLeave = disciplineTpl['请假'] || [];
const leave = rawLeave.map((r) => ({
  student_name: PLACEHOLDER,
  student_no: 'ANON-0000',
  start_at: r['开始'] || '',
  end_at: r['结束'] || '',
  leave_type: r['假别'] || '事假',
  reason: scrub(r['事由'] || ''),
  status: r['状态'] || '待确认',
  is_sample: false
}));

// ---------- 脱敏自检 ----------
const payload = JSON.stringify({ students, discipline, leave });
const leaks = [];
nameList.forEach((name) => { if (name && payload.includes(name)) leaks.push('真实姓名: ' + name); });
if (/\b\d{9}\b/.test(payload.replace(/ANON-\d+/g, ''))) leaks.push('疑似9位考号');
if (/1[3-9]\d{9}/.test(payload)) leaks.push('疑似手机号');

console.log('\n== 脱敏合并报告 ==');
console.log('源目录:', SRC_DIR);
console.log('匿名学生:', students.length, '（含 1 名请假占位）');
console.log('违纪记录:', discipline.length, '/', rawDiscipline.length, '未映射:', unmapped.length);
console.log('请假记录:', leave.length, '/', rawLeave.length);
console.log('脱敏自检:', leaks.length ? '失败 -> ' + leaks.join(', ') : '通过（无真实姓名/考号/手机号残留）');
console.log('样例学生:', students[0].name, students[0].student_no);
console.log('样例违纪:', discipline[0] && discipline[0].student_name, discipline[0] && discipline[0].category, discipline[0] && discipline[0].description.slice(0, 30));

if (leaks.length) { console.error('脱敏自检未通过，已终止。'); process.exit(1); }

if (!APPLY) {
  console.log('\n[预演模式] 未写入数据库。确认无误后加 --apply 执行。');
  // 输出脱敏样本文件，便于人工复核
  const outFile = path.join(__dirname, '..', 'data', 'class-workbench-desensitized.sample.json');
  fs.writeFileSync(outFile, JSON.stringify({ students, discipline, leave }, null, 2), 'utf8');
  console.log('脱敏样本已写入:', outFile);
  process.exit(0);
}

// ---------- 写入数据库（幂等） ----------
const repo = require('../src/feature-repo');
let added = 0;
// 幂等：清理本脚本此前导入的匿名数据（ANON- 前缀），避免重复累积
const anonNames = students.map((s) => s.name);
const placeholders = anonNames.map(() => '?').join(',');
db.prepare('DELETE FROM discipline_records WHERE teacher_id=? AND student_name IN (' + placeholders + ')')
  .run(TEACHER_ID, ...anonNames);
db.prepare('DELETE FROM leave_records WHERE teacher_id=? AND student_name IN (' + placeholders + ')')
  .run(TEACHER_ID, ...anonNames);
db.prepare('DELETE FROM class_students WHERE teacher_id=? AND student_no LIKE \'ANON-%\'')
  .run(TEACHER_ID);

const tx = db.prepare('SELECT 1'); // 触发一次连接校验
students.forEach((s) => { if (repo.ensureStudent(TEACHER_ID, s.name, s.student_no, false)) added++; });
discipline.forEach((r) => { if (repo.saveDiscipline(TEACHER_ID, r)) added++; });
leave.forEach((r) => { if (repo.saveLeave(TEACHER_ID, r)) added++; });

const counts = {
  students: db.prepare('SELECT COUNT(*) n FROM class_students WHERE teacher_id=?').get(TEACHER_ID).n,
  discipline: db.prepare('SELECT COUNT(*) n FROM discipline_records WHERE teacher_id=?').get(TEACHER_ID).n,
  leave: db.prepare('SELECT COUNT(*) n FROM leave_records WHERE teacher_id=?').get(TEACHER_ID).n
};
console.log('\n[写入完成] 本次新增/更新:', added);
console.log('当前教师(' + TEACHER_ID + ')数据总量:', JSON.stringify(counts));
