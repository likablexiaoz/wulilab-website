/*
 * motion.js — 交互动效（克制、只做一次）
 * 1) 导航滚动：超过 8px 给页头加 .is-scrolled（模糊 + 细边框）
 * 2) 滚动入场：IntersectionObserver 给元素加 .is-visible（12px 上移 + 淡入，500ms，只播一次）
 * 3) 尊重 prefers-reduced-motion：直接显示，不做位移动画
 */
(function () {
  'use strict';

  /* ---------- 导航滚动状态 ---------- */
  function initHeaderScroll() {
    var header = document.querySelector('.site-header');
    if (!header) return;
    var update = function () {
      if (window.scrollY > 8) header.classList.add('is-scrolled');
      else header.classList.remove('is-scrolled');
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  /* ---------- 滚动入场 ---------- */
  function initReveal() {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // 首屏 Hero 不参与入场，避免脚本异常时首屏空白
    // 只给区块标题做入场，卡片保持原生显示，避免工具/视口差异导致内容不可见
    var selectors = ['.block-head', '.section-title'];
    var nodes = [];
    selectors.forEach(function (sel) {
      Array.prototype.forEach.call(document.querySelectorAll(sel), function (el) {
        // 浮层内部、隐藏元素与嵌套卡片不参与入场，避免动画叠加
        if (el.closest('.picker-panel') || el.closest('.drawer') || el.hidden) return;
        if (nodes.some(function (n) { return n.contains(el); })) return;   // 只取最外层
        nodes.push(el);
      });
    });

    if (reduce || !('IntersectionObserver' in window)) {
      nodes.forEach(function (el) { el.classList.add('is-visible'); });
      return;
    }

    nodes.forEach(function (el) { el.classList.add('reveal'); });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        io.unobserve(entry.target);      // 每个元素只播一次
      });
    }, { rootMargin: '0px 0px 40px 0px', threshold: 0.01 });
    nodes.forEach(function (el) { io.observe(el); });
  }

  function init() {
    initHeaderScroll();
    // 等 DOM 与图片布局稳定后再标记入场元素
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { requestAnimationFrame(initReveal); });
    } else {
      requestAnimationFrame(initReveal);
    }
  }
  init();
})();
