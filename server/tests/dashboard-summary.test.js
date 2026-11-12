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
import { getDashboardSummary, resolvePeriodDates } from '../src/services/dashboardSummaryService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Dashboard Summary & Analytics Module', () => {
  let superAdminToken;
  let viewerToken;
  let companyId;
  let cashLedger;
  let bankLedger;
  let salesLedger;
  let rentLedger;
  let debtorLedger;
  let creditorLedger;
  let paymentVchType;
  let receiptVchType;
  let salesVchType;

  before(async () => {
    try {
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

    // 2. Viewer Role & User (Read-only)
    let viewerRole = await Role.findOne({ key: 'viewer' });
    if (!viewerRole) {
      viewerRole = await Role.create({
        name: 'Viewer',
        key: 'viewer',
        permissions: ['companies.read', 'ledgers.read', 'reports.read', 'vouchers.read'],
        isSystem: false,
        status: 'active',
      });
    }

    let viewerUser = await User.findOne({ email: 'viewer_dash@fids.local' });
    if (!viewerUser) {
      viewerUser = await User.create({
        name: 'Read Only Viewer',
        email: 'viewer_dash@fids.local',
        passwordHash: '$2b$10$abcdefghijklmnopqrstuvwxyz1234567890dummyhashforviewer',
        roles: [viewerRole._id],
        status: 'active',
      });
    }
    viewerUser = await User.findOne({ email: 'viewer_dash@fids.local' }).populate('roles');
    viewerToken = generateToken(viewerUser);

    // 3. Test Company
    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Dashboard Test Enterprise ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencySymbol: '₹',
        currencyCode: 'INR',
      });
    assert.equal(compRes.status, 201);
    companyId = compRes.body.data.company._id;

    // Assign company to viewer user
    await User.findByIdAndUpdate(viewerUser._id, { $addToSet: { assignedCompanies: companyId } });
    viewerUser = await User.findById(viewerUser._id).populate('roles');
    viewerToken = generateToken(viewerUser);

    await seedCompanyPredefinedGroups(companyId);
    await seedCompanyPredefinedLedgers(companyId);
    await seedCompanyPredefinedVoucherTypes(companyId);

    paymentVchType = await VoucherType.findOne({ company: companyId, category: 'Payment' });
    receiptVchType = await VoucherType.findOne({ company: companyId, category: 'Receipt' });
    salesVchType = await VoucherType.findOne({ company: companyId, category: 'Sales' });

    cashLedger = await Ledger.findOne({ company: companyId, name: 'Cash' });
    
    // Create Bank Ledger
    const bankGroup = await AccountingGroup.findOne({ company: companyId, name: 'Bank Accounts' });
    const bankRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'HDFC Current Bank',
        group: bankGroup._id,
        accountType: 'Bank',
        openingBalance: 100000,
        openingBalanceType: 'Dr',
      });
    bankLedger = bankRes.body.data.ledger;

    // Create Sales Ledger (Income)
    const salesGroup = await AccountingGroup.findOne({ company: companyId, name: 'Sales Accounts' });
    const salesRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Product Sales Revenue',
        group: salesGroup._id,
        accountType: 'Income',
        affectsGrossProfit: true,
      });
    salesLedger = salesRes.body.data.ledger;

    // Create Expense Ledger
    const indExpGroup = await AccountingGroup.findOne({ company: companyId, name: 'Indirect Expenses' });
    const rentRes = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Space Rent',
        group: indExpGroup._id,
        accountType: 'Expense',
      });
    rentLedger = rentRes.body.data.ledger;

    // Post Transaction 1: Rent Payment ₹15,000 via Bank
    const v1Res = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchType._id,
        date: '2026-05-10',
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 15000, narration: 'Rent Dr' },
          { ledger: bankLedger._id, type: 'Cr', amount: 15000, narration: 'Bank Cr' },
        ],
        narration: 'Office Rent Payment for May 2026',
      });
    assert.equal(v1Res.status, 201);

    // Post Transaction 2: Sales Receipt ₹50,000 to Bank
    const v2Res = await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchType._id,
        date: '2026-06-15',
        status: 'posted',
        entries: [
          { ledger: bankLedger._id, type: 'Dr', amount: 50000, narration: 'Bank Dr' },
          { ledger: salesLedger._id, type: 'Cr', amount: 50000, narration: 'Sales Cr' },
        ],
        narration: 'Consulting revenue received in bank',
      });
    assert.equal(v2Res.status, 201);

    // Create Draft Voucher (Must be ignored)
    await request(app)
      .post(`/api/companies/${companyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchType._id,
        date: '2026-06-20',
        status: 'draft',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 99999 },
          { ledger: bankLedger._id, type: 'Cr', amount: 99999 },
        ],
        narration: 'Unposted draft voucher - must not affect dashboard',
      });
    } catch (err) {
      console.error('BEFORE HOOK ERROR:', err);
      throw err;
    }
  });

  after(async () => {
    await disconnectDB();
  });

  test('resolvePeriodDates correctly identifies financial year, quarters and months', () => {
    const comp = { financialYearFrom: '2026-04-01' };
    const fyPeriod = resolvePeriodDates(comp, 'this_fy');
    assert.equal(fyPeriod.periodLabel.includes('FY'), true);
    assert.ok(fyPeriod.fromDate);
    assert.ok(fyPeriod.toDate);

    const mPeriod = resolvePeriodDates(comp, 'this_month');
    assert.ok(mPeriod.fromDate);
    assert.ok(mPeriod.toDate);

    const qPeriod = resolvePeriodDates(comp, 'this_quarter');
    assert.ok(qPeriod.periodLabel.includes('Q'));
  });

  test('getDashboardSummary service calculates accurate posted P&L and Cash/Bank balances', async () => {
    const summary = await getDashboardSummary(companyId, { period: 'this_fy' });
    assert.ok(summary);
    assert.equal(summary.kpi.totalRevenue, 50000);
    assert.equal(summary.kpi.totalExpenses, 15000);
    assert.equal(summary.kpi.netProfitLoss, 35000);
    assert.equal(summary.kpi.isNetProfit, true);
    assert.equal(summary.kpi.netProfit, 35000);
    assert.equal(summary.kpi.netLoss, 0);

    // Bank Opening: 100,000 Dr - 15,000 Cr + 50,000 Dr = 135,000 Dr
    // Cash Opening: 0
    // Combined Cash & Bank = 135,000 Dr
    assert.equal(summary.kpi.cashAndBankBalance, 135000);
    assert.equal(summary.kpi.cashAndBankBalanceType, 'Dr');
    assert.equal(summary.kpi.isOverdrawn, false);

    // Recent posted transactions
    assert.equal(summary.recentTransactions.length, 2);
    assert.equal(summary.recentTransactions[0].status, 'posted');
  });

  test('GET /api/companies/:companyId/reports/dashboard-summary allows viewer access and returns HTTP 200', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/reports/dashboard-summary?period=this_fy`)
      .set('Authorization', `Bearer ${viewerToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    const data = res.body.data;
    assert.equal(data.kpi.totalRevenue, 50000);
    assert.equal(data.kpi.totalExpenses, 15000);
    assert.equal(data.kpi.netProfit, 35000);
    assert.equal(data.kpi.isNetProfit, true);
    assert.equal(data.recentTransactions.length, 2);
    assert.ok(Array.isArray(data.chartData));
  });

  test('GET /api/companies/:companyId/reports/dashboard-summary rejects unauthenticated requests', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/reports/dashboard-summary?period=this_fy`);

    assert.equal(res.status, 401);
  });
});
