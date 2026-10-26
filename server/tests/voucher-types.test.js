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
import VoucherType from '../src/models/VoucherType.js';
import Transaction from '../src/models/Transaction.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Voucher Types Management Module (Tally.ERP 9 Phase 3)', () => {
  let superAdminToken;
  let companyAdminToken;
  let accountantToken;
  let viewerToken;
  let companyAId;
  let companyBId;
  let customVoucherTypeId;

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
        name: 'Voucher Test Company Alpha',
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyAId = compARes.body.data.company._id;

    // 3. Create Company B for isolation tests
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Voucher Test Company Beta',
        country: 'India',
        state: 'Delhi',
        city: 'New Delhi',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;

    // 4. Create Role-Specific Users assigned to Company A
    const [companyAdminRole, accountantRole, viewerRole] = await Promise.all([
      Role.findOne({ key: 'company_admin' }),
      Role.findOne({ key: 'accountant' }),
      Role.findOne({ key: 'viewer' }),
    ]);

    const timestamp = Date.now();

    // Company Admin
    const cAdminUser = await User.create({
      name: 'Voucher Company Admin',
      email: `v_admin_${timestamp}@fids.local`,
      passwordHash: 'Password123!',
      roles: [companyAdminRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    companyAdminToken = generateToken(await cAdminUser.populate('roles'));

    // Accountant
    const acctUser = await User.create({
      name: 'Voucher Accountant',
      email: `v_acct_${timestamp}@fids.local`,
      passwordHash: 'Password123!',
      roles: [accountantRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    accountantToken = generateToken(await acctUser.populate('roles'));

    // Viewer
    const viewUser = await User.create({
      name: 'Voucher Viewer',
      email: `v_view_${timestamp}@fids.local`,
      passwordHash: 'Password123!',
      roles: [viewerRole._id],
      assignedCompanies: [companyAId],
      status: 'active',
    });
    viewerToken = generateToken(await viewUser.populate('roles'));
  });

  after(async () => {
    // Cleanup test company data
    if (companyAId) {
      await VoucherType.deleteMany({ company: companyAId });
      await Transaction.deleteMany({ company: companyAId });
      await Company.deleteOne({ _id: companyAId });
    }
    if (companyBId) {
      await VoucherType.deleteMany({ company: companyBId });
      await Company.deleteOne({ _id: companyBId });
    }
  });

  test('1. Predefined Voucher Types Auto-Initialization: 16 standard Tally types seeded on first list', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(Array.isArray(res.body.data.voucherTypes));
    assert.equal(res.body.data.total, 16);

    const names = res.body.data.voucherTypes.map((v) => v.name);
    // Core Accounting
    assert.ok(names.includes('Contra'));
    assert.ok(names.includes('Payment'));
    assert.ok(names.includes('Receipt'));
    assert.ok(names.includes('Journal'));
    assert.ok(names.includes('Sales'));
    assert.ok(names.includes('Purchase'));
    assert.ok(names.includes('Credit Note'));
    assert.ok(names.includes('Debit Note'));
    // Inventory & Non-Accounting
    assert.ok(names.includes('Receipt Note'));
    assert.ok(names.includes('Delivery Note'));
    assert.ok(names.includes('Rejections In'));
    assert.ok(names.includes('Rejections Out'));
    assert.ok(names.includes('Stock Journal'));
    assert.ok(names.includes('Physical Stock'));
    assert.ok(names.includes('Memorandum'));
    assert.ok(names.includes('Reversing Journal'));

    // Verify stats
    assert.equal(res.body.data.stats.total, 16);
    assert.equal(res.body.data.stats.systemCount, 16);
    assert.equal(res.body.data.stats.natureBreakdown.accounting, 8);
    assert.equal(res.body.data.stats.natureBreakdown.inventory, 6);
    assert.equal(res.body.data.stats.natureBreakdown.nonAccounting, 2);
  });

  test('2. Idempotency: re-running initialization does not duplicate voucher types', async () => {
    const initRes = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types/initialize`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(initRes.status, 200);
    assert.equal(initRes.body.data.count, 16);

    const count = await VoucherType.countDocuments({ company: companyAId });
    assert.equal(count, 16);
  });

  test('3. Custom Voucher Type Creation: create "GST Tax Invoice" under category "Sales" with numbering rules', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'GST Tax Invoice',
        alias: 'GST INV',
        category: 'Sales',
        numberingMethod: 'Automatic',
        startingNumber: 101,
        widthOfNumericalPart: 4,
        prefillWithZero: true,
        restartPeriodicity: 'Yearly',
        prefix: 'INV/26-27/',
        suffix: '/MUM',
        preventDuplicates: true,
        allowZeroValuedTransactions: false,
        allowCommonNarration: true,
        description: 'B2B GST outward sales invoices with prefix/suffix formatting',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.voucherType.name, 'GST Tax Invoice');
    assert.equal(res.body.data.voucherType.category, 'Sales');
    assert.equal(res.body.data.voucherType.nature, 'Accounting');
    assert.equal(res.body.data.voucherType.isSystem, false);
    assert.equal(res.body.data.voucherType.startingNumber, 101);
    assert.equal(res.body.data.voucherType.widthOfNumericalPart, 4);
    assert.equal(res.body.data.voucherType.prefillWithZero, true);
    assert.equal(res.body.data.voucherType.prefix, 'INV/26-27/');
    assert.equal(res.body.data.voucherType.suffix, '/MUM');

    customVoucherTypeId = res.body.data.voucherType._id;
  });

  test('4. Validation: reject duplicate voucher type name in the same company (case-insensitive)', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        name: 'gst tax invoice', // same name, lowercase
        category: 'Sales',
      });

    assert.equal(res.status, 409);
    assert.equal(res.body.success, false);
    assert.match(res.body.error.message, /already exists/i);
  });

  test('5. Multi-Company Isolation: Company B can independently create a voucher type with the same name', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyBId}/voucher-types`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'GST Tax Invoice',
        category: 'Sales',
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.voucherType.company, companyBId);

    // Verify Company A only lists its own custom type + 16 system types = 17 total
    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(listRes.body.data.total, 17);
  });

  test('6. Numbering Configuration Validation: reject invalid starting number and width', async () => {
    const res1 = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        name: 'Invalid Starting Number Voucher',
        category: 'Payment',
        startingNumber: -5,
      });

    assert.equal(res1.status, 400);

    const res2 = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        name: 'Invalid Width Voucher',
        category: 'Payment',
        widthOfNumericalPart: 15, // max 10
      });

    assert.equal(res2.status, 400);
  });

  test('7. Voucher Type Alteration: alter custom voucher type numbering and description', async () => {
    const res = await request(app)
      .patch(`/api/companies/${companyAId}/voucher-types/${customVoucherTypeId}`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({
        alias: 'TAX-INV-ALTERED',
        startingNumber: 201,
        prefix: 'INV-NEW/',
        description: 'Altered tax invoice description',
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.voucherType.alias, 'TAX-INV-ALTERED');
    assert.equal(res.body.data.voucherType.startingNumber, 201);
    assert.equal(res.body.data.voucherType.prefix, 'INV-NEW/');
    assert.equal(res.body.data.voucherType.description, 'Altered tax invoice description');
  });

  test('8. System Voucher Type Protection: cannot rename or change category of system types', async () => {
    const payment = await VoucherType.findOne({ company: companyAId, name: 'Payment' });
    assert.ok(payment);

    // Try renaming Payment
    const res1 = await request(app)
      .patch(`/api/companies/${companyAId}/voucher-types/${payment._id}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        name: 'Renamed Payment Voucher',
      });

    assert.equal(res1.status, 403);
    assert.match(res1.body.error.message, /cannot rename system-defined voucher type/i);

    // Try altering numbering on system voucher type (permitted!)
    const res2 = await request(app)
      .patch(`/api/companies/${companyAId}/voucher-types/${payment._id}`)
      .set('Authorization', `Bearer ${companyAdminToken}`)
      .send({
        prefix: 'PAY/',
        startingNumber: 1,
        widthOfNumericalPart: 5,
        prefillWithZero: true,
      });

    assert.equal(res2.status, 200);
    assert.equal(res2.body.data.voucherType.prefix, 'PAY/');
    assert.equal(res2.body.data.voucherType.prefillWithZero, true);

    // Try deleting Payment (must be rejected)
    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/voucher-types/${payment._id}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(delRes.status, 403);
    assert.match(delRes.body.error.message, /cannot delete system-defined voucher type/i);
  });

  test('9. Transaction Reference Protection: cannot delete voucher type referenced in transactions', async () => {
    // Create transaction referencing the custom voucher type
    const tx = await Transaction.create({
      company: companyAId,
      date: new Date(),
      type: 'sales',
      voucherType: customVoucherTypeId,
      status: 'posted',
      referenceNumber: 'INV/26-27/0201',
    });

    const res = await request(app)
      .delete(`/api/companies/${companyAId}/voucher-types/${customVoucherTypeId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /referenced by existing transactions/i);

    // Clean up transaction
    await Transaction.deleteOne({ _id: tx._id });
  });

  test('10. Safe Deletion: delete unreferenced custom voucher type', async () => {
    const res = await request(app)
      .delete(`/api/companies/${companyAId}/voucher-types/${customVoucherTypeId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const check = await VoucherType.findById(customVoucherTypeId);
    assert.equal(check, null);
  });

  test('11. Role Permission Enforcement: Viewer is read-only, Accountant cannot delete', async () => {
    // 1. Viewer cannot create
    const viewCreate = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ name: 'Viewer Attempt', category: 'Payment' });
    assert.equal(viewCreate.status, 403);

    // 2. Accountant can create
    const acctCreate = await request(app)
      .post(`/api/companies/${companyAId}/voucher-types`)
      .set('Authorization', `Bearer ${accountantToken}`)
      .send({ name: 'Accountant Petty Cash', category: 'Payment' });
    assert.equal(acctCreate.status, 201);
    const acctTypeId = acctCreate.body.data.voucherType._id;

    // 3. Accountant CANNOT delete
    const acctDel = await request(app)
      .delete(`/api/companies/${companyAId}/voucher-types/${acctTypeId}`)
      .set('Authorization', `Bearer ${accountantToken}`);
    assert.equal(acctDel.status, 403);

    // 4. Company Admin CAN delete
    const adminDel = await request(app)
      .delete(`/api/companies/${companyAId}/voucher-types/${acctTypeId}`)
      .set('Authorization', `Bearer ${companyAdminToken}`);
    assert.equal(adminDel.status, 200);
  });

  after(async () => {
    if (companyAId) await Company.findByIdAndDelete(companyAId);
    if (companyBId) await Company.findByIdAndDelete(companyBId);
    await disconnectDB();
  });
});

