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

describe('Trial Balance Report Module (TallyPrime Style)', () => {
  let superAdminToken;
  let accountantToken;
  let unauthorizedToken;
  let companyAId;
  let companyBId;
  let paymentVchTypeA;
  let receiptVchTypeA;
  let contraVchTypeA;
  let journalVchTypeA;
  let capitalLedgerA;
  let bankLedgerA;
  let cashLedgerA;
  let rentLedgerA;
  let electricityLedgerA;
  let salesLedgerA;
  let customerLedgerA;
  let vendorLedgerA;

  let bankLedgerB;
  let capitalLedgerB;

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
        name: `TrialBalance Test Corp A ${Date.now()}`,
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
      });
    assert.equal(compARes.status, 201);
    companyAId = compARes.body.data.company._id;

    await seedCompanyPredefinedGroups(companyAId);
    await seedCompanyPredefinedLedgers(companyAId);
    await seedCompanyPredefinedVoucherTypes(companyAId);

    // 3. Setup Company B for multi-company isolation
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `TrialBalance Test Corp B ${Date.now()}`,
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
    contraVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Contra' });
    journalVchTypeA = await VoucherType.findOne({ company: companyAId, category: 'Journal' });

    // 5. Setup Accounting Ledgers for Company A with balanced Opening Balances:
    // Total Dr Opening: Bank (₹50,000 Dr) + Cash (₹10,000 Dr) = ₹60,000 Dr
    // Total Cr Opening: Capital Account (₹60,000 Cr) = ₹60,000 Cr
    // Balanced opening difference = 0.
    const capitalGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Capital Account' });
    const bankGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' });
    const expGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Indirect Expenses' });
    const salesGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Sales Accounts' });
    const debtorGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Sundry Debtors' });
    const creditorGroupA = await AccountingGroup.findOne({ company: companyAId, name: 'Sundry Creditors' });

    // Capital Ledger: ₹60,000 Cr
    const capRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Owner Capital A/c',
        group: capitalGroupA._id,
        openingBalance: 60000,
        openingBalanceType: 'Cr',
      });
    assert.equal(capRes.status, 201);
    capitalLedgerA = capRes.body.data.ledger;

    // Bank Ledger: ₹50,000 Dr
    const bankRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'HDFC Current Bank A/c',
        group: bankGroupA._id,
        openingBalance: 50000,
        openingBalanceType: 'Dr',
      });
    assert.equal(bankRes.status, 201);
    bankLedgerA = bankRes.body.data.ledger;

    // Cash Ledger update: ₹10,000 Dr
    cashLedgerA = await Ledger.findOne({ company: companyAId, name: 'Cash' });
    cashLedgerA = await Ledger.findByIdAndUpdate(
      cashLedgerA._id,
      { openingBalance: 10000, openingBalanceType: 'Dr' },
      { new: true }
    );

    // Office Rent under Indirect Expenses (opening 0)
    const rentRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent A/c',
        group: expGroupA._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    assert.equal(rentRes.status, 201);
    rentLedgerA = rentRes.body.data.ledger;

    // Electricity Charges under Indirect Expenses (multiple ledgers under same group)
    const elecRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Electricity Expenses A/c',
        group: expGroupA._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    assert.equal(elecRes.status, 201);
    electricityLedgerA = elecRes.body.data.ledger;

    // Sales Account under Sales Accounts (opening 0)
    const salesRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Product Sales A/c',
        group: salesGroupA._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    assert.equal(salesRes.status, 201);
    salesLedgerA = salesRes.body.data.ledger;

    // Customer Alpha under Sundry Debtors (opening 0)
    const custRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Alpha Traders (Debtor)',
        group: debtorGroupA._id,
        openingBalance: 0,
        openingBalanceType: 'Dr',
      });
    assert.equal(custRes.status, 201);
    customerLedgerA = custRes.body.data.ledger;

    // Vendor Beta under Sundry Creditors (opening 0)
    const vendRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Beta Supplies (Creditor)',
        group: creditorGroupA._id,
        openingBalance: 0,
        openingBalanceType: 'Cr',
      });
    assert.equal(vendRes.status, 201);
    vendorLedgerA = vendRes.body.data.ledger;

    // 6. Setup Company B Ledgers (for isolation testing)
    const bankGroupB = await AccountingGroup.findOne({ company: companyBId, name: 'Bank Accounts' });
    const capGroupB = await AccountingGroup.findOne({ company: companyBId, name: 'Capital Account' });

    const bankBRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'SBI Bank Company B',
        group: bankGroupB._id,
        openingBalance: 99999,
        openingBalanceType: 'Dr',
      });
    bankLedgerB = bankBRes.body.data.ledger;

    const capBRes = await request(app)
      .post(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Capital Company B',
        group: capGroupB._id,
        openingBalance: 99999,
        openingBalanceType: 'Cr',
      });
    capitalLedgerB = capBRes.body.data.ledger;

    // 7. Setup Users and Roles for RBAC
    const accountantRole = await Role.create({
      name: `TB Accountant ${Date.now()}`,
      key: `tb_acc_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'reports.read', 'vouchers.read', 'vouchers.create'],
      company: companyAId,
    });

    const unauthRole = await Role.create({
      name: `TB Restricted ${Date.now()}`,
      key: `tb_unauth_${Date.now()}`,
      permissions: ['companies.read'],
      company: companyAId,
    });

    const accountantUser = await User.create({
      name: 'TB Accountant User',
      email: `tb_accountant_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [accountantRole._id],
    });
    accountantToken = generateToken(await accountantUser.populate('roles'));

    const unauthUser = await User.create({
      name: 'TB Unauthorized User',
      email: `tb_unauth_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [unauthRole._id],
    });
    unauthorizedToken = generateToken(await unauthUser.populate('roles'));

    // 8. Seed Vouchers in Company A
    // Voucher 1: 2026-04-10: Rent Dr 5,000 / Bank Cr 5,000 (POSTED)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-04-10',
        narration: 'April office rent payment',
        status: 'posted',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 5000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 5000 },
        ],
      });

    // Voucher 2: 2026-04-15: Electricity Dr 2,000 / Cash Cr 2,000 (POSTED)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-04-15',
        narration: 'April electricity bill',
        status: 'posted',
        entries: [
          { ledger: electricityLedgerA._id, type: 'Dr', amount: 2000 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 2000 },
        ],
      });

    // Voucher 3: 2026-05-05: Customer Alpha Dr 15,000 / Sales Cr 15,000 (POSTED)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        date: '2026-05-05',
        narration: 'Credit sale invoice #001',
        status: 'posted',
        entries: [
          { ledger: customerLedgerA._id, type: 'Dr', amount: 15000 },
          { ledger: salesLedgerA._id, type: 'Cr', amount: 15000 },
        ],
      });

    // Voucher 4: 2026-05-10: Bank Dr 10,000 / Customer Alpha Cr 10,000 (POSTED)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        date: '2026-05-10',
        narration: 'Part payment from Customer Alpha',
        status: 'posted',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 10000 },
          { ledger: customerLedgerA._id, type: 'Cr', amount: 10000 },
        ],
      });

    // Voucher 5: 2026-05-12: Cash Dr 3,000 / Bank Cr 3,000 (Contra POSTED)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: contraVchTypeA._id,
        date: '2026-05-12',
        narration: 'Cash withdrawal from ATM',
        status: 'posted',
        entries: [
          { ledger: cashLedgerA._id, type: 'Dr', amount: 3000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 3000 },
        ],
      });

    // Voucher 6: DRAFT VOUCHER: Vendor Dr 25,000 / Bank Cr 25,000 (Must be EXCLUDED)
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-15',
        narration: 'Draft unapproved payment to vendor',
        status: 'draft',
        entries: [
          { ledger: vendorLedgerA._id, type: 'Dr', amount: 25000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 25000 },
        ],
      });

    // Voucher 7: CANCELLED VOUCHER: Vendor Dr 50,000 / Bank Cr 50,000 (Must be EXCLUDED)
    const cancelledVchRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-18',
        narration: 'Cancelled voucher',
        status: 'posted',
        entries: [
          { ledger: vendorLedgerA._id, type: 'Dr', amount: 50000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 50000 },
        ],
      });
    const cancelledVchId = cancelledVchRes.body.data.voucher._id;
    await Voucher.findByIdAndUpdate(cancelledVchId, { status: 'cancelled' });
  });

  // TEST 1: Generate Full Trial Balance (All Dates)
  test('1. Should generate a balanced Trial Balance report for All Dates with double-entry integrity', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    assert.ok(data.company);
    assert.equal(data.company.name.includes('TrialBalance Test Corp A'), true);
    assert.ok(data.summary);

    // Verify Balances:
    // Opening:
    // Capital Cr: 60,000
    // Bank Dr: 50,000
    // Cash Dr: 10,000
    //
    // Movements:
    // Rent Dr: +5,000
    // Electricity Dr: +2,000
    // Bank: 50,000 - 5,000 (rent) + 10,000 (cust) - 3,000 (contra) = 52,000 Dr
    // Cash: 10,000 - 2,000 (elec) + 3,000 (contra) = 11,000 Dr
    // Customer Alpha: 0 + 15,000 - 10,000 = 5,000 Dr
    // Sales: 0 + 15,000 Cr = 15,000 Cr
    //
    // Total Debits:
    // Bank (52,000) + Cash (11,000) + Rent (5,000) + Electricity (2,000) + Customer (5,000) = 75,000 Dr
    // Total Credits:
    // Capital (60,000) + Sales (15,000) = 75,000 Cr
    assert.equal(data.summary.totalDebit, 75000);
    assert.equal(data.summary.totalCredit, 75000);
    assert.equal(data.summary.difference, 0);
    assert.equal(data.summary.isBalanced, true);

    // Verify debit and credit columns separation: no ledger appears in both
    for (const l of data.flatLedgers) {
      if (l.debitBalance > 0) {
        assert.equal(l.creditBalance, 0, `Ledger ${l.name} has both debit and credit!`);
      }
      if (l.creditBalance > 0) {
        assert.equal(l.debitBalance, 0, `Ledger ${l.name} has both debit and credit!`);
      }
    }
  });

  // TEST 2: Exclude Draft and Cancelled Vouchers
  test('2. Draft (₹25,000) and Cancelled (₹50,000) vouchers must be strictly excluded from report totals', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    // Vendor Beta only had Draft and Cancelled vouchers, so its closing balance must be 0
    const vendorBeta = data.flatLedgers.find((l) => l._id.toString() === vendorLedgerA._id.toString());
    assert.ok(vendorBeta);
    assert.equal(vendorBeta.debitBalance, 0);
    assert.equal(vendorBeta.creditBalance, 0);
    assert.equal(vendorBeta.closingBalance, 0);

    // Grand totals must remain 75,000 (not contaminated by 25,000 or 50,000)
    assert.equal(data.summary.totalDebit, 75000);
    assert.equal(data.summary.totalCredit, 75000);
  });

  // TEST 3: Group Rollups without Double Counting
  test('3. Groups must rollup underlying descendant balances without double counting', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    // Find "Indirect Expenses" group: has Rent (5,000) + Electricity (2,000) = 7,000 Dr
    const findGroup = (nodes, name) => {
      for (const n of nodes) {
        if (n.name === name) return n;
        if (n.subgroups && n.subgroups.length > 0) {
          const found = findGroup(n.subgroups, name);
          if (found) return found;
        }
      }
      return null;
    };

    const expGroup = findGroup(data.hierarchy, 'Indirect Expenses');
    assert.ok(expGroup, 'Indirect Expenses group must exist');
    assert.equal(expGroup.debitBalance, 7000);
    assert.equal(expGroup.creditBalance, 0);

    // Sum of root groups must equal grand totals exactly
    let rootDebitSum = 0;
    let rootCreditSum = 0;
    for (const r of data.hierarchy) {
      rootDebitSum += r.debitBalance;
      rootCreditSum += r.creditBalance;
    }

    assert.equal(Math.round(rootDebitSum * 100) / 100, data.summary.totalDebit);
    assert.equal(Math.round(rootCreditSum * 100) / 100, data.summary.totalCredit);
  });

  // TEST 4: Date Range Filtering (Inclusive Boundaries)
  test('4. Should calculate Trial Balance as of period end when date filters are specified', async () => {
    // Period: 2026-04-01 to 2026-04-30 (April only)
    // In April:
    // Rent: 5,000 Dr
    // Electricity: 2,000 Dr
    // Bank: 50,000 - 5,000 = 45,000 Dr
    // Cash: 10,000 - 2,000 = 8,000 Dr
    // Capital: 60,000 Cr
    // May transactions (Sales 15,000, Cust payment 10,000, Contra 3,000) have NOT occurred yet!
    // Total April Debits: 45,000 + 8,000 + 5,000 + 2,000 = 60,000 Dr
    // Total April Credits: 60,000 Cr
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance?fromDate=2026-04-01&toDate=2026-04-30`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    assert.equal(data.summary.totalDebit, 60000);
    assert.equal(data.summary.totalCredit, 60000);
    assert.equal(data.summary.isBalanced, true);

    // Customer Alpha should have 0 balance in April
    const custAlpha = data.flatLedgers.find((l) => l._id.toString() === customerLedgerA._id.toString());
    assert.ok(custAlpha);
    assert.equal(custAlpha.debitBalance, 0);
    assert.equal(custAlpha.creditBalance, 0);
  });

  // TEST 5: Date Range Filtering with Opening Balance Brought Forward
  test('5. Period in May (2026-05-01 to 2026-05-31) must bring forward April balances as opening balances', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance?fromDate=2026-05-01&toDate=2026-05-31`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    // As of May 31, all April + May posted transactions are accounted for
    assert.equal(data.summary.totalDebit, 75000);
    assert.equal(data.summary.totalCredit, 75000);
    assert.equal(data.summary.isBalanced, true);

    // Check Bank opening brought forward to May 1 = 45,000 Dr (50,000 - 5,000 rent in April)
    const bank = data.flatLedgers.find((l) => l._id.toString() === bankLedgerA._id.toString());
    assert.ok(bank);
    assert.equal(bank.openingBalance, 45000);
    assert.equal(bank.openingBalanceType, 'Dr');
    // May movements: +10,000 Dr, -3,000 Cr
    assert.equal(bank.closingBalance, 52000);
    assert.equal(bank.debitBalance, 52000);
  });

  // TEST 6: Multi-Company Data Isolation
  test('6. Company A Trial Balance must never include Company B data (isolation guarantee)', async () => {
    const resA = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(resA.status, 200);
    const dataA = resA.body.data;

    // Verify Company B ledgers (₹99,999) are NOT in Company A's report
    const hasCompanyBLedger = dataA.flatLedgers.some((l) => l.name === 'SBI Bank Company B');
    assert.equal(hasCompanyBLedger, false);

    // Verify Company B Trial Balance is isolated
    const resB = await request(app)
      .get(`/api/companies/${companyBId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resB.status, 200);
    const dataB = resB.body.data;

    assert.equal(dataB.company._id, companyBId.toString());
    assert.equal(dataB.summary.totalDebit, 99999);
    assert.equal(dataB.summary.totalCredit, 99999);
    assert.equal(dataB.summary.isBalanced, true);
  });

  // TEST 7: Zero-Balance Ledgers Handled Consistently
  test('7. Zero-balance ledgers must display 0 debit and 0 credit without causing NaN or null errors', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const data = res.body.data;

    const vendorBeta = data.flatLedgers.find((l) => l._id.toString() === vendorLedgerA._id.toString());
    assert.ok(vendorBeta);
    assert.equal(vendorBeta.debitBalance, 0);
    assert.equal(vendorBeta.creditBalance, 0);
    assert.equal(vendorBeta.closingBalance, 0);
  });

  // TEST 8: RBAC Permission Check
  test('8. Users without reports.read or ledgers.read must receive 403 Forbidden', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/trial-balance`)
      .set('Authorization', `Bearer ${unauthorizedToken}`);

    assert.equal(res.status, 403);
  });

  // TEST 9: Unbalanced Trial Balance Scenario (e.g. Unbalanced Opening Balances)
  test('9. Accurately reports unbalanced Difference without artificially forcing difference to zero', async () => {
    // Create an unbalanced ledger: Add opening balance of 2,500 Dr to an existing ledger
    const tempLedger = await Ledger.create({
      company: companyAId,
      name: 'Unbalanced Suspense Item',
      group: (await AccountingGroup.findOne({ company: companyAId, name: 'Suspense A/c' }))?._id ||
             (await AccountingGroup.findOne({ company: companyAId, name: 'Current Assets' }))._id,
      openingBalance: 2500,
      openingBalanceType: 'Dr',
    });

    try {
      const res = await request(app)
        .get(`/api/companies/${companyAId}/reports/trial-balance`)
        .set('Authorization', `Bearer ${accountantToken}`);

      assert.equal(res.status, 200);
      const data = res.body.data;

      // Debits increased by 2,500 => 77,500 vs Credits 75,000
      assert.equal(data.summary.totalDebit, 77500);
      assert.equal(data.summary.totalCredit, 75000);
      assert.equal(data.summary.difference, 2500);
      assert.equal(data.summary.isBalanced, false);
    } finally {
      await Ledger.findByIdAndDelete(tempLedger._id);
    }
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
});
