# 后台内容管理模块 — 设计与接口文档

> 前后端分离架构：本服务同时托管前台站点 `web/`、管理端 `admin/`、引擎演示 `physics-demo/` 与全部 API。
> 运行：`node server.js`（Node.js 22+，零外部依赖），默认监听 `127.0.0.1:8787`；部署时由反向代理映射到域名，前端一律使用同源相对路径调用接口。

---

## 一、数据库选型及理由

**选择：SQLite（通过 Node 22 内置的 `node:sqlite` 驱动）**

| 维度 | 理由 |
|---|---|
| 部署成本 | 单文件数据库，无需安装/配置独立服务，克隆后直接运行，便于开发、演示与本地验证 |
| 依赖 | Node 22 内置驱动，零 npm 依赖，避免环境差异与版本冲突 |
| 能力匹配 | 内容管理是典型的读多写少场景，SQLite 的读性能与事务（ACID）完全够用；WAL 模式支持读写并发 |
| 标准兼容 | 使用标准 SQL，通过 repository 层隔离，后续迁移 PostgreSQL/MySQL 只需替换数据访问层，业务代码零改动 |
| 扩展路径 | 数据量或并发上升时，可平滑迁移到 PostgreSQL（保留相同表结构与接口），或在前面加 Redis 缓存层 |

**何时该换库**：需要多实例写、远程分布式、全文检索（中文分词）、千万级数据量时，迁移 PostgreSQL + 全文索引。当前规模无需。

---

## 二、数据表设计

### 2.1 分类表 `categories`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK, AUTOINCREMENT | 分类 ID |
| name | TEXT | NOT NULL, UNIQUE | 分类名称 |
| slug | TEXT | NOT NULL, UNIQUE | 路由标识 |
| description | TEXT | DEFAULT '' | 描述 |
| sort_order | INTEGER | DEFAULT 0 | 排序值（升序） |
| created_at | TEXT | NOT NULL | 创建时间 ISO 8601 |

### 2.2 内容主表 `contents`

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK, AUTOINCREMENT | 内容 ID |
| title | TEXT | NOT NULL, ≤200 | **标题** |
| body | TEXT | DEFAULT '' | **正文** |
| summary | TEXT | DEFAULT '' | 摘要 |
| category_id | INTEGER | FK → categories.id ON DELETE SET NULL | **分类** |
| status | TEXT | CHECK(draft/published/archived), DEFAULT draft | **状态** |
| published_at | TEXT | NULL | **发布时间**，发布时自动写入 |
| author | TEXT | DEFAULT '' | 作者 |
| cover | TEXT | DEFAULT '' | 封面 URL |
| tags | TEXT | DEFAULT '[]' | 标签（JSON 数组字符串） |
| created_at | TEXT | NOT NULL | 创建时间 |
| updated_at | TEXT | NOT NULL | 更新时间 |

### 2.3 索引
- `idx_contents_status`、`idx_contents_category`、`idx_contents_published`、`idx_contents_title`：支撑状态/分类/时间筛选与标题检索。
- 外键 `ON DELETE SET NULL`：删除分类不会丢失内容，仅置空分类归属。

### 2.4 演示配置表 `demo_configs`（领域扩展）

与内容一对一关联，存物理演示的结构化配置，使 `contents` 主表保持通用（新增其他内容类型不受影响）。

| 字段 | 类型 | 约束 | 说明 |
|---|---|---|---|
| id | INTEGER | PK | 主键 |
| content_id | INTEGER | UNIQUE, FK → contents.id ON DELETE CASCADE | 关联内容，删除内容级联删除配置 |
| demo_key | TEXT | NOT NULL | 演示标识（如 freefall） |
| params / presets / steps / formulas | TEXT | JSON 数组 | 参数 schema / 预设 / 分步讲解 / 公式 |
| compare | TEXT | JSON 对象 | 现象对比配置（含两组参数与指标） |
| duration | INTEGER | DEFAULT 10 | 时间轴长度（秒） |
| updated_at | TEXT | NOT NULL | 更新时间 |

接口返回时上述 JSON 字段自动解析为数组/对象（见接口 12）。

### 2.5 状态流转
```
draft（草稿） --发布--> published（已发布） --归档--> archived（已归档）
   ↑                      |                        |
   +------ 撤回 -----------+-------- 恢复 -----------+
```
发布时若 `published_at` 为空则自动填充当前时间；撤回/归档时清空该字段。

---

## 三、后端接口清单

Base URL：`http://127.0.0.1:8787`

| # | 方法 | 路径 | 说明 |
|---|---|---|---|
| 1 | GET | `/api/health` | 健康检查 |
| 2 | GET | `/api/stats` | 内容状态统计概览 |
| 3 | GET | `/api/categories` | 分类列表 |
| 4 | POST | `/api/categories` | 新增分类 |
| 5 | PUT | `/api/categories/:id` | 编辑分类（名称/标识/描述/排序） |
| 5a | DELETE | `/api/categories/:id` | 删除分类（其下内容变为未分类） |
| 6 | GET | `/api/contents` | 内容列表（分页/筛选/排序） |
| 7 | GET | `/api/contents/:id` | 内容详情 |
| 8 | POST | `/api/contents` | 新增内容 |
| 9 | PUT | `/api/contents/:id` | 编辑内容（全量字段） |
| 10 | PATCH | `/api/contents/:id/status` | 状态发布/撤回/归档 |
| 11 | DELETE | `/api/contents/:id` | 删除内容 |
| 12 | GET | `/api/contents/:id/demo-config` | 查看关联的演示配置（结构化） |
| 12a | PUT | `/api/contents/:id/demo-config` | 新增/更新演示配置（教师可在管理端编辑 JSON） |
| 13 | POST | `/api/auth/login` | 管理员登录，返回 Bearer Token |
| 14 | GET | `/api/auth/me` | 当前登录用户 |
| 15 | GET/POST | `/api/users` | 用户列表 / 新建用户（仅 admin） |
| 16 | DELETE | `/api/users/:id` | 删除用户（仅 admin） |
| 17 | GET | `/api/dashboard` | 后台看板聚合数据 |
| 18 | POST | `/api/assets/upload` | 上传 ZIP 动画包（base64） |
| 19 | GET | `/api/assets/list?content_id=` | 列出资源包内文件（供入口自动发现） |
| 20 | DELETE | `/api/assets?content_id=` | 清除资源包 |
| 21 | GET/PUT | `/api/learning/progress` | 学习进度（按 visitor_id） |
| 22 | GET/POST/DELETE | `/api/learning/favorites` | 收藏 |
| 23 | GET/POST/PUT/DELETE | `/api/learning/notes` | 笔记 |
| 24 | GET/POST | `/api/learning/questions` | 题目列表 / 新增 |
| 25 | GET/PUT/DELETE | `/api/learning/questions/:id` | 题目详情 / 编辑 / 删除 |
| 26 | GET/POST | `/api/learning/answers` | 答题记录 / 提交作答 |
| 27 | GET | `/api/learning/mistakes` | 错题本（含已攻克标记） |
| 28 | GET | `/api/learning/summary` | 学习汇总统计 |
| 29 | GET/POST | `/api/courses` | 课程列表 / 新建课程 |
| 30 | GET/PUT/DELETE | `/api/courses/:id` | 课程详情 / 编辑 / 删除 |
| 31 | GET/PUT | `/api/courses/:id/items` | 章节编排 |
| 32 | GET | `/api/courses/:id/progress?visitor_id=` | 课程学习进度 |

> 详情接口 `GET /api/contents/:id?include=demoConfig` 可在内容对象中一并带回 `demo_config` 字段。
> 除 `/api/health`、内容与课程/题目/学习数据的读取接口外，写操作与 `/api/dashboard`、`/api/users` 需要 `Authorization: Bearer <token>`。

### 6. 列表查询参数（GET `/api/contents`）

| 参数 | 类型 | 默认 | 说明 |
|---|---|---|---|
| page | int | 1 | 页码 |
| pageSize | int | 10 | 每页条数，最大 100 |
| keyword | string | - | 标题或正文模糊匹配 |
| status | string | - | draft/published/archived |
| category_id | int | - | 分类筛选 |
| sort | string | created_at | created_at/published_at/title/id |
| order | string | desc | asc/desc |

---

## 四、请求与响应字段约定

### 4.1 统一响应信封
所有接口 HTTP 状态码与业务码双重表达，响应体结构固定：
```json
{
  "code": 0,
  "message": "ok",
  "data": { },
  "timestamp": "2026-11-18T07:00:00.000Z"
}
```
- `code = 0` 成功；非 0 为错误，此时 `data` 可能携带字段级错误。
- 分页接口的 `data` 为 `{ list: [], pagination: {} }`。

### 4.2 新增内容（POST `/api/contents`）
请求体：
```json
{
  "title": "牛顿第二定律",
  "body": "正文 Markdown/HTML 文本",
  "summary": "摘要",
  "category_id": 1,
  "status": "draft",
  "published_at": null,
  "author": "张三",
  "cover": "",
  "tags": ["力学", "动力学"]
}
```
必填：`title`、`body`；`status` 默认 `draft`。响应 `data` 为完整内容对象（见 4.5）。

### 4.3 编辑内容（PUT `/api/contents/:id`）
请求体为需修改的字段（未传字段保持原值），字段约束同新增。响应 `data` 为更新后的完整对象。

### 4.4 状态发布（PATCH `/api/contents/:id/status`）
```json
{ "status": "published" }
```

### 4.5 内容对象（data）
```json
{
  "id": 1,
  "title": "牛顿第二定律",
  "body": "……",
  "summary": "……",
  "category_id": 1,
  "category_name": "必修·第一册·第二章 匀变速直线运动的研究·第4节 自由落体运动",
  "status": "published",
  "published_at": "2026-11-18T07:00:00.000Z",
  "author": "张三",
  "cover": "",
  "tags": ["力学", "动力学"],
  "created_at": "2026-11-18T06:00:00.000Z",
  "updated_at": "2026-11-18T07:00:00.000Z"
}
```

### 4.6 错误响应示例
```json
{
  "code": 1002,
  "message": "字段校验失败",
  "data": { "title": "标题不能为空" },
  "timestamp": "..."
}
```

### 4.7 错误码表

| code | HTTP | 含义 |
|---|---|---|
| 0 | 200/204 | 成功 |
| 1001 | 400 | 请求格式错误（非 JSON、过大） |
| 1002 | 422 | 字段校验失败 |
| 2001 | 404 | 资源/接口不存在 |
| 2002 | 409 | 冲突（如分类重名） |
| 5001 | 500 | 服务器内部错误 |

---

## 五、前后端交互方式

1. **协议**：HTTP/1.1 + JSON，RESTful 风格，资源用名词复数，动作用 HTTP 方法表达。
2. **跨域**：后端统一返回 `Access-Control-Allow-Origin: *` 并支持 OPTIONS 预检，前端可独立部署在任意域名/端口。
3. **鉴权**：写操作需携带 `Authorization: Bearer <token>`；令牌由 `/api/auth/login` 签发（HMAC-SHA256，24 小时有效），账号停用后令牌立即失效。前台读取与学习数据写入基于 `visitor_id` 开放。
4. **分页与筛选**：查询参数通过 URL query 传递；响应 `pagination` 提供 `page/pageSize/total/totalPages` 供前端分页控件渲染。
5. **错误消费**：前端先判断 HTTP 状态，再读 `code`；`code=1002` 时将 `data` 的字段错误映射到表单项。
6. **前端目录**：站点前台与后台管理由同一服务托管，也可单独部署：
   - `admin/` 管理端，负责内容、题目、课程、统计与登录；
   - `web/` 前台展示端，读取 `status=published` 的内容，并写入学习数据；
   - `physics-demo/` 引擎演示，默认同源调用 API，可用 `window.CMS_API_BASE` 覆盖。
7. **扩展约定**：所有接口保持向后兼容；新增字段一律可选并设默认值；列表新增筛选参数不影响老客户端。

---

## 六、目录结构与维护

```
cms-backend/
  server.js                 启动入口
  src/
    config.js               配置（端口/DB/分页/状态枚举）
    db.js                   数据库连接、建表、索引、种子数据
    repository.js           数据访问层（全部 SQL 集中于此）
    http.js                 响应封装、错误码、字段校验
    router.js               路由与控制器
  data/cms.db               SQLite 数据文件（运行时生成）
  admin/                     管理端界面（由后端静态托管于 /admin）
    index.html / style.css / app.js
  scripts/import-demos.js    演示配置落库脚本（幂等）
  docs/API.md                本文档
  test/api.test.js           端到端接口测试
```

**演示配置落库**：`node scripts/import-demos.js` 会把 `physics-demo/js/demos.js` 中的演示配置导入为一条已发布的 contents 记录 + 一条 demo_configs 配置；按 `demo_key` 幂等，可重复运行。落库后在管理端可见，前台可按 `status=published` 读取并用 demo-config 接口驱动动画。

**管理端界面**：访问 `http://127.0.0.1:8787/admin`，提供内容列表（分页/筛选）、新增、编辑、详情、删除、状态发布，并在编辑抽屉中展示已关联演示配置的结构化内容。纯前端零依赖，通过本文档的 REST API 与后端交互。

**维护要点**：业务规则集中在 repository + router；换数据库只改 `db.js` 与 `repository.js`；新增字段需同步 `db.js` 建表、`repository.js` 的 `FIELDS`、`http.js` 校验与本文档。

---

## 七、学习数据接口（阶段 2）

前台以匿名 `visitor_id` 标识用户，无需登录。`visitor_id` 由前端 `web/js/visitor.js` 本地生成并持久化；GET 请求通过查询参数传递，写请求在请求体或查询参数中传递（均必填）。后续接入登录体系时只需替换前端的标识来源。

### 7.1 数据表

| 表 | 说明 | 关键约束 |
|---|---|---|
| progress | 学习进度 | `(visitor_id, content_id)` 唯一；上报即 upsert，`time_spent` 累加；状态 in_progress/completed |
| favorites | 收藏 | `(visitor_id, content_id)` 唯一，重复收藏返回 `duplicated: true` |
| notes | 笔记 | 一条笔记归属一个访客与内容，可多条 |
| questions | 题目 | 关联 content_id，single/multiple，options/answer 为 JSON 数组；本阶段只读 |
| answers | 答题记录 | 记录每次尝试，correct 由提交选项与标准答案比对得出 |

### 7.2 接口清单

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/learning/summary?visitor_id=` | 学习汇总（已学/收藏/笔记/答题数） |
| GET | `/api/learning/progress?visitor_id=[&content_id=]` | 进度查询（全部或指定内容） |
| PUT | `/api/learning/progress` | 进度上报（upsert） |
| GET | `/api/learning/favorites?visitor_id=` | 收藏列表 |
| POST | `/api/learning/favorites` | 新增收藏 |
| DELETE | `/api/learning/favorites?visitor_id=&content_id=` | 取消收藏 |
| GET | `/api/learning/notes?visitor_id=[&content_id=]` | 笔记列表 |
| POST | `/api/learning/notes` | 新增笔记 |
| GET/PUT/DELETE | `/api/learning/notes/:id?visitor_id=` | 笔记详情/编辑/删除（仅本人） |
| GET | `/api/learning/questions?[content_id=]` | 题目查询（只读） |
| GET | `/api/learning/answers?visitor_id=[&content_id=]` | 答题记录 |
| POST | `/api/learning/answers` | 提交答案（返回 correct、answer、explanation） |

### 7.3 请求/响应示例

进度上报：
```json
// POST/PUT /api/learning/progress
{ "visitor_id": "v-abc", "content_id": 2, "status": "completed", "last_pos": 8, "time_spent": 30 }
```
提交答案：
```json
// POST /api/learning/answers
{ "visitor_id": "v-abc", "question_id": 1, "choice": ["同时"] }
// 响应 data：{ correct: true, answer: ["同时"], explanation: "..." }
```

### 7.4 前端接线
- `web/js/visitor.js`：生成并持久化 visitor_id（支持 `?vid=` 覆盖便于调试），封装 `Visitor.api()`。
- 学习中心 `profile.html`：统计位读 `/api/learning/summary` 与 `/api/learning/progress`。
- 首页 `index.html`：「继续学习」读 `/api/learning/progress`。

### 7.5 目录补充
```
src/learning-repo.js    学习数据访问层（全部 SQL）
src/learning-router.js  学习数据路由（独立模块，由 router.js 委托）
test/learning.test.js   学习数据端到端测试（22 项）
```

---

## 八、讲解与练习（阶段 3）

### 8.1 题目写入接口（阶段 2 的题库升级为可写）

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/learning/questions` | 新增题目 |
| GET | `/api/learning/questions/[?content_id=]` | 题目查询（原有） |
| GET/PUT/DELETE | `/api/learning/questions/:id` | 题目详情/编辑/删除 |

新增题目请求体：
```json
{
  "content_id": 2,
  "type": "single",
  "stem": "真空中铁球与羽毛谁先落地？",
  "options": ["铁球", "羽毛", "同时"],
  "answer": [2],
  "explanation": "真空无阻力，加速度与质量无关",
  "sort_order": 1
}
```
**答案约定**：`answer` 为**选项下标数字数组**（从 0 开始），单选题仅一个、多选题可多个。提交答案 `choice` 必须是数组（数字或数字字符串均可），判分时规范化为数字后比较，选项顺序无关。

校验规则：题干非空、选项≥2、答案≥1 且下标在范围内、单选只能一个答案；`type` 未传默认为 `single`，但单选校验按规范化后的类型执行。

### 8.2 种子题目
`node scripts/import-questions.js` 原为「自由落体与空气阻力」导入 4 道题（3 单选 + 1 多选），按 `(content_id, stem)` 幂等。该内容已按用户要求移除，脚本现在检测到目标不存在时直接跳过。

### 8.3 前端页面
- 讲解与练习页 `web/learn.html`（逻辑在 `js/learn-app.js`）：读 `demo-config.steps` 做分步讲解，读题目列表作答，提交到 answers 接口并即时显示对错与解析，支持单选/多选、答题进度统计。
- 管理端题库 `admin/questions.html`：按内容列题，新增/编辑/删除题目（题型、排序、题干、选项、答案、解析）。

### 8.4 测试
`node test/questions.test.js`（15 项）：种子题目、题目增删改查、判分、数字字符串兼容、各类校验分支。连同阶段 1/2 共 57 项端到端测试。

---

## 九、动画资源双通道上传

### 9.1 渲染模式
`contents.render_mode` 三值：`config`（物理引擎驱动，默认）/ `html`（单文件 HTML 代码）/ `package`（ZIP 文件包）。另含 `html_code`、`asset_dir`、`entry_file` 字段。既有记录默认 `config`，向后兼容。

### 9.2 接口

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/assets/upload` | body `{content_id, zip_base64}`，解压到隔离目录并写库，返回入口候选与预览地址 |
| GET | `/api/assets/list?content_id=` | 列出已解压文件 |
| DELETE | `/api/assets?content_id=` | 删除资产并重置为 config 模式 |

HTML 模式直接复用 `PUT /api/contents/:id` 传 `render_mode:'html'` 与 `html_code` 即可。上传接口用大 body 读取（上限随 ZIP 配置），不受普通接口 2MB 限制。

### 9.3 文件包约定与限制
- 上传 ZIP 的 base64（支持 `data:...;base64,` 前缀）；解压用 Node 内置 zlib，**零第三方依赖**。
- 入口页优先取 `index.html`，否则取包内第一个 HTML；保存后可用 `PUT /api/contents/:id` 改 `entry_file`。
- 资源经 `/assets/<asset_dir>/<path>` 提供，独立路径，不落到站点根。
- 限制：ZIP ≤12MB、解压后总量 ≤30MB、单文件 ≤8MB、文件数 ≤200。
- 扩展名白名单：html/htm/css/js/json/svg/png/jpg/jpeg/gif/webp/woff/woff2/ttf/ico。

### 9.4 安全
- ZipSlip 防护：拒绝 `..`、绝对路径、反斜杠绕过；写入路径二次校验。
- 先解压到临时目录，全部成功再原子替换，避免半包残留。
- 前台统一渲染器 `web/js/demo-render.js` 按模式分派，第三方动画一律在 `iframe sandbox="allow-scripts allow-forms allow-modals"` 中运行，不给同源权限，阻断访问主站数据。
- 适用可信来源（教师上传）；若开放给用户上传需追加服务端内容扫描。

### 9.5 管理端与测试
管理端内容编辑抽屉新增「动画来源」三选一（配置驱动 / HTML 代码 / ZIP 文件包），ZIP 支持上传、入口选择与预览。
测试 `node test/assets.test.js`（11 项）：HTML 存取、ZIP 上传解压、预览可访问、ZipSlip/扩展名/绝对路径/体积上限拒绝、渲染模式校验、数据清理。四套测试共 68 项。

---

## 十、学习中心闭环（阶段 4）

### 10.1 演示页写入入口
`physics-demo/js/learning-client.js` 在内容就绪后（`config-loader` 调用 `init(contentId)`）接入三类写入：
- 收藏按钮 → `POST /api/learning/favorites`（已进入收藏态则 `DELETE`），按钮状态由接口结果驱动
- 笔记框 → `POST /api/learning/notes`，支持列表展示与删除
- 播放过程 → `PUT /api/learning/progress`，每 5 秒节流上报播放位置与累计时长；落地时 `status=completed`

访客标识与前台一致（本地 `visitor_id`，支持 `?vid=` 覆盖便于调试）。

### 10.2 学习中心四视图
`web/profile.html` + `web/js/profile-app.js`：
- **学习进度**：进度条 + 状态徽章 + 「继续/再看一次」跳演示页
- **收藏夹**：卡片列表 + 取消收藏
- **笔记**：列表 + 行内编辑 + 删除
- **学习轨迹**：答题时间线，对错用颜色区分

顶部统计位读 `/api/learning/summary`，所有视图数据来自第七章的学习数据接口。

### 10.3 测试
`node test/learning-flow.test.js`（13 项）：进度写入/更新、收藏增删改、笔记增改查删、答题轨迹、汇总统计、删除后汇总更新、数据清理。五套测试共 **81 项**。

---

## 十一、后台数据看板（阶段 5 · 第一部分）

### 11.1 聚合接口
`GET /api/dashboard`（只读）一次返回全部看板数据：

| 字段 | 说明 |
|---|---|
| generated_at | 生成时间 |
| content | 内容状态计数（draft/published/archived/total） |
| category_dist | 各分类内容数 |
| learning | 学习行为：progress/completed/favorites/notes/questions/answers/correct/visitors/accuracy |
| popular | 热门内容（按进度+收藏+笔记+作答综合互动数排序，取前 10） |
| trend | 近 7 天活动趋势（每天 favorite/note/answer/content 四类计数） |
| recent | 最近 10 条学习活动 |

数据全部来自现有表，无新增存储；聚合逻辑集中在 `repository.dashboard()`。

### 11.2 面板页面
`admin/stats.html` + `admin/stats-app.js` + `admin/stats.css`：6 个关键指标卡、近 7 天分组柱状趋势图（纯 DOM/CSS，无图表库）、分类分布条、热门内容表、最近活动时间线。admin 三个页面导航统一含「内容 / 统计 / 题库 / 查看站点」。

### 11.3 测试与规模
`node test/dashboard.test.js`（12 项）：结构完整性、写入后各统计 +1、热门与最近活动含新数据、趋势今日有数据、清理后回落。六套测试共 **93 项**。

### 11.4 阶段 5 后续
用户与权限（登录、角色）、扩充更多学科演示，将在此看板基础上继续，不改变现有数据模型与接口约定。

---

## 十二、用户与权限（阶段 5 · 第二部分）

### 12.1 认证方式
- **密码**：Node 内置 `crypto.scryptSync` 加盐哈希，存 `salt:hash`，用 `timingSafeEqual` 校验；零第三方依赖。
- **令牌**：HMAC-SHA256 签名的无状态令牌，负载含 `uid/username/role/iat/exp`，默认有效期 24 小时；密钥由 `AUTH_SECRET` 环境变量覆盖（有本地默认值）。
- **传输**：管理端请求头 `Authorization: Bearer <token>`。

### 12.2 接口

| 方法 | 路径 | 鉴权 | 说明 |
|---|---|---|---|
| POST | `/api/auth/login` | 公开 | 登录，返回 `{token, user}` |
| GET | `/api/auth/me` | 需登录 | 当前用户 |
| POST | `/api/auth/logout` | 公开 | 前端丢弃令牌即可 |
| GET | `/api/users` | admin | 用户列表 |
| POST | `/api/users` | admin | 创建用户（username/password/role/display_name） |
| DELETE | `/api/users/:id` | admin | 删除用户（不可删当前账号） |

### 12.3 保护范围（关键：不影响前台）
受保护：后台内容/分类/题目的**写操作**（POST/PUT/PATCH/DELETE）、`/api/assets/*`、`/api/dashboard`、`/api/users`、`/api/auth/me`。
保持开放：所有 GET 读取（内容/分类/题目）、学习数据接口（progress/favorites/notes/answers，前台以 visitor_id 匿名使用）、`/api/health`、`/api/stats`。
因此前台站点、演示页、学习中心、练习页的功能完全不受鉴权影响。

### 12.4 角色
- `admin`：全部权限，含用户管理。
- `teacher`：可管理内容/题目/资产/查看看板，但不能访问用户管理（403）。

### 12.5 默认账号与安全
首次启动自动创建默认管理员 `admin / admin123`（`ADMIN_USER`/`ADMIN_PASSWORD` 可覆盖）。**生产环境务必修改默认密码与 AUTH_SECRET**。令牌无状态，登出由前端清除本地存储实现。

### 12.6 管理端与测试
新增 `admin/login.html` + `auth-client.js`：token 存 localStorage，页面守卫未登录跳登录页，所有 API 请求自动带 Bearer，401 自动跳登录，导航自动注入退出按钮。三个管理页面（内容/统计/题库）均接入。
测试 `node test/auth.test.js`（18 项）：登录/错误凭据/令牌校验/受保护接口 401/前台匿名可用/角色 403/用户管理/清理。七套测试共 **111 项**。

### 12.7 涉及文件
```
src/auth.js            认证核心（密码哈希/令牌/默认管理员）
src/auth-router.js     认证与用户管理接口
src/router.js          鉴权中间件（needsAuth + extractUser）
src/http.js            错误码 3001(401)/3002(403)
src/db.js / config.js  users 表与认证配置
admin/{login.html,login.css,login-app.js,auth-client.js}  登录与鉴权
admin/{app.js,questions-app.js,stats-app.js}              接入鉴权
test/_auth.js          测试登录辅助
test/auth.test.js      认证测试
```

---

## 十三、扩充学科演示（阶段 5 · 第三部分，阶段计划收官）

### 13.1 新增演示
在 `physics-demo/js/demos.js` 注册两个新演示，复用通用引擎的五大交互能力：

| 演示 | id | 分类 | 物理模型 | 渲染器 |
|---|---|---|---|---|
| 光的折射与全反射 | refraction | 光学 | 斯涅尔定律 n₁sinθ₁=n₂sinθ₂、临界角 asin(n₂/n₁) | `refraction`（光线图） |
| 欧姆定律与电功率 | ohm | 电磁学 | I=V/R、P=V·I | `circuit`（电路图） |

每个演示含完整配置：参数 schema、预设、分步讲解、现象对比（两组）、公式、实时指标（metrics）、随堂练习（exercise）。物理模型是代码（函数无法 JSON 传输），数据配置可落库。

### 13.2 渲染器分派改造（关键）
`app.js` 的 `drawScene` 改为按 `demo.render` 分派：`ball`（落体，原实现）/ `refraction`（折射光线图）/ `circuit`（电路图）。数据面板、图表曲线、随堂练习均改为配置驱动（`demo.metrics` / 图表配置 / `demo.exercise`），新增演示无需改 UI 代码。

### 13.3 落库增强
- `demo_configs` 增 `render`/`metrics`/`exercise` 三列（迁移幂等补列）。
- `import-demos.js` 按 `meta.category` 决定内容分类（不再硬编码 mechanics），并写入新字段；三个演示按 demo_key 幂等导入。
- 落库结果：freefall→自由落体运动(#1)、refraction→光的折射／全反射(#2)、ohm→闭合电路的欧姆定律(#3)。分类名称按人教版（2019）教材目录表述，slug 保持 mechanics/optics/electromagnetism 不变。

### 13.4 配置加载器
`config-loader.js` 的 `buildDemo` 透传 `render`/`metrics`/`exercise`（远程配置优先，缺省回退本地），确保 CMS 驱动的演示与本地演示渲染一致。

### 13.5 测试
`node test/demos.test.js`（13 项）：三演示配置完整性、自由落体落地时间、折射角斯涅尔定律、全反射临界角、欧姆电流/功率、参数重算、落库新字段一致性。八套测试共 **124 项**。

### 13.6 数值校验口径
- 自由落体：t=√(2H/g)
- 折射：θ₂=asin(n₁sinθ₁/n₂)，临界角 θc=asin(n₂/n₁)（n₁>n₂）
- 欧姆：I=V/R，P=V·I

至此阶段计划（站点骨架→学习数据→讲解练习→双通道上传→学习中心→数据看板→用户权限→扩充演示）全部完成。

---

## 十四、全模块优化轮

在不改变任何功能与接口契约的前提下，对全部模块做了一轮质量优化：

### 14.1 消除重复代码
- 新增三份公共工具：`web/js/utils.js`、`physics-demo/js/utils.js`、`cms-backend/admin/utils.js`，各提供 `escapeHtml`（文本转义）；web/physics-demo 版另提供 `apiFetch`（带超时与错误归一化）。
- 原来散落在 6 个文件中的相同转义实现，改为委托公共工具（保留本地函数别名以最小化调用侧改动）。
- 后端 `http.js` 合并 `readJson` 与 `readJsonLarge` 为单一实现（默认 2MB，上传接口传更大上限），并修复"超限后每个数据块重复 reject"的健壮性缺陷。

### 14.2 安全加固
- 修复管理端分类名未转义的 XSS 风险（分类名现在经 `escapeHtml` 输出）。
- 演示页配置字段（步骤标题、指标标签/单位、公式）统一转义后再拼接 HTML。
- 前后端所有 API 请求增加超时控制（默认 10 秒）与网络错误归一化。

### 14.3 健壮性与性能
- 学习客户端 `learning-client.js` 的请求 Promise 增加兜底 catch，消除网络失败时的 unhandled rejection。
- 演示页图表改为"采样点变化时才重绘"，不再每帧重绘 canvas。
- 关键交互补 `aria-label`（预设/步骤/速度按钮）与 Tab 的 `aria-selected`。

### 14.4 验证
八套测试共 124 项全部通过；公共工具函数（转义、正常/HTTP错误/网络错误/超时四类请求）、前端工具链加载均经确定性验证；全站入口健康检查通过（受保护接口按预期返回 401）。

---

## 十五、教学公告模块（业务流程完整闭环）

公告是站点级的通知业务：管理端创建/编辑/发布，前台首页展示最新 3 条，公告列表页支持筛选、分页与详情。公开接口只读且**仅返回已发布**，草稿/归档必须携带管理端令牌。

### 15.1 数据结构

`announcements` 表字段（前后端字段名完全一致，Snake Case）：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| id | INTEGER | 自增主键 |
| title | TEXT | 标题，必填，≤200 字符 |
| summary | TEXT | 摘要，可空，≤300 字符 |
| body | TEXT | 正文，必填 |
| category | TEXT | `通知 / 课程 / 活动 / 系统` |
| status | TEXT | `draft / published / archived` |
| pinned | INTEGER | `0 / 1`，置顶项优先展示 |
| author | TEXT | 作者，可空，≤80 字符 |
| published_at | TEXT | ISO 8601；发布时自动写入，非发布态为 null |
| created_at / updated_at | TEXT | ISO 8601 时间戳 |

排序规则：`pinned DESC, COALESCE(published_at, created_at) DESC, id DESC`，`id` 为稳定兜底键。

### 15.2 接口清单

| 方法 | 路径 | 权限 | 说明 |
| --- | --- | --- | --- |
| GET | `/api/announcements` | 公开 | 默认 `status=published`；支持 `keyword/category/page/pageSize` |
| GET | `/api/announcements/:id` | 公开/管理员 | 已发布可直接读；草稿/归档需 `announcement:write` |
| GET | `/api/announcements/categories` | 公开 | 已发布公告的分类计数 |
| GET | `/api/announcements/stats` | 管理员/教师 | 各状态数量 |
| POST | `/api/announcements` | 管理员/教师 | 创建公告 |
| PUT | `/api/announcements/:id` | 管理员/教师 | 局部更新，仅传需要修改的字段 |
| PATCH | `/api/announcements/:id/status` | 管理员/教师 | 切换 `draft/published/archived` |
| DELETE | `/api/announcements/:id` | 管理员/教师 | 删除公告 |

列表响应沿用统一信封，data 结构与内容列表一致：

```json
{
  "code": 0, "message": "ok",
  "data": {
    "list": [{ "id": 1, "title": "…", "summary": "…", "body": "…", "category": "课程",
              "status": "published", "pinned": 1, "author": "教研组",
              "published_at": "2026-11-22T…", "created_at": "…", "updated_at": "…" }],
    "pagination": { "page": 1, "pageSize": 10, "total": 12, "totalPages": 2 }
  }
}
```

字段校验失败返回 `code=1002` + 字段级 errors 对象，例如 `{"title":"标题不能为空","body":"正文不能为空"}`。

### 15.3 前后端调用关系

1. 管理端 `/admin/notices.html` → `notices-app.js` → 带 Bearer 令牌调用上述管理接口。
2. 首页 `index.html` → `home-app.js` → `GET /api/announcements?pageSize=3`，失败显示重试按钮。
3. 前台 `/notices.html` → `notices-app.js` → 按关键词/分类分页拉取公开列表；详情弹窗按 id 请求单条。
4. 公共布局 `layout.js` 的 NAV 增加「教学公告」一项，后台各页导航同步增加「公告」入口。

### 15.4 状态与错误处理约定

- **加载中**：列表显示骨架/提示文字；提交按钮 disabled + “保存中…”。
- **成功**：toast 提示 + 立即重新拉取列表与统计，不依赖本地拼接结果。
- **失败**：字段错误回显到表单，网络/权限错误回显到列表空态并提供重试；删除需二次确认。
- **权限**：`student` 角色写操作返回 3002；匿名访问草稿返回 3001。

### 15.5 测试
`test/announcements.test.js` 覆盖字段校验、CRUD、置顶排序、关键词/分类筛选、分页、草稿权限、状态流转、教师/学生角色差异。全量回归 12 个测试文件全部通过。

---

## 十六、题目演示动画独立库

题目演示动画与教材动画演示（站点内容库 `contents`）**完全分离**，只在「讲解与练习」模块中呈现。

### 16.1 数据结构
新增 `question_demos` 表：`id / title / summary / subject / source_file / status / sort_order / created_at / updated_at`。源文件存放在 `web/geogebra/questions/`，接口返回字段 `src` 为拼接后的 `/geogebra/questions/<文件名>`。

### 16.2 接口
| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/question-demos` | 公开列表，支持 `keyword / subject / page / pageSize` |
| GET | `/api/question-demos/subjects` | 学科列表 |
| GET | `/api/question-demos/:id` | 详情，仅已发布 |

`scripts/import-question-demos.js` 按 `source_file` 幂等导入；`scripts/migrate-question-demos.js` 将旧版以 `contents` 形态存在的题目演示迁移到独立表并从通用内容库删除。

### 16.3 前端呈现
`web/js/question-demo-panel.js` 在讲解页左栏渲染独立面板：搜索框、学科下拉、题目列表与内联沙箱 iframe。点击条目在当前页播放，不跳转 `demo.html`，关闭时清空 iframe 地址停止播放。`learn-app.js` 的通用演示选择器恢复为教材内容选择，与题目演示面板互不混用。

### 16.4 验证
浏览器实测：通用内容库与首页/分类/demo 选择器均不含题目演示；独立面板列出 8 条并按学科筛选；关键词「圆弧槽」只返回 1 条并可内联播放；旧内容 ID 633 已从通用内容库移除。

---

## 十七、题目演示工作台

讲解与练习页已重构为「题目演示工作台」，分步讲解与随堂练习板块移除，页面路径保留 `/learn.html`。

### 17.1 页面结构
- 左侧：关键词搜索、学科/出处筛选、最近观看、演示列表。
- 右侧：内联 iframe 播放、重新播放、全屏、新窗口、收藏、笔记、关联题目。
- 顶部：演示总数、已观看、已收藏统计。
- 移动端上下堆叠，播放器高度自适应。

### 17.2 已移除内容
分步讲解、步骤批注、掌握度、公式速查、随堂练习、练习模式、计时、交卷报告、实验记录、通用演示选择器、习题选择浮层以及对应脚本引用。练习相关接口与数据保留，供学习中心与题库使用。

### 17.3 数据表
在 `question_demos` 基础上增加 `exam_source / knowledge_points / difficulty / tags / view_count`；新增个人痕迹表 `question_demo_favorites / question_demo_notes / question_demo_progress`；关联表 `question_demo_links` 同时支持按演示查题目和按题目查演示。

### 17.4 接口
| 方法 | 路径 | 权限 |
| --- | --- | --- |
| GET | `/api/question-demos` / `/subjects` / `/sources` | 公开 |
| GET | `/api/question-demos/:id` | 公开 |
| GET/POST/DELETE | `/api/question-demos/:id/favorite` | 匿名访客 |
| GET/POST | `/api/question-demos/:id/notes` | 匿名访客 |
| DELETE | `/api/question-demos/:id/notes/:noteId` | 匿名访客 |
| POST | `/api/question-demos/:id/progress` | 匿名访客 |
| GET | `/api/question-demos/overview?visitor_id=` | 匿名访客 |
| GET | `/api/question-demos/by-question/:id` | 公开 |
| POST/PUT/DELETE/PATCH | `/api/question-demos` 及 `:id` | `question_demo:write` |
| GET | `/api/question-demos/files` | `question_demo:write` |
| POST | `/api/question-demos/upload` | `question_demo:write` |
| PUT | `/api/question-demos/by-question/:id` | `question_demo:write` |

### 17.5 后台
新增 `/admin/question-demos.html`，支持列表筛选、新增/编辑、HTML 文件上传、发布/下线、删除以及关联题目；题库页增加「演示」入口维护同一关联关系。

### 17.6 测试
`test/question-demos.test.js` 覆盖公开列表与筛选、字段结构、个人痕迹、权限、上传、CRUD、状态流转、双向题目关联与级联清理。全量回归 13 个测试文件全部通过。

---

## 十八、移除指定演示动画

按用户要求，从内容库移除以下三条教材演示动画：

- 自由落体与空气阻力
- 光的折射与全反射
- 欧姆定律与电功率

本地已通过管理接口删除，外键级联同步清除了演示配置、题目、作答、进度、收藏、笔记、练习会话与课程章节关联。验证结果：已发布内容从 30 条降为 27 条，三个详情接口均返回 404。

部署到服务器时，数据库文件不包含在部署包内，运行一次：

```bash
node cms-backend/scripts/remove-demos.js
```

脚本按标题幂等删除，重复运行只输出跳过信息。`scripts/import-demos.js` 已加入跳过名单，`scripts/import-questions.js` 在目标内容不存在时直接跳过，重跑种子脚本不会恢复这三条演示。

---

## 十九、中文文件名静态资源修复

题目演示动画中有多个中文文件名。浏览器请求会把中文转为百分号编码，而静态服务器原先直接使用 `URL.pathname` 拼接文件路径，导致 `/geogebra/questions/2025%E6%9C%9F%E4%B8%ADT10.html` 返回 404 JSON，播放器显示“未找到”。

修复：`server.js` 在静态分发前对路径执行 `decodeURIComponent`，非法编码按原路径处理；路径穿越检查保持不变。验证结果：8 个题目动画全部返回 200，三种编码穿越请求仍返回 404，浏览器直接打开中文文件名页面标题正常。

---

## 二十、题目演示按题干重命名与文件名编码

8 个题目演示的展示名称已按题干核心信息重写，源文件统一改为 ASCII 编码名 `qd-01-...html` 至 `qd-08-...html`，避免中文路径编码问题。

| 编码文件 | 新展示名称 |
| --- | --- |
| qd-01-rod-two-balls.html | 2025 期中 T10｜轻杆两端小球倾倒的内力与质心判断 |
| qd-02-ball-arc-groove.html | 第 9 题｜三球与圆弧槽的分离和飞出临界 |
| qd-03-three-field-particles.html | 2025 期中压轴｜带电粒子三区域组合场的三种情形 |
| qd-04-equal-chord-return.html | 复习题一 T14｜电磁场中弦长 2L 的等距返回 |
| qd-05-combined-field-examples.html | 组合场典例｜电场磁场、圆形磁场与多象限分步拆解 |
| qd-06-three-region-charged-ball.html | 三区域组合场｜带电小球的直线运动与圆周临界 |
| qd-07-magnetic-circle-types.html | 磁场圆周运动｜四类题型交互演示合集 |
| qd-08-weekly-test-15.html | 高二周测｜15 题交互演示整合版 |

元数据集中在 `scripts/question-demo-catalog.js`，导入脚本与重命名脚本共用同一份配置，避免前后端与文档不一致。

部署到服务器后运行一次：

```bash
node cms-backend/scripts/rename-question-demos.js
```

脚本会重命名仍存在的旧文件、更新数据库记录，并校验 `source_file` 不含非 ASCII 字符；重复运行只输出跳过信息。

---

## 二十一、SEO 优化落地

### 21.1 页面元信息
8 个前台主页面（不含 `demo.html` 与 `course.html` 两个详情模板）均补齐唯一 `title`、`description`、`keywords`、`canonical`、Open Graph 与 Twitter Card 标签，并新增 `theme-color`。`profile.html` 设置 `noindex,follow`；后台通过响应头 `X-Robots-Tag: noindex, nofollow` 禁止索引。

分享封面图为 `web/images/og-cover.png`（1200×630），沿用站点浅色底、主色与点阵风格。

### 21.2 语义结构
面包屑统一改为 `<nav class="crumb" aria-label="面包屑"><ol><li>…`，首页搜索表单提供 `action="/category.html" method="get"` 的无 JS 降级，列表容器前增加 `.sr-only` 的 H2，卡片标题改为可抓取的 `<a>`，日期使用 `<time datetime>`。失效链接 `/question.html` 已移除。

### 21.3 结构化数据
`web/js/seo.js` 统一注入 JSON-LD：首页 `WebSite + SearchAction`，各页 `BreadcrumbList`，列表页 `ItemList`，演示详情 `LearningResource`，课程详情 `Course`。演示与课程加载后通过 `seo:content` 事件更新标题、描述、canonical 与对应结构化数据。

### 21.4 站点文件
- `GET /robots.txt`：允许公开页面，禁止 `/api/`、`/admin/`、`/assets/`，声明站点地图地址。
- `GET /sitemap.xml`：动态生成，收录静态页、已发布演示、已发布课程与已发布公告，附 `lastmod` 与 `priority`。
- 部署时设置环境变量 `SITE_URL=https://你的域名` 生成绝对地址；未设置时默认 `http://127.0.0.1:8787`。

### 21.5 测试
`test/seo.test.js` 覆盖页面元信息、noindex、robots、sitemap、资源存在性与已删内容排除。全量回归 20 个测试文件全部通过。

---

## 二十二、友好 404 页面

缺失的页面类请求（`.html` 或无扩展名路径）返回站点统一风格的 `web/404.html`，HTTP 状态保持 404，并带 `X-Robots-Tag: noindex`。图片、脚本、资源包等静态资源与 `/api/*` 接口仍返回原有 JSON 404，便于调用方识别。

验收：`/__seo_verify.html` 等临时验收页删除后访问，显示“页面未找到”并提供返回首页与知识点分类入口；`/api/nope` 仍返回 `code=2001` 的 JSON。

---

## 二十三、教材演示按册次章重命名

27 个教材动画演示的标题统一为「册次-中文章号-章名」格式，例如 `必修一-第一章-运动的描述`、`选择性必修三-第五章-原子核`。册次由内容所属章分类的父级推导，章号转为中文数字。

- 迁移脚本：`node cms-backend/scripts/rename-textbook-demos.js`（幂等）。
- 标签同步：旧标签「必修第1册 / 选择性必修1」等改为「必修一 / 选择性必修一」等。
- 导入脚本 `import-geogebra-chapters.js` 已使用同一规则生成标题，重跑不会产生旧格式或重复内容。
- 分类页册次标签正则已兼容新旧两种写法。

部署到服务器后运行一次迁移脚本即可完成数据库更新。

---

## 二十四、高中物理系统课程进度方案

按人教版教材为主线建立 6 门课程，一册一门课、一章一个章节，章节指向已发布的教材动画内容。

| 课程 | 学段 | 周期 | 章节数 | 内容 ID |
| --- | --- | --- | --- | --- |
| 必修第一册·运动与力基础 | 高一上 | 8 周 | 4 | 418–421 |
| 必修第二册·曲线运动与能量 | 高一下 | 8 周 | 4 | 422–425 |
| 必修第三册·电场与电磁基础 | 高一下衔接高二上 | 10 周 | 5 | 426–430 |
| 选择性必修第一册·动量振动波光 | 高二上 | 8 周 | 4 | 431–434 |
| 选择性必修第二册·电磁场进阶 | 高二下 | 10 周 | 5 | 435–439 |
| 选择性必修第三册·热学与近代物理 | 高三上 | 8 周 | 5 | 440–444 |

`courses` 表新增 `weeks`（建议周期）与 `goal`（阶段目标）字段，接口自动透传。课程列表展示学段、周期、目标与进度；课程详情页展示「下一章建议」，指向第一个未完成章节。

迁移/初始化脚本：`node cms-backend/scripts/seed-highschool-courses.js`，按课程标题幂等，重复执行只更新字段与章节顺序；会移除无章节的旧测试课程「初中力学入门」。

学习闭环：打开章节演示 → 调节参数观察现象 → 在题目演示模块查看对应题目动画 → 点击「标记学完」→ 课程进度自动推进。

---

## 二十五、学习路径页面

新增前台 `roadmap.html`，按教材顺序展示六门高中物理课程的阶段时间轴、总体完成度、每门课程进度条与下一章学习建议。

- 数据来源：`GET /api/courses?status=published`、`GET /api/courses/:id`、`GET /api/courses/:id/progress`、`GET /api/learning/progress`。
- 页面脚本：`web/js/roadmap-app.js`。
- 样式：`web/css/roadmap.css`，沿用彩色分组令牌，时间轴按课程顺序着色。
- 入口：顶部导航、首页「继续学习」区块、页脚、站点地图均已加入。
- 验收：`test/roadmap.test.js` 覆盖页面、课程数据、字段完整性与站点地图收录。

---

## 二十六、演示编排器

新增前台 `curate.html`，把题目核心信息转换为结构化演示计划。

- 输入：演示标题、学科、难度、知识点、物理模型、演示形式、易错点与可见证据。
- 处理：生成 3 个场景、五段讲解（预测/观察/解释/验证/迁移）、3 道梯度变式与 4 条验收标准。
- 输出：可读方案表格、JSON 计划、Markdown 文档，支持复制与下载。
- 页面脚本：`web/js/curate-app.js`。
- 样式：`web/css/curate.css`。
- 入口：顶部导航、题目演示页按钮、页脚、站点地图均已加入。
- 验收：`test/curate.test.js` 覆盖页面、脚本字段、五段讲解与站点地图收录。

---

## 二十七、交互体验增强

新增全局快速搜索、统一轻提示与视觉层级优化。

- `web/js/quick-search.js`：Ctrl+K / Cmd+K 打开搜索面板，输入关键词后并行检索已发布演示、课程与题目演示；支持 ↑↓ 选择、Enter 打开、Esc 关闭、无结果与加载反馈。
- `web/js/toast.js`：暴露 `window.Toast.show(message, type)`，并自动响应带 `data-toast` 属性的按钮。
- `web/js/layout.js`：页头加入搜索入口，按需加载公共交互脚本，避免逐个修改页面 HTML。
- `web/css/layout.css`：搜索面板、轻提示、焦点环、导航激活下划线与卡片悬停层级样式，含窄屏适配。
- 验收：`test/ux.test.js` 覆盖脚本、接口调用、键盘导航、提示与响应式样式。

---

## 二十八、文件与配置逻辑优化

降低配置重复与漂移风险，保持运行时行为不变。

- `web/js/visitor.js` 新增 `Visitor.withVisitor(path)` 与 `Visitor.API_LIST_PAGE_SIZE`，统一访客参数拼接和列表分页上限。
- `profile-app.js`、`roadmap-app.js` 移除本地 `vq()`，改为调用统一方法；`category-app.js`、`demo-render.js`、`question-demo-app.js`、`quick-search.js` 使用统一分页常量。
- `test/seo.test.js` 不再硬编码演示数量，改为与已发布内容总数比对。
- 新增 `test/config-consistency.test.js`，守卫导航清单、canonical 分支、sitemap 静态页与 SEO 测试清单之间的一致性。
- `server.js` 增加 sitemap 收录规则注释；`API.md` 修正测试文件计数与前台主页面口径。

---

## 二十九、持续迭代记录（第一轮）

- 题目演示取消收藏改为前后端同时传递访客标识，服务端 DELETE 也读取请求体；收藏仅在服务端确认成功后更新本地状态。
- 演示切换与笔记刷新不再清空正在输入的笔记。
- 草稿/归档内容仅对具备 `content:write` 权限的管理端可见；`/api/stats` 纳入鉴权。
- 首页课程卡移除非法嵌套链接；SEO 结构化数据增加标题与描述空值回退，列表观察器在内容就绪后提前断开。
- 演示页新增“复制分享链接”，收藏与标记学完增加即时反馈。
- 分类页按服务端分页上限循环读取全部已发布内容，避免 100 条截断。
- 新增 `test/iteration-security.test.js` 与 `test/iteration-stability.test.js` 覆盖上述改动。

---

## 三十、持续迭代记录（第二轮）

- 分类页通过循环分页读取全部已发布内容，消除 100 条上限导致的隐藏内容问题。
- 全站资源巡检覆盖前台 HTML 的本地页面、脚本与样式引用，确认无失效链接。
- 题目演示启动时从 `/api/question-demos/overview` 恢复收藏、观看与最近记录，个人痕迹不再只依赖本机缓存。
- 公共布局增加“跳到主要内容”链接，并为主内容节点统一补 `id="mainContent"`；键盘聚焦时显示。
- 全量回归：23 个测试文件全部通过。

---

## 三十一、持续迭代记录（第三轮）

- iframe 沙箱按渲染路径分级：srcdoc 演示仅允许脚本与表单等能力，不再获得同源权限；GeoGebra 与文件包等本地可信资源保留 `allow-same-origin`。
- 演示页分享链接、收藏与完成状态均提供即时反馈。
- 分类页全量加载、题目演示个人痕迹云端恢复、键盘跳转链接等已纳入回归检查。

---

## 三十二、持续迭代记录（第四轮）

- 静态资源响应增加 `Cache-Control`：CSS/JS/图片等资源缓存 1 小时，HTML 页面保持 `no-cache`。
- 资源巡检测试同步校验缓存响应头。

---

## 三十三、持续迭代记录（第五轮）

- 页脚新增“反馈问题”入口，生成包含页面地址、时间、浏览器标识与用户描述的诊断报告，支持一键复制。
- 反馈面板使用公共布局注入，所有前台页面自动获得入口，无需逐页修改 HTML。
- 回归测试覆盖入口、反馈面板样式与诊断信息字段。

---

## 三十四、持续迭代记录（第六轮）

- 后台导航集中到 `admin/auth-client.js` 的 `ADMIN_NAV`，运行时统一渲染并标记当前页。
- 消除了 8 个后台 HTML 中重复的 9 项导航锚点，以及“公告/题目演示”顺序漂移问题。
- 配置一致性测试增加后台导航集中定义与运行时渲染检查。

---

## 三十五、教材演示动画重建

- 已清空原有 27 条章节演示内容，并按用户提供的六册教材目录重建 1079 条演示。
- 数据源：`D:/01教材配套可视化（ggb950+html106）`，包含 950 个 `.ggb` 与 129 个 `.html` 文件。
- 分类映射：按教材目录对应六门课程，按章节目录对应既有章级分类。
- `.ggb` 文件生成带 base64 的独立包装页，统一使用 `web/geogebra/GeoGebra/deployggb.js` 渲染；`.html` 文件直接复制到演示目录后通过 iframe 加载。
- 重建脚本：`scripts/rebuild-textbook-demos.js`，默认预检，加 `--apply` 执行；导入前已备份数据库、旧章节资源与内容清单到 `.workbuddy/backups/demos-20261215-085559/`。
- 课程章节按六册顺序重建 1079 条关联，测试中的旧数量断言已改为动态校验。

---

## 三十六、PHP 版种子数据同步

- 修复 `export-php-content.js` 未创建 seed 目录的问题，并补充导出 `demos.json` 以兼容 PHP 版 `import.php`。
- 从 Node 版数据库重新导出 1079 条章节演示、8 条题目演示、6 门课程种子。
- 将 1079 个演示包装页与 GeoGebra 加载脚本同步到 `php-site/geogebra/`。
- `import.php` 对缺失的 `demos.json` 做空配置降级，避免种子缺失时直接退出。
- 新增 `test/php-seed.test.js` 校验种子数量、演示文件存在性与加载脚本。

---

## 三十七、课程空白与演示命名分类修复

- 修复课程页进度请求完成后仍保留骨架卡片的问题，课程卡片现在正常显示 6 门课程。
- 为 1079 条演示补上“册次-章号-原文件名”标题格式，便于检索与展示。
- 演示页下拉列表改为按“教材 / 章节”分组显示，并循环分页读取全部 1079 条演示。
- 课程页与演示页脚本加版本参数，避免静态资源缓存导致旧逻辑继续生效。
- 新增回归检查课程骨架清理、演示分组与全量分页。

---

## 三十八、深色实验室主题

- 新增 `web/css/theme.css`，默认深色墨绿背景、荧光绿主色与青蓝辅色，参考暗色实验台视觉语言。
- 首页 Hero、分类卡片、课程卡片、筛选芯片、按钮、搜索/反馈面板统一改为细边框、强焦点、大留白风格。
- 目录卡片使用示波器式网格与轨道线预览区，内容层级由标签、标题、摘要和行动区依次展开。
- 页头新增明暗主题切换，默认深色，选择持久化到 `localStorage`；亮色主题保留原有浅色体验。
- 中等宽度下压缩导航与操作按钮，保证搜索、主题、管理入口始终可见。
- 全站 HTML 接入主题样式，并对变更脚本加版本参数避免缓存旧逻辑。

---

## 三十九、演示卡片真实截图

- 新增 `scripts/generate-thumbnails.js`，通过 Chrome DevTools Protocol 批量打开演示包装页并截取画布，输出到 `web/thumbs/<资源名>.png`。
- `Utils.demoThumb(content)` 从内容的 iframe 代码中提取资源名，映射到对应截图。
- 首页推荐卡与目录卡优先加载真实截图；截图缺失时自动回退到原有示波器式占位样式。
- 截图脚本支持多标签并发、跳过已有有效截图、单页超时保护与自动关闭调试标签。

---

## 四十、首页首屏杂志化改版

- 首页 Hero 从特性列表改为“左侧大标题 + 右侧主推实验大图”的双栏布局。
- 主标题改为“让物理，发生在眼前。”，荧光绿强调“眼前”；补充 1079 / 6 / 27 三个数据焦点。
- 主推实验使用卫星变轨的真实截图，带实验标签、播放按钮与悬浮说明，点击直达对应演示。
- 新增四项核心特性条：播放暂停、参数调节、现象对比、教材同步分类。
- 窄屏下自动改为单栏布局，特性条两列显示。

---

## 四十一、主题探索板块美化

- 首页“按主题探索”改为教材知识地图布局，按“必修课程 / 选择性必修”两组展示六册教材。
- 卡片参考暗色知识库样式：序号图标、优先级徽标、教材描述、已上线状态与环境星点背景。
- 标题使用暖橙色短下划线形成分组焦点，悬停时卡片抬升并出现橙色描边。
- 窄屏下先降为两列，超窄屏单列显示。

---

## 四十二、宽屏版心铺满

- 全站内容最大宽度由 1200px 提升到 1680px，两侧留白改为 `clamp(16px, 3vw, 64px)`。
- 首页 Hero、特性条、分类地图、推荐卡片随版心同步铺满，PC 宽屏两侧空白显著减少。
- 设计变量样式加版本参数，避免浏览器仍使用旧的 1200px 版心。

---

## 四十三、首页精选实验轮播

- 首页右侧主推区扩展为 5 张演示幻灯片：卫星变轨、星下点轨迹3D、轮摆线（轮胎）、示波器、半衰期模拟。
- 支持左右箭头、圆点导航与 5.2 秒自动轮播；鼠标悬停或键盘聚焦时暂停，页面隐藏时暂停。
- 每张幻灯片保留实验编号、章节、标题、说明与进入按钮，点击可直达对应演示。
- 轮播使用真实动画截图，视觉与首页深色主题一致。

---

## 四十四、课程页教师化重定位

- 课程页标题改为“教学单元”，定位为高中物理教师备课资源。
- 卡片以学生进度条为副视觉，改为教学建议、教学章节数、建议课时与教材同步标识。
- 每张卡提供“进入备课单元”和“按章节筛选”两个教师常用入口。
- 学习进度功能仍保留在课程详情页，供课堂跟踪参考。

---

## 四十五、动画演示模块显示修复

- GeoGebra 包装页改为按 iframe 实际可视宽高初始化 `GGBApplet`，解决宽屏下画布只占左侧、右侧留白的问题。
- 批量修补 950 个 GeoGebra 包装页，并同步更新重建脚本，保证后续导入沿用自适应尺寸。
- 演示标题增加字号上限与任意位置换行，避免长教材标题在窄屏或缩放场景下溢出。

---

## 四十六、全屏演示自适应

- GeoGebra 包装页监听 iframe 尺寸变化；进入全屏或窗口尺寸显著变化时防抖重载，按新视口重新初始化动画。
- 解决全屏后画布仍保持普通模式尺寸、右侧留白的问题。

---

## 四十七、文字可读性优化

- 暗色主题正文与辅助文字颜色提亮，亮色主题辅助文字加深，提升对比度。
- 全局正文提升到 17px，卡片标题 19px、卡片正文 15px、面包屑 13px、工具栏控件 14px。
- 演示工具栏压缩间距并保持单行显示，避免“全屏”等操作按钮换行。
- 中等屏宽断点提升到 1440px，保证页头操作按钮在常见 PC 宽度下不溢出。

---

## 四十八、字号再次上调

- 字号阶梯整体提高一档：12/14/16/18/24/32/48 调整为 13/15/18/20/27/36/54。
- 正文 18px，面包屑 14px，工具栏控件 15px，卡片标题 20px、正文 16px。
- 演示选择器加宽至 340px，中等宽度下隐藏非关键提示文字，保证所有操作按钮单行显示。

---

## 四十九、两侧星场与轨道动效

- 两侧留白区新增三层星场，使用不同密度、亮度与节奏实现缓慢闪烁。
- 新增两条环绕轨道与卫星点，节点周围增加椭圆环，形成低速旋转与环绕效果。
- 读数文字加入轻微呼吸动画；装饰层置于内容下方并禁用指针事件。
- 遵循 `prefers-reduced-motion`，用户开启减少动态效果时自动停止动画。

---

## 五十、星际效果动态可调

- 页面左下角新增“星际”控制台，可实时调节星场密度、闪烁速度、轨道速度与星场亮度。
- 设置写入 `localStorage`，刷新后保留；提供一键重置与收起面板。
- CSS 通过自定义属性控制动画时长与透明度，密度档位控制星场层数与轨道显示。
- 控制台在 1200px 以下与星场一起隐藏，避免窄屏遮挡内容。

---

## 五十一、伪静态访问链接与 SEO

- 新增语义化访问路径：
  - `/demo/<id>`、`/course/<id>`、`/notice/<id>`、`/category/<id>`、`/question/<id>`
  - `/category`、`/courses`、`/roadmap`、`/demo`、`/learn`、`/curate`、`/notices`、`/profile`
- 服务端在静态托管前做内部重写，浏览器保持伪静态地址；各页面脚本同步支持从路径读取编号。
- 旧查询参数链接返回 301 到对应伪静态地址，并保留 `course`、`vid`、`keyword` 等附加参数。
- `canonical`、`og:url` 与 `sitemap.xml` 全部改为伪静态地址，避免同一内容多套 URL。
- 新增 `test/pseudo-static.test.js` 覆盖新旧链接、站点地图与重写规则。

---

## 五十二、用户注册模块

- 新增公开注册接口 `POST /api/auth/register` 与配置接口 `GET /api/auth/register/config`。
- 学生可直接注册；教师注册必须提供邀请码；管理员账号仍只能由后台创建，避免越权。
- 新增 `app_settings` 表保存注册开关与教师邀请码，后台可通过 `GET/PUT /api/users/registration` 调整。
- 新增前台 `/register` 页面，提供账号类型切换、邀请码输入、表单校验与注册成功跳转。
- 用户管理页增加“注册模块”卡片，管理员可开关注册、修改教师邀请码。
- 新增 `test/registration.test.js` 覆盖注册配置、学生注册、重复用户名、教师邀请码与后台设置读取。

---

## 五十三、教师邀请码联系入口

- 前台教师邀请码输入框下方增加微信号 `centoschat` 提示与一键复制按钮。
- 后台注册设置中的教师邀请码字段同步显示联系微信号，便于管理员告知教师用户。
- 复制失败时按钮提示“请手动复制”，避免静默失败。

---

## 五十四、统一登录入口

- 新增前台 `/login` 登录页，复用 `/api/auth/login`，不再要求普通用户进入 CMS 后台登录。
- 登录成功后按角色跳转：管理员进入 `/admin`，教师与学生进入 `/profile`。
- 页头、页脚与注册页均加入登录入口；页头登录按钮使用主色强调，便于发现。
- 注册测试覆盖登录页可访问、入口存在与登录接口可用。

---

## 五十五、登录与后台入口统一

- 废弃独立的管理员登录表单：`/admin/login.html` 自动跳转到 `/login?next=/admin`。
- 后台鉴权守卫与 401 处理统一跳转 `/login?next=<当前后台地址>`，登录后自动回跳。
- 统一登录页按角色分流：管理员进入 CMS 后台，教师与学生进入用户后台 `/profile`。
- 管理员登录令牌同时写入后台读取键；普通用户登录不会获得后台令牌。
- “学习中心”升级为“用户后台”：显示账号摘要、角色标签、管理员快捷入口与退出登录。

---

## 五十六、登录后一体化工作台

- `/login` 升级为一体化工作台：未登录显示表单，登录成功后不再跳转，直接在当前页切换后台视图。
- 管理员登录后在同一地址内嵌入 `/admin`；教师与学生嵌入 `/profile`。
- 页面刷新时通过 `/api/auth/me` 恢复登录态与对应后台视图；退出登录清理全部令牌并回到表单。
- 嵌入用户后台时自动隐藏重复页头、页脚与环境装饰，保留完整工作区。

---

## 五十七、页头操作精简

- 移除页头重复的“管理后台”按钮，管理员入口统一放在用户后台账号摘要与一体化工作台中。
- “登录”按钮仅在未登录、且不在登录/注册页时显示；登录态下页头只保留搜索与主题切换。
- 页脚仍保留登录与注册入口，保证未登录用户可发现。

---

## 五十八、教学闭环与教师工作台

- 新增统一搜索 `/api/search`，一次检索演示、题目、课程、分类。
- 新增演示邻接信息与五步讲解：预测—观察—解释—验证—迁移；支持后台“教学编排”维护。
- 新增变式训练库，教师可从题目拆解编排器生成三道梯度变式并关联演示。
- 用户后台增加学习周报与错題变式推荐；错题本仍沿用答题数据自动归集。
- 新增章节地图 `/map`、内容审核流 `/api/review`、教学看板 `/api/dashboard/teaching`。
- 新增自动备份脚本 `cms-backend/scripts/backup.sh` 与管理接口 `/api/backups`。
- 新增教师工作台 `/workbench`：备课夹、课时清单、课堂任务、分享与编排入口。
- 全量测试新增 `test/teaching-features.test.js`。

---

## 五十九、班主任工作台

- 原教师工作台升级为班主任工作台，保留路径 `/workbench`。
- 三个核心模块：违纪记录、请假记录、每位学生次数汇总。
- 新增数据表 `class_students`、`discipline_records`、`leave_records`，按教师账号隔离数据。
- 新增接口：违纪/请假增删改查、学生名册、汇总统计、示例数据、导入备份。
- 页面顶部“今天要处理”汇总今日违纪、待跟进、待确认请假和未销假记录，支持一键处理。
- 提供导出 JSON、导入恢复、导出汇总 CSV、示例数据载入与清空。

---

## 六十、教师邀请码设置

- 当前教师注册邀请码已设置为 `8888`，可直接用于教师账号注册。
- 邀请码长度规则由 6-40 位放宽为 4-40 位，允许使用 4 位短码。
- 设置位置：后台「用户 → 注册模块 → 教师邀请码」，保存后立即生效。
- 新部署默认值由 `REGISTER_TEACHER_CODE` 环境变量控制，默认 `8888`。
- 注册页教师邀请码下方仍保留微信 `centoschat` 联系提示。

---

## 六十一、权限边界与 PHP 种子一致性巡检

- 用户管理接口的管理员校验收敛为统一 `requireAdmin(req)`，消除重复字面量判断。
- 新增 `test/auth-boundary.test.js`：验证学生无法访问班主任接口、教师无法访问用户管理、教师/管理员可访问各自接口、公开搜索无需登录。
- 重新导出 PHP 包种子数据：旧演示 3、章节 1079、题目演示 8、课程 6，确认与当前数据库一致。

---

## 六十二、必应抓取优化

- `robots.txt` 增加 `bingbot` 规则，明确允许抓取公开页面并屏蔽登录、注册、用户后台、接口与资源目录。
- `sitemap.xml` 增加 `changefreq`，并收录册次/章分类页、已发布演示、课程、题目演示与公告。
- 新增 IndexNow 支持：
  - 密钥文件 `web/bing-aacf94f5bef6b7345cfa32c8a54ba057.txt`
  - 管理接口 `POST /api/indexnow`
  - 后台「数据统计 → 推送必应 IndexNow」按钮
- 新增公开配置 `GET /api/seo/config`，可注入必应站点验证码 `BING_VERIFICATION_CODE` 对应的 `msvalidate.01` meta。
- 私人页面增加 `X-Robots-Tag: noindex, nofollow` 响应头。

---

## 六十三、新增两个题目演示

- 接入 `qd-09-space-particle-detector.html`：太空粒子探测器第(3)问动态演示。
- 接入 `qd-10-electric-magnetic-deflection.html`：带电粒子在电场与磁场中的偏转教学演示。
- 元数据写入 `cms-backend/scripts/question-demo-catalog.js`，按 `source_file` 幂等导入。
- 新增 `test/new-question-demos.test.js` 验证资源文件、目录元数据、接口列表与静态访问。

---

## 六十四、演示卡片真实截图恢复

- 线上曾误导入 27 个章节级演示，导致卡片无法匹配 `/thumbs/*.png` 截图，只显示占位图。
- 新增 `scripts/import-chapters-from-seed.js`：从 `php-site/seed/chapters.json` 恢复 1079 个逐动画内容，并重建课程章节关联。
- 逐动画内容的 `html_code` 指向 `/geogebra/demos/tb-*.html`，`Utils.demoThumb()` 可解析出对应真实截图。
- 新增 `test/thumbnails.test.js` 验证截图数量、逐动画内容数量与截图可访问性。

---

## 六十五、后台功能按钮优化

- 顶部导航改为胶囊按钮样式，当前页高亮，“查看站点”改为主按钮突出显示。
- 表格操作按钮统一为圆角胶囊样式，增加点击高度与危险操作独立配色。
- 主按钮、次按钮、危险按钮层级明确，统计页“推送必应 IndexNow”提升为主按钮。
- 移动端按钮自动扩大点击区域，表格操作按钮改为纵向排列。
- 新增 `test/admin-buttons.test.js` 验证按钮样式与入口配置。

---

## 六十六、后台个人设置

- 新增 `GET/PUT /api/auth/profile`：读取当前账号资料，修改显示名，验证当前密码后修改密码。
- 后台顶栏新增“个人设置”按钮，所有管理页可打开统一抽屉。
- 抽屉展示用户名、角色、状态、显示名，并提供当前密码、新密码、确认新密码字段。
- 更新显示名后同步刷新本地缓存中的用户信息。
- 新增 `test/profile-settings.test.js` 覆盖读取、改昵称、错误当前密码、改密与持久化。
