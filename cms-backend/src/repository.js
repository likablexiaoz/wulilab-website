'use strict';
const db = require('./db');
const config = require('./config');
const urls = require('./urls');

const FIELDS = 'id,title,body,summary,category_id,status,review_status,published_at,author,cover,tags,render_mode,html_code,asset_dir,entry_file,difficulty,knowledge_points,classroom_tips,book,chapter,seo_no,seo_slug,created_at,updated_at';

function now() { return new Date().toISOString(); }

function parseTags(v) {
  try { return JSON.parse(v || '[]'); } catch (_) { return []; }
}

function rowToContent(r) {
  if (!r) return null;
  const obj = {};
  FIELDS.split(',').forEach((k) => { obj[k] = r[k]; });
  obj.tags = parseTags(r.tags);
  obj.knowledge_points = parseTags(r.knowledge_points);
  obj.category_name = r.category_name || null;
  obj.url = urls.contentUrl(obj);
  return obj;
}

// ---------- 分类 ----------
function listCategories() {
  // 先按册次排序，再按章排序，并带回父级名称便于前端分组展示
  return db.prepare(
    `SELECT c.*, p.name AS parent_name FROM categories c
     LEFT JOIN categories p ON c.parent_id = p.id
     ORDER BY CASE WHEN c.parent_id IS NULL THEN 0 ELSE 1 END ASC,
              COALESCE(p.sort_order, c.sort_order) ASC,
              CASE WHEN c.parent_id IS NULL THEN 0 ELSE c.sort_order END ASC,
              c.id ASC`
  ).all().map(function (r) { r.url = urls.categoryUrl(r); return r; });
}
function getCategory(id) {
  return db.prepare('SELECT * FROM categories WHERE id = ?').get(id) || null;
}
function createCategory(data) {
  const info = db.prepare(
    'INSERT INTO categories (name, slug, description, sort_order, parent_id, created_at) VALUES (?,?,?,?,?,?)'
  ).run(data.name, data.slug, data.description || '', data.sort_order || 0,
    data.parent_id !== undefined && data.parent_id !== null ? Number(data.parent_id) : null, now());
  return getCategory(Number(info.lastInsertRowid));
}
function updateCategory(id, data) {
  const cur = getCategory(id);
  if (!cur) return null;
  db.prepare('UPDATE categories SET name=?,slug=?,description=?,sort_order=?,parent_id=? WHERE id=?')
    .run(data.name !== undefined ? data.name : cur.name,
      data.slug !== undefined ? data.slug : cur.slug,
      data.description !== undefined ? data.description : cur.description,
      data.sort_order !== undefined ? Number(data.sort_order) || 0 : cur.sort_order,
      data.parent_id !== undefined ? (data.parent_id ? Number(data.parent_id) : null) : cur.parent_id,
      id);
  return getCategory(id);
}
function deleteCategory(id) {
  const info = db.prepare('DELETE FROM categories WHERE id = ?').run(id);
  return info.changes > 0;
}

// ---------- 内容 ----------
// 内容列表：支持状态/分类/关键词筛选，返回 {list, pagination}
function listContents(q) {
  const where = [];
  const args = [];
  if (q.keyword) {
    where.push('(c.title LIKE ? OR c.body LIKE ?)');
    const kw = '%' + q.keyword + '%';
    args.push(kw, kw);
  }
  if (q.status) { where.push('c.status = ?'); args.push(q.status); }
  if (q.category_id) { where.push('c.category_id = ?'); args.push(q.category_id); }

  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const sortMap = { created_at: 'c.created_at', published_at: 'c.published_at', title: 'c.title', id: 'c.id' };
  const sortCol = sortMap[q.sort] || 'c.created_at';
  const order = String(q.order || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  const total = db.prepare(
    `SELECT COUNT(*) AS c FROM contents c ${whereSql}`
  ).get(...args).c;

  const page = Math.max(1, Number(q.page) || 1);
  const pageSize = Math.min(config.pageSize.max, Math.max(1, Number(q.pageSize) || config.pageSize.default));
  const offset = (page - 1) * pageSize;

  const rows = db.prepare(
    `SELECT c.${FIELDS.split(',').join(',c.')}, cat.name AS category_name
     FROM contents c LEFT JOIN categories cat ON c.category_id = cat.id
     ${whereSql}
     ORDER BY ${sortCol} ${order}, c.id DESC
     LIMIT ? OFFSET ?`
  ).all(...args, pageSize, offset);

  return {
    list: rows.map(rowToContent),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) || 0 }
  };
}

// 内容详情：按 ID 取单条记录，不按状态过滤（状态由调用方决定）
function getContent(id) {
  const r = db.prepare(
    `SELECT c.${FIELDS.split(',').join(',c.')}, cat.name AS category_name
     FROM contents c LEFT JOIN categories cat ON c.category_id = cat.id
     WHERE c.id = ?`
  ).get(id);
  return rowToContent(r);
}

function getContentBySeoNo(no) {
  const r = db.prepare(
    `SELECT c.${FIELDS.split(',').join(',c.')}, cat.name AS category_name
     FROM contents c LEFT JOIN categories cat ON c.category_id = cat.id WHERE c.seo_no=?`
  ).get(Number(no));
  return rowToContent(r);
}

function createContent(data) {
  const ts = now();
  const publishedAt = data.status === 'published' ? (data.published_at || ts) : (data.published_at || null);
  const info = db.prepare(
    `INSERT INTO contents
      (title,body,summary,category_id,status,published_at,author,cover,tags,render_mode,html_code,asset_dir,entry_file,created_at,updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(
    data.title, data.body || '', data.summary || '', data.category_id || null,
    data.status || 'draft', publishedAt, data.author || '', data.cover || '',
    JSON.stringify(data.tags || []), data.render_mode || 'config', data.html_code || '',
    data.asset_dir || '', data.entry_file || '', ts, ts
  );
  return getContent(Number(info.lastInsertRowid));
}

function updateContent(id, data) {
  const cur = getContent(id);
  if (!cur) return null;
  const merged = Object.assign({}, cur, data);
  const publishedAt = merged.status === 'published'
    ? (data.published_at !== undefined ? data.published_at : (cur.published_at || now()))
    : (data.status === 'draft' || data.status === 'archived' ? null : cur.published_at);
  db.prepare(
    `UPDATE contents SET
      title=?,body=?,summary=?,category_id=?,status=?,published_at=?,author=?,cover=?,tags=?,
      render_mode=?,html_code=?,asset_dir=?,entry_file=?,updated_at=?
     WHERE id=?`
  ).run(
    merged.title, merged.body, merged.summary, merged.category_id, merged.status,
    publishedAt, merged.author, merged.cover,
    JSON.stringify(merged.tags || []), merged.render_mode || 'config',
    merged.html_code || '', merged.asset_dir || '', merged.entry_file || '', now(), id
  );
  return getContent(id);
}

function setContentStatus(id, status) {
  return updateContent(id, { status });
}

function deleteContent(id) {
  const info = db.prepare('DELETE FROM contents WHERE id = ?').run(id);
  return info.changes > 0;
}

function stats() {
  const rows = db.prepare('SELECT status, COUNT(*) AS c FROM contents GROUP BY status').all();
  const out = { draft: 0, published: 0, archived: 0, total: 0 };
  rows.forEach((r) => { out[r.status] = r.c; out.total += r.c; });
  return out;
}

// ---------- 演示配置（领域扩展） ----------
function parseJson(v, fallback) {
  try { return JSON.parse(v); } catch (_) { return fallback; }
}
function getDemoConfig(contentId) {
  const r = db.prepare('SELECT * FROM demo_configs WHERE content_id = ?').get(contentId);
  if (!r) return null;
  return {
    id: r.id,
    content_id: r.content_id,
    demo_key: r.demo_key,
    duration: r.duration,
    params: parseJson(r.params, []),
    presets: parseJson(r.presets, []),
    steps: parseJson(r.steps, []),
    compare: parseJson(r.compare, {}),
    formulas: parseJson(r.formulas, []),
    render: r.render || 'ball',
    metrics: parseJson(r.metrics, []),
    exercise: parseJson(r.exercise, {}),
    updated_at: r.updated_at
  };
}
function upsertDemoConfig(contentId, cfg) {
  const existing = db.prepare('SELECT id FROM demo_configs WHERE content_id = ?').get(contentId);
  const fields = [cfg.demo_key || '', JSON.stringify(cfg.params || []), JSON.stringify(cfg.presets || []),
    JSON.stringify(cfg.steps || []), JSON.stringify(cfg.compare || {}), JSON.stringify(cfg.formulas || []),
    cfg.render || 'ball', JSON.stringify(cfg.metrics || []), JSON.stringify(cfg.exercise || {}),
    cfg.duration || 10, now()];
  if (existing) {
    db.prepare(
      `UPDATE demo_configs SET demo_key=?,params=?,presets=?,steps=?,compare=?,formulas=?,
       render=?,metrics=?,exercise=?,duration=?,updated_at=? WHERE content_id=?`
    ).run(...fields, contentId);
  } else {
    db.prepare(
      `INSERT INTO demo_configs
        (content_id,demo_key,params,presets,steps,compare,formulas,render,metrics,exercise,duration,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(contentId, ...fields);
  }
  return getDemoConfig(contentId);
}

// ---------- 后台数据看板聚合（只读） ----------
// 管理端看板：聚合内容、分类、学习行为、热门内容与 7 日趋势
function dashboard() {
  const one = (sql, ...args) => db.prepare(sql).get(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  // 内容概况（复用现有 stats）
  const content = stats();

  // 分类分布
  const categoryDist = all(
    `SELECT cat.name AS name, COUNT(c.id) AS count
     FROM categories cat LEFT JOIN contents c ON c.category_id = cat.id
     GROUP BY cat.id ORDER BY cat.sort_order`
  );

  // 学习行为总量
  const learning = {
    progress: one('SELECT COUNT(*) AS c FROM progress').c,
    completed: one("SELECT COUNT(*) AS c FROM progress WHERE status='completed'").c,
    favorites: one('SELECT COUNT(*) AS c FROM favorites').c,
    notes: one('SELECT COUNT(*) AS c FROM notes').c,
    questions: one('SELECT COUNT(*) AS c FROM questions').c,
    answers: one('SELECT COUNT(*) AS c FROM answers').c,
    correct: one('SELECT COUNT(*) AS c FROM answers WHERE correct=1').c,
    visitors: one('SELECT COUNT(DISTINCT visitor_id) AS c FROM (SELECT visitor_id FROM progress UNION SELECT visitor_id FROM favorites UNION SELECT visitor_id FROM notes UNION SELECT visitor_id FROM answers)').c
  };
  learning.accuracy = learning.answers ? Math.round(learning.correct / learning.answers * 100) : 0;

  // 热门内容：按 进度+收藏+笔记+答题 综合交互数排序
  const popular = all(
    `SELECT c.id, c.title, c.status,
       (SELECT COUNT(*) FROM progress p WHERE p.content_id=c.id) AS progress,
       (SELECT COUNT(*) FROM favorites f WHERE f.content_id=c.id) AS favorites,
       (SELECT COUNT(*) FROM notes n WHERE n.content_id=c.id) AS notes,
       (SELECT COUNT(*) FROM answers a WHERE a.content_id=c.id) AS answers
     FROM contents c
     ORDER BY (progress+favorites+notes+answers) DESC, c.id ASC
     LIMIT 10`
  ).map(function (r) {
    r.interactions = r.progress + r.favorites + r.notes + r.answers;
    return r;
  });

  // 近 7 天活动趋势（按 created_at 日期前缀聚合四类行为）
  const since = new Date(Date.now() - 6 * 86400000).toISOString().slice(0, 10);
  const rawTrend = all(
    `SELECT substr(created_at,1,10) AS day, 'favorite' AS kind FROM favorites WHERE created_at>=?
     UNION ALL SELECT substr(created_at,1,10), 'note' FROM notes WHERE created_at>=?
     UNION ALL SELECT substr(created_at,1,10), 'answer' FROM answers WHERE created_at>=?
     UNION ALL SELECT substr(created_at,1,10), 'content' FROM contents WHERE created_at>=?
     ORDER BY day ASC`, since, since, since, since
  );
  const trendMap = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10);
    trendMap[d] = { day: d, favorite: 0, note: 0, answer: 0, content: 0 };
  }
  rawTrend.forEach(function (r) {
    if (trendMap[r.day]) trendMap[r.day][r.kind]++;
  });
  const trend = Object.keys(trendMap).sort().map(function (k) { return trendMap[k]; });

  // 最近活动（时间线）
  const recent = all(
    `SELECT 'favorite' AS type, '收藏了内容' AS action, created_at, content_id FROM favorites
     UNION ALL SELECT 'note', '写了笔记', created_at, content_id FROM notes
     UNION ALL SELECT 'answer', '提交了作答', created_at, content_id FROM answers
     UNION ALL SELECT 'progress', '更新了进度', updated_at, content_id FROM progress
     ORDER BY created_at DESC LIMIT 10`
  ).map(function (r) {
    const c = one('SELECT title FROM contents WHERE id=?', r.content_id);
    r.content_title = c ? c.title : ('内容 #' + r.content_id);
    return r;
  });

  return {
    generated_at: new Date().toISOString(),
    content: content,
    category_dist: categoryDist,
    learning: learning,
    popular: popular,
    trend: trend,
    recent: recent
  };
}

module.exports = {
  listCategories, getCategory, createCategory, updateCategory, deleteCategory,
  listContents, getContent, getContentBySeoNo, createContent, updateContent,
  setContentStatus, deleteContent, stats,
  getDemoConfig, upsertDemoConfig,
  dashboard
};
