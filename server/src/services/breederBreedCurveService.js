import mongoose from 'mongoose';
import BreederBreed from '../models/BreederBreed.js';
import BreederBreedStandardCurve from '../models/BreederBreedStandardCurve.js';
import AuditLog from '../models/AuditLog.js';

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
    curve_id: doc._id ? doc._id.toString() : undefined,
    breed_master_id: breedId,
    age_week: doc.ageWeek,
    std_hdp_pct: doc.stdHdpPct,
    std_hatchable_egg_pct: doc.stdHatchableEggPct,
    std_cum_mortality_pct: doc.stdCumMortalityPct,
  };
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

    const orClauses = [];
    if (breedIds.length > 0) {
      orClauses.push({ breed: { $in: breedIds } });
    }
    if (isValidObjectId(trimmed)) {
      orClauses.push({ _id: new mongoose.Types.ObjectId(trimmed) });
    }
    if (orClauses.length === 0) {
      const pageNum = Math.max(1, Number.parseInt(filters.page, 10) || 1);
      const limitNum = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 10));
      return {
        curves: [],
        pagination: { page: pageNum, limit: limitNum, total: 0, pages: 1 },
      };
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
  if (!isValidObjectId(curveId)) {
    throw createServiceError('Invalid Curve ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreedStandardCurve.findOne({ _id: curveId, company: companyId })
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

  const created = await BreederBreedStandardCurve.create({
    company: companyId,
    breed: breedDoc._id,
    ageWeek,
    stdHdpPct,
    stdHatchableEggPct,
    stdCumMortalityPct,
    createdBy: userId || null,
    updatedBy: userId || null,
  });

  await writeAudit({
    action: 'BREEDER_CURVE_CREATED',
    targetId: created._id,
    targetName: `${breedDoc.breedName} - Week ${ageWeek}`,
    companyId,
    userId,
    newValues: created.toObject(),
    description: `Created Breeder-Breed Standard Curve Master record for ${breedDoc.breedCode} Week ${ageWeek}`,
  });

  return getBreedStandardCurveById(companyId, created._id);
}

export async function updateBreedStandardCurve(companyId, curveId, payload = {}, userId = null) {
  if (!isValidObjectId(curveId)) {
    throw createServiceError('Invalid Curve ID.', 'INVALID_ID', 400);
  }
  const doc = await BreederBreedStandardCurve.findOne({ _id: curveId, company: companyId });
  if (!doc) {
    throw createServiceError('Breed Standard Curve record not found.', 'NOT_FOUND', 404);
  }

  if (payload.curve_id !== undefined && String(payload.curve_id) !== String(doc._id)) {
    throw createServiceError('Curve ID (curve_id) is immutable and cannot be modified.', 'IMMUTABLE_KEY', 400);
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
