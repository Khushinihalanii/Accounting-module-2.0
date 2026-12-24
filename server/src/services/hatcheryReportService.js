import mongoose from 'mongoose';
import HatcheryEggInward from '../models/HatcheryEggInward.js';
import HatcheryEggGrading from '../models/HatcheryEggGrading.js';
import HatcheryFumigation from '../models/HatcheryFumigation.js';
import HatcheryIncubationBatch, {
  INCUBATION_LIFECYCLE_STATUSES,
} from '../models/HatcheryIncubationBatch.js';
import HatcherySetterLoading from '../models/HatcherySetterLoading.js';
import HatcheryEnvironmentLog from '../models/HatcheryEnvironmentLog.js';
import HatcheryCandlingAudit from '../models/HatcheryCandlingAudit.js';
import HatcheryHatcherTransfer from '../models/HatcheryHatcherTransfer.js';
import HatcheryPullout from '../models/HatcheryPullout.js';
import HatcheryVaccinationPacking from '../models/HatcheryVaccinationPacking.js';
import HatcheryDocDispatch, {
  DOC_DISPATCH_RECORD_STATUSES,
} from '../models/HatcheryDocDispatch.js';
import HatcheryMachine from '../models/HatcheryMachine.js';
import Branch from '../models/Branch.js';

function createServiceError(message, code = 'HATCHERY_REPORT_ERROR', statusCode = 400) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function isValidObjectId(value) {
  return Boolean(value && mongoose.Types.ObjectId.isValid(String(value)));
}

function normalizeDateKey(raw, fieldLabel) {
  if (!raw) return '';
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = new Date(str);
  if (Number.isNaN(parsed.getTime())) {
    throw createServiceError(`Invalid ${fieldLabel}. Expected YYYY-MM-DD.`, 'VALIDATION_ERROR', 400);
  }
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseFilters(raw = {}) {
  const fromDate = normalizeDateKey(raw.fromDate, 'From Date');
  const toDate = normalizeDateKey(raw.toDate, 'To Date');
  if (fromDate && toDate && fromDate > toDate) {
    throw createServiceError('From Date cannot be later than To Date.', 'VALIDATION_ERROR', 400);
  }

  let batchId = '';
  if (raw.batchId || raw.batch) {
    const candidate = String(raw.batchId || raw.batch).trim();
    if (!isValidObjectId(candidate)) {
      throw createServiceError('Invalid Hatchery Batch filter.', 'VALIDATION_ERROR', 400);
    }
    batchId = candidate;
  }

  let lifecycleStatus = '';
  if (raw.lifecycleStatus) {
    const st = String(raw.lifecycleStatus).trim();
    if (!INCUBATION_LIFECYCLE_STATUSES.includes(st)) {
      throw createServiceError(`Invalid lifecycle status "${st}".`, 'VALIDATION_ERROR', 400);
    }
    lifecycleStatus = st;
  }

  let dispatchStatus = '';
  if (raw.dispatchStatus) {
    const ds = String(raw.dispatchStatus).trim();
    if (!DOC_DISPATCH_RECORD_STATUSES.includes(ds)) {
      throw createServiceError(`Invalid dispatch status "${ds}".`, 'VALIDATION_ERROR', 400);
    }
    dispatchStatus = ds;
  }

  const search = String(raw.search || '').trim().toLowerCase();
  const reportType = String(raw.reportType || 'all').trim() || 'all';

  return { fromDate, toDate, batchId, lifecycleStatus, dispatchStatus, search, reportType };
}

function buildDateRangeFilter(field, fromDate, toDate) {
  if (!fromDate && !toDate) return {};
  const cond = {};
  if (fromDate) cond.$gte = fromDate;
  if (toDate) cond.$lte = toDate;
  return { [field]: cond };
}

function buildBaseScope(companyId, readFilter) {
  const scope = { company: new mongoose.Types.ObjectId(companyId) };
  if (readFilter?.mongoFilter !== undefined) {
    scope.branch = readFilter.mongoFilter;
  }
  return scope;
}

function buildMatchSearch(haystacks = [], q = '') {
  if (!q) return true;
  return haystacks.some((val) => String(val || '').toLowerCase().includes(q));
}

function buildBranchQuery(companyId, readFilter, authorizedBranchIds = []) {
  const branchQuery = { company: companyId, status: { $ne: 'inactive' } };
  if (readFilter?.mongoFilter !== undefined) {
    branchQuery._id = readFilter.mongoFilter;
  } else if (!readFilter?.canAccessAllBranches) {
    branchQuery._id = { $in: authorizedBranchIds };
  }
  return branchQuery;
}

async function resolveBatchScopeContext(baseScope, filters) {
  const batchQuery = { ...baseScope };
  if (filters.batchId) {
    batchQuery._id = new mongoose.Types.ObjectId(filters.batchId);
  }
  if (filters.lifecycleStatus) {
    batchQuery.lifecycleStatus = filters.lifecycleStatus;
  }
  if (filters.fromDate || filters.toDate) {
    Object.assign(batchQuery, buildDateRangeFilter('settingDateKey', filters.fromDate, filters.toDate));
  }

  const hasExplicitBatchConstraint = Boolean(filters.batchId || filters.lifecycleStatus);

  const batches = await HatcheryIncubationBatch.find(batchQuery)
    .populate('branch', 'name code')
    .populate('setterMachine', 'machineCode machineName eggCapacity')
    .populate('hatcherMachine', 'machineCode machineName eggCapacity')
    .populate('sources.eggInward', '_id inwardNumber inwardDateKey sourceName sourceType')
    .populate('sources.eggGrading', '_id gradingNumber settableEggs')
    .sort({ settingDateKey: -1, createdAt: -1 })
    .lean();

  const filteredBatches = filters.search
    ? batches.filter((b) =>
        buildMatchSearch(
          [
            b.batchNumber,
            b.batchName,
            b.lifecycleStatus,
            b.branch?.name,
            b.setterMachine?.machineName,
            b.setterMachine?.machineCode,
            ...(b.sources || []).map((s) => `${s.eggInward?.inwardNumber || ''} ${s.eggInward?.sourceName || ''}`),
          ],
          filters.search
        )
      )
    : batches;

  const batchIds = filteredBatches.map((b) => b._id);
  const linkedInwardIds = [];
  const linkedGradingIds = [];
  for (const b of filteredBatches) {
    for (const s of b.sources || []) {
      const inwId = s.eggInward?._id || s.eggInward;
      const grdId = s.eggGrading?._id || s.eggGrading;
      if (inwId) linkedInwardIds.push(inwId);
      if (grdId) linkedGradingIds.push(grdId);
    }
  }

  return {
    batches: filteredBatches,
    batchIds,
    linkedInwardIds,
    linkedGradingIds,
    hasExplicitBatchConstraint,
  };
}

function buildBatchSummaryRows({
  batches,
  envLogs,
  candlings,
  transfers,
  pullouts,
  vaccinations,
  dispatches,
}) {
  const envMap = new Map();
  for (const log of envLogs) {
    const key = String(log.batch?._id || log.batch);
    const cur = envMap.get(key) || { count: 0, deviations: 0 };
    cur.count += 1;
    if (log.deviations?.hasDeviation) cur.deviations += 1;
    envMap.set(key, cur);
  }

  const candlingMap = new Map();
  for (const c of candlings) {
    const key = String(c.batch?._id || c.batch);
    const cur = candlingMap.get(key) || {
      eggsInspected: 0,
      fertileEggs: 0,
      infertileClearEggs: 0,
      earlyDeadEggs: 0,
      rottenExplodedEggs: 0,
    };
    cur.eggsInspected += Number(c.eggsInspected || 0);
    cur.fertileEggs += Number(c.fertileEggs || 0);
    cur.infertileClearEggs += Number(c.infertileClearEggs || 0);
    cur.earlyDeadEggs += Number(c.earlyDeadEggs || 0);
    cur.rottenExplodedEggs += Number(c.rottenExplodedEggs || 0);
    candlingMap.set(key, cur);
  }

  const transferMap = new Map();
  for (const t of transfers) {
    const key = String(t.batch?._id || t.batch);
    transferMap.set(key, (transferMap.get(key) || 0) + Number(t.eggsTransferred || 0));
  }

  const pulloutMap = new Map();
  for (const p of pullouts) {
    pulloutMap.set(String(p.batch?._id || p.batch), p);
  }

  const vaccMap = new Map();
  for (const v of vaccinations) {
    vaccMap.set(String(v.batch?._id || v.batch), v);
  }

  const dispatchMap = new Map();
  for (const d of dispatches) {
    const key = String(d.batch?._id || d.batch);
    const cur = dispatchMap.get(key) || { totalDispatched: 0, count: 0 };
    cur.totalDispatched += Number(d.dispatchQuantity || 0);
    cur.count += 1;
    dispatchMap.set(key, cur);
  }

  return batches.map((b) => {
    const idStr = String(b._id);
    const envStats = envMap.get(idStr) || { count: 0, deviations: 0 };
    const candStats = candlingMap.get(idStr);
    const pullout = pulloutMap.get(idStr);
    const vacc = vaccMap.get(idStr);
    const dispStats = dispatchMap.get(idStr) || { totalDispatched: 0, count: 0 };

    const totalCandledEggs = candStats ? candStats.eggsInspected : Number(b.totalCandledEggs || 0);
    const fertileEggs = candStats ? candStats.fertileEggs : Number(b.fertileEggs || 0);
    const fertilityPct =
      totalCandledEggs > 0
        ? Number(((fertileEggs / totalCandledEggs) * 100).toFixed(2))
        : Number(b.fertilityPct || 0);

    const eggsTransferred = transferMap.has(idStr)
      ? transferMap.get(idStr)
      : Number(b.eggsTransferredToHatcher || 0);

    const totalChicksHatched = Number(pullout?.totalChicksHathed || 0);
    const gradeASaleableDOCs = Number(pullout?.gradeASaleableDOCs || 0);
    const weakChicks = Number(pullout?.weakChicks || 0);
    const deformedChicks = Number(pullout?.deformedChicks || 0);
    const unhatchedAndWaste =
      Number(pullout?.unhatchedEggs || 0) + Number(pullout?.rottenOrOtherWaste || 0);
    const hatchabilityPct =
      pullout && Number(pullout.eggsTransferredToHatcher || eggsTransferred) > 0
        ? Number(
            (
              (totalChicksHatched /
                Number(pullout.eggsTransferredToHatcher || eggsTransferred)) *
              100
            ).toFixed(2)
          )
        : 0;
    const saleableDocPct =
      pullout && Number(b.totalEggsSet || 0) > 0
        ? Number(((gradeASaleableDOCs / Number(b.totalEggsSet)) * 100).toFixed(2))
        : 0;

    const chicksVaccinated = Number(vacc?.chicksVaccinated || 0);
    const boxesPacked = Number(vacc?.boxesPacked || 0);
    const totalChicksPacked = Number(vacc?.totalChicksPacked || 0);
    const totalDocsDispatched = dispStats.totalDispatched;
    const remainingPackedDocs = Math.max(0, totalChicksPacked - totalDocsDispatched);

    const sourceNames = (b.sources || [])
      .map((s) => s.eggInward?.sourceName || s.eggInward?.inwardNumber)
      .filter(Boolean);

    return {
      _id: b._id,
      batchNumber: b.batchNumber,
      batchName: b.batchName || '',
      branch: b.branch || null,
      sourceSummary: sourceNames.join(', ') || '—',
      settingDateKey: b.settingDateKey,
      expectedCandlingDateKey: b.expectedCandlingDateKey,
      expectedTransferDateKey: b.expectedTransferDateKey,
      expectedHatchDateKey: b.expectedHatchDateKey,
      setterMachine: b.setterMachine || null,
      hatcherMachine: b.hatcherMachine || null,
      lifecycleStatus: b.lifecycleStatus,
      totalEggsSet: Number(b.totalEggsSet || 0),
      eggsLoadedInSetter: Number(b.eggsLoadedInSetter || 0),
      envLogCount: envStats.count,
      envDeviationCount: envStats.deviations,
      totalCandledEggs,
      fertileEggs,
      fertilityPct,
      eggsTransferredToHatcher: eggsTransferred,
      totalChicksHatched,
      gradeASaleableDOCs,
      weakChicks,
      deformedChicks,
      weakAndDeformedChicks: weakChicks + deformedChicks,
      unhatchedAndWaste,
      hatchabilityPct,
      saleableDocPct,
      chicksVaccinated,
      boxesPacked,
      totalChicksPacked,
      totalDocsDispatched,
      remainingPackedDocs,
      dispatchCount: dispStats.count,
    };
  });
}

export async function getHatcheryDashboard(
  companyId,
  rawFilters = {},
  readFilter,
  authorizedBranchIds = []
) {
  const filters = parseFilters(rawFilters);
  const baseScope = buildBaseScope(companyId, readFilter);

  const [branches, machines, batchCtx, allBatchesForDropdown] = await Promise.all([
    Branch.find(buildBranchQuery(companyId, readFilter, authorizedBranchIds))
      .select('_id name code city state status')
      .sort({ name: 1 })
      .lean(),
    HatcheryMachine.find({ ...baseScope })
      .select('_id branch machineCode machineName machineType eggCapacity trayCapacity status')
      .sort({ machineType: 1, machineCode: 1 })
      .lean(),
    resolveBatchScopeContext(baseScope, filters),
    HatcheryIncubationBatch.find({ ...baseScope })
      .select('_id batchNumber batchName branch settingDateKey lifecycleStatus')
      .sort({ settingDateKey: -1, createdAt: -1 })
      .limit(200)
      .lean(),
  ]);

  // Egg Inward scope
  const inwardQuery = { ...baseScope };
  if (filters.hasExplicitBatchConstraint) {
    inwardQuery._id = { $in: batchCtx.linkedInwardIds };
  } else if (filters.fromDate || filters.toDate) {
    Object.assign(inwardQuery, buildDateRangeFilter('inwardDateKey', filters.fromDate, filters.toDate));
  }

  const batchScopedIds = batchCtx.batchIds;
  const stageBatchFilter =
    filters.batchId || filters.lifecycleStatus || filters.search || filters.fromDate || filters.toDate
      ? { batch: { $in: batchScopedIds } }
      : {};

  const [inwards, envLogs, candlings, transfers, pullouts, vaccinations, dispatches] =
    await Promise.all([
      HatcheryEggInward.find(inwardQuery)
        .select('inwardNumber inwardDateKey eggsReceived transitBrokenEggs otherRejectedEggs acceptedEggs status')
        .lean(),
      HatcheryEnvironmentLog.find({ ...baseScope, ...stageBatchFilter })
        .select('batch deviations.hasDeviation')
        .lean(),
      HatcheryCandlingAudit.find({ ...baseScope, ...stageBatchFilter })
        .select('batch eggsInspected fertileEggs infertileClearEggs earlyDeadEggs rottenExplodedEggs')
        .lean(),
      HatcheryHatcherTransfer.find({ ...baseScope, ...stageBatchFilter })
        .select('batch eggsTransferred')
        .lean(),
      HatcheryPullout.find({ ...baseScope, ...stageBatchFilter })
        .select(
          'batch totalEggsSet eggsTransferredToHatcher totalChicksHathed gradeASaleableDOCs weakChicks deformedChicks unhatchedEggs rottenOrOtherWaste'
        )
        .lean(),
      HatcheryVaccinationPacking.find({ ...baseScope, ...stageBatchFilter })
        .select('batch chicksVaccinated boxesPacked extraBufferChicks totalChicksPacked')
        .lean(),
      HatcheryDocDispatch.find({ ...baseScope, ...stageBatchFilter })
        .select('batch dispatchQuantity')
        .lean(),
    ]);

  let totalEggsReceived = 0;
  let acceptedEggs = 0;
  let transitBrokenEggs = 0;
  let otherRejectedEggs = 0;
  let rejectedInwardLotEggs = 0;
  let inwardCount = 0;
  let approvedInwardCount = 0;

  for (const inw of inwards) {
    inwardCount += 1;
    if (inw.status === 'rejected') {
      rejectedInwardLotEggs += Number(inw.eggsReceived || 0);
      continue;
    }
    if (inw.status === 'approved') {
      approvedInwardCount += 1;
    }
    totalEggsReceived += Number(inw.eggsReceived || 0);
    acceptedEggs += Number(inw.acceptedEggs || 0);
    transitBrokenEggs += Number(inw.transitBrokenEggs || 0);
    otherRejectedEggs += Number(inw.otherRejectedEggs || 0);
  }
  const rejectedEggs = transitBrokenEggs + otherRejectedEggs;

  const batchSummaries = buildBatchSummaryRows({
    batches: batchCtx.batches,
    envLogs,
    candlings,
    transfers,
    pullouts,
    vaccinations,
    dispatches,
  });

  // Aggregate exact totals from actual batch/stage records without duplicate counting
  let eggsSetInSetters = 0;
  let eggsLoadedInSetters = 0;
  let totalCandledEggs = 0;
  let totalFertileEggs = 0;
  let totalTransferredToHatcherForPullouts = 0;
  let totalEggsSetForPullouts = 0;
  let totalChicksHatched = 0;
  let gradeASaleableChicks = 0;
  let weakChicks = 0;
  let deformedChicks = 0;
  let unhatchedAndWasteEggs = 0;
  let chicksVaccinated = 0;
  let boxesPacked = 0;
  let chicksPacked = 0;
  let totalChicksDispatched = 0;

  const lifecycleBreakdown = {};
  for (const st of INCUBATION_LIFECYCLE_STATUSES) {
    lifecycleBreakdown[st] = 0;
  }

  for (const b of batchCtx.batches) {
    eggsSetInSetters += Number(b.totalEggsSet || 0);
    eggsLoadedInSetters += Number(b.eggsLoadedInSetter || 0);
    if (b.lifecycleStatus) {
      lifecycleBreakdown[b.lifecycleStatus] = (lifecycleBreakdown[b.lifecycleStatus] || 0) + 1;
    }
  }

  for (const c of candlings) {
    totalCandledEggs += Number(c.eggsInspected || 0);
    totalFertileEggs += Number(c.fertileEggs || 0);
  }

  for (const p of pullouts) {
    totalTransferredToHatcherForPullouts += Number(p.eggsTransferredToHatcher || 0);
    totalEggsSetForPullouts += Number(p.totalEggsSet || 0);
    totalChicksHatched += Number(p.totalChicksHathed || 0);
    gradeASaleableChicks += Number(p.gradeASaleableDOCs || 0);
    weakChicks += Number(p.weakChicks || 0);
    deformedChicks += Number(p.deformedChicks || 0);
    unhatchedAndWasteEggs +=
      Number(p.unhatchedEggs || 0) + Number(p.rottenOrOtherWaste || 0);
  }

  for (const v of vaccinations) {
    chicksVaccinated += Number(v.chicksVaccinated || 0);
    boxesPacked += Number(v.boxesPacked || 0);
    chicksPacked += Number(v.totalChicksPacked || 0);
  }

  for (const d of dispatches) {
    totalChicksDispatched += Number(d.dispatchQuantity || 0);
  }

  const weakAndDeformedChicks = weakChicks + deformedChicks;
  const remainingPackedChicks = Math.max(0, chicksPacked - totalChicksDispatched);
  const fertilityPct =
    totalCandledEggs > 0
      ? Number(((totalFertileEggs / totalCandledEggs) * 100).toFixed(2))
      : 0;
  const hatchabilityPct =
    totalTransferredToHatcherForPullouts > 0
      ? Number(((totalChicksHatched / totalTransferredToHatcherForPullouts) * 100).toFixed(2))
      : 0;
  const saleableDocPct =
    totalEggsSetForPullouts > 0
      ? Number(((gradeASaleableChicks / totalEggsSetForPullouts) * 100).toFixed(2))
      : 0;

  return {
    generatedAt: new Date().toISOString(),
    filters: {
      fromDate: filters.fromDate || null,
      toDate: filters.toDate || null,
      batchId: filters.batchId || null,
      lifecycleStatus: filters.lifecycleStatus || null,
    },
    kpis: {
      totalEggsReceived,
      acceptedEggs,
      rejectedEggs,
      transitBrokenEggs,
      otherRejectedEggs,
      rejectedInwardLotEggs,
      inwardCount,
      approvedInwardCount,
      eggsSetInSetters,
      eggsLoadedInSetters,
      totalCandledEggs,
      totalFertileEggs,
      fertilityPct,
      hatchabilityPct,
      saleableDocPct,
      totalChicksHatched,
      gradeASaleableChicks,
      weakChicks,
      deformedChicks,
      weakAndDeformedChicks,
      unhatchedAndWasteEggs,
      chicksVaccinated,
      chicksPacked,
      boxesPacked,
      totalChicksDispatched,
      remainingPackedChicks,
      totalBatches: batchCtx.batches.length,
    },
    lifecycleBreakdown,
    machineSummary: {
      totalMachines: machines.length,
      activeSetters: machines.filter((m) => m.machineType === 'Setter' && m.status === 'active').length,
      activeHatchers: machines.filter((m) => m.machineType === 'Hatcher' && m.status === 'active').length,
      totalSetterCapacity: machines
        .filter((m) => m.machineType === 'Setter' && m.status === 'active')
        .reduce((s, m) => s + Number(m.eggCapacity || 0), 0),
      totalHatcherCapacity: machines
        .filter((m) => m.machineType === 'Hatcher' && m.status === 'active')
        .reduce((s, m) => s + Number(m.eggCapacity || 0), 0),
    },
    batchSummaries,
    filterOptions: {
      branches,
      batches: allBatchesForDropdown,
      lifecycleStatuses: INCUBATION_LIFECYCLE_STATUSES,
    },
  };
}

export async function getHatcheryReports(
  companyId,
  rawFilters = {},
  readFilter,
  authorizedBranchIds = []
) {
  const filters = parseFilters(rawFilters);
  const baseScope = buildBaseScope(companyId, readFilter);

  const [branches, batchCtx, allBatchesForDropdown, machines] = await Promise.all([
    Branch.find(buildBranchQuery(companyId, readFilter, authorizedBranchIds))
      .select('_id name code city state status')
      .sort({ name: 1 })
      .lean(),
    resolveBatchScopeContext(baseScope, filters),
    HatcheryIncubationBatch.find({ ...baseScope })
      .select('_id batchNumber batchName branch settingDateKey lifecycleStatus')
      .sort({ settingDateKey: -1, createdAt: -1 })
      .limit(250)
      .lean(),
    HatcheryMachine.find({ ...baseScope })
      .select('_id branch machineCode machineName machineType eggCapacity trayCapacity status')
      .sort({ machineType: 1, machineCode: 1 })
      .lean(),
  ]);

  const batchIds = batchCtx.batchIds;
  const restrictByBatchList = Boolean(filters.batchId || filters.lifecycleStatus);

  // 1. Egg Inward Query
  const inwardQuery = {
    ...baseScope,
    ...buildDateRangeFilter('inwardDateKey', filters.fromDate, filters.toDate),
  };
  if (restrictByBatchList) {
    inwardQuery._id = { $in: batchCtx.linkedInwardIds };
  }

  // 2. Grading & Fumigation Queries
  const gradingQuery = {
    ...baseScope,
    ...buildDateRangeFilter('gradingDateKey', filters.fromDate, filters.toDate),
  };
  const fumigationQuery = {
    ...baseScope,
    ...buildDateRangeFilter('fumigationDateKey', filters.fromDate, filters.toDate),
  };
  if (restrictByBatchList) {
    gradingQuery._id = { $in: batchCtx.linkedGradingIds };
    fumigationQuery.$or = [
      { eggGrading: { $in: batchCtx.linkedGradingIds } },
      { eggInward: { $in: batchCtx.linkedInwardIds } },
    ];
  }

  // Batch-linked queries (Stages 3-9)
  const batchLinkCond = restrictByBatchList ? { batch: { $in: batchIds } } : {};

  const dispatchQuery = {
    ...baseScope,
    ...batchLinkCond,
    ...buildDateRangeFilter('dispatchDateKey', filters.fromDate, filters.toDate),
  };
  if (filters.dispatchStatus) {
    dispatchQuery.dispatchStatus = filters.dispatchStatus;
  }

  const [
    rawInwards,
    rawGradings,
    rawFumigations,
    rawSetterLoadings,
    rawEnvLogs,
    rawCandlings,
    rawTransfers,
    rawPullouts,
    rawVaccinations,
    rawDispatches,
    allDispatchesForMatchedBatches,
  ] = await Promise.all([
    HatcheryEggInward.find(inwardQuery)
      .populate('branch', 'name code')
      .populate('receivedByEmployee', 'employeeCode fullName')
      .sort({ inwardDateKey: -1, createdAt: -1 })
      .lean(),
    HatcheryEggGrading.find(gradingQuery)
      .populate('branch', 'name code')
      .populate('eggInward', 'inwardNumber inwardDateKey sourceName acceptedEggs')
      .populate('gradedByEmployee', 'employeeCode fullName')
      .sort({ gradingDateKey: -1, createdAt: -1 })
      .lean(),
    HatcheryFumigation.find(fumigationQuery)
      .populate('branch', 'name code')
      .populate('eggInward', 'inwardNumber sourceName')
      .populate('eggGrading', 'gradingNumber')
      .populate('chemicalItem', 'code name defaultUnit')
      .populate('performedByEmployee', 'employeeCode fullName')
      .sort({ fumigationDateKey: -1, createdAt: -1 })
      .lean(),
    HatcherySetterLoading.find({
      ...baseScope,
      ...batchLinkCond,
      ...buildDateRangeFilter('loadingDateKey', filters.fromDate, filters.toDate),
    })
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName settingDateKey lifecycleStatus')
      .populate('setterMachine', 'machineCode machineName eggCapacity')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ loadingDateKey: -1, loadingTime: -1, createdAt: -1 })
      .lean(),
    HatcheryEnvironmentLog.find({
      ...baseScope,
      ...batchLinkCond,
      ...buildDateRangeFilter('logDateKey', filters.fromDate, filters.toDate),
    })
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName lifecycleStatus')
      .populate('machine', 'machineCode machineName machineType')
      .populate('recordedByEmployee', 'employeeCode fullName')
      .sort({ logDateKey: -1, logTime: -1, createdAt: -1 })
      .lean(),
    HatcheryCandlingAudit.find({
      ...baseScope,
      ...batchLinkCond,
      ...buildDateRangeFilter('candlingDateKey', filters.fromDate, filters.toDate),
    })
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName totalEggsSet lifecycleStatus')
      .populate('performedByEmployee', 'employeeCode fullName')
      .sort({ candlingDateKey: -1, createdAt: -1 })
      .lean(),
    HatcheryHatcherTransfer.find({
      ...baseScope,
      ...batchLinkCond,
      ...buildDateRangeFilter('transferDateKey', filters.fromDate, filters.toDate),
    })
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName fertileEggs lifecycleStatus')
      .populate('sourceSetterMachine', 'machineCode machineName')
      .populate('targetHatcherMachine', 'machineCode machineName eggCapacity')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ transferDateKey: -1, transferTime: -1, createdAt: -1 })
      .lean(),
    HatcheryPullout.find({
      ...baseScope,
      ...batchLinkCond,
      ...buildDateRangeFilter('pulloutDateKey', filters.fromDate, filters.toDate),
    })
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName totalEggsSet lifecycleStatus')
      .populate('hatcherMachine', 'machineCode machineName')
      .populate('operatorEmployee', 'employeeCode fullName')
      .sort({ pulloutDateKey: -1, pulloutTime: -1, createdAt: -1 })
      .lean(),
    HatcheryVaccinationPacking.find({
      ...baseScope,
      ...batchLinkCond,
      ...buildDateRangeFilter('vaccinationDateKey', filters.fromDate, filters.toDate),
    })
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName lifecycleStatus')
      .populate('pullout', 'pulloutNumber gradeASaleableDOCs')
      .populate('vaccineItem', 'code name defaultUnit')
      .populate('packingBoxItem', 'code name defaultUnit')
      .populate('performedByEmployee', 'employeeCode fullName')
      .sort({ vaccinationDateKey: -1, vaccinationTime: -1, createdAt: -1 })
      .lean(),
    HatcheryDocDispatch.find(dispatchQuery)
      .populate('branch', 'name code')
      .populate('batch', 'batchNumber batchName lifecycleStatus')
      .populate('vaccinationPacking', 'recordNumber totalChicksPacked')
      .populate('customer', 'customerCode customerName')
      .populate('vendor', 'vendorCode vendorName')
      .populate('fpo', 'fpoCode fpoName')
      .populate('village', 'villageCode villageName')
      .populate('transporter', 'transporterCode transporterName')
      .populate('dispatchedByEmployee', 'employeeCode fullName')
      .sort({ dispatchDateKey: -1, dispatchTime: -1, createdAt: -1 })
      .lean(),
    // Always fetch total dispatches per batch (ignoring dispatchStatus/date) so true batch remaining packed is accurate
    HatcheryDocDispatch.aggregate([
      { $match: { ...baseScope, ...batchLinkCond } },
      { $group: { _id: '$batch', totalDispatched: { $sum: '$dispatchQuantity' }, count: { $sum: 1 } } },
    ]),
  ]);

  const q = filters.search;

  const inwards = q
    ? rawInwards.filter((r) =>
        buildMatchSearch(
          [r.inwardNumber, r.sourceName, r.dispatchReferenceSnapshot, r.vehicleNumber, r.branch?.name, r.remarks],
          q
        )
      )
    : rawInwards;

  const gradings = q
    ? rawGradings.filter((r) =>
        buildMatchSearch(
          [r.gradingNumber, r.eggInward?.inwardNumber, r.eggInward?.sourceName, r.branch?.name, r.remarks],
          q
        )
      )
    : rawGradings;

  const fumigations = q
    ? rawFumigations.filter((r) =>
        buildMatchSearch(
          [
            r.fumigationNumber,
            r.chemicalNameSnapshot,
            r.chemicalItem?.name,
            r.eggInward?.inwardNumber,
            r.eggGrading?.gradingNumber,
            r.branch?.name,
          ],
          q
        )
      )
    : rawFumigations;

  const setterLoadings = q
    ? rawSetterLoadings.filter((r) =>
        buildMatchSearch(
          [r.loadingNumber, r.batch?.batchNumber, r.setterMachine?.machineCode, r.setterMachine?.machineName, r.trolleyCode, r.branch?.name],
          q
        )
      )
    : rawSetterLoadings;

  const environmentLogs = q
    ? rawEnvLogs.filter((r) =>
        buildMatchSearch(
          [r.logNumber, r.batch?.batchNumber, r.machine?.machineCode, r.machine?.machineName, r.turningStatus, r.branch?.name],
          q
        )
      )
    : rawEnvLogs;

  const candlings = q
    ? rawCandlings.filter((r) =>
        buildMatchSearch([r.auditNumber, r.batch?.batchNumber, r.branch?.name, r.remarks], q)
      )
    : rawCandlings;

  const hatcherTransfers = q
    ? rawTransfers.filter((r) =>
        buildMatchSearch(
          [
            r.transferNumber,
            r.batch?.batchNumber,
            r.sourceSetterMachine?.machineCode,
            r.targetHatcherMachine?.machineCode,
            r.branch?.name,
          ],
          q
        )
      )
    : rawTransfers;

  const pullouts = q
    ? rawPullouts.filter((r) =>
        buildMatchSearch([r.pulloutNumber, r.batch?.batchNumber, r.hatcherMachine?.machineCode, r.branch?.name], q)
      )
    : rawPullouts;

  const vaccinationPackings = q
    ? rawVaccinations.filter((r) =>
        buildMatchSearch(
          [
            r.recordNumber,
            r.batch?.batchNumber,
            r.vaccineNameSnapshot,
            r.vaccineItem?.name,
            r.packingBoxNameSnapshot,
            r.branch?.name,
          ],
          q
        )
      )
    : rawVaccinations;

  const docDispatches = q
    ? rawDispatches.filter((r) =>
        buildMatchSearch(
          [
            r.dispatchNumber,
            r.batch?.batchNumber,
            r.receiverName,
            r.destinationLocation,
            r.deliveryChallanNumber,
            r.vehicleNumber,
            r.branch?.name,
          ],
          q
        )
      )
    : rawDispatches;

  // Build summaries for each of the 9 reports
  const inwardSummary = inwards.reduce(
    (acc, r) => {
      acc.count += 1;
      if (r.status !== 'rejected') {
        acc.eggsReceived += Number(r.eggsReceived || 0);
        acc.acceptedEggs += Number(r.acceptedEggs || 0);
        acc.transitBrokenEggs += Number(r.transitBrokenEggs || 0);
        acc.otherRejectedEggs += Number(r.otherRejectedEggs || 0);
      } else {
        acc.rejectedLots += 1;
      }
      return acc;
    },
    { count: 0, eggsReceived: 0, acceptedEggs: 0, transitBrokenEggs: 0, otherRejectedEggs: 0, rejectedLots: 0 }
  );

  const gradingSummary = gradings.reduce(
    (acc, g) => {
      acc.count += 1;
      acc.totalEggsProcessed += Number(g.totalEggsProcessed || 0);
      acc.settableEggs += Number(g.settableEggs || 0);
      acc.crackedEggs += Number(g.crackedEggs || 0);
      acc.dirtyEggs += Number(g.dirtyEggs || 0);
      acc.misshapenEggs += Number(g.misshapenEggs || 0);
      acc.otherRejectedEggs += Number(g.otherRejectedEggs || 0);
      acc.totalRejectedInGrading +=
        Number(g.crackedEggs || 0) +
        Number(g.dirtyEggs || 0) +
        Number(g.misshapenEggs || 0) +
        Number(g.otherRejectedEggs || 0);
      return acc;
    },
    {
      count: 0,
      totalEggsProcessed: 0,
      settableEggs: 0,
      crackedEggs: 0,
      dirtyEggs: 0,
      misshapenEggs: 0,
      otherRejectedEggs: 0,
      totalRejectedInGrading: 0,
      fumigationCount: fumigations.length,
    }
  );

  const incubationSummary = {
    loadingCount: setterLoadings.length,
    totalEggsLoaded: setterLoadings.reduce((s, r) => s + Number(r.eggsLoaded || 0), 0),
    totalTraysLoaded: setterLoadings.reduce((s, r) => s + Number(r.traysLoaded || 0), 0),
    environmentLogCount: environmentLogs.length,
    deviationCount: environmentLogs.filter((l) => l.deviations?.hasDeviation).length,
    activeMachines: machines.filter((m) => m.status === 'active').length,
  };

  const candlingTotals = candlings.reduce(
    (acc, c) => {
      acc.count += 1;
      acc.eggsInspected += Number(c.eggsInspected || 0);
      acc.fertileEggs += Number(c.fertileEggs || 0);
      acc.infertileClearEggs += Number(c.infertileClearEggs || 0);
      acc.earlyDeadEggs += Number(c.earlyDeadEggs || 0);
      acc.rottenExplodedEggs += Number(c.rottenExplodedEggs || 0);
      return acc;
    },
    {
      count: 0,
      eggsInspected: 0,
      fertileEggs: 0,
      infertileClearEggs: 0,
      earlyDeadEggs: 0,
      rottenExplodedEggs: 0,
    }
  );
  candlingTotals.fertilityPct =
    candlingTotals.eggsInspected > 0
      ? Number(((candlingTotals.fertileEggs / candlingTotals.eggsInspected) * 100).toFixed(2))
      : 0;

  const transferSummary = hatcherTransfers.reduce(
    (acc, t) => {
      acc.count += 1;
      acc.eggsTransferred += Number(t.eggsTransferred || 0);
      acc.basketsUsed += Number(t.basketsUsed || 0);
      return acc;
    },
    { count: 0, eggsTransferred: 0, basketsUsed: 0 }
  );

  const chickProdSummary = pullouts.reduce(
    (acc, p) => {
      acc.count += 1;
      acc.totalEggsSet += Number(p.totalEggsSet || 0);
      acc.eggsTransferredToHatcher += Number(p.eggsTransferredToHatcher || 0);
      acc.totalChicksHatched += Number(p.totalChicksHathed || 0);
      acc.gradeASaleableDOCs += Number(p.gradeASaleableDOCs || 0);
      acc.weakChicks += Number(p.weakChicks || 0);
      acc.deformedChicks += Number(p.deformedChicks || 0);
      acc.unhatchedEggs += Number(p.unhatchedEggs || 0);
      acc.rottenOrOtherWaste += Number(p.rottenOrOtherWaste || 0);
      return acc;
    },
    {
      count: 0,
      totalEggsSet: 0,
      eggsTransferredToHatcher: 0,
      totalChicksHatched: 0,
      gradeASaleableDOCs: 0,
      weakChicks: 0,
      deformedChicks: 0,
      unhatchedEggs: 0,
      rottenOrOtherWaste: 0,
    }
  );
  chickProdSummary.hatchabilityPct =
    chickProdSummary.eggsTransferredToHatcher > 0
      ? Number(
          (
            (chickProdSummary.totalChicksHatched / chickProdSummary.eggsTransferredToHatcher) *
            100
          ).toFixed(2)
        )
      : 0;
  chickProdSummary.saleableDocPct =
    chickProdSummary.totalEggsSet > 0
      ? Number(
          ((chickProdSummary.gradeASaleableDOCs / chickProdSummary.totalEggsSet) * 100).toFixed(2)
        )
      : 0;

  const vaccPackingSummary = vaccinationPackings.reduce(
    (acc, v) => {
      acc.count += 1;
      acc.totalSaleableChicksAvailable += Number(v.totalSaleableChicksAvailable || 0);
      acc.chicksVaccinated += Number(v.chicksVaccinated || 0);
      acc.boxesPacked += Number(v.boxesPacked || 0);
      acc.extraBufferChicks += Number(v.extraBufferChicks || 0);
      acc.totalChicksPacked += Number(v.totalChicksPacked || 0);
      return acc;
    },
    {
      count: 0,
      totalSaleableChicksAvailable: 0,
      chicksVaccinated: 0,
      boxesPacked: 0,
      extraBufferChicks: 0,
      totalChicksPacked: 0,
    }
  );

  // Deduplicated packed vs dispatched reconciliation for matched DOC Dispatch rows
  const batchTotalDispatchMap = new Map(
    allDispatchesForMatchedBatches.map((r) => [String(r._id), Number(r.totalDispatched || 0)])
  );
  const seenPackedByBatch = new Map();
  let totalDispatchQtyFiltered = 0;
  let totalBoxesDispatched = 0;

  for (const d of docDispatches) {
    totalDispatchQtyFiltered += Number(d.dispatchQuantity || 0);
    totalBoxesDispatched += Number(d.boxesDispatched || 0);
    const bId = String(d.batch?._id || d.batch);
    if (!seenPackedByBatch.has(bId)) {
      seenPackedByBatch.set(bId, Number(d.vaccinationPacking?.totalChicksPacked || 0));
    }
  }
  let distinctPackedForDispatchedBatches = 0;
  let remainingPackedAcrossDispatchedBatches = 0;
  for (const [bId, packedTotal] of seenPackedByBatch.entries()) {
    distinctPackedForDispatchedBatches += packedTotal;
    remainingPackedAcrossDispatchedBatches += Math.max(
      0,
      packedTotal - (batchTotalDispatchMap.get(bId) || 0)
    );
  }

  const docDispatchSummary = {
    count: docDispatches.length,
    totalDispatchedQty: totalDispatchQtyFiltered,
    totalBoxesDispatched,
    distinctPackedChicksInBatches: distinctPackedForDispatchedBatches,
    remainingPackedQty: remainingPackedAcrossDispatchedBatches,
  };

  // For Batch Summary Report, always compute batch totals from full batch lifecycle docs
  // using unfiltered dispatches/pullouts/vaccinations for those matched batches so batch totals never skew when date/status filter is on!
  const batchAllStageFilter = { batch: { $in: batchIds } };
  const [batchEnvAll, batchCandAll, batchTransAll, batchPullAll, batchVaccAll, batchDispAll] =
    batchIds.length > 0
      ? await Promise.all([
          HatcheryEnvironmentLog.find({ ...baseScope, ...batchAllStageFilter })
            .select('batch deviations.hasDeviation')
            .lean(),
          HatcheryCandlingAudit.find({ ...baseScope, ...batchAllStageFilter })
            .select('batch eggsInspected fertileEggs infertileClearEggs earlyDeadEggs rottenExplodedEggs')
            .lean(),
          HatcheryHatcherTransfer.find({ ...baseScope, ...batchAllStageFilter })
            .select('batch eggsTransferred')
            .lean(),
          HatcheryPullout.find({ ...baseScope, ...batchAllStageFilter })
            .select(
              'batch totalEggsSet eggsTransferredToHatcher totalChicksHathed gradeASaleableDOCs weakChicks deformedChicks unhatchedEggs rottenOrOtherWaste'
            )
            .lean(),
          HatcheryVaccinationPacking.find({ ...baseScope, ...batchAllStageFilter })
            .select('batch chicksVaccinated boxesPacked totalChicksPacked')
            .lean(),
          HatcheryDocDispatch.find({ ...baseScope, ...batchAllStageFilter })
            .select('batch dispatchQuantity')
            .lean(),
        ])
      : [[], [], [], [], [], []];

  const batchSummaryRows = buildBatchSummaryRows({
    batches: batchCtx.batches,
    envLogs: batchEnvAll,
    candlings: batchCandAll,
    transfers: batchTransAll,
    pullouts: batchPullAll,
    vaccinations: batchVaccAll,
    dispatches: batchDispAll,
  });

  const batchSummaryTotals = batchSummaryRows.reduce(
    (acc, r) => {
      acc.count += 1;
      acc.totalEggsSet += r.totalEggsSet;
      acc.eggsLoadedInSetter += r.eggsLoadedInSetter;
      acc.totalCandledEggs += r.totalCandledEggs;
      acc.fertileEggs += r.fertileEggs;
      acc.eggsTransferredToHatcher += r.eggsTransferredToHatcher;
      acc.totalChicksHatched += r.totalChicksHatched;
      acc.gradeASaleableDOCs += r.gradeASaleableDOCs;
      acc.weakAndDeformedChicks += r.weakAndDeformedChicks;
      acc.chicksVaccinated += r.chicksVaccinated;
      acc.totalChicksPacked += r.totalChicksPacked;
      acc.totalDocsDispatched += r.totalDocsDispatched;
      acc.remainingPackedDocs += r.remainingPackedDocs;
      return acc;
    },
    {
      count: 0,
      totalEggsSet: 0,
      eggsLoadedInSetter: 0,
      totalCandledEggs: 0,
      fertileEggs: 0,
      eggsTransferredToHatcher: 0,
      totalChicksHatched: 0,
      gradeASaleableDOCs: 0,
      weakAndDeformedChicks: 0,
      chicksVaccinated: 0,
      totalChicksPacked: 0,
      totalDocsDispatched: 0,
      remainingPackedDocs: 0,
    }
  );

  return {
    generatedAt: new Date().toISOString(),
    filters: {
      fromDate: filters.fromDate || null,
      toDate: filters.toDate || null,
      batchId: filters.batchId || null,
      lifecycleStatus: filters.lifecycleStatus || null,
      dispatchStatus: filters.dispatchStatus || null,
      search: filters.search || '',
      reportType: filters.reportType,
    },
    filterOptions: {
      branches,
      batches: allBatchesForDropdown,
      lifecycleStatuses: INCUBATION_LIFECYCLE_STATUSES,
      dispatchStatuses: DOC_DISPATCH_RECORD_STATUSES,
    },
    reports: {
      eggInward: { summary: inwardSummary, rows: inwards },
      gradingFumigation: {
        summary: gradingSummary,
        gradings,
        fumigations,
      },
      incubation: {
        summary: incubationSummary,
        setterLoadings,
        environmentLogs,
        machines,
      },
      candling: { summary: candlingTotals, rows: candlings },
      hatcherTransfer: { summary: transferSummary, rows: hatcherTransfers },
      chickProduction: { summary: chickProdSummary, rows: pullouts },
      vaccinationPacking: { summary: vaccPackingSummary, rows: vaccinationPackings },
      docDispatch: { summary: docDispatchSummary, rows: docDispatches },
      batchSummary: { summary: batchSummaryTotals, rows: batchSummaryRows },
    },
  };
}
