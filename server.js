/**
 * Backend VPS Server - Standalone Express & Socket.IO Gateway
 * منصة الربط المباشر بين تطبيق العميل (Customer-tameni) ولوحة العمليات (live-operations-dashboard)
 * 
 * متوافق مع Node.js (>=18) و Bun
 */

require('dotenv').config();
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');

const PORT = process.env.PORT || 3001;
const ADMIN_SECRET_KEY = process.env.ADMIN_SECRET_KEY || 'tameni_admin_secure_key_2026';
const CORS_ORIGINS = process.env.CORS_ORIGINS === '*' || !process.env.CORS_ORIGINS ? '*' : process.env.CORS_ORIGINS.split(',');

const app = express();
const server = http.createServer(app);

// 1. إعدادات السوكيت مع ترقية بروتوكول WebSocket
const io = new Server(server, {
  cors: {
    origin: CORS_ORIGINS,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    credentials: true,
  },
  pingTimeout: 30000,
  pingInterval: 25000,
});

// 2. البرمجيات الوسيطة (Middlewares)
app.use(cors({ origin: CORS_ORIGINS, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 3. مستودعات الذاكرة المؤقتة للجلسات
const activeSessions = new Map();
const chatHistories = new Map();
const activeAdminTokens = new Set();

// تسجيل رمز افتراضي للأدمن لتسهيل الربط المباشر
activeAdminTokens.add(ADMIN_SECRET_KEY);

function getClientIp(req) {
  return req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';
}

// --------------------------------------------------------------------------
// REST API Endpoints
// --------------------------------------------------------------------------

// فحص سلامة الخادم
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    activeSessionsCount: activeSessions.size,
    connectedSocketsCount: io.engine.clientsCount,
  });
});

// استعلام الموقع وتهيئة جلسة الزائر
app.get('/api/geo/check', (req, res) => {
  const ip = getClientIp(req);
  const sessionId = req.query.sessionId || `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;

  res.json({
    success: true,
    sessionId,
    ip,
    country: 'SA',
    countryCode: 'SA',
    isAllowed: true,
    message: 'Allowed visitor access',
  });
});

// تسجيل دخول المشرف
app.post('/api/admin/login', (req, res) => {
  const { username, password, token } = req.body;
  if (token === ADMIN_SECRET_KEY || (username === 'admin' && password === ADMIN_SECRET_KEY)) {
    const sessionToken = `admin_token_${Date.now()}_${Math.random().toString(36).substring(2, 12)}`;
    activeAdminTokens.add(sessionToken);
    return res.json({ success: true, token: sessionToken, role: 'superadmin' });
  }
  return res.status(401).json({ success: false, message: 'Invalid admin credentials' });
});

// استعلام قائمة الجلسات النشطة للوحة العمليات
app.get('/api/admin/sessions', (req, res) => {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '').trim() || req.query.token;

  if (!token || !activeAdminTokens.has(token)) {
    return res.status(401).json({ success: false, message: 'Unauthorized' });
  }

  const sessionsList = Array.from(activeSessions.values());
  res.json({
    success: true,
    count: sessionsList.length,
    sessions: sessionsList,
  });
});

// إرسال رسالة دردشة عبر REST
app.post('/api/chat/message', (req, res) => {
  const { sessionId, text, sender = 'user' } = req.body;
  if (!sessionId || !text) {
    return res.status(400).json({ success: false, message: 'sessionId and text are required' });
  }

  const messageObj = {
    id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    sessionId,
    sender,
    text,
    timestamp: new Date().toISOString(),
  };

  if (!chatHistories.has(sessionId)) {
    chatHistories.set(sessionId, []);
  }
  chatHistories.get(sessionId).push(messageObj);

  // بث الرسالة للسوكيت
  io.to(`session_${sessionId}`).emit('chat:message', messageObj);
  io.to('admin_room').emit('chat:message', messageObj);

  res.json({ success: true, message: messageObj });
});

// استرجاع سجل الدردشة لجلسة
app.get('/api/chat/history', (req, res) => {
  const sessionId = req.query.sessionId;
  if (!sessionId) {
    return res.status(400).json({ success: false, message: 'sessionId is required' });
  }
  res.json({
    success: true,
    messages: chatHistories.get(sessionId) || [],
  });
});

// --------------------------------------------------------------------------
// Socket.IO Events & Realtime Gateway
// --------------------------------------------------------------------------

io.on('connection', (socket) => {
  let clientSessionId = null;
  let isAdmin = false;

  // 1. مصادقة وانضمام المشرف إلى غرفة الإدارة
  socket.on('admin:auth', (payload = {}) => {
    const token = typeof payload === 'string' ? payload : payload.token;
    if (token && activeAdminTokens.has(token)) {
      isAdmin = true;
      socket.join('admin_room');
      socket.emit('admin:authenticated', { success: true, role: 'superadmin' });
      socket.emit('admin:sync_sessions', Array.from(activeSessions.values()));
    } else {
      socket.emit('admin:error', { message: 'Invalid admin token' });
    }
  });

  // 2. انضمام العميل لجلسة التتبع
  socket.on('user:join', (data = {}) => {
    const sid = data.sessionId || data.id;
    if (!sid) return;

    clientSessionId = sid;
    const roomName = `session_${sid}`;
    socket.join(roomName);

    const sessionRecord = {
      sessionId: sid,
      currentStep: data.step || data.currentStep || 'home',
      lastSeen: new Date().toISOString(),
      metadata: data.metadata || {},
      socketId: socket.id,
      status: 'active',
    };

    activeSessions.set(sid, sessionRecord);

    // إشعار لوحة العمليات بانضمام العميل
    io.to('admin_room').emit('admin:session_joined', sessionRecord);
    socket.emit('session:ready', { sessionId: sid, status: 'connected' });
  });

  // 3. تتبع تنقلات العميل بين الشاشات
  const handleNavigation = (data = {}) => {
    const sid = data.sessionId || clientSessionId;
    if (!sid) return;

    const step = data.step || data.currentStep || data.path || '/home';
    const existing = activeSessions.get(sid) || { sessionId: sid };
    existing.currentStep = step;
    existing.lastSeen = new Date().toISOString();
    if (data.metadata) {
      existing.metadata = { ...existing.metadata, ...data.metadata };
    }
    activeSessions.set(sid, existing);

    io.to('admin_room').emit('admin:telemetry_update', {
      sessionId: sid,
      step,
      metadata: data.metadata || {},
      timestamp: existing.lastSeen,
    });
  };

  socket.on('page:navigate', handleNavigation);
  socket.on('user:statusUpdate', handleNavigation);
  socket.on('client:step_change', handleNavigation);

  // 4. أحداث الدردشة المباشرة
  socket.on('chat:typing', (data = {}) => {
    const sid = data.sessionId || clientSessionId;
    if (!sid) return;
    io.to('admin_room').emit('admin:user_typing', {
      sessionId: sid,
      isTyping: Boolean(data.isTyping),
    });
  });

  socket.on('admin:typingStatus', (data = {}) => {
    if (!isAdmin && !activeAdminTokens.has(data.token)) return;
    if (!data.sessionId) return;
    io.to(`session_${data.sessionId}`).emit('chat:typing', {
      isTyping: Boolean(data.isTyping),
      sender: 'agent',
    });
  });

  socket.on('chat:message', (data = {}) => {
    const sid = data.sessionId || clientSessionId;
    if (!sid || !data.text) return;

    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      sessionId: sid,
      sender: 'user',
      text: data.text,
      timestamp: new Date().toISOString(),
    };

    if (!chatHistories.has(sid)) chatHistories.set(sid, []);
    chatHistories.get(sid).push(msg);

    io.to(`session_${sid}`).emit('chat:message', msg);
    io.to('admin_room').emit('chat:message', msg);
  });

  socket.on('admin:message', (data = {}) => {
    if (!isAdmin && !activeAdminTokens.has(data.token)) return;
    if (!data.sessionId || !data.text) return;

    const msg = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      sessionId: data.sessionId,
      sender: 'agent',
      text: data.text,
      timestamp: new Date().toISOString(),
    };

    if (!chatHistories.has(data.sessionId)) chatHistories.set(data.sessionId, []);
    chatHistories.get(data.sessionId).push(msg);

    io.to(`session_${data.sessionId}`).emit('chat:message', msg);
    io.to('admin_room').emit('chat:message', msg);
  });

  // 5. أوامر التوجيه من المشرف إلى العميل
  socket.on('admin:redirect', (data = {}) => {
    if (!isAdmin && !activeAdminTokens.has(data.token)) return;
    const targetSessionId = data.sessionId;
    const targetRoute = data.targetStep || data.route || data.step;

    if (!targetSessionId || !targetRoute) return;

    // بث أمر التوجيه إلى غرفة العميل المستهدف حصراً
    io.to(`session_${targetSessionId}`).emit('supervisor:routing_command', {
      route: targetRoute,
      step: targetRoute,
      timestamp: new Date().toISOString(),
    });

    // تحديث الخطوة المسجلة في الجلسة
    if (activeSessions.has(targetSessionId)) {
      activeSessions.get(targetSessionId).currentStep = targetRoute;
    }

    // تأكيد للمشرف
    socket.emit('admin:redirect_dispatched', {
      sessionId: targetSessionId,
      targetRoute,
      success: true,
    });
  });

  // 6. قطع الاتصال
  socket.on('disconnect', () => {
    if (clientSessionId && activeSessions.has(clientSessionId)) {
      const sess = activeSessions.get(clientSessionId);
      sess.status = 'offline';
      sess.disconnectedAt = new Date().toISOString();
      io.to('admin_room').emit('admin:session_left', { sessionId: clientSessionId });
    }
  });
});

// بدء تشغيل الخادم
server.listen(PORT, () => {
  console.log(`=================================================`);
  console.log(`🚀 Tameni Backend Socket.IO Server Running on Port ${PORT}`);
  console.log(`📡 WebSocket Path: /socket.io/`);
  console.log(`🔒 Health Endpoint: http://localhost:${PORT}/health`);
  console.log(`=================================================`);
});
