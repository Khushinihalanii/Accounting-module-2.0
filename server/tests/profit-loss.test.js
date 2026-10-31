import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Profit & Loss Account (P&L) Report Module', () => {
  let superAdminToken;
  let accountantToken;
  let unauthorizedToken;
  let companyAId;
  let companyBId;

  // Voucher types
  let paymentVchTypeA;
  let receiptVchTypeA;
  let journalVchTypeA;

  // Ledgers Company A
  let bankLedgerA;
  let salesLedgerA; // Income, Direct (affectsGrossProfit: true)
  let serviceIncomeLedgerA; // Income, Direct
  let interestIncomeLedgerA; // Income, Indirect (affectsGrossProfit: false)
  let purchaseLedgerA; // Expense, Direct (affectsGrossProfit: true)
  let freightLedgerA; // Expense, Direct
  let rentLedgerA; // Expense, Indirect (affectsGrossProfit: false)
  let salaryLedgerA; // Expense, Indirect
  let capitalLedgerA; // Liabilities (Must be EXCLUDED from P&L)

  // Ledgers Company B
  let salesLedgerB;
  let rentLedgerB;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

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

    // 2. Company A
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `ProfitLoss Test Corp A ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compARes.status, 201);
    companyAId = compARes.body.data.company._id;

    await seedCompanyPredefinedGroups(companyAId);
    await seedCompanyPredefinedLedgers(companyAId);
    await seedCompanyPredefinedVoucherTypes(companyAId);

    // 3. Company B (for isolation)
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `ProfitLoss Test Corp B ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    await seedCompanyPredefinedGroups(companyBId);
    await seedCompanyPredefinedLedgers(companyBId);
    await seedCompanyPredefinedVoucherTypes(companyBId);

    // 4. Voucher types
    paymentVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Payment' });
    receiptVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Receipt' });
    journalVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Journal' });

    // 5. Groups in Company A
    const bankGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' });
    const salesGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Sales Accounts' });
    const directIncomeGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Direct Incomes' });
    const indirectIncomeGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Indirect Incomes' });
    const purchaseGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Purchase Accounts' });
    const directExpenseGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Direct Expenses' });
    const indirectExpenseGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Indirect Expenses' });
    const capitalGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Capital Account' });

    // 6. Create Ledgers for Company A
    const bankRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'HDFC Bank PnL',
        group: bankGroup._id,
        openingBalance: 200000,
        openingBalanceType: 'Dr',
      });
    bankLedgerA = bankRes.body.data.ledger;

    const capRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Capital Account PnL',
        group: capitalGroup._id,
        openingBalance: 200000,
        openingBalanceType: 'Cr',
      });
    capitalLedgerA = capRes.body.data.ledger;

    // Direct Income (Sales): Sales Accounts
    const salesRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Product Sales PnL',
        group: salesGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    salesLedgerA = salesRes.body.data.ledger;

    // Direct Income: Direct Incomes
    const srvRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Installation Charges PnL',
        group: directIncomeGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    serviceIncomeLedgerA = srvRes.body.data.ledger;

    // Indirect Income: Indirect Incomes
    const intRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bank Interest Received PnL',
        group: indirectIncomeGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    interestIncomeLedgerA = intRes.body.data.ledger;

    // Direct Expense: Purchase Accounts
    const purchRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Trading Purchases PnL',
        group: purchaseGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    purchaseLedgerA = purchRes.body.data.ledger;

    // Direct Expense: Direct Expenses (Freight inward)
    const frRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Freight Inward PnL',
        group: directExpenseGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    freightLedgerA = frRes.body.data.ledger;

    // Indirect Expense: Indirect Expenses (Rent)
    const rentRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent PnL',
        group: indirectExpenseGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    rentLedgerA = rentRes.body.data.ledger;

    // Indirect Expense: Indirect Expenses (Salaries)
    const salRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Staff Salaries PnL',
        group: indirectExpenseGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    salaryLedgerA = salRes.body.data.ledger;

    // Company B Ledgers
    const salesGroupB = await AccountingGroup.findOne({ company: companyBId, name: 'Sales Accounts' });
    const expGroupB = await AccountingGroup.findOne({ company: companyBId, name: 'Indirect Expenses' });

    const sBRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Sales Company B',
        group: salesGroupB._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    salesLedgerB = sBRes.body.data.ledger;

    const rBRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Rent Company B',
        group: expGroupB._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    rentLedgerB = rBRes.body.data.ledger;

    // 7. Users and Roles for RBAC
    const accountantRole = await Role.create({
      name: `PnL Accountant ${Date.now()}`,
      key: `pnl_acc_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'reports.read', 'vouchers.read', 'vouchers.create'],
      company: companyAId,
    });

    const unauthRole = await Role.create({
      name: `PnL Restricted ${Date.now()}`,
      key: `pnl_unauth_${Date.now()}`,
      permissions: ['companies.read'],
      company: companyAId,
    });

    const accountantUser = await User.create({
      name: 'PnL Accountant User',
      email: `pnl_acc_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [accountantRole._id],
    });
    accountantToken = generateToken(await accountantUser.populate('roles'));

    const unauthUser = await User.create({
      name: 'PnL Unauthorized User',
      email: `pnl_unauth_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [unauthRole._id],
    });
    unauthorizedToken = generateToken(await unauthUser.populate('roles'));

    // 8. Seed Posted Vouchers for Company A
    // Financial numbers designed for verification:
    // DIRECT INCOMES:
    // 1. Sales: ₹100,000 (Cr) on 2026-04-10
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        date: '2026-04-10',
        narration: 'Cash sale of goods',
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 100000 },
          { ledger: salesLedgerA._id, type: 'Cr', amount: 100000 },
        ],
      });

    // 2. Installation charges: ₹20,000 (Cr) on 2026-04-12
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        date: '2026-04-12',
        narration: 'Installation fee',
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 20000 },
          { ledger: serviceIncomeLedgerA._id, type: 'Cr', amount: 20000 },
        ],
      });
    // Total Direct Income = 100,000 + 20,000 = 120,000

    // DIRECT EXPENSES:
    // 3. Purchases: ₹50,000 (Dr) on 2026-04-15
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-04-15',
        narration: 'Stock purchase',
        status: 'posted',
        entries: [
          { ledger: purchaseLedgerA._id, type: 'Dr', amount: 50000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 50000 },
        ],
      });

    // 4. Freight inward: ₹10,000 (Dr) on 2026-04-18
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-04-18',
        narration: 'Freight charges on stock',
        status: 'posted',
        entries: [
          { ledger: freightLedgerA._id, type: 'Dr', amount: 10000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 10000 },
        ],
      });
    // Total Direct Expenses = 50,000 + 10,000 = 60,000
    // => Gross Profit = 120,000 - 60,000 = 60,000

    // INDIRECT INCOME:
    // 5. Interest received: ₹5,000 (Cr) on 2026-05-02
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        date: '2026-05-02',
        narration: 'Savings bank interest',
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 5000 },
          { ledger: interestIncomeLedgerA._id, type: 'Cr', amount: 5000 },
        ],
      });
    // Total Indirect Income = 5,000
    // Total Income = 120,000 + 5,000 = 125,000

    // INDIRECT EXPENSES:
    // 6. Rent: ₹15,000 (Dr) on 2026-05-05
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-05',
        narration: 'Office rent',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 15000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 15000 },
        ],
      });

    // 7. Salaries: ₹20,000 (Dr) on 2026-05-10
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-10',
        narration: 'Staff salaries for April',
        status: 'posted',
        entries: [
          { ledger: salaryLedgerA._id, type: 'Dr', amount: 20000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 20000 },
        ],
      });
    // Total Indirect Expenses = 15,000 + 20,000 = 35,000
    // Total Expenses = 60,000 + 35,000 = 95,000
    // => Net Profit = 125,000 - 95,000 = 30,000

    // 8. DRAFT VOUCHER: Rent ₹50,000 (Must be EXCLUDED)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-12',
        narration: 'Draft unposted rent voucher',
        status: 'draft',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 50000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 50000 },
        ],
      });

    // 9. CANCELLED VOUCHER: Sales ₹80,000 (Must be EXCLUDED)
    const cancelledVch = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        date: '2026-05-15',
        narration: 'Cancelled sales invoice',
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 80000 },
          { ledger: salesLedgerA._id, type: 'Cr', amount: 80000 },
        ],
      });
    await Voucher.findByIdAndUpdate(cancelledVch.body.data.voucher._id, { status: 'cancelled' });
  });

  after(async () => {
    try {
      if (companyAId) {
        await Voucher.deleteMany({ company: companyAId });
        await Ledger.deleteMany({ company: companyAId });
        await AccountingGroup.deleteMany({ company: companyAId });
        await Company.findByIdAndDelete(companyAId);
      }
      if (companyBId) {
        await Voucher.deleteMany({ company: companyBId });
        await Ledger.deleteMany({ company: companyBId });
        await AccountingGroup.deleteMany({ company: companyBId });
        await Company.findByIdAndDelete(companyBId);
      }
    } finally {
      await disconnectDB();
    }
  });

  // TEST 1: Income, Expenses, Gross Profit, and Net Profit
  test('1. Should accurately calculate Direct Income, Direct Expenses, Gross Profit, Indirect Expenses, and Net Profit', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    assert.ok(data.company);
    assert.ok(data.summary);

    // Direct Income = 100,000 (Sales) + 20,000 (Installation) = 120,000
    assert.equal(data.summary.totalDirectIncome, 120000);

    // Direct Expenses = 50,000 (Purchases) + 10,000 (Freight) = 60,000
    assert.equal(data.summary.totalDirectExpenses, 60000);

    // Gross Profit = 120,000 - 60,000 = 60,000
    assert.equal(data.summary.grossProfit, 60000);
    assert.equal(data.summary.grossLoss, 0);
    assert.equal(data.summary.isGrossProfit, true);

    // Indirect Income = 5,000 (Interest received)
    assert.equal(data.summary.totalIndirectIncome, 5000);

    // Indirect Expenses = 15,000 (Rent) + 20,000 (Salaries) = 35,000
    assert.equal(data.summary.totalIndirectExpenses, 35000);

    // Total Income = 120,000 + 5,000 = 125,000
    assert.equal(data.summary.totalIncome, 125000);

    // Total Expenses = 60,000 + 35,000 = 95,000
    assert.equal(data.summary.totalExpenses, 95000);

    // Net Profit = 125,000 - 95,000 = 30,000
    assert.equal(data.summary.netProfit, 30000);
    assert.equal(data.summary.netLoss, 0);
    assert.equal(data.summary.isNetProfit, true);
  });

  // TEST 2: Exclusion of Assets, Liabilities, and Capital Accounts
  test('2. Should strictly exclude Balance Sheet accounts (Bank, Capital, Assets, Liabilities)', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    // Check flatLedgers: none should be Bank or Capital
    const hasBank = data.flatLedgers.some((l) => l.name === 'HDFC Bank PnL');
    const hasCapital = data.flatLedgers.some((l) => l.name === 'Capital Account PnL');
    assert.equal(hasBank, false, 'Bank Account must NOT appear in Profit & Loss statement');
    assert.equal(hasCapital, false, 'Capital Account must NOT appear in Profit & Loss statement');

    // All ledgers in P&L must have nature Income or Expenses
    for (const l of data.flatLedgers) {
      assert.ok(
        l.nature === 'Income' || l.nature === 'Expenses',
        `Ledger ${l.name} has invalid nature ${l.nature} in P&L!`
      );
    }
  });

  // TEST 3: Exclusion of Draft and Cancelled Vouchers
  test('3. Draft vouchers (₹50,000 rent) and Cancelled vouchers (₹80,000 sales) must be strictly excluded', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    // Rent must remain 15,000 (not 15,000 + 50,000 draft = 65,000)
    const rentLedger = data.flatLedgers.find((l) => l._id.toString() === rentLedgerA._id.toString());
    assert.ok(rentLedger);
    assert.equal(rentLedger.netAmount, 15000);

    // Sales must remain 100,000 (not 100,000 + 80,000 cancelled = 180,000)
    const salesLedger = data.flatLedgers.find((l) => l._id.toString() === salesLedgerA._id.toString());
    assert.ok(salesLedger);
    assert.equal(salesLedger.netAmount, 100000);
  });

  // TEST 4: Date Range Filtering (April 2026 Only)
  test('4. Date filter for April 2026 (2026-04-01 to 2026-04-30) excludes May transactions', async () => {
    // In April:
    // Sales: 100,000
    // Installation: 20,000
    // Purchases: 50,000
    // Freight: 10,000
    // Direct Income = 120,000, Direct Expenses = 60,000 => Gross Profit = 60,000
    // May transactions (Interest 5,000, Rent 15,000, Salaries 20,000) not included!
    // Total Income = 120,000, Total Expenses = 60,000 => Net Profit = 60,000
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/profit-loss?fromDate=2026-04-01&toDate=2026-04-30`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    assert.equal(data.summary.totalDirectIncome, 120000);
    assert.equal(data.summary.totalDirectExpenses, 60000);
    assert.equal(data.summary.grossProfit, 60000);
    assert.equal(data.summary.totalIndirectIncome, 0);
    assert.equal(data.summary.totalIndirectExpenses, 0);
    assert.equal(data.summary.netProfit, 60000);
  });

  // TEST 5: Date Range Filtering (May 2026 Only)
  test('5. Date filter for May 2026 (2026-05-01 to 2026-05-31) includes only May activity', async () => {
    // In May:
    // Direct Income = 0, Direct Expenses = 0 => Gross Profit = 0
    // Indirect Income = 5,000
    // Indirect Expenses = 15,000 (rent) + 20,000 (salaries) = 35,000
    // Total Income = 5,000, Total Expenses = 35,000 => Net Loss = 30,000
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/profit-loss?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    assert.equal(data.summary.totalDirectIncome, 0);
    assert.equal(data.summary.totalDirectExpenses, 0);
    assert.equal(data.summary.totalIndirectIncome, 5000);
    assert.equal(data.summary.totalIndirectExpenses, 35000);
    assert.equal(data.summary.totalIncome, 5000);
    assert.equal(data.summary.totalExpenses, 35000);
    assert.equal(data.summary.netLoss, 30000);
    assert.equal(data.summary.isNetProfit, false);
  });

  // TEST 6: Multi-Company Data Isolation
  test('6. Company A report must not include Company B transactions and vice versa', async () => {
    // Create voucher in Company B: Sales 99,000
    await request(app)
      .post(`/api/companies/${companyBId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: (await VoucherType.findOne({ company: companyBId, category: 'Receipt' }))._id,
        date: '2026-04-20',
        narration: 'Company B sale',
        status: 'posted',
        entries: [
          { ledger: (await Ledger.findOne({ company: companyBId, name: 'Cash' }))._id, type: 'Dr', amount: 99000 },
          { ledger: salesLedgerB._id, type: 'Cr', amount: 99000 },
        ],
      });

    const resA = await request(app)
      .get(`/api/companies/${companyAId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(resA.status, 200);
    const dataA = resA.body.data;

    // Company A must not have Company B sales
    assert.equal(dataA.flatLedgers.some((l) => l.name === 'Sales Company B'), false);
    assert.equal(dataA.summary.totalDirectIncome, 120000);

    // Company B report
    const resB = await request(app)
      .get(`/api/companies/${companyBId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resB.status, 200);
    const dataB = resB.body.data;
    assert.equal(dataB.company._id, companyBId.toString());
    assert.equal(dataB.summary.totalDirectIncome, 99000);
  });

  // TEST 7: RBAC Permission Check
  test('7. Users without reports.read or ledgers.read must receive 403 Forbidden', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/profit-loss`)
      .set('Authorization', `Bearer ${unauthorizedToken}`);

    assert.equal(res.status, 403);
  });
});
