'use strict';
(function () {
  var $ = function (id) { return document.getElementById(id); };

  async function login() {
    var error = $('loginError'); error.hidden = true;
    var btn = $('loginBtn'); btn.disabled = true; btn.textContent = '登录中…';
    try {
      var res = await fetch('/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: $('username').value.trim(), password: $('password').value })
      });
      var data = await res.json();
      if (data.code !== 0) {
        error.textContent = data.message || '登录失败'; error.hidden = false;
        btn.disabled = false; btn.textContent = '登录'; return;
      }
      window.AdminAuth.setToken(data.data.token);
      location.replace('/admin/');
    } catch (e) {
      error.textContent = '网络错误：' + e.message; error.hidden = false;
      btn.disabled = false; btn.textContent = '登录';
    }
  }

  $('loginBtn').addEventListener('click', login);
  $('password').addEventListener('keydown', function (e) { if (e.key === 'Enter') login(); });

  // 已登录则直接进后台
  if (window.AdminAuth.getToken()) location.replace('/admin/');
})();
