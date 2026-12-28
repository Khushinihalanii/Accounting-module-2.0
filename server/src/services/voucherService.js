import AuditLog from '../models/AuditLog.js';
import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import BranchVoucherNumbering from '../models/BranchVoucherNumbering.js';
import Ledger from '../models/Ledger.js';
import Company from '../models/Company.js';
import Transaction from '../models/Transaction.js';
import AccountingGroup from '../models/AccountingGroup.js';
import CostCategory from '../models/CostCategory.js';
import CostCentre from '../models/CostCentre.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import ServiceOrderRecord from '../models/ServiceOrderRecord.js';
import { isDescendantOrSelf } from './accountingGroupService.js';
import { checkVoucherBudgetImpact } from './budgetService.js';
import {
  validateStockAvailability,
  postInventoryMovements,
  assertInventoryReversible,
  revertInventoryMovements,
  calculateInventoryRow,
} from './inventoryService.js';
import { recordCreditLimitOverride } from './outstandingService.js';
import { enforceCreditLimits } from './creditLimitService.js';
import { validateNarration } from '../utils/narrationValidator.js';
import {
  getSettlementAmount,
  validateAndProcessAllocation,
  applyAdvanceAdjustmentsOnPost,
  revertAdvanceAdjustments,
  releaseVoucherAllocations,
} from './billAllocationService.js';
import { releaseVoucherLinks } from './voucherLinkService.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { requireMoney, roundMoney } from '../utils/money.js';
import { BILL_ALLOCATION, isStandardBillAllocation, normalizeBillAllocationMethod } from '../config/billAllocation.js';
import { withTextFields } from '../utils/textInput.js';
import { hasCompanyBankNumber } from '../utils/bankLedger.js';

function voucherError(message, code = 'VALIDATION_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

// Provisional categories never reach the books. They are kept as drafts, which every report leaves out.
const PROVISIONAL_CATEGORIES = ['memorandum', 'reversing journal'];
const isProvisionalType = (voucherType) =>
  PROVISIONAL_CATEGORIES.includes((voucherType?.category || '').trim().toLowerCase());

/** A blank status means "posted" (existing API behaviour); anything unknown is refused. */
export function resolveRequestedStatus(status) {
  if (status === undefined || status === null || String(status).trim() === '') return 'posted';
  const clean = String(status).trim().toLowerCase();
  if (clean !== 'draft' && clean !== 'posted') {
    throw voucherError(`Invalid voucher status "${status}". Use draft or posted.`, 'INVALID_STATUS');
  }
  return clean;
}

const MAX_FUTURE_DAYS = 366;

export function resolveVoucherDate(company, value) {
  const voucherDate = value ? new Date(value) : new Date();
  if (isNaN(voucherDate.getTime())) throw voucherError('Invalid voucher date provided.');

  if (company?.booksBeginningFrom) {
    const booksStart = new Date(company.booksBeginningFrom);
    booksStart.setHours(0, 0, 0, 0);
    const day = new Date(voucherDate);
    day.setHours(0, 0, 0, 0);
    if (day < booksStart) {
      throw voucherError(
        `Voucher date (${day.toISOString().split('T')[0]}) cannot precede company books beginning date (${booksStart.toISOString().split('T')[0]}).`,
        'VOUCHER_DATE_BEFORE_BOOKS_BEGINNING'
      );
    }
  }
  if (voucherDate.getTime() > Date.now() + MAX_FUTURE_DAYS * 24 * 60 * 60 * 1000) {
    throw voucherError(
      `Voucher date (${voucherDate.toISOString().split('T')[0]}) is more than one year in the future. Please check the date.`,
      'VOUCHER_DATE_TOO_FAR'
    );
  }
  return voucherDate;
}

async function generateDraftNumber(companyId, voucherTypeId, branchId) {
  for (;;) {
    const candidate = `DRAFT-${Math.floor(10000000 + Math.random() * 90000000)}`;
    const taken = await Voucher.exists({
      company: companyId,
      branch: branchId || null,
      voucherType: voucherTypeId,
      voucherNumber: candidate,
    });
    if (!taken) return candidate;
  }
}

/** Advance fields of a payment/receipt, worked out the same way however the voucher gets posted. */
function resolveAdvance(source, allocation, amount) {
  if (isStandardBillAllocation(allocation.allocationMethod)) {
    const tdsGross =
      parseFloat(source.tdsDeductedOnAdvance) > 0 ? parseFloat(source.grossAdvanceAmount) || 0 : 0;
    return {
      isAdvance: allocation.isAdvance,
      grossAdvanceAmount: tdsGross || (allocation.isAdvance ? allocation.settlementAmount : 0),
      advanceRemaining: allocation.advanceRemaining,
    };
  }
  const isAdvance = Boolean(source.isAdvance || allocation.isAdvance);
  const grossAdvanceAmount =
    typeof source.grossAdvanceAmount === 'number' && source.grossAdvanceAmount > 0
      ? source.grossAdvanceAmount
      : parseFloat(source.grossAdvanceAmount) || (isAdvance ? amount : 0);
  let advanceRemaining = 0;
  if (isAdvance) {
    advanceRemaining =
      allocation.billAllocations?.length > 0
        ? allocation.advanceRemaining
        : grossAdvanceAmount || allocation.advanceRemaining;
  }
  return { isAdvance, grossAdvanceAmount, advanceRemaining };
}

const VOUCHER_TEXT_FIELDS = [
  'voucherNumber',
  'referenceNumber',
  'referenceType',
  'instrumentNumber',
  'payFavour',
  'creditNoteNumber',
  'debitNoteNumber',
  'overrideReason',
  'sorNumber',
];

async function markServiceOrderBilled(companyId, serviceOrderRecordId, voucherId) {
  if (!serviceOrderRecordId) return;
  await ServiceOrderRecord.updateOne(
    { _id: serviceOrderRecordId, company: companyId },
    { $set: { status: 'billed', billedVoucher: voucherId } }
  );
}

async function assertServiceOrderBillable(companyId, serviceOrderRecordId, voucherId = null) {
  if (!serviceOrderRecordId) return;
  const order = await ServiceOrderRecord.findOne({ _id: serviceOrderRecordId, company: companyId })
    .select('status billedVoucher sorNumber')
    .lean();
  if (!order) return;
  if (order.status === 'billed' && String(order.billedVoucher || '') !== String(voucherId || 'none')) {
    throw voucherError('This service order is already billed.', 'SERVICE_ORDER_ALREADY_BILLED', 409);
  }
  if (order.status === 'cancelled') {
    throw voucherError('A cancelled service order cannot be billed.', 'SERVICE_ORDER_CANCELLED');
  }
}

/**
 * Refuses to take a posted voucher out of the books while something else still relies on it.
 * `sourceDocument` names the module that owns the voucher when that module itself is cancelling it.
 */
export async function assertVoucherReversible(companyId, voucher, { action = 'cancel', sourceDocument = '' } = {}) {
  if (voucher.status !== 'posted') return;

  const reconciled = await mongoose.models.BankReconciliation?.exists({
    company: companyId,
    voucher: voucher._id,
    status: 'reconciled',
  });
  if (reconciled) {
    throw voucherError(
      `Cannot ${action} this voucher because its bank entry has already been reconciled. Unmatch the bank reconciliation first.`,
      'BANK_RECONCILED'
    );
  }

  if (voucher.isAdvance) {
    const creditedBill = await mongoose.models.VendorBill?.findOne({
      company: companyId,
      status: 'posted',
      'tdsAdvanceCredits.advanceVoucher': voucher._id,
    })
      .select('billNumber')
      .lean();
    if (creditedBill) {
      throw voucherError(
        `Cannot ${action} this advance because its TDS is already counted on vendor bill ${creditedBill.billNumber}. Cancel that bill first.`,
        'ADVANCE_TDS_CREDITED',
        409
      );
    }
  }

  if (!sourceDocument) {
    const link = { company: companyId, voucher: voucher._id, status: { $ne: 'cancelled' } };
    if (await mongoose.models.ReceivableInvoice?.exists(link)) {
      throw voucherError(
        `Cannot ${action} this voucher because it belongs to a Receivable Invoice. Cancel that invoice instead.`,
        'LINKED_RECEIVABLE_INVOICE'
      );
    }
    if (await mongoose.models.VendorBill?.exists(link)) {
      throw voucherError(
        `Cannot ${action} this voucher because it belongs to a Vendor Bill. Cancel that bill instead.`,
        'LINKED_VENDOR_BILL'
      );
    }
  }
}

/** Undoes everything a posted voucher changed outside its own ledger rows. */
async function releaseVoucherEffects(companyId, voucher, userId) {
  await revertInventoryMovements(voucher._id);
  await revertAdvanceAdjustments(companyId, voucher);
  await releaseVoucherAllocations(companyId, voucher._id, userId);
  await releaseVoucherLinks(companyId, voucher._id, userId);
  // Loaded on demand because interestService itself imports this file.
  const { releaseInterestPostings } = await import('./interestService.js');
  await releaseInterestPostings(companyId, voucher._id);
  await ServiceOrderRecord.updateMany(
    { company: companyId, billedVoucher: voucher._id, status: 'billed' },
    { $set: { status: 'approved', billedVoucher: null } }
  );
}

async function validateVoucherAuxiliaryReferences(companyId, payload = {}) {
  const ledgerFields = [
    ['bankAccount', 'Bank account ledger'],
    ['party', 'Party ledger'],
    ['tdsLedger', 'TDS ledger'],
  ];

  for (const [field, label] of ledgerFields) {
    const val = payload[field];
    if (!val) continue;
    const rawId = val?._id || val;
    if (!mongoose.Types.ObjectId.isValid(rawId)) {
      const err = new Error(`${label} has an invalid ID format.`);
      err.code = 'INVALID_REFERENCE';
      err.statusCode = 400;
      throw err;
    }
    const found = await Ledger.findOne({ _id: rawId, company: companyId }).select('_id').lean();
    if (!found) {
      const err = new Error(`${label} does not belong to this company.`);
      err.code = 'CROSS_COMPANY_REFERENCE';
      err.statusCode = 400;
      throw err;
    }
  }

  if (payload.tdsConfiguration) {
    const tdsCfgId = payload.tdsConfiguration?._id || payload.tdsConfiguration;
    if (!mongoose.Types.ObjectId.isValid(tdsCfgId)) {
      const err = new Error('TDS configuration has an invalid ID format.');
      err.code = 'INVALID_REFERENCE';
      err.statusCode = 400;
      throw err;
    }
    const foundCfg = await TdsConfiguration.findOne({ _id: tdsCfgId, company: companyId })
      .select('_id')
      .lean();
    if (!foundCfg) {
      const err = new Error('TDS configuration does not belong to this company.');
      err.code = 'CROSS_COMPANY_REFERENCE';
      err.statusCode = 400;
      throw err;
    }
  }

  if (payload.serviceOrderRecord) {
    const sorId = payload.serviceOrderRecord?._id || payload.serviceOrderRecord;
    if (!mongoose.Types.ObjectId.isValid(sorId)) {
      const err = new Error('Service Order Record has an invalid ID format.');
      err.code = 'INVALID_REFERENCE';
      err.statusCode = 400;
      throw err;
    }
    const foundSor = await ServiceOrderRecord.findOne({ _id: sorId, company: companyId })
      .select('_id')
      .lean();
    if (!foundSor) {
      const err = new Error('Service Order Record does not belong to this company.');
      err.code = 'CROSS_COMPANY_REFERENCE';
      err.statusCode = 400;
      throw err;
    }
  }
}

/**
 * Determine the date boundary based on the restart periodicity and company's financial year.
 */
export function getPeriodicityBoundary(date, periodicity = 'Yearly', financialYearFrom = null) {
  const d = new Date(date || Date.now());
  if (isNaN(d.getTime())) {
    throw new Error('Invalid date provided for periodicity calculation.');
  }

  if (periodicity === 'Never') {
    return { start: null, end: null };
  }

  if (periodicity === 'Daily') {
    const start = new Date(d);
    start.setHours(0, 0, 0, 0);
    const end = new Date(d);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  if (periodicity === 'Monthly') {
    const start = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }

  if (periodicity === 'Weekly') {
    const day = d.getDay();
    const diff = d.getDate() - day + (day === 0 ? -6 : 1); // Monday start
    const start = new Date(d.setDate(diff));
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }

  // Yearly (aligned with company's financial year)
  let fyMonth = 3; // April (0-indexed 3) default for India
  let fyDay = 1;
  if (financialYearFrom) {
    const fyDate = new Date(financialYearFrom);
    if (!isNaN(fyDate.getTime())) {
      fyMonth = fyDate.getMonth();
      fyDay = fyDate.getDate();
    }
  }

  const currentYear = d.getFullYear();
  let start = new Date(currentYear, fyMonth, fyDay, 0, 0, 0, 0);
  if (d < start) {
    start = new Date(currentYear - 1, fyMonth, fyDay, 0, 0, 0, 0);
  }
  const end = new Date(start.getFullYear() + 1, fyMonth, fyDay, 0, 0, 0, 0);
  end.setMilliseconds(end.getMilliseconds() - 1);

  return { start, end };
}

/**
 * Generate the next sequential voucher number for a company, branch, and voucher type.
 * Scoped to the branch numbering series if configured, otherwise falls back to company voucher type defaults.
 */
export async function getNextVoucherNumber(companyId, voucherTypeId, targetDate = new Date(), branchId = null) {
  const voucherType = await VoucherType.findOne({
    _id: voucherTypeId,
    company: companyId,
  });

  if (!voucherType) {
    const err = new Error('Voucher type not found.');
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // Check if branch-specific numbering configuration exists
  let branchConfig = null;
  if (branchId) {
    branchConfig = await BranchVoucherNumbering.findOne({
      company: companyId,
      branch: branchId,
      voucherType: voucherTypeId,
      isActive: true,
    }).lean();
  }

  const method = branchConfig?.numberingMethod || voucherType.numberingMethod || 'Automatic';

  const prefix = branchConfig ? branchConfig.prefix : (voucherType.prefix || '');
  const suffix = branchConfig ? branchConfig.suffix : (voucherType.suffix || '');
  const startingNumber = branchConfig ? branchConfig.startingNumber : (voucherType.startingNumber || 1);
  const widthOfNumericalPart = branchConfig ? branchConfig.widthOfNumericalPart : (voucherType.widthOfNumericalPart || 0);
  const prefillWithZero = branchConfig ? branchConfig.prefillWithZero : (voucherType.prefillWithZero || false);
  const preventDuplicates = branchConfig ? branchConfig.preventDuplicates : (voucherType.preventDuplicates !== false);
  const restartPeriodicity = branchConfig?.restartPeriodicity || voucherType.restartPeriodicity || 'Yearly';

  const company = await Company.findById(companyId);
  const { start, end } = getPeriodicityBoundary(
    targetDate,
    restartPeriodicity,
    company?.financialYearFrom
  );

  const filter = {
    company: companyId,
    voucherType: voucherTypeId,
  };

  if (branchId) {
    filter.branch = branchId;
  } else {
    // Non-branch/legacy scope
    filter.branch = null;
  }

  if (start && end) {
    filter.date = { $gte: start, $lte: end };
  }

  // Find the highest numericalNumber used in this period within this branch
  const highestVoucher = await Voucher.findOne(filter)
    .sort({ numericalNumber: -1 })
    .select('numericalNumber voucherNumber');

  let nextNumerical = startingNumber;
  if (highestVoucher && typeof highestVoucher.numericalNumber === 'number' && highestVoucher.numericalNumber >= nextNumerical) {
    nextNumerical = highestVoucher.numericalNumber + 1;
  }

  // Build the formatted string
  const formatNumber = (num) => {
    let numStr = String(num);
    if (prefillWithZero && widthOfNumericalPart > 0) {
      numStr = numStr.padStart(widthOfNumericalPart, '0');
    }
    return `${prefix || ''}${numStr}${suffix || ''}`;
  };

  // The database keeps numbers unique per branch and voucher type across all years, cancelled ones
  // included, so a number that was ever used is skipped by continuing after the highest one.
  const series = { company: companyId, branch: branchId || null, voucherType: voucherTypeId };
  const isTaken = (number) =>
    Voucher.exists({ ...series, voucherNumber: number }).collation({ locale: 'en', strength: 2 });

  let candidateNumber = formatNumber(nextNumerical);
  if (await isTaken(candidateNumber)) {
    const highestEver = await Voucher.findOne(series).sort({ numericalNumber: -1 }).select('numericalNumber').lean();
    nextNumerical = Math.max(nextNumerical, highestEver?.numericalNumber || 0) + 1;
    candidateNumber = formatNumber(nextNumerical);
    while (await isTaken(candidateNumber)) {
      nextNumerical += 1;
      candidateNumber = formatNumber(nextNumerical);
    }
  }

  return {
    nextNumber: candidateNumber,
    voucherNumber: candidateNumber,
    numericalNumber: nextNumerical,
    numberingMethod: method,
    preventDuplicates,
    prefix,
    suffix,
    widthOfNumericalPart,
    prefillWithZero,
    branchId: branchId || null,
  };
}

/**
/**
 * Helper to build an ancestry-aware group map for the company
 */
export async function getCompanyGroupMap(companyId) {
  const groups = await AccountingGroup.find({ company: companyId }).lean();
  const groupMap = new Map();
  groups.forEach((g) => {
    groupMap.set(g._id.toString(), g);
  });
  return groupMap;
}

/**
 * Helper to trace group ancestors up the hierarchy
 */
export function getGroupAncestors(groupId, groupMap) {
  const ancestors = [];
  let currId = groupId ? groupId.toString() : null;
  const visited = new Set();
  while (currId && groupMap && groupMap.has(currId) && !visited.has(currId)) {
    visited.add(currId);
    const grp = groupMap.get(currId);
    ancestors.push(grp);
    currId = grp.parent ? grp.parent.toString() : null;
  }
  return ancestors;
}

/**
 * Determine whether a ledger represents a Cash or Bank account
 * based on system status, banking details, and accounting group lineage.
 */
export function isCashOrBankLedger(ledgerDoc, groupMap = null) {
  if (!ledgerDoc) return false;

  // 1. System Cash ledger check
  if (ledgerDoc.isSystem && (ledgerDoc.name || '').trim().toLowerCase() === 'cash') {
    return true;
  }

  const groupId = ledgerDoc.group?._id ? ledgerDoc.group._id.toString() : (ledgerDoc.group ? ledgerDoc.group.toString() : null);

  // 2. Banking Details check (account number specified)
  const groupNames = [ledgerDoc.group, ledgerDoc.group?.parent, ...getGroupAncestors(groupId, groupMap)].map((g) => g?.name);
  if (hasCompanyBankNumber(ledgerDoc, groupNames)) return true;

  // 3. Accounting Group ancestry check via groupMap
  if (groupId && groupMap && groupMap.size > 0) {
    const chain = getGroupAncestors(groupId, groupMap);
    const matchesCashOrBank = chain.some((g) => {
      const name = (g.name || '').trim().toLowerCase();
      return (
        name === 'cash-in-hand' ||
        name === 'cash in hand' ||
        name === 'bank accounts' ||
        name === 'bank account' ||
        name === 'bank od a/c' ||
        name === 'bank od' ||
        name === 'bank occ a/c' ||
        name === 'bank occ'
      );
    });
    if (matchesCashOrBank) return true;
  }

  // 4. Fallback if group is populated directly on ledgerDoc
  if (ledgerDoc.group && typeof ledgerDoc.group === 'object') {
    const groupName = (ledgerDoc.group.name || '').trim().toLowerCase();
    const parentName = (ledgerDoc.group.parent?.name || '').trim().toLowerCase();
    const checkNames = [groupName, parentName];
    const isMatched = checkNames.some(
      (n) =>
        n === 'cash-in-hand' ||
        n === 'cash in hand' ||
        n === 'bank accounts' ||
        n === 'bank account' ||
        n === 'bank od a/c' ||
        n === 'bank od' ||
        n === 'bank occ a/c' ||
        n === 'bank occ'
    );
    if (isMatched) return true;
  }

  return false;
}

export function isTdsPayableLedger(ledgerDoc, groupMap = null) {
  if (!ledgerDoc) return false;
  if (ledgerDoc.taxDetails?.taxType === 'TDS') return true;

  const name = (ledgerDoc.name || '').trim().toLowerCase();
  if (!name.includes('tds')) return false;

  const groupId = ledgerDoc.group?._id ? ledgerDoc.group._id.toString() : (ledgerDoc.group ? ledgerDoc.group.toString() : null);
  if (groupId && groupMap && groupMap.has(groupId)) {
    const chain = getGroupAncestors(groupId, groupMap);
    return chain.some((g) => {
      const gName = (g.name || '').trim().toLowerCase();
      return (
        gName.includes('duties') ||
        gName.includes('tax') ||
        gName.includes('liabilit') ||
        g.nature === 'Liabilities'
      );
    });
  }

  return /tds\s*(payable|deducted|liability)/i.test(ledgerDoc.name || '');
}

/**
 * Validate ledger selections according to voucher-type category rules.
 * Enforced on posted vouchers.
 */
export async function validateVoucherTypeLedgerRules(companyId, voucherType, entries, ledgerMap) {
  if (!voucherType || !voucherType.category) {
    return;
  }

  const category = (voucherType.category || '').trim().toLowerCase();
  // Only Payment, Receipt, and Contra enforce ledger-type restrictions
  if (!['payment', 'receipt', 'contra'].includes(category)) {
    return;
  }

  const groupMap = await getCompanyGroupMap(companyId);
  let paymentHasCashOrBankCredit = false;

  for (let idx = 0; idx < entries.length; idx++) {
    const item = entries[idx];
    const rowNum = idx + 1;
    const ledgerDoc = ledgerMap.get(item.ledger.toString());
    if (!ledgerDoc) continue;

    const isCashOrBank = isCashOrBankLedger(ledgerDoc, groupMap);

    if (category === 'payment') {
      // Debit side: allow expense and party ledgers, along with other valid non-Cash/Bank debit accounts
      if (item.type === 'Dr' && isCashOrBank) {
        const err = new Error(
          `Row #${rowNum}: Debit entry in a Payment voucher cannot be a Cash or Bank ledger ("${ledgerDoc.name}"). Payment voucher must be debited to an expense, party, or non-Cash/Bank account.`
        );
        err.code = 'INVALID_LEDGER_FOR_VOUCHER_TYPE';
        err.statusCode = 400;
        throw err;
      }
      // Credit side: allow Cash/Bank ledgers or TDS Payable statutory liability ledgers
      if (item.type === 'Cr') {
        if (isCashOrBank) {
          paymentHasCashOrBankCredit = true;
        } else if (!isTdsPayableLedger(ledgerDoc, groupMap)) {
          const err = new Error(
            `Row #${rowNum}: Credit entry in a Payment voucher must be a Cash, Bank, or TDS Payable ledger. Ledger "${ledgerDoc.name}" is not a Cash, Bank, or TDS account.`
          );
          err.code = 'INVALID_LEDGER_FOR_VOUCHER_TYPE';
          err.statusCode = 400;
          throw err;
        }
      }
    } else if (category === 'receipt') {
      // Debit side: allow Cash or Bank ledgers by default
      if (item.type === 'Dr' && !isCashOrBank) {
        const err = new Error(
          `Row #${rowNum}: Debit entry in a Receipt voucher must be a Cash or Bank ledger. Ledger "${ledgerDoc.name}" is not a Cash or Bank account.`
        );
        err.code = 'INVALID_LEDGER_FOR_VOUCHER_TYPE';
        err.statusCode = 400;
        throw err;
      }
      // Credit side: allow income and party ledgers, along with other valid non-Cash/Bank credit accounts
      if (item.type === 'Cr' && isCashOrBank) {
        const err = new Error(
          `Row #${rowNum}: Credit entry in a Receipt voucher cannot be a Cash or Bank ledger ("${ledgerDoc.name}"). Receipt voucher must be credited to an income, party, or non-Cash/Bank account.`
        );
        err.code = 'INVALID_LEDGER_FOR_VOUCHER_TYPE';
        err.statusCode = 400;
        throw err;
      }
    } else if (category === 'contra') {
      // Both Debit and Credit sides must use Cash or Bank ledgers only
      if (!isCashOrBank) {
        const side = item.type === 'Dr' ? 'Debit' : 'Credit';
        const err = new Error(
          `Row #${rowNum}: Contra voucher only allows Cash or Bank accounts. ${side} ledger "${ledgerDoc.name}" is not a Cash or Bank account.`
        );
        err.code = 'INVALID_LEDGER_FOR_VOUCHER_TYPE';
        err.statusCode = 400;
        throw err;
      }
    }
  }

  if (category === 'payment' && entries.some((e) => e.type === 'Cr') && !paymentHasCashOrBankCredit) {
    const err = new Error(
      'Payment voucher must credit at least one Cash or Bank ledger.'
    );
    err.code = 'INVALID_LEDGER_FOR_VOUCHER_TYPE';
    err.statusCode = 400;
    throw err;
  }
}

/**
 * Validate and calculate ledger entries for a voucher.
 */
export async function processAndValidateEntries(companyId, entries, isDraft = false, allowZero = false, voucherType = null) {
  if (!Array.isArray(entries) || entries.length === 0) {
    const err = new Error('Voucher must contain at least one ledger entry row.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  if (!isDraft && entries.length < 2) {
    const err = new Error('A posted voucher must contain at least 2 debit/credit ledger entry rows.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const ledgerIds = entries.map((e) => e.ledger);
  const foundLedgers = await Ledger.find({
    _id: { $in: ledgerIds },
    company: companyId,
  });

  const ledgerMap = new Map();
  foundLedgers.forEach((l) => ledgerMap.set(l._id.toString(), l));

  // Collect any referenced cost category & centre IDs across entries
  const categoryIds = [];
  const centreIds = [];
  entries.forEach((e) => {
    if (Array.isArray(e.costCentreAllocations)) {
      e.costCentreAllocations.forEach((a) => {
        if (a && a.costCategory) categoryIds.push(a.costCategory);
        if (a && a.costCentre) centreIds.push(a.costCentre);
      });
    }
  });

  const [foundCategories, foundCentres] = await Promise.all([
    categoryIds.length > 0
      ? CostCategory.find({ _id: { $in: categoryIds }, company: companyId })
      : [],
    centreIds.length > 0
      ? CostCentre.find({ _id: { $in: centreIds }, company: companyId })
      : [],
  ]);

  const categoryMap = new Map();
  foundCategories.forEach((c) => categoryMap.set(c._id.toString(), c));

  const centreMap = new Map();
  foundCentres.forEach((c) => centreMap.set(c._id.toString(), c));

  let totalDebit = 0;
  let totalCredit = 0;
  const processedEntries = [];

  for (let idx = 0; idx < entries.length; idx++) {
    const item = entries[idx];
    const rowNum = idx + 1;

    if (!item.ledger) {
      const err = new Error(`Row #${rowNum}: Ledger account selection is required.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const ledgerDoc = ledgerMap.get(item.ledger.toString());
    if (!ledgerDoc) {
      const err = new Error(`Row #${rowNum}: Selected ledger does not exist or does not belong to this company.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    if (!ledgerDoc.isActive && !isDraft) {
      const err = new Error(`Row #${rowNum}: Ledger "${ledgerDoc.name}" is inactive.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    if (item.group) {
      const isMatch = await isDescendantOrSelf(companyId, ledgerDoc.group, item.group);
      if (!isMatch) {
        const err = new Error(
          `Row #${rowNum}: Selected ledger "${ledgerDoc.name}" does not belong to the selected account group.`
        );
        err.code = 'VALIDATION_ERROR';
        err.statusCode = 400;
        throw err;
      }
    }

    if (!['Dr', 'Cr'].includes(item.type)) {
      const err = new Error(`Row #${rowNum}: Entry type must be either 'Dr' or 'Cr'.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    const amount = requireMoney(item.amount, `Row #${rowNum}: Amount`);

    if (!isDraft && !allowZero && amount === 0) {
      const err = new Error(`Row #${rowNum}: Amount must be greater than zero.`);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    if (item.type === 'Dr') {
      totalDebit += amount;
    } else {
      totalCredit += amount;
    }

    // Cost Centre Allocation handling
    let validatedAllocations = [];
    const isContra = (voucherType?.category || '').trim().toLowerCase() === 'contra';
    const isCostCentresApplicable = ledgerDoc.costCentresApplicable === true && !isContra;

    if (isCostCentresApplicable && Array.isArray(item.costCentreAllocations) && item.costCentreAllocations.length > 0) {
      let allocatedTotal = 0;
      const seenCentres = new Set();

      for (let aIdx = 0; aIdx < item.costCentreAllocations.length; aIdx++) {
        const alloc = item.costCentreAllocations[aIdx];
        const allocNum = aIdx + 1;

        if (!alloc.costCategory) {
          const err = new Error(`Row #${rowNum}, Allocation #${allocNum}: Cost category selection is required.`);
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }

        const catDoc = categoryMap.get(alloc.costCategory.toString());
        if (!catDoc) {
          const err = new Error(
            `Row #${rowNum}, Allocation #${allocNum}: Selected Cost Category does not exist or does not belong to this company.`
          );
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }

        if (!alloc.costCentre) {
          const err = new Error(`Row #${rowNum}, Allocation #${allocNum}: Cost centre selection is required.`);
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }

        const centreDoc = centreMap.get(alloc.costCentre.toString());
        if (!centreDoc) {
          const err = new Error(
            `Row #${rowNum}, Allocation #${allocNum}: Selected Cost Centre does not exist or does not belong to this company.`
          );
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }

        // Verify the centre belongs to that category
        const centreCatId = centreDoc.category?._id
          ? centreDoc.category._id.toString()
          : centreDoc.category.toString();
        if (centreCatId !== catDoc._id.toString()) {
          const err = new Error(
            `Row #${rowNum}, Allocation #${allocNum}: Cost Centre "${centreDoc.name}" does not belong to Cost Category "${catDoc.name}".`
          );
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }

        if (!isDraft && (catDoc.status === 'inactive' || centreDoc.status === 'inactive')) {
          const inactiveName =
            catDoc.status === 'inactive'
              ? `Cost Category "${catDoc.name}"`
              : `Cost Centre "${centreDoc.name}"`;
          const err = new Error(
            `Row #${rowNum}, Allocation #${allocNum}: ${inactiveName} is inactive and cannot be used in a posted voucher.`
          );
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }

        const allocCentreId = centreDoc._id.toString();
        if (seenCentres.has(allocCentreId)) {
          const err = new Error(
            `Row #${rowNum}: Duplicate allocation detected for Cost Centre "${centreDoc.name}".`
          );
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }
        seenCentres.add(allocCentreId);

        const allocAmount = requireMoney(alloc.amount, `Row #${rowNum}, Allocation #${allocNum}: Amount`);
        if (allocAmount <= 0) {
          const err = new Error(
            `Row #${rowNum}, Allocation #${allocNum}: Allocation amount must be greater than zero.`
          );
          err.code = 'VALIDATION_ERROR';
          err.statusCode = 400;
          throw err;
        }

        allocatedTotal += allocAmount;
        const roundedAllocAmount = Math.round(allocAmount * 100) / 100;
        const percentage =
          amount > 0 ? Math.round((roundedAllocAmount / amount) * 10000) / 100 : 0;

        validatedAllocations.push({
          costCategory: catDoc._id,
          costCentre: centreDoc._id,
          amount: roundedAllocAmount,
          percentage: Number(alloc.percentage) || percentage,
          narration: (alloc.narration || '').trim(),
        });
      }

      allocatedTotal = Math.round(allocatedTotal * 100) / 100;

      // On posted vouchers, allocation must strictly match the ledger row amount
      if (!isDraft) {
        const roundedRowAmount = Math.round(amount * 100) / 100;
        const diff = Math.round(Math.abs(allocatedTotal - roundedRowAmount) * 100) / 100;
        if (diff > 0) {
          const err = new Error(
            `Row #${rowNum} ("${ledgerDoc.name}"): Total Cost Centre allocation (₹${allocatedTotal.toFixed(
              2
            )}) must match the ledger amount (₹${roundedRowAmount.toFixed(2)}). Difference: ₹${diff.toFixed(2)}.`
          );
          err.code = 'COST_CENTRE_ALLOCATION_MISMATCH';
          err.statusCode = 400;
          throw err;
        }
      }
    } else if (isCostCentresApplicable && !isDraft && amount > 0) {
      // Ledger has Cost Centres enabled, but user provided zero allocations on a posted voucher
      const err = new Error(
        `Row #${rowNum} ("${ledgerDoc.name}"): Cost Centre Allocation is required for this ledger. Please allocate ₹${amount.toFixed(
          2
        )} across relevant cost centres.`
      );
      err.code = 'COST_CENTRE_ALLOCATION_REQUIRED';
      err.statusCode = 400;
      throw err;
    }

    processedEntries.push({
      ledger: ledgerDoc._id,
      group: item.group || ledgerDoc.group,
      type: item.type,
      amount: Math.round(amount * 100) / 100,
      narration: (item.narration || '').trim(),
      costCentreAllocations: validatedAllocations,
      hsnCode: (item.hsnCode || '').trim(),
      gstRate: parseFloat(item.gstRate) || 0,
      taxAmount: parseFloat(item.taxAmount) || 0,
      isRcm: Boolean(item.isRcm),
      rcmAmount: parseFloat(item.rcmAmount) || 0,
    });
  }

  // Debit and credit of one and the same ledger changes nothing, unless it moves an amount between cost centres
  if (
    !isDraft &&
    new Set(processedEntries.map((e) => String(e.ledger))).size === 1 &&
    processedEntries.every((e) => e.costCentreAllocations.length === 0)
  ) {
    throw voucherError('Debit and credit cannot be the same ledger. Please select different ledgers.', 'SAME_LEDGER_BOTH_SIDES');
  }

  // Round totals to 2 decimal places to eliminate floating point issues
  totalDebit = Math.round(totalDebit * 100) / 100;
  totalCredit = Math.round(totalCredit * 100) / 100;
  const difference = Math.round(Math.abs(totalDebit - totalCredit) * 100) / 100;

  if (!isDraft) {
    if (difference !== 0) {
      const err = new Error(
        `Total Debit (₹${totalDebit.toFixed(2)}) must equal Total Credit (₹${totalCredit.toFixed(2)}). Difference: ₹${difference.toFixed(2)}.`
      );
      err.code = 'UNBALANCED_VOUCHER';
      err.statusCode = 400;
      throw err;
    }

    if (!allowZero && totalDebit <= 0) {
      const err = new Error('Posted voucher must have a total transaction amount greater than zero.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }

    if (voucherType) {
      await validateVoucherTypeLedgerRules(companyId, voucherType, entries, ledgerMap);
    }
  }

  return {
    processedEntries,
    totalDebit,
    totalCredit,
    difference,
  };
}

/**
 * Create a new voucher (Posted or Draft).
 */
export async function createVoucher(companyId, data, userId = null) {
  return withCompanyBooksLock(companyId, () => createVoucherLocked(companyId, data, userId));
}

async function createVoucherLocked(companyId, rawData, userId = null) {
  const data = withTextFields(rawData, VOUCHER_TEXT_FIELDS);
  const {
    branch,
    voucherNumber,
    date,
    referenceNumber,
    referenceDate,
    referenceType,
    docValue,
    instrumentNumber,
    instrumentDate,
    payFavour,
    bankAccount,
    creditNoteNumber,
    debitNoteNumber,
    taxAmount,
    rcmAmount,
    entries = [],
    narration = '',
    party = null,
    inventoryItems = [],
    isInterstate = false,
  } = data;
  const voucherTypeId = data.voucherType || data.voucherTypeId;

  const narrationValidation = validateNarration(narration);
  if (!narrationValidation.isValid) {
    const err = new Error(narrationValidation.error);
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const company = await Company.findById(companyId);
  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  await validateVoucherAuxiliaryReferences(companyId, data);

  if (!voucherTypeId) {
    const err = new Error('Voucher type is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const voucherType = await VoucherType.findOne({
    _id: voucherTypeId,
    company: companyId,
  });

  if (!voucherType) {
    const err = new Error('Voucher type not found.');
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (!voucherType.isActive) {
    const err = new Error(`Voucher type "${voucherType.name}" is currently disabled.`);
    err.code = 'VOUCHER_TYPE_INACTIVE';
    err.statusCode = 400;
    throw err;
  }

  const voucherDate = resolveVoucherDate(company, date);

  const isProvisional = isProvisionalType(voucherType);
  const isDraft = resolveRequestedStatus(data.status) === 'draft' || isProvisional;
  if (!isDraft) await assertServiceOrderBillable(companyId, data.serviceOrderRecord);

  // Process & calculate inventory rows if provided
  let inventorySubtotal = 0;
  let inventoryTaxTotal = 0;
  let inventoryGrandTotal = 0;
  const processedInventoryItems = [];

  if (Array.isArray(inventoryItems) && inventoryItems.length > 0) {
    for (const itm of inventoryItems) {
      if (!itm.stockItem) continue;
      const calc = calculateInventoryRow(itm, Boolean(isInterstate));
      processedInventoryItems.push({
        stockItem: itm.stockItem,
        itemCode: itm.itemCode || '',
        itemName: itm.itemName || '',
        itemCategory: itm.itemCategory || null,
        warehouse: itm.warehouse,
        quantity: calc.quantity,
        uom: itm.uom || 'PCS',
        rate: calc.rate,
        discount: calc.discount,
        discountType: calc.discountType,
        taxableAmount: calc.taxableAmount,
        gstRate: calc.gstRate,
        gstAmount: calc.gstAmount,
        cgstAmount: calc.cgstAmount,
        sgstAmount: calc.sgstAmount,
        igstAmount: calc.igstAmount,
        totalAmount: calc.totalAmount,
        narration: itm.narration || '',
      });
      inventorySubtotal += calc.taxableAmount;
      inventoryTaxTotal += calc.gstAmount;
      inventoryGrandTotal += calc.totalAmount;
    }
  }

  const { processedEntries, totalDebit, totalCredit, difference } =
    await processAndValidateEntries(
      companyId,
      entries,
      isDraft,
      voucherType.allowZeroValuedTransactions,
      voucherType
    );

  // Validate stock availability and item totals if posting
  if (!isDraft && processedInventoryItems.length > 0) {
    await validateStockAvailability({
      companyId,
      inventoryItems: processedInventoryItems,
      voucherCategory: voucherType.category,
      voucherTotal: totalDebit,
    });
  }

  // Resolve voucher number
  let finalVoucherNumber = (voucherNumber || '').trim();
  let numericalNumber = 0;
  const effectiveBranchId = branch || null;

  if (isDraft && !isProvisional && !finalVoucherNumber) {
    // For drafts without number, assign temporary draft identifier
    finalVoucherNumber = await generateDraftNumber(companyId, voucherTypeId, effectiveBranchId);
  } else if (!finalVoucherNumber) {
    const autoGen = await getNextVoucherNumber(companyId, voucherTypeId, voucherDate, effectiveBranchId);
    finalVoucherNumber = autoGen.nextNumber;
    numericalNumber = autoGen.numericalNumber;
  } else {
    // If voucherNumber was supplied manually or overridden, extract numerical suffix if present
    const match = finalVoucherNumber.match(/\d+/g);
    if (match && match.length > 0) {
      numericalNumber = parseInt(match[match.length - 1], 10) || 0;
    }
  }

  // Check duplicate voucher number within branch (or legacy null)
  if (!finalVoucherNumber.startsWith('DRAFT-')) {
    const duplicate = await Voucher.exists({
      company: companyId,
      branch: effectiveBranchId,
      voucherType: voucherTypeId,
      voucherNumber: finalVoucherNumber,
    }).collation({ locale: 'en', strength: 2 });

    if (duplicate) {
      const isManualOverride = Boolean(data.isManualNumberOverride);
      const method = voucherType.numberingMethod || 'Automatic';
      if (!isManualOverride && method.includes('Automatic')) {
        // Concurrency or auto-fill collision: automatically advance to next available sequential number
        const autoGen = await getNextVoucherNumber(companyId, voucherTypeId, voucherDate, effectiveBranchId);
        finalVoucherNumber = autoGen.nextNumber;
        numericalNumber = autoGen.numericalNumber;
      } else {
        const err = new Error(
          `Voucher number "${finalVoucherNumber}" already exists for voucher type "${voucherType.name}". Duplicate voucher numbers are prevented.`
        );
        err.code = 'DUPLICATE_VOUCHER_NUMBER';
        err.statusCode = 409;
        throw err;
      }
    }
  }

  const { warnings: creditLimitWarnings, overrides: overridesToRecord } = isDraft
    ? { warnings: [], overrides: [] }
    : await enforceCreditLimits(companyId, processedEntries, {
        voucherDate,
        override: {
          requested: Boolean(data.overrideCreditLimit),
          reason: (data.overrideReason || '').trim(),
          permitted: data.canOverrideCreditLimit === true,
        },
      });

  // Process Bill Allocation (Against Bill, Advance, On Account)
  const primaryPartyId = party || null;
  const effectiveVoucherAmt = typeof docValue === 'number' && docValue > 0 ? docValue : (totalDebit || totalCredit || 0);
  const allocationProcessing = await validateAndProcessAllocation(
    companyId,
    primaryPartyId,
    {
      allocationMethod: data.allocationMethod,
      billAllocations: data.billAllocations,
      advanceAdjustments: data.advanceAdjustments,
    },
    effectiveVoucherAmt,
    { entries: processedEntries, isDraft }
  );

  // Prevent duplicate submission via idempotencyKey
  const cleanIdempotencyKey = String(data.idempotencyKey || '').trim();
  if (cleanIdempotencyKey) {
    const existingByKey = await Voucher.findOne({
      company: companyId,
      idempotencyKey: cleanIdempotencyKey,
    }).lean();
    if (existingByKey) {
      const err = new Error(
        `Duplicate advance payment submission detected (Voucher #${existingByKey.voucherNumber}). Duplicate posting is prevented.`
      );
      err.code = 'DUPLICATE_SUBMISSION';
      err.statusCode = 409;
      throw err;
    }
  }

  const advance = resolveAdvance(data, allocationProcessing, effectiveVoucherAmt);

  const voucher = new Voucher({
    company: companyId,
    branch: effectiveBranchId,
    voucherType: voucherTypeId,
    voucherNumber: finalVoucherNumber,
    numericalNumber,
    date: voucherDate,
    referenceNumber: (referenceNumber || '').trim(),
    referenceDate: referenceDate ? new Date(referenceDate) : null,
    dueDate: data.dueDate ? new Date(data.dueDate) : null,
    referenceType: (referenceType || '').trim(),
    docValue: typeof docValue === 'number' ? docValue : (parseFloat(docValue) || 0),
    instrumentNumber: (instrumentNumber || '').trim(),
    instrumentDate: instrumentDate ? new Date(instrumentDate) : null,
    payFavour: (payFavour || '').trim(),
    bankAccount: bankAccount || null,
    creditNoteNumber: (creditNoteNumber || '').trim(),
    debitNoteNumber: (debitNoteNumber || '').trim(),
    taxAmount: typeof taxAmount === 'number' ? taxAmount : (parseFloat(taxAmount) || 0),
    rcmAmount: typeof rcmAmount === 'number' ? rcmAmount : (parseFloat(rcmAmount) || 0),
    isInterstate: typeof data.isInterstate === 'boolean' ? data.isInterstate : null,
    gstSupplyType: ['auto', 'intra', 'inter'].includes(data.gstSupplyType) ? data.gstSupplyType : 'auto',
    status: isDraft ? 'draft' : 'posted',
    entries: processedEntries,
    party: party || null,
    allocationMethod: allocationProcessing.allocationMethod,
    billAllocations: allocationProcessing.billAllocations,
    totalAllocated: allocationProcessing.totalAllocated,
    unallocatedAmount: allocationProcessing.unallocatedAmount,
    isAdvance: advance.isAdvance,
    advanceRemaining: isDraft ? 0 : advance.advanceRemaining,
    advanceAdjustments: allocationProcessing.advanceAdjustments,
    tdsDeductedOnAdvance: parseFloat(data.tdsDeductedOnAdvance) || 0,
    tdsSection: (data.tdsSection || '').trim(),
    tdsRate: parseFloat(data.tdsRate) || 0,
    tdsCalculationMode: ['Normal', 'GrossUp', 'None'].includes(data.tdsCalculationMode)
      ? data.tdsCalculationMode
      : 'None',
    grossAdvanceAmount: advance.grossAdvanceAmount,
    netDisbursedAmount:
      typeof data.netDisbursedAmount === 'number'
        ? data.netDisbursedAmount
        : parseFloat(data.netDisbursedAmount) || 0,
    tdsLedger: data.tdsLedger && mongoose.Types.ObjectId.isValid(data.tdsLedger) ? data.tdsLedger : null,
    tdsConfiguration:
      data.tdsConfiguration && mongoose.Types.ObjectId.isValid(data.tdsConfiguration)
        ? data.tdsConfiguration
        : null,
    tdsAct: (data.tdsAct || '').trim(),
    tdsFinancialYear: (data.tdsFinancialYear || '').trim(),
    tdsPartyType: (data.tdsPartyType || '').trim(),
    tdsVendorPan: (data.tdsVendorPan || '').trim().toUpperCase(),
    tdsPanAvailable: data.tdsPanAvailable !== undefined ? Boolean(data.tdsPanAvailable) : true,
    tdsThresholdAmount: parseFloat(data.tdsThresholdAmount) || 0,
    tdsPriorCumulativeAmount: parseFloat(data.tdsPriorCumulativeAmount) || 0,
    tdsThresholdCrossed: Boolean(data.tdsThresholdCrossed),
    tdsCalculationDetails: data.tdsCalculationDetails || null,
    serviceOrderRecord: data.serviceOrderRecord || null,
    sorNumber: (data.sorNumber || '').trim(),
    inventoryItems: processedInventoryItems,
    inventorySubtotal: Math.round(inventorySubtotal * 100) / 100,
    inventoryTaxTotal: Math.round(inventoryTaxTotal * 100) / 100,
    inventoryGrandTotal: Math.round(inventoryGrandTotal * 100) / 100,
    isIntegrated: processedInventoryItems.length > 0,
    narration: narrationValidation.value,
    totalDebit,
    totalCredit,
    difference,
    postedAt: isDraft ? null : new Date(),
    postedBy: isDraft ? null : userId,
    idempotencyKey: cleanIdempotencyKey,
    createdBy: userId,
    updatedBy: userId,
  });

  let savedVoucher = null;
  let attempts = 0;
  const maxAttempts = 10;

  while (!savedVoucher && attempts < maxAttempts) {
    attempts++;
    try {
      savedVoucher = await voucher.save();
    } catch (saveErr) {
      const isManualOverride = Boolean(data.isManualNumberOverride);
      if (saveErr.code === 11000 && !isManualOverride && attempts < maxAttempts) {
        // Concurrency race: add small jitter delay, re-generate next sequential number for branch, and retry
        await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 40) + 15));
        const autoGen = await getNextVoucherNumber(companyId, voucherTypeId, voucherDate, effectiveBranchId);
        voucher.isNew = true;
        voucher._id = new mongoose.Types.ObjectId();
        voucher.voucherNumber = autoGen.nextNumber;
        voucher.numericalNumber = autoGen.numericalNumber;
        finalVoucherNumber = autoGen.nextNumber;
      } else if (saveErr.code === 11000) {
        const err = new Error(
          `Voucher number "${voucher.voucherNumber}" already exists for this branch and voucher type. Duplicate voucher numbers are prevented.`
        );
        err.code = 'DUPLICATE_VOUCHER_NUMBER';
        err.statusCode = 409;
        throw err;
      } else {
        throw saveErr;
      }
    }
  }

  // Stock and advance deductions belong to the voucher: if either is refused, nothing is kept
  if (!isDraft) {
    try {
      if (processedInventoryItems.length > 0) {
        await postInventoryMovements({
          companyId,
          branchId: branch || voucher.branch || null,
          voucher,
          voucherCategory: voucherType.category,
        });
      }
      await applyAdvanceAdjustmentsOnPost(companyId, voucher);
    } catch (effectErr) {
      await revertInventoryMovements(voucher._id);
      await Voucher.deleteOne({ _id: voucher._id });
      throw effectErr;
    }
  }

  if (!isDraft) await markServiceOrderBilled(companyId, data.serviceOrderRecord, savedVoucher._id);

  // Credit limit overrides recorded for createVoucher
  for (const ov of overridesToRecord) {
    try {
      await recordCreditLimitOverride(
        companyId,
        {
          ledgerId: ov.ledgerId,
          voucherId: voucher._id,
          voucherNumber: finalVoucherNumber,
          voucherTypeId,
          voucherDate,
          voucherAmount: ov.amount,
          creditLimit: ov.check.creditLimit,
          currentOutstanding: ov.check.currentOutstanding,
          projectedOutstanding: ov.check.projectedOutstanding,
          exceededAmount: ov.check.exceededAmount,
          overrideReason: ov.reason,
        },
        userId
      );
    } catch (e) {
      console.error('Failed to record override:', e);
    }
  }

  // If posted, create/sync underlying Transaction record for ledger audit stream & dashboard
  if (!isDraft) {
    const txType = (voucherType.category || 'journal').toLowerCase().replace(/\s+/g, '_');
    const validTxType = ['journal', 'payment', 'receipt', 'sales', 'purchase', 'contra'].includes(txType)
      ? txType
      : 'journal';

    await Transaction.create({
      company: companyId,
      branch: branch || null,
      date: voucherDate,
      type: validTxType,
      voucherType: voucherTypeId,
      status: 'posted',
      referenceNumber: finalVoucherNumber,
      description: voucher.narration || `${voucherType.name} #${finalVoucherNumber}`,
      createdBy: userId,
    });
  }

  let budgetWarnings = [];
  if (!isDraft) {
    try {
      const budgetCheck = await checkVoucherBudgetImpact(companyId, {
        date: voucherDate,
        branch: branch || voucher.branch || null,
        entries: processedEntries,
        voucherId: voucher._id,
      });
      budgetWarnings = budgetCheck.warnings || [];
    } catch (e) {}
  }

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'VOUCHER_CREATED',
      targetType: 'VOUCHER',
      targetId: voucher._id,
      targetName: finalVoucherNumber,
      details: {
        voucherNumber: finalVoucherNumber,
        status: voucher.status,
        totalDebit,
        totalCredit,
      },
    });
  } catch (auditErr) {
    console.warn('Failed to record AuditLog on voucher create:', auditErr.message);
  }

  const savedDoc = await Voucher.findById(voucher._id)
    .populate('branch', 'name code city state')
    .populate('voucherType')
    .populate('party', 'name code alias accountType gstin pan mailingDetails taxDetails')
    .populate('linkedInventoryVoucher', 'voucherNumber date')
    .populate('inventoryItems.stockItem', 'name code hsnCode gstRate uom')
    .populate('inventoryItems.warehouse', 'name code')
    .populate({
      path: 'entries.ledger',
      select: 'name code alias group costCentresApplicable taxDetails hsnSacCode',
      populate: { path: 'group', select: 'name nature classification' },
    })
    .populate('entries.costCentreAllocations.costCategory', 'name code')
    .populate('entries.costCentreAllocations.costCentre', 'name code parent')
    .populate('createdBy', 'name email');

  const resObj = savedDoc ? (savedDoc.toObject ? savedDoc.toObject() : savedDoc) : {};
  resObj.budgetWarnings = budgetWarnings;
  resObj.creditLimitWarnings = creditLimitWarnings;
  return resObj;
}

/**
 * Update an existing voucher (Edit Draft or modify unposted/posted voucher).
 */
export async function updateVoucher(companyId, voucherId, updateData, userId = null) {
  return withCompanyBooksLock(companyId, () => updateVoucherLocked(companyId, voucherId, updateData, userId));
}

async function updateVoucherLocked(companyId, voucherId, rawUpdateData, userId = null) {
  const updateData = withTextFields(rawUpdateData || {}, [...VOUCHER_TEXT_FIELDS, 'narration']);
  const voucher = await Voucher.findOne({
    _id: voucherId,
    company: companyId,
  });

  if (!voucher) {
    const err = new Error('Voucher not found.');
    err.code = 'VOUCHER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (voucher.status === 'cancelled') {
    const err = new Error('Cannot edit a cancelled voucher. Cancelled vouchers are permanently archived.');
    err.code = 'CANNOT_EDIT_CANCELLED_VOUCHER';
    err.statusCode = 400;
    throw err;
  }

  const voucherType = await VoucherType.findOne({
    _id: updateData.voucherType || voucher.voucherType,
    company: companyId,
  });

  if (!voucherType) {
    const err = new Error('Voucher type not found.');
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  await validateVoucherAuxiliaryReferences(companyId, updateData);

  const requestedStatus =
    updateData.status === undefined || updateData.status === null || updateData.status === ''
      ? voucher.status
      : resolveRequestedStatus(updateData.status);

  if (voucher.status === 'draft' && requestedStatus === 'posted') {
    const before = await Voucher.findById(voucher._id).lean();
    await updateVoucherLocked(companyId, voucherId, { ...updateData, status: 'draft' }, userId);
    try {
      return await postVoucherLocked(companyId, voucherId, userId, updateData);
    } catch (postErr) {
      // Nothing of a refused edit may stay behind.
      await Voucher.replaceOne({ _id: before._id }, before);
      throw postErr;
    }
  }

  if (voucher.status === 'posted' && requestedStatus === 'draft') {
    const err = new Error('Posted vouchers cannot be reverted to draft.');
    err.code = 'CANNOT_REVERT_POSTED_TO_DRAFT';
    err.statusCode = 400;
    throw err;
  }

  if (voucher.status === 'posted') await assertVoucherReversible(companyId, voucher, { action: 'edit' });

  const targetStatus = requestedStatus;
  const isDraft = targetStatus === 'draft';
  const company = await Company.findById(companyId).select('booksBeginningFrom').lean();
  const newDate = updateData.date ? resolveVoucherDate(company, updateData.date) : voucher.date;

  const entriesToValidate = updateData.entries || voucher.entries;
  const { processedEntries, totalDebit, totalCredit, difference } =
    await processAndValidateEntries(
      companyId,
      entriesToValidate,
      isDraft,
      voucherType.allowZeroValuedTransactions,
      voucherType
    );

  const newVoucherNumber = updateData.voucherNumber
    ? updateData.voucherNumber.trim()
    : voucher.voucherNumber;

  // Validate duplicate voucher number within the same branch
  {
    const duplicate = await Voucher.exists({
      _id: { $ne: voucher._id },
      company: companyId,
      branch: (updateData.branch !== undefined ? updateData.branch : voucher.branch) || null,
      voucherType: voucherType._id,
      voucherNumber: newVoucherNumber,
    }).collation({ locale: 'en', strength: 2 });

    if (duplicate) {
      const err = new Error(
        `Voucher number "${newVoucherNumber}" already exists for voucher type "${voucherType.name}".`
      );
      err.code = 'DUPLICATE_VOUCHER_NUMBER';
      err.statusCode = 409;
      throw err;
    }
  }

  // Snapshot previous voucher state before applying changes
  const previousSnapshot = {
    voucherType: voucher.voucherType,
    voucherNumber: voucher.voucherNumber,
    date: voucher.date,
    branch: voucher.branch,
    referenceNumber: voucher.referenceNumber,
    referenceDate: voucher.referenceDate,
    status: voucher.status,
    totalDebit: voucher.totalDebit,
    totalCredit: voucher.totalCredit,
    narration: voucher.narration,
    entries: (voucher.entries || []).map((e) => ({
      ledger: e.ledger,
      type: e.type,
      amount: e.amount,
      narration: e.narration,
      costCentreAllocations: e.costCentreAllocations,
    })),
  };
  const oldVoucherNumber = voucher.voucherNumber;

  const updatedSnapshot = {
    voucherType: voucherType._id,
    voucherNumber: newVoucherNumber,
    date: newDate,
    branch: updateData.branch !== undefined ? (updateData.branch || null) : voucher.branch,
    referenceNumber: updateData.referenceNumber !== undefined ? updateData.referenceNumber.trim() : voucher.referenceNumber,
    referenceDate: updateData.referenceDate !== undefined ? (updateData.referenceDate ? new Date(updateData.referenceDate) : null) : voucher.referenceDate,
    status: targetStatus,
    totalDebit,
    totalCredit,
    narration: updateData.narration !== undefined ? updateData.narration.trim() : voucher.narration,
    entries: processedEntries.map((e) => ({
      ledger: e.ledger,
      type: e.type,
      amount: e.amount,
      narration: e.narration,
      costCentreAllocations: e.costCentreAllocations,
    })),
  };

  if (!Array.isArray(voucher.editHistory)) {
    voucher.editHistory = [];
  }
  voucher.editHistory.push({
    editedBy: userId,
    editedAt: new Date(),
    voucherNumber: newVoucherNumber,
    date: newDate,
    totalDebit,
    totalCredit,
    narration: updateData.narration !== undefined ? updateData.narration.trim() : voucher.narration,
    entries: processedEntries,
    changeSummary: `Voucher updated at ${new Date().toISOString()}`,
    previousSnapshot,
    updatedSnapshot,
  });

  // On a posted voucher the part already set against bills stays; only the unadjusted rest follows the new amount
  const adjustsPosted = !isDraft && isStandardBillAllocation(voucher.allocationMethod);
  const partyBefore = String(voucher.party || '');
  const usedBefore = adjustsPosted
    ? roundMoney(
        (await getSettlementAmount(
          companyId,
          voucher.party,
          voucher.entries,
          voucher.docValue > 0 ? voucher.docValue : voucher.totalDebit
        )) - (voucher.advanceRemaining || 0)
      )
    : 0;

  // Update fields
  voucher.voucherType = voucherType._id;
  voucher.voucherNumber = newVoucherNumber;
  voucher.date = newDate;
  if (updateData.branch !== undefined) voucher.branch = updateData.branch || null;
  if (updateData.referenceNumber !== undefined) voucher.referenceNumber = updateData.referenceNumber.trim();
  if (updateData.referenceDate !== undefined) voucher.referenceDate = updateData.referenceDate ? new Date(updateData.referenceDate) : null;
  if (updateData.dueDate !== undefined) voucher.dueDate = updateData.dueDate ? new Date(updateData.dueDate) : null;
  if (updateData.referenceType !== undefined) voucher.referenceType = (updateData.referenceType || '').trim();
  if (updateData.docValue !== undefined) voucher.docValue = parseFloat(updateData.docValue) || 0;
  if (updateData.instrumentNumber !== undefined) voucher.instrumentNumber = (updateData.instrumentNumber || '').trim();
  if (updateData.instrumentDate !== undefined) voucher.instrumentDate = updateData.instrumentDate ? new Date(updateData.instrumentDate) : null;
  if (updateData.payFavour !== undefined) voucher.payFavour = (updateData.payFavour || '').trim();
  if (updateData.bankAccount !== undefined) voucher.bankAccount = updateData.bankAccount || null;
  if (updateData.creditNoteNumber !== undefined) voucher.creditNoteNumber = (updateData.creditNoteNumber || '').trim();
  if (updateData.debitNoteNumber !== undefined) voucher.debitNoteNumber = (updateData.debitNoteNumber || '').trim();
  if (updateData.taxAmount !== undefined) voucher.taxAmount = parseFloat(updateData.taxAmount) || 0;
  if (updateData.rcmAmount !== undefined) voucher.rcmAmount = parseFloat(updateData.rcmAmount) || 0;
  if (updateData.isInterstate !== undefined) {
    voucher.isInterstate = typeof updateData.isInterstate === 'boolean' ? updateData.isInterstate : null;
  }
  if (updateData.gstSupplyType !== undefined && ['auto', 'intra', 'inter'].includes(updateData.gstSupplyType)) {
    voucher.gstSupplyType = updateData.gstSupplyType;
  }
  if (updateData.narration !== undefined) {
    const narrationValidation = validateNarration(updateData.narration);
    if (!narrationValidation.isValid) {
      const err = new Error(narrationValidation.error);
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    voucher.narration = narrationValidation.value;
  }
  voucher.entries = processedEntries;
  voucher.totalDebit = totalDebit;
  voucher.totalCredit = totalCredit;
  voucher.difference = difference;
  voucher.status = targetStatus;
  voucher.updatedBy = userId;

  if (updateData.party !== undefined) voucher.party = updateData.party || null;
  if (updateData.isAdvance !== undefined) voucher.isAdvance = Boolean(updateData.isAdvance);
  if (isDraft) {
    const allocation = await validateAndProcessAllocation(
      companyId,
      voucher.party,
      {
        allocationMethod: updateData.allocationMethod ?? voucher.allocationMethod,
        billAllocations: updateData.billAllocations ?? voucher.billAllocations,
        advanceAdjustments: updateData.advanceAdjustments ?? voucher.advanceAdjustments,
      },
      voucher.docValue > 0 ? voucher.docValue : totalDebit || totalCredit || 0,
      { entries: processedEntries, isDraft: true }
    );
    voucher.allocationMethod = allocation.allocationMethod;
    voucher.billAllocations = allocation.billAllocations;
    voucher.totalAllocated = allocation.totalAllocated;
    voucher.unallocatedAmount = allocation.unallocatedAmount;
    voucher.advanceAdjustments = allocation.advanceAdjustments;
    if (updateData.isAdvance === undefined || isStandardBillAllocation(allocation.allocationMethod)) {
      voucher.isAdvance = allocation.isAdvance;
    }
  } else if (adjustsPosted) {
    const settled = await getSettlementAmount(
      companyId,
      voucher.party,
      processedEntries,
      voucher.docValue > 0 ? voucher.docValue : totalDebit
    );
    if (usedBefore > 0.005 && (partyBefore !== String(voucher.party || '') || usedBefore > settled + 0.005)) {
      throw voucherError(
        `₹${usedBefore} of this voucher is already set against bills. Revert that allocation before reducing the amount or changing the party.`,
        'ALLOCATION_EXCEEDS_VOUCHER'
      );
    }
    voucher.advanceRemaining = Math.max(0, roundMoney(settled - Math.max(0, usedBefore)));
    voucher.isAdvance = voucher.advanceRemaining > 0;
  }
  if (updateData.tdsDeductedOnAdvance !== undefined) voucher.tdsDeductedOnAdvance = parseFloat(updateData.tdsDeductedOnAdvance) || 0;
  if (updateData.tdsSection !== undefined) voucher.tdsSection = (updateData.tdsSection || '').trim();
  if (updateData.tdsRate !== undefined) voucher.tdsRate = parseFloat(updateData.tdsRate) || 0;
  if (updateData.tdsCalculationMode !== undefined) voucher.tdsCalculationMode = updateData.tdsCalculationMode;
  if (updateData.grossAdvanceAmount !== undefined) voucher.grossAdvanceAmount = parseFloat(updateData.grossAdvanceAmount) || 0;
  if (updateData.netDisbursedAmount !== undefined) voucher.netDisbursedAmount = parseFloat(updateData.netDisbursedAmount) || 0;
  if (updateData.tdsLedger !== undefined) voucher.tdsLedger = updateData.tdsLedger || null;
  if (updateData.tdsConfiguration !== undefined) voucher.tdsConfiguration = updateData.tdsConfiguration || null;
  if (updateData.tdsAct !== undefined) voucher.tdsAct = (updateData.tdsAct || '').trim();
  if (updateData.tdsFinancialYear !== undefined) voucher.tdsFinancialYear = (updateData.tdsFinancialYear || '').trim();
  if (updateData.tdsPartyType !== undefined) voucher.tdsPartyType = (updateData.tdsPartyType || '').trim();
  if (updateData.tdsVendorPan !== undefined) voucher.tdsVendorPan = (updateData.tdsVendorPan || '').trim().toUpperCase();
  if (updateData.tdsPanAvailable !== undefined) voucher.tdsPanAvailable = Boolean(updateData.tdsPanAvailable);
  if (updateData.tdsThresholdAmount !== undefined) voucher.tdsThresholdAmount = parseFloat(updateData.tdsThresholdAmount) || 0;
  if (updateData.tdsPriorCumulativeAmount !== undefined) voucher.tdsPriorCumulativeAmount = parseFloat(updateData.tdsPriorCumulativeAmount) || 0;
  if (updateData.tdsThresholdCrossed !== undefined) voucher.tdsThresholdCrossed = Boolean(updateData.tdsThresholdCrossed);
  if (updateData.tdsCalculationDetails !== undefined) voucher.tdsCalculationDetails = updateData.tdsCalculationDetails;
  if (updateData.serviceOrderRecord !== undefined) voucher.serviceOrderRecord = updateData.serviceOrderRecord || null;
  if (updateData.sorNumber !== undefined) voucher.sorNumber = (updateData.sorNumber || '').trim();
  if (updateData.inventoryItems !== undefined) {
    let inventorySubtotal = 0;
    let inventoryTaxTotal = 0;
    let inventoryGrandTotal = 0;
    const processedInventoryItems = [];

    if (Array.isArray(updateData.inventoryItems) && updateData.inventoryItems.length > 0) {
      for (const itm of updateData.inventoryItems) {
        if (!itm.stockItem) continue;
        const calc = calculateInventoryRow(itm, Boolean(updateData.isInterstate));
        processedInventoryItems.push({
          stockItem: itm.stockItem,
          itemCode: itm.itemCode || '',
          itemName: itm.itemName || '',
          itemCategory: itm.itemCategory || null,
          warehouse: itm.warehouse,
          quantity: calc.quantity,
          uom: itm.uom || 'PCS',
          rate: calc.rate,
          discount: calc.discount,
          discountType: calc.discountType,
          taxableAmount: calc.taxableAmount,
          gstRate: calc.gstRate,
          gstAmount: calc.gstAmount,
          cgstAmount: calc.cgstAmount,
          sgstAmount: calc.sgstAmount,
          igstAmount: calc.igstAmount,
          totalAmount: calc.totalAmount,
          narration: itm.narration || '',
        });
        inventorySubtotal += calc.taxableAmount;
        inventoryTaxTotal += calc.gstAmount;
        inventoryGrandTotal += calc.totalAmount;
      }
    }

    voucher.inventoryItems = processedInventoryItems;
    voucher.inventorySubtotal = Math.round(inventorySubtotal * 100) / 100;
    voucher.inventoryTaxTotal = Math.round(inventoryTaxTotal * 100) / 100;
    voucher.inventoryGrandTotal = Math.round(inventoryGrandTotal * 100) / 100;
    voucher.isIntegrated = processedInventoryItems.length > 0;
  }

  if (targetStatus === 'posted' && !voucher.postedAt) {
    voucher.postedAt = new Date();
  }
  if (targetStatus === 'posted' && !voucher.postedBy) {
    voucher.postedBy = userId;
  }
  if (
    targetStatus === 'posted' &&
    voucher.isAdvance &&
    (!voucher.billAllocations || voucher.billAllocations.length === 0) &&
    (voucher.advanceRemaining || 0) === 0
  ) {
    voucher.advanceRemaining = voucher.grossAdvanceAmount || voucher.unallocatedAmount || totalDebit || 0;
  }

  if (targetStatus === 'posted') {
    await validateStockAvailability({
      companyId,
      inventoryItems: voucher.inventoryItems,
      voucherCategory: voucherType.category,
      excludeVoucherId: voucher._id,
      voucherTotal: totalDebit,
    });
  }

  await voucher.save();

  // Manage inventory movements on update
  if (targetStatus === 'posted' && voucher.inventoryItems && voucher.inventoryItems.length > 0) {
    await postInventoryMovements({
      companyId,
      branchId: voucher.branch,
      voucher,
      voucherCategory: voucherType.category,
    });
  } else {
    await revertInventoryMovements(voucher._id);
  }

  // If status is posted, update or create transaction
  if (targetStatus === 'posted') {
    const txType = (voucherType.category || 'journal').toLowerCase().replace(/\s+/g, '_');
    const validTxType = ['journal', 'payment', 'receipt', 'sales', 'purchase', 'contra'].includes(txType)
      ? txType
      : 'journal';

    await Transaction.findOneAndUpdate(
      {
        company: companyId,
        branch: voucher.branch || null,
        voucherType: voucherType._id,
        referenceNumber: oldVoucherNumber,
      },
      {
        company: companyId,
        branch: voucher.branch,
        date: voucher.date,
        type: validTxType,
        voucherType: voucherType._id,
        status: 'posted',
        referenceNumber: voucher.voucherNumber,
        description: voucher.narration || `${voucherType.name} #${voucher.voucherNumber}`,
      },
      { upsert: true, new: true }
    );
  }

  if (userId) {
    try {
      await AuditLog.create({
        company: companyId,
        performedBy: userId,
        action: 'VOUCHER_UPDATED',
        targetType: 'VOUCHER',
        targetId: voucher._id,
        targetName: newVoucherNumber,
        details: {
          voucherNumber: newVoucherNumber,
          previousVoucherNumber: oldVoucherNumber,
          date: newDate,
          totalDebit,
          totalCredit,
        },
      });
    } catch (auditErr) {
      console.warn('Failed to record AuditLog on voucher update:', auditErr.message);
    }
  }

  return await Voucher.findById(voucher._id)
    .populate('branch', 'name code city state')
    .populate('voucherType')
    .populate('party', 'name code alias accountType gstin pan mailingDetails taxDetails')
    .populate('linkedInventoryVoucher', 'voucherNumber date')
    .populate('inventoryItems.stockItem', 'name code hsnCode gstRate uom')
    .populate('inventoryItems.warehouse', 'name code')
    .populate({
      path: 'entries.ledger',
      select: 'name code alias group costCentresApplicable taxDetails hsnSacCode',
      populate: { path: 'group', select: 'name nature classification' },
    })
    .populate('entries.costCentreAllocations.costCategory', 'name code')
    .populate('entries.costCentreAllocations.costCentre', 'name code parent')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .populate('editHistory.editedBy', 'name email');
}

/**
 * Post an existing draft voucher.
 */
export async function postVoucher(companyId, voucherId, userId = null, overrideData = {}) {
  return withCompanyBooksLock(companyId, () => postVoucherLocked(companyId, voucherId, userId, overrideData));
}

async function postVoucherLocked(companyId, voucherId, userId = null, overrideData = {}) {
  const voucher = await Voucher.findOne({
    _id: voucherId,
    company: companyId,
  });

  if (!voucher) {
    const err = new Error('Voucher not found.');
    err.code = 'VOUCHER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (voucher.status === 'posted') {
    return voucher; // already posted
  }

  if (voucher.status === 'cancelled') {
    const err = new Error('Cannot post a cancelled voucher.');
    err.code = 'CANNOT_POST_CANCELLED_VOUCHER';
    err.statusCode = 400;
    throw err;
  }

  const voucherType = await VoucherType.findOne({
    _id: voucher.voucherType,
    company: companyId,
  });

  if (!voucherType) throw voucherError('Voucher type not found.', 'VOUCHER_TYPE_NOT_FOUND', 404);
  if (!voucherType.isActive) {
    throw voucherError(`Voucher type "${voucherType.name}" is currently disabled.`, 'VOUCHER_TYPE_INACTIVE');
  }
  if (isProvisionalType(voucherType)) {
    throw voucherError(
      `${voucherType.name} vouchers are provisional and never affect the books. Enter a Journal voucher to record this amount.`,
      'PROVISIONAL_VOUCHER'
    );
  }
  const company = await Company.findById(companyId).select('booksBeginningFrom').lean();
  resolveVoucherDate(company, voucher.date);
  await assertServiceOrderBillable(companyId, voucher.serviceOrderRecord, voucher._id);

  // Re-run validation as posted (debit == credit required)
  const { processedEntries, totalDebit, totalCredit, difference } =
    await processAndValidateEntries(
      companyId,
      voucher.entries,
      false, // isDraft = false
      voucherType?.allowZeroValuedTransactions,
      voucherType
    );

  // If voucherNumber was temporary draft number, generate real number
  let voucherNumber = voucher.voucherNumber;
  let numericalNumber = voucher.numericalNumber;
  if (!voucherNumber || voucherNumber.startsWith('DRAFT-')) {
    const autoGen = await getNextVoucherNumber(companyId, voucher.voucherType, voucher.date, voucher.branch);
    voucherNumber = autoGen.nextNumber;
    numericalNumber = autoGen.numericalNumber;
  }

  // Check duplicate voucher number within branch before posting
  {
    const duplicate = await Voucher.exists({
      _id: { $ne: voucher._id },
      company: companyId,
      branch: voucher.branch || null,
      voucherType: voucher.voucherType,
      voucherNumber,
    }).collation({ locale: 'en', strength: 2 });
    if (duplicate) {
      const err = new Error(
        `Voucher number "${voucherNumber}" already exists for this branch. Cannot post draft.`
      );
      err.code = 'DUPLICATE_VOUCHER_NUMBER';
      err.statusCode = 409;
      throw err;
    }
  }

  voucher.voucherNumber = voucherNumber;
  voucher.numericalNumber = numericalNumber;
  voucher.entries = processedEntries;
  voucher.totalDebit = totalDebit;
  voucher.totalCredit = totalCredit;
  voucher.difference = difference;
  voucher.status = 'posted';
  voucher.postedAt = new Date();
  voucher.postedBy = userId;
  voucher.updatedBy = userId;

  // Bills may have been settled since the draft was saved, so the allocation is worked out again.
  const voucherAmount = voucher.docValue > 0 ? voucher.docValue : totalDebit;
  const allocation = await validateAndProcessAllocation(
    companyId,
    voucher.party,
    {
      allocationMethod: voucher.allocationMethod,
      billAllocations: voucher.billAllocations,
      advanceAdjustments: voucher.advanceAdjustments,
    },
    voucherAmount,
    { entries: processedEntries }
  );
  const advance = resolveAdvance(voucher, allocation, voucherAmount);
  voucher.allocationMethod = allocation.allocationMethod;
  voucher.billAllocations = allocation.billAllocations;
  voucher.totalAllocated = allocation.totalAllocated;
  voucher.unallocatedAmount = allocation.unallocatedAmount;
  voucher.advanceAdjustments = allocation.advanceAdjustments;
  voucher.isAdvance = advance.isAdvance;
  voucher.grossAdvanceAmount = advance.grossAdvanceAmount;
  voucher.advanceRemaining = advance.advanceRemaining;

  const { warnings: postCreditLimitWarnings, overrides: postOverridesToRecord } = await enforceCreditLimits(
    companyId,
    processedEntries,
    {
      voucherDate: voucher.date,
      excludeVoucherId: voucher._id,
      override: {
        requested: Boolean(overrideData.overrideCreditLimit),
        reason: (overrideData.overrideReason || '').trim(),
        permitted: overrideData.canOverrideCreditLimit === true,
      },
    }
  );

  await validateStockAvailability({
    companyId,
    inventoryItems: voucher.inventoryItems,
    voucherCategory: voucherType.category,
    voucherTotal: totalDebit,
  });

  const draftBefore = await Voucher.findById(voucher._id).lean();
  await voucher.save();
  try {
    await postInventoryMovements({
      companyId,
      branchId: voucher.branch,
      voucher,
      voucherCategory: voucherType.category,
    });
    await applyAdvanceAdjustmentsOnPost(companyId, voucher);
  } catch (postErr) {
    await revertInventoryMovements(voucher._id);
    await Voucher.replaceOne({ _id: draftBefore._id }, draftBefore);
    throw postErr;
  }
  await markServiceOrderBilled(companyId, voucher.serviceOrderRecord, voucher._id);

  // Credit limit overrides recorded for postVoucher
  for (const ov of postOverridesToRecord) {
    try {
      await recordCreditLimitOverride(
        companyId,
        {
          ledgerId: ov.ledgerId,
          voucherId: voucher._id,
          voucherNumber,
          voucherTypeId: voucher.voucherType,
          voucherDate: voucher.date,
          voucherAmount: ov.amount,
          creditLimit: ov.check.creditLimit,
          currentOutstanding: ov.check.currentOutstanding,
          projectedOutstanding: ov.check.projectedOutstanding,
          exceededAmount: ov.check.exceededAmount,
          overrideReason: ov.reason,
        },
        userId
      );
    } catch (e) {
      console.error('Failed to record post override:', e);
    }
  }

  // Create transaction audit
  const txType = (voucherType?.category || 'journal').toLowerCase().replace(/\s+/g, '_');
  const validTxType = ['journal', 'payment', 'receipt', 'sales', 'purchase', 'contra'].includes(txType)
    ? txType
    : 'journal';

  await Transaction.create({
    company: companyId,
    branch: voucher.branch,
    date: voucher.date,
    type: validTxType,
    voucherType: voucher.voucherType,
    status: 'posted',
    referenceNumber: voucherNumber,
    description: voucher.narration || `${voucherType?.name || 'Voucher'} #${voucherNumber}`,
    createdBy: userId,
  });

  let budgetWarnings = [];
  try {
    const budgetCheck = await checkVoucherBudgetImpact(companyId, {
      date: voucher.date,
      branch: voucher.branch || null,
      entries: voucher.entries,
      voucherId: voucher._id,
    });
    budgetWarnings = budgetCheck.warnings || [];
  } catch (e) {}

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'VOUCHER_POSTED',
      targetType: 'VOUCHER',
      targetId: voucher._id,
      targetName: voucherNumber,
      details: {
        voucherNumber,
        status: 'posted',
        totalDebit: voucher.totalDebit,
        totalCredit: voucher.totalCredit,
      },
    });
  } catch (auditErr) {
    console.warn('Failed to record AuditLog on voucher post:', auditErr.message);
  }

  const savedPostDoc = await Voucher.findById(voucher._id)
    .populate('branch', 'name code city state')
    .populate('voucherType')
    .populate('party', 'name code alias accountType gstin pan mailingDetails taxDetails')
    .populate('linkedInventoryVoucher', 'voucherNumber date')
    .populate('inventoryItems.stockItem', 'name code hsnCode gstRate uom')
    .populate('inventoryItems.warehouse', 'name code')
    .populate({
      path: 'entries.ledger',
      select: 'name code alias group costCentresApplicable taxDetails hsnSacCode',
      populate: { path: 'group', select: 'name nature classification' },
    })
    .populate('entries.costCentreAllocations.costCategory', 'name code')
    .populate('entries.costCentreAllocations.costCentre', 'name code parent');

  const resPostObj = savedPostDoc ? (savedPostDoc.toObject ? savedPostDoc.toObject() : savedPostDoc) : {};
  resPostObj.budgetWarnings = budgetWarnings;
  resPostObj.creditLimitWarnings = postCreditLimitWarnings;
  return resPostObj;
}

/**
 * Cancel an existing voucher with reason and audit timestamp.
 */
export async function cancelVoucher(companyId, voucherId, reason, userId = null, options = {}) {
  return withCompanyBooksLock(companyId, () => cancelVoucherLocked(companyId, voucherId, reason, userId, options));
}

async function cancelVoucherLocked(companyId, voucherId, reason, userId, options) {
  if (!reason || !reason.trim()) {
    const err = new Error('A cancellation reason is required to cancel a voucher.');
    err.code = 'CANCELLATION_REASON_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  const target = await Voucher.findOne({ _id: voucherId, company: companyId }).lean();
  if (target) await assertVoucherReversible(companyId, target, { ...options, action: 'cancel' });
  // A correction checks the stock of the replacement instead
  if (target?.status === 'posted' && !options.isCorrection) await assertInventoryReversible(companyId, target._id);

  // Atomic conditional state claim prevents concurrent double-cancellation / double-correction races
  const voucher = await Voucher.findOneAndUpdate(
    {
      _id: voucherId,
      company: companyId,
      status: { $ne: 'cancelled' },
    },
    {
      $set: {
        status: 'cancelled',
        cancelledAt: new Date(),
        cancelledBy: userId,
        cancellationReason: reason.trim(),
        updatedBy: userId,
      },
    },
    { new: true }
  );

  if (!voucher) {
    const existing = await Voucher.findOne({ _id: voucherId, company: companyId })
      .select('status')
      .lean();
    if (!existing) {
      const err = new Error('Voucher not found.');
      err.code = 'VOUCHER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    const err = new Error('Voucher is already cancelled.');
    err.code = 'ALREADY_CANCELLED';
    err.statusCode = 400;
    throw err;
  }

  // A draft never had any effect to undo
  if (target?.status === 'posted') await releaseVoucherEffects(companyId, voucher, userId);

  // Update underlying Transaction if present (scoped by branch & voucherType for multi-branch numbering)
  await Transaction.updateMany(
    {
      company: companyId,
      branch: voucher.branch || null,
      voucherType: voucher.voucherType,
      referenceNumber: voucher.voucherNumber,
    },
    { $set: { status: 'cancelled' } }
  );

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'VOUCHER_CANCELLED',
      targetType: 'VOUCHER',
      targetId: voucher._id,
      targetName: voucher.voucherNumber,
      reason: reason.trim(),
      details: {
        voucherNumber: voucher.voucherNumber,
        status: 'cancelled',
      },
    });
  } catch (auditErr) {
    console.warn('Failed to record AuditLog on voucher cancel:', auditErr.message);
  }

  return voucher;
}

/**
 * Correct a posted voucher through the audit-safe Reversal & Repost workflow.
 * Preserves the original voucher (marked cancelled with reason & editHistory) and creates a balanced replacement posted voucher.
 */
export async function correctPostedVoucher(companyId, voucherId, correctionData = {}, userId = null) {
  return withCompanyBooksLock(companyId, () => correctPostedVoucherLocked(companyId, voucherId, correctionData, userId));
}

async function correctPostedVoucherLocked(companyId, voucherId, correctionData, userId) {
  const reason = String(correctionData.correctionReason || correctionData.reason || '').trim();
  if (!reason) {
    const err = new Error('A correction reason is required to reverse and repost a posted voucher.');
    err.code = 'CORRECTION_REASON_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  const existing = await Voucher.findOne({ _id: voucherId, company: companyId });
  if (!existing) {
    const err = new Error('Voucher not found.');
    err.code = 'VOUCHER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (existing.status !== 'posted') {
    const err = new Error('Only posted vouchers can be corrected via reversal and reposting.');
    err.code = 'INVALID_VOUCHER_STATUS';
    err.statusCode = 400;
    throw err;
  }

  // Dependency guards: prevent unsafe reversal of reconciled or downstream-linked vouchers
  const BankReconciliation = mongoose.models.BankReconciliation;
  if (BankReconciliation) {
    const hasReconciled = await BankReconciliation.exists({
      company: companyId,
      voucher: existing._id,
      status: 'reconciled',
    });
    if (hasReconciled) {
      const err = new Error(
        'Cannot reverse and correct this posted voucher because bank entries have already been reconciled. Unmatch bank reconciliation first.'
      );
      err.code = 'BANK_RECONCILED';
      err.statusCode = 400;
      throw err;
    }
  }

  const ReceivableInvoice = mongoose.models.ReceivableInvoice;
  if (ReceivableInvoice) {
    const linkedInvoice = await ReceivableInvoice.exists({
      company: companyId,
      voucher: existing._id,
      status: { $ne: 'cancelled' },
    });
    if (linkedInvoice) {
      const err = new Error(
        'This posted voucher is linked to an active Receivable Invoice. Edit or cancel the source Receivable Invoice instead.'
      );
      err.code = 'LINKED_RECEIVABLE_INVOICE';
      err.statusCode = 400;
      throw err;
    }
  }

  const VendorBill = mongoose.models.VendorBill;
  if (VendorBill) {
    const linkedBill = await VendorBill.exists({
      company: companyId,
      voucher: existing._id,
      status: { $ne: 'cancelled' },
    });
    if (linkedBill) {
      const err = new Error(
        'This posted voucher is linked to an active Vendor Bill. Edit or cancel the source Vendor Bill instead.'
      );
      err.code = 'LINKED_VENDOR_BILL';
      err.statusCode = 400;
      throw err;
    }
  }

  if (existing.linkedInventoryVoucher) {
    const err = new Error(
      'This posted voucher is linked to an Inventory Voucher. Reverse or unlink the Inventory Voucher first.'
    );
    err.code = 'LINKED_INVENTORY_VOUCHER';
    err.statusCode = 400;
    throw err;
  }

  const VoucherLink = mongoose.models.VoucherLink;
  if (VoucherLink) {
    const activeLink = await VoucherLink.exists({
      company: companyId,
      accountingVoucher: existing._id,
      status: { $ne: 'reversed' },
    });
    if (activeLink) {
      const err = new Error(
        'This posted voucher has an active Voucher Link. Reverse the voucher link before correcting.'
      );
      err.code = 'ACTIVE_VOUCHER_LINK';
      err.statusCode = 400;
      throw err;
    }
  }

  const ManualBillAllocation = mongoose.models.ManualBillAllocation;
  if (
    (Array.isArray(existing.billAllocations) && existing.billAllocations.length > 0) ||
    (Array.isArray(existing.advanceAdjustments) && existing.advanceAdjustments.length > 0) ||
    (ManualBillAllocation &&
      (await ManualBillAllocation.exists({
        company: companyId,
        status: 'active',
        $or: [
          { billVoucher: existing._id },
          { advanceVoucher: existing._id },
          { 'allocations.voucherId': existing._id },
        ],
      })))
  ) {
    const err = new Error(
      'This posted voucher has active bill allocations or advance adjustments. Revert allocations before correcting.'
    );
    err.code = 'BILL_ALLOCATION_EXISTS';
    err.statusCode = 400;
    throw err;
  }

  const hasInterest = await mongoose.models.InterestPosting?.exists({
    company: companyId,
    voucher: existing._id,
    status: 'posted',
  });
  if (hasInterest) {
    throw voucherError(
      'This voucher was created by interest calculation. Cancel it and post the interest again instead of correcting it.',
      'LINKED_INTEREST_POSTING'
    );
  }

  const voucherType = await VoucherType.findOne({
    _id: existing.voucherType,
    company: companyId,
  });
  if (!voucherType) {
    const err = new Error('Voucher type not found.');
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const nextDate = correctionData.date ? new Date(correctionData.date) : existing.date;
  if (isNaN(nextDate.getTime())) {
    const err = new Error('Invalid voucher date provided.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const nextNarration =
    correctionData.narration !== undefined ? correctionData.narration : existing.narration;
  const narrationValidation = validateNarration(nextNarration);
  if (!narrationValidation.isValid) {
    const err = new Error(narrationValidation.error);
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const candidateEntries = Array.isArray(correctionData.entries)
    ? correctionData.entries
    : existing.entries;

  const replacementInput = {
    voucherType: existing.voucherType,
    date: nextDate,
    branch: existing.branch || null,
    referenceNumber:
      correctionData.referenceNumber !== undefined
        ? correctionData.referenceNumber
        : existing.referenceNumber,
    referenceDate:
      correctionData.referenceDate !== undefined
        ? correctionData.referenceDate
        : existing.referenceDate,
    dueDate: correctionData.dueDate !== undefined ? correctionData.dueDate : existing.dueDate,
    referenceType:
      correctionData.referenceType !== undefined
        ? correctionData.referenceType
        : existing.referenceType,
    docValue: correctionData.docValue !== undefined ? correctionData.docValue : existing.docValue,
    instrumentNumber:
      correctionData.instrumentNumber !== undefined
        ? correctionData.instrumentNumber
        : existing.instrumentNumber,
    instrumentDate:
      correctionData.instrumentDate !== undefined
        ? correctionData.instrumentDate
        : existing.instrumentDate,
    payFavour:
      correctionData.payFavour !== undefined ? correctionData.payFavour : existing.payFavour,
    bankAccount:
      correctionData.bankAccount !== undefined ? correctionData.bankAccount : existing.bankAccount,
    party: correctionData.party !== undefined ? correctionData.party : existing.party,
    gstSupplyType:
      correctionData.gstSupplyType !== undefined
        ? correctionData.gstSupplyType
        : existing.gstSupplyType,
    isInterstate:
      correctionData.isInterstate !== undefined
        ? correctionData.isInterstate
        : existing.isInterstate,
    allocationMethod:
      correctionData.allocationMethod !== undefined
        ? correctionData.allocationMethod
        : // Only a voucher without bills can be corrected, so its money stands on account.
          normalizeBillAllocationMethod(existing.allocationMethod) === BILL_ALLOCATION.AGAINST_BILL
          ? BILL_ALLOCATION.ON_ACCOUNT
          : existing.allocationMethod,
    billAllocations: correctionData.billAllocations,
    advanceAdjustments: correctionData.advanceAdjustments,
    isAdvance:
      correctionData.isAdvance !== undefined ? correctionData.isAdvance : existing.isAdvance,
    narration: `${narrationValidation.value}${
      narrationValidation.value ? ' ' : ''
    }[Corrected from ${existing.voucherNumber}: ${reason}]`.slice(0, 1000),
    entries: candidateEntries,
    inventoryItems: Array.isArray(correctionData.inventoryItems)
      ? correctionData.inventoryItems
      : (existing.toObject().inventoryItems || []),
    serviceOrderRecord: existing.serviceOrderRecord || null,
    sorNumber: existing.sorNumber || '',
    status: 'posted',
    canOverrideCreditLimit: correctionData.canOverrideCreditLimit === true,
    idempotencyKey: correctionData.idempotencyKey
      ? String(correctionData.idempotencyKey).trim()
      : '',
    overrideCreditLimit: Boolean(correctionData.overrideCreditLimit),
    overrideReason: correctionData.overrideReason || '',
  };

  // Pre-check duplicate correction idempotency key before reversing the original voucher
  if (replacementInput.idempotencyKey) {
    const dupCorrection = await Voucher.findOne({
      company: companyId,
      idempotencyKey: replacementInput.idempotencyKey,
    })
      .select('voucherNumber')
      .lean();
    if (dupCorrection) {
      const err = new Error(
        `Duplicate posted voucher correction request detected (Replacement #${dupCorrection.voucherNumber}).`
      );
      err.code = 'DUPLICATE_SUBMISSION';
      err.statusCode = 409;
      throw err;
    }
  }

  const company = await Company.findById(companyId).select('booksBeginningFrom').lean();
  resolveVoucherDate(company, nextDate);

  // Pre-validate references & double-entry integrity BEFORE modifying the original posted voucher
  await validateVoucherAuxiliaryReferences(companyId, replacementInput);
  const { processedEntries, totalDebit, totalCredit } = await processAndValidateEntries(
    companyId,
    candidateEntries,
    false,
    voucherType.allowZeroValuedTransactions,
    voucherType
  );
  const interstate = Boolean(replacementInput.isInterstate);
  await validateStockAvailability({
    companyId,
    inventoryItems: replacementInput.inventoryItems
      .filter((item) => item?.stockItem)
      .map((item) => ({ ...item, ...calculateInventoryRow(item, interstate) })),
    voucherCategory: voucherType.category,
    excludeVoucherId: existing._id,
    voucherTotal: totalDebit,
  });

  // Snapshot original posted voucher & transaction state for safe rollback on failure
  const previousSnapshot = {
    voucherType: existing.voucherType,
    voucherNumber: existing.voucherNumber,
    date: existing.date,
    branch: existing.branch,
    referenceNumber: existing.referenceNumber,
    referenceDate: existing.referenceDate,
    status: existing.status,
    totalDebit: existing.totalDebit,
    totalCredit: existing.totalCredit,
    narration: existing.narration,
    entries: (existing.entries || []).map((e) => ({
      ledger: e.ledger,
      type: e.type,
      amount: e.amount,
      narration: e.narration,
      costCentreAllocations: e.costCentreAllocations,
    })),
  };

  // Step 1: Reverse/cancel original posted voucher cleanly
  await cancelVoucher(companyId, existing._id, `Reversed for correction: ${reason}`, userId, {
    isCorrection: true,
  });

  let replacementVoucher;
  try {
    // Step 2: Create replacement posted voucher with fresh sequential voucher number
    replacementVoucher = await createVoucher(companyId, replacementInput, userId);
  } catch (createErr) {
    // Compensating rollback: restore original posted voucher & Transaction if repost fails
    await Voucher.updateOne(
      { _id: existing._id, company: companyId },
      {
        $set: {
          status: 'posted',
          cancelledAt: null,
          cancelledBy: null,
          cancellationReason: '',
          updatedBy: existing.updatedBy,
        },
      }
    );
    await Transaction.updateMany(
      {
        company: companyId,
        branch: existing.branch || null,
        voucherType: existing.voucherType,
        referenceNumber: existing.voucherNumber,
      },
      { $set: { status: 'posted' } }
    );
    const restored = await Voucher.findById(existing._id);
    await postInventoryMovements({
      companyId,
      branchId: restored.branch,
      voucher: restored,
      voucherCategory: voucherType.category,
    });
    await markServiceOrderBilled(companyId, restored.serviceOrderRecord, restored._id);
    throw createErr;
  }

  // Record editHistory link on the original voucher and AuditLog
  const updatedSnapshot = {
    voucherType: replacementVoucher.voucherType?._id || replacementVoucher.voucherType,
    voucherNumber: replacementVoucher.voucherNumber,
    date: replacementVoucher.date,
    branch: replacementVoucher.branch?._id || replacementVoucher.branch || null,
    referenceNumber: replacementVoucher.referenceNumber,
    referenceDate: replacementVoucher.referenceDate,
    status: replacementVoucher.status,
    totalDebit,
    totalCredit,
    narration: replacementVoucher.narration,
    entries: processedEntries.map((e) => ({
      ledger: e.ledger,
      type: e.type,
      amount: e.amount,
      narration: e.narration,
      costCentreAllocations: e.costCentreAllocations,
    })),
  };

  await Voucher.updateOne(
    { _id: existing._id, company: companyId },
    {
      $set: {
        cancellationReason: `Reversed and replaced by ${replacementVoucher.voucherNumber}: ${reason}`.slice(0, 500),
      },
      $push: {
        editHistory: {
          editedBy: userId,
          editedAt: new Date(),
          voucherNumber: replacementVoucher.voucherNumber,
          date: nextDate,
          totalDebit,
          totalCredit,
          narration: replacementVoucher.narration,
          entries: processedEntries,
          changeSummary: `Posted voucher ${existing.voucherNumber} reversed and replaced by ${replacementVoucher.voucherNumber} (${reason})`,
          previousSnapshot,
          updatedSnapshot,
        },
      },
    }
  );

  if (userId) {
    try {
      await AuditLog.create({
        company: companyId,
        performedBy: userId,
        action: 'VOUCHER_CORRECTED',
        targetType: 'VOUCHER',
        targetId: existing._id,
        targetName: existing.voucherNumber,
        details: {
          originalVoucherId: existing._id,
          originalVoucherNumber: existing.voucherNumber,
          replacementVoucherId: replacementVoucher._id,
          replacementVoucherNumber: replacementVoucher.voucherNumber,
          correctionReason: reason,
          totalDebit,
          totalCredit,
        },
      });
    } catch (auditErr) {
      console.warn('Failed to record AuditLog on voucher correction:', auditErr.message);
    }
  }

  return {
    originalVoucherId: existing._id,
    originalVoucherNumber: existing.voucherNumber,
    voucher: replacementVoucher,
    budgetWarnings: replacementVoucher.budgetWarnings || [],
    creditLimitWarnings: replacementVoucher.creditLimitWarnings || [],
  };
}

/**
 * Delete a draft voucher.
 * Note: Only draft vouchers can be deleted. Posted or cancelled vouchers must be cancelled, not deleted.
 */
export async function deleteVoucher(companyId, voucherId, userId = null, isCompanyAdmin = false) {
  return withCompanyBooksLock(companyId, () => deleteVoucherLocked(companyId, voucherId, userId, isCompanyAdmin));
}

async function deleteVoucherLocked(companyId, voucherId, userId = null, isCompanyAdmin = false) {
  const voucher = await Voucher.findOne({
    _id: voucherId,
    company: companyId,
  });

  if (!voucher) {
    const err = new Error('Voucher not found.');
    err.code = 'VOUCHER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (voucher.status !== 'draft' && !isCompanyAdmin) {
    const err = new Error('Only Company Admin has permission to delete posted or cancelled accounting vouchers.');
    err.code = 'COMPANY_ADMIN_REQUIRED';
    err.statusCode = 403;
    throw err;
  }

  await assertVoucherReversible(companyId, voucher, { action: 'delete' });
  if (voucher.status === 'posted') await assertInventoryReversible(companyId, voucher._id);

  const voucherNumber = voucher.voucherNumber;
  const status = voucher.status;

  // If posted, remove corresponding Transaction record
  if (voucher.status === 'posted') {
    await Transaction.deleteOne({
      company: companyId,
      branch: voucher.branch || null,
      voucherType: voucher.voucherType,
      referenceNumber: voucherNumber,
    });
  }

  if (status === 'posted') await releaseVoucherEffects(companyId, voucher, userId);
  await Voucher.deleteOne({ _id: voucherId, company: companyId });

  if (userId) {
    try {
      await AuditLog.create({
        company: companyId,
        performedBy: userId,
        action: 'VOUCHER_DELETED',
        targetType: 'VOUCHER',
        targetId: voucherId,
        targetName: voucherNumber,
        details: {
          voucherNumber,
          status,
          deletedByCompanyAdmin: Boolean(isCompanyAdmin),
        },
      });
    } catch (auditErr) {
      console.warn('Failed to record AuditLog on voucher delete:', auditErr.message);
    }
  }

  return { deleted: true, voucherId, voucherNumber };
}

export async function deleteDraftVoucher(companyId, voucherId, userId = null, isSuperAdmin = false) {
  return deleteVoucher(companyId, voucherId, userId, isSuperAdmin);
}

