/*
 * demo-render.js — 统一演示渲染器
 * 按内容的 render_mode 分派：config / html / package。
 * 所有第三方动画都在 iframe sandbox 中运行，隔离主站数据。
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var $ = function (id) { return document.getElementById(id); };

  // 解析演示地址：新规范 /demo/<顺序编号>-<slug>；兼容旧 /demo.html?id=<内部ID>
  function getContentTarget() {
    var m = window.location.pathname.match(/\/demo\/(\d+)(?:-[^/]*)?\/?$/);
    var p = new URLSearchParams(window.location.search);
    return {
      pubNo: m ? Number(m[1]) : null,
      legacyId: p.get('id') && /^\d+$/.test(p.get('id')) ? Number(p.get('id')) : null
    };
  }

  // 课程章节跳转会带 course 参数，提供返回课程的入口
  function applyCourseLink() {
    var a = $('backCourse'); if (!a) return;
    var course = new URLSearchParams(window.location.search).get('course');
    if (course && /^\d+$/.test(course)) {
      a.href = '/course/' + course;
      a.hidden = false;
    }
  }

  function setMode(mode) {
    var badge = $('modeBadge');
    var map = {
      config: ['引擎演示', '物理模型驱动的交互演示'],
      html: ['HTML 代码', '单文件动画，沙箱隔离运行'],
      package: ['文件包', '多文件工程，从入口页启动']
    };
    var m = map[mode] || ['未知', ''];
    badge.textContent = m[0];
    $('renderHint').textContent = m[1];
  }

  // 创建统一 iframe：sameOrigin 仅给本地可信资源使用，srcdoc 代码保持隔离
  function makeIframe(attrs, sameOrigin) {
    var f = document.createElement('iframe');
    var sandbox = 'allow-scripts allow-forms allow-modals allow-popups';
    if (sameOrigin) sandbox += ' allow-same-origin';
    f.setAttribute('sandbox', sandbox);
    f.setAttribute('referrerpolicy', 'no-referrer');
    Object.keys(attrs || {}).forEach(function (k) { f.setAttribute(k, attrs[k]); });
    return f;
  }

  function renderHtml(code) {
    var stage = $('renderStage'); stage.innerHTML = '';
    // GeoGebra 章资源：html_code 是单个指向 /geogebra/*.html 的 iframe。
    // 必须用 src 直接加载，否则 srcdoc 下相对路径与 GeoGebra 引擎无法解析。
    var ggb = String(code || '').match(/<iframe[^>]*src="([^"]*\/geogebra\/[^"]+)"[^>]*>/i);
    if (ggb) {
      var gf = makeIframe({ title: 'GeoGebra 动画演示', src: ggb[1] }, true);
      stage.appendChild(gf);
      return;
    }
    var f = makeIframe({ title: 'HTML 动画演示' }, false);
    // srcdoc 里补基础样式，避免空白
    f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8">' +
      '<style>body{margin:0;font-family:sans-serif}html,body{height:100%}</style></head><body>' +
      code + '</body></html>';
    stage.appendChild(f);
  }

  async function renderPackage(assetDir, entryFile, contentId) {
    var stage = $('renderStage'); stage.innerHTML = '';
    $('renderError').hidden = true;

    // 缺入口时：自动从资源列表发现 HTML，避免直接报错
    if (assetDir && !entryFile && contentId) {
      try {
        var r = await window.Visitor.api('/api/assets/list?content_id=' + encodeURIComponent(contentId));
        if (r.code === 0 && r.data && r.data.files) {
          var htmls = r.data.files.filter(function (f) { return /\.html?$/i.test(f); });
          var found = htmls.find(function (h) { return /(^|\/)index\.html?$/i.test(h); })
            || htmls.find(function (h) { return h.indexOf('/') < 0; }) || htmls[0];
          if (found) entryFile = found;
        }
      } catch (e) { /* 发现失败则走下方提示 */ }
    }

    if (!assetDir || !entryFile) {
      var stale = document.getElementById('openNewWindowLink');
      if (stale) stale.remove();
      $('renderError').hidden = false;
      $('renderError').innerHTML = '<b>文件包缺少入口页</b><br>' +
        '该动画包里没有找到 HTML 文件。请在管理后台：内容管理 → 编辑此演示 → 动画来源选「ZIP 文件包」→ 重新上传含 index.html 的文件包；' +
        '或确认压缩包内有 index.html 后重新上传。';
      return;
    }
    var url = '/assets/' + encodeURIComponent(assetDir) + '/' + entryFile.split('/').map(encodeURIComponent).join('/');
    var f = makeIframe({ title: '文件包动画演示', src: url }, true);
    stage.appendChild(f);
    // 新窗口兜底：sandbox 下 fetch/XHR 受限，复杂动画可在独立窗口完整运行
    var old = document.getElementById('openNewWindowLink');
    if (old) old.remove();
    var link = document.createElement('a');
    link.id = 'openNewWindowLink';
    link.className = 'btn sm';
    link.style.cssText = 'margin-top:10px;display:inline-block';
    link.href = url; link.target = '_blank'; link.rel = 'noopener';
    link.textContent = '在新窗口打开完整动画 ↗';
    $('renderStage').after(link);
  }

  // 受保护演示：统一用短时票据加载加密视图（html / package 都不再暴露原始源码地址）
  async function renderProtected(c) {
    var stage = $('renderStage');
    stage.innerHTML = '';
    var oldErr = $('renderError'); if (oldErr) oldErr.hidden = true;
    var stale = document.getElementById('openNewWindowLink'); if (stale) stale.remove();
    if (!window.Shield) throw new Error('资源保护组件未加载，请刷新页面');
    var t = await window.Shield.contentTicket(c.id);
    var f = makeIframe({
      title: c.render_mode === 'package' ? '文件包动画演示' : '动画演示',
      src: t.url
    }, true);
    stage.appendChild(f);
    if (c.render_mode === 'package') {
      var link = document.createElement('a');
      link.id = 'openNewWindowLink';
      link.className = 'btn sm';
      link.style.cssText = 'margin-top:10px;display:inline-block';
      link.href = t.url; link.target = '_blank'; link.rel = 'noopener';
      link.textContent = '在新窗口打开完整动画 ↗';
      stage.after(link);
    }
  }

  function renderConfig(content) {
    var stage = $('renderStage'); stage.innerHTML = '';
    var box = document.createElement('div');
    box.style.cssText = 'display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;gap:14px;text-align:center;padding:30px';
    box.innerHTML =
      '<div style="font-size:15px;font-weight:600">这是物理模型驱动的交互演示</div>' +
      '<div style="font-size:13px;color:var(--c-ink-2);max-width:420px">' +
      '由动画引擎实时计算，支持播放控制、参数调节、分步讲解与现象对比。' +
      '</div>' +
      '<a class="btn btn-primary" href="/physics-demo/index.html?id=' + content.id + '">打开交互演示 →</a>';
    stage.appendChild(box);
  }

  function showError(msg) {
    $('renderLoading').style.display = 'none';
    $('renderError').hidden = false;
    $('renderError').textContent = msg;
  }

  // 加载全部已发布内容填充选择器，让用户在任意演示页都能切换
  async function fillPicker(currentUrl) {
    var sel = $('contentPicker');
    if (!sel) return;
    // 循环分页读取全部演示，避免下拉列表只显示最近 100 条
    var list = [];
    var page = 1;
    while (true) {
      var r = await api('/api/contents?status=published&page=' + page +
        '&pageSize=' + window.Visitor.API_LIST_PAGE_SIZE);
      if (r.code !== 0 || !r.data) break;
      list = list.concat(r.data.list || []);
      if (page >= (r.data.pagination.totalPages || 1)) break;
      page++;
    }
    var cr = await api('/api/categories');
    var cats = (cr.code === 0 && cr.data) ? cr.data : [];
    list = window.Utils.sortByTextbook(list, cats);
    var catMap = {};
    cats.forEach(function (c) { catMap[c.id] = c; });

    sel.innerHTML = '';
    var groups = {};
    var groupOrder = [];
    var groupSeq = {};
    list.forEach(function (c) {
      var cat = catMap[c.category_id];
      var parent = cat && cat.parent_id ? catMap[cat.parent_id] : null;
      var key = c.category_id || 0;
      if (!groups[key]) {
        groups[key] = document.createElement('optgroup');
        // 册次编号去掉前导 0（01必修第1册 → 1必修第1册），与选项编号统一从 1 开始
        groups[key].label = parent
          ? (String(parent.name || '').replace(/^0+(\d)/, '$1') + ' / ' + cat.name)
          : (cat ? String(cat.name || '').replace(/^0+(\d)/, '$1') : '未分类');
        groupOrder.push(key);
        groupSeq[key] = 0;
        sel.appendChild(groups[key]);
      }
      var opt = document.createElement('option');
      opt.value = c.url || ('/demo/' + c.id);
      // 每章独立顺序编号从 1 开始（1、2、3…），不再显示 #429 这类数据库 ID
      groupSeq[key] += 1;
      var label = String(c.title || '').replace(/^(必修[一二三]|选择性必修[一二三])-第\d+章-/, '');
      label = label.replace(/^\d{2}(?=\D)/, '');
      opt.textContent = groupSeq[key] + '. ' + label;
      groups[key].appendChild(opt);
    });
    if (currentUrl) {
      var cur = String(currentUrl || '').split('?')[0].split('#')[0].replace(/\/+$/, '');
      sel.value = cur;
    }
    sel.addEventListener('change', function () {
      if (sel.value) location.href = sel.value;
    });
    return list;
  }

  // 演示页入口：读取新规范 /demo/<编号>-<slug>（或旧 ?id），按 render_mode 渲染并上报学习痕迹
  async function init() {
    applyCourseLink();
    var target = getContentTarget();
    var list = await fillPicker(location.pathname);
    // 无编号时自动跳转到第一个演示的新规范地址
    if (!target.pubNo && !target.legacyId) {
      if (list && list.length) {
        location.replace(list[0].url || ('/demo/' + list[0].id));
        return;
      }
      showError('暂无已发布演示内容。请先在管理端上传或新建内容。');
      return;
    }
    var r = target.pubNo
      ? await api('/api/contents/by-seo/' + target.pubNo)
      : await api('/api/contents/' + target.legacyId);
    if (r.code !== 0) { showError('内容加载失败：' + r.message); return; }
    var c = r.data;
    $('demoTitle').textContent = c.title;
    $('demoBrief').textContent = c.summary || c.body || '';
    $('crumbTitle').textContent = c.title;
    document.title = c.title + ' · 物理动画实验室';
    document.dispatchEvent(new CustomEvent('seo:content', {
      detail: { type: 'demo', data: { title: c.title, description: c.summary || c.body || '' } }
    }));
    $('renderLoading').style.display = 'none';

    var mode = c.render_mode || 'config';
    setMode(mode);
    try {
      if (mode === 'html' || mode === 'package') await renderProtected(c);
      else renderConfig(c);
    } catch (e) { showError('渲染失败：' + e.message); }

    // 演示页同样写入进度，保证课程章节进度不依赖用户再点进引擎页
    var vid = window.Visitor.getVisitorId();
    api('/api/learning/progress', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitor_id: vid, content_id: c.id, time_spent: 0 })
    }).catch(function () {});

    var completeBtn = $('completeBtn');
    completeBtn.addEventListener('click', async function () {
      completeBtn.disabled = true; completeBtn.classList.add('is-loading'); completeBtn.textContent = '保存中…';
      var r = await api('/api/learning/progress', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitor_id: vid, content_id: c.id, status: 'completed', time_spent: 0 })
      });
      completeBtn.disabled = false;
      completeBtn.classList.remove('is-loading');
      completeBtn.textContent = r.code === 0 ? '已学完' : '标记失败，重试';
      if (window.Toast) window.Toast.show(r.code === 0 ? '已标记为学完' : '标记失败，请重试', r.code === 0 ? 'success' : 'error');
    });

    // 复制当前演示链接，便于教师分享到班级群或课件
    $('shareBtn').addEventListener('click', async function () {
      var url = window.location.href;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(url);
        } else {
          var ta = document.createElement('textarea');
          ta.value = url; ta.style.position = 'fixed'; ta.style.left = '-9999px';
          document.body.appendChild(ta); ta.focus(); ta.setSelectionRange(0, ta.value.length);
          var ok = document.execCommand('copy');
          document.body.removeChild(ta);
          if (!ok) throw new Error('copy failed');
        }
        if (window.Toast) window.Toast.show('演示链接已复制');
      } catch (e) {
        if (window.Toast) window.Toast.show('复制失败，请手动复制地址栏链接', 'error');
      }
    });

    // 收藏：读取当前访客收藏状态，点击可切换；失败时保留入口供重试
    var favBtn = $('favoriteBtn');
    var isFavorite = false;
    function syncFavorite() { favBtn.textContent = isFavorite ? '★ 已收藏' : '☆ 收藏'; }
    api('/api/learning/favorites?visitor_id=' + encodeURIComponent(vid))
      .then(function (r) {
        if (r.code === 0) {
          isFavorite = (r.data || []).some(function (f) { return Number(f.content_id) === Number(c.id); });
          syncFavorite();
        }
      }).catch(function () {});
    favBtn.addEventListener('click', async function () {
      favBtn.disabled = true;
      try {
        var r = isFavorite
          ? await api('/api/learning/favorites?visitor_id=' + encodeURIComponent(vid) + '&content_id=' + c.id, { method: 'DELETE' })
          : await api('/api/learning/favorites', {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ visitor_id: vid, content_id: c.id })
            });
        if (r.code !== 0) {
          favBtn.textContent = '操作失败，点击重试';
          if (window.Toast) window.Toast.show('收藏状态更新失败', 'error');
          return;
        }
        isFavorite = !isFavorite; syncFavorite();
        if (window.Toast) window.Toast.show(isFavorite ? '已加入收藏' : '已取消收藏');
      } catch (e) {
        favBtn.textContent = '网络错误，点击重试';
        if (window.Toast) window.Toast.show('网络错误，请重试', 'error');
      } finally { favBtn.disabled = false; }
    });

    // 笔记：在本页直接写入，保存后可在学习中心查看
    var notePanel = $('demoNotePanel');
    var noteText = $('demoNoteText');
    var noteStatus = $('demoNoteStatus');
    $('noteBtn').addEventListener('click', function () {
      notePanel.hidden = !notePanel.hidden;
      if (!notePanel.hidden) { noteStatus.hidden = true; noteText.focus(); }
    });
    $('demoNoteCancel').addEventListener('click', function () { notePanel.hidden = true; });
    $('demoNoteSave').addEventListener('click', async function () {
      var body = noteText.value.trim();
      if (!body) { noteStatus.textContent = '请先填写笔记内容'; noteStatus.hidden = false; return; }
      var btn = $('demoNoteSave');
      btn.disabled = true; btn.textContent = '保存中…';
      try {
        var r = await api('/api/learning/notes', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitor_id: vid, content_id: c.id, body: body, title: c.title })
        });
        noteStatus.textContent = r.code === 0 ? '笔记已保存，可在学习中心查看' : (r.message || '保存失败，请重试');
        noteStatus.hidden = false;
        if (r.code === 0) noteText.value = '';
      } catch (e) {
        noteStatus.textContent = '网络错误，请重试'; noteStatus.hidden = false;
      } finally { btn.disabled = false; btn.textContent = '保存笔记'; }
    });

    // 全屏：按钮在渲染区内，进入全屏后依然可见；Esc 与点击均可退出
    function setFullscreen(on) {
      $('renderStage').classList.toggle('is-fullscreen', on);
      $('fullscreenExit').hidden = !on;
      $('fullscreenBtn').textContent = on ? '退出全屏' : '全屏';
      document.body.style.overflow = on ? 'hidden' : '';
    }
    $('fullscreenBtn').addEventListener('click', function () {
      setFullscreen(!$('renderStage').classList.contains('is-fullscreen'));
    });
    $('fullscreenExit').addEventListener('click', function () { setFullscreen(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && $('renderStage').classList.contains('is-fullscreen')) setFullscreen(false);
    });
  }

  init();
})();
