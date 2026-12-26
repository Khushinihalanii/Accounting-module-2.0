import mongoose from 'mongoose';
import HatcheryIncubationBatch, {
  INCUBATION_LIFECYCLE_STATUSES,
} from '../models/HatcheryIncubationBatch.js';
import HatcherySetterLoading from '../models/HatcherySetterLoading.js';
import HatcheryEnvironmentLog, {
  ENV_TURNING_STATUSES,
} from '../models/HatcheryEnvironmentLog.js';
import HatcheryCandlingAudit from '../models/HatcheryCandlingAudit.js';
import HatcheryHatcherTransfer from '../models/HatcheryHatcherTransfer.js';
import HatcheryPullout from '../models/HatcheryPullout.js';
import HatcheryVaccinationPacking from '../models/HatcheryVaccinationPacking.js';
import HatcheryDocDispatch, {
  DOC_DISPATCH_TYPES,
  DOC_DISPATCH_RECORD_STATUSES,
} from '../models/HatcheryDocDispatch.js';
import HatcheryTestInventoryMaster from '../models/HatcheryTestInventoryMaster.js';
import Customer from '../models/Customer.js';
import Vendor from '../models/Vendor.js';
import Fpo from '../models/Fpo.js';
import VillageMaster from '../models/VillageMaster.js';
import Transporter from '../models/Transporter.js';
import HatcheryEggGrading from '../models/HatcheryEggGrading.js';
import HatcheryFumigation from '../models/HatcheryFumigation.js';
import HatcheryMachine from '../models/HatcheryMachine.js';
import HatcheryIncubationSetting from '../models/HatcheryIncubationSetting.js';
import HatcheryConfig from '../models/HatcheryConfig.js';
import CostCategory from '../models/CostCategory.js';
import CostCentre from '../models/CostCentre.js';
import OperationalBatch from '../models/OperationalBatch.js';
import Employee from '../models/Employee.js';
import AuditLog from '../models/AuditLog.js';
import { createOperationalBatch } from './operationalBatchService.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  saveWithCodeRetry,
} from './codeGeneratorService.js';

function createServiceError(message, code = 'HATCHERY_INCUBATION_ERROR', statusCode = 400, details = null) {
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

function addDaysToDateKey(dateKey, days) {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, m - 1, d + Number(days || 0), 12, 0, 0, 0);
  return { date: dt, dateKey: formatLocalDateKey(dt) };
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

function parseFiniteNumber(rawValue, fieldLabel, { required = false, min = null, max = null } = {}) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === '') {
    if (required) {
      throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
    }
    return null;
  }
  if (typeof rawValue === 'boolean' || typeof rawValue === 'object') {
    throw createServiceError(`${fieldLabel} must be a valid number.`, 'VALIDATION_ERROR', 400);
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num)) {
    throw createServiceError(`${fieldLabel} must be a valid number.`, 'VALIDATION_ERROR', 400);
  }
  if (min !== null && num < min) {
    throw createServiceError(`${fieldLabel} cannot be less than ${min}.`, 'VALIDATION_ERROR', 400);
  }
  if (max !== null && num > max) {
    throw createServiceError(`${fieldLabel} cannot exceed ${max}.`, 'VALIDATION_ERROR', 400);
  }
  return Math.round(num * 100) / 100;
}

function parseTimeHHMM(rawTime, fieldLabel, defaultVal = '08:00') {
  const str = String(rawTime || defaultVal).trim();
  if (!/^\d{2}:\d{2}$/.test(str)) {
    throw createServiceError(`${fieldLabel} must be in HH:mm (24-hour) format.`, 'VALIDATION_ERROR', 400);
  }
  const [hh, mm] = str.split(':').map((n) => Number.parseInt(n, 10));
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) {
    throw createServiceError(`${fieldLabel} is not a valid time.`, 'VALIDATION_ERROR', 400);
  }
  return str;
}

async function validateEmployeeInBranch(companyId, branchId, employeeId, label = 'Employee') {
  if (!employeeId) {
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
  if (emp.branchId && String(emp.branchId) !== String(branchId)) {
    throw createServiceError(
      `${emp.fullName} is assigned to another branch.`,
      'BRANCH_MISMATCH',
      403
    );
  }
  return emp._id;
}

async function ensureHatcheryCostCategory(companyId, configDoc, userId) {
  if (configDoc?.costCategory) {
    const existing = await CostCategory.findOne({ _id: configDoc.costCategory, company: companyId });
    if (existing) return existing;
  }
  let category = await CostCategory.findOne({
    company: companyId,
    $or: [{ code: 'HATCHERY-OPS' }, { name: 'Hatchery Operations' }],
  });
  if (!category) {
    category = await CostCategory.create({
      company: companyId,
      name: 'Hatchery Operations',
      code: 'HATCHERY-OPS',
      description: 'Default cost category for MPWPCL Hatchery Machines and Incubation Batches',
      status: 'active',
      createdBy: userId || null,
      updatedBy: userId || null,
    });
  }
  return category;
}

async function createBatchCostCentre({ companyId, branchId, batchNumber, batchName, userId }) {
  try {
    const configDoc = await HatcheryConfig.findOne({ company: companyId, branch: branchId });
    const category = await ensureHatcheryCostCategory(companyId, configDoc, userId);
    const code = `CC-${String(batchNumber).trim().toUpperCase()}`.slice(0, 30);
    const existing = await CostCentre.findOne({
      company: companyId,
      $or: [{ code }, { category: category._id, branch: branchId, name: batchName }],
    });
    if (existing) return existing;

    return await CostCentre.create({
      company: companyId,
      branch: branchId,
      category: category._id,
      name: String(batchName || batchNumber).trim().slice(0, 100),
      code,
      description: `Incubation Batch cost centre (${batchNumber})`,
      status: 'active',
      createdBy: userId || null,
      updatedBy: userId || null,
    });
  } catch {
    return null;
  }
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
// 1. INCUBATION BATCH & ELIGIBLE GRADINGS
// ==========================================

function populateBatchQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate('setterMachine', 'machineCode machineName machineType eggCapacity trayCapacity status')
    .populate('hatcherMachine', 'machineCode machineName machineType eggCapacity trayCapacity status')
    .populate(
      'incubationSetting',
      'settingCode settingName tempUnit setterTemperature setterTemperatureMin setterTemperatureMax setterHumidityPct hatcherTemperature hatcherTemperatureMin hatcherTemperatureMax hatcherHumidityPct expectedCandlingDay expectedTransferDay expectedHatchDay turningIntervalMinutes turningFrequencyPerDay'
    )
    .populate('operationalBatch', 'code name batchType status startDate expectedEndDate openingQuantity')
    .populate('costCentre', 'code name status')
    .populate('sources.eggGrading', 'gradingNumber gradingDateKey totalEggsProcessed settableEggs status')
    .populate('sources.eggInward', 'inwardNumber inwardDateKey sourceName dispatchReferenceSnapshot eggsReceived acceptedEggs transitBrokenEggs otherRejectedEggs status')
    .populate('sources.breed', 'breedCode breedName')
    .populate('sources.sourceFlock', 'flockCode flockName')
    .populate('createdBy', 'name email');
}

export async function previewBatchNumber(companyId, branchId = null) {
  return previewNextCode({
    companyId,
    branchId,
    ...MASTER_CODE_CONFIG.HatcheryIncubationBatch,
    model: HatcheryIncubationBatch,
  });
}

export async function listEligibleGradingsForBatch(
  companyId,
  filters = {},
  readFilter,
  authorizedBranchIds = []
) {
  const query = {
    company: companyId,
    status: 'approved',
    settableEggs: { $gt: 0 },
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

  const gradings = await HatcheryEggGrading.find(query)
    .populate('branch', 'name code')
    .populate({
      path: 'eggInward',
      select: 'inwardNumber inwardDateKey sourceName breed sourceFlock',
      populate: [
        { path: 'breed', select: 'breedCode breedName' },
        { path: 'sourceFlock', select: 'flockCode flockName' },
      ],
    })
    .sort({ gradingDateKey: -1, createdAt: -1 })
    .limit(150)
    .lean();

  if (gradings.length === 0) return { gradings: [] };

  const allocAgg = await HatcheryIncubationBatch.aggregate([
    {
      $match: {
        company: new mongoose.Types.ObjectId(companyId),
        'sources.eggGrading': { $in: gradings.map((g) => g._id) },
      },
    },
    { $unwind: '$sources' },
    {
      $match: {
        'sources.eggGrading': { $in: gradings.map((g) => g._id) },
      },
    },
    {
      $group: {
        _id: '$sources.eggGrading',
        allocatedTotal: { $sum: '$sources.eggsAllocated' },
      },
    },
  ]);

  const allocMap = new Map(allocAgg.map((r) => [String(r._id), r.allocatedTotal]));

  const eligible = gradings
    .map((g) => {
      const allocated = allocMap.get(String(g._id)) || 0;
      const remainingSettableEggs = Math.max(0, Number(g.settableEggs || 0) - allocated);
      return {
        ...g,
        alreadyAllocatedEggs: allocated,
        remainingSettableEggs,
      };
    })
    .filter((g) => g.remainingSettableEggs > 0);

  return { gradings: eligible };
}

async function computeAllocatedMapForGradings(companyId, gradingIds) {
  const agg = await HatcheryIncubationBatch.aggregate([
    {
      $match: {
        company: new mongoose.Types.ObjectId(companyId),
        'sources.eggGrading': { $in: gradingIds },
      },
    },
    { $unwind: '$sources' },
    { $match: { 'sources.eggGrading': { $in: gradingIds } } },
    { $group: { _id: '$sources.eggGrading', allocatedTotal: { $sum: '$sources.eggsAllocated' } } },
  ]);
  return new Map(agg.map((r) => [String(r._id), r.allocatedTotal]));
}

export async function listIncubationBatches(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };

  if (filters.lifecycleStatus && INCUBATION_LIFECYCLE_STATUSES.includes(filters.lifecycleStatus)) {
    query.lifecycleStatus = filters.lifecycleStatus;
  }
  if (filters.settingDate) {
    query.settingDateKey = parseRequiredDate(filters.settingDate, 'Setting date').dateKey;
  }
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ batchNumber: regex }, { batchName: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [batches, total, statusAgg] = await Promise.all([
    populateBatchQuery(
      HatcheryIncubationBatch.find(query).sort({ settingDateKey: -1, createdAt: -1 }).skip(skip).limit(limit)
    ).lean(),
    HatcheryIncubationBatch.countDocuments(query),
    HatcheryIncubationBatch.aggregate([
      { $match: { ...baseScope } },
      {
        $group: {
          _id: '$lifecycleStatus',
          count: { $sum: 1 },
          eggsSet: { $sum: '$totalEggsSet' },
        },
      },
    ]),
  ]);

  const byStatus = {};
  let totalCount = 0;
  let totalEggsSetAll = 0;
  for (const row of statusAgg) {
    byStatus[row._id] = row.count;
    totalCount += row.count;
    totalEggsSetAll += row.eggsSet || 0;
  }

  return {
    batches,
    stats: {
      total: totalCount,
      totalEggsSet: totalEggsSetAll,
      byStatus,
    },
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function getIncubationBatchById(companyId, id) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid incubation batch ID.', 'INVALID_ID', 400);
  }
  const doc = await populateBatchQuery(
    HatcheryIncubationBatch.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Incubation batch not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function getIncubationBatchDetail(companyId, id) {
  const batch = await getIncubationBatchById(companyId, id);
  const inwardIds = (batch.sources || []).map((s) => s.eggInward?._id || s.eggInward).filter(Boolean);
  const gradingIds = (batch.sources || []).map((s) => s.eggGrading?._id || s.eggGrading).filter(Boolean);

  const [
    setterLoadings,
    environmentLogs,
    candlingAudits,
    hatcherTransfers,
    pullouts,
    vaccinationPackings,
    docDispatches,
    fumigations,
  ] = await Promise.all([
    HatcherySetterLoading.find({ company: companyId, batch: batch._id })
      .populate('setterMachine', 'machineCode machineName eggCapacity trayCapacity')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ loadingDateKey: 1, loadingTime: 1, createdAt: 1 })
      .lean(),
    HatcheryEnvironmentLog.find({ company: companyId, batch: batch._id })
      .populate('machine', 'machineCode machineName machineType')
      .populate('recordedByEmployee', 'employeeCode fullName')
      .sort({ logDateKey: -1, logTime: -1, createdAt: -1 })
      .lean(),
    HatcheryCandlingAudit.find({ company: companyId, batch: batch._id })
      .populate('performedByEmployee', 'employeeCode fullName')
      .sort({ candlingDateKey: 1, createdAt: 1 })
      .lean(),
    HatcheryHatcherTransfer.find({ company: companyId, batch: batch._id })
      .populate('sourceSetterMachine', 'machineCode machineName')
      .populate('targetHatcherMachine', 'machineCode machineName eggCapacity')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ transferDateKey: 1, transferTime: 1, createdAt: 1 })
      .lean(),
    HatcheryPullout.find({ company: companyId, batch: batch._id })
      .populate('hatcherMachine', 'machineCode machineName machineType')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ pulloutDateKey: 1, pulloutTime: 1, createdAt: 1 })
      .lean(),
    HatcheryVaccinationPacking.find({ company: companyId, batch: batch._id })
      .populate('pullout', 'pulloutNumber pulloutDateKey totalChicksHathed gradeASaleableDOCs')
      .populate('vaccineItem', 'code name defaultUnit optionType status')
      .populate('packingBoxItem', 'code name defaultUnit optionType status')
      .populate('performedByEmployee', 'employeeCode fullName')
      .sort({ vaccinationDateKey: 1, vaccinationTime: 1, createdAt: 1 })
      .lean(),
    HatcheryDocDispatch.find({ company: companyId, batch: batch._id })
      .populate('customer', 'customerCode customerName customerType mobile city state')
      .populate('vendor', 'vendorCode vendorName mobile city state')
      .populate('fpo', 'fpoCode fpoName mobile')
      .populate('village', 'villageCode villageName district stateName')
      .populate('transporter', 'transporterCode transporterName defaultVehicleNumber mobile')
      .populate('dispatchedByEmployee', 'employeeCode fullName')
      .sort({ dispatchDateKey: 1, dispatchTime: 1, createdAt: 1 })
      .lean(),
    inwardIds.length > 0 || gradingIds.length > 0
      ? HatcheryFumigation.find({
          company: companyId,
          branch: batch.branch?._id || batch.branch,
          $or: [
            ...(gradingIds.length > 0 ? [{ eggGrading: { $in: gradingIds } }] : []),
            ...(inwardIds.length > 0 ? [{ eggInward: { $in: inwardIds } }] : []),
          ],
        })
          .populate('chemicalItem', 'code name defaultUnit')
          .populate('performedByEmployee', 'employeeCode fullName')
          .sort({ fumigationDateKey: -1 })
          .lean()
      : Promise.resolve([]),
  ]);

  const candlingLosses =
    (batch.infertileClearEggs || 0) + (batch.earlyDeadEggs || 0) + (batch.rottenExplodedEggs || 0);
  const completedPullout = pullouts[0] || null;
  const completedVaccination = vaccinationPackings[0] || null;
  const totalChicksPacked = completedVaccination?.totalChicksPacked || 0;
  const totalDocsDispatched = docDispatches.reduce(
    (sum, d) => sum + Number(d.dispatchQuantity || 0),
    0
  );
  const reconciliation = {
    totalEggsSet: batch.totalEggsSet,
    eggsLoadedInSetter: batch.eggsLoadedInSetter || 0,
    remainingToLoadInSetter: Math.max(0, batch.totalEggsSet - (batch.eggsLoadedInSetter || 0)),
    totalCandledEggs: batch.totalCandledEggs || 0,
    fertileEggs: batch.fertileEggs || 0,
    candlingLosses,
    fertilityPct: batch.fertilityPct || 0,
    eggsTransferredToHatcher: batch.eggsTransferredToHatcher || 0,
    remainingToTransferToHatcher:
      batch.fertileEggs > 0
        ? Math.max(0, batch.fertileEggs - (batch.eggsTransferredToHatcher || 0))
        : 0,
    totalChicksHathed: completedPullout?.totalChicksHathed || 0,
    gradeASaleableDOCs: completedPullout?.gradeASaleableDOCs || 0,
    hatchabilityPct: completedPullout?.hatchabilityPct || 0,
    saleableDocPct: completedPullout?.saleableDocPct || 0,
    chicksVaccinated: completedVaccination?.chicksVaccinated || 0,
    boxesPacked: completedVaccination?.boxesPacked || 0,
    chicksPerBox: completedVaccination?.chicksPerBox || 0,
    extraBufferChicks: completedVaccination?.extraBufferChicks || 0,
    totalChicksPacked,
    totalDocsDispatched,
    remainingPackedDocs: Math.max(0, totalChicksPacked - totalDocsDispatched),
    dispatchCount: docDispatches.length,
  };

  return {
    batch,
    setterLoadings,
    environmentLogs,
    candlingAudits,
    hatcherTransfers,
    pullouts,
    vaccinationPackings,
    docDispatches,
    fumigations,
    reconciliation,
  };
}

export async function createIncubationBatch(companyId, branchDoc, payload = {}, userId = null) {
  const { date: settingDate, dateKey: settingDateKey } = parseRequiredDate(
    payload.settingDate,
    'Setting date'
  );
  const settingTime = parseTimeHHMM(payload.settingTime, 'Setting time', '08:00');

  if (!payload.setterMachine || !isValidObjectId(payload.setterMachine)) {
    throw createServiceError('Planned Setter machine is required.', 'VALIDATION_ERROR', 400);
  }
  const setterDoc = await HatcheryMachine.findOne({
    _id: payload.setterMachine,
    company: companyId,
  }).lean();
  if (!setterDoc) {
    throw createServiceError('Selected Setter machine was not found.', 'INVALID_REFERENCE', 400);
  }
  if (setterDoc.machineType !== 'Setter') {
    throw createServiceError('Selected machine is not a Setter machine.', 'VALIDATION_ERROR', 400);
  }
  if (setterDoc.status !== 'active') {
    throw createServiceError(`Setter machine "${setterDoc.machineName}" is inactive.`, 'INACTIVE_MASTER', 400);
  }
  if (String(setterDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError(`Setter machine "${setterDoc.machineName}" belongs to another branch.`, 'BRANCH_MISMATCH', 403);
  }

  let settingDoc = null;
  if (payload.incubationSetting) {
    if (!isValidObjectId(payload.incubationSetting)) {
      throw createServiceError('Invalid Incubation Setting reference.', 'INVALID_REFERENCE', 400);
    }
    settingDoc = await HatcheryIncubationSetting.findOne({
      _id: payload.incubationSetting,
      company: companyId,
    }).lean();
    if (!settingDoc) {
      throw createServiceError('Selected Incubation Setting was not found.', 'INVALID_REFERENCE', 400);
    }
    if (settingDoc.status !== 'active') {
      throw createServiceError(`Incubation Setting "${settingDoc.settingName}" is inactive.`, 'INACTIVE_MASTER', 400);
    }
    if (String(settingDoc.branch) !== String(branchDoc._id)) {
      throw createServiceError('Incubation Setting belongs to another branch.', 'BRANCH_MISMATCH', 403);
    }
  } else {
    settingDoc = await HatcheryIncubationSetting.findOne({
      company: companyId,
      branch: branchDoc._id,
      status: 'active',
    })
      .sort({ isDefault: -1, createdAt: 1 })
      .lean();
  }

  const branchCfg = await HatcheryConfig.findOne({ company: companyId, branch: branchDoc._id }).lean();

  const rawSources = Array.isArray(payload.sources) ? payload.sources : [];
  if (rawSources.length === 0) {
    throw createServiceError(
      'At least one approved Egg Grading source with allocated eggs is required.',
      'VALIDATION_ERROR',
      400
    );
  }

  const seenGradingIds = new Set();
  const requestedGradingIds = [];
  const parsedSourceRequests = [];

  for (const row of rawSources) {
    const gradingId = row?.eggGrading;
    if (!gradingId || !isValidObjectId(gradingId)) {
      throw createServiceError('Each source row must reference a valid Egg Grading record.', 'VALIDATION_ERROR', 400);
    }
    if (seenGradingIds.has(String(gradingId))) {
      throw createServiceError('Duplicate Egg Grading source cannot appear twice in the same batch.', 'DUPLICATE_SOURCE', 400);
    }
    seenGradingIds.add(String(gradingId));
    requestedGradingIds.push(new mongoose.Types.ObjectId(gradingId));
    const eggsAllocated = parseStrictInteger(row.eggsAllocated, 'Allocated eggs', { min: 1 });
    parsedSourceRequests.push({ gradingId: String(gradingId), eggsAllocated });
  }

  const [gradingDocs, allocMap] = await Promise.all([
    HatcheryEggGrading.find({ _id: { $in: requestedGradingIds }, company: companyId })
      .populate('eggInward', '_id inwardNumber breed sourceFlock status')
      .lean(),
    computeAllocatedMapForGradings(companyId, requestedGradingIds),
  ]);

  const gradingMap = new Map(gradingDocs.map((g) => [String(g._id), g]));
  const normalizedSources = [];
  let totalEggsSet = 0;

  for (const reqRow of parsedSourceRequests) {
    const gDoc = gradingMap.get(reqRow.gradingId);
    if (!gDoc) {
      throw createServiceError('Selected Egg Grading record was not found.', 'INVALID_REFERENCE', 400);
    }
    if (gDoc.status !== 'approved') {
      throw createServiceError(
        `Egg Grading ${gDoc.gradingNumber} is "${gDoc.status}" and must be approved before setting into a batch.`,
        'GRADING_NOT_APPROVED',
        400
      );
    }
    if (String(gDoc.branch) !== String(branchDoc._id)) {
      throw createServiceError(
        `Egg Grading ${gDoc.gradingNumber} belongs to another branch.`,
        'BRANCH_MISMATCH',
        403
      );
    }
    const alreadyAllocated = allocMap.get(reqRow.gradingId) || 0;
    const available = Math.max(0, Number(gDoc.settableEggs || 0) - alreadyAllocated);
    if (reqRow.eggsAllocated > available) {
      throw createServiceError(
        `Allocated eggs (${reqRow.eggsAllocated}) for grading ${gDoc.gradingNumber} exceed available settable balance (${available}).`,
        'QUANTITY_EXCEEDS_AVAILABLE',
        409
      );
    }

    normalizedSources.push({
      eggGrading: gDoc._id,
      eggInward: gDoc.eggInward?._id || gDoc.eggInward,
      eggsAllocated: reqRow.eggsAllocated,
      breed: gDoc.eggInward?.breed || null,
      sourceFlock: gDoc.eggInward?.sourceFlock || null,
    });
    totalEggsSet += reqRow.eggsAllocated;
  }

  if (payload.totalEggsSet !== undefined && payload.totalEggsSet !== null && String(payload.totalEggsSet).trim() !== '') {
    const explicitTotal = parseStrictInteger(payload.totalEggsSet, 'Total eggs set', { min: 1 });
    if (explicitTotal !== totalEggsSet) {
      throw createServiceError(
        `Total eggs set (${explicitTotal}) must equal sum of allocated source eggs (${totalEggsSet}).`,
        'VALIDATION_ERROR',
        400
      );
    }
  }

  const candlingDays = settingDoc?.expectedCandlingDay ?? 7;
  const transferDays = settingDoc?.expectedTransferDay ?? branchCfg?.defaultSetterDays ?? 18;
  const hatchDays = settingDoc?.expectedHatchDay ?? branchCfg?.defaultIncubationDays ?? 21;

  const expCandling = payload.expectedCandlingDate
    ? parseRequiredDate(payload.expectedCandlingDate, 'Expected candling date')
    : addDaysToDateKey(settingDateKey, candlingDays);
  const expTransfer = payload.expectedTransferDate
    ? parseRequiredDate(payload.expectedTransferDate, 'Expected transfer date')
    : addDaysToDateKey(settingDateKey, transferDays);
  const expHatch = payload.expectedHatchDate
    ? parseRequiredDate(payload.expectedHatchDate, 'Expected hatch date')
    : addDaysToDateKey(settingDateKey, hatchDays);

  const remarks = String(payload.remarks || '').trim().slice(0, 1000);
  const manualCode = String(payload.batchNumber || '').trim().toUpperCase();
  if (manualCode) {
    const dup = await HatcheryIncubationBatch.findOne({ company: companyId, batchNumber: manualCode })
      .select('_id')
      .lean();
    if (dup) {
      throw createServiceError(`Batch number "${manualCode}" already exists.`, 'DUPLICATE_CODE', 409);
    }
  }

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryIncubationBatch,
          codeValue: manualCode,
        });
      }

      const derivedName =
        String(payload.batchName || '').trim() || `Batch ${assignedCode} (${settingDateKey})`;

      const costCentre = await createBatchCostCentre({
        companyId,
        branchId: branchDoc._id,
        batchNumber: assignedCode,
        batchName: `${assignedCode} - ${derivedName}`,
        userId,
      });

      const operationalBatch = await createOperationalBatch(
        companyId,
        {
          name: `${assignedCode} - ${derivedName}`,
          batchType: 'Hatchery Batch',
          branch: branchDoc._id,
          costCentre: costCentre?._id || null,
          startDate: settingDate,
          expectedEndDate: expHatch.date,
          openingQuantity: totalEggsSet,
          status: 'active',
          remarks: `Linked to Hatchery Incubation Batch ${assignedCode}`,
        },
        userId
      );

      try {
        return await HatcheryIncubationBatch.create({
          company: companyId,
          branch: branchDoc._id,
          batchNumber: assignedCode,
          batchName: derivedName,
          operationalBatch: operationalBatch._id,
          costCentre: costCentre?._id || null,
          sources: normalizedSources,
          incubationSetting: settingDoc?._id || null,
          setterMachine: setterDoc._id,
          settingDate,
          settingDateKey,
          settingTime,
          expectedCandlingDate: expCandling.date,
          expectedCandlingDateKey: expCandling.dateKey,
          expectedTransferDate: expTransfer.date,
          expectedTransferDateKey: expTransfer.dateKey,
          expectedHatchDate: expHatch.date,
          expectedHatchDateKey: expHatch.dateKey,
          totalEggsSet,
          lifecycleStatus: 'Ready for Setting',
          lifecycleHistory: [
            {
              fromStatus: null,
              toStatus: 'Ready for Setting',
              changedAt: new Date(),
              changedBy: userId || null,
              referenceModel: 'HatcheryIncubationBatch',
              remarks: 'Incubation batch created and allocated from approved graded egg lots',
            },
          ],
          remarks,
          createdBy: userId || null,
          updatedBy: userId || null,
        });
      } catch (err) {
        await OperationalBatch.deleteOne({ _id: operationalBatch._id, company: companyId });
        if (costCentre?._id) {
          await CostCentre.deleteOne({ _id: costCentre._id, company: companyId }).catch(() => {});
        }
        throw err;
      }
    },
    manualCode
      ? async () => ({ code: manualCode })
      : async () =>
          allocateNextCode({
            companyId,
            branchId: branchDoc._id,
            ...MASTER_CODE_CONFIG.HatcheryIncubationBatch,
            model: HatcheryIncubationBatch,
          })
  );

  await writeAudit({
    action: 'HATCHERY_BATCH_CREATED',
    targetType: 'HatcheryIncubationBatch',
    targetId: created._id,
    targetName: `${created.batchNumber} (${totalEggsSet} eggs)`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return getIncubationBatchById(companyId, created._id);
}

const ALLOWED_MANUAL_TRANSITIONS = {
  'Candling Completed': ['Ready for Transfer'],
  'Transferred to Hatcher': ['In Hatcher'],
};

export async function transitionBatchLifecycle(companyId, id, targetStatus, userId = null, remarks = '') {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid incubation batch ID.', 'INVALID_ID', 400);
  }
  if (!INCUBATION_LIFECYCLE_STATUSES.includes(targetStatus)) {
    throw createServiceError(`Invalid target lifecycle status "${targetStatus}".`, 'VALIDATION_ERROR', 400);
  }

  const existing = await HatcheryIncubationBatch.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Incubation batch not found.', 'NOT_FOUND', 404);
  }

  const allowedNext = ALLOWED_MANUAL_TRANSITIONS[existing.lifecycleStatus] || [];
  if (!allowedNext.includes(targetStatus)) {
    throw createServiceError(
      `Cannot transition batch ${existing.batchNumber} from "${existing.lifecycleStatus}" to "${targetStatus}". Stage progression cannot be skipped.`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  if (targetStatus === 'Ready for Transfer' && (existing.fertileEggs || 0) <= 0) {
    throw createServiceError(
      `Batch ${existing.batchNumber} has zero fertile eggs and cannot transition to Ready for Transfer.`,
      'NO_FERTILE_EGGS',
      400
    );
  }

  const updated = await HatcheryIncubationBatch.findOneAndUpdate(
    { _id: id, company: companyId, lifecycleStatus: existing.lifecycleStatus },
    {
      $set: { lifecycleStatus: targetStatus, updatedBy: userId || null },
      $push: {
        lifecycleHistory: {
          fromStatus: existing.lifecycleStatus,
          toStatus: targetStatus,
          changedAt: new Date(),
          changedBy: userId || null,
          referenceModel: 'HatcheryIncubationBatch',
          referenceId: existing._id,
          remarks: String(remarks || '').trim() || `Transitioned to ${targetStatus}`,
        },
      },
    },
    { new: true }
  );

  if (!updated) {
    throw createServiceError('Batch lifecycle changed concurrently.', 'CONCURRENT_WORKFLOW_CONFLICT', 409);
  }

  await writeAudit({
    action: 'HATCHERY_BATCH_STATUS_CHANGED',
    targetType: 'HatcheryIncubationBatch',
    targetId: updated._id,
    targetName: updated.batchNumber,
    companyId,
    userId,
    oldValues: { lifecycleStatus: existing.lifecycleStatus },
    newValues: { lifecycleStatus: targetStatus },
  });

  return getIncubationBatchById(companyId, updated._id);
}

export async function deleteIncubationBatch(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid incubation batch ID.', 'INVALID_ID', 400);
  }
  const existing = await HatcheryIncubationBatch.findOne({ _id: id, company: companyId }).lean();
  if (!existing) {
    throw createServiceError('Incubation batch not found.', 'NOT_FOUND', 404);
  }
  if (existing.lifecycleStatus !== 'Ready for Setting') {
    throw createServiceError(
      `Only batches in "Ready for Setting" status can be deleted. Current status: "${existing.lifecycleStatus}".`,
      'IMMUTABLE_RECORD',
      409
    );
  }

  const [loadCount, envCount, candlingCount, transferCount, pulloutCount, vaccCount, dispatchCount] =
    await Promise.all([
      HatcherySetterLoading.countDocuments({ company: companyId, batch: existing._id }),
      HatcheryEnvironmentLog.countDocuments({ company: companyId, batch: existing._id }),
      HatcheryCandlingAudit.countDocuments({ company: companyId, batch: existing._id }),
      HatcheryHatcherTransfer.countDocuments({ company: companyId, batch: existing._id }),
      HatcheryPullout.countDocuments({ company: companyId, batch: existing._id }),
      HatcheryVaccinationPacking.countDocuments({ company: companyId, batch: existing._id }),
      HatcheryDocDispatch.countDocuments({ company: companyId, batch: existing._id }),
    ]);

  if (
    loadCount + envCount + candlingCount + transferCount + pulloutCount + vaccCount + dispatchCount >
    0
  ) {
    throw createServiceError(
      'Cannot delete an incubation batch that already has operational records.',
      'IN_USE',
      409
    );
  }

  await HatcheryIncubationBatch.deleteOne({ _id: existing._id, company: companyId });
  if (existing.operationalBatch) {
    await OperationalBatch.deleteOne({ _id: existing.operationalBatch, company: companyId }).catch(() => {});
  }
  if (existing.costCentre) {
    await CostCentre.deleteOne({ _id: existing.costCentre, company: companyId }).catch(() => {});
  }

  await writeAudit({
    action: 'HATCHERY_BATCH_DELETED',
    targetType: 'HatcheryIncubationBatch',
    targetId: existing._id,
    targetName: existing.batchNumber,
    companyId,
    userId,
    oldValues: existing,
  });

  return { deleted: true, _id: String(id) };
}

// ==========================================
// 2. SETTER LOADING & TRAY ALLOCATION
// ==========================================

async function computeSetterOccupiedEggs(companyId, setterMachineId) {
  const activeBatches = await HatcheryIncubationBatch.find({
    company: companyId,
    lifecycleStatus: {
      $in: ['Ready for Setting', 'In Setter', 'Candling Completed', 'Ready for Transfer'],
    },
  })
    .select('_id')
    .lean();

  if (activeBatches.length === 0) return 0;

  const agg = await HatcherySetterLoading.aggregate([
    {
      $match: {
        company: new mongoose.Types.ObjectId(companyId),
        setterMachine: new mongoose.Types.ObjectId(setterMachineId),
        batch: { $in: activeBatches.map((b) => b._id) },
      },
    },
    { $group: { _id: null, total: { $sum: '$eggsLoaded' } } },
  ]);

  return agg[0]?.total || 0;
}

export async function listSetterLoadings(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.batch && isValidObjectId(filters.batch)) query.batch = filters.batch;
  if (filters.setterMachine && isValidObjectId(filters.setterMachine)) query.setterMachine = filters.setterMachine;
  if (filters.date) query.loadingDateKey = parseRequiredDate(filters.date, 'Loading date').dateKey;
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ loadingNumber: regex }, { trolleyCode: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [loadings, total] = await Promise.all([
    HatcherySetterLoading.find(query)
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName totalEggsSet eggsLoadedInSetter lifecycleStatus')
      .populate('setterMachine', 'machineCode machineName eggCapacity trayCapacity')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ loadingDateKey: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    HatcherySetterLoading.countDocuments(query),
  ]);

  return {
    loadings,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createSetterLoading(companyId, branchDoc, payload = {}, userId = null) {
  if (!payload.batch || !isValidObjectId(payload.batch)) {
    throw createServiceError('Incubation batch selection is required.', 'VALIDATION_ERROR', 400);
  }
  const batchDoc = await HatcheryIncubationBatch.findOne({ _id: payload.batch, company: companyId });
  if (!batchDoc) {
    throw createServiceError('Selected Incubation batch was not found.', 'INVALID_REFERENCE', 400);
  }
  if (String(batchDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected Incubation batch belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }
  if (!['Ready for Setting', 'In Setter'].includes(batchDoc.lifecycleStatus)) {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} is in "${batchDoc.lifecycleStatus}" stage and cannot accept Setter Loading.`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const machineId = payload.setterMachine || batchDoc.setterMachine;
  if (!machineId || !isValidObjectId(machineId)) {
    throw createServiceError('Setter machine is required.', 'VALIDATION_ERROR', 400);
  }
  const setterDoc = await HatcheryMachine.findOne({ _id: machineId, company: companyId }).lean();
  if (!setterDoc) {
    throw createServiceError('Selected Setter machine was not found.', 'INVALID_REFERENCE', 400);
  }
  if (setterDoc.machineType !== 'Setter') {
    throw createServiceError('Selected machine is not a Setter.', 'VALIDATION_ERROR', 400);
  }
  if (setterDoc.status !== 'active') {
    throw createServiceError(`Setter machine "${setterDoc.machineName}" is inactive.`, 'INACTIVE_MASTER', 400);
  }
  if (String(setterDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected Setter machine belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }

  const { date: loadingDate, dateKey: loadingDateKey } = parseRequiredDate(
    payload.loadingDate,
    'Loading date'
  );
  const loadingTime = parseTimeHHMM(payload.loadingTime, 'Loading time', '09:00');
  const eggsLoaded = parseStrictInteger(payload.eggsLoaded, 'Loaded egg quantity', { min: 1 });
  const traysLoaded = parseStrictInteger(payload.traysLoaded, 'Trays loaded', {
    min: 0,
    defaultValue: 0,
  });

  if (traysLoaded > setterDoc.trayCapacity) {
    throw createServiceError(
      `Trays loaded (${traysLoaded}) exceeds Setter tray capacity (${setterDoc.trayCapacity}).`,
      'MACHINE_CAPACITY_EXCEEDED',
      400
    );
  }

  const remainingSettableInBatch = Math.max(
    0,
    Number(batchDoc.totalEggsSet) - Number(batchDoc.eggsLoadedInSetter || 0)
  );
  if (eggsLoaded > remainingSettableInBatch) {
    throw createServiceError(
      `Loaded egg quantity (${eggsLoaded}) exceeds remaining unloaded quantity (${remainingSettableInBatch}) for batch ${batchDoc.batchNumber}.`,
      'QUANTITY_EXCEEDS_AVAILABLE',
      409
    );
  }

  const occupiedInSetter = await computeSetterOccupiedEggs(companyId, setterDoc._id);
  const availableMachineCap = Math.max(0, Number(setterDoc.eggCapacity) - occupiedInSetter);
  if (eggsLoaded > availableMachineCap) {
    throw createServiceError(
      `Loaded egg quantity (${eggsLoaded}) exceeds available capacity (${availableMachineCap} of ${setterDoc.eggCapacity}) in Setter "${setterDoc.machineName}".`,
      'MACHINE_CAPACITY_EXCEEDED',
      409
    );
  }

  const operatorEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.operatorEmployee || payload.operator,
    'Assigned Operator'
  );

  // Atomic batch counter increment prevents concurrent duplicate loading over-allocation
  const prevStatus = batchDoc.lifecycleStatus;
  const updatedBatch = await HatcheryIncubationBatch.findOneAndUpdate(
    {
      _id: batchDoc._id,
      company: companyId,
      lifecycleStatus: { $in: ['Ready for Setting', 'In Setter'] },
      eggsLoadedInSetter: batchDoc.eggsLoadedInSetter || 0,
    },
    {
      $inc: { eggsLoadedInSetter: eggsLoaded },
      $set: {
        lifecycleStatus: 'In Setter',
        setterMachine: setterDoc._id,
        updatedBy: userId || null,
      },
      ...(prevStatus === 'Ready for Setting'
        ? {
            $push: {
              lifecycleHistory: {
                fromStatus: prevStatus,
                toStatus: 'In Setter',
                changedAt: new Date(),
                changedBy: userId || null,
                referenceModel: 'HatcherySetterLoading',
                remarks: `Setter loading started (${eggsLoaded} eggs in ${setterDoc.machineCode})`,
              },
            },
          }
        : {}),
    },
    { new: true }
  );

  if (!updatedBatch) {
    throw createServiceError(
      'Batch loading quantity changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  try {
    const created = await saveWithCodeRetry(
      async (assignedCode) =>
        HatcherySetterLoading.create({
          company: companyId,
          branch: branchDoc._id,
          loadingNumber: assignedCode,
          batch: batchDoc._id,
          setterMachine: setterDoc._id,
          loadingDate,
          loadingDateKey,
          loadingTime,
          trolleyCode: String(payload.trolleyCode || '').trim().toUpperCase().slice(0, 60),
          traysLoaded,
          eggsLoaded,
          operatorEmployee,
          remarks: String(payload.remarks || '').trim().slice(0, 1000),
          createdBy: userId || null,
        }),
      () =>
        allocateNextCode({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcherySetterLoading,
          model: HatcherySetterLoading,
        })
    );

    await writeAudit({
      action: 'HATCHERY_SETTER_LOADING_CREATED',
      targetType: 'HatcherySetterLoading',
      targetId: created._id,
      targetName: `${created.loadingNumber} (${batchDoc.batchNumber}: ${eggsLoaded} eggs)`,
      companyId,
      userId,
      newValues: created.toObject(),
    });

    return {
      loading: await HatcherySetterLoading.findById(created._id)
        .populate('branch', 'name code')
        .populate('batch', 'batchNumber batchName totalEggsSet eggsLoadedInSetter lifecycleStatus')
        .populate('setterMachine', 'machineCode machineName eggCapacity trayCapacity')
        .populate('operatorEmployee', 'employeeCode fullName')
        .lean(),
      batch: await getIncubationBatchById(companyId, batchDoc._id),
    };
  } catch (err) {
    // Roll back counter increment if record creation failed
    await HatcheryIncubationBatch.updateOne(
      { _id: batchDoc._id, company: companyId },
      {
        $inc: { eggsLoadedInSetter: -eggsLoaded },
        $set: { lifecycleStatus: prevStatus },
      }
    ).catch(() => {});
    throw err;
  }
}

// ==========================================
// 3. DAILY MACHINE ENVIRONMENT LOGS
// ==========================================

export async function listEnvironmentLogs(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.batch && isValidObjectId(filters.batch)) query.batch = filters.batch;
  if (filters.machine && isValidObjectId(filters.machine)) query.machine = filters.machine;
  if (filters.date) query.logDateKey = parseRequiredDate(filters.date, 'Log date').dateKey;
  if (filters.hasDeviation === 'true' || filters.hasDeviation === true) {
    query['deviations.hasDeviation'] = true;
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [logs, total] = await Promise.all([
    HatcheryEnvironmentLog.find(query)
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName lifecycleStatus')
      .populate('machine', 'machineCode machineName machineType')
      .populate('recordedByEmployee', 'employeeCode fullName')
      .populate('incubationSettingRef', 'settingCode settingName')
      .sort({ logDateKey: -1, logTime: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    HatcheryEnvironmentLog.countDocuments(query),
  ]);

  return {
    logs,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createEnvironmentLog(companyId, branchDoc, payload = {}, userId = null) {
  if (!payload.batch || !isValidObjectId(payload.batch)) {
    throw createServiceError('Incubation batch is required.', 'VALIDATION_ERROR', 400);
  }
  const batchDoc = await HatcheryIncubationBatch.findOne({ _id: payload.batch, company: companyId })
    .populate('incubationSetting')
    .lean();
  if (!batchDoc) {
    throw createServiceError('Selected Incubation batch was not found.', 'INVALID_REFERENCE', 400);
  }
  if (String(batchDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected batch belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }
  if (batchDoc.lifecycleStatus === 'Ready for Setting') {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} has not been loaded into a Setter yet.`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  if (!payload.machine || !isValidObjectId(payload.machine)) {
    throw createServiceError('Machine selection is required.', 'VALIDATION_ERROR', 400);
  }
  const machineDoc = await HatcheryMachine.findOne({ _id: payload.machine, company: companyId }).lean();
  if (!machineDoc) {
    throw createServiceError('Selected machine was not found.', 'INVALID_REFERENCE', 400);
  }
  if (machineDoc.status !== 'active') {
    throw createServiceError(`Machine "${machineDoc.machineName}" is inactive.`, 'INACTIVE_MASTER', 400);
  }
  if (String(machineDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected machine belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }

  const { date: logDate, dateKey: logDateKey } = parseRequiredDate(payload.logDate, 'Log date');
  const logTime = parseTimeHHMM(payload.logTime, 'Log time', '08:00');
  const dryBulbTemp = parseFiniteNumber(payload.dryBulbTemp, 'Dry bulb temperature', { required: true });
  const wetBulbTemp = parseFiniteNumber(payload.wetBulbTemp, 'Wet bulb temperature');
  const humidityPct = parseFiniteNumber(payload.humidityPct, 'Humidity (%)', {
    required: true,
    min: 0,
    max: 100,
  });

  const turningStatus = ENV_TURNING_STATUSES.includes(payload.turningStatus)
    ? payload.turningStatus
    : machineDoc.machineType === 'Hatcher'
      ? 'Not Applicable'
      : 'Auto';
  const turningFrequencyCount = parseFiniteNumber(
    payload.turningFrequencyCount,
    'Turning frequency count',
    { min: 0 }
  );
  const co2Ppm = parseFiniteNumber(payload.co2Ppm, 'CO2 PPM', { min: 0 });
  const recordedByEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.recordedByEmployee || payload.recordedBy,
    'Recorded By (Employee)'
  );

  // Compute configurable target & deviation snapshot without hardcoding standards
  let settingDoc = batchDoc.incubationSetting || null;
  if (!settingDoc) {
    settingDoc = await HatcheryIncubationSetting.findOne({
      company: companyId,
      branch: branchDoc._id,
      status: 'active',
    })
      .sort({ isDefault: -1, createdAt: 1 })
      .lean();
  }

  const tempUnit = payload.tempUnit === 'F' ? 'F' : settingDoc?.tempUnit || 'C';
  const isHatcher = machineDoc.machineType === 'Hatcher';

  const configuredTargetSnapshot = settingDoc
    ? {
        targetTemp: isHatcher ? settingDoc.hatcherTemperature : settingDoc.setterTemperature,
        minTemp: isHatcher ? settingDoc.hatcherTemperatureMin : settingDoc.setterTemperatureMin,
        maxTemp: isHatcher ? settingDoc.hatcherTemperatureMax : settingDoc.setterTemperatureMax,
        targetHumidityPct: isHatcher ? settingDoc.hatcherHumidityPct : settingDoc.setterHumidityPct,
        minHumidityPct: isHatcher ? settingDoc.hatcherHumidityMinPct : settingDoc.setterHumidityMinPct,
        maxHumidityPct: isHatcher ? settingDoc.hatcherHumidityMaxPct : settingDoc.setterHumidityMaxPct,
        tempUnit: settingDoc.tempUnit || 'C',
        co2MaxPpm: settingDoc.ventilationCo2MaxPpm ?? null,
      }
    : {
        targetTemp: null,
        minTemp: null,
        maxTemp: null,
        targetHumidityPct: null,
        minHumidityPct: null,
        maxHumidityPct: null,
        tempUnit,
        co2MaxPpm: null,
      };

  const flags = [];
  let tempDeviation = null;
  let humidityDeviation = null;
  if (settingDoc && tempUnit === (settingDoc.tempUnit || 'C')) {
    const tgtTemp = configuredTargetSnapshot.targetTemp;
    if (tgtTemp !== null) {
      tempDeviation = Math.round((dryBulbTemp - tgtTemp) * 100) / 100;
      const minT = configuredTargetSnapshot.minTemp;
      const maxT = configuredTargetSnapshot.maxTemp;
      if (minT !== null && dryBulbTemp < minT) {
        flags.push(`Temp ${dryBulbTemp}°${tempUnit} below configured min ${minT}°${tempUnit}`);
      } else if (maxT !== null && dryBulbTemp > maxT) {
        flags.push(`Temp ${dryBulbTemp}°${tempUnit} above configured max ${maxT}°${tempUnit}`);
      } else if (minT === null && maxT === null && tempDeviation !== 0) {
        flags.push(`Temp differs from target ${tgtTemp}°${tempUnit} (${tempDeviation > 0 ? '+' : ''}${tempDeviation})`);
      }
    }
    const tgtHum = configuredTargetSnapshot.targetHumidityPct;
    if (tgtHum !== null) {
      humidityDeviation = Math.round((humidityPct - tgtHum) * 100) / 100;
      const minH = configuredTargetSnapshot.minHumidityPct;
      const maxH = configuredTargetSnapshot.maxHumidityPct;
      if (minH !== null && humidityPct < minH) {
        flags.push(`Humidity ${humidityPct}% below configured min ${minH}%`);
      } else if (maxH !== null && humidityPct > maxH) {
        flags.push(`Humidity ${humidityPct}% above configured max ${maxH}%`);
      } else if (minH === null && maxH === null && humidityDeviation !== 0) {
        flags.push(`Humidity differs from target ${tgtHum}% (${humidityDeviation > 0 ? '+' : ''}${humidityDeviation}%)`);
      }
    }
    if (co2Ppm !== null && configuredTargetSnapshot.co2MaxPpm !== null && co2Ppm > configuredTargetSnapshot.co2MaxPpm) {
      flags.push(`CO2 ${co2Ppm} ppm exceeds configured max ${configuredTargetSnapshot.co2MaxPpm} ppm`);
    }
  }

  const created = await HatcheryEnvironmentLog.create({
    company: companyId,
    branch: branchDoc._id,
    batch: batchDoc._id,
    machine: machineDoc._id,
    machinePhase: machineDoc.machineType,
    logDate,
    logDateKey,
    logTime,
    dryBulbTemp,
    tempUnit,
    wetBulbTemp,
    humidityPct,
    turningStatus,
    turningFrequencyCount,
    airflowObservation: String(payload.airflowObservation || '').trim().slice(0, 300),
    co2Ppm,
    recordedByEmployee,
    incubationSettingRef: settingDoc?._id || null,
    configuredTargetSnapshot,
    deviations: {
      hasDeviation: flags.length > 0,
      tempDeviation,
      humidityDeviation,
      flags,
    },
    remarks: String(payload.remarks || '').trim().slice(0, 1000),
    createdBy: userId || null,
  });

  await writeAudit({
    action: 'HATCHERY_ENV_LOG_CREATED',
    targetType: 'HatcheryEnvironmentLog',
    targetId: created._id,
    targetName: `${batchDoc.batchNumber} @ ${machineDoc.machineCode} (${logDateKey} ${logTime})`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return HatcheryEnvironmentLog.findById(created._id)
    .populate('branch', 'name code')
    .populate('batch', 'batchNumber batchName lifecycleStatus')
    .populate('machine', 'machineCode machineName machineType')
    .populate('recordedByEmployee', 'employeeCode fullName')
    .populate('incubationSettingRef', 'settingCode settingName')
    .lean();
}

// ==========================================
// 4. CANDLING & FERTILITY AUDIT
// ==========================================

export async function listCandlingAudits(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.batch && isValidObjectId(filters.batch)) query.batch = filters.batch;
  if (filters.date) query.candlingDateKey = parseRequiredDate(filters.date, 'Candling date').dateKey;
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ auditNumber: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [audits, total] = await Promise.all([
    HatcheryCandlingAudit.find(query)
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName totalEggsSet eggsLoadedInSetter lifecycleStatus')
      .populate('performedByEmployee', 'employeeCode fullName')
      .sort({ candlingDateKey: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    HatcheryCandlingAudit.countDocuments(query),
  ]);

  return {
    audits,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createCandlingAudit(companyId, branchDoc, payload = {}, userId = null) {
  if (!payload.batch || !isValidObjectId(payload.batch)) {
    throw createServiceError('Incubation batch selection is required.', 'VALIDATION_ERROR', 400);
  }
  const batchDoc = await HatcheryIncubationBatch.findOne({ _id: payload.batch, company: companyId });
  if (!batchDoc) {
    throw createServiceError('Selected Incubation batch was not found.', 'INVALID_REFERENCE', 400);
  }
  if (String(batchDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected batch belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }
  if (batchDoc.lifecycleStatus !== 'In Setter') {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} is in "${batchDoc.lifecycleStatus}" stage. Candling audit can only be performed while "In Setter".`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const { date: candlingDate, dateKey: candlingDateKey } = parseRequiredDate(
    payload.candlingDate,
    'Candling date'
  );
  const eggsInspected = parseStrictInteger(payload.eggsInspected, 'Eggs inspected', { min: 1 });
  const fertileEggs = parseStrictInteger(payload.fertileEggs, 'Fertile eggs', { min: 0 });
  const infertileClearEggs = parseStrictInteger(payload.infertileClearEggs, 'Infertile / clear eggs', {
    min: 0,
    defaultValue: 0,
  });
  const earlyDeadEggs = parseStrictInteger(payload.earlyDeadEggs, 'Early dead eggs', {
    min: 0,
    defaultValue: 0,
  });
  const rottenExplodedEggs = parseStrictInteger(payload.rottenExplodedEggs, 'Rotten / exploded eggs', {
    min: 0,
    defaultValue: 0,
  });

  const sumCategories = fertileEggs + infertileClearEggs + earlyDeadEggs + rottenExplodedEggs;
  if (sumCategories !== eggsInspected) {
    throw createServiceError(
      `Candling category total (${sumCategories}) must equal eggs inspected (${eggsInspected}).`,
      'RECONCILIATION_MISMATCH',
      400
    );
  }

  const maxInspectable = Number(batchDoc.eggsLoadedInSetter || 0);
  if (eggsInspected > maxInspectable) {
    throw createServiceError(
      `Eggs inspected (${eggsInspected}) cannot exceed eggs loaded in Setter (${maxInspectable}) for batch ${batchDoc.batchNumber}.`,
      'QUANTITY_EXCEEDS_BATCH',
      400
    );
  }

  const performedByEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.performedByEmployee || payload.performedBy,
    'Performed By (Employee)'
  );

  const fertilityPct = Number(((fertileEggs / eggsInspected) * 100).toFixed(2));

  // Atomic lifecycle guard: transitions In Setter -> Candling Completed
  const updatedBatch = await HatcheryIncubationBatch.findOneAndUpdate(
    { _id: batchDoc._id, company: companyId, lifecycleStatus: 'In Setter' },
    {
      $set: {
        totalCandledEggs: eggsInspected,
        fertileEggs,
        infertileClearEggs,
        earlyDeadEggs,
        rottenExplodedEggs,
        fertilityPct,
        lifecycleStatus: 'Candling Completed',
        updatedBy: userId || null,
      },
      $push: {
        lifecycleHistory: {
          fromStatus: 'In Setter',
          toStatus: 'Candling Completed',
          changedAt: new Date(),
          changedBy: userId || null,
          referenceModel: 'HatcheryCandlingAudit',
          remarks: `Candled ${eggsInspected} eggs (${fertilityPct}% fertility)`,
        },
      },
    },
    { new: true }
  );

  if (!updatedBatch) {
    throw createServiceError(
      'Batch candling status changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  try {
    const created = await saveWithCodeRetry(
      async (assignedCode) =>
        HatcheryCandlingAudit.create({
          company: companyId,
          branch: branchDoc._id,
          auditNumber: assignedCode,
          batch: batchDoc._id,
          candlingDate,
          candlingDateKey,
          eggsInspected,
          fertileEggs,
          infertileClearEggs,
          earlyDeadEggs,
          rottenExplodedEggs,
          fertilityPct,
          performedByEmployee,
          remarks: String(payload.remarks || '').trim().slice(0, 1000),
          createdBy: userId || null,
        }),
      () =>
        allocateNextCode({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryCandlingAudit,
          model: HatcheryCandlingAudit,
        })
    );

    await writeAudit({
      action: 'HATCHERY_CANDLING_CREATED',
      targetType: 'HatcheryCandlingAudit',
      targetId: created._id,
      targetName: `${created.auditNumber} (${batchDoc.batchNumber}: ${fertilityPct}% fertile)`,
      companyId,
      userId,
      newValues: created.toObject(),
    });

    return {
      audit: await HatcheryCandlingAudit.findById(created._id)
        .populate('branch', 'name code')
        .populate('batch', 'batchNumber batchName totalEggsSet eggsLoadedInSetter fertilityPct lifecycleStatus')
        .populate('performedByEmployee', 'employeeCode fullName')
        .lean(),
      batch: await getIncubationBatchById(companyId, batchDoc._id),
    };
  } catch (err) {
    await HatcheryIncubationBatch.updateOne(
      { _id: batchDoc._id, company: companyId },
      {
        $set: {
          totalCandledEggs: 0,
          fertileEggs: 0,
          infertileClearEggs: 0,
          earlyDeadEggs: 0,
          rottenExplodedEggs: 0,
          fertilityPct: 0,
          lifecycleStatus: 'In Setter',
        },
      }
    ).catch(() => {});
    throw err;
  }
}

// ==========================================
// 5. HATCHER TRANSFER
// ==========================================

async function computeHatcherOccupiedEggs(companyId, hatcherMachineId) {
  const activeBatches = await HatcheryIncubationBatch.find({
    company: companyId,
    lifecycleStatus: { $in: ['Transferred to Hatcher', 'In Hatcher'] },
  })
    .select('_id')
    .lean();

  if (activeBatches.length === 0) return 0;

  const agg = await HatcheryHatcherTransfer.aggregate([
    {
      $match: {
        company: new mongoose.Types.ObjectId(companyId),
        targetHatcherMachine: new mongoose.Types.ObjectId(hatcherMachineId),
        batch: { $in: activeBatches.map((b) => b._id) },
      },
    },
    { $group: { _id: null, total: { $sum: '$eggsTransferred' } } },
  ]);

  return agg[0]?.total || 0;
}

export async function listHatcherTransfers(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.batch && isValidObjectId(filters.batch)) query.batch = filters.batch;
  if (filters.targetHatcherMachine && isValidObjectId(filters.targetHatcherMachine)) {
    query.targetHatcherMachine = filters.targetHatcherMachine;
  }
  if (filters.date) query.transferDateKey = parseRequiredDate(filters.date, 'Transfer date').dateKey;
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ transferNumber: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [transfers, total] = await Promise.all([
    HatcheryHatcherTransfer.find(query)
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName fertileEggs eggsTransferredToHatcher lifecycleStatus')
      .populate('sourceSetterMachine', 'machineCode machineName')
      .populate('targetHatcherMachine', 'machineCode machineName eggCapacity')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ transferDateKey: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    HatcheryHatcherTransfer.countDocuments(query),
  ]);

  return {
    transfers,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createHatcherTransfer(companyId, branchDoc, payload = {}, userId = null) {
  if (!payload.batch || !isValidObjectId(payload.batch)) {
    throw createServiceError('Incubation batch selection is required.', 'VALIDATION_ERROR', 400);
  }
  const batchDoc = await HatcheryIncubationBatch.findOne({ _id: payload.batch, company: companyId });
  if (!batchDoc) {
    throw createServiceError('Selected Incubation batch was not found.', 'INVALID_REFERENCE', 400);
  }
  if (String(batchDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected batch belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }
  if (!['Ready for Transfer', 'Transferred to Hatcher'].includes(batchDoc.lifecycleStatus)) {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} is in "${batchDoc.lifecycleStatus}" stage. Hatcher Transfer requires "Ready for Transfer" status.`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const hatcherId = payload.targetHatcherMachine || payload.hatcherMachine;
  if (!hatcherId || !isValidObjectId(hatcherId)) {
    throw createServiceError('Target Hatcher machine is required.', 'VALIDATION_ERROR', 400);
  }
  const hatcherDoc = await HatcheryMachine.findOne({ _id: hatcherId, company: companyId }).lean();
  if (!hatcherDoc) {
    throw createServiceError('Selected Hatcher machine was not found.', 'INVALID_REFERENCE', 400);
  }
  if (hatcherDoc.machineType !== 'Hatcher') {
    throw createServiceError('Target machine must be a Hatcher machine.', 'VALIDATION_ERROR', 400);
  }
  if (hatcherDoc.status !== 'active') {
    throw createServiceError(`Hatcher machine "${hatcherDoc.machineName}" is inactive.`, 'INACTIVE_MASTER', 400);
  }
  if (String(hatcherDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Target Hatcher machine belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }

  const sourceSetterId = payload.sourceSetterMachine || batchDoc.setterMachine;
  const sourceSetterDoc = await HatcheryMachine.findOne({
    _id: sourceSetterId,
    company: companyId,
  }).lean();
  if (!sourceSetterDoc || sourceSetterDoc.machineType !== 'Setter') {
    throw createServiceError('Valid source Setter machine reference is required.', 'VALIDATION_ERROR', 400);
  }

  const { date: transferDate, dateKey: transferDateKey } = parseRequiredDate(
    payload.transferDate,
    'Transfer date'
  );
  const transferTime = parseTimeHHMM(payload.transferTime, 'Transfer time', '10:00');
  const eggsTransferred = parseStrictInteger(payload.eggsTransferred, 'Transferred egg quantity', {
    min: 1,
  });
  const basketsUsed = parseStrictInteger(payload.basketsUsed, 'Baskets used', {
    min: 0,
    defaultValue: 0,
  });

  const availableToTransfer = Math.max(
    0,
    Number(batchDoc.fertileEggs || 0) - Number(batchDoc.eggsTransferredToHatcher || 0)
  );
  if (eggsTransferred > availableToTransfer) {
    throw createServiceError(
      `Transferred eggs (${eggsTransferred}) exceeds available viable fertile quantity (${availableToTransfer}) for batch ${batchDoc.batchNumber}.`,
      'QUANTITY_EXCEEDS_AVAILABLE',
      409
    );
  }

  const occupiedHatcher = await computeHatcherOccupiedEggs(companyId, hatcherDoc._id);
  const availableHatcherCap = Math.max(0, Number(hatcherDoc.eggCapacity) - occupiedHatcher);
  if (eggsTransferred > availableHatcherCap) {
    throw createServiceError(
      `Transferred eggs (${eggsTransferred}) exceeds available capacity (${availableHatcherCap} of ${hatcherDoc.eggCapacity}) in Hatcher "${hatcherDoc.machineName}".`,
      'MACHINE_CAPACITY_EXCEEDED',
      409
    );
  }

  const operatorEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.operatorEmployee || payload.operator,
    'Transfer Operator'
  );

  const prevStatus = batchDoc.lifecycleStatus;
  const nextStatus = payload.markInHatcher === true ? 'In Hatcher' : 'Transferred to Hatcher';

  const updatedBatch = await HatcheryIncubationBatch.findOneAndUpdate(
    {
      _id: batchDoc._id,
      company: companyId,
      lifecycleStatus: { $in: ['Ready for Transfer', 'Transferred to Hatcher'] },
      eggsTransferredToHatcher: batchDoc.eggsTransferredToHatcher || 0,
    },
    {
      $inc: { eggsTransferredToHatcher: eggsTransferred },
      $set: {
        hatcherMachine: hatcherDoc._id,
        lifecycleStatus: nextStatus,
        updatedBy: userId || null,
      },
      ...(prevStatus !== nextStatus
        ? {
            $push: {
              lifecycleHistory: {
                fromStatus: prevStatus,
                toStatus: nextStatus,
                changedAt: new Date(),
                changedBy: userId || null,
                referenceModel: 'HatcheryHatcherTransfer',
                remarks: `Transferred ${eggsTransferred} eggs from ${sourceSetterDoc.machineCode} to ${hatcherDoc.machineCode}`,
              },
            },
          }
        : {}),
    },
    { new: true }
  );

  if (!updatedBatch) {
    throw createServiceError(
      'Batch transfer quantity changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  try {
    const created = await saveWithCodeRetry(
      async (assignedCode) =>
        HatcheryHatcherTransfer.create({
          company: companyId,
          branch: branchDoc._id,
          transferNumber: assignedCode,
          batch: batchDoc._id,
          sourceSetterMachine: sourceSetterDoc._id,
          targetHatcherMachine: hatcherDoc._id,
          transferDate,
          transferDateKey,
          transferTime,
          eggsTransferred,
          basketsUsed,
          operatorEmployee,
          remarks: String(payload.remarks || '').trim().slice(0, 1000),
          createdBy: userId || null,
        }),
      () =>
        allocateNextCode({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryHatcherTransfer,
          model: HatcheryHatcherTransfer,
        })
    );

    await writeAudit({
      action: 'HATCHERY_TRANSFER_CREATED',
      targetType: 'HatcheryHatcherTransfer',
      targetId: created._id,
      targetName: `${created.transferNumber} (${batchDoc.batchNumber}: ${sourceSetterDoc.machineCode} -> ${hatcherDoc.machineCode})`,
      companyId,
      userId,
      newValues: created.toObject(),
    });

    return {
      transfer: await HatcheryHatcherTransfer.findById(created._id)
        .populate('branch', 'name code')
        .populate('batch', 'batchNumber batchName fertileEggs eggsTransferredToHatcher lifecycleStatus')
        .populate('sourceSetterMachine', 'machineCode machineName')
        .populate('targetHatcherMachine', 'machineCode machineName eggCapacity')
        .populate('operatorEmployee', 'employeeCode fullName')
        .lean(),
      batch: await getIncubationBatchById(companyId, batchDoc._id),
    };
  } catch (err) {
    await HatcheryIncubationBatch.updateOne(
      { _id: batchDoc._id, company: companyId },
      {
        $inc: { eggsTransferredToHatcher: -eggsTransferred },
        $set: { lifecycleStatus: prevStatus },
      }
    ).catch(() => {});
    throw err;
  }
}

function parsePulloutQuantities(payload, totalEggsSet, eggsTransferredToHatcher) {
  const totalChicksHathed = parseStrictInteger(payload.totalChicksHathed, 'Total chicks hatched', {
    min: 0,
  });
  const gradeASaleableDOCs = parseStrictInteger(
    payload.gradeASaleableDOCs,
    'Grade-A saleable DOCs',
    { min: 0 }
  );
  const weakChicks = parseStrictInteger(payload.weakChicks, 'Weak chicks', { min: 0 });
  const deformedChicks = parseStrictInteger(payload.deformedChicks, 'Deformed chicks', {
    min: 0,
  });
  const unhatchedEggs = parseStrictInteger(payload.unhatchedEggs, 'Unhatched eggs', {
    min: 0,
  });
  const rottenOrOtherWaste = parseStrictInteger(
    payload.rottenOrOtherWaste,
    'Rotten or other waste',
    { min: 0, defaultValue: 0 }
  );

  const chickCategoryTotal = gradeASaleableDOCs + weakChicks + deformedChicks;
  if (chickCategoryTotal > totalChicksHathed) {
    throw createServiceError(
      `Chick categories (${chickCategoryTotal}) exceed total chicks hatched (${totalChicksHathed}).`,
      'QUANTITY_RECONCILIATION_ERROR',
      400
    );
  }
  if (totalChicksHathed > eggsTransferredToHatcher) {
    throw createServiceError(
      `Total chicks hatched (${totalChicksHathed}) exceeds eggs transferred to hatcher (${eggsTransferredToHatcher}).`,
      'QUANTITY_RECONCILIATION_ERROR',
      400
    );
  }
  if (unhatchedEggs + rottenOrOtherWaste > eggsTransferredToHatcher) {
    throw createServiceError(
      `Unhatched eggs and waste (${unhatchedEggs + rottenOrOtherWaste}) exceed eggs transferred to hatcher (${eggsTransferredToHatcher}).`,
      'QUANTITY_RECONCILIATION_ERROR',
      400
    );
  }

  return {
    totalChicksHathed,
    gradeASaleableDOCs,
    weakChicks,
    deformedChicks,
    unhatchedEggs,
    rottenOrOtherWaste,
    hatchabilityPct: Number(((totalChicksHathed / eggsTransferredToHatcher) * 100).toFixed(2)),
    saleableDocPct: Number(((gradeASaleableDOCs / totalEggsSet) * 100).toFixed(2)),
  };
}

function populatePulloutQuery(query) {
  return query
    .populate('branch', 'name code')
    .populate('batch', 'batchNumber batchName totalEggsSet eggsTransferredToHatcher lifecycleStatus')
    .populate('hatcherMachine', 'machineCode machineName machineType')
    .populate('operatorEmployee', 'employeeCode fullName');
}

export async function listPullouts(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.batch && isValidObjectId(filters.batch)) query.batch = filters.batch;
  if (filters.date) query.pulloutDateKey = parseRequiredDate(filters.date, 'Pullout date').dateKey;
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ pulloutNumber: regex }, { remarks: regex }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [pullouts, total] = await Promise.all([
    populatePulloutQuery(
      HatcheryPullout.find(query)
        .sort({ pulloutDateKey: -1, pulloutTime: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    HatcheryPullout.countDocuments(query),
  ]);

  return {
    pullouts,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createPullout(companyId, branchDoc, payload = {}, userId = null) {
  if (!payload.batch || !isValidObjectId(payload.batch)) {
    throw createServiceError('Incubation batch selection is required.', 'VALIDATION_ERROR', 400);
  }
  const batchDoc = await HatcheryIncubationBatch.findOne({
    _id: payload.batch,
    company: companyId,
  });
  if (!batchDoc) {
    throw createServiceError('Selected Incubation batch was not found.', 'INVALID_REFERENCE', 400);
  }
  if (String(batchDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected batch belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }
  const existingPullout = await HatcheryPullout.findOne({
    company: companyId,
    branch: branchDoc._id,
    batch: batchDoc._id,
  }).lean();
  if (existingPullout) {
    throw createServiceError(
      `A pullout record already exists for batch ${batchDoc.batchNumber}.`,
      'DUPLICATE_PULLOUT',
      409
    );
  }
  if (batchDoc.lifecycleStatus !== 'In Hatcher') {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} is in "${batchDoc.lifecycleStatus}" stage. Chick Pullout requires "In Hatcher" status.`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const eggsTransferredToHatcher = Number(batchDoc.eggsTransferredToHatcher || 0);
  if (eggsTransferredToHatcher <= 0) {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} has no eggs transferred to hatcher.`,
      'NO_HATCHER_TRANSFER',
      409
    );
  }
  const hatcherId = batchDoc.hatcherMachine;
  if (!hatcherId || !isValidObjectId(hatcherId)) {
    throw createServiceError('The selected batch has no valid Hatcher machine.', 'INVALID_REFERENCE', 400);
  }
  const hatcherDoc = await HatcheryMachine.findOne({
    _id: hatcherId,
    company: companyId,
  }).lean();
  if (!hatcherDoc || hatcherDoc.machineType !== 'Hatcher') {
    throw createServiceError('The selected batch has no valid Hatcher machine.', 'INVALID_REFERENCE', 400);
  }
  if (String(hatcherDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('The Hatcher machine belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }

  const { date: pulloutDate, dateKey: pulloutDateKey } = parseRequiredDate(
    payload.pulloutDate,
    'Pullout date'
  );
  const pulloutTime = parseTimeHHMM(payload.pulloutTime, 'Pullout time', '10:00');
  const quantities = parsePulloutQuantities(
    payload,
    Number(batchDoc.totalEggsSet),
    eggsTransferredToHatcher
  );
  const operatorEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.operatorEmployee || payload.operator,
    'Pullout Operator'
  );

  let created;
  try {
    created = await saveWithCodeRetry(
      async (assignedCode) =>
        HatcheryPullout.create({
          company: companyId,
          branch: branchDoc._id,
          pulloutNumber: assignedCode,
          batch: batchDoc._id,
          hatcherMachine: hatcherDoc._id,
          pulloutDate,
          pulloutDateKey,
          pulloutTime,
          operatorEmployee,
          totalEggsSet: batchDoc.totalEggsSet,
          eggsTransferredToHatcher,
          ...quantities,
          remarks: String(payload.remarks || '').trim().slice(0, 1000),
          createdBy: userId || null,
        }),
      () =>
        allocateNextCode({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryPullout,
          model: HatcheryPullout,
        })
    );
  } catch (err) {
    if (err?.code === 11000) {
      throw createServiceError(
        `A pullout record already exists for batch ${batchDoc.batchNumber}.`,
        'DUPLICATE_PULLOUT',
        409
      );
    }
    throw err;
  }

  try {
    const updatedBatch = await HatcheryIncubationBatch.findOneAndUpdate(
      {
        _id: batchDoc._id,
        company: companyId,
        branch: branchDoc._id,
        lifecycleStatus: 'In Hatcher',
      },
      {
        $set: {
          lifecycleStatus: 'Pullout Completed',
          updatedBy: userId || null,
        },
        $push: {
          lifecycleHistory: {
            fromStatus: 'In Hatcher',
            toStatus: 'Pullout Completed',
            changedAt: new Date(),
            changedBy: userId || null,
            referenceModel: 'HatcheryPullout',
            referenceId: created._id,
            remarks: `Chick pullout ${created.pulloutNumber} completed`,
          },
        },
      },
      { new: true }
    );
    if (!updatedBatch) {
      throw createServiceError(
        'Batch lifecycle changed concurrently. Refresh and retry.',
        'CONCURRENT_WORKFLOW_CONFLICT',
        409
      );
    }
  } catch (err) {
    await HatcheryPullout.deleteOne({ _id: created._id, company: companyId }).catch(() => {});
    throw err;
  }

  await writeAudit({
    action: 'HATCHERY_PULLOUT_CREATED',
    targetType: 'HatcheryPullout',
    targetId: created._id,
    targetName: `${created.pulloutNumber} (${batchDoc.batchNumber})`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return {
    pullout: await populatePulloutQuery(HatcheryPullout.findById(created._id)).lean(),
    batch: await getIncubationBatchById(companyId, batchDoc._id),
  };
}

export async function updatePullout(companyId, branchDoc, id, payload = {}, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid pullout record ID.', 'INVALID_ID', 400);
  }
  const existing = await HatcheryPullout.findOne({
    _id: id,
    company: companyId,
    branch: branchDoc._id,
  }).lean();
  if (!existing) {
    throw createServiceError('Pullout record not found.', 'NOT_FOUND', 404);
  }

  const expectedUpdatedAt = new Date(payload.expectedUpdatedAt);
  if (
    !payload.expectedUpdatedAt ||
    Number.isNaN(expectedUpdatedAt.getTime()) ||
    expectedUpdatedAt.getTime() !== new Date(existing.updatedAt).getTime()
  ) {
    throw createServiceError(
      'The pullout record changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  const batchDoc = await HatcheryIncubationBatch.findOne({
    _id: existing.batch,
    company: companyId,
    branch: branchDoc._id,
  }).lean();
  if (!batchDoc || batchDoc.lifecycleStatus !== 'Pullout Completed') {
    throw createServiceError(
      'Pullout corrections require the batch to remain in Pullout Completed status.',
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const { date: pulloutDate, dateKey: pulloutDateKey } = parseRequiredDate(
    payload.pulloutDate,
    'Pullout date'
  );
  const pulloutTime = parseTimeHHMM(payload.pulloutTime, 'Pullout time', '10:00');
  const quantities = parsePulloutQuantities(
    payload,
    existing.totalEggsSet,
    existing.eggsTransferredToHatcher
  );
  const operatorEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.operatorEmployee || payload.operator,
    'Pullout Operator'
  );

  const updated = await HatcheryPullout.findOneAndUpdate(
    {
      _id: existing._id,
      company: companyId,
      branch: branchDoc._id,
      updatedAt: existing.updatedAt,
    },
    {
      $set: {
        pulloutDate,
        pulloutDateKey,
        pulloutTime,
        operatorEmployee,
        ...quantities,
        remarks: String(payload.remarks || '').trim().slice(0, 1000),
        updatedBy: userId || null,
      },
    },
    { new: true }
  );
  if (!updated) {
    throw createServiceError(
      'The pullout record changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  await writeAudit({
    action: 'HATCHERY_PULLOUT_CORRECTED',
    targetType: 'HatcheryPullout',
    targetId: updated._id,
    targetName: updated.pulloutNumber,
    companyId,
    userId,
    oldValues: existing,
    newValues: updated.toObject(),
  });

  return {
    pullout: await populatePulloutQuery(HatcheryPullout.findById(updated._id)).lean(),
    batch: await getIncubationBatchById(companyId, batchDoc._id),
  };
}

// ==========================================
// 7. VACCINATION & PACKING
// ==========================================

function populateVaccinationPackingQuery(query) {
  return query
    .populate('branch', 'name code')
    .populate('batch', 'batchNumber batchName totalEggsSet lifecycleStatus')
    .populate('pullout', 'pulloutNumber pulloutDateKey totalChicksHathed gradeASaleableDOCs')
    .populate('vaccineItem', 'code name defaultUnit optionType status')
    .populate('packingBoxItem', 'code name defaultUnit optionType status')
    .populate('performedByEmployee', 'employeeCode fullName');
}

async function validateTempInventoryItemInBranch(
  companyId,
  branchDoc,
  itemId,
  expectedType,
  label
) {
  if (!itemId) return null;
  if (!isValidObjectId(itemId)) {
    throw createServiceError(`Invalid ${label} reference.`, 'INVALID_REFERENCE', 400);
  }
  const itemDoc = await HatcheryTestInventoryMaster.findOne({
    _id: itemId,
    company: companyId,
  }).lean();
  if (!itemDoc) {
    throw createServiceError(`Selected ${label} was not found.`, 'INVALID_REFERENCE', 400);
  }
  if (itemDoc.optionType !== expectedType) {
    throw createServiceError(
      `Selected item "${itemDoc.name}" is not a valid ${label} master.`,
      'VALIDATION_ERROR',
      400
    );
  }
  if (itemDoc.status !== 'active') {
    throw createServiceError(`${label} "${itemDoc.name}" is inactive.`, 'INACTIVE_MASTER', 400);
  }
  if (String(itemDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError(
      `${label} "${itemDoc.name}" belongs to another branch.`,
      'BRANCH_MISMATCH',
      403
    );
  }
  return itemDoc;
}

async function parseAndValidateVaccinationPackingPayload(
  companyId,
  branchDoc,
  payload,
  totalSaleableChicksAvailable
) {
  const chicksVaccinated = parseStrictInteger(payload.chicksVaccinated, 'Chicks vaccinated', {
    min: 0,
    defaultValue: 0,
  });
  const boxesPacked = parseStrictInteger(payload.boxesPacked, 'Boxes packed', {
    min: 0,
    defaultValue: 0,
  });
  const chicksPerBox = parseStrictInteger(payload.chicksPerBox, 'Chicks per box', {
    min: 0,
    defaultValue: 0,
  });
  const extraBufferChicks = parseStrictInteger(
    payload.extraBufferChicks,
    'Extra / buffer chicks',
    { min: 0, defaultValue: 0 }
  );

  if (boxesPacked > 0 && chicksPerBox < 1) {
    throw createServiceError(
      'Chicks per box must be at least 1 when boxes packed is greater than zero.',
      'VALIDATION_ERROR',
      400
    );
  }

  const totalChicksPacked = boxesPacked * chicksPerBox + extraBufferChicks;

  if (chicksVaccinated > totalSaleableChicksAvailable) {
    throw createServiceError(
      `Vaccinated chicks (${chicksVaccinated}) exceed available saleable Grade-A chicks (${totalSaleableChicksAvailable}).`,
      'QUANTITY_EXCEEDS_AVAILABLE',
      400
    );
  }
  if (totalChicksPacked > totalSaleableChicksAvailable) {
    throw createServiceError(
      `Total packed chicks (${totalChicksPacked} = ${boxesPacked} x ${chicksPerBox} + ${extraBufferChicks} buffer) exceed available saleable Grade-A chicks (${totalSaleableChicksAvailable}).`,
      'QUANTITY_EXCEEDS_AVAILABLE',
      400
    );
  }
  if (chicksVaccinated === 0 && totalChicksPacked === 0) {
    throw createServiceError(
      'At least one vaccinated chick or packed chick quantity greater than zero is required.',
      'VALIDATION_ERROR',
      400
    );
  }

  const vaccineDoc = await validateTempInventoryItemInBranch(
    companyId,
    branchDoc,
    payload.vaccineItem,
    'vaccine_item',
    'Vaccine'
  );
  if (chicksVaccinated > 0 && !vaccineDoc) {
    throw createServiceError(
      'Vaccine selection from Temporary Inventory Masters is required when recording vaccinated chicks.',
      'VALIDATION_ERROR',
      400
    );
  }

  const packingBoxDoc = await validateTempInventoryItemInBranch(
    companyId,
    branchDoc,
    payload.packingBoxItem,
    'packing_box_item',
    'Packing Box'
  );

  const vaccineQty =
    parseFiniteNumber(payload.vaccineQty, 'Vaccine quantity', { required: false, min: 0 }) ?? 0;
  const vaccineUnit = String(payload.vaccineUnit || vaccineDoc?.defaultUnit || '')
    .trim()
    .slice(0, 30);

  return {
    vaccineItem: vaccineDoc?._id || null,
    vaccineNameSnapshot: vaccineDoc?.name || '',
    vaccineQty,
    vaccineUnit,
    vaccinationDetails: String(payload.vaccinationDetails || '').trim().slice(0, 500),
    packingBoxItem: packingBoxDoc?._id || null,
    packingBoxNameSnapshot: packingBoxDoc?.name || '',
    totalSaleableChicksAvailable,
    chicksVaccinated,
    boxesPacked,
    chicksPerBox,
    extraBufferChicks,
    totalChicksPacked,
    packingDetails: String(payload.packingDetails || '').trim().slice(0, 500),
    remarks: String(payload.remarks || '').trim().slice(0, 1000),
  };
}

export async function listVaccinationPackings(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.batch && isValidObjectId(filters.batch)) query.batch = filters.batch;
  if (filters.date) {
    query.vaccinationDateKey = parseRequiredDate(filters.date, 'Vaccination date').dateKey;
  }
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [
      { recordNumber: regex },
      { vaccineNameSnapshot: regex },
      { vaccinationDetails: regex },
      { packingDetails: regex },
      { remarks: regex },
    ];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [records, total] = await Promise.all([
    populateVaccinationPackingQuery(
      HatcheryVaccinationPacking.find(query)
        .sort({ vaccinationDateKey: -1, vaccinationTime: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    HatcheryVaccinationPacking.countDocuments(query),
  ]);

  return {
    vaccinationPackings: records,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createVaccinationPacking(companyId, branchDoc, payload = {}, userId = null) {
  if (!payload.batch || !isValidObjectId(payload.batch)) {
    throw createServiceError('Incubation batch selection is required.', 'VALIDATION_ERROR', 400);
  }
  const batchDoc = await HatcheryIncubationBatch.findOne({
    _id: payload.batch,
    company: companyId,
  });
  if (!batchDoc) {
    throw createServiceError('Selected Incubation batch was not found.', 'INVALID_REFERENCE', 400);
  }
  if (String(batchDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected batch belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }

  const existingRecord = await HatcheryVaccinationPacking.findOne({
    company: companyId,
    branch: branchDoc._id,
    batch: batchDoc._id,
  }).lean();
  if (existingRecord) {
    throw createServiceError(
      `A vaccination & packing record already exists for batch ${batchDoc.batchNumber}.`,
      'DUPLICATE_VACCINATION_PACKING',
      409
    );
  }

  if (batchDoc.lifecycleStatus !== 'Pullout Completed') {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} is in "${batchDoc.lifecycleStatus}" stage. Vaccination & Packing requires "Pullout Completed" status.`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const pulloutDoc = await HatcheryPullout.findOne({
    company: companyId,
    branch: branchDoc._id,
    batch: batchDoc._id,
  }).lean();
  if (!pulloutDoc) {
    throw createServiceError(
      `No Chick Pullout record found for batch ${batchDoc.batchNumber}. Complete Step 7 first.`,
      'NO_PULLOUT_RECORD',
      409
    );
  }

  const { date: vaccinationDate, dateKey: vaccinationDateKey } = parseRequiredDate(
    payload.vaccinationDate,
    'Vaccination date'
  );
  const vaccinationTime = parseTimeHHMM(payload.vaccinationTime, 'Vaccination time', '11:00');
  const validatedData = await parseAndValidateVaccinationPackingPayload(
    companyId,
    branchDoc,
    payload,
    Number(pulloutDoc.gradeASaleableDOCs || 0)
  );
  const performedByEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.performedByEmployee || payload.performedBy,
    'Performed By (Employee)'
  );

  let created;
  try {
    created = await saveWithCodeRetry(
      async (assignedCode) =>
        HatcheryVaccinationPacking.create({
          company: companyId,
          branch: branchDoc._id,
          recordNumber: assignedCode,
          batch: batchDoc._id,
          pullout: pulloutDoc._id,
          vaccinationDate,
          vaccinationDateKey,
          vaccinationTime,
          performedByEmployee,
          ...validatedData,
          inventorySyncStatus: 'not_applicable',
          createdBy: userId || null,
        }),
      () =>
        allocateNextCode({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryVaccinationPacking,
          model: HatcheryVaccinationPacking,
        })
    );
  } catch (err) {
    if (err?.code === 11000) {
      throw createServiceError(
        `A vaccination & packing record already exists for batch ${batchDoc.batchNumber}.`,
        'DUPLICATE_VACCINATION_PACKING',
        409
      );
    }
    throw err;
  }

  try {
    const updatedBatch = await HatcheryIncubationBatch.findOneAndUpdate(
      {
        _id: batchDoc._id,
        company: companyId,
        branch: branchDoc._id,
        lifecycleStatus: 'Pullout Completed',
      },
      {
        $set: {
          lifecycleStatus: 'Vaccination & Packing Completed',
          updatedBy: userId || null,
        },
        $push: {
          lifecycleHistory: {
            fromStatus: 'Pullout Completed',
            toStatus: 'Vaccination & Packing Completed',
            changedAt: new Date(),
            changedBy: userId || null,
            referenceModel: 'HatcheryVaccinationPacking',
            referenceId: created._id,
            remarks: `Vaccination & packing ${created.recordNumber} completed (${validatedData.totalChicksPacked} DOCs packed)`,
          },
        },
      },
      { new: true }
    );
    if (!updatedBatch) {
      throw createServiceError(
        'Batch lifecycle changed concurrently. Refresh and retry.',
        'CONCURRENT_WORKFLOW_CONFLICT',
        409
      );
    }
  } catch (err) {
    await HatcheryVaccinationPacking.deleteOne({ _id: created._id, company: companyId }).catch(
      () => {}
    );
    throw err;
  }

  await writeAudit({
    action: 'HATCHERY_VACCINATION_PACKING_CREATED',
    targetType: 'HatcheryVaccinationPacking',
    targetId: created._id,
    targetName: `${created.recordNumber} (${batchDoc.batchNumber})`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return {
    vaccinationPacking: await populateVaccinationPackingQuery(
      HatcheryVaccinationPacking.findById(created._id)
    ).lean(),
    batch: await getIncubationBatchById(companyId, batchDoc._id),
  };
}

export async function updateVaccinationPacking(
  companyId,
  branchDoc,
  id,
  payload = {},
  userId = null
) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid vaccination & packing record ID.', 'INVALID_ID', 400);
  }
  const existing = await HatcheryVaccinationPacking.findOne({
    _id: id,
    company: companyId,
    branch: branchDoc._id,
  }).lean();
  if (!existing) {
    throw createServiceError('Vaccination & packing record not found.', 'NOT_FOUND', 404);
  }

  const expectedUpdatedAt = new Date(payload.expectedUpdatedAt);
  if (
    !payload.expectedUpdatedAt ||
    Number.isNaN(expectedUpdatedAt.getTime()) ||
    expectedUpdatedAt.getTime() !== new Date(existing.updatedAt).getTime()
  ) {
    throw createServiceError(
      'The vaccination & packing record changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  const batchDoc = await HatcheryIncubationBatch.findOne({
    _id: existing.batch,
    company: companyId,
    branch: branchDoc._id,
  }).lean();
  if (!batchDoc || batchDoc.lifecycleStatus !== 'Vaccination & Packing Completed') {
    throw createServiceError(
      'Vaccination & packing corrections require the batch to remain in Vaccination & Packing Completed status.',
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const pulloutDoc = await HatcheryPullout.findOne({
    _id: existing.pullout,
    company: companyId,
    branch: branchDoc._id,
  }).lean();
  const availableSaleable = Number(
    pulloutDoc?.gradeASaleableDOCs ?? existing.totalSaleableChicksAvailable ?? 0
  );

  const { date: vaccinationDate, dateKey: vaccinationDateKey } = parseRequiredDate(
    payload.vaccinationDate,
    'Vaccination date'
  );
  const vaccinationTime = parseTimeHHMM(payload.vaccinationTime, 'Vaccination time', '11:00');
  const validatedData = await parseAndValidateVaccinationPackingPayload(
    companyId,
    branchDoc,
    payload,
    availableSaleable
  );
  const performedByEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.performedByEmployee || payload.performedBy,
    'Performed By (Employee)'
  );

  const updated = await HatcheryVaccinationPacking.findOneAndUpdate(
    {
      _id: existing._id,
      company: companyId,
      branch: branchDoc._id,
      updatedAt: existing.updatedAt,
    },
    {
      $set: {
        vaccinationDate,
        vaccinationDateKey,
        vaccinationTime,
        performedByEmployee,
        ...validatedData,
        updatedBy: userId || null,
      },
    },
    { new: true }
  );
  if (!updated) {
    throw createServiceError(
      'The vaccination & packing record changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  await writeAudit({
    action: 'HATCHERY_VACCINATION_PACKING_CORRECTED',
    targetType: 'HatcheryVaccinationPacking',
    targetId: updated._id,
    targetName: updated.recordNumber,
    companyId,
    userId,
    oldValues: existing,
    newValues: updated.toObject(),
  });

  return {
    vaccinationPacking: await populateVaccinationPackingQuery(
      HatcheryVaccinationPacking.findById(updated._id)
    ).lean(),
    batch: await getIncubationBatchById(companyId, batchDoc._id),
  };
}

// ==========================================
// 8. DOC DISPATCH
// ==========================================

function populateDocDispatchQuery(query) {
  return query
    .populate('branch', 'name code')
    .populate('batch', 'batchNumber batchName totalEggsSet totalDocsDispatched lifecycleStatus')
    .populate('vaccinationPacking', 'recordNumber totalChicksPacked boxesPacked chicksPerBox extraBufferChicks')
    .populate('customer', 'customerCode customerName customerType mobile city state')
    .populate('vendor', 'vendorCode vendorName mobile city state')
    .populate('fpo', 'fpoCode fpoName mobile')
    .populate('village', 'villageCode villageName district stateName')
    .populate('transporter', 'transporterCode transporterName defaultVehicleNumber mobile')
    .populate('dispatchedByEmployee', 'employeeCode fullName');
}

async function resolveDocDispatchPartiesAndTransport(companyId, branchDoc, payload = {}) {
  let customerDoc = null;
  if (payload.customer) {
    if (!isValidObjectId(payload.customer)) {
      throw createServiceError('Invalid Customer reference.', 'INVALID_REFERENCE', 400);
    }
    customerDoc = await Customer.findOne({ _id: payload.customer, companyId }).lean();
    if (!customerDoc) {
      throw createServiceError('Selected Customer was not found in this company.', 'INVALID_REFERENCE', 400);
    }
    if (customerDoc.status !== 'Active') {
      throw createServiceError(`Customer "${customerDoc.customerName}" is inactive.`, 'INACTIVE_MASTER', 400);
    }
    if (customerDoc.branchId && String(customerDoc.branchId) !== String(branchDoc._id)) {
      throw createServiceError(`Customer "${customerDoc.customerName}" belongs to another branch.`, 'BRANCH_MISMATCH', 403);
    }
  }

  let vendorDoc = null;
  if (payload.vendor) {
    if (!isValidObjectId(payload.vendor)) {
      throw createServiceError('Invalid Buyer/Vendor reference.', 'INVALID_REFERENCE', 400);
    }
    vendorDoc = await Vendor.findOne({ _id: payload.vendor, companyId }).lean();
    if (!vendorDoc) {
      throw createServiceError('Selected Buyer/Vendor was not found in this company.', 'INVALID_REFERENCE', 400);
    }
    if (!['Customer', 'Both'].includes(vendorDoc.partyRole)) {
      throw createServiceError(`Party "${vendorDoc.vendorName}" is not marked as a Customer/Buyer.`, 'VALIDATION_ERROR', 400);
    }
    if (vendorDoc.status !== 'Active') {
      throw createServiceError(`Buyer "${vendorDoc.vendorName}" is inactive.`, 'INACTIVE_MASTER', 400);
    }
    if (vendorDoc.branchId && String(vendorDoc.branchId) !== String(branchDoc._id)) {
      throw createServiceError(`Buyer "${vendorDoc.vendorName}" belongs to another branch.`, 'BRANCH_MISMATCH', 403);
    }
  }

  let fpoDoc = null;
  if (payload.fpo) {
    if (!isValidObjectId(payload.fpo)) {
      throw createServiceError('Invalid Cooperative/FPO reference.', 'INVALID_REFERENCE', 400);
    }
    fpoDoc = await Fpo.findOne({
      _id: payload.fpo,
      $or: [{ company: null }, { company: companyId }],
    }).lean();
    if (!fpoDoc) {
      throw createServiceError('Selected Cooperative/FPO was not found.', 'INVALID_REFERENCE', 400);
    }
    if (fpoDoc.status !== 'active') {
      throw createServiceError(`Cooperative/FPO "${fpoDoc.fpoName}" is inactive.`, 'INACTIVE_MASTER', 400);
    }
  }

  let villageDoc = null;
  if (payload.village) {
    if (!isValidObjectId(payload.village)) {
      throw createServiceError('Invalid Village reference.', 'INVALID_REFERENCE', 400);
    }
    villageDoc = await VillageMaster.findOne({
      _id: payload.village,
      $or: [{ companyId: null }, { companyId }],
    }).lean();
    if (!villageDoc) {
      throw createServiceError('Selected Village was not found.', 'INVALID_REFERENCE', 400);
    }
    if (villageDoc.status !== 'active') {
      throw createServiceError(`Village "${villageDoc.villageName}" is inactive.`, 'INACTIVE_MASTER', 400);
    }
  }

  let transporterDoc = null;
  if (payload.transporter) {
    if (!isValidObjectId(payload.transporter)) {
      throw createServiceError('Invalid Transporter reference.', 'INVALID_REFERENCE', 400);
    }
    transporterDoc = await Transporter.findOne({ _id: payload.transporter, companyId }).lean();
    if (!transporterDoc) {
      throw createServiceError('Selected Transporter was not found in this company.', 'INVALID_REFERENCE', 400);
    }
    if (transporterDoc.status !== 'Active') {
      throw createServiceError(`Transporter "${transporterDoc.transporterName}" is inactive.`, 'INACTIVE_MASTER', 400);
    }
    if (transporterDoc.branchId && String(transporterDoc.branchId) !== String(branchDoc._id)) {
      throw createServiceError(`Transporter "${transporterDoc.transporterName}" belongs to another branch.`, 'BRANCH_MISMATCH', 403);
    }
  }

  const derivedName =
    String(payload.receiverName || '').trim() ||
    customerDoc?.customerName ||
    vendorDoc?.vendorName ||
    fpoDoc?.fpoName ||
    villageDoc?.villageName ||
    '';

  if (!derivedName) {
    throw createServiceError(
      'Customer / cooperative / receiver details are required.',
      'VALIDATION_ERROR',
      400
    );
  }

  const derivedContact =
    String(payload.receiverContact || '').trim() ||
    customerDoc?.mobile ||
    vendorDoc?.mobile ||
    fpoDoc?.mobile ||
    '';

  const villageAddressFallback = villageDoc
    ? [villageDoc.villageName, villageDoc.blockName, villageDoc.district, villageDoc.stateName]
        .filter(Boolean)
        .join(', ')
    : '';
  const derivedDestination =
    String(payload.destinationLocation || '').trim() ||
    villageAddressFallback ||
    [customerDoc?.city, customerDoc?.state].filter(Boolean).join(', ') ||
    [vendorDoc?.city, vendorDoc?.state].filter(Boolean).join(', ') ||
    fpoDoc?.officeAddress ||
    '';

  const vehicleNumber = String(payload.vehicleNumber || transporterDoc?.defaultVehicleNumber || '')
    .trim()
    .toUpperCase()
    .slice(0, 40);

  return {
    customer: customerDoc?._id || null,
    vendor: vendorDoc?._id || null,
    fpo: fpoDoc?._id || null,
    village: villageDoc?._id || null,
    receiverName: derivedName.slice(0, 200),
    receiverContact: derivedContact.slice(0, 60),
    destinationLocation: derivedDestination.slice(0, 250),
    transporter: transporterDoc?._id || null,
    transporterNameSnapshot: transporterDoc?.transporterName || '',
    vehicleNumber,
  };
}

export async function previewDocDispatchNumber(companyId, branchId = null) {
  return previewNextCode({
    companyId,
    branchId,
    ...MASTER_CODE_CONFIG.HatcheryDocDispatch,
    model: HatcheryDocDispatch,
  });
}

export async function listDocDispatches(companyId, filters = {}, readFilter) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }
  const query = { ...baseScope };
  if (filters.batch && isValidObjectId(filters.batch)) query.batch = filters.batch;
  if (filters.dispatchType && DOC_DISPATCH_TYPES.includes(filters.dispatchType)) {
    query.dispatchType = filters.dispatchType;
  }
  if (filters.dispatchStatus && DOC_DISPATCH_RECORD_STATUSES.includes(filters.dispatchStatus)) {
    query.dispatchStatus = filters.dispatchStatus;
  }
  if (filters.date) {
    query.dispatchDateKey = parseRequiredDate(filters.date, 'Dispatch date').dateKey;
  }
  if (filters.search) {
    const regex = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [
      { dispatchNumber: regex },
      { receiverName: regex },
      { deliveryChallanNumber: regex },
      { vehicleNumber: regex },
      { destinationLocation: regex },
      { remarks: regex },
    ];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [dispatches, total] = await Promise.all([
    populateDocDispatchQuery(
      HatcheryDocDispatch.find(query)
        .sort({ dispatchDateKey: -1, dispatchTime: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    HatcheryDocDispatch.countDocuments(query),
  ]);

  return {
    docDispatches: dispatches,
    pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
  };
}

export async function createDocDispatch(companyId, branchDoc, payload = {}, userId = null) {
  if (!payload.batch || !isValidObjectId(payload.batch)) {
    throw createServiceError('Incubation batch selection is required.', 'VALIDATION_ERROR', 400);
  }
  const batchDoc = await HatcheryIncubationBatch.findOne({
    _id: payload.batch,
    company: companyId,
  });
  if (!batchDoc) {
    throw createServiceError('Selected Incubation batch was not found.', 'INVALID_REFERENCE', 400);
  }
  if (String(batchDoc.branch) !== String(branchDoc._id)) {
    throw createServiceError('Selected batch belongs to another branch.', 'BRANCH_MISMATCH', 403);
  }

  if (batchDoc.lifecycleStatus === 'DOC Dispatched') {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} has already dispatched 100% of packed chicks.`,
      'BATCH_FULLY_DISPATCHED',
      409
    );
  }
  if (
    !['Vaccination & Packing Completed', 'Partially Dispatched'].includes(batchDoc.lifecycleStatus)
  ) {
    throw createServiceError(
      `Batch ${batchDoc.batchNumber} is in "${batchDoc.lifecycleStatus}" stage. DOC Dispatch requires Step 8 Vaccination & Packing to be completed first.`,
      'INVALID_LIFECYCLE_TRANSITION',
      409
    );
  }

  const vaccDoc = await HatcheryVaccinationPacking.findOne({
    company: companyId,
    branch: branchDoc._id,
    batch: batchDoc._id,
  }).lean();
  if (!vaccDoc || Number(vaccDoc.totalChicksPacked || 0) <= 0) {
    throw createServiceError(
      `No Vaccination & Packing record with packed chicks found for batch ${batchDoc.batchNumber}. Complete Step 8 first.`,
      'NO_VACCINATION_PACKING',
      409
    );
  }

  const clientRequestId = String(payload.clientRequestId || '').trim().slice(0, 80) || undefined;
  if (clientRequestId) {
    const existingDup = await HatcheryDocDispatch.findOne({
      company: companyId,
      batch: batchDoc._id,
      clientRequestId,
    }).lean();
    if (existingDup) {
      throw createServiceError(
        `Duplicate DOC dispatch submission detected (${existingDup.dispatchNumber}).`,
        'DUPLICATE_SUBMISSION',
        409
      );
    }
  }

  const dispatchType = String(payload.dispatchType || '').trim();
  if (!DOC_DISPATCH_TYPES.includes(dispatchType)) {
    throw createServiceError(
      'Dispatch type must be Village/Cooperative Indent or Direct Commercial Sale.',
      'VALIDATION_ERROR',
      400
    );
  }

  const dispatchStatus = payload.dispatchStatus
    ? String(payload.dispatchStatus).trim()
    : 'dispatched';
  if (!DOC_DISPATCH_RECORD_STATUSES.includes(dispatchStatus)) {
    throw createServiceError(
      'Dispatch status must be dispatched, in_transit, or delivered.',
      'VALIDATION_ERROR',
      400
    );
  }

  const { date: dispatchDate, dateKey: dispatchDateKey } = parseRequiredDate(
    payload.dispatchDate,
    'Dispatch date'
  );
  const dispatchTime = parseTimeHHMM(payload.dispatchTime, 'Dispatch time', '14:00');
  const dispatchQuantity = parseStrictInteger(payload.dispatchQuantity, 'Dispatch quantity', {
    min: 1,
  });
  const boxesDispatched =
    payload.boxesDispatched !== undefined &&
    payload.boxesDispatched !== null &&
    String(payload.boxesDispatched).trim() !== ''
      ? parseStrictInteger(payload.boxesDispatched, 'Boxes dispatched', { min: 0 })
      : null;

  const totalChicksPacked = Number(vaccDoc.totalChicksPacked || 0);
  const currentDispatched = Number(batchDoc.totalDocsDispatched || 0);
  const availablePacked = Math.max(0, totalChicksPacked - currentDispatched);

  if (dispatchQuantity > availablePacked) {
    throw createServiceError(
      `Dispatch quantity (${dispatchQuantity}) exceeds remaining available packed chicks (${availablePacked} of ${totalChicksPacked}).`,
      'QUANTITY_EXCEEDS_AVAILABLE',
      400
    );
  }

  const remainingPackedAfterDispatch = availablePacked - dispatchQuantity;
  const partyAndTransport = await resolveDocDispatchPartiesAndTransport(
    companyId,
    branchDoc,
    payload
  );
  const dispatchedByEmployee = await validateEmployeeInBranch(
    companyId,
    branchDoc._id,
    payload.dispatchedByEmployee || payload.dispatchedBy,
    'Dispatched By (Employee)'
  );

  const prevStatus = batchDoc.lifecycleStatus;
  const nextBatchStatus =
    remainingPackedAfterDispatch === 0 ? 'DOC Dispatched' : 'Partially Dispatched';

  const updatedBatch = await HatcheryIncubationBatch.findOneAndUpdate(
    {
      _id: batchDoc._id,
      company: companyId,
      branch: branchDoc._id,
      lifecycleStatus: { $in: ['Vaccination & Packing Completed', 'Partially Dispatched'] },
      totalDocsDispatched: currentDispatched,
    },
    {
      $inc: { totalDocsDispatched: dispatchQuantity },
      $set: {
        lifecycleStatus: nextBatchStatus,
        updatedBy: userId || null,
      },
      $push: {
        lifecycleHistory: {
          fromStatus: prevStatus,
          toStatus: nextBatchStatus,
          changedAt: new Date(),
          changedBy: userId || null,
          referenceModel: 'HatcheryDocDispatch',
          remarks: `Dispatched ${dispatchQuantity} DOCs to ${partyAndTransport.receiverName} (${remainingPackedAfterDispatch} remaining)`,
        },
      },
    },
    { new: true }
  );

  if (!updatedBatch) {
    throw createServiceError(
      'Batch dispatch quantity changed concurrently. Refresh and retry.',
      'CONCURRENT_WORKFLOW_CONFLICT',
      409
    );
  }

  try {
    const created = await saveWithCodeRetry(
      async (assignedCode) =>
        HatcheryDocDispatch.create({
          company: companyId,
          branch: branchDoc._id,
          dispatchNumber: assignedCode,
          batch: batchDoc._id,
          vaccinationPacking: vaccDoc._id,
          dispatchDate,
          dispatchDateKey,
          dispatchTime,
          dispatchType,
          ...partyAndTransport,
          availablePackedBeforeDispatch: availablePacked,
          dispatchQuantity,
          remainingPackedAfterDispatch,
          boxesDispatched,
          driverName: String(payload.driverName || '').trim().slice(0, 100),
          driverContact: String(payload.driverContact || '').trim().slice(0, 40),
          deliveryChallanNumber: String(payload.deliveryChallanNumber || '')
            .trim()
            .toUpperCase()
            .slice(0, 80),
          dispatchedByEmployee,
          dispatchStatus,
          remarks: String(payload.remarks || '').trim().slice(0, 1000),
          ...(clientRequestId ? { clientRequestId } : {}),
          inventorySyncStatus: 'pending_integration',
          gstInvoiceStatus: 'pending_integration',
          ewayBillStatus: 'pending_integration',
          accountingSyncStatus: 'pending_integration',
          createdBy: userId || null,
        }),
      () =>
        allocateNextCode({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryDocDispatch,
          model: HatcheryDocDispatch,
        })
    );

    await writeAudit({
      action: 'HATCHERY_DOC_DISPATCH_CREATED',
      targetType: 'HatcheryDocDispatch',
      targetId: created._id,
      targetName: `${created.dispatchNumber} (${batchDoc.batchNumber}: ${dispatchQuantity} DOCs)`,
      companyId,
      userId,
      newValues: created.toObject(),
    });

    return {
      docDispatch: await populateDocDispatchQuery(HatcheryDocDispatch.findById(created._id)).lean(),
      batch: await getIncubationBatchById(companyId, batchDoc._id),
    };
  } catch (err) {
    await HatcheryIncubationBatch.updateOne(
      { _id: batchDoc._id, company: companyId },
      {
        $inc: { totalDocsDispatched: -dispatchQuantity },
        $set: { lifecycleStatus: prevStatus },
      }
    ).catch(() => {});
    if (err?.code === 11000 && clientRequestId) {
      throw createServiceError(
        'Duplicate DOC dispatch submission detected.',
        'DUPLICATE_SUBMISSION',
        409
      );
    }
    throw err;
  }
}

export async function updateDocDispatch(companyId, branchDoc, id, payload = {}, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid DOC dispatch record ID.', 'INVALID_ID', 400);
  }
  const existing = await HatcheryDocDispatch.findOne({
    _id: id,
    company: companyId,
    branch: branchDoc._id,
  }).lean();
  if (!existing) {
    throw createServiceError('DOC dispatch record not found.', 'NOT_FOUND', 404);
  }

  const nextStatus = payload.dispatchStatus
    ? String(payload.dispatchStatus).trim()
    : existing.dispatchStatus;
  if (!DOC_DISPATCH_RECORD_STATUSES.includes(nextStatus)) {
    throw createServiceError(
      'Dispatch status must be dispatched, in_transit, or delivered.',
      'VALIDATION_ERROR',
      400
    );
  }

  const dispatchedByEmployee =
    payload.dispatchedByEmployee !== undefined
      ? await validateEmployeeInBranch(
          companyId,
          branchDoc._id,
          payload.dispatchedByEmployee,
          'Dispatched By (Employee)'
        )
      : existing.dispatchedByEmployee;

  const updated = await HatcheryDocDispatch.findOneAndUpdate(
    { _id: existing._id, company: companyId, branch: branchDoc._id },
    {
      $set: {
        dispatchStatus: nextStatus,
        vehicleNumber:
          payload.vehicleNumber !== undefined
            ? String(payload.vehicleNumber || '').trim().toUpperCase().slice(0, 40)
            : existing.vehicleNumber,
        driverName:
          payload.driverName !== undefined
            ? String(payload.driverName || '').trim().slice(0, 100)
            : existing.driverName,
        driverContact:
          payload.driverContact !== undefined
            ? String(payload.driverContact || '').trim().slice(0, 40)
            : existing.driverContact,
        deliveryChallanNumber:
          payload.deliveryChallanNumber !== undefined
            ? String(payload.deliveryChallanNumber || '').trim().toUpperCase().slice(0, 80)
            : existing.deliveryChallanNumber,
        destinationLocation:
          payload.destinationLocation !== undefined
            ? String(payload.destinationLocation || '').trim().slice(0, 250)
            : existing.destinationLocation,
        dispatchedByEmployee,
        remarks:
          payload.remarks !== undefined
            ? String(payload.remarks || '').trim().slice(0, 1000)
            : existing.remarks,
        updatedBy: userId || null,
      },
    },
    { new: true }
  );

  await writeAudit({
    action: 'HATCHERY_DOC_DISPATCH_UPDATED',
    targetType: 'HatcheryDocDispatch',
    targetId: updated._id,
    targetName: updated.dispatchNumber,
    companyId,
    userId,
    oldValues: existing,
    newValues: updated.toObject(),
  });

  return {
    docDispatch: await populateDocDispatchQuery(HatcheryDocDispatch.findById(updated._id)).lean(),
    batch: await getIncubationBatchById(companyId, existing.batch),
  };
}

export async function getMachineCapacityOverview(companyId, branchId = null) {
  const query = { company: companyId, status: 'active' };
  if (branchId && isValidObjectId(branchId)) {
    query.branch = branchId;
  }
  const machines = await HatcheryMachine.find(query)
    .select('_id branch machineCode machineName machineType eggCapacity trayCapacity status')
    .sort({ machineType: 1, machineCode: 1 })
    .lean();

  const results = await Promise.all(
    machines.map(async (m) => {
      const occupiedEggs =
        m.machineType === 'Setter'
          ? await computeSetterOccupiedEggs(companyId, m._id)
          : await computeHatcherOccupiedEggs(companyId, m._id);
      return {
        ...m,
        occupiedEggs,
        availableCapacity: Math.max(0, Number(m.eggCapacity || 0) - occupiedEggs),
      };
    })
  );

  return { machines: results };
}
