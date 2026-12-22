/*
 * teaching-app.js — 演示页教学增强
 * 展示本节知识点、上下节导航、课堂用法与五步讲解。
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var box = document.getElementById('teachPanel');
  if (!box) return;
  var esc = function (s) { return window.Utils.escapeHtml(s == null ? '' : String(s)); };
  var m = location.pathname.match(/\/demo\/(\d+)(?:-[^/]*)?\/?$/);
  var refNo = m ? Number(m[1]) : 0;
  var legacyId = Number(new URLSearchParams(location.search).get('id') || 0);
  var isNewUrl = /\/demo\/\d+-/.test(location.pathname);
  if (!refNo && !legacyId) return;
  var PHASE = { predict: '预测', observe: '观察', explain: '解释', verify: '验证', transfer: '迁移' };
  var DEFAULT = [
    { phase: 'predict', title: '先看后想', prompt: '先不要播放，猜一猜改变条件后现象会怎样。', narration: '激活已有直觉，暴露错误前概念。', duration: 30 },
    { phase: 'observe', title: '抓住关键帧', prompt: '播放演示，记录现象发生的关键时刻。', narration: '只描述看到的，不急于解释。', duration: 60 },
    { phase: 'explain', title: '对应物理规律', prompt: '把观察到的变化与受力、速度或能量关系对应起来。', narration: '用规律解释现象，形成因果链。', duration: 90 },
    { phase: 'verify', title: '改变参数验证', prompt: '调整一个参数，再预测并观察结果是否一致。', narration: '检验结论的边界条件。', duration: 60 },
    { phase: 'transfer', title: '迁移到新情境', prompt: '换一个初始条件，判断结论是否仍然成立。', narration: '把模型迁移到变式问题。', duration: 45 }
  ];

  function renderSteps(steps) {
    var list = steps && steps.length ? steps : DEFAULT;
    return list.map(function (s, i) {
      return '<article class="teach-step" data-phase="' + esc(s.phase) + '">' +
        '<div class="teach-step-no">' + (i + 1) + '</div>' +
        '<div class="teach-step-body"><div class="teach-step-title"><span>' +
        esc(PHASE[s.phase] || s.phase || '步骤') + '</span><b>' + esc(s.title) + '</b></div>' +
        '<p>' + esc(s.prompt) + '</p>' + (s.narration ? '<small>' + esc(s.narration) + '</small>' : '') +
        (s.duration ? '<em>约 ' + Number(s.duration) + ' 秒</em>' : '') + '</div></article>';
    }).join('');
  }

  // 解析服务端生成的讲解注释 body（【核心概念】【动画过程与关键步骤】【观察与思考】【易错提醒】）
  var NOTE_TITLES = ['核心概念', '动画过程与关键步骤', '观察与思考', '易错提醒'];
  function parseNotes(body) {
    var secs = [], cur = null;
    String(body || '').split(/\r?\n/).forEach(function (raw) {
      var t = String(raw || '').trim();
      if (!t) return;
      var m = t.match(/^【(.+?)】$/);
      if (m) { cur = { title: m[1], lines: [] }; secs.push(cur); return; }
      if (cur) cur.lines.push(t);
    });
    return secs.filter(function (s) { return NOTE_TITLES.indexOf(s.title) >= 0 && s.lines.length; });
  }
  function renderNotes(body) {
    return parseNotes(body).map(function (s) {
      return '<div><span class="teach-label">' + esc(s.title) + '</span><p>' +
        esc(s.lines.join('\n')).replace(/\n/g, '<br>') + '</p></div>';
    }).join('');
  }

  var idReady = isNewUrl
    ? api('/api/contents/by-seo/' + encodeURIComponent(refNo)).then(function (r) {
        return r.code === 0 && r.data ? Number(r.data.id) : 0;
      })
    : Promise.resolve(legacyId || refNo);
  idReady.then(function (id) {
    if (!id) { box.innerHTML = '<div class="teach-empty">演示信息暂不可用。</div>'; return null; }
    return Promise.all([
      api('/api/contents/' + id + '/neighbors'),
      api('/api/demo-steps?content_id=' + id),
      api('/api/contents/' + id)
    ]).then(function (parts) {
    if (parts[0].code !== 0) { box.innerHTML = '<div class="teach-empty">演示信息暂不可用。</div>'; return; }
    var d = parts[0].data;
    var steps = parts[1].code === 0 ? parts[1].data : [];
    var full = parts[2] && parts[2].code === 0 && parts[2].data ? parts[2].data : {};
    var notes = renderNotes(full.body);
    var kp = (d.knowledge_points || []).map(function (k) {
      return '<span class="teach-kp">' + esc(k) + '</span>';
    }).join('') || '<span class="teach-kp muted">暂无标注知识点</span>';
    var nav = (d.prev ? '<a class="teach-nav-btn" href="' + esc(d.prev.url || ('/demo/' + d.prev.id)) + '">← ' + esc(d.prev.title) + '</a>' : '<span></span>') +
      (d.next ? '<a class="teach-nav-btn" href="' + esc(d.next.url || ('/demo/' + d.next.id)) + '">' + esc(d.next.title) + ' →</a>' : '');
    box.innerHTML =
      '<div class="teach-nav">' + nav + '</div>' +
      '<div class="teach-meta"><div><span class="teach-label">本节知识点</span><div class="teach-kps">' + kp + '</div></div>' +
      (d.classroom_tips ? '<div><span class="teach-label">课堂用法</span><p>' + esc(d.classroom_tips) + '</p></div>' : '') +
      '</div>' +
      (notes ? '<h3 class="teach-title">动画讲解</h3><div class="teach-meta">' + notes + '</div>' : '') +
      '<h3 class="teach-title">五步讲解</h3><div class="teach-steps">' + renderSteps(steps) + '</div>' +
      '<div class="teach-foot"><span>教师可在“教学编排”中维护本节的分步讲解与变式训练。</span></div>';
    });
  }).catch(function () {
    box.innerHTML = '<div class="teach-empty">教学信息加载失败。</div>';
  });
})();
