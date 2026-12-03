import mongoose from 'mongoose';
import { verifyToken } from '../utils/token.js';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import { expandEffectivePermissions } from '../config/modulesRegistry.js';
import { errorResponse } from '../utils/response.js';

export async function authenticate(req, res, next) {
  try {
    let token = null;

    // Check Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else if (req.cookies && req.cookies.fids_token) {
      token = req.cookies.fids_token;
    }

    if (!token) {
      return errorResponse(res, 'Authentication required. No token provided.', 'UNAUTHORIZED', 401);
    }

    const decoded = verifyToken(token);
    const user = await User.findById(decoded.id)
      .populate('roles')
      .populate('assignedBranches')
      .populate('defaultBranch');

    if (!user) {
      return errorResponse(res, 'User account no longer exists.', 'UNAUTHORIZED', 401);
    }

    if (user.status !== 'active') {
      return errorResponse(res, 'User account has been disabled. Access denied.', 'ACCOUNT_DISABLED', 403);
    }

    // Collect all permissions from assigned ACTIVE roles
    const rawPermissions = [];
    const revokedPermissions = new Set();
    let isSuperAdmin = false;
    let hasActiveRole = false;

    if (Array.isArray(user.roles)) {
      for (const role of user.roles) {
        if (!role) continue;
        // Inactive roles must not grant access to users
        if (role.status === 'inactive') continue;

        hasActiveRole = true;
        if (role.key === 'super_admin') {
          isSuperAdmin = true;
        }
        if (Array.isArray(role.permissions)) {
          role.permissions.forEach((p) => rawPermissions.push(p));
        }
      }
    }

    // Process manual overrides (positive additions and negative '-' revocations) if present
    if (Array.isArray(user.permissionOverrides)) {
      user.permissionOverrides.forEach((p) => {
        if (typeof p === 'string') {
          if (p.startsWith('-')) {
            revokedPermissions.add(p.slice(1).trim());
          } else {
            rawPermissions.push(p.trim());
          }
        }
      });
    }

    // Expand effective permissions dynamically and exclude explicitly revoked permissions
    const expanded = expandEffectivePermissions(rawPermissions);
    const effectivePermissions = expanded.filter((p) => !revokedPermissions.has(p));

    const canAccessAllBranches = isSuperAdmin || (user.allBranchesAccess === true) || (
      user.allBranchesAccess !== false && (
        effectivePermissions.includes('companies.manage') || effectivePermissions.includes('branches.manage')
      )
    );

    req.user = user;
    req.userPermissions = effectivePermissions;
    req.isSuperAdmin = isSuperAdmin;
    req.hasActiveRole = hasActiveRole;
    req.canAccessAllBranches = Boolean(canAccessAllBranches);

    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return errorResponse(res, 'Authentication token expired.', 'TOKEN_EXPIRED', 401);
    }
    return errorResponse(res, 'Invalid authentication token.', 'UNAUTHORIZED', 401);
  }
}

export function requirePermission(...permissions) {
  const flatPerms = permissions.flat(Infinity);
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
    }

    // Super Admin bypasses individual permission checks
    if (req.isSuperAdmin) {
      return next();
    }

    const userPerms = Array.isArray(req.userPermissions) ? req.userPermissions : [];

    // Check if user has any of the requested permissions or the respective module.manage permission
    const hasPermission = flatPerms.some((perm) => {
      if (typeof perm !== 'string') return false;
      if (userPerms.includes(perm)) return true;
      const [mod] = perm.split('.');
      if (mod && userPerms.includes(`${mod}.manage`)) return true;
      return false;
    });

    if (!hasPermission) {
      return errorResponse(
        res,
        `Forbidden. Required permission: ${flatPerms.join(' or ')}.`,
        'FORBIDDEN',
        403
      );
    }

    next();
  };
}


export function requireSuperAdmin(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (!req.isSuperAdmin) {
    return errorResponse(res, 'Forbidden. Only Super Admin has permission to edit vouchers.', 'FORBIDDEN', 403);
  }
  next();
}

export function requireCompanyAccess(paramKey = 'companyId') {
  // Direct middleware usage: router.use(requireCompanyAccess)
  if (paramKey && typeof paramKey === 'object' && paramKey.headers && typeof arguments[2] === 'function') {
    return _checkCompanyAccess(paramKey, arguments[1], arguments[2], 'companyId');
  }

  const key = typeof paramKey === 'string' ? paramKey : 'companyId';
  return (req, res, next) => {
    _checkCompanyAccess(req, res, next, key);
  };
}

function _checkCompanyAccess(req, res, next, paramKey) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }

  const rawCompanyId =
    req.params[paramKey] ||
    req.params.companyId ||
    req.params.id ||
    req.body?.companyId ||
    req.body?.company ||
    req.headers['x-company-id'];

  if (!rawCompanyId || rawCompanyId === 'undefined' || rawCompanyId === 'null') {
    return errorResponse(res, 'Company ID is required for this operation.', 'BAD_REQUEST', 400);
  }

  const companyId = rawCompanyId.toString();

  // Validate ObjectId format to prevent unhandled CastErrors on _id
  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    return errorResponse(res, `Invalid company ID format: "${companyId}". Expected a 24-character hexadecimal string.`, 'INVALID_ID', 400);
  }

  if (req.isSuperAdmin) {
    return next();
  }

  const assigned = (req.user.assignedCompanies || []).map((id) => id.toString());
  if (!assigned.includes(companyId)) {
    return errorResponse(
      res,
      'Access denied. You do not have permission to access records for this company.',
      'FORBIDDEN',
      403
    );
  }

  next();
}

/**
 * Branch-level authorization middleware.
 *
 * Validates:
 * 1. That the requested branch exists and belongs to the selected company.
 * 2. That the user is authorized to access the branch (Super Admin, allBranchesAccess, or explicit assignedBranches).
 * 3. Never trusts a branch ID without server-side validation.
 * 4. Rejects unauthorized access with HTTP 403 Forbidden.
 * 5. Supports optional vs required branch scope, and controls whether consolidated view is allowed.
 *
 * @param {object} options
 * @param {boolean} options.required - If true, a branch must be specified (or user's default/sole branch is auto-selected).
 * @param {boolean} options.allowConsolidated - If false, consolidated multi-branch view is disallowed even for admins.
 */
export function requireBranchAccess(options = {}) {
  // Direct middleware usage: router.use(requireBranchAccess)
  if (options && typeof options === 'object' && options.headers && typeof arguments[2] === 'function') {
    return _checkBranchAccess(options, arguments[1], arguments[2], {});
  }

  return (req, res, next) => {
    _checkBranchAccess(req, res, next, options);
  };
}

async function _checkBranchAccess(req, res, next, options = {}) {
  try {
    if (!req.user) {
      return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
    }

    const { required = false, allowConsolidated = true } = options;

    // 1. Resolve Company ID from route params, query, body, or header
    const companyId =
      req.params.companyId ||
      req.query.companyId ||
      req.body?.companyId ||
      req.body?.company ||
      req.headers['x-company-id'];

    // 2. Resolve Branch ID: explicit params/query/body take precedence over ambient header fallback
    const explicitBranch =
      req.params.branchId ??
      req.query.branchId ??
      req.query.branch ??
      req.body?.branchId ??
      req.body?.branch;

    let branchId = explicitBranch !== undefined ? explicitBranch : req.headers['x-branch-id'];

    // Normalize empty or consolidated-scope sentinel values cleanly (case-insensitive)
    if (branchId === null || branchId === undefined) {
      branchId = null;
    } else {
      const normalized = String(branchId).trim();
      const lower = normalized.toLowerCase();
      if (
        !normalized ||
        lower === 'null' ||
        lower === 'undefined' ||
        lower === 'all' ||
        lower === 'all branches' ||
        lower === 'consolidated'
      ) {
        branchId = null;
      } else {
        branchId = normalized;
      }
    }

    const isSuper = !!req.isSuperAdmin;
    const canAccessAll = isSuper || (req.user.allBranchesAccess === true) || (
      req.user.allBranchesAccess !== false && (
        (req.userPermissions || []).includes('branches.manage') ||
        (req.userPermissions || []).includes('companies.manage')
      )
    );

    // If no branch ID provided (Request is targeting Consolidated or Company-level)
    if (!branchId) {
      if (required) {
        // If a non-admin user has a default branch or exactly one assigned branch, auto-resolve it
        const userAssigned = (req.user.assignedBranches || []).map((b) => (b._id || b).toString());
        if (!canAccessAll && userAssigned.length === 1) {
          branchId = userAssigned[0];
        } else if (!canAccessAll && req.user.defaultBranch) {
          branchId = (req.user.defaultBranch._id || req.user.defaultBranch).toString();
        } else {
          return errorResponse(
            res,
            'Branch ID is required for this operation.',
            'BRANCH_REQUIRED',
            400
          );
        }
      } else {
        // Consolidated / Company-level request
        if (!canAccessAll) {
          // Regular branch users cannot access consolidated view
          return errorResponse(
            res,
            'Access denied. You do not have permission to access consolidated data across all branches.',
            'FORBIDDEN',
            403
          );
        }

        if (!allowConsolidated && !isSuper) {
          return errorResponse(
            res,
            'A specific branch selection is required for this action.',
            'BRANCH_REQUIRED',
            400
          );
        }

        req.branchId = null;
        req.branch = null;
        req.isConsolidated = true;
        return next();
      }
    }

    // Branch ID is provided: validate ObjectId format
    if (!mongoose.Types.ObjectId.isValid(branchId)) {
      return errorResponse(res, 'Invalid branch ID format.', 'INVALID_BRANCH_ID', 400);
    }

    // Server-side lookup: NEVER trust frontend branch ID without database verification
    const branch = await Branch.findById(branchId).lean();
    if (!branch) {
      return errorResponse(res, 'Branch not found.', 'NOT_FOUND', 404);
    }

    // Validate that the branch belongs to the selected company
    if (companyId && branch.company.toString() !== companyId.toString()) {
      return errorResponse(
        res,
        'Branch does not belong to the selected company.',
        'INVALID_BRANCH_COMPANY',
        400
      );
    }

    // Authorization check: User must have all-branches access OR explicit assignedBranches access
    if (!canAccessAll) {
      const userAssigned = (req.user.assignedBranches || []).map((b) => (b._id || b).toString());
      if (!userAssigned.includes(branch._id.toString())) {
        return errorResponse(
          res,
          'Access denied. You do not have permission to access records for this branch.',
          'FORBIDDEN',
          403
        );
      }
    }

    req.branchId = branch._id.toString();
    req.branch = branch;
    req.isConsolidated = false;
    next();
  } catch (err) {
    next(err);
  }
}
