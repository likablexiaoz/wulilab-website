'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  const API = '';
  let categories = [];
  let page = 1, pageSize = 10;
  let editingId = null;

  async function api(method, path, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    try {
      return await window.AdminAuth.request(API + path, opt);
    } catch (e) {
      if (e.code === 401) return { code: 401, message: e.message };
      toast('网络错误：' + e.message);
      return { code: -1, message: e.message };
    }
  }

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2000);
  }
  function statusBadge(s) {
    const map = { draft: '草稿', published: '已发布', archived: '已归档' };
    return '<span class="badge ' + s + '">' + (map[s] || s) + '</span>';
  }
  function fmtTime(v) { return v ? new Date(v).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-') : '—'; }

  async function loadCategories() {
    const r = await api('GET', '/api/categories');
    if (r.code !== 0) return;
    categories = r.data;
    const opts = categories.map((c) => '<option value="' + c.id + '">' + escapeHtml(c.name) + '</option>').join('');
    $('fCategory').innerHTML = '<option value="">全部分类</option>' + opts;
    $('fCat').innerHTML = '<option value="">未分类</option>' + opts;
  }

  async function loadStats() {
    const r = await api('GET', '/api/stats');
    if (r.code !== 0) return;
    const d = r.data;
    if ($('heroPublished')) $('heroPublished').textContent = d.published;
    if ($('heroDraft')) $('heroDraft').textContent = d.draft;
    $('statsBar').innerHTML =
      '<div class="stat total"><div class="n">' + d.total + '</div><div class="l">全部内容</div></div>' +
      '<div class="stat published"><div class="n">' + d.published + '</div><div class="l">已发布</div></div>' +
      '<div class="stat draft"><div class="n">' + d.draft + '</div><div class="l">草稿</div></div>' +
      '<div class="stat archived"><div class="n">' + d.archived + '</div><div class="l">已归档</div></div>';
  }

  async function loadList() {
    const params = new URLSearchParams({ page, pageSize });
    const kw = $('fKeyword').value.trim(); const st = $('fStatus').value; const cat = $('fCategory').value;
    if (kw) params.set('keyword', kw);
    if (st) params.set('status', st);
    if (cat) params.set('category_id', cat);
    const r = await api('GET', '/api/contents?' + params.toString());
    if (r.code !== 0) { toast(r.message); return; }
    const rows = r.data.list, pg = r.data.pagination;
    $('rows').innerHTML = rows.map((c) => {
      const catName = categories.find((x) => x.id === c.category_id);
      return '<tr>' +
        '<td>#' + c.id + '</td>' +
        '<td class="title-cell" title="' + escapeHtml(c.title) + '">' + escapeHtml(c.title) + '</td>' +
        '<td>' + (catName ? catName.name : '—') + '</td>' +
        '<td>' + statusBadge(c.status) + '</td>' +
        '<td>' + fmtTime(c.published_at) + '</td>' +
        '<td>' + fmtTime(c.updated_at) + '</td>' +
        '<td><div class="row-actions">' +
          '<button class="link-btn" data-act="detail" data-id="' + c.id + '">详情</button>' +
          '<button class="link-btn" data-act="edit" data-id="' + c.id + '">编辑</button>' +
          (c.status !== 'published' ? '<button class="link-btn" data-act="pub" data-id="' + c.id + '">发布</button>' : '') +
          '<button class="link-btn red" data-act="del" data-id="' + c.id + '">删除</button>' +
        '</div></td></tr>';
    }).join('');
    $('empty').hidden = rows.length > 0;
    $('pageInfo').textContent = '共 ' + pg.total + ' 条，第 ' + pg.page + '/' + (pg.totalPages || 1) + ' 页';
    $('pageNum').textContent = pg.page;
    $('prevBtn').disabled = page <= 1;
    $('nextBtn').disabled = page >= (pg.totalPages || 1);
  }

  function escapeHtml(s) { return window.AdminUtils.escapeHtml(s); }

  function openDrawer(item) {
    editingId = item ? item.id : null;
    $('drawerTitle').textContent = item ? '编辑内容 #' + item.id : '新增内容';
    $('fTitle').value = item ? item.title : '';
    $('fCat').value = item && item.category_id ? item.category_id : '';
    $('fState').value = item ? item.status : 'draft';
    $('fSummary').value = item ? item.summary : '';
    $('fBody').value = item ? item.body : '';
    $('fAuthor').value = item ? item.author : '';
    $('fTags').value = item && item.tags ? item.tags.join(', ') : '';
    $('fHtmlCode').value = item ? (item.html_code || '') : '';
    $('formError').hidden = true;
    $('demoBox').hidden = true;
    // 渲染模式
    var mode = item ? (item.render_mode || 'config') : 'config';
    var radios = document.querySelectorAll('input[name="renderMode"]');
    for (var i = 0; i < radios.length; i++) radios[i].checked = (radios[i].value === mode);
    switchSourcePane(mode);
    // 文件包入口
    $('uploadResult').hidden = true;
    $('fEntry').hidden = true;
    $('fZip').value = '';
    $('uploadResult').style.background = '';
    $('uploadResult').style.color = '';
    if (item && item.entry_file) {
      $('uploadResult').hidden = false;
      $('uploadResult').textContent = '已上传：' + (item.asset_dir || '') + ' · 入口 ' + item.entry_file;
    }
    $('overlay').hidden = false; $('drawer').hidden = false;
    if (item) loadDemoConfig(item.id);
  }

  function switchSourcePane(mode) {
    $('paneConfig').hidden = mode !== 'config';
    $('paneHtml').hidden = mode !== 'html';
    $('panePackage').hidden = mode !== 'package';
  }
  function closeDrawer() { $('overlay').hidden = true; $('drawer').hidden = true; editingId = null; }

  const DEMO_TEMPLATE = {
    demo_key: 'freefall', duration: 10, params: [], presets: [], steps: [],
    compare: {}, formulas: [], metrics: [], exercise: {}
  };
  const DEMO_HINT = '可直接编辑 JSON：demo_key、params、presets、steps、compare、formulas、metrics、exercise、duration。';

  async function loadDemoConfig(id) {
    const r = await api('GET', '/api/contents/' + id + '/demo-config');
    $('demoBox').hidden = false;
    $('demoSaveHint').textContent = DEMO_HINT;
    if (r.code !== 0) {
      $('demoKey').textContent = '· 尚未配置，填写后点击保存';
      $('demoJson').value = JSON.stringify(DEMO_TEMPLATE, null, 2);
      return;
    }
    const c = r.data;
    $('demoKey').textContent = '· ' + c.demo_key + '（' + c.params.length + ' 参数 / ' + c.presets.length + ' 预设 / ' + c.steps.length + ' 步骤）';
    $('demoJson').value = JSON.stringify(c, null, 2);
  }

  async function saveDemoConfig() {
    if (!editingId) { toast('请先保存内容，再编辑演示配置'); return; }
    let data;
    try { data = JSON.parse($('demoJson').value); }
    catch (e) { $('demoSaveHint').textContent = 'JSON 格式错误：' + e.message; return; }
    const r = await api('PUT', '/api/contents/' + editingId + '/demo-config', data);
    if (r.code !== 0) {
      const msg = (r.data && typeof r.data === 'object') ? Object.values(r.data).join('；') : r.message;
      $('demoSaveHint').textContent = '保存失败：' + msg;
      toast('演示配置保存失败');
      return;
    }
    $('demoSaveHint').textContent = '已保存，前台演示页刷新后生效。';
    $('demoKey').textContent = '· ' + r.data.demo_key;
    toast('演示配置已保存');
  }

  function collectForm() {
    var checked = document.querySelector('input[name="renderMode"]:checked');
    var mode = checked ? checked.value : 'config';
    var entrySel = $('fEntry');
    return {
      title: $('fTitle').value.trim(),
      category_id: $('fCat').value ? Number($('fCat').value) : null,
      status: $('fState').value,
      summary: $('fSummary').value.trim(),
      body: $('fBody').value,
      author: $('fAuthor').value.trim(),
      tags: $('fTags').value.split(',').map((x) => x.trim()).filter(Boolean),
      render_mode: mode,
      html_code: mode === 'html' ? $('fHtmlCode').value : '',
      // package 模式：下拉有值才覆盖；无值时不传，避免清空上传时已自动设置的入口
      entry_file: (mode === 'package' && entrySel.value) ? entrySel.value : undefined
    };
  }

  async function save() {
    const btn = $('saveBtn');
    btn.disabled = true; btn.classList.add('is-loading');
    try {
      const data = collectForm();
      const r = editingId
        ? await api('PUT', '/api/contents/' + editingId, data)
        : await api('POST', '/api/contents', data);
      if (r.code !== 0) {
        const err = $('formError'); err.hidden = false;
        err.textContent = (r.data && typeof r.data === 'object')
          ? Object.values(r.data).join('；') : r.message;
        return;
      }
      toast(editingId ? '已保存修改' : '内容已创建');
      closeDrawer(); loadList(); loadStats();
    } finally {
      btn.disabled = false; btn.classList.remove('is-loading');
    }
  }

  async function showDetail(id) {
    const r = await api('GET', '/api/contents/' + id);
    if (r.code !== 0) { toast(r.message); return; }
    const c = r.data;
    const cat = categories.find((x) => x.id === c.category_id);
    $('detailBody').innerHTML =
      '<dl class="detail-kv">' +
      '<dt>ID</dt><dd>#' + c.id + '</dd>' +
      '<dt>标题</dt><dd>' + escapeHtml(c.title) + '</dd>' +
      '<dt>分类</dt><dd>' + (cat ? cat.name : '未分类') + '</dd>' +
      '<dt>状态</dt><dd>' + statusBadge(c.status) + '</dd>' +
      '<dt>动画来源</dt><dd>' + ({ config: '配置驱动', html: 'HTML 代码', package: 'ZIP 文件包' }[c.render_mode] || c.render_mode || '配置驱动') + '</dd>' +
      '<dt>作者</dt><dd>' + escapeHtml(c.author || '—') + '</dd>' +
      '<dt>标签</dt><dd>' + (c.tags.join('、') || '—') + '</dd>' +
      '<dt>发布时间</dt><dd>' + fmtTime(c.published_at) + '</dd>' +
      '<dt>创建时间</dt><dd>' + fmtTime(c.created_at) + '</dd>' +
      '<dt>更新时间</dt><dd>' + fmtTime(c.updated_at) + '</dd>' +
      '</dl>' +
      '<div class="detail-body">' + escapeHtml(c.body || '（无正文）') + '</div>';
    $('detailModal').hidden = false;
  }

  async function uploadZip() {
    var file = $('fZip').files[0];
    if (!file) { toast('请先选择 ZIP 文件'); return; }
    // 新增内容尚无 id：先按当前表单创建，拿到 id 再上传
    if (!editingId) {
      var pre = collectForm();
      pre.render_mode = 'package';
      // 用户可能先传文件再填标题：空标题时用文件名自动填充，避免"字段校验失败"
      if (!pre.title) {
        pre.title = file.name.replace(/\.zip$/i, '') || '未命名动画';
        $('fTitle').value = pre.title;
      }
      var created = await api('POST', '/api/contents', pre);
      if (created.code !== 0) {
        // 展示具体字段错误，而非笼统的"字段校验失败"
        var msg = (created.data && typeof created.data === 'object')
          ? Object.values(created.data).join('；') : created.message;
        $('formError').hidden = false;
        $('formError').textContent = msg;
        toast('创建失败：' + msg);
        return;
      }
      editingId = created.data.id;
      $('drawerTitle').textContent = '编辑内容 #' + editingId;
      toast('内容已创建，继续上传文件包');
    }
    toast('正在上传并解压…');
    var base64 = await new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(String(reader.result).split(',')[1] || ''); };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
    var up = await api('POST', '/api/assets/upload', {
      content_id: editingId, zip_base64: base64
    });
    if (up.code !== 0) {
      var err = $('formError'); err.hidden = false;
      err.textContent = (up.data && typeof up.data === 'object') ? Object.values(up.data).join('；') : up.message;
      toast('上传失败'); return;
    }
    $('formError').hidden = true;
    $('uploadResult').hidden = false;
    var sel = $('fEntry'); sel.hidden = true; sel.innerHTML = '';
    up.data.html_entries.forEach(function (h) {
      var o = document.createElement('option'); o.value = h; o.textContent = h;
      if (h === up.data.entry_file) o.selected = true;
      sel.appendChild(o);
    });
    $('uploadResult').style.background = '';
    $('uploadResult').style.color = '';
    if (up.data.entry_file) {
      // 入口已自动设置并写入内容；下拉多于 1 个时才显示供切换
      var txt = '已解压 ' + up.data.files.length + ' 个文件，入口已设为 ' + up.data.entry_file;
      if (up.data.html_entries.length > 1) {
        sel.hidden = false;
        txt += '（可在下方切换后保存）';
      }
      // 有被跳过的危险文件：黄色警告提示（非致命）
      if (up.data.skipped && up.data.skipped.length) {
        txt += ' ｜ ' + (up.data.warning || ('已跳过 ' + up.data.skipped.length + ' 个危险文件'));
        $('uploadResult').style.background = '#FFF6E6';
        $('uploadResult').style.color = '#854F0B';
      }
      $('uploadResult').textContent = txt;
      toast(up.data.skipped && up.data.skipped.length ? '上传成功，已跳过危险文件' : '上传成功，入口已自动设置');
    } else {
      // 无 HTML：给出明确可操作的错误
      $('uploadResult').textContent = up.data.warning || '压缩包内没有 HTML 文件，无法设置入口页，请重新打包（需含 index.html）。';
      $('uploadResult').style.background = '#FCEBEB';
      $('uploadResult').style.color = '#791F1F';
      $('formError').hidden = false;
      $('formError').textContent = '未找到入口页：请重新上传含 index.html 的 ZIP 文件包。';
      toast('上传包缺少 HTML 入口');
    }
  }

  function bind() {
    $('searchBtn').addEventListener('click', () => { page = 1; loadList(); });
    $('clearBtn').addEventListener('click', () => {
      $('fKeyword').value = ''; $('fStatus').value = ''; $('fCategory').value = ''; page = 1; loadList();
    });
    $('newBtn').addEventListener('click', () => openDrawer(null));
    $('closeDrawer').addEventListener('click', closeDrawer);
    $('cancelBtn').addEventListener('click', closeDrawer);
    $('overlay').addEventListener('click', closeDrawer);
    $('saveBtn').addEventListener('click', save);
    $('saveDemoBtn').addEventListener('click', saveDemoConfig);
    var radios = document.querySelectorAll('input[name="renderMode"]');
    for (var i = 0; i < radios.length; i++) {
      radios[i].addEventListener('change', function () { switchSourcePane(this.value); });
    }
    $('uploadBtn').addEventListener('click', uploadZip);
    $('closeDetail').addEventListener('click', () => $('detailModal').hidden = true);
    $('detailModal').addEventListener('click', (e) => { if (e.target === $('detailModal')) $('detailModal').hidden = true; });
    $('prevBtn').addEventListener('click', () => { if (page > 1) { page--; loadList(); } });
    $('nextBtn').addEventListener('click', () => { page++; loadList(); });

    $('rows').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-act]'); if (!btn) return;
      const id = btn.dataset.id, act = btn.dataset.act;
      if (act === 'edit') {
        const r = await api('GET', '/api/contents/' + id);
        if (r.code === 0) openDrawer(r.data);
      } else if (act === 'detail') {
        showDetail(id);
      } else if (act === 'pub') {
        const r = await api('PATCH', '/api/contents/' + id + '/status', { status: 'published' });
        toast(r.code === 0 ? '已发布' : r.message); loadList(); loadStats();
      } else if (act === 'del') {
        if (!confirm('确认删除内容 #' + id + '？此操作不可撤销。')) return;
        const r = await api('DELETE', '/api/contents/' + id);
        toast(r.code === 0 ? '已删除' : r.message); loadList(); loadStats();
      }
    });
  }

  async function init() {
    if (!window.AdminAuth.guard()) return;
    bind();
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    $('apiBadge').classList.toggle('err', h.code !== 0);
    await loadCategories();
    await loadStats();
    await loadList();
  }
  init();
})();
