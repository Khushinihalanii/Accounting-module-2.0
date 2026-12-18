import mongoose from 'mongoose';
import BranchGroup from '../models/BranchGroup.js';
import { getUserBranchAuthContext, getCompanyAuthorizedBranchObjectIds } from '../utils/branchAccess.js';

/**
 * Resolves effective branch IDs for report queries supporting branch, branch group,
 * and server-verified authorization scope (`_authBranchScope` from req).
 * Deduplicates overlapping branches so no transaction is double-counted.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - May contain `branchId`, `branch`, `branchGroupId`, `branchGroupIds`, `branchGroup`, and internal `_authBranchScope`
 * @returns {Promise<{ branchIds: mongoose.Types.ObjectId[] | null, isFiltered: boolean }>}
 */
export async function resolveReportBranchFilter(companyId, query = {}) {
  const {
    branchId,
    branch,
    branchGroupId,
    branchGroup,
    branchGroupIds,
    _authBranchScope = null,
    _authReq = null,
  } = query;

  // Derive authorization boundaries strictly server-side if auth context/req was attached
  let authCanAccessAll = true;
  let authAllowedSet = null;
  let authAllowedObjectIds = null;

  if (_authBranchScope) {
    authCanAccessAll = Boolean(_authBranchScope.canAccessAllBranches);
    if (!authCanAccessAll) {
      authAllowedObjectIds = Array.isArray(_authBranchScope.authorizedBranchIds)
        ? _authBranchScope.authorizedBranchIds
        : Array.isArray(_authBranchScope.branchIds)
          ? _authBranchScope.branchIds
          : [];
      authAllowedSet = new Set(authAllowedObjectIds.map((id) => (id ? id.toString() : '')).filter(Boolean));
    }
  } else if (_authReq) {
    const ctx = getUserBranchAuthContext(_authReq);
    authCanAccessAll = ctx.canAccessAllBranches;
    if (!authCanAccessAll) {
      authAllowedObjectIds = await getCompanyAuthorizedBranchObjectIds(_authReq, companyId);
      authAllowedSet = new Set(authAllowedObjectIds.map((id) => id.toString()));
    }
  }

  // Handle explicit pre-resolved legacy scope from controller authorization
  if (_authBranchScope?.mode === 'legacy') {
    return {
      branchIds: [null],
      isFiltered: true,
    };
  }

  const rawGroupParam = branchGroupIds || branchGroupId || branchGroup;
  let targetGroupIds = [];

  if (rawGroupParam) {
    if (Array.isArray(rawGroupParam)) {
      targetGroupIds = rawGroupParam;
    } else if (typeof rawGroupParam === 'string') {
      targetGroupIds = rawGroupParam.split(',').map((s) => s.trim()).filter(Boolean);
    }
  }

  // Filter valid ObjectIds
  const validGroupIds = targetGroupIds.filter((id) => mongoose.Types.ObjectId.isValid(id));

  let groupBranchIdSet = null;

  if (validGroupIds.length > 0) {
    const groups = await BranchGroup.find({
      company: companyId,
      _id: { $in: validGroupIds },
      status: 'active',
    })
      .select('branches')
      .lean();

    groupBranchIdSet = new Set();
    for (const grp of groups) {
      if (Array.isArray(grp.branches)) {
        for (const bId of grp.branches) {
          if (bId) groupBranchIdSet.add(bId.toString());
        }
      }
    }

    // Intersect group branches with user's authorized branches if user lacks all-branches access
    if (!authCanAccessAll && authAllowedSet) {
      const permittedGroupBranches = Array.from(groupBranchIdSet).filter((id) => authAllowedSet.has(id));
      if (groupBranchIdSet.size > 0 && permittedGroupBranches.length === 0) {
        const err = new Error('Access denied. You do not have permission to view branches in this group.');
        err.code = 'FORBIDDEN';
        err.statusCode = 403;
        throw err;
      }
      groupBranchIdSet = new Set(permittedGroupBranches);
    }
  }

  const effectiveBranchParam = branchId || branch;
  const effLower = effectiveBranchParam ? String(effectiveBranchParam).trim().toLowerCase() : '';
  let specificBranchId = null;

  if (
    effectiveBranchParam &&
    !['all', 'all branches', 'consolidated', 'legacy', 'unassigned', 'none', 'null', 'undefined'].includes(effLower) &&
    mongoose.Types.ObjectId.isValid(effectiveBranchParam)
  ) {
    specificBranchId = effectiveBranchParam.toString();
    if (!authCanAccessAll && authAllowedSet && !authAllowedSet.has(specificBranchId)) {
      const err = new Error('Access denied. You do not have permission to view reports for this branch.');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
  }

  // If both group and specific branch are specified, intersect them
  if (groupBranchIdSet !== null && specificBranchId) {
    if (groupBranchIdSet.has(specificBranchId)) {
      return {
        branchIds: [new mongoose.Types.ObjectId(specificBranchId)],
        isFiltered: true,
      };
    }
    // Branch does not belong to selected group(s), yields empty match
    return {
      branchIds: [new mongoose.Types.ObjectId()],
      isFiltered: true,
    };
  }

  // If only group filter
  if (groupBranchIdSet !== null) {
    const deduplicated = Array.from(groupBranchIdSet).map((id) => new mongoose.Types.ObjectId(id));
    if (deduplicated.length === 0) {
      return {
        branchIds: [new mongoose.Types.ObjectId()],
        isFiltered: true,
      };
    }
    return {
      branchIds: deduplicated,
      isFiltered: true,
    };
  }

  // If only specific branch filter
  if (specificBranchId) {
    return {
      branchIds: [new mongoose.Types.ObjectId(specificBranchId)],
      isFiltered: true,
    };
  }

  // Handle unassigned / legacy
  if (['legacy', 'unassigned', 'none'].includes(effLower)) {
    if (!authCanAccessAll) {
      const err = new Error('Access denied. You do not have permission to view unassigned or legacy branch reports.');
      err.code = 'FORBIDDEN';
      err.statusCode = 403;
      throw err;
    }
    return {
      branchIds: [null],
      isFiltered: true,
    };
  }

  // Non-admin user requesting `all`, `consolidated`, or omitting branch: restrict strictly to authorized branches
  if (!authCanAccessAll && authAllowedObjectIds !== null) {
    return {
      branchIds: authAllowedObjectIds,
      isFiltered: true,
    };
  }

  return {
    branchIds: null,
    isFiltered: false,
  };
}
