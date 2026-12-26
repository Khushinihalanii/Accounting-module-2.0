import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import { calculateClosingBalance } from './ledgerService.js';
import { parseDateBounds } from './dayBookService.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from './ledgerService.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import { getCarryForwardStart, getCarriedForwardResult, isProfitLossLedger } from './yearCarryForward.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';

/**
 * Generate a complete, hierarchical Trial Balance report for a company.
 *
 * Accounting Rules:
 * 1. Balances are derived from master opening balances and POSTED voucher transactions.
 * 2. Excludes draft, cancelled, and other non-posted vouchers.
 * 3. Supports period boundaries:
 *    - If `fromDate` is specified, opening balance is brought forward to `fromDate`
 *      by accumulating posted vouchers strictly before `fromDate`.
 *    - Period movements are accumulated between `fromDate` and `toDate`.
 *    - Closing net balance is calculated as of `toDate`.
 *    - Income and expense ledgers start each financial year from zero. When the period starts
 *      in a later year than the books, the result of the earlier years is carried to
 *      Profit & Loss A/c.
 * 4. A ledger's closing balance is placed in either the Debit column (if net Dr) or
 *    the Credit column (if net Cr). It never appears in both columns. Zero balance is 0.00.
 * 5. Group totals rollup from underlying descendant ledgers without double-counting.
 * 6. Grand totals equal the sum of all individual ledger debit and credit balances.
 * 7. Difference = Grand Total Debit - Grand Total Credit. Trial balance is balanced when difference is 0.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - { fromDate, toDate, date }
 * @returns {Promise<object>}
 */
export async function getTrialBalance(companyId, query = {}) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  // Ensure predefined accounting groups and system ledgers exist
  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyPredefinedLedgers(companyId);

  const companyObjectId = new mongoose.Types.ObjectId(companyId);

  // 1. Fetch company profile
  const company = await Company.findById(companyId)
    .select('name mailingName financialYearFrom booksBeginningFrom currencySymbol currencyCode')
    .lean();

  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // 2. Parse date boundaries
  const { fromDate, toDate, date } = query;
  let effectiveFrom = fromDate;
  let effectiveTo = toDate;
  if (date && !fromDate && !toDate) {
    effectiveFrom = date;
    effectiveTo = date;
  }

  const { from, to } = parseDateBounds(effectiveFrom, effectiveTo);
  const branchFilter = await resolveReportBranchFilter(companyId, query);

  // 3. Pre-period voucher movements (strictly before `from`)
  const preMovementsMap = new Map();
  if (from) {
    const preMatch = {
      company: companyObjectId,
      status: 'posted',
      date: { $lt: from },
    };
    if (branchFilter.isFiltered) {
      preMatch.branch = { $in: branchFilter.branchIds };
    }

    const preAgg = await Voucher.aggregate([
      {
        $match: preMatch,
      },
      { $unwind: '$entries' },
      {
        $group: {
          _id: '$entries.ledger',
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

    for (const row of preAgg) {
      if (row._id) {
        preMovementsMap.set(row._id.toString(), {
          totalDebit: Math.round((row.totalDebit || 0) * 100) / 100,
          totalCredit: Math.round((row.totalCredit || 0) * 100) / 100,
        });
      }
    }
  }

  // 4. Current period voucher movements (between `from` and `to`, or up to `to`, or all)
  const periodMatch = {
    company: companyObjectId,
    status: 'posted',
  };

  if (branchFilter.isFiltered) {
    periodMatch.branch = { $in: branchFilter.branchIds };
  }

  if (from || to) {
    periodMatch.date = {};
    if (from) periodMatch.date.$gte = from;
    if (to) periodMatch.date.$lte = to;
  }

  const periodAgg = await Voucher.aggregate([
    { $match: periodMatch },
    { $unwind: '$entries' },
    {
      $group: {
        _id: '$entries.ledger',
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

  const periodMovementsMap = new Map();
  for (const row of periodAgg) {
    if (row._id) {
      periodMovementsMap.set(row._id.toString(), {
        totalDebit: Math.round((row.totalDebit || 0) * 100) / 100,
        totalCredit: Math.round((row.totalCredit || 0) * 100) / 100,
      });
    }
  }

  // 5. Load all Accounting Groups & Ledgers for this company
  const [groups, rawLedgers] = await Promise.all([
    AccountingGroup.find({ company: companyId })
      .populate('parent', 'name nature isSystem code')
      .sort({ isSystem: -1, name: 1 })
      .lean(),
    Ledger.find({ company: companyId })
      .populate('group', 'name nature classification isSystem code')
      .sort({ isSystem: -1, name: 1 })
      .lean(),
  ]);

  // 6. Enrich ledgers with opening, movement, closing, and debit/credit balances
  const enrichedLedgers = [];
  let grandTotalDebit = 0;
  let grandTotalCredit = 0;

  const yearStart = getCarryForwardStart(company, from);
  const carried =
    yearStart && rawLedgers.some(isProfitLossLedger)
      ? await getCarriedForwardResult(companyId, yearStart, branchFilter)
      : null;

  for (const ledger of rawLedgers) {
    const ledgerIdStr = ledger._id.toString();
    const preMov = preMovementsMap.get(ledgerIdStr) || { totalDebit: 0, totalCredit: 0 };
    const curMov = periodMovementsMap.get(ledgerIdStr) || { totalDebit: 0, totalCredit: 0 };

    // Calculate opening balance as of period start
    const masterOpening = getLedgerOpeningForScope(ledger, branchFilter);
    let openingSigned = masterOpening.signed + preMov.totalDebit - preMov.totalCredit;
    if (carried) {
      if (isProfitLossLedger(ledger)) openingSigned += carried.total;
      else openingSigned -= carried.byLedger.get(ledgerIdStr) || 0;
    }
    const periodOpening = calculateClosingBalance(0, masterOpening.type, Math.max(openingSigned, 0), Math.max(-openingSigned, 0));

    // Calculate closing balance as of period end
    const closing = calculateClosingBalance(
      periodOpening.closingBalance,
      periodOpening.closingBalanceType,
      curMov.totalDebit,
      curMov.totalCredit
    );

    // Trial Balance Debit vs Credit Column classification
    let debitBalance = 0;
    let creditBalance = 0;

    if (closing.closingBalanceType === 'Dr' && closing.closingBalance > 0) {
      debitBalance = closing.closingBalance;
    } else if (closing.closingBalanceType === 'Cr' && closing.closingBalance > 0) {
      creditBalance = closing.closingBalance;
    }

    grandTotalDebit += debitBalance;
    grandTotalCredit += creditBalance;

    enrichedLedgers.push({
      _id: ledger._id,
      name: ledger.name,
      alias: ledger.alias || '',
      code: ledger.code || '',
      group: ledger.group,
      groupId: ledger.group?._id ? ledger.group._id.toString() : (ledger.group ? ledger.group.toString() : 'unassigned'),
      groupName: ledger.group?.name || 'Primary / Unassigned',
      groupNature: ledger.group?.nature || 'Assets',
      isSystem: Boolean(ledger.isSystem),
      isActive: ledger.isActive !== false,
      openingBalance: periodOpening.closingBalance,
      openingBalanceType: periodOpening.closingBalanceType,
      periodDebit: curMov.totalDebit,
      periodCredit: curMov.totalCredit,
      closingBalance: closing.closingBalance,
      closingBalanceType: closing.closingBalanceType,
      closingSignedBalance: closing.closingSignedBalance,
      debitBalance,
      creditBalance,
    });
  }

  // Round grand totals
  grandTotalDebit = Math.round(grandTotalDebit * 100) / 100;
  grandTotalCredit = Math.round(grandTotalCredit * 100) / 100;
  const difference = Math.round((grandTotalDebit - grandTotalCredit) * 100) / 100;
  const isBalanced = Math.abs(difference) < 0.005;

  // 7. Group ledgers by group ID
  const ledgersByGroup = new Map();
  for (const l of enrichedLedgers) {
    const gKey = l.groupId;
    if (!ledgersByGroup.has(gKey)) {
      ledgersByGroup.set(gKey, []);
    }
    ledgersByGroup.get(gKey).push(l);
  }

  // 8. Build hierarchical tree of groups with child groups and direct ledgers
  const groupMap = new Map();
  const rootGroups = [];

  for (const g of groups) {
    const gIdStr = g._id.toString();
    const directLedgers = ledgersByGroup.get(gIdStr) || [];

    const directDebit = Math.round(
      directLedgers.reduce((sum, l) => sum + l.debitBalance, 0) * 100
    ) / 100;

    const directCredit = Math.round(
      directLedgers.reduce((sum, l) => sum + l.creditBalance, 0) * 100
    ) / 100;

    groupMap.set(gIdStr, {
      _id: g._id,
      name: g.name,
      alias: g.alias || '',
      code: g.code || '',
      nature: g.nature,
      parent: g.parent,
      parentId: g.parent?._id ? g.parent._id.toString() : (g.parent ? g.parent.toString() : null),
      affectsGrossProfit: Boolean(g.affectsGrossProfit),
      isSubLedger: Boolean(g.isSubLedger),
      isSystem: Boolean(g.isSystem),
      level: 0,
      subgroups: [],
      ledgers: directLedgers,
      directLedgersCount: directLedgers.length,
      totalLedgersCount: directLedgers.length,
      directDebit,
      directCredit,
      debitBalance: directDebit,
      creditBalance: directCredit,
    });
  }

  // Link child groups to parents
  for (const g of groups) {
    const gIdStr = g._id.toString();
    const node = groupMap.get(gIdStr);
    const parentId = node.parentId;

    if (parentId && groupMap.has(parentId)) {
      const parentNode = groupMap.get(parentId);
      parentNode.subgroups.push(node);
    } else {
      rootGroups.push(node);
    }
  }

  // Handle any ledgers without a group or whose group was deleted
  const unassignedLedgers = ledgersByGroup.get('unassigned') || [];
  if (unassignedLedgers.length > 0) {
    const unassignedDebit = Math.round(
      unassignedLedgers.reduce((sum, l) => sum + l.debitBalance, 0) * 100
    ) / 100;
    const unassignedCredit = Math.round(
      unassignedLedgers.reduce((sum, l) => sum + l.creditBalance, 0) * 100
    ) / 100;

    rootGroups.push({
      _id: 'unassigned',
      name: 'Unclassified / Direct Accounts',
      nature: 'Assets',
      level: 0,
      subgroups: [],
      ledgers: unassignedLedgers,
      directLedgersCount: unassignedLedgers.length,
      totalLedgersCount: unassignedLedgers.length,
      directDebit: unassignedDebit,
      directCredit: unassignedCredit,
      debitBalance: unassignedDebit,
      creditBalance: unassignedCredit,
    });
  }

  // 9. Bottom-up recursive rollup of totals and levels
  function rollupGroup(node, currentLevel = 0) {
    node.level = currentLevel;
    let subDebit = 0;
    let subCredit = 0;
    let subCount = 0;

    for (const child of node.subgroups) {
      rollupGroup(child, currentLevel + 1);
      subDebit += child.debitBalance;
      subCredit += child.creditBalance;
      subCount += child.totalLedgersCount;
    }

    node.totalLedgersCount = node.directLedgersCount + subCount;
    node.debitBalance = Math.round((node.directDebit + subDebit) * 100) / 100;
    node.creditBalance = Math.round((node.directCredit + subCredit) * 100) / 100;
  }

  for (const root of rootGroups) {
    rollupGroup(root, 0);
  }

  // Sort root groups by nature or name (Assets, Liabilities, Income, Expenses)
  const natureOrder = { Assets: 1, Liabilities: 2, Income: 3, Expenses: 4 };
  rootGroups.sort((a, b) => {
    const ordA = natureOrder[a.nature] || 99;
    const ordB = natureOrder[b.nature] || 99;
    if (ordA !== ordB) return ordA - ordB;
    return a.name.localeCompare(b.name);
  });

  // Display period formatting
  let displayPeriod = 'All Dates';
  if (from && to) {
    displayPeriod = `${from.toISOString().split('T')[0]} to ${to.toISOString().split('T')[0]}`;
  } else if (from) {
    displayPeriod = `From ${from.toISOString().split('T')[0]}`;
  } else if (to) {
    displayPeriod = `Up to ${to.toISOString().split('T')[0]}`;
  }

  return {
    company: {
      _id: company._id,
      name: company.name,
      mailingName: company.mailingName || company.name,
      financialYearFrom: company.financialYearFrom,
      booksBeginningFrom: company.booksBeginningFrom,
      currencySymbol: company.currencySymbol || '₹',
      currencyCode: company.currencyCode || 'INR',
    },
    period: {
      fromDate: effectiveFrom || null,
      toDate: effectiveTo || null,
      displayPeriod,
    },
    summary: {
      totalDebit: grandTotalDebit,
      totalCredit: grandTotalCredit,
      difference,
      isBalanced,
      totalLedgersCount: enrichedLedgers.length,
      activeLedgersCount: enrichedLedgers.filter((l) => l.debitBalance > 0 || l.creditBalance > 0).length,
    },
    hierarchy: rootGroups,
    flatLedgers: enrichedLedgers,
  };
}

export default {
  getTrialBalance,
};

