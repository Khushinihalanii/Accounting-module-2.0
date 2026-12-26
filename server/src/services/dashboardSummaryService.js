import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import { getProfitLoss } from './profitLossService.js';
import { calculateClosingBalance } from './ledgerService.js';
import { getOutstandingReport } from './outstandingService.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import { parseDateBounds } from './dayBookService.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from './ledgerService.js';

/**
 * Determine period date boundaries based on fiscal year and period selection
 */
export function resolvePeriodDates(company, period = 'this_fy', customFrom = null, customTo = null) {
  const now = new Date();
  
  // Fiscal year start month (0-indexed: 3 = April in India)
  let fyMonth = 3;
  let fyDay = 1;
  if (company?.financialYearFrom) {
    const fyDate = new Date(company.financialYearFrom);
    if (!isNaN(fyDate.getTime())) {
      fyMonth = fyDate.getMonth();
      fyDay = fyDate.getDate();
    }
  }

  // Calculate start of current financial year
  let fyYear = now.getFullYear();
  let fyStart = new Date(fyYear, fyMonth, fyDay, 0, 0, 0, 0);
  if (now < fyStart) {
    fyYear -= 1;
    fyStart = new Date(fyYear, fyMonth, fyDay, 0, 0, 0, 0);
  }
  const fyEnd = new Date(fyYear + 1, fyMonth, fyDay, 23, 59, 59, 999);
  fyEnd.setDate(fyEnd.getDate() - 1);

  let fromDate = null;
  let toDate = null;
  let prevFromDate = null;
  let prevToDate = null;
  let periodLabel = '';
  let prevPeriodLabel = '';

  switch (period) {
    case 'this_month': {
      fromDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      toDate = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      
      prevFromDate = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      prevToDate = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

      periodLabel = fromDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      prevPeriodLabel = prevFromDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      break;
    }

    case 'this_quarter': {
      // Quarter calculation relative to FY start
      const monthDiff = (now.getMonth() - fyMonth + 12) % 12;
      const quarterIndex = Math.floor(monthDiff / 3); // 0 = Q1, 1 = Q2, 2 = Q3, 3 = Q4
      const qStartMonth = (fyMonth + quarterIndex * 3) % 12;
      const qStartYear = fyYear + Math.floor((fyMonth + quarterIndex * 3) / 12);

      fromDate = new Date(qStartYear, qStartMonth, 1, 0, 0, 0, 0);
      toDate = new Date(qStartYear, qStartMonth + 3, 0, 23, 59, 59, 999);

      // Previous quarter
      const prevQStartMonth = (fyMonth + (quarterIndex - 1) * 3 + 12) % 12;
      const prevQStartYear = fyYear + Math.floor((fyMonth + (quarterIndex - 1) * 3) / 12);
      prevFromDate = new Date(prevQStartYear, prevQStartMonth, 1, 0, 0, 0, 0);
      prevToDate = new Date(prevQStartYear, prevQStartMonth + 3, 0, 23, 59, 59, 999);

      periodLabel = `Q${quarterIndex + 1} (${fromDate.toLocaleDateString('en-IN', { month: 'short' })} – ${toDate.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })})`;
      prevPeriodLabel = `Q${quarterIndex === 0 ? 4 : quarterIndex} Prior`;
      break;
    }

    case 'custom': {
      if (customFrom) {
        fromDate = new Date(customFrom);
        fromDate.setHours(0, 0, 0, 0);
      }
      if (customTo) {
        toDate = new Date(customTo);
        toDate.setHours(23, 59, 59, 999);
      }

      if (fromDate && toDate) {
        const spanMs = toDate.getTime() - fromDate.getTime();
        prevToDate = new Date(fromDate.getTime() - 1);
        prevFromDate = new Date(prevToDate.getTime() - spanMs);
        periodLabel = `${fromDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} – ${toDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
        prevPeriodLabel = 'Preceding Period';
      } else {
        periodLabel = 'Custom Range';
        prevPeriodLabel = 'Preceding Period';
      }
      break;
    }

    case 'this_fy':
    default: {
      fromDate = fyStart;
      toDate = fyEnd;

      prevFromDate = new Date(fyYear - 1, fyMonth, fyDay, 0, 0, 0, 0);
      prevToDate = new Date(fyYear, fyMonth, fyDay, 23, 59, 59, 999);
      prevToDate.setDate(prevToDate.getDate() - 1);

      periodLabel = `FY ${fyYear}–${(fyYear + 1).toString().slice(-2)}`;
      prevPeriodLabel = `FY ${fyYear - 1}–${fyYear.toString().slice(-2)}`;
      break;
    }
  }

  return {
    period,
    fromDate,
    toDate,
    prevFromDate,
    prevToDate,
    periodLabel,
    prevPeriodLabel,
    fyStart,
    fyEnd,
  };
}

/**
 * Fetch consolidated, live, accurate dashboard statistics for a company
 */
export async function getDashboardSummary(companyId, query = {}) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  // Ensure default groups and ledgers are initialized
  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyPredefinedLedgers(companyId);

  const companyObjectId = new mongoose.Types.ObjectId(companyId);

  // 1. Fetch company master
  const company = await Company.findById(companyId)
    .select('name mailingName financialYearFrom booksBeginningFrom currencySymbol currencyCode')
    .lean();

  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // 2. Resolve date boundaries and branch filter
  const { period = 'this_fy', fromDate: qFrom, toDate: qTo } = query;
  if (period === 'custom') parseDateBounds(qFrom, qTo); // refuses invalid or reversed dates
  const dateConfig = resolvePeriodDates(company, period, qFrom, qTo);
  const branchFilter = await resolveReportBranchFilter(companyId, query);
  const sharedBranchFilterParams = {
    branchId: query.branchId,
    branch: query.branch,
    branchGroupId: query.branchGroupId,
    branchGroup: query.branchGroup,
    branchGroupIds: query.branchGroupIds,
    _authBranchScope: query._authBranchScope || null,
  };

  const fromDateStr = dateConfig.fromDate ? dateConfig.fromDate.toISOString().split('T')[0] : null;
  const toDateStr = dateConfig.toDate ? dateConfig.toDate.toISOString().split('T')[0] : null;
  const prevFromDateStr = dateConfig.prevFromDate ? dateConfig.prevFromDate.toISOString().split('T')[0] : null;
  const prevToDateStr = dateConfig.prevToDate ? dateConfig.prevToDate.toISOString().split('T')[0] : null;

  // 3. Profit & Loss calculations (current & previous period)
  const [currentPnl, prevPnl] = await Promise.all([
    getProfitLoss(companyId, { fromDate: fromDateStr, toDate: toDateStr, ...sharedBranchFilterParams }).catch(() => null),
    prevFromDateStr && prevToDateStr
      ? getProfitLoss(companyId, { fromDate: prevFromDateStr, toDate: prevToDateStr, ...sharedBranchFilterParams }).catch(() => null)
      : Promise.resolve(null),
  ]);

  const totalRevenue = currentPnl?.summary?.totalIncome || 0;
  const totalExpenses = currentPnl?.summary?.totalExpenses || 0;
  const rawNetProfit = currentPnl?.summary?.rawNetProfit || 0;
  const isNetProfit = rawNetProfit >= 0;
  const netProfit = isNetProfit ? rawNetProfit : 0;
  const netLoss = !isNetProfit ? Math.abs(rawNetProfit) : 0;
  const netMarginPercent = currentPnl?.summary?.netMarginPercent || 0;

  // Previous period comparison metrics
  const prevRevenue = prevPnl?.summary?.totalIncome || 0;
  const prevExpenses = prevPnl?.summary?.totalExpenses || 0;
  const prevRawNetProfit = prevPnl?.summary?.rawNetProfit || 0;

  const revenueGrowth = prevRevenue > 0
    ? Math.round(((totalRevenue - prevRevenue) / prevRevenue) * 1000) / 10
    : null;
  const expenseGrowth = prevExpenses > 0
    ? Math.round(((totalExpenses - prevExpenses) / prevExpenses) * 1000) / 10
    : null;
  const netProfitGrowth = prevRawNetProfit !== 0
    ? Math.round(((rawNetProfit - prevRawNetProfit) / Math.abs(prevRawNetProfit)) * 1000) / 10
    : null;

  // 4. Cash & Bank Balance Calculation
  // Find all cash-in-hand and bank account ledgers
  const cashBankGroups = await AccountingGroup.find({
    company: companyObjectId,
    name: { $in: [/cash/i, /bank accounts/i, /bank od/i] },
  }).select('_id name nature').lean();

  const cashBankGroupIds = cashBankGroups.map((g) => g._id);

  const cashBankLedgers = await Ledger.find({
    company: companyObjectId,
    $or: [
      { accountType: { $in: ['Cash', 'Bank'] } },
      { group: { $in: cashBankGroupIds } },
    ],
  })
    .populate('group', 'name nature')
    .lean();

  let totalCash = 0;
  let totalBank = 0;
  const cashLedgersSummary = [];
  const bankLedgersSummary = [];

  for (const l of cashBankLedgers) {
    const matchFilter = {
      company: companyObjectId,
      status: 'posted',
      'entries.ledger': l._id,
    };
    if (branchFilter.isFiltered) {
      matchFilter.branch = { $in: branchFilter.branchIds };
    }
    if (dateConfig.toDate) {
      matchFilter.date = { $lte: dateConfig.toDate };
    }

    const movements = await Voucher.aggregate([
      { $match: matchFilter },
      { $unwind: '$entries' },
      { $match: { 'entries.ledger': l._id } },
      {
        $group: {
          _id: null,
          totalDr: { $sum: { $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', 0] } },
          totalCr: { $sum: { $cond: [{ $eq: ['$entries.type', 'Cr'] }, '$entries.amount', 0] } },
        },
      },
    ]);

    const mov = movements[0] || { totalDr: 0, totalCr: 0 };
    const { closingBalance, closingBalanceType, closingSignedBalance } = calculateClosingBalance(
      getLedgerOpeningForScope(l, branchFilter).amount,
      l.openingBalanceType,
      mov.totalDr,
      mov.totalCr
    );

    const isCash = l.accountType === 'Cash' || l.group?.name?.toLowerCase().includes('cash');
    const ledgerItem = {
      id: l._id,
      name: l.name,
      code: l.code,
      accountType: l.accountType,
      groupName: l.group?.name || '',
      closingBalance,
      closingBalanceType,
      closingSignedBalance,
    };

    if (isCash) {
      totalCash += closingSignedBalance;
      cashLedgersSummary.push(ledgerItem);
    } else {
      totalBank += closingSignedBalance;
      bankLedgersSummary.push(ledgerItem);
    }
  }

  const combinedCashBankSigned = Math.round((totalCash + totalBank) * 100) / 100;
  const combinedCashBankBalance = Math.abs(combinedCashBankSigned);
  const combinedBalanceType = combinedCashBankSigned >= 0 ? 'Dr' : 'Cr';
  const isOverdrawn = combinedCashBankSigned < 0;

  // 5. Receivables & Payables Summary (using posted bill settlements)
  let receivablesSummary = { total: 0, overdue: 0, current: 0 };
  let payablesSummary = { total: 0, overdue: 0, current: 0 };

  try {
    const [recReport, payReport] = await Promise.all([
      getOutstandingReport(companyId, {
        type: 'receivable',
        asOfDate: dateConfig.toDate ? dateConfig.toDate.toISOString() : undefined,
        ...sharedBranchFilterParams,
      }).catch(() => null),
      getOutstandingReport(companyId, {
        type: 'payable',
        asOfDate: dateConfig.toDate ? dateConfig.toDate.toISOString() : undefined,
        ...sharedBranchFilterParams,
      }).catch(() => null),
    ]);

    if (recReport) {
      const tot = recReport.summary?.totalOutstanding ?? recReport.grandTotalOutstanding ?? 0;
      const od = recReport.summary?.overdueAmount ?? recReport.grandTotalOverdue ?? 0;
      const cur = recReport.summary?.notDueAmount ?? recReport.grandTotalNotDue ?? 0;
      const cnt = recReport.summary?.totalPartiesCount ?? recReport.partySummaries?.length ?? 0;
      receivablesSummary = {
        total: Math.max(0, Math.round(tot * 100) / 100),
        totalAmount: Math.max(0, Math.round(tot * 100) / 100),
        overdue: Math.max(0, Math.round(od * 100) / 100),
        overdueAmount: Math.max(0, Math.round(od * 100) / 100),
        current: Math.max(0, Math.round(cur * 100) / 100),
        count: cnt,
      };
    }

    if (payReport) {
      const tot = payReport.summary?.totalOutstanding ?? payReport.grandTotalOutstanding ?? 0;
      const od = payReport.summary?.overdueAmount ?? payReport.grandTotalOverdue ?? 0;
      const cur = payReport.summary?.notDueAmount ?? payReport.grandTotalNotDue ?? 0;
      const cnt = payReport.summary?.totalPartiesCount ?? payReport.partySummaries?.length ?? 0;
      payablesSummary = {
        total: Math.max(0, Math.round(tot * 100) / 100),
        totalAmount: Math.max(0, Math.round(tot * 100) / 100),
        overdue: Math.max(0, Math.round(od * 100) / 100),
        overdueAmount: Math.max(0, Math.round(od * 100) / 100),
        current: Math.max(0, Math.round(cur * 100) / 100),
        count: cnt,
      };
    }
  } catch (err) {
    console.warn('[Dashboard] Could not calculate outstanding report:', err.message);
  }

  // 6. Monthly Trend Chart Buckets (Income, Expenses, Net Profit/Loss)
  // Determine chart range: if this_fy, all 12 FY months; else 6-12 months around period
  const chartStart = dateConfig.fromDate || dateConfig.fyStart;
  const chartEnd = dateConfig.toDate || dateConfig.fyEnd;

  // Generate month buckets
  const monthBuckets = [];
  const curr = new Date(chartStart.getFullYear(), chartStart.getMonth(), 1);
  const limitDate = new Date(chartEnd.getFullYear(), chartEnd.getMonth() + 1, 0);

  // Safeguard: cap at max 12 months for chart display
  let count = 0;
  while (curr <= limitDate && count < 12) {
    const year = curr.getFullYear();
    const month = curr.getMonth();
    const monthStart = new Date(year, month, 1, 0, 0, 0, 0);
    const monthEnd = new Date(year, month + 1, 0, 23, 59, 59, 999);
    const label = monthStart.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    const fullLabel = monthStart.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    const key = `${year}-${String(month + 1).padStart(2, '0')}`;

    monthBuckets.push({
      key,
      label,
      fullLabel,
      monthStart,
      monthEnd,
      income: 0,
      expenses: 0,
      net: 0,
    });

    curr.setMonth(curr.getMonth() + 1);
    count++;
  }

  if (monthBuckets.length > 0) {
    const overallChartStart = monthBuckets[0].monthStart;
    const overallChartEnd = monthBuckets[monthBuckets.length - 1].monthEnd;

    // Fast aggregation for nominal accounts
    const monthlyMatch = {
      company: companyObjectId,
      status: 'posted',
      date: { $gte: overallChartStart, $lte: overallChartEnd },
    };
    if (branchFilter.isFiltered) {
      monthlyMatch.branch = { $in: branchFilter.branchIds };
    }
    const monthlyMovements = await Voucher.aggregate([
      {
        $match: monthlyMatch,
      },
      { $unwind: '$entries' },
      {
        $lookup: {
          from: 'ledgers',
          localField: 'entries.ledger',
          foreignField: '_id',
          as: 'ledgerDoc',
        },
      },
      { $unwind: '$ledgerDoc' },
      {
        $lookup: {
          from: 'accountinggroups',
          localField: 'ledgerDoc.group',
          foreignField: '_id',
          as: 'groupDoc',
        },
      },
      { $unwind: '$groupDoc' },
      {
        $match: {
          'groupDoc.nature': { $in: ['Income', 'Expenses'] },
        },
      },
      {
        $group: {
          _id: {
            year: { $year: '$date' },
            month: { $month: '$date' },
            nature: '$groupDoc.nature',
            type: '$entries.type',
          },
          totalAmount: { $sum: '$entries.amount' },
        },
      },
    ]);

    // Populate monthly buckets
    for (const mov of monthlyMovements) {
      const { year, month, nature, type } = mov._id;
      const key = `${year}-${String(month).padStart(2, '0')}`;
      const bucket = monthBuckets.find((b) => b.key === key);
      if (bucket) {
        if (nature === 'Income') {
          // Income increases on Credit, decreases on Debit
          bucket.income += (type === 'Cr' ? mov.totalAmount : -mov.totalAmount);
        } else if (nature === 'Expenses') {
          // Expenses increase on Debit, decrease on Credit
          bucket.expenses += (type === 'Dr' ? mov.totalAmount : -mov.totalAmount);
        }
      }
    }

    // Calculate net for each bucket
    monthBuckets.forEach((b) => {
      b.income = Math.max(0, Math.round(b.income * 100) / 100);
      b.expenses = Math.max(0, Math.round(b.expenses * 100) / 100);
      b.net = Math.round((b.income - b.expenses) * 100) / 100;
    });
  }

  // 7. Recent 5 Posted Vouchers
  const recentVouchersDocs = await Voucher.find({
    company: companyObjectId,
    status: 'posted',
    ...(branchFilter.isFiltered ? { branch: { $in: branchFilter.branchIds } } : {}),
  })
    .sort({ date: -1, createdAt: -1 })
    .limit(5)
    .populate('voucherType', 'name category nature')
    .populate('entries.ledger', 'name accountType code group')
    .lean();

  const recentTransactions = recentVouchersDocs.map((v) => {
    // Find opposing party ledger (or first significant ledger entry)
    let partyName = 'General Entry';
    if (v.entries && v.entries.length > 0) {
      const primaryEntry = v.entries.find((e) => e.ledger?.accountType !== 'Bank' && e.ledger?.accountType !== 'Cash')
        || v.entries[0];
      if (primaryEntry?.ledger?.name) {
        partyName = primaryEntry.ledger.name;
      }
    }

    return {
      id: v._id,
      voucherNumber: v.voucherNumber,
      date: v.date,
      voucherType: v.voucherType?.name || 'Voucher',
      voucherCategory: v.voucherType?.category || 'General',
      party: partyName,
      amount:
        v.totalDebit ||
        v.totalCredit ||
        (v.entries ? v.entries.filter((e) => e.type === 'Dr').reduce((s, e) => s + (e.amount || 0), 0) : 0) ||
        0,
      status: v.status,
      narration: v.narration || '',
    };
  });

  return {
    company: {
      id: company._id,
      name: company.name,
      currencySymbol: company.currencySymbol || '₹',
      currencyCode: company.currencyCode || 'INR',
      financialYearFrom: company.financialYearFrom,
    },
    period: {
      selected: period,
      label: dateConfig.periodLabel,
      fromDate: fromDateStr,
      toDate: toDateStr,
      prevLabel: dateConfig.prevPeriodLabel,
    },
    kpi: {
      totalRevenue: Math.round(totalRevenue * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      netProfitLoss: Math.round(rawNetProfit * 100) / 100,
      netProfit,
      netLoss,
      isNetProfit,
      netMarginPercent,
      cashAndBankBalance: combinedCashBankBalance,
      cashAndBankBalanceType: combinedBalanceType,
      isOverdrawn,
      totalCash: Math.abs(Math.round(totalCash * 100) / 100),
      totalBank: Math.abs(Math.round(totalBank * 100) / 100),
      cashBalanceType: totalCash >= 0 ? 'Dr' : 'Cr',
      bankBalanceType: totalBank >= 0 ? 'Dr' : 'Cr',
      growth: {
        revenueGrowth,
        expenseGrowth,
        netProfitGrowth,
        hasPriorData: prevRevenue > 0 || prevExpenses > 0,
      },
    },
    cashBankBreakdown: {
      cashLedgers: cashLedgersSummary,
      bankLedgers: bankLedgersSummary,
    },
    receivables: receivablesSummary,
    payables: payablesSummary,
    chartData: monthBuckets.map((b) => ({
      key: b.key,
      label: b.label,
      fullLabel: b.fullLabel,
      income: b.income,
      expenses: b.expenses,
      net: b.net,
      isProfit: b.net >= 0,
    })),
    recentTransactions,
  };
}

export default {
  resolvePeriodDates,
  getDashboardSummary,
};

