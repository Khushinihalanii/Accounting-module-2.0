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
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers, enrichLedgerWithBalances } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Ledger Report Module (TallyPrime Ledger Vouchers Workflow)', () => {
  let superAdminToken;
  let accountantToken;
  let viewerToken;
  let unauthorizedToken;
  let companyAId;
  let companyBId;
  let paymentVchTypeA;
  let receiptVchTypeA;
  let journalVchTypeA;
  let rentLedgerA;
  let bankLedgerA;
  let cashLedgerA;
  let vendorLedgerA; // Credit-normal
  let paymentVchTypeB;
  let rentLedgerB;
  let bankLedgerB;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    // 1. Setup Super Admin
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

    // 2. Setup Company A
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `LedgerReport Test Corp A ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compARes.status, 201);
    companyAId = compARes.body.data.company._id;

    await seedCompanyPredefinedGroups(companyAId);
    await seedCompanyPredefinedLedgers(companyAId);
    await seedCompanyPredefinedVoucherTypes(companyAId);

    // 3. Setup Company B (for multi-company isolation)
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `LedgerReport Test Corp B ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compBRes.status, 201);
    companyBId = compBRes.body.data.company._id;

    await seedCompanyPredefinedGroups(companyBId);
    await seedCompanyPredefinedLedgers(companyBId);
    await seedCompanyPredefinedVoucherTypes(companyBId);

    // 4. Fetch Voucher Types for Company A
    paymentVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Payment' });
    receiptVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Receipt' });
    journalVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Journal' });

    await VoucherType.findByIdAndUpdate(paymentVchTypeA._id, {
      numberingMethod: 'automatic',
      prefix: 'PMT-A-',
      currentNumber: 1,
    });
    await VoucherType.findByIdAndUpdate(receiptVchTypeA._id, {
      numberingMethod: 'automatic',
      prefix: 'RCT-A-',
      currentNumber: 1,
    });
    await VoucherType.findByIdAndUpdate(journalVchTypeA._id, {
      numberingMethod: 'automatic',
      prefix: 'JRN-A-',
      currentNumber: 1,
    });

    // Company B Voucher Types
    paymentVchTypeB = await VoucherType.findOne({ company: companyBId, category: 'Payment' });
    await VoucherType.findByIdAndUpdate(paymentVchTypeB._id, {
      numberingMethod: 'automatic',
      prefix: 'PMT-B-',
      currentNumber: 1,
    });

    // 5. Setup Ledgers in Company A
    cashLedgerA = await Ledger.findOne({ company: companyAId, name: 'Cash' });

    // HDFC Bank A under Bank Accounts (Debit normal) with opening balance 5,000 Dr
    const bankGroupA = await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Bank Accounts' });
    const bankRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'HDFC Bank Ledger A',
        group: bankGroupA._id,
        openingBalance: 5000,
        openingBalanceType: 'Dr',
      });
    assert.equal(bankRes.status, 201);
    bankLedgerA = bankRes.body.data.ledger;

    // Rent Ledger A under Indirect Expenses (Debit normal) with opening balance 1,000 Dr
    const expGroupA = await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Indirect Expenses' });
    const rentRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent Ledger A',
        group: expGroupA._id,
        openingBalance: 1000,
        openingBalanceType: 'Dr',
      });
    assert.equal(rentRes.status, 201);
    rentLedgerA = rentRes.body.data.ledger;

    // Vendor Acme Corp under Sundry Creditors (Credit normal) with opening balance 10,000 Cr
    const credGroupA = await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Sundry Creditors' });
    const vendorRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Acme Supplies Vendor A',
        group: credGroupA._id,
        openingBalance: 10000,
        openingBalanceType: 'Cr',
      });
    assert.equal(vendorRes.status, 201);
    vendorLedgerA = vendorRes.body.data.ledger;

    // Setup Ledgers in Company B
    const bankGroupB = await mongoose.model('AccountingGroup').findOne({ company: companyBId, name: 'Bank Accounts' });
    const expGroupB = await mongoose.model('AccountingGroup').findOne({ company: companyBId, name: 'Indirect Expenses' });

    const bankBRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Axis Bank Ledger B',
        group: bankGroupB._id,
        openingBalance: 3000,
        openingBalanceType: 'Dr',
      });
    bankLedgerB = bankBRes.body.data.ledger;

    const rentBRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent Ledger B',
        group: expGroupB._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    rentLedgerB = rentBRes.body.data.ledger;

    // 6. Setup Users with specific roles for RBAC testing
    const accountantRole = await Role.create({
      name: `LedgerReport Accountant ${Date.now()}`,
      key: `lr_acc_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.create', 'vouchers.read', 'reports.read'],
      company: companyAId,
    });

    const viewerRole = await Role.create({
      name: `LedgerReport Viewer ${Date.now()}`,
      key: `lr_view_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.read', 'reports.read'],
      company: companyAId,
    });

    const unauthRole = await Role.create({
      name: `RestrictedRole_${Date.now()}`,
      key: `lr_unauth_${Date.now()}`,
      permissions: ['companies.read'],
      company: companyAId,
    });

    const accountantUser = await User.create({
      name: 'Accountant User',
      email: `accountant_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [accountantRole._id],
    });
    accountantToken = generateToken(await accountantUser.populate('roles'));

    const viewerUser = await User.create({
      name: 'Viewer User',
      email: `viewer_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [viewerRole._id],
    });
    viewerToken = generateToken(await viewerUser.populate('roles'));

    const unauthorizedUser = await User.create({
      name: 'Unauthorized User',
      email: `unauth_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [unauthRole._id],
    });
    unauthorizedToken = generateToken(await unauthorizedUser.populate('roles'));

    // 7. Seed Transactions for Company A
    // Pre-period vouchers (April 2026):
    // Voucher 1: 2026-04-10: Rent Dr 1200 / HDFC Bank Cr 1200 (Posted)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-04-10',
        narration: 'April office rent payment',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 1200 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 1200 },
        ],
      });

    // Voucher 2: 2026-04-20: Vendor payment Dr 2000 / HDFC Bank Cr 2000 (Posted)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-04-20',
        narration: 'April vendor payment to Acme',
        status: 'posted',
        entries: [
          { ledger: vendorLedgerA._id, type: 'Dr', amount: 2000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 2000 },
        ],
      });

    // In-period vouchers (May 2026):
    // Voucher 3: 2026-05-05: Rent Dr 1500 / HDFC Bank Cr 1500 (Posted)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-05',
        narration: 'May office rent payment',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 1500 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 1500 },
        ],
      });

    // Voucher 4: 2026-05-15: Journal adjustment: Cash Dr 300 / Rent Cr 300 (Rent refund)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        date: '2026-05-15',
        narration: 'Rent refund adjustment',
        status: 'posted',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 300 },
          { ledger: rentLedgerA._id, type: 'Cr', amount: 300 },
        ],
      });

    // Voucher 5: 2026-05-20: Vendor purchase entry: Rent Dr 2500 / Vendor Cr 2500 (Credit purchase)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        date: '2026-05-20',
        narration: 'Acme supplies invoice',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 2500 },
          { ledger: vendorLedgerA._id, type: 'Cr', amount: 2500 },
        ],
      });

    // Voucher 6: Draft voucher (Must be EXCLUDED from balances and report)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-25',
        narration: 'Draft unapproved payment',
        status: 'draft',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 9999 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 9999 },
        ],
      });

    // Voucher 7: Cancelled voucher (Must be EXCLUDED from balances and report)
    const cancelledVchRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-28',
        narration: 'Cancelled payment',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 8888 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 8888 },
        ],
      });
    const cancelledId = cancelledVchRes.body.data.voucher._id;
    const cancelRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${cancelledId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Voided cheque' });
    assert.equal(cancelRes.status, 200);

    // 8. Seed Company B voucher (Isolation check)
    await request(app)
      .post(`/api/companies/${companyBId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeB._id,
        date: '2026-05-10',
        narration: 'Company B rent payment',
        status: 'posted',
        entries: [
          { ledger: rentLedgerB._id, type: 'Dr', amount: 7777 },
          { ledger: bankLedgerB._id, type: 'Cr', amount: 7777 },
        ],
      });
  });

  after(async () => {
    await disconnectDB();
  });

  // TEST 1: Opening balance before date range (Pre-period movements + master opening balance)
  test('1. Opening Balance: combines master opening balance plus pre-period posted movements before fromDate', async () => {
    // For Rent Ledger A:
    // Master Opening Balance = 1,000 Dr
    // April 10: 1,200 Dr
    // When querying from 2026-05-01:
    // Opening balance should be 1,000 + 1,200 = 2,200 Dr
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    const data = res.body.data;

    assert.equal(data.ledger._id, rentLedgerA._id);
    assert.equal(data.ledger.name, 'Office Rent Ledger A');
    assert.equal(data.ledger.masterOpeningBalance, 1000);
    assert.equal(data.ledger.masterOpeningBalanceType, 'Dr');

    // Period Opening
    assert.equal(data.openingBalance.amount, 2200);
    assert.equal(data.openingBalance.type, 'Dr');
    assert.equal(data.openingBalance.prePeriodDebit, 1200);
    assert.equal(data.openingBalance.prePeriodCredit, 0);

    // Only May transactions should be in transactions list (3 May transactions: 2026-05-05, 2026-05-15, 2026-05-20)
    assert.equal(data.transactions.length, 3);
  });

  // TEST 2: Date Filtering (Inclusive boundaries)
  test('2. Date Filtering: includes transactions on exact boundaries and excludes out-of-range records', async () => {
    // Filter between 2026-05-05 and 2026-05-15 inclusive
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}?fromDate=2026-05-05&toDate=2026-05-15`)
      .set('Authorization', `Bearer ${viewerToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    // Both May 5 and May 15 should be included; May 20 should be excluded
    assert.equal(data.transactions.length, 2);
    const dates = data.transactions.map((t) => new Date(t.date).toISOString().slice(0, 10));
    assert.ok(dates.includes('2026-05-05'));
    assert.ok(dates.includes('2026-05-15'));
    assert.ok(!dates.includes('2026-05-20'));
  });

  // TEST 3: Running Balances and Movements Calculation (Debit-normal Ledger)
  test('3. Running Balance and Movements: computes running balance row-by-row for Debit-normal ledger', async () => {
    // Rent Ledger A queried for May 2026
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    // Starting opening balance: 2200 Dr
    // Row 1 (2026-05-05): Dr 1500 -> Running = 2200 + 1500 = 3700 Dr
    const row1 = data.transactions[0];
    assert.equal(row1.debit, 1500);
    assert.equal(row1.credit, 0);
    assert.equal(row1.runningBalance, 3700);
    assert.equal(row1.runningBalanceType, 'Dr');

    // Row 2 (2026-05-15): Cr 300 -> Running = 3700 - 300 = 3400 Dr
    const row2 = data.transactions[1];
    assert.equal(row2.debit, 0);
    assert.equal(row2.credit, 300);
    assert.equal(row2.runningBalance, 3400);
    assert.equal(row2.runningBalanceType, 'Dr');

    // Row 3 (2026-05-20): Dr 2500 -> Running = 3400 + 2500 = 5900 Dr
    const row3 = data.transactions[2];
    assert.equal(row3.debit, 2500);
    assert.equal(row3.credit, 0);
    assert.equal(row3.runningBalance, 5900);
    assert.equal(row3.runningBalanceType, 'Dr');

    // Totals
    assert.equal(data.totals.totalDebit, 4000); // 1500 + 2500
    assert.equal(data.totals.totalCredit, 300);
    assert.equal(data.totals.netMovement, 3700);

    // Period Closing Balance
    assert.equal(data.closingBalance.amount, 5900);
    assert.equal(data.closingBalance.type, 'Dr');
  });

  // TEST 4: Credit-Normal Ledger (Sundry Creditor)
  test('4. Credit-Normal Ledger: handles credit-normal opening balance, debit/credit movements and running balance', async () => {
    // Vendor Acme Corp A:
    // Master Opening Balance = 10,000 Cr
    // Pre-period (April 20): Dr 2,000 (payment) -> Pre-period opening for May = 10,000 - 2,000 = 8,000 Cr
    // In-period (May 20): Cr 2,500 (purchase) -> Closing = 8,000 + 2,500 = 10,500 Cr
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${vendorLedgerA._id}?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    assert.equal(data.openingBalance.amount, 8000);
    assert.equal(data.openingBalance.type, 'Cr');
    assert.equal(data.openingBalance.prePeriodDebit, 2000);

    assert.equal(data.transactions.length, 1);
    const row = data.transactions[0];
    assert.equal(row.debit, 0);
    assert.equal(row.credit, 2500);
    assert.equal(row.runningBalance, 10500);
    assert.equal(row.runningBalanceType, 'Cr');

    assert.equal(data.closingBalance.amount, 10500);
    assert.equal(data.closingBalance.type, 'Cr');
  });

  // TEST 5: Draft and Cancelled Vouchers Exclusion
  test('5. Draft and Cancelled Exclusion: drafts and cancelled vouchers are excluded from transactions, opening and closing balance', async () => {
    // In setup, we created:
    // Draft payment of 9,999 on 2026-05-25
    // Cancelled payment of 8,888 on 2026-05-28
    // Both must NOT appear in the report
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    const amounts = data.transactions.map((t) => t.debit || t.credit);
    assert.ok(!amounts.includes(9999), 'Draft voucher amount 9999 must not appear in report');
    assert.ok(!amounts.includes(8888), 'Cancelled voucher amount 8888 must not appear in report');

    const statuses = data.transactions.map((t) => t.status);
    assert.ok(statuses.every((s) => s === 'posted'), 'All transactions must have status posted');
  });

  // TEST 6: Multi-Company Data Isolation
  test('6. Multi-Company Isolation: Company A report excludes Company B vouchers, and Company B cannot access Company A ledger', async () => {
    // 1. Company A report does not include the 7,777 voucher posted in Company B
    const compARes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(compARes.status, 200);
    const amountsA = compARes.body.data.transactions.map((t) => t.debit);
    assert.ok(!amountsA.includes(7777), 'Company A report must not include Company B transactions');

    // 2. Querying Company A endpoint with Company B ledger returns 404 (Ledger not found for this company)
    const crossRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerB._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(crossRes.status, 404);
  });

  // TEST 7: Reconciliation with Ledger Master Closing Balance (All Dates)
  test('7. Reconciliation: report closing balance reconciles with Ledger Master dynamic closing balance', async () => {
    // When no date filter is applied (All Dates):
    // 1. Fetch Ledger Master API closing balance
    const ledgerRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(ledgerRes.status, 200);
    const masterLedger = ledgerRes.body.data.ledger;

    // 2. Fetch Ledger Report API closing balance
    const reportRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(reportRes.status, 200);
    const reportData = reportRes.body.data;

    assert.equal(reportData.closingBalance.amount, masterLedger.closingBalance);
    assert.equal(reportData.closingBalance.type, masterLedger.closingBalanceType);
    assert.equal(reportData.closingBalance.signedBalance, masterLedger.closingSignedBalance);
  });

  // TEST 8: Particulars and Counter Ledgers Display
  test('8. Particulars & Counter Ledgers: accurately identifies opposing ledger names in transactions', async () => {
    // In Rent payment voucher (May 5): Rent was debited, HDFC Bank was credited.
    // In Rent report, particulars should display "HDFC Bank Ledger A".
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}?fromDate=2026-05-05&toDate=2026-05-05`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const tx = res.body.data.transactions[0];
    assert.ok(tx.particulars.includes('HDFC Bank Ledger A'), `Particulars should mention opposing bank: ${tx.particulars}`);
    assert.equal(tx.oppositeLedgers.length, 1);
    assert.equal(tx.oppositeLedgers[0].name, 'HDFC Bank Ledger A');
  });

  // TEST 9: Dual Route Consistency and Query Param fallback
  test('9. Dual Route & Query Param: supports /reports/ledger/:ledgerId, /ledgers/:id/report, and ?ledgerId=...', async () => {
    // Route 1: /api/companies/:id/reports/ledger/:ledgerId
    const res1 = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Route 2: /api/companies/:id/ledgers/:id/report
    const res2 = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/${rentLedgerA._id}/report`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Route 3: /api/companies/:id/reports/ledger?ledgerId=...
    const res3 = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger?ledgerId=${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res1.status, 200);
    assert.equal(res2.status, 200);
    assert.equal(res3.status, 200);

    assert.equal(res1.body.data.closingBalance.amount, res2.body.data.closingBalance.amount);
    assert.equal(res2.body.data.closingBalance.amount, res3.body.data.closingBalance.amount);
  });

  // TEST 10: RBAC Permission Enforcement
  test('10. RBAC Permission: authorized accountant & viewer can read, unauthorized user gets 403', async () => {
    // Accountant (has reports.read, ledgers.read) -> 200
    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 200);

    // Viewer (has reports.read, ledgers.read) -> 200
    const viewRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewRes.status, 200);

    // Unauthorized user (missing reports.read / ledgers.read) -> 403
    const unauthRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${unauthorizedToken}`);
    assert.equal(unauthRes.status, 403);
  });

  // TEST 11: Switching between multiple ledgers (with and without transactions)
  test('11. Switching Ledgers: switching between ledger with transactions and ledger without transactions', async () => {
    // 1. Create a ledger without any voucher transactions
    const expGroupA = await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Indirect Expenses' });
    const emptyLedgerRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Insurance Expense ZeroTx ${Date.now()}`,
        group: expGroupA._id,
        openingBalance: 4500,
        openingBalanceType: 'Dr',
      });
    assert.equal(emptyLedgerRes.status, 201);
    const emptyLedger = emptyLedgerRes.body.data.ledger;

    // 2. Fetch report for Ledger 1 (Rent Ledger with transactions)
    const rentReportRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${rentLedgerA._id}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(rentReportRes.status, 200);
    assert.ok(rentReportRes.body.data.transactions.length > 0);
    assert.equal(rentReportRes.body.data.ledger._id, rentLedgerA._id);
    assert.equal(rentReportRes.body.data.closingBalance.amount, 5900);

    // 3. Switch to Ledger 2 (Empty Ledger without transactions)
    const emptyReportRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${emptyLedger._id}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(emptyReportRes.status, 200);
    const emptyData = emptyReportRes.body.data;

    assert.equal(emptyData.ledger._id, emptyLedger._id);
    assert.equal(emptyData.ledger.name, emptyLedger.name);
    assert.equal(emptyData.transactions.length, 0);
    assert.equal(emptyData.totals.totalDebit, 0);
    assert.equal(emptyData.totals.totalCredit, 0);
    assert.equal(emptyData.totals.totalTransactions, 0);
    assert.equal(emptyData.openingBalance.amount, 4500);
    assert.equal(emptyData.openingBalance.type, 'Dr');
    assert.equal(emptyData.closingBalance.amount, 4500);
    assert.equal(emptyData.closingBalance.type, 'Dr');

    // 4. Switch to Ledger 3 (Vendor Acme Corp A - Credit normal)
    const vendorReportRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/ledger/${vendorLedgerA._id}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(vendorReportRes.status, 200);
    const vendorData = vendorReportRes.body.data;

    assert.equal(vendorData.ledger._id, vendorLedgerA._id);
    assert.ok(vendorData.transactions.length > 0);
    assert.equal(vendorData.openingBalance.type, 'Cr');
    assert.equal(vendorData.closingBalance.type, 'Cr');
  });
});
