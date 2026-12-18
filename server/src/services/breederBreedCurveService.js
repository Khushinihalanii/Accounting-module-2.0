import mongoose from 'mongoose';
import BreederBreed from '../models/BreederBreed.js';
import BreederBreedStandardCurve from '../models/BreederBreedStandardCurve.js';
import BreederDailyLog from '../models/BreederDailyLog.js';
import AuditLog from '../models/AuditLog.js';
import {
  MASTER_CODE_CONFIG,
  previewNextCode,
  allocateNextCode,
  assertCodeImmutable,
  saveWithCodeRetry,
} from './codeGeneratorService.js';

function createServiceError(message, code = 'BREEDER_CURVE_VALIDATION_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function isValidObjectId(id) {
  return Boolean(id && mongoose.Types.ObjectId.isValid(String(id)));
}

function parsePositiveWeek(raw) {
  if (raw === null || raw === undefined || raw === '') {
    throw createServiceError('Age Week (age_week) is required.', 'VALIDATION_ERROR', 400);
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 1) {
    throw createServiceError('Age Week (age_week) must be a positive whole number (>= 1).', 'VALIDATION_ERROR', 400);
  }
  return num;
}

function parseApprovedPercentage(raw, fieldLabel) {
  if (raw === null || raw === undefined || raw === '') {
    throw createServiceError(`${fieldLabel} is required.`, 'VALIDATION_ERROR', 400);
  }
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0 || num > 100) {
    throw createServiceError(`${fieldLabel} must be a number between 0 and 100.`, 'VALIDATION_ERROR', 400);
  }
  return num;
}

async function resolveValidBreed(companyId, rawBreedId) {
  if (!isValidObjectId(rawBreedId)) {
    throw createServiceError(
      'Breed Master reference (breed_master_id) must be a valid ID.',
      'INVALID_REFERENCE',
      400
    );
  }
  const breedDoc = await BreederBreed.findOne({ _id: rawBreedId, company: companyId })
    .select('_id breedCode breedName status')
    .lean();
  if (!breedDoc) {
    throw createServiceError(
      'Referenced Breed Master does not belong to this company or does not exist.',
      'INVALID_REFERENCE',
      400
    );
  }
  if (breedDoc.status && breedDoc.status !== 'active') {
    throw createServiceError('Referenced Breed Master is inactive.', 'BREED_INACTIVE', 400);
  }
  return breedDoc;
}

async function assertUniqueBreedAgeWeek(companyId, breedId, ageWeek, excludeId = null) {
  const query = { company: companyId, breed: breedId, ageWeek };
  if (excludeId) {
    query._id = { $ne: excludeId };
  }
  const existing = await BreederBreedStandardCurve.findOne(query).select('_id').lean();
  if (existing) {
    throw createServiceError(
      `A standard curve record already exists for this Breed and Age Week ${ageWeek}.`,
      'DUPLICATE_BREED_AGE_WEEK',
      409
    );
  }
}

async function writeAudit({ action, targetId, targetName, companyId, userId, oldValues, newValues, description }) {
  try {
    await AuditLog.create({
      action,
      targetType: 'BreederBreedStandardCurve',
      targetId,
      targetName,
      company: companyId,
      performedBy: userId || null,
      oldValues,
      newValues,
      description,
    });
  } catch {
    // Non-blocking audit logging
  }
}

function serializeCurveDoc(doc) {
  if (!doc) return doc;
  const breedId = doc.breed?._id ? doc.breed._id.toString() : doc.breed ? doc.breed.toString() : null;
  return {
    ...doc,
    curve_id: doc.curveCode || (doc._id ? doc._id.toString() : undefined),
    breed_master_id: breedId,
    age_week: doc.ageWeek,
    std_hdp_pct: doc.stdHdpPct,
    std_hatchable_egg_pct: doc.stdHatchableEggPct,
    std_cum_mortality_pct: doc.stdCumMortalityPct,
  };
}

export async function getNextCurveCode(companyId) {
  if (!isValidObjectId(companyId)) {
    throw createServiceError('Invalid company ID.', 'INVALID_ID', 400);
  }
  return previewNextCode({
    companyId,
    branchId: null,
    ...MASTER_CODE_CONFIG.BreederBreedStandardCurve,
    model: BreederBreedStandardCurve,
  });
}

export async function listBreedStandardCurves(companyId, filters = {}) {
  if (!isValidObjectId(companyId)) {
    throw createServiceError('Invalid company ID.', 'INVALID_ID', 400);
  }

  const query = { company: companyId };
  const breedFilter = filters.breed_master_id || filters.breed;
  if (breedFilter) {
    if (!isValidObjectId(breedFilter)) {
      throw createServiceError('Invalid Breed Master filter ID.', 'INVALID_ID', 400);
    }
    query.breed = breedFilter;
  }

  const weekFilter = filters.age_week ?? filters.ageWeek;
  if (weekFilter !== undefined && weekFilter !== null && weekFilter !== '') {
    query.ageWeek = parsePositiveWeek(weekFilter);
  }

  if (filters.search) {
    const trimmed = String(filters.search).trim();
    const regex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    const matchingBreeds = await BreederBreed.find({
      company: companyId,
      $or: [{ breedName: regex }, { breedCode: regex }],
    })
      .select('_id')
      .lean();
    const breedIds = matchingBreeds.map((b) => b._id);

    const orClauses = [{ curveCode: regex }];
    if (breedIds.length > 0) {
      orClauses.push({ breed: { $in: breedIds } });
    }
    if (isValidObjectId(trimmed)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(trimmed) });
    }
    query.$or = orClauses;
  }

  const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 10));
  const skip = (page - 1) * limit;

  const [docs, total] = await Promise.all([
    BreederBreedStandardCurve.find(query)
      .populate('breed', 'breedCode breedName speciesCategory status')
      .sort({ ageWeek: 1, createdAt: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    BreederBreedStandardCurve.countDocuments(query),
  ]);

  return {
    curves: docs.map(serializeCurveDoc),
    pagination: {
      page,
      limit,
      total,
      pages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getBreedStandardCurveById(companyId, curveId) {
  if (!curveId || (!isValidObjectId(curveId) && !String(curveId).trim())) {
    throw createServiceError('Invalid Curve ID.', 'INVALID_ID', 400);
  }
  const filter = isValidObjectId(curveId)
    ? { _id: curveId, company: companyId }
    : { curveCode: String(curveId).trim().toUpperCase(), company: companyId };
  const doc = await BreederBreedStandardCurve.findOne(filter)
    .populate('breed', 'breedCode breedName speciesCategory status')
    .lean();
  if (!doc) {
    throw createServiceError('Breed Standard Curve record not found.', 'NOT_FOUND', 404);
  }
  return serializeCurveDoc(doc);
}

export async function createBreedStandardCurve(companyId, payload = {}, userId = null) {
  const breedDoc = await resolveValidBreed(companyId, payload.breed_master_id ?? payload.breed);
  const ageWeek = parsePositiveWeek(payload.age_week ?? payload.ageWeek);
  const stdHdpPct = parseApprovedPercentage(payload.std_hdp_pct ?? payload.stdHdpPct, 'Standard HDP % (std_hdp_pct)');
  const stdHatchableEggPct = parseApprovedPercentage(
    payload.std_hatchable_egg_pct ?? payload.stdHatchableEggPct,
    'Standard Hatchable Egg % (std_hatchable_egg_pct)'
  );
  const stdCumMortalityPct = parseApprovedPercentage(
    payload.std_cum_mortality_pct ?? payload.stdCumMortalityPct,
    'Standard Cumulative Mortality % (std_cum_mortality_pct)'
  );

  await assertUniqueBreedAgeWeek(companyId, breedDoc._id, ageWeek);

  const created = await saveWithCodeRetry(
    async (assignedCode) => {
      return BreederBreedStandardCurve.create({
        company: companyId,
        curveCode: assignedCode,
        breed: breedDoc._id,
        ageWeek,
        stdHdpPct,
        stdHatchableEggPct,
        stdCumMortalityPct,
        createdBy: userId || null,
        updatedBy: userId || null,
      });
    },
    async () =>
      allocateNextCode({
        companyId,
        branchId: null,
        ...MASTER_CODE_CONFIG.BreederBreedStandardCurve,
        model: BreederBreedStandardCurve,
      })
  );

  await writeAudit({
    action: 'BREEDER_CURVE_CREATED',
    targetId: created._id,
    targetName: `${created.curveCode} — ${breedDoc.breedName} (Week ${ageWeek})`,
    companyId,
    userId,
    newValues: created.toObject(),
    description: `Created Breeder-Breed Standard Curve Master record ${created.curveCode} for ${breedDoc.breedCode} Week ${ageWeek}`,
  });

  return getBreedStandardCurveById(companyId, created._id);
}

export async function createBreedStandardCurvesBulk(companyId, payload = {}, userId = null) {
  const breedDoc = await resolveValidBreed(companyId, payload.breed_master_id ?? payload.breed);
  const rawRows = Array.isArray(payload.rows) ? payload.rows : [];
  if (rawRows.length === 0) {
    throw createServiceError('At least one standard curve week row is required.', 'VALIDATION_ERROR', 400);
  }

  const seenWeeks = new Set();
  const parsedRows = rawRows.map((row) => {
    const ageWeek = parsePositiveWeek(row?.age_week ?? row?.ageWeek);
    if (seenWeeks.has(ageWeek)) {
      throw createServiceError(
        `Duplicate Age Week ${ageWeek} in submitted rows for ${breedDoc.breedName}.`,
        'DUPLICATE_BREED_AGE_WEEK',
        409
      );
    }
    seenWeeks.add(ageWeek);
    return {
      ageWeek,
      stdHdpPct: parseApprovedPercentage(row?.std_hdp_pct ?? row?.stdHdpPct, `Week ${ageWeek} Standard HDP %`),
      stdHatchableEggPct: parseApprovedPercentage(
        row?.std_hatchable_egg_pct ?? row?.stdHatchableEggPct,
        `Week ${ageWeek} Standard Hatchable Egg %`
      ),
      stdCumMortalityPct: parseApprovedPercentage(
        row?.std_cum_mortality_pct ?? row?.stdCumMortalityPct,
        `Week ${ageWeek} Standard Cumulative Mortality %`
      ),
    };
  });

  const existingConflicts = await BreederBreedStandardCurve.find({
    company: companyId,
    breed: breedDoc._id,
    ageWeek: { $in: Array.from(seenWeeks) },
  })
    .select('ageWeek')
    .sort({ ageWeek: 1 })
    .lean();

  if (existingConflicts.length > 0) {
    const conflictWeeks = existingConflicts.map((c) => `Week ${c.ageWeek}`).join(', ');
    throw createServiceError(
      `Standard curve record(s) already exist for ${breedDoc.breedName} at ${conflictWeeks}.`,
      'DUPLICATE_BREED_AGE_WEEK',
      409
    );
  }

  const createdDocs = [];
  for (const row of parsedRows) {
    const created = await saveWithCodeRetry(
      async (assignedCode) =>
        BreederBreedStandardCurve.create({
          company: companyId,
          curveCode: assignedCode,
          breed: breedDoc._id,
          ageWeek: row.ageWeek,
          stdHdpPct: row.stdHdpPct,
          stdHatchableEggPct: row.stdHatchableEggPct,
          stdCumMortalityPct: row.stdCumMortalityPct,
          createdBy: userId || null,
          updatedBy: userId || null,
        }),
      async () =>
        allocateNextCode({
          companyId,
          branchId: null,
          ...MASTER_CODE_CONFIG.BreederBreedStandardCurve,
          model: BreederBreedStandardCurve,
        })
    );

    await writeAudit({
      action: 'BREEDER_CURVE_CREATED',
      targetId: created._id,
      targetName: `${created.curveCode} — ${breedDoc.breedName} (Week ${row.ageWeek})`,
      companyId,
      userId,
      newValues: created.toObject(),
      description: `Created Breeder-Breed Standard Curve Master record ${created.curveCode} for ${breedDoc.breedCode} Week ${row.ageWeek}`,
    });

    createdDocs.push(await getBreedStandardCurveById(companyId, created._id));
  }

  return {
    createdCount: createdDocs.length,
    curves: createdDocs,
  };
}

export async function updateBreedStandardCurve(companyId, curveId, payload = {}, userId = null) {
  const filter = isValidObjectId(curveId)
    ? { _id: curveId, company: companyId }
    : { curveCode: String(curveId || '').trim().toUpperCase(), company: companyId };
  if (!isValidObjectId(curveId) && !String(curveId || '').trim()) {
    throw createServiceError('Invalid Curve ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreedStandardCurve.findOne(filter);
  if (!doc) {
    throw createServiceError('Breed Standard Curve record not found.', 'NOT_FOUND', 404);
  }

  const submittedCurveId = payload.curve_id !== undefined ? payload.curve_id : payload.curveCode;
  if (submittedCurveId !== undefined && String(submittedCurveId) !== String(doc._id)) {
    assertCodeImmutable(doc.curveCode, submittedCurveId, 'Curve ID');
  }

  const oldSnapshot = doc.toObject();
  let targetBreedId = doc.breed;
  let targetBreedDoc = null;

  const submittedBreed = payload.breed_master_id !== undefined ? payload.breed_master_id : payload.breed;
  if (submittedBreed !== undefined) {
    targetBreedDoc = await resolveValidBreed(companyId, submittedBreed);
    targetBreedId = targetBreedDoc._id;
    doc.breed = targetBreedId;
  }

  const submittedWeek = payload.age_week !== undefined ? payload.age_week : payload.ageWeek;
  if (submittedWeek !== undefined) {
    doc.ageWeek = parsePositiveWeek(submittedWeek);
  }

  const submittedHdp = payload.std_hdp_pct !== undefined ? payload.std_hdp_pct : payload.stdHdpPct;
  if (submittedHdp !== undefined) {
    doc.stdHdpPct = parseApprovedPercentage(submittedHdp, 'Standard HDP % (std_hdp_pct)');
  }

  const submittedHatch =
    payload.std_hatchable_egg_pct !== undefined ? payload.std_hatchable_egg_pct : payload.stdHatchableEggPct;
  if (submittedHatch !== undefined) {
    doc.stdHatchableEggPct = parseApprovedPercentage(
      submittedHatch,
      'Standard Hatchable Egg % (std_hatchable_egg_pct)'
    );
  }

  const submittedMort =
    payload.std_cum_mortality_pct !== undefined ? payload.std_cum_mortality_pct : payload.stdCumMortalityPct;
  if (submittedMort !== undefined) {
    doc.stdCumMortalityPct = parseApprovedPercentage(
      submittedMort,
      'Standard Cumulative Mortality % (std_cum_mortality_pct)'
    );
  }

  await assertUniqueBreedAgeWeek(companyId, targetBreedId, doc.ageWeek, doc._id);

  doc.updatedBy = userId || null;
  await doc.save();

  if (!targetBreedDoc) {
    targetBreedDoc = await BreederBreed.findById(targetBreedId).select('breedCode breedName').lean();
  }

  await writeAudit({
    action: 'BREEDER_CURVE_UPDATED',
    targetId: doc._id,
    targetName: `${targetBreedDoc?.breedName || 'Breed'} - Week ${doc.ageWeek}`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    newValues: doc.toObject(),
    description: `Updated Breeder-Breed Standard Curve Master record for ${targetBreedDoc?.breedCode || targetBreedId} Week ${doc.ageWeek}`,
  });

  return getBreedStandardCurveById(companyId, doc._id);
}

export async function deleteBreedStandardCurve(companyId, curveId, userId = null) {
  if (!curveId || (!isValidObjectId(curveId) && !String(curveId).trim())) {
    throw createServiceError('Invalid Curve ID.', 'INVALID_ID', 400);
  }
  const filter = isValidObjectId(curveId)
    ? { _id: curveId, company: companyId }
    : { curveCode: String(curveId).trim().toUpperCase(), company: companyId };

  const doc = await BreederBreedStandardCurve.findOne(filter);
  if (!doc) {
    throw createServiceError('Breed Standard Curve record not found.', 'NOT_FOUND', 404);
  }

  const inUse = await BreederDailyLog.exists({
    company: companyId,
    $or: [
      { 'standardSnapshot.curveId': doc._id },
      { 'standardSnapshot.breedId': doc.breed, curveAgeWeek: doc.ageWeek },
    ],
  });
  if (inUse) {
    throw createServiceError(
      'This Breed Standard Curve cannot be deleted because it is already referenced by Daily Shed Performance records.',
      'CURVE_IN_USE',
      409
    );
  }

  const oldSnapshot = doc.toObject();
  await BreederBreedStandardCurve.deleteOne({ _id: doc._id, company: companyId });

  await writeAudit({
    action: 'BREEDER_CURVE_DELETED',
    targetId: doc._id,
    targetName: `${doc.curveCode} — Week ${doc.ageWeek}`,
    companyId,
    userId,
    oldValues: oldSnapshot,
    description: `Deleted unused Breeder-Breed Standard Curve Master record ${doc.curveCode} (Week ${doc.ageWeek})`,
  });

  return { deleted: true, _id: doc._id.toString(), curve_id: doc.curveCode || doc._id.toString() };
}
