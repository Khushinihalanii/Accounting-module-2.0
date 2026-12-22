import mongoose from 'mongoose';
import VoucherType, { VOUCHER_CATEGORIES } from '../models/VoucherType.js';
import AuditLog from '../models/AuditLog.js';
import { getClientIp } from '../utils/tenantScope.js';
import {
  seedCompanyPredefinedVoucherTypes,
  validateVoucherTypeDeletion,
  calculateVoucherTypeStats,
  validateNumberingSettings,
} from '../services/voucherTypeService.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * List all voucher types for a company with search, category filter, nature filter, and pagination
 */
export async function listVoucherTypes(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      search = '',
      category = '',
      nature = '',
      isSystem,
      isActive,
      page,
      limit,
    } = req.query;

    // Ensure predefined voucher types exist for this company
    const count = await VoucherType.countDocuments({ company: companyId });
    if (count === 0) {
      await seedCompanyPredefinedVoucherTypes(companyId, req.user?._id);
    }

    const filter = { company: companyId };

    if (search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      filter.$or = [
        { name: regex },
        { alias: regex },
        { category: regex },
        { description: regex },
        { prefix: regex },
        { suffix: regex },
      ];
    }

    if (category && VOUCHER_CATEGORIES.includes(category)) {
      filter.category = category;
    }

    if (nature && ['Accounting', 'Inventory', 'Non-Accounting'].includes(nature)) {
      filter.nature = nature;
    }

    if (typeof isSystem !== 'undefined') {
      filter.isSystem = isSystem === 'true';
    }

    if (typeof isActive !== 'undefined') {
      filter.isActive = isActive === 'true';
    }

    let query = VoucherType.find(filter)
      .sort({ nature: 1, name: 1 })
      .collation({ locale: 'en', strength: 2 });

    const total = await VoucherType.countDocuments(filter);

    let voucherTypes;
    if (page && limit) {
      const p = Math.max(1, parseInt(page, 10));
      const l = Math.max(1, Math.min(100, parseInt(limit, 10)));
      voucherTypes = await query.skip((p - 1) * l).limit(l);
    } else {
      voucherTypes = await query;
    }

    const stats = await calculateVoucherTypeStats(companyId);

    return successResponse(res, {
      voucherTypes,
      total,
      stats,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Retrieve statistical metrics for company voucher types
 */
export async function getVoucherTypeStats(req, res, next) {
  try {
    const { companyId } = req.params;
    const stats = await calculateVoucherTypeStats(companyId);
    return successResponse(res, { stats });
  } catch (err) {
    next(err);
  }
}

/**
 * Retrieve single voucher type by ID
 */
export async function getVoucherType(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher type ID format', 'INVALID_ID', 400);
    }

    const voucherType = await VoucherType.findOne({ _id: id, company: companyId });
    if (!voucherType) {
      return errorResponse(res, 'Voucher type not found', 'NOT_FOUND', 404);
    }

    return successResponse(res, { voucherType });
  } catch (err) {
    next(err);
  }
}

/**
 * Create a new custom voucher type under a standard voucher category
 */
export async function createVoucherType(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      name,
      alias,
      category,
      nature,
      description,
      numberingMethod = 'Automatic',
      preventDuplicates = true,
      startingNumber = 1,
      widthOfNumericalPart = 0,
      prefillWithZero = false,
      restartPeriodicity = 'Yearly',
      prefix = '',
      suffix = '',
      allowZeroValuedTransactions = false,
      isOptionalByDefault = false,
      allowNarrationPerLedger = false,
      allowCommonNarration = true,
      printAfterSaving = false,
      isActive = true,
    } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Voucher type name is required.', 'NAME_REQUIRED', 400);
    }

    if (!category || !VOUCHER_CATEGORIES.includes(category)) {
      return errorResponse(res, 'Valid voucher category is required.', 'INVALID_CATEGORY', 400);
    }

    // Validate numbering configuration
    try {
      validateNumberingSettings(req.body);
    } catch (valErr) {
      return errorResponse(res, valErr.message, valErr.code || 'VALIDATION_ERROR', valErr.statusCode || 400);
    }

    // Check duplicate name within the same company
    const existing = await VoucherType.findOne({
      company: companyId,
      name: name.trim(),
    }).collation({ locale: 'en', strength: 2 });

    if (existing) {
      return errorResponse(
        res,
        `A voucher type named "${name.trim()}" already exists in this company.`,
        'DUPLICATE_VOUCHER_TYPE_NAME',
        409
      );
    }

    // Auto-resolve nature if not explicitly provided
    let resolvedNature = nature;
    if (!resolvedNature) {
      if (['Memorandum', 'Reversing Journal'].includes(category)) {
        resolvedNature = 'Non-Accounting';
      } else if (
        [
          'Receipt Note',
          'Delivery Note',
          'Rejections In',
          'Rejections Out',
          'Stock Journal',
          'Physical Stock',
        ].includes(category)
      ) {
        resolvedNature = 'Inventory';
      } else {
        resolvedNature = 'Accounting';
      }
    }

    const voucherType = await VoucherType.create({
      company: companyId,
      name: name.trim(),
      alias: (alias || '').trim(),
      category,
      nature: resolvedNature,
      isSystem: false,
      isActive: isActive !== false,
      description: (description || '').trim(),
      numberingMethod,
      preventDuplicates: Boolean(preventDuplicates),
      startingNumber: Number(startingNumber) || 1,
      widthOfNumericalPart: Number(widthOfNumericalPart) || 0,
      prefillWithZero: Boolean(prefillWithZero),
      restartPeriodicity,
      prefix: (prefix || '').trim(),
      suffix: (suffix || '').trim(),
      allowZeroValuedTransactions: Boolean(allowZeroValuedTransactions),
      isOptionalByDefault: Boolean(isOptionalByDefault),
      allowNarrationPerLedger: Boolean(allowNarrationPerLedger),
      allowCommonNarration: Boolean(allowCommonNarration),
      printAfterSaving: Boolean(printAfterSaving),
      createdBy: req.user?._id,
    });

    return successResponse(res, { voucherType }, 201);
  } catch (err) {
    if (err.code === 11000) {
      return errorResponse(
        res,
        'A voucher type with this name already exists in this company.',
        'DUPLICATE_VOUCHER_TYPE_NAME',
        409
      );
    }
    next(err);
  }
}

/**
 * Alter an existing voucher type
 * System voucher types are protected from name and category alteration
 */
export async function updateVoucherType(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid voucher type ID format', 'INVALID_ID', 400);
    }

    const voucherType = await VoucherType.findOne({ _id: id, company: companyId });
    if (!voucherType) {
      return errorResponse(res, 'Voucher type not found', 'NOT_FOUND', 404);
    }

    // Validate numbering settings if present in body
    try {
      validateNumberingSettings(req.body);
    } catch (valErr) {
      return errorResponse(res, valErr.message, valErr.code || 'VALIDATION_ERROR', valErr.statusCode || 400);
    }

    const {
      name,
      alias,
      category,
      nature,
      description,
      numberingMethod,
      preventDuplicates,
      startingNumber,
      widthOfNumericalPart,
      prefillWithZero,
      restartPeriodicity,
      prefix,
      suffix,
      allowZeroValuedTransactions,
      isOptionalByDefault,
      allowNarrationPerLedger,
      allowCommonNarration,
      printAfterSaving,
      isActive,
    } = req.body;

    // Protection for System voucher types
    if (voucherType.isSystem) {
      if (name && name.trim().toLowerCase() !== voucherType.name.toLowerCase()) {
        return errorResponse(
          res,
          `Cannot rename system-defined voucher type "${voucherType.name}".`,
          'SYSTEM_VOUCHER_TYPE_PROTECTED',
          403
        );
      }
      if (category && category !== voucherType.category) {
        return errorResponse(
          res,
          `Cannot change category of system-defined voucher type "${voucherType.name}".`,
          'SYSTEM_VOUCHER_TYPE_PROTECTED',
          403
        );
      }
    } else {
      // Custom voucher type: check duplicate name if name changed
      if (name && name.trim().toLowerCase() !== voucherType.name.toLowerCase()) {
        const existing = await VoucherType.findOne({
          company: companyId,
          name: name.trim(),
          _id: { $ne: id },
        }).collation({ locale: 'en', strength: 2 });

        if (existing) {
          return errorResponse(
            res,
            `A voucher type named "${name.trim()}" already exists in this company.`,
            'DUPLICATE_VOUCHER_TYPE_NAME',
            409
          );
        }
        voucherType.name = name.trim();
      }

      if (category) {
        voucherType.category = category;
      }
      if (nature) {
        voucherType.nature = nature;
      }
    }

    // Configurable fields on both system and custom types
    if (typeof alias !== 'undefined') voucherType.alias = alias.trim();
    if (typeof description !== 'undefined') voucherType.description = description.trim();
    if (typeof numberingMethod !== 'undefined') voucherType.numberingMethod = numberingMethod;
    if (typeof preventDuplicates !== 'undefined') voucherType.preventDuplicates = Boolean(preventDuplicates);
    if (typeof startingNumber !== 'undefined') voucherType.startingNumber = Number(startingNumber);
    if (typeof widthOfNumericalPart !== 'undefined') voucherType.widthOfNumericalPart = Number(widthOfNumericalPart);
    if (typeof prefillWithZero !== 'undefined') voucherType.prefillWithZero = Boolean(prefillWithZero);
    if (typeof restartPeriodicity !== 'undefined') voucherType.restartPeriodicity = restartPeriodicity;
    if (typeof prefix !== 'undefined') voucherType.prefix = prefix.trim();
    if (typeof suffix !== 'undefined') voucherType.suffix = suffix.trim();

    if (typeof allowZeroValuedTransactions !== 'undefined')
      voucherType.allowZeroValuedTransactions = Boolean(allowZeroValuedTransactions);
    if (typeof isOptionalByDefault !== 'undefined')
      voucherType.isOptionalByDefault = Boolean(isOptionalByDefault);
    if (typeof allowNarrationPerLedger !== 'undefined')
      voucherType.allowNarrationPerLedger = Boolean(allowNarrationPerLedger);
    if (typeof allowCommonNarration !== 'undefined')
      voucherType.allowCommonNarration = Boolean(allowCommonNarration);
    if (typeof printAfterSaving !== 'undefined')
      voucherType.printAfterSaving = Boolean(printAfterSaving);
    if (typeof isActive !== 'undefined')
      voucherType.isActive = Boolean(isActive);

    voucherType.updatedBy = req.user?._id;

    await voucherType.save();

    return successResponse(res, { voucherType });
  } catch (err) {
    if (err.code === 11000) {
      return errorResponse(
        res,
        'A voucher type with this name already exists in this company.',
        'DUPLICATE_VOUCHER_TYPE_NAME',
        409
      );
    }
    next(err);
  }
}

/**
 * Delete a custom voucher type (protected against system types and referenced types)
 */
export async function deleteVoucherType(req, res, next) {
  try {
    const { companyId, id } = req.params;

    const voucherType = await validateVoucherTypeDeletion(companyId, id);
    await VoucherType.deleteOne({ _id: voucherType._id });

    try {
      await AuditLog.create({
        company: companyId,
        performedBy: req.user?._id || null,
        action: 'VOUCHER_TYPE_DELETED',
        targetType: 'VoucherType',
        targetId: voucherType._id,
        targetName: voucherType.name,
        ipAddress: getClientIp(req),
        details: { category: voucherType.category, code: voucherType.code },
      });
    } catch (auditErr) {
      console.warn('Failed to record AuditLog on voucher type delete:', auditErr.message);
    }

    return successResponse(res, {
      message: `Voucher type "${voucherType.name}" deleted successfully.`,
      deletedId: voucherType._id,
    });
  } catch (err) {
    if (err.statusCode) {
      return errorResponse(res, err.message, err.code, err.statusCode);
    }
    next(err);
  }
}

/**
 * Explicit trigger to initialize predefined voucher types for a company
 */
export async function initializePredefinedVoucherTypes(req, res, next) {
  try {
    const { companyId } = req.params;
    const seeded = await seedCompanyPredefinedVoucherTypes(companyId, req.user?._id);
    const stats = await calculateVoucherTypeStats(companyId);

    return successResponse(res, {
      message: 'Predefined voucher types initialized successfully.',
      count: seeded.length,
      stats,
    });
  } catch (err) {
    next(err);
  }
}
