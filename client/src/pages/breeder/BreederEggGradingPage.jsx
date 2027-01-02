import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Egg,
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
import Modal from '../../components/common/Modal.jsx';
import BreederDeleteModal from '../../components/breeder/BreederDeleteModal.jsx';
import { LoadingState, EmptyState } from '../../components/common/Feedback.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const GRADING_STEPS = [
  { id: 'log', title: 'Daily Log', subtitle: 'Shed performance entry' },
  { id: 'eggs', title: 'Egg Quantities', subtitle: 'Four categories, remarks' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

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

function buildEmptyForm() {
  return {
    dailyLog: '',
    hatchingEggs: '0',
    commercialTableEggs: '0',
    crackedEggs: '0',
    wasteEggs: '0',
    remarks: '',
  };
}

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
}

function formatDailyLogOptionLabel(log) {
  if (!log) return '';
  const shedName = log.shed?.shedName || log.shed?.shedCode || '';
  const flockName = log.flock?.flockName || log.flock?.flockCode || '';
  const pair = [shedName, flockName].filter(Boolean).join(' / ');
  const base = [log.logNumber, log.logDateKey, pair].filter(Boolean).join(' • ');
  return log.existingEggGradingId ? `${base} [Graded: ${log.existingEggGradingId}]` : base;
}

function parseStrictNonNegativeInt(rawValue, fieldLabel) {
  const str = String(rawValue ?? '').trim();
  if (str === '') return { ok: true, value: 0 };
  if (/^-?\d+\.\d+$/.test(str)) {
    return { ok: false, error: `${fieldLabel} cannot contain decimal values.` };
  }
  if (!/^\d+$/.test(str)) {
    return { ok: false, error: `${fieldLabel} must be a non-negative whole integer.` };
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isFinite(num) || num < 0) {
    return { ok: false, error: `${fieldLabel} cannot be negative.` };
  }
  return { ok: true, value: num };
}

export default function BreederEggGradingPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const branchId = selectedBranch?._id || '';

  const canCreate = hasPermission('breeder_egg_grading.create');
  const canUpdate = hasPermission('breeder_egg_grading.update');
  const canSubmit = canCreate || canUpdate;
  const canApprove = hasPermission('breeder_egg_grading.approve');

  const [eggGradings, setEggGradings] = useState([]);
  const [stats, setStats] = useState({ total: 0, draft: 0, pendingApproval: 0, approved: 0 });
  const [dailyLogs, setDailyLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [shedFilter, setShedFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(buildEmptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingRecord, setViewingRecord] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const shedFilterOptions = useMemo(() => {
    const map = new Map();
    for (const log of dailyLogs) {
      if (log?.shed?._id) {
        map.set(String(log.shed._id), log.shed);
      }
    }
    return Array.from(map.values());
  }, [dailyLogs]);

  const loadPageData = useCallback(
    async ({ silent = false } = {}) => {
      if (!companyId || loadingBranches || hasNoAssignedBranches) {
        setLoading(false);
        return;
      }
      if (silent) setRefreshing(true);

      try {
        const [gradingsRes, logOptionsRes] = await Promise.all([
          breederOperationsApi.eggGradings.list(companyId, {
            branchId,
            search: search.trim(),
            date: dateFilter,
            shedId: shedFilter,
            status: statusFilter,
            page,
            limit: 20,
          }),
          breederOperationsApi.eggGradings.listDailyLogOptions(companyId, { branchId }),
        ]);

        const payload = gradingsRes?.eggGradings ? gradingsRes : gradingsRes?.data || {};
        setEggGradings(Array.isArray(payload.eggGradings) ? payload.eggGradings : []);
        setStats(payload.stats || { total: 0, draft: 0, pendingApproval: 0, approved: 0 });
        setPagination(payload.pagination || { page: 1, limit: 20, total: 0, pages: 1 });

        const optsPayload = logOptionsRes?.dailyLogs ? logOptionsRes : logOptionsRes?.data || {};
        setDailyLogs(Array.isArray(optsPayload.dailyLogs) ? optsPayload.dailyLogs : []);
      } catch (err) {
        notify.error(err?.message || 'Failed to load daily egg grading records.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [companyId, branchId, loadingBranches, hasNoAssignedBranches, search, dateFilter, shedFilter, statusFilter, page, notify]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      if (loadingBranches) return;
      if (!companyId || hasNoAssignedBranches) {
        if (!cancelled) {
          setEggGradings([]);
          setLoading(false);
        }
        return;
      }
      try {
        const [gradingsRes, logOptionsRes] = await Promise.all([
          breederOperationsApi.eggGradings.list(companyId, {
            branchId,
            search: search.trim(),
            date: dateFilter,
            shedId: shedFilter,
            status: statusFilter,
            page,
            limit: 20,
          }),
          breederOperationsApi.eggGradings.listDailyLogOptions(companyId, { branchId }),
        ]);
        if (cancelled) return;
        const payload = gradingsRes?.eggGradings ? gradingsRes : gradingsRes?.data || {};
        setEggGradings(Array.isArray(payload.eggGradings) ? payload.eggGradings : []);
        setStats(payload.stats || { total: 0, draft: 0, pendingApproval: 0, approved: 0 });
        setPagination(payload.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
        const optsPayload = logOptionsRes?.dailyLogs ? logOptionsRes : logOptionsRes?.data || {};
        setDailyLogs(Array.isArray(optsPayload.dailyLogs) ? optsPayload.dailyLogs : []);
      } catch (err) {
        if (!cancelled) notify.error(err?.message || 'Failed to load daily egg grading records.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [companyId, branchId, loadingBranches, hasNoAssignedBranches, search, dateFilter, shedFilter, statusFilter, page, notify]);

  const selectedDailyLog = useMemo(
    () => dailyLogs.find((d) => String(d._id) === String(form.dailyLog)) || null,
    [dailyLogs, form.dailyLog]
  );

  const computedPreview = useMemo(() => {
    const h = parseStrictNonNegativeInt(form.hatchingEggs, 'Hatching Eggs');
    const c = parseStrictNonNegativeInt(form.commercialTableEggs, 'Commercial / Table Eggs');
    const cr = parseStrictNonNegativeInt(form.crackedEggs, 'Cracked Eggs');
    const w = parseStrictNonNegativeInt(form.wasteEggs, 'Waste Eggs');
    const hatching = h.ok ? h.value : 0;
    const commercial = c.ok ? c.value : 0;
    const cracked = cr.ok ? cr.value : 0;
    const waste = w.ok ? w.value : 0;
    return {
      hatching,
      commercial,
      cracked,
      waste,
      total: hatching + commercial + cracked + waste,
      hasValidationError: !(h.ok && c.ok && cr.ok && w.ok),
    };
  }, [form.hatchingEggs, form.commercialTableEggs, form.crackedEggs, form.wasteEggs]);

  const openCreateModal = () => {
    setEditing(null);
    setFormError('');
    const firstUngraded = dailyLogs.find((d) => !d.existingEggGradingId);
    setForm({
      ...buildEmptyForm(),
      dailyLog: firstUngraded?._id || '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec) => {
    setEditing(rec);
    setFormError('');
    setForm({
      dailyLog: rec.dailyLog?._id || rec.dailyLog || '',
      hatchingEggs: String(rec.hatchingEggs ?? 0),
      commercialTableEggs: String(rec.commercialTableEggs ?? 0),
      crackedEggs: String(rec.crackedEggs ?? 0),
      wasteEggs: String(rec.wasteEggs ?? 0),
      remarks: rec.remarks || '',
    });
    setModalOpen(true);
  };

  const openViewModal = (rec) => {
    setViewingRecord(rec);
    setViewModalOpen(true);
  };

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const duplicateError = () => {
    if (!editing && selectedDailyLog?.existingEggGradingId) {
      return `Egg grading record ${selectedDailyLog.existingEggGradingId} already exists for daily log ${selectedDailyLog.logNumber}.`;
    }
    return '';
  };

  const handleSave = async (e, nextAction = 'draft') => {
    if (e) e.preventDefault();
    setFormError('');

    if (!form.dailyLog) {
      setFormError('Please select a Daily Shed Performance Log.');
      return;
    }

    if (duplicateError()) {
      setFormError(duplicateError());
      return;
    }

    const hCheck = parseStrictNonNegativeInt(form.hatchingEggs, 'Hatching Eggs');
    if (!hCheck.ok) {
      setFormError(hCheck.error);
      return;
    }
    const cCheck = parseStrictNonNegativeInt(form.commercialTableEggs, 'Commercial / Table Eggs');
    if (!cCheck.ok) {
      setFormError(cCheck.error);
      return;
    }
    const crCheck = parseStrictNonNegativeInt(form.crackedEggs, 'Cracked Eggs');
    if (!crCheck.ok) {
      setFormError(crCheck.error);
      return;
    }
    const wCheck = parseStrictNonNegativeInt(form.wasteEggs, 'Waste Eggs');
    if (!wCheck.ok) {
      setFormError(wCheck.error);
      return;
    }

    const payload = {
      dailyLog: form.dailyLog,
      hatchingEggs: hCheck.value,
      commercialTableEggs: cCheck.value,
      crackedEggs: crCheck.value,
      wasteEggs: wCheck.value,
      remarks: form.remarks.trim(),
    };

    setSaving(true);
    try {
      let savedDoc;
      if (editing) {
        const res = await breederOperationsApi.eggGradings.update(companyId, editing._id, payload);
        savedDoc = res?._id ? res : res?.data;
      } else {
        const res = await breederOperationsApi.eggGradings.create(companyId, payload);
        savedDoc = res?._id ? res : res?.data;
      }

      if (nextAction === 'submit' && savedDoc?._id) {
        await breederOperationsApi.eggGradings.submit(companyId, savedDoc._id);
        notify.success(`Egg grading ${savedDoc.eggGradingId} submitted for approval.`);
      } else if (nextAction === 'approve' && savedDoc?._id) {
        await breederOperationsApi.eggGradings.approve(companyId, savedDoc._id);
        notify.success(`Egg grading ${savedDoc.eggGradingId} approved successfully.`);
      } else {
        notify.success(
          editing
            ? `Egg grading ${savedDoc?.eggGradingId || ''} draft updated.`
            : `Egg grading ${savedDoc?.eggGradingId || ''} draft saved.`
        );
      }

      setModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      setFormError(err?.message || 'Unable to save daily egg grading record.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRow = async (rec) => {
    try {
      await breederOperationsApi.eggGradings.submit(companyId, rec._id);
      notify.success(`Egg grading ${rec.eggGradingId} submitted for approval.`);
      setViewModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to submit egg grading record.');
    }
  };

  const handleApproveRow = async (rec) => {
    try {
      await breederOperationsApi.eggGradings.approve(companyId, rec._id);
      notify.success(`Egg grading ${rec.eggGradingId} approved.`);
      setViewModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to approve egg grading record.');
    }
  };

  const openDeleteModal = (rec) => {
    setDeleteError('');
    setDeleteTarget(rec);
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await breederOperationsApi.eggGradings.remove(companyId, deleteTarget._id);
      const deletedCode = deleteTarget.eggGradingId;
      setDeleteTarget(null);
      notify.success(`Egg grading ${deletedCode} deleted successfully.`);
      if (eggGradings.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadPageData({ silent: true });
      }
    } catch (err) {
      setDeleteError(err?.message || 'Failed to delete egg grading record.');
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(search || dateFilter || shedFilter || statusFilter);

  const resetFilters = () => {
    setSearch('');
    setDateFilter('');
    setShedFilter('');
    setStatusFilter('');
    setPage(1);
  };

  if (!companyId) {
    return (
      <div className="page-container">
        <EmptyState
          icon={Egg}
          title="No Company Selected"
          description="Select an active company in the header to manage Daily Egg Grading records."
        />
      </div>
    );
  }

  return (
    <div className="page-container" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <div>
          <h1
            className="page-title"
            style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', margin: 0 }}
          >
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 8,
                backgroundColor: '#fef3c7',
                color: '#d97706',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Egg size={20} aria-hidden="true" />
            </span>
            <span>Daily Egg Grading</span>
          </h1>
          <p className="page-subtitle" style={{ marginTop: '0.3rem', marginBottom: 0 }}>
            Classify daily collected eggs by Hatching, Commercial/Table, Cracked, and Waste categories per Daily Shed Performance Log.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => loadPageData({ silent: true })}
            disabled={refreshing}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <RefreshCw size={15} aria-hidden="true" />
            <span>{refreshing ? 'Refreshing...' : 'Refresh'}</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={openCreateModal}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Plus size={16} aria-hidden="true" />
              <span>Add Egg Grading</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
          gap: '0.85rem',
        }}
      >
        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Layers size={20} style={{ color: '#475569' }} aria-hidden="true" />
          <div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL RECORDS</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{stats.total}</div>
          </div>
        </div>
        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <FileEdit size={20} style={{ color: '#b45309' }} aria-hidden="true" />
          <div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>DRAFT</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#b45309' }}>{stats.draft}</div>
          </div>
        </div>
        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Clock size={20} style={{ color: '#1d4ed8' }} aria-hidden="true" />
          <div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>PENDING APPROVAL</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#1d4ed8' }}>{stats.pendingApproval}</div>
          </div>
        </div>
        <div className="card" style={{ padding: '0.9rem 1.05rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <CheckCircle2 size={20} style={{ color: '#047857' }} aria-hidden="true" />
          <div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>APPROVED</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#047857' }}>{stats.approved}</div>
          </div>
        </div>
      </div>

      {/* Filters Toolbar */}
      <div
        className="card"
        style={{
          padding: '0.9rem 1rem',
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
          gap: '0.7rem',
          alignItems: 'center',
        }}
      >
        <div style={{ position: 'relative' }}>
          <Search
            size={15}
            aria-hidden="true"
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }}
          />
          <input
            type="text"
            className="form-input"
            aria-label="Search egg grading records"
            placeholder="Search ID (EGD-) or remarks..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            style={{ paddingLeft: 32, height: 36 }}
          />
        </div>

        <input
          type="date"
          className="form-input"
          aria-label="Filter by Log Date"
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
          {shedFilterOptions.map((s) => (
            <option key={s._id} value={s._id}>
              {s.shedName || s.shedCode} ({s.shedCode})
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
              style={{ height: 36, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Data Table / Empty State */}
      <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
        {loading ? (
          <LoadingState message="Loading Daily Egg Grading records..." />
        ) : eggGradings.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState
              icon={Egg}
              title={hasActiveFilters ? 'No Matching Egg Grading Records' : 'No Daily Egg Grading Records Yet'}
              description={
                hasActiveFilters
                  ? 'Try adjusting or resetting your search filters to view egg grading records.'
                  : 'Record daily egg classifications across Hatching, Commercial/Table, Cracked, and Waste grades for a Daily Shed Performance Log.'
              }
              action={
                hasActiveFilters ? (
                  <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                    Reset Filters
                  </button>
                ) : canCreate ? (
                  <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                    <Plus size={15} style={{ marginRight: 6 }} />
                    Add Egg Grading
                  </button>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            <div className="table-container" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: 1020 }}>
                <thead>
                  <tr>
                    <th style={{ minWidth: 115 }}>Grading ID</th>
                    <th style={{ minWidth: 105 }}>Date</th>
                    <th style={{ minWidth: 105 }}>Daily Log</th>
                    <th style={{ minWidth: 185 }}>Shed / Flock</th>
                    <th style={{ minWidth: 100, textAlign: 'right' }}>Hatching</th>
                    <th style={{ minWidth: 115, textAlign: 'right' }}>Commercial / Table</th>
                    <th style={{ minWidth: 95, textAlign: 'right' }}>Cracked</th>
                    <th style={{ minWidth: 90, textAlign: 'right' }}>Waste</th>
                    <th style={{ minWidth: 105, textAlign: 'right' }}>Total Eggs</th>
                    <th style={{ minWidth: 135 }}>Status</th>
                    <th style={{ minWidth: 165, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {eggGradings.map((rec) => {
                    const badge = STATUS_BADGE_MAP[rec.status] || STATUS_BADGE_MAP.draft;
                    const isDraft = rec.status === 'draft';
                    const isPending = rec.status === 'pending_approval';
                    return (
                      <tr key={rec._id}>
                        <td style={{ fontWeight: 700, fontFamily: 'monospace' }}>{rec.eggGradingId}</td>
                        <td>{rec.logDateKey}</td>
                        <td style={{ fontWeight: 600, color: '#0f766e' }}>
                          {rec.dailyLog?.logNumber || '-'}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                            {rec.shed?.shedName || rec.shed?.shedCode || '-'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {rec.flock?.flockName || rec.flock?.flockCode || '-'}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600, color: '#047857' }}>
                          {formatInt(rec.hatchingEggs)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#1d4ed8' }}>
                          {formatInt(rec.commercialTableEggs)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#b45309' }}>
                          {formatInt(rec.crackedEggs)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: '#dc2626' }}>
                          {formatInt(rec.wasteEggs)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>
                          {formatInt(rec.totalEggs)}
                        </td>
                        <td>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '0.22rem 0.6rem',
                              borderRadius: 999,
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              backgroundColor: badge.bg,
                              color: badge.color,
                              border: `1px solid ${badge.border}`,
                              whiteSpace: 'nowrap',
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
                            aria-label={`View ${rec.eggGradingId}`}
                            onClick={() => openViewModal(rec)}
                            style={{ marginRight: 5 }}
                          >
                            <Eye size={14} aria-hidden="true" />
                          </button>
                          {isDraft && canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              title="Edit Draft"
                              aria-label={`Edit ${rec.eggGradingId}`}
                              onClick={() => openEditModal(rec)}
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
                              aria-label={`Submit ${rec.eggGradingId} for approval`}
                              onClick={() => handleSubmitRow(rec)}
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
                              aria-label={`Approve ${rec.eggGradingId}`}
                              onClick={() => handleApproveRow(rec)}
                              style={{ marginRight: 5, color: '#047857' }}
                            >
                              <CheckCircle2 size={14} aria-hidden="true" />
                            </button>
                          )}
                          {canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              title="Delete Egg Grading"
                              aria-label={`Delete ${rec.eggGradingId}`}
                              onClick={() => openDeleteModal(rec)}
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
            ? `Edit Daily Egg Grading — ${editing.eggGradingId}`
            : 'Add Daily Egg Grading'
        }
        maxWidth="760px"
      >
        <StepperForm steps={GRADING_STEPS} getErrors={() => ({ 'grading-daily-log-select': duplicateError() })} onSubmit={(e) => handleSave(e, 'draft')}>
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

            <FormStep id="log">
            {/* A. Daily Shed Performance Log Reference */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="grading-section-log">
              <div id="grading-section-log" style={FORM_SECTION_TITLE_STYLE}>
                A. Daily Shed Performance Log
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label className="form-label required" htmlFor="grading-daily-log-select">
                    Daily Shed Performance Log
                  </label>
                  <select
                    id="grading-daily-log-select"
                    className="form-select"
                    value={form.dailyLog}
                    onChange={(e) => updateField('dailyLog', e.target.value)}
                    required
                  >
                    <option value="">
                      {dailyLogs.length === 0
                        ? '-- No Daily Shed Performance Logs Available --'
                        : '-- Select Daily Shed Performance Log --'}
                    </option>
                    {dailyLogs.map((d) => {
                      const blockedByDuplicate =
                        Boolean(d.existingEggGradingId) &&
                        (!editing || String(editing.dailyLog?._id || editing.dailyLog) !== String(d._id));
                      return (
                        <option key={d._id} value={d._id} disabled={blockedByDuplicate}>
                          {formatDailyLogOptionLabel(d)}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {selectedDailyLog && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                      gap: '0.7rem',
                      backgroundColor: 'var(--bg-card, #ffffff)',
                      border: '1px solid var(--border-light, #e2e8f0)',
                      borderRadius: 6,
                      padding: '0.65rem 0.85rem',
                      fontSize: '0.82rem',
                    }}
                  >
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Entry Date: </span>
                      <strong>{selectedDailyLog.logDateKey}</strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Shed: </span>
                      <strong>
                        {selectedDailyLog.shed?.shedName || '-'} ({selectedDailyLog.shed?.shedCode || '-'})
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: 'var(--text-muted)' }}>Flock / Batch: </span>
                      <strong>
                        {selectedDailyLog.flock?.flockName || '-'} ({selectedDailyLog.flock?.flockCode || '-'})
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            </section>
            </FormStep>

            <FormStep id="eggs" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* B. Egg Category Quantities */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="grading-section-counts">
              <div id="grading-section-counts" style={FORM_SECTION_TITLE_STYLE}>
                B. Egg Category Quantities
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div>
                  <label className="form-label required" htmlFor="hatching-eggs-input">
                    Hatching Eggs
                  </label>
                  <input
                    id="hatching-eggs-input"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.hatchingEggs}
                    onChange={(e) => updateField('hatchingEggs', e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label required" htmlFor="commercial-eggs-input">
                    Commercial / Table Eggs
                  </label>
                  <input
                    id="commercial-eggs-input"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.commercialTableEggs}
                    onChange={(e) => updateField('commercialTableEggs', e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label required" htmlFor="cracked-eggs-input">
                    Cracked Eggs
                  </label>
                  <input
                    id="cracked-eggs-input"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.crackedEggs}
                    onChange={(e) => updateField('crackedEggs', e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label required" htmlFor="waste-eggs-input">
                    Waste Eggs
                  </label>
                  <input
                    id="waste-eggs-input"
                    type="number"
                    min="0"
                    step="1"
                    className="form-input"
                    value={form.wasteEggs}
                    onChange={(e) => updateField('wasteEggs', e.target.value)}
                    required
                  />
                </div>
              </div>

              {/* Calculated Total Readout */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  backgroundColor: 'var(--bg-card, #ffffff)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: 6,
                  padding: '0.75rem 1rem',
                }}
              >
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                  Calculated Total Eggs (All 4 Categories)
                </div>
                <div
                  data-testid="calculated-total-eggs"
                  style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}
                >
                  {formatInt(computedPreview.total)}
                </div>
              </div>
            </section>

            {/* C. Additional Remarks */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="grading-section-remarks">
              <div id="grading-section-remarks" style={FORM_SECTION_TITLE_STYLE}>
                C. Remarks
              </div>
              <div>
                <label className="form-label" htmlFor="grading-remarks-input">
                  Grading Notes
                </label>
                <textarea
                  id="grading-remarks-input"
                  rows={2}
                  maxLength={1000}
                  className="form-input"
                  placeholder="Optional grading observations (e.g., egg size consistency, shell quality notes)..."
                  value={form.remarks}
                  onChange={(e) => updateField('remarks', e.target.value)}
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
            <StepperActions disabled={saving}>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={saving}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Save size={15} />
                <span>{saving ? 'Saving...' : 'Save as Draft'}</span>
              </button>
              {canSubmit && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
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
                  disabled={saving}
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

      {/* View Details Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title={viewingRecord ? `Daily Egg Grading — ${viewingRecord.eggGradingId}` : 'Egg Grading Details'}
        maxWidth="640px"
      >
        {viewingRecord && (
          <div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                  gap: '0.75rem',
                  backgroundColor: 'var(--bg-subtle, #f8fafc)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: 8,
                  padding: '0.9rem',
                  fontSize: '0.84rem',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Grading ID</div>
                  <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{viewingRecord.eggGradingId}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Entry Date</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.logDateKey}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Daily Shed Log</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.dailyLog?.logNumber || '-'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Status</div>
                  <div style={{ fontWeight: 700 }}>
                    {(STATUS_BADGE_MAP[viewingRecord.status] || STATUS_BADGE_MAP.draft).label}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Shed</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.shed?.shedName || '-'} ({viewingRecord.shed?.shedCode || '-'})
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Flock / Batch</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.flock?.flockName || '-'} ({viewingRecord.flock?.flockCode || '-'})
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                  gap: '0.75rem',
                }}
              >
                <div className="card" style={{ padding: '0.75rem', border: '1px solid #a7f3d0', backgroundColor: '#ecfdf5' }}>
                  <div style={{ fontSize: '0.72rem', color: '#047857', fontWeight: 700 }}>HATCHING EGGS</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#047857', marginTop: 4 }}>
                    {formatInt(viewingRecord.hatchingEggs)}
                  </div>
                </div>
                <div className="card" style={{ padding: '0.75rem', border: '1px solid #bfdbfe', backgroundColor: '#eff6ff' }}>
                  <div style={{ fontSize: '0.72rem', color: '#1d4ed8', fontWeight: 700 }}>COMMERCIAL / TABLE</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#1d4ed8', marginTop: 4 }}>
                    {formatInt(viewingRecord.commercialTableEggs)}
                  </div>
                </div>
                <div className="card" style={{ padding: '0.75rem', border: '1px solid #fde68a', backgroundColor: '#fffbeb' }}>
                  <div style={{ fontSize: '0.72rem', color: '#b45309', fontWeight: 700 }}>CRACKED EGGS</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#b45309', marginTop: 4 }}>
                    {formatInt(viewingRecord.crackedEggs)}
                  </div>
                </div>
                <div className="card" style={{ padding: '0.75rem', border: '1px solid #fecaca', backgroundColor: '#fef2f2' }}>
                  <div style={{ fontSize: '0.72rem', color: '#dc2626', fontWeight: 700 }}>WASTE EGGS</div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>
                    {formatInt(viewingRecord.wasteEggs)}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.8rem 1rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-light, #e2e8f0)',
                  backgroundColor: 'var(--bg-subtle, #f8fafc)',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>Total Graded Eggs</span>
                <span style={{ fontWeight: 800, fontSize: '1.25rem' }}>{formatInt(viewingRecord.totalEggs)}</span>
              </div>

              {viewingRecord.remarks && (
                <div style={{ fontSize: '0.85rem' }}>
                  <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: 4 }}>Remarks</div>
                  <div style={{ padding: '0.65rem 0.85rem', borderRadius: 6, backgroundColor: 'var(--bg-subtle, #f8fafc)' }}>
                    {viewingRecord.remarks}
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary" onClick={() => setViewModalOpen(false)}>
                Close
              </button>
              {viewingRecord.status === 'draft' && canSubmit && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => handleSubmitRow(viewingRecord)}
                  style={{ color: '#1d4ed8', borderColor: '#bfdbfe' }}
                >
                  Submit for Approval
                </button>
              )}
              {(viewingRecord.status === 'draft' || viewingRecord.status === 'pending_approval') && canApprove && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleApproveRow(viewingRecord)}
                >
                  Approve
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      <BreederDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Daily Egg Grading"
        recordLabel={deleteTarget ? `${deleteTarget.eggGradingId} (${deleteTarget.logDateKey || ''})` : ''}
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
