'use strict';
/*
 * question-demo-catalog.js — 题目演示动画统一元数据
 * title 按题干核心信息命名；file 使用 ASCII 编码名，避免中文路径编码问题。
 */
module.exports = [
  {
    old_file: '2025期中T10.html',
    file: 'qd-01-rod-two-balls.html',
    title: '2025 期中 T10｜轻杆两端小球倾倒的内力与质心判断',
    summary: '轻杆两端小球 A、B（mₐ=m，mᵦ=3m，杆长 l）在光滑地面倾倒：判断杆内力由压力转拉力，以及水平质心不动带来的位移关系。',
    subject: '力学', exam_source: '期中', difficulty: '提高',
    knowledge_points: ['机械能守恒', '水平动量守恒', '质心运动'], tags: ['轻杆', '倾倒', '内力']
  },
  {
    old_file: '第9题_小球与圆弧槽.html',
    file: 'qd-02-ball-arc-groove.html',
    title: '第 9 题｜三球与圆弧槽的分离和飞出临界',
    summary: 'A、B、C 质量均为 m，A 从槽口上方 h=R 处落下：观察 A 过最低点时 C 分离，以及 A 冲到右槽口时飞出两个临界时刻。',
    subject: '力学', exam_source: '习题', difficulty: '压轴',
    knowledge_points: ['动量守恒', '机械能守恒', '临界条件'], tags: ['圆弧槽', '三球', '分离']
  },
  {
    old_file: '2025期中压轴题.html',
    file: 'qd-03-three-field-particles.html',
    title: '2025 期中压轴｜带电粒子三区域组合场的三种情形',
    summary: '粒子 −q 以 45° 射入电场与双磁场三区域，比较 B₁=B₀ 相切、B₁=2B₀ 折返、B₁=2(√2−1)B₀ 进入区域Ⅲ螺旋三种情形。',
    subject: '电磁学', exam_source: '期中', difficulty: '压轴',
    knowledge_points: ['洛伦兹力', '圆周运动', '临界相切'], tags: ['组合场', '三区域', '3D']
  },
  {
    old_file: '复习题一T14.html',
    file: 'qd-04-equal-chord-return.html',
    title: '复习题一 T14｜电磁场中弦长 2L 的等距返回',
    summary: '三问一条线：出射点高低不同，返回点总在入射点正下方 2L 处；对比电场偏转与复合场摆线两种场景。',
    subject: '电磁学', exam_source: '复习题', difficulty: '提高',
    knowledge_points: ['电场偏转', '复合场摆线', '弦长规律'], tags: ['等弦长', '返回点', '电压比']
  },
  {
    old_file: 'particle-fields-teaching-demo.html',
    file: 'qd-05-combined-field-examples.html',
    title: '组合场典例｜电场磁场、圆形磁场与多象限分步拆解',
    summary: '典例 1 电场+磁场、典例 2 圆形磁场+电场、典例 3 多象限多次进出组合场，逐页拆解受力与几何关系。',
    subject: '电磁学', exam_source: '典例', difficulty: '提高',
    knowledge_points: ['组合场', '分步推导', '几何比例'], tags: ['典例精讲', '分步可视化']
  },
  {
    old_file: 'three-region-ball-demo.html',
    file: 'qd-06-three-region-charged-ball.html',
    title: '三区域组合场｜带电小球的直线运动与圆周临界',
    summary: '带重力小球经第二象限直线段、区域Ⅰ最小电场、区域Ⅱ匀速圆周运动，逐页拆解受力条件与“恰好不飞出”的相切几何。',
    subject: '电磁学', exam_source: '典例', difficulty: '压轴',
    knowledge_points: ['直线运动条件', '最小电场', '匀速圆周运动'], tags: ['三区域', '含重力', '临界']
  },
  {
    old_file: 'physics-动态圆-all.html',
    file: 'qd-07-magnetic-circle-types.html',
    title: '磁场圆周运动｜四类题型交互演示合集',
    summary: '磁场中圆周运动的四个题型可交互演示合集，支持标签切换与键盘左右键翻页。',
    subject: '电磁学', exam_source: '专题', difficulty: '基础',
    knowledge_points: ['洛伦兹力', '圆周半径', '运动周期'], tags: ['动态圆', '题型合集']
  },
  {
    old_file: '11-6.html',
    file: 'qd-08-weekly-test-15.html',
    title: '高二周测｜15 题交互演示整合版',
    summary: '高二物理周测 15 道题目的交互演示整合版，含题干导航、操作台、分步推导与结论。',
    subject: '综合', exam_source: '周测', difficulty: '基础',
    knowledge_points: ['综合复习', '分步推导'], tags: ['周测', '15题整合']
  },
  {
    old_file: '太空粒子探测器动态演示.html',
    file: 'qd-09-space-particle-detector.html',
    title: '太空粒子探测器｜第(3)问动态演示',
    summary: '太空粒子探测器问题第(3)问的动态演示，逐段呈现粒子轨迹、受力关系与关键判据，适合课堂分步观察。',
    subject: '电磁学', exam_source: '专题', difficulty: '提高',
    knowledge_points: ['洛伦兹力', '带电粒子在磁场中的运动', '圆周运动', '空间探测器'],
    tags: ['太空探测器', '第3问', '动态演示']
  },
  {
    old_file: '电场磁场偏转_教学演示.html',
    file: 'qd-10-electric-magnetic-deflection.html',
    title: '带电粒子在电场与磁场中的偏转｜教学演示动画',
    summary: '带正电粒子先经电场偏转，再进入圆形磁场并按几何关系射出；支持情景、电场、磁场、全程、判定五个镜头与时间轴回看。',
    subject: '电磁学', exam_source: '教学演示', difficulty: '基础',
    knowledge_points: ['电场偏转', '磁场偏转', '洛伦兹力', '类平抛运动'],
    tags: ['电场磁场', '偏转', '教学演示']
  }
];
