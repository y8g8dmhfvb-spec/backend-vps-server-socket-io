const assert = require('assert');
const http = require('http');
const { io: Client } = require('socket.io-client');
const app = require('../src/app');
const initSocket = require('../src/sockets');
const env = require('../src/config/env');

async function runTests() {
  console.log('--- Starting Integration Test Suite ---');
  const server = http.createServer(app);
  const io = initSocket(server);

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  console.log(`1. Testing REST /api/health on ${baseUrl}...`);
  const healthRes = await fetch(`${baseUrl}/api/health`);
  const healthData = await healthRes.json();
  assert.strictEqual(healthRes.status, 200);
  assert.strictEqual(healthData.status, 'ok');
  console.log('✅ /api/health passed.');

  console.log('2. Testing REST /api/user/init...');
  const initRes = await fetch(`${baseUrl}/api/user/init`, { method: 'POST' });
  const initData = await initRes.json();
  assert.strictEqual(initRes.status, 200);
  assert.ok(initData.uuid, 'Should return UUID');
  assert.strictEqual(initData.countryCode, 'SA');
  console.log('✅ /api/user/init passed:', initData.uuid);

  console.log('3. Testing Admin Login /api/admin/login...');
  const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username: env.defaultAdmin.username,
      password: env.defaultAdmin.password,
    }),
  });
  const loginData = await loginRes.json();
  assert.strictEqual(loginRes.status, 200);
  assert.ok(loginData.token, 'Admin token returned');
  const adminToken = loginData.token;
  console.log('✅ Admin login passed.');

  console.log('4. Testing Admin Verify Session /api/admin/verify-session...');
  const verifyRes = await fetch(`${baseUrl}/api/admin/verify-session`, {
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const verifyData = await verifyRes.json();
  assert.strictEqual(verifyRes.status, 200);
  assert.strictEqual(verifyData.valid, true);
  console.log('✅ Admin session verified.');

  console.log('5. Testing Socket.IO: Client Connection and Admin Redirection...');
  const clientSocket = Client(baseUrl, {
    auth: { uuid: initData.uuid },
    transports: ['websocket'],
  });

  const adminSocket = Client(baseUrl, {
    auth: { adminToken },
    transports: ['websocket'],
  });

  await new Promise((resolve, reject) => {
    let clientConnected = false;
    let adminConnected = false;
    clientSocket.on('connect', () => { clientConnected = true; check(); });
    adminSocket.on('connect', () => { adminConnected = true; check(); });
    function check() { if (clientConnected && adminConnected) resolve(); }
    setTimeout(() => reject(new Error('Socket connection timeout')), 4000);
  });
  console.log('✅ Both client and admin sockets connected.');

  console.log('6. Emitting user:join and checking admin broadcast...');
  await new Promise((resolve) => {
    adminSocket.once('user:connected', (data) => {
      assert.strictEqual(data.uuid, initData.uuid);
      resolve();
    });
    clientSocket.emit('user:join', { uuid: initData.uuid, currentPage: 'الصفحة الرئيسية' });
  });
  console.log('✅ user:join broadcast to admin verified.');

  console.log('7. Testing admin:redirectUser -> client receives admin:redirect...');
  await new Promise((resolve) => {
    clientSocket.once('admin:redirect', (cmd) => {
      assert.strictEqual(cmd.page, '/pinu');
      resolve();
    });
    adminSocket.emit('admin:redirectUser', { uuid: initData.uuid, page: '/pinu', pageName: 'التحقق من ATM' });
  });
  console.log('✅ Admin redirection received by client.');

  console.log('8. Testing chat:message bidirectional delivery...');
  await new Promise((resolve) => {
    adminSocket.once('chat:message', (msg) => {
      assert.strictEqual(msg.text, 'مرحباً بالدعم الفني');
      resolve();
    });
    clientSocket.emit('chat:message', { uuid: initData.uuid, text: 'مرحباً بالدعم الفني' });
  });
  console.log('✅ Bidirectional chat verified.');

  clientSocket.disconnect();
  adminSocket.disconnect();
  server.close();
  console.log('🎉 ALL INTEGRATION TESTS PASSED 100%!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
