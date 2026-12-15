import mongoose from 'mongoose';
import Company from '../models/Company.js';
import BreederUnitConfig from '../models/BreederUnitConfig.js';
import BreederShed from '../models/BreederShed.js';
import BreederFlock from '../models/BreederFlock.js';
import BreederDailyLog from '../models/BreederDailyLog.js';
import BreederShedFeedDetail from '../models/BreederShedFeedDetail.js';
import BreederEggGrading from '../models/BreederEggGrading.js';
import BreederVaccinationLog from '../models/BreederVaccinationLog.js';
import BreederEggDispatch from '../models/BreederEggDispatch.js';
import StockItem from '../models/StockItem.js';
import Warehouse from '../models/Warehouse.js';
import {
  hydrateFeedAndGodownRefs,
  hydrateMedicineRefs,
} from './breederTestMasterService.js';
import {
  parseSelectedDateParam,
  getTodayLocalDateKey,
  formatLocalDateKey,
} from './breederDashboardService.js';

const { Types } = mongoose;
const BIRD_STAGES = ['Brooding', 'Growing', 'Layering'];

function createServiceError(message, code = 'BREEDER_REPORT_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function isValidObjectId(value) {
  return Boolean(value && Types.ObjectId.isValid(String(value)));
}

function resolvePeriodDates(filters = {}) {
  if (filters.date && String(filters.date).trim() !== '') {
    const dk = parseSelectedDateParam(String(filters.date).trim());
    return { mode: 'single', fromDateKey: dk, toDateKey: dk };
  }
  if (filters.fromDate || filters.toDate) {
    const fromKey = parseSelectedDateParam(
      filters.fromDate ? String(filters.fromDate).trim() : getTodayLocalDateKey()
    );
    const toKey = parseSelectedDateParam(
      filters.toDate ? String(filters.toDate).trim() : fromKey
    );
    if (fromKey > toKey) {
      throw createServiceError('From Date cannot be later than To Date.', 'VALIDATION_ERROR', 400);
    }
    return {
      mode: fromKey === toKey ? 'single' : 'range',
      fromDateKey: fromKey,
      toDateKey: toKey,
    };
  }
  const todayKey = getTodayLocalDateKey();
  return { mode: 'single', fromDateKey: todayKey, toDateKey: todayKey };
}

function resolveStageOnDate(flockDoc, targetDateKey) {
  if (Array.isArray(flockDoc?.stageHistory) && flockDoc.stageHistory.length > 0 && targetDateKey) {
    const eligible = flockDoc.stageHistory
      .filter((h) => h?.effectiveDateKey && h.effectiveDateKey <= targetDateKey)
      .sort((a, b) => a.effectiveDateKey.localeCompare(b.effectiveDateKey));
    if (eligible.length > 0) {
      const stage = eligible[eligible.length - 1].stage;
      if (BIRD_STAGES.includes(stage)) return stage;
    }
  }
  if (flockDoc?.birdStage && BIRD_STAGES.includes(flockDoc.birdStage)) {
    return flockDoc.birdStage;
  }
  const ls = String(flockDoc?.lifecycleStage || '').trim();
  if (ls === 'Growing') return 'Growing';
  if (ls === 'Laying' || ls === 'Pre-Lay' || ls === 'Production / Laying' || ls === 'Depleting') {
    return 'Layering';
  }
  return 'Brooding';
}

function toPctOrNull(numerator, denominator) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }
  return Number(((numerator / denominator) * 100).toFixed(2));
}

function roundNum(val, decimals = 2) {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

/**
 * Generates the consolidated Daily / Periodic Breeder Operations Report (Sections A–F)
 * by aggregating directly from persisted MongoDB records.
 */
export async function getConsolidatedBreederReport(companyId, filters = {}) {
  if (!isValidObjectId(companyId)) {
    throw createServiceError('Invalid company ID.', 'INVALID_ID', 400);
  }

  const { mode, fromDateKey, toDateKey } = resolvePeriodDates(filters);
  const branchId = filters.branchId && isValidObjectId(filters.branchId) ? filters.branchId : null;
  const shedId = filters.shedId && isValidObjectId(filters.shedId) ? filters.shedId : null;
  const flockId = filters.flockId && isValidObjectId(filters.flockId) ? filters.flockId : null;

  const baseCompanyFilter = { company: companyId };
  if (branchId) baseCompanyFilter.branch = branchId;

  const opCommonFilter = { ...baseCompanyFilter, status: 'approved' };
  if (shedId) opCommonFilter.shed = shedId;
  if (flockId) opCommonFilter.flock = flockId;

  const flockFilter = { ...baseCompanyFilter };
  if (flockId) flockFilter._id = flockId;
  if (shedId) {
    flockFilter.$or = [{ shed: shedId }, { 'currentSheds.shed': shedId }];
  }

  const shedFilter = { ...baseCompanyFilter };

  const [
    companyDoc,
    unitConfig,
    shedDocs,
    allFlockDocs,
    dailyLogsUpToEnd,
    feedDetails,
    eggGradings,
    vaccinations,
    dispatches,
    unapprovedDailyCount,
    unapprovedFeedCount,
    unapprovedGradingCount,
    unapprovedVaccCount,
    unapprovedDispatchCount,
  ] = await Promise.all([
    Company.findById(companyId).select('name code').lean(),
    BreederUnitConfig.findOne({ singletonKey: 'GLOBAL_BREEDER_UNIT', company: companyId })
      .select('unitName unitCode')
      .lean(),
    BreederShed.find(shedFilter).select('_id shedCode shedName shedType status').sort({ shedCode: 1 }).lean(),
    BreederFlock.find(flockFilter)
      .select(
        '_id flockCode flockName shed branch currentSheds placementDate openingFemaleCount openingMaleCount liveFemaleCount liveMaleCount birdStage lifecycleStage stageHistory status'
      )
      .populate('shed', 'shedCode shedName')
      .sort({ flockCode: 1 })
      .lean(),
    BreederDailyLog.find({
      ...opCommonFilter,
      logDateKey: { $lte: toDateKey },
    })
      .populate('shed', 'shedCode shedName')
      .populate('flock', 'flockCode flockName birdStage lifecycleStage')
      .populate('culledSaleVoucher', 'voucherNumber voucherType totalAmount')
      .sort({ logDateKey: 1, createdAt: 1 })
      .lean(),
    BreederShedFeedDetail.find({
      ...opCommonFilter,
      logDateKey: { $gte: fromDateKey, $lte: toDateKey },
    })
      .populate('shed', 'shedCode shedName')
      .populate('flock', 'flockCode flockName')
      .sort({ logDateKey: 1, createdAt: 1 })
      .lean(),
    BreederEggGrading.find({
      ...opCommonFilter,
      logDateKey: { $gte: fromDateKey, $lte: toDateKey },
    })
      .populate('shed', 'shedCode shedName')
      .populate('flock', 'flockCode flockName')
      .sort({ logDateKey: 1, createdAt: 1 })
      .lean(),
    BreederVaccinationLog.find({
      ...opCommonFilter,
      administeredDateKey: { $gte: fromDateKey, $lte: toDateKey },
    })
      .populate('flock', 'flockCode flockName')
      .populate('shed', 'shedCode shedName')
      .sort({ administeredDateKey: 1, createdAt: 1 })
      .lean(),
    BreederEggDispatch.find({
      ...opCommonFilter,
      dispatchDateKey: { $gte: fromDateKey, $lte: toDateKey },
    })
      .populate('flock', 'flockCode flockName')
      .populate('destinationBranch', 'name code')
      .sort({ dispatchDateKey: 1, createdAt: 1 })
      .lean(),
    BreederDailyLog.countDocuments({
      ...baseCompanyFilter,
      ...(shedId ? { shed: shedId } : {}),
      ...(flockId ? { flock: flockId } : {}),
      logDateKey: { $gte: fromDateKey, $lte: toDateKey },
      status: { $in: ['draft', 'pending_approval'] },
    }),
    BreederShedFeedDetail.countDocuments({
      ...baseCompanyFilter,
      ...(shedId ? { shed: shedId } : {}),
      ...(flockId ? { flock: flockId } : {}),
      logDateKey: { $gte: fromDateKey, $lte: toDateKey },
      status: { $in: ['draft', 'pending_approval'] },
    }),
    BreederEggGrading.countDocuments({
      ...baseCompanyFilter,
      ...(shedId ? { shed: shedId } : {}),
      ...(flockId ? { flock: flockId } : {}),
      logDateKey: { $gte: fromDateKey, $lte: toDateKey },
      status: { $in: ['draft', 'pending_approval'] },
    }),
    BreederVaccinationLog.countDocuments({
      ...baseCompanyFilter,
      ...(shedId ? { shed: shedId } : {}),
      ...(flockId ? { flock: flockId } : {}),
      administeredDateKey: { $gte: fromDateKey, $lte: toDateKey },
      status: { $in: ['draft', 'pending_approval'] },
    }),
    BreederEggDispatch.countDocuments({
      ...baseCompanyFilter,
      ...(shedId ? { shed: shedId } : {}),
      ...(flockId ? { flock: flockId } : {}),
      dispatchDateKey: { $gte: fromDateKey, $lte: toDateKey },
      status: { $in: ['draft', 'pending_approval'] },
    }),
  ]);

  await Promise.all([
    hydrateFeedAndGodownRefs(feedDetails, { StockItemModel: StockItem, WarehouseModel: Warehouse }),
    hydrateMedicineRefs(vaccinations, { StockItemModel: StockItem }),
  ]);

  // Exclude flocks housed strictly after the report's toDateKey
  const eligibleFlocks = allFlockDocs.filter((f) => {
    const housedKey = formatLocalDateKey(f.placementDate);
    if (!housedKey) return true;
    return housedKey <= toDateKey;
  });

  // Index approved daily logs by flock before period vs inside period (zero double counting)
  const logsBeforeByFlock = new Map();
  const logsInPeriodByFlock = new Map();
  const periodLogs = [];

  for (const log of dailyLogsUpToEnd) {
    const fId = String(log.flock?._id || log.flock || '');
    if (!fId) continue;
    if (log.logDateKey < fromDateKey) {
      if (!logsBeforeByFlock.has(fId)) logsBeforeByFlock.set(fId, []);
      logsBeforeByFlock.get(fId).push(log);
    } else if (log.logDateKey >= fromDateKey && log.logDateKey <= toDateKey) {
      if (!logsInPeriodByFlock.has(fId)) logsInPeriodByFlock.set(fId, []);
      logsInPeriodByFlock.get(fId).push(log);
      periodLogs.push(log);
    }
  }

  // Section A & F: Bird Stock Reconciliation per Flock and Stage
  const stageAccumulator = {
    Brooding: { stage: 'Brooding', flockCount: 0, opening: 0, additions: 0, mortality: 0, culling: 0, cullingFemale: 0, cullingMale: 0, salesTransfers: 0, closing: 0 },
    Growing: { stage: 'Growing', flockCount: 0, opening: 0, additions: 0, mortality: 0, culling: 0, cullingFemale: 0, cullingMale: 0, salesTransfers: 0, closing: 0 },
    Layering: { stage: 'Layering', flockCount: 0, opening: 0, additions: 0, mortality: 0, culling: 0, cullingFemale: 0, cullingMale: 0, salesTransfers: 0, closing: 0 },
  };

  const flockClosingRows = [];

  for (const flock of eligibleFlocks) {
    const fId = String(flock._id);
    const stageAtEnd = resolveStageOnDate(flock, toDateKey);
    const beforeList = logsBeforeByFlock.get(fId) || [];
    const inPeriodList = logsInPeriodByFlock.get(fId) || [];

    // Compute opening female & male for the selected period without double counting
    let openF = 0;
    let openM = 0;

    if (beforeList.length > 0) {
      // Latest log date before period start gives exact carrying balance per shed
      const latestByShed = new Map();
      for (const bLog of beforeList) {
        latestByShed.set(String(bLog.shed?._id || bLog.shed || 'default'), bLog);
      }
      for (const sLog of latestByShed.values()) {
        openF += Number(sLog.closingFemale || 0);
        openM += Number(sLog.closingMale || 0);
      }
    } else if (inPeriodList.length > 0) {
      const earliestByShed = new Map();
      for (const pLog of inPeriodList) {
        const sKey = String(pLog.shed?._id || pLog.shed || 'default');
        if (!earliestByShed.has(sKey)) {
          earliestByShed.set(sKey, pLog);
        }
      }
      for (const sLog of earliestByShed.values()) {
        openF += Number(sLog.openingFemale || 0);
        openM += Number(sLog.openingMale || 0);
      }
    } else if (shedId && Array.isArray(flock.currentSheds) && flock.currentSheds.length > 0) {
      const alloc = flock.currentSheds.find((s) => String(s.shed) === String(shedId));
      openF = Number(alloc?.femaleCount ?? 0);
      openM = Number(alloc?.maleCount ?? 0);
    } else {
      openF = Number(flock.openingFemaleCount || 0);
      openM = Number(flock.openingMaleCount || 0);
    }

    let addF = 0;
    let addM = 0;
    let mortF = 0;
    let mortM = 0;
    let cullF = 0;
    let cullM = 0;
    let salesF = 0;
    let salesM = 0;
    let transF = 0;
    let transM = 0;

    for (const pLog of inPeriodList) {
      addF += Number(pLog.additionsFemale || 0);
      addM += Number(pLog.additionsMale || 0);
      mortF += Number(pLog.mortalityFemale || 0);
      mortM += Number(pLog.mortalityMale || 0);
      cullF += Number(pLog.cullingFemale || 0);
      cullM += Number(pLog.cullingMale || 0);
      salesF += Number(pLog.salesFemale || 0);
      salesM += Number(pLog.salesMale || 0);
      transF += Number(pLog.transfersOutFemale || 0);
      transM += Number(pLog.transfersOutMale || 0);
    }

    const closeF = Math.max(0, openF + addF - (mortF + cullF + salesF + transF));
    const closeM = Math.max(0, openM + addM - (mortM + cullM + salesM + transM));

    const openingTotal = openF + openM;
    const additionsTotal = addF + addM;
    const mortalityTotal = mortF + mortM;
    const cullingTotal = cullF + cullM;
    const salesTransfersTotal = salesF + salesM + transF + transM;
    const closingTotal = closeF + closeM;

    const bucket = stageAccumulator[stageAtEnd] || stageAccumulator.Brooding;
    bucket.flockCount += 1;
    bucket.opening += openingTotal;
    bucket.additions += additionsTotal;
    bucket.mortality += mortalityTotal;
    bucket.culling += cullingTotal;
    bucket.cullingFemale += cullF;
    bucket.cullingMale += cullM;
    bucket.salesTransfers += salesTransfersTotal;
    bucket.closing += closingTotal;

    flockClosingRows.push({
      flockId: fId,
      flockCode: flock.flockCode,
      flockName: flock.flockName,
      shedCode: flock.shed?.shedCode || '',
      shedName: flock.shed?.shedName || '',
      birdStage: stageAtEnd,
      openingFemale: openF,
      openingMale: openM,
      additionsTotal,
      mortalityTotal,
      cullingTotal,
      salesTransfersTotal,
      closingFemale: closeF,
      closingMale: closeM,
      closingTotal,
    });
  }

  // Culling disposition breakdown & Sales/Accounting traceability
  const cullingDispositionTotals = { Sold: 0, Dead: 0, Transferred: 0, Other: 0, Unspecified: 0 };
  const culledSaleTraceability = [];

  for (const log of periodLogs) {
    const culledCount = Number(log.cullingFemale || 0) + Number(log.cullingMale || 0);
    if (culledCount > 0) {
      const rawDisp = log.cullingDisposition || 'Unspecified';
      const key = rawDisp === 'Disposal' ? 'Dead' : rawDisp;
      if (cullingDispositionTotals[key] !== undefined) {
        cullingDispositionTotals[key] += culledCount;
      } else {
        cullingDispositionTotals.Other += culledCount;
      }
      if (log.cullingDisposition === 'Sold' || log.culledSaleVoucher || log.culledSaleRef) {
        culledSaleTraceability.push({
          logNumber: log.logNumber,
          logDateKey: log.logDateKey,
          flockCode: log.flock?.flockCode || '',
          flockName: log.flock?.flockName || '',
          birdStage: log.birdStage || 'Brooding',
          culledCount,
          disposition: log.cullingDisposition || 'Sold',
          culledSaleRef: log.culledSaleRef || '',
          voucherNumber: log.culledSaleVoucher?.voucherNumber || null,
          voucherType: log.culledSaleVoucher?.voucherType || null,
        });
      }
    }
  }

  const stageWiseBreakdown = BIRD_STAGES.map((st) => stageAccumulator[st]);
  const birdStockSummary = {
    openingBirds: stageWiseBreakdown.reduce((s, r) => s + r.opening, 0),
    additions: stageWiseBreakdown.reduce((s, r) => s + r.additions, 0),
    broodingBirdCount: stageAccumulator.Brooding.closing,
    growingBirdCount: stageAccumulator.Growing.closing,
    layeringBirdCount: stageAccumulator.Layering.closing,
    mortality: stageWiseBreakdown.reduce((s, r) => s + r.mortality, 0),
    culling: stageWiseBreakdown.reduce((s, r) => s + r.culling, 0),
    salesTransfers: stageWiseBreakdown.reduce((s, r) => s + r.salesTransfers, 0),
    closingBirdBalance: stageWiseBreakdown.reduce((s, r) => s + r.closing, 0),
    cullingDispositionTotals,
    culledSaleTraceability,
    stageWiseBreakdown,
  };

  // Section D: Egg Production & Grading (from approved BreederEggGrading records)
  let totalEggsCollected = 0;
  let hatchingEggs = 0;
  let commercialTableEggs = 0;
  let crackedEggs = 0;
  let wasteEggs = 0;

  for (const g of eggGradings) {
    hatchingEggs += Number(g.hatchingEggs || 0);
    commercialTableEggs += Number(g.commercialTableEggs || 0);
    crackedEggs += Number(g.crackedEggs || 0);
    wasteEggs += Number(g.wasteEggs || 0);
    totalEggsCollected += Number(g.totalEggs || 0);
  }

  const eggProductionAndGrading = {
    gradingCount: eggGradings.length,
    totalEggsCollected,
    hatchingEggs,
    commercialTableEggs,
    crackedEggs,
    wasteEggs,
    hatchingPct: toPctOrNull(hatchingEggs, totalEggsCollected),
    commercialPct: toPctOrNull(commercialTableEggs, totalEggsCollected),
    crackedPct: toPctOrNull(crackedEggs, totalEggsCollected),
    wastePct: toPctOrNull(wasteEggs, totalEggsCollected),
  };

  // Section B: Bird Weight and Performance
  let weightFemaleSum = 0;
  let weightFemaleCount = 0;
  let weightMaleSum = 0;
  let weightMaleCount = 0;
  const weightDetails = [];
  let sumDailyAvgLiveHens = 0;
  let henPairCount = 0;

  for (const log of periodLogs) {
    const fOpen = Number(log.openingFemale ?? 0);
    const fClose = Number(log.closingFemale ?? 0);
    const avgDayHens = (fOpen + fClose) / 2;
    if (avgDayHens > 0) {
      sumDailyAvgLiveHens += avgDayHens;
      henPairCount += 1;
    }

    const hasFWeight = log.avgFemaleWeightGrams !== null && log.avgFemaleWeightGrams !== undefined;
    const hasMWeight = log.avgMaleWeightGrams !== null && log.avgMaleWeightGrams !== undefined;
    if (hasFWeight) {
      weightFemaleSum += Number(log.avgFemaleWeightGrams);
      weightFemaleCount += 1;
    }
    if (hasMWeight) {
      weightMaleSum += Number(log.avgMaleWeightGrams);
      weightMaleCount += 1;
    }
    if (hasFWeight || hasMWeight) {
      weightDetails.push({
        logNumber: log.logNumber,
        logDateKey: log.logDateKey,
        shedCode: log.shed?.shedCode || '',
        flockCode: log.flock?.flockCode || '',
        birdStage: log.birdStage || 'Brooding',
        avgFemaleWeightGrams: hasFWeight ? Number(log.avgFemaleWeightGrams) : null,
        avgMaleWeightGrams: hasMWeight ? Number(log.avgMaleWeightGrams) : null,
      });
    }
  }

  const avgFemaleWeightGrams =
    weightFemaleCount > 0 ? roundNum(weightFemaleSum / weightFemaleCount, 1) : null;
  const avgMaleWeightGrams =
    weightMaleCount > 0 ? roundNum(weightMaleSum / weightMaleCount, 1) : null;
  const combinedCount = weightFemaleCount + weightMaleCount;
  const averageBirdWeightGrams =
    combinedCount > 0 ? roundNum((weightFemaleSum + weightMaleSum) / combinedCount, 1) : null;

  const hdpPct =
    henPairCount > 0 && eggGradings.length > 0
      ? toPctOrNull(totalEggsCollected, sumDailyAvgLiveHens)
      : null;

  const birdWeightAndPerformance = {
    averageBirdWeightGrams,
    avgFemaleWeightGrams,
    avgMaleWeightGrams,
    weightAvailable: weightDetails.length > 0,
    weightDetails,
    hdpPct,
    hdpStatus:
      hdpPct !== null
        ? 'calculated'
        : eggGradings.length === 0
        ? 'unavailable_no_egg_grading'
        : 'unavailable_no_daily_hen_logs',
    mortalityPct: toPctOrNull(birdStockSummary.mortality, birdStockSummary.openingBirds),
    cullingPct: toPctOrNull(birdStockSummary.culling, birdStockSummary.openingBirds),
    dailyLogCount: periodLogs.length,
  };

  // Section C: Feed and Medicine Summary
  const feedTotalsByUnit = {};
  const feedByItemMap = new Map();

  for (const row of feedDetails) {
    const qty = Number(row.quantity || 0);
    const unit = row.unit || 'Kg';
    feedTotalsByUnit[unit] = roundNum((feedTotalsByUnit[unit] || 0) + qty, 3);

    const itemKey = `${String(row.feedItem?._id || row.feedItem)}::${unit}`;
    if (!feedByItemMap.has(itemKey)) {
      feedByItemMap.set(itemKey, {
        feedItemCode: row.feedItem?.code || '-',
        feedItemName: row.feedItem?.name || 'Unknown Feed Item',
        unit,
        totalQuantity: 0,
        entryCount: 0,
      });
    }
    const entry = feedByItemMap.get(itemKey);
    entry.totalQuantity = roundNum(entry.totalQuantity + qty, 3);
    entry.entryCount += 1;
  }

  const feedAndMedicineSummary = {
    feedEntryCount: feedDetails.length,
    totalsByUnit: Object.entries(feedTotalsByUnit).map(([unit, totalQuantity]) => ({
      unit,
      totalQuantity,
    })),
    feedByItem: Array.from(feedByItemMap.values()).sort((a, b) =>
      a.feedItemCode.localeCompare(b.feedItemCode)
    ),
    vaccinationCount: vaccinations.length,
    vaccinationDetails: vaccinations.map((v) => ({
      vaccLogId: v.vaccLogId,
      administeredDateKey: v.administeredDateKey,
      flockCode: v.flock?.flockCode || '-',
      flockName: v.flock?.flockName || '-',
      medicineCode: v.medicineItem?.code || '-',
      medicineName: v.medicineItem?.name || '-',
      doseQuantity: v.doseQuantity,
      unit: v.unit,
      stockBatchLotId: v.stockBatchLotId || null,
      remarks: v.remarks || '',
    })),
  };

  // Section E: Hatching Egg Dispatch
  let totalDispatched = 0;
  let totalReceived = 0;
  let totalBreakage = 0;
  let pendingReconciliation = 0;
  let reconciledCount = 0;
  let pendingDispatchCount = 0;
  const destMap = new Map();

  for (const d of dispatches) {
    const dispatched = Number(d.quantityDispatched || 0);
    const hasRec = d.quantityReceived !== null && d.quantityReceived !== undefined;
    const hasBrk = d.transitBreakage !== null && d.transitBreakage !== undefined;
    const rec = hasRec ? Number(d.quantityReceived) : 0;
    const brk = hasBrk ? Number(d.transitBreakage) : 0;
    const pending = d.reconciliationCompleted ? 0 : Math.max(0, dispatched - (rec + brk));

    totalDispatched += dispatched;
    totalReceived += rec;
    totalBreakage += brk;
    pendingReconciliation += pending;
    if (d.reconciliationCompleted) reconciledCount += 1;
    else pendingDispatchCount += 1;

    const bKey = String(d.destinationBranch?._id || d.destinationBranch || 'unknown');
    if (!destMap.has(bKey)) {
      destMap.set(bKey, {
        branchCode: d.destinationBranch?.code || '-',
        branchName: d.destinationBranch?.name || 'Unknown Branch',
        dispatchCount: 0,
        quantityDispatched: 0,
        quantityReceived: 0,
        breakageCount: 0,
        pendingReconciliation: 0,
      });
    }
    const dbkt = destMap.get(bKey);
    dbkt.dispatchCount += 1;
    dbkt.quantityDispatched += dispatched;
    dbkt.quantityReceived += rec;
    dbkt.breakageCount += brk;
    dbkt.pendingReconciliation += pending;
  }

  const hatchingEggDispatch = {
    dispatchCount: dispatches.length,
    totalDispatched,
    totalReceived,
    totalBreakage,
    pendingReconciliation,
    reconciledCount,
    pendingDispatchCount,
    destinationWiseDispatch: Array.from(destMap.values()).sort((a, b) =>
      a.branchName.localeCompare(b.branchName)
    ),
  };

  // Section F: Closing Stock / Balance
  const closingStockBalance = {
    closingBirdsByStageAndFlock: flockClosingRows,
    eggBalance: {
      available: false,
      status: 'unavailable',
      periodGradedHatchingEggs: hatchingEggs,
      periodDispatchedEggs: totalDispatched,
      closingEggBalance: null,
      reason:
        'Available egg stock balance requires confirmed Inventory opening stock balances and adjustment records.',
    },
    feedAndMedicineStockBalance: {
      available: false,
      status: 'unavailable',
      reason: 'Feed and medicine closing stock balances will be available after approved Inventory integration.',
    },
  };

  return {
    header: {
      companyName: companyDoc?.name || 'Company',
      companyCode: companyDoc?.code || '',
      unitName: String(unitConfig?.unitName || 'JAMANI BREEDER UNIT').toUpperCase(),
      reportTitle: 'BREEDER DAILY / PERIODIC REPORT',
      period: {
        mode,
        fromDate: fromDateKey,
        toDate: toDateKey,
        label: mode === 'single' ? fromDateKey : `${fromDateKey} to ${toDateKey}`,
      },
      generatedAt: new Date().toISOString(),
    },
    filtersApplied: {
      shedId: shedId || null,
      flockId: flockId || null,
      branchId: branchId || null,
    },
    filterOptions: {
      sheds: shedDocs,
      flocks: allFlockDocs.map((f) => ({
        _id: f._id,
        flockCode: f.flockCode,
        flockName: f.flockName,
        birdStage: resolveStageOnDate(f, toDateKey),
        status: f.status,
      })),
    },
    unapprovedCounts: {
      dailyLogs: unapprovedDailyCount,
      feedDetails: unapprovedFeedCount,
      eggGradings: unapprovedGradingCount,
      vaccinations: unapprovedVaccCount,
      dispatches: unapprovedDispatchCount,
      total:
        unapprovedDailyCount +
        unapprovedFeedCount +
        unapprovedGradingCount +
        unapprovedVaccCount +
        unapprovedDispatchCount,
    },
    sections: {
      birdStockSummary,
      birdWeightAndPerformance,
      feedAndMedicineSummary,
      eggProductionAndGrading,
      hatchingEggDispatch,
      closingStockBalance,
    },
  };
}
