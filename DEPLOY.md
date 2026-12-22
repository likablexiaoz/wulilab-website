# 物理动画实验室 · Node 版部署说明

## 1. 环境要求

- Node.js **22+**（使用内置 `node:sqlite`，无需 npm install）
- SQLite 单文件数据库，无需单独数据库服务
- 默认端口 8787，建议通过 Nginx / 宝塔反向代理对外提供 80/443

检查版本：

```bash
node -v    # 需 v22 或更高
```

## 2. 包内结构

```
physics-lab/
  ecosystem.config.cjs      # PM2 配置（环境变量集中在此）
  cms-backend/              # 服务、API、脚本、文档、管理端
    server.js               # 服务入口
    src/                    # 数据层与路由层
    scripts/                # 数据迁移与初始化脚本
    data/                   # 数据库目录（部署包内不含，运行时生成）
    docs/API.md             # 接口文档
    admin/                  # 管理端页面
  web/                      # 前台站点、题库演示动画、OG 图、404 页
  physics-demo/             # 物理动画引擎
  DEPLOY.md                 # 本文档
  BAOTA_DEPLOY.md           # 宝塔面板图形化部署指南
```

## 3. 首次部署（全新数据库）

1. 解压 `physics-lab-deploy.zip` 到服务器目录，例如 `/opt/physics-lab`，保持三个目录同级。

2. 修改 `ecosystem.config.cjs`：

   - `AUTH_SECRET`：长随机字符串
   - `ADMIN_PASSWORD`：强密码
   - `SITE_URL`：正式域名，例如 `https://physics.example.com`（不带尾部斜杠，用于 sitemap 与 canonical）

3. 启动服务，让程序自动建库并写入初始分类：

   ```bash
   cd /opt/physics-lab/cms-backend
   HOST=127.0.0.1 PORT=8787 node server.js
   ```

   确认健康检查返回 `code: 0`：

   ```bash
   curl http://127.0.0.1:8787/api/health
   ```

4. 保持服务运行，在**另一个终端**按顺序执行初始化脚本：

   ```bash
   cd /opt/physics-lab/cms-backend

   node scripts/import-geogebra-chapters.js --apply  # 27 个教材章资源（源文件随包发布）
   node scripts/tag-by-book.js                       # 册次标签
   node scripts/generate-demo-steps.js               # 分步讲解
   node scripts/remove-demos.js                      # 确保三个已移除演示不存在
   node scripts/rename-textbook-demos.js             # 教材演示按册次章命名
   node scripts/import-question-demos.js             # 8 个题目演示动画
   node scripts/rename-question-demos.js             # 题目演示 ASCII 文件名
   node scripts/seed-highschool-courses.js           # 6 门高中课程与 27 个章节
   ```

   所有脚本均幂等，重复执行不会生成重复数据。

5. 重启服务，使最新数据库内容被所有模块读取。

## 4. 升级部署（已有数据库）

1. **先备份数据库**：

   ```bash
   cp /opt/physics-lab/cms-backend/data/cms.db \
      /opt/physics-lab/cms-backend/data/cms.db.bak-$(date +%Y%m%d)
   ```

2. 上传并解压新包，覆盖代码文件；保留 `cms-backend/data/`、`web/assets/`。

3. 按需执行迁移脚本（顺序同第 3 步第 4 项）。脚本会自行跳过已迁移记录。

4. 更新 `ecosystem.config.cjs` 的环境变量后重启服务：

   ```bash
   pm2 restart physics-lab
   ```

## 5. 验证清单

| 检查项 | 地址或命令 | 预期 |
| --- | --- | --- |
| 健康检查 | `/api/health` | `code: 0`，`status: up` |
| 站点首页 | `/` | 正常显示，页头含「1000+ 在线动画」 |
| 教材演示 | `/demo.html?id=418` | 标题为「必修一-第一章-运动的描述」 |
| 题目演示 | `/learn.html` | 8 条题目演示，可内联播放 |
| 课程 | `/courses.html` | 6 门高中课程，章节数 4/4/5/4/5/5 |
| 公告 | `/notices.html` | 公告列表可打开 |
| SEO | `/robots.txt`、`/sitemap.xml` | 200，站点地图含正式域名 |
| 404 | 访问不存在的 `.html` | 站点风格 404 页面 |

管理后台：`/admin/`，默认账号 `admin`，密码为 `ADMIN_PASSWORD`。

## 6. 环境变量

| 变量 | 说明 |
| --- | --- |
| `HOST` | 监听地址，反代场景用 `127.0.0.1` |
| `PORT` | 监听端口，默认 8787 |
| `SITE_URL` | 站点公开地址，SEO 用，不带尾部斜杠 |
| `AUTH_SECRET` | 令牌签名密钥 |
| `ADMIN_USER` | 首次建库时的管理员账号 |
| `ADMIN_PASSWORD` | 首次建库时的管理员密码 |
| `DB_FILE` | 可选，自定义数据库文件路径 |

## 7. 备份与运维

- 数据库：`cms-backend/data/cms.db`，SQLite WAL 模式，备份时同时保存 `.db`、`.db-wal`、`.db-shm`，或先停服务再复制。
- 上传资源：`web/assets/`。
- 站点静态资源：`web/geogebra/questions/`（题目演示动画）。
- 日志：PM2 配置中的 `logs/pm2-out.log` 与 `logs/pm2-error.log`。
- 日常重启：`pm2 restart physics-lab`。
- 全量回归：`cd cms-backend && node --test --test-concurrency=1 test/*.test.js`。

## 8. 常见问题

- **`node:sqlite` 实验性警告**：Node 22 正常现象，不影响运行。
- **管理端 401**：令牌失效或 `AUTH_SECRET` 改变，重新登录；确认环境变量生效后重启。
- **首页演示为空**：检查第 3 步脚本是否执行，内容状态需为 published。
- **中文动画文件名 404**：当前题目演示已改为 ASCII 文件名；教材章资源路径已支持 URL 解码。
- **`pm2: command not found`**：见 `BAOTA_DEPLOY.md` 中的宝塔 PM2 管理器方式。
