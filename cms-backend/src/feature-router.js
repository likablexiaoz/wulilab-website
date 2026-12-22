'use strict';
/*
 * feature-router.js — 教学闭环扩展接口
 * 公开只读 + 学习痕迹匿名写入；教学管理写入需要 teacher/admin。
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { ok, readJson, assert, CODE, ApiError } = require('./http');
const db = require('./db');
const repo = require('./feature-repo');

function done(res, data, message) { ok(res, data, message); return true; }
function needUser(req, roles) {
  if (!req.user) throw new ApiError(CODE.UNAUTHORIZED, '请先登录');
  if (roles && roles.indexOf(req.user.role) < 0) throw new ApiError(CODE.FORBIDDEN, '当前角色无权操作');
}
function parseId(v) { return Number(v); }

async function handle(req, res, pathname, method, q) {
  // 教学运营看板：教师/管理员可读
  if (pathname === '/api/dashboard/teaching' && method === 'GET') {
    needUser(req, ['admin', 'teacher']);
    return done(res, repo.teachingDashboard());
  }

  // ---------- 公开只读 ----------
  if (pathname === '/api/search' && method === 'GET') {
    if (!q.q) return done(res, { keyword: '', contents: [], questions: [], courses: [], categories: [], total: 0 });
    return done(res, repo.unifiedSearch(q.q, q.limit));
  }
  let m = pathname.match(/^\/api\/contents\/(\d+)\/neighbors$/);
  if (m && method === 'GET') {
    const data = repo.contentNeighbors(Number(m[1]));
    assert(data, CODE.NOT_FOUND, '演示不存在');
    return done(res, data);
  }
  if (pathname === '/api/demo-steps' && method === 'GET') {
    assert(q.content_id, CODE.VALIDATION, 'content_id 必填');
    return done(res, repo.listSteps(Number(q.content_id)));
  }
  if (pathname === '/api/variations' && method === 'GET') {
    return done(res, repo.listVariations({ question_id: q.question_id, content_id: q.content_id }));
  }
  if (pathname === '/api/chapter-map' && method === 'GET') {
    return done(res, { book: q.book || '', chapters: repo.chapterMap(q.book || '') });
  }
  if (pathname === '/api/learning/weekly' && method === 'GET') {
    return done(res, repo.weeklyReport(q.visitor_id, q.user_id || (req.user && req.user.uid)));
  }
  // ---------- 分步讲解与变式训练写入 ----------
  if (pathname === '/api/demo-steps' && method === 'POST') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req);
    assert(b.content_id, CODE.VALIDATION, 'content_id 必填');
    assert(Array.isArray(b.steps), CODE.VALIDATION, 'steps 必须是数组');
    return done(res, repo.replaceSteps(Number(b.content_id), b.steps), '分步讲解已保存');
  }
  if (pathname === '/api/variations' && method === 'POST') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req);
    assert(b.stem, CODE.VALIDATION, '题干必填');
    return done(res, repo.saveVariation(b), '变式训练已保存');
  }
  m = pathname.match(/^\/api\/variations\/(\d+)$/);
  if (m && method === 'PUT') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req);
    b.id = Number(m[1]);
    return done(res, repo.saveVariation(b), '变式训练已更新');
  }
  if (m && method === 'DELETE') {
    needUser(req, ['admin', 'teacher']);
    assert(repo.deleteVariation(Number(m[1])), CODE.NOT_FOUND, '变式训练不存在');
    return done(res, null, '已删除');
  }

  // ---------- 内容审核流 ----------
  if (pathname === '/api/review' && method === 'GET') {
    needUser(req, ['admin']);
    return done(res, repo.reviewQueue());
  }
  m = pathname.match(/^\/api\/review\/(\d+)\/(approve|reject|submit)$/);
  if (m && method === 'POST') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req).catch(function () { return {}; });
    const r = repo.reviewContent(Number(m[1]), m[2], b.note || '', req.user.uid);
    assert(r, CODE.NOT_FOUND, '内容不存在');
    return done(res, r, '审核状态已更新');
  }
  m = pathname.match(/^\/api\/review\/(\d+)\/history$/);
  if (m && method === 'GET') {
    needUser(req, ['admin', 'teacher']);
    return done(res, repo.reviewHistory(Number(m[1])));
  }

  // ---------- 备份 ----------
  if (pathname === '/api/backups' && method === 'GET') {
    needUser(req, ['admin']);
    return done(res, db.prepare('SELECT * FROM backups ORDER BY id DESC LIMIT 50').all());
  }
  if (pathname === '/api/backups' && method === 'POST') {
    needUser(req, ['admin']);
    const root = path.join(__dirname, '..', '..');
    const dir = path.join(root, 'cms-backend', 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    let filename = 'backup-' + stamp + '.zip';
    const target = path.join(dir, filename);
    try {
      execFileSync('zip', ['-rq', target, 'cms-backend/data', 'web/assets'], { cwd: root, stdio: 'ignore' });
    } catch (e) {
      filename = 'backup-' + stamp + '.tar.gz';
      execFileSync('tar', ['-czf', path.join(dir, filename), 'cms-backend/data', 'web/assets'],
        { cwd: root, stdio: 'ignore' });
    }
    const size = fs.statSync(path.join(dir, filename)).size;
    db.prepare('INSERT INTO backups (filename,size,created_at,created_by) VALUES (?,?,?,?)')
      .run(filename, size, new Date().toISOString(), req.user.uid);
    return done(res, { filename: filename, size: size }, '备份已创建');
  }
  m = pathname.match(/^\/api\/backups\/(\d+)\/download$/);
  if (m && method === 'GET') {
    needUser(req, ['admin']);
    const row = db.prepare('SELECT * FROM backups WHERE id=?').get(Number(m[1]));
    assert(row, CODE.NOT_FOUND, '备份不存在');
    const file = path.join(__dirname, '..', 'backups', row.filename);
    assert(fs.existsSync(file), CODE.NOT_FOUND, '备份文件不存在');
    res.writeHead(200, {
      'Content-Type': row.filename.endsWith('.zip') ? 'application/zip' : 'application/gzip',
      'Content-Disposition': 'attachment; filename="' + row.filename + '"'
    });
    fs.createReadStream(file).pipe(res);
    return true;
  }

  // ---------- 教师备课夹 ----------
  if (pathname === '/api/prep/folders' && method === 'GET') {
    needUser(req, ['admin', 'teacher']);
    return done(res, repo.listFolders(req.user.uid));
  }
  if (pathname === '/api/prep/folders' && method === 'POST') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req);
    assert(b.title, CODE.VALIDATION, '备课夹标题必填');
    return done(res, repo.createFolder(req.user.uid, b), '备课夹已创建');
  }
  m = pathname.match(/^\/api\/prep\/folders\/(\d+)$/);
  if (m && method === 'PUT') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req);
    return done(res, repo.updateFolder(req.user.uid, Number(m[1]), b), '备课夹已更新');
  }
  if (m && method === 'DELETE') {
    needUser(req, ['admin', 'teacher']);
    assert(repo.deleteFolder(req.user.uid, Number(m[1])), CODE.NOT_FOUND, '备课夹不存在');
    return done(res, null, '备课夹已删除');
  }
  if (pathname === '/api/prep/items' && method === 'GET') {
    needUser(req, ['admin', 'teacher']);
    assert(q.folder_id, CODE.VALIDATION, 'folder_id 必填');
    return done(res, repo.listItems(Number(q.folder_id)));
  }
  if (pathname === '/api/prep/items' && method === 'POST') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req);
    assert(b.folder_id, CODE.VALIDATION, 'folder_id 必填');
    assert(b.content_id || b.question_id, CODE.VALIDATION, '请选择演示或题目');
    const item = repo.addItem(req.user.uid, b);
    assert(item, CODE.NOT_FOUND, '备课夹不存在');
    return done(res, item, '已加入备课夹');
  }
  m = pathname.match(/^\/api\/prep\/items\/(\d+)$/);
  if (m && method === 'DELETE') {
    needUser(req, ['admin', 'teacher']);
    assert(repo.deleteItem(req.user.uid, Number(m[1])), CODE.NOT_FOUND, '条目不存在');
    return done(res, null, '已移除');
  }

  // ---------- 作业与课堂任务 ----------
  if (pathname === '/api/assignments' && method === 'GET') {
    needUser(req, ['admin', 'teacher']);
    return done(res, repo.listAssignments(req.user.uid));
  }
  if (pathname === '/api/assignments' && method === 'POST') {
    needUser(req, ['admin', 'teacher']);
    const b = await readJson(req);
    assert(b.title, CODE.VALIDATION, '任务标题必填');
    return done(res, repo.saveAssignment(req.user.uid, b), '任务已保存');
  }
  m = pathname.match(/^\/api\/assignments\/(\d+)$/);
  if (m && method === 'DELETE') {
    needUser(req, ['admin', 'teacher']);
    assert(repo.deleteAssignment(req.user.uid, Number(m[1])), CODE.NOT_FOUND, '任务不存在');
    return done(res, null, '任务已删除');
  }

  // ---------- 班主任工作台 ----------
  if (pathname.startsWith('/api/class/')) {
    needUser(req, ['admin', 'teacher']);
    const uid = req.user.uid;
    if (pathname === '/api/class/summary' && method === 'GET') return done(res, repo.classSummary(uid));
    if (pathname === '/api/class/samples' && method === 'POST') return done(res, repo.seedClassSamples(uid), '示例数据已载入');
    if (pathname === '/api/class/samples' && method === 'DELETE') return done(res, repo.clearClassSamples(uid), '示例数据已清除');
    if (pathname === '/api/class/students' && method === 'GET') return done(res, repo.listStudents(uid));
    if (pathname === '/api/class/students' && method === 'POST') {
      const b = await readJson(req);
      const s = repo.ensureStudent(uid, b.name, b.student_no, false);
      assert(s, CODE.VALIDATION, '姓名不能为空');
      return done(res, s, '学生已添加');
    }
    let sm = pathname.match(/^\/api\/class\/students\/(.+)$/);
    if (sm && method === 'DELETE') {
      const name = decodeURIComponent(sm[1]);
      assert(repo.deleteStudent(uid, name), CODE.NOT_FOUND, '学生不存在');
      return done(res, null, '学生及关联记录已删除');
    }
    if (pathname === '/api/class/discipline' && method === 'GET') return done(res, repo.listDiscipline(uid));
    if (pathname === '/api/class/discipline' && method === 'POST') {
      const b = await readJson(req);
      const r = repo.saveDiscipline(uid, b);
      assert(r, CODE.VALIDATION, '学生姓名不能为空');
      return done(res, r, '违纪记录已保存');
    }
    m = pathname.match(/^\/api\/class\/discipline\/(\d+)$/);
    if (m && method === 'PUT') {
      const b = await readJson(req); b.id = Number(m[1]);
      return done(res, repo.saveDiscipline(uid, b), '违纪记录已更新');
    }
    if (m && method === 'DELETE') {
      assert(repo.deleteDiscipline(uid, Number(m[1])), CODE.NOT_FOUND, '记录不存在');
      return done(res, null, '已删除');
    }
    if (pathname === '/api/class/leave' && method === 'GET') return done(res, repo.listLeave(uid));
    if (pathname === '/api/class/leave' && method === 'POST') {
      const b = await readJson(req);
      assert(b.start_at && b.end_at, CODE.VALIDATION, '请假起止日期必填');
      const r = repo.saveLeave(uid, b);
      assert(r, CODE.VALIDATION, '学生姓名不能为空');
      return done(res, r, '请假记录已保存');
    }
    m = pathname.match(/^\/api\/class\/leave\/(\d+)$/);
    if (m && method === 'PUT') {
      const b = await readJson(req); b.id = Number(m[1]);
      return done(res, repo.saveLeave(uid, b), '请假记录已更新');
    }
    if (m && method === 'DELETE') {
      assert(repo.deleteLeave(uid, Number(m[1])), CODE.NOT_FOUND, '记录不存在');
      return done(res, null, '已删除');
    }
    if (pathname === '/api/class/import' && method === 'POST') {
      const b = await readJson(req);
      let n = 0;
      (b.students || []).forEach(function (s) { if (repo.ensureStudent(uid, s.name, s.student_no, false)) n++; });
      (b.discipline || []).forEach(function (r) { if (repo.saveDiscipline(uid, r)) n++; });
      (b.leave || []).forEach(function (r) { if (repo.saveLeave(uid, r)) n++; });
      return done(res, { imported: n }, '备份已导入');
    }
  }

  return false;
}

module.exports = { handle };
