'use strict';
/*
 * apply-seo-slugs.js — 将 data/seo-slugs.json 的顺序编号与 slug 幂等写入数据库
 * 用法：node scripts/apply-seo-slugs.js [json_path]
 * 未在映射中的新记录会自动续号，并用标题 ASCII 片段做降级 slug。
 */
const fs = require('fs');
const path = require('path');
const db = require('../src/db');
const urls = require('../src/urls');

const file = process.argv[2] || path.join(__dirname, '..', 'data', 'seo-slugs.json');
const map = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};

const TABLES = ['contents', 'courses', 'question_demos', 'announcements'];
const out = {};
db.exec('BEGIN');
try {
  TABLES.forEach(function (table) {
    const rows = db.prepare('SELECT id,title FROM ' + table + ' ORDER BY id ASC').all();
    const assigned = map[table] || {};
    let maxNo = 0;
    Object.keys(assigned).forEach(function (id) {
      const v = assigned[id];
      if (v && Number.isInteger(v.no) && v.no > maxNo) maxNo = v.no;
    });
    // 生产库与本地库自增 ID 可能略有差异（如历史重建）：同标题唯一时按标题兜底匹配
    const byTitle = {};
    Object.keys(assigned).forEach(function (id) {
      const v = assigned[id];
      if (!v || !v.title) return;
      if (byTitle[v.title]) byTitle[v.title] = null;
      else byTitle[v.title] = v;
    });
    const upd = db.prepare('UPDATE ' + table + ' SET seo_no=?, seo_slug=? WHERE id=?');
    let updated = 0, assignedNow = 0;
    rows.forEach(function (r) {
      let hit = assigned[String(r.id)];
      if ((!hit || !Number.isInteger(hit.no) || !hit.slug) && byTitle[r.title]) hit = byTitle[r.title];
      if (hit && Number.isInteger(hit.no) && hit.slug) {
        upd.run(hit.no, hit.slug, r.id);
        updated++;
        return;
      }
      // 新增记录：接续最大编号，slug 使用 ASCII 降级片段
      const cur = db.prepare('SELECT seo_no,seo_slug FROM ' + table + ' WHERE id=?').get(r.id);
      if (cur && cur.seo_no) return;
      maxNo++;
      upd.run(maxNo, urls.fallbackSlug(r.title), r.id);
      assignedNow++;
    });
    out[table] = { total: rows.length, mapped: updated, auto: assignedNow };
  });
  db.exec('COMMIT');
} catch (e) {
  db.exec('ROLLBACK');
  throw e;
}
console.log('SEO slugs applied:', JSON.stringify(out));
TABLES.forEach(function (t) {
  const sample = db.prepare('SELECT id,seo_no,seo_slug FROM ' + t + ' ORDER BY seo_no LIMIT 2').all();
  console.log(' ', t, JSON.stringify(sample));
});
