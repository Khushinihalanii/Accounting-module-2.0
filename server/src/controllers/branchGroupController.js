import mongoose from 'mongoose';
import BranchGroup from '../models/BranchGroup.js';
import Branch from '../models/Branch.js';
import Company from '../models/Company.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { escapeRegex } from '../utils/regex.js';
import { sanitizeScalarFilter } from '../utils/dto.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
} from '../services/codeGeneratorService.js';

export async function getNextBranchGroupCode(req, res, next) {
  try {
    const { companyId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      return errorResponse(res, 'Invalid company ID.', 'VALIDATION_ERROR', 400);
    }
    if (!checkCompanyAccess(req, companyId)) {
      return errorResponse(res, 'Cross-company access denied.', 'FORBIDDEN', 403);
    }
    const result = await previewNextCode({
      companyId,
      branchId: null,
      ...MASTER_CODE_CONFIG.BranchGroup,
      model: BranchGroup,
    });
    return successResponse(res, { nextCode: result.code });
  } catch (err) {
    next(err);
  }
}

/**
 * Check if the authenticated user has access to the specified company.
 */
function checkCompanyAccess(req, companyId) {
  if (req.isSuperAdmin) return true;
  const assigned = (req.user?.assignedCompanies || []).map((id) => id.toString());
  return assigned.includes(companyId.toString());
}

/**
 * GET /api/companies/:companyId/branch-groups
 * List all branch groups belonging to a company.
 */
export async function listBranchGroups(req, res, next) {
  try {
    const { companyId } = req.params;
    const { search, status } = req.query;

    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      return errorResponse(res, 'Invalid company ID.', 'VALIDATION_ERROR', 400);
    }

    if (!checkCompanyAccess(req, companyId)) {
      return errorResponse(res, 'Access denied to this company.', 'FORBIDDEN', 403);
    }

    const filter = { company: companyId };
    const statusFilter = sanitizeScalarFilter(status);
    if (statusFilter && statusFilter !== 'all') {
      filter.status = statusFilter;
    }

    const safeSearch = escapeRegex(search);
    if (safeSearch) {
      const regex = new RegExp(safeSearch, 'i');
      filter.$or = [{ name: regex }, { code: regex }, { description: regex }];
    }

    const groups = await BranchGroup.find(filter)
      .populate('branches', 'name code city state status isPrimary')
      .sort({ name: 1 })
      .lean();

    const formatted = groups.map((g) => ({
      ...g,
      branchCount: Array.isArray(g.branches) ? g.branches.length : 0,
    }));

    return successResponse(res, {
      groups: formatted,
      total: formatted.length,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/companies/:companyId/branch-groups
 * Create a new Branch Group.
 */
export async function createBranchGroup(req, res, next) {
  try {
    const { companyId } = req.params;
    const { name, code, description, branches = [], status = 'active' } = req.body;

    if (!mongoose.Types.ObjectId.isValid(companyId)) {
      return errorResponse(res, 'Invalid company ID.', 'VALIDATION_ERROR', 400);
    }

    if (!checkCompanyAccess(req, companyId)) {
      return errorResponse(res, 'Access denied to this company.', 'FORBIDDEN', 403);
    }

    if (!name || !name.trim()) {
      return errorResponse(res, 'Branch group name is required.', 'VALIDATION_ERROR', 400);
    }

    // Check for duplicate group name within the same company
    const escapedName = escapeRegex(name, 200);
    const existing = await BranchGroup.findOne({
      company: companyId,
      name: { $regex: new RegExp(`^${escapedName}$`, 'i') },
    });
    if (existing) {
      return errorResponse(
        res,
        `A Branch Group named '${name.trim()}' already exists for this company.`,
        'DUPLICATE_GROUP_NAME',
        400
      );
    }

    // Deduplicate branch IDs
    const rawBranchIds = Array.isArray(branches) ? branches : [];
    const validBranchIds = [...new Set(rawBranchIds.map(String))].filter((id) =>
      mongoose.Types.ObjectId.isValid(id)
    );

    // Validate that all branches belong strictly to this company (prevent cross-company assignment)
    if (validBranchIds.length > 0) {
      const matchedBranches = await Branch.find({
        _id: { $in: validBranchIds },
        company: companyId,
      }).select('_id');

      if (matchedBranches.length !== validBranchIds.length) {
        return errorResponse(
          res,
          'One or more selected branches do not belong to this company. Cross-company branch assignment is not permitted.',
          'CROSS_COMPANY_BRANCH_NOT_ALLOWED',
          400
        );
      }
    }

    const shouldAutoGenerate = Boolean(req.body.autoGenerateCode) || !code || !code.trim();
    let finalCode;
    if (shouldAutoGenerate) {
      const allocated = await allocateNextCode({
        companyId,
        branchId: null,
        ...MASTER_CODE_CONFIG.BranchGroup,
        model: BranchGroup,
      });
      finalCode = allocated.code;
    } else {
      finalCode = code.trim().toUpperCase();
      await syncSequenceFloor({
        companyId,
        branchId: null,
        ...MASTER_CODE_CONFIG.BranchGroup,
        codeValue: finalCode,
      });
    }

    const group = new BranchGroup({
      company: companyId,
      name: name.trim(),
      code: finalCode,
      description: description ? description.trim() : '',
      branches: validBranchIds,
      status: status === 'inactive' ? 'inactive' : 'active',
      createdBy: req.user?._id || null,
      updatedBy: req.user?._id || null,
    });

    await group.save();

    const populated = await BranchGroup.findById(group._id)
      .populate('branches', 'name code city state status isPrimary')
      .lean();

    return successResponse(
      res,
      {
        group: {
          ...populated,
          branchCount: populated.branches?.length || 0,
        },
      },
      201
    );
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/branch-groups/:id
 * Retrieve a specific Branch Group with full branch details.
 */
export async function getBranchGroup(req, res, next) {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid branch group ID.', 'VALIDATION_ERROR', 400);
    }

    const group = await BranchGroup.findById(id)
      .populate('branches', 'name code city state status isPrimary phone email')
      .populate('company', 'name code')
      .lean();

    if (!group) {
      return errorResponse(res, 'Branch Group not found.', 'NOT_FOUND', 404);
    }

    if (!checkCompanyAccess(req, group.company?._id || group.company)) {
      return errorResponse(res, 'Access denied to this branch group.', 'FORBIDDEN', 403);
    }

    return successResponse(res, {
      group: {
        ...group,
        branchCount: group.branches?.length || 0,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PATCH /api/branch-groups/:id
 * Update Branch Group details, name, or branch assignments.
 */
export async function updateBranchGroup(req, res, next) {
  try {
    const { id } = req.params;
    const { name, code, description, branches, status } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid branch group ID.', 'VALIDATION_ERROR', 400);
    }

    const group = await BranchGroup.findById(id);
    if (!group) {
      return errorResponse(res, 'Branch Group not found.', 'NOT_FOUND', 404);
    }

    if (!checkCompanyAccess(req, group.company)) {
      return errorResponse(res, 'Access denied to edit this branch group.', 'FORBIDDEN', 403);
    }

    if (name && name.trim()) {
      const trimmed = name.trim();
      if (trimmed.toLowerCase() !== group.name.toLowerCase()) {
        const existing = await BranchGroup.findOne({
          company: group.company,
          name: { $regex: new RegExp(`^${escapeRegex(trimmed, 200)}$`, 'i') },
          _id: { $ne: group._id },
        });
        if (existing) {
          return errorResponse(
            res,
            `Another Branch Group named '${trimmed}' already exists for this company.`,
            'DUPLICATE_GROUP_NAME',
            400
          );
        }
      }
      group.name = trimmed;
    }

    if (code !== undefined) {
      if (group.code) {
        assertCodeImmutable(group.code, code, 'Branch Group');
      } else if (code && code.trim()) {
        group.code = code.trim().toUpperCase();
      }
    }

    if (description !== undefined) {
      group.description = description ? description.trim() : '';
    }

    if (status !== undefined) {
      group.status = status === 'inactive' ? 'inactive' : 'active';
    }

    if (branches !== undefined) {
      const rawBranchIds = Array.isArray(branches) ? branches : [];
      const validBranchIds = [...new Set(rawBranchIds.map(String))].filter((bId) =>
        mongoose.Types.ObjectId.isValid(bId)
      );

      if (validBranchIds.length > 0) {
        const matched = await Branch.find({
          _id: { $in: validBranchIds },
          company: group.company,
        }).select('_id');

        if (matched.length !== validBranchIds.length) {
          return errorResponse(
            res,
            'One or more assigned branches do not belong to this company. Cross-company branch assignments are rejected.',
            'CROSS_COMPANY_BRANCH_NOT_ALLOWED',
            400
          );
        }
      }
      group.branches = validBranchIds;
    }

    group.updatedBy = req.user?._id || null;
    await group.save();

    const populated = await BranchGroup.findById(group._id)
      .populate('branches', 'name code city state status isPrimary')
      .lean();

    return successResponse(res, {
      group: {
        ...populated,
        branchCount: populated.branches?.length || 0,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/branch-groups/:id
 * Delete a Branch Group record.
 * NOTE: Branches assigned to this group are NOT deleted.
 */
export async function deleteBranchGroup(req, res, next) {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid branch group ID.', 'VALIDATION_ERROR', 400);
    }

    const group = await BranchGroup.findById(id);
    if (!group) {
      return errorResponse(res, 'Branch Group not found.', 'NOT_FOUND', 404);
    }

    if (!checkCompanyAccess(req, group.company)) {
      return errorResponse(res, 'Access denied to delete this branch group.', 'FORBIDDEN', 403);
    }

    const groupName = group.name;
    const branchCount = group.branches?.length || 0;

    await BranchGroup.findByIdAndDelete(id);

    return successResponse(res, {
      message: `Branch Group '${groupName}' deleted successfully. Assigned branches (${branchCount}) remain unaffected.`,
      deletedId: id,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/branch-groups/:id/branches
 * Assign one or more branches to this group.
 */
export async function assignBranches(req, res, next) {
  try {
    const { id } = req.params;
    const { branchIds = [] } = req.body;

    const group = await BranchGroup.findById(id);
    if (!group) {
      return errorResponse(res, 'Branch Group not found.', 'NOT_FOUND', 404);
    }

    if (!checkCompanyAccess(req, group.company)) {
      return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
    }

    const validIds = [...new Set(branchIds.map(String))].filter((bId) =>
      mongoose.Types.ObjectId.isValid(bId)
    );

    if (validIds.length > 0) {
      const matched = await Branch.find({
        _id: { $in: validIds },
        company: group.company,
      }).select('_id');

      if (matched.length !== validIds.length) {
        return errorResponse(
          res,
          'One or more branches do not belong to this company.',
          'CROSS_COMPANY_BRANCH_NOT_ALLOWED',
          400
        );
      }

      await BranchGroup.findByIdAndUpdate(id, {
        $addToSet: { branches: { $each: validIds } },
        updatedBy: req.user?._id || null,
      });
    }

    const updated = await BranchGroup.findById(id)
      .populate('branches', 'name code city state status isPrimary')
      .lean();

    return successResponse(res, {
      group: {
        ...updated,
        branchCount: updated.branches?.length || 0,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/branch-groups/:id/branches/:branchId
 * Remove a specific branch from this group without deleting the branch.
 */
export async function removeBranch(req, res, next) {
  try {
    const { id, branchId } = req.params;

    const group = await BranchGroup.findById(id);
    if (!group) {
      return errorResponse(res, 'Branch Group not found.', 'NOT_FOUND', 404);
    }

    if (!checkCompanyAccess(req, group.company)) {
      return errorResponse(res, 'Access denied.', 'FORBIDDEN', 403);
    }

    await BranchGroup.findByIdAndUpdate(id, {
      $pull: { branches: branchId },
      updatedBy: req.user?._id || null,
    });

    const updated = await BranchGroup.findById(id)
      .populate('branches', 'name code city state status isPrimary')
      .lean();

    return successResponse(res, {
      message: 'Branch removed from group successfully.',
      group: {
        ...updated,
        branchCount: updated.branches?.length || 0,
      },
    });
  } catch (err) {
    next(err);
  }
}
