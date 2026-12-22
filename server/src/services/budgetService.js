import mongoose from 'mongoose';
import Budget from '../models/Budget.js';
import Company from '../models/Company.js';
import Ledger from '../models/Ledger.js';
import AccountingGroup from '../models/AccountingGroup.js';
import CostCategory from '../models/CostCategory.js';
import CostCentre from '../models/CostCentre.js';
import Voucher from '../models/Voucher.js';
import AccountBranchMapping from '../models/AccountBranchMapping.js';
import Branch from '../models/Branch.js';
import { resolveReportBranchFilter } from './branchFilterResolver.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
} from './codeGeneratorService.js';

export async function getNextBudgetCode(companyId) {
  const result = await previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.Budget,
    model: Budget,
  });
  return result.code;
}

/**
 * Generate period breakdowns (Monthly, Quarterly, Half-Yearly, Annually)
 */
export function generatePeriodBreakdowns(budgetPeriod, startDate, endDate, totalAmount = 0) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const breakdowns = [];

  if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) {
    return breakdowns;
  }

  if (budgetPeriod === 'Annually' || budgetPeriod === 'Custom') {
    breakdowns.push({
      periodIndex: 1,
      periodLabel: budgetPeriod === 'Annually' ? 'Annual' : 'Full Period',
      startDate: start,
      endDate: end,
      amount: Math.round(Number(totalAmount || 0) * 100) / 100,
    });
    return breakdowns;
  }

  if (budgetPeriod === 'Monthly') {
    const cur = new Date(start);
    let index = 1;
    const tempIntervals = [];

    while (cur <= end) {
      const pStart = new Date(cur.getFullYear(), cur.getMonth(), 1, 0, 0, 0, 0);
      const effectiveStart = pStart < start ? new Date(start) : pStart;

      const pEnd = new Date(cur.getFullYear(), cur.getMonth() + 1, 0, 23, 59, 59, 999);
      const effectiveEnd = pEnd > end ? new Date(end) : pEnd;

      const monthName = effectiveStart.toLocaleString('default', { month: 'short', year: 'numeric' });

      tempIntervals.push({
        periodIndex: index++,
        periodLabel: monthName,
        startDate: effectiveStart,
        endDate: effectiveEnd,
      });

      // Move to next month
      cur.setMonth(cur.getMonth() + 1);
      cur.setDate(1);
    }

    const n = tempIntervals.length || 1;
    const basePerPeriod = Math.floor((Number(totalAmount || 0) / n) * 100) / 100;
    let accumulated = 0;

    for (let i = 0; i < n; i++) {
      let pAmount = basePerPeriod;
      if (i === n - 1) {
        pAmount = Math.round((Number(totalAmount || 0) - accumulated) * 100) / 100;
      } else {
        accumulated += pAmount;
      }
      breakdowns.push({
        ...tempIntervals[i],
        amount: Math.max(0, pAmount),
      });
    }

    return breakdowns;
  }

  if (budgetPeriod === 'Quarterly') {
    const cur = new Date(start);
    let index = 1;
    const tempIntervals = [];

    while (cur <= end) {
      const qStart = new Date(cur);
      const qEnd = new Date(cur.getFullYear(), cur.getMonth() + 3, 0, 23, 59, 59, 999);
      const effectiveEnd = qEnd > end ? new Date(end) : qEnd;

      const qLabel = `Q${index} (${qStart.toLocaleString('default', { month: 'short' })} - ${effectiveEnd.toLocaleString('default', { month: 'short', year: 'numeric' })})`;

      tempIntervals.push({
        periodIndex: index++,
        periodLabel: qLabel,
        startDate: new Date(qStart),
        endDate: effectiveEnd,
      });

      cur.setMonth(cur.getMonth() + 3);
      cur.setDate(1);
    }

    const n = tempIntervals.length || 1;
    const basePerPeriod = Math.floor((Number(totalAmount || 0) / n) * 100) / 100;
    let accumulated = 0;

    for (let i = 0; i < n; i++) {
      let pAmount = basePerPeriod;
      if (i === n - 1) {
        pAmount = Math.round((Number(totalAmount || 0) - accumulated) * 100) / 100;
      } else {
        accumulated += pAmount;
      }
      breakdowns.push({
        ...tempIntervals[i],
        amount: Math.max(0, pAmount),
      });
    }

    return breakdowns;
  }

  if (budgetPeriod === 'Half-Yearly') {
    const cur = new Date(start);
    let index = 1;
    const tempIntervals = [];

    while (cur <= end) {
      const hStart = new Date(cur);
      const hEnd = new Date(cur.getFullYear(), cur.getMonth() + 6, 0, 23, 59, 59, 999);
      const effectiveEnd = hEnd > end ? new Date(end) : hEnd;

      const hLabel = `H${index} (${hStart.toLocaleString('default', { month: 'short' })} - ${effectiveEnd.toLocaleString('default', { month: 'short', year: 'numeric' })})`;

      tempIntervals.push({
        periodIndex: index++,
        periodLabel: hLabel,
        startDate: new Date(hStart),
        endDate: effectiveEnd,
      });

      cur.setMonth(cur.getMonth() + 6);
      cur.setDate(1);
    }

    const n = tempIntervals.length || 1;
    const basePerPeriod = Math.floor((Number(totalAmount || 0) / n) * 100) / 100;
    let accumulated = 0;

    for (let i = 0; i < n; i++) {
      let pAmount = basePerPeriod;
      if (i === n - 1) {
        pAmount = Math.round((Number(totalAmount || 0) - accumulated) * 100) / 100;
      } else {
        accumulated += pAmount;
      }
      breakdowns.push({
        ...tempIntervals[i],
        amount: Math.max(0, pAmount),
      });
    }

    return breakdowns;
  }

  return breakdowns;
}

/**
 * Validate and process budget allocation rows
 */
export async function validateAndProcessAllocations(companyId, allocations, budgetPeriod, startDate, endDate) {
  if (!Array.isArray(allocations)) {
    return [];
  }

  const processed = [];
  const seen = new Set();

  for (let idx = 0; idx < allocations.length; idx++) {
    const row = allocations[idx];
    const { allocationType, amount, notes = '', periodBreakdown } = row;

    if (!['group', 'ledger', 'cost_category', 'cost_centre'].includes(allocationType)) {
      const err = new Error(`Row ${idx + 1}: Invalid allocation type "${allocationType}".`);
      err.code = 'INVALID_ALLOCATION_TYPE';
      err.statusCode = 400;
      throw err;
    }

    const numAmount = Number(amount);
    if (isNaN(numAmount) || numAmount < 0) {
      const err = new Error(`Row ${idx + 1}: Allocation amount must be zero or a positive number.`);
      err.code = 'INVALID_AMOUNT';
      err.statusCode = 400;
      throw err;
    }

    let targetId = null;
    let group = null;
    let ledger = null;
    let costCategory = null;
    let costCentre = null;

    if (allocationType === 'group') {
      targetId = row.group?._id || row.group;
      if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
        const err = new Error(`Row ${idx + 1}: Accounting Group reference is required for Group-wise allocation.`);
        err.code = 'TARGET_REQUIRED';
        err.statusCode = 400;
        throw err;
      }
      const existingGroup = await AccountingGroup.findOne({ _id: targetId, company: companyId });
      if (!existingGroup) {
        const err = new Error(`Row ${idx + 1}: Accounting Group not found in this company.`);
        err.code = 'TARGET_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      group = targetId;
    } else if (allocationType === 'ledger') {
      targetId = row.ledger?._id || row.ledger;
      if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
        const err = new Error(`Row ${idx + 1}: Ledger reference is required for Ledger-wise allocation.`);
        err.code = 'TARGET_REQUIRED';
        err.statusCode = 400;
        throw err;
      }
      const existingLedger = await Ledger.findOne({ _id: targetId, company: companyId });
      if (!existingLedger) {
        const err = new Error(`Row ${idx + 1}: Ledger not found in this company.`);
        err.code = 'TARGET_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      ledger = targetId;
    } else if (allocationType === 'cost_category') {
      targetId = row.costCategory?._id || row.costCategory;
      if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
        const err = new Error(`Row ${idx + 1}: Cost Category reference is required for Cost Category-wise allocation.`);
        err.code = 'TARGET_REQUIRED';
        err.statusCode = 400;
        throw err;
      }
      const existingCat = await CostCategory.findOne({ _id: targetId, company: companyId });
      if (!existingCat) {
        const err = new Error(`Row ${idx + 1}: Cost Category not found in this company.`);
        err.code = 'TARGET_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      costCategory = targetId;
    } else if (allocationType === 'cost_centre') {
      targetId = row.costCentre?._id || row.costCentre;
      if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
        const err = new Error(`Row ${idx + 1}: Cost Centre reference is required for Cost Centre-wise allocation.`);
        err.code = 'TARGET_REQUIRED';
        err.statusCode = 400;
        throw err;
      }
      const existingCentre = await CostCentre.findOne({ _id: targetId, company: companyId });
      if (!existingCentre) {
        const err = new Error(`Row ${idx + 1}: Cost Centre not found in this company.`);
        err.code = 'TARGET_NOT_FOUND';
        err.statusCode = 404;
        throw err;
      }
      costCentre = targetId;
    }

    const duplicateKey = `${allocationType}:${targetId.toString()}`;
    if (seen.has(duplicateKey)) {
      const err = new Error(`Row ${idx + 1}: Duplicate allocation target for "${allocationType}". Each entity can only be allocated once per budget.`);
      err.code = 'DUPLICATE_ALLOCATION';
      err.statusCode = 400;
      throw err;
    }
    seen.add(duplicateKey);

    // Build period breakdown
    let finalBreakdowns = [];
    if (Array.isArray(periodBreakdown) && periodBreakdown.length > 0) {
      finalBreakdowns = periodBreakdown.map((pb, pIdx) => ({
        periodIndex: pb.periodIndex || pIdx + 1,
        periodLabel: (pb.periodLabel || `Period ${pIdx + 1}`).trim(),
        startDate: new Date(pb.startDate),
        endDate: new Date(pb.endDate),
        amount: Math.round((Number(pb.amount) || 0) * 100) / 100,
      }));
    } else {
      finalBreakdowns = generatePeriodBreakdowns(budgetPeriod, startDate, endDate, numAmount);
    }

    processed.push({
      allocationType,
      group,
      ledger,
      costCategory,
      costCentre,
      amount: Math.round(numAmount * 100) / 100,
      periodBreakdown: finalBreakdowns,
      notes: notes.trim(),
    });
  }

  return processed;
}

/**
 * Create a new Budget
 */
export async function createBudget(companyId, data, userId = null) {
  const {
    name,
    code = '',
    financialYear,
    startDate,
    endDate,
    budgetPeriod = 'Annually',
    budgetType = 'Primary',
    description = '',
    status = 'active',
    allocations = [],
  } = data;

  if (!mongoose.Types.ObjectId.isValid(companyId)) {
    const err = new Error('Invalid company ID.');
    err.code = 'INVALID_COMPANY_ID';
    err.statusCode = 400;
    throw err;
  }

  const company = await Company.findById(companyId);
  if (!company) {
    const err = new Error('Company not found.');
    err.code = 'COMPANY_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  if (!name || !name.trim()) {
    const err = new Error('Budget name is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  if (!financialYear || !financialYear.trim()) {
    const err = new Error('Financial year is required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  if (!startDate || !endDate) {
    const err = new Error('Start date and end date are required.');
    err.code = 'VALIDATION_ERROR';
    err.statusCode = 400;
    throw err;
  }

  const sDate = new Date(startDate);
  const eDate = new Date(endDate);
  if (isNaN(sDate.getTime()) || isNaN(eDate.getTime()) || eDate < sDate) {
    const err = new Error('End date must be greater than or equal to start date.');
    err.code = 'INVALID_DATE_RANGE';
    err.statusCode = 400;
    throw err;
  }

  // Check unique name per company
  const existingName = await Budget.findOne({
    company: companyId,
    name: name.trim(),
  }).collation({ locale: 'en', strength: 2 });

  if (existingName) {
    const err = new Error(`A budget named "${name.trim()}" already exists for this company.`);
    err.code = 'DUPLICATE_BUDGET_NAME';
    err.statusCode = 409;
    throw err;
  }

  // Auto-generate code when requested or omitted; otherwise validate explicit code
  const shouldAutoGenerate = Boolean(data.autoGenerateCode) || !code || !code.trim();
  let finalCode;
  if (shouldAutoGenerate) {
    const allocated = await allocateNextCode({
      companyId,
      branchId: null,
      ...MASTER_CODE_CONFIG.Budget,
      model: Budget,
    });
    finalCode = allocated.code;
  } else {
    finalCode = code.trim().toUpperCase();
    const existingCode = await Budget.findOne({
      company: companyId,
      code: finalCode,
    }).collation({ locale: 'en', strength: 2 });

    if (existingCode) {
      const err = new Error(`A budget with code "${finalCode}" already exists for this company.`);
      err.code = 'DUPLICATE_BUDGET_CODE';
      err.statusCode = 409;
      throw err;
    }
    await syncSequenceFloor({
      companyId,
      ...MASTER_CODE_CONFIG.Budget,
      codeValue: finalCode,
    });
  }

  const processedAllocations = await validateAndProcessAllocations(
    companyId,
    allocations,
    budgetPeriod,
    sDate,
    eDate
  );

  const budget = new Budget({
    company: companyId,
    name: name.trim(),
    code: finalCode,
    financialYear: financialYear.trim(),
    startDate: sDate,
    endDate: eDate,
    budgetPeriod,
    budgetType,
    description: description.trim(),
    status,
    allocations: processedAllocations,
    createdBy: userId,
    updatedBy: userId,
  });

  await budget.save();

  return await Budget.findById(budget._id)
    .populate('allocations.group', 'name code nature parent')
    .populate('allocations.ledger', 'name code alias group')
    .populate('allocations.costCategory', 'name code')
    .populate('allocations.costCentre', 'name code parent category')
    .populate('createdBy', 'name email');
}

/**
 * List Budgets with filters and summary
 */
export async function getBudgets(companyId, query = {}) {
  const {
    search,
    status,
    financialYear,
    budgetPeriod,
    budgetType,
    page = 1,
    limit = 50,
  } = query;

  const filter = { company: new mongoose.Types.ObjectId(companyId) };

  if (status && status !== 'all') {
    filter.status = status;
  }

  if (financialYear && financialYear !== 'all') {
    const cleanFY = financialYear.trim();
    const stripped = cleanFY.replace(/^FY\s*/i, '');
    const match = stripped.match(/^(\d{4})[-–](\d{2,4})$/);
    if (match) {
      const startYear = match[1];
      const endYearShort = match[2].slice(-2);
      const endYearFull = (parseInt(startYear, 10) + 1).toString();
      filter.financialYear = {
        $in: [
          cleanFY,
          stripped,
          `${startYear}-${endYearShort}`,
          `${startYear}-${endYearFull}`,
          `${startYear}–${endYearShort}`,
          `${startYear}–${endYearFull}`,
          `FY ${startYear}-${endYearShort}`,
          `FY ${startYear}-${endYearFull}`,
          `FY ${startYear}–${endYearShort}`,
          `FY ${startYear}–${endYearFull}`,
        ],
      };
    } else {
      filter.financialYear = cleanFY;
    }
  }

  if (budgetPeriod && budgetPeriod !== 'all') {
    filter.budgetPeriod = budgetPeriod;
  }

  if (budgetType && budgetType !== 'all') {
    filter.budgetType = budgetType;
  }

  if (search && search.trim()) {
    const regex = new RegExp(search.trim(), 'i');
    filter.$or = [{ name: regex }, { code: regex }, { description: regex }];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.max(1, Math.min(200, parseInt(limit, 10) || 50));
  const skip = (pageNum - 1) * limitNum;

  const [budgets, totalCount] = await Promise.all([
    Budget.find(filter)
      .populate('allocations.group', 'name code nature')
      .populate('allocations.ledger', 'name code')
      .populate('allocations.costCategory', 'name code')
      .populate('allocations.costCentre', 'name code')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limitNum)
      .lean(),
    Budget.countDocuments(filter),
  ]);

  // Compute aggregated stats
  const statsAgg = await Budget.aggregate([
    { $match: { company: new mongoose.Types.ObjectId(companyId) } },
    {
      $group: {
        _id: null,
        totalBudgets: { $sum: 1 },
        activeBudgets: { $sum: { $cond: [{ $eq: ['$status', 'active'] }, 1, 0] } },
        inactiveBudgets: { $sum: { $cond: [{ $eq: ['$status', 'inactive'] }, 1, 0] } },
        totalAllocatedAmount: { $sum: '$totalBudgetAmount' },
      },
    },
  ]);

  const summary = statsAgg[0] || {
    totalBudgets: 0,
    activeBudgets: 0,
    inactiveBudgets: 0,
    totalAllocatedAmount: 0,
  };

  return {
    budgets,
    pagination: {
      total: totalCount,
      page: pageNum,
      limit: limitNum,
      pages: Math.ceil(totalCount / limitNum),
    },
    summary,
  };
}

/**
 * Get Budget by ID
 */
export async function getBudgetById(companyId, budgetId) {
  if (!mongoose.Types.ObjectId.isValid(budgetId)) {
    const err = new Error('Invalid budget ID.');
    err.code = 'INVALID_BUDGET_ID';
    err.statusCode = 400;
    throw err;
  }

  const budget = await Budget.findOne({
    _id: budgetId,
    company: companyId,
  })
    .populate('allocations.group', 'name code nature affectsGrossProfit parent')
    .populate('allocations.ledger', 'name code alias group')
    .populate('allocations.costCategory', 'name code status')
    .populate('allocations.costCentre', 'name code status category parent')
    .populate('createdBy', 'name email')
    .populate('updatedBy', 'name email');

  if (!budget) {
    const err = new Error('Budget not found.');
    err.code = 'BUDGET_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  return budget;
}

/**
 * Update Budget
 */
export async function updateBudget(companyId, budgetId, data, userId = null) {
  const budget = await Budget.findOne({ _id: budgetId, company: companyId });
  if (!budget) {
    const err = new Error('Budget not found.');
    err.code = 'BUDGET_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  const {
    name,
    code,
    financialYear,
    startDate,
    endDate,
    budgetPeriod,
    budgetType,
    description,
    status,
    allocations,
  } = data;

  if (name !== undefined) {
    const trimmedName = name.trim();
    if (!trimmedName) {
      const err = new Error('Budget name cannot be empty.');
      err.code = 'VALIDATION_ERROR';
      err.statusCode = 400;
      throw err;
    }
    const duplicate = await Budget.findOne({
      company: companyId,
      name: trimmedName,
      _id: { $ne: budgetId },
    }).collation({ locale: 'en', strength: 2 });

    if (duplicate) {
      const err = new Error(`A budget named "${trimmedName}" already exists for this company.`);
      err.code = 'DUPLICATE_BUDGET_NAME';
      err.statusCode = 409;
      throw err;
    }
    budget.name = trimmedName;
  }

  if (code !== undefined) {
    if (budget.code) {
      assertCodeImmutable(budget.code, code, 'Budget');
    } else {
      const trimmedCode = (code || '').trim().toUpperCase();
      if (trimmedCode) {
        const duplicateCode = await Budget.findOne({
          company: companyId,
          code: trimmedCode,
          _id: { $ne: budgetId },
        }).collation({ locale: 'en', strength: 2 });

        if (duplicateCode) {
          const err = new Error(`A budget with code "${trimmedCode}" already exists for this company.`);
          err.code = 'DUPLICATE_BUDGET_CODE';
          err.statusCode = 409;
          throw err;
        }
        budget.code = trimmedCode;
      }
    }
  }

  if (financialYear !== undefined) {
    budget.financialYear = financialYear.trim();
  }

  const newStartDate = startDate ? new Date(startDate) : budget.startDate;
  const newEndDate = endDate ? new Date(endDate) : budget.endDate;

  if (newEndDate < newStartDate) {
    const err = new Error('End date must be greater than or equal to start date.');
    err.code = 'INVALID_DATE_RANGE';
    err.statusCode = 400;
    throw err;
  }

  budget.startDate = newStartDate;
  budget.endDate = newEndDate;

  if (budgetPeriod !== undefined) {
    budget.budgetPeriod = budgetPeriod;
  }

  if (budgetType !== undefined) {
    budget.budgetType = budgetType;
  }

  if (description !== undefined) {
    budget.description = description.trim();
  }

  if (status !== undefined) {
    budget.status = status;
  }

  if (allocations !== undefined) {
    const processedAllocations = await validateAndProcessAllocations(
      companyId,
      allocations,
      budget.budgetPeriod,
      budget.startDate,
      budget.endDate
    );
    budget.allocations = processedAllocations;
  }

  budget.updatedBy = userId;
  await budget.save();

  return await Budget.findById(budget._id)
    .populate('allocations.group', 'name code nature parent')
    .populate('allocations.ledger', 'name code alias group')
    .populate('allocations.costCategory', 'name code')
    .populate('allocations.costCentre', 'name code parent category')
    .populate('updatedBy', 'name email');
}

/**
 * Toggle Budget status between active and inactive
 */
export async function toggleBudgetStatus(companyId, budgetId, userId = null) {
  const budget = await Budget.findOne({ _id: budgetId, company: companyId });
  if (!budget) {
    const err = new Error('Budget not found.');
    err.code = 'BUDGET_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  budget.status = budget.status === 'active' ? 'inactive' : 'active';
  budget.updatedBy = userId;
  await budget.save();

  return budget;
}

/**
 * Safe delete budget
 */
export async function deleteBudget(companyId, budgetId) {
  const budget = await Budget.findOne({ _id: budgetId, company: companyId });
  if (!budget) {
    const err = new Error('Budget not found.');
    err.code = 'BUDGET_NOT_FOUND';
    err.statusCode = 404;
    throw err;
  }

  // Deletion Safety Rule: Active budgets cannot be deleted directly to avoid accidental loss of active controls
  if (budget.status === 'active') {
    const err = new Error(
      `Cannot delete active budget "${budget.name}". Please deactivate the budget first to verify that no active operations rely on it.`
    );
    err.code = 'CANNOT_DELETE_ACTIVE_BUDGET';
    err.statusCode = 400;
    throw err;
  }

  await Budget.deleteOne({ _id: budget._id });
  return { success: true, message: `Budget "${budget.name}" has been safely deleted.` };
}

/**
 * Helper to get all descendant group IDs for an AccountingGroup
 */
export async function getAllDescendantGroupIds(companyId, rootGroupId) {
  const allGroups = await AccountingGroup.find({ company: companyId }).select('_id parent').lean();
  const childrenMap = new Map();

  for (const g of allGroups) {
    const pId = g.parent ? g.parent.toString() : 'root';
    if (!childrenMap.has(pId)) {
      childrenMap.set(pId, []);
    }
    childrenMap.get(pId).push(g._id.toString());
  }

  const resultIds = [rootGroupId.toString()];
  const queue = [rootGroupId.toString()];

  while (queue.length > 0) {
    const current = queue.shift();
    const children = childrenMap.get(current) || [];
    for (const childId of children) {
      if (!resultIds.includes(childId)) {
        resultIds.push(childId);
        queue.push(childId);
      }
    }
  }

  return resultIds.map((id) => new mongoose.Types.ObjectId(id));
}

/**
 * Calculate actual transaction amount from POSTED vouchers for a given allocation target
 */
export async function calculateActualAmount(companyId, allocation, startDate, endDate, branchFilterRes = null) {
  const { allocationType, group, ledger, costCategory, costCentre } = allocation;
  const companyObjectId = new mongoose.Types.ObjectId(companyId);

  if (branchFilterRes?.isFiltered && (!Array.isArray(branchFilterRes.branchIds) || branchFilterRes.branchIds.length === 0)) {
    return 0;
  }

  const voucherMatch = {
    company: companyObjectId,
    status: 'posted',
    date: { $gte: new Date(startDate), $lte: new Date(endDate) },
    ...(branchFilterRes?.isFiltered ? { branch: { $in: branchFilterRes.branchIds } } : {}),
  };

  // 1. Ledger-wise
  if (allocationType === 'ledger' && ledger) {
    const ledgerId = ledger._id || ledger;
    const ledgerDoc = await Ledger.findOne({ _id: ledgerId, company: companyObjectId }).populate('group', 'nature');
    const nature = ledgerDoc?.group?.nature || 'Expenses';

    const agg = await Voucher.aggregate([
      {
        $match: {
          ...voucherMatch,
          'entries.ledger': new mongoose.Types.ObjectId(ledgerId),
        },
      },
      { $unwind: '$entries' },
      {
        $match: {
          'entries.ledger': new mongoose.Types.ObjectId(ledgerId),
        },
      },
      {
        $group: {
          _id: null,
          totalDebit: {
            $sum: { $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', 0] },
          },
          totalCredit: {
            $sum: { $cond: [{ $eq: ['$entries.type', 'Cr'] }, '$entries.amount', 0] },
          },
        },
      },
    ]);

    const res = agg[0] || { totalDebit: 0, totalCredit: 0 };
    let actual = 0;
    if (nature === 'Income' || nature === 'Liabilities') {
      actual = res.totalCredit - res.totalDebit;
    } else {
      actual = res.totalDebit - res.totalCredit;
    }

    return Math.round(actual * 100) / 100;
  }

  // 2. Group-wise
  if (allocationType === 'group' && group) {
    const groupId = group._id || group;
    const groupDoc = await AccountingGroup.findOne({ _id: groupId, company: companyObjectId }).select('nature');
    const nature = groupDoc?.nature || 'Expenses';

    const descendantGroupIds = await getAllDescendantGroupIds(companyId, groupId);
    const ledgers = await Ledger.find({
      company: companyObjectId,
      group: { $in: descendantGroupIds },
    }).select('_id').lean();

    if (ledgers.length === 0) {
      return 0;
    }

    const ledgerIds = ledgers.map((l) => l._id);

    const agg = await Voucher.aggregate([
      {
        $match: {
          ...voucherMatch,
          'entries.ledger': { $in: ledgerIds },
        },
      },
      { $unwind: '$entries' },
      {
        $match: {
          'entries.ledger': { $in: ledgerIds },
        },
      },
      {
        $group: {
          _id: null,
          totalDebit: {
            $sum: { $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', 0] },
          },
          totalCredit: {
            $sum: { $cond: [{ $eq: ['$entries.type', 'Cr'] }, '$entries.amount', 0] },
          },
        },
      },
    ]);

    const res = agg[0] || { totalDebit: 0, totalCredit: 0 };
    let actual = 0;
    if (nature === 'Income' || nature === 'Liabilities') {
      actual = res.totalCredit - res.totalDebit;
    } else {
      actual = res.totalDebit - res.totalCredit;
    }

    return Math.round(actual * 100) / 100;
  }

  // 3. Cost Centre-wise
  if (allocationType === 'cost_centre' && costCentre) {
    const centreId = costCentre._id || costCentre;

    const agg = await Voucher.aggregate([
      {
        $match: {
          ...voucherMatch,
          'entries.costCentreAllocations.costCentre': new mongoose.Types.ObjectId(centreId),
        },
      },
      { $unwind: '$entries' },
      { $unwind: '$entries.costCentreAllocations' },
      {
        $match: {
          'entries.costCentreAllocations.costCentre': new mongoose.Types.ObjectId(centreId),
        },
      },
      {
        $group: {
          _id: null,
          totalDebit: {
            $sum: {
              $cond: [
                { $eq: ['$entries.type', 'Dr'] },
                '$entries.costCentreAllocations.amount',
                0,
              ],
            },
          },
          totalCredit: {
            $sum: {
              $cond: [
                { $eq: ['$entries.type', 'Cr'] },
                '$entries.costCentreAllocations.amount',
                0,
              ],
            },
          },
        },
      },
    ]);

    const res = agg[0] || { totalDebit: 0, totalCredit: 0 };
    const actual = res.totalDebit - res.totalCredit;
    return Math.round(actual * 100) / 100;
  }

  // 4. Cost Category-wise
  if (allocationType === 'cost_category' && costCategory) {
    const catId = costCategory._id || costCategory;

    const agg = await Voucher.aggregate([
      {
        $match: {
          ...voucherMatch,
          'entries.costCentreAllocations.costCategory': new mongoose.Types.ObjectId(catId),
        },
      },
      { $unwind: '$entries' },
      { $unwind: '$entries.costCentreAllocations' },
      {
        $match: {
          'entries.costCentreAllocations.costCategory': new mongoose.Types.ObjectId(catId),
        },
      },
      {
        $group: {
          _id: null,
          totalDebit: {
            $sum: {
              $cond: [
                { $eq: ['$entries.type', 'Dr'] },
                '$entries.costCentreAllocations.amount',
                0,
              ],
            },
          },
          totalCredit: {
            $sum: {
              $cond: [
                { $eq: ['$entries.type', 'Cr'] },
                '$entries.costCentreAllocations.amount',
                0,
              ],
            },
          },
        },
      },
    ]);

    const res = agg[0] || { totalDebit: 0, totalCredit: 0 };
    const actual = res.totalDebit - res.totalCredit;
    return Math.round(actual * 100) / 100;
  }

  return 0;
}

/**
 * Generate Comprehensive Budget vs Actual Report
 */
export async function getBudgetVsActualReport(companyId, query = {}) {
  const {
    budgetId,
    financialYear,
    fromDate,
    toDate,
    allocationType,
    status: statusFilter,
    search,
  } = query;

  const branchFilterRes = await resolveReportBranchFilter(companyId, query);

  const budgetFilter = { company: new mongoose.Types.ObjectId(companyId) };

  if (budgetId && budgetId !== 'all') {
    if (!mongoose.Types.ObjectId.isValid(budgetId)) {
      const err = new Error('Invalid budget ID.');
      err.code = 'INVALID_BUDGET_ID';
      err.statusCode = 400;
      throw err;
    }
    budgetFilter._id = new mongoose.Types.ObjectId(budgetId);
  } else {
    // If no specific budget requested, by default consider active budgets
    budgetFilter.status = 'active';
  }

  if (financialYear && financialYear !== 'all') {
    const cleanFY = financialYear.trim();
    const stripped = cleanFY.replace(/^FY\s*/i, '');
    const match = stripped.match(/^(\d{4})[-–](\d{2,4})$/);
    if (match) {
      const startYear = match[1];
      const endYearShort = match[2].slice(-2);
      const endYearFull = (parseInt(startYear, 10) + 1).toString();
      budgetFilter.financialYear = {
        $in: [
          cleanFY,
          stripped,
          `${startYear}-${endYearShort}`,
          `${startYear}-${endYearFull}`,
          `${startYear}–${endYearShort}`,
          `${startYear}–${endYearFull}`,
          `FY ${startYear}-${endYearShort}`,
          `FY ${startYear}-${endYearFull}`,
          `FY ${startYear}–${endYearShort}`,
          `FY ${startYear}–${endYearFull}`,
        ],
      };
    } else {
      budgetFilter.financialYear = cleanFY;
    }
  }

  const budgets = await Budget.find(budgetFilter)
    .populate('allocations.group', 'name code nature parent')
    .populate('allocations.ledger', 'name code alias group')
    .populate('allocations.costCategory', 'name code')
    .populate('allocations.costCentre', 'name code parent category')
    .sort({ startDate: 1, name: 1 })
    .lean();

  const reportItems = [];

  let grandTotalBudget = 0;
  let grandTotalActual = 0;
  let grandTotalRemaining = 0;
  let grandTotalOverBudget = 0;

  for (const b of budgets) {
    const bStart = fromDate ? new Date(fromDate) : b.startDate;
    const bEnd = toDate ? new Date(toDate) : b.endDate;

    for (const alloc of b.allocations || []) {
      if (allocationType && allocationType !== 'all' && alloc.allocationType !== allocationType) {
        continue;
      }

      // Determine entity display details
      let entityName = '';
      let entityCode = '';
      let entityNature = '';
      let entityDetails = '';

      if (alloc.allocationType === 'group' && alloc.group) {
        entityName = alloc.group.name;
        entityCode = alloc.group.code || '';
        entityNature = alloc.group.nature || 'Expenses';
        entityDetails = 'Accounting Group';
      } else if (alloc.allocationType === 'ledger' && alloc.ledger) {
        entityName = alloc.ledger.name;
        entityCode = alloc.ledger.code || '';
        entityNature = alloc.ledger.group?.nature || 'Expenses';
        entityDetails = 'General Ledger';
      } else if (alloc.allocationType === 'cost_centre' && alloc.costCentre) {
        entityName = alloc.costCentre.name;
        entityCode = alloc.costCentre.code || '';
        entityDetails = 'Cost Centre';
      } else if (alloc.allocationType === 'cost_category' && alloc.costCategory) {
        entityName = alloc.costCategory.name;
        entityCode = alloc.costCategory.code || '';
        entityDetails = 'Cost Category';
      } else {
        continue;
      }

      if (search && search.trim()) {
        const s = search.trim().toLowerCase();
        const matches =
          entityName.toLowerCase().includes(s) ||
          entityCode.toLowerCase().includes(s) ||
          b.name.toLowerCase().includes(s);
        if (!matches) continue;
      }

      // Calculate budget amount for date range
      let budgetAmount = alloc.amount;
      // If a sub-period or custom date range is selected, adjust budgetAmount accordingly
      if ((fromDate || toDate) && alloc.periodBreakdown && alloc.periodBreakdown.length > 0) {
        const matchingPeriods = alloc.periodBreakdown.filter((pb) => {
          const pbS = new Date(pb.startDate);
          const pbE = new Date(pb.endDate);
          return pbS <= bEnd && pbE >= bStart;
        });
        if (matchingPeriods.length > 0 && matchingPeriods.length < alloc.periodBreakdown.length) {
          budgetAmount = matchingPeriods.reduce((sum, p) => sum + (p.amount || 0), 0);
        }
      }

      budgetAmount = Math.round(budgetAmount * 100) / 100;

      // Calculate actual from posted vouchers (respecting authorized branch scope)
      const actualAmount = await calculateActualAmount(companyId, alloc, bStart, bEnd, branchFilterRes);

      const variance = Math.round((budgetAmount - actualAmount) * 100) / 100;
      const remainingAmount = Math.max(0, variance);
      const overBudgetAmount = Math.max(0, Math.round((actualAmount - budgetAmount) * 100) / 100);

      let utilizationPercentage = 0;
      if (budgetAmount > 0) {
        utilizationPercentage = Math.round(((actualAmount / budgetAmount) * 100) * 100) / 100;
      } else if (actualAmount > 0) {
        utilizationPercentage = 100;
      }

      let rowStatus = 'Under Budget';
      if (actualAmount > budgetAmount) {
        rowStatus = 'Over Budget';
      } else if (budgetAmount > 0 && Math.abs(budgetAmount - actualAmount) < 0.01) {
        rowStatus = 'Fully Utilized';
      }

      // Filter by status if specified
      if (statusFilter && statusFilter !== 'all') {
        const normalizedStatus = statusFilter.toLowerCase().replace(/[\s_-]+/g, '');
        const normalizedRow = rowStatus.toLowerCase().replace(/[\s_-]+/g, '');
        if (normalizedStatus !== normalizedRow) {
          continue;
        }
      }

      grandTotalBudget += budgetAmount;
      grandTotalActual += actualAmount;
      grandTotalRemaining += remainingAmount;
      grandTotalOverBudget += overBudgetAmount;

      reportItems.push({
        budgetId: b._id,
        budgetName: b.name,
        budgetCode: b.code,
        financialYear: b.financialYear,
        budgetPeriod: b.budgetPeriod,
        startDate: b.startDate,
        endDate: b.endDate,
        allocationId: alloc._id,
        allocationType: alloc.allocationType,
        targetId: alloc.group?._id || alloc.ledger?._id || alloc.costCategory?._id || alloc.costCentre?._id,
        entityName,
        entityCode,
        entityNature,
        entityDetails,
        budgetAmount,
        actualAmount,
        variance,
        remainingAmount,
        overBudgetAmount,
        utilizationPercentage,
        status: rowStatus,
        notes: alloc.notes || '',
        periodBreakdown: alloc.periodBreakdown || [],
      });
    }
  }

  const overallUtilizationPercentage =
    grandTotalBudget > 0
      ? Math.round(((grandTotalActual / grandTotalBudget) * 100) * 100) / 100
      : grandTotalActual > 0
      ? 100
      : 0;

  return {
    reportItems,
    summary: {
      totalBudget: Math.round(grandTotalBudget * 100) / 100,
      totalActual: Math.round(grandTotalActual * 100) / 100,
      remainingBudget: Math.round(grandTotalRemaining * 100) / 100,
      overBudgetAmount: Math.round(grandTotalOverBudget * 100) / 100,
      overallUtilizationPercentage,
      itemCount: reportItems.length,
      overBudgetCount: reportItems.filter((i) => i.status === 'Over Budget').length,
      underBudgetCount: reportItems.filter((i) => i.status === 'Under Budget').length,
      fullyUtilizedCount: reportItems.filter((i) => i.status === 'Fully Utilized').length,
    },
  };
}

/**
 * Calculate financial year bounds (e.g. 01-Apr to 31-Mar) based on company books/settings
 */
export function getFinancialYearBounds(companyDoc, date) {
  const targetDate = date ? new Date(date) : new Date();
  let startMonth = 3; // April (0-indexed)
  if (companyDoc?.financialYearFrom) {
    const d = new Date(companyDoc.financialYearFrom);
    if (!isNaN(d.getTime())) {
      startMonth = d.getMonth();
    }
  }

  const targetYear = targetDate.getFullYear();
  const targetMonth = targetDate.getMonth();

  let fyStartYear;
  if (targetMonth >= startMonth) {
    fyStartYear = targetYear;
  } else {
    fyStartYear = targetYear - 1;
  }

  const startDate = new Date(fyStartYear, startMonth, 1, 0, 0, 0, 0);
  const endDate = new Date(fyStartYear + 1, startMonth, 0, 23, 59, 59, 999);
  const periodLabel = `FY ${fyStartYear}-${String(fyStartYear + 1).slice(-2)}`;

  return { startDate, endDate, periodLabel };
}

/**
 * Calculate posted expenses for a ledger and branch within a specific period
 * Excludes draft and cancelled vouchers. Excludes current voucher if editing.
 */
export async function calculatePostedExpenseForLedger({
  companyId,
  ledgerId,
  branchId = null,
  startDate,
  endDate,
  excludeVoucherId = null,
  isBranchSpecific = true,
}) {
  const companyObjectId = new mongoose.Types.ObjectId(companyId);
  const ledgerObjectId = new mongoose.Types.ObjectId(ledgerId);

  const voucherMatch = {
    company: companyObjectId,
    status: 'posted',
    date: { $gte: new Date(startDate), $lte: new Date(endDate) },
  };

  if (branchId && isBranchSpecific && mongoose.Types.ObjectId.isValid(branchId)) {
    voucherMatch.branch = new mongoose.Types.ObjectId(branchId);
  }

  if (excludeVoucherId && mongoose.Types.ObjectId.isValid(excludeVoucherId)) {
    voucherMatch._id = { $ne: new mongoose.Types.ObjectId(excludeVoucherId) };
  }

  const ledgerDoc = await Ledger.findOne({ _id: ledgerObjectId, company: companyObjectId })
    .populate('group', 'nature')
    .lean();
  const nature = ledgerDoc?.group?.nature || 'Expenses';

  const agg = await Voucher.aggregate([
    {
      $match: {
        ...voucherMatch,
        'entries.ledger': ledgerObjectId,
      },
    },
    { $unwind: '$entries' },
    {
      $match: {
        'entries.ledger': ledgerObjectId,
      },
    },
    {
      $group: {
        _id: null,
        totalDebit: {
          $sum: { $cond: [{ $eq: ['$entries.type', 'Dr'] }, '$entries.amount', 0] },
        },
        totalCredit: {
          $sum: { $cond: [{ $eq: ['$entries.type', 'Cr'] }, '$entries.amount', 0] },
        },
      },
    },
  ]);

  const res = agg[0] || { totalDebit: 0, totalCredit: 0 };
  let netExpense = 0;
  if (nature === 'Income' || nature === 'Liabilities') {
    netExpense = res.totalCredit - res.totalDebit;
  } else {
    netExpense = res.totalDebit - res.totalCredit;
  }

  return Math.max(0, Math.round(netExpense * 100) / 100);
}

/**
 * Check budget impact for candidate voucher entries.
 * Evaluates both AccountBranchMapping (branch allocations) and Budget Master collections.
 * Calculates allocated budget, previous posted expenses, available budget,
 * projected utilization, and remaining budget.
 */
export async function checkVoucherBudgetImpact(companyId, voucherData) {
  const {
    date = new Date(),
    entries = [],
    branch = null,
    branchId = null,
    voucherId = null,
    excludeVoucherId = null,
  } = voucherData;

  const resolvedBranchId = branchId || branch || null;
  const resolvedExcludeId = excludeVoucherId || voucherId || null;
  const vDate = date ? new Date(date) : new Date();

  const companyObjectId = new mongoose.Types.ObjectId(companyId);

  // If no entries, return early
  if (!entries || entries.length === 0) {
    return {
      hasWarnings: false,
      overallStatus: 'no_entries',
      overallStatusLabel: 'No Entries',
      warnings: [],
      details: [],
      summary: null,
      message: 'No entries provided for budget validation.',
    };
  }

  // Pre-load company details for financial period
  const companyDoc = await Company.findById(companyObjectId)
    .select('name financialYearFrom booksBeginningFrom currencySymbol currencyCode')
    .lean();

  const { startDate: defaultFYStart, endDate: defaultFYEnd, periodLabel: defaultPeriodLabel } =
    getFinancialYearBounds(companyDoc, vDate);

  // Pre-load ledger details for all entries
  const rawLedgerIds = entries
    .map((e) => e.ledger?._id || e.ledger)
    .filter((id) => id && mongoose.Types.ObjectId.isValid(id));

  const ledgers = await Ledger.find({
    _id: { $in: rawLedgerIds },
    company: companyObjectId,
  })
    .populate('group', 'name code nature parent')
    .lean();

  const ledgerMap = new Map();
  for (const l of ledgers) {
    ledgerMap.set(l._id.toString(), l);
  }

  // Pre-load branch details if provided
  let branchDoc = null;
  if (resolvedBranchId && mongoose.Types.ObjectId.isValid(resolvedBranchId)) {
    branchDoc = await Branch.findOne({
      _id: new mongoose.Types.ObjectId(resolvedBranchId),
      company: companyObjectId,
    })
      .select('name code')
      .lean();
  }

  // Filter and group entries by ledger
  const ledgerAmounts = new Map();
  for (const entry of entries) {
    const lId = (entry.ledger?._id || entry.ledger)?.toString();
    if (!lId || !ledgerMap.has(lId)) continue;
    const amt = Number(entry.amount || (entry.type === 'Dr' ? entry.debit : entry.credit) || 0);
    if (amt <= 0) continue;
    ledgerAmounts.set(lId, (ledgerAmounts.get(lId) || 0) + amt);
  }

  if (ledgerAmounts.size === 0) {
    return {
      hasWarnings: false,
      overallStatus: 'no_entries',
      overallStatusLabel: 'No Entries',
      warnings: [],
      details: [],
      summary: null,
      message: 'No ledger entries with non-zero amounts found.',
    };
  }

  const details = [];
  const warnings = [];

  for (const [ledgerId, currentVoucherAmount] of ledgerAmounts.entries()) {
    const ledgerDoc = ledgerMap.get(ledgerId);
    const ledgerObjectId = new mongoose.Types.ObjectId(ledgerId);
    const branchObjectId =
      resolvedBranchId && mongoose.Types.ObjectId.isValid(resolvedBranchId)
        ? new mongoose.Types.ObjectId(resolvedBranchId)
        : null;

    // 1. Check AccountBranchMapping first (Branch-specific Account Allocation)
    let mappingQuery = {
      company: companyObjectId,
      account: ledgerObjectId,
      status: 'active',
    };

    if (branchObjectId) {
      mappingQuery.$or = [{ branch: branchObjectId }, { budgetApplicableToAll: true }];
    }

    let activeMapping = await AccountBranchMapping.findOne(mappingQuery)
      .populate('branch', 'name code')
      .lean();

    if (!activeMapping) {
      activeMapping = await AccountBranchMapping.findOne({
        company: companyObjectId,
        account: ledgerObjectId,
        status: 'active',
      })
        .populate('branch', 'name code')
        .lean();
    }

    if (activeMapping && Number(activeMapping.budget) > 0) {
      const allocatedBudget = Math.round(Number(activeMapping.budget) * 100) / 100;
      const mappingBranchId = activeMapping.branch?._id || branchObjectId;
      const mappingBranchName =
        activeMapping.branch?.name || branchDoc?.name || (activeMapping.budgetApplicableToAll ? 'All Branches' : 'Main Branch');

      const previousExpenses = await calculatePostedExpenseForLedger({
        companyId,
        ledgerId,
        branchId: activeMapping.budgetApplicableToAll ? null : mappingBranchId,
        startDate: defaultFYStart,
        endDate: defaultFYEnd,
        excludeVoucherId: resolvedExcludeId,
        isBranchSpecific: !activeMapping.budgetApplicableToAll,
      });

      const availableBudget = Math.max(0, Math.round((allocatedBudget - previousExpenses) * 100) / 100);
      const projectedUtilization = Math.round((previousExpenses + currentVoucherAmount) * 100) / 100;
      const remainingBudget = Math.round((allocatedBudget - projectedUtilization) * 100) / 100;
      const utilizationPercentage =
        allocatedBudget > 0 ? Math.round((projectedUtilization / allocatedBudget) * 10000) / 100 : 0;

      let status = 'within_budget';
      let statusLabel = 'Within Budget';
      let exceededAmount = 0;

      if (projectedUtilization > allocatedBudget) {
        status = 'exceeded';
        statusLabel = 'Budget Exceeded';
        exceededAmount = Math.round((projectedUtilization - allocatedBudget) * 100) / 100;
      } else if (projectedUtilization === allocatedBudget) {
        status = 'fully_utilized';
        statusLabel = 'Budget Fully Utilized';
      }

      const itemDetail = {
        ledgerId,
        ledgerName: ledgerDoc.name,
        ledgerCode: ledgerDoc.code || '',
        groupName: ledgerDoc.group?.name || '',
        branchId: mappingBranchId?.toString() || '',
        branchName: mappingBranchName,
        allocatedBudget,
        previousExpenses,
        currentVoucherAmount,
        availableBudget,
        projectedUtilization,
        remainingBudget,
        utilizationPercentage,
        status,
        statusLabel,
        exceededAmount,
        source: 'account_branch_mapping',
        periodLabel: defaultPeriodLabel,
        mappingId: activeMapping._id,
      };

      details.push(itemDetail);

      if (status === 'exceeded') {
        warnings.push({
          mappingId: activeMapping._id,
          ledgerId,
          targetName: ledgerDoc.name,
          budgetAmount: allocatedBudget,
          currentActual: previousExpenses,
          voucherAmount: currentVoucherAmount,
          projectedActual: projectedUtilization,
          remainingBudget,
          exceededBy: exceededAmount,
          source: 'account_branch_mapping',
          message: `Entry for "${ledgerDoc.name}" (₹${currentVoucherAmount.toLocaleString('en-IN')}) causes branch budget to be exceeded by ₹${exceededAmount.toLocaleString('en-IN')} (Allocated: ₹${allocatedBudget.toLocaleString('en-IN')}, Previous: ₹${previousExpenses.toLocaleString('en-IN')}, Projected: ₹${projectedUtilization.toLocaleString('en-IN')}).`,
        });
      }
      continue;
    }

    // 2. Check Budget Master collection
    const activeBudgets = await Budget.find({
      company: companyObjectId,
      status: 'active',
      startDate: { $lte: vDate },
      endDate: { $gte: vDate },
    })
      .populate('allocations.group', 'name code nature parent')
      .populate('allocations.ledger', 'name code alias group')
      .lean();

    let foundInBudget = false;
    for (const b of activeBudgets) {
      for (const alloc of b.allocations || []) {
        let isMatch = false;
        if (alloc.allocationType === 'ledger' && alloc.ledger) {
          const aLedgerId = (alloc.ledger._id || alloc.ledger).toString();
          if (aLedgerId === ledgerId) isMatch = true;
        } else if (alloc.allocationType === 'group' && alloc.group) {
          const aGroupId = alloc.group._id || alloc.group;
          const descendantGroupIds = await getAllDescendantGroupIds(companyId, aGroupId);
          const groupSet = new Set(descendantGroupIds.map((id) => id.toString()));
          if (ledgerDoc.group && groupSet.has(ledgerDoc.group._id?.toString() || ledgerDoc.group.toString())) {
            isMatch = true;
          }
        }

        if (isMatch) {
          foundInBudget = true;
          const allocatedBudget = Math.round(Number(alloc.amount) * 100) / 100;
          const currentActual = await calculateActualAmount(companyId, alloc, b.startDate, b.endDate);
          const availableBudget = Math.max(0, Math.round((allocatedBudget - currentActual) * 100) / 100);
          const projectedUtilization = Math.round((currentActual + currentVoucherAmount) * 100) / 100;
          const remainingBudget = Math.round((allocatedBudget - projectedUtilization) * 100) / 100;
          const utilizationPercentage =
            allocatedBudget > 0 ? Math.round((projectedUtilization / allocatedBudget) * 10000) / 100 : 0;

          let status = 'within_budget';
          let statusLabel = 'Within Budget';
          let exceededAmount = 0;

          if (projectedUtilization > allocatedBudget) {
            status = 'exceeded';
            statusLabel = 'Budget Exceeded';
            exceededAmount = Math.round((projectedUtilization - allocatedBudget) * 100) / 100;
          } else if (projectedUtilization === allocatedBudget) {
            status = 'fully_utilized';
            statusLabel = 'Budget Fully Utilized';
          }

          const itemDetail = {
            budgetId: b._id,
            budgetName: b.name,
            ledgerId,
            ledgerName: ledgerDoc.name,
            ledgerCode: ledgerDoc.code || '',
            groupName: ledgerDoc.group?.name || '',
            branchId: resolvedBranchId || '',
            branchName: branchDoc?.name || 'All Branches',
            allocatedBudget,
            previousExpenses: currentActual,
            currentVoucherAmount,
            availableBudget,
            projectedUtilization,
            remainingBudget,
            utilizationPercentage,
            status,
            statusLabel,
            exceededAmount,
            source: 'budget_master',
            periodLabel: `${b.financialYear} (${new Date(b.startDate).toLocaleDateString('en-IN')} to ${new Date(b.endDate).toLocaleDateString('en-IN')})`,
          };

          details.push(itemDetail);

          if (status === 'exceeded') {
            warnings.push({
              budgetId: b._id,
              budgetName: b.name,
              allocationType: alloc.allocationType,
              targetName: ledgerDoc.name,
              budgetAmount: allocatedBudget,
              currentActual,
              voucherAmount: currentVoucherAmount,
              projectedActual: projectedUtilization,
              remainingBudget,
              exceededBy: exceededAmount,
              source: 'budget_master',
              message: `Entry for "${ledgerDoc.name}" (₹${currentVoucherAmount.toLocaleString('en-IN')}) causes budget "${b.name}" to be exceeded by ₹${exceededAmount.toLocaleString('en-IN')} (Budget: ₹${allocatedBudget.toLocaleString('en-IN')}, Projected: ₹${projectedUtilization.toLocaleString('en-IN')}).`,
            });
          }
          break;
        }
      }
      if (foundInBudget) break;
    }

    // 3. Neither AccountBranchMapping nor Budget Master found
    if (!foundInBudget) {
      details.push({
        ledgerId,
        ledgerName: ledgerDoc.name,
        ledgerCode: ledgerDoc.code || '',
        groupName: ledgerDoc.group?.name || '',
        branchId: resolvedBranchId || '',
        branchName: branchDoc?.name || 'All Branches',
        allocatedBudget: 0,
        previousExpenses: 0,
        currentVoucherAmount,
        availableBudget: 0,
        projectedUtilization: currentVoucherAmount,
        remainingBudget: 0,
        utilizationPercentage: 0,
        status: 'no_budget',
        statusLabel: 'No Active Budget',
        exceededAmount: 0,
        source: 'none',
        periodLabel: defaultPeriodLabel,
        message: `No active budget mapping found for "${ledgerDoc.name}" in branch "${branchDoc?.name || 'selected branch'}".`,
      });
    }
  }

  // Determine overall status
  let overallStatus = 'within_budget';
  let overallStatusLabel = 'Within Budget';

  if (details.some((d) => d.status === 'exceeded')) {
    overallStatus = 'exceeded';
    overallStatusLabel = 'Budget Exceeded';
  } else if (details.some((d) => d.status === 'fully_utilized')) {
    overallStatus = 'fully_utilized';
    overallStatusLabel = 'Budget Fully Utilized';
  } else if (details.length > 0 && details.every((d) => d.status === 'no_budget')) {
    overallStatus = 'no_budget';
    overallStatusLabel = 'No Active Budget';
  } else if (details.some((d) => d.status === 'no_budget')) {
    overallStatus = 'within_budget';
    overallStatusLabel = 'Within Budget';
  }

  // Summary aggregation: only aggregate across items that have an active budget (or all if none)
  const budgetedDetails = details.filter((d) => d.status !== 'no_budget');
  const targetDetails = budgetedDetails.length > 0 ? budgetedDetails : details;

  const totalAllocated = targetDetails.reduce((sum, d) => sum + d.allocatedBudget, 0);
  const totalPrevious = targetDetails.reduce((sum, d) => sum + d.previousExpenses, 0);
  const totalCurrent = targetDetails.reduce((sum, d) => sum + d.currentVoucherAmount, 0);
  const totalAvailable = Math.max(0, totalAllocated - totalPrevious);
  const totalProjected = totalPrevious + totalCurrent;
  const totalRemaining = totalAllocated - totalProjected;
  const totalExceeded = targetDetails.reduce((sum, d) => sum + d.exceededAmount, 0);
  const overallUtilization =
    totalAllocated > 0 ? Math.round((totalProjected / totalAllocated) * 10000) / 100 : 0;

  const summary = {
    allocatedBudget: Math.round(totalAllocated * 100) / 100,
    previousExpenses: Math.round(totalPrevious * 100) / 100,
    currentVoucherAmount: Math.round(totalCurrent * 100) / 100,
    availableBudget: Math.round(totalAvailable * 100) / 100,
    projectedUtilization: Math.round(totalProjected * 100) / 100,
    remainingBudget: Math.round(totalRemaining * 100) / 100,
    utilizationPercentage: overallUtilization,
    exceededAmount: Math.round(totalExceeded * 100) / 100,
    status: overallStatus,
    statusLabel: overallStatusLabel,
    branchName: branchDoc?.name || 'All Branches',
    periodLabel: defaultPeriodLabel,
  };

  return {
    success: true,
    hasWarnings: warnings.length > 0 || overallStatus === 'no_budget',
    overallStatus,
    overallStatusLabel,
    summary,
    details,
    warnings,
  };
}

