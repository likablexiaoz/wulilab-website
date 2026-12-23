'use strict';
// DESIGN.md P0 本地试运行回归
const fs = require('fs');
const path = require('path');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 设计系统本地试运行测试 ==');
  const root = path.join(__dirname, '..', '..');
  const pub = fs.readFileSync(path.join(root, 'web/css/design-system.css'), 'utf8');
  const admin = fs.readFileSync(path.join(root, 'cms-backend/admin/design-system.css'), 'utf8');
  const index = fs.readFileSync(path.join(root, 'web/index.html'), 'utf8');
  const adminIndex = fs.readFileSync(path.join(root, 'cms-backend/admin/index.html'), 'utf8');

  check('前台设计补丁已接入', index.indexOf('design-system.css?v=ds10') >= 0);
  check('后台设计补丁已接入', adminIndex.indexOf('design-system.css?v=ds3') >= 0);
  check('可见焦点样式存在', pub.indexOf(':focus-visible') >= 0 && admin.indexOf(':focus-visible') >= 0);
  check('按钮层级规范存在', pub.indexOf('--radius-action') >= 0 && pub.indexOf('.btn.danger') >= 0 &&
    admin.indexOf('.btn.primary') >= 0);
  check('表单可读性规范存在', pub.indexOf('font-size: 16px') >= 0 && pub.indexOf('min-height: 44px') >= 0 &&
    admin.indexOf('min-height: 44px') >= 0);
  check('卡片细描边规范存在', pub.indexOf('--radius-card') >= 0 && pub.indexOf('box-shadow: none') >= 0 &&
    admin.indexOf('box-shadow: none') >= 0);
  check('表格与移动端适配存在', pub.indexOf('.row-actions') >= 0 && pub.indexOf('@media (max-width: 768px)') >= 0 &&
    admin.indexOf('.row-actions') >= 0);
  check('首页 P1 精修存在', pub.indexOf('.hero-feature') >= 0 &&
    pub.indexOf('.block + .block') >= 0 && pub.indexOf('.quick-filters') >= 0);
  check('演示页与分类页 P2 精修存在', pub.indexOf('.render-toolbar') >= 0 &&
    pub.indexOf('.render-stage') >= 0 && pub.indexOf('.teach-panel') >= 0 &&
    pub.indexOf('.catalog-toolbar') >= 0);
  check('用户后台与工作台 P3 精修存在', pub.indexOf('.account-bar') >= 0 &&
    pub.indexOf('.profile-tabs') >= 0 && pub.indexOf('.wb-grid') >= 0 &&
    pub.indexOf('.today-panel') >= 0);
  check('登录注册与后台抽屉 P4 精修存在', pub.indexOf('.auth-card .btn') >= 0 &&
    admin.indexOf('.drawer-body .form-row') >= 0 && admin.indexOf('.profile-drawer') >= 0);
  check('课程页与章节地图 P5 精修存在', pub.indexOf('.course-card') >= 0 &&
    pub.indexOf('.map-card') >= 0 && pub.indexOf('.roadmap-card') >= 0);
  check('学习路径 P6 精修存在', pub.indexOf('.roadmap-overview') >= 0 &&
    pub.indexOf('.roadmap-list::before') >= 0 && pub.indexOf('.roadmap-node') >= 0);
  check('公告与题目演示 P7 精修存在', pub.indexOf('.notice-filters') >= 0 &&
    pub.indexOf('.qd-stage') >= 0 && pub.indexOf('.qd-empty') >= 0);
  check('移动端与无障碍 P8 收尾存在', pub.indexOf('env(safe-area-inset-bottom)') >= 0 &&
    pub.indexOf('prefers-reduced-motion') >= 0 && pub.indexOf('.table-wrap table') >= 0);
  const demoFrame = fs.readFileSync(path.join(root, 'web/css/demo-frame.css'), 'utf8');
  const demoPage = fs.readFileSync(path.join(root, 'web/demo.html'), 'utf8');
  const learnPage = fs.readFileSync(path.join(root, 'web/learn.html'), 'utf8');
  const qdCss = fs.readFileSync(path.join(root, 'web/css/question-demo.css'), 'utf8');
  check('移动端演示动画与按钮布局适配存在', demoFrame.indexOf('43svh') >= 0 &&
    demoFrame.indexOf('grid-template-columns: repeat(3, minmax(0, 1fr))') >= 0 &&
    demoFrame.indexOf('render-stage:not(.is-fullscreen)') >= 0 && demoFrame.indexOf('.teach-nav-btn') >= 0 &&
    demoPage.indexOf('demo-frame.css?v=frame4') >= 0 &&
    qdCss.indexOf('56svh') >= 0 && learnPage.indexOf('question-demo.css?v=mob1') >= 0);
  check('演示动画舞台累计缩小 25% 且全屏/旧浏览器兼容', demoFrame.indexOf('width: 75%; max-width: 100%') >= 0 &&
    demoFrame.indexOf('clamp(240px, 43svh, 405px)') >= 0 &&
    demoFrame.indexOf('@supports not (aspect-ratio: 16/9)') >= 0 &&
    demoFrame.indexOf('padding-top: 42.1875%') >= 0 &&
    demoFrame.indexOf('is-fullscreen') >= 0 && demoFrame.indexOf('width: 100%; max-width: none; margin: 0;') >= 0);
  const webDir = path.join(__dirname, '..', '..', 'web');
  const adminDir = path.join(__dirname, '..', '..', 'cms-backend', 'admin');
  const webPages = fs.readdirSync(webDir).filter((f) => f.endsWith('.html') && !f.startsWith('__'));
  const adminPages = fs.readdirSync(adminDir).filter((f) => f.endsWith('.html'));
  // headteacher.html 是迁移来的独立单文件应用（自带完整样式）；offline.html 为离线自包含页（不加载外部 CSS），均不套用站点设计系统
  var themedPages = webPages.filter((f) => f !== 'headteacher.html' && f !== 'offline.html');
  check('前台设计版本对齐', themedPages.every((f) =>
    fs.readFileSync(path.join(webDir, f), 'utf8').includes('design-system.css?v=ds10')));
  check('后台设计版本对齐', adminPages.every((f) =>
    fs.readFileSync(path.join(adminDir, f), 'utf8').includes('design-system.css?v=ds3')));
  const premium = fs.readFileSync(path.join(adminDir, 'admin-premium.css'), 'utf8');
  const adminHome = fs.readFileSync(path.join(adminDir, 'index.html'), 'utf8');
  check('后台高级视觉补丁存在', premium.indexOf('--admin-accent') >= 0 &&
    premium.indexOf('backdrop-filter') >= 0 && adminHome.indexOf('admin-premium.css?v=ap3') >= 0 &&
    adminHome.indexOf('admin-hero') >= 0);
  const tcloud = fs.readFileSync(path.join(adminDir, 'tcloud.css'), 'utf8');
  check('后台基础皮肤令牌统一为森林绿', tcloud.indexOf('--td-brand: #147A4E') >= 0 &&
    tcloud.indexOf('--td-radius: 6px') >= 0 && tcloud.indexOf('--td-page: #E1ECE2') >= 0 &&
    tcloud.indexOf('body .btn.primary') >= 0 && tcloud.indexOf('#0052d9') < 0);
  check('腾讯云风格皮肤全页面接入', adminPages.every((f) =>
    fs.readFileSync(path.join(adminDir, f), 'utf8').includes('tcloud.css?v=tc2')));
  const forestAdmin = fs.readFileSync(path.join(adminDir, 'forest-admin.css'), 'utf8');
  check('森林绿后台皮肤令牌正确', forestAdmin.indexOf('--fg-deep: #023C2D') >= 0 &&
    forestAdmin.indexOf('--fg-mint: #9BE6B8') >= 0 && forestAdmin.indexOf('font-size: 16px') >= 0 &&
    forestAdmin.indexOf('body .toolbar') >= 0);
  check('森林绿后台皮肤全页面接入', adminPages.every((f) =>
    fs.readFileSync(path.join(adminDir, f), 'utf8').includes('forest-admin.css?v=fa3')));
  // 后台左侧导航 + 登录页分层皮肤
  const adminHomeHtml = fs.readFileSync(path.join(adminDir, 'index.html'), 'utf8');
  const authClient = fs.readFileSync(path.join(adminDir, 'auth-client.js'), 'utf8');
  check('后台改为左侧导航布局', adminHomeHtml.indexOf('admin-shell') >= 0 &&
    adminHomeHtml.indexOf('admin-sidebar') >= 0 && adminHomeHtml.indexOf('side-nav') >= 0 &&
    adminHomeHtml.indexOf('sideToggle') >= 0 && forestAdmin.indexOf('.admin-shell') >= 0 &&
    forestAdmin.indexOf('.side-link.is-active') >= 0 && forestAdmin.indexOf('@media (max-width: 1024px)') >= 0 &&
    authClient.indexOf('bindSidebar') >= 0 && authClient.indexOf('NAV_ICONS') >= 0);
  const loginThemeCss = fs.readFileSync(path.join(root, 'web/css/theme.css'), 'utf8');
  const loginHtml = fs.readFileSync(path.join(root, 'web/login.html'), 'utf8');
  check('登录页色彩分层', loginHtml.indexOf('auth-stats') >= 0 && loginHtml.indexOf('auth-kicker') >= 0 &&
    loginThemeCss.indexOf('登录页分层皮肤') >= 0 && loginThemeCss.indexOf('body.login-page .auth-card::before') >= 0 &&
    loginThemeCss.indexOf('body.login-page .auth-stats') >= 0);
  // 全站 UI 色彩统一：森林绿浅色 / 深墨绿荧光青绿，独立页面同步
  const tokensCss = fs.readFileSync(path.join(root, 'web/css/tokens.css'), 'utf8');
  const themeCss = fs.readFileSync(path.join(root, 'web/css/theme.css'), 'utf8');
  const phetCss = fs.readFileSync(path.join(root, 'web/css/phet.css'), 'utf8');
  const headteacherHtml = fs.readFileSync(path.join(webDir, 'headteacher.html'), 'utf8');
  check('全站配色统一为森林绿双主题', tokensCss.indexOf('--primary: #147A4E') >= 0 &&
    tokensCss.indexOf('--primary: #2563EB') < 0 && themeCss.indexOf('--primary: #58E481') >= 0 &&
    themeCss.indexOf('--primary: #147A4E') >= 0 && phetCss.indexOf('--bento-primary: #147a4e') >= 0 &&
    headteacherHtml.indexOf('#2563EB') < 0 && headteacherHtml.indexOf('#147A4E') >= 0);
  check('浏览器主题色同步新配色', index.indexOf('name="theme-color" content="#147A4E"') >= 0 &&
    fs.readFileSync(path.join(root, 'web/js/layout.js'), 'utf8').indexOf("'#0a120e' : '#147a4e'") >= 0);
  const profileHtml = fs.readFileSync(path.join(root, 'web/profile.html'), 'utf8');
  const forestProfile = fs.readFileSync(path.join(root, 'web/css/forest-profile.css'), 'utf8');
  const profileApp = fs.readFileSync(path.join(root, 'web/js/profile-app.js'), 'utf8');
  check('学生/教师后台侧边导航', profileHtml.indexOf('profile-shell') >= 0 &&
    profileHtml.indexOf('profile-sidebar') >= 0 && profileHtml.indexOf('pside-nav') >= 0 &&
    (profileHtml.match(/data-tab="/g) || []).length === 6 && profileHtml.indexOf('profileSideToggle') >= 0 &&
    forestProfile.indexOf('.profile-sidebar') >= 0 && forestProfile.indexOf('.profile-side-toggle') >= 0 &&
    forestProfile.indexOf('@media (max-width: 1024px)') >= 0 && profileApp.indexOf('initSideNav') >= 0 &&
    profileApp.indexOf('psideHeadteacher') >= 0);
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
