import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles, bootstrapSuperAdmin, ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import { generateToken } from '../src/utils/token.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Fpo from '../src/models/Fpo.js';
import Group from '../src/models/Group.js';
import Role from '../src/models/Role.js';
import User from '../src/models/User.js';
import AuditLog from '../src/models/AuditLog.js';
import Contractor from '../src/models/Contractor.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import Budget from '../src/models/Budget.js';
import CostCategory from '../src/models/CostCategory.js';
import CostCentre from '../src/models/CostCentre.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import { sanitizeAttachment } from '../src/services/invoiceBillingHelper.js';
import { validateOptionalWebsite } from '../src/services/companyValidationService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_sec_hardening_test';

describe('Complete ERP Security Audit Hardening Regression Suite', () => {
  let companyAId;
  let companyBId;
  let branchA1Id;
  let branchA2Id;
  let branchB1Id;
  let adminAToken;
  let adminAUserId;
  let adminBUserId;
  let fullUserCompanyAId;
  let multiCompanyUserId;
  let dualRoleUserToken;
  let readerOnlyToken;
  let revokedReportsToken;
  let companyAdminARoleId;
  let accountantRoleId;
  let roleDelegatorToken;
  let highPrivRoleAId;
  let groupAId;

  before(async () => {
    if (mongoose.connection.readyState === 1) {
      await disconnectDB();
    }
    await connectDB(TEST_DB_URI);
    await mongoose.connection.dropDatabase();
    await ensureDefaultRoles();

    await bootstrapSuperAdmin({
      name: 'Super Administrator',
      email: 'Admin@fids.local',
      password: 'superadmin',
      setupKey: env.superAdminSetupKey,
    });

    const companyA = await Company.create({
      name: 'Security Test Co Alpha',
      code: 'SECA',
      country: 'India',
      state: 'Madhya Pradesh',
      city: 'Bhopal',
      pinCode: '462001',
      address: '101 Alpha Street',
      email: 'alpha@secco.in',
      mobile: '9876543210',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currency: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });
    companyAId = companyA._id.toString();

    const companyB = await Company.create({
      name: 'Security Test Co Beta',
      code: 'SECB',
      country: 'India',
      state: 'Maharashtra',
      city: 'Pune',
      pinCode: '411001',
      address: '202 Beta Street',
      email: 'beta@secco.in',
      mobile: '9876543211',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currency: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });
    companyBId = companyB._id.toString();

    const bA1 = await Branch.create({ company: companyAId, name: 'Alpha Unit 1', code: 'BR-A1', status: 'active' });
    const bA2 = await Branch.create({ company: companyAId, name: 'Alpha Unit 2', code: 'BR-A2', status: 'active' });
    const bB1 = await Branch.create({ company: companyBId, name: 'Beta Unit 1', code: 'BR-B1', status: 'active' });
    branchA1Id = bA1._id.toString();
    branchA2Id = bA2._id.toString();
    branchB1Id = bB1._id.toString();

    const groupDoc = await Group.create({
      name: 'Alpha Beta Holding Group',
      members: [companyAId, companyBId],
      status: 'active',
    });
    groupAId = groupDoc._id.toString();

    const compAdminRoleA = await ensureCompanyAdminRole(companyAId, companyA.name);
    companyAdminARoleId = compAdminRoleA._id.toString();
    const compAdminRoleB = await ensureCompanyAdminRole(companyBId, companyB.name);

    const adminA = await User.create({
      name: 'Company Admin A',
      email: 'admin.a@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [compAdminRoleA._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1Id],
      allBranchesAccess: true,
      status: 'active',
    });
    await adminA.populate('roles');
    adminAUserId = adminA._id.toString();
    adminAToken = generateToken(adminA);

    const adminB = await User.create({
      name: 'Other Admin A',
      email: 'admin.a2@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [compAdminRoleB._id],
      assignedCompanies: [companyAId, companyBId],
      allBranchesAccess: true,
      status: 'active',
    });
    adminBUserId = adminB._id.toString();

    const globalSuperRole = await Role.findOne({ key: 'super_admin' });
    accountantRoleId = globalSuperRole._id.toString();

    const acctRoleA = await Role.create({
      name: 'Accountant Alpha',
      key: `accountant_alpha_${companyAId}`,
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });

    const fullUserA = await User.create({
      name: 'Single Co Staff A',
      email: 'staff.a@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [acctRoleA._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1Id],
      status: 'active',
    });
    fullUserCompanyAId = fullUserA._id.toString();

    const multiCoUser = await User.create({
      name: 'Multi Co User',
      email: 'multi.co@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [acctRoleA._id],
      assignedCompanies: [companyAId, companyBId],
      assignedBranches: [branchA1Id, branchB1Id],
      status: 'active',
    });
    multiCompanyUserId = multiCoUser._id.toString();

    // Role delegator with only roles.read/create/update + ledgers.read (no users.*, no vouchers.delete)
    const delegatorRole = await Role.create({
      name: 'Limited Role Manager',
      key: `limited_role_mgr_${companyAId}`,
      company: companyAId,
      permissions: ['roles.read', 'roles.create', 'roles.update', 'ledgers.read'],
      status: 'active',
    });
    const highPrivRole = await Role.create({
      name: 'High Privilege Auditor',
      key: `high_priv_${companyAId}`,
      company: companyAId,
      permissions: ['vouchers.create', 'vouchers.post', 'vouchers.delete', 'ledgers.read'],
      status: 'active',
    });
    highPrivRoleAId = highPrivRole._id.toString();

    const delegatorUser = await User.create({
      name: 'Role Delegator',
      email: 'delegator@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [delegatorRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1Id],
      allBranchesAccess: true,
      status: 'active',
    });
    await delegatorUser.populate('roles');
    roleDelegatorToken = generateToken(delegatorUser);

    // Reader-only user holding ledgers.read and companies.read
    const readerRole = await Role.create({
      name: 'Read Only Viewer',
      key: `reader_only_${companyAId}`,
      company: companyAId,
      permissions: ['ledgers.read', 'companies.read'],
      status: 'active',
    });
    const readerUser = await User.create({
      name: 'Reader Only',
      email: 'reader@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [readerRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1Id],
      status: 'active',
    });
    await readerUser.populate('roles');
    readerOnlyToken = generateToken(readerUser);

    // User with ledgers.read + negative -reports.read override
    const revokedReportsUser = await User.create({
      name: 'Reports Revoked User',
      email: 'revoked.reports@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [readerRole._id],
      permissionOverrides: ['-reports.read'],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1Id],
      status: 'active',
    });
    await revokedReportsUser.populate('roles');
    revokedReportsToken = generateToken(revokedReportsUser);

    // Dual-role user: Supervisor (restricted to branchA1Id) + Accountant (assignedBranches: [branchA1Id], no allBranchesAccess)
    const supRole = await Role.create({
      name: 'Breeder Supervisor',
      key: `sup_ctx_${companyAId}`,
      code: 'SUPERVISOR',
      company: companyAId,
      permissions: ['breeder_sheds.read', 'breeder_sheds.create'],
      status: 'active',
    });
    const acctBranchRole = await Role.create({
      name: 'Branch Accountant',
      key: `acct_branch_${companyAId}`,
      company: companyAId,
      permissions: ['ledgers.read', 'budgets.read', 'cost_centres.read', 'reports.read', 'vouchers.read'],
      status: 'active',
    });
    const dualRoleUser = await User.create({
      name: 'Dual Role Branch Staff',
      email: 'dual.role@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [supRole._id, acctBranchRole._id],
      assignedCompanies: [companyAId],
      assignedBranches: [branchA1Id],
      defaultBranch: branchA1Id,
      allBranchesAccess: false,
      status: 'active',
    });
    await dualRoleUser.populate('roles');
    dualRoleUserToken = generateToken(dualRoleUser);
  });

  after(async () => {
    if (mongoose.connection.readyState === 1) {
      await mongoose.connection.dropDatabase();
      await disconnectDB();
    }
  });

  test('1. C-1 & M-1: Cross-tenant IDOR blocked (403) on flat/company-scoped routes & Branch Group next-code', async () => {
    const routes = [
      `/api/contractors?companyId=${companyBId}`,
      `/api/transporters?companyId=${companyBId}`,
      `/api/agents?companyId=${companyBId}`,
      `/api/employees?companyId=${companyBId}`,
      `/api/employee-financial-profiles?companyId=${companyBId}`,
      `/api/departments?companyId=${companyBId}`,
      `/api/locations?companyId=${companyBId}`,
      `/api/payment-terms?companyId=${companyBId}`,
      `/api/companies/${companyBId}/branch-groups/next-code`,
    ];

    for (const url of routes) {
      const res = await request(app).get(url).set('Authorization', `Bearer ${adminAToken}`);
      assert.equal(res.status, 403, `Expected 403 Forbidden for cross-company route ${url}, got ${res.status}`);
    }
  });

  test('2. C-2 & M-4: Privilege escalation via Role assignment, duplication & permission ceiling is blocked', async () => {
    // Cannot assign users to Company Admin role
    const assignCaRes = await request(app)
      .post(`/api/roles/${companyAdminARoleId}/assign-users`)
      .set('Authorization', `Bearer ${roleDelegatorToken}`)
      .send({ userIds: [fullUserCompanyAId] });
    assert.equal(assignCaRes.status, 403);

    // Cannot assign users to global system Accountant role
    const assignGlobalRes = await request(app)
      .post(`/api/roles/${accountantRoleId}/assign-users`)
      .set('Authorization', `Bearer ${roleDelegatorToken}`)
      .send({ userIds: [fullUserCompanyAId] });
    assert.equal(assignGlobalRes.status, 403);

    // Cannot assign users to a role holding permissions actor does not possess (vouchers.delete)
    const assignHighRes = await request(app)
      .post(`/api/roles/${highPrivRoleAId}/assign-users`)
      .set('Authorization', `Bearer ${roleDelegatorToken}`)
      .send({ userIds: [fullUserCompanyAId] });
    assert.equal(assignHighRes.status, 403);

    // Duplicating a higher-privileged role clips unheld permissions so no escalation occurs
    const dupRes = await request(app)
      .post(`/api/roles/${highPrivRoleAId}/duplicate`)
      .set('Authorization', `Bearer ${roleDelegatorToken}`)
      .send({ name: 'Escalated Clone' });
    assert.equal(dupRes.status, 201);
    const clonedPerms = dupRes.body.data.role.permissions || [];
    assert.ok(!clonedPerms.includes('vouchers.delete'));
    assert.ok(!clonedPerms.includes('vouchers.post'));

    // Cannot clone with reserved system name
    const reservedDupRes = await request(app)
      .post(`/api/roles/${highPrivRoleAId}/duplicate`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ name: 'Super Admin' });
    assert.equal(reservedDupRes.status, 403);
  });

  test('3. C-3 & Negative Override: Read permissions cannot write TDS/ServiceCharges; -reports.read blocks reports', async () => {
    const tdsWriteRes = await request(app)
      .post(`/api/companies/${companyAId}/tds-configurations`)
      .set('Authorization', `Bearer ${readerOnlyToken}`)
      .send({ ruleName: 'Unauthorized Rule' });
    assert.equal(tdsWriteRes.status, 403);

    const scoWriteRes = await request(app)
      .post(`/api/companies/${companyAId}/service-charges-others`)
      .set('Authorization', `Bearer ${readerOnlyToken}`)
      .send({ serviceName: 'Unauthorized Charge' });
    assert.equal(scoWriteRes.status, 403);

    const revokedReportRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${revokedReportsToken}`);
    assert.equal(revokedReportRes.status, 403);
  });

  test('4. H-2 & H-4: Multi-company user & Company Admin protection + Groups tenant scoping + Valid permissionOverrides', async () => {
    // Company Admin A viewing multi-company user gets only Company A relations (Company B stripped)
    const getMulti = await request(app)
      .get(`/api/users/${multiCompanyUserId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    assert.equal(getMulti.status, 200);
    const visibleCompanyIds = (getMulti.body.data.user.assignedCompanies || []).map((c) => String(c._id || c));
    assert.ok(visibleCompanyIds.includes(companyAId));
    assert.ok(!visibleCompanyIds.includes(companyBId));

    // Company Admin A cannot modify, toggle status, or reset password on multi-company user belonging to Co A + Co B
    const putMulti = await request(app)
      .patch(`/api/users/${multiCompanyUserId}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ name: 'Hijacked Name' });
    assert.equal(putMulti.status, 403);

    const statusMulti = await request(app)
      .patch(`/api/users/${multiCompanyUserId}/status`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ status: 'disabled' });
    assert.equal(statusMulti.status, 403);

    const resetMulti = await request(app)
      .patch(`/api/users/${multiCompanyUserId}/reset-password`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ newPassword: 'HijackedPassword123!' });
    assert.equal(resetMulti.status, 403);

    // Company Admin A cannot reset password or disable another Company Admin
    const resetOtherCA = await request(app)
      .patch(`/api/users/${adminBUserId}/reset-password`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ newPassword: 'HijackedPassword123!' });
    assert.equal(resetOtherCA.status, 403);

    // Invalid permissionOverrides key rejected with 400
    const badOverrideRes = await request(app)
      .patch(`/api/users/${fullUserCompanyAId}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ permissionOverrides: ['fabricated.god_mode'] });
    assert.equal(badOverrideRes.status, 400);

    // GET /api/groups strips unassigned Company B from member list for Company Admin A
    const groupRes = await request(app)
      .get(`/api/groups/${groupAId}`)
      .set('Authorization', `Bearer ${adminAToken}`);
    assert.equal(groupRes.status, 200);
    const memberIds = (groupRes.body.data.group.members || []).map((m) => String(m._id || m));
    assert.ok(memberIds.includes(companyAId));
    assert.ok(!memberIds.includes(companyBId));
  });

  test('5. H-5 & H-6: Dual-role branch isolation in ERP context, Accounts Supervisor classification, FPO mismatch & Report branch scoping', async () => {
    // Dual-role user in 'erp' context stays scoped to assigned branchA1Id and CANNOT read branchA2Id
    const branch2Res = await request(app)
      .get(`/api/companies/${companyAId}/cost-centres/allocations?branchId=${branchA2Id}`)
      .set('Authorization', `Bearer ${dualRoleUserToken}`)
      .set('X-Active-Role-Context', 'erp');
    assert.equal(branch2Res.status, 403);

    // Create two expenses + vouchers across Branch A1 and Branch A2 and verify Budget vs Actual branch scoping
    const expGroup = await AccountingGroup.create({
      company: companyAId,
      name: 'Direct Operating Expenses',
      nature: 'Expenses',
      isPrimary: true,
      status: 'active',
    });
    const expLedger = await Ledger.create({
      company: companyAId,
      name: 'Farm Maintenance Expense',
      code: 'EXP-MAINT',
      accountType: 'General Ledger',
      group: expGroup._id,
      status: 'active',
    });
    const cashLedger = await Ledger.create({
      company: companyAId,
      name: 'Alpha Cash Book',
      code: 'CASH-A1',
      accountType: 'Cash',
      group: expGroup._id,
      status: 'active',
    });
    const payVt = await VoucherType.create({
      company: companyAId,
      name: 'Payment Test VT',
      code: 'PAYT',
      category: 'Payment',
      status: 'active',
    });
    await Voucher.create({
      company: companyAId,
      branch: branchA1Id,
      voucherType: payVt._id,
      voucherNumber: 'PAYT-001',
      date: new Date('2026-06-15'),
      status: 'posted',
      totalDebit: 1000,
      totalCredit: 1000,
      entries: [
        { ledger: expLedger._id, type: 'Dr', amount: 1000 },
        { ledger: cashLedger._id, type: 'Cr', amount: 1000 },
      ],
    });
    await Voucher.create({
      company: companyAId,
      branch: branchA2Id,
      voucherType: payVt._id,
      voucherNumber: 'PAYT-002',
      date: new Date('2026-06-16'),
      status: 'posted',
      totalDebit: 2500,
      totalCredit: 2500,
      entries: [
        { ledger: expLedger._id, type: 'Dr', amount: 2500 },
        { ledger: cashLedger._id, type: 'Cr', amount: 2500 },
      ],
    });
    await Budget.create({
      company: companyAId,
      name: 'Branch A1 Expense Budget',
      financialYear: '2026-27',
      periodType: 'Annual',
      startDate: new Date('2026-04-01'),
      endDate: new Date('2027-03-31'),
      allocations: [{ allocationType: 'ledger', ledger: expLedger._id, amount: 5000 }],
      status: 'active',
    });

    // Dual-role user (allowed branchA1Id only) sees only branchA1's 1000 actual, NOT branchA2's 2500
    const bvaRes = await request(app)
      .get(`/api/companies/${companyAId}/budgets/report/budget-vs-actual`)
      .set('Authorization', `Bearer ${dualRoleUserToken}`)
      .set('X-Active-Role-Context', 'erp');
    assert.equal(bvaRes.status, 200);
    const reportItems = bvaRes.body.data?.reportItems || [];
    assert.ok(reportItems.length >= 1);
    assert.equal(reportItems[0].actualAmount, 1000);

    // An FPO of another company is rejected on Branch update (403)
    const companyBFpo = await Fpo.create({
      fpoCode: 'FPO-SECB',
      fpoName: 'Company B Secure FPO',
      registeredUnder: 'Cooperative Societies Act',
      dateOfIncorporation: '2020-01-10',
      cinOrRegNo: 'SEC/COOP/2020/77',
      faceValuePerShare: 10,
      pan: 'AABCS7777F',
      tan: 'BPLS77777E',
      registeredAddress: 'Registered Road, Bhopal',
      officeAddress: 'Office Road, Bhopal',
      communicationAddress: 'Post Road, Bhopal',
      mobile: '9876577777',
      officialEmail: 'fpo.b@secco.in',
      company: companyBId,
    });
    const fpoMismatchRes = await request(app)
      .patch(`/api/branches/${branchA1Id}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        name: 'Rogue FPO Branch',
        fpoId: companyBFpo._id.toString(),
      });
    assert.equal(fpoMismatchRes.status, 403);

    // A company id is not an FPO Master record
    const companyAsFpoRes = await request(app)
      .patch(`/api/branches/${branchA1Id}`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({ name: 'Rogue FPO Branch', fpoId: companyBId });
    assert.equal(companyAsFpoRes.status, 404);

    // Role named "Accounts Supervisor" without breeder_* permissions is NOT classified as Breeder Supervisor
    const acctSupRole = await Role.create({
      name: 'Accounts Supervisor',
      key: `acct_sup_${companyAId}`,
      company: companyAId,
      permissions: ['ledgers.read', 'vouchers.read'],
      status: 'active',
    });
    const acctSupUser = await User.create({
      name: 'Accounts Supervisor Staff',
      email: 'acct.sup@secco.in',
      passwordHash: 'SecurePass123!',
      roles: [acctSupRole._id],
      assignedCompanies: [companyAId],
      allBranchesAccess: true,
      status: 'active',
    });
    const loginAcctSup = await request(app)
      .post('/api/auth/login')
      .send({ email: 'acct.sup@secco.in', password: 'SecurePass123!' });
    assert.equal(loginAcctSup.status, 200);
    assert.equal(loginAcctSup.body.data.user.isBreederSupervisor, false);
    assert.ok(acctSupUser._id);
  });

  test('6. Auth, JWT Claim Pinning, Logout Revocation & Immutable AuditLog Lockout', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff.a@secco.in', password: 'SecurePass123!' });
    assert.equal(loginRes.status, 200);
    const token = loginRes.body.data.token;

    const meBeforeLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(meBeforeLogout.status, 200);

    // Wrong issuer/audience JWT rejected even if signed with same secret
    const forgedClaimsToken = jwt.sign(
      { userId: fullUserCompanyAId, tv: 0, rv: 1 },
      env.jwtSecret,
      { algorithm: 'HS256', expiresIn: '1h', issuer: 'evil-issuer', audience: 'evil-aud' }
    );
    const forgedRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${forgedClaimsToken}`);
    assert.equal(forgedRes.status, 401);

    // Logout bumps tokenVersion server-side so old Bearer token immediately returns 401
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(logoutRes.status, 200);

    const meAfterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    assert.equal(meAfterLogout.status, 401);

    // Failed login creates immutable LOGIN_FAILED audit log and triggers lockout after 10 failures
    for (let i = 0; i < 10; i++) {
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'staff.a@secco.in', password: 'WrongPassword!' });
    }
    const lockedRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff.a@secco.in', password: 'SecurePass123!' });
    assert.equal(lockedRes.status, 429);
    assert.equal(lockedRes.body.error.code, 'ACCOUNT_LOCKED');

    const failedAuditCount = await AuditLog.countDocuments({
      action: 'LOGIN_FAILED',
      targetId: fullUserCompanyAId,
    });
    assert.ok(failedAuditCount >= 1);

    const sampleAudit = await AuditLog.findOne({ action: 'LOGIN_FAILED' });
    await assert.rejects(
      async () => AuditLog.updateOne({ _id: sampleAudit._id }, { $set: { reason: 'Tampered' } }),
      /immutable/i
    );
    await assert.rejects(
      async () => AuditLog.deleteOne({ _id: sampleAudit._id }),
      /immutable/i
    );
  });

  test('7. Input, XSS, ReDoS, NoSQL Operator Strip & Mass Assignment Protection', async () => {
    // NoSQL operator stripped cleanly & regex special characters escaped without crash
    const regexSearchRes = await request(app)
      .get(`/api/companies/${companyAId}/vendors?search=(([a-z%2B]+)+)$`)
      .set('Authorization', `Bearer ${adminAToken}`);
    assert.equal(regexSearchRes.status, 200);

    // Cross-company body companyId mismatch is rejected (403)
    const mismatchContractorRes = await request(app)
      .post(`/api/companies/${companyAId}/contractors`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        contractorName: 'Cross Company Attempt',
        companyId: companyBId,
        status: 'Active',
      });
    assert.equal(mismatchContractorRes.status, 403);

    // Mass assignment on Contractor create: supplied contractorCode is ignored and auto-allocated
    const createContractorRes = await request(app)
      .post(`/api/companies/${companyAId}/contractors`)
      .set('Authorization', `Bearer ${adminAToken}`)
      .send({
        contractorName: 'Safe Hardened Contractor',
        contractorCode: 'HACK-9999',
        status: 'Active',
      });
    assert.equal(createContractorRes.status, 201);
    const createdContractor = createContractorRes.body.data?.contractor || createContractorRes.body.data;
    assert.notEqual(createdContractor.contractorCode, 'HACK-9999');
    assert.equal(String(createdContractor.companyId), companyAId);

    const dbContractor = await Contractor.findById(createdContractor._id).lean();
    assert.equal(String(dbContractor.companyId), companyAId);

    // Unsafe attachment types (HTML / SVG XSS) & javascript: website rejected
    assert.throws(
      () =>
        sanitizeAttachment({
          fileName: 'xss.svg',
          mimeType: 'image/svg+xml',
          size: 120,
          dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
        }),
      /Unsupported or unsafe attachment/i
    );
    assert.throws(
      () =>
        sanitizeAttachment({
          fileName: 'evil.html',
          mimeType: 'text/html',
          size: 120,
          dataUrl: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==',
        }),
      /Unsupported or unsafe attachment/i
    );
    const badWebsite = validateOptionalWebsite('javascript:alert(1)');
    assert.equal(badWebsite.valid, false);
  });
});
