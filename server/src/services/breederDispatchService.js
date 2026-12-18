import mongoose from 'mongoose';
import BreederEggDispatch from '../models/BreederEggDispatch.js';
import BreederFlock from '../models/BreederFlock.js';
import Branch from '../models/Branch.js';
import AuditLog from '../models/AuditLog.js';
import {
  parseSelectedDateParam,
  formatLocalDateKey,
} from './breederDashboardService.js';
import { notifyInventoryOnDispatchApproval } from './breederDispatchInventoryInterface.js';

function createServiceError(message, code = 'BREEDER_DISPATCH_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function isValidObjectId(value) {
  return Boolean(value && mongoose.Types.ObjectId.isValid(String(value)));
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

function parseRequiredDate(rawDate, fieldLabel) {
  if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
    throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
  }

  const rawStr = String(rawDate).trim();
  let dateKey;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawStr)) {
    dateKey = parseSelectedDateParam(rawStr);
  } else {
    const parsed = new Date(rawStr);
    if (Number.isNaN(parsed.getTime())) {
      throw createServiceError(`${fieldLabel} must be a valid date (YYYY-MM-DD).`, 'VALIDATION_ERROR', 400);
    }
    dateKey = parseSelectedDateParam(formatLocalDateKey(parsed));
  }

  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  return {
    date: new Date(y, m - 1, d, 12, 0, 0, 0),
    dateKey,
  };
}

function parseStrictInteger(rawValue, fieldLabel, { min = 0, nullable = false } = {}) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    if (nullable) return null;
    throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
  }
  if (typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    throw createServiceError(`${fieldLabel} must be a whole integer.`, 'VALIDATION_ERROR', 400);
  }
  if (typeof rawValue === 'string') {
    const trimmed = rawValue.trim();
    if (/^-?\d+\.\d+$/.test(trimmed)) {
      throw createServiceError(`${fieldLabel} cannot contain decimal values.`, 'VALIDATION_ERROR', 400);
    }
    if (!/^-?\d+$/.test(trimmed)) {
      throw createServiceError(`${fieldLabel} must be a whole integer.`, 'VALIDATION_ERROR', 400);
    }
    const parsed = Number.parseInt(trimmed, 10);
    if (parsed < min) {
      throw createServiceError(
        min === 1
          ? `${fieldLabel} must be a positive integer greater than zero.`
          : `${fieldLabel} cannot be negative.`,
        'VALIDATION_ERROR',
        400
      );
    }
    return parsed;
  }
  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) {
      throw createServiceError(`${fieldLabel} must be a valid integer.`, 'VALIDATION_ERROR', 400);
    }
    if (!Number.isInteger(rawValue)) {
      throw createServiceError(`${fieldLabel} cannot contain decimal values.`, 'VALIDATION_ERROR', 400);
    }
    if (rawValue < min) {
      throw createServiceError(
        min === 1
          ? `${fieldLabel} must be a positive integer greater than zero.`
          : `${fieldLabel} cannot be negative.`,
        'VALIDATION_ERROR',
        400
      );
    }
    return rawValue;
  }
  throw createServiceError(`${fieldLabel} must be a whole integer.`, 'VALIDATION_ERROR', 400);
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
      targetType: 'BreederEggDispatch',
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

async function allocateNextDispatchId(companyId) {
  const existing = await BreederEggDispatch.find({ company: companyId })
    .select('dispatchId')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  let maxNum = 0;
  for (const row of existing) {
    const match = /^DSP-(\d+)$/i.exec(String(row.dispatchId || '').trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `DSP-${String(maxNum + 1).padStart(4, '0')}`;
}

async function validateFlockAndDestinationBranch(
  companyId,
  flockId,
  destinationBranchId,
  scopedBranchId = null
) {
  if (!flockId || !isValidObjectId(flockId)) {
    throw createServiceError('Valid Flock / Batch reference is required.', 'VALIDATION_ERROR', 400);
  }
  if (!destinationBranchId || !isValidObjectId(destinationBranchId)) {
    throw createServiceError('Valid Destination Hatchery / Branch reference is required.', 'VALIDATION_ERROR', 400);
  }

  const [flockDoc, destBranchDoc] = await Promise.all([
    BreederFlock.findOne({ _id: flockId, company: companyId })
      .select('_id branch shed currentSheds flockCode flockName lifecycleStage status')
      .lean(),
    Branch.findOne({ _id: destinationBranchId, company: companyId })
      .select('_id name code status')
      .lean(),
  ]);

  if (!flockDoc) {
    throw createServiceError(
      'Selected Flock / Batch does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (flockDoc.status !== 'active') {
    throw createServiceError(
      `Flock ${flockDoc.flockCode} is ${flockDoc.status} and cannot create dispatches.`,
      'FLOCK_INACTIVE',
      400
    );
  }
  assertBranchMatchesScope(flockDoc.branch, scopedBranchId);

  if (!destBranchDoc) {
    throw createServiceError(
      'Selected Destination Hatchery / Branch does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (destBranchDoc.status === 'inactive') {
    throw createServiceError(
      `Destination Branch ${destBranchDoc.code} is inactive and cannot be selected.`,
      'INACTIVE_MASTER',
      400
    );
  }

  const primaryShedId = flockDoc.shed || flockDoc.currentSheds?.[0]?.shed || null;
  return { flockDoc, destBranchDoc, primaryShedId };
}

function attachDispatchAliases(doc) {
  if (!doc) return doc;
  const dispatched = Number(doc.quantityDispatched || 0);
  const received = doc.quantityReceived !== null && doc.quantityReceived !== undefined ? Number(doc.quantityReceived) : null;
  const breakage = doc.transitBreakage !== null && doc.transitBreakage !== undefined ? Number(doc.transitBreakage) : null;
  const accounted = (received ?? 0) + (breakage ?? 0);
  return {
    ...doc,
    transit_breakage: breakage,
    breakageCount: breakage,
    pendingReconciliation: doc.reconciliationCompleted ? 0 : Math.max(0, dispatched - accounted),
  };
}

function populateDispatchQuery(query) {
  return query
    .populate('flock', 'flockCode flockName lifecycleStage status')
    .populate('shed', 'shedCode shedName shedType')
    .populate('destinationBranch', 'name code status')
    .populate('branch', 'name code')
    .populate('createdBy', 'name email')
    .populate('submittedBy', 'name email')
    .populate('approvedBy', 'name email');
}

export async function listDispatchMasterOptions(companyId, filters = {}) {
  const flockQuery = { company: companyId };
  if (filters.branchId && isValidObjectId(filters.branchId)) {
    flockQuery.branch = filters.branchId;
  }

  const [flocks, branches] = await Promise.all([
    BreederFlock.find(flockQuery)
      .select('_id flockCode flockName lifecycleStage status shed branch currentSheds')
      .populate('shed', 'shedCode shedName')
      .sort({ status: 1, flockCode: 1 })
      .limit(200)
      .lean(),
    Branch.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code status')
      .sort({ name: 1 })
      .lean(),
  ]);

  return { flocks, branches };
}

export async function listDispatches(companyId, filters = {}) {
  const baseScope = { company: companyId };
  if (filters.branchId && isValidObjectId(filters.branchId)) {
    baseScope.branch = filters.branchId;
  }

  const query = { ...baseScope };

  if (filters.status && ['draft', 'pending_approval', 'approved'].includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }

  const flockId = filters.flockId || filters.flock || filters.flock_batch_id;
  if (flockId) {
    if (!isValidObjectId(flockId)) {
      throw createServiceError('Invalid Flock filter.', 'INVALID_ID', 400);
    }
    query.flock = flockId;
  }

  const destBranchId = filters.destinationBranchId || filters.destinationBranch;
  if (destBranchId) {
    if (!isValidObjectId(destBranchId)) {
      throw createServiceError('Invalid Destination Branch filter.', 'INVALID_ID', 400);
    }
    query.destinationBranch = destBranchId;
  }

  if (filters.date) {
    query.dispatchDateKey = parseRequiredDate(filters.date, 'Dispatch date filter').dateKey;
  } else if (filters.fromDate || filters.toDate) {
    query.dispatchDateKey = {};
    if (filters.fromDate) query.dispatchDateKey.$gte = parseRequiredDate(filters.fromDate, 'From date').dateKey;
    if (filters.toDate) query.dispatchDateKey.$lte = parseRequiredDate(filters.toDate, 'To date').dateKey;
  }

  if (filters.search) {
    const trimmed = String(filters.search).trim();
    const regex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ dispatchId: regex }, { challanRef: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [dispatches, total, draftCount, pendingCount, approvedCount] = await Promise.all([
    populateDispatchQuery(
      BreederEggDispatch.find(query)
        .sort({ dispatchDateKey: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    BreederEggDispatch.countDocuments(query),
    BreederEggDispatch.countDocuments({ ...baseScope, status: 'draft' }),
    BreederEggDispatch.countDocuments({ ...baseScope, status: 'pending_approval' }),
    BreederEggDispatch.countDocuments({ ...baseScope, status: 'approved' }),
  ]);

  return {
    dispatches: dispatches.map(attachDispatchAliases),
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

export async function getDispatchById(companyId, id, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid dispatch ID.', 'INVALID_ID', 400);
  }
  const doc = await populateDispatchQuery(
    BreederEggDispatch.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Hatching egg dispatch record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch?._id || doc.branch, scopedBranchId);
  return attachDispatchAliases(doc);
}

export async function createDispatch(companyId, payload = {}, userId = null, scopedBranchId = null) {
  const flockId = payload.flock || payload.flockId || payload.flock_batch_id;
  const destBranchId =
    payload.destinationBranch || payload.destinationBranchId || payload.destination_branch_id;

  // Receiving / reconciliation quantities cannot be recorded without an existing saved dispatch record
  const rawReceived = payload.quantityReceived ?? payload.quantity_received;
  const rawBreakage = payload.transitBreakage ?? payload.transit_breakage ?? payload.breakageCount;
  const hasReceivingInput =
    (rawReceived !== undefined && rawReceived !== null && String(rawReceived).trim() !== '') ||
    (rawBreakage !== undefined && rawBreakage !== null && String(rawBreakage).trim() !== '');

  if (hasReceivingInput) {
    throw createServiceError(
      'Quantity received and breakage count cannot be entered before a dispatch record exists.',
      'VALIDATION_ERROR',
      400
    );
  }

  const { flockDoc, destBranchDoc, primaryShedId } = await validateFlockAndDestinationBranch(
    companyId,
    flockId,
    destBranchId,
    scopedBranchId
  );

  const { date: dispatchDate, dateKey: dispatchDateKey } = parseRequiredDate(
    payload.dispatchDate ?? payload.dispatch_date,
    'Dispatch date'
  );
  const quantityDispatched = parseStrictInteger(
    payload.quantityDispatched ?? payload.quantity_dispatched,
    'Quantity dispatched',
    { min: 1, nullable: false }
  );

  const challanRef = String(payload.challanRef ?? payload.challan_ref ?? payload.qrReference ?? '')
    .trim()
    .toUpperCase();
  if (challanRef.length > 100) {
    throw createServiceError('Challan / QR reference cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
  }

  if (challanRef) {
    const dupChallan = await BreederEggDispatch.findOne({
      company: companyId,
      challanRef,
    })
      .select('dispatchId')
      .lean();
    if (dupChallan) {
      throw createServiceError(
        `Challan / QR reference "${challanRef}" is already used on dispatch ${dupChallan.dispatchId}.`,
        'DUPLICATE_CHALLAN_REF',
        409
      );
    }
  }

  const remarks = String(payload.remarks || '').trim();
  if (remarks.length > 1000) {
    throw createServiceError('Remarks cannot exceed 1000 characters.', 'VALIDATION_ERROR', 400);
  }

  const branchId = flockDoc.branch || scopedBranchId || null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const dispatchId = await allocateNextDispatchId(companyId);
    try {
      const created = await BreederEggDispatch.create({
        company: companyId,
        branch: branchId,
        dispatchId,
        flock: flockDoc._id,
        shed: primaryShedId,
        destinationBranch: destBranchDoc._id,
        dispatchDate,
        dispatchDateKey,
        quantityDispatched,
        challanRef,
        quantityReceived: null,
        transitBreakage: null,
        remarks,
        status: 'draft',
        inventorySyncStatus: 'pending_integration',
        inventoryVoucherRef: null,
        createdBy: userId || null,
        updatedBy: userId || null,
      });

      await writeAudit({
        action: 'BREEDER_DISPATCH_CREATED',
        targetId: created._id,
        targetName: `${created.dispatchId} (${flockDoc.flockCode} -> ${destBranchDoc.code})`,
        companyId,
        userId,
        newValues: created.toObject(),
      });

      return getDispatchById(companyId, created._id, scopedBranchId);
    } catch (err) {
      if (err?.code === 11000) {
        if (err?.keyPattern?.dispatchId && attempt < 2) {
          continue;
        }
        if (err?.keyPattern?.challanRef) {
          throw createServiceError(
            `Challan / QR reference "${challanRef}" already exists.`,
            'DUPLICATE_CHALLAN_REF',
            409
          );
        }
      }
      throw err;
    }
  }

  throw createServiceError('Unable to allocate dispatch ID. Please retry.', 'INTERNAL_ERROR', 500);
}

export async function updateDispatch(companyId, id, payload = {}, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid dispatch ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggDispatch.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatching egg dispatch record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved dispatch records are locked and cannot be edited.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval dispatch records cannot be edited.',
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
  const nextFlockId = payload.flock ?? payload.flockId ?? payload.flock_batch_id ?? doc.flock;
  const nextDestBranchId =
    payload.destinationBranch ??
    payload.destinationBranchId ??
    payload.destination_branch_id ??
    doc.destinationBranch;

  const { flockDoc, destBranchDoc, primaryShedId } = await validateFlockAndDestinationBranch(
    companyId,
    nextFlockId,
    nextDestBranchId,
    scopedBranchId
  );

  const { date: dispatchDate, dateKey: dispatchDateKey } = parseRequiredDate(
    payload.dispatchDate ?? payload.dispatch_date ?? doc.dispatchDateKey,
    'Dispatch date'
  );
  const quantityDispatched = parseStrictInteger(
    payload.quantityDispatched ?? payload.quantity_dispatched ?? doc.quantityDispatched,
    'Quantity dispatched',
    { min: 1, nullable: false }
  );

  const nextChallanRef = String(
    payload.challanRef ?? payload.challan_ref ?? payload.qrReference ?? doc.challanRef ?? ''
  )
    .trim()
    .toUpperCase();
  if (nextChallanRef.length > 100) {
    throw createServiceError('Challan / QR reference cannot exceed 100 characters.', 'VALIDATION_ERROR', 400);
  }

  if (nextChallanRef) {
    const dupChallan = await BreederEggDispatch.findOne({
      company: companyId,
      challanRef: nextChallanRef,
      _id: { $ne: doc._id },
    })
      .select('dispatchId')
      .lean();
    if (dupChallan) {
      throw createServiceError(
        `Challan / QR reference "${nextChallanRef}" is already used on dispatch ${dupChallan.dispatchId}.`,
        'DUPLICATE_CHALLAN_REF',
        409
      );
    }
  }

  const rawReceived =
    payload.quantityReceived !== undefined
      ? payload.quantityReceived
      : payload.quantity_received !== undefined
      ? payload.quantity_received
      : doc.quantityReceived;
  const rawBreakage =
    payload.transitBreakage !== undefined
      ? payload.transitBreakage
      : payload.transit_breakage !== undefined
      ? payload.transit_breakage
      : payload.breakageCount !== undefined
      ? payload.breakageCount
      : doc.transitBreakage;

  const quantityReceived = parseStrictInteger(rawReceived, 'Quantity received', {
    min: 0,
    nullable: true,
  });
  const transitBreakage = parseStrictInteger(rawBreakage, 'Breakage count (transit breakage)', {
    min: 0,
    nullable: true,
  });

  const bothEntered = quantityReceived !== null && transitBreakage !== null;
  const explicitComplete = payload.reconciliationCompleted === true;

  if (explicitComplete && !bothEntered) {
    throw createServiceError(
      'Both Quantity Received and Breakage Count must be entered to complete reconciliation.',
      'VALIDATION_ERROR',
      400
    );
  }

  if (bothEntered || explicitComplete) {
    const reconciledTotal = quantityReceived + transitBreakage;
    if (reconciledTotal !== quantityDispatched) {
      throw createServiceError(
        `When reconciliation is completed, Quantity Received (${quantityReceived}) + Breakage Count (${transitBreakage}) = ${reconciledTotal} must equal Quantity Dispatched (${quantityDispatched}).`,
        'VALIDATION_ERROR',
        400
      );
    }
  } else if (quantityReceived !== null || transitBreakage !== null) {
    const partialTotal = (quantityReceived ?? 0) + (transitBreakage ?? 0);
    if (partialTotal > quantityDispatched) {
      throw createServiceError(
        `Partial receiving quantity (${partialTotal}) cannot exceed quantity dispatched (${quantityDispatched}).`,
        'VALIDATION_ERROR',
        400
      );
    }
  }

  const remarks =
    payload.remarks !== undefined ? String(payload.remarks || '').trim() : String(doc.remarks || '').trim();
  if (remarks.length > 1000) {
    throw createServiceError('Remarks cannot exceed 1000 characters.', 'VALIDATION_ERROR', 400);
  }

  doc.flock = flockDoc._id;
  doc.shed = primaryShedId;
  doc.branch = flockDoc.branch || scopedBranchId || null;
  doc.destinationBranch = destBranchDoc._id;
  doc.dispatchDate = dispatchDate;
  doc.dispatchDateKey = dispatchDateKey;
  doc.quantityDispatched = quantityDispatched;
  doc.challanRef = nextChallanRef;
  doc.quantityReceived = quantityReceived;
  doc.transitBreakage = transitBreakage;
  doc.reconciliationCompleted = bothEntered && quantityReceived + transitBreakage === quantityDispatched;
  doc.remarks = remarks;
  doc.updatedBy = userId || null;

  await doc.save();

  await writeAudit({
    action: 'BREEDER_DISPATCH_UPDATED',
    targetId: doc._id,
    targetName: `${doc.dispatchId} (${flockDoc.flockCode} -> ${destBranchDoc.code})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getDispatchById(companyId, doc._id, scopedBranchId);
}

export async function submitDispatch(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid dispatch ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggDispatch.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatching egg dispatch record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This dispatch record is already approved.', 'ALREADY_APPROVED', 409);
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError('This dispatch record is already pending approval.', 'ALREADY_SUBMITTED', 409);
  }

  await validateFlockAndDestinationBranch(companyId, doc.flock, doc.destinationBranch, scopedBranchId);

  if (doc.quantityReceived !== null || doc.transitBreakage !== null) {
    const sum = (doc.quantityReceived ?? 0) + (doc.transitBreakage ?? 0);
    if (sum > doc.quantityDispatched) {
      throw createServiceError(
        `Quantity received + transit breakage (${sum}) cannot exceed quantity dispatched (${doc.quantityDispatched}).`,
        'VALIDATION_ERROR',
        400
      );
    }
  }

  const oldSnapshot = doc.toObject();
  doc.status = 'pending_approval';
  doc.submittedBy = userId || null;
  doc.submittedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_DISPATCH_SUBMITTED',
    targetId: doc._id,
    targetName: doc.dispatchId,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getDispatchById(companyId, doc._id, scopedBranchId);
}

export async function approveDispatch(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid dispatch ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggDispatch.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatching egg dispatch record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This dispatch record is already approved.', 'ALREADY_APPROVED', 409);
  }

  await validateFlockAndDestinationBranch(companyId, doc.flock, doc.destinationBranch, scopedBranchId);

  if (doc.quantityReceived !== null || doc.transitBreakage !== null) {
    const sum = (doc.quantityReceived ?? 0) + (doc.transitBreakage ?? 0);
    if (sum > doc.quantityDispatched) {
      throw createServiceError(
        `Quantity received + transit breakage (${sum}) cannot exceed quantity dispatched (${doc.quantityDispatched}).`,
        'VALIDATION_ERROR',
        400
      );
    }
  }

  const oldSnapshot = doc.toObject();
  doc.status = 'approved';
  doc.approvedBy = userId || null;
  doc.approvedAt = new Date();
  doc.updatedBy = userId || null;

  // Documented no-op hook for future Inventory `transferStock()` connection (never mutates stock)
  const hookResult = await notifyInventoryOnDispatchApproval({
    companyId: String(companyId),
    sourceBranchId: doc.branch ? String(doc.branch) : null,
    destinationBranchId: String(doc.destinationBranch),
    dispatchObjectId: String(doc._id),
    dispatchId: doc.dispatchId,
    flockId: String(doc.flock),
    shedId: doc.shed ? String(doc.shed) : null,
    dispatchDate: doc.dispatchDate,
    dispatchDateKey: doc.dispatchDateKey,
    quantityDispatched: doc.quantityDispatched,
    challanRef: doc.challanRef || '',
    quantityReceived: doc.quantityReceived,
    transitBreakage: doc.transitBreakage,
    approvedByUserId: userId ? String(userId) : null,
  });

  doc.inventorySyncStatus = hookResult?.inventorySyncStatus || 'pending_integration';
  doc.inventoryVoucherRef = hookResult?.inventoryVoucherId || null;

  await doc.save();

  await writeAudit({
    action: 'BREEDER_DISPATCH_APPROVED',
    targetId: doc._id,
    targetName: doc.dispatchId,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getDispatchById(companyId, doc._id, scopedBranchId);
}

export async function deleteDispatch(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid dispatch ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederEggDispatch.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatching egg dispatch record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved dispatch records cannot be deleted.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval dispatch records cannot be deleted.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }

  const oldSnapshot = doc.toObject();
  await BreederEggDispatch.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'BREEDER_DISPATCH_DELETED',
    targetId: doc._id,
    targetName: doc.dispatchId,
    companyId,
    userId,
    oldValues: oldSnapshot,
  });

  return { deleted: true, _id: String(id) };
}
