import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import {
  ERP_MODULES,
  HATCHERY_MODULE_IDS,
  HATCHERY_ALL_PERMISSIONS,
  SUPER_ADMIN_PLATFORM_PERMISSIONS,
} from '../src/config/modulesRegistry.js';

function buildIsolatedTestDbUri() {
  const baseUri = process.env.MONGODB_URI_TEST || env.mongodbUri;
  return baseUri.replace(/\/([^/?]+)(\?|$)/, '/accouting_erp_hatchery_test$2');
}

describe('Hatchery Module Foundation & Branch-Level RBAC', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let anuppurBranchId;
  let jamaniBranchId;
  let otherCompanyBranchId;

  let hatcheryManagerRole;
  let hatcheryManagerToken;
  let accountantToken;
  let breederSupervisorToken;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(buildIsolatedTestDbUri());
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    const superAdmin = await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    assert.ok(superAdmin?._id);

    const saLogin = await request(app).post('/api/auth/login').send({
      email: 'Admin@fids.local',
      password: 'superadmin',
    });
    assert.equal(saLogin.status, 200);
    superAdminToken = saLogin.body.data.token;

    const compA = await Company.create({
      name: 'MP Agro & Poultry Feeds Pvt. Ltd. (Test)',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Anuppur',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });
    companyAId = compA._id.toString();

    const compB = await Company.create({
      name: 'External Poultry Co B (Test)',
      country: 'India',
      state: 'Maharashtra',
      city: 'Pune',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });
    companyBId = compB._id.toString();

    const anuppurBranch = await Branch.create({
      company: companyAId,
      name: 'Anuppur Hatchery Branch',
      code: 'ANU-001',
      status: 'active',
    });
    anuppurBranchId = anuppurBranch._id.toString();

    const jamaniBranch = await Branch.create({
      company: companyAId,
      name: 'Jamani Breeder Unit',
      code: 'JAM-001',
      status: 'active',
    });
    jamaniBranchId = jamaniBranch._id.toString();

    const otherBranch = await Branch.create({
      company: companyBId,
      name: 'Pune Unit',
      code: 'PUN-001',
      status: 'active',
    });
    otherCompanyBranchId = otherBranch._id.toString();

    const suffix = companyAId.slice(-6).toLowerCase();
    hatcheryManagerRole = await Role.create({
      name: 'Hatchery Manager',
      key: `c_${suffix}_hatchery_manager`,
      code: 'HATCHERY_MANAGER',
      department: 'Hatchery Operations',
      permissions: [...HATCHERY_ALL_PERMISSIONS],
      schemaVersion: 2,
      isSystem: false,
      status: 'active',
      company: companyAId,
    });

    const accountantRole = await Role.create({
      name: 'Accountant',
      key: `c_${suffix}_accountant`,
      code: 'ACCOUNTANT',
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
      schemaVersion: 2,
      isSystem: false,
      status: 'active',
      company: companyAId,
    });

    const breederSupRole = await Role.create({
      name: 'Supervisor',
      key: `c_${suffix}_supervisor`,
      code: 'SUPERVISOR',
      permissions: ['breeder_masters.read', 'breeder_sheds.read'],
      schemaVersion: 2,
      isSystem: false,
      status: 'active',
      company: companyAId,
    });

    await User.create({
      name: 'Anuppur Hatchery Manager',
      email: 'hatchery.anuppur@mpwpcl.local',
      passwordHash: 'Hatchery@123',
      employeeCode: 'HAT-MGR-001',
      department: 'Hatchery Operations',
      dataAccessScope: 'own_branch',
      roles: [hatcheryManagerRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [anuppurBranchId],
      defaultBranch: anuppurBranchId,
      allBranchesAccess: false,
      status: 'active',
    });

    await User.create({
      name: 'Anuppur Accountant',
      email: 'accountant.anuppur@mpwpcl.local',
      passwordHash: 'Account@123',
      roles: [accountantRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [anuppurBranchId],
      defaultBranch: anuppurBranchId,
      allBranchesAccess: false,
      status: 'active',
    });

    await User.create({
      name: 'Jamani Breeder Supervisor',
      email: 'supervisor.jamani@mpwpcl.local',
      passwordHash: 'Breeder@123',
      roles: [breederSupRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [jamaniBranchId],
      defaultBranch: jamaniBranchId,
      allBranchesAccess: false,
      status: 'active',
    });

    const hmLogin = await request(app).post('/api/auth/login').send({
      email: 'hatchery.anuppur@mpwpcl.local',
      password: 'Hatchery@123',
    });
    assert.equal(hmLogin.status, 200);
    hatcheryManagerToken = hmLogin.body.data.token;

    const accLogin = await request(app).post('/api/auth/login').send({
      email: 'accountant.anuppur@mpwpcl.local',
      password: 'Account@123',
    });
    assert.equal(accLogin.status, 200);
    accountantToken = accLogin.body.data.token;

    const supLogin = await request(app).post('/api/auth/login').send({
      email: 'supervisor.jamani@mpwpcl.local',
      password: 'Breeder@123',
    });
    assert.equal(supLogin.status, 200);
    breederSupervisorToken = supLogin.body.data.token;
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await disconnectDB();
    }
  });

  test('1. Hatchery module & permissions are registered in modulesRegistry and permissions-registry API', async () => {
    for (const modId of HATCHERY_MODULE_IDS) {
      assert.ok(
        ERP_MODULES.some((m) => m.id === modId),
        `Expected ${modId} in ERP_MODULES`
      );
    }

    const regRes = await request(app)
      .get('/api/roles/permissions-registry')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(regRes.status, 200);
    assert.ok(regRes.body.data.highLevelModules.some((m) => m.id === 'hatchery'));
    assert.ok(regRes.body.data.moduleTree.some((m) => m.id === 'hatchery'));
  });

  test('2. Super Admin preserves strict platform RBAC while gaining Hatchery access', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(meRes.status, 200);
    const me = meRes.body.data.user;

    assert.equal(me.isSuperAdmin, true);
    assert.deepEqual([...me.permissions].sort(), [...SUPER_ADMIN_PLATFORM_PERMISSIONS].sort());
    assert.equal(me.moduleAccess.system_settings.visible, true);
    assert.equal(me.moduleAccess.hatchery.visible, true);
    assert.equal(me.moduleAccess.financial_accounting.visible, false);
    assert.equal(me.moduleAccess.inventory_management.visible, false);

    const ctxRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(ctxRes.status, 200);
    assert.equal(ctxRes.body.data.accessControl.isSuperAdmin, true);
  });

  test('3. Hatchery Manager role has ONLY Hatchery permissions and no unrelated ERP permissions', async () => {
    assert.ok(hatcheryManagerRole.permissions.length > 0);
    assert.ok(
      hatcheryManagerRole.permissions.every((p) => p.startsWith('hatchery')),
      'Hatchery Manager must only hold hatchery* permissions'
    );

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(meRes.status, 200);
    const me = meRes.body.data.user;

    assert.equal(me.activeRoleContext, 'erp');
    assert.equal(me.canAccessAllBranches, false);
    assert.equal(me.moduleAccess.hatchery.visible, true);
    assert.equal(me.moduleAccess.financial_accounting.visible, false);
    assert.equal(me.moduleAccess.breeder.visible, false);
    assert.equal(me.moduleAccess.system_settings.visible, false);
    assert.equal(me.permissions.includes('ledgers.read'), false);
    assert.equal(me.permissions.includes('vouchers.read'), false);
    assert.equal(me.permissions.includes('breeder_masters.read'), false);
    assert.equal(me.permissions.includes('users.read'), false);
  });

  test('4. Hatchery Manager sees only assigned company and assigned Anuppur branch in selectors', async () => {
    const compRes = await request(app)
      .get('/api/companies')
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(compRes.status, 200);
    assert.equal(compRes.body.data.companies.length, 1);
    assert.equal(compRes.body.data.companies[0]._id, companyAId);

    const brRes = await request(app)
      .get(`/api/companies/${companyAId}/branches`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(brRes.status, 200);
    assert.equal(brRes.body.data.canAccessAll, false);
    assert.equal(brRes.body.data.branches.length, 1);
    assert.equal(brRes.body.data.branches[0]._id, anuppurBranchId);
  });

  test('5. Branch-level access strictly allows Anuppur and blocks Jamani, consolidated, and cross-company branches', async () => {
    // Allowed: Anuppur Hatchery Branch read context
    const okRead = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(okRead.status, 200);
    assert.equal(okRead.body.data.branchAccess.branchId, anuppurBranchId);
    assert.deepEqual(okRead.body.data.branchAccess.authorizedBranchIds, [anuppurBranchId]);

    // Allowed: Anuppur Hatchery Branch write scope check
    const okWrite = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/branch-access-check`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`)
      .send({ branchId: anuppurBranchId });
    assert.equal(okWrite.status, 200);
    assert.equal(okWrite.body.data.authorized, true);
    assert.equal(okWrite.body.data.branch._id, anuppurBranchId);

    // Blocked: Jamani Breeder Unit (unassigned branch) on read & write
    const jamaniRead = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context?branchId=${jamaniBranchId}`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(jamaniRead.status, 403);

    const jamaniWrite = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/branch-access-check`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`)
      .send({ branchId: jamaniBranchId });
    assert.equal(jamaniWrite.status, 403);

    // Blocked: Consolidated view on read & write
    const consolidatedRead = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context?branchId=consolidated`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(consolidatedRead.status, 403);

    const allWrite = await request(app)
      .post(`/api/companies/${companyAId}/hatchery/branch-access-check`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`)
      .send({ branchId: 'all' });
    assert.equal(allWrite.status, 400);

    // Blocked: Cross-company branch & cross-company URL
    const crossBranch = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context?branchId=${otherCompanyBranchId}`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(crossBranch.status, 400);

    const crossCompany = await request(app)
      .get(`/api/companies/${companyBId}/hatchery/context`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(crossCompany.status, 403);
  });

  test('6. Non-Hatchery roles are denied Hatchery access, and Hatchery Manager is denied Accounting/Breeder/Admin routes', async () => {
    const accHatchery = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accHatchery.status, 403);

    const supHatchery = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context?branchId=${jamaniBranchId}`)
      .set('Authorization', `Bearer ${breederSupervisorToken}`);
    assert.equal(supHatchery.status, 403);

    const hmLedgers = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(hmLedgers.status, 403);

    const hmBreeder = await request(app)
      .get(`/api/companies/${companyAId}/breeder/dashboard`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(hmBreeder.status, 403);

    const hmUsers = await request(app)
      .get('/api/users')
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(hmUsers.status, 403);
  });

  test('7. Disabling hatchery module in company enabledModules blocks Hatchery access with 403 MODULE_DISABLED', async () => {
    await Company.updateOne(
      { _id: companyAId },
      { $set: { enabledModules: ['financial_accounting', 'breeder'] } }
    );

    const disabledRes = await request(app)
      .get(`/api/companies/${companyAId}/hatchery/context?branchId=${anuppurBranchId}`)
      .set('Authorization', `Bearer ${hatcheryManagerToken}`);
    assert.equal(disabledRes.status, 403);
    assert.equal(disabledRes.body.error.code, 'MODULE_DISABLED');

    await Company.updateOne({ _id: companyAId }, { $set: { enabledModules: null } });
  });
});
