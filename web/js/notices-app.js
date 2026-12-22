/*
 * notices-app.js — 前台教学公告列表与详情
 * 数据来自 GET /api/announcements（公开只读，默认仅已发布）
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return window.Utils.escapeHtml(s); };
  var state = { keyword: '', category: '', page: 1, pageSize: 8, total: 0 };
  var requestSeq = 0;
  var lastFocus = null;

  function fmtDate(v) {
    if (!v) return '—';
    var d = new Date(v);
    return String(d.getFullYear()) + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function fmtTime(v) {
    if (!v) return '';
    return new Date(v).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-');
  }
  function emptyState(text, retry) {
    return '<div class="notice-state">' + esc(text) +
      (retry ? '<button class="btn sm" type="button" data-retry>重试</button>' : '') + '</div>';
  }

  async function load() {
    var box = $('noticeList'); if (!box) return;
    var seq = ++requestSeq;
    box.innerHTML = '<div class="notice-state">公告加载中…</div>';
    $('noticePager').hidden = true;
    var params = new URLSearchParams({
      status: 'published', page: state.page, pageSize: state.pageSize
    });
    if (state.keyword) params.set('keyword', state.keyword);
    if (state.category) params.set('category', state.category);
    try {
      var r = await api('/api/announcements?' + params.toString());
      if (seq !== requestSeq) return; // 快速切换时丢弃旧请求结果
      if (r.code !== 0) {
        box.innerHTML = emptyState('公告加载失败：' + r.message, true);
        bindRetry(); return;
      }
      var list = r.data.list || [];
      state.total = (r.data.pagination && r.data.pagination.total) || 0;
      if (!list.length) {
        box.innerHTML = emptyState(state.keyword || state.category
          ? '没有符合条件的公告，试试更换关键词或分类。'
          : '暂无公告，敬请关注后续课程安排。');
        return;
      }
      box.innerHTML = list.map(function (a) {
        var summary = a.summary || (a.body || '').slice(0, 100) || '查看详情';
        return '<article class="notice-item' + (a.pinned ? ' is-pinned' : '') + '">' +
          '<div class="notice-item-head"><div>' +
            '<h3>' + (a.pinned ? '<span class="notice-tag notice-pin-tag">置顶</span>' : '') +
              '<span class="notice-tag">' + esc(a.category) + '</span>' +
              '<a href="' + esc(a.url || ('/notice/' + a.id)) + '">' + esc(a.title) + '</a></h3>' +
            '<div class="notice-item-meta"><time datetime="' + esc(a.published_at || a.created_at || '') + '">' +
              esc(fmtDate(a.published_at || a.created_at)) + '</time>' +
              (a.author ? ' · ' + esc(a.author) : '') + '</div>' +
          '</div><div class="notice-item-actions"><button class="btn sm" data-detail="' + a.id + '">查看详情</button></div></div>' +
          '<p class="notice-item-body">' + esc(summary) + '</p></article>';
      }).join('');
      Array.prototype.forEach.call(box.querySelectorAll('[data-detail]'), function (b) {
        b.addEventListener('click', function () { openDetail(b.getAttribute('data-detail'), b); });
      });
      renderPager();
    } catch (e) {
      if (seq !== requestSeq) return;
      box.innerHTML = emptyState('公告加载失败：' + e.message, true);
      bindRetry();
    }
  }

  function bindRetry() {
    var btn = document.querySelector('#noticeList [data-retry]');
    if (btn) btn.addEventListener('click', load);
  }

  function renderPager() {
    var pages = Math.ceil(state.total / state.pageSize);
    var pager = $('noticePager');
    if (pages <= 1) { pager.hidden = true; return; }
    pager.hidden = false;
    $('noticePageInfo').textContent = '共 ' + state.total + ' 条，第 ' + state.page + ' / ' + pages + ' 页';
    $('noticePageNum').textContent = state.page;
    $('noticePrev').disabled = state.page <= 1;
    $('noticeNext').disabled = state.page >= pages;
  }

  async function openDetail(id, trigger) {
    var modal = $('noticeModal');
    lastFocus = trigger || document.activeElement;
    $('noticeModalTitle').textContent = '公告加载中…';
    $('noticeModalMeta').textContent = '';
    $('noticeModalBody').textContent = '正在读取公告内容…';
    modal.hidden = false;
    var r = await api('/api/announcements/' + encodeURIComponent(id));
    if (r.code !== 0) {
      $('noticeModalTitle').textContent = '加载失败';
      $('noticeModalBody').textContent = r.message || '公告不存在或已下线。';
      return;
    }
    var a = r.data;
    $('noticeModalTitle').textContent = (a.pinned ? '［置顶］' : '') + a.title;
    $('noticeModalMeta').textContent = a.category + ' · ' +
      fmtTime(a.published_at || a.created_at) + (a.author ? ' · ' + a.author : '');
    $('noticeModalBody').textContent = a.body || '（无正文）';
    $('noticeModalClose').focus();
  }

  function closeDetail() {
    $('noticeModal').hidden = true;
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
  }

  function bind() {
    $('noticeSearch').addEventListener('click', function () {
      state.keyword = $('noticeKeyword').value.trim();
      state.page = 1; load();
    });
    $('noticeKeyword').addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { state.keyword = this.value.trim(); state.page = 1; load(); }
    });
    $('noticeCategory').addEventListener('change', function () {
      state.category = this.value; state.page = 1; load();
    });
    $('noticeReset').addEventListener('click', function () {
      $('noticeKeyword').value = ''; $('noticeCategory').value = '';
      state.keyword = ''; state.category = ''; state.page = 1; load();
    });
    $('noticePrev').addEventListener('click', function () { if (state.page > 1) { state.page--; load(); } });
    $('noticeNext').addEventListener('click', function () { state.page++; load(); });
    $('noticeModalClose').addEventListener('click', closeDetail);
    $('noticeModal').addEventListener('click', function (e) { if (e.target === this) closeDetail(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('noticeModal').hidden) closeDetail();
    });
  }

  function init() {
    bind();
    var nm = location.pathname.match(/\/notice\/(\d+)(?:-[^/]*)?\/?$/);
    var pubNo = nm ? Number(nm[1]) : 0;
    var legacyId = new URLSearchParams(location.search).get('id');
    load();
    if (pubNo) {
      api('/api/announcements/by-seo/' + pubNo).then(function (r) {
        if (r.code === 0 && r.data) openDetail(r.data.id);
      }).catch(function () { /* 静默：列表仍可浏览 */ });
    } else if (legacyId && /^\d+$/.test(legacyId)) {
      openDetail(legacyId);
    }
  }
  init();
})();
