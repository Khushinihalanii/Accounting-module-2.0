import React, { useState, useEffect, useCallback } from 'react';
import {
  ClipboardList,
  Plus,
  Search,
  Eye,
  Edit2,
  Trash2,
  Send,
  CheckCircle2,
  Save,
  RefreshCw,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileEdit,
  Layers,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederOperationsApi } from '../../api/breederOperations.js';
import {
  breederMastersAdapter,
  formatMasterOptionLabel,
  normalizeFlockOption,
} from '../../api/breederMastersAdapter.js';
import Modal from '../../components/common/Modal.jsx';
import BreederDeleteModal from '../../components/breeder/BreederDeleteModal.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const DAILY_STEPS = [
  { id: 'basic', title: 'Basic Information', subtitle: 'Date, shed and flock' },
  { id: 'birds', title: 'Bird Population', subtitle: 'Counts and weights' },
  { id: 'environment', title: 'Water & Environment', subtitle: 'Water, temperature' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const WATER_UNITS = ['Liters', 'Gallons', 'mL'];
const TEMP_UNITS = ['C', 'F'];
const BIRD_STAGES = ['Brooding', 'Growing', 'Layering'];
function getAllowedCullingDispositions(birdStage) {
  if (birdStage === 'Brooding') {
    return [
      { value: 'Dead', label: 'Dead / Disposal' },
      { value: 'Other', label: 'Other Disposal' },
    ];
  }
  return [
    { value: '', label: 'Select Disposition' },
    { value: 'Sold', label: 'Sold' },
    { value: 'Dead', label: 'Dead / Disposal' },
    { value: 'Other', label: 'Other Disposal' },
  ];
}

function formatCullingDispositionLabel(val) {
  if (!val) return '';
  if (val === 'Dead' || val === 'Disposal') return 'Dead / Disposal';
  return val;
}

const STATUS_BADGE_MAP = {
  draft: {
    label: 'Draft',
    bg: '#fffbeb',
    color: '#b45309',
    border: '#fde68a',
  },
  pending_approval: {
    label: 'Pending Approval',
    bg: '#eff6ff',
    color: '#1d4ed8',
    border: '#bfdbfe',
  },
  approved: {
    label: 'Approved',
    bg: '#ecfdf5',
    color: '#047857',
    border: '#a7f3d0',
  },
};

const FORM_SECTION_STYLE = {
  backgroundColor: 'var(--bg-subtle, #f8fafc)',
  border: '1px solid var(--border-light, #e2e8f0)',
  borderRadius: '8px',
  padding: '1rem',
  display: 'flex',
  flexDirection: 'column',
  gap: '0.8rem',
};

const FORM_SECTION_TITLE_STYLE = {
  fontWeight: 700,
  fontSize: '0.84rem',
  color: 'var(--text-main, #0f172a)',
  letterSpacing: '0.01em',
  borderBottom: '1px solid var(--border-light, #e2e8f0)',
  paddingBottom: '0.45rem',
};

function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildEmptyForm() {
  return {
    logDate: getTodayDateKey(),
    shed: '',
    flock: '',
    birdStage: 'Brooding',
    openingFemale: '',
    openingMale: '',
    additionsFemale: 0,
    additionsMale: 0,
    mortalityFemale: 0,
    mortalityMale: 0,
    cullingFemale: 0,
    cullingMale: 0,
    cullingDisposition: '',
    avgFemaleWeightGrams: '',
    avgMaleWeightGrams: '',
    waterIntake: '',
    waterUnit: 'Liters',
    minTemp: '',
    maxTemp: '',
    tempUnit: 'C',
    remarks: '',
  };
}

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
}

function formatSignedNumber(val, suffix = '') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '-';
  const num = Number(val);
  const prefix = num > 0 ? '+' : '';
  return `${prefix}${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}${suffix}`;
}

const PERF_INDICATOR_STYLE = {
  'Above Standard': { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' },
  'Within Standard': { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  'Below Standard': { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' },
  'Standard Not Configured': { bg: '#f8fafc', color: '#475569', border: '#cbd5e1' },
  'Not Available': { bg: '#f8fafc', color: '#64748b', border: '#e2e8f0' },
};

export default function BreederDailyPerformancePage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const branchId = selectedBranch?._id || '';

  const canCreate = hasPermission('breeder_production.create');
  const canUpdate = hasPermission('breeder_production.update');
  const canSubmit = canCreate || canUpdate;
  const canApprove = hasPermission('breeder_production.approve');

  const [logs, setLogs] = useState([]);
  const [stats, setStats] = useState({ total: 0, draft: 0, pendingApproval: 0, approved: 0 });
  const [stageSummary, setStageSummary] = useState({ Brooding: 0, Growing: 0, Layering: 0 });
  const [cullingSummaryByStage, setCullingSummaryByStage] = useState({
    Brooding: { female: 0, male: 0, total: 0 },
    Growing: { female: 0, male: 0, total: 0 },
    Layering: { female: 0, male: 0, total: 0 },
    total: { female: 0, male: 0, total: 0 },
  });
  const [sheds, setSheds] = useState([]);
  const [flocks, setFlocks] = useState([]);
  const [shedFlocks, setShedFlocks] = useState([]);
  const [loadingShedFlocks, setLoadingShedFlocks] = useState(false);
  const [masterError, setMasterError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [shedFilter, setShedFilter] = useState('');
  const [flockFilter, setFlockFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(buildEmptyForm);
  const [loadingOpening, setLoadingOpening] = useState(false);
  const [standardPreview, setStandardPreview] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingLog, setViewingLog] = useState(null);
  const [loadingView, setLoadingView] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const reloadAll = useCallback(
    async ({ showSpinner = false } = {}) => {
      if (!companyId || loadingBranches || hasNoAssignedBranches) {
        setLoading(false);
        return;
      }
      if (showSpinner) setRefreshing(true);
      try {
        const [logRes, shedMeta, flockMeta] = await Promise.all([
          breederOperationsApi.dailyLogs.list(companyId, {
            branchId: branchId || undefined,
            page,
            limit: 15,
            search: search || undefined,
            shedId: shedFilter || undefined,
            flockId: flockFilter || undefined,
            status: statusFilter || undefined,
            date: dateFilter || undefined,
          }),
          breederMastersAdapter.listShedsWithMeta(companyId),
          breederMastersAdapter.listFlocksWithMeta(companyId),
        ]);

        setLogs(logRes?.logs || []);
        setStats(
          logRes?.stats || {
            total: logRes?.pagination?.total || 0,
            draft: 0,
            pendingApproval: 0,
            approved: 0,
          }
        );
        setStageSummary(logRes?.stageSummary || { Brooding: 0, Growing: 0, Layering: 0 });
        setCullingSummaryByStage(
          logRes?.cullingSummaryByStage || {
            Brooding: { female: 0, male: 0, total: 0 },
            Growing: { female: 0, male: 0, total: 0 },
            Layering: { female: 0, male: 0, total: 0 },
            total: { female: 0, male: 0, total: 0 },
          }
        );
        setPagination(logRes?.pagination || { page: 1, limit: 15, total: 0, pages: 1 });
        setSheds(shedMeta.items || []);
        setFlocks(flockMeta.items || []);
        setMasterError([shedMeta.apiError, flockMeta.apiError].filter(Boolean).join(' | '));
      } catch (err) {
        notify.error(err?.message || 'Failed to load Daily Shed Performance entries.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [companyId, branchId, loadingBranches, hasNoAssignedBranches, page, search, shedFilter, flockFilter, statusFilter, dateFilter, notify]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      if (loadingBranches) return;
      if (!companyId || hasNoAssignedBranches) {
        if (!cancelled) {
          setLogs([]);
          setLoading(false);
        }
        return;
      }
      try {
        const [logRes, shedMeta, flockMeta] = await Promise.all([
          breederOperationsApi.dailyLogs.list(companyId, {
            branchId: branchId || undefined,
            page,
            limit: 15,
            search: search || undefined,
            shedId: shedFilter || undefined,
            flockId: flockFilter || undefined,
            status: statusFilter || undefined,
            date: dateFilter || undefined,
          }),
          breederMastersAdapter.listShedsWithMeta(companyId),
          breederMastersAdapter.listFlocksWithMeta(companyId),
        ]);
        if (cancelled) return;
        setLogs(logRes?.logs || []);
        setStats(
          logRes?.stats || {
            total: logRes?.pagination?.total || 0,
            draft: 0,
            pendingApproval: 0,
            approved: 0,
          }
        );
        setStageSummary(logRes?.stageSummary || { Brooding: 0, Growing: 0, Layering: 0 });
        setCullingSummaryByStage(
          logRes?.cullingSummaryByStage || {
            Brooding: { female: 0, male: 0, total: 0 },
            Growing: { female: 0, male: 0, total: 0 },
            Layering: { female: 0, male: 0, total: 0 },
            total: { female: 0, male: 0, total: 0 },
          }
        );
        setPagination(logRes?.pagination || { page: 1, limit: 15, total: 0, pages: 1 });
        setSheds(shedMeta.items || []);
        setFlocks(flockMeta.items || []);
        setMasterError([shedMeta.apiError, flockMeta.apiError].filter(Boolean).join(' | '));
      } catch (err) {
        if (!cancelled) {
          notify.error(err?.message || 'Failed to load Daily Shed Performance entries.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [companyId, branchId, loadingBranches, hasNoAssignedBranches, page, search, shedFilter, flockFilter, statusFilter, dateFilter, notify]);

  const fetchOpeningCountsForSelection = useCallback(
    async (shedId, flockId, logDate, { updateCounts = true } = {}) => {
      if (!companyId || !shedId || !flockId) {
        setStandardPreview(null);
        return;
      }
      setLoadingOpening(true);
      try {
        const res = await breederOperationsApi.dailyLogs.getOpeningCounts(companyId, {
          shedId,
          flockId,
          logDate: logDate || undefined,
        });
        setStandardPreview({
          housingDateKey: res?.housingDateKey || null,
          flockAge: res?.flockAge || null,
          breed: res?.breed || null,
          breedStandard: res?.breedStandard || null,
        });
        if (updateCounts) {
          setForm((prev) => {
            if (prev.shed !== shedId || prev.flock !== flockId) return prev;
            const nextStage = res?.birdStage || prev.birdStage || 'Brooding';
            const totalCull = Number(prev.cullingFemale || 0) + Number(prev.cullingMale || 0);
            let nextDisp = prev.cullingDisposition;
            if (nextStage === 'Brooding' && nextDisp === 'Sold') {
              nextDisp = totalCull > 0 ? 'Dead' : '';
            }
            return {
              ...prev,
              birdStage: nextStage,
              cullingDisposition: nextDisp,
              openingFemale: String(res?.openingFemale ?? 0),
              openingMale: String(res?.openingMale ?? 0),
            };
          });
        }
      } catch {
        setStandardPreview(null);
        if (updateCounts) {
          const local = breederMastersAdapter.resolveLocalOpeningCounts(shedId, flocks, flockId);
          setForm((prev) => ({
            ...prev,
            openingFemale: String(local.openingFemale),
            openingMale: String(local.openingMale),
          }));
        }
      } finally {
        setLoadingOpening(false);
      }
    },
    [companyId, flocks]
  );

  const loadFlocksForSelectedShed = useCallback(
    async (shedId, { preserveFlockId = '', autoPickFirst = false, logDate = '', updateCounts = false } = {}) => {
      if (!companyId || !shedId) {
        setShedFlocks([]);
        return [];
      }
      setLoadingShedFlocks(true);
      try {
        const res = await breederOperationsApi.dailyLogs.listFlockOptions(companyId, {
          shedId,
        });
        const rawList = Array.isArray(res?.flocks) ? res.flocks : Array.isArray(res?.data?.flocks) ? res.data.flocks : [];
        const normalized = rawList.map(normalizeFlockOption).filter((f) => f && f.status === 'active');
        setShedFlocks(normalized);

        const currentBelongs = preserveFlockId && normalized.some((f) => f._id === preserveFlockId);
        if (!currentBelongs) {
          const nextFlockId = autoPickFirst && normalized[0]?._id ? normalized[0]._id : '';
          setForm((prev) => {
            if (prev.shed !== shedId) return prev;
            if (!nextFlockId) {
              return {
                ...prev,
                flock: '',
                openingFemale: '',
                openingMale: '',
              };
            }
            return {
              ...prev,
              flock: nextFlockId,
            };
          });
          if (!nextFlockId) {
            setStandardPreview(null);
          } else {
            await fetchOpeningCountsForSelection(shedId, nextFlockId, logDate || getTodayDateKey(), {
              updateCounts,
            });
          }
        } else if (preserveFlockId) {
          await fetchOpeningCountsForSelection(shedId, preserveFlockId, logDate || getTodayDateKey(), {
            updateCounts,
          });
        }

        return normalized;
      } catch {
        // Fallback to local shed matching if option endpoint fails unexpectedly
        const localMatches = flocks.filter(
          (f) => String(f.shedId || '') === String(shedId) || f.currentSheds?.some((s) => s.shedId === shedId)
        );
        setShedFlocks(localMatches);
        return localMatches;
      } finally {
        setLoadingShedFlocks(false);
      }
    },
    [companyId, flocks, fetchOpeningCountsForSelection]
  );

  const openCreateModal = () => {
    const defaultShedId = sheds[0]?._id || '';
    const todayKey = getTodayDateKey();
    setEditing(null);
    setFormError('');
    setStandardPreview(null);
    setShedFlocks([]);
    setForm({
      ...buildEmptyForm(),
      logDate: todayKey,
      shed: defaultShedId,
      flock: '',
    });
    setModalOpen(true);

    if (defaultShedId) {
      loadFlocksForSelectedShed(defaultShedId, {
        autoPickFirst: true,
        logDate: todayKey,
        updateCounts: true,
      });
    }
  };

  const openEditModal = (log) => {
    if (log.status !== 'draft') return;
    const initShed = log.shed?._id || log.shed || '';
    const initFlock = log.flock?._id || log.flock || '';
    const initDate =
      log.logDateKey ||
      (log.logDate ? new Date(log.logDate).toISOString().slice(0, 10) : getTodayDateKey());
    setEditing(log);
    setFormError('');
    setStandardPreview(
      log.standardComparison
        ? {
            flockAge: log.flockAge || log.standardComparison.age || null,
            breed: log.flock?.breed || log.standardComparison.breed || null,
            breedStandard: {
              configured: Boolean(log.standardComparison.configured),
              message: log.standardComparison.message || '',
              ageWeek: log.standardComparison.curveAgeWeek,
              stdHdpPct: log.standardComparison.eggProduction?.expectedPct ?? null,
              stdHatchableEggPct: log.standardComparison.hatchableEggs?.expectedPct ?? null,
              stdCumMortalityPct: log.standardComparison.mortality?.expectedCumPct ?? null,
            },
          }
        : null
    );
    setForm({
      logDate: initDate,
      shed: initShed,
      flock: initFlock,
      birdStage: log.birdStage || 'Brooding',
      openingFemale: String(log.openingFemale ?? 0),
      openingMale: String(log.openingMale ?? 0),
      additionsFemale: log.additionsFemale ?? 0,
      additionsMale: log.additionsMale ?? 0,
      mortalityFemale: log.mortalityFemale ?? 0,
      mortalityMale: log.mortalityMale ?? 0,
      cullingFemale: log.cullingFemale ?? 0,
      cullingMale: log.cullingMale ?? 0,
      cullingDisposition:
        (log.birdStage === 'Brooding' && log.cullingDisposition === 'Sold') ||
        log.cullingDisposition === 'Transferred'
          ? 'Dead'
          : log.cullingDisposition || '',
      avgFemaleWeightGrams:
        log.avgFemaleWeightGrams !== undefined && log.avgFemaleWeightGrams !== null
          ? String(log.avgFemaleWeightGrams)
          : '',
      avgMaleWeightGrams:
        log.avgMaleWeightGrams !== undefined && log.avgMaleWeightGrams !== null
          ? String(log.avgMaleWeightGrams)
          : '',
      waterIntake:
        log.waterIntake !== undefined && log.waterIntake !== null ? String(log.waterIntake) : '',
      waterUnit: log.waterUnit || 'Liters',
      minTemp: log.minTemp !== undefined && log.minTemp !== null ? String(log.minTemp) : '',
      maxTemp: log.maxTemp !== undefined && log.maxTemp !== null ? String(log.maxTemp) : '',
      tempUnit: log.tempUnit || 'C',
      remarks: log.remarks || '',
    });
    setModalOpen(true);
    if (initShed) {
      loadFlocksForSelectedShed(initShed, {
        preserveFlockId: initFlock,
        logDate: initDate,
        updateCounts: false,
      });
    } else {
      setShedFlocks([]);
    }
  };

  const openViewModal = async (log) => {
    if (!companyId) return;
    setViewingLog(log);
    setViewModalOpen(true);
    setLoadingView(true);
    try {
      const detail = await breederOperationsApi.dailyLogs.get(companyId, log._id);
      setViewingLog(detail);
    } catch (err) {
      notify.error(err?.message || 'Failed to load daily entry details.');
    } finally {
      setLoadingView(false);
    }
  };

  const handleFieldSelectionChange = (field, value) => {
    if (field === 'shed') {
      const currentFlockId = form.flock;
      const stillBelongs =
        Boolean(value) &&
        shedFlocks.length > 0 &&
        shedFlocks.some((f) => f._id === currentFlockId && (f.currentSheds?.some((s) => s.shedId === value)));

      setForm((prev) => ({
        ...prev,
        shed: value,
        flock: stillBelongs ? prev.flock : '',
        openingFemale: stillBelongs ? prev.openingFemale : '',
        openingMale: stillBelongs ? prev.openingMale : '',
      }));
      if (!stillBelongs) {
        setStandardPreview(null);
      }
      if (value) {
        loadFlocksForSelectedShed(value, {
          preserveFlockId: currentFlockId,
          autoPickFirst: false,
          logDate: form.logDate,
          updateCounts: !editing,
        });
      } else {
        setShedFlocks([]);
      }
      return;
    }

    const nextForm = { ...form, [field]: value };
    setForm(nextForm);
    if (field === 'flock' || field === 'logDate') {
      if (field === 'flock' && !value) {
        setForm((prev) => ({ ...prev, flock: '', openingFemale: '', openingMale: '' }));
        setStandardPreview(null);
        return;
      }
      if (nextForm.shed && nextForm.flock) {
        fetchOpeningCountsForSelection(nextForm.shed, nextForm.flock, nextForm.logDate, {
          updateCounts: !editing,
        });
      }
    }
  };

  const resetFilters = () => {
    setPage(1);
    setSearch('');
    setDateFilter('');
    setShedFilter('');
    setFlockFilter('');
    setStatusFilter('');
  };

  const hasActiveFilters = Boolean(search || dateFilter || shedFilter || flockFilter || statusFilter);

  // Live Closing Bird Calculations (Opening + Additions - Mortality - Culling)
  const openFNum = form.openingFemale === '' ? 0 : Number(form.openingFemale);
  const openMNum = form.openingMale === '' ? 0 : Number(form.openingMale);
  const addFNum = Number(form.additionsFemale || 0);
  const addMNum = Number(form.additionsMale || 0);
  const mortFNum = Number(form.mortalityFemale || 0);
  const mortMNum = Number(form.mortalityMale || 0);
  const cullFNum = Number(form.cullingFemale || 0);
  const cullMNum = Number(form.cullingMale || 0);

  const computedClosingFemale = Number.isFinite(openFNum)
    ? openFNum + addFNum - mortFNum - cullFNum
    : 0;
  const computedClosingMale = Number.isFinite(openMNum)
    ? openMNum + addMNum - mortMNum - cullMNum
    : 0;

  // The first rule that is not met: [field id, message]
  const findProblem = () => {
    if (!form.logDate) return ['daily-log-date', 'Date of entry is required.'];
    if (!form.shed) return ['daily-log-shed', 'Shed selection is required.'];
    if (!form.flock) return ['daily-log-flock', 'Flock / Batch selection is required.'];

    const checkWhole = [
      ['daily-opening-female', 'Opening female bird count', form.openingFemale === '' ? null : Number(form.openingFemale)],
      ['daily-opening-male', 'Opening male bird count', form.openingMale === '' ? null : Number(form.openingMale)],
      ['daily-add-female', 'Female additions', addFNum],
      ['daily-add-male', 'Male additions', addMNum],
      ['daily-mortality-female', 'Female mortality', mortFNum],
      ['daily-mortality-male', 'Male mortality', mortMNum],
      ['daily-culling-female', 'Female culling', cullFNum],
      ['daily-culling-male', 'Male culling', cullMNum],
    ];

    for (const [id, label, val] of checkWhole) {
      if (val === null || !Number.isFinite(val) || val < 0 || !Number.isInteger(val)) {
        return [id, `${label} must be a non-negative whole number.`];
      }
    }

    const availF = openFNum + addFNum;
    if (mortFNum > availF) {
      return ['daily-mortality-female', `Female mortality (${mortFNum}) cannot exceed available ${form.birdStage} female birds (${availF}).`];
    }
    if (cullFNum > availF - mortFNum) {
      return ['daily-culling-female', `Female culling (${cullFNum}) cannot exceed available ${form.birdStage} female birds (${availF - mortFNum} after mortality).`];
    }

    const availM = openMNum + addMNum;
    if (mortMNum > availM) {
      return ['daily-mortality-male', `Male mortality (${mortMNum}) cannot exceed available ${form.birdStage} male birds (${availM}).`];
    }
    if (cullMNum > availM - mortMNum) {
      return ['daily-culling-male', `Male culling (${cullMNum}) cannot exceed available ${form.birdStage} male birds (${availM - mortMNum} after mortality).`];
    }

    const totalCullNum = cullFNum + cullMNum;
    if (form.birdStage === 'Brooding' && form.cullingDisposition === 'Sold') {
      return ['daily-culling-disp', 'Brooding culling cannot be marked as Sold. Record Brooding culled birds as Dead / Disposal.'];
    }
    if (totalCullNum > 0 && !form.cullingDisposition) {
      return ['daily-culling-disp', 'Please select a Culling Disposition for culled birds.'];
    }
    if (totalCullNum === 0 && form.cullingDisposition === 'Sold') {
      return ['daily-culling-disp', 'Sold disposition requires Female or Male Culling quantity greater than 0.'];
    }

    if (form.avgFemaleWeightGrams !== '' && (!Number.isFinite(Number(form.avgFemaleWeightGrams)) || Number(form.avgFemaleWeightGrams) < 0)) {
      return ['daily-weight-female', 'Average female bird weight cannot be negative.'];
    }
    if (form.avgMaleWeightGrams !== '' && (!Number.isFinite(Number(form.avgMaleWeightGrams)) || Number(form.avgMaleWeightGrams) < 0)) {
      return ['daily-weight-male', 'Average male bird weight cannot be negative.'];
    }

    if (
      form.waterIntake !== '' &&
      (!Number.isFinite(Number(form.waterIntake)) || Number(form.waterIntake) < 0)
    ) {
      return ['daily-water-intake', 'Water intake cannot be negative.'];
    }

    if (form.minTemp !== '' && !Number.isFinite(Number(form.minTemp))) {
      return ['daily-min-temp', 'Minimum temperature must be a valid number.'];
    }
    if (form.maxTemp !== '' && !Number.isFinite(Number(form.maxTemp))) {
      return ['daily-max-temp', 'Maximum temperature must be a valid number.'];
    }
    if (
      form.minTemp !== '' &&
      form.maxTemp !== '' &&
      Number(form.minTemp) > Number(form.maxTemp)
    ) {
      return ['daily-max-temp', 'Minimum temperature cannot be greater than maximum temperature.'];
    }

    return null;
  };

  const validateFormClient = () => findProblem()?.[1] || '';

  const collectErrors = () => {
    const problem = findProblem();
    return problem ? { [problem[0]]: problem[1] } : {};
  };

  const buildPayload = () => ({
    logDate: form.logDate,
    shed: form.shed,
    flock: form.flock,
    birdStage: form.birdStage,
    openingFemale: Number(form.openingFemale),
    openingMale: Number(form.openingMale),
    additionsFemale: Number(form.additionsFemale || 0),
    additionsMale: Number(form.additionsMale || 0),
    mortalityFemale: Number(form.mortalityFemale || 0),
    mortalityMale: Number(form.mortalityMale || 0),
    cullingFemale: Number(form.cullingFemale || 0),
    cullingMale: Number(form.cullingMale || 0),
    cullingDisposition:
      Number(form.cullingFemale || 0) + Number(form.cullingMale || 0) > 0
        ? form.cullingDisposition || (form.birdStage === 'Brooding' ? 'Dead' : '')
        : '',
    avgFemaleWeightGrams: form.avgFemaleWeightGrams === '' ? null : Number(form.avgFemaleWeightGrams),
    avgMaleWeightGrams: form.avgMaleWeightGrams === '' ? null : Number(form.avgMaleWeightGrams),
    waterIntake: form.waterIntake === '' ? 0 : Number(form.waterIntake),
    waterUnit: form.waterUnit,
    minTemp: form.minTemp === '' ? null : Number(form.minTemp),
    maxTemp: form.maxTemp === '' ? null : Number(form.maxTemp),
    tempUnit: form.tempUnit,
    remarks: String(form.remarks || '').trim(),
  });

  const handleSave = async (e, nextAction = 'draft') => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (!companyId) return;

    const validationError = validateFormClient();
    if (validationError) {
      setFormError(validationError);
      return;
    }

    if (
      nextAction === 'approve' &&
      !window.confirm(
        'Approve this Daily Shed Performance entry? Approved records are locked and update flock live bird counts.'
      )
    ) {
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const payload = buildPayload();
      let saved;
      if (editing?._id) {
        saved = await breederOperationsApi.dailyLogs.update(companyId, editing._id, payload);
      } else {
        saved = await breederOperationsApi.dailyLogs.create(companyId, payload);
      }

      if (nextAction === 'submit' && saved?._id) {
        await breederOperationsApi.dailyLogs.submit(companyId, saved._id);
        notify.success('Daily shed performance entry submitted for approval.');
      } else if (nextAction === 'approve' && saved?._id) {
        await breederOperationsApi.dailyLogs.approve(companyId, saved._id);
        notify.success('Daily shed performance entry saved and approved.');
      } else {
        notify.success(
          editing?._id
            ? 'Daily shed performance draft updated successfully.'
            : 'Daily shed performance draft saved successfully.'
        );
      }

      setModalOpen(false);
      await reloadAll({ showSpinner: true });
    } catch (err) {
      setFormError(err?.message || 'Failed to save daily shed performance entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRow = async (log) => {
    if (!companyId || log.status !== 'draft') return;
    if (!window.confirm(`Submit entry ${log.logNumber} (${log.logDateKey}) for approval?`)) {
      return;
    }
    try {
      await breederOperationsApi.dailyLogs.submit(companyId, log._id);
      notify.success(`Entry ${log.logNumber} submitted for approval.`);
      await reloadAll({ showSpinner: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to submit entry for approval.');
    }
  };

  const handleApproveRow = async (log) => {
    if (!companyId || log.status === 'approved') return;
    if (
      !window.confirm(
        `Approve entry ${log.logNumber} (${log.logDateKey})? Approved logs cannot be edited and will update flock live bird counts.`
      )
    ) {
      return;
    }
    try {
      await breederOperationsApi.dailyLogs.approve(companyId, log._id);
      notify.success(`Entry ${log.logNumber} approved.`);
      await reloadAll({ showSpinner: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to approve daily shed performance entry.');
    }
  };

  const openDeleteModal = (log) => {
    setDeleteError('');
    setDeleteTarget(log);
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await breederOperationsApi.dailyLogs.remove(companyId, deleteTarget._id);
      const deletedNum = deleteTarget.logNumber;
      setDeleteTarget(null);
      notify.success(`Daily log ${deletedNum} deleted successfully.`);
      if (logs.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await reloadAll({ showSpinner: true });
      }
    } catch (err) {
      setDeleteError(err?.message || 'Failed to delete daily shed performance entry.');
    } finally {
      setDeleting(false);
    }
  };

  if (!companyId) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Select a company to view and manage Daily Shed Performance entries.
      </div>
    );
  }

  const noMastersConfigured = !loading && !masterError && (sheds.length === 0 || flocks.length === 0);

  return (
    <div className="breeder-page">
      {/* Page Header */}
      <div className="breeder-page-header">
        <div>
          <h1 className="breeder-page-title">
            <ClipboardList size={22} style={{ color: 'var(--color-primary)', flexShrink: 0 }} aria-hidden="true" />
            <span>Daily Shed Performance</span>
          </h1>
          <p className="breeder-page-subtitle">
            Daily bird mortality, culling, live bird closing balances, water intake, and shed environment for{' '}
            <strong style={{ color: 'var(--text-main)' }}>{selectedCompany.name}</strong>
            {selectedBranch ? ` • ${selectedBranch.name}` : ' • All Branches'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary breeder-modal-btn"
            onClick={() => reloadAll({ showSpinner: true })}
            disabled={refreshing || loading}
            title="Refresh entries"
          >
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary breeder-modal-btn"
              onClick={openCreateModal}
            >
              <Plus size={16} aria-hidden="true" />
              <span>New Daily Entry</span>
            </button>
          )}
        </div>
      </div>

      {masterError && (
        <AlertBanner
          variant="warning"
          title="Master Data Access Notice"
          showToast={false}
          message={masterError}
        />
      )}

      {/* Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
        }}
      >
        <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '3px solid #2563eb' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Entries
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: 'var(--text-main)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.total)}
            </div>
          </div>
          <div style={{ padding: '0.6rem', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#2563eb' }}>
            <Layers size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '3px solid #d97706' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Draft
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#b45309', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.draft)}
            </div>
          </div>
          <div style={{ padding: '0.6rem', borderRadius: '8px', backgroundColor: '#fffbeb', color: '#b45309' }}>
            <FileEdit size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '3px solid #1d4ed8' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Pending Approval
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#1d4ed8', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.pendingApproval)}
            </div>
          </div>
          <div style={{ padding: '0.6rem', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#1d4ed8' }}>
            <Clock size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.15rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '3px solid #059669' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Approved
            </div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#047857', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.approved)}
            </div>
          </div>
          <div style={{ padding: '0.6rem', borderRadius: '8px', backgroundColor: '#ecfdf5', color: '#047857' }}>
            <CheckCircle2 size={18} aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Stage-wise Active Bird Counts & Stage-Wise Culling Summary */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1rem',
        }}
      >
        {/* Stage-Wise Live Birds Card */}
        <div
          className="card"
          style={{
            padding: '0.95rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.7rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Stage-Wise Live Birds
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#1e40af', backgroundColor: '#eff6ff', padding: '2px 8px', borderRadius: 999, border: '1px solid #bfdbfe' }}>
              Total: {formatInt(Number(stageSummary.Brooding || 0) + Number(stageSummary.Growing || 0) + Number(stageSummary.Layering || 0))}
            </span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '0.65rem',
            }}
          >
            <div style={{ padding: '0.55rem 0.7rem', borderRadius: 8, backgroundColor: '#f0f9ff', border: '1px solid #bae6fd' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#0369a1' }}>Brooding</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0c4a6e', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {formatInt(stageSummary.Brooding)}
              </div>
            </div>
            <div style={{ padding: '0.55rem 0.7rem', borderRadius: 8, backgroundColor: '#fffbeb', border: '1px solid #fde68a' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#b45309' }}>Growing</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#78350f', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {formatInt(stageSummary.Growing)}
              </div>
            </div>
            <div style={{ padding: '0.55rem 0.7rem', borderRadius: 8, backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#047857' }}>Layering</div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: '#064e3b', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {formatInt(stageSummary.Layering)}
              </div>
            </div>
          </div>
        </div>

        {/* Stage-Wise Culling (F / M) Card */}
        <div
          className="card"
          style={{
            padding: '0.95rem 1.15rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.7rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Stage-Wise Culling (Female / Male)
            </span>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#b45309', backgroundColor: '#fffbeb', padding: '2px 8px', borderRadius: 999, border: '1px solid #fde68a', fontVariantNumeric: 'tabular-nums' }}>
              Total: {formatInt(cullingSummaryByStage.total?.female)} / {formatInt(cullingSummaryByStage.total?.male)} ({formatInt(cullingSummaryByStage.total?.total)})
            </span>
          </div>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
              gap: '0.65rem',
            }}
          >
            <div style={{ padding: '0.55rem 0.7rem', borderRadius: 8, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#0369a1' }}>Brooding</div>
              <div style={{ fontSize: '0.98rem', fontWeight: 700, color: '#0f172a', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {formatInt(cullingSummaryByStage.Brooding?.female)} / {formatInt(cullingSummaryByStage.Brooding?.male)}
              </div>
            </div>
            <div style={{ padding: '0.55rem 0.7rem', borderRadius: 8, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#b45309' }}>Growing</div>
              <div style={{ fontSize: '0.98rem', fontWeight: 700, color: '#0f172a', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {formatInt(cullingSummaryByStage.Growing?.female)} / {formatInt(cullingSummaryByStage.Growing?.male)}
              </div>
            </div>
            <div style={{ padding: '0.55rem 0.7rem', borderRadius: 8, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#047857' }}>Layering</div>
              <div style={{ fontSize: '0.98rem', fontWeight: 700, color: '#0f172a', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
                {formatInt(cullingSummaryByStage.Layering?.female)} / {formatInt(cullingSummaryByStage.Layering?.male)}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="breeder-filter-bar">
        <div className="breeder-search-wrap">
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 11,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-dim)',
              pointerEvents: 'none',
            }}
            aria-hidden="true"
          />
          <input
            type="text"
            className="form-input"
            aria-label="Search daily entries"
            placeholder="Search Log # or remarks..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
        </div>

        <input
          type="date"
          className="form-input breeder-filter-control"
          aria-label="Filter by Entry Date"
          value={dateFilter}
          onChange={(e) => {
            setPage(1);
            setDateFilter(e.target.value);
          }}
          style={{ width: 160 }}
        />

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Shed"
          value={shedFilter}
          onChange={(e) => {
            setPage(1);
            setShedFilter(e.target.value);
          }}
          style={{ minWidth: 175, flex: '1 1 175px', maxWidth: 230 }}
        >
          <option value="">All Sheds</option>
          {sheds.map((s) => (
            <option key={s._id} value={s._id}>
              {formatMasterOptionLabel(s)}
            </option>
          ))}
        </select>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Flock"
          value={flockFilter}
          onChange={(e) => {
            setPage(1);
            setFlockFilter(e.target.value);
          }}
          style={{ minWidth: 185, flex: '1 1 185px', maxWidth: 245 }}
        >
          <option value="">All Flocks</option>
          {flocks.map((f) => (
            <option key={f._id} value={f._id}>
              {formatMasterOptionLabel(f)}
            </option>
          ))}
        </select>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          style={{ width: 155 }}
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="pending_approval">Pending Approval</option>
          <option value="approved">Approved</option>
        </select>

        {hasActiveFilters && (
          <button
            type="button"
            className="btn btn-sm btn-secondary"
            onClick={resetFilters}
            title="Reset filters"
            style={{ height: 38, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Table / Empty State */}
      <div className="breeder-table-card">
        {loading ? (
          <LoadingState message="Loading Daily Shed Performance entries..." />
        ) : logs.length === 0 ? (
          <EmptyState
            icon={ClipboardList}
            title="No Daily Shed Performance Entries"
            description={
              hasActiveFilters
                ? 'No entries match your active search or filter criteria. Try clearing filters.'
                : 'No daily shed performance logs have been recorded yet for this company.'
            }
            action={
              hasActiveFilters ? (
                <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                  Clear Filters
                </button>
              ) : canCreate ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} />
                  <span>New Daily Entry</span>
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="breeder-table-scroll" style={{ WebkitOverflowScrolling: 'touch' }}>
              <table className="data-table breeder-data-table" style={{ minWidth: '1460px' }}>
                <thead>
                  <tr>
                    <th style={{ minWidth: '120px' }}>Log Number</th>
                    <th style={{ minWidth: '110px' }}>Date</th>
                    <th style={{ minWidth: '170px' }}>Shed</th>
                    <th style={{ minWidth: '190px' }}>Flock / Batch</th>
                    <th style={{ minWidth: '110px' }}>Age / Week</th>
                    <th style={{ minWidth: '105px' }}>Stage</th>
                    <th style={{ textAlign: 'right', minWidth: '130px' }}>Opening (F / M)</th>
                    <th style={{ textAlign: 'right', minWidth: '130px' }}>Mortality (F / M)</th>
                    <th style={{ textAlign: 'right', minWidth: '145px' }}>Culling (F / M)</th>
                    <th style={{ textAlign: 'right', minWidth: '130px' }}>Closing (F / M)</th>
                    <th style={{ textAlign: 'right', minWidth: '120px' }}>Water Intake</th>
                    <th style={{ minWidth: '120px' }}>Temperature</th>
                    <th style={{ minWidth: '135px' }}>Vs Standard</th>
                    <th style={{ minWidth: '140px' }}>Status</th>
                    <th style={{ textAlign: 'right', minWidth: '160px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => {
                    const badge = STATUS_BADGE_MAP[log.status] || STATUS_BADGE_MAP.draft;
                    const isDraft = log.status === 'draft';
                    const isPending = log.status === 'pending_approval';
                    const hasTemp =
                      (log.minTemp !== null && log.minTemp !== undefined) ||
                      (log.maxTemp !== null && log.maxTemp !== undefined);
                    const stageColors =
                      log.birdStage === 'Layering'
                        ? { bg: '#ecfdf5', color: '#047857', border: '#a7f3d0' }
                        : log.birdStage === 'Growing'
                        ? { bg: '#fffbeb', color: '#b45309', border: '#fde68a' }
                        : { bg: '#f0f9ff', color: '#0369a1', border: '#bae6fd' };

                    return (
                      <tr key={log._id}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontWeight: 700,
                              backgroundColor: '#eff6ff',
                              color: '#1e40af',
                              border: '1px solid #bfdbfe',
                              padding: '3px 8px',
                              borderRadius: 4,
                              fontSize: '0.78rem',
                            }}
                          >
                            {log.logNumber}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem', fontVariantNumeric: 'tabular-nums' }}>
                          {log.logDateKey}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)', lineHeight: 1.3 }}>
                            {log.shed?.shedName || '-'}
                          </div>
                          {log.shed?.shedCode && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>
                              {log.shed.shedCode}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)', lineHeight: 1.3 }}>
                            {log.flock?.flockName || '-'}
                          </div>
                          {log.flock?.flockCode && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>
                              {log.flock.flockCode}
                            </div>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem' }}>
                          {log.flockAge?.weeks !== null && log.flockAge?.weeks !== undefined ? (
                            <div>
                              <span style={{ fontWeight: 700, color: '#0f172a' }}>{log.flockAge.label}</span>
                              {log.flockAge.curveAgeWeek && (
                                <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                                  Wk {log.flockAge.curveAgeWeek}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>-</span>
                          )}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 9px',
                              borderRadius: 999,
                              fontSize: '0.74rem',
                              fontWeight: 600,
                              backgroundColor: stageColors.bg,
                              color: stageColors.color,
                              border: `1px solid ${stageColors.border}`,
                            }}
                          >
                            {log.birdStage || 'Brooding'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 500 }}>
                          {formatInt(log.openingFemale)} / {formatInt(log.openingMale)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: '#b91c1c', fontWeight: 500 }}>
                          {formatInt(log.mortalityFemale)} / {formatInt(log.mortalityMale)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: '#b45309', fontWeight: 500 }}>
                          <div>
                            {formatInt(log.cullingFemale)} / {formatInt(log.cullingMale)}
                          </div>
                          {log.cullingDisposition && (Number(log.cullingFemale || 0) > 0 || Number(log.cullingMale || 0) > 0) && (
                            <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', marginTop: 2 }}>
                              {formatCullingDispositionLabel(log.cullingDisposition)}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 700, color: '#047857' }}>
                          {formatInt(log.closingFemale)} / {formatInt(log.closingMale)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {Number(log.waterIntake || 0).toLocaleString('en-IN')} {log.waterUnit || 'Liters'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem', color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                          {hasTemp
                            ? `${log.minTemp ?? '-'}–${log.maxTemp ?? '-'} °${log.tempUnit || 'C'}`
                            : '-'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {(() => {
                            const cmp = log.standardComparison;
                            const label = cmp?.configured ? cmp.overallIndicator : 'Standard Not Configured';
                            const st = PERF_INDICATOR_STYLE[label] || PERF_INDICATOR_STYLE['Not Available'];
                            return (
                              <span
                                title={
                                  cmp?.configured
                                    ? `Std HDP: ${cmp.eggProduction?.expectedPct ?? '-'}%, Std Cum Mort: ${cmp.mortality?.expectedCumPct ?? '-'}%`
                                    : cmp?.message || 'Standard data not configured for this flock age'
                                }
                                style={{
                                  display: 'inline-block',
                                  padding: '3px 9px',
                                  borderRadius: 999,
                                  fontSize: '0.72rem',
                                  fontWeight: 600,
                                  backgroundColor: st.bg,
                                  color: st.color,
                                  border: `1px solid ${st.border}`,
                                }}
                              >
                                {cmp?.configured ? label : 'No Std'}
                              </span>
                            );
                          })()}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 9px',
                              borderRadius: 999,
                              fontSize: '0.74rem',
                              fontWeight: 600,
                              backgroundColor: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                            }}
                          >
                            {badge.label}
                          </span>
                        </td>
                        <td className="breeder-actions-cell">
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="View Details"
                            aria-label={`View ${log.logNumber}`}
                            onClick={() => openViewModal(log)}
                          >
                            <Eye size={14} aria-hidden="true" />
                          </button>
                          {isDraft && canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary breeder-action-btn"
                              title="Edit Draft"
                              aria-label={`Edit ${log.logNumber}`}
                              onClick={() => openEditModal(log)}
                            >
                              <Edit2 size={14} aria-hidden="true" />
                            </button>
                          )}
                          {isDraft && canSubmit && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary breeder-action-btn"
                              title="Submit for Approval"
                              aria-label={`Submit ${log.logNumber} for approval`}
                              onClick={() => handleSubmitRow(log)}
                              style={{ color: '#1d4ed8' }}
                            >
                              <Send size={14} aria-hidden="true" />
                            </button>
                          )}
                          {(isDraft || isPending) && canApprove && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary breeder-action-btn"
                              title="Approve Entry"
                              aria-label={`Approve ${log.logNumber}`}
                              onClick={() => handleApproveRow(log)}
                              style={{ color: '#047857' }}
                            >
                              <CheckCircle2 size={14} aria-hidden="true" />
                            </button>
                          )}
                          {canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary breeder-action-btn"
                              title="Delete Entry"
                              aria-label={`Delete ${log.logNumber}`}
                              onClick={() => openDeleteModal(log)}
                              style={{ color: '#dc2626' }}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination.pages > 1 && (
              <div className="breeder-pagination-bar">
                <span>
                  Page <strong>{pagination.page}</strong> of <strong>{pagination.pages}</strong> ({pagination.total} entries)
                </span>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <ChevronLeft size={14} aria-hidden="true" /> Prev
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => setPage((p) => p + 1)}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    Next <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit Daily Shed Performance — ${editing.logNumber}`
            : 'New Daily Shed Performance Entry'
        }
        maxWidth="820px"
      >
        <StepperForm steps={DAILY_STEPS} getErrors={collectErrors} onSubmit={(e) => handleSave(e, 'draft')}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {formError && (
              <div
                role="alert"
                style={{
                  padding: '0.75rem 0.9rem',
                  borderRadius: 6,
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: '0.85rem',
                }}
              >
                {formError}
              </div>
            )}

            {noMastersConfigured && (
              <div
                style={{
                  padding: '0.7rem 0.9rem',
                  borderRadius: 6,
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: '0.84rem',
                }}
              >
                Active Shed and Flock master records are required before saving a Daily Shed Performance entry.
              </div>
            )}

            <FormStep id="basic">
            {/* A. Basic Information */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="section-basic-info">
              <div id="section-basic-info" style={FORM_SECTION_TITLE_STYLE}>
                A. Basic Information
              </div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <label className="form-label required" htmlFor="daily-log-date">
                    Date of Entry
                  </label>
                  <input
                    id="daily-log-date"
                    type="date"
                    className="form-input"
                    value={form.logDate}
                    onChange={(e) => handleFieldSelectionChange('logDate', e.target.value)}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label required" htmlFor="daily-log-shed">
                    Shed
                  </label>
                  <select
                    id="daily-log-shed"
                    className="form-select"
                    value={form.shed}
                    onChange={(e) => handleFieldSelectionChange('shed', e.target.value)}
                    required
                  >
                    <option value="">
                      {sheds.length === 0 ? '-- No Active Sheds Available --' : '-- Select Shed --'}
                    </option>
                    {sheds.map((s) => (
                      <option key={s._id} value={s._id}>
                        {formatMasterOptionLabel(s)}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label required" htmlFor="daily-log-flock">
                    Flock / Batch
                  </label>
                  <select
                    id="daily-log-flock"
                    className="form-select"
                    value={form.flock}
                    onChange={(e) => handleFieldSelectionChange('flock', e.target.value)}
                    disabled={!form.shed || loadingShedFlocks}
                    required
                  >
                    <option value="">
                      {!form.shed
                        ? '-- Select Shed First --'
                        : loadingShedFlocks
                        ? 'Loading flocks for shed...'
                        : shedFlocks.length === 0
                        ? '-- No Active Flocks in This Shed --'
                        : '-- Select Flock / Batch --'}
                    </option>
                    {shedFlocks.map((f) => (
                      <option key={f._id} value={f._id}>
                        {formatMasterOptionLabel(f)}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label required" htmlFor="daily-log-stage">
                    Bird Stage
                  </label>
                  <select
                    id="daily-log-stage"
                    className="form-select"
                    value={form.birdStage}
                    onChange={(e) => {
                      const nextStage = e.target.value;
                      setForm((p) => {
                        const totalCull = Number(p.cullingFemale || 0) + Number(p.cullingMale || 0);
                        let nextDisp = p.cullingDisposition;
                        if (nextStage === 'Brooding' && nextDisp === 'Sold') {
                          nextDisp = totalCull > 0 ? 'Dead' : '';
                        } else if (nextStage === 'Brooding' && totalCull > 0 && !nextDisp) {
                          nextDisp = 'Dead';
                        }
                        return { ...p, birdStage: nextStage, cullingDisposition: nextDisp };
                      });
                    }}
                    required
                  >
                    {BIRD_STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Calculated Flock Age & Matched Breed Standard Curve */}
              {standardPreview && (
                <div
                  style={{
                    marginTop: '0.35rem',
                    padding: '0.75rem 0.9rem',
                    borderRadius: 6,
                    backgroundColor: standardPreview.breedStandard?.configured ? '#eff6ff' : '#fffbeb',
                    border: `1px solid ${standardPreview.breedStandard?.configured ? '#bfdbfe' : '#fde68a'}`,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    fontSize: '0.82rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>
                      Breed: {standardPreview.breed?.breedName || 'Not linked'}
                      {standardPreview.breed?.breedCode ? ` (${standardPreview.breed.breedCode})` : ''}
                    </div>
                    <div style={{ color: '#475569', marginTop: 2 }}>
                      Auto Flock Age:{' '}
                      <strong>{standardPreview.flockAge?.fullLabel || 'Housing date not set'}</strong>
                      {standardPreview.flockAge?.curveAgeWeek
                        ? ` • Standard Curve Week ${standardPreview.flockAge.curveAgeWeek}`
                        : ''}
                    </div>
                  </div>
                  {standardPreview.breedStandard?.configured ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', color: '#1e3a8a' }}>
                      <span>
                        Std HDP: <strong>{standardPreview.breedStandard.stdHdpPct ?? '-'}%</strong>
                      </span>
                      <span>
                        Std Hatchable: <strong>{standardPreview.breedStandard.stdHatchableEggPct ?? '-'}%</strong>
                      </span>
                      <span>
                        Std Cum. Mort.: <strong>{standardPreview.breedStandard.stdCumMortalityPct ?? '-'}%</strong>
                      </span>
                    </div>
                  ) : (
                    <div style={{ fontWeight: 600, color: '#b45309' }}>
                      {standardPreview.breedStandard?.message || 'Standard data not configured for this flock age'}
                    </div>
                  )}
                </div>
              )}
            </section>
            </FormStep>

            <FormStep id="birds">
            {/* B. Bird Population */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="section-bird-population">
              <div
                id="section-bird-population"
                style={{
                  ...FORM_SECTION_TITLE_STYLE,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>B. Bird Population</span>
                {loadingOpening && (
                  <span style={{ fontWeight: 400, color: 'var(--text-muted)', fontSize: '0.76rem' }}>
                    Loading opening counts...
                  </span>
                )}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                  gap: '0.75rem',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <label className="form-label required" htmlFor="daily-opening-female">
                    Opening Female Birds
                  </label>
                  <input
                    id="daily-opening-female"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.openingFemale}
                    onChange={(e) => setForm((p) => ({ ...p, openingFemale: e.target.value }))}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-mortality-female">
                    Female Mortality
                  </label>
                  <input
                    id="daily-mortality-female"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.mortalityFemale}
                    onChange={(e) => setForm((p) => ({ ...p, mortalityFemale: e.target.value }))}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-culling-female">
                    Female Culling
                  </label>
                  <input
                    id="daily-culling-female"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.cullingFemale}
                    onChange={(e) => {
                      const nextF = e.target.value;
                      setForm((p) => {
                        const totalCull = Number(nextF || 0) + Number(p.cullingMale || 0);
                        let nextDisp = p.cullingDisposition;
                        if (totalCull === 0) {
                          nextDisp = '';
                        } else if (p.birdStage === 'Brooding' && (!nextDisp || nextDisp === 'Sold')) {
                          nextDisp = 'Dead';
                        }
                        return { ...p, cullingFemale: nextF, cullingDisposition: nextDisp };
                      });
                    }}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-closing-female">
                    Calculated Closing Female
                  </label>
                  <input
                    id="daily-closing-female"
                    type="text"
                    readOnly
                    disabled
                    className="form-input"
                    value={formatInt(computedClosingFemale)}
                    style={{
                      fontWeight: 700,
                      backgroundColor: computedClosingFemale < 0 ? '#fef2f2' : '#ecfdf5',
                      color: computedClosingFemale < 0 ? '#b91c1c' : '#065f46',
                    }}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label required" htmlFor="daily-opening-male">
                    Opening Male Birds
                  </label>
                  <input
                    id="daily-opening-male"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.openingMale}
                    onChange={(e) => setForm((p) => ({ ...p, openingMale: e.target.value }))}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-mortality-male">
                    Male Mortality
                  </label>
                  <input
                    id="daily-mortality-male"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.mortalityMale}
                    onChange={(e) => setForm((p) => ({ ...p, mortalityMale: e.target.value }))}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-culling-male">
                    Male Culling
                  </label>
                  <input
                    id="daily-culling-male"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.cullingMale}
                    onChange={(e) => {
                      const nextM = e.target.value;
                      setForm((p) => {
                        const totalCull = Number(p.cullingFemale || 0) + Number(nextM || 0);
                        let nextDisp = p.cullingDisposition;
                        if (totalCull === 0) {
                          nextDisp = '';
                        } else if (p.birdStage === 'Brooding' && (!nextDisp || nextDisp === 'Sold')) {
                          nextDisp = 'Dead';
                        }
                        return { ...p, cullingMale: nextM, cullingDisposition: nextDisp };
                      });
                    }}
                    required
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-closing-male">
                    Calculated Closing Male
                  </label>
                  <input
                    id="daily-closing-male"
                    type="text"
                    readOnly
                    disabled
                    className="form-input"
                    value={formatInt(computedClosingMale)}
                    style={{
                      fontWeight: 700,
                      backgroundColor: computedClosingMale < 0 ? '#fef2f2' : '#ecfdf5',
                      color: computedClosingMale < 0 ? '#b91c1c' : '#065f46',
                    }}
                  />
                </div>
              </div>

              {/* Additional Bird Movements, Culling Disposition & Weights */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                  gap: '0.75rem',
                  paddingTop: '0.4rem',
                  borderTop: '1px dashed var(--border-light, #e2e8f0)',
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-add-female">
                    Additions (Female)
                  </label>
                  <input
                    id="daily-add-female"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.additionsFemale}
                    onChange={(e) => setForm((p) => ({ ...p, additionsFemale: e.target.value }))}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-add-male">
                    Additions (Male)
                  </label>
                  <input
                    id="daily-add-male"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.additionsMale}
                    onChange={(e) => setForm((p) => ({ ...p, additionsMale: e.target.value }))}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label
                    className={cullFNum + cullMNum > 0 ? 'form-label required' : 'form-label'}
                    htmlFor="daily-culling-disp"
                  >
                    Culling Disposition ({form.birdStage})
                  </label>
                  <select
                    id="daily-culling-disp"
                    className="form-select"
                    value={form.cullingDisposition}
                    onChange={(e) => setForm((p) => ({ ...p, cullingDisposition: e.target.value }))}
                  >
                    {getAllowedCullingDispositions(form.birdStage).map((opt) => (
                      <option key={opt.value || 'none'} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-weight-female">
                    Avg Female Weight (g)
                  </label>
                  <input
                    id="daily-weight-female"
                    type="number"
                    min="0"
                    step="0.1"
                    className="form-input"
                    placeholder="Optional"
                    value={form.avgFemaleWeightGrams}
                    onChange={(e) => setForm((p) => ({ ...p, avgFemaleWeightGrams: e.target.value }))}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <label className="form-label" htmlFor="daily-weight-male">
                    Avg Male Weight (g)
                  </label>
                  <input
                    id="daily-weight-male"
                    type="number"
                    min="0"
                    step="0.1"
                    className="form-input"
                    placeholder="Optional"
                    value={form.avgMaleWeightGrams}
                    onChange={(e) => setForm((p) => ({ ...p, avgMaleWeightGrams: e.target.value }))}
                  />
                </div>
              </div>

              <div
                style={{
                  fontSize: '0.78rem',
                  color: '#475569',
                  backgroundColor: '#f8fafc',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: 6,
                  padding: '0.45rem 0.7rem',
                }}
              >
                {form.birdStage === 'Brooding'
                  ? 'Brooding Culling Rule: Culled brooding birds are recorded as Dead / Disposal (selling not allowed).'
                  : `${form.birdStage} Culling Rule: Culled ${form.birdStage.toLowerCase()} birds may be Sold or Dead / Disposal (deducted once via culling quantity).`}
                {' '}Closing = Opening + Additions - Mortality - Culling.
              </div>

              {/* Calculated Flock Age & Matched Breed Standard Curve */}
              {standardPreview && (
                <div
                  style={{
                    marginTop: '0.35rem',
                    padding: '0.75rem 0.9rem',
                    borderRadius: 6,
                    backgroundColor: standardPreview.breedStandard?.configured ? '#eff6ff' : '#fffbeb',
                    border: `1px solid ${standardPreview.breedStandard?.configured ? '#bfdbfe' : '#fde68a'}`,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    fontSize: '0.82rem',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, color: '#0f172a' }}>
                      Breed: {standardPreview.breed?.breedName || 'Not linked'}
                      {standardPreview.breed?.breedCode ? ` (${standardPreview.breed.breedCode})` : ''}
                    </div>
                    <div style={{ color: '#475569', marginTop: 2 }}>
                      Auto Flock Age:{' '}
                      <strong>{standardPreview.flockAge?.fullLabel || 'Housing date not set'}</strong>
                      {standardPreview.flockAge?.curveAgeWeek
                        ? ` • Standard Curve Week ${standardPreview.flockAge.curveAgeWeek}`
                        : ''}
                    </div>
                  </div>
                  {standardPreview.breedStandard?.configured ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', color: '#1e3a8a' }}>
                      <span>
                        Std HDP: <strong>{standardPreview.breedStandard.stdHdpPct ?? '-'}%</strong>
                      </span>
                      <span>
                        Std Hatchable: <strong>{standardPreview.breedStandard.stdHatchableEggPct ?? '-'}%</strong>
                      </span>
                      <span>
                        Std Cum. Mort.: <strong>{standardPreview.breedStandard.stdCumMortalityPct ?? '-'}%</strong>
                      </span>
                    </div>
                  ) : (
                    <div style={{ fontWeight: 600, color: '#b45309' }}>
                      {standardPreview.breedStandard?.message || 'Standard data not configured for this flock age'}
                    </div>
                  )}
                </div>
              )}
            </section>
            </FormStep>

            <FormStep id="environment" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* C. Water Consumption & D. Shed Environment */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
                gap: '0.95rem',
              }}
            >
              <section style={FORM_SECTION_STYLE} aria-labelledby="section-water-consumption">
                <div id="section-water-consumption" style={FORM_SECTION_TITLE_STYLE}>
                  C. Water Consumption
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <label className="form-label" htmlFor="daily-water-intake">
                      Water Intake
                    </label>
                    <input
                      id="daily-water-intake"
                      type="number"
                      min="0"
                      step="any"
                      className="form-input"
                      placeholder="0"
                      value={form.waterIntake}
                      onChange={(e) => setForm((p) => ({ ...p, waterIntake: e.target.value }))}
                    />
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <label className="form-label" htmlFor="daily-water-unit">
                      Water Unit
                    </label>
                    <select
                      id="daily-water-unit"
                      className="form-select"
                      value={form.waterUnit}
                      onChange={(e) => setForm((p) => ({ ...p, waterUnit: e.target.value }))}
                    >
                      {WATER_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>

              <section style={FORM_SECTION_STYLE} aria-labelledby="section-shed-environment">
                <div id="section-shed-environment" style={FORM_SECTION_TITLE_STYLE}>
                  D. Shed Environment
                </div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                    gap: '0.75rem',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <label className="form-label" htmlFor="daily-min-temp">
                      Min Temperature
                    </label>
                    <input
                      id="daily-min-temp"
                      type="number"
                      step="0.1"
                      className="form-input"
                      placeholder="22.5"
                      value={form.minTemp}
                      onChange={(e) => setForm((p) => ({ ...p, minTemp: e.target.value }))}
                    />
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <label className="form-label" htmlFor="daily-max-temp">
                      Max Temperature
                    </label>
                    <input
                      id="daily-max-temp"
                      type="number"
                      step="0.1"
                      className="form-input"
                      placeholder="31.0"
                      value={form.maxTemp}
                      onChange={(e) => setForm((p) => ({ ...p, maxTemp: e.target.value }))}
                    />
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <label className="form-label" htmlFor="daily-temp-unit">
                      Temperature Unit
                    </label>
                    <select
                      id="daily-temp-unit"
                      className="form-select"
                      value={form.tempUnit}
                      onChange={(e) => setForm((p) => ({ ...p, tempUnit: e.target.value }))}
                    >
                      {TEMP_UNITS.map((u) => (
                        <option key={u} value={u}>
                          °{u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </section>
            </div>

            {/* E. Additional Information */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="section-additional-info">
              <div id="section-additional-info" style={FORM_SECTION_TITLE_STYLE}>
                E. Additional Information
              </div>
              <div>
                <label className="form-label" htmlFor="daily-remarks">
                  Remarks
                </label>
                <textarea
                  id="daily-remarks"
                  className="form-input"
                  rows={2}
                  maxLength={1000}
                  placeholder="Optional shed observations, weather notes, or mortality remarks..."
                  value={form.remarks}
                  onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
                  style={{ resize: 'vertical' }}
                />
              </div>
            </section>
            </FormStep>

            <FormStep id="review">
              <FormReview />
            </FormStep>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <StepperActions disabled={saving || noMastersConfigured}>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={saving || noMastersConfigured}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Save size={15} />
                <span>{saving ? 'Saving...' : 'Save as Draft'}</span>
              </button>
              {canSubmit && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving || noMastersConfigured}
                  onClick={(e) => handleSave(e, 'submit')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#1d4ed8', borderColor: '#bfdbfe' }}
                >
                  <Send size={15} />
                  <span>{saving ? 'Submitting...' : 'Submit for Approval'}</span>
                </button>
              )}
              {canApprove && (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving || noMastersConfigured}
                  onClick={(e) => handleSave(e, 'approve')}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <CheckCircle2 size={15} />
                  <span>{saving ? 'Approving...' : 'Approve'}</span>
                </button>
              )}
            </StepperActions>
          </div>
        </StepperForm>
      </Modal>

      {/* View Detail Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title={viewingLog ? `Daily Shed Performance — ${viewingLog.logNumber}` : 'Daily Shed Performance'}
        maxWidth="760px"
      >
        {loadingView ? (
          <div className="modal-body">
            <LoadingState message="Loading entry details..." />
          </div>
        ) : viewingLog ? (
          <>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem', fontSize: '0.88rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: '0.75rem',
                  backgroundColor: 'var(--bg-subtle, #f8fafc)',
                  padding: '0.85rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-light, #e2e8f0)',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Entry Date</div>
                  <div style={{ fontWeight: 600 }}>{viewingLog.logDateKey}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Status</div>
                  <div style={{ fontWeight: 700 }}>
                    {STATUS_BADGE_MAP[viewingLog.status]?.label || viewingLog.status}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Shed</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingLog.shed ? `${viewingLog.shed.shedName} (${viewingLog.shed.shedCode})` : '-'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Flock / Batch</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingLog.flock ? `${viewingLog.flock.flockName} (${viewingLog.flock.flockCode})` : '-'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Breed</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingLog.flock?.breed?.breedName || viewingLog.standardComparison?.breed?.breedName || '-'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Calculated Flock Age</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingLog.flockAge?.fullLabel || '-'}
                    {viewingLog.flockAge?.curveAgeWeek ? ` (Week ${viewingLog.flockAge.curveAgeWeek})` : ''}
                  </div>
                </div>
              </div>

              {/* Breed Standard Curve Comparison: Actual vs Expected */}
              <div
                style={{
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: 8,
                  padding: '0.85rem',
                  backgroundColor: '#ffffff',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.55rem' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a' }}>
                    Breed Standard Curve Comparison (Actual vs Expected)
                  </div>
                  {(() => {
                    const cmp = viewingLog.standardComparison;
                    const label = cmp?.configured ? cmp.overallIndicator : 'Standard Not Configured';
                    const st = PERF_INDICATOR_STYLE[label] || PERF_INDICATOR_STYLE['Not Available'];
                    return (
                      <span
                        style={{
                          padding: '2px 9px',
                          borderRadius: 999,
                          fontSize: '0.74rem',
                          fontWeight: 600,
                          backgroundColor: st.bg,
                          color: st.color,
                          border: `1px solid ${st.border}`,
                        }}
                      >
                        {label}
                      </span>
                    );
                  })()}
                </div>

                {!viewingLog.standardComparison?.configured ? (
                  <div
                    style={{
                      padding: '0.65rem 0.85rem',
                      borderRadius: 6,
                      backgroundColor: '#fffbeb',
                      border: '1px solid #fde68a',
                      color: '#92400e',
                      fontSize: '0.82rem',
                    }}
                  >
                    {viewingLog.standardComparison?.message || 'Standard data not configured for this flock age'}
                  </div>
                ) : (
                  <div className="breeder-table-scroll">
                    <table className="data-table breeder-data-table" style={{ width: '100%', fontSize: '0.82rem' }}>
                    <thead>
                      <tr>
                        <th>Performance Metric</th>
                        <th style={{ textAlign: 'right' }}>Expected (Std)</th>
                        <th style={{ textAlign: 'right' }}>Actual</th>
                        <th style={{ textAlign: 'right' }}>Variance / Diff</th>
                        <th style={{ textAlign: 'right' }}>Indicator</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        {
                          label: 'Egg Production (HDP %)',
                          expected:
                            viewingLog.standardComparison.eggProduction?.expectedPct !== null
                              ? `${viewingLog.standardComparison.eggProduction.expectedPct}% (${formatInt(
                                  viewingLog.standardComparison.eggProduction.expectedEggs
                                )} eggs)`
                              : '-',
                          actual: viewingLog.standardComparison.eggProduction?.actualAvailable
                            ? `${viewingLog.standardComparison.eggProduction.actualPct ?? '-'}% (${formatInt(
                                viewingLog.standardComparison.eggProduction.actualEggs
                              )} eggs)`
                            : 'Pending Egg Grading',
                          variance: viewingLog.standardComparison.eggProduction?.actualAvailable
                            ? `${formatSignedNumber(
                                viewingLog.standardComparison.eggProduction.variancePct,
                                '%'
                              )} (${formatSignedNumber(viewingLog.standardComparison.eggProduction.varianceEggs)})`
                            : '-',
                          indicator: viewingLog.standardComparison.eggProduction?.indicator || 'Not Available',
                        },
                        {
                          label: 'Hatchable Eggs (%)',
                          expected:
                            viewingLog.standardComparison.hatchableEggs?.expectedPct !== null
                              ? `${viewingLog.standardComparison.hatchableEggs.expectedPct}% (${formatInt(
                                  viewingLog.standardComparison.hatchableEggs.expectedEggs
                                )} eggs)`
                              : '-',
                          actual: viewingLog.standardComparison.hatchableEggs?.actualAvailable
                            ? `${viewingLog.standardComparison.hatchableEggs.actualPct ?? '-'}% (${formatInt(
                                viewingLog.standardComparison.hatchableEggs.actualEggs
                              )} eggs)`
                            : 'Pending Egg Grading',
                          variance: viewingLog.standardComparison.hatchableEggs?.actualAvailable
                            ? `${formatSignedNumber(
                                viewingLog.standardComparison.hatchableEggs.variancePct,
                                '%'
                              )} (${formatSignedNumber(viewingLog.standardComparison.hatchableEggs.varianceEggs)})`
                            : '-',
                          indicator: viewingLog.standardComparison.hatchableEggs?.indicator || 'Not Available',
                        },
                        {
                          label: 'Cumulative Mortality (%)',
                          expected:
                            viewingLog.standardComparison.mortality?.expectedCumPct !== null
                              ? `${viewingLog.standardComparison.mortality.expectedCumPct}% (${formatInt(
                                  viewingLog.standardComparison.mortality.expectedCumBirds
                                )} birds)`
                              : '-',
                          actual:
                            viewingLog.standardComparison.mortality?.actualCumPct !== null
                              ? `${viewingLog.standardComparison.mortality.actualCumPct}% (${formatInt(
                                  viewingLog.standardComparison.mortality.actualCumBirds
                                )} birds; Today: ${formatInt(
                                  viewingLog.standardComparison.mortality.dailyMortalityCount
                                )})`
                              : '-',
                          variance: formatSignedNumber(
                            viewingLog.standardComparison.mortality?.varianceCumPct,
                            '%'
                          ),
                          indicator: viewingLog.standardComparison.mortality?.indicator || 'Not Available',
                        },
                      ].map((row) => {
                        const ist = PERF_INDICATOR_STYLE[row.indicator] || PERF_INDICATOR_STYLE['Not Available'];
                        return (
                          <tr key={row.label}>
                            <td style={{ fontWeight: 600 }}>{row.label}</td>
                            <td style={{ textAlign: 'right' }}>{row.expected}</td>
                            <td style={{ textAlign: 'right' }}>{row.actual}</td>
                            <td style={{ textAlign: 'right', fontWeight: 600 }}>{row.variance}</td>
                            <td style={{ textAlign: 'right' }}>
                              <span
                                style={{
                                  display: 'inline-block',
                                  padding: '1px 7px',
                                  borderRadius: 999,
                                  fontSize: '0.7rem',
                                  fontWeight: 600,
                                  backgroundColor: ist.bg,
                                  color: ist.color,
                                  border: `1px solid ${ist.border}`,
                                }}
                              >
                                {row.indicator}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="breeder-table-card">
                <table className="data-table breeder-data-table" style={{ width: '100%' }}>
                <thead>
                  <tr>
                    <th>Metric</th>
                    <th style={{ textAlign: 'right' }}>Female</th>
                    <th style={{ textAlign: 'right' }}>Male</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Opening Birds</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(viewingLog.openingFemale)}</td>
                    <td style={{ textAlign: 'right' }}>{formatInt(viewingLog.openingMale)}</td>
                  </tr>
                  <tr>
                    <td>Additions</td>
                    <td style={{ textAlign: 'right', color: '#1d4ed8' }}>{formatInt(viewingLog.additionsFemale)}</td>
                    <td style={{ textAlign: 'right', color: '#1d4ed8' }}>{formatInt(viewingLog.additionsMale)}</td>
                  </tr>
                  <tr>
                    <td>Mortality</td>
                    <td style={{ textAlign: 'right', color: '#b91c1c' }}>{formatInt(viewingLog.mortalityFemale)}</td>
                    <td style={{ textAlign: 'right', color: '#b91c1c' }}>{formatInt(viewingLog.mortalityMale)}</td>
                  </tr>
                  <tr>
                    <td>
                      Culling ({viewingLog.birdStage || 'Brooding'}
                      {viewingLog.cullingDisposition ? ` — ${formatCullingDispositionLabel(viewingLog.cullingDisposition)}` : ''})
                    </td>
                    <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(viewingLog.cullingFemale)}</td>
                    <td style={{ textAlign: 'right', color: '#b45309' }}>{formatInt(viewingLog.cullingMale)}</td>
                  </tr>
                  <tr style={{ fontWeight: 700 }}>
                    <td>Closing Birds</td>
                    <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(viewingLog.closingFemale)}</td>
                    <td style={{ textAlign: 'right', color: '#047857' }}>{formatInt(viewingLog.closingMale)}</td>
                  </tr>
                </tbody>
                </table>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' }}>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Water Intake</div>
                  <div style={{ fontWeight: 600 }}>
                    {Number(viewingLog.waterIntake || 0).toLocaleString('en-IN')} {viewingLog.waterUnit || 'Liters'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Temperature Range</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingLog.minTemp !== null || viewingLog.maxTemp !== null
                      ? `${viewingLog.minTemp ?? '-'} to ${viewingLog.maxTemp ?? '-'} °${viewingLog.tempUnit || 'C'}`
                      : 'Not recorded'}
                  </div>
                </div>
              </div>

              {viewingLog.remarks && (
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Remarks</div>
                  <div style={{ marginTop: 2 }}>{viewingLog.remarks}</div>
                </div>
              )}

              {viewingLog.status === 'pending_approval' && (
                <div style={{ fontSize: '0.78rem', color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '0.5rem 0.75rem', borderRadius: 6 }}>
                  Submitted for approval by {viewingLog.submittedBy?.name || 'Supervisor'}
                  {viewingLog.submittedAt ? ` on ${new Date(viewingLog.submittedAt).toLocaleString('en-IN')}` : ''}.
                </div>
              )}

              {viewingLog.status === 'approved' && (
                <div style={{ fontSize: '0.78rem', color: '#047857', backgroundColor: '#ecfdf5', padding: '0.5rem 0.75rem', borderRadius: 6 }}>
                  Approved by {viewingLog.approvedBy?.name || 'Supervisor'}
                  {viewingLog.approvedAt ? ` on ${new Date(viewingLog.approvedAt).toLocaleString('en-IN')}` : ''}.
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setViewModalOpen(false)}>
                Close
              </button>
            </div>
          </>
        ) : null}
      </Modal>

      <BreederDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Daily Shed Performance Entry"
        recordLabel={deleteTarget ? `${deleteTarget.logNumber} (${deleteTarget.logDateKey})` : ''}
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
