const http = require('http');
const app = require('./src/app');
const initSocket = require('./src/sockets');
const env = require('./src/config/env');

const server = http.createServer(app);

// تهيئة Socket.IO وربطه بالخادم
const io = initSocket(server);

server.listen(env.port, () => {
  console.log(`[BackendVPS] Server running on http://0.0.0.0:${env.port} (${env.nodeEnv})`);
});

module.exports = { server, io, app };
