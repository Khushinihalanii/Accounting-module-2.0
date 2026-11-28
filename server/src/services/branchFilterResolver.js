import mongoose from 'mongoose';
import BranchGroup from '../models/BranchGroup.js';

/**
 * Resolves effective branch IDs for report queries supporting branch / branch group filters.
 * Deduplicates overlapping branches so no transaction is double-counted.
 *
 * @param {string|mongoose.Types.ObjectId} companyId
 * @param {object} query - May contain `branchId`, `branch`, `branchGroupId`, `branchGroupIds`, `branchGroup`
 * @returns {Promise<{ branchIds: mongoose.Types.ObjectId[] | null, isFiltered: boolean }>}
 */
export async function resolveReportBranchFilter(companyId, query = {}) {
  const {
    branchId,
    branch,
    branchGroupId,
    branchGroup,
    branchGroupIds,
  } = query;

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
  }

  const effectiveBranchParam = branchId || branch;
  let specificBranchId = null;
  if (
    effectiveBranchParam &&
    effectiveBranchParam !== 'all' &&
    effectiveBranchParam !== 'consolidated' &&
    effectiveBranchParam !== 'legacy' &&
    effectiveBranchParam !== 'unassigned' &&
    mongoose.Types.ObjectId.isValid(effectiveBranchParam)
  ) {
    specificBranchId = effectiveBranchParam.toString();
  }

  // If both group and specific branch are specified, intersect them
  if (groupBranchIdSet !== null && specificBranchId) {
    if (groupBranchIdSet.has(specificBranchId)) {
      return {
        branchIds: [new mongoose.Types.ObjectId(specificBranchId)],
        isFiltered: true,
      };
    } else {
      // Branch does not belong to selected group(s), yields empty match
      return {
        branchIds: [new mongoose.Types.ObjectId()], // Dummy non-matching ID
        isFiltered: true,
      };
    }
  }

  // If only group filter
  if (groupBranchIdSet !== null) {
    const deduplicated = Array.from(groupBranchIdSet).map((id) => new mongoose.Types.ObjectId(id));
    if (deduplicated.length === 0) {
      return {
        branchIds: [new mongoose.Types.ObjectId()], // Group has 0 branches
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
  if (effectiveBranchParam === 'legacy' || effectiveBranchParam === 'unassigned') {
    return {
      branchIds: [null],
      isFiltered: true,
    };
  }

  return {
    branchIds: null,
    isFiltered: false,
  };
}
