/*
 * workbench-app.js — 班主任工作台
 * 3 个模块：违纪记录、请假记录、学生汇总。
 * 严格单向调用：事件 → 写数据 → refreshAll() → 各渲染函数独立读取 state。
 */
(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return window.Utils.escapeHtml(s == null ? '' : String(s)); };
  var state = { summary: null, disciplines: [], leaves: [] };

  function token() {
    try { return localStorage.getItem('cms_user_token') || localStorage.getItem('cms_admin_token') || ''; }
    catch (_) { return ''; }
  }
  function me() {
    try { return JSON.parse(localStorage.getItem('cms_user') || 'null'); } catch (_) { return null; }
  }
  async function api(path, options) {
    var opt = options || {};
    opt.headers = Object.assign({ Accept: 'application/json' }, opt.headers || {});
    if (token()) opt.headers.Authorization = 'Bearer ' + token();
    try {
      var r = await fetch(path, opt);
      return await r.json();
    } catch (e) { return { code: -1, message: e.message }; }
  }
  function post(path, body) {
    return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  }
  function put(path, body) {
    return api(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  }
  function toast(msg) {
    var t = document.createElement('div');
    t.className = 'wb-toast'; t.textContent = msg; document.body.appendChild(t);
    setTimeout(function () { t.classList.add('show'); }, 20);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 2400);
  }
  function fmt(v) {
    if (!v) return '—';
    var d = new Date(v);
    return isNaN(d) ? String(v).slice(0, 10) : d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).replace(/\//g, '-');
  }
  function today() { return new Date().toISOString().slice(0, 10); }
  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // ---------- 渲染层：互不调用 ----------
  function renderToday() {
    var d = state.summary || {};
    var items = [];
    if ((d.today_discipline || []).length) {
      items.push('<div class="today-item"><b>今日违纪 ' + d.today_discipline.length + ' 条</b><span>请确认处理结果</span></div>');
    }
    (d.pending_handling || []).slice(0, 4).forEach(function (r) {
      items.push('<div class="today-item warn"><b>' + esc(r.student_name) + ' · ' + esc(r.category) + '</b>' +
        '<span>' + esc(r.description || '待跟进') + '</span>' +
        '<button class="btn sm" data-handle-d="' + r.id + '">标记已教育</button></div>');
    });
    (d.pending_leave || []).slice(0, 4).forEach(function (r) {
      items.push('<div class="today-item"><b>' + esc(r.student_name) + ' · ' + esc(r.leave_type) + '</b>' +
        '<span>' + fmt(r.start_at) + ' 至 ' + fmt(r.end_at) + '</span>' +
        '<button class="btn sm" data-handle-l="' + r.id + '">批准</button></div>');
    });
    (d.overdue_leave || []).slice(0, 4).forEach(function (r) {
      items.push('<div class="today-item danger"><b>' + esc(r.student_name) + ' · 请假未销</b>' +
        '<span>应于 ' + fmt(r.end_at) + ' 返校</span>' +
        '<button class="btn sm" data-cancel-l="' + r.id + '">销假</button></div>');
    });
    $('classToday').innerHTML = '<div class="today-head"><b>今天要处理</b><span>' +
      ((d.pending_handling || []).length + (d.pending_leave || []).length + (d.overdue_leave || []).length) +
      ' 项待办</span></div>' + (items.join('') || '<div class="extra-empty">今天没有待处理事项。</div>');
  }
  function renderStudentOptions() {
    var names = (state.summary.students || []).map(function (s) { return s.name; });
    $('studentOptions').innerHTML = names.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
  }
  function renderDisciplineList() {
    var list = state.disciplines || [];
    $('disciplineList').innerHTML = list.length ? list.map(function (r) {
      var sel = ['待跟进', '已教育', '已联系家长', '已处理'].map(function (v) {
        return '<option value="' + v + '"' + (r.handling === v ? ' selected' : '') + '>' + v + '</option>';
      }).join('');
      return '<article class="wb-record"><div class="wb-record-main"><b>' + esc(r.student_name) + '</b>' +
        '<span>' + fmt(r.occurred_at) + ' · ' + esc(r.category) + ' · ' + esc(r.severity) + '</span>' +
        '<p>' + esc(r.description || '') + '</p></div>' +
        '<div class="wb-record-actions"><select class="sel" data-handling="' + r.id + '">' + sel + '</select>' +
        '<button class="btn sm" data-del-d="' + r.id + '">删除</button></div></article>';
    }).join('') : '<div class="teach-empty">暂无违纪记录。</div>';
  }
  function renderLeaveList() {
    var list = state.leaves || [];
    $('leaveList').innerHTML = list.length ? list.map(function (r) {
      var sel = ['待确认', '已批准', '已销假'].map(function (v) {
        return '<option value="' + v + '"' + (r.status === v ? ' selected' : '') + '>' + v + '</option>';
      }).join('');
      return '<article class="wb-record"><div class="wb-record-main"><b>' + esc(r.student_name) + '</b>' +
        '<span>' + fmt(r.start_at) + ' 至 ' + fmt(r.end_at) + ' · ' + esc(r.leave_type) + '</span>' +
        '<p>' + esc(r.reason || '') + '</p></div>' +
        '<div class="wb-record-actions"><select class="sel" data-leave-status="' + r.id + '">' + sel + '</select>' +
        '<button class="btn sm" data-del-l="' + r.id + '">删除</button></div></article>';
    }).join('') : '<div class="teach-empty">暂无请假记录。</div>';
  }
  function renderSummary() {
    var rows = (state.summary.students || []).map(function (s) {
      return '<tr><td><b>' + esc(s.name) + '</b><small>' + esc(s.student_no || '') + '</small></td>' +
        '<td>' + s.discipline_count + '</td><td>' + s.leave_count + '</td><td>' + s.leave_days + ' 天</td>' +
        '<td>' + fmt(s.last_discipline) + '</td><td>' + fmt(s.last_leave) + '</td></tr>';
    }).join('');
    $('summaryRows').innerHTML = rows || '<tr><td colspan="6" class="empty">暂无学生，请先添加学生或载入示例数据。</td></tr>';
  }

  // ---------- 统一刷新入口 ----------
  async function refreshAll() {
    var s = await api('/api/class/summary');
    if (s.code !== 0) { toast(s.message || '数据加载失败'); return; }
    if (!s.data.students.length && !localStorage.getItem('wb_class_seeded')) {
      await post('/api/class/samples', {});
      localStorage.setItem('wb_class_seeded', '1');
      s = await api('/api/class/summary');
    }
    state.summary = s.data || {};
    state.disciplines = (s.data && s.data.disciplines) || [];
    state.leaves = (s.data && s.data.leaves) || [];
    renderToday();
    renderStudentOptions();
    renderDisciplineList();
    renderLeaveList();
    renderSummary();
  }

  function bind() {
    $('disciplineForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var r = await post('/api/class/discipline', {
        student_name: $('dName').value.trim(),
        occurred_at: $('dDate').value,
        category: $('dCategory').value,
        severity: $('dSeverity').value,
        description: $('dDesc').value.trim(),
        handling: $('dHandling').value
      });
      toast(r.code === 0 ? '违纪记录已保存' : r.message);
      if (r.code === 0) { e.target.reset(); $('dDate').value = today(); await refreshAll(); }
    });
    $('leaveForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var r = await post('/api/class/leave', {
        student_name: $('lName').value.trim(), start_at: $('lStart').value, end_at: $('lEnd').value,
        leave_type: $('lType').value, reason: $('lReason').value.trim(), status: $('lStatus').value
      });
      toast(r.code === 0 ? '请假记录已保存' : r.message);
      if (r.code === 0) { e.target.reset(); $('lStart').value = today(); $('lEnd').value = today(); await refreshAll(); }
    });
    $('studentForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      var r = await post('/api/class/students', { name: $('sName').value.trim(), student_no: $('sNo').value.trim() });
      toast(r.code === 0 ? '学生已添加' : r.message);
      if (r.code === 0) { e.target.reset(); await refreshAll(); }
    });
    $('disciplineList').addEventListener('click', async function (e) {
      var btn = e.target.closest('[data-del-d]'); if (!btn) return;
      var r = await api('/api/class/discipline/' + btn.dataset.delD, { method: 'DELETE' });
      toast(r.code === 0 ? '已删除' : r.message); if (r.code === 0) await refreshAll();
    });
    $('leaveList').addEventListener('click', async function (e) {
      var btn = e.target.closest('[data-del-l]'); if (!btn) return;
      var r = await api('/api/class/leave/' + btn.dataset.delL, { method: 'DELETE' });
      toast(r.code === 0 ? '已删除' : r.message); if (r.code === 0) await refreshAll();
    });
    $('disciplineList').addEventListener('change', async function (e) {
      var sel = e.target.closest('[data-handling]'); if (!sel) return;
      var r = await put('/api/class/discipline/' + sel.dataset.handling, { handling: sel.value });
      toast(r.code === 0 ? '已更新' : r.message); if (r.code === 0) await refreshAll();
    });
    $('leaveList').addEventListener('change', async function (e) {
      var sel = e.target.closest('[data-leave-status]'); if (!sel) return;
      var r = await put('/api/class/leave/' + sel.dataset.leaveStatus, { status: sel.value });
      toast(r.code === 0 ? '已更新' : r.message); if (r.code === 0) await refreshAll();
    });
    $('classToday').addEventListener('click', async function (e) {
      var d = e.target.closest('[data-handle-d]');
      var l = e.target.closest('[data-handle-l]');
      var c = e.target.closest('[data-cancel-l]');
      if (d) await put('/api/class/discipline/' + d.dataset.handleD, { handling: '已教育' });
      else if (l) await put('/api/class/leave/' + l.dataset.handleL, { status: '已批准' });
      else if (c) await put('/api/class/leave/' + c.dataset.cancelL, { status: '已销假' });
      else return;
      await refreshAll();
    });
    $('wbSeed').addEventListener('click', async function () {
      var r = await post('/api/class/samples', {});
      toast(r.code === 0 ? '示例数据已载入' : r.message); if (r.code === 0) await refreshAll();
    });
    $('wbClearSeed').addEventListener('click', async function () {
      if (!confirm('确认清空所有示例数据？此操作不可撤销。')) return;
      var r = await api('/api/class/samples', { method: 'DELETE' });
      toast(r.code === 0 ? '示例数据已清除' : r.message); if (r.code === 0) await refreshAll();
    });
    $('wbExportJson').addEventListener('click', function () {
      download('班主任工作台备份-' + today() + '.json', JSON.stringify({
        exported_at: new Date().toISOString(),
        students: (state.summary.students || []).map(function (s) { return { name: s.name, student_no: s.student_no }; }),
        discipline: state.disciplines,
        leave: state.leaves
      }, null, 2));
    });
    $('wbExportCsv').addEventListener('click', function () {
      var lines = ['学生,学号,违纪次数,请假次数,请假天数,最近违纪,最近请假'];
      (state.summary.students || []).forEach(function (s) {
        lines.push([s.name, s.student_no || '', s.discipline_count, s.leave_count, s.leave_days,
          fmt(s.last_discipline), fmt(s.last_leave)].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(','));
      });
      download('班主任汇总-' + today() + '.csv', '\ufeff' + lines.join('\n'), 'text/csv;charset=utf-8');
    });
    $('wbImportJson').addEventListener('click', function () { $('wbImportFile').click(); });
    $('wbImportFile').addEventListener('change', async function () {
      var file = this.files && this.files[0]; if (!file) return;
      try {
        var data = JSON.parse(await file.text());
        var r = await post('/api/class/import', data);
        toast(r.code === 0 ? '备份已导入 ' + r.data.imported + ' 条' : r.message);
        if (r.code === 0) await refreshAll();
      } catch (e) { toast('文件格式不正确'); }
      this.value = '';
    });
  }

  async function init() {
    var u = me();
    if (!u || (u.role !== 'teacher' && u.role !== 'admin')) {
      $('classToday').innerHTML = '<div class="today-item danger"><b>需要教师账号</b><span>请使用教师或管理员账号登录后访问。<a href="/login?next=/workbench">前往登录</a></span></div>';
      return;
    }
    $('dDate').value = today(); $('lStart').value = today(); $('lEnd').value = today();
    bind();
    await refreshAll();
  }
  init();
})();
