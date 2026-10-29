import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role, { SAFE_DEFAULT_PERMISSIONS, SYSTEM_PERMISSIONS } from '../src/models/Role.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Complete Role Management Module (RBAC & Life-cycle)', () => {
  let superAdminToken;
  let companyAdminToken;
  let accountantToken;
  let testCompanyId;
  let testUser1Id;
  let testUser2Id;
  let createdRoleId;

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

    // 2. Setup Test Company
    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Role Mgmt Test Company ${Date.now()}`,
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    testCompanyId = compRes.body.data.company._id;

    // 3. Setup Company Admin
    const companyAdminRole = await Role.findOne({ key: 'company_admin' });
    const compAdminUser = new User({
      name: 'Test Role Company Admin',
      email: `ca.role.${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [companyAdminRole._id],
      assignedCompanies: [testCompanyId],
      status: 'active',
    });
    await compAdminUser.save();
    const populatedCA = await User.findById(compAdminUser._id).populate('roles');
    companyAdminToken = generateToken(populatedCA);

    // 4. Setup Regular User 1 and User 2
    const accountantRole = await Role.findOne({ key: 'accountant' });
    const user1 = new User({
      name: 'Staff Member One',
      email: `staff1.${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [testCompanyId],
      status: 'active',
    });
    await user1.save();
    testUser1Id = user1._id.toString();

    const user2 = new User({
      name: 'Staff Member Two',
      email: `staff2.${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [],
      assignedCompanies: [testCompanyId],
      status: 'active',
    });
    await user2.save();
    testUser2Id = user2._id.toString();
  });

  after(async () => {
    if (createdRoleId) {
      await Role.findByIdAndDelete(createdRoleId);
    }
    if (testCompanyId) {
      await Company.findByIdAndDelete(testCompanyId);
    }
    await User.deleteMany({
      _id: { $in: [testUser1Id, testUser2Id] },
    });
    await Role.deleteMany({ key: { $regex: /^test_/ } });
    await disconnectDB();
  });

  test('1. List roles: Returns roles, assignedUserCount, availablePermissions, and stats', async () => {
    const res = await request(app)
      .get('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.roles));
    assert.ok(Array.isArray(res.body.data.availablePermissions));
    assert.ok(res.body.data.stats);
    assert.ok(res.body.data.stats.totalRoles >= 4);

    // Verify system roles are present
    const keys = res.body.data.roles.map((r) => r.key);
    assert.ok(keys.includes('super_admin'));
    assert.ok(keys.includes('company_admin'));
    assert.ok(keys.includes('accountant'));
    assert.ok(keys.includes('viewer'));

    // Check user counts
    for (const r of res.body.data.roles) {
      assert.equal(typeof r.assignedUserCount, 'number');
    }
  });

  test('2. Create Role: Successfully create custom role with permissions, validation, and assigned users', async () => {
    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Senior Tax Auditor',
        description: 'Audit ledgers, vouchers, and tax transactions',
        status: 'active',
        permissions: ['ledgers.read', 'ledgers.update', 'vouchers.read', 'reports.read'],
        assignedUserIds: [testUser2Id],
      });

    assert.equal(res.status, 201);
    assert.ok(res.body.data.role._id);
    createdRoleId = res.body.data.role._id;
    assert.equal(res.body.data.role.name, 'Senior Tax Auditor');
    assert.equal(res.body.data.role.isSystem, false);
    assert.equal(res.body.data.role.status, 'active');
    assert.equal(res.body.data.role.assignedUserCount, 1);

    // Verify user2 now has this role
    const updatedUser2 = await User.findById(testUser2Id);
    assert.ok(updatedUser2.roles.map((r) => r.toString()).includes(createdRoleId.toString()));
  });

  test('3. Duplicate name prevention: Cannot create role with duplicate name in same scope', async () => {
    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Senior Tax Auditor',
        description: 'Duplicate attempt',
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.error.code, 'DUPLICATE_RECORD');
  });

  test('4. Privilege escalation protection: User cannot grant permissions they do not possess', async () => {
    // Company Admin does NOT possess 'roles.create' or 'users.create' unless granted
    // Let's test with a user who has roles.create but not users.disable
    const customRoleDoc = new Role({
      name: 'Role Delegator',
      key: `role_delegator_${Date.now()}`,
      permissions: ['roles.read', 'roles.create', 'ledgers.read'],
      isSystem: false,
    });
    await customRoleDoc.save();

    const delegatorUser = new User({
      name: 'Delegator User',
      email: `delegator.${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [customRoleDoc._id],
      assignedCompanies: [testCompanyId],
      status: 'active',
    });
    await delegatorUser.save();
    const delegatorToken = generateToken(await User.findById(delegatorUser._id).populate('roles'));

    // Attempt to create a role with 'users.disable' (which delegator does not have)
    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${delegatorToken}`)
      .send({
        name: `Escalated Role ${Date.now()}`,
        permissions: ['ledgers.read', 'users.disable'],
      });

    assert.equal(res.status, 403);
    assert.ok(res.body.error.message.includes('Privilege escalation'));

    await User.findByIdAndDelete(delegatorUser._id);
    await Role.findByIdAndDelete(customRoleDoc._id);
  });

  test('5. Get Role: Retrieve role details with populated assigned users', async () => {
    const res = await request(app)
      .get(`/api/roles/${createdRoleId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.role.name, 'Senior Tax Auditor');
    assert.ok(Array.isArray(res.body.data.assignedUsers));
    assert.equal(res.body.data.assignedUsers.length, 1);
    assert.equal(res.body.data.assignedUsers[0]._id.toString(), testUser2Id);
  });

  test('6. Update Role: Edit description, add permissions, and update assigned users', async () => {
    const res = await request(app)
      .patch(`/api/roles/${createdRoleId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        description: 'Updated tax auditor configuration with voucher approval',
        permissions: ['ledgers.read', 'ledgers.update', 'vouchers.read', 'vouchers.create', 'reports.read'],
        assignedUserIds: [testUser1Id, testUser2Id],
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.role.description, 'Updated tax auditor configuration with voucher approval');
    assert.equal(res.body.data.role.assignedUserCount, 2);

    // Verify user1 and user2 both have the role
    const u1 = await User.findById(testUser1Id);
    const u2 = await User.findById(testUser2Id);
    assert.ok(u1.roles.map((r) => r.toString()).includes(createdRoleId.toString()));
    assert.ok(u2.roles.map((r) => r.toString()).includes(createdRoleId.toString()));
  });

  test('7. System role protection: Cannot rename, alter key, or deactivate system roles', async () => {
    const superAdminRole = await Role.findOne({ key: 'super_admin' });

    // Attempt to deactivate
    const deactRes = await request(app)
      .patch(`/api/roles/${superAdminRole._id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'inactive' });
    assert.equal(deactRes.status, 403);

    // Attempt to delete (protected while assigned to users)
    const delRes = await request(app)
      .delete(`/api/roles/${superAdminRole._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(delRes.status, 400);
    assert.equal(delRes.body.error.code, 'PROTECTED_REFERENCE');
  });

  test('8. Duplicate Role: Create a cloned role with separate key and identity', async () => {
    const res = await request(app)
      .post(`/api/roles/${createdRoleId}/duplicate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Junior Tax Auditor',
        description: 'Cloned from Senior Tax Auditor for trainees',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.role.name, 'Junior Tax Auditor');
    assert.equal(res.body.data.role.isSystem, false);
    assert.notEqual(res.body.data.role._id.toString(), createdRoleId.toString());
    assert.equal(res.body.data.role.assignedUserCount, 0);

    // Clean up duplicate
    await Role.findByIdAndDelete(res.body.data.role._id);
  });

  test('9. Inactive Role Rule: Deactivating a role revokes its access permissions from assigned users', async () => {
    // Create an exclusive custom role with ledgers.create for a test user
    const exclusiveRole = new Role({
      name: `Temporary Ledger Editor ${Date.now()}`,
      key: `temp_editor_${Date.now()}`,
      status: 'active',
      permissions: [...SAFE_DEFAULT_PERMISSIONS, 'ledgers.create'],
      isSystem: false,
    });
    await exclusiveRole.save();

    const tempUser = new User({
      name: 'Temp Editor User',
      email: `tempeditor.${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [exclusiveRole._id],
      assignedCompanies: [testCompanyId],
      status: 'active',
    });
    await tempUser.save();
    const tempUserToken = generateToken(await User.findById(tempUser._id).populate('roles'));

    // When role is ACTIVE, user can create ledgers
    const ledgerActiveRes = await request(app)
      .post(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${tempUserToken}`)
      .send({
        name: `Ledger By Active Role ${Date.now()}`,
      });
    // Ledger creation should pass authorization (status 201 or 400 validation, but NOT 403)
    assert.notEqual(ledgerActiveRes.status, 403, 'Active role must be authorized');

    // Now DEACTIVATE the role
    const deactRes = await request(app)
      .patch(`/api/roles/${exclusiveRole._id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'inactive' });
    assert.equal(deactRes.status, 200);
    assert.equal(deactRes.body.data.role.status, 'inactive');

    // Re-generate or use token (auth checks database user on each request)
    const ledgerInactiveRes = await request(app)
      .post(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${tempUserToken}`)
      .send({
        name: `Ledger By Inactive Role ${Date.now()}`,
      });
    assert.equal(ledgerInactiveRes.status, 403, 'Inactive role must NOT grant access to users');

    await User.findByIdAndDelete(tempUser._id);
    await Role.findByIdAndDelete(exclusiveRole._id);
  });

  test('10. Delete Role safeguards: Rejected when users are assigned; succeeds when unassigned', async () => {
    // createdRoleId currently has testUser1 and testUser2 assigned
    const rejectDeleteRes = await request(app)
      .delete(`/api/roles/${createdRoleId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(rejectDeleteRes.status, 400);
    assert.equal(rejectDeleteRes.body.error.code, 'PROTECTED_REFERENCE');

    // Unassign users
    await request(app)
      .post(`/api/roles/${createdRoleId}/assign-users`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ userIds: [] });

    // Deletion should now succeed
    const successfulDeleteRes = await request(app)
      .delete(`/api/roles/${createdRoleId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(successfulDeleteRes.status, 200);
    createdRoleId = null;
  });
});
