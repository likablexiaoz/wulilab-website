/*
 * shield.js — 受保护动画资源的短时票据解析器
 * 演示 / 题目动画 / 文件包入口不直接暴露静态地址：
 * 前端先向 /api/shield/ticket 申请 180 秒签名票据，再让 iframe 加载 /protected/... 加密视图。
 */
(function () {
  'use strict';
  var cache = {};
  function fetchTicket(key, url) {
    if (cache[key] && cache[key].exp > Date.now() + 3000) return Promise.resolve(cache[key]);
    return fetch(url, { credentials: 'same-origin', headers: { 'Accept': 'application/json' } })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || j.code !== 0 || !j.data || !j.data.url) throw new Error((j && j.message) || '无法获取资源访问凭证');
        var entry = { url: j.data.url, exp: Date.now() + ((j.data.expires_in || 120) * 1000) };
        cache[key] = entry;
        return entry;
      });
  }
  function contentTicket(cid) {
    return fetchTicket('c' + cid, '/api/shield/ticket?content_id=' + encodeURIComponent(cid));
  }
  function sourceTicket(src) {
    return fetchTicket('s' + src, '/api/shield/ticket?src=' + encodeURIComponent(src));
  }
  function needsShield(src) {
    return /^\/(?:geogebra\/(?!GeoGebra(?:\/|$))[^?#]+|assets\/|physics-demo\/|phet\/sims\/)/.test(String(src || ''));
  }
  function resolve(src) {
    src = String(src || '');
    if (!needsShield(src) || /^\/protected\//.test(src)) return Promise.resolve(src);
    if (/^\/geogebra\//.test(src) || /^\/assets\//.test(src)) {
      return sourceTicket(src).then(function (t) { return t.url; });
    }
    // physics-demo / phet/sims 由页面凭证 + 站内来源校验保护，原地址即可
    return Promise.resolve(src);
  }
  function setFrame(frame, src) {
    if (!frame) return Promise.resolve();
    return resolve(src).then(function (url) {
      frame.src = url;
    }).catch(function (e) {
      try {
        frame.removeAttribute('src');
        frame.srcdoc = '<!doctype html><meta charset="utf-8"><body style="margin:0;display:grid;place-items:center;height:100%;background:#101c16;color:#c7dacd;font:14px system-ui,sans-serif">' +
          '<div style="text-align:center;padding:20px"><b>动画加载失败</b><br><span style="color:#9ab3a3">' +
          String((e && e.message) || '请刷新重试').replace(/[<>&]/g, '') + '</span></div></body>';
      } catch (_) { /* 忽略降级失败 */ }
    });
  }
  function setHref(link, src) {
    if (!link) return Promise.resolve();
    link.removeAttribute('href');
    link.setAttribute('aria-disabled', 'true');
    return resolve(src).then(function (url) {
      link.href = url;
      link.removeAttribute('aria-disabled');
    }).catch(function () { link.href = '#'; });
  }
  // 受保护 iframe 解密完成后由父页面写入 srcdoc：保留父页面 URL 作为基准，脚本与绝对路径资源可正常解析
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || e.data.type !== 'pl-shield-html') return;
    var html = String(e.data.html || '');
    var frames = document.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) {
      if (frames[i].contentWindow === e.source) {
        try { frames[i].srcdoc = html; } catch (_) { /* 忽略写入失败 */ }
        break;
      }
    }
  });
  window.Shield = {
    contentTicket: contentTicket, sourceTicket: sourceTicket,
    resolve: resolve, setFrame: setFrame, setHref: setHref, needsShield: needsShield
  };
})();
