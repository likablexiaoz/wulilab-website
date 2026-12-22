'use strict';
const path = require('path');

module.exports = {
  port: Number(process.env.PORT) || 8787,
  host: process.env.HOST || '127.0.0.1',
  // SEO 用的站点公开地址，部署时通过 SITE_URL 覆盖为正式域名（不要带尾部斜杠）
  siteBaseUrl: process.env.SITE_URL || 'http://127.0.0.1:8787',
  dbFile: process.env.DB_FILE || path.join(__dirname, '..', 'data', 'cms.db'),
  pageSize: {
    default: 10,
    max: 100
  },
  // 内容状态枚举：草稿 / 已发布 / 已归档
  statuses: ['draft', 'published', 'archived'],
  // 认证配置（令牌密钥建议用环境变量覆盖；默认管理员仅用于本地初始化）
  auth: {
    secret: process.env.AUTH_SECRET || 'phy-lab-local-dev-secret-change-me',
    tokenTtl: 24 * 3600, // 令牌有效期 24 小时（秒）
    defaultAdmin: {
      username: process.env.ADMIN_USER || 'admin',
      password: process.env.ADMIN_PASSWORD || 'admin123'
    }
  },
  // 搜索引擎：必应站点验证与 IndexNow 即时推送
  bingVerification: process.env.BING_VERIFICATION_CODE || '',
  indexNow: {
    enabled: process.env.INDEXNOW_ENABLED !== 'false',
    key: process.env.INDEXNOW_KEY || 'aacf94f5bef6b7345cfa32c8a54ba057',
    endpoint: 'https://api.indexnow.org/indexnow'
  },
  // 公开注册：默认开放学生注册；教师注册需邀请码，管理员只能由后台创建
  registration: {
    enabled: process.env.REGISTRATION_ENABLED !== 'false',
    minPasswordLength: 8,
    teacherCode: process.env.REGISTER_TEACHER_CODE || '8888'
  },
  // 内容保护：反爬取 / 防盗链 / 限流 / 源码加密下发
  protection: {
    enabled: process.env.SHIELD_ENABLED !== 'false',
    secret: process.env.SHIELD_SECRET || process.env.AUTH_SECRET || 'phy-lab-shield-secret-change-me',
    pageCookieTtl: 900,       // 页面访问凭证（秒）
    ticketTtl: 180,           // 演示 / 源码访问票据（秒）
    previewTtl: 300,          // 管理端上传预览票据（秒）
    pageLimit: { max: 600, windowMs: 60000 },
    apiLimit: { max: 6000, windowMs: 60000 },
    sourceLimit: { max: 600, windowMs: 60000 },
    authLimit: { max: 240, windowMs: 300000 },
    crawl: { maxPerMinute: 100 },
    banMs: { crawl: 10 * 60 * 1000, trap: 24 * 3600 * 1000 }
  },
  // 动画资源上传与解压限制（安全边界）
  assets: {
    dir: path.join(__dirname, '..', 'web', 'assets'),
    maxZipBytes: 12 * 1024 * 1024,      // 压缩包上限 12MB
    maxTotalBytes: 30 * 1024 * 1024,    // 解压后总量上限 30MB
    maxFileBytes: 8 * 1024 * 1024,      // 单文件上限 8MB
    maxFiles: 200,                      // 最多文件数
    // 允许上传的静态资源类型（仅作参考，不再参与拦截——未知扩展名放行，安全由 deniedExt 黑名单保证）
    allowedExt: [
      '.html','.htm','.css','.js','.mjs','.json','.map','.xml','.txt','.md','.csv',
      '.svg','.png','.jpg','.jpeg','.gif','.webp','.bmp','.avif','.ico',
      '.woff','.woff2','.ttf','.otf','.eot',
      '.mp3','.wav','.ogg','.m4a','.flac','.aac',
      '.mp4','.webm','.mov','.m4v','.ogv',
      '.glb','.gltf','.obj','.mtl','.fbx','.dae','.stl',
      '.pdf'
    ],
    // 危险类型：可执行、服务端脚本、脚本配置，一律拒绝
    deniedExt: [
      '.php','.php3','.php4','.php5','.phtml','.jsp','.jspx','.asp','.aspx','.ashx',
      '.exe','.dll','.so','.dylib','.bin','.msi','.deb','.rpm','.app','.apk',
      '.sh','.bash','.bat','.cmd','.ps1','.vbs','.py','.rb','.pl','.lua','.jar','.war',
      '.htaccess','.htpasswd','.env','.ini','.conf','.sql','.db','.sqlite'
    ]
  }
};
