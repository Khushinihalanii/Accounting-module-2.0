import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import AccountingGroup from '../models/AccountingGroup.js';
import CreditLimitOverride from '../models/CreditLimitOverride.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';

/**
 * Determine if a ledger represents a Receivable (Customer/Debtor) or Payable (Vendor/Creditor)
 */
export async function determinePartyNature(companyId, ledgerDoc) {
  if (!ledgerDoc) return 'unknown';

  const accountType = (ledgerDoc.accountType || '').toLowerCase();
  if (accountType === 'customer') return 'receivable';
  if (accountType === 'vendor') return 'payable';

  // Check group name and ancestors
  const groupId = ledgerDoc.group?._id || ledgerDoc.group;
  if (!groupId) return 'unknown';

  const group = await AccountingGroup.findById(groupId).select('name parent nature').lean();
  if (!group) return 'unknown';

  const gName = (group.name || '').toLowerCase();
  if (gName.includes('debtor') || gName.includes('customer') || gName.includes('receivable')) {
    return 'receivable';
  }
  if (gName.includes('creditor') || gName.includes('vendor') || gName.includes('payable')) {
    return 'payable';
  }

  // Fallback to group nature
  if (group.nature === 'Assets') return 'receivable';
  if (group.nature === 'Liabilities') return 'payable';

  return 'unknown';
}

/**
 * Calculate dynamic outstanding balance, bill breakdown, and credit limit status for a single party
 */
export async function getPartyOutstanding(companyId, partyLedgerId, asOfDateParam = new Date(), branchQuery = null) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const pId = new mongoose.Types.ObjectId(partyLedgerId);
  const asOfDate = new Date(asOfDateParam);
  asOfDate.setHours(23, 59, 59, 999);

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
  const isReceivable = partyNature === 'receivable';

  // In double-entry:
  // For Receivable (Customer): Invoices are Dr, Payments/Receipts are Cr.
  // For Payable (Vendor): Invoices are Cr, Payments are Dr.
  const invoiceEntryType = isReceivable ? 'Dr' : 'Cr';
  const paymentEntryType = isReceivable ? 'Cr' : 'Dr';

  // 1. Consider Opening Balance
  const openBills = [];
  const payments = [];

  if (party.openingBalance > 0) {
    if (party.openingBalanceType === invoiceEntryType) {
      // Opening invoice balance
      const creditDays = party.defaultCreditPeriod || 0;
      const createdAtDate = party.createdAt ? new Date(party.createdAt) : new Date(compId.getTimestamp());
      const dueDate = new Date(createdAtDate.getTime() + creditDays * 86400000);

      openBills.push({
        id: `opening_${party._id}`,
        billReference: 'OPENING-BAL',
        voucherId: null,
        voucherNumber: 'Opening Balance',
        voucherType: 'Opening Balance',
        billDate: createdAtDate,
        dueDate,
        creditPeriod: creditDays,
        originalAmount: party.openingBalance,
        settledAmount: 0,
        remainingAmount: party.openingBalance,
        settlementRecords: [],
        isOpening: true,
      });
    } else {
      // Opening advance
      payments.push({
        date: party.createdAt ? new Date(party.createdAt) : new Date(compId.getTimestamp()),
        amount: party.openingBalance,
        reference: 'OPENING-ADV',
        voucherNumber: 'Opening Advance',
        isOpening: true,
      });
    }
  }

  // 2. Fetch all posted vouchers for this party up to asOfDate (scoped to authorized branches when provided)
  const branchFilter = branchQuery ? await resolveReportBranchFilter(companyId, branchQuery) : { isFiltered: false };
  const voucherQuery = {
    company: compId,
    status: 'posted',
    date: { $lte: asOfDate },
    'entries.ledger': pId,
  };
  if (branchFilter.isFiltered) {
    voucherQuery.branch = { $in: branchFilter.branchIds };
  }
  const vouchers = await Voucher.find(voucherQuery)
    .populate('voucherType', 'name category')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  for (const v of vouchers) {
    const vDate = new Date(v.date);
    for (const entry of v.entries) {
      if ((entry.ledger?._id || entry.ledger).toString() !== pId.toString()) continue;

      const amt = Number(entry.amount) || 0;
      if (amt <= 0) continue;

      if (entry.type === invoiceEntryType) {
        const billRef = (v.referenceNumber && v.referenceNumber.trim())
          ? v.referenceNumber.trim()
          : v.voucherNumber;

        const creditDays = party.defaultCreditPeriod || 0;
        const refDate = v.referenceDate ? new Date(v.referenceDate) : vDate;
        const dueDate = v.dueDate ? new Date(v.dueDate) : new Date(refDate.getTime() + creditDays * 86400000);

        openBills.push({
          id: `bill_${v._id}_${billRef}`,
          billReference: billRef,
          partyReferenceNumber: v.referenceNumber ? v.referenceNumber.trim() : billRef,
          partyReferenceDate: v.referenceDate ? new Date(v.referenceDate) : vDate,
          voucherId: v._id,
          voucherNumber: v.voucherNumber,
          voucherType: v.voucherType?.name || 'Voucher',
          entryType: invoiceEntryType === 'Dr' ? 'DEBIT' : 'CREDIT',
          billDate: refDate,
          dueDate,
          creditPeriod: creditDays,
          originalAmount: amt,
          settledAmount: 0,
          remainingAmount: amt,
          settlementRecords: [],
          isOpening: false,
          isPaymentHold: Boolean(v.isPaymentHold),
          holdReason: v.holdReason || '',
          holdDate: v.holdDate || null,
          heldBy: v.heldBy || null,
        });
      } else if (entry.type === paymentEntryType) {
        const pRef = (v.referenceNumber && v.referenceNumber.trim()) ? v.referenceNumber.trim() : null;
        payments.push({
          date: vDate,
          partyReferenceDate: v.referenceDate ? new Date(v.referenceDate) : vDate,
          amount: amt,
          reference: pRef,
          voucherNumber: v.voucherNumber,
          voucherId: v._id,
          voucherType: v.voucherType?.name || 'Voucher',
          entryType: paymentEntryType === 'Dr' ? 'DEBIT' : 'CREDIT',
          billAllocations: v.billAllocations || [],
          isAdvance: Boolean(v.isAdvance),
          allocationMethod: v.allocationMethod || 'None',
          referenceType: v.referenceType || '',
          isOpening: false,
        });
      }
    }
  }

  // 3. Reconcile Payments against Bills (Specific match first, then FIFO)
  const unadjustedAdvances = [];

  for (const p of payments) {
    let unapplied = p.amount;

    // A0. Explicit bill allocations attached to the voucher
    if (Array.isArray(p.billAllocations) && p.billAllocations.length > 0) {
      for (const alloc of p.billAllocations) {
        const match = openBills.find(
          (b) =>
            b.remainingAmount > 0 &&
            !b.isPaymentHold &&
            ((alloc.billVoucher && b.voucherId && alloc.billVoucher.toString() === b.voucherId.toString()) ||
              (alloc.billReference && b.billReference.toLowerCase() === alloc.billReference.toLowerCase()))
        );
        if (match && unapplied > 0) {
          const allocAmt = Math.min(unapplied, Math.min(alloc.allocatedAmount || unapplied, match.remainingAmount));
          match.settledAmount += allocAmt;
          match.remainingAmount -= allocAmt;
          match.settlementRecords.push({
            date: p.date,
            amount: allocAmt,
            voucherNumber: p.voucherNumber,
            voucherId: p.voucherId || null,
            voucherType: p.voucherType || '',
            reference: p.reference || '',
          });
          unapplied -= allocAmt;
        }
      }
    }

    // A. Specific reference match
    if (p.reference) {
      const match = openBills.find(
        (b) => b.billReference.toLowerCase() === p.reference.toLowerCase() && b.remainingAmount > 0
      );
      if (match) {
        const alloc = Math.min(unapplied, match.remainingAmount);
        match.settledAmount += alloc;
        match.remainingAmount -= alloc;
        match.settlementRecords.push({
          date: p.date,
          amount: alloc,
          voucherNumber: p.voucherNumber,
          voucherId: p.voucherId || null,
          voucherType: p.voucherType || '',
          reference: p.reference || '',
        });
        unapplied -= alloc;
      }
    }

    // B. Chronological FIFO settlement for remaining amount (Skipping held bills & explicit unlinked advances)
    const skipAutoFifo = p.isAdvance || p.referenceType === 'ADVANCE TO SUPPLIER';
    if (unapplied > 0 && !skipAutoFifo) {
      for (const bill of openBills) {
        if (bill.isPaymentHold) continue; // Skip bills on Payment Hold
        if (bill.remainingAmount > 0 && unapplied > 0) {
          const alloc = Math.min(unapplied, bill.remainingAmount);
          bill.settledAmount += alloc;
          bill.remainingAmount -= alloc;
          bill.settlementRecords.push({
            date: p.date,
            amount: alloc,
            voucherNumber: p.voucherNumber,
            voucherId: p.voucherId || null,
            voucherType: p.voucherType || '',
            reference: p.reference || '',
          });
          unapplied -= alloc;
        }
      }
    }

    // C. Any leftover is an Unadjusted Advance
    if (unapplied > 0) {
      unadjustedAdvances.push({
        date: p.date,
        partyReferenceDate: p.partyReferenceDate || p.date,
        partyReferenceNumber: p.reference || '',
        amount: Math.round(unapplied * 100) / 100,
        originalAmount: Math.round(p.amount * 100) / 100,
        voucherNumber: p.voucherNumber,
        voucherId: p.voucherId || null,
        voucherType: p.voucherType || '',
        entryType: p.entryType || '',
        reference: p.reference || 'On Account',
      });
    }
  }

  // 4. Compute Ageing and Overdue Status for remaining open bills
  let totalBilled = 0;
  let totalSettled = 0;
  let totalOutstanding = 0;
  let overdueAmount = 0;
  let notDueAmount = 0;

  const ageingBuckets = {
    notDue: 0,
    days0to30: 0,
    days31to60: 0,
    days61to90: 0,
    above90: 0,
  };

  const processedBills = [];

  for (const bill of openBills) {
    totalBilled += bill.originalAmount;
    totalSettled += bill.settledAmount;

    bill.originalAmount = Math.round(bill.originalAmount * 100) / 100;
    bill.settledAmount = Math.round(bill.settledAmount * 100) / 100;
    bill.remainingAmount = Math.round(bill.remainingAmount * 100) / 100;

    if (bill.remainingAmount <= 0) {
      bill.status = 'Settled';
      bill.overdueDays = 0;
      bill.ageingBucket = 'Settled';
      continue; // exclude settled from open bills
    }

    totalOutstanding += bill.remainingAmount;

    // Calculate overdue days as of asOfDate
    const diffMs = asOfDate.getTime() - bill.dueDate.getTime();
    const rawOverdue = Math.floor(diffMs / 86400000);

    if (rawOverdue <= 0) {
      bill.overdueDays = 0;
      bill.status = 'Not Due';
      bill.ageingBucket = 'Not Due';
      notDueAmount += bill.remainingAmount;
      ageingBuckets.notDue += bill.remainingAmount;
    } else {
      bill.overdueDays = rawOverdue;
      bill.status = 'Overdue';
      overdueAmount += bill.remainingAmount;

      if (rawOverdue <= 30) {
        bill.ageingBucket = '0-30 days';
        ageingBuckets.days0to30 += bill.remainingAmount;
      } else if (rawOverdue <= 60) {
        bill.ageingBucket = '31-60 days';
        ageingBuckets.days31to60 += bill.remainingAmount;
      } else if (rawOverdue <= 90) {
        bill.ageingBucket = '61-90 days';
        ageingBuckets.days61to90 += bill.remainingAmount;
      } else {
        bill.ageingBucket = '>90 days';
        ageingBuckets.above90 += bill.remainingAmount;
      }
    }

    processedBills.push(bill);
  }

  const totalAdvanceAmount = unadjustedAdvances.reduce((sum, a) => sum + a.amount, 0);
  const netOutstanding = Math.max(0, Math.round((totalOutstanding - totalAdvanceAmount) * 100) / 100);

  // 5. Credit Limit Calculations
  const creditLimit = Number(party.creditLimit) || 0;
  const creditLimitAction = party.creditLimitAction || 'warning';
  const availableCredit = creditLimit > 0 ? Math.max(0, Math.round((creditLimit - netOutstanding) * 100) / 100) : null;
  const exceededAmount = creditLimit > 0 && netOutstanding > creditLimit ? Math.round((netOutstanding - creditLimit) * 100) / 100 : 0;
  const utilizationPercentage = creditLimit > 0 ? Math.round((netOutstanding / creditLimit) * 10000) / 100 : 0;

  return {
    party: {
      _id: party._id,
      name: party.name,
      code: party.code || '',
      accountType: party.accountType,
      group: party.group,
      nature: partyNature,
      creditPeriod: party.defaultCreditPeriod || 0,
      creditLimit,
      creditLimitAction,
      allowCreditOverride: party.allowCreditOverride !== false,
      trackOutstanding: party.trackOutstanding !== false,
    },
    asOfDate,
    totalBilled: Math.round(totalBilled * 100) / 100,
    totalSettled: Math.round(totalSettled * 100) / 100,
    totalOutstanding: Math.round(totalOutstanding * 100) / 100,
    totalAdvances: Math.round(totalAdvanceAmount * 100) / 100,
    netOutstanding,
    overdueAmount: Math.round(overdueAmount * 100) / 100,
    notDueAmount: Math.round(notDueAmount * 100) / 100,
    availableCredit,
    exceededAmount,
    utilizationPercentage,
    isExceeded: exceededAmount > 0,
    ageingBuckets: {
      notDue: Math.round(ageingBuckets.notDue * 100) / 100,
      days0to30: Math.round(ageingBuckets.days0to30 * 100) / 100,
      days31to60: Math.round(ageingBuckets.days31to60 * 100) / 100,
      days61to90: Math.round(ageingBuckets.days61to90 * 100) / 100,
      above90: Math.round(ageingBuckets.above90 * 100) / 100,
    },
    openBills: processedBills,
    unadjustedAdvances,
  };
}

/**
 * Check if posting an entry of additionalAmount would breach a party's credit limit
 */
export async function checkCreditLimit(companyId, ledgerId, additionalAmount = 0, asOfDate = new Date()) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const pId = new mongoose.Types.ObjectId(ledgerId);

  const party = await Ledger.findOne({ _id: pId, company: compId }).lean();
  if (!party) {
    return { allowed: true, requiresOverride: false, creditLimit: 0, currentOutstanding: 0, projectedOutstanding: 0 };
  }

  const creditLimit = Number(party.creditLimit) || 0;
  const action = party.creditLimitAction || 'warning';

  // If no credit limit configured or action is 'none', allow unconditionally
  if (creditLimit <= 0 || action === 'none') {
    return {
      allowed: true,
      requiresOverride: false,
      creditLimit: 0,
      currentOutstanding: 0,
      projectedOutstanding: 0,
      exceededAmount: 0,
      availableCredit: null,
      action: 'none',
    };
  }

  // If effective date set and check is before that date, skip
  if (party.creditLimitEffectiveDate && new Date(asOfDate) < new Date(party.creditLimitEffectiveDate)) {
    return {
      allowed: true,
      requiresOverride: false,
      creditLimit,
      currentOutstanding: 0,
      projectedOutstanding: 0,
      action,
    };
  }

  // Compute current outstanding
  const currentSummary = await getPartyOutstanding(companyId, ledgerId, asOfDate);
  const currentOutstanding = currentSummary.netOutstanding;
  const projectedOutstanding = Math.round((currentOutstanding + Number(additionalAmount)) * 100) / 100;

  if (projectedOutstanding > creditLimit) {
    const exceededAmount = Math.round((projectedOutstanding - creditLimit) * 100) / 100;
    const availableCredit = Math.max(0, Math.round((creditLimit - currentOutstanding) * 100) / 100);

    if (action === 'block') {
      return {
        allowed: false,
        requiresOverride: true,
        action: 'block',
        creditLimit,
        currentOutstanding,
        projectedOutstanding,
        exceededAmount,
        availableCredit,
        ledgerName: party.name,
        allowCreditOverride: party.allowCreditOverride !== false,
      };
    }

    // Action is 'warning'
    return {
      allowed: true,
      requiresOverride: false,
      warning: true,
      action: 'warning',
      creditLimit,
      currentOutstanding,
      projectedOutstanding,
      exceededAmount,
      availableCredit,
      ledgerName: party.name,
    };
  }

  return {
    allowed: true,
    requiresOverride: false,
    action,
    creditLimit,
    currentOutstanding,
    projectedOutstanding,
    exceededAmount: 0,
    availableCredit: Math.round((creditLimit - projectedOutstanding) * 100) / 100,
    ledgerName: party.name,
  };
}

/**
 * Generate full consolidated Outstanding Report (Receivables or Payables)
 */
export async function getOutstandingReport(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    type = 'receivable', // 'receivable' | 'payable' | 'all'
    asOfDate: rawAsOfDate,
    partyLedgerId,
    search,
    status = 'all', // 'all' | 'overdue' | 'current'
  } = query;

  const asOfDate = rawAsOfDate ? new Date(rawAsOfDate) : new Date();

  // Find candidate party ledgers
  const ledgerFilter = { company: compId, isActive: true };

  if (partyLedgerId && partyLedgerId !== 'all') {
    ledgerFilter._id = new mongoose.Types.ObjectId(partyLedgerId);
  } else {
    const accountTypes = [];
    if (type === 'receivable' || type === 'all') accountTypes.push('Customer');
    if (type === 'payable' || type === 'all') accountTypes.push('Vendor');

    const groupPatterns = [];
    if (type === 'receivable' || type === 'all') {
      groupPatterns.push(/^sundry debtors/i, /^debtors/i, /^customers/i);
    }
    if (type === 'payable' || type === 'all') {
      groupPatterns.push(/^sundry creditors/i, /^creditors/i, /^vendors/i);
    }

    const partyGroups = await AccountingGroup.find({
      company: compId,
      name: { $in: groupPatterns },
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
    .populate('group', 'name code nature')
    .sort({ name: 1 })
    .lean();

  const reportItems = [];
  const partySummaries = [];
  const allAdvances = [];

  let grandTotalOutstanding = 0;
  let grandTotalOverdue = 0;
  let grandTotalNotDue = 0;
  let grandTotalAdvances = 0;
  let totalBilledAll = 0;
  let totalSettledAll = 0;
  let overdueBillsCount = 0;
  const overduePartiesSet = new Set();

  for (const party of candidateLedgers) {
    const partyData = await getPartyOutstanding(companyId, party._id, asOfDate, query);

    // If requested type filter doesn't match this party's nature, skip
    if (type !== 'all' && partyData.party.nature !== type) {
      continue;
    }

    // Add unadjusted advances
    for (const adv of partyData.unadjustedAdvances) {
      allAdvances.push({
        ...adv,
        party: partyData.party,
      });
    }

    // Filter bills if status filter requested
    let partyOpenBills = partyData.openBills;
    if (status === 'overdue') {
      partyOpenBills = partyOpenBills.filter((b) => b.status === 'Overdue');
    } else if (status === 'current') {
      partyOpenBills = partyOpenBills.filter((b) => b.status === 'Not Due');
    }

    // Include bills in flat report items
    for (const bill of partyOpenBills) {
      reportItems.push({
        ...bill,
        party: partyData.party,
      });

      if (bill.status === 'Overdue') {
        overdueBillsCount++;
        overduePartiesSet.add(party._id.toString());
      }
    }

    // Include in party summaries if there is activity
    if (partyData.totalOutstanding > 0 || partyData.totalAdvances > 0) {
      partySummaries.push({
        party: partyData.party,
        totalBilled: partyData.totalBilled,
        totalSettled: partyData.totalSettled,
        totalOutstanding: partyData.totalOutstanding,
        totalAdvances: partyData.totalAdvances,
        netOutstanding: partyData.netOutstanding,
        overdueAmount: partyData.overdueAmount,
        notDueAmount: partyData.notDueAmount,
        availableCredit: partyData.availableCredit,
        exceededAmount: partyData.exceededAmount,
        utilizationPercentage: partyData.utilizationPercentage,
        isExceeded: partyData.isExceeded,
        billsCount: partyData.openBills.length,
        overdueCount: partyData.openBills.filter((b) => b.status === 'Overdue').length,
        ageingBuckets: partyData.ageingBuckets,
      });

      grandTotalOutstanding += partyData.totalOutstanding;
      grandTotalOverdue += partyData.overdueAmount;
      grandTotalNotDue += partyData.notDueAmount;
      grandTotalAdvances += partyData.totalAdvances;
      totalBilledAll += partyData.totalBilled;
      totalSettledAll += partyData.totalSettled;
    }
  }

  const netBalance = Math.max(0, Math.round((grandTotalOutstanding - grandTotalAdvances) * 100) / 100);

  return {
    asOfDate,
    type,
    reportItems,
    advances: allAdvances,
    partySummaries,
    summary: {
      totalBilled: Math.round(totalBilledAll * 100) / 100,
      totalSettled: Math.round(totalSettledAll * 100) / 100,
      totalOutstanding: Math.round(grandTotalOutstanding * 100) / 100,
      totalAdvances: Math.round(grandTotalAdvances * 100) / 100,
      netBalance,
      overdueAmount: Math.round(grandTotalOverdue * 100) / 100,
      notDueAmount: Math.round(grandTotalNotDue * 100) / 100,
      totalBillsCount: reportItems.length,
      overdueBillsCount,
      totalPartiesCount: partySummaries.length,
      overduePartiesCount: overduePartiesSet.size,
    },
  };
}

/**
 * Generate Ageing Analysis matrix across all parties
 */
export async function getAgeingAnalysis(companyId, query = {}) {
  const report = await getOutstandingReport(companyId, query);

  const columnTotals = {
    notDue: 0,
    days0to30: 0,
    days31to60: 0,
    days61to90: 0,
    above90: 0,
    totalOutstanding: 0,
  };

  const rows = report.partySummaries.map((ps) => {
    columnTotals.notDue += ps.ageingBuckets.notDue;
    columnTotals.days0to30 += ps.ageingBuckets.days0to30;
    columnTotals.days31to60 += ps.ageingBuckets.days31to60;
    columnTotals.days61to90 += ps.ageingBuckets.days61to90;
    columnTotals.above90 += ps.ageingBuckets.above90;
    columnTotals.totalOutstanding += ps.totalOutstanding;

    return {
      party: ps.party,
      notDue: ps.ageingBuckets.notDue,
      days0to30: ps.ageingBuckets.days0to30,
      days31to60: ps.ageingBuckets.days31to60,
      days61to90: ps.ageingBuckets.days61to90,
      above90: ps.ageingBuckets.above90,
      totalOutstanding: ps.totalOutstanding,
      totalAdvances: ps.totalAdvances,
      netOutstanding: ps.netOutstanding,
      creditLimit: ps.party.creditLimit,
    };
  });

  return {
    asOfDate: report.asOfDate,
    type: report.type,
    rows,
    columnTotals: {
      notDue: Math.round(columnTotals.notDue * 100) / 100,
      days0to30: Math.round(columnTotals.days0to30 * 100) / 100,
      days31to60: Math.round(columnTotals.days31to60 * 100) / 100,
      days61to90: Math.round(columnTotals.days61to90 * 100) / 100,
      above90: Math.round(columnTotals.above90 * 100) / 100,
      totalOutstanding: Math.round(columnTotals.totalOutstanding * 100) / 100,
    },
    partiesCount: rows.length,
  };
}

/**
 * Generate Credit Limit Utilization Report
 */
export async function getCreditLimitUtilizationReport(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { search } = query;

  const ledgerFilter = {
    company: compId,
    isActive: true,
    creditLimit: { $gt: 0 },
  };

  if (search && search.trim()) {
    const sRegex = new RegExp(search.trim(), 'i');
    ledgerFilter.$and = [{ $or: [{ name: sRegex }, { code: sRegex }] }];
  }

  const ledgers = await Ledger.find(ledgerFilter)
    .populate('group', 'name code nature')
    .sort({ name: 1 })
    .lean();

  let totalCreditExtended = 0;
  let totalCreditUtilized = 0;
  let totalAvailableCredit = 0;
  let totalExceededAmount = 0;
  let partiesExceedingCount = 0;

  const items = [];

  for (const party of ledgers) {
    const summary = await getPartyOutstanding(companyId, party._id, new Date(), query);

    totalCreditExtended += summary.party.creditLimit;
    totalCreditUtilized += summary.netOutstanding;

    if (summary.availableCredit !== null) {
      totalAvailableCredit += summary.availableCredit;
    }

    if (summary.isExceeded) {
      totalExceededAmount += summary.exceededAmount;
      partiesExceedingCount++;
    }

    // Query overrides count for this party
    const overrideCount = await CreditLimitOverride.countDocuments({
      company: compId,
      ledger: party._id,
    });

    items.push({
      party: summary.party,
      creditLimit: summary.party.creditLimit,
      creditLimitAction: summary.party.creditLimitAction,
      netOutstanding: summary.netOutstanding,
      availableCredit: summary.availableCredit,
      exceededAmount: summary.exceededAmount,
      utilizationPercentage: summary.utilizationPercentage,
      isExceeded: summary.isExceeded,
      overrideCount,
    });
  }

  return {
    asOfDate: new Date(),
    items,
    summary: {
      totalCreditExtended: Math.round(totalCreditExtended * 100) / 100,
      totalCreditUtilized: Math.round(totalCreditUtilized * 100) / 100,
      totalAvailableCredit: Math.round(totalAvailableCredit * 100) / 100,
      totalExceededAmount: Math.round(totalExceededAmount * 100) / 100,
      partiesCount: items.length,
      partiesExceedingCount,
      overallUtilizationPercentage: totalCreditExtended > 0
        ? Math.round((totalCreditUtilized / totalCreditExtended) * 10000) / 100
        : 0,
    },
  };
}

/**
 * Record an authorized credit limit override during voucher posting
 */
export async function recordCreditLimitOverride(companyId, data, userId) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    ledgerId,
    voucherId = null,
    voucherNumber = '',
    voucherTypeId = null,
    voucherDate = new Date(),
    voucherAmount = 0,
    creditLimit,
    currentOutstanding,
    projectedOutstanding,
    exceededAmount,
    overrideReason,
  } = data;

  if (!overrideReason || !overrideReason.trim()) {
    const err = new Error('An override reason is mandatory when exceeding a credit limit.');
    err.code = 'OVERRIDE_REASON_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  const record = new CreditLimitOverride({
    company: compId,
    ledger: ledgerId,
    voucher: voucherId,
    voucherNumber,
    voucherType: voucherTypeId,
    voucherDate,
    voucherAmount,
    creditLimit,
    currentOutstanding,
    projectedOutstanding,
    exceededAmount,
    overrideReason: overrideReason.trim(),
    overriddenBy: userId,
  });

  await record.save();
  return record;
}

/**
 * Get audit log of credit limit overrides
 */
export async function getCreditLimitOverrides(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const { ledgerId, search, page = 1, limit = 50 } = query;

  const filter = { company: compId };
  if (ledgerId && ledgerId !== 'all') {
    filter.ledger = new mongoose.Types.ObjectId(ledgerId);
  }

  if (search && search.trim()) {
    filter.overrideReason = new RegExp(search.trim(), 'i');
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const [overrides, totalCount] = await Promise.all([
    CreditLimitOverride.find(filter)
      .populate('ledger', 'name code accountType creditLimit')
      .populate('voucher', 'voucherNumber date status')
      .populate('voucherType', 'name category')
      .populate('overriddenBy', 'name email username')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    CreditLimitOverride.countDocuments(filter),
  ]);

  return {
    overrides,
    pagination: {
      total: totalCount,
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(totalCount / limitNum),
    },
  };
}

