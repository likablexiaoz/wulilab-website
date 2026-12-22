# 物理动画实验室（www.wulilab.cn）

面向高中物理教学的互动动画网站：1079 个按教材章节整理的物理动画演示，配套五步讲解、知识点分类、课程 / 章节地图 / 学习路径、PhET 仿真库、题目演示，以及「班主任 · 个人云工作台」与 PWA / Android App。

## 目录结构

| 路径 | 说明 |
|---|---|
| `web/` | 前台页面（HTML / CSS / JS / 图标 / 缩略图 / PWA 清单 / Service Worker / APK 下载） |
| `cms-backend/` | Node.js 22 服务（`server.js` + `src/` 路由与 SQLite 数据层 + `admin/` 管理端 + `test/` 回归测试） |
| `DESIGN.md` | 设计系统与功能演进文档（附录 A–M） |
| `BAOTA_DEPLOY.md` / `DEPLOY.md` | 宝塔与服务器部署说明 |
| `ecosystem.config.cjs` | PM2 进程配置 |

## 本地运行

```bash
node --version   # 需要 Node.js 22+（使用内置 node:sqlite）
node cms-backend/server.js
# 首页：http://127.0.0.1:8787/
# 管理端：http://127.0.0.1:8787/admin
# API：http://127.0.0.1:8787/api
```

运行回归测试：

```bash
for f in cms-backend/test/*.test.js; do node "$f"; done
```

## 未纳入本仓库的内容

- `cms-backend/data/`：SQLite 数据库与用户数据，涉及账号隐私，部署时单独备份恢复。
- `web/phet/`、`web/geogebra/`：约 560MB 的第三方离线仿真 / 绘图引擎，部署时从线上环境同步。
- `app/`：Android 原生壳工程，见独立仓库 `wulilab-android-app`。
- 整站部署压缩包与 `.workbuddy/` 工作区文件。
