import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import request from 'supertest';
import mongoose from 'mongoose';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../.env') });

import app from '../src/app.js';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { generateToken } from '../src/utils/token.js';
import { ensureCompanyAdminRole } from '../src/services/bootstrapService.js';
import User from '../src/models/User.js';
import Role from '../src/models/Role.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import GstConfiguration from '../src/models/GstConfiguration.js';
import MasterSequence from '../src/models/MasterSequence.js';
import { seedCompanyPredefinedLedgers } from '../src/services/ledgerService.js';
import {
  extractLedgersFromResponse,
  extractGstConfigsFromResponse,
  filterEligibleGstLedgers,
  getGstLedgersForSlot,
  autoMapGstLedgers,
} from '../../client/src/utils/gstLedgerMapping.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('GST Configuration Input/Output Ledger Dropdowns E2E API Flow', () => {
  let authToken;
  let testCompanyId;
  let testBranchId;
  let testUserId;
  let testRoleId;

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await connectDB(TEST_DB_URI);
    }

    const uniqueCode = `GTT-${Date.now()}`;
    const company = await Company.create({
      name: `GST Ledger Flow Test ${uniqueCode}`,
      code: uniqueCode,
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currency: 'INR',
      status: 'active',
    });
    testCompanyId = company._id;

    const compAdminRole = await ensureCompanyAdminRole(company._id, company.name);
    testRoleId = compAdminRole._id;
    const adminUser = await User.create({
      name: 'GST Config Test Admin',
      email: `gst_cfg_admin_${Date.now()}@fids.local`,
      passwordHash: 'hashed_dummy_pw_12345',
      roles: [compAdminRole._id],
      assignedCompanies: [company._id],
      status: 'active',
      allBranchesAccess: true,
    });
    testUserId = adminUser._id;
    authToken = generateToken(adminUser);

    const branch = await Branch.create({
      company: testCompanyId,
      name: 'Main GST Branch',
      code: 'BR-GST-01',
      status: 'active',
    });
    testBranchId = branch._id;

    // Seed standard company groups + Duties & Taxes GST ledgers first (matching normal company setup)
    await seedCompanyPredefinedLedgers(testCompanyId);

    // Seed an unrelated Purchase Accounts ledger with GST Goods metadata (mirroring poultry feed ACC-010)
    const purchaseGroup = await AccountingGroup.findOne({
      company: testCompanyId,
      name: 'Purchase Accounts',
    });
    await Ledger.create({
      company: testCompanyId,
      name: 'poultry feed',
      code: 'ACC-010',
      accountType: 'General Ledger',
      group: purchaseGroup._id,
      openingBalanceType: 'Dr',
      isActive: true,
      taxDetails: {
        taxType: 'GST',
        taxSubtype: 'Goods',
        taxRate: 5,
      },
    });
  });

  after(async () => {
    if (testCompanyId) {
      await GstConfiguration.deleteMany({ companyId: testCompanyId });
      await Ledger.deleteMany({ company: testCompanyId });
      await AccountingGroup.deleteMany({ company: testCompanyId });
      await Branch.deleteMany({ company: testCompanyId });
      await MasterSequence.deleteMany({ companyId: testCompanyId });
      await Company.deleteOne({ _id: testCompanyId });
    }
    if (testUserId) await User.deleteOne({ _id: testUserId });
    if (testRoleId) await Role.deleteOne({ _id: testRoleId });
    await disconnectDB();
  });

  test('loads all 6 active Duties & Taxes GST ledgers, maps them, saves config, and retains mappings on reopen', async () => {
    // 1. Fetch ledgers via actual endpoint with X-Company-Id and X-Branch-Id headers
    const ledgerRes = await request(app)
      .get(`/api/companies/${testCompanyId}/ledgers?limit=1000`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('X-Company-Id', String(testCompanyId))
      .set('X-Branch-Id', String(testBranchId));

    assert.equal(ledgerRes.status, 200);
    assert.equal(ledgerRes.body.success, true);

    // Simulate apiRequest unwrapping `data.data`
    const apiRequestLedgers = ledgerRes.body.data;
    const loadedLedgers = extractLedgersFromResponse(apiRequestLedgers);
    const eligible = filterEligibleGstLedgers(loadedLedgers, { branchId: String(testBranchId) });

    assert.equal(eligible.length, 6);
    const names = eligible.map((l) => l.name);
    assert.ok(!names.includes('poultry feed'), 'Purchase Accounts ledger must be excluded from GST dropdowns');
    for (const requiredName of [
      'Input CGST',
      'Input SGST',
      'Input IGST',
      'Output CGST',
      'Output SGST',
      'Output IGST',
    ]) {
      assert.ok(names.includes(requiredName), `Missing expected GST ledger: ${requiredName}`);
    }

    assert.deepEqual(
      getGstLedgersForSlot(eligible, 'inputCgstLedgerId').map((l) => l.name),
      ['Input CGST']
    );
    assert.deepEqual(
      getGstLedgersForSlot(eligible, 'inputSgstLedgerId').map((l) => l.name),
      ['Input SGST']
    );
    assert.deepEqual(
      getGstLedgersForSlot(eligible, 'inputIgstLedgerId').map((l) => l.name),
      ['Input IGST']
    );
    assert.deepEqual(
      getGstLedgersForSlot(eligible, 'outputCgstLedgerId').map((l) => l.name),
      ['Output CGST']
    );
    assert.deepEqual(
      getGstLedgersForSlot(eligible, 'outputSgstLedgerId').map((l) => l.name),
      ['Output SGST']
    );
    assert.deepEqual(
      getGstLedgersForSlot(eligible, 'outputIgstLedgerId').map((l) => l.name),
      ['Output IGST']
    );

    // 2. Auto-map all 6 GST slots
    const mapped = autoMapGstLedgers(eligible, {});
    assert.ok(mapped.outputCgstLedgerId);
    assert.ok(mapped.outputSgstLedgerId);
    assert.ok(mapped.outputIgstLedgerId);
    assert.ok(mapped.inputCgstLedgerId);
    assert.ok(mapped.inputSgstLedgerId);
    assert.ok(mapped.inputIgstLedgerId);

    // 3. Create GST configuration with all 6 selected ledger IDs
    const createRes = await request(app)
      .post(`/api/companies/${testCompanyId}/gst-configurations`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('X-Company-Id', String(testCompanyId))
      .set('X-Branch-Id', String(testBranchId))
      .send({
        taxName: 'GST 18%',
        taxType: 'GST',
        gstRate: 18,
        cgstRate: 9,
        sgstRate: 9,
        igstRate: 18,
        cessRate: 0,
        applicableFor: 'Both',
        status: 'Active',
        ...mapped,
      });

    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.success, true);
    const created = createRes.body.data;
    assert.equal(created.outputCgstLedgerId?.name, 'Output CGST');
    assert.equal(created.outputSgstLedgerId?.name, 'Output SGST');
    assert.equal(created.outputIgstLedgerId?.name, 'Output IGST');
    assert.equal(created.inputCgstLedgerId?.name, 'Input CGST');
    assert.equal(created.inputSgstLedgerId?.name, 'Input SGST');
    assert.equal(created.inputIgstLedgerId?.name, 'Input IGST');

    // 4. Re-fetch list and verify unwrapped response preserves stats + all 6 populated ledgers
    const listRes = await request(app)
      .get(`/api/companies/${testCompanyId}/gst-configurations?limit=100`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('X-Company-Id', String(testCompanyId));

    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.success, true);
    const unwrappedListBody = listRes.body.data;
    const listedConfigs = extractGstConfigsFromResponse(unwrappedListBody);
    assert.equal(listedConfigs.length, 1);
    assert.equal(unwrappedListBody.stats?.total, 1);

    const savedCfg = listedConfigs[0];
    assert.equal(String(savedCfg.outputCgstLedgerId?._id), mapped.outputCgstLedgerId);
    assert.equal(String(savedCfg.outputSgstLedgerId?._id), mapped.outputSgstLedgerId);
    assert.equal(String(savedCfg.outputIgstLedgerId?._id), mapped.outputIgstLedgerId);
    assert.equal(String(savedCfg.inputCgstLedgerId?._id), mapped.inputCgstLedgerId);
    assert.equal(String(savedCfg.inputSgstLedgerId?._id), mapped.inputSgstLedgerId);
    assert.equal(String(savedCfg.inputIgstLedgerId?._id), mapped.inputIgstLedgerId);

    // 5. Update and verify persisted edit retains all 6 mappings
    const updateRes = await request(app)
      .put(`/api/companies/${testCompanyId}/gst-configurations/${savedCfg._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .set('X-Company-Id', String(testCompanyId))
      .send({
        taxName: 'GST 18% Updated',
        ...mapped,
      });

    assert.equal(updateRes.status, 200);
    assert.equal(String(updateRes.body.data.inputCgstLedgerId?._id), mapped.inputCgstLedgerId);
    assert.equal(String(updateRes.body.data.outputIgstLedgerId?._id), mapped.outputIgstLedgerId);
  });
});
