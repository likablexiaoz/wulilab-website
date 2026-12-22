/*
 * utils.js — 管理端公共工具（零依赖）
 * 挂载 AdminUtils.escapeHtml 文本转义。
 * 请求与鉴权由 auth-client.js 负责，避免两处重复实现。
 */
(function () {
  'use strict';
  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return ESC[m]; });
  }
  window.AdminUtils = { escapeHtml: escapeHtml };
})();
