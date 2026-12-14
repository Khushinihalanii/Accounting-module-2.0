import mongoose from 'mongoose';
import BreederUnitConfig from '../models/BreederUnitConfig.js';
import BreederBreed from '../models/BreederBreed.js';
import BreederShed from '../models/BreederShed.js';
import BreederFlock from '../models/BreederFlock.js';
import Branch from '../models/Branch.js';
import Warehouse from '../models/Warehouse.js';
import CostCategory from '../models/CostCategory.js';
import CostCentre from '../models/CostCentre.js';
import Ledger from '../models/Ledger.js';
import OperationalBatch from '../models/OperationalBatch.js';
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
  const [branches, warehouses, costCategories, ledgers] = await Promise.all([
    Branch.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code status')
      .sort({ name: 1 })
      .lean(),
    Warehouse.find({ company: companyId, status: { $ne: 'inactive' } })
      .select('_id name code status')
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
  ]);
  return { branches, warehouses, costCategories, ledgers };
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

export async function listBreeds(companyId, filters = {}) {
  const query = { company: companyId };
  if (filters.status) {
    query.status = filters.status;
  }
  if (filters.search) {
    const regex = new RegExp(String(filters.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ breedName: regex }, { breedCode: regex }, { speciesCategory: regex }];
  }
  return BreederBreed.find(query).sort({ breedCode: 1 }).lean();
}

export async function getBreedById(companyId, breedId) {
  if (!isValidObjectId(breedId)) {
    throw createServiceError('Invalid breed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreed.findOne({ _id: breedId, company: companyId }).lean();
  if (!doc) {
    throw createServiceError('Breed not found.', 'NOT_FOUND', 404);
  }
  return doc;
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
          submittedCode: manualCode,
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
      ? async () => manualCode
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

  return created.toObject();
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

  return doc.toObject();
}

export async function deleteBreed(companyId, breedId, userId = null) {
  if (!isValidObjectId(breedId)) {
    throw createServiceError('Invalid breed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreed.findOne({ _id: breedId, company: companyId });
  if (!doc) {
    throw createServiceError('Breed not found.', 'NOT_FOUND', 404);
  }

  const inUse = await BreederFlock.exists({ company: companyId, breed: breedId });
  if (inUse) {
    throw createServiceError(
      'Cannot delete a breed that is referenced by existing breeder flocks. Mark it inactive instead.',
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

function serializeShedDoc(doc) {
  if (!doc) return doc;
  const branchId = doc.branch?._id ? doc.branch._id.toString() : doc.branch ? doc.branch.toString() : null;
  return {
    ...doc,
    shed_id: doc._id ? doc._id.toString() : undefined,
    branch_id: branchId,
    shed_code: doc.shedCode,
    shed_name: doc.shedName,
    shed_type: doc.shedType,
    max_bird_capacity: doc.capacityBirds,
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
    'currentSheds.shed': shedId,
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

async function assertNoHistoricalReferencesInShed(companyId, shedId) {
  const flockRef = await BreederFlock.exists({ company: companyId, 'currentSheds.shed': shedId });
  if (flockRef) {
    throw createServiceError(
      'Cannot hard-delete a shed linked to flock records. Use Safe Deactivate instead.',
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
      'breeder_egg_collections',
      'breeder_vaccination_logs',
      'breeder_flock_housings',
    ];
    const existingCols = await db.listCollections({ name: { $in: operationalCollections } }).toArray();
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
          `Cannot hard-delete a shed linked to operational records in ${colInfo.name}. Use Safe Deactivate instead.`,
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

    const [docs, total] = await Promise.all([
      BreederShed.find(query)
        .populate('branch', 'name code')
        .populate('costCentre', 'name code status')
        .sort({ shedCode: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      BreederShed.countDocuments(query),
    ]);

    return {
      sheds: docs.map(serializeShedDoc),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  const docs = await BreederShed.find(query)
    .populate('branch', 'name code')
    .populate('costCentre', 'name code status')
    .sort({ shedCode: 1 })
    .lean();

  return docs.map(serializeShedDoc);
}

export async function getShedById(companyId, shedId) {
  if (!isValidObjectId(shedId)) {
    throw createServiceError('Invalid shed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederShed.findOne({ _id: shedId, company: companyId })
    .populate('branch', 'name code city state status')
    .populate('costCentre', 'name code status')
    .lean();
  if (!doc) {
    throw createServiceError('Shed not found.', 'NOT_FOUND', 404);
  }
  return serializeShedDoc(doc);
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
    doc.capacityBirds = parsePositiveCapacity(submittedCap);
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

export async function deleteShed(companyId, shedId, userId = null) {
  if (!isValidObjectId(shedId)) {
    throw createServiceError('Invalid shed ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederShed.findOne({ _id: shedId, company: companyId });
  if (!doc) {
    throw createServiceError('Shed not found.', 'NOT_FOUND', 404);
  }

  await assertNoActiveFlockInShed(companyId, shedId);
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
// FLOCK / BATCH MASTER (1:1 OperationalBatch)
// ==========================================

async function normalizeShedAllocations(companyId, currentSheds = []) {
  if (!Array.isArray(currentSheds)) return [];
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

    const shedDoc = await BreederShed.findOne({ _id: shedId, company: companyId }).select('_id shedCode shedName capacityBirds status');
    if (!shedDoc) {
      throw createServiceError('Assigned shed does not belong to this company or was not found.', 'INVALID_REFERENCE', 400);
    }
    if (shedDoc.status === 'inactive') {
      throw createServiceError(`Shed ${shedDoc.shedCode} is inactive and cannot receive flocks.`, 'SHED_INACTIVE', 400);
    }

    const maleCount = Math.max(0, Number(row.maleCount || 0));
    const femaleCount = Math.max(0, Number(row.femaleCount || 0));
    if (maleCount + femaleCount > shedDoc.capacityBirds) {
      throw createServiceError(
        `Allocated birds (${maleCount + femaleCount}) exceed capacity (${shedDoc.capacityBirds}) of Shed ${shedDoc.shedCode}.`,
        'SHED_CAPACITY_EXCEEDED',
        400
      );
    }

    normalized.push({ shed: shedDoc._id, maleCount, femaleCount });
  }

  return normalized;
}

function populateFlockQuery(query) {
  return query
    .populate('branch', 'name code')
    .populate('breed', 'breedCode breedName speciesCategory layStartWeek peakLayWeek depletionWeek')
    .populate('costCentre', 'name code status')
    .populate('operationalBatch', 'code name batchType status startDate expectedEndDate openingQuantity')
    .populate('currentSheds.shed', 'shedCode shedName shedType capacityBirds');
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
  if (filters.status) query.status = filters.status;
  if (filters.lifecycleStage) query.lifecycleStage = filters.lifecycleStage;
  if (filters.breed && isValidObjectId(filters.breed)) query.breed = filters.breed;
  if (filters.branch && isValidObjectId(filters.branch)) query.branch = filters.branch;
  if (filters.search) {
    const regex = new RegExp(String(filters.search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    query.$or = [{ flockName: regex }, { flockCode: regex }];
  }

  return populateFlockQuery(BreederFlock.find(query).sort({ placementDate: -1, flockCode: -1 })).lean();
}

export async function getFlockById(companyId, flockId) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await populateFlockQuery(BreederFlock.findOne({ _id: flockId, company: companyId })).lean();
  if (!doc) {
    throw createServiceError('Breeder flock not found.', 'NOT_FOUND', 404);
  }
  return doc;
}

export async function createFlock(companyId, payload = {}, userId = null) {
  const flockName = String(payload.flockName || '').trim();
  if (!flockName) {
    throw createServiceError('Flock name is required.', 'VALIDATION_ERROR', 400);
  }
  if (!payload.breed) {
    throw createServiceError('Breed is required.', 'VALIDATION_ERROR', 400);
  }
  if (!payload.placementDate) {
    throw createServiceError('Placement date is required.', 'VALIDATION_ERROR', 400);
  }

  const breedDoc = await validateCompanyRef(BreederBreed, payload.breed, companyId, 'Breed');
  const unitConfig = await BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT', company: companyId });

  const branchId = payload.branch || unitConfig?.branch || null;
  if (branchId) {
    await validateCompanyRef(Branch, branchId, companyId, 'Branch');
  }

  let resolvedCostCentreId = null;
  if (payload.costCentre) {
    await validateCompanyRef(CostCentre, payload.costCentre, companyId, 'Cost Centre');
    resolvedCostCentreId = payload.costCentre;
  }

  const normalizedSheds = await normalizeShedAllocations(companyId, payload.currentSheds || []);

  const openingMaleCount = Math.max(0, Number(payload.openingMaleCount || 0));
  const openingFemaleCount = Math.max(0, Number(payload.openingFemaleCount || 0));
  const liveMaleCount =
    payload.liveMaleCount !== undefined ? Math.max(0, Number(payload.liveMaleCount)) : openingMaleCount;
  const liveFemaleCount =
    payload.liveFemaleCount !== undefined ? Math.max(0, Number(payload.liveFemaleCount)) : openingFemaleCount;

  const manualCode = String(payload.flockCode || '').trim().toUpperCase();

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      if (manualCode) {
        await syncSequenceFloor({
          companyId,
          ...MASTER_CODE_CONFIG.BreederFlock,
          submittedCode: manualCode,
        });
      }

      if (!resolvedCostCentreId && payload.autoCreateCostCentre !== false) {
        const category = await ensureBreederCostCategory(companyId, unitConfig, userId);
        const cc = await createAutoCostCentre({
          companyId,
          branchId,
          categoryId: category._id,
          baseCode: `CC-${assignedCode}`,
          name: `Flock ${assignedCode} - ${flockName}`,
          description: `Auto-linked Cost Centre for Breeder Flock ${assignedCode} (${breedDoc.name || ''})`,
          userId,
        });
        resolvedCostCentreId = cc._id;
      }

      const operationalBatch = await createOperationalBatch(
        companyId,
        {
          name: `${assignedCode} - ${flockName}`,
          batchType: 'Breeder Flock',
          branch: branchId,
          costCentre: resolvedCostCentreId,
          warehouse: unitConfig?.warehouses?.finishedFeed || null,
          startDate: new Date(payload.placementDate),
          openingQuantity: openingMaleCount + openingFemaleCount,
          status: 'active',
          remarks: `Linked to Breeder Flock ${assignedCode}`,
        },
        userId
      );

      try {
        return await BreederFlock.create({
          company: companyId,
          branch: branchId,
          flockCode: assignedCode,
          flockName,
          operationalBatch: operationalBatch._id,
          breed: breedDoc._id,
          costCentre: resolvedCostCentreId,
          hatchDate: payload.hatchDate ? new Date(payload.hatchDate) : null,
          placementDate: new Date(payload.placementDate),
          openingMaleCount,
          openingFemaleCount,
          liveMaleCount,
          liveFemaleCount,
          currentSheds: normalizedSheds,
          lifecycleStage: payload.lifecycleStage || 'Chick / Brooding',
          remarks: String(payload.remarks || '').trim(),
          status: payload.status || 'active',
          createdBy: userId || null,
          updatedBy: userId || null,
        });
      } catch (err) {
        await OperationalBatch.deleteOne({ _id: operationalBatch._id, company: companyId });
        throw err;
      }
    },
    manualCode
      ? async () => manualCode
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
    targetName: created.flockName,
    companyId,
    userId,
    newValues: created.toObject(),
    description: `Created breeder flock ${created.flockCode} linked to OperationalBatch`,
  });

  return getFlockById(companyId, created._id);
}

export async function updateFlock(companyId, flockId, payload = {}, userId = null) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederFlock.findOne({ _id: flockId, company: companyId });
  if (!doc) {
    throw createServiceError('Breeder flock not found.', 'NOT_FOUND', 404);
  }

  const oldSnapshot = doc.toObject();

  if (payload.flockCode !== undefined) {
    assertCodeImmutable(doc.flockCode, payload.flockCode, 'Flock code');
  }
  if (payload.flockName !== undefined) {
    const trimmed = String(payload.flockName || '').trim();
    if (!trimmed) throw createServiceError('Flock name cannot be empty.', 'VALIDATION_ERROR', 400);
    doc.flockName = trimmed;
  }
  if (payload.breed !== undefined) {
    await validateCompanyRef(BreederBreed, payload.breed, companyId, 'Breed');
    doc.breed = payload.breed;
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
  if (payload.placementDate !== undefined) {
    if (!payload.placementDate) throw createServiceError('Placement date cannot be empty.', 'VALIDATION_ERROR', 400);
    doc.placementDate = new Date(payload.placementDate);
  }
  if (payload.openingMaleCount !== undefined) doc.openingMaleCount = Math.max(0, Number(payload.openingMaleCount));
  if (payload.openingFemaleCount !== undefined) doc.openingFemaleCount = Math.max(0, Number(payload.openingFemaleCount));
  if (payload.liveMaleCount !== undefined) doc.liveMaleCount = Math.max(0, Number(payload.liveMaleCount));
  if (payload.liveFemaleCount !== undefined) doc.liveFemaleCount = Math.max(0, Number(payload.liveFemaleCount));
  if (payload.currentSheds !== undefined) {
    doc.currentSheds = await normalizeShedAllocations(companyId, payload.currentSheds);
  }
  if (payload.lifecycleStage !== undefined) doc.lifecycleStage = payload.lifecycleStage;
  if (payload.remarks !== undefined) doc.remarks = String(payload.remarks || '').trim();
  if (payload.status !== undefined) doc.status = payload.status;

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
    targetName: doc.flockName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Updated breeder flock ${doc.flockCode}`,
  });

  return getFlockById(companyId, doc._id);
}

export async function closeFlock(companyId, flockId, payload = {}, userId = null) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederFlock.findOne({ _id: flockId, company: companyId });
  if (!doc) {
    throw createServiceError('Breeder flock not found.', 'NOT_FOUND', 404);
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
    targetName: doc.flockName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Closed breeder flock ${doc.flockCode}`,
  });

  return getFlockById(companyId, doc._id);
}

export async function deleteFlock(companyId, flockId, userId = null) {
  if (!isValidObjectId(flockId)) {
    throw createServiceError('Invalid flock ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederFlock.findOne({ _id: flockId, company: companyId });
  if (!doc) {
    throw createServiceError('Breeder flock not found.', 'NOT_FOUND', 404);
  }
  if (doc.status === 'closed') {
    throw createServiceError('Closed flocks cannot be deleted to preserve costing audit history.', 'FLOCK_CLOSED', 409);
  }

  const oldSnapshot = doc.toObject();
  await BreederFlock.deleteOne({ _id: flockId, company: companyId });
  if (doc.operationalBatch) {
    await OperationalBatch.deleteOne({ _id: doc.operationalBatch, company: companyId });
  }

  await writeAudit({
    action: 'BREEDER_FLOCK_DELETED',
    targetType: 'BreederFlock',
    targetId: doc._id,
    targetName: doc.flockName,
    companyId,
    userId,
    oldValues: oldSnapshot,
    description: `Deleted breeder flock ${doc.flockCode}`,
  });

  return { deleted: true, _id: flockId };
}
