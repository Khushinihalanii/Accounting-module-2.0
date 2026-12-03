import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import SystemSettings from '../src/models/SystemSettings.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('Multi-Company Isolation, 3-Tier RBAC, Coming Soon Gating & Super Admin System Settings', () => {
  let superAdminToken;
  let companyAdminAToken;
  let companyAdminBToken;
  let readOnlyUserAToken;

  let superAdminUser;
  let companyAdminAUser;
  let companyAdminBUser;
  let companyAStaffUser;

  let companyA;
  let companyB;
  let branchA;
  let branchB;

  let roleCustomA;
  let roleCustomB;
  let limitedRoleA;
  let companyAdminRole;

  before(async () => {
    const uri = getTestDbUri();
    await connectDB(uri);
    await ensureDefaultRoles();

    // Reset SystemSettings to clean defaults for deterministic test
    await SystemSettings.deleteMany({ configKey: 'global' });

    const superAdminRole = await Role.findOne({ key: 'super_admin' });
    companyAdminRole = await Role.findOne({ key: 'company_admin' });
    const viewerRole = await Role.findOne({ key: 'viewer' });

    const ts = Date.now();
    companyA = await Company.create({
      name: `Alpha Corp ${ts}`,
      mailingName: `Alpha Corp ${ts}`,
      country: 'India',
      state: 'Maharashtra',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    companyB = await Company.create({
      name: `Beta Corp ${ts}`,
      mailingName: `Beta Corp ${ts}`,
      country: 'India',
      state: 'Karnataka',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      status: 'active',
    });

    branchA = await Branch.create({
      name: 'Alpha HQ',
      code: `ALQ${ts % 1000}`,
      company: companyA._id,
      status: 'active',
      isPrimary: true,
    });

    branchB = await Branch.create({
      name: 'Beta HQ',
      code: `BTQ${ts % 1000}`,
      company: companyB._id,
      status: 'active',
      isPrimary: true,
    });

    await seedCompanyPredefinedGroups(companyA._id);
    await seedCompanyPredefinedLedgers(companyA._id);

    superAdminUser = await User.create({
      name: 'Super Admin Test',
      email: `superadmin_${ts}@test.local`,
      passwordHash: 'SuperAdmin@123',
      roles: [superAdminRole._id],
      status: 'active',
    });

    companyAdminAUser = await User.create({
      name: 'Company Admin Alpha',
      email: `adminA_${ts}@test.local`,
      passwordHash: 'CompanyAdmin@123',
      roles: [companyAdminRole._id],
      assignedCompanies: [companyA._id],
      assignedBranches: [branchA._id],
      allBranchesAccess: true,
      status: 'active',
    });

    companyAdminBUser = await User.create({
      name: 'Company Admin Beta',
      email: `adminB_${ts}@test.local`,
      passwordHash: 'CompanyAdmin@123',
      roles: [companyAdminRole._id],
      assignedCompanies: [companyB._id],
      assignedBranches: [branchB._id],
      allBranchesAccess: true,
      status: 'active',
    });

    limitedRoleA = await Role.create({
      name: `Limited Viewer Plus ${ts}`,
      key: `c_${companyA._id.toString().slice(-6)}_limited_${ts}`,
      description: 'Has ledgers.read and inventory_management.read only',
      permissions: ['companies.read', 'ledgers.read', 'inventory_management.read'],
      isSystem: false,
      company: companyA._id,
      status: 'active',
    });

    companyAStaffUser = await User.create({
      name: 'Alpha Staff',
      email: `staffA_${ts}@test.local`,
      passwordHash: 'StaffUser@123',
      roles: [limitedRoleA._id || viewerRole._id],
      assignedCompanies: [companyA._id],
      assignedBranches: [branchA._id],
      allBranchesAccess: false,
      status: 'active',
    });

    superAdminToken = generateToken(superAdminUser);
    companyAdminAToken = generateToken(companyAdminAUser);
    companyAdminBToken = generateToken(companyAdminBUser);
    readOnlyUserAToken = generateToken(companyAStaffUser);
  });

  after(async () => {
    await SystemSettings.deleteMany({ configKey: 'global' });
    await User.deleteMany({ email: /@test\.local$/i });
    await Role.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await Branch.deleteMany({ _id: { $in: [branchA._id, branchB._id] } });
    await Ledger.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await AccountingGroup.deleteMany({ company: { $in: [companyA._id, companyB._id] } });
    await Company.deleteMany({ _id: { $in: [companyA._id, companyB._id] } });
    await disconnectDB();
  });

  test('1. Super Admin role template excludes company create/archive/groups/system_settings for Company Admin', () => {
    assert.ok(!companyAdminRole.permissions.includes('companies.create'));
    assert.ok(!companyAdminRole.permissions.includes('companies.archive'));
    assert.ok(!companyAdminRole.permissions.includes('groups.manage'));
    assert.ok(!companyAdminRole.permissions.includes('system_settings.read'));
    assert.ok(companyAdminRole.permissions.includes('users.create'));
    assert.ok(companyAdminRole.permissions.includes('roles.create'));
  });

  test('2. Company Admin CANNOT create or archive companies, while Super Admin CAN', async () => {
    const denyCreate = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Rogue Company',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(denyCreate.status, 403);

    const denyArchive = await request(app)
      .patch(`/api/companies/${companyA._id}/status`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ status: 'archived' });
    assert.equal(denyArchive.status, 403);

    // Company Admin CAN read and update own assigned company, NOT Company B
    const ownGet = await request(app)
      .get(`/api/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(ownGet.status, 200);

    const otherGet = await request(app)
      .get(`/api/companies/${companyB._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(otherGet.status, 403);
  });

  test('3. Company A and Company B Admins can create custom roles with identical names, completely isolated', async () => {
    const resA = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString())
      .send({
        name: 'Billing Officer',
        description: 'Handles invoicing in Alpha',
        permissions: ['companies.read', 'ledgers.read', 'vouchers.read', 'vouchers.create'],
      });
    assert.equal(resA.status, 201);
    roleCustomA = resA.body.data.role;
    assert.equal(String(roleCustomA.company?._id || roleCustomA.company), companyA._id.toString());

    const resB = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminBToken}`)
      .set('X-Company-Id', companyB._id.toString())
      .send({
        name: 'Billing Officer',
        description: 'Handles invoicing in Beta',
        permissions: ['companies.read', 'ledgers.read', 'vouchers.read'],
      });
    assert.equal(resB.status, 201);
    roleCustomB = resB.body.data.role;
    assert.equal(String(roleCustomB.company?._id || roleCustomB.company), companyB._id.toString());
    assert.notEqual(roleCustomA.key, roleCustomB.key);

    // List roles for Company A: NEVER sees Company B role or super_admin role
    const listA = await request(app)
      .get('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString());
    assert.equal(listA.status, 200);
    const listAIds = listA.body.data.roles.map((r) => r._id);
    const listAKeys = listA.body.data.roles.map((r) => r.key);
    assert.ok(listAIds.includes(roleCustomA._id));
    assert.ok(!listAIds.includes(roleCustomB._id));
    assert.ok(!listAKeys.includes('super_admin'));
  });

  test('4. Cross-company role get, edit, clone, status toggle, assign, and delete are blocked with 403', async () => {
    const getB = await request(app)
      .get(`/api/roles/${roleCustomB._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(getB.status, 403);

    const patchB = await request(app)
      .patch(`/api/roles/${roleCustomB._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ name: 'Hacked Role' });
    assert.equal(patchB.status, 403);

    const cloneB = await request(app)
      .post(`/api/roles/${roleCustomB._id}/duplicate`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ name: 'Stolen Clone' });
    assert.equal(cloneB.status, 403);

    const deleteB = await request(app)
      .delete(`/api/roles/${roleCustomB._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(deleteB.status, 403);

    // Also Company Admin CANNOT edit or delete system template role
    const editSys = await request(app)
      .patch(`/api/roles/${companyAdminRole._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ description: 'Tampered system role' });
    assert.equal(editSys.status, 403);
  });

  test('5. Privilege escalation & Super Admin permission grants are rejected with 403', async () => {
    const escalateRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Sneaky Super Role',
        permissions: ['companies.create', 'system_settings.update'],
      });
    assert.equal(escalateRes.status, 403);

    const superRoleDoc = await Role.findOne({ key: 'super_admin' });
    const assignSuperRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Attempted Super User',
        email: `attempt_${Date.now()}@test.local`,
        password: 'Password@123',
        roles: [superRoleDoc._id],
        assignedCompanies: [companyA._id],
      });
    assert.equal(assignSuperRes.status, 403);
  });

  test('6. Company-isolated User directory, creation, password reset & cross-company user blocks', async () => {
    // Company Admin A lists users -> cannot see Super Admin or Company Admin Beta
    const listUsersA = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(listUsersA.status, 200);
    const returnedIds = listUsersA.body.data.users.map((u) => u._id);
    assert.ok(returnedIds.includes(companyAStaffUser._id.toString()));
    assert.ok(!returnedIds.includes(superAdminUser._id.toString()));
    assert.ok(!returnedIds.includes(companyAdminBUser._id.toString()));

    // Cross-company user creation blocked
    const crossCompCreate = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Cross Company User',
        email: `cross_${Date.now()}@test.local`,
        password: 'Password@123',
        roles: [roleCustomA._id],
        assignedCompanies: [companyB._id],
      });
    assert.equal(crossCompCreate.status, 403);

    // Cross-company role assignment blocked even inside Company A
    const crossRoleCreate = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Bad Role User',
        email: `badrole_${Date.now()}@test.local`,
        password: 'Password@123',
        roles: [roleCustomB._id],
        assignedCompanies: [companyA._id],
      });
    assert.equal(crossRoleCreate.status, 403);

    // Cross-company branch assignment blocked
    const crossBranchCreate = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Bad Branch User',
        email: `badbranch_${Date.now()}@test.local`,
        password: 'Password@123',
        roles: [roleCustomA._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchB._id],
      });
    assert.equal(crossBranchCreate.status, 403);

    // Non-Super Admin cannot inspect, modify, disable, or reset Super Admin password
    const resetSuper = await request(app)
      .patch(`/api/users/${superAdminUser._id}/reset-password`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ newPassword: 'HackedPassword@123' });
    assert.equal(resetSuper.status, 403);

    // Company Admin A creates user cleanly within Company A
    const newEmail = `valid_alpha_${Date.now()}@test.local`;
    const validCreate = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Valid Alpha Accountant',
        email: newEmail,
        password: 'Password@123',
        roles: [roleCustomA._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA._id],
        defaultBranch: branchA._id,
      });
    assert.equal(validCreate.status, 201);
    const createdUserId = validCreate.body.data.user._id;

    // Reset password within Company A
    const resetRes = await request(app)
      .patch(`/api/users/${createdUserId}/reset-password`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ newPassword: 'NewPassword@456' });
    assert.equal(resetRes.status, 200);

    // Login works with updated password
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: newEmail, password: 'NewPassword@456' });
    assert.equal(loginRes.status, 200);
    assert.ok(loginRes.body.data.token);
  });

  test('7. Super Admin configures Branding, Theme, Layout, CRM & Company Module Ceilings', async () => {
    // Company Admin blocked from System Settings
    const denySettings = await request(app)
      .get('/api/system-settings')
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(denySettings.status, 403);

    // Super Admin updates branding, theme, layout, crm
    const patchRes = await request(app)
      .patch('/api/system-settings')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        branding: { erpName: 'ACME', erpSubtitle: 'Enterprise Cloud' },
        theme: { mode: 'dark', primaryColor: '#10b981', sidebarColor: '#020617' },
        layout: { sidebarStyle: 'compact', density: 'compact' },
        crmConfig: { enabled: true, defaultPipelineName: 'B2B Enterprise', defaultLeadStages: ['Lead', 'Won'] },
      });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.settings.branding.erpName, 'ACME');
    assert.equal(patchRes.body.data.settings.theme.mode, 'dark');

    // Public bootstrap exposes branding/theme/layout cleanly without secrets
    const bootRes = await request(app).get('/api/system-settings/bootstrap');
    assert.equal(bootRes.status, 200);
    assert.equal(bootRes.body.data.branding.erpName, 'ACME');
    assert.equal(bootRes.body.data.theme.mode, 'dark');
    assert.equal(bootRes.body.data.security, undefined);

    // Super Admin configures Company A enabledModules & permissionCeilings
    const compPolicyRes = await request(app)
      .patch(`/api/system-settings/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        enabledModules: ['financial_accounting', 'inventory_management'],
        permissionCeilings: [
          'companies.read',
          'ledgers.read',
          'vouchers.read',
          'roles.read',
          'roles.create',
          'inventory_management.read',
        ],
      });
    assert.equal(compPolicyRes.status, 200);

    // Company A staff user checks effective navigation moduleAccess (sees financial_accounting & inventory_management, NOT purchasing)
    const ctxRes = await request(app)
      .get(`/api/system-settings/context?companyId=${companyA._id}`)
      .set('Authorization', `Bearer ${readOnlyUserAToken}`);
    assert.equal(ctxRes.status, 200);
    assert.equal(ctxRes.body.data.moduleAccess.financial_accounting.visible, true);
    assert.equal(ctxRes.body.data.moduleAccess.inventory_management.visible, true);
    assert.equal(ctxRes.body.data.moduleAccess.purchasing.visible, false);

    // Company Admin A tries to grant 'purchasing.read' (module disabled) or 'vouchers.delete' (exceeds ceiling) -> blocked 403!
    const ceilingViolation = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString())
      .send({
        name: 'Beyond Ceiling Role',
        permissions: ['ledgers.read', 'vouchers.delete'],
      });
    assert.equal(ceilingViolation.status, 403);

    const disabledModuleViolation = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString())
      .send({
        name: 'Disabled Purchasing Role',
        permissions: ['ledgers.read', 'purchasing.read'],
      });
    assert.equal(disabledModuleViolation.status, 403);

    // Reset Company A policy to unrestricted defaults so Financial Accounting works seamlessly
    await request(app)
      .patch(`/api/system-settings/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ enabledModules: null, permissionCeilings: null });
  });

  test('8. Existing Financial Accounting routes remain intact for authorized Company A user', async () => {
    const ledgerRes = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString());
    assert.equal(ledgerRes.status, 200);
    assert.ok(Array.isArray(ledgerRes.body.data.ledgers));
    assert.ok(ledgerRes.body.data.ledgers.length > 0);
  });

  test('9. High-Level ERP Module Registry returns only the 11 main ERP modules (no individual accounting submodule clutter)', async () => {
    const regRes = await request(app)
      .get(`/api/roles/permissions-registry?companyId=${companyA._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString());
    assert.equal(regRes.status, 200);
    const hl = regRes.body.data.highLevelModules;
    assert.ok(Array.isArray(hl));
    const ids = hl.map((m) => m.id);
    assert.equal(ids.length, 11);
    assert.ok(ids.includes('financial_accounting'));
    assert.ok(ids.includes('inventory_management'));
    assert.ok(ids.includes('purchasing'));
    assert.ok(ids.includes('sales_distribution'));
    assert.ok(ids.includes('production_management'));
    assert.ok(ids.includes('hr_payroll'));
    assert.ok(ids.includes('mis_reports_group'));
    assert.ok(ids.includes('crm'));
    assert.ok(ids.includes('company_branch_management'));
    assert.ok(ids.includes('users'));
    assert.ok(ids.includes('roles'));
    // Ensure granular accounting submodules are NOT emitted as separate top-level rows in highLevelModules
    assert.ok(!ids.includes('accounting_groups'));
    assert.ok(!ids.includes('ledgers'));
    assert.ok(!ids.includes('voucher_types'));
    assert.ok(!ids.includes('cost_centres'));
  });

  test('10. High-Level Access Modes (Read Only, Custom, Full, No Access) enforce real API access & respect ceilings', async () => {
    // 10a. Create role with Financial Accounting = read_only, Sales = custom (view + approve), Inventory = full, Purchasing = no_access
    const roleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString())
      .send({
        name: `Module Mode Role ${Date.now()}`,
        moduleAssignments: [
          { moduleId: 'financial_accounting', mode: 'read_only' },
          { moduleId: 'inventory_management', mode: 'full' },
          { moduleId: 'sales_distribution', mode: 'custom', actions: ['view', 'approve'] },
          { moduleId: 'purchasing', mode: 'no_access' },
        ],
      });
    assert.equal(roleRes.status, 201);
    const createdRole = roleRes.body.data.role;
    assert.ok(createdRole.permissions.includes('ledgers.read'));
    assert.ok(createdRole.permissions.includes('reports.read'));
    assert.ok(!createdRole.permissions.includes('ledgers.create'));
    assert.ok(!createdRole.permissions.includes('vouchers.create'));
    assert.ok(createdRole.permissions.includes('inventory_management.create'));
    assert.ok(createdRole.permissions.includes('sales_distribution.read'));
    assert.ok(createdRole.permissions.includes('sales_distribution.approve'));
    assert.ok(!createdRole.permissions.includes('sales_distribution.create'));
    assert.ok(!createdRole.permissions.includes('purchasing.read'));

    const ts = Date.now();
    const roUserRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Read Only Fin User',
        email: `rofin_${ts}@test.local`,
        password: 'Password@123',
        roles: [createdRole._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA._id],
      });
    assert.equal(roUserRes.status, 201);
    const roToken = generateToken(roUserRes.body.data.user);

    // Read Only user CAN read Ledgers & Accounting Groups, CANNOT create a Ledger (403)
    const canReadLedgers = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${roToken}`)
      .set('X-Company-Id', companyA._id.toString());
    assert.equal(canReadLedgers.status, 200);

    const cannotCreateLedger = await request(app)
      .post(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${roToken}`)
      .set('X-Company-Id', companyA._id.toString())
      .send({ name: 'Blocked Ledger' });
    assert.equal(cannotCreateLedger.status, 403);

    // 10b. Create role with Financial Accounting = no_access (only Inventory Read) -> blocked from Ledgers GET (403)
    const noAccRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString())
      .send({
        name: `Inventory Only Role ${ts}`,
        moduleAssignments: [
          { moduleId: 'financial_accounting', mode: 'no_access' },
          { moduleId: 'inventory_management', mode: 'read_only' },
        ],
      });
    assert.equal(noAccRoleRes.status, 201);

    const invUserRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: 'Inventory Only User',
        email: `invonly_${ts}@test.local`,
        password: 'Password@123',
        roles: [noAccRoleRes.body.data.role._id],
        assignedCompanies: [companyA._id],
        assignedBranches: [branchA._id],
      });
    assert.equal(invUserRes.status, 201);
    const invToken = generateToken(invUserRes.body.data.user);

    const blockedFin = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${invToken}`)
      .set('X-Company-Id', companyA._id.toString());
    assert.equal(blockedFin.status, 403);
  });

  test('11. Controlled Company Editing: Blocked for Company Admin/unauthenticated; audited Super Admin edit preserves ID & records', async () => {
    // 11a. Unauthenticated PATCH denied
    const unauthPatch = await request(app)
      .patch(`/api/companies/${companyA._id}`)
      .send({ name: 'Hacked Company' });
    assert.equal(unauthPatch.status, 401);

    // 11b. Company Admin A CANNOT edit even their own assigned company (PATCH or PUT)
    const adminAPatch = await request(app)
      .patch(`/api/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ name: 'Edited By Company Admin' });
    assert.equal(adminAPatch.status, 403);

    const adminAPut = await request(app)
      .put(`/api/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({ city: 'Pune' });
    assert.equal(adminAPut.status, 403);

    // 11c. Company Admin CANNOT grant companies.update in custom roles
    const compUpdateRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .send({
        name: `Company Editor Attempt ${Date.now()}`,
        permissions: ['companies.read', 'companies.update'],
      });
    assert.equal(compUpdateRoleRes.status, 403);

    // 11d. Non-Super-Admin getCompany returns read-only details WITHOUT admin auditLogs
    const adminAGet = await request(app)
      .get(`/api/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${companyAdminAToken}`);
    assert.equal(adminAGet.status, 200);
    assert.equal(adminAGet.body.data.company.auditLogs, undefined);

    // 11e. Super Admin CAN edit existing company record, preserving ID, with AuditLog diff
    const newDisplayName = `${companyA.name} Updated`;
    const superPatch = await request(app)
      .patch(`/api/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: newDisplayName,
        legalName: 'Alpha Legal Entity Pvt Ltd',
        address: 'Plot 42, Bandra Kurla Complex',
        city: 'Mumbai',
        phone: '022-40001234',
        gstRegistrationType: 'Regular',
        pan: 'ABCDE1234F',
        gstin: '27ABCDE1234F1Z5',
      });
    assert.equal(superPatch.status, 200);
    assert.equal(superPatch.body.data.company._id.toString(), companyA._id.toString());
    assert.equal(superPatch.body.data.company.name, newDisplayName);
    assert.equal(superPatch.body.data.company.city, 'Mumbai');
    assert.equal(superPatch.body.data.company.gstin, '27ABCDE1234F1Z5');

    // Verify Super Admin getCompany returns recorded COMPANY_UPDATED audit log with field changes
    const superGet = await request(app)
      .get(`/api/companies/${companyA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(superGet.status, 200);
    assert.ok(Array.isArray(superGet.body.data.company.auditLogs));
    assert.ok(superGet.body.data.company.auditLogs.length >= 1);
    const latestAudit = superGet.body.data.company.auditLogs[0];
    assert.equal(latestAudit.action, 'COMPANY_UPDATED');
    assert.ok(
      latestAudit.details.changes.some((c) => c.field === 'city' && c.newValue === 'Mumbai')
    );

    // Existing Financial Accounting & Branch relationships remain completely intact after edit
    const ledgersAfterEdit = await request(app)
      .get(`/api/companies/${companyA._id}/ledgers`)
      .set('Authorization', `Bearer ${companyAdminAToken}`)
      .set('X-Company-Id', companyA._id.toString());
    assert.equal(ledgersAfterEdit.status, 200);
    assert.ok(ledgersAfterEdit.body.data.ledgers.length > 0);
  });
});
