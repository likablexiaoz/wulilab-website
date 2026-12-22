'use strict';
// 端到端接口测试：node test/api.test.js （需先启动服务）
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

const { authHeaders } = require('./_auth');
async function call(method, path, body) {
  const opt = { method, headers: await authHeaders() };
  if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  const res = await fetch(BASE + path, opt);
  const json = await res.json();
  return { http: res.status, ...json };
}

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== CMS 接口端到端测试 ==');
  const health = await call('GET', '/api/health');
  check('健康检查', health.code === 0 && health.data.status === 'up');

  const cats = await call('GET', '/api/categories');
  check('分类列表', cats.code === 0 && cats.data.length >= 4, JSON.stringify(cats));

  // 新增：分类 ID 从接口动态获取，避免与分类目录变更耦合
  const catList = await call('GET', '/api/categories');
  const testCat = catList.data.find((c) => c.slug === 'bx1-ch2') || catList.data[0];
  const created = await call('POST', '/api/contents', {
    title: '测试文章：牛顿第二定律', body: 'F = ma 是动力学的核心方程……',
    summary: '测试摘要', category_id: testCat.id, status: 'draft', author: 'tester', tags: ['力学', '测试']
  });
  check('新增内容', created.code === 0 && created.data.id > 0, JSON.stringify(created));
  const id = created.data && created.data.id;
  check('新增自动设草稿状态', created.data.status === 'draft');
  check('新增标签数组正确', Array.isArray(created.data.tags) && created.data.tags.length === 2);

  // 详情
  const detail = await call('GET', '/api/contents/' + id);
  check('详情查看', detail.code === 0 && detail.data.title.indexOf('牛顿') >= 0);
  check('详情带分类名', detail.data.category_name === testCat.name, JSON.stringify(detail.data.category_name));

  // 列表 + 筛选 + 分页
  const list = await call('GET', '/api/contents?page=1&pageSize=5&keyword=牛顿&status=draft&category_id=' + testCat.id);
  check('列表查询', list.code === 0 && list.data.list.length >= 1, JSON.stringify(list.data.pagination));
  check('分页字段齐全', ['page', 'pageSize', 'total', 'totalPages'].every((k) => k in list.data.pagination));
  check('关键词筛选命中', list.data.list.every((x) => x.title.indexOf('牛顿') >= 0 || x.body.indexOf('牛顿') >= 0));

  // 编辑
  const updated = await call('PUT', '/api/contents/' + id, { title: '测试文章：已编辑', summary: '改后的摘要' });
  check('编辑内容', updated.code === 0 && updated.data.title.indexOf('已编辑') >= 0);
  check('编辑未丢正文', updated.data.body.indexOf('F = ma') >= 0);

  // 发布（状态流转，自动补发布时间）
  const published = await call('PATCH', '/api/contents/' + id + '/status', { status: 'published' });
  check('状态发布', published.code === 0 && published.data.status === 'published');
  check('发布自动写发布时间', !!published.data.published_at);

  // 统计
  const stats = await call('GET', '/api/stats');
  check('统计概览', stats.code === 0 && stats.data.total >= 1);

  // 校验错误分支
  const bad = await call('POST', '/api/contents', { body: '没有标题' });
  check('标题必填校验', bad.code === 1002 && !!bad.data.title, JSON.stringify(bad));
  const badStatus = await call('PATCH', '/api/contents/' + id + '/status', { status: 'xxx' });
  check('状态枚举校验', badStatus.code === 1002);
  const nf = await call('GET', '/api/contents/999999');
  check('资源不存在 404', nf.http === 404 && nf.code === 2001);

  // 删除
  const del = await call('DELETE', '/api/contents/' + id);
  check('删除内容', del.code === 0);
  const after = await call('GET', '/api/contents/' + id);
  check('删除后不可查', after.code === 2001);

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
