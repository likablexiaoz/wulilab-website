'use strict';
// PWA 与 Android 原生工程回归：清单、Service Worker、图标、离线页、全站接入
const fs = require('fs');
const path = require('path');
const BASE = process.env.BASE || 'http://127.0.0.1:8787';
function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
(async () => {
  console.log('\n== PWA / App 回归测试 ==');
  const root = path.join(__dirname, '..', '..');

  const mfRes = await fetch(BASE + '/manifest.webmanifest');
  const mfText = await mfRes.text();
  let mf = {};
  try { mf = JSON.parse(mfText); } catch (e) {}
  check('manifest 可访问且为正确 MIME', mfRes.status === 200 &&
    /application\/manifest\+json/.test(mfRes.headers.get('content-type') || ''));
  check('manifest 字段完整', mf.name && mf.short_name && mf.start_url && mf.scope === '/' &&
    mf.display === 'standalone' && mf.theme_color === '#147A4E' && Array.isArray(mf.icons) && mf.icons.length >= 4 &&
    Array.isArray(mf.shortcuts) && mf.shortcuts.length >= 3);

  // 图标存在且为 PNG
  let iconsOk = true;
  for (const ic of (mf.icons || [])) {
    const r = await fetch(BASE + ic.src);
    const buf = Buffer.from(await r.arrayBuffer());
    if (r.status !== 200 || buf.slice(0, 8).toString('hex') !== '89504e470d0a1a0a') iconsOk = false;
  }
  check('manifest 图标全部可访问且为 PNG', iconsOk);

  const swRes = await fetch(BASE + '/sw.js');
  const swText = await swRes.text();
  check('sw.js 可访问且带根作用域头', swRes.status === 200 &&
    swRes.headers.get('service-worker-allowed') === '/' &&
    /no-cache/.test(swRes.headers.get('cache-control') || '') &&
    swText.indexOf('wulilab-pwa-v2') >= 0 && swText.indexOf('/offline.html') >= 0 &&
    swText.indexOf("request.mode === 'navigate'") >= 0 && swText.indexOf('isExcluded') >= 0);

  for (const p of ['/offline.html', '/app', '/app.html', '/js/pwa.js', '/icons/icon-192.png', '/icons/apple-touch-icon.png', '/icons/favicon-32.png']) {
    const r = await fetch(BASE + p);
    check('可访问 ' + p, r.status === 200, 'status=' + r.status);
  }

  // 全站 HTML 接入 manifest / iOS meta / pwa.js
  const webDir = path.join(root, 'web');
  const pages = fs.readdirSync(webDir).filter(f => f.endsWith('.html') && !f.startsWith('__'));
  const missing = pages.filter(f => {
    const s = fs.readFileSync(path.join(webDir, f), 'utf8');
    return s.indexOf('rel="manifest"') < 0 || s.indexOf('/js/pwa.js') < 0 || s.indexOf('apple-touch-icon') < 0;
  });
  check('全部前台页面接入 PWA 清单与安装脚本', missing.length === 0, missing.join(','));

  // app.html 内容
  const appHtml = fs.readFileSync(path.join(webDir, 'app.html'), 'utf8');
  check('安装引导页包含安装按钮与步骤', appHtml.indexOf('id="appInstallBtn"') >= 0 &&
    appHtml.indexOf('id="installSteps"') >= 0 && appHtml.indexOf('添加到主屏幕') >= 0 &&
    appHtml.indexOf('/downloads/wulilab-app-1.0.0.apk') >= 0);

  // 首次访问 App 推广弹窗：一次性、独立跳转按钮、按页面/环境排除
  const promoRes = await fetch(BASE + '/js/app-popup.js');
  const promo = await promoRes.text();
  check('首次访问 App 弹窗脚本可访问', promoRes.status === 200 &&
    (promoRes.headers.get('content-type') || '').indexOf('javascript') >= 0);
  check('弹窗具备一次性标记与独立跳转按钮', promo.indexOf('wl_app_promo_v1') >= 0 &&
    promo.indexOf('href="/app"') >= 0 && promo.indexOf('前往 App 下载页') >= 0 &&
    promo.indexOf('Escape') >= 0 && promo.indexOf('localStorage') >= 0);
  check('弹窗在下载页/后台/登录页/原生壳内不弹出', promo.indexOf('isAppPage') >= 0 &&
    promo.indexOf('(admin|headteacher|login|register|offline)') >= 0 &&
    promo.indexOf('isNative') >= 0 && promo.indexOf('isStandalone') >= 0);
  const layoutJs = fs.readFileSync(path.join(webDir, 'js', 'layout.js'), 'utf8');
  check('公共布局自动加载 App 弹窗脚本', layoutJs.indexOf("ensureScript('/js/app-popup.js?v=1')") >= 0);
  const layoutVer = new Set();
  pages.forEach(f => {
    const s = fs.readFileSync(path.join(webDir, f), 'utf8');
    const m = s.match(/layout\.js\?v=([0-9a-z]+)/);
    if (m) layoutVer.add(m[1]);
  });
  check('布局脚本版本统一', layoutVer.size === 1 && layoutVer.has('19'), [...layoutVer].join(','));

  // Android 原生工程文件齐全
  const androidDir = path.join(root, 'app', 'android');
  const aFiles = [
    'settings.gradle', 'build.gradle', 'gradle.properties', 'app/build.gradle', 'app/proguard-rules.pro',
    'app/src/main/AndroidManifest.xml', 'app/src/main/java/cn/wulilab/physicslab/MainActivity.java',
    'app/src/main/res/layout/activity_main.xml', 'app/src/main/res/values/strings.xml',
    'app/src/main/res/values/styles.xml', 'app/src/main/res/drawable/splash_bg.xml',
    'app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml', 'app/src/main/res/mipmap-xxxhdpi/ic_launcher.png',
    'app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png', 'app/src/main/res/drawable/ic_splash_logo.png'
  ];
  const missingA = aFiles.filter(f => !fs.existsSync(path.join(androidDir, f)));
  check('Android 原生工程文件齐全', missingA.length === 0, missingA.join(','));
  const java = fs.readFileSync(path.join(androidDir, 'app/src/main/java/cn/wulilab/physicslab/MainActivity.java'), 'utf8');
  check('原生壳包含桥接/文件保存/离线页/返回键', java.indexOf('addJavascriptInterface') >= 0 &&
    java.indexOf('saveFile') >= 0 && java.indexOf('MediaStore.Downloads') >= 0 &&
    java.indexOf('onShowFileChooser') >= 0 && java.indexOf('onShowFileChooser') >= 0 &&
    java.indexOf('onReceivedError') >= 0 && java.indexOf('onBackPressed') >= 0 && java.indexOf('wulilab.cn') >= 0);
  const manifestXml = fs.readFileSync(path.join(androidDir, 'app/src/main/AndroidManifest.xml'), 'utf8');
  check('Android 清单配置权限与启动 Activity', manifestXml.indexOf('INTERNET') >= 0 &&
    manifestXml.indexOf('MainActivity') >= 0 && manifestXml.indexOf('LAUNCHER') >= 0 && manifestXml.indexOf('exported="true"') >= 0);
  const wf = path.join(root, '.github', 'workflows', 'android-build.yml');
  check('GitHub Actions 自动打包工作流存在', fs.existsSync(wf) &&
    fs.readFileSync(wf, 'utf8').indexOf('assembleDebug') >= 0 && fs.readFileSync(wf, 'utf8').indexOf('assembleRelease') >= 0);
  console.log('\n== 测试结束 ==');
})().catch(e => { console.error('测试异常:', e); process.exitCode = 1; });
