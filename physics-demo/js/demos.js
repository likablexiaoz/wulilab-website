/*
 * demos.js — 演示内容配置层（内容数据化，新增演示不改引擎）
 * 每个演示注册到 window.DEMOS，包含：物理模型、参数 schema、预设、分步讲解、现象对比配置。
 */
(function (global) {
  'use strict';

  // ---------- 自由落体 + 二次空气阻力：物理模型 ----------
  // 方程（向下为正）：m·dv/dt = m·g − k·v²  →  a = g − (k/m)·v²
  // 终端速度（k>0）：vt = sqrt(m·g/k)；k=0 时为真空自由落体。
  function createFreeFallModel() {
    var p = {}, s = {};

    function integrate(dt) {
      // 拆成不超过 1/480 秒的子步，保证不同 dt 下结果稳定、seek 可确定性重放
      var maxSub = 1 / 480;
      var remaining = dt;
      while (remaining > 1e-9) {
        var h = Math.min(maxSub, remaining);
        var drag = p.drag * s.v * s.v;          // 阻力大小 k·v²
        var a = p.g - (p.mass > 0 ? drag / p.mass : 0);
        // 半隐式欧拉：先更新速度再更新位移
        s.v = s.v + a * h;
        if (s.v < 0) s.v = 0;                    // 阻力不会让下落速度反向
        s.y = s.y + s.v * h;
        s.t += h;
        s.a = a;
        s.dragForce = drag;
        s.gravityForce = p.mass * p.g;
        if (s.y >= p.height) {
          s.y = p.height;
          s.landed = true;   // 保留数值积分得到的实际落地速度（含阻力时为终端速度附近）
          break;
        }
        remaining -= h;
      }
    }

    return {
      reset: function (params) {
        p = Object.assign({ mass: 1, drag: 0, height: 20, g: 9.8, v0: 0 }, params || {});
        s = { y: 0, v: p.v0, a: p.g, t: 0, dragForce: 0, gravityForce: p.mass * p.g, landed: false };
      },
      step: integrate,
      getState: function () {
        return {
          y: s.y, v: s.v, a: s.a, t: s.t,
          dragForce: s.dragForce, gravityForce: s.gravityForce,
          mass: p.mass, drag: p.drag, height: p.height, g: p.g, v0: p.v0,
          terminalV: p.drag > 0 ? Math.sqrt(p.mass * p.g / p.drag) : Infinity,
          landed: s.landed
        };
      },
      isFinished: function () { return !!s.landed; }
    };
  }

  // ---------- 光的折射 + 全反射：物理模型 ----------
  // 斯涅尔定律 n1·sinθ1 = n2·sinθ2；当 sinθ2 > 1 时发生全反射，临界角 θc = asin(n2/n1)（n1>n2）
  function createRefractionModel() {
    var p = {}, s = {};
    function recalc() {
      var rad = s.theta1 * Math.PI / 180;
      var sin1 = Math.sin(rad);
      var ratio = p.n1 / p.n2;
      var sin2 = ratio * sin1;
      if (sin2 > 1) {
        s.totalInternal = true;
        s.theta2 = null;
        s.critical = Math.asin(Math.min(1, p.n2 / p.n1)) * 180 / Math.PI;
      } else {
        s.totalInternal = false;
        s.theta2 = Math.asin(sin2) * 180 / Math.PI;
        s.critical = p.n1 > p.n2 ? Math.asin(p.n2 / p.n1) * 180 / Math.PI : null;
      }
      s.incident = s.theta1;
      s.reflected = s.theta1; // 反射角等于入射角
      s.ratio = ratio;
    }
    return {
      reset: function (params) {
        p = Object.assign({ n1: 1.0, n2: 1.5, theta1: 30 }, params || {});
        s = { theta1: p.theta1, theta2: 0, incident: p.theta1, reflected: p.theta1,
              critical: null, totalInternal: false, ratio: 0, t: 0 };
        recalc();
      },
      step: function (dt) { s.t += dt; }, // 静态光学，仅推进时间轴
      getState: function () {
        return {
          t: s.t, incident: s.incident, reflected: s.reflected, theta2: s.theta2,
          critical: s.critical, totalInternal: s.totalInternal, ratio: s.ratio,
          n1: p.n1, n2: p.n2
        };
      },
      isFinished: function () { return false; },
      setTheta: function (v) { s.theta1 = v; recalc(); }
    };
  }

  // ---------- 欧姆定律：物理模型 ----------
  // I = V / R，功率 P = V·I = V²/R；时间轴模拟电容器充电般的稳定过程（此处直接给稳态值）
  function createOhmModel() {
    var p = {}, s = {};
    return {
      reset: function (params) {
        p = Object.assign({ voltage: 6, resistance: 3 }, params || {});
        s = { t: 0 };
      },
      step: function (dt) { s.t += dt; },
      getState: function () {
        var current = p.resistance > 0 ? p.voltage / p.resistance : 0;
        var power = p.voltage * current;
        return {
          t: s.t, voltage: p.voltage, resistance: p.resistance,
          current: current, power: power
        };
      },
      isFinished: function () { return false; }
    };
  }

  // ---------- 演示注册表 ----------
  var freefall = {
    meta: {
      id: 'freefall',
      category: 'mechanics',
      subject: '物理 · 力学',
      title: '自由落体与空气阻力',
      brief: '观察物体下落的快慢由什么决定：重力、质量与空气阻力如何共同塑造运动。',
      duration: 10 // 逻辑时间轴长度（秒）
    },
    render: 'ball', // 渲染器标识：小球下落
    metrics: [
      { key: 'v', label: '速度 v', unit: 'm/s' },
      { key: 'a', label: '加速度 a', unit: 'm/s²' },
      { key: 'y', label: '下落距离', unit: 'm' },
      { key: 't', label: '已用时间', unit: 's' }
    ],
    exercise: {
      question: '在真空中，一片羽毛和一个铁球从同一高度同时释放，谁先落地？',
      options: [{ k: 'A', t: '铁球先落地' }, { k: 'B', t: '羽毛先落地' }, { k: 'C', t: '同时落地' }],
      answer: 'C',
      ok: '答对了！真空中没有空气阻力，只受重力，加速度与质量无关，因此同时落地。',
      no: '再想想：真空中阻力为零，加速度 a = g 与质量无关，轻重物体会同时落地。'
    },
    physics: { createModel: createFreeFallModel },

    // 参数 schema：类型/范围/步长/单位供 UI 自动生成控件
    params: [
      { key: 'mass',   label: '质量 m',   type: 'range', min: 0.05, max: 10, step: 0.05, value: 1,    unit: 'kg',  hint: '物体越重，惯性越大，越不易被阻力减速' },
      { key: 'drag',   label: '阻力系数 k', type: 'range', min: 0,    max: 0.6, step: 0.01, value: 0,    unit: 'kg/m', hint: 'k=0 表示真空；k 越大空气阻力越强' },
      { key: 'height', label: '下落高度 H', type: 'range', min: 5,    max: 40,  step: 1,    value: 20,   unit: 'm',   hint: '释放点到地面的距离' },
      { key: 'g',      label: '重力加速度 g', type: 'range', min: 1.6, max: 20, step: 0.1,  value: 9.8,  unit: 'm/s²', hint: '地球约 9.8，月球约 1.6' },
      { key: 'v0',     label: '初速度 v₀', type: 'range', min: 0,    max: 15,  step: 0.5,   value: 0,    unit: 'm/s', hint: '竖直向下的初始速度' }
    ],

    // 预设方案：一键切换典型情境
    presets: [
      { name: '真空自由落体', desc: '伽利略理想实验：轻重物体同时落地', params: { mass: 1, drag: 0, height: 20, g: 9.8, v0: 0 } },
      { name: '羽毛',         desc: '质量小、阻力大，很快达到终端速度', params: { mass: 0.2, drag: 0.25, height: 20, g: 9.8, v0: 0 } },
      { name: '铁球',         desc: '质量大、阻力相对很小，接近自由落体', params: { mass: 8, drag: 0.05, height: 20, g: 9.8, v0: 0 } },
      { name: '月球落体',     desc: '重力仅 1.6 m/s²，下落明显变慢', params: { mass: 1, drag: 0, height: 20, g: 1.6, v0: 0 } }
    ],

    // 分步讲解：time 为该步建议定位的时间点，focus 为高亮对象标识
    steps: [
      { title: '① 认识装置', time: 0, focus: 'ball',
        text: '小球从高处释放。右侧参数决定它的运动：质量 m、阻力系数 k、高度 H、重力 g 与初速度 v₀。先看清它们，再开始。' },
      { title: '② 释放瞬间', time: 0.4, focus: 'force',
        text: '刚释放时速度很小，空气阻力几乎为零，物体只受重力，加速度 a ≈ g。此时无论轻重，加速度都相同。' },
      { title: '③ 速度增大', time: 1.6, focus: 'velocity',
        text: '随着速度增大，空气阻力按 k·v² 迅速上升，合外力减小，加速度随之变小——速度不再线性增长。' },
      { title: '④ 受力平衡', time: 3.2, focus: 'terminal',
        text: '当阻力增大到与重力相等时，合力为零，加速度为零，物体以「终端速度」匀速下落。调大 k 或调小 m，终端速度会出现得更早。' },
      { title: '⑤ 对比落地', time: 5.5, focus: 'compare',
        text: '打开「现象对比」，让真空与有阻力两种条件同时下落，观察落地先后的差异。这正是羽毛与铁球实验揭示的道理。' }
    ],

    // 现象对比：两组参数并排渲染，差分高亮落地时间
    compare: {
      enabled: true,
      groups: [
        { label: '场景 A · 真空', params: { mass: 1, drag: 0, height: 20, g: 9.8, v0: 0 }, color: '#185FA5' },
        { label: '场景 B · 有阻力', params: { mass: 0.2, drag: 0.2, height: 20, g: 9.8, v0: 0 }, color: '#993C1D' }
      ],
      metrics: [
        { key: 'v', label: '速度 v', unit: 'm/s' },
        { key: 'a', label: '加速度 a', unit: 'm/s²' },
        { key: 't', label: '已用时间', unit: 's' }
      ]
    },

    // 公式说明（数据面板展示，随状态高亮对应项）
    formulas: [
      { key: 'newton', expr: 'm·a = m·g − k·v²', note: '牛顿第二定律：合力 = 重力 − 阻力' },
      { key: 'accel',  expr: 'a = g − (k/m)·v²', note: '加速度随速度增大而减小' },
      { key: 'terminal', expr: 'vₜ = √(m·g / k)', note: '终端速度：阻力与重力平衡时的速度（k > 0）' }
    ]
  };

  // ---------- 光学：光的折射与全反射 ----------
  var refraction = {
    meta: {
      id: 'refraction',
      category: 'optics',
      subject: '物理 · 光学',
      title: '光的折射与全反射',
      brief: '改变两种介质的折射率与入射角，观察光线如何偏折，以及全反射何时发生。',
      duration: 10
    },
    render: 'refraction',
    metrics: [
      { key: 'incident', label: '入射角 θ₁', unit: '°' },
      { key: 'theta2', label: '折射角 θ₂', unit: '°' },
      { key: 'critical', label: '临界角 θc', unit: '°' },
      { key: 'ratio', label: 'n₁/n₂', unit: '' }
    ],
    exercise: {
      question: '光从玻璃（n=1.5）射向空气（n=1.0），入射角超过临界角后会发生什么？',
      options: [{ k: 'A', t: '折射光更强' }, { k: 'B', t: '发生全反射' }, { k: 'C', t: '光线消失' }],
      answer: 'B',
      ok: '答对了！从密到疏且入射角超过临界角时，折射光消失，发生全反射。',
      no: '再想想：临界角 θc = asin(n₂/n₁)，超过它时 sinθ₂>1 无解，光全部反射回原介质。'
    },
    physics: { createModel: createRefractionModel },
    params: [
      { key: 'n1', label: '介质1 折射率 n₁', type: 'range', min: 1, max: 2.5, step: 0.05, value: 1, unit: '', hint: '光从介质1射入，空气约 1.0、水约 1.33、玻璃约 1.5' },
      { key: 'n2', label: '介质2 折射率 n₂', type: 'range', min: 1, max: 2.5, step: 0.05, value: 1.5, unit: '', hint: '光进入介质2；n₂>n₁ 时向法线偏折' },
      { key: 'theta1', label: '入射角 θ₁', type: 'range', min: 0, max: 89, step: 1, value: 30, unit: '°', hint: '相对法线的角度；超过临界角会发生全反射' }
    ],
    presets: [
      { name: '空气→玻璃', desc: '从疏到密，折射角小于入射角', params: { n1: 1, n2: 1.5, theta1: 30 } },
      { name: '水→空气',   desc: '从密到疏，折射角大于入射角', params: { n1: 1.33, n2: 1, theta1: 30 } },
      { name: '全反射',     desc: '入射角超过临界角，光线全部反射', params: { n1: 1.5, n2: 1, theta1: 60 } }
    ],
    steps: [
      { title: '① 认识界面', time: 0, focus: 'interface',
        text: '两种介质的分界面与法线（虚线）。调节 n₁、n₂ 与入射角 θ₁，观察入射、反射与折射三条光线。' },
      { title: '② 折射定律', time: 1, focus: 'refraction',
        text: '折射遵循斯涅尔定律 n₁·sinθ₁ = n₂·sinθ₂。从疏介质进入密介质（n₂>n₁）时，折射光线靠近法线。' },
      { title: '③ 反射对称', time: 2, focus: 'reflection',
        text: '反射光线与入射光线关于法线对称，反射角等于入射角，与两侧介质无关。' },
      { title: '④ 临界角', time: 3, focus: 'critical',
        text: '从密到疏（n₁>n₂）时存在临界角 θc = asin(n₂/n₁)。当 θ₁ 超过 θc，折射角无解。' },
      { title: '⑤ 全反射', time: 4, focus: 'total',
        text: '超过临界角后折射光消失，光全部反射回原介质——这就是光纤通信的原理。' }
    ],
    compare: {
      enabled: true,
      groups: [
        { label: '场景 A · 空气→玻璃', params: { n1: 1, n2: 1.5, theta1: 45 }, color: '#185FA5' },
        { label: '场景 B · 玻璃→空气', params: { n1: 1.5, n2: 1, theta1: 45 }, color: '#993C1D' }
      ],
      metrics: [
        { key: 'incident', label: '入射角', unit: '°' },
        { key: 'theta2', label: '折射角', unit: '°' },
        { key: 'ratio', label: 'n₁/n₂', unit: '' }
      ]
    },
    formulas: [
      { key: 'snell', expr: 'n₁·sinθ₁ = n₂·sinθ₂', note: '斯涅尔定律（折射定律）' },
      { key: 'critical', expr: 'θc = asin(n₂ / n₁)', note: '临界角（n₁ > n₂ 时存在）' },
      { key: 'reflect', expr: 'θ反射 = θ入射', note: '反射角等于入射角' }
    ]
  };

  // ---------- 电磁学：欧姆定律 ----------
  var ohm = {
    meta: {
      id: 'ohm',
      category: 'electromagnetism',
      subject: '物理 · 电磁学',
      title: '欧姆定律与电功率',
      brief: '调节电压与电阻，观察电流如何变化，理解 I=V/R 与电功率的关系。',
      duration: 10
    },
    render: 'circuit',
    metrics: [
      { key: 'voltage', label: '电压 V', unit: 'V' },
      { key: 'current', label: '电流 I', unit: 'A' },
      { key: 'resistance', label: '电阻 R', unit: 'Ω' },
      { key: 'power', label: '功率 P', unit: 'W' }
    ],
    exercise: {
      question: '电压保持不变，把电阻增大为原来的 2 倍，电流会怎样变化？',
      options: [{ k: 'A', t: '变为 2 倍' }, { k: 'B', t: '保持不变' }, { k: 'C', t: '变为一半' }],
      answer: 'C',
      ok: '答对了！由 I=V/R，电压不变时电流与电阻成反比，电阻翻倍则电流减半。',
      no: '再想想：欧姆定律 I=V/R，V 不变、R 变为 2R 时，I 变为原来的一半。'
    },
    physics: { createModel: createOhmModel },
    params: [
      { key: 'voltage', label: '电压 V', type: 'range', min: 0, max: 24, step: 0.5, value: 6, unit: 'V', hint: '电源两端电压' },
      { key: 'resistance', label: '电阻 R', type: 'range', min: 0.5, max: 20, step: 0.5, value: 3, unit: 'Ω', hint: '电阻越大，电流越小' }
    ],
    presets: [
      { name: '低阻大电流', desc: 'R=1Ω，电流较大', params: { voltage: 6, resistance: 1 } },
      { name: '高阻小电流', desc: 'R=12Ω，电流较小', params: { voltage: 6, resistance: 12 } },
      { name: '高压场景',   desc: 'V=12V，观察功率上升', params: { voltage: 12, resistance: 4 } }
    ],
    steps: [
      { title: '① 认识电路', time: 0, focus: 'circuit',
        text: '一个简单电路：电源提供电压 V，电阻 R 阻碍电流。调节右侧参数，观察电流表与电压表。' },
      { title: '② 欧姆定律', time: 1, focus: 'current',
        text: '电流 I = V / R。电压越高电流越大；电阻越大电流越小。这就是欧姆定律。' },
      { title: '③ 电压作用', time: 2, focus: 'voltage',
        text: '保持电阻不变，增大电压，电流成正比增大。试着把电压翻倍，看电流是否也翻倍。' },
      { title: '④ 电阻作用', time: 3, focus: 'resistance',
        text: '保持电压不变，增大电阻，电流反比减小。电阻是导体对电流的阻碍程度。' },
      { title: '⑤ 电功率', time: 4, focus: 'power',
        text: '电功率 P = V·I = V²/R，表示单位时间消耗的电能。电压越高、电阻越小，功率越大。' }
    ],
    compare: {
      enabled: true,
      groups: [
        { label: '场景 A · R=2Ω', params: { voltage: 6, resistance: 2 }, color: '#185FA5' },
        { label: '场景 B · R=8Ω', params: { voltage: 6, resistance: 8 }, color: '#993C1D' }
      ],
      metrics: [
        { key: 'voltage', label: '电压 V', unit: 'V' },
        { key: 'current', label: '电流 I', unit: 'A' },
        { key: 'power', label: '功率 P', unit: 'W' }
      ]
    },
    formulas: [
      { key: 'ohm', expr: 'I = V / R', note: '欧姆定律：电流等于电压除以电阻' },
      { key: 'power', expr: 'P = V·I = V² / R', note: '电功率公式' },
      { key: 'relation', expr: 'I ∝ V，I ∝ 1/R', note: '电流与电压成正比、与电阻成反比' }
    ]
  };

  global.DEMOS = global.DEMOS || {};
  global.DEMOS[freefall.meta.id] = freefall;
  global.DEMOS[refraction.meta.id] = refraction;
  global.DEMOS[ohm.meta.id] = ohm;
  global.DEMO_ORDER = ['freefall', 'refraction', 'ohm'];
})(window);
