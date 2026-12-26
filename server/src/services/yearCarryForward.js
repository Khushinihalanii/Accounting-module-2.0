import mongoose from 'mongoose';
import AccountingGroup from '../models/AccountingGroup.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';

const round = (value) => Math.round(value * 100) / 100;

export function isNominalNature(nature) {
  return nature === 'Income' || nature === 'Expenses';
}

export function isProfitLossLedger(ledger) {
  return Boolean(ledger?.isSystem) && String(ledger?.name || '').trim().toLowerCase() === 'profit & loss a/c';
}

/** Start of the financial year that contains `date` (UTC, same as saved voucher dates). */
export function getYearStart(date, financialYearFrom = null) {
  const base = financialYearFrom ? new Date(financialYearFrom) : null;
  const valid = base && !Number.isNaN(base.getTime());
  const month = valid ? base.getUTCMonth() : 3;
  const day = valid ? base.getUTCDate() : 1;
  const start = new Date(Date.UTC(date.getUTCFullYear(), month, day));
  return date < start ? new Date(Date.UTC(date.getUTCFullYear() - 1, month, day)) : start;
}

/**
 * Income and expense ledgers start every financial year from zero; the result of earlier
 * years moves to Profit & Loss A/c. Returns the start of the year containing `from` when
 * the books already existed before it, otherwise null (nothing to carry forward).
 */
export function getCarryForwardStart(company, from) {
  const booksBegin = company?.booksBeginningFrom || company?.financialYearFrom;
  if (!from || !booksBegin) return null;
  const yearStart = getYearStart(from, company.financialYearFrom);
  return yearStart > new Date(booksBegin) ? yearStart : null;
}

/** Net posted movement (Dr positive) per ledger before `before`. */
export async function getSignedMovementsBefore(companyId, before, branchFilter, ledgerIds) {
  const match = {
    company: new mongoose.Types.ObjectId(String(companyId)),
    status: 'posted',
    date: { $lt: before },
    'entries.ledger': { $in: ledgerIds },
  };
  if (branchFilter?.isFiltered) match.branch = { $in: branchFilter.branchIds };

  const rows = await Voucher.aggregate([
    { $match: match },
    { $unwind: '$entries' },
    { $match: { 'entries.ledger': { $in: ledgerIds } } },
    {
      $group: {
        _id: '$entries.ledger',
        signed: {
          $sum: {
            $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', { $multiply: ['$entries.amount', -1] }],
          },
        },
      },
    },
  ]);
  return new Map(rows.map((row) => [String(row._id), round(row.signed || 0)]));
}

/**
 * Amounts to move out of income/expense ledgers at the start of the year.
 * @returns {Promise<{ byLedger: Map<string, number>, total: number }>} Dr positive
 */
export async function getCarriedForwardResult(companyId, yearStart, branchFilter) {
  const groups = await AccountingGroup.find({ company: companyId, nature: { $in: ['Income', 'Expenses'] } })
    .select('_id')
    .lean();
  const ledgers = await Ledger.find({ company: companyId, group: { $in: groups.map((g) => g._id) } })
    .select('openingBalance openingBalanceType branch')
    .lean();
  const movements = await getSignedMovementsBefore(companyId, yearStart, branchFilter, ledgers.map((l) => l._id));

  const byLedger = new Map();
  let total = 0;
  for (const ledger of ledgers) {
    const key = String(ledger._id);
    const signed = round(getLedgerOpeningForScope(ledger, branchFilter).signed + (movements.get(key) || 0));
    byLedger.set(key, signed);
    total += signed;
  }
  return { byLedger, total: round(total) };
}
