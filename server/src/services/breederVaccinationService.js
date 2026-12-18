import mongoose from 'mongoose';
import BreederVaccinationLog, {
  DEFAULT_VACCINATION_DOSE_UNITS,
  SCHEDULED_AGE_UNITS,
} from '../models/BreederVaccinationLog.js';
import BreederFlock from '../models/BreederFlock.js';
import StockItem from '../models/StockItem.js';
import UnitOfMeasurement from '../models/UnitOfMeasurement.js';
import AuditLog from '../models/AuditLog.js';
import { isBreederTestMastersEnabled } from '../config/env.js';
import {
  ensureTestInventoryMastersForCompany,
  findTestInventoryMasterById,
  hydrateMedicineRefs,
} from './breederTestMasterService.js';
import {
  parseSelectedDateParam,
  formatLocalDateKey,
} from './breederDashboardService.js';
import { notifyInventoryOnVaccinationApproval } from './breederVaccinationInventoryInterface.js';

function createServiceError(message, code = 'BREEDER_VACCINATION_ERROR', statusCode = 400, details = null) {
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

function parseDateValue(rawDate, fieldLabel, { required = false } = {}) {
  if (rawDate === undefined || rawDate === null || String(rawDate).trim() === '') {
    if (required) {
      throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
    }
    return { date: null, dateKey: null };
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

function parseOptionalScheduledAge(rawAge) {
  if (rawAge === undefined || rawAge === null || String(rawAge).trim() === '') {
    return null;
  }
  if (typeof rawAge === 'boolean' || typeof rawAge === 'object') {
    throw createServiceError('Scheduled age must be a non-negative whole number.', 'VALIDATION_ERROR', 400);
  }
  const num = Number(rawAge);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
    throw createServiceError('Scheduled age must be a non-negative whole number.', 'VALIDATION_ERROR', 400);
  }
  return num;
}

function parseDoseQuantity(rawDose) {
  if (rawDose === undefined || rawDose === null || String(rawDose).trim() === '') {
    throw createServiceError('Dose quantity is required.', 'VALIDATION_ERROR', 400);
  }
  if (typeof rawDose === 'boolean' || typeof rawDose === 'object') {
    throw createServiceError('Dose quantity must be greater than zero.', 'VALIDATION_ERROR', 400);
  }
  const qty = Number(rawDose);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw createServiceError('Dose quantity must be greater than zero.', 'VALIDATION_ERROR', 400);
  }
  return Math.round(qty * 10000) / 10000;
}

function normalizeOptionalLotRef(rawLot) {
  if (rawLot === undefined || rawLot === null) return null;
  const trimmed = String(rawLot).trim();
  if (!trimmed) return null;
  if (trimmed.length > 64) {
    throw createServiceError('Stock batch / lot reference cannot exceed 64 characters.', 'VALIDATION_ERROR', 400);
  }
  return trimmed;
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
      targetType: 'BreederVaccinationLog',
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

async function allocateNextVaccLogId(companyId) {
  const existing = await BreederVaccinationLog.find({ company: companyId })
    .select('vaccLogId')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  let maxNum = 0;
  for (const row of existing) {
    const match = /^VAC-(\d+)$/i.exec(String(row.vaccLogId || '').trim());
    if (match) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `VAC-${String(maxNum + 1).padStart(4, '0')}`;
}

async function validateFlockRef(companyId, flockId, scopedBranchId = null) {
  if (!flockId || !isValidObjectId(flockId)) {
    throw createServiceError('Valid Flock / Batch reference is required.', 'VALIDATION_ERROR', 400);
  }

  const flockDoc = await BreederFlock.findOne({ _id: flockId, company: companyId })
    .select('_id branch shed currentSheds flockCode flockName lifecycleStage status')
    .lean();

  if (!flockDoc) {
    throw createServiceError(
      'Selected Flock / Batch does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (flockDoc.status !== 'active') {
    throw createServiceError(
      `Flock ${flockDoc.flockCode} is ${flockDoc.status} and cannot accept vaccination logs.`,
      'FLOCK_INACTIVE',
      400
    );
  }
  assertBranchMatchesScope(flockDoc.branch, scopedBranchId);

  const primaryShedId = flockDoc.shed || flockDoc.currentSheds?.[0]?.shed || null;
  return { flockDoc, primaryShedId };
}

async function validateMedicineRef(companyId, medicineId, { allowTestMastersOnExisting = false } = {}) {
  if (!medicineId || !isValidObjectId(medicineId)) {
    throw createServiceError('Valid Medicine / Vaccine Item reference is required.', 'VALIDATION_ERROR', 400);
  }

  let medicineDoc = await StockItem.findOne({ _id: medicineId, company: companyId })
    .select('_id name code status uom')
    .populate('uom', 'name symbol code status')
    .lean();

  let medicineItemSource = 'inventory';
  if (!medicineDoc) {
    const testMed = await findTestInventoryMasterById(companyId, medicineId, 'medicine_item', {
      allowExistingReadOnly: allowTestMastersOnExisting,
    });
    if (testMed) {
      medicineDoc = {
        ...testMed,
        uom: null,
      };
      medicineItemSource = 'test_master';
    }
  }

  if (!medicineDoc) {
    throw createServiceError(
      'Selected Medicine / Vaccine Item does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (medicineDoc.status === 'inactive') {
    throw createServiceError(
      `Medicine / Vaccine Item ${medicineDoc.code} is inactive and cannot be selected.`,
      'INACTIVE_MASTER',
      400
    );
  }

  return {
    medicineDoc,
    medicineItemSource,
    isTestRecord: medicineItemSource === 'test_master',
  };
}

/**
 * Validates unit against the selected medicine item's configured UOM (if present),
 * or against company active UnitOfMeasurement records / approved vaccination unit defaults.
 */
async function validateDoseUnit(companyId, medicineDoc, rawUnit) {
  const unitInput = String(rawUnit || '').trim();
  const uomDoc = medicineDoc?.uom && medicineDoc.uom.status !== 'inactive' ? medicineDoc.uom : null;

  if (uomDoc) {
    const allowedFromItem = [uomDoc.symbol, uomDoc.name, uomDoc.code]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase());

    if (!unitInput) {
      return uomDoc.symbol || uomDoc.name;
    }
    if (!allowedFromItem.includes(unitInput.toLowerCase())) {
      throw createServiceError(
        `Dose unit must match the selected medicine item UOM (${uomDoc.symbol || uomDoc.name}).`,
        'VALIDATION_ERROR',
        400
      );
    }
    return uomDoc.symbol || unitInput;
  }

  if (!unitInput) {
    throw createServiceError('Dose unit is required.', 'VALIDATION_ERROR', 400);
  }

  const companyUoms = await UnitOfMeasurement.find({ company: companyId, status: 'active' })
    .select('name symbol code')
    .lean();

  const approvedMap = new Map();
  for (const unit of DEFAULT_VACCINATION_DOSE_UNITS) {
    approvedMap.set(unit.toLowerCase(), unit);
  }
  for (const u of companyUoms) {
    if (u.symbol) approvedMap.set(String(u.symbol).trim().toLowerCase(), String(u.symbol).trim());
    if (u.name) approvedMap.set(String(u.name).trim().toLowerCase(), String(u.symbol || u.name).trim());
    if (u.code) approvedMap.set(String(u.code).trim().toLowerCase(), String(u.symbol || u.code).trim());
  }

  const matched = approvedMap.get(unitInput.toLowerCase());
  if (!matched) {
    throw createServiceError(
      `Unsupported dose unit "${unitInput}". Select an approved unit (${Array.from(new Set(approvedMap.values())).join(', ')}).`,
      'VALIDATION_ERROR',
      400
    );
  }
  return matched;
}

async function validateVaccinationPayload(companyId, medicineDoc, payload = {}, existingDoc = null) {
  const rawScheduledAge =
    payload.scheduledAge !== undefined
      ? payload.scheduledAge
      : payload.scheduled_age !== undefined
      ? payload.scheduled_age
      : existingDoc
      ? existingDoc.scheduledAge
      : null;

  const rawScheduledAgeUnit =
    payload.scheduledAgeUnit !== undefined
      ? payload.scheduledAgeUnit
      : existingDoc
      ? existingDoc.scheduledAgeUnit
      : 'Days';

  const scheduledAgeUnit = String(rawScheduledAgeUnit || 'Days').trim();
  if (!SCHEDULED_AGE_UNITS.includes(scheduledAgeUnit)) {
    throw createServiceError(
      `Scheduled age unit must be one of: ${SCHEDULED_AGE_UNITS.join(', ')}.`,
      'VALIDATION_ERROR',
      400
    );
  }

  const rawScheduledDate =
    payload.scheduledDate !== undefined
      ? payload.scheduledDate
      : payload.scheduled_date !== undefined
      ? payload.scheduled_date
      : existingDoc
      ? existingDoc.scheduledDateKey
      : null;

  const rawAdministeredDate =
    payload.administeredDate !== undefined
      ? payload.administeredDate
      : payload.administered_date !== undefined
      ? payload.administered_date
      : existingDoc
      ? existingDoc.administeredDateKey
      : null;

  const rawDoseQuantity =
    payload.doseQuantity !== undefined
      ? payload.doseQuantity
      : payload.dose_quantity !== undefined
      ? payload.dose_quantity
      : existingDoc
      ? existingDoc.doseQuantity
      : null;

  const rawUnit =
    payload.unit !== undefined
      ? payload.unit
      : existingDoc
      ? existingDoc.unit
      : medicineDoc?.uom?.symbol || '';

  const rawStockBatchLotId =
    payload.stockBatchLotId !== undefined
      ? payload.stockBatchLotId
      : payload.stock_batch_lot_id !== undefined
      ? payload.stock_batch_lot_id
      : existingDoc
      ? existingDoc.stockBatchLotId
      : null;

  const rawRemarks =
    payload.remarks !== undefined
      ? payload.remarks
      : existingDoc
      ? existingDoc.remarks
      : '';

  const scheduledAge = parseOptionalScheduledAge(rawScheduledAge);
  const scheduled = parseDateValue(rawScheduledDate, 'Scheduled date', { required: false });
  const administered = parseDateValue(rawAdministeredDate, 'Administered date', { required: true });

  if (scheduled.dateKey && administered.dateKey < scheduled.dateKey) {
    throw createServiceError(
      'Administered date cannot be earlier than scheduled date.',
      'VALIDATION_ERROR',
      400
    );
  }

  const doseQuantity = parseDoseQuantity(rawDoseQuantity);
  const unit = await validateDoseUnit(companyId, medicineDoc, rawUnit);
  const stockBatchLotId = normalizeOptionalLotRef(rawStockBatchLotId);

  const remarks = String(rawRemarks || '').trim();
  if (remarks.length > 1000) {
    throw createServiceError('Remarks cannot exceed 1000 characters.', 'VALIDATION_ERROR', 400);
  }

  return {
    scheduledAge,
    scheduledAgeUnit,
    scheduledDate: scheduled.date,
    scheduledDateKey: scheduled.dateKey,
    administeredDate: administered.date,
    administeredDateKey: administered.dateKey,
    doseQuantity,
    unit,
    stockBatchLotId,
    remarks,
  };
}

function populateVaccinationQuery(query) {
  return query
    .populate('flock', 'flockCode flockName lifecycleStage status')
    .populate('shed', 'shedCode shedName shedType')
    .populate('branch', 'name code')
    .populate('createdBy', 'name email')
    .populate('submittedBy', 'name email')
    .populate('approvedBy', 'name email');
}

export async function listFlockOptionsForVaccination(companyId, filters = {}) {
  const query = { company: companyId };
  if (filters.branchId && isValidObjectId(filters.branchId)) {
    query.branch = filters.branchId;
  }
  const flocks = await BreederFlock.find(query)
    .select('_id flockCode flockName lifecycleStage status shed branch currentSheds')
    .populate('shed', 'shedCode shedName')
    .sort({ status: 1, flockCode: 1 })
    .limit(200)
    .lean();

  return { flocks };
}

export async function listMedicineOptionsForVaccination(companyId) {
  const testingModeEnabled = isBreederTestMastersEnabled();
  const [allActiveItems, testMeds] = await Promise.all([
    StockItem.find({ company: companyId, status: 'active' })
      .select('_id name code status category uom')
      .populate('category', 'name code')
      .populate('uom', 'name symbol code status')
      .sort({ name: 1 })
      .lean(),
    testingModeEnabled
      ? ensureTestInventoryMastersForCompany(companyId, ['medicine_item'])
      : [],
  ]);

  const isMedicineCat = (item) =>
    /\b(medicine|medicines|vaccine|vaccines|veterinary|pharma|pharmaceutical|health)\b/i.test(
      String(item?.category?.name || '')
    );
  const isFeedCat = (item) =>
    /\b(feed|feeds|ration|mash|pellet)\b/i.test(String(item?.category?.name || ''));

  const categorizedMeds = allActiveItems.filter(isMedicineCat);
  const nonFeedItems = allActiveItems.filter((item) => !isFeedCat(item));
  const selected = categorizedMeds.length > 0
    ? [
        ...categorizedMeds,
        ...allActiveItems.filter((item) => !isMedicineCat(item) && !isFeedCat(item)),
      ]
    : nonFeedItems.length > 0
      ? nonFeedItems
      : allActiveItems;

  const prodMedicineItems = selected.map((item) => {
    const validUom = item.uom && item.uom.status !== 'inactive' ? item.uom : null;
    return {
      ...item,
      uomSymbol: validUom?.symbol || validUom?.name || '',
      hasConfiguredUom: Boolean(validUom && (validUom.symbol || validUom.name)),
      isTestMaster: false,
    };
  });

  const testMedicineItems = testMeds.map((t) => ({
    _id: t._id,
    code: t.code,
    name: t.name,
    status: t.status,
    uom: null,
    uomSymbol: t.defaultUnit || 'Doses',
    hasConfiguredUom: false,
    isTestMaster: true,
  }));

  return {
    medicineItems: [...prodMedicineItems, ...testMedicineItems],
    testingModeEnabled,
  };
}

export async function listApprovedUnitsForVaccination(companyId) {
  const companyUoms = await UnitOfMeasurement.find({ company: companyId, status: 'active' })
    .select('name symbol code')
    .sort({ symbol: 1 })
    .lean();

  const unitSet = new Set(DEFAULT_VACCINATION_DOSE_UNITS);
  for (const u of companyUoms) {
    if (u.symbol) unitSet.add(u.symbol);
  }

  return {
    units: Array.from(unitSet),
    companyUoms,
  };
}

export async function listVaccinationLogs(companyId, filters = {}) {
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

  const medicineId = filters.medicineItemId || filters.medicineItem || filters.medicine_item_id;
  if (medicineId) {
    if (!isValidObjectId(medicineId)) {
      throw createServiceError('Invalid Medicine / Vaccine Item filter.', 'INVALID_ID', 400);
    }
    query.medicineItem = medicineId;
  }

  if (filters.date) {
    const parsed = parseDateValue(filters.date, 'Date filter', { required: true });
    query.administeredDateKey = parsed.dateKey;
  } else if (filters.fromDate || filters.toDate) {
    query.administeredDateKey = {};
    if (filters.fromDate) {
      query.administeredDateKey.$gte = parseDateValue(filters.fromDate, 'From date', { required: true }).dateKey;
    }
    if (filters.toDate) {
      query.administeredDateKey.$lte = parseDateValue(filters.toDate, 'To date', { required: true }).dateKey;
    }
  }

  if (filters.search) {
    const trimmed = String(filters.search).trim();
    const regex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ vaccLogId: regex }, { stockBatchLotId: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [vaccinationLogs, total, draftCount, pendingCount, approvedCount] = await Promise.all([
    populateVaccinationQuery(
      BreederVaccinationLog.find(query)
        .sort({ administeredDateKey: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    BreederVaccinationLog.countDocuments(query),
    BreederVaccinationLog.countDocuments({ ...baseScope, status: 'draft' }),
    BreederVaccinationLog.countDocuments({ ...baseScope, status: 'pending_approval' }),
    BreederVaccinationLog.countDocuments({ ...baseScope, status: 'approved' }),
  ]);

  await hydrateMedicineRefs(vaccinationLogs, { StockItemModel: StockItem });

  return {
    vaccinationLogs,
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

export async function getVaccinationLogById(companyId, id, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid vaccination log ID.', 'INVALID_ID', 400);
  }
  const doc = await populateVaccinationQuery(
    BreederVaccinationLog.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Vaccination / medicine log record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch?._id || doc.branch, scopedBranchId);
  await hydrateMedicineRefs([doc], { StockItemModel: StockItem });
  return doc;
}

export async function createVaccinationLog(companyId, payload = {}, userId = null, scopedBranchId = null) {
  const flockId = payload.flock || payload.flockId || payload.flock_batch_id;
  const medicineId = payload.medicineItem || payload.medicineItemId || payload.medicine_item_id;

  const { flockDoc, primaryShedId } = await validateFlockRef(companyId, flockId, scopedBranchId);
  const { medicineDoc, medicineItemSource, isTestRecord } = await validateMedicineRef(companyId, medicineId);
  const validated = await validateVaccinationPayload(companyId, medicineDoc, payload);

  const branchId = flockDoc.branch || scopedBranchId || null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const vaccLogId = await allocateNextVaccLogId(companyId);
    try {
      const created = await BreederVaccinationLog.create({
        company: companyId,
        branch: branchId,
        vaccLogId,
        flock: flockDoc._id,
        shed: primaryShedId,
        medicineItem: medicineDoc._id,
        medicineItemSource,
        isTestRecord,
        ...validated,
        status: 'draft',
        inventorySyncStatus: isTestRecord ? 'not_applicable' : 'pending_integration',
        inventoryVoucherRef: null,
        createdBy: userId || null,
        updatedBy: userId || null,
      });

      await writeAudit({
        action: 'BREEDER_VACCINATION_CREATED',
        targetId: created._id,
        targetName: `${created.vaccLogId} (${flockDoc.flockCode} / ${medicineDoc.code})`,
        companyId,
        userId,
        newValues: created.toObject(),
      });

      return getVaccinationLogById(companyId, created._id, scopedBranchId);
    } catch (err) {
      if (err?.code === 11000 && err?.keyPattern?.vaccLogId && attempt < 2) {
        continue;
      }
      throw err;
    }
  }

  throw createServiceError('Unable to allocate vaccination log ID. Please retry.', 'INTERNAL_ERROR', 500);
}

export async function updateVaccinationLog(companyId, id, payload = {}, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid vaccination log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederVaccinationLog.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Vaccination / medicine log record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved vaccination records are locked and cannot be edited.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval vaccination records cannot be edited.',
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
  const nextMedicineId = payload.medicineItem ?? payload.medicineItemId ?? payload.medicine_item_id ?? doc.medicineItem;

  const { flockDoc, primaryShedId } = await validateFlockRef(companyId, nextFlockId, scopedBranchId);
  const { medicineDoc, medicineItemSource, isTestRecord } = await validateMedicineRef(
    companyId,
    nextMedicineId,
    { allowTestMastersOnExisting: Boolean(doc.isTestRecord) && String(nextMedicineId) === String(doc.medicineItem) }
  );
  const validated = await validateVaccinationPayload(companyId, medicineDoc, payload, doc);

  doc.flock = flockDoc._id;
  doc.shed = primaryShedId;
  doc.branch = flockDoc.branch || scopedBranchId || null;
  doc.medicineItem = medicineDoc._id;
  doc.medicineItemSource = medicineItemSource;
  doc.isTestRecord = isTestRecord;
  doc.inventorySyncStatus = isTestRecord ? 'not_applicable' : 'pending_integration';
  doc.stockBatchLotId = validated.stockBatchLotId;
  doc.scheduledAge = validated.scheduledAge;
  doc.scheduledAgeUnit = validated.scheduledAgeUnit;
  doc.scheduledDate = validated.scheduledDate;
  doc.scheduledDateKey = validated.scheduledDateKey;
  doc.administeredDate = validated.administeredDate;
  doc.administeredDateKey = validated.administeredDateKey;
  doc.doseQuantity = validated.doseQuantity;
  doc.unit = validated.unit;
  doc.remarks = validated.remarks;
  doc.updatedBy = userId || null;

  await doc.save();

  await writeAudit({
    action: 'BREEDER_VACCINATION_UPDATED',
    targetId: doc._id,
    targetName: `${doc.vaccLogId} (${flockDoc.flockCode} / ${medicineDoc.code})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getVaccinationLogById(companyId, doc._id, scopedBranchId);
}

export async function submitVaccinationLog(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid vaccination log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederVaccinationLog.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Vaccination / medicine log record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This vaccination record is already approved.', 'ALREADY_APPROVED', 409);
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError('This vaccination record is already pending approval.', 'ALREADY_SUBMITTED', 409);
  }

  await validateFlockRef(companyId, doc.flock, scopedBranchId);
  await validateMedicineRef(companyId, doc.medicineItem, {
    allowTestMastersOnExisting: Boolean(doc.isTestRecord),
  });

  const oldSnapshot = doc.toObject();
  doc.status = 'pending_approval';
  doc.submittedBy = userId || null;
  doc.submittedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_VACCINATION_SUBMITTED',
    targetId: doc._id,
    targetName: doc.vaccLogId,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getVaccinationLogById(companyId, doc._id, scopedBranchId);
}

export async function approveVaccinationLog(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid vaccination log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederVaccinationLog.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Vaccination / medicine log record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError('This vaccination record is already approved.', 'ALREADY_APPROVED', 409);
  }

  await validateFlockRef(companyId, doc.flock, scopedBranchId);
  const { isTestRecord } = await validateMedicineRef(companyId, doc.medicineItem, {
    allowTestMastersOnExisting: Boolean(doc.isTestRecord),
  });

  const oldSnapshot = doc.toObject();
  doc.status = 'approved';
  doc.approvedBy = userId || null;
  doc.approvedAt = new Date();
  doc.updatedBy = userId || null;

  if (doc.isTestRecord || isTestRecord) {
    doc.isTestRecord = true;
    doc.inventorySyncStatus = 'not_applicable';
    doc.inventoryVoucherRef = null;
  } else {
    // Documented no-op hook for future Inventory FEFO lot allocation (never deducts stock)
    const hookResult = await notifyInventoryOnVaccinationApproval({
      companyId: String(companyId),
      branchId: doc.branch ? String(doc.branch) : null,
      vaccinationLogObjectId: String(doc._id),
      vaccLogId: doc.vaccLogId,
      flockId: String(doc.flock),
      shedId: doc.shed ? String(doc.shed) : null,
      medicineItemId: String(doc.medicineItem),
      stockBatchLotId: doc.stockBatchLotId || null,
      administeredDate: doc.administeredDate,
      administeredDateKey: doc.administeredDateKey,
      doseQuantity: doc.doseQuantity,
      unit: doc.unit,
      approvedByUserId: userId ? String(userId) : null,
    });

    doc.inventorySyncStatus = hookResult?.inventorySyncStatus || 'pending_integration';
    doc.inventoryVoucherRef = hookResult?.inventoryVoucherId || null;
  }

  await doc.save();

  await writeAudit({
    action: 'BREEDER_VACCINATION_APPROVED',
    targetId: doc._id,
    targetName: doc.vaccLogId,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getVaccinationLogById(companyId, doc._id, scopedBranchId);
}

export async function deleteVaccinationLog(companyId, id, userId = null, scopedBranchId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid vaccination log ID.', 'INVALID_ID', 400);
  }

  const doc = await BreederVaccinationLog.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Vaccination / medicine log record not found.', 'NOT_FOUND', 404);
  }
  assertBranchMatchesScope(doc.branch, scopedBranchId);

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved vaccination records cannot be deleted.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval vaccination records cannot be deleted.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }

  const oldSnapshot = doc.toObject();
  await BreederVaccinationLog.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'BREEDER_VACCINATION_DELETED',
    targetId: doc._id,
    targetName: doc.vaccLogId,
    companyId,
    userId,
    oldValues: oldSnapshot,
  });

  return { deleted: true, _id: String(id) };
}
