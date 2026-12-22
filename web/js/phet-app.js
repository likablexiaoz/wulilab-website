/*
 * phet-app.js — PhET 仿真库板块
 * 读取 /phet/index.json，渲染学科+细分筛选、搜索、Bento 卡片网格（真实配图），
 * 点击卡片在浮层中打开本地仿真。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var state = { items: [], subject: '', sub: '', keyword: '' };

  function subsOf(subject) {
    var set = {};
    state.items.forEach(function (x) {
      if (!subject || x.subject === subject) set[x.subSubject || '综合'] = 1;
    });
    return Object.keys(set).sort();
  }

  function renderBigChips() {
    var set = {};
    state.items.forEach(function (x) { set[x.subject] = 1; });
    var list = ['全部'].concat(Object.keys(set));
    $('phetChips').innerHTML = list.map(function (s) {
      var val = s === '全部' ? '' : s;
      var active = state.subject === val ? ' is-active' : '';
      return '<button class="phet-chip' + active + '" data-subject="' + esc(val) + '" type="button">' + esc(s) + '</button>';
    }).join('');
  }
  function renderSubChips() {
    var list = subsOf(state.subject);
    $('phetSubChips').innerHTML = list.map(function (s) {
      var active = state.sub === s ? ' is-active' : '';
      return '<button class="phet-chip phet-chip-sub' + active + '" data-sub="' + esc(s) + '" type="button">' + esc(s) + '</button>';
    }).join('');
  }

  function renderStats() {
    $('phetTotal').textContent = state.items.length;
    $('phetZh').textContent = state.items.filter(function (x) { return x.lang === 'zh'; }).length;
    $('phetSubjects').textContent = Object.keys(state.items.reduce(function (a, x) { a[x.subject] = 1; return a; }, {})).length;
  }

  function filtered() {
    var kw = state.keyword.trim().toLowerCase();
    return state.items.filter(function (x) {
      if (state.subject && x.subject !== state.subject) return false;
      if (state.sub && (x.subSubject || '综合') !== state.sub) return false;
      if (kw && (x.title + ' ' + x.titleEn + ' ' + x.id + ' ' + (x.desc || '')).toLowerCase().indexOf(kw) < 0) return false;
      return true;
    });
  }

  function renderGrid() {
    var list = filtered();
    $('phetResultCount').textContent = '共 ' + list.length + ' 个仿真';
    if (!list.length) {
      $('phetGrid').innerHTML = '<div class="phet-empty">没有匹配的仿真，试试其他关键词或分类。</div>';
      return;
    }
    $('phetGrid').innerHTML = list.map(function (x) {
      var thumb = '/phet/' + x.thumb;
      var initial = (x.title || x.titleEn || 'P').slice(0, 1);
      return '<article class="phet-card">' +
        '<div class="phet-card-thumb"><img src="' + esc(thumb) + '" alt="' + esc(x.title) + ' 仿真画面" loading="lazy" onerror="this.style.display=\'none\';this.nextElementSibling.style.display=\'grid\'"><span style="display:none">' + esc(initial) + '</span></div>' +
        '<div class="phet-card-body">' +
        '<h3 class="phet-card-title">' + esc(x.title) + '</h3>' +
        '<span class="phet-card-sub">' + esc(x.titleEn) + (x.lang === 'zh' ? ' · 中文' : '') + '</span>' +
        '<p class="phet-card-desc">' + esc(x.desc) + '</p>' +
        '<div class="phet-card-foot">' +
        '<span class="phet-subject">' + esc(x.subSubject || x.subject) + '</span>' +
        '<a class="phet-open" href="/phet/' + esc(x.file) + '" data-open="' + esc(x.title) + '" data-file="' + esc(x.file) + '">打开仿真 ↗</a>' +
        '</div></div></article>';
    }).join('');
  }

  function openViewer(title, file) {
    $('phetViewerTitle').textContent = title;
    $('phetFrame').src = '/phet/' + file;
    $('phetViewer').hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeViewer() {
    $('phetViewer').hidden = true;
    $('phetFrame').src = '';
    document.body.style.overflow = '';
  }

  function bind() {
    $('phetSearch').addEventListener('input', function (e) { state.keyword = e.target.value; renderGrid(); });
    $('phetChips').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-subject]');
      if (!btn) return;
      state.subject = btn.getAttribute('data-subject');
      state.sub = '';
      renderBigChips(); renderSubChips(); renderGrid();
    });
    $('phetSubChips').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-sub]');
      if (!btn) return;
      state.sub = btn.getAttribute('data-sub');
      renderSubChips(); renderGrid();
    });
    $('phetGrid').addEventListener('click', function (e) {
      var a = e.target.closest('[data-open]');
      if (!a) return;
      e.preventDefault();
      openViewer(a.getAttribute('data-open'), a.getAttribute('data-file'));
    });
    $('phetViewerClose').addEventListener('click', closeViewer);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('phetViewer').hidden) closeViewer(); });
  }

  async function init() {
    bind();
    try {
      var r = await fetch('/phet/index.json');
      var data = await r.json();
      state.items = Array.isArray(data) ? data : [];
      renderStats(); renderBigChips(); renderSubChips(); renderGrid();
    } catch (e) {
      $('phetGrid').innerHTML = '<div class="phet-empty">仿真索引加载失败，请稍后重试。</div>';
    }
  }
  init();
})();
