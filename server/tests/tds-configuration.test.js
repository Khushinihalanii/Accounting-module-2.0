import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import TdsConfiguration from '../src/models/TdsConfiguration.js';
import Company from '../src/models/Company.js';
import Ledger from '../src/models/Ledger.js';
import AccountingGroup from '../src/models/AccountingGroup.js';
import {
  seedCompanyDefaultTdsRules,
  getNextDocumentNumber,
  calculateTdsDashboardStats,
  listTdsConfigurations,
  checkRuleOverlap,
} from '../src/services/tdsConfigurationService.js';
import { calculateApplicableTds } from '../src/services/tdsCalculationEngine.js';

const TEST_DB_URI = process.env.MONGODB_URI_TEST || 'mongodb://127.0.0.1:27017/fids_accounting_erp_test';

describe('TDS Configuration Master & Calculation Engine Tests', () => {
  let testCompanyId;
  let testTdsLedgerId;

  before(async () => {
    if (mongoose.connection.readyState === 0) {
      await mongoose.connect(TEST_DB_URI);
    }

    // Clean test collections
    await TdsConfiguration.deleteMany({});
    await Company.deleteMany({ name: 'TDS Test Enterprise' });
    await Ledger.deleteMany({ name: /TDS/i });

    // Create test company
    const comp = await Company.create({
      name: 'TDS Test Enterprise',
      code: 'TDSE-01',
      financialYearFrom: new Date('2026-04-01'),
      booksBeginningFrom: new Date('2026-04-01'),
      currency: 'INR',
      status: 'active',
    });
    testCompanyId = comp._id;

    // Create a group and ledger for TDS
    const group = await AccountingGroup.create({
      company: testCompanyId,
      name: 'Duties & Taxes',
      nature: 'Liabilities',
      isPrimary: false,
      status: 'active',
    });

    const ledger = await Ledger.create({
      company: testCompanyId,
      name: 'TDS Payable 194Q',
      code: 'TDS-194Q',
      accountType: 'General Ledger',
      group: group._id,
      status: 'active',
    });
    testTdsLedgerId = ledger._id;
  });

  after(async () => {
    await TdsConfiguration.deleteMany({ company: testCompanyId });
    await Ledger.deleteMany({ company: testCompanyId });
    await AccountingGroup.deleteMany({ company: testCompanyId });
    await Company.deleteOne({ _id: testCompanyId });
    await mongoose.disconnect();
  });

  test('1. Default Section 194Q rule is auto-seeded with 50 Lakh threshold & 0.1% rate', async () => {
    await seedCompanyDefaultTdsRules(testCompanyId);

    const rules = await TdsConfiguration.find({ company: testCompanyId });
    assert.ok(rules.length >= 1, 'At least 1 default TDS rule should be seeded');

    const rule194Q = rules.find((r) => r.tdsNature === '194Q');
    assert.ok(rule194Q, '194Q rule must exist');
    assert.equal(rule194Q.tdsPercentage, 0.1, 'Default rate must be 0.1%');
    assert.equal(rule194Q.thresholdAmount, 5000000, 'Default threshold must be ₹50,00,000');
    assert.equal(rule194Q.gstTreatment, 'Include GST in TDS Calculation', 'Default GST treatment must include GST');
    assert.equal(rule194Q.status, 'active');
  });

  test('2. Next document number auto-generation works sequentially', async () => {
    const docNo = await getNextDocumentNumber(testCompanyId);
    const currentYear = new Date().getFullYear();
    assert.match(docNo, new RegExp(`^TDS-${currentYear}-\\d{4}$`), 'Doc number format must match TDS-YYYY-000X');
  });

  test('3. Client Section 7 exact business logic calculation: 50L threshold, 48L prior, 7L current -> 500 TDS', () => {
    const mockRule = {
      _id: new mongoose.Types.ObjectId(),
      ruleName: 'TDS on Purchase of Goods (Sec 194Q)',
      tdsNature: '194Q',
      tdsPercentage: 0.1,
      thresholdAmount: 5000000,
      deductionRule: 'Exceeding Threshold',
      gstTreatment: 'Include GST in TDS Calculation',
      tdsPayableLedger: testTdsLedgerId,
    };

    const result = calculateApplicableTds({
      rule: mockRule,
      previousCumulativeAmount: 4800000, // ₹48 Lakh prior
      taxableAmount: 700000,             // ₹7 Lakh current
      gstAmount: 0,
      isPanAvailable: true,
    });

    assert.equal(result.previousCumulative, 4800000);
    assert.equal(result.currentTransactionAmount, 700000);
    assert.equal(result.newCumulativeAmount, 5500000, 'Total cumulative must equal ₹55,00,000');
    assert.equal(result.amountSubjectToTds, 500000, 'Amount exceeding threshold must be ₹5,00,000');
    assert.equal(result.tdsAmount, 500, 'TDS must be ₹5,00,000 * 0.1% = ₹500');
    assert.equal(result.netPayableToVendor, 699500, 'Net payable must be ₹7,00,000 - ₹500 = ₹6,99,500');
    assert.equal(result.accountingEntry.creditTdsPayable.amount, 500);
  });

  test('4. GST Inclusion Treatment considers transaction amount including GST', () => {
    const mockRule = {
      thresholdAmount: 5000000,
      tdsPercentage: 0.1,
      deductionRule: 'Exceeding Threshold',
      gstTreatment: 'Include GST in TDS Calculation',
    };

    // Taxable 6,00,000 + GST 1,08,000 = 7,08,000 total transaction
    const result = calculateApplicableTds({
      rule: mockRule,
      previousCumulativeAmount: 4800000,
      taxableAmount: 600000,
      gstAmount: 108000,
      isPanAvailable: true,
    });

    assert.equal(result.currentTransactionAmount, 708000);
    assert.equal(result.newCumulativeAmount, 5508000);
    assert.equal(result.amountSubjectToTds, 508000);
    assert.equal(result.tdsAmount, 508);
  });

  test('5. GST Exclusion Treatment ignores GST and only considers taxable base', () => {
    const mockRule = {
      thresholdAmount: 5000000,
      tdsPercentage: 0.1,
      deductionRule: 'Exceeding Threshold',
      gstTreatment: 'Exclude GST from TDS Calculation',
    };

    const result = calculateApplicableTds({
      rule: mockRule,
      previousCumulativeAmount: 4800000,
      taxableAmount: 600000,
      gstAmount: 108000,
      isPanAvailable: true,
    });

    assert.equal(result.currentTransactionAmount, 600000);
    assert.equal(result.newCumulativeAmount, 5400000);
    assert.equal(result.amountSubjectToTds, 400000);
    assert.equal(result.tdsAmount, 400);
  });

  test('6. Non-PAN higher rate deduction applies 20% when PAN is unavailable', () => {
    const mockRule = {
      thresholdAmount: 5000000,
      tdsPercentage: 0.1,
      deductionRule: 'Exceeding Threshold',
      gstTreatment: 'Include GST in TDS Calculation',
    };

    const result = calculateApplicableTds({
      rule: mockRule,
      previousCumulativeAmount: 5000000,
      taxableAmount: 100000,
      gstAmount: 0,
      isPanAvailable: false,
      nonPanRate: 20,
    });

    assert.equal(result.tdsPercentage, 20);
    assert.equal(result.amountSubjectToTds, 100000);
    assert.equal(result.tdsAmount, 20000, '1,00,000 * 20% = 20,000');
  });

  test('7. Create a new custom TDS rule with multi-tax details grid', async () => {
    const docNo = await getNextDocumentNumber(testCompanyId);
    const newRule = await TdsConfiguration.create({
      company: testCompanyId,
      documentNumber: docNo,
      documentDate: new Date(),
      ruleName: 'TDS on Professional Fees (Sec 194J)',
      tdsAccount: testTdsLedgerId,
      tdsNature: '194J',
      transactionType: 'Professional Fees',
      applicableTo: 'Professional',
      tdsPercentage: 10,
      thresholdAmount: 30000,
      effectiveFrom: new Date('2026-04-01'),
      status: 'active',
      tdsPayableLedger: testTdsLedgerId,
      taxDetails: [
        {
          taxId: 'TAX-194J-CORP',
          taxDescription: 'Technical Fees / Call Centre',
          tdsPercentage: 2,
          thresholdAmount: 30000,
          accountCode: 'TDS-194J',
          tdsAccount: testTdsLedgerId,
          status: 'active',
        },
        {
          taxId: 'TAX-194J-PROF',
          taxDescription: 'Professional Services Standard',
          tdsPercentage: 10,
          thresholdAmount: 30000,
          accountCode: 'TDS-194J',
          tdsAccount: testTdsLedgerId,
          status: 'active',
        },
      ],
    });

    assert.ok(newRule._id);
    assert.equal(newRule.taxDetails.length, 2);
    assert.equal(newRule.tdsPercentage, 10);
  });

  test('8. Duplicate document number is rejected', async () => {
    const existing = await TdsConfiguration.findOne({ company: testCompanyId });

    await assert.rejects(
      async () => {
        await TdsConfiguration.create({
          company: testCompanyId,
          documentNumber: existing.documentNumber, // Duplicate
          ruleName: 'Duplicate Rule Test',
          tdsAccount: testTdsLedgerId,
          tdsNature: '194C',
          tdsPercentage: 1,
          thresholdAmount: 100000,
          effectiveFrom: new Date(),
          tdsPayableLedger: testTdsLedgerId,
        });
      },
      /E11000 duplicate key error/
    );
  });

  test('9. Check overlapping active rule detection', async () => {
    const overlap = await checkRuleOverlap(testCompanyId, {
      tdsNature: '194Q',
      transactionType: 'Purchase',
      applicableTo: 'Vendor',
      effectiveFrom: new Date('2026-06-01'),
      effectiveTo: null,
      status: 'active',
    });

    assert.ok(overlap, 'Should detect overlap with existing 194Q rule');
    assert.equal(overlap.tdsNature, '194Q');
  });

  test('10. List rules and verify dashboard KPI stats', async () => {
    const { items, pagination } = await listTdsConfigurations(testCompanyId);
    assert.ok(items.length >= 2, 'Should list both 194Q and 194J rules');
    assert.ok(pagination.total >= 2);

    const stats = await calculateTdsDashboardStats(testCompanyId);
    assert.equal(stats.totalRules, items.length);
    assert.ok(stats.activeRules >= 2);
    assert.equal(stats.inactiveRules, 0);
    assert.ok(stats.effectiveRules >= 2);
  });
});
