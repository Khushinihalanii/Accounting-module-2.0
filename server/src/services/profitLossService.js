import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import { parseDateBounds } from './dayBookService.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from './ledgerService.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';

/**
 * Generate a complete, hierarchical Profit & Loss Account (P&L) Report.
 *
 * Accounting Rules:
 * 1. Strictly nominal accounts only: Groups and Ledgers with nature === 'Income' or 'Expenses'.
 *    Assets, Liabilities, and Capital accounts are strictly excluded.
 * 2. Only vouchers where status === 'posted' are included (Draft and Cancelled are strictly excluded).
 * 3. Income has a normal Credit balance:
 *    Net Income = (Credit Entries - Debit Entries) + (Opening Cr - Opening Dr if applicable).
 * 4. Expenses have a normal Debit balance:
 *    Net Expense = (Debit Entries - Credit Entries) + (Opening Dr - Opening Cr if applicable).
 * 5. Period filtering:
 *    - If `fromDate` and `toDate` are specified, movements are accumulated within that period.
 *    - If `fromDate` is at or before company booksBeginningFrom (or not specified), ledger master
 *      opening balance is included in the period total.
 * 6. Gross Profit / Gross Loss:
 *    - Direct Income (Trading Incomes, Sales Accounts, affectsGrossProfit: true)
 *    - Direct Expenses (Trading Expenses, Purchase Accounts, affectsGrossProfit: true)
 *    - Gross Profit = Total Direct Income - Total Direct Expenses.
 * 7. Net Profit / Net Loss:
 *    - Total Income = Direct Income + Indirect Income
 *    - Total Expenses = Direct Expenses + Indirect Expenses
 *    - Net Profit = Total Income - Total Expenses = Gross Profit + Indirect Income - Indirect Expenses.
 *    - Not artificially forced or adjusted.
 * 8. Hierarchical group rollups without double counting.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - { fromDate, toDate, date }
 * @returns {Promise<object>}
 */
export async function getProfitLoss(companyId, query = {}) {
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

  // Determine if master opening balance should be included:
  // If no `from` date, or if `from` is on or before company booksBeginningFrom, include opening balance.
  let includeOpening = true;
  if (from && company.booksBeginningFrom) {
    const booksBeginning = new Date(company.booksBeginningFrom);
    booksBeginning.setHours(0, 0, 0, 0);
    if (from.getTime() > booksBeginning.getTime()) {
      includeOpening = false;
    }
  }

  // 3. Load all Accounting Groups for this company with nature Income or Expenses
  const pnlGroups = await AccountingGroup.find({
    company: companyId,
    nature: { $in: ['Income', 'Expenses'] },
  })
    .populate('parent', 'name nature affectsGrossProfit isSystem code')
    .sort({ isSystem: -1, name: 1 })
    .lean();

  const groupIds = pnlGroups.map((g) => g._id);

  // 4. Load all Ledgers belonging to Income or Expenses groups
  const rawLedgers = await Ledger.find({
    company: companyId,
    group: { $in: groupIds },
  })
    .populate('group', 'name nature affectsGrossProfit classification isSystem code')
    .sort({ isSystem: -1, name: 1 })
    .lean();

  const ledgerIds = rawLedgers.map((l) => l._id);

  // 5. Aggregate posted voucher movements for these ledgers in the period
  const matchFilter = {
    company: companyObjectId,
    status: 'posted',
    'entries.ledger': { $in: ledgerIds },
  };

  const branchFilter = await resolveReportBranchFilter(companyId, query);
  if (branchFilter.isFiltered) {
    matchFilter.branch = { $in: branchFilter.branchIds };
  }

  if (from || to) {
    matchFilter.date = {};
    if (from) matchFilter.date.$gte = from;
    if (to) matchFilter.date.$lte = to;
  }

  const aggregateResults = await Voucher.aggregate([
    { $match: matchFilter },
    { $unwind: '$entries' },
    {
      $match: {
        'entries.ledger': { $in: ledgerIds },
      },
    },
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

  const movementMap = new Map();
  for (const row of aggregateResults) {
    if (row._id) {
      movementMap.set(row._id.toString(), {
        totalDebit: Math.round((row.totalDebit || 0) * 100) / 100,
        totalCredit: Math.round((row.totalCredit || 0) * 100) / 100,
      });
    }
  }

  // 6. Calculate net amounts for each ledger
  const enrichedLedgers = [];
  const ledgersByGroup = new Map();

  for (const ledger of rawLedgers) {
    const lIdStr = ledger._id.toString();
    const mov = movementMap.get(lIdStr) || { totalDebit: 0, totalCredit: 0 };
    const group = ledger.group || {};
    const nature = group.nature || 'Expenses';
    const affectsGrossProfit = Boolean(group.affectsGrossProfit);

    const openAmt = getLedgerOpeningForScope(ledger, branchFilter).amount;
    const openType = ledger.openingBalanceType || (nature === 'Income' ? 'Cr' : 'Dr');

    let netAmount = 0;
    if (nature === 'Income') {
      // Income normal is Credit: (Cr - Dr)
      const openSigned = includeOpening ? (openType === 'Cr' ? openAmt : -openAmt) : 0;
      netAmount = openSigned + mov.totalCredit - mov.totalDebit;
    } else {
      // Expenses normal is Debit: (Dr - Cr)
      const openSigned = includeOpening ? (openType === 'Dr' ? openAmt : -openAmt) : 0;
      netAmount = openSigned + mov.totalDebit - mov.totalCredit;
    }

    netAmount = Math.round(netAmount * 100) / 100;

    const enriched = {
      _id: ledger._id,
      name: ledger.name,
      alias: ledger.alias || '',
      code: ledger.code || '',
      group: ledger.group,
      groupId: group._id ? group._id.toString() : 'unassigned',
      groupName: group.name || 'Unassigned',
      nature,
      affectsGrossProfit,
      openingBalance: includeOpening ? openAmt : 0,
      openingBalanceType: openType,
      periodDebit: mov.totalDebit,
      periodCredit: mov.totalCredit,
      netAmount,
      isSystem: Boolean(ledger.isSystem),
      isActive: ledger.isActive !== false,
    };

    enrichedLedgers.push(enriched);

    const gKey = enriched.groupId;
    if (!ledgersByGroup.has(gKey)) {
      ledgersByGroup.set(gKey, []);
    }
    ledgersByGroup.get(gKey).push(enriched);
  }

  // 7. Build hierarchical group tree for Income and Expenses
  const groupMap = new Map();
  const rootIncomeGroups = [];
  const rootExpenseGroups = [];

  for (const g of pnlGroups) {
    const gIdStr = g._id.toString();
    const directLedgers = ledgersByGroup.get(gIdStr) || [];
    const directTotal = Math.round(
      directLedgers.reduce((sum, l) => sum + l.netAmount, 0) * 100
    ) / 100;

    groupMap.set(gIdStr, {
      _id: g._id,
      name: g.name,
      alias: g.alias || '',
      code: g.code || '',
      nature: g.nature,
      affectsGrossProfit: Boolean(g.affectsGrossProfit),
      parent: g.parent,
      parentId: g.parent?._id ? g.parent._id.toString() : (g.parent ? g.parent.toString() : null),
      isSystem: Boolean(g.isSystem),
      level: 0,
      subgroups: [],
      ledgers: directLedgers,
      directLedgersCount: directLedgers.length,
      totalLedgersCount: directLedgers.length,
      directTotal,
      totalAmount: directTotal,
    });
  }

  // Link children to parents
  for (const g of pnlGroups) {
    const gIdStr = g._id.toString();
    const node = groupMap.get(gIdStr);
    const parentId = node.parentId;

    if (parentId && groupMap.has(parentId)) {
      const parentNode = groupMap.get(parentId);
      parentNode.subgroups.push(node);
    } else {
      if (node.nature === 'Income') {
        rootIncomeGroups.push(node);
      } else {
        rootExpenseGroups.push(node);
      }
    }
  }

  // Recursive bottom-up rollup
  function rollupGroup(node, currentLevel = 0) {
    node.level = currentLevel;
    let subTotal = 0;
    let subCount = 0;

    for (const child of node.subgroups) {
      rollupGroup(child, currentLevel + 1);
      subTotal += child.totalAmount;
      subCount += child.totalLedgersCount;
    }

    node.totalLedgersCount = node.directLedgersCount + subCount;
    node.totalAmount = Math.round((node.directTotal + subTotal) * 100) / 100;
  }

  for (const root of rootIncomeGroups) {
    rollupGroup(root, 0);
  }
  for (const root of rootExpenseGroups) {
    rollupGroup(root, 0);
  }

  // Sort groups: Direct first, then by name
  const sortGroups = (list) => {
    list.sort((a, b) => {
      if (a.affectsGrossProfit && !b.affectsGrossProfit) return -1;
      if (!a.affectsGrossProfit && b.affectsGrossProfit) return 1;
      return a.name.localeCompare(b.name);
    });
  };

  sortGroups(rootIncomeGroups);
  sortGroups(rootExpenseGroups);

  // 8. Calculate Financial Summary Totals
  // Direct vs Indirect Income
  const directIncomeGroups = rootIncomeGroups.filter((g) => g.affectsGrossProfit);
  const indirectIncomeGroups = rootIncomeGroups.filter((g) => !g.affectsGrossProfit);

  const totalDirectIncome = Math.round(
    directIncomeGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  const totalIndirectIncome = Math.round(
    indirectIncomeGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  const totalIncome = Math.round((totalDirectIncome + totalIndirectIncome) * 100) / 100;

  // Direct vs Indirect Expenses
  const directExpenseGroups = rootExpenseGroups.filter((g) => g.affectsGrossProfit);
  const indirectExpenseGroups = rootExpenseGroups.filter((g) => !g.affectsGrossProfit);

  const totalDirectExpenses = Math.round(
    directExpenseGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  const totalIndirectExpenses = Math.round(
    indirectExpenseGroups.reduce((acc, g) => acc + g.totalAmount, 0) * 100
  ) / 100;

  const totalExpenses = Math.round((totalDirectExpenses + totalIndirectExpenses) * 100) / 100;

  // Gross Profit / Gross Loss
  const rawGrossProfit = Math.round((totalDirectIncome - totalDirectExpenses) * 100) / 100;
  const isGrossProfit = rawGrossProfit >= 0;
  const grossProfit = isGrossProfit ? rawGrossProfit : 0;
  const grossLoss = !isGrossProfit ? Math.abs(rawGrossProfit) : 0;

  // Net Profit / Net Loss
  const rawNetProfit = Math.round((totalIncome - totalExpenses) * 100) / 100;
  const isNetProfit = rawNetProfit >= 0;
  const netProfit = isNetProfit ? rawNetProfit : 0;
  const netLoss = !isNetProfit ? Math.abs(rawNetProfit) : 0;

  // Margin percentages
  const grossMarginPercent = totalIncome > 0
    ? Math.round((rawGrossProfit / totalIncome) * 10000) / 100
    : 0;
  const netMarginPercent = totalIncome > 0
    ? Math.round((rawNetProfit / totalIncome) * 10000) / 100
    : 0;

  // Period label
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
      totalDirectIncome,
      totalDirectExpenses,
      grossProfit,
      grossLoss,
      isGrossProfit,
      rawGrossProfit,
      totalIndirectIncome,
      totalIndirectExpenses,
      totalIncome,
      totalExpenses,
      netProfit,
      netLoss,
      isNetProfit,
      rawNetProfit,
      grossMarginPercent,
      netMarginPercent,
    },
    tradingAccount: {
      directIncome: {
        groups: directIncomeGroups,
        total: totalDirectIncome,
      },
      directExpenses: {
        groups: directExpenseGroups,
        total: totalDirectExpenses,
      },
      grossProfit,
      grossLoss,
      isGrossProfit,
    },
    profitLossAccount: {
      grossProfitBroughtForward: grossProfit,
      grossLossBroughtForward: grossLoss,
      indirectIncome: {
        groups: indirectIncomeGroups,
        total: totalIndirectIncome,
      },
      indirectExpenses: {
        groups: indirectExpenseGroups,
        total: totalIndirectExpenses,
      },
      netProfit,
      netLoss,
      isNetProfit,
    },
    incomeHierarchy: rootIncomeGroups,
    expenseHierarchy: rootExpenseGroups,
    flatLedgers: enrichedLedgers,
  };
}

export default {
  getProfitLoss,
};

