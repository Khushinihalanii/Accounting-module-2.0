import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import VoucherType from '../src/models/VoucherType.js';
import Ledger from '../src/models/Ledger.js';
import Voucher from '../src/models/Voucher.js';
import BranchVoucherNumbering from '../src/models/BranchVoucherNumbering.js';
import { connectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { migrateVoucherUniquenessIndex } from '../src/services/voucherIndexMigrationService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Phase 3: Branch-wise Voucher Numbering & Voucher Scoping', () => {
  let superAdminToken;
  let companyAdminToken;
  let indoreAccountantToken;
  let bangaloreAccountantToken;

  let testCompanyId;
  let indoreBranchId;
  let bangaloreBranchId;

  let paymentVoucherType;
  let receiptVoucherType;
  let journalVoucherType;

  let cashLedger;
  let bankLedger;
  let expenseLedger;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();
    await migrateVoucherUniquenessIndex();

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

    // 3. Test Company: Pratibimb Phase 3 Test
    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Pratibimb Phase3 Corp ${Date.now()}`,
        country: 'India',
        state: 'Madhya Pradesh',
        city: 'Indore',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    testCompanyId = compRes.body.data.company._id;

    // Seed voucher types and ledgers
    await seedCompanyPredefinedVoucherTypes(testCompanyId);
    await seedCompanyPredefinedLedgers(testCompanyId);

    paymentVoucherType = await VoucherType.findOne({ company: testCompanyId, category: 'Payment' });
    receiptVoucherType = await VoucherType.findOne({ company: testCompanyId, category: 'Receipt' });
    journalVoucherType = await VoucherType.findOne({ company: testCompanyId, category: 'Journal' });

    cashLedger = await Ledger.findOne({ company: testCompanyId, name: 'Cash' });
    bankLedger = await Ledger.findOne({ company: testCompanyId, name: { $regex: /bank/i } });
    if (!bankLedger) {
      bankLedger = cashLedger;
    }
    expenseLedger = await Ledger.findOne({ company: testCompanyId, name: { $regex: /rent|expense|salary/i } });
    if (!expenseLedger) {
      // Find any non-cash ledger
      expenseLedger = await Ledger.findOne({ company: testCompanyId, _id: { $ne: cashLedger._id } });
    }

    // 4. Create Indore and Bangalore branches
    const indoreRes = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Pratibimb Indore Branch',
        code: 'P3-IND',
        city: 'Indore',
        state: 'Madhya Pradesh',
        stateCode: '23',
        status: 'active',
        isPrimary: true,
      });
    indoreBranchId = indoreRes.body.data.branch._id;

    const bangaloreRes = await request(app)
      .post(`/api/companies/${testCompanyId}/branches`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bangalore Tech Park Branch',
        code: 'P3-BLR',
        city: 'Bengaluru',
        state: 'Karnataka',
        stateCode: '29',
        status: 'active',
        isPrimary: false,
      });
    bangaloreBranchId = bangaloreRes.body.data.branch._id;

    // 5. Company Admin User
    const companyAdmin = await User.create({
      name: 'P3 Company Admin',
      email: `admin_p3_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [companyAdminRole._id],
      assignedCompanies: [testCompanyId],
      allBranchesAccess: true,
      status: 'active',
    });
    companyAdminToken = generateToken(await User.findById(companyAdmin._id).populate('roles'));

    // 6. Indore Accountant User
    const indoreUser = await User.create({
      name: 'Indore Accountant',
      email: `indore_p3_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [testCompanyId],
      assignedBranches: [indoreBranchId],
      defaultBranch: indoreBranchId,
      allBranchesAccess: false,
      status: 'active',
    });
    indoreAccountantToken = generateToken(await User.findById(indoreUser._id).populate('roles'));

    // 7. Bangalore Accountant User
    const blrUser = await User.create({
      name: 'Bangalore Accountant',
      email: `blr_p3_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [testCompanyId],
      assignedBranches: [bangaloreBranchId],
      defaultBranch: bangaloreBranchId,
      allBranchesAccess: false,
      status: 'active',
    });
    bangaloreAccountantToken = generateToken(await User.findById(blrUser._id).populate('roles'));
  });

  after(async () => {
    if (testCompanyId) {
      await Voucher.deleteMany({ company: testCompanyId });
      await BranchVoucherNumbering.deleteMany({ company: testCompanyId });
      await Branch.deleteMany({ company: testCompanyId });
      await Ledger.deleteMany({ company: testCompanyId });
      await VoucherType.deleteMany({ company: testCompanyId });
      await Company.findByIdAndDelete(testCompanyId);
    }
  });

  // TEST 1: Numbering Configuration APIs
  test('1. Configure and fetch branch-specific voucher numbering series via API', async () => {
    try {
      // Configure Indore Payment numbering: IND/PAY/001
      const updateRes = await request(app)
        .put(`/api/companies/${testCompanyId}/branch-voucher-numbering/${indoreBranchId}/${paymentVoucherType._id}`)
        .set('Authorization', `Bearer ${companyAdminToken}`)
        .send({
          prefix: 'IND/PAY/',
          suffix: '',
          startingNumber: 1,
          widthOfNumericalPart: 3,
          prefillWithZero: true,
          numberingMethod: 'Automatic',
          preventDuplicates: true,
          isActive: true,
        });

      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.success, true);
      const series = updateRes.body.data.series;
      assert.equal(series.prefix, 'IND/PAY/');
      assert.equal(series.widthOfNumericalPart, 3);
      assert.equal(series.startingNumber, 1);

      // Configure Bangalore Payment numbering: BLR/PAY/001
      const blrPut = await request(app)
        .put(`/api/companies/${testCompanyId}/branch-voucher-numbering/${bangaloreBranchId}/${paymentVoucherType._id}`)
        .set('Authorization', `Bearer ${companyAdminToken}`)
        .send({
          prefix: 'BLR/PAY/',
          startingNumber: 1,
          widthOfNumericalPart: 3,
          prefillWithZero: true,
          numberingMethod: 'Automatic',
          preventDuplicates: true,
          isActive: true,
        });

      assert.equal(blrPut.status, 200);

      // Configure Indore Receipt numbering: IND/REC/001
      await request(app)
        .put(`/api/companies/${testCompanyId}/branch-voucher-numbering/${indoreBranchId}/${receiptVoucherType._id}`)
        .set('Authorization', `Bearer ${companyAdminToken}`)
        .send({
          prefix: 'IND/REC/',
          startingNumber: 1,
          widthOfNumericalPart: 3,
          prefillWithZero: true,
          numberingMethod: 'Automatic',
          preventDuplicates: true,
          isActive: true,
        });

      // List branch voucher numbering configs for Indore
      const listRes = await request(app)
        .get(`/api/companies/${testCompanyId}/branch-voucher-numbering/${indoreBranchId}`)
        .set('Authorization', `Bearer ${companyAdminToken}`);

      assert.equal(listRes.status, 200);
      assert.ok(Array.isArray(listRes.body.data.series));
      assert.ok(listRes.body.data.series.length >= 2);
    } catch (err) {
      console.error('TEST 1 CAUGHT ERROR:', err);
      throw err;
    }
  });

  // TEST 2: Next voucher number preview safety (does not consume numbers)
  test('2. Next voucher number preview generates correctly per branch without consuming numbers', async () => {
    // Preview Indore Payment
    const res1 = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&branchId=${indoreBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(res1.status, 200);
    assert.equal(res1.body.data.nextNumber, 'IND/PAY/001');

    // Call again to verify it was NOT consumed
    const res2 = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&branchId=${indoreBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(res2.body.data.nextNumber, 'IND/PAY/001');

    // Preview Bangalore Payment
    const resBLR = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&branchId=${bangaloreBranchId}`)
      .set('Authorization', `Bearer ${bangaloreAccountantToken}`);

    assert.equal(resBLR.body.data.nextNumber, 'BLR/PAY/001');
  });

  // TEST 3 & 4: Independent branch-wise voucher creation
  test('3. Indore Payment voucher creation allocates IND/PAY/001 and advances sequence', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`)
      .set('X-Branch-Id', indoreBranchId)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-10',
        narration: 'Indore office expense payment',
        status: 'posted',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 1500 },
          { ledger: cashLedger._id, type: 'Cr', amount: 1500 },
        ],
      });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.voucher.voucherNumber, 'IND/PAY/001');
    const actualIndoreBranch = createRes.body.data.voucher.branch?._id || createRes.body.data.voucher.branch;
    assert.equal(actualIndoreBranch.toString(), indoreBranchId);

    // Next number for Indore should now be IND/PAY/002
    const nextIndore = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&branchId=${indoreBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);
    assert.equal(nextIndore.body.data.nextNumber, 'IND/PAY/002');

    // Bangalore next number should still remain BLR/PAY/001
    const nextBLR = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&branchId=${bangaloreBranchId}`)
      .set('Authorization', `Bearer ${bangaloreAccountantToken}`);
    assert.equal(nextBLR.body.data.nextNumber, 'BLR/PAY/001');
  });

  test('4. Bangalore Payment voucher creation allocates BLR/PAY/001 independently', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${bangaloreAccountantToken}`)
      .set('X-Branch-Id', bangaloreBranchId)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-12',
        narration: 'Bangalore office supplies payment',
        status: 'posted',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 2500 },
          { ledger: cashLedger._id, type: 'Cr', amount: 2500 },
        ],
      });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.voucher.voucherNumber, 'BLR/PAY/001');
    const actualBLRBranch = createRes.body.data.voucher.branch?._id || createRes.body.data.voucher.branch;
    assert.equal(actualBLRBranch.toString(), bangaloreBranchId);
  });

  // TEST 5: Independent numbering across different voucher types in same branch
  test('5. Different voucher types maintain independent numbering within the same branch', async () => {
    const recRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`)
      .set('X-Branch-Id', indoreBranchId)
      .send({
        voucherType: receiptVoucherType._id,
        date: '2026-05-18',
        narration: 'Client receipt at Indore',
        status: 'posted',
        entries: [
          { ledger: cashLedger._id, type: 'Dr', amount: 4000 },
          { ledger: expenseLedger._id, type: 'Cr', amount: 4000 },
        ],
      });

    assert.equal(recRes.status, 201);
    assert.equal(recRes.body.data.voucher.voucherNumber, 'IND/REC/001');

    // Payment in Indore next number remains IND/PAY/002
    const payNext = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&branchId=${indoreBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);
    assert.equal(payNext.body.data.nextNumber, 'IND/PAY/002');
  });

  // TEST 6: Same voucher number allowed across different branches
  test('6. Identical voucher number allowed across different branches (PAY-999 in Indore & Bangalore)', async () => {
    // Create PAY-999 in Indore
    const v1 = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Branch-Id', indoreBranchId)
      .send({
        voucherType: paymentVoucherType._id,
        voucherNumber: 'PAY-999',
        date: '2026-05-15',
        narration: 'Indore shared series test',
        status: 'draft',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 500 },
          { ledger: cashLedger._id, type: 'Cr', amount: 500 },
        ],
      });
    assert.equal(v1.status, 201);
    assert.equal(v1.body.data.voucher.voucherNumber, 'PAY-999');

    // Create same PAY-999 in Bangalore
    const v2 = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Branch-Id', bangaloreBranchId)
      .send({
        voucherType: paymentVoucherType._id,
        voucherNumber: 'PAY-999',
        date: '2026-05-15',
        narration: 'Bangalore shared series test',
        status: 'draft',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 800 },
          { ledger: cashLedger._id, type: 'Cr', amount: 800 },
        ],
      });
    assert.equal(v2.status, 201);
    assert.equal(v2.body.data.voucher.voucherNumber, 'PAY-999');
    assert.notEqual(v1.body.data.voucher._id, v2.body.data.voucher._id);
  });

  // TEST 7: Duplicate voucher number rejected within the same branch and voucher type
  test('7. Duplicate voucher number rejected within the same branch and voucher type (HTTP 409)', async () => {
    const dupRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Branch-Id', indoreBranchId)
      .send({
        voucherType: paymentVoucherType._id,
        voucherNumber: 'PAY-999', // Already exists in Indore
        date: '2026-05-16',
        narration: 'Duplicate attempt in Indore',
        status: 'draft',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 300 },
          { ledger: cashLedger._id, type: 'Cr', amount: 300 },
        ],
      });

    assert.equal(dupRes.status, 409);
    assert.equal(dupRes.body.error.code, 'DUPLICATE_VOUCHER_NUMBER');
  });

  // TEST 8: Concurrency-safe voucher creation
  test('8. Concurrent voucher creation does not generate duplicate numbers', async () => {
    const concurrentRequests = Array.from({ length: 4 }).map((_, i) =>
      request(app)
        .post(`/api/companies/${testCompanyId}/vouchers`)
        .set('Authorization', `Bearer ${bangaloreAccountantToken}`)
        .set('X-Branch-Id', bangaloreBranchId)
        .send({
          voucherType: paymentVoucherType._id,
          date: '2026-05-20',
          narration: `Concurrent test payment #${i + 1}`,
          status: 'posted',
          entries: [
            { ledger: expenseLedger._id, type: 'Dr', amount: 100 * (i + 1) },
            { ledger: cashLedger._id, type: 'Cr', amount: 100 * (i + 1) },
          ],
        })
    );

    const responses = await Promise.all(concurrentRequests);
    const voucherNumbers = new Set();

    for (const res of responses) {
      assert.equal(res.status, 201, `Failed with: ${JSON.stringify(res.body)}`);
      const vNum = res.body.data.voucher.voucherNumber;
      assert.ok(vNum.startsWith('BLR/PAY/'));
      assert.ok(!voucherNumbers.has(vNum), `Duplicate voucher number generated: ${vNum}`);
      voucherNumbers.add(vNum);
    }

    assert.equal(voucherNumbers.size, 4);
  });

  // TEST 9: Branch-scoped voucher listing
  test('9. Branch-specific voucher listing returns only that branchs vouchers', async () => {
    // Indore Accountant listing
    const indoreList = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(indoreList.status, 200);
    assert.ok(indoreList.body.data.vouchers.length > 0);
    for (const v of indoreList.body.data.vouchers) {
      const bId = v.branch?._id || v.branch;
      assert.equal(bId?.toString(), indoreBranchId);
    }

    // Bangalore Accountant listing
    const blrList = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${bangaloreAccountantToken}`);

    assert.equal(blrList.status, 200);
    assert.ok(blrList.body.data.vouchers.length > 0);
    for (const v of blrList.body.data.vouchers) {
      const bId = v.branch?._id || v.branch;
      assert.equal(bId?.toString(), bangaloreBranchId);
    }
  });

  // TEST 10: Consolidated listing for authorized administrators
  test('10. Consolidated listing displays vouchers and branch names from all branches', async () => {
    const consolidatedRes = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers?branchId=all`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Branch-Id', 'all');

    assert.equal(consolidatedRes.status, 200);
    const vouchers = consolidatedRes.body.data.vouchers;
    assert.ok(vouchers.length >= 6);

    const hasIndore = vouchers.some((v) => (v.branch?._id || v.branch)?.toString() === indoreBranchId);
    const hasBangalore = vouchers.some((v) => (v.branch?._id || v.branch)?.toString() === bangaloreBranchId);

    assert.ok(hasIndore, 'Consolidated list must contain Indore vouchers');
    assert.ok(hasBangalore, 'Consolidated list must contain Bangalore vouchers');

    // Branch names must be populated
    const branchPopulated = vouchers.filter((v) => v.branch && typeof v.branch === 'object');
    assert.ok(branchPopulated.length > 0);
    assert.ok(branchPopulated[0].branch.name);
  });

  // TEST 11: Consolidated mode prevents voucher creation and posting
  test('11. Consolidated mode prevents voucher creation with HTTP 400 BRANCH_REQUIRED', async () => {
    const blockedRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .set('X-Branch-Id', 'all')
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-22',
        narration: 'Voucher creation in consolidated view should fail',
        branch: 'all',
        status: 'draft',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 100 },
          { ledger: cashLedger._id, type: 'Cr', amount: 100 },
        ],
      });

    assert.equal(blockedRes.status, 400);
    assert.equal(blockedRes.body.error.code, 'BRANCH_REQUIRED');
  });

  // TEST 12: Branch authorization security (HTTP 403)
  test('12. Branch users cannot access unassigned branch vouchers (HTTP 403 FORBIDDEN)', async () => {
    // Indore user trying to create voucher in Bangalore
    const forbiddenCreate = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`)
      .set('X-Branch-Id', bangaloreBranchId)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-22',
        narration: 'Indore user unauthorized in Bangalore',
        status: 'draft',
        entries: [
          { ledger: expenseLedger._id, type: 'Dr', amount: 200 },
          { ledger: cashLedger._id, type: 'Cr', amount: 200 },
        ],
      });

    assert.equal(forbiddenCreate.status, 403);
    assert.equal(forbiddenCreate.body.error.code, 'FORBIDDEN');

    // Indore user trying to fetch next number for Bangalore
    const forbiddenNext = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&branchId=${bangaloreBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(forbiddenNext.status, 403);
    assert.equal(forbiddenNext.body.error.code, 'FORBIDDEN');
  });

  // TEST 13: Backward compatibility with legacy vouchers (branch: null)
  test('13. Legacy vouchers with branch: null remain untouched and accessible in consolidated view', async () => {
    // Direct DB insertion of a legacy voucher with branch: null
    const legacyVoucher = await Voucher.create({
      company: testCompanyId,
      branch: null,
      voucherType: paymentVoucherType._id,
      voucherNumber: 'LEGACY-PAY-001',
      date: new Date('2026-04-05'),
      status: 'posted',
      narration: 'Pre-existing legacy voucher before branch architecture',
      entries: [
        { ledger: expenseLedger._id, type: 'Dr', amount: 999 },
        { ledger: cashLedger._id, type: 'Cr', amount: 999 },
      ],
    });

    assert.ok(legacyVoucher._id);
    assert.equal(legacyVoucher.branch, null);

    // Fetch in consolidated view
    const consolidated = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers?branchId=all`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(consolidated.status, 200);
    const foundLegacy = consolidated.body.data.vouchers.find((v) => v.voucherNumber === 'LEGACY-PAY-001');
    assert.ok(foundLegacy, 'Legacy voucher must appear in consolidated view');
    assert.equal(foundLegacy.branch, null);

    // Update legacy voucher without breaking branch: null
    const updateRes = await request(app)
      .patch(`/api/companies/${testCompanyId}/vouchers/${legacyVoucher._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        narration: 'Updated legacy voucher narration',
      });

    assert.equal(updateRes.status, 200);
    const refreshed = await Voucher.findById(legacyVoucher._id);
    assert.equal(refreshed.narration, 'Updated legacy voucher narration');
    assert.equal(refreshed.branch, null);
  });

  // TEST 14: Day Book branch filtering
  test('14. Day Book report filters correctly by active branch and consolidates in all branches', async () => {
    // Day Book for Indore branch only
    const indoreDayBook = await request(app)
      .get(`/api/companies/${testCompanyId}/reports/day-book?branchId=${indoreBranchId}`)
      .set('Authorization', `Bearer ${indoreAccountantToken}`);

    assert.equal(indoreDayBook.status, 200);
    assert.ok(indoreDayBook.body.data.vouchers.length > 0);
    for (const v of indoreDayBook.body.data.vouchers) {
      const bId = v.branch?._id || v.branch;
      assert.equal(bId?.toString(), indoreBranchId);
    }

    // Day Book consolidated view
    const allDayBook = await request(app)
      .get(`/api/companies/${testCompanyId}/reports/day-book`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(allDayBook.status, 200);
    assert.ok(allDayBook.body.data.vouchers.length >= indoreDayBook.body.data.vouchers.length);
  });

  // TEST 15: Index migration idempotency
  test('15. Index migration service is idempotent and maintains unique branch index', async () => {
    const migrationResult = await migrateVoucherUniquenessIndex();
    assert.equal(migrationResult.success, true);

    const indexes = await Voucher.collection.indexes();
    const compoundUniqueIndex = indexes.find(
      (idx) => idx.key.company === 1 && idx.key.branch === 1 && idx.key.voucherType === 1 && idx.key.voucherNumber === 1
    );
    assert.ok(compoundUniqueIndex, 'Unique index on company, branch, voucherType, voucherNumber must exist');
    assert.equal(compoundUniqueIndex.unique, true);
  });
});
