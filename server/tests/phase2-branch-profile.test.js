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

describe('Phase 2: Branch Profile & Statutory Details', () => {
  let superAdminToken;
  let companyAdminToken;
  let indoreAccountantToken;
  let unauthorizedUserToken;

  let testCompanyId;
  let existingPhase1BranchId;
  let createdBranchId;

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
    const companyAdminRole = await Role.findOne({ key: 'company_admin' });
    const accountantRole = await Role.findOne({ key: 'accountant' });
    const viewerRole = await Role.findOne({ key: 'viewer' });

    // 3. Test Company
    let testCompany = await Company.findOne({ name: 'Phase2 Statutory Test Corp' });
    if (!testCompany) {
      const compRes = await request(app)
        .post('/api/companies')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          name: 'Phase2 Statutory Test Corp',
          mailingName: 'Phase2 Statutory Test Corp',
          currency: 'INR',
          country: 'India',
          state: 'Madhya Pradesh',
          city: 'Indore',
          financialYearFrom: '2026-04-01',
          booksBeginningFrom: '2026-04-01',
        });
      testCompany = compRes.body.data.company;
    }
    testCompanyId = (testCompany._id || testCompany.id).toString();

    // 4. Pre-existing branch from Phase 1 (backward compatibility check)
    let legacyBranch = await Branch.findOne({ company: testCompanyId, code: 'LEGACY01' });
    if (!legacyBranch) {
      legacyBranch = await Branch.create({
        company: testCompanyId,
        name: 'Legacy Indore Office',
        code: 'LEGACY01',
        city: 'Indore',
        state: 'Madhya Pradesh',
        status: 'active',
        isPrimary: true,
      });
    }
    existingPhase1BranchId = legacyBranch._id.toString();

    // 5. Company Admin User
    let companyAdmin = await User.findOne({ email: 'phase2_admin@fids.local' }).populate('roles');
    if (!companyAdmin) {
      companyAdmin = await User.create({
        name: 'Phase2 Company Admin',
        email: 'phase2_admin@fids.local',
        passwordHash: 'AdminPassword123!',
        roles: [companyAdminRole._id],
        assignedCompanies: [testCompanyId],
        allBranchesAccess: true,
        status: 'active',
      });
      companyAdmin = await User.findById(companyAdmin._id).populate('roles');
    }
    companyAdminToken = generateToken(companyAdmin);

    // 6. Branch Accountant (Assigned only to existingPhase1BranchId)
    let indoreAccountant = await User.findOne({ email: 'phase2_indore_acct@fids.local' }).populate('roles');
    if (!indoreAccountant) {
      indoreAccountant = await User.create({
        name: 'Phase2 Indore Accountant',
        email: 'phase2_indore_acct@fids.local',
        passwordHash: 'Password123!',
        roles: [accountantRole._id],
        assignedCompanies: [testCompanyId],
        assignedBranches: [existingPhase1BranchId],
        defaultBranch: existingPhase1BranchId,
        allBranchesAccess: false,
        status: 'active',
      });
      indoreAccountant = await User.findById(indoreAccountant._id).populate('roles');
    }
    indoreAccountantToken = generateToken(indoreAccountant);

    // 7. Viewer User without branches.manage permission
    let viewerUser = await User.findOne({ email: 'phase2_viewer@fids.local' }).populate('roles');
    if (!viewerUser) {
      viewerUser = await User.create({
        name: 'Phase2 Read Only Viewer',
        email: 'phase2_viewer@fids.local',
        passwordHash: 'Password123!',
        roles: [viewerRole._id],
        assignedCompanies: [testCompanyId],
        assignedBranches: [existingPhase1BranchId],
        allBranchesAccess: false,
        status: 'active',
      });
      viewerUser = await User.findById(viewerUser._id).populate('roles');
    }
    unauthorizedUserToken = generateToken(viewerUser);
  });

  after(async () => {
    // Cleanup temporary branch records created in tests
    if (createdBranchId) {
      await Branch.findByIdAndDelete(createdBranchId);
    }
    await Branch.deleteMany({ company: testCompanyId, code: { $in: ['BHOPAL01', 'MP_REG01', 'KA_COMP01'] } });
    await disconnectDB();
  });

  // TEST 1: Create a branch without GST registration details (unregistered)
  test('1. Create an unregistered branch without GST registration details', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Bhopal Operations Center',
        code: 'BHOPAL01',
        city: 'Bhopal',
        state: 'Madhya Pradesh',
        country: 'India',
        pinCode: '462001',
        phone: '+91 755 1234567',
        email: 'bhopal@fids.local',
      });

    assert.equal(res.status, 201, `Failed with: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.branch.name, 'Bhopal Operations Center');
    assert.equal(res.body.data.branch.code, 'BHOPAL01');
    assert.equal(res.body.data.branch.gstRegistrationType, 'Unregistered');
    assert.equal(res.body.data.branch.gstin, '');
    assert.equal(res.body.data.branch.stateCode, '23', 'State code should auto-resolve from Madhya Pradesh');
    assert.equal(res.body.data.branch.pan, '');
    assert.equal(res.body.data.branch.gstRegistrationDate, null);
  });

  // TEST 2: Create a GST-registered branch with valid GSTIN and state code
  test('2. Create GST-registered branches (MP with 23, KA with 29)', async () => {
    // 2a. Madhya Pradesh regular branch
    const resMP = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Indore Super Complex',
        code: 'MP_REG01',
        city: 'Indore',
        state: 'Madhya Pradesh',
        gstRegistrationType: 'Regular',
        gstin: '23AABCP1234F1Z5',
        phone: '+91 731 2000000',
        email: 'indore.reg@fids.local',
      });

    assert.equal(resMP.status, 201);
    assert.equal(resMP.body.data.branch.gstRegistrationType, 'Regular');
    assert.equal(resMP.body.data.branch.gstin, '23AABCP1234F1Z5');
    assert.equal(resMP.body.data.branch.stateCode, '23');
    assert.equal(resMP.body.data.branch.pan, 'AABCP1234F', 'PAN should be auto-extracted from GSTIN');

    // 2b. Karnataka composition branch
    const resKA = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Bangalore Tech Park',
        code: 'KA_COMP01',
        city: 'Bangalore',
        state: 'Karnataka',
        gstRegistrationType: 'Composition',
        gstin: '29AABCP1234F1Z5',
      });

    assert.equal(resKA.status, 201);
    assert.equal(resKA.body.data.branch.gstRegistrationType, 'Composition');
    assert.equal(resKA.body.data.branch.gstin, '29AABCP1234F1Z5');
    assert.equal(resKA.body.data.branch.stateCode, '29');
    assert.equal(resKA.body.data.branch.pan, 'AABCP1234F');
  });

  // TEST 3: Save and reopen the branch to confirm persistence
  test('3. Save, update and reopen branch to verify persistence in MongoDB', async () => {
    // Fetch newly created MP branch
    const branchRecord = await Branch.findOne({ company: testCompanyId, code: 'MP_REG01' });
    assert.ok(branchRecord, 'MP branch should exist');
    createdBranchId = branchRecord._id.toString();

    // Fetch via GET /api/branches/:id
    const fetchRes = await request(app)
      .get(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(fetchRes.status, 200);
    assert.equal(fetchRes.body.data.branch.gstin, '23AABCP1234F1Z5');
    assert.equal(fetchRes.body.data.branch.stateCode, '23');
    assert.equal(fetchRes.body.data.branch.pan, 'AABCP1234F');

    // Update with registration date
    const updateRes = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        gstRegistrationDate: '2023-07-01T00:00:00.000Z',
        address: 'Vijay Nagar Square, Indore',
      });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.branch.address, 'Vijay Nagar Square, Indore');
    assert.ok(updateRes.body.data.branch.gstRegistrationDate);

    // Reopen from DB directly to verify persistence
    const reloaded = await Branch.findById(createdBranchId).lean();
    assert.equal(reloaded.gstin, '23AABCP1234F1Z5');
    assert.equal(reloaded.stateCode, '23');
    assert.equal(reloaded.pan, 'AABCP1234F');
    assert.equal(reloaded.address, 'Vijay Nagar Square, Indore');
    assert.equal(new Date(reloaded.gstRegistrationDate).toISOString().slice(0, 10), '2023-07-01');
  });

  // TEST 4: Validate incorrect GSTIN formats
  test('4. Reject invalid GSTIN formats with HTTP 400', async () => {
    const invalidFormats = [
      'INVALID_GSTIN',
      '23AAAAA',
      '23AAAAA0000A1',
      '23AAAAA0000A1Z599',
      'XXAAAAA0000A1Z5',
    ];

    for (const badGstin of invalidFormats) {
      const res = await request(app)
        .post(`/api/companies/${testCompanyId}/branches`)
        .set('Authorization', `Bearer ${companyAdminToken}`)
        .send({
          name: 'Invalid GSTIN Branch',
          code: 'INV_GST01',
          state: 'Madhya Pradesh',
          gstin: badGstin,
        });

      assert.equal(res.status, 400, `Expected 400 for bad GSTIN '${badGstin}', got ${res.status}`);
      assert.equal(res.body.success, false);
      assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    }
  });

  // TEST 5: Validate GSTIN and state-code mismatch
  test('5. Reject GSTIN and state-code mismatch with HTTP 400', async () => {
    // 5a. GSTIN starting with 29 (KA) but state is Madhya Pradesh (23)
    const resStateMismatch = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Mismatched State Branch',
        code: 'MISMATCH01',
        state: 'Madhya Pradesh',
        gstin: '29AABCP1234F1Z5',
      });

    assert.equal(resStateMismatch.status, 400);
    assert.match(resStateMismatch.body.error.message, /does not match/i);

    // 5b. Explicit stateCode: '27' (MH) with GSTIN starting with '23'
    const resCodeMismatch = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Mismatched Code Branch',
        code: 'MISMATCH02',
        stateCode: '27',
        gstin: '23AABCP1234F1Z5',
      });

    assert.equal(resCodeMismatch.status, 400);
    assert.match(resCodeMismatch.body.error.message, /does not match/i);
  });

  // TEST 6: Confirm unauthorized users cannot edit branch statutory details
  test('6. Confirm unauthorized users cannot modify branch statutory details', async () => {
    // 6a. User without branches.manage permission gets 403
    const viewerRes = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${unauthorizedUserToken}`)
      .send({
        gstin: '23AABCP1234F1Z5',
        stateCode: '23',
      });

    assert.equal(viewerRes.status, 403, `Expected 403 for viewer, got ${viewerRes.status}`);

    // 6b. Branch accountant not assigned to this branch gets 403
    const accountantRes = await request(app)
      .patch(`/api/branches/${createdBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`)
      .send({
        gstRegistrationType: 'Composition',
      });

    assert.equal(accountantRes.status, 403, `Expected 403 for unauthorized branch user, got ${accountantRes.status}`);
  });

  // TEST 7: Confirm Phase 1 branch selector and permissions still work
  test('7. Confirm Phase 1 branch selector and authorization continue working', async () => {
    // 7a. Consolidated view access validation endpoint
    const adminConsolidatedRes = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/validate-access`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(adminConsolidatedRes.status, 200);
    assert.equal(adminConsolidatedRes.body.data.isConsolidated, true);

    const accountantConsolidatedRes = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/validate-access`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);
    assert.equal(accountantConsolidatedRes.status, 403, 'Branch accountant must not access consolidated view');

    // 7b. Branch-specific access validation endpoint
    const authorizedBranchRes = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/${existingPhase1BranchId}/validate-access`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);
    assert.equal(authorizedBranchRes.status, 200);
    assert.equal(authorizedBranchRes.body.data.authorized, true);

    const unauthorizedBranchRes = await request(app)
      .get(`/api/companies/${testCompanyId}/branches/${createdBranchId}/validate-access`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);
    assert.equal(unauthorizedBranchRes.status, 403);

    // 7c. Listing branches returns canAccessAll and branch lists accurately
    const listRes = await request(app)
      .get(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.canAccessAll, false);
    assert.equal(listRes.body.data.branches.length, 1);
    assert.equal(listRes.body.data.branches[0]._id.toString(), existingPhase1BranchId);
  });

  // TEST 8: Confirm existing branch data and accounting records remain unchanged
  test('8. Confirm existing branch data and backward compatibility are preserved', async () => {
    const legacyBranch = await Branch.findById(existingPhase1BranchId).lean();
    assert.ok(legacyBranch);
    assert.equal(legacyBranch.name, 'Legacy Indore Office');
    assert.equal(legacyBranch.code, 'LEGACY01');
    assert.equal(legacyBranch.isPrimary, true);
    assert.equal(legacyBranch.status, 'active');
    // Pre-existing branches retain their default statutory fields safely without null pointer errors
    assert.equal(legacyBranch.gstRegistrationType, 'Unregistered');
  });
});
