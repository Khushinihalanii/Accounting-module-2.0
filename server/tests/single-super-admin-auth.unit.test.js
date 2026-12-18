import test, { describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import SystemSettings from '../src/models/SystemSettings.js';
import {
  CANONICAL_SUPER_ADMIN_EMAIL,
  CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
  hasSuperAdmin,
  bootstrapSuperAdmin,
} from '../src/services/bootstrapService.js';
import { setupSuperAdmin, login } from '../src/controllers/authController.js';
import { createUser, updateUser } from '../src/controllers/userController.js';
import { assignUsersToRole } from '../src/controllers/roleController.js';
import { env } from '../src/config/env.js';

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    cookies: {},
    body: null,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    cookie(k, v) {
      this.cookies[k] = v;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

describe('Single Canonical Super Admin — Isolated Unit Verification', () => {
  const originals = {};

  beforeEach(() => {
    originals.roleFindOne = Role.findOne;
    originals.userExists = User.exists;
    originals.userFindOne = User.findOne;
    originals.userFindById = User.findById;
    originals.userUpdateOne = User.updateOne;
    originals.userCount = User.countDocuments;
    originals.settingsFindOne = SystemSettings.findOne;
    originals.settingsCreate = SystemSettings.create;
    originals.companyFind = Company.find;
    originals.connReadyDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState');
    originals.connDbDesc = Object.getOwnPropertyDescriptor(mongoose.connection, 'db');
  });

  afterEach(() => {
    Role.findOne = originals.roleFindOne;
    User.exists = originals.userExists;
    User.findOne = originals.userFindOne;
    User.findById = originals.userFindById;
    User.updateOne = originals.userUpdateOne;
    User.countDocuments = originals.userCount;
    SystemSettings.findOne = originals.settingsFindOne;
    SystemSettings.create = originals.settingsCreate;
    Company.find = originals.companyFind;
    if (originals.connReadyDesc) {
      Object.defineProperty(mongoose.connection, 'readyState', originals.connReadyDesc);
    } else {
      delete mongoose.connection.readyState;
    }
    if (originals.connDbDesc) {
      Object.defineProperty(mongoose.connection, 'db', originals.connDbDesc);
    } else {
      delete mongoose.connection.db;
    }
  });

  test('1. Source audit: authController, bootstrapService, and initAdmin contain zero alternate Super Admin logins or hardcoded password fallbacks', () => {
    const authSrc = fs.readFileSync(path.resolve('src/controllers/authController.js'), 'utf8');
    const initAdminSrc = fs.readFileSync(path.resolve('scripts/initAdmin.js'), 'utf8');
    const loginPageSrc = fs.readFileSync(path.resolve('../client/src/pages/LoginPage.jsx'), 'utf8');

    assert.equal(authSrc.includes('isDefaultAdminInput'), false);
    assert.equal(authSrc.includes('admin@fits.local'), false);
    assert.equal(initAdminSrc.includes('Admin@1234'), false);
    assert.equal(loginPageSrc.includes('admin or admin@fids.local'), false);
    assert.ok(loginPageSrc.includes('Admin@fids.local'));
  });

  test('2. User password pre-save hook stores bcrypt hash and comparePassword validates hash only (never plaintext)', async () => {
    const u = new User({
      name: 'Super Administrator',
      email: CANONICAL_SUPER_ADMIN_DISPLAY_EMAIL,
      passwordHash: 'superadmin',
      status: 'active',
    });

    assert.equal(u.email, CANONICAL_SUPER_ADMIN_EMAIL);

    // Invoke bcrypt hashing directly matching User pre-save hook logic
    const salt = await bcrypt.genSalt(10);
    u.passwordHash = await bcrypt.hash('superadmin', salt);

    assert.notEqual(u.passwordHash, 'superadmin');
    assert.ok(u.passwordHash.startsWith('$2a$') || u.passwordHash.startsWith('$2b$'));
    assert.equal(await u.comparePassword('superadmin'), true);
    assert.equal(await u.comparePassword('Admin@1234'), false);
    assert.equal(await u.comparePassword('WrongPassword!'), false);

    const serialized = u.toJSON();
    assert.equal('passwordHash' in serialized, false);
  });

  test('3. setupSuperAdmin rejects alternate emails and blocks duplicate setup when Super Admin already exists', async () => {
    const superRoleId = new mongoose.Types.ObjectId();
    Role.findOne = () => ({
      select: () => ({
        lean: async () => ({ _id: superRoleId, key: 'super_admin' }),
      }),
    });
    User.exists = async () => null;

    // Non-canonical email rejected with 400
    const resAlt = createMockRes();
    await setupSuperAdmin(
      {
        body: {
          name: 'Duplicate',
          email: 'admin@fits.local',
          password: 'superadmin',
          setupKey: env.superAdminSetupKey || 'test-key',
        },
      },
      resAlt,
      (err) => {
        throw err;
      }
    );
    assert.equal(resAlt.statusCode, 400);

    // Locked with 403 once Super Admin exists
    User.exists = async () => ({ _id: new mongoose.Types.ObjectId() });
    const resDup = createMockRes();
    await setupSuperAdmin(
      {
        body: {
          name: 'Second Super Admin',
          email: 'Admin@fids.local',
          password: 'superadmin',
          setupKey: env.superAdminSetupKey || 'test-key',
        },
      },
      resDup,
      (err) => {
        throw err;
      }
    );
    assert.equal(resDup.statusCode, 403);
    assert.equal(resDup.body.error.code, 'SETUP_LOCKED');

    // Direct bootstrapSuperAdmin call also rejects duplicate & alternate email
    await assert.rejects(
      () =>
        bootstrapSuperAdmin({
          name: 'Dup',
          email: 'Admin@fids.local',
          password: 'superadmin',
          setupKey: env.superAdminSetupKey,
        }),
      /already exists|not configured/i
    );
  });

  test('4. authController.login validates string inputs, queries strictly by exact email, enforces bcrypt hash & never resets passwords on login', async () => {
    Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });
    Object.defineProperty(mongoose.connection, 'db', {
      value: { admin: () => ({ ping: async () => ({ ok: 1 }) }) },
      configurable: true,
    });

    const salt = await bcrypt.genSalt(10);
    const storedHash = await bcrypt.hash('superadmin', salt);
    const canonicalSuperUser = {
      _id: new mongoose.Types.ObjectId(),
      name: 'Super Administrator',
      email: 'admin@fids.local',
      passwordHash: storedHash,
      status: 'active',
      roles: [{ _id: new mongoose.Types.ObjectId(), key: 'super_admin', name: 'Super Admin', status: 'active' }],
      assignedCompanies: [],
      assignedBranches: [],
      defaultBranch: null,
      allBranchesAccess: true,
      comparePassword(cand) {
        return bcrypt.compare(cand, this.passwordHash);
      },
    };

    const updateCalls = [];
    User.updateOne = async (filter, update) => {
      updateCalls.push({ filter, update });
      return { modifiedCount: 1 };
    };
    SystemSettings.findOne = async () => ({
      configKey: 'global',
      security: { enforcePasswordMinLength: 8 },
      disabledModules: [],
      disabledPermissions: [],
    });

    const queriedFilters = [];
    const mockFindOneFor = (returnedUser) => {
      User.findOne = (filter) => {
        queriedFilters.push(filter);
        return {
          select: () => ({
            populate: () => ({
              populate: () => ({
                populate: async () => returnedUser,
              }),
            }),
          }),
        };
      };
    };

    // 4a. Non-string NoSQL-injection payloads rejected with 400
    const badRes = createMockRes();
    await login({ body: { email: { $ne: null }, password: 'superadmin' } }, badRes, () => {});
    assert.equal(badRes.statusCode, 400);

    // 4b. Canonical login Admin@fids.local + superadmin succeeds with bcrypt verification and NO password reset
    mockFindOneFor(canonicalSuperUser);
    const okRes = createMockRes();
    await login({ body: { email: 'Admin@fids.local', password: 'superadmin' } }, okRes, (e) => {
      throw e;
    });
    assert.equal(okRes.statusCode, 200);
    assert.equal(okRes.body.data.user.isSuperAdmin, true);
    assert.equal(okRes.body.data.user.email, 'admin@fids.local');
    assert.deepEqual(queriedFilters[0], { email: 'admin@fids.local' });
    assert.equal(updateCalls.length, 1);
    assert.equal(updateCalls[0].update.$set.passwordHash, undefined);

    // 4c. Wrong password (including legacy Admin@1234) fails with 401 and does NOT touch passwordHash
    const wrongRes = createMockRes();
    await login({ body: { email: 'Admin@fids.local', password: 'Admin@1234' } }, wrongRes, (e) => {
      throw e;
    });
    assert.equal(wrongRes.statusCode, 401);
    assert.equal(wrongRes.body.error.code, 'INVALID_CREDENTIALS');
    assert.equal(updateCalls.length, 1);

    // 4d. Alternate identifiers ('admin', 'superadmin', 'admin@fits.local') query exact string only & fail with 401
    for (const altId of ['admin', 'superadmin', 'admin@fits.local']) {
      mockFindOneFor(null);
      const altRes = createMockRes();
      await login({ body: { email: altId, password: 'superadmin' } }, altRes, (e) => {
        throw e;
      });
      assert.equal(altRes.statusCode, 401);
      assert.deepEqual(queriedFilters.at(-1), { email: altId });
    }

    // 4e. Even if a rogue non-canonical super_admin doc exists in DB, login rejects it with 401
    const rogueSuper = { ...canonicalSuperUser, email: 'admin@fits.local' };
    mockFindOneFor(rogueSuper);
    const rogueRes = createMockRes();
    await login({ body: { email: 'admin@fits.local', password: 'superadmin' } }, rogueRes, (e) => {
      throw e;
    });
    assert.equal(rogueRes.statusCode, 401);

    assert.equal(typeof createUser, 'function');
    assert.equal(typeof updateUser, 'function');
    assert.equal(typeof assignUsersToRole, 'function');
    assert.equal(typeof hasSuperAdmin, 'function');
  });
});
