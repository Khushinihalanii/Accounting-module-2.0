import React, { useState, useEffect, useCallback } from 'react';
import {
  Boxes,
  Plus,
  Search,
  Edit2,
  Power,
  Trash2,
  Save,
  Info,
  RefreshCw,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import Modal, { ModalBody, ModalFooter } from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const MASTER_STEPS = [
  { id: 'master', title: 'Master Details', subtitle: 'Branch, category, name' },
  { id: 'status', title: 'Unit & Status', subtitle: 'Unit and description' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const OPTION_TYPES = [
  { value: 'vaccine_item', label: 'Vaccines', defaultUnit: 'Doses' },
  { value: 'fumigant_item', label: 'Fumigation Chemicals', defaultUnit: 'mL' },
  { value: 'packing_box_item', label: 'Packing Boxes / Materials', defaultUnit: 'Boxes' },
  { value: 'godown', label: 'Godown / Storage Locations', defaultUnit: '' },
];

const TYPE_LABEL_MAP = Object.fromEntries(OPTION_TYPES.map((t) => [t.value, t.label]));

const EMPTY_FORM = {
  branchId: '',
  optionType: 'vaccine_item',
  code: '',
  name: '',
  defaultUnit: 'Doses',
  description: '',
  status: 'active',
};

export default function HatcheryTestInventoryPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('hatchery_masters.create');
  const canUpdate = hasPermission('hatchery_masters.update');
  const canDelete = hasPermission('hatchery_masters.delete');

  const [items, setItems] = useState([]);
  const [stats, setStats] = useState({
    total: 0,
    vaccine_item: 0,
    fumigant_item: 0,
    packing_box_item: 0,
    godown: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [optionTypeFilter, setOptionTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadItems = useCallback(async () => {
    if (!companyId || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setError('No operational Hatchery branch is assigned to your user account.');
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await hatcheryApi.listTestInventoryMasters(companyId, {
        branchId: activeBranchId || undefined,
        optionType: optionTypeFilter || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        limit: 100,
      });
      setItems(res?.items || []);
      setStats(
        res?.stats || {
          total: 0,
          vaccine_item: 0,
          fumigant_item: 0,
          packing_box_item: 0,
          godown: 0,
        }
      );
    } catch (err) {
      setError(err?.message || 'Failed to load temporary inventory masters.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, activeBranchId, optionTypeFilter, statusFilter, search]);

  useEffect(() => {
    loadItems();
  }, [loadItems]);

  const fetchNextCode = async (branchIdVal) => {
    if (!companyId || !branchIdVal) return;
    setLoadingCode(true);
    try {
      const res = await hatcheryApi.getNextTestInventoryCode(companyId, { branchId: branchIdVal });
      setForm((p) => ({ ...p, code: res?.code || '' }));
    } catch {
      // fallback manual
    } finally {
      setLoadingCode(false);
    }
  };

  const openCreateModal = async () => {
    const defaultBr =
      activeBranchId ||
      authorizedBranches.find((b) => /hatchery|anuppur/i.test(b.name))?._id ||
      authorizedBranches[0]?._id ||
      '';
    const initialType = optionTypeFilter || 'vaccine_item';
    const typeDef = OPTION_TYPES.find((t) => t.value === initialType);
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      branchId: defaultBr,
      optionType: initialType,
      defaultUnit: typeDef?.defaultUnit || '',
    });
    setFormError('');
    setModalOpen(true);
    if (defaultBr) {
      await fetchNextCode(defaultBr);
    }
  };

  const openEditModal = (doc) => {
    setEditing(doc);
    setFormError('');
    setForm({
      branchId: doc.branch?._id || doc.branch || '',
      optionType: doc.optionType || 'vaccine_item',
      code: doc.code || '',
      name: doc.name || '',
      defaultUnit: doc.defaultUnit || '',
      description: doc.description || '',
      status: doc.status || 'active',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) return;
    if (!form.branchId) {
      setFormError('Branch is required.');
      return;
    }
    if (!form.name.trim()) {
      setFormError('Name is required.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const payload = {
        branchId: form.branchId,
        optionType: form.optionType,
        ...(!editing && form.code.trim() ? { code: form.code.trim().toUpperCase() } : {}),
        name: form.name.trim(),
        defaultUnit: form.optionType === 'godown' ? '' : form.defaultUnit.trim(),
        description: form.description.trim(),
        status: form.status,
      };
      if (editing) {
        await hatcheryApi.updateTestInventoryMaster(companyId, editing._id, payload);
        notify.success('Temporary inventory master updated.');
      } else {
        await hatcheryApi.createTestInventoryMaster(companyId, payload);
        notify.success('Temporary inventory master created.');
      }
      setModalOpen(false);
      await loadItems();
    } catch (err) {
      setFormError(err?.message || 'Failed to save temporary inventory master.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (doc) => {
    const nextStatus = doc.status === 'active' ? 'inactive' : 'active';
    try {
      await hatcheryApi.updateTestInventoryMasterStatus(companyId, doc._id, nextStatus);
      notify.success(`Master marked ${nextStatus}.`);
      await loadItems();
    } catch (err) {
      notify.error(err?.message || 'Failed to update status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await hatcheryApi.deleteTestInventoryMaster(companyId, deleteTarget._id);
      notify.success('Temporary inventory master deleted.');
      setDeleteTarget(null);
      await loadItems();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete item.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1240px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--color-primary-light, #eff6ff)', color: 'var(--color-primary, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Boxes size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>Temporary Hatchery Inventory Masters</h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted, #64748b)' }}>
              Branch-scoped dropdown reference masters for vaccines, fumigation chemicals, packing boxes, and storage locations.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadItems} title="Refresh">
            <RefreshCw size={15} />
          </button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} />
              <span>Add Dropdown Master</span>
            </button>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.6rem',
          padding: '0.75rem 1rem',
          borderRadius: '8px',
          background: '#eff6ff',
          border: '1px solid #bfdbfe',
          color: '#1e40af',
          fontSize: '0.84rem',
        }}
      >
        <Info size={16} style={{ flexShrink: 0 }} />
        <span>
          <strong>Decoupled Mode:</strong> These records are isolated temporary dropdown masters (no stock balances, GRNs, stock movements, or accounting vouchers are created). They will map cleanly to the Inventory/Godown module when enabled.
        </span>
      </div>

      {/* Category Filter Pills */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
        <button
          type="button"
          className={`btn ${optionTypeFilter === '' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setOptionTypeFilter('')}
        >
          All ({stats.total})
        </button>
        {OPTION_TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            className={`btn ${optionTypeFilter === t.value ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setOptionTypeFilter(t.value)}
          >
            {t.label} ({stats[t.value] || 0})
          </button>
        ))}
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input
            type="text"
            className="form-control"
            style={{ paddingLeft: '2.2rem' }}
            placeholder="Search by code, name, unit..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select className="form-control" style={{ width: '150px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading temporary inventory masters..." />
      ) : items.length === 0 ? (
        <EmptyState
          title="No Temporary Inventory Masters Found"
          message="Add vaccines, fumigation chemicals, packing boxes, or godown locations for your Hatchery branch."
        />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
                <th>Category</th>
                <th>Branch</th>
                <th>Default Unit</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item._id}>
                  <td style={{ fontWeight: 600, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{item.code}</td>
                  <td style={{ fontWeight: 600 }}>{item.name}</td>
                  <td>{TYPE_LABEL_MAP[item.optionType] || item.optionType}</td>
                  <td>{item.branch ? `${item.branch.name} (${item.branch.code})` : '—'}</td>
                  <td>{item.defaultUnit || '—'}</td>
                  <td>
                    <span
                      style={{
                        padding: '0.18rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        background: item.status === 'active' ? '#dcfce7' : '#f1f5f9',
                        color: item.status === 'active' ? '#166534' : '#475569',
                      }}
                    >
                      {item.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', justifyContent: 'flex-end', gap: '0.35rem', width: '100%' }}>
                      {canUpdate && (
                        <>
                          <button type="button" className="btn-icon" style={{ color: '#2563eb' }} title="Edit" aria-label={`Edit ${item.code}`} onClick={() => openEditModal(item)}>
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            style={{ color: item.status === 'active' ? '#d97706' : '#059669' }}
                            title={item.status === 'active' ? 'Deactivate' : 'Activate'}
                            aria-label={`${item.status === 'active' ? 'Deactivate' : 'Activate'} ${item.code}`}
                            onClick={() => handleToggleStatus(item)}
                          >
                            <Power size={15} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" className="btn-icon" style={{ color: '#dc2626' }} title="Delete" aria-label={`Delete ${item.code}`} onClick={() => setDeleteTarget(item)}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Master — ${editing.code}` : 'Create Temporary Inventory Master'}
      >
        <StepperForm steps={MASTER_STEPS} getErrors={() => (form.name.trim() ? {} : { name: 'Name is required.' })} onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {formError && <ErrorBanner message={formError} />}

            <FormStep id="master" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div className="form-group">
              <label className="form-label">Branch *</label>
              <select
                className="form-control"
                value={form.branchId}
                disabled={Boolean(editing) || Boolean(activeBranchId)}
                onChange={async (e) => {
                  const nextBr = e.target.value;
                  setForm((p) => ({ ...p, branchId: nextBr }));
                  if (!editing && nextBr) await fetchNextCode(nextBr);
                }}
                required
              >
                <option value="">Select Branch...</option>
                {authorizedBranches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Master Category *</label>
              <select
                className="form-control"
                value={form.optionType}
                onChange={(e) => {
                  const val = e.target.value;
                  const def = OPTION_TYPES.find((t) => t.value === val);
                  setForm((p) => ({
                    ...p,
                    optionType: val,
                    defaultUnit: val === 'godown' ? '' : p.defaultUnit || def?.defaultUnit || '',
                  }));
                }}
                required
              >
                {OPTION_TYPES.map((t) => (
                  <option key={t.value} value={t.value}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <AutoCodeField
              label="Master Code"
              value={form.code}
              onChange={(val) => setForm((p) => ({ ...p, code: val }))}
              loading={loadingCode}
              disabled={Boolean(editing)}
              placeholder="Auto-generated"
            />

            <div className="form-group">
              <label className="form-label">Name *</label>
              <input
                type="text"
                className="form-control"
                data-field="name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. Marek's HVT Vaccine / Egg Cold Room"
                required
              />
            </div>

            </FormStep>

            <FormStep id="status" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {form.optionType !== 'godown' && (
              <div className="form-group">
                <label className="form-label">Default Unit</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.defaultUnit}
                  onChange={(e) => setForm((p) => ({ ...p, defaultUnit: e.target.value }))}
                  placeholder="e.g. Doses, mL, Liters, Boxes"
                />
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea
                rows={2}
                className="form-control"
                value={form.description}
                onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Status</label>
              <select className="form-control" value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
            </FormStep>

            <FormStep id="review">
              <FormReview />
            </FormStep>
          </ModalBody>

          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <StepperActions disabled={saving}>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Save size={15} />
                <span>{saving ? 'Saving...' : editing ? 'Update Master' : 'Create Master'}</span>
              </button>
            </StepperActions>
          </ModalFooter>
        </StepperForm>
      </Modal>

      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Temporary Inventory Master">
        {deleteTarget && (
          <>
            <ModalBody>
              <p style={{ margin: 0 }}>
                Delete <strong>{deleteTarget.name}</strong> ({deleteTarget.code})?
              </p>
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={handleDelete}>
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
