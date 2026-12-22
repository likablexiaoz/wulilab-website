/*
 * hero-showcase.js — 首页首屏「精选实验」轮播
 * 仅负责首屏主推演示的自动轮播、箭头与圆点切换、悬停/聚焦暂停。
 */
(function () {
  'use strict';
  var root = document.getElementById('heroShowcase');
  if (!root) return;
  var slides = Array.prototype.slice.call(root.querySelectorAll('.showcase-slide'));
  var dots = Array.prototype.slice.call(root.querySelectorAll('.showcase-dots button'));
  if (slides.length < 2) return;
  var index = 0, timer = null;

  function go(n) {
    index = (n + slides.length) % slides.length;
    slides.forEach(function (s, i) { s.classList.toggle('is-active', i === index); });
    dots.forEach(function (d, i) { d.classList.toggle('is-active', i === index); });
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } }
  function start() { stop(); timer = setInterval(function () { go(index + 1); }, 5200); }

  var prev = root.querySelector('.showcase-arrow.prev');
  var next = root.querySelector('.showcase-arrow.next');
  if (prev) prev.addEventListener('click', function () { go(index - 1); start(); });
  if (next) next.addEventListener('click', function () { go(index + 1); start(); });
  dots.forEach(function (d, i) { d.addEventListener('click', function () { go(i); start(); }); });
  root.addEventListener('mouseenter', stop);
  root.addEventListener('mouseleave', start);
  root.addEventListener('focusin', stop);
  root.addEventListener('focusout', start);
  document.addEventListener('visibilitychange', function () { document.hidden ? stop() : start(); });
  start();
})();
