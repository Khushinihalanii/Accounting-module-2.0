import mongoose from 'mongoose';
import HatcheryConfig from '../models/HatcheryConfig.js';
import HatcheryMachine, {
  HATCHERY_MACHINE_TYPES,
  HATCHERY_MACHINE_STATUSES,
} from '../models/HatcheryMachine.js';
import HatcheryIncubationSetting, {
  INCUBATION_TEMP_UNITS,
} from '../models/HatcheryIncubationSetting.js';
import HatcheryTestInventoryMaster, {
  HATCHERY_TEST_INVENTORY_TYPES,
} from '../models/HatcheryTestInventoryMaster.js';
import Company from '../models/Company.js';
import Branch from '../models/Branch.js';
import Employee from '../models/Employee.js';
import BreederBreed from '../models/BreederBreed.js';
import CostCategory from '../models/CostCategory.js';
import CostCentre from '../models/CostCentre.js';
import Warehouse from '../models/Warehouse.js';
import Ledger from '../models/Ledger.js';
import Customer from '../models/Customer.js';
import Vendor from '../models/Vendor.js';
import Fpo from '../models/Fpo.js';
import VillageMaster from '../models/VillageMaster.js';
import Transporter from '../models/Transporter.js';
import AuditLog from '../models/AuditLog.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
  deriveBranchPrefix,
} from './codeGeneratorService.js';

function createServiceError(message, code = 'HATCHERY_VALIDATION_ERROR', statusCode = 400, details = null) {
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

async function validateCompanyRef(Model, id, companyId, label) {
  if (!id) return null;
  if (!isValidObjectId(id)) {
    throw createServiceError(`Invalid ${label} identifier.`, 'INVALID_REFERENCE', 400);
  }
  const doc = await Model.findOne({ _id: id, company: companyId }).select('_id name code status').lean();
  if (!doc) {
    throw createServiceError(
      `${label} does not belong to the selected company or was not found.`,
      'INVALID_REFERENCE',
      400
    );
  }
  return doc;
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

  if (configDoc && !configDoc.costCategory) {
    configDoc.costCategory = category._id;
    await configDoc.save();
  }

  return category;
}

async function createMachineCostCentre({ companyId, branchId, machineCode, machineName, userId }) {
  try {
    const configDoc = await HatcheryConfig.findOne({ company: companyId, branch: branchId });
    const category = await ensureHatcheryCostCategory(companyId, configDoc, userId);
    const code = String(machineCode || '')
      .trim()
      .toUpperCase()
      .slice(0, 30);

    const existing = await CostCentre.findOne({
      company: companyId,
      $or: [{ code }, { category: category._id, branch: branchId, name: String(machineName || '').trim() }],
    });
    if (existing) return existing;

    return await CostCentre.create({
      company: companyId,
      branch: branchId,
      category: category._id,
      name: String(machineName || '').trim().slice(0, 100),
      code,
      description: `Hatchery machine cost centre (${machineName})`,
      status: 'active',
      createdBy: userId || null,
      updatedBy: userId || null,
    });
  } catch {
    return null;
  }
}

function parseStrictPositiveInt(raw, label) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    throw createServiceError(`${label} is required.`, 'VALIDATION_ERROR', 400);
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
    throw createServiceError(`${label} must be a positive whole number.`, 'VALIDATION_ERROR', 400);
  }
  return num;
}

function parseFiniteNumber(raw, label, { required = false, min = null, max = null } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    if (required) {
      throw createServiceError(`${label} is required.`, 'VALIDATION_ERROR', 400);
    }
    return null;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw createServiceError(`${label} must be a valid number.`, 'VALIDATION_ERROR', 400);
  }
  if (min !== null && num < min) {
    throw createServiceError(`${label} cannot be less than ${min}.`, 'VALIDATION_ERROR', 400);
  }
  if (max !== null && num > max) {
    throw createServiceError(`${label} cannot exceed ${max}.`, 'VALIDATION_ERROR', 400);
  }
  return num;
}

// ==========================================
// 1. HATCHERY CONFIGURATION (PER COMPANY + BRANCH)
// ==========================================

function populateConfigQuery(query) {
  return query
    .populate('branch', 'name code status city state')
    .populate('costCategory', 'name code status')
    .populate('warehouses.eggColdRoom', 'name code status')
    .populate('warehouses.vaccineStore', 'name code status')
    .populate('warehouses.packingStore', 'name code status')
    .populate('warehouses.docHoldingRoom', 'name code status')
    .populate('defaultLedgers.eggInwardClearing', 'name code accountType')
    .populate('defaultLedgers.hatcheryWip', 'name code accountType')
    .populate('defaultLedgers.vaccineExpense', 'name code accountType')
    .populate('defaultLedgers.packingExpense', 'name code accountType')
    .populate('defaultLedgers.docInventory', 'name code accountType')
    .populate('defaultLedgers.docSales', 'name code accountType')
    .populate('defaultLedgers.cullRejectionLoss', 'name code accountType');
}

function buildDefaultConfigSuggestion(companyId, branchDoc) {
  const prefix = deriveBranchPrefix(branchDoc);
  return {
    company: companyId,
    branch: {
      _id: branchDoc._id,
      name: branchDoc.name,
      code: branchDoc.code,
      status: branchDoc.status,
    },
    unitCode: `${prefix || 'HAT'}-HAT`,
    unitName: `${branchDoc.name} Hatchery`,
    costCategory: null,
    defaultIncubationDays: 21,
    defaultSetterDays: 18,
    defaultHatcherDays: 3,
    defaultTrayCapacityEggs: 150,
    defaultDocBoxCapacity: 100,
    defaultTempUnit: 'C',
    biosecurityLevel: 'High',
    allowExternalEggInward: true,
    warehouses: {
      eggColdRoom: null,
      vaccineStore: null,
      packingStore: null,
      docHoldingRoom: null,
    },
    defaultLedgers: {
      eggInwardClearing: null,
      hatcheryWip: null,
      vaccineExpense: null,
      packingExpense: null,
      docInventory: null,
      docSales: null,
      cullRejectionLoss: null,
    },
    remarks: '',
    status: 'active',
  };
}

export async function getHatcheryConfig(companyId, branchDoc) {
  const existing = await populateConfigQuery(
    HatcheryConfig.findOne({ company: companyId, branch: branchDoc._id })
  ).lean();

  if (existing) {
    return {
      configured: true,
      config: existing,
    };
  }

  return {
    configured: false,
    config: buildDefaultConfigSuggestion(companyId, branchDoc),
  };
}

export async function listHatcheryConfigs(companyId, readFilter) {
  const query = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    query.branch = readFilter.mongoFilter;
  }
  const configs = await populateConfigQuery(
    HatcheryConfig.find(query).sort({ unitName: 1 })
  ).lean();
  return { configs };
}

export async function upsertHatcheryConfig(companyId, branchDoc, payload = {}, userId = null) {
  const existing = await HatcheryConfig.findOne({ company: companyId, branch: branchDoc._id });
  const isNew = !existing;
  const oldSnapshot = existing ? existing.toObject() : null;

  const branchPrefix = deriveBranchPrefix(branchDoc);
  const rawUnitCode = String(
    payload.unitCode ?? existing?.unitCode ?? `${branchPrefix || 'HAT'}-HAT`
  )
    .trim()
    .toUpperCase();
  if (!rawUnitCode) {
    throw createServiceError('Hatchery unit code is required.', 'VALIDATION_ERROR', 400);
  }

  if (existing && payload.unitCode !== undefined) {
    assertCodeImmutable(existing.unitCode, rawUnitCode, 'Hatchery unit code');
  }

  const unitName = String(payload.unitName ?? existing?.unitName ?? `${branchDoc.name} Hatchery`).trim();
  if (!unitName) {
    throw createServiceError('Hatchery unit name is required.', 'VALIDATION_ERROR', 400);
  }

  const defaultSetterDays = parseStrictPositiveInt(
    payload.defaultSetterDays ?? existing?.defaultSetterDays ?? 18,
    'Default setter days'
  );
  const defaultHatcherDays = parseStrictPositiveInt(
    payload.defaultHatcherDays ?? existing?.defaultHatcherDays ?? 3,
    'Default hatcher days'
  );
  const defaultIncubationDays = parseStrictPositiveInt(
    payload.defaultIncubationDays ??
      existing?.defaultIncubationDays ??
      defaultSetterDays + defaultHatcherDays,
    'Default incubation days'
  );

  if (defaultSetterDays + defaultHatcherDays > defaultIncubationDays) {
    throw createServiceError(
      `Default setter days (${defaultSetterDays}) + hatcher days (${defaultHatcherDays}) cannot exceed total incubation days (${defaultIncubationDays}).`,
      'VALIDATION_ERROR',
      400
    );
  }

  const defaultTrayCapacityEggs = parseStrictPositiveInt(
    payload.defaultTrayCapacityEggs ?? existing?.defaultTrayCapacityEggs ?? 150,
    'Default tray capacity (eggs)'
  );
  const defaultDocBoxCapacity = parseStrictPositiveInt(
    payload.defaultDocBoxCapacity ?? existing?.defaultDocBoxCapacity ?? 100,
    'Default DOC box capacity'
  );

  const defaultTempUnit = payload.defaultTempUnit ?? existing?.defaultTempUnit ?? 'C';
  if (!INCUBATION_TEMP_UNITS.includes(defaultTempUnit)) {
    throw createServiceError('Default temperature unit must be C or F.', 'VALIDATION_ERROR', 400);
  }

  const biosecurityLevel = payload.biosecurityLevel ?? existing?.biosecurityLevel ?? 'High';
  if (!['Standard', 'High', 'Strict'].includes(biosecurityLevel)) {
    throw createServiceError('Biosecurity level must be Standard, High, or Strict.', 'VALIDATION_ERROR', 400);
  }

  const status = payload.status ?? existing?.status ?? 'active';
  if (!['active', 'inactive'].includes(status)) {
    throw createServiceError('Status must be active or inactive.', 'VALIDATION_ERROR', 400);
  }

  const costCategoryId = payload.costCategory !== undefined
    ? payload.costCategory || null
    : existing?.costCategory || null;
  if (costCategoryId) {
    await validateCompanyRef(CostCategory, costCategoryId, companyId, 'Cost Category');
  }

  const nextWarehouses = {
    eggColdRoom: existing?.warehouses?.eggColdRoom || null,
    vaccineStore: existing?.warehouses?.vaccineStore || null,
    packingStore: existing?.warehouses?.packingStore || null,
    docHoldingRoom: existing?.warehouses?.docHoldingRoom || null,
  };
  if (payload.warehouses && typeof payload.warehouses === 'object') {
    for (const key of Object.keys(nextWarehouses)) {
      if (Object.prototype.hasOwnProperty.call(payload.warehouses, key)) {
        const whId = payload.warehouses[key] || null;
        if (whId) await validateCompanyRef(Warehouse, whId, companyId, `Warehouse (${key})`);
        nextWarehouses[key] = whId;
      }
    }
  }

  const nextLedgers = {
    eggInwardClearing: existing?.defaultLedgers?.eggInwardClearing || null,
    hatcheryWip: existing?.defaultLedgers?.hatcheryWip || null,
    vaccineExpense: existing?.defaultLedgers?.vaccineExpense || null,
    packingExpense: existing?.defaultLedgers?.packingExpense || null,
    docInventory: existing?.defaultLedgers?.docInventory || null,
    docSales: existing?.defaultLedgers?.docSales || null,
    cullRejectionLoss: existing?.defaultLedgers?.cullRejectionLoss || null,
  };
  if (payload.defaultLedgers && typeof payload.defaultLedgers === 'object') {
    for (const key of Object.keys(nextLedgers)) {
      if (Object.prototype.hasOwnProperty.call(payload.defaultLedgers, key)) {
        const ledgerId = payload.defaultLedgers[key] || null;
        if (ledgerId) await validateCompanyRef(Ledger, ledgerId, companyId, `Ledger (${key})`);
        nextLedgers[key] = ledgerId;
      }
    }
  }

  const dupUnitCode = await HatcheryConfig.findOne({
    company: companyId,
    unitCode: rawUnitCode,
    ...(existing ? { _id: { $ne: existing._id } } : {}),
  })
    .select('_id')
    .lean();
  if (dupUnitCode) {
    throw createServiceError(
      `Hatchery unit code "${rawUnitCode}" is already used by another branch in this company.`,
      'DUPLICATE_CODE',
      409
    );
  }

  let doc = existing;
  if (!doc) {
    doc = await HatcheryConfig.create({
      company: companyId,
      branch: branchDoc._id,
      unitCode: rawUnitCode,
      unitName,
      costCategory: costCategoryId,
      defaultIncubationDays,
      defaultSetterDays,
      defaultHatcherDays,
      defaultTrayCapacityEggs,
      defaultDocBoxCapacity,
      defaultTempUnit,
      biosecurityLevel,
      allowExternalEggInward:
        payload.allowExternalEggInward !== undefined ? Boolean(payload.allowExternalEggInward) : true,
      warehouses: nextWarehouses,
      defaultLedgers: nextLedgers,
      remarks: String(payload.remarks || '').trim(),
      status,
      createdBy: userId || null,
      updatedBy: userId || null,
    });
  } else {
    doc.unitName = unitName;
    doc.costCategory = costCategoryId;
    doc.defaultIncubationDays = defaultIncubationDays;
    doc.defaultSetterDays = defaultSetterDays;
    doc.defaultHatcherDays = defaultHatcherDays;
    doc.defaultTrayCapacityEggs = defaultTrayCapacityEggs;
    doc.defaultDocBoxCapacity = defaultDocBoxCapacity;
    doc.defaultTempUnit = defaultTempUnit;
    doc.biosecurityLevel = biosecurityLevel;
    if (payload.allowExternalEggInward !== undefined) {
      doc.allowExternalEggInward = Boolean(payload.allowExternalEggInward);
    }
    doc.warehouses = nextWarehouses;
    doc.defaultLedgers = nextLedgers;
    if (payload.remarks !== undefined) {
      doc.remarks = String(payload.remarks || '').trim();
    }
    doc.status = status;
    doc.updatedBy = userId || null;
    await doc.save();
  }

  await writeAudit({
    action: isNew ? 'HATCHERY_CONFIG_CREATED' : 'HATCHERY_CONFIG_UPDATED',
    targetType: 'HatcheryConfig',
    targetId: doc._id,
    targetName: `${doc.unitName} (${doc.unitCode})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  const saved = await populateConfigQuery(HatcheryConfig.findById(doc._id)).lean();
  return { configured: true, config: saved };
}

// ==========================================
// 2. HATCHERY MACHINE MASTER (SETTER / HATCHER)
// ==========================================

function populateMachineQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate('costCentre', 'name code status');
}

export async function previewMachineCode(companyId, branchId = null) {
  return previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.HatcheryMachine,
    model: HatcheryMachine,
  });
}

export async function listMachines(companyId, filters = {}, readFilter = null) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }

  const query = { ...baseScope };
  if (filters.machineType && HATCHERY_MACHINE_TYPES.includes(filters.machineType)) {
    query.machineType = filters.machineType;
  }
  if (filters.status && HATCHERY_MACHINE_STATUSES.includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }
  if (filters.search && String(filters.search).trim()) {
    const reg = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [
      { machineCode: reg },
      { machineName: reg },
      { manufacturer: reg },
      { modelNumber: reg },
    ];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 25));
  const skip = (page - 1) * limit;

  const [machines, total, setterCount, hatcherCount, activeCount] = await Promise.all([
    populateMachineQuery(
      HatcheryMachine.find(query)
        .sort({ status: 1, machineType: 1, machineCode: 1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    HatcheryMachine.countDocuments(query),
    HatcheryMachine.countDocuments({ ...baseScope, machineType: 'Setter' }),
    HatcheryMachine.countDocuments({ ...baseScope, machineType: 'Hatcher' }),
    HatcheryMachine.countDocuments({ ...baseScope, status: 'active' }),
  ]);

  return {
    machines,
    stats: {
      total: setterCount + hatcherCount,
      setters: setterCount,
      hatchers: hatcherCount,
      active: activeCount,
    },
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getMachineById(companyId, id) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid machine ID.', 'INVALID_ID', 400);
  }
  const doc = await populateMachineQuery(
    HatcheryMachine.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Hatchery machine not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function createMachine(companyId, branchDoc, payload = {}, userId = null) {
  const machineName = String(payload.machineName || '').trim();
  if (!machineName) {
    throw createServiceError('Machine name is required.', 'VALIDATION_ERROR', 400);
  }

  const machineType = String(payload.machineType || '').trim();
  if (!HATCHERY_MACHINE_TYPES.includes(machineType)) {
    throw createServiceError('Machine type must be Setter or Hatcher.', 'VALIDATION_ERROR', 400);
  }

  const eggCapacity = parseStrictPositiveInt(payload.eggCapacity, 'Egg capacity');
  const trayCapacity = parseStrictPositiveInt(payload.trayCapacity, 'Tray capacity');
  const eggsPerTray =
    payload.eggsPerTray !== undefined && payload.eggsPerTray !== null && String(payload.eggsPerTray).trim() !== ''
      ? parseStrictPositiveInt(payload.eggsPerTray, 'Eggs per tray')
      : Math.max(1, Math.round(eggCapacity / trayCapacity));
  const trolleyCount =
    payload.trolleyCount !== undefined && payload.trolleyCount !== null && String(payload.trolleyCount).trim() !== ''
      ? parseFiniteNumber(payload.trolleyCount, 'Trolley count', { min: 0 })
      : 0;

  let installationDate = null;
  if (payload.installationDate) {
    const parsedDate = new Date(payload.installationDate);
    if (Number.isNaN(parsedDate.getTime())) {
      throw createServiceError('Installation date must be a valid date.', 'VALIDATION_ERROR', 400);
    }
    installationDate = parsedDate;
  }

  const status = payload.status === 'inactive' ? 'inactive' : 'active';
  const manualCode = String(payload.machineCode || '').trim().toUpperCase();

  if (manualCode) {
    const dupCode = await HatcheryMachine.findOne({ company: companyId, machineCode: manualCode })
      .select('_id')
      .lean();
    if (dupCode) {
      throw createServiceError(`Machine code "${manualCode}" already exists.`, 'DUPLICATE_CODE', 409);
    }
  }

  const dupName = await HatcheryMachine.findOne({
    company: companyId,
    branch: branchDoc._id,
    machineName,
  })
    .collation({ locale: 'en', strength: 2 })
    .select('_id')
    .lean();
  if (dupName) {
    throw createServiceError(
      `Machine name "${machineName}" already exists in branch ${branchDoc.name}.`,
      'DUPLICATE_NAME',
      409
    );
  }

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryMachine,
          codeValue: manualCode,
        });
      }
      return HatcheryMachine.create({
        company: companyId,
        branch: branchDoc._id,
        machineCode: assignedCode,
        machineName,
        machineType,
        manufacturer: String(payload.manufacturer || '').trim(),
        modelNumber: String(payload.modelNumber || '').trim(),
        serialNumber: String(payload.serialNumber || '').trim(),
        installationDate,
        eggCapacity,
        trayCapacity,
        eggsPerTray,
        trolleyCount,
        remarks: String(payload.remarks || '').trim(),
        status,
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
            ...MASTER_CODE_CONFIG.HatcheryMachine,
            model: HatcheryMachine,
          })
  );

  const costCentre = await createMachineCostCentre({
    companyId,
    branchId: branchDoc._id,
    machineCode: created.machineCode,
    machineName: created.machineName,
    userId,
  });
  if (costCentre) {
    created.costCentre = costCentre._id;
    await created.save();
  }

  await writeAudit({
    action: 'HATCHERY_MACHINE_CREATED',
    targetType: 'HatcheryMachine',
    targetId: created._id,
    targetName: `${created.machineName} (${created.machineCode})`,
    companyId,
    userId,
    newValues: created.toObject(),
    details: { branchId: branchDoc._id },
  });

  return getMachineById(companyId, created._id);
}

export async function updateMachine(companyId, id, payload = {}, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid machine ID.', 'INVALID_ID', 400);
  }
  const doc = await HatcheryMachine.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatchery machine not found.', 'NOT_FOUND', 404);
  }

  const oldSnapshot = doc.toObject();

  if (payload.machineCode !== undefined) {
    assertCodeImmutable(doc.machineCode, payload.machineCode, 'Machine code');
  }
  if (payload.machineName !== undefined) {
    const trimmed = String(payload.machineName || '').trim();
    if (!trimmed) {
      throw createServiceError('Machine name cannot be empty.', 'VALIDATION_ERROR', 400);
    }
    const dupName = await HatcheryMachine.findOne({
      company: companyId,
      branch: doc.branch,
      machineName: trimmed,
      _id: { $ne: doc._id },
    })
      .collation({ locale: 'en', strength: 2 })
      .select('_id')
      .lean();
    if (dupName) {
      throw createServiceError(`Machine name "${trimmed}" already exists in this branch.`, 'DUPLICATE_NAME', 409);
    }
    doc.machineName = trimmed;
  }
  if (payload.machineType !== undefined) {
    if (!HATCHERY_MACHINE_TYPES.includes(payload.machineType)) {
      throw createServiceError('Machine type must be Setter or Hatcher.', 'VALIDATION_ERROR', 400);
    }
    doc.machineType = payload.machineType;
  }
  if (payload.manufacturer !== undefined) doc.manufacturer = String(payload.manufacturer || '').trim();
  if (payload.modelNumber !== undefined) doc.modelNumber = String(payload.modelNumber || '').trim();
  if (payload.serialNumber !== undefined) doc.serialNumber = String(payload.serialNumber || '').trim();
  if (payload.installationDate !== undefined) {
    if (!payload.installationDate) {
      doc.installationDate = null;
    } else {
      const dt = new Date(payload.installationDate);
      if (Number.isNaN(dt.getTime())) {
        throw createServiceError('Installation date must be a valid date.', 'VALIDATION_ERROR', 400);
      }
      doc.installationDate = dt;
    }
  }
  if (payload.eggCapacity !== undefined) {
    doc.eggCapacity = parseStrictPositiveInt(payload.eggCapacity, 'Egg capacity');
  }
  if (payload.trayCapacity !== undefined) {
    doc.trayCapacity = parseStrictPositiveInt(payload.trayCapacity, 'Tray capacity');
  }
  if (payload.eggsPerTray !== undefined) {
    doc.eggsPerTray =
      payload.eggsPerTray === null || String(payload.eggsPerTray).trim() === ''
        ? Math.max(1, Math.round(doc.eggCapacity / doc.trayCapacity))
        : parseStrictPositiveInt(payload.eggsPerTray, 'Eggs per tray');
  }
  if (payload.trolleyCount !== undefined) {
    doc.trolleyCount =
      payload.trolleyCount === null || String(payload.trolleyCount).trim() === ''
        ? 0
        : parseFiniteNumber(payload.trolleyCount, 'Trolley count', { min: 0 });
  }
  if (payload.remarks !== undefined) doc.remarks = String(payload.remarks || '').trim();
  if (payload.status !== undefined) {
    if (!HATCHERY_MACHINE_STATUSES.includes(payload.status)) {
      throw createServiceError('Status must be active or inactive.', 'VALIDATION_ERROR', 400);
    }
    doc.status = payload.status;
  }

  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'HATCHERY_MACHINE_UPDATED',
    targetType: 'HatcheryMachine',
    targetId: doc._id,
    targetName: `${doc.machineName} (${doc.machineCode})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getMachineById(companyId, doc._id);
}

export async function updateMachineStatus(companyId, id, status, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid machine ID.', 'INVALID_ID', 400);
  }
  if (!HATCHERY_MACHINE_STATUSES.includes(status)) {
    throw createServiceError('Status must be active or inactive.', 'VALIDATION_ERROR', 400);
  }
  const doc = await HatcheryMachine.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatchery machine not found.', 'NOT_FOUND', 404);
  }
  const oldStatus = doc.status;
  doc.status = status;
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'HATCHERY_MACHINE_STATUS_CHANGED',
    targetType: 'HatcheryMachine',
    targetId: doc._id,
    targetName: `${doc.machineName} (${doc.machineCode})`,
    companyId,
    userId,
    oldValues: { status: oldStatus },
    newValues: { status },
  });

  return getMachineById(companyId, doc._id);
}

export async function deleteMachine(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid machine ID.', 'INVALID_ID', 400);
  }
  const doc = await HatcheryMachine.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Hatchery machine not found.', 'NOT_FOUND', 404);
  }
  const snapshot = doc.toObject();
  await HatcheryMachine.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'HATCHERY_MACHINE_DELETED',
    targetType: 'HatcheryMachine',
    targetId: doc._id,
    targetName: `${doc.machineName} (${doc.machineCode})`,
    companyId,
    userId,
    oldValues: snapshot,
  });

  return { deleted: true, _id: id };
}

// ==========================================
// 3. INCUBATION SETTINGS MASTER
// ==========================================

function populateSettingQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate('breed', 'breedCode breedName speciesCategory');
}

export async function previewIncubationSettingCode(companyId, branchId = null) {
  return previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.HatcheryIncubationSetting,
    model: HatcheryIncubationSetting,
  });
}

function validateAndNormalizeSettingFields(payload, existing = null) {
  const settingName = String(payload.settingName ?? existing?.settingName ?? '').trim();
  if (!settingName) {
    throw createServiceError('Setting name is required.', 'VALIDATION_ERROR', 400);
  }

  const tempUnit = payload.tempUnit ?? existing?.tempUnit ?? 'C';
  if (!INCUBATION_TEMP_UNITS.includes(tempUnit)) {
    throw createServiceError('Temperature unit must be C or F.', 'VALIDATION_ERROR', 400);
  }

  const setterTemperature = parseFiniteNumber(
    payload.setterTemperature ?? existing?.setterTemperature,
    'Setter temperature',
    { required: true, min: 0, max: 150 }
  );
  const setterTemperatureMin = parseFiniteNumber(
    payload.setterTemperatureMin !== undefined ? payload.setterTemperatureMin : existing?.setterTemperatureMin,
    'Setter min temperature',
    { min: 0, max: 150 }
  );
  const setterTemperatureMax = parseFiniteNumber(
    payload.setterTemperatureMax !== undefined ? payload.setterTemperatureMax : existing?.setterTemperatureMax,
    'Setter max temperature',
    { min: 0, max: 150 }
  );
  if (
    setterTemperatureMin !== null &&
    setterTemperatureMax !== null &&
    setterTemperatureMin > setterTemperatureMax
  ) {
    throw createServiceError('Setter min temperature cannot exceed setter max temperature.', 'VALIDATION_ERROR', 400);
  }

  const hatcherTemperature = parseFiniteNumber(
    payload.hatcherTemperature ?? existing?.hatcherTemperature,
    'Hatcher temperature',
    { required: true, min: 0, max: 150 }
  );
  const hatcherTemperatureMin = parseFiniteNumber(
    payload.hatcherTemperatureMin !== undefined ? payload.hatcherTemperatureMin : existing?.hatcherTemperatureMin,
    'Hatcher min temperature',
    { min: 0, max: 150 }
  );
  const hatcherTemperatureMax = parseFiniteNumber(
    payload.hatcherTemperatureMax !== undefined ? payload.hatcherTemperatureMax : existing?.hatcherTemperatureMax,
    'Hatcher max temperature',
    { min: 0, max: 150 }
  );
  if (
    hatcherTemperatureMin !== null &&
    hatcherTemperatureMax !== null &&
    hatcherTemperatureMin > hatcherTemperatureMax
  ) {
    throw createServiceError('Hatcher min temperature cannot exceed hatcher max temperature.', 'VALIDATION_ERROR', 400);
  }

  const setterHumidityPct = parseFiniteNumber(
    payload.setterHumidityPct ?? existing?.setterHumidityPct,
    'Setter humidity (%)',
    { required: true, min: 1, max: 100 }
  );
  const setterHumidityMinPct = parseFiniteNumber(
    payload.setterHumidityMinPct !== undefined ? payload.setterHumidityMinPct : existing?.setterHumidityMinPct,
    'Setter min humidity (%)',
    { min: 0, max: 100 }
  );
  const setterHumidityMaxPct = parseFiniteNumber(
    payload.setterHumidityMaxPct !== undefined ? payload.setterHumidityMaxPct : existing?.setterHumidityMaxPct,
    'Setter max humidity (%)',
    { min: 0, max: 100 }
  );
  if (
    setterHumidityMinPct !== null &&
    setterHumidityMaxPct !== null &&
    setterHumidityMinPct > setterHumidityMaxPct
  ) {
    throw createServiceError('Setter min humidity cannot exceed setter max humidity.', 'VALIDATION_ERROR', 400);
  }

  const hatcherHumidityPct = parseFiniteNumber(
    payload.hatcherHumidityPct ?? existing?.hatcherHumidityPct,
    'Hatcher humidity (%)',
    { required: true, min: 1, max: 100 }
  );
  const hatcherHumidityMinPct = parseFiniteNumber(
    payload.hatcherHumidityMinPct !== undefined ? payload.hatcherHumidityMinPct : existing?.hatcherHumidityMinPct,
    'Hatcher min humidity (%)',
    { min: 0, max: 100 }
  );
  const hatcherHumidityMaxPct = parseFiniteNumber(
    payload.hatcherHumidityMaxPct !== undefined ? payload.hatcherHumidityMaxPct : existing?.hatcherHumidityMaxPct,
    'Hatcher max humidity (%)',
    { min: 0, max: 100 }
  );
  if (
    hatcherHumidityMinPct !== null &&
    hatcherHumidityMaxPct !== null &&
    hatcherHumidityMinPct > hatcherHumidityMaxPct
  ) {
    throw createServiceError('Hatcher min humidity cannot exceed hatcher max humidity.', 'VALIDATION_ERROR', 400);
  }

  const turningIntervalMinutes = parseFiniteNumber(
    payload.turningIntervalMinutes ?? existing?.turningIntervalMinutes,
    'Turning interval (minutes)',
    { required: true, min: 1, max: 1440 }
  );
  const turningFrequencyPerDay =
    payload.turningFrequencyPerDay !== undefined
      ? parseFiniteNumber(payload.turningFrequencyPerDay, 'Turning frequency per day', { min: 0, max: 144 })
      : existing?.turningFrequencyPerDay ?? Math.round((1440 / turningIntervalMinutes) * 10) / 10;
  const turningAngleDegrees = parseFiniteNumber(
    payload.turningAngleDegrees !== undefined ? payload.turningAngleDegrees : existing?.turningAngleDegrees,
    'Turning angle (degrees)',
    { min: 0, max: 90 }
  );

  const expectedCandlingDay = parseStrictPositiveInt(
    payload.expectedCandlingDay ?? existing?.expectedCandlingDay,
    'Expected candling day'
  );
  const expectedTransferDay = parseStrictPositiveInt(
    payload.expectedTransferDay ?? existing?.expectedTransferDay,
    'Expected transfer day'
  );
  const expectedHatchDay = parseStrictPositiveInt(
    payload.expectedHatchDay ?? existing?.expectedHatchDay,
    'Expected hatch day'
  );

  if (expectedCandlingDay > expectedTransferDay) {
    throw createServiceError(
      `Expected candling day (${expectedCandlingDay}) cannot be later than expected transfer day (${expectedTransferDay}).`,
      'VALIDATION_ERROR',
      400
    );
  }
  if (expectedTransferDay > expectedHatchDay) {
    throw createServiceError(
      `Expected transfer day (${expectedTransferDay}) cannot be later than expected hatch day (${expectedHatchDay}).`,
      'VALIDATION_ERROR',
      400
    );
  }

  const ventilationCo2MaxPpm = parseFiniteNumber(
    payload.ventilationCo2MaxPpm !== undefined ? payload.ventilationCo2MaxPpm : existing?.ventilationCo2MaxPpm,
    'Ventilation max CO2 (ppm)',
    { min: 0 }
  );

  const status = payload.status ?? existing?.status ?? 'active';
  if (!['active', 'inactive'].includes(status)) {
    throw createServiceError('Status must be active or inactive.', 'VALIDATION_ERROR', 400);
  }

  return {
    settingName,
    tempUnit,
    setterTemperature,
    setterTemperatureMin,
    setterTemperatureMax,
    hatcherTemperature,
    hatcherTemperatureMin,
    hatcherTemperatureMax,
    setterHumidityPct,
    setterHumidityMinPct,
    setterHumidityMaxPct,
    hatcherHumidityPct,
    hatcherHumidityMinPct,
    hatcherHumidityMaxPct,
    turningIntervalMinutes,
    turningFrequencyPerDay,
    turningAngleDegrees,
    expectedCandlingDay,
    expectedTransferDay,
    expectedHatchDay,
    ventilationCo2MaxPpm,
    coolingProtocol: String(
      payload.coolingProtocol !== undefined ? payload.coolingProtocol : existing?.coolingProtocol || ''
    ).trim(),
    fumigationProtocol: String(
      payload.fumigationProtocol !== undefined ? payload.fumigationProtocol : existing?.fumigationProtocol || ''
    ).trim(),
    remarks: String(payload.remarks !== undefined ? payload.remarks : existing?.remarks || '').trim(),
    isDefault: payload.isDefault !== undefined ? Boolean(payload.isDefault) : Boolean(existing?.isDefault),
    status,
  };
}

export async function listIncubationSettings(companyId, filters = {}, readFilter = null) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }

  const query = { ...baseScope };
  if (filters.status && ['active', 'inactive'].includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }
  if (filters.breed && isValidObjectId(filters.breed)) {
    query.breed = filters.breed;
  }
  if (filters.search && String(filters.search).trim()) {
    const reg = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ settingCode: reg }, { settingName: reg }, { fumigationProtocol: reg }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 25));
  const skip = (page - 1) * limit;

  const [settings, total, activeCount] = await Promise.all([
    populateSettingQuery(
      HatcheryIncubationSetting.find(query)
        .sort({ isDefault: -1, status: 1, settingCode: 1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    HatcheryIncubationSetting.countDocuments(query),
    HatcheryIncubationSetting.countDocuments({ ...baseScope, status: 'active' }),
  ]);

  return {
    settings,
    stats: {
      total,
      active: activeCount,
    },
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getIncubationSettingById(companyId, id) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid incubation setting ID.', 'INVALID_ID', 400);
  }
  const doc = await populateSettingQuery(
    HatcheryIncubationSetting.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Incubation setting not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function createIncubationSetting(companyId, branchDoc, payload = {}, userId = null) {
  const normalized = validateAndNormalizeSettingFields(payload);

  const breedId = payload.breed || null;
  if (breedId) {
    await validateCompanyRef(BreederBreed, breedId, companyId, 'Breed');
  }

  const manualCode = String(payload.settingCode || '').trim().toUpperCase();
  if (manualCode) {
    const dupCode = await HatcheryIncubationSetting.findOne({
      company: companyId,
      settingCode: manualCode,
    })
      .select('_id')
      .lean();
    if (dupCode) {
      throw createServiceError(`Setting code "${manualCode}" already exists.`, 'DUPLICATE_CODE', 409);
    }
  }

  const dupName = await HatcheryIncubationSetting.findOne({
    company: companyId,
    branch: branchDoc._id,
    settingName: normalized.settingName,
  })
    .collation({ locale: 'en', strength: 2 })
    .select('_id')
    .lean();
  if (dupName) {
    throw createServiceError(
      `Incubation setting "${normalized.settingName}" already exists in branch ${branchDoc.name}.`,
      'DUPLICATE_NAME',
      409
    );
  }

  if (normalized.isDefault) {
    await HatcheryIncubationSetting.updateMany(
      { company: companyId, branch: branchDoc._id, isDefault: true },
      { $set: { isDefault: false } }
    );
  }

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryIncubationSetting,
          codeValue: manualCode,
        });
      }
      return HatcheryIncubationSetting.create({
        company: companyId,
        branch: branchDoc._id,
        settingCode: assignedCode,
        breed: breedId,
        ...normalized,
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
            ...MASTER_CODE_CONFIG.HatcheryIncubationSetting,
            model: HatcheryIncubationSetting,
          })
  );

  await writeAudit({
    action: 'HATCHERY_SETTING_CREATED',
    targetType: 'HatcheryIncubationSetting',
    targetId: created._id,
    targetName: `${created.settingName} (${created.settingCode})`,
    companyId,
    userId,
    newValues: created.toObject(),
  });

  return getIncubationSettingById(companyId, created._id);
}

export async function updateIncubationSetting(companyId, id, payload = {}, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid incubation setting ID.', 'INVALID_ID', 400);
  }
  const doc = await HatcheryIncubationSetting.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Incubation setting not found.', 'NOT_FOUND', 404);
  }
  const oldSnapshot = doc.toObject();

  if (payload.settingCode !== undefined) {
    assertCodeImmutable(doc.settingCode, payload.settingCode, 'Setting code');
  }

  const normalized = validateAndNormalizeSettingFields(payload, doc);

  if (payload.breed !== undefined) {
    if (payload.breed) {
      await validateCompanyRef(BreederBreed, payload.breed, companyId, 'Breed');
    }
    doc.breed = payload.breed || null;
  }

  const dupName = await HatcheryIncubationSetting.findOne({
    company: companyId,
    branch: doc.branch,
    settingName: normalized.settingName,
    _id: { $ne: doc._id },
  })
    .collation({ locale: 'en', strength: 2 })
    .select('_id')
    .lean();
  if (dupName) {
    throw createServiceError(
      `Incubation setting "${normalized.settingName}" already exists in this branch.`,
      'DUPLICATE_NAME',
      409
    );
  }

  if (normalized.isDefault) {
    await HatcheryIncubationSetting.updateMany(
      { company: companyId, branch: doc.branch, _id: { $ne: doc._id }, isDefault: true },
      { $set: { isDefault: false } }
    );
  }

  Object.assign(doc, normalized);
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'HATCHERY_SETTING_UPDATED',
    targetType: 'HatcheryIncubationSetting',
    targetId: doc._id,
    targetName: `${doc.settingName} (${doc.settingCode})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getIncubationSettingById(companyId, doc._id);
}

export async function updateIncubationSettingStatus(companyId, id, status, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid incubation setting ID.', 'INVALID_ID', 400);
  }
  if (!['active', 'inactive'].includes(status)) {
    throw createServiceError('Status must be active or inactive.', 'VALIDATION_ERROR', 400);
  }
  const doc = await HatcheryIncubationSetting.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Incubation setting not found.', 'NOT_FOUND', 404);
  }
  const oldStatus = doc.status;
  doc.status = status;
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'HATCHERY_SETTING_STATUS_CHANGED',
    targetType: 'HatcheryIncubationSetting',
    targetId: doc._id,
    targetName: `${doc.settingName} (${doc.settingCode})`,
    companyId,
    userId,
    oldValues: { status: oldStatus },
    newValues: { status },
  });

  return getIncubationSettingById(companyId, doc._id);
}

export async function deleteIncubationSetting(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid incubation setting ID.', 'INVALID_ID', 400);
  }
  const doc = await HatcheryIncubationSetting.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Incubation setting not found.', 'NOT_FOUND', 404);
  }
  const snapshot = doc.toObject();
  await HatcheryIncubationSetting.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'HATCHERY_SETTING_DELETED',
    targetType: 'HatcheryIncubationSetting',
    targetId: doc._id,
    targetName: `${doc.settingName} (${doc.settingCode})`,
    companyId,
    userId,
    oldValues: snapshot,
  });

  return { deleted: true, _id: id };
}

// ==========================================
// 4. TEMPORARY INVENTORY MASTERS (DECOUPLED)
// ==========================================

function populateTestInventoryQuery(query) {
  return query.populate('branch', 'name code status');
}

export async function previewTestInventoryCode(companyId, branchId = null) {
  return previewNextCode({
    companyId,
    branchId: branchId || null,
    ...MASTER_CODE_CONFIG.HatcheryTestInventoryMaster,
    model: HatcheryTestInventoryMaster,
  });
}

export async function listTestInventoryMasters(companyId, filters = {}, readFilter = null) {
  const baseScope = { company: companyId };
  if (readFilter?.mongoFilter !== undefined) {
    baseScope.branch = readFilter.mongoFilter;
  }

  const query = { ...baseScope };
  if (filters.optionType && HATCHERY_TEST_INVENTORY_TYPES.includes(filters.optionType)) {
    query.optionType = filters.optionType;
  }
  if (filters.status && ['active', 'inactive'].includes(String(filters.status).toLowerCase())) {
    query.status = String(filters.status).toLowerCase();
  }
  if (filters.search && String(filters.search).trim()) {
    const reg = new RegExp(escapeRegex(String(filters.search).trim()), 'i');
    query.$or = [{ code: reg }, { name: reg }, { defaultUnit: reg }, { description: reg }];
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 25));
  const skip = (page - 1) * limit;

  const [items, total, vaccineCount, fumigantCount, packingBoxCount, godownCount] = await Promise.all([
    populateTestInventoryQuery(
      HatcheryTestInventoryMaster.find(query)
        .sort({ optionType: 1, status: 1, code: 1 })
        .skip(skip)
        .limit(limit)
    ).lean(),
    HatcheryTestInventoryMaster.countDocuments(query),
    HatcheryTestInventoryMaster.countDocuments({ ...baseScope, optionType: 'vaccine_item' }),
    HatcheryTestInventoryMaster.countDocuments({ ...baseScope, optionType: 'fumigant_item' }),
    HatcheryTestInventoryMaster.countDocuments({ ...baseScope, optionType: 'packing_box_item' }),
    HatcheryTestInventoryMaster.countDocuments({ ...baseScope, optionType: 'godown' }),
  ]);

  return {
    items,
    stats: {
      total: vaccineCount + fumigantCount + packingBoxCount + godownCount,
      vaccine_item: vaccineCount,
      fumigant_item: fumigantCount,
      packing_box_item: packingBoxCount,
      godown: godownCount,
    },
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getTestInventoryMasterById(companyId, id) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid temporary inventory master ID.', 'INVALID_ID', 400);
  }
  const doc = await populateTestInventoryQuery(
    HatcheryTestInventoryMaster.findOne({ _id: id, company: companyId })
  ).lean();
  if (!doc) {
    throw createServiceError('Temporary inventory master not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function createTestInventoryMaster(companyId, branchDoc, payload = {}, userId = null) {
  const optionType = String(payload.optionType || '').trim();
  if (!HATCHERY_TEST_INVENTORY_TYPES.includes(optionType)) {
    throw createServiceError(
      'Option type must be vaccine_item, fumigant_item, packing_box_item, or godown.',
      'VALIDATION_ERROR',
      400
    );
  }

  const name = String(payload.name || '').trim();
  if (!name) {
    throw createServiceError('Master name is required.', 'VALIDATION_ERROR', 400);
  }

  const defaultUnit =
    optionType === 'godown' ? '' : String(payload.defaultUnit || '').trim();
  const description = String(payload.description || '').trim();
  const status = payload.status === 'inactive' ? 'inactive' : 'active';
  const manualCode = String(payload.code || '').trim().toUpperCase();

  if (manualCode) {
    const dupCode = await HatcheryTestInventoryMaster.findOne({ company: companyId, code: manualCode })
      .select('_id')
      .lean();
    if (dupCode) {
      throw createServiceError(`Master code "${manualCode}" already exists.`, 'DUPLICATE_CODE', 409);
    }
  }

  const dupName = await HatcheryTestInventoryMaster.findOne({
    company: companyId,
    branch: branchDoc._id,
    optionType,
    name,
  })
    .collation({ locale: 'en', strength: 2 })
    .select('_id')
    .lean();
  if (dupName) {
    throw createServiceError(
      `"${name}" already exists under ${optionType} in branch ${branchDoc.name}.`,
      'DUPLICATE_NAME',
      409
    );
  }

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          branchId: branchDoc._id,
          ...MASTER_CODE_CONFIG.HatcheryTestInventoryMaster,
          codeValue: manualCode,
        });
      }
      return HatcheryTestInventoryMaster.create({
        company: companyId,
        branch: branchDoc._id,
        optionType,
        code: assignedCode,
        name,
        defaultUnit,
        description,
        isTestMaster: true,
        status,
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
            ...MASTER_CODE_CONFIG.HatcheryTestInventoryMaster,
            model: HatcheryTestInventoryMaster,
          })
  );

  await writeAudit({
    action: 'HATCHERY_TEST_INVENTORY_CREATED',
    targetType: 'HatcheryTestInventoryMaster',
    targetId: created._id,
    targetName: `${created.name} (${created.code})`,
    companyId,
    userId,
    newValues: created.toObject(),
    details: { optionType, branchId: branchDoc._id },
  });

  return getTestInventoryMasterById(companyId, created._id);
}

export async function updateTestInventoryMaster(companyId, id, payload = {}, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid temporary inventory master ID.', 'INVALID_ID', 400);
  }
  const doc = await HatcheryTestInventoryMaster.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Temporary inventory master not found.', 'NOT_FOUND', 404);
  }
  const oldSnapshot = doc.toObject();

  if (payload.code !== undefined) {
    assertCodeImmutable(doc.code, payload.code, 'Master code');
  }
  if (payload.optionType !== undefined) {
    if (!HATCHERY_TEST_INVENTORY_TYPES.includes(payload.optionType)) {
      throw createServiceError(
        'Option type must be vaccine_item, fumigant_item, packing_box_item, or godown.',
        'VALIDATION_ERROR',
        400
      );
    }
    doc.optionType = payload.optionType;
  }
  if (payload.name !== undefined) {
    const trimmed = String(payload.name || '').trim();
    if (!trimmed) {
      throw createServiceError('Master name cannot be empty.', 'VALIDATION_ERROR', 400);
    }
    const dupName = await HatcheryTestInventoryMaster.findOne({
      company: companyId,
      branch: doc.branch,
      optionType: doc.optionType,
      name: trimmed,
      _id: { $ne: doc._id },
    })
      .collation({ locale: 'en', strength: 2 })
      .select('_id')
      .lean();
    if (dupName) {
      throw createServiceError(
        `"${trimmed}" already exists under ${doc.optionType} in this branch.`,
        'DUPLICATE_NAME',
        409
      );
    }
    doc.name = trimmed;
  }
  if (payload.defaultUnit !== undefined) {
    doc.defaultUnit = doc.optionType === 'godown' ? '' : String(payload.defaultUnit || '').trim();
  }
  if (payload.description !== undefined) {
    doc.description = String(payload.description || '').trim();
  }
  if (payload.status !== undefined) {
    if (!['active', 'inactive'].includes(payload.status)) {
      throw createServiceError('Status must be active or inactive.', 'VALIDATION_ERROR', 400);
    }
    doc.status = payload.status;
  }

  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'HATCHERY_TEST_INVENTORY_UPDATED',
    targetType: 'HatcheryTestInventoryMaster',
    targetId: doc._id,
    targetName: `${doc.name} (${doc.code})`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
  });

  return getTestInventoryMasterById(companyId, doc._id);
}

export async function updateTestInventoryMasterStatus(companyId, id, status, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid temporary inventory master ID.', 'INVALID_ID', 400);
  }
  if (!['active', 'inactive'].includes(status)) {
    throw createServiceError('Status must be active or inactive.', 'VALIDATION_ERROR', 400);
  }
  const doc = await HatcheryTestInventoryMaster.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Temporary inventory master not found.', 'NOT_FOUND', 404);
  }
  const oldStatus = doc.status;
  doc.status = status;
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'HATCHERY_TEST_INVENTORY_STATUS_CHANGED',
    targetType: 'HatcheryTestInventoryMaster',
    targetId: doc._id,
    targetName: `${doc.name} (${doc.code})`,
    companyId,
    userId,
    oldValues: { status: oldStatus },
    newValues: { status },
  });

  return getTestInventoryMasterById(companyId, doc._id);
}

export async function deleteTestInventoryMaster(companyId, id, userId = null) {
  if (!isValidObjectId(id)) {
    throw createServiceError('Invalid temporary inventory master ID.', 'INVALID_ID', 400);
  }
  const doc = await HatcheryTestInventoryMaster.findOne({ _id: id, company: companyId });
  if (!doc) {
    throw createServiceError('Temporary inventory master not found.', 'NOT_FOUND', 404);
  }
  const snapshot = doc.toObject();
  await HatcheryTestInventoryMaster.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'HATCHERY_TEST_INVENTORY_DELETED',
    targetType: 'HatcheryTestInventoryMaster',
    targetId: doc._id,
    targetName: `${doc.name} (${doc.code})`,
    companyId,
    userId,
    oldValues: snapshot,
  });

  return { deleted: true, _id: id };
}

// ==========================================
// 5. BRANCH-SAFE HATCHERY LOOKUPS
// ==========================================

export async function getHatcheryLookups(companyId, readFilter, authorizedBranchIds = []) {
  const branchQuery = { company: companyId, status: { $ne: 'inactive' } };
  if (readFilter?.mongoFilter !== undefined) {
    branchQuery._id = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    branchQuery._id = { $in: authorizedBranchIds };
  }

  const employeeQuery = {
    companyId,
    employmentStatus: { $in: ['Active', 'Probation'] },
  };
  if (readFilter?.mongoFilter !== undefined) {
    employeeQuery.branchId = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    employeeQuery.branchId = { $in: authorizedBranchIds };
  }

  const testMasterQuery = { company: companyId, status: 'active' };
  if (readFilter?.mongoFilter !== undefined) {
    testMasterQuery.branch = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    testMasterQuery.branch = { $in: authorizedBranchIds };
  }

  const branchFilterValue =
    readFilter?.mongoFilter !== undefined
      ? readFilter.mongoFilter
      : !readFilter?.canAccessAllBranches
        ? { $in: authorizedBranchIds }
        : undefined;

  const customerQuery = { companyId, status: 'Active' };
  const customerVendorQuery = {
    companyId,
    status: 'Active',
    partyRole: { $in: ['Customer', 'Both'] },
  };
  const transporterQuery = { companyId, status: 'Active' };
  if (branchFilterValue !== undefined) {
    const scopeOr = [{ branchId: null }, { branchId: branchFilterValue }];
    customerQuery.$or = scopeOr;
    customerVendorQuery.$or = scopeOr;
    transporterQuery.$or = scopeOr;
  }

  const [
    company,
    branches,
    employees,
    breeds,
    costCategories,
    warehouses,
    ledgers,
    testMasters,
    customers,
    customerVendors,
    fpos,
    villages,
    transporters,
  ] = await Promise.all([
    Company.findById(companyId).select('_id name fpoCode currencyCode currencySymbol status').lean(),
    Branch.find(branchQuery).select('_id name code city state status isPrimary').sort({ name: 1 }).lean(),
    Employee.find(employeeQuery)
      .select('_id employeeCode fullName department designation branchId employmentStatus')
      .sort({ fullName: 1 })
      .limit(200)
      .lean(),
    BreederBreed.find({ company: companyId, status: 'active' })
      .select('_id breedCode breedName speciesCategory')
      .sort({ breedName: 1 })
      .lean(),
    CostCategory.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code status')
      .sort({ name: 1 })
      .lean(),
    Warehouse.find({
      company: companyId,
      status: { $ne: 'inactive' },
      ...(readFilter?.mongoFilter !== undefined ? { branch: readFilter.mongoFilter } : {}),
    })
      .select('_id name code branch status')
      .sort({ name: 1 })
      .lean(),
    Ledger.find({ company: companyId, isActive: { $ne: false } })
      .select('_id name code accountType')
      .sort({ name: 1 })
      .limit(300)
      .lean(),
    HatcheryTestInventoryMaster.find(testMasterQuery)
      .select('_id branch optionType code name defaultUnit isTestMaster status')
      .sort({ optionType: 1, code: 1 })
      .lean(),
    Customer.find(customerQuery)
      .select('_id customerCode customerName customerType contactPerson mobile city district state branchId')
      .sort({ customerName: 1 })
      .limit(250)
      .lean(),
    Vendor.find(customerVendorQuery)
      .select('_id vendorCode vendorName mobile city state partyRole branchId')
      .sort({ vendorName: 1 })
      .limit(250)
      .lean(),
    Fpo.find({
      status: 'active',
      $or: [{ company: null }, { company: companyId }],
    })
      .select('_id fpoCode fpoName officeAddress mobile officialEmail')
      .sort({ fpoName: 1 })
      .limit(200)
      .lean(),
    VillageMaster.find({
      status: 'active',
      $or: [{ companyId: null }, { companyId }],
    })
      .select('_id villageCode villageName tehsilName blockName district stateName pinCode fpoId fpoCode fpoName')
      .sort({ villageName: 1 })
      .limit(300)
      .lean(),
    Transporter.find(transporterQuery)
      .select('_id transporterCode transporterName defaultVehicleNumber mobile branchId')
      .sort({ transporterName: 1 })
      .limit(200)
      .lean(),
  ]);

  const testInventoryMasters = {
    vaccine_item: testMasters.filter((t) => t.optionType === 'vaccine_item'),
    fumigant_item: testMasters.filter((t) => t.optionType === 'fumigant_item'),
    packing_box_item: testMasters.filter((t) => t.optionType === 'packing_box_item'),
    godown: testMasters.filter((t) => t.optionType === 'godown'),
  };

  return {
    company,
    branches,
    employees,
    breeds,
    costCategories,
    warehouses,
    ledgers,
    testInventoryMasters,
    customers,
    customerVendors,
    fpos,
    villages,
    transporters,
  };
}
