import { test, before, after } from 'node:test';
import assert from 'node:assert';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';

before(async () => {
  await connectDB();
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
});

test('GET /api/health/db accurately reports disconnected scenario (503) and recovers', async () => {
  // Disconnect temporarily to verify offline response
  await disconnectDB();
  const disconnectedRes = await request(app).get('/api/health/db');
  assert.strictEqual(disconnectedRes.status, 503);
  assert.strictEqual(disconnectedRes.body.success, false);
  assert.strictEqual(disconnectedRes.body.database, 'disconnected');

  // Reconnect and verify recovery
  await connectDB(env.mongodbUri);
  const reconnectedRes = await request(app).get('/api/health/db');
  assert.strictEqual(reconnectedRes.status, 200);
  assert.strictEqual(reconnectedRes.body.success, true);
  assert.strictEqual(reconnectedRes.body.database, 'connected');
});

test('GET /api/nonexistent-route returns 404 with standard error structure', async () => {
  const res = await request(app).get('/api/nonexistent-route');
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.body.success, false);
  assert.strictEqual(res.body.error.code, 'NOT_FOUND');
});

after(async () => {
  await disconnectDB();
});

