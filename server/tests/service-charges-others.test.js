import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import ServiceChargeOther from '../src/models/ServiceChargeOther.js';
import Company from '../src/models/Company.js';
import Branch from '../src/models/Branch.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import {
  getNextServiceCode,
  ensureDefaultExpenseLedger,
  seedCompanyDefaultServiceCharges,
  calculateServiceChargeStats,
  listServiceCharges,
} from '../src/services/serviceChargeOtherService.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('Service Charges – Others Master Tests', () => {
  let testCompanyId;
  let testBranchId;
  let testExpenseLedgerId;
  let testVendorLedgerId;
  let testTdsLedgerId;
  let testTdsConfigId;

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI);
    }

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
    await mongoose.disconnect();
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
});
