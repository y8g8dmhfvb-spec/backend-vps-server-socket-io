const { Server } = require('socket.io');
const socketAuthMiddleware = require('../middlewares/socketAuth');
const { handleClientEvents } = require('./handlers/client.handler');
const { handleAdminEvents } = require('./handlers/admin.handler');
const { handleChatEvents } = require('./handlers/chat.handler');
const corsOptions = require('../config/cors');

const ADMIN_ROOM = 'admin_control_room';

function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: corsOptions,
    pingTimeout: 30000,
    pingInterval: 25000,
  });

  // تطبيق المصادقة على جميع الاتصالات
  io.use(socketAuthMiddleware);

  io.on('connection', (socket) => {
    // الانضمام لغرفة خاصة بالمستخدم بناءً على التوكن أو المعرف الموثق
    const userRoom = `user_${socket.user.id}`;
    socket.join(userRoom);

    if (socket.user?.type === 'admin') {
      handleAdminEvents(io, socket, ADMIN_ROOM);
    } else {
      handleClientEvents(io, socket, userRoom, ADMIN_ROOM);
    }

    // معالجات الدردشة
    handleChatEvents(io, socket, ADMIN_ROOM);
  });

  return io;
}

module.exports = initSocket;
