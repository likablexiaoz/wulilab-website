/*
 * register-app.js — 前台用户注册
 * 教师需邀请码；学生可直接注册。成功后保存令牌并跳转学习中心。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('registerForm');
  if (!form) return;
  var api = window.Visitor.api;
  var errorBox = $('regError');
  var submit = $('regSubmit');
  var role = $('regRole');
  var codeRow = $('codeRow');

  function showError(message) {
    errorBox.textContent = message;
    errorBox.hidden = false;
  }
  function clearError() { errorBox.hidden = true; errorBox.textContent = ''; }
  function syncRole() { codeRow.hidden = role.value !== 'teacher'; }
  role.addEventListener('change', syncRole);
  syncRole();

  var copyBtn = $('copyWechat');
  copyBtn.addEventListener('click', async function () {
    var text = 'centoschat';
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
      else {
        var ta = document.createElement('textarea');
        ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.focus(); ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) throw new Error('copy failed');
      }
      copyBtn.textContent = '已复制';
      if (window.Toast) window.Toast.show('微信号已复制');
      setTimeout(function () { copyBtn.textContent = '复制'; }, 1800);
    } catch (e) {
      copyBtn.textContent = '请手动复制';
      if (window.Toast) window.Toast.show('复制失败，请手动复制', 'error');
      setTimeout(function () { copyBtn.textContent = '复制'; }, 1800);
    }
  });

  api('/api/auth/register/config').then(function (r) {
    if (r.code === 0 && r.data && !r.data.enabled) {
      showError('注册当前已关闭，请联系管理员。');
      submit.disabled = true;
    } else if (r.code === 0 && r.data && r.data.minPasswordLength) {
      $('regPassword').placeholder = '至少 ' + r.data.minPasswordLength + ' 位';
    }
  }).catch(function () { /* 配置读取失败时仍允许提交，由服务端返回明确错误 */ });

  form.addEventListener('submit', async function (e) {
    e.preventDefault();
    clearError();
    var username = $('regUsername').value.trim();
    var displayName = $('regDisplay').value.trim();
    var password = $('regPassword').value;
    var confirm = $('regConfirm').value;
    var payload = {
      username: username,
      display_name: displayName,
      password: password,
      role: role.value
    };
    if (role.value === 'teacher') payload.code = $('regCode').value.trim();

    if (password !== confirm) { showError('两次输入的密码不一致'); return; }
    if (!username || !displayName || !password) { showError('请填写完整注册信息'); return; }

    submit.disabled = true;
    submit.textContent = '提交中…';
    try {
      var r = await api('/api/auth/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (r.code !== 0) { showError(r.message || '注册失败，请稍后重试'); return; }
      try {
        localStorage.setItem('cms_user_token', r.data.token);
        localStorage.setItem('cms_user', JSON.stringify(r.data.user));
      } catch (_) { /* 隐私模式下仍可直接使用当前会话 */ }
      var nt = '';
      try { var n = new URLSearchParams(location.search).get('next') || ''; if (n && n.charAt(0) === '/' && n.charAt(1) !== '/' && n.indexOf('\\') < 0) nt = n; } catch (_) {}
      if (window.Toast) window.Toast.show(nt ? '注册成功，正在进入班主任工作台…' : '注册成功，正在进入学习中心…');
      setTimeout(function () { location.href = nt || '/profile'; }, 700);
    } catch (err) {
      showError('网络错误，请稍后重试');
    } finally {
      submit.disabled = false;
      submit.innerHTML = '创建账号 <span aria-hidden="true">↗</span>';
    }
  });
})();
