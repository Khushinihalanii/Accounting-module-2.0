import mongoose from 'mongoose';
import CostCentre from '../models/CostCentre.js';
import CostCategory from '../models/CostCategory.js';
import Company from '../models/Company.js';
import AuditLog from '../models/AuditLog.js';
import { successResponse, errorResponse } from '../utils/response.js';

function resolveCompanyId(req) {
  return (
    req.params.companyId ||
    req.query.companyId ||
    req.body.company ||
    req.headers['x-company-id']
  );
}

/**
 * Check if setting prospectiveParentId as parent of centreId would create a cycle
 */
async function wouldCreateCircularHierarchy(centreId, prospectiveParentId) {
  if (!prospectiveParentId) return false;
  if (centreId.toString() === prospectiveParentId.toString()) return true;

  let currentId = prospectiveParentId;
  const visited = new Set([centreId.toString()]);

  while (currentId) {
    if (visited.has(currentId.toString())) {
      return true; // Cycle detected
    }
    visited.add(currentId.toString());

    const parentDoc = await CostCentre.findById(currentId).select('parent');
    if (!parentDoc || !parentDoc.parent) {
      break;
    }
    currentId = parentDoc.parent;
  }

  return false;
}

/**
 * List cost centres for a company with filters and stats
 */
export async function listCostCentres(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const { search, category, status } = req.query;
    const filter = { company: companyId };

    if (category) {
      filter.category = category;
    }

    if (status && ['active', 'inactive'].includes(status.toLowerCase())) {
      filter.status = status.toLowerCase();
    }

    if (search && search.trim()) {
      const q = search.trim();
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { code: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
      ];
    }

    const centres = await CostCentre.find(filter)
      .sort({ code: 1, name: 1 })
      .populate('category', 'name code status')
      .populate('parent', 'name code status')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');

    // Aggregate child counts per centre
    const childCounts = await CostCentre.aggregate([
      { $match: { company: new mongoose.Types.ObjectId(companyId), parent: { $ne: null } } },
      { $group: { _id: '$parent', count: { $sum: 1 } } },
    ]);

    const childCountMap = new Map();
    childCounts.forEach((c) => {
      childCountMap.set(c._id.toString(), c.count);
    });

    const enriched = centres.map((c) => {
      const obj = c.toObject();
      obj.childCount = childCountMap.get(c._id.toString()) || 0;
      return obj;
    });

    // Stats
    const [totalCentres, activeCentres, inactiveCentres] = await Promise.all([
      CostCentre.countDocuments({ company: companyId }),
      CostCentre.countDocuments({ company: companyId, status: 'active' }),
      CostCentre.countDocuments({ company: companyId, status: 'inactive' }),
    ]);

    return successResponse(res, {
      centres: enriched,
      stats: {
        total: totalCentres,
        active: activeCentres,
        inactive: inactiveCentres,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Get single cost centre by ID
 */
export async function getCostCentre(req, res, next) {
  try {
    const { id } = req.params;
    const centre = await CostCentre.findById(id)
      .populate('category', 'name code status')
      .populate('parent', 'name code status')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');

    if (!centre) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    const childCount = await CostCentre.countDocuments({ parent: centre._id });
    const obj = centre.toObject();
    obj.childCount = childCount;

    return successResponse(res, { centre: obj });
  } catch (err) {
    next(err);
  }
}

/**
 * Create a new cost centre
 */
export async function createCostCentre(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const company = await Company.findById(companyId);
    if (!company) {
      return errorResponse(res, 'Company not found.', 'NOT_FOUND', 404);
    }

    const { name, code, category, parent, description, status } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Cost centre name is required.', 'VALIDATION_ERROR', 400);
    }

    if (!code || !code.trim()) {
      return errorResponse(res, 'Cost centre code is required.', 'VALIDATION_ERROR', 400);
    }

    if (!category) {
      return errorResponse(res, 'Cost category is required.', 'VALIDATION_ERROR', 400);
    }

    // Verify Cost Category exists and belongs to this company
    const categoryDoc = await CostCategory.findOne({ _id: category, company: companyId });
    if (!categoryDoc) {
      return errorResponse(res, 'Selected cost category does not exist for this company.', 'INVALID_CATEGORY', 400);
    }

    const normalizedName = name.trim();
    const normalizedCode = code.trim().toUpperCase();

    // Check code uniqueness per company
    const existingCode = await CostCentre.findOne({
      company: companyId,
      code: normalizedCode,
    });
    if (existingCode) {
      return errorResponse(
        res,
        `A cost centre with code '${normalizedCode}' already exists for this company.`,
        'DUPLICATE_CODE',
        409
      );
    }

    // Check name uniqueness per category in same company (case-insensitive)
    const existingName = await CostCentre.findOne({
      company: companyId,
      category: categoryDoc._id,
      name: { $regex: `^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    });
    if (existingName) {
      return errorResponse(
        res,
        `A cost centre named '${normalizedName}' already exists under the category '${categoryDoc.name}'.`,
        'DUPLICATE_NAME',
        409
      );
    }

    let parentId = null;
    if (parent) {
      const parentDoc = await CostCentre.findOne({ _id: parent, company: companyId });
      if (!parentDoc) {
        return errorResponse(res, 'Selected parent cost centre does not exist for this company.', 'INVALID_PARENT', 400);
      }
      parentId = parentDoc._id;
    }

    const centre = new CostCentre({
      company: companyId,
      name: normalizedName,
      code: normalizedCode,
      category: categoryDoc._id,
      parent: parentId,
      description: (description || '').trim(),
      status: status === 'inactive' ? 'inactive' : 'active',
      createdBy: req.user?._id || null,
      updatedBy: req.user?._id || null,
    });

    await centre.save();

    await AuditLog.create({
      action: 'COST_CENTRE_CREATED',
      targetId: centre._id,
      targetName: centre.name,
      company: companyId,
      performedBy: req.user?._id || null,
      details: { code: centre.code, category: categoryDoc.name, parent: parentId },
    });

    const populated = await CostCentre.findById(centre._id)
      .populate('category', 'name code')
      .populate('parent', 'name code');

    return successResponse(res, {
      message: `Cost centre '${centre.name}' created successfully.`,
      centre: populated,
    }, 201);
  } catch (err) {
    if (err.code === 11000) {
      return errorResponse(res, 'A cost centre with this name or code already exists.', 'DUPLICATE_RECORD', 409);
    }
    next(err);
  }
}

/**
 * Update an existing cost centre
 */
export async function updateCostCentre(req, res, next) {
  try {
    const { id } = req.params;
    const centre = await CostCentre.findById(id);

    if (!centre) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    const { name, code, category, parent, description, status } = req.body;

    // Category update validation
    let categoryId = centre.category;
    if (category && category.toString() !== centre.category.toString()) {
      const categoryDoc = await CostCategory.findOne({ _id: category, company: centre.company });
      if (!categoryDoc) {
        return errorResponse(res, 'Selected cost category does not exist for this company.', 'INVALID_CATEGORY', 400);
      }
      categoryId = categoryDoc._id;
      centre.category = categoryId;
    }

    // Code update validation
    if (code) {
      const normalizedCode = code.trim().toUpperCase();
      if (normalizedCode !== centre.code) {
        const existingCode = await CostCentre.findOne({
          company: centre.company,
          code: normalizedCode,
          _id: { $ne: centre._id },
        });
        if (existingCode) {
          return errorResponse(
            res,
            `A cost centre with code '${normalizedCode}' already exists for this company.`,
            'DUPLICATE_CODE',
            409
          );
        }
        centre.code = normalizedCode;
      }
    }

    // Name update validation
    if (name) {
      const normalizedName = name.trim();
      if (normalizedName.toLowerCase() !== centre.name.toLowerCase() || category) {
        const existingName = await CostCentre.findOne({
          company: centre.company,
          category: categoryId,
          name: { $regex: `^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
          _id: { $ne: centre._id },
        });
        if (existingName) {
          return errorResponse(
            res,
            `A cost centre named '${normalizedName}' already exists under this category.`,
            'DUPLICATE_NAME',
            409
          );
        }
      }
      centre.name = normalizedName;
    }

    // Parent update validation & circular check
    if (parent !== undefined) {
      if (parent === null || parent === '') {
        centre.parent = null;
      } else {
        if (parent.toString() === centre._id.toString()) {
          return errorResponse(res, 'A cost centre cannot be its own parent.', 'INVALID_PARENT', 400);
        }

        const parentDoc = await CostCentre.findOne({ _id: parent, company: centre.company });
        if (!parentDoc) {
          return errorResponse(res, 'Selected parent cost centre does not exist for this company.', 'INVALID_PARENT', 400);
        }

        const isCircular = await wouldCreateCircularHierarchy(centre._id, parentDoc._id);
        if (isCircular) {
          return errorResponse(
            res,
            `Cannot set parent to '${parentDoc.name}' because it would create a circular hierarchy loop.`,
            'CIRCULAR_HIERARCHY',
            400
          );
        }

        centre.parent = parentDoc._id;
      }
    }

    if (description !== undefined) {
      centre.description = (description || '').trim();
    }

    if (status && ['active', 'inactive'].includes(status)) {
      centre.status = status;
    }

    centre.updatedBy = req.user?._id || null;
    await centre.save();

    await AuditLog.create({
      action: 'COST_CENTRE_UPDATED',
      targetId: centre._id,
      targetName: centre.name,
      company: centre.company,
      performedBy: req.user?._id || null,
      details: { code: centre.code, status: centre.status, parent: centre.parent },
    });

    const populated = await CostCentre.findById(centre._id)
      .populate('category', 'name code')
      .populate('parent', 'name code');

    return successResponse(res, {
      message: `Cost centre '${centre.name}' updated successfully.`,
      centre: populated,
    });
  } catch (err) {
    if (err.code === 11000) {
      return errorResponse(res, 'A cost centre with this name or code already exists.', 'DUPLICATE_RECORD', 409);
    }
    next(err);
  }
}

/**
 * Update status (active/inactive)
 */
export async function updateCostCentreStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'inactive'].includes(status)) {
      return errorResponse(res, "Status must be 'active' or 'inactive'.", 'VALIDATION_ERROR', 400);
    }

    const centre = await CostCentre.findById(id);
    if (!centre) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    centre.status = status;
    centre.updatedBy = req.user?._id || null;
    await centre.save();

    return successResponse(res, {
      message: `Cost centre '${centre.name}' status changed to ${status}.`,
      centre,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Delete a cost centre with safety checks
 * Prevents deleting if child cost centres exist
 */
export async function deleteCostCentre(req, res, next) {
  try {
    const { id } = req.params;
    const centre = await CostCentre.findById(id);

    if (!centre) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    // Dependency check: count child cost centres under this centre
    const children = await CostCentre.find({ parent: centre._id }).select('name code').limit(5);
    const count = await CostCentre.countDocuments({ parent: centre._id });

    if (count > 0) {
      const childNames = children.map((c) => `${c.name} (${c.code})`).join(', ');
      const extra = count > 5 ? ` and ${count - 5} more` : '';
      return errorResponse(
        res,
        `Cannot delete cost centre '${centre.name}' because it has ${count} sub-centre(s) (${childNames}${extra}) linked under it. Please reassign or delete these child centres first, or deactivate it instead.`,
        'DEPENDENCY_EXISTS',
        400,
        {
          childCount: count,
          canDeactivate: true,
        }
      );
    }

    await CostCentre.findByIdAndDelete(centre._id);

    await AuditLog.create({
      action: 'COST_CENTRE_DELETED',
      targetId: centre._id,
      targetName: centre.name,
      company: centre.company,
      performedBy: req.user?._id || null,
      details: { code: centre.code },
    });

    return successResponse(res, {
      message: `Cost centre '${centre.name}' has been permanently deleted.`,
      centreId: centre._id,
    });
  } catch (err) {
    next(err);
  }
}

