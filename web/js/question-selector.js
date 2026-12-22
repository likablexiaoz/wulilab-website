/*
 * question-selector.js — 习题选择浮层
 * 从当前内容的题目列表中选择一道或多道，确认后写入主模块的选中集合并回写界面。
 * 覆盖：未选择 / 重复选择 / 取消选择 / 无可用习题 / 加载与错误状态。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('qselPanel')) return;   // 页面未放置浮层时静默退出

  var api = window.Visitor.api;
  var vid = window.Visitor.getVisitorId();
  var all = [];            // 当前内容全部题目
  var selected = [];       // 已选题目 ID（保持点击顺序，天然去重）
  var keyword = '';

  function contentId() {
    return (window.LearnContext && window.LearnContext.contentId) ||
      Number(new URLSearchParams(location.search).get('id'));
  }
  function esc(s) { return window.Utils ? window.Utils.escapeHtml(s) : String(s == null ? '' : s); }
  function typeLabel(t) {
    return { single: '单选题', multiple: '多选题', judge: '判断题', blank: '填空题' }[t] || '题目';
  }

  /* ---------- 浮层开关 ---------- */
  function open() {
    $('qselPanel').hidden = false;
    $('qselMask').hidden = false;
    document.body.style.overflow = 'hidden';
    $('qselSearch').value = ''; keyword = '';
    load();
    setTimeout(function () { $('qselSearch').focus(); }, 0);
  }
  function close() {
    $('qselPanel').hidden = true;
    $('qselMask').hidden = true;
    document.body.style.overflow = '';
    if ($('pickQuestionsBtn')) $('pickQuestionsBtn').focus();
  }

  /* ---------- 加载与错误状态 ---------- */
  async function load() {
    var cid = contentId();
    var box = $('qselList'), status = $('qselStatus');
    if (!cid) {
      status.textContent = '未关联内容，无法加载习题。';
      box.innerHTML = ''; $('qselConfirm').disabled = true;
      return;
    }
    status.textContent = '加载中…';
    box.innerHTML = new Array(4).join('<div class="qsel-skeleton"></div>');
    $('qselConfirm').disabled = true;
    try {
      var r = await api('/api/learning/questions?content_id=' + cid);
      if (r.code !== 0) throw new Error(r.message || '加载失败');
      all = r.data || [];
      // 剔除已不在当前内容中的选中项，避免脏选择
      var ids = all.map(function (q) { return q.id; });
      selected = selected.filter(function (id) { return ids.indexOf(id) >= 0; });
      render();
      if (!all.length) {
        status.textContent = '暂无可用习题，请先在题库中添加。';
      } else {
        status.textContent = '共 ' + all.length + ' 道可用习题';
      }
    } catch (e) {
      box.innerHTML = '';
      status.textContent = '加载失败：' + e.message;
      $('qselConfirm').disabled = true;
    }
  }

  /* ---------- 渲染列表 ---------- */
  function render() {
    var box = $('qselList');
    var list = all.filter(function (q) {
      return !keyword || String(q.stem).toLowerCase().indexOf(keyword) >= 0;
    });
    if (!list.length) {
      box.innerHTML = '<div class="qsel-empty">' +
        (all.length ? '没有匹配的题目' : '暂无可用习题') + '</div>';
    } else {
      box.innerHTML = list.map(function (q) {
        var on = selected.indexOf(q.id) >= 0;
        return '<label class="qsel-item' + (on ? ' is-selected' : '') + '" data-id="' + q.id + '">' +
          '<input type="checkbox" ' + (on ? 'checked' : '') + '>' +
          '<span class="qsel-item-body">' +
            '<span class="qsel-item-top"><span class="qsel-type">' + esc(typeLabel(q.type)) + '</span>' +
            '<span class="qsel-stem">' + esc(q.stem) + '</span></span>' +
            '<span class="qsel-options">' + q.options.map(function (o, i) {
              return String.fromCharCode(65 + i) + '. ' + esc(o);
            }).join('　') + '</span>' +
          '</span>' +
        '</label>';
      }).join('');
    }
    updateCount();
  }

  function updateCount() {
    $('qselCount').textContent = '已选 ' + selected.length + ' / ' + all.length;
    // 未选择时确认按钮禁用，反馈明确
    $('qselConfirm').disabled = selected.length === 0;
    $('qselSelectAll').disabled = all.length === 0;
    $('qselClear').disabled = selected.length === 0;
  }

  function toggle(id, force) {
    var idx = selected.indexOf(id);
    var want = force === undefined ? idx < 0 : force;
    if (want && idx < 0) selected.push(id);        // 重复选择不会重复加入
    if (!want && idx >= 0) selected.splice(idx, 1); // 取消选择
  }

  /* ---------- 回写主模块 ---------- */
  function applySelection() {
    if (window.LearnContext && typeof window.LearnContext.setSelection === 'function') {
      window.LearnContext.setSelection(selected.slice());
    }
    // 同步顶部选择条
    var bar = $('quizSelectionBar');
    if (bar) {
      bar.hidden = selected.length === 0;
      $('selectionInfo').textContent = '已选 ' + selected.length + ' 题';
      $('selectionNames').textContent = selected.map(function (id) {
        var q = all.find(function (x) { return x.id === id; });
        return q ? '#' + q.id : '';
      }).join('、');
    }
  }

  /* ---------- 事件绑定 ---------- */
  $('pickQuestionsBtn').addEventListener('click', open);
  $('qselClose').addEventListener('click', close);
  $('qselMask').addEventListener('click', close);
  $('qselPanel').addEventListener('click', function (e) { e.stopPropagation(); });
  $('qselCancel').addEventListener('click', close);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !$('qselPanel').hidden) close();
  });
  $('qselSearch').addEventListener('input', function () {
    keyword = this.value.trim().toLowerCase(); render();
  });
  $('qselList').addEventListener('change', function (e) {
    var input = e.target.closest('input[type=checkbox]'); if (!input) return;
    var item = input.closest('[data-id]'); if (!item) return;
    var id = Number(item.dataset.id);
    toggle(id, input.checked);
    item.classList.toggle('is-selected', selected.indexOf(id) >= 0);
    updateCount();
  });
  $('qselSelectAll').addEventListener('click', function () {
    all.forEach(function (q) { toggle(q.id, true); }); render();
  });
  $('qselClear').addEventListener('click', function () { selected = []; render(); });
  $('clearSelection').addEventListener('click', function () {
    selected = []; applySelection(); close();
  });
  $('qselConfirm').addEventListener('click', function () {
    if (!selected.length) return;   // 双重保护：未选择不确认
    applySelection(); close();
  });
})();
