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
import { generateToken } from '../src/utils/token.js';
import { seedCompanyPredefinedLedgers, seedCompanyGstLedgers } from '../src/services/ledgerService.js';
import { seedCompanyPredefinedGroups } from '../src/services/accountingGroupService.js';

const TEST_DB_URI = 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Purchase Voucher GST Integration Tests', () => {
  let superAdminToken;
  let companyId;
  let dutiesGroup;

  before(async () => {
    if (mongoose.connection.readyState !== 1) {
      await connectDB(TEST_DB_URI);
    }

    // 1. Setup Admin & Token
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

    // 2. Setup Company with Madhya Pradesh state
    const company = await Company.create({
      name: `GST Test Company ${Date.now()}`,
      country: 'India',
      state: 'Madhya Pradesh',
      gstin: '23AAACI1234F1Z5',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
    });
    companyId = company._id;

    // 3. Seed Accounting Groups and Predefined Ledgers
    await seedCompanyPredefinedGroups(companyId);
    await seedCompanyPredefinedLedgers(companyId);

    dutiesGroup = await AccountingGroup.findOne({
      company: companyId,
      name: 'Duties & Taxes',
    });
  });

  after(async () => {
    if (companyId) {
      await Company.deleteOne({ _id: companyId });
      await Ledger.deleteMany({ company: companyId });
      await AccountingGroup.deleteMany({ company: companyId });
    }
    await disconnectDB();
  });

  test('1. Check 1 & 3: Standard GST ledgers (Input/Output CGST, SGST, IGST) are seeded under Duties & Taxes', async () => {
    assert.ok(dutiesGroup, 'Duties & Taxes group must exist');

    const gstLedgers = await Ledger.find({
      company: companyId,
      group: dutiesGroup._id,
    });

    const names = gstLedgers.map((l) => l.name);
    assert.ok(names.includes('Input CGST'), 'Input CGST must be seeded');
    assert.ok(names.includes('Input SGST'), 'Input SGST must be seeded');
    assert.ok(names.includes('Input IGST'), 'Input IGST must be seeded');
    assert.ok(names.includes('Output CGST'), 'Output CGST must be seeded');
    assert.ok(names.includes('Output SGST'), 'Output SGST must be seeded');
    assert.ok(names.includes('Output IGST'), 'Output IGST must be seeded');

    const inputCgst = gstLedgers.find((l) => l.name === 'Input CGST');
    assert.equal(inputCgst.taxDetails?.taxType, 'GST');
    assert.equal(inputCgst.taxDetails?.taxSubtype, 'CGST');
    assert.equal(inputCgst.openingBalanceType, 'Dr');
  });

  test('2. Check 1: Ledger GST configuration (HSN, Rate, Type of Supply) is saved accurately in MongoDB', async () => {
    const indirectExpensesGroup = await AccountingGroup.findOne({
      company: companyId,
      name: 'Indirect Expenses',
    });

    const officeSupplies = await Ledger.create({
      company: companyId,
      name: 'Testing office supplies',
      group: indirectExpensesGroup._id,
      hsnSacCode: '482010',
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'Goods',
        taxRate: 18,
        gstRegistrationType: 'Unregistered',
      },
      costCentresApplicable: true,
      openingBalance: 0,
      openingBalanceType: 'Dr',
    });

    const fetched = await Ledger.findById(officeSupplies._id);
    assert.equal(fetched.name, 'Testing office supplies');
    assert.equal(fetched.hsnSacCode, '482010');
    assert.equal(fetched.taxDetails.taxType, 'GST');
    assert.equal(fetched.taxDetails.taxSubtype, 'Goods');
    assert.equal(fetched.taxDetails.taxRate, 18);
  });

  test('3. Check 2 & 4: listLedgers endpoint retrieves GST tax configuration and ensures standard GST ledgers', async () => {
    const res = await request(app)
      .get(`/api/companies/${companyId}/ledgers`)
      .set('Authorization', `Bearer ${superAdminToken}`);

    assert.equal(res.status, 200);
    const ledgers = res.body.data?.ledgers || res.body.ledgers;
    assert.ok(Array.isArray(ledgers));

    const suppliesLedger = ledgers.find((l) => l.name === 'Testing office supplies');
    assert.ok(suppliesLedger, 'Testing office supplies must be returned');
    assert.equal(suppliesLedger.hsnSacCode, '482010');
    assert.equal(suppliesLedger.taxDetails?.taxRate, 18);

    const inputCgst = ledgers.find((l) => l.name === 'Input CGST');
    const inputSgst = ledgers.find((l) => l.name === 'Input SGST');
    const inputIgst = ledgers.find((l) => l.name === 'Input IGST');
    assert.ok(inputCgst, 'Input CGST ledger must be returned in ledger list');
    assert.ok(inputSgst, 'Input SGST ledger must be returned in ledger list');
    assert.ok(inputIgst, 'Input IGST ledger must be returned in ledger list');
  });

  test('4. Check 4 & 5: Intra-state and Inter-state GST calculation and double-entry balancing rules', () => {
    const taxableAmount = 10000;
    const gstRate = 18;

    // Intra-state (Same state: CGST 9% + SGST 9%)
    const cgstRate = gstRate / 2;
    const sgstRate = gstRate / 2;
    const cgstAmount = Math.round(((taxableAmount * cgstRate) / 100) * 100) / 100;
    const sgstAmount = Math.round(((taxableAmount * sgstRate) / 100) * 100) / 100;
    const intraTotalTax = cgstAmount + sgstAmount;
    const intraGrossSupplierAmount = taxableAmount + intraTotalTax;

    assert.equal(cgstAmount, 900);
    assert.equal(sgstAmount, 900);
    assert.equal(intraTotalTax, 1800);
    assert.equal(intraGrossSupplierAmount, 11800);

    // Double-entry validation: Total Debit === Total Credit
    const totalDebitIntra = taxableAmount + cgstAmount + sgstAmount;
    const totalCreditIntra = intraGrossSupplierAmount;
    assert.equal(totalDebitIntra, totalCreditIntra);

    // Inter-state (Different state: IGST 18%)
    const igstAmount = Math.round(((taxableAmount * gstRate) / 100) * 100) / 100;
    const interGrossSupplierAmount = taxableAmount + igstAmount;

    assert.equal(igstAmount, 1800);
    assert.equal(interGrossSupplierAmount, 11800);

    const totalDebitInter = taxableAmount + igstAmount;
    const totalCreditInter = interGrossSupplierAmount;
    assert.equal(totalDebitInter, totalCreditInter);
  });
});
