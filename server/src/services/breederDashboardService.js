import mongoose from 'mongoose';
import BreederUnitConfig from '../models/BreederUnitConfig.js';
import BreederShed from '../models/BreederShed.js';
import BreederFlock from '../models/BreederFlock.js';
import BreederBreedStandardCurve from '../models/BreederBreedStandardCurve.js';
import { computeFlockAgeFromCalendarDates } from '../utils/breederAgeAndCurve.js';

const { Types } = mongoose;

function createServiceError(message, code = 'BREEDER_DASHBOARD_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

export function formatLocalDateKey(dateInput) {
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayLocalDateKey() {
  return formatLocalDateKey(new Date());
}

export function parseSelectedDateParam(dateStr) {
  const raw = String(dateStr || '').trim();
  const target = raw || getTodayLocalDateKey();

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(target);
  if (!match) {
    throw createServiceError('Invalid date format. Expected YYYY-MM-DD.', 'VALIDATION_ERROR', 400);
  }

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const check = new Date(year, month - 1, day, 12, 0, 0, 0);

  if (
    Number.isNaN(check.getTime()) ||
    check.getFullYear() !== year ||
    check.getMonth() !== month - 1 ||
    check.getDate() !== day
  ) {
    throw createServiceError('Invalid calendar date specified.', 'VALIDATION_ERROR', 400);
  }

  return target;
}

export function getLocalDayBounds(dateKey) {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  return {
    start: new Date(y, m - 1, d, 0, 0, 0, 0),
    end: new Date(y, m - 1, d, 23, 59, 59, 999),
  };
}

export function shiftDateKey(dateKey, deltaDays) {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, m - 1, d + deltaDays, 12, 0, 0, 0);
  return formatLocalDateKey(dt);
}

export function formatShortLabel(dateKey) {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

export function formatFullDateLabel(dateKey) {
  const [y, m, d] = dateKey.split('-').map((n) => Number.parseInt(n, 10));
  const dt = new Date(y, m - 1, d, 12, 0, 0, 0);
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

/**
 * Computes age in completed biological weeks (1-indexed) on targetEndDate
 * using hatchDate when present, otherwise placementDate.
 */
export function computeFlockAgeWeeks(flock, targetEndDate) {
  const refRaw = flock?.hatchDate || flock?.placementDate;
  const age = computeFlockAgeFromCalendarDates(refRaw, targetEndDate);
  return age?.curveAgeWeek ?? null;
}

export function resolveBreedStandardForWeek(breedDoc, ageWeeks, curveMap = null) {
  if (!breedDoc || !ageWeeks) {
    return { configured: false, stdHenDayPct: null };
  }
  const breedId = breedDoc._id ? String(breedDoc._id) : String(breedDoc);
  if (curveMap instanceof Map) {
    const curve = curveMap.get(`${breedId}::${Number(ageWeeks)}`);
    if (curve && curve.stdHdpPct !== undefined && curve.stdHdpPct !== null) {
      const pct = Number(curve.stdHdpPct);
      if (Number.isFinite(pct)) {
        return { configured: true, stdHenDayPct: Number(pct.toFixed(2)) };
      }
    }
  }
  if (!Array.isArray(breedDoc.weeklyStandards)) {
    return { configured: false, stdHenDayPct: null };
  }
  const match = breedDoc.weeklyStandards.find((row) => Number(row.weekNumber) === Number(ageWeeks));
  if (!match || match.stdHenDayPct === undefined || match.stdHenDayPct === null) {
    return { configured: false, stdHenDayPct: null };
  }
  const pct = Number(match.stdHenDayPct);
  if (!Number.isFinite(pct)) {
    return { configured: false, stdHenDayPct: null };
  }
  return { configured: true, stdHenDayPct: Number(pct.toFixed(2)) };
}

/**
 * Strict Female-only HDP % formula:
 * Average Live Hens = (Opening Live Hens + Closing Live Hens) / 2
 * HDP % = (Total Eggs Produced / Average Live Hens) * 100
 * Never substitutes male counts or zero denominators silently.
 */
export function calculateHdpMetrics({ totalEggs, openingLiveHens, closingLiveHens }) {
  const hasOpening =
    openingLiveHens !== null &&
    openingLiveHens !== undefined &&
    Number.isFinite(Number(openingLiveHens));
  const hasClosing =
    closingLiveHens !== null &&
    closingLiveHens !== undefined &&
    Number.isFinite(Number(closingLiveHens));

  if (!hasOpening || !hasClosing) {
    return {
      openingLiveHens: hasOpening ? Number(openingLiveHens) : null,
      closingLiveHens: hasClosing ? Number(closingLiveHens) : null,
      averageLiveHens: null,
      hdpPct: null,
      status: 'unavailable',
      reason: 'Opening and closing live hen counts for the date are not available.',
    };
  }

  const openNum = Number(openingLiveHens);
  const closeNum = Number(closingLiveHens);
  const avg = (openNum + closeNum) / 2;

  if (avg <= 0) {
    return {
      openingLiveHens: openNum,
      closingLiveHens: closeNum,
      averageLiveHens: 0,
      hdpPct: null,
      status: 'zero_denominator',
      reason: 'Average live hens is zero for the selected date.',
    };
  }

  const eggsNum = Number.isFinite(Number(totalEggs)) ? Number(totalEggs) : 0;
  return {
    openingLiveHens: openNum,
    closingLiveHens: closeNum,
    averageLiveHens: Number(avg.toFixed(2)),
    hdpPct: Number(((eggsNum / avg) * 100).toFixed(2)),
    status: 'calculated',
    reason: null,
  };
}

async function getExistingCollection(collectionName) {
  const db = mongoose.connection?.db;
  if (!db) return null;
  const cols = await db.listCollections({ name: collectionName }).toArray();
  if (!cols || cols.length === 0) return null;
  return db.collection(collectionName);
}

function toFiniteNumberOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function extractDailyLogMetrics(doc) {
  const mortalityFemale = Math.max(0, Number(doc?.mortalityFemale ?? doc?.femaleMortality ?? 0) || 0);
  const mortalityMale = Math.max(0, Number(doc?.mortalityMale ?? doc?.maleMortality ?? 0) || 0);
  const cullingFemale = Math.max(0, Number(doc?.cullingFemale ?? doc?.femaleCulling ?? 0) || 0);

  const openingFemale = toFiniteNumberOrNull(
    doc?.openingFemale ?? doc?.openingLiveHens ?? doc?.openingFemaleCount
  );
  const explicitClosingFemale = toFiniteNumberOrNull(
    doc?.closingFemale ?? doc?.closingLiveHens ?? doc?.closingFemaleCount
  );
  const closingFemale =
    explicitClosingFemale !== null
      ? Math.max(0, explicitClosingFemale)
      : openingFemale !== null
      ? Math.max(0, openingFemale - mortalityFemale - cullingFemale)
      : null;

  let feedKg = toFiniteNumberOrNull(doc?.totalFeedKg ?? doc?.feedConsumedKg);
  if (feedKg === null && Array.isArray(doc?.feedIssuedItems)) {
    feedKg = doc.feedIssuedItems.reduce((sum, item) => sum + Math.max(0, Number(item?.quantityKg || 0) || 0), 0);
  }

  return {
    flockId: doc?.flock ? String(doc.flock) : null,
    openingFemale,
    closingFemale,
    mortalityFemale,
    mortalityMale,
    feedKg: Math.max(0, feedKg || 0),
    hasFeedValue: feedKg !== null,
  };
}

function extractEggCollectionMetrics(doc) {
  const g = doc?.grades && typeof doc.grades === 'object' ? doc.grades : {};
  const hatchingEggs = Math.max(
    0,
    Number(g.hatchingSettable ?? g.hatchingEggs ?? doc?.hatchingEggs ?? 0) || 0
  );
  const commercialEggs = Math.max(
    0,
    (Number(g.commercial ?? g.tableEggs ?? doc?.commercialEggs ?? doc?.tableEggs ?? 0) || 0) +
      (Number(g.undersize ?? 0) || 0) +
      (Number(g.oversize ?? 0) || 0)
  );
  const crackedEggs = Math.max(0, Number(g.cracked ?? doc?.crackedEggs ?? 0) || 0);
  const wasteEggs = Math.max(
    0,
    (Number(g.waste ?? doc?.wasteEggs ?? 0) || 0) +
      (Number(g.dirty ?? 0) || 0) +
      (Number(g.floorEggs ?? 0) || 0) +
      (Number(g.cullRejects ?? 0) || 0)
  );

  const sumByCategory = hatchingEggs + commercialEggs + crackedEggs + wasteEggs;
  const totalRaw = toFiniteNumberOrNull(doc?.totalEggsCollected ?? doc?.totalEggs);
  const totalEggs = totalRaw !== null ? Math.max(0, totalRaw) : sumByCategory;

  return {
    flockId: doc?.flock ? String(doc.flock) : null,
    hatchingEggs,
    commercialEggs,
    crackedEggs,
    wasteEggs,
    totalEggs,
  };
}

/**
 * Aggregated analytics payload for the MPWPCL Breeder Home Dashboard.
 * Reads real MongoDB records under the company & global Breeder Unit scope.
 */
export async function getBreederHomeDashboard(companyId, options = {}) {
  if (!Types.ObjectId.isValid(companyId)) {
    throw createServiceError('Invalid company ID.', 'INVALID_ID', 400);
  }

  const selectedDateKey = parseSelectedDateParam(options.date);
  const parsedRange = Number.parseInt(options.rangeDays, 10);
  const rangeDays = [7, 14, 30].includes(parsedRange) ? parsedRange : 14;
  const rangeFromKey = shiftDateKey(selectedDateKey, -(rangeDays - 1));

  const selectedBounds = getLocalDayBounds(selectedDateKey);
  const rangeFromBounds = getLocalDayBounds(rangeFromKey);
  const companyObjId = new Types.ObjectId(companyId);

  const [unitConfig, shedDocs, activeFlockDocs, totalFlockCount, curveDocs, dailyCol, eggCol] = await Promise.all([
    BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT', company: companyId })
      .populate('branch', 'name code')
      .lean(),
    BreederShed.find({ company: companyId }).select('status capacityBirds').lean(),
    BreederFlock.find({ company: companyId, status: 'active' })
      .populate('breed', 'breedCode breedName speciesCategory layStartWeek peakLayWeek depletionWeek weeklyStandards')
      .lean(),
    BreederFlock.countDocuments({ company: companyId }),
    BreederBreedStandardCurve.find({ company: companyId })
      .select('breed ageWeek stdHdpPct stdHatchableEggPct stdCumMortalityPct')
      .lean(),
    getExistingCollection('breeder_daily_logs'),
    getExistingCollection('breeder_egg_collections'),
  ]);

  const curveMap = new Map();
  for (const c of curveDocs) {
    if (c.breed && c.ageWeek) {
      curveMap.set(`${String(c.breed)}::${Number(c.ageWeek)}`, c);
    }
  }

  // 1. Shed & Flock & Live Bird KPIs
  const activeSheds = shedDocs.filter((s) => s.status === 'active').length;
  const activeFlocks = activeFlockDocs.length;
  const activeFlockIdSet = new Set(activeFlockDocs.map((f) => String(f._id)));

  let liveFemaleBirds = 0;
  let liveMaleBirds = 0;
  let flocksWithLiveCounts = 0;

  for (const flock of activeFlockDocs) {
    // Use updated live counts directly when stored; never override updated live counts with opening counts.
    const hasUpdatedLiveFemale = flock.liveFemaleCount !== undefined && flock.liveFemaleCount !== null;
    const hasUpdatedLiveMale = flock.liveMaleCount !== undefined && flock.liveMaleCount !== null;
    if (hasUpdatedLiveFemale || hasUpdatedLiveMale) {
      flocksWithLiveCounts += 1;
      liveFemaleBirds += Math.max(0, Number(flock.liveFemaleCount || 0));
      liveMaleBirds += Math.max(0, Number(flock.liveMaleCount || 0));
    }
  }
  const totalLiveBirds = liveFemaleBirds + liveMaleBirds;

  // 2. Query Daily Shed Performance & Egg Grading records in [rangeFrom .. selectedDate] when collections exist
  let dailyLogDocs = [];
  if (dailyCol) {
    dailyLogDocs = await dailyCol
      .find({
        company: { $in: [companyObjId, String(companyId)] },
        logDate: { $gte: rangeFromBounds.start, $lte: selectedBounds.end },
        status: { $nin: ['cancelled', 'rejected', 'draft', 'pending_approval'] },
      })
      .toArray();
  }

  let eggCollectionDocs = [];
  if (eggCol) {
    eggCollectionDocs = await eggCol
      .find({
        company: { $in: [companyObjId, String(companyId)] },
        collectionDate: { $gte: rangeFromBounds.start, $lte: selectedBounds.end },
        status: { $nin: ['cancelled', 'rejected', 'draft', 'pending_approval'] },
      })
      .toArray();
  }

  // Bucket daily records by local YYYY-MM-DD and flock
  const dailyBucketByDate = new Map();
  const dailyByDateAndFlock = new Map();

  for (const doc of dailyLogDocs) {
    const dk = formatLocalDateKey(doc.logDate);
    if (!dk) continue;
    const m = extractDailyLogMetrics(doc);

    if (!dailyBucketByDate.has(dk)) {
      dailyBucketByDate.set(dk, {
        logCount: 0,
        mortalityFemale: 0,
        mortalityMale: 0,
        activeFlockFeedKg: 0,
        activeFeedLogCount: 0,
        openingFemaleSum: 0,
        closingFemaleSum: 0,
        hasHenPairCount: 0,
      });
    }
    const bucket = dailyBucketByDate.get(dk);
    bucket.logCount += 1;
    bucket.mortalityFemale += m.mortalityFemale;
    bucket.mortalityMale += m.mortalityMale;

    // Aggregate feed across relevant active flock batches only
    if (m.flockId && activeFlockIdSet.has(m.flockId) && m.hasFeedValue) {
      bucket.activeFlockFeedKg += m.feedKg;
      bucket.activeFeedLogCount += 1;
    }

    if (m.openingFemale !== null && m.closingFemale !== null) {
      bucket.openingFemaleSum += m.openingFemale;
      bucket.closingFemaleSum += m.closingFemale;
      bucket.hasHenPairCount += 1;
    }

    if (m.flockId) {
      const fKey = `${dk}::${m.flockId}`;
      if (!dailyByDateAndFlock.has(fKey)) {
        dailyByDateAndFlock.set(fKey, {
          openingFemaleSum: 0,
          closingFemaleSum: 0,
          hasHenPairCount: 0,
        });
      }
      const fb = dailyByDateAndFlock.get(fKey);
      if (m.openingFemale !== null && m.closingFemale !== null) {
        fb.openingFemaleSum += m.openingFemale;
        fb.closingFemaleSum += m.closingFemale;
        fb.hasHenPairCount += 1;
      }
    }
  }

  const eggBucketByDate = new Map();
  const eggByDateAndFlock = new Map();

  for (const doc of eggCollectionDocs) {
    const dk = formatLocalDateKey(doc.collectionDate);
    if (!dk) continue;
    const e = extractEggCollectionMetrics(doc);

    if (!eggBucketByDate.has(dk)) {
      eggBucketByDate.set(dk, {
        collectionCount: 0,
        hatchingEggs: 0,
        commercialEggs: 0,
        crackedEggs: 0,
        wasteEggs: 0,
        totalEggs: 0,
      });
    }
    const eb = eggBucketByDate.get(dk);
    eb.collectionCount += 1;
    eb.hatchingEggs += e.hatchingEggs;
    eb.commercialEggs += e.commercialEggs;
    eb.crackedEggs += e.crackedEggs;
    eb.wasteEggs += e.wasteEggs;
    eb.totalEggs += e.totalEggs;

    if (e.flockId) {
      const fKey = `${dk}::${e.flockId}`;
      eggByDateAndFlock.set(fKey, (eggByDateAndFlock.get(fKey) || 0) + e.totalEggs);
    }
  }

  // 3. Compute Selected Date Daily Metrics
  const selectedDailyBucket = dailyBucketByDate.get(selectedDateKey) || null;
  const selectedEggBucket = eggBucketByDate.get(selectedDateKey) || null;

  const totalEggsSelected = selectedEggBucket ? selectedEggBucket.totalEggs : 0;
  const hdpSelected = calculateHdpMetrics({
    totalEggs: totalEggsSelected,
    openingLiveHens:
      selectedDailyBucket && selectedDailyBucket.hasHenPairCount > 0
        ? selectedDailyBucket.openingFemaleSum
        : null,
    closingLiveHens:
      selectedDailyBucket && selectedDailyBucket.hasHenPairCount > 0
        ? selectedDailyBucket.closingFemaleSum
        : null,
  });

  const femaleMortalitySelected = selectedDailyBucket ? selectedDailyBucket.mortalityFemale : 0;
  const maleMortalitySelected = selectedDailyBucket ? selectedDailyBucket.mortalityMale : 0;
  const feedConsumedKgSelected = selectedDailyBucket
    ? Number(selectedDailyBucket.activeFlockFeedKg.toFixed(2))
    : 0;

  // 4. Build Trends across Date Range
  const dateKeys = [];
  for (let i = 0; i < rangeDays; i += 1) {
    dateKeys.push(shiftDateKey(rangeFromKey, i));
  }

  const eggProductionTrend = dateKeys.map((dk) => {
    const eb = eggBucketByDate.get(dk);
    return {
      date: dk,
      label: formatShortLabel(dk),
      fullLabel: formatFullDateLabel(dk),
      totalEggs: eb ? eb.totalEggs : 0,
      hatchingEggs: eb ? eb.hatchingEggs : 0,
      commercialEggs: eb ? eb.commercialEggs : 0,
      crackedEggs: eb ? eb.crackedEggs : 0,
      wasteEggs: eb ? eb.wasteEggs : 0,
      hasRecords: Boolean(eb && eb.collectionCount > 0),
    };
  });

  const mortalityTrend = dateKeys.map((dk) => {
    const dbkt = dailyBucketByDate.get(dk);
    const f = dbkt ? dbkt.mortalityFemale : 0;
    const m = dbkt ? dbkt.mortalityMale : 0;
    return {
      date: dk,
      label: formatShortLabel(dk),
      fullLabel: formatFullDateLabel(dk),
      femaleMortality: f,
      maleMortality: m,
      totalMortality: f + m,
      hasRecords: Boolean(dbkt && dbkt.logCount > 0),
    };
  });

  // 5. Build Flock-wise and Daily HDP vs Breed Standard comparisons
  const flockComparison = activeFlockDocs.map((flock) => {
    const fId = String(flock._id);
    const ageWeeks = computeFlockAgeWeeks(flock, selectedBounds.end);
    const stdInfo = resolveBreedStandardForWeek(flock.breed, ageWeeks, curveMap);

    const flockEggTotal = eggByDateAndFlock.get(`${selectedDateKey}::${fId}`);
    const flockDaily = dailyByDateAndFlock.get(`${selectedDateKey}::${fId}`);

    const flockHdp = calculateHdpMetrics({
      totalEggs: flockEggTotal ?? null,
      openingLiveHens: flockDaily && flockDaily.hasHenPairCount > 0 ? flockDaily.openingFemaleSum : null,
      closingLiveHens: flockDaily && flockDaily.hasHenPairCount > 0 ? flockDaily.closingFemaleSum : null,
    });

    const variancePct =
      flockHdp.hdpPct !== null && stdInfo.configured && stdInfo.stdHenDayPct !== null
        ? Number((flockHdp.hdpPct - stdInfo.stdHenDayPct).toFixed(2))
        : null;

    return {
      flockId: fId,
      flockCode: flock.flockCode,
      flockName: flock.flockName,
      breedName: flock.breed?.breedName || 'Unknown Breed',
      breedCode: flock.breed?.breedCode || '',
      ageWeeks,
      liveFemaleCount: Math.max(0, Number(flock.liveFemaleCount || 0)),
      lifecycleStage: flock.lifecycleStage,
      actualHdpPct: flockHdp.hdpPct,
      actualHdpStatus: flockHdp.status,
      standardHdpPct: stdInfo.stdHenDayPct,
      standardConfigured: stdInfo.configured,
      variancePct,
    };
  });

  function computeAggregateStandardForDate(dk) {
    const { end } = getLocalDayBounds(dk);
    let weightedSum = 0;
    let weightTotal = 0;
    let unweighedSum = 0;
    let configuredCount = 0;

    for (const flock of activeFlockDocs) {
      const ageWeeks = computeFlockAgeWeeks(flock, end);
      const stdInfo = resolveBreedStandardForWeek(flock.breed, ageWeeks, curveMap);
      if (stdInfo.configured && stdInfo.stdHenDayPct !== null) {
        configuredCount += 1;
        unweighedSum += stdInfo.stdHenDayPct;
        const w = Math.max(0, Number(flock.liveFemaleCount || 0));
        if (w > 0) {
          weightedSum += stdInfo.stdHenDayPct * w;
          weightTotal += w;
        }
      }
    }

    if (configuredCount === 0) return null;
    if (weightTotal > 0) return Number((weightedSum / weightTotal).toFixed(2));
    return Number((unweighedSum / configuredCount).toFixed(2));
  }

  const hdpVsStandardTrend = dateKeys.map((dk) => {
    const eb = eggBucketByDate.get(dk);
    const dbkt = dailyBucketByDate.get(dk);
    const dayHdp = calculateHdpMetrics({
      totalEggs: eb ? eb.totalEggs : null,
      openingLiveHens: dbkt && dbkt.hasHenPairCount > 0 ? dbkt.openingFemaleSum : null,
      closingLiveHens: dbkt && dbkt.hasHenPairCount > 0 ? dbkt.closingFemaleSum : null,
    });
    const stdHdp = computeAggregateStandardForDate(dk);

    return {
      date: dk,
      label: formatShortLabel(dk),
      fullLabel: formatFullDateLabel(dk),
      actualHdpPct: dayHdp.hdpPct,
      standardHdpPct: stdHdp,
      hasActualData: dayHdp.hdpPct !== null,
      hasStandardData: stdHdp !== null,
    };
  });

  const selectedStandardAggregate = computeAggregateStandardForDate(selectedDateKey);

  // 6. Egg Grading Distribution for Selected Date
  const gradingDistribution = [
    {
      key: 'hatchingEggs',
      label: 'Hatching Eggs',
      count: selectedEggBucket ? selectedEggBucket.hatchingEggs : 0,
      color: '#059669',
    },
    {
      key: 'commercialEggs',
      label: 'Commercial / Table Eggs',
      count: selectedEggBucket ? selectedEggBucket.commercialEggs : 0,
      color: '#2563eb',
    },
    {
      key: 'crackedEggs',
      label: 'Cracked Eggs',
      count: selectedEggBucket ? selectedEggBucket.crackedEggs : 0,
      color: '#d97706',
    },
    {
      key: 'wasteEggs',
      label: 'Waste Eggs',
      count: selectedEggBucket ? selectedEggBucket.wasteEggs : 0,
      color: '#dc2626',
    },
  ].map((item) => ({
    ...item,
    percentage:
      totalEggsSelected > 0 ? Number(((item.count / totalEggsSelected) * 100).toFixed(1)) : 0,
  }));

  const hasAnyEggTrendData = eggProductionTrend.some((d) => d.hasRecords);
  const hasAnyMortalityTrendData = mortalityTrend.some((d) => d.hasRecords);
  const hasConfiguredStandards = flockComparison.some((f) => f.standardConfigured);

  return {
    unit: unitConfig
      ? {
          unitCode: unitConfig.unitCode,
          unitName: unitConfig.unitName,
          branch: unitConfig.branch || null,
          status: unitConfig.status,
        }
      : null,
    filter: {
      selectedDate: selectedDateKey,
      selectedDateLabel: formatFullDateLabel(selectedDateKey),
      rangeDays,
      rangeFrom: rangeFromKey,
      rangeTo: selectedDateKey,
      rangeLabel: `${formatFullDateLabel(rangeFromKey)} – ${formatFullDateLabel(selectedDateKey)}`,
    },
    kpi: {
      activeSheds,
      totalSheds: shedDocs.length,
      activeFlocks,
      totalFlocks: totalFlockCount,
      liveFemaleBirds,
      liveMaleBirds,
      totalLiveBirds,
      dailyEggs: {
        total: totalEggsSelected,
        hatchingEggs: selectedEggBucket ? selectedEggBucket.hatchingEggs : 0,
        commercialEggs: selectedEggBucket ? selectedEggBucket.commercialEggs : 0,
        crackedEggs: selectedEggBucket ? selectedEggBucket.crackedEggs : 0,
        wasteEggs: selectedEggBucket ? selectedEggBucket.wasteEggs : 0,
      },
      hdp: {
        hdpPct: hdpSelected.hdpPct,
        openingLiveHens: hdpSelected.openingLiveHens,
        closingLiveHens: hdpSelected.closingLiveHens,
        averageLiveHens: hdpSelected.averageLiveHens,
        status: hdpSelected.status,
        reason: hdpSelected.reason,
        standardHdpPct: selectedStandardAggregate,
      },
      dailyMortality: {
        female: femaleMortalitySelected,
        male: maleMortalitySelected,
        total: femaleMortalitySelected + maleMortalitySelected,
      },
      feedConsumptionKg: feedConsumedKgSelected,
    },
    charts: {
      eggProductionTrend,
      mortalityTrend,
      hdpVsStandard: {
        aggregateActualHdpPct: hdpSelected.hdpPct,
        aggregateStandardHdpPct: selectedStandardAggregate,
        hasConfiguredStandards,
        flockComparison,
        trend: hdpVsStandardTrend,
      },
      eggGradingDistribution: gradingDistribution,
    },
    availability: {
      hasUnitConfig: Boolean(unitConfig),
      hasActiveSheds: activeSheds > 0,
      hasActiveFlocks: activeFlocks > 0,
      hasLiveBirdRecords: flocksWithLiveCounts > 0,
      hasDailyLogCollection: Boolean(dailyCol),
      hasEggCollection: Boolean(eggCol),
      hasDailyLogsForSelectedDate: Boolean(selectedDailyBucket && selectedDailyBucket.logCount > 0),
      hasActiveFlockFeedForSelectedDate: Boolean(
        selectedDailyBucket && selectedDailyBucket.activeFeedLogCount > 0
      ),
      hasEggCollectionsForSelectedDate: Boolean(selectedEggBucket && selectedEggBucket.collectionCount > 0),
      hasAnyEggTrendData,
      hasAnyMortalityTrendData,
      hasConfiguredStandards,
    },
  };
}
