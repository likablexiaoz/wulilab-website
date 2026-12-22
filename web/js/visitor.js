/*
 * visitor.js — 匿名访客标识
 * 阶段 2 用本地生成的 visitor_id 标识用户，无需登录。
 * 后续接入登录体系时，只需把 getVisitorId 改为返回服务端用户 ID。
 */
(function () {
  'use strict';
  var KEY = 'phy_lab_visitor_id';

  function getVisitorId() {
    // 允许用 ?vid= 指定访客（便于测试与调试）
    var override = null;
    try { override = new URLSearchParams(window.location.search).get('vid'); } catch (_) { /* 忽略 */ }
    if (override && override.trim()) return override.trim();

    var id = null;
    try { id = localStorage.getItem(KEY); } catch (_) { /* 隐私模式下降级 */ }
    if (!id) {
      id = 'v-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(KEY, id); } catch (_) { /* 忽略写入失败 */ }
    }
    return id;
  }

  // 统一 API 调用：带超时与错误归一化，始终返回 {code,message,data} 信封
  function api(path, options) {
    if (window.Utils && window.Utils.apiFetch) {
      return window.Utils.apiFetch(path, options).catch(function (e) {
        return { code: -1, message: e.message, data: null };
      });
    }
    // 兼容降级：Utils 未加载时保持原行为
    options = options || {};
    options.headers = Object.assign({}, options.headers, { 'Accept': 'application/json' });
    return fetch(path, options).then(function (r) { return r.json(); })
      .catch(function (e) { return { code: -1, message: e.message, data: null }; });
  }

  // 统一为 GET 接口附加匿名访客标识；避免各模块重复拼接 visitor_id
  function withVisitor(path) {
    return path + (path.indexOf('?') >= 0 ? '&' : '?') + 'visitor_id=' + encodeURIComponent(getVisitorId());
  }

  window.Visitor = {
    getVisitorId: getVisitorId,
    api: api,
    withVisitor: withVisitor,
    API_LIST_PAGE_SIZE: 100
  };
})();
