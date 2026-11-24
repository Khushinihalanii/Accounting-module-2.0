import mongoose from 'mongoose';
import Voucher from '../models/Voucher.js';
import {
  getNextVoucherNumber as serviceGetNextNumber,
  createVoucher as serviceCreateVoucher,
  updateVoucher as serviceUpdateVoucher,
  postVoucher as servicePostVoucher,
  cancelVoucher as serviceCancelVoucher,
  deleteDraftVoucher as serviceDeleteDraftVoucher,
  deleteVoucher as serviceDeleteVoucher,
} from '../services/voucherService.js';
import { successResponse, errorResponse } from '../utils/response.js';

/**
 * Helper to check branch authorization for non-superAdmin users.
 */
function checkBranchAuthorization(req, branchId) {
  if (!branchId || req.isSuperAdmin) return true;
  const canAccessAll =
    req.user?.allBranchesAccess === true ||
    (req.user?.allBranchesAccess !== false &&
      ((req.userPermissions || []).includes('branches.manage') ||
        (req.userPermissions || []).includes('companies.manage')));
  if (canAccessAll) return true;

  const userAssigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
  return userAssigned.includes(branchId.toString());
}

export async function getNextVoucherNumber(req, res, next) {
  try {
    const { companyId } = req.params;
    const { voucherTypeId, date, branch, branchId } = req.query;

    if (!voucherTypeId) {
      return errorResponse(res, 'Voucher type ID is required.', 'VALIDATION_ERROR', 400);
    }

    let effectiveBranchId =
      req.branchId ||
      req.headers['x-branch-id'] ||
      branchId ||
      branch ||
      null;

    if (
      effectiveBranchId === 'all' ||
      effectiveBranchId === 'consolidated' ||
      effectiveBranchId === 'null' ||
      effectiveBranchId === ''
    ) {
      effectiveBranchId = null;
    }

    if (effectiveBranchId && !checkBranchAuthorization(req, effectiveBranchId)) {
      return errorResponse(
        res,
        'Access denied. You do not have permission to access records for this branch.',
        'FORBIDDEN',
        403
      );
    }

    const data = await serviceGetNextNumber(
      companyId,
      voucherTypeId,
      date ? new Date(date) : new Date(),
      effectiveBranchId
    );
    return successResponse(res, data);
  } catch (err) {
    next(err);
  }
}

export async function listVouchers(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      voucherType,
      status,
      search,
      fromDate,
      toDate,
      ledger,
      branch,
      branchId,
      page = 1,
      limit = 50,
      sortBy = 'date',
      sortOrder = 'desc',
    } = req.query;

    const filter = { company: companyId };

    // Branch scoping
    const queryBranch = branchId || branch;
    if (queryBranch) {
      if (queryBranch === 'legacy' || queryBranch === 'unassigned') {
        filter.branch = null;
      } else if (queryBranch !== 'all' && queryBranch !== 'consolidated') {
        if (!checkBranchAuthorization(req, queryBranch)) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to view vouchers for this branch.',
            'FORBIDDEN',
            403
          );
        }
        filter.branch = queryBranch;
      }
    } else if (req.branchId) {
      filter.branch = req.branchId;
    } else if (req.isConsolidated) {
      // Consolidated view: All branches + legacy unassigned vouchers
    } else if (!req.isSuperAdmin && !req.user?.allBranchesAccess) {
      // Non-admin without all-branches access: restrict to assigned branches
      const assigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
      filter.branch = { $in: assigned };
    }

    if (voucherType) {
      filter.voucherType = voucherType;
    }

    if (status && ['posted', 'draft', 'cancelled'].includes(status)) {
      filter.status = status;
    }

    if (fromDate || toDate) {
      filter.date = {};
      if (fromDate) {
        const from = new Date(fromDate);
        from.setHours(0, 0, 0, 0);
        filter.date.$gte = from;
      }
      if (toDate) {
        const to = new Date(toDate);
        to.setHours(23, 59, 59, 999);
        filter.date.$lte = to;
      }
    }

    if (ledger) {
      filter['entries.ledger'] = ledger;
    }

    if (search && search.trim()) {
      const term = search.trim();
      const escapedTerm = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { voucherNumber: { $regex: escapedTerm, $options: 'i' } },
        { referenceNumber: { $regex: escapedTerm, $options: 'i' } },
        { narration: { $regex: escapedTerm, $options: 'i' } },
      ];
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));
    const skip = (pageNum - 1) * limitNum;

    const sortObj = {};
    sortObj[sortBy] = sortOrder === 'asc' ? 1 : -1;
    if (sortBy !== '_id') {
      sortObj._id = -1;
    }

    // Branch-scoped aggregate match
    const statsMatch = { company: new (mongoose.Types.ObjectId)(companyId) };
    if (filter.branch) {
      if (typeof filter.branch === 'object' && filter.branch.$in) {
        statsMatch.branch = { $in: filter.branch.$in.map((id) => new (mongoose.Types.ObjectId)(id)) };
      } else {
        statsMatch.branch = new (mongoose.Types.ObjectId)(filter.branch);
      }
    } else if (filter.branch === null) {
      statsMatch.branch = null;
    }

    const [vouchers, total, statsResult] = await Promise.all([
      Voucher.find(filter)
        .sort(sortObj)
        .skip(skip)
        .limit(limitNum)
        .populate('branch', 'name code city state')
        .populate('voucherType', 'name category nature numberingMethod prefix suffix')
        .populate('bankAccount', 'name code alias')
        .populate('entries.ledger', 'name code alias group costCentresApplicable')
        .populate('entries.costCentreAllocations.costCategory', 'name code')
        .populate('entries.costCentreAllocations.costCentre', 'name code parent')
        .populate('createdBy', 'name email'),
      Voucher.countDocuments(filter),
      Voucher.aggregate([
        { $match: statsMatch },
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
            totalAmount: { $sum: '$totalDebit' },
          },
        },
      ]),
    ]);

    const stats = {
      totalCount: 0,
      postedCount: 0,
      draftCount: 0,
      cancelledCount: 0,
      postedAmount: 0,
    };

    statsResult.forEach((item) => {
      stats.totalCount += item.count;
      if (item._id === 'posted') {
        stats.postedCount = item.count;
        stats.postedAmount = item.totalAmount || 0;
      } else if (item._id === 'draft') {
        stats.draftCount = item.count;
      } else if (item._id === 'cancelled') {
        stats.cancelledCount = item.count;
      }
    });

    return successResponse(res, {
      vouchers,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total,
        totalPages: Math.ceil(total / limitNum) || 1,
      },
      stats,
    });
  } catch (err) {
    next(err);
  }
}

export async function getVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;

    const voucher = await Voucher.findOne({ _id: id, company: companyId })
      .populate('branch', 'name code city state')
      .populate('voucherType')
      .populate('bankAccount', 'name code alias')
      .populate({
        path: 'entries.ledger',
        select: 'name code alias group openingBalance openingBalanceType costCentresApplicable',
        populate: { path: 'group', select: 'name nature classification' },
      })
      .populate('entries.costCentreAllocations.costCategory', 'name code')
      .populate('entries.costCentreAllocations.costCentre', 'name code parent')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email')
      .populate('cancelledBy', 'name email')
      .populate('editHistory.editedBy', 'name email');

    if (!voucher) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    // Branch authorization check
    if (voucher.branch && !checkBranchAuthorization(req, voucher.branch._id || voucher.branch)) {
      return errorResponse(
        res,
        'Access denied. You do not have permission to view vouchers for this branch.',
        'FORBIDDEN',
        403
      );
    }

    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

export async function createVoucher(req, res, next) {
  try {
    const { companyId } = req.params;

    // Reject voucher creation in consolidated view
    const isExplicitConsolidated =
      req.isConsolidated ||
      req.headers['x-branch-id'] === 'all' ||
      req.headers['x-branch-id'] === 'consolidated' ||
      req.body?.branch === 'all' ||
      req.body?.branchId === 'all';

    if (isExplicitConsolidated) {
      return errorResponse(
        res,
        'Voucher creation is not allowed in consolidated view. Please select a specific branch to create or post a voucher.',
        'BRANCH_REQUIRED',
        400
      );
    }

    let effectiveBranchId =
      req.branchId ||
      req.headers['x-branch-id'] ||
      req.body?.branchId ||
      req.body?.branch ||
      null;

    if (
      effectiveBranchId === 'all' ||
      effectiveBranchId === 'consolidated' ||
      effectiveBranchId === 'null' ||
      effectiveBranchId === ''
    ) {
      effectiveBranchId = null;
    }

    // If non-admin user didn't specify branch, auto-resolve assigned branch if single
    if (!effectiveBranchId && !req.isSuperAdmin) {
      const canAccessAll =
        req.user?.allBranchesAccess === true ||
        (req.user?.allBranchesAccess !== false &&
          ((req.userPermissions || []).includes('branches.manage') ||
            (req.userPermissions || []).includes('companies.manage')));
      if (!canAccessAll) {
        const userAssigned = (req.user?.assignedBranches || []).map((b) => (b._id || b).toString());
        if (userAssigned.length === 1) {
          effectiveBranchId = userAssigned[0];
        } else if (req.user?.defaultBranch) {
          effectiveBranchId = (req.user.defaultBranch._id || req.user.defaultBranch).toString();
        } else {
          return errorResponse(
            res,
            'Branch selection is required to post vouchers.',
            'BRANCH_REQUIRED',
            400
          );
        }
      }
    }

    // Branch authorization check
    if (effectiveBranchId && !checkBranchAuthorization(req, effectiveBranchId)) {
      return errorResponse(
        res,
        'Access denied. You do not have permission to create vouchers for this branch.',
        'FORBIDDEN',
        403
      );
    }

    const payload = {
      ...req.body,
      branch: effectiveBranchId,
    };

    const voucher = await serviceCreateVoucher(companyId, payload, req.user._id);
    const budgetWarnings = voucher.budgetWarnings || [];
    const creditLimitWarnings = voucher.creditLimitWarnings || [];
    return successResponse(res, { voucher, budgetWarnings, creditLimitWarnings }, 201);
  } catch (err) {
    next(err);
  }
}

export async function updateVoucher(req, res, next) {
  try {
    if (!req.isSuperAdmin) {
      return errorResponse(
        res,
        'Forbidden. Only Super Admin has permission to edit vouchers.',
        'FORBIDDEN',
        403
      );
    }
    const { companyId, id } = req.params;
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    if (existing.branch && !checkBranchAuthorization(req, existing.branch)) {
      return errorResponse(
        res,
        'Access denied. You do not have permission to update vouchers for this branch.',
        'FORBIDDEN',
        403
      );
    }

    const voucher = await serviceUpdateVoucher(companyId, id, req.body, req.user._id);
    return successResponse(res, { voucher });
  } catch (err) {
    next(err);
  }
}

export async function postVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    if (existing.branch && !checkBranchAuthorization(req, existing.branch)) {
      return errorResponse(
        res,
        'Access denied. You do not have permission to post vouchers for this branch.',
        'FORBIDDEN',
        403
      );
    }

    const voucher = await servicePostVoucher(companyId, id, req.user._id, req.body);
    const budgetWarnings = voucher.budgetWarnings || [];
    const creditLimitWarnings = voucher.creditLimitWarnings || [];
    return successResponse(res, { voucher, budgetWarnings, creditLimitWarnings, message: 'Voucher successfully posted.' });
  } catch (err) {
    next(err);
  }
}

export async function cancelVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    if (existing.branch && !checkBranchAuthorization(req, existing.branch)) {
      return errorResponse(
        res,
        'Access denied. You do not have permission to cancel vouchers for this branch.',
        'FORBIDDEN',
        403
      );
    }

    const { reason } = req.body;
    const voucher = await serviceCancelVoucher(companyId, id, reason, req.user._id);
    return successResponse(res, { voucher, message: 'Voucher successfully cancelled.' });
  } catch (err) {
    next(err);
  }
}

export async function deleteVoucher(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const existing = await Voucher.findOne({ _id: id, company: companyId });
    if (!existing) {
      return errorResponse(res, 'Voucher not found.', 'NOT_FOUND', 404);
    }

    if (existing.branch && !checkBranchAuthorization(req, existing.branch)) {
      return errorResponse(
        res,
        'Access denied. You do not have permission to delete vouchers for this branch.',
        'FORBIDDEN',
        403
      );
    }

    const isSuperAdmin = !!req.isSuperAdmin;
    const result = await serviceDeleteVoucher(companyId, id, req.user?._id, isSuperAdmin);
    return successResponse(res, result, 'Voucher successfully deleted.');
  } catch (err) {
    next(err);
  }
}

export async function deleteDraftVoucher(req, res, next) {
  return deleteVoucher(req, res, next);
}
