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
import { ERP_MODULES, getAllRegisteredPermissions } from '../src/config/modulesRegistry.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Dynamic Role & Permission Management Architecture', () => {
  let superAdminToken;
  let testCompanyId;
  let standardUserToken;
  let standardUserId;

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
    let company = await Company.findOne({ name: 'Dynamic Architecture Co' });
    if (!company) {
      const compRes = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Dynamic Architecture Co',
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
  });

  after(async () => {
    await disconnectDB();
  });

  test('1. Permissions Registry API returns all registered modules and actions dynamically', async () => {
    const res = await request(app)
      .get('/api/roles/permissions-registry')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.modules));
    assert.ok(res.body.data.totalModules >= ERP_MODULES.length);
    assert.ok(res.body.data.totalPermissions > 0);

    const ledgerMod = res.body.data.modules.find((m) => m.id === 'ledgers');
    assert.ok(ledgerMod);
    assert.equal(ledgerMod.managePermission, 'ledgers.manage');
    assert.ok(ledgerMod.actions.some((a) => a.key === 'read' && a.permissionKey === 'ledgers.read'));
  });

  test('2. Role creation with combined <module>.manage permission stores and grants full module control', async () => {
    // Delete if exists
    await Role.deleteOne({ key: 'dynamic_ledger_manager' });

    const createRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Dynamic Ledger Manager',
        description: 'Complete management over ledgers using combined manage key',
        permissions: ['ledgers.manage'],
      });

    assert.equal(createRes.status, 201);
    const createdRole = createRes.body.data.role;
    assert.ok(createdRole.permissions.includes('ledgers.manage'));

    // Create user assigned this role
    await User.deleteOne({ email: 'ledger.manager@fids.local' });
    const userRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Ledger Manager Test User',
        email: 'ledger.manager@fids.local',
        password: 'Password123!',
        roles: [createdRole._id],
        assignedCompanies: [testCompanyId],
      });

    assert.equal(userRes.status, 201);
    const userObj = userRes.body.data.user;
    standardUserId = userObj._id;

    const populatedUser = await User.findById(standardUserId).populate('roles');
    standardUserToken = generateToken(populatedUser);

    // Verify user can access ledgers list (which requires 'ledgers.read' but satisfied by 'ledgers.manage')
    const ledgerListRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${standardUserToken}`);

    assert.equal(ledgerListRes.status, 200);
    assert.equal(ledgerListRes.body.success, true);
  });

  test('3. Dynamic user details endpoint calculates and returns effectivePermissions', async () => {
    const res = await request(app)
      .get(`/api/users/${standardUserId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.ok(res.body.data.user.effectivePermissions);
    // Because role has 'ledgers.manage', expanded effective permissions must include ledgers.read, create, update, delete
    const effective = res.body.data.user.effectivePermissions;
    assert.ok(effective.includes('ledgers.manage'));
    assert.ok(effective.includes('ledgers.read'));
    assert.ok(effective.includes('ledgers.create'));
    assert.ok(effective.includes('ledgers.update'));
    assert.ok(effective.includes('ledgers.delete'));
  });

  test('4. Privilege escalation prevention: Non-super-admin cannot create a role with unpossessed permissions', async () => {
    // Grant roles.create to the role so user can invoke createRole
    const role = await Role.findOne({ key: 'dynamic_ledger_manager' });
    role.permissions.push('roles.create');
    await role.save();

    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${standardUserToken}`)
      .send({
        name: 'Escalated Role Attempt',
        permissions: ['users.disable', 'roles.delete'],
      });

    // Should be rejected with 403 Forbidden due to privilege escalation
    assert.equal(res.status, 403);
    assert.ok(res.body.error.message.includes('Privilege escalation'));
  });

  test('5. Inactive role revokes permissions immediately on next API request without cache delay', async () => {
    const role = await Role.findOne({ key: 'dynamic_ledger_manager' });
    assert.ok(role);

    // Deactivate role
    const statusRes = await request(app)
      .patch(`/api/roles/${role._id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'inactive' });

    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.body.data.role.status, 'inactive');

    // Immediate attempt by standard user to perform action must be forbidden
    const attemptRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${standardUserToken}`);

    assert.equal(attemptRes.status, 403);
  });

  test('6. Reactivating role restores effective permissions immediately', async () => {
    const role = await Role.findOne({ key: 'dynamic_ledger_manager' });
    assert.ok(role);

    // Reactivate role
    const statusRes = await request(app)
      .patch(`/api/roles/${role._id}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'active' });

    assert.equal(statusRes.status, 200);

    // Immediate attempt should now succeed
    const attemptRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${standardUserToken}`);

    assert.equal(attemptRes.status, 200);
  });

  test('7. User creation associates active company context and assigns role without manual Authorized Companies checkboxes', async () => {
    const role = await Role.findOne({ key: 'dynamic_ledger_manager' });
    assert.ok(role);

    await User.deleteOne({ email: 'scoped.user@fids.local' });
    const createRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Scoped Context User',
        email: 'scoped.user@fids.local',
        password: 'Password123!',
        roles: [role._id],
        assignedCompanies: [testCompanyId], // Passed contextually from active company context
      });

    assert.equal(createRes.status, 201);
    const createdUser = createRes.body.data.user;
    assert.equal(createdUser.email, 'scoped.user@fids.local');
    assert.ok(createdUser.roles.some((r) => r.toString() === role._id.toString() || r._id?.toString() === role._id.toString()));
    assert.ok(createdUser.assignedCompanies.some((c) => c.toString() === testCompanyId.toString() || c._id?.toString() === testCompanyId.toString()));
  });
});
