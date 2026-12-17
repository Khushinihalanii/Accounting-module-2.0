import { test, before, after } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import app from '../src/app.js';
import {
  connectDB,
  disconnectDB,
  maskMongoUri,
  classifyDbError,
} from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';

function getTestDbUri() {
  return process.env.MONGODB_URI_TEST || process.env.MONGODB_URI || env.mongodbUri;
}

before(async () => {
  await connectDB(getTestDbUri());
  await ensureDefaultRoles();

  let sa = await User.findOne({ email: 'admin@fids.local' });
  if (!sa) {
    const saRole = await Role.findOne({ key: 'super_admin' });
    await User.create({
      name: 'Super Administrator',
      email: 'admin@fids.local',
      passwordHash: 'AdminPassword123!',
      roles: [saRole._id],
      status: 'active',
    });
  }
});

after(async () => {
  await disconnectDB();
});

test('GET /api/health returns 200 with api ok status', async () => {
  const res = await request(app).get('/api/health');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.success, true);
  assert.strictEqual(res.body.data.api, 'ok');
  assert.strictEqual(res.body.data.status, 'healthy');
});

test('GET /api/health/db returns 200 with database connected when DB is up', async () => {
  const res = await request(app).get('/api/health/db');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.success, true);
  assert.strictEqual(res.body.api, 'ok');
  assert.strictEqual(res.body.database, 'connected');
  assert.strictEqual(res.body.databaseName, undefined);
  assert.strictEqual(res.body.host, undefined);
});

test('Readiness gate rejects /api/auth/setup-status & /api/auth/login with 503 when disconnected, then recovers cleanly', async () => {
  // Simulate temporary database disconnection
  await disconnectDB();

  const disconnectedHealth = await request(app).get('/api/health/db');
  assert.strictEqual(disconnectedHealth.status, 503);
  assert.strictEqual(disconnectedHealth.body.success, false);
  assert.strictEqual(disconnectedHealth.body.database, 'disconnected');

  const blockedSetup = await request(app).get('/api/auth/setup-status');
  assert.strictEqual(blockedSetup.status, 503);
  assert.strictEqual(blockedSetup.body.success, false);

  const blockedLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@fids.local', password: 'AdminPassword123!' });
  assert.strictEqual(blockedLogin.status, 503);
  assert.strictEqual(blockedLogin.body.success, false);
  assert.ok(blockedLogin.headers['retry-after']);

  // Recover connection
  await connectDB(getTestDbUri());
  const reconnectedHealth = await request(app).get('/api/health/db');
  assert.strictEqual(reconnectedHealth.status, 200);
  assert.strictEqual(reconnectedHealth.body.success, true);
  assert.strictEqual(reconnectedHealth.body.database, 'connected');

  // Login succeeds cleanly after DB recovery
  const loginRes = await request(app)
    .post('/api/auth/login')
    .send({ email: 'admin@fids.local', password: 'AdminPassword123!' });
  assert.strictEqual(loginRes.status, 200);
  assert.strictEqual(loginRes.body.success, true);
  assert.ok(loginRes.body.data.token);
  assert.strictEqual(loginRes.body.data.user.isSuperAdmin, true);
});

test('maskMongoUri hides credentials and classifyDbError gives clear safe Atlas IP error', () => {
  const masked = maskMongoUri('mongodb+srv://alice:s3cr3tPass@cluster0.mongodb.net/accouting_erp?retryWrites=true');
  assert.strictEqual(masked.includes('s3cr3tPass'), false);
  assert.strictEqual(masked.includes('alice'), false);
  assert.ok(masked.includes('//***:***@cluster0.mongodb.net'));

  const atlasErr = classifyDbError(new Error('C8610000:error:0A000438:SSL routines:ssl3_read_bytes:tlsv1 alert internal error: SSL alert number 80'));
  assert.strictEqual(atlasErr.category, 'ATLAS_IP_NOT_WHITELISTED');
  assert.ok(atlasErr.message.toLowerCase().includes('whitelist'));
});

test('concurrent connectDB calls share single connection without duplicate initialization', async () => {
  await disconnectDB();
  const [connA, connB, connC] = await Promise.all([
    connectDB(getTestDbUri()),
    connectDB(getTestDbUri()),
    connectDB(getTestDbUri()),
  ]);
  assert.strictEqual(connA, connB);
  assert.strictEqual(connB, connC);
  assert.strictEqual(connA.readyState, 1);

  const res = await request(app).get('/api/health/db');
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.database, 'connected');
});

test('GET /api/nonexistent-route returns 404 with standard error structure', async () => {
  const res = await request(app).get('/api/nonexistent-route');
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.body.success, false);
  assert.strictEqual(res.body.error.code, 'NOT_FOUND');
});
