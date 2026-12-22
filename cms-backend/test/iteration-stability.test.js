'use strict';
// 迭代轮 3：首页链接结构与 SEO 容错回归
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
const fs = require('fs');
const path = require('path');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}

(async () => {
  console.log('\n== 迭代稳定性测试 ==');
  const hero = await fetch(BASE + '/js/hero-showcase.js').then((r) => r.text());
  check('首屏轮播独立脚本', hero.indexOf('initHeroShowcase') >= 0 || hero.indexOf('heroShowcase') >= 0);

  const seo = await fetch(BASE + '/js/seo.js').then((r) => r.text());
  check('SEO 描述读取有容错', seo.indexOf('function metaDescription') >= 0);
  check('详情标题读取有回退', seo.indexOf('? demoTitle.textContent.trim() : document.title') >= 0 &&
    seo.indexOf('? detailTitle.textContent.trim() : document.title') >= 0);
  check('列表观察器提前结束', seo.indexOf('function listsReady') >= 0 && seo.indexOf('if (listsReady()) observer.disconnect()') >= 0);

  const demoPage = await fetch(BASE + '/demo.html?id=1').then((r) => r.text());
  const render = await fetch(BASE + '/js/demo-render.js').then((r) => r.text());
  check('演示页含分享按钮', demoPage.indexOf('id="shareBtn"') >= 0);
  check('分享按钮已实现复制', render.indexOf("id === 'shareBtn'") >= 0 || render.indexOf("$('shareBtn')") >= 0);
  check('收藏与完成有反馈', render.indexOf("window.Toast.show(isFavorite") >= 0 && render.indexOf('已标记为学完') >= 0);
  check('srcdoc 沙箱不含同源权限', render.indexOf('function makeIframe(attrs, sameOrigin)') >= 0 &&
    render.indexOf("if (sameOrigin) sandbox += ' allow-same-origin'") >= 0 &&
    render.indexOf("makeIframe({ title: 'HTML 动画演示' }, false)") >= 0);

  const layout = await fetch(BASE + '/js/layout.js').then((r) => r.text());
  const layoutCss = await fetch(BASE + '/css/layout.css').then((r) => r.text());
  check('提供主要内容跳转', layout.indexOf('skip-link') >= 0 && layout.indexOf("id = 'mainContent'") >= 0);
  check('跳转链接有焦点样式', layoutCss.indexOf('.skip-link:focus') >= 0);
  check('提供问题反馈入口', layout.indexOf('feedbackTrigger') >= 0 && layout.indexOf('buildFeedback') >= 0 &&
    layoutCss.indexOf('.fb-overlay') >= 0);

  const courseApp = await fetch(BASE + '/js/course-app.js').then((r) => r.text());
  check('课程卡片清除骨架占位', courseApp.indexOf('box.innerHTML = \'\';') >= 0);
  const demoRender = await fetch(BASE + '/js/demo-render.js').then((r) => r.text());
  check('演示下拉按章节分组', demoRender.indexOf("document.createElement('optgroup')") >= 0 &&
    demoRender.indexOf('groups[key] = document.createElement') >= 0);
  check('演示下拉全量分页', demoRender.indexOf('pagination.totalPages') >= 0);

  const themeCss = await fetch(BASE + '/css/theme.css').then((r) => r.text());
  const indexHtml = await fetch(BASE + '/index.html').then((r) => r.text());
  check('深色实验室主题已接入', indexHtml.indexOf('/css/theme.css') >= 0 &&
    themeCss.indexOf('--primary: #58E481') >= 0);
  check('明暗主题切换入口存在', layout.indexOf('themeToggle') >= 0 && layout.indexOf('site-theme') >= 0);
  check('默认主题为明亮森林绿', indexHtml.indexOf('data-theme="light"') >= 0 &&
    layout.indexOf("var stored = 'light'") >= 0 && layout.indexOf("localStorage.getItem(key) || 'light'") >= 0);

  const utils = await fetch(BASE + '/js/utils.js').then((r) => r.text());
  const categoryApp = await fetch(BASE + '/js/category-app.js').then((r) => r.text());
  check('演示缩略图映射函数存在', utils.indexOf('function demoThumb') >= 0);
  check('目录卡片使用截图', categoryApp.indexOf('Utils.demoThumb(c)') >= 0);
  check('批量截图脚本存在', fs.existsSync(path.join(__dirname, '..', 'scripts', 'generate-thumbnails.js')));
  check('首页仅保留主推实验与功能总览', indexHtml.indexOf('hero-feature') >= 0 &&
    indexHtml.indexOf('hero-showcase') >= 0 && indexHtml.indexOf('feature-hub') >= 0 &&
    indexHtml.indexOf('feature-strip') < 0 && indexHtml.indexOf('homeSearchForm') < 0 &&
    indexHtml.indexOf('topic-map') < 0 && indexHtml.indexOf('homeFeatured') < 0);
  check('首页恰好两个 section', (indexHtml.match(/<section/g) || []).length === 2,
    '实际 ' + (indexHtml.match(/<section/g) || []).length);
  check('功能总览紧跟 Hero 之后', indexHtml.indexOf('featureHub') > indexHtml.indexOf('hero-feature') &&
    indexHtml.indexOf('featureHub') < indexHtml.indexOf('data-slot="footer"'));
  check('主推实验使用真实截图', indexHtml.indexOf('/thumbs/tb-a134a64e097178ae.png') >= 0);

  const tokens = await fetch(BASE + '/css/tokens.css').then((r) => r.text());
  check('宽屏版心扩大', tokens.indexOf('--maxw: 2200px') >= 0 && tokens.indexOf('--page-gutter: clamp(12px, 3vw, 48px)') >= 0);
  check('主推区有多张幻灯片', (indexHtml.match(/class="showcase-slide/g) || []).length >= 5);
  check('幻灯片支持切换', themeCss.indexOf('.showcase-arrow') >= 0 && themeCss.indexOf('.showcase-dots') >= 0 &&
    hero.indexOf('heroShowcase') >= 0 && indexHtml.indexOf('/js/hero-showcase.js') >= 0);
  const coursesHtml = await fetch(BASE + '/courses.html').then((r) => r.text());
  const courseListApp = await fetch(BASE + '/js/course-app.js').then((r) => r.text());
  check('课程页定位为教师备课', coursesHtml.indexOf('教师备课单元') >= 0 && coursesHtml.indexOf('教学单元') >= 0);
  check('课程卡改为备课入口', courseListApp.indexOf('teacher-course-card') >= 0 &&
    courseListApp.indexOf('进入备课单元') >= 0);
  const wrapper = fs.readFileSync(path.join(__dirname, '..', '..', 'web/geogebra/demos/tb-e2db59bc7e6e2795.html'), 'utf8');
  check('GeoGebra 画布按容器尺寸初始化', wrapper.indexOf('width:document.documentElement.clientWidth') >= 0 &&
    wrapper.indexOf('width:1000,height:700') < 0);
  check('全屏尺寸变化触发重建', wrapper.indexOf('addEventListener("resize"') >= 0 &&
    wrapper.indexOf('location.reload()') >= 0);
  check('演示标题限制溢出', themeCss.indexOf('#demoTitle') >= 0 && themeCss.indexOf('overflow-wrap: anywhere') >= 0);
  check('正文与辅助文字增强', themeCss.indexOf('--text-2: #C7DACD') >= 0 &&
    themeCss.indexOf('body { font-size: 18px') >= 0 && themeCss.indexOf('.crumb, .crumb a, .crumb span') >= 0);
  const ambientCss = await fetch(BASE + '/css/ambient.css').then((r) => r.text());
  check('两侧星场与轨道动效存在', indexHtml.indexOf('starfield sf-1') >= 0 &&
    ambientCss.indexOf('@keyframes star-twinkle') >= 0 && ambientCss.indexOf('@keyframes orbit-spin') >= 0);
  check('星际效果可动态调节', layout.indexOf('buildAmbientControl') >= 0 &&
    layout.indexOf('ambient-settings') >= 0 && ambientCss.indexOf('data-star-density') >= 0);

  for (const p of ['/', '/demo.html?id=1', '/course.html?id=1']) {
    const html = await fetch(BASE + p).then((r) => r.text());
    check('页面可访问 ' + p, html.includes('application/ld+json') || html.includes('seo.js'));
  }
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
