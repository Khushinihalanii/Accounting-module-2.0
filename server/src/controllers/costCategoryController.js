import mongoose from 'mongoose';
import CostCategory from '../models/CostCategory.js';
import CostCentre from '../models/CostCentre.js';
import Voucher from '../models/Voucher.js';
import Budget from '../models/Budget.js';
import Company from '../models/Company.js';
import AuditLog from '../models/AuditLog.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { escapeRegex } from '../utils/regex.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { sanitizeScalarFilter } from '../utils/dto.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
} from '../services/codeGeneratorService.js';

export { getCostAllocationsReport } from './costCentreController.js';

function resolveCompanyId(req) {
  return (
    req.companyId ||
    req.params.companyId ||
    req.query.companyId ||
    req.body?.company ||
    req.body?.companyId ||
    req.headers['x-company-id']
  );
}

/**
 * List cost categories for a company with stats and cost centre counts
 */
export async function listCostCategories(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const { search, status } = req.query;
    const filter = { company: companyId };

    const statusFilter = sanitizeScalarFilter(status);
    if (statusFilter && ['active', 'inactive'].includes(statusFilter.toLowerCase())) {
      filter.status = statusFilter.toLowerCase();
    }

    const safeSearch = escapeRegex(search);
    if (safeSearch) {
      filter.$or = [
        { name: { $regex: safeSearch, $options: 'i' } },
        { code: { $regex: safeSearch, $options: 'i' } },
        { description: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const categories = await CostCategory.find(filter)
      .sort({ name: 1 })
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');

    // Aggregate cost centre counts per category for this company
    const counts = await CostCentre.aggregate([
      { $match: { company: new mongoose.Types.ObjectId(companyId) } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]);

    const countMap = new Map();
    counts.forEach((c) => {
      countMap.set(c._id.toString(), c.count);
    });

    const enriched = categories.map((cat) => {
      const obj = cat.toObject();
      obj.costCentresCount = countMap.get(cat._id.toString()) || 0;
      return obj;
    });

    // Stats
    const [totalCategories, activeCategories, inactiveCategories, allocationAgg] = await Promise.all([
      CostCategory.countDocuments({ company: companyId }),
      CostCategory.countDocuments({ company: companyId, status: 'active' }),
      CostCategory.countDocuments({ company: companyId, status: 'inactive' }),
      Voucher.aggregate([
        {
          $match: {
            company: new mongoose.Types.ObjectId(companyId),
            status: 'posted',
            'entries.costCentreAllocations.0': { $exists: true },
          },
        },
        { $unwind: '$entries' },
        { $unwind: '$entries.costCentreAllocations' },
        {
          $group: {
            _id: null,
            totalAmount: {
              $sum: {
                $cond: [
                  { $eq: ['$entries.type', 'Cr'] },
                  { $multiply: ['$entries.costCentreAllocations.amount', -1] },
                  '$entries.costCentreAllocations.amount',
                ],
              },
            },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const totalAllocations = allocationAgg[0]?.count || 0;
    const totalAllocatedAmount = Math.round((allocationAgg[0]?.totalAmount || 0) * 100) / 100;

    return successResponse(res, {
      categories: enriched,
      stats: {
        total: totalCategories,
        active: activeCategories,
        inactive: inactiveCategories,
        totalAllocations,
        totalAllocatedAmount,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get category statistics
 */
export async function getCostCategoryStats(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const [total, active, inactive, allocationAgg] = await Promise.all([
      CostCategory.countDocuments({ company: companyId }),
      CostCategory.countDocuments({ company: companyId, status: 'active' }),
      CostCategory.countDocuments({ company: companyId, status: 'inactive' }),
      Voucher.aggregate([
        {
          $match: {
            company: new mongoose.Types.ObjectId(companyId),
            status: 'posted',
            'entries.costCentreAllocations.0': { $exists: true },
          },
        },
        { $unwind: '$entries' },
        { $unwind: '$entries.costCentreAllocations' },
        {
          $group: {
            _id: null,
            totalAmount: {
              $sum: {
                $cond: [
                  { $eq: ['$entries.type', 'Cr'] },
                  { $multiply: ['$entries.costCentreAllocations.amount', -1] },
                  '$entries.costCentreAllocations.amount',
                ],
              },
            },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const totalAllocations = allocationAgg[0]?.count || 0;
    const totalAllocatedAmount = Math.round((allocationAgg[0]?.totalAmount || 0) * 100) / 100;

    return successResponse(res, {
      stats: {
        total,
        active,
        inactive,
        totalAllocations,
        totalAllocatedAmount,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get single cost category by ID
 */
export async function getCostCategory(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }
    const category = await CostCategory.findOne({ _id: id, company: companyId })
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');

    if (!category) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }

    const costCentresCount = await CostCentre.countDocuments({
      category: category._id,
      company: companyId,
    });
    const obj = category.toObject();
    obj.costCentresCount = costCentresCount;

    return successResponse(res, { category: obj });
  } catch (err) {
    next(err);
  }
}

/**
 * Get next auto-generated cost category code (e.g. CCAT-001)
 */
export async function getNextCostCategoryCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const result = await previewNextCode({
      companyId,
      ...MASTER_CODE_CONFIG.CostCategory,
      model: CostCategory,
    });
    return successResponse(res, { nextCode: result.code });
  } catch (err) {
    next(err);
  }
}

/**
 * Create a new cost category
 */
export async function createCostCategory(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const company = await Company.findById(companyId);
    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    const { name, code, autoGenerateCode, description, status } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Cost category name is required.', 'VALIDATION_ERROR', 400);
    }

    const normalizedName = name.trim();
    const shouldAutoGenerate = Boolean(autoGenerateCode) || !code || !code.trim();

    // Check name uniqueness per company (case-insensitive)
    const existingName = await CostCategory.findOne({
      company: companyId,
      name: { $regex: `^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    });
    if (existingName) {
      return errorResponse(
        res,
        `A cost category with name '${normalizedName}' already exists for this company.`,
        'DUPLICATE_NAME',
        409
      );
    }

    let category;
    if (shouldAutoGenerate) {
      category = await saveWithCodeRetry(
        async (assignedCode) => {
          const doc = new CostCategory({
            company: companyId,
            name: normalizedName,
            code: assignedCode,
            description: (description || '').trim(),
            status: status === 'inactive' ? 'inactive' : 'active',
            createdBy: req.user?._id || null,
            updatedBy: req.user?._id || null,
          });
          return doc.save();
        },
        () =>
          allocateNextCode({
            companyId,
            ...MASTER_CODE_CONFIG.CostCategory,
            model: CostCategory,
          })
      );
    } else {
      const normalizedCode = code.trim().toUpperCase();
      const existingCode = await CostCategory.findOne({
        company: companyId,
        code: normalizedCode,
      });
      if (existingCode) {
        return errorResponse(
          res,
          `A cost category with code '${normalizedCode}' already exists for this company.`,
          'DUPLICATE_CODE',
          409
        );
      }

      category = new CostCategory({
        company: companyId,
        name: normalizedName,
        code: normalizedCode,
        description: (description || '').trim(),
        status: status === 'inactive' ? 'inactive' : 'active',
        createdBy: req.user?._id || null,
        updatedBy: req.user?._id || null,
      });
      await category.save();
      await syncSequenceFloor({
        companyId,
        ...MASTER_CODE_CONFIG.CostCategory,
        codeValue: normalizedCode,
      });
    }

    await AuditLog.create({
      action: 'COST_CATEGORY_CREATED',
      targetId: category._id,
      targetName: category.name,
      company: companyId,
      performedBy: req.user?._id || null,
      details: { code: category.code, status: category.status },
    });

    return successResponse(res, {
      message: `Cost category '${category.name}' created successfully.`,
      category,
    }, 201);
  } catch (err) {
    if (err.code === 11000) {
      return errorResponse(res, 'A cost category with this name or code already exists.', 'DUPLICATE_RECORD', 409);
    }
    next(err);
  }
}

/**
 * Update an existing cost category
 */
export async function updateCostCategory(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }
    const category = await CostCategory.findOne({ _id: id, company: companyId });

    if (!category) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }

    const { name, code, description, status } = req.body;

    assertCodeImmutable(category.code, code, 'Cost Category');

    if (name) {
      const normalizedName = name.trim();
      if (normalizedName.toLowerCase() !== category.name.toLowerCase()) {
        const existingName = await CostCategory.findOne({
          company: category.company,
          name: { $regex: `^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
          _id: { $ne: category._id },
        });
        if (existingName) {
          return errorResponse(
            res,
            `A cost category with name '${normalizedName}' already exists for this company.`,
            'DUPLICATE_NAME',
            409
          );
        }
      }
      category.name = normalizedName;
    }

    if (description !== undefined) {
      category.description = (description || '').trim();
    }

    if (status && ['active', 'inactive'].includes(status)) {
      category.status = status;
    }

    category.updatedBy = req.user?._id || null;
    await category.save();

    await AuditLog.create({
      action: 'COST_CATEGORY_UPDATED',
      targetId: category._id,
      targetName: category.name,
      company: category.company,
      performedBy: req.user?._id || null,
      details: { code: category.code, status: category.status },
    });

    return successResponse(res, {
      message: `Cost category '${category.name}' updated successfully.`,
      category,
    });
  } catch (err) {
    if (err.code === 11000) {
      return errorResponse(res, 'A cost category with this name or code already exists.', 'DUPLICATE_RECORD', 409);
    }
    next(err);
  }
}

/**
 * Update status (active/inactive)
 */
export async function updateCostCategoryStatus(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'inactive'].includes(status)) {
      return errorResponse(res, "Status must be 'active' or 'inactive'.", 'VALIDATION_ERROR', 400);
    }

    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }

    const category = await CostCategory.findOne({ _id: id, company: companyId });
    if (!category) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }

    category.status = status;
    category.updatedBy = req.user?._id || null;
    await category.save();

    return successResponse(res, {
      message: `Cost category '${category.name}' status changed to ${status}.`,
      category,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Delete a cost category with safety checks
 * Prevents deleting if associated cost centres exist
 */
export async function deleteCostCategory(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }
    const category = await CostCategory.findOne({ _id: id, company: companyId });

    if (!category) {
      return errorResponse(res, 'Cost category not found.', 'NOT_FOUND', 404);
    }

    // Dependency check: count cost centres belonging to this category
    const associatedCentres = await CostCentre.find({
      category: category._id,
      company: companyId,
    })
      .select('name code')
      .limit(5);
    const count = await CostCentre.countDocuments({
      category: category._id,
      company: companyId,
    });

    if (count > 0) {
      const centreNames = associatedCentres.map((c) => `${c.name} (${c.code})`).join(', ');
      const extra = count > 5 ? ` and ${count - 5} more` : '';
      return errorResponse(
        res,
        `Cannot delete cost category '${category.name}' because it contains ${count} associated cost centre(s) (${centreNames}${extra}). Please reassign or delete these cost centres first, or deactivate the category instead.`,
        'DEPENDENCY_EXISTS',
        400,
        {
          costCentresCount: count,
          canDeactivate: true,
        }
      );
    }

    const uses = await withCompanyBooksLock(companyId, async () => {
      const [inVouchers, inBudgets] = await Promise.all([
        Voucher.exists({ company: companyId, 'entries.costCentreAllocations.costCategory': category._id }),
        Budget.exists({ company: companyId, 'allocations.costCategory': category._id }),
      ]);
      const found = [inVouchers && 'vouchers', inBudgets && 'budgets'].filter(Boolean);
      if (found.length === 0) await CostCategory.deleteOne({ _id: category._id, company: companyId });
      return found;
    });
    if (uses.length > 0) {
      return errorResponse(
        res,
        `Cannot delete cost category '${category.name}' because it is used in ${uses.join(', ')}. Deactivate it instead.`,
        'COST_CATEGORY_IN_USE',
        409,
        { usedIn: uses, canDeactivate: true }
      );
    }

    await AuditLog.create({
      action: 'COST_CATEGORY_DELETED',
      targetId: category._id,
      targetName: category.name,
      company: category.company,
      performedBy: req.user?._id || null,
      details: { code: category.code },
    });

    return successResponse(res, {
      message: `Cost category '${category.name}' has been permanently deleted.`,
      categoryId: category._id,
    });
  } catch (err) {
    next(err);
  }
}

