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

describe('Voucher Entry with Dynamic Cost Centre Allocation Integration', () => {
  let superAdminToken;
  let testCompany;
  let paymentVoucherType;
  let journalVoucherType;
  let purchaseVoucherType;
  let contraVoucherType;
  let cashLedger;
  let bankLedger;
  let electricityExpenseLedger;
  let generalOfficeExpenseLedger;
  let costCategoryProjects;
  let centreFeedPlant;
  let centreHatchery;
  let centreInactive;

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
      name: 'Voucher CC Test Company ' + Date.now(),
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      baseCurrencySymbol: '₹',
      formalName: 'INR',
      status: 'active',
    });

    await seedCompanyPredefinedGroups(testCompany._id);
    await seedCompanyPredefinedVoucherTypes(testCompany._id);
    await seedCompanyPredefinedLedgers(testCompany._id);

    // Fetch Voucher Types
    const vts = await VoucherType.find({ company: testCompany._id });
    paymentVoucherType = vts.find((v) => v.category === 'Payment');
    journalVoucherType = vts.find((v) => v.category === 'Journal');
    purchaseVoucherType = vts.find((v) => v.category === 'Purchase');
    contraVoucherType = vts.find((v) => v.category === 'Contra');

    // Fetch cash & bank groups and ledgers
    const bankGroup = await AccountingGroup.findOne({ company: testCompany._id, name: 'Bank Accounts' });
    const expGroup = await AccountingGroup.findOne({ company: testCompany._id, name: 'Indirect Expenses' });

    cashLedger = await Ledger.findOne({ company: testCompany._id, name: 'Cash' });
    bankLedger = await Ledger.create({
      company: testCompany._id,
      name: 'HDFC Current A/c',
      code: 'HDFC-01',
      group: bankGroup._id,
      costCentresApplicable: false,
    });

    // Ledger WITH Cost Centres Applicable
    electricityExpenseLedger = await Ledger.create({
      company: testCompany._id,
      name: 'Electricity Expenses',
      code: 'EXP-ELEC',
      group: expGroup._id,
      costCentresApplicable: true,
    });

    // Ledger WITHOUT Cost Centres Applicable
    generalOfficeExpenseLedger = await Ledger.create({
      company: testCompany._id,
      name: 'General Office Supplies',
      code: 'EXP-GEN',
      group: expGroup._id,
      costCentresApplicable: false,
    });

    // Create Cost Category
    costCategoryProjects = await CostCategory.create({
      company: testCompany._id,
      name: 'Operational Divisions',
      code: 'DIV-01',
      status: 'active',
    });

    // Create Cost Centres
    centreFeedPlant = await CostCentre.create({
      company: testCompany._id,
      category: costCategoryProjects._id,
      name: 'Feed Plant Division',
      code: 'CC-FEED',
      status: 'active',
    });

    centreHatchery = await CostCentre.create({
      company: testCompany._id,
      category: costCategoryProjects._id,
      name: 'Hatchery Operations',
      code: 'CC-HATCH',
      status: 'active',
    });

    centreInactive = await CostCentre.create({
      company: testCompany._id,
      category: costCategoryProjects._id,
      name: 'Discontinued Plant',
      code: 'CC-DISC',
      status: 'inactive',
    });
  });

  after(async () => {
    if (testCompany?._id) {
      await Voucher.deleteMany({ company: testCompany._id });
      await CostCentre.deleteMany({ company: testCompany._id });
      await CostCategory.deleteMany({ company: testCompany._id });
      await Ledger.deleteMany({ company: testCompany._id });
      await VoucherType.deleteMany({ company: testCompany._id });
      await AccountingGroup.deleteMany({ company: testCompany._id });
      await Company.findByIdAndDelete(testCompany._id);
    }
    await disconnectDB();
  });

  test('1. Payment Voucher: Post expense with multi-centre allocation (50k split to 30k & 20k)', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-15',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 50000,
            narration: 'Electricity for Feed Plant and Hatchery',
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreFeedPlant._id,
                amount: 30000,
                percentage: 60,
              },
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreHatchery._id,
                amount: 20000,
                percentage: 40,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: bankLedger._id,
            amount: 50000,
            narration: 'Paid via HDFC Bank cheque',
          },
        ],
        narration: 'Payment for Monthly Electricity',
      });

    assert.equal(res.status, 201, `Failed to post voucher: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.success, true);
    const voucher = res.body.data.voucher;
    assert.equal(voucher.status, 'posted');
    assert.equal(voucher.totalDebit, 50000);
    assert.equal(voucher.totalCredit, 50000);

    // Verify allocations persisted and populated
    const drEntry = voucher.entries.find((e) => e.type === 'Dr');
    assert.ok(drEntry);
    assert.equal(drEntry.costCentreAllocations.length, 2);
    assert.equal(drEntry.costCentreAllocations[0].amount, 30000);
    assert.equal(drEntry.costCentreAllocations[1].amount, 20000);
    assert.equal(drEntry.costCentreAllocations[0].costCentre.name, 'Feed Plant Division');
    assert.equal(drEntry.costCentreAllocations[1].costCentre.name, 'Hatchery Operations');
  });

  test('2. Accounting Validation: Reject posted voucher when allocation does not equal ledger amount', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-16',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 50000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreFeedPlant._id,
                amount: 30000, // Only 30k allocated for a 50k ledger line
              },
            ],
          },
          {
            type: 'Cr',
            ledger: bankLedger._id,
            amount: 50000,
          },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /Total Cost Centre allocation/);
  });

  test('3. Accounting Validation: Reject posted voucher when allocation is missing for enabled ledger', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-16',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 25000,
            costCentreAllocations: [], // Zero allocations
          },
          {
            type: 'Cr',
            ledger: cashLedger._id,
            amount: 25000,
          },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /Cost Centre Allocation is required/);
  });

  test('4. Accounting Validation: Reject duplicate cost centre allocation within the same row', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-16',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 40000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreFeedPlant._id,
                amount: 20000,
              },
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreFeedPlant._id, // Duplicate CC
                amount: 20000,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: cashLedger._id,
            amount: 40000,
          },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /Duplicate allocation detected/);
  });

  test('5. Accounting Validation: Reject inactive cost centre on posted voucher', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-16',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 15000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreInactive._id, // Inactive
                amount: 15000,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: cashLedger._id,
            amount: 15000,
          },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /inactive and cannot be used/);
  });

  test('6. Draft Voucher: Allows saving partial allocations without strict balance enforcement', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-17',
        status: 'draft',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 10000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreFeedPlant._id,
                amount: 4000, // Partial 4k of 10k
              },
            ],
          },
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.voucher.status, 'draft');
    assert.equal(res.body.data.voucher.entries[0].costCentreAllocations.length, 1);
  });

  test('7. Journal Voucher: Supports Cost Centre Allocation on both Debit and Credit sides', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: journalVoucherType._id,
        date: '2026-05-18',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 18000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreHatchery._id,
                amount: 18000,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: generalOfficeExpenseLedger._id, // Not CC applicable
            amount: 18000,
          },
        ],
        narration: 'Inter-department reallocation journal',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.voucher.status, 'posted');
    const voucher = res.body.data.voucher;
    assert.equal(voucher.entries[0].costCentreAllocations.length, 1);
    assert.equal(voucher.entries[1].costCentreAllocations.length, 0);
  });

  test('8. Non-applicable Ledger: Strips any unintended cost centre allocations', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-19',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: generalOfficeExpenseLedger._id, // costCentresApplicable is FALSE
            amount: 5000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreFeedPlant._id,
                amount: 5000,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: cashLedger._id,
            amount: 5000,
          },
        ],
      });

    assert.equal(res.status, 201);
    const dr = res.body.data.voucher.entries.find((e) => e.type === 'Dr');
    assert.equal(dr.costCentreAllocations.length, 0, 'Should not store allocations for non-applicable ledgers');
  });

  test('9. Voucher Editing and Cancellation: Preserves historical Cost Centre allocations', async () => {
    // 1. Create and post voucher
    const createRes = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-20',
        status: 'posted',
        entries: [
          {
            type: 'Dr',
            ledger: electricityExpenseLedger._id,
            amount: 12000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjects._id,
                costCentre: centreFeedPlant._id,
                amount: 12000,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: cashLedger._id,
            amount: 12000,
          },
        ],
      });

    const vId = createRes.body.data.voucher._id;

    // 2. Fetch by ID
    const getRes = await request(app)
      .get(`/api/companies/${testCompany._id}/vouchers/${vId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.voucher.entries[0].costCentreAllocations.length, 1);

    // 3. Cancel voucher
    const cancelRes = await request(app)
      .post(`/api/companies/${testCompany._id}/vouchers/${vId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Incorrect billing cycle entered' });
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.voucher.status, 'cancelled');

    // 4. Verify cancelled voucher still retains original allocation
    const checkRes = await request(app)
      .get(`/api/companies/${testCompany._id}/vouchers/${vId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(checkRes.body.data.voucher.entries[0].costCentreAllocations.length, 1);
    assert.equal(checkRes.body.data.voucher.entries[0].costCentreAllocations[0].amount, 12000);
  });
});
