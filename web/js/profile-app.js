/*
 * profile-app.js — 学习中心四视图
 * 进度 / 收藏 / 笔记 / 轨迹，数据全部来自学习数据接口。
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var vid = window.Visitor.getVisitorId();
  var $ = function (id) { return document.getElementById(id); };
  var titles = {}; // content_id -> title（用于补全显示）
  var contentUrls = {}; // content_id -> 新规范演示地址

  function esc(s) { return window.Utils.escapeHtml(s); }
  function fmtTime(v) { return v ? new Date(v).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-') : '—'; }
  function empty(text, link) {
    return '<div class="empty-state">' + text + (link || '') + '</div>';
  }

  async function loadTitles() {
    var r = await api('/api/contents?pageSize=' + window.Visitor.API_LIST_PAGE_SIZE);
    if (r.code === 0) r.data.list.forEach(function (c) {
      titles[c.id] = c.title;
      if (c.url) contentUrls[c.id] = c.url;
    });
  }
  function titleOf(id) { return titles[id] || ('内容 #' + id); }

  // ---------- 进度 ----------
  async function renderProgress() {
    var r = await api(window.Visitor.withVisitor('/api/learning/progress'));
    var box = $('progressList');
    if (r.code !== 0 || !r.data.length) {
      box.innerHTML = empty('还没有学习记录。', '<a class="btn btn-primary" href="/category">去逛逛演示</a>');
      return;
    }
    box.innerHTML = r.data.map(function (p) {
      var done = p.status === 'completed';
      var pct = done ? 100 : Math.min(95, Math.round((p.last_pos || 0) / 10 * 100));
      return '<div class="item-card">' +
        '<div class="item-head"><div><div class="item-title">' + esc(titleOf(p.content_id)) +
        '<span class="badge-sm ' + (done ? 'done' : 'doing') + '">' + (done ? '已完成' : '进行中') + '</span></div>' +
        '<div class="item-meta">累计 ' + (p.time_spent || 0) + ' 秒 · 更新于 ' + fmtTime(p.updated_at) + '</div></div>' +
        '<a class="mini-btn" href="' + esc(contentUrls[p.content_id] || ('/demo/' + p.content_id)) + '">' + (done ? '再看一次' : '继续') + '</a></div>' +
        '<div class="progress-track"><div class="progress-fill" style="width:' + pct + '%"></div></div>' +
        '</div>';
    }).join('');
  }

  // ---------- 收藏 ----------
  async function renderFavorites() {
    var r = await api(window.Visitor.withVisitor('/api/learning/favorites'));
    var box = $('favList');
    if (r.code !== 0 || !r.data.length) {
      box.innerHTML = empty('还没有收藏的演示。', '<a class="btn btn-primary" href="/category">发现演示</a>');
      return;
    }
    box.innerHTML = r.data.map(function (f) {
      return '<div class="item-card" data-fav="' + f.content_id + '">' +
        '<div class="item-head"><div><div class="item-title">' + esc(f.title || titleOf(f.content_id)) + '</div>' +
        '<div class="item-meta">收藏于 ' + fmtTime(f.created_at) + '</div></div>' +
        '<div class="item-actions"><a class="mini-btn" href="' + esc(contentUrls[f.content_id] || ('/demo/' + f.content_id)) + '">查看</a>' +
        '<button class="mini-btn danger" data-unfav="' + f.content_id + '">取消</button></div></div>' +
        (f.summary ? '<div class="item-body">' + esc(f.summary) + '</div>' : '') + '</div>';
    }).join('');
    box.querySelectorAll('[data-unfav]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var cid = Number(b.getAttribute('data-unfav'));
        var d = await api(window.Visitor.withVisitor('/api/learning/favorites?content_id=' + cid), { method: 'DELETE' });
        if (d.code === 0) { renderFavorites(); refreshStats(); }
      });
    });
  }

  // ---------- 笔记 ----------
  async function renderNotes() {
    var r = await api(window.Visitor.withVisitor('/api/learning/notes'));
    var box = $('noteList');
    if (r.code !== 0 || !r.data.length) {
      box.innerHTML = empty('还没有笔记。在演示页可以记录你的观察。', '<a class="btn btn-primary" href="/category">去找演示</a>');
      return;
    }
    box.innerHTML = r.data.map(function (n) {
      return '<div class="item-card" data-note="' + n.id + '">' +
        '<div class="item-head"><div><div class="item-title">' + esc(titleOf(n.content_id)) + '</div>' +
        '<div class="item-meta">' + fmtTime(n.updated_at) + '</div></div>' +
        '<div class="item-actions"><button class="mini-btn" data-edit="' + n.id + '">编辑</button>' +
        '<button class="mini-btn danger" data-del="' + n.id + '">删除</button></div></div>' +
        '<div class="item-body" id="noteText-' + n.id + '">' + esc(n.body) + '</div>' +
        '</div>';
    }).join('');
    box.querySelectorAll('[data-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = Number(b.getAttribute('data-edit'));
        var textEl = $('noteText-' + id);
        var old = textEl.textContent;
        textEl.innerHTML = '<textarea class="note-edit" id="editArea-' + id + '">' + esc(old) + '</textarea>' +
          '<button class="mini-btn" data-save="' + id + '">保存</button>';
        textEl.querySelector('[data-save]').addEventListener('click', async function () {
          var val = $('editArea-' + id).value.trim();
          if (!val) return;
          var u = await api('/api/learning/notes/' + id, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visitor_id: vid, body: val })
          });
          if (u.code === 0) renderNotes();
        });
      });
    });
    box.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var id = Number(b.getAttribute('data-del'));
        var d = await api(window.Visitor.withVisitor('/api/learning/notes/' + id), { method: 'DELETE' });
        if (d.code === 0) { renderNotes(); refreshStats(); }
      });
    });
  }

  // ---------- 学习轨迹 ----------
  async function renderAnswers() {
    var r = await api(window.Visitor.withVisitor('/api/learning/answers'));
    var box = $('answerList');
    if (r.code !== 0 || !r.data.length) {
      box.innerHTML = empty('还没有答题记录。去题目演示页看看配套动画。', '<a class="btn btn-primary" href="/learn">查看题目演示</a>');
      return;
    }
    box.innerHTML = r.data.map(function (a) {
      return '<div class="tl-item ' + (a.correct ? '' : 'wrong') + '">' +
        '<div class="item-head"><div><div class="item-title">' + esc(titleOf(a.content_id)) +
        '<span class="badge-sm ' + (a.correct ? 'done' : '') + '" style="' + (a.correct ? '' : 'background:#FCEBEB;color:#791F1F') + '">' +
        (a.correct ? '答对' : '答错') + '</span></div>' +
        '<div class="item-meta">题目 #' + a.question_id + ' · ' + fmtTime(a.created_at) + '</div></div></div>' +
        '<div class="item-body">你的选择：' + (a.choice || []).map(function (i) { return String.fromCharCode(65 + Number(i)); }).join('、') + '</div>' +
        '</div>';
    }).join('');
  }

  // 学习周报
  async function renderWeekly() {
    var box = $('weeklyCard');
    if (!box) return;
    var r = await api(window.Visitor.withVisitor('/api/learning/weekly'));
    if (r.code !== 0) { box.innerHTML = ''; return; }
    var d = r.data;
    box.innerHTML = '<div class="weekly-head"><b>学习周报</b><span>' + esc(d.range) + '</span></div>' +
      '<div class="weekly-grid">' +
      '<div><b>' + d.progress + '</b><span>进度更新</span></div>' +
      '<div><b>' + d.notes + '</b><span>新笔记</span></div>' +
      '<div><b>' + d.mistakes + '</b><span>错题</span></div>' +
      '<div><b>' + d.resolved + '</b><span>已攻克</span></div>' +
      '</div><p>' + esc(d.suggestion) + '</p>';
  }

  // 错题本（教学增强）
  async function renderMistakes() {
    var r = await api(window.Visitor.withVisitor('/api/learning/mistakes'));
    var box = $('mistakeList');
    if (r.code !== 0 || !r.data.length) {
      box.innerHTML = empty('太棒了，暂时没有错题。去题目演示页看看配套动画。', '<a class="btn btn-primary" href="/learn">查看题目演示</a>');
      return;
    }
    box.innerHTML = r.data.map(function (m) {
      var letters = (m.answer || []).map(function (i) { return String.fromCharCode(65 + Number(i)); }).join('、');
      return '<div class="chapter' + (m.corrected ? ' done' : '') + '">' +
        '<div class="chapter-idx">' + (m.corrected ? '·' : '!') + '</div>' +
        '<div class="chapter-main">' +
        '<div class="chapter-title">' + esc(m.stem || ('题目 #' + m.question_id)) + '</div>' +
        '<div class="chapter-sub">来自：' + esc(m.content_title || titleOf(m.content_id)) +
        ' · 错 ' + m.wrong_count + ' 次 · 最近 ' + fmtTime(m.last_wrong) + '</div>' +
        '<div class="chapter-sub">正确答案：' + esc(letters) +
        (m.explanation ? ' · ' + esc(m.explanation) : '') + '</div></div>' +
        '<span class="chapter-state">' + (m.corrected ? '已攻克' : '待巩固') + '</span>' +
        '<div class="chapter-actions"><a class="btn sm" href="/learn">题目演示</a></div>' +
        '</div>';
    }).join('');

    var vbox = $('variationList');
    if (!vbox) return;
    vbox.innerHTML = '<div class="extra-empty">正在生成变式建议…</div>';
    var ids = [];
    r.data.forEach(function (m) { if (m.content_id && ids.indexOf(m.content_id) < 0) ids.push(m.content_id); });
    Promise.all(ids.slice(0, 6).map(function (id) { return api('/api/variations?content_id=' + id); }))
      .then(function (parts) {
        var items = [];
        parts.forEach(function (p) { if (p.code === 0) items = items.concat(p.data || []); });
        vbox.innerHTML = items.length ? '<h3>针对错题的变式训练</h3>' + items.map(function (v) {
          return '<div class="extra-row"><b>' + esc(v.stem) + '</b><div>' + esc(v.answer) +
            '</div><small>' + esc(v.target) + '</small></div>';
        }).join('') : '<div class="extra-empty">教师尚未为这些演示配置变式训练。</div>';
      });
  }

  // ---------- 学习工具数据回流 ----------
  function row(html) { return '<div class="extra-row">' + html + '</div>'; }
  async function renderExtras() {
    var ids = ['extraFormulas', 'extraNotes', 'extraMastery', 'extraLogs'];
    ids.forEach(function (id) { var el = $(id); if (el) el.innerHTML = '<span class="extra-empty">加载中…</span>'; });
    try {
      var f = await api(window.Visitor.withVisitor('/api/learning/formula-bookmarks'));
      var p = await api(window.Visitor.withVisitor('/api/learning/progress'));
      var cids = p.code === 0 ? (p.data || []).map(function (x) { return x.content_id; }) : [];
      var notes = [], mastery = [], logs = [];
      await Promise.all(cids.map(async function (cid) {
        var [n, m, l] = await Promise.all([
          api(window.Visitor.withVisitor('/api/learning/step-notes') + '&content_id=' + cid),
          api(window.Visitor.withVisitor('/api/learning/mastery') + '&content_id=' + cid),
          api(window.Visitor.withVisitor('/api/learning/experiment-logs') + '&content_id=' + cid)
        ]);
        if (n.code === 0) (n.data || []).forEach(function (x) { notes.push(Object.assign({}, x, { content_id: cid })); });
        if (m.code === 0) (m.data || []).forEach(function (x) { mastery.push(Object.assign({}, x, { content_id: cid })); });
        if (l.code === 0) (l.data || []).forEach(function (x) { logs.push(Object.assign({}, x, { content_id: cid })); });
      }));
      var fl = f.code === 0 ? (f.data || []) : [];
      $('extraFormulas').innerHTML = fl.length
        ? fl.map(function (x) { return row(esc(x.name) + ' <code>' + esc(x.expression || '') + '</code>'); }).join('')
        : '<span class="extra-empty">暂无公式收藏</span>';
      $('extraNotes').innerHTML = notes.length
        ? notes.map(function (x) { return row('<b>' + esc(titleOf(x.content_id)) + ' · 步骤 ' + (Number(x.step_index) + 1) + '</b><br>' + esc(x.body)); }).join('')
        : '<span class="extra-empty">暂无步骤批注</span>';
      var levels = ['需巩固', '基本掌握', '已掌握'];
      $('extraMastery').innerHTML = mastery.length
        ? mastery.map(function (x) { return row(esc(titleOf(x.content_id)) + ' · 步骤 ' + (Number(x.step_index) + 1) + '：<b>' + (levels[Number(x.level) - 1] || x.level) + '</b>'); }).join('')
        : '<span class="extra-empty">暂无掌握度自评</span>';
      $('extraLogs').innerHTML = logs.length
        ? logs.map(function (x) { return row('<b>' + esc(x.title || '实验记录') + '</b> · ' + esc(titleOf(x.content_id)) + '<br>' +
            ((x.rows || []).slice(0, 3).map(function (r) { return esc(JSON.stringify(r)); }).join('<br>') || '无数据')); }).join('')
        : '<span class="extra-empty">暂无实验记录</span>';
    } catch (e) {
      ids.forEach(function (id) { var el = $(id); if (el) el.innerHTML = '<span class="extra-empty">加载失败：' + esc(e.message) + '</span>'; });
    }
  }

  // ---------- 新建笔记 ----------
  async function initNoteCreate() {
    var form = $('noteCreateForm'); if (!form) return;
    var sel = $('noteContent');
    try {
      // 统一使用服务端允许的分页上限，避免 500 被静默截断
      var r = await api('/api/contents?pageSize=' + window.Visitor.API_LIST_PAGE_SIZE);
      if (r.code === 0) {
        var list = (r.data && r.data.list) || [];
        sel.innerHTML = list.map(function (c) {
          return '<option value="' + c.id + '">' + esc(c.title) + '</option>';
        }).join('');
        if (!list.length) sel.innerHTML = '<option value="">暂无可选演示</option>';
      }
    } catch (e) { sel.innerHTML = '<option value="">演示列表加载失败</option>'; }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var status = $('noteCreateStatus');
      var btn = form.querySelector('button[type="submit"]');
      var cid = Number(sel.value), body = $('noteBody').value.trim();
      if (!cid || !body) { status.textContent = '请选择演示并填写笔记内容'; status.hidden = false; return; }
      btn.disabled = true; btn.textContent = '保存中…'; status.hidden = true;
      try {
        var res = await api('/api/learning/notes', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitor_id: vid, content_id: cid, body: body })
        });
        status.textContent = res.code === 0 ? '笔记已保存' : (res.message || '保存失败，请重试');
        status.hidden = false;
        if (res.code === 0) { $('noteBody').value = ''; renderNotes(); refreshStats(); }
      } catch (err) {
        status.textContent = '网络错误，请重试'; status.hidden = false;
      } finally { btn.disabled = false; btn.textContent = '保存笔记'; }
    });
  }

  // ---------- Tab 与统计 ----------
  async function refreshStats() {
    var r = await api(window.Visitor.withVisitor('/api/learning/summary'));
    if (r.code !== 0) return;
    $('statLearned').textContent = r.data.learned;
    $('statFav').textContent = r.data.favorites;
    $('statNote').textContent = r.data.notes;
    var pr = await api(window.Visitor.withVisitor('/api/learning/progress'));
    if (pr.code === 0) $('statProgress').textContent = pr.data.length;
  }

  var renderers = { progress: renderProgress, favorites: renderFavorites, notes: renderNotes,
    answers: renderAnswers, mistakes: renderMistakes, extras: renderExtras };
  function switchTab(name) {
    document.querySelectorAll('.ptab').forEach(function (b) {
      var active = b.getAttribute('data-tab') === name;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(function (p) { p.hidden = p.id !== ('panel-' + name); });
    if (renderers[name]) renderers[name]();
  }

  function roleLabel(role) {
    return role === 'admin' ? '管理员' : role === 'teacher' ? '教师' : '学生';
  }
  function renderAccount() {
    var box = $('accountBar');
    if (!box) return;
    var user = null;
    try { user = JSON.parse(localStorage.getItem('cms_user') || 'null'); } catch (_) { /* 忽略损坏缓存 */ }
    var sideTeacher = $('psideHeadteacher');
    var sideAdmin = $('psideAdmin');
    if (sideTeacher) sideTeacher.hidden = true;
    if (sideAdmin) sideAdmin.hidden = true;
    if (!user) {
      box.innerHTML = '<div class="account-main"><span class="account-avatar">访</span>' +
        '<div><b>访客模式</b><span>当前学习数据保存在本机，登录后可跨设备继续使用。</span></div></div>' +
        '<div class="account-actions"><a href="/login">登录</a><a href="/register">注册</a></div>';
      return;
    }
    var initial = String(user.display_name || user.username || 'U').slice(0, 1);
    var canManage = user.role === 'admin' || user.role === 'teacher';
    var classLink = canManage ? '<a class="account-admin" href="/headteacher">班主任工作台</a>' : '';
    var adminLink = user.role === 'admin' ? '<a class="account-admin" href="/admin">进入管理后台 →</a>' : '';
    if (sideTeacher) sideTeacher.hidden = !canManage;
    if (sideAdmin) sideAdmin.hidden = user.role !== 'admin';
    box.innerHTML = '<div class="account-main"><span class="account-avatar">' + esc(initial) + '</span>' +
      '<div><b>' + esc(user.display_name || user.username) + '</b><span>@' + esc(user.username) +
      ' · ' + roleLabel(user.role) + '</span></div></div>' +
      '<div class="account-actions">' + classLink + adminLink + '<button type="button" id="userLogout">退出登录</button></div>';
    $('userLogout').addEventListener('click', function () {
      try {
        localStorage.removeItem('cms_user_token');
        localStorage.removeItem('cms_admin_token');
        localStorage.removeItem('cms_user');
      } catch (_) { /* 忽略 */ }
      location.href = '/login';
    });
  }

  // 侧边导航：窄屏抽屉开关（学生 / 教师后台与管理后台一致）
  function initSideNav() {
    var toggle = $('profileSideToggle');
    var side = $('profileSidebar');
    var backdrop = $('profileSideBackdrop');
    if (!toggle || !side) return;
    function setOpen(open) {
      document.body.classList.toggle('profile-side-open', open);
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggle.setAttribute('aria-label', open ? '收起用户后台导航' : '打开用户后台导航');
      if (backdrop) backdrop.hidden = !open;
    }
    toggle.addEventListener('click', function () {
      setOpen(!document.body.classList.contains('profile-side-open'));
    });
    if (backdrop) backdrop.addEventListener('click', function () { setOpen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('profile-side-open')) setOpen(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 1024) setOpen(false);
    });
    side.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('.ptab') : null;
      if (btn && window.innerWidth <= 1024) setOpen(false);
    });
  }

  async function init() {
    renderAccount();
    initSideNav();
    document.querySelectorAll('.ptab').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-tab')); });
    });
    await loadTitles();
    renderWeekly();
    initNoteCreate();
    refreshStats();
    switchTab('progress');
  }
  init();
})();
