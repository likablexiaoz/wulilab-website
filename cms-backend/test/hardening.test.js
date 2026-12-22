'use strict';
// Node 版稳定性加固回归：node test/hardening.test.js
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const db = require('../src/db');
const { authHeaders } = require('./_auth');

async function call(method, p, body) {
  const opt = { method, headers: await authHeaders() };
  if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + p, opt);
  return { http: res.status, ...(await res.json()) };
}
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
function read(rel) { return fs.readFileSync(path.join(__dirname, '..', '..', rel), 'utf8'); }

(async () => {
  console.log('\n== Node 版稳定性加固回归 ==');
  const VID = 'hardening-' + Date.now();
  let cid = null, qid = null, nid = null;

  try {
    // ---------- 题目更新校验 ----------
    const c = await call('POST', '/api/contents', { title: '加固测试内容', body: 'x', status: 'published' });
    check('测试内容创建', c.code === 0, JSON.stringify(c));
    cid = c.data && c.data.id;

    const q = await call('POST', '/api/learning/questions', {
      content_id: cid, type: 'single', stem: '加固测试题',
      options: ['A', 'B', 'C', 'D'], answer: [1], explanation: '原始解析'
    });
    check('测试题目创建', q.code === 0, JSON.stringify(q));
    qid = q.data && q.data.id;

    const badQ = await call('PUT', '/api/learning/questions/' + qid, { answer: [9] });
    check('题目更新拒绝越界答案', badQ.code === 1002, JSON.stringify(badQ));
    const badQ2 = await call('PUT', '/api/learning/questions/' + qid, { type: 'single', answer: [0, 1] });
    check('题目更新拒绝单选多答案', badQ2.code === 1002, JSON.stringify(badQ2));

    const partialQ = await call('PUT', '/api/learning/questions/' + qid, { explanation: '更新后的解析' });
    check('题目局部更新保留原选项与答案',
      partialQ.code === 0 && partialQ.data.options.length === 4 && partialQ.data.answer[0] === 1,
      JSON.stringify(partialQ.data));

    // ---------- 作答校验 ----------
    const badA1 = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qid, choice: [9] });
    check('作答拒绝越界选项', badA1.code === 1002, JSON.stringify(badA1));
    const badA2 = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qid, choice: [0, 1] });
    check('作答拒绝单选多选', badA2.code === 1002, JSON.stringify(badA2));
    const goodA = await call('POST', '/api/learning/answers', { visitor_id: VID, question_id: qid, choice: [1] });
    check('合法作答正常判分', goodA.code === 0 && goodA.data.correct === true, JSON.stringify(goodA));

    // ---------- 笔记更新 ----------
    const n = await call('POST', '/api/learning/notes', { visitor_id: VID, content_id: cid, body: '原始笔记内容' });
    check('测试笔记创建', n.code === 0, JSON.stringify(n));
    nid = n.data && n.data.id;
    const badN = await call('PUT', '/api/learning/notes/' + nid, { visitor_id: VID, body: '   ' });
    check('笔记更新拒绝空正文', badN.code === 1002, JSON.stringify(badN));
    const partialN = await call('PUT', '/api/learning/notes/' + nid, { visitor_id: VID, title: '新标题' });
    check('笔记局部更新不丢正文',
      partialN.code === 0 && partialN.data.body === '原始笔记内容', JSON.stringify(partialN.data));

    // ---------- 进度增量语义 ----------
    await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: cid, status: 'in_progress', time_spent: 5 });
    await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: cid, status: 'in_progress', time_spent: 5 });
    const pg = await call('GET', '/api/learning/progress?visitor_id=' + VID + '&content_id=' + cid);
    check('进度时长按增量累加', pg.code === 0 && pg.data[0].time_spent === 10, JSON.stringify(pg.data));

    // ---------- 已完成状态不被播放上报回退 ----------
    await call('PUT', '/api/learning/progress', { visitor_id: VID, content_id: cid, status: 'completed', time_spent: 0 });
    await call('PUT', '/api/learning/progress', {
      visitor_id: VID, content_id: cid, status: 'in_progress', last_pos: 1.2, time_spent: 1
    });
    const pg2 = await call('GET', '/api/learning/progress?visitor_id=' + VID + '&content_id=' + cid);
    check('播放上报不回退已完成状态', pg2.code === 0 && pg2.data[0].status === 'completed', JSON.stringify(pg2.data));

    // ---------- 演示配置可写 ----------
    const cfgSave = await call('PUT', '/api/contents/' + cid + '/demo-config', {
      demo_key: 'freefall', duration: 8, params: [{ key: 'h', label: '高度', default: 20 }],
      presets: [], steps: [{ title: '释放', text: '观察下落', time: 0 }],
      compare: {}, formulas: [], metrics: [], exercise: {}
    });
    check('演示配置写入', cfgSave.code === 0 && cfgSave.data.demo_key === 'freefall', JSON.stringify(cfgSave));
    const cfgGet = await call('GET', '/api/contents/' + cid + '/demo-config');
    check('演示配置读回', cfgGet.code === 0 && cfgGet.data.duration === 8 && cfgGet.data.params.length === 1);
    const cfgBad = await call('PUT', '/api/contents/' + cid + '/demo-config', { demo_key: 'x', params: 'not-array' });
    check('演示配置类型校验', cfgBad.code === 1002, JSON.stringify(cfgBad));

    // ---------- 分类可编辑 ----------
    const cat = await call('POST', '/api/categories', {
      name: '加固测试分类', slug: 'hardening-' + Date.now(), description: '临时', sort_order: 9
    });
    check('分类创建', cat.code === 0, JSON.stringify(cat));
    if (cat.code === 0) {
      const catUp = await call('PUT', '/api/categories/' + cat.data.id, { name: '加固测试分类（改）', sort_order: 3 });
      check('分类更新', catUp.code === 0 && catUp.data.name.indexOf('改') >= 0 && catUp.data.slug === cat.data.slug,
        JSON.stringify(catUp));
      const catDel = await call('DELETE', '/api/categories/' + cat.data.id);
      check('分类删除', catDel.code === 0);
    }

    // ---------- 损坏 ZIP 不返回 500 ----------
    const badZip = await call('POST', '/api/assets/upload', { content_id: cid, zip_base64: 'bm90LWEtemlw' });
    check('损坏 ZIP 返回 422 而非 500', badZip.code === 1002 && badZip.http === 422, JSON.stringify(badZip));

    // ---------- 题目动画 CRUD ----------
    const anim = await call('POST', '/api/learning/questions/' + qid + '/animations', {
      title: '测试动画', source_type: 'link', content: '/geogebra/bx1-ch2.html', sort_order: 1
    });
    check('题目动画新增', anim.code === 0 && anim.data.id > 0, JSON.stringify(anim));
    const animId = anim.data && anim.data.id;
    const animList = await call('GET', '/api/learning/questions/' + qid + '/animations');
    check('题目动画列表', animList.code === 0 && animList.data.length === 1);
    const animUp = await call('PUT', '/api/learning/animations/' + animId, { title: '测试动画（改）' });
    check('题目动画编辑', animUp.code === 0 && animUp.data.title.indexOf('改') >= 0);
    const badAnim = await call('POST', '/api/learning/questions/' + qid + '/animations', {
      title: '非法链接', source_type: 'link', content: 'javascript:alert(1)'
    });
    check('题目动画拒绝非法链接', badAnim.code === 1002, JSON.stringify(badAnim));
    const animDel = await call('DELETE', '/api/learning/animations/' + animId);
    check('题目动画删除', animDel.code === 0);

    // ---------- 三阶段：讲练映射 / 题型 / 会话 / 标记 / 提示 ----------
    const stepQ = await call('POST', '/api/learning/questions', {
      content_id: cid, type: 'judge', stem: '测试判断题', options: ['正确', '错误'],
      answer: [0], step_index: 1, allow_retry: 1,
      option_explanations: { 0: '这是正确选项', 1: '这是错误选项' }
    });
    check('判断题带讲练映射创建', stepQ.code === 0 && stepQ.data.step_index === 1 && stepQ.data.allow_retry === 1,
      JSON.stringify(stepQ));
    const judgeId = stepQ.data && stepQ.data.id;
    const blankQ = await call('POST', '/api/learning/questions', {
      content_id: cid, type: 'blank', stem: '测试填空题', options: [], answer: ['自由落体']
    });
    check('填空题创建', blankQ.code === 0 && blankQ.data.type === 'blank', JSON.stringify(blankQ));
    const blankAns = await call('POST', '/api/learning/answers', {
      visitor_id: VID, question_id: blankQ.data.id, choice: ['自由落体']
    });
    check('填空题文本判分', blankAns.code === 0 && blankAns.data.correct === true, JSON.stringify(blankAns));

    const V2 = VID + '-session';
    const sess = await call('POST', '/api/practice/sessions?visitor_id=' + V2,
      { content_id: cid, mode: 'order', visitor_id: V2 });
    check('练习会话创建', sess.code === 0 && sess.data.total >= 1 && sess.data.items.length >= 1, JSON.stringify(sess));
    const sessId = sess.data && sess.data.id;
    const firstQ = sess.data.items[0].question_id;
    const sessAns = await call('POST', '/api/practice/sessions/' + sessId + '/answers?visitor_id=' + V2,
      { question_id: firstQ, choice: [0], visitor_id: V2 });
    check('会话内答题记录', sessAns.code === 0 && sessAns.data.session_item.attempts === 1, JSON.stringify(sessAns));
    const submitted = await call('PUT', '/api/practice/sessions/' + sessId, { time_spent: 12 });
    check('交卷', submitted.code === 0 && submitted.data.status === 'submitted');
    const report = await call('GET', '/api/practice/sessions/' + sessId + '/report');
    check('练习报告', report.code === 0 && report.data.accuracy >= 0 && Array.isArray(report.data.weak_steps));
    const mark = await call('POST', '/api/practice/marks?visitor_id=' + V2,
      { question_id: firstQ, visitor_id: V2 });
    check('题目标记切换', mark.code === 0 && typeof mark.data.marked === 'boolean');
    const hint = await call('GET', '/api/practice/hint?question_id=' + judgeId + '&choice=1');
    check('规则化提示', hint.code === 0 && hint.data.hints.length > 0 && hint.data.step_index === 1, JSON.stringify(hint));

    // ---------- 讲解练习增强：公式/批注/掌握度/实验/限时 ----------
    const EV = VID + '-extras';
    const bm = await call('POST', '/api/learning/formula-bookmarks?visitor_id=' + EV,
      { visitor_id: EV, name: '测试公式', expression: 'F=ma' });
    check('公式收藏切换', bm.code === 0 && bm.data.marked === true, JSON.stringify(bm));
    const bmList = await call('GET', '/api/learning/formula-bookmarks?visitor_id=' + EV);
    check('公式收藏列表', bmList.code === 0 && bmList.data.length === 1);

    const sn = await call('POST', '/api/learning/step-notes?visitor_id=' + EV,
      { visitor_id: EV, content_id: cid, step_index: 1, body: '测试批注' });
    check('步骤批注保存', sn.code === 0 && sn.data.body === '测试批注', JSON.stringify(sn));
    const snList = await call('GET', '/api/learning/step-notes?visitor_id=' + EV + '&content_id=' + cid);
    check('步骤批注列表', snList.code === 0 && snList.data.length === 1);
    const snDel = await call('DELETE', '/api/learning/step-notes/' + sn.data.id + '?visitor_id=' + EV);
    check('步骤批注删除', snDel.code === 0);

    const ma = await call('POST', '/api/learning/mastery?visitor_id=' + EV,
      { visitor_id: EV, content_id: cid, step_index: 0, level: 2 });
    check('掌握度自评', ma.code === 0 && ma.data.level === 2, JSON.stringify(ma));
    const maBad = await call('POST', '/api/learning/mastery?visitor_id=' + EV,
      { visitor_id: EV, content_id: cid, step_index: 0, level: 9 });
    check('掌握度范围校验', maBad.code === 1002);

    const el = await call('POST', '/api/learning/experiment-logs?visitor_id=' + EV,
      { visitor_id: EV, content_id: cid, title: '测试实验', rows: [['1', '2', '3']] });
    check('实验记录保存', el.code === 0 && el.data.rows.length === 1, JSON.stringify(el));
    const elList = await call('GET', '/api/learning/experiment-logs?visitor_id=' + EV + '&content_id=' + cid);
    check('实验记录列表', elList.code === 0 && elList.data.length === 1);

    const timed = await call('POST', '/api/practice/sessions?visitor_id=' + EV,
      { visitor_id: EV, content_id: cid, mode: 'timed', limit: 1 });
    check('限时练习会话', timed.code === 0 && timed.data.mode === 'timed', JSON.stringify(timed));

    // ---------- 习题选择 ----------
    const pool = await call('GET', '/api/learning/questions?content_id=' + cid);
    const pickIds = pool.data.slice(0, Math.min(2, pool.data.length)).map(function (x) { return x.id; });
    if (pickIds.length) {
      const picked = await call('POST', '/api/practice/sessions?visitor_id=' + EV,
        { visitor_id: EV, content_id: cid, mode: 'order', question_ids: pickIds });
      check('按选题建会话', picked.code === 0 &&
        JSON.stringify(picked.data.question_ids) === JSON.stringify(pickIds), JSON.stringify(picked.data));
      const dup = await call('POST', '/api/practice/sessions?visitor_id=' + EV,
        { visitor_id: EV, content_id: cid, mode: 'order', question_ids: [pickIds[0], pickIds[0]] });
      check('重复选题被拒绝', dup.code === 1002, JSON.stringify(dup));
    }
    const emptyPick = await call('POST', '/api/practice/sessions?visitor_id=' + EV,
      { visitor_id: EV, content_id: cid, mode: 'order', question_ids: [] });
    check('空选题被拒绝', emptyPick.code === 1002);
    const alien = await call('POST', '/api/practice/sessions?visitor_id=' + EV,
      { visitor_id: EV, content_id: cid, mode: 'order', question_ids: [999999] });
    check('非本题目被拒绝', alien.code === 1002);

    // ---------- 静态契约（前端接线与部署） ----------
    const loader = read('physics-demo/js/config-loader.js');
    const lc = read('physics-demo/js/learning-client.js');
    check('引擎接口默认同源',
      loader.indexOf("window.CMS_API_BASE || 'http://127.0.0.1:8787'") < 0 &&
      lc.indexOf("window.CMS_API_BASE || 'http://127.0.0.1:8787'") < 0 &&
      loader.indexOf("typeof window.CMS_API_BASE === 'string'") >= 0);
    check('进度时长只上报增量', lc.indexOf('takeTimeDelta') >= 0 && lc.indexOf('time_spent: takeTimeDelta()') >= 0);
    const learn = read('web/js/learn-app.js');
    check('练习页恢复历史作答', learn.indexOf('/api/learning/answers?visitor_id=') >= 0);
    const profile = read('web/js/profile-app.js');
    check('学习中心写操作使用统一签名',
      profile.indexOf("api('DELETE'") < 0 && profile.indexOf("api('PUT'") < 0 && profile.indexOf("method: 'DELETE'") >= 0);
    check('首页功能总览已接线', read('web/index.html').indexOf('featureHub') >= 0 && read('web/index.html').indexOf('/js/feature-hub.js') >= 0);
    const doc = read('cms-backend/docs/API.md');
    check('接口文档已去除过期描述', doc.indexOf('当前未实现') < 0 && doc.indexOf('当前未接入鉴权') < 0);
    check('停用账号令牌即时失效', read('cms-backend/src/auth.js').indexOf("u.status !== 'active'") >= 0);
    check('ZIP 解压后二次校验', read('cms-backend/src/assets.js').indexOf('解压后必须二次校验') >= 0);
  } finally {
    // ---------- 清理 ----------
    if (nid) db.prepare('DELETE FROM notes WHERE id=?').run(nid);
    if (qid) db.prepare('DELETE FROM answers WHERE question_id=?').run(qid);
    db.prepare('DELETE FROM answers WHERE visitor_id=?').run(VID + '-session');
    db.prepare('DELETE FROM question_marks WHERE visitor_id=?').run(VID + '-session');
    db.prepare('DELETE FROM practice_sessions WHERE visitor_id=?').run(VID + '-session');
    db.prepare('DELETE FROM formula_bookmarks WHERE visitor_id=?').run(VID + '-extras');
    db.prepare('DELETE FROM step_notes WHERE visitor_id=?').run(VID + '-extras');
    db.prepare('DELETE FROM mastery_ratings WHERE visitor_id=?').run(VID + '-extras');
    db.prepare('DELETE FROM experiment_logs WHERE visitor_id=?').run(VID + '-extras');
    db.prepare('DELETE FROM practice_sessions WHERE visitor_id=?').run(VID + '-extras');
    db.prepare('DELETE FROM practice_sessions WHERE visitor_id=?').run('qsel-test');
    if (cid) {
      db.prepare('DELETE FROM progress WHERE content_id=?').run(cid);
      db.prepare('DELETE FROM questions WHERE content_id=?').run(cid);
      db.prepare('DELETE FROM notes WHERE content_id=?').run(cid);
      db.prepare('DELETE FROM favorites WHERE content_id=?').run(cid);
      const r = db.prepare('DELETE FROM contents WHERE id=?').run(cid);
      check('测试数据已清理', r.changes === 1);
    }
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
