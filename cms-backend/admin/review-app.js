'use strict';
(function () {
  const $ = (id) => document.getElementById(id);
  async function api(method, path, body) {
    const opt = { method, headers: {} };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    try { return await window.AdminAuth.request(path, opt); }
    catch (e) { return { code: e.code || -1, message: e.message }; }
  }
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), 2200); }
  function esc(s) { return window.AdminUtils.escapeHtml(s == null ? '' : String(s)); }
  function fmt(v) { return v ? new Date(v).toLocaleString('zh-CN', { hour12: false }).replace(/\//g, '-') : '—'; }

  async function load() {
    const r = await api('GET', '/api/review');
    if (r.code !== 0) { toast(r.message); return; }
    const rows = r.data || [];
    $('empty').hidden = rows.length > 0;
    $('rows').innerHTML = rows.map((x) => '<tr>' +
      '<td>#' + x.id + '</td><td><a href="/demo/' + x.id + '" target="_blank">' + esc(x.title) + '</a></td>' +
      '<td>' + esc(x.status) + '</td><td>' + esc(x.review_status) + '</td>' +
      '<td style="color:var(--ink2)">' + fmt(x.updated_at) + '</td><td>' +
      (x.review_status !== 'pending' ? '<button class="link-btn" data-act="submit" data-id="' + x.id + '">提交审核</button> ' : '') +
      '<button class="link-btn" data-act="approve" data-id="' + x.id + '">通过</button> ' +
      '<button class="link-btn red" data-act="reject" data-id="' + x.id + '">退回</button></td></tr>').join('');
  }

  $('rows').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]'); if (!btn) return;
    const note = prompt('审核备注（可选）', '');
    if (note === null) return;
    const r = await api('POST', '/api/review/' + btn.dataset.id + '/' + btn.dataset.act, { note: note });
    toast(r.code === 0 ? '审核状态已更新' : r.message);
    if (r.code === 0) load();
  });

  async function init() {
    if (!window.AdminAuth.guard()) return;
    const h = await api('GET', '/api/health');
    $('apiBadge').textContent = h.code === 0 ? '● API 已连接' : '● API 连接失败';
    await load();
  }
  init();
})();
