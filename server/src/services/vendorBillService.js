import mongoose from 'mongoose';
import VendorBill from '../models/VendorBill.js';
import Vendor from '../models/Vendor.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import Transaction from '../models/Transaction.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import AccountingGroup from '../models/AccountingGroup.js';
import AuditLog from '../models/AuditLog.js';
import { cancelVoucher, processAndValidateEntries, resolveRequestedStatus } from './voucherService.js';
import { ensureTdsPayableLedger } from './tdsConfigurationService.js';
import { calculateApplicableTds } from './tdsCalculationEngine.js';
import {
  resolveVendorPartyType,
  validatePanNumber,
} from './tdsComplianceCatalog.js';
import { getOutstandingReport } from './outstandingService.js';
import { checkVoucherBudgetImpact } from './budgetService.js';
import { validateNarration } from '../utils/narrationValidator.js';
import { escapeRegex } from '../utils/regex.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { requireMoney } from '../utils/money.js';
import {
  round2,
  resolveSupplyType,
  getFinancialYearBounds,
  validateCompanyBranchAndDate,
  resolveVoucherTypeByCategory,
  resolveGstLedgers,
  computeLineItemsAndTaxes,
  getNextInvoiceOrBillNumber,
  sanitizeAttachment,
  runAtomicTransaction,
  enrichDocumentsWithSettlementStatus,
  billingError,
  resolveCounterLedger,
  assertItemLedgers,
  groupItemsByLedger,
  inheritDraftSupply,
  resolveDueDate,
  assertVoucherNumberFree,
  trailingNumber,
} from './invoiceBillingHelper.js';
import { resolveInvoiceAllocation } from '../config/billAllocation.js';

const SOURCE_DOCUMENT = 'vendorBill';

/**
 * Resolve Vendor ledger + optional Vendor master record.
 */
async function resolveVendorLedgerAndMaster(companyId, vendorLedgerId) {
  if (!vendorLedgerId || !mongoose.Types.ObjectId.isValid(vendorLedgerId)) {
    const err = new Error('Valid Vendor / Creditor ledger selection is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const ledger = await Ledger.findOne({ _id: vendorLedgerId, company: companyId })
    .populate('group', 'name nature')
    .lean();

  if (!ledger) {
    const err = new Error('Selected Vendor / Creditor ledger does not belong to this company.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const accType = (ledger.accountType || '').toLowerCase();
  const gName = (ledger.group?.name || '').toLowerCase();
  const isCreditorOrVendor =
    accType === 'vendor' ||
    gName.includes('creditor') ||
    gName.includes('vendor') ||
    gName.includes('payable') ||
    gName.includes('supplier');

  if (!isCreditorOrVendor) {
    const err = new Error(`Ledger "${ledger.name}" is not a Vendor / Sundry Creditor ledger.`);
    err.code = 'INVALID_PARTY_LEDGER';
    err.statusCode = 400;
    throw err;
  }

  const vendorMaster = await Vendor.findOne({
    companyId,
    linkedLedgerId: ledger._id,
  }).lean();

  return { ledger, vendorMaster };
}

/**
 * Calculate previous cumulative purchases for a vendor in the current Financial Year
 * across posted VendorBills and direct Purchase Vouchers (excluding linked VendorBill vouchers to avoid double counting).
 * `undeducted` is the part of the bills under this section on which no TDS was deducted yet.
 */
async function getVendorFyCumulativePurchases({
  companyId,
  vendorLedgerId,
  billDate,
  financialYearFrom,
  rule,
  excludeBillId = null,
}) {
  const { start: fyStart, end: fyEnd } = getFinancialYearBounds(billDate, financialYearFrom);

  const billMatch = {
    company: new mongoose.Types.ObjectId(companyId),
    vendorLedger: new mongoose.Types.ObjectId(vendorLedgerId),
    status: 'posted',
    billDate: { $gte: fyStart, $lte: fyEnd },
  };
  if (excludeBillId && mongoose.Types.ObjectId.isValid(excludeBillId)) {
    billMatch._id = { $ne: new mongoose.Types.ObjectId(excludeBillId) };
  }

  const postedBills = await VendorBill.find(billMatch)
    .select('taxableTotal otherCharges gstTotal totalAmount isRcm voucher tdsConfiguration tdsSection tdsBaseAmount')
    .lean();

  const linkedVoucherIds = new Set(
    postedBills.filter((b) => b.voucher).map((b) => b.voucher.toString())
  );

  const includeGst =
    rule?.gstTreatment === 'Include GST in TDS Calculation' ||
    (rule?.gstTreatment !== 'Exclude GST from TDS Calculation' && rule?.calculationBase !== 'Before GST');

  let cumulative = 0;
  let sectionTotal = 0;
  let sectionDeducted = 0;
  for (const b of postedBills) {
    const base = round2((b.taxableTotal || 0) + (b.otherCharges || 0));
    const eligible = round2(includeGst && !b.isRcm ? base + (b.gstTotal || 0) : base);
    cumulative = round2(cumulative + eligible);
    if (isSameTdsSection(b, rule)) {
      sectionTotal = round2(sectionTotal + eligible);
      sectionDeducted = round2(sectionDeducted + (b.tdsBaseAmount || 0));
    }
  }

  // Also include any direct Purchase Vouchers not created via VendorBill
  const directVouchers = await Voucher.find({
    company: new mongoose.Types.ObjectId(companyId),
    status: 'posted',
    date: { $gte: fyStart, $lte: fyEnd },
    'entries.ledger': new mongoose.Types.ObjectId(vendorLedgerId),
  })
    .populate('voucherType', 'category')
    .lean();

  for (const v of directVouchers) {
    if (linkedVoucherIds.has(v._id.toString())) continue;
    if ((v.voucherType?.category || '').toLowerCase() !== 'purchase') continue;

    const gross = round2(v.totalCredit || v.docValue || 0);
    const gst = round2(v.taxAmount || 0);
    cumulative = round2(cumulative + (includeGst ? gross : Math.max(0, gross - gst)));
  }

  return { cumulative, undeducted: Math.max(0, round2(sectionTotal - sectionDeducted)) };
}

const compactSection = (section) => String(section || '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** True when a bill or advance voucher carries TDS under the same rule or section. */
function isSameTdsSection(doc, rule) {
  if (doc.tdsConfiguration && String(doc.tdsConfiguration) === String(rule._id)) return true;
  const docSection = compactSection(doc.tdsSection);
  const ruleSection = compactSection(rule.tdsNature);
  return Boolean(docSection && ruleSection) && (docSection.startsWith(ruleSection) || ruleSection.startsWith(docSection));
}

/**
 * TDS already deducted on the vendor's open advances under the same section and not yet
 * credited to another posted bill. Tax is due once, on payment or on credit, whichever is earlier.
 */
async function getOpenAdvanceTds({ companyId, vendorLedgerId, billDate, rule, excludeBillId = null }) {
  const endOfBillDay = new Date(billDate);
  endOfBillDay.setHours(23, 59, 59, 999);

  const advances = await Voucher.find({
    company: companyId,
    party: vendorLedgerId,
    status: 'posted',
    isAdvance: true,
    tdsDeductedOnAdvance: { $gt: 0 },
    advanceRemaining: { $gt: 0 },
    date: { $lte: endOfBillDay },
  })
    .select('voucherNumber date tdsConfiguration tdsSection tdsDeductedOnAdvance grossAdvanceAmount docValue advanceRemaining')
    .sort({ date: 1, createdAt: 1 })
    .lean();
  const sameSection = advances.filter((adv) => isSameTdsSection(adv, rule));
  if (sameSection.length === 0) return [];

  const creditedBills = await VendorBill.find({
    company: companyId,
    status: 'posted',
    'tdsAdvanceCredits.advanceVoucher': { $in: sameSection.map((adv) => adv._id) },
    ...(excludeBillId ? { _id: { $ne: excludeBillId } } : {}),
  })
    .select('tdsAdvanceCredits')
    .lean();
  const credited = new Map();
  for (const credit of creditedBills.flatMap((bill) => bill.tdsAdvanceCredits || [])) {
    const key = String(credit.advanceVoucher);
    credited.set(key, round2((credited.get(key) || 0) + (credit.amount || 0)));
  }

  return sameSection
    .map((adv) => {
      const gross = Number(adv.grossAdvanceAmount) || Number(adv.docValue) || 0;
      const openShare = gross > 0 ? Math.min(1, adv.advanceRemaining / gross) : 1;
      const available = Math.min(
        round2(adv.tdsDeductedOnAdvance * openShare),
        round2(adv.tdsDeductedOnAdvance - (credited.get(String(adv._id)) || 0))
      );
      return { advanceVoucher: adv._id, voucherNumber: adv.voucherNumber, amount: Math.max(0, available) };
    })
    .filter((adv) => adv.amount > 0);
}

/** Spread a TDS credit over the advances, oldest first. */
function takeAdvanceCredits(openAdvances, limit) {
  let remaining = round2(limit);
  const credits = [];
  for (const adv of openAdvances) {
    const amount = Math.min(adv.amount, remaining);
    if (amount <= 0) break;
    credits.push({ ...adv, amount: round2(amount) });
    remaining = round2(remaining - amount);
  }
  return credits;
}

/** Rate rows of a rule may distinguish individuals/HUF from companies and other parties. */
function resolvePartyRate(rule, partyType) {
  const pattern =
    partyType === 'Individual / HUF'
      ? /individual|huf|\bind\b/i
      : partyType === 'Company / Firm / Other'
        ? /company|firm|other|\both\b/i
        : null;
  const row =
    pattern &&
    (rule.taxDetails || []).find(
      (t) =>
        t.status === 'active' &&
        !/non.?pan|no.?pan/i.test(`${t.taxId} ${t.taxDescription}`) &&
        pattern.test(`${t.taxId} ${t.taxDescription}`)
    );
  return row ? Number(row.tdsPercentage) : Number(rule.tdsPercentage);
}

function assertRuleValidOnDate(rule, billDate) {
  const day = new Date(billDate).toISOString().slice(0, 10);
  const from = rule.effectiveFrom ? new Date(rule.effectiveFrom).toISOString().slice(0, 10) : '';
  const to = rule.effectiveTo ? new Date(rule.effectiveTo).toISOString().slice(0, 10) : '';
  if ((from && day < from) || (to && day > to)) {
    throw billingError(
      `TDS rule "${rule.ruleName}" is valid ${from ? `from ${from}` : ''}${to ? ` to ${to}` : ''} and cannot be used for a bill dated ${day}.`,
      'TDS_RULE_NOT_EFFECTIVE'
    );
  }
}

function readTdsOverride(value, savedValue, read) {
  if (value === undefined) return savedValue ?? null;
  if (value === null || value === '') return null;
  return read(value);
}

/**
 * Work out every TDS value of a bill: calculated amount, credit for TDS already deducted on
 * advances, and the amount typed by hand (kept on the draft so that posting uses it too).
 */
async function resolveBillTds(companyId, { data, existing, vendorLedger, billDate, calc, isRcm, vendorGrossPayable }) {
  const applicable = data.tdsApplicable !== undefined ? Boolean(data.tdsApplicable) : Boolean(existing?.tdsApplicable);
  const none = {
    tdsApplicable: false,
    tdsConfiguration: null,
    tdsSection: '',
    tdsRate: 0,
    tdsBaseAmount: 0,
    tdsAmount: 0,
    tdsPayableLedger: null,
    tdsCalculationDetails: null,
    tdsAmountOverride: null,
    tdsRateOverride: null,
    tdsAdvanceCredit: 0,
    tdsAdvanceCredits: [],
  };
  if (!applicable) return none;

  const configId = data.tdsConfiguration !== undefined ? data.tdsConfiguration : existing?.tdsConfiguration;
  if (!configId || !mongoose.Types.ObjectId.isValid(configId)) {
    throw billingError('Select a TDS rule or switch off TDS for this bill.', 'TDS_RULE_REQUIRED');
  }

  const preview = await previewVendorBillTds(companyId, {
    vendorLedger: vendorLedger._id,
    tdsConfiguration: configId,
    billDate,
    taxableAmount: round2(calc.taxableTotal + calc.otherCharges),
    gstAmount: calc.gstTotal,
    isRcm,
    excludeBillId: existing?._id || null,
  });

  const ruleChanged = Boolean(existing) && String(existing.tdsConfiguration || '') !== String(configId);
  const amountOverride = readTdsOverride(
    data.tdsAmountOverride,
    ruleChanged ? null : existing?.tdsAmountOverride,
    (value) => requireMoney(value, 'TDS amount')
  );
  const rateOverride = readTdsOverride(
    data.tdsRateOverride,
    ruleChanged ? null : existing?.tdsRateOverride,
    (value) => requireMoney(value, 'TDS rate')
  );
  if (amountOverride !== null && !preview.details.allowManualOverride) {
    throw billingError('This TDS rule does not allow the amount to be changed by hand.', 'TDS_OVERRIDE_NOT_ALLOWED');
  }
  if (rateOverride !== null && rateOverride > 100) {
    throw billingError('TDS rate must be between 0 and 100.', 'INVALID_TDS_RATE');
  }

  const isManual = amountOverride !== null;
  const tdsAmount = isManual ? amountOverride : preview.tdsAmount;
  if (tdsAmount > vendorGrossPayable) {
    throw billingError('TDS amount cannot exceed the gross vendor payable amount.', 'INVALID_TDS_AMOUNT');
  }
  // With a typed amount, only the part it leaves out counts as covered by the advances
  const credits = isManual
    ? takeAdvanceCredits(preview.tdsAdvanceCredits, Math.max(0, preview.tdsGrossAmount - amountOverride))
    : preview.tdsAdvanceCredits;

  return {
    tdsApplicable: true,
    tdsConfiguration: configId,
    tdsSection: preview.tdsSection,
    tdsRate: isManual && rateOverride !== null ? rateOverride : preview.tdsRate,
    tdsBaseAmount: preview.tdsBaseAmount,
    tdsAmount,
    tdsPayableLedger: preview.tdsPayableLedger?._id || null,
    tdsCalculationDetails: preview.details,
    tdsAmountOverride: amountOverride,
    tdsRateOverride: isManual ? rateOverride : null,
    tdsAdvanceCredit: round2(credits.reduce((sum, credit) => sum + credit.amount, 0)),
    tdsAdvanceCredits: credits,
  };
}

/**
 * Compute applicable TDS from TdsConfiguration master & tdsCalculationEngine.
 */
export async function previewVendorBillTds(companyId, payload = {}) {
  const {
    vendorLedger: vendorLedgerId,
    tdsConfiguration: tdsConfigId,
    billDate,
    taxableAmount = 0,
    gstAmount = 0,
    isRcm = false,
    excludeBillId = null,
  } = payload;

  if (!tdsConfigId || !mongoose.Types.ObjectId.isValid(tdsConfigId)) {
    return {
      tdsApplicable: false,
      tdsAmount: 0,
      tdsRate: 0,
      tdsBaseAmount: 0,
      tdsSection: '',
      tdsPayableLedger: null,
      details: null,
    };
  }

  const [company, rule] = await Promise.all([
    validateCompanyBranchAndDate(companyId, null, billDate).then((r) => r.company),
    TdsConfiguration.findOne({ _id: tdsConfigId, company: companyId, status: 'active' })
      .populate('tdsPayableLedger', 'name code')
      .populate('tdsAccount', 'name code')
      .lean(),
  ]);

  if (!rule) {
    const err = new Error('Selected active TDS Configuration rule not found.');
    err.code = 'TDS_RULE_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const effectiveBillDate = billDate ? new Date(billDate) : new Date();
  assertRuleValidOnDate(rule, effectiveBillDate);

  let isPanAvailable = true;
  let partyRate = Number(rule.tdsPercentage);
  let previousCumulative = 0;
  let previousUndeducted = 0;
  let openAdvances = [];

  if (vendorLedgerId && mongoose.Types.ObjectId.isValid(vendorLedgerId)) {
    const { ledger, vendorMaster } = await resolveVendorLedgerAndMaster(companyId, vendorLedgerId);
    const pan = validatePanNumber(vendorMaster?.pan || ledger.taxDetails?.panNumber || '');
    isPanAvailable = pan.isValid;
    partyRate = resolvePartyRate(rule, resolveVendorPartyType({ pan: pan.normalized, vendorMaster }));

    if (rule.applyVendorCumulativeThreshold !== false) {
      const purchases = await getVendorFyCumulativePurchases({
        companyId,
        vendorLedgerId,
        billDate: effectiveBillDate,
        financialYearFrom: company.financialYearFrom,
        rule,
        excludeBillId,
      });
      previousCumulative = purchases.cumulative;
      previousUndeducted = purchases.undeducted;
    }
    openAdvances = await getOpenAdvanceTds({
      companyId,
      vendorLedgerId,
      billDate: effectiveBillDate,
      rule,
      excludeBillId,
    });
  }

  // Resolve non-PAN rate from rule taxDetails if configured, else statutory 20%
  const nonPanDetail = (rule.taxDetails || []).find(
    (t) => t.status === 'active' && /nonpan|no.?pan/i.test(`${t.taxId} ${t.taxDescription}`)
  );
  const nonPanRate = Number(nonPanDetail?.tdsPercentage) || Number(rule.nonPanTdsPercentage) || 20;

  const effectiveGst = isRcm ? 0 : Math.max(0, Number(gstAmount) || 0);
  const tdsCalc = calculateApplicableTds({
    rule: { ...rule, tdsPercentage: partyRate },
    previousCumulativeAmount: previousCumulative,
    previousUndeductedAmount: previousUndeducted,
    taxableAmount: Math.max(0, Number(taxableAmount) || 0),
    gstAmount: effectiveGst,
    isPanAvailable,
    nonPanRate,
  });

  const tdsAdvanceCredits = takeAdvanceCredits(openAdvances, tdsCalc.tdsAmount);
  const tdsAdvanceCredit = round2(tdsAdvanceCredits.reduce((sum, credit) => sum + credit.amount, 0));

  let tdsPayableLedger = rule.tdsPayableLedger || rule.tdsAccount || null;
  if (!tdsPayableLedger) {
    tdsPayableLedger = await ensureTdsPayableLedger(companyId);
  }

  return {
    tdsApplicable: true,
    tdsConfiguration: rule._id,
    ruleName: rule.ruleName,
    tdsSection: rule.tdsNature,
    tdsRate: tdsCalc.tdsPercentage,
    tdsBaseAmount: tdsCalc.amountSubjectToTds,
    tdsGrossAmount: tdsCalc.tdsAmount,
    tdsAdvanceCredit,
    tdsAdvanceCredits,
    tdsAmount: round2(tdsCalc.tdsAmount - tdsAdvanceCredit),
    tdsPayableLedger: {
      _id: tdsPayableLedger._id || tdsPayableLedger,
      name: tdsPayableLedger.name || 'TDS Payable A/c',
      code: tdsPayableLedger.code || '',
    },
    details: {
      thresholdAmount: tdsCalc.thresholdAmount,
      previousCumulative: tdsCalc.previousCumulative,
      newCumulativeAmount: tdsCalc.newCumulativeAmount,
      thresholdExceeded: tdsCalc.thresholdExceeded,
      singleTransactionThreshold: tdsCalc.singleTransactionThreshold,
      earlierBillsIncluded: Math.max(0, round2(tdsCalc.amountSubjectToTds - tdsCalc.currentTransactionAmount)),
      calculatedTdsAmount: tdsCalc.tdsAmount,
      advanceTdsCredit: tdsAdvanceCredit,
      gstTreatmentApplied: tdsCalc.gstTreatmentApplied,
      deductionRule: rule.deductionRule || 'Exceeding Threshold',
      isNonPanRateApplied: tdsCalc.isNonPanRateApplied,
      allowManualOverride: rule.allowManualOverride !== false,
    },
  };
}

/**
 * Build balanced double-entry accounting rows for a Vendor Bill (Purchase Voucher).
 * Dr Purchase / Expense Ledger(s) (taxableTotal)
 * Dr Other Charges Ledger (otherCharges)
 * Dr Input CGST / SGST / IGST Ledgers
 * Cr Output GST (only if RCM is true)
 * Cr TDS Payable Ledger (if tdsApplicable && tdsAmount > 0)
 * Cr Vendor / Creditor Ledger (netPayableAmount)
 */
async function buildVendorBillVoucherEntries({
  companyId,
  vendorLedger,
  purchaseLedger,
  otherChargesLedger,
  processedItems,
  headerGstConfig,
  cgstTotal,
  sgstTotal,
  igstTotal,
  otherCharges,
  roundOff,
  isRcm,
  tdsApplicable,
  tdsAmount,
  tdsPayableLedgerId,
  tdsSection,
  tdsRate,
  netPayableAmount,
  billNumber,
  vendorInvoiceNumber,
}) {
  const entries = [];
  const billRefLabel = vendorInvoiceNumber ? `${billNumber} (Sup Inv: ${vendorInvoiceNumber})` : billNumber;

  // 1. Debit Purchase / Expense Ledger(s)
  for (const row of groupItemsByLedger(processedItems, 'purchaseLedger', purchaseLedger._id)) {
    entries.push({
      ledger: row.ledgerId,
      type: 'Dr',
      amount: row.amount,
      narration: `Purchase / Expense for Bill ${billRefLabel}`,
      hsnCode: row.hsnCode,
      gstRate: row.gstRate,
      taxAmount: row.taxAmount,
      isRcm: Boolean(isRcm),
      rcmAmount: isRcm ? row.taxAmount : 0,
    });
  }

  // 2. Other Charges
  if (otherCharges > 0) {
    const ocLedgerId = otherChargesLedger?._id || purchaseLedger._id;
    entries.push({
      ledger: ocLedgerId,
      type: 'Dr',
      amount: otherCharges,
      narration: `Other charges on Bill ${billRefLabel}`,
    });
  }

  // 3. Input GST Ledgers (and Output GST if RCM)
  if (cgstTotal > 0 || sgstTotal > 0 || igstTotal > 0) {
    const inputLedgers = await resolveGstLedgers(companyId, 'input', headerGstConfig);

    if (cgstTotal > 0) {
      if (!inputLedgers.cgstLedger) {
        const err = new Error('Input CGST ledger not found for this company. Configure Input CGST under Duties & Taxes.');
        err.code = 'MISSING_GST_LEDGER';
        err.statusCode = 400;
        throw err;
      }
      entries.push({
        ledger: inputLedgers.cgstLedger._id,
        type: 'Dr',
        amount: cgstTotal,
        narration: `Input CGST on Bill ${billRefLabel}`,
      });
    }
    if (sgstTotal > 0) {
      if (!inputLedgers.sgstLedger) {
        const err = new Error('Input SGST ledger not found for this company. Configure Input SGST under Duties & Taxes.');
        err.code = 'MISSING_GST_LEDGER';
        err.statusCode = 400;
        throw err;
      }
      entries.push({
        ledger: inputLedgers.sgstLedger._id,
        type: 'Dr',
        amount: sgstTotal,
        narration: `Input SGST on Bill ${billRefLabel}`,
      });
    }
    if (igstTotal > 0) {
      if (!inputLedgers.igstLedger) {
        const err = new Error('Input IGST ledger not found for this company. Configure Input IGST under Duties & Taxes.');
        err.code = 'MISSING_GST_LEDGER';
        err.statusCode = 400;
        throw err;
      }
      entries.push({
        ledger: inputLedgers.igstLedger._id,
        type: 'Dr',
        amount: igstTotal,
        narration: `Input IGST on Bill ${billRefLabel}`,
      });
    }

    if (isRcm) {
      const outputLedgers = await resolveGstLedgers(companyId, 'output', headerGstConfig);
      if (
        (cgstTotal > 0 && !outputLedgers.cgstLedger) ||
        (sgstTotal > 0 && !outputLedgers.sgstLedger) ||
        (igstTotal > 0 && !outputLedgers.igstLedger)
      ) {
        throw billingError(
          'Output GST ledgers for reverse charge were not found. Configure Output CGST, SGST and IGST under Duties & Taxes.',
          'MISSING_GST_LEDGER'
        );
      }
      if (cgstTotal > 0) {
        entries.push({
          ledger: outputLedgers.cgstLedger._id,
          type: 'Cr',
          amount: cgstTotal,
          narration: `RCM Output CGST Payable on Bill ${billRefLabel}`,
        });
      }
      if (sgstTotal > 0) {
        entries.push({
          ledger: outputLedgers.sgstLedger._id,
          type: 'Cr',
          amount: sgstTotal,
          narration: `RCM Output SGST Payable on Bill ${billRefLabel}`,
        });
      }
      if (igstTotal > 0) {
        entries.push({
          ledger: outputLedgers.igstLedger._id,
          type: 'Cr',
          amount: igstTotal,
          narration: `RCM Output IGST Payable on Bill ${billRefLabel}`,
        });
      }
    }
  }

  // 4. Round Off
  if (Math.abs(roundOff) >= 0.01) {
    entries.push({
      ledger: purchaseLedger._id,
      type: roundOff > 0 ? 'Dr' : 'Cr',
      amount: Math.abs(round2(roundOff)),
      narration: `Round-off adjustment on Bill ${billRefLabel}`,
    });
  }

  // 5. Credit TDS Payable Ledger (if applicable and > 0)
  if (tdsApplicable && tdsAmount > 0) {
    let tdsLedgerId = tdsPayableLedgerId;
    if (!tdsLedgerId) {
      const defaultTdsLedger = await ensureTdsPayableLedger(companyId);
      tdsLedgerId = defaultTdsLedger._id;
    }
    entries.push({
      ledger: tdsLedgerId,
      type: 'Cr',
      amount: tdsAmount,
      narration: `TDS u/s ${tdsSection || 'TDS'} @ ${tdsRate || 0}% on Bill ${billRefLabel}`,
    });
  }

  // 6. Credit Vendor / Creditor Ledger for Net Payable Amount
  if (netPayableAmount > 0) {
    entries.push({
      ledger: vendorLedger._id,
      type: 'Cr',
      amount: netPayableAmount,
      narration: `Net Payable against Bill ${billRefLabel}`,
    });
  }

  return entries;
}

/**
 * Get next sequential Vendor Bill number.
 */
export async function getNextVendorBillNumber(companyId, branchId = null, targetDate = new Date()) {
  const { company, parsedDate } = await validateCompanyBranchAndDate(companyId, branchId || null, targetDate);
  const purchaseVoucherType = await resolveVoucherTypeByCategory(companyId, 'Purchase');

  return await getNextInvoiceOrBillNumber({
    companyId,
    prefix: 'BILL',
    targetDate: parsedDate,
    financialYearFrom: company.financialYearFrom,
    model: VendorBill,
    numberField: 'billNumber',
    voucherTypeId: purchaseVoucherType._id,
    branchId: branchId || null,
  });
}

/**
 * Create a new Vendor Bill (Draft or Posted).
 */
export async function createVendorBill(companyId, data, userId = null) {
  return withCompanyBooksLock(companyId, () => createVendorBillLocked(companyId, data, userId));
}

async function createVendorBillLocked(companyId, data, userId) {
  const idempotencyKey = String(data.idempotencyKey || '').trim();
  if (idempotencyKey) {
    const existing = await VendorBill.findOne({ company: companyId, idempotencyKey }).lean();
    if (existing) {
      return await getVendorBillById(companyId, existing._id);
    }
  }

  const targetStatus = resolveRequestedStatus(data.status);
  const branchId = data.branch || null;
  const { company, branch, parsedDate: billDate } = await validateCompanyBranchAndDate(
    companyId,
    branchId,
    data.billDate
  );

  const narrationCheck = validateNarration(data.narration || '');
  if (!narrationCheck.isValid) {
    const err = new Error(narrationCheck.error);
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const { ledger: vendorLedger, vendorMaster } = await resolveVendorLedgerAndMaster(
    companyId,
    data.vendorLedger
  );

  const dueDate = resolveDueDate(data.dueDate, billDate, vendorLedger.defaultCreditPeriod, 'bill');
  const purchaseLedger = await resolveCounterLedger(companyId, data.purchaseLedger, 'Purchase / Expense', {
    required: true,
  });
  const otherChargesLedger = await resolveCounterLedger(companyId, data.otherChargesLedger, 'Other Charges');
  await assertItemLedgers(companyId, data.items, 'purchaseLedger', 'Purchase / Expense');

  const partyGstin = vendorMaster?.gstin || vendorLedger.taxDetails?.gstin || '';
  const partyPan = vendorMaster?.pan || vendorLedger.taxDetails?.panNumber || '';
  const partyState = vendorMaster?.state || vendorLedger.mailingDetails?.state || '';
  const supplyMeta = resolveSupplyType({
    companyState: company.state,
    companyGstin: company.gstNumber || company.gstin,
    branchState: branch?.state,
    branchGstin: branch?.gstin,
    partyState: data.placeOfSupplyState || partyState,
    partyGstin,
    explicitSupplyType: data.supplyType,
  });

  const isRcm = Boolean(data.isRcm);
  const calc = await computeLineItemsAndTaxes({
    companyId,
    items: data.items,
    headerGstConfigId: data.gstConfiguration || null,
    isGstExempt: Boolean(data.isGstExempt),
    supplyType: supplyMeta.supplyType,
    otherCharges: data.otherCharges || 0,
    roundOff: data.roundOff || 0,
  });

  if (targetStatus === 'posted' && calc.totalAmount <= 0) {
    const err = new Error('Posted vendor bill amount must be greater than zero.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Prevent duplicate supplier invoice number for the same vendor
  const vendorInvoiceNumber = String(data.vendorInvoiceNumber || '').trim();
  if (vendorInvoiceNumber) {
    const dupVendorInv = await VendorBill.findOne({
      company: companyId,
      vendorLedger: vendorLedger._id,
      vendorInvoiceNumber,
      status: { $ne: 'cancelled' },
    })
      .collation({ locale: 'en', strength: 2 })
      .lean();
    if (dupVendorInv) {
      const err = new Error(
        `Vendor invoice number "${vendorInvoiceNumber}" is already recorded for "${vendorLedger.name}". Duplicate vendor bills are prevented.`
      );
      err.code = 'DUPLICATE_VENDOR_INVOICE';
      err.statusCode = 409;
      throw err;
    }
  }

  const purchaseVoucherType = await resolveVoucherTypeByCategory(companyId, 'Purchase');

  let billNumber = String(data.billNumber || '').trim().toUpperCase();
  let numericalNumber = 0;

  if (!billNumber) {
    const seq = await getNextInvoiceOrBillNumber({
      companyId,
      prefix: 'BILL',
      targetDate: billDate,
      financialYearFrom: company.financialYearFrom,
      model: VendorBill,
      numberField: 'billNumber',
      voucherTypeId: purchaseVoucherType._id,
      branchId,
    });
    billNumber = seq.nextNumber;
    numericalNumber = seq.numericalNumber;
  } else {
    numericalNumber = trailingNumber(billNumber);

    const dupBill = await VendorBill.findOne({
      company: companyId,
      billNumber,
    })
      .collation({ locale: 'en', strength: 2 })
      .lean();
    if (dupBill) {
      const err = new Error(`Bill number "${billNumber}" already exists in this company.`);
      err.code = 'DUPLICATE_BILL_NUMBER';
      err.statusCode = 409;
      throw err;
    }

    await assertVoucherNumberFree(companyId, branchId, purchaseVoucherType, billNumber);
  }

  const vendorGrossPayable = isRcm
    ? round2(calc.taxableTotal + calc.otherCharges + calc.roundOff)
    : calc.totalAmount;
  const tds = await resolveBillTds(companyId, {
    data,
    existing: null,
    vendorLedger,
    billDate,
    calc,
    isRcm,
    vendorGrossPayable,
  });
  const netPayableAmount = round2(vendorGrossPayable - tds.tdsAmount);
  const sanitizedAttachment = sanitizeAttachment(data.attachment);

  let processedEntries = [];
  let totalDebit = 0;
  let totalCredit = 0;

  if (targetStatus === 'posted') {
    const rawEntries = await buildVendorBillVoucherEntries({
      companyId,
      vendorLedger,
      purchaseLedger,
      otherChargesLedger,
      processedItems: calc.processedItems,
      headerGstConfig: calc.headerGstConfig,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      otherCharges: calc.otherCharges,
      roundOff: calc.roundOff,
      isRcm,
      tdsApplicable: tds.tdsApplicable,
      tdsAmount: tds.tdsAmount,
      tdsPayableLedgerId: tds.tdsPayableLedger,
      tdsSection: tds.tdsSection,
      tdsRate: tds.tdsRate,
      netPayableAmount,
      billNumber,
      vendorInvoiceNumber,
    });

    const validated = await processAndValidateEntries(
      companyId,
      rawEntries,
      false,
      purchaseVoucherType.allowZeroValuedTransactions,
      purchaseVoucherType
    );
    processedEntries = validated.processedEntries;
    totalDebit = validated.totalDebit;
    totalCredit = validated.totalCredit;
  }

  const savedBill = await runAtomicTransaction(async (session) => {
    let savedVoucherId = null;
    let savedVoucherNumber = '';

    if (targetStatus === 'posted') {
      const refNum = vendorInvoiceNumber || billNumber;
      const voucherDoc = new Voucher({
        company: companyId,
        branch: branchId || null,
        voucherType: purchaseVoucherType._id,
        voucherNumber: billNumber,
        numericalNumber,
        date: billDate,
        referenceNumber: refNum,
        referenceDate: billDate,
        dueDate,
        referenceType: resolveInvoiceAllocation(data.billingType),
        docValue: netPayableAmount,
        taxAmount: calc.gstTotal,
        rcmAmount: isRcm ? calc.gstTotal : 0,
        tdsSection: tds.tdsSection,
        tdsRate: tds.tdsRate,
        tdsLedger: tds.tdsPayableLedger,
        status: 'posted',
        party: vendorLedger._id,
        allocationMethod: 'None',
        entries: processedEntries,
        narration: narrationCheck.value || `Vendor Bill #${billNumber} - ${vendorLedger.name}`,
        totalDebit,
        totalCredit,
        difference: 0,
        postedAt: new Date(),
        createdBy: userId,
        updatedBy: userId,
      });

      const savedVoucher = await voucherDoc.save(session ? { session } : {});
      savedVoucherId = savedVoucher._id;
      savedVoucherNumber = savedVoucher.voucherNumber;

      await Transaction.create(
        [
          {
            company: companyId,
            branch: branchId || null,
            date: billDate,
            type: 'purchase',
            voucherType: purchaseVoucherType._id,
            status: 'posted',
            referenceNumber: billNumber,
            description: narrationCheck.value || `Vendor Bill #${billNumber} (${vendorLedger.name})`,
            createdBy: userId,
          },
        ],
        session ? { session } : {}
      );
    }

    const billDoc = new VendorBill({
      company: companyId,
      branch: branchId || null,
      billNumber,
      numericalNumber,
      vendorInvoiceNumber,
      billDate,
      dueDate,
      billingType: resolveInvoiceAllocation(data.billingType),
      vendorLedger: vendorLedger._id,
      vendorMaster: vendorMaster?._id || null,
      vendorName: vendorLedger.name,
      vendorGstin: partyGstin,
      vendorPan: partyPan,
      vendorState: supplyMeta.placeOfSupplyState,
      vendorStateCode: supplyMeta.placeOfSupplyCode,
      purchaseLedger: purchaseLedger._id,
      placeOfSupplyState: supplyMeta.placeOfSupplyState,
      placeOfSupplyCode: supplyMeta.placeOfSupplyCode,
      supplyType: supplyMeta.supplyType,
      gstConfiguration: calc.headerGstConfig?._id || null,
      isGstExempt: Boolean(data.isGstExempt),
      isRcm,
      items: calc.processedItems,
      subtotal: calc.subtotal,
      discountTotal: calc.discountTotal,
      taxableTotal: calc.taxableTotal,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      gstTotal: calc.gstTotal,
      otherCharges: calc.otherCharges,
      otherChargesLedger: otherChargesLedger?._id || null,
      otherChargesDescription: String(data.otherChargesDescription || '').trim(),
      roundOff: calc.roundOff,
      totalAmount: calc.totalAmount,
      ...tds,
      netPayableAmount,
      narration: narrationCheck.value,
      attachment: sanitizedAttachment,
      status: targetStatus,
      voucher: savedVoucherId,
      voucherNumber: savedVoucherNumber,
      idempotencyKey,
      postedAt: targetStatus === 'posted' ? new Date() : null,
      createdBy: userId,
      updatedBy: userId,
    });

    return await billDoc.save(session ? { session } : {});
  });

  let budgetWarnings = [];
  if (targetStatus === 'posted') {
    try {
      const budgetCheck = await checkVoucherBudgetImpact(companyId, {
        date: billDate,
        branch: branchId || null,
        entries: processedEntries,
        voucherId: savedBill.voucher,
      });
      budgetWarnings = budgetCheck.warnings || [];
    } catch {}
  }

  const result = await getVendorBillById(companyId, savedBill._id);
  result.budgetWarnings = budgetWarnings;
  return result;
}

/**
 * Update a draft Vendor Bill (and optionally post it).
 */
export async function updateVendorBill(companyId, billId, data, userId = null) {
  return withCompanyBooksLock(companyId, () => updateVendorBillLocked(companyId, billId, data, userId));
}

async function updateVendorBillLocked(companyId, billId, data, userId) {
  const existing = await VendorBill.findOne({ _id: billId, company: companyId });
  if (!existing) {
    const err = new Error('Vendor bill not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (existing.status !== 'draft') {
    const err = new Error('Only draft vendor bills can be modified. Posted bills must be cancelled or adjusted via Debit Note.');
    err.code = 'IMMUTABLE_POSTED_BILL';
    err.statusCode = 400;
    throw err;
  }

  const targetStatus = data.status ? resolveRequestedStatus(data.status) : 'draft';
  const branchId = data.branch !== undefined ? (data.branch || null) : existing.branch;
  const { company, branch, parsedDate: billDate } = await validateCompanyBranchAndDate(
    companyId,
    branchId,
    data.billDate || existing.billDate
  );

  const dueDate = data.dueDate ? new Date(data.dueDate) : new Date(existing.dueDate);
  if (isNaN(dueDate.getTime()) || dueDate < billDate) {
    const err = new Error('Due date must be valid and not earlier than bill date.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const narrationCheck = validateNarration(data.narration !== undefined ? data.narration : existing.narration);
  if (!narrationCheck.isValid) {
    const err = new Error(narrationCheck.error);
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const { ledger: vendorLedger, vendorMaster } = await resolveVendorLedgerAndMaster(
    companyId,
    data.vendorLedger || existing.vendorLedger
  );

  const purchaseLedger = await resolveCounterLedger(
    companyId,
    data.purchaseLedger || existing.purchaseLedger,
    'Purchase / Expense',
    { required: true }
  );
  const otherChargesLedger = await resolveCounterLedger(
    companyId,
    data.otherChargesLedger !== undefined ? data.otherChargesLedger : existing.otherChargesLedger,
    'Other Charges'
  );
  await assertItemLedgers(companyId, data.items || existing.items, 'purchaseLedger', 'Purchase / Expense');

  const partyGstin = vendorMaster?.gstin || vendorLedger.taxDetails?.gstin || '';
  const partyPan = vendorMaster?.pan || vendorLedger.taxDetails?.panNumber || '';
  const partyState = vendorMaster?.state || vendorLedger.mailingDetails?.state || '';
  const draftSupply = inheritDraftSupply(
    existing,
    data,
    String(vendorLedger._id) !== String(existing.vendorLedger) ||
      String(branchId || '') !== String(existing.branch || '')
  );
  const supplyMeta = resolveSupplyType({
    companyState: company.state,
    companyGstin: company.gstNumber || company.gstin,
    branchState: branch?.state,
    branchGstin: branch?.gstin,
    partyState: draftSupply.placeOfSupplyState || partyState,
    partyGstin,
    explicitSupplyType: draftSupply.supplyType,
  });

  const isRcm = data.isRcm !== undefined ? Boolean(data.isRcm) : existing.isRcm;
  const calc = await computeLineItemsAndTaxes({
    companyId,
    items: data.items || existing.items,
    headerGstConfigId: data.gstConfiguration !== undefined ? data.gstConfiguration : existing.gstConfiguration,
    isGstExempt: data.isGstExempt !== undefined ? Boolean(data.isGstExempt) : existing.isGstExempt,
    supplyType: supplyMeta.supplyType,
    otherCharges: data.otherCharges !== undefined ? data.otherCharges : existing.otherCharges,
    roundOff: data.roundOff !== undefined ? data.roundOff : existing.roundOff,
    savedGstConfigIds: [existing.gstConfiguration, ...existing.items.map((item) => item.gstConfiguration)],
  });

  if (targetStatus === 'posted' && calc.totalAmount <= 0) {
    const err = new Error('Posted vendor bill amount must be greater than zero.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const vendorInvoiceNumber = String(
    data.vendorInvoiceNumber !== undefined ? data.vendorInvoiceNumber : existing.vendorInvoiceNumber
  ).trim();

  if (vendorInvoiceNumber) {
    const dupVendorInv = await VendorBill.findOne({
      _id: { $ne: existing._id },
      company: companyId,
      vendorLedger: vendorLedger._id,
      vendorInvoiceNumber,
      status: { $ne: 'cancelled' },
    })
      .collation({ locale: 'en', strength: 2 })
      .lean();
    if (dupVendorInv) {
      const err = new Error(
        `Vendor invoice number "${vendorInvoiceNumber}" is already recorded for "${vendorLedger.name}".`
      );
      err.code = 'DUPLICATE_VENDOR_INVOICE';
      err.statusCode = 409;
      throw err;
    }
  }

  const purchaseVoucherType = await resolveVoucherTypeByCategory(companyId, 'Purchase');
  const billNumber = String(data.billNumber || existing.billNumber).trim().toUpperCase();
  const dupBill = await VendorBill.findOne({
    _id: { $ne: existing._id },
    company: companyId,
    billNumber,
  })
    .collation({ locale: 'en', strength: 2 })
    .select('_id')
    .lean();
  if (dupBill) {
    throw billingError(`Bill number "${billNumber}" already exists in this company.`, 'DUPLICATE_BILL_NUMBER', 409);
  }
  await assertVoucherNumberFree(companyId, branchId, purchaseVoucherType, billNumber);
  const numericalNumber =
    billNumber === existing.billNumber ? existing.numericalNumber || 0 : trailingNumber(billNumber);

  const vendorGrossPayable = isRcm
    ? round2(calc.taxableTotal + calc.otherCharges + calc.roundOff)
    : calc.totalAmount;
  const tds = await resolveBillTds(companyId, {
    data,
    existing: existing,
    vendorLedger,
    billDate,
    calc,
    isRcm,
    vendorGrossPayable,
  });
  const netPayableAmount = round2(vendorGrossPayable - tds.tdsAmount);

  let processedEntries = [];
  let totalDebit = 0;
  let totalCredit = 0;

  if (targetStatus === 'posted') {
    const rawEntries = await buildVendorBillVoucherEntries({
      companyId,
      vendorLedger,
      purchaseLedger,
      otherChargesLedger,
      processedItems: calc.processedItems,
      headerGstConfig: calc.headerGstConfig,
      cgstTotal: calc.cgstTotal,
      sgstTotal: calc.sgstTotal,
      igstTotal: calc.igstTotal,
      otherCharges: calc.otherCharges,
      roundOff: calc.roundOff,
      isRcm,
      tdsApplicable: tds.tdsApplicable,
      tdsAmount: tds.tdsAmount,
      tdsPayableLedgerId: tds.tdsPayableLedger,
      tdsSection: tds.tdsSection,
      tdsRate: tds.tdsRate,
      netPayableAmount,
      billNumber,
      vendorInvoiceNumber,
    });
    const validated = await processAndValidateEntries(
      companyId,
      rawEntries,
      false,
      purchaseVoucherType.allowZeroValuedTransactions,
      purchaseVoucherType
    );
    processedEntries = validated.processedEntries;
    totalDebit = validated.totalDebit;
    totalCredit = validated.totalCredit;
  }

  await runAtomicTransaction(async (session) => {
    if (targetStatus === 'posted') {
      const refNum = vendorInvoiceNumber || billNumber;
      const voucherDoc = new Voucher({
        company: companyId,
        branch: branchId || null,
        voucherType: purchaseVoucherType._id,
        voucherNumber: billNumber,
        numericalNumber,
        date: billDate,
        referenceNumber: refNum,
        referenceDate: billDate,
        dueDate,
        referenceType: resolveInvoiceAllocation(data.billingType, existing.billingType),
        docValue: netPayableAmount,
        taxAmount: calc.gstTotal,
        rcmAmount: isRcm ? calc.gstTotal : 0,
        tdsSection: tds.tdsSection,
        tdsRate: tds.tdsRate,
        tdsLedger: tds.tdsPayableLedger,
        status: 'posted',
        party: vendorLedger._id,
        allocationMethod: 'None',
        entries: processedEntries,
        narration: narrationCheck.value || `Vendor Bill #${billNumber} - ${vendorLedger.name}`,
        totalDebit,
        totalCredit,
        difference: 0,
        postedAt: new Date(),
        createdBy: existing.createdBy || userId,
        updatedBy: userId,
      });

      const savedVoucher = await voucherDoc.save(session ? { session } : {});
      existing.voucher = savedVoucher._id;
      existing.voucherNumber = savedVoucher.voucherNumber;
      existing.postedAt = new Date();

      await Transaction.create(
        [
          {
            company: companyId,
            branch: branchId || null,
            date: billDate,
            type: 'purchase',
            voucherType: purchaseVoucherType._id,
            status: 'posted',
            referenceNumber: billNumber,
            description: narrationCheck.value || `Vendor Bill #${billNumber} (${vendorLedger.name})`,
            createdBy: userId,
          },
        ],
        session ? { session } : {}
      );
    }

    existing.branch = branchId || null;
    existing.billNumber = billNumber;
    existing.numericalNumber = numericalNumber;
    existing.vendorInvoiceNumber = vendorInvoiceNumber;
    existing.billDate = billDate;
    existing.dueDate = dueDate;
    existing.billingType = resolveInvoiceAllocation(data.billingType, existing.billingType);
    existing.vendorLedger = vendorLedger._id;
    existing.vendorMaster = vendorMaster?._id || null;
    existing.vendorName = vendorLedger.name;
    existing.vendorGstin = partyGstin;
    existing.vendorPan = partyPan;
    existing.vendorState = supplyMeta.placeOfSupplyState;
    existing.vendorStateCode = supplyMeta.placeOfSupplyCode;
    existing.purchaseLedger = purchaseLedger._id;
    existing.placeOfSupplyState = supplyMeta.placeOfSupplyState;
    existing.placeOfSupplyCode = supplyMeta.placeOfSupplyCode;
    existing.supplyType = supplyMeta.supplyType;
    existing.gstConfiguration = calc.headerGstConfig?._id || null;
    existing.isGstExempt = data.isGstExempt !== undefined ? Boolean(data.isGstExempt) : existing.isGstExempt;
    existing.isRcm = isRcm;
    existing.items = calc.processedItems;
    existing.subtotal = calc.subtotal;
    existing.discountTotal = calc.discountTotal;
    existing.taxableTotal = calc.taxableTotal;
    existing.cgstTotal = calc.cgstTotal;
    existing.sgstTotal = calc.sgstTotal;
    existing.igstTotal = calc.igstTotal;
    existing.gstTotal = calc.gstTotal;
    existing.otherCharges = calc.otherCharges;
    existing.otherChargesLedger = otherChargesLedger?._id || null;
    existing.otherChargesDescription = String(
      data.otherChargesDescription !== undefined ? data.otherChargesDescription : existing.otherChargesDescription
    ).trim();
    existing.roundOff = calc.roundOff;
    existing.totalAmount = calc.totalAmount;
    existing.set(tds);
    existing.netPayableAmount = netPayableAmount;
    existing.narration = narrationCheck.value;
    if (data.attachment !== undefined) {
      existing.attachment = sanitizeAttachment(data.attachment);
    }
    existing.status = targetStatus;
    existing.updatedBy = userId;

    await existing.save(session ? { session } : {});
  });

  return await getVendorBillById(companyId, existing._id);
}

/**
 * Post an existing Draft Vendor Bill (idempotent if already posted).
 */
export async function postVendorBill(companyId, billId, userId = null) {
  return withCompanyBooksLock(companyId, () => postVendorBillLocked(companyId, billId, userId));
}

async function postVendorBillLocked(companyId, billId, userId) {
  const existing = await VendorBill.findOne({ _id: billId, company: companyId });
  if (!existing) {
    const err = new Error('Vendor bill not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (existing.status === 'posted' && existing.voucher) {
    return await getVendorBillById(companyId, existing._id);
  }

  if (existing.status === 'cancelled') {
    const err = new Error('Cannot post a cancelled vendor bill.');
    err.code = 'CANNOT_POST_CANCELLED';
    err.statusCode = 400;
    throw err;
  }

  return await updateVendorBill(companyId, billId, { status: 'posted' }, userId);
}

/** Cancels the bill's voucher, which also frees payments and advances settled against it. */
async function takeBillVoucherOutOfBooks(companyId, bill, reason, userId) {
  if (!bill.voucher) return;
  const active = await Voucher.exists({ _id: bill.voucher, company: companyId, status: { $ne: 'cancelled' } });
  if (active) {
    await cancelVoucher(companyId, bill.voucher, reason, userId, { sourceDocument: SOURCE_DOCUMENT });
  }
}

/**
 * Cancel a Vendor Bill together with its linked Purchase Voucher & Transaction.
 */
export async function cancelVendorBill(companyId, billId, reason, userId = null) {
  return withCompanyBooksLock(companyId, () => cancelVendorBillLocked(companyId, billId, reason, userId));
}

async function cancelVendorBillLocked(companyId, billId, reason, userId) {
  if (!reason || !String(reason).trim()) {
    const err = new Error('Cancellation reason is required.');
    err.code = 'CANCELLATION_REASON_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  const bill = await VendorBill.findOne({ _id: billId, company: companyId });
  if (!bill) {
    const err = new Error('Vendor bill not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (bill.status === 'cancelled') {
    const err = new Error('Vendor bill is already cancelled.');
    err.code = 'ALREADY_CANCELLED';
    err.statusCode = 400;
    throw err;
  }

  await takeBillVoucherOutOfBooks(companyId, bill, String(reason).trim(), userId);

  bill.status = 'cancelled';
  bill.cancelledAt = new Date();
  bill.cancelledBy = userId;
  bill.cancellationReason = String(reason).trim();
  bill.updatedBy = userId;
  await bill.save();

  return await getVendorBillById(companyId, bill._id);
}

/**
 * Delete a Draft Vendor Bill.
 */
export async function deleteVendorBill(companyId, billId, isSuperAdmin = false, userId = null) {
  return withCompanyBooksLock(companyId, () => deleteVendorBillLocked(companyId, billId, isSuperAdmin, userId));
}

async function deleteVendorBillLocked(companyId, billId, isSuperAdmin, userId) {
  const bill = await VendorBill.findOne({ _id: billId, company: companyId });
  if (!bill) {
    const err = new Error('Vendor bill not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (bill.status !== 'draft' && !isSuperAdmin) {
    const err = new Error('Only draft vendor bills can be deleted. Posted bills must be cancelled.');
    err.code = 'CANNOT_DELETE_POSTED';
    err.statusCode = 403;
    throw err;
  }

  await takeBillVoucherOutOfBooks(companyId, bill, 'Vendor bill deleted', userId);
  const voucher = bill.voucher
    ? await Voucher.findOne({ _id: bill.voucher, company: companyId }).select('branch voucherType voucherNumber').lean()
    : null;

  await runAtomicTransaction(async (session) => {
    if (voucher) {
      await Voucher.deleteOne({ _id: voucher._id, company: companyId }, session ? { session } : {});
      await Transaction.deleteMany(
        {
          company: companyId,
          branch: voucher.branch || null,
          voucherType: voucher.voucherType,
          referenceNumber: voucher.voucherNumber,
        },
        session ? { session } : {}
      );
    }
    await VendorBill.deleteOne({ _id: bill._id, company: companyId }, session ? { session } : {});
  });

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId || null,
      action: 'VENDOR_BILL_DELETED',
      targetType: 'VendorBill',
      targetId: bill._id,
      targetName: bill.billNumber,
      details: { status: bill.status, netPayableAmount: bill.netPayableAmount },
    });
  } catch (auditErr) {
    console.warn('Failed to record AuditLog on vendor bill delete:', auditErr.message);
  }

  return { deleted: true, billId: bill._id, billNumber: bill.billNumber };
}

/**
 * List Vendor Bills + Live Settlement Status + AP Summary KPIs.
 */
export async function listVendorBills(companyId, query = {}) {
  const compId = new mongoose.Types.ObjectId(companyId);
  const {
    search = '',
    branch = '',
    status = 'ALL',
    tab = 'ALL',
    fromDate = '',
    toDate = '',
    vendorLedger = '',
    page = 1,
    limit = 50,
  } = query;

  const filter = { company: compId };

  if (query._branchScope?.isFiltered) {
    filter.branch = query._branchScope.mongoFilter;
  } else if (branch && branch !== 'ALL' && mongoose.Types.ObjectId.isValid(branch)) {
    filter.branch = new mongoose.Types.ObjectId(branch);
  }
  if (vendorLedger && mongoose.Types.ObjectId.isValid(vendorLedger)) {
    filter.vendorLedger = new mongoose.Types.ObjectId(vendorLedger);
  }
  if (fromDate || toDate) {
    filter.billDate = {};
    if (fromDate) filter.billDate.$gte = new Date(fromDate);
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      filter.billDate.$lte = end;
    }
  }
  const safeSearch = escapeRegex(search);
  if (safeSearch) {
    const rx = new RegExp(safeSearch, 'i');
    filter.$or = [
      { billNumber: rx },
      { vendorInvoiceNumber: rx },
      { vendorName: rx },
      { vendorGstin: rx },
      { narration: rx },
    ];
  }

  const rawDocs = await VendorBill.find(filter)
    .populate('branch', 'name code state gstin')
    .populate('vendorLedger', 'name code accountType creditPeriod creditLimit')
    .populate('purchaseLedger', 'name code')
    .populate('gstConfiguration', 'taxCode taxName gstRate')
    .populate('tdsConfiguration', 'ruleName tdsNature tdsPercentage')
    .populate('tdsPayableLedger', 'name code')
    .populate('voucher', 'voucherNumber status')
    .sort({ billDate: -1, createdAt: -1 })
    .lean();

  const enriched = await enrichDocumentsWithSettlementStatus(
    companyId,
    rawDocs,
    'vendorLedger',
    'netPayableAmount'
  );

  const tabCounts = {
    ALL: enriched.filter((d) => d.paymentStatus !== 'Cancelled').length,
    PENDING: enriched.filter((d) => d.status === 'posted' && (d.paymentStatus === 'Pending' || d.paymentStatus === 'Partial')).length,
    OVERDUE: enriched.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue').length,
    SETTLED: enriched.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid').length,
    DRAFT: enriched.filter((d) => d.status === 'draft').length,
    CANCELLED: enriched.filter((d) => d.paymentStatus === 'Cancelled').length,
  };

  let filtered = enriched;
  const upperTab = String(tab || 'ALL').toUpperCase();
  const upperStatus = String(status || 'ALL').toUpperCase();

  if (upperTab === 'PENDING') {
    filtered = filtered.filter((d) => d.status === 'posted' && (d.paymentStatus === 'Pending' || d.paymentStatus === 'Partial'));
  } else if (upperTab === 'OVERDUE') {
    filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue');
  } else if (upperTab === 'SETTLED') {
    filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid');
  } else if (upperTab === 'DRAFT') {
    filtered = filtered.filter((d) => d.status === 'draft');
  } else if (upperTab === 'CANCELLED') {
    filtered = filtered.filter((d) => d.paymentStatus === 'Cancelled');
  }

  if (upperStatus !== 'ALL') {
    if (upperStatus === 'UNPAID' || upperStatus === 'PENDING') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Pending');
    } else if (upperStatus === 'PARTIAL') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Partial');
    } else if (upperStatus === 'OVERDUE') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Overdue');
    } else if (upperStatus === 'PAID') {
      filtered = filtered.filter((d) => d.status === 'posted' && d.paymentStatus === 'Paid');
    } else if (upperStatus === 'DRAFT') {
      filtered = filtered.filter((d) => d.status === 'draft');
    } else if (upperStatus === 'CANCELLED') {
      filtered = filtered.filter((d) => d.paymentStatus === 'Cancelled');
    }
  }

  const numPage = Math.max(1, parseInt(page, 10) || 1);
  const numLimit = Math.max(1, parseInt(limit, 10) || 50);
  const total = filtered.length;
  const paginated = filtered.slice((numPage - 1) * numLimit, numPage * numLimit);

  let apSummary = {
    totalPayables: 0,
    notDueAmount: 0,
    overdueAmount: 0,
    disbursementsMtd: 0,
  };

  try {
    const outReport = await getOutstandingReport(companyId, { type: 'payable' });
    apSummary.totalPayables = round2(outReport?.summary?.totalOutstanding || 0);
    apSummary.notDueAmount = round2(outReport?.summary?.notDueAmount || 0);
    apSummary.overdueAmount = round2(outReport?.summary?.overdueAmount || 0);

    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const creditorLedgers = await Ledger.find({
      company: compId,
      isActive: true,
      accountType: 'Vendor',
    }).select('_id').lean();
    const creditorGroupIds = (
      await AccountingGroup.find({ company: compId, name: /^(sundry creditors|creditors|vendors)/i }).select('_id').lean()
    ).map((g) => g._id);
    const groupLedgers = creditorGroupIds.length
      ? await Ledger.find({ company: compId, group: { $in: creditorGroupIds } }).select('_id').lean()
      : [];
    const vendorLedgerIdSet = new Set([
      ...creditorLedgers.map((l) => l._id.toString()),
      ...groupLedgers.map((l) => l._id.toString()),
    ]);

    if (vendorLedgerIdSet.size > 0) {
      const mtdVouchers = await Voucher.find({
        company: compId,
        status: 'posted',
        date: { $gte: monthStart, $lte: now },
        'entries.ledger': { $in: Array.from(vendorLedgerIdSet).map((id) => new mongoose.Types.ObjectId(id)) },
      })
        .populate('voucherType', 'category')
        .lean();

      let disbursements = 0;
      for (const v of mtdVouchers) {
        const cat = (v.voucherType?.category || '').toLowerCase();
        if (cat === 'payment' || cat === 'debit note') {
          for (const e of v.entries || []) {
            if (e.type === 'Dr' && vendorLedgerIdSet.has((e.ledger?._id || e.ledger).toString())) {
              disbursements += Number(e.amount) || 0;
            }
          }
        }
      }
      apSummary.disbursementsMtd = round2(disbursements);
    }
  } catch (e) {
    console.warn('AP KPI calculation note:', e.message);
  }

  return {
    bills: paginated,
    tabCounts,
    summary: apSummary,
    pagination: {
      total,
      page: numPage,
      limit: numLimit,
      totalPages: Math.ceil(total / numLimit) || 1,
    },
  };
}

/**
 * Get single Vendor Bill by ID with live settlement status.
 */
export async function getVendorBillById(companyId, billId) {
  if (!mongoose.Types.ObjectId.isValid(billId)) {
    const err = new Error('Invalid vendor bill ID.');
    err.code = 'INVALID_ID';
    err.statusCode = 400;
    throw err;
  }

  const doc = await VendorBill.findOne({ _id: billId, company: companyId })
    .populate('branch', 'name code state gstin')
    .populate('vendorLedger', 'name code accountType mailingDetails taxDetails creditPeriod creditLimit')
    .populate('vendorMaster', 'vendorCode vendorName gstin pan state tdsApplicable tdsSection tdsRate')
    .populate('purchaseLedger', 'name code')
    .populate('otherChargesLedger', 'name code')
    .populate('gstConfiguration', 'taxCode taxName gstRate cgstRate sgstRate igstRate isRcmApplicable')
    .populate('tdsConfiguration', 'ruleName tdsNature tdsPercentage thresholdAmount gstTreatment deductionRule')
    .populate('tdsPayableLedger', 'name code')
    .populate('voucher', 'voucherNumber status date entries totalDebit totalCredit')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email')
    .lean();

  if (!doc) {
    const err = new Error('Vendor bill not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const [enriched] = await enrichDocumentsWithSettlementStatus(
    companyId,
    [doc],
    'vendorLedger',
    'netPayableAmount'
  );
  return enriched;
}
