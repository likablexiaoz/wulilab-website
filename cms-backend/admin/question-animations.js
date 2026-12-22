'use strict';
/*
 * question-animations.js — 题库的题目动画管理（后台）
 * 题库表格中的「动画」按钮打开本抽屉，支持按题目新增、编辑、删除、预览动画。
 */
(function () {
  const $ = (id) => document.getElementById(id);
  let currentQuestion = null;
  let animations = [];
  let editingAnim = null;
  let presets = [];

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
    const t = $('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2000);
  }
  function esc(s) { return window.AdminUtils.escapeHtml(s == null ? '' : String(s)); }

  async function loadPresets() {
    if (presets.length) return presets;
    const r = await api('GET', '/api/contents?pageSize=100&status=published');
    const list = (r.code === 0 && r.data) ? r.data.list : [];
    presets = list.filter((c) => (c.tags || []).includes('GeoGebra')).map((c) => {
      const m = String(c.html_code || '').match(/src="(\/geogebra\/[^"]+)"/);
      return { title: c.title, url: m ? m[1] : '' };
    }).filter((p) => p.url);
    const sel = $('afPreset');
    presets.forEach((p) => {
      const o = document.createElement('option');
      o.value = p.url; o.textContent = p.title;
      sel.appendChild(o);
    });
    return presets;
  }

  async function loadAnimations() {
    if (!currentQuestion) return;
    const r = await api('GET', '/api/learning/questions/' + currentQuestion.id + '/animations');
    animations = (r.code === 0 && r.data) ? r.data : [];
    $('animCount').textContent = animations.length + ' 个动画';
    $('animEmpty').hidden = animations.length > 0;
    $('animList').innerHTML = animations.map((a) =>
      '<div class="anim-item" data-id="' + a.id + '">' +
        '<div class="anim-item-info"><strong>' + esc(a.title || '未命名动画') + '</strong>' +
        '<span class="anim-item-meta">' + (a.source_type === 'link' ? '链接' : 'HTML') + ' · #' + a.id + '</span></div>' +
        '<div class="row-actions">' +
          '<button class="link-btn" data-act="preview" data-id="' + a.id + '">预览</button>' +
          '<button class="link-btn" data-act="edit" data-id="' + a.id + '">编辑</button>' +
          '<button class="link-btn red" data-act="del" data-id="' + a.id + '">删除</button>' +
        '</div>' +
      '</div>').join('');
  }

  async function openManager(questionId) {
    const r = await api('GET', '/api/learning/questions/' + questionId);
    if (r.code !== 0) { toast(r.message); return; }
    currentQuestion = r.data;
    $('animQuestionLabel').textContent = '· ' + (r.data.stem || '').slice(0, 30);
    $('animOverlay').hidden = false;
    $('animDrawer').hidden = false;
    $('animForm').hidden = true;
    $('animPreview').hidden = true;
    await Promise.all([loadAnimations(), loadPresets()]);
  }
  function closeManager() {
    $('animOverlay').hidden = true;
    $('animDrawer').hidden = true;
    $('animForm').hidden = true;
    $('animPreview').hidden = true;
    currentQuestion = null; editingAnim = null;
  }

  function toggleType() {
    const type = $('afType').value;
    $('afLinkRow').hidden = type !== 'link';
    $('afHtmlRow').hidden = type !== 'html';
  }

  function openForm(item) {
    editingAnim = item || null;
    $('animFormTitle').textContent = item ? '编辑动画' : '新增动画';
    $('afTitle').value = item ? (item.title || '') : '';
    $('afType').value = item ? item.source_type : 'link';
    $('afSort').value = item ? (item.sort_order || 0) : 0;
    $('afContent').value = item && item.source_type === 'link' ? item.content : '';
    $('afHtml').value = item && item.source_type === 'html' ? item.content : '';
    $('afPreset').value = '';
    toggleType();
    $('animForm').hidden = false;
    $('animPreview').hidden = true;
    $('animForm').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function collectForm() {
    const type = $('afType').value;
    return {
      title: $('afTitle').value.trim() || '未命名动画',
      source_type: type,
      content: type === 'link' ? $('afContent').value.trim() : $('afHtml').value.trim(),
      sort_order: Number($('afSort').value) || 0
    };
  }

  function renderPreview(title, item) {
    $('animPreview').hidden = false;
    $('animPreviewTitle').textContent = title || '动画预览';
    const stage = $('animStage');
    stage.innerHTML = '';
    const f = document.createElement('iframe');
    f.setAttribute('title', title || '动画预览');
    f.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-same-origin allow-popups');
    f.setAttribute('referrerpolicy', 'no-referrer');
    if (item.source_type === 'link') {
      f.src = item.content;
    } else {
      f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%}body{display:flex;align-items:center;justify-content:center}</style></head><body>' + item.content + '</body></html>';
    }
    stage.appendChild(f);
    $('animPreview').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function saveAnim() {
    if (!currentQuestion) return;
    const data = collectForm();
    const btn = $('animSave');
    btn.disabled = true; btn.classList.add('is-loading');
    try {
      let r;
      if (editingAnim) {
        r = await api('PUT', '/api/learning/animations/' + editingAnim.id, data);
      } else {
        r = await api('POST', '/api/learning/questions/' + currentQuestion.id + '/animations', data);
      }
      if (r.code !== 0) { toast(r.message); return; }
      toast(editingAnim ? '动画已更新' : '动画已添加');
      $('animForm').hidden = true;
      await loadAnimations();
      await refreshQuestionCount();
    } finally {
      btn.disabled = false; btn.classList.remove('is-loading');
    }
  }

  // 保存后刷新题库表格中的动画计数（调用题库页的刷新函数）
  async function refreshQuestionCount() {
    if (typeof window.reloadQuestionsForAnimations === 'function') {
      await window.reloadQuestionsForAnimations();
    }
  }

  function bind() {
    // 题库表格的动画按钮（事件委托挂在 tbody 上，由题库页脚本创建）
    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act="anim"]');
      if (!btn) return;
      await openManager(Number(btn.dataset.id));
    });
    $('animClose').addEventListener('click', closeManager);
    $('animOverlay').addEventListener('click', closeManager);
    $('animAddBtn').addEventListener('click', () => openForm(null));
    $('animCancel').addEventListener('click', () => { $('animForm').hidden = true; editingAnim = null; });
    $('afType').addEventListener('change', toggleType);
    $('afPreset').addEventListener('change', function () {
      if (this.value) $('afContent').value = this.value;
    });
    $('animSave').addEventListener('click', saveAnim);
    $('animPreviewForm').addEventListener('click', () => {
      const data = collectForm();
      if (!data.content) { toast('请先填写动画内容'); return; }
      renderPreview(data.title, data);
    });
    $('animPreviewClose').addEventListener('click', () => { $('animPreview').hidden = true; });
    $('animList').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const id = Number(btn.dataset.id), act = btn.dataset.act;
      const item = animations.find((a) => a.id === id);
      if (!item) return;
      if (act === 'preview') {
        renderPreview(item.title, item);
      } else if (act === 'edit') {
        openForm(item);
      } else if (act === 'del') {
        if (!confirm('确认删除动画「' + (item.title || '# ' + id) + '」？')) return;
        const r = await api('DELETE', '/api/learning/animations/' + id);
        if (r.code === 0) { toast('已删除'); await loadAnimations(); await refreshQuestionCount(); }
        else toast(r.message);
      }
    });
  }

  bind();
})();
