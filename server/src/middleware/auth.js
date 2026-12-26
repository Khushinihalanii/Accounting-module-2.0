import mongoose from 'mongoose';
import { verifyToken, computeRolesVersionSignature } from '../utils/token.js';
import User from '../models/User.js';
import Branch from '../models/Branch.js';
import Company from '../models/Company.js';
import { getOrCreateGlobalSettings } from '../models/SystemSettings.js';
import { isModuleEnabledForCompany } from '../config/modulesRegistry.js';
import {
  aggregateUserAuthorization,
  getRequestedCompanyId,
  getRequestedRoleContext,
  resolveAssignedCompanyIds,
  isUserDocCompanyAdmin,
  isUserDocBreederSupervisor,
  resolveBreederApplicationRole,
  isBreederPermission,
  isHatcheryPermission,
  isRoleDocCompanyAdmin,
} from '../utils/tenantScope.js';
import { CANONICAL_SUPER_ADMIN_EMAIL } from '../services/bootstrapService.js';
import { getUserBranchAuthContext } from '../utils/branchAccess.js';
import { errorResponse } from '../utils/response.js';

const PASSWORD_CHANGE_EXEMPT_PATHS = ['/api/auth/me', '/api/auth/logout', '/api/auth/change-password'];

/**
 * The only API areas a Super Admin may call. Everything else is refused, so a new operational
 * module is closed to Super Admin from the start instead of having to be blocked one by one.
 */
const SUPER_ADMIN_API_PATHS = [
  /^\/api\/auth(\/|$)/i,
  /^\/api\/(users|roles|groups|system-settings)(\/|$)/i,
  /^\/api\/companies$/i,
  /^\/api\/companies\/[^/]+(\/(status|provision-admin|deletion-check))?$/i,
];

const requestPath = (req) => (req.originalUrl || req.url || '').split('?')[0].replace(/\/+$/, '') || '/';

export async function authenticate(req, res, next) {
  try {
    let token = null;

    // Check Authorization header (strict case-insensitive Bearer prefix, single token segment)
    const authHeader = req.headers.authorization;
    if (typeof authHeader === 'string') {
      const bearerMatch = authHeader.trim().match(/^Bearer\s+(\S+)$/i);
      if (bearerMatch) {
        token = bearerMatch[1];
      }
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

    // Validate session tokenVersion & live role permission/status versions (fail closed when claims omitted)
    if (decoded.tv === undefined || Number(decoded.tv) !== Number(user.tokenVersion || 0)) {
      return errorResponse(
        res,
        'Session invalidated because your account or credentials changed. Please sign in again.',
        'SESSION_INVALIDATED',
        401
      );
    }

    const currentRv = computeRolesVersionSignature(user.roles);
    if (decoded.rv === undefined || currentRv === null || currentRv !== decoded.rv) {
      return errorResponse(
        res,
        'Session expired because your role permissions or status changed. Please sign in again.',
        'SESSION_INVALIDATED',
        401
      );
    }

    // Force password change before permitting ERP access when flagged
    if (user.mustChangePassword) {
      if (!PASSWORD_CHANGE_EXEMPT_PATHS.includes(requestPath(req))) {
        return errorResponse(
          res,
          'Password change required on first login before accessing ERP resources.',
          'PASSWORD_CHANGE_REQUIRED',
          403
        );
      }
    }

    // Load live company policy and global security settings to prevent stale authorization in active sessions
    const systemSettings = await getOrCreateGlobalSettings();
    const assignedCompanyIds = resolveAssignedCompanyIds(user);
    const requestedCompanyId = getRequestedCompanyId(req);
    const isRequestedCompanyValid = Boolean(
      requestedCompanyId && mongoose.Types.ObjectId.isValid(requestedCompanyId)
    );
    const hasSuperRole = user.roles?.some((r) => r && r.key === 'super_admin' && r.status !== 'inactive');
    if (hasSuperRole && String(user.email || '').trim().toLowerCase() !== CANONICAL_SUPER_ADMIN_EMAIL) {
      return errorResponse(
        res,
        'Unauthorized Super Admin identity. Only the canonical Super Admin account is permitted.',
        'UNAUTHORIZED',
        403
      );
    }

    if (hasSuperRole && !SUPER_ADMIN_API_PATHS.some((allowed) => allowed.test(requestPath(req)))) {
      return errorResponse(
        res,
        'Forbidden. Super Admin accounts are restricted to platform administration (companies, groups, users, roles and system settings) and cannot access company operational or financial records.',
        'FORBIDDEN',
        403
      );
    }

    // Never resolve activeCompanyPolicy from an unassigned company for non-Super-Admin users
    const activeCompanyId =
      isRequestedCompanyValid && (hasSuperRole || assignedCompanyIds.includes(requestedCompanyId))
        ? requestedCompanyId
        : assignedCompanyIds[0] || null;

    let activeCompany = null;
    if (activeCompanyId) {
      activeCompany = await Company.findById(activeCompanyId)
        .select('name enabledModules permissionCeilings status')
        .lean();
    }

    const requestedRoleContext = getRequestedRoleContext(req);
    const authContext = aggregateUserAuthorization({
      user,
      company: activeCompany,
      systemSettings,
      activeRoleContext: requestedRoleContext,
    });

    // Ensure non-Super Admin accounts with assigned companies have at least one active assigned company
    if (!authContext.isSuperAdmin && assignedCompanyIds.length > 0) {
      const activeCompCount =
        activeCompany && assignedCompanyIds.includes(activeCompany._id.toString()) && activeCompany.status === 'active'
          ? 1
          : await Company.countDocuments({ _id: { $in: assignedCompanyIds }, status: 'active' });
      if (activeCompCount === 0) {
        return errorResponse(
          res,
          'Access denied: Your assigned company is inactive or archived.',
          'COMPANY_INACTIVE',
          403
        );
      }
    }

    req.user = user;
    req.userPermissions = authContext.effectivePermissions;
    req.revokedPermissions = new Set(authContext.revokedPermissions);
    req.isSuperAdmin = authContext.isSuperAdmin;
    req.activeRoleContext = authContext.activeRoleContext;
    req.hasSupervisorRole = authContext.hasSupervisorRole;
    req.hasErpRole = authContext.hasErpRole;
    req.isBreederSupervisor = isUserDocBreederSupervisor(user);
    req.breederActiveRole = resolveBreederApplicationRole(user, authContext.effectivePermissions);
    req.hasActiveRole = authContext.hasActiveRole;
    req.canAccessAllBranches = authContext.canAccessAllBranches;
    req.dataAccessScope = authContext.dataAccessScope;
    req.roleScopedBranchIds = authContext.roleScopedBranchIds;
    req.activeCompanyPolicy = activeCompany;
    req.systemSettings = systemSettings;
    req.assignedCompanyIds = assignedCompanyIds;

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

    if (req.user.status !== 'active') {
      return errorResponse(res, 'User account is disabled.', 'ACCOUNT_DISABLED', 403);
    }

    const userPerms = Array.isArray(req.userPermissions) ? req.userPermissions : [];
    const revokedSet = req.revokedPermissions instanceof Set ? req.revokedPermissions : new Set();

    // Check if user has any of the requested permissions or non-revoked module.manage permission
    const hasPermission = flatPerms.some((perm) => {
      if (typeof perm !== 'string') return false;
      if (revokedSet.has(perm)) return false;
      if (userPerms.includes(perm)) return true;
      const [mod] = perm.split('.');
      if (mod && userPerms.includes(`${mod}.manage`) && !revokedSet.has(`${mod}.manage`)) {
        return true;
      }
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

/**
 * Module-level guard ensuring the module is enabled globally and for the active company.
 */
export function requireModuleAccess(moduleId) {
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
    }
    if (req.isSuperAdmin && !['system_settings', 'groups', 'companies'].includes(moduleId)) {
      return errorResponse(
        res,
        'Forbidden. Super Admin accounts cannot access company operational modules.',
        'FORBIDDEN',
        403
      );
    }
    if (!isModuleEnabledForCompany(moduleId, req.activeCompanyPolicy, req.systemSettings)) {
      return errorResponse(
        res,
        `Module "${moduleId}" is disabled for this company or globally.`,
        'MODULE_DISABLED',
        403
      );
    }
    next();
  };
}

export function requireOperationalUser(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (req.isSuperAdmin) {
    return errorResponse(
      res,
      'Forbidden. Super Admin accounts are restricted to platform administration and cannot access company operational or financial records.',
      'FORBIDDEN',
      403
    );
  }
  next();
}

/**
 * Enforces integrated Breeder Module RBAC:
 * - Company Admin / authorized ERP roles with breeder_* permissions are allowed; Super Admin is not.
 * - Supervisor active role context strictly requires an active Supervisor role with Breeder permissions.
 * - Accountant-only / users lacking Breeder permissions in the active role context receive 403 Forbidden.
 */
export function requireBreederAccess(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (req.user.status !== 'active') {
    return errorResponse(res, 'User account is disabled. Access denied.', 'ACCOUNT_DISABLED', 403);
  }

  const revokedSet = req.revokedPermissions instanceof Set ? req.revokedPermissions : new Set();
  const userPerms = Array.isArray(req.userPermissions) ? req.userPermissions : [];
  const hasBreederPerm = userPerms.some((p) => isBreederPermission(p) && !revokedSet.has(p));

  if (req.activeRoleContext === 'supervisor') {
    const verifiedSupervisorRole = resolveBreederApplicationRole(req.user, userPerms);
    if (!isUserDocBreederSupervisor(req.user) || !verifiedSupervisorRole || !hasBreederPerm) {
      return errorResponse(
        res,
        'Forbidden. Access to Breeder operations requires an active Supervisor role with Breeder permissions.',
        'BREEDER_SUPERVISOR_REQUIRED',
        403
      );
    }
    req.breederActiveRole = verifiedSupervisorRole;
    return next();
  }

  if (!hasBreederPerm) {
    return errorResponse(
      res,
      'Forbidden. You do not have Breeder Module permissions in your active role context.',
      'FORBIDDEN',
      403
    );
  }

  next();
}

/**
 * Enforces integrated Hatchery Module RBAC:
 * - Company Admin and authorized ERP/Hatchery roles with hatchery* permissions are allowed; Super Admin is not.
 * - Rejects Breeder-only `supervisor` active role context and users lacking Hatchery permissions.
 */
export function requireHatcheryAccess(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (req.user.status !== 'active') {
    return errorResponse(res, 'User account is disabled. Access denied.', 'ACCOUNT_DISABLED', 403);
  }

  if (req.activeRoleContext === 'supervisor') {
    return errorResponse(
      res,
      'Forbidden. Switch out of Breeder Supervisor role context to access the Hatchery Module.',
      'FORBIDDEN',
      403
    );
  }

  const revokedSet = req.revokedPermissions instanceof Set ? req.revokedPermissions : new Set();
  const userPerms = Array.isArray(req.userPermissions) ? req.userPermissions : [];
  const hasHatcheryPerm = userPerms.some((p) => isHatcheryPermission(p) && !revokedSet.has(p));

  if (!hasHatcheryPerm) {
    return errorResponse(
      res,
      'Forbidden. You do not have Hatchery Module permissions in your active role context.',
      'FORBIDDEN',
      403
    );
  }

  next();
}

export function requireBreederSupervisor(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (req.user.status !== 'active') {
    return errorResponse(res, 'User account is disabled. Access denied.', 'ACCOUNT_DISABLED', 403);
  }
  if (req.isSuperAdmin) {
    return errorResponse(
      res,
      'Forbidden. Super Admin accounts cannot access Breeder operations; an active Supervisor role is required.',
      'BREEDER_SUPERVISOR_REQUIRED',
      403
    );
  }
  const verifiedSupervisorRole = resolveBreederApplicationRole(req.user, req.userPermissions);
  if (!isUserDocBreederSupervisor(req.user) || !verifiedSupervisorRole) {
    return errorResponse(
      res,
      'Forbidden. Access to Breeder operations requires an active Supervisor role with Breeder permissions.',
      'BREEDER_SUPERVISOR_REQUIRED',
      403
    );
  }
  req.breederActiveRole = verifiedSupervisorRole;
  next();
}

/**
 * Record ownership guard for `own_records` / `assigned_records` data access scopes.
 */
export function requireRecordOwnership(getOwnerIdFn) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
      }
      if (req.isSuperAdmin) return next();

      if (req.dataAccessScope === 'own_records' && typeof getOwnerIdFn === 'function') {
        const ownerId = await getOwnerIdFn(req);
        if (ownerId && ownerId.toString() !== req.user._id.toString()) {
          return errorResponse(
            res,
            'Access denied. Your data access scope restricts you to your own records.',
            'FORBIDDEN',
            403
          );
        }
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireSuperAdmin(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (!req.isSuperAdmin) {
    return errorResponse(res, 'Forbidden. Super Admin authorization is required for this operation.', 'FORBIDDEN', 403);
  }
  next();
}

export function requireCompanyAdmin(req, res, next) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }
  if (req.isSuperAdmin || !isUserDocCompanyAdmin(req.user, req.userPermissions)) {
    return errorResponse(
      res,
      'Forbidden. Company Admin authorization is required for this operation.',
      'FORBIDDEN',
      403
    );
  }
  next();
}

export function requireRole(...allowedRoles) {
  const normalized = allowedRoles.flat(Infinity).map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
    }
    const activeRoles = (req.user.roles || []).filter((r) => r && r.status !== 'inactive');
    const matched = activeRoles.some((r) => {
      const key = String(r.key || '').toLowerCase();
      const code = String(r.code || '').toLowerCase();
      if (normalized.includes(key) || (code && normalized.includes(code))) return true;
      if (normalized.includes('company_admin') && isRoleDocCompanyAdmin(r)) return true;
      return false;
    });
    if (!matched) {
      return errorResponse(
        res,
        `Forbidden. Required role: ${normalized.join(' or ')}.`,
        'FORBIDDEN',
        403
      );
    }
    next();
  };
}

export function requireCompanyAccess(paramKey = 'companyId', options = {}) {
  // Direct middleware usage: router.use(requireCompanyAccess)
  if (paramKey && typeof paramKey === 'object' && paramKey.headers && typeof arguments[2] === 'function') {
    return _checkCompanyAccess(paramKey, arguments[1], arguments[2], 'companyId', {});
  }

  const key = typeof paramKey === 'string' ? paramKey : 'companyId';
  return (req, res, next) => {
    _checkCompanyAccess(req, res, next, key, options);
  };
}

function normalizeCandidateCompanyId(val) {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  if (!str || str === 'undefined' || str === 'null') return '';
  return str;
}

async function _checkCompanyAccess(req, res, next, paramKey, options = {}) {
  if (!req.user) {
    return errorResponse(res, 'Authentication required.', 'UNAUTHORIZED', 401);
  }

  const routeParamId = normalizeCandidateCompanyId(
    req.params?.[paramKey] ||
      req.params?.companyId ||
      (paramKey === 'id' ? req.params?.id : '')
  );
  const queryCompanyIds = [
    normalizeCandidateCompanyId(req.query?.companyId),
    normalizeCandidateCompanyId(req.query?.company),
  ].filter(Boolean);
  const bodyCompanyIds = [
    normalizeCandidateCompanyId(req.body?.companyId),
    normalizeCandidateCompanyId(req.body?.company),
  ].filter(Boolean);
  const headerCompanyId = normalizeCandidateCompanyId(req.headers['x-company-id']);

  const rawCompanyId =
    routeParamId || queryCompanyIds[0] || bodyCompanyIds[0] || headerCompanyId;

  if (!rawCompanyId) {
    return errorResponse(res, 'Company ID is required for this operation.', 'BAD_REQUEST', 400);
  }

  const suppliedIds = [
    routeParamId,
    ...queryCompanyIds,
    ...bodyCompanyIds,
    headerCompanyId,
  ].filter(Boolean);

  for (const id of suppliedIds) {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(
        res,
        `Invalid company ID format: "${id}". Expected a 24-character hexadecimal string.`,
        'INVALID_ID',
        400
      );
    }
  }

  if (new Set(suppliedIds).size > 1) {
    return errorResponse(
      res,
      'Access denied. Cross-company parameter mismatch is not allowed.',
      'FORBIDDEN',
      403
    );
  }

  const companyId = rawCompanyId;

  if (req.isSuperAdmin) {
    if (!options?.allowSuperAdmin) {
      return errorResponse(
        res,
        'Forbidden. Super Admin accounts are restricted to platform administration and cannot access company operational or financial records.',
        'FORBIDDEN',
        403
      );
    }
    const targetCompany = await Company.findById(companyId).select('_id status').lean();
    if (!targetCompany) {
      return errorResponse(res, 'Selected company was not found.', 'NOT_FOUND', 404);
    }
    req.companyId = companyId;
    if (paramKey === 'companyId' && !req.params.companyId) {
      req.params.companyId = companyId;
    }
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

  req.companyId = companyId;
  if (paramKey === 'companyId' && !req.params.companyId) {
    req.params.companyId = companyId;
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

    const { required = false, allowConsolidated = true, allowSuperAdmin = false } = options;

    if (req.isSuperAdmin && !allowSuperAdmin) {
      return errorResponse(
        res,
        'Forbidden. Super Admin accounts cannot access company operational branches.',
        'FORBIDDEN',
        403
      );
    }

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
      req.params.branch_id ??
      req.query.branchId ??
      req.query.branch_id ??
      req.query.branch ??
      req.body?.branchId ??
      req.body?.branch_id ??
      req.body?.branch;

    let branchId = explicitBranch !== undefined ? explicitBranch : req.headers['x-branch-id'];

    // Normalize empty or consolidated-scope sentinel values cleanly (case-insensitive)
    if (branchId === null || branchId === undefined) {
      branchId = null;
    } else {
      const normalized = String(branchId).trim();
      const lower = normalized.toLowerCase();
      if (lower === 'legacy' || lower === 'unassigned' || lower === 'none') {
        const ctx = getUserBranchAuthContext(req);
        if (!ctx.canViewLegacyUnassigned) {
          return errorResponse(
            res,
            'Access denied. You do not have permission to access unassigned or legacy branch records.',
            'FORBIDDEN',
            403
          );
        }
        req.branchId = null;
        req.branch = null;
        req.isConsolidated = false;
        req.isLegacyBranch = true;
        return next();
      }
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

    const ctx = getUserBranchAuthContext(req);
    const isSuper = ctx.isSuperAdmin;
    const canAccessAll = ctx.canAccessAllBranches;
    const allowedBranches = ctx.allowedBranchIds;

    // If no branch ID provided (Request is targeting Consolidated or Company-level)
    if (!branchId) {
      if (required) {
        const defaultBranchStr = req.user.defaultBranch
          ? (req.user.defaultBranch._id || req.user.defaultBranch).toString()
          : '';
        // If a non-admin user has an authorized default branch or exactly one allowed branch, auto-resolve it
        if (!canAccessAll && allowedBranches.length === 1) {
          branchId = allowedBranches[0];
        } else if (!canAccessAll && defaultBranchStr && allowedBranches.includes(defaultBranchStr)) {
          branchId = defaultBranchStr;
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
          // Regular branch users cannot access unrestricted consolidated view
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

    // Authorization check: User must have all-branches access OR explicit allowed branch access
    if (!canAccessAll) {
      if (!allowedBranches.includes(branch._id.toString())) {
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
