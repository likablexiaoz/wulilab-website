/*
 * app-popup.js — 物理动画实验室 · 首次访问 App 推广弹窗
 * - 访客第一次打开网站任意前台页面时弹出一次「App 已上线」提醒
 * - 弹窗内提供独立的跳转按钮「前往 App 下载页 →」直达 /app
 * - 仅首次展示（localStorage: wl_app_promo_v1）；展示后不再出现
 * - 原生壳、已安装的 PWA（standalone）、登录注册页、后台与班主任工作台不弹
 * - 与 pwa.js 的浮动安装卡片互斥：弹窗展示时顺延安装卡片 1 天，避免双重提示
 */
(function () {
  'use strict';

  var KEY = 'wl_app_promo_v1';
  var DELAY = 1400;

  function seen() {
    try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }
  function markSeen() {
    try { localStorage.setItem(KEY, '1'); } catch (e) {}
  }
  function isStandalone() {
    try {
      return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
        window.navigator.standalone === true;
    } catch (e) { return false; }
  }
  function isNative() {
    return (typeof window.WuLiLab !== 'undefined') || !!window.__WULILAB_APP__ ||
      document.documentElement.classList.contains('is-native-app');
  }
  function isWorkspace() {
    return !!(document.body && document.body.classList.contains('workspace-active'));
  }
  function normPath() {
    var p = String(location.pathname || '/').toLowerCase();
    return p.replace(/\/index\.html$/, '/');
  }
  function isAppPage(p) {
    return p === '/app' || p === '/app/' || p === '/app.html';
  }
  function isExcluded(p) {
    if (isAppPage(p)) return true;
    if (/^\/(admin|headteacher|login|register|offline)(\/|$)/.test(p)) return true;
    return false;
  }
  function snoozePwaCard() {
    try {
      var until = Date.now() + 86400000;
      var cur = Number(localStorage.getItem('wl_pwa_snooze') || 0);
      if (!cur || cur < until) localStorage.setItem('wl_pwa_snooze', String(until));
    } catch (e) {}
  }

  function injectStyle() {
    if (document.getElementById('wl-app-promo-style')) return;
    var css = [
      '.wl-promo-mask{position:fixed;inset:0;z-index:400;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(2,26,18,.56);-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);animation:wlPromoMask .22s ease-out;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;}',
      '.wl-promo-card{position:relative;width:min(430px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;border-radius:24px;padding:26px 24px 18px;background:linear-gradient(155deg,#ffffff 0%,#f1faf4 58%,#e7f4ec 100%);border:1px solid rgba(20,122,78,.16);box-shadow:0 30px 80px rgba(2,40,28,.38);color:#0b2b1f;animation:wlPromoCard .3s cubic-bezier(.2,.9,.3,1.08);}',
      'html[data-theme="dark"] .wl-promo-card{background:linear-gradient(155deg,#15261e 0%,#0f1c16 60%,#122a1f 100%);border-color:rgba(88,228,129,.26);color:#e8f3ec;box-shadow:0 30px 80px rgba(0,0,0,.62);}',
      '.wl-promo-x{position:absolute;top:12px;right:12px;width:32px;height:32px;border:0;border-radius:10px;background:transparent;color:#5f7769;font-size:20px;line-height:1;cursor:pointer;display:grid;place-items:center;}',
      '.wl-promo-x:hover{background:rgba(20,122,78,.1);color:#147a4e;}',
      'html[data-theme="dark"] .wl-promo-x{color:#8da797;}',
      'html[data-theme="dark"] .wl-promo-x:hover{background:rgba(88,228,129,.14);color:#58e481;}',
      '.wl-promo-head{display:flex;align-items:center;gap:14px;padding-right:26px;}',
      '.wl-promo-head img{width:56px;height:56px;border-radius:16px;flex:none;box-shadow:0 10px 24px rgba(20,122,78,.28);}',
      '.wl-promo-kicker{display:block;font-size:11.5px;font-weight:700;letter-spacing:.08em;color:#147a4e;margin-bottom:3px;}',
      'html[data-theme="dark"] .wl-promo-kicker{color:#58e481;}',
      '.wl-promo-card h2{margin:0;font-size:20px;line-height:1.3;letter-spacing:-.01em;color:#023c2d;font-weight:750;}',
      'html[data-theme="dark"] .wl-promo-card h2{color:#e8f3ec;}',
      '.wl-promo-desc{margin:14px 0 12px;font-size:14px;line-height:1.75;color:#3e5a4d;}',
      'html[data-theme="dark"] .wl-promo-desc{color:#a9c4b4;}',
      '.wl-promo-pts{list-style:none;margin:0 0 18px;padding:0;display:grid;grid-template-columns:1fr 1fr;gap:8px;}',
      '.wl-promo-pts li{display:flex;align-items:center;gap:6px;padding:6px 10px;border-radius:10px;background:rgba(255,255,255,.72);border:1px solid rgba(20,122,78,.14);font-size:12.5px;color:#2c5243;line-height:1.4;}',
      '.wl-promo-pts li::before{content:"";width:6px;height:6px;border-radius:50%;background:#147a4e;flex:none;}',
      'html[data-theme="dark"] .wl-promo-pts li{background:rgba(20,36,28,.7);border-color:rgba(88,228,129,.18);color:#b9d3c2;}',
      'html[data-theme="dark"] .wl-promo-pts li::before{background:#58e481;}',
      '.wl-promo-go{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;height:50px;border-radius:14px;background:linear-gradient(135deg,#147a4e,#0e7490);color:#fff;font-size:15.5px;font-weight:700;text-decoration:none;box-shadow:0 12px 26px rgba(20,122,78,.32);cursor:pointer;transition:transform .16s ease,box-shadow .16s ease;}',
      '.wl-promo-go:hover{transform:translateY(-1px);box-shadow:0 16px 30px rgba(20,122,78,.4);}',
      '.wl-promo-go:active{transform:translateY(0);}',
      '.wl-promo-go span{transition:transform .16s ease;}',
      '.wl-promo-go:hover span{transform:translateX(3px);}',
      'html[data-theme="dark"] .wl-promo-go{background:#58e481;color:#062014;box-shadow:0 12px 26px rgba(0,0,0,.42);}',
      '.wl-promo-later{display:block;width:100%;height:42px;margin-top:8px;border:0;border-radius:12px;background:transparent;color:#5f7769;font-size:13.5px;cursor:pointer;font-family:inherit;}',
      '.wl-promo-later:hover{background:rgba(20,122,78,.07);color:#147a4e;}',
      'html[data-theme="dark"] .wl-promo-later{color:#8da797;}',
      'html[data-theme="dark"] .wl-promo-later:hover{background:rgba(88,228,129,.1);color:#58e481;}',
      '.wl-promo-note{margin-top:8px;text-align:center;font-size:11.5px;color:#7a9384;}',
      'html[data-theme="dark"] .wl-promo-note{color:#71897b;}',
      '.wl-promo-go:focus-visible,.wl-promo-later:focus-visible,.wl-promo-x:focus-visible{outline:3px solid rgba(20,122,78,.45);outline-offset:2px;}',
      'html[data-theme="dark"] .wl-promo-go:focus-visible,html[data-theme="dark"] .wl-promo-later:focus-visible,html[data-theme="dark"] .wl-promo-x:focus-visible{outline-color:rgba(88,228,129,.55);}',
      '@keyframes wlPromoMask{from{opacity:0}to{opacity:1}}',
      '@keyframes wlPromoCard{from{opacity:0;transform:translateY(14px) scale(.97)}to{opacity:1;transform:none}}',
      '@media (max-width:480px){.wl-promo-mask{padding:14px}.wl-promo-card{width:100%;padding:22px 18px 14px;border-radius:20px}.wl-promo-pts{grid-template-columns:1fr}.wl-promo-card h2{font-size:18.5px}}',
      '@media (prefers-reduced-motion:reduce){.wl-promo-mask,.wl-promo-card{animation:none}.wl-promo-go{transition:none}}'
    ].join('');
    var st = document.createElement('style');
    st.id = 'wl-app-promo-style';
    st.textContent = css;
    (document.head || document.documentElement).appendChild(st);
  }

  function show() {
    if (document.getElementById('wlAppPromo')) return;
    markSeen();
    snoozePwaCard();
    injectStyle();

    var prevFocus = document.activeElement;
    var mask = document.createElement('div');
    mask.className = 'wl-promo-mask';
    mask.id = 'wlAppPromo';
    mask.innerHTML =
      '<div class="wl-promo-card" role="dialog" aria-modal="true" aria-labelledby="wlPromoTitle" aria-describedby="wlPromoDesc">' +
        '<button class="wl-promo-x" type="button" aria-label="关闭提醒">×</button>' +
        '<div class="wl-promo-head">' +
          '<img src="/icons/icon-192.png" alt="" width="56" height="56">' +
          '<div><span class="wl-promo-kicker">APP 已上线 · 免应用商店</span>' +
          '<h2 id="wlPromoTitle">把物理动画实验室装进手机</h2></div>' +
        '</div>' +
        '<p class="wl-promo-desc" id="wlPromoDesc">1000+ 高中物理动画、知识点分类、成绩与排名分析、班主任智慧工作台，桌面图标一键打开，全屏无地址栏，弱网也能回看。</p>' +
        '<ul class="wl-promo-pts">' +
          '<li>Android 安装包约 0.6MB</li>' +
          '<li>iPhone / iPad 添加主屏幕</li>' +
          '<li>桌面独立图标 · 全屏</li>' +
          '<li>已看动画离线回看</li>' +
        '</ul>' +
        '<div class="wl-promo-acts">' +
          '<a class="wl-promo-go" id="wlAppPromoGo" href="/app">前往 App 下载页 <span aria-hidden="true">→</span></a>' +
          '<button class="wl-promo-later" type="button">暂不需要，继续浏览</button>' +
        '</div>' +
        '<div class="wl-promo-note">首次访问提醒 · 仅展示一次</div>' +
      '</div>';

    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Esc') close();
    }
    function close() {
      document.removeEventListener('keydown', onKey);
      if (mask.parentNode) mask.parentNode.removeChild(mask);
      if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) {} }
    }

    mask.addEventListener('click', function (e) {
      if (e.target === mask) close();
    });
    mask.querySelector('.wl-promo-x').addEventListener('click', close);
    mask.querySelector('.wl-promo-later').addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(mask);
    var go = mask.querySelector('#wlAppPromoGo');
    if (go) { try { go.focus(); } catch (e) {} }
  }

  function boot() {
    var p = normPath();
    if (isAppPage(p)) { markSeen(); return; }
    if (seen() || isNative() || isStandalone() || isExcluded(p)) return;
    setTimeout(function () {
      if (isWorkspace() || seen() || isNative() || isStandalone()) return;
      show();
    }, DELAY);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.WL_APP_PROMO = {
    key: KEY,
    show: function () { try { localStorage.removeItem(KEY); } catch (e) {} show(); },
    isSeen: seen
  };
})();
