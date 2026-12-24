import test, { describe, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AuditLog from '../src/models/AuditLog.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import {
  bootstrapSuperAdmin,
  ensureDefaultRoles,
  hasSuperAdmin,
  provisionCompanyAdminForCompany,
} from '../src/services/bootstrapService.js';

const HOST = 'mongodb://127.0.0.1:27017';
const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SETUP_KEY = 'lockdown-test-setup-key';
const PASSWORD = 'LockdownTestPass123!';
const FLAG = 'TEST_ONLY_WEB_SUPER_ADMIN_SETUP';

const validSetupBody = {
  name: 'Super Administrator',
  email: 'admin@fids.local',
  password: PASSWORD,
  setupKey: SETUP_KEY,
};

// NODE_ENV defaults to 'test' so a developer's server/.env can never override MONGODB_URI here
function runNode(args, extraEnv = {}) {
  const childEnv = {
    ...process.env,
    NODE_ENV: 'test',
    MONGODB_URI: `${HOST}/${mongoose.connection.name}`,
    JWT_SECRET: 'lockdown-test-jwt-secret-at-least-32-chars',
    SUPER_ADMIN_SETUP_KEY: SETUP_KEY,
    ADMIN_PASSWORD: PASSWORD,
    ...extraEnv,
  };
  for (const key of ['ADMIN_EMAIL', 'ADMIN_NAME', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT']) delete childEnv[key];
  if (!(FLAG in extraEnv)) delete childEnv[FLAG];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: SERVER_ROOT, env: childEnv });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, output }));
  });
}

const runSetup = (args = [], extraEnv) => runNode(['scripts/initAdmin.js', ...args], extraEnv);
const confirmDb = () => `--confirm-db=${mongoose.connection.name}`;

describe('Super Admin setup lockdown', () => {
  const saved = { flag: process.env[FLAG], nodeEnv: process.env.NODE_ENV, key: env.superAdminSetupKey };
  const restore = (key, value) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };

  before(async () => {
    env.superAdminSetupKey = SETUP_KEY;
    await connectDB(`${HOST}/fids_setup_lockdown_test`);
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();
  });

  after(async () => {
    restore(FLAG, saved.flag);
    restore('NODE_ENV', saved.nodeEnv);
    env.superAdminSetupKey = saved.key;
    await mongoose.connection.dropDatabase();
    await disconnectDB();
  });

  test('web API refuses to create a Super Admin even with the correct key and none existing', async () => {
    const cases = [
      { label: 'default', flag: undefined, nodeEnv: undefined },
      { label: 'production', flag: undefined, nodeEnv: 'production' },
      { label: 'production with test flag', flag: 'true', nodeEnv: 'production' },
      { label: 'loose flag value', flag: '1', nodeEnv: 'development' },
    ];
    try {
      for (const c of cases) {
        restore(FLAG, c.flag);
        restore('NODE_ENV', c.nodeEnv);

        const res = await request(app).post('/api/auth/setup-admin').send(validSetupBody);
        assert.equal(res.status, 404, c.label);
        assert.equal(res.body.data?.token, undefined, c.label);
        assert.equal(res.headers['set-cookie'], undefined, c.label);

        const status = await request(app).get('/api/auth/setup-status');
        assert.deepEqual(status.body.data, { isSetupComplete: true }, c.label);
      }
      assert.equal(await User.countDocuments({}), 0);
      assert.equal(await hasSuperAdmin(), false);
    } finally {
      restore(FLAG, saved.flag);
      restore('NODE_ENV', saved.nodeEnv);
    }
  });

  test('a real server refuses to start while the test-only flag is set', async () => {
    const res = await runNode(['src/server.js'], { [FLAG]: 'true', PORT: '59871' });
    assert.equal(res.code, 1);
    assert.match(res.output, /TEST_ONLY_WEB_SUPER_ADMIN_SETUP is reserved for automated tests/);
    assert.doesNotMatch(res.output, /Connecting to MongoDB/);
  });

  test('setup script stops before connecting when input is missing or the database name is wrong', async () => {
    const results = await Promise.all([
      runSetup([]),
      runSetup(['--confirm-db=some_other_database']),
      runSetup([confirmDb()], { ADMIN_PASSWORD: 'short' }),
      runSetup([confirmDb()], { SUPER_ADMIN_SETUP_KEY: '' }),
    ]);
    for (const res of results) {
      assert.equal(res.code, 1, res.output);
      assert.doesNotMatch(res.output, /Connecting to MongoDB/);
    }
    assert.equal(await User.countDocuments({}), 0);
  });

  test('setup script stops when users exist without a Super Admin, unless explicitly allowed', async () => {
    await User.create({ name: 'Existing User', email: 'existing@example.test', passwordHash: PASSWORD });

    const refused = await runSetup([confirmDb()]);
    assert.equal(refused.code, 1);
    assert.match(refused.output, /already has 1 user\(s\) but no Super Admin/);
    assert.equal(await hasSuperAdmin(), false);

    const allowed = await runSetup([confirmDb(), '--allow-existing-users']);
    assert.equal(allowed.code, 0, allowed.output);
    assert.equal(await hasSuperAdmin(), true);
  });

  test('setup script creates exactly one audited Super Admin who can sign in and keeps their access', async () => {
    const created = await runSetup([confirmDb()]);
    assert.equal(created.code, 0, created.output);
    assert.ok(!created.output.includes(PASSWORD));
    assert.ok(!created.output.includes(SETUP_KEY));

    const role = await Role.findOne({ key: 'super_admin' });
    assert.equal(await User.countDocuments({ roles: role._id }), 1);
    const audit = await AuditLog.find({ action: 'SETUP_SUPER_ADMIN' }).lean();
    assert.equal(audit.length, 1);
    assert.equal(audit[0].details.source, 'cli');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@fids.local', password: PASSWORD });
    assert.equal(login.status, 200);
    assert.equal(login.body.data.user.isSuperAdmin, true);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${login.body.data.token}`);
    assert.equal(me.status, 200);

    const before = await User.findOne({ email: 'admin@fids.local' }).select('+passwordHash').lean();
    const again = await runSetup([confirmDb()], { ADMIN_PASSWORD: 'AnotherPassword123!' });
    assert.equal(again.code, 0);
    assert.match(again.output, /already exists/);
    const after = await User.findOne({ email: 'admin@fids.local' }).select('+passwordHash').lean();
    assert.equal(after.passwordHash, before.passwordHash);
    assert.equal(await User.countDocuments({}), 1);
  });

  test('Super Admin role cannot be gained through the user or role APIs by anyone', async () => {
    await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'admin@fids.local',
      password: PASSWORD,
      setupKey: SETUP_KEY,
    });
    const company = { _id: new mongoose.Types.ObjectId(), name: 'Lockdown Test Co' };
    await Company.collection.insertOne({ ...company, status: 'active' });
    const { user: companyAdmin } = await provisionCompanyAdminForCompany({
      company,
      emailOverride: 'compadmin@example.test',
      passwordOverride: PASSWORD,
      requirePasswordChange: false,
    });
    const superRole = await Role.findOne({ key: 'super_admin' });

    const loginAs = async (email) => {
      const res = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
      assert.equal(res.status, 200, email);
      return res.body.data.token;
    };
    const attempts = [
      ['post', '/api/users', { name: 'New', email: 'new@example.test', password: PASSWORD, roles: [superRole._id], assignedCompanies: [company._id] }],
      ['patch', `/api/users/${companyAdmin._id}`, { roles: [superRole._id] }],
      ['post', `/api/roles/${superRole._id}/assign-users`, { userIds: [companyAdmin._id] }],
    ];
    const actors = [
      { label: 'anonymous', token: null, statuses: [401] },
      { label: 'company admin', token: await loginAs('compadmin@example.test'), statuses: [403] },
      { label: 'super admin', token: await loginAs('admin@fids.local'), statuses: [400] },
    ];
    for (const actor of actors) {
      for (const [method, url, body] of attempts) {
        const req = request(app)[method](url);
        if (actor.token) req.set('Authorization', `Bearer ${actor.token}`);
        const res = await req.send(body);
        assert.ok(
          actor.statuses.includes(res.status),
          `${actor.label} ${method} ${url} -> ${res.status} ${JSON.stringify(res.body.error)}`
        );
        if (actor.label === 'super admin') {
          assert.equal(res.body.error.code, 'SINGLE_SUPER_ADMIN_ENFORCED');
        }
      }
    }
    const holders = await User.find({ roles: superRole._id }).select('email').lean();
    assert.deepEqual(holders.map((u) => u.email), ['admin@fids.local']);
  });
});
