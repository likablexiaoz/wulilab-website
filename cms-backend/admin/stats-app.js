'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  function esc(s) { return window.AdminUtils.escapeHtml(s); }
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 1800);
  }
  async function api(path) {
    try { return await window.AdminAuth.request(path); }
    catch (e) { if (e.code === 401) return { code: 401 }; toast('网络错误：' + e.message); return { code: -1 }; }
  }

  function renderKpi(d) {
    const l = d.learning, c = d.content;
    const kpis = [
      { n: c.total, l: '内容总数', c: 'c-blue' },
      { n: l.visitors, l: '学习访客', c: 'c-purple' },
      { n: l.completed, l: '完成学习', c: 'c-green' },
      { n: l.favorites, l: '收藏', c: 'c-blue' },
      { n: l.notes, l: '笔记', c: 'c-amber' },
      { n: l.accuracy + '%', l: '答题正确率', c: 'c-green' }
    ];
    $('kpiGrid').innerHTML = kpis.map((k) =>
      '<div class="kpi ' + k.c + '"><div class="n">' + k.n + '</div><div class="l">' + k.l + '</div></div>'
    ).join('');
  }

  function renderTeaching(d) {
    const box = $('teachingKpis');
    if (!box) return;
    const kpis = [
      { n: d.step_demos, l: '分步讲解演示', c: 'c-purple' },
      { n: d.demo_steps, l: '讲解步骤', c: 'c-blue' },
      { n: d.variations, l: '变式训练', c: 'c-amber' },
      { n: d.pending_review, l: '待审内容', c: 'c-amber' },
      { n: d.chapters, l: '章节节点', c: 'c-green' },
      { n: d.backups, l: '备份记录', c: 'c-blue' }
    ];
    box.innerHTML = kpis.map((k) =>
      '<div class="kpi ' + k.c + '"><div class="n">' + k.n + '</div><div class="l">' + k.l + '</div></div>'
    ).join('');
  }

  function renderTrend(trend) {
    const kinds = [
      { key: 'favorite', color: '#147A4E' },
      { key: 'note', color: '#0E7490' },
      { key: 'answer', color: '#B45309' },
      { key: 'content', color: '#6D28D9' }
    ];
    const max = Math.max(1, ...trend.reduce((acc, d) => {
      kinds.forEach((k) => acc.push(d[k.key])); return acc;
    }, []));
    $('trendChart').innerHTML = trend.map((d) =>
      '<div class="trend-group">' + kinds.map((k) =>
        '<div class="trend-bar" style="height:' + Math.max(2, d[k.key] / max * 100) + '%;background:' + k.color + '" title="' + d.day + ' ' + k.key + ': ' + d[k.key] + '"></div>'
      ).join('') + '</div>'
    ).join('');
    $('trendAxis').innerHTML = trend.map((d) => '<span>' + d.day.slice(5) + '</span>').join('');
  }

  function renderCategory(dist) {
    const max = Math.max(1, ...dist.map((x) => x.count));
    $('categoryDist').innerHTML = dist.map((x) =>
      '<div class="dist-row"><div class="dl"><span>' + esc(x.name) + '</span><span>' + x.count + '</span></div>' +
      '<div class="db"><i style="width:' + (x.count / max * 100) + '%"></i></div></div>'
    ).join('');
  }

  function renderPopular(list) {
    if (!list.length) { $('popularRows').innerHTML = '<tr><td colspan="6" class="mini-empty">暂无内容</td></tr>'; return; }
    $('popularRows').innerHTML = list.map((r) =>
      '<tr><td><a href="/demo/' + r.id + '">' + esc(r.title) + '</a></td>' +
      '<td>' + r.progress + '</td><td>' + r.favorites + '</td><td>' + r.notes + '</td>' +
      '<td>' + r.answers + '</td><td><b>' + r.interactions + '</b></td></tr>'
    ).join('');
  }

  function renderRecent(list) {
    if (!list.length) { $('activityList').innerHTML = '<div class="mini-empty">暂无学习活动</div>'; return; }
    const label = { favorite: '收藏了', note: '写了笔记 ·', answer: '提交了作答 ·', progress: '更新了进度 ·' };
    $('activityList').innerHTML = list.map((a) =>
      '<div class="act-item"><span class="act-dot ' + a.type + '"></span>' +
      '<span class="act-text">' + label[a.type] + ' <b>' + esc(a.content_title) + '</b></span>' +
      '<span class="act-time">' + new Date(a.created_at).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-') + '</span></div>'
    ).join('');
  }

  function setState(text, isError, retry) {
    const box = $('dashState');
    box.innerHTML = '';
    box.appendChild(document.createTextNode(text));
    box.classList.toggle('error', !!isError);
    if (isError && retry) {
      const b = document.createElement('button');
      b.className = 'btn'; b.textContent = '重试'; b.addEventListener('click', load);
      box.appendChild(b);
    }
    box.hidden = !text;
  }

  async function load() {
    const btn = $('refreshBtn');
    btn.disabled = true; btn.textContent = '加载中…';
    setState('正在加载统计数据…');
    try {
      const r = await api('/api/dashboard');
      if (r.code !== 0) { setState('加载失败：' + (r.message || '未知错误'), true, true); return; }
      const d = r.data;
      $('genTime').textContent = '数据生成于 ' + new Date(d.generated_at).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-');
      renderKpi(d); renderTrend(d.trend); renderCategory(d.category_dist);
      renderPopular(d.popular); renderRecent(d.recent);
      const t = await api('/api/dashboard/teaching');
      if (t.code === 0) renderTeaching(t.data);
      setState('');
    } catch (e) {
      setState('网络错误：' + e.message, true, true);
    } finally {
      btn.disabled = false; btn.textContent = '刷新数据';
    }
  }

  async function pushIndexNow() {
    const raw = prompt('输入要推送到必应的页面地址（多个用逗号分隔，留空推送首页）', '');
    if (raw === null) return;
    const urls = raw.split(/[,，\n]/).map(function (u) { return u.trim(); }).filter(Boolean);
    const r = await window.AdminAuth.request('/api/indexnow', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ urls: urls })
    });
    if (r.code === 0) toast('已推送 ' + r.data.submitted + ' 个地址到必应');
    else toast(r.message || '推送失败');
  }

  async function init() {
    if (!window.AdminAuth.guard()) return;
    const h = await api('/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    $('apiBadge').classList.toggle('err', h.code !== 0);
    $('refreshBtn').addEventListener('click', load);
    $('indexnowBtn').addEventListener('click', pushIndexNow);
    await load();
  }
  init();
})();
