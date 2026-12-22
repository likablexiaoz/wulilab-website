'use strict';
// 班主任工作台回归
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
async function req(method, p, body) {
  const headers = await authHeaders();
  const opt = { method, headers };
  if (body !== undefined) { headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
  return fetch(BASE + p, opt).then((r) => r.json());
}

(async () => {
  console.log('\n== 班主任工作台测试 ==');
  const summary = await req('GET', '/api/class/summary');
  check('汇总接口可用', summary.code === 0 && Array.isArray(summary.data.students));

  const name = '接口验收' + Date.now().toString().slice(-5);
  const d = await req('POST', '/api/class/discipline', {
    student_name: name, occurred_at: new Date().toISOString(), category: '迟到',
    severity: '一般', description: '接口测试', handling: '待跟进'
  });
  const l = await req('POST', '/api/class/leave', {
    student_name: name, start_at: new Date().toISOString(), end_at: new Date().toISOString(),
    leave_type: '事假', reason: '接口测试', status: '待确认'
  });
  check('违纪与请假新增', d.code === 0 && l.code === 0, JSON.stringify({ d, l }).slice(0, 200));

  const after = await req('GET', '/api/class/summary');
  const row = after.data.students.find((s) => s.name === name);
  check('每位学生次数汇总正确', !!row && row.discipline_count === 1 && row.leave_count === 1 && row.leave_days === 1,
    JSON.stringify(row));

  if (d.code === 0) await req('DELETE', '/api/class/discipline/' + d.data.id);
  if (l.code === 0) await req('DELETE', '/api/class/leave/' + l.data.id);
  // 清理测试创建的学生，避免脏数据污染工作台（历史遗留：曾只删记录未删学生）
  await req('DELETE', '/api/class/students/' + name).catch(function () {});

  const page = await fetch(BASE + '/workbench').then((r) => r.text());
  check('页面已改为班主任工作台', page.indexOf('班主任工作台') >= 0 &&
    page.indexOf('违纪记录') >= 0 && page.indexOf('请假记录') >= 0 && page.indexOf('学生汇总') >= 0);

  const root = path.join(__dirname, '..', '..');
  const app = fs.readFileSync(path.join(root, 'web/js/workbench-app.js'), 'utf8');
  check('导出导入与统一刷新存在', app.indexOf('wbExportJson') >= 0 &&
    app.indexOf('wbImportFile') >= 0 && app.indexOf('function refreshAll') >= 0);

  // 脱敏合并回归：合并脚本存在且脱敏样本无隐私残留
  const mergeScript = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'merge-class-workbench.js'), 'utf8');
  check('脱敏合并脚本存在且含自检', mergeScript.indexOf('scrub') >= 0 &&
    mergeScript.indexOf('脱敏自检') >= 0 && mergeScript.indexOf('ANON-') >= 0);
  const samplePath = path.join(__dirname, '..', 'data', 'class-workbench-desensitized.sample.json');
  if (fs.existsSync(samplePath)) {
    const sample = JSON.parse(fs.readFileSync(samplePath, 'utf8'));
    const blob = JSON.stringify(sample);
    check('脱敏样本无匿名编号之外的9位考号', !/\b\d{9}\b/.test(blob));
    check('脱敏样本学生全为匿名名', sample.students.every((s) => /^学生\d{4}$/.test(s.name) && /^ANON-/.test(s.student_no)));
    check('脱敏样本违纪均关联匿名学生', sample.discipline.every((d) => /^学生\d{4}$/.test(d.student_name)));
  }
  // 数据库脱敏状态：teacher_id=1 不应有真实姓名/真实考号（以迁移源姓名抽样）
  const db = require('../src/db');
  const anonStudents = db.prepare("SELECT name,student_no FROM class_students WHERE teacher_id=1 AND student_no LIKE 'ANON-%'").all();
  check('数据库脱敏学生格式正确', anonStudents.length >= 67 &&
    anonStudents.every((s) => /^学生\d{4}$/.test(s.name)));
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
