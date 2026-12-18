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

  const ledgerMap = new Map();
  const gstTaxLedgerIds = new Set();
  const outputTaxLedgerIds = new Set();
  const inputTaxLedgerIds = new Set();
  const dutiesAndTaxesLedgers = [];

  for (const l of allLedgers) {
    ledgerMap.set(l._id.toString(), l);
    const gName = (l.group?.name || '').toLowerCase();
    const lName = (l.name || '').toLowerCase();

    if (gName.includes('duties & taxes') || lName.includes('gst')) {
      dutiesAndTaxesLedgers.push(l);
      gstTaxLedgerIds.add(l._id.toString());

      if (lName.includes('output') || lName.startsWith('out-') || (lName.includes('gst') && l.openingBalanceType === 'Cr')) {
        outputTaxLedgerIds.add(l._id.toString());
      } else if (lName.includes('input') || lName.startsWith('in-') || (lName.includes('gst') && l.openingBalanceType === 'Dr')) {
        inputTaxLedgerIds.add(l._id.toString());
      }
    }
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

  // 1. Process GSTR-1 Outward Supplies (Sales)
  const gstr1Vouchers = [];
  let gstr1TotalTaxable = 0;
  let gstr1TotalCgst = 0;
  let gstr1TotalSgst = 0;
  let gstr1TotalIgst = 0;
  let gstr1TotalInvoiceValue = 0;
  let b2bCount = 0;
  let b2cCount = 0;

  // 2. Process GSTR-2 / Inward Supplies (Purchases & Expenses with GST)
  const gstr2Vouchers = [];
  let gstr2TotalTaxable = 0;
  let gstr2TotalCgst = 0;
  let gstr2TotalSgst = 0;
  let gstr2TotalIgst = 0;
  let gstr2TotalInvoiceValue = 0;

  for (const v of postedVouchers) {
    const category = v.voucherType?.category || '';
    const entries = v.entries || [];

    // Check if voucher has tax entries
    let vCgst = 0;
    let vSgst = 0;
    let vIgst = 0;
    let vTaxable = 0;

    const hasOutputTax = entries.some((e) => outputTaxLedgerIds.has(e.ledger?.toString()));
    const hasInputTax = entries.some((e) => inputTaxLedgerIds.has(e.ledger?.toString()));

    if (category === 'Sales' || hasOutputTax) {
      let customerName = 'Counter Customer';
      let customerGstin = '';
      let isB2B = false;

      for (const e of entries) {
        const lid = e.ledger?.toString();
        const lDoc = ledgerMap.get(lid);
        const lName = (lDoc?.name || '').toLowerCase();
        const amt = Number(e.amount) || 0;

        if (e.type === 'Cr') {
          if (lName.includes('cgst')) {
            vCgst += amt;
          } else if (lName.includes('sgst')) {
            vSgst += amt;
          } else if (lName.includes('igst')) {
            vIgst += amt;
          } else {
            vTaxable += amt;
          }
        } else if (e.type === 'Dr') {
          // Debited customer party
          if (lDoc?.accountType === 'Customer' || lDoc?.group?.name === 'Sundry Debtors') {
            customerName = lDoc.name;
            customerGstin = lDoc.taxDetails?.gstin || '';
            if (customerGstin.trim().length === 15) {
              isB2B = true;
            }
          }
        }
      }

      if (vTaxable === 0 && (vCgst > 0 || vSgst > 0 || vIgst > 0)) {
        vTaxable = (v.totalDebit || 0) - (vCgst + vSgst + vIgst);
      }
      if (vTaxable < 0) vTaxable = 0;

      const totalVal = vTaxable + vCgst + vSgst + vIgst;

      gstr1TotalTaxable += vTaxable;
      gstr1TotalCgst += vCgst;
      gstr1TotalSgst += vSgst;
      gstr1TotalIgst += vIgst;
      gstr1TotalInvoiceValue += totalVal;

      if (isB2B) b2bCount++;
      else b2cCount++;

      gstr1Vouchers.push({
        voucherId: v._id,
        voucherNumber: v.voucherNumber,
        date: v.date,
        partyName: customerName,
        gstin: customerGstin || 'Unregistered',
        supplyType: isB2B ? 'B2B Regular' : 'B2C Small',
        taxableAmount: Math.round(vTaxable * 100) / 100,
        cgst: Math.round(vCgst * 100) / 100,
        sgst: Math.round(vSgst * 100) / 100,
        igst: Math.round(vIgst * 100) / 100,
        totalTax: Math.round((vCgst + vSgst + vIgst) * 100) / 100,
        totalInvoiceValue: Math.round(totalVal * 100) / 100,
      });
    } else if (category === 'Purchase' || hasInputTax) {
      let supplierName = 'Supplier';
      let supplierGstin = '';

      for (const e of entries) {
        const lid = e.ledger?.toString();
        const lDoc = ledgerMap.get(lid);
        const lName = (lDoc?.name || '').toLowerCase();
        const amt = Number(e.amount) || 0;

        if (e.type === 'Dr') {
          if (lName.includes('cgst')) {
            vCgst += amt;
          } else if (lName.includes('sgst')) {
            vSgst += amt;
          } else if (lName.includes('igst')) {
            vIgst += amt;
          } else {
            vTaxable += amt;
          }
        } else if (e.type === 'Cr') {
          // Credited vendor party
          if (lDoc?.accountType === 'Vendor' || lDoc?.group?.name === 'Sundry Creditors') {
            supplierName = lDoc.name;
            supplierGstin = lDoc.taxDetails?.gstin || '';
          }
        }
      }

      if (vTaxable === 0 && (vCgst > 0 || vSgst > 0 || vIgst > 0)) {
        vTaxable = (v.totalCredit || 0) - (vCgst + vSgst + vIgst);
      }
      if (vTaxable < 0) vTaxable = 0;

      const totalVal = vTaxable + vCgst + vSgst + vIgst;

      gstr2TotalTaxable += vTaxable;
      gstr2TotalCgst += vCgst;
      gstr2TotalSgst += vSgst;
      gstr2TotalIgst += vIgst;
      gstr2TotalInvoiceValue += totalVal;

      gstr2Vouchers.push({
        voucherId: v._id,
        voucherNumber: v.voucherNumber,
        date: v.date,
        partyName: supplierName,
        gstin: supplierGstin || 'Unregistered',
        taxableAmount: Math.round(vTaxable * 100) / 100,
        cgst: Math.round(vCgst * 100) / 100,
        sgst: Math.round(vSgst * 100) / 100,
        igst: Math.round(vIgst * 100) / 100,
        totalItc: Math.round((vCgst + vSgst + vIgst) * 100) / 100,
        totalInvoiceValue: Math.round(totalVal * 100) / 100,
      });
    }
  }

  // 3. Tax Head Ledgers Summary (Duties & Taxes)
  const taxLedgerSummaries = [];
  for (const tl of dutiesAndTaxesLedgers) {
    const lid = tl._id.toString();
    const op = tl.openingBalanceType === 'Cr' ? (Number(tl.openingBalance) || 0) : -(Number(tl.openingBalance) || 0);

    let periodDr = 0;
    let periodCr = 0;

    for (const v of postedVouchers) {
      for (const e of v.entries || []) {
        if (e.ledger?.toString() === lid) {
          if (e.type === 'Dr') periodDr += Number(e.amount) || 0;
          else periodCr += Number(e.amount) || 0;
        }
      }
    }

    const cl = op + (periodCr - periodDr); // Liabilities: Cr increases liability, Dr reduces

    taxLedgerSummaries.push({
      ledgerId: tl._id,
      ledgerName: tl.name,
      ledgerCode: tl.code || '',
      type: tl.name.toLowerCase().includes('output') ? 'Output Tax' : 'Input Tax Credit',
      openingBalance: Math.round(op * 100) / 100,
      debits: Math.round(periodDr * 100) / 100,
      credits: Math.round(periodCr * 100) / 100,
      closingBalance: Math.round(cl * 100) / 100,
    });
  }

  // 4. Overall Tax Liability vs ITC Calculation
  const totalOutputGst = gstr1TotalCgst + gstr1TotalSgst + gstr1TotalIgst;
  const totalInputGst = gstr2TotalCgst + gstr2TotalSgst + gstr2TotalIgst;
  const netGstPayable = totalOutputGst - totalInputGst;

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
      totalInputTaxCredit: Math.round(totalInputGst * 100) / 100,
      netPayable: Math.round(netGstPayable * 100) / 100,
      status: netGstPayable >= 0 ? 'Tax Payable to Government' : 'ITC Balance Carried Forward',
      cgstLiability: Math.round((gstr1TotalCgst - gstr2TotalCgst) * 100) / 100,
      sgstLiability: Math.round((gstr1TotalSgst - gstr2TotalSgst) * 100) / 100,
      igstLiability: Math.round((gstr1TotalIgst - gstr2TotalIgst) * 100) / 100,
    },
    gstr1: {
      title: 'GSTR-1 (Outward Supplies / Sales)',
      summary: {
        totalVouchers: gstr1Vouchers.length,
        b2bCount,
        b2cCount,
        taxableAmount: Math.round(gstr1TotalTaxable * 100) / 100,
        cgst: Math.round(gstr1TotalCgst * 100) / 100,
        sgst: Math.round(gstr1TotalSgst * 100) / 100,
        igst: Math.round(gstr1TotalIgst * 100) / 100,
        totalTax: Math.round(totalOutputGst * 100) / 100,
        totalInvoiceValue: Math.round(gstr1TotalInvoiceValue * 100) / 100,
      },
      vouchers: gstr1Vouchers,
    },
    gstr2: {
      title: 'GSTR-2 / 3B (Inward Supplies / Eligible ITC)',
      summary: {
        totalVouchers: gstr2Vouchers.length,
        taxableAmount: Math.round(gstr2TotalTaxable * 100) / 100,
        cgst: Math.round(gstr2TotalCgst * 100) / 100,
        sgst: Math.round(gstr2TotalSgst * 100) / 100,
        igst: Math.round(gstr2TotalIgst * 100) / 100,
        totalItc: Math.round(totalInputGst * 100) / 100,
        totalInvoiceValue: Math.round(gstr2TotalInvoiceValue * 100) / 100,
      },
      vouchers: gstr2Vouchers,
    },
    dutiesAndTaxesSummary: taxLedgerSummaries,
  };
}

export default {
  getGstSummaryReport,
};

