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
app.options('*', cors(corsOptions));

// تحديد عدد الطلبات المسموح بها لكل IP
app.use('/api/', apiRateLimiter);

// رفع سعة استقبال JSON لاستيعاب صور التحقق
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health Check
app.get('/', (req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'backend-vps-server-socket-io',
    gateway: 'Tameni API & WebSocket Gateway',
    timestamp: Math.floor(Date.now() / 1000),
  });
});

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: Math.floor(Date.now() / 1000),
    uptime: process.uptime(),
    service: 'backend-vps-server-socket-io',
  });
});

// Probe Endpoint for Connectivity Checks
app.get('/api/raj/probe', (req, res) => {
  res.status(200).json({ ok: true, timestamp: Date.now() });
});

// Mount Modules
const authRoutes = require('./modules/auth/auth.routes');
const adminRoutes = require('./modules/admin/admin.routes');
const usersRoutes = require('./modules/users/users.routes');
const chatRoutes = require('./modules/chat/chat.routes');
const servicesRoutes = require('./modules/services/services.routes');

app.use('/api/admin', authRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', usersRoutes);
app.use('/api', chatRoutes);
app.use('/api', servicesRoutes);

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('[AppError]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal Server Error' });
});

module.exports = app;
