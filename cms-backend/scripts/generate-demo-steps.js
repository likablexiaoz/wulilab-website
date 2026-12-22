'use strict';
/*
 * 从内容正文的「【① 标题】正文」结构自动生成分步讲解，写入 demo_configs.steps。
 * 仅处理尚无 steps 或 steps 为空的内容；已有配置不覆盖。
 * 运行：node scripts/generate-demo-steps.js
 */
const db = require('../src/db');

const contents = db.prepare(
  `SELECT c.id, c.title, c.body FROM contents c
   LEFT JOIN demo_configs d ON d.content_id = c.id
   WHERE c.status='published' AND (d.id IS NULL OR d.steps='[]' OR d.steps='')`
).all();

// 匹配两种结构：①【① 标题】正文  ②「1. 标题」换行正文（GeoGebra 章资源导入格式）
const RE_BRACKET = /【([①②③④⑤⑥⑦⑧⑨⑩\d]+[.、.]?\s*[^】]+)】([\s\S]*?)(?=【[①②③④⑤⑥⑦⑧⑨⑩\d]|$)/g;
const RE_NUMBERED = /^\s*(\d+)\.\s+(.+)$/gm;

function parseSteps(body) {
  const bracket = [];
  let m;
  RE_BRACKET.lastIndex = 0;
  while ((m = RE_BRACKET.exec(body)) !== null) {
    const title = m[1].trim();
    const text = m[2].trim().replace(/\s+/g, ' ');
    if (title && text) bracket.push({ title: title, text: text.slice(0, 300) });
  }
  if (bracket.length) return bracket;

  // 编号行格式：收集行号与内容，下一行起至下一编号为正文
  const lines = body.split('\n');
  const items = [];
  lines.forEach(function (line, i) {
    RE_NUMBERED.lastIndex = 0;
    const mm = RE_NUMBERED.exec(line);
    if (!mm) return;
    const num = Number(mm[1]);
    if (!Number.isFinite(num) || num < 1 || num > 200) return;
    items.push({ index: i, title: mm[2].trim(), num: num });
  });
  if (items.length < 2) return [];
  return items.map(function (it, k) {
    const end = k + 1 < items.length ? items[k + 1].index : lines.length;
    const text = lines.slice(it.index + 1, end).join(' ').trim().replace(/\s+/g, ' ');
    return { title: it.num + '. ' + it.title, text: (text || it.title).slice(0, 300) };
  });
}

let generated = 0, skipped = 0;
const now = new Date().toISOString();
const upsert = db.prepare(
  `INSERT INTO demo_configs (content_id,demo_key,params,presets,steps,compare,formulas,render,metrics,exercise,duration,updated_at)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
   ON CONFLICT(content_id) DO UPDATE SET steps=excluded.steps, updated_at=excluded.updated_at`
);

contents.forEach(function (c) {
  const body = String(c.body || '');
  const parsed = parseSteps(body);
  if (!parsed.length) { skipped++; return; }
  const steps = parsed.map(function (s, i) {
    return { title: s.title, text: s.text, time: Number(((i + 1) * 2).toFixed(1)) };
  });
  const existing = db.prepare('SELECT * FROM demo_configs WHERE content_id=?').get(c.id);
  upsert.run(c.id,
    existing ? existing.demo_key : ('auto-' + c.id),
    existing ? existing.params : '[]',
    existing ? existing.presets : '[]',
    JSON.stringify(steps),
    existing ? existing.compare : '{}',
    existing ? existing.formulas : '[]',
    existing ? existing.render : 'ball',
    existing ? existing.metrics : '[]',
    existing ? existing.exercise : '{}',
    existing ? existing.duration : 10,
    now);
  generated++;
  console.log('生成步骤:', c.title, '(' + steps.length + ' 步)');
});

console.log('\n=== 汇总 ===');
console.log('待处理内容:', contents.length, '已生成:', generated, '跳过(无可识别结构):', skipped);
db.close();
