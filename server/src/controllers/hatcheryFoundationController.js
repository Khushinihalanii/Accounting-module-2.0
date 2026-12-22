import { successResponse, errorResponse } from '../utils/response.js';
import { isHatcheryPermission } from '../utils/tenantScope.js';
import {
  extractRawBranchParam,
  getCompanyAuthorizedBranchObjectIds,
  getUserBranchAuthContext,
  resolveAuthorizedBranchReadFilter,
  resolveAuthorizedWritableBranch,
} from '../utils/branchAccess.js';

/**
 * Returns the authenticated user's Hatchery module foundation context,
 * effective Hatchery permissions, and server-validated branch access scope.
 */
export async function getHatcheryContext(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const rawBranchParam = extractRawBranchParam(req);
    const readScope = await resolveAuthorizedBranchReadFilter(req, companyId, rawBranchParam);
    const branchAuth = getUserBranchAuthContext(req);
    const authorizedBranchIds = (await getCompanyAuthorizedBranchObjectIds(req, companyId)).map((id) =>
      id.toString()
    );

    const hatcheryPermissions = (req.userPermissions || []).filter((p) => isHatcheryPermission(p));
    const activeRoles = (req.user?.roles || [])
      .filter((r) => r && r.status !== 'inactive')
      .map((r) => ({
        _id: r._id,
        name: r.name,
        key: r.key,
        code: r.code || '',
      }));

    return successResponse(res, {
      module: 'Hatchery',
      status: 'foundation_ready',
      company: req.activeCompanyPolicy
        ? {
            _id: req.activeCompanyPolicy._id,
            name: req.activeCompanyPolicy.name,
          }
        : { _id: companyId },
      branchAccess: {
        branchId: readScope.branch?._id ? readScope.branch._id.toString() : null,
        branch: readScope.branch
          ? {
              _id: readScope.branch._id,
              name: readScope.branch.name,
              code: readScope.branch.code,
              status: readScope.branch.status,
            }
          : null,
        isConsolidated: Boolean(readScope.isConsolidated),
        filterMode: readScope.mode,
        canAccessAllBranches: branchAuth.canAccessAllBranches,
        authorizedBranchIds,
      },
      accessControl: {
        activeRoleContext: req.activeRoleContext || 'erp',
        isSuperAdmin: Boolean(req.isSuperAdmin),
        roles: activeRoles,
        hatcheryPermissions,
      },
    });
  } catch (err) {
    if (err?.statusCode) {
      return errorResponse(res, err.message, err.code || 'HATCHERY_ERROR', err.statusCode);
    }
    next(err);
  }
}

/**
 * Verifies strict branch-scoped write authorization (rejects consolidated/all and unassigned branches).
 */
export async function verifyBranchWriteScope(req, res, next) {
  try {
    const companyId = req.params.companyId;
    const rawBranchParam = extractRawBranchParam(req, { preferBody: true });
    const branch = await resolveAuthorizedWritableBranch(req, companyId, rawBranchParam, {
      required: true,
      actionLabel: 'perform hatchery operations for',
    });

    return successResponse(res, {
      authorized: true,
      branch: {
        _id: branch._id,
        name: branch.name,
        code: branch.code,
        status: branch.status,
      },
    });
  } catch (err) {
    if (err?.statusCode) {
      return errorResponse(res, err.message, err.code || 'HATCHERY_ERROR', err.statusCode);
    }
    next(err);
  }
}
