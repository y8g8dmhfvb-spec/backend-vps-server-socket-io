const jwt = require('jsonwebtoken');
const env = require('../config/env');

const socketAuthMiddleware = (socket, next) => {
  const auth = socket.handshake.auth || {};
  const query = socket.handshake.query || {};

  const adminToken = auth.adminToken || query.adminToken;
  const token = auth.token || query.token || adminToken;
  const clientUuid = auth.uuid || auth.userId || auth.id || query.uuid || query.userId;

  // 1. فحص توكن المشرف الموثق JWT
  if (adminToken || (token && !clientUuid)) {
    try {
      const decoded = jwt.verify(adminToken || token, env.jwtSecret);
      socket.user = { ...decoded, type: 'admin', role: decoded.role || 'admin' };
      return next();
    } catch (err) {
      if (!clientUuid) {
        return next(new Error('Authentication error: Invalid admin token'));
      }
    }
  }

  // 2. مصادقة جلسة العميل بدقة وقبول كافة حقول المعرفات
  const id = clientUuid || socket.id;
  socket.user = {
    id,
    uuid: id,
    userId: id,
    role: 'client',
    type: 'client',
    csrfToken: auth.csrfToken || query.csrfToken || null,
  };

  next();
};

module.exports = socketAuthMiddleware;
