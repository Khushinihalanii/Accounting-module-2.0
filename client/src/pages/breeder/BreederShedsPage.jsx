import React, { useState, useEffect, useCallback } from 'react';
import { Home, Plus, Search, Eye, Edit2, PowerOff, Save, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';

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
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;

  const canCreate = hasPermission('breeder_sheds.create');
  const canUpdate = hasPermission('breeder_sheds.update');
  const canDeactivate = hasPermission('breeder_sheds.update') || hasPermission('breeder_sheds.delete');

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

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const [shedRes, lookupRes] = await Promise.all([
        breederApi.listSheds(companyId, {
          paginated: true,
          page,
          limit: 10,
          search: search || undefined,
          status: statusFilter || undefined,
          shed_type: shedTypeFilter || undefined,
          branch_id: branchFilter || undefined,
        }),
        breederApi.getLookups(companyId).catch(() => ({})),
      ]);

      const lookups = lookupRes?.data || lookupRes || {};
      const branchList = lookups.branches || [];
      setBranches(branchList);
      if (lookups.unitBranchId) {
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
  }, [companyId, page, search, statusFilter, shedTypeFilter, branchFilter, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = async () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      branch_id: defaultBranchId || branches[0]?._id || '',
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

  if (!companyId) {
    return (
      <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
        Select a company first to access Breeder-Shed Master.
      </div>
    );
  }

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div
        className="page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: 0 }}
      >
        <div>
          <h1 style={{ fontSize: '1.38rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0, color: '#0f172a' }}>
            <Home size={22} style={{ color: '#059669' }} aria-hidden="true" />
            <span>Breeder-Shed Master</span>
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.86rem' }}>
            Manage operational poultry sheds linked to Branch Master under {selectedCompany.name}.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={openCreateModal}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Add Shed</span>
          </button>
        )}
      </div>

      {/* Search & Filters */}
      <div className="card" style={{ padding: '0.9rem 1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 320 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} aria-hidden="true" />
          <input
            type="text"
            className="form-input"
            placeholder="Search by Shed ID, Code, or Name..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            style={{ paddingLeft: '2rem', height: 36 }}
          />
        </div>

        <select
          className="form-select"
          aria-label="Filter by Branch"
          value={branchFilter}
          onChange={(e) => {
            setPage(1);
            setBranchFilter(e.target.value);
          }}
          style={{ width: 190, height: 36 }}
        >
          <option value="">All Branches</option>
          {branches.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <select
          className="form-select"
          aria-label="Filter by Shed Type"
          value={shedTypeFilter}
          onChange={(e) => {
            setPage(1);
            setShedTypeFilter(e.target.value);
          }}
          style={{ width: 165, height: 36 }}
        >
          <option value="">All Shed Types</option>
          {SHED_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          className="form-select"
          aria-label="Filter by Status"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          style={{ width: 155, height: 36 }}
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
      <div className="card" style={{ overflow: 'hidden', padding: 0 }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Shed ID</th>
                <th>Shed Code</th>
                <th>Shed Name</th>
                <th>Branch</th>
                <th>Shed Type</th>
                <th style={{ textAlign: 'right' }}>Max Bird Capacity</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    Loading Breeder-Shed Master records...
                  </td>
                </tr>
              ) : sheds.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    No sheds found in Breeder-Shed Master.
                  </td>
                </tr>
              ) : (
                sheds.map((s) => {
                  const idStr = s.shed_id || s._id || '';
                  const shortId = idStr.length > 10 ? `...${idStr.slice(-8)}` : idStr;
                  const stKey = String(s.status || 'active').toLowerCase();
                  const badge = STATUS_BADGE_MAP[stKey] || { label: s.status, bg: '#f1f5f9', color: '#475569' };
                  const isInactive = stKey === 'inactive';

                  return (
                    <tr key={idStr}>
                      <td>
                        <span
                          title={idStr}
                          style={{
                            fontFamily: 'monospace',
                            fontSize: '0.78rem',
                            color: '#475569',
                            backgroundColor: '#f8fafc',
                            padding: '2px 6px',
                            borderRadius: 4,
                            border: '1px solid #e2e8f0',
                          }}
                        >
                          {shortId}
                        </span>
                      </td>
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
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          title="View Shed"
                          aria-label={`View ${s.shed_name || s.shedName}`}
                          onClick={() => openViewModal(s)}
                          style={{ marginRight: 6 }}
                        >
                          <Eye size={14} aria-hidden="true" />
                        </button>
                        {canUpdate && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            title="Edit Shed"
                            aria-label={`Edit ${s.shed_name || s.shedName}`}
                            onClick={() => openEditModal(s)}
                            style={{ marginRight: 6 }}
                          >
                            <Edit2 size={14} aria-hidden="true" />
                          </button>
                        )}
                        {canDeactivate && !isInactive && (
                          <button
                            type="button"
                            className="btn btn-sm btn-secondary"
                            title="Safe Deactivate Shed"
                            aria-label={`Deactivate ${s.shed_name || s.shedName}`}
                            onClick={() => handleSafeDeactivate(s)}
                            style={{ color: '#dc2626' }}
                          >
                            <PowerOff size={14} aria-hidden="true" />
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
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.75rem 1rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            fontSize: '0.8rem',
            color: '#475569',
          }}
        >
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
        size="md"
      >
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {formError && (
            <div role="alert" style={{ padding: '0.75rem', borderRadius: 6, backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>
              {formError}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
            {editing && (
              <div style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Shed ID (Primary Key)</label>
                <input
                  className="form-input"
                  value={editing.shed_id || editing._id || ''}
                  disabled
                  style={{ fontFamily: 'monospace', backgroundColor: '#f8fafc', color: '#475569' }}
                />
              </div>
            )}

            <AutoCodeField
              label="Shed Code"
              value={form.shed_code}
              onChange={(val) => setForm((p) => ({ ...p, shed_code: val }))}
              loading={loadingCode}
              disabled={Boolean(editing)}
              required
            />

            <div>
              <label className="form-label">Branch *</label>
              <select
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

            <div>
              <label className="form-label">Shed Name *</label>
              <input
                className="form-input"
                value={form.shed_name}
                onChange={(e) => setForm((p) => ({ ...p, shed_name: e.target.value }))}
                placeholder="e.g. Breeder House A"
                required
              />
            </div>

            <div>
              <label className="form-label">Shed Type *</label>
              <select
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

            <div>
              <label className="form-label">Maximum Bird Capacity *</label>
              <input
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

            <div>
              <label className="form-label">Status *</label>
              <select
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
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Save size={15} aria-hidden="true" /> {saving ? 'Saving...' : 'Save Shed'}
            </button>
          </div>
        </form>
      </Modal>

      {/* View Modal */}
      <Modal
        isOpen={viewModalOpen}
        onClose={() => setViewModalOpen(false)}
        title={`View Breeder-Shed Master — ${viewingShed?.shed_code || viewingShed?.shedCode || ''}`}
        size="md"
      >
        {loadingView && !viewingShed ? (
          <div style={{ padding: '1.5rem', textAlign: 'center', color: '#64748b' }}>Loading shed details...</div>
        ) : viewingShed ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem', backgroundColor: '#f8fafc', padding: '1rem', borderRadius: 8, border: '1px solid #e2e8f0' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Shed ID (shed_id)</div>
                <div style={{ fontFamily: 'monospace', fontSize: '0.84rem', fontWeight: 600, color: '#0f172a', marginTop: 2, wordBreak: 'break-all' }}>
                  {viewingShed.shed_id || viewingShed._id}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Shed Code (shed_code)</div>
                <div style={{ fontFamily: 'monospace', fontSize: '0.9rem', fontWeight: 700, color: '#065f46', marginTop: 2 }}>
                  {viewingShed.shed_code || viewingShed.shedCode}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Shed Name (shed_name)</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {viewingShed.shed_name || viewingShed.shedName}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Branch (branch_id)</div>
                <div style={{ fontSize: '0.88rem', color: '#0f172a', marginTop: 2 }}>
                  {viewingShed.branch ? `${viewingShed.branch.name} (${viewingShed.branch.code})` : '-'}
                  {viewingShed.branch_id ? (
                    <div style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: '#64748b' }}>
                      {viewingShed.branch_id}
                    </div>
                  ) : null}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Shed Type (shed_type)</div>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {viewingShed.shed_type || viewingShed.shedType}
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Max Bird Capacity</div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
                  {Number(viewingShed.max_bird_capacity ?? viewingShed.capacityBirds ?? 0).toLocaleString('en-IN')} Birds
                </div>
              </div>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Status</div>
                <div style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', marginTop: 2 }}>
                  {STATUS_BADGE_MAP[String(viewingShed.status || '').toLowerCase()]?.label || viewingShed.status}
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setViewModalOpen(false)}>
                Close
              </button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
