'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  let contents = [];
  let draft = null;

  async function api(method, path, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    try { return await window.AdminAuth.request(path, opt); }
    catch (e) { toast('网络错误：' + e.message); return { code: -1, message: e.message }; }
  }
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200); }
  function esc(s) { return window.AdminUtils.escapeHtml(s == null ? '' : String(s)); }

  async function loadContents() {
    const r = await api('GET', '/api/contents?status=published&pageSize=100');
    contents = r.code === 0 ? (r.data.list || []) : [];
    const opts = contents.map((c) => '<option value="' + c.id + '">' + esc(c.title) + '</option>').join('');
    $('stepContent').innerHTML = opts || '<option value="">暂无已发布演示</option>';
    $('varContent').innerHTML = opts || '<option value="">暂无已发布演示</option>';
    await loadSteps();
    await loadVariations();
  }

  function stepRow(s) {
    const phase = s.phase || 'observe';
    return '<div class="form-row step-row" data-phase="' + phase + '">' +
      '<div class="row-head"><select class="sel step-phase">' +
      ['predict','observe','explain','verify','transfer'].map((p) =>
        '<option value="' + p + '"' + (p === phase ? ' selected' : '') + '>' +
        ({predict:'预测',observe:'观察',explain:'解释',verify:'验证',transfer:'迁移'}[p]) + '</option>').join('') +
      '</select><input class="step-title" value="' + esc(s.title) + '" placeholder="步骤标题">' +
      '<input class="step-duration" type="number" value="' + Number(s.duration || 0) + '" placeholder="秒">' +
      '<button class="link-btn red remove-step" type="button">删除</button></div>' +
      '<textarea class="step-prompt" rows="2" placeholder="画面提示 / 学生任务">' + esc(s.prompt) + '</textarea>' +
      '<textarea class="step-narration" rows="2" placeholder="旁白与停顿点">' + esc(s.narration) + '</textarea></div>';
  }
  async function loadSteps() {
    const id = $('stepContent').value;
    if (!id) { $('stepRows').innerHTML = ''; return; }
    const r = await api('GET', '/api/demo-steps?content_id=' + id);
    const list = r.code === 0 ? (r.data || []) : [];
    $('stepRows').innerHTML = list.length ? list.map(stepRow).join('') :
      stepRow({ phase: 'predict', title: '先看后想', prompt: '', narration: '', duration: 30 });
  }
  function collectSteps() {
    return Array.prototype.map.call($('stepRows').querySelectorAll('.step-row'), function (row) {
      return {
        phase: row.querySelector('.step-phase').value,
        title: row.querySelector('.step-title').value.trim(),
        prompt: row.querySelector('.step-prompt').value.trim(),
        narration: row.querySelector('.step-narration').value.trim(),
        duration: Number(row.querySelector('.step-duration').value) || 0
      };
    });
  }

  function varRow(v) {
    return '<div class="extra-row"><b>' + esc(v.stem) + '</b><div>' + esc(v.answer) +
      '</div><small>' + esc(v.target) + '</small> <button class="link-btn red" data-var-del="' + v.id + '">删除</button></div>';
  }
  async function loadVariations() {
    const id = $('varContent').value;
    if (!id) { $('varList').innerHTML = ''; return; }
    const r = await api('GET', '/api/variations?content_id=' + id);
    const list = r.code === 0 ? (r.data || []) : [];
    $('varList').innerHTML = list.length ? list.map(varRow).join('') : '<div class="empty">暂无变式训练</div>';
  }

  function generateDraft() {
    const title = $('planTitle').value.trim();
    const conditions = $('planConditions').value.trim();
    const law = $('planLaw').value.trim();
    const wrong = $('planWrong').value.trim();
    if (!title) { toast('请填写题目标题'); return null; }
    const steps = [
      { phase: 'predict', title: title + '：先做判断', prompt: conditions || '读题后先预测现象与方向。', narration: '先暴露直觉与错误前概念。', duration: 40 },
      { phase: 'observe', title: '观察关键过程', prompt: '播放演示，只描述可见现象与变化趋势。', narration: '暂停在关键帧，确认对象与约束。', duration: 70 },
      { phase: 'explain', title: '对应核心规律', prompt: law || '把现象与适用规律对应，写出关系式。', narration: '强调方向、单位与边界条件。', duration: 90 },
      { phase: 'verify', title: '排查错解路径', prompt: wrong ? '对照错误路径：' + wrong + '，说明为何不成立。' : '改变一个条件，检验结论是否仍成立。', narration: '用反例或参数变化验证模型。', duration: 60 },
      { phase: 'transfer', title: '迁移到变式', prompt: '换对象或约束后重新判断，完成变式训练。', narration: '从模型走向迁移应用。', duration: 60 }
    ];
    const variations = [
      { stem: '保持模型不变，改变其中一个已知条件，结论如何变化？', answer: '依据' + (law || '核心规律') + '重新列式，判断变化方向。', target: '检验条件变化对结论的影响', difficulty: 'easy' },
      { stem: '若把研究对象由' + title + '替换为同类系统，是否仍可套用同一模型？', answer: '先检查约束是否相同，再决定是否沿用模型。', target: '识别模型适用边界', difficulty: 'medium' },
      { stem: '从能量或动量角度重新解释' + title + '，与原先方法是否一致？', answer: '两种视角应给出相符结论；若不符，需检查方向或边界条件。', target: '多规律交叉验证', difficulty: 'hard' }
    ];
    return { steps: steps, variations: variations };
  }

  function bind() {
    $('addStep').addEventListener('click', () => {
      $('stepRows').insertAdjacentHTML('beforeend', stepRow({ phase: 'observe', title: '', prompt: '', narration: '', duration: 60 }));
    });
    $('stepRows').addEventListener('click', (e) => {
      const btn = e.target.closest('.remove-step'); if (!btn) return;
      btn.closest('.step-row').remove();
    });
    $('saveSteps').addEventListener('click', async () => {
      const id = $('stepContent').value; if (!id) { toast('请先选择演示'); return; }
      const r = await api('POST', '/api/demo-steps', { content_id: Number(id), steps: collectSteps() });
      toast(r.code === 0 ? '分步讲解已保存' : r.message);
      if (r.code === 0) loadSteps();
    });
    $('stepContent').addEventListener('change', loadSteps);
    $('varContent').addEventListener('change', loadVariations);
    $('saveVar').addEventListener('click', async () => {
      const body = {
        content_id: Number($('varContent').value) || null,
        question_id: Number($('varQuestion').value) || null,
        stem: $('varStem').value.trim(), answer: $('varAnswer').value.trim(),
        target: $('varTarget').value.trim(), difficulty: $('varDifficulty').value
      };
      if (!body.stem) { toast('题干必填'); return; }
      const r = await api('POST', '/api/variations', body);
      toast(r.code === 0 ? '变式已保存' : r.message);
      if (r.code === 0) { $('varStem').value = ''; $('varAnswer').value = ''; $('varTarget').value = ''; loadVariations(); }
    });
    $('varList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-var-del]'); if (!btn) return;
      const r = await api('DELETE', '/api/variations/' + btn.dataset.varDel);
      toast(r.code === 0 ? '已删除' : r.message); if (r.code === 0) loadVariations();
    });
    $('genPlan').addEventListener('click', () => {
      draft = generateDraft(); if (!draft) return;
      $('planPreview').hidden = false;
      $('planPreview').textContent = JSON.stringify(draft, null, 2);
      toast('已生成五步讲解与三道变式草稿');
    });
    $('savePlan').addEventListener('click', async () => {
      if (!draft) { toast('请先生成编排草稿'); return; }
      const id = $('stepContent').value; if (!id) { toast('请先选择目标演示'); return; }
      const a = await api('POST', '/api/demo-steps', { content_id: Number(id), steps: draft.steps });
      if (a.code !== 0) { toast(a.message); return; }
      for (const v of draft.variations) {
        const r = await api('POST', '/api/variations', Object.assign({ content_id: Number(id) }, v));
        if (r.code !== 0) { toast(r.message); return; }
      }
      toast('编排已保存'); loadSteps(); loadVariations();
    });
  }

  async function init() {
    if (!window.AdminAuth.guard()) return;
    bind();
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    await loadContents();
  }
  init();
})();
