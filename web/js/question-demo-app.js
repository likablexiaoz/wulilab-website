/*
 * question-demo-app.js — 题目演示工作台
 * 只负责题目演示动画的检索、播放与个人痕迹，不依赖讲解/练习模块。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('qdList')) return;
  var api = window.Visitor.api;
  var vid = window.Visitor.getVisitorId();
  var esc = function (s) { return window.Utils.escapeHtml(s); };
  var LS_RECENT = 'qd_recent_' + vid;
  var LS_FAV = 'qd_fav_' + vid;
  var LS_WATCH = 'qd_watch_' + vid;

  var items = [];
  var active = null;
  var filters = { keyword: '', subject: '', source: '' };
  var seq = 0;
  var favorites = readSet(LS_FAV);
  var watched = readSet(LS_WATCH);
  var recentIds = readArray(LS_RECENT);
  var notes = [];

  function readSet(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || '[]'); return new Set(Array.isArray(v) ? v : []); }
    catch (e) { return new Set(); }
  }
  function readArray(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(v) ? v : []; }
    catch (e) { return []; }
  }
  function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }

  // 以服务端记录为准恢复收藏与观看痕迹，便于换设备后仍能看到个人状态
  async function syncPersonalState() {
    try {
      var r = await api('/api/question-demos/overview?visitor_id=' + encodeURIComponent(vid));
      if (r.code !== 0 || !r.data) return;
      favorites = new Set((r.data.favorites || []).map(function (x) { return Number(x.demo_id); }));
      var progress = r.data.progress || [];
      watched = new Set(progress.map(function (x) { return Number(x.demo_id); }));
      recentIds = progress.map(function (x) { return Number(x.demo_id); }).slice(0, 8);
      write(LS_FAV, Array.from(favorites));
      write(LS_WATCH, Array.from(watched));
      write(LS_RECENT, recentIds);
    } catch (e) { /* 概览接口不可用时保留本地痕迹 */ }
  }

  function state(text, retry) {
    return '<div class="qd-state">' + esc(text) +
      (retry ? '<button class="btn sm" type="button" data-qd-retry>重试</button>' : '') + '</div>';
  }
  function bindRetry() {
    var b = $('qdList').querySelector('[data-qd-retry]');
    if (b) b.addEventListener('click', load);
  }

  function fillOptions() {
    var subjects = [], sources = [];
    items.forEach(function (x) {
      if (x.subject && subjects.indexOf(x.subject) < 0) subjects.push(x.subject);
      if (x.exam_source && sources.indexOf(x.exam_source) < 0) sources.push(x.exam_source);
    });
    $('qdSubject').innerHTML = '<option value="">全部学科</option>' + subjects.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + '</option>';
    }).join('');
    $('qdSource').innerHTML = '<option value="">全部出处</option>' + sources.map(function (s) {
      return '<option value="' + esc(s) + '">' + esc(s) + '</option>';
    }).join('');
    var quick = $('qdQuick');
    if (quick) {
      quick.hidden = subjects.length === 0;
      quick.innerHTML = '<button type="button" data-quick="">全部</button>' + subjects.map(function (s) {
        return '<button type="button" data-quick="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('');
      Array.prototype.forEach.call(quick.querySelectorAll('[data-quick]'), function (b) {
        b.addEventListener('click', function () {
          var value = b.getAttribute('data-quick') || '';
          filters.subject = value;
          $('qdSubject').value = value;
          renderList();
        });
      });
    }
  }

  function syncQuick() {
    var quick = $('qdQuick');
    if (!quick) return;
    Array.prototype.forEach.call(quick.querySelectorAll('[data-quick]'), function (b) {
      b.classList.toggle('is-active', (b.getAttribute('data-quick') || '') === filters.subject);
    });
  }

  function visibleItems() {
    return items.filter(function (x) {
      if (filters.subject && x.subject !== filters.subject) return false;
      if (filters.source && x.exam_source !== filters.source) return false;
      if (!filters.keyword) return true;
      var hay = [x.title, x.summary, x.subject, x.exam_source].concat(x.knowledge_points || []).join(' ').toLowerCase();
      return hay.indexOf(filters.keyword) >= 0;
    });
  }

  function renderStats() {
    $('qdTotal').textContent = items.length;
    $('qdWatched').textContent = items.filter(function (x) { return watched.has(x.id); }).length;
    $('qdFavCount').textContent = favorites.size;
  }

  function renderRecent() {
    var box = $('qdRecent');
    var list = recentIds.slice(0, 5).map(function (id) {
      return items.find(function (x) { return x.id === id; });
    }).filter(Boolean);
    if (!list.length) { box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = '<span class="qd-recent-label">最近观看</span>' + list.map(function (x) {
      return '<button type="button" data-recent="' + x.id + '">' + esc(x.title.slice(0, 12)) + '</button>';
    }).join('');
    Array.prototype.forEach.call(box.querySelectorAll('[data-recent]'), function (b) {
      b.addEventListener('click', function () { play(Number(b.getAttribute('data-recent'))); });
    });
  }

  // 渲染左侧列表：按学科分组、编号、显示收藏/观看状态并绑定播放事件
  function renderList() {
    syncQuick();
    var list = visibleItems();
    if (!list.length) {
      $('qdList').innerHTML = state(items.length ? '没有匹配演示，试试更换筛选条件' : '暂无题目演示', false);
      return;
    }
    var groups = [];
    var byName = {};
    list.forEach(function (x) {
      var name = x.subject || '综合';
      if (!byName[name]) { byName[name] = { name: name, items: [] }; groups.push(byName[name]); }
      byName[name].items.push(x);
    });
    var no = 0;
    $('qdList').innerHTML = groups.map(function (g) {
      var cards = g.items.map(function (x) {
        no++;
        return '<button class="qd-item' + (active && active.id === x.id ? ' is-active' : '') + '" data-qd="' + x.id + '">' +
          '<span class="qd-index">' + (no < 10 ? '0' + no : no) + '</span>' +
          '<span class="qd-item-body">' +
          '<span class="qd-item-title">' +
          (favorites.has(x.id) ? '<span class="qd-star">★</span>' : '') +
          '<span class="qd-item-title-text">' + esc(x.title) + '</span></span>' +
          '<span class="qd-item-meta">' +
          (x.exam_source ? '<span class="qd-source">' + esc(x.exam_source) + '</span>' : '') +
          (watched.has(x.id) ? '已观看 · ' : '') + esc(x.summary || '点击播放题目演示') +
          '</span></span></button>';
      }).join('');
      return '<section class="qd-group"><div class="qd-group-head"><span>' + esc(g.name) +
        '</span><span class="qd-group-count">' + g.items.length + ' 题</span></div><div class="qd-grid">' +
        cards + '</div></section>';
    }).join('');
    Array.prototype.forEach.call($('qdList').querySelectorAll('[data-qd]'), function (b) {
      b.addEventListener('click', function () { play(Number(b.getAttribute('data-qd'))); });
    });
  }

  function renderStage() {
    if (!active) return;
    $('qdStageTitle').textContent = active.title;
    $('qdStageMeta').textContent = [active.subject, active.exam_source,
      active.difficulty && (active.difficulty + '难度')].filter(Boolean).join(' · ');
    var kp = (active.knowledge_points || []).map(function (k) { return '<strong>' + esc(k) + '</strong>'; }).join('、');
    $('qdInfo').innerHTML = '<p>' + esc(active.summary || '') + '</p>' +
      (kp ? '<p>知识点：' + kp + '</p>' : '');
    if (window.Shield) window.Shield.setHref($('qdNewWindow'), active.src); else $('qdNewWindow').href = active.src;
    syncFavoriteButton();
    renderNotes(true);
    renderRelated();
  }

  function syncFavoriteButton() {
    if (!active) return;
    var on = favorites.has(active.id);
    $('qdFavorite').textContent = on ? '★ 已收藏' : '☆ 收藏';
    $('qdFavorite').setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  function setLoading(on) { $('qdLoading').hidden = !on; }

  function play(id) {
    var item = items.find(function (x) { return x.id === id; });
    if (!item) return;
    active = item;
    $('qdEmpty').hidden = true;
    $('qdStage').hidden = false;
    if (window.Shield) window.Shield.setFrame($('qdFrame'), item.src); else $('qdFrame').src = item.src;
    setLoading(true);
    watched.add(id); write(LS_WATCH, Array.from(watched));
    recentIds = [id].concat(recentIds.filter(function (x) { return x !== id; })).slice(0, 8);
    write(LS_RECENT, recentIds);
    renderStats(); renderRecent(); renderList(); renderStage();
    api('/api/question-demos/' + id + '/progress', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor_id: vid })
    }).catch(function () {});
    loadNotes(id);
  }

  function close() {
    active = null;
    $('qdStage').hidden = true;
    $('qdFrame').src = 'about:blank';
    if ($('qdStage').classList.contains('is-fullscreen')) setFullscreen(false);
    $('qdEmpty').hidden = false;
    renderList();
  }

  function replay() { if (active) { setLoading(true); if (window.Shield) window.Shield.setFrame($('qdFrame'), active.src); else $('qdFrame').src = active.src; } }

  function setFullscreen(on) {
    $('qdStage').classList.toggle('is-fullscreen', on);
    $('qdFullExit').hidden = !on;
    $('qdFullscreen').textContent = on ? '退出全屏' : '全屏';
    document.body.style.overflow = on ? 'hidden' : '';
  }

  // 切换收藏：POST 新增，DELETE 取消；仅在服务端确认成功后更新本地状态
  async function toggleFavorite() {
    if (!active) return;
    var id = active.id, on = !favorites.has(id);
    var suffix = on ? '' : '?visitor_id=' + encodeURIComponent(vid);
    var r = await api('/api/question-demos/' + id + '/favorite' + suffix, {
      method: on ? 'POST' : 'DELETE', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor_id: vid })
    }).catch(function () { return { code: -1, message: '网络错误' }; });
    if (r.code !== 0) {
      if (window.Toast) window.Toast.show(r.message || '收藏状态更新失败', 'error');
      return;
    }
    if (on) favorites.add(id); else favorites.delete(id);
    write(LS_FAV, Array.from(favorites));
    syncFavoriteButton(); renderList(); renderStats();
    if (window.Toast) window.Toast.show(on ? '已加入收藏' : '已取消收藏');
  }

  async function loadNotes(id) {
    notes = [];
    renderNotes(true);
    try {
      var r = await api('/api/question-demos/' + id + '/notes?visitor_id=' + encodeURIComponent(vid));
      if (r.code === 0) { notes = r.data || []; renderNotes(true); }
    } catch (e) { /* 笔记接口不可用时保留空态 */ }
  }

  // preserveInput 用于刷新列表时保留用户正在输入的笔记
  function renderNotes(preserveInput) {
    $('qdNoteCount').textContent = notes.length + ' 条';
    if (!preserveInput) $('qdNoteInput').value = '';
    $('qdNoteList').innerHTML = notes.length ? notes.map(function (n) {
      return '<div class="qd-note-item">' + esc(n.body) +
        '<span class="qd-note-time">' + esc(new Date(n.updated_at || n.created_at).toLocaleString('zh-CN', { hour12: false })) + '</span></div>';
    }).join('') : '<div class="qd-note-item">还没有笔记，记录第一条观察结论。</div>';
  }

  async function saveNote() {
    if (!active) return;
    var body = $('qdNoteInput').value.trim();
    var status = $('qdNoteStatus');
    if (!body) { status.textContent = '请先填写笔记内容'; status.hidden = false; return; }
    var btn = $('qdNoteSave'); btn.disabled = true; status.hidden = true;
    try {
      var r = await api('/api/question-demos/' + active.id + '/notes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitor_id: vid, body: body })
      });
      status.textContent = r.code === 0 ? '笔记已保存' : (r.message || '保存失败，请重试');
      status.hidden = false;
      if (r.code === 0) { $('qdNoteInput').value = ''; loadNotes(active.id); }
    } catch (e) { status.textContent = '网络错误，请重试'; status.hidden = false; }
    finally { btn.disabled = false; }
  }

  function renderRelated() {
    var box = $('qdRelated');
    if (!active) return;
    api('/api/question-demos/' + active.id + '/questions').then(function (r) {
      if (r.code !== 0 || !r.data || !r.data.length) { box.hidden = true; return; }
      box.hidden = false;
      box.innerHTML = '<h3>关联题目</h3>' + r.data.map(function (q) {
        return '<span>' + esc(q.stem.slice(0, 40)) + '</span>';
      }).join('');
    }).catch(function () { box.hidden = true; });
  }

  async function load() {
    var my = ++seq;
    $('qdList').innerHTML = state('题目演示加载中…');
    try {
      var r = await api('/api/question-demos?pageSize=' + window.Visitor.API_LIST_PAGE_SIZE);
      if (my !== seq) return;
      if (r.code !== 0) { $('qdList').innerHTML = state('加载失败：' + r.message, true); bindRetry(); return; }
      items = r.data.list || [];
      var qm = location.pathname.match(/\/question\/(\d+)(?:-[^/]*)?\/?$/);
      var deepNo = qm ? Number(qm[1]) : 0;
      var deepId = Number(new URLSearchParams(location.search).get('qd') || 0);
      var deepItem = deepNo
        ? items.find(function (x) { return Number(x.seo_no) === deepNo; })
        : (deepId ? items.find(function (x) { return Number(x.id) === deepId; }) : null);
      fillOptions(); renderStats(); renderRecent(); renderList();
      if (deepItem) play(deepItem.id);
    } catch (e) {
      if (my !== seq) return;
      $('qdList').innerHTML = state('网络错误：' + e.message, true); bindRetry();
    }
  }

  function bind() {
    $('qdSearch').addEventListener('input', function () { filters.keyword = this.value.trim().toLowerCase(); renderList(); });
    $('qdSubject').addEventListener('change', function () { filters.subject = this.value; renderList(); });
    $('qdSource').addEventListener('change', function () { filters.source = this.value; renderList(); });
    $('qdClose').addEventListener('click', close);
    $('qdReplay').addEventListener('click', replay);
    $('qdFullscreen').addEventListener('click', function () { setFullscreen(!$('qdStage').classList.contains('is-fullscreen')); });
    $('qdFullExit').addEventListener('click', function () { setFullscreen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('qdStage').classList.contains('is-fullscreen')) setFullscreen(false);
    });
    $('qdFavorite').addEventListener('click', toggleFavorite);
    $('qdNoteSave').addEventListener('click', saveNote);
    $('qdFrame').addEventListener('load', function () { if (active) setLoading(false); });
  }

  bind();
  syncPersonalState().then(load);
})();
