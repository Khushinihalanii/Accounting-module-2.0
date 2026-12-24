import mongoose from 'mongoose';
import HatcheryEggGrading, { EGG_GRADING_STATUSES } from '../models/HatcheryEggGrading.js';
import HatcheryFumigation from '../models/HatcheryFumigation.js';
import HatcheryEggInward from '../models/HatcheryEggInward.js';
import HatcheryIncubationBatch from '../models/HatcheryIncubationBatch.js';
import HatcheryTestInventoryMaster from '../models/HatcheryTestInventoryMaster.js';
import Branch from '../models/Branch.js';
import Employee from '../models/Employee.js';
import AuditLog from '../models/AuditLog.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';

function createServiceError(message, code = 'HATCHERY_GRADING_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function isValidObjectId(value) {
  return Boolean(value && mongoose.Types.ObjectId.isValid(String(value)));
}

function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatLocalDateKey(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseRequiredDate(rawDate, fieldLabel) {
  if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
    throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
  }
  const rawStr = String(rawDate).trim();
  let dateKey;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawStr)) {
    const [yy, mm, dd] = rawStr.split('-').map((n) => Number.parseInt(n, 10));
    const candidate = new Date(yy, mm - 1, dd, 12, 0, 0, 0);
    if (
      Number.isNaN(candidate.getTime()) ||
      candidate.getFullYear() !== yy ||
      candidate.getMonth() !== mm - 1 ||
      candidate.getDate() !== dd
    ) {
      throw createServiceError(`${fieldLabel} is not a valid calendar date.`, 'VALIDATION_ERROR', 400);
    }
    dateKey = rawStr;
  } else {
    const parsed = new Date(rawStr);
    if (Number.isNaN(parsed.getTime())) {
      throw createServiceError(`${fieldLabel} must be a valid date (YYYY-MM-DD).`, 'VALIDATION_ERROR', 400);
    }
    dateKey = formatLocalDateKey(parsed);
  }
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  return { date: new Date(y, m - 1, d, 12, 0, 0, 0), dateKey };
}

function parseStrictInteger(rawValue, fieldLabel, { min = 0, defaultValue = undefined } = {}) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    if (defaultValue !== undefined) return defaultValue;
    throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
  }
  if (typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    throw createServiceError(`${fieldLabel} must be a whole integer.`, 'VALIDATION_ERROR', 400);
  }
  const str = typeof rawValue === 'number' ? String(rawValue) : String(rawValue).trim();
  if (/^-?\d+\.\d+$/.test(str)) {
    throw createServiceError(`${fieldLabel} cannot contain decimal values.`, 'VALIDATION_ERROR', 400);
  }
  if (!/^-?\d+$/.test(str)) {
    throw createServiceError(`${fieldLabel} must be a whole integer.`, 'VALIDATION_ERROR', 400);
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isFinite(num) || num < min) {
    throw createServiceError(
      min === 1
        ? `${fieldLabel} must be a positive whole number greater than zero.`
        : `${fieldLabel} cannot be negative.`,
      'VALIDATION_ERROR',
      400
    );
  }
  return num;
}

function parsePositiveNumber(rawValue, fieldLabel) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num) || num <= 0) {
    throw createServiceError(`${fieldLabel} must be greater than zero.`, 'VALIDATION_ERROR', 400);
  }
  return Math.round(num * 1000) / 1000;
}

function parseTimeHHMM(rawTime, fieldLabel) {
  const str = String(rawTime || '').trim();
  if (!/^\d{2}:\d{2}$/.test(str)) {
    throw createServiceError(`${fieldLabel} must be in HH:mm (24-hour) format.`, 'VALIDATION_ERROR', 400);
  }
  const [hh, mm] = str.split(':').map((n) => Number.parseInt(n, 10));
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    throw createServiceError(`${fieldLabel} is not a valid time.`, 'VALIDATION_ERROR', 400);
  }
  return str;
}

async function validateEmployeeInBranch(companyId, branchDoc, employeeId, { required = false, label = 'Employee' } = {}) {
  if (!employeeId) {
    if (required) {
      throw createServiceError(`${label} is required.`, 'VALIDATION_ERROR', 400);
    }
    return null;
  }
  if (!isValidObjectId(employeeId)) {
    throw createServiceError(`Invalid ${label} reference.`, 'INVALID_REFERENCE', 400);
  }
  const emp = await Employee.findOne({ _id: employeeId, companyId })
    .select('_id fullName employeeCode branchId employmentStatus')
    .lean();
  if (!emp) {
    throw createServiceError(`${label} does not belong to this company or was not found.`, 'INVALID_REFERENCE', 400);
  }
  if (!['Active', 'Probation'].includes(emp.employmentStatus)) {
    throw createServiceError(`${emp.fullName} is ${emp.employmentStatus} and cannot be assigned.`, 'INACTIVE_MASTER', 400);
  }
  if (emp.branchId && String(emp.branchId) !== String(branchDoc._id)) {
    throw createServiceError(
      `${emp.fullName} belongs to another branch and cannot operate in ${branchDoc.name}.`,
      'BRANCH_MISMATCH',
      403
    );
  }
  return emp._id;
}

async function writeAudit({
  action,
  targetType,
  targetId = null,
  targetName = '',
  companyId,
  userId = null,
  oldValues = null,
  newValues = null,
  details = {},
}) {
  try {
    await AuditLog.create({
      action,
      targetType,
      targetId,
      targetName,
      company: companyId,
      performedBy: userId,
      oldValues,
      newValues,
      details,
    });
  } catch {
    // Non-blocking audit logging
  }
}

// ==========================================
// 1. EGG GRADING
// ==========================================

function populateGradingQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate({
      path: 'eggInward',
      select: 'inwardNumber inwardDateKey sourceType sourceName acceptedEggs status eligibleForGrading breed sourceFlock',
      populate: [
        { path: 'breed', select: 'breedCode breedName' },
        { path: 'sourceFlock', select: 'flockCode flockName' },
      ],
    })
    .populate('gradedByEmployee', 'employeeCode fullName designation')
    .populate('createdBy', 'name email')
    .populate('approvedBy', 'name email');
}

export async function previewGradingNumber(companyId, branchId = null) {
  return previewNextCode({
    companyId,
    branchId,
    ...MASTER_CODE_CONFIG.HatcheryEggGrading,
    model: HatcheryEggGrading,
  });
}

export async function listEligibleInwardsForGrading(
  companyId,
  filters = {},
  readFilter,
  authorizedBranchIds = []
) {
  const query = {
    company: companyId,
    status: 'approved',
    eligibleForGrading: true,
    acceptedEggs: { $gt: 0 },
  };

  if (filters.branchId && filters.branchId !== 'all' && filters.branchId !== 'consolidated') {
    if (!isValidObjectId(filters.branchId)) {
      throw createServiceError('Invalid branch filter.', 'INVALID_ID', 400);
    }
    if (!readFilter?.canAccessAllBranches && !authorizedBranchIds.some((id) => String(id) === String(filters.branchId))) {
      throw createServiceError('Access denied for this branch.', 'FORBIDDEN', 403);
    }
    query.branch = filters.branchId;
  } else if (readFilter?.mongoFilter !== undefined) {
    query.branch = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    query.branch = { $in: authorizedBranchIds };
  }

  const inwards = await HatcheryEggInward.find(query)
    .populate('branch', 'name code')
    .populate('breed', 'breedCode breedName')
    .populate('sourceFlock', 'flockCode flockName')
    .sort({ inwardDateKey: -1, createdAt: -1 })
    .limit(150)
    .lean();

  if (inwards.length === 0) {
    return { inwards: [] };
  }

  const aggMatch = {
    company: new mongoose.Types.ObjectId(companyId),
    eggInward: { $in: inwards.map((i) => i._id) },
  };
  if (filters.excludeGradingId && isValidObjectId(filters.excludeGradingId)) {
    aggMatch._id = { $ne: new mongoose.Types.ObjectId(filters.excludeGradingId) };
  }

  const processedAgg = await HatcheryEggGrading.aggregate([
    { $match: aggMatch },
    { $group: { _id: '$eggInward', processedTotal: { $sum: '$totalEggsProcessed' } } },
  ]);
  const processedMap = new Map(processedAgg.map((row) => [String(row._id), row.processedTotal]));

  const eligible = inwards
    .map((inw) => {
      const alreadyProcessed = processedMap.get(String(inw._id)) || 0;
      const remainingEggs = Math.max(0, Number(inw.acceptedEggs || 0) - alreadyProcessed);
      return {
        ...inw,
        alreadyProcessedEggs: alreadyProcessed,
        remainingForGrading: remainingEggs,
      };
    })
    .filter((inw) => inw.remainingForGrading > 0);

  return { inwards: eligible };
}

async function computeRemainingInwardEggsForGrading(companyId, inwardDoc, excludeGradingId = null) {
  const match = {
    company: new mongoose.Types.ObjectId(companyId),
    eggInward: inwardDoc._id,
  };
  if (excludeGradingId) {
    match._id = { $ne: new mongoose.Types.ObjectId(excludeGradingId) };
  }
  const agg = await HatcheryEggGrading.aggregate([
    { $match: match },
    { $group: { _id: '$eggInward', processedTotal: { $sum: '$totalEggsProcessed' } } },
  ]);
  const alreadyProcessed = agg[0]?.processedTotal || 0;
  return {
    alreadyProcessed,
    remainingEggs: Math.max(0, Number(inwardDoc.acceptedEggs || 0) - alreadyProcessed),
  };
}

function validateAndComputeGradingQuantities(payload, inwardDoc, remainingEggs) {
  const totalEggsProcessed = parseStrictInteger(payload.totalEggsProcessed, 'Total eggs processed', {
    min: 1,
  });
  const settableEggs = parseStrictInteger(payload.settableEggs, 'Suitable / settable eggs', {
    min: 0,
  });
  const crackedEggs = parseStrictInteger(payload.crackedEggs, 'Cracked eggs', {
    min: 0,
    defaultValue: 0,
  });
  const dirtyEggs = parseStrictInteger(payload.dirtyEggs, 'Dirty eggs', {
    min: 0,
    defaultValue: 0,
  });
  const misshapenEggs = parseStrictInteger(payload.misshapenEggs, 'Misshapen eggs', {
    min: 0,
    defaultValue: 0,
  });
  const otherRejectedEggs = parseStrictInteger(payload.otherRejectedEggs, 'Other rejected eggs', {
    min: 0,
    defaultValue: 0,
  });

  const sumCategories =
    settableEggs + crackedEggs + dirtyEggs + misshapenEggs + otherRejectedEggs;
  if (sumCategories !== totalEggsProcessed) {
    throw createServiceError(
      `Grading categories total (${sumCategories}) must equal total eggs processed (${totalEggsProcessed}).`,
      'RECONCILIATION_MISMATCH',
      400
    );
  }

  if (settableEggs > Number(inwardDoc.acceptedEggs || 0)) {
    throw createServiceError(
      `Settable eggs (${settableEggs}) cannot exceed inward accepted quantity (${inwardDoc.acceptedEggs}).`,
      'QUANTITY_EXCEEDS_ACCEPTED',
      400
    );
  }

  if (totalEggsProcessed > remainingEggs) {
    throw createServiceError(
      `Total eggs processed (${totalEggsProcessed}) exceeds remaining ungraded accepted eggs (${remainingEggs}) on inward ${inwardDoc.inwardNumber}.`,
      'DUPLICATE_OR_EXCESS_GRADING',
      409
    );
  }

  return {
    totalEggsProcessed,
    settableEggs,
    crackedEggs,
    dirtyEggs,
    misshapenEggs,
    otherRejectedEggs,
  };
}

export async function listEggGradings(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };

  if (filters.status && EGG_GRADING_STATUSES.includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }
  if (filters.eggInward && isValidObjectId(filters.eggInward)) {
    query.eggInward = filters.eggInward;
  }
  if (filters.date) {
    query.gradingDateKey = parseRequiredDate(filters.date, 'Grading date').dateKey;
  }
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ gradingNumber: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [gradings, total, draftCount, approvedCount, settableAgg] = await Promise.all([
    populateGradingQuery(
      HatcheryEggGrading.find(query).sort({ gradingDateKey: -1, createdAt: -1 }).skip(skip).limit(limit)
    ).lean(),
    HatcheryEggGrading.countDocuments(query),
    HatcheryEggGrading.countDocuments({ ...baseScope, status: 'draft' }),
    HatcheryEggGrading.countDocuments({ ...baseScope, status: 'approved' }),
    HatcheryEggGrading.aggregate([
      { $match: { ...baseScope, status: 'approved' } },
      { $group: { _id: null, totalSettable: { $sum: '$settableEggs' } } },
    ]),
  ]);

  return {
    gradings,
    stats: {
      total: draftCount + approvedCount,
      draft: draftCount,
      approved: approvedCount,
      totalApprovedSettableEggs: settableAgg[0]?.totalSettable || 0,
    },
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getEggGradingById(companyId, id) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }
  const doc = await populateGradingQuery(
    HatcheryEggGrading.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Hatchery egg grading record not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function createEggGrading(companyId, branchDoc, payload = {}, userId = null) {
  const { date: gradingDate, dateKey: gradingDateKey } = parseRequiredDate(
    payload.gradingDate,
    'Grading date'
  );

  const eggInwardId = payload.eggInward || payload.inwardId;
  if (!eggInwardId || !isValidObjectId(eggInwardId)) {
    throw createServiceError('Approved Egg Inward reference is required.', 'VALIDATION_ERROR', 400);
  }

  const inwardDoc = await HatcheryEggInward.findOne({ _id: eggInwardId, company: companyId }).lean();
  if (!inwardDoc) {
    throw createServiceError('Selected Egg Inward was not found in this company.', 'INVALID_REFERENCE', 400);
  }
  if (inwardDoc.status !== 'approved' || !inwardDoc.eligibleForGrading) {
    throw createServiceError(
      `Egg Inward ${inwardDoc.inwardNumber} is "${inwardDoc.status}" and is not eligible for Egg Grading. Only approved Egg Inward records can be graded.`,
      'INWARD_NOT_ELIGIBLE',
      400
    );
  }
  if (String(inwardDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError(
      `Egg Inward ${inwardDoc.inwardNumber} belongs to another branch.`,
      'BRANCH_MISMATCH',
      403
    );
  }

  const { remainingEggs } = await computeRemainingInwardEggsForGrading(companyId, inwardDoc, null);
  if (remainingEggs <= 0) {
    throw createServiceError(
      `All accepted eggs (${inwardDoc.acceptedEggs}) on inward ${inwardDoc.inwardNumber} have already been processed in grading.`,
      'INWARD_ALREADY_GRADED',
      409
    );
  }

  const qtyResolved = validateAndComputeGradingQuantities(payload, inwardDoc, remainingEggs);
  const gradedByEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc,
    payload.gradedByEmployee || payload.gradedBy,
    { required: false, label: 'Graded By Employee' }
  );

  const remarks = String(payload.remarks || '').trim().slice(0, 1000);
  const approveImmediately = payload.finalize === true || payload.approve === true;
  const status = approveImmediately ? 'approved' : 'draft';

  const manualCode = String(payload.gradingNumber || '').trim().toUpperCase();
  if (manualCode) {
    const dup = await HatcheryEggGrading.findOne({ company: companyId, gradingNumber: manualCode })
      .select('_id')
      .lean();
    if (dup) {
      throw createServiceError(`Grading number "${manualCode}" already exists.`, 'DUPLICATE_CODE', 409);
    }
  }

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryEggGrading,
          codeValue: manualCode,
        });
      }
      return HatcheryEggGrading.create({
        company: companyId,
        branch: branchDoc._id,
        gradingNumber: assignedCode,
        eggInward: inwardDoc._id,
        gradingDate,
        gradingDateKey,
        ...qtyResolved,
        gradedByEmployee,
        remarks,
        status,
        approvedBy: approveImmediately ? userId || null : null,
        approvedAt: approveImmediately ? new Date() : null,
        createdBy: userId || null,
        updatedBy: userId || null,
      });
    },
    manualCode
      ? async () => ({ code: manualCode })
      : async () =>
          allocateNextCode({
            companyId,
            branchId: branchDoc._id,
            ...MASTER_CODE_CONFIG.HatcheryEggGrading,
            model: HatcheryEggGrading,
          })
  );

  await writeAudit({
    action: approveImmediately ? 'HATCHERY_EGG_GRADING_APPROVED' : 'HATCHERY_EGG_GRADING_CREATED',
    targetType: 'HatcheryEggGrading',
    targetId: created._id,
    targetName: `${created.gradingNumber} (${inwardDoc.inwardNumber})`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return getEggGradingById(companyId, created._id);
}

export async function updateEggGrading(companyId, id, payload = {}, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }
  const doc = await HatcheryEggGrading.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Egg grading record not found.', 'NOT_FOUND', 404);
  }
  if (doc.status === 'approved') {
    throw createServiceError('Approved egg grading records are locked and cannot be edited.', 'IMMUTABLE_RECORD', 409);
  }
  if (payload.gradingNumber !== undefined) {
    assertCodeImmutable(doc.gradingNumber, payload.gradingNumber, 'Grading number');
  }

  const branchDoc = await Branch.findOne({ _id: doc.branch, company: companyId }).select('_id name code').lean();
  const inwardDoc = await HatcheryEggInward.findOne({ _id: doc.eggInward, company: companyId }).lean();
  if (!inwardDoc || inwardDoc.status !== 'approved') {
    throw createServiceError('Associated approved Egg Inward not found.', 'INVALID_REFERENCE', 400);
  }

  const { remainingEggs } = await computeRemainingInwardEggsForGrading(companyId, inwardDoc, doc._id);
  const qtyResolved = validateAndComputeGradingQuantities(
    {
      totalEggsProcessed:
        payload.totalEggsProcessed !== undefined ? payload.totalEggsProcessed : doc.totalEggsProcessed,
      settableEggs: payload.settableEggs !== undefined ? payload.settableEggs : doc.settableEggs,
      crackedEggs: payload.crackedEggs !== undefined ? payload.crackedEggs : doc.crackedEggs,
      dirtyEggs: payload.dirtyEggs !== undefined ? payload.dirtyEggs : doc.dirtyEggs,
      misshapenEggs: payload.misshapenEggs !== undefined ? payload.misshapenEggs : doc.misshapenEggs,
      otherRejectedEggs:
        payload.otherRejectedEggs !== undefined ? payload.otherRejectedEggs : doc.otherRejectedEggs,
    },
    inwardDoc,
    remainingEggs
  );

  const oldSnapshot = doc.toObject();
  if (payload.gradingDate !== undefined) {
    const { date, dateKey } = parseRequiredDate(payload.gradingDate, 'Grading date');
    doc.gradingDate = date;
    doc.gradingDateKey = dateKey;
  }
  if (payload.gradedByEmployee !== undefined) {
    doc.gradedByEmployee = await validateEmployeeInBranch(
      companyId,
      branchDoc,
      payload.gradedByEmployee,
      { required: false, label: 'Graded By Employee' }
    );
  }
  if (payload.remarks !== undefined) {
    doc.remarks = String(payload.remarks || '').trim().slice(0, 1000);
  }
  Object.assign(doc, qtyResolved);
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'HATCHERY_EGG_GRADING_UPDATED',
    targetType: 'HatcheryEggGrading',
    targetId: doc._id,
    targetName: doc.gradingNumber,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getEggGradingById(companyId, doc._id);
}

export async function approveEggGrading(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }
  const existing = await HatcheryEggGrading.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Egg grading record not found.', 'NOT_FOUND', 404);
  }
  if (existing.status === 'approved') {
    throw createServiceError('This egg grading record is already approved.', 'ALREADY_APPROVED', 409);
  }

  const inwardDoc = await HatcheryEggInward.findOne({ _id: existing.eggInward, company: companyId }).lean();
  if (!inwardDoc || inwardDoc.status !== 'approved') {
    throw createServiceError('Linked Egg Inward is not approved.', 'INWARD_NOT_ELIGIBLE', 400);
  }
  const { remainingEggs } = await computeRemainingInwardEggsForGrading(companyId, inwardDoc, existing._id);
  validateAndComputeGradingQuantities(existing, inwardDoc, remainingEggs);

  const updated = await HatcheryEggGrading.findOneAndUpdate(
    { _id: id, company: companyId, status: 'draft' },
    { $set: { status: 'approved', approvedBy: userId || null, approvedAt: new Date(), updatedBy: userId || null } },
    { new: true }
  );
  if (!updated) {
    throw createServiceError('Egg grading record was already approved concurrently.', 'CONCURRENT_WORKFLOW_CONFLICT', 409);
  }

  await writeAudit({
    action: 'HATCHERY_EGG_GRADING_APPROVED',
    targetType: 'HatcheryEggGrading',
    targetId: updated._id,
    targetName: updated.gradingNumber,
    companyId,
    userId,
    oldValues: { status: existing.status },
    newValues: { status: updated.status, settableEggs: updated.settableEggs },
  });

  return getEggGradingById(companyId, updated._id);
}

export async function deleteEggGrading(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }
  const existing = await HatcheryEggGrading.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Egg grading record not found.', 'NOT_FOUND', 404);
  }
  if (existing.status === 'approved') {
    throw createServiceError('Approved egg grading records cannot be deleted.', 'IMMUTABLE_RECORD', 409);
  }
  const linkedBatch = await HatcheryIncubationBatch.findOne({
    company: companyId,
    'sources.eggGrading': existing._id,
  })
    .select('batchNumber')
    .lean();
  if (linkedBatch) {
    throw createServiceError(
      `Grading is already linked to Incubation Batch ${linkedBatch.batchNumber}.`,
      'IN_USE',
      409
    );
  }

  await HatcheryEggGrading.deleteOne({ _id: id, company: companyId, status: 'draft' });
  await writeAudit({
    action: 'HATCHERY_EGG_GRADING_DELETED',
    targetType: 'HatcheryEggGrading',
    targetId: existing._id,
    targetName: existing.gradingNumber,
    companyId,
    userId,
    oldValues: existing,
  });

  return { deleted: true, _id: String(id) };
}

// ==========================================
// 2. FUMIGATION LOGS
// ==========================================

function populateFumigationQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate('eggInward', 'inwardNumber inwardDateKey sourceName acceptedEggs')
    .populate('eggGrading', 'gradingNumber gradingDateKey totalEggsProcessed settableEggs')
    .populate('chemicalItem', 'code name defaultUnit optionType status')
    .populate('performedByEmployee', 'employeeCode fullName designation')
    .populate('createdBy', 'name email');
}

export async function previewFumigationNumber(companyId, branchId = null) {
  return previewNextCode({
    companyId,
    branchId,
    ...MASTER_CODE_CONFIG.HatcheryFumigation,
    model: HatcheryFumigation,
  });
}

export async function listFumigations(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.eggInward && isValidObjectId(filters.eggInward)) query.eggInward = filters.eggInward;
  if (filters.eggGrading && isValidObjectId(filters.eggGrading)) query.eggGrading = filters.eggGrading;
  if (filters.date) query.fumigationDateKey = parseRequiredDate(filters.date, 'Fumigation date').dateKey;
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ fumigationNumber: regex }, { chemicalNameSnapshot: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [fumigations, total] = await Promise.all([
    populateFumigationQuery(
      HatcheryFumigation.find(query).sort({ fumigationDateKey: -1, createdAt: -1 }).skip(skip).limit(limit)
    ).lean(),
    HatcheryFumigation.countDocuments(query),
  ]);

  return {
    fumigations,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getFumigationById(companyId, id) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid fumigation ID.', 'INVALID_ID', 400);
  }
  const doc = await populateFumigationQuery(
    HatcheryFumigation.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Fumigation record not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function createFumigation(companyId, branchDoc, payload = {}, userId = null) {
  const { date: fumigationDate, dateKey: fumigationDateKey } = parseRequiredDate(
    payload.fumigationDate,
    'Fumigation date'
  );

  let eggGradingDoc = null;
  let eggInwardDoc = null;

  if (payload.eggGrading) {
    if (!isValidObjectId(payload.eggGrading)) {
      throw createServiceError('Invalid egg grading reference.', 'INVALID_REFERENCE', 400);
    }
    eggGradingDoc = await HatcheryEggGrading.findOne({
      _id: payload.eggGrading,
      company: companyId,
    }).lean();
    if (!eggGradingDoc) {
      throw createServiceError('Selected egg grading record was not found.', 'INVALID_REFERENCE', 400);
    }
    if (String(eggGradingDoc.branch) !== String(branchDoc._id)) {
      throw createServiceError('Selected egg grading belongs to another branch.', 'BRANCH_MISMATCH', 403);
    }
  }

  const rawInwardId = payload.eggInward || eggGradingDoc?.eggInward || null;
  if (rawInwardId) {
    if (!isValidObjectId(rawInwardId)) {
      throw createServiceError('Invalid egg inward reference.', 'INVALID_REFERENCE', 400);
    }
    eggInwardDoc = await HatcheryEggInward.findOne({ _id: rawInwardId, company: companyId }).lean();
    if (!eggInwardDoc) {
      throw createServiceError('Selected egg inward record was not found.', 'INVALID_REFERENCE', 400);
    }
    if (String(eggInwardDoc.branch) !== String(branchDoc._id)) {
      throw createServiceError('Selected egg inward belongs to another branch.', 'BRANCH_MISMATCH', 403);
    }
    if (eggInwardDoc.status !== 'approved') {
      throw createServiceError('Only approved egg inward records can be fumigated.', 'INWARD_NOT_ELIGIBLE', 400);
    }
  }

  if (!eggGradingDoc && !eggInwardDoc) {
    throw createServiceError(
      'Fumigation must be linked to an Egg Grading or approved Egg Inward record.',
      'VALIDATION_ERROR',
      400
    );
  }

  if (!payload.chemicalItem || !isValidObjectId(payload.chemicalItem)) {
    throw createServiceError(
      'Fumigation chemical from Temporary Inventory Masters is required.',
      'VALIDATION_ERROR',
      400
    );
  }
  const chemicalDoc = await HatcheryTestInventoryMaster.findOne({
    _id: payload.chemicalItem,
    company: companyId,
  }).lean();
  if (!chemicalDoc) {
    throw createServiceError('Selected fumigation chemical was not found.', 'INVALID_REFERENCE', 400);
  }
  if (chemicalDoc.optionType !== 'fumigant_item') {
    throw createServiceError('Selected item is not a fumigation chemical master.', 'VALIDATION_ERROR', 400);
  }
  if (chemicalDoc.status !== 'active') {
    throw createServiceError(`Chemical "${chemicalDoc.name}" is inactive.`, 'INACTIVE_MASTER', 400);
  }
  if (String(chemicalDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError(
      `Chemical "${chemicalDoc.name}" belongs to another branch.`,
      'BRANCH_MISMATCH',
      403
    );
  }

  const quantity = parsePositiveNumber(payload.quantity, 'Chemical quantity');
  const unit = String(payload.unit || chemicalDoc.defaultUnit || '').trim().slice(0, 30);
  if (!unit) {
    throw createServiceError('Chemical unit is required.', 'VALIDATION_ERROR', 400);
  }

  const startTime = parseTimeHHMM(payload.startTime, 'Start time');
  const endTime = parseTimeHHMM(payload.endTime, 'End time');
  if (endTime <= startTime) {
    throw createServiceError('End time must be later than start time.', 'VALIDATION_ERROR', 400);
  }

  const performedByEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc,
    payload.performedByEmployee || payload.performedBy,
    { required: false, label: 'Performed By (Employee)' }
  );

  const remarks = String(payload.remarks || '').trim().slice(0, 1000);
  const manualCode = String(payload.fumigationNumber || '').trim().toUpperCase();

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryFumigation,
          codeValue: manualCode,
        });
      }
      return HatcheryFumigation.create({
        company: companyId,
        branch: branchDoc._id,
        fumigationNumber: assignedCode,
        eggInward: eggInwardDoc?._id || null,
        eggGrading: eggGradingDoc?._id || null,
        fumigationDate,
        fumigationDateKey,
        chemicalItem: chemicalDoc._id,
        chemicalNameSnapshot: `${chemicalDoc.name} (${chemicalDoc.code})`,
        quantity,
        unit,
        startTime,
        endTime,
        performedByEmployee,
        remarks,
        inventorySyncStatus: 'not_applicable',
        createdBy: userId || null,
        updatedBy: userId || null,
      });
    },
    manualCode
      ? async () => ({ code: manualCode })
      : async () =>
          allocateNextCode({
            companyId,
            branchId: branchDoc._id,
            ...MASTER_CODE_CONFIG.HatcheryFumigation,
            model: HatcheryFumigation,
          })
  );

  await writeAudit({
    action: 'HATCHERY_FUMIGATION_CREATED',
    targetType: 'HatcheryFumigation',
    targetId: created._id,
    targetName: `${created.fumigationNumber} (${chemicalDoc.name})`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return getFumigationById(companyId, created._id);
}

export async function deleteFumigation(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid fumigation ID.', 'INVALID_ID', 400);
  }
  const existing = await HatcheryFumigation.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Fumigation record not found.', 'NOT_FOUND', 404);
  }
  await HatcheryFumigation.deleteOne({ _id: id, company: companyId });
  await writeAudit({
    action: 'HATCHERY_FUMIGATION_DELETED',
    targetType: 'HatcheryFumigation',
    targetId: existing._id,
    targetName: existing.fumigationNumber,
    companyId,
    userId,
    oldValues: existing,
  });
  return { deleted: true, _id: String(id) };
}
