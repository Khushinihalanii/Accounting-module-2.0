import mongoose from 'mongoose';
import HatcheryEggInward, {
  EGG_INWARD_SOURCE_TYPES,
  EGG_INWARD_STATUSES,
  EGG_CONDITION_OPTIONS,
} from '../models/HatcheryEggInward.js';
import HatcheryConfig from '../models/HatcheryConfig.js';
import BreederEggDispatch from '../models/BreederEggDispatch.js';
import BreederBreed from '../models/BreederBreed.js';
import Branch from '../models/Branch.js';
import Employee from '../models/Employee.js';
import Vendor from '../models/Vendor.js';
import Transporter from '../models/Transporter.js';
import AuditLog from '../models/AuditLog.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';

function createServiceError(message, code = 'HATCHERY_INWARD_ERROR', statusCode = 400, details = null) {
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
  return {
    date: new Date(y, m - 1, d, 12, 0, 0, 0),
    dateKey,
  };
}

function parseStrictInteger(rawValue, fieldLabel, { min = 0, defaultValue = undefined } = {}) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    if (defaultValue !== undefined) return defaultValue;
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
          ? `${fieldLabel} must be a positive whole number greater than zero.`
          : `${fieldLabel} cannot be negative.`,
        'VALIDATION_ERROR',
        400
      );
    }
    return parsed;
  }
  if (typeof rawValue === 'number') {
    if (!Number.isFinite(rawValue)) {
      throw createServiceError(`${fieldLabel} must be a valid whole number.`, 'VALIDATION_ERROR', 400);
    }
    if (!Number.isInteger(rawValue)) {
      throw createServiceError(`${fieldLabel} cannot contain decimal values.`, 'VALIDATION_ERROR', 400);
    }
    if (rawValue < min) {
      throw createServiceError(
        min === 1
          ? `${fieldLabel} must be a positive whole number greater than zero.`
          : `${fieldLabel} cannot be negative.`,
        'VALIDATION_ERROR',
        400
      );
    }
    return rawValue;
  }
  throw createServiceError(`${fieldLabel} must be a whole integer.`, 'VALIDATION_ERROR', 400);
}

function parseOptionalTemperature(rawValue, rawUnit = 'C') {
  const unit = rawUnit === 'F' ? 'F' : 'C';
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    return { arrivalTemperature: null, arrivalTempUnit: unit };
  }
  if (typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    throw createServiceError('Arrival temperature must be a valid number.', 'VALIDATION_ERROR', 400);
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num)) {
    throw createServiceError('Arrival temperature must be a valid number.', 'VALIDATION_ERROR', 400);
  }
  if (unit === 'C' && (num < -20 || num > 60)) {
    throw createServiceError('Arrival temperature (°C) must be between -20°C and 60°C.', 'VALIDATION_ERROR', 400);
  }
  if (unit === 'F' && (num < -4 || num > 140)) {
    throw createServiceError('Arrival temperature (°F) must be between -4°F and 140°F.', 'VALIDATION_ERROR', 400);
  }
  return { arrivalTemperature: Math.round(num * 100) / 100, arrivalTempUnit: unit };
}

function sanitizeAttachment(rawAttachment) {
  if (rawAttachment === undefined || rawAttachment === null) return null;
  if (typeof rawAttachment !== 'object') {
    throw createServiceError('Invalid supporting document payload.', 'VALIDATION_ERROR', 400);
  }
  const dataUrl = String(rawAttachment.dataUrl || '').trim();
  const fileName = String(rawAttachment.fileName || '').trim();
  if (!dataUrl && !fileName) return null;

  if (dataUrl && !/^data:[a-z0-9.+-]+\/[a-z0-9.+-]+;base64,/i.test(dataUrl)) {
    throw createServiceError('Supporting document must be a valid base64 data URL.', 'VALIDATION_ERROR', 400);
  }
  const size = Number(rawAttachment.size || 0);
  if (size > 2 * 1024 * 1024 || dataUrl.length > 2.8 * 1024 * 1024) {
    throw createServiceError('Supporting document size must not exceed 1.5 MB.', 'VALIDATION_ERROR', 400);
  }

  return {
    fileName: fileName.slice(0, 255) || 'attachment',
    mimeType: String(rawAttachment.mimeType || '').trim().slice(0, 120),
    size: Number.isFinite(size) && size >= 0 ? Math.round(size) : 0,
    dataUrl,
    uploadedAt: rawAttachment.uploadedAt ? new Date(rawAttachment.uploadedAt) : new Date(),
  };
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
      targetType: 'HatcheryEggInward',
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

function populateInwardQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate({
      path: 'breederDispatch',
      select: 'dispatchId dispatchDate dispatchDateKey quantityDispatched challanRef status branch flock shed destinationBranch',
      populate: [
        { path: 'branch', select: 'name code' },
        { path: 'flock', select: 'flockCode flockName' },
        { path: 'shed', select: 'shedCode shedName' },
      ],
    })
    .populate('sourceBranch', 'name code')
    .populate('sourceFlock', 'flockCode flockName breed')
    .populate('sourceShed', 'shedCode shedName')
    .populate('breed', 'breedCode breedName')
    .populate('supplierVendor', 'vendorCode vendorName mobile city')
    .populate('transporter', 'transporterCode transporterName defaultVehicleNumber mobile')
    .populate('receivedByEmployee', 'employeeCode fullName designation department branchId')
    .populate('createdBy', 'name email')
    .populate('submittedBy', 'name email')
    .populate('approvedBy', 'name email')
    .populate('rejectedBy', 'name email');
}

export async function previewInwardNumber(companyId, branchId = null) {
  const result = await previewNextCode({
    companyId,
    branchId,
    ...MASTER_CODE_CONFIG.HatcheryEggInward,
    model: HatcheryEggInward,
  });
  return { code: result.code, scopeKey: result.scopeKey, unitPrefix: result.unitPrefix };
}

export async function getInwardMasterOptions(companyId, readFilter, authorizedBranchIds = []) {
  const branchQuery = { company: companyId, status: { $ne: 'inactive' } };
  if (readFilter?.mongoFilter !== undefined) {
    branchQuery._id = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    branchQuery._id = { $in: authorizedBranchIds };
  }

  const branchScopeValues =
    readFilter?.mongoFilter !== undefined
      ? [readFilter.mongoFilter]
      : readFilter?.canAccessAllBranches
      ? null
      : authorizedBranchIds;

  const employeeQuery = {
    companyId,
    employmentStatus: { $in: ['Active', 'Probation'] },
  };
  if (branchScopeValues) {
    employeeQuery.$or = [{ branchId: null }, { branchId: { $in: branchScopeValues } }];
  }

  const vendorQuery = {
    companyId,
    status: 'Active',
    partyRole: { $in: ['Supplier', 'Both'] },
  };
  if (branchScopeValues) {
    vendorQuery.$or = [{ branchId: null }, { branchId: { $in: branchScopeValues } }];
  }

  const transporterQuery = {
    companyId,
    status: 'Active',
  };
  if (branchScopeValues) {
    transporterQuery.$or = [{ branchId: null }, { branchId: { $in: branchScopeValues } }];
  }

  const configQuery = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    configQuery.branch = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    configQuery.branch = { $in: authorizedBranchIds };
  }

  const [branches, configs, vendors, transporters, employees, breeds] = await Promise.all([
    Branch.find(branchQuery).select('_id name code status city state').sort({ name: 1 }).lean(),
    HatcheryConfig.find(configQuery)
      .select('branch allowExternalEggInward defaultTempUnit unitCode unitName')
      .lean(),
    Vendor.find(vendorQuery)
      .select('_id vendorCode vendorName branchId mobile city partyRole status')
      .sort({ vendorName: 1 })
      .limit(200)
      .lean(),
    Transporter.find(transporterQuery)
      .select('_id transporterCode transporterName branchId defaultVehicleNumber mobile status')
      .sort({ transporterName: 1 })
      .limit(200)
      .lean(),
    Employee.find(employeeQuery)
      .select('_id employeeCode fullName department designation branchId employmentStatus')
      .sort({ fullName: 1 })
      .limit(250)
      .lean(),
    BreederBreed.find({ company: companyId, status: 'active' })
      .select('_id breedCode breedName speciesCategory')
      .sort({ breedName: 1 })
      .lean(),
  ]);

  return {
    branches,
    branchConfigs: configs,
    vendors,
    transporters,
    employees,
    breeds,
    conditionOptions: EGG_CONDITION_OPTIONS,
  };
}

export async function listEligibleDispatches(companyId, filters = {}, readFilter, authorizedBranchIds = []) {
  const dispatchQuery = {
    company: companyId,
    status: 'approved',
  };

  if (filters.branchId && filters.branchId !== 'all' && filters.branchId !== 'consolidated') {
    if (!isValidObjectId(filters.branchId)) {
      throw createServiceError('Invalid Hatchery branch filter.', 'INVALID_ID', 400);
    }
    if (!readFilter?.canAccessAllBranches && !authorizedBranchIds.some((id) => String(id) === String(filters.branchId))) {
      throw createServiceError('Access denied for the selected branch.', 'FORBIDDEN', 403);
    }
    dispatchQuery.destinationBranch = filters.branchId;
  } else if (readFilter?.mongoFilter !== undefined) {
    dispatchQuery.destinationBranch = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    dispatchQuery.destinationBranch = { $in: authorizedBranchIds };
  }

  const activeInwardQuery = {
    company: companyId,
    breederDispatch: { $ne: null },
    status: { $in: ['draft', 'pending_approval', 'approved'] },
  };
  if (filters.excludeInwardId && isValidObjectId(filters.excludeInwardId)) {
    activeInwardQuery._id = { $ne: filters.excludeInwardId };
  }

  const linkedInwards = await HatcheryEggInward.find(activeInwardQuery)
    .select('breederDispatch')
    .lean();
  const excludedDispatchIds = linkedInwards
    .map((r) => r.breederDispatch)
    .filter(Boolean);

  if (excludedDispatchIds.length > 0) {
    dispatchQuery._id = { $nin: excludedDispatchIds };
  }

  const dispatches = await BreederEggDispatch.find(dispatchQuery)
    .populate('branch', 'name code')
    .populate('destinationBranch', 'name code')
    .populate({
      path: 'flock',
      select: 'flockCode flockName breed lifecycleStage status',
      populate: { path: 'breed', select: 'breedCode breedName' },
    })
    .populate('shed', 'shedCode shedName')
    .sort({ dispatchDateKey: -1, createdAt: -1 })
    .limit(150)
    .lean();

  return { dispatches };
}

export async function listEggInwards(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }

  const query = { ...baseScope };

  if (filters.status && EGG_INWARD_STATUSES.includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }

  if (filters.sourceType && EGG_INWARD_SOURCE_TYPES.includes(String(filters.sourceType).toLowerCase())) {
    query.sourceType = String(filters.sourceType).toLowerCase();
  }

  if (filters.eligibleForGrading === 'true' || filters.eligibleForGrading === true) {
    query.eligibleForGrading = true;
    query.status = 'approved';
  }

  if (filters.date) {
    query.inwardDateKey = parseRequiredDate(filters.date, 'Inward date filter').dateKey;
  } else if (filters.fromDate || filters.toDate) {
    query.inwardDateKey = {};
    if (filters.fromDate) query.inwardDateKey.$gte = parseRequiredDate(filters.fromDate, 'From date').dateKey;
    if (filters.toDate) query.inwardDateKey.$lte = parseRequiredDate(filters.toDate, 'To date').dateKey;
  }

  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [
      { inwardNumber: regex },
      { sourceName: regex },
      { dispatchReferenceSnapshot: regex },
      { challanReference: regex },
      { vehicleNumber: regex },
      { driverName: regex },
      { remarks: regex },
    ];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [inwards, total, draftCount, pendingCount, approvedCount, rejectedCount, acceptedAgg] =
    await Promise.all([
      populateInwardQuery(
        HatcheryEggInward.find(query)
          .sort({ inwardDateKey: -1, createdAt: -1 })
          .skip(skip)
          .limit(limit)
      ).lean(),
      HatcheryEggInward.countDocuments(query),
      HatcheryEggInward.countDocuments({ ...baseScope, status: 'draft' }),
      HatcheryEggInward.countDocuments({ ...baseScope, status: 'pending_approval' }),
      HatcheryEggInward.countDocuments({ ...baseScope, status: 'approved' }),
      HatcheryEggInward.countDocuments({ ...baseScope, status: 'rejected' }),
      HatcheryEggInward.aggregate([
        { $match: { ...baseScope, status: 'approved' } },
        { $group: { _id: null, totalAcceptedEggs: { $sum: '$acceptedEggs' } } },
      ]),
    ]);

  return {
    inwards,
    stats: {
      total: draftCount + pendingCount + approvedCount + rejectedCount,
      draft: draftCount,
      pendingApproval: pendingCount,
      approved: approvedCount,
      rejected: rejectedCount,
      totalAcceptedEggs: acceptedAgg?.[0]?.totalAcceptedEggs || 0,
    },
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getEggInwardById(companyId, id) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg inward ID.', 'INVALID_ID', 400);
  }
  const doc = await populateInwardQuery(
    HatcheryEggInward.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Hatching egg inward record not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

async function resolveAndValidateSource({
  companyId,
  branchDoc,
  sourceType,
  payload,
  excludeInwardId = null,
}) {
  if (!EGG_INWARD_SOURCE_TYPES.includes(sourceType)) {
    throw createServiceError(
      'Source type must be breeder_farm or external_supplier.',
      'VALIDATION_ERROR',
      400
    );
  }

  if (sourceType === 'breeder_farm') {
    const dispatchIdParam = payload.breederDispatch || payload.breederDispatchId || payload.dispatchId;
    if (!dispatchIdParam || !isValidObjectId(dispatchIdParam)) {
      throw createServiceError(
        'An approved Breeder Egg Dispatch reference is required for Breeder Farm inward.',
        'VALIDATION_ERROR',
        400
      );
    }

    const dispatchDoc = await BreederEggDispatch.findOne({
      _id: dispatchIdParam,
      company: companyId,
    })
      .populate('branch', 'name code')
      .populate({
        path: 'flock',
        select: 'flockCode flockName breed',
      })
      .lean();

    if (!dispatchDoc) {
      throw createServiceError(
        'Selected Breeder Egg Dispatch was not found in this company.',
        'INVALID_REFERENCE',
        400
      );
    }

    if (dispatchDoc.status !== 'approved') {
      throw createServiceError(
        `Breeder Egg Dispatch ${dispatchDoc.dispatchId} is "${dispatchDoc.status}" and is not eligible for inward. Only approved dispatches can be inwarded.`,
        'DISPATCH_NOT_APPROVED',
        400
      );
    }

    if (String(dispatchDoc.destinationBranch) !== String(branchDoc._id)) {
      throw createServiceError(
        `Breeder Egg Dispatch ${dispatchDoc.dispatchId} is destined for a different branch and cannot be inwarded into ${branchDoc.name}.`,
        'BRANCH_MISMATCH',
        403
      );
    }

    const dupQuery = {
      company: companyId,
      breederDispatch: dispatchDoc._id,
      status: { $in: ['draft', 'pending_approval', 'approved'] },
    };
    if (excludeInwardId) {
      dupQuery._id = { $ne: excludeInwardId };
    }
    const existingInward = await HatcheryEggInward.findOne(dupQuery)
      .select('inwardNumber status')
      .lean();
    if (existingInward) {
      throw createServiceError(
        `Breeder Egg Dispatch ${dispatchDoc.dispatchId} has already been inwarded under ${existingInward.inwardNumber} (${existingInward.status}).`,
        'DUPLICATE_DISPATCH_INWARD',
        409
      );
    }

    const farmBranchLabel = dispatchDoc.branch
      ? `${dispatchDoc.branch.name} (${dispatchDoc.branch.code})`
      : 'Breeder Farm';
    const flockLabel = dispatchDoc.flock
      ? `${dispatchDoc.flock.flockCode} - ${dispatchDoc.flock.flockName}`
      : '';
    const sourceName = flockLabel ? `${farmBranchLabel} — ${flockLabel}` : farmBranchLabel;

    const challanReference = String(
      payload.challanReference ?? dispatchDoc.challanRef ?? ''
    )
      .trim()
      .toUpperCase()
      .slice(0, 100);

    return {
      sourceType: 'breeder_farm',
      breederDispatch: dispatchDoc._id,
      sourceBranch: dispatchDoc.branch?._id || dispatchDoc.branch || null,
      sourceFlock: dispatchDoc.flock?._id || dispatchDoc.flock || null,
      sourceShed: dispatchDoc.shed || null,
      breed: dispatchDoc.flock?.breed || null,
      supplierVendor: null,
      sourceName,
      dispatchReferenceSnapshot: dispatchDoc.dispatchId,
      challanReference,
      dispatchDoc,
    };
  }

  // External Supplier workflow
  const configDoc = await HatcheryConfig.findOne({ company: companyId, branch: branchDoc._id })
    .select('allowExternalEggInward')
    .lean();
  if (configDoc && configDoc.allowExternalEggInward === false) {
    throw createServiceError(
      `External egg inward is disabled in Hatchery Configuration for ${branchDoc.name}.`,
      'EXTERNAL_INWARD_DISABLED',
      400
    );
  }

  const vendorId = payload.supplierVendor || payload.vendorId || payload.supplierId;
  if (!vendorId || !isValidObjectId(vendorId)) {
    throw createServiceError(
      'External supplier (Vendor Master) selection is required.',
      'VALIDATION_ERROR',
      400
    );
  }

  const vendorDoc = await Vendor.findOne({
    _id: vendorId,
    companyId,
  })
    .select('_id vendorCode vendorName branchId partyRole status')
    .lean();

  if (!vendorDoc) {
    throw createServiceError(
      'Selected Supplier / Vendor does not belong to this company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (vendorDoc.status !== 'Active') {
    throw createServiceError(
      `Supplier "${vendorDoc.vendorName}" is ${vendorDoc.status} and cannot be selected.`,
      'INACTIVE_MASTER',
      400
    );
  }
  if (vendorDoc.branchId && String(vendorDoc.branchId) !== String(branchDoc._id)) {
    throw createServiceError(
      `Selected Supplier belongs to another branch and cannot be used for ${branchDoc.name}.`,
      'BRANCH_MISMATCH',
      403
    );
  }

  let breedId = null;
  if (payload.breed) {
    if (!isValidObjectId(payload.breed)) {
      throw createServiceError('Invalid breed reference.', 'INVALID_REFERENCE', 400);
    }
    const breedDoc = await BreederBreed.findOne({
      _id: payload.breed,
      company: companyId,
      status: 'active',
    })
      .select('_id')
      .lean();
    if (!breedDoc) {
      throw createServiceError(
        'Selected breed was not found or is inactive.',
        'INVALID_REFERENCE',
        400
      );
    }
    breedId = breedDoc._id;
  }

  const challanReference = String(payload.challanReference || '')
    .trim()
    .toUpperCase()
    .slice(0, 100);

  return {
    sourceType: 'external_supplier',
    breederDispatch: null,
    sourceBranch: null,
    sourceFlock: null,
    sourceShed: null,
    breed: breedId,
    supplierVendor: vendorDoc._id,
    sourceName: `${vendorDoc.vendorName} (${vendorDoc.vendorCode})`,
    dispatchReferenceSnapshot: challanReference || 'EXT-INWARD',
    challanReference,
    dispatchDoc: null,
  };
}

async function resolveOptionalPersonnelAndTransport(companyId, branchDoc, payload) {
  let receivedByEmployee = null;
  const empId = payload.receivedByEmployee || payload.receivedBy;
  if (empId) {
    if (!isValidObjectId(empId)) {
      throw createServiceError('Invalid Receiving Employee reference.', 'INVALID_REFERENCE', 400);
    }
    const empDoc = await Employee.findOne({
      _id: empId,
      companyId,
    })
      .select('_id employeeCode fullName branchId employmentStatus')
      .lean();
    if (!empDoc) {
      throw createServiceError(
        'Selected Receiving Employee does not belong to this company or was not found.',
        'INVALID_REFERENCE',
        400
      );
    }
    if (!['Active', 'Probation'].includes(empDoc.employmentStatus)) {
      throw createServiceError(
        `Employee ${empDoc.fullName} is ${empDoc.employmentStatus} and cannot receive inward lots.`,
        'INACTIVE_MASTER',
        400
      );
    }
    if (empDoc.branchId && String(empDoc.branchId) !== String(branchDoc._id)) {
      throw createServiceError(
        `Employee ${empDoc.fullName} is assigned to a different branch and cannot receive inward for ${branchDoc.name}.`,
        'BRANCH_MISMATCH',
        403
      );
    }
    receivedByEmployee = empDoc._id;
  }

  let transporter = null;
  let transporterName = String(payload.transporterName || '').trim().slice(0, 150);
  let defaultVehicleFromTransporter = '';
  const transporterId = payload.transporter || payload.transporterId;
  if (transporterId) {
    if (!isValidObjectId(transporterId)) {
      throw createServiceError('Invalid Transporter reference.', 'INVALID_REFERENCE', 400);
    }
    const transporterDoc = await Transporter.findOne({
      _id: transporterId,
      companyId,
    })
      .select('_id transporterName branchId status defaultVehicleNumber')
      .lean();
    if (!transporterDoc) {
      throw createServiceError(
        'Selected Transporter does not belong to this company or was not found.',
        'INVALID_REFERENCE',
        400
      );
    }
    if (transporterDoc.status !== 'Active') {
      throw createServiceError(
        `Transporter "${transporterDoc.transporterName}" is inactive.`,
        'INACTIVE_MASTER',
        400
      );
    }
    if (transporterDoc.branchId && String(transporterDoc.branchId) !== String(branchDoc._id)) {
      throw createServiceError(
        `Selected Transporter belongs to a different branch.`,
        'BRANCH_MISMATCH',
        403
      );
    }
    transporter = transporterDoc._id;
    if (!transporterName) transporterName = transporterDoc.transporterName;
    defaultVehicleFromTransporter = transporterDoc.defaultVehicleNumber || '';
  }

  const vehicleNumber = String(payload.vehicleNumber ?? defaultVehicleFromTransporter ?? '')
    .trim()
    .toUpperCase()
    .slice(0, 40);
  const driverName = String(payload.driverName || '').trim().slice(0, 120);
  const driverContact = String(payload.driverContact || '').trim().slice(0, 30);
  const transportDetails = String(payload.transportDetails || '').trim().slice(0, 500);

  return {
    receivedByEmployee,
    transporter,
    transporterName,
    vehicleNumber,
    driverName,
    driverContact,
    transportDetails,
  };
}

function validateAndComputeQuantities(payload, dispatchDoc = null) {
  const eggsReceived = parseStrictInteger(payload.eggsReceived, 'Eggs received', { min: 1 });
  const transitBrokenEggs = parseStrictInteger(payload.transitBrokenEggs, 'Transit broken eggs', {
    min: 0,
    defaultValue: 0,
  });
  const otherRejectedEggs = parseStrictInteger(
    payload.otherRejectedEggs,
    'Other rejected/damaged eggs',
    {
      min: 0,
      defaultValue: 0,
    }
  );

  const totalDeductions = transitBrokenEggs + otherRejectedEggs;
  if (totalDeductions > eggsReceived) {
    throw createServiceError(
      `Transit broken (${transitBrokenEggs}) + other rejected (${otherRejectedEggs}) = ${totalDeductions} cannot exceed eggs received (${eggsReceived}).`,
      'VALIDATION_ERROR',
      400
    );
  }

  const acceptedEggs = eggsReceived - totalDeductions;
  if (payload.acceptedEggs !== undefined && payload.acceptedEggs !== null && String(payload.acceptedEggs).trim() !== '') {
    const providedAccepted = parseStrictInteger(payload.acceptedEggs, 'Accepted eggs', { min: 0 });
    if (providedAccepted !== acceptedEggs) {
      throw createServiceError(
        `Accepted eggs (${providedAccepted}) does not match reconciliation (${eggsReceived} - ${transitBrokenEggs} - ${otherRejectedEggs} = ${acceptedEggs}).`,
        'VALIDATION_ERROR',
        400
      );
    }
  }

  let eggsDispatched = null;
  let reconciliationDifference = null;
  if (dispatchDoc) {
    eggsDispatched = Number(dispatchDoc.quantityDispatched);
    if (eggsReceived > eggsDispatched) {
      throw createServiceError(
        `Eggs received (${eggsReceived}) cannot exceed dispatched quantity (${eggsDispatched}) for dispatch ${dispatchDoc.dispatchId}.`,
        'QUANTITY_EXCEEDS_DISPATCH',
        400
      );
    }
    reconciliationDifference = eggsDispatched - eggsReceived;
  }

  return {
    eggsDispatched,
    eggsReceived,
    transitBrokenEggs,
    otherRejectedEggs,
    acceptedEggs,
    reconciliationDifference,
  };
}

export async function createEggInward(companyId, branchDoc, payload = {}, userId = null) {
  const { date: inwardDate, dateKey: inwardDateKey } = parseRequiredDate(
    payload.inwardDate,
    'Inward date'
  );

  const sourceType = String(payload.sourceType || '').trim();
  const sourceResolved = await resolveAndValidateSource({
    companyId,
    branchDoc,
    sourceType,
    payload,
  });

  const qtyResolved = validateAndComputeQuantities(payload, sourceResolved.dispatchDoc);
  const personnelResolved = await resolveOptionalPersonnelAndTransport(companyId, branchDoc, payload);

  const branchCfg = await HatcheryConfig.findOne({ company: companyId, branch: branchDoc._id })
    .select('defaultTempUnit')
    .lean();
  const tempResolved = parseOptionalTemperature(
    payload.arrivalTemperature,
    payload.arrivalTempUnit || branchCfg?.defaultTempUnit || 'C'
  );

  const eggCondition = String(payload.eggCondition || '').trim().slice(0, 60);
  if (eggCondition && !EGG_CONDITION_OPTIONS.includes(eggCondition)) {
    throw createServiceError(
      `Egg condition must be one of: ${EGG_CONDITION_OPTIONS.join(', ')}.`,
      'VALIDATION_ERROR',
      400
    );
  }

  const qualityObservations = String(payload.qualityObservations || '').trim().slice(0, 1000);
  const remarks = String(payload.remarks || '').trim().slice(0, 1000);
  const attachment = sanitizeAttachment(payload.attachment);

  const manualCode = String(payload.inwardNumber || '').trim().toUpperCase();
  if (manualCode) {
    const dupCode = await HatcheryEggInward.findOne({ company: companyId, inwardNumber: manualCode })
      .select('_id')
      .lean();
    if (dupCode) {
      throw createServiceError(`Inward number "${manualCode}" already exists.`, 'DUPLICATE_CODE', 409);
    }
  }

  try {
    const created = await saveWithCodeRetry(
      async (assignedCode) => {
        if (manualCode) {
          await syncSequenceFloor({
            companyId,
            branchId: branchDoc._id,
            ...MASTER_CODE_CONFIG.HatcheryEggInward,
            codeValue: manualCode,
          });
        }
        return HatcheryEggInward.create({
          company: companyId,
          branch: branchDoc._id,
          inwardNumber: assignedCode,
          inwardDate,
          inwardDateKey,
          sourceType: sourceResolved.sourceType,
          breederDispatch: sourceResolved.breederDispatch,
          sourceBranch: sourceResolved.sourceBranch,
          sourceFlock: sourceResolved.sourceFlock,
          sourceShed: sourceResolved.sourceShed,
          breed: sourceResolved.breed,
          supplierVendor: sourceResolved.supplierVendor,
          sourceName: sourceResolved.sourceName,
          dispatchReferenceSnapshot: sourceResolved.dispatchReferenceSnapshot,
          challanReference: sourceResolved.challanReference,
          ...personnelResolved,
          ...qtyResolved,
          eggCondition,
          ...tempResolved,
          qualityObservations,
          remarks,
          attachment,
          status: 'draft',
          eligibleForGrading: false,
          inventorySyncStatus: 'pending_integration',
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
              ...MASTER_CODE_CONFIG.HatcheryEggInward,
              model: HatcheryEggInward,
            })
    );

    await writeAudit({
      action: 'HATCHERY_EGG_INWARD_CREATED',
      targetId: created._id,
      targetName: `${created.inwardNumber} (${created.sourceName})`,
      companyId,
      userId,
      newValues: created.toObject(),
      details: { branchId: branchDoc._id, sourceType: created.sourceType },
    });

    return getEggInwardById(companyId, created._id);
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.breederDispatch) {
      throw createServiceError(
        'This Breeder Egg Dispatch already has an active Hatchery Egg Inward record and cannot be inwarded twice.',
        'DUPLICATE_DISPATCH_INWARD',
        409
      );
    }
    throw err;
  }
}

export async function updateEggInward(companyId, id, payload = {}, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg inward ID.', 'INVALID_ID', 400);
  }

  const doc = await HatcheryEggInward.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatching egg inward record not found.', 'NOT_FOUND', 404);
  }

  if (doc.status === 'approved') {
    throw createServiceError(
      'Approved egg inward records are locked and cannot be edited.',
      'IMMUTABLE_APPROVED_RECORD',
      409
    );
  }
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval egg inward records cannot be edited.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }
  if (doc.status === 'rejected') {
    throw createServiceError(
      'Rejected egg inward records cannot be edited. Create a new inward entry if needed.',
      'IMMUTABLE_REJECTED_RECORD',
      409
    );
  }

  if (payload.status !== undefined && payload.status !== 'draft') {
    throw createServiceError(
      'Status cannot be changed directly via edit. Use Submit, Approve, or Reject workflow endpoints.',
      'INVALID_WORKFLOW_TRANSITION',
      400
    );
  }
  if (payload.inwardNumber !== undefined) {
    assertCodeImmutable(doc.inwardNumber, payload.inwardNumber, 'Inward number');
  }

  const branchDoc = await Branch.findOne({ _id: doc.branch, company: companyId })
    .select('_id name code status')
    .lean();
  if (!branchDoc) {
    throw createServiceError('Associated Hatchery branch not found.', 'INVALID_REFERENCE', 400);
  }

  const oldSnapshot = doc.toObject();
  const { date: inwardDate, dateKey: inwardDateKey } = parseRequiredDate(
    payload.inwardDate ?? doc.inwardDateKey,
    'Inward date'
  );

  const nextSourceType = payload.sourceType !== undefined ? String(payload.sourceType).trim() : doc.sourceType;
  const sourceResolved = await resolveAndValidateSource({
    companyId,
    branchDoc,
    sourceType: nextSourceType,
    payload: {
      breederDispatch:
        payload.breederDispatch !== undefined ? payload.breederDispatch : doc.breederDispatch,
      supplierVendor:
        payload.supplierVendor !== undefined ? payload.supplierVendor : doc.supplierVendor,
      breed: payload.breed !== undefined ? payload.breed : doc.breed,
      challanReference:
        payload.challanReference !== undefined ? payload.challanReference : doc.challanReference,
    },
    excludeInwardId: doc._id,
  });

  const qtyResolved = validateAndComputeQuantities(
    {
      eggsReceived: payload.eggsReceived !== undefined ? payload.eggsReceived : doc.eggsReceived,
      transitBrokenEggs:
        payload.transitBrokenEggs !== undefined ? payload.transitBrokenEggs : doc.transitBrokenEggs,
      otherRejectedEggs:
        payload.otherRejectedEggs !== undefined ? payload.otherRejectedEggs : doc.otherRejectedEggs,
      acceptedEggs: payload.acceptedEggs,
    },
    sourceResolved.dispatchDoc
  );

  const personnelResolved = await resolveOptionalPersonnelAndTransport(companyId, branchDoc, {
    receivedByEmployee:
      payload.receivedByEmployee !== undefined ? payload.receivedByEmployee : doc.receivedByEmployee,
    transporter: payload.transporter !== undefined ? payload.transporter : doc.transporter,
    transporterName:
      payload.transporterName !== undefined ? payload.transporterName : doc.transporterName,
    vehicleNumber:
      payload.vehicleNumber !== undefined ? payload.vehicleNumber : doc.vehicleNumber,
    driverName: payload.driverName !== undefined ? payload.driverName : doc.driverName,
    driverContact:
      payload.driverContact !== undefined ? payload.driverContact : doc.driverContact,
    transportDetails:
      payload.transportDetails !== undefined ? payload.transportDetails : doc.transportDetails,
  });

  const nextEggCondition =
    payload.eggCondition !== undefined
      ? String(payload.eggCondition || '').trim().slice(0, 60)
      : doc.eggCondition;
  if (nextEggCondition && !EGG_CONDITION_OPTIONS.includes(nextEggCondition)) {
    throw createServiceError(
      `Egg condition must be one of: ${EGG_CONDITION_OPTIONS.join(', ')}.`,
      'VALIDATION_ERROR',
      400
    );
  }

  const tempResolved = parseOptionalTemperature(
    payload.arrivalTemperature !== undefined ? payload.arrivalTemperature : doc.arrivalTemperature,
    payload.arrivalTempUnit !== undefined ? payload.arrivalTempUnit : doc.arrivalTempUnit
  );

  doc.inwardDate = inwardDate;
  doc.inwardDateKey = inwardDateKey;
  doc.sourceType = sourceResolved.sourceType;
  doc.breederDispatch = sourceResolved.breederDispatch;
  doc.sourceBranch = sourceResolved.sourceBranch;
  doc.sourceFlock = sourceResolved.sourceFlock;
  doc.sourceShed = sourceResolved.sourceShed;
  doc.breed = sourceResolved.breed;
  doc.supplierVendor = sourceResolved.supplierVendor;
  doc.sourceName = sourceResolved.sourceName;
  doc.dispatchReferenceSnapshot = sourceResolved.dispatchReferenceSnapshot;
  doc.challanReference = sourceResolved.challanReference;
  Object.assign(doc, personnelResolved, qtyResolved, tempResolved);
  doc.eggCondition = nextEggCondition;
  if (payload.qualityObservations !== undefined) {
    doc.qualityObservations = String(payload.qualityObservations || '').trim().slice(0, 1000);
  }
  if (payload.remarks !== undefined) {
    doc.remarks = String(payload.remarks || '').trim().slice(0, 1000);
  }
  if (payload.attachment !== undefined) {
    doc.attachment = sanitizeAttachment(payload.attachment);
  }
  doc.updatedBy = userId || null;

  try {
    await doc.save();
  } catch (err) {
    if (err?.code === 11000 && err?.keyPattern?.breederDispatch) {
      throw createServiceError(
        'This Breeder Egg Dispatch already has an active Hatchery Egg Inward record and cannot be inwarded twice.',
        'DUPLICATE_DISPATCH_INWARD',
        409
      );
    }
    throw err;
  }

  await writeAudit({
    action: 'HATCHERY_EGG_INWARD_UPDATED',
    targetId: doc._id,
    targetName: `${doc.inwardNumber} (${doc.sourceName})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getEggInwardById(companyId, doc._id);
}

export async function submitEggInward(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg inward ID.', 'INVALID_ID', 400);
  }

  const existing = await HatcheryEggInward.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Hatching egg inward record not found.', 'NOT_FOUND', 404);
  }

  if (existing.status === 'pending_approval') {
    throw createServiceError('This egg inward record is already pending approval.', 'ALREADY_SUBMITTED', 409);
  }
  if (existing.status === 'approved') {
    throw createServiceError('This egg inward record is already approved.', 'ALREADY_APPROVED', 409);
  }
  if (existing.status === 'rejected') {
    throw createServiceError('Rejected egg inward records cannot be submitted.', 'ALREADY_REJECTED', 409);
  }

  if (existing.breederDispatch) {
    const dispatchDoc = await BreederEggDispatch.findOne({
      _id: existing.breederDispatch,
      company: companyId,
    })
      .select('status quantityDispatched destinationBranch dispatchId')
      .lean();
    if (!dispatchDoc || dispatchDoc.status !== 'approved') {
      throw createServiceError(
        'Linked Breeder Egg Dispatch must remain approved to submit inward.',
        'DISPATCH_NOT_APPROVED',
        400
      );
    }
    validateAndComputeQuantities(existing, dispatchDoc);
  } else {
    validateAndComputeQuantities(existing, null);
  }

  const updated = await HatcheryEggInward.findOneAndUpdate(
    { _id: id, company: companyId, status: 'draft' },
    {
      $set: {
        status: 'pending_approval',
        eligibleForGrading: false,
        submittedBy: userId || null,
        submittedAt: new Date(),
        updatedBy: userId || null,
      },
    },
    { new: true }
  );

  if (!updated) {
    throw createServiceError(
      'This egg inward record was already submitted or modified concurrently.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  await writeAudit({
    action: 'HATCHERY_EGG_INWARD_SUBMITTED',
    targetId: updated._id,
    targetName: updated.inwardNumber,
    companyId,
    userId,
    oldValues: { status: existing.status },
    newValues: { status: updated.status },
  });

  return getEggInwardById(companyId, updated._id);
}

export async function approveEggInward(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg inward ID.', 'INVALID_ID', 400);
  }

  const existing = await HatcheryEggInward.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Hatching egg inward record not found.', 'NOT_FOUND', 404);
  }

  if (existing.status === 'approved') {
    throw createServiceError('This egg inward record is already approved.', 'ALREADY_APPROVED', 409);
  }
  if (existing.status === 'rejected') {
    throw createServiceError('Rejected egg inward records cannot be approved.', 'ALREADY_REJECTED', 409);
  }

  if (existing.breederDispatch) {
    const dispatchDoc = await BreederEggDispatch.findOne({
      _id: existing.breederDispatch,
      company: companyId,
    })
      .select('status quantityDispatched destinationBranch dispatchId')
      .lean();
    if (!dispatchDoc || dispatchDoc.status !== 'approved') {
      throw createServiceError(
        'Linked Breeder Egg Dispatch must remain approved before approving egg inward.',
        'DISPATCH_NOT_APPROVED',
        400
      );
    }
    if (String(dispatchDoc.destinationBranch) !== String(existing.branch)) {
      throw createServiceError(
        'Branch mismatch between linked Breeder Egg Dispatch and Hatchery Inward.',
        'BRANCH_MISMATCH',
        403
      );
    }
    validateAndComputeQuantities(existing, dispatchDoc);
  } else {
    validateAndComputeQuantities(existing, null);
  }

  const updated = await HatcheryEggInward.findOneAndUpdate(
    { _id: id, company: companyId, status: { $in: ['draft', 'pending_approval'] } },
    {
      $set: {
        status: 'approved',
        eligibleForGrading: true,
        approvedBy: userId || null,
        approvedAt: new Date(),
        updatedBy: userId || null,
      },
    },
    { new: true }
  );

  if (!updated) {
    throw createServiceError(
      'This egg inward record was already approved, rejected, or modified concurrently.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  await writeAudit({
    action: 'HATCHERY_EGG_INWARD_APPROVED',
    targetId: updated._id,
    targetName: updated.inwardNumber,
    companyId,
    userId,
    oldValues: { status: existing.status, eligibleForGrading: existing.eligibleForGrading },
    newValues: {
      status: updated.status,
      eligibleForGrading: updated.eligibleForGrading,
      acceptedEggs: updated.acceptedEggs,
    },
  });

  return getEggInwardById(companyId, updated._id);
}

export async function rejectEggInward(companyId, id, reason = '', userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg inward ID.', 'INVALID_ID', 400);
  }

  const existing = await HatcheryEggInward.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Hatching egg inward record not found.', 'NOT_FOUND', 404);
  }

  if (existing.status === 'approved') {
    throw createServiceError('Approved egg inward records cannot be rejected.', 'ALREADY_APPROVED', 409);
  }
  if (existing.status === 'rejected') {
    throw createServiceError('This egg inward record is already rejected.', 'ALREADY_REJECTED', 409);
  }
  if (existing.status !== 'pending_approval') {
    throw createServiceError(
      'Only pending approval egg inward records can be rejected.',
      'INVALID_WORKFLOW_TRANSITION',
      409
    );
  }

  const rejectionReason = String(reason || '').trim().slice(0, 500);

  const updated = await HatcheryEggInward.findOneAndUpdate(
    { _id: id, company: companyId, status: 'pending_approval' },
    {
      $set: {
        status: 'rejected',
        eligibleForGrading: false,
        rejectedBy: userId || null,
        rejectedAt: new Date(),
        rejectionReason,
        updatedBy: userId || null,
      },
    },
    { new: true }
  );

  if (!updated) {
    throw createServiceError(
      'This egg inward record was modified concurrently.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  await writeAudit({
    action: 'HATCHERY_EGG_INWARD_REJECTED',
    targetId: updated._id,
    targetName: updated.inwardNumber,
    companyId,
    userId,
    oldValues: { status: existing.status },
    newValues: { status: updated.status, rejectionReason },
  });

  return getEggInwardById(companyId, updated._id);
}

export async function deleteEggInward(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid egg inward ID.', 'INVALID_ID', 400);
  }

  const existing = await HatcheryEggInward.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Hatching egg inward record not found.', 'NOT_FOUND', 404);
  }

  if (existing.status !== 'draft') {
    throw createServiceError(
      `Only draft egg inward records can be deleted. Current status: ${existing.status}.`,
      'IMMUTABLE_RECORD',
      409
    );
  }

  const deleted = await HatcheryEggInward.findOneAndDelete({
    _id: id,
    company: companyId,
    status: 'draft',
  });

  if (!deleted) {
    throw createServiceError(
      'Draft egg inward record could not be deleted because its status changed concurrently.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  await writeAudit({
    action: 'HATCHERY_EGG_INWARD_DELETED',
    targetId: deleted._id,
    targetName: deleted.inwardNumber,
    companyId,
    userId,
    oldValues: existing,
  });

  return { deleted: true, _id: String(id) };
}
