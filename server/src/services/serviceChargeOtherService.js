import mongoose from 'mongoose';
import ServiceChargeOther from '../models/ServiceChargeOther.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import Branch from '../models/Branch.js';
import {
  previewNextCode,
  allocateNextCode,
} from './codeGeneratorService.js';
import { billingError, resolveCounterLedger } from './invoiceBillingHelper.js';

export const STANDARD_SERVICE_TYPES = [
  { code: 'MSC', name: 'Maintenance Services' },
  { code: 'SEC', name: 'Security & Surveillance Services' },
  { code: 'PRF', name: 'Professional & Consulting Charges' },
  { code: 'LGL', name: 'Legal & Secretarial Fees' },
  { code: 'ITS', name: 'IT & Software Subscription Services' },
  { code: 'HKP', name: 'Housekeeping & Facility Services' },
  { code: 'LOG', name: 'Logistics, Freight & Courier Charges' },
  { code: 'ADV', name: 'Advertising & Marketing Services' },
  { code: 'AUD', name: 'Statutory & Internal Audit Charges' },
  { code: 'OTH', name: 'Other Service Charges' },
];

/**
 * Preview sequential service code for a company (e.g. SCO-0001 or JAM-SCO-0001 when unit-scoped).
 */
export async function getNextServiceCode(companyId, prefix = 'SCO', branchId = null) {
  const cleanPrefix = (prefix || 'SCO').trim().toUpperCase() || 'SCO';
  const result = await previewNextCode({
    companyId,
    branchId: branchId || null,
    entityType: `ServiceChargeOther:${cleanPrefix}`,
    entityPrefix: cleanPrefix,
    padLength: 4,
    model: ServiceChargeOther,
    companyField: 'company',
    codeField: 'serviceCode',
  });
  return result.code;
}

/**
 * Atomically allocate sequential service code for a company/unit.
 */
export async function allocateNextServiceCode(companyId, prefix = 'SCO', branchId = null) {
  const cleanPrefix = (prefix || 'SCO').trim().toUpperCase() || 'SCO';
  const result = await allocateNextCode({
    companyId,
    branchId: branchId || null,
    entityType: `ServiceChargeOther:${cleanPrefix}`,
    entityPrefix: cleanPrefix,
    padLength: 4,
    model: ServiceChargeOther,
    companyField: 'company',
    codeField: 'serviceCode',
  });
  return result.code;
}

/**
 * Ensures a standard Indirect Expense ledger exists for default service charges.
 */
export async function ensureDefaultExpenseLedger(companyId, name = 'Repair & Maintenance Expense', code = 'EXP-MNT-01') {
  let ledger = await Ledger.findOne({
    company: companyId,
    name: new RegExp(`^${name}$`, 'i'),
  }).lean();

  if (ledger) return ledger;

  // Find or create Indirect Expenses group
  let expenseGroup = await AccountingGroup.findOne({
    company: companyId,
    $or: [{ name: /Indirect Expenses/i }, { nature: 'Expenses' }],
  }).lean();

  if (!expenseGroup) {
    expenseGroup = await AccountingGroup.create({
      company: companyId,
      name: 'Indirect Expenses',
      nature: 'Expenses',
      isPrimary: false,
      status: 'active',
    });
  }

  ledger = await Ledger.create({
    company: companyId,
    name,
    code,
    accountType: 'General Ledger',
    group: expenseGroup._id,
    openingBalance: 0,
    balanceType: 'Debit',
    status: 'active',
  });

  return ledger;
}

/**
 * Auto-seeds default service charge masters if the company has 0 records.
 */
export async function seedCompanyDefaultServiceCharges(companyId, userId = null) {
  const count = await ServiceChargeOther.countDocuments({ company: companyId });
  if (count > 0) return;

  const mntLedger = await ensureDefaultExpenseLedger(companyId, 'Repair & Maintenance Expense', 'EXP-MNT-01');
  const profLedger = await ensureDefaultExpenseLedger(companyId, 'Professional & Consulting Charges', 'EXP-PRF-01');
  const secLedger = await ensureDefaultExpenseLedger(companyId, 'Security Service Charges', 'EXP-SEC-01');

  // Check for TDS Payable ledger
  const tdsPayable = await Ledger.findOne({ company: companyId, name: /TDS Payable/i }).lean();

  const primaryBranch = await Branch.findOne({ company: companyId, isPrimary: true }).lean();

  const defaults = [
    {
      company: companyId,
      serviceCode: 'SCO-0001',
      serviceName: 'Maintenance Services',
      serviceType: 'Maintenance Services',
      serviceTypeCode: 'MSC',
      branch: primaryBranch?._id || null,
      expenseAccount: mntLedger._id,
      status: 'active',
      remarks: 'General plant, equipment, and facility maintenance service charge master.',
      tdsApplicable: true,
      serviceNature: '194C',
      tdsAccount: tdsPayable?._id || null,
      tdsPercentage: 1.0,
      poojaType: 'NONE',
      subscriptionType: 'NONE',
      defaultTaxRate: 18,
      createdBy: userId,
    },
    {
      company: companyId,
      serviceCode: 'SCO-0002',
      serviceName: 'Legal & Professional Advisory',
      serviceType: 'Professional & Consulting Charges',
      serviceTypeCode: 'PRF',
      branch: null, // Global
      expenseAccount: profLedger._id,
      status: 'active',
      remarks: 'Chartered accountant, legal, tax and management advisory service master.',
      tdsApplicable: true,
      serviceNature: '194J',
      tdsAccount: tdsPayable?._id || null,
      tdsPercentage: 10.0,
      poojaType: 'NONE',
      subscriptionType: 'MONTHLY',
      defaultTaxRate: 18,
      createdBy: userId,
    },
    {
      company: companyId,
      serviceCode: 'SCO-0003',
      serviceName: 'Security & Surveillance Services',
      serviceType: 'Security & Surveillance Services',
      serviceTypeCode: 'SEC',
      branch: primaryBranch?._id || null,
      expenseAccount: secLedger._id,
      status: 'active',
      remarks: 'Premises guard, CCTV monitoring and security personnel services.',
      tdsApplicable: true,
      serviceNature: '194C',
      tdsAccount: tdsPayable?._id || null,
      tdsPercentage: 2.0,
      poojaType: 'NONE',
      subscriptionType: 'NONE',
      defaultTaxRate: 18,
      createdBy: userId,
    },
  ];

  const created = [];
  for (const d of defaults) {
    const doc = await ServiceChargeOther.create(d);
    created.push(doc);
  }
  return created;
}

/**
 * Calculate KPI summary statistics for Service Charges - Others.
 */
export async function calculateServiceChargeStats(companyId) {
  const [total, active, inactive, tdsApplicable] = await Promise.all([
    ServiceChargeOther.countDocuments({ company: companyId }),
    ServiceChargeOther.countDocuments({ company: companyId, status: 'active' }),
    ServiceChargeOther.countDocuments({ company: companyId, status: 'inactive' }),
    ServiceChargeOther.countDocuments({ company: companyId, tdsApplicable: true }),
  ]);

  return {
    totalServices: total,
    activeServices: active,
    inactiveServices: inactive,
    tdsApplicableServices: tdsApplicable,
  };
}

const ALLOWED_SORT_FIELDS = new Set([
  'serviceCode',
  'serviceName',
  'serviceType',
  'serviceTypeCode',
  'tdsPercentage',
  'defaultTaxRate',
  'status',
  'createdAt',
  'updatedAt',
]);

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readPercent(value, label, blank, saved) {
  if (value === undefined || value === null || value === '') return blank;
  const rate = Number(value);
  if (rate === saved) return rate;
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw billingError(`${label} must be between 0 and 100.`, 'INVALID_FIELD');
  }
  return rate;
}

/**
 * Check a service charge before it is saved and return its two rates.
 * With `existing`, only the values that change are checked, so older masters stay editable.
 */
export async function validateServiceCharge(companyId, data, existing = null) {
  const changed = (field) => {
    const value = data[field]?._id || data[field];
    return Boolean(value) && String(value) !== String(existing?.[field] || '');
  };
  const usesTds = data.tdsApplicable !== undefined ? Boolean(data.tdsApplicable) : existing?.tdsApplicable !== false;

  if (changed('branch')) {
    const branchId = data.branch?._id || data.branch;
    const found = mongoose.Types.ObjectId.isValid(branchId) && (await Branch.exists({ _id: branchId, company: companyId }));
    if (!found) throw billingError('Selected branch does not belong to this company.', 'INVALID_BRANCH_FOR_COMPANY');
  }

  const name = String(data.serviceName ?? existing?.serviceName ?? '').trim();
  const branch = (data.branch !== undefined ? data.branch?._id || data.branch : existing?.branch) || null;
  const nameChanged = name.toLowerCase() !== String(existing?.serviceName || '').toLowerCase();
  if (nameChanged || String(branch || '') !== String(existing?.branch || '')) {
    const duplicate = await ServiceChargeOther.findOne({
      company: companyId,
      branch,
      serviceName: new RegExp(`^${escapeRegex(name)}$`, 'i'),
      ...(existing ? { _id: { $ne: existing._id } } : {}),
    })
      .select('serviceCode')
      .lean();
    if (duplicate) {
      throw billingError(
        `Service "${name}" already exists (${duplicate.serviceCode}).`,
        'DUPLICATE_SERVICE_NAME',
        409
      );
    }
  }

  if (changed('expenseAccount')) {
    await resolveCounterLedger(companyId, data.expenseAccount, 'Expense Account', { required: true });
  }
  if (changed('serviceProvider')) {
    const providerId = data.serviceProvider?._id || data.serviceProvider;
    const found = mongoose.Types.ObjectId.isValid(providerId) && (await Ledger.exists({ _id: providerId, company: companyId }));
    if (!found) throw billingError('Selected Service Provider ledger not found in this company.', 'LEDGER_NOT_FOUND', 404);
  }
  if (usesTds && changed('tdsAccount')) {
    await resolveCounterLedger(companyId, data.tdsAccount, 'TDS Account');
  }
  if (usesTds && changed('tdsConfiguration')) {
    const ruleId = data.tdsConfiguration?._id || data.tdsConfiguration;
    const found = mongoose.Types.ObjectId.isValid(ruleId) && (await TdsConfiguration.exists({ _id: ruleId, company: companyId }));
    if (!found) throw billingError('Selected TDS rule not found in this company.', 'TDS_RULE_NOT_FOUND', 404);
  }

  return {
    defaultTaxRate: readPercent(data.defaultTaxRate, 'GST rate', existing ? existing.defaultTaxRate : 18, existing?.defaultTaxRate),
    tdsPercentage: usesTds ? readPercent(data.tdsPercentage, 'TDS percentage', existing ? existing.tdsPercentage : 0) : 0,
  };
}

/**
 * List Service Charges - Others with search, filters and pagination.
 */
export async function listServiceCharges(companyId, {
  search = '',
  serviceType = '',
  status = '',
  branchId = '',
  branch = '',
  tdsApplicable = '',
  page = 1,
  limit = 25,
  sortBy = 'createdAt',
  sortOrder = 'desc',
} = {}) {
  await seedCompanyDefaultServiceCharges(companyId);

  const filter = { company: companyId };
  const andConditions = [];

  if (status && status.trim()) {
    filter.status = status.trim();
  }

  if (serviceType && serviceType.trim()) {
    const trimmedType = serviceType.trim();
    const exactTypeRegex = new RegExp(`^${escapeRegex(trimmedType)}$`, 'i');
    andConditions.push({
      $or: [
        { serviceTypeCode: trimmedType.toUpperCase() },
        { serviceType: exactTypeRegex },
      ],
    });
  }

  const effectiveBranch = branchId || branch;
  if (effectiveBranch) {
    if (effectiveBranch === 'global' || effectiveBranch === 'null' || effectiveBranch === 'none') {
      filter.branch = null;
    } else {
      filter.branch = effectiveBranch;
    }
  }

  if (tdsApplicable !== undefined && tdsApplicable !== '' && tdsApplicable !== 'all') {
    filter.tdsApplicable = tdsApplicable === 'true' || tdsApplicable === true;
  }

  if (search && search.trim()) {
    const escaped = escapeRegex(search.trim());
    andConditions.push({
      $or: [
        { serviceCode: { $regex: escaped, $options: 'i' } },
        { serviceName: { $regex: escaped, $options: 'i' } },
        { serviceType: { $regex: escaped, $options: 'i' } },
        { serviceTypeCode: { $regex: escaped, $options: 'i' } },
        { serviceNature: { $regex: escaped, $options: 'i' } },
        { remarks: { $regex: escaped, $options: 'i' } },
      ],
    });
  }

  if (andConditions.length > 0) {
    filter.$and = andConditions;
  }

  const numPage = Math.max(1, parseInt(page, 10) || 1);
  const numLimit = Math.max(1, parseInt(limit, 10) || 25);
  const skip = (numPage - 1) * numLimit;
  const resolvedSortBy = ALLOWED_SORT_FIELDS.has(sortBy) ? sortBy : 'createdAt';
  const sortDirection = String(sortOrder).toLowerCase() === 'asc' ? 1 : -1;

  const [items, totalCount] = await Promise.all([
    ServiceChargeOther.find(filter)
      .populate('branch', 'name code city isPrimary')
      .populate('expenseAccount', 'name code accountType')
      .populate('serviceProvider', 'name code accountType phone')
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsConfiguration', 'ruleName documentNumber tdsNature tdsPercentage thresholdAmount')
      .sort({ [resolvedSortBy]: sortDirection })
      .skip(skip)
      .limit(numLimit)
      .lean(),
    ServiceChargeOther.countDocuments(filter),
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

