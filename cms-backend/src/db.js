'use strict';
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const config = require('./config');

// 确保 data 目录存在
fs.mkdirSync(path.dirname(config.dbFile), { recursive: true });

const db = new DatabaseSync(config.dbFile);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

// 建表与索引初始化：模块加载时立即执行，保证所有仓储层拿到可用数据库
function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      name        TEXT NOT NULL UNIQUE,
      slug        TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      sort_order  INTEGER NOT NULL DEFAULT 0,
      parent_id   INTEGER,
      created_at  TEXT NOT NULL,
      FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contents (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      title        TEXT NOT NULL,
      body         TEXT NOT NULL DEFAULT '',
      summary      TEXT NOT NULL DEFAULT '',
      category_id  INTEGER,
      status       TEXT NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','published','archived')),
      published_at TEXT,
      author       TEXT NOT NULL DEFAULT '',
      cover        TEXT NOT NULL DEFAULT '',
      tags         TEXT NOT NULL DEFAULT '[]',
      render_mode  TEXT NOT NULL DEFAULT 'config'
                   CHECK (render_mode IN ('config','html','package')),
      html_code    TEXT NOT NULL DEFAULT '',
      asset_dir    TEXT NOT NULL DEFAULT '',
      entry_file   TEXT NOT NULL DEFAULT '',
      seo_no       INTEGER,
      seo_slug     TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
    );

    CREATE INDEX IF NOT EXISTS idx_contents_status ON contents(status);
    CREATE INDEX IF NOT EXISTS idx_contents_category ON contents(category_id);
    CREATE INDEX IF NOT EXISTS idx_contents_published ON contents(published_at);
    CREATE INDEX IF NOT EXISTS idx_contents_title ON contents(title);

    -- 教学公告：管理端发布，前台首页与公告列表只读展示
    CREATE TABLE IF NOT EXISTS announcements (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      title        TEXT NOT NULL,
      summary      TEXT NOT NULL DEFAULT '',
      body         TEXT NOT NULL DEFAULT '',
      category     TEXT NOT NULL DEFAULT '通知'
                   CHECK (category IN ('通知','课程','活动','系统')),
      status       TEXT NOT NULL DEFAULT 'draft'
                   CHECK (status IN ('draft','published','archived')),
      pinned       INTEGER NOT NULL DEFAULT 0 CHECK (pinned IN (0,1)),
      seo_no       INTEGER,
      seo_slug     TEXT NOT NULL DEFAULT '',
      author       TEXT NOT NULL DEFAULT '',
      published_at TEXT,
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_announcements_status ON announcements(status, published_at);
    CREATE INDEX IF NOT EXISTS idx_announcements_category ON announcements(category);

    -- 题目演示动画库：与教材动画演示（contents）分离，只在讲解与练习模块呈现
    CREATE TABLE IF NOT EXISTS question_demos (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      title        TEXT NOT NULL,
      summary      TEXT NOT NULL DEFAULT '',
      subject      TEXT NOT NULL DEFAULT '综合',
      exam_source  TEXT NOT NULL DEFAULT '',
      knowledge_points TEXT NOT NULL DEFAULT '[]',
      difficulty   TEXT NOT NULL DEFAULT '',
      tags         TEXT NOT NULL DEFAULT '[]',
      view_count   INTEGER NOT NULL DEFAULT 0,
      source_file  TEXT NOT NULL,
      status       TEXT NOT NULL DEFAULT 'published'
                   CHECK (status IN ('draft','published','archived')),
      sort_order   INTEGER NOT NULL DEFAULT 0,
      seo_no       INTEGER,
      seo_slug     TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_question_demos_status ON question_demos(status, sort_order);

    CREATE TABLE IF NOT EXISTS question_demo_favorites (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      demo_id    INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (visitor_id, demo_id),
      FOREIGN KEY (demo_id) REFERENCES question_demos(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS question_demo_notes (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      demo_id    INTEGER NOT NULL,
      body       TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (demo_id) REFERENCES question_demos(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS question_demo_progress (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id    TEXT NOT NULL,
      demo_id       INTEGER NOT NULL,
      views         INTEGER NOT NULL DEFAULT 0,
      last_viewed_at TEXT NOT NULL,
      UNIQUE (visitor_id, demo_id),
      FOREIGN KEY (demo_id) REFERENCES question_demos(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS question_demo_links (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      demo_id     INTEGER NOT NULL,
      question_id INTEGER NOT NULL,
      created_at  TEXT NOT NULL,
      UNIQUE (demo_id, question_id),
      FOREIGN KEY (demo_id) REFERENCES question_demos(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
    );

    -- 演示配置（领域扩展）：与内容一对一，存结构化配置，保持 contents 表通用
    CREATE TABLE IF NOT EXISTS demo_configs (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      content_id   INTEGER NOT NULL UNIQUE,
      demo_key     TEXT NOT NULL,
      params       TEXT NOT NULL DEFAULT '[]',
      presets      TEXT NOT NULL DEFAULT '[]',
      steps        TEXT NOT NULL DEFAULT '[]',
      compare      TEXT NOT NULL DEFAULT '{}',
      formulas     TEXT NOT NULL DEFAULT '[]',
      render       TEXT NOT NULL DEFAULT 'ball',
      metrics      TEXT NOT NULL DEFAULT '[]',
      exercise     TEXT NOT NULL DEFAULT '{}',
      duration     INTEGER NOT NULL DEFAULT 10,
      updated_at   TEXT NOT NULL,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_demo_configs_key ON demo_configs(demo_key);

    -- ===== 阶段 5：用户与权限 =====
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      username      TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role          TEXT NOT NULL DEFAULT 'teacher'
                    CHECK (role IN ('admin','teacher','student')),
      display_name  TEXT NOT NULL DEFAULT '',
      status        TEXT NOT NULL DEFAULT 'active'
                    CHECK (status IN ('active','disabled')),
      created_at    TEXT NOT NULL,
      last_login_at TEXT
    );

    -- 应用设置：后台可调的注册开关、教师邀请码等
    CREATE TABLE IF NOT EXISTS app_settings (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- 班主任工作区：每个登录用户一份独立数据，按 user_id 隔离（互不影响）
    CREATE TABLE IF NOT EXISTS ht_workspaces (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id        INTEGER NOT NULL UNIQUE,
      slug           TEXT NOT NULL DEFAULT '',
      workbench_name TEXT NOT NULL DEFAULT '',
      school         TEXT NOT NULL DEFAULT '',
      class_name     TEXT NOT NULL DEFAULT '',
      teacher_name   TEXT NOT NULL DEFAULT '',
      seed_sample    INTEGER NOT NULL DEFAULT 0,
      payload_json   TEXT NOT NULL DEFAULT '{}',
      rev            INTEGER NOT NULL DEFAULT 1,
      created_at     TEXT NOT NULL,
      updated_at     TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- 分步讲解：预测 → 观察 → 解释 → 验证 → 迁移
    CREATE TABLE IF NOT EXISTS demo_steps (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      content_id  INTEGER NOT NULL,
      order_index INTEGER NOT NULL DEFAULT 0,
      phase       TEXT NOT NULL DEFAULT 'observe'
                  CHECK (phase IN ('predict','observe','explain','verify','transfer')),
      title       TEXT NOT NULL DEFAULT '',
      prompt      TEXT NOT NULL DEFAULT '',
      narration   TEXT NOT NULL DEFAULT '',
      key_frames  TEXT NOT NULL DEFAULT '[]',
      params      TEXT NOT NULL DEFAULT '[]',
      duration    INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_demo_steps_content ON demo_steps(content_id, order_index);

    -- 变式训练：关联题目或演示，带答案要点与考查目标
    CREATE TABLE IF NOT EXISTS variations (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id INTEGER,
      content_id  INTEGER,
      stem        TEXT NOT NULL,
      answer      TEXT NOT NULL DEFAULT '',
      target      TEXT NOT NULL DEFAULT '',
      difficulty  TEXT NOT NULL DEFAULT 'medium',
      sort_order  INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );

    -- 错题本：匿名访客与登录用户均可记录
    CREATE TABLE IF NOT EXISTS mistakes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id   TEXT NOT NULL DEFAULT '',
      user_id      INTEGER,
      question_id  INTEGER NOT NULL,
      wrong_choice TEXT NOT NULL DEFAULT '[]',
      attempts     INTEGER NOT NULL DEFAULT 1,
      resolved_at  TEXT,
      created_at   TEXT NOT NULL,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_mistakes_visitor ON mistakes(visitor_id, resolved_at);

    -- 教师备课夹与课时条目
    CREATE TABLE IF NOT EXISTS prep_folders (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id     INTEGER NOT NULL,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      book        TEXT NOT NULL DEFAULT '',
      chapter     INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS prep_items (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      folder_id   INTEGER NOT NULL,
      content_id  INTEGER,
      question_id INTEGER,
      note        TEXT NOT NULL DEFAULT '',
      sort_order  INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL,
      FOREIGN KEY (folder_id) REFERENCES prep_folders(id) ON DELETE CASCADE
    );

    -- 班主任工作台：学生名册
    CREATE TABLE IF NOT EXISTS class_students (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL,
      name       TEXT NOT NULL,
      student_no TEXT NOT NULL DEFAULT '',
      is_sample  INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (teacher_id, name)
    );

    -- 违纪记录
    CREATE TABLE IF NOT EXISTS discipline_records (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id  INTEGER NOT NULL,
      student_id  INTEGER,
      student_name TEXT NOT NULL,
      occurred_at TEXT NOT NULL,
      category    TEXT NOT NULL DEFAULT '课堂纪律',
      severity    TEXT NOT NULL DEFAULT '一般',
      description TEXT NOT NULL DEFAULT '',
      handling    TEXT NOT NULL DEFAULT '待跟进',
      is_sample   INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_discipline_teacher ON discipline_records(teacher_id, occurred_at);

    -- 请假记录
    CREATE TABLE IF NOT EXISTS leave_records (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id  INTEGER NOT NULL,
      student_id  INTEGER,
      student_name TEXT NOT NULL,
      start_at    TEXT NOT NULL,
      end_at      TEXT NOT NULL,
      leave_type  TEXT NOT NULL DEFAULT '事假',
      reason      TEXT NOT NULL DEFAULT '',
      status      TEXT NOT NULL DEFAULT '待确认',
      is_sample   INTEGER NOT NULL DEFAULT 0,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_leave_teacher ON leave_records(teacher_id, start_at);

    -- 教师作业/课堂任务
    CREATE TABLE IF NOT EXISTS assignments (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id  INTEGER NOT NULL,
      title       TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      content_ids TEXT NOT NULL DEFAULT '[]',
      due_at      TEXT,
      created_at  TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );

    -- 内容审核流水
    CREATE TABLE IF NOT EXISTS review_events (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      content_id  INTEGER NOT NULL,
      from_status TEXT NOT NULL DEFAULT '',
      to_status   TEXT NOT NULL DEFAULT '',
      actor_id    INTEGER,
      note        TEXT NOT NULL DEFAULT '',
      created_at  TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_review_content ON review_events(content_id);

    -- 自动备份记录
    CREATE TABLE IF NOT EXISTS backups (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      filename   TEXT NOT NULL UNIQUE,
      size       INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      created_by INTEGER
    );

    -- ===== 阶段 2：学习数据（匿名访客以 visitor_id 标识，无需登录）=====
    CREATE TABLE IF NOT EXISTS progress (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id   TEXT NOT NULL,
      content_id   INTEGER NOT NULL,
      status       TEXT NOT NULL DEFAULT 'in_progress'
                   CHECK (status IN ('in_progress','completed')),
      last_pos     REAL NOT NULL DEFAULT 0,
      time_spent   INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL,
      UNIQUE (visitor_id, content_id),
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS favorites (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id   TEXT NOT NULL,
      content_id   INTEGER NOT NULL,
      created_at   TEXT NOT NULL,
      UNIQUE (visitor_id, content_id),
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notes (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id   TEXT NOT NULL,
      content_id   INTEGER NOT NULL,
      title        TEXT NOT NULL DEFAULT '',
      body         TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS questions (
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

    -- 题目关联动画：一道题可挂多个演示，支持 HTML 代码与站内/外链两种来源
    CREATE TABLE IF NOT EXISTS question_animations (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      question_id  INTEGER NOT NULL,
      title        TEXT NOT NULL DEFAULT '',
      source_type  TEXT NOT NULL DEFAULT 'html'
                   CHECK (source_type IN ('html','link')),
      content      TEXT NOT NULL DEFAULT '',
      sort_order   INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_qanim_question ON question_animations(question_id);

    -- 练习会话：一次完整的练习过程
    CREATE TABLE IF NOT EXISTS practice_sessions (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id   TEXT NOT NULL,
      content_id   INTEGER NOT NULL,
      mode         TEXT NOT NULL DEFAULT 'order'
                   CHECK (mode IN ('order','random','mistakes','timed')),
      status       TEXT NOT NULL DEFAULT 'ongoing'
                   CHECK (status IN ('ongoing','submitted')),
      question_ids TEXT NOT NULL DEFAULT '[]',
      total        INTEGER NOT NULL DEFAULT 0,
      correct      INTEGER NOT NULL DEFAULT 0,
      time_spent   INTEGER NOT NULL DEFAULT 0,
      started_at   TEXT NOT NULL,
      submitted_at TEXT,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_practice_session_visitor ON practice_sessions(visitor_id);

    -- 练习会话明细：每题作答记录（支持多次尝试）
    CREATE TABLE IF NOT EXISTS practice_session_items (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id   INTEGER NOT NULL,
      question_id  INTEGER NOT NULL,
      order_index  INTEGER NOT NULL DEFAULT 0,
      choice       TEXT NOT NULL DEFAULT '[]',
      correct      INTEGER NOT NULL DEFAULT 0,
      attempts     INTEGER NOT NULL DEFAULT 0,
      answered_at  TEXT,
      FOREIGN KEY (session_id) REFERENCES practice_sessions(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_practice_item_session ON practice_session_items(session_id);

    -- 题目收藏/标记
    CREATE TABLE IF NOT EXISTS question_marks (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id   TEXT NOT NULL,
      question_id  INTEGER NOT NULL,
      created_at   TEXT NOT NULL,
      UNIQUE (visitor_id, question_id),
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_qmarks_visitor ON question_marks(visitor_id);

    -- 教学支持：公式收藏 / 步骤批注 / 掌握度自评 / 实验数据记录
    CREATE TABLE IF NOT EXISTS formula_bookmarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      name TEXT NOT NULL,
      expression TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE (visitor_id, name)
    );
    CREATE INDEX IF NOT EXISTS idx_formula_bm_visitor ON formula_bookmarks(visitor_id);

    CREATE TABLE IF NOT EXISTS step_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      content_id INTEGER NOT NULL,
      step_index INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_step_notes_visitor ON step_notes(visitor_id, content_id);

    CREATE TABLE IF NOT EXISTS mastery_ratings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      content_id INTEGER NOT NULL,
      step_index INTEGER NOT NULL,
      level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 3),
      updated_at TEXT NOT NULL,
      UNIQUE (visitor_id, content_id, step_index),
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_mastery_visitor ON mastery_ratings(visitor_id, content_id);

    CREATE TABLE IF NOT EXISTS experiment_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id TEXT NOT NULL,
      content_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      rows_json TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_explog_visitor ON experiment_logs(visitor_id, content_id);

    CREATE TABLE IF NOT EXISTS answers (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      visitor_id   TEXT NOT NULL,
      question_id  INTEGER NOT NULL,
      content_id   INTEGER NOT NULL,
      choice       TEXT NOT NULL DEFAULT '[]',
      correct      INTEGER NOT NULL DEFAULT 0,
      created_at   TEXT NOT NULL,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );

    -- ===== 教学增强：课程（教学单元）=====
    CREATE TABLE IF NOT EXISTS courses (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      title        TEXT NOT NULL,
      description  TEXT NOT NULL DEFAULT '',
      category_id  INTEGER,
      cover        TEXT NOT NULL DEFAULT '',
      grade        TEXT NOT NULL DEFAULT '',
      weeks        INTEGER NOT NULL DEFAULT 0,
      goal         TEXT NOT NULL DEFAULT '',
      status       TEXT NOT NULL DEFAULT 'published'
                   CHECK (status IN ('draft','published','archived')),
      sort_order   INTEGER NOT NULL DEFAULT 0,
      seo_no       INTEGER,
      seo_slug     TEXT NOT NULL DEFAULT '',
      created_at   TEXT NOT NULL,
      updated_at   TEXT NOT NULL,
      FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS course_items (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id    INTEGER NOT NULL,
      content_id   INTEGER NOT NULL,
      sort_order   INTEGER NOT NULL DEFAULT 0,
      UNIQUE (course_id, content_id),
      FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
      FOREIGN KEY (content_id) REFERENCES contents(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_progress_visitor ON progress(visitor_id);
    CREATE INDEX IF NOT EXISTS idx_favorites_visitor ON favorites(visitor_id);
    CREATE INDEX IF NOT EXISTS idx_notes_visitor ON notes(visitor_id);
    CREATE INDEX IF NOT EXISTS idx_questions_content ON questions(content_id);
    CREATE INDEX IF NOT EXISTS idx_answers_visitor ON answers(visitor_id);
    CREATE INDEX IF NOT EXISTS idx_answers_question ON answers(question_id);
    CREATE INDEX IF NOT EXISTS idx_courses_status ON courses(status);
    CREATE INDEX IF NOT EXISTS idx_course_items_course ON course_items(course_id);
  `);
  migrateColumns();
  ensureSeoIndexes();
  migrateUserRoles();
  seedCategories();
}

// SEO 友好链接索引：补列完成后再建，兼容旧库升级
function ensureSeoIndexes() {
  [
    ['idx_contents_seo_no', 'contents'],
    ['idx_courses_seo_no', 'courses'],
    ['idx_question_demos_seo_no', 'question_demos'],
    ['idx_announcements_seo_no', 'announcements']
  ].forEach(function (pair) {
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ' + pair[0] + ' ON ' + pair[1] + '(seo_no)');
  });
}

// 已有数据库补列（全新库 CREATE TABLE 已含这些列，此处幂等跳过）
// 幂等补列：按 migratePlan 给旧表增加新字段，避免手工改库
function migrateColumns() {
  const plan = [
    { table: 'contents', additions: [
      ["render_mode", "TEXT NOT NULL DEFAULT 'config'"],
      ["html_code", "TEXT NOT NULL DEFAULT ''"],
      ["asset_dir", "TEXT NOT NULL DEFAULT ''"],
      ["entry_file", "TEXT NOT NULL DEFAULT ''"],
      ["seo_no", "INTEGER"],
      ["seo_slug", "TEXT NOT NULL DEFAULT ''"]
    ]},
    { table: 'demo_configs', additions: [
      ["render", "TEXT NOT NULL DEFAULT 'ball'"],
      ["metrics", "TEXT NOT NULL DEFAULT '[]'"],
      ["exercise", "TEXT NOT NULL DEFAULT '{}'"]
    ]},
    { table: 'categories', additions: [
      ["parent_id", "INTEGER"]
    ]},
    { table: 'courses', additions: [
      ["weeks", "INTEGER NOT NULL DEFAULT 0"],
      ["goal", "TEXT NOT NULL DEFAULT ''"],
      ["seo_no", "INTEGER"],
      ["seo_slug", "TEXT NOT NULL DEFAULT ''"]
    ]},
    { table: 'question_demos', additions: [
      ["exam_source", "TEXT NOT NULL DEFAULT ''"],
      ["knowledge_points", "TEXT NOT NULL DEFAULT '[]'"],
      ["difficulty", "TEXT NOT NULL DEFAULT ''"],
      ["tags", "TEXT NOT NULL DEFAULT '[]'"],
      ["view_count", "INTEGER NOT NULL DEFAULT 0"],
      ["seo_no", "INTEGER"],
      ["seo_slug", "TEXT NOT NULL DEFAULT ''"]
    ]},
    { table: 'contents', additions: [
      ["review_status", "TEXT NOT NULL DEFAULT 'approved'"],
      ["difficulty", "TEXT NOT NULL DEFAULT 'medium'"],
      ["knowledge_points", "TEXT NOT NULL DEFAULT '[]'"],
      ["classroom_tips", "TEXT NOT NULL DEFAULT ''"],
      ["book", "TEXT NOT NULL DEFAULT ''"],
      ["chapter", "INTEGER NOT NULL DEFAULT 0"]
    ]},
    { table: 'announcements', additions: [
      ["seo_no", "INTEGER"],
      ["seo_slug", "TEXT NOT NULL DEFAULT ''"]
    ]},
    { table: 'questions', additions: [
      ["knowledge_points", "TEXT NOT NULL DEFAULT '[]'"]
    ]}
  ];
  plan.forEach(function (t) {
    const cols = db.prepare('PRAGMA table_info(' + t.table + ')').all().map(function (r) { return r.name; });
    t.additions.forEach(function (a) {
      if (cols.indexOf(a[0]) < 0) db.exec('ALTER TABLE ' + t.table + ' ADD COLUMN ' + a[0] + ' ' + a[1]);
    });
  });
}

// 角色矩阵升级：旧库的 users 角色约束只有 admin/teacher，需要重建以容纳 student。
function migrateUserRoles() {
  const row = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'").get();
  if (!row || row.sql.indexOf("'student'") >= 0) return;
  db.exec('PRAGMA foreign_keys=OFF');
  try {
    db.exec('BEGIN');
    db.exec(`
      CREATE TABLE users_new (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        username      TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        role          TEXT NOT NULL DEFAULT 'teacher'
                      CHECK (role IN ('admin','teacher','student')),
        display_name  TEXT NOT NULL DEFAULT '',
        status        TEXT NOT NULL DEFAULT 'active'
                      CHECK (status IN ('active','disabled')),
        created_at    TEXT NOT NULL,
        last_login_at TEXT
      );
      INSERT INTO users_new SELECT id,username,password_hash,role,display_name,status,created_at,last_login_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    db.exec('PRAGMA foreign_keys=ON');
  }
}

// 分类目录严格照用户提供的教材文件夹图片录入：一级为册次，二级为章。
// 结构：[名称, slug, 排序, 父级 slug]，父级 slug 为空表示一级册次。
const CATEGORY_SEEDS = [
  // 一级：6 个册次
  ['01必修第1册', 'book-bx1', 1, ''],
  ['02必修第2册', 'book-bx2', 2, ''],
  ['03必修第3册', 'book-bx3', 3, ''],
  ['04选择性必修1', 'book-xxbx1', 4, ''],
  ['05选择性必修2', 'book-xxbx2', 5, ''],
  ['06选择性必修3', 'book-xxbx3', 6, ''],
  // 二级：必修第1册
  ['第1章 运动的描述', 'bx1-ch1', 1, 'book-bx1'],
  ['第2章 匀变速直线运动的研究', 'bx1-ch2', 2, 'book-bx1'],
  ['第3章 相互作用—力', 'bx1-ch3', 3, 'book-bx1'],
  ['第4章 运动和力的关系', 'bx1-ch4', 4, 'book-bx1'],
  // 二级：必修第2册
  ['第5章 抛体运动', 'bx2-ch5', 1, 'book-bx2'],
  ['第6章 圆周运动', 'bx2-ch6', 2, 'book-bx2'],
  ['第7章 万有引力与宇宙航行', 'bx2-ch7', 3, 'book-bx2'],
  ['第8章 机械能守恒定律', 'bx2-ch8', 4, 'book-bx2'],
  // 二级：必修第3册
  ['第9章 静电场及其应用', 'bx3-ch9', 1, 'book-bx3'],
  ['第10章 静电场中的能量', 'bx3-ch10', 2, 'book-bx3'],
  ['第11章 电路及其应用', 'bx3-ch11', 3, 'book-bx3'],
  ['第12章 电能 能量守恒定律', 'bx3-ch12', 4, 'book-bx3'],
  ['第13章 电磁感应与电磁波初步', 'bx3-ch13', 5, 'book-bx3'],
  // 二级：选择性必修1
  ['第1章 动量守恒定律', 'xxbx1-ch1', 1, 'book-xxbx1'],
  ['第2章 机械振动', 'xxbx1-ch2', 2, 'book-xxbx1'],
  ['第3章 机械波', 'xxbx1-ch3', 3, 'book-xxbx1'],
  ['第4章 光', 'xxbx1-ch4', 4, 'book-xxbx1'],
  // 二级：选择性必修2
  ['第1章 安培力与洛伦兹力', 'xxbx2-ch1', 1, 'book-xxbx2'],
  ['第2章 电磁感应', 'xxbx2-ch2', 2, 'book-xxbx2'],
  ['第3章 交变电流', 'xxbx2-ch3', 3, 'book-xxbx2'],
  ['第4章 电磁振荡与电磁波', 'xxbx2-ch4', 4, 'book-xxbx2'],
  ['第5章 传感器', 'xxbx2-ch5', 5, 'book-xxbx2'],
  // 二级：选择性必修3
  ['第1章 分子动理论', 'xxbx3-ch1', 1, 'book-xxbx3'],
  ['第2章 气体、固体和液体', 'xxbx3-ch2', 2, 'book-xxbx3'],
  ['第3章 热力学定律', 'xxbx3-ch3', 3, 'book-xxbx3'],
  ['第4章 原子结构和波粒二象性', 'xxbx3-ch4', 4, 'book-xxbx3'],
  ['第5章 原子核', 'xxbx3-ch5', 5, 'book-xxbx3']
];

// 教材两级目录种子：仅在分类表为空时写入，避免重复初始化
function seedCategories() {
  const n = db.prepare('SELECT COUNT(*) AS c FROM categories').get().c;
  if (n > 0) return;
  const now = new Date().toISOString();
  const insert = db.prepare(
    'INSERT INTO categories (name, slug, description, sort_order, parent_id, created_at) VALUES (?,?,?,?,?,?)'
  );
  const idBySlug = {};
  db.exec('BEGIN');
  try {
    // 先插入册次，再插入章，保证 parent_id 可解析
    CATEGORY_SEEDS.forEach(function (s) {
      if (s[3]) return;
      const info = insert.run(s[0], s[1], '', s[2], null, now);
      idBySlug[s[1]] = Number(info.lastInsertRowid);
    });
    CATEGORY_SEEDS.forEach(function (s) {
      if (!s[3]) return;
      insert.run(s[0], s[1], '', s[2], idBySlug[s[3]], now);
    });
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

initSchema();

module.exports = db;
