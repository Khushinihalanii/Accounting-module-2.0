import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import VoucherType from '../src/models/VoucherType.js';
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedGroups, isDescendantOrSelf } from '../src/services/accountingGroupService.js';
import { seedCompanyPredefinedVoucherTypes } from '../src/services/voucherTypeService.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import { processAndValidateEntries } from '../src/services/voucherService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Category-Based Cascading Dropdown (Account Group -> Ledger) Tests', () => {
  let superAdminToken;
  let testCompanyId;
  let paymentVoucherType;
  let indirectExpensesGroup;
  let currentAssetsGroup;
  let directExpensesGroup;
  let electricityLedger;
  let cashLedger;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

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

    const company = await Company.create({
      name: `Cascading Test Co ${Date.now()}`,
      code: `CTC-${Date.now()}`,
      currency: 'INR',
      currencySymbol: '₹',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      createdBy: superAdmin._id,
    });
    testCompanyId = company._id.toString();

    await seedCompanyPredefinedGroups(testCompanyId);
    await seedCompanyPredefinedVoucherTypes(testCompanyId);
    await seedCompanyPredefinedLedgers(testCompanyId);

    const vtList = await VoucherType.find({ company: testCompanyId, category: 'Payment' });
    paymentVoucherType = vtList[0];

    indirectExpensesGroup = await AccountingGroup.findOne({
      company: testCompanyId,
      name: 'Indirect Expenses',
    });
    currentAssetsGroup = await AccountingGroup.findOne({
      company: testCompanyId,
      name: 'Current Assets',
    });
    directExpensesGroup = await AccountingGroup.findOne({
      company: testCompanyId,
      name: 'Direct Expenses',
    });

    electricityLedger = await Ledger.create({
      company: testCompanyId,
      name: `Electricity Expenses ${Date.now()}`,
      code: `EXP-${Date.now()}`,
      group: indirectExpensesGroup._id,
      accountType: 'General Ledger',
      openingBalance: 0,
      openingBalanceType: 'Dr',
      isActive: true,
    });

    cashLedger = await Ledger.findOne({
      company: testCompanyId,
      name: { $regex: /^Cash$/i },
    });
  });

  after(async () => {
    if (testCompanyId) {
      await mongoose.model('Voucher').deleteMany({ company: testCompanyId });
      await mongoose.model('Transaction').deleteMany({ company: testCompanyId });
      await Company.findByIdAndDelete(testCompanyId);
      await Ledger.deleteMany({ company: testCompanyId });
      await AccountingGroup.deleteMany({ company: testCompanyId });
      await VoucherType.deleteMany({ company: testCompanyId });
    }
    await disconnectDB();
  });

  test('1. Group hierarchy: isDescendantOrSelf verifies parent-child and self groups', async () => {
    const isSelf = await isDescendantOrSelf(
      testCompanyId,
      indirectExpensesGroup._id,
      indirectExpensesGroup._id
    );
    assert.strictEqual(isSelf, true, 'Group should be descendant or self of itself');

    const cashInHandGroup = await AccountingGroup.findOne({
      company: testCompanyId,
      name: 'Cash-in-Hand',
    });
    assert.ok(cashInHandGroup, 'Cash-in-Hand group exists');

    const isDescendant = await isDescendantOrSelf(
      testCompanyId,
      cashInHandGroup._id,
      currentAssetsGroup._id
    );
    assert.strictEqual(isDescendant, true, 'Cash-in-Hand should be a descendant of Current Assets');

    const notDescendant = await isDescendantOrSelf(
      testCompanyId,
      indirectExpensesGroup._id,
      currentAssetsGroup._id
    );
    assert.strictEqual(notDescendant, false, 'Indirect Expenses is not under Current Assets');
  });

  test('2. processAndValidateEntries: succeeds when ledger belongs to selected group', async () => {
    const entries = [
      {
        group: indirectExpensesGroup._id.toString(),
        ledger: electricityLedger._id.toString(),
        type: 'Dr',
        amount: 2500,
      },
      {
        group: cashLedger.group.toString(),
        ledger: cashLedger._id.toString(),
        type: 'Cr',
        amount: 2500,
      },
    ];

    const result = await processAndValidateEntries(testCompanyId, entries, false, false, paymentVoucherType);
    assert.strictEqual(result.totalDebit, 2500);
    assert.strictEqual(result.totalCredit, 2500);
    assert.strictEqual(result.difference, 0);
    assert.strictEqual(result.processedEntries.length, 2);
  });

  test('3. processAndValidateEntries: throws validation error when ledger does NOT belong to selected group', async () => {
    const entries = [
      {
        // electricityLedger is in Indirect Expenses, but we pass Direct Expenses group
        group: directExpensesGroup._id.toString(),
        ledger: electricityLedger._id.toString(),
        type: 'Dr',
        amount: 1000,
      },
      {
        group: cashLedger.group.toString(),
        ledger: cashLedger._id.toString(),
        type: 'Cr',
        amount: 1000,
      },
    ];

    await assert.rejects(
      async () => {
        await processAndValidateEntries(testCompanyId, entries, false, false, paymentVoucherType);
      },
      (err) => {
        assert.strictEqual(err.code, 'VALIDATION_ERROR');
        assert.ok(err.message.includes('does not belong to the selected account group'));
        return true;
      }
    );
  });

  test('4. API: Create voucher with valid group-ledger mapping succeeds (201)', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id.toString(),
        date: '2026-05-15',
        status: 'posted',
        entries: [
          {
            group: indirectExpensesGroup._id.toString(),
            ledger: electricityLedger._id.toString(),
            type: 'Dr',
            amount: 1500,
          },
          {
            group: currentAssetsGroup._id.toString(),
            ledger: cashLedger._id.toString(),
            type: 'Cr',
            amount: 1500,
          },
        ],
      });

    assert.strictEqual(res.status, 201);
    const voucher = res.body.data?.voucher || res.body.voucher;
    assert.ok(voucher);
    assert.strictEqual(voucher.totalDebit, 1500);
  });

  test('5. API: Create voucher with mismatched group-ledger returns 400 Bad Request', async () => {
    const res = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id.toString(),
        date: '2026-05-16',
        status: 'posted',
        entries: [
          {
            // Mismatched: cash is NOT in Indirect Expenses
            group: indirectExpensesGroup._id.toString(),
            ledger: cashLedger._id.toString(),
            type: 'Dr',
            amount: 500,
          },
          {
            group: currentAssetsGroup._id.toString(),
            ledger: cashLedger._id.toString(),
            type: 'Cr',
            amount: 500,
          },
        ],
      });

    assert.strictEqual(res.status, 400);
    assert.ok(res.body.error?.message?.includes('does not belong to the selected account group'));
  });

  test('6. API: listLedgers with groupId filters ledgers under that group and subgroups', async () => {
    const res = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers?groupId=${indirectExpensesGroup._id.toString()}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.strictEqual(res.status, 200);
    const ledgersList = res.body.data?.ledgers || res.body.ledgers || [];
    assert.ok(ledgersList.length > 0);
    const foundElectricity = ledgersList.some((l) => l._id.toString() === electricityLedger._id.toString());
    assert.strictEqual(foundElectricity, true, 'Electricity ledger should be present under Indirect Expenses');
    const hasCash = ledgersList.some((l) => l.name.toLowerCase() === 'cash');
    assert.strictEqual(hasCash, false, 'Cash should NOT be present under Indirect Expenses');
  });

  test('7. API: Draft voucher saves and returns group & ledger lineage for Edit pre-fill and subgroup update', async () => {
    // Create a subgroup under Indirect Expenses with a new ledger
    const utilitySubgroup = await AccountingGroup.create({
      company: testCompanyId,
      name: `Utilities Subgroup ${Date.now()}`,
      parent: indirectExpensesGroup._id,
      nature: 'Expenses',
      status: 'active',
    });

    const waterLedger = await Ledger.create({
      company: testCompanyId,
      name: `Water Bill Charges ${Date.now()}`,
      code: `WTR-${Date.now()}`,
      group: utilitySubgroup._id,
      accountType: 'General Ledger',
      isActive: true,
    });

    // Save draft voucher using parent group Indirect Expenses for subgroup ledger Water Bill
    const draftRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id.toString(),
        date: '2026-05-18',
        status: 'draft',
        narration: 'Draft utility payment',
        entries: [
          {
            group: indirectExpensesGroup._id.toString(),
            ledger: waterLedger._id.toString(),
            type: 'Dr',
            amount: 850,
          },
          {
            group: cashLedger.group.toString(),
            ledger: cashLedger._id.toString(),
            type: 'Cr',
            amount: 850,
          },
        ],
      });

    assert.strictEqual(draftRes.status, 201);
    const createdDraft = draftRes.body.data?.voucher || draftRes.body.voucher;
    assert.strictEqual(createdDraft.status, 'draft');

    // Retrieve draft voucher for editing and verify entries preserve group + populated ledger.group
    const getRes = await request(app)
      .get(`/api/companies/${testCompanyId}/vouchers/${createdDraft._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.strictEqual(getRes.status, 200);
    const fetchedDraft = getRes.body.data?.voucher || getRes.body.voucher;
    assert.strictEqual(String(fetchedDraft.entries[0].group), String(indirectExpensesGroup._id));
    assert.strictEqual(String(fetchedDraft.entries[0].ledger._id), String(waterLedger._id));
    assert.strictEqual(String(fetchedDraft.entries[0].ledger.group._id), String(utilitySubgroup._id));

    // Edit draft voucher: narrow group to subgroup directly and post
    const updRes = await request(app)
      .put(`/api/companies/${testCompanyId}/vouchers/${createdDraft._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id.toString(),
        date: '2026-05-18',
        status: 'posted',
        entries: [
          {
            group: utilitySubgroup._id.toString(),
            ledger: waterLedger._id.toString(),
            type: 'Dr',
            amount: 900,
          },
          {
            group: cashLedger.group.toString(),
            ledger: cashLedger._id.toString(),
            type: 'Cr',
            amount: 900,
          },
        ],
      });

    assert.strictEqual(updRes.status, 200);
    const updatedVoucher = updRes.body.data?.voucher || updRes.body.voucher;
    assert.strictEqual(updatedVoucher.status, 'posted');
    assert.strictEqual(updatedVoucher.totalDebit, 900);
    assert.strictEqual(String(updatedVoucher.entries[0].group), String(utilitySubgroup._id));
  });
});
