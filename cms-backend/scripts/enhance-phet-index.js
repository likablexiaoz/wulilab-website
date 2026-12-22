'use strict';
/*
 * enhance-phet-index.js — 为 PhET 索引增加细分学科与缩略图路径
 * 按仿真的 subjects（大类）限定范围，只在该大类下的子分类中取细分主题，避免跨类错配。
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const meta = JSON.parse(fs.readFileSync(path.join(ROOT, '.phet-tmp', 'metadata.json'), 'utf8'));
const indexPath = path.join(ROOT, 'web', 'phet', 'index.json');
const items = JSON.parse(fs.readFileSync(indexPath, 'utf8'));

const SUBJECT_CN = {
  'motion': '运动学', 'sound-and-waves': '声与波', 'work-energy-and-power': '功与能',
  'heat-and-thermodynamics': '热与热力学', 'quantum-phenomena': '量子现象',
  'light-and-radiation': '光与辐射', 'electricity-magnets-and-circuits': '电磁与电路',
  'mathconcepts': '数学概念', 'mathapplications': '数学应用',
  'general': '普通化学', 'quantum': '量子化学'
};
// 子分类 -> 所属大类 id
const childToBig = {
  'motion': 4, 'sound-and-waves': 4, 'work-energy-and-power': 4,
  'heat-and-thermodynamics': 4, 'quantum-phenomena': 4, 'light-and-radiation': 4,
  'electricity-magnets-and-circuits': 4,
  'mathconcepts': 15, 'mathapplications': 15,
  'general': 13, 'quantum': 13
};
// 学科大类 id
const BIG_ID = { 4: '物理', 12: '生物', 13: '化学', 14: '地球与空间', 15: '数学与统计' };

// sim name -> 大类集合（来自 subjects）
const nameToBigIds = {};
meta.projects.forEach((p) => (p.simulations || []).forEach((s) => {
  nameToBigIds[s.name] = (s.subjects || []).slice();
}));
// 子分类 -> sim id 集合
const childSids = {};
Object.values(meta.categories).forEach((c) => {
  if (SUBJECT_CN[c.name]) childSids[c.name] = new Set(c.simulationIds || []);
});
// sim name -> id
const nameToId = {};
meta.projects.forEach((p) => (p.simulations || []).forEach((s) => { nameToId[s.name] = s.id; }));

function bigIdOf(subjectCN) {
  const k = Object.keys(BIG_ID).find((id) => BIG_ID[id] === subjectCN);
  return k ? Number(k) : 0;
}
function pickSub(item) {
  const sid = nameToId[item.id];
  const bigIds = nameToBigIds[item.id] || [];
  const big = bigIdOf(item.subject);
  // 只取属于当前大类的子分类
  for (const name of Object.keys(SUBJECT_CN)) {
    if (childToBig[name] !== big) continue;
    if (childSids[name] && childSids[name].has(sid)) return SUBJECT_CN[name];
  }
  // 交叉学科：物理/生物大类下若细分属化学/数学，用语境化名称，避免"物理>普通化学"的别扭
  const CROSS = { 'general': '物质与化学', 'quantum': '量子现象', 'mathconcepts': '数学方法', 'mathapplications': '数学方法' };
  if (big === 4 || big === 12 || big === 15) {
    for (const name of Object.keys(SUBJECT_CN)) {
      if (childSids[name] && childSids[name].has(sid)) {
        if (childToBig[name] === big) return SUBJECT_CN[name];
        if (CROSS[name]) return CROSS[name];
      }
    }
  }
  return '';
}

const enhanced = items.map((x) => Object.assign({}, x, {
  subject: x.subject, // 已是中文大类
  subSubject: pickSub(x),
  thumb: 'thumbs/' + x.id + '.png'
}));

fs.writeFileSync(indexPath, JSON.stringify(enhanced, null, 2), 'utf8');

const byBig = {};
enhanced.forEach((x) => {
  byBig[x.subject] = byBig[x.subject] || {};
  const k = x.subSubject || '（综合）';
  byBig[x.subject][k] = (byBig[x.subject][k] || 0) + 1;
});
console.log('增强索引:', enhanced.length, '条');
console.log('=== 学科细分统计 ===');
Object.keys(byBig).forEach((big) => console.log(big + ':', JSON.stringify(byBig[big])));
