import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Company from '../src/models/Company.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import CostCategory from '../src/models/CostCategory.js';
import CostCentre from '../src/models/CostCentre.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Cost Centre Allocations Report API & Stats Integration', () => {
  let superAdminToken;
  let testCompany;
  let paymentVoucherType;
  let cashLedger;
  let officeSuppliesLedger;
  let costCategoryDept;
  let centreIT;
  let centreMarketing;
  let postedVoucher;
  let draftVoucher;
  let cancelledVoucher;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

    let superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    if (!superAdminUser) {
      await request(app)
        .post('/api/auth/setup-admin')
        .send({
          name: 'Super Administrator',
          email: 'admin@fids.local',
          password: 'AdminPassword123!',
          setupKey: env.superAdminSetupKey,
        });
      superAdminUser = await User.findOne({ email: 'admin@fids.local' }).populate('roles');
    }
    superAdminToken = generateToken(superAdminUser);

    testCompany = await Company.create({
      name: 'Allocations Report Test Co ' + Date.now(),
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      baseCurrencySymbol: '₹',
      formalName: 'INR',
      status: 'active',
    });

    await seedCompanyPredefinedGroups(testCompany._id);
    await seedCompanyPredefinedLedgers(testCompany._id);
    await seedCompanyPredefinedVoucherTypes(testCompany._id);

    paymentVoucherType = await VoucherType.findOne({ company: testCompany._id, category: 'Payment' });
    cashLedger = await Ledger.findOne({ company: testCompany._id, name: 'Cash' });

    const indirectExpensesGroup = await AccountingGroup.findOne({
      company: testCompany._id,
      name: 'Indirect Expenses',
    });

    officeSuppliesLedger = await Ledger.create({
      company: testCompany._id,
      name: 'Office Supplies Expense',
      group: indirectExpensesGroup._id,
      costCentresApplicable: true,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    costCategoryDept = await CostCategory.create({
      company: testCompany._id,
      name: 'Department',
      code: 'DEP',
      status: 'active',
    });

    centreIT = await CostCentre.create({
      company: testCompany._id,
      category: costCategoryDept._id,
      name: 'IT Department',
      code: 'IT-01',
      status: 'active',
    });

    centreMarketing = await CostCentre.create({
      company: testCompany._id,
      category: costCategoryDept._id,
      name: 'Marketing Department',
      code: 'MKT-01',
      status: 'active',
    });

    // 1. Create POSTED Voucher with ₹300 IT Department + ₹200 Marketing Department = ₹500
    postedVoucher = await Voucher.create({
      company: testCompany._id,
      voucherType: paymentVoucherType._id,
      voucherNumber: 'PAY-POSTED-001',
      date: new Date('2026-11-02'),
      status: 'posted',
      narration: 'Office supplies allocated to IT and Marketing',
      totalDebit: 500,
      totalCredit: 500,
      difference: 0,
      entries: [
        {
          type: 'Dr',
          ledger: officeSuppliesLedger._id,
          amount: 500,
          narration: 'Testing office supplies expense',
          costCentreAllocations: [
            {
              costCategory: costCategoryDept._id,
              costCentre: centreIT._id,
              amount: 300,
              percentage: 60,
              narration: 'IT Dept allocation',
            },
            {
              costCategory: costCategoryDept._id,
              costCentre: centreMarketing._id,
              amount: 200,
              percentage: 40,
              narration: 'Marketing Dept allocation',
            },
          ],
        },
        {
          type: 'Cr',
          ledger: cashLedger._id,
          amount: 500,
          narration: 'Cash payment',
          costCentreAllocations: [],
        },
      ],
    });

    // 2. Create DRAFT Voucher with allocations (must be excluded)
    draftVoucher = await Voucher.create({
      company: testCompany._id,
      voucherType: paymentVoucherType._id,
      voucherNumber: 'PAY-DRAFT-002',
      date: new Date('2026-11-03'),
      status: 'draft',
      narration: 'Draft unposted voucher',
      totalDebit: 100,
      totalCredit: 100,
      difference: 0,
      entries: [
        {
          type: 'Dr',
          ledger: officeSuppliesLedger._id,
          amount: 100,
          costCentreAllocations: [
            {
              costCategory: costCategoryDept._id,
              costCentre: centreIT._id,
              amount: 100,
              percentage: 100,
            },
          ],
        },
        {
          type: 'Cr',
          ledger: cashLedger._id,
          amount: 100,
          costCentreAllocations: [],
        },
      ],
    });

    // 3. Create CANCELLED Voucher with allocations (must be excluded)
    cancelledVoucher = await Voucher.create({
      company: testCompany._id,
      voucherType: paymentVoucherType._id,
      voucherNumber: 'PAY-CANCELLED-003',
      date: new Date('2026-11-03'),
      status: 'cancelled',
      narration: 'Cancelled voucher',
      totalDebit: 150,
      totalCredit: 150,
      difference: 0,
      entries: [
        {
          type: 'Dr',
          ledger: officeSuppliesLedger._id,
          amount: 150,
          costCentreAllocations: [
            {
              costCategory: costCategoryDept._id,
              costCentre: centreMarketing._id,
              amount: 150,
              percentage: 100,
            },
          ],
        },
        {
          type: 'Cr',
          ledger: cashLedger._id,
          amount: 150,
          costCentreAllocations: [],
        },
      ],
    });
  });

  after(async () => {
    if (testCompany?._id) {
      await Voucher.deleteMany({ company: testCompany._id });
      await CostCentre.deleteMany({ company: testCompany._id });
      await CostCategory.deleteMany({ company: testCompany._id });
      await Ledger.deleteMany({ company: testCompany._id });
      await AccountingGroup.deleteMany({ company: testCompany._id });
      await VoucherType.deleteMany({ company: testCompany._id });
      await Company.deleteOne({ _id: testCompany._id });
    }
    await disconnectDB();
  });

  test('1. Verify ₹300 IT Department + ₹200 Marketing Department allocation appears as ₹500 total', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/cost-centres/allocations`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const { allocations, summary } = res.body.data;

    // Must have exactly 2 allocations from the 1 POSTED voucher
    assert.equal(allocations.length, 2, 'Must include exactly 2 allocations from posted voucher');
    assert.equal(summary.totalAllocations, 2);
    assert.equal(summary.uniqueVouchersCount, 1);
    assert.equal(summary.totalAllocatedAmount, 500, 'Total allocated amount must be exactly 500');

    // Check IT Dept allocation
    const itAlloc = allocations.find((a) => a.costCentre.name === 'IT Department');
    assert.ok(itAlloc, 'IT Department allocation must be present');
    assert.equal(itAlloc.allocatedAmount, 300, 'IT Department amount must be 300');
    assert.equal(itAlloc.allocationPercentage, 60, 'IT Department percentage must be 60%');
    assert.equal(itAlloc.costCategory.name, 'Department');
    assert.equal(itAlloc.ledger.name, 'Office Supplies Expense');
    assert.equal(itAlloc.voucherNumber, 'PAY-POSTED-001');

    // Check Marketing Dept allocation
    const mktAlloc = allocations.find((a) => a.costCentre.name === 'Marketing Department');
    assert.ok(mktAlloc, 'Marketing Department allocation must be present');
    assert.equal(mktAlloc.allocatedAmount, 200, 'Marketing Department amount must be 200');
    assert.equal(mktAlloc.allocationPercentage, 40, 'Marketing Department percentage must be 40%');
    assert.equal(mktAlloc.costCategory.name, 'Department');
    assert.equal(mktAlloc.ledger.name, 'Office Supplies Expense');
    assert.equal(mktAlloc.voucherNumber, 'PAY-POSTED-001');
  });

  test('2. Exclude Draft and Cancelled vouchers from allocations report', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/cost-centres/allocations`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const { allocations } = res.body.data;

    const voucherNumbers = allocations.map((a) => a.voucherNumber);
    assert.ok(!voucherNumbers.includes('PAY-DRAFT-002'), 'Draft voucher must NOT be included');
    assert.ok(!voucherNumbers.includes('PAY-CANCELLED-003'), 'Cancelled voucher must NOT be included');
  });

  test('3. Filter allocations by Cost Centre', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/cost-centres/allocations?centreId=${centreIT._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const { allocations, summary } = res.body.data;

    assert.equal(allocations.length, 1);
    assert.equal(allocations[0].costCentre.name, 'IT Department');
    assert.equal(allocations[0].allocatedAmount, 300);
    assert.equal(summary.totalAllocatedAmount, 300);
  });

  test('4. Filter allocations by Date Range', async () => {
    // Matching date
    const resMatch = await request(app)
      .get(`/api/companies/${testCompany._id}/cost-centres/allocations?fromDate=2026-11-01&toDate=2026-11-02`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resMatch.status, 200);
    assert.equal(resMatch.body.data.allocations.length, 2);

    // Non-matching date
    const resNoMatch = await request(app)
      .get(`/api/companies/${testCompany._id}/cost-centres/allocations?fromDate=2026-10-01&toDate=2026-10-31`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resNoMatch.status, 200);
    assert.equal(resNoMatch.body.data.allocations.length, 0);
    assert.equal(resNoMatch.body.data.summary.totalAllocatedAmount, 0);
  });

  test('5. Cost Centre list & Cost Category list include totalAllocatedAmount in stats', async () => {
    const resCentres = await request(app)
      .get(`/api/companies/${testCompany._id}/cost-centres`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resCentres.status, 200);
    assert.equal(resCentres.body.data.stats.totalAllocations, 2);
    assert.equal(resCentres.body.data.stats.totalAllocatedAmount, 500);

    const resCats = await request(app)
      .get(`/api/companies/${testCompany._id}/cost-categories`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resCats.status, 200);
    assert.equal(resCats.body.data.stats.totalAllocations, 2);
    assert.equal(resCats.body.data.stats.totalAllocatedAmount, 500);
  });
});

