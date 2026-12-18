import mongoose from 'mongoose';
import BreederEggGrading from '../models/BreederEggGrading.js';
import BreederDailyLog from '../models/BreederDailyLog.js';
import AuditLog from '../models/AuditLog.js';
import {
  parseSelectedDateParam,
  formatLocalDateKey,
} from './breederDashboardService.js';
import { notifyInventoryOnEggGradingApproval } from './breederEggInventoryInterface.js';

function createServiceError(message, code = 'BREEDER_EGG_GRADING_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function isValidObjectId(value) {
  return Boolean(value && mongoose.Types.ObjectId.isValid(String(value)));
}

function parseDateFilterKey(rawDate) {
  const rawStr = String(rawDate || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawStr)) {
    return parseSelectedDateParam(rawStr);
  }
  const parsed = new Date(rawStr);
  if (Number.isNaN(parsed.getTime())) {
    throw createServiceError('Invalid date filter. Expected YYYY-MM-DD.', 'VALIDATION_ERROR', 400);
  }
  return parseSelectedDateParam(formatLocalDateKey(parsed));
}

function assertBranchMatchesScope(docBranchId, scopedBranchId) {
  if (!scopedBranchId) return;
  if (docBranchId && String(docBranchId) !== String(scopedBranchId)) {
    throw createServiceError(
      'Access denied. This record belongs to another branch.',
      'FORBIDDEN',
      403
    );
  }
}

async function writeAudit({
  action,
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
      targetType: 'BreederEggGrading',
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

async function allocateNextEggGradingId(companyId) {
  const existing = await BreederEggGrading.find({ company: companyId })
    .select('eggGradingId')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  let maxNum = 0;
  for (const row of existing) {
    const match = /^EGD-(\d+)$/i.exec(String(row.eggGradingId || '').trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `EGD-${String(maxNum + 1).padStart(4, '0')}`;
}

/**
 * Parses and strictly validates an egg category quantity as a non-negative integer.
 * Rejects booleans, objects, negative numbers, and any decimal values (e.g. 12.5 or "12.0").
 */
function parseEggCategoryInt(rawValue, fieldLabel, defaultValue = 0) {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return defaultValue;
  }
  if (typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    throw createServiceError(`${fieldLabel} must be a non-negative whole integer.`, 'VALIDATION_ERROR', 400);
  }
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (trimmed === '') return defaultValue;
    if (!/^-?\d+$/.test(trimmed)) {
      if (/^-?\d+\.\d+$/.test(trimmed)) {
        throw createServiceError(
          `${fieldLabel} cannot contain decimal values.`,
          'VALIDATION_ERROR',
          400
        );
      }
      throw createServiceError(`${fieldLabel} must be a non-negative whole integer.`, 'VALIDATION_ERROR', 400);
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (parsed < 0) {
      throw createServiceError(`${fieldLabel} cannot be negative.`, 'VALIDATION_ERROR', 400);
    }
    return parsed;
  }
  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) {
      throw createServiceError(`${fieldLabel} must be a valid integer.`, 'VALIDATION_ERROR', 400);
    }
    if (rawValue < 0) {
      throw createServiceError(`${fieldLabel} cannot be negative.`, 'VALIDATION_ERROR', 400);
    }
    if (!Number.isInteger(rawValue)) {
      throw createServiceError(`${fieldLabel} cannot contain decimal values.`, 'VALIDATION_ERROR', 400);
    }
    return rawValue;
  }
  throw createServiceError(`${fieldLabel} must be a non-negative whole integer.`, 'VALIDATION_ERROR', 400);
}

function parseAndComputeEggCounts(payload = {}, existingDoc = null) {
  const rawHatching =
    payload.hatchingEggs !== undefined
      ? payload.hatchingEggs
      : payload.hatching_eggs !== undefined
      ? payload.hatching_eggs
      : existingDoc
      ? existingDoc.hatchingEggs
      : 0;
  const rawCommercial =
    payload.commercialTableEggs !== undefined
      ? payload.commercialTableEggs
      : payload.commercial_table_eggs !== undefined
      ? payload.commercial_table_eggs
      : existingDoc
      ? existingDoc.commercialTableEggs
      : 0;
  const rawCracked =
    payload.crackedEggs !== undefined
      ? payload.crackedEggs
      : payload.cracked_eggs !== undefined
      ? payload.cracked_eggs
      : existingDoc
      ? existingDoc.crackedEggs
      : 0;
  const rawWaste =
    payload.wasteEggs !== undefined
      ? payload.wasteEggs
      : payload.waste_eggs !== undefined
      ? payload.waste_eggs
      : existingDoc
      ? existingDoc.wasteEggs
      : 0;

  const hatchingEggs = parseEggCategoryInt(rawHatching, 'Hatching eggs');
  const commercialTableEggs = parseEggCategoryInt(rawCommercial, 'Commercial / table eggs');
  const crackedEggs = parseEggCategoryInt(rawCracked, 'Cracked eggs');
  const wasteEggs = parseEggCategoryInt(rawWaste, 'Waste eggs');

  const totalEggs = hatchingEggs + commercialTableEggs + crackedEggs + wasteEggs;

  const remarks =
    payload.remarks !== undefined
      ? String(payload.remarks || '').trim()
      : existingDoc
      ? String(existingDoc.remarks || '').trim()
      : '';

  if (remarks.length > 1000) {
    throw createServiceError('Remarks cannot exceed 1000 characters.', 'VALIDATION_ERROR', 400);
  }

  return {
    hatchingEggs,
    commercialTableEggs,
    crackedEggs,
    wasteEggs,
    totalEggs,
    remarks,
  };
}

async function validateDailyLogRef(companyId, dailyLogId, scopedBranchId = null) {
  if (!dailyLogId || !isValidObjectId(dailyLogId)) {
    throw createServiceError('Valid Daily Shed Performance Log reference is required.', 'VALIDATION_ERROR', 400);
  }

  const dailyLogDoc = await BreederDailyLog.findOne({ _id: dailyLogId, company: companyId }).lean();
  if (!dailyLogDoc) {
    throw createServiceError(
      'Selected Daily Shed Performance Log does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  assertBranchMatchesScope(dailyLogDoc.branch, scopedBranchId);
  return dailyLogDoc;
}

/**
 * Reconciles graded total against collected egg total ONLY if a collected egg total field
 * exists on the referenced Daily Shed Performance Log document.
 * Note: Currently BreederDailyLog does not store a collected egg total field; this helper
 * does not invent one and stays a clean reconciliation check if one is added later.
 */
function reconcileWithDailyLogCollectedTotal(dailyLogDoc, totalEggs) {
  const rawCollected =
    dailyLogDoc?.totalEggsCollected ??
    dailyLogDoc?.totalEggs ??
    dailyLogDoc?.eggsCollected ??
    dailyLogDoc?.collectedEggs;

  if (rawCollected === undefined || rawCollected === null || rawCollected === '') {
    return;
  }
  const collectedTotal = Number(rawCollected);
  if (Number.isFinite(collectedTotal) && totalEggs !== collectedTotal) {
    throw createServiceError(
      `Total graded eggs (${totalEggs}) must reconcile with collected egg total (${collectedTotal}) on daily log ${dailyLogDoc.logNumber}.`,
      'EGG_TOTAL_MISMATCH',
      400
    );
  }
}

function populateEggGradingQuery(query) {
  return query
    .populate('dailyLog', 'logNumber logDate logDateKey status')
    .populate('shed', 'shedCode shedName shedType')
    .populate('flock', 'flockCode flockName lifecycleStage')
    .populate('branch', 'name code')
    .populate('createdBy', 'name email')
    .populate('submittedBy', 'name email')
    .populate('approvedBy', 'name email');
}

export async function listDailyLogOptionsForGrading(companyId, filters = {}) {
  const query = { company: companyId };
  if (filters.branchId && isValidObjectId(filters.branchId)) {
    query.branch = filters.branchId;
  }

  const [dailyLogs, gradedRows] = await Promise.all([
    BreederDailyLog.find(query)
      .select('_id logNumber logDate logDateKey shed flock branch status')
      .populate('shed', 'shedCode shedName shedType')
      .populate('flock', 'flockCode flockName lifecycleStage')
      .populate('branch', 'name code')
      .sort({ logDateKey: -1, createdAt: -1 })
      .limit(200)
      .lean(),
    BreederEggGrading.find({ company: companyId })
      .select('dailyLog eggGradingId')
      .lean(),
  ]);

  const gradedMap = new Map(
    gradedRows.map((row) => [String(row.dailyLog), row.eggGradingId])
  );

  return {
    dailyLogs: dailyLogs.map((log) => ({
      ...log,
      existingEggGradingId: gradedMap.get(String(log._id)) || null,
    })),
  };
}

export async function listEggGradings(companyId, filters = {}) {
  const baseScope = { company: companyId };
  if (filters.branchId && isValidObjectId(filters.branchId)) {
    baseScope.branch = filters.branchId;
  }

  const query = { ...baseScope };

  if (filters.status && ['draft', 'pending_approval', 'approved'].includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }

  const dailyLogId = filters.dailyLogId || filters.dailyLog || filters.shed_log_id;
  if (dailyLogId) {
    if (!isValidObjectId(dailyLogId)) {
      throw createServiceError('Invalid Daily Shed Performance Log filter.', 'INVALID_ID', 400);
    }
    query.dailyLog = dailyLogId;
  }

  const shedId = filters.shedId || filters.shed;
  if (shedId) {
    if (!isValidObjectId(shedId)) {
      throw createServiceError('Invalid Shed filter.', 'INVALID_ID', 400);
    }
    query.shed = shedId;
  }

  const flockId = filters.flockId || filters.flock;
  if (flockId) {
    if (!isValidObjectId(flockId)) {
      throw createServiceError('Invalid Flock filter.', 'INVALID_ID', 400);
    }
    query.flock = flockId;
  }

  if (filters.date) {
    query.logDateKey = parseDateFilterKey(filters.date);
  } else if (filters.fromDate || filters.toDate) {
    query.logDateKey = {};
    if (filters.fromDate) query.logDateKey.$gte = parseDateFilterKey(filters.fromDate);
    if (filters.toDate) query.logDateKey.$lte = parseDateFilterKey(filters.toDate);
  }

  if (filters.search) {
    const trimmed = String(filters.search).trim();
    const regex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ eggGradingId: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [eggGradings, total, draftCount, pendingCount, approvedCount] = await Promise.all([
    populateEggGradingQuery(
      BreederEggGrading.find(query)
        .sort({ logDateKey: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    BreederEggGrading.countDocuments(query),
    BreederEggGrading.countDocuments({ ...baseScope, status: 'draft' }),
    BreederEggGrading.countDocuments({ ...baseScope, status: 'pending_approval' }),
    BreederEggGrading.countDocuments({ ...baseScope, status: 'approved' }),
  ]);

  return {
    eggGradings,
    stats: {
      total: draftCount + pendingCount + approvedCount,
      draft: draftCount,
      pendingApproval: pendingCount,
      approved: approvedCount,
    },
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getEggGradingById(companyId, id, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }
  const doc = await populateEggGradingQuery(
    BreederEggGrading.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Daily egg grading record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch?._id || doc.branch, scopedBranchId);
  return doc;
}

export async function createEggGrading(companyId, payload = {}, userId = null, scopedBranchId = null) {
  const dailyLogId = payload.dailyLog || payload.dailyLogId || payload.shed_log_id;
  const dailyLogDoc = await validateDailyLogRef(companyId, dailyLogId, scopedBranchId);

  const existingDuplicate = await BreederEggGrading.findOne({
    company: companyId,
    dailyLog: dailyLogDoc._id,
  })
    .select('eggGradingId')
    .lean();

  if (existingDuplicate) {
    throw createServiceError(
      `An egg grading record (${existingDuplicate.eggGradingId}) already exists for daily log ${dailyLogDoc.logNumber}.`,
      'DUPLICATE_EGG_GRADING',
      409
    );
  }

  const eggCounts = parseAndComputeEggCounts(payload);
  reconcileWithDailyLogCollectedTotal(dailyLogDoc, eggCounts.totalEggs);

  const branchId = dailyLogDoc.branch || scopedBranchId || null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const eggGradingId = await allocateNextEggGradingId(companyId);
    try {
      const created = await BreederEggGrading.create({
        company: companyId,
        branch: branchId,
        eggGradingId,
        dailyLog: dailyLogDoc._id,
        logDate: dailyLogDoc.logDate,
        logDateKey: dailyLogDoc.logDateKey,
        shed: dailyLogDoc.shed,
        flock: dailyLogDoc.flock,
        ...eggCounts,
        status: 'draft',
        inventorySyncStatus: 'pending_integration',
        inventoryVoucherRef: null,
        createdBy: userId || null,
        updatedBy: userId || null,
      });

      await writeAudit({
        action: 'BREEDER_EGG_GRADING_CREATED',
        targetId: created._id,
        targetName: `${created.eggGradingId} (${dailyLogDoc.logNumber})`,
        companyId,
        userId,
        newValues: created.toObject(),
      });

      return getEggGradingById(companyId, created._id, scopedBranchId);
    } catch (err) {
      if (err?.code === 11000) {
        if (err?.keyPattern?.eggGradingId && attempt < 2) {
          continue;
        }
        throw createServiceError(
          `An egg grading record already exists for daily log ${dailyLogDoc.logNumber}.`,
          'DUPLICATE_EGG_GRADING',
          409
        );
      }
      throw err;
    }
  }

  throw createServiceError('Unable to allocate egg grading ID. Please retry.', 'INTERNAL_ERROR', 500);
}

export async function updateEggGrading(companyId, id, payload = {}, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggGrading.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Daily egg grading record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved egg grading records are locked and cannot be edited.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval egg grading records cannot be edited.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }
  if (payload.status !== undefined && payload.status !== 'draft') {
    throw createServiceError(
      'Status cannot be changed directly via edit. Use Submit or Approve instead.',
      'INVALID_WORKFLOW_TRANSITION',
      400
    );
  }

  const oldSnapshot = doc.toObject();
  const nextDailyLogId = payload.dailyLog ?? payload.dailyLogId ?? payload.shed_log_id ?? doc.dailyLog;
  const dailyLogDoc = await validateDailyLogRef(companyId, nextDailyLogId, scopedBranchId);

  if (String(dailyLogDoc._id) !== String(doc.dailyLog)) {
    const duplicateForTargetLog = await BreederEggGrading.findOne({
      company: companyId,
      dailyLog: dailyLogDoc._id,
      _id: { $ne: doc._id },
    })
      .select('eggGradingId')
      .lean();

    if (duplicateForTargetLog) {
      throw createServiceError(
        `An egg grading record (${duplicateForTargetLog.eggGradingId}) already exists for daily log ${dailyLogDoc.logNumber}.`,
        'DUPLICATE_EGG_GRADING',
        409
      );
    }
  }

  const eggCounts = parseAndComputeEggCounts(payload, doc);
  reconcileWithDailyLogCollectedTotal(dailyLogDoc, eggCounts.totalEggs);

  doc.dailyLog = dailyLogDoc._id;
  doc.logDate = dailyLogDoc.logDate;
  doc.logDateKey = dailyLogDoc.logDateKey;
  doc.shed = dailyLogDoc.shed;
  doc.flock = dailyLogDoc.flock;
  doc.branch = dailyLogDoc.branch || scopedBranchId || null;
  doc.hatchingEggs = eggCounts.hatchingEggs;
  doc.commercialTableEggs = eggCounts.commercialTableEggs;
  doc.crackedEggs = eggCounts.crackedEggs;
  doc.wasteEggs = eggCounts.wasteEggs;
  doc.totalEggs = eggCounts.totalEggs;
  doc.remarks = eggCounts.remarks;
  doc.updatedBy = userId || null;

  await doc.save();

  await writeAudit({
    action: 'BREEDER_EGG_GRADING_UPDATED',
    targetId: doc._id,
    targetName: `${doc.eggGradingId} (${dailyLogDoc.logNumber})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getEggGradingById(companyId, doc._id, scopedBranchId);
}

export async function submitEggGrading(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggGrading.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Daily egg grading record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This egg grading record is already approved.', 'ALREADY_APPROVED', 409);
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError('This egg grading record is already pending approval.', 'ALREADY_SUBMITTED', 409);
  }

  const dailyLogDoc = await validateDailyLogRef(companyId, doc.dailyLog, scopedBranchId);
  reconcileWithDailyLogCollectedTotal(dailyLogDoc, doc.totalEggs);

  const oldSnapshot = doc.toObject();
  doc.status = 'pending_approval';
  doc.submittedBy = userId || null;
  doc.submittedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_EGG_GRADING_SUBMITTED',
    targetId: doc._id,
    targetName: doc.eggGradingId,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getEggGradingById(companyId, doc._id, scopedBranchId);
}

export async function approveEggGrading(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggGrading.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Daily egg grading record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This egg grading record is already approved.', 'ALREADY_APPROVED', 409);
  }

  const dailyLogDoc = await validateDailyLogRef(companyId, doc.dailyLog, scopedBranchId);
  reconcileWithDailyLogCollectedTotal(dailyLogDoc, doc.totalEggs);

  const oldSnapshot = doc.toObject();
  doc.status = 'approved';
  doc.approvedBy = userId || null;
  doc.approvedAt = new Date();
  doc.updatedBy = userId || null;

  // Documented no-op hook for future Inventory integration (never creates egg stock or JVs)
  const hookResult = await notifyInventoryOnEggGradingApproval({
    companyId: String(companyId),
    branchId: doc.branch ? String(doc.branch) : null,
    eggGradingObjectId: String(doc._id),
    eggGradingId: doc.eggGradingId,
    dailyLogId: String(doc.dailyLog),
    logDate: doc.logDate,
    logDateKey: doc.logDateKey,
    shedId: String(doc.shed),
    flockId: String(doc.flock),
    hatchingEggs: doc.hatchingEggs,
    commercialTableEggs: doc.commercialTableEggs,
    crackedEggs: doc.crackedEggs,
    wasteEggs: doc.wasteEggs,
    totalEggs: doc.totalEggs,
    approvedByUserId: userId ? String(userId) : null,
  });

  doc.inventorySyncStatus = hookResult?.inventorySyncStatus || 'pending_integration';
  doc.inventoryVoucherRef = hookResult?.inventoryVoucherId || null;

  await doc.save();

  await writeAudit({
    action: 'BREEDER_EGG_GRADING_APPROVED',
    targetId: doc._id,
    targetName: doc.eggGradingId,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getEggGradingById(companyId, doc._id, scopedBranchId);
}

export async function deleteEggGrading(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg grading ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggGrading.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Daily egg grading record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved egg grading records cannot be deleted.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval egg grading records cannot be deleted.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }

  const oldSnapshot = doc.toObject();
  await BreederEggGrading.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'BREEDER_EGG_GRADING_DELETED',
    targetId: doc._id,
    targetName: doc.eggGradingId,
    companyId,
    userId,
    oldValues: oldSnapshot,
  });

  return { deleted: true, _id: String(id) };
}
