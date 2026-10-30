import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import DeletedRole from '../src/models/DeletedRole.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('System and Custom Role Deletion with Dependency Safeguards', () => {
  let superAdminToken;
  let superAdminUser;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

    superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdminUser) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdminUser);
  });

  after(async () => {
    await disconnectDB();
  });

  test('1. Custom role without assigned users can be deleted permanently', async () => {
    const customRole = await Role.create({
      name: 'Temporary Clean Role _test_del',
      key: 'temp_clean_role_del',
      description: 'Role with no assigned users',
      permissions: ['companies.read', 'ledgers.read'],
      isSystem: false,
      status: 'active',
    });

    const res = await request(app)
      .delete(`/api/roles/${customRole._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(res.body.data.message.includes('permanently deleted'));

    const check = await Role.findById(customRole._id);
    assert.equal(check, null, 'Custom role must be deleted from MongoDB');
  });

  test('2. Role assigned to users cannot be deleted and returns user dependency information', async () => {
    const roleWithUsers = await Role.create({
      name: 'Billing Clerk Assigned _test_del',
      key: 'billing_clerk_assigned_del',
      description: 'Role with active user assignments',
      permissions: ['vouchers.read', 'vouchers.create'],
      isSystem: false,
      status: 'active',
    });

    const testUser = await User.create({
      name: 'Clerk User 1',
      email: 'clerk1_test_del@fids.local',
      passwordHash: 'Password123!',
      roles: [roleWithUsers._id],
      status: 'active',
    });

    // Attempt deletion
    const res = await request(app)
      .delete(`/api/roles/${roleWithUsers._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 400);
    assert.equal(res.body.error.code, 'PROTECTED_REFERENCE');
    assert.ok(res.body.error.message.includes('currently assigned to 1 user(s)'));
    assert.ok(res.body.error.details.assignedUsers.some((u) => u.email === 'clerk1_test_del@fids.local'));

    // Role must still exist in MongoDB
    const checkRole = await Role.findById(roleWithUsers._id);
    assert.ok(checkRole);

    // Clean up user
    await User.findByIdAndDelete(testUser._id);
    await Role.findByIdAndDelete(roleWithUsers._id);
  });

  test('3. After reassigning/removing user assignments, role can be permanently deleted', async () => {
    const roleToResolve = await Role.create({
      name: 'Dispatch Coordinator _test_del',
      key: 'dispatch_coord_del',
      permissions: ['vouchers.read'],
      isSystem: false,
      status: 'active',
    });

    const assignedUser = await User.create({
      name: 'Dispatch Staff',
      email: 'dispatch_staff_del@fids.local',
      passwordHash: 'Password123!',
      roles: [roleToResolve._id],
      status: 'active',
    });

    // 1. Initial attempt fails
    const failRes = await request(app)
      .delete(`/api/roles/${roleToResolve._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(failRes.status, 400);

    // 2. Administrator reassigns or removes role from user
    await User.findByIdAndUpdate(assignedUser._id, { roles: [] });

    // 3. Retry deletion succeeds
    const successRes = await request(app)
      .delete(`/api/roles/${roleToResolve._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(successRes.status, 200);
    assert.ok(successRes.body.data.message.includes('permanently deleted'));

    const check = await Role.findById(roleToResolve._id);
    assert.equal(check, null);

    // Clean up
    await User.findByIdAndDelete(assignedUser._id);
  });

  test('4. System role (e.g. Viewer, Accountant, Company Admin) can be permanently deleted', async () => {
    // Create an unassigned test system role
    const testSystemRole = await Role.create({
      name: 'System Regional Auditor',
      key: 'system_regional_auditor_del',
      description: 'Built-in system role for regional compliance',
      permissions: ['reports.read', 'companies.read'],
      isSystem: true,
      status: 'active',
    });

    const res = await request(app)
      .delete(`/api/roles/${testSystemRole._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(res.body.data.message.includes('permanently deleted'));

    // Verify deleted from MongoDB
    const checkRole = await Role.findById(testSystemRole._id);
    assert.equal(checkRole, null, 'System role must be permanently removed from MongoDB');
  });

  test('5. Deleting a system role prevents it from being recreated by ensureDefaultRoles on restart/seeding', async () => {
    // Create a mock system role that matches a default role key
    const mockDefaultRole = await Role.create({
      name: 'Test Deletable Default Role',
      key: 'test_deletable_default_key',
      permissions: ['companies.read'],
      isSystem: true,
      status: 'active',
    });

    // Delete it via API
    const res = await request(app)
      .delete(`/api/roles/${mockDefaultRole._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);

    // Verify tracked in DeletedRole collection
    const deletedRecord = await DeletedRole.findOne({ key: 'test_deletable_default_key' });
    assert.ok(deletedRecord, 'Deleted role must be tracked in DeletedRole collection');
    assert.equal(deletedRecord.key, 'test_deletable_default_key');

    // Run ensureDefaultRoles() - it must NOT recreate it
    await ensureDefaultRoles();

    const checkRecreated = await Role.findOne({ key: 'test_deletable_default_key' });
    assert.equal(checkRecreated, null, 'Deleted system role must not be recreated by seeding/restart');

    // Clean up DeletedRole record
    await DeletedRole.deleteOne({ key: 'test_deletable_default_key' });
  });

  test('6. Role assigned to users can be deleted with ?force=true, cleanly unassigning affected users', async () => {
    const roleWithUsers = await Role.create({
      name: 'Operations Manager _test_del',
      key: 'operations_manager_del',
      permissions: ['companies.read'],
      isSystem: false,
      status: 'active',
    });

    const assignedUser = await User.create({
      name: 'Ops Staff',
      email: 'ops_staff_del@fids.local',
      passwordHash: 'Password123!',
      roles: [roleWithUsers._id],
      status: 'active',
    });

    // Delete with force=true
    const res = await request(app)
      .delete(`/api/roles/${roleWithUsers._id}?force=true`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(res.body.data.message.includes('permanently deleted'));
    assert.equal(res.body.data.unassignedCount, 1);

    // Verify role is deleted
    const checkRole = await Role.findById(roleWithUsers._id);
    assert.equal(checkRole, null);

    // Verify user role array was updated and no longer has this role ID
    const updatedUser = await User.findById(assignedUser._id);
    assert.ok(!updatedUser.roles.map((r) => r.toString()).includes(roleWithUsers._id.toString()));

    // Clean up user
    await User.findByIdAndDelete(assignedUser._id);
  });
});

