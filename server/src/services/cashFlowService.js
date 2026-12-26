import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import { parseDateBounds } from './dayBookService.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { seedCompanyPredefinedLedgers } from './ledgerService.js';
import { getYearStart } from './yearCarryForward.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';
import { hasCompanyBankNumber } from '../utils/bankLedger.js';

const toDay = (date) => date.toISOString().split('T')[0];

/** First and last day of the company's financial year that contains `date`. */
function getYearDays(date, financialYearFrom) {
  const start = getYearStart(date, financialYearFrom);
  const end = new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), start.getUTCDate() - 1));
  return { start: toDay(start), end: toDay(end) };
}

/**
 * Checks if a ledger is a Bank Account
 */
function isBankLedger(ledgerDoc) {
  if (!ledgerDoc) return false;
  if (ledgerDoc.accountType === 'Bank') return true;
  if (hasCompanyBankNumber(ledgerDoc, [ledgerDoc.group?.name, ledgerDoc.group?.parent?.name])) return true;

  const gName = (ledgerDoc.group?.name || '').toLowerCase();
  const gNature = ledgerDoc.group?.nature || '';

  // Exclude loans (Liabilities) such as 'bank loan', 'loans (liability)' unless it's Bank OD/OCC
  if (gName.includes('loan') || (gNature === 'Liabilities' && !gName.includes('bank od') && !gName.includes('bank occ'))) {
    return false;
  }

  return (
    gName.includes('bank account') ||
    gName.includes('bank od') ||
    gName.includes('bank occ')
  );
}

/**
 * Checks if a ledger is a Cash Account
 */
function isCashLedger(ledgerDoc) {
  if (!ledgerDoc) return false;
  if (ledgerDoc.accountType === 'Cash') return true;
  if (ledgerDoc.isSystem && (ledgerDoc.name || '').toLowerCase() === 'cash') return true;

  const gName = (ledgerDoc.group?.name || '').toLowerCase();
  return gName.includes('cash-in-hand') || gName.includes('cash in hand') || gName.includes('petty cash');
}

/**
 * Generate Direct Method Cash Flow Statement
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - { fromDate, toDate, date, financialYear }
 * @returns {Promise<object>}
 */
export async function getCashFlowStatement(companyId, query = {}) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  // Ensure groups and system ledgers exist
  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyPredefinedLedgers(companyId);

  const compId = new mongoose.Types.ObjectId(companyId);

  const company = await Company.findById(compId)
    .select('name mailingName financialYearFrom booksBeginningFrom currencySymbol currencyCode')
    .lean();

  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // 1. Determine Effective Date Bounds
  let effectiveFrom = query.fromDate;
  let effectiveTo = query.toDate || query.date;

  if (!effectiveFrom && !effectiveTo) {
    // Default to the financial year running today
    const year = getYearDays(new Date(), company.financialYearFrom);
    effectiveFrom = year.start;
    effectiveTo = year.end;
  } else if (!effectiveFrom && effectiveTo) {
    const { to: lastDay } = parseDateBounds(null, effectiveTo);
    effectiveFrom = getYearDays(lastDay || new Date(), company.financialYearFrom).start;
  } else if (effectiveFrom && !effectiveTo) {
    effectiveTo = new Date().toISOString().split('T')[0];
  }

  const { from, to } = parseDateBounds(effectiveFrom, effectiveTo);
  const branchFilter = await resolveReportBranchFilter(companyId, query);

  // 2. Fetch all Ledgers for this company with populated Accounting Groups
  const allLedgers = await Ledger.find({ company: compId })
    .populate({
      path: 'group',
      select: 'name nature classification isSystem code parent',
      populate: {
        path: 'parent',
        select: 'name nature',
      },
    })
    .lean();

  const ledgerMap = new Map();
  const cashBankLedgers = [];
  const cashBankLedgerIdsSet = new Set();

  for (const l of allLedgers) {
    ledgerMap.set(l._id.toString(), l);
    if (isBankLedger(l) || isCashLedger(l)) {
      cashBankLedgers.push(l);
      cashBankLedgerIdsSet.add(l._id.toString());
    }
  }

  const cashBankObjectIds = Array.from(cashBankLedgerIdsSet).map((id) => new mongoose.Types.ObjectId(id));

  // 3. Compute Opening Balances as of `from` for each Cash & Bank ledger
  // Master Opening Balance: Dr is positive, Cr is negative (overdraft)
  const openingBalancesByLedger = new Map();
  for (const cb of cashBankLedgers) {
    openingBalancesByLedger.set(cb._id.toString(), getLedgerOpeningForScope(cb, branchFilter).signed);
  }

  // Prior posted vouchers (date < from) affecting cash & bank ledgers
  if (from) {
    const priorQuery = {
      company: compId,
      status: 'posted',
      date: { $lt: from },
      'entries.ledger': { $in: cashBankObjectIds },
    };
    if (branchFilter.isFiltered) {
      priorQuery.branch = { $in: branchFilter.branchIds };
    }
    const priorVouchers = await Voucher.find(priorQuery)
      .select('entries')
      .lean();

    for (const v of priorVouchers) {
      for (const e of v.entries || []) {
        const lid = e.ledger?.toString();
        if (cashBankLedgerIdsSet.has(lid)) {
          const cur = openingBalancesByLedger.get(lid) || 0;
          const delta = e.type === 'Dr' ? Number(e.amount) || 0 : -(Number(e.amount) || 0);
          openingBalancesByLedger.set(lid, cur + delta);
        }
      }
    }
  }

  let openingCashBankBalance = 0;
  for (const val of openingBalancesByLedger.values()) {
    openingCashBankBalance += val;
  }

  // 4. Fetch all Posted Vouchers during the period (from <= date <= to) that involve cash/bank ledgers
  const voucherFilter = {
    company: compId,
    status: 'posted',
    'entries.ledger': { $in: cashBankObjectIds },
  };
  if (branchFilter.isFiltered) {
    voucherFilter.branch = { $in: branchFilter.branchIds };
  }

  if (from || to) {
    voucherFilter.date = {};
    if (from) voucherFilter.date.$gte = from;
    if (to) voucherFilter.date.$lte = to;
  }

  const periodVouchers = await Voucher.find(voucherFilter)
    .populate('voucherType', 'name category')
    .sort({ date: 1, voucherNumber: 1 })
    .lean();

  // Buckets for Direct Method line items
  // Operating Activities
  const opCustomerReceipts = { total: 0, vouchers: [] };
  const opSupplierPayments = { total: 0, vouchers: [] };
  const opExpensesPaid = { total: 0, vouchers: [] };
  const opOtherReceipts = { total: 0, vouchers: [] };
  const opOtherPayments = { total: 0, vouchers: [] };

  // Investing Activities
  const invPurchaseFixedAssets = { total: 0, vouchers: [] };
  const invSaleFixedAssets = { total: 0, vouchers: [] };
  const invOtherInflows = { total: 0, vouchers: [] };
  const invOtherOutflows = { total: 0, vouchers: [] };

  // Financing Activities
  const finLoansReceived = { total: 0, vouchers: [] };
  const finLoanRepayments = { total: 0, vouchers: [] };
  const finCapitalIntroduced = { total: 0, vouchers: [] };
  const finDrawings = { total: 0, vouchers: [] };

  // Internal transfers tracking (for audit transparency)
  const internalTransfers = { count: 0, totalVolume: 0 };

  // Per-ledger period movements for exact reconciliation
  const periodDebitsByLedger = new Map();
  const periodCreditsByLedger = new Map();
  for (const cb of cashBankLedgers) {
    periodDebitsByLedger.set(cb._id.toString(), 0);
    periodCreditsByLedger.set(cb._id.toString(), 0);
  }

  // 5. Analyze each voucher
  for (const v of periodVouchers) {
    const entries = v.entries || [];
    const cbEntries = [];
    const nonCbEntries = [];

    let voucherCbDebits = 0;
    let voucherCbCredits = 0;

    for (const e of entries) {
      const lid = e.ledger?.toString();
      if (cashBankLedgerIdsSet.has(lid)) {
        cbEntries.push(e);
        const amt = Number(e.amount) || 0;
        if (e.type === 'Dr') {
          voucherCbDebits += amt;
          periodDebitsByLedger.set(lid, (periodDebitsByLedger.get(lid) || 0) + amt);
        } else {
          voucherCbCredits += amt;
          periodCreditsByLedger.set(lid, (periodCreditsByLedger.get(lid) || 0) + amt);
        }
      } else {
        nonCbEntries.push(e);
      }
    }

    // Case 1: Pure internal cash/bank transfer (e.g. Contra: Cash deposit / withdrawal / Bank-Bank)
    if (nonCbEntries.length === 0) {
      internalTransfers.count += 1;
      internalTransfers.totalVolume += voucherCbDebits;
      continue;
    }

    // Case 2: Transactions between Cash/Bank and outside Ledgers
    // Primary cash ledger name for drilldown
    const primaryCbName = cbEntries.map((e) => {
      const doc = ledgerMap.get(e.ledger?.toString());
      return doc?.name || 'Cash/Bank';
    }).join(', ');

    // For each non-cash entry, determine its flow direction relative to Cash/Bank
    for (const counter of nonCbEntries) {
      const counterLedger = ledgerMap.get(counter.ledger?.toString());
      if (!counterLedger) continue;

      const amt = Number(counter.amount) || 0;
      if (amt <= 0) continue;

      const gName = (counterLedger.group?.name || '').toLowerCase();
      const parentGName = (counterLedger.group?.parent?.name || '').toLowerCase();
      const gNature = counterLedger.group?.nature || '';
      const accType = counterLedger.accountType || '';
      const ledgerName = (counterLedger.name || '').toLowerCase();

      const drillItem = {
        voucherId: v._id,
        voucherNumber: v.voucherNumber,
        date: v.date,
        voucherType: v.voucherType?.name || 'Voucher',
        category: v.voucherType?.category || 'General',
        counterLedgerId: counterLedger._id,
        counterLedgerName: counterLedger.name,
        counterLedgerCode: counterLedger.code || '',
        cashBankLedgerName: primaryCbName,
        amount: amt,
        narration: counter.narration || v.narration || '',
      };

      if (counter.type === 'Cr') {
        // Cash was Debited -> Inflow into business!
        drillItem.flowType = 'Inflow';

        // 1. Operating: Customer Receipts / Sales
        if (
          accType === 'Customer' ||
          gName.includes('debtor') ||
          parentGName.includes('debtor') ||
          gName.includes('sales account') ||
          (gNature === 'Income' && counterLedger.group?.affectsGrossProfit)
        ) {
          opCustomerReceipts.total += amt;
          opCustomerReceipts.vouchers.push(drillItem);
        }
        // 2. Investing: Sale of Fixed Assets
        else if (
          gName.includes('fixed asset') ||
          parentGName.includes('fixed asset') ||
          ledgerName.includes('sale of asset') ||
          ledgerName.includes('sale of machinery') ||
          ledgerName.includes('sale of vehicle') ||
          ledgerName.includes('sale of furniture')
        ) {
          invSaleFixedAssets.total += amt;
          invSaleFixedAssets.vouchers.push(drillItem);
        }
        // 3. Investing: Other Investing Inflows (Sale of investments, term deposits matured)
        else if (
          gName.includes('investment') ||
          parentGName.includes('investment') ||
          gName.includes('deposits (asset)')
        ) {
          invOtherInflows.total += amt;
          invOtherInflows.vouchers.push(drillItem);
        }
        // 4. Financing: Loans Received
        else if (
          gName.includes('loan') ||
          parentGName.includes('loan') ||
          ledgerName.includes('loan') ||
          ledgerName.includes('borrowing')
        ) {
          finLoansReceived.total += amt;
          finLoansReceived.vouchers.push(drillItem);
        }
        // 5. Financing: Capital Introduced
        else if (
          gName.includes('capital account') ||
          parentGName.includes('capital account') ||
          gName.includes('reserves & surplus') ||
          ledgerName.includes('share capital') ||
          ledgerName.includes("proprietor's capital") ||
          ledgerName.includes("partner's capital") ||
          ledgerName.includes('equity capital')
        ) {
          finCapitalIntroduced.total += amt;
          finCapitalIntroduced.vouchers.push(drillItem);
        }
        // 6. Operating: Other Operating Cash Receipts (Direct/Indirect Incomes, refunds)
        else if (gNature === 'Income' || gName.includes('income')) {
          opOtherReceipts.total += amt;
          opOtherReceipts.vouchers.push(drillItem);
        } else {
          // General Operating Inflow fallback
          opOtherReceipts.total += amt;
          opOtherReceipts.vouchers.push(drillItem);
        }
      } else {
        // Counter was Debited -> Cash was Credited -> Outflow from business!
        drillItem.flowType = 'Outflow';

        // 1. Operating: Supplier / Vendor Payments & Purchases
        if (
          accType === 'Vendor' ||
          gName.includes('creditor') ||
          parentGName.includes('creditor') ||
          gName.includes('purchase account')
        ) {
          opSupplierPayments.total += amt;
          opSupplierPayments.vouchers.push(drillItem);
        }
        // 2. Operating: Operating Expenses Paid
        else if (
          gNature === 'Expenses' ||
          accType === 'Employee' ||
          gName.includes('direct expenses') ||
          gName.includes('indirect expenses') ||
          parentGName.includes('expenses') ||
          ledgerName.includes('salary') ||
          ledgerName.includes('wage') ||
          ledgerName.includes('rent') ||
          ledgerName.includes('electricity') ||
          ledgerName.includes('office') ||
          ledgerName.includes('freight') ||
          ledgerName.includes('maintenance') ||
          ledgerName.includes('printing') ||
          ledgerName.includes('telephone') ||
          ledgerName.includes('travel')
        ) {
          opExpensesPaid.total += amt;
          opExpensesPaid.vouchers.push(drillItem);
        }
        // 3. Investing: Purchase of Fixed Assets
        else if (
          gName.includes('fixed asset') ||
          parentGName.includes('fixed asset') ||
          (gNature === 'Assets' &&
            (gName.includes('plant') ||
              gName.includes('machinery') ||
              gName.includes('furniture') ||
              gName.includes('equipment') ||
              gName.includes('computer') ||
              gName.includes('vehicle') ||
              gName.includes('building') ||
              gName.includes('land')))
        ) {
          invPurchaseFixedAssets.total += amt;
          invPurchaseFixedAssets.vouchers.push(drillItem);
        }
        // 4. Investing: Other Investing Outflows (Purchase of investments)
        else if (
          gName.includes('investment') ||
          parentGName.includes('investment') ||
          gName.includes('deposits (asset)')
        ) {
          invOtherOutflows.total += amt;
          invOtherOutflows.vouchers.push(drillItem);
        }
        // 5. Financing: Loan Repayments
        else if (
          gName.includes('loan') ||
          parentGName.includes('loan') ||
          ledgerName.includes('loan') ||
          ledgerName.includes('borrowing')
        ) {
          finLoanRepayments.total += amt;
          finLoanRepayments.vouchers.push(drillItem);
        }
        // 6. Financing: Drawings and Distributions
        else if (
          gName.includes('capital account') ||
          parentGName.includes('capital account') ||
          ledgerName.includes('drawing') ||
          ledgerName.includes('dividend') ||
          ledgerName.includes('partner withdrawal')
        ) {
          finDrawings.total += amt;
          finDrawings.vouchers.push(drillItem);
        }
        // 7. Operating: Other Operating Payments (Duties & Taxes like GST/TDS, Provisions)
        else if (
          gName.includes('duties & taxes') ||
          gName.includes('tax') ||
          gName.includes('provisions')
        ) {
          opOtherPayments.total += amt;
          opOtherPayments.vouchers.push(drillItem);
        } else {
          // General Operating Outflow fallback
          opOtherPayments.total += amt;
          opOtherPayments.vouchers.push(drillItem);
        }
      }
    }
  }

  // 6. Net Totals Calculation
  // Operating Activities
  const netOtherOperating = opOtherReceipts.total - opOtherPayments.total;
  const netOperatingCashFlow =
    opCustomerReceipts.total -
    opSupplierPayments.total -
    opExpensesPaid.total +
    netOtherOperating;

  // Investing Activities
  const netOtherInvesting = invOtherInflows.total - invOtherOutflows.total;
  const netInvestingCashFlow =
    invSaleFixedAssets.total -
    invPurchaseFixedAssets.total +
    netOtherInvesting;

  // Financing Activities
  const netFinancingCashFlow =
    finLoansReceived.total -
    finLoanRepayments.total +
    finCapitalIntroduced.total -
    finDrawings.total;

  // Net Increase / Decrease
  const netIncreaseInCash = netOperatingCashFlow + netInvestingCashFlow + netFinancingCashFlow;
  const closingCashBankBalance = openingCashBankBalance + netIncreaseInCash;

  // 7. Ledger-by-ledger Reconciliation
  const ledgerReconciliation = [];
  let reconciledClosingSum = 0;

  for (const cb of cashBankLedgers) {
    const lid = cb._id.toString();
    const op = openingBalancesByLedger.get(lid) || 0;
    const dr = periodDebitsByLedger.get(lid) || 0;
    const cr = periodCreditsByLedger.get(lid) || 0;
    const netPeriod = dr - cr;
    const cl = op + netPeriod;

    reconciledClosingSum += cl;

    ledgerReconciliation.push({
      ledgerId: cb._id,
      ledgerName: cb.name,
      ledgerCode: cb.code || '',
      accountType: isBankLedger(cb) ? 'Bank' : 'Cash',
      groupName: cb.group?.name || 'Cash/Bank',
      openingBalance: Math.round(op * 100) / 100,
      totalInflows: Math.round(dr * 100) / 100,
      totalOutflows: Math.round(cr * 100) / 100,
      netChange: Math.round(netPeriod * 100) / 100,
      closingBalance: Math.round(cl * 100) / 100,
    });
  }

  // Sort reconciliation table: Bank first, then Cash, alphabetically
  ledgerReconciliation.sort((a, b) => {
    if (a.accountType !== b.accountType) return a.accountType === 'Bank' ? -1 : 1;
    return a.ledgerName.localeCompare(b.ledgerName);
  });

  const isReconciled = Math.abs(closingCashBankBalance - reconciledClosingSum) < 0.01;

  return {
    company: {
      id: company._id,
      name: company.name,
      currencySymbol: company.currencySymbol || '₹',
      currencyCode: company.currencyCode || 'INR',
    },
    method: 'Direct Method',
    period: {
      fromDate: from ? from.toISOString().split('T')[0] : effectiveFrom,
      toDate: to ? to.toISOString().split('T')[0] : effectiveTo,
      displayPeriod: `${effectiveFrom} to ${effectiveTo}`,
    },
    summary: {
      openingCashBankBalance: Math.round(openingCashBankBalance * 100) / 100,
      netOperatingCashFlow: Math.round(netOperatingCashFlow * 100) / 100,
      netInvestingCashFlow: Math.round(netInvestingCashFlow * 100) / 100,
      netFinancingCashFlow: Math.round(netFinancingCashFlow * 100) / 100,
      netIncreaseInCash: Math.round(netIncreaseInCash * 100) / 100,
      closingCashBankBalance: Math.round(closingCashBankBalance * 100) / 100,
      isReconciled,
      internalTransfersCount: internalTransfers.count,
      internalTransfersVolume: Math.round(internalTransfers.totalVolume * 100) / 100,
    },
    operatingActivities: {
      title: 'A. Cash Flow from Operating Activities',
      items: [
        {
          code: 'OP_CUST',
          label: 'Cash received from customers',
          type: 'Inflow',
          amount: Math.round(opCustomerReceipts.total * 100) / 100,
          vouchersCount: opCustomerReceipts.vouchers.length,
          vouchers: opCustomerReceipts.vouchers,
        },
        {
          code: 'OP_SUPP',
          label: 'Cash paid to suppliers',
          type: 'Outflow',
          amount: Math.round(opSupplierPayments.total * 100) / 100,
          vouchersCount: opSupplierPayments.vouchers.length,
          vouchers: opSupplierPayments.vouchers,
        },
        {
          code: 'OP_EXP',
          label: 'Operating expenses paid',
          type: 'Outflow',
          amount: Math.round(opExpensesPaid.total * 100) / 100,
          vouchersCount: opExpensesPaid.vouchers.length,
          vouchers: opExpensesPaid.vouchers,
        },
        {
          code: 'OP_OTHER',
          label: 'Other operating cash receipts and payments',
          type: netOtherOperating >= 0 ? 'Net Inflow' : 'Net Outflow',
          amount: Math.round(netOtherOperating * 100) / 100,
          receiptsAmount: Math.round(opOtherReceipts.total * 100) / 100,
          paymentsAmount: Math.round(opOtherPayments.total * 100) / 100,
          vouchersCount: opOtherReceipts.vouchers.length + opOtherPayments.vouchers.length,
          vouchers: [...opOtherReceipts.vouchers, ...opOtherPayments.vouchers],
        },
      ],
      netAmount: Math.round(netOperatingCashFlow * 100) / 100,
    },
    investingActivities: {
      title: 'B. Cash Flow from Investing Activities',
      items: [
        {
          code: 'INV_PURCHASE_FA',
          label: 'Purchase of fixed assets',
          type: 'Outflow',
          amount: Math.round(invPurchaseFixedAssets.total * 100) / 100,
          vouchersCount: invPurchaseFixedAssets.vouchers.length,
          vouchers: invPurchaseFixedAssets.vouchers,
        },
        {
          code: 'INV_SALE_FA',
          label: 'Sale of fixed assets',
          type: 'Inflow',
          amount: Math.round(invSaleFixedAssets.total * 100) / 100,
          vouchersCount: invSaleFixedAssets.vouchers.length,
          vouchers: invSaleFixedAssets.vouchers,
        },
        {
          code: 'INV_OTHER',
          label: 'Other investing cash flows',
          type: netOtherInvesting >= 0 ? 'Net Inflow' : 'Net Outflow',
          amount: Math.round(netOtherInvesting * 100) / 100,
          inflowsAmount: Math.round(invOtherInflows.total * 100) / 100,
          outflowsAmount: Math.round(invOtherOutflows.total * 100) / 100,
          vouchersCount: invOtherInflows.vouchers.length + invOtherOutflows.vouchers.length,
          vouchers: [...invOtherInflows.vouchers, ...invOtherOutflows.vouchers],
        },
      ],
      netAmount: Math.round(netInvestingCashFlow * 100) / 100,
    },
    financingActivities: {
      title: 'C. Cash Flow from Financing Activities',
      items: [
        {
          code: 'FIN_LOANS_REC',
          label: 'Loans received',
          type: 'Inflow',
          amount: Math.round(finLoansReceived.total * 100) / 100,
          vouchersCount: finLoansReceived.vouchers.length,
          vouchers: finLoansReceived.vouchers,
        },
        {
          code: 'FIN_LOAN_REP',
          label: 'Loan repayments',
          type: 'Outflow',
          amount: Math.round(finLoanRepayments.total * 100) / 100,
          vouchersCount: finLoanRepayments.vouchers.length,
          vouchers: finLoanRepayments.vouchers,
        },
        {
          code: 'FIN_CAPITAL',
          label: 'Capital introduced',
          type: 'Inflow',
          amount: Math.round(finCapitalIntroduced.total * 100) / 100,
          vouchersCount: finCapitalIntroduced.vouchers.length,
          vouchers: finCapitalIntroduced.vouchers,
        },
        {
          code: 'FIN_DRAWINGS',
          label: 'Drawings and other financing transactions',
          type: 'Outflow',
          amount: Math.round(finDrawings.total * 100) / 100,
          vouchersCount: finDrawings.vouchers.length,
          vouchers: finDrawings.vouchers,
        },
      ],
      netAmount: Math.round(netFinancingCashFlow * 100) / 100,
    },
    ledgerReconciliation,
  };
}

export default {
  getCashFlowStatement,
};

