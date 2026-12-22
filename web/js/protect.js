/*
 * protect.js — 演示页面前端防下载 / 防抓取交互层（威慑层）
 * 服务端已对源码做签名校验 + AES-GCM 加密下发，这里只阻止演示区的右键另存、拖拽、复制与保存快捷键。
 * 不拦截表单输入与普通页面文本选择，避免影响无障碍与正常笔记。
 */
(function () {
  'use strict';
  var SEL = '#renderStage,#renderStage iframe,#qdFrameWrap,#qdFrame,#phetFrame,.quiz-anim-stage,.quiz-anim-stage iframe,.protected-media';
  var style = document.createElement('style');
  style.textContent =
    SEL + '{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;}' +
    '#renderStage img,#qdFrameWrap img,#qdFrame img,.quiz-anim-stage img,.protected-media img{-webkit-user-drag:none;user-drag:none;}';
  (document.head || document.documentElement).appendChild(style);

  function inProtected(target) {
    return !!(target && target.closest && target.closest(SEL));
  }
  document.addEventListener('contextmenu', function (e) {
    if (inProtected(e.target)) e.preventDefault();
  }, true);
  document.addEventListener('dragstart', function (e) {
    if (inProtected(e.target)) e.preventDefault();
  }, true);
  document.addEventListener('copy', function (e) {
    var sel = window.getSelection && window.getSelection();
    if (!sel || !sel.anchorNode) return;
    var node = sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement;
    if (inProtected(node)) e.preventDefault();
  }, true);
  document.addEventListener('keydown', function (e) {
    if (!e.ctrlKey && !e.metaKey) return;
    var t = e.target;
    if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    var k = String(e.key || '').toLowerCase();
    // Ctrl/Cmd+S 保存页面、Ctrl+U 查看源码：演示页内阻止
    if (k === 's' || (k === 'u' && e.ctrlKey && !e.shiftKey)) {
      e.preventDefault();
      if (window.Toast) window.Toast.show('演示资源受保护，不支持保存页面源码', 'error');
    }
  }, true);
})();
