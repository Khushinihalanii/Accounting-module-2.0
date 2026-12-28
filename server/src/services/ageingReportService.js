import mongoose from 'mongoose';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Branch from '../models/Branch.js';
import Division from '../models/Division.js';
import Zone from '../models/Zone.js';
import Company from '../models/Company.js';
import Customer from '../models/Customer.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import { getTradePartyNature } from './outstandingService.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';
import { isStandardBillAllocation, unadjustedAmountType } from '../config/billAllocation.js';

/**
 * Determine a ledger's sub-ledger category:
 * - 'customer': Buyers / Customers (Debtors)
 * - 'vendor': Suppliers / Vendors (Creditors)
 * - 'employee': Staff / Employees (Salary advances, staff loans, travel imprest)
 * - 'member': Members / Shareholders (Cooperative/Club deposits, member shares)
 * - 'other': General accounts (bank, cash, tax, income, expense ...), never a party
 */
export async function getLedgerSubLedgerCategory(companyId, ledgerDoc, groupsById = null) {
  if (!ledgerDoc) return 'other';

  const accountType = (ledgerDoc.accountType || '').toLowerCase();
  if (accountType === 'employee') return 'employee';
  if (accountType === 'bank' || accountType === 'cash') return 'other';

  const tradeNature = await getTradePartyNature(ledgerDoc, groupsById);
  if (tradeNature === 'receivable') return 'customer';
  if (tradeNature === 'payable') return 'vendor';

  const groupId = ledgerDoc.group?._id || ledgerDoc.group;
  if (!groupId) return 'other';
  const group = groupsById
    ? groupsById.get(String(groupId))
    : await AccountingGroup.findById(groupId).select('name parent nature').lean();
  // An income or expense ledger such as "Staff Salary" is not somebody who owes us money.
  if (!group || !['Assets', 'Liabilities'].includes(group.nature)) return 'other';

  const lName = (ledgerDoc.name || '').toLowerCase();
  if (lName.includes('staff') || lName.includes('employee') || lName.includes('salary advance')) {
    return 'employee';
  }
  if (lName.includes('member') || lName.includes('shareholder') || lName.includes('society')) {
    return 'member';
  }

  const gName = (group.name || '').toLowerCase();
  if (gName.includes('staff') || gName.includes('employee') || gName.includes('salary') || gName.includes('imprest')) {
    return 'employee';
  }
  if (gName.includes('member') || gName.includes('society') || gName.includes('shareholder')) {
    return 'member';
  }

  return 'other';
}

/**
 * Determine if a ledger's normal operating balance nature is Receivable (Dr) or Payable (Cr)
 */
export async function getLedgerPartyNature(companyId, ledgerDoc, groupsById = null) {
  if (!ledgerDoc) return 'unknown';

  const subCat = await getLedgerSubLedgerCategory(companyId, ledgerDoc, groupsById);
  if (subCat === 'customer') return 'receivable';
  if (subCat === 'vendor') return 'payable';
  if (subCat === 'other') return 'unknown';

  // Employee / Member accounts follow the group they sit in (advances given vs dues payable)
  const groupId = ledgerDoc.group?._id || ledgerDoc.group;
  if (groupId) {
    const group = groupsById
      ? groupsById.get(String(groupId))
      : await AccountingGroup.findById(groupId).select('nature').lean();
    if (group?.nature === 'Assets') return 'receivable';
    if (group?.nature === 'Liabilities') return 'payable';
  }

  return ledgerDoc.openingBalanceType === 'Cr' ? 'payable' : 'receivable';
}

/**
 * Build dynamic ageing bucket definitions from user-configured intervals.
 * Default intervals (8 standard cutoffs):
 * [7, 15, 30, 90, 180, 365, 700, 1095] days
 */
export function buildAgeingBuckets(
  periods = [7, 15, 30, 90, 180, 365, 700, 1095],
  ageingBasis = 'due_date'
) {
  let cleanPeriods = Array.isArray(periods)
    ? periods.map(Number).filter((n) => !isNaN(n) && n > 0)
    : String(periods)
        .split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => !isNaN(n) && n > 0);

  if (cleanPeriods.length === 0) {
    cleanPeriods = [7, 15, 30, 90, 180, 365, 700, 1095];
  }

  // Deduplicate and sort in ascending order
  cleanPeriods = Array.from(new Set(cleanPeriods)).sort((a, b) => a - b);

  const buckets = [];

  // If ageing is based on Due Date, bills can be undue (due date in the future => negative age)
  if (ageingBasis === 'due_date') {
    buckets.push({
      key: 'undue',
      label: 'Undue / Current',
      min: -Infinity,
      max: -1,
      isUndue: true,
    });
  }

  // First bucket: 0 to cleanPeriods[0]
  buckets.push({
    key: `b_0_${cleanPeriods[0]}`,
    label: `0 - ${cleanPeriods[0]} Days`,
    min: 0,
    max: cleanPeriods[0],
    isUndue: false,
  });

  // Intermediate buckets
  for (let i = 1; i < cleanPeriods.length; i++) {
    const prev = cleanPeriods[i - 1];
    const curr = cleanPeriods[i];
    buckets.push({
      key: `b_${prev + 1}_${curr}`,
      label: `${prev + 1} - ${curr} Days`,
      min: prev + 1,
      max: curr,
      isUndue: false,
    });
  }

  // Final bucket: > cleanPeriods[last]
  const lastPeriod = cleanPeriods[cleanPeriods.length - 1];
  buckets.push({
    key: `b_above_${lastPeriod}`,
    label: `> ${lastPeriod} Days`,
    min: lastPeriod + 1,
    max: Infinity,
    isUndue: false,
  });

  return { cleanPeriods, buckets };
}

/**
 * Core Ageing Calculation Service
 * Fully reconstructs historical outstanding balances strictly as of asOfDate across financial years.
 */
export async function getAgeingReport(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);

  const {
    viewMode = 'consolidated',   // 'consolidated' | 'detailed'
    subLedgerScope = 'all',      // 'all' | 'customer' | 'vendor' | 'employee' | 'member'
    ageingType = 'receivable',   // 'receivable' | 'payable'
    ageingBasis = 'due_date',     // 'due_date' | 'min_date'
    billType = 'all',            // 'all' | 'debit' | 'credit'
    ageingFilter = 'all',        // 'all' | 'due_overdue' | 'overdue' | 'due' | 'undue'
    asOfDate: asOfDateParam,
    branchId = 'all',
    divisionId = 'all',
    zoneId = 'all',
    partyId,
    groupBy = 'party',           // 'party' | 'control_account' | 'branch' | 'sub_ledger' | 'all'
    periods = [7, 15, 30, 90, 180, 365, 700, 1095],
    branchwise = false,
  } = query;

  const isReceivable = ageingType.toLowerCase() === 'receivable';
  const targetNature = isReceivable ? 'receivable' : 'payable';
  const invoiceEntryType = isReceivable ? 'Dr' : 'Cr';
  const paymentEntryType = isReceivable ? 'Cr' : 'Dr';

  // Normalize asOfDate to end of that calendar day (23:59:59.999)
  const asOfDate = asOfDateParam ? new Date(asOfDateParam) : new Date();
  if (isNaN(asOfDate.getTime())) {
    const err = new Error('Invalid As On Date.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }
  asOfDate.setHours(23, 59, 59, 999);

  // 1. Fetch Company details
  const company = await Company.findById(compId).select('name code financialYearFrom booksBeginningFrom').lean();
  if (!company) {
    const err = new Error('Company not found.');
    err.statusCode = 404;
    throw err;
  }

  const branchReportFilter = await resolveReportBranchFilter(compId, query);

  // 2. Resolve eligible branches based on divisionId / zoneId / branchId / auth scope
  const branchFilter = { company: compId, status: 'active' };
  if (branchReportFilter.isFiltered) {
    const nonNullIds = (branchReportFilter.branchIds || []).filter((id) => id !== null);
    if (nonNullIds.length === 0 && branchReportFilter.branchIds?.includes(null)) {
      branchFilter._id = null;
    } else {
      branchFilter._id = { $in: nonNullIds };
    }
  } else if (branchId && branchId !== 'all') {
    if (mongoose.Types.ObjectId.isValid(branchId)) {
      branchFilter._id = new mongoose.Types.ObjectId(branchId);
    }
  }
  if (divisionId && divisionId !== 'all' && mongoose.Types.ObjectId.isValid(divisionId)) {
    branchFilter.division = new mongoose.Types.ObjectId(divisionId);
  }
  if (zoneId && zoneId !== 'all' && mongoose.Types.ObjectId.isValid(zoneId)) {
    branchFilter.zone = new mongoose.Types.ObjectId(zoneId);
  }

  const eligibleBranches = await Branch.find(branchFilter)
    .populate('division', 'name code')
    .populate('zone', 'name code')
    .lean();

  const eligibleBranchIds = eligibleBranches.map((b) => b._id.toString());
  const branchMap = new Map();
  for (const b of eligibleBranches) {
    branchMap.set(b._id.toString(), b);
  }

  // 3. Build bucket configuration (Default 8–10 slabs)
  const { cleanPeriods, buckets } = buildAgeingBuckets(periods, ageingBasis);

  // 4. Query candidate party ledgers (inactive ones too, a balance they still owe must not vanish)
  const ledgerMatch = {
    company: compId,
  };

  if (partyId && partyId !== 'all' && mongoose.Types.ObjectId.isValid(partyId)) {
    ledgerMatch._id = new mongoose.Types.ObjectId(partyId);
  }

  const candidateLedgers = await Ledger.find(ledgerMatch)
    .populate('group', 'name code nature parent')
    .populate('branch', 'name code')
    .lean();

  // Filter ledgers by sub-ledger scope and receivable/payable nature
  const groups = await AccountingGroup.find({ company: compId }).select('name parent nature').lean();
  const groupsById = new Map(groups.map((g) => [String(g._id), g]));
  const matchedParties = [];
  for (const ledger of candidateLedgers) {
    const subCat = await getLedgerSubLedgerCategory(compId, ledger, groupsById);
    ledger.subLedgerCategory = subCat;

    const wantedCategories = subLedgerScope === 'all' ? ['customer', 'vendor'] : [subLedgerScope.toLowerCase()];
    if (subCat === 'other' || !wantedCategories.includes(subCat)) continue;

    const nature = await getLedgerPartyNature(compId, ledger, groupsById);
    if (nature === targetNature) {
      matchedParties.push(ledger);
    }
  }

  const partyIds = matchedParties.map((p) => p._id);
  const partyMap = new Map();
  for (const p of matchedParties) {
    partyMap.set(p._id.toString(), p);
  }

  // 5. Query all posted vouchers affecting these parties up to asOfDate
  // CROSS-FINANCIAL-YEAR: No lower-bound date constraint (date <= asOfDate)
  const voucherQuery = {
    company: compId,
    status: 'posted',
    date: { $lte: asOfDate },
    'entries.ledger': { $in: partyIds },
  };

  if (branchReportFilter.isFiltered) {
    voucherQuery.branch = { $in: branchReportFilter.branchIds };
  } else if (branchId !== 'all' && eligibleBranchIds.length > 0) {
    voucherQuery.branch = { $in: eligibleBranchIds.map((id) => new mongoose.Types.ObjectId(id)) };
  } else if (divisionId !== 'all' || zoneId !== 'all') {
    voucherQuery.branch = { $in: eligibleBranchIds.map((id) => new mongoose.Types.ObjectId(id)) };
  }

  const openingScope = voucherQuery.branch
    ? { isFiltered: true, branchIds: voucherQuery.branch.$in }
    : { isFiltered: false };

  const vouchers = await Voucher.find(voucherQuery)
    .populate('voucherType', 'name category')
    .populate('branch', 'name code')
    .sort({ date: 1, createdAt: 1 })
    .lean();

  // Group vouchers by party
  const partyVouchersMap = new Map();
  for (const pId of partyIds) {
    partyVouchersMap.set(pId.toString(), []);
  }
  for (const v of vouchers) {
    for (const ent of v.entries || []) {
      const entLedgerId = (ent.ledger?._id || ent.ledger)?.toString();
      if (partyVouchersMap.has(entLedgerId)) {
        partyVouchersMap.get(entLedgerId).push({
          voucher: v,
          entry: ent,
        });
      }
    }
  }

  // Check for explicit posted Opening Vouchers to prevent double counting with ledger.openingBalance
  const explicitOpeningVoucherPartyIds = new Set();
  for (const v of vouchers) {
    const vCat = (v.voucherType?.category || '').toLowerCase();
    const vRef = (v.referenceNumber || '').toLowerCase();
    const vNum = (v.voucherNumber || '').toLowerCase();
    const hasOpeningAlloc = (v.billAllocations || []).some((b) => b.isOpening === true);
    if (vCat === 'journal' && (vRef.includes('opening') || vNum.includes('opening') || hasOpeningAlloc)) {
      for (const ent of v.entries || []) {
        const entLedgerId = (ent.ledger?._id || ent.ledger)?.toString();
        if (entLedgerId) explicitOpeningVoucherPartyIds.add(entLedgerId);
      }
    }
  }

  // 6. Calculate bill records, settlements, and ageing for each party
  const allDetailedBills = [];
  const allPartySummaries = [];
  const allAdvances = [];

  const grandTotals = {
    totalBilled: 0,
    totalAllocated: 0,
    totalPending: 0,
    totalAdvances: 0,
    netOutstanding: 0,
    overdueAmount: 0,
    undueAmount: 0,
    totalLedgerBalance: 0,
    reconciliationVariance: 0,
    bucketTotals: {},
  };

  // Initialize grand total bucket counters
  for (const b of buckets) {
    grandTotals.bucketTotals[b.key] = 0;
  }

  for (const party of matchedParties) {
    const pIdStr = party._id.toString();
    const partyVoucherPairs = partyVouchersMap.get(pIdStr) || [];

    const openBills = [];
    const payments = [];

    // Track total Dr and Cr entries for General Ledger balance parity as of asOfDate
    let historicalDrSum = 0;
    let historicalCrSum = 0;

    // A. Opening balance handling (Tier 1 vs Tier 2 Fallback)
    // If explicit opening vouchers exist for this party, skip static ledger.openingBalance to prevent double counting
    const hasExplicitOpeningVoucher = explicitOpeningVoucherPartyIds.has(pIdStr);
    const opening = getLedgerOpeningForScope(party, openingScope);

    if (opening.amount > 0 && !hasExplicitOpeningVoucher) {
      const creditDays = party.defaultCreditPeriod || 0;
      // Attribution date anchor: booksBeginningFrom or financialYearFrom
      const baselineDate = company.booksBeginningFrom
        ? new Date(company.booksBeginningFrom)
        : company.financialYearFrom
        ? new Date(company.financialYearFrom)
        : party.createdAt
        ? new Date(party.createdAt)
        : new Date(compId.getTimestamp());

      const dueDate = new Date(baselineDate.getTime() + creditDays * 86400000);

      if (opening.type === 'Dr') historicalDrSum += opening.amount;
      if (opening.type === 'Cr') historicalCrSum += opening.amount;

      if (party.openingBalanceType === invoiceEntryType) {
        openBills.push({
          id: `opening_${party._id}`,
          partyId: party._id,
          partyCode: party.code || '',
          partyName: party.name,
          subLedgerCategory: party.subLedgerCategory,
          controlAccount: party.group?.name || (isReceivable ? 'Sundry Debtors' : 'Sundry Creditors'),
          controlAccountId: party.group?._id || null,
          branchName: party.branch?.name || 'Main Branch',
          branchCode: party.branch?.code || 'MAIN',
          branchId: party.branch?._id || null,
          docNumber: 'OPENING-BAL',
          docDate: baselineDate,
          refNumber: 'OPENING',
          refDate: baselineDate,
          dueDate,
          creditPeriod: creditDays,
          billAmount: opening.amount,
          allocatedAmount: 0,
          pendingAmount: opening.amount,
          entryType: party.openingBalanceType,
          isOpening: true,
          voucherId: null,
          voucherType: 'Opening Balance',
        });
      } else {
        payments.push({
          date: baselineDate,
          amount: opening.amount,
          reference: 'OPENING-ADV',
          voucherNumber: 'Opening Advance',
          voucherId: null,
          isOpening: true,
        });
      }
    }

    // B. Process posted vouchers for this party up to asOfDate
    for (const { voucher: v, entry } of partyVoucherPairs) {
      const vDate = new Date(v.date);
      const amt = Number(entry.amount) || 0;
      if (amt <= 0) continue;

      if (entry.type === 'Dr') historicalDrSum += amt;
      if (entry.type === 'Cr') historicalCrSum += amt;

      const vBranch = v.branch ? branchMap.get(v.branch._id?.toString() || v.branch.toString()) : party.branch;
      const branchName = vBranch?.name || party.branch?.name || 'Main Branch';
      const branchCode = vBranch?.code || party.branch?.code || 'MAIN';
      const branchIdVal = vBranch?._id || party.branch?._id || null;

      if (entry.type === invoiceEntryType) {
        const billRef = (v.referenceNumber && v.referenceNumber.trim())
          ? v.referenceNumber.trim()
          : v.voucherNumber;

        const creditDays = party.defaultCreditPeriod || 0;
        const refDate = v.referenceDate ? new Date(v.referenceDate) : vDate;
        const dueDate = v.dueDate ? new Date(v.dueDate) : new Date(refDate.getTime() + creditDays * 86400000);

        openBills.push({
          id: `bill_${v._id}_${billRef}`,
          partyId: party._id,
          partyCode: party.code || '',
          partyName: party.name,
          subLedgerCategory: party.subLedgerCategory,
          controlAccount: party.group?.name || (isReceivable ? 'Sundry Debtors' : 'Sundry Creditors'),
          controlAccountId: party.group?._id || null,
          branchName,
          branchCode,
          branchId: branchIdVal,
          docNumber: v.voucherNumber,
          docDate: vDate,
          refNumber: billRef,
          refDate,
          dueDate,
          creditPeriod: creditDays,
          billAmount: amt,
          allocatedAmount: 0,
          pendingAmount: amt,
          entryType: entry.type,
          isOpening: (v.referenceNumber || '').toUpperCase().includes('OPENING'),
          isPaymentHold: Boolean(v.isPaymentHold),
          holdReason: v.holdReason || '',
          voucherId: v._id,
          voucherType: v.voucherType?.name || 'Voucher',
          billAllocations: v.billAllocations || [],
          advanceAdjustments: v.advanceAdjustments || [],
        });
      } else if (entry.type === paymentEntryType) {
        const pRef = (v.referenceNumber && v.referenceNumber.trim()) ? v.referenceNumber.trim() : null;
        payments.push({
          date: vDate,
          amount: amt,
          reference: pRef,
          voucherNumber: v.voucherNumber,
          voucherId: v._id,
          isOpening: false,
          billAllocations: v.billAllocations || [],
          advanceAdjustments: v.advanceAdjustments || [],
          // Same rule as the outstanding report: an advance waits until someone allocates it.
          standsAsAdvance: Boolean(v.isAdvance) || v.referenceType === 'ADVANCE TO SUPPLIER',
          allocationMethod: v.allocationMethod || '',
          referenceType: v.referenceType || '',
        });
      }
    }

    // C. Reconcile Payments against Bills (Explicit Bill-to-Bill first, then FIFO)
    const partyAdvances = [];

    for (const p of payments) {
      let unapplied = p.amount;
      const statesAllocation = isStandardBillAllocation(p.allocationMethod);

      // 1. Explicit bill allocations attached to the voucher (posted on/before asOfDate)
      if (Array.isArray(p.billAllocations) && p.billAllocations.length > 0) {
        for (const alloc of p.billAllocations) {
          const match = openBills.find(
            (b) =>
              b.pendingAmount > 0 &&
              (statesAllocation || !b.isPaymentHold) &&
              ((alloc.billVoucher && b.voucherId && alloc.billVoucher.toString() === b.voucherId.toString()) ||
                (alloc.billReference && b.refNumber.toLowerCase() === alloc.billReference.toLowerCase()) ||
                // The opening balance is saved on vouchers under its document number
                (!b.voucherId && alloc.billReference && alloc.billReference === b.docNumber))
          );
          if (match && unapplied > 0) {
            const allocAmt = Math.min(unapplied, Math.min(alloc.allocatedAmount || unapplied, match.pendingAmount));
            match.allocatedAmount += allocAmt;
            match.pendingAmount -= allocAmt;
            unapplied -= allocAmt;
          }
        }
      }

      // 2. Specific reference string match
      if (unapplied > 0 && p.reference && !statesAllocation) {
        const match = openBills.find(
          (b) => b.refNumber.toLowerCase() === p.reference.toLowerCase() && b.pendingAmount > 0
        );
        if (match) {
          const allocAmt = Math.min(unapplied, match.pendingAmount);
          match.allocatedAmount += allocAmt;
          match.pendingAmount -= allocAmt;
          unapplied -= allocAmt;
        }
      }

      // 3. Chronological FIFO settlement for remaining unallocated amount (oldest bills/opening first)
      if (unapplied > 0 && !p.standsAsAdvance && !statesAllocation) {
        for (const bill of openBills) {
          if (bill.isPaymentHold) continue; // Skip bills on Payment Hold
          if (bill.pendingAmount > 0 && unapplied > 0) {
            const allocAmt = Math.min(unapplied, bill.pendingAmount);
            bill.allocatedAmount += allocAmt;
            bill.pendingAmount -= allocAmt;
            unapplied -= allocAmt;
          }
        }
      }

      // 4. Any leftover is an Unadjusted Advance / On Account
      if (unapplied > 0.005) {
        const advObj = {
          partyId: party._id,
          partyName: party.name,
          partyCode: party.code || '',
          subLedgerCategory: party.subLedgerCategory,
          date: p.date,
          amount: Math.round(unapplied * 100) / 100,
          voucherNumber: p.voucherNumber,
          voucherId: p.voucherId || null,
          reference: p.reference || unadjustedAmountType(p),
          allocationType: unadjustedAmountType(p),
        };
        partyAdvances.push(advObj);
        allAdvances.push(advObj);
      }
    }

    // D. Compute Age and Dynamic Buckets for each open bill
    let partyTotalBilled = 0;
    let partyTotalAllocated = 0;
    let partyTotalPending = 0;
    let partyOverdueAmount = 0;
    let partyUndueAmount = 0;
    const partyBucketTotals = {};
    for (const b of buckets) {
      partyBucketTotals[b.key] = 0;
    }

    const partyEligibleBills = [];

    for (const bill of openBills) {
      bill.billAmount = Math.round(bill.billAmount * 100) / 100;
      bill.allocatedAmount = Math.round(bill.allocatedAmount * 100) / 100;
      bill.pendingAmount = Math.round(bill.pendingAmount * 100) / 100;

      // Skip fully settled bills as of asOfDate
      if (bill.pendingAmount <= 0.005) continue;

      // Calculate Age based on user selection:
      // - Due Date: Age = As On Date - Due Date
      // - Min Date: Age = As On Date - min(Doc Date, Ref Date) with field validation
      let effectiveBaseDate = bill.dueDate;
      if (ageingBasis === 'min_date') {
        const validTimestamps = [];
        if (bill.docDate && !isNaN(new Date(bill.docDate).getTime())) {
          validTimestamps.push(new Date(bill.docDate).getTime());
        }
        if (bill.refDate && !isNaN(new Date(bill.refDate).getTime())) {
          validTimestamps.push(new Date(bill.refDate).getTime());
        }
        effectiveBaseDate = validTimestamps.length > 0 ? new Date(Math.min(...validTimestamps)) : (bill.docDate || asOfDate);
      }

      const diffMs = asOfDate.getTime() - effectiveBaseDate.getTime();
      const ageDays = Math.floor(diffMs / 86400000);
      bill.ageDays = ageDays;

      // Determine Bill Status
      if (ageDays > 0) {
        bill.status = 'Overdue';
        bill.overdueDays = ageDays;
      } else if (ageDays === 0) {
        bill.status = 'Due Today';
        bill.overdueDays = 0;
      } else {
        bill.status = 'Not Due';
        bill.overdueDays = 0;
      }

      // Filter: Ageing Filter Check
      if (ageingFilter === 'overdue' && ageDays <= 0) continue;
      if (ageingFilter === 'due' && ageDays !== 0) continue;
      if (ageingFilter === 'undue' && ageDays >= 0) continue;
      if (ageingFilter === 'due_overdue' && ageDays < 0) continue;

      // Filter: Bill Type Check (independent Dr / Cr logic)
      if (billType === 'debit' && bill.entryType !== 'Dr') continue;
      if (billType === 'credit' && bill.entryType !== 'Cr') continue;

      // Assign bill amount to appropriate ageing bucket (Disjoint, non-overlapping)
      bill.bucketValues = {};
      for (const b of buckets) {
        bill.bucketValues[b.key] = 0;
      }

      for (const b of buckets) {
        if (ageDays >= b.min && ageDays <= b.max) {
          bill.bucketValues[b.key] = bill.pendingAmount;
          partyBucketTotals[b.key] += bill.pendingAmount;
          grandTotals.bucketTotals[b.key] += bill.pendingAmount;
          break;
        }
      }

      partyTotalBilled += bill.billAmount;
      partyTotalAllocated += bill.allocatedAmount;
      partyTotalPending += bill.pendingAmount;

      if (ageDays > 0) {
        partyOverdueAmount += bill.pendingAmount;
      } else {
        partyUndueAmount += bill.pendingAmount;
      }

      partyEligibleBills.push(bill);
      allDetailedBills.push(bill);
    }

    // Party-level summary and General Ledger reconciliation
    const partyAdvancesTotal = partyAdvances.reduce((acc, a) => acc + a.amount, 0);
    const partyNetOutstanding = Math.max(0, Math.round((partyTotalPending - partyAdvancesTotal) * 100) / 100);

    // Ledger balance as of asOfDate from double-entry:
    // For Receivable (Asset): Dr - Cr
    // For Payable (Liability): Cr - Dr
    const partyLedgerBalance = isReceivable
      ? Math.round((historicalDrSum - historicalCrSum) * 100) / 100
      : Math.round((historicalCrSum - historicalDrSum) * 100) / 100;

    const partyVariance = Math.round(Math.abs(partyNetOutstanding - Math.max(0, partyLedgerBalance)) * 100) / 100;

    if (partyEligibleBills.length > 0 || partyAdvancesTotal > 0 || partyLedgerBalance > 0) {
      allPartySummaries.push({
        partyId: party._id,
        partyCode: party.code || '',
        partyName: party.name,
        subLedgerCategory: party.subLedgerCategory,
        controlAccount: party.group?.name || (isReceivable ? 'Sundry Debtors' : 'Sundry Creditors'),
        branchName: party.branch?.name || 'Main Branch',
        creditLimit: party.creditLimit || 0,
        billsCount: partyEligibleBills.length,
        totalBilled: Math.round(partyTotalBilled * 100) / 100,
        totalAllocated: Math.round(partyTotalAllocated * 100) / 100,
        totalPending: Math.round(partyTotalPending * 100) / 100,
        totalAdvances: Math.round(partyAdvancesTotal * 100) / 100,
        netOutstanding: partyNetOutstanding,
        ledgerBalance: partyLedgerBalance,
        variance: partyVariance,
        overdueAmount: Math.round(partyOverdueAmount * 100) / 100,
        undueAmount: Math.round(partyUndueAmount * 100) / 100,
        bucketTotals: partyBucketTotals,
        bills: partyEligibleBills, // Embedded bills for inline consolidated drill-down expansion
      });

      grandTotals.totalBilled += partyTotalBilled;
      grandTotals.totalAllocated += partyTotalAllocated;
      grandTotals.totalPending += partyTotalPending;
      grandTotals.overdueAmount += partyOverdueAmount;
      grandTotals.undueAmount += partyUndueAmount;
      grandTotals.totalLedgerBalance += Math.max(0, partyLedgerBalance);
    }
  }

  // Grand totals reconciliation
  const grandAdvancesTotal = allAdvances.reduce((acc, a) => acc + a.amount, 0);
  grandTotals.totalAdvances = Math.round(grandAdvancesTotal * 100) / 100;
  grandTotals.totalBilled = Math.round(grandTotals.totalBilled * 100) / 100;
  grandTotals.totalAllocated = Math.round(grandTotals.totalAllocated * 100) / 100;
  grandTotals.totalPending = Math.round(grandTotals.totalPending * 100) / 100;
  grandTotals.overdueAmount = Math.round(grandTotals.overdueAmount * 100) / 100;
  grandTotals.undueAmount = Math.round(grandTotals.undueAmount * 100) / 100;
  grandTotals.netOutstanding = Math.max(0, Math.round((grandTotals.totalPending - grandAdvancesTotal) * 100) / 100);
  grandTotals.totalLedgerBalance = Math.round(grandTotals.totalLedgerBalance * 100) / 100;
  grandTotals.reconciliationVariance = Math.round(Math.abs(grandTotals.netOutstanding - grandTotals.totalLedgerBalance) * 100) / 100;

  for (const b of buckets) {
    grandTotals.bucketTotals[b.key] = Math.round(grandTotals.bucketTotals[b.key] * 100) / 100;
  }

  // 6b. Enrich Receivable Parties with Buyer Hierarchy & Consolidation
  if (isReceivable) {
    const customers = await Customer.find({ companyId: compId })
      .select('customerCode customerName linkedLedgerId isMainBuyer mainBuyerId subBuyerType territory')
      .populate('mainBuyerId', 'customerCode customerName linkedLedgerId')
      .lean();

    const ledgerToCust = new Map();
    for (const c of customers) {
      if (c.linkedLedgerId) {
        ledgerToCust.set(c.linkedLedgerId.toString(), c);
      }
    }

    for (const p of allPartySummaries) {
      const cust = ledgerToCust.get(p.partyId.toString());
      if (cust) {
        p.isMainBuyer = Boolean(cust.isMainBuyer);
        p.territory = cust.territory || null;
        if (cust.mainBuyerId) {
          p.mainBuyerId = cust.mainBuyerId._id;
          p.mainBuyerCode = cust.mainBuyerId.customerCode;
          p.mainBuyerName = cust.mainBuyerId.customerName;
          p.mainBuyerLedgerId = cust.mainBuyerId.linkedLedgerId ? cust.mainBuyerId.linkedLedgerId.toString() : null;
          p.subBuyerType = cust.subBuyerType || 'Sub-Buyer';
        }
      }
    }

    const shouldConsolidate = query.consolidateMainBuyer === true || query.consolidateMainBuyer === 'true';
    if (shouldConsolidate) {
      const mainBuyerSummariesMap = new Map();
      const standaloneSummaries = [];

      // First pass: identify Main Buyers
      for (const p of allPartySummaries) {
        if (p.isMainBuyer) {
          p.subBuyers = [];
          p.directPending = p.totalPending;
          p.directNetOutstanding = p.netOutstanding;
          p.directBillsCount = p.billsCount;
          p.directBucketTotals = { ...p.bucketTotals };
          mainBuyerSummariesMap.set(p.partyId.toString(), p);
        }
      }

      // Second pass: attach sub-buyers to their main buyers or keep standalone
      for (const p of allPartySummaries) {
        if (p.isMainBuyer) {
          continue;
        }

        if (p.mainBuyerLedgerId && mainBuyerSummariesMap.has(p.mainBuyerLedgerId)) {
          const mb = mainBuyerSummariesMap.get(p.mainBuyerLedgerId);
          mb.subBuyers.push(p);

          // Consolidate totals into Main Buyer
          mb.totalBilled = Math.round((mb.totalBilled + p.totalBilled) * 100) / 100;
          mb.totalAllocated = Math.round((mb.totalAllocated + p.totalAllocated) * 100) / 100;
          mb.totalPending = Math.round((mb.totalPending + p.totalPending) * 100) / 100;
          mb.totalAdvances = Math.round((mb.totalAdvances + p.totalAdvances) * 100) / 100;
          mb.netOutstanding = Math.round((mb.netOutstanding + p.netOutstanding) * 100) / 100;
          mb.overdueAmount = Math.round((mb.overdueAmount + p.overdueAmount) * 100) / 100;
          mb.undueAmount = Math.round((mb.undueAmount + p.undueAmount) * 100) / 100;
          mb.billsCount += p.billsCount;

          for (const b of buckets) {
            mb.bucketTotals[b.key] = Math.round(((mb.bucketTotals[b.key] || 0) + (p.bucketTotals[b.key] || 0)) * 100) / 100;
          }
        } else {
          standaloneSummaries.push(p);
        }
      }

      // Reassemble allPartySummaries with consolidated main buyers first, followed by standalone buyers
      allPartySummaries.length = 0;
      allPartySummaries.push(...Array.from(mainBuyerSummariesMap.values()), ...standaloneSummaries);
    }
  }

  // 7. Hierarchical grouping according to `groupBy` or `branchwise`
  let groupedData = [];

  if (groupBy === 'branch' || branchwise === true || branchwise === 'true') {
    // Group by Branch
    const branchBucketsMap = new Map();
    for (const bill of allDetailedBills) {
      const bKey = bill.branchName || 'Main Branch';
      if (!branchBucketsMap.has(bKey)) {
        branchBucketsMap.set(bKey, {
          groupName: bKey,
          groupType: 'Branch',
          bills: [],
          totalPending: 0,
          bucketTotals: {},
        });
        for (const b of buckets) {
          branchBucketsMap.get(bKey).bucketTotals[b.key] = 0;
        }
      }
      const grp = branchBucketsMap.get(bKey);
      grp.bills.push(bill);
      grp.totalPending += bill.pendingAmount;
      for (const b of buckets) {
        grp.bucketTotals[b.key] += bill.bucketValues[b.key] || 0;
      }
    }
    groupedData = Array.from(branchBucketsMap.values());
  } else if (groupBy === 'control_account') {
    // Group by Control Account
    const ctrlMap = new Map();
    for (const bill of allDetailedBills) {
      const cKey = bill.controlAccount || 'Control Account';
      if (!ctrlMap.has(cKey)) {
        ctrlMap.set(cKey, {
          groupName: cKey,
          groupType: 'Control Account',
          bills: [],
          totalPending: 0,
          bucketTotals: {},
        });
        for (const b of buckets) {
          ctrlMap.get(cKey).bucketTotals[b.key] = 0;
        }
      }
      const grp = ctrlMap.get(cKey);
      grp.bills.push(bill);
      grp.totalPending += bill.pendingAmount;
      for (const b of buckets) {
        grp.bucketTotals[b.key] += bill.bucketValues[b.key] || 0;
      }
    }
    groupedData = Array.from(ctrlMap.values());
  } else if (groupBy === 'sub_ledger') {
    // Group by Sub-Ledger Category (Buyers, Suppliers, Staff, Members)
    const subLedgerMap = new Map();
    for (const bill of allDetailedBills) {
      const catKey = (bill.subLedgerCategory || 'other').toUpperCase();
      if (!subLedgerMap.has(catKey)) {
        subLedgerMap.set(catKey, {
          groupName: catKey,
          groupType: 'Sub-Ledger',
          bills: [],
          totalPending: 0,
          bucketTotals: {},
        });
        for (const b of buckets) {
          subLedgerMap.get(catKey).bucketTotals[b.key] = 0;
        }
      }
      const grp = subLedgerMap.get(catKey);
      grp.bills.push(bill);
      grp.totalPending += bill.pendingAmount;
      for (const b of buckets) {
        grp.bucketTotals[b.key] += bill.bucketValues[b.key] || 0;
      }
    }
    groupedData = Array.from(subLedgerMap.values());
  } else if (groupBy === 'party') {
    // Group by Party
    const partyGroupMap = new Map();
    for (const bill of allDetailedBills) {
      const pKey = bill.partyName;
      if (!partyGroupMap.has(pKey)) {
        partyGroupMap.set(pKey, {
          groupName: pKey,
          partyCode: bill.partyCode,
          groupType: 'Party',
          bills: [],
          totalPending: 0,
          bucketTotals: {},
        });
        for (const b of buckets) {
          partyGroupMap.get(pKey).bucketTotals[b.key] = 0;
        }
      }
      const grp = partyGroupMap.get(pKey);
      grp.bills.push(bill);
      grp.totalPending += bill.pendingAmount;
      for (const b of buckets) {
        grp.bucketTotals[b.key] += bill.bucketValues[b.key] || 0;
      }
    }
    groupedData = Array.from(partyGroupMap.values());
  } else {
    // Flat grouping
    groupedData = [
      {
        groupName: 'All Records',
        groupType: 'All',
        bills: allDetailedBills,
        totalPending: grandTotals.totalPending,
        bucketTotals: grandTotals.bucketTotals,
      },
    ];
  }

  // Round group subtotals
  for (const grp of groupedData) {
    grp.totalPending = Math.round(grp.totalPending * 100) / 100;
    for (const b of buckets) {
      grp.bucketTotals[b.key] = Math.round(grp.bucketTotals[b.key] * 100) / 100;
    }
  }

  return {
    meta: {
      companyName: company.name,
      companyCode: company.code,
      reportTitle: isReceivable ? 'Receivable Ageing Report' : 'Payable Ageing Report',
      viewMode,
      subLedgerScope,
      ageingType,
      ageingBasis,
      billType,
      ageingFilter,
      asOfDate: asOfDate.toISOString().split('T')[0],
      selectedBranch: branchId,
      selectedDivision: divisionId,
      selectedZone: zoneId,
      groupBy,
      branchwise: Boolean(branchwise === true || branchwise === 'true'),
      configuredPeriods: cleanPeriods,
    },
    buckets,
    grandTotals,
    partySummaries: allPartySummaries,
    groupedData,
    detailedBills: allDetailedBills,
    advances: allAdvances,
  };
}
