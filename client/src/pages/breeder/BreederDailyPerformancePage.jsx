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
import { breederMastersAdapter, formatMasterOptionLabel } from '../../api/breederMastersAdapter.js';
import Modal from '../../components/common/Modal.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';

const WATER_UNITS = ['Liters', 'Gallons', 'mL'];
const TEMP_UNITS = ['C', 'F'];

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
    openingFemale: '',
    openingMale: '',
    mortalityFemale: 0,
    mortalityMale: 0,
    cullingFemale: 0,
    cullingMale: 0,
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

export default function BreederDailyPerformancePage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch } = useBranch();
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
  const [sheds, setSheds] = useState([]);
  const [flocks, setFlocks] = useState([]);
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
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingLog, setViewingLog] = useState(null);
  const [loadingView, setLoadingView] = useState(false);

  const reloadAll = useCallback(
    async ({ showSpinner = false } = {}) => {
      if (!companyId) {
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
    [companyId, branchId, page, search, shedFilter, flockFilter, statusFilter, dateFilter, notify]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      if (!companyId) {
        if (!cancelled) setLoading(false);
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
  }, [companyId, branchId, page, search, shedFilter, flockFilter, statusFilter, dateFilter, notify]);

  const fetchOpeningCountsForSelection = useCallback(
    async (shedId, flockId, logDate) => {
      if (!companyId || !shedId || !flockId) return;
      setLoadingOpening(true);
      try {
        const res = await breederOperationsApi.dailyLogs.getOpeningCounts(companyId, {
          shedId,
          flockId,
          logDate: logDate || undefined,
        });
        setForm((prev) => {
          if (prev.shed !== shedId || prev.flock !== flockId) return prev;
          return {
            ...prev,
            openingFemale: String(res?.openingFemale ?? 0),
            openingMale: String(res?.openingMale ?? 0),
          };
        });
      } catch {
        const local = breederMastersAdapter.resolveLocalOpeningCounts(shedId, flocks, flockId);
        setForm((prev) => ({
          ...prev,
          openingFemale: String(local.openingFemale),
          openingMale: String(local.openingMale),
        }));
      } finally {
        setLoadingOpening(false);
      }
    },
    [companyId, flocks]
  );

  const openCreateModal = () => {
    const defaultShedId = sheds[0]?._id || '';
    const defaultFlockId = flocks[0]?._id || '';
    const todayKey = getTodayDateKey();
    setEditing(null);
    setFormError('');
    setForm({
      ...buildEmptyForm(),
      logDate: todayKey,
      shed: defaultShedId,
      flock: defaultFlockId,
    });
    setModalOpen(true);

    if (defaultShedId && defaultFlockId) {
      fetchOpeningCountsForSelection(defaultShedId, defaultFlockId, todayKey);
    }
  };

  const openEditModal = (log) => {
    if (log.status !== 'draft') return;
    setEditing(log);
    setFormError('');
    setForm({
      logDate:
        log.logDateKey ||
        (log.logDate ? new Date(log.logDate).toISOString().slice(0, 10) : getTodayDateKey()),
      shed: log.shed?._id || log.shed || '',
      flock: log.flock?._id || log.flock || '',
      openingFemale: String(log.openingFemale ?? 0),
      openingMale: String(log.openingMale ?? 0),
      mortalityFemale: log.mortalityFemale ?? 0,
      mortalityMale: log.mortalityMale ?? 0,
      cullingFemale: log.cullingFemale ?? 0,
      cullingMale: log.cullingMale ?? 0,
      waterIntake:
        log.waterIntake !== undefined && log.waterIntake !== null ? String(log.waterIntake) : '',
      waterUnit: log.waterUnit || 'Liters',
      minTemp: log.minTemp !== undefined && log.minTemp !== null ? String(log.minTemp) : '',
      maxTemp: log.maxTemp !== undefined && log.maxTemp !== null ? String(log.maxTemp) : '',
      tempUnit: log.tempUnit || 'C',
      remarks: log.remarks || '',
    });
    setModalOpen(true);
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
    const nextForm = { ...form, [field]: value };
    setForm(nextForm);
    if (!editing && (field === 'shed' || field === 'flock' || field === 'logDate')) {
      if (nextForm.shed && nextForm.flock) {
        fetchOpeningCountsForSelection(nextForm.shed, nextForm.flock, nextForm.logDate);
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

  // Live Closing Bird Calculations
  const openFNum = form.openingFemale === '' ? 0 : Number(form.openingFemale);
  const openMNum = form.openingMale === '' ? 0 : Number(form.openingMale);
  const mortFNum = Number(form.mortalityFemale || 0);
  const mortMNum = Number(form.mortalityMale || 0);
  const cullFNum = Number(form.cullingFemale || 0);
  const cullMNum = Number(form.cullingMale || 0);

  const computedClosingFemale = Number.isFinite(openFNum) ? openFNum - mortFNum - cullFNum : 0;
  const computedClosingMale = Number.isFinite(openMNum) ? openMNum - mortMNum - cullMNum : 0;

  const validateFormClient = () => {
    if (!form.logDate) return 'Date of entry is required.';
    if (!form.shed) return 'Shed selection is required.';
    if (!form.flock) return 'Flock / Batch selection is required.';

    const checkWhole = [
      ['Opening female bird count', form.openingFemale === '' ? null : Number(form.openingFemale)],
      ['Opening male bird count', form.openingMale === '' ? null : Number(form.openingMale)],
      ['Female mortality', Number(form.mortalityFemale || 0)],
      ['Male mortality', Number(form.mortalityMale || 0)],
      ['Female culling', Number(form.cullingFemale || 0)],
      ['Male culling', Number(form.cullingMale || 0)],
    ];

    for (const [label, val] of checkWhole) {
      if (val === null || !Number.isFinite(val) || val < 0 || !Number.isInteger(val)) {
        return `${label} must be a non-negative whole number.`;
      }
    }

    if (mortFNum + cullFNum > openFNum) {
      return `Female mortality + culling (${mortFNum + cullFNum}) cannot exceed opening female bird count (${openFNum}).`;
    }
    if (mortMNum + cullMNum > openMNum) {
      return `Male mortality + culling (${mortMNum + cullMNum}) cannot exceed opening male bird count (${openMNum}).`;
    }

    if (
      form.waterIntake !== '' &&
      (!Number.isFinite(Number(form.waterIntake)) || Number(form.waterIntake) < 0)
    ) {
      return 'Water intake cannot be negative.';
    }

    if (form.minTemp !== '' && !Number.isFinite(Number(form.minTemp))) {
      return 'Minimum temperature must be a valid number.';
    }
    if (form.maxTemp !== '' && !Number.isFinite(Number(form.maxTemp))) {
      return 'Maximum temperature must be a valid number.';
    }
    if (
      form.minTemp !== '' &&
      form.maxTemp !== '' &&
      Number(form.minTemp) > Number(form.maxTemp)
    ) {
      return 'Minimum temperature cannot be greater than maximum temperature.';
    }

    return '';
  };

  const buildPayload = () => ({
    logDate: form.logDate,
    shed: form.shed,
    flock: form.flock,
    openingFemale: Number(form.openingFemale),
    openingMale: Number(form.openingMale),
    mortalityFemale: Number(form.mortalityFemale || 0),
    mortalityMale: Number(form.mortalityMale || 0),
    cullingFemale: Number(form.cullingFemale || 0),
    cullingMale: Number(form.cullingMale || 0),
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

  const handleDeleteRow = async (log) => {
    if (!companyId || log.status !== 'draft') return;
    if (!window.confirm(`Delete draft entry ${log.logNumber} (${log.logDateKey})?`)) return;
    try {
      await breederOperationsApi.dailyLogs.remove(companyId, log._id);
      notify.success(`Draft entry ${log.logNumber} deleted.`);
      await reloadAll({ showSpinner: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to delete draft entry.');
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
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
      {/* Page Header */}
      <div
        className="page-header"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: 0,
        }}
      >
        <div>
          <h1
            className="page-title"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.55rem',
              margin: 0,
            }}
          >
            <ClipboardList size={22} style={{ color: 'var(--color-primary)' }} aria-hidden="true" />
            <span>Daily Shed Performance</span>
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
            Daily bird mortality, culling, live bird closing balances, water intake, and shed environment for{' '}
            <strong style={{ color: 'var(--text-main)' }}>{selectedCompany.name}</strong>
            {selectedBranch ? ` • ${selectedBranch.name}` : ' • All Branches'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => reloadAll({ showSpinner: true })}
            disabled={refreshing || loading}
            title="Refresh entries"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={15} className={refreshing ? 'spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateModal}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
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
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '0.85rem',
        }}
      >
        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Total Entries
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-main)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.total)}
            </div>
          </div>
          <div style={{ padding: '0.55rem', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#2563eb' }}>
            <Layers size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Draft
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b45309', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.draft)}
            </div>
          </div>
          <div style={{ padding: '0.55rem', borderRadius: '8px', backgroundColor: '#fffbeb', color: '#b45309' }}>
            <FileEdit size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Pending Approval
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#1d4ed8', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.pendingApproval)}
            </div>
          </div>
          <div style={{ padding: '0.55rem', borderRadius: '8px', backgroundColor: '#eff6ff', color: '#1d4ed8' }}>
            <Clock size={18} aria-hidden="true" />
          </div>
        </div>

        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '0.73rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Approved
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#047857', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
              {formatInt(stats.approved)}
            </div>
          </div>
          <div style={{ padding: '0.55rem', borderRadius: '8px', backgroundColor: '#ecfdf5', color: '#047857' }}>
            <CheckCircle2 size={18} aria-hidden="true" />
          </div>
        </div>
      </div>

      {/* Search & Filters */}
      <div
        className="card"
        style={{
          padding: '0.9rem 1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
          gap: '0.7rem',
          alignItems: 'center',
        }}
      >
        <div style={{ position: 'relative', minWidth: 0 }}>
          <Search
            size={15}
            style={{
              position: 'absolute',
              left: 10,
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
            style={{ paddingLeft: '2rem', height: 36 }}
          />
        </div>

        <input
          type="date"
          className="form-input"
          aria-label="Filter by Entry Date"
          value={dateFilter}
          onChange={(e) => {
            setPage(1);
            setDateFilter(e.target.value);
          }}
          style={{ height: 36 }}
        />

        <select
          className="form-select"
          aria-label="Filter by Shed"
          value={shedFilter}
          onChange={(e) => {
            setPage(1);
            setShedFilter(e.target.value);
          }}
          style={{ height: 36 }}
        >
          <option value="">All Sheds</option>
          {sheds.map((s) => (
            <option key={s._id} value={s._id}>
              {formatMasterOptionLabel(s)}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          aria-label="Filter by Flock"
          value={flockFilter}
          onChange={(e) => {
            setPage(1);
            setFlockFilter(e.target.value);
          }}
          style={{ height: 36 }}
        >
          <option value="">All Flocks</option>
          {flocks.map((f) => (
            <option key={f._id} value={f._id}>
              {formatMasterOptionLabel(f)}
            </option>
          ))}
        </select>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <select
            className="form-select"
            aria-label="Filter by Status"
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value);
            }}
            style={{ height: 36, flex: 1 }}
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
              style={{ height: 36, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Table / Empty State */}
      <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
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
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', minWidth: '1080px' }}>
                <thead>
                  <tr>
                    <th style={{ whiteSpace: 'nowrap', width: '105px' }}>Log #</th>
                    <th style={{ whiteSpace: 'nowrap', width: '110px' }}>Date</th>
                    <th style={{ minWidth: '150px' }}>Shed</th>
                    <th style={{ minWidth: '165px' }}>Flock / Batch</th>
                    <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Opening (F / M)</th>
                    <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Mortality (F / M)</th>
                    <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Culling (F / M)</th>
                    <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Closing (F / M)</th>
                    <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Water</th>
                    <th style={{ whiteSpace: 'nowrap' }}>Temp</th>
                    <th style={{ whiteSpace: 'nowrap', width: '140px' }}>Status</th>
                    <th style={{ textAlign: 'right', whiteSpace: 'nowrap', width: '155px' }}>Actions</th>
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
                              padding: '2px 8px',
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
                          <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                            {log.shed?.shedName || '-'}
                          </div>
                          {log.shed?.shedCode && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {log.shed.shedCode}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.84rem', color: 'var(--text-main)' }}>
                            {log.flock?.flockName || '-'}
                          </div>
                          {log.flock?.flockCode && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {log.flock.flockCode}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {formatInt(log.openingFemale)} / {formatInt(log.openingMale)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: '#b91c1c' }}>
                          {formatInt(log.mortalityFemale)} / {formatInt(log.mortalityMale)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', color: '#b45309' }}>
                          {formatInt(log.cullingFemale)} / {formatInt(log.cullingMale)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 700, color: '#047857' }}>
                          {formatInt(log.closingFemale)} / {formatInt(log.closingMale)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {Number(log.waterIntake || 0).toLocaleString('en-IN')} {log.waterUnit || 'Liters'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                          {hasTemp
                            ? `${log.minTemp ?? '-'}–${log.maxTemp ?? '-'} °${log.tempUnit || 'C'}`
                            : '-'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 9px',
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
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            title="View Details"
                            aria-label={`View ${log.logNumber}`}
                            onClick={() => openViewModal(log)}
                            style={{ marginRight: 5 }}
                          >
                            <Eye size={14} aria-hidden="true" />
                          </button>
                          {isDraft && canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              title="Edit Draft"
                              aria-label={`Edit ${log.logNumber}`}
                              onClick={() => openEditModal(log)}
                              style={{ marginRight: 5 }}
                            >
                              <Edit2 size={14} aria-hidden="true" />
                            </button>
                          )}
                          {isDraft && canSubmit && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              title="Submit for Approval"
                              aria-label={`Submit ${log.logNumber} for approval`}
                              onClick={() => handleSubmitRow(log)}
                              style={{ marginRight: 5, color: '#1d4ed8' }}
                            >
                              <Send size={14} aria-hidden="true" />
                            </button>
                          )}
                          {(isDraft || isPending) && canApprove && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              title="Approve Entry"
                              aria-label={`Approve ${log.logNumber}`}
                              onClick={() => handleApproveRow(log)}
                              style={{ marginRight: 5, color: '#047857' }}
                            >
                              <CheckCircle2 size={14} aria-hidden="true" />
                            </button>
                          )}
                          {isDraft && canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              title="Delete Draft"
                              aria-label={`Delete ${log.logNumber}`}
                              onClick={() => handleDeleteRow(log)}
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
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.75rem 1rem',
                  borderTop: '1px solid var(--border-light)',
                  fontSize: '0.84rem',
                  color: 'var(--text-muted)',
                }}
              >
                <span>
                  Page {pagination.page} of {pagination.pages} ({pagination.total} entries)
                </span>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    disabled={pagination.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} /> Prev
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    disabled={pagination.page >= pagination.pages}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Next <ChevronRight size={14} />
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
        <form onSubmit={(e) => handleSave(e, 'draft')}>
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
                    required
                  >
                    <option value="">
                      {flocks.length === 0 ? '-- No Active Flocks Available --' : '-- Select Flock / Batch --'}
                    </option>
                    {flocks.map((f) => (
                      <option key={f._id} value={f._id}>
                        {formatMasterOptionLabel(f)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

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
                    onChange={(e) => setForm((p) => ({ ...p, cullingFemale: e.target.value }))}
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
                    onChange={(e) => setForm((p) => ({ ...p, cullingMale: e.target.value }))}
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
            </section>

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
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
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
          </div>
        </form>
      </Modal>

      {/* View Detail Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title={viewingLog ? `Daily Shed Performance — ${viewingLog.logNumber}` : 'Daily Shed Performance'}
        maxWidth="640px"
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
              </div>

              <table className="table" style={{ width: '100%' }}>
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
                    <td>Mortality</td>
                    <td style={{ textAlign: 'right', color: '#b91c1c' }}>{formatInt(viewingLog.mortalityFemale)}</td>
                    <td style={{ textAlign: 'right', color: '#b91c1c' }}>{formatInt(viewingLog.mortalityMale)}</td>
                  </tr>
                  <tr>
                    <td>Culling</td>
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
    </div>
  );
}
