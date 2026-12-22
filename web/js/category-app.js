/*
 * category-app.js — 内容目录：分类筛选 + 搜索 + 分页 + 点击进入演示/练习
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return window.Utils.escapeHtml(s); };

  var state = { category: '', keyword: '', difficulty: '', book: '', page: 1, pageSize: 9, total: 0 };
  var categories = [];
  var allContents = null; // 已发布内容缓存：按服务端分页上限循环拉取，避免 100 条截断

  async function loadCategories() {
    var r = await api('/api/categories');
    if (r.code !== 0 || !r.data) return;
    categories = r.data;
    var box = $('categoryFilters');
    box.innerHTML = '';
    var all = document.createElement('button');
    all.className = 'chip is-active'; all.setAttribute('data-cat', ''); all.textContent = '全部';
    box.appendChild(all);

    // 两级目录：一级册次作为分组标题，二级章作为可筛选按钮
    var books = categories.filter(function (c) { return !c.parent_id; });
    books.forEach(function (book) {
      var group = document.createElement('div');
      group.className = 'cat-group';
      var title = document.createElement('button');
      title.className = 'cat-group-title';
      title.setAttribute('data-cat', String(book.id));
      title.textContent = book.name;
      group.appendChild(title);
      var chapters = categories.filter(function (c) { return c.parent_id === book.id; });
      chapters.forEach(function (ch) {
        var b = document.createElement('button');
        b.className = 'chip chip-chapter';
        b.setAttribute('data-cat', String(ch.id));
        b.textContent = ch.name;
        group.appendChild(b);
      });
      box.appendChild(group);
    });

    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-cat]'); if (!b) return;
      state.category = b.getAttribute('data-cat'); state.page = 1;
      syncChips(); loadContents();
    });
  }

  function syncChips() {
    Array.prototype.forEach.call($('categoryFilters').querySelectorAll('[data-cat]'), function (b) {
      var v = b.getAttribute('data-cat') || '';
      b.classList.toggle('is-active', String(v) === String(state.category));
    });
  }

  // 循环读取所有已发布内容，保持本地教材排序与分类筛选逻辑不变
  async function loadAllContents() {
    if (allContents) return allContents;
    var list = [];
    var page = 1;
    while (true) {
      var r = await api('/api/contents?page=' + page + '&pageSize=' +
        window.Visitor.API_LIST_PAGE_SIZE + '&status=published');
      if (r.code !== 0 || !r.data) break;
      list = list.concat(r.data.list || []);
      if (page >= (r.data.pagination.totalPages || 1)) break;
      page++;
    }
    allContents = list;
    return list;
  }

  async function loadContents() {
    // 分类与关键词仍在本地完成，保证层级筛选后翻页一致
    var list = await loadAllContents();
    // 按教材册次 → 章先后排序
    list = window.Utils.sortByTextbook(list, categories);
    // 关键词匹配标题、摘要、正文
    if (state.keyword) {
      var kw = state.keyword.toLowerCase();
      list = list.filter(function (c) {
        return [c.title, c.summary, c.body].join(' ').toLowerCase().indexOf(kw) >= 0;
      });
    }
    if (state.difficulty) {
      list = list.filter(function (c) { return String(c.difficulty || 'medium') === state.difficulty; });
    }
    if (state.book) {
      var bookCat = categories.find(function (c) { return c.slug === state.book; });
      if (bookCat) {
        var ids = [bookCat.id].concat(categories.filter(function (c) { return c.parent_id === bookCat.id; })
          .map(function (c) { return c.id; }));
        list = list.filter(function (c) { return ids.indexOf(c.category_id) >= 0; });
      }
    }
    // 分类前端过滤：章级直接匹配；册次级展开为其所有子章
    if (state.category) {
      var book = categories.find(function (c) { return String(c.id) === String(state.category) && !c.parent_id; });
      if (book) {
        var childIds = categories.filter(function (c) { return c.parent_id === book.id; }).map(function (c) { return c.id; });
        list = list.filter(function (c) { return childIds.indexOf(c.category_id) >= 0; });
      } else {
        list = list.filter(function (c) { return String(c.category_id) === String(state.category); });
      }
    }
    state.total = list.length;
    // 加载中先显示骨架卡片，避免空白闪烁
    $('contentList').innerHTML = new Array(state.pageSize + 1).join('<div class="tile skeleton-card"></div>');
    $('emptyState').hidden = true;
    var start = (state.page - 1) * state.pageSize;
    list = list.slice(start, start + state.pageSize);

    $('resultCount').textContent = state.keyword
      ? ('搜索「' + state.keyword + '」的结果')
      : (state.category ? (catName(state.category) + ' 下的演示') : '全部演示');
    $('totalCount').textContent = state.total;

    var box = $('contentList');
    box.innerHTML = '';
    if (!list.length) {
      $('emptyState').hidden = false;
    } else {
      $('emptyState').hidden = true;
      list.forEach(function (c) {
        var mode = c.render_mode || 'config';
        var modeLabel = { config: '交互演示', html: 'HTML 动画', package: '文件包动画' }[mode] || '演示';
        var bookTag = (c.tags || []).find(function (t) {
          return /^(必修第[123]册|选择性必修[123]|必修[一二三]|选择性必修[一二三])$/.test(t);
        });
        var card = document.createElement('div');
        card.className = 'tile catalog-card';
        var detailUrl = c.url || ('/demo/' + c.id);
        card.addEventListener('click', function () { location.href = detailUrl; });
        var summary = c.summary || (c.body || '').slice(0, 80) || '暂无简介';
        var thumb = window.Utils.demoThumb(c);
        card.innerHTML =
          '<div class="catalog-thumb">' +
            (thumb
              ? '<img src="' + esc(thumb) + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">'
              : '<i style="width:' + (30 + (c.id % 5) * 14) + '%"></i>') +
          '</div>' +
          '<h3><a href="' + esc(detailUrl) + '">' + esc(c.title) + '</a></h3>' +
          '<p>' + esc(summary) + '</p>' +
          '<div class="catalog-actions">' +
            '<a href="' + esc(detailUrl) + '">观看演示</a>' +
            '<a href="/learn">题目演示</a>' +
          '</div>' +
          '<span class="tag">' + (bookTag ? '<span class="book-tag">' + esc(bookTag) + '</span> ' : '') +
            esc(modeLabel) + ' · #' + (c.seo_no || c.id) + '</span>';
        // 内层链接阻止冒泡，避免被外层卡片跳转覆盖
        Array.prototype.forEach.call(card.querySelectorAll('.catalog-actions a'), function (a) {
          a.addEventListener('click', function (e) { e.stopPropagation(); });
        });
        box.appendChild(card);
      });
    }
    renderPager();
  }

  function catName(id) {
    var c = categories.find(function (x) { return String(x.id) === String(id); });
    return c ? c.name : '该分类';
  }

  function renderPager() {
    var pages = Math.ceil(state.total / state.pageSize);
    var pager = $('pager');
    if (pages <= 1) { pager.hidden = true; return; }
    pager.hidden = false;
    $('pageInfo').textContent = '第 ' + state.page + ' / ' + pages + ' 页';
    $('prevPage').disabled = state.page <= 1;
    $('nextPage').disabled = state.page >= pages;
  }

  function init() {
    // 支持从首页分类入口带 ?cat= 进入并直接筛选
    var params = new URLSearchParams(location.search);
    var cm = location.pathname.match(/\/category\/([^/]+)\/?$/);
    var slug = cm ? decodeURIComponent(cm[1]) : '';
    var cat = params.get('cat');
    if (cat) state.category = cat;
    // 支持从首页搜索框带关键词直达
    var kw = params.get('keyword');
    if (kw) { state.keyword = kw; $('searchInput').value = kw; }
    state.difficulty = params.get('difficulty') || '';
    state.book = params.get('book') || '';
    $('searchForm').addEventListener('submit', function (e) {
      e.preventDefault();
      state.keyword = $('searchInput').value.trim();
      state.page = 1; loadContents();
    });
    $('prevPage').addEventListener('click', function () { if (state.page > 1) { state.page--; loadContents(); } });
    $('nextPage').addEventListener('click', function () { state.page++; loadContents(); });
    loadCategories().then(function () {
      if (!state.category && slug) {
        var hit = categories.find(function (c) { return String(c.slug) === slug; });
        if (hit) state.category = String(hit.id);
      }
      syncChips();
      loadContents();
    });
  }
  init();
})();
