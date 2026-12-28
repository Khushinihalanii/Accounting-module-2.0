import mongoose from 'mongoose';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import Vendor from '../models/Vendor.js';
import Contractor from '../models/Contractor.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import TdsConfiguration from '../models/TdsConfiguration.js';
import VendorBill from '../models/VendorBill.js';
import AuditLog from '../models/AuditLog.js';
import {
  ensureTdsPayableLedger,
  seedCompanyDefaultTdsRules,
} from './tdsConfigurationService.js';
import { calculateAdvanceTds } from './tdsCalculationEngine.js';
import {
  getFinancialYearInfo,
  getStatutorySectionsForDate,
  validateTdsSectionForDate,
  validatePanNumber,
  resolveVendorPartyType,
  isLegacy1961Section,
  is2025ActSection,
} from './tdsComplianceCatalog.js';
import {
  createVoucher,
  postVoucher,
  getCompanyGroupMap,
  isCashOrBankLedger,
  resolveRequestedStatus,
} from './voucherService.js';
import { executeManualBillAllocation } from './billAllocationService.js';
import { requireMoney } from '../utils/money.js';
import { BILL_ALLOCATION } from '../config/billAllocation.js';

const round2 = (val) => Math.round((Number(val) || 0) * 100) / 100;

/**
 * Resolve Vendor Ledger, Vendor Master, Contractor Master, PAN status, Party Type, and FY Cumulative Payments.
 */
export async function resolveVendorComplianceContext(
  companyId,
  {
    vendorLedgerId,
    date = new Date(),
    explicitPartyType = '',
    vendorPanOverride = '',
    excludeVoucherId = null,
  } = {}
) {
  const fy = getFinancialYearInfo(date);
  const company = await Company.findById(companyId).select('name financialYearFrom').lean();
  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (!vendorLedgerId || !mongoose.Types.ObjectId.isValid(vendorLedgerId)) {
    return {
      company,
      fy,
      ledger: null,
      vendorMaster: null,
      contractorMaster: null,
      pan: validatePanNumber(vendorPanOverride),
      partyType: resolveVendorPartyType({ explicitPartyType, pan: vendorPanOverride }),
      priorCumulativeAmount: 0,
    };
  }

  const ledger = await Ledger.findOne({ _id: vendorLedgerId, company: companyId })
    .populate('group', 'name nature')
    .lean();

  if (!ledger) {
    const err = new Error('Selected Vendor ledger not found for this company.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const accType = (ledger.accountType || '').toLowerCase();
  const gName = (ledger.group?.name || '').toLowerCase();
  const isPayableParty =
    accType === 'vendor' ||
    gName.includes('creditor') ||
    gName.includes('vendor') ||
    gName.includes('payable') ||
    gName.includes('supplier') ||
    gName.includes('contractor');

  if (!isPayableParty) {
    const err = new Error(`Ledger "${ledger.name}" is not a Vendor / Contractor / Sundry Creditor ledger.`);
    err.code = 'INVALID_PARTY_LEDGER';
    err.statusCode = 400;
    throw err;
  }

  const [vendorMaster, contractorMaster] = await Promise.all([
    Vendor.findOne({ companyId, linkedLedgerId: ledger._id }).lean(),
    Contractor.findOne({ companyId, linkedLedgerId: ledger._id }).lean(),
  ]);

  const rawPan = vendorPanOverride || vendorMaster?.pan || contractorMaster?.panNumber || ledger.taxDetails?.panNumber || '';
  const pan = validatePanNumber(rawPan);
  const partyType = resolveVendorPartyType({
    explicitPartyType,
    pan: pan.normalized,
    vendorMaster,
    contractorMaster,
  });

  // Compute prior FY cumulative posted payments/bills for this vendor
  const billMatch = {
    company: new mongoose.Types.ObjectId(companyId),
    vendorLedger: ledger._id,
    status: 'posted',
    billDate: { $gte: fy.fyStart, $lte: fy.fyEnd },
  };
  const postedBills = await VendorBill.find(billMatch)
    .select('taxableTotal otherCharges gstTotal totalAmount voucher')
    .lean();
  const billVoucherIds = new Set(postedBills.filter((b) => b.voucher).map((b) => b.voucher.toString()));

  let priorCumulative = 0;
  for (const b of postedBills) {
    priorCumulative = round2(priorCumulative + (Number(b.totalAmount) || 0));
  }

  const voucherMatch = {
    company: new mongoose.Types.ObjectId(companyId),
    status: 'posted',
    date: { $gte: fy.fyStart, $lte: fy.fyEnd },
    $or: [{ party: ledger._id }, { 'entries.ledger': ledger._id }],
  };
  if (excludeVoucherId && mongoose.Types.ObjectId.isValid(excludeVoucherId)) {
    voucherMatch._id = { $ne: new mongoose.Types.ObjectId(excludeVoucherId) };
  }

  const postedVouchers = await Voucher.find(voucherMatch)
    .populate('voucherType', 'category')
    .select('voucherType totalDebit totalCredit docValue grossAdvanceAmount isAdvance entries')
    .lean();

  for (const v of postedVouchers) {
    if (billVoucherIds.has(v._id.toString())) continue;
    const cat = (v.voucherType?.category || '').toLowerCase();
    if (cat === 'purchase') {
      priorCumulative = round2(priorCumulative + (Number(v.totalCredit) || Number(v.docValue) || 0));
    } else if (cat === 'payment' && v.isAdvance) {
      priorCumulative = round2(priorCumulative + (Number(v.grossAdvanceAmount) || Number(v.totalDebit) || 0));
    }
  }

  return {
    company,
    fy,
    ledger,
    vendorMaster,
    contractorMaster,
    pan,
    partyType,
    priorCumulativeAmount: priorCumulative,
  };
}

/**
 * Resolve financial-year-aware TDS sections & configurable statutory rules from TdsConfiguration.
 */
export async function getAdvanceTdsOptions(
  companyId,
  { date = new Date(), vendorLedgerId = null, partyType = '' } = {}
) {
  await seedCompanyDefaultTdsRules(companyId);

  const fy = getFinancialYearInfo(date);
  const defaultLedger = await ensureTdsPayableLedger(companyId);
  const statutorySections = getStatutorySectionsForDate(date);

  const activeDbRules = await TdsConfiguration.find({
    company: companyId,
    status: 'active',
    effectiveFrom: { $lte: fy.fyEnd },
    $or: [{ effectiveTo: null }, { effectiveTo: { $gte: fy.fyStart } }],
  })
    .populate('tdsPayableLedger', 'name code')
    .populate('tdsAccount', 'name code')
    .lean();

  // Filter DB rules matching the governing Act for this Financial Year
  const fyCompatibleRules = activeDbRules.filter((rule) => {
    const nature = rule.tdsNature || '';
    if (fy.isPost2025Act) {
      if (isLegacy1961Section(nature)) return false;
      if (rule.actFramework === 'IT_ACT_1961') return false;
      return true;
    }
    if (is2025ActSection(nature)) return false;
    if (rule.actFramework === 'IT_ACT_2025') return false;
    return true;
  });

  // Merge statutory catalog with company-configured TDSConfiguration overrides
  const mergedSections = statutorySections.map((preset) => {
    const matchedRule = fyCompatibleRules.find((r) => {
      const n = (r.tdsNature || '').toLowerCase();
      return (
        n === preset.ruleNature.toLowerCase() ||
        n.includes(preset.ruleNature.toLowerCase()) ||
        (preset.transactionType && r.transactionType === preset.transactionType && !isLegacy1961Section(n))
      );
    });

    let configuredRate = preset.rate;
    let nonPanRate = preset.nonPanRate;
    let aggregateThreshold = preset.aggregateThreshold;
    let singleThreshold = preset.singleThreshold || 0;
    let allowManualOverride = true;
    let tdsPayableLedger = defaultLedger;

    if (matchedRule) {
      // Check taxDetails sub-rows for party-type or non-PAN specific rates
      const taxDetails = Array.isArray(matchedRule.taxDetails) ? matchedRule.taxDetails.filter((t) => t.status === 'active') : [];
      const nonPanDetail = taxDetails.find((t) => /nonpan|no.?pan/i.test(`${t.taxId} ${t.taxDescription}`));
      if (nonPanDetail) {
        nonPanRate = Number(nonPanDetail.tdsPercentage) || nonPanRate;
      } else if (matchedRule.nonPanTdsPercentage !== undefined) {
        nonPanRate = Number(matchedRule.nonPanTdsPercentage) || nonPanRate;
      }

      if (preset.partyType === 'Individual / HUF') {
        const indDetail = taxDetails.find((t) => /individual|huf|\bind\b/i.test(`${t.taxId} ${t.taxDescription}`));
        configuredRate = indDetail ? Number(indDetail.tdsPercentage) : Number(matchedRule.tdsPercentage ?? preset.rate);
      } else if (preset.partyType === 'Company / Firm / Other') {
        const othDetail = taxDetails.find((t) => /company|firm|other|\both\b/i.test(`${t.taxId} ${t.taxDescription}`));
        configuredRate = othDetail ? Number(othDetail.tdsPercentage) : Number(matchedRule.tdsPercentage ?? preset.rate);
      } else {
        configuredRate = Number(matchedRule.tdsPercentage ?? preset.rate);
      }

      aggregateThreshold = Number(matchedRule.thresholdAmount ?? preset.aggregateThreshold);
      singleThreshold = Number(matchedRule.singleTransactionThreshold ?? preset.singleThreshold ?? 0);
      allowManualOverride = matchedRule.allowManualOverride !== false;
      tdsPayableLedger = matchedRule.tdsPayableLedger || matchedRule.tdsAccount || defaultLedger;
    }

    return {
      ...preset,
      rate: configuredRate,
      nonPanRate,
      singleThreshold,
      aggregateThreshold,
      allowManualOverride,
      tdsConfigurationId: matchedRule?._id || null,
      ruleName: matchedRule?.ruleName || preset.label,
      deductionRule: matchedRule?.deductionRule || 'Full Amount Once Crossed',
      tdsPayableLedger: {
        _id: tdsPayableLedger?._id || tdsPayableLedger,
        name: tdsPayableLedger?.name || 'TDS Payable A/c',
        code: tdsPayableLedger?.code || '',
      },
    };
  });

  // Also expose any custom company TDSConfiguration rules not covered by the standard presets
  for (const rule of fyCompatibleRules) {
    const alreadyMapped = mergedSections.some(
      (s) => s.tdsConfigurationId && s.tdsConfigurationId.toString() === rule._id.toString()
    );
    if (!alreadyMapped) {
      const ledgerObj = rule.tdsPayableLedger || rule.tdsAccount || defaultLedger;
      mergedSections.push({
        code: `RULE_${rule._id.toString()}`,
        section: rule.tdsNature,
        ruleNature: rule.tdsNature,
        label: `${rule.tdsNature} - ${rule.ruleName}`,
        description: rule.sectionDescription || rule.description || '',
        actFramework: fy.actFramework,
        actName: fy.actName,
        transactionType: rule.transactionType || 'Other',
        partyType: rule.applicableTo || 'All',
        rate: Number(rule.tdsPercentage ?? 0),
        singleThreshold: Number(rule.singleTransactionThreshold ?? 0),
        aggregateThreshold: Number(rule.thresholdAmount ?? 0),
        nonPanRate: Number(rule.nonPanTdsPercentage ?? 20),
        allowManualOverride: rule.allowManualOverride !== false,
        tdsConfigurationId: rule._id,
        ruleName: rule.ruleName,
        deductionRule: rule.deductionRule || 'Exceeding Threshold',
        tdsPayableLedger: {
          _id: ledgerObj?._id || ledgerObj,
          name: ledgerObj?.name || 'TDS Payable A/c',
          code: ledgerObj?.code || '',
        },
      });
    }
  }

  let vendorContext = null;
  if (vendorLedgerId && mongoose.Types.ObjectId.isValid(vendorLedgerId)) {
    const ctx = await resolveVendorComplianceContext(companyId, {
      vendorLedgerId,
      date,
      explicitPartyType: partyType,
    });
    vendorContext = {
      vendorLedgerId: ctx.ledger._id,
      vendorName: ctx.ledger.name,
      vendorCode: ctx.ledger.code || '',
      pan: ctx.pan.normalized,
      isPanPresent: ctx.pan.isPresent,
      isPanValid: ctx.pan.isValid,
      partyType: ctx.partyType,
      priorCumulativeAmount: ctx.priorCumulativeAmount,
    };
  }

  return {
    financialYear: fy.financialYear,
    actFramework: fy.actFramework,
    actName: fy.actName,
    isPost2025Act: fy.isPost2025Act,
    defaultTdsPayableLedger: {
      _id: defaultLedger._id,
      name: defaultLedger.name,
      code: defaultLedger.code || '',
    },
    sections: mergedSections,
    vendorContext,
  };
}

/**
 * Validate & calculate TDS on Advance Payment with FY compliance, PAN check, party type, and threshold rules.
 */
export async function calculateAndValidateAdvanceTds(companyId, payload = {}) {
  const {
    date = new Date(),
    vendorLedgerId = null,
    tdsSection = '',
    tdsConfigurationId = null,
    calculationMode = 'Normal',
    amount = 0,
    tdsRate,
    partyType = '',
    vendorPan = '',
    applyThresholdCheck = false,
    excludeVoucherId = null,
  } = payload;

  const numericAmount = requireMoney(amount, 'Advance payment amount');

  if (!['Normal', 'GrossUp'].includes(calculationMode)) {
    const err = new Error('Calculation mode must be either Normal (Agreed Gross) or GrossUp.');
    err.code = 'INVALID_CALCULATION_MODE';
    err.statusCode = 400;
    throw err;
  }

  // Enforce FY / Income-tax Act compliance (blocks 194C post 31-Mar-2026)
  const { fy } = validateTdsSectionForDate(tdsSection, date);
  const options = await getAdvanceTdsOptions(companyId, { date, vendorLedgerId, partyType });

  let selectedSection = options.sections.find(
    (s) =>
      (tdsConfigurationId && s.tdsConfigurationId && s.tdsConfigurationId.toString() === String(tdsConfigurationId)) ||
      s.code === tdsSection ||
      s.section === tdsSection ||
      s.ruleNature === tdsSection
  );

  if (!selectedSection && tdsSection && tdsSection !== 'CUSTOM') {
    // Fallback check against raw configured rule ID if passed
    selectedSection = options.sections.find((s) => s.partyType === partyType) || options.sections[0];
  } else if (!selectedSection) {
    selectedSection = options.sections[0];
  }

  const vendorCtx = await resolveVendorComplianceContext(companyId, {
    vendorLedgerId,
    date,
    explicitPartyType: partyType || selectedSection?.partyType,
    vendorPanOverride: vendorPan,
    excludeVoucherId,
  });

  const configuredRate = selectedSection ? Number(selectedSection.rate) : 0;
  const nonPanRate = selectedSection ? Number(selectedSection.nonPanRate || 20) : 20;
  const isPanValid = vendorCtx.ledger ? vendorCtx.pan.isValid : (vendorCtx.pan.isPresent ? vendorCtx.pan.isValid : true);
  const warnings = [];

  if (vendorCtx.ledger && !vendorCtx.pan.isPresent) {
    warnings.push(`Vendor PAN is missing. Higher TDS rate of ${nonPanRate}% may apply.`);
  } else if (vendorCtx.ledger && vendorCtx.pan.isPresent && !vendorCtx.pan.isValid) {
    warnings.push(`Vendor PAN "${vendorCtx.pan.normalized}" has invalid format (expected AAAAA9999A). Higher TDS rate of ${nonPanRate}% applies.`);
  }

  const manualRateProvided = tdsRate !== undefined && tdsRate !== null && tdsRate !== '';
  const manualRate = manualRateProvided ? requireMoney(tdsRate, 'TDS rate') : 0;
  if (manualRate > 100) {
    const err = new Error('TDS rate must be between 0 and 100.');
    err.code = 'INVALID_TDS_RATE';
    err.statusCode = 400;
    throw err;
  }
  let effectiveRate = manualRateProvided ? manualRate : configuredRate;

  if (!isPanValid && !manualRateProvided) {
    effectiveRate = Math.max(configuredRate, nonPanRate);
  }
  if (!isPanValid && effectiveRate < nonPanRate && selectedSection?.allowManualOverride === false) {
    effectiveRate = Math.max(configuredRate, nonPanRate);
  }

  const rawCalc = calculateAdvanceTds({
    amount: numericAmount,
    tdsRate: effectiveRate,
    calculationMode,
    tdsSection: selectedSection?.section || tdsSection || 'CUSTOM',
  });

  const singleThreshold = Number(selectedSection?.singleThreshold || 0);
  const aggregateThreshold = Number(selectedSection?.aggregateThreshold || 0);
  const projectedCumulative = round2(vendorCtx.priorCumulativeAmount + rawCalc.grossAmount);
  const singleExceeded = singleThreshold > 0 && rawCalc.grossAmount > singleThreshold;
  const aggregateExceeded = aggregateThreshold > 0 && projectedCumulative > aggregateThreshold;
  const hasThresholds = singleThreshold > 0 || aggregateThreshold > 0;
  const thresholdCrossed = !hasThresholds || singleExceeded || aggregateExceeded;

  if (hasThresholds && !thresholdCrossed) {
    warnings.push(
      `Gross advance (₹${rawCalc.grossAmount.toLocaleString('en-IN')}) and FY cumulative (₹${projectedCumulative.toLocaleString('en-IN')}) are within statutory threshold (Single: ₹${singleThreshold.toLocaleString('en-IN')}, FY Aggregate: ₹${aggregateThreshold.toLocaleString('en-IN')}).`
    );
  }

  let finalGross = rawCalc.grossAmount;
  let finalTds = rawCalc.tdsAmount;
  let finalNet = rawCalc.netDisbursedAmount;

  if (applyThresholdCheck && !thresholdCrossed) {
    finalTds = 0;
    finalGross = numericAmount;
    finalNet = numericAmount;
    effectiveRate = 0;
  }

  return {
    financialYear: fy.financialYear,
    actFramework: fy.actFramework,
    actName: fy.actName,
    isPost2025Act: fy.isPost2025Act,
    transactionDate: fy.dateIso,
    calculationMode,
    tdsSectionCode: selectedSection?.code || tdsSection || 'CUSTOM',
    tdsSection: selectedSection?.section || tdsSection || 'CUSTOM',
    tdsSectionLabel: selectedSection?.label || tdsSection || 'Custom TDS Section',
    tdsConfigurationId: selectedSection?.tdsConfigurationId || null,
    tdsRuleName: selectedSection?.ruleName || 'Statutory TDS Rule',
    configuredRate,
    nonPanRate,
    tdsRate: effectiveRate,
    isNonPanRateApplied: !isPanValid && effectiveRate >= nonPanRate,
    vendorLedgerId: vendorCtx.ledger?._id || null,
    vendorName: vendorCtx.ledger?.name || '',
    vendorPan: vendorCtx.pan.normalized,
    isPanPresent: vendorCtx.pan.isPresent,
    isPanValid,
    partyType: vendorCtx.partyType,
    singleThresholdAmount: singleThreshold,
    aggregateThresholdAmount: aggregateThreshold,
    priorCumulativeAmount: vendorCtx.priorCumulativeAmount,
    projectedCumulativeAmount: projectedCumulative,
    thresholdCrossed,
    grossAmount: finalGross,
    tdsAmount: finalTds,
    netDisbursedAmount: finalNet,
    tdsPayableLedger: selectedSection?.tdsPayableLedger || options.defaultTdsPayableLedger,
    warnings,
    accountingPreview: {
      debitVendorAdvance: {
        ledgerName: vendorCtx.ledger?.name || 'Vendor Advance / Party Ledger',
        amount: finalGross,
        type: 'Dr',
      },
      creditBankOrCash: {
        amount: finalNet,
        type: 'Cr',
      },
      creditTdsPayable: {
        ledgerName: selectedSection?.tdsPayableLedger?.name || options.defaultTdsPayableLedger.name,
        amount: finalTds,
        type: 'Cr',
      },
    },
  };
}

/**
 * Resolve appropriate Payment VoucherType (Bank Payment / Cash Payment / Payment) for company.
 */
async function resolvePaymentVoucherType(companyId, paymentLedgerDoc, explicitVoucherTypeId = null) {
  if (explicitVoucherTypeId && mongoose.Types.ObjectId.isValid(explicitVoucherTypeId)) {
    const vt = await VoucherType.findOne({ _id: explicitVoucherTypeId, company: companyId, isActive: { $ne: false } }).lean();
    if (vt) return vt;
  }

  const groupMap = await getCompanyGroupMap(companyId);
  const groupName = (groupMap.get((paymentLedgerDoc.group?._id || paymentLedgerDoc.group || '').toString())?.name || '').toLowerCase();
  const isCash = groupName.includes('cash') || paymentLedgerDoc.accountType === 'Cash' || (paymentLedgerDoc.name || '').toLowerCase() === 'cash';

  const paymentTypes = await VoucherType.find({
    company: companyId,
    category: 'Payment',
    isActive: { $ne: false },
  }).lean();

  if (paymentTypes.length === 0) {
    const err = new Error('No active Payment voucher type configured for this company.');
    err.code = 'VOUCHER_TYPE_NOT_FOUND';
    err.statusCode = 400;
    throw err;
  }

  if (isCash) {
    return (
      paymentTypes.find((vt) => /cash payment/i.test(vt.name)) ||
      paymentTypes.find((vt) => /^payment$/i.test(vt.name)) ||
      paymentTypes[0]
    );
  }
  return (
    paymentTypes.find((vt) => /bank payment/i.test(vt.name)) ||
    paymentTypes.find((vt) => /^payment$/i.test(vt.name)) ||
    paymentTypes[0]
  );
}

/**
 * Create an Advance Payment voucher (Draft or Posted) with full TDS compliance & General Ledger integration.
 */
export async function createAdvancePaymentVoucher(companyId, payload = {}, userId = null) {
  const {
    branchId = null,
    branch = null,
    date,
    vendorLedgerId,
    advanceLedgerId = null,
    paymentAccountLedgerId,
    tdsPayableLedgerId = null,
    voucherTypeId = null,
    voucherNumber = '',
    referenceNumber = '',
    instrumentNumber = '',
    payFavour = '',
    narration = '',
    status = 'draft',
    idempotencyKey = '',
  } = payload;

  const targetStatus = status ? resolveRequestedStatus(status) : 'draft';
  const effectiveBranchId = branchId || branch || null;

  if (!vendorLedgerId || !mongoose.Types.ObjectId.isValid(vendorLedgerId)) {
    const err = new Error('Vendor / Party ledger selection is required to create an advance payment.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  if (!paymentAccountLedgerId || !mongoose.Types.ObjectId.isValid(paymentAccountLedgerId)) {
    const err = new Error('Bank or Cash payment account ledger is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const numericAmt = requireMoney(payload.amount, 'Advance payment amount');
  if (numericAmt <= 0) {
    const err = new Error('Advance payment amount must be greater than zero.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  // Validate payment account is Cash or Bank
  const groupMap = await getCompanyGroupMap(companyId);
  const paymentLedger = await Ledger.findOne({ _id: paymentAccountLedgerId, company: companyId }).lean();
  if (!paymentLedger) {
    const err = new Error('Selected Bank / Cash ledger not found in this company.');
    err.code = 'LEDGER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }
  if (!isCashOrBankLedger(paymentLedger, groupMap)) {
    const err = new Error(`Ledger "${paymentLedger.name}" must be a Bank or Cash account.`);
    err.code = 'INVALID_PAYMENT_ACCOUNT';
    err.statusCode = 400;
    throw err;
  }

  // Validate optional dedicated Vendor Advance Debit ledger (defaults to vendorLedgerId)
  let debitLedgerId = vendorLedgerId;
  if (advanceLedgerId) {
    const advLedger = mongoose.Types.ObjectId.isValid(advanceLedgerId)
      ? await Ledger.findOne({ _id: advanceLedgerId, company: companyId }).lean()
      : null;
    if (!advLedger) {
      const err = new Error('Selected Vendor Advance ledger not found.');
      err.code = 'LEDGER_NOT_FOUND';
      err.statusCode = 404;
      throw err;
    }
    if (isCashOrBankLedger(advLedger, groupMap)) {
      const err = new Error('Vendor Advance Debit ledger cannot be a Cash or Bank account.');
      err.code = 'INVALID_ADVANCE_LEDGER';
      err.statusCode = 400;
      throw err;
    }
    debitLedgerId = advLedger._id;
  }

  // Perform full calculation & FY compliance validation on backend
  const calc = await calculateAndValidateAdvanceTds(companyId, payload);

  // Resolve TDS Payable ledger
  let finalTdsLedgerId = tdsPayableLedgerId || calc.tdsPayableLedger?._id || null;
  if (!finalTdsLedgerId) {
    const fallbackTdsLedger = await ensureTdsPayableLedger(companyId, userId);
    finalTdsLedgerId = fallbackTdsLedger._id;
  }

  // Resolve Payment Voucher Type
  const voucherType = await resolvePaymentVoucherType(companyId, paymentLedger, voucherTypeId);

  // Construct balanced 3-line (or 2-line if TDS == 0) journal entries:
  // Dr Vendor Advance (grossAmount)
  // Cr Bank / Cash (netDisbursedAmount)
  // Cr TDS Payable (tdsAmount)
  const entries = [
    {
      ledger: debitLedgerId,
      type: 'Dr',
      amount: calc.grossAmount,
      narration: `Vendor Advance u/s ${calc.tdsSection} (${calc.calculationMode}, ${calc.actName})`,
    },
    {
      ledger: paymentLedger._id,
      type: 'Cr',
      amount: calc.netDisbursedAmount,
      narration: `Net Advance Disbursed after TDS @ ${calc.tdsRate}%`,
    },
  ];

  if (calc.tdsAmount > 0) {
    entries.push({
      ledger: finalTdsLedgerId,
      type: 'Cr',
      amount: calc.tdsAmount,
      narration: `TDS Deducted on Advance u/s ${calc.tdsSection} @ ${calc.tdsRate}%`,
    });
  }

  const finalNarration =
    (narration || '').trim() ||
    `Advance payment to ${calc.vendorName} (Gross ₹${calc.grossAmount.toFixed(2)}, TDS ₹${calc.tdsAmount.toFixed(2)} u/s ${calc.tdsSection}, Net ₹${calc.netDisbursedAmount.toFixed(2)})`;

  const savedVoucher = await createVoucher(
    companyId,
    {
      branch: effectiveBranchId,
      voucherTypeId: voucherType._id,
      voucherNumber: voucherNumber ? String(voucherNumber).trim() : '',
      date: date || new Date(),
      referenceNumber: (referenceNumber || '').trim(),
      referenceType: 'ADVANCE TO SUPPLIER',
      docValue: calc.grossAmount,
      instrumentNumber: (instrumentNumber || '').trim(),
      payFavour: (payFavour || calc.vendorName || '').trim(),
      bankAccount: paymentLedger._id,
      party: vendorLedgerId,
      allocationMethod: BILL_ALLOCATION.ADVANCE,
      billAllocations: [],
      advanceAdjustments: [],
      isAdvance: true,
      tdsDeductedOnAdvance: calc.tdsAmount,
      tdsSection: calc.tdsSection,
      tdsRate: calc.tdsRate,
      tdsCalculationMode: calc.calculationMode,
      grossAdvanceAmount: calc.grossAmount,
      netDisbursedAmount: calc.netDisbursedAmount,
      tdsLedger: finalTdsLedgerId,
      tdsConfiguration: calc.tdsConfigurationId,
      tdsAct: calc.actName,
      tdsFinancialYear: calc.financialYear,
      tdsPartyType: calc.partyType,
      tdsVendorPan: calc.vendorPan,
      tdsPanAvailable: calc.isPanValid,
      tdsThresholdAmount: calc.aggregateThresholdAmount || calc.singleThresholdAmount || 0,
      tdsPriorCumulativeAmount: calc.priorCumulativeAmount,
      tdsThresholdCrossed: calc.thresholdCrossed,
      tdsCalculationDetails: calc,
      idempotencyKey: (idempotencyKey || '').trim(),
      status: targetStatus,
      entries,
      narration: finalNarration,
    },
    userId
  );

  // Record AuditLog entry
  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId,
      action: targetStatus === 'posted' ? 'TDS_ADVANCE_POSTED' : 'TDS_ADVANCE_CREATED',
      targetType: 'VOUCHER',
      targetId: savedVoucher._id,
      targetName: savedVoucher.voucherNumber,
      details: {
        status: targetStatus,
        vendorLedgerId,
        vendorName: calc.vendorName,
        vendorPan: calc.vendorPan,
        financialYear: calc.financialYear,
        actName: calc.actName,
        tdsSection: calc.tdsSection,
        tdsRate: calc.tdsRate,
        calculationMode: calc.calculationMode,
        grossAmount: calc.grossAmount,
        tdsAmount: calc.tdsAmount,
        netDisbursedAmount: calc.netDisbursedAmount,
      },
    });
  } catch (auditErr) {
    console.warn('Failed to write AuditLog for advance payment:', auditErr.message);
  }

  return {
    voucher: savedVoucher,
    calculation: calc,
  };
}

/**
 * Post an existing Draft Advance Payment voucher while preventing duplicate posting.
 */
export async function postAdvancePaymentDraft(companyId, voucherId, userId = null) {
  if (!mongoose.Types.ObjectId.isValid(voucherId)) {
    const err = new Error('Invalid advance voucher ID.');
    err.code = 'INVALID_ID';
    err.statusCode = 400;
    throw err;
  }

  const existing = await Voucher.findOne({ _id: voucherId, company: companyId });
  if (!existing) {
    const err = new Error('Advance payment voucher not found.');
    err.code = 'VOUCHER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (existing.status === 'posted') {
    const err = new Error(`Advance payment voucher #${existing.voucherNumber} is already posted. Duplicate posting is prevented.`);
    err.code = 'ALREADY_POSTED';
    err.statusCode = 409;
    throw err;
  }

  if (existing.status === 'cancelled') {
    const err = new Error('Cancelled advance payment voucher cannot be posted.');
    err.code = 'CANNOT_POST_CANCELLED_VOUCHER';
    err.statusCode = 400;
    throw err;
  }

  // Re-validate FY compliance before posting
  if (existing.tdsSection) {
    validateTdsSectionForDate(existing.tdsSection, existing.date);
  }

  const postedVoucher = await postVoucher(companyId, voucherId, userId);

  try {
    await AuditLog.create({
      company: companyId,
      performedBy: userId,
      action: 'TDS_ADVANCE_POSTED',
      targetType: 'VOUCHER',
      targetId: postedVoucher._id,
      targetName: postedVoucher.voucherNumber,
      details: {
        previousStatus: 'draft',
        newStatus: 'posted',
        tdsSection: postedVoucher.tdsSection,
        tdsRate: postedVoucher.tdsRate,
        grossAdvanceAmount: postedVoucher.grossAdvanceAmount,
        tdsDeductedOnAdvance: postedVoucher.tdsDeductedOnAdvance,
        netDisbursedAmount: postedVoucher.netDisbursedAmount,
      },
    });
  } catch (auditErr) {
    console.warn('Failed to write AuditLog for advance post:', auditErr.message);
  }

  return postedVoucher;
}

/**
 * List Advance Payment Vouchers & TDS Deduction History.
 */
export async function listAdvancePaymentsWithHistory(companyId, query = {}, branchScope = null) {
  const { vendorLedgerId, status, financialYear, fromDate, toDate, page = 1, limit = 50 } = query;
  const filter = {
    company: new mongoose.Types.ObjectId(companyId),
    isAdvance: true,
    $or: [
      { tdsDeductedOnAdvance: { $gt: 0 } },
      { tdsCalculationMode: { $in: ['Normal', 'GrossUp'] } },
      { referenceType: 'ADVANCE TO SUPPLIER' },
    ],
  };

  if (branchScope?.isFiltered) {
    filter.branch = branchScope.mongoFilter;
  }
  if (vendorLedgerId && mongoose.Types.ObjectId.isValid(vendorLedgerId)) {
    filter.party = new mongoose.Types.ObjectId(vendorLedgerId);
  }
  if (status && ['draft', 'posted', 'cancelled'].includes(status)) {
    filter.status = status;
  }
  if (financialYear) {
    filter.tdsFinancialYear = financialYear;
  }
  if (fromDate || toDate) {
    filter.date = {};
    if (fromDate) filter.date.$gte = new Date(fromDate);
    if (toDate) {
      const end = new Date(toDate);
      end.setHours(23, 59, 59, 999);
      filter.date.$lte = end;
    }
  }

  const numPage = Math.max(1, parseInt(page, 10) || 1);
  const numLimit = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
  const skip = (numPage - 1) * numLimit;

  const [vouchers, total] = await Promise.all([
    Voucher.find(filter)
      .populate('party', 'name code taxDetails')
      .populate('bankAccount', 'name code')
      .populate('tdsLedger', 'name code')
      .populate('tdsConfiguration', 'ruleName documentNumber tdsNature')
      .populate('voucherType', 'name category')
      .populate('createdBy', 'name email')
      .populate('postedBy', 'name email')
      .populate('entries.ledger', 'name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(numLimit)
      .lean(),
    Voucher.countDocuments(filter),
  ]);

  return {
    items: vouchers,
    pagination: {
      total,
      page: numPage,
      limit: numLimit,
      totalPages: Math.ceil(total / numLimit) || 1,
    },
  };
}

/**
 * Retrieve complete Advance Payment & TDS Audit Details for a specific voucher.
 */
export async function getAdvancePaymentDetails(companyId, voucherId) {
  if (!mongoose.Types.ObjectId.isValid(voucherId)) {
    const err = new Error('Invalid advance payment voucher ID.');
    err.code = 'INVALID_ID';
    err.statusCode = 400;
    throw err;
  }

  const voucher = await Voucher.findOne({ _id: voucherId, company: companyId, isAdvance: true })
    .populate('party', 'name code taxDetails')
    .populate('bankAccount', 'name code')
    .populate('tdsLedger', 'name code')
    .populate('tdsConfiguration', 'ruleName documentNumber tdsNature thresholdAmount singleTransactionThreshold')
    .populate('voucherType', 'name category')
    .populate('createdBy', 'name email')
    .populate('postedBy', 'name email')
    .populate('updatedBy', 'name email')
    .populate('entries.ledger', 'name code accountType')
    .lean();

  if (!voucher) {
    const err = new Error('Advance payment voucher not found.');
    err.code = 'VOUCHER_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const auditHistory = await AuditLog.find({
    company: companyId,
    targetId: voucher._id,
  })
    .populate('performedBy', 'name email')
    .sort({ createdAt: -1 })
    .lean();

  return {
    voucher,
    auditHistory,
  };
}

/**
 * Link an eligible prior advance voucher to one or more open purchase invoices cleanly
 * via the existing ManualBillAllocation engine.
 */
export async function linkPriorAdvanceToPurchaseInvoices(
  companyId,
  partyId,
  { allocations = [], advanceAdjustments = [], remarks = '', userId = null, authorizeVoucher = null } = {}
) {
  return executeManualBillAllocation({
    companyId,
    partyId,
    allocations,
    advanceAdjustments,
    remarks: remarks || 'Prior advance linked to purchase invoice(s) from TDS Advance Workflow',
    userId,
    authorizeVoucher,
  });
}
