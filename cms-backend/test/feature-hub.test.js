'use strict';
// 主页「功能总览」板块回归
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
function count(str, re) { return (str.match(re) || []).length; }

(async () => {
  console.log('\n== 主页功能总览测试 ==');
  const index = fs.readFileSync(path.join(ROOT, 'web', 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(ROOT, 'web', 'css', 'feature-hub.css'), 'utf8');
  const js = fs.readFileSync(path.join(ROOT, 'web', 'js', 'feature-hub.js'), 'utf8');
  const sectionMatch = index.match(/<section class="feature-hub" id="featureHub"[\s\S]*?<\/section>\s*<\/div>\s*<\/main>/);
  const section = sectionMatch ? sectionMatch[0] : '';

  check('样式与脚本已接入首页', index.includes('/css/feature-hub.css?v=fh2') && index.includes('/js/feature-hub.js?v=fh2'));
  check('功能总览板块存在且带无障碍标题', section.length > 0 && section.includes('aria-labelledby="featureHubTitle"'));
  check('首屏有功能总览锚点入口', index.includes('href="#featureHub"') && css.includes('scroll-margin-top'));
  check('功能总览紧跟 Hero、旧模块已删除', index.indexOf('featureHub') > index.indexOf('hero-feature') &&
    !index.includes('feature-strip') && !index.includes('homeSearchForm') && !index.includes('quickFilters') &&
    !index.includes('homeCategories') && !index.includes('homeFeatured') && !index.includes('homeCourses') &&
    !index.includes('homeNotices') && !index.includes('continueBox'));
  check('首页恰好两段：Hero 与功能总览', (index.match(/<section/g) || []).length === 2,
    '实际 ' + (index.match(/<section/g) || []).length);
  check('首页脚本精简为轮播与功能总览', index.includes('/js/hero-showcase.js') &&
    index.includes('/js/feature-hub.js') && !index.includes('/js/home-app.js') &&
    !index.includes('/js/quick-filter-app.js'));
  check('功能卡片 14 个', count(section, /<article class="fh-card/g) === 14, '实际 ' + count(section, /<article class="fh-card/g));
  const groups = { learn: 5, lab: 3, teach: 3, account: 3 };
  check('分类数量与筛选一致', Object.keys(groups).every((g) =>
    count(section, new RegExp('data-group="' + g + '"', 'g')) === groups[g]) &&
    section.includes('data-filter="all"') && section.includes('data-filter="lab"') &&
    section.includes('data-filter="teach"') && section.includes('data-filter="account"'));
  check('每个分类都有筛选胶囊', Object.keys(groups).every((g) =>
    section.includes('data-filter="' + g + '"')));

  // 每张卡片：截图、标题、说明、按钮、页面按钮清单
  const cards = section.split('<article class="fh-card').slice(1);
  check('卡片结构完整', cards.every((c) =>
    c.includes('fh-shot') && c.includes('<img ') && c.includes('<h3>') &&
    c.includes('class="fh-desc"') && c.includes('class="fh-keys"') &&
    c.includes('class="fh-actions"') && c.includes('class="fh-btn')));
  const imgs = cards.map((c) => (c.match(/<img src="([^"]+)"/) || [])[1]).filter(Boolean);
  check('每张卡片都有配图', imgs.length === 14, '实际 ' + imgs.length);
  const missingImg = imgs.filter((src) => {
    const p = path.join(ROOT, 'web', src);
    return !fs.existsSync(p) || fs.statSync(p).size < 10000;
  });
  check('配图文件齐全且非空', missingImg.length === 0, '缺失 ' + missingImg.join(', '));
  check('配图有中文替代文本', cards.every((c) => /<img [^>]*alt="[^"]+"/.test(c)));

  // 所有主要功能入口都出现在卡片按钮中
  const required = ['/demo/309-wei-xing-bian-gui', '/category', '/courses', '/roadmap', '/map', '/phet',
    '/learn', '/curate', '/headteacher', '/notices', '/admin/', '/profile', '/login', '/register'];
  const missingLink = required.filter((href) => {
    const re = new RegExp('class="fh-btn[^"]*" href="' + href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"');
    return !re.test(section);
  });
  check('14 个功能入口按钮齐全', missingLink.length === 0, '缺失 ' + missingLink.join(', '));
  check('按钮速览按场景分组', count(section, /class="fh-bm-group"/g) === 5 &&
    section.includes('全站通用') && section.includes('班主任工作台') && section.includes('管理员后台'));

  // Bento 数据区与霓虹皮肤（参考深色霓虹绿展示页）
  check('首屏快捷胶囊与 Bento 数据区存在', section.includes('class="fh-quicklinks"') &&
    count(section, /class="fh-bb fh-bb-/g) === 4 && section.includes('id="fhMatrix"') &&
    section.includes('fh-bb-row') && section.includes('class="fh-cta"') && section.includes('fh-cta-actions'));
  check('点阵按 148 个 PhET 仿真生成', js.includes('fhMatrix') && js.includes('m-phys') &&
    js.includes('90') && js.includes('40') && js.includes('148'));
  check('Hero 霓虹皮肤与亮色覆盖', css.includes('body.home-page .hero-feature') &&
    css.includes('.hero-pills') && css.includes('html[data-theme="light"] body.home-page .hero-feature') &&
    css.includes('.fh-cta .fh-btn.primary') && css.includes('.fh-bb-anim'));
  const responsiveCss = fs.readFileSync(path.join(ROOT, 'web', 'css', 'responsive.css'), 'utf8');
  check('桌面两侧留白对齐参考（6vw）', responsiveCss.includes('--page-gutter: clamp(64px, 6vw, 120px)') &&
    index.includes('/css/responsive.css?gutter=3'));

  // 主题与响应式
  check('深色为默认、亮色独立覆盖', css.includes('html[data-theme="light"] .feature-hub') &&
    css.includes('--fh-green: #58E481') && css.includes('--fh-green: #147a4e'));
  check('三档响应式与减少动态效果', css.includes('@media (max-width: 1180px)') &&
    css.includes('@media (max-width: 720px)') && css.includes('prefers-reduced-motion: reduce'));
  check('筛选脚本按分类过滤并更新计数', js.includes("data-group") && js.includes('card.hidden = !match') &&
    js.includes('fhCount'));

  // 线上资源（需本地服务运行）
  const health = await fetch(BASE + '/api/health').then((r) => r.json()).catch(() => null);
  if (health && health.code === 0) {
    for (const p of ['/', '/css/feature-hub.css', '/js/feature-hub.js'].concat(imgs)) {
      const code = await fetch(BASE + p).then((r) => r.status).catch(() => 0);
      check('HTTP ' + p, code === 200, 'status ' + code);
    }
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
