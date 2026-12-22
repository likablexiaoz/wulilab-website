/*
 * curate-app.js — 演示编排器
 * 把题目核心信息转换为结构化演示计划，并输出可读预览、JSON 与 Markdown。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('curateForm')) return;
  var esc = function (s) { return window.Utils.escapeHtml(String(s == null ? '' : s)); };

  var MODE_LABEL = {
    config: '参数滑块', html: '过程动画', package: '状态对比包', geogebra: 'GeoGebra 拖拽'
  };

  var currentPlan = null;
  var currentTab = 'preview';

  function splitList(text) {
    return String(text || '').split(/[,，、]/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function buildPlan() {
    var title = $('curTitle').value.trim() || '未命名演示';
    var subject = $('curSubject').value;
    var difficulty = $('curDifficulty').value;
    var mode = $('curMode').value;
    var points = splitList($('curPoints').value);
    var model = $('curModel').value.trim() || '题目对应的核心物理模型';
    var pitfall = $('curPitfall').value.trim() || '把过程当作单一状态处理，忽略方向与边界条件';
    var evidence = $('curEvidence').value.trim() || '关键量随参数变化的趋势与题目结论一致';

    return {
      title: title,
      subject: subject,
      knowledge_points: points.length ? points : ['待补充知识点'],
      difficulty: difficulty,
      render_mode: mode,
      model: model,
      pitfall: pitfall,
      evidence: evidence,
      scenes: [
        {
          name: '模型建立',
          elements: [model, '题目已知量与正方向'],
          parameters: ['题目给定量'],
          key_frames: ['00:00 建立对象、正方向与适用规律'],
          interactions: ['点选研究对象']
        },
        {
          name: '过程演示',
          elements: ['过程轨迹', '关键物理量标注', MODE_LABEL[mode]],
          parameters: ['一次只改变一个核心变量'],
          key_frames: ['00:15 初始状态', '00:30 关键状态', '00:45 结果状态'],
          interactions: ['拖动参数滑块', '暂停并观察关键帧']
        },
        {
          name: '结论验证',
          elements: [evidence],
          parameters: ['变量回归初始值'],
          key_frames: ['01:00 改变条件后验证结论'],
          interactions: ['点击验证并比较前后状态']
        }
      ],
      steps: [
        { stage: 'predict', visual: '只显示初始状态，不播放结论', narration: '先预测：改变条件后，哪个量会变、哪个量保持不变？', duration: '30 秒' },
        { stage: 'observe', visual: '播放过程并高亮关键帧', narration: '观察可见证据：' + evidence + '。', duration: '45 秒' },
        { stage: 'explain', visual: '把轨迹与方程并排呈现', narration: '用' + model + '解释刚才的现象，明确适用条件。', duration: '45 秒' },
        { stage: 'verify', visual: '改变一个参数后重播', narration: '只改一个量，检验结论是否按预期变化；注意' + pitfall + '。', duration: '45 秒' },
        { stage: 'transfer', visual: '显示变式题干与迁移提示', narration: '把同一模型迁移到新条件，先判断模型是否仍然成立。', duration: '30 秒' }
      ],
      variations: [
        { stem: '保持模型不变，改变一个已知量，重新求原设问。', answer: ['写出同一关键方程', '代入新数值得到新结论'], target: '巩固公式与方向判断' },
        { stem: '改变边界条件或约束方式，判断原规律是否仍适用。', answer: ['说明适用条件变化', '给出修正后的结论'], target: '检验模型边界意识' },
        { stem: '保留物理情景，把求值改为定性判断或比较。', answer: ['指出决定结论的关键量', '用趋势或大小关系作答'], target: '训练从计算到判断的迁移' }
      ],
      acceptance: [
        '物理结论与题目条件自洽，单位和方向明确',
        '每个场景都有对应可见证据，不只给出结论',
        '五段讲解齐全，时长合计控制在 3 分钟以内',
        '三道变式难度递进，且均标注考查目标'
      ]
    };
  }

  function cells(items) {
    if (Array.isArray(items)) return items.map(esc).join('、');
    return esc(items || '');
  }

  function table(headers, rows) {
    return '<table class="curate-table"><thead><tr>' + headers.map(function (h) {
      return '<th>' + esc(h) + '</th>';
    }).join('') + '</tr></thead><tbody>' + rows.map(function (row) {
      return '<tr>' + row.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>';
    }).join('') + '</tbody></table>';
  }

  function renderPreview(p) {
    var stageLabel = {
      predict: '预测', observe: '观察', explain: '解释', verify: '验证', transfer: '迁移'
    };
    return '<div class="curate-summary"><h3>' + esc(p.title) + '</h3>' +
      '<p>模型：' + esc(p.model) + '。主要易错：' + esc(p.pitfall) + '。</p>' +
      '<div class="curate-badges"><span>' + esc(p.subject) + '</span><span>' + esc(p.difficulty) + '</span>' +
      '<span>' + esc(MODE_LABEL[p.render_mode] || p.render_mode) + '</span>' +
      p.knowledge_points.map(function (k) { return '<span>' + esc(k) + '</span>'; }).join('') + '</div></div>' +
      '<div class="curate-block"><h4>场景清单</h4>' + table(
        ['场景', '可见元素', '可调参数', '关键帧', '交互点'],
        p.scenes.map(function (s) {
          return [esc(s.name), cells(s.elements), cells(s.parameters), cells(s.key_frames), cells(s.interactions)];
        })) + '</div>' +
      '<div class="curate-block"><h4>五段讲解</h4>' + table(
        ['阶段', '画面', '旁白', '时长'],
        p.steps.map(function (s) {
          return [esc(stageLabel[s.stage] || s.stage), esc(s.visual), esc(s.narration), esc(s.duration)];
        })) + '</div>' +
      '<div class="curate-block"><h4>变式训练</h4>' + table(
        ['题干', '答案要点', '考查目标'],
        p.variations.map(function (v) {
          return [esc(v.stem), cells(v.answer), esc(v.target)];
        })) + '</div>' +
      '<div class="curate-block"><h4>验收标准</h4><ul class="curate-checklist">' +
      p.acceptance.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') + '</ul></div>';
  }

  function renderMarkdown(p) {
    var stageLabel = { predict: '预测', observe: '观察', explain: '解释', verify: '验证', transfer: '迁移' };
    var lines = ['# ' + p.title, '', '## 摘要', '',
      '- 学科：' + p.subject,
      '- 知识点：' + p.knowledge_points.join('、'),
      '- 难度：' + p.difficulty,
      '- 推荐形式：' + (MODE_LABEL[p.render_mode] || p.render_mode),
      '- 模型：' + p.model,
      '- 易错点：' + p.pitfall,
      '', '## 场景清单', '', '| 场景 | 可见元素 | 可调参数 | 关键帧 | 交互点 |', '| --- | --- | --- | --- | --- |'];
    p.scenes.forEach(function (s) {
      lines.push('| ' + [s.name, s.elements.join('、'), s.parameters.join('、'), s.key_frames.join('、'), s.interactions.join('、')].join(' | ') + ' |');
    });
    lines.push('', '## 五段讲解', '', '| 阶段 | 画面 | 旁白 | 时长 |', '| --- | --- | --- | --- |');
    p.steps.forEach(function (s) {
      lines.push('| ' + [stageLabel[s.stage] || s.stage, s.visual, s.narration, s.duration].join(' | ') + ' |');
    });
    lines.push('', '## 变式训练', '', '| 题干 | 答案要点 | 考查目标 |', '| --- | --- | --- |');
    p.variations.forEach(function (v) {
      lines.push('| ' + [v.stem, v.answer.join('、'), v.target].join(' | ') + ' |');
    });
    lines.push('', '## 验收标准', '');
    p.acceptance.forEach(function (a) { lines.push('- [ ] ' + a); });
    return lines.join('\n') + '\n';
  }

  function showTab(name) {
    currentTab = name;
    Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-tab') === name);
    });
    $('curPlaceholder').hidden = !currentPlan;
    $('curPreview').hidden = name !== 'preview' || !currentPlan;
    $('curJson').hidden = name !== 'json' || !currentPlan;
    $('curMarkdown').hidden = name !== 'markdown' || !currentPlan;
  }

  function setStatus(text) { $('curStatus').textContent = text; }

  function currentText() {
    if (!currentPlan) return '';
    if (currentTab === 'json') return JSON.stringify(currentPlan, null, 2);
    if (currentTab === 'markdown') return $('curMarkdown').textContent;
    return renderMarkdown(currentPlan);
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function fillSample() {
    $('curTitle').value = '2025 期中 T10｜轻杆两端小球倾倒的内力判断';
    $('curSubject').value = '力学';
    $('curDifficulty').value = '提高';
    $('curPoints').value = '质心运动, 内力做功, 系统守恒';
    $('curModel').value = '两球轻杆系统 + 质心平动';
    $('curMode').value = 'html';
    $('curPitfall').value = '把杆的弹力当作恒力，忽略质心只受外力';
    $('curEvidence').value = '质心轨迹保持竖直，两端速度方向相反';
    setStatus('已填入示例，点击生成查看方案。');
  }

  $('curSample').addEventListener('click', fillSample);

  $('curateForm').addEventListener('submit', function (e) {
    e.preventDefault();
    if (!$('curTitle').value.trim() || !$('curPoints').value.trim()) {
      setStatus('请先填写演示标题和知识点。');
      return;
    }
    currentPlan = buildPlan();
    $('curPreview').innerHTML = renderPreview(currentPlan);
    $('curJson').textContent = JSON.stringify(currentPlan, null, 2);
    $('curMarkdown').textContent = renderMarkdown(currentPlan);
    showTab('preview');
    setStatus('方案已生成，可切换标签查看 JSON 与 Markdown。');
  });

  Array.prototype.forEach.call(document.querySelectorAll('[data-tab]'), function (b) {
    b.addEventListener('click', function () { showTab(b.getAttribute('data-tab')); });
  });

  $('curCopy').addEventListener('click', function () {
    var text = currentText();
    if (!text) { setStatus('还没有可复制的内容。'); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { setStatus('已复制到剪贴板。'); },
        function () { setStatus('复制失败，请手动选择内容复制。'); });
    } else {
      setStatus('当前浏览器不支持自动复制，请手动选择内容复制。');
    }
  });

  $('curDownloadJson').addEventListener('click', function () {
    if (!currentPlan) { setStatus('请先生成方案。'); return; }
    download((currentPlan.title || '演示方案') + '.json', JSON.stringify(currentPlan, null, 2), 'application/json;charset=utf-8');
    setStatus('JSON 已下载。');
  });

  $('curDownloadMd').addEventListener('click', function () {
    if (!currentPlan) { setStatus('请先生成方案。'); return; }
    download((currentPlan.title || '演示方案') + '.md', $('curMarkdown').textContent, 'text/markdown;charset=utf-8');
    setStatus('Markdown 已下载。');
  });
})();
