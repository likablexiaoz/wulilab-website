/*
 * ambient.js — 两侧留白区的仪器读数
 * 只在滚动到不同区块时离散更新文本，不做逐帧动画，不使用随机数。
 * 装饰不承载信息，DOM 缺失或无 IntersectionObserver 时静默退出。
 */
(function () {
  'use strict';

  var left = document.querySelector('.ambient.left');
  var right = document.querySelector('.ambient.right');
  if (!left && !right) return;                       // 页面未放置装饰容器
  if (!('IntersectionObserver' in window)) return;   // 低版本浏览器保持静态

  // 读数格式固定，数值由区块索引推导，保证确定性
  function readings(i) {
    return [
      't +' + (0.12 + i * 0.07).toFixed(2) + ' s',
      'v ' + (7.8 + i * 0.6).toFixed(2) + ' m/s',
      'θ ' + String(24 + i * 7).padStart(3, '0') + '°'
    ];
  }

  var containers = [left, right].filter(Boolean);
  function apply(i) {
    var vals = readings(i);
    containers.forEach(function (box) {
      var nodes = box.querySelectorAll('.readout');
      Array.prototype.forEach.call(nodes, function (el, k) {
        var v = vals[k];
        if (v !== undefined && el.textContent !== v) el.textContent = v;
      });
    });
  }

  // 首页用 .block，其它页面用 .card / .chapter 作为区块锚点
  var sections = document.querySelectorAll('.block, .catalog-toolbar, .page-head');
  if (!sections.length) return;

  // 首屏立即写入一组读数，避免初始为空
  apply(0);

  var io = new IntersectionObserver(function (entries) {
    // 取本批中进入视口且位置最靠上的区块，避免多个区块同时触发时读数跳动
    var best = null;
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      if (!best || e.boundingClientRect.top < best.boundingClientRect.top) best = e;
    });
    if (!best) return;
    apply(Array.prototype.indexOf.call(sections, best.target));
  }, { rootMargin: '-20% 0px -20% 0px', threshold: 0 });

  Array.prototype.forEach.call(sections, function (s) { io.observe(s); });
})();
