import mongoose from 'mongoose';
import BreederDailyLog, {
  WATER_UNITS,
  TEMP_UNITS,
  DAILY_BIRD_STAGES,
  CULLING_DISPOSITIONS,
} from '../models/BreederDailyLog.js';
import BreederShed from '../models/BreederShed.js';
import BreederFlock from '../models/BreederFlock.js';
import BreederEggGrading from '../models/BreederEggGrading.js';
import BreederShedFeedDetail from '../models/BreederShedFeedDetail.js';
import BreederBreedStandardCurve from '../models/BreederBreedStandardCurve.js';
import AuditLog from '../models/AuditLog.js';
import {
  parseSelectedDateParam,
  formatLocalDateKey,
} from './breederDashboardService.js';
import {
  computeFlockAgeFromCalendarDates,
  resolveMatchedBreedStandard,
  buildDailyPerformanceComparison,
} from '../utils/breederAgeAndCurve.js';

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
    BreederFlock.findOne({ _id: flockId, company: companyId })
      .select(
        '_id branch flockCode flockName placementDate breed openingFemaleCount openingMaleCount liveFemaleCount liveMaleCount currentSheds lifecycleStage birdStage stageHistory status'
      )
      .populate('breed', 'breedCode breedName weeklyStandards updatedAt status'),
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

  const belongsToShed =
    String(flockDoc.shed || '') === String(shedDoc._id) ||
    (Array.isArray(flockDoc.currentSheds) &&
      flockDoc.currentSheds.some((s) => String(s?.shed || '') === String(shedDoc._id)));
  if (!belongsToShed) {
    throw createServiceError(
      `Selected Flock / Batch "${flockDoc.flockName || flockDoc.flockCode}" (${flockDoc.flockCode}) is not assigned to Shed "${shedDoc.shedName || shedDoc.shedCode}" (${shedDoc.shedCode}).`,
      'INVALID_SHED_FLOCK_RELATION',
      400
    );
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

function resolveFlockStageOnDate(flockDoc, dateKey) {
  if (Array.isArray(flockDoc?.stageHistory) && flockDoc.stageHistory.length > 0 && dateKey) {
    const eligible = flockDoc.stageHistory
      .filter((h) => h?.effectiveDateKey && h.effectiveDateKey <= dateKey)
      .sort((a, b) => a.effectiveDateKey.localeCompare(b.effectiveDateKey));
    if (eligible.length > 0) {
      const latest = eligible[eligible.length - 1].stage;
      if (DAILY_BIRD_STAGES.includes(latest)) return latest;
    }
  }
  if (flockDoc?.birdStage && DAILY_BIRD_STAGES.includes(flockDoc.birdStage)) {
    return flockDoc.birdStage;
  }
  const ls = String(flockDoc?.lifecycleStage || '').trim();
  if (ls === 'Growing') return 'Growing';
  if (ls === 'Laying' || ls === 'Pre-Lay' || ls === 'Production / Laying' || ls === 'Depleting') {
    return 'Layering';
  }
  return 'Brooding';
}

function normalizeDailyBirdStage(rawStage, flockDoc, dateKey) {
  if (rawStage === undefined || rawStage === null || String(rawStage).trim() === '') {
    return resolveFlockStageOnDate(flockDoc, dateKey);
  }
  const lower = String(rawStage).trim().toLowerCase();
  if (lower === 'brooding') return 'Brooding';
  if (lower === 'growing') return 'Growing';
  if (lower === 'layering' || lower === 'laying') return 'Layering';
  throw createServiceError('Bird stage must be Brooding, Growing, or Layering.', 'VALIDATION_ERROR', 400);
}

const ACTIVE_CULLING_DISPOSITIONS = ['', 'Sold', 'Dead', 'Disposal', 'Other'];

function rejectUnsupportedGeneralOutflows(payload = {}) {
  const legacyFields = [
    ['salesFemale', 'Sales Out (Female)'],
    ['salesMale', 'Sales Out (Male)'],
    ['transfersOutFemale', 'Transfers Out (Female)'],
    ['transfersOutMale', 'Transfers Out (Male)'],
  ];
  for (const [key, label] of legacyFields) {
    if (payload[key] !== undefined && payload[key] !== null && payload[key] !== '') {
      const parsed = Number(payload[key]);
      if (!Number.isFinite(parsed) || parsed !== 0) {
        throw createServiceError(
          `${label} is not active in Daily Shed Performance. Record Growing or Layering bird sales only through Culling with Sold disposition.`,
          'VALIDATION_ERROR',
          400
        );
      }
    }
  }
}

async function validateCullingAndWeight(companyId, payload = {}, context = {}) {
  const birdStage = context.birdStage || payload.birdStage || payload.bird_stage || 'Brooding';
  const cullingFemale = Number(context.cullingFemale ?? payload.cullingFemale ?? 0);
  const cullingMale = Number(context.cullingMale ?? payload.cullingMale ?? 0);
  const totalCulling = cullingFemale + cullingMale;

  const rawDisp = payload.cullingDisposition !== undefined ? payload.cullingDisposition : '';
  let cullingDisposition = String(rawDisp || '').trim();

  if (!ACTIVE_CULLING_DISPOSITIONS.includes(cullingDisposition)) {
    throw createServiceError(
      'Culling disposition must be Sold, Dead / Disposal, or Other.',
      'VALIDATION_ERROR',
      400
    );
  }

  if (birdStage === 'Brooding' && cullingDisposition === 'Sold') {
    throw createServiceError(
      'Brooding culling cannot be marked as Sold. Brooding culled birds must be recorded as Dead / Disposal.',
      'VALIDATION_ERROR',
      400
    );
  }

  if (totalCulling === 0 && cullingDisposition === 'Sold') {
    throw createServiceError(
      'Sold culling disposition requires female or male culling quantity greater than 0.',
      'VALIDATION_ERROR',
      400
    );
  }

  if (totalCulling === 0) {
    cullingDisposition = '';
  } else if (birdStage === 'Brooding' && !cullingDisposition) {
    cullingDisposition = 'Dead';
  }

  const avgFemaleWeightGrams = parseOptionalFiniteNumber(
    payload.avgFemaleWeightGrams,
    'Average female bird weight (g)'
  );
  if (avgFemaleWeightGrams !== null && avgFemaleWeightGrams < 0) {
    throw createServiceError('Average female bird weight cannot be negative.', 'VALIDATION_ERROR', 400);
  }

  const avgMaleWeightGrams = parseOptionalFiniteNumber(
    payload.avgMaleWeightGrams,
    'Average male bird weight (g)'
  );
  if (avgMaleWeightGrams !== null && avgMaleWeightGrams < 0) {
    throw createServiceError('Average male bird weight cannot be negative.', 'VALIDATION_ERROR', 400);
  }

  return {
    cullingDisposition,
    culledSaleVoucher: null,
    culledSaleRef: '',
    avgFemaleWeightGrams,
    avgMaleWeightGrams,
  };
}

function validateAndComputeCounts({
  openingFemale,
  openingMale,
  additionsFemale,
  additionsMale,
  mortalityFemale,
  mortalityMale,
  cullingFemale,
  cullingMale,
  birdStage = 'Brooding',
}) {
  const openF = parseNonNegativeInt(openingFemale, 'Opening female bird count');
  const openM = parseNonNegativeInt(openingMale, 'Opening male bird count');
  const addF = parseNonNegativeInt(additionsFemale, 'Female additions', 0);
  const addM = parseNonNegativeInt(additionsMale, 'Male additions', 0);
  const mortF = parseNonNegativeInt(mortalityFemale, 'Female mortality', 0);
  const mortM = parseNonNegativeInt(mortalityMale, 'Male mortality', 0);
  const cullF = parseNonNegativeInt(cullingFemale, 'Female culling', 0);
  const cullM = parseNonNegativeInt(cullingMale, 'Male culling', 0);

  const stageLabel = DAILY_BIRD_STAGES.includes(birdStage) ? birdStage : 'stage';

  const availF = openF + addF;
  if (mortF > availF) {
    throw createServiceError(
      `Female mortality (${mortF}) cannot exceed available ${stageLabel} female birds (${availF}).`,
      'VALIDATION_ERROR',
      400
    );
  }
  const remFemaleAfterMort = availF - mortF;
  if (cullF > remFemaleAfterMort) {
    throw createServiceError(
      `Female culling (${cullF}) cannot exceed available ${stageLabel} female birds (${remFemaleAfterMort} after mortality). Closing balance cannot be negative.`,
      'VALIDATION_ERROR',
      400
    );
  }

  const availM = openM + addM;
  if (mortM > availM) {
    throw createServiceError(
      `Male mortality (${mortM}) cannot exceed available ${stageLabel} male birds (${availM}).`,
      'VALIDATION_ERROR',
      400
    );
  }
  const remMaleAfterMort = availM - mortM;
  if (cullM > remMaleAfterMort) {
    throw createServiceError(
      `Male culling (${cullM}) cannot exceed available ${stageLabel} male birds (${remMaleAfterMort} after mortality). Closing balance cannot be negative.`,
      'VALIDATION_ERROR',
      400
    );
  }

  return {
    openingFemale: openF,
    openingMale: openM,
    additionsFemale: addF,
    additionsMale: addM,
    mortalityFemale: mortF,
    mortalityMale: mortM,
    cullingFemale: cullF,
    cullingMale: cullM,
    salesFemale: 0,
    salesMale: 0,
    transfersOutFemale: 0,
    transfersOutMale: 0,
    closingFemale: availF - mortF - cullF,
    closingMale: availM - mortM - cullM,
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
    .populate({
      path: 'flock',
      select:
        'flockCode flockName placementDate breed lifecycleStage birdStage stageHistory status openingFemaleCount openingMaleCount liveFemaleCount liveMaleCount',
      populate: {
        path: 'breed',
        select: 'breedCode breedName weeklyStandards updatedAt status',
      },
    })
    .populate('culledSaleVoucher', 'voucherNumber voucherType voucherDate totalAmount')
    .populate('branch', 'name code')
    .populate('createdBy', 'name email')
    .populate('submittedBy', 'name email')
    .populate('approvedBy', 'name email');
}

async function computeLogAgeAndStandardSnapshot(companyId, flockDoc, dateKey) {
  const ageInfo = computeFlockAgeFromCalendarDates(flockDoc?.placementDate, dateKey);
  const standardSnapshot = await resolveMatchedBreedStandard({
    companyId,
    breedDocOrId: flockDoc?.breed || null,
    curveAgeWeek: ageInfo?.curveAgeWeek || null,
  });
  return {
    ageInfo,
    flockAgeDays: ageInfo?.totalDays !== null && ageInfo?.totalDays >= 0 ? ageInfo.totalDays : null,
    flockAgeWeeks: ageInfo?.weeks ?? null,
    flockAgeRemDays: ageInfo?.days ?? null,
    curveAgeWeek: ageInfo?.curveAgeWeek ?? null,
    standardSnapshot,
  };
}

async function attachPerformanceComparisons(companyId, logDocs) {
  if (!Array.isArray(logDocs) || logDocs.length === 0) return [];

  const logIds = logDocs.map((d) => d._id).filter(Boolean);
  const flockIds = Array.from(
    new Set(logDocs.map((d) => String(d.flock?._id || d.flock || '')).filter((id) => isValidObjectId(id)))
  );
  const breedIds = Array.from(
    new Set(
      logDocs
        .map((d) => String(d.flock?.breed?._id || d.flock?.breed || ''))
        .filter((id) => isValidObjectId(id))
    )
  );
  const maxLogDateKey = logDocs.reduce(
    (maxKey, d) => (d.logDateKey && d.logDateKey > maxKey ? d.logDateKey : maxKey),
    '0000-00-00'
  );

  const [eggGradings, approvedMortalityLogs, curveDocs] = await Promise.all([
    logIds.length > 0
      ? BreederEggGrading.find({ company: companyId, dailyLog: { $in: logIds } })
          .sort({ status: 1, updatedAt: -1 })
          .select('dailyLog totalEggs hatchingEggs commercialTableEggs crackedEggs wasteEggs status')
          .lean()
      : [],
    flockIds.length > 0
      ? BreederDailyLog.find({
          company: companyId,
          flock: { $in: flockIds },
          status: 'approved',
          logDateKey: { $lte: maxLogDateKey },
        })
          .select('_id flock logDateKey mortalityFemale mortalityMale')
          .lean()
      : [],
    breedIds.length > 0
      ? BreederBreedStandardCurve.find({
          company: companyId,
          breed: { $in: breedIds },
        })
          .select('_id breed ageWeek stdHdpPct stdHatchableEggPct stdCumMortalityPct updatedAt')
          .lean()
      : [],
  ]);

  const gradingByLogId = new Map();
  for (const g of eggGradings) {
    const key = String(g.dailyLog);
    const prev = gradingByLogId.get(key);
    if (!prev || (prev.status !== 'approved' && g.status === 'approved')) {
      gradingByLogId.set(key, g);
    }
  }

  const curveMap = new Map();
  for (const c of curveDocs) {
    curveMap.set(`${String(c.breed)}::${Number(c.ageWeek)}`, c);
  }

  const mortalityLogsByFlock = new Map();
  for (const m of approvedMortalityLogs) {
    const fKey = String(m.flock);
    if (!mortalityLogsByFlock.has(fKey)) mortalityLogsByFlock.set(fKey, []);
    mortalityLogsByFlock.get(fKey).push(m);
  }

  const enriched = [];
  for (const doc of logDocs) {
    const flockObj = doc.flock && typeof doc.flock === 'object' ? doc.flock : null;
    const flockIdStr = String(flockObj?._id || doc.flock || '');
    const housingDate = flockObj?.placementDate || null;
    let ageInfo = housingDate ? computeFlockAgeFromCalendarDates(housingDate, doc.logDateKey) : null;

    if (!ageInfo && doc.flockAgeWeeks !== null && doc.flockAgeWeeks !== undefined) {
      const w = Number(doc.flockAgeWeeks);
      const r = Number(doc.flockAgeRemDays || 0);
      ageInfo = {
        totalDays: doc.flockAgeDays ?? w * 7 + r,
        weeks: w,
        days: r,
        curveAgeWeek: doc.curveAgeWeek ?? w + 1,
        label: `${w}w ${r}d`,
        fullLabel: `${w} Week${w === 1 ? '' : 's'} ${r} Day${r === 1 ? '' : 's'}`,
        reference: 'stored_snapshot',
      };
    }

    // Reproducibility rule: approved logs retain their captured standardSnapshot even if the curve is edited later
    let effectiveSnapshot = null;
    if (doc.status === 'approved' && doc.standardSnapshot?.capturedAt) {
      effectiveSnapshot = doc.standardSnapshot;
    } else {
      effectiveSnapshot = await resolveMatchedBreedStandard({
        companyId,
        breedDocOrId: flockObj?.breed || doc.standardSnapshot?.breedId || null,
        curveAgeWeek: ageInfo?.curveAgeWeek || doc.curveAgeWeek || null,
        prefetchedCurveMap: curveMap,
      });
    }

    // Cumulative mortality across approved logs up to logDateKey (plus this entry if draft/pending)
    const flockMorts = mortalityLogsByFlock.get(flockIdStr) || [];
    let cumMort = 0;
    let currentAlreadyInApproved = false;
    for (const m of flockMorts) {
      if (m.logDateKey <= doc.logDateKey) {
        cumMort += Number(m.mortalityFemale || 0) + Number(m.mortalityMale || 0);
        if (String(m._id) === String(doc._id)) currentAlreadyInApproved = true;
      }
    }
    if (!currentAlreadyInApproved) {
      cumMort += Number(doc.mortalityFemale || 0) + Number(doc.mortalityMale || 0);
    }

    const flockOpeningBirds = flockObj
      ? Number(flockObj.openingFemaleCount || 0) + Number(flockObj.openingMaleCount || 0)
      : Number(doc.openingFemale || 0) + Number(doc.openingMale || 0);

    const standardComparison = buildDailyPerformanceComparison({
      logDoc: doc,
      standardSnapshot: effectiveSnapshot,
      ageInfo,
      eggGradingDoc: gradingByLogId.get(String(doc._id)) || null,
      cumulativeMortalityBirds: cumMort,
      flockOpeningBirds,
    });

    enriched.push({
      ...doc,
      flockAge: ageInfo,
      standardComparison,
    });
  }

  return enriched;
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

export async function listFlockOptionsForDailyLog(companyId, filters = {}) {
  const query = { company: companyId, status: 'active' };
  const shedId = filters.shedId || filters.shed_id || filters.shed;
  if (shedId) {
    if (!isValidObjectId(shedId)) {
      throw createServiceError('Invalid shed ID filter.', 'INVALID_ID', 400);
    }
    query.$or = [{ shed: shedId }, { 'currentSheds.shed': shedId }];
  } else if (filters.branchId && isValidObjectId(filters.branchId)) {
    query.branch = filters.branchId;
  }

  const flocks = await BreederFlock.find(query)
    .select(
      '_id branch shed currentSheds flockCode flockName placementDate breed openingFemaleCount openingMaleCount liveFemaleCount liveMaleCount lifecycleStage birdStage status'
    )
    .populate('shed', 'shedCode shedName')
    .populate('breed', 'breedCode breedName')
    .sort({ placementDate: -1, flockCode: 1 })
    .lean();

  return { flocks };
}

export async function getOpeningBirdCounts(companyId, { shedId, flockId, logDate } = {}) {
  const { shedDoc, flockDoc } = await validateShedAndFlock(companyId, shedId, flockId);
  const dateKey = logDate ? parseEntryDate(logDate).dateKey : formatLocalDateKey(new Date());
  const counts = await resolveOpeningCountsInternal(companyId, shedDoc, flockDoc, dateKey);
  const birdStage = resolveFlockStageOnDate(flockDoc, dateKey);
  const { ageInfo, standardSnapshot } = await computeLogAgeAndStandardSnapshot(companyId, flockDoc, dateKey);

  return {
    shedId: shedDoc._id,
    flockId: flockDoc._id,
    logDateKey: dateKey,
    birdStage,
    housingDateKey: ageInfo?.housingDateKey || null,
    flockAge: ageInfo,
    breed: flockDoc.breed
      ? {
          _id: flockDoc.breed._id,
          breedCode: flockDoc.breed.breedCode,
          breedName: flockDoc.breed.breedName,
        }
      : null,
    breedStandard: standardSnapshot,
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

  if (filters.birdStage && DAILY_BIRD_STAGES.includes(filters.birdStage)) {
    query.birdStage = filters.birdStage;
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

  const cullingMatch = {
    ...query,
    company: new mongoose.Types.ObjectId(companyId),
  };
  if (cullingMatch.branch) cullingMatch.branch = new mongoose.Types.ObjectId(cullingMatch.branch);
  if (cullingMatch.shed) cullingMatch.shed = new mongoose.Types.ObjectId(cullingMatch.shed);
  if (cullingMatch.flock) cullingMatch.flock = new mongoose.Types.ObjectId(cullingMatch.flock);

  const [logs, total, draftCount, pendingCount, approvedCount, stageTotals, cullingAgg] = await Promise.all([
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
    BreederFlock.aggregate([
      { $match: { company: new mongoose.Types.ObjectId(companyId), status: 'active' } },
      {
        $project: {
          stage: {
            $ifNull: [
              '$birdStage',
              {
                $cond: [
                  { $eq: ['$lifecycleStage', 'Growing'] },
                  'Growing',
                  {
                    $cond: [
                      { $in: ['$lifecycleStage', ['Laying', 'Pre-Lay', 'Production / Laying', 'Depleting']] },
                      'Layering',
                      'Brooding',
                    ],
                  },
                ],
              },
            ],
          },
          liveFemale: { $ifNull: ['$liveFemaleCount', 0] },
          liveMale: { $ifNull: ['$liveMaleCount', 0] },
        },
      },
      {
        $group: {
          _id: '$stage',
          flocks: { $sum: 1 },
          liveBirds: { $sum: { $add: ['$liveFemale', '$liveMale'] } },
        },
      },
    ]),
    BreederDailyLog.aggregate([
      { $match: cullingMatch },
      {
        $group: {
          _id: {
            stage: { $ifNull: ['$birdStage', 'Brooding'] },
            disposition: { $ifNull: ['$cullingDisposition', ''] },
          },
          female: { $sum: { $ifNull: ['$cullingFemale', 0] } },
          male: { $sum: { $ifNull: ['$cullingMale', 0] } },
        },
      },
    ]),
  ]);

  const stageSummary = { Brooding: 0, Growing: 0, Layering: 0 };
  for (const row of stageTotals) {
    if (stageSummary[row._id] !== undefined) {
      stageSummary[row._id] = row.liveBirds;
    }
  }

  const makeEmptyStageCull = () => ({ female: 0, male: 0, total: 0, sold: 0, deadDisposal: 0, other: 0 });
  const cullingSummaryByStage = {
    Brooding: makeEmptyStageCull(),
    Growing: makeEmptyStageCull(),
    Layering: makeEmptyStageCull(),
    total: { female: 0, male: 0, total: 0, sold: 0, deadDisposal: 0, other: 0 },
  };
  for (const row of cullingAgg) {
    const st = DAILY_BIRD_STAGES.includes(row._id?.stage) ? row._id.stage : 'Brooding';
    const disp = String(row._id?.disposition || '');
    const f = Number(row.female || 0);
    const m = Number(row.male || 0);
    const t = f + m;
    const bucket = cullingSummaryByStage[st];
    bucket.female += f;
    bucket.male += m;
    bucket.total += t;
    cullingSummaryByStage.total.female += f;
    cullingSummaryByStage.total.male += m;
    cullingSummaryByStage.total.total += t;
    if (disp === 'Sold') {
      bucket.sold += t;
      cullingSummaryByStage.total.sold += t;
    } else if (disp === 'Dead' || disp === 'Disposal') {
      bucket.deadDisposal += t;
      cullingSummaryByStage.total.deadDisposal += t;
    } else if (t > 0) {
      bucket.other += t;
      cullingSummaryByStage.total.other += t;
    }
  }

  const enrichedLogs = await attachPerformanceComparisons(companyId, logs);

  return {
    logs: enrichedLogs,
    stats: {
      total: draftCount + pendingCount + approvedCount,
      draft: draftCount,
      pendingApproval: pendingCount,
      approved: approvedCount,
    },
    stageSummary,
    cullingSummaryByStage,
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
  const [enriched] = await attachPerformanceComparisons(companyId, [doc]);
  return enriched;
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

  rejectUnsupportedGeneralOutflows(payload);

  const hasExplicitOpenF =
    payload.openingFemale !== undefined && payload.openingFemale !== null && payload.openingFemale !== '';
  const hasExplicitOpenM =
    payload.openingMale !== undefined && payload.openingMale !== null && payload.openingMale !== '';

  let resolvedOpen = null;
  if (!hasExplicitOpenF || !hasExplicitOpenM) {
    resolvedOpen = await resolveOpeningCountsInternal(companyId, shedDoc, flockDoc, dateKey);
  }

  const birdStage = normalizeDailyBirdStage(payload.birdStage ?? payload.bird_stage, flockDoc, dateKey);
  const counts = validateAndComputeCounts({
    openingFemale: hasExplicitOpenF ? payload.openingFemale : resolvedOpen.openingFemale,
    openingMale: hasExplicitOpenM ? payload.openingMale : resolvedOpen.openingMale,
    additionsFemale: payload.additionsFemale,
    additionsMale: payload.additionsMale,
    mortalityFemale: payload.mortalityFemale,
    mortalityMale: payload.mortalityMale,
    cullingFemale: payload.cullingFemale,
    cullingMale: payload.cullingMale,
    birdStage,
  });

  const cullAndWeight = await validateCullingAndWeight(companyId, payload, {
    birdStage,
    cullingFemale: counts.cullingFemale,
    cullingMale: counts.cullingMale,
  });
  const waterAndClimate = validateWaterAndClimate(payload);
  const ageAndStd = await computeLogAgeAndStandardSnapshot(companyId, flockDoc, dateKey);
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
        birdStage,
        ...counts,
        ...cullAndWeight,
        ...waterAndClimate,
        flockAgeDays: ageAndStd.flockAgeDays,
        flockAgeWeeks: ageAndStd.flockAgeWeeks,
        flockAgeRemDays: ageAndStd.flockAgeRemDays,
        curveAgeWeek: ageAndStd.curveAgeWeek,
        standardSnapshot: ageAndStd.standardSnapshot,
        birdMovementApplied: false,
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

  rejectUnsupportedGeneralOutflows(payload);

  const birdStage = normalizeDailyBirdStage(
    payload.birdStage !== undefined ? payload.birdStage : payload.bird_stage !== undefined ? payload.bird_stage : doc.birdStage,
    flockDoc,
    nextDate.dateKey
  );

  const counts = validateAndComputeCounts({
    openingFemale: payload.openingFemale !== undefined ? payload.openingFemale : doc.openingFemale,
    openingMale: payload.openingMale !== undefined ? payload.openingMale : doc.openingMale,
    additionsFemale: payload.additionsFemale !== undefined ? payload.additionsFemale : doc.additionsFemale,
    additionsMale: payload.additionsMale !== undefined ? payload.additionsMale : doc.additionsMale,
    mortalityFemale: payload.mortalityFemale !== undefined ? payload.mortalityFemale : doc.mortalityFemale,
    mortalityMale: payload.mortalityMale !== undefined ? payload.mortalityMale : doc.mortalityMale,
    cullingFemale: payload.cullingFemale !== undefined ? payload.cullingFemale : doc.cullingFemale,
    cullingMale: payload.cullingMale !== undefined ? payload.cullingMale : doc.cullingMale,
    birdStage,
  });

  const cullAndWeight = await validateCullingAndWeight(
    companyId,
    {
      cullingDisposition: payload.cullingDisposition !== undefined ? payload.cullingDisposition : doc.cullingDisposition,
      avgFemaleWeightGrams:
        payload.avgFemaleWeightGrams !== undefined ? payload.avgFemaleWeightGrams : doc.avgFemaleWeightGrams,
      avgMaleWeightGrams:
        payload.avgMaleWeightGrams !== undefined ? payload.avgMaleWeightGrams : doc.avgMaleWeightGrams,
    },
    {
      birdStage,
      cullingFemale: counts.cullingFemale,
      cullingMale: counts.cullingMale,
    }
  );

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
  doc.birdStage = birdStage;
  doc.branch = shedDoc.branch || flockDoc.branch || null;
  doc.openingFemale = counts.openingFemale;
  doc.openingMale = counts.openingMale;
  doc.additionsFemale = counts.additionsFemale;
  doc.additionsMale = counts.additionsMale;
  doc.mortalityFemale = counts.mortalityFemale;
  doc.mortalityMale = counts.mortalityMale;
  doc.cullingFemale = counts.cullingFemale;
  doc.cullingMale = counts.cullingMale;
  doc.salesFemale = counts.salesFemale;
  doc.salesMale = counts.salesMale;
  doc.transfersOutFemale = counts.transfersOutFemale;
  doc.transfersOutMale = counts.transfersOutMale;
  doc.closingFemale = counts.closingFemale;
  doc.closingMale = counts.closingMale;
  doc.cullingDisposition = cullAndWeight.cullingDisposition;
  doc.culledSaleVoucher = cullAndWeight.culledSaleVoucher;
  doc.culledSaleRef = cullAndWeight.culledSaleRef;
  doc.avgFemaleWeightGrams = cullAndWeight.avgFemaleWeightGrams;
  doc.avgMaleWeightGrams = cullAndWeight.avgMaleWeightGrams;
  doc.waterIntake = waterAndClimate.waterIntake;
  doc.waterUnit = waterAndClimate.waterUnit;
  doc.minTemp = waterAndClimate.minTemp;
  doc.maxTemp = waterAndClimate.maxTemp;
  doc.tempUnit = waterAndClimate.tempUnit;
  const updatedAgeAndStd = await computeLogAgeAndStandardSnapshot(companyId, flockDoc, nextDate.dateKey);
  doc.flockAgeDays = updatedAgeAndStd.flockAgeDays;
  doc.flockAgeWeeks = updatedAgeAndStd.flockAgeWeeks;
  doc.flockAgeRemDays = updatedAgeAndStd.flockAgeRemDays;
  doc.curveAgeWeek = updatedAgeAndStd.curveAgeWeek;
  doc.standardSnapshot = updatedAgeAndStd.standardSnapshot;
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
    additionsFemale: doc.additionsFemale,
    additionsMale: doc.additionsMale,
    mortalityFemale: doc.mortalityFemale,
    mortalityMale: doc.mortalityMale,
    cullingFemale: doc.cullingFemale,
    cullingMale: doc.cullingMale,
    birdStage: doc.birdStage,
  });

  await validateCullingAndWeight(
    companyId,
    {
      cullingDisposition: doc.cullingDisposition,
      avgFemaleWeightGrams: doc.avgFemaleWeightGrams,
      avgMaleWeightGrams: doc.avgMaleWeightGrams,
    },
    {
      birdStage: doc.birdStage,
      cullingFemale: counts.cullingFemale,
      cullingMale: counts.cullingMale,
    }
  );

  const oldSnapshot = doc.toObject();
  const shouldApplyMovement = !doc.birdMovementApplied;
  const approvedAgeAndStd = await computeLogAgeAndStandardSnapshot(companyId, flockDoc, doc.logDateKey);

  doc.closingFemale = counts.closingFemale;
  doc.closingMale = counts.closingMale;
  doc.flockAgeDays = approvedAgeAndStd.flockAgeDays;
  doc.flockAgeWeeks = approvedAgeAndStd.flockAgeWeeks;
  doc.flockAgeRemDays = approvedAgeAndStd.flockAgeRemDays;
  doc.curveAgeWeek = approvedAgeAndStd.curveAgeWeek;
  doc.standardSnapshot = approvedAgeAndStd.standardSnapshot;
  doc.status = 'approved';
  doc.birdMovementApplied = true;
  doc.approvedBy = userId || null;
  doc.approvedAt = new Date();
  doc.updatedBy = userId || null;
  await doc.save();

  // Synchronize live bird counts on the linked Flock master ONCE per daily log (no double counting)
  if (shouldApplyMovement) {
    const femaleDelta = counts.additionsFemale - (counts.mortalityFemale + counts.cullingFemale);
    const maleDelta = counts.additionsMale - (counts.mortalityMale + counts.cullingMale);

    if (femaleDelta !== 0 || maleDelta !== 0) {
      const nextLiveFemale = Math.max(0, Number(flockDoc.liveFemaleCount || 0) + femaleDelta);
      const nextLiveMale = Math.max(0, Number(flockDoc.liveMaleCount || 0) + maleDelta);
      flockDoc.liveFemaleCount = nextLiveFemale;
      flockDoc.liveMaleCount = nextLiveMale;

      if (Array.isArray(flockDoc.currentSheds)) {
        const alloc = flockDoc.currentSheds.find((s) => String(s.shed) === String(doc.shed));
        if (alloc) {
          alloc.femaleCount = Math.max(0, Number(alloc.femaleCount || 0) + femaleDelta);
          alloc.maleCount = Math.max(0, Number(alloc.maleCount || 0) + maleDelta);
        }
      }
      await flockDoc.save();
    }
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
  if (doc.status === 'pending_approval') {
    throw createServiceError(
      'Pending approval daily shed performance logs cannot be deleted.',
      'PENDING_APPROVAL_LOCKED',
      409
    );
  }

  const [linkedGrading, linkedFeed] = await Promise.all([
    BreederEggGrading.exists({ company: companyId, dailyLog: doc._id }),
    BreederShedFeedDetail.exists({ company: companyId, dailyLog: doc._id }),
  ]);
  if (linkedGrading || linkedFeed) {
    throw createServiceError(
      'This Daily Shed Performance record cannot be deleted because it is linked to Feed Detail or Egg Grading records.',
      'DAILY_LOG_IN_USE',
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
