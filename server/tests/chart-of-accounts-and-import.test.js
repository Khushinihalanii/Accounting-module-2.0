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

describe('Chart of Accounts & Ledger Enhancement Tests', () => {
  let superAdminToken;
  let companyAId;
  let companyBId;
  let bankAccountsGroupId;
  let sundryDebtorsGroupId;
  let sundryCreditorsGroupId;
  let dutiesTaxesGroupId;
  let directExpensesGroupId;
  let fixedAssetsGroupId;
  let indirectExpensesGroupId;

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
        name: 'COA Test Enterprise Alpha',
        country: 'India',
        state: 'Maharashtra',
        city: 'Mumbai',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyAId = compARes.body.data.company._id;

    // Create Company B for multi-company isolation checks
    const compBRes = await request(app)
      .post('/api/companies')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'COA Test Enterprise Beta',
        country: 'India',
        state: 'Gujarat',
        city: 'Ahmedabad',
        financialYearFrom: '2026-04-01',
        booksBeginningFrom: '2026-04-01',
        currencyCode: 'INR',
        currencySymbol: '₹',
      });
    companyBId = compBRes.body.data.company._id;

    // Warm up seed groups for Company A
    await request(app)
      .get(`/api/companies/${companyAId}/accounting-groups`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    // Retrieve group IDs for testing
    const [bankGroup, debtorsGroup, creditorsGroup, taxGroup, expGroup, assetGroup, indirectGroup] = await Promise.all([
      AccountingGroup.findOne({ company: companyAId, name: 'Bank Accounts' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Sundry Debtors' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Sundry Creditors' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Duties & Taxes' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Direct Expenses' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Fixed Assets' }),
      AccountingGroup.findOne({ company: companyAId, name: 'Indirect Expenses' }),
    ]);

    bankAccountsGroupId = bankGroup._id;
    sundryDebtorsGroupId = debtorsGroup._id;
    sundryCreditorsGroupId = creditorsGroup._id;
    dutiesTaxesGroupId = taxGroup._id;
    directExpensesGroupId = expGroup._id;
    fixedAssetsGroupId = assetGroup._id;
    indirectExpensesGroupId = indirectGroup ? indirectGroup._id : expGroup._id;
  });

  after(async () => {
    await disconnectDB();
  });

  // 1. Chart of Accounts Tree Hierarchy Test
  test('1. Chart of Accounts: returns hierarchical tree with groups, nested ledgers, and rollups', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyAId}/ledgers/chart-of-accounts`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    assert.equal(res.body.success, true);
    assert.ok(res.body.data.roots.length >= 15, 'Must have at least 15 primary root groups');
    assert.ok(res.body.data.totalGroups >= 28, 'Must have 28 predefined accounting groups');
    assert.ok(res.body.data.totalLedgers >= 2, 'Must have at least Cash and P&L seeded');

    // Find Current Assets root and check that Bank Accounts and Cash-in-Hand are inside
    const currentAssetsRoot = res.body.data.roots.find((r) => r.name === 'Current Assets');
    assert.ok(currentAssetsRoot, 'Current Assets group must exist in roots');

    // Find Cash-in-Hand subgroup
    const cashInHandSubgroup = currentAssetsRoot.subgroups.find((s) => s.name === 'Cash-in-Hand');
    assert.ok(cashInHandSubgroup, 'Cash-in-Hand must be nested under Current Assets');

    // Cash ledger must be nested directly under Cash-in-Hand
    const cashLedger = cashInHandSubgroup.ledgers.find((l) => l.name === 'Cash');
    assert.ok(cashLedger, 'Cash ledger must be nested directly under Cash-in-Hand');
    assert.equal(cashLedger.isSystem, true);
    assert.equal(cashLedger.openingBalanceType, 'Dr');
  });

  // 2. Context-Sensitive Bank Ledger Test
  test('2. Bank Ledger: Create and Alter with supported banking and cheque configuration', async () => {
    const createRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'HDFC Corporate Current A/c',
        alias: 'HDFC Bank',
        code: 'HDFC-01',
        group: bankAccountsGroupId,
        openingBalance: 500000,
        openingBalanceType: 'Dr',
        bankingDetails: {
          accountHolderName: 'COA Test Enterprise Alpha',
          accountNumber: '50200098765432',
          ifscCode: 'HDFC0000123',
          bankName: 'HDFC Bank Ltd',
          branchName: 'Fort Branch, Mumbai',
          bsrCode: '0510123',
          enableChequePrinting: true,
          chequeBookName: 'Cheque Book 2026',
          chequeFrom: '000101',
          chequeTo: '000200',
        },
      });

    assert.equal(createRes.status, 201);
    const createdId = createRes.body.data.ledger._id;
    assert.equal(createRes.body.data.ledger.bankingDetails.accountNumber, '50200098765432');
    assert.equal(createRes.body.data.ledger.bankingDetails.ifscCode, 'HDFC0000123');
    assert.equal(createRes.body.data.ledger.bankingDetails.enableChequePrinting, true);

    // Alter Bank Ledger
    const alterRes = await request(app)
      .patch(`/api/companies/${companyAId}/ledgers/${createdId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        openingBalance: 650000,
        bankingDetails: {
          accountNumber: '50200098765432',
          ifscCode: 'HDFC0000123',
          bankName: 'HDFC Bank Ltd',
          branchName: 'Nariman Point Branch',
          enableChequePrinting: true,
        },
      });

    assert.equal(alterRes.status, 200);
    assert.equal(alterRes.body.data.ledger.openingBalance, 650000);
    assert.equal(alterRes.body.data.ledger.bankingDetails.branchName, 'Nariman Point Branch');
  });

  // 3. Context-Sensitive Party Ledgers Test (Sundry Debtors & Creditors)
  test('3. Party Ledgers: Create Customer & Supplier with contact, GSTIN, and Bill-wise credit controls', async () => {
    // Create Customer (Sundry Debtors)
    const customerRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Reliance Retail Ltd',
        group: sundryDebtorsGroupId,
        openingBalance: 150000,
        openingBalanceType: 'Dr',
        mailingDetails: {
          name: 'Reliance Retail Limited',
          contactPerson: 'Mukesh K',
          address: 'Reliance Corporate Park, Thane',
          state: 'Maharashtra',
          city: 'Navi Mumbai',
          pincode: '400701',
          mobile: '9820098200',
          email: 'accounts@relianceretail.com',
        },
        taxDetails: {
          panNumber: 'AAACR1234F',
          gstRegistrationType: 'Regular',
          gstin: '27AAACR1234F1Z1',
        },
        maintainBalancesBillByBill: true,
        defaultCreditPeriod: 45,
        creditLimit: 1000000,
      });

    assert.equal(customerRes.status, 201);
    assert.equal(customerRes.body.data.ledger.maintainBalancesBillByBill, true);
    assert.equal(customerRes.body.data.ledger.defaultCreditPeriod, 45);
    assert.equal(customerRes.body.data.ledger.taxDetails.gstin, '27AAACR1234F1Z1');
    assert.equal(customerRes.body.data.ledger.mailingDetails.contactPerson, 'Mukesh K');

    // Create Supplier (Sundry Creditors)
    const supplierRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Tata Steel Processing Ltd',
        group: sundryCreditorsGroupId,
        openingBalance: 280000,
        openingBalanceType: 'Cr',
        mailingDetails: {
          state: 'Jharkhand',
          city: 'Jamshedpur',
        },
        maintainBalancesBillByBill: true,
        defaultCreditPeriod: 30,
      });

    assert.equal(supplierRes.status, 201);
    assert.equal(supplierRes.body.data.ledger.openingBalanceType, 'Cr');
    assert.equal(supplierRes.body.data.ledger.defaultCreditPeriod, 30);
  });

  // 4. Context-Sensitive Tax Ledger Test (Duties & Taxes)
  test('4. Tax Ledger: Create and Alter with GST rate, component, and rounding configuration', async () => {
    const taxRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Output IGST 18%',
        group: dutiesTaxesGroupId,
        openingBalance: 0,
        openingBalanceType: 'Cr',
        taxDetails: {
          taxType: 'GST',
          taxSubtype: 'IGST',
          taxRate: 18.0,
          roundingMethod: 'Normal Rounding',
          roundingLimit: 1,
        },
      });

    assert.equal(taxRes.status, 201);
    assert.equal(taxRes.body.data.ledger.taxDetails.taxType, 'GST');
    assert.equal(taxRes.body.data.ledger.taxDetails.taxSubtype, 'IGST');
    assert.equal(taxRes.body.data.ledger.taxDetails.taxRate, 18.0);
    assert.equal(taxRes.body.data.ledger.taxDetails.roundingMethod, 'Normal Rounding');
  });

  // 5. Context-Sensitive Expense & Fixed Asset Ledgers
  test('5. Expense & Fixed Asset Ledgers: appropriate accounting settings without forced bank/party fields', async () => {
    // 5A. Ordinary Expense Ledger: Office Rent without forced HSN/SAC
    const rentRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent',
        group: indirectExpensesGroupId,
        openingBalance: 0,
        costCentresApplicable: false,
        hsnSacCode: '',
        taxDetails: {
          taxType: 'Not Applicable',
        },
      });

    assert.equal(rentRes.status, 201);
    assert.equal(rentRes.body.data.ledger.name, 'Office Rent');
    assert.equal(rentRes.body.data.ledger.hsnSacCode, '');
    assert.equal(rentRes.body.data.ledger.costCentresApplicable, false);

    // 5B. Duplicate Submission: Attempting to save Office Rent again must be rejected
    const duplicateRentRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Office Rent',
        group: indirectExpensesGroupId,
        openingBalance: 0,
      });

    assert.equal(duplicateRentRes.status, 400);

    // 5C. Confirm Office Rent exists EXACTLY ONCE in the database
    const matchingLedgers = await Ledger.find({ company: companyAId, name: 'Office Rent' });
    assert.equal(matchingLedgers.length, 1, 'Office Rent must exist exactly once');

    // 5D. Direct Expense Ledger with GST/HSN enabled
    const expRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Factory Electricity & Power',
        group: directExpensesGroupId,
        openingBalance: 0,
        costCentresApplicable: true,
        hsnSacCode: '998711',
      });

    assert.equal(expRes.status, 201);
    assert.equal(expRes.body.data.ledger.costCentresApplicable, true);
    assert.equal(expRes.body.data.ledger.hsnSacCode, '998711');

    // 5E. Fixed Asset Ledger
    const assetRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'CNC Milling Machine A1',
        group: fixedAssetsGroupId,
        openingBalance: 850000,
        openingBalanceType: 'Dr',
      });

    assert.equal(assetRes.status, 201);
    assert.equal(assetRes.body.data.ledger.openingBalance, 850000);
    assert.equal(assetRes.body.data.ledger.openingBalanceType, 'Dr');
  });

  // 6. Import Accounts: Preview and Validation
  test('6. Import Accounts: preview flags valid rows, unknown groups, duplicates, and conflicts', async () => {
    const rawRows = [
      // 1. Valid row
      {
        name: 'ICICI Bank Current A/c',
        group: 'Bank Accounts',
        openingBalance: 120000,
        openingBalanceType: 'Dr',
        bankName: 'ICICI Bank',
        accountNumber: '1122334455',
      },
      // 2. Unknown group -> must be flagged as ERROR
      {
        name: 'Mystery Vendor',
        group: 'NonExistentFakeGroupXYZ',
        openingBalance: 1000,
      },
      // 3. Duplicate row in file -> second row must be flagged as ERROR
      {
        name: 'ICICI Bank Current A/c',
        group: 'Bank Accounts',
        openingBalance: 50000,
      },
      // 4. Conflict with existing ledger in Company A ('HDFC Corporate Current A/c' created in test 2)
      {
        name: 'HDFC Corporate Current A/c',
        group: 'Bank Accounts',
        openingBalance: 999999,
      },
      // 5. Valid tax row
      {
        name: 'Input SGST 6%',
        group: 'Duties & Taxes',
        taxType: 'GST',
        taxRate: 6.0,
      },
    ];

    const previewRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers/import-preview`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ rows: rawRows });

    assert.equal(previewRes.status, 200);
    const data = previewRes.body.data;
    assert.equal(data.totalRows, 5);
    assert.equal(data.validCount, 2); // rows 1 and 5
    assert.equal(data.errorCount, 2); // row 2 (unknown group) and row 3 (duplicate in file)
    assert.equal(data.conflictCount, 1); // row 4 (conflict with existing ledger)

    // Check row 2 error explanation
    assert.ok(data.rows[1].errors.some((e) => e.includes('Unknown Accounting Group')));
    // Check row 3 duplicate explanation
    assert.ok(data.rows[2].errors.some((e) => e.includes('Duplicate ledger name')));
    // Check row 4 conflict flag
    assert.equal(data.rows[3].status, 'CONFLICT');
    assert.equal(data.rows[3].isConflict, true);
  });

  // 7. Import Accounts: Execute Import
  test('7. Import Accounts: executes batch creation with skip/update policies and company isolation', async () => {
    // Preview valid new rows
    const previewRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers/import-preview`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        rows: [
          { name: 'Axis Bank Operations A/c', group: 'Bank Accounts', openingBalance: 75000, openingBalanceType: 'Dr' },
          { name: 'Zenith Logistics Services', group: 'Sundry Creditors', openingBalance: 42000, openingBalanceType: 'Cr' },
        ],
      });

    assert.equal(previewRes.status, 200);
    const previewResult = previewRes.body.data;

    // Execute import into Company A
    const importRes = await request(app)
      .post(`/api/companies/${companyAId}/ledgers/import`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        previewResult,
        options: { conflictPolicy: 'skip', errorPolicy: 'import_valid' },
      });

    assert.equal(importRes.status, 200);
    assert.equal(importRes.body.data.createdCount, 2);

    // Verify imported ledgers exist in Company A
    const ledgerCheck = await Ledger.findOne({ company: companyAId, name: 'Axis Bank Operations A/c' });
    assert.ok(ledgerCheck, 'Axis Bank must exist in Company A');
    assert.equal(ledgerCheck.openingBalance, 75000);

    // Verify Company B did NOT receive Company A records
    const compBCheck = await Ledger.findOne({ company: companyBId, name: 'Axis Bank Operations A/c' });
    assert.equal(compBCheck, null, 'Company B must NOT contain Company A imported ledgers');
  });
});
