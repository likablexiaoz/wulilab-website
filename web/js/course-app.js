/*
 * course-app.js — 课程列表与课程详情
 */
(function () {
  'use strict';
  var api = window.Visitor.api;
  var vid = window.Visitor.getVisitorId();
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return window.Utils.escapeHtml(s); };

  // ---------- 列表页 ----------
  // 课程列表：读取课程与每门课进度，按学段筛选并渲染进度卡片
  async function initList() {
    var r = await api('/api/courses?status=published');
    var list = (r.code === 0 && r.data) ? r.data : [];
    // 学段筛选
    var grades = [];
    list.forEach(function (c) { if (c.grade && grades.indexOf(c.grade) < 0) grades.push(c.grade); });
    var fbox = $('courseFilters');
    // 复用页面已有的静态「全部学段」按钮，避免重复项
    var all = fbox.querySelector('[data-grade=""]');
    if (!all) {
      all = document.createElement('button');
      all.className = 'chip is-active'; all.setAttribute('data-grade', ''); all.textContent = '全部学段';
      fbox.appendChild(all);
    }
    all.addEventListener('click', function () {
      Array.prototype.forEach.call(fbox.querySelectorAll('.chip'), function (x) { x.classList.remove('is-active'); });
      all.classList.add('is-active'); render(list, '');
    });
    grades.forEach(function (g) {
      var b = document.createElement('button');
      b.className = 'chip'; b.setAttribute('data-grade', g); b.textContent = g;
      b.addEventListener('click', function () {
        Array.prototype.forEach.call(fbox.querySelectorAll('.chip'), function (x) { x.classList.remove('is-active'); });
        b.classList.add('is-active'); render(list, g);
      });
      fbox.appendChild(b);
    });
    render(list, '');

    async function render(items, grade) {
      var box = $('courseList');
      var shown = grade ? items.filter(function (c) { return c.grade === grade; }) : items;
      // 教师备课视图：直接渲染教学单元卡片，不再以学生进度为主视觉
      box.innerHTML = '';
      if (!shown.length) { $('emptyState').hidden = false; return; }
      $('emptyState').hidden = true;
      shown.forEach(function (c) {
        var card = document.createElement('div');
        card.className = 'tile catalog-card course-card teacher-course-card';
        var courseUrl = c.url || ('/course/' + c.id);
        card.innerHTML =
          '<span class="course-badge">' + esc(c.grade || '教材单元') + '</span>' +
          '<h3><a href="' + esc(courseUrl) + '">' + esc(c.title) + '</a></h3>' +
          '<p>' + esc(c.description || '按教材单元整理的演示资源') + '</p>' +
          (c.goal ? '<p class="course-goal">教学建议：' + esc(c.goal) + '</p>' : '') +
          '<div class="course-meta"><span>' + (c.item_count || 0) + ' 个教学章节</span>' +
          (c.weeks ? '<span>建议 ' + c.weeks + ' 课时</span>' : '') +
          '<span>教材同步</span></div>' +
          '<div class="course-teacher-actions">' +
            '<a class="btn btn-primary sm" href="' + esc(courseUrl) + '">进入备课单元 ↗</a>' +
            '<a class="btn sm" href="/category">按章节筛选</a>' +
          '</div>';
        box.appendChild(card);
      });
    }
  }

  // ---------- 详情页 ----------
  // 课程详情：渲染章节列表、统计进度、计算下一章建议并通知 SEO
  async function initDetail() {
    // 新规范 /course/<顺序编号>-<slug>；兼容 /course.html?id=<内部ID>
    var m = location.pathname.match(/\/course\/(\d+)(?:-[^/]*)?\/?$/);
    var pubNo = m ? Number(m[1]) : 0;
    var legacyId = Number(new URLSearchParams(location.search).get('id') || 0);
    if (!pubNo && !legacyId) { location.href = '/courses'; return; }
    var r = pubNo ? await api('/api/courses/by-seo/' + pubNo) : await api('/api/courses/' + legacyId);
    if (r.code !== 0) { $('detailTitle').textContent = '课程加载失败'; return; }
    var c = r.data;
    var id = c.id;
    $('crumbCourse').textContent = c.title;
    $('detailTitle').textContent = c.title;
    $('detailDesc').textContent = (c.description || '') +
      (c.goal ? ' 阶段目标：' + c.goal + '。' : '') +
      (c.weeks ? ' 建议周期：' + c.weeks + ' 周。' : '');
    $('detailBadge').textContent = c.grade || '全科';
    document.dispatchEvent(new CustomEvent('seo:content', {
      detail: { type: 'course', data: { title: c.title, description: c.description || '' } }
    }));

    var pg = await api('/api/courses/' + id + '/progress?visitor_id=' + encodeURIComponent(vid));
    var progress = (pg.code === 0) ? pg.data : { total: 0, completed: 0, percent: 0 };
    $('statChapters').textContent = progress.total;
    $('statDone').textContent = progress.completed;
    $('statPercent').textContent = progress.percent + '%';
    $('detailProgressBar').style.width = progress.percent + '%';

    // 已完成章节集合
    var doneSet = {};
    var pr = await api('/api/learning/progress?visitor_id=' + encodeURIComponent(vid));
    if (pr.code === 0 && pr.data) pr.data.forEach(function (p) { if (p.status === 'completed') doneSet[p.content_id] = true; });

    // 下一章建议：指向第一个未完成章节
    var next = (c.items || []).find(function (it) { return !doneSet[it.content_id]; });
    var nextCard = $('nextChapterCard');
    if (next && nextCard) {
      $('nextChapterTitle').textContent = next.content_title + (c.weeks ? ' · 建议本周完成' : '');
      $('nextChapterBtn').href = (next.content_url || ('/demo/' + next.content_id)) + '?course=' + id;
      nextCard.hidden = false;
    } else if (nextCard) {
      nextCard.hidden = true;
    }

    var box = $('chapterList'); box.innerHTML = '';
    if (!c.items || !c.items.length) {
      box.innerHTML = '<div class="empty-state">该课程还没有章节，教师可在管理端编排。</div>';
      return;
    }
    c.items.forEach(function (it, i) {
      var done = !!doneSet[it.content_id];
      var row = document.createElement('div');
      row.className = 'chapter' + (done ? ' done' : '');
      row.innerHTML =
        '<div class="chapter-idx">' + (done ? '·' : (i + 1)) + '</div>' +
        '<div class="chapter-main"><div class="chapter-title">' + esc(it.content_title || ('内容 #' + it.content_id)) + '</div>' +
        '<div class="chapter-sub">' + esc(it.content_summary || '点击观看该章节的动画演示') + '</div></div>' +
        '<span class="chapter-state">' + (done ? '已完成' : '未学习') + '</span>' +
        '<div class="chapter-actions">' +
        '<a class="btn sm" href="' + esc((it.content_url || ('/demo/' + it.content_id)) + '?course=' + id) + '">演示</a>' +
        '<a class="btn sm" href="/learn">题目演示</a>' +
        '</div>';
      box.appendChild(row);
    });
  }

  if ($('courseList')) initList();
  else if ($('chapterList')) initDetail();
})();
