import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Phase 1: Hybrid Branch Accounting Architecture & Authorization', () => {
  let superAdminToken;
  let companyAdminToken;
  let indoreAccountantToken;
  let bangaloreAccountantToken;
  let unassignedUserToken;

  let testCompanyId;
  let otherCompanyId;
  let indoreBranchId;
  let bangaloreBranchId;
  let otherCompanyBranchId;

  let companyAdminRole;
  let accountantRole;
  let viewerRole;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

    // 1. Super Admin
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

    // 2. Roles
    companyAdminRole = await Role.findOne({ key: 'company_admin' });
    accountantRole = await Role.findOne({ key: 'accountant' });
    viewerRole = await Role.findOne({ key: 'viewer' });

    // 3. Test Company: Pratibimb of Innovation
    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Pratibimb of Innovation P1',
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Indore',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    testCompanyId = compRes.body.data.company._id;

    // 4. Secondary Company for cross-company isolation tests
    const otherCompRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Unrelated Subsidiary P1',
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    otherCompanyId = otherCompRes.body.data.company._id;

    // 5. Create Branches: Indore and Bangalore under Pratibimb of Innovation
    const indoreRes = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Pratibimb Indore Branch',
        code: 'P1-IND',
        city: 'Indore',
        state: 'Madhya Pradesh',
        isPrimary: true,
      });
    indoreBranchId = indoreRes.body.data.branch._id;

    const blrRes = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bangalore Tech Park Branch',
        code: 'P1-BLR',
        city: 'Bangalore',
        state: 'Karnataka',
        isPrimary: false,
      });
    bangaloreBranchId = blrRes.body.data.branch._id;

    // Create branch under other company
    const otherBrRes = await request(app)
      .post(`/api/companies/${otherCompanyId}/branches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Mumbai Head Office',
        code: 'P1-MUM',
        city: 'Mumbai',
        state: 'Maharashtra',
      });
    otherCompanyBranchId = otherBrRes.body.data.branch._id;

    // 6. Create Users for testing Phase 1
    // A. Company Admin: allBranchesAccess = true
    const caUser = new User({
      name: 'P1 Company Administrator',
      email: 'ca@pratibimb-p1.local',
      passwordHash: 'Password123!',
      roles: [companyAdminRole._id],
      assignedCompanies: [testCompanyId],
      allBranchesAccess: true,
      status: 'active',
    });
    await caUser.save();
    companyAdminToken = generateToken(caUser);

    // B. Indore Accountant: only assigned to Indore branch
    const indoreUser = new User({
      name: 'Indore Branch Accountant',
      email: 'indore@pratibimb-p1.local',
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [testCompanyId],
      assignedBranches: [indoreBranchId],
      defaultBranch: indoreBranchId,
      allBranchesAccess: false,
      status: 'active',
    });
    await indoreUser.save();
    indoreAccountantToken = generateToken(indoreUser);

    // C. Bangalore Accountant: only assigned to Bangalore branch
    const blrUser = new User({
      name: 'Bangalore Branch Accountant',
      email: 'bangalore@pratibimb-p1.local',
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [testCompanyId],
      assignedBranches: [bangaloreBranchId],
      defaultBranch: bangaloreBranchId,
      allBranchesAccess: false,
      status: 'active',
    });
    await blrUser.save();
    bangaloreAccountantToken = generateToken(blrUser);

    // D. Unassigned User: assigned to company, but NO branches assigned
    const unassignedUser = new User({
      name: 'Unassigned Viewer',
      email: 'unassigned@pratibimb-p1.local',
      passwordHash: 'Password123!',
      roles: [viewerRole._id],
      assignedCompanies: [testCompanyId],
      assignedBranches: [],
      allBranchesAccess: false,
      status: 'active',
    });
    await unassignedUser.save();
    unassignedUserToken = generateToken(unassignedUser);
  });

  after(async () => {
    // Cleanup test data
    await User.deleteMany({ email: /@pratibimb-p1\.local$/ });
    await Branch.deleteMany({ _id: { $in: [indoreBranchId, bangaloreBranchId, otherCompanyBranchId] } });
    await Company.deleteMany({ _id: { $in: [testCompanyId, otherCompanyId] } });
    await disconnectDB();
  });

  test('1. Company Admin sees all authorized branches with canAccessAll = true', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.canAccessAll, true);
    assert.equal(res.body.data.allBranchesAccess, true);

    const branchIds = res.body.data.branches.map((b) => b._id.toString());
    assert.ok(branchIds.includes(indoreBranchId.toString()), 'Must contain Indore branch');
    assert.ok(branchIds.includes(bangaloreBranchId.toString()), 'Must contain Bangalore branch');
  });

  test('2. Indore Branch Accountant sees ONLY assigned Indore branch (Bangalore is excluded)', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.canAccessAll, false, 'Branch user must not have canAccessAll');

    const branchIds = res.body.data.branches.map((b) => b._id.toString());
    assert.equal(branchIds.length, 1, 'Indore accountant must only receive 1 branch');
    assert.ok(branchIds.includes(indoreBranchId.toString()), 'Must contain Indore branch');
    assert.ok(!branchIds.includes(bangaloreBranchId.toString()), 'Must NOT contain Bangalore branch');
  });

  test('3. Bangalore Branch Accountant sees ONLY assigned Bangalore branch (Indore is excluded)', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${bangaloreAccountantToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.canAccessAll, false);

    const branchIds = res.body.data.branches.map((b) => b._id.toString());
    assert.equal(branchIds.length, 1);
    assert.ok(branchIds.includes(bangaloreBranchId.toString()), 'Must contain Bangalore branch');
    assert.ok(!branchIds.includes(indoreBranchId.toString()), 'Must NOT contain Indore branch');
  });

  test('4. User without assigned branches receives empty branch list (never granted branch access merely for company access)', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${unassignedUserToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.canAccessAll, false);
    assert.equal(res.body.data.branches.length, 0, 'Unassigned user must receive empty branches array');
  });

  test('5. Unauthorized branch access returns HTTP 403 Forbidden', async () => {
    // Indore accountant attempting to validate access to Bangalore branch
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/${bangaloreBranchId}/validate-access`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(res.status, 403);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'FORBIDDEN');

    // Indore accountant attempting to fetch Bangalore branch details directly
    const getRes = await request(app)
      .get(`/api/branches/${bangaloreBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(getRes.status, 403);
    assert.equal(getRes.body.success, false);
  });

  test('6. Authorized branch access succeeds with HTTP 200', async () => {
    // Indore accountant validating access to Indore branch
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/${indoreBranchId}/validate-access`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.authorized, true);
    assert.equal(res.body.data.branchId, indoreBranchId.toString());
  });

  test('7. Consolidated view (All Branches) is permitted for Company Admin and rejected for Branch Accountant', async () => {
    // Company Admin requests consolidated access (branchId = null / empty)
    const adminRes = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/null/validate-access`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.body.data.authorized, true);
    assert.equal(adminRes.body.data.isConsolidated, true);

    // Branch Accountant requests consolidated access (not authorized for all branches)
    const accountantRes = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/null/validate-access`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(accountantRes.status, 403);
    assert.equal(accountantRes.body.success, false);
    assert.equal(accountantRes.body.error.code, 'FORBIDDEN');
  });

  test('8. Branch belonging to another company returns HTTP 400 Bad Request', async () => {
    // Even Company Admin cannot access Mumbai branch under Pratibimb of Innovation (mismatched company)
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/${otherCompanyBranchId}/validate-access`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'INVALID_BRANCH_COMPANY');
  });

  test('9. Existing company-level operations remain functional without disruption', async () => {
    // List companies
    const compList = await request(app)
      .get('/api/companies')
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(compList.status, 200);
    assert.ok(Array.isArray(compList.body.data.companies));

    // Get company details
    const compGet = await request(app)
      .get(`/api/companies/${testCompanyId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(compGet.status, 200);
    assert.equal(compGet.body.data.company.name, 'Pratibimb of Innovation P1');
  });

  test('10. User Management API persists branch access and rejects privilege escalation', async () => {
    // Branch accountant attempts to create a user with allBranchesAccess: true -> must fail with 403
    const escalationRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${indoreAccountantToken}`)
      .send({
        name: 'Escalated User',
        email: 'escalate@pratibimb-p1.local',
        password: 'Password123!',
        roles: [accountantRole._id],
        allBranchesAccess: true,
      });

    assert.equal(escalationRes.status, 403);

    // Super Admin creates a user with assigned branches and default branch
    const createRes = await request(app)
      .post('/api/users')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Managed Branch User',
        email: 'managed@pratibimb-p1.local',
        password: 'Password123!',
        roles: [accountantRole._id],
        assignedCompanies: [testCompanyId],
        assignedBranches: [bangaloreBranchId],
        defaultBranch: bangaloreBranchId,
        allBranchesAccess: false,
      });

    assert.equal(createRes.status, 201);
    const createdUserId = createRes.body.data.user._id;

    // Verify stored fields via GET /api/users/:id
    const userRes = await request(app)
      .get(`/api/users/${createdUserId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(userRes.status, 200);
    assert.equal(userRes.body.data.user.allBranchesAccess, false);
    assert.equal(userRes.body.data.user.assignedBranches.length, 1);
    assert.equal(userRes.body.data.user.assignedBranches[0]._id.toString(), bangaloreBranchId.toString());
    assert.equal(userRes.body.data.user.defaultBranch._id.toString(), bangaloreBranchId.toString());

    // Clean up created user
    await User.findByIdAndDelete(createdUserId);
  });
});
