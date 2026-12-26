import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';
import Ledger from '../models/Ledger.js';
import Company from '../models/Company.js';
import { calculateClosingBalance } from './ledgerService.js';
import { parseDateBounds } from './dayBookService.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import {
  getCarryForwardStart,
  getCarriedForwardResult,
  isNominalNature,
  isProfitLossLedger,
} from './yearCarryForward.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';

/**
 * Extract counter (opposite) particulars for a ledger in a voucher.
 *
 * @param {object} voucher
 * @param {string|mongoose.Types.ObjectId} targetLedgerId
 * @returns {{ particulars: string, oppositeLedgers: Array<{ name: string, amount: number, type: string }> }}
 */
export function formatLedgerParticulars(voucher, targetLedgerId) {
  if (!voucher || !Array.isArray(voucher.entries)) {
    return { particulars: 'General Entry', oppositeLedgers: [] };
  }

  const targetIdStr = targetLedgerId.toString();
  const oppositeEntries = voucher.entries.filter(
    (e) => (e.ledger?._id || e.ledger || '').toString() !== targetIdStr
  );

  if (oppositeEntries.length === 0) {
    // If voucher has only entries for this ledger (unusual single-head voucher)
    return {
      particulars: voucher.voucherType?.name || 'Voucher Entry',
      oppositeLedgers: [],
    };
  }

  const oppositeLedgers = oppositeEntries.map((e) => ({
    name: e.ledger?.name || 'Ledger',
    code: e.ledger?.code || '',
    amount: e.amount || 0,
    type: e.type,
    narration: e.narration || '',
  }));

  const uniqueNames = [...new Set(oppositeLedgers.map((l) => l.name))];
  let particulars = uniqueNames.join(', ');

  if (oppositeLedgers.length > 2 && uniqueNames.length > 2) {
    particulars = `${uniqueNames.slice(0, 2).join(', ')} & ${uniqueNames.length - 2} more (As per Details)`;
  }

  return {
    particulars,
    oppositeLedgers,
  };
}

/**
 * Generate Ledger Statement / Report for a company and ledger over an optional date range.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {string|mongoose.Types.ObjectId} ledgerId
 * @param {object} query - { fromDate, toDate, date, page, limit }
 */
export async function getLedgerReport(companyId, ledgerId, query = {}) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  if (!mongoose.Types.ObjectId.isValid(ledgerId)) {
    const err = new Error('Invalid ledger ID.');
    err.code = 'INVALID_LEDGER_ID';
    err.statusCode = 400;
    throw err;
  }

  const [company, ledger] = await Promise.all([
    Company.findById(companyId).select(
      'name mailingName financialYearFrom booksBeginningFrom currencySymbol currencyCode'
    ),
    Ledger.findOne({ _id: ledgerId, company: companyId }).populate(
      'group',
      'name nature classification code'
    ),
  ]);

  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (!ledger) {
    const err = new Error('Ledger not found for this company.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const { fromDate, toDate, date } = query;

  // 1. Parse date boundaries
  let effectiveFrom = fromDate;
  let effectiveTo = toDate;
  if (date && !fromDate && !toDate) {
    effectiveFrom = date;
    effectiveTo = date;
  }

  const { from, to } = parseDateBounds(effectiveFrom, effectiveTo);
  const branchFilter = await resolveReportBranchFilter(companyId, query);

  // 2. Calculate Opening Balance as of period start:
  // If `from` is specified, calculate all posted movements strictly before `from`.
  // Opening Balance as of `from` = master opening balance + (posted Dr before `from`) - (posted Cr before `from`).
  let prePeriodDebit = 0;
  let prePeriodCredit = 0;

  if (from) {
    const preMatch = {
      company: new mongoose.Types.ObjectId(companyId),
      status: 'posted',
      date: { $lt: from },
      'entries.ledger': new mongoose.Types.ObjectId(ledgerId),
    };
    if (branchFilter.isFiltered) {
      preMatch.branch = { $in: branchFilter.branchIds };
    }
    const prePeriodAggregation = await Voucher.aggregate([
      {
        $match: preMatch,
      },
      { $unwind: '$entries' },
      {
        $match: {
          'entries.ledger': new mongoose.Types.ObjectId(ledgerId),
        },
      },
      {
        $group: {
          _id: null,
          totalDebit: {
            $sum: {
              $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', 0],
            },
          },
          totalCredit: {
            $sum: {
              $cond: [{ $eq: ['$entries.type', 'Cr'] }, '$entries.amount', 0],
            },
          },
        },
      },
    ]);

    if (prePeriodAggregation.length > 0) {
      prePeriodDebit = Math.round((prePeriodAggregation[0].totalDebit || 0) * 100) / 100;
      prePeriodCredit = Math.round((prePeriodAggregation[0].totalCredit || 0) * 100) / 100;
    }
  }

  // Income/expense ledgers restart from zero each financial year; Profit & Loss A/c receives the earlier result
  let carriedForward = 0;
  const yearStart = getCarryForwardStart(company, from);
  if (yearStart && (isNominalNature(ledger.group?.nature) || isProfitLossLedger(ledger))) {
    const carried = await getCarriedForwardResult(companyId, yearStart, branchFilter);
    carriedForward = isProfitLossLedger(ledger) ? carried.total : -(carried.byLedger.get(String(ledger._id)) || 0);
  }

  // Calculate opening balance for the report period
  const masterOpening = getLedgerOpeningForScope(ledger, branchFilter);
  const openingSigned = masterOpening.signed + prePeriodDebit - prePeriodCredit + carriedForward;
  const periodOpening = calculateClosingBalance(
    0,
    masterOpening.type,
    Math.max(openingSigned, 0),
    Math.max(-openingSigned, 0)
  );

  const openingAmount = periodOpening.closingBalance;
  const openingType = periodOpening.closingBalanceType;
  let currentSignedBalance = periodOpening.closingSignedBalance;

  // 3. Query all POSTED vouchers in the selected date range containing this ledger
  const matchFilter = {
    company: new mongoose.Types.ObjectId(companyId),
    status: 'posted',
    'entries.ledger': new mongoose.Types.ObjectId(ledgerId),
  };
  if (branchFilter.isFiltered) {
    matchFilter.branch = { $in: branchFilter.branchIds };
  }

  if (from || to) {
    matchFilter.date = {};
    if (from) matchFilter.date.$gte = from;
    if (to) matchFilter.date.$lte = to;
  }

  const vouchersRaw = await Voucher.find(matchFilter)
    .sort({ date: 1, voucherNumber: 1, _id: 1 })
    .populate('voucherType', 'name category nature prefix suffix')
    .populate({
      path: 'entries.ledger',
      select: 'name code alias group',
      populate: { path: 'group', select: 'name nature classification' },
    })
    .populate('createdBy', 'name email')
    .lean();

  // 4. Process transactions and compute running balances
  let periodDebit = 0;
  let periodCredit = 0;

  const targetIdStr = ledgerId.toString();

  const transactions = vouchersRaw.map((v) => {
    // Extract movements for THIS ledger
    const myEntries = (v.entries || []).filter(
      (e) => (e.ledger?._id || e.ledger || '').toString() === targetIdStr
    );

    let vchDebit = 0;
    let vchCredit = 0;

    myEntries.forEach((e) => {
      const amt = Number(e.amount) || 0;
      if (e.type === 'Dr') {
        vchDebit += amt;
      } else {
        vchCredit += amt;
      }
    });

    vchDebit = Math.round(vchDebit * 100) / 100;
    vchCredit = Math.round(vchCredit * 100) / 100;

    periodDebit = Math.round((periodDebit + vchDebit) * 100) / 100;
    periodCredit = Math.round((periodCredit + vchCredit) * 100) / 100;

    // Update running signed balance
    currentSignedBalance = currentSignedBalance + vchDebit - vchCredit;
    const roundedSigned = Math.round(currentSignedBalance * 100) / 100;
    const runningAmount = Math.abs(roundedSigned);

    let runningType = openingType;
    if (roundedSigned > 0) {
      runningType = 'Dr';
    } else if (roundedSigned < 0) {
      runningType = 'Cr';
    } else {
      runningType = openingType || 'Dr';
    }

    const { particulars, oppositeLedgers } = formatLedgerParticulars(v, targetIdStr);

    return {
      _id: v._id,
      date: v.date,
      voucherNumber: v.voucherNumber,
      voucherType: {
        _id: v.voucherType?._id,
        name: v.voucherType?.name,
        category: v.voucherType?.category,
        nature: v.voucherType?.nature,
      },
      referenceNumber: v.referenceNumber || '',
      referenceDate: v.referenceDate || null,
      narration: v.narration || '',
      particulars,
      oppositeLedgers,
      debit: vchDebit,
      credit: vchCredit,
      runningBalance: runningAmount,
      runningBalanceType: runningType,
      runningSignedBalance: roundedSigned,
      status: v.status,
    };
  });

  // 5. Compute Closing Balance for the period
  const periodClosing = calculateClosingBalance(
    openingAmount,
    openingType,
    periodDebit,
    periodCredit
  );

  return {
    company: {
      _id: company._id,
      name: company.name,
      mailingName: company.mailingName,
      financialYearFrom: company.financialYearFrom,
      booksBeginningFrom: company.booksBeginningFrom,
      currencySymbol: company.currencySymbol || '₹',
      currencyCode: company.currencyCode || 'INR',
    },
    ledger: {
      _id: ledger._id,
      name: ledger.name,
      code: ledger.code || '',
      alias: ledger.alias || '',
      isSystem: !!ledger.isSystem,
      isActive: ledger.isActive !== false,
      group: ledger.group
        ? {
            _id: ledger.group._id,
            name: ledger.group.name,
            nature: ledger.group.nature,
            classification: ledger.group.classification,
          }
        : null,
      masterOpeningBalance: ledger.openingBalance || 0,
      masterOpeningBalanceType: ledger.openingBalanceType || 'Dr',
    },
    period: {
      fromDate: effectiveFrom || null,
      toDate: effectiveTo || null,
      parsedFrom: from ? from.toISOString() : null,
      parsedTo: to ? to.toISOString() : null,
    },
    openingBalance: {
      amount: openingAmount,
      type: openingType,
      signedBalance: periodOpening.closingSignedBalance,
      prePeriodDebit,
      prePeriodCredit,
      carriedForward,
    },
    transactions,
    totals: {
      totalTransactions: transactions.length,
      totalDebit: periodDebit,
      totalCredit: periodCredit,
      netMovement: Math.round((periodDebit - periodCredit) * 100) / 100,
    },
    closingBalance: {
      amount: periodClosing.closingBalance,
      type: periodClosing.closingBalanceType,
      signedBalance: periodClosing.closingSignedBalance,
    },
  };
}

