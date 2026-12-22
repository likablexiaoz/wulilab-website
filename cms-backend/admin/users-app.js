'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  let me = null;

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
  function fmt(v) { return v ? new Date(v).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-') : '从未登录'; }

  async function load() {
    const r = await api('GET', '/api/users');
    if (r.code === 3002) {
      $('rows').innerHTML = '<tr><td colspan="7" class="empty">需要管理员权限才能查看用户列表。</td></tr>';
      $('newBtn').disabled = true;
      return;
    }
    if (r.code !== 0) { toast(r.message); return; }
    const rows = r.data || [];
    $('userCount').textContent = rows.length;
    $('empty').hidden = rows.length > 0;
    $('rows').innerHTML = rows.map((u) => '<tr>' +
      '<td>#' + Number(u.id) + '</td>' +
      '<td><strong>' + esc(u.username) + '</strong>' + (me && me.id === u.id ? ' <span class="badge published">当前账号</span>' : '') + '</td>' +
      '<td>' + esc(u.display_name || '—') + '</td>' +
      '<td>' + (u.role === 'admin' ? '管理员' : u.role === 'student' ? '学生' : '教师') + '</td>' +
      '<td>' + (u.status === 'active' ? '<span class="badge published">正常</span>' : '<span class="badge draft">停用</span>') + '</td>' +
      '<td style="color:var(--ink2)">' + fmt(u.last_login_at) + '</td>' +
      '<td>' + (me && me.id === u.id ? '<span style="color:var(--ink3)">—</span>' :
        '<button class="link-btn" data-edit="' + u.id + '">编辑</button> ' +
        '<button class="link-btn red" data-del="' + u.id + '">删除</button>') + '</td></tr>').join('');
  }

  async function loadRegistration() {
    const r = await api('GET', '/api/users/registration');
    if (r.code !== 0) { $('regState').textContent = '读取失败'; return; }
    $('regEnabled').value = String(!!r.data.enabled);
    $('regTeacherCode').value = r.data.teacherCode || '';
    $('regState').textContent = r.data.enabled ? '注册已开启' : '注册已关闭';
  }

  let editingId = null;
  function openDrawer(user) {
    editingId = user ? Number(user.id) : null;
    $('drawerTitle').textContent = user ? '编辑用户' : '新增用户';
    $('fUsername').value = user ? user.username : '';
    $('fUsername').disabled = !!user;
    $('fPassword').value = '';
    $('fPasswordLabel').textContent = user ? '新密码（留空不改）' : '密码 *';
    $('fPassword').placeholder = user ? '留空表示不修改' : '至少 6 位';
    $('fDisplay').value = user ? (user.display_name || '') : '';
    $('fRole').value = user ? user.role : 'teacher';
    $('fStatus').value = user ? user.status : 'active';
    $('saveBtn').textContent = user ? '保存' : '创建';
    $('formError').hidden = true;
    $('overlay').hidden = false; $('drawer').hidden = false;
  }
  function closeDrawer() { $('overlay').hidden = true; $('drawer').hidden = true; }

  async function save() {
    const password = $('fPassword').value;
    if ((!editingId && password.length < 6) || (editingId && password && password.length < 6)) {
      const err = $('formError'); err.hidden = false; err.textContent = '密码至少 6 位'; return;
    }
    const btn = $('saveBtn');
    btn.disabled = true; btn.classList.add('is-loading');
    try {
      const base = {
        display_name: $('fDisplay').value.trim(),
        role: $('fRole').value
      };
      let method = 'POST', path = '/api/users';
      if (editingId) {
        method = 'PUT'; path = '/api/users/' + editingId;
        base.status = $('fStatus').value;
        if (password) base.password = password;
      } else {
        base.username = $('fUsername').value.trim();
        base.password = password;
      }
      const r = await api(method, path, base);
      if (r.code !== 0) {
        const err = $('formError'); err.hidden = false;
        err.textContent = (r.data && typeof r.data === 'object') ? Object.values(r.data).join('；') : r.message;
        return;
      }
      toast(editingId ? '用户已更新' : '用户已创建'); closeDrawer(); await load();
    } finally {
      btn.disabled = false; btn.classList.remove('is-loading');
    }
  }

  function bind() {
    $('regSave').addEventListener('click', async () => {
      const enabled = $('regEnabled').value === 'true';
      const teacherCode = $('regTeacherCode').value.trim();
      const r = await api('PUT', '/api/users/registration', { enabled: enabled, teacherCode: teacherCode });
      toast(r.code === 0 ? '注册设置已保存' : r.message);
      if (r.code === 0) await loadRegistration();
    });
    $('newBtn').addEventListener('click', () => openDrawer());
    $('closeDrawer').addEventListener('click', closeDrawer);
    $('cancelBtn').addEventListener('click', closeDrawer);
    $('overlay').addEventListener('click', closeDrawer);
    $('saveBtn').addEventListener('click', save);
    $('rows').addEventListener('click', async (e) => {
      const edit = e.target.closest('[data-edit]');
      if (edit) {
        const u = (await api('GET', '/api/users')).data.find((x) => Number(x.id) === Number(edit.dataset.edit));
        if (u) openDrawer(u);
        return;
      }
      const btn = e.target.closest('[data-del]'); if (!btn) return;
      const id = Number(btn.dataset.del);
      if (!confirm('确认删除用户 #' + id + '？')) return;
      const r = await api('DELETE', '/api/users/' + id);
      toast(r.code === 0 ? '已删除' : r.message);
      if (r.code === 0) await load();
    });
  }

  async function init() {
    if (!window.AdminAuth.guard()) return;
    bind();
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    $('apiBadge').classList.toggle('err', h.code !== 0);
    const m = await api('GET', '/api/auth/me');
    if (m.code === 0) me = m.data;
    await loadRegistration();
    await load();
  }
  init();
})();
