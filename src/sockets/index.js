const { Server } = require('socket.io');
const socketAuthMiddleware = require('../middlewares/socketAuth');
const { handleClientEvents } = require('./handlers/client.handler');
const { handleAdminEvents } = require('./handlers/admin.handler');
const { handleChatEvents } = require('./handlers/chat.handler');
const corsOptions = require('../config/cors');

const ADMIN_ROOM = 'admin_control_room';

/**
 * Socket.IO v4 Server Initialization
 * References:
 * - https://socket.io/docs/v4/server-api/
 * - https://socket.io/docs/v4/server-installation/
 * - https://socket.io/docs/v4/tutorial/introduction
 */
function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: corsOptions,
    // Socket.IO v4 Connection State Recovery
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000, // 2 minutes backup duration
      skipMiddlewares: true,                   // Skip auth middleware upon successful recovery
    },
    pingTimeout: 30000,
    pingInterval: 25000,
    maxHttpBufferSize: 1e6,                   // 1MB payload ceiling for DoS protection
    transports: ['websocket', 'polling'],
  });

  // Transport error listener
  io.engine.on('connection_error', (err) => {
    console.warn('[Engine.IO] Connection warning:', err.req?.url, err.code, err.message);
  });

  // تطبيق المصادقة على جميع الاتصالات (Socket.IO v4 Middleware)
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    // Attach authenticated user to socket.data (Socket.IO v4 standard convention)
    socket.data.user = socket.user;
    socket.data.id = socket.user.id;

    // الانضمام لغرفة خاصة بالمستخدم بناءً على التوكن أو المعرف الموثق
    const userRoom = `user_${socket.user.id}`;
    socket.join(userRoom);

    if (socket.recovered) {
      console.log(`[Socket.IO] Session successfully recovered for: ${socket.id} (${userRoom})`);
    }

    if (socket.user?.type === 'admin') {
      handleAdminEvents(io, socket, ADMIN_ROOM);
    } else {
      handleClientEvents(io, socket, userRoom, ADMIN_ROOM);
    }

    // معالجات الدردشة الحية
    handleChatEvents(io, socket, ADMIN_ROOM);

    // Socket error boundary
    socket.on('error', (err) => {
      console.error(`[Socket.IO] Socket error on ${socket.id}:`, err);
    });
  });

  return io;
}

module.exports = initSocket;
