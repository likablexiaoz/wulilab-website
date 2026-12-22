'use strict';
// PHP 版种子与演示资源一致性回归
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');

function check(name, cond, detail) {
  if (cond) console.log('  PASS  ' + name);
  else { console.log('  FAIL  ' + name + '  ' + (detail || '')); process.exitCode = 1; }
}
function readJson(p) { return JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8')); }

(async () => {
  console.log('\n== PHP 种子一致性测试 ==');
  const chapters = readJson('php-site/seed/chapters.json');
  const courses = readJson('php-site/seed/courses.json');
  const demos = readJson('php-site/seed/demos.json');
  const questions = readJson('php-site/seed/question-demos.json');
  check('章节种子数量一致', chapters.length === 1079, chapters.length);
  check('课程种子完整', courses.length === 6, courses.length);
  check('旧演示配置兼容', typeof demos === 'object', Object.keys(demos).length);
  check('题目演示种子完整', questions.length === 8, questions.length);

  const missing = chapters.filter(function (c) {
    return !c.file || !fs.existsSync(path.join(ROOT, 'php-site', 'geogebra', c.file));
  });
  check('所有章节演示文件存在', missing.length === 0, missing.slice(0, 5).map((x) => x.title).join(','));
  check('GeoGebra 加载脚本存在', fs.existsSync(path.join(ROOT, 'php-site/geogebra/GeoGebra/deployggb.js')));
  console.log('\n== 测试结束 ==');
})().catch((e) => { console.error('测试异常:', e); process.exitCode = 1; });
