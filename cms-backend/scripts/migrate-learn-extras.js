'use strict';
/*
 * 讲解与练习模块增强迁移：新增四张教学支持表。
 * 1) formula_bookmarks 公式/常数收藏
 * 2) step_notes       分步讲解批注
 * 3) mastery_ratings  知识点掌握度自评
 * 4) experiment_logs  实验数据记录
 * 运行：node scripts/migrate-learn-extras.js
 */
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'cms.db');
const db = new DatabaseSync(file);

db.exec(`
  CREATE TABLE IF NOT EXISTS formula_bookmarks (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id  TEXT NOT NULL,
    name        TEXT NOT NULL,
    expression  TEXT NOT NULL,
    note        TEXT NOT NULL DEFAULT '',
    created_at  TEXT NOT NULL,
    UNIQUE (visitor_id, name)
  );
  CREATE INDEX IF NOT EXISTS idx_formula_bm_visitor ON formula_bookmarks(visitor_id);

  CREATE TABLE IF NOT EXISTS step_notes (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id  TEXT NOT NULL,
    content_id  INTEGER NOT NULL,
    step_index  INTEGER NOT NULL,
    body        TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_step_notes_visitor ON step_notes(visitor_id, content_id);

  CREATE TABLE IF NOT EXISTS mastery_ratings (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id  TEXT NOT NULL,
    content_id  INTEGER NOT NULL,
    step_index  INTEGER NOT NULL,
    level       INTEGER NOT NULL CHECK (level BETWEEN 1 AND 3),
    updated_at  TEXT NOT NULL,
    UNIQUE (visitor_id, content_id, step_index),
    FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_mastery_visitor ON mastery_ratings(visitor_id, content_id);

  CREATE TABLE IF NOT EXISTS experiment_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id  TEXT NOT NULL,
    content_id  INTEGER NOT NULL,
    title       TEXT NOT NULL DEFAULT '',
    rows_json   TEXT NOT NULL DEFAULT '[]',
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_explog_visitor ON experiment_logs(visitor_id, content_id);
`);

['formula_bookmarks', 'step_notes', 'mastery_ratings', 'experiment_logs'].forEach(function (t) {
  console.log(t, !!db.prepare('SELECT name FROM sqlite_master WHERE type=? AND name=?').get('table', t));
});
db.close();
