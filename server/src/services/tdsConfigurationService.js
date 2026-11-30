import mongoose from 'mongoose';
import TdsConfiguration from '../models/TdsConfiguration.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import {
  previewNextCode,
  allocateNextCode,
} from './codeGeneratorService.js';

export const STANDARD_TDS_SECTIONS = [
  { nature: '194Q', name: 'TDS on Purchase of Goods', rate: 0.1, threshold: 5000000, type: 'Purchase' },
  { nature: '194C', name: 'TDS on Contractor Payments', rate: 1.0, threshold: 100000, type: 'Contract' },
  { nature: '194J', name: 'TDS on Professional / Technical Services', rate: 10.0, threshold: 30000, type: 'Professional Fees' },
  { nature: '194I', name: 'TDS on Rent of Land, Building or Furniture', rate: 10.0, threshold: 240000, type: 'Rent' },
  { nature: '194H', name: 'TDS on Commission or Brokerage', rate: 5.0, threshold: 15000, type: 'Commission' },
  { nature: '194A', name: 'TDS on Interest other than Securities', rate: 10.0, threshold: 40000, type: 'Interest' },
  { nature: '192', name: 'TDS on Salary', rate: 10.0, threshold: 250000, type: 'Service' },
];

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
      filter.$or = [{ effectiveTo: null }, { effectiveTo: { $gte: targetDate } }];
    }
  }

  if (search && search.trim()) {
    const s = search.trim();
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

