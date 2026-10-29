import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { ROLE_TEMPLATES, getTemplatePermissions } from '../src/config/roleTemplates.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Dynamic Role-Based Permission Management & RBAC System', () => {
  let superAdminToken;
  let testCompanyId;
  let customRoleId;
  let customUserId;
  let customUserToken;
  let testLedgerId;
  let testVoucherTypeId;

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
    let company = await Company.findOne({ name: 'Dynamic RBAC Co' });
    if (!company) {
      const compRes = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Dynamic RBAC Co',
          country: 'India',
          state: 'Maharashtra',
          city: 'Pune',
          financialYearFrom: '2026-04-01',
          booksBeginningFrom: '2026-04-01',
        });
      testCompanyId = compRes.body.data.company._id;
    } else {
      testCompanyId = company._id.toString();
    }

    // 3. Ensure test accounting master records exist
    let group = await AccountingGroup.findOne({ company: testCompanyId, name: 'Bank Accounts' });
    if (!group) {
      group = await AccountingGroup.create({
        company: testCompanyId,
        name: 'Bank Accounts',
        nature: 'Assets',
        isPrimary: false,
      });
    }

    let ledger = await Ledger.findOne({ company: testCompanyId, name: 'HDFC Bank Account' });
    if (!ledger) {
      ledger = await Ledger.create({
        company: testCompanyId,
        name: 'HDFC Bank Account',
        group: group._id,
        openingBalance: 50000,
        openingBalanceType: 'Dr',
      });
    }
    testLedgerId = ledger._id.toString();

    let vtype = await VoucherType.findOne({ company: testCompanyId, category: 'Payment' });
    if (!vtype) {
      vtype = await VoucherType.create({
        company: testCompanyId,
        name: 'Payment',
        category: 'Payment',
        numberingMethod: 'Automatic',
        preventDuplicates: true,
      });
    }
    testVoucherTypeId = vtype._id.toString();
  });

  after(async () => {
    await disconnectDB();
  });

  // Test 1 & 2: Administrator creates role with specific module/action permissions and verifies MongoDB persistence
  test('1. Admin creates a role with selected module and action permissions; persists in MongoDB', async () => {
    await Role.deleteOne({ name: 'Operational Billing Specialist' });

    const selectedPermissions = [
      'companies.read',
      'accounting_groups.read',
      'ledgers.read',
      'ledgers.create',
      'vouchers.read',
      'vouchers.create',
      'vouchers.print',
      'reports.read',
    ];

    const res = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Operational Billing Specialist',
        description: 'Authorized to view accounts and post billing vouchers with printing',
        status: 'active',
        company: testCompanyId,
        permissions: selectedPermissions,
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    const createdRole = res.body.data.role;
    customRoleId = createdRole._id;

    assert.equal(createdRole.name, 'Operational Billing Specialist');
    assert.equal(createdRole.status, 'active');
    assert.deepEqual(createdRole.permissions.sort(), selectedPermissions.sort());

    // Verify in MongoDB
    const dbRole = await Role.findById(customRoleId);
    assert.ok(dbRole);
    assert.equal(dbRole.permissions.length, selectedPermissions.length);
    assert.ok(dbRole.permissions.includes('vouchers.create'));
    assert.ok(!dbRole.permissions.includes('vouchers.delete'), 'Must not have vouchers.delete');
    assert.ok(!dbRole.permissions.includes('ledgers.delete'), 'Must not have ledgers.delete');
  });

  // Test 3 & 4: User is created with ONLY role assignment (no permission matrix form) and inherits role permissions
  test('2. User is created with only assigned role (no permission form) and inherits exact role permissions', async () => {
    await User.deleteOne({ email: 'billing.user@fids.local' });

    const res = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Billing Specialist User',
        email: 'billing.user@fids.local',
        password: 'Password123!',
        status: 'active',
        roles: [customRoleId],
        assignedCompanies: [testCompanyId],
      });

    assert.equal(res.status, 201);
    const createdUser = res.body.data.user;
    customUserId = createdUser._id;

    // Login as this user
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'billing.user@fids.local',
        password: 'Password123!',
      });

    assert.equal(loginRes.status, 200);
    customUserToken = loginRes.body.data.token;
    const permissions = loginRes.body.data.user.permissions;

    assert.ok(permissions.includes('vouchers.create'));
    assert.ok(permissions.includes('ledgers.create'));
    assert.ok(permissions.includes('vouchers.print'));
    assert.ok(!permissions.includes('vouchers.delete'), 'Inherited permissions must not include vouchers.delete');
    assert.ok(!permissions.includes('ledgers.delete'), 'Inherited permissions must not include ledgers.delete');
  });

  // Test 5 & 6: Authorized operations succeed, while unauthorized actions return HTTP 403
  test('3. Authorized actions succeed, while unauthorized mutating actions return HTTP 403 Forbidden', async () => {
    // 1. Authorized action: List ledgers (ledgers.read) -> 200 OK
    const getRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${customUserToken}`);

    assert.equal(getRes.status, 200);

    // 2. Unauthorized action: Delete ledger (ledgers.delete) -> 403 Forbidden
    const deleteRes = await request(app)
      .delete(`/api/companies/${testCompanyId}/ledgers/${testLedgerId}`)
      .set('Authorization', `Bearer ${customUserToken}`);

    assert.equal(deleteRes.status, 403);
    assert.equal(deleteRes.body.error.code, 'FORBIDDEN');

    // 3. Unauthorized action: Access User Management (users.read) -> 403 Forbidden
    const usersRes = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${customUserToken}`);

    assert.equal(usersRes.status, 403);
  });

  // Test 7: Editing a role immediately updates effective permissions of assigned users without cache delay
  test('4. Editing role permissions updates effective permissions for all assigned users immediately', async () => {
    // Grant ledgers.delete to the role
    const updateRes = await request(app)
      .patch(`/api/roles/${customRoleId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        permissions: [
          'companies.read',
          'accounting_groups.read',
          'ledgers.read',
          'ledgers.create',
          'ledgers.delete', // Newly granted!
          'vouchers.read',
          'vouchers.create',
          'vouchers.print',
          'reports.read',
        ],
      });

    assert.equal(updateRes.status, 200);

    // Verify user profile immediately has ledgers.delete on next request
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${customUserToken}`);

    assert.equal(meRes.status, 200);
    assert.ok(meRes.body.data.user.permissions.includes('ledgers.delete'));
  });

  // Test 8: Inactive role immediately revokes permissions for assigned users
  test('5. Deactivating a role immediately blocks users from accessing protected functionality', async () => {
    // Deactivate role
    const statusRes = await request(app)
      .patch(`/api/roles/${customRoleId}/status`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ status: 'inactive' });

    assert.equal(statusRes.status, 200);

    // Next API call by custom user must be 403 Forbidden because active role is required
    const attemptRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${customUserToken}`);

    assert.equal(attemptRes.status, 403);

    // Reactivate role for subsequent tests
    await Role.findByIdAndUpdate(customRoleId, { status: 'active' });
  });

  // Test 9: Inactive user account is blocked from login and API access
  test('6. Disabled user account cannot login and active token is rejected with ACCOUNT_DISABLED', async () => {
    // Disable user
    await User.findByIdAndUpdate(customUserId, { status: 'disabled' });

    // 1. API request with existing token -> 403 ACCOUNT_DISABLED
    const reqRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers`)
      .set('Authorization', `Bearer ${customUserToken}`);

    assert.equal(reqRes.status, 403);
    assert.equal(reqRes.body.error.code, 'ACCOUNT_DISABLED');

    // 2. Login attempt -> 403 ACCOUNT_DISABLED
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({
        email: 'billing.user@fids.local',
        password: 'Password123!',
      });

    assert.equal(loginRes.status, 403);
    assert.equal(loginRes.body.error.code, 'ACCOUNT_DISABLED');

    // Re-enable user
    await User.findByIdAndUpdate(customUserId, { status: 'active' });
  });

  // Test 10: Cross-company data isolation is strictly enforced
  test('7. Cross-company access is blocked (HTTP 403) for companies not assigned to user', async () => {
    // Create Company B
    const compB = await Company.create({
      name: 'Unassigned Company B _test_rbac_',
      country: 'India',
      state: 'Gujarat',
      city: 'Ahmedabad',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    const crossRes = await request(app)
      .get(`/api/companies/${compB._id}/ledgers`)
      .set('Authorization', `Bearer ${customUserToken}`);

    assert.equal(crossRes.status, 403);
    assert.ok(crossRes.body.error.message.includes('Access denied'));

    // Clean up
    await Company.findByIdAndDelete(compB._id);
  });

  // Test 11: Predefined templates (Viewer, Accountant, Administrator, Sales Manager) exist and enforce boundaries
  test('8. Role Templates policy defines Viewer, Accountant, Administrator, and Sales Manager', async () => {
    const res = await request(app)
      .get('/api/roles/templates')
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const templates = res.body.data.templates;
    assert.ok(templates.some((t) => t.key === 'viewer'));
    assert.ok(templates.some((t) => t.key === 'accountant'));
    assert.ok(templates.some((t) => t.key === 'administrator'));
    assert.ok(templates.some((t) => t.key === 'sales_manager'));

    const viewer = templates.find((t) => t.key === 'viewer');
    assert.ok(!viewer.permissions.includes('vouchers.create'), 'Viewer must not have vouchers.create');

    const salesManager = templates.find((t) => t.key === 'sales_manager');
    assert.ok(salesManager.permissions.includes('vouchers.create'), 'Sales Manager must have vouchers.create');
    assert.ok(!salesManager.permissions.includes('accounting_groups.create'), 'Sales Manager must not create accounting groups');
  });
});
