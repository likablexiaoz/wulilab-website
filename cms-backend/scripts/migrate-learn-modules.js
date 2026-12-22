'use strict';
/*
 * 讲解与练习模块三阶段数据库迁移（老库专用）。
 * 重建 questions 表以放宽题型 CHECK 并补新字段；其余新表由 db.js 的 CREATE IF NOT EXISTS 建立。
 * 运行：node scripts/migrate-learn-modules.js
 */
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'cms.db');
const db = new DatabaseSync(file);

const cols = db.prepare('PRAGMA table_info(questions)').all().map(function (r) { return r.name; });
const needRebuild = cols.indexOf('step_index') < 0 || cols.indexOf('allow_retry') < 0 ||
  String((db.prepare("SELECT sql FROM sqlite_master WHERE name='questions'").get() || {}).sql || '').indexOf("'judge'") < 0;

if (needRebuild) {
  db.exec('PRAGMA foreign_keys = OFF');
  db.exec('BEGIN');
  try {
    db.exec(`
      CREATE TABLE questions_new (
        id           INTEGER PRIMARY KEY AUTOINCREMENT,
        content_id   INTEGER NOT NULL,
        type         TEXT NOT NULL DEFAULT 'single'
                     CHECK (type IN ('single','multiple','judge','blank')),
        stem         TEXT NOT NULL,
        options      TEXT NOT NULL DEFAULT '[]',
        answer       TEXT NOT NULL DEFAULT '[]',
        explanation  TEXT NOT NULL DEFAULT '',
        step_index   INTEGER,
        option_explanations TEXT NOT NULL DEFAULT '{}',
        allow_retry  INTEGER NOT NULL DEFAULT 0,
        sort_order   INTEGER NOT NULL DEFAULT 0,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL,
        FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
      );
      INSERT INTO questions_new
        (id, content_id, type, stem, options, answer, explanation, step_index, option_explanations, allow_retry, sort_order, created_at, updated_at)
      SELECT id, content_id, type, stem, options, answer, explanation,
             ${cols.indexOf('step_index') >= 0 ? 'step_index' : 'NULL'},
             ${cols.indexOf('option_explanations') >= 0 ? 'option_explanations' : "'{}'"},
             ${cols.indexOf('allow_retry') >= 0 ? 'allow_retry' : '0'},
             sort_order, created_at, updated_at
      FROM questions;
      DROP TABLE questions;
      ALTER TABLE questions_new RENAME TO questions;
      CREATE INDEX IF NOT EXISTS idx_questions_content ON questions(content_id);
      COMMIT;
    `);
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys = ON');
  }
  console.log('questions 表已重建');
} else {
  console.log('questions 表已是最新结构，跳过重建');
}

// 新建三张表（db.js 也有定义，这里保证迁移脚本独立可执行）
db.exec(`
  CREATE TABLE IF NOT EXISTS practice_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id TEXT NOT NULL,
    content_id INTEGER NOT NULL,
    mode TEXT NOT NULL DEFAULT 'order' CHECK (mode IN ('order','random','mistakes')),
    status TEXT NOT NULL DEFAULT 'ongoing' CHECK (status IN ('ongoing','submitted')),
    question_ids TEXT NOT NULL DEFAULT '[]',
    total INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    time_spent INTEGER NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL,
    submitted_at TEXT,
    FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_practice_session_visitor ON practice_sessions(visitor_id);
  CREATE TABLE IF NOT EXISTS practice_session_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_id INTEGER NOT NULL,
    question_id INTEGER NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 0,
    choice TEXT NOT NULL DEFAULT '[]',
    correct INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    answered_at TEXT,
    FOREIGN KEY (session_id) REFERENCES practice_sessions(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_practice_item_session ON practice_session_items(session_id);
  CREATE TABLE IF NOT EXISTS question_marks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    visitor_id TEXT NOT NULL,
    question_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (visitor_id, question_id),
    FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
  );
  CREATE INDEX IF NOT EXISTS idx_qmarks_visitor ON question_marks(visitor_id);
`);
console.log('新表已就绪');

console.log('questions:', db.prepare('SELECT COUNT(*) c FROM questions').get().c);
console.log('answers:', db.prepare('SELECT COUNT(*) c FROM answers').get().c);
console.log('question_animations:', db.prepare('SELECT COUNT(*) c FROM question_animations').get().c);
db.close();
