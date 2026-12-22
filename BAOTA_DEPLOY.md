# 宝塔面板部署指南（物理教学动画演示网站）

> 本项目的部署方式：宝塔装 Node 22 + PM2 守护 + 网站反向代理。零 npm 依赖，无需 npm install。
> 全程在宝塔面板图形界面 + 终端完成，约 10 分钟。

## 一、前置：安装 Node 22（关键）

本项目使用 Node 22 内置的 `node:sqlite`，**Node 版本必须 ≥ 22**，宝塔软件商店默认版本可能偏低。

1. 宝塔左侧 → **软件商店** → 搜索 **Node版本管理器** → 安装
2. 打开 Node版本管理器 → 安装 **Node 22.x**（选 LTS 版本）
3. 切换全局 Node 版本为 22，终端验证：

   ```bash
   node -v    # 应显示 v22.x.x
   ```

> 若 Node版本管理器装不了 22，可在终端用官方源手动安装（软件商店 → 终端）：
> ```bash
> curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
> apt install -y nodejs && node -v
> ```

## 二、上传代码

1. 宝塔左侧 → **文件** → 进入 `/www/wwwroot/`
2. 新建目录 `physics-lab`，上传 `physics-lab-deploy.zip` 到该目录
3. 右键 zip → **解压**，得到 `cms-backend/`、`web/`、`physics-demo/`、`DEPLOY.md`、`BAOTA_DEPLOY.md`
4. 把 `ecosystem.config.cjs` 也上传到 `/www/wwwroot/physics-lab/`（与三个目录同级）

最终结构：
```
/www/wwwroot/physics-lab/
  ecosystem.config.cjs
  cms-backend/   web/   physics-demo/   DEPLOY.md
```

## 三、修改配置（上线前必做）

1. 宝塔文件管理器打开 `ecosystem.config.cjs`，修改以下项：
   - `AUTH_SECRET`：改成一长串随机字符串（如 32 位以上字母数字）
   - `ADMIN_PASSWORD`：改成强密码
   - `ADMIN_USER`：可保留 admin，也可改
   - `SITE_URL`：改成正式域名，例如 `https://physics.example.com`（不带尾部斜杠），用于站点地图与 canonical
   - `REGISTER_TEACHER_CODE`：教师注册邀请码，当前默认 `8888`，上线前建议改成自己的随机串；也可登录后台「用户 → 注册模块」修改
   - `REGISTRATION_ENABLED`：是否开放公开注册，`true` / `false`
2. 保存。

> 注意：默认管理员在**数据库首次创建时**写入。若之前已启动过服务并建库，改这里不会生效，需到管理端改密码或删库重建。

## 四、PM2 启动项目

### 方式 A：宝塔 PM2 管理器（推荐，图形化）
1. 软件商店 → 安装 **PM2管理器**
2. 打开 PM2管理器 → **添加项目**：
   - 项目名称：`physics-lab`
   - 运行目录：`/www/wwwroot/physics-lab`
   - 启动文件：`ecosystem.config.cjs`（选配置文件方式）
   - 若只能选启动文件，则选 `cms-backend/server.js`，并把「运行目录」设为 `/www/wwwroot/physics-lab/cms-backend`
3. 启动，确认状态为 online

### 方式 B：终端 PM2
在宝塔终端执行：
```bash
cd /www/wwwroot/physics-lab
mkdir -p logs                 # PM2 日志目录
pm2 start ecosystem.config.cjs
pm2 save                      # 保存进程列表
pm2 startup                   # 生成并设置开机自启（按提示执行输出的命令）
```

### 验证服务
终端执行：
```bash
curl http://127.0.0.1:8787/api/health
```
返回 `{"code":0,...,"data":{"status":"up"}}` 即成功。

## 五、初始化业务数据（首次部署执行一次）

服务启动并确认 `/api/health` 正常后，在宝塔终端执行：

```bash
cd /www/wwwroot/physics-lab/cms-backend

node scripts/import-geogebra-chapters.js --apply  # 27 个教材章资源
node scripts/tag-by-book.js                       # 册次标签
node scripts/generate-demo-steps.js               # 分步讲解
node scripts/remove-demos.js                      # 移除三个指定演示
node scripts/rename-textbook-demos.js             # 教材演示按册次章命名
node scripts/import-question-demos.js             # 8 个题目演示动画
node scripts/rename-question-demos.js             # 题目演示文件名编码
node scripts/seed-highschool-courses.js           # 6 门高中课程与 27 个章节
```

脚本均可重复执行；已有数据会跳过或更新，不会重复生成。执行完成后重启一次服务：

```bash
pm2 restart physics-lab
```

验证：`/courses` 应显示 6 门高中课程，`/learn` 应显示 8 个题目演示；`/login` 与 `/register` 应正常打开。

## 六、创建网站 + 反向代理

1. 宝塔左侧 → **网站** → **添加站点**
   - 域名：填你的域名（或先用服务器 IP）
   - 根目录：默认即可（如 `/www/wwwroot/你的域名`）
   - PHP版本：**纯静态**
2. 站点设置 → **反向代理** → **添加反向代理**
   - 代理名称：`physics-lab`
   - 目标 URL：`http://127.0.0.1:8787`
   - 发送域名：`$host`
   - 保存
3. 浏览器访问你的域名，应看到站点首页。

> 伪静态由 Node 服务内部处理（`/demo/429`、`/course/1`、`/login` 等），**不要在宝塔里额外添加重写规则**；反向代理把请求原样转发到 8787 即可。旧链接 `?id=` 会自动 301 到伪静态地址。

## 七、端口与防火墙

- Node 服务监听 `127.0.0.1:8787`，**不需要**对外开放 8787（通过宝塔 80/443 反代访问）
- 云服务器安全组放行 **80**、**443**（宝塔面板端口也需放行，用于管理）
- 若想直接用 `IP:8787` 访问，需把 `ecosystem.config.cjs` 的 HOST 改为 `0.0.0.0`，并在安全组放行 8787（不推荐，建议走反代）

## 八、HTTPS（推荐）

站点设置 → **SSL** → **Let's Encrypt** → 申请并开启 **强制 HTTPS**。

## 九、常见问题

| 现象 | 原因与处理 |
|---|---|
| Node 服务报 `node:sqlite` 相关错误 | Node 版本低于 22，升级到 22+ |
| `pm2: command not found` | 见下方「PM2 命令找不到」专项处理 |

### 「pm2: command not found」专项处理（推荐方式一）

**方式一（推荐，绕开命令行）**：不用终端敲 `pm2` 命令，改用宝塔面板图形界面：
1. 软件商店 → 安装 **PM2管理器** 插件
2. 打开 PM2管理器 → 添加项目 → 运行目录选 `/www/wwwroot/physics-lab`，启动文件选 `ecosystem.config.cjs`
3. 面板内点启动即可，全程不需要 pm2 命令

**方式二（坚持用终端）**：先安装 PM2，再处理 PATH（宝塔 Node版本管理器的全局包按版本隔离）：
```bash
# 1. 确认当前 Node/npm 版本
node -v && npm -v

# 2. 全局安装 PM2
npm install -g pm2

# 3. 验证（若仍找不到，说明 pm2 不在 PATH）
pm2 -v
which pm2
```
若第 3 步 `pm2 -v` 仍提示找不到，把 pm2 所在目录加入 PATH：
```bash
# 找到 pm2 实际路径（通常在 Node 版本目录的 bin 或 lib/node_modules/pm2/bin）
npm root -g
# 假设输出 /www/server/nodejs/v22.x.x/lib/node_modules
echo 'export PATH=$PATH:/www/server/nodejs/v22.x.x/bin:/www/server/nodejs/v22.x.x/lib/node_modules/pm2/bin' >> ~/.bashrc
source ~/.bashrc
pm2 -v    # 再次验证
```
> 注意：若之后在宝塔里切换了 Node 版本，全局安装的 PM2 会"消失"，需在新版本下重新安装，或改用方式一的面板管理。

**验证服务本身是否正常**（与 PM2 无关，先确认 Node 能跑）：
```bash
cd /www/wwwroot/physics-lab/cms-backend
HOST=127.0.0.1 PORT=8787 node server.js
curl http://127.0.0.1:8787/api/health   # 返回 code:0 即服务正常
```
只要这一步能跑通，用哪种方式守护进程都可以。
| 访问域名 502 | Node 服务未启动，或反代目标端口不匹配；检查 `curl 127.0.0.1:8787` |
| 管理端接口 401 | 令牌失效或 `AUTH_SECRET` 变更，重新登录；确认 PM2 环境变量已生效后重启 |
| 教师注册提示邀请码错误 | 使用后台「用户 → 注册模块」里显示的邀请码，或 `ecosystem.config.cjs` 中的 `REGISTER_TEACHER_CODE`，改后需重启服务 |
| 找不到登录入口 | 前台右上角未登录时显示“登录”，页脚也有入口；统一地址为 `/login` |
| 首页演示为空 | 未执行第五步初始化脚本，或内容 status 非 published |
| 上传 ZIP 动画不显示 | 确认包内入口页，且 `/assets/` 目录可写 |
| 重启后数据丢失 | 数据库在 `cms-backend/data/cms.db`，确认该目录未被清理；备份时连同 `.db-wal/.db-shm` 一起 |

## 十、日常运维

- 重启服务：`pm2 restart physics-lab`
- 查看日志：`pm2 logs physics-lab`
- 备份：打包 `cms-backend/data/` 与 `web/assets/` 即可
- 更新代码：上传新文件覆盖 → `pm2 restart physics-lab`（数据结构变更需先备份数据库）
