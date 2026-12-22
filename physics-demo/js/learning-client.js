/*
 * learning-client.js — 演示页学习数据写入客户端
 * 把用户在演示页的行为写入 CMS 学习数据接口：收藏 / 笔记 / 进度。
 * 由 config-loader 在内容就绪后调用 init(contentId)。
 */
(function () {
  'use strict';
  // 默认同源，与 config-loader.js 保持一致；跨域部署时可用 window.CMS_API_BASE 覆盖
  var API = typeof window.CMS_API_BASE === 'string' ? window.CMS_API_BASE.replace(/\/$/, '') : '';
  var KEY = 'phy_lab_visitor_id';
  var contentId = null;
  var favorited = false;
  var lastReport = 0;      // 上次进度上报时间戳（节流）
  var totalTime = 0;       // 本会话累计观看秒数
  var reportedTime = 0;    // 已上报过的秒数；接口按增量累加，每次只能上报差值
  var lastTick = 0;

  function getVisitorId() {
    var override = null;
    try { override = new URLSearchParams(window.location.search).get('vid'); } catch (_) {}
    if (override && override.trim()) return override.trim();
    var id = null;
    try { id = localStorage.getItem(KEY); } catch (_) {}
    if (!id) {
      id = 'v-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      try { localStorage.setItem(KEY, id); } catch (_) {}
    }
    return id;
  }

  function api(method, path, body) {
    var opt = { method: method, headers: { 'Accept': 'application/json' } };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    var p = (window.Utils && window.Utils.apiFetch)
      ? window.Utils.apiFetch(API + path, opt)
      : fetch(API + path, opt).then(function (r) { return r.json(); });
    // 网络/超时错误归一为错误信封，避免 unhandled rejection；调用方均按 r.code 判断
    return p.catch(function (e) { return { code: -1, message: e.message, data: null }; });
  }

  function vq(base) { return base + (base.indexOf('?') >= 0 ? '&' : '?') + 'visitor_id=' + encodeURIComponent(getVisitorId()); }

  // 收藏：查询当前状态
  function loadFavorite() {
    if (!contentId) return;
    api('GET', vq('/api/learning/favorites?content_id=' + contentId)).then(function (r) {
      if (r.code === 0) {
        favorited = r.data.some(function (f) { return f.content_id === contentId; });
        updateFavBtn();
      }
    }).catch(function () {});
  }

  function updateFavBtn() {
    var b = document.getElementById('favBtn');
    if (!b) return;
    b.textContent = favorited ? '★' : '☆';
    b.classList.toggle('on', favorited);
  }

  function toggleFavorite() {
    if (!contentId) { toast('演示未关联内容，无法收藏'); return; }
    if (favorited) {
      api('DELETE', vq('/api/learning/favorites?content_id=' + contentId)).then(function (r) {
        if (r.code === 0) { favorited = false; updateFavBtn(); toast('已取消收藏'); }
      });
    } else {
      api('POST', '/api/learning/favorites', { visitor_id: getVisitorId(), content_id: contentId }).then(function (r) {
        if (r.code === 0) { favorited = true; updateFavBtn(); toast('已收藏'); }
        else toast(r.message);
      });
    }
  }

  // 笔记：加载列表 + 新增
  function loadNotes() {
    var box = document.getElementById('noteList');
    if (!box || !contentId) return;
    api('GET', vq('/api/learning/notes?content_id=' + contentId)).then(function (r) {
      if (r.code !== 0) return;
      if (!r.data.length) { box.innerHTML = '<div class="note-empty">还没有笔记，写一条吧。</div>'; return; }
      box.innerHTML = r.data.map(function (n) {
        return '<div class="note-item"><div class="note-body">' + escapeHtml(n.body) + '</div>' +
          '<button class="note-del" data-id="' + n.id + '">删除</button></div>';
      }).join('');
    }).catch(function () {});
  }

  function addNote() {
    var input = document.getElementById('noteInput');
    if (!input || !input.value.trim()) { toast('请输入笔记内容'); return; }
    if (!contentId) { toast('演示未关联内容'); return; }
    api('POST', '/api/learning/notes', {
      visitor_id: getVisitorId(), content_id: contentId, title: '', body: input.value.trim()
    }).then(function (r) {
      if (r.code === 0) { input.value = ''; toast('笔记已保存'); loadNotes(); }
      else toast(r.message);
    });
  }

  function deleteNote(id) {
    api('DELETE', vq('/api/learning/notes/' + id)).then(function (r) {
      if (r.code === 0) { toast('笔记已删除'); loadNotes(); }
    });
  }

  // 接口的 time_spent 语义是「本次新增秒数」（服务端做累加），
  // 因此只能上报 totalTime 与已上报值之间的差值，否则累计值会被重复相加。
  function takeTimeDelta() {
    var delta = Math.max(0, totalTime - reportedTime);
    reportedTime = totalTime;
    return Math.round(delta);
  }

  // 进度上报：由 app 每帧回调驱动，节流 + 累计时长
  function tickPlayback(timeSec, playing) {
    var now = Date.now();
    if (playing) {
      if (lastTick) totalTime += Math.max(0, (now - lastTick) / 1000);
      lastTick = now;
    } else {
      lastTick = 0;
    }
    if (!contentId || now - lastReport < 5000) return; // 每 5 秒最多上报一次
    lastReport = now;
    // 不传 status：播放上报只更新位置与时长，不应改变「已完成」状态
    api('PUT', '/api/learning/progress', {
      visitor_id: getVisitorId(), content_id: contentId,
      last_pos: Number(timeSec.toFixed(2)) || 0,
      time_spent: takeTimeDelta()
    }).catch(function () {});
  }

  function markCompleted() {
    if (!contentId) return;
    api('PUT', '/api/learning/progress', {
      visitor_id: getVisitorId(), content_id: contentId,
      status: 'completed', last_pos: 0, time_spent: takeTimeDelta()
    }).catch(function () {});
  }

  function escapeHtml(s) { return window.Utils ? window.Utils.escapeHtml(s) : String(s == null ? '' : s); }
  function toast(msg) {
    var t = document.getElementById('toast'); if (!t) return;
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function init(id) {
    contentId = id || null;
    totalTime = 0; reportedTime = 0; lastReport = 0; lastTick = 0;
    loadFavorite();
    loadNotes();
    var fav = document.getElementById('favBtn');
    if (fav) fav.addEventListener('click', toggleFavorite);
    var add = document.getElementById('noteAdd');
    if (add) add.addEventListener('click', addNote);
    var list = document.getElementById('noteList');
    if (list) list.addEventListener('click', function (e) {
      var d = e.target.closest('.note-del'); if (d) deleteNote(Number(d.getAttribute('data-id')));
    });
  }

  window.LearningClient = {
    init: init,
    tickPlayback: tickPlayback,
    markCompleted: markCompleted
  };
})();
