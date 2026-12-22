/*
 * question-demo-panel.js — 讲解与练习页内的题目演示动画独立面板
 * 数据来自 /api/question-demos，与教材动画演示（contents）完全分离。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('qdList')) return;
  var api = window.Visitor.api;
  var esc = function (s) { return window.Utils.escapeHtml(s); };
  var items = [];
  var keyword = '';
  var subject = '';
  var activeId = null;
  var requestSeq = 0;

  function state(text, retry) {
    return '<div class="qd-state">' + esc(text) +
      (retry ? '<button class="btn sm" type="button" data-qd-retry>重试</button>' : '') + '</div>';
  }
  function bindRetry() {
    var b = $('qdList').querySelector('[data-qd-retry]');
    if (b) b.addEventListener('click', load);
  }

  function renderSubjects() {
    var sel = $('qdSubject');
    var subjects = [];
    items.forEach(function (x) { if (subjects.indexOf(x.subject) < 0) subjects.push(x.subject); });
    sel.innerHTML = '<option value="">全部学科</option>' + subjects.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + '</option>';
    }).join('');
    sel.value = subject;
  }

  function render() {
    var list = items.filter(function (x) {
      if (subject && x.subject !== subject) return false;
      if (!keyword) return true;
      return (x.title + ' ' + x.summary).toLowerCase().indexOf(keyword) >= 0;
    });
    $('qdCount').textContent = '共 ' + items.length + ' 个';
    if (!list.length) {
      $('qdList').innerHTML = state(items.length ? '没有匹配的题目演示' : '暂无题目演示', false);
      return;
    }
    $('qdList').innerHTML = list.map(function (x) {
      return '<button class="qd-item' + (activeId === x.id ? ' is-active' : '') + '" data-qd="' + x.id + '">' +
        '<span class="qd-item-title"><span class="qd-subject">' + esc(x.subject) + '</span>' + esc(x.title) + '</span>' +
        '<span class="qd-item-meta">' + esc(x.summary || '点击播放题目演示') + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('qdList').querySelectorAll('[data-qd]'), function (b) {
      b.addEventListener('click', function () { play(Number(b.getAttribute('data-qd'))); });
    });
  }

  function play(id) {
    var item = items.find(function (x) { return x.id === id; });
    if (!item) return;
    activeId = id;
    $('qdStageTitle').textContent = item.title;
    if (window.Shield) window.Shield.setFrame($('qdFrame'), item.src); else $('qdFrame').src = item.src;
    $('qdStage').hidden = false;
    render();
    $('qdStage').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function close() {
    activeId = null;
    $('qdStage').hidden = true;
    $('qdFrame').src = 'about:blank';
    render();
  }

  async function load() {
    var seq = ++requestSeq;
    $('qdCount').textContent = '加载中…';
    $('qdList').innerHTML = state('题目演示加载中…');
    try {
      var r = await api('/api/question-demos?pageSize=100');
      if (seq !== requestSeq) return;
      if (r.code !== 0) {
        $('qdCount').textContent = '加载失败';
        $('qdList').innerHTML = state('加载失败：' + r.message, true);
        bindRetry(); return;
      }
      items = r.data.list || [];
      renderSubjects();
      render();
    } catch (e) {
      if (seq !== requestSeq) return;
      $('qdCount').textContent = '加载失败';
      $('qdList').innerHTML = state('网络错误：' + e.message, true);
      bindRetry();
    }
  }

  function bind() {
    $('qdSearch').addEventListener('input', function () { keyword = this.value.trim().toLowerCase(); render(); });
    $('qdSubject').addEventListener('change', function () { subject = this.value; render(); });
    $('qdClose').addEventListener('click', close);
  }

  bind();
  load();
})();
