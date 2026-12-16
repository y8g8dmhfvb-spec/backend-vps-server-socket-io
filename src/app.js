const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const corsOptions = require('./config/cors');
const apiRateLimiter = require('./middlewares/rateLimiter');
const { getDb } = require('./database/connection');

// Initialize database
getDb();

const app = express();

// تمكين الثقة بالبروكسي لتمرير عنوان IP العميل الحقيقي من Nginx
app.set('trust proxy', 1);

// تفعيل ترويسات الأمان الأساسية
app.use(helmet({ contentSecurityPolicy: false }));

// تقييد الوصول للنطاقات الموثوقة فقط
app.use(cors(corsOptions));

// تحديد عدد الطلبات المسموح بها لكل IP
app.use('/api/', apiRateLimiter);

// تقليل حجم البيانات المستقبلة لمنع الإغراق
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: Math.floor(Date.now() / 1000),
    uptime: process.uptime(),
    service: 'backend-vps-server-socket-io',
  });
});

// Captcha & VicInfo
app.get('/api/vicinfomain/captcha', (req, res) => {
  res.json({
    captchaId: 'c_' + Date.now().toString(36),
    code: '1234',
    image: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40"><text x="20" y="28" font-size="22" fill="#0284c7" font-weight="bold">1234</text></svg>',
  });
});

app.post('/api/vicinfomain/createRequest', (req, res) => {
  res.json({ success: true, requestId: 'req_' + Date.now(), timestamp: new Date().toISOString() });
});

app.all('/api/iam', (req, res) => {
  res.json({ active: true, sessionExpired: false, updatedAt: new Date().toISOString() });
});

// Mount Modules
const authRoutes = require('./modules/auth/auth.routes');
const usersRoutes = require('./modules/users/users.routes');
const chatRoutes = require('./modules/chat/chat.routes');

app.use('/api/admin', authRoutes);
app.use('/api', usersRoutes);
app.use('/api', chatRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[AppError]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

module.exports = app;
