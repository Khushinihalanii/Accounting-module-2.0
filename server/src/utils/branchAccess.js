import mongoose from 'mongoose';
import Branch from '../models/Branch.js';

const SPECIAL_ALL_TOKENS = new Set(['all', 'all branches']);
const SPECIAL_CONSOLIDATED_TOKENS = new Set(['consolidated']);
const SPECIAL_LEGACY_TOKENS = new Set(['legacy', 'unassigned', 'none']);

function toIdString(val) {
  if (!val) return '';
  if (typeof val === 'object' && val !== null) {
    return (val._id || val).toString();
  }
  return String(val);
}

/**
 * Checks if permission is granted while respecting explicit negative overrides (-permission).
 */
export function hasEffectivePermission(req, perm) {
  if (!perm || typeof perm !== 'string') return false;
  const revoked =
    req?.revokedPermissions instanceof Set
      ? req.revokedPermissions
      : new Set(Array.isArray(req?.revokedPermissions) ? req.revokedPermissions : []);

  if (revoked.has(perm)) return false;

  const userPerms = Array.isArray(req?.userPermissions) ? req.userPermissions : [];
  if (userPerms.includes(perm)) return true;

  const [mod] = perm.split('.');
  if (mod && userPerms.includes(`${mod}.manage`) && !revoked.has(`${mod}.manage`)) {
    return true;
  }

  return false;
}

/**
 * Resolves the authenticated actor's branch authorization capabilities and assigned branch list.
 */
export function getUserBranchAuthContext(req) {
  const isSuperAdmin = Boolean(req?.isSuperAdmin);
  const canAccessAllBranches =
    isSuperAdmin ||
    req?.canAccessAllBranches === true ||
    (req?.isBreederSupervisor === true && req?.activeRoleContext === 'supervisor') ||
    req?.user?.allBranchesAccess === true ||
    (req?.user?.allBranchesAccess !== false &&
      (hasEffectivePermission(req, 'branches.manage') ||
        hasEffectivePermission(req, 'companies.manage')));

  const canViewConsolidated =
    canAccessAllBranches || hasEffectivePermission(req, 'reports.consolidated');

  const canViewLegacyUnassigned =
    canAccessAllBranches || hasEffectivePermission(req, 'branches.legacy_read');

  const userAssigned = (req?.user?.assignedBranches || [])
    .map(toIdString)
    .filter((id) => mongoose.Types.ObjectId.isValid(id));

  const defaultBranchId = toIdString(req?.user?.defaultBranch);
  const hasValidDefault = mongoose.Types.ObjectId.isValid(defaultBranchId);

  const roleBranches = (Array.isArray(req?.roleScopedBranchIds) ? req.roleScopedBranchIds : [])
    .map(toIdString)
    .filter((id) => mongoose.Types.ObjectId.isValid(id));

  let allowedList = [];
  if (userAssigned.length > 0) {
    if (roleBranches.length > 0 && req?.dataAccessScope === 'selected_branches') {
      allowedList = userAssigned.filter((id) => roleBranches.includes(id));
      if (hasValidDefault && roleBranches.includes(defaultBranchId)) {
        allowedList.push(defaultBranchId);
      }
    } else {
      allowedList = [...userAssigned];
      if (hasValidDefault) {
        allowedList.push(defaultBranchId);
      }
    }
  } else if (roleBranches.length > 0) {
    allowedList = [...roleBranches];
    if (hasValidDefault && (req?.dataAccessScope !== 'selected_branches' || roleBranches.includes(defaultBranchId))) {
      allowedList.push(defaultBranchId);
    }
  } else if (hasValidDefault) {
    allowedList = [defaultBranchId];
  }

  const allowedBranchIds = Array.from(new Set(allowedList));

  return {
    isSuperAdmin,
    canAccessAllBranches,
    canViewConsolidated,
    canViewLegacyUnassigned,
    allowedBranchIds,
  };
}

/**
 * Returns only the authorized Branch ObjectIds that actually belong to `companyId`.
 */
export async function getCompanyAuthorizedBranchObjectIds(req, companyId) {
  const ctx = getUserBranchAuthContext(req);
  if (ctx.canAccessAllBranches) {
    const branches = await Branch.find({ company: companyId }).select('_id').lean();
    return branches.map((b) => b._id);
  }
  if (ctx.allowedBranchIds.length === 0) {
    return [];
  }
  const branches = await Branch.find({
    company: companyId,
    _id: { $in: ctx.allowedBranchIds },
  })
    .select('_id')
    .lean();
  return branches.map((b) => b._id);
}

/**
 * Validates that a branch ID is well-formed, exists, and belongs to `companyId`.
 * Optionally verifies that the user has read/write access to that branch.
 */
export async function validateCompanyBranch(
  companyId,
  rawBranchId,
  { requireActive = false } = {}
) {
  const branchIdStr = toIdString(rawBranchId).trim();
  if (!branchIdStr || !mongoose.Types.ObjectId.isValid(branchIdStr)) {
    const err = new Error('Invalid branch ID format.');
    err.code = 'INVALID_BRANCH_ID';
    err.statusCode = 400;
    throw err;
  }

  const branch = await Branch.findById(branchIdStr).lean();
  if (!branch) {
    const err = new Error('Branch not found.');
    err.code = 'NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (companyId && branch.company.toString() !== companyId.toString()) {
    const err = new Error('Branch does not belong to the selected company.');
    err.code = 'INVALID_BRANCH_COMPANY';
    err.statusCode = 400;
    throw err;
  }

  if (requireActive && branch.status && branch.status !== 'active') {
    const err = new Error(`Branch "${branch.name}" is inactive and cannot be used for this transaction.`);
    err.code = 'BRANCH_INACTIVE';
    err.statusCode = 400;
    throw err;
  }

  return branch;
}

/**
 * Verifies the branch exists, belongs to `companyId`, and the current user is authorized to access it.
 */
export async function validateAndAuthorizeBranch(
  req,
  companyId,
  rawBranchId,
  { requireActive = false, actionLabel = 'access records for' } = {}
) {
  const branch = await validateCompanyBranch(companyId, rawBranchId, { requireActive });
  const ctx = getUserBranchAuthContext(req);

  if (!ctx.canAccessAllBranches && !ctx.allowedBranchIds.includes(branch._id.toString())) {
    const err = new Error(`Access denied. You do not have permission to ${actionLabel} this branch.`);
    err.code = 'FORBIDDEN';
    err.statusCode = 403;
    throw err;
  }

  return branch;
}

/**
 * Synchronous branch authorization check for non-null branch IDs.
 */
export function canAccessBranchId(req, branchId) {
  const ctx = getUserBranchAuthContext(req);
  if (!branchId) {
    return ctx.canViewLegacyUnassigned;
  }
  if (ctx.canAccessAllBranches) return true;
  return ctx.allowedBranchIds.includes(toIdString(branchId));
}

/**
 * Authorizes access to an existing document based on its `branch` reference (including null/legacy docs).
 */
export function assertDocumentBranchAccess(req, docOrBranchId, actionLabel = 'access records for') {
  const ctx = getUserBranchAuthContext(req);
  const rawBranch =
    docOrBranchId && typeof docOrBranchId === 'object' && 'branch' in docOrBranchId
      ? docOrBranchId.branch
      : docOrBranchId;
  const branchIdStr = toIdString(rawBranch);

  if (!branchIdStr) {
    if (!ctx.canViewLegacyUnassigned) {
      const err = new Error(
        `Access denied. You do not have permission to ${actionLabel} unassigned or legacy branch records.`
      );
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    return true;
  }

  if (!ctx.canAccessAllBranches && !ctx.allowedBranchIds.includes(branchIdStr)) {
    const err = new Error(`Access denied. You do not have permission to ${actionLabel} this branch.`);
    err.code = 'FORBIDDEN';
    err.statusCode = 403;
    throw err;
  }

  return true;
}

/**
 * Extracts explicit branch parameter from query/body/headers without blindly trusting special keywords.
 */
export function extractRawBranchParam(req, { preferBody = false } = {}) {
  const fromQuery = req?.query?.branchId ?? req?.query?.branch;
  const fromBody = req?.body?.branchId ?? req?.body?.branch;
  const fromParams = req?.params?.branchId;
  const fromHeader = req?.headers?.['x-branch-id'];

  const raw = preferBody
    ? fromBody ?? fromParams ?? fromQuery ?? fromHeader
    : fromParams ?? fromQuery ?? fromBody ?? fromHeader;

  if (raw === undefined || raw === null) return '';
  return String(raw).trim();
}

/**
 * Resolves a safe MongoDB branch filter for read/list/report endpoints:
 * - Specific branch ID -> validates existence, company ownership, and user assignment (400/404/403)
 * - `all` -> restricts strictly to user's authorized company branches (never unrestricted!)
 * - `consolidated` -> requires consolidated permission and restricts to user's authorized company branches
 * - `legacy` / `unassigned` / `none` -> requires all-branch or explicit legacy permission (403 otherwise)
 * - Omitted / empty -> unrestricted only if `canAccessAllBranches`, otherwise `{ $in: companyAuthorizedBranchIds }`
 */
export async function resolveAuthorizedBranchReadFilter(
  req,
  companyId,
  rawBranchParam = '',
  { strictConsolidatedPermission = false } = {}
) {
  const ctx = getUserBranchAuthContext(req);
  const rawStr = rawBranchParam ? String(rawBranchParam).trim() : '';
  const lower = rawStr.toLowerCase();

  // Treat literal 'null'/'undefined' string as omitted
  const normalized = !rawStr || lower === 'null' || lower === 'undefined' ? '' : rawStr;
  const normLower = normalized.toLowerCase();

  if (SPECIAL_LEGACY_TOKENS.has(normLower)) {
    if (!ctx.canViewLegacyUnassigned) {
      const err = new Error('Access denied. You do not have permission to view unassigned or legacy branch records.');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    return {
      mode: 'legacy',
      mongoFilter: null,
      branchIds: [null],
      isConsolidated: false,
      isFiltered: true,
      canAccessAllBranches: ctx.canAccessAllBranches,
    };
  }

  if (SPECIAL_CONSOLIDATED_TOKENS.has(normLower)) {
    if (!ctx.canViewConsolidated || (strictConsolidatedPermission && !ctx.canViewConsolidated)) {
      const err = new Error('Access denied. You do not have permission to view consolidated data across branches.');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    if (ctx.canAccessAllBranches) {
      return {
        mode: 'consolidated',
        mongoFilter: undefined,
        branchIds: null,
        isConsolidated: true,
        isFiltered: false,
        canAccessAllBranches: true,
      };
    }
    const authorizedObjIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    return {
      mode: 'consolidated_authorized',
      mongoFilter: { $in: authorizedObjIds },
      branchIds: authorizedObjIds,
      isConsolidated: true,
      isFiltered: true,
      canAccessAllBranches: false,
    };
  }

  if (SPECIAL_ALL_TOKENS.has(normLower)) {
    if (ctx.canAccessAllBranches) {
      return {
        mode: 'all',
        mongoFilter: undefined,
        branchIds: null,
        isConsolidated: true,
        isFiltered: false,
        canAccessAllBranches: true,
      };
    }
    // Non-admin with `all`: return ONLY branches user is authorized to access (never unrestricted)
    const authorizedObjIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
    return {
      mode: 'authorized_all',
      mongoFilter: { $in: authorizedObjIds },
      branchIds: authorizedObjIds,
      isConsolidated: false,
      isFiltered: true,
      canAccessAllBranches: false,
    };
  }

  if (normalized) {
    const branch = await validateAndAuthorizeBranch(req, companyId, normalized, {
      actionLabel: 'view records for',
    });
    return {
      mode: 'specific',
      mongoFilter: branch._id,
      branchIds: [branch._id],
      branch,
      isConsolidated: false,
      isFiltered: true,
      canAccessAllBranches: ctx.canAccessAllBranches,
    };
  }

  // Omitted / no branch filter selected
  if (ctx.canAccessAllBranches) {
    return {
      mode: 'all',
      mongoFilter: undefined,
      branchIds: null,
      isConsolidated: true,
      isFiltered: false,
      canAccessAllBranches: true,
    };
  }

  const authorizedObjIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
  return {
    mode: 'authorized_all',
    mongoFilter: { $in: authorizedObjIds },
    branchIds: authorizedObjIds,
    isConsolidated: false,
    isFiltered: true,
    canAccessAllBranches: false,
  };
}

/**
 * Resolves and authorizes a specific writable branch for transactional create/mutation endpoints.
 * Rejects consolidated/all/legacy sentinels unless explicitly allowed.
 */
export async function resolveAuthorizedWritableBranch(
  req,
  companyId,
  rawBranchParam = '',
  { required = true, actionLabel = 'create transactions for' } = {}
) {
  const ctx = getUserBranchAuthContext(req);
  const rawStr = rawBranchParam ? String(rawBranchParam).trim() : '';
  const lower = rawStr.toLowerCase();

  if (
    SPECIAL_ALL_TOKENS.has(lower) ||
    SPECIAL_CONSOLIDATED_TOKENS.has(lower) ||
    SPECIAL_LEGACY_TOKENS.has(lower)
  ) {
    if (SPECIAL_LEGACY_TOKENS.has(lower) && !ctx.canViewLegacyUnassigned) {
      const err = new Error('Access denied. You cannot assign legacy/unassigned branch scope.');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    const err = new Error(
      'Transaction creation is not allowed in consolidated or unassigned mode. Please select a specific branch.'
    );
    err.code = 'BRANCH_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  let targetBranchId = !rawStr || lower === 'null' || lower === 'undefined' ? '' : rawStr;

  if (!targetBranchId) {
    if (!ctx.canAccessAllBranches) {
      const authorizedObjIds = await getCompanyAuthorizedBranchObjectIds(req, companyId);
      const defaultId = toIdString(req?.user?.defaultBranch);
      if (authorizedObjIds.length === 1) {
        targetBranchId = authorizedObjIds[0].toString();
      } else if (defaultId && authorizedObjIds.some((id) => id.toString() === defaultId)) {
        targetBranchId = defaultId;
      }
    }
  }

  if (!targetBranchId) {
    if (!required && ctx.canAccessAllBranches) {
      return null;
    }
    const err = new Error('Branch selection is required for this operation.');
    err.code = 'BRANCH_REQUIRED';
    err.statusCode = 400;
    throw err;
  }

  return validateAndAuthorizeBranch(req, companyId, targetBranchId, {
    requireActive: true,
    actionLabel,
  });
}
