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
import { ensureDefaultRoles } from '../src/services/bootstrapService.js';
import User from '../src/models/User.js';
import ServiceChargeOther from '../src/models/ServiceChargeOther.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import {
  STANDARD_SERVICE_TYPES,
  getNextServiceCode,
  ensureDefaultExpenseLedger,
  seedCompanyDefaultServiceCharges,
  calculateServiceChargeStats,
  listServiceCharges,
} from '../src/services/serviceChargeOtherService.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Service Charges – Others Master Tests', () => {
  let authToken;
  let testCompanyId;
  let testBranchId;
  let testExpenseLedgerId;
  let testVendorLedgerId;
  let testTdsLedgerId;
  let testTdsConfigId;

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await connectDB(TEST_DB_URI);
    }

    await ensureDefaultRoles();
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
    authToken = generateToken(superAdmin);

    // Clean test collections
    await ServiceChargeOther.deleteMany({});
    await Company.deleteMany({ name: 'Service Charge Test Enterprise' });

    // Create test company
    const comp = await Company.create({
      name: 'Service Charge Test Enterprise',
      code: 'SCTE-01',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currency: 'INR',
      status: 'active',
    });
    testCompanyId = comp._id;

    // Create a branch
    const branch = await Branch.create({
      company: testCompanyId,
      name: 'Jamani Breeder',
      code: '4002',
      status: 'active',
    });
    testBranchId = branch._id;

    // Create accounting groups
    const expenseGroup = await AccountingGroup.create({
      company: testCompanyId,
      name: 'Indirect Expenses',
      nature: 'Expenses',
      isPrimary: true,
      status: 'active',
    });

    const liabilityGroup = await AccountingGroup.create({
      company: testCompanyId,
      name: 'Duties & Taxes',
      nature: 'Liabilities',
      isPrimary: false,
      status: 'active',
    });

    // Create Ledgers
    const expLedger = await Ledger.create({
      company: testCompanyId,
      name: 'Maintenance & Service Expenses',
      code: 'EXP-MAIN-01',
      accountType: 'General Ledger',
      group: expenseGroup._id,
      status: 'active',
    });
    testExpenseLedgerId = expLedger._id;

    const vendorLedger = await Ledger.create({
      company: testCompanyId,
      name: 'Precision Facility Services Ltd',
      code: 'VEND-001',
      accountType: 'Vendor',
      group: liabilityGroup._id,
      status: 'active',
    });
    testVendorLedgerId = vendorLedger._id;

    const tdsLedger = await Ledger.create({
      company: testCompanyId,
      name: 'TDS Payable 194C',
      code: 'TDS-194C',
      accountType: 'General Ledger',
      group: liabilityGroup._id,
      status: 'active',
    });
    testTdsLedgerId = tdsLedger._id;

    // Create a TDS Configuration rule
    const tdsRule = await TdsConfiguration.create({
      company: testCompanyId,
      documentNumber: 'TDS-DOC-9901',
      documentDate: new Date('2026-04-01'),
      ruleName: 'TDS on Contractor Payment (194C)',
      tdsAccount: testTdsLedgerId,
      tdsPayableLedger: testTdsLedgerId,
      tdsNature: '194C - Payment to Contractors',
      transactionType: 'Contract',
      applicableTo: 'Vendor',
      tdsPercentage: 2,
      effectiveFrom: new Date('2026-04-01'),
      effectiveTo: new Date('2027-03-31'),
      thresholdAmount: 100000,
      thresholdType: 'Single Transaction',
      status: 'active',
    });
    testTdsConfigId = tdsRule._id;
  });

  after(async () => {
    await ServiceChargeOther.deleteMany({ company: testCompanyId });
    await TdsConfiguration.deleteMany({ company: testCompanyId });
    await Ledger.deleteMany({ company: testCompanyId });
    await AccountingGroup.deleteMany({ company: testCompanyId });
    await Branch.deleteMany({ company: testCompanyId });
    await Company.deleteOne({ _id: testCompanyId });
    await disconnectDB();
  });

  test('1. Sequential Service Code Generation', async () => {
    const code1 = await getNextServiceCode(testCompanyId);
    assert.match(code1, /^SCO-\d{4}$/);
    assert.equal(code1, 'SCO-0001');

    await ServiceChargeOther.create({
      company: testCompanyId,
      serviceCode: code1,
      serviceName: 'Facility Maintenance',
      serviceType: 'MAINTENANCE SERVICES',
      serviceTypeCode: 'MSC',
      expenseAccount: testExpenseLedgerId,
      status: 'active',
    });

    const code2 = await getNextServiceCode(testCompanyId);
    assert.equal(code2, 'SCO-0002');
  });

  test('2. Seed Company Default Service Charges', async () => {
    // Delete existing to test fresh seeding
    await ServiceChargeOther.deleteMany({ company: testCompanyId });

    const seeded = await seedCompanyDefaultServiceCharges(testCompanyId);
    assert.ok(seeded.length >= 1, 'Should seed at least 1 default service charge');
    assert.equal(seeded[0].serviceTypeCode, 'MSC');
    assert.equal(seeded[0].serviceName, 'Maintenance Services');
    assert.equal(seeded[0].tdsApplicable, true);
    assert.equal(seeded[0].serviceNature, '194C');
  });

  test('3. Calculate Service Charge Dashboard Stats', async () => {
    const stats = await calculateServiceChargeStats(testCompanyId);
    assert.ok(stats.totalServices >= 1);
    assert.ok(stats.activeServices >= 1);
    assert.equal(typeof stats.inactiveServices, 'number');
    assert.ok(stats.tdsApplicableServices >= 1);
  });

  test('4. Full CRUD Operations and Duplicate Prevention', async () => {
    // Create new custom service charge with TDS, branch and vendor
    const nextCode = await getNextServiceCode(testCompanyId);
    const newService = await ServiceChargeOther.create({
      company: testCompanyId,
      serviceCode: nextCode,
      serviceName: 'Annual IT Support & Maintenance',
      serviceType: 'IT & TECHNICAL SERVICES',
      serviceTypeCode: 'ITS',
      branch: testBranchId,
      serviceProvider: testVendorLedgerId,
      expenseAccount: testExpenseLedgerId,
      status: 'active',
      remarks: 'Quarterly server maintenance and IT support contract',
      tdsApplicable: true,
      tdsConfiguration: testTdsConfigId,
      serviceNature: '194J - Professional / Technical Fees',
      tdsAccount: testTdsLedgerId,
      tdsPercentage: 10,
      effectiveFrom: new Date('2026-04-01'),
      effectiveTo: new Date('2027-03-31'),
      poojaType: 'NONE',
      subscriptionType: 'QUARTERLY',
      defaultTaxRate: 18,
    });

    assert.ok(newService._id);
    assert.equal(newService.serviceCode, nextCode);
    assert.equal(newService.subscriptionType, 'QUARTERLY');

    // Duplicate serviceCode prevention
    await assert.rejects(
      async () => {
        await ServiceChargeOther.create({
          company: testCompanyId,
          serviceCode: nextCode,
          serviceName: 'Duplicate Code Attempt',
          serviceType: 'OTHER CHARGES',
          expenseAccount: testExpenseLedgerId,
        });
      },
      /E11000 duplicate key error/,
      'Should reject duplicate serviceCode under the same company'
    );

    // Update
    newService.serviceName = 'Annual IT Support, Cloud & AMC';
    newService.defaultTaxRate = 12;
    newService.status = 'inactive';
    await newService.save();

    const fetched = await ServiceChargeOther.findById(newService._id);
    assert.equal(fetched.serviceName, 'Annual IT Support, Cloud & AMC');
    assert.equal(fetched.defaultTaxRate, 12);
    assert.equal(fetched.status, 'inactive');

    // Delete
    await ServiceChargeOther.findByIdAndDelete(newService._id);
    const deleted = await ServiceChargeOther.findById(newService._id);
    assert.equal(deleted, null);
  });

  test('5. Query and Filter Service Charges via listServiceCharges', async () => {
    const result = await listServiceCharges(testCompanyId, {
      search: 'Maintenance',
      page: 1,
      limit: 10,
    });

    assert.ok(result.items.length >= 1);
    assert.ok(result.pagination.total >= 1);
    assert.equal(result.items[0].serviceTypeCode, 'MSC');
  });

  test('6. HTTP Contract: Next Code, Create LOG Service Charge, Listing Items & Consistent Stats', async () => {
    const nextRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others/next-code?branchId=${testBranchId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    assert.ok(nextRes.body.data.serviceCode);
    assert.equal(nextRes.body.data.nextCode, nextRes.body.data.serviceCode);

    const createRes = await request(app)
      .post(`/api/companies/${testCompanyId}/service-charges-others`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        serviceName: 'Logistics, Freight & Courier Charges',
        serviceType: 'Logistics, Freight & Courier Charges',
        serviceTypeCode: 'LOG',
        branch: testBranchId,
        serviceProvider: testVendorLedgerId,
        expenseAccount: testExpenseLedgerId,
        status: 'active',
        remarks: 'Branch inbound freight (Special Quote #1)',
        tdsApplicable: true,
        tdsConfiguration: testTdsConfigId,
        serviceNature: '194C',
        tdsAccount: testTdsLedgerId,
        tdsPercentage: 2,
        subscriptionType: 'HALF_YEARLY',
        defaultTaxRate: 0,
        autoGenerateCode: true,
      })
      .expect(201);

    const created = createRes.body.data;
    assert.equal(created.serviceTypeCode, 'LOG');
    assert.equal(created.serviceNature, '194C');
    assert.equal(created.tdsPercentage, 2);
    assert.equal(created.subscriptionType, 'HALF_YEARLY');
    assert.equal(created.defaultTaxRate, 0);
    assert.equal(String(created.tdsAccount._id), String(testTdsLedgerId));

    const listRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    const payload = listRes.body.data;
    assert.ok(Array.isArray(payload.items), 'Response must include items array');
    assert.ok(Array.isArray(payload.services), 'Response must include services array');
    assert.equal(payload.items.length, payload.services.length);

    const dbCount = await ServiceChargeOther.countDocuments({ company: testCompanyId });
    assert.equal(payload.stats.totalServices, dbCount);
    assert.equal(payload.pagination.total, dbCount);
    assert.ok(payload.items.some((i) => String(i._id) === String(created._id)));
  });

  test('7. HTTP Filtering & Search: branch/branchId, global, serviceType code/label, remarks search, pagination', async () => {
    // Inactive non-TDS item on global branch
    const nonTdsRes = await request(app)
      .post(`/api/companies/${testCompanyId}/service-charges-others`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        serviceName: 'Misc Unlisted Consulting',
        serviceType: 'Other Service Charges',
        serviceTypeCode: 'OTH',
        branch: null,
        expenseAccount: testExpenseLedgerId,
        status: 'inactive',
        remarks: 'Quarterly review exemption',
        tdsApplicable: false,
        subscriptionType: 'ONE_TIME',
        defaultTaxRate: 5,
        autoGenerateCode: true,
      })
      .expect(201);

    assert.equal(nonTdsRes.body.data.tdsApplicable, false);
    assert.equal(nonTdsRes.body.data.tdsPercentage, 0);
    assert.equal(nonTdsRes.body.data.serviceNature, '');
    assert.equal(nonTdsRes.body.data.tdsAccount, null);

    // Filter using legacy frontend query key `branch`
    const branchRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?branch=${testBranchId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(branchRes.body.data.items.length, 1);
    assert.equal(branchRes.body.data.items[0].serviceTypeCode, 'LOG');

    // Filter using `branchId`
    const branchIdRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?branchId=${testBranchId}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(branchIdRes.body.data.items.length, 1);

    // Filter global masters
    const globalRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?branchId=global`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.ok(globalRes.body.data.items.every((item) => item.branch === null));

    // Filter serviceType by code AND combined with search on remarks (with special regex chars)
    const typeAndSearchRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?serviceType=LOG&search=${encodeURIComponent('(Special Quote #1)')}`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(typeAndSearchRes.body.data.items.length, 1);
    assert.equal(typeAndSearchRes.body.data.items[0].serviceTypeCode, 'LOG');

    // Filter status=inactive & tdsApplicable=false
    const inactiveNonTdsRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?status=inactive&tdsApplicable=false`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(inactiveNonTdsRes.body.data.items.length, 1);
    assert.equal(inactiveNonTdsRes.body.data.items[0].serviceTypeCode, 'OTH');

    // Pagination page=1 vs page=2 with limit=2
    const p1 = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?page=1&limit=2&sortBy=serviceCode&sortOrder=asc`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    const p2 = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?page=2&limit=2&sortBy=serviceCode&sortOrder=asc`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);
    assert.equal(p1.body.data.items.length, 2);
    assert.ok(p2.body.data.items.length >= 1);
    assert.notEqual(p1.body.data.items[0].serviceCode, p2.body.data.items[0].serviceCode);
  });

  test('8. HTTP Update: TDS Applicable ON/OFF & Extended Settings Persistence', async () => {
    const listRes = await request(app)
      .get(`/api/companies/${testCompanyId}/service-charges-others?serviceType=LOG`)
      .set('Authorization', `Bearer ${authToken}`)
      .expect(200);

    const logItem = listRes.body.data.items[0];
    assert.ok(logItem);

    // Disable TDS and change extended settings
    const updOff = await request(app)
      .put(`/api/companies/${testCompanyId}/service-charges-others/${logItem._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        subscriptionType: 'ANNUALLY',
        defaultTaxRate: 0,
        tdsApplicable: false,
      })
      .expect(200);

    assert.equal(updOff.body.data.tdsApplicable, false);
    assert.equal(updOff.body.data.tdsPercentage, 0);
    assert.equal(updOff.body.data.serviceNature, '');
    assert.equal(updOff.body.data.tdsConfiguration, null);
    assert.equal(updOff.body.data.tdsAccount, null);
    assert.equal(updOff.body.data.subscriptionType, 'ANNUALLY');
    assert.equal(updOff.body.data.defaultTaxRate, 0);

    // Re-enable TDS with 194J and 10%
    const updOn = await request(app)
      .put(`/api/companies/${testCompanyId}/service-charges-others/${logItem._id}`)
      .set('Authorization', `Bearer ${authToken}`)
      .send({
        tdsApplicable: true,
        serviceNature: '194J',
        tdsPercentage: 10,
        tdsAccount: testTdsLedgerId,
        defaultTaxRate: 18,
      })
      .expect(200);

    assert.equal(updOn.body.data.tdsApplicable, true);
    assert.equal(updOn.body.data.serviceNature, '194J');
    assert.equal(updOn.body.data.tdsPercentage, 10);
    assert.equal(String(updOn.body.data.tdsAccount._id), String(testTdsLedgerId));
    assert.equal(updOn.body.data.defaultTaxRate, 18);
  });

  test('9. Standard Service Type Presets Consistency', async () => {
    const codes = new Set(STANDARD_SERVICE_TYPES.map((t) => t.code));
    for (const expected of ['MSC', 'SEC', 'PRF', 'LGL', 'ITS', 'HKP', 'LOG', 'ADV', 'AUD', 'OTH']) {
      assert.ok(codes.has(expected), `Backend STANDARD_SERVICE_TYPES missing ${expected}`);
    }
  });
});
