import React, { useState, useEffect, useCallback } from 'react';
import {
  Wheat,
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
  X,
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

const FEED_STEPS = [
  { id: 'log', title: 'Daily Log', subtitle: 'Shed performance entry' },
  { id: 'lines', title: 'Feed Details', subtitle: 'Item, godown, quantity' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const FEED_UNITS = ['Kg', 'Bags', 'Tons', 'Quintals', 'Grams'];
const FEEDING_SHIFTS = ['Morning', 'Afternoon', 'Evening', 'Full Day', 'Other'];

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

function createEmptyFeedLine(defaultFeedId = '', defaultGodownId = '') {
  return {
    feedItem: defaultFeedId,
    godown: defaultGodownId,
    quantity: '',
    unit: 'Kg',
    feedingShift: 'Full Day',
    remarks: '',
  };
}

function formatDailyLogOptionLabel(log) {
  if (!log) return '';
  const shedName = log.shed?.shedName || log.shed?.shedCode || '';
  const flockName = log.flock?.flockName || log.flock?.flockCode || '';
  const pair = [shedName, flockName].filter(Boolean).join(' / ');
  return [log.logNumber, log.logDateKey, pair].filter(Boolean).join(' • ');
}

function formatQty(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN', { maximumFractionDigits: 3 });
}

export default function BreederFeedDetailPage() {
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

  const [feedDetails, setFeedDetails] = useState([]);
  const [stats, setStats] = useState({ total: 0, draft: 0, pendingApproval: 0, approved: 0 });
  const [dailyLogs, setDailyLogs] = useState([]);
  const [sheds, setSheds] = useState([]);
  const [feedItems, setFeedItems] = useState([]);
  const [godowns, setGodowns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [dailyLogFilter, setDailyLogFilter] = useState('');
  const [shedFilter, setShedFilter] = useState('');
  const [feedItemFilter, setFeedItemFilter] = useState('');
  const [godownFilter, setGodownFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [selectedDailyLogId, setSelectedDailyLogId] = useState('');
  const [lines, setLines] = useState([createEmptyFeedLine()]);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingRecord, setViewingRecord] = useState(null);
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
        const [feedRes, dailyRes, shedMeta, feedItemMeta, godownMeta] = await Promise.all([
          breederOperationsApi.feedDetails.list(companyId, {
            branchId: branchId || undefined,
            page,
            limit: 15,
            search: search || undefined,
            date: dateFilter || undefined,
            dailyLogId: dailyLogFilter || undefined,
            shedId: shedFilter || undefined,
            feedItemId: feedItemFilter || undefined,
            godownId: godownFilter || undefined,
            status: statusFilter || undefined,
          }),
          breederOperationsApi.dailyLogs.list(companyId, {
            branchId: branchId || undefined,
            limit: 100,
          }),
          breederMastersAdapter.listShedsWithMeta(companyId),
          breederMastersAdapter.listFeedItemsWithMeta(companyId, branchId),
          breederMastersAdapter.listGodownsWithMeta(companyId, branchId),
        ]);

        setFeedDetails(feedRes?.feedDetails || []);
        setStats(
          feedRes?.stats || {
            total: feedRes?.pagination?.total || 0,
            draft: 0,
            pendingApproval: 0,
            approved: 0,
          }
        );
        setPagination(feedRes?.pagination || { page: 1, limit: 15, total: 0, pages: 1 });
        setDailyLogs(dailyRes?.logs || []);
        setSheds(shedMeta.items || []);
        setFeedItems(feedItemMeta.items || []);
        setGodowns(godownMeta.items || []);
      } catch (err) {
        notify.error(err?.message || 'Failed to load Shed Daily Feed Detail records.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      companyId,
      branchId,
      loadingBranches,
      hasNoAssignedBranches,
      page,
      search,
      dateFilter,
      dailyLogFilter,
      shedFilter,
      feedItemFilter,
      godownFilter,
      statusFilter,
      notify,
    ]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      if (loadingBranches) return;
      if (!companyId || hasNoAssignedBranches) {
        if (!cancelled) {
          setFeedDetails([]);
          setLoading(false);
        }
        return;
      }
      try {
        const [feedRes, dailyRes, shedMeta, feedItemMeta, godownMeta] = await Promise.all([
          breederOperationsApi.feedDetails.list(companyId, {
            branchId: branchId || undefined,
            page,
            limit: 15,
            search: search || undefined,
            date: dateFilter || undefined,
            dailyLogId: dailyLogFilter || undefined,
            shedId: shedFilter || undefined,
            feedItemId: feedItemFilter || undefined,
            godownId: godownFilter || undefined,
            status: statusFilter || undefined,
          }),
          breederOperationsApi.dailyLogs.list(companyId, {
            branchId: branchId || undefined,
            limit: 100,
          }),
          breederMastersAdapter.listShedsWithMeta(companyId),
          breederMastersAdapter.listFeedItemsWithMeta(companyId, branchId),
          breederMastersAdapter.listGodownsWithMeta(companyId, branchId),
        ]);
        if (cancelled) return;
        setFeedDetails(feedRes?.feedDetails || []);
        setStats(
          feedRes?.stats || {
            total: feedRes?.pagination?.total || 0,
            draft: 0,
            pendingApproval: 0,
            approved: 0,
          }
        );
        setPagination(feedRes?.pagination || { page: 1, limit: 15, total: 0, pages: 1 });
        setDailyLogs(dailyRes?.logs || []);
        setSheds(shedMeta.items || []);
        setFeedItems(feedItemMeta.items || []);
        setGodowns(godownMeta.items || []);
      } catch (err) {
        if (!cancelled) {
          notify.error(err?.message || 'Failed to load Shed Daily Feed Detail records.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [
    companyId,
    branchId,
    loadingBranches,
    hasNoAssignedBranches,
    page,
    search,
    dateFilter,
    dailyLogFilter,
    shedFilter,
    feedItemFilter,
    godownFilter,
    statusFilter,
    notify,
  ]);

  const openCreateModal = () => {
    const defaultLogId = dailyLogFilter || dailyLogs[0]?._id || '';
    const defaultFeedId = feedItems[0]?._id || '';
    const defaultGodownId = godowns[0]?._id || '';
    setEditing(null);
    setFormError('');
    setSelectedDailyLogId(defaultLogId);
    setLines([createEmptyFeedLine(defaultFeedId, defaultGodownId)]);
    setModalOpen(true);
  };

  const openEditModal = (record) => {
    if (record.status !== 'draft') return;
    setEditing(record);
    setFormError('');
    setSelectedDailyLogId(record.dailyLog?._id || record.dailyLog || '');
    setLines([
      {
        feedItem: record.feedItem?._id || record.feedItem || '',
        godown: record.godown?._id || record.godown || '',
        quantity: record.quantity !== undefined && record.quantity !== null ? String(record.quantity) : '',
        unit: record.unit || 'Kg',
        feedingShift: record.feedingShift || 'Full Day',
        remarks: record.remarks || '',
      },
    ]);
    setModalOpen(true);
  };

  const openViewModal = async (record) => {
    if (!companyId) return;
    setViewingRecord(record);
    setViewModalOpen(true);
    setLoadingView(true);
    try {
      const detail = await breederOperationsApi.feedDetails.get(companyId, record._id);
      setViewingRecord(detail);
    } catch (err) {
      notify.error(err?.message || 'Failed to load feed detail record.');
    } finally {
      setLoadingView(false);
    }
  };

  const addLineRow = () => {
    setLines((prev) => [
      ...prev,
      createEmptyFeedLine(feedItems[0]?._id || '', godowns[0]?._id || ''),
    ]);
  };

  const removeLineRow = (idx) => {
    if (lines.length <= 1) return;
    setLines((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateLineField = (idx, field, value) => {
    setLines((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        const nextRow = { ...row, [field]: value };
        if (field === 'feedItem') {
          const itemObj = feedItems.find((fi) => fi._id === value);
          if (itemObj?.defaultUnit && FEED_UNITS.includes(itemObj.defaultUnit)) {
            nextRow.unit = itemObj.defaultUnit;
          }
        }
        return nextRow;
      })
    );
  };

  const resetFilters = () => {
    setPage(1);
    setSearch('');
    setDateFilter('');
    setDailyLogFilter('');
    setShedFilter('');
    setFeedItemFilter('');
    setGodownFilter('');
    setStatusFilter('');
  };

  const hasActiveFilters = Boolean(
    search ||
      dateFilter ||
      dailyLogFilter ||
      shedFilter ||
      feedItemFilter ||
      godownFilter ||
      statusFilter
  );

  const selectedDailyLog = dailyLogs.find((d) => d._id === selectedDailyLogId) || null;

  // The first rule that is not met: [field id, message]
  const findProblem = () => {
    if (!selectedDailyLogId) {
      return ['feed-daily-log-select', 'Daily Shed Performance Log selection is required.'];
    }
    if (lines.length === 0) {
      return ['feed-section-lines', 'At least one feed detail row is required.'];
    }
    for (let i = 0; i < lines.length; i += 1) {
      const row = lines[i];
      const prefix = lines.length > 1 ? `Row ${i + 1}: ` : '';
      if (!row.feedItem) return [`feed-item-${i}`, `${prefix}Feed Item selection is required.`];
      if (!row.godown) return [`feed-godown-${i}`, `${prefix}Godown selection is required.`];

      const feedObj = feedItems.find((fi) => fi._id === row.feedItem);
      const godownObj = godowns.find((g) => g._id === row.godown);
      if (feedObj?.isTempOption || godownObj?.isTempOption) {
        return [`feed-item-${i}`, `${prefix}Valid Inventory Feed Item and Godown masters are required to save feed records.`];
      }

      const qty = Number(row.quantity);
      if (!Number.isFinite(qty) || qty <= 0) {
        return [`feed-qty-${i}`, `${prefix}Feed quantity must be greater than zero.`];
      }
      if (!FEED_UNITS.includes(row.unit)) {
        return [`feed-unit-${i}`, `${prefix}Select a valid feed unit.`];
      }
    }
    return null;
  };

  const validateFormClient = () => findProblem()?.[1] || '';

  const collectErrors = () => {
    const problem = findProblem();
    return problem ? { [problem[0]]: problem[1] } : {};
  };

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
      !window.confirm('Approve the feed detail entry? Approved records are locked from editing.')
    ) {
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      let createdOrUpdated = [];

      if (editing?._id) {
        const row = lines[0];
        const updated = await breederOperationsApi.feedDetails.update(companyId, editing._id, {
          dailyLog: selectedDailyLogId,
          feedItem: row.feedItem,
          godown: row.godown,
          quantity: Number(row.quantity),
          unit: row.unit,
          feedingShift: row.feedingShift,
          remarks: String(row.remarks || '').trim(),
        });
        createdOrUpdated = [updated];
      } else if (lines.length === 1) {
        const row = lines[0];
        const created = await breederOperationsApi.feedDetails.create(companyId, {
          dailyLog: selectedDailyLogId,
          feedItem: row.feedItem,
          godown: row.godown,
          quantity: Number(row.quantity),
          unit: row.unit,
          feedingShift: row.feedingShift,
          remarks: String(row.remarks || '').trim(),
        });
        createdOrUpdated = [created];
      } else {
        const batchRes = await breederOperationsApi.feedDetails.createBatch(companyId, {
          dailyLog: selectedDailyLogId,
          lines: lines.map((row) => ({
            feedItem: row.feedItem,
            godown: row.godown,
            quantity: Number(row.quantity),
            unit: row.unit,
            feedingShift: row.feedingShift,
            remarks: String(row.remarks || '').trim(),
          })),
        });
        createdOrUpdated = batchRes?.feedDetails || [];
      }

      if (nextAction === 'submit' && createdOrUpdated.length > 0) {
        await Promise.all(
          createdOrUpdated.map((rec) => breederOperationsApi.feedDetails.submit(companyId, rec._id))
        );
        notify.success(`${createdOrUpdated.length} feed detail entry(s) submitted for approval.`);
      } else if (nextAction === 'approve' && createdOrUpdated.length > 0) {
        await Promise.all(
          createdOrUpdated.map((rec) => breederOperationsApi.feedDetails.approve(companyId, rec._id))
        );
        notify.success(`${createdOrUpdated.length} feed detail entry(s) saved and approved.`);
      } else {
        notify.success(
          editing?._id
            ? 'Shed daily feed detail draft updated successfully.'
            : `${createdOrUpdated.length} shed daily feed detail draft(s) saved successfully.`
        );
      }

      setModalOpen(false);
      await reloadAll({ showSpinner: true });
    } catch (err) {
      setFormError(err?.message || 'Failed to save shed daily feed detail record.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRow = async (rec) => {
    if (!companyId || rec.status !== 'draft') return;
    if (!window.confirm(`Submit feed entry ${rec.feedEntryNumber} for approval?`)) return;
    try {
      await breederOperationsApi.feedDetails.submit(companyId, rec._id);
      notify.success(`Feed entry ${rec.feedEntryNumber} submitted for approval.`);
      await reloadAll({ showSpinner: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to submit feed detail entry.');
    }
  };

  const handleApproveRow = async (rec) => {
    if (!companyId || rec.status === 'approved') return;
    if (
      !window.confirm(
        `Approve feed entry ${rec.feedEntryNumber}? Approved records are locked from editing.`
      )
    ) {
      return;
    }
    try {
      await breederOperationsApi.feedDetails.approve(companyId, rec._id);
      notify.success(`Feed entry ${rec.feedEntryNumber} approved.`);
      await reloadAll({ showSpinner: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to approve feed detail entry.');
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
      await breederOperationsApi.feedDetails.remove(companyId, deleteTarget._id);
      const deletedNum = deleteTarget.feedEntryNumber;
      setDeleteTarget(null);
      notify.success(`Feed detail ${deletedNum} deleted successfully.`);
      if (feedDetails.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await reloadAll({ showSpinner: true });
      }
    } catch (err) {
      setDeleteError(err?.message || 'Failed to delete feed detail entry.');
    } finally {
      setDeleting(false);
    }
  };

  if (!companyId) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
        Select a company to view and manage Shed Daily Feed Detail records.
      </div>
    );
  }

  return (
    <div className="breeder-page">
      {/* Page Header */}
      <div className="breeder-page-header">
        <div style={{ flex: '1 1 340px', minWidth: 0 }}>
          <h1 className="breeder-page-title">
            <span
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Wheat size={19} aria-hidden="true" />
            </span>
            <span>Shed Daily Feed Detail</span>
          </h1>
          <p className="breeder-page-subtitle">
            Operational feed consumption records linked to Daily Shed Logs for{' '}
            <strong style={{ color: 'var(--text-main)' }}>{selectedCompany.name}</strong>
            {selectedBranch ? ` • ${selectedBranch.name}` : ' • All Branches'}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap', flexShrink: 0 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => reloadAll({ showSpinner: true })}
            disabled={refreshing || loading}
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
              <span>New Feed Entry</span>
            </button>
          )}
        </div>
      </div>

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
              Total Feed Entries
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: 'var(--text-main)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>
              {Number(stats.total || 0).toLocaleString('en-IN')}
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
              {Number(stats.draft || 0).toLocaleString('en-IN')}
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
              {Number(stats.pendingApproval || 0).toLocaleString('en-IN')}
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
              {Number(stats.approved || 0).toLocaleString('en-IN')}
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
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.75rem',
          alignItems: 'center',
        }}
      >
        <div style={{ position: 'relative', minWidth: 0 }}>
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
            aria-label="Search feed details"
            placeholder="Search Feed # or notes..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            style={{ paddingLeft: '2.1rem', height: 38 }}
          />
        </div>

        <input
          type="date"
          className="form-input"
          aria-label="Filter by Date"
          value={dateFilter}
          onChange={(e) => {
            setPage(1);
            setDateFilter(e.target.value);
          }}
          style={{ height: 38 }}
        />

        <select
          className="form-select"
          aria-label="Filter by Daily Shed Log"
          value={dailyLogFilter}
          onChange={(e) => {
            setPage(1);
            setDailyLogFilter(e.target.value);
          }}
          style={{ height: 38 }}
        >
          <option value="">All Daily Logs</option>
          {dailyLogs.map((d) => (
            <option key={d._id} value={d._id}>
              {formatDailyLogOptionLabel(d)}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          aria-label="Filter by Shed"
          value={shedFilter}
          onChange={(e) => {
            setPage(1);
            setShedFilter(e.target.value);
          }}
          style={{ height: 38 }}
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
          aria-label="Filter by Feed Item"
          value={feedItemFilter}
          onChange={(e) => {
            setPage(1);
            setFeedItemFilter(e.target.value);
          }}
          style={{ height: 38 }}
        >
          <option value="">All Feed Items</option>
          {feedItems
            .filter((fi) => !fi.isTempOption)
            .map((fi) => (
              <option key={fi._id} value={fi._id}>
                {formatMasterOptionLabel(fi)}
              </option>
            ))}
        </select>

        <select
          className="form-select"
          aria-label="Filter by Godown"
          value={godownFilter}
          onChange={(e) => {
            setPage(1);
            setGodownFilter(e.target.value);
          }}
          style={{ height: 38 }}
        >
          <option value="">All Godowns</option>
          {godowns
            .filter((g) => !g.isTempOption)
            .map((g) => (
              <option key={g._id} value={g._id}>
                {formatMasterOptionLabel(g)}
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
            style={{ height: 38, flex: 1 }}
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
              style={{ height: 38, whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <RotateCcw size={13} aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Table / Empty State */}
      <div className="breeder-table-card">
        {loading ? (
          <LoadingState message="Loading Shed Daily Feed Detail records..." />
        ) : feedDetails.length === 0 ? (
          <EmptyState
            icon={Wheat}
            title="No Shed Daily Feed Details"
            description={
              hasActiveFilters
                ? 'No feed detail records match your active filters. Try clearing filters.'
                : 'No feed consumption records have been logged yet for this company.'
            }
            action={
              hasActiveFilters ? (
                <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                  Clear Filters
                </button>
              ) : canCreate ? (
                <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                  <Plus size={16} />
                  <span>New Feed Entry</span>
                </button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="breeder-table-scroll">
              <table className="data-table breeder-data-table" style={{ minWidth: '1120px' }}>
                <thead>
                  <tr>
                    <th style={{ width: '110px' }}>Feed #</th>
                    <th style={{ width: '115px' }}>Daily Log #</th>
                    <th style={{ width: '115px' }}>Date</th>
                    <th style={{ minWidth: '185px' }}>Shed / Flock</th>
                    <th style={{ minWidth: '235px' }}>Feed Item</th>
                    <th style={{ minWidth: '190px' }}>Godown</th>
                    <th style={{ textAlign: 'right', width: '115px' }}>Quantity</th>
                    <th style={{ width: '105px' }}>Shift</th>
                    <th style={{ width: '140px' }}>Status</th>
                    <th style={{ textAlign: 'right', width: '155px' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {feedDetails.map((rec) => {
                    const badge = STATUS_BADGE_MAP[rec.status] || STATUS_BADGE_MAP.draft;
                    const isDraft = rec.status === 'draft';
                    const isPending = rec.status === 'pending_approval';
                    const flockNameText = rec.flock?.flockName || '-';
                    const flockCodeText = rec.flock?.flockCode || '';
                    const showFlockCode = flockCodeText && !flockNameText.includes(flockCodeText);

                    return (
                      <tr key={rec._id}>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontWeight: 700,
                              backgroundColor: '#eff6ff',
                              color: '#1e40af',
                              border: '1px solid #bfdbfe',
                              padding: '3px 8px',
                              borderRadius: 5,
                              fontSize: '0.78rem',
                              display: 'inline-block',
                            }}
                          >
                            {rec.feedEntryNumber}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontFamily: 'monospace', fontSize: '0.82rem', fontWeight: 600 }}>
                          {rec.dailyLog?.logNumber || '-'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem', fontVariantNumeric: 'tabular-nums' }}>
                          {rec.logDateKey}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                            {rec.shed?.shedName || '-'}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            {flockNameText}{showFlockCode ? ` (${flockCodeText})` : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)', display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{rec.feedItem?.name || '-'}</span>
                            {(rec.isTestRecord || rec.feedItem?.isTestMaster) && (
                              <span
                                style={{
                                  fontSize: '0.66rem',
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  backgroundColor: '#fffbeb',
                                  color: '#b45309',
                                  border: '1px solid #fde68a',
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0,
                                }}
                              >
                                TEST
                              </span>
                            )}
                          </div>
                          {rec.feedItem?.code && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>
                              {rec.feedItem.code}
                            </div>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem', color: 'var(--text-main)' }}>
                            {rec.godown?.name || '-'}
                          </div>
                          {rec.godown?.code && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'monospace', marginTop: 2 }}>
                              {rec.godown.code}
                            </div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', fontWeight: 700 }}>
                          {formatQty(rec.quantity)} {rec.unit}
                        </td>
                        <td style={{ whiteSpace: 'nowrap', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                          {rec.feedingShift || 'Full Day'}
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '3px 10px',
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
                            aria-label={`View ${rec.feedEntryNumber}`}
                            onClick={() => openViewModal(rec)}
                          >
                            <Eye size={14} aria-hidden="true" />
                          </button>
                          {isDraft && canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary breeder-action-btn"
                              title="Edit Draft"
                              aria-label={`Edit ${rec.feedEntryNumber}`}
                              onClick={() => openEditModal(rec)}
                            >
                              <Edit2 size={14} aria-hidden="true" />
                            </button>
                          )}
                          {isDraft && canSubmit && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary breeder-action-btn"
                              title="Submit for Approval"
                              aria-label={`Submit ${rec.feedEntryNumber} for approval`}
                              onClick={() => handleSubmitRow(rec)}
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
                              aria-label={`Approve ${rec.feedEntryNumber}`}
                              onClick={() => handleApproveRow(rec)}
                              style={{ color: '#047857' }}
                            >
                              <CheckCircle2 size={14} aria-hidden="true" />
                            </button>
                          )}
                          {canUpdate && (
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary breeder-action-btn"
                              title="Delete Feed Entry"
                              aria-label={`Delete ${rec.feedEntryNumber}`}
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
              <div className="breeder-pagination-bar">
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
            ? `Edit Shed Daily Feed Detail — ${editing.feedEntryNumber}`
            : 'New Shed Daily Feed Detail'
        }
        maxWidth="860px"
      >
        <StepperForm steps={FEED_STEPS} getErrors={collectErrors} onSubmit={(e) => handleSave(e, 'draft')}>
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

            {(feedItems.length === 0 || godowns.length === 0) && (
              <div
                style={{
                  padding: '0.75rem 0.9rem',
                  borderRadius: 6,
                  backgroundColor: '#fffbeb',
                  border: '1px solid #fde68a',
                  color: '#92400e',
                  fontSize: '0.84rem',
                }}
              >
                Active Inventory{' '}
                {feedItems.length === 0 && godowns.length === 0
                  ? 'Feed Items and Godowns / Warehouses'
                  : feedItems.length === 0
                  ? 'Feed Items'
                  : 'Godowns / Warehouses'}{' '}
                are required from Inventory Masters before saving feed records.
              </div>
            )}

            <FormStep id="log">
            {/* A. Daily Shed Performance Log Reference */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="feed-section-log">
              <div id="feed-section-log" style={FORM_SECTION_TITLE_STYLE}>
                A. Daily Shed Performance Log
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                <div>
                  <label className="form-label required" htmlFor="feed-daily-log-select">
                    Daily Shed Performance Log
                  </label>
                  <select
                    id="feed-daily-log-select"
                    className="form-select"
                    value={selectedDailyLogId}
                    onChange={(e) => setSelectedDailyLogId(e.target.value)}
                    required
                  >
                    <option value="">
                      {dailyLogs.length === 0
                        ? '-- No Daily Shed Performance Logs Available --'
                        : '-- Select Daily Shed Performance Log --'}
                    </option>
                    {dailyLogs.map((d) => (
                      <option key={d._id} value={d._id}>
                        {formatDailyLogOptionLabel(d)}
                      </option>
                    ))}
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

            <FormStep id="lines">
            {/* B. Feed Consumption Lines */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="feed-section-lines">
              <div
                id="feed-section-lines"
                style={{
                  ...FORM_SECTION_TITLE_STYLE,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>B. Feed Consumption Details</span>
                {!editing && (
                  <button
                    type="button"
                    className="btn btn-sm btn-secondary"
                    onClick={addLineRow}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>Add Feed Row</span>
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {lines.map((row, idx) => (
                  <div
                    key={idx}
                    style={{
                      backgroundColor: 'var(--bg-card, #ffffff)',
                      border: '1px solid var(--border-light, #e2e8f0)',
                      borderRadius: 8,
                      padding: '0.85rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.75rem',
                    }}
                  >
                    {lines.length > 1 && (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          color: 'var(--text-muted)',
                        }}
                      >
                        <span>Feed Line #{idx + 1}</span>
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => removeLineRow(idx)}
                          aria-label={`Remove feed line ${idx + 1}`}
                          style={{ padding: '0.2rem 0.45rem', color: '#dc2626' }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    )}

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                        gap: '0.75rem',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <label className="form-label required" htmlFor={`feed-item-${idx}`}>
                          Feed Item
                        </label>
                        <select
                          id={`feed-item-${idx}`}
                          className="form-select"
                          value={row.feedItem}
                          onChange={(e) => updateLineField(idx, 'feedItem', e.target.value)}
                          required
                        >
                          <option value="">
                            {feedItems.length === 0
                              ? '-- No Active Feed Stock Items Found --'
                              : '-- Select Feed Item --'}
                          </option>
                          {feedItems.map((fi) => (
                            <option key={fi._id} value={fi._id}>
                              {formatMasterOptionLabel(fi)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <label className="form-label required" htmlFor={`feed-godown-${idx}`}>
                          Godown
                        </label>
                        <select
                          id={`feed-godown-${idx}`}
                          className="form-select"
                          value={row.godown}
                          onChange={(e) => updateLineField(idx, 'godown', e.target.value)}
                          required
                        >
                          <option value="">
                            {godowns.length === 0
                              ? '-- No Active Godowns Found --'
                              : '-- Select Godown --'}
                          </option>
                          {godowns.map((g) => (
                            <option key={g._id} value={g._id}>
                              {formatMasterOptionLabel(g)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <label className="form-label required" htmlFor={`feed-qty-${idx}`}>
                          Quantity
                        </label>
                        <input
                          id={`feed-qty-${idx}`}
                          type="number"
                          min="0.001"
                          step="any"
                          className="form-input"
                          placeholder="0.00"
                          value={row.quantity}
                          onChange={(e) => updateLineField(idx, 'quantity', e.target.value)}
                          required
                        />
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <label className="form-label required" htmlFor={`feed-unit-${idx}`}>
                          Unit
                        </label>
                        <select
                          id={`feed-unit-${idx}`}
                          className="form-select"
                          value={row.unit}
                          onChange={(e) => updateLineField(idx, 'unit', e.target.value)}
                          required
                        >
                          {FEED_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <label className="form-label" htmlFor={`feed-shift-${idx}`}>
                          Feeding Shift
                        </label>
                        <select
                          id={`feed-shift-${idx}`}
                          className="form-select"
                          value={row.feedingShift}
                          onChange={(e) => updateLineField(idx, 'feedingShift', e.target.value)}
                        >
                          {FEEDING_SHIFTS.map((sh) => (
                            <option key={sh} value={sh}>
                              {sh}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div style={{ minWidth: 0 }}>
                        <label className="form-label" htmlFor={`feed-remarks-${idx}`}>
                          Remarks
                        </label>
                        <input
                          id={`feed-remarks-${idx}`}
                          type="text"
                          className="form-input"
                          maxLength={1000}
                          placeholder="Optional feeding notes..."
                          value={row.remarks}
                          onChange={(e) => updateLineField(idx, 'remarks', e.target.value)}
                        />
                      </div>
                    </div>
                  </div>
                ))}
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

      {/* View Detail Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title={viewingRecord ? `Shed Daily Feed Detail — ${viewingRecord.feedEntryNumber}` : 'Feed Detail'}
        maxWidth="640px"
      >
        {loadingView ? (
          <div className="modal-body">
            <LoadingState message="Loading feed detail record..." />
          </div>
        ) : viewingRecord ? (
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
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Daily Log #</div>
                  <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>
                    {viewingRecord.dailyLog?.logNumber || '-'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Status</div>
                  <div style={{ fontWeight: 700 }}>
                    {STATUS_BADGE_MAP[viewingRecord.status]?.label || viewingRecord.status}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Date</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.logDateKey}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Feeding Shift</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.feedingShift || 'Full Day'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Shed</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.shed ? `${viewingRecord.shed.shedName} (${viewingRecord.shed.shedCode})` : '-'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Flock / Batch</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.flock ? `${viewingRecord.flock.flockName} (${viewingRecord.flock.flockCode})` : '-'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Feed Item</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.feedItem ? `${viewingRecord.feedItem.name} (${viewingRecord.feedItem.code})` : '-'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Godown</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.godown ? `${viewingRecord.godown.name} (${viewingRecord.godown.code})` : '-'}
                  </div>
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.85rem 1rem',
                  borderRadius: 8,
                  border: '1px solid var(--border-light, #e2e8f0)',
                  backgroundColor: 'var(--bg-card, #ffffff)',
                }}
              >
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Feed Quantity Recorded</span>
                <span style={{ fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main)' }}>
                  {formatQty(viewingRecord.quantity)} {viewingRecord.unit}
                </span>
              </div>

              {viewingRecord.remarks && (
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>Remarks</div>
                  <div style={{ marginTop: 2 }}>{viewingRecord.remarks}</div>
                </div>
              )}

              {viewingRecord.status === 'pending_approval' && (
                <div style={{ fontSize: '0.78rem', color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '0.5rem 0.75rem', borderRadius: 6 }}>
                  Submitted for approval by {viewingRecord.submittedBy?.name || 'Supervisor'}
                  {viewingRecord.submittedAt ? ` on ${new Date(viewingRecord.submittedAt).toLocaleString('en-IN')}` : ''}.
                </div>
              )}

              {viewingRecord.status === 'approved' && (
                <div style={{ fontSize: '0.78rem', color: '#047857', backgroundColor: '#ecfdf5', padding: '0.5rem 0.75rem', borderRadius: 6 }}>
                  Approved by {viewingRecord.approvedBy?.name || 'Supervisor'}
                  {viewingRecord.approvedAt ? ` on ${new Date(viewingRecord.approvedAt).toLocaleString('en-IN')}` : ''}.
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
        title="Delete Shed Daily Feed Detail"
        recordLabel={deleteTarget ? `${deleteTarget.feedEntryNumber} (${deleteTarget.logDateKey || ''})` : ''}
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
