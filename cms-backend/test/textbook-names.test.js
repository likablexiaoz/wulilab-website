'use strict';
// 教材演示命名规范回归：册次-章-原文件名，分类由 category_id 承载
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 教材演示命名规范测试 ==');
  const page = await fetch(BASE + '/api/contents?status=published&pageSize=100').then((r) => r.json());
  const list = page.data.list || [];
  const pattern = /^(必修一|必修二|必修三|选择性必修一|选择性必修二|选择性必修三)-第\d+章-/;
  check('标题含册次与章号', list.length > 0 && list.every(function (c) { return pattern.test(c.title); }));

  const hit = await fetch(BASE + '/api/contents?status=published&pageSize=100&keyword=' +
    encodeURIComponent('轮摆线')).then((r) => r.json());
  check('可按演示名称检索', hit.code === 0 && hit.data.list.length > 0,
    JSON.stringify((hit.data.list || []).slice(0, 3).map((x) => x.title)));
  check('样例标题格式正确', hit.data.list.some(function (c) {
    return c.title === '必修一-第1章-01轮摆线(轮子边缘点的轨迹)';
  }));
  console.log('\n== 测试结束 ==');
})().catch(function (e) { console.error('测试异常:', e); process.exitCode = 1; });
