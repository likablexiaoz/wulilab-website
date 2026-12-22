/*
 * quick-search.js — 全局快速搜索
 * Ctrl+K / Cmd+K 打开；跨已发布演示、课程与题目演示检索；支持键盘选择与无结果反馈。
 */
(function () {
  'use strict';
  if (window.__quickSearchReady) return;
  window.__quickSearchReady = true;

  var overlay = document.querySelector('.qs-overlay');
  var input = document.getElementById('qsInput');
  var results = document.getElementById('qsResults');
  var trigger = document.querySelector('.search-trigger');
  if (!overlay || !input || !results || !trigger) return;

  var api = window.Visitor && window.Visitor.api;
  var esc = function (s) {
    return window.Utils ? window.Utils.escapeHtml(String(s == null ? '' : s)) : String(s == null ? '' : s);
  };
  var toast = function (msg, type) {
    if (window.Toast && window.Toast.show) window.Toast.show(msg, type || 'info');
  };
  var timer = null;
  var entries = [];
  var activeIndex = -1;

  var QUICK = [
    { type: '工具', title: '演示编排器', meta: '把物理题生成演示方案', href: '/curate' },
    { type: '学习', title: '学习路径', meta: '查看六门课程进度与下一章', href: '/roadmap' },
    { type: '演示', title: '题目演示', meta: '按学科检索题目动画', href: '/learn' },
    { type: '账户', title: '学习中心', meta: '进度、收藏与笔记', href: '/profile' }
  ];

  function open() {
    overlay.hidden = false;
    input.value = '';
    activeIndex = -1;
    render(QUICK, '常用入口');
    setTimeout(function () { input.focus(); }, 0);
  }

  function close() {
    overlay.hidden = true;
    trigger.focus();
  }

  function setState(html) { results.innerHTML = html; }

  function render(list, label) {
    entries = list || [];
    activeIndex = -1;
    if (!entries.length) {
      setState('<div class="qs-empty"><b>没有找到相关内容</b><span>换个关键词试试，例如“电磁”“质心”或“课程”。</span></div>');
      return;
    }
    setState('<div class="qs-label">' + esc(label || '搜索结果') + ' · ' + entries.length + ' 项</div>' +
      entries.map(function (e, i) {
        return '<a class="qs-item" data-index="' + i + '" href="' + esc(e.href) + '">' +
          '<span class="qs-type">' + esc(e.type) + '</span>' +
          '<span class="qs-item-main"><b>' + esc(e.title) + '</b><small>' + esc(e.meta || '') + '</small></span>' +
          '<span class="qs-arrow">→</span></a>';
      }).join(''));
  }

  function setActive(index) {
    var items = results.querySelectorAll('.qs-item');
    if (!items.length) return;
    activeIndex = (index + items.length) % items.length;
    Array.prototype.forEach.call(items, function (a, i) { a.classList.toggle('is-active', i === activeIndex); });
    items[activeIndex].scrollIntoView({ block: 'nearest' });
  }

  function buildContents(list) {
    return (list || []).map(function (x) {
      return { type: '演示', title: x.title, meta: (x.subject || '教材演示') + ' · ' + (x.summary || ''), href: x.url || ('/demo/' + x.id) };
    });
  }

  function buildCourses(list) {
    return (list || []).map(function (x) {
      return { type: '课程', title: x.title, meta: (x.grade || '高中') + ' · ' + (x.item_count || 0) + ' 章节', href: x.url || ('/course/' + x.id) };
    });
  }

  function buildQuestions(list) {
    return (list || []).map(function (x) {
      return { type: '题目演示', title: x.title, meta: (x.subject || '综合') + ' · ' + (x.exam_source || ''), href: x.url || ('/question/' + x.id) };
    });
  }

  async function search(keyword) {
    setState('<div class="qs-loading">正在检索…</div>');
    try {
      var r = await api('/api/search?q=' + encodeURIComponent(keyword) + '&limit=12');
      if (r.code !== 0) throw new Error(r.message || 'search failed');
      var d = r.data || {};
      var items = [];
      (d.contents || []).forEach(function (x) {
        items.push({ type: '演示', title: x.title,
          meta: (x.category_name || x.book || '教材演示') + ' · ' + (x.difficulty || '') + ' · ' + (x.summary || ''), href: x.href });
      });
      (d.questions || []).forEach(function (x) {
        items.push({ type: '题目', title: x.stem,
          meta: (x.content_title || '关联演示') + ' · ' + ((x.knowledge_points || []).join('、') || ''), href: x.href });
      });
      (d.courses || []).forEach(function (x) {
        items.push({ type: '课程', title: x.title, meta: (x.grade || '高中') + ' · ' + (x.goal || ''), href: x.href });
      });
      (d.categories || []).forEach(function (x) {
        items.push({ type: '分类', title: x.name, meta: x.slug || '', href: x.href });
      });
      render(items, '“' + keyword + '” · 共 ' + (d.total || items.length) + ' 项');
    } catch (e) {
      setState('<div class="qs-empty"><b>检索失败</b><span>请稍后重试，或直接使用顶部导航。</span></div>');
      toast('快速搜索暂不可用', 'error');
    }
  }

  trigger.addEventListener('click', open);
  overlay.addEventListener('click', function (e) { if (e.target === overlay) close(); });

  input.addEventListener('input', function () {
    clearTimeout(timer);
    var kw = this.value.trim();
    if (!kw) { render(QUICK, '常用入口'); return; }
    timer = setTimeout(function () { search(kw); }, 220);
  });

  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(activeIndex + 1); }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive(activeIndex - 1); }
    if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      window.location.href = entries[activeIndex].href;
    }
    if (e.key === 'Escape') { e.preventDefault(); close(); }
  });

  results.addEventListener('click', function (e) {
    var a = e.target.closest('.qs-item');
    if (a) window.location.href = a.href;
  });

  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      overlay.hidden ? open() : close();
    }
    if (e.key === 'Escape' && !overlay.hidden) close();
  });
})();
