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
        if (!r.ok) {
          return r.text().then(function (txt) {
            var msg = 'HTTP ' + r.status;
            try { var j = JSON.parse(txt); if (j && j.message) msg = j.message; } catch (_) { /* 保留状态码 */ }
            var e = new Error(msg); e.code = r.status; e.status = r.status; throw e;
          });
        }
        return r.json();
      })
      .catch(function (e) {
        if (e.name === 'AbortError') { var t = new Error('请求超时'); t.code = 'TIMEOUT'; throw t; }
        if (e.code == null) { var n = new Error('网络错误：' + e.message); n.code = 'NETWORK'; throw n; }
        throw e;
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  // 按教材先后排序：一级册次 sort_order → 二级章 sort_order → 内容 id。
  // 未归入教材目录的内容排在最后，保持原有相对稳定顺序。
  function sortByTextbook(list, categories) {
    var cats = categories || [];
    var byId = {};
    cats.forEach(function (c) { byId[c.id] = c; });
    function key(c) {
      var ch = byId[c.category_id];
      if (!ch) return [9999, 9999, c.id || 0];
      var book = ch.parent_id ? byId[ch.parent_id] : null;
      return [book ? (book.sort_order || 0) : (ch.sort_order || 0),
              ch.parent_id ? (ch.sort_order || 0) : 0,
              c.id || 0];
    }
    return (list || []).slice().sort(function (a, b) {
      var ka = key(a), kb = key(b);
      for (var i = 0; i < ka.length; i++) {
        if (ka[i] !== kb[i]) return ka[i] - kb[i];
      }
      return 0;
    });
  }

  // 从内容的 iframe 代码中提取演示资源名，映射到已生成的缩略图
  function demoThumb(content) {
    if (content && content.demo_thumb) return content.demo_thumb;
    var code = String((content && content.html_code) || '');
    var m = code.match(/\/geogebra\/demos\/([^"']+)\.html/i);
    return m ? '/thumbs/' + m[1] + '.png' : '';
  }

  window.Utils = {
    escapeHtml: escapeHtml, apiFetch: apiFetch,
    sortByTextbook: sortByTextbook, demoThumb: demoThumb
  };
})();
