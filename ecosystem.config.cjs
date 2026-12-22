/*
 * PM2 启动配置（宝塔 Node 项目 / PM2 管理器可直接用）
 * 使用方式：在本文件所在目录执行 `pm2 start ecosystem.config.cjs`
 * 环境变量已集中在此，首次部署请先修改 AUTH_SECRET 与 ADMIN_PASSWORD。
 */
module.exports = {
  apps: [
    {
      name: 'physics-lab',
      // PM2 中 script 相对 cwd 解析，故写 ./server.js
      // 须在项目根目录（本配置文件所在目录）执行 pm2 start
      script: './server.js',
      // 运行目录设为 cms-backend/，保证 __dirname 相对引用（web/、physics-demo/）正确
      cwd: './cms-backend',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',        // 配合宝塔反向代理，仅监听本机
        PORT: '8787',            // Node 服务端口，与宝塔反代目标一致
        SITE_URL: 'https://your-domain.example', // SEO 用公开地址，改成正式域名（不要带尾部斜杠）
        // ===== 上线前务必修改以下三项 =====
        AUTH_SECRET: 'CHANGE-ME-to-a-long-random-string',
        ADMIN_USER: 'admin',
        ADMIN_PASSWORD: 'CHANGE-ME-strong-password',
        // 公开注册：默认开启；教师邀请码可在此预设，也可登录后台修改
        REGISTRATION_ENABLED: 'true',
        REGISTER_TEACHER_CODE: '8888',
        // 必应站点验证：在 Bing Webmaster Tools 获取验证码后填入
        BING_VERIFICATION_CODE: '',
        INDEXNOW_ENABLED: 'true',
        INDEXNOW_KEY: 'aacf94f5bef6b7345cfa32c8a54ba057'
      },
      // Node 22 内置 sqlite 会输出实验性警告，不影响运行
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      merge_logs: true,
      autorestart: true,
      max_restarts: 10
    }
  ]
};
