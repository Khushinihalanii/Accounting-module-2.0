import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('User Permission Overrides & Review-Before-Save Architecture', () => {
  let superAdminToken;
  let testCompanyId;
  let accountantRole;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

    // 1. Setup Super Admin
    let superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdmin) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdmin = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdmin);

    // 2. Setup Company
    let company = await Company.findOne({ name: 'Overrides Test Co' });
    if (!company) {
      const compRes = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Overrides Test Co',
          country: 'India',
          state: 'Delhi',
          city: 'New Delhi',
          financialYearFrom: '2026-04-01',
          booksBeginningFrom: '2026-04-01',
        });
      testCompanyId = compRes.body.data.company._id;
    } else {
      testCompanyId = company._id.toString();
    }

    // 3. Find accountant role
    accountantRole = await Role.findOne({ key: 'accountant' });
    assert.ok(accountantRole, 'Accountant role must exist');
  });

  after(async () => {
    // Cleanup created test users
    await User.deleteMany({ email: /@test-overrides\.local$/ });
    await disconnectDB();
  });

  test('1. Creates a user with positive permission overrides (added permissions)', async () => {
    // By default, accountant does not have 'users.manage' or 'companies.create'
    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Positive Override User',
        email: 'positive@test-overrides.local',
        password: 'Password123!',
        roles: [accountantRole._id],
        assignedCompanies: [testCompanyId],
        permissionOverrides: ['users.read', 'companies.read'],
      });

    assert.equal(res.status, 201);
    const userId = res.body.data.user._id;

    // Fetch user details via GET /api/users/:id
    const getRes = await request(app)
      .get(`/api/users/${userId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(getRes.status, 200);
    const effective = getRes.body.data.user.effectivePermissions;
    assert.ok(effective.includes('users.read'), 'Must have added positive override');
    assert.ok(effective.includes('companies.read'), 'Must have added positive override');
    assert.ok(effective.includes('vouchers.create'), 'Must still have role baseline permission');
  });

  test('2. Creates a user with negative permission overrides (-permKey revokes role permissions)', async () => {
    // Accountant role normally has 'vouchers.create' and 'ledgers.create'
    assert.ok(accountantRole.permissions.includes('vouchers.create'));

    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Negative Override User',
        email: 'negative@test-overrides.local',
        password: 'Password123!',
        roles: [accountantRole._id],
        assignedCompanies: [testCompanyId],
        permissionOverrides: ['-vouchers.create'],
      });

    assert.equal(res.status, 201);
    const userId = res.body.data.user._id;

    // Fetch user details
    const getRes = await request(app)
      .get(`/api/users/${userId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(getRes.status, 200);
    const effective = getRes.body.data.user.effectivePermissions;
    assert.ok(!effective.includes('vouchers.create'), 'Must NOT have revoked permission');
    assert.ok(effective.includes('vouchers.read'), 'Must still retain non-revoked role permissions');

    // Verify login token also excludes the revoked permission
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'negative@test-overrides.local',
        password: 'Password123!',
      });

    assert.equal(loginRes.status, 200);
    assert.ok(!loginRes.body.data.user.permissions.includes('vouchers.create'), 'Login payload must exclude revoked permission');
  });

  test('3. Reset to Role Defaults clears overrides and restores base role permissions', async () => {
    const user = await User.findOne({ email: 'negative@test-overrides.local' });
    assert.ok(user);

    // Update with empty permissionOverrides array
    const updateRes = await request(app)
      .patch(`/api/users/${user._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        permissionOverrides: [],
      });

    assert.equal(updateRes.status, 200);

    const getRes = await request(app)
      .get(`/api/users/${user._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(getRes.status, 200);
    const effective = getRes.body.data.user.effectivePermissions;
    assert.ok(effective.includes('vouchers.create'), 'Role default permission must be restored');
    assert.equal(getRes.body.data.user.permissionOverrides.length, 0);
  });

  test('4. Privilege Escalation Prevention: Non-super-admins cannot grant permissions they lack', async () => {
    // Create a custom manager role with restricted permissions
    let managerRole = await Role.findOne({ key: 'user_manager_test' });
    if (!managerRole) {
      managerRole = await Role.create({
        key: 'user_manager_test',
        name: 'User Manager Restricted',
        permissions: ['users.read', 'users.create', 'users.update', 'ledgers.read'],
      });
    }

    // Create a sub-admin user
    let subAdmin = await User.findOne({ email: 'subadmin@test-overrides.local' });
    if (!subAdmin) {
      subAdmin = await User.create({
        name: 'Sub Admin',
        email: 'subadmin@test-overrides.local',
        passwordHash: 'Password123!',
        roles: [managerRole._id],
        assignedCompanies: [testCompanyId],
        status: 'active',
      });
    }

    // Login as sub-admin
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'subadmin@test-overrides.local',
        password: 'Password123!',
      });
    assert.equal(loginRes.status, 200);
    const subAdminToken = loginRes.body.data.token;

    // Sub-admin attempts to create a user with 'companies.create' (not possessed by sub-admin)
    const escalatedRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${subAdminToken}`)
      .send({
        name: 'Escalation Target',
        email: 'escalation@test-overrides.local',
        password: 'Password123!',
        roles: [managerRole._id],
        assignedCompanies: [testCompanyId],
        permissionOverrides: ['companies.create'],
      });

    assert.equal(escalatedRes.status, 403, 'Must return 403 Forbidden on privilege escalation');
    assert.ok(escalatedRes.body.error.message.includes('Privilege escalation detected'));
  });

  test('5. Shared role definitions in MongoDB remain completely unmutated by overrides', async () => {
    const roleBefore = await Role.findById(accountantRole._id).lean();

    // Create user with both added and revoked overrides
    await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Safety Check User',
        email: 'safety@test-overrides.local',
        password: 'Password123!',
        roles: [accountantRole._id],
        assignedCompanies: [testCompanyId],
        permissionOverrides: ['branches.manage', '-vouchers.delete'],
      });

    const roleAfter = await Role.findById(accountantRole._id).lean();

    assert.deepEqual(roleBefore.permissions, roleAfter.permissions, 'Role permissions must not be mutated');
    assert.equal(roleBefore.name, roleAfter.name);
  });
});
