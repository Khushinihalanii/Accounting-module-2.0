import React, { useState, useEffect, useCallback } from 'react';
import {
  Bird,
  Plus,
  Search,
  Eye,
  Edit2,
  Repeat,
  CheckCircle2,
  Trash2,
  Save,
  Info,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import BreederDeleteModal from '../../components/breeder/BreederDeleteModal.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const FLOCK_STEPS = [
  { id: 'batch', title: 'Batch & Shed', subtitle: 'Shed and breed' },
  { id: 'birds', title: 'Housing & Birds', subtitle: 'Date, stage, counts' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const BIRD_STAGES = ['Brooding', 'Growing', 'Layering'];
const LIFECYCLE_PHASES = BIRD_STAGES;

const STATUS_BADGE_MAP = {
  Active: { bg: '#dcfce7', color: '#166534' },
  Closed: { bg: '#e2e8f0', color: '#334155' },
  Inactive: { bg: '#fef3c7', color: '#92400e' },
};

const PHASE_BADGE_MAP = {
  Brooding: { bg: '#e0f2fe', color: '#0369a1' },
  Growing: { bg: '#fef3c7', color: '#92400e' },
  Layering: { bg: '#dcfce7', color: '#166534' },
  Laying: { bg: '#dcfce7', color: '#166534' },
  Closed: { bg: '#e2e8f0', color: '#475569' },
};

const EMPTY_FORM = {
  flock_batch_id: '',
  shed_id: '',
  breed_master_id: '',
  housing_date: '',
  opening_female_count: '',
  opening_male_count: '',
  lifecycle_phase: '',
  batch_status: 'Active',
};

function formatDateDisplay(val) {
  if (!val) return '-';
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '-';
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toDateInputValue(val) {
  if (!val) return '';
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(?:\.000)?Z$/i.test(trimmed)) return trimmed.slice(0, 10);
  }
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '';
  if (dt.getUTCHours() === 0 && dt.getUTCMinutes() === 0 && dt.getUTCSeconds() === 0) {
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

function computeClientAgePreview(housingDateStr) {
  const key = toDateInputValue(housingDateStr);
  if (!key) return null;
  const parts = key.split('-').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const startUtcMs = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const now = new Date();
  const todayUtcMs = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((todayUtcMs - startUtcMs) / 86400000);
  if (diffDays < 0) return 'Future Housing Date';
  const weeks = Math.floor(diffDays / 7);
  const days = diffDays % 7;
  return `${weeks} Week${weeks === 1 ? '' : 's'} ${days} Day${days === 1 ? '' : 's'} (Curve Week ${weeks + 1})`;
}

export default function BreederFlocksPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, loadingBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('breeder_flocks.create');
  const canUpdate = hasPermission('breeder_flocks.update');
  const canClose = hasPermission('breeder_flocks.approve');
  const canDelete = hasPermission('breeder_flocks.delete');

  const [flocks, setFlocks] = useState([]);
  const [breeds, setBreeds] = useState([]);
  const [activeBreeds, setActiveBreeds] = useState([]);
  const [sheds, setSheds] = useState([]);
  const [unitBranchId, setUnitBranchId] = useState(null);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [shedFilter, setShedFilter] = useState('');
  const [breedFilter, setBreedFilter] = useState('');
  const [phaseFilter, setPhaseFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingFlock, setViewingFlock] = useState(null);
  const [loadingView, setLoadingView] = useState(false);

  const [stageModalOpen, setStageModalOpen] = useState(false);
  const [stageTarget, setStageTarget] = useState(null);
  const [stageForm, setStageForm] = useState({ bird_stage: 'Growing', effectiveDate: '', remarks: '' });
  const [stageSaving, setStageSaving] = useState(false);
  const [stageError, setStageError] = useState('');

  const loadData = useCallback(async () => {
    if (!companyId || loadingBranches) return;
    setLoading(true);
    try {
      const [flockRes, breedRes, activeBreedRes, shedRes, lookupRes] = await Promise.all([
        breederApi.listFlocks(companyId, {
          paginated: true,
          page,
          limit: 10,
          branchId: activeBranchId || undefined,
          search: search || undefined,
          shed_id: shedFilter || undefined,
          breed_master_id: breedFilter || undefined,
          lifecycle_phase: phaseFilter || undefined,
          batch_status: statusFilter || undefined,
        }),
        breederApi.listBreeds(companyId).catch(() => []),
        breederApi.listBreeds(companyId, { status: 'active' }).catch(() => []),
        breederApi.listSheds(companyId, { branch_id: activeBranchId || undefined }).catch(() => []),
        breederApi.getLookups(companyId).catch(() => ({})),
      ]);

      const lookups = lookupRes?.data || lookupRes || {};
      setUnitBranchId(lookups.unitBranchId ? String(lookups.unitBranchId) : null);

      const breedList = Array.isArray(breedRes) ? breedRes : breedRes?.data || [];
      const activeBreedList = Array.isArray(activeBreedRes) ? activeBreedRes : activeBreedRes?.data || [];
      const shedList = Array.isArray(shedRes) ? shedRes : shedRes?.sheds || shedRes?.data || [];
      setBreeds(breedList);
      setActiveBreeds(activeBreedList.filter((b) => String(b.status || '').toLowerCase() === 'active'));
      setSheds(shedList);

      if (Array.isArray(flockRes)) {
        setFlocks(flockRes);
        setPagination({ page: 1, limit: 10, total: flockRes.length, pages: 1 });
      } else {
        setFlocks(flockRes?.flocks || []);
        setPagination(flockRes?.pagination || { page: 1, limit: 10, total: 0, pages: 1 });
      }
    } catch (err) {
      notify.error(err.message || 'Failed to load Breeder-Flock / Batch Master records.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, activeBranchId, page, search, shedFilter, breedFilter, phaseFilter, statusFilter, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Eligible sheds for new flock: exclude inactive sheds and match active branch (or configured unit branch)
  const targetShedBranchId = activeBranchId || unitBranchId;
  const eligibleCreateSheds = sheds.filter((s) => {
    if (String(s.status || '').toLowerCase() === 'inactive') return false;
    if (targetShedBranchId) {
      const sb = s.branch_id || s.branch?._id || s.branch;
      return sb && String(sb) === String(targetShedBranchId);
    }
    return true;
  });

  const openCreateModal = async () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await breederApi.getNextFlockCode(companyId);
      setForm((prev) => ({
        ...prev,
        flock_batch_id: res?.code || res?.nextCode || res?.data?.code || '',
      }));
    } catch {
      // ignore preview error
    } finally {
      setLoadingCode(false);
    }
  };

  const openEditModal = (flock) => {
    setEditing(flock);
    setFormError('');
    const resolvedStage = flock.bird_stage || flock.birdStage || (flock.lifecycle_phase === 'Laying' ? 'Layering' : flock.lifecycle_phase);
    setForm({
      flock_batch_id: flock.flock_batch_id || flock.flockCode || '',
      shed_id: flock.shed_id || flock.shed?._id || flock.currentSheds?.[0]?.shed?._id || '',
      breed_master_id: flock.breed_master_id || flock.breed?._id || flock.breed || '',
      housing_date: toDateInputValue(flock.housing_date || flock.placementDate),
      opening_female_count: String(flock.opening_female_count ?? flock.openingFemaleCount ?? ''),
      opening_male_count: String(flock.opening_male_count ?? flock.openingMaleCount ?? ''),
      lifecycle_phase: BIRD_STAGES.includes(resolvedStage) ? resolvedStage : 'Brooding',
      batch_status: flock.batch_status || 'Active',
    });
    setModalOpen(true);
  };

  const openStageModal = (flock) => {
    const currentStage = flock.bird_stage || flock.birdStage || 'Brooding';
    const nextDefault =
      currentStage === 'Brooding' ? 'Growing' : currentStage === 'Growing' ? 'Layering' : 'Layering';
    setStageTarget(flock);
    setStageError('');
    setStageForm({
      bird_stage: nextDefault,
      effectiveDate: toDateInputValue(new Date()),
      remarks: '',
    });
    setStageModalOpen(true);
  };

  const handleStageTransition = async (e) => {
    e.preventDefault();
    if (!companyId || !stageTarget?._id) return;
    setStageError('');
    if (!BIRD_STAGES.includes(stageForm.bird_stage)) {
      setStageError('Please select a valid bird stage (Brooding, Growing, or Layering).');
      return;
    }
    if (!stageForm.effectiveDate) {
      setStageError('Effective date is required.');
      return;
    }
    setStageSaving(true);
    try {
      await breederApi.transitionFlockStage(companyId, stageTarget._id, {
        bird_stage: stageForm.bird_stage,
        effectiveDate: stageForm.effectiveDate,
        remarks: stageForm.remarks.trim(),
      });
      notify.success(
        `Flock ${stageTarget.flock_batch_id || stageTarget.flockCode} transitioned to ${stageForm.bird_stage}.`
      );
      setStageModalOpen(false);
      await loadData();
    } catch (err) {
      setStageError(err?.message || 'Failed to transition bird stage.');
    } finally {
      setStageSaving(false);
    }
  };

  const openViewModal = async (flock) => {
    if (!companyId) return;
    setViewingFlock(flock);
    setViewModalOpen(true);
    setLoadingView(true);
    try {
      const res = await breederApi.getFlock(companyId, flock._id);
      setViewingFlock(res?.data || res);
    } catch (err) {
      notify.error(err.message || 'Failed to load flock details.');
    } finally {
      setLoadingView(false);
    }
  };

  const shedCapacityError = () => {
    const femCount = Number(form.opening_female_count);
    const maleCount = Number(form.opening_male_count);
    const chosenShed = sheds.find((s) => String(s._id) === String(form.shed_id));
    if (chosenShed && chosenShed.capacityBirds) {
      const maxCap = Number(chosenShed.max_bird_capacity ?? chosenShed.capacityBirds ?? 0);
      const currentOccupied = Number(chosenShed.occupied_birds ?? chosenShed.occupiedBirds ?? 0);
      const editingBirds = editing?._id
        ? Number(editing.liveFemaleCount ?? editing.openingFemaleCount ?? 0) +
          Number(editing.liveMaleCount ?? editing.openingMaleCount ?? 0)
        : 0;
      const effectiveAvailable = editing?._id
        ? Math.max(0, maxCap - Math.max(0, currentOccupied - editingBirds))
        : Number(chosenShed.available_capacity ?? chosenShed.availableCapacity ?? Math.max(0, maxCap - currentOccupied));

      if (femCount + maleCount > effectiveAvailable) {
        return `Allocated birds (${femCount + maleCount}) exceed available capacity (${effectiveAvailable.toLocaleString('en-IN')}) of Shed ${chosenShed.shedCode || chosenShed.shedName} (Max: ${maxCap.toLocaleString('en-IN')}).`;
      }
    }
    return '';
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) return;
    setFormError('');

    if (!form.shed_id) {
      setFormError('Please select a valid active Shed from Breeder-Shed Master.');
      return;
    }
    if (!form.breed_master_id) {
      setFormError('Please select a Breed from Breed Master.');
      return;
    }
    if (!form.housing_date) {
      setFormError('Housing Date is required.');
      return;
    }
    if (form.opening_female_count === '' || form.opening_male_count === '') {
      setFormError('Opening Female Count and Opening Male Count are required.');
      return;
    }

    const femCount = Number(form.opening_female_count);
    const maleCount = Number(form.opening_male_count);
    if (!Number.isInteger(femCount) || femCount < 0) {
      setFormError('Opening Female Count must be a non-negative whole number.');
      return;
    }
    if (!Number.isInteger(maleCount) || maleCount < 0) {
      setFormError('Opening Male Count must be a non-negative whole number.');
      return;
    }
    if (!LIFECYCLE_PHASES.includes(form.lifecycle_phase)) {
      setFormError('Please select a valid Bird Stage (Brooding, Growing, or Layering).');
      return;
    }

    const capacityError = shedCapacityError();
    if (capacityError) {
      setFormError(capacityError);
      return;
    }

    setSaving(true);
    try {
      if (editing?._id) {
        const updatePayload = {
          housing_date: form.housing_date,
          opening_female_count: femCount,
          opening_male_count: maleCount,
          bird_stage: form.lifecycle_phase,
        };
        await breederApi.updateFlock(companyId, editing._id, updatePayload);
        notify.success('Breeder-Flock / Batch Master record updated successfully.');
      } else {
        const createPayload = {
          flock_batch_id: form.flock_batch_id,
          shed_id: form.shed_id,
          breed_master_id: form.breed_master_id,
          housing_date: form.housing_date,
          opening_female_count: femCount,
          opening_male_count: maleCount,
          bird_stage: form.lifecycle_phase,
          batch_status: form.batch_status || 'Active',
        };
        await breederApi.createFlock(companyId, createPayload);
        notify.success('Breeder-Flock / Batch Master record created successfully.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || 'Failed to save Breeder-Flock / Batch Master record.');
    } finally {
      setSaving(false);
    }
  };

  const handleCloseFlock = async (flock) => {
    if (!companyId) return;
    const code = flock.flock_batch_id || flock.flockCode;
    if (
      !window.confirm(
        `Safely close flock batch "${code}"? All historical operational, feed, egg grading, and Cost Centre accounting records will be preserved, and closed flocks will be excluded from new transactions.`
      )
    ) {
      return;
    }
    try {
      await breederApi.closeFlock(companyId, flock._id, {});
      notify.success(`Flock batch ${code} safely closed.`);
      await loadData();
    } catch (err) {
      notify.error(err.message || 'Failed to close flock batch.');
    }
  };

  const openDeleteModal = (flock) => {
    setDeleteError('');
    setDeleteTarget(flock);
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await breederApi.deleteFlock(companyId, deleteTarget._id);
      setDeleteTarget(null);
      notify.success('Flock / Batch deleted successfully.');
      if (flocks.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadData();
      }
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete flock batch.');
    } finally {
      setDeleting(false);
    }
  };

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const selectedShedForModal = sheds.find((s) => String(s._id) === String(form.shed_id));
  const selectedBreedForModal = breeds.find((b) => String(b._id) === String(form.breed_master_id));
  const modalAgePreview = computeClientAgePreview(form.housing_date);

  if (!companyId) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
        Select a company first to access Breeder-Flock / Batch Master.
      </div>
    );
  }

  return (
    <div className="breeder-page">
      <div className="breeder-page-header">
        <div>
          <h1 className="breeder-page-title">
            <Bird size={22} style={{ color: '#059669', flexShrink: 0 }} aria-hidden="true" />
            <span>Breeder-Flock / Batch Master</span>
          </h1>
          <p className="breeder-page-subtitle">
            Maintain parent bird flocks housed in Breeder-Shed Master and linked to ERP Cost Centre under{' '}
            {selectedCompany.name}.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary breeder-modal-btn"
            onClick={openCreateModal}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Add Flock / Batch</span>
          </button>
        )}
      </div>

      {/* Policy & Convention Notice */}
      <div className="breeder-notice-banner">
        <Info size={16} style={{ color: '#2563eb', flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
        <span>
          Dynamic flock age is calculated from <strong>Housing Date</strong>, and each flock is linked 1:1 with an ERP{' '}
          <strong>Cost Centre</strong> and <strong>Operational Batch</strong> for downstream costing. Shed transfer and
          automated lifecycle transitions remain locked pending business team confirmation.
        </span>
      </div>

      {/* Search & Filters */}
      <div className="breeder-filter-bar">
        <div className="breeder-search-wrap">
          <Search
            size={15}
            style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            aria-hidden="true"
          />
          <input
            type="text"
            className="form-input"
            placeholder="Search Flock Batch ID, Shed, or Breed..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
        </div>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Shed"
          value={shedFilter}
          onChange={(e) => {
            setPage(1);
            setShedFilter(e.target.value);
          }}
          style={{ width: 175 }}
        >
          <option value="">All Sheds</option>
          {sheds.map((s) => (
            <option key={s._id} value={s._id}>
              {s.shedName} ({s.shedCode})
            </option>
          ))}
        </select>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Breed"
          value={breedFilter}
          onChange={(e) => {
            setPage(1);
            setBreedFilter(e.target.value);
          }}
          style={{ width: 175 }}
        >
          <option value="">All Breeds</option>
          {breeds.map((b) => (
            <option key={b._id} value={b._id}>
              {b.breedName} ({b.breedCode})
            </option>
          ))}
        </select>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Lifecycle Phase"
          value={phaseFilter}
          onChange={(e) => {
            setPage(1);
            setPhaseFilter(e.target.value);
          }}
          style={{ width: 155 }}
        >
          <option value="">All Phases</option>
          {LIFECYCLE_PHASES.map((phase) => (
            <option key={phase} value={phase}>
              {phase}
            </option>
          ))}
        </select>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Batch Status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          style={{ width: 145 }}
        >
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Closed">Closed</option>
        </select>
      </div>

      {/* Flock / Batch Table */}
      <div className="breeder-table-card">
        <div className="breeder-table-scroll">
          <table className="data-table breeder-data-table">
            <thead>
              <tr>
                <th>Flock Batch ID</th>
                <th>Shed Name / Code</th>
                <th>Breed Name</th>
                <th>Housing Date</th>
                <th style={{ textAlign: 'right' }}>Opening Female</th>
                <th style={{ textAlign: 'right' }}>Opening Male</th>
                <th>Lifecycle Phase</th>
                <th>Batch Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    Loading Breeder-Flock / Batch Master records...
                  </td>
                </tr>
              ) : flocks.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '2.25rem', color: '#64748b' }}>
                    No Breeder-Flock / Batch Master records found.
                  </td>
                </tr>
              ) : (
                flocks.map((f) => {
                  const batchId = f.flock_batch_id || f.flockCode;
                  const shedObj = f.shed || f.currentSheds?.[0]?.shed;
                  const batchStatus = f.batch_status || (f.status === 'closed' ? 'Closed' : 'Active');
                  const statusBadge = STATUS_BADGE_MAP[batchStatus] || STATUS_BADGE_MAP.Active;
                  const phaseLabel =
                    f.bird_stage || f.birdStage || (f.lifecycle_phase === 'Laying' ? 'Layering' : f.lifecycle_phase) || 'Brooding';
                  const phaseBadge = PHASE_BADGE_MAP[phaseLabel] || PHASE_BADGE_MAP.Brooding;
                  const isClosed = batchStatus === 'Closed';

                  return (
                    <tr key={f._id}>
                      <td>
                        <span
                          style={{
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            backgroundColor: '#ecfdf5',
                            color: '#065f46',
                            padding: '2px 8px',
                            borderRadius: 4,
                            fontSize: '0.8rem',
                          }}
                        >
                          {batchId}
                        </span>
                      </td>
                      <td>
                        {shedObj ? (
                          <div>
                            <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.86rem' }}>
                              {shedObj.shedName}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b', fontFamily: 'monospace' }}>
                              {shedObj.shedCode}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>-</span>
                        )}
                      </td>
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>
                        {f.breed?.breedName || '-'}
                        {f.breed?.breedCode ? (
                          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 400 }}>
                            {f.breed.breedCode}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <div style={{ fontSize: '0.85rem', color: '#0f172a' }}>
                          {formatDateDisplay(f.housing_date || f.placementDate)}
                        </div>
                        {f.age?.label && (
                          <div style={{ fontSize: '0.74rem', color: '#0369a1', fontWeight: 600 }}>
                            Age: {f.age.label}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                        {Number(f.opening_female_count ?? f.openingFemaleCount ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                        {Number(f.opening_male_count ?? f.openingMaleCount ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: 999,
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: phaseBadge.bg,
                            color: phaseBadge.color,
                          }}
                        >
                          {phaseLabel}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: 999,
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: statusBadge.bg,
                            color: statusBadge.color,
                          }}
                        >
                          {batchStatus}
                        </span>
                      </td>
                      <td className="breeder-actions-cell">
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary breeder-action-btn"
                          title="View Flock / Batch"
                          aria-label={`View ${batchId}`}
                          onClick={() => openViewModal(f)}
                        >
                          <Eye size={14} aria-hidden="true" />
                        </button>
                        {canUpdate && !isClosed && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Edit Flock / Batch"
                            aria-label={`Edit ${batchId}`}
                            onClick={() => openEditModal(f)}
                          >
                            <Edit2 size={14} aria-hidden="true" />
                          </button>
                        )}
                        {canUpdate && !isClosed && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Transition Bird Stage"
                            aria-label={`Transition stage for ${batchId}`}
                            onClick={() => openStageModal(f)}
                            style={{ color: '#0369a1' }}
                          >
                            <Repeat size={14} aria-hidden="true" />
                          </button>
                        )}
                        {canClose && !isClosed && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Close Flock / Batch"
                            aria-label={`Close ${batchId}`}
                            onClick={() => handleCloseFlock(f)}
                            style={{ color: '#059669' }}
                          >
                            <CheckCircle2 size={14} aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Delete Flock / Batch"
                            aria-label={`Delete ${batchId}`}
                            onClick={() => openDeleteModal(f)}
                            style={{ color: '#dc2626' }}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div className="breeder-pagination-bar">
          <span>
            Total: <strong>{pagination.total}</strong> record(s) &bull; Page <strong>{pagination.page}</strong> of{' '}
            <strong>{pagination.pages}</strong>
          </span>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              <ChevronLeft size={14} aria-hidden="true" />
              Prev
            </button>
            <button
              type="button"
              className="btn btn-sm btn-secondary"
              disabled={page >= pagination.pages}
              onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              Next
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Modal (Exact 8 Requested Business Fields) */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={
          editing
            ? `Edit Breeder-Flock / Batch Master — ${editing.flock_batch_id || editing.flockCode}`
            : 'Add Breeder-Flock / Batch Master'
        }
        maxWidth="640px"
        className="breeder-modal"
      >
        <StepperForm steps={FLOCK_STEPS} getErrors={() => ({ 'flock-opening-female': shedCapacityError() })} onSubmit={handleSave}>
          <div className="modal-body">
            {formError && (
              <div role="alert" className="breeder-error-banner">
                {formError}
              </div>
            )}

            <FormStep id="batch" className="breeder-form-grid">
              <div className="breeder-field">
                <AutoCodeField
                  label="Flock Batch ID"
                  value={form.flock_batch_id}
                  loading={loadingCode}
                  isEditing={Boolean(editing)}
                  compactBadge
                  hint={editing ? 'Primary key (immutable).' : 'Auto-generated sequence preview. Locked permanently upon saving.'}
                  required
                />
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="flock-batch-status">
                  Batch Status
                </label>
                <input
                  id="flock-batch-status"
                  type="text"
                  className="form-input"
                  value={form.batch_status}
                  disabled
                  readOnly
                  style={{ backgroundColor: '#f1f5f9', borderColor: '#cbd5e1', fontWeight: 600, color: '#1e293b', cursor: 'not-allowed' }}
                />
                <span className="breeder-field-hint">
                  {editing ? 'Use Close Flock workflow to mark Closed.' : 'Created in Active status.'}
                </span>
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="flock-shed-select">
                  Shed (Breeder-Shed Master)
                </label>
                {editing ? (
                  <>
                    <input
                      id="flock-shed-select"
                      type="text"
                      className="form-input"
                      value={
                        selectedShedForModal
                          ? `${selectedShedForModal.shedName} (${selectedShedForModal.shedCode})`
                          : editing.shed?.shedName || '-'
                      }
                      disabled
                      readOnly
                      style={{ backgroundColor: '#f8fafc', color: '#475569' }}
                    />
                    <span className="breeder-field-hint">
                      Preserved on Edit (Shed transfer awaits workflow approval).
                    </span>
                  </>
                ) : (
                  <select
                    id="flock-shed-select"
                    className="form-select"
                    value={form.shed_id}
                    onChange={(e) => setForm((p) => ({ ...p, shed_id: e.target.value }))}
                    required
                  >
                    <option value="">-- Select Active Shed --</option>
                    {eligibleCreateSheds.map((s) => {
                      const maxCap = Number(s.max_bird_capacity ?? s.capacityBirds ?? 0);
                      const availCap = Number(
                        s.available_capacity ??
                          s.availableCapacity ??
                          Math.max(0, maxCap - Number(s.occupied_birds ?? s.occupiedBirds ?? 0))
                      );
                      return (
                        <option key={s._id} value={s._id}>
                          {s.shedName} ({s.shedCode} — {s.shedType}, Avail {availCap.toLocaleString('en-IN')} / Cap {maxCap.toLocaleString('en-IN')})
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="flock-breed-select">
                  Breed (Breed Master)
                </label>
                {editing ? (
                  <>
                    <input
                      id="flock-breed-select"
                      type="text"
                      className="form-input"
                      value={
                        selectedBreedForModal
                          ? `${selectedBreedForModal.breedName} (${selectedBreedForModal.breedCode})`
                          : editing.breed?.breedName || '-'
                      }
                      disabled
                      readOnly
                      style={{ backgroundColor: '#f8fafc', color: '#475569' }}
                    />
                    <span className="breeder-field-hint">Preserved after flock creation.</span>
                  </>
                ) : (
                  <select
                    id="flock-breed-select"
                    className="form-select"
                    value={form.breed_master_id}
                    onChange={(e) => setForm((p) => ({ ...p, breed_master_id: e.target.value }))}
                    required
                  >
                    <option value="">-- Select Breed --</option>
                    {activeBreeds.map((b) => (
                      <option key={b.breed_master_id || b._id} value={b.breed_master_id || b._id}>
                        {b.breedName} ({b.breedCode})
                      </option>
                    ))}
                  </select>
                )}
              </div>

            </FormStep>

            <FormStep id="birds" className="breeder-form-grid">
              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="flock-housing-date">
                  Housing Date
                </label>
                <input
                  id="flock-housing-date"
                  type="date"
                  className="form-input"
                  value={form.housing_date}
                  onChange={(e) => setForm((p) => ({ ...p, housing_date: e.target.value }))}
                  required
                />
                {modalAgePreview && (
                  <span className="breeder-field-hint" style={{ color: '#0369a1', fontWeight: 500 }}>
                    Dynamic Age (from Housing Date): {modalAgePreview}
                  </span>
                )}
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="flock-lifecycle-phase">
                  Lifecycle Phase
                </label>
                <select
                  id="flock-lifecycle-phase"
                  className="form-select"
                  value={form.lifecycle_phase}
                  onChange={(e) => setForm((p) => ({ ...p, lifecycle_phase: e.target.value }))}
                  required
                >
                  <option value="">-- Select Lifecycle Phase --</option>
                  {LIFECYCLE_PHASES.map((phase) => (
                    <option key={phase} value={phase}>
                      {phase}
                    </option>
                  ))}
                </select>
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="flock-opening-female">
                  Opening Female Count
                </label>
                <input
                  id="flock-opening-female"
                  type="number"
                  min="0"
                  step="1"
                  className="form-input"
                  placeholder="e.g. 2500"
                  value={form.opening_female_count}
                  onChange={(e) => setForm((p) => ({ ...p, opening_female_count: e.target.value }))}
                  required
                />
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="flock-opening-male">
                  Opening Male Count
                </label>
                <input
                  id="flock-opening-male"
                  type="number"
                  min="0"
                  step="1"
                  className="form-input"
                  placeholder="e.g. 250"
                  value={form.opening_male_count}
                  onChange={(e) => setForm((p) => ({ ...p, opening_male_count: e.target.value }))}
                  required
                />
              </div>
            </FormStep>

            <FormStep id="review">
              <FormReview />
            </FormStep>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary breeder-modal-btn"
              onClick={() => setModalOpen(false)}
            >
              Cancel
            </button>
            <StepperActions disabled={saving}>
              <button
                type="submit"
                className="btn btn-primary breeder-modal-btn"
                disabled={saving}
              >
                <Save size={15} aria-hidden="true" />
                <span>{saving ? 'Saving...' : editing ? 'Update Flock Batch' : 'Save Flock Batch'}</span>
              </button>
            </StepperActions>
          </div>
        </StepperForm>
      </Modal>

      {/* View Flock / Batch Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title="View Breeder-Flock / Batch Master"
        maxWidth="640px"
        className="breeder-modal"
      >
        {loadingView && !viewingFlock ? (
          <div className="modal-body" style={{ textAlign: 'center', color: '#64748b' }}>Loading details...</div>
        ) : viewingFlock ? (
          <>
            <div className="modal-body">
              <div className="breeder-detail-grid">
                <div>
                  <div className="breeder-detail-label">Flock Batch ID (flock_batch_id)</div>
                  <div className="breeder-detail-value" style={{ fontFamily: 'monospace', color: '#065f46' }}>
                    {viewingFlock.flock_batch_id || viewingFlock.flockCode}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Batch Status</div>
                  <div className="breeder-detail-value">
                    {viewingFlock.batch_status || (viewingFlock.status === 'closed' ? 'Closed' : 'Active')}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Shed (Breeder-Shed Master)</div>
                  <div className="breeder-detail-value">
                    {viewingFlock.shed
                      ? `${viewingFlock.shed.shedName} (${viewingFlock.shed.shedCode})`
                      : '-'}
                  </div>
                  {viewingFlock.shed && (
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                      {viewingFlock.shed.shedType} &bull; Cap{' '}
                      {Number(viewingFlock.shed.capacityBirds || 0).toLocaleString('en-IN')}
                      {viewingFlock.shed.branch ? ` • ${viewingFlock.shed.branch.name}` : ''}
                    </div>
                  )}
                </div>
                <div>
                  <div className="breeder-detail-label">Breed (Breed Master)</div>
                  <div className="breeder-detail-value">
                    {viewingFlock.breed
                      ? `${viewingFlock.breed.breedName} (${viewingFlock.breed.breedCode})`
                      : '-'}
                  </div>
                  {viewingFlock.breed?.speciesCategory && (
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                      {viewingFlock.breed.speciesCategory}
                    </div>
                  )}
                </div>
                <div>
                  <div className="breeder-detail-label">Housing Date</div>
                  <div className="breeder-detail-value">
                    {formatDateDisplay(viewingFlock.housing_date || viewingFlock.placementDate)}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Dynamic Age (from Housing Date)</div>
                  <div className="breeder-detail-value" style={{ color: '#0369a1' }}>
                    {viewingFlock.age?.fullLabel || computeClientAgePreview(toDateInputValue(viewingFlock.housing_date || viewingFlock.placementDate)) || '-'}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Opening Female Count</div>
                  <div className="breeder-detail-value">
                    {Number(viewingFlock.opening_female_count ?? viewingFlock.openingFemaleCount ?? 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Opening Male Count</div>
                  <div className="breeder-detail-value">
                    {Number(viewingFlock.opening_male_count ?? viewingFlock.openingMaleCount ?? 0).toLocaleString('en-IN')}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Bird Stage (bird_stage)</div>
                  <div className="breeder-detail-value">
                    {viewingFlock.bird_stage || viewingFlock.birdStage || viewingFlock.lifecycle_phase || viewingFlock.lifecycleStage}
                  </div>
                </div>
                {viewingFlock.closureDate && (
                  <div>
                    <div className="breeder-detail-label">Closure Date</div>
                    <div className="breeder-detail-value">{formatDateDisplay(viewingFlock.closureDate)}</div>
                  </div>
                )}
              </div>

              {Array.isArray(viewingFlock.stageHistory) && viewingFlock.stageHistory.length > 0 && (
                <div
                  style={{
                    marginTop: '14px',
                    padding: '12px 14px',
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    fontSize: '0.82rem',
                  }}
                >
                  <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '8px' }}>
                    Stage Transition History
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {viewingFlock.stageHistory.map((hist, idx) => (
                      <div
                        key={hist._id || idx}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: '8px',
                          padding: '6px 8px',
                          backgroundColor: '#ffffff',
                          border: '1px solid #e2e8f0',
                          borderRadius: 6,
                        }}
                      >
                        <div>
                          <strong>{hist.stage}</strong>
                          {hist.previousStage ? (
                            <span style={{ color: '#64748b' }}> (from {hist.previousStage})</span>
                          ) : null}
                          {hist.remarks ? <span style={{ color: '#475569' }}> — {hist.remarks}</span> : null}
                        </div>
                        <span style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: '#0369a1' }}>
                          Effective: {hist.effectiveDateKey || formatDateDisplay(hist.effectiveDate)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                style={{
                  marginTop: '16px',
                  padding: '14px 16px',
                  backgroundColor: '#f5f3ff',
                  border: '1px solid #ddd6fe',
                  borderRadius: 10,
                  fontSize: '0.825rem',
                }}
              >
                <div style={{ fontWeight: 700, color: '#5b21b6', marginBottom: '6px' }}>
                  ERP Cost Tracking &amp; Inventory References
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px', color: '#334155' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Linked Cost Centre:</span>{' '}
                    <strong>
                      {viewingFlock.costCentre
                        ? `${viewingFlock.costCentre.code} — ${viewingFlock.costCentre.name}`
                        : 'Not linked'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Operational Batch:</span>{' '}
                    <strong>
                      {viewingFlock.operationalBatch
                        ? `${viewingFlock.operationalBatch.code} (${viewingFlock.operationalBatch.status})`
                        : 'Not linked'}
                    </strong>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-footer">
              <button type="button" className="btn btn-secondary breeder-modal-btn" onClick={() => setViewModalOpen(false)}>
                Close
              </button>
            </div>
          </>
        ) : null}
      </Modal>

      {/* Transition Bird Stage Modal */}
      <Modal
        isOpen={stageModalOpen}
        onClose={() => setStageModalOpen(false)}
        title={
          stageTarget
            ? `Transition Bird Stage — ${stageTarget.flock_batch_id || stageTarget.flockCode}`
            : 'Transition Bird Stage'
        }
        maxWidth="500px"
        className="breeder-modal"
      >
        <form onSubmit={handleStageTransition}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {stageError && (
              <div className="breeder-form-error" role="alert">
                {stageError}
              </div>
            )}

            <div style={{ fontSize: '0.84rem', color: '#475569' }}>
              Current Stage:{' '}
              <strong>{stageTarget?.bird_stage || stageTarget?.birdStage || 'Brooding'}</strong>. Historical stage records will be preserved.
            </div>

            <div className="breeder-field">
              <label className="form-label required breeder-field-label" htmlFor="transition-bird-stage">
                New Bird Stage
              </label>
              <select
                id="transition-bird-stage"
                className="form-select"
                value={stageForm.bird_stage}
                onChange={(e) => setStageForm((p) => ({ ...p, bird_stage: e.target.value }))}
                required
              >
                {BIRD_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="breeder-field">
              <label className="form-label required breeder-field-label" htmlFor="transition-effective-date">
                Effective Date
              </label>
              <input
                id="transition-effective-date"
                type="date"
                className="form-input"
                value={stageForm.effectiveDate}
                onChange={(e) => setStageForm((p) => ({ ...p, effectiveDate: e.target.value }))}
                required
              />
            </div>

            <div className="breeder-field">
              <label className="form-label breeder-field-label" htmlFor="transition-remarks">
                Transition Remarks
              </label>
              <input
                id="transition-remarks"
                type="text"
                className="form-input"
                placeholder="e.g. Moved to layer feeding program"
                value={stageForm.remarks}
                onChange={(e) => setStageForm((p) => ({ ...p, remarks: e.target.value }))}
              />
            </div>
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn btn-secondary breeder-modal-btn"
              onClick={() => setStageModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary breeder-modal-btn" disabled={stageSaving}>
              <Repeat size={15} aria-hidden="true" />
              <span>{stageSaving ? 'Updating...' : 'Record Stage Transition'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <BreederDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Flock / Batch"
        recordLabel={
          deleteTarget
            ? `${deleteTarget.flock_batch_id || deleteTarget.flockCode} — ${deleteTarget.breed?.breedName || 'Breed'}`
            : ''
        }
        deleting={deleting}
        error={deleteError}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
