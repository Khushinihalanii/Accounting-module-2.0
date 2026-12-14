import mongoose from 'mongoose';
import BreederDailyLog, { WATER_UNITS, TEMP_UNITS } from '../models/BreederDailyLog.js';
import BreederShed from '../models/BreederShed.js';
import BreederFlock from '../models/BreederFlock.js';
import AuditLog from '../models/AuditLog.js';
import {
  parseSelectedDateParam,
  formatLocalDateKey,
} from './breederDashboardService.js';

function createServiceError(message, code = 'BREEDER_DAILY_LOG_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function isValidObjectId(value) {
  return Boolean(value && mongoose.Types.ObjectId.isValid(String(value)));
}

function parseEntryDate(rawDate) {
  if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
    throw createServiceError('Date of entry is required.', 'VALIDATION_ERROR', 400);
  }

  const rawStr = String(rawDate).trim();
  let dateKey;
  if (/^\d{4}-\d{2}-\d{2}$/.test(rawStr)) {
    dateKey = parseSelectedDateParam(rawStr);
  } else {
    const parsed = new Date(rawStr);
    if (Number.isNaN(parsed.getTime())) {
      throw createServiceError('Invalid date of entry. Expected YYYY-MM-DD.', 'VALIDATION_ERROR', 400);
    }
    dateKey = parseSelectedDateParam(formatLocalDateKey(parsed));
  }

  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const normalizedDate = new Date(y, m - 1, d, 12, 0, 0, 0);
  return { dateKey, normalizedDate };
}

function parseNonNegativeInt(value, fieldLabel, defaultValue = 0) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
    throw createServiceError(`${fieldLabel} must be a non-negative whole number.`, 'VALIDATION_ERROR', 400);
  }
  return num;
}

function parseOptionalFiniteNumber(value, fieldLabel) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw createServiceError(`${fieldLabel} must be a valid number.`, 'VALIDATION_ERROR', 400);
  }
  return num;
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
      targetType: 'BreederDailyLog',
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

async function allocateNextLogNumber(companyId) {
  const existing = await BreederDailyLog.find({ company: companyId })
    .select('logNumber')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  let maxNum = 0;
  for (const row of existing) {
    const match = /^DLY-(\d+)$/i.exec(String(row.logNumber || '').trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const next = maxNum + 1;
  return `DLY-${String(next).padStart(4, '0')}`;
}

async function validateShedAndFlock(companyId, shedId, flockId) {
  if (!shedId || !isValidObjectId(shedId)) {
    throw createServiceError('Valid Shed reference is required.', 'VALIDATION_ERROR', 400);
  }
  if (!flockId || !isValidObjectId(flockId)) {
    throw createServiceError('Valid Flock / Batch reference is required.', 'VALIDATION_ERROR', 400);
  }

  const [shedDoc, flockDoc] = await Promise.all([
    BreederShed.findOne({ _id: shedId, company: companyId }).select('_id branch shedCode shedName shedType capacityBirds status'),
    BreederFlock.findOne({ _id: flockId, company: companyId }).select('_id branch flockCode flockName openingFemaleCount openingMaleCount liveFemaleCount liveMaleCount currentSheds status'),
  ]);

  if (!shedDoc) {
    throw createServiceError('Selected shed does not belong to this company or was not found.', 'INVALID_REFERENCE', 400);
  }
  if (shedDoc.status === 'inactive') {
    throw createServiceError(`Shed ${shedDoc.shedCode} is inactive and cannot accept daily performance logs.`, 'SHED_INACTIVE', 400);
  }

  if (!flockDoc) {
    throw createServiceError('Selected flock does not belong to this company or was not found.', 'INVALID_REFERENCE', 400);
  }
  if (flockDoc.status !== 'active') {
    throw createServiceError(`Flock ${flockDoc.flockCode} is ${flockDoc.status} and cannot accept daily performance logs.`, 'FLOCK_INACTIVE', 400);
  }

  return { shedDoc, flockDoc };
}

async function resolveOpeningCountsInternal(companyId, shedDoc, flockDoc, logDateKey) {
  const previousApproved = await BreederDailyLog.findOne({
    company: companyId,
    shed: shedDoc._id,
    flock: flockDoc._id,
    status: 'approved',
    logDateKey: { $lt: logDateKey },
  })
    .sort({ logDateKey: -1 })
    .select('closingFemale closingMale logDateKey logNumber')
    .lean();

  if (previousApproved) {
    return {
      openingFemale: Math.max(0, Number(previousApproved.closingFemale || 0)),
      openingMale: Math.max(0, Number(previousApproved.closingMale || 0)),
      source: 'previous_approved_log',
      sourceRef: previousApproved.logNumber || previousApproved.logDateKey,
    };
  }

  const shedAlloc = Array.isArray(flockDoc.currentSheds)
    ? flockDoc.currentSheds.find((s) => String(s.shed) === String(shedDoc._id))
    : null;

  if (shedAlloc) {
    return {
      openingFemale: Math.max(0, Number(shedAlloc.femaleCount || 0)),
      openingMale: Math.max(0, Number(shedAlloc.maleCount || 0)),
      source: 'flock_shed_allocation',
      sourceRef: shedDoc.shedCode,
    };
  }

  return {
    openingFemale: Math.max(0, Number(flockDoc.liveFemaleCount ?? flockDoc.openingFemaleCount ?? 0)),
    openingMale: Math.max(0, Number(flockDoc.liveMaleCount ?? flockDoc.openingMaleCount ?? 0)),
    source: 'flock_live_count',
    sourceRef: flockDoc.flockCode,
  };
}

function validateAndComputeCounts({
  openingFemale,
  openingMale,
  mortalityFemale,
  mortalityMale,
  cullingFemale,
  cullingMale,
}) {
  const openF = parseNonNegativeInt(openingFemale, 'Opening female bird count');
  const openM = parseNonNegativeInt(openingMale, 'Opening male bird count');
  const mortF = parseNonNegativeInt(mortalityFemale, 'Female mortality', 0);
  const mortM = parseNonNegativeInt(mortalityMale, 'Male mortality', 0);
  const cullF = parseNonNegativeInt(cullingFemale, 'Female culling', 0);
  const cullM = parseNonNegativeInt(cullingMale, 'Male culling', 0);

  if (mortF + cullF > openF) {
    throw createServiceError(
      `Female mortality + culling (${mortF + cullF}) cannot exceed opening female bird count (${openF}).`,
      'VALIDATION_ERROR',
      400
    );
  }
  if (mortM + cullM > openM) {
    throw createServiceError(
      `Male mortality + culling (${mortM + cullM}) cannot exceed opening male bird count (${openM}).`,
      'VALIDATION_ERROR',
      400
    );
  }

  return {
    openingFemale: openF,
    openingMale: openM,
    mortalityFemale: mortF,
    mortalityMale: mortM,
    cullingFemale: cullF,
    cullingMale: cullM,
    closingFemale: openF - mortF - cullF,
    closingMale: openM - mortM - cullM,
  };
}

function validateWaterAndClimate(payload = {}) {
  let waterIntake = 0;
  if (payload.waterIntake !== undefined && payload.waterIntake !== null && payload.waterIntake !== '') {
    const num = Number(payload.waterIntake);
    if (!Number.isFinite(num) || num < 0) {
      throw createServiceError('Water intake cannot be negative.', 'VALIDATION_ERROR', 400);
    }
    waterIntake = num;
  }

  const waterUnit = payload.waterUnit || 'Liters';
  if (!WATER_UNITS.includes(waterUnit)) {
    throw createServiceError(`Water unit must be one of: ${WATER_UNITS.join(', ')}.`, 'VALIDATION_ERROR', 400);
  }

  const minTemp = parseOptionalFiniteNumber(payload.minTemp, 'Minimum temperature');
  const maxTemp = parseOptionalFiniteNumber(payload.maxTemp, 'Maximum temperature');

  if (minTemp !== null && maxTemp !== null && minTemp > maxTemp) {
    throw createServiceError(
      'Minimum temperature cannot be greater than maximum temperature.',
      'VALIDATION_ERROR',
      400
    );
  }

  const tempUnit = payload.tempUnit || 'C';
  if (!TEMP_UNITS.includes(tempUnit)) {
    throw createServiceError(`Temperature unit must be one of: ${TEMP_UNITS.join(', ')}.`, 'VALIDATION_ERROR', 400);
  }

  return { waterIntake, waterUnit, minTemp, maxTemp, tempUnit };
}

function populateDailyLogQuery(query) {
  return query
    .populate('shed', 'shedCode shedName shedType capacityBirds status')
    .populate('flock', 'flockCode flockName lifecycleStage status liveFemaleCount liveMaleCount')
    .populate('branch', 'name code')
    .populate('createdBy', 'name email')
    .populate('submittedBy', 'name email')
    .populate('approvedBy', 'name email');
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

export async function getOpeningBirdCounts(companyId, { shedId, flockId, logDate } = {}) {
  const { shedDoc, flockDoc } = await validateShedAndFlock(companyId, shedId, flockId);
  const dateKey = logDate ? parseEntryDate(logDate).dateKey : formatLocalDateKey(new Date());
  const counts = await resolveOpeningCountsInternal(companyId, shedDoc, flockDoc, dateKey);
  return {
    shedId: shedDoc._id,
    flockId: flockDoc._id,
    logDateKey: dateKey,
    ...counts,
  };
}

export async function listDailyLogs(companyId, filters = {}) {
  const baseScope = { company: companyId };
  if (filters.branchId && isValidObjectId(filters.branchId)) {
    baseScope.branch = filters.branchId;
  }

  const query = { ...baseScope };

  if (filters.status && ['draft', 'pending_approval', 'approved'].includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }

  const shedId = filters.shedId || filters.shed;
  if (shedId) {
    if (!isValidObjectId(shedId)) {
      throw createServiceError('Invalid shed filter.', 'INVALID_ID', 400);
    }
    query.shed = shedId;
  }

  const flockId = filters.flockId || filters.flock;
  if (flockId) {
    if (!isValidObjectId(flockId)) {
      throw createServiceError('Invalid flock filter.', 'INVALID_ID', 400);
    }
    query.flock = flockId;
  }

  if (filters.date) {
    const { dateKey } = parseEntryDate(filters.date);
    query.logDateKey = dateKey;
  } else if (filters.fromDate || filters.toDate) {
    query.logDateKey = {};
    if (filters.fromDate) query.logDateKey.$gte = parseEntryDate(filters.fromDate).dateKey;
    if (filters.toDate) query.logDateKey.$lte = parseEntryDate(filters.toDate).dateKey;
  }

  if (filters.search) {
    const trimmed = String(filters.search).trim();
    const regex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ logNumber: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [logs, total, draftCount, pendingCount, approvedCount] = await Promise.all([
    populateDailyLogQuery(
      BreederDailyLog.find(query)
        .sort({ logDateKey: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    BreederDailyLog.countDocuments(query),
    BreederDailyLog.countDocuments({ ...baseScope, status: 'draft' }),
    BreederDailyLog.countDocuments({ ...baseScope, status: 'pending_approval' }),
    BreederDailyLog.countDocuments({ ...baseScope, status: 'approved' }),
  ]);

  return {
    logs,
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

export async function getDailyLogById(companyId, logId, scopedBranchId = null) {
  if (!isValidObjectId(logId)) {
    throw createServiceError('Invalid daily log ID.', 'INVALID_ID', 400);
  }
  const doc = await populateDailyLogQuery(
    BreederDailyLog.findOne({ _id: logId, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Daily shed performance log not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch?._id || doc.branch, scopedBranchId);
  return doc;
}

export async function createDailyLog(companyId, payload = {}, userId = null, scopedBranchId = null) {
  const { dateKey, normalizedDate } = parseEntryDate(payload.logDate);
  const shedId = payload.shed || payload.shedId || payload.shed_id;
  const flockId = payload.flock || payload.flockId || payload.flock_id;

  const { shedDoc, flockDoc } = await validateShedAndFlock(companyId, shedId, flockId);
  assertBranchMatchesScope(shedDoc.branch || flockDoc.branch, scopedBranchId);

  const existingDuplicate = await BreederDailyLog.findOne({
    company: companyId,
    shed: shedDoc._id,
    flock: flockDoc._id,
    logDateKey: dateKey,
  })
    .select('_id logNumber status')
    .lean();

  if (existingDuplicate) {
    throw createServiceError(
      `A daily performance entry (${existingDuplicate.logNumber}) already exists for this shed, flock, and date (${dateKey}).`,
      'DUPLICATE_DAILY_LOG',
      409
    );
  }

  const hasExplicitOpenF =
    payload.openingFemale !== undefined && payload.openingFemale !== null && payload.openingFemale !== '';
  const hasExplicitOpenM =
    payload.openingMale !== undefined && payload.openingMale !== null && payload.openingMale !== '';

  let resolvedOpen = null;
  if (!hasExplicitOpenF || !hasExplicitOpenM) {
    resolvedOpen = await resolveOpeningCountsInternal(companyId, shedDoc, flockDoc, dateKey);
  }

  const counts = validateAndComputeCounts({
    openingFemale: hasExplicitOpenF ? payload.openingFemale : resolvedOpen.openingFemale,
    openingMale: hasExplicitOpenM ? payload.openingMale : resolvedOpen.openingMale,
    mortalityFemale: payload.mortalityFemale,
    mortalityMale: payload.mortalityMale,
    cullingFemale: payload.cullingFemale,
    cullingMale: payload.cullingMale,
  });

  const waterAndClimate = validateWaterAndClimate(payload);
  const remarks = String(payload.remarks || '').trim();
  const branchId = shedDoc.branch || flockDoc.branch || scopedBranchId || null;

  let created = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const logNumber = await allocateNextLogNumber(companyId);
    try {
      created = await BreederDailyLog.create({
        company: companyId,
        branch: branchId,
        logNumber,
        logDate: normalizedDate,
        logDateKey: dateKey,
        shed: shedDoc._id,
        flock: flockDoc._id,
        ...counts,
        ...waterAndClimate,
        remarks,
        status: 'draft',
        approvedBy: null,
        approvedAt: null,
        createdBy: userId || null,
        updatedBy: userId || null,
      });
      break;
    } catch (err) {
      if (err?.code === 11000) {
        if (err?.keyPattern?.logNumber && attempt < 2) {
          continue;
        }
        throw createServiceError(
          `A daily performance entry already exists for this shed, flock, and date (${dateKey}).`,
          'DUPLICATE_DAILY_LOG',
          409
        );
      }
      throw err;
    }
  }

  await writeAudit({
    action: 'BREEDER_DAILY_LOG_CREATED',
    targetId: created._id,
    targetName: `${created.logNumber} (${dateKey})`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return getDailyLogById(companyId, created._id);
}

export async function updateDailyLog(companyId, logId, payload = {}, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(logId)) {
    throw createServiceError('Invalid daily log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederDailyLog.findOne({ _id: logId, company: companyId });
  if (!doc) {
    throw createServiceError('Daily shed performance log not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved daily shed performance logs are locked and cannot be edited.',
      'IMMUTABLE_APPROVED_RECORD',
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

  const nextDate =
    payload.logDate !== undefined ? parseEntryDate(payload.logDate) : { dateKey: doc.logDateKey, normalizedDate: doc.logDate };
  const nextShedId = payload.shed ?? payload.shedId ?? payload.shed_id ?? doc.shed;
  const nextFlockId = payload.flock ?? payload.flockId ?? payload.flock_id ?? doc.flock;

  const { shedDoc, flockDoc } = await validateShedAndFlock(companyId, nextShedId, nextFlockId);
  assertBranchMatchesScope(shedDoc.branch || flockDoc.branch, scopedBranchId);

  const duplicate = await BreederDailyLog.findOne({
    _id: { $ne: doc._id },
    company: companyId,
    shed: shedDoc._id,
    flock: flockDoc._id,
    logDateKey: nextDate.dateKey,
  })
    .select('_id logNumber')
    .lean();

  if (duplicate) {
    throw createServiceError(
      `A daily performance entry (${duplicate.logNumber}) already exists for this shed, flock, and date (${nextDate.dateKey}).`,
      'DUPLICATE_DAILY_LOG',
      409
    );
  }

  const counts = validateAndComputeCounts({
    openingFemale: payload.openingFemale !== undefined ? payload.openingFemale : doc.openingFemale,
    openingMale: payload.openingMale !== undefined ? payload.openingMale : doc.openingMale,
    mortalityFemale: payload.mortalityFemale !== undefined ? payload.mortalityFemale : doc.mortalityFemale,
    mortalityMale: payload.mortalityMale !== undefined ? payload.mortalityMale : doc.mortalityMale,
    cullingFemale: payload.cullingFemale !== undefined ? payload.cullingFemale : doc.cullingFemale,
    cullingMale: payload.cullingMale !== undefined ? payload.cullingMale : doc.cullingMale,
  });

  const waterAndClimate = validateWaterAndClimate({
    waterIntake: payload.waterIntake !== undefined ? payload.waterIntake : doc.waterIntake,
    waterUnit: payload.waterUnit !== undefined ? payload.waterUnit : doc.waterUnit,
    minTemp: payload.minTemp !== undefined ? payload.minTemp : doc.minTemp,
    maxTemp: payload.maxTemp !== undefined ? payload.maxTemp : doc.maxTemp,
    tempUnit: payload.tempUnit !== undefined ? payload.tempUnit : doc.tempUnit,
  });

  doc.logDate = nextDate.normalizedDate;
  doc.logDateKey = nextDate.dateKey;
  doc.shed = shedDoc._id;
  doc.flock = flockDoc._id;
  doc.branch = shedDoc.branch || flockDoc.branch || null;
  doc.openingFemale = counts.openingFemale;
  doc.openingMale = counts.openingMale;
  doc.mortalityFemale = counts.mortalityFemale;
  doc.mortalityMale = counts.mortalityMale;
  doc.cullingFemale = counts.cullingFemale;
  doc.cullingMale = counts.cullingMale;
  doc.closingFemale = counts.closingFemale;
  doc.closingMale = counts.closingMale;
  doc.waterIntake = waterAndClimate.waterIntake;
  doc.waterUnit = waterAndClimate.waterUnit;
  doc.minTemp = waterAndClimate.minTemp;
  doc.maxTemp = waterAndClimate.maxTemp;
  doc.tempUnit = waterAndClimate.tempUnit;
  if (payload.remarks !== undefined) {
    doc.remarks = String(payload.remarks || '').trim();
  }
  doc.updatedBy = userId || null;

  try {
    await doc.save();
  } catch (err) {
    if (err?.code === 11000) {
      throw createServiceError(
        `A daily performance entry already exists for this shed, flock, and date (${nextDate.dateKey}).`,
        'DUPLICATE_DAILY_LOG',
        409
      );
    }
    throw err;
  }

  await writeAudit({
    action: 'BREEDER_DAILY_LOG_UPDATED',
    targetId: doc._id,
    targetName: `${doc.logNumber} (${doc.logDateKey})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getDailyLogById(companyId, doc._id);
}

export async function submitDailyLog(companyId, logId, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(logId)) {
    throw createServiceError('Invalid daily log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederDailyLog.findOne({ _id: logId, company: companyId });
  if (!doc) {
    throw createServiceError('Daily shed performance log not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'This daily shed performance log is already approved.',
      'ALREADY_APPROVED',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'This daily shed performance log is already pending approval.',
      'ALREADY_SUBMITTED',
      409
    );
  }

  await validateShedAndFlock(companyId, doc.shed, doc.flock);

  const oldSnapshot = doc.toObject();
  doc.status = 'pending_approval';
  doc.submittedBy = userId || null;
  doc.submittedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_DAILY_LOG_SUBMITTED',
    targetId: doc._id,
    targetName: `${doc.logNumber} (${doc.logDateKey})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getDailyLogById(companyId, doc._id, scopedBranchId);
}

export async function approveDailyLog(companyId, logId, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(logId)) {
    throw createServiceError('Invalid daily log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederDailyLog.findOne({ _id: logId, company: companyId });
  if (!doc) {
    throw createServiceError('Daily shed performance log not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'This daily shed performance log is already approved.',
      'ALREADY_APPROVED',
      409
    );
  }

  const { flockDoc } = await validateShedAndFlock(companyId, doc.shed, doc.flock);

  const counts = validateAndComputeCounts({
    openingFemale: doc.openingFemale,
    openingMale: doc.openingMale,
    mortalityFemale: doc.mortalityFemale,
    mortalityMale: doc.mortalityMale,
    cullingFemale: doc.cullingFemale,
    cullingMale: doc.cullingMale,
  });

  const oldSnapshot = doc.toObject();

  doc.closingFemale = counts.closingFemale;
  doc.closingMale = counts.closingMale;
  doc.status = 'approved';
  doc.approvedBy = userId || null;
  doc.approvedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();

  // Synchronize live bird counts on the linked Flock master (non-negative floor)
  const femaleLoss = counts.mortalityFemale + counts.cullingFemale;
  const maleLoss = counts.mortalityMale + counts.cullingMale;
  if (femaleLoss > 0 || maleLoss > 0) {
    const nextLiveFemale = Math.max(0, Number(flockDoc.liveFemaleCount || 0) - femaleLoss);
    const nextLiveMale = Math.max(0, Number(flockDoc.liveMaleCount || 0) - maleLoss);
    flockDoc.liveFemaleCount = nextLiveFemale;
    flockDoc.liveMaleCount = nextLiveMale;

    if (Array.isArray(flockDoc.currentSheds)) {
      const alloc = flockDoc.currentSheds.find((s) => String(s.shed) === String(doc.shed));
      if (alloc) {
        alloc.femaleCount = Math.max(0, Number(alloc.femaleCount || 0) - femaleLoss);
        alloc.maleCount = Math.max(0, Number(alloc.maleCount || 0) - maleLoss);
      }
    }
    await flockDoc.save();
  }

  await writeAudit({
    action: 'BREEDER_DAILY_LOG_APPROVED',
    targetId: doc._id,
    targetName: `${doc.logNumber} (${doc.logDateKey})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getDailyLogById(companyId, doc._id);
}

export async function deleteDailyLog(companyId, logId, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(logId)) {
    throw createServiceError('Invalid daily log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederDailyLog.findOne({ _id: logId, company: companyId });
  if (!doc) {
    throw createServiceError('Daily shed performance log not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved daily shed performance logs cannot be deleted.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }

  const oldSnapshot = doc.toObject();
  await BreederDailyLog.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'BREEDER_DAILY_LOG_DELETED',
    targetId: doc._id,
    targetName: `${doc.logNumber} (${doc.logDateKey})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
  });

  return { deleted: true, _id: String(logId) };
}
