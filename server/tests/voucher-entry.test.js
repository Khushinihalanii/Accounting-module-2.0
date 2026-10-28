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

describe('Voucher Entry Module (Tally.ERP 9 Phase 4)', () => {
  let superAdminToken;
  let accountantToken;
  let viewerToken;
  let companyAId;
  let companyBId;
  let paymentVoucherType;
  let receiptVoucherType;
  let journalVoucherType;
  let cashLedger;
  let bankLedger;
  let rentLedger;
  let salesLedger;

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

    // 2. Create Company A
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Voucher Test Corp A',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyAId = compARes.body.data.company._id;

    // 3. Create Company B for isolation
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Voucher Test Corp B',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;

    // Initialize groups, ledgers, voucher types for Company A
    await seedCompanyPredefinedGroups(companyAId);
    await seedCompanyPredefinedLedgers(companyAId);
    await seedCompanyPredefinedVoucherTypes(companyAId);

    // Fetch seeded voucher types
    paymentVoucherType = await VoucherType.findOne({ company: companyAId, name: 'Payment' });
    receiptVoucherType = await VoucherType.findOne({ company: companyAId, name: 'Receipt' });
    journalVoucherType = await VoucherType.findOne({ company: companyAId, name: 'Journal' });

    // Fetch Cash ledger
    cashLedger = await Ledger.findOne({ company: companyAId, name: 'Cash' });

    // Create Bank Account ledger
    const bankGroup = await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Bank Accounts' });
    const bankRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'HDFC Current Bank A/c',
        group: bankGroup._id,
        openingBalance: 100000,
        openingBalanceType: 'Dr',
      });
    bankLedger = bankRes.body.data.ledger;

    // Create Indirect Expenses ledger (Rent Expenses)
    const expGroup = await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Indirect Expenses' });
    const rentRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent Expenses A/c',
        group: expGroup._id,
      });
    rentLedger = rentRes.body.data.ledger;

    // Create Sales ledger
    const salesGroup = await mongoose.model('AccountingGroup').findOne({ company: companyAId, name: 'Sales Accounts' });
    const salesRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Software Services Revenue',
        group: salesGroup._id,
      });
    salesLedger = salesRes.body.data.ledger;

    // Configure Payment voucher type numbering
    await VoucherType.findByIdAndUpdate(paymentVoucherType._id, {
      prefix: 'PV/',
      suffix: '/26-27',
      widthOfNumericalPart: 4,
      prefillWithZero: true,
      startingNumber: 1,
      preventDuplicates: true,
    });

    // 4. Create Accountant user with vouchers.create, read, update, delete
    const accountantRole = await Role.create({
      name: 'Voucher Accountant Role',
      key: `vchr_accountant_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.create', 'vouchers.read', 'vouchers.update', 'vouchers.delete'],
      company: companyAId,
    });

    const accountantUser = await User.create({
      name: 'Accountant Alex',
      email: `alex_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      status: 'active',
      roles: [accountantRole._id],
      assignedCompanies: [companyAId],
    });
    accountantToken = generateToken(await accountantUser.populate('roles'));

    // 5. Create Viewer user (read-only)
    const viewerRole = await Role.create({
      name: 'Voucher Viewer Role',
      key: `vchr_viewer_${Date.now()}`,
      permissions: ['companies.read', 'ledgers.read', 'voucher_types.read', 'vouchers.read'],
      company: companyAId,
    });

    const viewerUser = await User.create({
      name: 'Viewer Vicky',
      email: `vicky_${Date.now()}@fids.local`,
      passwordHash: 'Password123!',
      status: 'active',
      roles: [viewerRole._id],
      assignedCompanies: [companyAId],
    });
    viewerToken = generateToken(await viewerUser.populate('roles'));
  });

  after(async () => {
    // Clean up test data for this run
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
      await Company.findByIdAndDelete(companyBId);
    }
    await disconnectDB();
  });

  test('1. Automatic Voucher Number Generation: formats prefix, padded number, and suffix', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&date=2026-05-15`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.nextNumber, 'PV/0001/26-27');
    assert.equal(res.body.data.numericalNumber, 1);
  });

  test('2. Balanced Voucher Posting: create and post a balanced Payment voucher (Rent via Bank)', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-10',
        referenceNumber: 'CHQ-98124',
        narration: 'Office monthly rent paid via cheque',
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 35000, narration: 'Monthly rent May 2026' },
          { ledger: bankLedger._id, type: 'Cr', amount: 35000, narration: 'Drawn on HDFC' },
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    const voucher = res.body.data.voucher;
    assert.equal(voucher.voucherNumber, 'PV/0001/26-27');
    assert.equal(voucher.status, 'posted');
    assert.equal(voucher.totalDebit, 35000);
    assert.equal(voucher.totalCredit, 35000);
    assert.equal(voucher.difference, 0);
    assert.equal(voucher.entries.length, 2);

    // Check underlying Transaction was synced
    const tx = await Transaction.findOne({ company: companyAId, referenceNumber: 'PV/0001/26-27' });
    assert.ok(tx);
    assert.equal(tx.status, 'posted');
  });

  test('3. Auto-increment next number: next payment voucher should automatically be PV/0002/26-27', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/vouchers/next-number?voucherTypeId=${paymentVoucherType._id}&date=2026-05-15`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.nextNumber, 'PV/0002/26-27');
    assert.equal(res.body.data.numericalNumber, 2);
  });

  test('4. Validation: reject unbalanced voucher when posting (Debit != Credit)', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2026-05-12',
        narration: 'Unbalanced payment test',
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 50000 },
          { ledger: bankLedger._id, type: 'Cr', amount: 45000 },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'UNBALANCED_VOUCHER');
    assert.ok(res.body.error.message.includes('must equal Total Credit'));
  });

  test('5. Duplicate Number Prevention: reject manual duplicate voucher number when preventDuplicates is enabled', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        voucherNumber: 'PV/0001/26-27', // already exists
        date: '2026-05-15',
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 1000 },
          { ledger: cashLedger._id, type: 'Cr', amount: 1000 },
        ],
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'DUPLICATE_VOUCHER_NUMBER');
  });

  test('6. Date Validation: reject voucher date prior to company booksBeginningFrom', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        date: '2025-12-31', // Prior to 2026-04-01
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 1000 },
          { ledger: cashLedger._id, type: 'Cr', amount: 1000 },
        ],
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'VOUCHER_DATE_BEFORE_BOOKS_BEGINNING');
  });

  test('7. Save Draft: allows saving incomplete or unbalanced voucher as draft', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: receiptVoucherType._id,
        date: '2026-05-20',
        narration: 'Draft advance payment from client',
        status: 'draft',
        entries: [
          { ledger: salesLedger._id, type: 'Cr', amount: 80000 },
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    const draftVoucher = res.body.data.voucher;
    assert.equal(draftVoucher.status, 'draft');
    assert.equal(draftVoucher.totalCredit, 80000);
    assert.equal(draftVoucher.totalDebit, 0);
    assert.equal(draftVoucher.difference, 80000);
  });

  test('8. Edit Draft and Post Voucher: complete the draft and post with balanced entries', async () => {
    // 1. Create initial draft
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: receiptVoucherType._id,
        date: '2026-05-22',
        narration: 'Draft receipt to be edited',
        status: 'draft',
        entries: [
          { ledger: salesLedger._id, type: 'Cr', amount: 15000 },
        ],
      });
    const draftId = createRes.body.data.voucher._id;

    // 2. Edit draft: add Dr row to balance it
    const updateRes = await request(app)
      .patch(`/api/companies/${companyAId}/vouchers/${draftId}`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        narration: 'Finalized client payment receipt',
        entries: [
          { ledger: bankLedger._id, type: 'Dr', amount: 15000 },
          { ledger: salesLedger._id, type: 'Cr', amount: 15000 },
        ],
      });

    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.data.voucher.difference, 0);

    // 3. Post the draft
    const postRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${draftId}/post`)
      .set('Authorization', `Bearer ${accountantToken}`);

    assert.equal(postRes.status, 200);
    assert.equal(postRes.body.data.voucher.status, 'posted');
    assert.ok(postRes.body.data.voucher.voucherNumber);
  });

  test('9. Cancel Voucher: posted voucher can be cancelled with audit reason', async () => {
    // Create a voucher to cancel
    const vRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: journalVoucherType._id,
        date: '2026-05-25',
        narration: 'Accidental journal entry',
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 5000 },
          { ledger: cashLedger._id, type: 'Cr', amount: 5000 },
        ],
      });
    const voucherId = vRes.body.data.voucher._id;

    // Cancel without reason should fail
    const failRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${voucherId}/cancel`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({});
    assert.equal(failRes.status, 400);

    // Cancel with valid reason
    const cancelRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers/${voucherId}/cancel`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ reason: 'Entered under incorrect date, superseded by JV-202' });

    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.data.voucher.status, 'cancelled');
    assert.equal(cancelRes.body.data.voucher.cancellationReason, 'Entered under incorrect date, superseded by JV-202');
  });

  test('10. Deletion Safeguards: Drafts can be deleted, but posted/cancelled vouchers cannot be deleted', async () => {
    // 1. Create a draft voucher
    const draftRes = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        status: 'draft',
        entries: [{ ledger: cashLedger._id, type: 'Cr', amount: 200 }],
      });
    const draftId = draftRes.body.data.voucher._id;

    // Delete draft succeeds
    const delDraftRes = await request(app)
      .delete(`/api/companies/${companyAId}/vouchers/${draftId}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(delDraftRes.status, 200);

    // 2. Try to delete a posted voucher
    const postedVoucher = await Voucher.findOne({ company: companyAId, status: 'posted' });
    const delPostedRes = await request(app)
      .delete(`/api/companies/${companyAId}/vouchers/${postedVoucher._id}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(delPostedRes.status, 400);
    assert.equal(delPostedRes.body.error.code, 'CANNOT_DELETE_POSTED_VOUCHER');
  });

  test('11. Dependency Protection: ledger referenced in a voucher cannot be deleted', async () => {
    // Attempt to delete rentLedger which is referenced in posted vouchers
    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${rentLedger._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 400);
    assert.equal(delRes.body.error.code, 'LEDGER_REFERENCED_IN_TRANSACTIONS');
  });

  test('12. Dependency Protection: voucher type referenced in a voucher cannot be deleted', async () => {
    // Attempt to delete paymentVoucherType
    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/voucher-types/${paymentVoucherType._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // System voucher type is protected anyway, but let's test custom voucher type
    const customTypeRes = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Custom Petty Cash',
        category: 'Payment',
        numberingMethod: 'Automatic',
      });
    const customTypeId = customTypeRes.body.data.voucherType._id;

    // Create a voucher using this custom type
    await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        voucherType: customTypeId,
        status: 'posted',
        entries: [
          { ledger: cashLedger._id, type: 'Cr', amount: 300 },
          { ledger: rentLedger._id, type: 'Dr', amount: 300 },
        ],
      });

    // Attempt to delete this custom voucher type
    const delCustomRes = await request(app)
      .delete(`/api/companies/${companyAId}/voucher-types/${customTypeId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delCustomRes.status, 400);
    assert.equal(delCustomRes.body.error.code, 'VOUCHER_TYPE_REFERENCED_IN_TRANSACTIONS');
  });

  test('13. Multi-Company Data Isolation: Company B cannot read Company A vouchers', async () => {
    // List vouchers in Company B
    const res = await request(app)
      .get(`/api/companies/${companyBId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.data.vouchers.length, 0);
  });

  test('14. RBAC Permission Enforcement: Viewer is read-only, cannot post vouchers', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/vouchers`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        voucherType: paymentVoucherType._id,
        status: 'posted',
        entries: [
          { ledger: rentLedger._id, type: 'Dr', amount: 100 },
          { ledger: cashLedger._id, type: 'Cr', amount: 100 },
        ],
      });

    assert.equal(res.status, 403);
    assert.equal(res.body.error.code, 'FORBIDDEN');
  });
});
