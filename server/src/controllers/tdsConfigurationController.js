import mongoose from 'mongoose';
import TdsConfiguration from '../models/TdsConfiguration.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import VendorBill from '../models/VendorBill.js';
import {
  getNextDocumentNumber,
  allocateNextDocumentNumber,
  calculateTdsDashboardStats,
  listTdsConfigurations,
  checkRuleOverlap,
  assertRuleLedgers,
} from '../services/tdsConfigurationService.js';
import {
  calculateApplicableTds,
  calculateAdvanceTds,
  calculateFinalBillTdsAdjustment,
} from '../services/tdsCalculationEngine.js';
import {
  getAdvanceTdsOptions,
  calculateAndValidateAdvanceTds,
  createAdvancePaymentVoucher,
  postAdvancePaymentDraft,
  listAdvancePaymentsWithHistory,
  getAdvancePaymentDetails,
  linkPriorAdvanceToPurchaseInvoices,
} from '../services/advancePaymentTdsService.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { parseMoney } from '../utils/money.js';
import {
  extractRawBranchParam,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
  assertDocumentBranchAccess,
} from '../utils/branchAccess.js';
import {
  syncSequenceFloor,
  assertCodeImmutable,
} from '../services/codeGeneratorService.js';

/** Percentages and limits sent for a rule; returns the first problem as text. */
function findInvalidRuleNumber(body) {
  const checks = [
    ['tdsPercentage', 'TDS percentage', 100],
    ['nonPanTdsPercentage', 'TDS percentage without PAN', 100],
    ['thresholdAmount', 'Threshold amount', Infinity],
    ['singleTransactionThreshold', 'Single transaction threshold', Infinity],
  ];
  for (const [field, label, max] of checks) {
    if (body[field] === undefined || body[field] === null) continue;
    const value = parseMoney(body[field]);
    if (Number.isNaN(value) || value < 0 || value > max) {
      return max === 100 ? `${label} must be between 0 and 100.` : `${label} must be zero or more.`;
    }
  }
  return '';
}

function ledgersOnRule({ tdsAccount, tdsPayableLedger, expenseLedger, vendorLedger, adjustmentLedger, taxDetails }) {
  const rowLedgers = (Array.isArray(taxDetails) ? taxDetails : []).map((row, i) => [
    `the TDS account of rate row ${i + 1}`,
    row?.tdsAccount,
  ]);
  return {
    taxLedgers: {
      'TDS Account': tdsAccount,
      'TDS Payable ledger': tdsPayableLedger,
      ...Object.fromEntries(rowLedgers),
    },
    otherLedgers: {
      'Expense ledger': expenseLedger,
      'Vendor ledger': vendorLedger,
      'Adjustment ledger': adjustmentLedger,
    },
  };
}

async function assertAdvanceBranchAccess(req, companyId, voucherId, actionLabel) {
  if (!mongoose.Types.ObjectId.isValid(voucherId)) return;
  const voucher = await Voucher.findOne({ _id: voucherId, company: companyId }).select('branch').lean();
  if (voucher) assertDocumentBranchAccess(req, voucher, actionLabel);
}

/**
 * GET /api/companies/:companyId/tds-configurations/dashboard-stats
 */
export async function getDashboardStats(req, res, next) {
  try {
    const { companyId } = req.params;
    const stats = await calculateTdsDashboardStats(companyId);
    return successResponse(res, stats, 'TDS dashboard stats retrieved successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/tds-configurations/next-document-number
 */
export async function getNextDocNumber(req, res, next) {
  try {
    const { companyId } = req.params;
    const documentNumber = await getNextDocumentNumber(companyId);
    return successResponse(res, { documentNumber }, 'Next document number generated');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/tds-configurations
 */
export async function listRules(req, res, next) {
  try {
    const { companyId } = req.params;
    const { search, status, nature, effectiveDate, page, limit, sortBy, sortOrder } = req.query;

    const result = await listTdsConfigurations(companyId, {
      search,
      status,
      nature,
      effectiveDate,
      page,
      limit,
      sortBy,
      sortOrder,
    });

    const stats = await calculateTdsDashboardStats(companyId);

    return successResponse(
      res,
      {
        rules: result.items,
        pagination: result.pagination,
        stats,
      },
      'TDS configurations retrieved successfully'
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/tds-configurations/:id
 */
export async function getRuleById(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid TDS configuration ID', 'INVALID_ID', 400);
    }

    const rule = await TdsConfiguration.findOne({ _id: id, company: companyId })
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsPayableLedger', 'name code accountType')
      .populate('expenseLedger', 'name code accountType')
      .populate('vendorLedger', 'name code accountType')
      .populate('taxDetails.tdsAccount', 'name code')
      .lean();

    if (!rule) {
      return errorResponse(res, 'TDS configuration not found', 'NOT_FOUND', 404);
    }

    return successResponse(res, rule, 'TDS configuration retrieved successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/tds-configurations
 */
export async function createRule(req, res, next) {
  try {
    const { companyId } = req.params;
    const userId = req.user?._id || null;

    const {
      documentNumber,
      documentDate,
      ruleName,
      tdsAccount,
      tdsNature,
      sectionDescription,
      actFramework,
      transactionType = 'Purchase',
      applicableTo = 'Vendor',
      tdsPercentage,
      effectiveFrom,
      effectiveTo,
      status = 'active',
      description,
      thresholdType = 'Financial Year Aggregate',
      thresholdAmount = 5000000,
      singleTransactionThreshold = 0,
      nonPanTdsPercentage = 20,
      thresholdBasis = 'Invoice Amount',
      deductionRule = 'Exceeding Threshold',
      thresholdTracking,
      gstApplicable = true,
      gstTreatment = 'Include GST in TDS Calculation',
      gstComponents = ['CGST', 'SGST', 'IGST'],
      gstSeparatelyIndicated = true,
      calculationBase = 'After GST',
      automaticCalculation = true,
      deductionTrigger = 'Earlier of Credit or Payment',
      applyVendorCumulativeThreshold = true,
      recalculateOnSubsequent = true,
      generateAutomaticAccountingEntry = true,
      allowManualOverride = true,
      tdsPayableLedger,
      expenseLedger,
      vendorLedger,
      adjustmentLedger,
      taxDetails = [],
    } = req.body;

    // Validation
    if (!ruleName || !ruleName.trim()) {
      return errorResponse(res, 'TDS Rule Name is required', 'MISSING_REQUIRED_FIELD', 400);
    }
    if (!tdsAccount) {
      return errorResponse(res, 'TDS Account ledger is required', 'MISSING_REQUIRED_FIELD', 400);
    }
    if (!tdsNature || !tdsNature.trim()) {
      return errorResponse(res, 'TDS Nature / Section is required', 'MISSING_REQUIRED_FIELD', 400);
    }
    if (tdsPercentage === undefined || tdsPercentage === null || isNaN(parseFloat(tdsPercentage)) || parseFloat(tdsPercentage) < 0) {
      return errorResponse(res, 'Valid TDS percentage is required (cannot be negative)', 'INVALID_TDS_PERCENTAGE', 400);
    }
    const invalidNumber = findInvalidRuleNumber(req.body);
    if (invalidNumber) {
      return errorResponse(res, invalidNumber, 'INVALID_TDS_PERCENTAGE', 400);
    }
    await assertRuleLedgers(companyId, ledgersOnRule(req.body));
    if (!effectiveFrom) {
      return errorResponse(res, 'Effective From date is required', 'MISSING_REQUIRED_FIELD', 400);
    }

    const startDate = new Date(effectiveFrom);
    if (isNaN(startDate.getTime())) {
      return errorResponse(res, 'Invalid Effective From date', 'INVALID_DATE', 400);
    }

    if (effectiveTo) {
      const endDate = new Date(effectiveTo);
      if (isNaN(endDate.getTime())) {
        return errorResponse(res, 'Invalid Effective To date', 'INVALID_DATE', 400);
      }
      if (endDate < startDate) {
        return errorResponse(res, 'Effective To date cannot be earlier than Effective From date', 'INVALID_DATE_RANGE', 400);
      }
    }

    // Auto-generate or sanitize document number
    const shouldAutoGenerate = Boolean(req.body.autoGenerateCode) || !documentNumber || !documentNumber.trim();
    let finalDocNumber;
    if (shouldAutoGenerate) {
      finalDocNumber = await allocateNextDocumentNumber(companyId);
    } else {
      finalDocNumber = documentNumber.trim().toUpperCase();
      const currentYear = new Date().getFullYear();
      await syncSequenceFloor({
        companyId,
        branchId: null,
        entityType: `TdsConfiguration:${currentYear}`,
        entityPrefix: `TDS-${currentYear}`,
        codeValue: finalDocNumber,
      });
    }

    // Ensure document number is unique in this company
    const existingDoc = await TdsConfiguration.findOne({
      company: companyId,
      documentNumber: finalDocNumber.toUpperCase(),
    });
    if (existingDoc) {
      return errorResponse(
        res,
        `Document Number "${finalDocNumber}" already exists for this company. Please use a unique number.`,
        'DUPLICATE_DOCUMENT_NUMBER',
        409
      );
    }

    // Prevent overlapping active rules for the same section & criteria
    const overlap = await checkRuleOverlap(companyId, {
      tdsNature: tdsNature.trim(),
      transactionType,
      applicableTo,
      effectiveFrom: startDate,
      effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
      status,
    });
    if (overlap) {
      return errorResponse(
        res,
        `An active TDS rule (${overlap.ruleName} - ${overlap.documentNumber}) already applies to section ${tdsNature} (${transactionType} / ${applicableTo}) within this date range.`,
        'OVERLAPPING_TDS_RULE',
        409
      );
    }

    const newRule = await TdsConfiguration.create({
      company: companyId,
      documentNumber: finalDocNumber.toUpperCase(),
      documentDate: documentDate ? new Date(documentDate) : new Date(),
      ruleName: ruleName.trim(),
      tdsAccount,
      tdsNature: tdsNature.trim(),
      sectionDescription: sectionDescription || '',
      actFramework: actFramework || (/39[234]/.test(tdsNature) ? 'IT_ACT_2025' : /19[2345]/.test(tdsNature) ? 'IT_ACT_1961' : 'BOTH'),
      transactionType,
      applicableTo,
      tdsPercentage: parseFloat(tdsPercentage),
      effectiveFrom: startDate,
      effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
      status,
      description: description || '',
      thresholdType,
      thresholdAmount: parseFloat(thresholdAmount) || 0,
      singleTransactionThreshold: parseFloat(singleTransactionThreshold) || 0,
      nonPanTdsPercentage: nonPanTdsPercentage !== undefined ? parseFloat(nonPanTdsPercentage) : 20,
      thresholdBasis,
      deductionRule,
      thresholdTracking: thresholdTracking || {
        vendorWise: true,
        financialYearWise: true,
        cumulativeTransactionValue: true,
      },
      gstApplicable: Boolean(gstApplicable),
      gstTreatment,
      gstComponents,
      gstSeparatelyIndicated: Boolean(gstSeparatelyIndicated),
      calculationBase,
      automaticCalculation: Boolean(automaticCalculation),
      deductionTrigger,
      applyVendorCumulativeThreshold: Boolean(applyVendorCumulativeThreshold),
      recalculateOnSubsequent: Boolean(recalculateOnSubsequent),
      generateAutomaticAccountingEntry: Boolean(generateAutomaticAccountingEntry),
      allowManualOverride: Boolean(allowManualOverride),
      tdsPayableLedger: tdsPayableLedger || tdsAccount,
      expenseLedger: expenseLedger && mongoose.Types.ObjectId.isValid(expenseLedger) ? expenseLedger : null,
      vendorLedger: vendorLedger && mongoose.Types.ObjectId.isValid(vendorLedger) ? vendorLedger : null,
      adjustmentLedger: adjustmentLedger && mongoose.Types.ObjectId.isValid(adjustmentLedger) ? adjustmentLedger : null,
      taxDetails: Array.isArray(taxDetails)
        ? taxDetails.map((t) => ({
            ...t,
            tdsAccount: t.tdsAccount && mongoose.Types.ObjectId.isValid(t.tdsAccount) ? t.tdsAccount : null,
          }))
        : [],
      createdBy: userId,
    });

    const populated = await TdsConfiguration.findById(newRule._id)
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsPayableLedger', 'name code accountType')
      .populate('expenseLedger', 'name code accountType')
      .populate('vendorLedger', 'name code accountType')
      .populate('taxDetails.tdsAccount', 'name code')
      .lean();

    return successResponse(res, populated, 'TDS configuration created successfully', 201);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/companies/:companyId/tds-configurations/:id
 */
export async function updateRule(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const userId = req.user?._id || null;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid TDS configuration ID', 'INVALID_ID', 400);
    }

    const existingRule = await TdsConfiguration.findOne({ _id: id, company: companyId });
    if (!existingRule) {
      return errorResponse(res, 'TDS configuration not found', 'NOT_FOUND', 404);
    }

    const {
      documentNumber,
      documentDate,
      ruleName,
      tdsAccount,
      tdsNature,
      sectionDescription,
      transactionType,
      applicableTo,
      tdsPercentage,
      effectiveFrom,
      effectiveTo,
      status,
      description,
      thresholdType,
      thresholdAmount,
      thresholdBasis,
      deductionRule,
      thresholdTracking,
      gstApplicable,
      gstTreatment,
      gstComponents,
      gstSeparatelyIndicated,
      calculationBase,
      automaticCalculation,
      deductionTrigger,
      applyVendorCumulativeThreshold,
      recalculateOnSubsequent,
      generateAutomaticAccountingEntry,
      allowManualOverride,
      tdsPayableLedger,
      expenseLedger,
      vendorLedger,
      adjustmentLedger,
      taxDetails,
    } = req.body;

    if (ruleName !== undefined && !ruleName.trim()) {
      return errorResponse(res, 'TDS Rule Name cannot be empty', 'INVALID_RULE_NAME', 400);
    }

    if (tdsPercentage !== undefined && (isNaN(parseFloat(tdsPercentage)) || parseFloat(tdsPercentage) < 0)) {
      return errorResponse(res, 'Valid TDS percentage is required', 'INVALID_TDS_PERCENTAGE', 400);
    }
    const invalidNumber = findInvalidRuleNumber(req.body);
    if (invalidNumber) {
      return errorResponse(res, invalidNumber, 'INVALID_TDS_PERCENTAGE', 400);
    }
    await assertRuleLedgers(companyId, ledgersOnRule(req.body));

    const startDate = effectiveFrom ? new Date(effectiveFrom) : existingRule.effectiveFrom;
    const endDate = effectiveTo !== undefined ? (effectiveTo ? new Date(effectiveTo) : null) : existingRule.effectiveTo;

    if (isNaN(new Date(startDate).getTime()) || (endDate && isNaN(new Date(endDate).getTime()))) {
      return errorResponse(res, 'Invalid effective date', 'INVALID_DATE', 400);
    }
    if (endDate && endDate < startDate) {
      return errorResponse(res, 'Effective To date cannot be earlier than Effective From date', 'INVALID_DATE_RANGE', 400);
    }

    // Document number is permanently locked once assigned
    assertCodeImmutable(existingRule.documentNumber, documentNumber, 'TDS Rule Document Number');

    // Check overlap if key criteria or status changed
    const targetStatus = status !== undefined ? status : existingRule.status;
    const targetNature = tdsNature !== undefined ? tdsNature.trim() : existingRule.tdsNature;
    const targetType = transactionType !== undefined ? transactionType : existingRule.transactionType;
    const targetAppTo = applicableTo !== undefined ? applicableTo : existingRule.applicableTo;

    const overlap = await checkRuleOverlap(companyId, {
      ruleId: id,
      tdsNature: targetNature,
      transactionType: targetType,
      applicableTo: targetAppTo,
      effectiveFrom: startDate,
      effectiveTo: endDate,
      status: targetStatus,
    });
    if (overlap) {
      return errorResponse(
        res,
        `An active TDS rule (${overlap.ruleName} - ${overlap.documentNumber}) already applies to section ${targetNature} within this date range.`,
        'OVERLAPPING_TDS_RULE',
        409
      );
    }

    // Update fields
    if (documentDate !== undefined) existingRule.documentDate = new Date(documentDate);
    if (ruleName !== undefined) existingRule.ruleName = ruleName.trim();
    if (tdsAccount !== undefined) existingRule.tdsAccount = tdsAccount;
    if (tdsNature !== undefined) existingRule.tdsNature = tdsNature.trim();
    if (sectionDescription !== undefined) existingRule.sectionDescription = sectionDescription;
    if (req.body.actFramework !== undefined) existingRule.actFramework = req.body.actFramework;
    if (transactionType !== undefined) existingRule.transactionType = transactionType;
    if (applicableTo !== undefined) existingRule.applicableTo = applicableTo;
    if (tdsPercentage !== undefined) existingRule.tdsPercentage = parseFloat(tdsPercentage);
    if (effectiveFrom !== undefined) existingRule.effectiveFrom = startDate;
    if (effectiveTo !== undefined) existingRule.effectiveTo = endDate;
    if (status !== undefined) existingRule.status = status;
    if (description !== undefined) existingRule.description = description;

    if (thresholdType !== undefined) existingRule.thresholdType = thresholdType;
    if (thresholdAmount !== undefined) existingRule.thresholdAmount = parseFloat(thresholdAmount) || 0;
    if (req.body.singleTransactionThreshold !== undefined) existingRule.singleTransactionThreshold = parseFloat(req.body.singleTransactionThreshold) || 0;
    if (req.body.nonPanTdsPercentage !== undefined) existingRule.nonPanTdsPercentage = parseFloat(req.body.nonPanTdsPercentage) || 20;
    if (thresholdBasis !== undefined) existingRule.thresholdBasis = thresholdBasis;
    if (deductionRule !== undefined) existingRule.deductionRule = deductionRule;
    if (thresholdTracking !== undefined) existingRule.thresholdTracking = thresholdTracking;

    if (gstApplicable !== undefined) existingRule.gstApplicable = Boolean(gstApplicable);
    if (gstTreatment !== undefined) existingRule.gstTreatment = gstTreatment;
    if (gstComponents !== undefined) existingRule.gstComponents = gstComponents;
    if (gstSeparatelyIndicated !== undefined) existingRule.gstSeparatelyIndicated = Boolean(gstSeparatelyIndicated);
    if (calculationBase !== undefined) existingRule.calculationBase = calculationBase;

    if (automaticCalculation !== undefined) existingRule.automaticCalculation = Boolean(automaticCalculation);
    if (deductionTrigger !== undefined) existingRule.deductionTrigger = deductionTrigger;
    if (applyVendorCumulativeThreshold !== undefined) existingRule.applyVendorCumulativeThreshold = Boolean(applyVendorCumulativeThreshold);
    if (recalculateOnSubsequent !== undefined) existingRule.recalculateOnSubsequent = Boolean(recalculateOnSubsequent);
    if (generateAutomaticAccountingEntry !== undefined) existingRule.generateAutomaticAccountingEntry = Boolean(generateAutomaticAccountingEntry);
    if (allowManualOverride !== undefined) existingRule.allowManualOverride = Boolean(allowManualOverride);

    if (tdsPayableLedger !== undefined) existingRule.tdsPayableLedger = tdsPayableLedger || existingRule.tdsAccount;
    if (expenseLedger !== undefined) existingRule.expenseLedger = expenseLedger && mongoose.Types.ObjectId.isValid(expenseLedger) ? expenseLedger : null;
    if (vendorLedger !== undefined) existingRule.vendorLedger = vendorLedger && mongoose.Types.ObjectId.isValid(vendorLedger) ? vendorLedger : null;
    if (adjustmentLedger !== undefined) existingRule.adjustmentLedger = adjustmentLedger && mongoose.Types.ObjectId.isValid(adjustmentLedger) ? adjustmentLedger : null;
    if (taxDetails !== undefined) {
      existingRule.taxDetails = Array.isArray(taxDetails)
        ? taxDetails.map((t) => ({
            ...t,
            tdsAccount: t.tdsAccount && mongoose.Types.ObjectId.isValid(t.tdsAccount) ? t.tdsAccount : null,
          }))
        : [];
    }

    existingRule.updatedBy = userId;
    await existingRule.save();

    const populated = await TdsConfiguration.findById(id)
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsPayableLedger', 'name code accountType')
      .populate('expenseLedger', 'name code accountType')
      .populate('vendorLedger', 'name code accountType')
      .populate('taxDetails.tdsAccount', 'name code')
      .lean();

    return successResponse(res, populated, 'TDS configuration updated successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/companies/:companyId/tds-configurations/:id
 */
export async function deleteRule(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid TDS configuration ID', 'INVALID_ID', 400);
    }

    const usage = { company: companyId, tdsConfiguration: id };
    if ((await VendorBill.exists(usage)) || (await Voucher.exists(usage))) {
      return errorResponse(
        res,
        'This TDS rule is already used on bills or advance payments and cannot be deleted. Make it inactive instead.',
        'TDS_RULE_IN_USE',
        409
      );
    }

    const rule = await TdsConfiguration.findOneAndDelete({ _id: id, company: companyId });
    if (!rule) {
      return errorResponse(res, 'TDS configuration not found', 'NOT_FOUND', 404);
    }

    return successResponse(res, { id: rule._id }, 'TDS configuration deleted successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/tds-configurations/simulate-calculation
 * Calculates TDS based on rule configuration, vendor cumulative transactions, and GST.
 */
export async function simulateCalculation(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      ruleId,
      ruleData,
      previousCumulativeAmount = 0,
      taxableAmount = 0,
      gstAmount = 0,
      isPanAvailable = true,
      nonPanRate = 20,
    } = req.body;

    let targetRule = ruleData;
    if (ruleId && mongoose.Types.ObjectId.isValid(ruleId)) {
      targetRule = await TdsConfiguration.findOne({ _id: ruleId, company: companyId }).lean();
    }

    if (!targetRule) {
      targetRule = {
        thresholdAmount: 5000000,
        tdsPercentage: 0.1,
        deductionRule: 'Exceeding Threshold',
        gstTreatment: 'Include GST in TDS Calculation',
      };
    }

    // Unless told otherwise, purchases below the limit are taken as not yet taxed
    const previousAmount = Math.max(0, Number(previousCumulativeAmount) || 0);
    const previousUndeductedAmount =
      req.body.previousUndeductedAmount ??
      (previousAmount <= (Number(targetRule.thresholdAmount) || 0) ? previousAmount : 0);

    const result = calculateApplicableTds({
      rule: targetRule,
      previousCumulativeAmount,
      previousUndeductedAmount,
      taxableAmount,
      gstAmount,
      isPanAvailable,
      nonPanRate,
    });

    return successResponse(res, result, 'TDS calculation computed successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/tds-configurations/advance-sections
 * Returns financial-year-aware TDS sections & configurable statutory rules
 */
export async function getAdvanceTdsSections(req, res, next) {
  try {
    const { companyId } = req.params;
    const { date, vendorLedgerId, partyType } = req.query;
    const result = await getAdvanceTdsOptions(companyId, {
      date: date || new Date(),
      vendorLedgerId: vendorLedgerId || null,
      partyType: partyType || '',
    });
    return successResponse(res, result, 'Financial-year aware TDS sections retrieved successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/tds-configurations/calculate-advance-tds
 * Computes TDS on advance with Normal or Gross-Up reverse calculation, PAN & FY compliance validation
 */
export async function calculateAdvancePaymentTds(req, res, next) {
  try {
    const { companyId } = req.params;
    const result = await calculateAndValidateAdvanceTds(companyId, req.body);
    return successResponse(res, result, 'Advance TDS computed successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/tds-configurations/advance-payments
 * Creates an Advance Payment voucher (Draft or Posted) with TDS & GL integration
 */
export async function createAdvancePayment(req, res, next) {
  try {
    const { companyId } = req.params;
    const userId = req.user?._id || null;
    const verifiedBranch = await resolveAuthorizedWritableBranch(
      req,
      companyId,
      extractRawBranchParam(req, { preferBody: true }),
      { required: false, actionLabel: 'create advance payments for' }
    );
    const payload = { ...(req.body || {}), branchId: verifiedBranch ? verifiedBranch._id.toString() : null, branch: null };
    const result = await createAdvancePaymentVoucher(companyId, payload, userId);
    const statusCode = 201;
    const msg =
      result.voucher.status === 'posted'
        ? `Advance Payment #${result.voucher.voucherNumber} posted successfully.`
        : `Advance Payment #${result.voucher.voucherNumber} saved as draft.`;
    return successResponse(res, result, msg, statusCode);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/tds-configurations/advance-payments/:voucherId/post
 * Posts a saved Draft Advance Payment voucher while preventing duplicate posting
 */
export async function postAdvancePayment(req, res, next) {
  try {
    const { companyId, voucherId } = req.params;
    const userId = req.user?._id || null;
    await assertAdvanceBranchAccess(req, companyId, voucherId, 'post advance payments for');
    const voucher = await postAdvancePaymentDraft(companyId, voucherId, userId);
    return successResponse(res, { voucher }, `Advance Payment #${voucher.voucherNumber} posted successfully.`);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/tds-configurations/advance-payments
 * Lists advance payment vouchers & TDS deduction history
 */
export async function listAdvancePayments(req, res, next) {
  try {
    const { companyId } = req.params;
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, extractRawBranchParam(req));
    const data = await listAdvancePaymentsWithHistory(companyId, req.query, branchScope);
    return successResponse(res, data, 'Advance payment history retrieved successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/tds-configurations/advance-payments/:voucherId
 * Returns complete TDS & audit details for an advance payment voucher
 */
export async function getAdvancePaymentById(req, res, next) {
  try {
    const { companyId, voucherId } = req.params;
    await assertAdvanceBranchAccess(req, companyId, voucherId, 'view advance payments for');
    const data = await getAdvancePaymentDetails(companyId, voucherId);
    return successResponse(res, data, 'Advance payment TDS details retrieved successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/tds-configurations/calculate-final-bill-tds
 * Computes TDS on final invoice adjusting for previous TDS deducted on advances
 */
export async function calculateFinalBillTds(req, res, next) {
  try {
    const { invoiceAmount, tdsRate, advanceAdjustments } = req.body;
    const result = calculateFinalBillTdsAdjustment({
      invoiceAmount,
      tdsRate,
      advanceAdjustments,
    });
    return successResponse(res, result, 'Final bill TDS adjustment computed successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/tds-configurations/parties/:partyId/advances
 * Retrieves unadjusted advance vouchers for party with prior TDS details
 */
export async function getPartyAdvancesWithTds(req, res, next) {
  try {
    const { companyId, partyId } = req.params;
    const includeFullyAdjusted = req.query.includeAdjusted === 'true';
    if (!mongoose.Types.ObjectId.isValid(partyId)) {
      return errorResponse(res, 'Invalid party ledger ID', 'INVALID_ID', 400);
    }
    const branchScope = await resolveAuthorizedBranchReadFilter(req, companyId, extractRawBranchParam(req));
    const filter = {
      ...(branchScope.isFiltered ? { branch: branchScope.mongoFilter } : {}),
      company: companyId,
      party: partyId,
      isAdvance: true,
      status: 'posted',
    };
    if (!includeFullyAdjusted) {
      filter.advanceRemaining = { $gt: 0 };
    }

    const advances = await Voucher.find(filter)
      .select(
        'voucherNumber referenceNumber date totalDebit totalCredit docValue advanceRemaining totalAllocated tdsDeductedOnAdvance tdsSection tdsRate tdsCalculationMode grossAdvanceAmount netDisbursedAmount tdsAct tdsFinancialYear tdsVendorPan tdsPartyType narration billAllocations postedAt createdAt createdBy postedBy'
      )
      .populate('createdBy', 'name email')
      .populate('postedBy', 'name email')
      .sort({ date: 1 })
      .lean();

    const formatted = advances.map((adv) => {
      const gross = adv.grossAdvanceAmount || adv.docValue || adv.totalDebit || adv.totalCredit || 0;
      const tds = adv.tdsDeductedOnAdvance || 0;
      const net = adv.netDisbursedAmount || Math.max(0, Math.round((gross - tds) * 100) / 100);
      const remaining = Math.round((adv.advanceRemaining || 0) * 100) / 100;
      return {
        ...adv,
        grossAdvanceAmount: gross,
        netDisbursedAmount: net,
        availableAdvance: remaining,
        adjustedAmount: Math.max(0, Math.round((gross - remaining) * 100) / 100),
      };
    });

    return successResponse(res, formatted, 'Party advances retrieved successfully');
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/tds-configurations/parties/:partyId/link-advance
 * Links eligible prior advances against open purchase invoices (prevents duplicate adjustment)
 */
export async function linkPartyAdvanceToBills(req, res, next) {
  try {
    const { companyId, partyId } = req.params;
    const { allocations, advanceAdjustments, remarks } = req.body;
    const result = await linkPriorAdvanceToPurchaseInvoices(companyId, partyId, {
      allocations,
      advanceAdjustments,
      remarks,
      userId: req.user?._id || null,
      authorizeVoucher: (voucher) => assertDocumentBranchAccess(req, voucher, 'allocate bills for'),
    });
    return successResponse(res, result, 'Prior advance linked to purchase invoice(s) successfully.', 201);
  } catch (err) {
    next(err);
  }
}

