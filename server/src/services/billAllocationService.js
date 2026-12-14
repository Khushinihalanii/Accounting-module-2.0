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
    throw new Error('Both companyId and partyId are required to fetch party bills.');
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
  const branchQuery = branchScope?.isFiltered ? { _authBranchScope: branchScope } : null;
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
    .select('voucherNumber date referenceNumber referenceDate referenceType docValue totalDebit totalCredit advanceRemaining totalAllocated tdsDeductedOnAdvance tdsSection tdsRate tdsCalculationMode grossAdvanceAmount netDisbursedAmount tdsAct tdsFinancialYear tdsVendorPan postedAt createdBy postedBy billAllocations')
    .populate('createdBy', 'name email')
    .populate('postedBy', 'name email')
    .sort({ date: 1 })
    .lean();

  const formattedAdvances = [];
  const registeredIds = new Set();
  const advEntryType = partyNature === 'receivable' ? 'CREDIT' : 'DEBIT';

  for (const adv of registeredAdvances) {
    registeredIds.add(adv._id.toString());
    const grossAmt = adv.grossAdvanceAmount || adv.docValue || adv.totalDebit || adv.totalCredit || 0;
    const availAmt = Math.round(adv.advanceRemaining * 100) / 100;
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
      reference: uAdv.reference || 'On Account',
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
 * Validate and prepare allocation data payload for voucher creation or update.
 * @param {string|ObjectId} companyId
 * @param {string|ObjectId} partyId
 * @param {Object} allocationData
 * @param {number} voucherAmount
 */
export async function validateAndProcessAllocation(companyId, partyId, allocationData = {}, voucherAmount = 0) {
  const method = allocationData.allocationMethod || 'None';
  const vAmt = Math.round((parseFloat(voucherAmount) || 0) * 100) / 100;

  if (method === 'None' || !partyId) {
    return {
      allocationMethod: 'None',
      billAllocations: [],
      totalAllocated: 0,
      unallocatedAmount: vAmt,
      isAdvance: false,
      advanceRemaining: 0,
      advanceAdjustments: [],
    };
  }

  // 1. Method: On Account (FIFO)
  // Full voucher amount stands as unearmarked advance on party ledger
  if (method === 'On Account (FIFO)') {
    return {
      allocationMethod: 'On Account (FIFO)',
      billAllocations: [],
      totalAllocated: 0,
      unallocatedAmount: vAmt,
      isAdvance: true,
      advanceRemaining: vAmt,
      advanceAdjustments: sanitizeAdvanceAdjustments(allocationData.advanceAdjustments),
    };
  }

  // Fetch live open bills for validation
  const context = await getPartyBillsAndAdvances(companyId, partyId);
  const openBills = context.openBills || [];

  // 2. Method: Auto (FIFO)
  if (method === 'Auto (FIFO)') {
    const fifoResult = computeFifoAllocation(openBills, vAmt);
    return {
      allocationMethod: 'Auto (FIFO)',
      billAllocations: fifoResult.billAllocations,
      totalAllocated: fifoResult.totalAllocated,
      unallocatedAmount: fifoResult.unallocatedAmount,
      isAdvance: fifoResult.isAdvance,
      advanceRemaining: fifoResult.advanceRemaining,
      advanceAdjustments: sanitizeAdvanceAdjustments(allocationData.advanceAdjustments),
    };
  }

  // 3. Method: Bill-to-Bill (Manual multi-bill selection & partial allocation)
  if (method === 'Bill-to-Bill') {
    const rawAllocations = Array.isArray(allocationData.billAllocations) ? allocationData.billAllocations : [];
    const processedAllocations = [];
    let totalAllocated = 0;

    for (let i = 0; i < rawAllocations.length; i++) {
      const item = rawAllocations[i];
      const allocAmt = Math.round((parseFloat(item.allocatedAmount) || 0) * 100) / 100;
      if (allocAmt <= 0) continue;

      // Find matching open bill
      const matchedBill = openBills.find((b) => {
        if (item.billVoucher && b.voucherId) {
          return b.voucherId.toString() === item.billVoucher.toString();
        }
        return b.billReference.toLowerCase() === (item.billReference || '').toLowerCase();
      });

      const prevOut = matchedBill ? matchedBill.remainingAmount : (item.previousOutstanding || allocAmt);

      if (allocAmt > prevOut + 0.01) {
        throw new Error(
          `Allocated amount (₹${allocAmt}) for bill "${item.billReference || matchedBill?.voucherNumber}" exceeds current outstanding balance (₹${prevOut}).`
        );
      }

      const remainingOut = Math.max(0, Math.round((prevOut - allocAmt) * 100) / 100);

      processedAllocations.push({
        billVoucher: matchedBill?.voucherId || (item.billVoucher ? new mongoose.Types.ObjectId(item.billVoucher) : null),
        billReference: item.billReference || matchedBill?.billReference || '',
        billDate: matchedBill?.billDate || (item.billDate ? new Date(item.billDate) : new Date()),
        dueDate: matchedBill?.dueDate || (item.dueDate ? new Date(item.dueDate) : null),
        originalAmount: matchedBill?.originalAmount || item.originalAmount || prevOut,
        previousOutstanding: prevOut,
        allocatedAmount: allocAmt,
        remainingOutstanding: remainingOut,
        isOpening: Boolean(matchedBill?.isOpening || item.isOpening),
      });

      totalAllocated = Math.round((totalAllocated + allocAmt) * 100) / 100;
    }

    if (totalAllocated > vAmt + 0.01) {
      throw new Error(
        `Total allocated amount (₹${totalAllocated}) cannot exceed the voucher document amount (₹${vAmt}).`
      );
    }

    const unallocated = Math.max(0, Math.round((vAmt - totalAllocated) * 100) / 100);

    return {
      allocationMethod: 'Bill-to-Bill',
      billAllocations: processedAllocations,
      totalAllocated,
      unallocatedAmount: unallocated,
      isAdvance: unallocated > 0,
      advanceRemaining: unallocated,
      advanceAdjustments: sanitizeAdvanceAdjustments(allocationData.advanceAdjustments),
    };
  }

  return {
    allocationMethod: 'None',
    billAllocations: [],
    totalAllocated: 0,
    unallocatedAmount: vAmt,
    isAdvance: false,
    advanceRemaining: 0,
    advanceAdjustments: [],
  };
}

/**
 * Sanitize advance adjustment inputs.
 */
function sanitizeAdvanceAdjustments(adjustments = []) {
  if (!Array.isArray(adjustments)) return [];
  const clean = [];
  for (const adj of adjustments) {
    const amt = Math.round((parseFloat(adj.adjustedAmount) || 0) * 100) / 100;
    if (amt <= 0) continue;
    clean.push({
      advanceVoucher: adj.advanceVoucher && mongoose.Types.ObjectId.isValid(adj.advanceVoucher)
        ? new mongoose.Types.ObjectId(adj.advanceVoucher)
        : null,
      advanceVoucherNumber: (adj.advanceVoucherNumber || '').trim(),
      adjustedAmount: amt,
      adjustedDate: adj.adjustedDate ? new Date(adj.adjustedDate) : new Date(),
      notes: (adj.notes || '').trim(),
    });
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

  for (const adj of voucherDoc.advanceAdjustments) {
    if (!adj.advanceVoucher || adj.adjustedAmount <= 0) continue;

    const advVoucher = await Voucher.findOne({
      _id: adj.advanceVoucher,
      company: companyId,
      status: 'posted',
    });

    if (advVoucher && advVoucher.advanceRemaining !== undefined) {
      const newRemaining = Math.max(0, Math.round((advVoucher.advanceRemaining - adj.adjustedAmount) * 100) / 100);
      await Voucher.updateOne(
        { _id: advVoucher._id },
        { $set: { advanceRemaining: newRemaining } }
      );
    }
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

    const advVoucher = await Voucher.findOne({
      _id: adj.advanceVoucher,
      company: companyId,
    });

    if (advVoucher && advVoucher.advanceRemaining !== undefined) {
      const restoredRemaining = Math.round((advVoucher.advanceRemaining + adj.adjustedAmount) * 100) / 100;
      await Voucher.updateOne(
        { _id: advVoucher._id },
        { $set: { advanceRemaining: restoredRemaining } }
      );
    }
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
    throw new Error('Both companyId and voucherId are required to toggle payment hold.');
  }

  const voucher = await Voucher.findOne({
    _id: voucherId,
    company: companyId,
  });

  if (!voucher) {
    const err = new Error('Bill / Invoice voucher not found.');
    err.statusCode = 404;
    throw err;
  }

  const holdBool = Boolean(isHold);
  if (holdBool && (!reason || !reason.trim())) {
    const err = new Error('A mandatory hold reason must be provided to put a bill on Payment Hold.');
    err.statusCode = 400;
    throw err;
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
 */
export async function executeManualBillAllocation({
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
}) {
  if (!companyId || !partyId) {
    throw new Error('Company ID and Party ID are required.');
  }

  // Filter non-zero items
  const validAllocations = (allocations || []).filter(
    (a) => (parseFloat(a.allocatedAmount) || 0) > 0
  );
  const validAdvances = (advanceAdjustments || []).filter(
    (adv) => (parseFloat(adv.adjustedAmount) || 0) > 0
  );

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

  const totalAllocated = Math.round(
    validAllocations.reduce((acc, a) => acc + (parseFloat(a.allocatedAmount) || 0), 0) * 100
  ) / 100;
  const totalAdjusted = Math.round(
    validAdvances.reduce((acc, a) => acc + (parseFloat(a.adjustedAmount) || 0), 0) * 100
  ) / 100;

  if (Math.abs(totalAllocated - totalAdjusted) > 0.01) {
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
    const allocAmt = Math.round((parseFloat(item.allocatedAmount) || 0) * 100) / 100;

    const matchedBill = openBills.find((b) => {
      if (item.billVoucher && b.voucherId) {
        return b.voucherId.toString() === item.billVoucher.toString();
      }
      return b.billReference.toLowerCase() === (item.billReference || '').toLowerCase();
    });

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

    if (matchedBill.isPaymentHold) {
      const err = new Error(
        `Bill "${matchedBill.billReference}" is currently on Payment Hold (${matchedBill.holdReason || 'Disputed'}). Unhold it before allocation.`
      );
      err.statusCode = 400;
      err.code = 'BILL_ON_HOLD';
      throw err;
    }

    if (allocAmt > matchedBill.remainingAmount + 0.01) {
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
    const adjAmt = Math.round((parseFloat(adv.adjustedAmount) || 0) * 100) / 100;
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

    if (adjAmt > matchedAdv.availableAdvance + 0.01) {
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
      await ManualBillAllocation.deleteOne({ _id: allocationDoc._id });
      const err = new Error(
        `Advance/credit voucher ${advItem.advanceVoucherNumber} does not belong to this party or is not posted.`
      );
      err.statusCode = 400;
      err.code = 'CROSS_PARTY_ALLOCATION_FORBIDDEN';
      throw err;
    }

    const currentRem = advVoucher.isAdvance
      ? Number(advVoucher.advanceRemaining || 0)
      : Number(advItem.availableBefore || 0);

    if (currentRem + 0.005 < advItem.adjustedAmount) {
      await ManualBillAllocation.deleteOne({ _id: allocationDoc._id });
      const err = new Error(
        `Advance voucher ${advItem.advanceVoucherNumber} has insufficient unadjusted balance or was already adjusted.`
      );
      err.statusCode = 409;
      err.code = 'DUPLICATE_OR_EXCESS_ADVANCE_ADJUSTMENT';
      throw err;
    }

    const newRem = Math.max(0, Math.round((currentRem - advItem.adjustedAmount) * 100) / 100);
    const optimisticFilter = {
      _id: advVoucher._id,
      company: companyId,
      status: 'posted',
      advanceRemaining: advVoucher.isAdvance
        ? { $gte: Math.max(0, advItem.adjustedAmount - 0.005) }
        : (advVoucher.advanceRemaining || 0),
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
      await ManualBillAllocation.deleteOne({ _id: allocationDoc._id });
      const err = new Error(
        `Concurrent or duplicate adjustment prevented for advance voucher ${advItem.advanceVoucherNumber}.`
      );
      err.statusCode = 409;
      err.code = 'DUPLICATE_OR_EXCESS_ADVANCE_ADJUSTMENT';
      throw err;
    }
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
export async function revertManualBillAllocation({ companyId, allocationId, reason = '', userId = null }) {
  const allocation = await ManualBillAllocation.findOne({
    _id: allocationId,
    company: companyId,
  });

  if (!allocation) {
    const err = new Error('Manual bill allocation record not found.');
    err.statusCode = 404;
    throw err;
  }

  if (allocation.status === 'reverted') {
    const err = new Error('This allocation has already been reverted.');
    err.statusCode = 400;
    throw err;
  }

  // Restore advances on each advance voucher
  for (const adv of allocation.advanceAdjustments) {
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

  allocation.status = 'reverted';
  allocation.revertedAt = new Date();
  allocation.revertedBy = userId ? new mongoose.Types.ObjectId(userId) : null;
  allocation.revertReason = reason?.trim() || 'Manual reversal by user';

  await allocation.save();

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
 * Get manual allocation history for a party
 * @param {string|ObjectId} companyId
 * @param {string|ObjectId} partyId
 */
export async function getPartyAllocationHistory(companyId, partyId) {
  return ManualBillAllocation.find({
    company: companyId,
    party: partyId,
  })
    .populate('createdBy', 'name email username')
    .populate('revertedBy', 'name email username')
    .sort({ createdAt: -1 })
    .lean();
}
