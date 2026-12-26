import mongoose from 'mongoose';
import TdsConfiguration from '../models/TdsConfiguration.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import { escapeRegex } from '../utils/regex.js';
import {
  previewNextCode,
  allocateNextCode,
} from './codeGeneratorService.js';

export const STANDARD_TDS_SECTIONS = [
  // Income-tax Act, 2025 (Effective 01-Apr-2026 / FY 2026-27 onwards)
  { nature: '393(1) Table Sl. No. 6(i)', name: 'TDS on Contractor Payments (Sec 393(1) Sl. 6(i))', rate: 2.0, singleThreshold: 30000, threshold: 100000, type: 'Contract', actFramework: 'IT_ACT_2025' },
  { nature: '393(1) Table Sl. No. 6(iii)', name: 'TDS on Professional / Technical Services (Sec 393(1) Sl. 6(iii))', rate: 10.0, singleThreshold: 0, threshold: 50000, type: 'Professional Fees', actFramework: 'IT_ACT_2025' },
  { nature: '393(1) Table Sl. No. 1(ii)', name: 'TDS on Commission or Brokerage (Sec 393(1) Sl. 1(ii))', rate: 2.0, singleThreshold: 0, threshold: 20000, type: 'Commission', actFramework: 'IT_ACT_2025' },
  { nature: '393(1) Table Sl. No. 2', name: 'TDS on Rent (Sec 393(1) Sl. 2)', rate: 10.0, singleThreshold: 50000, threshold: 240000, type: 'Rent', actFramework: 'IT_ACT_2025' },
  { nature: '393(1) Table Sl. No. 8(ii)', name: 'TDS on Purchase of Goods (Sec 393(1) Sl. 8(ii))', rate: 0.1, singleThreshold: 0, threshold: 5000000, type: 'Purchase', actFramework: 'IT_ACT_2025' },
  { nature: '393(1) Table Sl. No. 5', name: 'TDS on Interest other than Securities (Sec 393(1) Sl. 5)', rate: 10.0, singleThreshold: 0, threshold: 40000, type: 'Interest', actFramework: 'IT_ACT_2025' },
  // Income-tax Act, 1961 (Up to 31-Mar-2026)
  { nature: '194Q', name: 'TDS on Purchase of Goods (Sec 194Q)', rate: 0.1, singleThreshold: 0, threshold: 5000000, type: 'Purchase', actFramework: 'IT_ACT_1961' },
  { nature: '194C', name: 'TDS on Contractor Payments (Sec 194C)', rate: 1.0, singleThreshold: 30000, threshold: 100000, type: 'Contract', actFramework: 'IT_ACT_1961' },
  { nature: '194J', name: 'TDS on Professional / Technical Services (Sec 194J)', rate: 10.0, singleThreshold: 0, threshold: 30000, type: 'Professional Fees', actFramework: 'IT_ACT_1961' },
  { nature: '194I', name: 'TDS on Rent of Land, Building or Furniture (Sec 194I)', rate: 10.0, singleThreshold: 0, threshold: 240000, type: 'Rent', actFramework: 'IT_ACT_1961' },
  { nature: '194H', name: 'TDS on Commission or Brokerage (Sec 194H)', rate: 5.0, singleThreshold: 0, threshold: 15000, type: 'Commission', actFramework: 'IT_ACT_1961' },
  { nature: '194A', name: 'TDS on Interest other than Securities (Sec 194A)', rate: 10.0, singleThreshold: 0, threshold: 40000, type: 'Interest', actFramework: 'IT_ACT_1961' },
  { nature: '192', name: 'TDS on Salary (Sec 192)', rate: 10.0, singleThreshold: 0, threshold: 250000, type: 'Service', actFramework: 'IT_ACT_1961' },
];

function ruleError(message, code) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = 400;
  return err;
}

/**
 * Every ledger named on a rule must belong to the company, and the two TDS ledgers must be
 * able to hold a tax liability: not a party, bank, cash, income or expense ledger.
 */
export async function assertRuleLedgers(companyId, { taxLedgers = {}, otherLedgers = {} }) {
  // Loaded on demand because the voucher and outstanding services depend on the TDS services.
  const { getCompanyGroupMap, getGroupAncestors, isCashOrBankLedger } = await import('./voucherService.js');
  const { getTradePartyNature } = await import('./outstandingService.js');
  const groupMap = await getCompanyGroupMap(companyId);

  const load = async (label, value) => {
    const id = value?._id || value;
    const ledger = mongoose.Types.ObjectId.isValid(id)
      ? await Ledger.findOne({ _id: id, company: companyId }).lean()
      : null;
    if (!ledger) throw ruleError(`${label} was not found in this company.`, 'LEDGER_NOT_FOUND');
    return ledger;
  };

  for (const [label, value] of Object.entries(otherLedgers)) {
    if (value) await load(label, value);
  }
  for (const [label, value] of Object.entries(taxLedgers)) {
    if (!value) continue;
    const ledger = await load(label, value);
    const natures = getGroupAncestors(ledger.group, groupMap).map((group) => group.nature);
    if (
      isCashOrBankLedger(ledger, groupMap) ||
      (await getTradePartyNature(ledger, groupMap)) ||
      natures.includes('Income') ||
      natures.includes('Expenses')
    ) {
      throw ruleError(
        `"${ledger.name}" cannot be used as ${label}. Choose a tax ledger under Duties & Taxes.`,
        'INVALID_TDS_LEDGER'
      );
    }
  }
}

/**
 * Preview the next sequential document number for TDS configuration within a company.
 * Format: TDS-YYYY-0001
 */
export async function getNextDocumentNumber(companyId) {
  const currentYear = new Date().getFullYear();
  const prefix = `TDS-${currentYear}`;
  const result = await previewNextCode({
    companyId,
    branchId: null,
    entityType: `TdsConfiguration:${currentYear}`,
    entityPrefix: prefix,
    padLength: 4,
    model: TdsConfiguration,
    companyField: 'company',
    codeField: 'documentNumber',
  });
  return result.code;
}

/**
 * Atomically allocate the next sequential document number for TDS configuration.
 */
export async function allocateNextDocumentNumber(companyId) {
  const currentYear = new Date().getFullYear();
  const prefix = `TDS-${currentYear}`;
  const result = await allocateNextCode({
    companyId,
    branchId: null,
    entityType: `TdsConfiguration:${currentYear}`,
    entityPrefix: prefix,
    padLength: 4,
    model: TdsConfiguration,
    companyField: 'company',
    codeField: 'documentNumber',
  });
  return result.code;
}

/**
 * Ensures a standard TDS Payable ledger exists for the company.
 */
export async function ensureTdsPayableLedger(companyId, userId = null) {
  let tdsLedger = await Ledger.findOne({
    company: companyId,
    name: /TDS Payable/i,
  }).lean();

  if (tdsLedger) return tdsLedger;

  // Find or create Duties & Taxes / Current Liabilities group
  let dutiesGroup = await AccountingGroup.findOne({
    company: companyId,
    $or: [{ name: /Duties & Taxes/i }, { name: /Current Liabilities/i }],
  }).lean();

  if (!dutiesGroup) {
    dutiesGroup = await AccountingGroup.create({
      company: companyId,
      name: 'Duties & Taxes',
      nature: 'Liabilities',
      isPrimary: false,
      status: 'active',
    });
  }

  tdsLedger = await Ledger.create({
    company: companyId,
    name: 'TDS Payable A/c',
    code: 'TDS-PAY-01',
    accountType: 'General Ledger',
    group: dutiesGroup._id,
    openingBalance: 0,
    balanceType: 'Credit',
    status: 'active',
    createdBy: userId,
  });

  return tdsLedger;
}

/**
 * Seeds default standard TDS rules (e.g. 194Q) if the company has 0 rules.
 */
export async function seedCompanyDefaultTdsRules(companyId, userId = null) {
  const count = await TdsConfiguration.countDocuments({ company: companyId });
  if (count > 0) return;

  const defaultLedger = await ensureTdsPayableLedger(companyId, userId);
  const now = new Date();
  const startOfYear = new Date(now.getFullYear(), 3, 1); // 1st April of current year

  const default194Q = {
    company: companyId,
    documentNumber: `TDS-${now.getFullYear()}-0001`,
    documentDate: now,
    ruleName: 'TDS on Purchase of Goods (Sec 194Q)',
    tdsAccount: defaultLedger._id,
    tdsNature: '194Q',
    sectionDescription: 'Section 194Q - Purchase of goods exceeding ₹50 Lakhs (incl. GST)',
    transactionType: 'Purchase',
    applicableTo: 'Vendor',
    tdsPercentage: 0.1,
    effectiveFrom: startOfYear,
    effectiveTo: null,
    status: 'active',
    description: 'Statutory 0.1% TDS on cumulative purchases exceeding ₹50,00,000 in a Financial Year considering GST.',
    thresholdType: 'Financial Year Aggregate',
    thresholdAmount: 5000000,
    thresholdBasis: 'Invoice Amount',
    deductionRule: 'Exceeding Threshold',
    thresholdTracking: {
      vendorWise: true,
      financialYearWise: true,
      cumulativeTransactionValue: true,
    },
    gstApplicable: true,
    gstTreatment: 'Include GST in TDS Calculation',
    gstComponents: ['CGST', 'SGST', 'IGST'],
    gstSeparatelyIndicated: true,
    calculationBase: 'After GST',
    automaticCalculation: true,
    deductionTrigger: 'Earlier of Credit or Payment',
    applyVendorCumulativeThreshold: true,
    recalculateOnSubsequent: true,
    generateAutomaticAccountingEntry: true,
    allowManualOverride: true,
    tdsPayableLedger: defaultLedger._id,
    taxDetails: [
      {
        taxId: 'TAX-194Q-01',
        taxDescription: 'Standard Purchase Rate with PAN',
        tdsPercentage: 0.1,
        thresholdAmount: 5000000,
        accountCode: defaultLedger.code || 'TDS-PAY-01',
        tdsAccount: defaultLedger._id,
        status: 'active',
      },
      {
        taxId: 'TAX-194Q-NONPAN',
        taxDescription: 'Higher Rate for Inoperative or Non-PAN Vendors',
        tdsPercentage: 5.0,
        thresholdAmount: 5000000,
        accountCode: defaultLedger.code || 'TDS-PAY-01',
        tdsAccount: defaultLedger._id,
        status: 'active',
      },
    ],
    createdBy: userId,
  };

  await TdsConfiguration.create(default194Q);

  // Also seed Income-tax Act, 2025 defaults effective 01-Apr-2026
  const act2025Start = new Date(Date.UTC(2026, 3, 1));
  const default393Contractor = {
    company: companyId,
    documentNumber: `TDS-${now.getFullYear()}-0002`,
    documentDate: now,
    ruleName: 'Contractor Payments (Sec 393(1) Table Sl. No. 6(i))',
    tdsAccount: defaultLedger._id,
    tdsNature: '393(1) Table Sl. No. 6(i)',
    sectionDescription: 'Income-tax Act, 2025 — Section 393(1), Table Sl. No. 6(i) Contractor Payments',
    actFramework: 'IT_ACT_2025',
    transactionType: 'Contract',
    applicableTo: 'Contractor',
    tdsPercentage: 2.0,
    effectiveFrom: act2025Start,
    effectiveTo: null,
    status: 'active',
    description: '1% for Individual/HUF and 2% for Others once single payment exceeds ₹30,000 or FY aggregate exceeds ₹1,00,000.',
    thresholdType: 'Both',
    thresholdAmount: 100000,
    singleTransactionThreshold: 30000,
    nonPanTdsPercentage: 20,
    thresholdBasis: 'Payment Amount',
    deductionRule: 'Full Amount Once Crossed',
    thresholdTracking: { vendorWise: true, financialYearWise: true, cumulativeTransactionValue: true },
    gstApplicable: false,
    gstTreatment: 'Exclude GST from TDS Calculation',
    calculationBase: 'Before GST',
    automaticCalculation: true,
    deductionTrigger: 'Earlier of Credit or Payment',
    applyVendorCumulativeThreshold: true,
    recalculateOnSubsequent: true,
    generateAutomaticAccountingEntry: true,
    allowManualOverride: true,
    tdsPayableLedger: defaultLedger._id,
    taxDetails: [
      {
        taxId: 'TAX-393-6i-IND',
        taxDescription: 'Contractor — Individual / HUF [Sl. No. 6(i).D(a)]',
        tdsPercentage: 1.0,
        thresholdAmount: 100000,
        accountCode: defaultLedger.code || 'TDS-PAY-01',
        tdsAccount: defaultLedger._id,
        status: 'active',
      },
      {
        taxId: 'TAX-393-6i-OTH',
        taxDescription: 'Contractor — Company / Firm / Other [Sl. No. 6(i).D(b)]',
        tdsPercentage: 2.0,
        thresholdAmount: 100000,
        accountCode: defaultLedger.code || 'TDS-PAY-01',
        tdsAccount: defaultLedger._id,
        status: 'active',
      },
      {
        taxId: 'TAX-393-6i-NONPAN',
        taxDescription: 'Higher Rate for Non-PAN / Inoperative PAN Contractors',
        tdsPercentage: 20.0,
        thresholdAmount: 100000,
        accountCode: defaultLedger.code || 'TDS-PAY-01',
        tdsAccount: defaultLedger._id,
        status: 'active',
      },
    ],
    createdBy: userId,
  };

  await TdsConfiguration.create(default393Contractor);
}

/**
 * Calculates dashboard KPI statistics for TDS configuration within a company.
 */
export async function calculateTdsDashboardStats(companyId) {
  const now = new Date();
  const [total, active, inactive, effective] = await Promise.all([
    TdsConfiguration.countDocuments({ company: companyId }),
    TdsConfiguration.countDocuments({ company: companyId, status: 'active' }),
    TdsConfiguration.countDocuments({ company: companyId, status: 'inactive' }),
    TdsConfiguration.countDocuments({
      company: companyId,
      status: 'active',
      effectiveFrom: { $lte: now },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gte: now } }],
    }),
  ]);

  return {
    totalRules: total,
    activeRules: active,
    inactiveRules: inactive,
    effectiveRules: effective,
  };
}

/**
 * Lists TDS configurations with search, filtering and pagination.
 */
export async function listTdsConfigurations(companyId, {
  search = '',
  status = '',
  nature = '',
  effectiveDate = '',
  page = 1,
  limit = 25,
  sortBy = 'createdAt',
  sortOrder = 'desc',
} = {}) {
  await seedCompanyDefaultTdsRules(companyId);

  const filter = { company: companyId };

  if (status) {
    filter.status = status;
  }

  if (nature) {
    filter.tdsNature = nature;
  }

  if (effectiveDate) {
    const targetDate = new Date(effectiveDate);
    if (!isNaN(targetDate.getTime())) {
      filter.effectiveFrom = { $lte: targetDate };
      filter.$and = [{ $or: [{ effectiveTo: null }, { effectiveTo: { $gte: targetDate } }] }];
    }
  }

  const s = escapeRegex(search);
  if (s) {
    filter.$or = [
      { documentNumber: { $regex: s, $options: 'i' } },
      { ruleName: { $regex: s, $options: 'i' } },
      { tdsNature: { $regex: s, $options: 'i' } },
      { sectionDescription: { $regex: s, $options: 'i' } },
    ];
  }

  const numPage = Math.max(1, parseInt(page, 10) || 1);
  const numLimit = Math.max(1, parseInt(limit, 10) || 25);
  const skip = (numPage - 1) * numLimit;
  const sortDirection = sortOrder.toLowerCase() === 'asc' ? 1 : -1;

  const [items, totalCount] = await Promise.all([
    TdsConfiguration.find(filter)
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsPayableLedger', 'name code accountType')
      .populate('expenseLedger', 'name code accountType')
      .populate('vendorLedger', 'name code accountType')
      .populate('taxDetails.tdsAccount', 'name code')
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(numLimit)
      .lean(),
    TdsConfiguration.countDocuments(filter),
  ]);

  return {
    items,
    pagination: {
      total: totalCount,
      page: numPage,
      limit: numLimit,
      totalPages: Math.ceil(totalCount / numLimit) || 1,
    },
  };
}

/**
 * Validates whether another active rule overlaps on the same section, transactionType, and applicableTo.
 */
export async function checkRuleOverlap(companyId, {
  ruleId = null,
  tdsNature,
  transactionType,
  applicableTo,
  effectiveFrom,
  effectiveTo,
  status,
}) {
  if (status === 'inactive') return null;

  const query = {
    company: companyId,
    status: 'active',
    tdsNature,
    transactionType,
    applicableTo,
  };

  if (ruleId) {
    query._id = { $ne: ruleId };
  }

  const existingActiveRules = await TdsConfiguration.find(query).lean();
  if (existingActiveRules.length === 0) return null;

  const newStart = new Date(effectiveFrom);
  const newEnd = effectiveTo ? new Date(effectiveTo) : new Date('2099-12-31');

  for (const existing of existingActiveRules) {
    const exStart = new Date(existing.effectiveFrom);
    const exEnd = existing.effectiveTo ? new Date(existing.effectiveTo) : new Date('2099-12-31');

    // Overlap condition: startA <= endB && endA >= startB
    if (newStart <= exEnd && newEnd >= exStart) {
      return existing;
    }
  }

  return null;
}

