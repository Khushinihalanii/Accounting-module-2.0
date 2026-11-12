import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import CreditLimitOverride from '../src/models/CreditLimitOverride.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Credit Limits & Outstanding HTTP API & Loading Verification', () => {
  let authToken;
  let company;
  let debtorGroup;
  let creditorGroup;
  let customerLedger;
  let vendorLedger;
  let salesVoucherType;
  let purchaseVoucherType;
  let salesLedger;
  let purchaseLedger;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    // Clean test records
    await Promise.all([
      Company.deleteMany({ name: 'HTTP Test Company' }),
      User.deleteMany({ email: 'http_test_admin@example.com' }),
    ]);

    // Create Company
    company = await Company.create({
      name: 'HTTP Test Company',
      legalName: 'HTTP Test Company Ltd',
      currency: 'INR',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    // Create Super Admin Role if not exists
    let superAdminRole = await Role.findOne({ key: 'super_admin' });
    if (!superAdminRole) {
      superAdminRole = await Role.create({
        name: 'Super Administrator',
        key: 'super_admin',
        description: 'Full system access',
        permissions: ['*'],
        isSystem: true,
      });
    }

    // Create Super Admin User
    const admin = await User.create({
      name: 'HTTP Admin',
      username: 'http_admin_' + Date.now(),
      email: 'http_test_admin@example.com',
      passwordHash: 'Password123!',
      roles: [superAdminRole._id],
      assignedCompanies: [company._id],
    });
    authToken = generateToken(admin);

    // Create Groups
    debtorGroup = await AccountingGroup.create({
      name: 'Sundry Debtors',
      code: 'SD-HTTP',
      nature: 'Assets',
      company: company._id,
    });

    creditorGroup = await AccountingGroup.create({
      name: 'Sundry Creditors',
      code: 'SC-HTTP',
      nature: 'Liabilities',
      company: company._id,
    });

    const salesGroup = await AccountingGroup.create({
      name: 'Sales Accounts',
      code: 'SA-HTTP',
      nature: 'Income',
      company: company._id,
    });

    const purchaseGroup = await AccountingGroup.create({
      name: 'Purchase Accounts',
      code: 'PA-HTTP',
      nature: 'Expenses',
      company: company._id,
    });

    // Create Ledgers
    customerLedger = await Ledger.create({
      name: 'Alpha Customer',
      code: 'CUST-001',
      group: debtorGroup._id,
      company: company._id,
      accountType: 'Customer',
      creditLimit: 50000,
      creditLimitAction: 'block',
      defaultCreditPeriod: 30,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    vendorLedger = await Ledger.create({
      name: 'Beta Vendor',
      code: 'VEND-001',
      group: creditorGroup._id,
      company: company._id,
      accountType: 'Vendor',
      creditLimit: 25000,
      creditLimitAction: 'warning',
      defaultCreditPeriod: 15,
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });

    salesLedger = await Ledger.create({
      name: 'General Sales',
      code: 'SALE-001',
      group: salesGroup._id,
      company: company._id,
      accountType: 'Other',
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });

    purchaseLedger = await Ledger.create({
      name: 'General Purchases',
      code: 'PUR-001',
      group: purchaseGroup._id,
      company: company._id,
      accountType: 'Other',
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    // Voucher Types
    salesVoucherType = await VoucherType.create({
      name: 'Sales Voucher',
      category: 'Sales',
      code: 'SAL-HTTP',
      company: company._id,
    });

    purchaseVoucherType = await VoucherType.create({
      name: 'Purchase Voucher',
      category: 'Purchase',
      code: 'PUR-HTTP',
      company: company._id,
    });

    // Posted Sales Voucher (Invoice 10,000)
    await Voucher.create({
      company: company._id,
      voucherType: salesVoucherType._id,
      voucherNumber: 'INV/2026/001',
      date: new Date('2026-05-01'),
      status: 'posted',
      entries: [
        { ledger: customerLedger._id, type: 'Dr', amount: 10000 },
        { ledger: salesLedger._id, type: 'Cr', amount: 10000 },
      ],
    });

    // Draft Sales Voucher (Should be excluded)
    await Voucher.create({
      company: company._id,
      voucherType: salesVoucherType._id,
      voucherNumber: 'INV/2026/DRAFT',
      date: new Date('2026-05-02'),
      status: 'draft',
      entries: [
        { ledger: customerLedger._id, type: 'Dr', amount: 99999 },
        { ledger: salesLedger._id, type: 'Cr', amount: 99999 },
      ],
    });

    // Cancelled Sales Voucher (Should be excluded)
    await Voucher.create({
      company: company._id,
      voucherType: salesVoucherType._id,
      voucherNumber: 'INV/2026/CANCELLED',
      date: new Date('2026-05-03'),
      status: 'cancelled',
      entries: [
        { ledger: customerLedger._id, type: 'Dr', amount: 88888 },
        { ledger: salesLedger._id, type: 'Cr', amount: 88888 },
      ],
    });

    // Posted Purchase Voucher (Bill 8,000)
    await Voucher.create({
      company: company._id,
      voucherType: purchaseVoucherType._id,
      voucherNumber: 'BILL/2026/001',
      date: new Date('2026-05-10'),
      status: 'posted',
      entries: [
        { ledger: purchaseLedger._id, type: 'Dr', amount: 8000 },
        { ledger: vendorLedger._id, type: 'Cr', amount: 8000 },
      ],
    });
  });

  after(async () => {
    await Promise.all([
      CreditLimitOverride.deleteMany({ company: company._id }),
      Voucher.deleteMany({ company: company._id }),
      Ledger.deleteMany({ company: company._id }),
      VoucherType.deleteMany({ company: company._id }),
      AccountingGroup.deleteMany({ company: company._id }),
      Company.findByIdAndDelete(company._id),
      User.deleteMany({ email: 'http_test_admin@example.com' }),
    ]);
    await disconnectDB();
  });

  test('1. GET /outstanding (Receivables) responds with 200 and excludes draft/cancelled vouchers', async () => {
    const res = await request(app)
      .get(`/api/companies/${company._id}/outstanding?type=receivable&asOfDate=2026-06-01`)
      .set('Authorization', `Bearer ${authToken}`);

    if (res.status !== 200) {
      console.log('Test 1 failed with status:', res.status, res.body);
    }
    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data);
    assert.ok(Array.isArray(res.body.data.reportItems));
    assert.equal(res.body.data.reportItems.length, 1);
    assert.equal(res.body.data.reportItems[0].billReference, 'INV/2026/001');
    assert.equal(res.body.data.reportItems[0].originalAmount, 10000);
    assert.equal(res.body.data.reportItems[0].remainingAmount, 10000);
    assert.equal(res.body.data.summary.totalOutstanding, 10000);
    assert.equal(res.body.data.summary.totalBillsCount, 1);
  });

  test('2. GET /outstanding?type=payable responds with 200 and vendor bills', async () => {
    const res = await request(app)
      .get(`/api/companies/${company._id}/outstanding?type=payable&asOfDate=2026-06-01`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data);
    assert.equal(res.body.data.reportItems.length, 1);
    assert.equal(res.body.data.reportItems[0].billReference, 'BILL/2026/001');
    assert.equal(res.body.data.reportItems[0].originalAmount, 8000);
    assert.equal(res.body.data.summary.totalOutstanding, 8000);
  });

  test('3. GET /outstanding/ageing responds with 200 and ageing breakdown', async () => {
    const res = await request(app)
      .get(`/api/companies/${company._id}/outstanding/ageing?asOfDate=2026-06-01`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.rows);
    assert.ok(res.body.data.columnTotals);
    assert.equal(typeof res.body.data.columnTotals.totalOutstanding, 'number');
  });

  test('4. GET /outstanding/credit-limits responds with 200 and utilization stats', async () => {
    const res = await request(app)
      .get(`/api/companies/${company._id}/outstanding/credit-limits`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.items));
    assert.ok(res.body.data.summary);
    assert.equal(res.body.data.summary.partiesCount, 2);
    assert.equal(res.body.data.summary.totalCreditExtended, 75000);
  });

  test('5. GET /outstanding/overrides responds with 200 for empty audit list', async () => {
    const res = await request(app)
      .get(`/api/companies/${company._id}/outstanding/overrides`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.overrides));
    assert.equal(res.body.data.overrides.length, 0);
  });

  test('6. Empty results resolve immediately without hanging', async () => {
    const emptyCompany = await Company.create({
      name: 'Empty Test Co',
      currency: 'INR',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    const res = await request(app)
      .get(`/api/companies/${emptyCompany._id}/outstanding`)
      .set('Authorization', `Bearer ${authToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.reportItems.length, 0);
    assert.equal(res.body.data.partySummaries.length, 0);
    assert.equal(res.body.data.summary.totalOutstanding, 0);

    await Company.findByIdAndDelete(emptyCompany._id);
  });
});
