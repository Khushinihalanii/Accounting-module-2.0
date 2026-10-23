import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import User from '../src/models/User.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import Ledger from '../src/models/Ledger.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Ledger Management Module (Tally.ERP 9 Phase 2)', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let debtorsGroupId;
  let creditorsGroupId;
  let customLedgerId;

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

    // Create Company A
    const compARes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Ledger Test Company Alpha',
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyAId = compARes.body.data.company._id;

    // Create Company B for data isolation tests
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Ledger Test Company Beta',
        country: 'India',
        state: 'Delhi',
        city: 'New Delhi',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;

    // Find group IDs in Company A
    const debtorsGroup = await AccountingGroup.findOne({
      company: companyAId,
      name: 'Sundry Debtors',
    });
    const creditorsGroup = await AccountingGroup.findOne({
      company: companyAId,
      name: 'Sundry Creditors',
    });

    debtorsGroupId = debtorsGroup._id.toString();
    creditorsGroupId = creditorsGroup._id.toString();
  });

  after(async () => {
    try {
      await Ledger.deleteMany({ company: { $in: [companyAId, companyBId] } });
      await AccountingGroup.deleteMany({ company: { $in: [companyAId, companyBId] } });
      await Company.deleteMany({ _id: { $in: [companyAId, companyBId] } });
      await disconnectDB();
    } catch {
      // Ignored during teardown
    }
  });

  test('1. Predefined Ledgers Auto-Initialization: Cash and Profit & Loss A/c are seeded', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);

    const ledgers = res.body.data.ledgers;
    assert.ok(ledgers.length >= 2, 'At least 2 predefined ledgers must exist');

    const cash = ledgers.find((l) => l.name === 'Cash');
    assert.ok(cash, 'Cash ledger must exist');
    assert.equal(cash.isSystem, true, 'Cash must be system-defined');
    assert.equal(cash.openingBalanceType, 'Dr');

    const pl = ledgers.find((l) => l.name === 'Profit & Loss A/c');
    assert.ok(pl, 'Profit & Loss A/c must exist');
    assert.equal(pl.isSystem, true, 'Profit & Loss A/c must be system-defined');
    assert.equal(pl.openingBalanceType, 'Cr');
  });

  test('2. Custom Ledger Creation: create customer under Sundry Debtors with Dr balance and contact details', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Nexus Technologies Ltd',
        alias: 'Nexus Tech',
        code: 'CUST-001',
        group: debtorsGroupId,
        openingBalance: 45000,
        openingBalanceType: 'Dr',
        description: 'Key enterprise IT hardware customer',
        mailingDetails: {
          name: 'Nexus Technologies Private Limited',
          address: '402 Cyber Heights, Electronic City',
          country: 'India',
          state: 'Karnataka',
          city: 'Bengaluru',
          pincode: '560100',
        },
        taxDetails: {
          panNumber: 'ABCDE1234F',
          gstin: '29ABCDE1234F1Z5',
          gstRegistrationType: 'Regular',
        },
        bankingDetails: {
          accountNumber: '987654321012',
          ifscCode: 'HDFC0001234',
          bankName: 'HDFC Bank',
          branchName: 'Koramangala',
        },
        maintainBalancesBillByBill: true,
        defaultCreditPeriod: 30,
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.ledger.name, 'Nexus Technologies Ltd');
    assert.equal(res.body.data.ledger.openingBalance, 45000);
    assert.equal(res.body.data.ledger.openingBalanceType, 'Dr');
    assert.equal(res.body.data.ledger.maintainBalancesBillByBill, true);
    assert.equal(res.body.data.ledger.defaultCreditPeriod, 30);
    assert.equal(res.body.data.ledger.taxDetails.gstin, '29ABCDE1234F1Z5');

    customLedgerId = res.body.data.ledger._id;
  });

  test('3. Validation: reject duplicate ledger name in the same company', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'nexus technologies ltd', // case-insensitive duplicate
        group: debtorsGroupId,
        openingBalance: 1000,
        openingBalanceType: 'Dr',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'DUPLICATE_LEDGER_NAME');
  });

  test('4. Validation: reject invalid or foreign company group assignment', async () => {
    // Look up group in Company B
    const compBGroup = await AccountingGroup.findOne({
      company: companyBId,
      name: 'Sundry Debtors',
    });

    const res = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Cross Company Ledger',
        group: compBGroup._id.toString(), // belongs to Company B!
        openingBalance: 500,
        openingBalanceType: 'Dr',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.success, false);
    assert.equal(res.body.error.code, 'GROUP_NOT_FOUND_FOR_COMPANY');
  });

  test('5. Protection: system-defined ledgers (Cash, P&L) cannot be deleted or renamed', async () => {
    const listRes = await request(app)
      .get(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    const cash = listRes.body.data.ledgers.find((l) => l.name === 'Cash');

    // Attempt delete
    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${cash._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 403);
    assert.equal(delRes.body.success, false);
    assert.equal(delRes.body.error.code, 'SYSTEM_LEDGER_PROTECTED');

    // Attempt rename
    const renameRes = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${cash._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ name: 'Petty Cash Account' });

    assert.equal(renameRes.status, 403);
    assert.equal(renameRes.body.success, false);
    assert.equal(renameRes.body.error.code, 'CANNOT_RENAME_SYSTEM_LEDGER');
  });

  test('6. Ledger Alteration: alter opening balance and contact details', async () => {
    const res = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${customLedgerId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        openingBalance: 62000,
        alias: 'Nexus Tech Global',
        defaultCreditPeriod: 45,
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.ledger.openingBalance, 62000);
    assert.equal(res.body.data.ledger.alias, 'Nexus Tech Global');
    assert.equal(res.body.data.ledger.defaultCreditPeriod, 45);

    // Verify persistence directly from DB
    const persisted = await Ledger.findById(customLedgerId);
    assert.equal(persisted.openingBalance, 62000);
    assert.equal(persisted.alias, 'Nexus Tech Global');
  });

  test('7. Safe Deletion: delete custom ledger without transaction dependencies', async () => {
    // Create temporary ledger
    const tempRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Temporary Supplier',
        group: creditorsGroupId,
        openingBalance: 12000,
        openingBalanceType: 'Cr',
      });

    assert.equal(tempRes.status, 201);
    const tempId = tempRes.body.data.ledger._id;

    // Delete it
    const delRes = await request(app)
      .delete(`/api/companies/${companyAId}/ledgers/${tempId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.success, true);

    const check = await Ledger.findById(tempId);
    assert.equal(check, null, 'Deleted ledger must no longer exist in MongoDB');
  });

  test('8. Multi-Company Data Isolation: Company B does not see Company A custom ledgers', async () => {
    // Check Company B's ledger list
    const resB = await request(app)
      .get(`/api/companies/${companyBId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resB.status, 200);
    const namesInB = resB.body.data.ledgers.map((l) => l.name);

    assert.ok(!namesInB.includes('Nexus Technologies Ltd'), 'Company B must not contain Company A custom ledger');
    assert.ok(namesInB.includes('Cash'), 'Company B has its own Cash ledger');
    assert.ok(namesInB.includes('Profit & Loss A/c'), 'Company B has its own P&L ledger');
  });
});
