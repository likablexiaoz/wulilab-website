'use strict';
const { ok, fail, ApiError, CODE, readJson, assert, validateContent } = require('./http');
const repo = require('./repository');
const config = require('./config');
const learningRouter = require('./learning-router');
const assetRouter = require('./asset-router');
const authRouter = require('./auth-router');
const courseRouter = require('./course-router');
const practiceRouter = require('./practice-router');
const announcementRouter = require('./announcement-router');
const questionDemoRouter = require('./question-demo-router');
const featureRouter = require('./feature-router');
const seoRouter = require('./seo-router');
const headteacherRouter = require('./headteacher-router');
const auth = require('./auth');
const assets = require('./assets');
const permissions = require('./permissions');
const protect = require('./protect');

// 判断接口是否需要鉴权：后台管理写操作 + 看板 + 用户管理；前台读取与学习数据开放
// 判断当前请求是否需要登录：写操作、后台统计与用户管理必须鉴权
function needsAuth(path, method) {
  if (path === '/api/stats' || path === '/api/dashboard' || path === '/api/dashboard/teaching' || path.startsWith('/api/users')) return true;
  if (path === '/api/indexnow') return true;
  // 班主任工作台个人工作区：读写都必须是登录用户，按账号隔离
  if (path.startsWith('/api/headteacher')) return true;
  // assets：上传与删除需鉴权，只读的 list 开放给前台发现入口
  if (path.startsWith('/api/assets') && !(path === '/api/assets/list' && method === 'GET')) return true;
  if (path === '/api/auth/me' || path === '/api/auth/profile') return true;
  // 内容与分类的写操作
  if ((path === '/api/contents' || path.startsWith('/api/contents/') ||
       path === '/api/categories' || path.startsWith('/api/categories/')) &&
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return true;
  // 题目与题目动画写入（读取开放给前台做题）
  if ((path.startsWith('/api/learning/questions') || path.startsWith('/api/learning/animations')) &&
      ['POST', 'PUT', 'DELETE'].includes(method)) return true;
  // 课程写操作需鉴权（GET 列表/详情开放给前台）
  if (path.startsWith('/api/courses') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return true;
  // 公告写操作需鉴权；公开 GET 仅返回已发布，草稿在路由内二次校验
  if (path.startsWith('/api/announcements') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) return true;
  // 题目演示管理写操作需鉴权；个人痕迹接口（收藏/笔记/观看）匿名开放
  if (path.startsWith('/api/question-demos') && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    if (!/^\/api\/question-demos\/\d+\/(favorite|notes|progress)(\/\d+)?$/.test(path)) return true;
  }
  // 教学闭环管理接口需登录；公开只读与匿名错题写入由 feature-router 自行放行
  if (path.startsWith('/api/review') || path.startsWith('/api/backups') ||
      path.startsWith('/api/prep') || path.startsWith('/api/assignments') ||
      path.startsWith('/api/class')) return true;
  if (path.startsWith('/api/demo-steps') && ['POST', 'PUT', 'DELETE'].includes(method)) return true;
  if (path.startsWith('/api/variations') && ['POST', 'PUT', 'DELETE'].includes(method)) return true;
  return false;
}

function extractUser(req) {
  const h = req.headers.authorization || '';
  if (h.indexOf('Bearer ') !== 0) return null;
  return auth.verifyToken(h.slice(7).trim());
}

function parseQuery(url) {
  const q = {};
  url.searchParams.forEach((v, k) => { q[k] = v; });
  return q;
}

function parseId(seg) {
  const id = Number(seg);
  assert(Number.isInteger(id) && id > 0, CODE.NOT_FOUND, '资源不存在');
  return id;
}

// 主 API 分发器：解析 URL 与用户，然后把请求交给具体子路由或仓储函数
async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = req.method;
  const q = parseQuery(url);

  try {
    // 解析令牌（不强制，开放接口允许匿名）
    req.user = extractUser(req);
    if (needsAuth(path, method)) {
      if (!req.user) throw new ApiError(CODE.UNAUTHORIZED, '未登录或令牌已失效');
      const permission = permissions.required(path, method);
      if (permission && !permissions.can(req.user.role, permission)) {
        throw new ApiError(CODE.FORBIDDEN, '当前角色无权执行此操作');
      }
    }

    // SEO：必应验证配置与 IndexNow 推送
    if (path.startsWith('/api/seo') || path === '/api/indexnow') {
      const handled = await seoRouter.handle(req, res, path, method);
      if (handled) return;
    }

    // 健康检查
    if (path === '/api/health' && method === 'GET') {
      return ok(res, { status: 'up', time: new Date().toISOString() });
    }

    // 内容保护：签发短时演示 / 源码访问票据
    if (path === '/api/shield/ticket' && method === 'GET') {
      return protect.issueTicket(req, res, q);
    }

    // 班主任工作台个人工作区（按登录用户隔离）
    if (path.startsWith('/api/headteacher')) {
      const handledHt = await headteacherRouter.handle(req, res, path, method);
      if (handledHt) return;
    }

    // 认证与用户管理接口
    if (path.startsWith('/api/auth') || path.startsWith('/api/users')) {
      const handled = await authRouter.handle(req, res, path, method);
      if (handled) return;
    }

    // 教学闭环扩展：统一搜索、邻接、分步讲解、错题、备课、审核、备份
    if (path === '/api/dashboard/teaching' || path.startsWith('/api/search') || path.startsWith('/api/demo-steps') ||
        path.startsWith('/api/variations') || path.startsWith('/api/chapter-map') ||
        path.startsWith('/api/review') || path.startsWith('/api/backups') ||
        path.startsWith('/api/prep') || path.startsWith('/api/assignments') || path.startsWith('/api/class') ||
        /^\/api\/contents\/\d+\/neighbors$/.test(path) ||
        path === '/api/learning/weekly') {
      const handled = await featureRouter.handle(req, res, path, method, q);
      if (handled) return;
    }

    // 统计概览
    if (path === '/api/stats' && method === 'GET') {
      return ok(res, repo.stats());
    }

    // 后台数据看板聚合
    if (path === '/api/dashboard' && method === 'GET') {
      return ok(res, repo.dashboard());
    }

    // ---------- 分类 ----------
    if (path === '/api/categories' && method === 'GET') {
      return ok(res, repo.listCategories());
    }
    if (path === '/api/categories' && method === 'POST') {
      const b = await readJson(req);
      assert(b.name && b.slug, CODE.VALIDATION, 'name 与 slug 必填');
      assert(!repo.listCategories().some((c) => c.name === b.name || c.slug === b.slug),
        CODE.CONFLICT, '分类名称或标识已存在');
      return ok(res, repo.createCategory(b), '分类已创建');
    }
    let m = path.match(/^\/api\/categories\/(\d+)$/);
    if (m && method === 'PUT') {
      const id = parseId(m[1]);
      assert(repo.getCategory(id), CODE.NOT_FOUND, '分类不存在');
      const b = await readJson(req);
      if (b.name !== undefined) assert(String(b.name).trim(), CODE.VALIDATION, '分类名称不能为空');
      if (b.slug !== undefined) assert(String(b.slug).trim(), CODE.VALIDATION, '分类标识不能为空');
      const dup = repo.listCategories().some(function (c) {
        return c.id !== id && ((b.name !== undefined && c.name === b.name) || (b.slug !== undefined && c.slug === b.slug));
      });
      assert(!dup, CODE.CONFLICT, '分类名称或标识已存在');
      return ok(res, repo.updateCategory(id, b), '分类已更新');
    }
    if (m && method === 'DELETE') {
      const removed = repo.deleteCategory(parseId(m[1]));
      assert(removed, CODE.NOT_FOUND, '分类不存在');
      return ok(res, null, '分类已删除');
    }

    // ---------- 内容 ----------
    if (path === '/api/contents' && method === 'GET') {
      const data = repo.listContents(q);
      const canSource = permissions.can(req.user && req.user.role, 'content:write');
      data.list = (data.list || []).map(function (c) { return protect.publicContent(c, canSource); });
      return ok(res, data);
    }
    if (path === '/api/contents' && method === 'POST') {
      const b = validateContent(await readJson(req), true);
      if (b.category_id) {
        assert(repo.getCategory(Number(b.category_id)), CODE.VALIDATION, '分类不存在', { category_id: '分类 ID 无效' });
      }
      return ok(res, repo.createContent(b), '内容已创建');
    }

    // 演示配置：GET/PUT /api/contents/:id/demo-config
    m = path.match(/^\/api\/contents\/(\d+)\/demo-config$/);
    if (m && method === 'GET') {
      const id = parseId(m[1]);
      assert(repo.getContent(id), CODE.NOT_FOUND, '内容不存在');
      const cfg = repo.getDemoConfig(id);
      assert(cfg, CODE.NOT_FOUND, '该内容没有关联的演示配置');
      return ok(res, cfg);
    }
    if (m && (method === 'PUT' || method === 'POST')) {
      const id = parseId(m[1]);
      assert(repo.getContent(id), CODE.NOT_FOUND, '内容不存在');
      const b = await readJson(req);
      assert(b && typeof b.demo_key === 'string' && b.demo_key.trim(),
        CODE.VALIDATION, 'demo_key 必填', { demo_key: '请输入演示标识，如 freefall' });
      ['params', 'presets', 'steps', 'formulas', 'metrics'].forEach(function (k) {
        assert(b[k] === undefined || Array.isArray(b[k]), CODE.VALIDATION, k + ' 必须是数组');
      });
      ['compare', 'exercise'].forEach(function (k) {
        assert(b[k] === undefined || (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k])),
          CODE.VALIDATION, k + ' 必须是对象');
      });
      if (b.duration !== undefined) {
        assert(Number.isFinite(Number(b.duration)) && Number(b.duration) > 0,
          CODE.VALIDATION, 'duration 必须是正数');
      }
      const data = Object.assign({}, b, { demo_key: b.demo_key.trim() });
      if (b.duration !== undefined) data.duration = Number(b.duration);
      return ok(res, repo.upsertDemoConfig(id, data), '演示配置已保存');
    }

    // 按 SEO 顺序编号读取演示（浏览器地址为 /demo/<no>-<slug>，内部仍用 id 交互）
    m = path.match(/^\/api\/contents\/by-seo\/(\d+)$/);
    if (m && method === 'GET') {
      const item = repo.getContentBySeoNo(parseId(m[1]));
      const canSource = permissions.can(req.user && req.user.role, 'content:write');
      assert(item && (item.status === 'published' || canSource), CODE.NOT_FOUND, '内容不存在');
      return ok(res, protect.publicContent(item, canSource));
    }

    m = path.match(/^\/api\/contents\/(\d+)$/);
    if (m) {
      const id = parseId(m[1]);
      if (method === 'GET') {
        const item = repo.getContent(id);
        assert(item, CODE.NOT_FOUND, '内容不存在');
        // 未发布内容仅对具备内容写权限的管理端可见，防止凭 ID 直接读取草稿
        if (item.status !== 'published' &&
            !permissions.can(req.user && req.user.role, 'content:write')) {
          throw new ApiError(CODE.NOT_FOUND, '内容不存在');
        }
        if (q.include === 'demoConfig') {
          item.demo_config = repo.getDemoConfig(id);
        }
        const canSource = permissions.can(req.user && req.user.role, 'content:write');
        return ok(res, protect.publicContent(item, canSource));
      }
      if (method === 'PUT') {
        assert(repo.getContent(id), CODE.NOT_FOUND, '内容不存在');
        const b = validateContent(await readJson(req), false);
        if (b.category_id) {
          assert(repo.getCategory(Number(b.category_id)), CODE.VALIDATION, '分类不存在', { category_id: '分类 ID 无效' });
        }
        return ok(res, repo.updateContent(id, b), '内容已更新');
      }
      if (method === 'DELETE') {
        const removed = repo.deleteContent(id);
        assert(removed, CODE.NOT_FOUND, '内容不存在');
        // 级联清理上传的资源目录，避免磁盘残留
        try { assets.removeAssets(id); } catch (_) { /* 清理失败不影响主流程 */ }
        return ok(res, null, '内容已删除');
      }
    }

    // 状态发布：PATCH /api/contents/:id/status
    m = path.match(/^\/api\/contents\/(\d+)\/status$/);
    if (m && method === 'PATCH') {
      const id = parseId(m[1]);
      assert(repo.getContent(id), CODE.NOT_FOUND, '内容不存在');
      const b = await readJson(req);
      assert(config.statuses.includes(b.status), CODE.VALIDATION, '状态值不合法');
      return ok(res, repo.setContentStatus(id, b.status), '状态已更新');
    }

    // 题目演示动画库：公开只读 + 个人痕迹 + 管理端 CRUD
    if (path.startsWith('/api/question-demos')) {
      const handled = await questionDemoRouter.handle(req, res, path, method, q);
      if (handled) return;
    }

    // 教学公告（公开只读 + 管理端 CRUD）
    if (path.startsWith('/api/announcements')) {
      const handled = await announcementRouter.handle(req, res, path, method, q);
      if (handled) return;
    }

    // 课程接口（教学增强）
    if (path.startsWith('/api/courses')) {
      const handled = await courseRouter.handle(req, res, path, method, url);
      if (handled) return;
    }

    // 练习会话接口
    if (path.startsWith('/api/practice/')) {
      const handled = await practiceRouter.handle(req, res, path, method, q);
      if (handled) return;
    }

    // 学习数据接口（阶段 2）：委托给独立路由模块
    if (path.startsWith('/api/learning/')) {
      const handled = await learningRouter.handle(req, res, path, method, q);
      if (handled) return;
    }

    // 动画资源上传接口（双通道方案）
    if (path.startsWith('/api/assets')) {
      const handled = await assetRouter.handle(req, res, path, method);
      if (handled) return;
    }

    throw new ApiError(CODE.NOT_FOUND, '接口不存在：' + method + ' ' + path);
  } catch (e) {
    return fail(res, e);
  }
}

module.exports = { handle };
