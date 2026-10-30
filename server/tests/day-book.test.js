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
import Transaction from '../src/models/Transaction.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Day Book Report Module (TallyPrime Day Book Workflow)', () => {
  let superAdminToken;
  let accountantToken;
  let viewerToken;
  let unauthorizedToken;
  let companyAId;
  let companyBId;
  let paymentVchTypeA;
  let receiptVchTypeA;
  let contraVchTypeA;
  let journalVchTypeA;
  let rentLedgerA;
  let bankLedgerA;
  let cashLedgerA;
  let salesLedgerA;
  let paymentVchTypeB;
  let bankLedgerB;
  let rentLedgerB;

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
        name: `DayBook Test Corp A ${Date.now()}`,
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
        name: `DayBook Test Corp B ${Date.now()}`,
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

    // Enable automatic numbering for predictability
    await VoucherType.findByIdAndUpdate(paymentVchTypeA._id, {
      numberingMethod: 'Automatic',
      prefix: 'PV/',
      suffix: '/26-27',
      preventDuplicates: true,
    });
    await VoucherType.findByIdAndUpdate(receiptVchTypeA._id, {
      numberingMethod: 'Automatic',
      prefix: 'RV/',
      suffix: '/26-27',
      preventDuplicates: true,
    });
    await VoucherType.findByIdAndUpdate(contraVchTypeA._id, {
      numberingMethod: 'Automatic',
      prefix: 'CV/',
      suffix: '/26-27',
      preventDuplicates: true,
    });
    await VoucherType.findByIdAndUpdate(journalVchTypeA._id, {
      numberingMethod: 'Automatic',
      prefix: 'JV/',
      suffix: '/26-27',
      preventDuplicates: true,
    });

    // 5. Create Ledgers for Company A
    const indirectExpensesGroup = await mongoose.model('AccountingGroup').findOne({
      company: companyAId,
      name: 'Indirect Expenses',
    });
    const salesAccountsGroup = await mongoose.model('AccountingGroup').findOne({
      company: companyAId,
      name: 'Sales Accounts',
    });
    const bankAccountsGroup = await mongoose.model('AccountingGroup').findOne({
      company: companyAId,
      name: 'Bank Accounts',
    });

    rentLedgerA = await Ledger.create({
      company: companyAId,
      name: `Office Rent A ${Date.now()}`,
      group: indirectExpensesGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    bankLedgerA = await Ledger.create({
      company: companyAId,
      name: `HDFC Bank A ${Date.now()}`,
      group: bankAccountsGroup._id,
      openingBalance: 500000,
      openingBalanceType: 'Dr',
    });

    cashLedgerA = await Ledger.findOne({ company: companyAId, name: 'Cash' });
    if (!cashLedgerA) {
      cashLedgerA = await Ledger.create({
        company: companyAId,
        name: 'Cash',
        group: (await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Cash-in-Hand' }))._id,
        openingBalance: 100000,
        openingBalanceType: 'Dr',
      });
    }

    salesLedgerA = await Ledger.create({
      company: companyAId,
      name: `Consulting Sales A ${Date.now()}`,
      group: salesAccountsGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });

    // 6. Setup Company B ledgers and voucher types
    paymentVchTypeB = await VoucherType.findOne({ company: companyBId, category: 'Payment' });
    const bankGroupB = await mongoose.model('AccountingGroup').findOne({ company: companyBId, name: 'Bank Accounts' });
    const expGroupB = await mongoose.model('AccountingGroup').findOne({ company: companyBId, name: 'Indirect Expenses' });

    bankLedgerB = await Ledger.create({
      company: companyBId,
      name: `Axis Bank B ${Date.now()}`,
      group: bankGroupB._id,
      openingBalance: 200000,
      openingBalanceType: 'Dr',
    });

    rentLedgerB = await Ledger.create({
      company: companyBId,
      name: `Warehouse Rent B ${Date.now()}`,
      group: expGroupB._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    // 7. Setup Roles and Users
    const accountantRole = await Role.create({
      name: 'DayBook Accountant Role',
      key: `db_accountant_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.create', 'vouchers.read', 'reports.read'],
      company: companyAId,
    });

    const accountantUser = await User.create({
      name: 'DayBook Accountant',
      email: `accountant_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [accountantRole._id],
    });
    accountantToken = generateToken(await accountantUser.populate('roles'));

    const viewerRole = await Role.create({
      name: 'DayBook Viewer Role',
      key: `db_viewer_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.read'],
      company: companyAId,
    });

    const viewerUser = await User.create({
      name: 'DayBook Viewer',
      email: `viewer_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [viewerRole._id],
    });
    viewerToken = generateToken(await viewerUser.populate('roles'));

    const unauthRole = await Role.create({
      name: 'Unauthorized Role',
      key: `db_unauth_${Date.now()}`,
      permissions: ['companies.read'],
      company: companyAId,
    });

    const unauthorizedUser = await User.create({
      name: 'Unauthorized User',
      email: `unauth_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      assignedCompanies: [companyAId],
      status: 'active',
      roles: [unauthRole._id],
    });
    unauthorizedToken = generateToken(await unauthorizedUser.populate('roles'));

    // 8. Seed Vouchers in Company A
    // Voucher 1: Posted Payment on 2026-05-01 (₹5,000)
    const v1 = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-01',
        status: 'posted',
        narration: 'Rent for May 1',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 5000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 5000 },
        ],
      });
    assert.equal(v1.status, 201);

    // Voucher 2: Posted Receipt on 2026-05-15 (₹12,000)
    const v2 = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: receiptVchTypeA._id,
        date: '2026-05-15',
        status: 'posted',
        narration: 'Client invoice payment received',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 12000 },
          { ledger: salesLedgerA._id, type: 'Cr', amount: 12000 },
        ],
      });
    assert.equal(v2.status, 201);

    // Voucher 3: Posted Contra on 2026-05-20 (₹3,000)
    const v3 = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: contraVchTypeA._id,
        date: '2026-05-20',
        status: 'posted',
        narration: 'Cash deposited to bank',
        entries: [
          { ledger: bankLedgerA._id, type: 'Dr', amount: 3000 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 3000 },
        ],
      });
    assert.equal(v3.status, 201);

    // Voucher 4: Draft Payment on 2026-05-15 (₹2,000 draft - unposted)
    const v4 = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-15',
        status: 'draft',
        narration: 'Pending rent voucher verification',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 2000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 2000 },
        ],
      });
    assert.equal(v4.status, 201);

    // Voucher 5: Cancelled Journal on 2026-05-15 (₹1,500 cancelled)
    const jvRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: journalVchTypeA._id,
        date: '2026-05-15',
        status: 'posted',
        narration: 'Erroneous journal adjustment',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 1500 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 1500 },
        ],
      });
    assert.equal(jvRes.status, 201);
    const jvId = jvRes.body.data.voucher._id;
    const cancelRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${jvId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Duplicate adjustment entry cancelled' });
    assert.equal(cancelRes.status, 200);

    // Voucher 6: Posted Payment on 2026-05-31 (₹7,000)
    const v6 = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-05-31',
        status: 'posted',
        narration: 'Office maintenance payment',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 7000 },
          { ledger: cashLedgerA._id, type: 'Cr', amount: 7000 },
        ],
      });
    assert.equal(v6.status, 201);

    // Voucher 7: Posted Payment outside May on 2026-06-10 (₹4,000)
    const v7 = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeA._id,
        date: '2026-06-10',
        status: 'posted',
        narration: 'June rent payment',
        entries: [
          { ledger: rentLedgerA._id, type: 'Dr', amount: 4000 },
          { ledger: bankLedgerA._id, type: 'Cr', amount: 4000 },
        ],
      });
    assert.equal(v7.status, 201);

    // 9. Seed Voucher in Company B (₹9,999 on 2026-05-15)
    const vB = await request(app)
      .post(`/api/companies/${companyBId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVchTypeB._id,
        date: '2026-05-15',
        status: 'posted',
        narration: 'Company B warehouse rent',
        entries: [
          { ledger: rentLedgerB._id, type: 'Dr', amount: 9999 },
          { ledger: bankLedgerB._id, type: 'Cr', amount: 9999 },
        ],
      });
    assert.equal(vB.status, 201);
  });

  after(async () => {
    // Cleanup created test records
    if (companyAId) {
      await Voucher.deleteMany({ company: companyAId });
      await Transaction.deleteMany({ company: companyAId });
      await Ledger.deleteMany({ company: companyAId });
      await VoucherType.deleteMany({ company: companyAId });
      await Company.findByIdAndDelete(companyAId);
    }
    if (companyBId) {
      await Voucher.deleteMany({ company: companyBId });
      await Transaction.deleteMany({ company: companyBId });
      await Ledger.deleteMany({ company: companyBId });
      await VoucherType.deleteMany({ company: companyBId });
      await Company.findByIdAndDelete(companyBId);
    }
    await disconnectDB();
  });

  // TEST 1: Company Data Isolation
  test('1. Multi-Company Isolation: Company A Day Book excludes Company B vouchers and vice-versa', async () => {
    const resA = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resA.status, 200);
    assert.equal(resA.body.success, true);

    const vouchersA = resA.body.data.vouchers;
    const companyBVouchersInA = vouchersA.filter((v) => String(v.company) === String(companyBId));
    assert.equal(companyBVouchersInA.length, 0);

    const hasCompanyBNarration = vouchersA.some((v) => v.narration === 'Company B warehouse rent');
    assert.equal(hasCompanyBNarration, false);

    const resB = await request(app)
      .get(`/api/companies/${companyBId}/reports/day-book`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(resB.status, 200);
    const vouchersB = resB.body.data.vouchers;
    assert.equal(vouchersB.length, 1);
    assert.equal(vouchersB[0].narration, 'Company B warehouse rent');
  });

  // TEST 2: Date Boundary Filtering (from and to inclusive)
  test('2. Date Filtering: includes exact fromDate and toDate boundaries and excludes outside records', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?fromDate=2026-05-15&toDate=2026-05-20`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const { vouchers } = res.body.data;

    const dates = vouchers.map((v) => v.date.split('T')[0]);
    assert.ok(dates.includes('2026-05-15'), 'Must include 2026-05-15');
    assert.ok(dates.includes('2026-05-20'), 'Must include 2026-05-20');

    assert.ok(!dates.includes('2026-05-01'), 'Must exclude 2026-05-01');
    assert.ok(!dates.includes('2026-05-31'), 'Must exclude 2026-05-31');
    assert.ok(!dates.includes('2026-06-10'), 'Must exclude 2026-06-10');

    assert.equal(vouchers.length, 4);
  });

  // TEST 3: Exact Single Date Query
  test('3. Single Day Query: ?date=YYYY-MM-DD filters for that exact day', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?date=2026-05-15`)
      .set('Authorization', `Bearer ${viewerToken}`);

    assert.equal(res.status, 200);
    const { vouchers } = res.body.data;

    assert.equal(vouchers.length, 3);
    vouchers.forEach((v) => {
      assert.equal(v.date.split('T')[0], '2026-05-15');
    });
  });

  // TEST 4: Accounting Report Totals & Draft Exclusion Rule
  test('4. Accounting Report Totals: posted vouchers included, draft & cancelled excluded from posted totals', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?fromDate=2026-05-15&toDate=2026-05-20`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const { totals, vouchers } = res.body.data;

    assert.equal(totals.totalVouchers, 4);
    assert.equal(totals.postedCount, 2);
    assert.equal(totals.draftCount, 1);
    assert.equal(totals.cancelledCount, 1);

    // Posted accounting totals: ONLY 12,000 + 3,000 = 15,000
    assert.equal(totals.totalDebit, 15000);
    assert.equal(totals.totalCredit, 15000);
    assert.equal(totals.difference, 0);

    // Draft totals tracked separately
    assert.equal(totals.draftTotal, 2000);
    // Cancelled totals tracked separately
    assert.equal(totals.cancelledTotal, 1500);

    const statuses = vouchers.map((v) => v.status);
    assert.ok(statuses.includes('posted'));
    assert.ok(statuses.includes('draft'));
    assert.ok(statuses.includes('cancelled'));
  });

  // TEST 5: Status Filter
  test('5. Status Filtering: correctly filters by posted, draft, or cancelled', async () => {
    const postedRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?fromDate=2026-05-01&toDate=2026-05-31&status=posted`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(postedRes.status, 200);
    assert.ok(postedRes.body.data.vouchers.length >= 4);
    postedRes.body.data.vouchers.forEach((v) => {
      assert.equal(v.status, 'posted');
    });

    const draftRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?fromDate=2026-05-01&toDate=2026-05-31&status=draft`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(draftRes.status, 200);
    assert.equal(draftRes.body.data.vouchers.length, 1);
    assert.equal(draftRes.body.data.vouchers[0].status, 'draft');
    assert.equal(draftRes.body.data.vouchers[0].totalDebit, 2000);

    const cancelRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?fromDate=2026-05-01&toDate=2026-05-31&status=cancelled`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.vouchers.length, 1);
    assert.equal(cancelRes.body.data.vouchers[0].status, 'cancelled');
  });

  // TEST 6: Voucher Type Filter
  test('6. Voucher Type Filtering: filters vouchers by specific voucherType ID', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?voucherType=${contraVchTypeA._id}`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    const { vouchers } = res.body.data;
    assert.ok(vouchers.length >= 1);
    vouchers.forEach((v) => {
      assert.equal(String(v.voucherType._id), String(contraVchTypeA._id));
      assert.equal(v.voucherType.category, 'Contra');
    });
  });

  // TEST 7: Search Filtering
  test('7. Search Filter: matches narration or voucher number', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?search=maintenance`)
      .set('Authorization', `Bearer ${viewerToken}`);

    assert.equal(res.status, 200);
    const { vouchers } = res.body.data;
    assert.equal(vouchers.length, 1);
    assert.ok(vouchers[0].narration.includes('maintenance'));
  });

  // TEST 8: Particulars & Ledger Entries Population
  test('8. Data Structure & Particulars: populated with ledger names and double-entry rows', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?date=2026-05-01`)
      .set('Authorization', `Bearer ${viewerToken}`);

    assert.equal(res.status, 200);
    const voucher = res.body.data.vouchers[0];

    assert.ok(voucher.particulars, 'Particulars should be present');
    assert.ok(voucher.particulars.includes('Office Rent A'), 'Particulars should include Rent ledger name');
    assert.ok(voucher.counterParticulars.includes('HDFC Bank A'), 'Counter particulars should include bank');
    assert.equal(voucher.debitAmount, 5000);
    assert.equal(voucher.creditAmount, 5000);
    assert.equal(voucher.entries.length, 2);
    assert.equal(voucher.entries[0].ledger.name, rentLedgerA.name);
    assert.equal(voucher.entries[1].ledger.name, bankLedgerA.name);
  });

  // TEST 9: Permission Enforcement
  test('9. RBAC Permission: allows reports.read and vouchers.read, rejects unauthorized user (403)', async () => {
    const accRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(accRes.status, 200);

    const viewRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book`)
      .set('Authorization', `Bearer ${viewerToken}`);
    assert.equal(viewRes.status, 200);

    const unauthRes = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book`)
      .set('Authorization', `Bearer ${unauthorizedToken}`);
    assert.equal(unauthRes.status, 403);
  });

  // TEST 10: Dual Route Access (/reports/day-book and /vouchers/day-book)
  test('10. Dual Route Consistency: /reports/day-book and /vouchers/day-book return identical data', async () => {
    const res1 = await request(app)
      .get(`/api/companies/${companyAId}/reports/day-book?date=2026-05-15`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const res2 = await request(app)
      .get(`/api/companies/${companyAId}/vouchers/day-book?date=2026-05-15`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res1.status, 200);
    assert.equal(res2.status, 200);
    assert.equal(res1.body.data.vouchers.length, res2.body.data.vouchers.length);
    assert.equal(res1.body.data.totals.totalDebit, res2.body.data.totals.totalDebit);
    assert.equal(res1.body.data.totals.totalCredit, res2.body.data.totals.totalCredit);
  });

  after(async () => {
    await disconnectDB();
  });
});
