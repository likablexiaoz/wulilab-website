# DESIGN.md — 物理动画实验室设计系统

> 本项目设计系统由 `ui-ux-pro-max` 本地设计引擎与 `awesome-design-md` 参考库共同推导。
> 参考来源：Linear、Supabase、Cohere 的 DESIGN.md 设计语言。
> 本文件给 AI 编码代理和开发者阅读，定义站点“看起来怎么样、为什么这样看、如何实现”。

---

## 1. Visual Theme & Atmosphere

### 设计定位

**精密教学实验室**（Precise Learning Lab）

不是消费级娱乐产品，也不是冷冰冰的企业后台，而是一个面向高中物理教学的互动实验室：

- 像 Linear 一样克制、精密、有工程感
- 像 Supabase 一样使用稀缺主色作为视觉事件
- 像 Cohere 一样用紧凑大标题和编辑式留白建立可信度

### 核心气质

- 深色实验室底色
- 清晰的信息层级
- 低饱和表面 + 稀缺荧光绿强调
- 1px 细描边建立秩序
- 不做弥散渐变、不做点阵数字、不做装饰性卡片堆叠

### 明确不采用

上一版 Aurora Dashboard 的以下做法不再使用：

- 大面积弥散渐变背景
- 点阵数字组件
- 半透明玻璃卡片堆叠
- 为“炫酷”而增加的动态装饰

原因：当前站点本身已有星辰动效和大面积内容卡片，再叠加装饰会削弱教学内容的清晰度。

---

## 2. Color Palette & Roles

全站统一为一套「森林绿」色彩体系（与首页 Bento 皮肤、PhET、用户后台、班主任工作台、管理员后台一致）：
浅色为森林绿浅底 + 深绿主色，深色为深墨绿底 + 荧光青绿。真实令牌定义在 `web/css/tokens.css`（基准）、`web/css/theme.css`（明暗覆盖）、`web/css/bento-lab.css`，组件只引用变量，不新增色相。

### 暗色主题（默认）

| 角色 | Token | 值 | 用途 |
|---|---|---|---|
| 画布 | `--bg` | `#0a120e` | 页面背景 |
| 表面 1 | `--surface` | `#101c16` | 常规卡片、面板 |
| 表面 2 | `--surface-2` | `#15251c` | 悬浮层、输入框、次级面板 |
| 细线 | `--border` | `rgba(126, 224, 160, .16)` | 卡片边框、分隔线 |
| 主文字 | `--text-1` | `#ECF7EF` | 标题、正文 |
| 次级文字 | `--text-2` | `#C7DACD` | 说明文字 |
| 辅助文字 | `--text-3` | `#9AB3A3` | 元信息、脚注 |
| 品牌主色 | `--primary` | `#58E481` | 主按钮、关键状态、焦点 |
| 荧光强调 | `--accent` | `#0DF250` | 渐变终点、激活强调（少量） |
| 按钮文字 | `--btn-ink` | `#05210f` | 荧光绿按钮上的深色文字 |
| 分类强调 | `--c-green/orange/red/violet/sky/pink` | `#58E481 / #FBBF24 / #FB7185 / #A78BFA / #5EEAD4 / #F472B6` | 语义标签、统计分类 |

### 亮色主题

| 角色 | Token | 值 |
|---|---|---|
| 画布 | `--bg` | `#F4FAF6` |
| 表面 | `--surface` | `#FFFFFF` |
| 表面 2 | `--surface-2` | `#EEF6F0` |
| 细线 | `--border` | `#D3E5D8` |
| 主文字 | `--text-1` | `#023C2D` |
| 次级文字 | `--text-2` | `#3B564A` |
| 辅助文字 | `--text-3` | `#5F7769` |
| 品牌主色 | `--primary` | `#147A4E` |
| 辅色 | `--accent` | `#0B6840` |
| 按钮文字 | `--btn-ink` | `#FFFFFF` |
| 分类强调 | `--c-green/orange/red/violet/sky/pink` | `#147A4E / #B45309 / #DC2626 / #6D28D9 / #0E7490 / #BE185D` |

### 颜色规则

- 主色只用于主 CTA、焦点和关键状态，不做大面积背景；卡片、页头、表格保持中性表面。
- 深色主题的荧光绿按钮使用深色文字（`--btn-ink: #05210f`）；亮色主题的深绿按钮使用白色文字（`--btn-ink: #FFFFFF`），两者对比度均 ≥ 4.5:1。
- 分类色（绿 / 青 / 琥珀 / 紫 / 粉）用于分组与数据可视化，不替代语义状态色。
- 状态色只用于状态语义，不作为普通按钮颜色。
- 独立页面（`headteacher.html` 班主任工作台、管理员后台）使用同一套森林绿主色与中性色，仅旧版语义色保留。
- 浏览器主题色随主题切换：深色 `#0a120e`、亮色 `#147a4e`（`layout.js` 同步 `meta[name="theme-color"]`）。

---

## 3. Typography Rules

### 字体族

不引入外部字体，使用系统字体栈：

```css
--font-sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
--font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace;
```

### 字号阶梯

| Token | 字号 | 字重 | 行高 | 字距 | 用途 |
|---|---:|---:|---:|---:|---|
| `display-xl` | 56px | 600 | 1.1 | -0.03em | 首页大标题 |
| `display-lg` | 40px | 600 | 1.15 | -0.02em | 页面主标题 |
| `heading-lg` | 24px | 600 | 1.3 | -0.01em | 区块标题 |
| `heading-md` | 20px | 600 | 1.4 | 0 | 卡片标题 |
| `body-lg` | 18px | 400 | 1.7 | 0 | 介绍段落 |
| `body` | 16px | 400 | 1.65 | 0 | 正文 |
| `body-sm` | 14px | 400 | 1.6 | 0 | 辅助说明 |
| `caption` | 12px | 400 | 1.5 | 0 | 元信息 |
| `mono` | 13px | 400 | 1.5 | 0 | 编号、代码、状态 |

### 字体原则

- 展示标题使用 600 字重，不使用 700 以上。
- 大标题使用负字距，形成精密感。
- 正文行高不低于 1.6，便于教学阅读。
- 移动端正文不小于 16px。
- 标签、按钮、正文不依赖颜色单独传达信息。

---

## 4. Spacing & Radius

### 间距

基础单位：8px。

```text
4 / 8 / 12 / 16 / 24 / 32 / 48 / 64
```

- 卡片内边距：16–24px
- 区块间距：32–48px
- 页面左右留白：16–24px
- 表单控件间距：8–12px

### 圆角

| Token | 值 | 用途 |
|---|---:|---|
| `radius-sm` | 6px | 按钮、输入框 |
| `radius-md` | 10px | 小卡片、标签 |
| `radius-lg` | 14px | 内容卡片 |
| `radius-xl` | 20px | 大面板 |
| `radius-pill` | 999px | 状态徽标、Tab |

规则：

- 按钮和输入框固定 6px，不做 pill 按钮。
- 内容卡片 14px，保持克制。
- pill 只用于状态、标签、Tab。

---

## 5. Component Stylings

### Button

#### Primary

```css
background: var(--brand);
color: var(--brand-ink);
border-radius: 6px;
min-height: 40px;
padding: 8px 16px;
font-weight: 600;
```

#### Secondary

```css
background: var(--surface-2);
color: var(--ink);
border: 1px solid var(--hairline);
border-radius: 6px;
```

#### Ghost / Text

```css
background: transparent;
color: var(--ink-2);
border: 0;
```

#### Danger

```css
color: var(--danger);
border-color: rgba(248,113,113,.36);
background: rgba(248,113,113,.08);
```

### Card

```css
background: var(--surface-1);
border: 1px solid var(--hairline);
border-radius: var(--radius-lg);
box-shadow: none;
```

- 普通卡片不使用彩色渐变。
- 重点卡片用 `--surface-2` 或左侧细线强调，不用大阴影。
- 卡片内部靠留白和分隔线建立层级。

### Input

```css
min-height: 44px;
font-size: 16px;
background: var(--surface-2);
border: 1px solid var(--hairline);
border-radius: 6px;
color: var(--ink);
```

Focus 状态：

```css
outline: 2px solid rgba(200,245,66,.35);
outline-offset: 2px;
border-color: var(--brand);
```

### Table

- 表头 sticky。
- 行高适中，不用过密行距。
- 操作按钮统一右对齐。
- 危险操作使用 danger 样式。
- 窄屏允许横向滚动，或者转卡片列表。

### Badge / Tag

- 使用 pill。
- 低饱和背景 + 对应语义文字色。
- 不用亮色大块背景。

### Navigation

- 顶栏固定，1px 底边。
- 当前页使用品牌色下划线或文字高亮，不使用大色块。
- 导航项保持紧凑，避免一行过多时拥挤。
- 移动端折叠为汉堡菜单或横向滚动条。

---

## 6. Layout Principles

### 公共站点

- 最大宽度：1440px。
- 顶部大标题 + 导语 + 留白。
- 内容区采用 12 栏网格。
- 卡片跨度常为 4 / 6 / 8 栏。
- 内容阅读宽度控制在 70ch 内。
- 两侧环境动效保持低亮度，不抢正文。

### 后台管理

- 最大宽度：1280px。
- 顶部导航 sticky。
- 工具条：左侧筛选，右侧主操作。
- 表单抽屉宽度 420px，移动端全屏。
- 表格页面保持高密度，但按钮、输入框仍满足可点击性。

### 数据看板

不采用上一版 Aurora 的装饰化方案。

推荐结构：

1. 顶部标题 + 数据更新时间 + 刷新按钮
2. KPI 一行：4–6 个指标
3. 中间：趋势图 + 分布图
4. 下方：列表 + 最近活动
5. 图表使用内联 SVG，避免大型第三方图表库

---

## 7. Depth & Elevation

层级通过表面色和细线建立，不通过重阴影。

| 层级 | 处理 |
|---|---|
| L0 | 画布背景 |
| L1 | `--surface-1` + hairline |
| L2 | `--surface-2` + hairline |
| L3 | `--surface-3` + 更强调细线 |
| Focus | 2px 品牌色焦点环 |

阴影仅用于弹层、抽屉、下拉菜单，普通卡片不使用。

---

## 8. Responsive Behavior

| 断点 | 行为 |
|---|---|
| ≥ 1440px | 完整 12 栏布局 |
| 1024–1439px | 内容区保持最大宽度，卡片适当压缩 |
| 768–1023px | 两列卡片，导航收紧 |
| < 768px | 单列，按钮≥44px，正文≥16px |

移动端规则：

- 表格改卡片或横向滚动。
- 抽屉全屏。
- 表单单列。
- 首页大标题降至 28–32px。
- 不允许横向溢出。

---

## 9. Do's and Don'ts

### Do

- 保持深色实验室底色。
- 品牌绿只用于关键动作与焦点。
- 用 1px 描边和表面层级建立秩序。
- 文字大、行高足、对比清晰。
- 图表简洁，不发明无意义数据。
- 所有交互元素有可见焦点。
- 按钮有明确主次。

### Don't

- 不要大面积渐变背景。
- 不要点阵数字。
- 不要玻璃拟态堆叠。
- 不要 emoji 当图标。
- 不要在品牌绿按钮上用白字。
- 不要无依据地增加动画。
- 不要只靠颜色传达状态。

---

## 10. Agent Prompt Guide

给 AI 编码代理的简短提示：

```text
按照项目根目录 DESIGN.md 实施 UI。

保持“精密教学实验室”风格：深色画布、稀缺品牌绿、细描边、6px 按钮圆角、14px 卡片圆角、16px 正文、无外部字体、无大面积渐变、无点阵数字、无玻璃拟态堆叠。

优先修复：
1. 按钮主次与焦点样式
2. 表单输入可读性与 16px 字号
3. 卡片表面层级与细描边
4. 表格操作按钮与移动端适配
5. 后台导航密度

不得修改后端数据语义，不得为了视觉效果牺牲教学信息清晰度。
```

---

## 11. 参考来源

- Linear DESIGN.md：近黑画布、四级表面、hairline、稀缺强调色、精密排版
- Supabase DESIGN.md：白色画布、翡翠绿稀缺使用、按钮文字近黑、6px 圆角
- Cohere DESIGN.md：大字号紧凑标题、编辑式留白、深绿/深蓝产品频段、pill CTA

本文件为项目定制版本，不直接复制任何品牌设计系统。

---

## 附录 A：从 6 张参考图提炼的提示词方法

### A.1 核心逻辑

- 用户只给“高级感 / 质感 / 精致”这类感觉，AI 往往只能给出平均值。
- 用户给出明确技术栈、材质、布局、组件与状态，AI 才能稳定给出质感。
- 指令顺序：**先技术，后感觉；先结构，后视觉；先规范，后页面。**

### A.2 四层指令体系

1. **材质底盘 CSS**
   - 颜色体系与对比度
   - 字体、字号、行高
   - 留白、节奏、层级
   - 圆角、边框、阴影、背景
   - 关键词：`backdrop-blur`、`soft shadow`、`subtle border`

2. **呼吸节奏 / 动效**
   - `hover feedback`
   - `scroll reveal`
   - `micro-interactions`
   - 动效只用于引导注意力，不做炫技

3. **空间纵深 / 3D**
   - `particle field`
   - `3D orb`
   - `shader gradient`
   - 后台仅少量使用，避免影响信息密度

4. **产品规范 / 组件**
   - Design System
   - 一致性、可复用性
   - 视觉规范、布局规范、状态规范
   - 可访问性、响应式、文档化

### A.3 可复制提示词模板

```text
先不要生成完整页面。

请按以下四层为我建立后台管理界面的设计规范，技术栈为原生 HTML + CSS + JS，零外部依赖：

1. 材质底盘：
   - 浅色画布，低饱和背景
   - 半透明表面 backdrop-blur
   - 1px 细描边
   - 柔和阴影
   - 主色使用荧光绿，仅用于焦点与关键动作
   - 明确颜色、字体、字号、行高、间距、圆角、描边、阴影

2. 呼吸节奏：
   - 只定义 hover feedback、focus feedback、micro-interactions
   - 动效时长控制在 120–240ms
   - 不使用大幅弹跳和滚动炫技

3. 空间纵深：
   - 后台只保留极弱径向渐变和局部光晕
   - 不做大面积 3D 装饰
   - 空状态可有轻量粒子/轨道暗示

4. 产品规范：
   - 按钮、输入框、卡片、表格、标签、抽屉、Toast、Modal
   - 每个组件必须定义默认 / hover / focus / active / disabled 状态
   - 满足键盘可达、可见焦点、16px 输入字号、44px 触控目标

最后再按这套规范改造后台首页、统计页、用户管理页。
不允许引入外部框架、CDN、字体库或图表库。
```

### A.4 后 5 张看板图的启发

- 左侧导航 + 主内容区的稳定框架
- 顶部 KPI 卡片一行，数字大而清晰
- 中部趋势图 + 任务/排行榜分栏
- 底部表格或列表使用细线分隔
- 柔和浅色背景 + 局部彩色卡片
- 环形进度、柱状图、折线图只表达真实数据，不堆装饰

---

## 附录 B：主页「功能总览」板块（Feature Hub）

实现文件：`web/css/feature-hub.css`、`web/js/feature-hub.js`、`web/images/features/*.jpg`，生成脚本 `cms-backend/scripts/screenshot-features.js`。

- **定位**：紧跟首屏 Hero 之后（`#featureHub`），首页仅保留 Hero 与「功能总览」两段；首屏 Hero 提供「全部功能一览 ↓」锚点入口。原首页的分类快捷入口、搜索、推荐演示、课程、公告、继续学习等模块已移除。
- **视觉方向**：按 ui-ux-pro-max 引擎（Data/Dashboard · Bento Grid · HUD）与 4 张深色霓虹青绿参考图升级：深墨绿底 + 细网格纹理、霓虹渐变标题强调词、荧光青绿主按钮、大数字数据卡、点阵分布图、彩色分类卡片与底部 CTA。首页令牌 `--hp-*` 仅作用于 `body.home-page`。
- **结构**：Hero 首屏（胶囊眉题 → 霓虹标题 → 说明 → 4 个快捷功能胶囊 → 3 个操作按钮 → 3 张数据卡 + 右侧发光轮播框）→ 功能总览（居中标题 + 4 个快捷入口胶囊 → 4 张 Bento 数据卡（1079 动画 / 20+ 管理模块 / 148 个 PhET 点阵分布 / 4 类板块进度条）→ 分类筛选胶囊 → 14 张功能卡片（1 张 2 列宽卡 + 13 张标准卡，按分类着色）→ 底部 5 组「常用按钮速览」→ 底部渐变 CTA）。
- **数据可视化**：`#fhMatrix` 由 `feature-hub.js` 按学科生成 148 个点（物理 90 / 数学与统计 40 / 化学 11 / 生物 6 / 地球与空间 1），30 列 5 行，颜色与图例一一对应；无脚本时仍保留 `aria-label` 文字描述。
- **内容范围**：动画演示、知识点分类、系统课程、学习路径、章节地图（学习探索）；PhET 仿真库、题目演示、演示编排器（互动实验）；班主任工作台、教学公告、管理员后台（教学管理）；用户后台、统一登录、注册账号（账号服务）。
- **配图**：全部为真实页面截图（960×600 JPEG，约 33–72KB/张），由 `node cms-backend/scripts/screenshot-features.js` 批量生成；演示页用 CDP 等动画就绪后截图，其余卡片 `loading="lazy"`。
- **令牌**：独立 `--fh-*` 变量。深色默认 `--fh-green: #58E481` / `--fh-accent: #0DF250` / 卡片底 `#101c16`；亮色覆盖为 `--fh-green: #147a4e` / 白底 `#ffffff`，正文与按钮对比度均 ≥ 4.5:1。分类强调色：学习探索绿、互动实验青、教学管理琥珀、账号服务紫。
- **交互**：筛选胶囊按 `data-group` 显隐卡片并更新计数；支持 `?group=lab` 直达分类；卡片悬停上浮并按分类发光；未启用脚本时全部卡片仍静态可读（点阵保留文字说明）。
- **两侧留白**：桌面端（>1200px）版心两侧留白按首页参考截图设为 `--page-gutter: clamp(64px, 6vw, 120px)`（1920 宽约 108–115px/侧，内容约 1690px），Header、Hero、功能总览与 Footer 共用同一版心左边界；平板 60px、移动端 16px 不变。
- **响应式**：>1180px 卡片三列（宽卡占两列）、Bento 数据区两列；≤1180px 卡片两列；≤860px Bento 单列；≤768px Hero 单列堆叠、轮播框 16:11；≤720px 筛选条横向滚动、宽卡恢复上图下文；480–720px 卡片双列，≤480px 卡片单列并缩小轮播字幕与控制按钮；`prefers-reduced-motion` 下取消位移与缩放。

---

## 附录 C：登录页分层皮肤（Login）

实现文件：`web/login.html`、`web/css/theme.css`（文末「登录页分层皮肤」段）、`web/js/layout.js`（主题色）、`cms-backend/admin/login.html`（后台跳转加载页）、`web/__local_admin_login.html`。

- **定位**：登录页固定**浅色森林绿**视觉，不使用黑色深底，也不受明暗主题影响；与首页霓虹青绿、后台深绿导航共用同一套绿色系。
- **背景分层**：浅薄荷底（`#F4FAF6 → #EDF7F0 → #E9F4EC`）+ 左上薄荷青、右上浅绿、右下青绿、左下琥珀四层淡彩径向光晕 + 56px 淡绿细网格纹理。
- **左侧介绍**：白底描边胶囊眉题（深绿圆点）、深绿标题 + `#023C2D → #147A4E → #0E7490` 渐变强调词、白底彩色数据小卡（1079 绿 / 148 PhET 青 / 20+ 模块琥珀）、三张白底玻璃角色胶囊（绿 / 青 / 琥珀彩色编号）。
- **右侧登录卡**：白色玻璃面板（22px 圆角）+ 顶部绿→青渐变光条 + 右上薄荷柔光；白底胶囊眉标、白底输入框（`#CFE2D3` 细边，聚焦 `#147A4E` + 柔光环）；主按钮为绿→青渐变（`#147A4E → #0B6840 → #0E7490`）配白色文字；错误提示为浅玫红底深红字。
- **对比度**：正文 `#3B564A` / 白底、标题 `#023C2D` / 浅薄荷底均 ≥ 4.5:1；主按钮白字 / 深绿 ≥ 4.5:1。
- **响应式**：≤900px 单列堆叠，≤480px 缩小标题、数据卡与卡片内边距；`prefers-reduced-motion` 取消位移与过渡。
- **主题色**：`layout.js` 同步 `meta[name="theme-color"]`，登录页固定 `#f4faf6`。
- **后台登录跳转页**：`/admin/login.html` 改为浅色森林绿加载卡片（渐变校徽、旋转指示、渐变登录按钮），仍自动 `location.replace('/login?next=/admin')`。

---

## 附录 D：管理员后台侧边导航（Forest Admin v2）

实现文件：`cms-backend/admin/forest-admin.css`（最后加载的统一皮肤）、`auth-client.js`（导航渲染 / 图标 / 抽屉开关）、10 个后台页面 HTML、`admin-premium.css`、`tcloud.css`、`stats.css`、`stats-app.js`、`stats.html`。

- **参考与依据**：森林绿仪表盘灵感图（`#E1ECE2 / #9BE6B8 / #023C2D / #B9EE9A / #495952`）+ ui-ux-pro-max Data/Dashboard 风格（Sidebar nav → KPI row → charts → data table，卡片栅格、sparklines、粘性表头）。
- **布局**：`.admin-shell` 双列网格 = 左侧 240px 深绿粘性侧栏 + 右侧工作区；窄屏 ≤1024px 侧栏转为抽屉（汉堡按钮 `#sideToggle`、遮罩 `#sideBackdrop`、Esc / 点击导航自动收起）。
- **侧边导航**：品牌区（荧光绿圆角「物」标识 + 物理动画实验室 / CMS 内容管理）；`.side-nav` 由 `auth-client.js` 按单一事实源渲染，分为「内容运营 / 教学与治理 / 站点」三组，每项带线性 SVG 图标；选中项为荧光青绿渐变胶囊 + 深绿文字；「查看站点」为描边胶囊；底部 `.side-foot` 注入个人设置 / 退出登录按钮。
- **顶栏**：64px 轻玻璃粘性栏，左侧汉堡按钮 + 面包屑（运营后台 / 当前页面），右侧 API 状态胶囊（带状态点）与「查看站点」渐变按钮。
- **色彩分层**：浅薄荷渐变画布（多层径向光晕）；白色 92% 玻璃卡片 + 18px 圆角 + 柔阴影；Hero 薄荷/荧光绿渐变横幅 + 环形装饰；KPI / 统计卡顶部彩色光条（深绿 / 青绿 / 琥珀 / 紫）；状态徽章、按钮、输入聚焦、侧栏选中均按同一套绿系与语义色；表格悬停浅绿、表头薄荷渐变。
- **数据可视化**：统计页趋势图四序列配色统一为收藏绿 `#147A4E`、笔记青 `#0E7490`、作答琥珀 `#B45309`、内容紫 `#6D28D9`；分类分布条为荧光绿 → 森林绿渐变。
- **兼容**：保留 `.topbar`、`.top-actions`、`.top-link.site-link`、`#apiBadge`、`.stats`、`.stat.total/published/draft/archived`、`.kpi.c-blue/green/amber/purple` 等既有类名与 ID；旧皮肤（style / tcloud / premium）统一在 `forest-admin.css` 中覆盖。
- **资源版本**：`forest-admin.css?v=fa3`、`tcloud.css?v=tc2`、`admin-premium.css?v=ap3`、`design-system.css?v=ds3`、`auth-client.js?v=btn3`。


---

## 附录 E：学生 / 教师用户后台侧边导航（Profile）

实现文件：`web/profile.html`、`web/css/forest-profile.css?forest=4`、`web/js/profile-app.js?v=account5`。

- **定位**：`/profile` 同时服务学生与教师；与管理后台一致，把原来的顶部横向 Tab 改为左侧深绿导航栏，内容区在右侧。
- **布局**：`.profile-shell` 双列 = 236px 侧栏 + 内容区；桌面端侧栏 `position: sticky`，吸附在全局页头下方。
- **侧栏**：品牌区（荧光绿「物」标识 + 用户后台 / 学生 · 教师学习中心）；「学习中心」6 项带线性 SVG 图标的导航——学习进度、收藏夹、笔记、学习轨迹、错题本、学习工具，选中态为荧光青绿渐变胶囊；「快捷入口」含返回首页，教师/管理员登录后显示「班主任工作台」，管理员额外显示「管理后台」。
- **交互**：仍复用原 `.ptab[data-tab]` 切换逻辑与 `aria-selected`；≤1024px 侧栏转为固定抽屉（顶部「后台导航」按钮 `#profileSideToggle`、遮罩 `#profileSideBackdrop`、Esc / 点击 Tab 自动收起），抽屉从全局页头下方展开。
- **配色**：沿用 `body.profile-page` 森林绿令牌（`#023C2D / #9BE6B8 / #B9EE9A / #495952`），与管理员后台、首页浅色主题同一视觉语言。

---

## 附录 F：反爬取 / 防盗链与动画源码加密保护

实现文件：`cms-backend/src/shield.js`（反爬层）、`cms-backend/src/protect.js`（源码加密与受控下发）、`cms-backend/server.js`、`cms-backend/src/router.js`、`cms-backend/src/asset-router.js`、`web/js/shield.js`、`web/js/protect.js`、`web/demo.html`、`web/learn.html`、`web/phet.html`。

### 1. 源码加密与受控下发
- **公开接口脱敏**：`/api/contents` 与 `/api/contents/:id` 对匿名 / 学生隐藏 `html_code`，仅返回安全缩略引用 `demo_thumb`、`demo_geogebra`、`demo_protected`；只有具备 `content:write` 的管理员 / 教师令牌可读源码用于编辑。
- **短时签名票据**：`GET /api/shield/ticket?content_id=` 或 `?src=/geogebra/...` 签发 180 秒 HMAC 票据，绑定内容 ID / 源文件路径 + 浏览器 UA 哈希；篡改或过期返回 403。
- **AES-256-GCM 加密下发**：`/protected/contents/:id/view` 与 `/protected/source?src=&t=` 用票据派生密钥（`SHA-256('pl-shield-v1:' + token)`）加密 HTML 源码，返回自解密加载壳；前端用 WebCrypto 解密后通过 `postMessage` 交给父页面写入 iframe `srcdoc`（新窗口使用绝对 `<base>` + Blob 导航），源码明文不出现在响应中。
- **GeoGebra 源码封口**：`/geogebra/demos/*.html`、`/geogebra/questions/*.html`、`/geogebra/bx*.html` 直链一律 403，仅 `/geogebra/GeoGebra/*` 运行时引擎公开；数学动画全部经 `/protected/...` 加密视图加载。
- **文件包隔离**：`/assets/cN/...` 需 `view` / `preview` / `source` 票据或对应目录 HttpOnly 短时 Cookie（`__pl_as`，Path 限定 `/assets/cN/`），上传接口预览地址附带短时票据；文件包入口 HTML 同样加密下发并注入绝对 `<base>`。
- **其他引擎页面**：`/physics-demo/*` 与 `/phet/sims/*` 需有效页面凭证 Cookie（`__pl_pg`）+ 站内来源（`Sec-Fetch-Site` 或同源 Referer），阻断直接下载与热链。

### 2. 反爬取 / 防盗链（`shield.js`）
- **全局安全头**：`X-Content-Type-Options: nosniff`、`X-Frame-Options: SAMEORIGIN`、`Referrer-Policy`、`Permissions-Policy`；受保护资源额外 `Cache-Control: private, no-store`、`X-Robots-Tag: noindex, nofollow, noarchive`、`Cross-Origin-Resource-Policy: same-origin`、`Content-Disposition: inline`、`Content-Security-Policy: frame-ancestors 'self'`。
- **自动化工具拦截**：拦截 Scrapy / HTTrack / wget / curl / python-requests / aria2 / IDM / Postman 等 UA（健康检查、robots、sitemap 放行）。
- **敏感路径拦截**：`.git/.env/wp-admin/phpmyadmin` 等探测与 `.zip/.rar/.bak/.sql/.db/.ggb/.map/.php/.exe` 等下载后缀统一 404。
- **蜜罐陷阱**：根站点所有 HTML 响应底部注入不可见链接 `/__trap/crawl`（`aria-hidden`、`tabindex=-1`、`rel=nofollow`）；任何命中者 IP 封禁 24 小时。
- **分桶限流**：页面 600/分钟、API 6000/分钟、受保护源码 600/分钟、登录注册 240/5 分钟；演示页 / 受保护源码 60 秒内超过 100 次触发 10 分钟封禁，返回 429 + `Retry-After`。
- **前端威慑层**：`web/js/protect.js` 在演示区禁用右键另存、拖拽、复制与 Ctrl/Cmd+S / Ctrl+U；受保护动画文档内也注入同样规则与 `user-select:none`、`noindex` 元信息，不影响表单输入与笔记。
- **配置项**：`config.protection`（`SHIELD_ENABLED`、`SHIELD_SECRET` / `AUTH_SECRET`、各项阈值），生产环境请在 `AUTH_SECRET` 或 `SHIELD_SECRET` 配置长随机密钥。
- **边界说明**：浏览器端运行的可视化内容无法做到绝对不可提取（解密后仍需进入 DOM），本方案通过加密传输、短时票据、来源校验、限流、蜜罐、接口脱敏与前端威慑提高抓取/下载成本，适用于教学资源版权保护而非 DRM。

---

## 附录 G：SEO 友好链接重命名与重新编号

实现文件：`cms-backend/src/urls.js`、`cms-backend/src/seo-urls.js`、`cms-backend/src/db.js`、`cms-backend/scripts/generate-seo-slugs.py`、`cms-backend/scripts/apply-seo-slugs.js`、`cms-backend/data/seo-slugs.json`、`cms-backend/server.js`、各仓储 / 前端列表脚本。

- **新链接规范**：详情页统一为「全局顺序编号 + 拼音语义 slug」：
  - 演示：`/demo/<no>-<slug>`，如 `/demo/1-lun-bai-xian-lun-zi-bian-yuan-dian-de-gui-ji`
  - 课程：`/course/<no>-<slug>`，如 `/course/1-bi-xiu-di-yi-ce-yun-dong-yu-li-ji-chu`
  - 题目演示：`/question/<no>-<slug>`，如 `/question/9-tai-kong-li-zi-tan-ce-qi-di-3-wen-dong-tai-yan-shi`
  - 公告：`/notice/<no>-<slug>`
  - 分类：`/category/<slug>`（沿用既有 `bx1-ch1` 等语义 slug）
- **重新编号**：`contents` 按教材册次 → 章节 → 原排序递增分配 `seo_no` 1–1079；`courses` 1–6；`question_demos` 按 `sort_order` 1–10（原本 77/78 的太空粒子/电磁偏转演示改为 9/10）；`announcements` 按发布时间 1..N。URL 中不再暴露数据库自增 ID。
- **数据字段**：`contents / courses / question_demos / announcements` 新增 `seo_no INTEGER`、`seo_slug TEXT` 及唯一索引；`db.js` 自动补列，兼容旧库。`seo-slugs.json` 保存映射（含标题，用于本地/线上库自增 ID 漂移时按标题兜底匹配）。
- **API**：公开内容/课程/题目演示/公告/章节地图/统一搜索响应统一带 `url`；新增 `GET /api/contents/by-seo/:no`、`/api/courses/by-seo/:no`、`/api/question-demos/by-seo/:no`、`/api/announcements/by-seo/:no` 供新地址页面按顺序编号取回内部数据；内部交互与写操作仍用原自增 ID。
- **旧链接 301**：`/demo/<旧ID>`、`/course/<旧ID>`、`/category/<旧ID>`、`/question/<旧ID>`、`/notice/<旧ID>`、`/demo.html?id=` 等旧地址永久 301 到新规范地址（保留 `course`、`vid` 等附加参数）；`/learn?qd=`、`/notices?id=`、`/category?cat=` 同样归一；slug 错误或省略 slug 时 301 到规范 slug。
- **页面脚本**：`demo-render.js` 按 `/demo/<no>-<slug>` 调用 by-seo 接口；`category-app.js` 解析 `/category/<slug>`；`course-app.js`、`question-demo-app.js`、`notices-app.js`、`teaching-app.js`、`profile-app.js`、`roadmap-app.js`、`map-app.js`、`quick-search.js` 全部改用 API `url` 字段；首页 Hero 轮播与功能总览的硬编码演示链接已替换为新规范地址。
- **SEO 输出**：`sitemap.xml` 全部输出新规范链接；`seo.js` 的 canonical / og:url / JSON-LD 使用当前 slug 路径；旧链接 301 传递权重，列表页筛选参数不进入 canonical。
- **生成/迁移**：本地用 `python cms-backend/scripts/generate-seo-slugs.py`（仅生成期依赖 pypinyin）产出映射，再 `node cms-backend/scripts/apply-seo-slugs.js` 幂等写库；线上部署同步映射并执行同一脚本。

---

## 附录 H：知识点讲解注释与五步讲解（全量动画）

实现文件：`cms-backend/scripts/generate-annotations.js`（数据生成/写库）、`web/js/teaching-app.js`（演示页「五步讲解」渲染）、`cms-backend/test/teaching-features.test.js`（覆盖率与结构回归）。

- **覆盖范围**：全部 `status='published'` 的教材动画（1079 条）逐条生成并写入 `contents.summary / body / knowledge_points / classroom_tips` 与 `demo_steps` 五步记录（共 5395 条），无一条为空。
- **生成规则**：脚本内置 59 条按标题关键词的物理模型规则（`RULES`，如轮摆线/平抛/圆周运动/简谐与阻尼/机械波/光的干涉/自感/动量/电磁感应/分子动理论/气体定律/原子能级/核反应等）与 27 个章节的默认知识图谱（`CHAPTERS`）。先按规则顺序命中（支持负向前瞻排除易混词，如「水波双缝干涉」归机械波、「光电效应」不抢「光谱/玻尔」），未命中时回退所属章节图谱（仅 15 条教材配图/课后题等通用标题走章节回退），仍保证讲解与该章核心概念一致。
- **每条数据结构**：
  - `summary`：一句话概括（标题：核心模型/规律）。
  - `body`：分节讲解 —— `【核心概念】`（物理规律与公式）、`【动画过程与关键步骤】`（动画展示过程 + 观察重点）、`【观察与思考】`（先预测 → 播放观察 → 改变条件 → 迁移应用 4 问）、`【易错提醒】`（对应模型易错点）、`【资源信息】`（教材/章节/原始文件/类型，保留自原 `body`）。
  - `knowledge_points`：3–5 个知识点标签（模型专属标签 + 章节标签，去重）。
  - `classroom_tips`：教师课堂引导词（预测 → 观察 → 调参 → 迁移检测）。
  - `demo_steps`：固定 5 步 `predict / observe / explain / verify / transfer`，字段 `title / prompt / narration / duration`，与演示页「五步讲解」面板直接对应。
- **幂等与覆盖**：默认跳过已有 `knowledge_points` 且已有步骤的记录；`--dry` 只统计与抽样不写库；`--overwrite` 强制重写。
- **执行**：`node cms-backend/scripts/generate-annotations.js [--dry|--overwrite]`（写入前先备份 `cms.db`，线上执行后重启 PM2）。
- **前端兼容**：`teaching-app.js` 在 `demo_steps` 为空时才回退通用五步 `DEFAULT`，并兼容无 `narration` 的旧数据；所有 `demo_steps` 字段均做 HTML 转义。

---

## 附录 I：移动端非全屏动画显示与按钮布局优化

实现文件：`web/css/demo-frame.css?v=frame1`、`web/demo.html`、`web/css/question-demo.css?v=mob1`、`web/learn.html`、`cms-backend/test/design-system.test.js`。

- **演示页舞台（`demo-frame.css`，仅 `demo.html` 引入）**
  - ≤767px 取消 16:9 固定比例：`.render-stage:not(.is-fullscreen)` 改为 `height: clamp(320px, 58svh, 540px)`，GeoGebra / 自定义仿真在非全屏下获得约 490px 纵向空间（改造前约 183px）；使用 `svh` 小视口单位，地址栏收放不改变高度，避免 GeoGebra 包装页因 resize 反复重载。横屏（≤900px、高≤520px）用 `72svh`；全屏态保持 `100dvh` 铺满。
  - 去掉移动端版心叠加留白：`.site-main > .container` 宽度 100%、左右 14px（原容器宽度已扣 gutter 又叠加 16px padding，内容区仅 326px）；动画 iframe 宽度由 326px → 360px。
  - 标题与摘要字号收紧（`clamp(21px, 6.2vw, 27px)` / 15px），动画更早进入首屏。
- **演示页按钮布局**
  - 工具栏改为 3 列网格：第一行「选择演示」标签（左）+ 模式徽标（右，如 `HTML 代码`），第二行全宽下拉选择器（自绘 chevron 箭头，暗色主题单独配色），以下操作按钮统一为 3 列等宽圆角块（42px 高）：收藏 / 记笔记 / 标记学完 → 复制分享链接（跨 2 列）+ 全屏；`hidden` 的「返回课程」不再被网格样式强制显示；`hover/active` 使用主色描边与浅色底。
  - 讲解面板上下节导航改 2 列等宽、最多 2 行省略（原为不等宽多行文字）；步骤卡片、标题、知识点标签、提示文字在窄屏统一缩小间距与字号；返回顶部按钮缩至 34px。
- **学习页题目演示（`question-demo.css`）**
  - ≤767px `.qd-frame-wrap` 由 16:9 改为 `height: clamp(320px, 56svh, 520px)`，全屏态使用 `100dvh - 260px`，避免题目演示动画在非全屏被压扁。
- **验证**：CDP 移动端模拟（390×844 / 320×568，亮/暗主题）确认舞台 362×490、工具栏三列布局、GeoGebra 题目内容（标题/滑块/按钮/输入栏）非全屏完整可见；桌面 1440×900 保持 16:9 不变；全量测试通过。

---

## 附录 J：班主任工作台 · 个人云工作区 / 自定义 / 手动排座

实现文件：`cms-backend/src/db.js`（`ht_workspaces` 表）、`cms-backend/src/headteacher-router.js`、`cms-backend/src/router.js`、`web/headteacher.html`（桥接与生命周期）、`web/css/headteacher-extra.css`、`web/js/headteacher-extra.js`、`web/js/login-app.js`、`web/js/register-app.js`、`cms-backend/test/headteacher-workspace.test.js`。

### 1. 每个用户数据独立（独立工作区）
- 新增 `ht_workspaces` 表：`user_id` 唯一，保存 `slug / workbench_name / school / class_name / teacher_name / seed_sample / payload_json / rev / timestamps`；**每个登录账号仅有一份自己的工作区**，服务端所有读写按 `req.user.uid` 过滤。
- 接口（均需登录，`/api/headteacher/*` 已加入 `needsAuth`）：
  - `GET /api/headteacher/workspace` → `{exists, workspace:{revision, profile, seed_sample, payload:{data, tpl}}}`；
  - `PUT /api/headteacher/workspace` → 新建或整包保存（payload ≤ 4MB，`rev` 自增，校验 `payload.data/tpl` 为对象）；
  - `DELETE /api/headteacher/workspace` → 仅清空本人工作区。
- 前端启动流程（`headteacher-extra.js`）：读取 `cms_user_token` → `/api/auth/me` → `/api/headteacher/workspace`。未登录显示登录门禁（支持 `/login?next=/headteacher`、`/register?next=/headteacher` 登录后自动回跳）；首次登录显示创建引导（工作台名称 / 学校 / 班级 / 班主任姓名 / 任教学科 / 选科组合 + 空白 / 导入名单 / 示例数据 / 迁移本机旧数据）。
- 新工作区不继承内置示例种子：`__LIVING__ = []`、`__DUTY__ = null`、`__SEAT__ = null`、黄金值 `G = {}`，彻底与示例学校/学生隔离；`saveTpl()` 继续写本用户缓存键（`ht_cache_u<uid>`），并防抖 900ms 调用 `PUT` 保存到云端，页面隐藏/离开时 `keepalive` 兜底，顶栏显示“保存中/已保存 HH:MM/保存失败点击重试”。

### 2. 与网站主体兼容
- 顶栏改造：品牌区动态显示工作台名称 + 学校 · 班级；新增「导入」「导出」「快照」「暗色/亮色」「网站」入口、用户头像/姓名/退出；移除重复的班级下拉；窄屏隐藏次要按钮文字与冗余入口，抽屉导航保持可用。
- 主题与站点 `site-theme` 同步：支持亮/暗双主题，`headteacher-extra.css` 内提供暗色变量与主要组件覆盖（顶栏/侧栏/卡片/表格/输入框/弹层/门禁/座位编辑器），并同步 `theme-color`。
- 登录/注册页支持 `next` 站内回跳（仅允许站内相对路径，防开放重定向）。
- 无学生 / 无成绩时各页面均显示 0 值或空状态，不报错；「数据校验」页改为面向个人工作区的通用体检（名册/成绩/座位/台账），不再显示示例黄金值比对。

### 3. 自定义：身份 / 页面 / 学生
- 系统设置新增「工作台个性化」：工作台名称、学校名称、班级名称、班主任姓名、任教学科、选科组合，保存后即时更新顶栏、浏览器标题、首页标题与 `data['学校'/'班级'/'班主任学科'/'选科组合']`。
- 系统设置新增「页面管理」：对全部 22 个业务页面逐页配置 **显示/隐藏、导航名称、页面标题**（首页与系统设置固定显示；空分组自动隐藏）；通过装饰器在每次页面渲染后套用配置，`renderNav` 读取 `__HT_PAGE_CFG__`。
- 学生姓名：支持「学生管理」内改名/删除（`migrateNameRefs` / `purgeNameRefs` 已同步更新新版结构化座位表与旧版座位坐标），以及导入中心批量新增/替换。
- 整包备份：`导出/导入 → 整包备份` 导出 `{app:'headteacher-workbench', profile, data, tpl}` JSON；恢复兼容旧版导出格式（`学生` + `_模板`）；「清空当前工作区数据」保留身份设置仅清空学生与台账。

### 4. 数据导入中心（顶栏「导入」）
- **学生名单**：支持 Excel/WPS 复制粘贴（Tab/逗号/多空格分列）、CSV/TXT 上传（自动识别 UTF-8 / UTF-16 / GBK）；表头自动识别 姓名/学号/考号/性别/宿舍/电话/备注（顺序随意），无表头或仅一列姓名也可解析，自动跳过序号列；预览前 8 行，支持追加（已存在者补充信息）或替换名册；同步写入档案性别、学生补充及学号。
- **座位表**：支持 ① 名单（一行一个姓名，按顺序入座）② CSV/TSV（行,列,姓名,学号）③ 座位矩阵（Tab/逗号/空格分列，“空/-/×”视为空位）；导入后进入新版排座位页继续微调。
- **成绩**：复用既有 `parsePasted/previewPaste/applyPaste`，兼容逗号/多空格；导入到当前考试场次并跳转成绩分析页。
- **模板下载**：学生名单 CSV、座位表 CSV 模板。

- **合并导入模板**：导入中心「成绩 / 排名」页签提供「模板预览 / 下载」面板，展示前 7 行模板预览与填写说明，列结构为 `姓名, 语文, 数学, 英语, 物理, 化学, 化学赋分, 生物, 生物赋分, 总分, 班次, 校次`（共 12 列）；支持下载标准模板 CSV（表头 + 3 行示例）、下载含当前名册模板 CSV（按名册预填全部学生姓名，其余留空）、复制模板 TSV（可直接粘贴到 Excel）；模板填好保存或复制回本页「解析预览 → 确认导入」即可一次写入成绩与名次（缺考/未填留空、名次支持「第3名」写法）。
- **各学科名次**：每场考试除总分 `班次 / 校次` 外，新增学科名次字段 `语文班次 / 语文校次 / 数学班次 / 数学校次 / 英语班次 / 英语校次 / 物理班次 / 物理校次 / 化学班次 / 化学校次 / 生物班次 / 生物校次`（`EXAM_FIELDS` 已含，新考试/新学生自动补 null）；`parsePasted` 表头解析支持「学科 + 班次/校次/班级名次/年级名次」及「总分班次/总分校次」等别名。排名分析卡片新增「分析学科」chips：总分 / 语文 / 数学 / 英语 / 物理 / 化学 / 生物，可分别查看各学科的班级/年级名次进退趋势。模板扩为 24 列：姓名 + 每科（成绩 + 班次 + 校次，化学/生物含原始+赋分）+ 总分 + 班次 + 校次；导入预览表同步展示各学科班次/校次列，宽表支持横向滚动与首列吸附。
- **模板醒目提醒**：成绩 / 排名导入面板顶部新增图标高亮提示条（「不会填？先用模板」），「模板预览 / 下载」按钮改为高亮呼吸动画按钮并带「推荐」徽标；模板框使用强调边框/渐变底、表格图标 + 「推荐使用 · 一张表导入」徽标、⚠ 填表提醒条；模板预览表头按列类型分色（姓名为深绿、成绩列为浅绿、名次列（班次/校次）为琥珀色、总分/赋分为青蓝），并附列类型图例与「左右滑动查看全部列」提示。
### 4.1 成绩分析 · 排名分析（名次导入与进退趋势）
- **数据来源**：沿用每名学生每场考试的 `班次`（班级名次）与 `校次`（年级名次）字段；**成绩与排名导入合并为同一张表**：「导入 → 成绩 / 排名」统一页签支持 Excel/WPS 粘贴与 CSV/TXT 上传（UTF-8/UTF-16/GBK），表头自动识别 姓名 + 科目/总分（成绩列）与 班次/班级名次/班名、校次/年级名次/年级排名/联考名次（名次列）。同一张表可同时含成绩列与名次列并同时写入；只有名次列时只更新名次不改动分数；只有成绩列时仅更新成绩并提示可增加名次列；只有一列「名次/排名」时可按「单列名次导入为」指定班级名次或年级名次（无表头默认班级名次）；支持「第3名」「3/50」等写法提取正整数，同名合并、无效行与名册未匹配姓名不写入；导入到所选考试并自动切换到成绩分析。
- **成绩分析页面（排名分析卡片）**：可选「班级名次 / 年级名次」（当前考试某类无数据而另一类有数据时自动切换）；KPI 展示 已录入名次人数、较上次上升人数与占比、较上次下降人数与占比、持平/新录入人数、平均名次与平均前进/后退名次数；趋势分布条按 上升（绿）/ 持平（灰）/ 下降（红）占比展示；筛选 chips：全部 / ↑上升 / —持平 / ↓下降 / 新录入。
- **明细与趋势**：表格按当前名次排序，列出 当前名次、姓名、上次名次（标注来源考试）、较上次（↑上升 N 名 / ↓下降 N 名 / —持平 / 新录入）、较首次、历史最佳、名次走势迷你折线图（历史各场名次，悬停显示完整序列）；另有「进步之星 TOP5」「需要关注 TOP5」；口径为 名次变化 = 上一次有名次的考试名次 − 本次名次（正数前进、负数后退、0 持平），缺考或未录入名次的考试跳过；无排名数据时显示空状态与「导入排名数据」入口。

### 5. 排座位模块（全新手动编辑器，替换旧三层视图）
- 数据模型沿用 `tpl['座位表'] = {标题, 更新时间, 布局:{行数, 列数, 过道列[], 讲台, 前门, 后门}, 座位:[{行,列,姓名,学号,sid,状态}]}`，完全脱离 `window.__SEAT__` 示例数据。
- **手动自由编辑**：点击任一座位在下方编辑条直接改姓名/学号（姓名支持 datalist 名册联想、可手填任意姓名）、保存、清空、关闭；桌面端拖拽座位卡片到另一座位交换；移动端/桌面端均可「与…交换」两次点击交换；侧栏「未排座学生」点击选中后再点座位入座或直接拖入；重复姓名/名册外姓名只提示不阻断。
- **布局设置**：自定义标题、行数（1-12）、列数（1-16）、过道列多选、**走廊位置（无 / 左侧 / 右侧 / 上方 / 下方，带斜纹走廊条渲染且不排座）**、讲台/前门/后门位置（行/列，0 表示不设置）；越界或落在特殊格的座位会被移除并提示，可撤销。
- **智能排座**：按名册顺序、随机洗牌、按成绩蛇形（取最近有成绩的考试，奇数排反向）、优困同桌搭配（高分与低分配对，按连续课桌成对分配）；名册为空时提示先导入或手填。
- **其他**：撤销/重做（40 步）、清空、导出 CSV（BOM）、复制 TSV、打印（`body.seatx-printing` 仅输出座位网格）、统计（已排/空座/名册人数/提示冲突）与校验提示。
- 兼容旧数据：示例或老用户的 9×12 布局（含过道列 4/9、前后门、讲台）可直接在新编辑器渲染与调整。
- 测试：`headteacher-workspace.test.js` 覆盖双账号数据隔离、未登录 401、创建/保存/revision、非法 payload 422，以及页面/资源接入、手动排座能力、自定义与导入逻辑、登录回跳等静态断言；全量 39/39 通过。

---

## 附录 K：PWA 可安装网页应用 + Android 原生工程

实现文件：`web/manifest.webmanifest`、`web/sw.js`（`wulilab-pwa-v2`）、`web/offline.html`、`web/app.html`、`web/js/pwa.js`、`web/icons/*`、`web/*.html`（PWA 头部与脚本接入）、`cms-backend/server.js`（清单 MIME / 缓存头 / `/app` 伪静态）、`app/android/*`、`.github/workflows/android-build.yml`、`cms-backend/test/pwa.test.js`。

### 1. 可安装 PWA
- **应用清单**：`/manifest.webmanifest`（`application/manifest+json`）：`name 物理动画实验室 · 高中物理动画演示`、`short_name 物理动画`、`start_url /?source=pwa`、`scope /`、`display standalone`、`theme_color #147A4E`、`background_color #F4FAF6`；4 个图标（192/512 any + 192/512 maskable）与 4 个快捷方式（动画演示 `/demo`、知识点分类 `/category`、学习中心 `/learn`、班主任工作台 `/headteacher`）。
- **图标**：以森林绿渐变 + 白色原子轨道 + 琥珀色原子核与电子重新绘制 1024 母版，输出 `icons/icon-192/512/1024.png`、`maskable-192/512.png`、`apple-touch-icon.png`(180)、`favicon-32.png` 等（同时供 Android 工程使用）。
- **Service Worker（`/sw.js`，`Service-Worker-Allowed: /`、`Cache-Control: no-cache`）**：
  - 预缓存离线页、清单、图标、核心样式与脚本，以及页面 pretty 地址 `/`、`/app`、`/demo`、`/learn`、`/login`、`/register`（同时以 `.html` 为别名缓存，避免 `*.html → pretty` 301 响应影响离线匹配）；
  - 导航请求网络优先，成功即写入页面缓存（不含 admin/登录态数据接口）；失败依次回退已缓存页面 → `/offline.html` → 内置极简离线 HTML；
  - 静态资源（css/js/图片/字体/清单）stale-while-revalidate；
  - `/api/`、`/protected/`、`/assets/`、`/admin/`、`/geogebra/`、`/thumbs/`、`/physics-demo/`、`/phet/sims/`、`/__trap`、`/downloads` 一律不缓存；版本升级自动清理旧缓存并 `clients.claim()`。
- **离线页**：`/offline.html` 自包含样式（跟随 `site-theme` 明暗主题），提供「重新加载 / 返回首页」与快捷链接，并提示已浏览页面可离线回看、登录/工作台数据需联网同步。
- **安装引导（`pwa.js`，全站注入）**：
  - 捕获 `beforeinstallprompt`，2.2 秒后显示左下方安装卡片（图标 + 「安装物理动画实验室 App」+ 安装/查看步骤 + 关闭，关闭后 7 天不再打扰）；支持 `appinstalled` 提示与按钮状态同步；
  - iPhone/iPad Safari 引导查看 `/app` 安装步骤；页脚自动追加「安装 App」链接；
  - `/app` 安装落地页（`app.html`，`noindex`）：手机模型预览、4 项体验说明、Android / iPhone 安装步骤、Android 原生 APK 说明与一键安装按钮；移动端首屏先展示标题与安装按钮；
  - **原生壳内自动跳过**：检测到 `window.WuLiLab`（Android JS 接口）或 `window.__WULILAB_APP__` 时不再注册安装 UI，避免套壳内重复提示。
- **全站接入**：19 个前台 HTML 统一加入 manifest、apple-touch-icon、favicon、`mobile-web-app-capable`、`apple-mobile-web-app-*` 元信息与 `pwa.js` 脚本（`offline.html` 为自包含离线页，不套用站点 CSS 版本检查）。

### 2. Android 原生工程（`app/android/`）
- **技术栈**：Java + 原生 WebView + `androidx.swiperefreshlayout`，AGP 8.5.2 / Gradle 8.7 / JDK 17，`compileSdk 34`、`minSdk 24`、`targetSdk 34`，包名 `cn.wulilab.physicslab`，版本 1.0.0。
- **功能**：启动页（渐变 + 品牌图标淡出）、无浏览器地址栏全屏、下拉刷新、返回键网页历史优先、`<input type=file>` 文件选择上传、`blob:` 导出拦截并保存至「下载/物理动画实验室」（`a.click()` 钩子 + `WuLiLab.saveFile` JS 桥接，Android 10+ 走 MediaStore、旧版动态申请存储权限）、普通链接 DownloadManager 下载、离线错误页与重试、站外链接交给系统、`https://www.wulilab.cn` 深链打开（onNewIntent）、Cookie 持久化与 flush、`WuLiLabApp/1.0 (Android)` UA 标记。
- **构建**：`.github/workflows/android-build.yml` 在 push/手动触发时用 JDK 17 + Gradle 8.7 构建 debug 与 release APK 并上传 artifact `wulilab-android-apk`（release 暂用 debug 签名方便侧载，上架前替换正式签名）；也可用 Android Studio 打开 `app/android` 或命令行 `gradle assembleDebug`。
- **测试**：`pwa.test.js` 覆盖 manifest/MIME/图标 PNG 签名、`sw.js` 根作用域头与策略、离线页/安装页/资源可访问、全站 HTML 接入、`/app` 伪静态、Android 工程文件与工作流断言；离线实测停止本地服务后：缓存页 `/learn.html` 可打开，未缓存路径回退到离线页。

---

## 附录 L：必应索引修复（搜索引擎兼容 / 规范域名 / 抓取放行）

问题现象：Bing Webmaster Tools「URL 检查」显示 `https://wulilab.cn` 已发现、允许爬网、页面提取成功，但「是否允许编制索引 = 否」、规范 URL 为空，导致无法显示。

根因与修复：
- **搜索引擎爬虫放行**（`cms-backend/src/shield.js`）：新增 `SEARCH_BOT_UA` 白名单（bingbot / bingpreview / msnbot / adidxbot / googlebot / google-inspectiontool / google-extended / storebot-google / baiduspider / sogou / 360spider / haosouspider / yandexbot / yandeximages / duckduckbot / applebot / slurp / petalbot / seznambot / qwantify / mojeekbot / naverbot / daumoa）。命中白名单的请求直接放行，不再受限流、封禁、蜜罐陷阱、批量遍历封禁与坏 UA 规则影响（避免被反爬层返回 429/403 而被必应判为不可索引）；`deny()` 响应移除 `X-Robots-Tag: noindex, nofollow`，避免误伤进一步污染索引；蜜罐链接注入对搜索引擎爬虫跳过（`server.js`）。
- **规范域名唯一化**（`server.js`）：`wulilab.cn` → 301 `https://www.wulilab.cn`；`http://www.wulilab.cn` → 301 `https://www.wulilab.cn`（保留 `/.well-known/` 放行），权重集中到唯一规范域名。
- **canonical / og:url 绝对化**（`server.js`）：所有根站点 HTML 的相对 canonical（如 `/`、`/demo`）在服务端输出时自动补全为 `https://www.wulilab.cn/...`（详情页继续使用 SEO 规范路径），不再出现规范 URL 为空或各域名自指。
- **必应验证文件**：将项目根目录的 `BingSiteAuth.xml`（`E0288F1CA4A6D61ED49D0A08BED98F76`）复制到 `web/BingSiteAuth.xml`，解决 Bingbot 请求 `/BingSiteAuth.xml` 404 的问题。
- **回归测试**（`cms-backend/test/seo-bing.test.js`）：新增搜索引擎白名单识别、必应爬虫首页 200 且无 X-Robots-Tag/蜜罐/canonical 绝对化、普通访客蜜罐保留、`BingSiteAuth.xml` 可访问、非 www 301、HTTP→HTTPS 301 等断言。
- **后续操作**：在 Bing Webmaster Tools 中改用 `https://www.wulilab.cn/` 提交 URL 编入索引，并重新提交 `https://www.wulilab.cn/sitemap.xml`；通过 IndexNow 主动推送首页与主要栏目，等待重新抓取（通常数小时至数天）。

### 必应索引修复补充（上线实施）
- HTTP→HTTPS 统一跳转放在 Nginx 80 端口（`/www/server/panel/vhost/nginx/www.wulilab.cn.conf` 新增 80 server 块：`return 301 https://www.wulilab.cn$request_uri;`，并移除原 443 server 块中的 `listen 80`；已备份配置到 `/root/physlab-backups/` 并 `nginx -t` 通过），Node 层只负责 `wulilab.cn → www.wulilab.cn` 301，避免依赖 `X-Forwarded-Proto` 造成循环跳转。
- Nginx 全局 `proxy_cache cache_one` 会缓存旧 301；已清空 `/www/server/nginx/proxy_cache_dir` 并 reload，验证 `https://www.wulilab.cn/` 返回 200 且 canonical 为 `https://www.wulilab.cn/`、`https://wulilab.cn/` 301 到 www、`http://www.wulilab.cn/` 301 到 https、Bingbot 抓取首页与 `/demo` 均 200 无 `X-Robots-Tag` / 无蜜罐。
- 已通过 IndexNow 主动推送首页、`/app`、`/demo`、`/category`、`/courses`、`/notices`、`/learn`（返回 200）。

---

## 附录 M：首次访问 App 推广弹窗 + Nginx 301 缓存修复（2026-12-21）

### 1. 首次访问 App 推广弹窗（`web/js/app-popup.js`）
- 由 `web/js/layout.js`（`?v=19`）在 `mount()` 里 `ensureScript('/js/app-popup.js?v=1')` 自动注入，所有使用公共布局的前台页面无需单独改 HTML。
- 触发：访客第一次打开网站任意前台页面，延迟 1.4s 弹出一次；展示即写入 `localStorage.wl_app_promo_v1 = '1'`，之后不再出现。
- 独立的跳转按钮：弹窗主按钮 `<a id="wlAppPromoGo" href="/app">前往 App 下载页 →</a>`，点击直接跳转 `/app`；另有「暂不需要，继续浏览」与右上角 ×、点击遮罩、Esc 关闭。
- 不弹出：`/app`（并写入已读标记，避免之后在首页再弹）、`/admin*`、`/headteacher*`、`/login`、`/register`、`/offline`；原生壳（`window.WuLiLab` / `__WULILAB_APP__` / `.is-native-app`）、已安装 PWA（standalone）、`workspace-active` 页面。
- 与 `pwa.js` 互斥：弹窗展示时把 `wl_pwa_snooze` 顺延 1 天，避免左下角安装卡片重复提示。
- 样式：遮罩 + 居中卡片，明/暗双主题，≤480px 单列，`prefers-reduced-motion` 降级，焦点落在跳转按钮，Esc 关闭并还原焦点。
- 测试：`cms-backend/test/pwa.test.js` 增补 5 项（脚本可访问、一次性标记与跳转按钮、排除页面/环境、layout 自动加载、布局脚本版本统一 `?v=19`）；`config-consistency.test.js` 的 `SITEMAP_PAGES` 补 `/app`；`pwa.test.js` 中过期的 `app/android` 断言改为 `/downloads/wulilab-app-1.0.0.apk`。全量 40 个测试套件通过。

### 2. Nginx proxy_cache 缓存 301 导致重定向循环（线上事故修复）
- 现象：`https://www.wulilab.cn/` 所有 UA 返回 `301 https://www.wulilab.cn/`（自身重定向），浏览器 `ERR_TOO_MANY_REDIRECTS`；Googlebot 抓 `/robots.txt` 亦返回 301。
- 根因：宝塔全局 `/www/server/nginx/conf/proxy.conf` 在 http 层开启 `proxy_cache cache_one`，默认 key `$scheme$proxy_host$request_uri` 不含 Host；对 `https://wulilab.cn/` 的 Node 301 被缓存后，`https://www.wulilab.cn/` 命中同一 key 也拿到 301 → 重定向循环（与附录 L 同一类问题）。
- 修复：vhost `/www/server/panel/vhost/nginx/www.wulilab.cn.conf` 的 443 `location /` 内 `proxy_pass` 之后加 `proxy_cache off;`（备份 `/root/physlab-backups/www.wulilab.cn.conf.<stamp>`），清空 `/www/server/nginx/proxy_cache_dir/*`，`nginx -t && nginx -s reload`。
- 验证：`www.wulilab.cn/` → 200（非 www 访问后仍 200），`wulilab.cn/` → 301 `https://www.wulilab.cn/`；`/api/health`、`/sw.js`（no-cache + Service-Worker-Allowed: /）、`/sitemap.xml`、`/BingSiteAuth.xml` 均正常；线上无头浏览器实测弹窗出现且点击跳转按钮进入 `/app`。
