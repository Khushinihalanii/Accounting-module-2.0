import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Group from '../src/models/Group.js';
import Branch from '../src/models/Branch.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import VoucherType from '../src/models/VoucherType.js';
import { generateToken } from '../src/utils/token.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { SUPER_ADMIN_PLATFORM_PERMISSIONS } from '../src/config/modulesRegistry.js';

function getTestDbUri() {
  if (process.env.MONGODB_URI_TEST) return process.env.MONGODB_URI_TEST;
  if (env.mongodbUri) {
    return env.mongodbUri.replace(/\/[^/?]+(\?|$)/, '/fids_accounting_erp_test$1');
  }
  return 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';
}

describe('RBAC Two-Role Architecture Redesign — Strict Security & Isolation Suite', () => {
  let superAdminUser;
  let superAdminToken;

  let companyAlphaId;
  let companyAlphaAdminRoleId;
  let companyAlphaAdminUserId;
  let companyAlphaAdminToken;

  let companyBetaId;
  let companyBetaAdminRoleId;
  let companyBetaAdminUserId;
  let companyBetaAdminToken;

  let groupId;
  let alphaBranchId;
  let alphaBranch2Id;
  let alphaCustomRoleId;
  let betaCustomRoleId;
  let alphaBranchRoleId;
  let alphaAccountantUserId;
  let alphaAccountantToken;
  let betaAccountantUserId;
  let betaAccountantToken;
  let alphaBranchUserId;
  let alphaBranchUserToken;

  const ts = Date.now();

  before(async () => {
    await connectDB(getTestDbUri());
    // Clear legacy global test system roles (accountant, viewer, company_admin) in test DB if leftover
    await Role.deleteMany({ company: null, isSystem: true, key: { $ne: 'super_admin' } });
    await ensureDefaultRoles();

    superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdminUser) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Platform Super Admin',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    } else {
      const saRole = await Role.findOne({ key: 'super_admin' });
      superAdminUser.roles = [saRole._id];
      superAdminUser.assignedCompanies = [];
      await superAdminUser.save();
      superAdminUser = await User.findById(superAdminUser._id).populate('roles');
    }
    superAdminToken = generateToken(superAdminUser);
  });

  after(async () => {
    const userIds = [
      companyAlphaAdminUserId,
      companyBetaAdminUserId,
      alphaAccountantUserId,
      betaAccountantUserId,
      alphaBranchUserId,
    ].filter(Boolean);
    const roleIds = [
      companyAlphaAdminRoleId,
      companyBetaAdminRoleId,
      alphaCustomRoleId,
      betaCustomRoleId,
      alphaBranchRoleId,
    ].filter(Boolean);
    const branchIds = [alphaBranchId, alphaBranch2Id].filter(Boolean);
    const compIds = [companyAlphaId, companyBetaId].filter(Boolean);

    await Promise.all([
      userIds.length ? User.deleteMany({ _id: { $in: userIds } }) : Promise.resolve(),
      roleIds.length ? Role.deleteMany({ _id: { $in: roleIds } }) : Promise.resolve(),
      branchIds.length ? Branch.deleteMany({ _id: { $in: branchIds } }) : Promise.resolve(),
      groupId ? Group.deleteOne({ _id: groupId }) : Promise.resolve(),
      compIds.length ? Company.deleteMany({ _id: { $in: compIds } }) : Promise.resolve(),
    ]).catch(() => {});

    await disconnectDB();
  });

  test('1. Bootstrap exposes strictly Super Admin as global fixed system role (no Accountant/Viewer templates or Developer role)', async () => {
    const globalSystemRoles = await Role.find({ company: null, isSystem: true }).lean();
    assert.equal(globalSystemRoles.length, 1);
    assert.equal(globalSystemRoles[0].key, 'super_admin');

    const devRoles = await Role.find({ key: /developer/i }).lean();
    assert.equal(devRoles.length, 0);

    const tplRes = await request(app)
      .get('/api/roles/templates')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(tplRes.status, 200);
    assert.deepEqual(tplRes.body.data.templates, []);
  });

  test('2. Super Admin /auth/me & /system-settings/context reflect strictly platform permissions and hide operational modules', async () => {
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(meRes.status, 200);

    const me = meRes.body.data.user;
    assert.equal(me.isSuperAdmin, true);
    assert.equal(me.isCompanyAdmin, false);
    assert.deepEqual(
      [...me.permissions].sort(),
      [...SUPER_ADMIN_PLATFORM_PERMISSIONS].sort()
    );
    assert.equal(me.permissions.includes('ledgers.read'), false);
    assert.equal(me.permissions.includes('vouchers.create'), false);
    assert.equal(me.permissions.includes('reports.read'), false);
    assert.equal(me.permissions.includes('branches.manage'), false);

    assert.equal(me.moduleAccess.system_settings.visible, true);
    assert.equal(me.moduleAccess.crm.visible, false);
    assert.equal(me.moduleAccess.breeder.visible, false);
    assert.equal(me.moduleAccess.hatchery.visible, false);
    assert.equal(me.moduleAccess.financial_accounting.visible, false);
    assert.equal(me.moduleAccess.inventory_management.visible, false);
    assert.equal(me.moduleAccess.purchasing.visible, false);
    assert.equal(me.moduleAccess.sales_distribution.visible, false);
  });

  test('3. Super Admin creates Company Alpha (auto-provisioning isolated Company Admin role & initial admin) and Company Beta + Group & System Settings', async () => {
    const grpRes = await request(app)
      .post('/api/groups')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: `RBAC Test Holdings ${ts}` });
    assert.equal(grpRes.status, 201);
    groupId = grpRes.body.data.group._id;

    // Company Alpha with inline initialAdmin
    const alphaRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `RBAC Alpha Pvt Ltd ${ts}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        group: groupId,
        initialAdmin: {
          name: 'Alpha Admin User',
          email: `alpha_admin_${ts}@fids.local`,
          password: 'Password123!',
        },
      });
    assert.equal(alphaRes.status, 201);
    companyAlphaId = alphaRes.body.data.company._id;
    companyAlphaAdminRoleId = alphaRes.body.data.companyAdminRole._id;
    companyAlphaAdminUserId = alphaRes.body.data.initialAdminUser._id;

    assert.equal(alphaRes.body.data.companyAdminRole.isSystem, true);
    assert.equal(alphaRes.body.data.companyAdminRole.company.toString(), companyAlphaId);
    assert.equal(alphaRes.body.data.companyAdminRole.code, 'COMP_ADMIN');
    assert.equal(alphaRes.body.data.companyAdminRole.permissions.includes('crm.read'), false);
    assert.equal(alphaRes.body.data.companyAdminRole.permissions.includes('system_settings.read'), false);
    assert.equal(alphaRes.body.data.companyAdminRole.permissions.includes('ledgers.read'), true);

    await seedCompanyPredefinedVoucherTypes(companyAlphaId);

    // Company Beta without inline initialAdmin (assigned afterwards by Super Admin via /api/users)
    const betaRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `RBAC Beta Pvt Ltd ${ts}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(betaRes.status, 201);
    companyBetaId = betaRes.body.data.company._id;
    companyBetaAdminRoleId = betaRes.body.data.companyAdminRole._id;
    assert.notEqual(companyAlphaAdminRoleId.toString(), companyBetaAdminRoleId.toString());

    await seedCompanyPredefinedVoucherTypes(companyBetaId);

    // Cross-company Company Admin assignment blocked even for Super Admin
    const mismatchAssign = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bad Cross Admin',
        email: `bad_cross_${ts}@fids.local`,
        password: 'Password123!',
        roles: [companyAlphaAdminRoleId],
        assignedCompanies: [companyBetaId],
      });
    assert.equal(mismatchAssign.status, 403);

    // Valid initial Company Admin provisioning for Company Beta
    const betaUserRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Beta Admin User',
        email: `beta_admin_${ts}@fids.local`,
        password: 'Password123!',
        roles: [companyBetaAdminRoleId],
        assignedCompanies: [companyBetaId],
        allBranchesAccess: true,
      });
    assert.equal(betaUserRes.status, 201);
    companyBetaAdminUserId = betaUserRes.body.data.user._id;

    // Super Admin can configure global CRM & System Settings
    const ssGet = await request(app)
      .get('/api/system-settings')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(ssGet.status, 200);

    const ssPatch = await request(app)
      .patch('/api/system-settings')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ crmConfig: { enabled: true } });
    assert.equal(ssPatch.status, 200);

    const alphaUserDoc = await User.findById(companyAlphaAdminUserId).populate('roles');
    const betaUserDoc = await User.findById(companyBetaAdminUserId).populate('roles');
    companyAlphaAdminToken = generateToken(alphaUserDoc);
    companyBetaAdminToken = generateToken(betaUserDoc);
  });

  test('4. Super Admin is strictly BLOCKED (403) from all Financial Accounting, Voucher, Report, Invoice, and Branch operational APIs', async () => {
    const blockedEndpoints = [
      ['get', `/api/companies/${companyAlphaId}/ledgers`],
      ['post', `/api/companies/${companyAlphaId}/ledgers`],
      ['get', `/api/companies/${companyAlphaId}/accounting-groups`],
      ['get', `/api/companies/${companyAlphaId}/vouchers`],
      ['post', `/api/companies/${companyAlphaId}/vouchers`],
      ['get', `/api/companies/${companyAlphaId}/reports/balance-sheet`],
      ['get', `/api/companies/${companyAlphaId}/reports/profit-loss`],
      ['get', `/api/companies/${companyAlphaId}/reports/dashboard-summary`],
      ['get', `/api/companies/${companyAlphaId}/receivable-invoices`],
      ['get', `/api/companies/${companyAlphaId}/vendor-bills`],
      ['get', `/api/companies/${companyAlphaId}/branches`],
      ['post', `/api/companies/${companyAlphaId}/branches`],
      ['get', `/api/companies/${companyAlphaId}/last-entry`],
      ['get', '/api/transactions'],
      ['post', '/api/transactions'],
    ];

    for (const [method, url] of blockedEndpoints) {
      const res = await request(app)[method](url).set('Authorization', `Bearer ${superAdminToken}`).send({});
      assert.equal(
        res.status,
        403,
        `Expected 403 Forbidden for Super Admin on ${method.toUpperCase()} ${url}, got ${res.status}`
      );
    }
  });

  test('5. Company Admin has full operational access inside own company and is strictly BLOCKED from CRM, System Settings, Company CRUD, & other companies', async () => {
    // Company Alpha Admin creates branch, ledger, and voucher in Company Alpha
    const branchRes = await request(app)
      .post(`/api/companies/${companyAlphaId}/branches`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({ name: `Alpha HQ ${ts}`, code: `AHQ${String(ts).slice(-4)}`, isHeadOffice: true });
    assert.equal(branchRes.status, 201);
    alphaBranchId = branchRes.body.data.branch._id;

    const cashGroup = await AccountingGroup.findOne({ company: companyAlphaId, name: 'Cash-in-Hand' });
    const salesGroup = await AccountingGroup.findOne({ company: companyAlphaId, name: 'Sales Accounts' });
    assert.ok(cashGroup && salesGroup);

    const ledgerARes = await request(app)
      .post(`/api/companies/${companyAlphaId}/ledgers`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({ name: `Alpha Sales Cash ${ts}`, group: cashGroup._id, openingBalance: 10000, openingBalanceType: 'Dr' });
    assert.equal(ledgerARes.status, 201);

    const bsRes = await request(app)
      .get(`/api/companies/${companyAlphaId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`);
    assert.equal(bsRes.status, 200);

    // Company Admin CANNOT access platform System Settings, Company Creation, Groups Creation, or delete system role
    const forbiddenForCompAdmin = [
      ['get', '/api/system-settings'],
      ['patch', '/api/system-settings'],
      ['post', '/api/companies'],
      ['patch', `/api/companies/${companyAlphaId}`],
      ['post', '/api/groups'],
      ['delete', `/api/roles/${companyAlphaAdminRoleId}`],
      ['patch', `/api/roles/${companyAlphaAdminRoleId}`],
      // Cross-company access into Company Beta
      ['get', `/api/companies/${companyBetaId}/ledgers`],
      ['get', `/api/companies/${companyBetaId}/reports/balance-sheet`],
      ['post', `/api/companies/${companyBetaId}/branches`],
      ['get', `/api/roles?companyId=${companyBetaId}`],
      ['get', `/api/users?companyId=${companyBetaId}`],
    ];

    for (const [method, url] of forbiddenForCompAdmin) {
      const res = await request(app)[method](url).set('Authorization', `Bearer ${companyAlphaAdminToken}`).send({});
      assert.equal(
        res.status,
        403,
        `Expected 403 Forbidden for Alpha Admin on ${method.toUpperCase()} ${url}, got ${res.status}`
      );
    }

    // Cannot create custom role containing crm.* or system_settings.*
    const badCustomRole = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Sneaky CRM Role',
        company: companyAlphaId,
        permissions: ['ledgers.read', 'crm.read', 'system_settings.read'],
      });
    assert.equal(badCustomRole.status, 403);
  });

  test('6. Company A and Company B can create independent custom roles with the same name ("Accountant") and zero cross-company visibility', async () => {
    // Company Alpha creates custom "Accountant" with voucher creation
    const alphaRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Accountant',
        code: 'ACCT_OPS',
        company: companyAlphaId,
        permissions: ['companies.read', 'ledgers.read', 'vouchers.read', 'vouchers.create'],
        dataAccessScope: { type: 'all_branches' },
      });
    assert.equal(alphaRoleRes.status, 201);
    alphaCustomRoleId = alphaRoleRes.body.data.role._id;

    // Company Beta creates custom "Accountant" with reports.read only
    const betaRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyBetaAdminToken}`)
      .send({
        name: 'Accountant',
        code: 'ACCT_RO',
        company: companyBetaId,
        permissions: ['companies.read', 'reports.read'],
        dataAccessScope: { type: 'all_branches' },
      });
    assert.equal(betaRoleRes.status, 201);
    betaCustomRoleId = betaRoleRes.body.data.role._id;

    assert.notEqual(alphaCustomRoleId.toString(), betaCustomRoleId.toString());
    assert.notEqual(alphaRoleRes.body.data.role.key, betaRoleRes.body.data.role.key);

    // Company Alpha roles list contains ONLY Alpha's Company Admin + Alpha's Accountant (never Super Admin, never Beta roles)
    const alphaList = await request(app)
      .get('/api/roles')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`);
    assert.equal(alphaList.status, 200);
    const alphaRoleIds = alphaList.body.data.roles.map((r) => r._id.toString());
    assert.ok(alphaRoleIds.includes(companyAlphaAdminRoleId.toString()));
    assert.ok(alphaRoleIds.includes(alphaCustomRoleId.toString()));
    assert.equal(alphaRoleIds.includes(betaCustomRoleId.toString()), false);
    assert.equal(alphaList.body.data.roles.some((r) => r.key === 'super_admin'), false);

    // Create Accountant users inside each company cleanly
    const alphaU = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Alpha Accountant',
        email: `alpha_acct_${ts}@fids.local`,
        password: 'Password123!',
        roles: [alphaCustomRoleId],
        assignedCompanies: [companyAlphaId],
        allBranchesAccess: true,
      });
    assert.equal(alphaU.status, 201);
    alphaAccountantUserId = alphaU.body.data.user._id;

    const betaU = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyBetaAdminToken}`)
      .send({
        name: 'Beta Accountant',
        email: `beta_acct_${ts}@fids.local`,
        password: 'Password123!',
        roles: [betaCustomRoleId],
        assignedCompanies: [companyBetaId],
        allBranchesAccess: true,
      });
    assert.equal(betaU.status, 201);
    betaAccountantUserId = betaU.body.data.user._id;

    alphaAccountantToken = generateToken(await User.findById(alphaAccountantUserId).populate('roles'));
    betaAccountantToken = generateToken(await User.findById(betaAccountantUserId).populate('roles'));

    // Alpha Accountant can read Alpha ledgers, blocked on Beta ledgers & blocked on Alpha system roles creation
    const aRead = await request(app)
      .get(`/api/companies/${companyAlphaId}/ledgers`)
      .set('Authorization', `Bearer ${alphaAccountantToken}`);
    assert.equal(aRead.status, 200);

    const aCross = await request(app)
      .get(`/api/companies/${companyBetaId}/ledgers`)
      .set('Authorization', `Bearer ${alphaAccountantToken}`);
    assert.equal(aCross.status, 403);

    // Beta Accountant ONLY has reports.read -> can access Beta BS report (200), blocked on Beta ledger create (403) & Alpha report (403)
    const bReport = await request(app)
      .get(`/api/companies/${companyBetaId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${betaAccountantToken}`);
    assert.equal(bReport.status, 200);

    const bLedgerWrite = await request(app)
      .post(`/api/companies/${companyBetaId}/ledgers`)
      .set('Authorization', `Bearer ${betaAccountantToken}`)
      .send({});
    assert.equal(bLedgerWrite.status, 403);

    const bCross = await request(app)
      .get(`/api/companies/${companyAlphaId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${betaAccountantToken}`);
    assert.equal(bCross.status, 403);
  });

  test('7. Module tree exposes only real ERP features, logs permission diffs on edit, and requires safe reassignment on delete', async () => {
    // 1. Registry returns actual ERP modules (no Coming Soon placeholders, no Group/System Settings)
    const regRes = await request(app)
      .get(`/api/roles/permissions-registry?companyId=${companyAlphaId}`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`);
    assert.equal(regRes.status, 200);
    const modIds = regRes.body.data.moduleTree.map((m) => m.id);
    assert.ok(modIds.includes('financial_accounting'));
    assert.ok(modIds.includes('company_management'));
    assert.equal(modIds.some((id) => ['inventory_management', 'crm', 'system_settings_admin'].includes(id)), false);
    assert.ok(modIds.includes('purchasing'), 'Purchasing is open for Goods Receipt Notes');

    // 2. Edit Alpha Accountant role -> verify audit history logs granted/revoked permissions & actor
    const editRes = await request(app)
      .patch(`/api/roles/${alphaCustomRoleId}`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        permissions: ['companies.read', 'ledgers.read', 'reports.read', 'reports.export'],
        reason: 'Adjusted permissions to reporting review',
      });
    assert.equal(editRes.status, 200);

    const histRes = await request(app)
      .get(`/api/roles/${alphaCustomRoleId}/history`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`);
    assert.equal(histRes.status, 200);
    const actions = histRes.body.data.history.map((h) => h.action);
    assert.ok(actions.includes('ROLE_UPDATED'));
    assert.ok(actions.includes('PERMISSION_GRANTED'));
    assert.ok(actions.includes('PERMISSION_REVOKED'));

    // 3. Create replacement custom role in Alpha for safe deletion reassignment
    const repRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Junior Reviewer',
        company: companyAlphaId,
        permissions: ['companies.read', 'ledgers.read'],
      });
    assert.equal(repRes.status, 201);
    const replacementRoleId = repRes.body.data.role._id;

    // 4. Attempting to delete alphaCustomRoleId while assigned to alphaAccountantUserId fails with 400
    const blockedDel = await request(app)
      .delete(`/api/roles/${alphaCustomRoleId}`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`);
    assert.equal(blockedDel.status, 400);
    assert.equal(blockedDel.body.error.code, 'PROTECTED_REFERENCE');
    assert.equal(blockedDel.body.error.details.requiresReassignment, true);

    // 5. Deleting with reassignToRoleId safely moves user to Junior Reviewer and deletes old role
    const safeDel = await request(app)
      .delete(`/api/roles/${alphaCustomRoleId}?reassignToRoleId=${replacementRoleId}`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`);
    assert.equal(safeDel.status, 200);
    assert.equal(safeDel.body.data.reassignedCount, 1);

    const migratedUser = await User.findById(alphaAccountantUserId).lean();
    assert.ok(migratedUser.roles.map((r) => r.toString()).includes(replacementRoleId.toString()));
    assert.equal(migratedUser.roles.map((r) => r.toString()).includes(alphaCustomRoleId.toString()), false);

    // Clean up extra test role reference in after hook cleanly
    alphaCustomRoleId = replacementRoleId;
  });

  test('8. Backend auth enforces session invalidation on permission changes, forced password change on temp Company Admin, pending email without fake emails, and duplicate Company Admin prevention', async () => {
    // 1. Session invalidation on role permission modification
    const activeTokenBefore = generateToken(await User.findById(betaAccountantUserId).populate('roles'));
    const okBefore = await request(app)
      .get(`/api/companies/${companyBetaId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${activeTokenBefore}`);
    assert.equal(okBefore.status, 200);

    // Edit Beta Accountant's role -> increments role.permissionsVersion and user.tokenVersion
    const editBetaRole = await request(app)
      .patch(`/api/roles/${betaCustomRoleId}`)
      .set('Authorization', `Bearer ${companyBetaAdminToken}`)
      .send({
        permissions: ['companies.read', 'reports.read', 'ledgers.read'],
        reason: 'Grant ledger read',
      });
    assert.equal(editBetaRole.status, 200);

    // Previously issued session MUST be invalidated (401 SESSION_INVALIDATED)
    const invalidatedRes = await request(app)
      .get(`/api/companies/${companyBetaId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${activeTokenBefore}`);
    assert.equal(invalidatedRes.status, 401);
    assert.equal(invalidatedRes.body.error.code, 'SESSION_INVALIDATED');

    // Fresh token works immediately with new permissions
    const refreshedToken = generateToken(await User.findById(betaAccountantUserId).populate('roles'));
    const okAfter = await request(app)
      .get(`/api/companies/${companyBetaId}/ledgers`)
      .set('Authorization', `Bearer ${refreshedToken}`);
    assert.equal(okAfter.status, 200);

    // 2. Duplicate Company Admin prevention for the same company
    const dupAdminRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Duplicate Alpha Admin',
        email: `dup_alpha_admin_${ts}@fids.local`,
        password: 'Password123!',
        roles: [companyAlphaAdminRoleId],
        assignedCompanies: [companyAlphaId],
      });
    assert.equal(dupAdminRes.status, 409);
    assert.equal(dupAdminRes.body.error.code, 'DUPLICATE_COMPANY_ADMIN');

    // 3. Company without email stays pending_email (no fake email invented), then provision-admin with verified email enforces forced password change
    const compNoEmailRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `RBAC Pending Email Co ${ts}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compNoEmailRes.status, 201);
    const pendingCompId = compNoEmailRes.body.data.company._id;
    assert.equal(compNoEmailRes.body.data.company.adminSetupStatus, 'pending_email');
    assert.equal(compNoEmailRes.body.data.initialAdminUser, null);

    let provisionedUserId = null;
    try {
      const provRes = await request(app)
        .post(`/api/companies/${pendingCompId}/provision-admin`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ email: `verified_boss_${ts}@company.test` });
      assert.equal(provRes.status, 201);
      assert.equal(provRes.body.data.mustChangePassword, true);
      assert.ok(provRes.body.data.temporaryPassword);
      provisionedUserId = provRes.body.data.user._id;

      // Login using temporary generated credentials -> requires password change before ERP access
      const loginTemp = await request(app)
        .post('/api/auth/login')
        .send({
          email: `verified_boss_${ts}@company.test`,
          password: provRes.body.data.temporaryPassword,
        });
      assert.equal(loginTemp.status, 200);
      assert.equal(loginTemp.body.data.user.mustChangePassword, true);
      const tempToken = loginTemp.body.data.token;

      // Blocked from ERP endpoints until password is changed
      const blockedBeforePwd = await request(app)
        .get(`/api/companies/${pendingCompId}/ledgers`)
        .set('Authorization', `Bearer ${tempToken}`);
      assert.equal(blockedBeforePwd.status, 403);
      assert.equal(blockedBeforePwd.body.error.code, 'PASSWORD_CHANGE_REQUIRED');

      // Complete forced password change
      const chPwdRes = await request(app)
        .post('/api/auth/change-password')
        .set('Authorization', `Bearer ${tempToken}`)
        .send({
          currentPassword: provRes.body.data.temporaryPassword,
          newPassword: 'PermanentStrongPassword99!',
        });
      assert.equal(chPwdRes.status, 200);
      assert.equal(chPwdRes.body.data.mustChangePassword, false);
      const permToken = chPwdRes.body.data.token;

      // Old temp token invalidated; new token accesses company ERP cleanly
      const oldTempAfter = await request(app)
        .get(`/api/companies/${pendingCompId}/ledgers`)
        .set('Authorization', `Bearer ${tempToken}`);
      assert.equal(oldTempAfter.status, 401);

      const okNewToken = await request(app)
        .get(`/api/companies/${pendingCompId}/ledgers`)
        .set('Authorization', `Bearer ${permToken}`);
      assert.equal(okNewToken.status, 200);
    } finally {
      if (provisionedUserId) await User.deleteOne({ _id: provisionedUserId });
      await Role.deleteMany({ company: pendingCompId });
      await Company.deleteOne({ _id: pendingCompId });
    }
  });

  test('9. Custom Role User enforces strict branch isolation, unauthorized action denial, and request-ID tampering protection', async () => {
    // Create a second branch inside Company Alpha
    const branch2Res = await request(app)
      .post(`/api/companies/${companyAlphaId}/branches`)
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({ name: `Alpha Branch Two ${ts}`, code: `AB2${String(ts).slice(-4)}` });
    assert.equal(branch2Res.status, 201);
    alphaBranch2Id = branch2Res.body.data.branch._id;

    // Create a branch-restricted custom role & assign user ONLY to alphaBranchId
    const bRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Branch Clerk',
        company: companyAlphaId,
        permissions: ['companies.read', 'branches.read', 'ledgers.read', 'vouchers.read', 'vouchers.create'],
        dataAccessScope: { type: 'own_branch', branchIds: [alphaBranchId] },
      });
    assert.equal(bRoleRes.status, 201);
    alphaBranchRoleId = bRoleRes.body.data.role._id;

    const bUserRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Branch One Clerk',
        email: `branch_clerk_${ts}@fids.local`,
        password: 'Password123!',
        roles: [alphaBranchRoleId],
        assignedCompanies: [companyAlphaId],
        assignedBranches: [alphaBranchId],
        defaultBranch: alphaBranchId,
        allBranchesAccess: false,
      });
    assert.equal(bUserRes.status, 201);
    alphaBranchUserId = bUserRes.body.data.user._id;
    alphaBranchUserToken = generateToken(await User.findById(alphaBranchUserId).populate('roles'));

    // Authorized Branch 1 query works cleanly (200)
    const okBranch1 = await request(app)
      .get(`/api/companies/${companyAlphaId}/vouchers?branchId=${alphaBranchId}`)
      .set('Authorization', `Bearer ${alphaBranchUserToken}`);
    assert.equal(okBranch1.status, 200);

    // Unauthorized Branch 2 query, header tampering (X-Branch-Id / X-Company-Id), and ALL branches consolidated view are BLOCKED (403)
    const badBranch2 = await request(app)
      .get(`/api/companies/${companyAlphaId}/vouchers?branchId=${alphaBranch2Id}`)
      .set('Authorization', `Bearer ${alphaBranchUserToken}`);
    assert.equal(badBranch2.status, 403);

    const badAllBranches = await request(app)
      .get(`/api/companies/${companyAlphaId}/vouchers?branchId=ALL`)
      .set('Authorization', `Bearer ${alphaBranchUserToken}`);
    assert.equal(badAllBranches.status, 403);

    const badHeaderBranch = await request(app)
      .get(`/api/companies/${companyAlphaId}/vouchers`)
      .set('Authorization', `Bearer ${alphaBranchUserToken}`)
      .set('X-Branch-Id', String(alphaBranch2Id));
    assert.equal(badHeaderBranch.status, 403);

    // Request ID tampering attempting to post voucher into Branch 2 or switch to Company Beta -> 403
    const badPostBranch2 = await request(app)
      .post(`/api/companies/${companyAlphaId}/vouchers`)
      .set('Authorization', `Bearer ${alphaBranchUserToken}`)
      .send({ branch: alphaBranch2Id });
    assert.equal(badPostBranch2.status, 403);

    const badCompanyHeaderSpoof = await request(app)
      .get(`/api/companies/${companyBetaId}/ledgers`)
      .set('Authorization', `Bearer ${alphaBranchUserToken}`)
      .set('X-Company-Id', String(companyBetaId));
    assert.equal(badCompanyHeaderSpoof.status, 403);

    // Unauthorized operations via direct API calls -> 403
    const blockedDirectCalls = [
      ['delete', `/api/companies/${companyAlphaId}/vouchers/${new mongoose.Types.ObjectId()}`],
      ['post', '/api/users'],
      ['post', '/api/roles'],
      ['post', '/api/companies'],
      ['get', '/api/system-settings'],
    ];
    for (const [method, url] of blockedDirectCalls) {
      const r = await request(app)[method](url).set('Authorization', `Bearer ${alphaBranchUserToken}`).send({});
      assert.equal(r.status, 403, `Expected 403 for custom role user on ${method.toUpperCase()} ${url}, got ${r.status}`);
    }
  });

  test('10. Multi-company role & user mutation isolation plus Super Admin invoice creation/PDF block', async () => {
    // Company Alpha Admin CANNOT view, edit, duplicate, or delete Company Beta's custom role
    const crossRoleOps = [
      ['get', `/api/roles/${betaCustomRoleId}`],
      ['patch', `/api/roles/${betaCustomRoleId}`],
      ['delete', `/api/roles/${betaCustomRoleId}`],
      ['post', `/api/roles/${betaCustomRoleId}/duplicate`],
      ['patch', `/api/users/${betaAccountantUserId}`],
    ];
    for (const [method, url] of crossRoleOps) {
      const r = await request(app)
        [method](url)
        .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
        .send({ name: 'Hijacked Role', permissions: ['ledgers.read'] });
      assert.equal(r.status, 403, `Expected 403 for Alpha Admin on ${method.toUpperCase()} ${url}, got ${r.status}`);
    }

    // Super Admin can read System Settings (200) and CANNOT create receivable invoices or download invoice PDFs (403)
    const saSettings = await request(app)
      .get('/api/system-settings')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saSettings.status, 200);

    const saInvCreate = await request(app)
      .post(`/api/companies/${companyAlphaId}/receivable-invoices`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({});
    assert.equal(saInvCreate.status, 403);

    const saInvPdf = await request(app)
      .get(`/api/companies/${companyAlphaId}/receivable-invoices/${new mongoose.Types.ObjectId()}/pdf`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(saInvPdf.status, 403);
  });

  test('11. Super Admin can create/manage RBAC roles; custom Admin users respect explicit roles.create, no auto-grant, no privilege escalation, and permission refresh takes effect cleanly', async () => {
    // 1. Super Admin creates a scoped role policy successfully (201)
    const saRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `SA Managed Admin ${ts}`,
        code: `ADM_${String(ts).slice(-5)}`,
        company: companyAlphaId,
        permissions: ['companies.read', 'roles.read', 'roles.create', 'ledgers.read'],
        dataAccessScope: { type: 'all_branches' },
        reason: 'Grant controlled roles.create to selected Admin',
      });
    assert.equal(saRoleRes.status, 201, `Super Admin role creation failed: ${JSON.stringify(saRoleRes.body)}`);
    const grantedAdminRoleId = saRoleRes.body.data.role._id;

    // 2. Super Admin creates a restricted Admin role WITHOUT roles.create (only roles.read + ledgers.read)
    const restrictedRoleRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Restricted Admin ${ts}`,
        company: companyAlphaId,
        permissions: ['companies.read', 'roles.read', 'ledgers.read'],
        dataAccessScope: { type: 'all_branches' },
      });
    assert.equal(restrictedRoleRes.status, 201);
    const restrictedAdminRoleId = restrictedRoleRes.body.data.role._id;

    // Create two Admin users under Company Alpha with explicit roles (provisioned inside Alpha by Company Alpha Admin)
    const grantedUserRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Granted Admin User',
        email: `granted_admin_${ts}@fids.local`,
        password: 'Password123!',
        roles: [grantedAdminRoleId],
        assignedCompanies: [companyAlphaId],
      });
    assert.equal(grantedUserRes.status, 201);
    const grantedUserId = grantedUserRes.body.data.user._id;

    const restrictedUserRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${companyAlphaAdminToken}`)
      .send({
        name: 'Restricted Admin User',
        email: `restricted_admin_${ts}@fids.local`,
        password: 'Password123!',
        roles: [restrictedAdminRoleId],
        assignedCompanies: [companyAlphaId],
      });
    assert.equal(restrictedUserRes.status, 201);
    const restrictedUserId = restrictedUserRes.body.data.user._id;

    const grantedToken = generateToken(await User.findById(grantedUserId).populate('roles'));
    const restrictedToken = generateToken(await User.findById(restrictedUserId).populate('roles'));

    // Verify no auto-granting of all permissions to Admin users: strictly explicit permissions only
    const grantedMe = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${grantedToken}`);
    assert.equal(grantedMe.status, 200);
    assert.deepEqual(
      [...grantedMe.body.data.user.permissions].sort(),
      ['companies.read', 'ledgers.read', 'roles.create', 'roles.read']
    );

    const restrictedMe = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${restrictedToken}`);
    assert.equal(restrictedMe.status, 200);
    assert.deepEqual(
      [...restrictedMe.body.data.user.permissions].sort(),
      ['companies.read', 'ledgers.read', 'roles.read']
    );

    // 3. Admin WITH explicit roles.create CAN create a role using permissions within their own authorization
    const delegatedCreate = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${grantedToken}`)
      .send({
        name: `Delegated Ledger Viewer ${ts}`,
        company: companyAlphaId,
        permissions: ['companies.read', 'ledgers.read'],
        dataAccessScope: { type: 'all_branches' },
      });
    assert.equal(delegatedCreate.status, 201, `Delegated admin role creation failed: ${JSON.stringify(delegatedCreate.body)}`);
    const delegatedRoleId = delegatedCreate.body.data.role._id;

    // 4. Admin WITH roles.create CANNOT escalate privileges beyond own authorization (e.g. vouchers.delete or crm.read)
    const escalationAttempt = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${grantedToken}`)
      .send({
        name: `Escalated Role ${ts}`,
        company: companyAlphaId,
        permissions: ['companies.read', 'ledgers.read', 'vouchers.delete'],
        dataAccessScope: { type: 'all_branches' },
      });
    assert.equal(escalationAttempt.status, 403);
    assert.match(escalationAttempt.body.error.message, /privilege escalation/i);

    // 5. Admin WITHOUT roles.create receives clear 403 Forbidden: Required permission: roles.create.
    const deniedCreate = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${restrictedToken}`)
      .send({
        name: `Blocked Admin Role ${ts}`,
        company: companyAlphaId,
        permissions: ['companies.read', 'ledgers.read'],
      });
    assert.equal(deniedCreate.status, 403);
    assert.match(deniedCreate.body.error.message, /roles\.create/i);

    // 6. Updating Restricted Admin role to grant roles.create invalidates old session and takes effect after re-login/token refresh
    const patchGrant = await request(app)
      .patch(`/api/roles/${restrictedAdminRoleId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        permissions: ['companies.read', 'roles.read', 'roles.create', 'ledgers.read'],
        reason: 'Super Admin explicitly grants roles.create',
      });
    assert.equal(patchGrant.status, 200);

    const staleSessionRes = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${restrictedToken}`)
      .send({ name: 'Stale', company: companyAlphaId, permissions: ['ledgers.read'] });
    assert.equal(staleSessionRes.status, 401);
    assert.equal(staleSessionRes.body.error.code, 'SESSION_INVALIDATED');

    const refreshedRestrictedToken = generateToken(await User.findById(restrictedUserId).populate('roles'));
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${refreshedRestrictedToken}`);
    assert.equal(meRes.status, 200);
    assert.ok(meRes.body.data.user.permissions.includes('roles.create'));

    const allowedAfterRefresh = await request(app)
      .post('/api/roles')
      .set('Authorization', `Bearer ${refreshedRestrictedToken}`)
      .send({
        name: `Now Permitted Role ${ts}`,
        company: companyAlphaId,
        permissions: ['companies.read', 'ledgers.read'],
        dataAccessScope: { type: 'all_branches' },
      });
    assert.equal(allowedAfterRefresh.status, 201);
    const nowPermittedRoleId = allowedAfterRefresh.body.data.role._id;

    // Clean up Test 11 documents cleanly
    await User.deleteMany({ _id: { $in: [grantedUserId, restrictedUserId] } });
    await Role.deleteMany({ _id: { $in: [grantedAdminRoleId, restrictedAdminRoleId, delegatedRoleId, nowPermittedRoleId] } });
  });
});
