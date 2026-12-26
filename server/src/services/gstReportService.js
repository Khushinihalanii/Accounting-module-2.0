import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import { parseDateBounds } from './dayBookService.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import { seedCompanyPredefinedGroups } from './accountingGroupService.js';
import { seedCompanyGstLedgers } from './ledgerService.js';
import GstConfiguration from '../models/GstConfiguration.js';
import { getTradePartyNature } from './outstandingService.js';
import { getCompanyGroupMap, isCashOrBankLedger } from './voucherService.js';
import { getLedgerOpeningForScope } from '../utils/ledgerOpening.js';

const TAX_HEADS = ['cgst', 'sgst', 'igst', 'other'];
const EPSILON = 0.005;
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;
const emptyTax = () => ({ cgst: 0, sgst: 0, igst: 0, other: 0 });
const sumTax = (tax) => TAX_HEADS.reduce((sum, head) => sum + tax[head], 0);
const hasTax = (tax) => TAX_HEADS.some((head) => Math.abs(tax[head]) > EPSILON);
const addTax = (target, tax) => TAX_HEADS.forEach((head) => { target[head] += tax[head]; });

/** Direction (output/input) and head of each GST ledger; ledgers named in a GST configuration win over names. */
function classifyGstLedgers(ledgers, gstConfigs) {
  const map = new Map();
  for (const ledger of ledgers) {
    const name = (ledger.name || '').toLowerCase();
    const isTaxName = /gst/.test(name);
    // "GST Sales 18%" or "GST Late Fee" are income/expense ledgers, not tax ledgers
    if (!isTaxName || ['Income', 'Expenses'].includes(ledger.group?.nature)) continue;
    const head = name.includes('cgst') ? 'cgst' : /sgst|utgst/.test(name) ? 'sgst' : name.includes('igst') ? 'igst' : 'other';
    let direction = ledger.openingBalanceType === 'Cr' ? 'output' : 'input';
    if (name.includes('output') || name.startsWith('out-')) direction = 'output';
    else if (name.includes('input') || name.startsWith('in-')) direction = 'input';
    map.set(String(ledger._id), { direction, head });
  }
  for (const config of gstConfigs) {
    for (const direction of ['output', 'input']) {
      for (const [head, label] of [['cgst', 'Cgst'], ['sgst', 'Sgst'], ['igst', 'Igst']]) {
        const ledgerId = config[`${direction}${label}LedgerId`];
        if (ledgerId) map.set(String(ledgerId), { direction, head });
      }
    }
  }
  return map;
}

/**
 * Split one voucher into outward supply, inward supply (with reverse charge) and tax settlement.
 * Tax is always the net movement on the tax ledgers, so credit and debit notes reduce it and the
 * report totals agree with the ledgers.
 */
function analyseGstVoucher(voucher, { ledgerKinds, gstLedgers }) {
  const output = emptyTax();
  const input = emptyTax();
  let incomeValue = 0; // Cr - Dr on income ledgers
  let expenseValue = 0; // Cr - Dr on expense ledgers
  let assetValue = 0; // Cr - Dr on any other ledger a supply can be booked to
  let hasIncome = false;
  let hasValue = false;
  let customer = null;
  let vendor = null;

  for (const entry of voucher.entries || []) {
    const ledgerId = String(entry.ledger);
    const info = ledgerKinds.get(ledgerId);
    const amount = Number(entry.amount) || 0;
    const credit = entry.type === 'Cr' ? amount : -amount;
    const tax = gstLedgers.get(ledgerId);
    if (tax) {
      if (tax.direction === 'output') output[tax.head] += credit;
      else input[tax.head] -= credit;
      continue;
    }
    if (!info || info.kind === 'ignored' || /^round-?off/i.test(entry.narration || '')) continue;
    if (info.kind === 'receivable') customer = customer || info.ledger;
    else if (info.kind === 'payable') vendor = vendor || info.ledger;
    else {
      hasValue = true;
      if (info.nature === 'Income') {
        incomeValue += credit;
        hasIncome = true;
      } else if (info.nature === 'Expenses') expenseValue += credit;
      else assetValue += credit;
    }
  }

  const category = (voucher.voucherType?.category || '').toLowerCase();
  const outputTotal = sumTax(output);
  const inputTotal = sumTax(input);
  const purchaseValue = -(incomeValue + expenseValue + assetValue);
  const sameSign = (a, b) => (a > EPSILON && b > EPSILON) || (a < -EPSILON && b < -EPSILON);
  const matching = (value, tax) => (Math.abs(tax) > EPSILON && Math.abs(value) > EPSILON && !sameSign(value, tax) ? 0 : value);

  const flaggedRcm = Number(voucher.rcmAmount) > 0 || (voucher.entries || []).some((entry) => entry.isRcm);
  const isReverseCharge =
    hasTax(output) &&
    (flaggedRcm ||
      (!customer && sameSign(outputTotal, purchaseValue) && (vendor || category === 'purchase' || hasTax(input))));
  if (isReverseCharge) {
    return { inward: { taxable: matching(purchaseValue, outputTotal), tax: input, reverseCharge: output, vendor } };
  }

  if (!hasTax(output) && !hasTax(input)) {
    if (!hasValue) return {};
    const isNote = category === 'credit note' || category === 'debit note';
    if (category === 'sales' || (isNote && customer)) {
      return { outward: { taxable: hasIncome ? incomeValue + expenseValue : -purchaseValue, tax: output, customer } };
    }
    if (category === 'purchase' || (isNote && vendor)) {
      return { inward: { taxable: purchaseValue, tax: input, reverseCharge: emptyTax(), vendor } };
    }
    return {};
  }

  const isOutward = hasTax(output) && (outputTotal > EPSILON || Boolean(customer) || hasIncome);
  const isInward = hasTax(input) && (inputTotal > EPSILON || Boolean(vendor) || hasValue);
  const result = {};
  if (isOutward) {
    const value = isInward ? incomeValue : hasIncome ? incomeValue + expenseValue : -purchaseValue;
    result.outward = { taxable: matching(value, outputTotal), tax: output, customer };
  }
  if (isInward) {
    const value = isOutward ? -(expenseValue + assetValue) : purchaseValue;
    result.inward = { taxable: matching(value, inputTotal), tax: input, reverseCharge: emptyTax(), vendor };
  }
  // GST paid to the government, set-off of ITC and refunds move the ledgers but are not supplies
  const settled = (isOutward ? 0 : -outputTotal) + (isInward ? 0 : inputTotal);
  if (!isOutward || !isInward) {
    const touchesSettlement = (!isOutward && hasTax(output)) || (!isInward && hasTax(input));
    if (touchesSettlement) result.settlement = { amount: settled };
  }
  return result;
}

/**
 * Generate GST Summary & Return Reports (GSTR-1, GSTR-2/3B ITC, Tax Liability)
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - { fromDate, toDate, date }
 * @returns {Promise<object>}
 */
export async function getGstSummaryReport(companyId, query = {}) {
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  await seedCompanyPredefinedGroups(companyId);
  await seedCompanyGstLedgers(companyId);

  const compId = new mongoose.Types.ObjectId(companyId);

  const company = await Company.findById(compId)
    .select('name mailingName gstNumber state pan currencySymbol currencyCode financialYearFrom')
    .lean();

  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // Date parsing
  let effectiveFrom = query.fromDate;
  let effectiveTo = query.toDate || query.date;

  if (!effectiveFrom && !effectiveTo) {
    const now = new Date();
    const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    effectiveFrom = `${y}-04-01`;
    effectiveTo = `${y + 1}-03-31`;
  } else if (!effectiveFrom && effectiveTo) {
    const d = new Date(effectiveTo);
    const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
    effectiveFrom = `${y}-04-01`;
  } else if (effectiveFrom && !effectiveTo) {
    effectiveTo = new Date().toISOString().split('T')[0];
  }

  const { from, to } = parseDateBounds(effectiveFrom, effectiveTo);
  const branchFilter = await resolveReportBranchFilter(companyId, query);

  // Fetch all ledgers for this company to identify tax, customer, vendor, sales, purchase heads
  const allLedgers = await Ledger.find({ company: compId })
    .populate({
      path: 'group',
      select: 'name nature classification isSystem code parent',
    })
    .lean();

  const gstConfigs = await GstConfiguration.find({ companyId: compId }).lean();
  const gstLedgers = classifyGstLedgers(allLedgers, gstConfigs);
  const groupMap = await getCompanyGroupMap(companyId);
  const isDutiesGroup = (group) => /duties\s*(&|and)\s*taxes/i.test(group?.name || '');

  const ledgerKinds = new Map();
  const dutiesAndTaxesLedgers = [];
  for (const ledger of allLedgers) {
    const inDuties = isDutiesGroup(ledger.group) || isDutiesGroup(groupMap.get(String(ledger.group?.parent)));
    if (inDuties || gstLedgers.has(String(ledger._id))) dutiesAndTaxesLedgers.push(ledger);

    let kind = await getTradePartyNature(ledger, groupMap);
    if (!kind) {
      kind =
        inDuties || isCashOrBankLedger(ledger, groupMap) || /round.?off|rounding/i.test(ledger.name || '')
          ? 'ignored'
          : 'value';
    }
    ledgerKinds.set(String(ledger._id), { kind, nature: ledger.group?.nature || '', ledger });
  }

  // Fetch posted vouchers in the period
  const voucherFilter = {
    company: compId,
    status: 'posted',
  };
  if (branchFilter.isFiltered) {
    voucherFilter.branch = { $in: branchFilter.branchIds };
  }

  if (from || to) {
    voucherFilter.date = {};
    if (from) voucherFilter.date.$gte = from;
    if (to) voucherFilter.date.$lte = to;
  }

  const postedVouchers = await Voucher.find(voucherFilter)
    .populate('voucherType', 'name category')
    .sort({ date: 1, voucherNumber: 1 })
    .lean();

  const gstr1Vouchers = [];
  const gstr2Vouchers = [];
  const taxSettlements = [];
  const outwardTax = emptyTax();
  const inwardTax = emptyTax();
  const reverseChargeTax = emptyTax();
  let gstr1TotalTaxable = 0;
  let gstr2TotalTaxable = 0;
  let b2bCount = 0;
  let b2cCount = 0;

  for (const v of postedVouchers) {
    const { outward, inward, settlement } = analyseGstVoucher(v, { ledgerKinds, gstLedgers });
    const base = { voucherId: v._id, voucherNumber: v.voucherNumber, date: v.date, voucherType: v.voucherType?.name || '' };

    if (outward) {
      const totalTax = sumTax(outward.tax);
      const gstin = (outward.customer?.taxDetails?.gstin || '').trim();
      const isB2B = gstin.length === 15;
      const isReturn = outward.taxable + totalTax < 0;
      if (isB2B) b2bCount++;
      else b2cCount++;
      gstr1TotalTaxable += outward.taxable;
      addTax(outwardTax, outward.tax);
      gstr1Vouchers.push({
        ...base,
        partyName: outward.customer?.name || 'Counter Customer',
        gstin: gstin || 'Unregistered',
        supplyType: `${isB2B ? 'B2B' : 'B2C'} ${isReturn ? 'Credit Note' : isB2B ? 'Regular' : 'Small'}`,
        taxableAmount: round2(outward.taxable),
        cgst: round2(outward.tax.cgst),
        sgst: round2(outward.tax.sgst),
        igst: round2(outward.tax.igst),
        totalTax: round2(totalTax),
        totalInvoiceValue: round2(outward.taxable + totalTax),
      });
    }

    if (inward) {
      const totalItc = sumTax(inward.tax);
      const rcmTax = sumTax(inward.reverseCharge);
      gstr2TotalTaxable += inward.taxable;
      addTax(inwardTax, inward.tax);
      addTax(reverseChargeTax, inward.reverseCharge);
      gstr2Vouchers.push({
        ...base,
        partyName: inward.vendor?.name || 'Supplier',
        gstin: (inward.vendor?.taxDetails?.gstin || '').trim() || 'Unregistered',
        supplyType: hasTax(inward.reverseCharge) ? 'Reverse Charge' : inward.taxable + totalItc < 0 ? 'Debit Note' : 'Regular',
        taxableAmount: round2(inward.taxable),
        cgst: round2(inward.tax.cgst),
        sgst: round2(inward.tax.sgst),
        igst: round2(inward.tax.igst),
        totalItc: round2(totalItc),
        reverseChargeTax: round2(rcmTax),
        // Under reverse charge the supplier is paid the taxable value only
        totalInvoiceValue: round2(inward.taxable + (hasTax(inward.reverseCharge) ? 0 : totalItc)),
      });
    }

    if (settlement) {
      taxSettlements.push({ ...base, narration: v.narration || '', amount: round2(settlement.amount) });
    }
  }

  // Tax Head Ledgers Summary (Duties & Taxes)
  const taxLedgerIds = dutiesAndTaxesLedgers.map((l) => l._id);
  const movementOf = async (dateFilter) => {
    const rows = await Voucher.aggregate([
      { $match: { ...voucherFilter, date: dateFilter, 'entries.ledger': { $in: taxLedgerIds } } },
      { $unwind: '$entries' },
      { $match: { 'entries.ledger': { $in: taxLedgerIds } } },
      { $group: { _id: { ledger: '$entries.ledger', type: '$entries.type' }, amount: { $sum: '$entries.amount' } } },
    ]);
    return new Map(rows.map((row) => [`${row._id.ledger}:${row._id.type}`, row.amount]));
  };
  const [before, during] = await Promise.all([
    from ? movementOf({ $lt: from }) : new Map(),
    movementOf(voucherFilter.date || { $exists: true }),
  ]);
  const taxLedgerSummaries = dutiesAndTaxesLedgers.map((ledger) => {
    const read = (map, type) => map.get(`${ledger._id}:${type}`) || 0;
    // Liabilities: Cr increases liability, Dr reduces
    const opening = -getLedgerOpeningForScope(ledger, branchFilter).signed + read(before, 'Cr') - read(before, 'Dr');
    const debits = read(during, 'Dr');
    const credits = read(during, 'Cr');
    const tax = gstLedgers.get(String(ledger._id));
    return {
      ledgerId: ledger._id,
      ledgerName: ledger.name,
      ledgerCode: ledger.code || '',
      type: !tax ? 'Other Tax' : tax.direction === 'output' ? 'Output Tax' : 'Input Tax Credit',
      openingBalance: round2(opening),
      debits: round2(debits),
      credits: round2(credits),
      closingBalance: round2(opening + credits - debits),
    };
  });

  // Overall Tax Liability vs ITC Calculation
  const totalOutwardGst = sumTax(outwardTax);
  const totalReverseCharge = sumTax(reverseChargeTax);
  const totalOutputGst = totalOutwardGst + totalReverseCharge;
  const totalInputGst = sumTax(inwardTax);
  const netGstPayable = totalOutputGst - totalInputGst;
  const totalSettled = taxSettlements.reduce((sum, row) => sum + row.amount, 0);
  const headLiability = (head) => round2(outwardTax[head] + reverseChargeTax[head] - inwardTax[head]);

  return {
    company: {
      id: company._id,
      name: company.name,
      gstin: company.gstNumber || 'Not Registered',
      state: company.state || '',
      currencySymbol: company.currencySymbol || '₹',
    },
    period: {
      fromDate: from ? from.toISOString().split('T')[0] : effectiveFrom,
      toDate: to ? to.toISOString().split('T')[0] : effectiveTo,
      displayPeriod: `${effectiveFrom} to ${effectiveTo}`,
    },
    taxLiabilitySummary: {
      totalOutputTax: Math.round(totalOutputGst * 100) / 100,
      outwardTax: round2(totalOutwardGst),
      reverseChargeTax: round2(totalReverseCharge),
      totalInputTaxCredit: Math.round(totalInputGst * 100) / 100,
      netPayable: Math.round(netGstPayable * 100) / 100,
      status: netGstPayable >= 0 ? 'Tax Payable to Government' : 'ITC Balance Carried Forward',
      cgstLiability: headLiability('cgst'),
      sgstLiability: headLiability('sgst'),
      igstLiability: headLiability('igst'),
      paidOrSetOff: round2(totalSettled),
      balanceAfterPayments: round2(netGstPayable - totalSettled),
    },
    taxSettlements,
    gstr1: {
      title: 'GSTR-1 (Outward Supplies / Sales)',
      summary: {
        totalVouchers: gstr1Vouchers.length,
        b2bCount,
        b2cCount,
        taxableAmount: Math.round(gstr1TotalTaxable * 100) / 100,
        cgst: round2(outwardTax.cgst),
        sgst: round2(outwardTax.sgst),
        igst: round2(outwardTax.igst),
        totalTax: round2(totalOutwardGst),
        totalInvoiceValue: round2(gstr1Vouchers.reduce((sum, row) => sum + row.totalInvoiceValue, 0)),
      },
      vouchers: gstr1Vouchers,
    },
    gstr2: {
      title: 'GSTR-2 / 3B (Inward Supplies / Eligible ITC)',
      summary: {
        totalVouchers: gstr2Vouchers.length,
        taxableAmount: Math.round(gstr2TotalTaxable * 100) / 100,
        cgst: round2(inwardTax.cgst),
        sgst: round2(inwardTax.sgst),
        igst: round2(inwardTax.igst),
        totalItc: round2(totalInputGst),
        reverseChargeTax: round2(totalReverseCharge),
        totalInvoiceValue: round2(gstr2Vouchers.reduce((sum, row) => sum + row.totalInvoiceValue, 0)),
      },
      vouchers: gstr2Vouchers,
    },
    dutiesAndTaxesSummary: taxLedgerSummaries,
  };
}

export default {
  getGstSummaryReport,
};

