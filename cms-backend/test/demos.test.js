'use strict';
// 演示配置与物理模型验证：加载 demos.js，校验三演示配置完整性与物理数值准确性
const path = require('path');
global.window = global;
require(path.join(__dirname, '..', '..', 'physics-demo', 'js', 'demos.js'));

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 演示配置与物理模型验证 ==');
  const order = global.DEMO_ORDER;
  check('三个演示已注册', order.length === 3 && ['freefall', 'refraction', 'ohm'].every((k) => global.DEMOS[k]));

  // 配置完整性
  order.forEach((k) => {
    const d = global.DEMOS[k];
    const ok = d.meta && d.meta.id && d.meta.title && d.render && d.physics &&
      Array.isArray(d.params) && d.params.length >= 2 &&
      Array.isArray(d.steps) && d.steps.length >= 3 &&
      Array.isArray(d.formulas) && d.formulas.length >= 1 &&
      d.metrics && d.metrics.length >= 2 &&
      d.exercise && d.exercise.question && d.exercise.answer &&
      d.compare && d.compare.groups && d.compare.groups.length === 2;
    check('配置完整 [' + k + ']', !!ok);
  });

  // 自由落体数值
  const f = global.DEMOS.freefall.physics.createModel();
  f.reset({ mass: 1, drag: 0, height: 20, g: 9.8, v0: 0 });
  let n = 0; while (!f.isFinished() && n < 100000) { f.step(1 / 120); n++; }
  const ft = Math.sqrt(2 * 20 / 9.8);
  check('自由落体落地时间准确', Math.abs(f.getState().t - ft) < 0.02, f.getState().t.toFixed(3) + ' vs ' + ft.toFixed(3));

  // 折射数值：斯涅尔定律
  const r = global.DEMOS.refraction.physics.createModel();
  r.reset({ n1: 1, n2: 1.5, theta1: 30 });
  const expect2 = Math.asin(Math.sin(Math.PI / 6) / 1.5) * 180 / Math.PI;
  check('折射角符合斯涅尔定律', Math.abs(r.getState().theta2 - expect2) < 0.01);
  r.reset({ n1: 1.5, n2: 1, theta1: 60 });
  const rs = r.getState();
  check('全反射判定正确', rs.totalInternal === true && Math.abs(rs.critical - 41.81) < 0.1);

  // 欧姆数值
  const o = global.DEMOS.ohm.physics.createModel();
  o.reset({ voltage: 6, resistance: 3 });
  const os = o.getState();
  check('欧姆定律电流准确', Math.abs(os.current - 2) < 1e-9);
  check('电功率准确', Math.abs(os.power - 12) < 1e-9);
  o.reset({ voltage: 12, resistance: 4 });
  check('参数变化后重算', Math.abs(o.getState().current - 3) < 1e-9);

  // 用户已移除三个演示内容，按标题核对（内容 ID 会随安装环境变化）
  const BASE = process.env.BASE || 'http://127.0.0.1:8787';
  const resp = await fetch(BASE + '/api/contents?pageSize=100');
  const j = await resp.json();
  const titles = (j.data.list || []).map(function (c) { return c.title; });
  ['光的折射与全反射', '欧姆定律与电功率', '自由落体与空气阻力'].forEach(function (t) {
    check('已删除演示不落库：' + t, titles.indexOf(t) < 0);
  });

  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
