/*
 * headteacher-extra.js — 班主任工作台 · 个人云工作区 / 站点兼容 / 自定义 / 手动排座 / 导入中心
 * 依赖 headteacher.html 主脚本暴露的 window.__HT_INTERNAL__ 桥接对象。
 * 数据隔离：每位登录用户只读写 /api/headteacher/workspace 中属于自己的那一份记录。
 */
(function () {
  'use strict';

  var mainInit = null;
  var state = {
    user: null, ws: null, started: false, booted: false,
    saveTimer: null, saving: false, dirty: false, lastSaved: '',
    seatReady: false
  };

  function $(id) { return document.getElementById(id); }
  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function nowTime() {
    var d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  function B() { return window.__HT_INTERNAL__ || null; }
  function toast(msg) { try { var b = B(); if (b && b.toast) { b.toast(msg); return; } } catch (e) {} }
  function clampNum(v, lo, hi, def) { v = Number(v); if (isNaN(v)) v = def; return Math.max(lo, Math.min(hi, v)); }

  /* ============================================================
     1. 认证与工作区云同步
     ============================================================ */
  function getToken() {
    try { return localStorage.getItem('cms_user_token') || localStorage.getItem('cms_admin_token') || ''; } catch (e) { return ''; }
  }
  function clearTokens() {
    try { localStorage.removeItem('cms_user_token'); localStorage.removeItem('cms_admin_token'); localStorage.removeItem('cms_user'); } catch (e) {}
  }
  function api(path, opt) {
    opt = opt || {};
    var headers = Object.assign({}, opt.headers || {});
    var tk = getToken();
    if (tk) headers['Authorization'] = 'Bearer ' + tk;
    if (opt.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
    return fetch(path, {
      method: opt.method || 'GET',
      headers: headers,
      keepalive: !!opt.keepalive,
      body: opt.body ? (typeof opt.body === 'string' ? opt.body : JSON.stringify(opt.body)) : undefined
    }).then(function (r) {
      return r.json().catch(function () { return { code: -1, message: '服务器返回异常（HTTP ' + r.status + '）' }; }).then(function (j) {
        if (r.status === 401 || (j && j.code === 3001)) {
          var err = new Error((j && j.message) || '未登录或登录已过期');
          err.unauthorized = true;
          throw err;
        }
        return j;
      });
    });
  }

  function showGate(msg) {
    hideBoot(); hideOnboard();
    var g = $('htGate'); if (g) g.classList.add('show');
    var m = $('htGateMsg');
    if (m) m.textContent = msg || '登录成功后会自动回到本页并加载你的工作区。';
    var gb = $('htGate'); if (gb) gb.style.display = 'flex';
  }
  function hideGate() { var g = $('htGate'); if (g) g.classList.remove('show'); }
  function showBoot(msg) {
    hideGate(); hideOnboard();
    var b = $('htBoot'); if (b) b.classList.add('show');
    var m = $('htBootMsg'); if (m && msg) m.textContent = msg;
  }
  function hideBoot() { var b = $('htBoot'); if (b) b.classList.remove('show'); }
  function showOnboard() {
    hideGate(); hideBoot();
    var o = $('htOnboard'); if (!o) return;
    var b = B();
    if (b && state.user) {
      var tn = $('obTeacher');
      if (tn && !tn.value) tn.value = state.user.display_name || '';
    }
    var legacy = readLegacy();
    var lm = $('obLegacyMode');
    if (lm) lm.style.display = legacy ? '' : 'none';
    o.classList.add('show');
  }
  function hideOnboard() { var o = $('htOnboard'); if (o) o.classList.remove('show'); }

  function readLegacy() {
    try {
      var raw = localStorage.getItem('qcgz20_v1');
      if (!raw) return null;
      var o = JSON.parse(raw);
      if (o && o.data && Array.isArray(o.data['学生'])) return o;
    } catch (e) {}
    return null;
  }

  function logout() {
    try { fetch('/api/auth/logout', { method: 'POST', headers: getToken() ? { Authorization: 'Bearer ' + getToken() } : {} }); } catch (e) {}
    clearTokens();
    try { sessionStorage.removeItem('ht_open_import'); } catch (e) {}
    location.href = '/login?next=/headteacher';
  }

  /* ============================================================
     2. 主题（与站点 site-theme 同步）
     ============================================================ */
  function currentTheme() {
    var t = document.documentElement.getAttribute('data-theme');
    return t === 'dark' ? 'dark' : 'light';
  }
  function applyTheme(t) {
    t = t === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('site-theme', t); } catch (e) {}
    var lbl = $('themeLbl'); if (lbl) lbl.textContent = t === 'dark' ? '亮色' : '暗色';
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === 'dark' ? '#0a120e' : '#147A4E';
  }
  function toggleTheme() { applyTheme(currentTheme() === 'dark' ? 'light' : 'dark'); }

  /* ============================================================
     3. 启动流程：登录校验 → 载入 / 创建个人工作区
     ============================================================ */
  bindOnboard();

  window.__HT_START__ = function (init) {
    mainInit = init;
    startFlow();
  };

  function startFlow() {
    applyTheme(currentTheme());
    var tk = getToken();
    if (!tk) { showGate(); return; }
    showBoot('正在验证登录状态…');
    api('/api/auth/me').then(function (me) {
      if (!me || me.code !== 0) {
        clearTokens(); showGate('登录状态已失效，请重新登录。'); return null;
      }
      state.user = me.data;
      showBoot('正在加载你的个人工作区…');
      return api('/api/headteacher/workspace').then(function (res) {
        if (!res || res.code !== 0) throw new Error((res && res.message) || '工作区加载失败');
        if (res.data && res.data.exists && res.data.workspace) {
          openWorkspace(res.data.workspace);
        } else {
          hideBoot(); showOnboard();
        }
      });
    }).catch(function (e) {
      hideBoot();
      if (e && e.unauthorized) { clearTokens(); showGate('登录状态已失效，请重新登录。'); }
      else showGate('加载失败：' + ((e && e.message) || '网络异常') + '。请检查网络后刷新重试。');
    });
  }

  function openWorkspace(ws) {
    var b = B();
    if (!b) { hideBoot(); showGate('页面资源尚未加载完成，请刷新重试。'); return; }
    if (state.started) return;
    state.started = true;
    state.ws = ws;
    ws.profile = ws.profile || {};
    state.user = state.user || window.__HT_USER__ || {};
    window.__HT_WS__ = ws;
    window.__HT_USER__ = state.user;
    window.__HT_CACHE_KEY__ = 'ht_cache_u' + (state.user.id || '0');
    window.__HT_GOLDEN__ = ws.seed_sample ? (window.__GOLDEN__ || {}) : {};
    if (!ws.seed_sample) {
      // 关键：新个人工作区不继承示例数据种子（住校表 / 值日表 / 示例座位表）
      window.__LIVING__ = [];
      window.__DUTY__ = null;
      window.__SEAT__ = null;
    }
    window.__HT_PERSIST__ = scheduleSave;
    window.__HT_PUSH_PROFILE__ = function (p) { ws.profile = Object.assign({}, p); };
    window.__HT_AFTER_INIT__ = afterInit;
    window.__HT_PAGE_CFG__ = pageCfg;
    hideBoot(); hideGate(); hideOnboard();
    installRenderHooks();
    mainInit();
  }

  function pageCfg(id) {
    var b = B();
    var st = b ? b.state : null;
    var ui = (st && st.tpl && st.tpl['界面设置']) || {};
    var p = (ui.pages || {})[id] || {};
    return {
      name: p.name || '',
      title: p.title || '',
      subtitle: p.subtitle || '',
      hidden: !!p.hidden && id !== 'set' && id !== 'home'
    };
  }

  /* 保存：本地缓存 + 防抖写入个人工作区 */
  function scheduleSave(immediate) {
    if (!state.ws || !state.user) return;
    state.dirty = true;
    setSaveState('saving', '保存中…');
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(function () { flushSave(false); }, immediate ? 120 : 900);
  }
  function buildPayload() {
    var b = B(); var st = b.state;
    return { version: 1, data: st.data, tpl: st.tpl, savedAt: new Date().toISOString() };
  }
  function flushSave(keepalive) {
    if (!state.ws || !state.user) return Promise.resolve();
    if (state.saving && !keepalive) { // 正在保存时再排队一次
      clearTimeout(state.saveTimer);
      state.saveTimer = setTimeout(function () { flushSave(false); }, 500);
      return Promise.resolve();
    }
    state.dirty = false; state.saving = true;
    var body;
    try { body = { profile: state.ws.profile || {}, seed_sample: !!state.ws.seed_sample, payload: buildPayload() }; }
    catch (e) { state.saving = false; setSaveState('err', '保存失败'); return Promise.resolve(); }
    return api('/api/headteacher/workspace', { method: 'PUT', body: body, keepalive: !!keepalive }).then(function (r) {
      state.saving = false;
      if (r && r.code === 0 && r.data && r.data.workspace) {
        state.ws.revision = r.data.workspace.revision;
        state.ws.updated_at = r.data.workspace.updated_at;
        state.lastSaved = nowTime();
        setSaveState('ok', '已保存 ' + state.lastSaved);
      } else {
        state.dirty = true; setSaveState('err', '保存失败，点击重试');
      }
    }).catch(function () {
      state.saving = false; state.dirty = true; setSaveState('err', '保存失败，点击重试');
    });
  }
  function setSaveState(kind, text) {
    var el = $('htSaveState'); if (!el) return;
    el.hidden = false;
    el.className = 'ht-save' + (kind === 'saving' ? ' saving' : kind === 'err' ? ' err' : '');
    el.textContent = text;
    if (kind === 'err') { el.onclick = function () { flushSave(false); }; el.title = '点击重试保存'; }
    else { el.onclick = null; el.title = '数据保存在你的个人云工作区'; }
  }

  /* ============================================================
     4. 顶栏 / 初始化后事件
     ============================================================ */
  function afterInit() {
    var b = B();
    // 身份信息与品牌
    if (b && b.syncIdentity) b.syncIdentity();
    // 用户信息
    var u = state.user || {};
    var dn = u.display_name || u.username || '老师';
    var av = $('htAvatar'), un = $('htUserName'), ub = $('htUser');
    if (av) av.textContent = String(dn).slice(0, 1);
    if (un) un.textContent = dn;
    if (ub) ub.hidden = false;
    if ($('htLogout')) $('htLogout').onclick = logout;
    if ($('btnTheme')) $('btnTheme').onclick = toggleTheme;
    if ($('btnImportCenter')) $('btnImportCenter').onclick = function () { openImportCenter('stu'); };
    var lbl = $('themeLbl'); if (lbl) lbl.textContent = currentTheme() === 'dark' ? '亮色' : '暗色';

    // 保存状态
    var sv = $('htSaveState'); if (sv) { sv.hidden = false; sv.textContent = '已同步'; }
    setSaveState('ok', '已保存 ' + nowTime());

    // 离开页面前尽量把未保存改动写回
    window.addEventListener('pagehide', function () { if (state.dirty && state.ws) flushSave(true); });
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden' && state.dirty) flushSave(true); });

    bindOnboard();
    bindImportCenter();
    bindLayoutModalDelegates();

    var openImport = false;
    try { openImport = sessionStorage.getItem('ht_open_import') === '1'; sessionStorage.removeItem('ht_open_import'); } catch (e) {}
    if (openImport) setTimeout(function () { openImportCenter('stu'); }, 350);
  }

  /* ============================================================
     5. 首次创建引导
     ============================================================ */
  function bindOnboard() {
    if (bindOnboard.done) return; bindOnboard.done = true;
    var modes = qsa('#obModes .ht-mode');
    modes.forEach(function (m) {
      m.addEventListener('click', function () {
        modes.forEach(function (x) { x.classList.remove('on'); });
        m.classList.add('on');
      });
    });
    if ($('obSubmit')) $('obSubmit').onclick = submitOnboard;
    if ($('obLogout')) $('obLogout').onclick = logout;
  }

  function submitOnboard() {
    var errEl = $('obError'); if (errEl) errEl.textContent = '';
    var profile = {
      workbench_name: ($('obName').value || '').trim() || '班主任工作台',
      school: ($('obSchool').value || '').trim(),
      class_name: ($('obClass').value || '').trim(),
      teacher_name: ($('obTeacher').value || '').trim()
    };
    var subject = $('obSubject').value || '物理';
    var combo = $('obCombo').value || '物化生';
    var mode = (document.querySelector('input[name="obMode"]:checked') || {}).value || 'blank';
    var b = B(); if (!b) return;
    var body = { profile: profile, seed_sample: false, payload: null };
    try {
      if (mode === 'sample') {
        var sd = JSON.parse(JSON.stringify(window.__CLASS_DATA__ || {}));
        sd['学校'] = profile.school || sd['学校'] || '';
        sd['班级'] = profile.class_name || sd['班级'] || '';
        sd['班主任学科'] = subject;
        sd['选科组合'] = combo;
        body.seed_sample = true;
        body.payload = { version: 1, data: sd };
      } else if (mode === 'legacy') {
        var lg = readLegacy();
        if (!lg) { mode = 'blank'; }
        else {
          if (profile.school) lg.data['学校'] = profile.school;
          if (profile.class_name) lg.data['班级'] = profile.class_name;
          lg.data['班主任学科'] = subject; lg.data['选科组合'] = combo;
          body.payload = { version: 1, data: lg.data, tpl: lg.tpl || b.blankTpl() };
        }
      }
      if (!body.payload) {
        body.payload = {
          version: 1,
          data: b.blankData({ school: profile.school, className: profile.class_name, subject: subject, combo: combo }),
          tpl: b.blankTpl()
        };
      }
    } catch (e) {
      if (errEl) errEl.textContent = '创建失败：' + (e.message || '数据构造异常');
      return;
    }
    var btn = $('obSubmit');
    btn.disabled = true; btn.textContent = '正在创建…';
    api('/api/headteacher/workspace', { method: 'PUT', body: body }).then(function (r) {
      if (!r || r.code !== 0) throw new Error((r && r.message) || '创建失败');
      try { if (mode === 'import') sessionStorage.setItem('ht_open_import', '1'); } catch (e) {}
      location.reload();
    }).catch(function (e) {
      btn.disabled = false; btn.textContent = '创建并进入工作台';
      if (errEl) errEl.textContent = (e && e.message) || '创建失败，请检查网络后重试';
    });
  }

  /* ============================================================
     6. 渲染钩子：页面标题自定义 + 设置页扩展 + 排座位替换
     ============================================================ */
  function installRenderHooks() {
    var R = window.__RENDER__;
    if (!R || R.__htHooked) return;
    // 用全新的排座位编辑器替换旧版三层视图
    R.seat = renderSeatPage;
    Object.keys(R).forEach(function (k) {
      if (typeof R[k] !== 'function') return;
      var orig = R[k];
      R[k] = function () {
        var out = orig.apply(this, arguments);
        try { decoratePage(k); } catch (e) { if (window.console) console.error(e); }
        return out;
      };
    });
    R.__htHooked = true;
  }

  function decoratePage(k) {
    var host = document.getElementById('p-' + k);
    if (!host) return;
    if (k === 'set') mountSettingsUI(host);
    if (k === 'check') renderCloudCheck(host);
    if (k === 'score') mountScoreRankUI(host);
    var cfg = pageCfg(k);
    var h2 = host.querySelector('.page-title h2');
    if (h2 && cfg.title) h2.textContent = cfg.title;
    var sub = host.querySelector('.page-title .sub');
    if (sub && cfg.subtitle) sub.textContent = cfg.subtitle;
  }

  /* ============================================================
     7. 系统设置：工作台个性化 + 页面管理
     ============================================================ */
  function mountSettingsUI(host) {
    if (!host || host.querySelector('#htSetIdentity')) return;
    var b = B(), st = b.state, ws = state.ws || {};
    var pf = ws.profile || {};
    var data = st.data || {};
    var ui = st.tpl['界面设置'] = st.tpl['界面设置'] || {};
    var pages = ui.pages = ui.pages || {};
    var u = state.user || {};

    // 修正设置页原来的“本机浏览器 / 不上传服务器”说明文案
    var subEl = host.querySelector('.page-title .sub');
    if (subEl && !pageCfg('set').subtitle) subEl.textContent = '划线标准按「考试 × 学科」设置 · 数据保存在你的个人云工作区（仅本人可见）';
    qsa('.note', host).forEach(function (n) {
      var t = n.textContent || '';
      if (t.indexOf('不上传任何服务器') >= 0 || t.indexOf('纯本地单文件应用') >= 0) {
        n.innerHTML = '<b>隐私与同步：</b>工作台数据保存在你的个人账号工作区（仅本人可见，与其他用户完全隔离），换设备登录可继续使用；可随时在「导入 → 整包备份」中导出完整 JSON 备份。';
      }
    });

    var subjects = ['物理', '语文', '数学', '英语', '化学', '生物', '政治', '历史', '地理', '其他'];
    var combos = ['物化生', '物化地', '物化政', '物生政', '史政地', '其他', '未分科'];
    function opts(list, cur) { return list.map(function (x) { return '<option' + (x === cur ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join(''); }

    var idHtml =
      '<div class="card" id="htSetIdentity"><div class="card-h"><h3>工作台个性化</h3>' +
      '<span class="tag">修改后立即更新顶栏、标题与页面显示</span></div>' +
      '<div class="ht-set-grid">' +
      '<div><label for="htSetName">工作台名称</label><input type="text" id="htSetName" maxlength="30" value="' + esc(pf.workbench_name || '班主任工作台') + '"></div>' +
      '<div><label for="htSetTeacher">班主任姓名</label><input type="text" id="htSetTeacher" maxlength="20" value="' + esc(pf.teacher_name || '') + '"></div>' +
      '<div><label for="htSetSchool">学校名称</label><input type="text" id="htSetSchool" maxlength="30" value="' + esc(pf.school || '') + '"></div>' +
      '<div><label for="htSetClass">班级名称</label><input type="text" id="htSetClass" maxlength="30" value="' + esc(pf.class_name || '') + '"></div>' +
      '<div><label for="htSetSubject">任教学科</label><select id="htSetSubject">' + opts(subjects, data['班主任学科'] || pf.subject || '物理') + '</select></div>' +
      '<div><label for="htSetCombo">选科组合</label><select id="htSetCombo">' + opts(combos, data['选科组合'] || pf.combo || '物化生') + '</select></div>' +
      '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">' +
      '<button class="btn" id="htSetSave" type="button">保存个性化设置</button>' +
      '<span class="muted" style="font-size:12px">当前账号：' + esc(u.display_name || u.username || '') + '（' + esc(u.role === 'teacher' ? '教师' : u.role === 'admin' ? '管理员' : '学生') + '）</span>' +
      '</div>' +
      '<div class="note" style="margin-top:10px">学生姓名可在「学生管理」中逐个修改或批量导入；页面名称与标题在下方「页面管理」中自定义。</div></div>';

    // 页面管理
    var rows = '';
    var group = '';
    (b.NAV || []).forEach(function (it) {
      if (it.g) { group = it.g; return; }
      var cfg = pages[it.id] || {};
      var locked = it.id === 'home' || it.id === 'set';
      rows += '<div class="ht-page-row' + (cfg.hidden ? ' hiddenrow' : '') + '" data-pgrow="' + esc(it.id) + '">' +
        '<div class="name">' + esc(it.t) + '<small>' + esc(group) + ' · ' + esc(it.id) + '</small></div>' +
        '<input type="text" data-pg-name="' + esc(it.id) + '" maxlength="16" placeholder="导航名（默认：' + esc(it.t) + '）" value="' + esc(cfg.name || '') + '">' +
        '<input type="text" data-pg-title="' + esc(it.id) + '" maxlength="20" placeholder="页面标题（留空用默认）" value="' + esc(cfg.title || '') + '">' +
        '<label class="sw" title="' + (locked ? '首页与系统设置不可隐藏' : '取消勾选后从左侧导航隐藏该页') + '"><input type="checkbox" data-pg-show="' + esc(it.id) + '"' + (!cfg.hidden || locked ? ' checked' : '') + (locked ? ' disabled' : '') + '>显示</label>' +
        '</div>';
    });
    var pgHtml =
      '<div class="card" id="htSetPages"><div class="card-h"><h3>页面管理（每个页面独立自定义）</h3>' +
      '<span class="tag">显示 / 隐藏 · 导航名 · 页面标题</span></div>' +
      '<div class="ht-pages">' + rows + '</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px">' +
      '<button class="btn" id="htPagesSave" type="button">保存页面设置</button>' +
      '<button class="btn gray" id="htPagesReset" type="button">全部恢复默认</button>' +
      '</div><div class="note" style="margin-top:10px">隐藏的页面只是从导航中收起，数据仍保留；需要时可随时重新勾选显示。首页与系统设置固定显示，避免误隐藏后无法恢复。</div></div>';

    var pt = host.querySelector('.page-title');
    if (pt) pt.insertAdjacentHTML('afterend', idHtml); else host.insertAdjacentHTML('afterbegin', idHtml);
    host.insertAdjacentHTML('beforeend', pgHtml);

    // —— 身份保存 ——
    if ($('htSetSave')) $('htSetSave').onclick = function () {
      var name = ($('htSetName').value || '').trim() || '班主任工作台';
      var patch = {
        workbench_name: name,
        school: ($('htSetSchool').value || '').trim(),
        class_name: ($('htSetClass').value || '').trim(),
        teacher_name: ($('htSetTeacher').value || '').trim(),
        subject: $('htSetSubject').value,
        combo: $('htSetCombo').value
      };
      if (b.applyIdentity) b.applyIdentity(patch);
      if (b.state && b.state.data) { b.state.data['班主任学科'] = patch.subject; b.state.data['选科组合'] = patch.combo; }
      b.ensureSettings && b.ensureSettings();
      b.saveTpl();
      b.renderNav();
      try { b.runCheck(); } catch (e) {}
      toast('工作台个性化已保存');
    };

    // —— 页面配置保存 ——
    if ($('htPagesSave')) $('htPagesSave').onclick = function () {
      var next = {};
      var hiddenNow = false;
      (b.NAV || []).forEach(function (it) {
        if (it.g) return;
        var row = host.querySelector('[data-pgrow="' + it.id + '"]');
        if (!row) return;
        var name = (row.querySelector('[data-pg-name]').value || '').trim();
        var title = (row.querySelector('[data-pg-title]').value || '').trim();
        var showEl = row.querySelector('[data-pg-show]');
        var hidden = !(showEl && showEl.checked) && it.id !== 'home' && it.id !== 'set';
        var cfg = {};
        if (name && name !== it.t) cfg.name = name;
        if (title) cfg.title = title;
        if (hidden) cfg.hidden = true;
        if (Object.keys(cfg).length) next[it.id] = cfg;
        if (hidden && b.state.page === it.id) hiddenNow = true;
      });
      ui.pages = next;
      b.saveTpl();
      b.renderNav();
      if (hiddenNow) b.go('home'); else b.go(b.state.page);
      toast('页面设置已保存');
    };
    if ($('htPagesReset')) $('htPagesReset').onclick = function () {
      ui.pages = {};
      b.saveTpl();
      b.renderNav();
      b.go('set');
      toast('已恢复全部页面默认名称与显示');
    };
  }

  /* 云端个人工作区版「数据校验」：只针对本人数据做通用体检，不再显示示例数据的黄金值比对 */
  function renderCloudCheck(host) {
    var b = B(); if (!b) return;
    var st = b.state;
    var students = b.students() || [];
    var issues = [];
    var seen = {}, dups = [];
    students.forEach(function (s) {
      var nm = String(s['姓名'] || '').trim();
      if (!nm) issues.push({ lv: 'bad', tx: '名册中存在空姓名学生' });
      if (nm && seen[nm]) dups.push(nm);
      seen[nm] = 1;
    });
    if (dups.length) issues.push({ lv: 'bad', tx: '名册姓名重复：' + dups.join('、') });
    var exams = b.getEXAMS() || [];
    var labels = b.getEXAM_LABEL() || {};
    var examRows = exams.map(function (e) {
      var n = 0;
      students.forEach(function (s) { var ev = (s['考试'] || {})[e]; if (totalOf(ev) !== null) n++; });
      return { e: e, label: labels[e] || e, n: n };
    });
    if (students.length && exams.length && examRows.every(function (r) { return r.n === 0; })) {
      issues.push({ lv: 'warn', tx: '还没有导入任何成绩：可在「导入 → 成绩」粘贴 Excel 成绩表' });
    }
    var t = ensureSeatTable();
    var iss = seatIssuesOf(t);
    iss.list.forEach(function (x) { issues.push({ lv: x.bad ? 'bad' : 'warn', tx: x.text }); });
    if (students.length && iss.unseated.length) {
      issues.push({ lv: 'warn', tx: '名册中还有 ' + iss.unseated.length + ' 人未排座：' + iss.unseated.slice(0, 8).join('、') + (iss.unseated.length > 8 ? ' 等' : '') });
    }
    var tpl = st.tpl || {};
    function checkNames(arr, label) {
      var bad = [];
      (arr || []).forEach(function (r) {
        var nm = r && r['姓名'];
        if (nm && String(nm).indexOf('模板') < 0 && students.length && !seen[nm]) bad.push(nm);
      });
      if (bad.length) issues.push({ lv: 'warn', tx: label + '中有 ' + bad.length + ' 条记录的学生不在当前名册：' + bad.slice(0, 5).join('、') });
    }
    checkNames(tpl['请假'], '请假'); checkNames(tpl['谈话'], '谈话记录'); checkNames(tpl['违纪明细'], '违纪记录'); checkNames(tpl['家校'], '家校沟通');
    if (!students.length) issues.unshift({ lv: 'info', tx: '当前工作区还没有学生：点右上角「导入」粘贴名单即可开始' });
    var badN = issues.filter(function (x) { return x.lv === 'bad'; }).length;
    var warnN = issues.filter(function (x) { return x.lv === 'warn'; }).length;
    var lastExam = examRows.length ? examRows[examRows.length - 1] : { n: 0, label: '未设置考试' };
    var html = '<div class="page-title"><h2>数据校验</h2><span class="sub">名册 / 成绩 / 座位 / 台账的自动体检 · 仅校验你自己的工作区数据</span></div>' +
      '<div class="grid g4" style="margin-bottom:12px">' +
      '<div class="stat blue"><div class="lbl">名册人数</div><div class="val">' + students.length + '<small> 人</small></div><div class="ft">' + (students.length ? '姓名唯一、无空值' : '尚未导入') + '</div></div>' +
      '<div class="stat teal"><div class="lbl">有成绩人数</div><div class="val">' + lastExam.n + '<small> 人</small></div><div class="ft">' + esc(lastExam.label) + '</div></div>' +
      '<div class="stat purple"><div class="lbl">已排座位</div><div class="val">' + t['座位'].length + '<small> 个</small></div><div class="ft">布局 ' + t['布局']['行数'] + ' × ' + t['布局']['列数'] + '</div></div>' +
      '<div class="stat ' + (badN ? 'red' : 'green') + '"><div class="lbl">待处理问题</div><div class="val">' + badN + '<small> 项</small></div><div class="ft">提醒 ' + warnN + ' 项</div></div>' +
      '</div>' +
      '<div class="card"><div class="card-h"><h3>体检明细</h3><span class="tag">' + issues.length + ' 条提示</span><span class="sp"></span><button class="btn sm" id="htCheckRerun" type="button">重新校验</button></div>' +
      (examRows.length ? '<div class="chips" style="margin-bottom:10px">' + examRows.map(function (r) { return '<span class="chip">' + esc(r.label) + '：' + r.n + ' 人有成绩</span>'; }).join('') + '</div>' : '') +
      (issues.length ? '<div class="seatx-issues" style="font-size:13px">' + issues.map(function (x) { return '<div' + (x.lv === 'bad' ? ' class="bad"' : '') + '>· ' + esc(x.tx) + '</div>'; }).join('') + '</div>'
        : '<div class="empty-state"><div class="t">全部通过，没有发现问题</div><div class="s">名册、成绩、座位与台账数据保持一致。</div></div>') +
      '<div class="note" style="margin-top:10px">校验只针对你当前工作区的数据，不会上传或与他人比较。成绩口径：计算总分 = 赋分总分 ?? 原始总分；缺考按空值处理，不计入均分。</div></div>';
    host.innerHTML = html;
    if ($('htCheckRerun')) $('htCheckRerun').onclick = function () {
      try { b.ensureProfiles(); b.ensureDuty(); b.ensureDorm(); b.ensureCouncil(); b.ensureConflict(); b.ensureLeave(); } catch (e) {}
      renderCloudCheck(host); toast('已重新校验');
    };
  }

  /* ============================================================
     7.5 成绩分析 · 排名分析（导入名次 + 历史名次进退趋势）
     ============================================================ */
  var RANK_SUBJECTS = ['总分', '语文', '数学', '英语', '物理', '化学', '生物'];
  var rankUi = { subject: '总分', type: '班次', filter: 'all', picked: false };
  function f1Local(v) { return (Math.round(v * 10) / 10).toFixed(1); }
  function rankField(subject, type) {
    subject = subject || '总分';
    return subject === '总分' ? type : subject + type;
  }
  function rankOf(s, exam, type, subject) {
    var ev = (s && s['考试'] && s['考试'][exam]) || {};
    var v = ev[rankField(subject, type)];
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return (isNaN(n) || n < 1) ? null : n;
  }
  function rankTypeLabel(t) { return t === '校次' ? '年级名次' : '班级名次'; }
  function rankDimLabel(subject, type) { return (subject && subject !== '总分' ? subject : '总分') + rankTypeLabel(type); }
  function rankDeltaBadge(change) {
    if (change === null || change === undefined) return '<span class="rk-badge none">新录入</span>';
    if (change > 0) return '<span class="rk-badge up">↑ 上升 ' + change + ' 名</span>';
    if (change < 0) return '<span class="rk-badge down">↓ 下降 ' + Math.abs(change) + ' 名</span>';
    return '<span class="rk-badge same">— 持平</span>';
  }
  function rankSparkline(hist) {
    if (!hist || !hist.length) return '<span class="rk-sub">—</span>';
    var labels = B().getEXAM_LABEL() || {};
    var title = hist.map(function (p) { return (labels[p.e] || p.e) + ' 第' + p.r + '名'; }).join(' → ');
    var W = 96, H = 24, pad = 4;
    var vals = hist.map(function (p) { return p.r; });
    var mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), span = mx - mn;
    function x(i) { return hist.length === 1 ? W / 2 : pad + (W - pad * 2) * i / (hist.length - 1); }
    function y(v) { return (span === 0 || hist.length === 1) ? H / 2 : pad + (H - pad * 2) * (v - mn) / span; }
    var pts = hist.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p.r).toFixed(1); }).join(' ');
    var dots = hist.map(function (p, i) {
      var last = i === hist.length - 1;
      return '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.r).toFixed(1) + '" r="' + (last ? 2.4 : 1.8) + '" fill="' + (last ? '#147A4E' : '#9AB8A6') + '"/>';
    }).join('');
    return '<svg class="rk-spark" width="96" height="24" viewBox="0 0 96 24" role="img" aria-label="' + esc(title) + '"><title>' + esc(title) + '</title>' +
      (hist.length > 1 ? '<polyline points="' + pts + '" fill="none" stroke="#147A4E" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>' : '') + dots + '</svg>';
  }
  function rankRowsFor(exam, type, subject) {
    var b = B();
    var exs = b.getEXAMS() || [], labels = b.getEXAM_LABEL() || {};
    var curIdx = exs.indexOf(exam);
    var students = b.students() || [];
    var rows = students.map(function (s) {
      var hist = [];
      for (var i = 0; i <= curIdx; i++) {
        var r = rankOf(s, exs[i], type, subject);
        if (r !== null) hist.push({ e: exs[i], r: r, i: i });
      }
      var cur = rankOf(s, exam, type, subject);
      var prev = null;
      for (var j = curIdx - 1; j >= 0; j--) {
        var rj = rankOf(s, exs[j], type, subject);
        if (rj !== null) { prev = { e: exs[j], r: rj }; break; }
      }
      var first = hist.length ? hist[0] : null;
      var change = (cur !== null && prev) ? prev.r - cur : null;
      var sinceFirst = (cur !== null && first && first.i < curIdx) ? first.r - cur : null;
      var best = hist.length ? Math.min.apply(null, hist.map(function (x) { return x.r; })) : null;
      return { name: s['姓名'], cur: cur, prev: prev, change: change, sinceFirst: sinceFirst, hist: hist, best: best };
    });
    return { rows: rows, exs: exs, labels: labels, curIdx: curIdx };
  }
  function mountScoreRankUI(host) {
    if (!host || !B()) return;
    var old = host.querySelector('#rankAnalysisCard'); if (old) old.remove();
    var b = B(), st = b.state;
    var exam = st.exam;
    var labels = b.getEXAM_LABEL() || {};
    var examLabel = labels[exam] || exam || '—';
    var subject = RANK_SUBJECTS.indexOf(rankUi.subject) >= 0 ? rankUi.subject : '总分';
    var type = rankUi.type === '校次' ? '校次' : '班次';
    if (!rankUi.picked) {
      var hasC = (b.students() || []).some(function (s) { return rankOf(s, exam, '班次', subject) !== null; });
      var hasS = (b.students() || []).some(function (s) { return rankOf(s, exam, '校次', subject) !== null; });
      if (!hasC && hasS) { type = '校次'; rankUi.type = '校次'; }
      else if (hasC) { type = '班次'; rankUi.type = '班次'; }
    }
    var dimLabel = rankDimLabel(subject, type);
    var data = rankRowsFor(exam, type, subject);
    var rows = data.rows;
    var withCur = rows.filter(function (r) { return r.cur !== null; });
    var prevNoCur = rows.filter(function (r) { return r.cur === null && r.prev; }).length;
    var up = withCur.filter(function (r) { return r.change !== null && r.change > 0; });
    var down = withCur.filter(function (r) { return r.change !== null && r.change < 0; });
    var same = withCur.filter(function (r) { return r.change === 0; });
    var fresh = withCur.filter(function (r) { return r.change === null; });
    var comp = up.length + down.length + same.length;
    var total = rows.length;
    var avgRank = withCur.length ? withCur.reduce(function (a, r) { return a + r.cur; }, 0) / withCur.length : null;
    var avgChange = comp ? (up.concat(same, down).reduce(function (a, r) { return a + r.change; }, 0) / comp) : null;

    var filter = rankUi.filter;
    var filtered = withCur.slice();
    if (filter === 'up') filtered = up.slice();
    else if (filter === 'down') filtered = down.slice();
    else if (filter === 'same') filtered = same.slice();
    else if (filter === 'new') filtered = fresh.slice();
    filtered.sort(function (a, b) { return a.cur - b.cur || a.name.localeCompare(b.name, 'zh-Hans-CN'); });

    var subjectChips = RANK_SUBJECTS.map(function (x) {
      return '<span class="chip' + (subject === x ? ' on' : '') + '" data-rksubj="' + x + '">' + (x === '总分' ? '总分' : x) + '</span>';
    }).join('');
    var typeChips = [['班次', '班级名次'], ['校次', '年级名次']].map(function (x) {
      return '<span class="chip' + (type === x[0] ? ' on' : '') + '" data-rktype="' + x[0] + '">' + x[1] + '</span>';
    }).join('');
    var filterDefs = [['all', '全部', withCur.length], ['up', '↑ 上升', up.length], ['same', '— 持平', same.length], ['down', '↓ 下降', down.length], ['new', '新录入', fresh.length]];
    var filterChips = filterDefs.map(function (f) {
      return '<span class="chip' + (filter === f[0] ? ' on' : '') + '" data-rkfilter="' + f[0] + '">' + f[1] + ' ' + f[2] + '</span>';
    }).join('');

    var h = '<div class="card" id="rankAnalysisCard">' +
      '<div class="card-h"><h3>排名分析</h3>' +
      '<span class="tag">' + esc(examLabel) + ' · ' + esc(dimLabel) + ' · 与历史名次自动对比</span>' +
      '<span class="sp"></span><button class="btn line sm" id="rkImportBtn" type="button">导入成绩 / 排名</button></div>' +
      '<div class="rk-chip-row"><span class="rk-sub">分析学科</span>' + subjectChips + '</div>' +
      '<div class="chips" style="margin-bottom:10px">' + typeChips + '</div>';

    if (!withCur.length) {
      h += '<div class="empty-state"><div class="t">「' + esc(examLabel) + '」还没有「' + esc(dimLabel) + '」数据</div>' +
        '<div class="s">在「导入 → 成绩 / 排名」中粘贴成绩与名次表（各科名次列可写 语文班次 / 语文校次、数学班次 / 数学校次 … 或总分的 班次 / 校次），导入后系统会自动与历史考试的名次对比，统计上升、下降与持平趋势。</div></div>' +
        '<div style="margin-top:12px"><button class="btn sm" id="rkImportBtn2" type="button">导入排名数据</button></div>' +
        '<div class="note" style="margin-top:10px">提示：在「系统设置 → 考试与成绩录入」粘贴成绩时，如果表格包含「校次 / 班次」列也会自动写入名次；也可在「导入 → 成绩 / 排名」中一并导入（同一张表，只粘贴名次列即只更新名次）。</div></div>';
      host.insertAdjacentHTML('beforeend', h);
      bindScoreRankUI(host);
      return;
    }

    h += '<div class="grid g4" style="margin-bottom:12px">' +
      '<div class="stat blue"><div class="lbl">已录入' + esc(dimLabel) + '</div><div class="val">' + withCur.length + '<small> / ' + total + ' 人</small></div><div class="ft">' + esc(examLabel) + '</div></div>' +
      '<div class="stat green"><div class="lbl">较上次上升</div><div class="val">' + up.length + '<small> 人</small></div><div class="ft">' + (comp ? Math.round(up.length / comp * 100) + '% 的可比学生' : '暂无历史名次') + '</div></div>' +
      '<div class="stat red"><div class="lbl">较上次下降</div><div class="val">' + down.length + '<small> 人</small></div><div class="ft">' + (comp ? Math.round(down.length / comp * 100) + '% 的可比学生' : '暂无历史名次') + '</div></div>' +
      '<div class="stat teal"><div class="lbl">持平 / 新录入</div><div class="val">' + same.length + '<small> / ' + fresh.length + '</small></div><div class="ft">平均名次 ' + (avgRank === null ? '—' : f1Local(avgRank)) + (avgChange === null ? '' : ' · 平均' + (avgChange >= 0 ? '前进 ' : '后退 ') + f1Local(Math.abs(avgChange)) + ' 名') + '</div></div>' +
      '</div>';

    if (comp) {
      var wUp = up.length / comp * 100, wSame = same.length / comp * 100, wDown = down.length / comp * 100;
      h += '<div class="rk-dist-title"><b>名次变化趋势</b><span class="rk-sub">与每人上一次有名次的考试相比 · 可比 ' + comp + ' 人' + (prevNoCur ? ' · 本次暂无排名 ' + prevNoCur + ' 人' : '') + '</span></div>' +
        '<div class="rk-dist">' +
        (up.length ? '<span class="rk-seg up" style="width:' + wUp + '%" title="上升 ' + up.length + ' 人">↑ 上升 ' + up.length + '</span>' : '') +
        (same.length ? '<span class="rk-seg same" style="width:' + wSame + '%" title="持平 ' + same.length + ' 人">' + (wSame > 12 ? '— 持平 ' + same.length : same.length) + '</span>' : '') +
        (down.length ? '<span class="rk-seg down" style="width:' + wDown + '%" title="下降 ' + down.length + ' 人">↓ 下降 ' + down.length + '</span>' : '') +
        '</div>';
    } else {
      h += '<div class="ht-banner warn">本次名次暂无历史可对比（该场次是此维度最早录入名次的一次考试），下次录入后将自动计算进退。</div>';
    }

    h += '<div class="chips" style="margin:12px 0 8px">' + filterChips + '</div>';
    if (!filtered.length) {
      h += '<div class="empty-box" style="padding:14px 0">该筛选条件下暂无学生。</div>';
    } else {
      h += '<div class="tbl-wrap rk-table-wrap"><table><thead><tr><th class="num">当前名次</th><th>姓名</th><th class="num">上次名次</th><th>较上次</th><th>较首次</th><th class="num">历史最佳</th><th>名次走势</th></tr></thead><tbody>';
      filtered.slice(0, 80).forEach(function (r) {
        var prevTxt = r.prev ? ('第 ' + r.prev.r + ' 名<span class="rk-sub">（' + esc(labels[r.prev.e] || r.prev.e) + '）</span>') : '<span class="rk-sub">—</span>';
        var firstTxt = '—';
        if (r.sinceFirst !== null) {
          if (r.sinceFirst > 0) firstTxt = '<span class="up">↑' + r.sinceFirst + '</span>';
          else if (r.sinceFirst < 0) firstTxt = '<span class="down">↓' + Math.abs(r.sinceFirst) + '</span>';
          else firstTxt = '<span class="muted">持平</span>';
        }
        h += '<tr><td class="num"><b class="' + (r.cur <= 3 ? 'rank1' : '') + '">' + r.cur + '</b></td>' +
          '<td>' + esc(r.name) + '</td>' +
          '<td class="num">' + prevTxt + '</td>' +
          '<td>' + rankDeltaBadge(r.change) + '</td>' +
          '<td>' + firstTxt + '</td>' +
          '<td class="num">' + (r.best === null ? '—' : r.best) + '</td>' +
          '<td>' + rankSparkline(r.hist) + '</td></tr>';
      });
      h += '</tbody></table></div>';
      if (filtered.length > 80) h += '<div class="rk-sub" style="margin-top:6px">仅显示前 80 人（共 ' + filtered.length + ' 人），可通过上方筛选缩小范围。</div>';
    }

    var topUp = up.slice().sort(function (a, b) { return b.change - a.change; }).slice(0, 5);
    var topDown = down.slice().sort(function (a, b) { return a.change - b.change; }).slice(0, 5);
    if (topUp.length || topDown.length) {
      function topList(title, list, cls) {
        if (!list.length) return '';
        return '<div><div class="rk-top-title ' + cls + '">' + title + '</div><div class="rk-top-list">' +
          list.map(function (r) {
            return '<div class="rk-top-item"><b>' + esc(r.name) + '</b><span class="rk-sub">' + (r.prev ? r.prev.r : '—') + ' → ' + r.cur + '</span><span class="sp"></span>' + rankDeltaBadge(r.change) + '</div>';
          }).join('') + '</div></div>';
      }
      h += '<div class="grid g2" style="margin-top:12px">' + topList('进步之星 TOP5', topUp, 'up') + topList('需要关注 TOP5', topDown, 'down') + '</div>';
    }
    h += '<div class="note" style="margin-top:10px">口径：名次变化 = 上一次有名次的考试名次 − 本次名次，正数为前进（上升）、负数为后退（下降）、0 为持平；当前分析维度为「' + esc(dimLabel) + '」，历史名次取自本工作区各场考试已录入的同一维度名次，缺考或未录入名次的考试不参与对比。</div></div>';

    host.insertAdjacentHTML('beforeend', h);
    bindScoreRankUI(host);
  }
  function bindScoreRankUI(host) {
    if (!host) return;
    qsa('[data-rksubj]', host).forEach(function (el) {
      el.onclick = function () { rankUi.subject = el.getAttribute('data-rksubj'); rankUi.picked = false; rankUi.filter = 'all'; renderScoreAgain(); };
    });
    qsa('[data-rktype]', host).forEach(function (el) {
      el.onclick = function () { rankUi.type = el.getAttribute('data-rktype'); rankUi.picked = true; rankUi.filter = 'all'; renderScoreAgain(); };
    });
    qsa('[data-rkfilter]', host).forEach(function (el) {
      el.onclick = function () { rankUi.filter = el.getAttribute('data-rkfilter'); renderScoreAgain(); };
    });
    if ($('rkImportBtn')) $('rkImportBtn').onclick = function () { openImportCenter('score'); };
    if ($('rkImportBtn2')) $('rkImportBtn2').onclick = function () { openImportCenter('score'); };
  }
  function renderScoreAgain() {
    var R = window.__RENDER__;
    if (R && typeof R.score === 'function') R.score();
  }

  /* ============================================================
     8. 数据导入中心（学生名单 / 座位表 / 成绩 / 整包备份）
     ============================================================ */
  var importState = {
    bound: false, tab: 'stu',
    stuParsed: null, stuMode: 'append', stuFileText: '',
    seatParsed: null,
    scoreParsed: null, scoreExam: ''
  };
  function openImportCenter(tab) {
    var m = $('htImport'); if (!m) return;
    m.classList.add('show');
    var t = tab === 'rank' ? 'score' : (tab || 'stu');
    setImportTab(t);
    refreshScoreExamLabel();
    if (t === 'score') {
      var b = B(), sel = $('htScoreExam');
      if (b && sel && b.state.exam && Array.prototype.some.call(sel.options, function (o) { return o.value === b.state.exam; })) sel.value = b.state.exam;
    }
  }
  function closeImportCenter() { var m = $('htImport'); if (m) m.classList.remove('show'); }
  function setImportTab(tab) {
    importState.tab = tab || 'stu';
    qsa('#htImportTabs .ht-tab').forEach(function (t) { t.classList.toggle('on', t.getAttribute('data-ht-tab') === importState.tab); });
    qsa('#htImport .ht-pane').forEach(function (p) { p.classList.toggle('on', p.getAttribute('data-ht-pane') === importState.tab); });
  }
  function refreshScoreExamLabel() {
    var b = B(); if (!b) return;
    var ex = b.getEXAMS() || [];
    var st = b.state;
    var labels = b.getEXAM_LABEL() || {};
    var def = (st.exam && ex.indexOf(st.exam) >= 0) ? st.exam
      : ((st.pasteExam && ex.indexOf(st.pasteExam) >= 0) ? st.pasteExam : ex[ex.length - 1]);
    importState.scoreExam = def || '';
    var sel = $('htScoreExam');
    if (sel) {
      var prev = sel.value;
      sel.innerHTML = ex.map(function (e) { return '<option value="' + esc(e) + '">' + esc(labels[e] || e) + '</option>'; }).join('');
      if (prev && ex.indexOf(prev) >= 0) sel.value = prev;
      else sel.value = def || '';
    }
  }

  function bindImportCenter() {
    if (importState.bound) return; importState.bound = true;
    var m = $('htImport'); if (!m) return;
    if ($('htImportClose')) $('htImportClose').onclick = closeImportCenter;
    m.addEventListener('click', function (e) { if (e.target === m) closeImportCenter(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { closeImportCenter(); var lm = $('sxLayoutModal'); if (lm) lm.remove(); } });
    qsa('#htImportTabs .ht-tab').forEach(function (t) {
      t.onclick = function () { setImportTab(t.getAttribute('data-ht-tab')); };
    });

    /* ---------- 学生名单 ---------- */
    if ($('htStuParse')) $('htStuParse').onclick = function () { doStudentParse($('htStuText').value); };
    if ($('htStuClear')) $('htStuClear').onclick = function () { $('htStuText').value = ''; importState.stuParsed = null; $('htStuPreview').innerHTML = ''; };
    if ($('htStuFile')) $('htStuFile').onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      readTextSmart(f).then(function (txt) { $('htStuText').value = txt; doStudentParse(txt); }).catch(function (e) { toast('文件读取失败：' + (e.message || '')); });
      this.value = '';
    };
    if ($('htStuTpl')) $('htStuTpl').onclick = function () {
      downloadText('学生名单导入模板.csv', '\ufeff姓名,学号,性别,宿舍,联系电话,备注\r\n张三,20260301,男,3号楼302,13800000000,\r\n李四,20260302,女,,,\r\n');
    };

    /* ---------- 座位表 ---------- */
    if ($('htSeatParse')) $('htSeatParse').onclick = function () { doSeatParse($('htSeatText').value); };
    if ($('htSeatClear')) $('htSeatClear').onclick = function () { $('htSeatText').value = ''; importState.seatParsed = null; $('htSeatPreview').innerHTML = ''; };
    if ($('htSeatFile')) $('htSeatFile').onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      readTextSmart(f).then(function (txt) { $('htSeatText').value = txt; doSeatParse(txt); }).catch(function (e) { toast('文件读取失败：' + (e.message || '')); });
      this.value = '';
    };
    if ($('htSeatTpl')) $('htSeatTpl').onclick = function () {
      downloadText('座位表导入模板.csv', '\ufeff行,列,姓名,学号\r\n1,1,张三,20260301\r\n1,2,李四,20260302\r\n2,1,王五,\r\n');
    };

    /* ---------- 成绩 / 排名（合并为同一张表） ---------- */
    if ($('htScoreParse')) $('htScoreParse').onclick = function () { doScoreParse($('htScoreText').value); };
    if ($('htScoreClear')) $('htScoreClear').onclick = function () { $('htScoreText').value = ''; importState.scoreParsed = null; $('htScorePreview').innerHTML = ''; };
    if ($('htScoreFile')) $('htScoreFile').onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      readTextSmart(f).then(function (txt) { $('htScoreText').value = txt; doScoreParse(txt); }).catch(function (e) { toast('文件读取失败：' + (e.message || '')); });
      this.value = '';
    };
    if ($('htScorePreviewTpl')) $('htScorePreviewTpl').onclick = function () {
      var box = $('htScoreTplBox'); if (!box) return;
      var btn = this;
      if (box.hasAttribute('hidden')) { renderScoreTplBox(); box.removeAttribute('hidden'); btn.classList.add('is-open'); }
      else { box.setAttribute('hidden', ''); btn.classList.remove('is-open'); }
    };
    ['htScoreExam', 'htScoreRankType'].forEach(function (id) {
      var el = $(id);
      if (el) el.onchange = function () { if (($('htScoreText') || {}).value && $('htScoreText').value.trim()) doScoreParse($('htScoreText').value); };
    });

    /* ---------- 备份 ---------- */
    if ($('htBackupExport')) $('htBackupExport').onclick = exportFullBackup;
    if ($('htBackupFile')) $('htBackupFile').onchange = function () {
      var f = this.files && this.files[0]; if (!f) return;
      readTextSmart(f).then(function (txt) {
        var obj;
        try { obj = JSON.parse(txt); } catch (e) { toast('JSON 解析失败，请检查文件'); return; }
        restoreBackup(obj);
      }).catch(function (e) { toast('文件读取失败：' + (e.message || '')); });
      this.value = '';
    };
    if ($('htResetBlank')) $('htResetBlank').onclick = resetBlankWorkspace;
  }

  function readTextSmart(file) {
    if (file.arrayBuffer) {
      return file.arrayBuffer().then(function (buf) {
        var u8 = new Uint8Array(buf);
        if (u8.length >= 2 && u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(buf);
        var txt = new TextDecoder('utf-8').decode(buf);
        if (txt.indexOf('\ufffd') >= 0) {
          try { txt = new TextDecoder('gbk').decode(buf); } catch (e) {}
        }
        return txt.replace(/^\ufeff/, '');
      });
    }
    return new Promise(function (resolve, reject) {
      var rd = new FileReader();
      rd.onload = function () { resolve(String(rd.result || '').replace(/^\ufeff/, '')); };
      rd.onerror = function () { reject(new Error('读取失败')); };
      rd.readAsText(file, 'utf-8');
    });
  }

  function downloadText(filename, content, mime) {
    var blob = new Blob([content], { type: mime || 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 200);
  }

  /* ---------- 8.1 学生名单解析 / 导入 ---------- */
  function splitRowsSmart(text) {
    var lines = String(text || '').replace(/^\ufeff/, '').replace(/\r/g, '').split('\n')
      .map(function (l) { return l.replace(/[\s\u3000]+$/, ''); })
      .filter(function (l) { return l.trim(); });
    return lines.map(splitRowCells);
  }
  function splitRowCells(line) {
    var s = String(line || '').replace(/，/g, ',');
    if (s.indexOf('\t') >= 0) return s.split('\t').map(function (x) { return x.trim(); });
    if (s.indexOf(',') >= 0) return s.split(',').map(function (x) { return x.trim(); });
    if (/\s{2,}/.test(s)) return s.split(/\s{2,}/).map(function (x) { return x.trim(); });
    if (/\s/.test(s.trim())) return s.trim().split(/\s+/).map(function (x) { return x.trim(); });
    return [s.trim()];
  }
  var STU_HEADERS = [
    { k: 'name', re: /^(姓名|名字|学生姓?名?|学生|name)$/i },
    { k: 'studentNo', re: /^(学号|学籍号|编号|studentno|student_no)$/i },
    { k: 'examNo', re: /^(考号|考籍号|准考证号?|考生号)$/i },
    { k: 'gender', re: /^(性别|sex|gender)$/i },
    { k: 'dorm', re: /^(宿舍|住宿|宿舍号|寝室|宿舍楼|住宿情况)$/i },
    { k: 'phone', re: /^(电话|手机|联系电话|联系方式|家长电话|手机号)$/i },
    { k: 'note', re: /^(备注|说明|note)$/i },
    { k: 'ignore', re: /^(序号|编号|no\.?|index)$/i }
  ];
  function normHeader(cell) { return String(cell || '').replace(/[\s*（）()]/g, '').replace(/[:：]/g, ''); }
  function parseStudentText(text) {
    var rows = splitRowsSmart(text);
    if (!rows.length) return { error: '请先粘贴名单或上传 CSV 文件' };
    var map = {}, hasHeader = false;
    // 表头识别
    rows[0].forEach(function (cell, i) {
      var h = normHeader(cell);
      for (var k = 0; k < STU_HEADERS.length; k++) {
        if (STU_HEADERS[k].k !== 'ignore' && STU_HEADERS[k].re.test(h)) { map[STU_HEADERS[k].k] = i; hasHeader = true; break; }
      }
    });
    if (!hasHeader || map.name === undefined) {
      // 无表头：按常见列序推断
      hasHeader = false; map = { name: 0 };
      if (rows[0].length > 1 && /^[A-Za-z0-9_-]{3,}$/.test(rows[0][1])) map.studentNo = 1;
      if (rows[0].length > 2 && /^(男|女)$/.test(rows[0][2])) map.gender = 2;
    }
    var out = [], seen = {}, dup = 0, invalid = 0;
    rows.forEach(function (cells, ri) {
      if (hasHeader && ri === 0) return;
      // 序号列：行首为纯数字且后面还有姓名，自动丢弃
      if (!hasHeader && cells.length > 1 && /^\d{1,3}$/.test(cells[0]) && !/^\d+$/.test(cells[1])) cells = cells.slice(1);
      var name = String(cells[map.name] === undefined ? '' : cells[map.name]).trim();
      if (!name || /^(姓名|名字|学生姓名|学生)$/.test(name) || /^\d+$/.test(name)) { if (name) invalid++; return; }
      if (seen[name]) { dup++; return; }
      seen[name] = 1;
      var rec = {
        name: name,
        studentNo: map.studentNo !== undefined ? String(cells[map.studentNo] || '').trim() : '',
        examNo: map.examNo !== undefined ? String(cells[map.examNo] || '').trim() : '',
        gender: map.gender !== undefined ? String(cells[map.gender] || '').trim() : '',
        dorm: map.dorm !== undefined ? String(cells[map.dorm] || '').trim() : '',
        phone: map.phone !== undefined ? String(cells[map.phone] || '').trim() : '',
        note: map.note !== undefined ? String(cells[map.note] || '').trim() : ''
      };
      out.push(rec);
    });
    if (!out.length) return { error: '没有识别到有效姓名，请检查粘贴内容（每行一个姓名即可）' };
    return { list: out, dup: dup, invalid: invalid };
  }
  function doStudentParse(text) {
    var res = parseStudentText(text);
    var box = $('htStuPreview');
    if (res.error) {
      importState.stuParsed = null;
      box.innerHTML = '<div class="ht-banner bad">' + esc(res.error) + '</div>';
      return;
    }
    importState.stuParsed = res.list;
    if (importState.stuMode === 'replace') {
      // 保持用户选择；首次默认追加
    }
    var b = B();
    var existing = {};
    (b.students() || []).forEach(function (s) { existing[s['姓名']] = 1; });
    var newCount = 0, existCount = 0;
    res.list.forEach(function (p) { if (existing[p.name]) existCount++; else newCount++; });
    var rowsHtml = res.list.slice(0, 8).map(function (p) {
      return '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.studentNo || p.examNo || '—') + '</td><td>' + esc(p.gender || '—') + '</td><td>' + esc(p.dorm || '—') + '</td><td>' + esc(p.phone || '—') + '</td></tr>';
    }).join('');
    box.innerHTML =
      '<div class="ht-banner">识别到 <b>' + res.list.length + '</b> 位学生：名册中新增 <b>' + newCount + '</b> 人，已存在 <b>' + existCount + '</b> 人' +
      (res.dup ? '；重复跳过 ' + res.dup + ' 行' : '') + '</div>' +
      '<div class="ht-tabs" style="margin:10px 0 8px">' +
      '<button class="ht-chip' + (importState.stuMode === 'append' ? ' on' : '') + '" data-stu-mode="append" type="button">追加到现有名册（推荐）</button>' +
      '<button class="ht-chip' + (importState.stuMode === 'replace' ? ' on' : '') + '" data-stu-mode="replace" type="button">替换为这份名册</button>' +
      '</div>' +
      (importState.stuMode === 'replace'
        ? '<div class="ht-banner warn">替换会先清空现有 ' + (b.students() || []).length + ' 名学生，并同步清理与旧姓名关联的台账记录；学生成绩、座位等将重新开始。</div>'
        : '<div class="ht-banner">追加模式：已存在的学生保留原成绩与台账，只补充学号/性别等信息；新姓名按空成绩加入名册。</div>') +
      '<div class="ht-tbl-wrap" style="margin-top:10px"><table><thead><tr><th>姓名</th><th>学号 / 考号</th><th>性别</th><th>宿舍</th><th>联系电话</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
      (res.list.length > 8 ? '<div class="muted" style="font-size:12px;margin-top:6px">仅预览前 8 行，共 ' + res.list.length + ' 人</div>' : '') +
      '<div class="row"><button class="btn" id="htStuApply" type="button">确认导入 ' + res.list.length + ' 人</button><span class="sp"></span><span class="muted" style="font-size:12px">导入后可在「学生管理」里继续修改姓名与信息</span></div>';
    qsa('[data-stu-mode]', box).forEach(function (el) {
      el.onclick = function () {
        importState.stuMode = el.getAttribute('data-stu-mode');
        doStudentParse($('htStuText').value);
      };
    });
    var applyBtn = $('htStuApply');
    if (applyBtn) applyBtn.onclick = applyStudentImport;
  }
  function applyStudentImport() {
    var list = importState.stuParsed;
    if (!list || !list.length) { toast('请先解析名单'); return; }
    var b = B(), st = b.state;
    if (importState.stuMode === 'replace') {
      var old = b.students().map(function (s) { return s['姓名']; });
      if ((old.length || list.length) && !window.confirm('将用新名单替换当前名册（现有 ' + old.length + ' 人及其台账关联会被清理），确定继续？')) return;
      old.forEach(function (n) { try { b.removeStudent(n); } catch (e) {} });
    }
    var added = 0, updated = 0, skipped = 0;
    var sup = st.tpl['学生补充'] = st.tpl['学生补充'] || {};
    list.forEach(function (p) {
      var exist = null;
      (b.students() || []).forEach(function (s) { if (s['姓名'] === p.name) exist = s; });
      var code = p.studentNo || p.examNo || '';
      if (exist) {
        if (code) { if (!exist['考号']) exist['考号'] = code; if (!exist['学号']) exist['学号'] = '-' + code; }
        updated++;
      } else {
        var err = b.addStudent(p.name, code);
        if (!err) added++; else skipped++;
      }
      var ex = sup[p.name] = sup[p.name] || {};
      if (p.gender) ex['性别'] = p.gender;
      if (p.dorm) { ex['住校'] = '住校'; ex['宿舍'] = p.dorm; }
      if (p.phone) ex['电话'] = p.phone;
      if (p.note) ex['备注'] = p.note;
    });
    try { b.ensureProfiles(); } catch (e) {}
    list.forEach(function (p) {
      if (!p.gender) return;
      var sid = b.sidOfName(p.name);
      var pf = st.tpl['档案'] && st.tpl['档案'][sid];
      if (pf) pf['性别'] = p.gender;
    });
    try { b.recomputeGolden(); } catch (e) {}
    b.saveTpl();
    b.renderNav();
    // 刷新预览状态与当前页面
    doStudentParse($('htStuText').value);
    var page = st.page;
    if (page === 'set' || page === 'check') b.go('home'); else b.go(page);
    toast('已导入：新增 ' + added + ' 人' + (updated ? '，更新 ' + updated + ' 人' : '') + (skipped ? '，跳过 ' + skipped + ' 人' : ''));
  }

  /* ---------- 8.2 座位表解析 / 导入 ---------- */
  function isBlankSeatName(nm) {
    nm = String(nm == null ? '' : nm).trim();
    return !nm || /^(空|空座|空位|无人|-|—|－|_|×|x|X|无|\/)$/.test(nm);
  }
  function findHeaderIdx(cells, re) {
    for (var i = 0; i < cells.length; i++) if (re.test(normHeader(cells[i]))) return i;
    return -1;
  }
  function parseSeatText(text) {
    var raw = String(text || '').replace(/^\ufeff/, '').replace(/\r/g, '');
    var lines = raw.split('\n').map(function (l) { return l.replace(/[\s\u3000]+$/, ''); }).filter(function (l) { return l.trim(); });
    if (!lines.length) return { error: '请先粘贴座位表或学生名单' };
    // ① CSV/TSV：表头含 行、列、姓名
    var first = splitRowCells(lines[0]);
    var ir = findHeaderIdx(first, /^(行|行号|row)$/i);
    var ic = findHeaderIdx(first, /^(列|列号|col|column)$/i);
    var iname = findHeaderIdx(first, /^(姓名|名字|学生|name)$/i);
    if (ir >= 0 && ic >= 0 && iname >= 0) {
      var ino = findHeaderIdx(first, /^(学号|考号|编号|no)$/i);
      var seats = [], rows = 0, cols = 0, dup = 0, seen = {}, blank = 0;
      lines.slice(1).forEach(function (l) {
        var cs = splitRowCells(l);
        var r = parseInt(cs[ir], 10), c = parseInt(cs[ic], 10);
        var nm = String(cs[iname] == null ? '' : cs[iname]).trim();
        if (!(r > 0 && c > 0)) return;
        rows = Math.max(rows, r); cols = Math.max(cols, c);
        if (isBlankSeatName(nm)) { blank++; return; }
        var key = r + '-' + c;
        if (seen[key]) { dup++; return; }
        seen[key] = 1;
        seats.push({ 行: r, 列: c, 姓名: nm, 学号: ino >= 0 ? String(cs[ino] || '').trim() : '' });
      });
      if (!seats.length) return { error: '表格里没有识别到有效座位（需要 行、列、姓名 三列）' };
      return { kind: 'csv', rows: rows, cols: cols, seats: seats, dup: dup, summary: rows + ' 行 × ' + cols + ' 列 · ' + seats.length + ' 个座位' };
    }
    // ② 矩阵：多行多列
    var grid = lines.map(splitRowCells);
    var multiRows = grid.filter(function (r) { return r.length >= 2; }).length;
    var maxCols = Math.max.apply(null, grid.map(function (r) { return r.length; }));
    if (lines.length >= 2 && maxCols >= 2 && multiRows >= Math.max(2, Math.ceil(lines.length * 0.5))) {
      var seats2 = [], count = 0;
      grid.forEach(function (cs, ri) {
        cs.forEach(function (cell, ci) {
          var nm = String(cell || '').trim();
          if (isBlankSeatName(nm)) return;
          seats2.push({ 行: ri + 1, 列: ci + 1, 姓名: nm, 学号: '' });
          count++;
        });
      });
      if (!seats2.length) return { error: '矩阵里没有识别到姓名' };
      return { kind: 'matrix', rows: grid.length, cols: maxCols, seats: seats2, dup: 0, summary: grid.length + ' 行 × ' + maxCols + ' 列 · ' + count + ' 人' };
    }
    // ③ 名单
    var names = [], seenN = {};
    grid.forEach(function (cs) {
      cs.forEach(function (cell) {
        var nm = String(cell || '').trim();
        if (isBlankSeatName(nm) || /^(姓名|名字)$/.test(nm) || /^\d+$/.test(nm)) return;
        if (seenN[nm]) return;
        seenN[nm] = 1; names.push(nm);
      });
    });
    if (!names.length) return { error: '没有识别到姓名，请检查粘贴内容' };
    return { kind: 'list', names: names, summary: '名单 ' + names.length + ' 人（将按顺序排入座位）' };
  }
  function doSeatParse(text) {
    var res = parseSeatText(text);
    var box = $('htSeatPreview');
    if (res.error) {
      importState.seatParsed = null;
      box.innerHTML = '<div class="ht-banner bad">' + esc(res.error) + '</div>';
      return;
    }
    importState.seatParsed = res;
    var sampleSeats = [];
    if (res.kind === 'list') sampleSeats = res.names.slice(0, 12).map(function (n) { return { 姓名: n, 学号: '' }; });
    else sampleSeats = res.seats.slice(0, 12);
    var rowsHtml = sampleSeats.map(function (s) {
      return '<tr><td>' + esc(s['姓名']) + '</td><td>' + (s['行'] ? esc(s['行'] + '-' + s['列']) : '按顺序') + '</td><td>' + esc(s['学号'] || '—') + '</td></tr>';
    }).join('');
    box.innerHTML =
      '<div class="ht-banner">' + esc(res.summary) + '</div>' +
      '<div class="ht-banner warn" style="margin-top:8px">导入会<b>替换当前座位表布局与座位安排</b>（不影响学生名册与成绩）；导入后可在「排座位」中继续手动修改。</div>' +
      '<div class="ht-tbl-wrap" style="margin-top:10px"><table><thead><tr><th>姓名</th><th>位置</th><th>学号</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div>' +
      '<div class="row"><button class="btn" id="htSeatApply" type="button">确认导入座位表</button></div>';
    var btn = $('htSeatApply');
    if (btn) btn.onclick = function () { if (applySeatImport()) closeImportCenter(); };
  }
  function applySeatImport() {
    var p = importState.seatParsed;
    if (!p || p.error) { toast('请先解析座位表'); return false; }
    var b = B(), st = b.state;
    var t = ensureSeatTable();
    seatPushHistory();
    if (p.kind === 'list') {
      var L = t['布局'];
      var cells = seatUsableCells(L);
      if (cells.length < p.names.length) {
        L['行数'] = Math.min(16, Math.max(L['行数'], Math.ceil(p.names.length / Math.max(1, L['列数']))));
        t['布局'] = L;
        cells = seatUsableCells(L);
      }
      var map = rosterMap();
      t['座位'] = [];
      p.names.forEach(function (nm, i) {
        if (i >= cells.length) return;
        var m = map[nm] || {};
        t['座位'].push({ 行: cells[i].r, 列: cells[i].c, 姓名: nm, 学号: studentNoOf(m), sid: b.sidOfName(nm) || '', 状态: '占用' });
      });
    } else {
      var layout = { 行数: clampNum(p.rows, 1, 16, 6), 列数: clampNum(p.cols, 1, 16, 8), 过道列: [], 走廊: '', 讲台: null, 前门: null, 后门: null };
      t['布局'] = layout;
      var rm = rosterMap();
      t['座位'] = [];
      p.seats.forEach(function (s) {
        if (s['行'] > layout['行数'] || s['列'] > layout['列数']) return;
        var m = rm[s['姓名']] || {};
        t['座位'].push({ 行: s['行'], 列: s['列'], 姓名: s['姓名'], 学号: s['学号'] || studentNoOf(m), sid: b.sidOfName(s['姓名']) || '', 状态: '占用' });
      });
    }
    t['更新时间'] = today();
    seatSel = null; seatSwap = null; seatRosterSel = null;
    b.saveTpl();
    b.renderNav();
    if (st.page === 'seat') refreshSeat(); else b.go('seat');
    importState.seatParsed = null;
    $('htSeatPreview').innerHTML = '';
    toast('座位表已导入，可继续手动调整');
    return true;
  }

  /* ---------- 8.3 成绩 + 排名合并导入（同一张表，自动识别成绩列与名次列） ---------- */
  /* ---------- 成绩 + 排名合并导入模板（表头 + 示例 / 当前名册预填） ---------- */
  var SCORE_TPL_COLS = ['姓名',
    '语文', '语文班次', '语文校次', '数学', '数学班次', '数学校次', '英语', '英语班次', '英语校次',
    '物理', '物理班次', '物理校次', '化学', '化学赋分', '化学班次', '化学校次', '生物', '生物赋分', '生物班次', '生物校次',
    '总分', '班次', '校次'];
  function scoreTplRows(prefill) {
    var rows = [SCORE_TPL_COLS.slice()];
    if (prefill) {
      rosterList().forEach(function (s) {
        var row = new Array(SCORE_TPL_COLS.length).fill('');
        row[0] = s['姓名'];
        rows.push(row);
      });
    }
    if (!prefill || rows.length === 1) {
      rows.push(['张三', '105', '3', '45', '128', '2', '30', '112', '5', '60', '86', '4', '55', '78', '85', '6', '70', '82', '88', '3', '50', '590', '3', '45']);
      rows.push(['李四', '98', '8', '90', '120', '6', '78', '108', '9', '95', '79', '10', '110', '82', '80', '12', '140', '79', '84', '8', '88', '565', '5', '78']);
      rows.push(['王五', '92', '12', '140', '110', '14', '160', '99', '15', '150', '75', '20', '210', '75', '78', '18', '200', '74', '80', '16', '180', '522', '8', '102']);
    }
    return rows;
  }
  function rowsToCsvText(rows) {
    return '\ufeff' + rows.map(function (r) { return r.map(function (c) { return csvCell(c); }).join(','); }).join('\r\n') + '\r\n';
  }
  function rowsToTsvText(rows) {
    return rows.map(function (r) { return r.join('\t'); }).join('\r\n');
  }
  var HT_TPL_ICO = {
    table: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/></svg>',
    alert: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
    down: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M4 21h16"/></svg>',
    copy: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
    small: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/></svg>'
  };
  function tplColClass(c, i) {
    if (i === 0) return 'tp-name';
    if (/班次$|校次$/.test(c)) return 'tp-rank';
    if (c === '总分' || c === '化学赋分' || c === '生物赋分') return 'tp-key';
    return 'tp-score';
  }
  function renderScoreTplBox() {
    var box = $('htScoreTplBox'); if (!box) return;
    var roster = rosterList();
    var hasRoster = roster.length > 0;
    var rows = scoreTplRows(hasRoster);
    var preview = rows.slice(0, 8);
    var head = rows[0];
    box.innerHTML =
      '<div class="ht-tpl-head">' +
      '<span class="ht-tpl-ico" aria-hidden="true">' + HT_TPL_ICO.table + '</span>' +
      '<div class="ht-tpl-title">' +
      '<div class="ht-tpl-title-line"><b>成绩 + 排名 合并导入模板</b><span class="ht-tpl-badge">推荐使用 · 一张表导入</span></div>' +
      '<div class="rk-sub">' +
      (hasRoster ? '已按当前名册预填 ' + roster.length + ' 位学生姓名（其余列留空待填）' : '当前名册为空，以下为标准示例模板；导入学生名单后可下载「含名册模板」') +
      ' · 表头请勿修改</div>' +
      '</div></div>' +
      '<div class="ht-tpl-alert">' + HT_TPL_ICO.alert +
      '<span><b>填表提醒：</b>表头请勿修改；<b>姓名</b>必须与学生名册一致；缺考或未录入请<b>留空</b>（不要填 0 或 -）；名次填正整数（如 3），也支持「第3名」。</span></div>' +
      '<div class="ht-tpl-notes">' +
      '<div>① 成绩列可只填其中几科；<b>各科名次列</b>（如 语文班次 / 语文校次、数学班次 / 数学校次 …）与总分的 <b>班次</b>（班级名次）/ <b>校次</b>（年级名次）均可选填；只填名次也能导入（只更新名次，不改分数）。</div>' +
      '<div>② <b>化学 / 生物</b> 填原始分，<b>化学赋分 / 生物赋分</b> 填赋分；<b>总分</b> 填赋分总分或原始总分；各科名次导入后可在「成绩分析 → 排名分析」中按学科查看进退趋势。</div>' +
      '<div>③ 下载 CSV 填好保存，或从 Excel 复制后粘贴回本页「解析预览」→「确认导入」即可；也可以直接用「复制模板」粘贴到 Excel。</div>' +
      '</div>' +
      '<div class="ht-tpl-actions">' +
      '<button class="btn sm" id="htTplDlBlank" type="button">' + HT_TPL_ICO.down + '下载标准模板 CSV（表头 + 示例行）</button>' +
      (hasRoster ? '<button class="btn sm ht-tpl-main" id="htTplDlRoster" type="button">' + HT_TPL_ICO.down + '下载含当前名册模板 CSV（' + roster.length + ' 人）</button>' : '') +
      '<button class="btn line sm" id="htTplCopy" type="button">' + HT_TPL_ICO.copy + '复制模板（可粘贴到 Excel）</button>' +
      '</div>' +
      '<div class="ht-tpl-preview">' +
      '<div class="ht-tpl-preview-bar">' + HT_TPL_ICO.small + '<b>模板预览</b>' +
      '<span class="ht-tpl-badge light">共 ' + SCORE_TPL_COLS.length + ' 列 · ' + (hasRoster ? '已预填 ' + roster.length + ' 人姓名' : '示例数据') + ' · 前 ' + Math.max(0, preview.length - 1) + ' 行</span>' +
      '<span class="ht-tpl-legend"><span><i class="lg-score"></i>成绩列</span><span><i class="lg-rank"></i>名次列（班次 / 校次）</span><span><i class="lg-key" style="background:#D3EBF0"></i>总分 / 赋分</span></span>' +
      '<span class="ht-tpl-scrollhint">← 左右滑动查看全部列 →</span></div>' +
      '<div class="tbl-wrap" style="overflow-x:auto"><table><thead><tr>' +
      head.map(function (c, i) { return '<th class="' + tplColClass(c, i) + '">' + esc(c) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      preview.slice(1).map(function (r) {
        return '<tr>' + r.map(function (c, i) {
          var cls = tplColClass(head[i], i);
          return '<td class="' + cls + (i ? ' num' : '') + '">' + (c === '' ? '<span class="muted">—</span>' : esc(c)) + '</td>';
        }).join('') + '</tr>';
      }).join('') +
      '</tbody></table></div></div>';
    var b = B(), st = b ? b.state : { data: {} };
    if ($('htTplDlBlank')) $('htTplDlBlank').onclick = function () {
      downloadText('成绩与排名导入模板_标准示例.csv', rowsToCsvText(scoreTplRows(false)));
      toast('已下载标准模板（表头 + 3 行示例；导入时未匹配名册的示例姓名不会写入）');
    };
    if ($('htTplDlRoster')) $('htTplDlRoster').onclick = function () {
      downloadText('成绩与排名导入模板_' + (st.data['班级'] || '班级') + '_' + today() + '.csv', rowsToCsvText(scoreTplRows(true)));
      toast('已下载含当前名册（' + rosterList().length + ' 人）的模板，填入成绩与名次后可直接导入');
    };
    if ($('htTplCopy')) $('htTplCopy').onclick = function () {
      var tsv = rowsToTsvText(scoreTplRows(hasRoster));
      function fallback() {
        var ta = document.createElement('textarea'); ta.value = tsv; ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.select();
        try { document.execCommand('copy'); toast('模板已复制，可直接粘贴到 Excel 填写'); } catch (e) { toast('复制失败，请使用下载 CSV'); }
        document.body.removeChild(ta);
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(tsv).then(function () { toast('模板已复制，可直接粘贴到 Excel 填写'); }, fallback);
      else fallback();
    };
  }

  function parseGradeRank(text, force) {
    var raw = String(text || '').replace(/^\ufeff/, '').replace(/\r/g, '');
    if (!raw.trim()) return { error: '请先粘贴成绩或排名表' };
    var norm = raw;
    if (norm.indexOf('\t') < 0) {
      if (norm.indexOf(',') >= 0 || norm.indexOf('，') >= 0) norm = norm.replace(/，/g, ',').replace(/,/g, '\t');
      else norm = norm.replace(/[ \u3000]{2,}/g, '\t');
    }
    var lines = norm.split('\n').filter(function (l) { return l.trim(); });
    var headLine = lines[0] || '';
    // 成绩特征：表头含任一科目或总分
    var hasScoreCols = /(语文|数学|英语|物理|化学|生物|总分|赋分)/.test(headLine);
    var scorePart = null, scoreErr = '';
    if (hasScoreCols) {
      var parsed = B().parsePasted(norm);
      if (parsed && !parsed.error) scorePart = parsed;
      else scoreErr = (parsed && parsed.error) || '成绩解析失败';
    }
    // 排名特征：姓名 + 班次/校次/名次（与成绩列可在同一张表）
    var rankRes = parseRankText(norm, { force: force });
    var rankPart = (rankRes && !rankRes.error) ? rankRes : null;
    var rankErr = (rankRes && rankRes.error) || '';
    if (!scorePart && !rankPart) {
      return { error: '没有识别到可导入的内容：' + (scoreErr || rankErr || '需要表头包含 姓名 + 科目/总分 或 班次/校次/名次') };
    }
    return { scores: scorePart, ranks: rankPart, hasScoreCols: hasScoreCols };
  }

  function doScoreParse(text) {
    var box = $('htScorePreview'); if (!box) return;
    var b = B(), st = b.state;
    var exam = ($('htScoreExam') && $('htScoreExam').value) || st.exam || ((b.getEXAMS() || []).slice(-1)[0] || '');
    var force = ($('htScoreRankType') && $('htScoreRankType').value) || 'auto';
    if (!exam) { importState.scoreParsed = null; box.innerHTML = '<div class="ht-banner bad">当前还没有考试场次，请先到「系统设置 → 考试与成绩录入」新增考试。</div>'; return; }
    var examLabel = ((b.getEXAM_LABEL() || {})[exam]) || exam;
    var res = parseGradeRank(text, force);
    if (res.error) { importState.scoreParsed = null; box.innerHTML = '<div class="ht-banner bad">' + esc(res.error) + '</div>'; return; }
    var map = rosterMap();
    var scorePv = res.scores ? b.previewPaste(res.scores) : null;
    var scoreFields = res.scores ? Object.keys(res.scores.map || {}) : [];
    var scoreCols = scoreFields.filter(function (f) { return f !== '班次' && f !== '校次'; });
    var rankMatched = [], rankUnmatched = [], clsN = 0, schN = 0;
    if (res.ranks) {
      res.ranks.list.forEach(function (r) {
        if (!map[r.name]) { rankUnmatched.push(r.name); return; }
        rankMatched.push(r);
        if (r['班次'] !== null) clsN++;
        if (r['校次'] !== null) schN++;
      });
    }
    // 合并预览行（姓名取并集）
    var combined = {}, names = [];
    if (scorePv) scorePv.matched.forEach(function (m) { combined[m.name] = { name: m.name, row: m.row }; names.push(m.name); });
    rankMatched.forEach(function (r) {
      if (!combined[r.name]) { combined[r.name] = { name: r.name }; names.push(r.name); }
      combined[r.name].ranks = r;
    });
    var unmatchedNames = [];
    function addUnmatched(n) { if (unmatchedNames.indexOf(n) < 0) unmatchedNames.push(n); }
    if (scorePv) scorePv.unmatched.forEach(addUnmatched);
    rankUnmatched.forEach(addUnmatched);
    importState.scoreParsed = {
      exam: exam, score: res.scores, scoreMatched: scorePv ? scorePv.matched : [],
      ranks: rankMatched, clsN: clsN, schN: schN
    };

    var banners = '';
    if (res.scores) {
      banners += '<div class="ht-banner">成绩：识别到列 <b>' + esc(scoreFields.join('、')) + '</b>，匹配 <b>' + scorePv.matched.length + '</b> 人' +
        (scorePv.unmatched.length ? '；未匹配 ' + scorePv.unmatched.length + ' 人（不写入）' : '') + '　·　导入到：<b>' + esc(examLabel) + '</b></div>';
    }
    if (res.ranks) {
      banners += '<div class="ht-banner' + (res.scores ? '' : '') + '" style="margin-top:8px">排名：识别到 <b>' + res.ranks.list.length + '</b> 条名次（班级名次 ' + clsN + ' 条 / 年级名次 ' + schN + ' 条），匹配 <b>' + rankMatched.length + '</b> 人' +
        (rankUnmatched.length ? '；名册中未找到 ' + rankUnmatched.length + ' 人（不写入）' : '') +
        (res.ranks.invalid ? '；无效行 ' + res.ranks.invalid : '') + (res.ranks.dup ? '；同名合并 ' + res.ranks.dup : '') + '</div>';
    }
    if (!res.scores && res.ranks) banners += '<div class="ht-banner warn" style="margin-top:8px">本次未识别到成绩列，将<b>只更新名次</b>，不改动分数。</div>';
    if (res.scores && !res.ranks) banners += '<div class="ht-banner warn" style="margin-top:8px">本次未识别到名次列，将只更新成绩；如需同时导入名次，可在表中增加「班次 / 校次」列，或使用「名次 / 排名」列。</div>';
    if (unmatchedNames.length) banners += '<div class="ht-banner warn" style="margin-top:8px">名册中未找到：' + esc(unmatchedNames.slice(0, 8).join('、')) + (unmatchedNames.length > 8 ? ' 等 ' + unmatchedNames.length + ' 人' : '') + '（不会写入）</div>';

    var headCols = '<th>姓名</th>';
    if (res.scores && scoreCols.length) headCols += scoreCols.map(function (f) { return '<th class="num">' + esc(f) + '</th>'; }).join('');
    if (res.ranks) headCols += '<th class="num">班级名次</th><th class="num">年级名次</th>';
    var previewRows = names.slice(0, 10).map(function (nm) {
      var c = combined[nm];
      var tds = '<td>' + esc(nm) + '</td>';
      if (res.scores && scoreCols.length) {
        tds += scoreCols.map(function (f) {
          if (!c.row) return '<td class="num">—</td>';
          var v = c.row[res.scores.map[f]];
          return '<td class="num">' + (v == null || v === '' ? '—' : esc(String(v))) + '</td>';
        }).join('');
      }
      if (res.ranks) {
        var rr = c.ranks || {};
        tds += '<td class="num">' + (rr['班次'] == null ? '—' : rr['班次']) + '</td><td class="num">' + (rr['校次'] == null ? '—' : rr['校次']) + '</td>';
      }
      return '<tr>' + tds + '</tr>';
    }).join('');

    var scoreN = scorePv ? scorePv.matched.length : 0;
    var rankN = rankMatched.length;
    var parts = [];
    if (res.scores) parts.push('成绩 ' + scoreN + ' 人');
    if (res.ranks) parts.push('排名 ' + rankN + ' 人');
    var btnLabel = '确认导入到「' + examLabel + '」（' + parts.join(' / ') + '）';

    box.innerHTML = banners +
      (names.length ? '<div class="ht-tbl-wrap" style="margin-top:10px"><table><thead><tr>' + headCols + '</tr></thead><tbody>' + previewRows + '</tbody></table></div>' +
        (names.length > 10 ? '<div class="muted" style="font-size:12px;margin-top:6px">仅预览前 10 行，共 ' + names.length + ' 人</div>' : '') : '') +
      '<div class="row"><button class="btn" id="htScoreApply" type="button"' + ((scoreN || rankN) ? '' : ' disabled') + '>' + esc(btnLabel) + '</button></div>';
    if ($('htScoreApply')) $('htScoreApply').onclick = applyGradeRankImport;
  }

  function applyGradeRankImport() {
    var p = importState.scoreParsed;
    if (!p) { toast('请先解析预览'); return; }
    var b = B(), st = b.state;
    var exam = p.exam;
    var map = rosterMap();
    // 保证每位学生在该考试下都有完整字段结构（避免后续写入 undefined）
    (b.students() || []).forEach(function (s) {
      s['考试'] = s['考试'] || {};
      if (!s['考试'][exam]) s['考试'][exam] = b.blankExamRec ? b.blankExamRec() : {};
      else if (b.blankExamRec) {
        var blank = b.blankExamRec();
        Object.keys(blank).forEach(function (k) { if (s['考试'][exam][k] === undefined) s['考试'][exam][k] = null; });
      }
    });
    var scoreN = 0, rankN = 0, clsN = 0, schN = 0, unmatchedN = 0;
    if (p.score) {
      var r = b.applyPaste(exam, p.score);
      scoreN = (r.matched || []).length;
      unmatchedN += (r.unmatched || []).length;
    }
    if (p.ranks && p.ranks.length) {
      p.ranks.forEach(function (row) {
        var s = map[row.name];
        if (!s) { unmatchedN++; return; }
        s['考试'] = s['考试'] || {};
        var ev = s['考试'][exam] = s['考试'][exam] || (b.blankExamRec ? b.blankExamRec() : {});
        if (row['班次'] !== null && row['班次'] !== undefined) { ev['班次'] = row['班次']; clsN++; }
        if (row['校次'] !== null && row['校次'] !== undefined) { ev['校次'] = row['校次']; schN++; }
        rankN++;
      });
    }
    try { if (b.recomputeGolden) b.recomputeGolden(); } catch (e) {}
    try { b.runCheck(); } catch (e) {}
    b.saveTpl();
    b.renderNav();
    if ((b.getEXAMS() || []).indexOf(exam) >= 0) st.exam = exam;
    if (clsN || schN) {
      if (schN && !clsN) { rankUi.type = '校次'; rankUi.picked = true; }
      else { rankUi.type = '班次'; rankUi.picked = true; }
      rankUi.filter = 'all';
    }
    importState.scoreParsed = null;
    if ($('htScorePreview')) $('htScorePreview').innerHTML = '';
    if ($('htScoreText')) $('htScoreText').value = '';
    closeImportCenter();
    if (st.page !== 'score') b.go('score'); else renderScoreAgain();
    var msg = [];
    if (p.score) msg.push('成绩 ' + scoreN + ' 人');
    if (p.ranks && p.ranks.length) msg.push('排名 ' + rankN + ' 人（班级名次 ' + clsN + ' 条 / 年级名次 ' + schN + ' 条）');
    toast('已导入：' + msg.join('；') + (unmatchedN ? '，' + unmatchedN + ' 人未匹配' : ''));
  }

  function parseRankText(text, opt) {
    opt = opt || {};
    var force = ['班次', '校次'].indexOf(opt.force) >= 0 ? opt.force : 'auto';
    var rows = splitRowsSmart(text);
    if (!rows.length) return { error: '请先粘贴排名数据' };
    var head = rows[0] || [];
    var nameIdx = -1, clsIdx = -1, schIdx = -1, genIdx = -1;
    head.forEach(function (cell, i) {
      var h = normHeader(cell);
      if (/^(姓名|名字|学生|学生姓名|name)$/.test(h)) nameIdx = i;
      else if (/^(班次|班级名次|班级排名|班名|班排|班内名次|classrank)$/i.test(h)) clsIdx = i;
      else if (/^(校次|年级名次|年级排名|校名次|校排名|校名|年排|年级排|联考名次|schoolrank|graderank)$/i.test(h)) schIdx = i;
      else if (/^(名次|排名|总名次|综合名次|rank)$/i.test(h)) genIdx = i;
    });
    var hasHeader = nameIdx >= 0;
    var genTarget = '';
    if (genIdx >= 0) genTarget = force === '校次' ? '校次' : '班次';
    if (!hasHeader) {
      nameIdx = 0;
      if (rows[0].length < 2) return { error: '每行至少需要「姓名 名次」两列（可用 Tab、逗号或空格分隔）' };
      if (rows[0].length >= 3) { clsIdx = 1; schIdx = 2; }
      else if (force === '校次') schIdx = 1; else clsIdx = 1;
    }
    if (clsIdx < 0 && schIdx < 0 && genIdx < 0) return { error: '没有识别到名次列（表头需含 班次 / 校次 / 名次 之一）' };
    var out = [], seen = {}, invalid = 0, dup = 0;
    rows.forEach(function (cells, ri) {
      if (hasHeader && ri === 0) return;
      var name = String(cells[nameIdx] === undefined ? '' : cells[nameIdx]).trim();
      if (!name || /^(姓名|名字|学生|学生姓名)$/.test(name)) { if (name) invalid++; return; }
      function readRank(idx) {
        if (idx < 0 || cells[idx] === undefined) return null;
        var raw = String(cells[idx]).trim();
        if (!raw || /^(-|—|－|无|未考|缺考|未录入)$/.test(raw)) return null;
        var m = raw.match(/\d+/);
        if (!m) return null;
        var n = parseInt(m[0], 10);
        return (n >= 1 && n <= 9999) ? n : null;
      }
      var rec = { name: name, 班次: null, 校次: null };
      if (clsIdx >= 0) rec['班次'] = readRank(clsIdx);
      if (schIdx >= 0) rec['校次'] = readRank(schIdx);
      if (genIdx >= 0) { var gr = readRank(genIdx); if (gr !== null) rec[genTarget] = gr; }
      if (rec['班次'] === null && rec['校次'] === null) { invalid++; return; }
      if (seen[name]) {
        dup++;
        var prev = seen[name];
        if (rec['班次'] !== null) prev['班次'] = rec['班次'];
        if (rec['校次'] !== null) prev['校次'] = rec['校次'];
        return;
      }
      seen[name] = rec; out.push(rec);
    });
    if (!out.length) return { error: '没有识别到有效的姓名与名次（名次需为正整数，如 3 或 第3名）' };
    return { list: out, invalid: invalid, dup: dup };
  }

  /* ---------- 8.4 整包备份 / 恢复 / 清空 ---------- */
  function exportFullBackup() {
    var b = B(), st = b.state;
    var out = {
      app: 'headteacher-workbench', version: 1, exportedAt: new Date().toISOString(),
      profile: (state.ws && state.ws.profile) || {},
      className: st.data['班级'] || '', school: st.data['学校'] || '',
      data: st.data, tpl: st.tpl
    };
    var blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '班主任工作台_' + (st.data['班级'] || '班级') + '_' + today() + '.json';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 200);
    toast('已导出完整工作区 JSON，可用于备份或迁移');
  }
  function restoreBackup(obj) {
    var b = B(), st = b.state;
    var data = null, tpl = null, profile = null;
    if (obj && obj.app === 'headteacher-workbench' && obj.data) {
      data = obj.data; tpl = obj.tpl || null; profile = obj.profile || null;
    } else if (obj && Array.isArray(obj['学生'])) {
      // 兼容旧版「导出完整数据 JSON」格式
      data = {
        学校: obj['学校'] || '', 班级: obj['班级'] || '', 选科组合: obj['选科组合'] || '物化生',
        班主任学科: obj['班主任学科'] || '物理', 考试顺序: obj['考试顺序'] || [], 考试标签: obj['考试标签'] || {},
        学生: obj['学生']
      };
      tpl = obj['_模板'] || obj['tpl'] || null;
    } else {
      toast('文件格式不正确：不是本工作台导出的 JSON');
      return;
    }
    if (!Array.isArray(data['学生'])) data['学生'] = [];
    if (!window.confirm('将用备份文件覆盖当前工作区的数据（学生 ' + data['学生'].length + ' 人及全部台账），建议先导出当前数据备份。确定恢复？')) return;
    if (profile) {
      state.ws.profile = Object.assign({}, state.ws.profile || {}, profile);
      window.__HT_WS__.profile = state.ws.profile;
    }
    b.replaceData(data, tpl);
    if (profile && b.applyIdentity) b.applyIdentity(state.ws.profile);
    seatSel = null; seatSwap = null; seatRosterSel = null; seatHist = []; seatFuture = [];
    b.renderNav();
    b.go('home');
    closeImportCenter();
    toast('已从备份恢复，可在各页面查看');
  }
  function resetBlankWorkspace() {
    var b = B();
    if (!window.confirm('将清空当前工作区里的学生、成绩、台账与座位数据（保留工作台名称/学校/班级等身份设置），不可撤销。确定继续？')) return;
    var pf = (state.ws && state.ws.profile) || {};
    var data = b.blankData({ school: pf.school || '', className: pf.class_name || '', subject: pf.subject || (b.state.data && b.state.data['班主任学科']) || '物理', combo: pf.combo || (b.state.data && b.state.data['选科组合']) || '物化生' });
    b.replaceData(data, b.blankTpl());
    seatSel = null; seatSwap = null; seatRosterSel = null; seatHist = []; seatFuture = [];
    b.renderNav();
    b.go('home');
    closeImportCenter();
    toast('已重置为空白工作区');
  }

  /* ============================================================
     9. 排座位模块（全新的手动编辑 + 智能排座）
     ============================================================ */
  var seatSel = null;       // {r,c}
  var seatSwap = null;      // {r,c} 交换起点
  var seatRosterSel = '';   // 侧栏选中的待入座学生姓名
  var seatHist = [], seatFuture = [];
  var seatFocusName = false;

  function rosterList() { var b = B(); return (b && b.students()) || []; }
  function rosterMap() {
    var m = {};
    rosterList().forEach(function (s) { m[s['姓名']] = s; });
    return m;
  }
  function studentNoOf(s) {
    if (!s) return '';
    var no = s['学号'] || s['考号'] || '';
    return String(no).replace(/^-/, '');
  }
  function defaultSeatTable() {
    var st = B().state;
    var n = rosterList().length;
    var cols = 8, rows = Math.max(6, Math.ceil(Math.max(n, 32) / cols));
    return {
      标题: (st.data['班级'] || '我的班级') + '座位表', 更新时间: today(),
      布局: { 行数: rows, 列数: cols, 过道列: [], 走廊: '', 讲台: null, 前门: null, 后门: null },
      座位: []
    };
  }
  function ensureSeatTable() {
    var st = B().state;
    var t = st.tpl['座位表'];
    if (!t || typeof t !== 'object' || !t['布局'] || !Number(t['布局']['行数']) || !Number(t['布局']['列数'])) {
      t = defaultSeatTable(); st.tpl['座位表'] = t;
    }
    var L = t['布局'];
    L['行数'] = clampNum(L['行数'], 1, 16, 6);
    L['列数'] = clampNum(L['列数'], 1, 16, 8);
    if (!Array.isArray(L['过道列'])) L['过道列'] = [];
    L['过道列'] = L['过道列'].map(Number).filter(function (c) { return c >= 1 && c <= L['列数']; });
    if (['left', 'right', 'top', 'bottom'].indexOf(L['走廊']) < 0) L['走廊'] = '';
    if (!Array.isArray(t['座位'])) t['座位'] = [];
    // 规范化：去掉空姓名 / 越界 / 重复坐标记录
    var seen = {}, out = [];
    t['座位'].forEach(function (s) {
      if (!s) return;
      var r = Number(s['行']), c = Number(s['列']);
      var nm = String(s['姓名'] == null ? '' : s['姓名']).trim();
      if (isBlankSeatName(nm)) return;
      if (!(r >= 1 && r <= L['行数'] && c >= 1 && c <= L['列数'])) return;
      var rec = { 行: r, 列: c, 姓名: nm, 学号: String(s['学号'] || ''), sid: String(s['sid'] || ''), 状态: '占用' };
      var key = r + '-' + c;
      if (seen[key] !== undefined) out[seen[key]] = rec; else { seen[key] = out.length; out.push(rec); }
    });
    t['座位'] = out;
    if (!t['标题']) t['标题'] = (st.data['班级'] || '我的班级') + '座位表';
    return t;
  }
  function seatCellKind(L, r, c) {
    if ((L['过道列'] || []).indexOf(c) >= 0) return 'aisle';
    var pd = L['讲台'], fd = L['前门'], bd = L['后门'];
    if (pd && Number(pd['行']) === r && Number(pd['列']) === c) return 'podium';
    if (fd && Number(fd['行']) === r && Number(fd['列']) === c) return 'door';
    if (bd && Number(bd['行']) === r && Number(bd['列']) === c) return 'door';
    return 'seat';
  }
  function seatFrontBottom(L) {
    var pd = L['讲台'];
    return !!(pd && Number(pd['行']) > Number(L['行数']) / 2);
  }
  function corridorLabel(v) {
    return ({ left: '左侧', right: '右侧', top: '上方', bottom: '下方' })[v] || '';
  }
  function seatUsableCells(L) {
    var rows = Number(L['行数']) || 0, cols = Number(L['列数']) || 0;
    var cells = [];
    for (var r = 1; r <= rows; r++) {
      for (var c = 1; c <= cols; c++) {
        if (seatCellKind(L, r, c) === 'seat') cells.push({ r: r, c: c });
      }
    }
    return cells;
  }
  function seatFind(t, r, c) {
    for (var i = 0; i < t['座位'].length; i++) {
      var s = t['座位'][i];
      if (s['行'] === r && s['列'] === c) return s;
    }
    return null;
  }
  function seatSnapshot() {
    var t = ensureSeatTable();
    return JSON.stringify({ 标题: t['标题'], 布局: t['布局'], 座位: t['座位'] });
  }
  function seatPushHistory() {
    var snap = seatSnapshot();
    if (seatHist.length && seatHist[seatHist.length - 1] === snap) return;
    seatHist.push(snap);
    if (seatHist.length > 40) seatHist.shift();
    seatFuture = [];
  }
  function seatRestore(snap) {
    var t = ensureSeatTable(), o = JSON.parse(snap);
    t['标题'] = o['标题']; t['布局'] = o['布局']; t['座位'] = o['座位']; t['更新时间'] = today();
    B().saveTpl();
  }
  function refreshSeat() {
    var R = window.__RENDER__;
    if (R && typeof R.seat === 'function') R.seat();
  }
  function seatSetAt(t, r, c, name, no) {
    var b = B();
    // 同一姓名只保留一个座位（从别处移过来）
    t['座位'] = t['座位'].filter(function (s) { return !(s['姓名'] === name && !(s['行'] === r && s['列'] === c)); });
    t['座位'] = t['座位'].filter(function (s) { return !(s['行'] === r && s['列'] === c); });
    if (!isBlankSeatName(name)) {
      t['座位'].push({ 行: r, 列: c, 姓名: name, 学号: no || '', sid: b.sidOfName(name) || '', 状态: '占用' });
    }
    t['更新时间'] = today();
  }
  function swapSeats(t, r1, c1, r2, c2) {
    var a = seatFind(t, r1, c1), b = seatFind(t, r2, c2);
    if (a) { a['行'] = r2; a['列'] = c2; }
    if (b) { b['行'] = r1; b['列'] = c1; }
    t['更新时间'] = today();
  }

  function seatIssuesOf(t) {
    var L = t['布局'];
    var names = rosterMap();
    var rosterNames = Object.keys(names);
    var count = {}, out = [], seated = {};
    t['座位'].forEach(function (s) {
      count[s['姓名']] = (count[s['姓名']] || 0) + 1;
      seated[s['姓名']] = 1;
      if (rosterNames.length && !names[s['姓名']]) out.push({ bad: false, text: '「' + s['姓名'] + '」不在学生名册中（可直接保留，或在学生管理里补录）' });
    });
    Object.keys(count).forEach(function (n) { if (count[n] > 1) out.push({ bad: true, text: '姓名重复：' + n + '（' + count[n] + ' 个座位）' }); });
    var un = rosterNames.filter(function (n) { return !seated[n]; });
    return { list: out, unseated: un };
  }

  function renderSeatPage() {
    var host = document.getElementById('p-seat');
    if (!host) return;
    var b = B(), st = b.state;
    var t = ensureSeatTable();
    var L = t['布局'];
    var rows = L['行数'], cols = L['列数'];
    var byKey = {};
    t['座位'].forEach(function (s) { byKey[s['行'] + '-' + s['列']] = s; });
    var frontBottom = seatFrontBottom(L);
    var banner = '<div class="seatx-front">讲 台</div>';
    var corridor = ['left', 'right', 'top', 'bottom'].indexOf(L['走廊']) >= 0 ? L['走廊'] : '';
    var corridorHtml = corridor ? '<div class="seatx-corridor ' + corridor + '" title="走廊（不排座）">走廊</div>' : '';

    var gridHtml = '';
    for (var r = 1; r <= rows; r++) {
      for (var c = 1; c <= cols; c++) {
        var kind = seatCellKind(L, r, c);
        if (kind === 'aisle') {
          gridHtml += '<div class="seatx-cell aisle" title="过道（不排座）">过道</div>';
        } else if (kind === 'podium') {
          gridHtml += '<div class="seatx-cell podium">讲台</div>';
        } else if (kind === 'door') {
          var f = L['前门'] && Number(L['前门']['行']) === r && Number(L['前门']['列']) === c;
          gridHtml += '<div class="seatx-cell door">' + (f ? '前门' : '后门') + '</div>';
        } else {
          var s = byKey[r + '-' + c];
          var cls = 'seatx-cell' + (s ? '' : ' empty');
          if (seatSel && seatSel.r === r && seatSel.c === c) cls += ' sel';
          if (seatSwap && seatSwap.r === r && seatSwap.c === c) cls += ' swapfrom';
          gridHtml += '<div class="' + cls + '" data-r="' + r + '" data-c="' + c + '" draggable="true" role="button" tabindex="0" title="' +
            esc((s ? s['姓名'] : '空座位') + '（' + r + '行' + c + '列）') + '">' +
            '<span class="idx">' + r + '-' + c + '</span>' +
            '<span class="nm">' + (s ? esc(s['姓名']) : '空') + '</span>' +
            (s && s['学号'] ? '<span class="no">' + esc(s['学号']) + '</span>' : '') +
            '</div>';
        }
      }
    }

    // 当前选中座位编辑器
    var editorHtml = '';
    var selSeat = null, selKind = '';
    if (seatSel) {
      selKind = seatCellKind(L, seatSel.r, seatSel.c);
      selSeat = byKey[seatSel.r + '-' + seatSel.c] || null;
    }
    if (seatSel && selKind === 'seat') {
      var rosterDatalist = rosterList().map(function (s) { return '<option value="' + esc(s['姓名']) + '">' + esc(studentNoOf(s)) + '</option>'; }).join('');
      editorHtml =
        '<div class="seatx-editor">' +
        '<div class="row"><span class="who">座位 ' + seatSel.r + '-' + seatSel.c + '</span>' +
        '<span class="tip" style="margin:0">直接修改姓名 / 学号后点「保存」；也可拖动卡片到其他座位，或点「与…交换」再点目标座位</span></div>' +
        '<div class="row">' +
        '<input id="sxName" type="text" list="sxRosterList" maxlength="20" value="' + esc(selSeat ? selSeat['姓名'] : '') + '" placeholder="输入姓名（可直接手填）" autocomplete="off">' +
        '<input id="sxNo" type="text" maxlength="24" value="' + esc(selSeat ? selSeat['学号'] : '') + '" placeholder="学号（选填，自动带出）">' +
        '<button class="btn sm" id="sxSave" type="button">保存</button>' +
        '<button class="btn line sm" id="sxSwapStart" type="button">' + (seatSwap ? '取消交换' : '与…交换') + '</button>' +
        '<button class="btn gray sm" id="sxClearSeat" type="button">清空此座</button>' +
        '<button class="btn gray sm" id="sxCloseEdit" type="button">关闭</button>' +
        '</div>' +
        '<datalist id="sxRosterList">' + rosterDatalist + '</datalist>' +
        '<div class="tip">姓名不在名册中也可以直接排入（会提示未匹配，不影响保存）；从名册选姓名时会自动带出学号。</div>' +
        '</div>';
    } else if (seatSwap && seatSel && selKind !== 'seat') {
      editorHtml = '<div class="seatx-editor"><div class="row"><span class="tip" style="margin:0">请点击另一个「座位」完成交换。</span><button class="btn gray sm" id="sxSwapStart" type="button">取消交换</button></div></div>';
    }

    // 侧栏：未排座学生
    var iss = seatIssuesOf(t);
    var roster = rosterList();
    var chips = iss.unseated.map(function (nm) {
      return '<span class="seatx-chip' + (seatRosterSel === nm ? ' on' : '') + '" data-roster="' + esc(nm) + '" draggable="true" title="点击后再点座位放置，或直接拖到座位上">' + esc(nm) + '</span>';
    }).join('');
    var emptyCount = seatUsableCells(L).length - t['座位'].length;
    var issuesHtml = '';
    if (iss.list.length) issuesHtml += iss.list.slice(0, 6).map(function (x) { return '<div' + (x.bad ? ' class="bad"' : '') + '>· ' + esc(x.text) + '</div>'; }).join('');
    var sideHtml =
      '<div class="card seatx-side">' +
      '<h4>未排座学生 <span class="cnt">' + iss.unseated.length + ' / ' + roster.length + '</span></h4>' +
      '<div class="seatx-unseated">' + (chips || '<div class="seatx-empty-tip">' + (roster.length ? '名册里的学生都已排座。' : '名册为空：可直接点击左侧座位手填姓名，或点「导入」粘贴学生名单。') + '</div>') + '</div>' +
      '<div class="sum">' +
      '<div><b>' + t['座位'].length + '</b><span>已排座</span></div>' +
      '<div><b>' + Math.max(0, emptyCount) + '</b><span>空座位</span></div>' +
      '<div><b>' + roster.length + '</b><span>名册人数</span></div>' +
      '<div><b>' + iss.list.length + '</b><span>提示 / 冲突</span></div>' +
      '</div>' +
      (issuesHtml ? '<div class="seatx-issues">' + issuesHtml + '</div>' : '') +
      '<div class="seatx-empty-tip" style="margin-top:10px">小提示：点击学生姓名选中，再点任一空座位即可入座；桌面上可直接把学生拖进座位，把座位拖到另一个座位完成交换。</div>' +
      '</div>';

    var sub = '直接点击座位改姓名 · 拖拽或两次点击交换 · 自动排座 · 布局可自定义';
    host.innerHTML =
      '<div class="page-title"><h2>排座位</h2><span class="sub">' + esc(sub) + '</span></div>' +
      '<div class="card">' +
      '<div class="card-h"><h3 id="sxTitle">' + esc(t['标题'] || '班级座位表') + '</h3>' +
      '<span class="tag">' + rows + ' 行 × ' + cols + ' 列' + (L['过道列'].length ? ' · 过道列 ' + L['过道列'].join('、') : '') + (corridor ? ' · 走廊：' + corridorLabel(corridor) : '') + '</span>' +
      '<span class="sp"></span>' +
      '<button class="btn line sm" id="sxLayout" type="button">布局设置</button>' +
      '<button class="btn gray sm" id="sxUndo" type="button"' + (seatHist.length ? '' : ' disabled') + '>撤销</button>' +
      '<button class="btn gray sm" id="sxRedo" type="button"' + (seatFuture.length ? '' : ' disabled') + '>重做</button>' +
      '<button class="btn gray sm" id="sxPrint" type="button">打印</button>' +
      '</div>' +
      '<div class="seatx-toolbar">' +
      '<button class="btn sm" data-sxact="order" type="button">按名册顺序排座</button>' +
      '<button class="btn sm" data-sxact="random" type="button">随机排座</button>' +
      '<button class="btn sm" data-sxact="snake" type="button">按成绩蛇形排座</button>' +
      '<button class="btn line sm" data-sxact="pair" type="button">优困同桌搭配</button>' +
      '<span class="tb-sep"></span>' +
      '<button class="btn gray sm" data-sxact="import" type="button">导入座位表</button>' +
      '<button class="btn gray sm" data-sxact="export" type="button">导出 CSV</button>' +
      '<button class="btn gray sm" data-sxact="copy" type="button">复制座位表</button>' +
      '<button class="btn gray sm" data-sxact="clear" type="button">清空座位</button>' +
      '</div>' +
      '<div class="seatx-wrap">' +
      '<div class="seatx-main">' +
      '<div class="seatx-board">' + (frontBottom ? '' : banner) +
      '<div class="seatx-room' + (corridor ? ' corridor-' + corridor : '') + '">' +
      ((corridor === 'left' || corridor === 'top') ? corridorHtml : '') +
      '<div class="seatx-grid-wrap"><div class="seatx-grid" style="grid-template-columns:repeat(' + cols + ',minmax(68px,1fr))">' + gridHtml + '</div></div>' +
      ((corridor === 'right' || corridor === 'bottom') ? corridorHtml : '') +
      '</div>' +
      (frontBottom ? banner : '') + '</div>' +
      '<div class="seatx-legend"><span><i style="background:var(--card)"></i>已排座</span><span><i style="background:rgba(238,246,240,.6);border-style:dashed"></i>空座位</span><span><i style="background:var(--blue-50,#EEF6F0)"></i>讲台 / 门</span><span><i style="background:repeating-linear-gradient(135deg,rgba(20,122,78,.25) 0 3px,transparent 3px 6px)"></i>走廊</span><span>点击座位可直接编辑；桌面端可拖拽交换</span></div>' +
      editorHtml +
      '</div>' + sideHtml + '</div></div>';
    bindSeatPage(host, t);
    if (seatFocusName) {
      seatFocusName = false;
      var inp = $('sxName'); if (inp) { try { inp.focus(); inp.select(); } catch (e) {} }
    }
  }

  function bindSeatPage(host, t) {
    var b = B();
    function findCell(el) { return el && el.getAttribute ? { r: Number(el.getAttribute('data-r')), c: Number(el.getAttribute('data-c')) } : null; }

    qsa('.seatx-cell[data-r]', host).forEach(function (el) {
      var pos = findCell(el);
      el.onclick = function () { onSeatCellClick(pos.r, pos.c); };
      el.onkeydown = function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSeatCellClick(pos.r, pos.c); } };
      el.ondragstart = function (e) {
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          e.dataTransfer.setData('text/plain', 'seat:' + pos.r + ',' + pos.c);
        }
        el.classList.add('dragging');
      };
      el.ondragend = function () { el.classList.remove('dragging'); };
      el.ondragover = function (e) { e.preventDefault(); el.classList.add('dragover'); };
      el.ondragleave = function () { el.classList.remove('dragover'); };
      el.ondrop = function (e) {
        e.preventDefault(); el.classList.remove('dragover');
        var raw = '';
        try { raw = e.dataTransfer.getData('text/plain') || ''; } catch (err) {}
        handleSeatDrop(raw, pos.r, pos.c);
      };
    });
    qsa('.seatx-chip[data-roster]', host).forEach(function (el) {
      var nm = el.getAttribute('data-roster');
      el.onclick = function () {
        seatRosterSel = (seatRosterSel === nm) ? '' : nm;
        seatSwap = null;
        refreshSeat();
        if (seatRosterSel) toast('已选中 ' + nm + '，请点击一个座位放置');
      };
      el.ondragstart = function (e) {
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'copy';
          e.dataTransfer.setData('text/plain', 'roster:' + nm);
        }
      };
    });

    if ($('sxLayout')) $('sxLayout').onclick = openLayoutModal;
    if ($('sxUndo')) $('sxUndo').onclick = function () {
      if (!seatHist.length) return;
      seatFuture.push(seatSnapshot());
      seatRestore(seatHist.pop());
      seatSel = null; seatSwap = null;
      refreshSeat(); toast('已撤销');
    };
    if ($('sxRedo')) $('sxRedo').onclick = function () {
      if (!seatFuture.length) return;
      seatHist.push(seatSnapshot());
      seatRestore(seatFuture.pop());
      seatSel = null; seatSwap = null;
      refreshSeat(); toast('已重做');
    };
    if ($('sxPrint')) $('sxPrint').onclick = printSeat;
    qsa('[data-sxact]', host).forEach(function (btn) {
      btn.onclick = function () {
        var act = btn.getAttribute('data-sxact');
        if (act === 'import') { openImportCenter('seat'); }
        else if (act === 'export') exportSeatCsv();
        else if (act === 'copy') copySeatTable();
        else if (act === 'clear') clearAllSeats();
        else autoArrange(act);
      };
    });

    // 编辑器按钮
    if ($('sxSave')) $('sxSave').onclick = saveSeatEditor;
    if ($('sxCloseEdit')) $('sxCloseEdit').onclick = function () { seatSel = null; refreshSeat(); };
    if ($('sxClearSeat')) $('sxClearSeat').onclick = function () {
      if (!seatSel) return;
      seatPushHistory();
      var tt = ensureSeatTable();
      tt['座位'] = tt['座位'].filter(function (s) { return !(s['行'] === seatSel.r && s['列'] === seatSel.c); });
      tt['更新时间'] = today();
      b.saveTpl(); refreshSeat(); toast('已清空该座位');
    };
    if ($('sxSwapStart')) $('sxSwapStart').onclick = function () {
      if (seatSwap) { seatSwap = null; refreshSeat(); toast('已取消交换'); return; }
      if (!seatSel) return;
      seatSwap = { r: seatSel.r, c: seatSel.c };
      refreshSeat();
      toast('请点击另一个座位完成交换');
    };
    if ($('sxName')) {
      $('sxName').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveSeatEditor(); } });
      $('sxName').addEventListener('change', function () {
        // 从名册选中姓名时自动填充学号
        var nm = $('sxName').value.trim();
        var m = rosterMap()[nm];
        if (m && $('sxNo') && !$('sxNo').value.trim()) $('sxNo').value = studentNoOf(m);
      });
    }
    if ($('sxNo')) $('sxNo').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); saveSeatEditor(); } });
  }

  function onSeatCellClick(r, c) {
    var b = B(), t = ensureSeatTable();
    if (seatCellKind(t['布局'], r, c) !== 'seat') return;
    if (seatSwap) {
      if (seatSwap.r === r && seatSwap.c === c) { seatSwap = null; refreshSeat(); return; }
      seatPushHistory();
      swapSeats(t, seatSwap.r, seatSwap.c, r, c);
      b.saveTpl();
      seatSwap = null; seatSel = { r: r, c: c };
      refreshSeat(); toast('已交换座位');
      return;
    }
    if (seatRosterSel) {
      var nm = seatRosterSel;
      var m = rosterMap()[nm] || {};
      seatPushHistory();
      seatSetAt(t, r, c, nm, studentNoOf(m));
      b.saveTpl();
      seatRosterSel = ''; seatSel = { r: r, c: c };
      refreshSeat(); toast('已把「' + nm + '」排入 ' + r + '-' + c + ' 座位');
      return;
    }
    seatSel = { r: r, c: c };
    seatFocusName = true;
    refreshSeat();
  }
  function handleSeatDrop(raw, r, c) {
    var b = B(), t = ensureSeatTable();
    if (seatCellKind(t['布局'], r, c) !== 'seat') return;
    if (raw.indexOf('seat:') === 0) {
      var p = raw.slice(5).split(',');
      var r1 = Number(p[0]), c1 = Number(p[1]);
      if (!(r1 && c1) || (r1 === r && c1 === c)) return;
      seatPushHistory(); swapSeats(t, r1, c1, r, c); b.saveTpl();
      seatSel = { r: r, c: c }; seatSwap = null; refreshSeat(); toast('已交换座位');
    } else if (raw.indexOf('roster:') === 0) {
      var nm = raw.slice(7);
      if (!nm) return;
      var m = rosterMap()[nm] || {};
      seatPushHistory(); seatSetAt(t, r, c, nm, studentNoOf(m)); b.saveTpl();
      seatSel = { r: r, c: c }; seatRosterSel = ''; refreshSeat(); toast('已把「' + nm + '」排入座位');
    }
  }
  function saveSeatEditor() {
    if (!seatSel) return;
    var b = B(), t = ensureSeatTable();
    var name = ($('sxName') ? $('sxName').value : '').trim();
    var no = ($('sxNo') ? $('sxNo').value : '').trim();
    if (name === '空') name = '';
    seatPushHistory();
    if (!name) {
      t['座位'] = t['座位'].filter(function (s) { return !(s['行'] === seatSel.r && s['列'] === seatSel.c); });
      t['更新时间'] = today();
      b.saveTpl(); refreshSeat(); toast('已清空该座位');
      return;
    }
    var m = rosterMap()[name];
    if (m && !no) no = studentNoOf(m);
    // 姓名重复提示（仍允许保存）
    var dup = t['座位'].some(function (s) { return s['姓名'] === name && !(s['行'] === seatSel.r && s['列'] === seatSel.c); });
    seatSetAt(t, seatSel.r, seatSel.c, name, no);
    b.saveTpl(); refreshSeat();
    toast(dup ? '已保存（注意：名册中「' + name + '」出现了多个座位）' : '座位已保存');
  }

  /* ---------- 智能排座 ---------- */
  function shuffleArr(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function totalOf(ev) {
    if (!ev) return null;
    var t = ev['计算总分'];
    if (t == null) t = ev['赋分总分'];
    if (t == null) t = ev['总分'];
    if (t == null || t === '' || isNaN(Number(t))) return null;
    return Number(t);
  }
  function latestExamKey() {
    var b = B(); var ex = (b.getEXAMS() || []).slice();
    for (var i = ex.length - 1; i >= 0; i--) {
      var e = ex[i];
      var has = rosterList().some(function (s) { return s['考试'] && totalOf(s['考试'][e]) !== null; });
      if (has) return e;
    }
    return ex[ex.length - 1] || '';
  }
  function orderByScore(names, asc) {
    var map = rosterMap(), ex = latestExamKey();
    var arr = names.map(function (n) {
      var s = map[n] || {};
      var ev = (s['考试'] || {})[ex] || {};
      return { name: n, score: totalOf(ev) };
    });
    arr.sort(function (a, b) {
      if (a.score === null && b.score === null) return 0;
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return asc ? a.score - b.score : b.score - a.score;
    });
    return arr.map(function (x) { return x.name; });
  }
  function deskPairs(L) {
    var cells = seatUsableCells(L);
    var byRow = {};
    cells.forEach(function (p) { (byRow[p.r] = byRow[p.r] || []).push(p); });
    var pairs = [];
    Object.keys(byRow).map(Number).sort(function (a, b) { return a - b; }).forEach(function (r) {
      var arr = byRow[r].slice().sort(function (a, b) { return a.c - b.c; });
      var seg = [];
      function flush() {
        for (var i = 0; i < seg.length; i += 2) {
          if (seg[i + 1]) pairs.push([seg[i], seg[i + 1]]); else pairs.push([seg[i], null]);
        }
        seg = [];
      }
      for (var i = 0; i < arr.length; i++) {
        if (i > 0 && arr[i].c !== arr[i - 1].c + 1) flush();
        seg.push(arr[i]);
      }
      flush();
    });
    return pairs;
  }
  function autoArrange(kind) {
    var b = B(), t = ensureSeatTable();
    var roster = rosterList();
    var names = roster.map(function (s) { return s['姓名']; });
    if (!names.length) { toast('名册为空：请先点「导入」粘贴学生名单，或直接点击座位手填姓名'); return; }
    var L = t['布局'];
    var cells = seatUsableCells(L);
    if (!cells.length) { toast('当前布局没有可用座位，请先点「布局设置」调整行列'); return; }
    seatPushHistory();
    var map = rosterMap();
    var place = cells.slice();
    var order;
    if (kind === 'order') order = names.slice();
    else if (kind === 'random') order = shuffleArr(names.slice());
    else if (kind === 'snake') {
      order = orderByScore(names, false);
      // 蛇形：奇数排反向，避免相邻两排优生扎堆在同一侧
      var byRow = {}, rowKeys = [];
      cells.forEach(function (p) { if (!byRow[p.r]) { byRow[p.r] = []; rowKeys.push(p.r); } byRow[p.r].push(p); });
      place = [];
      rowKeys.forEach(function (rk, idx) {
        var arr = byRow[rk].slice();
        if (idx % 2 === 1) arr.reverse();
        place = place.concat(arr);
      });
      var hasScore = roster.some(function (s) { var ev = (s['考试'] || {})[latestExamKey()] || {}; return totalOf(ev) !== null; });
      if (!hasScore) toast('提示：当前还没有成绩，蛇形排座将按名册顺序处理');
    } else if (kind === 'pair') {
      var sorted = orderByScore(names, false);
      var n = sorted.length;
      var studentPairs = [];
      for (var i = 0; i < Math.floor(n / 2); i++) studentPairs.push([sorted[i], sorted[n - 1 - i]]);
      if (n % 2) studentPairs.push([sorted[Math.floor(n / 2)], null]);
      var cellPairs = deskPairs(L);
      t['座位'] = [];
      var pi = 0;
      studentPairs.forEach(function (pr) {
        if (pi >= cellPairs.length) return;
        var cp = cellPairs[pi++];
        function put(p, name) {
          if (!p || !name) return;
          var m = map[name] || {};
          t['座位'].push({ 行: p.r, 列: p.c, 姓名: name, 学号: studentNoOf(m), sid: b.sidOfName(name) || '', 状态: '占用' });
        }
        put(cp[0], pr[0]);
        if (pr[1]) put(cp[1], pr[1]);
      });
      t['更新时间'] = today();
      b.saveTpl(); refreshSeat();
      var seatedN = t['座位'].length;
      toast('已按「优困同桌」智能搭配 ' + seatedN + ' 人' + (n > seatedN ? '，' + (n - seatedN) + ' 人暂无座位' : '') + '（可撤销）');
      return;
    } else order = names.slice();
    t['座位'] = [];
    order.forEach(function (nm, idx) {
      if (idx >= place.length) return;
      var p = place[idx];
      var m = map[nm] || {};
      t['座位'].push({ 行: p.r, 列: p.c, 姓名: nm, 学号: studentNoOf(m), sid: b.sidOfName(nm) || '', 状态: '占用' });
    });
    t['更新时间'] = today();
    b.saveTpl(); refreshSeat();
    var label = { order: '按名册顺序排座', random: '随机排座', snake: '按成绩蛇形排座' }[kind] || '排座';
    var over = order.length - place.length;
    toast('已' + label + (over > 0 ? '，另有 ' + over + ' 人无座位（可在布局设置增加行列）' : '') + '（可撤销）');
  }
  function clearAllSeats() {
    var b = B(), t = ensureSeatTable();
    if (!t['座位'].length) { toast('当前没有已排座位'); return; }
    if (!window.confirm('确定清空全部 ' + t['座位'].length + ' 个座位安排？（可点「撤销」恢复）')) return;
    seatPushHistory();
    t['座位'] = []; t['更新时间'] = today();
    b.saveTpl(); seatSel = null; seatSwap = null; refreshSeat();
    toast('已清空全部座位（可撤销）');
  }
  function seatCsv(t) {
    var lines = ['行,列,姓名,学号'];
    t['座位'].slice().sort(function (a, b) { return a['行'] - b['行'] || a['列'] - b['列']; }).forEach(function (s) {
      lines.push([s['行'], s['列'], csvCell(s['姓名']), csvCell(s['学号'] || '')].join(','));
    });
    return '\ufeff' + lines.join('\r\n');
  }
  function csvCell(v) {
    v = String(v == null ? '' : v);
    return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function exportSeatCsv() {
    var t = ensureSeatTable(), st = B().state;
    downloadText('座位表_' + (st.data['班级'] || '班级') + '_' + today() + '.csv', seatCsv(t));
    toast('已导出座位表 CSV');
  }
  function copySeatTable() {
    var t = ensureSeatTable();
    var lines = [t['标题'] + '（' + t['布局']['行数'] + ' 行 × ' + t['布局']['列数'] + ' 列' + (t['布局']['走廊'] ? ' · 走廊：' + corridorLabel(t['布局']['走廊']) : '') + '）', '行\t列\t姓名\t学号'];
    t['座位'].slice().sort(function (a, b) { return a['行'] - b['行'] || a['列'] - b['列']; }).forEach(function (s) {
      lines.push([s['行'], s['列'], s['姓名'], s['学号'] || ''].join('\t'));
    });
    var txt = lines.join('\n');
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = txt; ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast('座位表已复制到剪贴板'); } catch (e) { toast('复制失败，请使用导出 CSV'); }
      document.body.removeChild(ta);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(function () { toast('座位表已复制到剪贴板'); }, fallback);
    } else fallback();
  }
  function printSeat() {
    document.body.classList.add('seatx-printing');
    function done() { document.body.classList.remove('seatx-printing'); window.removeEventListener('afterprint', done); }
    window.addEventListener('afterprint', done);
    try { window.print(); } catch (e) {}
    setTimeout(function () { document.body.classList.remove('seatx-printing'); }, 1500);
  }
  function markerVal(rId, cId) {
    var r = parseInt(($(rId) || {}).value, 10), c = parseInt(($(cId) || {}).value, 10);
    if (!(r > 0 && c > 0)) return null;
    return { 行: r, 列: c };
  }
  function bindLayoutModalDelegates() {}
  function openLayoutModal() {
    var b = B(), t = ensureSeatTable(), L = t['布局'];
    var old = $('sxLayoutModal'); if (old) old.remove();
    var aisles = (L['过道列'] || []).slice();
    function selHtml(id, label, mk, maxR, maxC) {
      var r = mk ? mk['行'] : 0, c = mk ? mk['列'] : 0;
      return '<div><label>' + label + '（行 / 列，填 0 表示不设置）</label><div style="display:flex;gap:6px">' +
        '<input type="number" id="' + id + 'R" min="0" max="' + maxR + '" value="' + (r || 0) + '" style="width:74px">' +
        '<input type="number" id="' + id + 'C" min="0" max="' + maxC + '" value="' + (c || 0) + '" style="width:74px"></div></div>';
    }
    var wrapD = document.createElement('div');
    wrapD.className = 'ht-modal show'; wrapD.id = 'sxLayoutModal';
    wrapD.innerHTML =
      '<div class="ht-modal-card" style="width:min(640px,100%)">' +
      '<div class="ht-modal-head"><h3>座位表布局设置</h3><span class="sub">行列 / 过道 / 走廊 / 讲台 / 门</span><button class="ht-modal-close" data-sxclose type="button" aria-label="关闭">×</button></div>' +
      '<div class="ht-modal-body">' +
      '<div class="ht-set-grid">' +
      '<div class="full"><label for="sxLTitle">座位表标题</label><input type="text" id="sxLTitle" maxlength="30" value="' + esc(t['标题'] || '') + '"></div>' +
      '<div><label for="sxLRows">行数（1-12）</label><input type="number" id="sxLRows" min="1" max="12" value="' + L['行数'] + '"></div>' +
      '<div><label for="sxLCols">列数（1-16）</label><input type="number" id="sxLCols" min="1" max="16" value="' + L['列数'] + '"></div>' +
      '<div class="full"><label for="sxLCorridor">走廊位置（教室外的走廊，不排座）</label><select id="sxLCorridor">' +
      [['', '无'], ['left', '左侧（左边靠走廊）'], ['right', '右侧（右边靠走廊）'], ['top', '上方（上边靠走廊）'], ['bottom', '下方（下边靠走廊）']].map(function (o) {
        return '<option value="' + o[0] + '"' + ((L['走廊'] || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
      }).join('') +
      '</select></div>' +
      '</div>' +
      '<div class="ht-sec-title" style="margin-top:2px">过道列（选中后该列不排座）</div>' +
      '<div class="ht-accents" id="sxLAisles" style="gap:6px"></div>' +
      '<div class="ht-sec-title">讲台 / 前门 / 后门位置</div>' +
      '<div class="ht-set-grid">' + selHtml('sxLPodium', '讲台', L['讲台'], 12, 16) + selHtml('sxLFront', '前门', L['前门'], 12, 16) + selHtml('sxLBack', '后门', L['后门'], 12, 16) + '</div>' +
      '<div class="ht-banner">修改行列后，超出新范围的座位会被移除；把讲台 / 门 / 过道设在已排座的格子上也会移除对应座位（可用「撤销」恢复）。</div>' +
      '<div class="ht-error" id="sxLErr"></div>' +
      '<div class="row" style="display:flex;gap:8px;margin-top:10px"><button class="btn" id="sxLApply" type="button">应用布局</button><button class="btn gray" data-sxclose type="button">取消</button></div>' +
      '</div></div>';
    document.body.appendChild(wrapD);

    function drawAisles() {
      var cols = clampNum(($('sxLCols') || {}).value, 1, 16, 8);
      var box = $('sxLAisles'); if (!box) return;
      box.innerHTML = '';
      for (var c = 1; c <= cols; c++) {
        (function (c) {
          var b2 = document.createElement('button');
          b2.type = 'button';
          b2.className = 'ht-chip' + (aisles.indexOf(c) >= 0 ? ' on' : '');
          b2.textContent = '第 ' + c + ' 列';
          b2.onclick = function () {
            var idx = aisles.indexOf(c);
            if (idx >= 0) aisles.splice(idx, 1); else aisles.push(c);
            aisles.sort(function (x, y) { return x - y; });
            drawAisles();
          };
          box.appendChild(b2);
        })(c);
      }
    }
    drawAisles();
    if ($('sxLCols')) $('sxLCols').onchange = drawAisles;
    qsa('[data-sxclose]', wrapD).forEach(function (x) { x.onclick = function () { wrapD.remove(); }; });
    wrapD.addEventListener('click', function (e) { if (e.target === wrapD) wrapD.remove(); });
    if ($('sxLApply')) $('sxLApply').onclick = function () {
      var errEl = $('sxLErr'); errEl.textContent = '';
      var rows = clampNum($('sxLRows').value, 1, 12, 6);
      var cols = clampNum($('sxLCols').value, 1, 16, 8);
      var pd = markerVal('sxLPodiumR', 'sxLPodiumC');
      var fd = markerVal('sxLFrontR', 'sxLFrontC');
      var bd = markerVal('sxLBackR', 'sxLBackC');
      function chk(mk, label) {
        if (!mk) return '';
        if (mk['行'] > rows || mk['列'] > cols) return label + '位置超出新的行列范围';
        return '';
      }
      var errs = [chk(pd, '讲台'), chk(fd, '前门'), chk(bd, '后门')].filter(Boolean);
      if (errs.length) { errEl.textContent = errs.join('；'); return; }
      var corridorVal = $('sxLCorridor').value || '';
      if (['left', 'right', 'top', 'bottom'].indexOf(corridorVal) < 0) corridorVal = '';
      var newL = {
        行数: rows, 列数: cols,
        过道列: aisles.filter(function (c) { return c >= 1 && c <= cols; }),
        走廊: corridorVal,
        讲台: pd, 前门: fd, 后门: bd
      };
      // 两个标记不能重叠
      var marks = [];
      [['讲台', pd], ['前门', fd], ['后门', bd]].forEach(function (x) {
        if (x[1]) marks.push(x[1]['行'] + '-' + x[1]['列']);
      });
      if (new Set(marks).size !== marks.length) { errEl.textContent = '讲台 / 前门 / 后门不能放在同一格'; return; }
      seatPushHistory();
      var before = t['座位'].length;
      var title = ($('sxLTitle').value || '').trim() || t['标题'];
      t['标题'] = title; t['布局'] = newL; t['更新时间'] = today();
      t['座位'] = t['座位'].filter(function (s) {
        return s['行'] <= rows && s['列'] <= cols && seatCellKind(newL, s['行'], s['列']) === 'seat';
      });
      var dropped = before - t['座位'].length;
      b.saveTpl();
      wrapD.remove();
      seatSel = null; seatSwap = null;
      refreshSeat();
      toast('布局已更新' + (dropped ? '，移除 ' + dropped + ' 个越界或特殊格座位（可撤销）' : ''));
    };
  }

  /* ============================================================
     10. 兜底导出（便于调试）
     ============================================================ */
  window.__HT_EXTRA__ = {
    state: state, openImportCenter: openImportCenter, openLayoutModal: openLayoutModal,
    renderSeatPage: renderSeatPage, resetBlankWorkspace: resetBlankWorkspace,
    parseStudentText: parseStudentText, parseSeatText: parseSeatText, flushSave: flushSave, restoreBackup: restoreBackup,
    parseRankText: parseRankText, parseGradeRank: parseGradeRank, mountScoreRankUI: mountScoreRankUI, rankUi: rankUi,
    scoreTplRows: scoreTplRows, rowsToCsvText: rowsToCsvText, rowsToTsvText: rowsToTsvText, rankField: rankField
  };
})();
