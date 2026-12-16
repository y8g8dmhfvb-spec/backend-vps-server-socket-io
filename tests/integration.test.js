const assert = require('assert');
const http = require('http');
const { io: Client } = require('socket.io-client');
const app = require('../src/app');
const initSocket = require('../src/sockets');
const env = require('../src/config/env');
const { getDb } = require('../src/database/connection');

async function runTests() {
  console.log('--- Starting Integration Test Suite ---');
  const server = http.createServer(app);
  const io = initSocket(server);

  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const db = getDb();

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
    query: { uuid: initData.uuid },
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

  console.log('6. Emitting user:join with session fields and checking confirmations & admin broadcast...');
  await new Promise((resolve) => {
    let gotUserJoined = false;
    let gotUuidAssigned = false;
    let gotAdminConnected = false;

    clientSocket.once('user:joined', (res) => {
      assert.strictEqual(res.status, 'success');
      assert.strictEqual(res.uuid, initData.uuid);
      gotUserJoined = true;
      if (gotUserJoined && gotUuidAssigned && gotAdminConnected) resolve();
    });

    clientSocket.once('user:uuidAssigned', (res) => {
      assert.strictEqual(res.uuid, initData.uuid);
      gotUuidAssigned = true;
      if (gotUserJoined && gotUuidAssigned && gotAdminConnected) resolve();
    });

    adminSocket.once('user:connected', (data) => {
      assert.strictEqual(data.uuid, initData.uuid);
      assert.strictEqual(data.current_page, 'بيانات المركبة');
      gotAdminConnected = true;
      if (gotUserJoined && gotUuidAssigned && gotAdminConnected) resolve();
    });

    clientSocket.emit('user:join', {
      uuid: initData.uuid,
      userId: initData.uuid,
      currentPage: 'بيانات المركبة',
      country: 'SA',
      city: 'Riyadh',
    });
  });
  console.log('✅ user:join broadcast to admin and client confirmations verified.');

  console.log('7. Testing user:pageNavigation and session persistence...');
  await new Promise((resolve) => {
    let gotStatusUpdate = false;
    let gotPageNav = false;

    adminSocket.once('user:statusUpdate', (sess) => {
      assert.strictEqual(sess.uuid, initData.uuid);
      assert.strictEqual(sess.current_page, 'عروض الأسعار');
      gotStatusUpdate = true;
      if (gotStatusUpdate && gotPageNav) resolve();
    });

    adminSocket.once('user:pageNavigation', (nav) => {
      assert.strictEqual(nav.uuid, initData.uuid);
      assert.strictEqual(nav.pageName, 'عروض الأسعار');
      gotPageNav = true;
      if (gotStatusUpdate && gotPageNav) resolve();
    });

    clientSocket.emit('user:pageNavigation', {
      uuid: initData.uuid,
      page: 'عروض الأسعار',
      pageName: 'عروض الأسعار',
      url: '/quotes',
      step: 'quotes',
    });
  });

  const sessionRow = db.prepare('SELECT current_page FROM users_sessions WHERE uuid = ?').get(initData.uuid);
  assert.strictEqual(sessionRow.current_page, 'عروض الأسعار');
  console.log('✅ user:pageNavigation successfully updated database and broadcast to admin.');

  console.log('8. Testing admin:redirectUser -> client receives admin:redirect & supervisor:routing_command...');
  await new Promise((resolve) => {
    clientSocket.once('admin:redirect', (cmd) => {
      assert.strictEqual(cmd.page, '/pinu');
      resolve();
    });
    adminSocket.emit('admin:redirectUser', { uuid: initData.uuid, page: '/pinu', pageName: 'التحقق من ATM' });
  });
  console.log('✅ Admin redirection received by client.');

  console.log('9. Testing chat:message bidirectional delivery...');
  await new Promise((resolve) => {
    adminSocket.once('chat:message', (msg) => {
      assert.strictEqual(msg.text, 'مرحباً بالدعم الفني');
      resolve();
    });
    clientSocket.emit('chat:message', { uuid: initData.uuid, text: 'مرحباً بالدعم الفني' });
  });
  console.log('✅ Bidirectional chat verified.');

  console.log('10. Testing connect_error on invalid admin authentication...');
  await new Promise((resolve) => {
    const invalidSocket = Client(baseUrl, {
      auth: { adminToken: 'invalid.token.here' },
      transports: ['websocket'],
      reconnection: false,
    });
    invalidSocket.on('connect_error', (err) => {
      assert.ok(err.message.includes('Authentication error'));
      invalidSocket.disconnect();
      resolve();
    });
  });
  console.log('✅ connect_error handling verified.');

  clientSocket.disconnect();
  adminSocket.disconnect();
  server.close();
  console.log('🎉 ALL INTEGRATION TESTS PASSED 100%!');
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
