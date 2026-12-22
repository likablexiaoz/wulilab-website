'use strict';
const { ok, readJson, readJsonLarge, assert, CODE, ApiError } = require('./http');
const assets = require('./assets');
const repo = require('./repository');
const config = require('./config');
const protect = require('./protect');

// 发送响应并明确返回「已处理」
function done(res, data, message) { ok(res, data, message); return true; }

/*
 * 资源上传路由。返回 true 表示已处理。
 */
async function handle(req, res, path, method) {
  // POST /api/assets/upload  { content_id, zip_base64 }
  if (path === '/api/assets/upload' && method === 'POST') {
    const b = await readJsonLarge(req, Math.ceil(config.assets.maxZipBytes * 1.4) + 1024 * 1024);
    assert(b.content_id, CODE.VALIDATION, 'content_id 必填', { content_id: '内容 ID 不能为空' });
    assert(repo.getContent(Number(b.content_id)), CODE.NOT_FOUND, '内容不存在');
    let result;
    try {
      result = assets.extractZip(b.zip_base64, Number(b.content_id));
    } catch (e) {
      // 损坏 ZIP 会触发 Buffer 越界等底层异常，统一转成 422，
      // 避免上传接口返回 500 或抛出堆栈
      throw new ApiError(CODE.VALIDATION, '文件包校验失败', { zip: (e && e.message) || '压缩包无法解析' });
    }
    // 入口发现：优先 index.html（含子目录，忽略大小写），再取根级 html，最后任意 html
    function pickEntry(htmls) {
      if (!htmls.length) return '';
      const idx = htmls.find(function (h) { return /(^|\/)index\.html?$/i.test(h); });
      if (idx) return idx;
      const root = htmls.find(function (h) { return h.indexOf('/') < 0; });
      return root || htmls[0];
    }
    const entry = pickEntry(result.html_entries);
    // 若请求里显式指定了入口且确实存在，用指定的
    const wanted = b.entry_file;
    const finalEntry = (wanted && result.files.indexOf(wanted) >= 0) ? wanted : entry;
    repo.updateContent(Number(b.content_id), {
      render_mode: 'package',
      asset_dir: result.asset_dir,
      entry_file: finalEntry
    });
    const skipped = result.skipped || [];
    let warning = '';
    if (!finalEntry) {
      warning = '压缩包内没有 HTML 文件，演示页将无法显示。请重新上传含 index.html 的文件包。';
    } else if (skipped.length) {
      warning = '出于安全已跳过 ' + skipped.length + ' 个危险文件（' +
        skipped.map(function (s) { return s.name; }).join('、') + '），其余文件已正常解压。';
    }
    return done(res, {
      asset_dir: result.asset_dir,
      entry_file: finalEntry,
      html_entries: result.html_entries,
      files: result.files,
      skipped: skipped,
      preview_url: finalEntry ? '/assets/' + result.asset_dir + '/' + finalEntry.split('/').map(encodeURIComponent).join('/') + '?t=' + protect.issuePreviewTicket(Number(b.content_id), req) : '',
      warning: warning
    }, '文件包已上传并解压');
  }

  // GET /api/assets/list?content_id=
  if (path === '/api/assets/list' && method === 'GET') {
    const url = new URL(req.url, 'http://localhost');
    const cid = url.searchParams.get('content_id');
    assert(cid, CODE.VALIDATION, 'content_id 必填');
    return done(res, { files: assets.listAssets(Number(cid)) });
  }

  // DELETE /api/assets?content_id=
  if (path === '/api/assets' && method === 'DELETE') {
    const b = await readJson(req).catch(function () { return {}; });
    const url = new URL(req.url, 'http://localhost');
    const cid = b.content_id || url.searchParams.get('content_id');
    assert(cid, CODE.VALIDATION, 'content_id 必填');
    const removed = assets.removeAssets(Number(cid));
    repo.updateContent(Number(cid), { render_mode: 'config', asset_dir: '', entry_file: '', html_code: '' });
    return done(res, { removed: removed }, '资源已清除');
  }

  return false;
}

module.exports = { handle };
