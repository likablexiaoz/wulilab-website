/*
 * app.js — UI 控制层：把引擎、内容配置与 DOM 连接起来。
 * 职责：渲染参数控件、播放控制、分步讲解、数据面板、现象对比、场景绘制。
 */
/*
 * 由 config-loader.js 注入 demo 配置后调用。
 * demo 结构：{ meta, physics, params, presets, steps, compare, formulas }
 * 物理模型 physics 为本地代码（函数无法 JSON 传输），其余字段可由 CMS API 驱动。
 */
window.startDemo = function (demo) {
  'use strict';

  var PE = window.PhysicsEngine;
  var DURATION = demo.meta.duration;
  var $ = function (id) { return document.getElementById(id); };

  var defaultParams = {};
  demo.params.forEach(function (p) { defaultParams[p.key] = p.value; });
  var params = Object.assign({}, defaultParams);

  // 主引擎 + 可选的两个对比引擎
  var engine = new PE.AnimationEngine({
    model: demo.physics.createModel(),
    params: params,
    duration: DURATION
  });
  var engines = [engine];
  var compareOn = false;
  var compareEngines = [];
  var history = [];       // 主场景 v-t 采样
  var activeStep = -1;
  var finishedTime = {};  // 各引擎落地时间

  // ---------- 通用工具 ----------
  function fmt(n, d) { d = d == null ? 2 : d; return (Math.round(n * 10 ** d) / 10 ** d).toFixed(d); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  // ---------- 参数面板 ----------
  function buildParams() {
    var wrap = $('paramList'); wrap.innerHTML = '';
    demo.params.forEach(function (p) {
      var row = document.createElement('div'); row.className = 'param-row';
      row.innerHTML =
        '<div class="param-top"><label>' + p.label + '</label>' +
        '<span class="param-val" id="val-' + p.key + '">' + fmt(p.value, 2) + ' ' + p.unit + '</span></div>' +
        '<input type="range" id="range-' + p.key + '" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' + p.value + '">' +
        '<div class="param-hint">' + p.hint + '</div>';
      wrap.appendChild(row);
      var range = $('range-' + p.key);
      range.addEventListener('input', function () {
        var v = parseFloat(range.value);
        params[p.key] = v;
        $('val-' + p.key).textContent = fmt(v, 2) + ' ' + p.unit;
        markPresetActive(null);
        applyParams(false);
      });
    });
  }

  function buildPresets() {
    var row = $('presetRow'); row.innerHTML = '';
    demo.presets.forEach(function (pre, i) {
      var b = document.createElement('button');
      b.className = 'preset-btn' + (i === 0 ? ' active' : '');
      b.textContent = pre.name; b.title = pre.desc;
      b.setAttribute('aria-label', '应用预设：' + pre.name);
      b.addEventListener('click', function () {
        params = Object.assign({}, defaultParams, pre.params);
        demo.params.forEach(function (p) {
          var r = $('range-' + p.key); if (r) r.value = params[p.key];
          var v = $('val-' + p.key); if (v) v.textContent = fmt(params[p.key], 2) + ' ' + p.unit;
        });
        markPresetActive(b);
        applyParams(true);
        toast('已应用预设：' + pre.name);
      });
      row.appendChild(b);
    });
  }

  function markPresetActive(el) {
    var bs = $('presetRow').querySelectorAll('.preset-btn');
    for (var i = 0; i < bs.length; i++) bs[i].classList.toggle('active', bs[i] === el);
  }

  function applyParams(resetTime) {
    engines.forEach(function (e, i) {
      if (i === 0) e.loadParams(params);
    });
    history = [];
    if (resetTime) { engine.reset(); }
    var notice = $('paramNotice');
    if (notice) notice.hidden = !!resetTime;
  }

  // ---------- 播放控制 ----------
  function updatePlayBtn() {
    var playing = engine.state === PE.STATE.PLAYING;
    $('playIcon').className = playing ? 'ico-pause' : 'ico-play';
    $('playBtn').setAttribute('aria-label', playing ? '暂停' : '播放');
  }

  function bindControls() {
    $('playBtn').addEventListener('click', function () {
      engines.forEach(function (e) { e.toggle(); });
      updatePlayBtn();
    });
    $('resetBtn').addEventListener('click', function () {
      engines.forEach(function (e) { e.reset(); });
      history = []; finishedTime = {}; $('diffBanner').textContent = '';
      var notice = $('paramNotice'); if (notice) notice.hidden = true;
      updatePlayBtn();
    });
    $('seekBar').addEventListener('input', function () {
      var t = parseFloat($('seekBar').value);
      engines.forEach(function (e) { e.seek(t); });
    });
    var speeds = document.querySelectorAll('.speed-btn');
    for (var i = 0; i < speeds.length; i++) {
      speeds[i].addEventListener('click', function () {
        var s = parseFloat(this.getAttribute('data-speed'));
        engines.forEach(function (e) { e.setSpeed(s); });
        for (var j = 0; j < speeds.length; j++) speeds[j].classList.toggle('active', speeds[j] === this);
        updatePlayBtn();
      });
    }
    $('resetParams').addEventListener('click', function () {
      params = Object.assign({}, defaultParams);
      demo.params.forEach(function (p) {
        $('range-' + p.key).value = params[p.key];
        $('val-' + p.key).textContent = fmt(params[p.key], 2) + ' ' + p.unit;
      });
      markPresetActive($('presetRow').querySelector('.preset-btn'));
      applyParams(true);
      toast('参数已恢复默认');
    });
    $('compareBtn').addEventListener('click', toggleCompare);
    // 收藏按钮由 learning-client.js 接入真实接口，此处不再处理
  }

  // ---------- 分步讲解 ----------
  function buildSteps() {
    var list = $('stepList'); list.innerHTML = '';
    // CMS 配置可能未填步骤，不能假设字段一定存在
    var steps = Array.isArray(demo.steps) ? demo.steps : [];
    if (!steps.length) {
      $('stepTitle').textContent = '分步讲解';
      $('stepText').textContent = '该内容暂未配置讲解步骤，可直接播放动画观察。';
      $('stepDetail').removeAttribute('data-focus');
      return;
    }
    steps.forEach(function (st, i) {
      var title = st.title || ('步骤 ' + (i + 1));
      var b = document.createElement('button');
      b.className = 'step-item' + (i === 0 ? ' active' : '');
      b.innerHTML = '<span class="step-idx">' + (i + 1) + '</span>' + window.Utils.escapeHtml(title.split(' ')[0]);
      b.title = title;
      b.setAttribute('aria-label', '跳到步骤：' + title);
      b.addEventListener('click', function () { selectStep(i, true); });
      list.appendChild(b);
    });
    selectStep(0, false);
  }

  function selectStep(i, doSeek) {
    var steps = Array.isArray(demo.steps) ? demo.steps : [];
    if (!steps[i]) return;
    activeStep = i;
    var st = steps[i];
    var items = $('stepList').querySelectorAll('.step-item');
    for (var k = 0; k < items.length; k++) items[k].classList.toggle('active', k === i);
    $('stepTitle').textContent = st.title || ('步骤 ' + (i + 1));
    $('stepText').textContent = st.text || '';
    if (st.focus) $('stepDetail').setAttribute('data-focus', st.focus);
    else $('stepDetail').removeAttribute('data-focus');
    if (doSeek) {
      var t = Number(st.time) || 0;
      engines.forEach(function (e) { e.pause(); e.seek(t); });
      updatePlayBtn();
    }
  }

  // ---------- 数据面板 / 曲线 / 公式 ----------
  function buildData() {
    var grid = $('dataGrid'); grid.innerHTML = '';
    var metrics = demo.metrics || [];
    metrics.forEach(function (m) {
      var d = document.createElement('div'); d.className = 'data-cell';
      var E = window.Utils.escapeHtml;
      d.innerHTML = '<span class="dc-label">' + E(m.label) + '</span>' +
        '<span class="dc-val" id="data-' + E(m.key) + '">0.00</span>' +
        '<span class="dc-unit">' + E(m.unit) + '</span>';
      grid.appendChild(d);
    });
    var box = $('formulaBox'); box.innerHTML = '';
    demo.formulas.forEach(function (f) {
      var row = document.createElement('div'); row.className = 'formula-row'; row.setAttribute('data-fkey', f.key);
      var E = window.Utils.escapeHtml;
      row.innerHTML = '<span class="f-expr">' + E(f.expr) + '</span><span class="f-note">' + E(f.note) + '</span>';
      box.appendChild(row);
    });
  }

  // ---------- 场景绘制：按演示渲染器分派 ----------
  function drawScene(canvas, st, focus, compact) {
    var kind = demo.render || 'ball';
    if (kind === 'refraction') return drawRefractionScene(canvas, st, focus, compact);
    if (kind === 'circuit') return drawCircuitScene(canvas, st, focus, compact);
    return drawBallScene(canvas, st, focus, compact);
  }

  // 落体场景（原实现）
  function drawBallScene(canvas, st, focus, compact) {
    var ctx = canvas.getContext('2d');
    var W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#F7FAFE'; ctx.fillRect(0, 0, W, H);

    var padTop = compact ? 24 : 44, padBottom = compact ? 22 : 40;
    var groundY = H - padBottom;
    var usable = groundY - padTop;
    var frac = Math.min(1, st.y / st.height);
    var ballY = padTop + frac * usable;
    var ballX = compact ? W / 2 : W * 0.42;
    var r = compact ? 13 : 20;

    // 高度刻度
    ctx.strokeStyle = '#D8E0EA'; ctx.lineWidth = 1;
    ctx.fillStyle = '#94A1B2'; ctx.font = (compact ? 9 : 11) + 'px sans-serif';
    ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    var ticks = compact ? 2 : 4;
    for (var i = 0; i <= ticks; i++) {
      var yy = padTop + (usable * i / ticks);
      ctx.beginPath(); ctx.moveTo(ballX - r - 34, yy); ctx.lineTo(ballX - r - 6, yy); ctx.stroke();
      ctx.fillText(fmt(st.height * (1 - i / ticks), 0) + 'm', ballX - r - 38, yy);
    }
    // 地面
    ctx.strokeStyle = '#185FA5'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(20, groundY); ctx.lineTo(W - 20, groundY); ctx.stroke();
    ctx.fillStyle = '#185FA5'; ctx.font = (compact ? 10 : 12) + 'px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('地面', 22, groundY + (compact ? 12 : 16));

    // 力矢量（仅非紧凑）
    if (!compact) {
      var gravLen = 30 + 32 * Math.min(1, st.gravityForce / 60);
      var dragLen = 30 + 32 * Math.min(1, st.dragForce / 60);
      // 重力向下
      arrow(ctx, ballX + r + 26, ballY, ballX + r + 26, ballY + gravLen, '#2C2C2A', 'mg');
      // 阻力向上（若有）
      if (st.drag > 0 && st.v > 0.05) {
        arrow(ctx, ballX + r + 62, ballY, ballX + r + 62, ballY - dragLen, '#D85A30', 'kv²');
      }
      // 速度矢量
      var vLen = 24 + 46 * Math.min(1, st.v / Math.max(4, Math.sqrt(2 * st.g * st.height)));
      arrow(ctx, ballX, ballY - r - 6, ballX, ballY - r - 6 - vLen, '#0F6E56', 'v');
      if (focus === 'force' || focus === 'velocity' || focus === 'terminal') {
        ctx.strokeStyle = '#BA7517'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(ballX, ballY, r + 12, 0, Math.PI * 2); ctx.stroke();
      }
    }

    // 小球
    var grad = ctx.createLinearGradient(ballX - r, ballY - r, ballX + r, ballY + r);
    grad.addColorStop(0, '#85B7EB'); grad.addColorStop(1, '#185FA5');
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(ballX, ballY, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0C447C'; ctx.lineWidth = 1.5; ctx.stroke();
    if (focus === 'ball' || activeStep === 0) {
      ctx.strokeStyle = '#BA7517'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ballX, ballY, r + 7, 0, Math.PI * 2); ctx.stroke();
    }

    // 轨迹虚线
    ctx.strokeStyle = '#B5D4F4'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(ballX, padTop); ctx.lineTo(ballX, groundY); ctx.stroke();
    ctx.setLineDash([]);

    if (st.landed) {
      ctx.fillStyle = '#993C1D'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('落地', ballX, groundY - 6);
    }
  }

  function arrow(ctx, x1, y1, x2, y2, color, label) {
    ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    var ang = Math.atan2(y2 - y1, x2 - x1), ah = 7;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - ah * Math.cos(ang - 0.5), y2 - ah * Math.sin(ang - 0.5));
    ctx.lineTo(x2 - ah * Math.cos(ang + 0.5), y2 - ah * Math.sin(ang + 0.5));
    ctx.closePath(); ctx.fill();
    ctx.font = '11px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(label, x2 + 4, (y1 + y2) / 2);
  }

  // 光从一点射向界面中心 O，角度相对法线（竖直）
  function rayFromPoint(ctx, ox, oy, angleDeg, length, color, dashed, label) {
    var rad = angleDeg * Math.PI / 180;
    var ex = ox + Math.sin(rad) * length;
    var ey = oy - Math.cos(rad) * length;
    ctx.strokeStyle = color; ctx.lineWidth = 2;
    ctx.setLineDash(dashed ? [6, 5] : []);
    ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.setLineDash([]);
    // 箭头
    var ang = Math.atan2(ey - oy, ex - ox), ah = 9;
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(ex, ey);
    ctx.lineTo(ex - ah * Math.cos(ang - 0.45), ey - ah * Math.sin(ang - 0.45));
    ctx.lineTo(ex - ah * Math.cos(ang + 0.45), ey - ah * Math.sin(ang + 0.45));
    ctx.closePath(); ctx.fill();
    if (label) {
      ctx.font = '12px sans-serif'; ctx.fillStyle = color; ctx.textAlign = 'left';
      ctx.fillText(label, ex + 6, ey);
    }
  }

  function drawRefractionScene(canvas, st, focus, compact) {
    var ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    var midY = H / 2, ox = W / 2, len = Math.min(W, H) * 0.42;

    // 上下介质底色
    ctx.fillStyle = '#EAF2FB'; ctx.fillRect(0, 0, W, midY);
    ctx.fillStyle = '#FFF4E6'; ctx.fillRect(0, midY, W, H - midY);
    // 分界面
    ctx.strokeStyle = '#185FA5'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(0, midY); ctx.lineTo(W, midY); ctx.stroke();
    // 法线（虚线）
    ctx.strokeStyle = '#93A1B0'; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(ox, 20); ctx.lineTo(ox, H - 20); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#93A1B0'; ctx.font = '11px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('法线', ox, 16);

    // 介质标签
    ctx.textAlign = 'left'; ctx.font = '12px sans-serif';
    ctx.fillStyle = '#185FA5'; ctx.fillText('介质1 n₁=' + fmt(st.n1, 2), 12, midY - 12);
    ctx.fillStyle = '#993C1D'; ctx.fillText('介质2 n₂=' + fmt(st.n2, 2), 12, midY + 22);

    // 入射光线（从左上射向 O）
    rayFromPoint(ctx, ox, midY, -st.incident, len, '#2C2C2A', false, '入射 θ₁=' + fmt(st.incident, 0) + '°');
    // 反射光线（右上，对称）
    rayFromPoint(ctx, ox, midY, st.reflected, len, '#BA7517', false, '反射');
    // 折射光线（下方）或全反射提示
    if (st.totalInternal) {
      // 全反射：仅一条更强的反射光
      rayFromPoint(ctx, ox, midY, st.reflected, len * 1.05, '#E24B4A', false, '全反射');
      ctx.fillStyle = '#A32D2D'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('发生全反射（θ₁ > θc=' + fmt(st.critical, 1) + '°）', ox, H - 24);
    } else {
      rayFromPoint(ctx, ox, midY, 180 - st.theta2, len, '#1D9E75', false, '折射 θ₂=' + fmt(st.theta2, 1) + '°');
    }
    if (focus === 'critical' || focus === 'total') {
      ctx.strokeStyle = '#BA7517'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ox, midY, 16, 0, Math.PI * 2); ctx.stroke();
    }
  }

  function drawCircuitScene(canvas, st, focus, compact) {
    var ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#F7FAFE'; ctx.fillRect(0, 0, W, H);

    var cy = H * 0.52, left = W * 0.22, right = W * 0.78;
    var top = cy - 70, bottom = cy + 70;

    // 导线（矩形回路）
    ctx.strokeStyle = '#185FA5'; ctx.lineWidth = 3;
    ctx.strokeRect(left, top, right - left, bottom - top);
    // 电源（左侧，长短线表示）
    ctx.strokeStyle = '#2C2C2A'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(left - 8, cy - 16); ctx.lineTo(left - 8, cy + 16); ctx.stroke();
    ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(left + 8, cy - 10); ctx.lineTo(left + 8, cy + 10); ctx.stroke();
    ctx.fillStyle = '#2C2C2A'; ctx.font = '12px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('电源', left, bottom + 22);
    ctx.fillText(fmt(st.voltage, 1) + ' V', left, bottom + 38);

    // 电阻（右侧，锯齿）
    ctx.strokeStyle = '#BA7517'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    var rx = right, ry1 = cy - 30, ry2 = cy + 30, n = 6, seg = (ry2 - ry1) / n;
    ctx.moveTo(rx, ry1);
    for (var i = 0; i < n; i++) { ctx.lineTo(rx + (i % 2 ? -14 : 14), ry1 + seg * (i + 0.5)); }
    ctx.lineTo(rx, ry2); ctx.stroke();
    ctx.fillStyle = '#854F0B'; ctx.fillText('电阻 R=' + fmt(st.resistance, 1) + 'Ω', right, bottom + 22);

    // 电流表（顶部圆表）
    var ax = W / 2;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#185FA5'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(ax, top, 26, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0C447C'; ctx.font = 'bold 12px sans-serif';
    ctx.fillText('A', ax, top - 4);
    ctx.font = '11px sans-serif'; ctx.fillText(fmt(st.current, 2) + 'A', ax, top + 12);

    // 电流方向箭头（顶部导线）
    ctx.strokeStyle = '#1D9E75'; ctx.fillStyle = '#1D9E75'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(ax + 60, top); ctx.lineTo(ax + 100, top); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(ax + 104, top); ctx.lineTo(ax + 94, top - 5); ctx.lineTo(ax + 94, top + 5); ctx.closePath(); ctx.fill();
    ctx.textAlign = 'left'; ctx.font = '11px sans-serif'; ctx.fillText('电流 I', ax + 60, top - 10);

    // 底部数值面板
    ctx.fillStyle = '#22303F'; ctx.font = '13px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('I = V/R = ' + fmt(st.current, 2) + ' A      P = V·I = ' + fmt(st.power, 2) + ' W', W / 2, bottom + 48);
    if (focus === 'power' || focus === 'current' || focus === 'resistance' || focus === 'voltage') {
      ctx.strokeStyle = '#BA7517'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ax, top, 32, 0, Math.PI * 2); ctx.stroke();
    }
  }

  // 图表配置：按渲染器决定采样字段、纵轴上限与标签
  function chartConfig() {
    var kind = demo.render || 'ball';
    if (kind === 'refraction') return { label: '折射角 θ₂ (°)', max: 90, value: function (s) { return s.theta2 || 0; } };
    if (kind === 'circuit') return { label: '电流 I (A)', max: 12, value: function (s) { return s.current || 0; } };
    return { label: '速度 v (m/s)', max: Math.max(4, Math.sqrt(2 * engine.params.g * engine.params.height)),
      value: function (s) { return s.v || 0; } };
  }
  function chartValue(st) { return chartConfig().value(st); }

  function drawChart() {
    var c = $('chartCanvas'), ctx = c.getContext('2d'), W = c.width, H = c.height;
    var cfg = chartConfig();
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    var pad = 22, gw = W - pad * 2, gh = H - pad * 1.6;
    var maxT = DURATION, maxV = cfg.max;
    // 坐标轴
    ctx.strokeStyle = '#C9D3E0'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad, pad); ctx.lineTo(pad, pad + gh); ctx.lineTo(pad + gw, pad + gh); ctx.stroke();
    ctx.fillStyle = '#94A1B2'; ctx.font = '10px sans-serif';
    ctx.fillText(fmt(maxV, 0), 4, pad + 8); ctx.fillText(fmt(maxT, 0) + 's', pad + gw - 16, pad + gh + 12);
    if (history.length < 2) return;
    ctx.strokeStyle = '#1D9E75'; ctx.lineWidth = 2; ctx.beginPath();
    history.forEach(function (pt, i) {
      var x = pad + (pt.t / maxT) * gw;
      var y = pad + gh - (Math.min(pt.v, maxV) / maxV) * gh;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  // ---------- 现象对比 ----------
  function toggleCompare() {
    var groups = (demo.compare && Array.isArray(demo.compare.groups)) ? demo.compare.groups : [];
    if (groups.length < 2) {
      toast('该演示未配置现象对比');
      return;
    }
    compareOn = !compareOn;
    $('compareCard').hidden = !compareOn;
    $('compareBtn').classList.toggle('active', compareOn);
    if (compareOn) {
      compareEngines = groups.map(function (g) {
        var e = new PE.AnimationEngine({
          model: demo.physics.createModel(), params: Object.assign({}, g.params), duration: DURATION
        });
        e.on('finish', function () { finishedTime[g.label] = e.time; renderDiff(); });
        return e;
      });
      engines = [engine].concat(compareEngines);
      engine.pause();
      compareEngines.forEach(function (e) { e.reset(); });
      updatePlayBtn();
    } else {
      compareEngines.forEach(function (e) { if (e._raf) cancelAnimationFrame(e._raf); });
      compareEngines = [];
      engines = [engine];
    }
  }

  function renderDiff() {
    var g = (demo.compare && Array.isArray(demo.compare.groups)) ? demo.compare.groups : [];
    if (g.length < 2) return;
    var ta = finishedTime[g[0].label], tb = finishedTime[g[1].label];
    var el = $('diffBanner');
    if (ta != null && tb != null) {
      var diff = Math.abs(ta - tb);
      var faster = ta < tb ? g[0].label : g[1].label;
      el.innerHTML = '<b>' + faster + '</b> 更早落地，时间相差约 <b>' + fmt(diff, 2) + ' s</b>。' +
        (Math.abs(ta - tb) < 0.05 ? '两者几乎同时落地。' : '');
      el.classList.add('show');
    } else { el.textContent = ''; el.classList.remove('show'); }
  }

  function drawComparePanes() {
    if (!compareOn || compareEngines.length < 2) return;
    var g = (demo.compare && Array.isArray(demo.compare.groups)) ? demo.compare.groups : [];
    if (g.length < 2) return;
    var canvases = [$('comparePaneA').querySelector('canvas'), $('comparePaneB').querySelector('canvas')];
    compareEngines.forEach(function (e, i) {
      var st = e.model.getState();
      drawScene(canvases[i], st, '', true);
      var stat = $('paneStats' + (i === 0 ? 'A' : 'B'));
      var html = '<span>' + g[i].label + '</span>';
      ((demo.compare && demo.compare.metrics) || []).forEach(function (m) {
        html += '<b>' + m.label + ' ' + fmt(st[m.key], 2) + '</b>';
      });
      if (st.landed) html += '<em>已落地</em>';
      stat.innerHTML = html;
    });
  }

  // ---------- 引擎事件接线 ----------
  engine.on('frame', function (payload) {
    var st = payload.state;
    $('timeLabel').textContent = fmt(st.t, 2) + ' s';
    $('seekBar').value = Math.min(engine.time, DURATION);
    $('seekBar').max = DURATION;
    $('landedBadge').classList.toggle('show', !!st.landed);

    (demo.metrics || []).forEach(function (m) {
      var el = $('data-' + m.key);
      if (!el) return;
      var val = st[m.key];
      el.textContent = (val === null || val === undefined || !isFinite(val)) ? '—' : fmt(val, 2);
    });

    var steps = Array.isArray(demo.steps) ? demo.steps : [];
    drawScene($('sceneCanvas'), st, steps[activeStep] ? steps[activeStep].focus : '');
    // 采样曲线（避免过密）；仅在采样点变化时重绘图表，避免每帧无谓 canvas 重绘
    var last = history[history.length - 1];
    if (!last || st.t - last.t > 0.03) {
      history.push({ t: st.t, v: chartValue(st) });
      drawChart();
    }
    // 学习进度上报（由 learning-client 节流处理）
    if (window.LearningClient) {
      window.LearningClient.tickPlayback(engine.time, engine.state === PE.STATE.PLAYING);
    }
  });
  engine.on('state', updatePlayBtn);
  engine.on('finish', function () {
    if (!compareOn) toast('演示结束：物体已落地');
    if (window.LearningClient) window.LearningClient.markCompleted();
  });

  // ---------- 练习（按演示配置动态渲染） ----------
  function bindExercise() {
    var ex = demo.exercise;
    if (!ex) return;
    var panel = $('exercise');
    if (!panel) return;
    var qHtml = '<div class="card-head"><h3>想一想</h3></div>' +
      '<p class="exercise-q">' + ex.question + '</p>' +
      ex.options.map(function (o) {
        return '<div class="exercise-opt" data-answer="' + o.k + '">' + o.k + '. ' + o.t + '</div>';
      }).join('') +
      '<div class="exercise-feedback" id="exerciseFeedback"></div>';
    panel.innerHTML = qHtml;
    var opts = panel.querySelectorAll('.exercise-opt');
    for (var i = 0; i < opts.length; i++) {
      opts[i].addEventListener('click', function () {
        var ans = this.getAttribute('data-answer');
        var correct = ans === ex.answer;
        var fb = $('exerciseFeedback');
        fb.className = 'exercise-feedback show ' + (correct ? 'ok' : 'no');
        fb.textContent = correct ? ex.ok : ex.no;
        for (var j = 0; j < opts.length; j++) opts[j].classList.remove('picked');
        this.classList.add('picked');
      });
    }
  }

  // ---------- 初始化 ----------
  function init() {
    $('demoTitle').textContent = demo.meta.title;
    $('demoBrief').textContent = demo.meta.brief;
    $('seekBar').max = DURATION;
    // 图表标题随演示类型切换
    if ($('chartTitle')) $('chartTitle').textContent = chartConfig().label.replace(/ \(.*\)/, '') + '—时间曲线';
    if ($('chartLegend')) $('chartLegend').textContent = chartConfig().label;
    buildParams(); buildPresets(); buildSteps(); buildData();
    bindControls(); bindExercise();
    engine._emitFrame();
    // 对比场景在每次主帧时也重绘（对比引擎各自推进）
    engine.on('frame', drawComparePanes);
  }

  init();
};
