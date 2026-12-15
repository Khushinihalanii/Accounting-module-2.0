import BreederBreedStandardCurve from '../models/BreederBreedStandardCurve.js';

const NO_STD_MESSAGE = 'Standard data not configured for this flock age';
const PERF_TOLERANCE_PCT = 0.5;

function roundTo(num, decimals = 2) {
  if (!Number.isFinite(num)) return null;
  const factor = 10 ** decimals;
  return Math.round(num * factor) / factor;
}

/**
 * Extracts a deterministic YYYY-MM-DD calendar date key without timezone off-by-one shifts.
 * - Explicit YYYY-MM-DD strings stay untouched.
 * - Dates stored at exact UTC midnight (00:00:00.000Z, e.g. `new Date('2026-12-01')`) use UTC date parts.
 * - Local noon/arbitrary timestamps use local calendar parts.
 */
export function extractCalendarDateKey(rawDate) {
  if (!rawDate) return null;
  if (typeof rawDate === 'string') {
    const trimmed = rawDate.trim();
    const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymd) return `${ymd[1]}-${ymd[2]}-${ymd[3]}`;

    if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/i.test(trimmed)) {
      return trimmed.slice(0, 10);
    }
  }

  const dt = rawDate instanceof Date ? rawDate : new Date(rawDate);
  if (Number.isNaN(dt.getTime())) return null;

  if (
    dt.getUTCHours() === 0 &&
    dt.getUTCMinutes() === 0 &&
    dt.getUTCSeconds() === 0 &&
    dt.getUTCMilliseconds() === 0
  ) {
    const uy = dt.getUTCFullYear();
    const um = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const ud = String(dt.getUTCDate()).padStart(2, '0');
    return `${uy}-${um}-${ud}`;
  }

  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function dateKeyToUtcMidnightMs(dateKey) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey || '').trim());
  if (!match) return null;
  const y = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  const d = Number.parseInt(match[3], 10);
  return Date.UTC(y, m - 1, d);
}

/**
 * Computes exact flock age from housing_date (placementDate) to targetDate
 * using UTC calendar-day arithmetic (zero DST/UTC-offset off-by-one drift).
 *
 * Example: housing_date = 2026-12-01, log_date = 2026-12-22
 *   totalDays = 21 => weeks = 3, days = 0 ("3 Weeks 0 Days"), curveAgeWeek = 4 (1-indexed).
 */
export function computeFlockAgeFromCalendarDates(housingDateRaw, asOfDateRaw = new Date()) {
  const startKey = extractCalendarDateKey(housingDateRaw);
  const endKey = extractCalendarDateKey(asOfDateRaw);
  if (!startKey || !endKey) return null;

  const startMs = dateKeyToUtcMidnightMs(startKey);
  const endMs = dateKeyToUtcMidnightMs(endKey);
  if (startMs === null || endMs === null) return null;

  const totalDays = Math.round((endMs - startMs) / 86400000);
  if (totalDays < 0) {
    return {
      housingDateKey: startKey,
      asOfDateKey: endKey,
      totalDays,
      weeks: null,
      days: null,
      curveAgeWeek: null,
      label: 'Scheduled (Future Housing Date)',
      fullLabel: 'Scheduled (Future Housing Date)',
      reference: 'housing_date',
    };
  }

  const weeks = Math.floor(totalDays / 7);
  const days = totalDays % 7;
  const curveAgeWeek = weeks + 1;

  return {
    housingDateKey: startKey,
    asOfDateKey: endKey,
    totalDays,
    weeks,
    days,
    curveAgeWeek,
    label: `${weeks}w ${days}d`,
    fullLabel: `${weeks} Week${weeks === 1 ? '' : 's'} ${days} Day${days === 1 ? '' : 's'}`,
    reference: 'housing_date',
  };
}

/**
 * Resolves the Breed Standard Curve row for a company, breed_master_id, and 1-indexed curveAgeWeek.
 * Strictly scopes to (companyId, breedId, ageWeek) — never matches another breed's curve.
 * Falls back to Breed.weeklyStandards only if no dedicated BreederBreedStandardCurve exists.
 */
export async function resolveMatchedBreedStandard({
  companyId,
  breedDocOrId,
  curveAgeWeek,
  prefetchedCurveMap = null,
}) {
  const breedObj = breedDocOrId && typeof breedDocOrId === 'object' && breedDocOrId._id ? breedDocOrId : null;
  const breedId = breedObj ? String(breedObj._id) : breedDocOrId ? String(breedDocOrId) : null;

  if (!breedId || !curveAgeWeek || curveAgeWeek < 1) {
    return {
      configured: false,
      message: NO_STD_MESSAGE,
      source: 'unconfigured',
      curveId: null,
      breedId: breedId || null,
      breedCode: breedObj?.breedCode || '',
      breedName: breedObj?.breedName || '',
      ageWeek: curveAgeWeek || null,
      stdHdpPct: null,
      stdHatchableEggPct: null,
      stdCumMortalityPct: null,
      curveUpdatedAt: null,
      capturedAt: new Date(),
    };
  }

  let curveDoc = null;
  if (prefetchedCurveMap instanceof Map) {
    curveDoc = prefetchedCurveMap.get(`${breedId}::${curveAgeWeek}`) || null;
  } else {
    curveDoc = await BreederBreedStandardCurve.findOne({
      company: companyId,
      breed: breedId,
      ageWeek: curveAgeWeek,
    })
      .select('_id breed ageWeek stdHdpPct stdHatchableEggPct stdCumMortalityPct updatedAt')
      .lean();
  }

  if (curveDoc) {
    return {
      configured: true,
      message: '',
      source: 'curve_master',
      curveId: curveDoc._id,
      breedId,
      breedCode: breedObj?.breedCode || '',
      breedName: breedObj?.breedName || '',
      ageWeek: Number(curveDoc.ageWeek),
      stdHdpPct: roundTo(Number(curveDoc.stdHdpPct), 2),
      stdHatchableEggPct: roundTo(Number(curveDoc.stdHatchableEggPct), 2),
      stdCumMortalityPct: roundTo(Number(curveDoc.stdCumMortalityPct), 2),
      curveUpdatedAt: curveDoc.updatedAt || null,
      capturedAt: new Date(),
    };
  }

  if (breedObj && Array.isArray(breedObj.weeklyStandards)) {
    const legacy = breedObj.weeklyStandards.find((w) => Number(w.weekNumber) === Number(curveAgeWeek));
    if (legacy) {
      return {
        configured: true,
        message: '',
        source: 'breed_weekly_fallback',
        curveId: null,
        breedId,
        breedCode: breedObj?.breedCode || '',
        breedName: breedObj?.breedName || '',
        ageWeek: curveAgeWeek,
        stdHdpPct: legacy.stdHenDayPct !== undefined && legacy.stdHenDayPct !== null ? roundTo(Number(legacy.stdHenDayPct), 2) : null,
        stdHatchableEggPct:
          legacy.stdHatchingEggPct !== undefined && legacy.stdHatchingEggPct !== null
            ? roundTo(Number(legacy.stdHatchingEggPct), 2)
            : null,
        stdCumMortalityPct:
          legacy.stdMortalityPct !== undefined && legacy.stdMortalityPct !== null
            ? roundTo(Number(legacy.stdMortalityPct), 2)
            : null,
        curveUpdatedAt: breedObj.updatedAt || null,
        capturedAt: new Date(),
      };
    }
  }

  return {
    configured: false,
    message: NO_STD_MESSAGE,
    source: 'unconfigured',
    curveId: null,
    breedId,
    breedCode: breedObj?.breedCode || '',
    breedName: breedObj?.breedName || '',
    ageWeek: curveAgeWeek,
    stdHdpPct: null,
    stdHatchableEggPct: null,
    stdCumMortalityPct: null,
    curveUpdatedAt: null,
    capturedAt: new Date(),
  };
}

function classifyPositiveMetric(variance) {
  if (variance === null || !Number.isFinite(variance)) return 'Not Available';
  if (variance > PERF_TOLERANCE_PCT) return 'Above Standard';
  if (variance < -PERF_TOLERANCE_PCT) return 'Below Standard';
  return 'Within Standard';
}

function classifyMortalityMetric(actualPct, expectedPct) {
  if (actualPct === null || expectedPct === null || !Number.isFinite(actualPct) || !Number.isFinite(expectedPct)) {
    return 'Not Available';
  }
  const diff = actualPct - expectedPct;
  // Lower mortality than/within standard ceiling is favorable; exceeding limit is Below Standard
  if (diff > PERF_TOLERANCE_PCT) return 'Below Standard';
  if (diff < -PERF_TOLERANCE_PCT) return 'Above Standard';
  return 'Within Standard';
}

/**
 * Computes Actual vs Expected performance metrics for a Daily Shed Performance log
 * using the matched/snapshotted standard, live hens count, linked Egg Grading (if recorded),
 * and cumulative flock mortality up to this log date.
 */
export function buildDailyPerformanceComparison({
  logDoc,
  standardSnapshot,
  ageInfo,
  eggGradingDoc = null,
  cumulativeMortalityBirds = null,
  flockOpeningBirds = null,
}) {
  const std = standardSnapshot && standardSnapshot.configured ? standardSnapshot : null;
  const openF = Number(logDoc?.openingFemale ?? 0);
  const closeF = Number(logDoc?.closingFemale ?? 0);
  const openM = Number(logDoc?.openingMale ?? 0);
  const avgLiveHens = openF + closeF > 0 ? roundTo((openF + closeF) / 2, 2) : null;
  const totalOpenBirds = openF + openM;

  const dailyMortalityBirds = Number(logDoc?.mortalityFemale ?? 0) + Number(logDoc?.mortalityMale ?? 0);
  const dailyMortalityPct =
    totalOpenBirds > 0 ? roundTo((dailyMortalityBirds / totalOpenBirds) * 100, 2) : null;

  const hasCumulativeData =
    cumulativeMortalityBirds !== null &&
    cumulativeMortalityBirds !== undefined &&
    flockOpeningBirds !== null &&
    flockOpeningBirds > 0;
  const actualCumMortalityPct = hasCumulativeData
    ? roundTo((Number(cumulativeMortalityBirds) / Number(flockOpeningBirds)) * 100, 2)
    : null;

  const hasEggData = Boolean(eggGradingDoc && Number.isFinite(Number(eggGradingDoc.totalEggs)));
  const actualTotalEggs = hasEggData ? Number(eggGradingDoc.totalEggs) : null;
  const actualHatchingEggs = hasEggData ? Number(eggGradingDoc.hatchingEggs || 0) : null;

  const actualHdpPct =
    hasEggData && avgLiveHens && avgLiveHens > 0
      ? roundTo((actualTotalEggs / avgLiveHens) * 100, 2)
      : null;
  const actualHatchablePct =
    hasEggData && actualTotalEggs > 0
      ? roundTo((actualHatchingEggs / actualTotalEggs) * 100, 2)
      : null;

  if (!std) {
    return {
      configured: false,
      message: NO_STD_MESSAGE,
      age: ageInfo || null,
      breed: {
        breedId: standardSnapshot?.breedId || null,
        breedCode: standardSnapshot?.breedCode || '',
        breedName: standardSnapshot?.breedName || '',
      },
      curveAgeWeek: ageInfo?.curveAgeWeek || null,
      overallIndicator: 'Standard Not Configured',
      eggProduction: {
        expectedPct: null,
        expectedEggs: null,
        actualEggs: actualTotalEggs,
        actualPct: actualHdpPct,
        variancePct: null,
        varianceEggs: null,
        indicator: 'Standard Not Configured',
        actualAvailable: hasEggData,
      },
      hatchableEggs: {
        expectedPct: null,
        expectedEggs: null,
        actualEggs: actualHatchingEggs,
        actualPct: actualHatchablePct,
        variancePct: null,
        varianceEggs: null,
        indicator: 'Standard Not Configured',
        actualAvailable: hasEggData,
      },
      mortality: {
        expectedCumPct: null,
        expectedCumBirds: null,
        actualCumPct: actualCumMortalityPct,
        actualCumBirds: hasCumulativeData ? Number(cumulativeMortalityBirds) : null,
        varianceCumPct: null,
        dailyMortalityCount: dailyMortalityBirds,
        dailyMortalityPct,
        indicator: 'Standard Not Configured',
      },
    };
  }

  const expectedHdpPct = std.stdHdpPct !== null && std.stdHdpPct !== undefined ? Number(std.stdHdpPct) : null;
  const expectedEggs =
    expectedHdpPct !== null && avgLiveHens && avgLiveHens > 0
      ? roundTo((avgLiveHens * expectedHdpPct) / 100, 0)
      : null;
  const varianceHdpPct =
    actualHdpPct !== null && expectedHdpPct !== null ? roundTo(actualHdpPct - expectedHdpPct, 2) : null;
  const varianceEggs =
    actualTotalEggs !== null && expectedEggs !== null ? roundTo(actualTotalEggs - expectedEggs, 0) : null;

  const expectedHatchPct =
    std.stdHatchableEggPct !== null && std.stdHatchableEggPct !== undefined
      ? Number(std.stdHatchableEggPct)
      : null;
  const expectedHatchEggs =
    expectedHatchPct !== null && expectedEggs !== null
      ? roundTo((expectedEggs * expectedHatchPct) / 100, 0)
      : null;
  const varianceHatchPct =
    actualHatchablePct !== null && expectedHatchPct !== null
      ? roundTo(actualHatchablePct - expectedHatchPct, 2)
      : null;
  const varianceHatchEggs =
    actualHatchingEggs !== null && expectedHatchEggs !== null
      ? roundTo(actualHatchingEggs - expectedHatchEggs, 0)
      : null;

  const expectedCumMortPct =
    std.stdCumMortalityPct !== null && std.stdCumMortalityPct !== undefined
      ? Number(std.stdCumMortalityPct)
      : null;
  const expectedCumMortBirds =
    expectedCumMortPct !== null && flockOpeningBirds && flockOpeningBirds > 0
      ? roundTo((Number(flockOpeningBirds) * expectedCumMortPct) / 100, 0)
      : null;
  const varianceCumMortPct =
    actualCumMortalityPct !== null && expectedCumMortPct !== null
      ? roundTo(actualCumMortalityPct - expectedCumMortPct, 2)
      : null;

  const eggIndicator = classifyPositiveMetric(varianceHdpPct);
  const hatchIndicator = classifyPositiveMetric(varianceHatchPct);
  const mortIndicator = classifyMortalityMetric(actualCumMortalityPct, expectedCumMortPct);

  const indicators = [eggIndicator, hatchIndicator, mortIndicator].filter((i) => i !== 'Not Available');
  let overallIndicator = 'Within Standard';
  if (indicators.length === 0) {
    overallIndicator = 'Within Standard';
  } else if (indicators.includes('Below Standard')) {
    overallIndicator = 'Below Standard';
  } else if (indicators.includes('Above Standard')) {
    overallIndicator = 'Above Standard';
  }

  return {
    configured: true,
    message: '',
    source: std.source || 'curve_master',
    curveId: std.curveId ? String(std.curveId) : null,
    capturedAt: std.capturedAt || null,
    curveUpdatedAt: std.curveUpdatedAt || null,
    age: ageInfo || null,
    breed: {
      breedId: std.breedId ? String(std.breedId) : null,
      breedCode: std.breedCode || '',
      breedName: std.breedName || '',
    },
    curveAgeWeek: std.ageWeek || ageInfo?.curveAgeWeek || null,
    avgLiveHens,
    overallIndicator,
    eggProduction: {
      expectedPct: expectedHdpPct,
      expectedEggs,
      actualEggs: actualTotalEggs,
      actualPct: actualHdpPct,
      variancePct: varianceHdpPct,
      varianceEggs,
      indicator: eggIndicator,
      actualAvailable: hasEggData,
    },
    hatchableEggs: {
      expectedPct: expectedHatchPct,
      expectedEggs: expectedHatchEggs,
      actualEggs: actualHatchingEggs,
      actualPct: actualHatchablePct,
      variancePct: varianceHatchPct,
      varianceEggs: varianceHatchEggs,
      indicator: hatchIndicator,
      actualAvailable: hasEggData,
    },
    mortality: {
      expectedCumPct: expectedCumMortPct,
      expectedCumBirds: expectedCumMortBirds,
      actualCumPct: actualCumMortalityPct,
      actualCumBirds: hasCumulativeData ? Number(cumulativeMortalityBirds) : null,
      varianceCumPct: varianceCumMortPct,
      dailyMortalityCount: dailyMortalityBirds,
      dailyMortalityPct,
      indicator: mortIndicator,
    },
  };
}
