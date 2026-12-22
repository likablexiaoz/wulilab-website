'use strict';
const { ok, ApiError, CODE, readJson, assert } = require('./http');
const lr = require('./learning-repo');
const lx = require('./learn-extras');
const cr = require('./course-repo');
const repo = require('./repository');

// 发送成功响应并明确返回「已处理」，避免外层 router 重复发响应
function done(res, data, message) { ok(res, data, message); return true; }

function parseId(seg) {
  const id = Number(seg);
  assert(Number.isInteger(id) && id > 0, CODE.NOT_FOUND, '资源不存在');
  return id;
}

// 匿名访客标识：GET 从 query 取，写操作从 body 或 query 取
function visitorOf(q, body) {
  const v = (body && body.visitor_id) || q.visitor_id;
  assert(typeof v === 'string' && v.trim().length > 0 && v.length <= 128,
    CODE.VALIDATION, 'visitor_id 必填且长度不超过 128', { visitor_id: '匿名访客标识不能为空' });
  return v.trim();
}

function assertContent(id) {
  assert(repo.getContent(id), CODE.NOT_FOUND, '内容不存在');
}

// 题目写入校验：支持 single/multiple/judge/blank 四种题型
function validateQuestion(input) {
  const b = input || {};
  assert(typeof b.stem === 'string' && b.stem.trim(), CODE.VALIDATION, '题干不能为空', { stem: '请输入题干' });
  const qtype = b.type || 'single';
  assert(['single', 'multiple', 'judge', 'blank'].includes(qtype), CODE.VALIDATION, '题目类型不合法');

  if (qtype === 'blank') {
    // 填空题：答案为文本数组，允许多个可接受答案（忽略大小写与首尾空格）
    const ans = Array.isArray(b.answer) ? b.answer : [b.answer];
    assert(ans.some((x) => typeof x === 'string' && x.trim()), CODE.VALIDATION, '必须指定答案', { answer: '请填写答案' });
    return Object.assign({}, b, {
      type: qtype,
      options: Array.isArray(b.options) ? b.options : [],
      answer: ans.map((x) => String(x).trim())
    });
  }

  const options = Array.isArray(b.options) ? b.options : [];
  // 注意：两个分支相同，判断题未做差异化校验（审计发现的问题，未改逻辑）
  const needCount = qtype === 'judge' ? 2 : 2;
  assert(options.length >= needCount, CODE.VALIDATION, '至少提供两个选项', { options: '选项至少 2 个' });
  assert(Array.isArray(b.answer) && b.answer.length >= 1, CODE.VALIDATION, '必须指定答案', { answer: '请设置正确答案' });
  const answerIdx = b.answer.map(Number);
  assert(answerIdx.every((i) => Number.isInteger(i) && i >= 0 && i < options.length),
    CODE.VALIDATION, '答案下标超出选项范围');
  assert(qtype !== 'single' && qtype !== 'judge' || answerIdx.length === 1,
    CODE.VALIDATION, '单选/判断题只能有一个答案');
  return Object.assign({}, b, { type: qtype, answer: answerIdx });
}

/*
 * 处理学习数据路由。返回 true 表示已匹配并处理，false 表示不属于本模块。
 */
// 学习数据总路由：把进度/收藏/笔记/题目/答题等请求分派给对应仓储函数
async function handle(req, res, path, method, q) {
  // ---------- 学习汇总 ----------
  let m = path.match(/^\/api\/learning\/summary$/);
  if (m && method === 'GET') {
    return done(res, lr.summary(visitorOf(q)));
  }

  // ---------- 进度 ----------
  m = path.match(/^\/api\/learning\/progress$/);
  if (m) {
    if (method === 'GET') {
      const v = visitorOf(q);
      const cid = q.content_id ? parseId(q.content_id) : null;
      return done(res, cid ? (lr.getProgress(v, cid) ? [lr.getProgress(v, cid)] : []) : lr.listProgress(v));
    }
    if (method === 'PUT' || method === 'POST') {
      const b = await readJson(req);
      const v = visitorOf(q, b);
      assert(b.content_id, CODE.VALIDATION, 'content_id 必填', { content_id: '内容 ID 不能为空' });
      const cid = parseId(b.content_id);
      assertContent(cid);
      if (b.status !== undefined) {
        assert(['in_progress', 'completed'].includes(b.status), CODE.VALIDATION, '进度状态值不合法');
      }
      return done(res, lr.upsertProgress(v, cid, b), '进度已保存');
    }
  }

  // ---------- 收藏 ----------
  m = path.match(/^\/api\/learning\/favorites$/);
  if (m) {
    if (method === 'GET') return done(res, lr.listFavorites(visitorOf(q)));
    if (method === 'POST') {
      const b = await readJson(req);
      const v = visitorOf(q, b);
      assert(b.content_id, CODE.VALIDATION, 'content_id 必填', { content_id: '内容 ID 不能为空' });
      const cid = parseId(b.content_id);
      assertContent(cid);
      return done(res, lr.addFavorite(v, cid), '已收藏');
    }
    if (method === 'DELETE') {
      const v = visitorOf(q);
      assert(q.content_id, CODE.VALIDATION, 'content_id 必填（查询参数）');
      const removed = lr.removeFavorite(v, parseId(q.content_id));
      assert(removed, CODE.NOT_FOUND, '收藏记录不存在');
      return done(res, null, '已取消收藏');
    }
  }

  // ---------- 笔记 ----------
  m = path.match(/^\/api\/learning\/notes$/);
  if (m) {
    if (method === 'GET') {
      const v = visitorOf(q);
      return done(res, lr.listNotes(v, q.content_id ? parseId(q.content_id) : null));
    }
    if (method === 'POST') {
      const b = await readJson(req);
      const v = visitorOf(q, b);
      assert(b.content_id, CODE.VALIDATION, 'content_id 必填', { content_id: '内容 ID 不能为空' });
      const cid = parseId(b.content_id);
      assertContent(cid);
      assert(typeof b.body === 'string' && b.body.trim(), CODE.VALIDATION, '笔记正文不能为空', { body: '请输入笔记内容' });
      return done(res, lr.createNote(v, cid, b), '笔记已创建');
    }
  }
  m = path.match(/^\/api\/learning\/notes\/(\d+)$/);
  if (m) {
    const id = parseId(m[1]);
    if (method === 'GET') {
      const note = lr.getNote(visitorOf(q), id);
      assert(note, CODE.NOT_FOUND, '笔记不存在');
      return done(res, note);
    }
    if (method === 'PUT') {
      const b = await readJson(req);
      if (b.body !== undefined) {
        assert(typeof b.body === 'string' && b.body.trim(), CODE.VALIDATION, '笔记正文不能为空', { body: '请输入笔记内容' });
      }
      const v = visitorOf(q, b);
      const updated = lr.updateNote(v, id, b);
      assert(updated, CODE.NOT_FOUND, '笔记不存在');
      return done(res, updated, '笔记已更新');
    }
    if (method === 'DELETE') {
      const removed = lr.deleteNote(visitorOf(q), id);
      assert(removed, CODE.NOT_FOUND, '笔记不存在');
      return done(res, null, '笔记已删除');
    }
  }

  // ---------- 题目（阶段 3：开放写入） ----------
  m = path.match(/^\/api\/learning\/questions$/);
  if (m) {
    if (method === 'GET') {
      const list = lr.listQuestions(q.content_id ? parseId(q.content_id) : null);
      const counts = lr.countAnimationsByQuestion();
      list.forEach(function (item) { item.animation_count = counts[item.id] || 0; });
      return done(res, list);
    }
    if (method === 'POST') {
      const b = await readJson(req);
      assert(b.content_id, CODE.VALIDATION, 'content_id 必填', { content_id: '内容 ID 不能为空' });
      const cid = parseId(b.content_id);
      assertContent(cid);
      const data = validateQuestion(b);
      return done(res, lr.createQuestion(cid, data), '题目已创建');
    }
  }
  m = path.match(/^\/api\/learning\/questions\/(\d+)$/);
  if (m) {
    const id = parseId(m[1]);
    if (method === 'GET') {
      const qst = lr.getQuestion(id);
      assert(qst, CODE.NOT_FOUND, '题目不存在');
      return done(res, qst);
    }
    if (method === 'PUT') {
      const cur = lr.getQuestion(id);
      assert(cur, CODE.NOT_FOUND, '题目不存在');
      const b = await readJson(req);
      // 局部更新也要与现有选项/答案一起校验，避免只改解析时误判
      const data = validateQuestion(Object.assign({}, cur, b));
      const updated = lr.updateQuestion(id, data);
      return done(res, updated, '题目已更新');
    }
    if (method === 'DELETE') {
      const removed = lr.deleteQuestion(id);
      assert(removed, CODE.NOT_FOUND, '题目不存在');
      return done(res, null, '题目已删除');
    }
  }

  // ---------- 题目关联动画 ----------
  m = path.match(/^\/api\/learning\/questions\/(\d+)\/animations$/);
  if (m) {
    const qid = parseId(m[1]);
    assert(lr.getQuestion(qid), CODE.NOT_FOUND, '题目不存在');
    if (method === 'GET') return done(res, lr.listAnimations(qid));
    if (method === 'POST') {
      const b = await readJson(req);
      const type = b.source_type || 'html';
      assert(['html', 'link'].includes(type), CODE.VALIDATION, '动画类型不合法');
      assert(typeof b.content === 'string' && b.content.trim(), CODE.VALIDATION, '动画内容不能为空', { content: '请填写动画代码或链接' });
      if (type === 'link') {
        assert(/^(\/geogebra\/|https?:\/\/)/.test(b.content.trim()),
          CODE.VALIDATION, '链接必须是 /geogebra/ 开头的站内资源或 http(s) 地址');
      }
      return done(res, lr.createAnimation(qid, Object.assign({}, b, { source_type: type })), '动画已添加');
    }
  }
  m = path.match(/^\/api\/learning\/animations\/(\d+)$/);
  if (m) {
    const aid = parseId(m[1]);
    const cur = lr.getAnimation(aid);
    assert(cur, CODE.NOT_FOUND, '动画不存在');
    if (method === 'GET') return done(res, cur);
    if (method === 'PUT') {
      const b = await readJson(req);
      const type = b.source_type || cur.source_type;
      assert(['html', 'link'].includes(type), CODE.VALIDATION, '动画类型不合法');
      const content = b.content !== undefined ? b.content : cur.content;
      assert(typeof content === 'string' && content.trim(), CODE.VALIDATION, '动画内容不能为空');
      if (type === 'link') {
        assert(/^(\/geogebra\/|https?:\/\/)/.test(content.trim()),
          CODE.VALIDATION, '链接必须是 /geogebra/ 开头的站内资源或 http(s) 地址');
      }
      return done(res, lr.updateAnimation(aid, Object.assign({}, b, { source_type: type, content: content })), '动画已更新');
    }
    if (method === 'DELETE') {
      lr.deleteAnimation(aid);
      return done(res, null, '动画已删除');
    }
  }

  // ---------- 答题 ----------
  m = path.match(/^\/api\/learning\/answers$/);
  if (m) {
    if (method === 'GET') {
      const v = visitorOf(q);
      return done(res, lr.listAnswers(v, q.content_id ? parseId(q.content_id) : null));
    }
    if (method === 'POST') {
      const b = await readJson(req);
      const v = visitorOf(q, b);
      assert(b.question_id, CODE.VALIDATION, 'question_id 必填', { question_id: '题目 ID 不能为空' });
      assert(b.choice !== undefined && b.choice !== null, CODE.VALIDATION, 'choice 必填', { choice: '请提交答案' });
      const qid = parseId(b.question_id);
      const question = lr.getQuestion(qid);
      assert(question, CODE.NOT_FOUND, '题目不存在');
      let choice;
      if (question.type === 'blank') {
        choice = Array.isArray(b.choice) ? b.choice : [b.choice];
        assert(choice.some((x) => String(x == null ? '' : x).trim()), CODE.VALIDATION, '答案不能为空');
      } else {
        assert(Array.isArray(b.choice), CODE.VALIDATION, 'choice 必须是数组', { choice: '请提交选项数组' });
        choice = b.choice.map(Number);
        assert(choice.every((i) => Number.isInteger(i) && i >= 0 && i < question.options.length),
          CODE.VALIDATION, '选项下标超出范围');
        assert(question.type !== 'single' && question.type !== 'judge' || choice.length === 1,
          CODE.VALIDATION, '单选/判断题只能选择一个选项');
      }
      const result = lr.submitAnswer(v, qid, choice);
      return done(res, result, '答案已提交');
    }
  }

  // 错题本（教学增强）
  if (path === '/api/learning/mistakes' && method === 'GET') {
    const v = visitorOf(q);
    const cid = q.content_id;
    return done(res, cr.mistakes(v, cid ? parseId(cid) : null));
  }

  // ---------- 教学支持增强 ----------
  // 公式收藏
  if (path === '/api/learning/formula-bookmarks' && method === 'GET') {
    return done(res, lx.listFormulaBookmarks(visitorOf(q)));
  }
  if (path === '/api/learning/formula-bookmarks' && method === 'POST') {
    const b = await readJson(req);
    const v = visitorOf(q, b);
    assert(b.name && b.expression, CODE.VALIDATION, '公式名称与表达式必填');
    return done(res, lx.toggleFormulaBookmark(v, String(b.name).trim(), String(b.expression).trim(), b.note || ''));
  }

  // 步骤批注
  if (path === '/api/learning/step-notes' && method === 'GET') {
    const v = visitorOf(q);
    assert(q.content_id, CODE.VALIDATION, 'content_id 必填');
    return done(res, lx.listStepNotes(v, parseId(q.content_id)));
  }
  if (path === '/api/learning/step-notes' && method === 'POST') {
    const b = await readJson(req);
    const v = visitorOf(q, b);
    assert(b.content_id, CODE.VALIDATION, 'content_id 必填');
    assert(b.step_index !== undefined, CODE.VALIDATION, 'step_index 必填');
    assert(typeof b.body === 'string' && b.body.trim(), CODE.VALIDATION, '批注内容不能为空');
    return done(res, lx.saveStepNote(v, parseId(b.content_id), Number(b.step_index), b.body.trim()), '批注已保存');
  }
  m = path.match(/^\/api\/learning\/step-notes\/(\d+)$/);
  if (m && method === 'DELETE') {
    const okDel = lx.deleteStepNote(visitorOf(q), parseId(m[1]));
    assert(okDel, CODE.NOT_FOUND, '批注不存在');
    return done(res, null, '批注已删除');
  }

  // 掌握度自评
  if (path === '/api/learning/mastery' && method === 'GET') {
    const v = visitorOf(q);
    assert(q.content_id, CODE.VALIDATION, 'content_id 必填');
    return done(res, lx.listMastery(v, parseId(q.content_id)));
  }
  if (path === '/api/learning/mastery' && method === 'POST') {
    const b = await readJson(req);
    const v = visitorOf(q, b);
    assert(b.content_id, CODE.VALIDATION, 'content_id 必填');
    assert(b.step_index !== undefined, CODE.VALIDATION, 'step_index 必填');
    const level = Number(b.level);
    assert(Number.isInteger(level) && level >= 1 && level <= 3, CODE.VALIDATION, '掌握度须为 1-3');
    return done(res, lx.rateMastery(v, parseId(b.content_id), Number(b.step_index), level), '自评已保存');
  }

  // 实验数据记录
  if (path === '/api/learning/experiment-logs' && method === 'GET') {
    const v = visitorOf(q);
    assert(q.content_id, CODE.VALIDATION, 'content_id 必填');
    return done(res, lx.listExperimentLogs(v, parseId(q.content_id)));
  }
  if (path === '/api/learning/experiment-logs' && method === 'POST') {
    const b = await readJson(req);
    const v = visitorOf(q, b);
    assert(b.content_id, CODE.VALIDATION, 'content_id 必填');
    assert(Array.isArray(b.rows), CODE.VALIDATION, 'rows 必须是数组');
    assert(b.rows.length <= 200, CODE.VALIDATION, '单次最多记录 200 行');
    return done(res, lx.saveExperimentLog(v, parseId(b.content_id), b.title || '', b.rows, b.id), '实验数据已保存');
  }
  m = path.match(/^\/api\/learning\/experiment-logs\/(\d+)$/);
  if (m && method === 'DELETE') {
    const okDel = lx.deleteExperimentLog(visitorOf(q), parseId(m[1]));
    assert(okDel, CODE.NOT_FOUND, '实验记录不存在');
    return done(res, null, '实验记录已删除');
  }

  return false;
}

module.exports = { handle, visitorOf };
