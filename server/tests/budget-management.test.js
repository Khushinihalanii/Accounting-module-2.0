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
import Budget from '../src/models/Budget.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('TallyPrime Budget Management Integration Tests', () => {
  let superAdminToken;
  let testCompanyA;
  let testCompanyB;
  let paymentVoucherTypeA;
  let journalVoucherTypeA;
  let bankLedgerA;
  let officeExpenseLedgerA;
  let rentExpenseLedgerA;
  let salesIncomeLedgerA;
  let indirectExpensesGroupA;
  let costCategoryProjectsA;
  let costCentreNorthA;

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

    // Create Company A
    const ts = Date.now();
    testCompanyA = await Company.create({
      name: `Budget Test Corp A ${ts}`,
      financialYearFrom: new Date('2024-04-01'),
      booksBeginningFrom: new Date('2024-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });

    await seedCompanyPredefinedGroups(testCompanyA._id);
    await seedCompanyPredefinedLedgers(testCompanyA._id);
    await seedCompanyPredefinedVoucherTypes(testCompanyA._id);

    // Create Company B for multi-tenant isolation testing
    testCompanyB = await Company.create({
      name: `Budget Test Corp B ${ts}`,
      financialYearFrom: new Date('2024-04-01'),
      booksBeginningFrom: new Date('2024-04-01'),
      currencyCode: 'INR',
      currencySymbol: '₹',
      status: 'active',
    });

    await seedCompanyPredefinedGroups(testCompanyB._id);
    await seedCompanyPredefinedLedgers(testCompanyB._id);

    // Fetch types & groups for Company A
    paymentVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Payment' });
    journalVoucherTypeA = await VoucherType.findOne({ company: testCompanyA._id, category: 'Journal' });
    indirectExpensesGroupA = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Indirect Expenses' });
    const bankGroup = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Bank Accounts' });
    const salesGroup = await AccountingGroup.findOne({ company: testCompanyA._id, name: 'Sales Accounts' });

    bankLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `HDFC Bank A ${ts}`,
      group: bankGroup._id,
      accountType: 'Bank',
      openingBalance: 1000000,
      openingBalanceType: 'Dr',
    });

    officeExpenseLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Office Stationery Expense ${ts}`,
      group: indirectExpensesGroupA._id,
      accountType: 'General Ledger',
      costCentresApplicable: true,
    });

    rentExpenseLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Office Rent Expense ${ts}`,
      group: indirectExpensesGroupA._id,
      accountType: 'General Ledger',
      costCentresApplicable: false,
    });

    salesIncomeLedgerA = await Ledger.create({
      company: testCompanyA._id,
      name: `Consulting Sales Income ${ts}`,
      group: salesGroup._id,
      accountType: 'General Ledger',
    });

    costCategoryProjectsA = await CostCategory.create({
      company: testCompanyA._id,
      name: `Corporate Projects ${ts}`,
      code: `CP${ts.toString().slice(-4)}`,
      status: 'active',
    });

    costCentreNorthA = await CostCentre.create({
      company: testCompanyA._id,
      name: `North Zone Office ${ts}`,
      code: `NZ${ts.toString().slice(-4)}`,
      category: costCategoryProjectsA._id,
      status: 'active',
    });
  });

  after(async () => {
    if (testCompanyA) {
      await Budget.deleteMany({ company: testCompanyA._id });
      await Voucher.deleteMany({ company: testCompanyA._id });
      await Ledger.deleteMany({ company: testCompanyA._id });
      await AccountingGroup.deleteMany({ company: testCompanyA._id });
      await CostCentre.deleteMany({ company: testCompanyA._id });
      await CostCategory.deleteMany({ company: testCompanyA._id });
      await Company.deleteOne({ _id: testCompanyA._id });
    }
    if (testCompanyB) {
      await Budget.deleteMany({ company: testCompanyB._id });
      await Company.deleteOne({ _id: testCompanyB._id });
    }
    await disconnectDB();
  });

  let createdBudgetId;

  // 1. Budget Master CRUD
  test('1. Create Budget Master with multiple allocations (Group, Ledger, Cost Category, Cost Centre)', async () => {
    const payload = {
      name: 'FY 2024-25 Corporate Operational Budget',
      code: 'OP-BUD-2024',
      financialYear: '2024-2025',
      startDate: '2024-04-01',
      endDate: '2025-03-31',
      budgetPeriod: 'Monthly',
      budgetType: 'Primary',
      description: 'Annual corporate master budget with monthly breakdowns',
      status: 'active',
      allocations: [
        {
          allocationType: 'ledger',
          ledger: officeExpenseLedgerA._id,
          amount: 120000,
          notes: 'Stationery allocation: ₹10,000/mo',
        },
        {
          allocationType: 'ledger',
          ledger: rentExpenseLedgerA._id,
          amount: 600000,
          notes: 'Rent allocation: ₹50,000/mo',
        },
        {
          allocationType: 'group',
          group: indirectExpensesGroupA._id,
          amount: 1000000,
          notes: 'Overall indirect expenses cap',
        },
        {
          allocationType: 'cost_centre',
          costCentre: costCentreNorthA._id,
          amount: 300000,
          notes: 'North branch expense budget',
        },
        {
          allocationType: 'cost_category',
          costCategory: costCategoryProjectsA._id,
          amount: 500000,
          notes: 'Total projects allocation',
        },
      ],
    };

    const res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/budgets`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(payload);

    assert.equal(res.status, 201, `Failed to create budget: ${JSON.stringify(res.body)}`);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.budget.name, payload.name);
    assert.equal(res.body.data.budget.code, 'OP-BUD-2024');
    assert.equal(res.body.data.budget.allocations.length, 5);
    // Total budget amount should be 120000 + 600000 + 1000000 + 300000 + 500000 = 2520000
    assert.equal(res.body.data.budget.totalBudgetAmount, 2520000);

    // Verify monthly period breakdown was generated automatically
    const firstAlloc = res.body.data.budget.allocations[0];
    assert.ok(firstAlloc.periodBreakdown.length >= 12, 'Should generate 12 monthly periods');
    const breakdownSum = firstAlloc.periodBreakdown.reduce((sum, p) => sum + p.amount, 0);
    assert.equal(Math.round(breakdownSum), 120000, 'Sum of monthly breakdowns must equal allocated amount');

    createdBudgetId = res.body.data.budget._id;
  });

  test('2. Validation: Reject duplicate budget name within company', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/budgets`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'FY 2024-25 Corporate Operational Budget', // Same name
        financialYear: '2024-2025',
        startDate: '2024-04-01',
        endDate: '2025-03-31',
        budgetPeriod: 'Annually',
        allocations: [],
      });

    assert.equal(res.status, 409);
    assert.match(res.body.error.message, /already exists/i);
  });

  test('3. Validation: Reject duplicate allocation row for the same entity in one budget', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/budgets`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Invalid Duplicate Allocation Budget',
        financialYear: '2024-2025',
        startDate: '2024-04-01',
        endDate: '2025-03-31',
        budgetPeriod: 'Annually',
        allocations: [
          {
            allocationType: 'ledger',
            ledger: officeExpenseLedgerA._id,
            amount: 50000,
          },
          {
            allocationType: 'ledger',
            ledger: officeExpenseLedgerA._id, // Duplicate ledger!
            amount: 60000,
          },
        ],
      });

    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /Duplicate allocation/i);
  });

  test('4. Get Budget by ID and List Budgets with search & summary cards', async () => {
    // Get by ID
    const getRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/budgets/${createdBudgetId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.budget._id, createdBudgetId);
    assert.equal(getRes.body.data.budget.allocations[0].ledger.name, officeExpenseLedgerA.name);

    // List with query
    const listRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/budgets?search=Operational&financialYear=2024-2025`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.budgets.length, 1);
    assert.equal(listRes.body.data.summary.totalBudgets, 1);
    assert.equal(listRes.body.data.summary.activeBudgets, 1);
    assert.equal(listRes.body.data.summary.totalAllocatedAmount, 2520000);
  });

  test('5. Edit Budget and toggle active/inactive status', async () => {
    // Update description & amount
    const updateRes = await request(app)
      .patch(`/api/companies/${testCompanyA._id}/budgets/${createdBudgetId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        description: 'Updated operational budget notes',
      });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.budget.description, 'Updated operational budget notes');

    // Toggle status to inactive
    const toggleRes = await request(app)
      .patch(`/api/companies/${testCompanyA._id}/budgets/${createdBudgetId}/toggle-status`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(toggleRes.status, 200);
    assert.equal(toggleRes.body.data.budget.status, 'inactive');

    // Toggle back to active
    const toggleBackRes = await request(app)
      .patch(`/api/companies/${testCompanyA._id}/budgets/${createdBudgetId}/toggle-status`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(toggleBackRes.status, 200);
    assert.equal(toggleBackRes.body.data.budget.status, 'active');
  });

  test('6. Deletion Safety: Refuse to delete active budget directly', async () => {
    const delRes = await request(app)
      .delete(`/api/companies/${testCompanyA._id}/budgets/${createdBudgetId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 400);
    assert.match(delRes.body.error.message, /Cannot delete active budget/i);
  });

  // 2. Budget vs Actual Calculations from POSTED Vouchers
  test('7. Budget vs Actual: Accurately calculate actuals from posted vouchers, exclude draft & cancelled', async () => {
    // A) Post a payment voucher for office stationery: ₹45,000 with cost centre allocation to North Zone
    const v1Res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2024-05-15',
        status: 'posted',
        narration: 'Purchased office printer supplies for North Zone',
        entries: [
          {
            type: 'Dr',
            ledger: officeExpenseLedgerA._id,
            amount: 45000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjectsA._id,
                costCentre: costCentreNorthA._id,
                amount: 45000,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: bankLedgerA._id,
            amount: 45000,
          },
        ],
      });

    assert.equal(v1Res.status, 201);

    // B) Post another payment voucher for rent: ₹100,000
    const v2Res = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2024-06-01',
        status: 'posted',
        narration: 'Office Rent Payment for Q1',
        entries: [
          {
            type: 'Dr',
            ledger: rentExpenseLedgerA._id,
            amount: 100000,
          },
          {
            type: 'Cr',
            ledger: bankLedgerA._id,
            amount: 100000,
          },
        ],
      });

    assert.equal(v2Res.status, 201);

    // C) Create a DRAFT voucher for ₹999,999 - must be strictly excluded from actual calculations!
    const draftRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2024-06-10',
        status: 'draft',
        narration: 'Draft unapproved expense',
        entries: [
          {
            type: 'Dr',
            ledger: officeExpenseLedgerA._id,
            amount: 999999,
          },
        ],
      });

    assert.equal(draftRes.status, 201);

    // D) Post and then CANCEL a voucher for ₹50,000 - must also be strictly excluded from actuals!
    const vCancelRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2024-06-15',
        status: 'posted',
        narration: 'Mistakenly posted expense to cancel',
        entries: [
          {
            type: 'Dr',
            ledger: officeExpenseLedgerA._id,
            amount: 50000,
            costCentreAllocations: [
              {
                costCategory: costCategoryProjectsA._id,
                costCentre: costCentreNorthA._id,
                amount: 50000,
              },
            ],
          },
          {
            type: 'Cr',
            ledger: bankLedgerA._id,
            amount: 50000,
          },
        ],
      });

    assert.equal(vCancelRes.status, 201);
    const vCancelId = vCancelRes.body.data.voucher._id;
    await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers/${vCancelId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Accidental double payment' });

    // Now query the Budget vs Actual Report
    const reportRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/budgets/report/budget-vs-actual?budgetId=${createdBudgetId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(reportRes.status, 200);
    const { reportItems, summary } = reportRes.body.data;

    // 1. Office Expense Ledger: Budget 120,000, Actual 45,000 (excludes 999,999 draft & 50,000 cancelled!)
    const officeItem = reportItems.find(
      (i) => i.allocationType === 'ledger' && i.targetId.toString() === officeExpenseLedgerA._id.toString()
    );
    assert.ok(officeItem);
    assert.equal(officeItem.budgetAmount, 120000);
    assert.equal(officeItem.actualAmount, 45000);
    assert.equal(officeItem.variance, 75000);
    assert.equal(officeItem.remainingAmount, 75000);
    assert.equal(officeItem.overBudgetAmount, 0);
    assert.equal(officeItem.utilizationPercentage, 37.5);
    assert.equal(officeItem.status, 'Under Budget');

    // 2. Rent Expense Ledger: Budget 600,000, Actual 100,000
    const rentItem = reportItems.find(
      (i) => i.allocationType === 'ledger' && i.targetId.toString() === rentExpenseLedgerA._id.toString()
    );
    assert.ok(rentItem);
    assert.equal(rentItem.budgetAmount, 600000);
    assert.equal(rentItem.actualAmount, 100000);
    assert.equal(rentItem.remainingAmount, 500000);
    assert.equal(rentItem.status, 'Under Budget');

    // 3. Group Allocation (Indirect Expenses): Sums all descendant ledgers (Office 45,000 + Rent 100,000 = 145,000)
    const groupItem = reportItems.find(
      (i) => i.allocationType === 'group' && i.targetId.toString() === indirectExpensesGroupA._id.toString()
    );
    assert.ok(groupItem);
    assert.equal(groupItem.budgetAmount, 1000000);
    assert.equal(groupItem.actualAmount, 145000);
    assert.equal(groupItem.variance, 855000);
    assert.equal(groupItem.status, 'Under Budget');

    // 4. Cost Centre Allocation (North Zone): 45,000
    const ccItem = reportItems.find(
      (i) => i.allocationType === 'cost_centre' && i.targetId.toString() === costCentreNorthA._id.toString()
    );
    assert.ok(ccItem);
    assert.equal(ccItem.budgetAmount, 300000);
    assert.equal(ccItem.actualAmount, 45000);

    // 5. Cost Category Allocation (Corporate Projects): 45,000
    const catItem = reportItems.find(
      (i) => i.allocationType === 'cost_category' && i.targetId.toString() === costCategoryProjectsA._id.toString()
    );
    assert.ok(catItem);
    assert.equal(catItem.budgetAmount, 500000);
    assert.equal(catItem.actualAmount, 45000);

    // Verify Summary Cards
    assert.equal(summary.totalBudget, 2520000);
    assert.equal(summary.totalActual, 380000); // 45k + 100k + 145k + 45k + 45k = 380k
    assert.equal(summary.remainingBudget, 2140000);
    assert.equal(summary.overBudgetAmount, 0);
  });

  // 3. Voucher Integration & Over-Budget Warning
  test('8. Voucher Posting Integration: Return warning when transaction exceeds budget without blocking posting', async () => {
    // Create a specific tight budget for Rent Expense: ₹120,000 (currently actual is ₹100,000)
    const tightBudget = await Budget.create({
      company: testCompanyA._id,
      name: `Tight Rent Budget ${Date.now()}`,
      financialYear: '2024-2025',
      startDate: new Date('2024-04-01'),
      endDate: new Date('2025-03-31'),
      budgetPeriod: 'Annually',
      status: 'active',
      allocations: [
        {
          allocationType: 'ledger',
          ledger: rentExpenseLedgerA._id,
          amount: 120000, // Budget is 120,000 (currently actual is 100,000)
        },
      ],
    });

    // Check pre-check endpoint with 30,000 rent payment: 100,000 + 30,000 = 130,000 > 120,000
    const preCheckRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/budgets/check-voucher`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        date: '2024-07-01',
        entries: [
          {
            ledger: rentExpenseLedgerA._id,
            type: 'Dr',
            amount: 30000,
          },
        ],
      });

    assert.equal(preCheckRes.status, 200);
    assert.equal(preCheckRes.body.data.hasWarnings, true);
    assert.ok(preCheckRes.body.data.warnings.length > 0);
    assert.match(preCheckRes.body.data.warnings[0].message, /exceeded/i);

    // Now post the voucher: must SUCCEED (not blocked!) and include warnings in response
    const postRes = await request(app)
      .post(`/api/companies/${testCompanyA._id}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherTypeA._id,
        date: '2024-07-01',
        status: 'posted',
        narration: 'Rent payment that exceeds budget cap',
        entries: [
          {
            type: 'Dr',
            ledger: rentExpenseLedgerA._id,
            amount: 30000,
          },
          {
            type: 'Cr',
            ledger: bankLedgerA._id,
            amount: 30000,
          },
        ],
      });

    assert.equal(postRes.status, 201, 'Voucher posting must succeed without being blocked');
    assert.equal(postRes.body.data.voucher.status, 'posted');
    assert.ok(postRes.body.data.budgetWarnings, 'Must return budgetWarnings');
    assert.ok(postRes.body.data.budgetWarnings.length > 0);
    assert.equal(postRes.body.data.budgetWarnings[0].targetName, rentExpenseLedgerA.name);

    // Check that Budget vs Actual report now reports status 'Over Budget'
    const reportRes = await request(app)
      .get(`/api/companies/${testCompanyA._id}/budgets/report/budget-vs-actual?budgetId=${tightBudget._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(reportRes.status, 200);
    const item = reportRes.body.data.reportItems[0];
    assert.equal(item.budgetAmount, 120000);
    assert.equal(item.actualAmount, 130000); // 100k + 30k
    assert.equal(item.variance, -10000);
    assert.equal(item.overBudgetAmount, 10000);
    assert.equal(item.status, 'Over Budget');
    assert.equal(Math.round(item.utilizationPercentage), 108);

    await Budget.deleteOne({ _id: tightBudget._id });
  });

  // 4. Company Multi-tenant Isolation
  test('9. Company Isolation: Company B cannot see or calculate Company A budgets or actuals', async () => {
    // Query Company B budgets
    const resB = await request(app)
      .get(`/api/companies/${testCompanyB._id}/budgets`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resB.status, 200);
    assert.equal(resB.body.data.budgets.length, 0);

    // Query Company B report
    const reportResB = await request(app)
      .get(`/api/companies/${testCompanyB._id}/budgets/report/budget-vs-actual`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(reportResB.status, 200);
    assert.equal(reportResB.body.data.reportItems.length, 0);
    assert.equal(reportResB.body.data.summary.totalBudget, 0);
    assert.equal(reportResB.body.data.summary.totalActual, 0);
  });
});
