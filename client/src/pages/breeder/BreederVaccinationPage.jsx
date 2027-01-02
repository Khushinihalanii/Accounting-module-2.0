import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Syringe,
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

const VACCINATION_STEPS = [
  { id: 'medicine', title: 'Flock & Medicine', subtitle: 'Batch and vaccine' },
  { id: 'schedule', title: 'Schedule', subtitle: 'Planned and given on' },
  { id: 'dose', title: 'Dosage & Notes', subtitle: 'Quantity and remarks' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const SCHEDULED_AGE_UNITS = ['Days', 'Weeks'];

const DEFAULT_UNITS = [
  'Doses',
  'mL',
  'Liters',
  'Drops',
  'Grams',
  'Kg',
  'Vials',
  'Tablets',
  'Sachets',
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

function buildEmptyForm(defaultUnit = 'Doses') {
  return {
    flock: '',
    medicineItem: '',
    stockBatchLotId: '',
    scheduledAge: '',
    scheduledAgeUnit: 'Days',
    scheduledDate: '',
    administeredDate: getTodayDateKey(),
    doseQuantity: '',
    unit: defaultUnit || 'Doses',
    remarks: '',
  };
}

function formatQty(val) {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN', { maximumFractionDigits: 4 });
}

export default function BreederVaccinationPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const branchId = selectedBranch?._id || '';

  const canCreate = hasPermission('breeder_vaccination.create');
  const canUpdate = hasPermission('breeder_vaccination.update');
  const canSubmit = canCreate || canUpdate;
  const canApprove = hasPermission('breeder_vaccination.approve');

  const [vaccinationLogs, setVaccinationLogs] = useState([]);
  const [stats, setStats] = useState({ total: 0, draft: 0, pendingApproval: 0, approved: 0 });
  const [flocks, setFlocks] = useState([]);
  const [medicineItems, setMedicineItems] = useState([]);
  const [approvedUnits, setApprovedUnits] = useState(DEFAULT_UNITS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [flockFilter, setFlockFilter] = useState('');
  const [medicineFilter, setMedicineFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(() => buildEmptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingRecord, setViewingRecord] = useState(null);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const activeFlocks = useMemo(
    () => flocks.filter((f) => String(f.status || '').toLowerCase() === 'active'),
    [flocks]
  );

  const selectedMedicineObj = useMemo(
    () => medicineItems.find((m) => String(m._id) === String(form.medicineItem)) || null,
    [medicineItems, form.medicineItem]
  );

  const unitOptionsForForm = useMemo(() => {
    if (selectedMedicineObj?.hasConfiguredUom && selectedMedicineObj?.uomSymbol) {
      return [selectedMedicineObj.uomSymbol];
    }
    return approvedUnits.length > 0 ? approvedUnits : DEFAULT_UNITS;
  }, [selectedMedicineObj, approvedUnits]);

  const loadPageData = useCallback(
    async ({ silent = false } = {}) => {
      if (!companyId || loadingBranches || hasNoAssignedBranches) {
        setLoading(false);
        return;
      }
      if (silent) setRefreshing(true);

      try {
        const [listRes, flockRes, unitRes, medMeta] = await Promise.all([
          breederOperationsApi.vaccinations.list(companyId, {
            branchId,
            search: search.trim(),
            date: dateFilter,
            flockId: flockFilter,
            medicineItemId: medicineFilter,
            status: statusFilter,
            page,
            limit: 20,
          }),
          breederOperationsApi.vaccinations.listFlockOptions(companyId, { branchId }),
          breederOperationsApi.vaccinations.listUnitOptions(companyId),
          breederMastersAdapter.listMedicineItemsWithMeta(companyId),
        ]);

        const listPayload = listRes?.vaccinationLogs ? listRes : listRes?.data || {};
        setVaccinationLogs(Array.isArray(listPayload.vaccinationLogs) ? listPayload.vaccinationLogs : []);
        setStats(listPayload.stats || { total: 0, draft: 0, pendingApproval: 0, approved: 0 });
        setPagination(listPayload.pagination || { page: 1, limit: 20, total: 0, pages: 1 });

        const flockPayload = flockRes?.flocks ? flockRes : flockRes?.data || {};
        setFlocks(Array.isArray(flockPayload.flocks) ? flockPayload.flocks : []);

        const unitPayload = unitRes?.units ? unitRes : unitRes?.data || {};
        if (Array.isArray(unitPayload.units) && unitPayload.units.length > 0) {
          setApprovedUnits(unitPayload.units);
        }

        setMedicineItems(Array.isArray(medMeta.items) ? medMeta.items : []);
      } catch (err) {
        notify.error(err?.message || 'Failed to load vaccination / medicine logs.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [companyId, branchId, loadingBranches, hasNoAssignedBranches, search, dateFilter, flockFilter, medicineFilter, statusFilter, page, notify]
  );

  useEffect(() => {
    let cancelled = false;
    async function fetchInitial() {
      if (loadingBranches) return;
      if (!companyId || hasNoAssignedBranches) {
        if (!cancelled) {
          setVaccinationLogs([]);
          setLoading(false);
        }
        return;
      }
      try {
        const [listRes, flockRes, unitRes, medMeta] = await Promise.all([
          breederOperationsApi.vaccinations.list(companyId, {
            branchId,
            search: search.trim(),
            date: dateFilter,
            flockId: flockFilter,
            medicineItemId: medicineFilter,
            status: statusFilter,
            page,
            limit: 20,
          }),
          breederOperationsApi.vaccinations.listFlockOptions(companyId, { branchId }),
          breederOperationsApi.vaccinations.listUnitOptions(companyId),
          breederMastersAdapter.listMedicineItemsWithMeta(companyId),
        ]);
        if (cancelled) return;

        const listPayload = listRes?.vaccinationLogs ? listRes : listRes?.data || {};
        setVaccinationLogs(Array.isArray(listPayload.vaccinationLogs) ? listPayload.vaccinationLogs : []);
        setStats(listPayload.stats || { total: 0, draft: 0, pendingApproval: 0, approved: 0 });
        setPagination(listPayload.pagination || { page: 1, limit: 20, total: 0, pages: 1 });

        const flockPayload = flockRes?.flocks ? flockRes : flockRes?.data || {};
        setFlocks(Array.isArray(flockPayload.flocks) ? flockPayload.flocks : []);

        const unitPayload = unitRes?.units ? unitRes : unitRes?.data || {};
        if (Array.isArray(unitPayload.units) && unitPayload.units.length > 0) {
          setApprovedUnits(unitPayload.units);
        }

        setMedicineItems(Array.isArray(medMeta.items) ? medMeta.items : []);
      } catch (err) {
        if (!cancelled) notify.error(err?.message || 'Failed to load vaccination / medicine logs.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInitial();
    return () => {
      cancelled = true;
    };
  }, [companyId, branchId, loadingBranches, hasNoAssignedBranches, search, dateFilter, flockFilter, medicineFilter, statusFilter, page, notify]);

  const openCreateModal = () => {
    setEditing(null);
    setFormError('');
    const defaultFlock = activeFlocks[0]?._id || '';
    const defaultMed = medicineItems[0] || null;
    const defaultUnit = defaultMed?.uomSymbol || approvedUnits[0] || 'Doses';
    setForm({
      ...buildEmptyForm(defaultUnit),
      flock: defaultFlock,
      medicineItem: defaultMed?._id || '',
    });
    setModalOpen(true);
  };

  const openEditModal = (rec) => {
    setEditing(rec);
    setFormError('');
    setForm({
      flock: rec.flock?._id || rec.flock || '',
      medicineItem: rec.medicineItem?._id || rec.medicineItem || '',
      stockBatchLotId: rec.stockBatchLotId || '',
      scheduledAge: rec.scheduledAge !== null && rec.scheduledAge !== undefined ? String(rec.scheduledAge) : '',
      scheduledAgeUnit: rec.scheduledAgeUnit || 'Days',
      scheduledDate: rec.scheduledDateKey || '',
      administeredDate: rec.administeredDateKey || getTodayDateKey(),
      doseQuantity: rec.doseQuantity !== null && rec.doseQuantity !== undefined ? String(rec.doseQuantity) : '',
      unit: rec.unit || 'Doses',
      remarks: rec.remarks || '',
    });
    setModalOpen(true);
  };

  const openViewModal = (rec) => {
    setViewingRecord(rec);
    setViewModalOpen(true);
  };

  const updateField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'medicineItem') {
        const med = medicineItems.find((m) => String(m._id) === String(value));
        if (med?.uomSymbol) {
          next.unit = med.uomSymbol;
        }
      }
      return next;
    });
  };

  const medicineError = () => {
    const medObj = medicineItems.find((m) => String(m._id) === String(form.medicineItem));
    if (medObj?.isTempOption) {
      return 'Cannot save record using a temporary Medicine option. Please select a valid Stock Item master.';
    }
    return '';
  };

  const collectErrors = () => ({
    'vacc-medicine-select': medicineError(),
    'vacc-administered-date':
      form.scheduledDate && form.administeredDate && form.administeredDate < form.scheduledDate
        ? 'Administered date cannot be earlier than scheduled date.'
        : '',
  });

  const handleSave = async (e, nextAction = 'draft') => {
    if (e) e.preventDefault();
    setFormError('');

    if (!form.flock) {
      setFormError('Please select a Flock / Batch.');
      return;
    }
    if (!form.medicineItem) {
      setFormError('Please select a Medicine / Vaccine Item.');
      return;
    }

    if (medicineError()) {
      setFormError(medicineError());
      return;
    }

    if (!form.administeredDate) {
      setFormError('Administered date is required.');
      return;
    }
    if (form.scheduledDate && form.administeredDate < form.scheduledDate) {
      setFormError('Administered date cannot be earlier than scheduled date.');
      return;
    }

    const doseQty = Number(form.doseQuantity);
    if (!Number.isFinite(doseQty) || doseQty <= 0) {
      setFormError('Dose quantity must be greater than zero.');
      return;
    }

    if (form.scheduledAge !== '') {
      const ageNum = Number(form.scheduledAge);
      if (!Number.isFinite(ageNum) || ageNum < 0 || !Number.isInteger(ageNum)) {
        setFormError('Scheduled age must be a non-negative whole number.');
        return;
      }
    }

    const payload = {
      flock: form.flock,
      medicineItem: form.medicineItem,
      stockBatchLotId: form.stockBatchLotId.trim() || null,
      scheduledAge: form.scheduledAge === '' ? null : Number.parseInt(form.scheduledAge, 10),
      scheduledAgeUnit: form.scheduledAgeUnit,
      scheduledDate: form.scheduledDate || null,
      administeredDate: form.administeredDate,
      doseQuantity: doseQty,
      unit: form.unit,
      remarks: form.remarks.trim(),
    };

    setSaving(true);
    try {
      let savedDoc;
      if (editing) {
        const res = await breederOperationsApi.vaccinations.update(companyId, editing._id, payload);
        savedDoc = res?._id ? res : res?.data;
      } else {
        const res = await breederOperationsApi.vaccinations.create(companyId, payload);
        savedDoc = res?._id ? res : res?.data;
      }

      if (nextAction === 'submit' && savedDoc?._id) {
        await breederOperationsApi.vaccinations.submit(companyId, savedDoc._id);
        notify.success(`Vaccination log ${savedDoc.vaccLogId} submitted for approval.`);
      } else if (nextAction === 'approve' && savedDoc?._id) {
        await breederOperationsApi.vaccinations.approve(companyId, savedDoc._id);
        notify.success(`Vaccination log ${savedDoc.vaccLogId} approved successfully.`);
      } else {
        notify.success(
          editing
            ? `Vaccination log ${savedDoc?.vaccLogId || ''} draft updated.`
            : `Vaccination log ${savedDoc?.vaccLogId || ''} draft saved.`
        );
      }

      setModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      setFormError(err?.message || 'Unable to save vaccination / medicine log.');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitRow = async (rec) => {
    try {
      await breederOperationsApi.vaccinations.submit(companyId, rec._id);
      notify.success(`Vaccination log ${rec.vaccLogId} submitted for approval.`);
      setViewModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to submit vaccination log.');
    }
  };

  const handleApproveRow = async (rec) => {
    try {
      await breederOperationsApi.vaccinations.approve(companyId, rec._id);
      notify.success(`Vaccination log ${rec.vaccLogId} approved.`);
      setViewModalOpen(false);
      await loadPageData({ silent: true });
    } catch (err) {
      notify.error(err?.message || 'Failed to approve vaccination log.');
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
      await breederOperationsApi.vaccinations.remove(companyId, deleteTarget._id);
      const deletedCode = deleteTarget.vaccLogId;
      setDeleteTarget(null);
      notify.success(`Vaccination log ${deletedCode} deleted successfully.`);
      if (vaccinationLogs.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadPageData({ silent: true });
      }
    } catch (err) {
      setDeleteError(err?.message || 'Failed to delete vaccination log.');
    } finally {
      setDeleting(false);
    }
  };

  const hasActiveFilters = Boolean(search || dateFilter || flockFilter || medicineFilter || statusFilter);

  const resetFilters = () => {
    setSearch('');
    setDateFilter('');
    setFlockFilter('');
    setMedicineFilter('');
    setStatusFilter('');
    setPage(1);
  };

  if (!companyId) {
    return (
      <div className="page-container">
        <EmptyState
          icon={Syringe}
          title="No Company Selected"
          description="Select an active company in the header to manage Vaccination / Medicine Log records."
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
                backgroundColor: '#e0f2fe',
                color: '#0369a1',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Syringe size={20} aria-hidden="true" />
            </span>
            <span>Vaccination / Medicine Log</span>
          </h1>
          <p className="page-subtitle" style={{ marginTop: '0.3rem', marginBottom: 0 }}>
            Record flock vaccination and medicine administrations with scheduled age, administration dates, and dosage details.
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
              <span>Add Vaccination / Medicine</span>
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
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 600 }}>TOTAL LOGS</div>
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
            aria-label="Search vaccination logs"
            placeholder="Search ID (VAC-), lot or notes..."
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
          aria-label="Filter by Administered Date"
          value={dateFilter}
          onChange={(e) => {
            setPage(1);
            setDateFilter(e.target.value);
          }}
          style={{ height: 36 }}
        />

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
              {f.flockName || f.flockCode} ({f.flockCode})
            </option>
          ))}
        </select>

        <select
          className="form-select"
          aria-label="Filter by Medicine Item"
          value={medicineFilter}
          onChange={(e) => {
            setPage(1);
            setMedicineFilter(e.target.value);
          }}
          style={{ height: 36 }}
        >
          <option value="">All Medicines</option>
          {medicineItems
            .filter((m) => !m.isTempOption)
            .map((m) => (
              <option key={m._id} value={m._id}>
                {formatMasterOptionLabel(m)}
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
          <LoadingState message="Loading Vaccination / Medicine Log records..." />
        ) : vaccinationLogs.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState
              icon={Syringe}
              title={hasActiveFilters ? 'No Matching Vaccination Logs' : 'No Vaccination / Medicine Logs Yet'}
              description={
                hasActiveFilters
                  ? 'Try adjusting or resetting your search filters to view vaccination records.'
                  : 'Record flock vaccinations and medicine administrations with scheduled dates, actual administration dates, and dosage details.'
              }
              action={
                hasActiveFilters ? (
                  <button type="button" className="btn btn-secondary" onClick={resetFilters}>
                    Reset Filters
                  </button>
                ) : canCreate ? (
                  <button type="button" className="btn btn-primary" onClick={openCreateModal}>
                    <Plus size={15} style={{ marginRight: 6 }} />
                    Add Vaccination / Medicine
                  </button>
                ) : null
              }
            />
          </div>
        ) : (
          <>
            <div className="table-container" style={{ overflowX: 'auto' }}>
              <table className="data-table" style={{ minWidth: 1060 }}>
                <thead>
                  <tr>
                    <th style={{ minWidth: 110 }}>Vacc Log ID</th>
                    <th style={{ minWidth: 180 }}>Flock / Batch</th>
                    <th style={{ minWidth: 200 }}>Medicine / Vaccine</th>
                    <th style={{ minWidth: 135 }}>Scheduled</th>
                    <th style={{ minWidth: 120 }}>Administered</th>
                    <th style={{ minWidth: 115, textAlign: 'right' }}>Dose</th>
                    <th style={{ minWidth: 120 }}>Batch / Lot</th>
                    <th style={{ minWidth: 135 }}>Status</th>
                    <th style={{ minWidth: 165, textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {vaccinationLogs.map((rec) => {
                    const badge = STATUS_BADGE_MAP[rec.status] || STATUS_BADGE_MAP.draft;
                    const isDraft = rec.status === 'draft';
                    const isPending = rec.status === 'pending_approval';
                    return (
                      <tr key={rec._id}>
                        <td style={{ fontWeight: 700, fontFamily: 'monospace' }}>{rec.vaccLogId}</td>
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
                          <div style={{ fontWeight: 600, fontSize: '0.86rem', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                            <span>{rec.medicineItem?.name || '-'}</span>
                            {(rec.isTestRecord || rec.medicineItem?.isTestMaster) && (
                              <span
                                style={{
                                  fontSize: '0.66rem',
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  backgroundColor: '#fffbeb',
                                  color: '#b45309',
                                  border: '1px solid #fde68a',
                                }}
                              >
                                TEST
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {rec.medicineItem?.code || ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontSize: '0.84rem' }}>{rec.scheduledDateKey || '—'}</div>
                          {rec.scheduledAge !== null && rec.scheduledAge !== undefined && (
                            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                              Age: {rec.scheduledAge} {rec.scheduledAgeUnit || 'Days'}
                            </div>
                          )}
                        </td>
                        <td style={{ fontWeight: 600 }}>{rec.administeredDateKey}</td>
                        <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                          {formatQty(rec.doseQuantity)} {rec.unit}
                        </td>
                        <td style={{ fontSize: '0.82rem', color: rec.stockBatchLotId ? 'var(--text-main)' : 'var(--text-muted)' }}>
                          {rec.stockBatchLotId || '—'}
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
                            aria-label={`View ${rec.vaccLogId}`}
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
                              aria-label={`Edit ${rec.vaccLogId}`}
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
                              aria-label={`Submit ${rec.vaccLogId} for approval`}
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
                              aria-label={`Approve ${rec.vaccLogId}`}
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
                              title="Delete Vaccination Log"
                              aria-label={`Delete ${rec.vaccLogId}`}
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
            ? `Edit Vaccination / Medicine Log — ${editing.vaccLogId}`
            : 'Add Vaccination / Medicine Log'
        }
        maxWidth="780px"
      >
        <StepperForm steps={VACCINATION_STEPS} getErrors={collectErrors} onSubmit={(e) => handleSave(e, 'draft')}>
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

            {medicineItems.length === 0 && (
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
                No active Medicine / Vaccine Stock Items were found in Inventory Masters for this company. Create a Medicine Stock Item in Inventory Masters before saving.
              </div>
            )}

            <FormStep id="medicine">
            {/* A. Flock & Medicine Selection */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="vacc-section-master">
              <div id="vacc-section-master" style={FORM_SECTION_TITLE_STYLE}>
                A. Flock &amp; Medicine Item
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div>
                  <label className="form-label required" htmlFor="vacc-flock-select">
                    Flock / Batch
                  </label>
                  <select
                    id="vacc-flock-select"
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
                        {f.flockName || f.flockCode} ({f.flockCode})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label required" htmlFor="vacc-medicine-select">
                    Medicine / Vaccine Item
                  </label>
                  <select
                    id="vacc-medicine-select"
                    className="form-select"
                    value={form.medicineItem}
                    onChange={(e) => updateField('medicineItem', e.target.value)}
                    required
                  >
                    <option value="">
                      {medicineItems.length === 0
                        ? '-- No Active Medicine Stock Items Found --'
                        : '-- Select Medicine / Vaccine --'}
                    </option>
                    {medicineItems.map((m) => (
                      <option key={m._id} value={m._id}>
                        {formatMasterOptionLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label" htmlFor="vacc-lot-input">
                    Stock Batch / Lot Ref (Optional)
                  </label>
                  <input
                    id="vacc-lot-input"
                    type="text"
                    maxLength={64}
                    className="form-input"
                    placeholder="Optional (Inventory FEFO pending)"
                    value={form.stockBatchLotId}
                    onChange={(e) => updateField('stockBatchLotId', e.target.value)}
                  />
                </div>
              </div>
            </section>
            </FormStep>

            <FormStep id="schedule">
            {/* B. Schedule & Administration Dates */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="vacc-section-schedule">
              <div id="vacc-section-schedule" style={FORM_SECTION_TITLE_STYLE}>
                B. Schedule &amp; Administration Dates
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div>
                  <label className="form-label" htmlFor="vacc-scheduled-age">
                    Scheduled Age (Optional)
                  </label>
                  <div style={{ display: 'flex', gap: '0.45rem' }}>
                    <input
                      id="vacc-scheduled-age"
                      type="number"
                      min="0"
                      step="1"
                      className="form-input"
                      placeholder="e.g. 14"
                      value={form.scheduledAge}
                      onChange={(e) => updateField('scheduledAge', e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <select
                      className="form-select"
                      aria-label="Scheduled Age Unit"
                      value={form.scheduledAgeUnit}
                      onChange={(e) => updateField('scheduledAgeUnit', e.target.value)}
                      style={{ width: 92 }}
                    >
                      {SCHEDULED_AGE_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="form-label" htmlFor="vacc-scheduled-date">
                    Scheduled Date (Optional)
                  </label>
                  <input
                    id="vacc-scheduled-date"
                    type="date"
                    className="form-input"
                    value={form.scheduledDate}
                    onChange={(e) => updateField('scheduledDate', e.target.value)}
                  />
                </div>

                <div>
                  <label className="form-label required" htmlFor="vacc-administered-date">
                    Administered Date
                  </label>
                  <input
                    id="vacc-administered-date"
                    type="date"
                    className="form-input"
                    value={form.administeredDate}
                    min={form.scheduledDate || undefined}
                    onChange={(e) => updateField('administeredDate', e.target.value)}
                    required
                  />
                </div>
              </div>
            </section>
            </FormStep>

            <FormStep id="dose">
            {/* C. Dosage & Notes */}
            <section style={FORM_SECTION_STYLE} aria-labelledby="vacc-section-dose">
              <div id="vacc-section-dose" style={FORM_SECTION_TITLE_STYLE}>
                C. Dosage &amp; Remarks
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                  gap: '0.85rem',
                }}
              >
                <div>
                  <label className="form-label required" htmlFor="vacc-dose-qty">
                    Dose Quantity
                  </label>
                  <input
                    id="vacc-dose-qty"
                    type="number"
                    min="0.0001"
                    step="any"
                    className="form-input"
                    placeholder="e.g. 1000"
                    value={form.doseQuantity}
                    onChange={(e) => updateField('doseQuantity', e.target.value)}
                    required
                  />
                </div>

                <div>
                  <label className="form-label required" htmlFor="vacc-dose-unit">
                    Dose Unit
                  </label>
                  <select
                    id="vacc-dose-unit"
                    className="form-select"
                    value={form.unit}
                    onChange={(e) => updateField('unit', e.target.value)}
                    disabled={Boolean(selectedMedicineObj?.hasConfiguredUom)}
                    required
                  >
                    {unitOptionsForForm.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="form-label" htmlFor="vacc-remarks-input">
                  Remarks
                </label>
                <textarea
                  id="vacc-remarks-input"
                  rows={2}
                  maxLength={1000}
                  className="form-input"
                  placeholder="Optional administration method, route (drinking water / eye drop), or observations..."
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
        title={viewingRecord ? `Vaccination / Medicine Log — ${viewingRecord.vaccLogId}` : 'Vaccination Log'}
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
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Vacc Log ID</div>
                  <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{viewingRecord.vaccLogId}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Status</div>
                  <div style={{ fontWeight: 700 }}>
                    {(STATUS_BADGE_MAP[viewingRecord.status] || STATUS_BADGE_MAP.draft).label}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Flock / Batch</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.flock?.flockName || '-'} ({viewingRecord.flock?.flockCode || '-'})
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Medicine / Vaccine</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.medicineItem?.name || '-'} ({viewingRecord.medicineItem?.code || '-'})
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Scheduled Age</div>
                  <div style={{ fontWeight: 600 }}>
                    {viewingRecord.scheduledAge !== null && viewingRecord.scheduledAge !== undefined
                      ? `${viewingRecord.scheduledAge} ${viewingRecord.scheduledAgeUnit || 'Days'}`
                      : '—'}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Scheduled Date</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.scheduledDateKey || '—'}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Administered Date</div>
                  <div style={{ fontWeight: 700 }}>{viewingRecord.administeredDateKey}</div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Dose Quantity</div>
                  <div style={{ fontWeight: 700 }}>
                    {formatQty(viewingRecord.doseQuantity)} {viewingRecord.unit}
                  </div>
                </div>
                <div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '0.74rem' }}>Stock Batch / Lot Ref</div>
                  <div style={{ fontWeight: 600 }}>{viewingRecord.stockBatchLotId || 'Pending Integration'}</div>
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
        title="Delete Vaccination / Medicine Log"
        recordLabel={deleteTarget ? `${deleteTarget.vaccLogId} (${deleteTarget.scheduledDateKey || ''})` : ''}
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
