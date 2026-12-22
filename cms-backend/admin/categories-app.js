'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  let editingId = null;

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
  function esc(s) { return window.AdminUtils.escapeHtml(s == null ? '' : String(s)); }

  let allCats = [];
  async function load() {
    const r = await api('GET', '/api/categories');
    if (r.code !== 0) { toast(r.message); return; }
    const rows = r.data || [];
    allCats = rows;
    $('catCount').textContent = rows.length;
    $('empty').hidden = rows.length > 0;
    $('rows').innerHTML = rows.map((c) => '<tr>' +
      '<td>#' + Number(c.id) + '</td>' +
      '<td><strong>' + (c.parent_id ? '└ ' : '') + esc(c.name) + '</strong>' +
        (c.parent_name ? '<div style="font-size:11px;color:var(--ink3)">' + esc(c.parent_name) + '</div>' : '') + '</td>' +
      '<td><span class="badge published">' + esc(c.slug) + '</span></td>' +
      '<td style="color:var(--ink2)">' + esc(c.description || '—') + '</td>' +
      '<td>' + Number(c.sort_order || 0) + '</td>' +
      '<td><div class="row-actions">' +
        '<button class="link-btn" data-act="edit" data-id="' + c.id + '">编辑</button>' +
        '<button class="link-btn red" data-act="del" data-id="' + c.id + '">删除</button>' +
      '</div></td></tr>').join('');
  }

  function openDrawer(item) {
    editingId = item ? item.id : null;
    $('drawerTitle').textContent = item ? '编辑分类 #' + item.id : '新增分类';
    $('fName').value = item ? item.name : '';
    $('fSlug').value = item ? item.slug : '';
    $('fDesc').value = item ? (item.description || '') : '';
    $('fSort').value = item ? (item.sort_order || 0) : 0;
    $('fParent').innerHTML = '<option value="">无（一级分类）</option>' + allCats
      .filter((c) => !c.parent_id && c.id !== editingId)
      .map((c) => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
    $('fParent').value = item && item.parent_id ? String(item.parent_id) : '';
    $('formError').hidden = true;
    $('overlay').hidden = false; $('drawer').hidden = false;
  }
  function closeDrawer() { $('overlay').hidden = true; $('drawer').hidden = true; editingId = null; }

  async function save() {
    const btn = $('saveBtn');
    btn.disabled = true; btn.classList.add('is-loading');
    try {
      const data = {
        name: $('fName').value.trim(),
        slug: $('fSlug').value.trim(),
        description: $('fDesc').value.trim(),
        sort_order: Number($('fSort').value) || 0,
        parent_id: $('fParent').value ? Number($('fParent').value) : null
      };
      const r = editingId
        ? await api('PUT', '/api/categories/' + editingId, data)
        : await api('POST', '/api/categories', data);
      if (r.code !== 0) {
        const err = $('formError'); err.hidden = false;
        err.textContent = (r.data && typeof r.data === 'object') ? Object.values(r.data).join('；') : r.message;
        return;
      }
      toast(editingId ? '已保存修改' : '分类已创建');
      closeDrawer(); await load();
    } finally {
      btn.disabled = false; btn.classList.remove('is-loading');
    }
  }

  function bind() {
    $('newBtn').addEventListener('click', () => openDrawer(null));
    $('closeDrawer').addEventListener('click', closeDrawer);
    $('cancelBtn').addEventListener('click', closeDrawer);
    $('overlay').addEventListener('click', closeDrawer);
    $('saveBtn').addEventListener('click', save);
    $('rows').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const id = Number(btn.dataset.id);
      if (btn.dataset.act === 'edit') {
        const r = await api('GET', '/api/categories');
        const hit = r.code === 0 && r.data.find((c) => c.id === id);
        if (hit) openDrawer(hit);
      } else if (btn.dataset.act === 'del') {
        if (!confirm('确认删除分类 #' + id + '？该分类下的内容将变为「未分类」。')) return;
        const r = await api('DELETE', '/api/categories/' + id);
        toast(r.code === 0 ? '已删除' : r.message);
        if (r.code === 0) await load();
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
