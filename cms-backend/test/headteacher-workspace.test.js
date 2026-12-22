'use strict';
// 班主任工作台个人工作区：按登录用户隔离、读写与鉴权回归
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const { authHeaders } = require('./_auth');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
async function jsonReq(method, path, body, token) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const r = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  let j = null;
  try { j = await r.json(); } catch (_) {}
  return { status: r.status, body: j };
}

(async () => {
  console.log('\n== 班主任工作区隔离测试 ==');
  const adminHeaders = await authHeaders();
  const adminToken = adminHeaders.Authorization.replace('Bearer ', '');
  const suffix = Date.now().toString(36);
  const users = [];
  for (const tag of ['a', 'b']) {
    const created = await jsonReq('POST', '/api/users', {
      username: 'ht_' + tag + '_' + suffix, password: 'htpass123', role: 'teacher', display_name: '测试教师' + tag.toUpperCase()
    }, adminToken);
    check('创建测试用户 ' + tag, created.body && created.body.code === 0 && created.body.data && created.body.data.id, JSON.stringify(created.body).slice(0, 160));
    if (created.body && created.body.code === 0) users.push(created.body.data);
  }
  const tokens = {};
  for (const u of users) {
    const login = await jsonReq('POST', '/api/auth/login', { username: u.username, password: 'htpass123' });
    if (login.body && login.body.code === 0) tokens[u.username.slice(3, 4)] = login.body.data.token;
  }
  const tokA = tokens.a, tokB = tokens.b;
  check('两个测试用户均登录成功', !!tokA && !!tokB);

  // 未登录不可读写
  const noAuth = await jsonReq('GET', '/api/headteacher/workspace');
  check('未登录读取工作区被拒绝(401)', noAuth.status === 401 && noAuth.body && noAuth.body.code === 3001, JSON.stringify(noAuth));
  const noAuthPut = await jsonReq('PUT', '/api/headteacher/workspace', { payload: { data: {}, tpl: {} } });
  check('未登录写入工作区被拒绝(401)', noAuthPut.status === 401);

  // 初次访问不存在
  const g1 = await jsonReq('GET', '/api/headteacher/workspace', undefined, tokA);
  check('新用户工作区初始不存在', g1.body && g1.body.code === 0 && g1.body.data.exists === false, JSON.stringify(g1.body).slice(0, 160));

  // A 创建独立工作区
  const putA = await jsonReq('PUT', '/api/headteacher/workspace', {
    profile: { workbench_name: 'A老师班级工作台', school: '第一中学', class_name: '高一(1)班', teacher_name: '张老师' },
    seed_sample: false,
    payload: { data: { 学校: '第一中学', 班级: '高一(1)班', 学生: [{ 姓名: '甲同学' }] }, tpl: { 请假: [] }, version: 1 }
  }, tokA);
  check('A 创建工作区成功', putA.body && putA.body.code === 0 && putA.body.data.workspace.revision === 1 &&
    putA.body.data.workspace.profile.class_name === '高一(1)班', JSON.stringify(putA.body).slice(0, 200));

  // B 的工作区仍不存在，且看不到 A 的数据
  const gB0 = await jsonReq('GET', '/api/headteacher/workspace', undefined, tokB);
  check('B 看不到 A 的工作区', gB0.body && gB0.body.data.exists === false, JSON.stringify(gB0.body).slice(0, 160));

  // B 创建自己的工作区
  const putB = await jsonReq('PUT', '/api/headteacher/workspace', {
    profile: { workbench_name: 'B老师工作台', school: '第二中学', class_name: '高二(3)班', teacher_name: '李老师' },
    payload: { data: { 学校: '第二中学', 班级: '高二(3)班', 学生: [{ 姓名: '乙同学' }] }, tpl: { 请假: [] }, version: 1 }
  }, tokB);
  check('B 创建自己的工作区成功', putB.body && putB.body.code === 0 && putB.body.data.workspace.profile.school === '第二中学');

  // 各自只读到自己的数据
  const gA = await jsonReq('GET', '/api/headteacher/workspace', undefined, tokA);
  const gB = await jsonReq('GET', '/api/headteacher/workspace', undefined, tokB);
  const wa = gA.body && gA.body.data && gA.body.data.workspace;
  const wb = gB.body && gB.body.data && gB.body.data.workspace;
  check('A 读回自己的数据且未被 B 覆盖',
    wa && wa.profile.school === '第一中学' && wa.payload.data.学生[0].姓名 === '甲同学', JSON.stringify(wa && wa.profile));
  check('B 读回自己的数据且未被 A 影响',
    wb && wb.profile.school === '第二中学' && wb.payload.data.学生[0].姓名 === '乙同学', JSON.stringify(wb && wb.profile));
  check('两个工作区相互独立(不同 slug/内容)', wa && wb && wa.slug !== wb.slug &&
    wa.profile.class_name !== wb.profile.class_name);

  // A 更新自己的数据，B 不受影响
  const putA2 = await jsonReq('PUT', '/api/headteacher/workspace', {
    profile: { workbench_name: 'A老师班级工作台', school: '第一中学', class_name: '高一(1)班', teacher_name: '张老师' },
    payload: { data: { 学校: '第一中学', 班级: '高一(1)班', 学生: [{ 姓名: '甲同学' }, { 姓名: '丙同学' }] }, tpl: { 请假: [{ 姓名: '甲同学' }] }, version: 1 }
  }, tokA);
  check('A 增量保存 revision 递增', putA2.body && putA2.body.code === 0 && putA2.body.data.workspace.revision === 2);
  const gB2 = await jsonReq('GET', '/api/headteacher/workspace', undefined, tokB);
  check('A 更新后 B 的数据不受影响', gB2.body && gB2.body.data.workspace.payload.data.学生.length === 1 &&
    gB2.body.data.workspace.profile.school === '第二中学');

  // 参数校验
  const bad = await jsonReq('PUT', '/api/headteacher/workspace', { payload: { data: [] } }, tokA);
  check('非法 payload 被校验拒绝(422)', bad.status === 422 && bad.body && bad.body.code === 1002, JSON.stringify(bad.body).slice(0, 160));

  // 页面与前端资源：个人云工作区、导入中心、手动排座、站点兼容层均已接入
  const pageResp = await fetch(BASE + '/headteacher');
  const pageHtml = await pageResp.text();
  check('工作台页面可访问并接入云工作区扩展', pageResp.status === 200 &&
    pageHtml.indexOf('headteacher-extra.js') >= 0 && pageHtml.indexOf('headteacher-extra.css') >= 0 &&
    pageHtml.indexOf('id="htGate"') >= 0 && pageHtml.indexOf('id="htOnboard"') >= 0 &&
    pageHtml.indexOf('id="htImport"') >= 0 && pageHtml.indexOf('id="wbBrand"') >= 0 &&
    pageHtml.indexOf('data-ht-tab="score" type="button">成绩 / 排名') >= 0 && pageHtml.indexOf('data-ht-tab="rank"') < 0 &&
    pageHtml.indexOf('ht-tpl-callout') >= 0 && pageHtml.indexOf('ht-tpl-btn') >= 0 && pageHtml.indexOf('htScorePreviewTpl') >= 0);
  const extraJs = await (await fetch(BASE + '/js/headteacher-extra.js')).text();
  const extraCss = await (await fetch(BASE + '/css/headteacher-extra.css')).text();
  check('排座位支持手动编辑/交换/布局/智能排座/导入导出', extraJs.indexOf('renderSeatPage') >= 0 &&
    extraJs.indexOf('saveSeatEditor') >= 0 && extraJs.indexOf('swapSeats') >= 0 &&
    extraJs.indexOf('openLayoutModal') >= 0 && extraJs.indexOf('autoArrange') >= 0 &&
    extraJs.indexOf('parseSeatText') >= 0 && extraJs.indexOf('exportSeatCsv') >= 0 && extraJs.indexOf('seatx-corridor') >= 0 && extraJs.indexOf('走廊位置') >= 0 &&
    extraJs.indexOf('parseGradeRank') >= 0 && extraJs.indexOf('applyGradeRankImport') >= 0 && extraJs.indexOf('mountScoreRankUI') >= 0 && extraJs.indexOf('排名分析') >= 0 &&
    extraJs.indexOf('renderScoreTplBox') >= 0 && extraJs.indexOf('scoreTplRows') >= 0 && extraJs.indexOf('htTplDlRoster') >= 0 && extraJs.indexOf('化学赋分') >= 0 &&
    extraJs.indexOf('语文班次') >= 0 && extraJs.indexOf('化学校次') >= 0 && extraJs.indexOf('rankField') >= 0 && extraJs.indexOf('data-rksubj') >= 0 &&
    extraJs.indexOf('ht-tpl-badge') >= 0 && extraJs.indexOf('tplColClass') >= 0 && extraJs.indexOf("openImportCenter('rank')") < 0 &&
    extraCss.indexOf('.seatx-cell') >= 0);
  check('自定义设置与导入中心逻辑存在', extraJs.indexOf('mountSettingsUI') >= 0 &&
    extraJs.indexOf('htPagesSave') >= 0 && extraJs.indexOf('applyIdentity') >= 0 &&
    extraJs.indexOf('parseStudentText') >= 0 && extraJs.indexOf('applyStudentImport') >= 0 &&
    extraJs.indexOf('renderCloudCheck') >= 0);
  const loginJs = await (await fetch(BASE + '/js/login-app.js')).text();
  const regJs = await (await fetch(BASE + '/js/register-app.js')).text();
  check('登录注册支持 next 回跳工作台', loginJs.indexOf('nextTarget') >= 0 && regJs.indexOf("nt || '/profile'") >= 0);

  // 清理测试用户（级联删除工作区）
  const db = require('../src/db');
  for (const u of users) {
    await jsonReq('DELETE', '/api/users/' + u.id, undefined, adminToken);
    db.prepare('DELETE FROM ht_workspaces WHERE user_id=?').run(u.id);
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
