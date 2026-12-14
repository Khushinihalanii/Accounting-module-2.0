import mongoose from 'mongoose';
import BreederShedFeedDetail, {
  FEED_QUANTITY_UNITS,
  FEEDING_SHIFTS,
} from '../models/BreederShedFeedDetail.js';
import BreederDailyLog from '../models/BreederDailyLog.js';
import StockItem from '../models/StockItem.js';
import Warehouse from '../models/Warehouse.js';
import AuditLog from '../models/AuditLog.js';
import {
  parseSelectedDateParam,
  formatLocalDateKey,
} from './breederDashboardService.js';
import { notifyInventoryOnFeedApproval } from './breederFeedInventoryInterface.js';

function createServiceError(message, code = 'BREEDER_FEED_DETAIL_ERROR', statusCode = 400, details = null) {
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
      targetType: 'BreederShedFeedDetail',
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

async function allocateNextFeedNumber(companyId) {
  const existing = await BreederShedFeedDetail.find({ company: companyId })
    .select('feedEntryNumber')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  let maxNum = 0;
  for (const row of existing) {
    const match = /^FED-(\d+)$/i.exec(String(row.feedEntryNumber || '').trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `FED-${String(maxNum + 1).padStart(4, '0')}`;
}

async function validateDailyLogRef(companyId, dailyLogId, scopedBranchId = null) {
  if (!dailyLogId || !isValidObjectId(dailyLogId)) {
    throw createServiceError('Valid Daily Shed Performance Log reference is required.', 'VALIDATION_ERROR', 400);
  }
  const dailyLogDoc = await BreederDailyLog.findOne({ _id: dailyLogId, company: companyId })
    .select('_id logNumber logDate logDateKey shed flock branch status')
    .lean();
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

async function validateFeedItemAndGodown(companyId, feedItemId, godownId, scopedBranchId = null) {
  if (!feedItemId || !isValidObjectId(feedItemId)) {
    throw createServiceError('Valid Feed Item reference is required.', 'VALIDATION_ERROR', 400);
  }
  if (!godownId || !isValidObjectId(godownId)) {
    throw createServiceError('Valid Godown / Warehouse reference is required.', 'VALIDATION_ERROR', 400);
  }

  const [feedItemDoc, godownDoc] = await Promise.all([
    StockItem.findOne({ _id: feedItemId, company: companyId }).select('_id name code status'),
    Warehouse.findOne({ _id: godownId, company: companyId }).select('_id name code branch status'),
  ]);

  if (!feedItemDoc) {
    throw createServiceError(
      'Selected Feed Item does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (feedItemDoc.status === 'inactive') {
    throw createServiceError(
      `Feed Item ${feedItemDoc.code} is inactive and cannot be selected.`,
      'INACTIVE_MASTER',
      400
    );
  }

  if (!godownDoc) {
    throw createServiceError(
      'Selected Godown / Warehouse does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (godownDoc.status === 'inactive') {
    throw createServiceError(
      `Godown ${godownDoc.code} is inactive and cannot be selected.`,
      'INACTIVE_MASTER',
      400
    );
  }
  assertBranchMatchesScope(godownDoc.branch, scopedBranchId);

  return { feedItemDoc, godownDoc };
}

function validateLineValues(payload = {}) {
  const qty = Number(payload.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw createServiceError('Feed quantity must be greater than zero.', 'VALIDATION_ERROR', 400);
  }

  const unit = String(payload.unit || 'Kg').trim();
  if (!FEED_QUANTITY_UNITS.includes(unit)) {
    throw createServiceError(
      `Unit must be one of: ${FEED_QUANTITY_UNITS.join(', ')}.`,
      'VALIDATION_ERROR',
      400
    );
  }

  const feedingShift = String(payload.feedingShift || 'Full Day').trim();
  if (!FEEDING_SHIFTS.includes(feedingShift)) {
    throw createServiceError(
      `Feeding shift must be one of: ${FEEDING_SHIFTS.join(', ')}.`,
      'VALIDATION_ERROR',
      400
    );
  }

  const remarks = String(payload.remarks || '').trim();
  if (remarks.length > 1000) {
    throw createServiceError('Remarks cannot exceed 1000 characters.', 'VALIDATION_ERROR', 400);
  }

  return {
    quantity: Math.round(qty * 1000) / 1000,
    unit,
    feedingShift,
    remarks,
  };
}

function populateFeedDetailQuery(query) {
  return query
    .populate('dailyLog', 'logNumber logDate logDateKey status')
    .populate('shed', 'shedCode shedName shedType')
    .populate('flock', 'flockCode flockName lifecycleStage')
    .populate('feedItem', 'name code status')
    .populate('godown', 'name code status')
    .populate('branch', 'name code')
    .populate('createdBy', 'name email')
    .populate('submittedBy', 'name email')
    .populate('approvedBy', 'name email');
}

export async function listFeedDetails(companyId, filters = {}) {
  const baseScope = { company: companyId };
  if (filters.branchId && isValidObjectId(filters.branchId)) {
    baseScope.branch = filters.branchId;
  }

  const query = { ...baseScope };

  if (filters.status && ['draft', 'pending_approval', 'approved'].includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }

  const dailyLogId = filters.dailyLogId || filters.dailyLog;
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

  const feedItemId = filters.feedItemId || filters.feedItem;
  if (feedItemId) {
    if (!isValidObjectId(feedItemId)) {
      throw createServiceError('Invalid Feed Item filter.', 'INVALID_ID', 400);
    }
    query.feedItem = feedItemId;
  }

  const godownId = filters.godownId || filters.godown;
  if (godownId) {
    if (!isValidObjectId(godownId)) {
      throw createServiceError('Invalid Godown filter.', 'INVALID_ID', 400);
    }
    query.godown = godownId;
  }

  if (filters.feedingShift && FEEDING_SHIFTS.includes(filters.feedingShift)) {
    query.feedingShift = filters.feedingShift;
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
    query.$or = [{ feedEntryNumber: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [feedDetails, total, draftCount, pendingCount, approvedCount] = await Promise.all([
    populateFeedDetailQuery(
      BreederShedFeedDetail.find(query)
        .sort({ logDateKey: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    BreederShedFeedDetail.countDocuments(query),
    BreederShedFeedDetail.countDocuments({ ...baseScope, status: 'draft' }),
    BreederShedFeedDetail.countDocuments({ ...baseScope, status: 'pending_approval' }),
    BreederShedFeedDetail.countDocuments({ ...baseScope, status: 'approved' }),
  ]);

  return {
    feedDetails,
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

export async function getFeedDetailById(companyId, id, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid feed detail ID.', 'INVALID_ID', 400);
  }
  const doc = await populateFeedDetailQuery(
    BreederShedFeedDetail.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Shed daily feed detail record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch?._id || doc.branch, scopedBranchId);
  return doc;
}

async function persistSingleFeedRecord({
  companyId,
  dailyLogDoc,
  feedItemDoc,
  godownDoc,
  lineValues,
  userId,
  scopedBranchId,
}) {
  const branchId = dailyLogDoc.branch || godownDoc.branch || scopedBranchId || null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const feedEntryNumber = await allocateNextFeedNumber(companyId);
    try {
      const created = await BreederShedFeedDetail.create({
        company: companyId,
        branch: branchId,
        feedEntryNumber,
        dailyLog: dailyLogDoc._id,
        logDate: dailyLogDoc.logDate,
        logDateKey: dailyLogDoc.logDateKey,
        shed: dailyLogDoc.shed,
        flock: dailyLogDoc.flock,
        feedItem: feedItemDoc._id,
        godown: godownDoc._id,
        ...lineValues,
        status: 'draft',
        inventorySyncStatus: 'pending_integration',
        inventoryVoucherRef: null,
        createdBy: userId || null,
        updatedBy: userId || null,
      });

      await writeAudit({
        action: 'BREEDER_FEED_DETAIL_CREATED',
        targetId: created._id,
        targetName: `${created.feedEntryNumber} (${dailyLogDoc.logNumber})`,
        companyId,
        userId,
        newValues: created.toObject(),
      });

      return created;
    } catch (err) {
      if (err?.code === 11000 && err?.keyPattern?.feedEntryNumber && attempt < 2) {
        continue;
      }
      throw err;
    }
  }
  throw createServiceError('Unable to allocate feed entry number. Please retry.', 'INTERNAL_ERROR', 500);
}

export async function createFeedDetail(companyId, payload = {}, userId = null, scopedBranchId = null) {
  const dailyLogId = payload.dailyLog || payload.dailyLogId;
  const feedItemId = payload.feedItem || payload.feedItemId;
  const godownId = payload.godown || payload.godownId || payload.warehouse || payload.warehouseId;

  const dailyLogDoc = await validateDailyLogRef(companyId, dailyLogId, scopedBranchId);
  const { feedItemDoc, godownDoc } = await validateFeedItemAndGodown(
    companyId,
    feedItemId,
    godownId,
    scopedBranchId
  );
  const lineValues = validateLineValues(payload);

  const created = await persistSingleFeedRecord({
    companyId,
    dailyLogDoc,
    feedItemDoc,
    godownDoc,
    lineValues,
    userId,
    scopedBranchId,
  });

  return getFeedDetailById(companyId, created._id, scopedBranchId);
}

export async function createFeedDetailsBatch(companyId, payload = {}, userId = null, scopedBranchId = null) {
  const dailyLogId = payload.dailyLog || payload.dailyLogId;
  const lines = Array.isArray(payload.lines) ? payload.lines : [];

  if (lines.length === 0) {
    throw createServiceError('At least one feed detail line is required.', 'VALIDATION_ERROR', 400);
  }
  if (lines.length > 50) {
    throw createServiceError('Cannot create more than 50 feed lines in one batch.', 'VALIDATION_ERROR', 400);
  }

  const dailyLogDoc = await validateDailyLogRef(companyId, dailyLogId, scopedBranchId);

  // Validate all lines up front before persisting any record
  const validatedLines = [];
  for (const row of lines) {
    const feedItemId = row.feedItem || row.feedItemId;
    const godownId = row.godown || row.godownId || row.warehouse || row.warehouseId;
    const { feedItemDoc, godownDoc } = await validateFeedItemAndGodown(
      companyId,
      feedItemId,
      godownId,
      scopedBranchId
    );
    const lineValues = validateLineValues(row);
    validatedLines.push({ feedItemDoc, godownDoc, lineValues });
  }

  const createdIds = [];
  for (const item of validatedLines) {
    const created = await persistSingleFeedRecord({
      companyId,
      dailyLogDoc,
      feedItemDoc: item.feedItemDoc,
      godownDoc: item.godownDoc,
      lineValues: item.lineValues,
      userId,
      scopedBranchId,
    });
    createdIds.push(created._id);
  }

  const createdDocs = await Promise.all(
    createdIds.map((id) => getFeedDetailById(companyId, id, scopedBranchId))
  );
  return { feedDetails: createdDocs, count: createdDocs.length };
}

export async function updateFeedDetail(companyId, id, payload = {}, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid feed detail ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederShedFeedDetail.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Shed daily feed detail record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved feed detail records are locked and cannot be edited.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval feed detail records cannot be edited.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }
  if (payload.status !== undefined && payload.status !== 'draft') {
    throw createServiceError(
      'Status cannot be changed directly via edit. Use the Submit or Approve action instead.',
      'INVALID_WORKFLOW_TRANSITION',
      400
    );
  }

  const oldSnapshot = doc.toObject();

  const nextDailyLogId = payload.dailyLog ?? payload.dailyLogId ?? doc.dailyLog;
  const nextFeedItemId = payload.feedItem ?? payload.feedItemId ?? doc.feedItem;
  const nextGodownId = payload.godown ?? payload.godownId ?? payload.warehouse ?? payload.warehouseId ?? doc.godown;

  const dailyLogDoc = await validateDailyLogRef(companyId, nextDailyLogId, scopedBranchId);
  const { feedItemDoc, godownDoc } = await validateFeedItemAndGodown(
    companyId,
    nextFeedItemId,
    nextGodownId,
    scopedBranchId
  );

  const lineValues = validateLineValues({
    quantity: payload.quantity !== undefined ? payload.quantity : doc.quantity,
    unit: payload.unit !== undefined ? payload.unit : doc.unit,
    feedingShift: payload.feedingShift !== undefined ? payload.feedingShift : doc.feedingShift,
    remarks: payload.remarks !== undefined ? payload.remarks : doc.remarks,
  });

  doc.dailyLog = dailyLogDoc._id;
  doc.logDate = dailyLogDoc.logDate;
  doc.logDateKey = dailyLogDoc.logDateKey;
  doc.shed = dailyLogDoc.shed;
  doc.flock = dailyLogDoc.flock;
  doc.branch = dailyLogDoc.branch || godownDoc.branch || scopedBranchId || null;
  doc.feedItem = feedItemDoc._id;
  doc.godown = godownDoc._id;
  doc.quantity = lineValues.quantity;
  doc.unit = lineValues.unit;
  doc.feedingShift = lineValues.feedingShift;
  doc.remarks = lineValues.remarks;
  doc.updatedBy = userId || null;

  await doc.save();

  await writeAudit({
    action: 'BREEDER_FEED_DETAIL_UPDATED',
    targetId: doc._id,
    targetName: `${doc.feedEntryNumber} (${dailyLogDoc.logNumber})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getFeedDetailById(companyId, doc._id, scopedBranchId);
}

export async function submitFeedDetail(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid feed detail ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederShedFeedDetail.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Shed daily feed detail record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This feed detail record is already approved.', 'ALREADY_APPROVED', 409);
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError('This feed detail record is already pending approval.', 'ALREADY_SUBMITTED', 409);
  }

  await validateDailyLogRef(companyId, doc.dailyLog, scopedBranchId);
  await validateFeedItemAndGodown(companyId, doc.feedItem, doc.godown, scopedBranchId);

  const oldSnapshot = doc.toObject();
  doc.status = 'pending_approval';
  doc.submittedBy = userId || null;
  doc.submittedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_FEED_DETAIL_SUBMITTED',
    targetId: doc._id,
    targetName: doc.feedEntryNumber,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getFeedDetailById(companyId, doc._id, scopedBranchId);
}

export async function approveFeedDetail(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid feed detail ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederShedFeedDetail.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Shed daily feed detail record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This feed detail record is already approved.', 'ALREADY_APPROVED', 409);
  }

  await validateDailyLogRef(companyId, doc.dailyLog, scopedBranchId);
  await validateFeedItemAndGodown(companyId, doc.feedItem, doc.godown, scopedBranchId);

  const oldSnapshot = doc.toObject();
  doc.status = 'approved';
  doc.approvedBy = userId || null;
  doc.approvedAt = new Date();
  doc.updatedBy = userId || null;

  // Documented no-op hook for future Inventory integration (never modifies stock)
  const hookResult = await notifyInventoryOnFeedApproval({
    companyId: String(companyId),
    branchId: doc.branch ? String(doc.branch) : null,
    feedDetailId: String(doc._id),
    feedEntryNumber: doc.feedEntryNumber,
    dailyLogId: String(doc.dailyLog),
    logDate: doc.logDate,
    logDateKey: doc.logDateKey,
    shedId: String(doc.shed),
    flockId: String(doc.flock),
    feedItemId: String(doc.feedItem),
    godownId: String(doc.godown),
    quantity: doc.quantity,
    unit: doc.unit,
    approvedByUserId: userId ? String(userId) : null,
  });

  doc.inventorySyncStatus = hookResult?.inventorySyncStatus || 'pending_integration';
  doc.inventoryVoucherRef = hookResult?.inventoryVoucherId || null;

  await doc.save();

  await writeAudit({
    action: 'BREEDER_FEED_DETAIL_APPROVED',
    targetId: doc._id,
    targetName: doc.feedEntryNumber,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getFeedDetailById(companyId, doc._id, scopedBranchId);
}

export async function deleteFeedDetail(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid feed detail ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederShedFeedDetail.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Shed daily feed detail record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved feed detail records cannot be deleted.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval feed detail records cannot be deleted.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }

  const oldSnapshot = doc.toObject();
  await BreederShedFeedDetail.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'BREEDER_FEED_DETAIL_DELETED',
    targetId: doc._id,
    targetName: doc.feedEntryNumber,
    companyId,
    userId,
    oldValues: oldSnapshot,
  });

  return { deleted: true, _id: String(id) };
}
