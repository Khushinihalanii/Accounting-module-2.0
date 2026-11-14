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
import { seedCompanyPredefinedLedgers, getLedgerVoucherMovements } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Voucher Super Admin Edit & RBAC Authorization Tests', () => {
  let superAdminToken;
  let adminToken;
  let accountantToken;
  let staffToken;
  let testCompanyId;
  let paymentVoucherType;
  let cashLedger;
  let rentLedger;
  let testVoucherId;

  before(async () => {
    try {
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

      // 2. Setup Company
      const company = await Company.create({
        name: `Voucher Edit Test Company ${Date.now()}`,
        code: `VET-${Date.now()}`,
        currency: 'INR',
        currencySymbol: '₹',
        financialYearFrom: new Date('2026-04-01'),
        booksBeginningFrom: new Date('2026-04-01'),
        status: 'active',
      });
      testCompanyId = company._id.toString();

      // Seed master data
      await seedCompanyPredefinedGroups(testCompanyId);
      await seedCompanyPredefinedLedgers(testCompanyId);
      await seedCompanyPredefinedVoucherTypes(testCompanyId);

      // 3. Create Admin Role & User
      let adminRole = await Role.findOne({ key: 'admin' });
      if (!adminRole) {
        adminRole = await Role.create({
          name: 'Administrator',
          key: `admin_${Date.now()}`,
          description: 'Company Admin',
          permissions: ['companies.read', 'vouchers.create', 'vouchers.read', 'vouchers.update', 'vouchers.delete', 'reports.read'],
        });
      }
      const adminUser = await User.create({
        name: 'Admin Test User',
        email: `admin_${Date.now()}@test.local`,
        passwordHash: 'hashed_password',
        status: 'active',
        roles: [adminRole._id],
        assignedCompanies: [company._id],
      });
      adminToken = generateToken(await User.findById(adminUser._id).populate('roles'));

      // 4. Create Accountant Role & User
      let accountantRole = await Role.findOne({ key: 'accountant' });
      if (!accountantRole) {
        accountantRole = await Role.create({
          name: 'Accountant',
          key: `accountant_${Date.now()}`,
          description: 'Accountant Role',
          permissions: ['companies.read', 'vouchers.create', 'vouchers.read', 'reports.read'],
        });
      }
      const accountantUser = await User.create({
        name: 'Accountant Test User',
        email: `accountant_${Date.now()}@test.local`,
        passwordHash: 'hashed_password',
        status: 'active',
        roles: [accountantRole._id],
        assignedCompanies: [company._id],
      });
      accountantToken = generateToken(await User.findById(accountantUser._id).populate('roles'));

      // 5. Create Staff Role & User
      let staffRole = await Role.findOne({ key: 'staff' });
      if (!staffRole) {
        staffRole = await Role.create({
          name: 'Staff',
          key: `staff_${Date.now()}`,
          description: 'Staff Role',
          permissions: ['companies.read', 'vouchers.read'],
        });
      }
      const staffUser = await User.create({
        name: 'Staff Test User',
        email: `staff_${Date.now()}@test.local`,
        passwordHash: 'hashed_password',
        status: 'active',
        roles: [staffRole._id],
        assignedCompanies: [company._id],
      });
      staffToken = generateToken(await User.findById(staffUser._id).populate('roles'));

      // 6. Find payment voucher type and ledgers
      paymentVoucherType = await VoucherType.findOne({ company: testCompanyId, category: 'Payment' });
      cashLedger = await Ledger.findOne({ company: testCompanyId, name: 'Cash' });
      const expGroup = await mongoose.model('AccountingGroup').findOne({ company: testCompanyId, name: 'Indirect Expenses' });
      rentLedger = await Ledger.create({
        company: testCompanyId,
        name: 'Office Rent Expense',
        group: expGroup._id,
        accountType: 'General Ledger',
        openingBalance: 0,
        openingBalanceType: 'Dr',
        status: 'active',
        isActive: true,
      });

      // 7. Create initial posted voucher (₹5,000 Rent payment)
      const voucherRes = await request(app)
        .post(`/api/companies/${testCompanyId}/vouchers`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          voucherType: paymentVoucherType._id.toString(),
          voucherNumber: `PMT-${Date.now()}`,
          date: '2026-05-15',
          status: 'posted',
          narration: 'Rent payment for May 2026',
          entries: [
            { ledger: rentLedger._id.toString(), type: 'Dr', amount: 5000, narration: 'Rent Dr' },
            { ledger: cashLedger._id.toString(), type: 'Cr', amount: 5000, narration: 'Cash Cr' },
          ],
        });

      assert.equal(voucherRes.status, 201, `Failed to create initial voucher: ${JSON.stringify(voucherRes.body)}`);
      testVoucherId = voucherRes.body.data.voucher._id.toString();
    } catch (setupErr) {
      console.error('Setup error in before hook:', setupErr);
      throw setupErr;
    }
  });

  after(async () => {
    // Cleanup test company data
    if (testCompanyId) {
      await Voucher.deleteMany({ company: testCompanyId });
      await Ledger.deleteMany({ company: testCompanyId });
      await VoucherType.deleteMany({ company: testCompanyId });
      await Company.findByIdAndDelete(testCompanyId);
    }
  });

  test('Scenario 1: Non-Super Admin (Admin role) calling edit API directly receives 403 Forbidden', async () => {
    const res = await request(app)
      .patch(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        narration: 'Admin attempt to edit voucher',
      });

    assert.equal(res.status, 403, 'Should reject Admin role with 403 Forbidden');
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /Super Admin/i);
  });

  test('Scenario 2: Non-Super Admin (Accountant role) calling edit API directly receives 403 Forbidden', async () => {
    const res = await request(app)
      .patch(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        narration: 'Accountant attempt to edit voucher',
      });

    assert.equal(res.status, 403, 'Should reject Accountant role with 403 Forbidden');
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /Super Admin/i);
  });

  test('Scenario 3: Non-Super Admin (Staff role) calling edit API directly receives 403 Forbidden', async () => {
    const res = await request(app)
      .patch(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        narration: 'Staff attempt to edit voucher',
      });

    assert.equal(res.status, 403, 'Should reject Staff role with 403 Forbidden');
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /Super Admin/i);
  });

  test('Scenario 4: Editing with unbalanced entries (Debit != Credit) returns 400 validation error', async () => {
    const res = await request(app)
      .patch(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        entries: [
          { ledger: rentLedger._id.toString(), type: 'Dr', amount: 8000 },
          { ledger: cashLedger._id.toString(), type: 'Cr', amount: 5000 },
        ],
      });

    assert.equal(res.status, 400, 'Should reject unbalanced voucher');
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /Total Debit.*must equal Total Credit/i);
  });

  test('Scenario 5: Attempting to edit a cancelled voucher returns 400 error', async () => {
    // Create and cancel a voucher
    const cancelVRes = await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        voucherType: paymentVoucherType._id.toString(),
        voucherNumber: `PMT-CANCEL-${Date.now()}`,
        date: '2026-05-20',
        status: 'posted',
        entries: [
          { ledger: rentLedger._id.toString(), type: 'Dr', amount: 1000 },
          { ledger: cashLedger._id.toString(), type: 'Cr', amount: 1000 },
        ],
      });

    const toCancelId = cancelVRes.body.data.voucher._id.toString();
    await request(app)
      .post(`/api/companies/${testCompanyId}/vouchers/${toCancelId}/cancel`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Accidental entry' });

    // Attempt edit on cancelled voucher
    const editCancelledRes = await request(app)
      .patch(`/api/companies/${testCompanyId}/vouchers/${toCancelId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ narration: 'Trying to edit cancelled voucher' });

    assert.equal(editCancelledRes.status, 400, 'Cannot edit cancelled voucher');
    assert.equal(editCancelledRes.body.success, false);
    assert.match(editCancelledRes.body.error.message, /Cannot edit a cancelled voucher/i);
  });

  test('Scenario 6: Super Admin edits posted voucher successfully (updates in place, audit history preserved, no duplicate)', async () => {
    const updatedAmount = 7500;
    const initialCount = await Voucher.countDocuments({ company: testCompanyId });

    const editRes = await request(app)
      .patch(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        date: '2026-05-18',
        narration: 'Updated rent payment for May 2026 (Revised to ₹7,500)',
        entries: [
          { ledger: rentLedger._id.toString(), type: 'Dr', amount: updatedAmount, narration: 'Revised Rent Dr' },
          { ledger: cashLedger._id.toString(), type: 'Cr', amount: updatedAmount, narration: 'Revised Cash Cr' },
        ],
      });

    assert.equal(editRes.status, 200, `Edit failed: ${JSON.stringify(editRes.body)}`);
    assert.equal(editRes.body.success, true);

    const updatedVoucher = editRes.body.data.voucher;
    assert.equal(updatedVoucher._id.toString(), testVoucherId, 'Must update existing voucher ID');
    assert.equal(updatedVoucher.totalDebit, updatedAmount);
    assert.equal(updatedVoucher.totalCredit, updatedAmount);
    assert.equal(updatedVoucher.narration, 'Updated rent payment for May 2026 (Revised to ₹7,500)');

    // Ensure NO duplicate voucher was created
    const finalCount = await Voucher.countDocuments({ company: testCompanyId });
    assert.equal(finalCount, initialCount, 'Voucher count must not increase on edit (no duplicate)');

    // Verify Audit Trail & Edit History in Database
    const dbVoucher = await Voucher.findById(testVoucherId);
    assert.ok(dbVoucher.createdBy, 'Original createdBy must be preserved');
    assert.ok(dbVoucher.updatedBy, 'updatedBy must track Super Admin');
    assert.ok(Array.isArray(dbVoucher.editHistory), 'editHistory array must exist');
    assert.equal(dbVoucher.editHistory.length, 1, 'Should have 1 edit history entry');

    const historyEntry = dbVoucher.editHistory[0];
    assert.ok(historyEntry.editedAt);
    assert.equal(historyEntry.previousSnapshot.totalDebit, 5000, 'Previous snapshot must record ₹5,000');
    assert.equal(historyEntry.updatedSnapshot.totalDebit, 7500, 'Updated snapshot must record ₹7,500');
  });

  test('Scenario 7: Verify ledger closing balances dynamically reflect updated voucher values', async () => {
    // 1. Check via ledger movements
    const movements = await getLedgerVoucherMovements(testCompanyId);
    const rentMovement = movements.get(rentLedger._id.toString());
    assert.ok(rentMovement, 'Rent movement should exist');
    assert.equal(rentMovement.totalDebit, 7500, 'Rent debit balance must reflect edited voucher amount of ₹7,500');

    const cashMovement = movements.get(cashLedger._id.toString());
    assert.ok(cashMovement, 'Cash movement should exist');
    assert.equal(cashMovement.totalCredit, 7500, 'Cash credit balance must reflect edited voucher amount of ₹7,500');

    // 2. Check via HTTP Ledger API
    const httpRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers/${rentLedger._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(httpRes.status, 200);
    assert.equal(httpRes.body.data.ledger.totalDebit, 7500);
    assert.equal(httpRes.body.data.ledger.closingBalance, 7500);
    assert.equal(httpRes.body.data.ledger.closingBalanceType, 'Dr');
  });

  test('Scenario 8: Non-Super Admin cannot delete a posted voucher (HTTP 403 Forbidden)', async () => {
    // Admin attempt
    const adminDel = await request(app)
      .delete(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    assert.equal(adminDel.status, 403, 'Admin must not delete posted voucher');

    // Accountant attempt
    const acctDel = await request(app)
      .delete(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(acctDel.status, 403, 'Accountant must not delete posted voucher');

    // Staff attempt
    const staffDel = await request(app)
      .delete(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(staffDel.status, 403, 'Staff must not delete posted voucher');
  });

  test('Scenario 9: Super Admin can delete a posted voucher and clean up transactions & balances', async () => {
    const superDel = await request(app)
      .delete(`/api/companies/${testCompanyId}/vouchers/${testVoucherId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(superDel.status, 200, `Delete failed: ${JSON.stringify(superDel.body)}`);
    assert.equal(superDel.body.success, true);

    // Verify voucher is removed from DB
    const deletedVoucher = await Voucher.findById(testVoucherId);
    assert.equal(deletedVoucher, null, 'Voucher should be deleted from DB');

    // Verify ledger movements return to 0
    const movements = await getLedgerVoucherMovements(testCompanyId);
    const rentMovement = movements.get(rentLedger._id.toString());
    assert.equal(rentMovement?.totalDebit || 0, 0, 'Rent debit balance must return to 0 after delete');

    const cashMovement = movements.get(cashLedger._id.toString());
    assert.equal(cashMovement?.totalCredit || 0, 0, 'Cash credit balance must return to 0 after delete');
  });
});
