import mongoose from 'mongoose';
import TdsConfiguration from '../models/TdsConfiguration.js';
import Ledger from '../models/Ledger.js';
import Voucher from '../models/Voucher.js';
import {
  getNextDocumentNumber,
  allocateNextDocumentNumber,
  calculateTdsDashboardStats,
  listTdsConfigurations,
  checkRuleOverlap,
} from '../services/tdsConfigurationService.js';
import {
  calculateApplicableTds,
  calculateAdvanceTds,
  calculateFinalBillTdsAdjustment,
} from '../services/tdsCalculationEngine.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  syncSequenceFloor,
  assertCodeImmutable,
} from '../services/codeGeneratorService.js';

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
      transactionType = 'Purchase',
      applicableTo = 'Vendor',
      tdsPercentage,
      effectiveFrom,
      effectiveTo,
      status = 'active',
      description,
      thresholdType = 'Financial Year Aggregate',
      thresholdAmount = 5000000,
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
      transactionType,
      applicableTo,
      tdsPercentage: parseFloat(tdsPercentage),
      effectiveFrom: startDate,
      effectiveTo: effectiveTo ? new Date(effectiveTo) : null,
      status,
      description: description || '',
      thresholdType,
      thresholdAmount: parseFloat(thresholdAmount) || 0,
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

    const startDate = effectiveFrom ? new Date(effectiveFrom) : existingRule.effectiveFrom;
    const endDate = effectiveTo !== undefined ? (effectiveTo ? new Date(effectiveTo) : null) : existingRule.effectiveTo;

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
    if (transactionType !== undefined) existingRule.transactionType = transactionType;
    if (applicableTo !== undefined) existingRule.applicableTo = applicableTo;
    if (tdsPercentage !== undefined) existingRule.tdsPercentage = parseFloat(tdsPercentage);
    if (effectiveFrom !== undefined) existingRule.effectiveFrom = startDate;
    if (effectiveTo !== undefined) existingRule.effectiveTo = endDate;
    if (status !== undefined) existingRule.status = status;
    if (description !== undefined) existingRule.description = description;

    if (thresholdType !== undefined) existingRule.thresholdType = thresholdType;
    if (thresholdAmount !== undefined) existingRule.thresholdAmount = parseFloat(thresholdAmount) || 0;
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

    const result = calculateApplicableTds({
      rule: targetRule,
      previousCumulativeAmount,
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
 * POST /api/companies/:companyId/tds-configurations/calculate-advance-tds
 * Computes TDS on advance with Normal or Gross-Up reverse calculation
 */
export async function calculateAdvancePaymentTds(req, res, next) {
  try {
    const { amount, tdsRate, calculationMode, tdsSection } = req.body;
    const result = calculateAdvanceTds({
      amount,
      tdsRate,
      calculationMode,
      tdsSection,
    });
    return successResponse(res, result, 'Advance TDS computed successfully');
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
    const advances = await Voucher.find({
      company: companyId,
      party: partyId,
      isAdvance: true,
      status: 'posted',
      advanceRemaining: { $gt: 0 },
    })
      .select(
        'voucherNumber date totalDebit totalCredit advanceRemaining tdsDeductedOnAdvance tdsSection tdsRate tdsCalculationMode grossAdvanceAmount netDisbursedAmount narration'
      )
      .sort({ date: 1 })
      .lean();

    return successResponse(res, advances, 'Party advances retrieved successfully');
  } catch (err) {
    next(err);
  }
}

