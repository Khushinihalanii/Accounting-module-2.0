import mongoose from 'mongoose';
import InterestRule from '../models/InterestRule.js';
import InterestPosting from '../models/InterestPosting.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import Company from '../models/Company.js';
import * as voucherService from './voucherService.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { escapeRegex } from '../utils/regex.js';

function interestError(message, code = 'VALIDATION_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

/** Whole number of days, 0 allowed; blank means `blank`. */
function parseDays(value, label, blank = 0) {
  if (value === undefined || value === null || value === '') return blank;
  const days = Number(value);
  if (!Number.isInteger(days) || days < 0 || days > 3650) {
    throw interestError(`${label} must be a whole number of days between 0 and 3650.`);
  }
  return days;
}

/**
 * Two active rules for the same party, group or company-wide default must not cover the
 * same dates, otherwise the rate used would be arbitrary.
 */
async function assertNoConflictingRule(companyId, rule, excludeId = null) {
  if (rule.status !== 'active') return;
  const existing = await InterestRule.findOne({
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
    company: companyId,
    interestType: rule.interestType,
    ledger: rule.ledger || null,
    group: rule.group || null,
    status: 'active',
    ...(rule.effectiveTo ? { effectiveFrom: { $lte: rule.effectiveTo } } : {}),
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: rule.effectiveFrom } }],
  });
  if (existing) {
    const target = rule.ledger ? 'this party ledger' : rule.group ? 'this accounting group' : 'all parties of this type';
    throw interestError(
      `An active interest rule ("${existing.name}") already applies to ${target} in the same period. Please deactivate that rule or set an effective end date to prevent conflicting interest rates.`,
      'DUPLICATE_TARGET_RULE'
    );
  }
}

/**
 * =========================================================================
 * 1. INTEREST RULES MANAGEMENT (CRUD)
 * =========================================================================
 */

/**
 * Create a new interest rule
 */
export async function createInterestRule(companyId, data, userId = null) {
  const {
    name,
    interestType = 'receivable',
    ledger,
    group,
    rate,
    ratePeriod = 'yearly',
    calculationMethod = 'simple',
    gracePeriod = 0,
    gracePeriodTreatment = 'deduct_grace_period',
    calculateOn = 'bill_wise',
    defaultCreditPeriod = 30,
    effectiveFrom = new Date(),
    effectiveTo,
    interestLedger,
    status = 'active',
    description = '',
  } = data;

  const trimmedName = (name || '').trim();
  if (!trimmedName) {
    const err = new Error('Interest Rule name is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Prevent accidental duplicate rule names in this company and interest type
  const escapedName = trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const existingSameName = await InterestRule.findOne({
    company: companyId,
    interestType,
    name: { $regex: new RegExp(`^${escapedName}$`, 'i') },
  });
  if (existingSameName) {
    const err = new Error(`An interest rule with the name "${trimmedName}" already exists for this company and interest type.`);
    err.code = 'DUPLICATE_RULE_NAME';
    err.statusCode = 400;
    throw err;
  }

  const numRate = Number(rate);
  if (isNaN(numRate) || numRate < 0) {
    const err = new Error('Interest rate must be a non-negative number.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Validate dates
  if (!effectiveFrom) {
    const err = new Error('Effective from date is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }
  const fromDate = new Date(effectiveFrom);
  if (isNaN(fromDate.getTime())) {
    const err = new Error('Effective from date is invalid.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }
  let toDate = null;
  if (effectiveTo) {
    toDate = new Date(effectiveTo);
    if (isNaN(toDate.getTime())) {
      const err = new Error('Effective to date is invalid.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    if (toDate < fromDate) {
      const err = new Error('Effective To date cannot be earlier than Effective From date.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
  }

  // Validate ledger if provided
  if (ledger) {
    const ledgerDoc = await Ledger.findOne({ _id: ledger, company: companyId });
    if (!ledgerDoc) {
      const err = new Error('Selected party ledger not found in this company.');
      err.code = 'LEDGER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
  }

  // Validate group if provided
  if (group) {
    const groupDoc = await AccountingGroup.findOne({ _id: group, company: companyId });
    if (!groupDoc) {
      const err = new Error('Selected accounting group not found in this company.');
      err.code = 'GROUP_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
  }

  // Validate interest ledger if provided
  if (interestLedger) {
    const intLedgerDoc = await Ledger.findOne({ _id: interestLedger, company: companyId }).populate('group');
    if (!intLedgerDoc) {
      const err = new Error('Selected default interest booking ledger not found in this company.');
      err.code = 'INTEREST_LEDGER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }

    const intLedgerName = (intLedgerDoc.name || '').toLowerCase();
    if (intLedgerName.includes('tds') || intLedgerName.includes('tax deducted') || intLedgerDoc.accountType === 'Bank' || intLedgerDoc.accountType === 'Cash') {
      const err = new Error('TDS Payable, Bank, or Cash accounts cannot be selected as the default interest booking income/expense ledger.');
      err.code = 'INVALID_BOOKING_LEDGER';
      err.statusCode = 400;
      throw err;
    }

    const groupNature = intLedgerDoc.group?.nature;
    if (interestType === 'receivable' && groupNature === 'Expenses') {
      const err = new Error('For customer receivable interest, the booking ledger should typically be an Income ledger (such as Interest Received A/c), not an Expense ledger.');
      err.code = 'INVALID_BOOKING_LEDGER_NATURE';
      err.statusCode = 400;
      throw err;
    }
    if (interestType === 'payable' && groupNature === 'Income') {
      const err = new Error('For vendor payable interest, the booking ledger should typically be an Expense ledger (such as Interest Paid A/c), not an Income ledger.');
      err.code = 'INVALID_BOOKING_LEDGER_NATURE';
      err.statusCode = 400;
      throw err;
    }
  }

  const rule = new InterestRule({
    company: companyId,
    name: trimmedName,
    interestType,
    ledger: ledger || null,
    group: group || null,
    rate: numRate,
    ratePeriod,
    calculationMethod,
    gracePeriod: parseDays(gracePeriod, 'Grace period'),
    gracePeriodTreatment,
    calculateOn,
    defaultCreditPeriod: parseDays(defaultCreditPeriod, 'Default credit period', 30),
    effectiveFrom: fromDate,
    effectiveTo: toDate,
    interestLedger: interestLedger || null,
    status,
    description: (description || '').trim(),
    createdBy: userId,
    updatedBy: userId,
  });

  await assertNoConflictingRule(companyId, rule);
  await rule.save();

  return await InterestRule.findById(rule._id)
    .populate('ledger', 'name code accountType')
    .populate('group', 'name code nature')
    .populate('interestLedger', 'name code')
    .lean();
}

/**
 * Get list of interest rules with pagination and filters
 */
export async function getInterestRules(companyId, query = {}) {
  const {
    interestType,
    status,
    search,
    page = 1,
    limit = 50,
  } = query;

  const filter = { company: new mongoose.Types.ObjectId(companyId) };

  if (interestType && interestType !== 'all') {
    filter.interestType = interestType;
  }

  if (status && status !== 'all') {
    filter.status = status;
  }

  if (search && search.trim()) {
    const regex = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: regex }, { description: regex }];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const [rules, totalCount] = await Promise.all([
    InterestRule.find(filter)
      .populate('ledger', 'name code accountType')
      .populate('group', 'name code nature')
      .populate('interestLedger', 'name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    InterestRule.countDocuments(filter),
  ]);

  // Aggregate stats
  const stats = await InterestRule.aggregate([
    { $match: { company: new mongoose.Types.ObjectId(companyId) } },
    {
      $group: {
        _id: null,
        totalRules: { $sum: 1 },
        activeRules: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        receivableRules: { $sum: { $cond: [{ $eq: ['$interestType', 'receivable'] }, 1, 0] } },
        payableRules: { $sum: { $cond: [{ $eq: ['$interestType', 'payable'] }, 1, 0] } },
      },
    },
  ]);

  const summary = stats[0] || {
    totalRules: 0,
    activeRules: 0,
    receivableRules: 0,
    payableRules: 0,
  };

  return {
    rules,
    pagination: {
      total: totalCount,
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(totalCount / limitNum),
    },
    summary,
  };
}

/**
 * Get single rule by ID
 */
export async function getInterestRuleById(companyId, ruleId) {
  if (!mongoose.Types.ObjectId.isValid(ruleId)) {
    const err = new Error('Invalid interest rule ID.');
    err.code = 'INVALID_RULE_ID';
    err.statusCode = 400;
    throw err;
  }

  const rule = await InterestRule.findOne({ _id: ruleId, company: companyId })
    .populate('ledger', 'name code accountType')
    .populate('group', 'name code nature')
    .populate('interestLedger', 'name code')
    .lean();

  if (!rule) {
    const err = new Error('Interest rule not found.');
    err.code = 'RULE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  return rule;
}

/**
 * Update an existing interest rule
 */
export async function updateInterestRule(companyId, ruleId, data, userId = null) {
  const rule = await InterestRule.findOne({ _id: ruleId, company: companyId });
  if (!rule) {
    const err = new Error('Interest rule not found.');
    err.code = 'RULE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // Name check & duplicate prevention
  if (data.name !== undefined) {
    const trimmedName = data.name.trim();
    if (!trimmedName) {
      const err = new Error('Interest Rule name cannot be empty.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    const escapedName = trimmedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existingSameName = await InterestRule.findOne({
      _id: { $ne: rule._id },
      company: companyId,
      interestType: data.interestType || rule.interestType,
      name: { $regex: new RegExp(`^${escapedName}$`, 'i') },
    });
    if (existingSameName) {
      const err = new Error(`An interest rule with the name "${trimmedName}" already exists for this company.`);
      err.code = 'DUPLICATE_RULE_NAME';
      err.statusCode = 400;
      throw err;
    }
    rule.name = trimmedName;
  }

  // Interest Type check
  if (data.interestType !== undefined) {
    rule.interestType = data.interestType;
  }

  // Rate check
  if (data.rate !== undefined) {
    const numRate = Number(data.rate);
    if (isNaN(numRate) || numRate < 0) {
      const err = new Error('Interest rate must be a non-negative number.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    rule.rate = numRate;
  }

  // Ledger validation
  if (data.ledger !== undefined) {
    if (data.ledger) {
      const ledgerDoc = await Ledger.findOne({ _id: data.ledger, company: companyId });
      if (!ledgerDoc) {
        const err = new Error('Selected party ledger not found in this company.');
        err.code = 'LEDGER_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      rule.ledger = data.ledger;
      rule.group = null;
    } else {
      rule.ledger = null;
    }
  }

  // Group validation
  if (data.group !== undefined) {
    if (data.group) {
      const groupDoc = await AccountingGroup.findOne({ _id: data.group, company: companyId });
      if (!groupDoc) {
        const err = new Error('Selected accounting group not found in this company.');
        err.code = 'GROUP_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      rule.group = data.group;
      rule.ledger = null;
    } else {
      rule.group = null;
    }
  }

  // Dates validation
  const effectiveFromVal = data.effectiveFrom !== undefined ? new Date(data.effectiveFrom) : rule.effectiveFrom;
  let effectiveToVal = rule.effectiveTo;
  if (data.effectiveTo !== undefined) {
    effectiveToVal = data.effectiveTo ? new Date(data.effectiveTo) : null;
  }
  if (effectiveToVal && effectiveFromVal && effectiveToVal < effectiveFromVal) {
    const err = new Error('Effective To date cannot be earlier than Effective From date.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }
  if (data.effectiveFrom !== undefined) rule.effectiveFrom = effectiveFromVal;
  if (data.effectiveTo !== undefined) rule.effectiveTo = effectiveToVal;

  // Interest Ledger validation
  if (data.interestLedger !== undefined) {
    if (data.interestLedger) {
      const intLedgerDoc = await Ledger.findOne({ _id: data.interestLedger, company: companyId }).populate('group');
      if (!intLedgerDoc) {
        const err = new Error('Selected default interest booking ledger not found in this company.');
        err.code = 'INTEREST_LEDGER_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      const intLedgerName = (intLedgerDoc.name || '').toLowerCase();
      if (intLedgerName.includes('tds') || intLedgerName.includes('tax deducted') || intLedgerDoc.accountType === 'Bank' || intLedgerDoc.accountType === 'Cash') {
        const err = new Error('TDS Payable, Bank, or Cash accounts cannot be selected as the interest booking income/expense ledger.');
        err.code = 'INVALID_BOOKING_LEDGER';
        err.statusCode = 400;
        throw err;
      }
      const targetType = data.interestType || rule.interestType;
      const groupNature = intLedgerDoc.group?.nature;
      if (targetType === 'receivable' && groupNature === 'Expenses') {
        const err = new Error('For customer receivable interest, the booking ledger should typically be an Income ledger (such as Interest Received A/c), not an Expense ledger.');
        err.code = 'INVALID_BOOKING_LEDGER_NATURE';
        err.statusCode = 400;
        throw err;
      }
      if (targetType === 'payable' && groupNature === 'Income') {
        const err = new Error('For vendor payable interest, the booking ledger should typically be an Expense ledger (such as Interest Paid A/c), not an Income ledger.');
        err.code = 'INVALID_BOOKING_LEDGER_NATURE';
        err.statusCode = 400;
        throw err;
      }
      rule.interestLedger = data.interestLedger;
    } else {
      rule.interestLedger = null;
    }
  }

  if (data.ratePeriod !== undefined) rule.ratePeriod = data.ratePeriod;
  if (data.calculationMethod !== undefined) rule.calculationMethod = data.calculationMethod;
  if (data.gracePeriod !== undefined) rule.gracePeriod = parseDays(data.gracePeriod, 'Grace period');
  if (data.gracePeriodTreatment !== undefined) rule.gracePeriodTreatment = data.gracePeriodTreatment;
  if (data.calculateOn !== undefined) rule.calculateOn = data.calculateOn;
  if (data.defaultCreditPeriod !== undefined) {
    rule.defaultCreditPeriod = parseDays(data.defaultCreditPeriod, 'Default credit period', 30);
  }
  if (data.status !== undefined) rule.status = data.status;
  if (data.description !== undefined) rule.description = (data.description || '').trim();

  rule.updatedBy = userId;
  await assertNoConflictingRule(companyId, rule, rule._id);
  await rule.save();

  return await InterestRule.findById(rule._id)
    .populate('ledger', 'name code accountType')
    .populate('group', 'name code nature')
    .populate('interestLedger', 'name code')
    .lean();
}

/**
 * Delete an interest rule
 */
export async function deleteInterestRule(companyId, ruleId) {
  const rule = await InterestRule.findOne({ _id: ruleId, company: companyId });
  if (!rule) {
    const err = new Error('Interest rule not found.');
    err.code = 'RULE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  await InterestRule.deleteOne({ _id: rule._id });
  return { success: true, message: `Interest rule "${rule.name}" successfully deleted.` };
}

/**
 * =========================================================================
 * 2. BILL-WISE OVERDUE RESOLUTION & INTEREST CALCULATION ENGINE
 * =========================================================================
 */

/**
 * Helper to determine interest rule applicable for a ledger
 */
export async function resolveApplicableRule(companyId, ledgerDoc, asOfDate = new Date()) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const ledgerId = ledgerDoc._id;
  const groupId = ledgerDoc.group?._id || ledgerDoc.group;

  // 1. Direct ledger rule
  let rule = await InterestRule.findOne({
    company: compId,
    ledger: ledgerId,
    status: 'active',
    effectiveFrom: { $lte: asOfDate },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: asOfDate } }],
  }).populate('interestLedger', 'name code');

  if (rule) return rule;

  // 2. Group-level rule
  if (groupId) {
    rule = await InterestRule.findOne({
      company: compId,
      group: groupId,
      status: 'active',
      effectiveFrom: { $lte: asOfDate },
      $or: [{ effectiveTo: null }, { effectiveTo: { $gte: asOfDate } }],
    }).populate('interestLedger', 'name code');

    if (rule) return rule;
  }

  // 3. General company default rule based on ledger accountType / group nature
  const isDebtor =
    ledgerDoc.accountType === 'Customer' ||
    (ledgerDoc.group?.nature === 'Assets');

  const defaultType = isDebtor ? 'receivable' : 'payable';

  rule = await InterestRule.findOne({
    company: compId,
    ledger: null,
    group: null,
    interestType: defaultType,
    status: 'active',
    effectiveFrom: { $lte: asOfDate },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: asOfDate } }],
  })
    .sort({ effectiveFrom: -1, createdAt: -1 })
    .populate('interestLedger', 'name code');

  return rule;
}

/**
 * Calculate simple interest for given principal, rate, ratePeriod and overdueDays
 */
export function computeSimpleInterest(principal, rate, ratePeriod, overdueDays) {
  if (principal <= 0 || rate <= 0 || overdueDays <= 0) {
    return 0;
  }

  let dailyRate = 0;
  if (ratePeriod === 'daily') {
    dailyRate = rate / 100;
  } else if (ratePeriod === 'monthly') {
    dailyRate = (rate / 100) / 30; // 30-day month convention
  } else {
    // Yearly: 365-day year standard
    dailyRate = (rate / 100) / 365;
  }

  const interest = principal * dailyRate * overdueDays;
  return Math.round(interest * 100) / 100;
}

function belongsToBranchScope(branchScope, branchId) {
  if (!branchScope?.isFiltered) return true;
  const wanted = (branchScope.branchIds || []).map((id) => (id ? String(id) : ''));
  return wanted.includes(branchId ? String(branchId) : '');
}

/**
 * Main Interest Calculation Service
 */
export async function calculateInterest(companyId, options = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    asOfDate: rawAsOfDate,
    fromDate: rawFromDate,
    toDate: rawToDate,
    interestType = 'all', // 'receivable' | 'payable' | 'all'
    partyLedgerId,
    financialYear,
    search,
    _branchScope: branchScope,
  } = options;

  const asOfDate = rawAsOfDate ? new Date(rawAsOfDate) : (rawToDate ? new Date(rawToDate) : new Date());
  asOfDate.setHours(23, 59, 59, 999);
  const billsFrom = rawFromDate ? new Date(rawFromDate) : null;
  if (isNaN(asOfDate.getTime()) || (billsFrom && isNaN(billsFrom.getTime()))) {
    throw interestError('Please enter valid calculation dates.');
  }
  if (partyLedgerId && partyLedgerId !== 'all' && !mongoose.Types.ObjectId.isValid(partyLedgerId)) {
    throw interestError('Please select a valid party ledger.');
  }

  // 1. Fetch Company details
  const company = await Company.findById(companyId).lean();
  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // 2. Identify candidate party ledgers
  const ledgerFilter = { company: compId, isActive: true };

  if (partyLedgerId && partyLedgerId !== 'all') {
    ledgerFilter._id = new mongoose.Types.ObjectId(partyLedgerId);
  } else {
    // Look up Customer/Debtor and Vendor/Creditor ledgers
    const accountTypes = [];
    if (interestType === 'receivable' || interestType === 'all') {
      accountTypes.push('Customer');
    }
    if (interestType === 'payable' || interestType === 'all') {
      accountTypes.push('Vendor');
    }

    // Also include ledgers under Sundry Debtors / Creditors groups
    const partyGroups = await AccountingGroup.find({
      company: compId,
      name: { $in: [/^sundry debtors/i, /^sundry creditors/i, /^debtors/i, /^creditors/i, /^loans/i] },
    }).select('_id').lean();

    const groupIds = partyGroups.map((g) => g._id);

    ledgerFilter.$or = [
      { accountType: { $in: accountTypes } },
      { group: { $in: groupIds } },
    ];
  }

  if (search && search.trim()) {
    const sRegex = new RegExp(escapeRegex(search), 'i');
    ledgerFilter.$and = [{ $or: [{ name: sRegex }, { code: sRegex }] }];
  }

  const candidateLedgers = await Ledger.find(ledgerFilter)
    .populate('group', 'name code nature parent')
    .lean();

  const reportItems = [];
  let grandTotalPrincipal = 0;
  let grandTotalInterest = 0;
  let overdueBillsCount = 0;
  const overduePartiesSet = new Set();

  // 3. Process each party ledger
  for (const party of candidateLedgers) {
    // Resolve applicable interest rule
    const rule = await resolveApplicableRule(companyId, party, asOfDate);
    if (!rule) {
      // If no interest rule applies to this party, skip calculation
      continue;
    }

    // Check if rule's interestType matches requested filter
    if (interestType !== 'all' && rule.interestType !== interestType) {
      continue;
    }

    const isReceivable = rule.interestType === 'receivable';
    // For receivable: invoice is Dr, payment is Cr
    // For payable: invoice is Cr, payment is Dr
    const invoiceEntryType = isReceivable ? 'Dr' : 'Cr';
    const paymentEntryType = isReceivable ? 'Cr' : 'Dr';

    // Query all posted vouchers containing this party up to asOfDate
    const voucherQuery = {
      company: compId,
      status: 'posted',
      date: { $lte: asOfDate },
      'entries.ledger': party._id,
    };

    const vouchers = await Voucher.find(voucherQuery)
      .populate('voucherType', 'name category')
      .sort({ date: 1, createdAt: 1 })
      .lean();

    if (vouchers.length === 0) continue;

    // Retrieve any already-posted interest vouchers for this party to prevent duplicate calculation
    const existingPostings = await InterestPosting.find({
      company: compId,
      partyLedger: party._id,
      status: 'posted',
    }).lean();
    const interestVoucherIds = new Set(existingPostings.map((p) => p.voucher.toString()));

    // Collect Invoices and Payments
    const openBills = [];
    const payments = [];

    for (const v of vouchers) {
      const vDate = new Date(v.date);
      for (const entry of v.entries) {
        if (entry.ledger.toString() !== party._id.toString()) continue;

        const amount = Number(entry.amount) || 0;
        if (amount <= 0) continue;

        if (entry.type === invoiceEntryType) {
          // An invoice / debit / credit bill
          const billRef = (v.referenceNumber && v.referenceNumber.trim())
            ? v.referenceNumber.trim()
            : v.voucherNumber;

          const creditDays = party.defaultCreditPeriod || rule.defaultCreditPeriod || 0;
          const refDate = v.referenceDate ? new Date(v.referenceDate) : vDate;
          const dueDate = new Date(refDate.getTime() + creditDays * 86400000);

          openBills.push({
            billReference: billRef,
            voucherId: v._id,
            voucherNumber: v.voucherNumber,
            voucherType: v.voucherType?.name || 'Voucher',
            branch: v.branch || null,
            voucherDate: vDate,
            // Simple interest: earlier interest charges take payments but earn no interest
            isInterestCharge: interestVoucherIds.has(v._id.toString()),
            billDate: refDate,
            dueDate,
            originalAmount: amount,
            settledAmount: 0,
            remainingPrincipal: amount,
            settlementRecords: [],
          });
        } else if (entry.type === paymentEntryType) {
          // A receipt / payment / adjustment
          const pRef = (v.referenceNumber && v.referenceNumber.trim()) ? v.referenceNumber.trim() : null;
          payments.push({
            paymentDate: vDate,
            amount,
            reference: pRef,
            voucherNumber: v.voucherNumber,
          });
        }
      }
    }

    if (openBills.length === 0) continue;

    // Reconcile payments against bills (Specific reference match first, then FIFO)
    for (const p of payments) {
      let unappliedPayment = p.amount;

      // 1. Try specific reference match
      if (p.reference) {
        const matchedBill = openBills.find(
          (b) => b.billReference.toLowerCase() === p.reference.toLowerCase() && b.remainingPrincipal > 0
        );
        if (matchedBill) {
          const alloc = Math.min(unappliedPayment, matchedBill.remainingPrincipal);
          matchedBill.settledAmount += alloc;
          matchedBill.remainingPrincipal -= alloc;
          matchedBill.settlementRecords.push({ date: p.paymentDate, amount: alloc });
          unappliedPayment -= alloc;
        }
      }

      // 2. FIFO settlement for remaining unapplied amount
      if (unappliedPayment > 0) {
        for (const bill of openBills) {
          if (bill.remainingPrincipal > 0 && unappliedPayment > 0) {
            const alloc = Math.min(unappliedPayment, bill.remainingPrincipal);
            bill.settledAmount += alloc;
            bill.remainingPrincipal -= alloc;
            bill.settlementRecords.push({ date: p.paymentDate, amount: alloc });
            unappliedPayment -= alloc;
          }
        }
      }
    }

    // Different bills can share a reference, so match by bill voucher; the reference is
    // used only for postings that did not record one
    const postingsForBill = (bill) =>
      existingPostings.filter((p) =>
        p.sourceVoucher
          ? p.sourceVoucher.toString() === bill.voucherId.toString()
          : p.billReference.toLowerCase() === bill.billReference.toLowerCase()
      );

    // Date and branch only select which bills are shown; payments were matched above
    // against all bills so the balances stay right
    const reportBills = openBills.filter(
      (b) =>
        !b.isInterestCharge &&
        (!billsFrom || b.voucherDate >= billsFrom) &&
        belongsToBranchScope(branchScope, b.branch)
    );

    // Now compute interest for each bill
    for (const bill of reportBills) {
      const principal = Math.round(bill.remainingPrincipal * 100) / 100;
      const dueDate = bill.dueDate;

      // Calculate days past due as on asOfDate
      const diffMs = asOfDate.getTime() - dueDate.getTime();
      const rawOverdueDays = Math.floor(diffMs / 86400000);

      let effectiveOverdueDays = 0;
      let status = 'Current';

      if (rawOverdueDays <= 0) {
        status = 'Not Due';
      } else if (rawOverdueDays <= rule.gracePeriod) {
        status = 'In Grace Period';
      } else {
        // Exceeded grace period
        status = 'Overdue';
        if (rule.gracePeriodTreatment === 'deduct_grace_period') {
          effectiveOverdueDays = rawOverdueDays - rule.gracePeriod;
        } else {
          effectiveOverdueDays = rawOverdueDays;
        }
      }

      // Check if interest for this bill has already been posted
      const prevPosts = postingsForBill(bill);

      // Determine already posted cut-off date
      let maxPostedToDate = null;
      for (const p of prevPosts) {
        if (!maxPostedToDate || new Date(p.toDate) > maxPostedToDate) {
          maxPostedToDate = new Date(p.toDate);
        }
      }

      if (maxPostedToDate) {
        const asOfDateDay = new Date(asOfDate.getFullYear(), asOfDate.getMonth(), asOfDate.getDate());
        const maxPostedDay = new Date(maxPostedToDate.getFullYear(), maxPostedToDate.getMonth(), maxPostedToDate.getDate());

        if (asOfDateDay <= maxPostedDay) {
          // Already posted up to or on this date
          effectiveOverdueDays = 0;
          status = 'Already Posted';
        } else {
          // Charge interest only for days elapsed since maxPostedDay
          const elapsedMs = asOfDateDay.getTime() - maxPostedDay.getTime();
          const elapsedDays = Math.floor(elapsedMs / 86400000);
          effectiveOverdueDays = Math.min(effectiveOverdueDays, Math.max(0, elapsedDays));
          status = 'Partially Posted';
        }
      }

      if (principal <= 0) {
        status = 'Settled';
        effectiveOverdueDays = 0;
      }

      // Compute calculated interest amount
      const interestAmount = computeSimpleInterest(
        principal,
        rule.rate,
        rule.ratePeriod,
        effectiveOverdueDays
      );

      if (status === 'Overdue' || status === 'Partially Posted') {
        overdueBillsCount++;
        overduePartiesSet.add(party._id.toString());
      }

      grandTotalPrincipal += principal;
      grandTotalInterest += interestAmount;

      reportItems.push({
        id: `${party._id}_${bill.billReference}_${bill.voucherId}`,
        party: {
          _id: party._id,
          name: party.name,
          code: party.code || '',
          accountType: party.accountType,
          groupName: party.group?.name || '',
        },
        billReference: bill.billReference,
        voucherId: bill.voucherId,
        voucherNumber: bill.voucherNumber,
        voucherType: bill.voucherType,
        branch: bill.branch,
        chargedUpTo: maxPostedToDate,
        billDate: bill.billDate,
        dueDate: bill.dueDate,
        originalAmount: bill.originalAmount,
        settledAmount: bill.settledAmount,
        outstandingPrincipal: principal,
        rate: rule.rate,
        ratePeriod: rule.ratePeriod,
        gracePeriod: rule.gracePeriod,
        gracePeriodTreatment: rule.gracePeriodTreatment,
        rawOverdueDays: Math.max(0, rawOverdueDays),
        effectiveOverdueDays,
        interestAmount,
        interestType: rule.interestType,
        rule: {
          _id: rule._id,
          name: rule.name,
          interestLedger: rule.interestLedger,
        },
        status,
        asOfDate,
      });
    }
  }

  // Summary aggregation by party
  const partySummaryMap = new Map();
  for (const item of reportItems) {
    const pId = item.party._id.toString();
    if (!partySummaryMap.has(pId)) {
      partySummaryMap.set(pId, {
        party: item.party,
        interestType: item.interestType,
        totalPrincipal: 0,
        totalInterest: 0,
        billCount: 0,
        overdueCount: 0,
        bills: [],
      });
    }
    const ps = partySummaryMap.get(pId);
    ps.totalPrincipal += item.outstandingPrincipal;
    ps.totalInterest += item.interestAmount;
    ps.billCount += 1;
    if (item.status === 'Overdue' || item.status === 'Partially Posted') {
      ps.overdueCount += 1;
    }
    ps.bills.push(item);
  }

  const partySummaries = Array.from(partySummaryMap.values()).map((ps) => ({
    ...ps,
    totalPrincipal: Math.round(ps.totalPrincipal * 100) / 100,
    totalInterest: Math.round(ps.totalInterest * 100) / 100,
  }));

  return {
    asOfDate,
    interestType,
    financialYear: financialYear || 'All Fiscal Years',
    reportItems,
    partySummaries,
    summary: {
      totalPrincipal: Math.round(grandTotalPrincipal * 100) / 100,
      totalInterest: Math.round(grandTotalInterest * 100) / 100,
      overdueBillsCount,
      totalBillsCount: reportItems.length,
      overduePartiesCount: overduePartiesSet.size,
      totalPartiesCount: partySummaryMap.size,
    },
  };
}

/**
 * =========================================================================
 * 3. ACCOUNTING INTEGRATION: VOUCHER POSTING & AUDIT TRACEABILITY
 * =========================================================================
 */

/**
 * Finds the ledger interest is booked to when the rule names none, creating the standard
 * one on first use. Only ledgers of the right nature qualify, so income can never land in
 * "Interest Paid".
 */
async function resolveDefaultInterestLedger(compId, isReceivable) {
  const nature = isReceivable ? 'Income' : 'Expenses';
  const preferred = isReceivable ? /interest (received|income)/i : /interest (paid|expense)/i;
  const candidates = (
    await Ledger.find({ company: compId, isActive: true, name: /interest/i }).populate('group', 'nature')
  ).filter((l) => l.group?.nature === nature && !/tds|tax deducted/i.test(l.name));
  const existing = candidates.find((l) => preferred.test(l.name)) || candidates[0];
  if (existing) return existing;

  const group = await AccountingGroup.findOne({
    company: compId,
    name: { $in: isReceivable ? [/indirect incomes/i, /^income/i] : [/indirect expenses/i, /^expense/i] },
  });
  if (!group) {
    throw interestError(
      `No interest ${isReceivable ? 'income' : 'expense'} ledger found to book interest. Please create an "Interest Received" or "Interest Paid" ledger first.`,
      'INTEREST_LEDGER_MISSING'
    );
  }
  return Ledger.create({
    company: compId,
    name: isReceivable ? 'Interest Received A/c' : 'Interest Paid A/c',
    code: isReceivable ? 'INT-REC-01' : 'INT-PAID-01',
    group: group._id,
    accountType: 'General Ledger',
  });
}

/**
 * Recalculates the interest of the selected bills on the server. The amounts shown to the
 * user are only compared with it, never booked.
 */
async function recalculateSelectedBills(companyId, items, asOfDate, branchScope) {
  const calculated = new Map();
  const selected = new Map();

  for (const item of items) {
    const partyId = String(item.partyId || item.party?._id || '');
    if (!mongoose.Types.ObjectId.isValid(partyId)) {
      throw interestError('Every selected bill must have a valid party.');
    }
    if (!calculated.has(partyId)) {
      const result = await calculateInterest(companyId, {
        asOfDate,
        partyLedgerId: partyId,
        _branchScope: branchScope,
      });
      calculated.set(partyId, result.reportItems);
    }

    const matches = calculated.get(partyId).filter((bill) =>
      item.voucherId
        ? String(bill.voucherId) === String(item.voucherId)
        : bill.billReference === item.billReference
    );
    const label = `Bill "${item.billReference || item.voucherId || ''}"`;
    if (matches.length === 0) throw interestError(`${label} was not found for this party.`, 'BILL_NOT_FOUND', 404);
    if (matches.length > 1) {
      throw interestError(`${label} matches more than one bill. Please recalculate and select it again.`);
    }

    const bill = matches[0];
    if (bill.interestAmount <= 0) {
      throw interestError(
        bill.status === 'Already Posted'
          ? `Interest on ${label} is already posted up to this date.`
          : `${label} has no interest to charge (${bill.status}).`,
        'NO_INTEREST_DUE',
        409
      );
    }
    if (item.interestAmount !== undefined && Math.abs(Number(item.interestAmount) - bill.interestAmount) >= 0.01) {
      throw interestError(
        `Interest on ${label} is now ₹${bill.interestAmount.toFixed(2)}. Please recalculate and review it before posting.`,
        'INTEREST_CHANGED',
        409
      );
    }
    selected.set(bill.id, bill);
  }

  return [...selected.values()];
}

/**
 * Generate accounting voucher (Debit Note / Credit Note / Journal) for reviewed interest items
 */
export async function postInterestVoucher(companyId, payload, userId = null, branchScope = null) {
  return withCompanyBooksLock(companyId, () => postInterestVoucherLocked(companyId, payload, userId, branchScope));
}

async function postInterestVoucherLocked(companyId, payload, userId, branchScope) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { items = [], voucherTypeId, interestLedgerId, narration: userNarration = '' } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    throw interestError('Please select at least one interest item to post.');
  }

  const company = await Company.findById(companyId).lean();
  const voucherDate = voucherService.resolveVoucherDate(company, payload.voucherDate);
  const asOfDate = new Date(payload.asOfDate || items[0].toDate || items[0].asOfDate || voucherDate);
  if (isNaN(asOfDate.getTime())) throw interestError('Please enter a valid calculation date.');

  const bills = await recalculateSelectedBills(companyId, items, asOfDate, branchScope);

  let customLedger = null;
  if (interestLedgerId) {
    customLedger = await Ledger.findOne({ _id: interestLedgerId, company: compId });
    if (!customLedger) throw interestError('Specified interest ledger not found.', 'LEDGER_NOT_FOUND', 404);
  }

  // One voucher per party, bill branch and booking ledger
  const defaultLedgers = {};
  const groups = new Map();
  for (const bill of bills) {
    let ledger = customLedger || bill.rule.interestLedger;
    if (!ledger) {
      defaultLedgers[bill.interestType] ||= await resolveDefaultInterestLedger(
        compId,
        bill.interestType === 'receivable'
      );
      ledger = defaultLedgers[bill.interestType];
    }
    const key = [bill.party._id, bill.interestType, bill.branch || '', ledger._id].join('_');
    if (!groups.has(key)) {
      groups.set(key, { party: bill.party, interestType: bill.interestType, branch: bill.branch, ledger, bills: [] });
    }
    groups.get(key).bills.push(bill);
  }

  const createdVouchers = [];
  const createdPostings = [];

  try {
    for (const group of groups.values()) {
      const isReceivable = group.interestType === 'receivable';

      // Debit Note for Receivables, Credit Note for Payables, or Journal
      const targetVoucherType =
        (voucherTypeId && (await VoucherType.findOne({ _id: voucherTypeId, company: compId }))) ||
        (await VoucherType.findOne({ company: compId, category: isReceivable ? 'Debit Note' : 'Credit Note' })) ||
        (await VoucherType.findOne({ company: compId, category: 'Journal' }));
      if (!targetVoucherType) {
        throw interestError(
          'No valid voucher type (Debit Note / Credit Note / Journal) found to post interest.',
          'VOUCHER_TYPE_NOT_FOUND'
        );
      }

      const total = Math.round(group.bills.reduce((sum, b) => sum + b.interestAmount, 0) * 100) / 100;
      const allRefs = group.bills.map((b) => b.billReference).join(', ');
      const billRefs = allRefs.length > 200 ? `${allRefs.slice(0, 200)}... (${group.bills.length} bills)` : allRefs;
      const defaultNarration = isReceivable
        ? `Interest charged on overdue bills (${billRefs}) for ${group.party.name}.`
        : `Interest expense booked on overdue bills (${billRefs}) for ${group.party.name}.`;
      const narration = userNarration
        ? `${String(userNarration).trim().slice(0, 400)} [${defaultNarration}]`
        : defaultNarration;

      const partyRow = {
        ledger: group.party._id,
        type: isReceivable ? 'Dr' : 'Cr',
        amount: total,
        narration: `Interest ${isReceivable ? 'receivable' : 'payable'} on overdue bills: ${billRefs}`,
      };
      const interestRow = {
        ledger: group.ledger._id,
        type: isReceivable ? 'Cr' : 'Dr',
        amount: total,
        narration: isReceivable
          ? `Interest income from ${group.party.name}`
          : `Interest expense on overdue bills: ${billRefs}`,
      };

      const voucher = await voucherService.createVoucher(
        companyId,
        {
          voucherTypeId: targetVoucherType._id,
          branch: group.branch,
          date: voucherDate,
          referenceNumber: `INT-${Date.now().toString().slice(-6)}`,
          referenceDate: voucherDate,
          narration,
          status: 'posted',
          entries: isReceivable ? [partyRow, interestRow] : [interestRow, partyRow],
        },
        userId
      );
      createdVouchers.push(voucher);

      // Record InterestPosting audit trails to maintain traceability and prevent duplicate postings
      for (const bill of group.bills) {
        createdPostings.push(
          await InterestPosting.create({
            company: compId,
            partyLedger: group.party._id,
            interestRule: bill.rule._id,
            interestType: group.interestType,
            billReference: bill.billReference,
            billDate: bill.billDate,
            dueDate: bill.dueDate,
            sourceVoucher: bill.voucherId,
            voucher: voucher._id,
            interestLedger: group.ledger._id,
            principalAmount: bill.outstandingPrincipal,
            rate: bill.rate,
            ratePeriod: bill.ratePeriod,
            fromDate: bill.chargedUpTo || bill.dueDate,
            toDate: asOfDate,
            overdueDays: bill.effectiveOverdueDays,
            interestAmount: bill.interestAmount,
            status: 'posted',
            postedAt: new Date(),
            postedBy: userId,
            narration,
          })
        );
      }
    }
  } catch (err) {
    // Nothing may stay half posted: take back what this request created
    await InterestPosting.deleteMany({ _id: { $in: createdPostings.map((p) => p._id) } });
    for (const voucher of createdVouchers) {
      await voucherService.deleteVoucher(companyId, voucher._id, userId, true);
    }
    throw err;
  }

  return {
    success: true,
    message: `Successfully posted ${createdVouchers.length} interest voucher(s) for ${createdPostings.length} bill(s).`,
    vouchers: createdVouchers,
    postingsCount: createdPostings.length,
  };
}

/**
 * Frees the bills charged by an interest voucher that was cancelled or deleted,
 * so their interest can be calculated and posted again.
 */
export async function releaseInterestPostings(companyId, voucherId) {
  const result = await InterestPosting.updateMany(
    { company: companyId, voucher: voucherId, status: 'posted' },
    { $set: { status: 'reversed' } }
  );
  return result.modifiedCount || 0;
}

/**
 * Get History of posted interest vouchers
 */
export async function getInterestPostingsHistory(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { page = 1, limit = 50, partyLedgerId, search } = query;

  const filter = { company: compId, status: 'posted' };

  if (partyLedgerId && partyLedgerId !== 'all') {
    filter.partyLedger = new mongoose.Types.ObjectId(partyLedgerId);
  }

  if (search && search.trim()) {
    filter.billReference = new RegExp(escapeRegex(search), 'i');
  }

  if (query._branchScope?.isFiltered) {
    const postedVoucherIds = await InterestPosting.distinct('voucher', filter);
    filter.voucher = {
      $in: await Voucher.find({
        _id: { $in: postedVoucherIds },
        company: compId,
        branch: query._branchScope.mongoFilter,
      }).distinct('_id'),
    };
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const [postings, totalCount] = await Promise.all([
    InterestPosting.find(filter)
      .populate('partyLedger', 'name code accountType')
      .populate('interestLedger', 'name code')
      .populate('voucher', 'voucherNumber date totalDebit status')
      .sort({ postedAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    InterestPosting.countDocuments(filter),
  ]);

  return {
    postings,
    pagination: {
      total: totalCount,
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(totalCount / limitNum),
    },
  };
}
