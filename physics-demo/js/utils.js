/*
 * utils.js — 前台公共工具（零依赖）
 * 挂载 window.Utils：escapeHtml 文本转义、apiFetch 带超时的 JSON 请求。
 */
(function () {
  'use strict';

  var ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) { return ESC[m]; });
  }

  // 带超时的 JSON 请求：返回解析结果，超时/网络错误抛出带 code 的 Error
  function apiFetch(path, options, timeoutMs) {
    var opts = options || {};
    opts.headers = Object.assign({ 'Accept': 'application/json' }, opts.headers || {});
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (ctrl) opts.signal = ctrl.signal;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 10000) : null;
    return fetch(path, opts)
      .then(function (r) {
        var ct = r.headers.get('content-type') || '';
        // 后端返回 HTML 错误页（PHP 报错）时，给出明确提示而非抛 JSON 解析错误
        if (ct.indexOf('application/json') < 0) {
          return r.text().then(function (txt) {
            var snippet = String(txt || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
            var e = new Error('后端返回了非 JSON 响应（可能是 PHP 报错页）：' + (snippet || '空响应') + '。请查看服务器 PHP 错误日志。');
            e.code = 'BAD_RESPONSE'; e.status = r.status; throw e;
          });
        }
        if (!r.ok) { var e = new Error('HTTP ' + r.status); e.code = r.status; throw e; }
        return r.json();
      })
      .catch(function (e) {
        if (e.name === 'AbortError') { var t = new Error('请求超时'); t.code = 'TIMEOUT'; throw t; }
        if (e.code == null) { var n = new Error('网络错误：' + e.message); n.code = 'NETWORK'; throw n; }
        throw e;
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  window.Utils = { escapeHtml: escapeHtml, apiFetch: apiFetch };
})();
