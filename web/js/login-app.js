/*
 * login-app.js — 一体化登录工作台
 * 未登录显示登录表单；登录后在同一个 /login 页面内切换为管理后台或用户后台。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('loginForm');
  if (!form) return;
  var api = window.Visitor.api;
  var errorBox = $('loginError');
  var submit = $('loginSubmit');
  var workspace = $('workspace');
  var frame = $('workspaceFrame');

  function showError(message) { errorBox.textContent = message; errorBox.hidden = false; }
  function clearError() { errorBox.hidden = true; errorBox.textContent = ''; }
  function roleTarget(user) { return user.role === 'admin' ? '/admin' : '/profile'; }
  // 支持登录后回到来源页（仅允许站内相对路径，防开放重定向）
  function nextTarget() {
    try {
      var n = new URLSearchParams(location.search).get('next') || '';
      if (n && n.charAt(0) === '/' && n.charAt(1) !== '/' && n.indexOf('\\') < 0) return n;
    } catch (_) {}
    return '';
  }
  function roleName(user) { return user.role === 'admin' ? '管理后台' : '用户后台'; }

  function storeSession(user, token) {
    try {
      localStorage.removeItem('cms_admin_token');
      localStorage.setItem('cms_user_token', token);
      localStorage.setItem('cms_user', JSON.stringify(user));
      if (user.role === 'admin') localStorage.setItem('cms_admin_token', token);
    } catch (_) { /* 隐私模式下仍可继续本次会话 */ }
  }
  function clearSession() {
    try {
      localStorage.removeItem('cms_user_token');
      localStorage.removeItem('cms_admin_token');
      localStorage.removeItem('cms_user');
    } catch (_) { /* 忽略 */ }
  }

  function openWorkspace(user) {
    var target = roleTarget(user);
    document.body.classList.add('workspace-active');
    workspace.hidden = false;
    $('workspaceName').textContent = roleName(user);
    $('workspaceUser').textContent = (user.display_name || user.username || '') + ' · ' +
      (user.role === 'admin' ? '管理员' : user.role === 'teacher' ? '教师' : '学生');
    $('workspaceOpen').href = target;
    frame.src = target;
    frame.onload = function () {
      // 用户后台复用站点页面，嵌入时去掉重复页头页脚，保留主内容
      if (user.role === 'admin') return;
      try {
        var d = frame.contentDocument;
        var siteHeader = d && d.querySelector('.site-header');
        var siteFooter = d && d.querySelector('.site-footer');
        var ambient = d && d.querySelectorAll('.ambient, .ambient-control');
        if (siteHeader) siteHeader.style.display = 'none';
        if (siteFooter) siteFooter.style.display = 'none';
        if (ambient) Array.prototype.forEach.call(ambient, function (el) { el.style.display = 'none'; });
      } catch (_) { /* 跨站限制时忽略 */ }
    };
  }

  function showLogin() {
    document.body.classList.remove('workspace-active');
    workspace.hidden = true;
    frame.removeAttribute('src');
    form.reset();
    clearError();
  }

  $('workspaceLogout').addEventListener('click', function () {
    clearSession();
    showLogin();
  });

  async function restore() {
    var token = null;
    var user = null;
    try {
      token = localStorage.getItem('cms_user_token') || localStorage.getItem('cms_admin_token');
      user = JSON.parse(localStorage.getItem('cms_user') || 'null');
    } catch (_) { /* 忽略损坏缓存 */ }
    if (!token || !user) return;
    try {
      var r = await fetch('/api/auth/me', { headers: { Authorization: 'Bearer ' + token } })
        .then(function (res) { return res.json(); });
      if (r.code === 0) {
        var nt = nextTarget();
        if (nt) { location.href = nt; return; }
        openWorkspace(r.data);
      } else { clearSession(); }
    } catch (_) { /* 网络异常时保留登录表单 */ }
  }
  restore();

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearError();
    var username = $('loginUsername').value.trim();
    var password = $('loginPassword').value;
    if (!username || !password) { showError('请输入用户名与密码'); return; }

    submit.disabled = true;
    submit.textContent = '登录中…';
    try {
      var r = await api('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username, password: password })
      });
      if (r.code !== 0) { showError(r.message || '登录失败，请稍后重试'); return; }
      storeSession(r.data.user, r.data.token);
      var nt = nextTarget();
      if (nt) { location.href = nt; return; }
      if (window.Toast) window.Toast.show('登录成功，已进入' + roleName(r.data.user));
      openWorkspace(r.data.user);
    } catch (err) {
      showError('网络错误，请稍后重试');
    } finally {
      submit.disabled = false;
      submit.innerHTML = '登录 <span aria-hidden="true">↗</span>';
    }
  });
})();
