import mongoose from 'mongoose';
import AccountBranchMapping from '../models/AccountBranchMapping.js';
import Division from '../models/Division.js';
import Zone from '../models/Zone.js';
import Branch from '../models/Branch.js';
import Ledger from '../models/Ledger.js';
import Company from '../models/Company.js';
import {
  seedCompanyDefaultDivisions,
  seedCompanyDefaultZones,
  getEligibleBranchesForScope,
  calculateMappingStats,
} from '../services/accountBranchMappingService.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { requireMoney } from '../utils/money.js';

/**
 * List all divisions for a company (seeds defaults if first time)
 */
export async function listDivisions(req, res, next) {
  try {
    const { companyId } = req.params;
    await seedCompanyDefaultDivisions(companyId);

    const divisions = await Division.find({ company: companyId, status: 'active' })
      .sort({ name: 1 })
      .lean();

    return successResponse(res, { divisions });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new custom division
 */
export async function createDivision(req, res, next) {
  try {
    const { companyId } = req.params;
    const { name, code, description } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Division name is required.', 'NAME_REQUIRED', 400);
    }
    if (!code || !code.trim()) {
      return errorResponse(res, 'Division code is required.', 'CODE_REQUIRED', 400);
    }

    const division = await Division.create({
      company: companyId,
      name: name.trim(),
      code: code.trim().toUpperCase(),
      description: (description || '').trim(),
      status: 'active',
    });

    return successResponse(res, { division }, 201);
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(res, 'A division with this name or code already exists in this company.', 'DUPLICATE_DIVISION', 400);
    }
    next(error);
  }
}

/**
 * List all zones for a company (seeds defaults if first time)
 */
export async function listZones(req, res, next) {
  try {
    const { companyId } = req.params;
    const { divisionId } = req.query;

    await seedCompanyDefaultZones(companyId);

    const filter = { company: companyId, status: 'active' };
    if (divisionId && mongoose.Types.ObjectId.isValid(divisionId)) {
      filter.$or = [{ division: divisionId }, { division: null }];
    }

    const zones = await Zone.find(filter)
      .populate('division', 'name code')
      .sort({ name: 1 })
      .lean();

    return successResponse(res, { zones });
  } catch (error) {
    next(error);
  }
}

/**
 * Create a new custom zone
 */
export async function createZone(req, res, next) {
  try {
    const { companyId } = req.params;
    const { name, code, divisionId, description } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Zone name is required.', 'NAME_REQUIRED', 400);
    }
    if (!code || !code.trim()) {
      return errorResponse(res, 'Zone code is required.', 'CODE_REQUIRED', 400);
    }

    const zone = await Zone.create({
      company: companyId,
      division: divisionId && mongoose.Types.ObjectId.isValid(divisionId) ? divisionId : null,
      name: name.trim(),
      code: code.trim().toUpperCase(),
      description: (description || '').trim(),
      status: 'active',
    });

    return successResponse(res, { zone }, 201);
  } catch (error) {
    if (error.code === 11000) {
      return errorResponse(res, 'A zone with this name or code already exists in this company.', 'DUPLICATE_ZONE', 400);
    }
    next(error);
  }
}

/**
 * List account branch mappings with search, filters, pagination, and stats
 */
export async function listMappings(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      search = '',
      accountId = '',
      divisionId = '',
      zoneId = '',
      branchId = '',
      status = '',
      page,
      limit,
    } = req.query;

    const filter = { company: companyId };

    if (accountId && mongoose.Types.ObjectId.isValid(accountId)) {
      filter.account = accountId;
    }

    if (divisionId && mongoose.Types.ObjectId.isValid(divisionId)) {
      filter.division = divisionId;
    }

    if (zoneId && mongoose.Types.ObjectId.isValid(zoneId)) {
      filter.zone = zoneId;
    }

    if (branchId && mongoose.Types.ObjectId.isValid(branchId)) {
      filter.branch = branchId;
    }

    if (status && ['active', 'inactive'].includes(status.toLowerCase())) {
      filter.status = status.toLowerCase();
    }

    // Text search by account name/code or branch name/code
    if (search.trim()) {
      const escaped = search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');

      const [matchingAccounts, matchingBranches] = await Promise.all([
        Ledger.find({
          company: companyId,
          $or: [{ name: regex }, { code: regex }, { alias: regex }],
        }).select('_id'),
        Branch.find({
          company: companyId,
          $or: [{ name: regex }, { code: regex }, { city: regex }],
        }).select('_id'),
      ]);

      const accountIds = matchingAccounts.map((a) => a._id);
      const branchIds = matchingBranches.map((b) => b._id);

      filter.$or = [
        { account: { $in: accountIds } },
        { branch: { $in: branchIds } },
      ];
    }

    const total = await AccountBranchMapping.countDocuments(filter);

    let query = AccountBranchMapping.find(filter)
      .populate('account', 'name code alias accountType')
      .populate('company', 'name code currencySymbol')
      .populate('division', 'name code')
      .populate('zone', 'name code')
      .populate('branch', 'name code city state isPrimary')
      .sort({ createdAt: -1 });

    if (page && limit) {
      const p = Math.max(1, parseInt(page, 10));
      const l = Math.max(1, Math.min(100, parseInt(limit, 10)));
      query = query.skip((p - 1) * l).limit(l);
    }

    const mappings = await query.lean();
    const stats = await calculateMappingStats(companyId);

    return successResponse(res, {
      mappings,
      total,
      stats,
    });
  } catch (error) {
    next(error);
  }
}

/**
 * Get eligible branches based on scope and account
 */
export async function getEligibleBranches(req, res, next) {
  try {
    const { companyId } = req.params;
    const { divisionId, zoneId, accountId } = req.query;

    const branches = await getEligibleBranchesForScope(companyId, { divisionId, zoneId, accountId });
    return successResponse(res, { branches });
  } catch (error) {
    next(error);
  }
}

/**
 * Get a single mapping by ID
 */
export async function getMapping(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid mapping ID format.', 'INVALID_ID', 400);
    }

    const mapping = await AccountBranchMapping.findOne({ _id: id, company: companyId })
      .populate('account', 'name code alias accountType group')
      .populate('company', 'name code')
      .populate('division', 'name code')
      .populate('zone', 'name code')
      .populate('branch', 'name code city state')
      .lean();

    if (!mapping) {
      return errorResponse(res, 'Account branch mapping not found.', 'NOT_FOUND', 404);
    }

    return successResponse(res, { mapping });
  } catch (error) {
    next(error);
  }
}

/**
 * Create or bulk-allocate Account Branch Mappings
 */
export async function createOrUpdateMapping(req, res, next) {
  try {
    const { companyId } = req.params;
    const {
      account: accountId,
      division: divisionId,
      zone: zoneId,
      branch: branchId,
      budgetApplicableToAll = false,
      budget = 0,
      status = 'active',
      allocations = [],
    } = req.body;

    if (!accountId || !mongoose.Types.ObjectId.isValid(accountId)) {
      return errorResponse(res, 'Valid Account (Ledger) reference is required.', 'ACCOUNT_REQUIRED', 400);
    }

    // Validate account belongs to this company
    const ledger = await Ledger.findOne({ _id: accountId, company: companyId });
    if (!ledger) {
      return errorResponse(res, 'Specified account does not exist in this company.', 'ACCOUNT_NOT_FOUND', 404);
    }

    const userId = req.user?._id || null;
    const savedDocs = [];

    // Mode A: Multi-branch allocations table provided
    if (Array.isArray(allocations) && allocations.length > 0) {
      if (allocations.some((item) => !item?.branch || !mongoose.Types.ObjectId.isValid(item.branch))) {
        return errorResponse(res, 'Select a valid branch in every row.', 'BRANCH_REQUIRED', 400);
      }
      const branchIds = [...new Set(allocations.map((item) => String(item.branch)))];
      const known = await Branch.countDocuments({ _id: { $in: branchIds }, company: companyId });
      if (known !== branchIds.length) {
        return errorResponse(res, 'Specified branch does not exist in this company.', 'BRANCH_NOT_FOUND', 404);
      }
      const budgets = allocations.map((item, idx) =>
        requireMoney(budgetApplicableToAll ? budget : item.budget, `Row ${idx + 1}: Budget`)
      );

      for (const [idx, item] of allocations.entries()) {
        const allocBudget = budgets[idx];
        const allocStatus = item.status === 'inactive' ? 'inactive' : 'active';

        const updated = await AccountBranchMapping.findOneAndUpdate(
          {
            company: companyId,
            account: accountId,
            branch: item.branch,
          },
          {
            division: divisionId && mongoose.Types.ObjectId.isValid(divisionId) ? divisionId : null,
            zone: zoneId && mongoose.Types.ObjectId.isValid(zoneId) ? zoneId : null,
            budgetApplicableToAll: Boolean(budgetApplicableToAll),
            budget: allocBudget,
            status: allocStatus,
            updatedBy: userId,
            $setOnInsert: { createdBy: userId },
          },
          { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        savedDocs.push(updated);
      }
    } else {
      // Mode B: Single branch allocation
      if (!branchId || !mongoose.Types.ObjectId.isValid(branchId)) {
        return errorResponse(res, 'Branch reference or branch allocation list is required.', 'BRANCH_REQUIRED', 400);
      }

      const branchDoc = await Branch.findOne({ _id: branchId, company: companyId });
      if (!branchDoc) {
        return errorResponse(res, 'Specified branch does not exist in this company.', 'BRANCH_NOT_FOUND', 404);
      }

      const numBudget = requireMoney(budget, 'Budget');
      const strStatus = status === 'inactive' ? 'inactive' : 'active';

      const updated = await AccountBranchMapping.findOneAndUpdate(
        {
          company: companyId,
          account: accountId,
          branch: branchId,
        },
        {
          division: divisionId && mongoose.Types.ObjectId.isValid(divisionId) ? divisionId : null,
          zone: zoneId && mongoose.Types.ObjectId.isValid(zoneId) ? zoneId : null,
          budgetApplicableToAll: Boolean(budgetApplicableToAll),
          budget: numBudget,
          status: strStatus,
          updatedBy: userId,
          $setOnInsert: { createdBy: userId },
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );

      savedDocs.push(updated);
    }

    return successResponse(
      res,
      {
        count: savedDocs.length,
        mappings: savedDocs,
        message: `Successfully saved ${savedDocs.length} account branch allocation(s).`,
      },
      201
    );
  } catch (error) {
    next(error);
  }
}

/**
 * Update an existing mapping by ID
 */
export async function updateMapping(req, res, next) {
  try {
    const { companyId, id } = req.params;
    const { budget, status, division, zone, budgetApplicableToAll } = req.body;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid mapping ID format.', 'INVALID_ID', 400);
    }

    const mapping = await AccountBranchMapping.findOne({ _id: id, company: companyId });
    if (!mapping) {
      return errorResponse(res, 'Account branch mapping not found.', 'NOT_FOUND', 404);
    }

    if (typeof budget !== 'undefined') {
      mapping.budget = requireMoney(budget, 'Budget');
    }

    if (status && ['active', 'inactive'].includes(status.toLowerCase())) {
      mapping.status = status.toLowerCase();
    }

    if (typeof division !== 'undefined') {
      mapping.division = division && mongoose.Types.ObjectId.isValid(division) ? division : null;
    }

    if (typeof zone !== 'undefined') {
      mapping.zone = zone && mongoose.Types.ObjectId.isValid(zone) ? zone : null;
    }

    if (typeof budgetApplicableToAll !== 'undefined') {
      mapping.budgetApplicableToAll = Boolean(budgetApplicableToAll);
    }

    mapping.updatedBy = req.user?._id || null;
    await mapping.save();

    const populated = await AccountBranchMapping.findById(mapping._id)
      .populate('account', 'name code alias')
      .populate('company', 'name code')
      .populate('division', 'name code')
      .populate('zone', 'name code')
      .populate('branch', 'name code city state');

    return successResponse(res, { mapping: populated });
  } catch (error) {
    next(error);
  }
}

/**
 * Delete a mapping
 */
export async function deleteMapping(req, res, next) {
  try {
    const { companyId, id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Invalid mapping ID format.', 'INVALID_ID', 400);
    }

    const mapping = await AccountBranchMapping.findOneAndDelete({ _id: id, company: companyId });
    if (!mapping) {
      return errorResponse(res, 'Account branch mapping not found.', 'NOT_FOUND', 404);
    }

    return successResponse(res, { message: 'Account branch mapping deleted successfully.' });
  } catch (error) {
    next(error);
  }
}

