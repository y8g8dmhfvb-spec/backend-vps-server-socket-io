const http = require('http');
const app = require('./src/app');
const initSocket = require('./src/sockets');
const env = require('./src/config/env');
const db = require('./src/database/connection');

const server = http.createServer(app);

// تهيئة Socket.IO v4 وربطه بتطبيق Express للبث اللحظي
const io = initSocket(server);
app.set('io', io);

server.listen(env.port, () => {
  console.log(`[BackendVPS] Server running on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
});

// Graceful shutdown handling (SQLite WAL, Socket.IO & HTTP server)
const shutdown = (signal) => {
  console.log(`[BackendVPS] Received ${signal}, closing server gracefully...`);
  io.close(() => {
    console.log('[BackendVPS] Socket.IO closed.');
    server.close(() => {
      console.log('[BackendVPS] HTTP server closed.');
      if (db && typeof db.close === 'function') {
        try {
          db.close();
          console.log('[BackendVPS] SQLite database safely closed (WAL flushed).');
        } catch (e) {
          console.warn('[BackendVPS] Error closing database:', e.message);
        }
      }
      process.exit(0);
    });
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

module.exports = { server, io, app };
