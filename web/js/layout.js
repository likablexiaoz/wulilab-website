/*
 * layout.js — 公共布局单点注入
 * 所有页面只需在 <head> 引入公共 CSS、在 body 放挂载点并引入本文件，
 * 导航 / 页头 / 页脚由这里的一份配置统一渲染，并按当前路径自动高亮。
 * 新增页面：在 NAV 增加一项即可，无需修改任何现有页面。
 */
(function () {
  'use strict';

  // 站点导航配置：href 为站点内路径，label 为显示名；页头与页脚共用
  var NAV = [
    { href: '/index.html', label: '首页' },
    { href: '/category', label: '知识点分类' },
    { href: '/courses', label: '课程' },
    { href: '/map', label: '章节地图' },
    { href: '/roadmap', label: '学习路径' },
    { href: '/demo', label: '动画演示' },
    { href: '/phet', label: 'PhET 仿真库' },
    { href: '/learn', label: '题目演示' },
    { href: '/curate', label: '演示编排器' },
    { href: '/notices', label: '教学公告' },
    { href: '/profile', label: '用户后台' }
  ];

  var SITE = {
    name: '物理动画实验室 · 1000+ 在线动画',
    short: '物理动画实验室',
    tagline: '覆盖力、热、电、光、原，让抽象规律看得见',
    adminUrl: '/admin/'
  };

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }

  // 判断当前页面对应的导航项（路径归一）
  function currentHref() {
    var p = window.location.pathname;
    if (p === '/' || p === '' || p.endsWith('/index.html')) return '/index.html';
    return p;
  }

  // 生成页头：品牌、导航与必要操作；无参，返回 DOM 节点
  function buildHeader() {
    var cur = currentHref();
    var brand = el('a', { class: 'brand', href: '/index.html' }, [
      el('span', { class: 'brand-mark' }, ['物']),
      el('span', { class: 'brand-name' }, [SITE.short]),
      el('span', { class: 'brand-sub' }, ['1000+ 在线动画'])
    ]);

    var nav = el('nav', { class: 'site-nav', 'aria-label': '主导航' });
    NAV.forEach(function (item) {
      var a = el('a', { href: item.href, class: 'nav-link' }, [item.label]);
      if (item.href === cur) { a.className += ' is-active'; a.setAttribute('aria-current', 'page'); }
      nav.appendChild(a);
    });

    var actions = [
      el('button', {
        class: 'btn btn-ghost search-trigger', type: 'button',
        'aria-label': '打开快速搜索', title: '快速搜索（Ctrl+K）'
      }, ['搜索', el('kbd', {}, ['Ctrl K'])]),
      el('button', {
        class: 'btn btn-ghost theme-toggle', type: 'button', id: 'themeToggle',
        'aria-label': '切换明暗主题', title: '切换明暗主题'
      }, ['亮色'])
    ];
    // 登录页/注册页不需要重复登录按钮；已登录用户也不再显示登录与管理后台按钮
    var isAuthed = false;
    try { isAuthed = !!(localStorage.getItem('cms_user_token') || localStorage.getItem('cms_admin_token')); }
    catch (_) { /* 隐私模式下按未登录处理 */ }
    var authPage = /^\/(login|register)(\.html)?$/.test(location.pathname);
    var me = null;
    try { me = JSON.parse(localStorage.getItem('cms_user') || 'null'); } catch (_) { /* 忽略 */ }
    if (me && (me.role === 'teacher' || me.role === 'admin')) {
      actions.push(el('a', { class: 'btn btn-ghost header-workbench', href: '/headteacher' }, ['班级']));
    }
    if (!isAuthed && !authPage) {
      actions.push(el('a', { class: 'btn btn-ghost header-login', href: '/login' }, ['登录']));
    }
    var actionsBox = el('div', { class: 'header-actions' }, actions);

    // 移动端菜单开关（纯 CSS + checkbox，无 JS 状态）
    var toggle = el('input', { type: 'checkbox', id: 'nav-toggle', class: 'nav-toggle' });
    // 图标由 CSS 以 1.5px 线条绘制，不使用 emoji 或彩色图标
    var menuLabel = el('label', { for: 'nav-toggle', class: 'nav-burger', 'aria-label': '展开菜单' }, []);
    return el('header', { class: 'site-header' }, [
      el('div', { class: 'header-inner' }, [
        brand, toggle, nav, actionsBox, menuLabel
      ])
    ]);
  }

  function buildFooter() {
    var links = el('div', { class: 'footer-links' },
      NAV.map(function (item) { return el('a', { href: item.href }, [item.label]); })
    );
    links.appendChild(el('a', { href: '/login', class: 'footer-register' }, ['登录']));
    links.appendChild(el('a', { href: '/register', class: 'footer-register' }, ['注册账号']));
    links.appendChild(el('button', {
      class: 'footer-feedback', type: 'button', id: 'feedbackTrigger'
    }, ['反馈问题']));
    return el('footer', { class: 'site-footer' }, [
      el('div', { class: 'footer-inner' }, [
        el('div', { class: 'footer-brand' }, [
          el('div', { class: 'footer-name' }, [SITE.name]),
          el('div', { class: 'footer-tagline' }, [SITE.tagline])
        ]),
        links,
        el('div', { class: 'footer-meta' }, ['© 2026 ' + SITE.short])
      ])
    ]);
  }

  // 按需加载公共交互脚本，避免逐个页面修改 HTML
  function ensureScript(src) {
    if (document.querySelector('script[src="' + src + '"]')) return;
    var s = document.createElement('script');
    s.src = src;
    s.async = false;
    document.head.appendChild(s);
  }

  // 构建搜索面板：输入关键词后跨内容、课程与题目演示检索
  function buildQuickSearch() {
    var overlay = el('div', { class: 'qs-overlay', hidden: '' });
    var dialog = el('div', { class: 'qs-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '快速搜索' });
    var head = el('div', { class: 'qs-head' }, [
      el('span', { class: 'qs-icon' }, ['⌕']),
      el('input', {
        id: 'qsInput', type: 'search', autocomplete: 'off',
        placeholder: '搜索演示、课程、题目或知识点…', 'aria-label': '输入搜索关键词'
      }),
      el('kbd', {}, ['ESC'])
    ]);
    var results = el('div', { class: 'qs-results', id: 'qsResults' });
    var foot = el('div', { class: 'qs-foot' }, [
      el('span', {}, ['↑↓ 选择']), el('span', {}, ['Enter 打开']), el('span', {}, ['Esc 关闭'])
    ]);
    dialog.appendChild(head); dialog.appendChild(results); dialog.appendChild(foot);
    overlay.appendChild(dialog);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) overlay.hidden = true; });
    return overlay;
  }

  // 反馈面板：收集页面、时间、浏览器与用户描述，生成可复制的诊断报告
  function buildFeedback() {
    var overlay = el('div', { class: 'fb-overlay', hidden: '' });
    var dialog = el('div', { class: 'fb-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '问题反馈' });
    var info = el('div', { class: 'fb-info', id: 'fbInfo' });
    var text = el('textarea', {
      id: 'fbText', rows: '5', placeholder: '请描述遇到的问题或希望改进的地方…'
    });
    var actions = el('div', { class: 'fb-actions' }, [
      el('button', { class: 'btn sm', type: 'button', id: 'fbCancel' }, ['取消']),
      el('button', { class: 'btn btn-primary sm', type: 'button', id: 'fbCopy' }, ['复制反馈报告'])
    ]);
    dialog.appendChild(el('div', { class: 'fb-head' }, [
      el('h2', {}, ['问题反馈']), el('p', {}, ['复制后可粘贴到班级群、教研群或提交给管理员。'])
    ]));
    dialog.appendChild(info); dialog.appendChild(text); dialog.appendChild(actions);
    overlay.appendChild(dialog);
    overlay.addEventListener('click', function (e) { if (e.target === overlay) overlay.hidden = true; });
    return overlay;
  }

  // 绑定反馈入口与复制行为；复制内容始终包含诊断信息，避免用户重复描述环境
  function bindFeedback() {
    var overlay = document.querySelector('.fb-overlay');
    var trigger = document.getElementById('feedbackTrigger');
    var info = document.getElementById('fbInfo');
    var text = document.getElementById('fbText');
    if (!overlay || !trigger || !info || !text) return;
    trigger.addEventListener('click', function () {
      info.textContent = '页面：' + location.href + '\n时间：' + new Date().toLocaleString('zh-CN', { hour12: false }) +
        '\n浏览器：' + navigator.userAgent;
      overlay.hidden = false;
      text.focus();
    });
    document.getElementById('fbCancel').addEventListener('click', function () { overlay.hidden = true; });
    document.getElementById('fbCopy').addEventListener('click', function () {
      var report = '【物理动画实验室反馈】\n' + info.textContent + '\n\n问题描述：\n' +
        (text.value.trim() || '（未填写）');
      var done = function () {
        overlay.hidden = true;
        if (window.Toast) window.Toast.show('反馈报告已复制');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(report).then(done, function () {
          if (window.Toast) window.Toast.show('复制失败，请手动选择文本', 'error');
        });
      } else {
        var ta = document.createElement('textarea');
        ta.value = report; ta.style.position = 'fixed'; ta.style.left = '-9999px';
        document.body.appendChild(ta); ta.focus(); ta.setSelectionRange(0, ta.value.length);
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done();
        else if (window.Toast) window.Toast.show('复制失败，请手动选择文本', 'error');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !overlay.hidden) overlay.hidden = true;
    });
  }

  // 明暗主题切换：默认明亮森林绿主题，用户选择持久化到本机
  function initTheme() {
    var key = 'site-theme';
    var stored = 'light';
    try { stored = localStorage.getItem(key) || 'light'; } catch (_) { /* 隐私模式降级 */ }
    if (stored !== 'light' && stored !== 'dark') stored = 'light';
    document.documentElement.setAttribute('data-theme', stored);
    var btn = document.getElementById('themeToggle');
    if (!btn) return;
    function sync() {
      var cur = document.documentElement.getAttribute('data-theme');
      btn.textContent = cur === 'dark' ? '亮色' : '暗色';
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        var themeColor = cur === 'dark' ? '#0a120e' : '#147a4e';
        if (document.body && document.body.classList.contains('login-page')) themeColor = '#f4faf6';
        meta.setAttribute('content', themeColor);
      }
    }
    sync();
    btn.addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try { localStorage.setItem(key, next); } catch (_) { /* 忽略写入失败 */ }
      sync();
      if (window.Toast) window.Toast.show(next === 'dark' ? '已切换到深色主题' : '已切换到亮色主题');
    });
  }

  // 星际效果控制台：密度、闪烁速度、轨道速度与亮度实时可调并持久化
  function buildAmbientControl() {
    var wrap = el('div', { class: 'ambient-control' });
    var panel = el('div', { class: 'ambient-panel', hidden: '' });
    var toggle = el('button', { class: 'ambient-toggle', type: 'button', 'aria-expanded': 'false' }, ['✦ 星际']);
    panel.innerHTML =
      '<h3>星际效果</h3>' +
      '<div class="ambient-row"><label>星场密度 <b id="ambDensityVal">标准</b></label>' +
        '<input id="ambDensity" type="range" min="0" max="3" step="1" value="2"></div>' +
      '<div class="ambient-row"><label>闪烁速度 <b id="ambTwinkleVal">1.0×</b></label>' +
        '<input id="ambTwinkle" type="range" min="0.5" max="2" step="0.1" value="1"></div>' +
      '<div class="ambient-row"><label>轨道速度 <b id="ambOrbitVal">1.0×</b></label>' +
        '<input id="ambOrbit" type="range" min="0.5" max="2" step="0.1" value="1"></div>' +
      '<div class="ambient-row"><label>星场亮度 <b id="ambBrightVal">55%</b></label>' +
        '<input id="ambBright" type="range" min="30" max="100" step="5" value="55"></div>' +
      '<div class="ambient-actions"><button class="btn sm" type="button" id="ambReset">重置</button>' +
        '<button class="btn sm" type="button" id="ambClose">收起</button></div>';
    wrap.appendChild(panel); wrap.appendChild(toggle);

    var key = 'ambient-settings';
    var defaults = { density: 2, twinkle: 1, orbit: 1, bright: 55 };
    var settings = defaults;
    try { settings = Object.assign({}, defaults, JSON.parse(localStorage.getItem(key) || '{}')); }
    catch (_) { /* 使用默认值 */ }

    function apply(persist) {
      var root = document.documentElement;
      root.setAttribute('data-star-density', String(settings.density));
      root.style.setProperty('--star-duration-1', (6 / settings.twinkle).toFixed(2) + 's');
      root.style.setProperty('--star-duration-2', (8 / settings.twinkle).toFixed(2) + 's');
      root.style.setProperty('--star-duration-3', (10 / settings.twinkle).toFixed(2) + 's');
      root.style.setProperty('--orbit-duration-1', (26 / settings.orbit).toFixed(2) + 's');
      root.style.setProperty('--orbit-duration-2', (18 / settings.orbit).toFixed(2) + 's');
      root.style.setProperty('--node-duration', (14 / settings.orbit).toFixed(2) + 's');
      root.style.setProperty('--star-opacity', String(settings.bright / 100));

      panel.querySelector('#ambDensity').value = settings.density;
      panel.querySelector('#ambTwinkle').value = settings.twinkle;
      panel.querySelector('#ambOrbit').value = settings.orbit;
      panel.querySelector('#ambBright').value = settings.bright;
      panel.querySelector('#ambDensityVal').textContent = ['关闭', '简约', '标准', '密集'][settings.density] || '标准';
      panel.querySelector('#ambTwinkleVal').textContent = Number(settings.twinkle).toFixed(1) + '×';
      panel.querySelector('#ambOrbitVal').textContent = Number(settings.orbit).toFixed(1) + '×';
      panel.querySelector('#ambBrightVal').textContent = settings.bright + '%';
      if (persist) { try { localStorage.setItem(key, JSON.stringify(settings)); } catch (_) { /* 忽略 */ } }
    }

    toggle.addEventListener('click', function () {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', panel.hidden ? 'false' : 'true');
    });
    panel.querySelector('#ambClose').addEventListener('click', function () {
      panel.hidden = true; toggle.setAttribute('aria-expanded', 'false');
    });
    panel.querySelector('#ambReset').addEventListener('click', function () {
      settings = defaults; apply(true);
    });
    ['Density', 'Twinkle', 'Orbit', 'Bright'].forEach(function (name) {
      panel.querySelector('#amb' + name).addEventListener('input', function () {
        settings[name.toLowerCase()] = Number(this.value); apply(true);
      });
    });
    apply(false);
    return wrap;
  }

  // 挂载入口：把页头/页脚注入 data-slot 占位，并绑定回到顶部交互
  function mount() {
    var headerHost = document.querySelector('[data-slot="header"]');
    var footerHost = document.querySelector('[data-slot="footer"]');
    if (headerHost) headerHost.appendChild(buildHeader());
    initTheme();
    if (footerHost) footerHost.appendChild(buildFooter());
    // 遮罩挂到 body，避免受页头 backdrop-filter 的定位上下文影响
    if (!document.querySelector('.nav-scrim')) {
      var scrim = el('label', { for: 'nav-toggle', class: 'nav-scrim', 'aria-label': '关闭菜单' });
      document.body.appendChild(scrim);
    }
    if (!document.querySelector('.qs-overlay')) document.body.appendChild(buildQuickSearch());
    if (!document.querySelector('.fb-overlay')) document.body.appendChild(buildFeedback());
    bindFeedback();
    if (!document.querySelector('.ambient-control')) document.body.appendChild(buildAmbientControl());
    // 键盘用户可跳过导航直达主要内容；统一为主内容节点补 ID
    var main = document.querySelector('.site-main');
    if (main && !main.id) main.id = 'mainContent';
    if (main && !document.querySelector('.skip-link')) {
      var skip = el('a', { class: 'skip-link', href: '#mainContent' }, ['跳到主要内容']);
      document.body.insertBefore(skip, document.body.firstChild);
    }
    ensureScript('/js/toast.js');
    ensureScript('/js/quick-search.js');
    ensureScript('/js/app-popup.js?v=1');
    // 回到顶部：长页面滚动后出现，不遮挡窄屏主要内容
    if (!document.querySelector('.back-to-top')) {
      var top = el('button', { class: 'back-to-top', type: 'button', 'aria-label': '回到顶部', hidden: '' }, ['↑']);
      top.addEventListener('click', function () {
        var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
      });
      function syncTop() { top.hidden = window.scrollY < 400; }
      window.addEventListener('scroll', syncTop, { passive: true });
      syncTop();
      document.body.appendChild(top);
    }
    document.documentElement.setAttribute('data-site', 'ready');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount);
  } else {
    mount();
  }
})();
