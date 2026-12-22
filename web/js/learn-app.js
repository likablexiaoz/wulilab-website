/*
 * learn-app.js — 讲解与练习页逻辑
 * 讲解：读 demo-config 的 steps（分步）；练习：读 questions 接口、提交 answers 接口。
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var vid = window.Visitor.getVisitorId();
  var contentId = null;
  var steps = [];
  var stepIdx = 0;
  var questions = [];
  var questionAnimations = {}; // qid -> [animation]
  var answered = {}; // qid -> { correct, choice }
  // 三阶段：练习会话 / 模式 / 计时 / 报告
  var session = null;
  var practiceMode = 'order';
  var timerId = null;
  var startAt = 0;
  var submitted = false;
  var hintsShown = {};
  var selectedQuestionIds = [];   // 用户从习题列表选择的题目 ID

  var $ = function (id) { return document.getElementById(id); };

  // 统一请求失败文案与恢复入口：网络/超时/后端异常都保留用户作答，可原样重试。
  function requestError(e, fallback) {
    if (e && e.code === 'TIMEOUT') return '请求超时，请检查网络后重试';
    if (e && e.code === 'NETWORK') return '网络连接失败，请检查网络后重试';
    if (e && e.code === 'BAD_RESPONSE') return e.message || '服务响应异常，请稍后重试';
    return (e && e.message) || fallback || '提交失败，请重试';
  }
  function showNotice(message, actionLabel, action) {
    var box = $('quizNotice'); if (!box) return;
    box.innerHTML = '';
    box.appendChild(document.createTextNode(message));
    if (actionLabel && typeof action === 'function') {
      var btn = document.createElement('button');
      btn.className = 'link-btn'; btn.type = 'button'; btn.textContent = actionLabel;
      btn.addEventListener('click', action);
      box.appendChild(btn);
    }
    box.hidden = false;
  }
  function clearNotice() { var box = $('quizNotice'); if (box) { box.hidden = true; box.innerHTML = ''; } }

  function getContentId() {
    var p = new URLSearchParams(window.location.search);
    if (p.get('id')) return Number(p.get('id'));
    return null;
  }

  // 从课程章节进入时提供返回入口
  function applyCourseLink() {
    var a = $('backCourse'); if (!a) return;
    var course = new URLSearchParams(window.location.search).get('course');
    if (course && /^\d+$/.test(course)) {
      a.href = '/course/' + course;
      a.hidden = false;
    }
  }

  // ---------- 演示选择器：分类浏览 + 关键词搜索 ----------
  var allContents = [];
  var allCategories = [];
  var filter = { category: '', mode: '', keyword: '' };
  var MODE_LABEL = { config: '引擎交互', html: 'HTML 动画', package: '文件包' };

  function categoryLabel(c) {
    return c.category_name || '未分类';
  }
  // 教材章节名称较长，列表里用「必修一·第二章」这类短标签展示，完整名称仍保留在 hover 提示
  function shortCategory(name) {
    if (!name) return '未分类';
    var m = String(name).match(/^(选择性必修|必修)·第([一二三])册·第([一二三四五六七八九十]+)章/);
    if (m) return m[1] + m[2] + '·第' + m[3] + '章';
    return String(name).length > 18 ? String(name).slice(0, 18) + '…' : String(name);
  }
  function categoryMatch(c) {
    if (!filter.category) return true;
    // 册次筛选：内容所属章的 parent_id 等于册次 ID
    var book = allCategories.find(function (x) { return String(x.id) === filter.category && !x.parent_id; });
    if (book) {
      var contentCat = allCategories.find(function (x) { return String(x.id) === String(c.category_id); });
      return !!(contentCat && String(contentCat.parent_id) === String(book.id));
    }
    return String(c.category_id || '') === filter.category;
  }

  function contentMatches(c) {
    var q = filter.keyword.trim().toLowerCase();
    if (!categoryMatch(c)) return false;
    if (filter.mode && (c.render_mode || 'config') !== filter.mode) return false;
    if (!q) return true;
    var haystack = [c.title, c.summary, c.body, c.category_name, MODE_LABEL[c.render_mode || 'config']]
      .concat(c.tags || []).join(' ').toLowerCase();
    return haystack.indexOf(q) >= 0;
  }

  function renderFilterChips() {
    var catBox = $('pickerCats');
    catBox.innerHTML = '';
    var mkChip = function (o) {
      var b = document.createElement('button');
      b.className = 'picker-chip' + (filter.category === o.id ? ' is-active' : '');
      b.textContent = o.label;
      if (o.title) b.title = o.title;
      b.addEventListener('click', function () { filter.category = o.id; renderFilterChips(); renderResults(); });
      return b;
    };
    catBox.appendChild(mkChip({ id: '', label: '全部' }));
    if (allCategories.length) {
      allCategories.filter(function (x) { return !x.parent_id; }).forEach(function (book) {
        var group = document.createElement('span');
        group.className = 'picker-cat-group';
        group.appendChild(mkChip({ id: String(book.id), label: book.name, title: book.name }));
        allCategories.filter(function (x) { return String(x.parent_id) === String(book.id); }).forEach(function (ch) {
          group.appendChild(mkChip({ id: String(ch.id), label: ch.name, title: book.name + ' / ' + ch.name }));
        });
        catBox.appendChild(group);
      });
    } else {
      // 接口不可用时回退到内容自带分类
      var seen = {};
      allContents.forEach(function (c) {
        var id = String(c.category_id || '');
        if (!id || seen[id]) return;
        seen[id] = true;
        catBox.appendChild(mkChip({ id: id, label: shortCategory(c.category_name), title: c.category_name }));
      });
    }

    var modeBox = $('pickerModes');
    modeBox.innerHTML = '';
    var usedModes = {};
    allContents.forEach(function (c) { usedModes[c.render_mode || 'config'] = true; });
    [{ id: '', label: '全部' }].concat(Object.keys(MODE_LABEL).filter(function (k) { return usedModes[k]; }).map(function (k) {
      return { id: k, label: MODE_LABEL[k] };
    })).forEach(function (o) {
      var b = document.createElement('button');
      b.className = 'picker-chip' + (filter.mode === o.id ? ' is-active' : '');
      b.textContent = o.label;
      b.addEventListener('click', function () { filter.mode = o.id; renderFilterChips(); renderResults(); });
      modeBox.appendChild(b);
    });
  }

  function renderResults() {
    var box = $('pickerResults');
    var list = allContents.filter(contentMatches);
    $('pickerCount').textContent = '找到 ' + list.length + ' 个演示';
    if (!list.length) {
      box.innerHTML = '<div class="picker-empty">没有匹配的演示，试试更换关键词或重置筛选。</div>';
      return;
    }
    box.innerHTML = '';
    list.forEach(function (c) {
      var card = document.createElement('button');
      card.className = 'picker-item' + (Number(c.id) === Number(contentId) ? ' is-current' : '');
      card.innerHTML =
        '<span class="picker-item-top"><span class="picker-item-title">' + escapeHtml(c.title) + '</span>' +
        '<span class="picker-item-current">' + (Number(c.id) === Number(contentId) ? '当前' : '') + '</span></span>' +
        '<span class="picker-item-meta"><span class="picker-tag">' + escapeHtml(shortCategory(c.category_name)) + '</span>' +
        '<span class="picker-tag alt">' + escapeHtml(MODE_LABEL[c.render_mode || 'config']) + '</span></span>' +
        '<span class="picker-item-desc">' + escapeHtml(c.summary || (c.body || '').slice(0, 80) || '暂无简介') + '</span>';
      card.title = c.category_name || '';
      card.addEventListener('click', function () {
        if (Number(c.id) === Number(contentId)) { closePicker(); return; }  // 同内容直接收起
        var target = c.url || ('/demo/' + c.id);
        var course = new URLSearchParams(location.search).get('course');
        if (course && /^\d+$/.test(course)) target += '?course=' + encodeURIComponent(course);
        location.href = target;
      });
      box.appendChild(card);
    });
  }

  function openPicker() {
    $('pickerPanel').hidden = false;
    $('pickerMask').hidden = false;
    document.body.style.overflow = 'hidden';
    // 焦点交给搜索框，Esc 才能可靠关闭
    setTimeout(function () { $('pickerSearch').focus(); }, 0);
  }
  function closePicker() {
    $('pickerPanel').hidden = true;
    $('pickerMask').hidden = true;
    document.body.style.overflow = '';
    // 焦点还给触发按钮，保证键盘可达
    if ($('pickerOpen')) $('pickerOpen').focus();
  }
  function bindPicker() {
    $('pickerOpen').addEventListener('click', function (e) { e.stopPropagation(); openPicker(); });
    // 关闭按钮：同时处理 click 与触摸端 touchend，避免移动端点击被遮挡层吞掉
    $('pickerClose').addEventListener('click', function (e) { e.stopPropagation(); closePicker(); });
    $('pickerClose').addEventListener('touchend', function (e) { e.preventDefault(); e.stopPropagation(); closePicker(); }, { passive: false });
    // 遮罩点击关闭；面板内部点击不冒泡到遮罩
    $('pickerMask').addEventListener('click', closePicker);
    $('pickerPanel').addEventListener('click', function (e) { e.stopPropagation(); });
    $('pickerReset').addEventListener('click', function () {
      filter = { category: '', mode: '', keyword: '' };
      $('pickerSearch').value = '';
      renderFilterChips(); renderResults();
    });
    $('pickerSearch').addEventListener('input', function () {
      filter.keyword = this.value;
      renderResults();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('pickerPanel').hidden) closePicker();
    });
  }

  // 载入内容与分类数据，返回内容列表供默认内容解析使用
  async function loadPickerData() {
    var r = await api('/api/contents?status=published&pageSize=100');
    allContents = (r.code === 0 && r.data) ? r.data.list : [];
    var cr = await api('/api/categories');
    allCategories = (cr.code === 0 && cr.data) ? cr.data : [];
    // 按教材册次 → 章先后排序，保证选择列表与教材目录顺序一致
    allContents = window.Utils.sortByTextbook(allContents, allCategories);
    $('pickerCurrent').textContent = allContents.length ? '共 ' + allContents.length + ' 个可学演示' : '暂无演示';
    renderFilterChips();
    renderResults();
    return allContents;
  }

  async function resolveContent() {
    var list = await loadPickerData();
    if (contentId) {
      var c = await api('/api/contents/' + contentId);
      if (c.code === 0) return c.data;
    }
    if (list.length) {
      contentId = list[0].id;
      var detail = await api('/api/contents/' + contentId);
      return detail.data;
    }
    return null;
  }

  function renderSteps() {
    var nav = $('stepNav'); nav.innerHTML = '';
    steps.forEach(function (s, i) {
      var b = document.createElement('button');
      b.className = 'step-dot' + (i === stepIdx ? ' is-active' : '');
      b.textContent = i + 1;
      b.title = s.title || ('步骤 ' + (i + 1));
      (function (idx) { b.addEventListener('click', function () { showStep(idx); }); })(i);
      nav.appendChild(b);
    });
    $('stepCounter').textContent = steps.length ? (stepIdx + 1) + ' / ' + steps.length : '—';
    if (steps.length) {
      $('stepTitle').textContent = steps[stepIdx].title || ('步骤 ' + (stepIdx + 1));
      $('stepText').textContent = steps[stepIdx].text || '';
    } else {
      $('stepTitle').textContent = '讲解内容';
      $('stepText').textContent = '本演示暂未配置分步讲解。';
    }
    $('prevStep').disabled = stepIdx <= 0;
    $('nextStep').disabled = stepIdx >= steps.length - 1;
  }

  function showStep(i) {
    stepIdx = Math.max(0, Math.min(i, steps.length - 1));
    renderSteps();
    // 通知增强模块（批注/掌握度）刷新当前步骤状态
    document.dispatchEvent(new CustomEvent('learn:stepchange', { detail: { index: stepIdx } }));
  }

  var TYPE_LABEL = { single: '单选题', multiple: '多选题', judge: '判断题', blank: '填空题' };

  function renderQuestions() {
    var area = $('quizArea'); area.innerHTML = '';
    if (!questions.length) {
      area.innerHTML = '<p style="color:var(--c-ink-3)">本演示暂未配置练习题。</p>';
      $('quizProgress').textContent = '0 / 0';
      return;
    }
    questions.forEach(function (q, qi) {
      var item = document.createElement('div'); item.className = 'quiz-item';
      item.dataset.qid = q.id;
      // 题目关联动画
      var anims = questionAnimations[q.id] || [];
      if (anims.length) {
        var animBox = document.createElement('div');
        animBox.className = 'quiz-anim';
        animBox.innerHTML = '<button class="quiz-anim-toggle" type="button" aria-expanded="false">' +
          '<span class="quiz-anim-icon">|›</span> 观看动画辅助理解（' + anims.length + ' 个）' +
          '<span class="quiz-anim-caret">⌄</span></button>' +
          '<div class="quiz-anim-panel" hidden></div>';
        animBox.querySelector('.quiz-anim-toggle').addEventListener('click', function () {
          var panel = animBox.querySelector('.quiz-anim-panel');
          var btn = this;
          var open = panel.hidden;
          if (open && !panel.dataset.ready) {
            renderQuizAnimations(panel, anims);
            panel.dataset.ready = '1';
          }
          panel.hidden = !open;
          btn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
        item.appendChild(animBox);
      }

      var stem = document.createElement('div'); stem.className = 'quiz-stem';
      var markBtn = '<button class="quiz-mark' + (q.marked ? ' is-on' : '') + '" data-mark="' + q.id + '" title="收藏/标记本题">○</button>';
      stem.innerHTML = (qi + 1) + '. ' + escapeHtml(q.stem) +
        '<span class="quiz-type">' + (TYPE_LABEL[q.type] || '单选题') + '</span>' + markBtn;
      item.appendChild(stem);

      var selected = answered[q.id] ? (answered[q.id].choice || []).slice() : [];
      var opts = document.createElement('div'); opts.className = 'quiz-options';
      var isText = q.type === 'blank';
      if (isText) {
        var input = document.createElement('input');
        input.type = 'text'; input.className = 'quiz-blank';
        input.placeholder = '请输入答案';
        input.value = selected.length ? String(selected[0]) : '';
        input.addEventListener('input', function () { selected = [this.value]; });
        opts.appendChild(input);
      } else {
        var isMulti = q.type === 'multiple';
        q.options.forEach(function (opt, oi) {
          var label = document.createElement('label'); label.className = 'quiz-opt';
          var inp = document.createElement('input');
          inp.type = isMulti ? 'checkbox' : 'radio';
          inp.name = 'q_' + q.id; inp.value = String(oi);
          if (selected.indexOf(oi) >= 0) { inp.checked = true; label.classList.add('selected'); }
          inp.addEventListener('change', function () {
            if (isMulti) {
              selected = Array.prototype.slice.call(opts.querySelectorAll('input:checked')).map(function (el) { return Number(el.value); });
            } else { selected = [oi]; }
            Array.prototype.forEach.call(opts.querySelectorAll('.quiz-opt'), function (l) { l.classList.remove('selected'); });
            if (isMulti) {
              Array.prototype.forEach.call(opts.querySelectorAll('input:checked'), function (el) { el.closest('.quiz-opt').classList.add('selected'); });
            } else { label.classList.add('selected'); }
          });
          label.appendChild(inp);
          label.appendChild(document.createTextNode(' ' + escapeHtml(opt)));
          opts.appendChild(label);
        });
      }
      item.appendChild(opts);

      var submit = document.createElement('button');
      submit.className = 'btn btn-primary quiz-submit'; submit.textContent = '提交答案';
      var submitError = document.createElement('div');
      submitError.className = 'quiz-submit-error'; submitError.setAttribute('role', 'alert'); submitError.hidden = true;
      function failSubmit(message) {
        submit.disabled = false; submit.textContent = '重试提交';
        submitError.textContent = message; submitError.hidden = false;
      }
      submit.addEventListener('click', async function () {
        var choice = isText ? (selected[0] || '') : selected;
        if (isText ? !String(choice).trim() : !choice.length) {
          submitError.textContent = '请先作答'; submitError.hidden = false; return;
        }
        submit.disabled = true; submit.classList.add('is-loading'); submit.textContent = '提交中…';
        submitError.hidden = true;
        try {
          var payload = { visitor_id: vid, question_id: q.id, choice: choice };
          var url = '/api/learning/answers';
          if (session && !submitted) {
            url = '/api/practice/sessions/' + session.id + '/answers';
          }
          var r = await api(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
          if (r.code !== 0) { failSubmit(r.message || '提交失败，请重试'); return; }
          answered[q.id] = { correct: r.data.correct, choice: r.data.choice, detail: r.data };
          showFeedback(item, opts, q, r.data, submit);
          updateProgress();
        } catch (e) {
          failSubmit(requestError(e, '提交失败，请重试'));
        } finally {
          submit.classList.remove('is-loading');
        }
      });
      item.appendChild(submit);
      item.appendChild(submitError);

      // 反馈操作区：提示 / 再试一次 / 定位步骤
      var fbActions = document.createElement('div'); fbActions.className = 'quiz-fb-actions';
      item.appendChild(fbActions);

      if (answered[q.id]) {
        var d = answered[q.id].detail || {
          correct: answered[q.id].correct, choice: answered[q.id].choice,
          answer: questionAnswer(q), explanation: q.explanation
        };
        showFeedback(item, opts, q, d, submit);
      }
      area.appendChild(item);
    });
    updateProgress();
  }

  // 在题目内渲染关联动画列表，点击标签切换，iframe 复用演示页的沙箱策略
  function renderQuizAnimations(panel, anims) {
    panel.innerHTML = '';
    var tabs = document.createElement('div'); tabs.className = 'quiz-anim-tabs';
    var stage = document.createElement('div'); stage.className = 'quiz-anim-stage';
    var current = 0;
    function show(i) {
      current = i;
      Array.prototype.forEach.call(tabs.children, function (b, idx) {
        b.classList.toggle('is-active', idx === i);
      });
      var a = anims[i];
      stage.innerHTML = '';
      var f = document.createElement('iframe');
      f.setAttribute('title', a.title || '题目动画');
      f.setAttribute('sandbox', 'allow-scripts allow-forms allow-modals allow-same-origin allow-popups');
      f.setAttribute('referrerpolicy', 'no-referrer');
      if (a.source_type === 'link') {
        f.setAttribute('referrerpolicy', 'no-referrer');
      } else {
        f.srcdoc = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>html,body{margin:0;height:100%}' +
          'body{display:flex;align-items:center;justify-content:center;background:#fff}</style></head><body>' +
          a.content + '</body></html>';
      }
      stage.appendChild(f);
      if (a.source_type === 'link') {
        if (window.Shield) window.Shield.setFrame(f, a.content); else f.src = a.content;
      }
    }
    anims.forEach(function (a, i) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'quiz-anim-tab';
      b.textContent = a.title || ('动画 ' + (i + 1));
      b.addEventListener('click', function () { show(i); });
      tabs.appendChild(b);
    });
    panel.appendChild(tabs); panel.appendChild(stage);
    if (anims.length) show(0);
  }

  // 批量拉取各题目的动画，避免逐题请求
  async function loadQuestionAnimations() {
    if (!questions.length) return;
    try {
      var rs = await Promise.all(questions.map(function (q) {
        return api('/api/learning/questions/' + q.id + '/animations');
      }));
      rs.forEach(function (r, i) {
        if (r.code === 0 && r.data && r.data.length) questionAnimations[questions[i].id] = r.data;
      });
    } catch (e) { /* 动画不可用时不影响练习本身 */ }
  }

  async function loadMarks() {
    try {
      var r = await api('/api/practice/marks?visitor_id=' + encodeURIComponent(vid));
      if (r.code !== 0 || !r.data) return;
      var ids = r.data.map(function (m) { return m.question_id; });
      questions.forEach(function (q) { q.marked = ids.indexOf(q.id) >= 0; });
    } catch (e) { /* 标记不可用时不影响练习 */ }
  }

  function questionAnswer(q) { return q.answer || []; }

  // 读取该访客在本内容下的历史作答；同一题取最新一次（接口按时间倒序返回）
  async function loadAnswers() {
    if (!contentId) return;
    try {
      var r = await api('/api/learning/answers?visitor_id=' + encodeURIComponent(vid) +
        '&content_id=' + encodeURIComponent(contentId));
      if (r.code !== 0 || !r.data) return;
      r.data.forEach(function (a) {
        if (answered[a.question_id]) return;
        answered[a.question_id] = {
          correct: !!a.correct,
          choice: (a.choice || []).map(function (i) { return Number(i); })
        };
      });
    } catch (e) { /* 接口不可用时按新会话处理 */ }
  }

  function showFeedback(item, opts, q, data, submit) {
    var isText = q.type === 'blank';
    if (!isText) {
      Array.prototype.forEach.call(opts.querySelectorAll('.quiz-opt'), function (label, i) {
        var input = label.querySelector('input');
        label.classList.add('locked'); input.disabled = true;
        if ((data.answer || []).indexOf(i) >= 0) label.classList.add('correct');
        else if ((data.choice || []).indexOf(i) >= 0) label.classList.add('wrong');
        // 逐选项解析：在选项后追加说明
        var oe = (q.option_explanations || data.option_explanations || {})[String(i)];
        if (oe) {
          var tip = label.querySelector('.opt-explain');
          if (!tip) { tip = document.createElement('span'); tip.className = 'opt-explain'; label.appendChild(tip); }
          tip.textContent = ' — ' + oe;
        }
      });
    }
    submit.disabled = true; submit.textContent = '已作答';
    var old = item.querySelector('.quiz-feedback'); if (old) old.remove();
    var fb = document.createElement('div');
    fb.className = 'quiz-feedback ' + (data.correct ? 'ok' : 'no');
    var answerText = isText
      ? (data.answer || []).join(' / ')
      : (data.answer || []).map(function (i) { return String.fromCharCode(65 + i); }).join('、');
    fb.innerHTML = '<b>' + (data.correct ? '回答正确' : '回答有误') + '</b>' +
      (isText ? '参考答案：' : '正确答案：') + escapeHtml(answerText) +
      (data.explanation ? '<br>' + escapeHtml(data.explanation) : '');
    item.appendChild(fb);

    var actions = item.querySelector('.quiz-fb-actions');
    if (actions) {
      actions.innerHTML = '';
      // 提示按钮（规则化，不直接给答案）
      var hint = document.createElement('button');
      hint.className = 'btn sm'; hint.textContent = '查看提示';
      hint.addEventListener('click', async function () {
        var r = await api('/api/practice/hint?question_id=' + q.id + '&choice=' +
          encodeURIComponent((data.choice || []).join(',')));
        if (r.code !== 0) { alert(r.message); return; }
        var box = item.querySelector('.quiz-hint');
        if (!box) { box = document.createElement('div'); box.className = 'quiz-hint'; item.appendChild(box); }
        box.innerHTML = '<b>学习提示</b><br>' + (r.data.hints || []).map(escapeHtml).join('<br>');
        if (r.data.step_index != null) {
          box.innerHTML += '<br><button class="link-btn" data-jump-step="' + r.data.step_index + '">查看对应讲解步骤 →</button>';
        }
      });
      actions.appendChild(hint);
      // 再试一次：仅题目允许重做且未交卷
      if (q.allow_retry && !submitted) {
        var retry = document.createElement('button');
        retry.className = 'btn sm'; retry.textContent = '再试一次';
        retry.addEventListener('click', function () {
          delete answered[q.id];
          if (hintsShown[q.id]) delete hintsShown[q.id];
          renderQuestions();
        });
        actions.appendChild(retry);
      }
      // 定位步骤（讲练映射）
      if (q.step_index != null && steps.length) {
        var jump = document.createElement('button');
        jump.className = 'btn sm'; jump.textContent = '定位讲解步骤';
        jump.addEventListener('click', function () { showStep(Number(q.step_index)); });
        actions.appendChild(jump);
      }
    }
  }

  // ---------- 三阶段：练习会话、计时、报告、标记、快捷键 ----------
  var deadlineAt = 0;
  function startTimer() {
    stopTimer();
    startAt = Date.now();
    deadlineAt = practiceMode === 'timed'
      ? startAt + Number(($('timedMinutes') && $('timedMinutes').value) || 3) * 60000
      : 0;
    timerId = setInterval(function () {
      var now = Date.now();
      var s = Math.floor((now - startAt) / 1000);
      var el = $('quizTimerVal');
      if (el) el.textContent = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
      if (deadlineAt) {
        var left = Math.max(0, Math.floor((deadlineAt - now) / 1000));
        var cd = $('quizCountdown'); if (cd) cd.hidden = false;
        var cv = $('quizCountdownVal');
        if (cv) cv.textContent = String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0');
        if (left <= 0) { stopTimer(); submitPractice(true); }
      }
    }, 1000);
    $('quizTimer').hidden = false;
    var cdBox = $('quizCountdown'); if (cdBox) cdBox.hidden = !deadlineAt;
  }
  function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }

  async function startPractice() {
    if (!questions.length) { showNotice('暂无练习题目'); return; }
    var btn = $('startPractice');
    if (btn) { btn.disabled = true; btn.classList.add('is-loading'); btn.textContent = '开始中…'; }
    clearNotice();
    var payload = { visitor_id: vid, content_id: contentId, mode: practiceMode, limit: questions.length };
    // 若在习题列表中选过题，按选中列表建会话
    if (selectedQuestionIds.length) payload.question_ids = selectedQuestionIds.slice();
    try {
      var r = await api('/api/practice/sessions?visitor_id=' + encodeURIComponent(vid), {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (r.code !== 0) { showNotice(r.message || '开始练习失败，请重试'); return; }
      session = r.data; submitted = false; answered = {};
      var ids = session.question_ids || [];
      questions = ids.map(function (id) { return questions.find(function (q) { return q.id === id; }); }).filter(Boolean);
      // 保持题目原顺序（random 模式由服务端打乱）
      $('quizActions').hidden = false;
      $('quizReport').hidden = true;
      $('quizSummary').hidden = true;
      startTimer();
      renderQuestions();
      clearNotice();
    } catch (e) {
      showNotice(requestError(e, '开始练习失败，请重试'));
    } finally {
      if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); btn.textContent = '开始练习'; }
    }
  }

  var submittingPractice = false;
  async function submitPractice(auto) {
    if (!session || submitted || submittingPractice) return;
    submittingPractice = true;
    var btn = $('submitPractice');
    if (btn) { btn.disabled = true; btn.classList.add('is-loading'); btn.textContent = '交卷中…'; }
    clearNotice();
    if (auto) showNotice('时间到，已自动交卷');
    var elapsed = Math.floor((Date.now() - startAt) / 1000);
    var currentSession = session.id;
    function loadReport(retry) {
      return api('/api/practice/sessions/' + currentSession + '/report').then(function (rp) {
        if (rp.code === 0) { clearNotice(); renderReport(rp.data); }
        else showNotice(rp.message || '报告加载失败', '重试', function () { loadReport(true); });
      }).catch(function (e2) {
        showNotice(requestError(e2, '报告加载失败'), '重试', function () { loadReport(true); });
      });
    }
    try {
      var r = await api('/api/practice/sessions/' + currentSession, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ time_spent: elapsed })
      });
      if (r.code !== 0) { showNotice(r.message || '交卷失败，请重试'); return; }
      stopTimer();
      submitted = true;
      await loadReport(false);
    } catch (e) {
      showNotice(requestError(e, '交卷失败，请重试'));
    } finally {
      submittingPractice = false;
      if (btn) { btn.disabled = false; btn.classList.remove('is-loading'); btn.textContent = '交卷并查看报告'; }
    }
  }

  function renderReport(rep) {
    var box = $('quizReport'); box.hidden = false;
    var weak = (rep.weak_steps || []).map(function (w) {
      var jump = w.step_index != null ? '<button class="link-btn" data-report-step="' + w.step_index + '">看步骤 →</button>' : '';
      return '<li>' + escapeHtml(w.stem) + ' ' + jump + '</li>';
    }).join('');
    box.innerHTML =
      '<h3>练习报告</h3>' +
      '<div class="report-stats"><div><b>' + rep.accuracy + '%</b><span>正确率</span></div>' +
      '<div><b>' + rep.correct + '/' + rep.total + '</b><span>答对题数</span></div>' +
      '<div><b>' + Math.floor(rep.time_spent / 60) + '分' + (rep.time_spent % 60) + '秒</b><span>用时</span></div></div>' +
      (weak ? '<div class="report-weak"><b>待巩固知识点</b><ul>' + weak + '</ul></div>' : '<p>全部答对，掌握得很好！</p>') +
      '<button class="btn sm" id="exportReport">导出报告</button>';
    box.querySelector('#exportReport').addEventListener('click', function () {
      var text = '练习报告\n内容：' + document.title + '\n正确率：' + rep.accuracy + '%\n答对：' + rep.correct + '/' + rep.total +
        '\n用时：' + rep.time_spent + '秒\n\n待巩固：\n' + (rep.weak_steps || []).map(function (w) { return '- ' + w.stem; }).join('\n');
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = '练习报告.txt'; a.click(); URL.revokeObjectURL(a.href);
    });
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function bindPracticeControls() {
    $('quizModeTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-mode]'); if (!b) return;
      practiceMode = b.dataset.mode;
      Array.prototype.forEach.call(this.querySelectorAll('.quiz-mode'), function (x) { x.classList.remove('is-active'); });
      b.classList.add('is-active');
      if ($('timedSetting')) $('timedSetting').hidden = practiceMode !== 'timed';
    });
    $('startPractice').addEventListener('click', startPractice);
    $('submitPractice').addEventListener('click', submitPractice);
    $('restartPractice').addEventListener('click', function () { location.reload(); });
    $('quizArea').addEventListener('click', async function (e) {
      var m = e.target.closest('[data-mark]');
      if (m) {
        var r = await api('/api/practice/marks?visitor_id=' + encodeURIComponent(vid), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ visitor_id: vid, question_id: Number(m.dataset.mark) })
        });
        if (r.code === 0) m.classList.toggle('is-on', r.data.marked);
        return;
      }
      var s = e.target.closest('[data-jump-step],[data-report-step]');
      if (s) {
        var idx = s.dataset.jumpStep || s.dataset.reportStep;
        if (idx != null) showStep(Number(idx));
      }
    });
    // 键盘快捷键：← → 切步骤；1-9 选择选项；Enter 提交当前聚焦题
    document.addEventListener('keydown', function (e) {
      // 悬浮层打开时不触发页面快捷键，避免误操作
      if ($('pickerPanel') && !$('pickerPanel').hidden) return;
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key === 'ArrowLeft') { showStep(stepIdx - 1); }
      else if (e.key === 'ArrowRight') { showStep(stepIdx + 1); }
      else if (/^[1-9]$/.test(e.key)) {
        var item = e.target.closest('.quiz-item');
        if (item) {
          var opts = item.querySelectorAll('.quiz-opt input, .quiz-blank');
          var target = opts[Number(e.key) - 1];
          if (target) { target.click(); }
        }
      }
    });
  }

  function updateProgress() {
    var done = Object.keys(answered).length;
    var correct = Object.keys(answered).filter(function (k) { return answered[k].correct; }).length;
    $('quizProgress').textContent = done + ' / ' + questions.length;
    if (done === questions.length && questions.length > 0) {
      var s = $('quizSummary'); s.hidden = false;
      s.innerHTML = '练习完成：共 <b>' + questions.length + '</b> 题，答对 <b>' + correct + '</b> 题。' +
        (correct === questions.length ? ' 全部正确，掌握得很好！' : ' 再看看解析，或回到讲解重读一遍。');
    }
  }

  function escapeHtml(s) { return window.Utils.escapeHtml(s); }

  async function init() {
    applyCourseLink();
    bindPicker();
    contentId = getContentId();
    var content = await resolveContent();
    if (content) {
      $('pickerCurrent').textContent = content.title;
      $('learnTitle').textContent = content.title;
      $('learnBrief').textContent = content.summary || '跟随分步讲解理解规律，再用随堂练习检验掌握程度。';
      if (contentId) $('toDemo').href = content.url || ('/demo/' + contentId);
      // 分步讲解
      try {
        var cfg = await api('/api/contents/' + contentId + '/demo-config');
        if (cfg.code === 0 && cfg.data.steps && cfg.data.steps.length) steps = cfg.data.steps;
      } catch (e) { /* 无讲解配置时降级为提示 */ }
    }
    renderSteps();

    // 题目
    try {
      var qs = await api('/api/learning/questions?content_id=' + contentId);
      if (qs.code === 0) questions = qs.data;
    } catch (e) { /* 接口不可用时显示空 */ }
    await Promise.all([loadAnswers(), loadQuestionAnimations(), loadMarks()]);
    renderQuestions();
    bindPracticeControls();

    $('prevStep').addEventListener('click', function () { showStep(stepIdx - 1); });
    $('nextStep').addEventListener('click', function () { showStep(stepIdx + 1); });
  }

  // 暴露给增强模块（learn-extras-app.js）使用
  window.LearnContext = {
    api: api,
    vid: vid,
    get contentId() { return contentId; },
    getStepIndex: function () { return stepIdx; },
    setSelection: function (ids) { selectedQuestionIds = Array.isArray(ids) ? ids.slice() : []; }
  };

  init();
})();
