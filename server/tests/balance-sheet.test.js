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

describe('Balance Sheet Report Module', () => {
  let superAdminToken;
  let accountantToken;
  let unauthorizedToken;
  let companyAId;
  let companyBId;

  // Voucher Types
  let paymentVchTypeA;
  let receiptVchTypeA;
  let journalVchTypeA;

  // Company A Ledgers
  let bankLedgerA; // Current Assets
  let cashLedgerA; // Current Assets
  let machineryLedgerA; // Fixed Assets
  let debtorLedgerA; // Current Assets (Sundry Debtors)
  let creditorLedgerA; // Current Liabilities (Sundry Creditors)
  let bankLoanLedgerA; // Loans (Liability)
  let capitalLedgerA; // Capital Account (Equity)
  let salesLedgerA; // Income (affects P&L)
  let expenseLedgerA; // Expense (affects P&L)

  // Company B Ledgers
  let bankLedgerB;
  let capitalLedgerB;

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
        name: `BalanceSheet Corp A ${Date.now()}`,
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
        name: `BalanceSheet Corp B ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    await seedCompanyPredefinedGroups(companyBId);
    await seedCompanyPredefinedLedgers(companyBId);
    await seedCompanyPredefinedVoucherTypes(companyBId);

    // 4. Voucher Types
    paymentVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Payment' });
    receiptVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Receipt' });
    journalVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Journal' });

    // 5. Predefined Groups
    const bankGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' });
    const cashGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Cash-in-Hand' });
    const fixedAssetsGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Fixed Assets' });
    const debtorsGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Sundry Debtors' });
    const creditorsGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Sundry Creditors' });
    const loansGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Loans (Liability)' });
    const capitalGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Capital Account' });
    const salesGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Sales Accounts' });
    const indirectExpGroup = await AccountingGroup.findOne({ company: companyAId, name: 'Indirect Expenses' });

    // 6. Create Ledgers for Company A
    // Opening State:
    // Assets:
    // - Machinery: 300,000 Dr
    // - Bank: 150,000 Dr
    // - Cash: 50,000 Dr
    // Total Assets = 500,000
    // Liabilities & Equity:
    // - Capital Account: 350,000 Cr
    // - Bank Loan: 150,000 Cr
    // Total Liabilities & Equity = 500,000 -> Initial Opening State is Balanced!
    const machRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Factory Machinery BS',
        group: fixedAssetsGroup._id,
        openingBalance: 300000,
        openingBalanceType: 'Dr',
      });
    machineryLedgerA = machRes.body.data.ledger;

    const bankRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'HDFC Current A/c BS',
        group: bankGroup._id,
        openingBalance: 150000,
        openingBalanceType: 'Dr',
      });
    bankLedgerA = bankRes.body.data.ledger;

    const cashRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Petty Cash BS',
        group: cashGroup._id,
        openingBalance: 50000,
        openingBalanceType: 'Dr',
      });
    cashLedgerA = cashRes.body.data.ledger;

    const capRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Shareholders Capital BS',
        group: capitalGroup._id,
        openingBalance: 350000,
        openingBalanceType: 'Cr',
      });
    capitalLedgerA = capRes.body.data.ledger;

    const loanRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Term Loan BS',
        group: loansGroup._id,
        openingBalance: 150000,
        openingBalanceType: 'Cr',
      });
    bankLoanLedgerA = loanRes.body.data.ledger;

    const debtorRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Acme Corp Debtor BS',
        group: debtorsGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    debtorLedgerA = debtorRes.body.data.ledger;

    const credRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Zenith Supplier BS',
        group: creditorsGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    creditorLedgerA = credRes.body.data.ledger;

    const salesRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Consulting Revenue BS',
        group: salesGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    salesLedgerA = salesRes.body.data.ledger;

    const expRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Electricity BS',
        group: indirectExpGroup._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    expenseLedgerA = expRes.body.data.ledger;

    // 7. Company B Ledgers
    const bBankGroup = await AccountingGroup.findOne({ company: companyBId, name: 'Bank Accounts' });
    const bCapGroup = await AccountingGroup.findOne({ company: companyBId, name: 'Capital Account' });

    const bBankRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Company B Bank BS',
        group: bBankGroup._id,
        openingBalance: 999999,
        openingBalanceType: 'Dr',
      });
    bankLedgerB = bBankRes.body.data.ledger;

    const bCapRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Company B Capital BS',
        group: bCapGroup._id,
        openingBalance: 999999,
        openingBalanceType: 'Cr',
      });
    capitalLedgerB = bCapRes.body.data.ledger;

    // 8. Roles & Users for RBAC testing
    const accountantRole = await Role.create({
      name: `BS Accountant Role ${Date.now()}`,
      key: `bs_acc_${Date.now()}`,
      company: companyAId,
      permissions: ['companies.read', 'reports.read', 'ledgers.read', 'vouchers.read'],
    });

    const accountantUser = await User.create({
      name: 'Accountant BS User',
      email: `accountant-bs-${Date.now()}@fids.local`,
      passwordHash: 'dummyHash123',
      roles: [accountantRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    accountantToken = generateToken(accountantUser);

    const unauthorizedRole = await Role.create({
      name: `BS Unauthorized Role ${Date.now()}`,
      key: `bs_unauth_${Date.now()}`,
      company: companyAId,
      permissions: ['companies.read', 'users.read'], // No reports.read or ledgers.read
    });

    const unauthorizedUser = await User.create({
      name: 'Unauthorized BS User',
      email: `unauthorized-bs-${Date.now()}@fids.local`,
      passwordHash: 'dummyHash123',
      roles: [unauthorizedRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    unauthorizedToken = generateToken(unauthorizedUser);
  });

  after(async () => {
    await disconnectDB();
  });

  test('1. Baseline Balance Sheet: correctly calculates opening balances and validates Assets = Liabilities + Equity', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const data = res.body.data;
    assert.ok(data.summary);
    assert.equal(data.summary.totalAssets, 500000); // 300,000 + 150,000 + 50,000
    assert.equal(data.summary.totalLiabilities, 150000); // Bank Loan 150,000
    assert.equal(data.summary.totalEquity, 350000); // Shareholders Capital 350,000
    assert.equal(data.summary.totalLiabilitiesAndEquity, 500000);
    assert.equal(data.summary.difference, 0);
    assert.equal(data.summary.isBalanced, true);
    assert.equal(data.summary.accumulatedNetProfit, 0);

    // Verify sections
    assert.ok(data.assets.allGroups.length > 0);
    assert.ok(data.liabilitiesAndEquity.allGroups.length > 0);
  });

  test('2. Dynamic Net Profit Integration: posted revenue increases Assets and Equity, keeping Balance Sheet in balance', async () => {
    // Post a Receipt Voucher on 2026-04-10:
    // Debit Bank: 80,000
    // Credit Consulting Revenue: 80,000
    const vchRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        voucherNumber: `REC-BS-${Date.now()}`,
        date: '2026-04-10',
        narration: 'Consulting fees received in bank',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 80000 },
          { ledger: salesLedgerA._id, type: 'Cr', amount: 80000 },
        ],
      });
    assert.equal(vchRes.status, 201);
    const voucherId = vchRes.body.data.voucher._id;

    // Post the voucher
    const postRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${voucherId}/post`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(postRes.status, 200);

    // Verify Balance Sheet
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const summary = res.body.data.summary;

    // Assets: Machinery 300,000 + Bank (150,000 + 80,000 = 230,000) + Cash 50,000 = 580,000
    assert.equal(summary.totalAssets, 580000);
    // External Liabilities: Loan 150,000
    assert.equal(summary.totalLiabilities, 150000);
    // Net Profit: +80,000
    assert.equal(summary.accumulatedNetProfit, 80000);
    // Equity: Capital 350,000 + Net Profit 80,000 = 430,000
    assert.equal(summary.totalEquity, 430000);
    // Total Liabilities & Equity: 150,000 + 430,000 = 580,000
    assert.equal(summary.totalLiabilitiesAndEquity, 580000);
    assert.equal(summary.difference, 0);
    assert.equal(summary.isBalanced, true);
  });

  test('3. Dynamic Net Loss Integration: posted expenses reduce Equity and Assets appropriately', async () => {
    // Post a Payment Voucher on 2026-04-15:
    // Debit Office Electricity: 20,000
    // Credit Bank: 20,000
    const vchRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        voucherNumber: `PAY-BS-${Date.now()}`,
        date: '2026-04-15',
        narration: 'Office electricity paid from bank',
        entries: [
          { ledger: expenseLedgerA._id, type: 'Dr', amount: 20000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 20000 },
        ],
      });
    assert.equal(vchRes.status, 201);
    const voucherId = vchRes.body.data.voucher._id;

    // Post the voucher
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${voucherId}/post`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Verify Balance Sheet
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const summary = res.body.data.summary;

    // Bank was 230,000 - 20,000 = 210,000. Total Assets = 300,000 + 210,000 + 50,000 = 560,000
    assert.equal(summary.totalAssets, 560000);
    // Net Profit: Income 80,000 - Expense 20,000 = 60,000
    assert.equal(summary.accumulatedNetProfit, 60000);
    // Equity: Capital 350,000 + Net Profit 60,000 = 410,000
    assert.equal(summary.totalEquity, 410000);
    // External Liabilities: 150,000
    assert.equal(summary.totalLiabilities, 150000);
    // Total Liabilities & Equity: 150,000 + 410,000 = 560,000
    assert.equal(summary.totalLiabilitiesAndEquity, 560000);
    assert.equal(summary.difference, 0);
    assert.equal(summary.isBalanced, true);
  });

  test('4. As-on cut-off date filtering: vouchers after asOnDate cut-off are strictly excluded', async () => {
    // Post a voucher on 2026-05-20:
    // Debit Debtor: 50,000
    // Credit Consulting Revenue: 50,000
    const futureVchRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        voucherNumber: `JRN-FUTURE-${Date.now()}`,
        date: '2026-05-20',
        narration: 'Future consulting revenue invoice',
        entries: [
          { ledger: debtorLedgerA._id, type: 'Dr', amount: 50000 },
          { ledger: salesLedgerA._id, type: 'Cr', amount: 50000 },
        ],
      });
    const futureVchId = futureVchRes.body.data.voucher._id;
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${futureVchId}/post`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Query As-on Date: 2026-04-30 (Before May 20)
    const cutoffRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet?asOnDate=2026-04-30`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(cutoffRes.status, 200);
    const cutoffSummary = cutoffRes.body.data.summary;
    // Should NOT include the 50,000 from May 20
    assert.equal(cutoffSummary.totalAssets, 560000);
    assert.equal(cutoffSummary.accumulatedNetProfit, 60000);
    assert.equal(cutoffSummary.totalEquity, 410000);
    assert.equal(cutoffSummary.isBalanced, true);

    // Query As-on Date: 2026-05-31 (Includes May 20)
    const fullRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet?asOnDate=2026-05-31`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(fullRes.status, 200);
    const fullSummary = fullRes.body.data.summary;
    // Total Assets now includes Debtor 50,000 -> 560,000 + 50,000 = 610,000
    assert.equal(fullSummary.totalAssets, 610000);
    // Net Profit now 60,000 + 50,000 = 110,000
    assert.equal(fullSummary.accumulatedNetProfit, 110000);
    assert.equal(fullSummary.totalEquity, 460000);
    assert.equal(fullSummary.totalLiabilitiesAndEquity, 610000);
    assert.equal(fullSummary.isBalanced, true);
  });

  test('5. Draft and cancelled vouchers are strictly excluded from Balance Sheet calculations', async () => {
    // 1. Create a DRAFT voucher (not posted)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        voucherNumber: `PAY-DRAFT-${Date.now()}`,
        date: '2026-04-12',
        narration: 'Draft payment to creditor',
        status: 'draft',
        entries: [
          { ledger: creditorLedgerA._id, type: 'Dr', amount: 77777 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 77777 },
        ],
      });

    // 2. Create and CANCEL a voucher
    const canVchRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        voucherNumber: `REC-CANCEL-${Date.now()}`,
        date: '2026-04-12',
        narration: 'Cancelled receipt',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 88888 },
          { ledger: capitalLedgerA._id, type: 'Cr', amount: 88888 },
        ],
      });
    const canVchId = canVchRes.body.data.voucher._id;
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${canVchId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Accidental entry test' });

    // Verify Balance Sheet as of 2026-04-30
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet?asOnDate=2026-04-30`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const summary = res.body.data.summary;
    // Total Assets remains 560,000 (draft 77,777 and cancelled 88,888 have no effect)
    assert.equal(summary.totalAssets, 560000);
    assert.equal(summary.totalLiabilities, 150000);
    assert.equal(summary.isBalanced, true);
  });

  test('6. Multi-company data isolation: Company B data does not contaminate Company A', async () => {
    // Check Company B Balance Sheet
    const bRes = await request(app)
      .get(`/api/companies/${companyBId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(bRes.status, 200);
    const bSummary = bRes.body.data.summary;
    assert.equal(bSummary.totalAssets, 999999);
    assert.equal(bSummary.totalEquity, 999999);
    assert.equal(bSummary.isBalanced, true);

    // Verify Company A does NOT have 999,999 anywhere
    const aRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(aRes.status, 200);
    const aSummary = aRes.body.data.summary;
    assert.notEqual(aSummary.totalAssets, 999999);
  });

  test('7. Initial Opening Imbalance reporting: accurately reports non-zero difference without forcing zero', async () => {
    // Create Company C with intentionally unbalanced opening ledgers
    const compCRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Unbalanced Corp C ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    const companyCId = compCRes.body.data.company._id;
    await seedCompanyPredefinedGroups(companyCId);
    await seedCompanyPredefinedLedgers(companyCId);

    const bankGroupC = await AccountingGroup.findOne({ company: companyCId, name: 'Bank Accounts' });
    const capGroupC = await AccountingGroup.findOne({ company: companyCId, name: 'Capital Account' });

    // Bank: 100,000 Dr
    await request(app)
      .post(`/api/companies/${companyCId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bank Corp C',
        group: bankGroupC._id,
        openingBalance: 100000,
        openingBalanceType: 'Dr',
      });

    // Capital: 70,000 Cr -> Imbalance of 30,000!
    await request(app)
      .post(`/api/companies/${companyCId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Capital Corp C',
        group: capGroupC._id,
        openingBalance: 70000,
        openingBalanceType: 'Cr',
      });

    const cRes = await request(app)
      .get(`/api/companies/${companyCId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(cRes.status, 200);
    const cSummary = cRes.body.data.summary;
    assert.equal(cSummary.totalAssets, 100000);
    assert.equal(cSummary.totalLiabilitiesAndEquity, 70000);
    assert.equal(cSummary.difference, 30000);
    assert.equal(cSummary.isBalanced, false);
  });

  test('8. RBAC: User with reports.read / ledgers.read can view Balance Sheet, unauthorized user receives 403', async () => {
    // Authorized user
    const authRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(authRes.status, 200);
    assert.equal(authRes.body.success, true);

    // Unauthorized user
    const unauthRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${unauthorizedToken}`);
    assert.equal(unauthRes.status, 403);
    assert.equal(unauthRes.body.success, false);
  });

  test('9. Bank Overdraft & Net Loss presentation: Office Rent (₹100 Dr) and Test HDFC Bank (₹100 Cr) must show Total Assets = ₹0, Bank Overdraft = ₹100, Net Loss = ₹100 reduction in Equity, Total Liabilities & Equity = ₹0', async () => {
    // Create dedicated Company D for the exact scenario reported by user
    const compDRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Bank Overdraft Test Corp D ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    const companyDId = compDRes.body.data.company._id;
    await seedCompanyPredefinedGroups(companyDId);
    await seedCompanyPredefinedLedgers(companyDId);
    await seedCompanyPredefinedVoucherTypes(companyDId);

    const bankGroupD = await AccountingGroup.findOne({ company: companyDId, name: 'Bank Accounts' });
    const expGroupD = await AccountingGroup.findOne({ company: companyDId, name: 'Indirect Expenses' });
    const payVchTypeD = await VoucherType.findOne({ company: companyDId, category: 'Payment' });

    // 1. Create Test HDFC Bank under Bank Accounts with 0 opening balance
    const hdfcRes = await request(app)
      .post(`/api/companies/${companyDId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Test HDFC Bank',
        group: bankGroupD._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    const hdfcLedger = hdfcRes.body.data.ledger;

    // 2. Create Office Rent under Indirect Expenses with 0 opening balance
    const rentRes = await request(app)
      .post(`/api/companies/${companyDId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent',
        group: expGroupD._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    const rentLedger = rentRes.body.data.ledger;

    // 3. Post Payment Voucher: Debit Office Rent ₹100, Credit Test HDFC Bank ₹100
    const vchRes = await request(app)
      .post(`/api/companies/${companyDId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: payVchTypeD._id,
        voucherNumber: `PAY-OD-${Date.now()}`,
        date: '2026-04-10',
        narration: 'Office Rent payment causing bank overdraft',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 100 },
          { ledger: hdfcLedger._id, type: 'Cr', amount: 100 },
        ],
      });
    const vchId = vchRes.body.data.voucher._id;
    await request(app)
      .post(`/api/companies/${companyDId}/vouchers/${vchId}/post`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // 4. Fetch Balance Sheet Report
    const res = await request(app)
      .get(`/api/companies/${companyDId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;
    const summary = data.summary;

    // Strict requirements:
    // - Total Assets: ₹0 (not -100)
    assert.equal(summary.totalAssets, 0, 'Total Assets must be 0, not -100');
    // - Bank Overdraft: ₹100 under Liabilities
    assert.equal(summary.bankOverdraft, 100, 'Bank Overdraft must be 100');
    assert.equal(summary.totalLiabilities, 100, 'External Liabilities must be 100');
    // - Accumulated Net Loss: ₹100 reduction in Equity
    assert.equal(summary.accumulatedNetProfit, -100, 'Net loss must be -100');
    assert.equal(summary.isProfit, false);
    assert.equal(summary.totalEquity, -100, 'Total Equity must be reduced by 100 to -100');
    // - Total Liabilities & Equity: ₹0 (100 + (-100) = 0)
    assert.equal(summary.totalLiabilitiesAndEquity, 0, 'Total Liabilities & Equity must be 0');
    // - Balanced status with 0 difference
    assert.equal(summary.difference, 0, 'Difference must be 0');
    assert.equal(summary.isBalanced, true, 'Balance Sheet must report balanced status');

    // 5. Verify Liabilities section contains Bank Overdraft
    const loansGroupNode = data.liabilitiesAndEquity.allGroups.find(
      (g) => g.name === 'Loans (Liability)'
    );
    assert.ok(loansGroupNode, 'Loans (Liability) must exist in liabilities');
    assert.equal(loansGroupNode.totalAmount, 100);

    const odSubgroup = loansGroupNode.subgroups.find(
      (s) => s.name === 'Bank Overdraft' || s.alias === 'Bank OD A/c'
    );
    assert.ok(odSubgroup, 'Bank Overdraft subgroup must exist under Loans (Liability)');
    assert.equal(odSubgroup.totalAmount, 100);
    assert.equal(odSubgroup.ledgers.length, 1);
    assert.equal(odSubgroup.ledgers[0].name, 'Test HDFC Bank');
    assert.equal(odSubgroup.ledgers[0].closingBalance, 100);
    assert.equal(odSubgroup.ledgers[0].closingBalanceType, 'Cr');
    assert.equal(odSubgroup.ledgers[0].isBankOverdraft, true);

    // 6. Verify Assets section does NOT have negative Bank Accounts
    const currentAssetsNode = data.assets.allGroups.find(
      (g) => g.name === 'Current Assets'
    );
    assert.ok(currentAssetsNode, 'Current Assets must exist');
    assert.equal(currentAssetsNode.totalAmount, 0, 'Current Assets total must be 0');
    const bankAccountsSub = currentAssetsNode.subgroups.find(
      (s) => s.name === 'Bank Accounts'
    );
    if (bankAccountsSub) {
      assert.equal(bankAccountsSub.totalAmount, 0);
      assert.equal(bankAccountsSub.ledgers.length, 0, 'Overdrawn HDFC bank must not be in Assets');
    }

    // 7. Verify original ledger master data in MongoDB is NOT modified
    const dbLedger = await Ledger.findById(hdfcLedger._id).lean();
    assert.equal(dbLedger.group.toString(), bankGroupD._id.toString(), 'Original group in DB must remain Bank Accounts');
  });

  test('10. Bank balance classification: normal debit balance stays in Assets, zero stays in Assets with 0, and credit moves to Overdraft without double-counting', async () => {
    // Create Company E
    const compERes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Bank Classification Corp E ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    const companyEId = compERes.body.data.company._id;
    await seedCompanyPredefinedGroups(companyEId);
    await seedCompanyPredefinedLedgers(companyEId);

    const bankGroupE = await AccountingGroup.findOne({ company: companyEId, name: 'Bank Accounts' });

    // 1. Bank A: Positive Debit balance of ₹50,000
    await request(app)
      .post(`/api/companies/${companyEId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bank A Normal Debit',
        group: bankGroupE._id,
        openingBalance: 50000,
        openingBalanceType: 'Dr',
      });

    // 2. Bank B: Zero balance
    await request(app)
      .post(`/api/companies/${companyEId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bank B Zero Balance',
        group: bankGroupE._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });

    // 3. Bank C: Overdrawn Credit balance of ₹20,000
    await request(app)
      .post(`/api/companies/${companyEId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Bank C Overdrawn Credit',
        group: bankGroupE._id,
        openingBalance: 20000,
        openingBalanceType: 'Cr',
      });

    const res = await request(app)
      .get(`/api/companies/${companyEId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const summary = res.body.data.summary;
    const assets = res.body.data.assets;
    const liabilities = res.body.data.liabilitiesAndEquity;

    // Assets must include ONLY Bank A (50,000) and Bank B (0) -> 50,000 total (not 50,000 - 20,000 = 30,000)
    assert.equal(summary.totalAssets, 50000, 'Assets must equal 50000 from positive bank balance');

    const currentAssets = assets.allGroups.find((g) => g.name === 'Current Assets');
    const bankAccountsSub = currentAssets.subgroups.find((s) => s.name === 'Bank Accounts');
    assert.equal(bankAccountsSub.totalAmount, 50000);
    assert.equal(bankAccountsSub.ledgers.length, 2);
    assert.ok(bankAccountsSub.ledgers.some((l) => l.name === 'Bank A Normal Debit' && l.closingBalance === 50000));
    assert.ok(bankAccountsSub.ledgers.some((l) => l.name === 'Bank B Zero Balance' && l.closingBalance === 0));

    // Liabilities must include Bank C as Bank Overdraft (20,000)
    assert.equal(summary.bankOverdraft, 20000);
    assert.equal(summary.totalLiabilities, 20000);

    const loansGroup = liabilities.allGroups.find((g) => g.name === 'Loans (Liability)');
    const odSub = loansGroup.subgroups.find((s) => s.name === 'Bank Overdraft' || s.alias === 'Bank OD A/c');
    assert.equal(odSub.totalAmount, 20000);
    assert.equal(odSub.ledgers.length, 1);
    assert.equal(odSub.ledgers[0].name, 'Bank C Overdrawn Credit');

    // Each bank account is counted in exactly one section:
    // Total gross debits (Assets: 50,000) - Total gross credits (Liabilities: 20,000) = 30,000 (matching initial opening difference)
    assert.equal(summary.difference, 30000);
  });

  test('11. Prevention of duplicate P&L inclusion with existing retained earnings: Net loss reduces existing P&L opening balance accurately', async () => {
    // Create Company F
    const compFRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `P&L Integration Corp F ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    const companyFId = compFRes.body.data.company._id;
    await seedCompanyPredefinedGroups(companyFId);
    await seedCompanyPredefinedLedgers(companyFId);
    await seedCompanyPredefinedVoucherTypes(companyFId);

    // Update system Profit & Loss A/c to have opening retained earnings of ₹5,000 Cr
    const plLedger = await Ledger.findOne({ company: companyFId, isSystem: true, name: 'Profit & Loss A/c' });
    await Ledger.findByIdAndUpdate(plLedger._id, {
      openingBalance: 5000,
      openingBalanceType: 'Cr',
    });

    const expGroupF = await AccountingGroup.findOne({ company: companyFId, name: 'Indirect Expenses' });
    const bankGroupF = await AccountingGroup.findOne({ company: companyFId, name: 'Bank Accounts' });
    const payVchTypeF = await VoucherType.findOne({ company: companyFId, category: 'Payment' });

    const bankLedgerF = await Ledger.create({
      company: companyFId,
      name: 'Bank F',
      group: bankGroupF._id,
      openingBalance: 5000,
      openingBalanceType: 'Dr',
    });

    const expLedgerF = await Ledger.create({
      company: companyFId,
      name: 'Office Tea Expense',
      group: expGroupF._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    // Post an expense payment of ₹500 from bank:
    // Net Loss is ₹500. Retained P&L is 5000 Cr.
    // Resulting P&L in Equity must be 5000 - 500 = 4500 Cr (counted once!)
    const vchRes = await request(app)
      .post(`/api/companies/${companyFId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: payVchTypeF._id,
        voucherNumber: `PAY-PL-${Date.now()}`,
        date: '2026-04-10',
        narration: 'Office tea payment',
        entries: [
          { ledger: expLedgerF._id, type: 'Dr', amount: 500 },
          { ledger: bankLedgerF._id, type: 'Cr', amount: 500 },
        ],
      });
    const vchId = vchRes.body.data.voucher._id;
    await request(app)
      .post(`/api/companies/${companyFId}/vouchers/${vchId}/post`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const res = await request(app)
      .get(`/api/companies/${companyFId}/reports/balance-sheet`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const summary = res.body.data.summary;
    // Bank is 5000 - 500 = 4500 Dr.
    assert.equal(summary.totalAssets, 4500);
    // Net profit from current period is -500.
    assert.equal(summary.accumulatedNetProfit, -500);
    // Total Equity: 5000 retained base - 500 current loss = 4500.
    assert.equal(summary.totalEquity, 4500);
    assert.equal(summary.totalLiabilitiesAndEquity, 4500);
    assert.equal(summary.difference, 0);
    assert.equal(summary.isBalanced, true);
  });
});
