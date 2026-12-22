'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  let editingId = null;
  let contents = [];
  let categories = [];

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
  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2000);
  }

  async function loadBase() {
    const [cs, ct] = await Promise.all([api('GET', '/api/categories'), api('GET', '/api/contents?pageSize=100')]);
    categories = (cs.code === 0 && cs.data) ? cs.data : [];
    contents = (ct.code === 0 && ct.data) ? ct.data.list : [];
    $('fCat').innerHTML = '<option value="">未分类</option>' +
      categories.map((c) => '<option value="' + c.id + '">' + esc(c.name) + '</option>').join('');
  }

  async function loadRows() {
    const r = await api('GET', '/api/courses');
    const list = (r.code === 0 && r.data) ? r.data : [];
    $('rows').innerHTML = list.map((c) => {
      const cat = categories.find((x) => x.id === c.category_id);
      const st = c.status === 'published' ? '已发布' : (c.status === 'draft' ? '草稿' : '已归档');
      return '<tr>' +
        '<td>#' + c.id + '</td>' +
        '<td class="title-cell">' + esc(c.title) + '</td>' +
        '<td>' + esc(c.grade || '—') + '</td>' +
        '<td>' + (cat ? esc(cat.name) : '—') + '</td>' +
        '<td>' + (c.item_count || 0) + '</td>' +
        '<td><span class="badge ' + (c.status === 'published' ? 'published' : 'draft') + '">' + st + '</span></td>' +
        '<td><div class="row-actions">' +
          '<button class="link-btn" data-act="edit" data-id="' + c.id + '">编辑</button>' +
          '<button class="link-btn" data-act="del" data-id="' + c.id + '">删除</button>' +
          '<a class="link-btn" href="/course/' + c.id + '" target="_blank">预览</a>' +
        '</div></td></tr>';
    }).join('');
    $('empty').hidden = list.length > 0;
  }

  function renderItems(selectedIds) {
    const sel = new Set(selectedIds || []);
    const list = $('itemsList');
    if (!contents.length) { list.innerHTML = '<div class="hint-text">暂无内容，请先在「内容」页创建演示。</div>'; return; }
    list.innerHTML = contents.map((c) =>
      '<label class="item-check"><input type="checkbox" value="' + c.id + '"' + (sel.has(c.id) ? ' checked' : '') + '>' +
      '<span class="ic-no">#' + c.id + '</span><span class="ic-title">' + esc(c.title) + '</span></label>'
    ).join('');
  }

  function selectedItemIds() {
    return Array.prototype.slice.call($('itemsList').querySelectorAll('input:checked')).map((i) => Number(i.value));
  }

  async function openDrawer(course) {
    editingId = course ? course.id : null;
    $('drawerTitle').textContent = course ? '编辑课程 #' + course.id : '新增课程';
    $('formError').hidden = true;
    $('fTitle').value = course ? course.title : '';
    $('fDesc').value = course ? (course.description || '') : '';
    $('fGrade').value = course ? (course.grade || '') : '';
    $('fCat').value = course && course.category_id ? course.category_id : '';
    $('fStatus').value = course ? course.status : 'published';
    $('fSort').value = course ? (course.sort_order || 0) : 0;
    $('fWeeks').value = course ? (course.weeks || 0) : 0;
    $('fGoal').value = course ? (course.goal || '') : '';

    // 新建时先不显示章节编辑（保存后才有课程 id）
    if (course) {
      $('itemsEditor').hidden = false;
      const full = await api('GET', '/api/courses/' + course.id);
      if (full.code === 0 && full.data) {
        renderItems((full.data.items || []).map((x) => x.content_id));
      } else {
        renderItems([]);
        $('formError').hidden = false;
        $('formError').textContent = '章节加载失败：' + (full.message || '请关闭后重试');
      }
    } else {
      $('itemsEditor').hidden = true;
    }
    $('overlay').hidden = false; $('drawer').hidden = false;
  }
  function closeDrawer() { $('overlay').hidden = true; $('drawer').hidden = true; editingId = null; }

  async function save() {
    $('formError').hidden = true;
    const btn = $('saveBtn');
    btn.disabled = true; btn.textContent = '保存中…';
    const payload = {
      title: $('fTitle').value.trim(),
      description: $('fDesc').value.trim(),
      grade: $('fGrade').value.trim(),
      category_id: $('fCat').value ? Number($('fCat').value) : null,
      status: $('fStatus').value,
      weeks: Number($('fWeeks').value) || 0,
      goal: $('fGoal').value.trim(),
      sort_order: Number($('fSort').value) || 0
    };
    try {
      if (!payload.title) {
        $('formError').hidden = false; $('formError').textContent = '课程标题不能为空'; return;
      }
      let result;
      if (editingId) {
        result = await api('PUT', '/api/courses/' + editingId, payload);
      } else {
        result = await api('POST', '/api/courses', payload);
        if (result.code === 0 && result.data) {
          editingId = result.data.id;
          $('drawerTitle').textContent = '编辑课程 #' + editingId;
        }
      }
      if (result.code !== 0) {
        $('formError').hidden = false;
        $('formError').textContent = (result.data && typeof result.data === 'object') ? Object.values(result.data).join('；') : result.message;
        return;
      }
      // 保存章节
      const ir = await api('PUT', '/api/courses/' + editingId + '/items', { content_ids: selectedItemIds() });
      if (ir.code !== 0) {
        $('formError').hidden = false;
        $('formError').textContent = '章节保存失败：' + ir.message;
        return;
      }
      toast('课程已保存'); closeDrawer(); loadRows();
    } catch (e) {
      $('formError').hidden = false;
      $('formError').textContent = '网络错误：' + e.message;
    } finally {
      btn.disabled = false; btn.textContent = '保存课程';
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
      const id = btn.dataset.id, act = btn.dataset.act;
      if (act === 'edit') {
        const r = await api('GET', '/api/courses/' + id);
        if (r.code === 0) openDrawer(r.data);
      } else if (act === 'del') {
        if (!confirm('确认删除课程 #' + id + '？（章节编排会一并删除，不影响演示内容）')) return;
        const r = await api('DELETE', '/api/courses/' + id);
        toast(r.code === 0 ? '已删除' : r.message); loadRows();
      }
    });
  }

  async function init() {
    if (!window.AdminAuth.guard()) return;
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    $('apiBadge').classList.toggle('err', h.code !== 0);
    bind(); await loadBase(); await loadRows();
  }
  init();
})();
