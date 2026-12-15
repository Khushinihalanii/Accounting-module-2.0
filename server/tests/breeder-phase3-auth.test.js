import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Branch from '../src/models/Branch.js';
import { ensureDefaultRoles, bootstrapSuperAdmin } from '../src/services/bootstrapService.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_breeder_phase3_auth_test';
const TEST_PASS = 'BreederPass123!';

describe('MPWPCL Breeder Phase 3 – Dedicated Login & Supervisor-Only Authentication', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let branchAId;
  let branchBId;

  let supervisorWithPermsId;
  let supervisorNoPermsToken;
  let inactiveSupervisorToken;
  let accountantToken;
  let compAdminNonSupToken;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    const superAdmin = await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });
    await superAdmin.populate('roles');
    superAdminToken = generateToken(superAdmin);

    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Breeder Auth Poultry Co A',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Bhopal',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compARes.status, 201);
    companyAId = compARes.body.data.company._id;
    const compAAdminRoleId = compARes.body.data.companyAdminRole._id;

    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Breeder Auth External Co B',
        country: 'India',
        state: 'Maharashtra',
        city: 'Pune',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    const branchA = await Branch.create({
      company: companyAId,
      name: 'Bhopal Farm Unit',
      code: 'BR-BPL-A',
      status: 'active',
    });
    branchAId = branchA._id.toString();

    const branchB = await Branch.create({
      company: companyBId,
      name: 'Pune External Unit',
      code: 'BR-PNQ-B',
      status: 'active',
    });
    branchBId = branchB._id.toString();

    const breederSupervisorRole = await Role.create({
      name: 'Breeder Supervisor',
      key: `supervisor_breeder_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: [
        'breeder_masters.read',
        'breeder_masters.create',
        'breeder_masters.update',
        'breeder_sheds.read',
        'breeder_sheds.create',
        'breeder_flocks.read',
      ],
      status: 'active',
    });

    const supWithoutBreederPermsRole = await Role.create({
      name: 'General Supervisor',
      key: `supervisor_nobreeder_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: ['dashboard.read', 'ledgers.read'],
      status: 'active',
    });

    const accountantRole = await Role.create({
      name: 'Accountant',
      key: `accountant_${companyAId}`,
      code: 'ACC',
      company: companyAId,
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
      status: 'active',
    });

    const supUser = await User.create({
      name: 'Active Breeder Supervisor',
      email: 'supervisor.breeder@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [breederSupervisorRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchAId],
      defaultBranch: branchAId,
      status: 'active',
    });
    supervisorWithPermsId = supUser._id.toString();

    const supNoPerm = await User.create({
      name: 'Supervisor Without Breeder Perms',
      email: 'supervisor.noperm@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [supWithoutBreederPermsRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchAId],
      defaultBranch: branchAId,
      status: 'active',
    });
    await supNoPerm.populate('roles');
    supervisorNoPermsToken = generateToken(supNoPerm);

    const inactiveSup = await User.create({
      name: 'Inactive Breeder Supervisor',
      email: 'supervisor.inactive@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [breederSupervisorRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchAId],
      defaultBranch: branchAId,
      status: 'disabled',
    });
    await inactiveSup.populate('roles');
    inactiveSupervisorToken = generateToken(inactiveSup);

    const accountant = await User.create({
      name: 'Accounting Staff',
      email: 'accountant.only@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [accountantRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchAId],
      defaultBranch: branchAId,
      status: 'active',
    });
    await accountant.populate('roles');
    accountantToken = generateToken(accountant);

    const compAdminNonSup = await User.create({
      name: 'Company Admin Non Supervisor',
      email: 'compadmin.nonsup@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [compAAdminRoleId],
      assignedCompanies: [companyAId],
      assignedBranches: [branchAId],
      defaultBranch: branchAId,
      allBranchesAccess: true,
      status: 'active',
    });
    await compAdminNonSup.populate('roles');
    compAdminNonSupToken = generateToken(compAdminNonSup);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await disconnectDB();
    }
  });

  test('1. Direct Breeder API without authentication returns 401', async () => {
    const res = await request(app).get(`/api/companies/${companyAId}/breeder/unit`);
    assert.equal(res.status, 401);
  });

  test('2. Authorized active Supervisor logs in cleanly via shared auth and accesses Breeder APIs', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'supervisor.breeder@mpwpcl.local', password: TEST_PASS });
    assert.equal(loginRes.status, 200);
    const { token, user } = loginRes.body.data;
    assert.equal(user.id, supervisorWithPermsId);
    assert.equal(user.isSuperAdmin, false);
    assert.equal(user.isBreederSupervisor, true);
    assert.equal(user.moduleAccess.breeder.visible, true);

    const unitRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(unitRes.status, 200);
    assert.equal(unitRes.body.data.singletonKey, 'GLOBAL_BREEDER_UNIT');

    const breedsRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/breeds`)
      .set('Authorization', `Bearer ${token}`);
    assert.equal(breedsRes.status, 200);
  });

  test('3. Supervisor without required Breeder permission is denied (403) and breeder moduleAccess is hidden', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'supervisor.noperm@mpwpcl.local', password: TEST_PASS });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.user.isBreederSupervisor, true);
    assert.equal(loginRes.body.data.user.moduleAccess.breeder.visible, false);

    const unitRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${supervisorNoPermsToken}`);
    assert.equal(unitRes.status, 403);
  });

  test('4. Accounting-only user cannot access Breeder APIs (403) while retaining Accounting access (200)', async () => {
    const breederRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(breederRes.status, 403);

    const ledgerRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(ledgerRes.status, 200);
  });

  test('5. Super Admin has integrated Breeder permissions, accesses Breeder APIs (200), still manages Companies, and stays blocked on Accounting', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'Admin@fids.local', password: 'superadmin' });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.data.user.isSuperAdmin, true);
    assert.equal(loginRes.body.data.user.isBreederSupervisor, false);
    assert.equal(loginRes.body.data.user.activeRoleContext, 'super_admin');
    assert.equal(loginRes.body.data.user.moduleAccess.breeder.visible, true);
    assert.equal(
      loginRes.body.data.user.permissions.some((p) => p.startsWith('breeder_')),
      true
    );

    const breederRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(breederRes.status, 200);

    const companiesRes = await request(app)
      .get('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(companiesRes.status, 200);

    const ledgerRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(ledgerRes.status, 403);
  });

  test('6. Company Admin with Breeder permissions accesses Breeder APIs (200) while Supervisor stays blocked from Accounting APIs (403)', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${compAdminNonSupToken}`);
    assert.equal(res.status, 200);

    // Pure Supervisor directly calling unauthorized Accounting APIs receives 403 Forbidden
    const supLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'supervisor.breeder@mpwpcl.local', password: TEST_PASS });
    assert.equal(supLogin.status, 200);
    assert.equal(supLogin.body.data.user.activeRoleContext, 'supervisor');
    const supTok = supLogin.body.data.token;

    const supLedgerRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${supTok}`);
    assert.equal(supLedgerRes.status, 403);

    const supVoucherRes = await request(app)
      .get(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${supTok}`);
    assert.equal(supVoucherRes.status, 403);

    const supReportRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${supTok}`);
    assert.equal(supReportRes.status, 403);
  });

  test('7. Inactive Supervisor is rejected at login and blocked from direct Breeder API calls', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'supervisor.inactive@mpwpcl.local', password: TEST_PASS });
    assert.equal(loginRes.status, 403);

    const apiRes = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${inactiveSupervisorToken}`);
    assert.equal(apiRes.status, 403);
  });

  test('8. Cross-company isolation: Company A Supervisor is blocked (403) from Company B Breeder APIs', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'supervisor.breeder@mpwpcl.local', password: TEST_PASS });
    const supAToken = loginRes.body.data.token;

    const crossRes = await request(app)
      .get(`/api/companies/${companyBId}/breeder/unit`)
      .set('Authorization', `Bearer ${supAToken}`);
    assert.equal(crossRes.status, 403);
  });

  test('9. Multi-role user (ACCOUNTANT 3 + Supervisor) enforces active role context isolation regardless of array order', async () => {
    const accRole3 = await Role.create({
      name: 'ACCOUNTANT 3',
      key: `accountant3_${companyAId}`,
      code: 'ACC3',
      company: companyAId,
      permissions: ['dashboard.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
      status: 'active',
    });

    const supRole = await Role.create({
      name: 'Supervisor',
      key: `sup_multi_${companyAId}`,
      code: 'SUP_MULTI',
      company: companyAId,
      permissions: ['breeder_masters.read', 'breeder_sheds.read', 'breeder_flocks.read'],
      status: 'active',
    });

    // Put ACCOUNTANT 3 first in roles array
    const rahul = await User.create({
      name: 'Rahul MultiRole',
      email: 'rahul.multirole@mpwpcl.local',
      passwordHash: TEST_PASS,
      roles: [accRole3._id, supRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchAId],
      defaultBranch: branchAId,
      status: 'active',
    });

    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rahul.multirole@mpwpcl.local', password: TEST_PASS });
    assert.equal(loginRes.status, 200);
    const u = loginRes.body.data.user;
    assert.equal(u.isBreederSupervisor, true);
    assert.equal(u.roles.length, 2);
    assert.equal(u.availableRoleContexts.length, 2);
    assert.equal(u.activeRoleContext, 'erp');
    assert.equal(u.accountingActiveRole?.displayLabel, 'ACCOUNTANT 3');
    assert.equal(u.moduleAccess.financial_accounting.visible, true);
    assert.equal(u.moduleAccess.breeder.visible, false);

    const token = loginRes.body.data.token;

    // In ERP/Accountant context: Accounting API works (200), Breeder API is blocked (403)
    const ledgerInErp = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Active-Role-Context', 'erp');
    assert.equal(ledgerInErp.status, 200);

    const breederInErp = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Active-Role-Context', 'erp');
    assert.equal(breederInErp.status, 403);

    // Switch to Supervisor context: ONLY Breeder module & APIs active; Accounting blocked (403)
    const meSup = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Active-Role-Context', 'supervisor');
    assert.equal(meSup.status, 200);
    assert.equal(meSup.body.data.user.activeRoleContext, 'supervisor');
    assert.equal(meSup.body.data.user.breederActiveRole?.displayLabel, 'SUPERVISOR');
    assert.equal(meSup.body.data.user.moduleAccess.breeder.visible, true);
    assert.equal(meSup.body.data.user.moduleAccess.financial_accounting.visible, false);

    const breederInSup = await request(app)
      .get(`/api/companies/${companyAId}/breeder/unit`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Active-Role-Context', 'supervisor');
    assert.equal(breederInSup.status, 200);

    const ledgerInSup = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${token}`)
      .set('X-Active-Role-Context', 'supervisor');
    assert.equal(ledgerInSup.status, 403);

    // Reverse role order in DB: [Supervisor, ACCOUNTANT 3] -> behavior stays identical
    rahul.roles = [supRole._id, accRole3._id];
    await rahul.save();

    const reversedSupMe = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .set('X-Active-Role-Context', 'supervisor');
    assert.equal(reversedSupMe.status, 200);
    assert.equal(reversedSupMe.body.data.user.breederActiveRole?.displayLabel, 'SUPERVISOR');
    assert.equal(reversedSupMe.body.data.user.accountingActiveRole?.displayLabel, 'ACCOUNTANT 3');
    assert.equal(reversedSupMe.body.data.user.moduleAccess.breeder.visible, true);
    assert.equal(reversedSupMe.body.data.user.moduleAccess.financial_accounting.visible, false);
  });
});
