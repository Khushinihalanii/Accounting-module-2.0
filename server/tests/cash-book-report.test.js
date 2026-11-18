import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import VoucherType from '../src/models/VoucherType.js';
import Voucher from '../src/models/Voucher.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { generateToken } from '../src/utils/token.js';
import { env } from '../src/config/env.js';
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';

const TEST_DB_URI = process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Dedicated Cash Book Report & Branch Scoping Tests', () => {
  let superAdminToken;
  let testCompany;
  let indoreBranch;
  let bangaloreBranch;
  let cashLedger1;
  let cashLedger2;
  let partyCustomer;
  let partySupplier;
  let receiptVchType;
  let paymentVchType;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }
    await ensureDefaultRoles();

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

    // 2. Company
    testCompany = await Company.create({
      name: `Cash Book Test Co ${Date.now()}`,
      country: 'India',
      baseCurrency: 'INR',
      financialYearStartMonth: 4,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });

    // 3. Branches
    indoreBranch = await Branch.create({
      company: testCompany._id,
      name: 'Indore Cash Branch',
      code: 'IND',
      status: 'active',
    });

    bangaloreBranch = await Branch.create({
      company: testCompany._id,
      name: 'Bangalore Cash Branch',
      code: 'BLR',
      status: 'active',
    });

    // 4. Groups
    const cashGroup = await AccountingGroup.create({
      company: testCompany._id,
      name: 'Cash-in-hand Test',
      nature: 'Assets',
      classification: 'Cash-in-Hand',
    });

    const debtorGroup = await AccountingGroup.create({
      company: testCompany._id,
      name: 'Sundry Debtors Test',
      nature: 'Assets',
      classification: 'Sundry Debtors',
    });

    const creditorGroup = await AccountingGroup.create({
      company: testCompany._id,
      name: 'Sundry Creditors Test',
      nature: 'Liabilities',
      classification: 'Sundry Creditors',
    });

    // 5. Ledgers
    cashLedger1 = await Ledger.create({
      company: testCompany._id,
      name: 'Main Cash A/c',
      code: 'CASH01',
      group: cashGroup._id,
      openingBalance: 20000,
      openingBalanceType: 'Dr',
      accountType: 'Cash',
      isActive: true,
    });

    cashLedger2 = await Ledger.create({
      company: testCompany._id,
      name: 'Petty Cash A/c',
      code: 'CASH02',
      group: cashGroup._id,
      openingBalance: 5000,
      openingBalanceType: 'Dr',
      accountType: 'Cash',
      isActive: true,
    });

    partyCustomer = await Ledger.create({
      company: testCompany._id,
      name: 'Test Customer',
      code: 'CUST01',
      group: debtorGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    partySupplier = await Ledger.create({
      company: testCompany._id,
      name: 'Test Supplier',
      code: 'SUPP01',
      group: creditorGroup._id,
      openingBalance: 0,
      openingBalanceType: 'Cr',
    });

    // 6. Voucher Types
    receiptVchType = await VoucherType.create({
      company: testCompany._id,
      name: 'Receipt',
      category: 'Receipt',
      numberingMethod: 'Manual',
    });

    paymentVchType = await VoucherType.create({
      company: testCompany._id,
      name: 'Payment',
      category: 'Payment',
      numberingMethod: 'Manual',
    });

    // 7. Post Cash Vouchers
    // Voucher 1: Indore Receipt ₹8,000 in Main Cash
    await Voucher.create({
      company: testCompany._id,
      branch: indoreBranch._id,
      voucherNumber: 'REC-IND-001',
      voucherType: receiptVchType._id,
      date: new Date('2026-05-10'),
      status: 'posted',
      narration: 'Cash received from customer at Indore',
      referenceNumber: 'RCT-01',
      entries: [
        { ledger: cashLedger1._id, type: 'Dr', amount: 8000 },
        { ledger: partyCustomer._id, type: 'Cr', amount: 8000 },
      ],
    });

    // Voucher 2: Indore Payment ₹3,000 from Main Cash
    await Voucher.create({
      company: testCompany._id,
      branch: indoreBranch._id,
      voucherNumber: 'PAY-IND-001',
      voucherType: paymentVchType._id,
      date: new Date('2026-05-15'),
      status: 'posted',
      narration: 'Cash paid to supplier at Indore',
      referenceNumber: 'VCH-02',
      entries: [
        { ledger: partySupplier._id, type: 'Dr', amount: 3000 },
        { ledger: cashLedger1._id, type: 'Cr', amount: 3000 },
      ],
    });

    // Voucher 3: Bangalore Receipt ₹12,000 in Main Cash
    await Voucher.create({
      company: testCompany._id,
      branch: bangaloreBranch._id,
      voucherNumber: 'REC-BLR-001',
      voucherType: receiptVchType._id,
      date: new Date('2026-05-20'),
      status: 'posted',
      narration: 'Cash received at Bangalore branch',
      referenceNumber: 'RCT-BLR-01',
      entries: [
        { ledger: cashLedger1._id, type: 'Dr', amount: 12000 },
        { ledger: partyCustomer._id, type: 'Cr', amount: 12000 },
      ],
    });

    // Voucher 4: Bangalore Payment ₹4,000 from Petty Cash
    await Voucher.create({
      company: testCompany._id,
      branch: bangaloreBranch._id,
      voucherNumber: 'PAY-BLR-002',
      voucherType: paymentVchType._id,
      date: new Date('2026-05-22'),
      status: 'posted',
      narration: 'Petty cash expense at Bangalore',
      referenceNumber: 'PETTY-01',
      entries: [
        { ledger: partySupplier._id, type: 'Dr', amount: 4000 },
        { ledger: cashLedger2._id, type: 'Cr', amount: 4000 },
      ],
    });
  });

  after(async () => {
    if (testCompany?._id) {
      await Voucher.deleteMany({ company: testCompany._id });
      await Ledger.deleteMany({ company: testCompany._id });
      await AccountingGroup.deleteMany({ company: testCompany._id });
      await VoucherType.deleteMany({ company: testCompany._id });
      await Branch.deleteMany({ company: testCompany._id });
      await Company.deleteOne({ _id: testCompany._id });
    }
    await disconnectDB();
  });

  test('1. API: getBankAccounts returns cashAccounts correctly', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/banking/accounts`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.cashAccounts));
    assert.equal(res.body.data.cashAccounts.length, 2);

    const names = res.body.data.cashAccounts.map((a) => a.name);
    assert.ok(names.includes('Main Cash A/c'));
    assert.ok(names.includes('Petty Cash A/c'));
  });

  test('2. Cash Book: Specific cash ledger (Main Cash) returns accurate running balance', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/banking/reports/cash-book?ledgerId=${cashLedger1._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const { bookType, openingBalance, totalDebit, totalCredit, closingBalance, entries } = res.body.data;
    assert.equal(bookType, 'Cash Book');
    assert.equal(openingBalance, 20000); // Main Cash opening balance
    assert.equal(totalDebit, 20000); // 8000 (Indore) + 12000 (Bangalore)
    assert.equal(totalCredit, 3000); // 3000 (Indore)
    assert.equal(closingBalance, 37000); // 20000 + 20000 - 3000 = 37000
    assert.equal(entries.length, 3);
  });

  test('3. Cash Book: Consolidated view (all cash accounts)', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/banking/reports/cash-book?ledgerId=all`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const { openingBalance, totalDebit, totalCredit, closingBalance, entries } = res.body.data;
    // Main Cash (20000) + Petty Cash (5000) = 25000
    assert.equal(openingBalance, 25000);
    // Debits: 8000 + 12000 = 20000
    assert.equal(totalDebit, 20000);
    // Credits: 3000 (Main) + 4000 (Petty) = 7000
    assert.equal(totalCredit, 7000);
    // Closing: 25000 + 20000 - 7000 = 38000
    assert.equal(closingBalance, 38000);
    assert.equal(entries.length, 4);
  });

  test('4. Cash Book: Branch Scoping - Indore Branch only', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/banking/reports/cash-book?ledgerId=${cashLedger1._id}&branchId=${indoreBranch._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const { entries, totalDebit, totalCredit, closingBalance } = res.body.data;
    assert.equal(entries.length, 2);
    assert.equal(totalDebit, 8000);
    assert.equal(totalCredit, 3000);
    assert.equal(closingBalance, 25000); // 20000 + 8000 - 3000

    // Verify all entries belong to Indore
    for (const e of entries) {
      assert.equal(e.branch.code, 'IND');
    }
  });

  test('5. Cash Book: Branch Scoping - Bangalore Branch only', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/banking/reports/cash-book?ledgerId=all&branchId=${bangaloreBranch._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const { entries, totalDebit, totalCredit } = res.body.data;
    assert.equal(entries.length, 2);
    assert.equal(totalDebit, 12000);
    assert.equal(totalCredit, 4000);

    for (const e of entries) {
      assert.equal(e.branch.code, 'BLR');
    }
  });

  test('6. Cash Book: Search query filtering', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompany._id}/banking/reports/cash-book?ledgerId=all&search=PETTY-01`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.entries.length, 1);
    assert.equal(res.body.data.entries[0].voucherNumber, 'PAY-BLR-002');
  });
});
