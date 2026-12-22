'use strict';
/*
 * build-phet-index.js — 生成 PhET 板块前端索引数据
 * 读取 resolved.json（探测到的可用仿真），输出 web/phet/index.json
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const resolved = JSON.parse(fs.readFileSync(path.join(ROOT, '.phet-tmp', 'resolved.json'), 'utf8'));
const OUT_DIR = path.join(ROOT, 'web', 'phet');

const items = resolved.filter((x) => x.resolvedUrl).map((x) => {
  const file = path.basename(x.resolvedUrl);
  const lang = /_zh_CN\.html$/.test(file) ? 'zh' : 'en';
  return {
    id: x.id,
    title: x.title,
    titleEn: x.titleEn,
    subject: x.subject,
    lang,
    file: 'sims/' + file,
    desc: x.description || ''
  };
});

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(path.join(OUT_DIR, 'index.json'), JSON.stringify(items, null, 2), 'utf8');
console.log('生成索引:', items.length, '条');
const counts = {};
items.forEach((x) => { counts[x.subject] = (counts[x.subject] || 0) + 1; });
console.log('学科分布:', JSON.stringify(counts));
console.log('输出:', path.join(OUT_DIR, 'index.json'));
