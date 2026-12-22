'use strict';
/* 重建 practice_sessions 以允许 timed 模式；保留全部历史数据。 */
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const db = new DatabaseSync(process.env.DB_FILE || path.join(__dirname, '..', 'data', 'cms.db'));
const sql = db.prepare("SELECT sql FROM sqlite_master WHERE name='practice_sessions'").get().sql;

if (sql.indexOf("'timed'") >= 0) {
  console.log('已包含 timed 模式，跳过');
  db.close(); process.exit(0);
}

db.exec('PRAGMA foreign_keys = OFF');
db.exec('BEGIN');
try {
  db.exec(`
    CREATE TABLE practice_sessions_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      content_id INTEGER NOT NULL,
      mode TEXT NOT NULL DEFAULT 'order' CHECK (mode IN ('order','random','mistakes','timed')),
      status TEXT NOT NULL DEFAULT 'ongoing' CHECK (status IN ('ongoing','submitted')),
      question_ids TEXT NOT NULL DEFAULT '[]',
      total INTEGER NOT NULL DEFAULT 0,
      correct INTEGER NOT NULL DEFAULT 0,
      time_spent INTEGER NOT NULL DEFAULT 0,
      started_at TEXT NOT NULL,
      submitted_at TEXT,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );
    INSERT INTO practice_sessions_new SELECT * FROM practice_sessions;
    DROP TABLE practice_sessions;
    ALTER TABLE practice_sessions_new RENAME TO practice_sessions;
    CREATE INDEX IF NOT EXISTS idx_practice_session_visitor ON practice_sessions(visitor_id);
    COMMIT;
  `);
} catch (e) { db.exec('ROLLBACK'); throw e; }
finally { db.exec('PRAGMA foreign_keys = ON'); }
console.log('practice_sessions 已支持 timed 模式，历史记录:', db.prepare('SELECT COUNT(*) c FROM practice_sessions').get().c);
db.close();
