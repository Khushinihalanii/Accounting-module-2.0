import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Truck,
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
import BreederDeleteModal from '../../components/breeder/BreederDeleteModal.jsx';
import { LoadingState, EmptyState } from '../../components/common/Feedback.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const DISPATCH_STEPS = [
  { id: 'source', title: 'Source & Destination', subtitle: 'Date, flock, hatchery' },
  { id: 'quantity', title: 'Quantity & Challan', subtitle: 'Eggs, challan, remarks' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

// An existing dispatch also records what was received
const DISPATCH_EDIT_STEPS = [
  ...DISPATCH_STEPS.slice(0, 2),
  { id: 'receiving', title: 'Receiving', subtitle: 'Received and broken' },
  DISPATCH_STEPS[2],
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

function getTodayDateKey() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildEmptyForm() {
  return {
    dispatchDate: getTodayDateKey(),
    flock: '',
    destinationBranch: '',
    quantityDispatched: '',
    challanRef: '',
    quantityReceived: '',
    transitBreakage: '',
    remarks: '',
  };
}

function formatInt(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  return Number(val).toLocaleString('en-IN');
}

function parseStrictIntCheck(rawValue, fieldLabel, { min = 0, nullable = false } = {}) {
  const str = String(rawValue ?? '').trim();
  if (str === '') {
    if (nullable) return { ok: true, value: null };
    return { ok: false, error: `${fieldLabel} is required.` };
  }
  if (/^-?\d+\.\d+$/.test(str)) {
    return { ok: false, error: `${fieldLabel} cannot contain decimal values.` };
  }
  if (!/^-?\d+$/.test(str)) {
    return { ok: false, error: `${fieldLabel} must be a whole integer.` };
  }
  const num = Number.parseInt(str, 10);
  if (!Number.isFinite(num) || num < min) {
    return {
      ok: false,
      error:
        min === 1
          ? `${fieldLabel} must be a positive integer greater than zero.`
          : `${fieldLabel} cannot be negative.`,
    };
  }
  return { ok: true, value: num };
}

export default function BreederDispatchPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const branchId = selectedBranch?._id || '';

  const canCreate = hasPermission('breeder_dispatch.create');
  const canUpdate = hasPermission('breeder_dispatch.update');
  const canSubmit = canCreate || canUpdate;
  const canApprove = hasPermission('breeder_dispatch.approve');

  const [dispatches, setDispatches] = useState([]);
  const [stats, setStats] = useState({ total: 0, draft: 0, pendingApproval: 0, approved: 0 });
  const [flocks, setFlocks] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [flockFilter, setFlockFilter] = useState('');
  const [destBranchFilter, setDestBranchFilter] = useState('');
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

  const activeFlocks = useMemo(
    () => flocks.filter((f) => String(f.status || 'active').toLowerCase() === 'active'),
    [flocks]
  );

  const loadMasterDropdowns = useCallback(async () => {
    if (!companyId) return { flocks: [], branches: [] };

    const [flockMeta, branchMeta, optRes] = await Promise.all([
      breederMastersAdapter.listFlocksWithMeta(companyId),
      breederMastersAdapter.listBranchesWithMeta(companyId),
      breederOperationsApi.dispatches.listMasterOptions(companyId, { branchId }).catch(() => null),
    ]);

    const optPayload = optRes?.flocks || optRes?.branches ? optRes : optRes?.data || {};

    let resolvedFlocks = flockMeta.items || [];
    if (resolvedFlocks.length === 0 && Array.isArray(optPayload.flocks)) {
      resolvedFlocks = optPayload.flocks.map((f) => ({
        _id: String(f._id),
        code: f.flockCode || '',
        name: f.flockName || f.flockCode || 'Unnamed Flock',
        status: String(f.status || 'active').toLowerCase(),
      }));
    }

    // Destination Hatchery / Branch should list all active company branches from Branch Master
    // rather than being narrowed to a single source branch on branch-restricted Supervisor accounts
    const allCompanyBranches = Array.isArray(optPayload.branches)
      ? optPayload.branches.map((b) => ({
          _id: String(b._id),
          code: b.code || '',
          name: b.name || b.code || 'Unnamed Branch',
          status: String(b.status || 'active').toLowerCase(),
        }))
      : [];

    const resolvedBranches =
      allCompanyBranches.length > 0 ? allCompanyBranches : branchMeta.items || [];

    return { flocks: resolvedFlocks, branches: resolvedBranches };
  }, [companyId, branchId]);

  const loadPageData = useCallback(
    async ({ silent = false } = {}) => {
      if (!companyId || loadingBranches || hasNoAssignedBranches) {
        setLoading(false);
        return;
      }
      if (silent) setRefreshing(true);

      try {
        const [listRes, masters] = await Promise.all([
          breederOperationsApi.dispatches.list(companyId, {
            branchId,
            search: search.trim(),
            date: dateFilter,
            flockId: flockFilter,
            destinationBranchId: destBranchFilter,
            status: statusFilter,
            page,
            limit: 20,
          }),
          loadMasterDropdowns(),
        ]);

        const listPayload = listRes?.dispatches ? listRes : listRes?.data || {};
        setDispatches(Array.isArray(listPayload.dispatches) ? listPayload.dispatches : []);
        setStats(listPayload.stats || { total: 0, draft: 0, pendingApproval: 0, approved: 0 });
        setPagination(listPayload.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
        setFlocks(masters.flocks);
        setBranches(masters.branches);
      } catch (err) {
        notify.error(err?.message || 'Failed to load hatching egg dispatch records.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [companyId, branchId, loadingBranches, hasNoAssignedBranches, search, dateFilter, flockFilter, destBranchFilter, statusFilter, page, loadMasterDropdowns, notify]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      if (loadingBranches) return;
      if (!companyId || hasNoAssignedBranches) {
        if (!cancelled) {
          setDispatches([]);
          setLoading(false);
        }
        return;
      }
      try {
        const [listRes, masters] = await Promise.all([
          breederOperationsApi.dispatches.list(companyId, {
            branchId,
            search: search.trim(),
            date: dateFilter,
            flockId: flockFilter,
            destinationBranchId: destBranchFilter,
            status: statusFilter,
            page,
            limit: 20,
          }),
          loadMasterDropdowns(),
        ]);
        if (cancelled) return;

        const listPayload = listRes?.dispatches ? listRes : listRes?.data || {};
        setDispatches(Array.isArray(listPayload.dispatches) ? listPayload.dispatches : []);
        setStats(listPayload.stats || { total: 0, draft: 0, pendingApproval: 0, approved: 0 });
        setPagination(listPayload.pagination || { page: 1, limit: 20, total: 0, pages: 1 });
        setFlocks(masters.flocks);
        setBranches(masters.branches);
      } catch (err) {
        if (!cancelled) notify.error(err?.message || 'Failed to load hatching egg dispatch records.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [companyId, branchId, loadingBranches, hasNoAssignedBranches, search, dateFilter, flockFilter, destBranchFilter, statusFilter, page, loadMasterDropdowns, notify]);

  const openCreateModal = () => {
    setEditing(null);
    setFormError('');
    setForm({
      ...buildEmptyForm(),
      flock: activeFlocks[0]?._id || '',
      destinationBranch: branches[0]?._id || '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec) => {
    setEditing(rec);
    setFormError('');
    setForm({
      dispatchDate: rec.dispatchDateKey || getTodayDateKey(),
      flock: rec.flock?._id || rec.flock || '',
      destinationBranch: rec.destinationBranch?._id || rec.destinationBranch || '',
      quantityDispatched:
        rec.quantityDispatched !== null && rec.quantityDispatched !== undefined
          ? String(rec.quantityDispatched)
          : '',
      challanRef: rec.challanRef || '',
      quantityReceived:
        rec.quantityReceived !== null && rec.quantityReceived !== undefined
          ? String(rec.quantityReceived)
          : '',
      transitBreakage:
        rec.transitBreakage !== null && rec.transitBreakage !== undefined
          ? String(rec.transitBreakage)
          : '',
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

  const reconciliationError = (dispCheck, recCheck, brkCheck) => {
      if (recCheck.value !== null && brkCheck.value !== null) {
        const reconciledTotal = recCheck.value + brkCheck.value;
        if (reconciledTotal !== dispCheck.value) {
          return `When reconciliation is completed, Quantity Received (${recCheck.value}) + Breakage Count (${brkCheck.value}) = ${reconciledTotal} must equal Quantity Dispatched (${dispCheck.value}).`;
        }
      } else if (recCheck.value !== null || brkCheck.value !== null) {
        const partialTotal = (recCheck.value ?? 0) + (brkCheck.value ?? 0);
        if (partialTotal > dispCheck.value) {
          return `Partial receiving quantity (${partialTotal}) cannot exceed Quantity Dispatched (${dispCheck.value}).`;
        }
      }
    return '';
  };

  const collectErrors = () => {
    if (!editing) return {};
    const sent = parseStrictIntCheck(form.quantityDispatched, 'Quantity Dispatched', { min: 1, nullable: false });
    const received = parseStrictIntCheck(form.quantityReceived, 'Quantity Received', { min: 0, nullable: true });
    const broken = parseStrictIntCheck(form.transitBreakage, 'Breakage Count (Transit Breakage)', { min: 0, nullable: true });
    if (!sent.ok || !received.ok || !broken.ok) return {};
    return { 'dispatch-received-input': reconciliationError(sent, received, broken) };
  };

  const handleSave = async (e, nextAction = 'draft') => {
    if (e) e.preventDefault();
    setFormError('');

    if (!form.dispatchDate) {
      setFormError('Dispatch date is required.');
      return;
    }
    if (!form.flock) {
      setFormError('Please select a Flock / Batch.');
      return;
    }
    if (!form.destinationBranch) {
      setFormError('Please select a Destination Hatchery / Branch.');
      return;
    }

    const dispCheck = parseStrictIntCheck(form.quantityDispatched, 'Quantity Dispatched', {
      min: 1,
      nullable: false,
    });
    if (!dispCheck.ok) {
      setFormError(dispCheck.error);
      return;
    }

    const payload = {
      dispatchDate: form.dispatchDate,
      flock: form.flock,
      destinationBranch: form.destinationBranch,
      quantityDispatched: dispCheck.value,
      challanRef: form.challanRef.trim(),
      remarks: form.remarks.trim(),
    };

    if (editing) {
      const recCheck = parseStrictIntCheck(form.quantityReceived, 'Quantity Received', {
        min: 0,
        nullable: true,
      });
      if (!recCheck.ok) {
        setFormError(recCheck.error);
        return;
      }
      const brkCheck = parseStrictIntCheck(form.transitBreakage, 'Breakage Count (Transit Breakage)', {
        min: 0,
        nullable: true,
      });
      if (!brkCheck.ok) {
        setFormError(brkCheck.error);
        return;
      }
      const mismatch = reconciliationError(dispCheck, recCheck, brkCheck);
      if (mismatch) {
        setFormError(mismatch);
        return;
      }

      payload.quantityReceived = recCheck.value;
      payload.transitBreakage = brkCheck.value;
    }

    setSaving(true);
    try {
      let savedDoc;
      if (editing) {
        const res = await breederOperationsApi.dispatches.update(companyId, editing._id, payload);
        savedDoc = res?._id ? res : res?.data;
      } else {
        const res = await breederOperationsApi.dispatches.create(companyId, payload);
        savedDoc = res?._id ? res : res?.data;
      }

      if (nextAction === 'submit' && savedDoc?._id) {
        await breederOperationsApi.dispatches.submit(companyId, savedDoc._id);
        notify.success(`Dispatch ${savedDoc.dispatchId} submitted for approval.`);
      } else if (nextAction === 'approve' && savedDoc?._id) {
        await breederOperationsApi.dispatches.approve(companyId, savedDoc._id);
        notify.success(`Dispatch ${savedDoc.dispatchId} approved successfully.`);
      } else {
        notify.success(
          editing
            ? `Dispatch ${savedDoc?.dispatchId || ''} draft updated.`
            : `Dispatch ${savedDoc?.dispatchId || ''} draft saved.`
        );
      }

      setModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      setFormError(err?.message || 'Unable to save hatching egg dispatch record.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRow = async (rec) => {
    try {
      await breederOperationsApi.dispatches.submit(companyId, rec._id);
      notify.success(`Dispatch ${rec.dispatchId} submitted for approval.`);
      setViewModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to submit dispatch record.');
    }
  };

  const handleApproveRow = async (rec) => {
    try {
      await breederOperationsApi.dispatches.approve(companyId, rec._id);
      notify.success(`Dispatch ${rec.dispatchId} approved.`);
      setViewModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to approve dispatch record.');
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
      await breederOperationsApi.dispatches.remove(companyId, deleteTarget._id);
      const deletedCode = deleteTarget.dispatchId;
      setDeleteTarget(null);
      notify.success(`Dispatch ${deletedCode} deleted successfully.`);
      if (dispatches.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadPageData({ silent: true });
      }
    } catch (err) {
      setDeleteError(err?.message || 'Failed to delete dispatch record.');
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(search || dateFilter || flockFilter || destBranchFilter || statusFilter);

  const resetFilters = () => {
    setSearch('');
    setDateFilter('');
    setFlockFilter('');
    setDestBranchFilter('');
    setStatusFilter('');
    setPage(1);
  };

  if (!companyId) {
    return (
      <div className="page-container">
        <EmptyState
          icon={Truck}
          title="No Company Selected"
          description="Select an active company in the header to manage Hatching Egg Dispatch records."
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
                backgroundColor: '#dbeafe',
                color: '#1d4ed8',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Truck size={20} aria-hidden="true" />
            </span>
            <span>Hatching Egg Dispatch</span>
          </h1>
          <p className="page-subtitle" style={{ marginTop: '0.3rem', marginBottom: 0 }}>
            Record hatching egg dispatches by Flock Batch to destination Hatchery / Branch with challan references and receipt reconciliation.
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
              <span>Add Egg Dispatch</span>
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
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL DISPATCHES</div>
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
            aria-label="Search hatching egg dispatches"
            placeholder="Search ID (DSP-), challan or notes..."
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
          aria-label="Filter by Dispatch Date"
          value={dateFilter}
          onChange={(e) => {
            setPage(1);
            setDateFilter(e.target.value);
          }}
          style={{ height: 36 }}
        />

        <select
          className="form-select"
          aria-label="Filter by Flock Batch"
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

        <select
          className="form-select"
          aria-label="Filter by Destination Hatchery / Branch"
          value={destBranchFilter}
          onChange={(e) => {
            setPage(1);
            setDestBranchFilter(e.target.value);
          }}
          style={{ height: 36 }}
        >
          <option value="">All Destination Branches</option>
          {branches.map((b) => (
            <option key={b._id} value={b._id}>
              {formatMasterOptionLabel(b)}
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
          <LoadingState message="Loading Hatching Egg Dispatch records..." />
        ) : dispatches.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState
              icon={Truck}
              title={hasActiveFilters ? 'No Matching Egg Dispatches' : 'No Hatching Egg Dispatches Yet'}
              description={
                hasActiveFilters
                  ? 'Try adjusting or resetting your search filters to view dispatch history.'
                  : 'Create a hatching egg dispatch record from an active Flock Batch to a destination Hatchery / Branch.'
              }
              action={
                hasActiveFilters ? (
                  <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                    Reset Filters
                  </button>
                ) : canCreate ? (
                  <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                    <Plus size={15} style={{ marginRight: 6 }} />
                    Add Egg Dispatch
                  </button>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            <div className="table-container" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: 1080 }}>
                <thead>
                  <tr>
                    <th style={{ minWidth: 110 }}>Dispatch ID</th>
                    <th style={{ minWidth: 115 }}>Dispatch Date</th>
                    <th style={{ minWidth: 185 }}>Flock / Batch</th>
                    <th style={{ minWidth: 185 }}>Destination Branch</th>
                    <th style={{ minWidth: 145 }}>Challan / QR Ref</th>
                    <th style={{ minWidth: 105, textAlign: 'right' }}>Dispatched</th>
                    <th style={{ minWidth: 100, textAlign: 'right' }}>Received</th>
                    <th style={{ minWidth: 115, textAlign: 'right' }}>Breakage Count</th>
                    <th style={{ minWidth: 120, textAlign: 'right' }}>Pending Rec.</th>
                    <th style={{ minWidth: 135 }}>Status</th>
                    <th style={{ minWidth: 165, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {dispatches.map((rec) => {
                    const badge = STATUS_BADGE_MAP[rec.status] || STATUS_BADGE_MAP.draft;
                    const isDraft = rec.status === 'draft';
                    const isPending = rec.status === 'pending_approval';
                    return (
                      <tr key={rec._id}>
                        <td style={{ fontWeight: 700, fontFamily: 'monospace' }}>{rec.dispatchId}</td>
                        <td>{rec.dispatchDateKey}</td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                            {rec.flock?.flockName || rec.flock?.flockCode || '-'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {rec.flock?.flockCode || ''}
                            {rec.shed?.shedCode ? ` • ${rec.shed.shedCode}` : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.86rem' }}>
                            {rec.destinationBranch?.name || '-'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {rec.destinationBranch?.code || ''}
                          </div>
                        </td>
                        <td style={{ fontFamily: rec.challanRef ? 'monospace' : 'inherit', fontSize: '0.83rem' }}>
                          {rec.challanRef || '—'}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#1d4ed8' }}>
                          {formatInt(rec.quantityDispatched)}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: rec.quantityReceived !== null ? '#047857' : 'var(--text-muted)' }}>
                          {rec.quantityReceived !== null && rec.quantityReceived !== undefined
                            ? formatInt(rec.quantityReceived)
                            : 'Pending'}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', color: rec.transitBreakage ? '#b45309' : 'var(--text-muted)' }}>
                          {rec.transitBreakage !== null && rec.transitBreakage !== undefined
                            ? formatInt(rec.transitBreakage)
                            : 'Pending'}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                          {rec.reconciliationCompleted
                            ? '0 (Reconciled)'
                            : formatInt(
                                Math.max(
                                  0,
                                  Number(rec.quantityDispatched || 0) -
                                    (Number(rec.quantityReceived || 0) + Number(rec.transitBreakage || 0))
                                )
                              )}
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
                            aria-label={`View ${rec.dispatchId}`}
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
                              aria-label={`Edit ${rec.dispatchId}`}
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
                              aria-label={`Submit ${rec.dispatchId} for approval`}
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
                              title="Approve Dispatch"
                              aria-label={`Approve ${rec.dispatchId}`}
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
                              title="Delete Dispatch"
                              aria-label={`Delete ${rec.dispatchId}`}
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
            ? `Edit Hatching Egg Dispatch — ${editing.dispatchId}`
            : 'Add Hatching Egg Dispatch'
        }
        maxWidth="780px"
      >
        <StepperForm steps={editing ? DISPATCH_EDIT_STEPS : DISPATCH_STEPS} getErrors={collectErrors} onSubmit={(e) => handleSave(e, 'draft')}>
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

            <FormStep id="source">
            {/* A. Dispatch Metadata */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="dispatch-section-basic">
              <div id="dispatch-section-basic" style={FORM_SECTION_TITLE_STYLE}>
                A. Dispatch Source &amp; Destination
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div>
                  <label className="form-label required" htmlFor="dispatch-date-input">
                    Dispatch Date
                  </label>
                  <input
                    id="dispatch-date-input"
                    type="date"
                    className="form-input"
                    value={form.dispatchDate}
                    onChange={(e) => updateField('dispatchDate', e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label required" htmlFor="dispatch-flock-select">
                    Flock / Batch
                  </label>
                  <select
                    id="dispatch-flock-select"
                    className="form-select"
                    value={form.flock}
                    onChange={(e) => updateField('flock', e.target.value)}
                    required
                  >
                    <option value="">
                      {activeFlocks.length === 0 ? '-- No Active Flocks Available --' : '-- Select Flock / Batch --'}
                    </option>
                    {activeFlocks.map((f) => (
                      <option key={f._id} value={f._id}>
                        {formatMasterOptionLabel(f)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label required" htmlFor="dispatch-branch-select">
                    Destination Hatchery / Branch
                  </label>
                  <select
                    id="dispatch-branch-select"
                    className="form-select"
                    value={form.destinationBranch}
                    onChange={(e) => updateField('destinationBranch', e.target.value)}
                    required
                  >
                    <option value="">
                      {branches.length === 0 ? '-- No Active Branches Available --' : '-- Select Destination Branch --'}
                    </option>
                    {branches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {formatMasterOptionLabel(b)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>
            </FormStep>

            <FormStep id="quantity">
            {/* B. Dispatch Quantity & Challan Reference */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="dispatch-section-qty">
              <div id="dispatch-section-qty" style={FORM_SECTION_TITLE_STYLE}>
                B. Dispatch Quantity &amp; Challan Reference
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div>
                  <label className="form-label required" htmlFor="dispatch-qty-input">
                    Quantity Dispatched (Eggs)
                  </label>
                  <input
                    id="dispatch-qty-input"
                    type="number"
                    min="1"
                    step="1"
                    className="form-input"
                    placeholder="e.g. 5400"
                    value={form.quantityDispatched}
                    onChange={(e) => updateField('quantityDispatched', e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label" htmlFor="dispatch-challan-input">
                    Challan Reference / QR Reference
                  </label>
                  <input
                    id="dispatch-challan-input"
                    type="text"
                    maxLength={100}
                    className="form-input"
                    placeholder="Optional challan or QR tag reference"
                    value={form.challanRef}
                    onChange={(e) => updateField('challanRef', e.target.value)}
                  />
                </div>
              </div>
            </section>
            </FormStep>

            <FormStep id={editing ? 'receiving' : 'quantity'}>
            {/* C. Receiving & Transit Reconciliation (Only for existing dispatch records) */}
            {editing ? (
              <section style={FORM_SECTION_STYLE} aria-labelledby="dispatch-section-rec">
                <div id="dispatch-section-rec" style={FORM_SECTION_TITLE_STYLE}>
                  C. Receiving &amp; Transit Reconciliation (Leave blank if pending)
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '0.85rem',
                  }}
                >
                  <div>
                    <label className="form-label" htmlFor="dispatch-received-input">
                      Quantity Received (Eggs)
                    </label>
                    <input
                      id="dispatch-received-input"
                      type="number"
                      min="0"
                      step="1"
                      className="form-input"
                      placeholder="Pending"
                      value={form.quantityReceived}
                      onChange={(e) => updateField('quantityReceived', e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label" htmlFor="dispatch-breakage-input">
                      Breakage Count / Transit Breakage (Eggs)
                    </label>
                    <input
                      id="dispatch-breakage-input"
                      type="number"
                      min="0"
                      step="1"
                      className="form-input"
                      placeholder="Pending"
                      value={form.transitBreakage}
                      onChange={(e) => updateField('transitBreakage', e.target.value)}
                    />
                  </div>
                </div>
                <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                  Pending Reconciliation:{' '}
                  <strong>
                    {Math.max(
                      0,
                      (Number(form.quantityDispatched) || 0) -
                        ((form.quantityReceived !== '' ? Number(form.quantityReceived) || 0 : 0) +
                          (form.transitBreakage !== '' ? Number(form.transitBreakage) || 0 : 0))
                    ).toLocaleString('en-IN')}
                  </strong>{' '}
                  • When completed, Quantity Received + Breakage Count must equal Quantity Dispatched.
                </div>
              </section>
            ) : (
              <div
                style={{
                  fontSize: '0.82rem',
                  color: 'var(--text-muted)',
                  backgroundColor: 'var(--bg-subtle, #f8fafc)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: 8,
                  padding: '0.7rem 0.9rem',
                }}
              >
                Receiving and transit breakage reconciliation quantities remain pending until recorded against an existing dispatch entry.
              </div>
            )}
            </FormStep>

            <FormStep id="quantity">
            {/* D. Remarks */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="dispatch-section-remarks">
              <div id="dispatch-section-remarks" style={FORM_SECTION_TITLE_STYLE}>
                D. Remarks
              </div>
              <div>
                <label className="form-label" htmlFor="dispatch-remarks-input">
                  Dispatch Notes
                </label>
                <textarea
                  id="dispatch-remarks-input"
                  rows={2}
                  maxLength={1000}
                  className="form-input"
                  placeholder="Optional vehicle, crate count, or temperature notes..."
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
        title={viewingRecord ? `Hatching Egg Dispatch — ${viewingRecord.dispatchId}` : 'Dispatch Details'}
        maxWidth="640px"
      >
        {viewingRecord && (
          <div>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                  gap: '0.85rem',
                  backgroundColor: 'var(--bg-subtle, #f8fafc)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: 8,
                  padding: '0.9rem',
                  fontSize: '0.85rem',
                }}
              >
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Dispatch ID</div>
                  <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{viewingRecord.dispatchId}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Status</div>
                  <div style={{ fontWeight: 700 }}>
                    {(STATUS_BADGE_MAP[viewingRecord.status] || STATUS_BADGE_MAP.draft).label}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Dispatch Date</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.dispatchDateKey}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Challan / QR Ref</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.challanRef || '—'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Flock / Batch</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.flock?.flockName || '-'} ({viewingRecord.flock?.flockCode || '-'})
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Destination Branch</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.destinationBranch?.name || '-'} ({viewingRecord.destinationBranch?.code || '-'})
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Quantity Dispatched</div>
                  <div style={{ fontWeight: 700, color: '#1d4ed8' }}>{formatInt(viewingRecord.quantityDispatched)}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Quantity Received</div>
                  <div style={{ fontWeight: 700, color: viewingRecord.quantityReceived !== null ? '#047857' : 'var(--text-muted)' }}>
                    {viewingRecord.quantityReceived !== null && viewingRecord.quantityReceived !== undefined
                      ? formatInt(viewingRecord.quantityReceived)
                      : 'Pending'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Breakage Count (Transit Breakage)</div>
                  <div style={{ fontWeight: 700, color: viewingRecord.transitBreakage ? '#b45309' : 'var(--text-muted)' }}>
                    {viewingRecord.transitBreakage !== null && viewingRecord.transitBreakage !== undefined
                      ? formatInt(viewingRecord.transitBreakage)
                      : 'Pending'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Pending Reconciliation</div>
                  <div style={{ fontWeight: 700, color: viewingRecord.reconciliationCompleted ? '#047857' : '#b45309' }}>
                    {viewingRecord.reconciliationCompleted
                      ? '0 (Reconciled)'
                      : formatInt(
                          Math.max(
                            0,
                            Number(viewingRecord.quantityDispatched || 0) -
                              (Number(viewingRecord.quantityReceived || 0) + Number(viewingRecord.transitBreakage || 0))
                          )
                        )}
                  </div>
                </div>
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
        title="Delete Hatching Egg Dispatch"
        recordLabel={deleteTarget ? `${deleteTarget.dispatchId} (${deleteTarget.dispatchDateKey || ''})` : ''}
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
