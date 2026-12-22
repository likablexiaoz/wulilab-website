/*
 * learn-extras-app.js — 讲解与练习增强功能
 * 1) 公式速查与单位换算  2) 步骤批注  3) 掌握度自评  4) 实验数据记录
 * 依赖主模块暴露 window.LearnContext（提供 vid/contentId/steps/api/refresh 等）。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('formulaPanel')) return;   // 页面无增强模块时静默退出

  var ctx = window.LearnContext || {};
  var api = ctx.api || window.Visitor.api;
  var vid = ctx.vid || window.Visitor.getVisitorId();

  /* ---------- 公式速查（内置物理公式库，零依赖） ---------- */
  var FORMULAS = {
    '力学': [
      { name: '速度', expr: 'v = Δx / Δt' },
      { name: '加速度', expr: 'a = Δv / Δt' },
      { name: '牛顿第二定律', expr: 'F = m·a' },
      { name: '动能', expr: 'Eₖ = ½m·v²' },
      { name: '重力势能', expr: 'Eₚ = m·g·h' },
      { name: '自由落体', expr: 'v = g·t,  h = ½g·t²' }
    ],
    '电路': [
      { name: '欧姆定律', expr: 'I = U / R' },
      { name: '电功率', expr: 'P = U·I = I²R = U²/R' },
      { name: '电阻串联', expr: 'R = R₁ + R₂' },
      { name: '电阻并联', expr: '1/R = 1/R₁ + 1/R₂' }
    ],
    '光学': [
      { name: '折射定律', expr: 'n₁·sinθ₁ = n₂·sinθ₂' },
      { name: '临界角', expr: 'sinC = n₂ / n₁' },
      { name: '光速与折射率', expr: 'n = c / v' }
    ],
    '热学': [
      { name: '热力学第一定律', expr: 'ΔU = Q + W' },
      { name: '理想气体状态方程', expr: 'p·V = n·R·T' }
    ]
  };

  var currentCat = null;
  function renderFormulaTabs() {
    var box = $('formulaTabs'); box.innerHTML = '';
    Object.keys(FORMULAS).forEach(function (cat, i) {
      var b = document.createElement('button');
      b.className = 'formula-tab' + ((currentCat || Object.keys(FORMULAS)[0]) === cat ? ' is-active' : '');
      b.textContent = cat;
      b.addEventListener('click', function () { currentCat = cat; renderFormulaTabs(); renderFormulaList(); });
      box.appendChild(b);
    });
    if (!currentCat) currentCat = Object.keys(FORMULAS)[0];
  }
  function renderFormulaList() {
    var box = $('formulaList'); box.innerHTML = '';
    (FORMULAS[currentCat] || []).forEach(function (f) {
      var row = document.createElement('div'); row.className = 'formula-item';
      row.innerHTML = '<div><span class="formula-name">' + esc(f.name) + '</span>' +
        '<code class="mono">' + esc(f.expr) + '</code></div>' +
        '<button class="btn sm" data-bookmark="' + esc(f.name) + '" data-expr="' + esc(f.expr) + '">收藏</button>';
      box.appendChild(row);
    });
  }
  function esc(s) { return window.Utils ? window.Utils.escapeHtml(s) : String(s == null ? '' : s); }

  function initFormulas() {
    renderFormulaTabs(); renderFormulaList();
    $('toggleFormulaPanel').addEventListener('click', function () {
      var p = $('formulaPanel'); p.hidden = !p.hidden;
      this.textContent = p.hidden ? '展开' : '收起';
      if (!p.hidden) loadBookmarks();
    });
    $('formulaList').addEventListener('click', async function (e) {
      var b = e.target.closest('[data-bookmark]'); if (!b) return;
      var r = await api('/api/learning/formula-bookmarks?visitor_id=' + encodeURIComponent(vid), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitor_id: vid, name: b.dataset.bookmark, expression: b.dataset.expr, note: '' })
      });
      if (r.code === 0) { b.textContent = r.data.marked ? '已收藏' : '收藏'; loadBookmarks(); }
    });
    // 单位换算：m/s ↔ km/h
    function convert() {
      var v = parseFloat($('convValue').value);
      if (!isFinite(v)) { $('convResult').textContent = '—'; return; }
      var from = $('convFrom').value, to = $('convTo').value;
      var ms = from === 'ms' ? v : v / 3.6;
      var out = to === 'ms' ? ms : ms * 3.6;
      $('convResult').textContent = out.toFixed(2);
    }
    $('convValue').addEventListener('input', convert);
    $('convFrom').addEventListener('change', convert);
    $('convTo').addEventListener('change', convert);
    convert();
  }
  async function loadBookmarks() {
    var r = await api('/api/learning/formula-bookmarks?visitor_id=' + encodeURIComponent(vid));
    var list = r.code === 0 ? (r.data || []) : [];
    if (!list.length) return;
    var names = list.map(function (x) { return x.name; });
    Array.prototype.forEach.call($('formulaList').querySelectorAll('[data-bookmark]'), function (b) {
      if (names.indexOf(b.dataset.bookmark) >= 0) b.textContent = '已收藏';
    });
  }

  /* ---------- 步骤批注与掌握度 ---------- */
  function currentStep() {
    return typeof ctx.getStepIndex === 'function' ? ctx.getStepIndex() : 0;
  }
  function contentId() { return ctx.contentId || (new URLSearchParams(location.search).get('id')); }

  async function loadStepNotes() {
    if (!contentId()) return;
    var r = await api('/api/learning/step-notes?visitor_id=' + encodeURIComponent(vid) + '&content_id=' + contentId());
    if (r.code !== 0) return;
    var list = r.data || [];
    var mine = list.filter(function (n) { return n.step_index === currentStep(); });
    if (mine.length) $('stepNoteInput').value = mine[0].body;
    window._stepNotes = list;
  }
  async function loadMastery() {
    if (!contentId()) return;
    var r = await api('/api/learning/mastery?visitor_id=' + encodeURIComponent(vid) + '&content_id=' + contentId());
    if (r.code !== 0) return;
    var mine = (r.data || []).find(function (m) { return m.step_index === currentStep(); });
    Array.prototype.forEach.call($('masteryBtns').querySelectorAll('[data-level]'), function (b) {
      b.classList.toggle('is-active', mine && Number(b.dataset.level) === mine.level);
    });
  }
  function initStepTools() {
    loadStepNotes().catch(function () {}); loadMastery().catch(function () {});
    // 监听主模块步骤切换
    document.addEventListener('learn:stepchange', function () {
      loadStepNotes().catch(function () {}); loadMastery().catch(function () {});
    });

    $('saveStepNote').addEventListener('click', async function () {
      var body = $('stepNoteInput').value.trim();
      if (!body) { alert('请输入批注内容'); return; }
      var r = await api('/api/learning/step-notes?visitor_id=' + encodeURIComponent(vid), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitor_id: vid, content_id: Number(contentId()), step_index: currentStep(), body: body })
      });
      if (r.code === 0) { alert('批注已保存'); loadStepNotes(); }
      else alert(r.message);
    });
    $('showStepNotes').addEventListener('click', function () {
      var box = $('stepNoteList'); box.hidden = !box.hidden;
      if (box.hidden) return;
      var list = window._stepNotes || [];
      box.innerHTML = list.length ? list.map(function (n) {
        return '<div class="step-note-item"><span class="mono">步骤 ' + (n.step_index + 1) + '</span>' +
          '<span>' + esc(n.body) + '</span>' +
          '<button class="link-btn red" data-note-del="' + n.id + '">删除</button></div>';
      }).join('') : '<div class="empty">暂无批注</div>';
    });
    $('stepNoteList').addEventListener('click', async function (e) {
      var b = e.target.closest('[data-note-del]'); if (!b) return;
      var r = await api('/api/learning/step-notes/' + b.dataset.noteDel + '?visitor_id=' + encodeURIComponent(vid), { method: 'DELETE' });
      if (r.code === 0) { loadStepNotes(); $('showStepNotes').click(); }
    });
    $('masteryBtns').addEventListener('click', async function (e) {
      var b = e.target.closest('[data-level]'); if (!b) return;
      var r = await api('/api/learning/mastery?visitor_id=' + encodeURIComponent(vid), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitor_id: vid, content_id: Number(contentId()), step_index: currentStep(), level: Number(b.dataset.level) })
      });
      if (r.code === 0) loadMastery();
    });
  }

  /* ---------- 实验数据记录 ---------- */
  function addExpRow(data) {
    var tr = document.createElement('tr');
    var d = data || ['', '', '', ''];
    tr.innerHTML = '<td class="mono">' + ($('expTable').querySelector('tbody').children.length + 1) + '</td>' +
      '<td><input value="' + esc(d[0]) + '"></td><td><input value="' + esc(d[1]) + '"></td>' +
      '<td><input value="' + esc(d[2]) + '"></td>' +
      '<td><button class="link-btn red" data-exp-del>删除</button></td>';
    $('expTable').querySelector('tbody').appendChild(tr);
  }
  function readExpRows() {
    return Array.prototype.map.call($('expTable').querySelector('tbody').children, function (tr) {
      var inputs = tr.querySelectorAll('input');
      return [inputs[0].value.trim(), inputs[1].value.trim(), inputs[2].value.trim()];
    }).filter(function (r) { return r.some(Boolean); });
  }
  async function loadExpLogs() {
    if (!contentId()) return;
    var r = await api('/api/learning/experiment-logs?visitor_id=' + encodeURIComponent(vid) + '&content_id=' + contentId());
    if (r.code !== 0) return;
    $('expLogList').innerHTML = (r.data || []).map(function (log) {
      return '<div class="exp-log-item"><span>' + esc(log.title) + '</span>' +
        '<span class="mono">' + log.rows.length + ' 行</span>' +
        '<button class="link-btn red" data-log-del="' + log.id + '">删除</button></div>';
    }).join('');
  }
  function initExperiment() {
    addExpRow();
    $('toggleExperiment').addEventListener('click', function () {
      var p = $('experimentPanel'); p.hidden = !p.hidden;
      this.textContent = p.hidden ? '展开' : '收起';
      if (!p.hidden) loadExpLogs();
    });
    $('addExpRow').addEventListener('click', function () { addExpRow(); });
    $('expTable').addEventListener('click', function (e) {
      if (!e.target.closest('[data-exp-del]')) return;
      e.target.closest('tr').remove();
    });
    $('saveExpLog').addEventListener('click', async function () {
      var rows = readExpRows();
      if (!rows.length) { alert('请先添加至少一行数据'); return; }
      var r = await api('/api/learning/experiment-logs?visitor_id=' + encodeURIComponent(vid), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitor_id: vid, content_id: Number(contentId()), title: $('expTitle').value.trim() || '实验记录', rows: rows })
      });
      if (r.code === 0) { alert('实验数据已保存'); loadExpLogs(); }
      else alert(r.message);
    });
    $('expLogList').addEventListener('click', async function (e) {
      var b = e.target.closest('[data-log-del]'); if (!b) return;
      var r = await api('/api/learning/experiment-logs/' + b.dataset.logDel + '?visitor_id=' + encodeURIComponent(vid), { method: 'DELETE' });
      if (r.code === 0) loadExpLogs();
    });
  }

  initFormulas(); initStepTools(); initExperiment();
})();
