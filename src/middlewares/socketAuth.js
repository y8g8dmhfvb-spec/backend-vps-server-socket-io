const jwt = require('jsonwebtoken');
const env = require('../config/env');

const socketAuthMiddleware = (socket, next) => {
  const token = socket.handshake.auth?.token || socket.handshake.auth?.adminToken;
  const clientUuid = socket.handshake.auth?.uuid || socket.handshake.query?.uuid;

  if (token) {
    try {
      const decoded = jwt.verify(token, env.jwtSecret);
      socket.user = { ...decoded, type: 'admin' };
      return next();
    } catch (err) {
      // If token is invalid admin token
      if (socket.handshake.auth?.adminToken) {
        return next(new Error('Authentication error: Invalid admin token'));
      }
    }
  }

  // Client session access
  const id = clientUuid || socket.id;
  socket.user = { id, role: 'client', type: 'client' };
  next();
};

module.exports = socketAuthMiddleware;
