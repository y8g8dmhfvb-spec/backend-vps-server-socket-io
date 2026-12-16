module.exports = {
  apps: [
    {
      name: 'tameni-backend-vps',
      script: './server.js',

      // 1. حرج لقاعدة بيانات SQLite و Socket.IO:
      // يمنع تعدد العمليات (Cluster) لتجنب قفل قاعدة البيانات وتشتت غرف السوكيت بدون Redis
      exec_mode: 'fork',
      instances: 1,

      // 2. إدارة الاستقرار والذاكرة:
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',

      // 3. مهلة الإغلاق الآمن (Graceful Shutdown):
      // تمنح SQLite وقتاً كافياً لحفظ بيانات WAL بأمان عند إعادة التشغيل
      kill_timeout: 5000,
      wait_ready: true,
      listen_timeout: 10000,

      // 4. متغيرات البيئة:
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 3001,
      },

      // 5. تنظيم السجلات:
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    },
  ],
};
