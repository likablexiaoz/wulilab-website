/*
 * feature-hub.js — 主页「功能总览」分类筛选
 * 仅负责按类别显示/隐藏卡片与更新计数，卡片内容全部为静态 HTML，未启用脚本也可浏览。
 */
(function () {
  'use strict';

  // PhET 点阵分布图：按学科生成 148 个点（物理 90 / 数学与统计 40 / 化学 11 / 生物 6 / 地球与空间 1）
  var matrix = document.getElementById('fhMatrix');
  if (matrix && !matrix.children.length) {
    var DIST = [
      ['m-phys', 90],
      ['m-math', 40],
      ['m-chem', 11],
      ['m-bio', 6],
      ['m-earth', 1]
    ];
    var frag = document.createDocumentFragment();
    DIST.forEach(function (item) {
      for (var i = 0; i < item[1]; i++) {
        var dot = document.createElement('i');
        dot.className = item[0];
        dot.setAttribute('aria-hidden', 'true');
        frag.appendChild(dot);
      }
    });
    matrix.appendChild(frag);
  }

  var tabs = Array.prototype.slice.call(document.querySelectorAll('.fh-tab'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('.fh-card'));
  var count = document.getElementById('fhCount');
  var empty = document.getElementById('fhEmpty');
  if (!tabs.length || !cards.length) return;

  var total = cards.length;

  function apply(filter) {
    var shown = 0;
    tabs.forEach(function (tab) {
      var active = tab.getAttribute('data-filter') === filter;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    cards.forEach(function (card) {
      var match = filter === 'all' || card.getAttribute('data-group') === filter;
      card.hidden = !match;
      if (match) shown++;
    });
    if (empty) empty.hidden = shown !== 0;
    if (count) {
      count.textContent = filter === 'all'
        ? '共 ' + total + ' 个功能入口'
        : '当前显示 ' + shown + ' / ' + total + ' 个功能';
    }
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      apply(tab.getAttribute('data-filter') || 'all');
    });
  });

  // 地址栏带 #featureHub 或 ?group=lab 时直接定位到对应分类
  try {
    var qs = new URLSearchParams(location.search);
    var g = qs.get('group');
    if (g && tabs.some(function (t) { return t.getAttribute('data-filter') === g; })) apply(g);
  } catch (_) { /* 忽略 */ }
})();
