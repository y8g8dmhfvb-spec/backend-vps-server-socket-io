const rateLimit = require('express-rate-limit');
const env = require('../config/env');

// محدد معدل الطلبات العام لكافة واجهات API
const apiRateLimiter = rateLimit({
  windowMs: env.rateLimit.windowMs,
  max: env.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تم تجاوز الحد المسموح به من الطلبات، يرجى المحاولة لاحقاً.' },
});

// محدد صارم لتسجيل الدخول لمنع هجمات التخمين والقوة الغاشمة (Brute Force)
const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 دقيقة
  max: 15, // 15 محاولة كحد أقصى
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تم تجاوز عدد محاولات تسجيل الدخول المسموح بها، يرجى الانتظار 15 دقيقة.' },
});

// محدد للخدمات الحساسة (إنشاء الطلبات والتحقق)
const sensitiveRateLimiter = rateLimit({
  windowMs: 5 * 60 * 1000, // 5 دقائق
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'تم تجاوز الحد المسموح به من الطلبات لهذه الخدمة، يرجى المحاولة لاحقاً.' },
});

module.exports = apiRateLimiter;
module.exports.apiRateLimiter = apiRateLimiter;
module.exports.authRateLimiter = authRateLimiter;
module.exports.sensitiveRateLimiter = sensitiveRateLimiter;
