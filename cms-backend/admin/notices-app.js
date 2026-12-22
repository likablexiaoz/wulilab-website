'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const STATUS = { draft: '草稿', published: '已发布', archived: '已归档' };
  let editingId = null;
  let page = 1;
  let pageSize = 10;

  function esc(s) { return window.AdminUtils.escapeHtml(s == null ? '' : String(s)); }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200);
  }
  async function api(method, path, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    try { return await window.AdminAuth.request(path, opt); }
    catch (e) {
      if (e.code === 401) return { code: 401, message: e.message };
      toast('网络错误：' + e.message);
      return { code: -1, message: e.message };
    }
  }
  function fieldMessage(r) {
    return (r.data && typeof r.data === 'object') ? Object.values(r.data).join('；') : r.message;
  }
  function fmtTime(v) { return v ? new Date(v).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-') : '—'; }

  async function loadStats() {
    const r = await api('GET', '/api/announcements/stats');
    if (r.code !== 0) return;
    const d = r.data;
    $('noticeStats').innerHTML =
      '<div class="stat total"><div class="n">' + d.all + '</div><div class="l">全部公告</div></div>' +
      '<div class="stat published"><div class="n">' + d.published + '</div><div class="l">已发布</div></div>' +
      '<div class="stat draft"><div class="n">' + d.draft + '</div><div class="l">草稿</div></div>' +
      '<div class="stat archived"><div class="n">' + d.archived + '</div><div class="l">已归档</div></div>';
  }

  function loadingRows(n) {
    return new Array(n + 1).join('<tr><td colspan="8" style="color:var(--ink3);padding:18px 14px">加载中…</td></tr>');
  }

  async function load() {
    const params = new URLSearchParams({ page, pageSize });
    const kw = $('fKeyword').value.trim();
    if (kw) params.set('keyword', kw);
    if ($('fStatus').value) params.set('status', $('fStatus').value);
    if ($('fCategory').value) params.set('category', $('fCategory').value);

    $('rows').innerHTML = loadingRows(3);
    $('empty').hidden = true;
    const r = await api('GET', '/api/announcements?' + params.toString());
    if (r.code !== 0) {
      $('rows').innerHTML = '<tr><td colspan="8"><div class="empty">加载失败：' + esc(r.message) +
        ' <button class="link-btn" id="retryLoad">重试</button></div></td></tr>';
      $('empty').hidden = true;
      $('retryLoad').addEventListener('click', load);
      return;
    }
    const rows = r.data.list || [];
    const pg = r.data.pagination || { page: 1, total: 0, totalPages: 0 };
    if (!rows.length) {
      $('rows').innerHTML = '';
      $('empty').hidden = false;
    } else {
      $('empty').hidden = true;
      $('rows').innerHTML = rows.map((a) => '<tr>' +
        '<td>#' + a.id + '</td>' +
        '<td class="title-cell" title="' + esc(a.title) + '">' + esc(a.title) + '</td>' +
        '<td>' + esc(a.category) + '</td>' +
        '<td><span class="badge ' + a.status + '">' + (STATUS[a.status] || a.status) + '</span></td>' +
        '<td>' + (a.pinned ? '是' : '—') + '</td>' +
        '<td>' + fmtTime(a.published_at) + '</td>' +
        '<td>' + fmtTime(a.updated_at) + '</td>' +
        '<td><div class="row-actions">' +
          '<button class="link-btn" data-act="detail" data-id="' + a.id + '">查看</button>' +
          '<button class="link-btn" data-act="edit" data-id="' + a.id + '">编辑</button>' +
          (a.status === 'published'
            ? '<button class="link-btn" data-act="unpublish" data-id="' + a.id + '">下线</button>'
            : '<button class="link-btn" data-act="publish" data-id="' + a.id + '">发布</button>') +
          '<button class="link-btn red" data-act="del" data-id="' + a.id + '">删除</button>' +
        '</div></td></tr>').join('');
    }
    $('pageInfo').textContent = '共 ' + pg.total + ' 条，第 ' + pg.page + '/' + (pg.totalPages || 1) + ' 页';
    $('pageNum').textContent = pg.page;
    $('prevBtn').disabled = page <= 1;
    $('nextBtn').disabled = page >= (pg.totalPages || 1);
  }

  function collect() {
    const title = $('fTitle').value.trim();
    const body = $('fBody').value;
    const summary = $('fSummary').value.trim();
    const author = $('fAuthor').value.trim();
    if (!title) throw new Error('标题不能为空');
    if (!body.trim()) throw new Error('正文不能为空');
    if (summary.length > 300) throw new Error('摘要不能超过 300 字符');
    if (author.length > 80) throw new Error('作者不能超过 80 字符');
    return {
      title: title,
      summary: summary,
      body: body,
      category: $('fCategoryEdit').value,
      status: $('fState').value,
      pinned: Number($('fPinned').value),
      author: author
    };
  }

  function openDrawer(item) {
    editingId = item ? item.id : null;
    $('drawerTitle').textContent = item ? '编辑公告 #' + item.id : '新增公告';
    $('fTitle').value = item ? item.title : '';
    $('fSummary').value = item ? (item.summary || '') : '';
    $('fBody').value = item ? (item.body || '') : '';
    $('fCategoryEdit').value = item ? item.category : '通知';
    $('fState').value = item ? item.status : 'draft';
    $('fPinned').value = item && item.pinned ? '1' : '0';
    $('fAuthor').value = item ? (item.author || '') : '';
    $('formError').hidden = true;
    $('saveBtn').textContent = item ? '保存修改' : '创建公告';
    $('overlay').hidden = false; $('drawer').hidden = false;
    $('fTitle').focus();
  }
  function closeDrawer() { $('overlay').hidden = true; $('drawer').hidden = true; editingId = null; }

  async function save() {
    const err = $('formError'); err.hidden = true;
    let data;
    try { data = collect(); }
    catch (e) { err.hidden = false; err.textContent = e.message; return; }
    const btn = $('saveBtn');
    btn.disabled = true; btn.textContent = '保存中…';
    try {
      const r = editingId
        ? await api('PUT', '/api/announcements/' + editingId, data)
        : await api('POST', '/api/announcements', data);
      if (r.code !== 0) { err.hidden = false; err.textContent = fieldMessage(r); return; }
      toast(editingId ? '公告已更新' : '公告已创建');
      closeDrawer(); await Promise.all([load(), loadStats()]);
    } finally { btn.disabled = false; btn.textContent = editingId ? '保存修改' : '创建公告'; }
  }

  async function showDetail(id) {
    $('detailBody').innerHTML = '<div style="color:var(--ink3)">加载中…</div>';
    $('detailModal').hidden = false;
    const r = await api('GET', '/api/announcements/' + id);
    if (r.code !== 0) { $('detailBody').innerHTML = '<div class="form-error">加载失败：' + esc(r.message) + '</div>'; return; }
    const a = r.data;
    $('detailBody').innerHTML =
      '<dl class="detail-kv">' +
      '<dt>标题</dt><dd>' + esc(a.title) + '</dd>' +
      '<dt>分类</dt><dd>' + esc(a.category) + '</dd>' +
      '<dt>状态</dt><dd>' + (STATUS[a.status] || a.status) + '</dd>' +
      '<dt>置顶</dt><dd>' + (a.pinned ? '是' : '否') + '</dd>' +
      '<dt>作者</dt><dd>' + esc(a.author || '—') + '</dd>' +
      '<dt>发布时间</dt><dd>' + fmtTime(a.published_at) + '</dd>' +
      '</dl><div class="detail-body">' + esc(a.body) + '</div>';
  }

  function bind() {
    $('newBtn').addEventListener('click', () => openDrawer(null));
    $('closeDrawer').addEventListener('click', closeDrawer);
    $('cancelBtn').addEventListener('click', closeDrawer);
    $('overlay').addEventListener('click', closeDrawer);
    $('saveBtn').addEventListener('click', save);
    $('closeDetail').addEventListener('click', () => { $('detailModal').hidden = true; });
    $('searchBtn').addEventListener('click', () => { page = 1; load(); });
    $('clearBtn').addEventListener('click', () => {
      $('fKeyword').value = ''; $('fStatus').value = 'published'; $('fCategory').value = '';
      page = 1; load();
    });
    $('prevBtn').addEventListener('click', () => { if (page > 1) { page--; load(); } });
    $('nextBtn').addEventListener('click', () => { page++; load(); });
    $('fKeyword').addEventListener('keydown', (e) => { if (e.key === 'Enter') { page = 1; load(); } });

    $('rows').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const id = Number(btn.dataset.id);
      const act = btn.dataset.act;
      if (act === 'detail') return showDetail(id);
      if (act === 'edit') {
        const r = await api('GET', '/api/announcements/' + id);
        if (r.code === 0) openDrawer(r.data); else toast(r.message);
        return;
      }
      if (act === 'publish' || act === 'unpublish') {
        const status = act === 'publish' ? 'published' : 'archived';
        btn.disabled = true;
        const r = await api('PATCH', '/api/announcements/' + id + '/status', { status });
        if (r.code === 0) { toast(status === 'published' ? '公告已发布' : '公告已下线'); await Promise.all([load(), loadStats()]); }
        else { toast(r.message); btn.disabled = false; }
        return;
      }
      if (act === 'del') {
        if (!confirm('确认删除公告 #' + id + '？删除后不可恢复。')) return;
        btn.disabled = true;
        const r = await api('DELETE', '/api/announcements/' + id);
        if (r.code === 0) { toast('公告已删除'); await Promise.all([load(), loadStats()]); }
        else { toast(r.message); btn.disabled = false; }
      }
    });
  }

  async function init() {
    if (!window.AdminAuth.guard()) return;
    bind();
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    $('apiBadge').classList.toggle('err', h.code !== 0);
    await Promise.all([load(), loadStats()]);
  }
  init();
})();
