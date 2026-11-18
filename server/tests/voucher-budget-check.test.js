import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Ledger from '../src/models/Ledger.js';
import Voucher from '../src/models/Voucher.js';
import VoucherType from '../src/models/VoucherType.js';
import AccountBranchMapping from '../src/models/AccountBranchMapping.js';
import User from '../src/models/User.js';
import { generateToken } from '../src/utils/token.js';

describe('Voucher Entry Check Budget Integration Tests', () => {
  let authToken;
  let aakashCompany;
  let bhopalBranch;
  let rentLedger;
  let paymentVoucherType;

  before(async () => {
    await connectDB();
    const adminUser = await User.findOne({ email: /admin/i });
    authToken = generateToken(adminUser);

    aakashCompany = await Company.findOne({ name: /Aakash/i });
    bhopalBranch = await Branch.findOne({ company: aakashCompany._id, code: '002' });
    rentLedger = await Ledger.findOne({ company: aakashCompany._id, name: /Office Rent Expense/i });
    paymentVoucherType = await VoucherType.findOne({ company: aakashCompany._id, category: 'Payment' });

    // Ensure mapping exists: budget = 50,000, active
    await AccountBranchMapping.findOneAndUpdate(
      { company: aakashCompany._id, account: rentLedger._id, branch: bhopalBranch._id },
      {
        company: aakashCompany._id,
        account: rentLedger._id,
        branch: bhopalBranch._id,
        budget: 50000,
        status: 'active',
        budgetApplicableToAll: true,
      },
      { upsert: true, new: true }
    );
  });

  after(async () => {
    // Clean up any test vouchers created for Aakash
    if (aakashCompany) {
      await Voucher.deleteMany({ company: aakashCompany._id, voucherNumber: /^TEST-/ });
    }
  });

  test('Scenario 1: Budget ₹50,000, Expense ₹30,000, Previous ₹0 -> Within Budget (60% utilization, remaining ₹20,000)', async () => {
    const res = await request(app)
      .post(`/api/companies/${aakashCompany._id}/budgets/check-voucher`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        branch: bhopalBranch._id,
        date: new Date('2026-11-17'),
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 30000 },
        ],
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    const data = res.body.data;
    assert.equal(data.overallStatus, 'within_budget');
    assert.equal(data.summary.allocatedBudget, 50000);
    assert.equal(data.summary.previousExpenses, 0);
    assert.equal(data.summary.currentVoucherAmount, 30000);
    assert.equal(data.summary.availableBudget, 50000);
    assert.equal(data.summary.projectedUtilization, 30000);
    assert.equal(data.summary.remainingBudget, 20000);
    assert.equal(data.summary.utilizationPercentage, 60);
    assert.equal(data.summary.statusLabel, 'Within Budget');
  });

  test('Scenario 2: Budget ₹50,000, Expense ₹50,000 -> Budget Fully Utilized (100%, remaining ₹0)', async () => {
    const res = await request(app)
      .post(`/api/companies/${aakashCompany._id}/budgets/check-voucher`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        branch: bhopalBranch._id,
        date: new Date('2026-11-17'),
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 50000 },
        ],
      });

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.overallStatus, 'fully_utilized');
    assert.equal(data.summary.utilizationPercentage, 100);
    assert.equal(data.summary.remainingBudget, 0);
    assert.equal(data.summary.statusLabel, 'Budget Fully Utilized');
  });

  test('Scenario 3: Budget ₹50,000, Expense ₹60,000 -> Budget Exceeded (exceeded by ₹10,000)', async () => {
    const res = await request(app)
      .post(`/api/companies/${aakashCompany._id}/budgets/check-voucher`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        branch: bhopalBranch._id,
        date: new Date('2026-11-17'),
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 60000 },
        ],
      });

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.overallStatus, 'exceeded');
    assert.equal(data.summary.exceededAmount, 10000);
    assert.equal(data.summary.remainingBudget, -10000);
    assert.equal(data.hasWarnings, true);
    assert.ok(data.warnings.length > 0);
  });

  test('Scenario 4: No active budget mapping -> Show appropriate status and warning', async () => {
    const cashLedger = await Ledger.findOne({ company: aakashCompany._id, name: /Cash/i });
    const res = await request(app)
      .post(`/api/companies/${aakashCompany._id}/budgets/check-voucher`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        branch: bhopalBranch._id,
        date: new Date('2026-11-17'),
        entries: [
          { ledger: cashLedger._id, type: 'Dr', amount: 15000 },
        ],
      });

    assert.equal(res.status, 200);
    const data = res.body.data;
    assert.equal(data.overallStatus, 'no_budget');
    assert.equal(data.summary.statusLabel, 'No Active Budget');
    assert.ok(data.details[0].message.includes('No active budget mapping found'));
  });

  test('Scenario 5: Previous expenses exist -> Include them in budget utilization calculation', async () => {
    const cashLedger = await Ledger.findOne({ company: aakashCompany._id, name: /Cash/i });
    // Create a temporary posted voucher of 15,000
    const postedVoucher = await Voucher.create({
      company: aakashCompany._id,
      branch: bhopalBranch._id,
      voucherType: paymentVoucherType._id,
      voucherNumber: 'TEST-SCENARIO-5-API',
      date: new Date('2026-11-17'),
      status: 'posted',
      entries: [
        { ledger: rentLedger._id, type: 'Dr', amount: 15000 },
        { ledger: cashLedger._id, type: 'Cr', amount: 15000 },
      ],
      totalDebit: 15000,
      totalCredit: 15000,
      difference: 0,
    });

    try {
      const res = await request(app)
        .post(`/api/companies/${aakashCompany._id}/budgets/check-voucher`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          branch: bhopalBranch._id,
          date: new Date('2026-11-17'),
          entries: [
            { ledger: rentLedger._id, type: 'Dr', amount: 30000 },
          ],
        });

      assert.equal(res.status, 200);
      const data = res.body.data;
      // Allocated: 50,000, Previous: 15,000, Current: 30,000, Projected: 45,000, Remaining: 5,000 (90%)
      assert.equal(data.summary.allocatedBudget, 50000);
      assert.equal(data.summary.previousExpenses, 15000);
      assert.equal(data.summary.currentVoucherAmount, 30000);
      assert.equal(data.summary.availableBudget, 35000);
      assert.equal(data.summary.projectedUtilization, 45000);
      assert.equal(data.summary.remainingBudget, 5000);
      assert.equal(data.summary.utilizationPercentage, 90);
      assert.equal(data.overallStatus, 'within_budget');
    } finally {
      await Voucher.deleteOne({ _id: postedVoucher._id });
    }
  });

  test('Scenario 6: Edit mode excludes current voucher from previous expenses', async () => {
    const cashLedger = await Ledger.findOne({ company: aakashCompany._id, name: /Cash/i });
    // Create a temporary posted voucher of 30,000
    const postedVoucher = await Voucher.create({
      company: aakashCompany._id,
      branch: bhopalBranch._id,
      voucherType: paymentVoucherType._id,
      voucherNumber: 'TEST-SCENARIO-6-EDIT',
      date: new Date('2026-11-17'),
      status: 'posted',
      entries: [
        { ledger: rentLedger._id, type: 'Dr', amount: 30000 },
        { ledger: cashLedger._id, type: 'Cr', amount: 30000 },
      ],
      totalDebit: 30000,
      totalCredit: 30000,
      difference: 0,
    });

    try {
      // Exclude this voucher (as if editing it)
      const res = await request(app)
        .post(`/api/companies/${aakashCompany._id}/budgets/check-voucher`)
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          branch: bhopalBranch._id,
          date: new Date('2026-11-17'),
          voucherId: postedVoucher._id,
          entries: [
            { ledger: rentLedger._id, type: 'Dr', amount: 30000 },
          ],
        });

      assert.equal(res.status, 200);
      const data = res.body.data;
      // Because voucher is excluded, previous expenses must be 0!
      assert.equal(data.summary.previousExpenses, 0);
      assert.equal(data.summary.remainingBudget, 20000);
      assert.equal(data.summary.utilizationPercentage, 60);
    } finally {
      await Voucher.deleteOne({ _id: postedVoucher._id });
    }
  });
});
