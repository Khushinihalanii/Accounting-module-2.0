import mongoose from 'mongoose';
import ServiceChargeOther from '../models/ServiceChargeOther.js';
import {
  getNextServiceCode,
  allocateNextServiceCode,
  calculateServiceChargeStats,
  listServiceCharges,
} from '../services/serviceChargeOtherService.js';
import { successResponse, errorResponse } from '../utils/response.js';
import {
  syncSequenceFloor,
  assertCodeImmutable,
} from '../services/codeGeneratorService.js';

/**
 * GET /api/companies/:companyId/service-charges-others/dashboard-stats
 */
export async function getDashboardStats(req, res, next) {
  try {
    const { companyId } = req.params;
    const stats = await calculateServiceChargeStats(companyId);
    return successResponse(res, stats, 200);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/service-charges-others/next-code
 */
export async function getNextCode(req, res, next) {
  try {
    const { companyId } = req.params;
    const { prefix = 'SCO', branchId = null, branch = null } = req.query;
    const serviceCode = await getNextServiceCode(companyId, prefix, branchId || branch || null);
    return successResponse(res, { serviceCode, nextCode: serviceCode }, 200);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/service-charges-others
 */
export async function listCharges(req, res, next) {
  try {
    const { companyId } = req.params;
    const { search, serviceType, status, branchId, branch, tdsApplicable, page, limit, sortBy, sortOrder } = req.query;

    const result = await listServiceCharges(companyId, {
      search,
      serviceType,
      status,
      branchId: branchId || branch || '',
      tdsApplicable,
      page,
      limit,
      sortBy,
      sortOrder,
    });

    const stats = await calculateServiceChargeStats(companyId);

    return successResponse(
      res,
      {
        items: result.items,
        services: result.items,
        pagination: result.pagination,
        stats,
      },
      200
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/companies/:companyId/service-charges-others/:id
 */
export async function getChargeById(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid Service Charge ID', 'INVALID_ID', 400);
    }

    const item = await ServiceChargeOther.findOne({ _id: id, company: companyId })
      .populate('branch', 'name code city isPrimary')
      .populate('expenseAccount', 'name code accountType')
      .populate('serviceProvider', 'name code accountType phone')
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsConfiguration', 'ruleName documentNumber tdsNature thresholdAmount')
      .lean();

    if (!item) {
      return errorResponse(res, 'Service Charge master not found', 'NOT_FOUND', 404);
    }

    return successResponse(res, item, 200);
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/service-charges-others
 */
export async function createCharge(req, res, next) {
  try {
    const { companyId } = req.params;
    const userId = req.user?._id || null;

    const {
      serviceCode,
      serviceName,
      serviceType = 'Maintenance Services',
      serviceTypeCode = 'MSC',
      branch,
      serviceProvider,
      expenseAccount,
      status = 'active',
      remarks = '',
      tdsApplicable = true,
      tdsConfiguration,
      serviceNature = '194C',
      tdsAccount,
      tdsPercentage = 1.0,
      effectiveFrom,
      effectiveTo,
      poojaType = 'NONE',
      subscriptionType = 'NONE',
      defaultTaxRate = 18,
    } = req.body;

    // Validations
    if (!serviceName || !serviceName.trim()) {
      return errorResponse(res, 'Service Name is required', 'MISSING_REQUIRED_FIELD', 400);
    }

    if (!expenseAccount) {
      return errorResponse(res, 'Expense Account ledger is required', 'MISSING_REQUIRED_FIELD', 400);
    }

    // Auto-generate serviceCode atomically when requested or omitted
    const shouldAutoGenerate = Boolean(req.body.autoGenerateCode) || !serviceCode || !serviceCode.trim();
    let finalCode;
    if (shouldAutoGenerate) {
      finalCode = await allocateNextServiceCode(companyId, 'SCO', branch || null);
    } else {
      finalCode = serviceCode.trim().toUpperCase();
      await syncSequenceFloor({
        companyId,
        branchId: branch || null,
        entityType: 'ServiceChargeOther:SCO',
        entityPrefix: 'SCO',
        codeValue: finalCode,
      });
    }

    // Check duplicate service code
    const existing = await ServiceChargeOther.findOne({
      company: companyId,
      serviceCode: finalCode,
    });
    if (existing) {
      return errorResponse(
        res,
        `Service Code "${finalCode}" already exists for this company. Please use a unique code.`,
        'DUPLICATE_SERVICE_CODE',
        409
      );
    }

    const isTdsApplicable = Boolean(tdsApplicable);
    const parsedTdsPct = tdsPercentage !== undefined && tdsPercentage !== null && tdsPercentage !== ''
      ? parseFloat(tdsPercentage)
      : 0;
    const resolvedTdsPct = isTdsApplicable && Number.isFinite(parsedTdsPct) ? parsedTdsPct : 0;
    const parsedTaxRate = defaultTaxRate !== undefined && defaultTaxRate !== null && defaultTaxRate !== ''
      ? parseFloat(defaultTaxRate)
      : 18;
    const resolvedTaxRate = Number.isFinite(parsedTaxRate) ? parsedTaxRate : 18;

    const created = await ServiceChargeOther.create({
      company: companyId,
      serviceCode: finalCode,
      serviceName: serviceName.trim(),
      serviceType: serviceType.trim(),
      serviceTypeCode: (serviceTypeCode || 'MSC').toUpperCase(),
      branch: branch || null,
      serviceProvider: serviceProvider || null,
      expenseAccount,
      status,
      remarks: remarks ? remarks.trim() : '',
      tdsApplicable: isTdsApplicable,
      tdsConfiguration: isTdsApplicable ? (tdsConfiguration || null) : null,
      serviceNature: isTdsApplicable ? (serviceNature ? serviceNature.trim() : '194C') : '',
      tdsAccount: isTdsApplicable ? (tdsAccount || null) : null,
      tdsPercentage: resolvedTdsPct,
      effectiveFrom: isTdsApplicable && effectiveFrom ? new Date(effectiveFrom) : (isTdsApplicable ? new Date() : null),
      effectiveTo: isTdsApplicable && effectiveTo ? new Date(effectiveTo) : null,
      poojaType,
      subscriptionType,
      defaultTaxRate: resolvedTaxRate,
      createdBy: userId,
    });

    const populated = await ServiceChargeOther.findById(created._id)
      .populate('branch', 'name code city isPrimary')
      .populate('expenseAccount', 'name code accountType')
      .populate('serviceProvider', 'name code accountType phone')
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsConfiguration', 'ruleName documentNumber tdsNature thresholdAmount')
      .lean();

    return successResponse(res, populated, 201);
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/companies/:companyId/service-charges-others/:id
 */
export async function updateCharge(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const userId = req.user?._id || null;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid Service Charge ID', 'INVALID_ID', 400);
    }

    const existing = await ServiceChargeOther.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Service Charge master not found', 'NOT_FOUND', 404);
    }

    const {
      serviceCode,
      serviceName,
      serviceType,
      serviceTypeCode,
      branch,
      serviceProvider,
      expenseAccount,
      status,
      remarks,
      tdsApplicable,
      tdsConfiguration,
      serviceNature,
      tdsAccount,
      tdsPercentage,
      effectiveFrom,
      effectiveTo,
      poojaType,
      subscriptionType,
      defaultTaxRate,
    } = req.body;

    if (serviceName !== undefined && !serviceName.trim()) {
      return errorResponse(res, 'Service Name cannot be empty', 'INVALID_FIELD', 400);
    }

    if (expenseAccount !== undefined && !expenseAccount) {
      return errorResponse(res, 'Expense Account cannot be empty', 'INVALID_FIELD', 400);
    }

    assertCodeImmutable(existing.serviceCode, serviceCode, 'Service Charge');

    if (serviceName !== undefined) existing.serviceName = serviceName.trim();
    if (serviceType !== undefined) existing.serviceType = serviceType.trim();
    if (serviceTypeCode !== undefined) existing.serviceTypeCode = serviceTypeCode.toUpperCase();
    if (branch !== undefined) existing.branch = branch || null;
    if (serviceProvider !== undefined) existing.serviceProvider = serviceProvider || null;
    if (expenseAccount !== undefined) existing.expenseAccount = expenseAccount;
    if (status !== undefined) existing.status = status;
    if (remarks !== undefined) existing.remarks = remarks.trim();

    if (tdsApplicable !== undefined) existing.tdsApplicable = Boolean(tdsApplicable);
    if (existing.tdsApplicable === false) {
      existing.tdsConfiguration = null;
      existing.serviceNature = '';
      existing.tdsAccount = null;
      existing.tdsPercentage = 0;
      existing.effectiveFrom = null;
      existing.effectiveTo = null;
    } else {
      if (tdsConfiguration !== undefined) existing.tdsConfiguration = tdsConfiguration || null;
      if (serviceNature !== undefined) existing.serviceNature = serviceNature.trim();
      if (tdsAccount !== undefined) existing.tdsAccount = tdsAccount || null;
      if (tdsPercentage !== undefined) {
        const parsedTds = parseFloat(tdsPercentage);
        existing.tdsPercentage = Number.isFinite(parsedTds) ? parsedTds : 0;
      }
      if (effectiveFrom !== undefined) existing.effectiveFrom = effectiveFrom ? new Date(effectiveFrom) : null;
      if (effectiveTo !== undefined) existing.effectiveTo = effectiveTo ? new Date(effectiveTo) : null;
    }

    if (poojaType !== undefined) existing.poojaType = poojaType;
    if (subscriptionType !== undefined) existing.subscriptionType = subscriptionType;
    if (defaultTaxRate !== undefined) {
      const parsedTax = parseFloat(defaultTaxRate);
      existing.defaultTaxRate = Number.isFinite(parsedTax) ? parsedTax : 0;
    }

    existing.updatedBy = userId;
    await existing.save();

    const populated = await ServiceChargeOther.findById(id)
      .populate('branch', 'name code city isPrimary')
      .populate('expenseAccount', 'name code accountType')
      .populate('serviceProvider', 'name code accountType phone')
      .populate('tdsAccount', 'name code accountType')
      .populate('tdsConfiguration', 'ruleName documentNumber tdsNature thresholdAmount')
      .lean();

    return successResponse(res, populated, 200);
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/companies/:companyId/service-charges-others/:id
 */
export async function deleteCharge(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid Service Charge ID', 'INVALID_ID', 400);
    }

    const deleted = await ServiceChargeOther.findOneAndDelete({ _id: id, company: companyId });
    if (!deleted) {
      return errorResponse(res, 'Service Charge master not found', 'NOT_FOUND', 404);
    }

    return successResponse(res, { id: deleted._id }, 200);
  } catch (err) {
    next(err);
  }
}

