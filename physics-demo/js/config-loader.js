/*
 * config-loader.js — 演示配置数据驱动加载器
 * 优先从 CMS API 拉取演示配置（后台管理端可修改，前台实时生效）；
 * 接口不可用时自动回退到本地 demos.js，保证离线打开也能运行。
 *
 * 用法：
 *   index.html?id=<contentId>   指定某条内容
 *   不带参数                     自动取最新一条带演示配置的已发布内容
 */
(function () {
  'use strict';

  // 默认同源：后台与引擎演示由同一个 Node 服务提供，反代到域名后也能正常工作。
  // 仅在需要跨域独立部署接口时，才通过 window.CMS_API_BASE 显式指定（如 'http://127.0.0.1:8787'）。
  var API_BASE = typeof window.CMS_API_BASE === 'string' ? window.CMS_API_BASE.replace(/\/$/, '') : '';

  async function fetchJson(path) {
    var json;
    if (window.Utils && window.Utils.apiFetch) {
      json = await window.Utils.apiFetch(API_BASE + path);
    } else {
      const res = await fetch(API_BASE + path, { headers: { 'Accept': 'application/json' } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      json = await res.json();
    }
    if (json.code !== 0) throw new Error(json.message || '接口返回错误');
    return json.data;
  }

  // 从 CMS 配置 + 本地物理模型，组装 app.js 需要的 demo 对象
  function buildDemo(content, cfg) {
    var key = cfg.demo_key;
    var local = window.DEMOS[key] || window.DEMOS[window.DEMO_ORDER[0]];
    if (!local || !local.physics) throw new Error('本地缺少演示物理模型：' + key);
    return {
      meta: {
        id: key,
        content_id: content.id || null,
        subject: content.category_name ? '物理 · ' + content.category_name : (local.meta.subject || '物理'),
        title: content.title || local.meta.title,
        brief: content.summary || local.meta.brief,
        duration: cfg.duration || local.meta.duration
      },
      physics: local.physics,          // 物理模型保留本地实现（函数无法经 JSON 传输）
      render: cfg.render || local.render || 'ball',
      metrics: (cfg.metrics && cfg.metrics.length) ? cfg.metrics : (local.metrics || []),
      exercise: (cfg.exercise && Object.keys(cfg.exercise).length) ? cfg.exercise : (local.exercise || {}),
      params: cfg.params || [],
      presets: cfg.presets || [],
      steps: cfg.steps || [],
      compare: cfg.compare || {},
      formulas: cfg.formulas || []
    };
  }

  function setSource(text, remote) {
    var el = document.getElementById('configSource');
    if (!el) return;
    el.textContent = text;
    el.className = 'config-source ' + (remote ? 'remote' : 'local');
  }

  async function loadRemote() {
    var url = new URL(window.location.href);
    var id = url.searchParams.get('id');
    var content, cfg;

    if (id) {
      content = await fetchJson('/api/contents/' + encodeURIComponent(id));
      cfg = await fetchJson('/api/contents/' + encodeURIComponent(id) + '/demo-config');
    } else {
      // 取最新已发布内容，逐条找带演示配置的
      var list = await fetchJson('/api/contents?status=published&pageSize=50');
      var found = null;
      for (var i = 0; i < list.list.length; i++) {
        try {
          var c = await fetchJson('/api/contents/' + list.list[i].id + '/demo-config');
          if (c) { found = { content: list.list[i], cfg: c }; break; }
        } catch (_) { /* 该内容无演示配置，继续找 */ }
      }
      if (!found) throw new Error('没有找到带演示配置的已发布内容');
      content = found.content; cfg = found.cfg;
    }
    return buildDemo(content, cfg);
  }

  function fallback(reason) {
    var local = window.DEMOS[window.DEMO_ORDER[0]];
    setSource('本地配置（' + (reason || '离线') + '）', false);
    window.startDemo(local);
  }

  async function start() {
    try {
      var demo = await loadRemote();
      setSource('CMS 驱动 · ' + demo.meta.title, true);
      window.startDemo(demo);
      if (window.LearningClient) window.LearningClient.init(demo.meta.content_id);
    } catch (e) {
      console.warn('[config-loader] 回退本地配置：', e.message);
      fallback(e.message);
      if (window.LearningClient) window.LearningClient.init(null);
    }
  }

  if (typeof window.startDemo !== 'function') {
    console.error('config-loader 依赖 startDemo，请检查 script 顺序');
    return;
  }
  start();
})();
