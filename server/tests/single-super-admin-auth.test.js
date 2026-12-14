import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  ensureDefaultRoles,
  ensureCompanyAdminRole,
  bootstrapSuperAdmin,
  hasSuperAdmin,
  CANONICAL_SUPER_ADMIN_EMAIL,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
} from '../src/services/bootstrapService.js';
import { SUPER_ADMIN_PLATFORM_PERMISSIONS } from '../src/config/modulesRegistry.js';

const ISOLATED_DB_URI = 'mongodb://127.0.0.1:27017/fids_single_superadmin_test';

describe('Super Admin — Single Canonical Credential & Security Suite', () => {
  let superAdminToken;
  let canonicalSuperAdminId;
  let superAdminRoleId;
  let companyId;

  before(async () => {
    await connectDB(ISOLATED_DB_URI);
    await User.deleteMany({});
    await Role.deleteMany({});
    await Company.deleteMany({});
    await ensureDefaultRoles();

    const saRole = await Role.findOne({ key: 'super_admin' });
    superAdminRoleId = saRole._id.toString();
  });

  after(async () => {
    await User.deleteMany({});
    await Role.deleteMany({});
    await Company.deleteMany({});
    await disconnectDB();
  });

  test('1. Setup status starts incomplete and rejects non-canonical Super Admin email on setup', async () => {
    const statusBefore = await request(app).get('/api/auth/setup-status');
    assert.equal(statusBefore.status, 200);
    assert.equal(statusBefore.body.data.isSetupComplete, false);
    assert.equal(await hasSuperAdmin(), false);

    // Reject alternate email admin@fits.local
    const altSetupRes = await request(app).post('/api/auth/setup-admin').send({
      name: 'Alt Admin',
      email: 'admin@fits.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    assert.equal(altSetupRes.status, 400);

    // Reject another non-canonical email
    const otherSetupRes = await request(app).post('/api/auth/setup-admin').send({
      name: 'Second Admin',
      email: 'other@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    assert.equal(otherSetupRes.status, 400);
  });

  test('2. Setup succeeds once with Admin@fids.local / superadmin, stores bcrypt hash, and locks repeated bootstrap', async () => {
    const setupRes = await request(app).post('/api/auth/setup-admin').send({
      name: 'Super Administrator',
      email: CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    assert.equal(setupRes.status, 201);
    assert.equal(setupRes.body.data.user.isSuperAdmin, true);
    assert.equal(setupRes.body.data.user.email, CANONICAL_SUPER_ADMIN_EMAIL);

    canonicalSuperAdminId = setupRes.body.data.user.id;
    superAdminToken = setupRes.body.data.token;

    // Verify stored password is a bcrypt hash (never plaintext)
    const dbUser = await User.findById(canonicalSuperAdminId).select('+passwordHash');
    assert.ok(dbUser.passwordHash);
    assert.notEqual(dbUser.passwordHash, 'superadmin');
    assert.ok(
      dbUser.passwordHash.startsWith('$2a$') || dbUser.passwordHash.startsWith('$2b$'),
      'Expected bcrypt hash prefix'
    );
    assert.equal(dbUser.status, 'active');

    // Setup status now reports complete & setup endpoint is permanently locked
    const statusAfter = await request(app).get('/api/auth/setup-status');
    assert.equal(statusAfter.status, 200);
    assert.equal(statusAfter.body.data.isSetupComplete, true);

    const repeatSetup = await request(app).post('/api/auth/setup-admin').send({
      name: 'Duplicate Super Admin',
      email: CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    assert.equal(repeatSetup.status, 403);
    assert.equal(repeatSetup.body.error.code, 'SETUP_LOCKED');

    // Direct bootstrapSuperAdmin call also refuses duplicate creation
    await assert.rejects(
      () =>
        bootstrapSuperAdmin({
          name: 'Direct Duplicate',
          email: CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
          password: 'superadmin',
          setupKey: env.superAdminSetupKey,
        }),
      /already exists/i
    );

    // Repeated ensureDefaultRoles() never duplicates accounts or resets password hash
    const hashBefore = dbUser.passwordHash;
    await ensureDefaultRoles();
    const dbUserAfter = await User.findById(canonicalSuperAdminId).select('+passwordHash');
    assert.equal(dbUserAfter.passwordHash, hashBefore);
    assert.equal(await User.countDocuments({ roles: superAdminRoleId }), 1);
  });

  test('3. Canonical login succeeds (Admin@fids.local / superadmin) with full permissions, while alternates/wrong passwords fail', async () => {
    const validLogin = await request(app).post('/api/auth/login').send({
      email: 'Admin@fids.local',
      password: 'superadmin',
    });
    assert.equal(validLogin.status, 200);
    assert.equal(validLogin.body.data.user.isSuperAdmin, true);
    assert.equal(validLogin.body.data.user.email, CANONICAL_SUPER_ADMIN_EMAIL);
    for (const perm of SUPER_ADMIN_PLATFORM_PERMISSIONS) {
      assert.ok(
        validLogin.body.data.user.permissions.includes(perm),
        `Expected permission ${perm}`
      );
    }

    // Legacy hardcoded password must fail
    const legacyPwdLogin = await request(app).post('/api/auth/login').send({
      email: 'Admin@fids.local',
      password: 'Admin@1234',
    });
    assert.equal(legacyPwdLogin.status, 401);

    // Wrong password must fail
    const wrongPwdLogin = await request(app).post('/api/auth/login').send({
      email: 'Admin@fids.local',
      password: 'WrongPassword123!',
    });
    assert.equal(wrongPwdLogin.status, 401);

    // Alternate username / legacy email bypasses must ALL fail
    for (const altId of ['admin', 'superadmin', 'admin@fits.local', 'root@fids.local']) {
      const altRes = await request(app).post('/api/auth/login').send({
        email: altId,
        password: 'superadmin',
      });
      assert.equal(altRes.status, 401, `Expected alternate login '${altId}' to be rejected`);
    }
  });

  test('4. Duplicate Super Admin creation/promotion via User & Role APIs and rogue Super Admin login are blocked', async () => {
    // Attempt creating a second Super Admin via /api/users
    const createDupRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Second Super Admin',
        email: 'second.super@fids.local',
        password: 'superadmin',
        roles: [superAdminRoleId],
      });
    assert.equal(createDupRes.status, 400);
    assert.equal(createDupRes.body.error.code, 'SINGLE_SUPER_ADMIN_ENFORCED');

    // Attempt altering canonical Super Admin email
    const renameEmailRes = await request(app)
      .patch(`/api/users/${canonicalSuperAdminId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email: 'renamed@fids.local',
      });
    assert.equal(renameEmailRes.status, 400);
    assert.equal(renameEmailRes.body.error.code, 'CANONICAL_EMAIL_LOCKED');

    // Verify normal Company Admin creation and login continues working normally
    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Normal Login Test Co',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compRes.status, 201);
    companyId = compRes.body.data.company._id;

    const compAdminRole = await ensureCompanyAdminRole(companyId, 'Normal Login Test Co');
    const createNormalRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Normal Company Admin',
        email: 'compadmin@normalco.in',
        password: 'NormalUserPass123!',
        roles: [compAdminRole._id],
        assignedCompanies: [companyId],
        allBranchesAccess: true,
      });
    assert.equal(createNormalRes.status, 201);
    const normalUserId = createNormalRes.body.data.user._id;

    const normalLogin = await request(app).post('/api/auth/login').send({
      email: 'compadmin@normalco.in',
      password: 'NormalUserPass123!',
    });
    assert.equal(normalLogin.status, 200);
    assert.equal(normalLogin.body.data.user.isSuperAdmin, false);
    assert.equal(normalLogin.body.data.user.isCompanyAdmin, true);

    // Attempt promoting normal Company Admin to Super Admin via /api/users/:id
    const promoteRes = await request(app)
      .patch(`/api/users/${normalUserId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        roles: [superAdminRoleId],
        assignedCompanies: [],
      });
    assert.equal(promoteRes.status, 400);
    assert.equal(promoteRes.body.error.code, 'SINGLE_SUPER_ADMIN_ENFORCED');

    // Attempt assigning >1 user to super_admin role via /api/roles/:id/assign-users
    const assignRoleRes = await request(app)
      .post(`/api/roles/${superAdminRoleId}/assign-users`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        userIds: [canonicalSuperAdminId, normalUserId],
      });
    assert.equal(assignRoleRes.status, 400);
    assert.equal(assignRoleRes.body.error.code, 'SINGLE_SUPER_ADMIN_ENFORCED');

    // Defense-in-depth: even if a non-canonical super_admin row exists directly in DB, login rejects it
    const rogue = await User.create({
      name: 'Rogue Admin',
      email: 'admin@fits.local',
      passwordHash: 'superadmin',
      roles: [superAdminRoleId],
      status: 'active',
    });
    const rogueLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@fits.local',
      password: 'superadmin',
    });
    assert.equal(rogueLogin.status, 401);
    await User.deleteOne({ _id: rogue._id });
  });
});
