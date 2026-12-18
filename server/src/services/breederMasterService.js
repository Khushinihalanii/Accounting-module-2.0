import mongoose from 'mongoose';
import BreederUnitConfig from '../models/BreederUnitConfig.js';
import BreederBreed from '../models/BreederBreed.js';
import BreederBreedStandardCurve from '../models/BreederBreedStandardCurve.js';
import BreederShed from '../models/BreederShed.js';
import BreederFlock from '../models/BreederFlock.js';
import Branch from '../models/Branch.js';
import Warehouse from '../models/Warehouse.js';
import StockItem from '../models/StockItem.js';
import CostCategory from '../models/CostCategory.js';
import CostCentre from '../models/CostCentre.js';
import Ledger from '../models/Ledger.js';
import OperationalBatch from '../models/OperationalBatch.js';
import { computeFlockAgeFromCalendarDates, extractCalendarDateKey } from '../utils/breederAgeAndCurve.js';
import AuditLog from '../models/AuditLog.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  syncSequenceFloor,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';
import { createOperationalBatch } from './operationalBatchService.js';

function createServiceError(message, code = 'BREEDER_VALIDATION_ERROR', statusCode = 400, details = null) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  if (details) err.details = details;
  return err;
}

function isValidObjectId(value) {
  return Boolean(value && mongoose.Types.ObjectId.isValid(String(value)));
}

async function validateCompanyRef(Model, id, companyId, label) {
  if (!id) return null;
  if (!isValidObjectId(id)) {
    throw createServiceError(`Invalid ${label} identifier.`, 'INVALID_REFERENCE', 400);
  }
  const doc = await Model.findOne({ _id: id, company: companyId }).select('_id name code status');
  if (!doc) {
    throw createServiceError(`${label} does not belong to the selected company or was not found.`, 'INVALID_REFERENCE', 400);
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
  description = '',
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
      description,
    });
  } catch {
    // Non-blocking audit logging; never fail primary master operation on secondary log failure.
  }
}

async function ensureBreederCostCategory(companyId, unitConfig, userId) {
  if (unitConfig?.costCategory) {
    const existing = await CostCategory.findOne({
      _id: unitConfig.costCategory,
      company: companyId,
    });
    if (existing) return existing;
  }

  let category = await CostCategory.findOne({
    company: companyId,
    $or: [{ code: 'BREEDER-OPS' }, { name: 'Breeder Operations' }],
  });

  if (!category) {
    category = await CostCategory.create({
      company: companyId,
      name: 'Breeder Operations',
      code: 'BREEDER-OPS',
      description: 'Default cost category for MPWPCL Breeder Sheds and Flocks',
      status: 'active',
      createdBy: userId || null,
      updatedBy: userId || null,
    });
  }

  if (unitConfig && !unitConfig.costCategory) {
    unitConfig.costCategory = category._id;
    await unitConfig.save();
  }

  return category;
}

async function createAutoCostCentre({ companyId, branchId, categoryId, baseCode, name, description, userId }) {
  const candidateCode = String(baseCode || '')
    .trim()
    .toUpperCase()
    .slice(0, 30);

  const existingByCode = await CostCentre.findOne({ company: companyId, code: candidateCode });
  if (existingByCode) {
    return existingByCode;
  }

  const existingByName = await CostCentre.findOne({
    company: companyId,
    name: String(name || '').trim(),
  });
  if (existingByName) {
    return existingByName;
  }

  return CostCentre.create({
    company: companyId,
    branch: branchId || null,
    category: categoryId,
    name: String(name || '').trim().slice(0, 100),
    code: candidateCode,
    description: String(description || '').trim().slice(0, 500),
    status: 'active',
    createdBy: userId || null,
    updatedBy: userId || null,
  });
}

function populateUnitQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate('costCategory', 'name code status')
    .populate('warehouses.rawMaterial', 'name code status')
    .populate('warehouses.finishedFeed', 'name code status')
    .populate('warehouses.medicalStore', 'name code status')
    .populate('warehouses.eggStorage', 'name code status')
    .populate('defaultLedgers.feedExpense', 'name code accountType')
    .populate('defaultLedgers.mortalityWriteoff', 'name code accountType')
    .populate('defaultLedgers.flockWipAsset', 'name code accountType')
    .populate('defaultLedgers.eggInventory', 'name code accountType')
    .populate('defaultLedgers.hatchingEggSales', 'name code accountType')
    .populate('defaultLedgers.commercialEggSales', 'name code accountType')
    .populate('defaultLedgers.cullBirdSales', 'name code accountType')
    .populate('defaultLedgers.grnClearing', 'name code accountType');
}

/**
 * Return company-scoped reference master options needed by Breeder setup/master screens
 * so both Super Admin and custom Breeder users can populate dropdowns without querying
 * restricted accounting/branch routes directly.
 */
export async function getBreederLookupMasters(companyId) {
  const [branches, warehouses, stockItems, costCategories, ledgers, unitConfig] = await Promise.all([
    Branch.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code status')
      .sort({ name: 1 })
      .lean(),
    Warehouse.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code branch status')
      .sort({ name: 1 })
      .lean(),
    StockItem.find({ company: companyId, status: 'active' })
      .select('_id name code status category uom')
      .populate('category', 'name code')
      .populate('uom', 'name symbol code status')
      .sort({ name: 1 })
      .lean(),
    CostCategory.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code status')
      .sort({ name: 1 })
      .lean(),
    Ledger.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code accountType status')
      .sort({ name: 1 })
      .lean(),
    BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT', company: companyId })
      .select('branch unitName unitCode')
      .lean(),
  ]);
  return {
    branches,
    warehouses,
    stockItems,
    costCategories,
    ledgers,
    unitBranchId: unitConfig?.branch ? String(unitConfig.branch) : null,
  };
}

/**
 * Retrieve the single global BreederUnitConfig, initializing it atomically on first access.
 * Rejects access if the singleton unit belongs to another company.
 */
export async function getOrInitSingletonUnitConfig(companyId, userId = null) {
  let doc = await BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT' });

  if (!doc) {
    doc = await BreederUnitConfig.findOneAndUpdate(
      { singletonKey: 'GLOBAL_BREEDER_UNIT' },
      {
        $setOnInsert: {
          singletonKey: 'GLOBAL_BREEDER_UNIT',
          unitCode: 'BRU-001',
          unitName: 'MPWPCL Central Breeder Unit',
          company: companyId,
          biosecurityLevel: 'High',
          defaultCurrency: 'INR',
          status: 'active',
          createdBy: userId || null,
          updatedBy: userId || null,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } else if (String(doc.company) !== String(companyId)) {
    throw createServiceError(
      'The single global Breeder Unit is already bound to another company.',
      'SINGLETON_BREEDER_UNIT_CONFLICT',
      409
    );
  }

  return populateUnitQuery(BreederUnitConfig.findById(doc._id)).lean();
}

/**
 * Update the single global BreederUnitConfig after validating all linked ERP masters belong to the company.
 */
export async function updateSingletonUnitConfig(companyId, payload = {}, userId = null) {
  const existing = await BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT' });
  if (existing && String(existing.company) !== String(companyId)) {
    throw createServiceError(
      'The single global Breeder Unit is already bound to another company.',
      'SINGLETON_BREEDER_UNIT_CONFLICT',
      409
    );
  }

  let doc = existing;
  if (!doc) {
    await getOrInitSingletonUnitConfig(companyId, userId);
    doc = await BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT' });
  }

  const oldSnapshot = doc.toObject();

  if (payload.unitCode !== undefined) {
    assertCodeImmutable(doc.unitCode, payload.unitCode, 'Unit code');
  }
  if (payload.unitName !== undefined) {
    const trimmed = String(payload.unitName || '').trim();
    if (!trimmed) {
      throw createServiceError('Unit name cannot be empty.', 'VALIDATION_ERROR', 400);
    }
    doc.unitName = trimmed;
  }

  if (payload.branch !== undefined) {
    await validateCompanyRef(Branch, payload.branch, companyId, 'Branch');
    doc.branch = payload.branch || null;
  }

  if (payload.costCategory !== undefined) {
    await validateCompanyRef(CostCategory, payload.costCategory, companyId, 'Cost Category');
    doc.costCategory = payload.costCategory || null;
  }

  if (payload.warehouses && typeof payload.warehouses === 'object') {
    const warehouseKeys = ['rawMaterial', 'finishedFeed', 'medicalStore', 'eggStorage'];
    for (const key of warehouseKeys) {
      if (Object.prototype.hasOwnProperty.call(payload.warehouses, key)) {
        const whId = payload.warehouses[key] || null;
        await validateCompanyRef(Warehouse, whId, companyId, `Warehouse (${key})`);
        doc.warehouses[key] = whId;
      }
    }
  }

  if (payload.defaultLedgers && typeof payload.defaultLedgers === 'object') {
    const ledgerKeys = [
      'feedExpense',
      'mortalityWriteoff',
      'flockWipAsset',
      'eggInventory',
      'hatchingEggSales',
      'commercialEggSales',
      'cullBirdSales',
      'grnClearing',
    ];
    for (const key of ledgerKeys) {
      if (Object.prototype.hasOwnProperty.call(payload.defaultLedgers, key)) {
        const ledgerId = payload.defaultLedgers[key] || null;
        await validateCompanyRef(Ledger, ledgerId, companyId, `Ledger (${key})`);
        doc.defaultLedgers[key] = ledgerId;
      }
    }
  }

  if (payload.biosecurityLevel !== undefined) {
    doc.biosecurityLevel = payload.biosecurityLevel;
  }
  if (payload.defaultCurrency !== undefined) {
    doc.defaultCurrency = String(payload.defaultCurrency || 'INR').trim().toUpperCase();
  }
  if (payload.remarks !== undefined) {
    doc.remarks = String(payload.remarks || '').trim();
  }
  if (payload.status !== undefined) {
    doc.status = payload.status;
  }

  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_UNIT_UPDATED',
    targetType: 'BreederUnitConfig',
    targetId: doc._id,
    targetName: doc.unitName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Updated global Breeder Unit config ${doc.unitCode}`,
  });

  return populateUnitQuery(BreederUnitConfig.findById(doc._id)).lean();
}

// ==========================================
// BREED MASTER
// ==========================================

function validateWeeklyStandards(standards) {
  if (!Array.isArray(standards)) return [];
  const seenWeeks = new Set();
  return standards.map((item) => {
    const weekNumber = Number(item.weekNumber);
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > 120) {
      throw createServiceError('Weekly standard weekNumber must be an integer between 1 and 120.', 'VALIDATION_ERROR', 400);
    }
    if (seenWeeks.has(weekNumber)) {
      throw createServiceError(`Duplicate weekly standard entry for Week ${weekNumber}.`, 'DUPLICATE_WEEK_STANDARD', 400);
    }
    seenWeeks.add(weekNumber);
    return {
      weekNumber,
      stdHenDayPct: Math.max(0, Number(item.stdHenDayPct || 0)),
      stdHatchingEggPct: Math.max(0, Number(item.stdHatchingEggPct || 0)),
      stdMortalityPct: Math.max(0, Number(item.stdMortalityPct || 0)),
      stdFeedGmsPerBird: Math.max(0, Number(item.stdFeedGmsPerBird || 0)),
      stdBodyWeightGms: Math.max(0, Number(item.stdBodyWeightGms || 0)),
    };
  });
}

export async function getNextBreedCode(companyId) {
  return previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.BreederBreed,
    model: BreederBreed,
  });
}

function serializeBreedDoc(doc) {
  if (!doc) return doc;
  return {
    ...doc,
    breed_master_id: doc._id ? doc._id.toString() : undefined,
  };
}

export async function listBreeds(companyId, filters = {}) {
  const query = { company: companyId };
  if (filters.status) {
    query.status = filters.status;
  }
  if (filters.search) {
    const regex = new RegExp(String(filters.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ breedName: regex }, { breedCode: regex }, { speciesCategory: regex }];
  }
  const docs = await BreederBreed.find(query).sort({ breedCode: 1 }).lean();
  return docs.map(serializeBreedDoc);
}

export async function getBreedById(companyId, breedId) {
  if (!isValidObjectId(breedId)) {
    throw createServiceError('Invalid breed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreed.findOne({ _id: breedId, company: companyId }).lean();
  if (!doc) {
    throw createServiceError('Breed not found.', 'NOT_FOUND', 404);
  }
  return serializeBreedDoc(doc);
}

export async function createBreed(companyId, payload = {}, userId = null) {
  const breedName = String(payload.breedName || '').trim();
  if (!breedName) {
    throw createServiceError('Breed name is required.', 'VALIDATION_ERROR', 400);
  }

  const layStartWeek = Number(payload.layStartWeek ?? 24);
  const peakLayWeek = Number(payload.peakLayWeek ?? 32);
  const depletionWeek = Number(payload.depletionWeek ?? 68);
  if (layStartWeek > peakLayWeek || peakLayWeek > depletionWeek) {
    throw createServiceError(
      'Breed lifecycle weeks must satisfy: Lay Start <= Peak Lay <= Depletion Week.',
      'VALIDATION_ERROR',
      400
    );
  }

  const weeklyStandards = validateWeeklyStandards(payload.weeklyStandards || []);
  const manualCode = String(payload.breedCode || '').trim().toUpperCase();

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          ...MASTER_CODE_CONFIG.BreederBreed,
          codeValue: manualCode,
        });
      }
      const doc = await BreederBreed.create({
        company: companyId,
        breedCode: assignedCode,
        breedName,
        speciesCategory: payload.speciesCategory || 'Parent Stock - Broiler',
        maleFemaleRatio: Number(payload.maleFemaleRatio ?? 10),
        layStartWeek,
        peakLayWeek,
        depletionWeek,
        weeklyStandards,
        remarks: String(payload.remarks || '').trim(),
        status: payload.status === 'inactive' ? 'inactive' : 'active',
        createdBy: userId || null,
        updatedBy: userId || null,
      });
      return doc;
    },
    manualCode
      ? async () => ({ code: manualCode })
      : async () =>
          allocateNextCode({
            companyId,
            branchId: null,
            ...MASTER_CODE_CONFIG.BreederBreed,
            model: BreederBreed,
          })
  );

  await writeAudit({
    action: 'BREEDER_BREED_CREATED',
    targetType: 'BreederBreed',
    targetId: created._id,
    targetName: created.breedName,
    companyId,
    userId,
    newValues: created.toObject(),
    description: `Created breed ${created.breedCode} (${created.breedName})`,
  });

  return serializeBreedDoc(created.toObject());
}

export async function updateBreed(companyId, breedId, payload = {}, userId = null) {
  if (!isValidObjectId(breedId)) {
    throw createServiceError('Invalid breed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreed.findOne({ _id: breedId, company: companyId });
  if (!doc) {
    throw createServiceError('Breed not found.', 'NOT_FOUND', 404);
  }

  const oldSnapshot = doc.toObject();

  if (payload.breedCode !== undefined) {
    assertCodeImmutable(doc.breedCode, payload.breedCode, 'Breed code');
  }
  if (payload.breedName !== undefined) {
    const trimmed = String(payload.breedName || '').trim();
    if (!trimmed) {
      throw createServiceError('Breed name cannot be empty.', 'VALIDATION_ERROR', 400);
    }
    doc.breedName = trimmed;
  }
  if (payload.speciesCategory !== undefined) doc.speciesCategory = payload.speciesCategory;
  if (payload.maleFemaleRatio !== undefined) doc.maleFemaleRatio = Number(payload.maleFemaleRatio);
  if (payload.layStartWeek !== undefined) doc.layStartWeek = Number(payload.layStartWeek);
  if (payload.peakLayWeek !== undefined) doc.peakLayWeek = Number(payload.peakLayWeek);
  if (payload.depletionWeek !== undefined) doc.depletionWeek = Number(payload.depletionWeek);

  if (doc.layStartWeek > doc.peakLayWeek || doc.peakLayWeek > doc.depletionWeek) {
    throw createServiceError(
      'Breed lifecycle weeks must satisfy: Lay Start <= Peak Lay <= Depletion Week.',
      'VALIDATION_ERROR',
      400
    );
  }

  if (payload.weeklyStandards !== undefined) {
    doc.weeklyStandards = validateWeeklyStandards(payload.weeklyStandards);
  }
  if (payload.remarks !== undefined) doc.remarks = String(payload.remarks || '').trim();
  if (payload.status !== undefined) doc.status = payload.status;

  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_BREED_UPDATED',
    targetType: 'BreederBreed',
    targetId: doc._id,
    targetName: doc.breedName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Updated breed ${doc.breedCode}`,
  });

  return serializeBreedDoc(doc.toObject());
}

export async function deleteBreed(companyId, breedId, userId = null) {
  if (!isValidObjectId(breedId)) {
    throw createServiceError('Invalid breed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreed.findOne({ _id: breedId, company: companyId });
  if (!doc) {
    throw createServiceError('Breed not found.', 'NOT_FOUND', 404);
  }

  const inUseFlock = await BreederFlock.exists({ company: companyId, breed: breedId });
  if (inUseFlock) {
    throw createServiceError(
      'This Breed cannot be deleted because it is already linked to existing Flock/Batch records.',
      'BREED_IN_USE',
      409
    );
  }
  const inUseCurve = await BreederBreedStandardCurve.exists({ company: companyId, breed: breedId });
  if (inUseCurve) {
    throw createServiceError(
      'This Breed cannot be deleted because it is already linked to existing Breed Standard Curve records.',
      'BREED_IN_USE',
      409
    );
  }

  const oldSnapshot = doc.toObject();
  await BreederBreed.deleteOne({ _id: breedId, company: companyId });

  await writeAudit({
    action: 'BREEDER_BREED_DELETED',
    targetType: 'BreederBreed',
    targetId: doc._id,
    targetName: doc.breedName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    description: `Deleted breed ${doc.breedCode}`,
  });

  return { deleted: true, _id: breedId };
}

// ==========================================
// BREEDER-SHED MASTER
// ==========================================

const STATUS_DISPLAY_LABELS = {
  active: 'Active',
  inactive: 'Inactive',
  vacant: 'Vacant',
};

function normalizeShedTypeInput(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'deep litter' || val === 'deep_litter') return 'Deep Litter';
  if (val === 'cage') return 'Cage';
  throw createServiceError('Shed type must be Deep Litter or Cage.', 'VALIDATION_ERROR', 400);
}

function normalizeShedStatusInput(raw) {
  const val = String(raw || '').trim().toLowerCase();
  if (val === 'active') return 'active';
  if (val === 'inactive') return 'inactive';
  if (val === 'vacant') return 'vacant';
  throw createServiceError('Status must be Active, Inactive, or Vacant.', 'VALIDATION_ERROR', 400);
}

function parsePositiveCapacity(raw) {
  if (raw === null || raw === undefined || raw === '') {
    throw createServiceError('Maximum bird capacity is required and must be a positive number.', 'VALIDATION_ERROR', 400);
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0 || !Number.isInteger(num)) {
    throw createServiceError('Maximum bird capacity must be a positive whole number.', 'VALIDATION_ERROR', 400);
  }
  return num;
}

/**
 * Aggregate live bird occupancy per Shed from active BreederFlock allocations.
 * Uses each active flock's per-shed currentSheds balances (updated by daily performance logs),
 * falling back to liveFemaleCount + liveMaleCount for legacy single-shed flocks.
 * Closed and inactive flocks occupy 0 capacity; deduplicates shed entries per flock.
 */
async function computeShedOccupancyMap(companyId, { excludeFlockId = null } = {}) {
  const query = { company: companyId, status: 'active' };
  if (excludeFlockId && isValidObjectId(excludeFlockId)) {
    query._id = { $ne: new mongoose.Types.ObjectId(excludeFlockId) };
  }

  const activeFlocks = await BreederFlock.find(query)
    .select('_id shed liveFemaleCount liveMaleCount openingFemaleCount openingMaleCount currentSheds')
    .lean();

  const occupancyMap = new Map();

  for (const flock of activeFlocks) {
    if (Array.isArray(flock.currentSheds) && flock.currentSheds.length > 0) {
      const seenSheds = new Set();
      for (const alloc of flock.currentSheds) {
        const sId = alloc?.shed ? String(alloc.shed) : '';
        if (!sId || seenSheds.has(sId)) continue;
        seenSheds.add(sId);
        const birds = Math.max(0, Number(alloc.femaleCount || 0)) + Math.max(0, Number(alloc.maleCount || 0));
        occupancyMap.set(sId, (occupancyMap.get(sId) || 0) + birds);
      }
    } else if (flock.shed) {
      const sId = String(flock.shed);
      const birds =
        Math.max(0, Number(flock.liveFemaleCount ?? flock.openingFemaleCount ?? 0)) +
        Math.max(0, Number(flock.liveMaleCount ?? flock.openingMaleCount ?? 0));
      occupancyMap.set(sId, (occupancyMap.get(sId) || 0) + birds);
    }
  }

  return occupancyMap;
}

function serializeShedDoc(doc, occupiedBirds = 0) {
  if (!doc) return doc;
  const branchId = doc.branch?._id ? doc.branch._id.toString() : doc.branch ? doc.branch.toString() : null;
  const maxCap = Math.max(0, Number(doc.capacityBirds || 0));
  const occupied = Math.max(0, Number(occupiedBirds || 0));
  const available = Math.max(0, maxCap - occupied);
  return {
    ...doc,
    shed_id: doc._id ? doc._id.toString() : undefined,
    branch_id: branchId,
    shed_code: doc.shedCode,
    shed_name: doc.shedName,
    shed_type: doc.shedType,
    max_bird_capacity: doc.capacityBirds,
    occupiedBirds: occupied,
    occupied_birds: occupied,
    availableCapacity: available,
    available_capacity: available,
    statusLabel: STATUS_DISPLAY_LABELS[doc.status] || doc.status,
  };
}

async function resolveAndValidateBranchRef(companyId, rawBranchId, unitConfig = null) {
  const branchId = rawBranchId || unitConfig?.branch || null;
  if (!branchId) {
    throw createServiceError(
      'Branch ID (branch_id) is required and must reference a valid existing Branch.',
      'VALIDATION_ERROR',
      400
    );
  }
  const branchDoc = await validateCompanyRef(Branch, branchId, companyId, 'Branch');
  if (branchDoc.status && branchDoc.status !== 'active') {
    throw createServiceError('Selected Branch must be active.', 'BRANCH_INACTIVE', 400);
  }
  return branchDoc._id;
}

async function assertNoActiveFlockInShed(companyId, shedId) {
  const activeFlock = await BreederFlock.findOne({
    company: companyId,
    status: 'active',
    $or: [{ shed: shedId }, { 'currentSheds.shed': shedId }],
  })
    .select('flockCode flockName')
    .lean();

  if (activeFlock) {
    throw createServiceError(
      `Cannot deactivate shed because active flock "${activeFlock.flockName}" (${activeFlock.flockCode}) is currently assigned.`,
      'SHED_ACTIVE_FLOCK_ASSIGNED',
      409
    );
  }
}

/**
 * Return collection descriptors matching collectionNames without passing $in inside
 * db.listCollections(), which MongoDB Atlas rejects ("can't get regex from filter doc not a regex").
 */
async function getExistingCollections(db, collectionNames) {
  const targetNames = new Set(collectionNames);
  const cols = await db.listCollections({}, { nameOnly: true }).toArray();
  return cols.filter((colInfo) => targetNames.has(colInfo.name));
}

async function assertNoHistoricalReferencesInShed(companyId, shedId) {
  const flockRef = await BreederFlock.exists({
    company: companyId,
    $or: [{ shed: shedId }, { 'currentSheds.shed': shedId }],
  });
  if (flockRef) {
    throw createServiceError(
      'This Shed cannot be deleted because it is already linked to existing records.',
      'SHED_IN_USE',
      409
    );
  }

  const db = mongoose.connection?.db;
  if (db) {
    const companyObjId = new mongoose.Types.ObjectId(companyId);
    const shedObjId = new mongoose.Types.ObjectId(shedId);
    const operationalCollections = [
      'breeder_daily_logs',
      'breeder_shed_feed_details',
      'breeder_egg_gradings',
      'breeder_egg_collections',
      'breeder_vaccination_logs',
      'breeder_egg_dispatches',
      'breeder_flock_housings',
    ];
    const existingCols = await getExistingCollections(db, operationalCollections);
    for (const colInfo of existingCols) {
      const refDoc = await db.collection(colInfo.name).findOne(
        {
          company: { $in: [companyObjId, String(companyId)] },
          $or: [{ shed: shedObjId }, { fromShed: shedObjId }, { toShed: shedObjId }],
        },
        { projection: { _id: 1 } }
      );
      if (refDoc) {
        throw createServiceError(
          'This Shed cannot be deleted because it is already linked to existing records.',
          'SHED_IN_USE',
          409
        );
      }
    }
  }
}

export async function getNextShedCode(companyId) {
  return previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.BreederShed,
    model: BreederShed,
  });
}

export async function listSheds(companyId, filters = {}) {
  const query = { company: companyId };
  const statusParam = filters.status;
  if (statusParam) {
    query.status = normalizeShedStatusInput(statusParam);
  }
  const shedTypeParam = filters.shed_type || filters.shedType;
  if (shedTypeParam) {
    query.shedType = normalizeShedTypeInput(shedTypeParam);
  }
  const branchParam = filters.branch_id || filters.branch;
  if (branchParam) {
    if (!isValidObjectId(branchParam)) {
      throw createServiceError('Invalid Branch ID filter.', 'INVALID_ID', 400);
    }
    query.branch = branchParam;
  }
  if (filters.search) {
    const trimmed = String(filters.search).trim();
    const regex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const orClauses = [{ shedName: regex }, { shedCode: regex }];
    if (isValidObjectId(trimmed)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(trimmed) });
    }
    query.$or = orClauses;
  }

  const wantsPagination =
    filters.paginated === 'true' ||
    filters.paginated === true ||
    filters.page !== undefined ||
    filters.limit !== undefined;

  if (wantsPagination) {
    const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 10));
    const skip = (page - 1) * limit;

    const [docs, total, occupancyMap] = await Promise.all([
      BreederShed.find(query)
        .populate('branch', 'name code')
        .populate('costCentre', 'name code status')
        .sort({ shedCode: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      BreederShed.countDocuments(query),
      computeShedOccupancyMap(companyId),
    ]);

    return {
      sheds: docs.map((d) => serializeShedDoc(d, occupancyMap.get(String(d._id)) || 0)),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  const [docs, occupancyMap] = await Promise.all([
    BreederShed.find(query)
      .populate('branch', 'name code')
      .populate('costCentre', 'name code status')
      .sort({ shedCode: 1 })
      .lean(),
    computeShedOccupancyMap(companyId),
  ]);

  return docs.map((d) => serializeShedDoc(d, occupancyMap.get(String(d._id)) || 0));
}

export async function getShedById(companyId, shedId) {
  if (!isValidObjectId(shedId)) {
    throw createServiceError('Invalid shed ID.', 'INVALID_ID', 400);
  }
  const [doc, occupancyMap] = await Promise.all([
    BreederShed.findOne({ _id: shedId, company: companyId })
      .populate('branch', 'name code city state status')
      .populate('costCentre', 'name code status')
      .lean(),
    computeShedOccupancyMap(companyId),
  ]);
  if (!doc) {
    throw createServiceError('Shed not found.', 'NOT_FOUND', 404);
  }
  return serializeShedDoc(doc, occupancyMap.get(String(doc._id)) || 0);
}

export async function createShed(companyId, payload = {}, userId = null) {
  const shedName = String(payload.shed_name ?? payload.shedName ?? '').trim();
  if (!shedName) {
    throw createServiceError('Shed name (shed_name) is required.', 'VALIDATION_ERROR', 400);
  }

  const capacityBirds = parsePositiveCapacity(payload.max_bird_capacity ?? payload.capacityBirds);
  const shedType = normalizeShedTypeInput(payload.shed_type ?? payload.shedType ?? 'Deep Litter');
  const status = normalizeShedStatusInput(payload.status ?? 'active');

  const unitConfig = await BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT', company: companyId });
  const branchId = await resolveAndValidateBranchRef(
    companyId,
    payload.branch_id ?? payload.branch,
    unitConfig
  );

  let resolvedCostCentreId = null;
  if (payload.costCentre) {
    await validateCompanyRef(CostCentre, payload.costCentre, companyId, 'Cost Centre');
    resolvedCostCentreId = payload.costCentre;
  }

  const manualCode = String(payload.shed_code ?? payload.shedCode ?? '').trim().toUpperCase();
  if (manualCode) {
    const existingByCode = await BreederShed.findOne({
      company: companyId,
      shedCode: manualCode,
    })
      .select('_id')
      .lean();
    if (existingByCode) {
      throw createServiceError(`Shed code "${manualCode}" already exists.`, 'DUPLICATE_KEY', 409);
    }
  }

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          ...MASTER_CODE_CONFIG.BreederShed,
          codeValue: manualCode,
        });
      }

      if (!resolvedCostCentreId && payload.autoCreateCostCentre !== false) {
        const category = await ensureBreederCostCategory(companyId, unitConfig, userId);
        const cc = await createAutoCostCentre({
          companyId,
          branchId,
          categoryId: category._id,
          baseCode: `CC-${assignedCode}`,
          name: `Shed ${assignedCode} - ${shedName}`,
          description: `Auto-linked Cost Centre for Breeder-Shed Master ${assignedCode}`,
          userId,
        });
        resolvedCostCentreId = cc._id;
      }

      return BreederShed.create({
        company: companyId,
        branch: branchId,
        shedCode: assignedCode,
        shedName,
        shedType,
        capacityBirds,
        costCentre: resolvedCostCentreId,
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
            branchId: null,
            ...MASTER_CODE_CONFIG.BreederShed,
            model: BreederShed,
          })
  );

  await writeAudit({
    action: 'BREEDER_SHED_CREATED',
    targetType: 'BreederShed',
    targetId: created._id,
    targetName: created.shedName,
    companyId,
    userId,
    newValues: created.toObject(),
    description: `Created Breeder-Shed Master record ${created.shedCode}`,
  });

  return getShedById(companyId, created._id);
}

export async function updateShed(companyId, shedId, payload = {}, userId = null) {
  if (!isValidObjectId(shedId)) {
    throw createServiceError('Invalid shed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederShed.findOne({ _id: shedId, company: companyId });
  if (!doc) {
    throw createServiceError('Shed not found.', 'NOT_FOUND', 404);
  }

  if (payload.shed_id !== undefined && String(payload.shed_id) !== String(doc._id)) {
    throw createServiceError('Shed ID (shed_id) is immutable and cannot be modified.', 'IMMUTABLE_KEY', 400);
  }

  const oldSnapshot = doc.toObject();

  const submittedCode = payload.shed_code ?? payload.shedCode;
  if (submittedCode !== undefined) {
    assertCodeImmutable(doc.shedCode, submittedCode, 'Shed code');
  }

  const submittedName = payload.shed_name ?? payload.shedName;
  if (submittedName !== undefined) {
    const trimmed = String(submittedName || '').trim();
    if (!trimmed) throw createServiceError('Shed name (shed_name) cannot be empty.', 'VALIDATION_ERROR', 400);
    doc.shedName = trimmed;
  }

  const submittedBranch = payload.branch_id !== undefined ? payload.branch_id : payload.branch;
  if (submittedBranch !== undefined) {
    doc.branch = await resolveAndValidateBranchRef(companyId, submittedBranch, null);
  }

  if (payload.costCentre !== undefined) {
    if (payload.costCentre) {
      await validateCompanyRef(CostCentre, payload.costCentre, companyId, 'Cost Centre');
    }
    doc.costCentre = payload.costCentre || null;
  }

  const submittedType = payload.shed_type !== undefined ? payload.shed_type : payload.shedType;
  if (submittedType !== undefined) {
    doc.shedType = normalizeShedTypeInput(submittedType);
  }

  const submittedCap = payload.max_bird_capacity !== undefined ? payload.max_bird_capacity : payload.capacityBirds;
  if (submittedCap !== undefined) {
    const nextCapacity = parsePositiveCapacity(submittedCap);
    const occupancyMap = await computeShedOccupancyMap(companyId);
    const occupied = occupancyMap.get(String(doc._id)) || 0;
    if (nextCapacity < occupied) {
      throw createServiceError(
        `Maximum bird capacity (${nextCapacity}) cannot be less than currently occupied birds (${occupied}) in Shed ${doc.shedCode}.`,
        'SHED_CAPACITY_EXCEEDED',
        400
      );
    }
    doc.capacityBirds = nextCapacity;
  }

  if (payload.status !== undefined) {
    const nextStatus = normalizeShedStatusInput(payload.status);
    if (nextStatus === 'inactive' && doc.status !== 'inactive') {
      await assertNoActiveFlockInShed(companyId, shedId);
    }
    doc.status = nextStatus;
  }

  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_SHED_UPDATED',
    targetType: 'BreederShed',
    targetId: doc._id,
    targetName: doc.shedName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Updated Breeder-Shed Master record ${doc.shedCode}`,
  });

  return getShedById(companyId, doc._id);
}

export async function deactivateShed(companyId, shedId, userId = null) {
  if (!isValidObjectId(shedId)) {
    throw createServiceError('Invalid shed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederShed.findOne({ _id: shedId, company: companyId });
  if (!doc) {
    throw createServiceError('Shed not found.', 'NOT_FOUND', 404);
  }

  await assertNoActiveFlockInShed(companyId, shedId);

  if (doc.status === 'inactive') {
    return getShedById(companyId, doc._id);
  }

  const oldSnapshot = doc.toObject();
  doc.status = 'inactive';
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_SHED_DEACTIVATED',
    targetType: 'BreederShed',
    targetId: doc._id,
    targetName: doc.shedName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Safely deactivated Breeder-Shed Master record ${doc.shedCode}`,
  });

  return getShedById(companyId, doc._id);
}

export async function deleteShed(companyId, shedId, userId = null, options = {}) {
  if (!isValidObjectId(shedId)) {
    throw createServiceError('Invalid shed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederShed.findOne({ _id: shedId, company: companyId });
  if (!doc) {
    throw createServiceError('Shed not found.', 'NOT_FOUND', 404);
  }

  if (options?.scopedBranchId && doc.branch && String(doc.branch) !== String(options.scopedBranchId)) {
    throw createServiceError('Access denied. This Shed belongs to another branch.', 'FORBIDDEN', 403);
  }

  await assertNoHistoricalReferencesInShed(companyId, shedId);

  const oldSnapshot = doc.toObject();
  await BreederShed.deleteOne({ _id: shedId, company: companyId });

  await writeAudit({
    action: 'BREEDER_SHED_DELETED',
    targetType: 'BreederShed',
    targetId: doc._id,
    targetName: doc.shedName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    description: `Deleted unused Breeder-Shed Master record ${doc.shedCode}`,
  });

  return { deleted: true, _id: shedId, shed_id: String(shedId) };
}

// ==========================================
// BREEDER-FLOCK / BATCH MASTER (1:1 OperationalBatch + CostCentre)
// ==========================================

const CANONICAL_LIFECYCLE_PHASES = new Set(['Brooding', 'Growing', 'Laying']);
const LEGACY_LIFECYCLE_STAGES = new Set([
  'Chick / Brooding',
  'Pre-Lay',
  'Production / Laying',
  'Depleting',
  'Closed',
]);

function normalizeLifecycleInput(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    throw createServiceError(
      'Lifecycle phase (lifecycle_phase) is required (Brooding, Growing, or Laying).',
      'VALIDATION_ERROR',
      400
    );
  }
  const trimmed = String(raw).trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'brooding') return 'Brooding';
  if (lower === 'growing') return 'Growing';
  if (lower === 'laying' || lower === 'layering') return 'Laying';
  if (LEGACY_LIFECYCLE_STAGES.has(trimmed)) return trimmed;
  throw createServiceError(
    'Lifecycle phase must be Brooding, Growing, or Laying.',
    'VALIDATION_ERROR',
    400
  );
}

const CANONICAL_BIRD_STAGES = new Set(['Brooding', 'Growing', 'Layering']);

function normalizeBirdStageInput(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    throw createServiceError(
      'Bird stage (bird_stage) must be Brooding, Growing, or Layering.',
      'VALIDATION_ERROR',
      400
    );
  }
  const lower = String(raw).trim().toLowerCase();
  if (lower === 'brooding' || lower === 'chick / brooding') return 'Brooding';
  if (lower === 'growing') return 'Growing';
  if (
    lower === 'layering' ||
    lower === 'laying' ||
    lower === 'pre-lay' ||
    lower === 'production / laying' ||
    lower === 'depleting'
  ) {
    return 'Layering';
  }
  throw createServiceError(
    'Bird stage (bird_stage) must be Brooding, Growing, or Layering.',
    'VALIDATION_ERROR',
    400
  );
}

function birdStageToLifecycleStage(birdStage) {
  if (birdStage === 'Growing') return 'Growing';
  if (birdStage === 'Layering') return 'Laying';
  return 'Brooding';
}

function deriveBirdStageFromDoc(doc) {
  if (doc?.birdStage && CANONICAL_BIRD_STAGES.has(doc.birdStage)) {
    return doc.birdStage;
  }
  const ls = String(doc?.lifecycleStage || '').trim();
  if (ls === 'Growing') return 'Growing';
  if (ls === 'Laying' || ls === 'Pre-Lay' || ls === 'Production / Laying' || ls === 'Depleting') {
    return 'Layering';
  }
  return 'Brooding';
}

function toDateKeyLocal(rawDate) {
  if (!rawDate) return null;
  if (typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate.trim())) {
    return rawDate.trim();
  }
  const dt = new Date(rawDate);
  if (Number.isNaN(dt.getTime())) return null;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseEffectiveDateValue(rawDate, label = 'Effective date') {
  if (!rawDate) {
    const nowKey = toDateKeyLocal(new Date());
    const [y, m, d] = nowKey.split('-').map((n) => Number.parseInt(n, 10));
    return { date: new Date(y, m - 1, d, 12, 0, 0, 0), dateKey: nowKey };
  }
  const str = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map((n) => Number.parseInt(n, 10));
    const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
    if (
      Number.isNaN(dt.getTime()) ||
      dt.getFullYear() !== y ||
      dt.getMonth() !== m - 1 ||
      dt.getDate() !== d
    ) {
      throw createServiceError(`${label} is not a valid calendar date.`, 'VALIDATION_ERROR', 400);
    }
    return { date: dt, dateKey: str };
  }
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) {
    throw createServiceError(`${label} is not a valid date.`, 'VALIDATION_ERROR', 400);
  }
  const key = toDateKeyLocal(dt);
  const [y, m, d] = key.split('-').map((n) => Number.parseInt(n, 10));
  return { date: new Date(y, m - 1, d, 12, 0, 0, 0), dateKey: key };
}

function toCanonicalLifecyclePhase(stage) {
  const val = String(stage || '').trim();
  if (CANONICAL_LIFECYCLE_PHASES.has(val)) return val;
  if (val === 'Chick / Brooding') return 'Brooding';
  if (val === 'Pre-Lay' || val === 'Production / Laying' || val === 'Depleting') return 'Laying';
  if (val === 'Closed') return 'Closed';
  return 'Brooding';
}

function normalizeBatchStatusInput(raw) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return 'active';
  }
  const lower = String(raw).trim().toLowerCase();
  if (lower === 'active') return 'active';
  if (lower === 'closed') return 'closed';
  throw createServiceError('Batch status (batch_status) must be Active or Closed.', 'VALIDATION_ERROR', 400);
}

function toCanonicalBatchStatus(status) {
  const lower = String(status || '').trim().toLowerCase();
  if (lower === 'closed') return 'Closed';
  if (lower === 'inactive') return 'Inactive';
  return 'Active';
}

function parseNonNegativeBirdCount(raw, label) {
  if (raw === undefined || raw === null || raw === '') {
    throw createServiceError(`${label} is required and must be a non-negative whole number.`, 'VALIDATION_ERROR', 400);
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || !Number.isInteger(num)) {
    throw createServiceError(`${label} must be a non-negative whole number.`, 'VALIDATION_ERROR', 400);
  }
  return num;
}

function parseValidDate(raw, label) {
  if (!raw) {
    throw createServiceError(`${label} is required.`, 'VALIDATION_ERROR', 400);
  }
  const key = extractCalendarDateKey(raw);
  if (key && typeof raw === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
    const [y, m, d] = key.split('-').map((n) => Number.parseInt(n, 10));
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }
  const dt = new Date(raw);
  if (Number.isNaN(dt.getTime())) {
    throw createServiceError(`${label} is not a valid date.`, 'VALIDATION_ERROR', 400);
  }
  return dt;
}

export function computeFlockAgeFromHousingDate(housingDateRaw, asOfDate = new Date()) {
  const age = computeFlockAgeFromCalendarDates(housingDateRaw, asOfDate);
  if (!age) return null;
  return {
    totalDays: age.totalDays,
    weeks: age.weeks,
    days: age.days,
    curveAgeWeek: age.curveAgeWeek,
    label: age.label,
    fullLabel: age.fullLabel,
    reference: age.reference,
  };
}

function serializeFlockDoc(doc) {
  if (!doc) return doc;
  const primaryShed = doc.shed || doc.currentSheds?.[0]?.shed || null;
  const shedId = primaryShed?._id
    ? primaryShed._id.toString()
    : primaryShed
      ? primaryShed.toString()
      : null;
  const breedId = doc.breed?._id
    ? doc.breed._id.toString()
    : doc.breed
      ? doc.breed.toString()
      : null;
  const batchStatus = toCanonicalBatchStatus(doc.status);
  const birdStage = deriveBirdStageFromDoc(doc);
  const stageHistory =
    Array.isArray(doc.stageHistory) && doc.stageHistory.length > 0
      ? doc.stageHistory
      : [
          {
            stage: birdStage,
            previousStage: null,
            effectiveDate: doc.placementDate || doc.createdAt || null,
            effectiveDateKey: toDateKeyLocal(doc.placementDate || doc.createdAt) || '',
            remarks: 'Initial housing stage',
          },
        ];

  return {
    ...doc,
    shed: primaryShed,
    flock_batch_id: doc.flockCode,
    shed_id: shedId,
    breed_master_id: breedId,
    housing_date: doc.placementDate,
    opening_female_count: doc.openingFemaleCount ?? 0,
    opening_male_count: doc.openingMaleCount ?? 0,
    lifecycle_phase: toCanonicalLifecyclePhase(doc.lifecycleStage),
    birdStage,
    bird_stage: birdStage,
    stageHistory,
    batch_status: batchStatus,
    age: computeFlockAgeFromHousingDate(doc.placementDate),
    cost_centre_ref: doc.costCentre || null,
    operational_batch_ref: doc.operationalBatch || null,
  };
}

async function resolveAndValidateFlockShed({ companyId, shedId, totalOpeningBirds, unitConfig }) {
  if (!shedId) {
    throw createServiceError(
      'Shed (shed_id) is required and must reference a valid active Breeder-Shed Master record.',
      'VALIDATION_ERROR',
      400
    );
  }
  if (!isValidObjectId(shedId)) {
    throw createServiceError('Invalid Shed Master ID (shed_id).', 'INVALID_REFERENCE', 400);
  }

  const shedDoc = await BreederShed.findOne({ _id: shedId, company: companyId }).select(
    '_id branch shedCode shedName shedType capacityBirds status'
  );
  if (!shedDoc) {
    throw createServiceError(
      'Selected Breeder-Shed Master record does not belong to the selected company or was not found.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (shedDoc.status === 'inactive') {
    throw createServiceError(
      `Shed "${shedDoc.shedName}" (${shedDoc.shedCode}) is inactive and cannot be assigned to a flock.`,
      'SHED_INACTIVE',
      400
    );
  }

  if (shedDoc.branch) {
    const branchDoc = await validateCompanyRef(Branch, shedDoc.branch, companyId, 'Branch');
    if (branchDoc.status && branchDoc.status !== 'active') {
      throw createServiceError('Selected shed belongs to an inactive branch.', 'BRANCH_INACTIVE', 400);
    }
    if (unitConfig?.branch && String(shedDoc.branch) !== String(unitConfig.branch)) {
      throw createServiceError(
        'Selected shed belongs to a branch outside the configured Jamani Breeder Unit.',
        'SHED_UNIT_BRANCH_MISMATCH',
        400
      );
    }
  } else if (unitConfig?.branch) {
    throw createServiceError(
      'Selected shed is not linked to the Jamani Breeder Unit branch.',
      'SHED_UNIT_BRANCH_MISMATCH',
      400
    );
  }

  const occupancyMap = await computeShedOccupancyMap(companyId);
  const occupied = occupancyMap.get(String(shedDoc._id)) || 0;
  const available = Math.max(0, Number(shedDoc.capacityBirds || 0) - occupied);
  if (totalOpeningBirds > available) {
    throw createServiceError(
      `Allocated birds (${totalOpeningBirds}) exceed available capacity (${available}) of Shed ${shedDoc.shedCode} (Maximum: ${shedDoc.capacityBirds}, Occupied: ${occupied}).`,
      'SHED_CAPACITY_EXCEEDED',
      400
    );
  }

  return shedDoc;
}

async function normalizeShedAllocations(companyId, currentSheds = [], { excludeFlockId = null, skipOccupiedCheck = false } = {}) {
  if (!Array.isArray(currentSheds)) return [];
  const occupancyMap = skipOccupiedCheck ? new Map() : await computeShedOccupancyMap(companyId, { excludeFlockId });
  const normalized = [];
  const seenSheds = new Set();

  for (const row of currentSheds) {
    const shedId = row?.shed?._id || row?.shed;
    if (!shedId) continue;
    if (!isValidObjectId(shedId)) {
      throw createServiceError('Invalid shed ID in currentSheds allocation.', 'INVALID_REFERENCE', 400);
    }
    if (seenSheds.has(String(shedId))) {
      throw createServiceError('Duplicate shed entry in flock shed allocations.', 'DUPLICATE_SHED_ALLOCATION', 400);
    }
    seenSheds.add(String(shedId));

    const shedDoc = await BreederShed.findOne({ _id: shedId, company: companyId }).select(
      '_id branch shedCode shedName capacityBirds status'
    );
    if (!shedDoc) {
      throw createServiceError('Assigned shed does not belong to this company or was not found.', 'INVALID_REFERENCE', 400);
    }
    if (shedDoc.status === 'inactive') {
      throw createServiceError(`Shed ${shedDoc.shedCode} is inactive and cannot receive flocks.`, 'SHED_INACTIVE', 400);
    }

    const maleCount = Math.max(0, Number(row.maleCount || 0));
    const femaleCount = Math.max(0, Number(row.femaleCount || 0));
    const occupied = occupancyMap.get(String(shedDoc._id)) || 0;
    const available = Math.max(0, Number(shedDoc.capacityBirds || 0) - occupied);
    if (maleCount + femaleCount > available) {
      throw createServiceError(
        `Allocated birds (${maleCount + femaleCount}) exceed available capacity (${available}) of Shed ${shedDoc.shedCode} (Maximum: ${shedDoc.capacityBirds}, Occupied: ${occupied}).`,
        'SHED_CAPACITY_EXCEEDED',
        400
      );
    }

    normalized.push({ shed: shedDoc._id, maleCount, femaleCount });
  }

  return normalized;
}

async function assertNoHistoricalOperationalRecordsInFlock(companyId, flockDoc) {
  const db = mongoose.connection?.db;
  if (db) {
    const companyObjId = new mongoose.Types.ObjectId(companyId);
    const flockObjId = new mongoose.Types.ObjectId(flockDoc._id);
    const operationalCollections = [
      'breeder_daily_logs',
      'breeder_shed_feed_details',
      'breeder_egg_gradings',
      'breeder_egg_collections',
      'breeder_vaccination_logs',
      'breeder_egg_dispatches',
      'breeder_flock_housings',
    ];
    const existingCols = await getExistingCollections(db, operationalCollections);
    for (const colInfo of existingCols) {
      const refDoc = await db.collection(colInfo.name).findOne(
        {
          company: { $in: [companyObjId, String(companyId)] },
          flock: flockObjId,
        },
        { projection: { _id: 1 } }
      );
      if (refDoc) {
        throw createServiceError(
          `Cannot delete flock linked to operational records in ${colInfo.name}. Use Close Flock instead.`,
          'FLOCK_IN_USE',
          409
        );
      }
    }

    if (flockDoc.costCentre) {
      const voucherCol = await db.listCollections({ name: 'vouchers' }).toArray();
      if (voucherCol.length > 0) {
        const voucherRef = await db.collection('vouchers').findOne(
          {
            company: { $in: [companyObjId, String(companyId)] },
            'entries.costCentreAllocations.costCentre': new mongoose.Types.ObjectId(flockDoc.costCentre),
          },
          { projection: { _id: 1 } }
        );
        if (voucherRef) {
          throw createServiceError(
            'Cannot delete flock linked to posted accounting vouchers. Use Close Flock instead.',
            'FLOCK_IN_USE',
            409
          );
        }
      }
    }
  }
}

function populateFlockQuery(query) {
  return query
    .populate('branch', 'name code status')
    .populate({
      path: 'shed',
      select: 'shedCode shedName shedType capacityBirds status branch',
      populate: { path: 'branch', select: 'name code' },
    })
    .populate('breed', 'breedCode breedName speciesCategory layStartWeek peakLayWeek depletionWeek status')
    .populate('costCentre', 'name code status category')
    .populate('operationalBatch', 'code name batchType status startDate expectedEndDate openingQuantity')
    .populate('currentSheds.shed', 'shedCode shedName shedType capacityBirds status branch');
}

export async function getNextFlockCode(companyId) {
  return previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.BreederFlock,
    model: BreederFlock,
  });
}

export async function listFlocks(companyId, filters = {}) {
  const query = { company: companyId };
  const statusFilter = filters.batch_status !== undefined ? filters.batch_status : filters.status;
  if (statusFilter) {
    const lower = String(statusFilter).trim().toLowerCase();
    query.status = lower === 'inactive' ? 'inactive' : normalizeBatchStatusInput(statusFilter);
  }

  const phaseFilter = filters.lifecycle_phase !== undefined ? filters.lifecycle_phase : filters.lifecycleStage;
  if (phaseFilter) {
    const normalized = normalizeLifecycleInput(phaseFilter);
    if (normalized === 'Brooding') {
      query.lifecycleStage = { $in: ['Brooding', 'Chick / Brooding'] };
    } else if (normalized === 'Growing') {
      query.lifecycleStage = 'Growing';
    } else if (normalized === 'Laying') {
      query.lifecycleStage = { $in: ['Laying', 'Pre-Lay', 'Production / Laying'] };
    } else {
      query.lifecycleStage = normalized;
    }
  }

  const stageFilter = filters.bird_stage !== undefined ? filters.bird_stage : filters.birdStage;
  if (stageFilter) {
    const normStage = normalizeBirdStageInput(stageFilter);
    query.birdStage = normStage;
  }

  const breedFilter = filters.breed_master_id || filters.breed;
  if (breedFilter && isValidObjectId(breedFilter)) {
    query.breed = breedFilter;
  }

  const shedFilter = filters.shed_id || filters.shed;
  if (shedFilter && isValidObjectId(shedFilter)) {
    query.$and = query.$and || [];
    query.$and.push({ $or: [{ shed: shedFilter }, { 'currentSheds.shed': shedFilter }] });
  }

  const branchParam = filters.branchId || filters.branch_id || filters.branch;
  if (branchParam && isValidObjectId(branchParam)) {
    query.branch = branchParam;
  }

  if (filters.search && String(filters.search).trim()) {
    const regex = new RegExp(String(filters.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const [matchingSheds, matchingBreeds] = await Promise.all([
      BreederShed.find({
        company: companyId,
        $or: [{ shedCode: regex }, { shedName: regex }],
      })
        .select('_id')
        .lean(),
      BreederBreed.find({
        company: companyId,
        $or: [{ breedCode: regex }, { breedName: regex }],
      })
        .select('_id')
        .lean(),
    ]);
    const shedIds = matchingSheds.map((s) => s._id);
    const breedIds = matchingBreeds.map((b) => b._id);

    const searchOr = [{ flockName: regex }, { flockCode: regex }];
    if (shedIds.length > 0) {
      searchOr.push({ shed: { $in: shedIds } }, { 'currentSheds.shed': { $in: shedIds } });
    }
    if (breedIds.length > 0) {
      searchOr.push({ breed: { $in: breedIds } });
    }
    query.$and = query.$and || [];
    query.$and.push({ $or: searchOr });
  }

  const wantsPaginated =
    filters.paginated === true ||
    filters.paginated === 'true' ||
    filters.page !== undefined ||
    filters.limit !== undefined;

  if (!wantsPaginated) {
    const docs = await populateFlockQuery(
      BreederFlock.find(query).sort({ placementDate: -1, flockCode: -1 })
    ).lean();
    return docs.map(serializeFlockDoc);
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 10));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    populateFlockQuery(
      BreederFlock.find(query).sort({ placementDate: -1, flockCode: -1 }).skip(skip).limit(limit)
    ).lean(),
    BreederFlock.countDocuments(query),
  ]);

  return {
    flocks: docs.map(serializeFlockDoc),
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getFlockById(companyId, flockId) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await populateFlockQuery(BreederFlock.findOne({ _id: flockId, company: companyId })).lean();
  if (!doc) {
    throw createServiceError('Breeder-Flock / Batch Master record not found.', 'NOT_FOUND', 404);
  }
  return serializeFlockDoc(doc);
}

export async function createFlock(companyId, payload = {}, userId = null) {
  const breedInput = payload.breed_master_id !== undefined ? payload.breed_master_id : payload.breed;
  if (!breedInput) {
    throw createServiceError('Breed Master (breed_master_id) is required.', 'VALIDATION_ERROR', 400);
  }
  const breedDoc = await validateCompanyRef(BreederBreed, breedInput, companyId, 'Breed');
  if (breedDoc.status && breedDoc.status !== 'active') {
    throw createServiceError('Selected Breed Master record must be active.', 'BREED_INACTIVE', 400);
  }

  const housingDateInput = payload.housing_date !== undefined ? payload.housing_date : payload.placementDate;
  const housingDate = parseValidDate(housingDateInput, 'Housing date (housing_date)');

  const rawFemaleCount =
    payload.opening_female_count !== undefined ? payload.opening_female_count : payload.openingFemaleCount;
  const rawMaleCount =
    payload.opening_male_count !== undefined ? payload.opening_male_count : payload.openingMaleCount;

  const openingFemaleCount = parseNonNegativeBirdCount(rawFemaleCount, 'Opening Female Count');
  const openingMaleCount = parseNonNegativeBirdCount(rawMaleCount, 'Opening Male Count');

  const liveMaleCount =
    payload.liveMaleCount !== undefined ? Math.max(0, Number(payload.liveMaleCount)) : openingMaleCount;
  const liveFemaleCount =
    payload.liveFemaleCount !== undefined ? Math.max(0, Number(payload.liveFemaleCount)) : openingFemaleCount;

  const rawBirdStageInput =
    payload.bird_stage !== undefined ? payload.bird_stage : payload.birdStage;
  const resolvedLifecycleInput =
    payload.lifecycle_phase !== undefined ? payload.lifecycle_phase : payload.lifecycleStage;

  let birdStage;
  let lifecycleStage;
  if (rawBirdStageInput !== undefined) {
    birdStage = normalizeBirdStageInput(rawBirdStageInput);
    lifecycleStage =
      resolvedLifecycleInput !== undefined
        ? normalizeLifecycleInput(resolvedLifecycleInput)
        : birdStageToLifecycleStage(birdStage);
  } else {
    lifecycleStage =
      resolvedLifecycleInput !== undefined
        ? normalizeLifecycleInput(resolvedLifecycleInput)
        : 'Brooding';
    birdStage = deriveBirdStageFromDoc({ lifecycleStage });
  }

  const rawStatus = payload.batch_status !== undefined ? payload.batch_status : payload.status;
  const status = normalizeBatchStatusInput(rawStatus);

  const unitConfig = await BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT', company: companyId });

  const requestedShedId =
    payload.shed_id !== undefined
      ? payload.shed_id
      : payload.shed !== undefined
        ? payload.shed
        : Array.isArray(payload.currentSheds) && payload.currentSheds[0]?.shed
          ? payload.currentSheds[0].shed
          : null;

  const allocCheckTotal =
    status === 'active'
      ? Math.max(0, liveFemaleCount) + Math.max(0, liveMaleCount)
      : 0;

  const shedDoc = await resolveAndValidateFlockShed({
    companyId,
    shedId: requestedShedId,
    totalOpeningBirds:
      Array.isArray(payload.currentSheds) && payload.currentSheds.length > 0 ? 0 : allocCheckTotal,
    unitConfig,
  });

  let normalizedSheds;
  if (Array.isArray(payload.currentSheds) && payload.currentSheds.length > 0) {
    normalizedSheds = await normalizeShedAllocations(companyId, payload.currentSheds, {
      skipOccupiedCheck: status !== 'active',
    });
  } else {
    normalizedSheds = [{ shed: shedDoc._id, maleCount: liveMaleCount, femaleCount: liveFemaleCount }];
  }

  const branchId = payload.branch || shedDoc.branch || unitConfig?.branch || null;
  if (branchId) {
    await validateCompanyRef(Branch, branchId, companyId, 'Branch');
  }

  let resolvedCostCentreId = null;
  if (payload.costCentre) {
    await validateCompanyRef(CostCentre, payload.costCentre, companyId, 'Cost Centre');
    resolvedCostCentreId = payload.costCentre;
  }

  const submittedCode =
    payload.flock_batch_id !== undefined
      ? payload.flock_batch_id
      : payload.flockCode !== undefined
        ? payload.flockCode
        : '';
  const manualCode = String(submittedCode || '').trim().toUpperCase();
  if (manualCode) {
    const existingByCode = await BreederFlock.findOne({
      company: companyId,
      flockCode: manualCode,
    })
      .select('_id')
      .lean();
    if (existingByCode) {
      throw createServiceError(`Flock Batch ID "${manualCode}" already exists.`, 'DUPLICATE_KEY', 409);
    }
  }

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          ...MASTER_CODE_CONFIG.BreederFlock,
          codeValue: manualCode,
        });
      }

      const derivedName = String(payload.flockName || '').trim() || `${breedDoc.breedName || breedDoc.name || 'Breeder'} - ${assignedCode}`;

      if (!resolvedCostCentreId && payload.autoCreateCostCentre !== false) {
        const category = await ensureBreederCostCategory(companyId, unitConfig, userId);
        const cc = await createAutoCostCentre({
          companyId,
          branchId,
          categoryId: category._id,
          baseCode: `CC-${assignedCode}`,
          name: `Flock ${assignedCode} - ${derivedName}`,
          description: `Auto-linked Cost Centre for Breeder Flock ${assignedCode} (${breedDoc.name || ''})`,
          userId,
        });
        resolvedCostCentreId = cc._id;
      }

      const operationalBatch = await createOperationalBatch(
        companyId,
        {
          name: `${assignedCode} - ${derivedName}`,
          batchType: 'Breeder Flock',
          branch: branchId,
          costCentre: resolvedCostCentreId,
          warehouse: unitConfig?.warehouses?.finishedFeed || null,
          startDate: housingDate,
          openingQuantity: openingMaleCount + openingFemaleCount,
          status: status === 'closed' ? 'closed' : 'active',
          remarks: `Linked to Breeder-Flock / Batch Master ${assignedCode}`,
        },
        userId
      );

      try {
        return await BreederFlock.create({
          company: companyId,
          branch: branchId,
          flockCode: assignedCode,
          flockName: derivedName,
          operationalBatch: operationalBatch._id,
          shed: shedDoc._id,
          breed: breedDoc._id,
          costCentre: resolvedCostCentreId,
          hatchDate: payload.hatchDate ? new Date(payload.hatchDate) : null,
          placementDate: housingDate,
          openingMaleCount,
          openingFemaleCount,
          liveMaleCount,
          liveFemaleCount,
          currentSheds: normalizedSheds,
          lifecycleStage,
          birdStage,
          stageHistory: [
            {
              stage: birdStage,
              previousStage: null,
              effectiveDate: housingDate,
              effectiveDateKey: toDateKeyLocal(housingDate) || toDateKeyLocal(new Date()),
              remarks: 'Initial housing stage',
              recordedBy: userId || null,
              recordedAt: new Date(),
            },
          ],
          remarks: String(payload.remarks || '').trim(),
          status,
          createdBy: userId || null,
          updatedBy: userId || null,
        });
      } catch (err) {
        await OperationalBatch.deleteOne({ _id: operationalBatch._id, company: companyId });
        throw err;
      }
    },
    manualCode
      ? async () => ({ code: manualCode })
      : async () =>
          allocateNextCode({
            companyId,
            branchId: null,
            ...MASTER_CODE_CONFIG.BreederFlock,
            model: BreederFlock,
          })
  );

  await writeAudit({
    action: 'BREEDER_FLOCK_CREATED',
    targetType: 'BreederFlock',
    targetId: created._id,
    targetName: created.flockCode,
    companyId,
    userId,
    newValues: created.toObject(),
    description: `Created Breeder-Flock / Batch Master ${created.flockCode} linked to OperationalBatch and CostCentre`,
  });

  return getFlockById(companyId, created._id);
}

export async function updateFlock(companyId, flockId, payload = {}, userId = null) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederFlock.findOne({ _id: flockId, company: companyId });
  if (!doc) {
    throw createServiceError('Breeder-Flock / Batch Master record not found.', 'NOT_FOUND', 404);
  }
  if (doc.status === 'closed') {
    throw createServiceError(
      'Closed flocks cannot be edited in order to preserve operational and costing history.',
      'FLOCK_CLOSED',
      409
    );
  }

  const oldSnapshot = doc.toObject();

  const submittedCode =
    payload.flock_batch_id !== undefined ? payload.flock_batch_id : payload.flockCode;
  if (submittedCode !== undefined) {
    assertCodeImmutable(doc.flockCode, submittedCode, 'Flock Batch ID');
  }

  const submittedBreed = payload.breed_master_id !== undefined ? payload.breed_master_id : payload.breed;
  if (submittedBreed !== undefined && String(submittedBreed) !== String(doc.breed)) {
    throw createServiceError(
      'Breed Master reference is preserved after flock creation and cannot be changed during Edit.',
      'IMMUTABLE_REFERENCE',
      400
    );
  }

  const existingShedId = doc.shed ? String(doc.shed) : doc.currentSheds?.[0]?.shed ? String(doc.currentSheds[0].shed) : null;
  const submittedShed = payload.shed_id !== undefined ? payload.shed_id : payload.shed;
  if (submittedShed !== undefined && existingShedId && String(submittedShed) !== existingShedId) {
    throw createServiceError(
      'Shed reference is preserved during Edit. Dedicated Shed Transfer rules require team approval.',
      'SHED_TRANSFER_LOCKED',
      400
    );
  }

  if (payload.flockName !== undefined) {
    const trimmed = String(payload.flockName || '').trim();
    if (!trimmed) throw createServiceError('Flock name cannot be empty.', 'VALIDATION_ERROR', 400);
    doc.flockName = trimmed;
  }
  if (payload.branch !== undefined) {
    await validateCompanyRef(Branch, payload.branch, companyId, 'Branch');
    doc.branch = payload.branch || null;
  }
  if (payload.costCentre !== undefined) {
    await validateCompanyRef(CostCentre, payload.costCentre, companyId, 'Cost Centre');
    doc.costCentre = payload.costCentre || null;
  }
  if (payload.hatchDate !== undefined) {
    doc.hatchDate = payload.hatchDate ? new Date(payload.hatchDate) : null;
  }

  const housingDateInput = payload.housing_date !== undefined ? payload.housing_date : payload.placementDate;
  if (housingDateInput !== undefined) {
    doc.placementDate = parseValidDate(housingDateInput, 'Housing date (housing_date)');
  }

  const rawFemaleCount =
    payload.opening_female_count !== undefined ? payload.opening_female_count : payload.openingFemaleCount;
  const rawMaleCount =
    payload.opening_male_count !== undefined ? payload.opening_male_count : payload.openingMaleCount;

  const prevOpeningFemale = Number(doc.openingFemaleCount || 0);
  const prevOpeningMale = Number(doc.openingMaleCount || 0);

  if (rawFemaleCount !== undefined) {
    doc.openingFemaleCount = parseNonNegativeBirdCount(rawFemaleCount, 'Opening Female Count');
  }
  if (rawMaleCount !== undefined) {
    doc.openingMaleCount = parseNonNegativeBirdCount(rawMaleCount, 'Opening Male Count');
  }

  if (payload.liveMaleCount !== undefined) {
    doc.liveMaleCount = Math.max(0, Number(payload.liveMaleCount));
  } else if (rawMaleCount !== undefined) {
    doc.liveMaleCount = Math.max(0, Number(doc.liveMaleCount ?? prevOpeningMale) + (doc.openingMaleCount - prevOpeningMale));
  }

  if (payload.liveFemaleCount !== undefined) {
    doc.liveFemaleCount = Math.max(0, Number(payload.liveFemaleCount));
  } else if (rawFemaleCount !== undefined) {
    doc.liveFemaleCount = Math.max(0, Number(doc.liveFemaleCount ?? prevOpeningFemale) + (doc.openingFemaleCount - prevOpeningFemale));
  }

  if (payload.currentSheds !== undefined) {
    doc.currentSheds = await normalizeShedAllocations(companyId, payload.currentSheds, {
      excludeFlockId: doc._id,
      skipOccupiedCheck: doc.status !== 'active',
    });
    if (!doc.shed && doc.currentSheds[0]?.shed) {
      doc.shed = doc.currentSheds[0].shed;
    }
  } else if (doc.shed && (rawFemaleCount !== undefined || rawMaleCount !== undefined) && doc.currentSheds.length === 1) {
    if (rawFemaleCount !== undefined) {
      doc.currentSheds[0].femaleCount = Math.max(
        0,
        Number(doc.currentSheds[0].femaleCount ?? prevOpeningFemale) + (doc.openingFemaleCount - prevOpeningFemale)
      );
    }
    if (rawMaleCount !== undefined) {
      doc.currentSheds[0].maleCount = Math.max(
        0,
        Number(doc.currentSheds[0].maleCount ?? prevOpeningMale) + (doc.openingMaleCount - prevOpeningMale)
      );
    }
  }

  const effectiveShedId = existingShedId || submittedShed;
  if (doc.status === 'active' && (rawFemaleCount !== undefined || rawMaleCount !== undefined || payload.liveFemaleCount !== undefined || payload.liveMaleCount !== undefined) && effectiveShedId && payload.currentSheds === undefined) {
    const [shedDoc, occupancyMap] = await Promise.all([
      BreederShed.findOne({ _id: effectiveShedId, company: companyId }).select('_id shedCode capacityBirds'),
      computeShedOccupancyMap(companyId, { excludeFlockId: doc._id }),
    ]);
    if (shedDoc) {
      const occupiedOthers = occupancyMap.get(String(shedDoc._id)) || 0;
      const available = Math.max(0, Number(shedDoc.capacityBirds || 0) - occupiedOthers);
      const alloc = doc.currentSheds?.find((s) => String(s.shed) === String(shedDoc._id));
      const newInShed = alloc
        ? Number(alloc.femaleCount || 0) + Number(alloc.maleCount || 0)
        : Number(doc.liveFemaleCount || 0) + Number(doc.liveMaleCount || 0);
      if (newInShed > available) {
        throw createServiceError(
          `Allocated birds (${newInShed}) exceed available capacity (${available}) of Shed ${shedDoc.shedCode} (Maximum: ${shedDoc.capacityBirds}, Occupied by other flocks: ${occupiedOthers}).`,
          'SHED_CAPACITY_EXCEEDED',
          400
        );
      }
    }
  }

  const currentBirdStage = deriveBirdStageFromDoc(doc);
  if (!Array.isArray(doc.stageHistory) || doc.stageHistory.length === 0) {
    doc.stageHistory = [
      {
        stage: currentBirdStage,
        previousStage: null,
        effectiveDate: doc.placementDate || doc.createdAt || new Date(),
        effectiveDateKey: toDateKeyLocal(doc.placementDate || doc.createdAt || new Date()),
        remarks: 'Initial housing stage',
        recordedBy: doc.createdBy || null,
        recordedAt: doc.createdAt || new Date(),
      },
    ];
  }

  const rawBirdStage = payload.bird_stage !== undefined ? payload.bird_stage : payload.birdStage;
  const rawLifecycle = payload.lifecycle_phase !== undefined ? payload.lifecycle_phase : payload.lifecycleStage;

  let nextBirdStage = currentBirdStage;
  if (rawBirdStage !== undefined) {
    nextBirdStage = normalizeBirdStageInput(rawBirdStage);
    doc.birdStage = nextBirdStage;
    doc.lifecycleStage =
      rawLifecycle !== undefined ? normalizeLifecycleInput(rawLifecycle) : birdStageToLifecycleStage(nextBirdStage);
  } else if (rawLifecycle !== undefined) {
    doc.lifecycleStage = normalizeLifecycleInput(rawLifecycle);
    nextBirdStage = normalizeBirdStageInput(doc.lifecycleStage);
    doc.birdStage = nextBirdStage;
  }

  if (nextBirdStage !== currentBirdStage) {
    const eff = parseEffectiveDateValue(
      payload.effectiveDate ?? payload.stageEffectiveDate,
      'Stage transition effective date'
    );
    const housingKey = toDateKeyLocal(doc.placementDate);
    if (housingKey && eff.dateKey < housingKey) {
      throw createServiceError(
        `Stage transition effective date (${eff.dateKey}) cannot precede housing date (${housingKey}).`,
        'VALIDATION_ERROR',
        400
      );
    }
    const lastKey = doc.stageHistory[doc.stageHistory.length - 1]?.effectiveDateKey;
    if (lastKey && eff.dateKey < lastKey) {
      throw createServiceError(
        `Stage transition effective date (${eff.dateKey}) cannot be earlier than the previous stage effective date (${lastKey}).`,
        'VALIDATION_ERROR',
        400
      );
    }
    doc.stageHistory.push({
      stage: nextBirdStage,
      previousStage: currentBirdStage,
      effectiveDate: eff.date,
      effectiveDateKey: eff.dateKey,
      remarks: String(payload.stageRemarks || 'Stage updated').trim(),
      recordedBy: userId || null,
      recordedAt: new Date(),
    });
  }

  if (payload.remarks !== undefined) doc.remarks = String(payload.remarks || '').trim();

  const rawStatus = payload.batch_status !== undefined ? payload.batch_status : payload.status;
  if (rawStatus !== undefined) {
    const nextStatus = normalizeBatchStatusInput(rawStatus);
    doc.status = nextStatus;
    if (nextStatus === 'closed' && !doc.closureDate) {
      doc.closureDate = new Date();
    }
  }

  doc.updatedBy = userId || null;
  await doc.save();

  if (doc.operationalBatch) {
    await OperationalBatch.updateOne(
      { _id: doc.operationalBatch, company: companyId },
      {
        $set: {
          name: `${doc.flockCode} - ${doc.flockName}`,
          branch: doc.branch || null,
          costCentre: doc.costCentre || null,
          startDate: doc.placementDate,
          openingQuantity: (doc.openingFemaleCount || 0) + (doc.openingMaleCount || 0),
          status: doc.status === 'closed' ? 'closed' : doc.status === 'inactive' ? 'inactive' : 'active',
          updatedBy: userId || null,
        },
      }
    );
  }

  await writeAudit({
    action: 'BREEDER_FLOCK_UPDATED',
    targetType: 'BreederFlock',
    targetId: doc._id,
    targetName: doc.flockCode,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Updated Breeder-Flock / Batch Master ${doc.flockCode}`,
  });

  return getFlockById(companyId, doc._id);
}

export async function transitionFlockStage(companyId, flockId, payload = {}, userId = null) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederFlock.findOne({ _id: flockId, company: companyId });
  if (!doc) {
    throw createServiceError('Breeder-Flock / Batch Master record not found.', 'NOT_FOUND', 404);
  }
  if (doc.status === 'closed') {
    throw createServiceError(
      'Closed flocks cannot transition bird stages.',
      'FLOCK_CLOSED',
      409
    );
  }

  const nextStage = normalizeBirdStageInput(
    payload.bird_stage !== undefined ? payload.bird_stage : payload.birdStage
  );
  const currentStage = deriveBirdStageFromDoc(doc);

  if (nextStage === currentStage) {
    throw createServiceError(
      `Flock ${doc.flockCode} is already in ${currentStage} stage.`,
      'STAGE_UNCHANGED',
      400
    );
  }

  const eff = parseEffectiveDateValue(
    payload.effectiveDate ?? payload.effective_date,
    'Effective date'
  );
  const housingKey = toDateKeyLocal(doc.placementDate);
  if (housingKey && eff.dateKey < housingKey) {
    throw createServiceError(
      `Stage transition effective date (${eff.dateKey}) cannot precede housing date (${housingKey}).`,
      'VALIDATION_ERROR',
      400
    );
  }

  if (!Array.isArray(doc.stageHistory) || doc.stageHistory.length === 0) {
    doc.stageHistory = [
      {
        stage: currentStage,
        previousStage: null,
        effectiveDate: doc.placementDate || doc.createdAt || new Date(),
        effectiveDateKey: housingKey || eff.dateKey,
        remarks: 'Initial housing stage',
        recordedBy: doc.createdBy || null,
        recordedAt: doc.createdAt || new Date(),
      },
    ];
  }

  const lastEntry = doc.stageHistory[doc.stageHistory.length - 1];
  if (lastEntry?.effectiveDateKey && eff.dateKey < lastEntry.effectiveDateKey) {
    throw createServiceError(
      `Effective date (${eff.dateKey}) cannot be earlier than the last stage transition date (${lastEntry.effectiveDateKey}).`,
      'VALIDATION_ERROR',
      400
    );
  }

  const oldSnapshot = doc.toObject();
  doc.birdStage = nextStage;
  doc.lifecycleStage = birdStageToLifecycleStage(nextStage);
  doc.stageHistory.push({
    stage: nextStage,
    previousStage: currentStage,
    effectiveDate: eff.date,
    effectiveDateKey: eff.dateKey,
    remarks: String(payload.remarks || '').trim(),
    recordedBy: userId || null,
    recordedAt: new Date(),
  });
  doc.updatedBy = userId || null;
  await doc.save();

  await writeAudit({
    action: 'BREEDER_FLOCK_STAGE_TRANSITIONED',
    targetType: 'BreederFlock',
    targetId: doc._id,
    targetName: doc.flockCode,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Transitioned Flock ${doc.flockCode} bird stage from ${currentStage} to ${nextStage} effective ${eff.dateKey}`,
  });

  return getFlockById(companyId, doc._id);
}

export async function closeFlock(companyId, flockId, payload = {}, userId = null) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederFlock.findOne({ _id: flockId, company: companyId });
  if (!doc) {
    throw createServiceError('Breeder-Flock / Batch Master record not found.', 'NOT_FOUND', 404);
  }
  if (doc.status === 'closed') {
    throw createServiceError('Breeder flock is already closed.', 'ALREADY_CLOSED', 409);
  }

  const oldSnapshot = doc.toObject();
  const closureDate = payload.closureDate ? new Date(payload.closureDate) : new Date();

  doc.lifecycleStage = 'Closed';
  doc.status = 'closed';
  doc.closureDate = closureDate;
  if (payload.remarks !== undefined) {
    doc.remarks = String(payload.remarks || '').trim();
  }
  doc.updatedBy = userId || null;
  await doc.save();

  if (doc.operationalBatch) {
    await OperationalBatch.updateOne(
      { _id: doc.operationalBatch, company: companyId },
      {
        $set: {
          status: 'closed',
          expectedEndDate: closureDate,
          updatedBy: userId || null,
        },
      }
    );
  }

  await writeAudit({
    action: 'BREEDER_FLOCK_CLOSED',
    targetType: 'BreederFlock',
    targetId: doc._id,
    targetName: doc.flockCode,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Safely closed Breeder-Flock / Batch Master ${doc.flockCode}`,
  });

  return getFlockById(companyId, doc._id);
}

export async function deleteFlock(companyId, flockId, userId = null, options = {}) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederFlock.findOne({ _id: flockId, company: companyId });
  if (!doc) {
    throw createServiceError('Breeder-Flock / Batch Master record not found.', 'NOT_FOUND', 404);
  }
  if (options?.scopedBranchId && doc.branch && String(doc.branch) !== String(options.scopedBranchId)) {
    throw createServiceError('Access denied. This Flock belongs to another branch.', 'FORBIDDEN', 403);
  }
  if (doc.status === 'closed') {
    throw createServiceError('Closed flocks cannot be deleted to preserve costing audit history.', 'FLOCK_CLOSED', 409);
  }

  await assertNoHistoricalOperationalRecordsInFlock(companyId, doc);

  const oldSnapshot = doc.toObject();
  await BreederFlock.deleteOne({ _id: flockId, company: companyId });
  if (doc.operationalBatch) {
    await OperationalBatch.deleteOne({ _id: doc.operationalBatch, company: companyId });
  }

  await writeAudit({
    action: 'BREEDER_FLOCK_DELETED',
    targetType: 'BreederFlock',
    targetId: doc._id,
    targetName: doc.flockCode,
    companyId,
    userId,
    oldValues: oldSnapshot,
    description: `Deleted unused Breeder-Flock / Batch Master ${doc.flockCode}`,
  });

  return { deleted: true, _id: flockId, flock_batch_id: doc.flockCode };
}
