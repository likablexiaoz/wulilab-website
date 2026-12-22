/*
 * map-app.js — 章节地图
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return window.Utils.escapeHtml(s == null ? '' : String(s)); };
  var sel = $('mapBook');
  var box = $('mapChapters');
  if (!sel || !box) return;

  async function loadBooks() {
    var r = await api('/api/categories');
    if (r.code !== 0) return;
    (r.data || []).filter(function (c) { return !c.parent_id; }).forEach(function (c) {
      var o = document.createElement('option'); o.value = c.name; o.textContent = c.name; sel.appendChild(o);
    });
  }
  async function loadMap() {
    box.innerHTML = '<div class="teach-empty">地图加载中…</div>';
    var r = await api('/api/chapter-map?book=' + encodeURIComponent(sel.value));
    if (r.code !== 0) { box.innerHTML = '<div class="teach-empty">加载失败</div>'; return; }
    var chapters = r.data.chapters || [];
    box.innerHTML = chapters.map(function (c) {
      var items = (c.demos || []).slice(0, 8).map(function (d) {
        return '<a class="map-demo" href="' + esc(d.url || ('/demo/' + d.id)) + '"><b>' + esc(d.title) + '</b>' +
          (d.difficulty ? '<span>' + esc(d.difficulty) + '</span>' : '') + '</a>';
      }).join('') || '<span class="map-empty">本章暂无演示</span>';
      return '<article class="map-card"><div class="map-head"><span>' + esc(c.book_name) + '</span><h2>' +
        esc(c.name) + '</h2><small>' + (c.demos || []).length + ' 个演示</small></div>' +
        '<div class="map-items">' + items + '</div><a class="map-more" href="' + esc(c.url || ('/category/' + c.id)) + '">查看本章全部 →</a></article>';
    }).join('') || '<div class="teach-empty">暂无章节数据</div>';
  }
  sel.addEventListener('change', loadMap);
  loadBooks().then(loadMap);
})();
