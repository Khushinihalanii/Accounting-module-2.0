import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';
import Ledger from '../models/Ledger.js';
import ManualBillAllocation from '../models/ManualBillAllocation.js';
import { getPartyOutstanding, determinePartyNature } from './outstandingService.js';

/**
 * Fetch eligible pending bills and available unadjusted advances for a party.
 * @param {string|ObjectId} companyId
 * @param {string|ObjectId} partyId
 * @param {Date|string} asOfDateParam
 */
export async function getPartyBillsAndAdvances(companyId, partyId, asOfDateParam = new Date()) {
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
  const outstandingData = await getPartyOutstanding(compId, pId, asOfDateParam);

  // Filter open bills with positive remaining amount, sorted chronologically
  const eligibleBills = (outstandingData.openBills || [])
    .filter((b) => b.remainingAmount > 0)
    .sort((a, b) => new Date(a.billDate) - new Date(b.billDate))
    .map((b) => ({
      id: b.id,
      billReference: b.billReference || b.voucherNumber,
      voucherId: b.voucherId || null,
      voucherNumber: b.voucherNumber || 'Direct Bill',
      voucherType: b.voucherType || 'Bill',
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
  const registeredAdvances = await Voucher.find({
    company: compId,
    party: pId,
    status: 'posted',
    isAdvance: true,
    advanceRemaining: { $gt: 0 },
  })
    .select('voucherNumber date referenceNumber referenceType docValue totalDebit totalCredit advanceRemaining tdsDeductedOnAdvance tdsSection tdsRate tdsCalculationMode')
    .sort({ date: 1 })
    .lean();

  const formattedAdvances = [];
  const registeredIds = new Set();

  for (const adv of registeredAdvances) {
    registeredIds.add(adv._id.toString());
    formattedAdvances.push({
      voucherId: adv._id,
      voucherNumber: adv.voucherNumber,
      date: adv.date,
      originalAmount: adv.docValue || adv.totalDebit || adv.totalCredit || 0,
      availableAdvance: Math.round(adv.advanceRemaining * 100) / 100,
      reference: adv.referenceNumber || adv.referenceType || 'Advance',
      tdsDeductedOnAdvance: adv.tdsDeductedOnAdvance || 0,
      tdsSection: adv.tdsSection || '',
      tdsRate: adv.tdsRate || 0,
      tdsCalculationMode: adv.tdsCalculationMode || 'None',
    });
  }

  // Also include any unadjusted advances from outstanding service not tracked in registeredAdvances
  for (const uAdv of (outstandingData.unadjustedAdvances || [])) {
    if (uAdv.voucherId && registeredIds.has(uAdv.voucherId.toString())) continue;
    formattedAdvances.push({
      voucherId: uAdv.voucherId || null,
      voucherNumber: uAdv.voucherNumber || 'Advance',
      date: uAdv.date,
      originalAmount: uAdv.amount,
      availableAdvance: Math.round(uAdv.amount * 100) / 100,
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
    throw new Error('At least one bill allocation with amount > 0 is required.');
  }
  if (validAdvances.length === 0) {
    throw new Error('At least one advance adjustment with amount > 0 is required.');
  }

  const totalAllocated = Math.round(
    validAllocations.reduce((acc, a) => acc + (parseFloat(a.allocatedAmount) || 0), 0) * 100
  ) / 100;
  const totalAdjusted = Math.round(
    validAdvances.reduce((acc, a) => acc + (parseFloat(a.adjustedAmount) || 0), 0) * 100
  ) / 100;

  if (Math.abs(totalAllocated - totalAdjusted) > 0.01) {
    throw new Error(
      `Total allocated amount (₹${totalAllocated}) must exactly match total advances applied (₹${totalAdjusted}).`
    );
  }

  // Fetch current open bills and available advances for strict real-time validation
  const context = await getPartyBillsAndAdvances(companyId, partyId);
  const openBills = context.openBills || [];
  const availableAdvances = context.unadjustedAdvances || [];

  const processedBillItems = [];
  for (const item of validAllocations) {
    const allocAmt = Math.round((parseFloat(item.allocatedAmount) || 0) * 100) / 100;

    const matchedBill = openBills.find((b) => {
      if (item.billVoucher && b.voucherId) {
        return b.voucherId.toString() === item.billVoucher.toString();
      }
      return b.billReference.toLowerCase() === (item.billReference || '').toLowerCase();
    });

    if (!matchedBill) {
      throw new Error(`Open bill "${item.billReference}" not found for this party.`);
    }

    if (matchedBill.isPaymentHold) {
      const err = new Error(
        `Bill "${matchedBill.billReference}" is currently on Payment Hold (${matchedBill.holdReason || 'Disputed'}). Unhold it before allocation.`
      );
      err.statusCode = 400;
      err.code = 'BILL_ON_HOLD';
      throw err;
    }

    if (allocAmt > matchedBill.remainingAmount + 0.01) {
      throw new Error(
        `Allocated amount (₹${allocAmt}) for bill "${matchedBill.billReference}" exceeds current outstanding balance (₹${matchedBill.remainingAmount}).`
      );
    }

    processedBillItems.push({
      billVoucher: matchedBill.voucherId || null,
      billReference: matchedBill.billReference,
      billDate: matchedBill.billDate,
      originalAmount: matchedBill.originalAmount,
      previousOutstanding: matchedBill.remainingAmount,
      allocatedAmount: allocAmt,
      remainingOutstanding: Math.max(0, Math.round((matchedBill.remainingAmount - allocAmt) * 100) / 100),
      isOpening: Boolean(matchedBill.isOpening),
    });
  }

  const processedAdvanceItems = [];
  for (const adv of validAdvances) {
    const adjAmt = Math.round((parseFloat(adv.adjustedAmount) || 0) * 100) / 100;
    const matchedAdv = availableAdvances.find(
      (a) => a.voucherId && a.voucherId.toString() === adv.advanceVoucher.toString()
    );

    if (!matchedAdv) {
      throw new Error(`Advance voucher not found or has no available balance.`);
    }

    if (adjAmt > matchedAdv.availableAdvance + 0.01) {
      throw new Error(
        `Adjusted amount (₹${adjAmt}) exceeds available advance remaining (₹${matchedAdv.availableAdvance}) on voucher ${matchedAdv.voucherNumber}.`
      );
    }

    processedAdvanceItems.push({
      advanceVoucher: matchedAdv.voucherId,
      advanceVoucherNumber: matchedAdv.voucherNumber,
      adjustedAmount: adjAmt,
      availableBefore: matchedAdv.availableAdvance,
      availableAfter: Math.max(0, Math.round((matchedAdv.availableAdvance - adjAmt) * 100) / 100),
    });
  }

  // Record the ManualBillAllocation audit document
  const allocationDoc = new ManualBillAllocation({
    company: companyId,
    party: partyId,
    allocationDate: new Date(),
    allocations: processedBillItems,
    advanceAdjustments: processedAdvanceItems,
    totalAllocatedAmount: totalAllocated,
    remarks: remarks?.trim() || 'Manual bill allocation',
    createdBy: userId || null,
    status: 'active',
  });

  await allocationDoc.save();

  // Apply advance reduction on each advance voucher and attach billAllocations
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

    // Update the advance voucher document
    const advVoucher = await Voucher.findOne({
      _id: advItem.advanceVoucher,
      company: companyId,
    });

    if (advVoucher) {
      const currentRem = advVoucher.advanceRemaining !== undefined
        ? advVoucher.advanceRemaining
        : advItem.availableBefore;
      const newRem = Math.max(0, Math.round((currentRem - advItem.adjustedAmount) * 100) / 100);

      advVoucher.advanceRemaining = newRem;
      advVoucher.totalAllocated = Math.round(((advVoucher.totalAllocated || 0) + advItem.adjustedAmount) * 100) / 100;
      advVoucher.billAllocations = advVoucher.billAllocations || [];
      advVoucher.billAllocations.push(...advAllocationsToAdd);

      await advVoucher.save();
    }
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
      advVoucher.totalAllocated = Math.max(0, Math.round(((advVoucher.totalAllocated || 0) - adv.adjustedAmount) * 100) / 100);

      // Remove the allocated bill references mapped in this allocation batch
      const allocRefs = new Set(allocation.allocations.map((a) => a.billReference.toLowerCase()));
      advVoucher.billAllocations = (advVoucher.billAllocations || []).filter(
        (b) => !allocRefs.has((b.billReference || '').toLowerCase())
      );

      await advVoucher.save();
    }
  }

  allocation.status = 'reverted';
  allocation.revertedAt = new Date();
  allocation.revertedBy = userId ? new mongoose.Types.ObjectId(userId) : null;
  allocation.revertReason = reason?.trim() || 'Manual reversal by user';

  await allocation.save();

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
