'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const STATUS = { draft: '草稿', published: '已发布', archived: '已归档' };
  let editingId = null, page = 1, pageSize = 10, files = [];

  function esc(s) { return window.AdminUtils.escapeHtml(s == null ? '' : String(s)); }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  async function api(method, p, body) {
    const o = { method, headers: {} };
    if (body !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(body); }
    try { return await window.AdminAuth.request(p, o); }
    catch (e) {
      if (e.code === 401) return { code: 401, message: e.message };
      toast('网络错误：' + e.message); return { code: -1, message: e.message };
    }
  }
  function msg(r) { return (r.data && typeof r.data === 'object') ? Object.values(r.data).join('；') : r.message; }
  function split(s) { return String(s || '').split(',').map((x) => x.trim()).filter(Boolean); }

  async function loadFiles() {
    const r = await api('GET', '/api/question-demos/files');
    if (r.code !== 0) return;
    files = r.data || [];
    $('fFile').innerHTML = files.map((f) => '<option value="' + esc(f) + '">' + esc(f) + '</option>').join('');
  }

  async function load() {
    const params = new URLSearchParams({ page, pageSize, status: $('fStatus').value || 'all' });
    const kw = $('fKeyword').value.trim();
    if (kw) params.set('keyword', kw);
    if ($('fSubject').value) params.set('subject', $('fSubject').value);
    $('rows').innerHTML = '<tr><td colspan="7" style="color:var(--ink3);padding:18px">加载中…</td></tr>';
    const r = await api('GET', '/api/question-demos?' + params.toString());
    if (r.code !== 0) {
      $('rows').innerHTML = '<tr><td colspan="7"><div class="empty">加载失败：' + esc(r.message) + '</div></td></tr>';
      return;
    }
    const rows = r.data.list || [], pg = r.data.pagination;
    $('empty').hidden = rows.length > 0;
    $('rows').innerHTML = rows.map((x) => '<tr>' +
      '<td>#' + x.id + '</td><td class="title-cell" title="' + esc(x.title) + '">' + esc(x.title) + '</td>' +
      '<td>' + esc(x.subject) + '</td><td>' + esc(x.exam_source || '—') + '</td>' +
      '<td><span class="badge ' + x.status + '">' + (STATUS[x.status] || x.status) + '</span></td>' +
      '<td>' + x.sort_order + '</td><td><div class="row-actions">' +
      '<button class="link-btn" data-act="edit" data-id="' + x.id + '">编辑</button>' +
      '<button class="link-btn" data-act="links" data-id="' + x.id + '">关联题目</button>' +
      (x.status === 'published'
        ? '<button class="link-btn" data-act="off" data-id="' + x.id + '">下线</button>'
        : '<button class="link-btn" data-act="on" data-id="' + x.id + '">发布</button>') +
      '<button class="link-btn red" data-act="del" data-id="' + x.id + '">删除</button>' +
      '</div></td></tr>').join('');
    $('pageInfo').textContent = '共 ' + pg.total + ' 条，第 ' + pg.page + '/' + (pg.totalPages || 1) + ' 页';
    $('pageNum').textContent = pg.page;
    $('prevBtn').disabled = page <= 1;
    $('nextBtn').disabled = page >= (pg.totalPages || 1);
  }

  async function openDrawer(item) {
    editingId = item ? item.id : null;
    await loadFiles();
    $('drawerTitle').textContent = item ? '编辑题目演示 #' + item.id : '新增题目演示';
    $('fTitle').value = item ? item.title : '';
    $('fSummary').value = item ? (item.summary || '') : '';
    $('fSubjectEdit').value = item ? item.subject : '力学';
    $('fSource').value = item ? (item.exam_source || '') : '';
    $('fDifficulty').value = item ? (item.difficulty || '') : '';
    $('fSort').value = item ? item.sort_order : 0;
    $('fKnowledge').value = item ? (item.knowledge_points || []).join(', ') : '';
    $('fTags').value = item ? (item.tags || []).join(', ') : '';
    $('fFile').value = item && files.includes(item.source_file) ? item.source_file : (files[0] || '');
    $('fState').value = item ? item.status : 'published';
    $('formError').hidden = true;
    if (item) {
      const links = await api('GET', '/api/question-demos/' + item.id + '/questions');
      $('fQuestions').value = links.code === 0 ? (links.data || []).map((q) => q.id).join(', ') : '';
    } else $('fQuestions').value = '';
    $('overlay').hidden = false; $('drawer').hidden = false;
  }
  function closeDrawer() { $('overlay').hidden = true; $('drawer').hidden = true; editingId = null; }

  function collect() {
    const title = $('fTitle').value.trim();
    const file = $('fFile').value;
    if (!title) throw new Error('标题不能为空');
    if (!file) throw new Error('请选择 HTML 源文件');
    return {
      title, summary: $('fSummary').value.trim(), subject: $('fSubjectEdit').value,
      exam_source: $('fSource').value.trim(), difficulty: $('fDifficulty').value,
      sort_order: Number($('fSort').value) || 0,
      knowledge_points: split($('fKnowledge').value), tags: split($('fTags').value),
      source_file: file, status: $('fState').value
    };
  }

  async function save() {
    $('formError').hidden = true;
    let data;
    try { data = collect(); } catch (e) { $('formError').hidden = false; $('formError').textContent = e.message; return; }
    const btn = $('saveBtn'); btn.disabled = true; btn.textContent = '保存中…';
    try {
      const r = editingId
        ? await api('PUT', '/api/question-demos/' + editingId, data)
        : await api('POST', '/api/question-demos', data);
      if (r.code !== 0) { $('formError').hidden = false; $('formError').textContent = msg(r); return; }
      const id = editingId || r.data.id;
      const lk = await api('PUT', '/api/question-demos/' + id + '/questions', {
        question_ids: split($('fQuestions').value).map(Number)
      });
      if (lk.code !== 0) { $('formError').hidden = false; $('formError').textContent = '题目关联失败：' + lk.message; return; }
      toast(editingId ? '题目演示已更新' : '题目演示已创建');
      closeDrawer(); await load();
    } finally { btn.disabled = false; btn.textContent = '保存'; }
  }

  async function upload() {
    const file = $('fUpload').files[0];
    if (!file) { toast('请先选择 HTML 文件'); return; }
    if (!/\.(html|htm)$/i.test(file.name)) { toast('只支持 HTML 文件'); return; }
    const base64 = await new Promise((resolve, reject) => {
      const rd = new FileReader(); rd.onload = () => resolve(String(rd.result).split(',')[1] || ''); rd.onerror = reject; rd.readAsDataURL(file);
    });
    const r = await api('POST', '/api/question-demos/upload', { filename: file.name, content_base64: base64 });
    if (r.code !== 0) { toast(r.message); return; }
    toast('上传成功'); await loadFiles(); $('fFile').value = r.data.source_file;
  }

  async function showLinks(id) {
    const r = await api('GET', '/api/question-demos/' + id + '/questions');
    $('linkBody').innerHTML = r.code !== 0 ? '<div class="form-error">加载失败</div>' :
      (!r.data.length ? '<p>尚未关联题目。</p>' : r.data.map((q) => '<p>#' + q.id + ' ' + esc(q.stem) + '</p>').join(''));
    $('linkModal').hidden = false;
  }

  function bind() {
    $('newBtn').addEventListener('click', () => openDrawer(null));
    $('closeDrawer').addEventListener('click', closeDrawer);
    $('cancelBtn').addEventListener('click', closeDrawer);
    $('overlay').addEventListener('click', closeDrawer);
    $('saveBtn').addEventListener('click', save);
    $('uploadBtn').addEventListener('click', upload);
    $('searchBtn').addEventListener('click', () => { page = 1; load(); });
    $('clearBtn').addEventListener('click', () => {
      $('fKeyword').value = ''; $('fSubject').value = ''; $('fStatus').value = 'published'; page = 1; load();
    });
    $('prevBtn').addEventListener('click', () => { if (page > 1) { page--; load(); } });
    $('nextBtn').addEventListener('click', () => { page++; load(); });
    $('closeLink').addEventListener('click', () => { $('linkModal').hidden = true; });
    $('rows').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const id = Number(btn.dataset.id), act = btn.dataset.act;
      if (act === 'edit') {
        const r = await api('GET', '/api/question-demos/' + id);
        if (r.code === 0) openDrawer(r.data); else toast(r.message);
        return;
      }
      if (act === 'links') return showLinks(id);
      if (act === 'on' || act === 'off') {
        const status = act === 'on' ? 'published' : 'archived';
        const r = await api('PATCH', '/api/question-demos/' + id + '/status', { status });
        if (r.code === 0) { toast('状态已更新'); load(); } else toast(r.message);
        return;
      }
      if (act === 'del') {
        if (!confirm('确认删除题目演示 #' + id + '？')) return;
        const r = await api('DELETE', '/api/question-demos/' + id);
        if (r.code === 0) { toast('已删除'); load(); } else toast(r.message);
      }
    });
  }

  async function init() {
    if (!window.AdminAuth.guard()) return;
    bind();
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    $('apiBadge').classList.toggle('err', h.code !== 0);
    await load();
  }
  init();
})();
