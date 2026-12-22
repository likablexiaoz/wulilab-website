'use strict';
/*
 * 演示配置落库：把 physics-demo/js/demos.js 中的演示配置导入 CMS。
 * 幂等：按 demo_key 判断，已存在则更新，不存在则新建。
 * 运行：node scripts/import-demos.js
 */
const path = require('path');
const db = require('../src/db');
const repo = require('../src/repository');

// demos.js 是挂载到 window.DEMOS 的 IIFE，这里注入全局 window 后加载
global.window = global;
const demosPath = path.join(__dirname, '..', '..', 'physics-demo', 'js', 'demos.js');
require(demosPath);
const demos = global.DEMOS || {};
const order = global.DEMO_ORDER || Object.keys(demos);

function findContentIdByKey(demoKey) {
  const r = db.prepare('SELECT content_id FROM demo_configs WHERE demo_key = ?').get(demoKey);
  return r ? r.content_id : null;
}

// demos.js 中仍使用旧学科 slug；教材两级目录改用章级 slug，这里做兼容映射
const LEGACY_CATEGORY_SLUG = {
  mechanics: 'bx1-ch2',
  optics: 'xxbx1-ch4',
  electromagnetism: 'bx3-ch12'
};
function categoryIdBySlug(slug) {
  const target = LEGACY_CATEGORY_SLUG[slug] || slug;
  const r = db.prepare('SELECT id FROM categories WHERE slug = ?').get(target);
  return r ? r.id : null;
}

let created = 0, updated = 0;

// 用户已要求从站点内容库移除这三个演示，重跑脚本时不再恢复
const REMOVED_KEYS = ['freefall', 'refraction', 'ohm'];

order.forEach((key) => {
  const d = demos[key];
  if (!d) return;
  if (REMOVED_KEYS.indexOf(key) >= 0) {
    console.log('跳过已移除演示 [' + key + ']');
    return;
  }
  const meta = d.meta || {};
  const demoKey = meta.id || key;

  // 正文：用简介 + 分步讲解拼接，形成可读的内容正文
  const stepsText = (d.steps || []).map((s) => '【' + s.title + '】' + s.text).join('\n\n');
  const body = [meta.brief || '', '', stepsText].filter((x) => x !== undefined).join('\n');
  const summary = meta.brief || '';
  const catId = categoryIdBySlug(meta.category || 'mechanics');
  const tags = ['物理', '动画演示', meta.subject || '物理'].filter(Boolean);

  const contentPayload = {
    title: meta.title || demoKey,
    body,
    summary,
    category_id: catId,
    status: 'published',
    published_at: new Date().toISOString(),
    author: '物理动画实验室',
    cover: '',
    tags
  };

  const existingId = findContentIdByKey(demoKey);
  let contentId;
  if (existingId) {
    repo.updateContent(existingId, contentPayload);
    contentId = existingId;
    updated++;
  } else {
    const c = repo.createContent(contentPayload);
    contentId = c.id;
    created++;
  }

  repo.upsertDemoConfig(contentId, {
    demo_key: demoKey,
    duration: meta.duration || 10,
    params: d.params || [],
    presets: d.presets || [],
    steps: d.steps || [],
    compare: d.compare || {},
    formulas: d.formulas || [],
    render: d.render || 'ball',
    metrics: d.metrics || [],
    exercise: d.exercise || {}
  });

  console.log((existingId ? '更新' : '新增') + ' 演示 [' + demoKey + '] -> content #' + contentId +
    ' (参数 ' + (d.params || []).length + ' / 预设 ' + (d.presets || []).length +
    ' / 步骤 ' + (d.steps || []).length + ')');
});

console.log('\n落库完成：新增 ' + created + '，更新 ' + updated + '。');
