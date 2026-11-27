import mongoose from 'mongoose';
import InterestRule from '../models/InterestRule.js';
import InterestPosting from '../models/InterestPosting.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import Company from '../models/Company.js';
import * as voucherService from './voucherService.js';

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

    if (status === 'active') {
      const existingTargetRule = await InterestRule.findOne({
        company: companyId,
        interestType,
        ledger,
        status: 'active',
      });
      if (existingTargetRule) {
        const err = new Error(`An active interest rule ("${existingTargetRule.name}") already applies to this party ledger. Please deactivate that rule or set an effective end date to prevent conflicting interest rates.`);
        err.code = 'DUPLICATE_TARGET_RULE';
        err.statusCode = 400;
        throw err;
      }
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

    if (status === 'active') {
      const existingTargetRule = await InterestRule.findOne({
        company: companyId,
        interestType,
        group,
        status: 'active',
      });
      if (existingTargetRule) {
        const err = new Error(`An active interest rule ("${existingTargetRule.name}") already applies to this accounting group. Please deactivate that rule or set an effective end date.`);
        err.code = 'DUPLICATE_TARGET_RULE';
        err.statusCode = 400;
        throw err;
      }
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
    gracePeriod: Math.max(0, parseInt(gracePeriod, 10) || 0),
    gracePeriodTreatment,
    calculateOn,
    defaultCreditPeriod: Math.max(0, parseInt(defaultCreditPeriod, 10) || 30),
    effectiveFrom: fromDate,
    effectiveTo: toDate,
    interestLedger: interestLedger || null,
    status,
    description: (description || '').trim(),
    createdBy: userId,
    updatedBy: userId,
  });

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
    const regex = new RegExp(search.trim(), 'i');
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
  if (data.gracePeriod !== undefined) rule.gracePeriod = Math.max(0, parseInt(data.gracePeriod, 10) || 0);
  if (data.gracePeriodTreatment !== undefined) rule.gracePeriodTreatment = data.gracePeriodTreatment;
  if (data.calculateOn !== undefined) rule.calculateOn = data.calculateOn;
  if (data.defaultCreditPeriod !== undefined) rule.defaultCreditPeriod = Math.max(0, parseInt(data.defaultCreditPeriod, 10) || 30);
  if (data.status !== undefined) rule.status = data.status;
  if (data.description !== undefined) rule.description = (data.description || '').trim();

  rule.updatedBy = userId;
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
  }).populate('interestLedger', 'name code');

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
  } = options;

  const asOfDate = rawAsOfDate ? new Date(rawAsOfDate) : (rawToDate ? new Date(rawToDate) : new Date());
  asOfDate.setHours(23, 59, 59, 999);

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
    const sRegex = new RegExp(search.trim(), 'i');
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

    if (rawFromDate) {
      voucherQuery.date.$gte = new Date(rawFromDate);
    }

    const vouchers = await Voucher.find(voucherQuery)
      .populate('voucherType', 'name category')
      .sort({ date: 1, createdAt: 1 })
      .lean();

    if (vouchers.length === 0) continue;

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

    // Retrieve any already-posted interest vouchers for this party to prevent duplicate calculation
    const existingPostings = await InterestPosting.find({
      company: compId,
      partyLedger: party._id,
      status: 'posted',
    }).lean();

    const postedMap = new Map();
    for (const post of existingPostings) {
      const key = `${post.partyLedger.toString()}_${post.billReference.toLowerCase()}`;
      if (!postedMap.has(key)) postedMap.set(key, []);
      postedMap.get(key).push(post);
    }

    // Now compute interest for each bill
    for (const bill of openBills) {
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
      const postKey = `${party._id.toString()}_${bill.billReference.toLowerCase()}`;
      const prevPosts = postedMap.get(postKey) || [];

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
 * Generate accounting voucher (Debit Note / Credit Note / Journal) for reviewed interest items
 */
export async function postInterestVoucher(companyId, payload, userId = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    items = [],
    voucherTypeId,
    interestLedgerId,
    voucherDate = new Date(),
    narration: userNarration = '',
  } = payload;

  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('Please select at least one interest item to post.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // 1. Group selected items by party and interestType
  const partyGroups = new Map();

  for (const item of items) {
    const pId = item.partyId || item.party?._id;
    if (!pId) continue;
    const interestAmt = Number(item.interestAmount) || 0;
    if (interestAmt <= 0) continue;

    const groupKey = `${pId}_${item.interestType || 'receivable'}`;
    if (!partyGroups.has(groupKey)) {
      partyGroups.set(groupKey, {
        partyId: pId,
        interestType: item.interestType || 'receivable',
        totalInterest: 0,
        items: [],
      });
    }
    const group = partyGroups.get(groupKey);
    group.totalInterest += interestAmt;
    group.items.push(item);
  }

  if (partyGroups.size === 0) {
    const err = new Error('No items with a positive interest amount were selected for posting.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // 2. Resolve default interest income and expense ledgers if not supplied
  let incomeLedger = null;
  let expenseLedger = null;

  if (interestLedgerId) {
    const customLedger = await Ledger.findOne({ _id: interestLedgerId, company: compId });
    if (!customLedger) {
      const err = new Error('Specified interest ledger not found.');
      err.code = 'LEDGER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    incomeLedger = customLedger;
    expenseLedger = customLedger;
  } else {
    // Look up or auto-resolve standard "Interest Received" (Income) and "Interest Paid" (Expense)
    incomeLedger = await Ledger.findOne({
      company: compId,
      name: { $in: [/interest received/i, /interest income/i, /interest/i] },
    });
    expenseLedger = await Ledger.findOne({
      company: compId,
      name: { $in: [/interest paid/i, /interest expense/i, /interest/i] },
    });

    if (!incomeLedger) {
      // Find "Indirect Incomes" group
      const incGroup = await AccountingGroup.findOne({
        company: compId,
        name: { $in: [/indirect incomes/i, /^income/i] },
      });
      if (incGroup) {
        incomeLedger = await Ledger.create({
          company: compId,
          name: 'Interest Received A/c',
          code: 'INT-REC-01',
          group: incGroup._id,
          accountType: 'General Ledger',
        });
      }
    }

    if (!expenseLedger) {
      // Find "Indirect Expenses" group
      const expGroup = await AccountingGroup.findOne({
        company: compId,
        name: { $in: [/indirect expenses/i, /^expense/i] },
      });
      if (expGroup) {
        expenseLedger = await Ledger.create({
          company: compId,
          name: 'Interest Paid A/c',
          code: 'INT-PAID-01',
          group: expGroup._id,
          accountType: 'General Ledger',
        });
      }
    }
  }

  const createdVouchers = [];
  const createdPostings = [];

  // 3. Post a balanced voucher for each party group
  for (const [, group] of partyGroups.entries()) {
    const partyDoc = await Ledger.findOne({ _id: group.partyId, company: compId });
    if (!partyDoc) continue;

    const isReceivable = group.interestType === 'receivable';
    const chosenInterestLedger = isReceivable ? incomeLedger : expenseLedger;

    if (!chosenInterestLedger) {
      const err = new Error(
        `No interest ${isReceivable ? 'income' : 'expense'} ledger found to book interest. Please create an "Interest Received" or "Interest Paid" ledger first.`
      );
      err.code = 'INTEREST_LEDGER_MISSING';
      err.statusCode = 400;
      throw err;
    }

    // Resolve Voucher Type: Debit Note for Receivables, Credit Note for Payables, or Journal
    let targetVoucherType = null;
    if (voucherTypeId) {
      targetVoucherType = await VoucherType.findOne({ _id: voucherTypeId, company: compId });
    }

    if (!targetVoucherType) {
      const targetCategory = isReceivable ? 'Debit Note' : 'Credit Note';
      targetVoucherType = await VoucherType.findOne({
        company: compId,
        category: targetCategory,
      });

      if (!targetVoucherType) {
        // Fallback to Journal
        targetVoucherType = await VoucherType.findOne({
          company: compId,
          category: 'Journal',
        });
      }
    }

    if (!targetVoucherType) {
      const err = new Error('No valid voucher type (Debit Note / Credit Note / Journal) found to post interest.');
      err.code = 'VOUCHER_TYPE_NOT_FOUND';
      err.statusCode = 400;
      throw err;
    }

    const roundedTotal = Math.round(group.totalInterest * 100) / 100;
    const billRefs = group.items.map((i) => i.billReference).filter(Boolean).join(', ');

    const defaultNarration = isReceivable
      ? `Interest charged on overdue bills (${billRefs}) for ${partyDoc.name}.`
      : `Interest expense booked on overdue bills (${billRefs}) for ${partyDoc.name}.`;

    const finalNarration = userNarration ? `${userNarration} [${defaultNarration}]` : defaultNarration;

    // Double Entry Balancing:
    // Receivable: Dr Customer, Cr Interest Income
    // Payable: Dr Interest Expense, Cr Vendor
    const entries = isReceivable
      ? [
          {
            ledger: partyDoc._id,
            type: 'Dr',
            amount: roundedTotal,
            narration: `Interest receivable on overdue bills: ${billRefs}`,
          },
          {
            ledger: chosenInterestLedger._id,
            type: 'Cr',
            amount: roundedTotal,
            narration: `Interest income from ${partyDoc.name}`,
          },
        ]
      : [
          {
            ledger: chosenInterestLedger._id,
            type: 'Dr',
            amount: roundedTotal,
            narration: `Interest expense on overdue bills: ${billRefs}`,
          },
          {
            ledger: partyDoc._id,
            type: 'Cr',
            amount: roundedTotal,
            narration: `Interest payable to ${partyDoc.name}`,
          },
        ];

    // Create and post the voucher
    const voucherData = {
      voucherTypeId: targetVoucherType._id,
      date: new Date(voucherDate),
      referenceNumber: `INT-${Date.now().toString().slice(-6)}`,
      referenceDate: new Date(voucherDate),
      narration: finalNarration,
      status: 'posted',
      entries,
    };

    const createdVoucher = await voucherService.createVoucher(companyId, voucherData, userId);
    createdVouchers.push(createdVoucher);

    // Record InterestPosting audit trails to maintain traceability and prevent duplicate postings
    for (const item of group.items) {
      const posting = new InterestPosting({
        company: compId,
        partyLedger: partyDoc._id,
        interestRule: item.rule?._id || null,
        interestType: group.interestType,
        billReference: item.billReference,
        billDate: item.billDate ? new Date(item.billDate) : null,
        dueDate: item.dueDate ? new Date(item.dueDate) : null,
        sourceVoucher: item.voucherId || null,
        voucher: createdVoucher._id,
        interestLedger: chosenInterestLedger._id,
        principalAmount: item.outstandingPrincipal,
        rate: item.rate,
        ratePeriod: item.ratePeriod || 'yearly',
        fromDate: item.dueDate ? new Date(item.dueDate) : new Date(voucherDate),
        toDate: new Date(voucherDate),
        overdueDays: item.effectiveOverdueDays,
        interestAmount: item.interestAmount,
        status: 'posted',
        postedAt: new Date(),
        postedBy: userId,
        narration: finalNarration,
      });

      await posting.save();
      createdPostings.push(posting);
    }
  }

  return {
    success: true,
    message: `Successfully posted ${createdVouchers.length} interest voucher(s) for ${createdPostings.length} bill(s).`,
    vouchers: createdVouchers,
    postingsCount: createdPostings.length,
  };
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
    filter.billReference = new RegExp(search.trim(), 'i');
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
