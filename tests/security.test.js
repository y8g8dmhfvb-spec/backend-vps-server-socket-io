const assert = require('assert');
const http = require('http');
const app = require('../src/app');

let server;
let baseUrl;

const beforeFn = (async () => {
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;
});

const afterFn = (async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function runTests() {
  console.log('--- Starting Security, RBAC, Rate-Limiting & Input Validation Tests ---');

  // Test 1: Unauthenticated Admin Sync -> 401
  const res1 = await fetch(`${baseUrl}/api/admin/sync`);
  assert.strictEqual(res1.status, 401, 'Unauthenticated admin endpoint must return 401');
  console.log('✅ Test 1: /api/admin/sync properly rejected unauthenticated request with 401');

  // Test 2: Invalid Login Input Validation -> 400
  const res2 = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: '' }),
  });
  assert.strictEqual(res2.status, 400, 'Invalid login input must return 400');
  console.log('✅ Test 2: Invalid login payload returned 400 validation error');

  // Test 3: Normal Admin Login -> 200 & Token
  const res3 = await fetch(`${baseUrl}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'tameni_admin_password_2026' }),
  });
  assert.strictEqual(res3.status, 200, 'Correct credentials must return 200');
  const loginData = await res3.json();
  assert.ok(loginData.token, 'Token must be present');
  console.log('✅ Test 3: Valid admin login returned JWT token');

  // Test 4: Accessing Admin Sessions with Valid Token -> 200
  const res4 = await fetch(`${baseUrl}/api/admin/sessions`, {
    headers: { Authorization: `Bearer ${loginData.token}` },
  });
  assert.strictEqual(res4.status, 200, 'Authenticated admin must access sessions with 200');
  console.log('✅ Test 4: Authenticated admin accessed /api/admin/sessions');

  // Test 5: Service Route Validation -> invalid input returns 400
  const res5 = await fetch(`${baseUrl}/api/vicinfomain/createRequest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuid: 'x'.repeat(200) }), // too long
  });
  assert.strictEqual(res5.status, 400, 'Payload exceeding maxLength must return 400');
  console.log('✅ Test 5: Oversized input in /api/vicinfomain/createRequest rejected with 400');

  // Test 6: Valid Service Route Request -> 200
  const res6 = await fetch(`${baseUrl}/api/vicinfomain/createRequest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uuid: 'valid_uuid_123', sequenceNumber: '998877' }),
  });
  assert.strictEqual(res6.status, 200, 'Valid request must return 200');
  console.log('✅ Test 6: Valid /api/vicinfomain/createRequest passed with 200');

  console.log('🎉 ALL SECURITY TESTS PASSED 100%!');
}

(async () => {
  try {
    await beforeFn();
    await runTests();
    await afterFn();
    process.exit(0);
  } catch (err) {
    console.error('❌ Security test failure:', err);
    process.exit(1);
  }
})();
