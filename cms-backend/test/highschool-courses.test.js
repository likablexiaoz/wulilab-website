'use strict';
// 高中课程进度方案回归：课程数量、学段、周期、阶段目标与章节映射
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 高中课程方案测试 ==');
  const res = await fetch(BASE + '/api/courses?status=published');
  const j = await res.json();
  const list = j.data || [];
  check('共 6 门课程', list.length === 6, list.length);
  check('测试课程已移除', !list.some((c) => c.title === '初中力学入门'));
  check('每门课程均有关联演示', list.every((c) => c.item_count > 0),
    JSON.stringify(list.map((c) => c.item_count)));
  check('课程章节总数与教材导入量一致',
    list.reduce((n, c) => n + c.item_count, 0) === 1079,
    JSON.stringify(list.map((c) => c.item_count)));
  check('学段标签完整', list.every((c) => c.grade && c.grade.indexOf('高') === 0));
  check('建议周期与阶段目标完整', list.every((c) => c.weeks > 0 && !!c.goal));
  const detail = await fetch(BASE + '/api/courses/' + list[0].id).then((r) => r.json());
  check('首门课程章节顺序正确',
    !!detail.data.items[0].content_title && detail.data.items[0].sort_order === 0,
    JSON.stringify(detail.data.items[0]));
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
