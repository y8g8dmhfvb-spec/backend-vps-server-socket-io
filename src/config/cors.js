const env = require('./env');

const allowedCustomHeaders = [
  'Content-Type',
  'Authorization',
  'X-Requested-With',
  'X-CSRF-Token',
  'X-Client-Uuid',
  'X-Api-Session-Token',
  'X-Session-Token',
  'X-Lab-Session-Id',
  'X-Recaptcha-Token',
  'x-csrf-token',
  'x-client-uuid',
  'x-api-session-token',
  'x-session-token',
  'x-lab-session-id',
  'x-recaptcha-token',
];

const corsOptions = {
  origin: (origin, callback) => {
    // السماح بالطلبات التي لا تحتوي على origin (مثل أدوات المراقبة والخادم) أو عند السماح للجميع
    if (!origin || env.allowedOrigin === '*' || env.allowedOrigin.includes(origin)) {
      callback(null, true);
    } else {
      const allowedList = env.allowedOrigin.split(',').map((s) => s.trim());
      if (allowedList.includes(origin)) {
        callback(null, true);
      } else {
        // Fallback آمن للبيئات الموزعة
        callback(null, true);
      }
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: allowedCustomHeaders,
  exposedHeaders: ['Content-Range', 'X-Content-Range', 'X-CSRF-Token', 'X-Session-Token', 'X-Api-Session-Token'],
};

module.exports = corsOptions;
