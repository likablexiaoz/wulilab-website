'use strict';
/* practice-router.js — 练习会话、报告与题目标记接口 */
const { ok, ApiError, CODE, readJson, assert } = require('./http');
const pr = require('./practice-repo');
const lr = require('./learning-repo');
const repo = require('./repository');

function done(res, data, message) { ok(res, data, message); return true; }
function parseId(seg) {
  const id = Number(seg);
  assert(Number.isInteger(id) && id > 0, CODE.NOT_FOUND, '资源不存在');
  return id;
}
function visitorOf(q, body) {
  const v = (body && body.visitor_id) || q.visitor_id;
  assert(typeof v === 'string' && v.trim().length > 0 && v.length <= 128,
    CODE.VALIDATION, 'visitor_id 必填且长度不超过 128');
  return v.trim();
}

async function handle(req, res, path, method, q) {
  // 开始练习
  if (path === '/api/practice/sessions' && method === 'POST') {
    const b = await readJson(req);
    const v = visitorOf(q, b);
    assert(b.content_id, CODE.VALIDATION, 'content_id 必填');
    const cid = parseId(b.content_id);
    assert(repo.getContent(cid), CODE.NOT_FOUND, '内容不存在');
    const mode = b.mode || 'order';
    assert(['order', 'random', 'mistakes', 'timed'].includes(mode), CODE.VALIDATION, '练习模式不合法');

    // 指定题目：校验数组、数量、归属与重复项
    let explicitIds = null;
    if (b.question_ids !== undefined && b.question_ids !== null) {
      assert(Array.isArray(b.question_ids), CODE.VALIDATION, 'question_ids 必须是数组');
      assert(b.question_ids.length > 0, CODE.VALIDATION, '请至少选择一道题目');
      assert(b.question_ids.length <= 200, CODE.VALIDATION, '单次最多选择 200 道题目');
      const ids = b.question_ids.map(parseId);
      assert(new Set(ids).size === ids.length, CODE.VALIDATION, '题目重复，请去除重复项');
      const available = lr.listQuestions(cid).map(function (x) { return x.id; });
      const invalid = ids.filter(function (id) { return available.indexOf(id) < 0; });
      assert(invalid.length === 0, CODE.VALIDATION, '题目不属于当前内容：' + invalid.join(','));
      explicitIds = ids;
    }
    return done(res, pr.createSession(v, cid, mode, b.limit, explicitIds), '练习已开始');
  }
  // 会话列表
  if (path === '/api/practice/sessions' && method === 'GET') {
    const v = visitorOf(q);
    return done(res, pr.listSessions(v, q.content_id ? parseId(q.content_id) : null));
  }
  // 会话详情 / 交卷 / 报告
  let m = path.match(/^\/api\/practice\/sessions\/(\d+)$/);
  if (m && method === 'GET') {
    const s = pr.getSession(parseId(m[1]));
    assert(s, CODE.NOT_FOUND, '会话不存在');
    return done(res, s);
  }
  if (m && method === 'PUT') {
    const b = await readJson(req);
    const s = pr.submitSession(parseId(m[1]), b.time_spent);
    assert(s, CODE.NOT_FOUND, '会话不存在');
    return done(res, s, '已交卷');
  }
  m = path.match(/^\/api\/practice\/sessions\/(\d+)\/report$/);
  if (m && method === 'GET') {
    const r = pr.report(parseId(m[1]));
    assert(r, CODE.NOT_FOUND, '会话不存在');
    return done(res, r);
  }
  // 会话内答题（更新明细，同时写入 answers 便于错题本统计）
  m = path.match(/^\/api\/practice\/sessions\/(\d+)\/answers$/);
  if (m && method === 'POST') {
    const b = await readJson(req);
    const v = visitorOf(q, b);
    const sid = parseId(m[1]);
    const session = pr.getSession(sid);
    assert(session, CODE.NOT_FOUND, '会话不存在');
    assert(b.question_id, CODE.VALIDATION, 'question_id 必填');
    const qid = parseId(b.question_id);
    assert(session.items.some(function (i) { return i.question_id === qid; }), CODE.VALIDATION, '该题目不在本次练习中');
    // 复用统一判分，保证与直接答题口径一致
    const result = lr.submitAnswer(v, qid, b.choice);
    assert(result, CODE.NOT_FOUND, '题目不存在');
    const item = pr.answerItem(sid, qid, result.choice, result.correct);
    return done(res, Object.assign({}, result, { session_item: item }), '答案已记录');
  }
  // 智能提示：基于题目解析与选项说明的规则化提示（零依赖，不直接给出答案）
  if (path === '/api/practice/hint' && method === 'GET') {
    const qid = parseId(q.question_id);
    const question = lr.getQuestion(qid);
    assert(question, CODE.NOT_FOUND, '题目不存在');
    const choice = (q.choice || '').split(',').filter(Boolean).map(Number);
    const hints = [];
    if (question.option_explanations) {
      choice.forEach(function (idx) {
        const text = question.option_explanations[String(idx)];
        if (text) hints.push(text);
      });
    }
    if (!hints.length && question.explanation) {
      hints.push(question.explanation.split(/[。；;]/).filter(Boolean)[0] + '。');
    }
    if (!hints.length) hints.push('回到对应讲解步骤，重新核对关键概念后再试一次。');
    return done(res, {
      question_id: qid,
      step_index: question.step_index || null,
      hints: hints.slice(0, 3)
    });
  }
  // 题目标记（收藏/标记）
  if (path === '/api/practice/marks' && method === 'GET') {
    return done(res, pr.listMarks(visitorOf(q)));
  }
  if (path === '/api/practice/marks' && method === 'POST') {
    const b = await readJson(req);
    const v = visitorOf(q, b);
    assert(b.question_id, CODE.VALIDATION, 'question_id 必填');
    const qid = parseId(b.question_id);
    assert(lr.getQuestion(qid), CODE.NOT_FOUND, '题目不存在');
    return done(res, pr.toggleMark(v, qid));
  }
  return false;
}

module.exports = { handle };
