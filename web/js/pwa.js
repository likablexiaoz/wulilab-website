/*
 * pwa.js — 物理动画实验室 · PWA 安装引导 / Service Worker 注册
 * - 在站点各页面提供「安装 App」浮动引导卡片、页脚入口与 /app 页面按钮
 * - Android Chrome / Edge：捕获 beforeinstallprompt，一键安装
 * - iPhone / iPad Safari：引导「分享 → 添加到主屏幕」
 * - 原生 Android 壳内（存在 WuLiLab JS 接口）：自动跳过安装 UI，避免嵌套提示
 */
(function () {
  'use strict';

  var IS_NATIVE = (typeof window.WuLiLab !== 'undefined') || !!window.__WULILAB_APP__;
  var standalone = false;
  try {
    standalone = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true;
  } catch (e) {}
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent || '');
  var isAndroid = /android/i.test(navigator.userAgent || '');
  var SNOOZE_KEY = 'wl_pwa_snooze';

  if (IS_NATIVE) {
    document.documentElement.classList.add('is-native-app');
    return;
  }
  window.WL_PWA = {
    isNative: false,
    isStandalone: standalone,
    promptInstall: function () { return promptInstall(); },
    openGuide: openGuide
  };

  /* ---------- Service Worker ---------- */
  if ('serviceWorker' in navigator) {
    var isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
    if (location.protocol === 'https:' || isLocal) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(function () {});
      });
    }
  }
  if (standalone) document.documentElement.classList.add('pwa-standalone');

  /* ---------- 样式（一次性注入） ---------- */
  function injectStyle() {
    if (document.getElementById('pwa-install-style')) return;
    var css = '' +
      '.pwa-card{position:fixed;left:14px;bottom:14px;z-index:220;display:flex;align-items:center;gap:10px;max-width:min(360px,calc(100vw - 28px));padding:10px 12px;border-radius:16px;border:1px solid rgba(20,122,78,.25);background:rgba(255,255,255,.96);color:#023c2d;box-shadow:0 16px 44px rgba(2,60,45,.2);font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;animation:pwaIn .28s ease-out;}' +
      'html[data-theme="dark"] .pwa-card{background:rgba(18,32,25,.97);color:#e8f3ec;border-color:rgba(88,228,129,.3);box-shadow:0 16px 44px rgba(0,0,0,.5);}' +
      '.pwa-card img{width:42px;height:42px;border-radius:11px;flex:none;box-shadow:0 4px 12px rgba(20,122,78,.25);}' +
      '.pwa-card .txt{min-width:0;line-height:1.35;}' +
      '.pwa-card b{display:block;font-size:13px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      '.pwa-card small{display:block;font-size:11px;color:#5f7769;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
      'html[data-theme="dark"] .pwa-card small{color:#8da797;}' +
      '.pwa-card .acts{display:flex;align-items:center;gap:6px;flex:none;}' +
      '.pwa-card .go{border:0;border-radius:9px;background:#147a4e;color:#fff;font-size:12.5px;font-weight:650;padding:7px 12px;cursor:pointer;font-family:inherit;white-space:nowrap;}' +
      'html[data-theme="dark"] .pwa-card .go{background:#58e481;color:#062014;}' +
      '.pwa-card .x{border:0;background:transparent;color:#5f7769;font-size:18px;line-height:1;cursor:pointer;padding:3px 4px;border-radius:8px;}' +
      '.pwa-card .x:hover{background:rgba(20,122,78,.1);color:#147a4e;}' +
      '@keyframes pwaIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +
      '@media (max-width:480px){.pwa-card{left:10px;right:10px;bottom:10px;max-width:none;padding:9px 10px}.pwa-card img{width:38px;height:38px}.pwa-card b{font-size:12.5px}}' +
      '@media (prefers-reduced-motion:reduce){.pwa-card{animation:none}}';
    var st = document.createElement('style');
    st.id = 'pwa-install-style';
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  /* ---------- 安装流程 ---------- */
  var deferredPrompt = null;
  var cardEl = null;

  function snoozed() {
    try {
      var until = Number(localStorage.getItem(SNOOZE_KEY) || 0);
      return until && Date.now() < until;
    } catch (e) { return false; }
  }
  function snooze(days) {
    try { localStorage.setItem(SNOOZE_KEY, String(Date.now() + (days || 7) * 86400000)); } catch (e) {}
  }
  function removeCard() {
    if (cardEl && cardEl.parentNode) cardEl.parentNode.removeChild(cardEl);
    cardEl = null;
  }
  function openGuide() {
    if (location.pathname !== '/app') { location.href = '/app'; return; }
    var el = document.getElementById('installSteps');
    if (el) { try { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(); } }
  }
  function showCard() {
    if (cardEl || standalone || snoozed()) return;
    if (location.pathname === '/login' || location.pathname === '/register') return;
    if (!deferredPrompt && !isIOS) return;
    if (document.body && (document.body.classList.contains('workspace-active') || document.body.classList.contains('login-page') && location.pathname === '/login')) {
      // 登录/后台嵌入页不弹安装卡片，避免干扰
      if (document.body.classList.contains('workspace-active')) return;
    }
    injectStyle();
    cardEl = document.createElement('div');
    cardEl.className = 'pwa-card';
    cardEl.setAttribute('role', 'dialog');
    cardEl.setAttribute('aria-label', '安装物理动画实验室 App');
    cardEl.innerHTML =
      '<img src="/icons/icon-192.png" alt="" width="42" height="42">' +
      '<div class="txt"><b>安装「物理动画实验室」App</b><small>桌面图标 · 全屏打开 · 已看动画离线可回看</small></div>' +
      '<div class="acts"><button class="go" type="button">' + (deferredPrompt ? '安装' : '查看步骤') + '</button>' +
      '<button class="x" type="button" aria-label="暂不安装">×</button></div>';
    cardEl.querySelector('.go').addEventListener('click', function () {
      if (deferredPrompt) promptInstall(); else openGuide();
    });
    cardEl.querySelector('.x').addEventListener('click', function () {
      snooze(7); removeCard();
    });
    document.body.appendChild(cardEl);
  }

  function promptInstall() {
    if (!deferredPrompt) {
      if (isIOS) { openGuide(); return Promise.resolve(false); }
      if (location.pathname !== '/app') { location.href = '/app'; return Promise.resolve(false); }
      var tip = document.getElementById('appInstallTip');
      if (tip) { tip.hidden = false; tip.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
      return Promise.resolve(false);
    }
    var ev = deferredPrompt;
    deferredPrompt = null;
    try {
      ev.prompt();
      return ev.userChoice.then(function (choice) {
        var ok = choice && choice.outcome === 'accepted';
        if (ok) removeCard();
        return ok;
      }).catch(function () { return false; });
    } catch (e) { return Promise.resolve(false); }
  }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    syncPageButtons();
    if (!cardEl && !snoozed() && !standalone) {
      setTimeout(showCard, 2200);
    }
  });
  window.addEventListener('appinstalled', function () {
    deferredPrompt = null;
    removeCard();
    snooze(365);
    syncPageButtons();
    if (window.Toast && window.Toast.show) window.Toast.show('已安装到主屏幕，可从桌面图标打开');
  });

  function syncPageButtons() {
    var btn = document.getElementById('appInstallBtn');
    if (!btn) return;
    if (standalone || IS_NATIVE) {
      btn.textContent = '已作为 App 运行 ✓';
      btn.disabled = true;
      return;
    }
    btn.disabled = false;
    if (deferredPrompt) btn.textContent = '一键安装到本机';
    else if (isIOS) btn.textContent = '查看 iPhone / iPad 安装步骤';
    else btn.textContent = '安装到主屏幕 / 查看步骤';
  }

  function addFooterLink() {
    var links = document.querySelector('.footer-links');
    if (!links || links.querySelector('.pwa-footer-link')) return;
    var a = document.createElement('a');
    a.href = '/app';
    a.className = 'footer-register pwa-footer-link';
    a.textContent = '安装 App';
    links.appendChild(a);
  }

  function init() {
    addFooterLink();
    var btn = document.getElementById('appInstallBtn');
    if (btn) {
      syncPageButtons();
      btn.addEventListener('click', function () { promptInstall(); });
    }
    if (standalone) {
      // 单机运行时：安装按钮显示为已安装态
      syncPageButtons();
      return;
    }
    if (isIOS && !snoozed()) setTimeout(showCard, 2600);
    if (deferredPrompt && !cardEl) setTimeout(showCard, 2200);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
