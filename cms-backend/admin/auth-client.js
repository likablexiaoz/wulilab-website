/* 管理端认证工具：token 存取、带令牌请求、401 跳登录、页面守卫。 */
(function () {
  'use strict';
  var KEY = 'cms_admin_token';

  // 后台导航单一事实源：运行时统一渲染，避免 8 个页面里的重复链接顺序漂移
  var ADMIN_NAV = [
    { href: '/admin', label: '内容', group: '内容运营', icon: 'doc' },
    { href: '/admin/categories.html', label: '分类', icon: 'grid' },
    { href: '/admin/courses', label: '课程', icon: 'book' },
    { href: '/admin/stats.html', label: '统计', icon: 'chart' },
    { href: '/admin/questions.html', label: '题库', icon: 'quiz' },
    { href: '/admin/notices', label: '公告', icon: 'bell' },
    { href: '/admin/question-demos.html', label: '题目演示', icon: 'play' },
    { href: '/admin/users.html', label: '用户', icon: 'user' },
    { href: '/admin/teaching.html', label: '教学编排', group: '教学与治理', icon: 'layers' },
    { href: '/admin/review.html', label: '内容审核', icon: 'shield' },
    { href: '/', label: '查看站点', group: '站点', icon: 'external' }
  ];

  // 侧边导航线性图标（16-18px 描边，跟随文字颜色）
  var NAV_ICONS = {
    doc: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>',
    grid: '<rect x="4" y="4" width="7" height="7" rx="1.6"/><rect x="13" y="4" width="7" height="7" rx="1.6"/><rect x="4" y="13" width="7" height="7" rx="1.6"/><rect x="13" y="13" width="7" height="7" rx="1.6"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v14.5H6.5A2.5 2.5 0 0 0 4 20z"/><path d="M4 20a2.5 2.5 0 0 1 2.5-2.5H20V21H6.5"/>',
    chart: '<path d="M5 20V11"/><path d="M12 20V4"/><path d="M19 20v-6"/><path d="M3 20h18"/>',
    quiz: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.2a2.5 2.5 0 1 1 3.9 2.1c-.9.6-1.5 1.1-1.5 2.2"/><circle cx="12" cy="17" r=".9" fill="currentColor" stroke="none"/>',
    bell: '<path d="M4 10v4h3l7 4V6l-7 4z"/><path d="M17 9a4.5 4.5 0 0 1 0 6"/>',
    play: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M10 8.6l4.8 2.4-4.8 2.4z" fill="currentColor" stroke="none"/><path d="M8 21h8"/>',
    layers: '<path d="M12 3l2.2 5.6L20 10l-5.8 1.4L12 17l-2.2-5.6L4 10l5.8-1.4z"/>',
    shield: '<path d="M12 3l7 3v5c0 4.4-2.9 7.7-7 9-4.1-1.3-7-4.6-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/>'
  };
  function navIcon(name) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      (NAV_ICONS[name] || NAV_ICONS.doc) + '</svg>';
  }

  function getToken() { try { return localStorage.getItem(KEY); } catch (_) { return null; } }
  function setToken(t) { try { localStorage.setItem(KEY, t); } catch (_) {} }
  function clearToken() {
    try {
      localStorage.removeItem(KEY);
      localStorage.removeItem('cms_user_token');
      localStorage.removeItem('cms_user');
    } catch (_) {}
  }

  // 统一登录页地址：携带当前后台地址作为回跳目标
  function loginUrl() {
    var next = location.pathname + location.search;
    if (location.pathname.endsWith('login.html')) next = '/admin';
    return '/login?next=' + encodeURIComponent(next);
  }

  // 未登录时跳转统一登录页（排除已废弃的后台登录页自身）
  function guard() {
    if (!getToken() && !location.pathname.endsWith('login.html')) {
      location.replace(loginUrl());
      return false;
    }
    return true;
  }

  // 统一请求：自动带 Bearer token；401 时清除 token 并跳转登录
  async function request(path, options) {
    var opt = options || {};
    opt.headers = Object.assign({}, opt.headers || {}, { 'Accept': 'application/json' });
    var t = getToken();
    if (t) opt.headers['Authorization'] = 'Bearer ' + t;
    var res = await fetch(path, opt);
    if (res.status === 401) {
      clearToken();
      if (!location.pathname.endsWith('login.html')) location.replace(loginUrl());
      var err = new Error('未登录或令牌已失效'); err.code = 401; throw err;
    }
    return res.json();
  }

  // 按当前路径统一渲染左侧导航（图标 + 分组），并标记当前页
  function injectNav() {
    if (location.pathname.endsWith('login.html')) return;
    var nav = document.querySelector('.side-nav') || document.querySelector('.top-actions');
    if (!nav) return;
    var current = location.pathname.replace(/\/+$/, '') || '/';
    var norm = current.replace(/\.html$/, '');
    var html = '';
    ADMIN_NAV.forEach(function (item) {
      var target = item.href.replace(/\.html$/, '');
      var active = item.href === '/admin'
        ? (current === '/admin' || current === '/admin/index.html')
        : (item.href !== '/' && norm === target);
      if (item.group) html += '<span class="side-group">' + item.group + '</span>';
      html += '<a href="' + item.href + '" class="side-link' +
        (active ? ' is-active' : '') + (item.href === '/' ? ' site-link' : '') + '"' +
        (active ? ' aria-current="page"' : '') + '>' +
        navIcon(item.icon) + '<span class="side-label">' + item.label + '</span>' +
        (item.href === '/' ? '<span class="side-ext" aria-hidden="true">↗</span>' : '') + '</a>';
    });
    nav.innerHTML = html;
    bindSidebar();
  }

  // 侧边导航：窄屏抽屉开关，桌面端保持常驻
  function bindSidebar() {
    var toggle = document.getElementById('sideToggle');
    var backdrop = document.getElementById('sideBackdrop');
    if (!toggle || toggle.getAttribute('data-bound') === '1') return;
    toggle.setAttribute('data-bound', '1');
    function setOpen(open) {
      document.body.classList.toggle('side-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '收起后台导航' : '打开后台导航');
      if (backdrop) backdrop.hidden = !open;
    }
    toggle.addEventListener('click', function () {
      setOpen(!document.body.classList.contains('side-open'));
    });
    if (backdrop) backdrop.addEventListener('click', function () { setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('side-open')) setOpen(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1024) setOpen(false);
    });
    var nav = document.getElementById('sideNav');
    if (nav) nav.addEventListener('click', function (e) {
      var a = e.target && e.target.closest ? e.target.closest('a') : null;
      if (a && window.innerWidth <= 1024) setOpen(false);
    });
  }

  // 个人设置抽屉：查看账号信息、修改显示名与密码
  function profileHtml() {
    return '<div class="profile-overlay" id="profileOverlay" hidden></div>' +
      '<aside class="profile-drawer" id="profileDrawer" hidden>' +
      '<div class="profile-head"><h2>个人设置</h2><button type="button" id="profileClose">×</button></div>' +
      '<div class="profile-body">' +
      '<div class="form-row"><label>用户名</label><input id="pfUsername" readonly></div>' +
      '<div class="form-row"><label>角色</label><input id="pfRole" readonly></div>' +
      '<div class="form-row"><label>状态</label><input id="pfStatus" readonly></div>' +
      '<div class="form-row"><label>显示名</label><input id="pfDisplay" maxlength="40"></div>' +
      '<hr>' +
      '<div class="form-row"><label>当前密码</label><input id="pfCurrent" type="password" autocomplete="current-password" placeholder="修改密码时填写"></div>' +
      '<div class="form-row"><label>新密码</label><input id="pfNew" type="password" autocomplete="new-password" placeholder="至少 6 位"></div>' +
      '<div class="form-row"><label>确认新密码</label><input id="pfConfirm" type="password" autocomplete="new-password" placeholder="再次输入新密码"></div>' +
      '<div class="profile-error" id="profileError" hidden></div>' +
      '</div>' +
      '<div class="profile-foot"><button class="btn" type="button" id="profileCancel">取消</button>' +
      '<button class="btn primary" type="button" id="profileSave">保存</button></div>' +
      '</aside>';
  }
  function setProfileError(msg) {
    var box = document.getElementById('profileError');
    if (!box) return;
    box.textContent = msg || '';
    box.hidden = !msg;
  }
  async function loadProfile() {
    var r = await request('/api/auth/profile');
    if (r.code !== 0) { setProfileError(r.message || '资料加载失败'); return; }
    var d = r.data;
    document.getElementById('pfUsername').value = d.username;
    document.getElementById('pfRole').value = ({ admin: '管理员', teacher: '教师', student: '学生' })[d.role] || d.role;
    document.getElementById('pfStatus').value = d.status === 'active' ? '正常' : d.status;
    document.getElementById('pfDisplay').value = d.display_name || '';
  }
  function closeProfile() {
    document.getElementById('profileOverlay').hidden = true;
    document.getElementById('profileDrawer').hidden = true;
    setProfileError('');
  }
  async function saveProfile() {
    setProfileError('');
    var display = document.getElementById('pfDisplay').value.trim();
    var current = document.getElementById('pfCurrent').value;
    var next = document.getElementById('pfNew').value;
    var confirm = document.getElementById('pfConfirm').value;
    if (display.length < 2 || display.length > 40) { setProfileError('显示名需为 2-40 个字符'); return; }
    if (current || next || confirm) {
      if (!current || !next) { setProfileError('请填写当前密码与新密码'); return; }
      if (next !== confirm) { setProfileError('两次输入的新密码不一致'); return; }
      if (next.length < 6) { setProfileError('新密码至少 6 位'); return; }
    }
    var body = { display_name: display };
    if (next) { body.current_password = current; body.new_password = next; }
    var r = await request('/api/auth/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.code !== 0) { setProfileError(r.message || '保存失败'); return; }
    try {
      var me = JSON.parse(localStorage.getItem('cms_user') || 'null');
      if (me) { me.display_name = r.data.display_name; localStorage.setItem('cms_user', JSON.stringify(me)); }
    } catch (_) { /* 忽略本地缓存异常 */ }
    ['pfCurrent', 'pfNew', 'pfConfirm'].forEach(function (id) { document.getElementById(id).value = ''; });
    closeProfile();
  }
  function injectProfile() {
    if (location.pathname.endsWith('login.html')) return;
    var bar = document.querySelector('.side-foot') || document.querySelector('.top-actions');
    if (!bar || document.getElementById('profileBtn')) return;
    var btn = document.createElement('button');
    btn.id = 'profileBtn'; btn.type = 'button'; btn.className = 'side-user-btn';
    btn.textContent = '个人设置';
    btn.addEventListener('click', function () {
      document.getElementById('profileOverlay').hidden = false;
      document.getElementById('profileDrawer').hidden = false;
      setProfileError('');
      loadProfile();
    });
    bar.appendChild(btn);
    var host = document.createElement('div');
    host.innerHTML = profileHtml();
    while (host.firstChild) document.body.appendChild(host.firstChild);
    document.getElementById('profileClose').addEventListener('click', closeProfile);
    document.getElementById('profileCancel').addEventListener('click', closeProfile);
    document.getElementById('profileOverlay').addEventListener('click', closeProfile);
    document.getElementById('profileSave').addEventListener('click', saveProfile);
  }

  // 自动在侧栏底部注入「退出登录」按钮（登录页除外）
  function injectLogout() {
    if (location.pathname.endsWith('login.html')) return;
    var bar = document.querySelector('.side-foot') || document.querySelector('.top-actions');
    if (!bar || document.getElementById('logoutBtn')) return;
    var btn = document.createElement('button');
    btn.id = 'logoutBtn'; btn.type = 'button'; btn.className = 'side-user-btn logout';
    btn.textContent = '退出登录';
    btn.addEventListener('click', function () { clearToken(); location.replace('/login'); });
    bar.appendChild(btn);
  }
  function initChrome() { injectNav(); injectProfile(); injectLogout(); bindSidebar(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initChrome);
  else initChrome();

  window.AdminAuth = {
    getToken: getToken, setToken: setToken, clearToken: clearToken,
    guard: guard, request: request
  };
})();
