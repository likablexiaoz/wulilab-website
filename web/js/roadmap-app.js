/*
 * roadmap-app.js — 学习路径页：课程时间轴、总体完成度与下一章建议
 * 数据全部来自现有公开接口，不改变任何业务写入逻辑。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  if (!$('roadmapList')) return;
  var api = window.Visitor.api;
  var esc = function (s) { return window.Utils.escapeHtml(String(s == null ? '' : s)); };

  function state(text) { return '<div class="empty-state">' + esc(text) + '</div>'; }

  // 汇总区：输入已完成/总章节数与进行中课程数，输出百分比、进度条与提示文案
  function setOverview(done, total, startedCourses) {
    var percent = total ? Math.round(done * 100 / total) : 0;
    $('roadmapPercent').textContent = percent + '%';
    $('roadmapDone').textContent = done;
    $('roadmapTotal').textContent = total;
    $('roadmapCourses').textContent = startedCourses;
    $('roadmapTrack').style.width = percent + '%';
    $('roadmapTip').textContent = percent === 100
      ? '全部章节已完成，可以回到课程页做系统复习。'
      : (percent === 0
        ? '从第一门课程的第一章开始，完成演示后进度会自动更新。'
        : '继续完成当前课程，章节标记为完成后这里会同步更新。');
  }

  // 页面入口：并行拉取课程、详情与进度，渲染时间轴并计算每门课的下一章
  async function init() {
    var listR = await api('/api/courses?status=published');
    if (listR.code !== 0 || !listR.data.length) {
      $('roadmapList').innerHTML = state('课程数据加载失败或暂无课程。');
      setOverview(0, 0, 0);
      return;
    }
    var courses = listR.data;
    var progR = await api(window.Visitor.withVisitor('/api/learning/progress'));
    var doneSet = {};
    if (progR.code === 0 && Array.isArray(progR.data)) {
      progR.data.forEach(function (p) { if (p.status === 'completed') doneSet[p.content_id] = true; });
    }

    var details = await Promise.all(courses.map(function (c) {
      return Promise.all([
        api('/api/courses/' + c.id),
        api(window.Visitor.withVisitor('/api/courses/' + c.id + '/progress'))
      ]).then(function (r) { return { course: c, detail: r[0], progress: r[1] }; });
    }));

    var totalDone = 0, totalItems = 0, started = 0;
    var html = details.map(function (d, i) {
      var c = d.course;
      var items = (d.detail.code === 0 && d.detail.data.items) ? d.detail.data.items : [];
      var p = (d.progress.code === 0) ? d.progress.data : { total: items.length, completed: 0, percent: 0 };
      totalDone += p.completed || 0;
      totalItems += p.total || 0;
      if (p.completed > 0) started++;

      var next = items.find(function (it) { return !doneSet[it.content_id]; });
      var nextHtml = next
        ? '<div class="roadmap-next"><span>下一章：' + esc(next.content_title) + '</span>' +
          '<a href="' + esc((next.content_url || ('/demo/' + next.content_id)) + '?course=' + c.id) + '">继续学习 →</a></div>'
        : (items.length ? '<div class="roadmap-next"><span>本课程章节已全部完成</span>' +
          '<a href="' + esc(c.url || ('/course/' + c.id)) + '">查看课程 →</a></div>' : '');

      return '<article class="roadmap-row">' +
        '<div class="roadmap-node">' + (i + 1 < 10 ? '0' + (i + 1) : i + 1) + '</div>' +
        '<div class="roadmap-card">' +
        '<div class="roadmap-card-head">' +
        '<span class="roadmap-grade">' + esc(c.grade || '高中') + '</span>' +
        (c.weeks ? '<span class="roadmap-weeks">建议 ' + c.weeks + ' 周</span>' : '') +
        '</div>' +
        '<h3><a href="' + esc(c.url || ('/course/' + c.id)) + '">' + esc(c.title) + '</a></h3>' +
        (c.goal ? '<p class="roadmap-goal">' + esc(c.goal) + '</p>' : '') +
        '<div class="roadmap-progress"><div class="roadmap-track"><i style="width:' + (p.percent || 0) + '%"></i></div>' +
        '<span class="roadmap-count">' + (p.completed || 0) + '/' + (p.total || 0) + ' 节 · ' + (p.percent || 0) + '%</span></div>' +
        nextHtml +
        '</div></article>';
    }).join('');

    $('roadmapList').innerHTML = html;
    setOverview(totalDone, totalItems, started);
  }

  init().catch(function (e) {
    $('roadmapList').innerHTML = state('学习路径加载失败：' + (e && e.message ? e.message : e));
  });
})();
