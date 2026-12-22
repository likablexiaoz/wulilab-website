/*
 * toast.js — 全局轻提示
 * 暴露 window.Toast.show(message, type)，并对带 data-toast 的按钮自动反馈。
 */
(function () {
  'use strict';
  if (window.Toast) return;

  var stack = document.querySelector('.toast-stack');
  if (!stack) {
    stack = document.createElement('div');
    stack.className = 'toast-stack';
    stack.setAttribute('role', 'status');
    stack.setAttribute('aria-live', 'polite');
    document.body.appendChild(stack);
  }

  function show(message, type) {
    var node = document.createElement('div');
    node.className = 'toast toast-' + (type || 'info');
    node.textContent = message;
    stack.appendChild(node);
    requestAnimationFrame(function () { node.classList.add('is-in'); });
    setTimeout(function () {
      node.classList.remove('is-in');
      setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 240);
    }, 2600);
  }

  window.Toast = { show: show };

  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-toast]');
    if (b) show(b.getAttribute('data-toast'), b.getAttribute('data-toast-type') || 'success');
  });
})();
