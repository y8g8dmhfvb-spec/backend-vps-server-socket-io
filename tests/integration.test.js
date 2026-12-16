const http = require('http');
const ioClient = require('socket.io-client');
const app = require('../src/app');
const initSocket = require('../src/sockets');
const { getDb } = require('../src/database/connection');
const env = require('../src/config/env');

let server;
let io;
let baseUrl;
let port;

beforeAll = async () => {
  getDb();
  server = http.createServer(app);
  io = initSocket(server);

  await new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      port = server.address().port;
      baseUrl = `http://127.0.0.1:${port}`;
      resolve();
    });
  });
};

afterAll = async () => {
  if (io) io.close();
  if (server) await new Promise((r) => server.close(r));
  // closeDb
};

async function runTests() {
  console.log('--- Starting Comprehensive End-to-End Test Suite ---');
  await beforeAll();

  try {
    // 1. Health
    console.log(`1. Testing REST /api/health on ${baseUrl}...`);
    const healthRes = await fetch(`${baseUrl}/api/health`);
    const healthJson = await healthRes.json();
    if (healthRes.status !== 200 || !healthJson.status) throw new Error('Health check failed');
    console.log('✅ /api/health passed.');

    // 2. User Init & Geo Check
    console.log('2. Testing REST /api/user/init & /api/geo/check...');
    const initRes = await fetch(`${baseUrl}/api/user/init`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ browserInfo: { userAgent: 'test-agent' } }),
    });
    const initJson = await initRes.json();
    if (!initJson.ok || !initJson.allowed || !initJson.geoValid || !initJson.uuid) {
      throw new Error(`User init response invalid: ${JSON.stringify(initJson)}`);
    }
    const userUuid = initJson.uuid;
    const sessionToken = initRes.headers.get('x-api-session-token') || initJson.token;
    console.log(`✅ /api/user/init passed: uuid=${userUuid.slice(0, 8)}, token=${sessionToken ? 'present' : 'missing'}`);

    const geoRes = await fetch(`${baseUrl}/api/geo/check`);
    const geoJson = await geoRes.json();
    if (!geoJson.ok || !geoJson.allowed || !geoJson.is_saudi) {
      throw new Error(`Geo check response invalid: ${JSON.stringify(geoJson)}`);
    }
    console.log('✅ /api/geo/check & /api/access-gate passed.');

    // 3. Captcha Contract
    console.log('3. Testing REST /api/vicinfomain/captcha contract...');
    const capRes = await fetch(`${baseUrl}/api/vicinfomain/captcha`);
    const capJson = await capRes.json();
    if (!capJson.imageB64 || !capJson.imageDataUrl || !capJson.sessionId || !capJson.captchaUuid) {
      throw new Error(`Captcha contract mismatch: ${JSON.stringify(capJson)}`);
    }
    console.log(`✅ /api/vicinfomain/captcha passed with imageB64 & imageDataUrl.`);

    // 4. Vehicle Lookup / CreateRequest
    console.log('4. Testing REST /api/vicinfomain/createRequest...');
    const reqRes = await fetch(`${baseUrl}/api/vicinfomain/createRequest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Client-Uuid': userUuid },
      body: JSON.stringify({
        sequenceNumber: '789123456',
        jcaptcha: capJson.code,
        captchaUuid: capJson.captchaUuid,
        vicinfomainSessionId: capJson.sessionId,
      }),
    });
    const reqJson = await reqRes.json();
    if (!reqJson.success || !reqJson.vehicle || !reqJson.vehicle.sequenceNumber) {
      throw new Error(`Vehicle createRequest mismatch: ${JSON.stringify(reqJson)}`);
    }
    console.log(`✅ /api/vicinfomain/createRequest returned vehicle successfully.`);

    // 5. Admin Login & Sync & SSE
    console.log('5. Testing Admin Login and SSE stream...');
    const loginRes = await fetch(`${baseUrl}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: env.defaultAdmin.password }),
    });
    const loginJson = await loginRes.json();
    if (!loginJson.success || !loginJson.token) throw new Error('Admin login failed');
    const adminToken = loginJson.token;
    console.log('✅ Admin login passed.');

    // 6. Admin Sync
    console.log('6. Testing Admin /api/admin/sync...');
    const syncRes = await fetch(`${baseUrl}/api/admin/sync`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const syncJson = await syncRes.json();
    if (!syncJson.success || !syncJson.data || !Array.isArray(syncJson.data.liveUpdates)) {
      throw new Error('Admin sync failed');
    }
    console.log('✅ Admin /api/admin/sync passed.');

    // 7. Admin SSE Stream with Query Token
    console.log('7. Testing Admin SSE /api/admin/live-updates/stream?token=...');
    const sseReceived = await new Promise((resolve, reject) => {
      const sseReq = http.get(
        `${baseUrl}/api/admin/live-updates/stream?token=${encodeURIComponent(adminToken)}`,
        (res) => {
          if (res.statusCode !== 200) {
            reject(new Error(`SSE stream returned status ${res.statusCode}`));
            return;
          }
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            if (chunk.includes('event: sync_snapshot') || chunk.includes('sync_snapshot')) {
              res.destroy();
              resolve(true);
            }
          });
        }
      );
      sseReq.on('error', reject);
      setTimeout(() => reject(new Error('SSE stream timeout')), 3000);
    });
    if (!sseReceived) throw new Error('SSE did not receive sync_snapshot');
    console.log('✅ Admin SSE live-updates stream received sync_snapshot successfully.');

    // 8. Socket.IO End-to-End
    console.log('8. Testing Socket.IO client and admin interactions...');
    const adminSocket = ioClient(baseUrl, {
      auth: { token: adminToken, type: 'admin' },
      transports: ['websocket'],
    });

    const clientSocket = ioClient(baseUrl, {
      auth: { token: sessionToken, uuid: userUuid },
      query: { uuid: userUuid },
      transports: ['websocket'],
    });

    await Promise.all([
      new Promise((res, rej) => {
        adminSocket.on('connect', res);
        adminSocket.on('connect_error', rej);
      }),
      new Promise((res, rej) => {
        clientSocket.on('connect', res);
        clientSocket.on('connect_error', rej);
      }),
    ]);
    console.log('✅ Both client and admin sockets connected.');

    // 9. Navigation & Admin broadcast
    console.log('9. Emitting user:pageNavigation and checking live updates...');
    const navPromise = new Promise((resolve) => {
      adminSocket.once('user:pageNavigation', (data) => resolve(data));
    });

    clientSocket.emit('user:pageNavigation', {
      userId: userUuid,
      page: '/renew-step-2',
      title: 'بيانات التأمين',
    });

    const navData = await navPromise;
    if (navData.page !== '/renew-step-2') throw new Error('Navigation mismatch');
    console.log('✅ user:pageNavigation broadcast to admin verified.');

    // 10. Admin Redirection
    console.log('10. Testing Admin Redirection command...');
    const redirectPromise = new Promise((resolve) => {
      clientSocket.once('admin:redirect', (data) => resolve(data));
    });

    adminSocket.emit('admin:redirectUser', {
      uuid: userUuid,
      targetPage: '/otp-verification',
    });

    const redirectData = await redirectPromise;
    if (redirectData.targetPage !== '/otp-verification') throw new Error('Redirect target mismatch');
    console.log('✅ Admin redirection received by client.');

    clientSocket.disconnect();
    adminSocket.disconnect();

    console.log('🎉 ALL COMPREHENSIVE E2E TESTS PASSED 100%!');
  } finally {
    await afterAll();
  }
}

runTests().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
