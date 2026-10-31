import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import { generateToken } from '../src/utils/token.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Phase 2: Accounts Master Module Tests', () => {
  let superAdminToken;
  let companyId;
  let testBranchId;
  let debtorsGroupId;
  let creditorsGroupId;
  let bankGroupId;
  let createdAccountId;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    // Ensure super admin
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

    // Create a fresh test company
    const compRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Accounts Master Test Co ${Date.now()}`,
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyId = compRes.body.data.company._id;

    // Create a test branch
    const branchDoc = await Branch.create({
      company: companyId,
      name: 'North Regional Branch',
      code: 'NRB-01',
      city: 'Delhi',
      state: 'Delhi',
    });
    testBranchId = branchDoc._id.toString();

    // Trigger predefined groups and ledgers seeding
    await request(app)
      .get(`/api/companies/${companyId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    await request(app)
      .get(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Lookup Sundry Debtors and Creditors groups
    const [debtors, creditors, bank] = await Promise.all([
      AccountingGroup.findOne({ company: companyId, name: 'Sundry Debtors' }),
      AccountingGroup.findOne({ company: companyId, name: 'Sundry Creditors' }),
      AccountingGroup.findOne({ company: companyId, name: 'Bank Accounts' }),
    ]);

    debtorsGroupId = debtors._id.toString();
    creditorsGroupId = creditors._id.toString();
    bankGroupId = bank._id.toString();
  });

  after(async () => {
    if (companyId) {
      await Ledger.deleteMany({ company: companyId });
      await AccountingGroup.deleteMany({ company: companyId });
      await Branch.deleteMany({ company: companyId });
      await Company.findByIdAndDelete(companyId);
    }
  });

  test('1. Sequential Code Generation for different Account Types', async () => {
    const resCust = await request(app)
      .get(`/api/companies/${companyId}/ledgers/next-code?accountType=Customer`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resCust.status, 200);
    assert.match(resCust.body.data.nextCode, /^CUST-\d{3}$/);

    const resVend = await request(app)
      .get(`/api/companies/${companyId}/ledgers/next-code?accountType=Vendor`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resVend.status, 200);
    assert.match(resVend.body.data.nextCode, /^VEND-\d{3}$/);

    const resBank = await request(app)
      .get(`/api/companies/${companyId}/ledgers/next-code?accountType=Bank`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resBank.status, 200);
    assert.match(resBank.body.data.nextCode, /^BANK-\d{3}$/);
  });

  test('2. Create Account with Full 6-Tab Details (Featzsoft Model)', async () => {
    const payload = {
      name: 'Acme Technologies Pvt Ltd',
      alias: 'ACME',
      accountType: 'Customer',
      group: debtorsGroupId,
      branch: testBranchId,
      openingBalance: 45000,
      openingBalanceType: 'Dr',
      maintainBalancesBillByBill: true,
      creditLimit: 250000,
      defaultCreditPeriod: 45,
      paymentTerms: 'Net 45 Days',
      costCentresApplicable: true,
      description: 'Key enterprise client for software services',
      groupMapping: {
        creditGroup: debtorsGroupId,
        debitGroup: debtorsGroupId,
      },
      mailingDetails: {
        name: 'Acme Technologies Pvt Ltd',
        contactPerson: 'Vikram Mehta',
        mobile: '9876543210',
        alternateNumber: '9876500000',
        email: 'vikram@acme.com',
        website: 'https://acme.com',
        address: '402 Cyber City, Tech Park',
        addressLine2: 'Phase 2, Hinjewadi',
        city: 'Pune',
        state: 'Maharashtra',
        pincode: '411057',
        country: 'India',
      },
      taxDetails: {
        legalName: 'Acme Technologies Private Limited',
        tradeName: 'Acme Tech',
        gstRegistrationType: 'Regular',
        gstin: '27AABCA1234F1Z5',
        panNumber: 'AABCA1234F',
        isTdsApplicable: true,
        tdsSection: '194J',
      },
      bankingDetails: {
        bankName: 'HDFC Bank',
        accountHolderName: 'Acme Technologies Private Limited',
        accountNumber: '50200098765432',
        ifscCode: 'HDFC0000123',
        branchName: 'Hinjewadi',
        bsrCode: '0210001',
        bankAccountType: 'Current',
        enableChequePrinting: true,
        chequeBookName: 'Chq Book #1',
        chequeFrom: '000101',
        chequeTo: '000150',
      },
    };

    const res = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send(payload);

    assert.equal(res.status, 201);
    assert.equal(res.body.data.ledger.name, 'Acme Technologies Pvt Ltd');
    assert.equal(res.body.data.ledger.accountType, 'Customer');
    assert.equal(res.body.data.ledger.code, 'CUST-001');
    assert.equal(res.body.data.ledger.branch._id.toString(), testBranchId);
    assert.equal(res.body.data.ledger.mailingDetails.contactPerson, 'Vikram Mehta');
    assert.equal(res.body.data.ledger.taxDetails.gstin, '27AABCA1234F1Z5');
    assert.equal(res.body.data.ledger.bankingDetails.bankAccountType, 'Current');

    createdAccountId = res.body.data.ledger._id;
  });

  test('3. Duplicate Account Name is Rejected', async () => {
    const res = await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Acme Technologies Pvt Ltd',
        group: debtorsGroupId,
        accountType: 'Customer',
      });

    assert.equal(res.status, 400);
    assert.equal(res.body.error?.code, 'DUPLICATE_LEDGER_NAME');
  });

  test('4. List Accounts with Type and Branch Filtering', async () => {
    // Also create a Vendor account
    await request(app)
      .post(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Apex Raw Materials Ltd',
        accountType: 'Vendor',
        group: creditorsGroupId,
        openingBalance: 20000,
        openingBalanceType: 'Cr',
      });

    // Filter by Customer
    const resCust = await request(app)
      .get(`/api/companies/${companyId}/ledgers?accountType=Customer`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resCust.status, 200);
    assert.ok(resCust.body.data.ledgers.every((l) => l.accountType === 'Customer'));
    assert.equal(resCust.body.data.ledgers.length, 1);

    // Filter by Branch
    const resBranch = await request(app)
      .get(`/api/companies/${companyId}/ledgers?branch=${testBranchId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(resBranch.status, 200);
    assert.equal(resBranch.body.data.ledgers.length, 1);
    assert.equal(resBranch.body.data.ledgers[0].name, 'Acme Technologies Pvt Ltd');
  });

  test('5. KPI Statistics accurately track Customer and Vendor Accounts', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/ledgers/stats`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const { stats } = res.body.data;
    assert.equal(stats.customerCount, 1);
    assert.equal(stats.vendorCount, 1);
    assert.ok(stats.total >= 4); // Cash, P&L + 2 custom accounts
    assert.ok(stats.active >= 4);
  });

  test('6. Read Account by ID with Populated Lineage and Featzsoft Group Mapping', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/ledgers/${createdAccountId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const { ledger } = res.body.data;
    assert.equal(ledger._id, createdAccountId);
    assert.equal(ledger.name, 'Acme Technologies Pvt Ltd');
    assert.equal(ledger.branch.name, 'North Regional Branch');
    assert.equal(ledger.groupMapping.creditGroup.name, 'Sundry Debtors');
  });

  test('7. Update Account (Alteration) preserves integrity and updates fields', async () => {
    const res = await request(app)
      .patch(`/api/companies/${companyId}/ledgers/${createdAccountId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        creditLimit: 300000,
        paymentTerms: 'Net 60 Days',
        mailingDetails: {
          contactPerson: 'Vikram S. Mehta',
          mobile: '9876543210',
          email: 'vikram.mehta@acme.com',
          city: 'Pune',
          state: 'Maharashtra',
        },
      });

    assert.equal(res.status, 200);
    const { ledger } = res.body.data;
    assert.equal(ledger.creditLimit, 300000);
    assert.equal(ledger.paymentTerms, 'Net 60 Days');
    assert.equal(ledger.mailingDetails.contactPerson, 'Vikram S. Mehta');
    assert.equal(ledger.mailingDetails.email, 'vikram.mehta@acme.com');
  });

  test('8. System Accounts (Cash, P&L) cannot be renamed', async () => {
    const cashLedger = await Ledger.findOne({ company: companyId, name: 'Cash' });
    assert.ok(cashLedger, 'Cash ledger must exist');

    const res = await request(app)
      .patch(`/api/companies/${companyId}/ledgers/${cashLedger._id}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'My Petty Cash',
      });

    assert.equal(res.status, 403);
    assert.equal(res.body.error?.code, 'CANNOT_RENAME_SYSTEM_LEDGER');
  });

  test('9. Delete Custom Account safely', async () => {
    const res = await request(app)
      .delete(`/api/companies/${companyId}/ledgers/${createdAccountId}`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);

    const check = await Ledger.findById(createdAccountId);
    assert.equal(check, null);
  });
});
