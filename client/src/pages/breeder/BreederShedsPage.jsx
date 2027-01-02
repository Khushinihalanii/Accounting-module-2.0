import React, { useState, useEffect, useCallback } from 'react';
import { Home, Plus, Search, Eye, Edit2, PowerOff, Trash2, Save, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import BreederDeleteModal from '../../components/breeder/BreederDeleteModal.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const SHED_STEPS = [
  { id: 'shed', title: 'Shed Details', subtitle: 'Code, branch and name' },
  { id: 'capacity', title: 'Type & Capacity', subtitle: 'Birds and status' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const SHED_TYPES = ['Deep Litter', 'Cage'];
const SHED_STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'vacant', label: 'Vacant' },
  { value: 'inactive', label: 'Inactive' },
];

const STATUS_BADGE_MAP = {
  active: { label: 'Active', bg: '#dcfce7', color: '#166534' },
  vacant: { label: 'Vacant', bg: '#e0f2fe', color: '#0369a1' },
  inactive: { label: 'Inactive', bg: '#f1f5f9', color: '#475569' },
};

const EMPTY_FORM = {
  shed_code: '',
  shed_name: '',
  branch_id: '',
  shed_type: 'Deep Litter',
  max_bird_capacity: '',
  status: 'active',
};

export default function BreederShedsPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, canAccessAllBranches, loadingBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('breeder_sheds.create');
  const canUpdate = hasPermission('breeder_sheds.update');
  const canDelete = hasPermission('breeder_sheds.delete');
  const canDeactivate = hasPermission('breeder_sheds.update') || canDelete;

  const [sheds, setSheds] = useState([]);
  const [branches, setBranches] = useState([]);
  const [defaultBranchId, setDefaultBranchId] = useState('');
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [shedTypeFilter, setShedTypeFilter] = useState('');
  const [branchFilter, setBranchFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewModalOpen, setViewModalOpen] = useState(false);
  const [viewingShed, setViewingShed] = useState(null);
  const [loadingView, setLoadingView] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const loadData = useCallback(async () => {
    if (!companyId || loadingBranches) return;
    setLoading(true);
    try {
      const effectiveBranchFilter = branchFilter || (!canAccessAllBranches && activeBranchId ? activeBranchId : undefined);
      const [shedRes, lookupRes] = await Promise.all([
        breederApi.listSheds(companyId, {
          paginated: true,
          page,
          limit: 10,
          search: search || undefined,
          status: statusFilter || undefined,
          shed_type: shedTypeFilter || undefined,
          branch_id: effectiveBranchFilter,
        }),
        breederApi.getLookups(companyId).catch(() => ({})),
      ]);

      const lookups = lookupRes?.data || lookupRes || {};
      const lookupBranches = lookups.branches || [];
      const branchList = lookupBranches.length > 0 ? lookupBranches : authorizedBranches;
      setBranches(branchList);
      if (activeBranchId && branchList.some((b) => String(b._id) === String(activeBranchId))) {
        setDefaultBranchId(String(activeBranchId));
      } else if (lookups.unitBranchId) {
        setDefaultBranchId(String(lookups.unitBranchId));
      } else if (branchList[0]?._id) {
        setDefaultBranchId(String(branchList[0]._id));
      }

      if (Array.isArray(shedRes)) {
        setSheds(shedRes);
        setPagination({ page: 1, limit: 10, total: shedRes.length, pages: 1 });
      } else {
        setSheds(shedRes?.sheds || []);
        setPagination(shedRes?.pagination || { page: 1, limit: 10, total: 0, pages: 1 });
      }
    } catch (err) {
      notify.error(err.message || 'Failed to load Breeder-Shed Master records.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, activeBranchId, canAccessAllBranches, authorizedBranches, page, search, statusFilter, shedTypeFilter, branchFilter, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = async () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      branch_id: activeBranchId || defaultBranchId || branches[0]?._id || '',
    });
    setFormError('');
    setModalOpen(true);
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await breederApi.getNextShedCode(companyId);
      setForm((prev) => ({
        ...prev,
        shed_code: res?.code || res?.nextCode || res?.data?.code || '',
      }));
    } catch {
      // ignore preview error
    } finally {
      setLoadingCode(false);
    }
  };

  const openEditModal = (shed) => {
    setEditing(shed);
    setFormError('');
    setForm({
      shed_code: shed.shed_code || shed.shedCode || '',
      shed_name: shed.shed_name || shed.shedName || '',
      branch_id: shed.branch_id || shed.branch?._id || shed.branch || '',
      shed_type: SHED_TYPES.includes(shed.shed_type || shed.shedType)
        ? shed.shed_type || shed.shedType
        : 'Deep Litter',
      max_bird_capacity: String(shed.max_bird_capacity ?? shed.capacityBirds ?? ''),
      status: String(shed.status || 'active').toLowerCase(),
    });
    setModalOpen(true);
  };

  const openViewModal = async (shed) => {
    if (!companyId) return;
    setViewingShed(shed);
    setViewModalOpen(true);
    setLoadingView(true);
    try {
      const detail = await breederApi.getShed(companyId, shed.shed_id || shed._id);
      setViewingShed(detail?.data || detail);
    } catch (err) {
      notify.error(err.message || 'Failed to load shed details.');
    } finally {
      setLoadingView(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) return;
    setFormError('');

    const trimmedName = String(form.shed_name || '').trim();
    const capacityNum = Number(form.max_bird_capacity);
    if (!trimmedName) {
      setFormError('Shed name is required.');
      return;
    }
    if (!form.branch_id) {
      setFormError('Branch selection is required.');
      return;
    }
    if (!SHED_TYPES.includes(form.shed_type)) {
      setFormError('Shed Type must be Deep Litter or Cage.');
      return;
    }
    if (!Number.isFinite(capacityNum) || capacityNum <= 0 || !Number.isInteger(capacityNum)) {
      setFormError('Maximum Bird Capacity must be a positive whole number.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        shed_code: form.shed_code,
        shed_name: trimmedName,
        branch_id: form.branch_id,
        shed_type: form.shed_type,
        max_bird_capacity: capacityNum,
        status: form.status,
      };
      if (editing?._id) {
        await breederApi.updateShed(companyId, editing._id, payload);
        notify.success('Breeder-Shed Master record updated successfully.');
      } else {
        await breederApi.createShed(companyId, payload);
        notify.success('Breeder-Shed Master record created successfully.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || 'Failed to save Breeder-Shed Master record.');
    } finally {
      setSaving(false);
    }
  };

  const handleSafeDeactivate = async (shed) => {
    if (!companyId) return;
    const label = `${shed.shed_name || shed.shedName} (${shed.shed_code || shed.shedCode})`;
    if (!window.confirm(`Safely deactivate shed "${label}"? Historical references will be preserved.`)) {
      return;
    }
    try {
      await breederApi.deactivateShed(companyId, shed.shed_id || shed._id);
      notify.success(`Shed "${label}" safely deactivated.`);
      await loadData();
    } catch (err) {
      notify.error(err.message || 'Failed to deactivate shed.');
    }
  };

  const openDeleteModal = (shed) => {
    setDeleteError('');
    setDeleteTarget(shed);
  };

  const handleConfirmDelete = async () => {
    if (!companyId || !deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      await breederApi.deleteShed(companyId, deleteTarget.shed_id || deleteTarget._id);
      setDeleteTarget(null);
      notify.success('Shed deleted successfully.');
      if (sheds.length === 1 && page > 1) {
        setPage((p) => Math.max(1, p - 1));
      } else {
        await loadData();
      }
    } catch (err) {
      setDeleteError(err.message || 'Failed to delete shed.');
    } finally {
      setDeleting(false);
    }
  };

  if (!companyId) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
        Select a company first to access Breeder-Shed Master.
      </div>
    );
  }

  return (
    <div className="breeder-page">
      <div className="breeder-page-header">
        <div>
          <h1 className="breeder-page-title">
            <Home size={22} style={{ color: '#059669', flexShrink: 0 }} aria-hidden="true" />
            <span>Breeder-Shed Master</span>
          </h1>
          <p className="breeder-page-subtitle">
            Manage operational poultry sheds linked to Branch Master under {selectedCompany.name}.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary breeder-modal-btn"
            onClick={openCreateModal}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Add Shed</span>
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="breeder-filter-bar">
        <div className="breeder-search-wrap">
          <Search size={15} style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} aria-hidden="true" />
          <input
            type="text"
            className="form-input"
            placeholder="Search by Shed Code or Name..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />
        </div>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Branch"
          value={branchFilter}
          onChange={(e) => {
            setPage(1);
            setBranchFilter(e.target.value);
          }}
          style={{ width: 195 }}
        >
          <option value="">All Branches</option>
          {branches.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <select
          className="form-select breeder-filter-control"
          aria-label="Filter by Shed Type"
          value={shedTypeFilter}
          onChange={(e) => {
            setPage(1);
            setShedTypeFilter(e.target.value);
          }}
          style={{ width: 165 }}
        >
          <option value="">All Shed Types</option>
          {SHED_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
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
          {SHED_STATUSES.map((st) => (
            <option key={st.value} value={st.value}>
              {st.label}
            </option>
          ))}
        </select>
      </div>

      {/* Shed Table */}
      <div className="breeder-table-card">
        <div className="breeder-table-scroll">
          <table className="data-table breeder-data-table">
            <thead>
              <tr>
                <th>Shed Code</th>
                <th>Shed Name</th>
                <th>Branch</th>
                <th>Shed Type</th>
                <th style={{ textAlign: 'right' }}>Max Capacity</th>
                <th style={{ textAlign: 'right' }}>Occupied Birds</th>
                <th style={{ textAlign: 'right' }}>Available Capacity</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    Loading Breeder-Shed Master records...
                  </td>
                </tr>
              ) : sheds.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    No sheds found in Breeder-Shed Master.
                  </td>
                </tr>
              ) : (
                sheds.map((s) => {
                  const idStr = s.shed_id || s._id || '';
                  const stKey = String(s.status || 'active').toLowerCase();
                  const badge = STATUS_BADGE_MAP[stKey] || { label: s.status, bg: '#f1f5f9', color: '#475569' };
                  const isInactive = stKey === 'inactive';

                  return (
                    <tr key={idStr}>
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
                          {s.shed_code || s.shedCode}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>{s.shed_name || s.shedName}</td>
                      <td style={{ fontSize: '0.84rem', color: '#334155' }}>
                        {s.branch ? `${s.branch.name} (${s.branch.code})` : '-'}
                      </td>
                      <td>{s.shed_type || s.shedType}</td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600 }}>
                        {Number(s.max_bird_capacity ?? s.capacityBirds ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 600, color: '#b45309' }}>
                        {Number(s.occupied_birds ?? s.occupiedBirds ?? 0).toLocaleString('en-IN')}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: 700, color: Number(s.available_capacity ?? s.availableCapacity ?? 0) > 0 ? '#047857' : '#dc2626' }}>
                        {Number(
                          s.available_capacity ??
                            s.availableCapacity ??
                            Math.max(0, Number(s.max_bird_capacity ?? s.capacityBirds ?? 0) - Number(s.occupied_birds ?? s.occupiedBirds ?? 0))
                        ).toLocaleString('en-IN')}
                      </td>
                      <td>
                        <span
                          style={{
                            padding: '2px 9px',
                            borderRadius: 999,
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: badge.bg,
                            color: badge.color,
                          }}
                        >
                          {badge.label}
                        </span>
                      </td>
                      <td className="breeder-actions-cell">
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary breeder-action-btn"
                          title="View Shed"
                          aria-label={`View ${s.shed_name || s.shedName}`}
                          onClick={() => openViewModal(s)}
                        >
                          <Eye size={14} aria-hidden="true" />
                        </button>
                        {canUpdate && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Edit Shed"
                            aria-label={`Edit ${s.shed_name || s.shedName}`}
                            onClick={() => openEditModal(s)}
                          >
                            <Edit2 size={14} aria-hidden="true" />
                          </button>
                        )}
                        {canDeactivate && !isInactive && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Safe Deactivate Shed"
                            aria-label={`Deactivate ${s.shed_name || s.shedName}`}
                            onClick={() => handleSafeDeactivate(s)}
                            style={{ color: '#b45309' }}
                          >
                            <PowerOff size={14} aria-hidden="true" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary breeder-action-btn"
                            title="Delete Shed"
                            aria-label={`Delete ${s.shed_name || s.shedName}`}
                            onClick={() => openDeleteModal(s)}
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
            Total: <strong>{pagination.total}</strong> shed(s) • Page <strong>{pagination.page}</strong> of{' '}
            <strong>{pagination.pages}</strong>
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
              onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
            >
              Next <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Breeder-Shed Master — ${editing.shed_code || editing.shedCode}` : 'Add Shed — Breeder-Shed Master'}
        maxWidth="640px"
        className="breeder-modal"
      >
        <StepperForm steps={SHED_STEPS} getErrors={() => (form.shed_name.trim() ? {} : { 'shed-name-input': 'Shed name is required.' })} onSubmit={handleSave}>
          <div className="modal-body">
            {formError && (
              <div role="alert" className="breeder-error-banner">
                {formError}
              </div>
            )}

            <FormStep id="shed" className="breeder-form-grid">
              {editing && (
                <div className="breeder-field breeder-field-full">
                  <label className="form-label breeder-field-label" htmlFor="shed-pk-id">
                    Shed ID (Primary Key)
                  </label>
                  <input
                    id="shed-pk-id"
                    className="form-input"
                    value={editing.shed_id || editing._id || ''}
                    disabled
                    readOnly
                    style={{ fontFamily: 'monospace', backgroundColor: '#f8fafc', color: '#475569' }}
                  />
                </div>
              )}

              <div className="breeder-field">
                <AutoCodeField
                  label="Shed Code"
                  value={form.shed_code}
                  loading={loadingCode}
                  isEditing={Boolean(editing)}
                  compactBadge
                  required
                />
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="shed-branch-select">
                  Branch
                </label>
                <select
                  id="shed-branch-select"
                  className="form-select"
                  value={form.branch_id}
                  onChange={(e) => setForm((p) => ({ ...p, branch_id: e.target.value }))}
                  required
                >
                  <option value="">Select Branch</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="shed-name-input">
                  Shed Name
                </label>
                <input
                  id="shed-name-input"
                  className="form-input"
                  value={form.shed_name}
                  onChange={(e) => setForm((p) => ({ ...p, shed_name: e.target.value }))}
                  placeholder="e.g. Breeder House A"
                  required
                />
              </div>

            </FormStep>

            <FormStep id="capacity" className="breeder-form-grid">
              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="shed-type-select">
                  Shed Type
                </label>
                <select
                  id="shed-type-select"
                  className="form-select"
                  value={form.shed_type}
                  onChange={(e) => setForm((p) => ({ ...p, shed_type: e.target.value }))}
                  required
                >
                  {SHED_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="shed-capacity-input">
                  Maximum Bird Capacity
                </label>
                <input
                  id="shed-capacity-input"
                  type="number"
                  min="1"
                  step="1"
                  className="form-input"
                  value={form.max_bird_capacity}
                  onChange={(e) => setForm((p) => ({ ...p, max_bird_capacity: e.target.value }))}
                  placeholder="e.g. 5000"
                  required
                />
              </div>

              <div className="breeder-field">
                <label className="form-label required breeder-field-label" htmlFor="shed-status-select">
                  Status
                </label>
                <select
                  id="shed-status-select"
                  className="form-select"
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                  required
                >
                  {SHED_STATUSES.map((st) => (
                    <option key={st.value} value={st.value}>
                      {st.label}
                    </option>
                  ))}
                </select>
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
                <span>{saving ? 'Saving...' : 'Save Shed'}</span>
              </button>
            </StepperActions>
          </div>
        </StepperForm>
      </Modal>

      {/* View Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title={`View Breeder-Shed Master — ${viewingShed?.shed_code || viewingShed?.shedCode || ''}`}
        maxWidth="640px"
        className="breeder-modal"
      >
        {loadingView && !viewingShed ? (
          <div className="modal-body" style={{ textAlign: 'center', color: '#64748b' }}>Loading shed details...</div>
        ) : viewingShed ? (
          <>
            <div className="modal-body">
              <div className="breeder-detail-grid">
                <div>
                  <div className="breeder-detail-label">Shed Code (shed_code)</div>
                  <div className="breeder-detail-value" style={{ fontFamily: 'monospace', color: '#065f46' }}>
                    {viewingShed.shed_code || viewingShed.shedCode}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Shed Name (shed_name)</div>
                  <div className="breeder-detail-value">
                    {viewingShed.shed_name || viewingShed.shedName}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Branch (branch_id)</div>
                  <div className="breeder-detail-value" style={{ fontWeight: 500 }}>
                    {viewingShed.branch ? `${viewingShed.branch.name} (${viewingShed.branch.code})` : '-'}
                    {viewingShed.branch_id ? (
                      <div style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
                        {viewingShed.branch_id}
                      </div>
                    ) : null}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Shed Type (shed_type)</div>
                  <div className="breeder-detail-value">
                    {viewingShed.shed_type || viewingShed.shedType}
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Maximum Bird Capacity</div>
                  <div className="breeder-detail-value">
                    {Number(viewingShed.max_bird_capacity ?? viewingShed.capacityBirds ?? 0).toLocaleString('en-IN')} Birds
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Occupied Birds</div>
                  <div className="breeder-detail-value" style={{ color: '#b45309' }}>
                    {Number(viewingShed.occupied_birds ?? viewingShed.occupiedBirds ?? 0).toLocaleString('en-IN')} Birds
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Available Capacity</div>
                  <div className="breeder-detail-value" style={{ color: '#047857' }}>
                    {Number(
                      viewingShed.available_capacity ??
                        viewingShed.availableCapacity ??
                        Math.max(0, Number(viewingShed.max_bird_capacity ?? viewingShed.capacityBirds ?? 0) - Number(viewingShed.occupied_birds ?? viewingShed.occupiedBirds ?? 0))
                    ).toLocaleString('en-IN')} Birds
                  </div>
                </div>
                <div>
                  <div className="breeder-detail-label">Status</div>
                  <div className="breeder-detail-value">
                    {STATUS_BADGE_MAP[String(viewingShed.status || '').toLowerCase()]?.label || viewingShed.status}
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

      <BreederDeleteModal
        isOpen={Boolean(deleteTarget)}
        title="Delete Shed"
        recordLabel={
          deleteTarget
            ? `${deleteTarget.shed_name || deleteTarget.shedName} (${deleteTarget.shed_code || deleteTarget.shedCode})`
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
