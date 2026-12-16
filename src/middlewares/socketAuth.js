const jwt = require('jsonwebtoken');
const env = require('../config/env');

const socketAuthMiddleware = (socket, next) => {
  const adminToken = socket.handshake.auth?.adminToken || socket.handshake.query?.adminToken;
  const token = socket.handshake.auth?.token || socket.handshake.query?.token || adminToken;
  const clientUuid = socket.handshake.auth?.uuid || socket.handshake.query?.uuid || socket.handshake.auth?.userId;

  if (adminToken || (token && !clientUuid)) {
    try {
      const decoded = jwt.verify(adminToken || token, env.jwtSecret);
      socket.user = { ...decoded, type: 'admin', role: decoded.role || 'admin' };
      return next();
    } catch (err) {
      return next(new Error('Authentication error: Invalid admin token'));
    }
  }

  // Client session access
  const id = clientUuid || socket.id;
  socket.user = { id, role: 'client', type: 'client' };
  next();
};

module.exports = socketAuthMiddleware;
