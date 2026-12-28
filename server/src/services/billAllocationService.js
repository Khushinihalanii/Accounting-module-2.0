import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';
import Ledger from '../models/Ledger.js';
import ManualBillAllocation from '../models/ManualBillAllocation.js';
import AuditLog from '../models/AuditLog.js';
import { getPartyOutstanding, determinePartyNature } from './outstandingService.js';
import {
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
} from './codeGeneratorService.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { requireMoney } from '../utils/money.js';
import {
  AUTO_FIFO,
  BILL_ALLOCATION,
  BILL_ALLOCATION_METHODS,
  LEGACY_BILL_ALLOCATION,
  NO_ALLOCATION,
  isStandardBillAllocation,
  normalizeBillAllocationMethod,
  unadjustedAmountType,
} from '../config/billAllocation.js';

const ALL_DATES = new Date('9999-12-31');

function allocationError(message, code, statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function findOpenBill(openBills, item) {
  const reference = String(item.billReference || '').trim().toLowerCase();
  return openBills.find((b) =>
    item.billVoucher && b.voucherId
      ? b.voucherId.toString() === item.billVoucher.toString()
      : b.billReference.toLowerCase() === reference
  );
}

function assertBillNotOnHold(bill) {
  if (!bill.isPaymentHold) return;
  throw allocationError(
    `Bill "${bill.billReference}" is currently on Payment Hold (${bill.holdReason || 'Disputed'}). Unhold it before allocation.`,
    'BILL_ON_HOLD'
  );
}

const ledgerIdOf = (entry) => String(entry.ledger?._id || entry.ledger);
const isOnPartyLedger = (voucher, partyId) =>
  (voucher.entries || []).some((entry) => ledgerIdOf(entry) === String(partyId));

/**
 * An advance can be booked to a separate ledger such as "Advance to Suppliers". Settling a bill
 * with it needs a journal that moves the amount to the party, otherwise the party stays unpaid
 * in the books. Returns null when the advance already stands on the party ledger.
 */
async function postAdvanceTransfer({ companyId, partyId, partyNature, advVoucher, amount, bills, date, documentNumber, userId }) {
  if (isOnPartyLedger(advVoucher, partyId)) return null;

  // Loaded on demand because voucherService itself imports this file.
  const { createVoucher, getCompanyGroupMap, isCashOrBankLedger } = await import('./voucherService.js');
  const { resolveVoucherTypeByCategory } = await import('./invoiceBillingHelper.js');

  const advanceSide = partyNature === 'receivable' ? 'Cr' : 'Dr';
  const partySide = advanceSide;
  const groupMap = await getCompanyGroupMap(companyId);
  const sideLedgers = await Ledger.find({
    _id: { $in: advVoucher.entries.filter((entry) => entry.type === advanceSide).map(ledgerIdOf) },
    company: companyId,
  }).lean();
  const holders = sideLedgers.filter((ledger) => !isCashOrBankLedger(ledger, groupMap));
  if (holders.length !== 1) {
    throw allocationError(
      `The ledger holding advance ${advVoucher.voucherNumber} could not be determined. Post a journal to move it to the party first.`,
      'ADVANCE_LEDGER_UNCLEAR'
    );
  }

  const journalType = await resolveVoucherTypeByCategory(companyId, 'Journal');
  return createVoucher(
    companyId,
    {
      voucherTypeId: journalType._id,
      branch: advVoucher.branch || null,
      date,
      party: partyId,
      status: 'posted',
      docValue: amount,
      referenceType: 'ADVANCE ADJUSTMENT',
      allocationMethod: BILL_ALLOCATION.AGAINST_BILL,
      billAllocations: bills,
      entries: [
        { ledger: partyId, type: partySide, amount },
        { ledger: holders[0]._id, type: partySide === 'Dr' ? 'Cr' : 'Dr', amount },
      ],
      narration: `Advance ${advVoucher.voucherNumber} adjusted against ${bills.map((b) => b.billReference).join(', ')} (${documentNumber})`.slice(0, 500),
    },
    userId
  );
}

async function cancelAdvanceTransfer(companyId, transferVoucherId, reason, userId) {
  if (!transferVoucherId) return;
  const active = await Voucher.exists({
    _id: transferVoucherId,
    company: companyId,
    status: { $ne: 'cancelled' },
  });
  if (!active) return;
  const { cancelVoucher } = await import('./voucherService.js');
  await cancelVoucher(companyId, transferVoucherId, reason, userId, { sourceDocument: 'manualBillAllocation' });
}

/**
 * Preview next unique Manual Bill Allocation document number.
 */
export async function previewNextManualAllocationNumber(companyId) {
  return previewNextCode({
    companyId,
    entityType: 'ManualBillAllocation',
    entityPrefix: 'MBA',
    padLength: 4,
    model: ManualBillAllocation,
    companyField: 'company',
    codeField: 'documentNumber',
  });
}

/**
 * Fetch eligible pending bills and available unadjusted advances for a party.
 * @param {string|ObjectId} companyId
 * @param {string|ObjectId} partyId
 * @param {Date|string} asOfDateParam
 */
export async function getPartyBillsAndAdvances(companyId, partyId, asOfDateParam = new Date(), branchScope = null) {
  if (!companyId || !partyId) {
    throw allocationError('Party ledger is required.', 'VALIDATION_ERROR');
  }

  const compId = new mongoose.Types.ObjectId(companyId);
  const pId = new mongoose.Types.ObjectId(partyId);

  const party = await Ledger.findOne({ _id: pId, company: compId })
    .populate('group', 'name code nature')
    .lean();

  if (!party) {
    const err = new Error('Party ledger not found.');
    err.code = 'PARTY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const partyNature = await determinePartyNature(compId, party);
  const branchQuery = branchScope?.isFiltered
    ? { _authBranchScope: branchScope, _includeUnassignedOpening: true }
    : null;
  const outstandingData = await getPartyOutstanding(compId, pId, asOfDateParam, branchQuery);

  // Filter open bills with positive remaining amount, sorted chronologically
  const eligibleBills = (outstandingData.openBills || [])
    .filter((b) => b.remainingAmount > 0)
    .sort((a, b) => new Date(a.billDate) - new Date(b.billDate))
    .map((b) => ({
      id: b.id,
      billReference: b.billReference || b.voucherNumber,
      partyReferenceNumber: b.partyReferenceNumber || b.billReference || b.voucherNumber || '',
      partyReferenceDate: b.partyReferenceDate || b.billDate || null,
      voucherId: b.voucherId || null,
      voucherNumber: b.voucherNumber || 'Direct Bill',
      voucherType: b.voucherType || 'Bill',
      entryType: b.entryType || (partyNature === 'receivable' ? 'DEBIT' : 'CREDIT'),
      billDate: b.billDate,
      dueDate: b.dueDate,
      creditPeriod: b.creditPeriod || 0,
      originalAmount: Math.round(b.originalAmount * 100) / 100,
      settledAmount: Math.round(b.settledAmount * 100) / 100,
      remainingAmount: Math.round(b.remainingAmount * 100) / 100,
      isOpening: Boolean(b.isOpening),
      isPaymentHold: Boolean(b.isPaymentHold),
      holdReason: b.holdReason || '',
      holdDate: b.holdDate || null,
      heldBy: b.heldBy || null,
    }));

  // Fetch registered advance vouchers from Voucher collection where advanceRemaining > 0
  const advFilter = {
    company: compId,
    party: pId,
    status: 'posted',
    isAdvance: true,
    advanceRemaining: { $gt: 0 },
  };
  if (branchScope?.isFiltered) {
    advFilter.branch = branchScope.mongoFilter;
  }
  const registeredAdvances = await Voucher.find(advFilter)
    .select('voucherNumber date referenceNumber referenceDate referenceType allocationMethod docValue totalDebit totalCredit advanceRemaining totalAllocated tdsDeductedOnAdvance tdsSection tdsRate tdsCalculationMode grossAdvanceAmount netDisbursedAmount tdsAct tdsFinancialYear tdsVendorPan postedAt createdBy postedBy billAllocations entries.ledger')
    .populate('createdBy', 'name email')
    .populate('postedBy', 'name email')
    .sort({ date: 1 })
    .lean();

  const formattedAdvances = [];
  const registeredIds = new Set();
  const advEntryType = partyNature === 'receivable' ? 'CREDIT' : 'DEBIT';

  const asOfEnd = new Date(outstandingData.asOfDate);
  for (const adv of registeredAdvances) {
    registeredIds.add(adv._id.toString());
    const grossAmt = adv.grossAdvanceAmount || adv.docValue || adv.totalDebit || adv.totalCredit || 0;
    let availAmt = Math.round(adv.advanceRemaining * 100) / 100;
    // An advance held on the party ledger can never offer more than is still unsettled there
    // (its reference number may already have settled a bill).
    const onPartyLedger = (adv.entries || []).some((e) => String(e.ledger) === String(pId));
    if (onPartyLedger && new Date(adv.date) <= asOfEnd) {
      const unsettled = (outstandingData.unadjustedAdvances || [])
        .filter((u) => u.voucherId && String(u.voucherId) === String(adv._id))
        .reduce((sum, u) => sum + u.amount, 0);
      availAmt = Math.min(availAmt, Math.round(unsettled * 100) / 100);
      if (availAmt <= 0) continue;
    }
    const prevAllocated = Math.max(0, Math.round((grossAmt - availAmt) * 100) / 100);
    formattedAdvances.push({
      voucherId: adv._id,
      voucherNumber: adv.voucherNumber,
      date: adv.date,
      partyReferenceNumber: adv.referenceNumber || adv.referenceType || '',
      partyReferenceDate: adv.referenceDate || adv.date,
      entryType: advEntryType,
      originalAmount: grossAmt,
      grossAdvanceAmount: grossAmt,
      previouslyAllocatedAmount: prevAllocated,
      netDisbursedAmount: adv.netDisbursedAmount || Math.max(0, Math.round((grossAmt - (adv.tdsDeductedOnAdvance || 0)) * 100) / 100),
      availableAdvance: availAmt,
      reference: adv.referenceNumber || adv.referenceType || 'Advance',
      allocationType: unadjustedAmountType(adv),
      tdsDeductedOnAdvance: adv.tdsDeductedOnAdvance || 0,
      tdsSection: adv.tdsSection || '',
      tdsRate: adv.tdsRate || 0,
      tdsCalculationMode: adv.tdsCalculationMode || 'None',
      tdsAct: adv.tdsAct || '',
      tdsFinancialYear: adv.tdsFinancialYear || '',
      tdsVendorPan: adv.tdsVendorPan || '',
      postedAt: adv.postedAt || null,
      createdBy: adv.createdBy || null,
      postedBy: adv.postedBy || null,
      billAllocations: adv.billAllocations || [],
    });
  }

  // Also include any unadjusted advances from outstanding service not tracked in registeredAdvances
  for (const uAdv of (outstandingData.unadjustedAdvances || [])) {
    if (uAdv.voucherId && registeredIds.has(uAdv.voucherId.toString())) continue;
    const origAmt = Math.round((uAdv.originalAmount || uAdv.amount) * 100) / 100;
    const availAmt = Math.round(uAdv.amount * 100) / 100;
    formattedAdvances.push({
      voucherId: uAdv.voucherId || null,
      voucherNumber: uAdv.voucherNumber || 'Advance',
      date: uAdv.date,
      partyReferenceNumber: uAdv.partyReferenceNumber || uAdv.reference || '',
      partyReferenceDate: uAdv.partyReferenceDate || uAdv.date,
      entryType: uAdv.entryType || advEntryType,
      originalAmount: origAmt,
      previouslyAllocatedAmount: Math.max(0, Math.round((origAmt - availAmt) * 100) / 100),
      availableAdvance: availAmt,
      reference: uAdv.reference || uAdv.allocationType || 'On Account',
      allocationType: uAdv.allocationType,
    });
  }

  const totalOutstanding = eligibleBills.reduce((acc, b) => acc + b.remainingAmount, 0);
  const totalAdvances = formattedAdvances.reduce((acc, a) => acc + a.availableAdvance, 0);

  return {
    party: {
      _id: party._id,
      name: party.name,
      code: party.code || '',
      accountType: party.accountType || '',
      nature: partyNature,
      openingBalance: party.openingBalance || 0,
      openingBalanceType: party.openingBalanceType || 'Dr',
    },
    openBills: eligibleBills,
    unadjustedAdvances: formattedAdvances,
    totalOutstanding: Math.round(totalOutstanding * 100) / 100,
    totalAdvances: Math.round(totalAdvances * 100) / 100,
    netOutstanding: Math.round((totalOutstanding - totalAdvances) * 100) / 100,
  };
}

/**
 * Compute chronological FIFO allocation across eligible open bills.
 * @param {Array} openBills
 * @param {number} voucherAmount
 */
export function computeFifoAllocation(openBills = [], voucherAmount = 0) {
  const sortedBills = [...openBills].sort((a, b) => new Date(a.billDate) - new Date(b.billDate));
  let remainingToAllocate = Math.max(0, parseFloat(voucherAmount) || 0);

  const billAllocations = [];
  let totalAllocated = 0;

  for (const bill of sortedBills) {
    if (remainingToAllocate <= 0) break;
    if (bill.isPaymentHold) continue; // Skip held bills in FIFO allocation
    const billRem = Math.round(bill.remainingAmount * 100) / 100;
    if (billRem <= 0) continue;

    const alloc = Math.round(Math.min(remainingToAllocate, billRem) * 100) / 100;
    if (alloc > 0) {
      billAllocations.push({
        billVoucher: bill.voucherId || null,
        billReference: bill.billReference || bill.voucherNumber || '',
        billDate: bill.billDate,
        dueDate: bill.dueDate,
        originalAmount: bill.originalAmount,
        previousOutstanding: billRem,
        allocatedAmount: alloc,
        remainingOutstanding: Math.round((billRem - alloc) * 100) / 100,
        isOpening: Boolean(bill.isOpening),
      });

      totalAllocated = Math.round((totalAllocated + alloc) * 100) / 100;
      remainingToAllocate = Math.round((remainingToAllocate - alloc) * 100) / 100;
    }
  }

  const unallocatedAmount = Math.max(0, Math.round(remainingToAllocate * 100) / 100);

  return {
    billAllocations,
    totalAllocated,
    unallocatedAmount,
    isAdvance: unallocatedAmount > 0,
    advanceRemaining: unallocatedAmount,
  };
}

/**
 * The amount a voucher can settle for its party: the party's own rows on the settling side
 * (Cr for a customer, Dr for a vendor). When the party has no row of its own, such as an advance
 * booked to a separate ledger, the voucher amount counts.
 */
export async function getSettlementAmount(companyId, partyId, entries, voucherAmount = 0) {
  const total = Math.round((parseFloat(voucherAmount) || 0) * 100) / 100;
  const ownRows = (entries || []).filter((entry) => entry.ledger && ledgerIdOf(entry) === String(partyId));
  if (!partyId || ownRows.length === 0) return total;

  const party = await Ledger.findOne({ _id: partyId, company: companyId }).lean();
  if (!party) throw allocationError('Party ledger not found.', 'PARTY_NOT_FOUND', 404);
  const settlingSide = (await determinePartyNature(companyId, party)) === 'receivable' ? 'Cr' : 'Dr';
  const sum = ownRows
    .filter((entry) => entry.type === settlingSide)
    .reduce((acc, entry) => acc + (Number(entry.amount) || 0), 0);
  return Math.round(sum * 100) / 100;
}

/**
 * Validate and prepare allocation data payload for voucher creation or update.
 * @param {string|ObjectId} companyId
 * @param {string|ObjectId} partyId
 * @param {Object} allocationData - allocationMethod, billAllocations, advanceAdjustments
 * @param {number} voucherAmount
 * @param {Object} [options]
 * @param {Array} [options.entries] - voucher rows; limit the allocation to the party's own amount
 * @param {boolean} [options.isDraft] - a draft may still be waiting for its bills to be chosen
 */
export async function validateAndProcessAllocation(
  companyId,
  partyId,
  allocationData = {},
  voucherAmount = 0,
  { entries = null, isDraft = false } = {}
) {
  const requested = String(allocationData.allocationMethod || NO_ALLOCATION).trim();
  const method = normalizeBillAllocationMethod(requested);
  if (method !== NO_ALLOCATION && method !== AUTO_FIFO && !isStandardBillAllocation(method)) {
    throw allocationError(
      `Bill Allocation must be one of: ${BILL_ALLOCATION_METHODS.join(', ')}.`,
      'INVALID_ALLOCATION_METHOD'
    );
  }
  const hasBills =
    Array.isArray(allocationData.billAllocations) &&
    allocationData.billAllocations.some((item) => Number(item?.allocatedAmount) !== 0);

  if (method === NO_ALLOCATION || !partyId) {
    if (method === BILL_ALLOCATION.AGAINST_BILL && hasBills) {
      throw allocationError('Select the party before allocating bills.', 'PARTY_REQUIRED');
    }
    const amount = Math.round((parseFloat(voucherAmount) || 0) * 100) / 100;
    return {
      allocationMethod: NO_ALLOCATION,
      billAllocations: [],
      totalAllocated: 0,
      unallocatedAmount: amount,
      isAdvance: false,
      advanceRemaining: 0,
      advanceAdjustments: [],
    };
  }

  const vAmt = await getSettlementAmount(companyId, partyId, entries, voucherAmount);
  if (vAmt <= 0 && hasBills && method === BILL_ALLOCATION.AGAINST_BILL) {
    throw allocationError(
      'This voucher does not pay or receive any amount for the selected party, so it cannot be set against a bill.',
      'NOTHING_TO_ALLOCATE'
    );
  }
  /** Money kept on the party without a bill: an advance, or an on-account balance. */
  const keepUnadjusted = (allocationMethod, advanceAdjustments) => ({
    allocationMethod,
    billAllocations: [],
    totalAllocated: 0,
    unallocatedAmount: vAmt,
    isAdvance: vAmt > 0,
    advanceRemaining: vAmt,
    advanceAdjustments,
    settlementAmount: vAmt,
  });

  const advanceAdjustments = await validateAdvanceAdjustments(
    companyId,
    partyId,
    allocationData.advanceAdjustments,
    vAmt
  );

  // 1. Advance and On Account: nothing is set against a bill now; Manual Bill Allocation can do it later
  if (method === BILL_ALLOCATION.ADVANCE || method === BILL_ALLOCATION.ON_ACCOUNT) {
    return keepUnadjusted(method, advanceAdjustments);
  }

  // 2. Automatic oldest-first allocation, still accepted from older API callers.
  // A draft keeps the name because its bills are worked out again on posting.
  if (method === AUTO_FIFO) {
    const context = await getPartyBillsAndAdvances(companyId, partyId);
    const fifoResult = computeFifoAllocation(context.openBills || [], vAmt);
    if (!isDraft && fifoResult.billAllocations.length === 0) {
      return keepUnadjusted(BILL_ALLOCATION.ON_ACCOUNT, advanceAdjustments);
    }
    return {
      allocationMethod: isDraft ? AUTO_FIFO : BILL_ALLOCATION.AGAINST_BILL,
      billAllocations: fifoResult.billAllocations,
      totalAllocated: fifoResult.totalAllocated,
      unallocatedAmount: fifoResult.unallocatedAmount,
      isAdvance: fifoResult.isAdvance,
      advanceRemaining: fifoResult.advanceRemaining,
      advanceAdjustments,
      settlementAmount: vAmt,
    };
  }

  // 3. Against Bill: one or more open bills, each settled in part or in full
  {
    const rawAllocations = Array.isArray(allocationData.billAllocations) ? allocationData.billAllocations : [];
    // Bills are looked up without a date limit: a future-dated bill may be chosen, and later payments count.
    const context = await getPartyBillsAndAdvances(companyId, partyId, ALL_DATES);
    const openBills = context.openBills || [];
    const usedBills = new Set();
    const processedAllocations = [];
    let totalAllocated = 0;

    for (let i = 0; i < rawAllocations.length; i++) {
      const item = rawAllocations[i];
      const allocAmt = requireMoney(item.allocatedAmount, 'Allocated amount');
      if (allocAmt === 0) continue;

      const matchedBill = findOpenBill(openBills, item);
      if (!matchedBill) {
        throw allocationError(
          `Bill "${item.billReference || item.billVoucher || ''}" is not an open bill of this party. It may already be settled or cancelled. Refresh the bill list and select again.`,
          'BILL_NOT_FOUND'
        );
      }
      assertBillNotOnHold(matchedBill);

      if (usedBills.has(matchedBill.id)) {
        throw allocationError(
          `Bill "${matchedBill.billReference}" is selected more than once. Combine the amounts into a single line.`,
          'DUPLICATE_BILL_IN_BATCH'
        );
      }
      usedBills.add(matchedBill.id);
      const prevOut = Math.round(matchedBill.remainingAmount * 100) / 100;

      if (allocAmt > prevOut + 0.005) {
        throw allocationError(
          `Allocated amount (₹${allocAmt}) for bill "${matchedBill.billReference}" exceeds current outstanding balance (₹${prevOut}).`,
          'ALLOCATION_EXCEEDS_BALANCE'
        );
      }

      const remainingOut = Math.max(0, Math.round((prevOut - allocAmt) * 100) / 100);

      processedAllocations.push({
        billVoucher: matchedBill.voucherId || null,
        billReference: matchedBill.billReference,
        billDate: matchedBill.billDate,
        dueDate: matchedBill.dueDate,
        originalAmount: matchedBill.originalAmount,
        previousOutstanding: prevOut,
        allocatedAmount: allocAmt,
        remainingOutstanding: remainingOut,
        isOpening: Boolean(matchedBill.isOpening),
      });

      totalAllocated = Math.round((totalAllocated + allocAmt) * 100) / 100;
    }

    if (totalAllocated > vAmt + 0.005) {
      throw allocationError(
        `Total allocated amount (₹${totalAllocated}) cannot exceed the voucher amount for this party (₹${vAmt}).`,
        'ALLOCATION_EXCEEDS_VOUCHER'
      );
    }

    if (processedAllocations.length === 0 && !isDraft) {
      // Older callers named this option without choosing bills; the money stays on account.
      if (Object.hasOwn(LEGACY_BILL_ALLOCATION, requested)) {
        return keepUnadjusted(BILL_ALLOCATION.ON_ACCOUNT, advanceAdjustments);
      }
      throw allocationError(
        'Select at least one outstanding bill for "Against Bill", or choose "Advance" or "On Account".',
        'BILL_SELECTION_REQUIRED'
      );
    }

    const unallocated = Math.max(0, Math.round((vAmt - totalAllocated) * 100) / 100);

    return {
      allocationMethod: BILL_ALLOCATION.AGAINST_BILL,
      billAllocations: processedAllocations,
      totalAllocated,
      unallocatedAmount: unallocated,
      isAdvance: unallocated > 0,
      advanceRemaining: unallocated,
      advanceAdjustments,
      settlementAmount: vAmt,
    };
  }
}

/**
 * Clean advance adjustment inputs and check each one against the live balance of a posted advance of the party.
 */
async function validateAdvanceAdjustments(companyId, partyId, adjustments, voucherAmount) {
  if (!Array.isArray(adjustments)) return [];
  const clean = [];
  const usedByAdvance = new Map();
  let total = 0;

  for (const adj of adjustments) {
    const amt = requireMoney(adj.adjustedAmount, 'Adjusted amount');
    if (amt === 0) continue;

    const advance = mongoose.Types.ObjectId.isValid(adj.advanceVoucher)
      ? await Voucher.findOne({
          _id: adj.advanceVoucher,
          company: companyId,
          status: 'posted',
          isAdvance: true,
          $or: [{ party: partyId }, { 'entries.ledger': partyId }],
        })
          .select('voucherNumber advanceRemaining entries.ledger')
          .lean()
      : null;
    if (!advance) {
      throw allocationError(
        `Advance voucher ${adj.advanceVoucherNumber || ''} was not found for this party or is not posted.`.replace('  ', ' '),
        'ADVANCE_NOT_AVAILABLE'
      );
    }

    if (!isOnPartyLedger(advance, partyId)) {
      throw allocationError(
        `Advance ${advance.voucherNumber} is booked to a separate advance ledger. Adjust it from Manual Bill Allocation, which also posts the transfer entry.`,
        'ADVANCE_NOT_ON_PARTY_LEDGER'
      );
    }

    const key = String(advance._id);
    const used = Math.round(((usedByAdvance.get(key) || 0) + amt) * 100) / 100;
    if (used > (advance.advanceRemaining || 0) + 0.005) {
      throw allocationError(
        `Adjusted amount (₹${used}) exceeds available advance remaining (₹${advance.advanceRemaining || 0}) on voucher ${advance.voucherNumber}.`,
        'INSUFFICIENT_ADVANCE_BALANCE'
      );
    }
    usedByAdvance.set(key, used);
    total = Math.round((total + amt) * 100) / 100;

    clean.push({
      advanceVoucher: advance._id,
      advanceVoucherNumber: advance.voucherNumber,
      adjustedAmount: amt,
      adjustedDate: adj.adjustedDate ? new Date(adj.adjustedDate) : new Date(),
      notes: (adj.notes || '').trim(),
    });
  }

  if (total > voucherAmount + 0.005) {
    throw allocationError(
      `Total advance adjusted (₹${total}) cannot exceed the voucher document amount (₹${voucherAmount}).`,
      'ADJUSTMENT_EXCEEDS_VOUCHER'
    );
  }
  return clean;
}

/**
 * Apply advance adjustments when a voucher is posted: decrement advanceRemaining on referenced advance vouchers.
 */
export async function applyAdvanceAdjustmentsOnPost(companyId, voucherDoc) {
  if (!voucherDoc || !Array.isArray(voucherDoc.advanceAdjustments) || voucherDoc.advanceAdjustments.length === 0) {
    return;
  }

  const applied = [];
  for (const adj of voucherDoc.advanceAdjustments) {
    if (!adj.advanceVoucher || adj.adjustedAmount <= 0) continue;

    const updated = await Voucher.findOneAndUpdate(
      {
        _id: adj.advanceVoucher,
        company: companyId,
        status: 'posted',
        advanceRemaining: { $gte: adj.adjustedAmount - 0.005 },
      },
      [
        {
          $set: {
            advanceRemaining: {
              $max: [0, { $round: [{ $subtract: ['$advanceRemaining', adj.adjustedAmount] }, 2] }],
            },
          },
        },
      ],
      { new: true }
    );
    if (!updated) {
      await revertAdvanceAdjustments(companyId, { advanceAdjustments: applied });
      throw allocationError(
        `Advance voucher ${adj.advanceVoucherNumber || ''} no longer has enough unadjusted balance.`,
        'INSUFFICIENT_ADVANCE_BALANCE',
        409
      );
    }
    applied.push(adj);
  }
}

/**
 * Revert advance adjustments when a voucher is cancelled or modified.
 */
export async function revertAdvanceAdjustments(companyId, voucherDoc) {
  if (!voucherDoc || !Array.isArray(voucherDoc.advanceAdjustments) || voucherDoc.advanceAdjustments.length === 0) {
    return;
  }

  for (const adj of voucherDoc.advanceAdjustments) {
    if (!adj.advanceVoucher || adj.adjustedAmount <= 0) continue;

    await Voucher.updateOne({ _id: adj.advanceVoucher, company: companyId }, [
      {
        $set: {
          advanceRemaining: { $round: [{ $add: [{ $ifNull: ['$advanceRemaining', 0] }, adj.adjustedAmount] }, 2] },
        },
      },
    ]);
  }
}

/**
 * Toggle Payment Hold status on a specific invoice/bill voucher
 * @param {Object} params
 * @param {string|ObjectId} params.companyId
 * @param {string|ObjectId} params.voucherId
 * @param {boolean} params.isHold
 * @param {string} params.reason
 * @param {string|ObjectId} params.userId
 */
export async function toggleBillPaymentHold({ companyId, voucherId, isHold, reason, userId }) {
  if (!companyId || !voucherId) {
    throw allocationError('Bill / Invoice voucher is required.', 'VALIDATION_ERROR');
  }

  const voucher = await Voucher.findOne({
    _id: voucherId,
    company: companyId,
  });

  if (!voucher) {
    throw allocationError('Bill / Invoice voucher not found.', 'VOUCHER_NOT_FOUND', 404);
  }

  const holdBool = Boolean(isHold);
  if (holdBool && (!reason || !reason.trim())) {
    throw allocationError('A mandatory hold reason must be provided to put a bill on Payment Hold.', 'HOLD_REASON_REQUIRED');
  }

  const cleanReason = (reason || '').trim();
  const historyEntry = {
    held: holdBool,
    reason: holdBool ? cleanReason : (cleanReason || 'Unhold by user'),
    changedAt: new Date(),
    changedBy: userId ? new mongoose.Types.ObjectId(userId) : null,
  };

  voucher.isPaymentHold = holdBool;
  voucher.holdReason = holdBool ? cleanReason : '';
  voucher.holdDate = holdBool ? new Date() : null;
  voucher.heldBy = holdBool && userId ? new mongoose.Types.ObjectId(userId) : null;
  voucher.holdHistory = voucher.holdHistory || [];
  voucher.holdHistory.push(historyEntry);

  await voucher.save();

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'BILL_HOLD_UPDATED',
      targetType: 'VOUCHER',
      targetId: voucher._id,
      targetName: voucher.voucherNumber,
      details: {
        isPaymentHold: voucher.isPaymentHold,
        holdReason: voucher.holdReason,
      },
    });
  } catch (auditErr) {
    console.warn('Failed to write AuditLog for bill hold toggle:', auditErr.message);
  }

  return {
    voucherId: voucher._id,
    voucherNumber: voucher.voucherNumber,
    isPaymentHold: voucher.isPaymentHold,
    holdReason: voucher.holdReason,
    holdDate: voucher.holdDate,
    heldBy: voucher.heldBy,
    holdHistory: voucher.holdHistory,
  };
}

/**
 * Execute a manual multi-bill allocation mapping advances against open bills
 * @param {Object} params
 * @param {string|ObjectId} params.companyId
 * @param {string|ObjectId} params.partyId
 * @param {Array} params.allocations - Array of { billVoucher, billReference, allocatedAmount }
 * @param {Array} params.advanceAdjustments - Array of { advanceVoucher, adjustedAmount }
 * @param {string} [params.remarks]
 * @param {string|ObjectId} params.userId
 * @param {(voucher: {branch: any}) => void} [params.authorizeVoucher] - throws when the user may not use a voucher's branch
 */
export async function executeManualBillAllocation(params) {
  return withCompanyBooksLock(params.companyId, () => executeManualBillAllocationLocked(params));
}

async function executeManualBillAllocationLocked({
  companyId,
  partyId,
  documentNumber = '',
  allocationDate = null,
  billType = '',
  partyType = '',
  sourceBill = null,
  allocations = [],
  advanceAdjustments = [],
  remarks = '',
  userId = null,
  authorizeVoucher = null,
}) {
  if (!companyId || !partyId) {
    throw allocationError('Party ledger is required.', 'VALIDATION_ERROR');
  }

  const validAllocations = (Array.isArray(allocations) ? allocations : [])
    .map((a) => ({ ...a, allocatedAmount: requireMoney(a.allocatedAmount, 'Allocated amount') }))
    .filter((a) => a.allocatedAmount > 0);
  const validAdvances = (Array.isArray(advanceAdjustments) ? advanceAdjustments : [])
    .map((adv) => ({ ...adv, adjustedAmount: requireMoney(adv.adjustedAmount, 'Adjusted amount') }))
    .filter((adv) => adv.adjustedAmount > 0);

  if (validAllocations.length === 0) {
    const err = new Error('At least one bill allocation with amount > 0 is required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }
  if (validAdvances.length === 0) {
    const err = new Error('At least one advance adjustment with amount > 0 is required.');
    err.statusCode = 400;
    err.code = 'VALIDATION_ERROR';
    throw err;
  }

  const totalAllocated = Math.round(validAllocations.reduce((acc, a) => acc + a.allocatedAmount, 0) * 100) / 100;
  const totalAdjusted = Math.round(validAdvances.reduce((acc, a) => acc + a.adjustedAmount, 0) * 100) / 100;

  if (Math.abs(totalAllocated - totalAdjusted) > 0.005) {
    const err = new Error(
      `Total allocated amount (₹${totalAllocated}) must exactly match total advances applied (₹${totalAdjusted}).`
    );
    err.statusCode = 400;
    err.code = 'UNBALANCED_ALLOCATION';
    throw err;
  }

  // Fetch current open bills and available advances for strict real-time validation
  const context = await getPartyBillsAndAdvances(companyId, partyId);
  const openBills = context.openBills || [];
  const availableAdvances = context.unadjustedAdvances || [];

  const processedBillItems = [];
  const seenBillKeys = new Set();
  for (const item of validAllocations) {
    const allocAmt = item.allocatedAmount;
    const matchedBill = findOpenBill(openBills, item);

    if (!matchedBill) {
      const err = new Error(`Open bill "${item.billReference}" not found for this party.`);
      err.statusCode = 400;
      err.code = 'BILL_NOT_FOUND';
      throw err;
    }

    const billDedupeKey = matchedBill.voucherId
      ? `v:${matchedBill.voucherId.toString()}`
      : `r:${matchedBill.billReference.toLowerCase()}`;
    if (seenBillKeys.has(billDedupeKey)) {
      const err = new Error(
        `Duplicate bill entry "${matchedBill.billReference}" in allocation request. Combine amounts into a single line.`
      );
      err.statusCode = 400;
      err.code = 'DUPLICATE_BILL_IN_BATCH';
      throw err;
    }
    seenBillKeys.add(billDedupeKey);

    assertBillNotOnHold(matchedBill);

    if (allocAmt > matchedBill.remainingAmount + 0.005) {
      const err = new Error(
        `Allocated amount (₹${allocAmt}) for bill "${matchedBill.billReference}" exceeds current outstanding balance (₹${matchedBill.remainingAmount}).`
      );
      err.statusCode = 400;
      err.code = 'ALLOCATION_EXCEEDS_BALANCE';
      throw err;
    }

    // Verify bill belongs to same party ledger when linked to a posted Voucher
    if (matchedBill.voucherId) {
      const bVoucher = await Voucher.findOne({ _id: matchedBill.voucherId, company: companyId })
        .select('party entries')
        .lean();
      const belongsToParty =
        bVoucher &&
        ((bVoucher.party && bVoucher.party.toString() === partyId.toString()) ||
          (bVoucher.entries || []).some((e) => (e.ledger?._id || e.ledger)?.toString() === partyId.toString()));
      if (!belongsToParty) {
        const err = new Error(`Bill "${matchedBill.billReference}" does not belong to the selected party ledger.`);
        err.statusCode = 400;
        err.code = 'CROSS_PARTY_ALLOCATION_FORBIDDEN';
        throw err;
      }
    }

    processedBillItems.push({
      billVoucher: matchedBill.voucherId || null,
      billReference: matchedBill.billReference,
      billDate: item.billDate ? new Date(item.billDate) : matchedBill.billDate,
      partyReferenceNumber:
        item.partyReferenceNumber !== undefined
          ? String(item.partyReferenceNumber || '').trim()
          : (matchedBill.partyReferenceNumber || matchedBill.billReference || ''),
      partyReferenceDate: item.partyReferenceDate
        ? new Date(item.partyReferenceDate)
        : (matchedBill.partyReferenceDate || matchedBill.billDate || null),
      originalAmount: matchedBill.originalAmount,
      previousOutstanding: matchedBill.remainingAmount,
      allocatedAmount: allocAmt,
      remainingOutstanding: Math.max(0, Math.round((matchedBill.remainingAmount - allocAmt) * 100) / 100),
      narration: String(item.narration || '').trim(),
      entryNature: matchedBill.entryType || (context.party?.nature === 'receivable' ? 'DEBIT' : 'CREDIT'),
      isOpening: Boolean(matchedBill.isOpening),
    });
  }

  const processedAdvanceItems = [];
  const seenAdvanceIds = new Set();
  for (const adv of validAdvances) {
    const adjAmt = adv.adjustedAmount;
    const advIdStr = String(adv.advanceVoucher || '');
    if (!advIdStr || seenAdvanceIds.has(advIdStr)) {
      const err = new Error('Duplicate advance voucher in adjustment batch. Duplicate adjustment is prevented.');
      err.statusCode = 400;
      err.code = 'DUPLICATE_ADVANCE_IN_BATCH';
      throw err;
    }
    seenAdvanceIds.add(advIdStr);

    const matchedAdv = availableAdvances.find(
      (a) => a.voucherId && a.voucherId.toString() === advIdStr
    );

    if (!matchedAdv) {
      const err = new Error(`Advance voucher not found or has no available balance.`);
      err.statusCode = 400;
      err.code = 'ADVANCE_NOT_AVAILABLE';
      throw err;
    }

    if (adjAmt > matchedAdv.availableAdvance + 0.005) {
      const err = new Error(
        `Adjusted amount (₹${adjAmt}) exceeds available advance remaining (₹${matchedAdv.availableAdvance}) on voucher ${matchedAdv.voucherNumber}.`
      );
      err.statusCode = 400;
      err.code = 'INSUFFICIENT_ADVANCE_BALANCE';
      throw err;
    }

    processedAdvanceItems.push({
      advanceVoucher: matchedAdv.voucherId,
      advanceVoucherNumber: matchedAdv.voucherNumber,
      adjustedAmount: adjAmt,
      availableBefore: matchedAdv.availableAdvance,
      availableAfter: Math.max(0, Math.round((matchedAdv.availableAdvance - adjAmt) * 100) / 100),
    });
  }

  if (authorizeVoucher) {
    const usedVouchers = await Voucher.find({
      _id: {
        $in: [
          ...processedBillItems.map((bill) => bill.billVoucher),
          ...processedAdvanceItems.map((adv) => adv.advanceVoucher),
        ].filter(Boolean),
      },
      company: companyId,
    })
      .select('branch')
      .lean();
    usedVouchers.forEach((voucher) => authorizeVoucher(voucher));
  }

  // Resolve or atomically generate unique Allocation Document Number (MBA-XXXX)
  const resolvedBillType =
    billType && ['CREDIT', 'DEBIT'].includes(String(billType).toUpperCase())
      ? String(billType).toUpperCase()
      : (context.party?.nature === 'receivable' ? 'CREDIT' : 'DEBIT');

  const resolvedPartyType =
    partyType?.trim() ||
    context.party?.accountType ||
    (context.party?.nature === 'receivable' ? 'Customer' : 'Vendor');

  let finalDocNumber = documentNumber ? String(documentNumber).trim().toUpperCase() : '';
  if (finalDocNumber) {
    const dupDoc = await ManualBillAllocation.findOne({ company: companyId, documentNumber: finalDocNumber }).lean();
    if (dupDoc) {
      const err = new Error(`Allocation Document Number "${finalDocNumber}" already exists.`);
      err.statusCode = 409;
      err.code = 'DUPLICATE_ALLOCATION_DOCUMENT_NUMBER';
      throw err;
    }
    await syncSequenceFloor({
      companyId,
      entityType: 'ManualBillAllocation',
      entityPrefix: 'MBA',
      codeValue: finalDocNumber,
    });
  } else {
    const allocCode = await allocateNextCode({
      companyId,
      entityType: 'ManualBillAllocation',
      entityPrefix: 'MBA',
      padLength: 4,
      model: ManualBillAllocation,
      companyField: 'company',
      codeField: 'documentNumber',
    });
    finalDocNumber = allocCode.code;
  }

  const parsedAllocDate = allocationDate ? new Date(allocationDate) : new Date();
  const safeAllocDate = isNaN(parsedAllocDate.getTime()) ? new Date() : parsedAllocDate;

  const normalizedSourceBill = sourceBill && typeof sourceBill === 'object'
    ? {
        voucherId: sourceBill.voucherId && mongoose.Types.ObjectId.isValid(sourceBill.voucherId) ? sourceBill.voucherId : null,
        billNumber: String(sourceBill.billNumber || '').trim(),
        billDate: sourceBill.billDate ? new Date(sourceBill.billDate) : null,
        billAmount: Math.round((parseFloat(sourceBill.billAmount) || 0) * 100) / 100,
        previouslyAllocatedAmount: Math.round((parseFloat(sourceBill.previouslyAllocatedAmount) || 0) * 100) / 100,
        balanceBefore: Math.round((parseFloat(sourceBill.balanceBefore) || 0) * 100) / 100,
        allocationAmount: Math.round((parseFloat(sourceBill.allocationAmount) || totalAllocated) * 100) / 100,
        balanceAllocationAmount: Math.max(
          0,
          Math.round(
            ((parseFloat(sourceBill.balanceBefore) || 0) -
              (parseFloat(sourceBill.allocationAmount) || totalAllocated)) *
              100
          ) / 100
        ),
      }
    : undefined;

  // Record the ManualBillAllocation audit document
  const allocationDoc = new ManualBillAllocation({
    company: companyId,
    documentNumber: finalDocNumber,
    party: partyId,
    partyType: resolvedPartyType,
    billType: resolvedBillType,
    allocationDate: safeAllocDate,
    ...(normalizedSourceBill ? { sourceBill: normalizedSourceBill } : {}),
    allocations: processedBillItems,
    advanceAdjustments: processedAdvanceItems,
    totalAllocatedAmount: totalAllocated,
    remarks: remarks?.trim() || 'Manual bill allocation',
    createdBy: userId || null,
    status: 'active',
  });

  await allocationDoc.save();

  const savedAdvances = [];
  const undoAllocation = async () => {
    allocationDoc.status = 'reverted';
    await ManualBillAllocation.deleteOne({ _id: allocationDoc._id });
    for (const adv of savedAdvances) {
      await Voucher.updateOne({ _id: adv._id, company: companyId }, { $set: adv.before });
    }
    for (const adv of allocationDoc.advanceAdjustments) {
      await cancelAdvanceTransfer(companyId, adv.transferVoucher, 'Bill allocation could not be completed', userId);
    }
  };

  try {
    // Apply advance reduction on each advance/credit/debit voucher and attach billAllocations
    let billIndex = 0;
    let currentBill = processedBillItems[billIndex];
    let billRemToAllocate = currentBill ? currentBill.allocatedAmount : 0;

    for (const advItem of processedAdvanceItems) {
      let advUnapplied = advItem.adjustedAmount;
      const advAllocationsToAdd = [];

      while (advUnapplied > 0.005 && billIndex < processedBillItems.length) {
        currentBill = processedBillItems[billIndex];
        const slice = Math.min(advUnapplied, billRemToAllocate);

        advAllocationsToAdd.push({
          billVoucher: currentBill.billVoucher,
          billReference: currentBill.billReference,
          billDate: currentBill.billDate,
          partyReferenceNumber: currentBill.partyReferenceNumber || '',
          partyReferenceDate: currentBill.partyReferenceDate || null,
          narration: currentBill.narration || '',
          allocationBatchId: allocationDoc._id,
          originalAmount: currentBill.originalAmount,
          previousOutstanding: currentBill.previousOutstanding,
          allocatedAmount: slice,
          remainingOutstanding: Math.max(0, Math.round((currentBill.previousOutstanding - slice) * 100) / 100),
          isOpening: currentBill.isOpening,
        });

        advUnapplied = Math.round((advUnapplied - slice) * 100) / 100;
        billRemToAllocate = Math.round((billRemToAllocate - slice) * 100) / 100;

        if (billRemToAllocate <= 0.005) {
          billIndex++;
          if (billIndex < processedBillItems.length) {
            billRemToAllocate = processedBillItems[billIndex].allocatedAmount;
          }
        }
      }

      // Atomically decrement remaining unadjusted balance on the posted voucher (advance / credit / debit)
      const advVoucher = await Voucher.findOne({
        _id: advItem.advanceVoucher,
        company: companyId,
        status: 'posted',
      });

      const advBelongsToParty =
        advVoucher &&
        ((advVoucher.party && advVoucher.party.toString() === partyId.toString()) ||
          (advVoucher.entries || []).some((e) => (e.ledger?._id || e.ledger)?.toString() === partyId.toString()));

      if (!advVoucher || !advBelongsToParty) {
        const err = new Error(
          `Advance/credit voucher ${advItem.advanceVoucherNumber} does not belong to this party or is not posted.`
        );
        err.statusCode = 400;
        err.code = 'CROSS_PARTY_ALLOCATION_FORBIDDEN';
        throw err;
      }

      const transfer = await postAdvanceTransfer({
        companyId,
        partyId,
        partyNature: context.party?.nature,
        advVoucher,
        amount: advItem.adjustedAmount,
        bills: advAllocationsToAdd.map(({ billVoucher, billReference, allocatedAmount }) => ({
          billVoucher,
          billReference,
          allocatedAmount,
        })),
        date: safeAllocDate,
        documentNumber: finalDocNumber,
        userId,
      });
      if (transfer) {
        const saved = allocationDoc.advanceAdjustments.find(
          (adv) => String(adv.advanceVoucher) === String(advVoucher._id)
        );
        saved.transferVoucher = transfer._id;
        saved.transferVoucherNumber = transfer.voucherNumber;
      }

      const newRem = Math.max(0, Math.round((advItem.availableBefore - advItem.adjustedAmount) * 100) / 100);
      const optimisticFilter = {
        _id: advVoucher._id,
        company: companyId,
        status: 'posted',
        advanceRemaining: advVoucher.advanceRemaining || 0,
      };

      const updatedAdv = await Voucher.findOneAndUpdate(
        optimisticFilter,
        {
          $set: {
            isAdvance: newRem > 0 ? true : Boolean(advVoucher.isAdvance),
            advanceRemaining: newRem,
            totalAllocated: Math.round(((advVoucher.totalAllocated || 0) + advItem.adjustedAmount) * 100) / 100,
          },
          $push: {
            billAllocations: { $each: advAllocationsToAdd },
          },
        },
        { new: true }
      );

      if (!updatedAdv) {
        const err = new Error(
          `Concurrent or duplicate adjustment prevented for advance voucher ${advItem.advanceVoucherNumber}.`
        );
        err.statusCode = 409;
        err.code = 'DUPLICATE_OR_EXCESS_ADVANCE_ADJUSTMENT';
        throw err;
      }
      savedAdvances.push({
        _id: advVoucher._id,
        before: {
          isAdvance: Boolean(advVoucher.isAdvance),
          advanceRemaining: advVoucher.advanceRemaining || 0,
          totalAllocated: advVoucher.totalAllocated || 0,
          billAllocations: advVoucher.toObject().billAllocations || [],
        },
      });
    }
    if (allocationDoc.isModified()) await allocationDoc.save();
  } catch (applyErr) {
    await undoAllocation();
    throw applyErr;
  }

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'BILL_ALLOCATION_CREATED',
      targetType: 'MANUAL_BILL_ALLOCATION',
      targetId: allocationDoc._id,
      targetName: `${finalDocNumber} (${processedAdvanceItems.map((a) => a.advanceVoucherNumber).join(', ')})`,
      details: {
        documentNumber: finalDocNumber,
        billType: resolvedBillType,
        partyType: resolvedPartyType,
        partyId,
        totalAllocatedAmount: totalAllocated,
        bills: processedBillItems.map((b) => ({
          billReference: b.billReference,
          partyReferenceNumber: b.partyReferenceNumber,
          allocatedAmount: b.allocatedAmount,
          narration: b.narration,
        })),
        advances: processedAdvanceItems.map((a) => ({
          advanceVoucherNumber: a.advanceVoucherNumber,
          adjustedAmount: a.adjustedAmount,
        })),
      },
    });
  } catch (auditErr) {
    console.warn('Failed to write AuditLog on bill allocation:', auditErr.message);
  }

  return allocationDoc;
}

/**
 * Revert a previous manual bill allocation batch
 * @param {Object} params
 * @param {string|ObjectId} params.companyId
 * @param {string|ObjectId} params.allocationId
 * @param {string} params.reason
 * @param {string|ObjectId} params.userId
 */
export async function revertManualBillAllocation(params) {
  return withCompanyBooksLock(params.companyId, () => revertManualBillAllocationLocked(params));
}

async function revertManualBillAllocationLocked({ companyId, allocationId, reason = '', userId = null }) {
  const allocation = await ManualBillAllocation.findOne({
    _id: allocationId,
    company: companyId,
  });

  if (!allocation) {
    throw allocationError('Manual bill allocation record not found.', 'ALLOCATION_NOT_FOUND', 404);
  }

  if (allocation.status === 'reverted') {
    throw allocationError('This allocation has already been reverted.', 'ALREADY_REVERTED');
  }

  // Marked first: cancelling a transfer journal below releases its allocations, which must not come back here
  allocation.status = 'reverted';
  allocation.revertedAt = new Date();
  allocation.revertedBy = userId ? new mongoose.Types.ObjectId(userId) : null;
  allocation.revertReason = reason?.trim() || 'Manual reversal by user';
  await allocation.save();

  // Restore advances on each advance voucher
  for (const adv of allocation.advanceAdjustments) {
    await cancelAdvanceTransfer(companyId, adv.transferVoucher, `Allocation reverted: ${allocation.revertReason}`, userId);
    const advVoucher = await Voucher.findOne({
      _id: adv.advanceVoucher,
      company: companyId,
    });

    if (advVoucher) {
      const restored = Math.round(((advVoucher.advanceRemaining || 0) + adv.adjustedAmount) * 100) / 100;
      advVoucher.advanceRemaining = restored;
      if (restored > 0 && advVoucher.isAdvance) {
        advVoucher.isAdvance = true;
      }
      advVoucher.totalAllocated = Math.max(0, Math.round(((advVoucher.totalAllocated || 0) - adv.adjustedAmount) * 100) / 100);

      // Remove only the bill allocations mapped in this allocation batch
      const allocRefs = new Set(allocation.allocations.map((a) => a.billReference.toLowerCase()));
      const batchIdStr = allocation._id.toString();
      advVoucher.billAllocations = (advVoucher.billAllocations || []).filter((b) => {
        if (b.allocationBatchId) {
          return b.allocationBatchId.toString() !== batchIdStr;
        }
        return !allocRefs.has((b.billReference || '').toLowerCase());
      });

      await advVoucher.save();
    }
  }

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'BILL_ALLOCATION_REVERTED',
      targetType: 'MANUAL_BILL_ALLOCATION',
      targetId: allocation._id,
      targetName: allocation.documentNumber || allocation._id.toString(),
      reason: allocation.revertReason,
      details: {
        partyId: allocation.party,
        totalAllocatedAmount: allocation.totalAllocatedAmount,
      },
    });
  } catch (auditErr) {
    console.warn('Failed to write AuditLog on bill allocation revert:', auditErr.message);
  }

  return allocation;
}

/**
 * Free everything that was allocated to or from a voucher that is being cancelled or deleted:
 * manual allocations are reverted as a whole, and bills named on a receipt/payment give the
 * amount back to that receipt/payment.
 */
export async function releaseVoucherAllocations(companyId, voucherId, userId = null) {
  return withCompanyBooksLock(companyId, async () => {
    const allocations = await ManualBillAllocation.find({
      company: companyId,
      status: 'active',
      $or: [
        { 'allocations.billVoucher': voucherId },
        { 'advanceAdjustments.advanceVoucher': voucherId },
        { 'advanceAdjustments.transferVoucher': voucherId },
      ],
    })
      .select('_id')
      .lean();
    for (const allocation of allocations) {
      await revertManualBillAllocationLocked({
        companyId,
        allocationId: allocation._id,
        reason: 'Released because a voucher in this allocation was cancelled or deleted',
        userId,
      });
    }

    const payers = await Voucher.find({
      company: companyId,
      status: 'posted',
      'billAllocations.billVoucher': voucherId,
    });
    for (const payer of payers) {
      const isReleased = (b) => String(b.billVoucher || '') === String(voucherId);
      const released = payer.billAllocations.filter(isReleased).reduce((sum, b) => sum + (b.allocatedAmount || 0), 0);
      payer.billAllocations = payer.billAllocations.filter((b) => !isReleased(b));
      payer.totalAllocated = Math.max(0, Math.round(((payer.totalAllocated || 0) - released) * 100) / 100);
      payer.unallocatedAmount = Math.round(((payer.unallocatedAmount || 0) + released) * 100) / 100;
      payer.advanceRemaining = Math.round(((payer.advanceRemaining || 0) + released) * 100) / 100;
      if (released > 0) payer.isAdvance = true;
      await payer.save();
    }
    return allocations.length;
  });
}

/**
 * Get manual allocation history for a party
 * @param {string|ObjectId} companyId
 * @param {string|ObjectId} partyId
 * @param {object} [branchScope] - resolved branch read filter; hides allocations of other branches' vouchers
 */
export async function getPartyAllocationHistory(companyId, partyId, branchScope = null) {
  const history = await ManualBillAllocation.find({
    company: companyId,
    party: partyId,
  })
    .populate('createdBy', 'name email username')
    .populate('revertedBy', 'name email username')
    .sort({ createdAt: -1 })
    .lean();
  if (!branchScope?.isFiltered || history.length === 0) return history;

  const voucherIdsOf = (doc) =>
    [
      ...(doc.allocations || []).map((a) => a.billVoucher),
      ...(doc.advanceAdjustments || []).map((a) => a.advanceVoucher),
    ]
      .filter(Boolean)
      .map(String);
  const visible = new Set(
    (
      await Voucher.find({
        _id: { $in: history.flatMap(voucherIdsOf) },
        company: companyId,
        branch: branchScope.mongoFilter,
      }).distinct('_id')
    ).map(String)
  );
  return history.filter((doc) => voucherIdsOf(doc).every((id) => visible.has(id)));
}
