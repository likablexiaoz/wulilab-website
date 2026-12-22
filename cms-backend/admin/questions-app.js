'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  let editingId = null;
  let currentCid = null;
  let contents = [];
  let allQuestions = [];
  const countByContent = new Map();

  async function api(method, path, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    try {
      return await window.AdminAuth.request(path, opt);
    } catch (e) {
      if (e.code === 401) return { code: 401, message: e.message };
      toast('网络错误：' + e.message); return { code: -1, message: e.message };
    }
  }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2000);
  }
  function escapeHtml(s) { return window.AdminUtils.escapeHtml(s); }

  function rebuildCounts() {
    countByContent.clear();
    allQuestions.forEach((q) => {
      const cid = Number(q.content_id);
      countByContent.set(cid, (countByContent.get(cid) || 0) + 1);
    });
  }

  function renderContentList() {
    const kw = ($('contentSearch').value || '').trim().toLowerCase();
    const list = contents.filter((c) =>
      !kw || String(c.title).toLowerCase().indexOf(kw) >= 0 || String(c.id).indexOf(kw) >= 0
    );
    $('contentCount').textContent = kw
      ? '匹配 ' + list.length + ' / ' + contents.length + ' 个内容'
      : '共 ' + contents.length + ' 个内容';
    if (!list.length) {
      $('contentList').innerHTML = '<div class="qb-side-empty">' +
        (contents.length ? '没有匹配的内容' : '暂无内容，请先在「内容」中新增') + '</div>';
      return;
    }
    $('contentList').innerHTML = list.map((c) => {
      const active = Number(c.id) === Number(currentCid);
      return '<button type="button" class="qb-item' + (active ? ' active' : '') + '" data-id="' + Number(c.id) + '"' +
        (active ? ' aria-current="true"' : '') + '>' +
          '<span class="qb-item-title">#' + Number(c.id) + ' ' + escapeHtml(c.title) + '</span>' +
          '<span class="qb-item-meta">' + (countByContent.get(Number(c.id)) || 0) + ' 题</span>' +
        '</button>';
    }).join('');
  }

  function currentTitle() {
    const hit = contents.find((c) => Number(c.id) === Number(currentCid));
    return hit ? hit.title : '';
  }

  function renderQuestions() {
    const has = !!currentCid;
    $('noSelect').hidden = has;
    $('currentTitle').textContent = has ? currentTitle() : '未选择';
    if (!has) {
      $('currentCount').textContent = '0 题';
      $('rows').innerHTML = '';
      $('empty').hidden = true;
      return;
    }
    const rows = allQuestions
      .filter((q) => Number(q.content_id) === Number(currentCid))
      .sort((a, b) => (Number(a.sort_order) - Number(b.sort_order)) || (Number(a.id) - Number(b.id)));
    $('currentCount').textContent = rows.length + ' 题';
    $('rows').innerHTML = rows.map((q) => {
      const typeLabel = { single: '单选', multiple: '多选', judge: '判断', blank: '填空' }[q.type] || '单选';
      const optText = q.options.map((o, i) => i + ':' + o).join(' / ');
      const ansText = q.answer.join(',');
      return '<tr>' +
        '<td>' + q.sort_order + '</td>' +
        '<td>' + typeLabel + '</td>' +
        '<td class="title-cell" title="' + escapeHtml(q.stem) + '">' + escapeHtml(q.stem) + '</td>' +
        '<td style="max-width:300px;font-size:12px;color:var(--ink2)">' + escapeHtml(optText) + '</td>' +
        '<td><span class="badge published">' + ansText + '</span></td>' +
        '<td><div class="row-actions">' +
          '<button class="link-btn" data-act="anim" data-id="' + q.id + '">动画 (' + (q.animation_count || 0) + ')</button>' +
          '<button class="link-btn" data-act="qdemo" data-id="' + q.id + '">演示</button>' +
        '</div></td>' +
        '<td><div class="row-actions">' +
          '<button class="link-btn" data-act="edit" data-id="' + q.id + '">编辑</button>' +
          '<button class="link-btn red" data-act="del" data-id="' + q.id + '">删除</button>' +
        '</div></td></tr>';
    }).join('');
    $('empty').hidden = rows.length > 0;
  }

  async function loadAll() {
    const [cr, qr] = await Promise.all([
      api('GET', '/api/contents?pageSize=100'),
      api('GET', '/api/learning/questions')
    ]);
    if (cr.code !== 0) { toast(cr.message); return; }
    contents = cr.data.list || [];
    if (qr.code === 0) { allQuestions = qr.data || []; }
    else { allQuestions = []; toast(qr.message); }
    rebuildCounts();
    if (!contents.some((c) => Number(c.id) === Number(currentCid))) {
      currentCid = contents.length ? Number(contents[0].id) : null;
    }
    renderContentList();
    renderQuestions();
  }

  async function reloadQuestions() {
    const qr = await api('GET', '/api/learning/questions');
    if (qr.code !== 0) { toast(qr.message); return; }
    allQuestions = qr.data || [];
    rebuildCounts();
    renderContentList();
    renderQuestions();
  }

  function openDrawer(q) {
    editingId = q ? q.id : null;
    $('drawerTitle').textContent = q ? '编辑题目 #' + q.id : '新增题目';
    $('fType').value = q ? q.type : 'single';
    $('fSort').value = q ? q.sort_order : 0;
    $('fStem').value = q ? q.stem : '';
    $('fOptions').value = q ? q.options.join('\n') : '';
    $('fAnswer').value = q ? q.answer.join(',') : '';
    $('fExplain').value = q ? q.explanation : '';
    $('fOptionExplain').value = q && q.option_explanations && Object.keys(q.option_explanations).length
      ? JSON.stringify(q.option_explanations, null, 2) : '';
    $('fStepIndex').value = q && q.step_index != null ? q.step_index : '';
    $('fAllowRetry').value = q && q.allow_retry ? '1' : '0';
    $('fOptionsRow').hidden = $('fType').value === 'blank';
    $('formError').hidden = true;
    $('overlay').hidden = false; $('drawer').hidden = false;
  }
  function closeDrawer() { $('overlay').hidden = true; $('drawer').hidden = true; editingId = null; }

  function collect() {
    const type = $('fType').value;
    const options = $('fOptions').value.split('\n').map((x) => x.trim()).filter(Boolean);
    const rawAnswer = $('fAnswer').value.split(',').map((x) => x.trim()).filter((x) => x !== '');
    const answer = type === 'blank' ? rawAnswer : rawAnswer.map(Number);
    let oe = {};
    const oeText = $('fOptionExplain').value.trim();
    if (oeText) {
      try { oe = JSON.parse(oeText); }
      catch (e) { throw new Error('逐选项解析不是合法 JSON：' + e.message); }
    }
    return {
      content_id: currentCid,
      type: type,
      sort_order: Number($('fSort').value) || 0,
      stem: $('fStem').value.trim(),
      options: options,
      answer: answer,
      explanation: $('fExplain').value.trim(),
      option_explanations: oe,
      step_index: $('fStepIndex').value === '' ? null : Number($('fStepIndex').value),
      allow_retry: $('fAllowRetry').value === '1' ? 1 : 0
    };
  }

  async function save() {
    if (!currentCid) { toast('请先从左侧选择内容'); return; }
    const btn = $('saveBtn');
    btn.disabled = true; btn.classList.add('is-loading');
    try {
      const data = collect();
      const r = editingId
        ? await api('PUT', '/api/learning/questions/' + editingId, data)
        : await api('POST', '/api/learning/questions', data);
      if (r.code !== 0) {
        const err = $('formError'); err.hidden = false;
        err.textContent = (r.data && typeof r.data === 'object') ? Object.values(r.data).join('；') : r.message;
        return;
      }
      toast(editingId ? '已保存修改' : '题目已创建');
      closeDrawer(); await reloadQuestions();
    } catch (e) {
      const err = $('formError'); err.hidden = false;
      err.textContent = e.message || '保存失败，请重试';
    } finally {
      btn.disabled = false; btn.classList.remove('is-loading');
    }
  }

  let qdemoQuestionId = null;
  async function openQdemo(id) {
    const [all, linked] = await Promise.all([
      api('GET', '/api/question-demos?pageSize=100'),
      api('GET', '/api/question-demos/by-question/' + id)
    ]);
    if (all.code !== 0) { toast('题目演示加载失败'); return; }
    qdemoQuestionId = id;
    const chosen = new Set((linked.data || []).map((d) => d.id));
    $('qdemoBody').innerHTML = (all.data.list || []).map((d) =>
      '<label class="item-check"><input type="checkbox" value="' + d.id + '"' + (chosen.has(d.id) ? ' checked' : '') + '>' +
      '<span class="ic-title">' + escapeHtml(d.title) + '</span></label>'
    ).join('') || '<p>暂无题目演示。</p>';
    $('qdemoModal').hidden = false;
  }
  async function saveQdemo() {
    const ids = Array.prototype.slice.call($('qdemoBody').querySelectorAll('input:checked')).map((i) => Number(i.value));
    const r = await api('PUT', '/api/question-demos/by-question/' + qdemoQuestionId, { demo_ids: ids });
    toast(r.code === 0 ? '演示关联已保存' : r.message);
    if (r.code === 0) $('qdemoModal').hidden = true;
  }

  function bind() {
    $('contentSearch').addEventListener('input', renderContentList);
    $('contentList').addEventListener('click', (e) => {
      const item = e.target.closest('[data-id]'); if (!item) return;
      currentCid = Number(item.dataset.id);
      renderContentList(); renderQuestions();
    });
    $('refreshBtn').addEventListener('click', loadAll);
    $('newBtn').addEventListener('click', function () {
      if (!currentCid) { toast('请先从左侧选择内容'); return; }
      openDrawer(null);
    });
    $('closeDrawer').addEventListener('click', closeDrawer);
    $('cancelBtn').addEventListener('click', closeDrawer);
    $('overlay').addEventListener('click', closeDrawer);
    $('saveBtn').addEventListener('click', save);
    $('fType').addEventListener('change', function () {
      $('fOptionsRow').hidden = this.value === 'blank';
    });
    $('qdemoClose').addEventListener('click', function () { $('qdemoModal').hidden = true; });
    $('qdemoCancel').addEventListener('click', function () { $('qdemoModal').hidden = true; });
    $('qdemoSave').addEventListener('click', saveQdemo);
    $('rows').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const id = btn.dataset.id, act = btn.dataset.act;
      if (act === 'qdemo') { openQdemo(id); return; }
      if (act === 'edit') {
        const r = await api('GET', '/api/learning/questions/' + id);
        if (r.code === 0) openDrawer(r.data);
      } else if (act === 'del') {
        if (!confirm('确认删除题目 #' + id + '？')) return;
        const r = await api('DELETE', '/api/learning/questions/' + id);
        toast(r.code === 0 ? '已删除' : r.message);
        if (r.code === 0) await reloadQuestions();
      }
    });
  }

  // 供题目动画模块保存后刷新表格计数
  window.reloadQuestionsForAnimations = reloadQuestions;

  async function init() {
    if (!window.AdminAuth.guard()) return;
    bind();
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    $('apiBadge').classList.toggle('err', h.code !== 0);
    await loadAll();
  }
  init();
})();
