import mongoose from 'mongoose';
import CostCentre from '../models/CostCentre.js';
import CostCategory from '../models/CostCategory.js';
import Voucher from '../models/Voucher.js';
import VoucherType from '../models/VoucherType.js';
import Ledger from '../models/Ledger.js';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import AuditLog from '../models/AuditLog.js';
import Budget from '../models/Budget.js';
import Agent from '../models/Agent.js';
import BreederFlock from '../models/BreederFlock.js';
import BreederShed from '../models/BreederShed.js';
import Department from '../models/Department.js';
import Employee from '../models/Employee.js';
import EmployeeFinancialProfile from '../models/EmployeeFinancialProfile.js';
import HatcheryIncubationBatch from '../models/HatcheryIncubationBatch.js';
import HatcheryMachine from '../models/HatcheryMachine.js';
import OperationalBatch from '../models/OperationalBatch.js';
import ServiceOrderRecord from '../models/ServiceOrderRecord.js';
import Transporter from '../models/Transporter.js';
import { successResponse, errorResponse } from '../utils/response.js';
import { escapeRegex } from '../utils/regex.js';
import { withCompanyBooksLock } from '../utils/keyedLock.js';
import { resolveReportBranchFilter } from '../services/branchFilterResolver.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
} from '../services/codeGeneratorService.js';

const COST_CENTRE_USES = [
  [Voucher, 'entries.costCentreAllocations.costCentre', 'vouchers'],
  [Budget, 'allocations.costCentre', 'budgets'],
  [Agent, 'costCentreId', 'agents'],
  [Transporter, 'costCentreId', 'transporters'],
  [Department, 'costCentreId', 'departments'],
  [Employee, 'costCentreId', 'employees'],
  [EmployeeFinancialProfile, 'costCentreId', 'employee financial profiles'],
  [ServiceOrderRecord, 'costCentreAllocations.costCentre', 'service orders'],
  [OperationalBatch, 'costCentre', 'batches'],
  [BreederFlock, 'costCentre', 'breeder flocks'],
  [BreederShed, 'costCentre', 'breeder sheds'],
  [HatcheryIncubationBatch, 'costCentre', 'hatchery batches'],
  [HatcheryMachine, 'costCentre', 'hatchery machines'],
];

async function findCostCentreUses(centreId) {
  const found = await Promise.all(COST_CENTRE_USES.map(([Model, path]) => Model.exists({ [path]: centreId })));
  return COST_CENTRE_USES.filter((_, idx) => found[idx]).map(([, , label]) => label);
}

function resolveCompanyId(req) {
  return (
    req.companyId ||
    req.params.companyId ||
    req.query.companyId ||
    req.body?.company ||
    req.body?.companyId ||
    req.headers['x-company-id']
  );
}

async function validateCompanyBranch(companyId, branchId) {
  if (!branchId) return null;
  if (!mongoose.Types.ObjectId.isValid(branchId)) {
    return { valid: false, message: 'Invalid branch ID format.' };
  }
  const branchDoc = await Branch.findOne({ _id: branchId, company: companyId }).select('_id').lean();
  if (!branchDoc) {
    return { valid: false, message: 'Selected branch does not exist for this company.' };
  }
  return { valid: true, branchId: branchDoc._id };
}

/**
 * Check if setting prospectiveParentId as parent of centreId would create a cycle
 */
async function wouldCreateCircularHierarchy(centreId, prospectiveParentId, companyId) {
  if (!prospectiveParentId) return false;
  if (centreId.toString() === prospectiveParentId.toString()) return true;

  let currentId = prospectiveParentId;
  const visited = new Set([centreId.toString()]);

  while (currentId) {
    if (visited.has(currentId.toString())) {
      return true; // Cycle detected
    }
    visited.add(currentId.toString());

    const parentQuery = companyId ? { _id: currentId, company: companyId } : { _id: currentId };
    const parentDoc = await CostCentre.findOne(parentQuery).select('parent');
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

    const { search, category, branch, branchId, status } = req.query;
    const filter = { company: companyId };

    if (category) {
      filter.category = category;
    }

    const effectiveBranch = branch || branchId;
    if (effectiveBranch && effectiveBranch !== 'all') {
      filter.branch = effectiveBranch;
    }

    if (status && ['active', 'inactive'].includes(status.toLowerCase())) {
      filter.status = status.toLowerCase();
    }

    const q = escapeRegex(search);
    if (q) {
      filter.$or = [
        { name: { $regex: q, $options: 'i' } },
        { code: { $regex: q, $options: 'i' } },
        { description: { $regex: q, $options: 'i' } },
      ];
    }

    const centres = await CostCentre.find(filter)
      .sort({ code: 1, name: 1 })
      .populate('category', 'name code status')
      .populate('branch', 'name code city')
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
    const [totalCentres, activeCentres, inactiveCentres, allocationAgg] = await Promise.all([
      CostCentre.countDocuments({ company: companyId }),
      CostCentre.countDocuments({ company: companyId, status: 'active' }),
      CostCentre.countDocuments({ company: companyId, status: 'inactive' }),
      Voucher.aggregate([
        {
          $match: {
            company: new mongoose.Types.ObjectId(companyId),
            status: 'posted',
            'entries.costCentreAllocations.0': { $exists: true },
          },
        },
        { $unwind: '$entries' },
        { $unwind: '$entries.costCentreAllocations' },
        {
          $group: {
            _id: null,
            totalAmount: {
              $sum: {
                $cond: [
                  { $eq: ['$entries.type', 'Cr'] },
                  { $multiply: ['$entries.costCentreAllocations.amount', -1] },
                  '$entries.costCentreAllocations.amount',
                ],
              },
            },
            count: { $sum: 1 },
          },
        },
      ]),
    ]);

    const totalAllocations = allocationAgg[0]?.count || 0;
    const totalAllocatedAmount = Math.round((allocationAgg[0]?.totalAmount || 0) * 100) / 100;

    return successResponse(res, {
      centres: enriched,
      stats: {
        total: totalCentres,
        active: activeCentres,
        inactive: inactiveCentres,
        totalAllocations,
        totalAllocatedAmount,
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
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }
    const centre = await CostCentre.findOne({ _id: id, company: companyId })
      .populate('category', 'name code status')
      .populate('branch', 'name code city')
      .populate('parent', 'name code status')
      .populate('createdBy', 'name email')
      .populate('updatedBy', 'name email');

    if (!centre) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    const childCount = await CostCentre.countDocuments({
      parent: centre._id,
      company: companyId,
    });
    const obj = centre.toObject();
    obj.childCount = childCount;

    return successResponse(res, { centre: obj });
  } catch (err) {
    next(err);
  }
}

/**
 * Get next auto-generated unit-wise cost centre code (e.g. JAM-CC-001 or CC-001)
 */
export async function getNextCostCentreCode(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }
    const branchId = req.query.branchId || req.query.branch || null;
    const result = await previewNextCode({
      companyId,
      branchId: branchId || null,
      ...MASTER_CODE_CONFIG.CostCentre,
      model: CostCentre,
    });
    return successResponse(res, { nextCode: result.code });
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

    const { name, code, autoGenerateCode, category, branch, branchId, parent, description, status } = req.body;

    if (!name || !name.trim()) {
      return errorResponse(res, 'Cost centre name is required.', 'VALIDATION_ERROR', 400);
    }

    if (!category) {
      return errorResponse(res, 'Cost category is required.', 'VALIDATION_ERROR', 400);
    }

    // Verify Cost Category exists and belongs to this company
    const categoryDoc = await CostCategory.findOne({ _id: category, company: companyId });
    if (!categoryDoc) {
      return errorResponse(res, 'Selected cost category does not exist for this company.', 'INVALID_CATEGORY', 400);
    }

    let resolvedBranchId = branch || branchId || null;
    if (resolvedBranchId) {
      const branchCheck = await validateCompanyBranch(companyId, resolvedBranchId);
      if (!branchCheck.valid) {
        return errorResponse(res, branchCheck.message, 'INVALID_BRANCH', 400);
      }
      resolvedBranchId = branchCheck.branchId;
    }
    const normalizedName = name.trim();
    const shouldAutoGenerate = Boolean(autoGenerateCode) || !code || !code.trim();

    // Check name uniqueness per category and unit/branch in same company (case-insensitive)
    const existingName = await CostCentre.findOne({
      company: companyId,
      category: categoryDoc._id,
      branch: resolvedBranchId || null,
      name: { $regex: `^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' },
    });
    if (existingName) {
      return errorResponse(
        res,
        `A cost centre named '${normalizedName}' already exists under the category '${categoryDoc.name}' for this unit.`,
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

    let centre;
    if (shouldAutoGenerate) {
      centre = await saveWithCodeRetry(
        async (assignedCode) => {
          const doc = new CostCentre({
            company: companyId,
            branch: resolvedBranchId || null,
            name: normalizedName,
            code: assignedCode,
            category: categoryDoc._id,
            parent: parentId,
            description: (description || '').trim(),
            status: status === 'inactive' ? 'inactive' : 'active',
            createdBy: req.user?._id || null,
            updatedBy: req.user?._id || null,
          });
          return doc.save();
        },
        () =>
          allocateNextCode({
            companyId,
            branchId: resolvedBranchId || null,
            ...MASTER_CODE_CONFIG.CostCentre,
            model: CostCentre,
          })
      );
    } else {
      const normalizedCode = code.trim().toUpperCase();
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

      centre = new CostCentre({
        company: companyId,
        branch: resolvedBranchId || null,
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
      await syncSequenceFloor({
        companyId,
        branchId: resolvedBranchId || null,
        ...MASTER_CODE_CONFIG.CostCentre,
        codeValue: normalizedCode,
      });
    }

    await AuditLog.create({
      action: 'COST_CENTRE_CREATED',
      targetId: centre._id,
      targetName: centre.name,
      company: companyId,
      performedBy: req.user?._id || null,
      details: { code: centre.code, category: categoryDoc.name, branch: resolvedBranchId, parent: parentId },
    });

    const populated = await CostCentre.findById(centre._id)
      .populate('category', 'name code')
      .populate('branch', 'name code')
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
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }
    const centre = await CostCentre.findOne({ _id: id, company: companyId });

    if (!centre) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    const { name, code, category, branch, branchId, parent, description, status } = req.body;

    // Code is permanently locked after creation
    assertCodeImmutable(centre.code, code, 'Cost Centre');

    if (branch !== undefined || branchId !== undefined) {
      const requestedBranch = branch || branchId || null;
      if (requestedBranch) {
        const branchCheck = await validateCompanyBranch(companyId, requestedBranch);
        if (!branchCheck.valid) {
          return errorResponse(res, branchCheck.message, 'INVALID_BRANCH', 400);
        }
        centre.branch = branchCheck.branchId;
      } else {
        centre.branch = null;
      }
    }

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

    // Name update validation
    if (name) {
      const normalizedName = name.trim();
      if (normalizedName.toLowerCase() !== centre.name.toLowerCase() || category) {
        const existingName = await CostCentre.findOne({
          company: centre.company,
          category: categoryId,
          branch: centre.branch || null,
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

        const isCircular = await wouldCreateCircularHierarchy(
          centre._id,
          parentDoc._id,
          centre.company
        );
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
      .populate('branch', 'name code')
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
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    const { status } = req.body;

    if (!['active', 'inactive'].includes(status)) {
      return errorResponse(res, "Status must be 'active' or 'inactive'.", 'VALIDATION_ERROR', 400);
    }

    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    const centre = await CostCentre.findOne({ _id: id, company: companyId });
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
    const companyId = resolveCompanyId(req);
    const { id } = req.params;
    if (!companyId || !mongoose.Types.ObjectId.isValid(id)) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }
    const centre = await CostCentre.findOne({ _id: id, company: companyId });

    if (!centre) {
      return errorResponse(res, 'Cost centre not found.', 'NOT_FOUND', 404);
    }

    // Dependency check: count child cost centres under this centre
    const children = await CostCentre.find({
      parent: centre._id,
      company: companyId,
    })
      .select('name code')
      .limit(5);
    const count = await CostCentre.countDocuments({
      parent: centre._id,
      company: companyId,
    });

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

    const uses = await withCompanyBooksLock(companyId, async () => {
      const found = await findCostCentreUses(centre._id);
      if (found.length === 0) await CostCentre.deleteOne({ _id: centre._id, company: companyId });
      return found;
    });
    if (uses.length > 0) {
      return errorResponse(
        res,
        `Cannot delete cost centre '${centre.name}' because it is used in ${uses.join(', ')}. Deactivate it instead.`,
        'COST_CENTRE_IN_USE',
        409,
        { usedIn: uses, canDeactivate: true }
      );
    }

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

/**
 * Detailed Cost Centre Allocation report for a company
 * Only includes actual POSTED vouchers (excludes Draft and Cancelled)
 */
export async function getCostAllocationsReport(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const {
      fromDate,
      toDate,
      categoryId,
      centreId,
      search = '',
    } = req.query;

    const branchFilterRes = await resolveReportBranchFilter(companyId, {
      ...req.query,
      _authReq: req,
    });
    if (branchFilterRes.isFiltered && branchFilterRes.branchIds.length === 0) {
      return successResponse(res, {
        allocations: [],
        summary: {
          totalAmount: 0,
          voucherCount: 0,
          allocationCount: 0,
          byCentre: [],
          byCategory: [],
        },
      });
    }

    const query = {
      company: companyId,
      status: 'posted',
      'entries.costCentreAllocations.0': { $exists: true },
      ...(branchFilterRes.isFiltered ? { branch: { $in: branchFilterRes.branchIds } } : {}),
    };

    if (fromDate || toDate) {
      query.date = {};
      if (fromDate) {
        const start = new Date(fromDate);
        start.setHours(0, 0, 0, 0);
        query.date.$gte = start;
      }
      if (toDate) {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        query.date.$lte = end;
      }
    }

    const vouchers = await Voucher.find(query)
      .populate('voucherType', 'name category code')
      .populate('entries.ledger', 'name code alias')
      .populate('entries.costCentreAllocations.costCategory', 'name code')
      .populate('entries.costCentreAllocations.costCentre', 'name code parent')
      .sort({ date: -1, voucherNumber: -1 });

    const searchLower = (search || '').trim().toLowerCase();
    const allocations = [];
    let grandTotalAmount = 0;

    vouchers.forEach((v) => {
      const vId = v._id.toString();
      const vNumber = v.voucherNumber || '';
      const vDate = v.date;
      const vTypeName = v.voucherType?.name || v.voucherType?.category || 'General';
      const vTypeCategory = v.voucherType?.category || '';

      (v.entries || []).forEach((e, eIdx) => {
        const ledgerName = e.ledger?.name || 'Unknown Ledger';
        const ledgerCode = e.ledger?.code || '';
        const entryAmount = e.amount || 0;
        const entryType = e.type;

        (e.costCentreAllocations || []).forEach((a, aIdx) => {
          const catId = a.costCategory?._id ? a.costCategory._id.toString() : (a.costCategory?.toString() || '');
          const catName = a.costCategory?.name || 'Unassigned';
          const catCode = a.costCategory?.code || '';

          const cId = a.costCentre?._id ? a.costCentre._id.toString() : (a.costCentre?.toString() || '');
          const cName = a.costCentre?.name || 'Unassigned';
          const cCode = a.costCentre?.code || '';

          const rowAmount = parseFloat(a.amount) || 0;
          // Credits (refunds, reversals) lower the cost
          const allocAmount = entryType === 'Cr' ? -rowAmount : rowAmount;
          const allocPct = a.percentage !== undefined && a.percentage !== null
            ? parseFloat(a.percentage)
            : (entryAmount > 0 ? Math.round((rowAmount / entryAmount) * 10000) / 100 : 0);
          const narration = a.narration || e.narration || v.narration || '';

          // Apply Category filter
          if (categoryId && catId !== categoryId.toString()) {
            return;
          }

          // Apply Centre filter
          if (centreId && cId !== centreId.toString()) {
            return;
          }

          // Apply Search filter
          if (searchLower) {
            const match =
              catName.toLowerCase().includes(searchLower) ||
              cName.toLowerCase().includes(searchLower) ||
              ledgerName.toLowerCase().includes(searchLower) ||
              vNumber.toLowerCase().includes(searchLower) ||
              vTypeName.toLowerCase().includes(searchLower) ||
              narration.toLowerCase().includes(searchLower);
            if (!match) return;
          }

          grandTotalAmount += allocAmount;

          allocations.push({
            id: a._id ? a._id.toString() : `${vId}_${eIdx}_${aIdx}`,
            voucherId: vId,
            voucherNumber: vNumber,
            voucherDate: vDate,
            voucherType: {
              _id: v.voucherType?._id,
              name: vTypeName,
              category: vTypeCategory,
            },
            voucherStatus: v.status,
            ledger: {
              _id: e.ledger?._id,
              name: ledgerName,
              code: ledgerCode,
            },
            entryType,
            entryAmount,
            costCategory: {
              _id: catId,
              name: catName,
              code: catCode,
            },
            costCentre: {
              _id: cId,
              name: cName,
              code: cCode,
            },
            allocatedAmount: allocAmount,
            allocationPercentage: allocPct,
            narration,
          });
        });
      });
    });

    // Compute summary breakdown by Centre & Category
    const centreMap = new Map();
    const categoryMap = new Map();
    const uniqueVoucherSet = new Set();

    allocations.forEach((item) => {
      uniqueVoucherSet.add(item.voucherId);

      // By Centre
      const cKey = item.costCentre._id || item.costCentre.name;
      if (!centreMap.has(cKey)) {
        centreMap.set(cKey, {
          centreId: item.costCentre._id,
          centreName: item.costCentre.name,
          categoryName: item.costCategory.name,
          totalAmount: 0,
          count: 0,
        });
      }
      const cObj = centreMap.get(cKey);
      cObj.totalAmount = Math.round((cObj.totalAmount + item.allocatedAmount) * 100) / 100;
      cObj.count += 1;

      // By Category
      const catKey = item.costCategory._id || item.costCategory.name;
      if (!categoryMap.has(catKey)) {
        categoryMap.set(catKey, {
          categoryId: item.costCategory._id,
          categoryName: item.costCategory.name,
          totalAmount: 0,
          count: 0,
        });
      }
      const catObj = categoryMap.get(catKey);
      catObj.totalAmount = Math.round((catObj.totalAmount + item.allocatedAmount) * 100) / 100;
      catObj.count += 1;
    });

    const summary = {
      totalAllocatedAmount: Math.round(grandTotalAmount * 100) / 100,
      totalAllocations: allocations.length,
      uniqueVouchersCount: uniqueVoucherSet.size,
      byCentre: Array.from(centreMap.values()),
      byCategory: Array.from(categoryMap.values()),
    };

    return successResponse(res, {
      allocations,
      summary,
    });
  } catch (err) {
    next(err);
  }
}

/**
 * Bidirectional Cost Centre Report:
 * 1. Person-Wise (Cost Centre -> Expense Heads -> Vouchers -> Total)
 * 2. Expense-Head-Wise (Expense Head -> Cost Centres -> Vouchers -> Total)
 */
export async function getBidirectionalCostReport(req, res, next) {
  try {
    const companyId = resolveCompanyId(req);
    if (!companyId) {
      return errorResponse(res, 'Company ID is required.', 'VALIDATION_ERROR', 400);
    }

    const {
      fromDate,
      toDate,
      categoryId,
      centreId,
      ledgerId,
      search = '',
    } = req.query;

    const branchFilterRes = await resolveReportBranchFilter(companyId, {
      ...req.query,
      _authReq: req,
    });
    if (branchFilterRes.isFiltered && branchFilterRes.branchIds.length === 0) {
      return successResponse(res, {
        byPerson: [],
        byHead: [],
        summary: { totalAmount: 0, voucherCount: 0, personCount: 0, headCount: 0 },
      });
    }

    const query = {
      company: companyId,
      status: 'posted',
      'entries.costCentreAllocations.0': { $exists: true },
      ...(branchFilterRes.isFiltered ? { branch: { $in: branchFilterRes.branchIds } } : {}),
    };

    if (fromDate || toDate) {
      query.date = {};
      if (fromDate) {
        const start = new Date(fromDate);
        start.setHours(0, 0, 0, 0);
        query.date.$gte = start;
      }
      if (toDate) {
        const end = new Date(toDate);
        end.setHours(23, 59, 59, 999);
        query.date.$lte = end;
      }
    }

    const vouchers = await Voucher.find(query)
      .populate('voucherType', 'name category code')
      .populate('branch', 'name code')
      .populate('entries.ledger', 'name code alias')
      .populate('entries.costCentreAllocations.costCategory', 'name code')
      .populate('entries.costCentreAllocations.costCentre', 'name code parent')
      .sort({ date: -1, voucherNumber: -1 })
      .lean();

    const searchLower = (search || '').trim().toLowerCase();

    const personMap = new Map();
    const headMap = new Map();

    let grandTotalAmount = 0;
    const uniqueVouchers = new Set();

    for (const v of vouchers) {
      const vId = v._id.toString();
      const vNumber = v.voucherNumber || '';
      const vDate = v.date;
      const vTypeName = v.voucherType?.name || 'Voucher';
      const branchName = v.branch?.name || '';

      for (const e of v.entries || []) {
        const ledId = (e.ledger?._id || e.ledger)?.toString() || '';
        const ledgerName = e.ledger?.name || 'Unknown Ledger';
        const ledgerCode = e.ledger?.code || '';

        // If filtering by specific ledger
        if (ledgerId && ledgerId !== 'all' && ledId !== ledgerId.toString()) {
          continue;
        }

        for (const a of e.costCentreAllocations || []) {
          const cId = (a.costCentre?._id || a.costCentre)?.toString() || '';
          const cName = a.costCentre?.name || 'Unassigned';
          const cCode = a.costCentre?.code || '';

          const catId = (a.costCategory?._id || a.costCategory)?.toString() || '';
          const catName = a.costCategory?.name || 'General';

          // Apply filters
          if (centreId && centreId !== 'all' && cId !== centreId.toString()) {
            continue;
          }
          if (categoryId && categoryId !== 'all' && catId !== categoryId.toString()) {
            continue;
          }

          const rowAmount = parseFloat(a.amount) || 0;
          if (rowAmount <= 0) continue;
          const allocAmt = e.type === 'Cr' ? -rowAmount : rowAmount;

          const narration = a.narration || e.narration || v.narration || '';

          if (searchLower) {
            const matches =
              cName.toLowerCase().includes(searchLower) ||
              cCode.toLowerCase().includes(searchLower) ||
              ledgerName.toLowerCase().includes(searchLower) ||
              vNumber.toLowerCase().includes(searchLower) ||
              narration.toLowerCase().includes(searchLower);
            if (!matches) continue;
          }

          uniqueVouchers.add(vId);
          grandTotalAmount += allocAmt;

          const voucherEntry = {
            voucherId: vId,
            voucherNumber: vNumber,
            date: vDate,
            voucherType: vTypeName,
            branchName,
            allocatedAmount: allocAmt,
            percentage: a.percentage || 0,
            narration,
          };

          // 1. Group Person-Wise (Centre -> Expense Head -> Vouchers)
          const pKey = cId || cName;
          if (!personMap.has(pKey)) {
            personMap.set(pKey, {
              centreId: cId,
              centreName: cName,
              centreCode: cCode,
              categoryName: catName,
              totalAmount: 0,
              expenseHeadsMap: new Map(),
            });
          }
          const pObj = personMap.get(pKey);
          pObj.totalAmount = Math.round((pObj.totalAmount + allocAmt) * 100) / 100;

          const hSubKey = ledId || ledgerName;
          if (!pObj.expenseHeadsMap.has(hSubKey)) {
            pObj.expenseHeadsMap.set(hSubKey, {
              ledgerId: ledId,
              ledgerName,
              ledgerCode,
              headTotalAmount: 0,
              vouchers: [],
            });
          }
          const hSubObj = pObj.expenseHeadsMap.get(hSubKey);
          hSubObj.headTotalAmount = Math.round((hSubObj.headTotalAmount + allocAmt) * 100) / 100;
          hSubObj.vouchers.push(voucherEntry);

          // 2. Group Expense-Head-Wise (Expense Head -> Centre -> Vouchers)
          const hKey = ledId || ledgerName;
          if (!headMap.has(hKey)) {
            headMap.set(hKey, {
              ledgerId: ledId,
              ledgerName,
              ledgerCode,
              totalAmount: 0,
              centresMap: new Map(),
            });
          }
          const hObj = headMap.get(hKey);
          hObj.totalAmount = Math.round((hObj.totalAmount + allocAmt) * 100) / 100;

          const cSubKey = cId || cName;
          if (!hObj.centresMap.has(cSubKey)) {
            hObj.centresMap.set(cSubKey, {
              centreId: cId,
              centreName: cName,
              centreCode: cCode,
              categoryName: catName,
              centreTotalAmount: 0,
              vouchers: [],
            });
          }
          const cSubObj = hObj.centresMap.get(cSubKey);
          cSubObj.centreTotalAmount = Math.round((cSubObj.centreTotalAmount + allocAmt) * 100) / 100;
          cSubObj.vouchers.push(voucherEntry);
        }
      }
    }

    const personWise = Array.from(personMap.values())
      .map((p) => ({
        centreId: p.centreId,
        centreName: p.centreName,
        centreCode: p.centreCode,
        categoryName: p.categoryName,
        totalAmount: p.totalAmount,
        expenseHeads: Array.from(p.expenseHeadsMap.values())
          .sort((a, b) => b.headTotalAmount - a.headTotalAmount),
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    const expenseHeadWise = Array.from(headMap.values())
      .map((h) => ({
        ledgerId: h.ledgerId,
        ledgerName: h.ledgerName,
        ledgerCode: h.ledgerCode,
        totalAmount: h.totalAmount,
        costCentres: Array.from(h.centresMap.values())
          .sort((a, b) => b.centreTotalAmount - a.centreTotalAmount),
      }))
      .sort((a, b) => b.totalAmount - a.totalAmount);

    const summary = {
      totalExpenditure: Math.round(grandTotalAmount * 100) / 100,
      activeCentresCount: personWise.length,
      activeExpenseHeadsCount: expenseHeadWise.length,
      vouchersCount: uniqueVouchers.size,
    };

    return successResponse(res, {
      summary,
      personWise,
      expenseHeadWise,
    });
  } catch (err) {
    next(err);
  }
}

