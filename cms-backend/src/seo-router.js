'use strict';
/*
 * seo-router.js — 必应抓取增强
 * 公开 SEO 配置 + 管理员 IndexNow 即时推送。
 */
const { ok, readJson, assert, CODE, ApiError } = require('./http');
const config = require('./config');

async function handle(req, res, path, method) {
  const base = config.siteBaseUrl.replace(/\/+$/, '');

  if (path === '/api/seo/config' && method === 'GET') {
    ok(res, {
      siteBaseUrl: base,
      bingVerification: config.bingVerification || '',
      indexNowEnabled: !!config.indexNow.enabled
    });
    return true;
  }

  if (path === '/api/indexnow' && method === 'POST') {
    if (!req.user || req.user.role !== 'admin') throw new ApiError(CODE.FORBIDDEN, '需要管理员权限');
    assert(config.indexNow.enabled, CODE.FORBIDDEN, 'IndexNow 已关闭');
    const b = await readJson(req);
    let urls = Array.isArray(b.urls) ? b.urls : [];
    if (!urls.length) urls = [base + '/'];
    urls = urls.map(function (u) { return String(u).trim(); })
      .filter(function (u) { return u.indexOf(base) === 0; });
    assert(urls.length, CODE.VALIDATION, '提交地址必须属于当前站点');
    const key = config.indexNow.key;
    const payload = {
      host: new URL(base).host,
      key: key,
      keyLocation: base + '/bing-' + key + '.txt',
      urlList: urls.slice(0, 10000)
    };
    let upstream;
    try {
      const r = await fetch(config.indexNow.endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
      });
      upstream = { status: r.status, body: (await r.text()).slice(0, 500) };
    } catch (e) {
      throw new ApiError(CODE.SERVER_ERROR, 'IndexNow 提交失败：' + e.message);
    }
    ok(res, {
      submitted: payload.urlList.length,
      upstream: upstream,
      keyLocation: payload.keyLocation
    }, upstream.status >= 200 && upstream.status < 300 ? '已提交到必应 IndexNow' : 'IndexNow 返回异常状态');
    return true;
  }

  return false;
}

module.exports = { handle };
