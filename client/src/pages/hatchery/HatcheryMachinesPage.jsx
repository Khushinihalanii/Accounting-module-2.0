import React, { useState, useEffect, useCallback } from 'react';
import {
  Cpu,
  Plus,
  Search,
  Eye,
  Edit2,
  Power,
  Trash2,
  Save,
  ChevronLeft,
  ChevronRight,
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

const MACHINE_STEPS = [
  { id: 'machine', title: 'Machine Details', subtitle: 'Name, type and make' },
  { id: 'capacity', title: 'Capacity & Status', subtitle: 'Eggs, trays, trolleys' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY_FORM = {
  branchId: '',
  machineCode: '',
  machineName: '',
  machineType: 'Setter',
  manufacturer: '',
  modelNumber: '',
  serialNumber: '',
  installationDate: '',
  eggCapacity: '',
  trayCapacity: '',
  eggsPerTray: '',
  trolleyCount: '',
  remarks: '',
  status: 'active',
};

function formatDate(val) {
  if (!val) return '—';
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function toInputDate(val) {
  if (!val) return '';
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toISOString().slice(0, 10);
}

export default function HatcheryMachinesPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('hatchery_masters.create');
  const canUpdate = hasPermission('hatchery_masters.update');
  const canDelete = hasPermission('hatchery_masters.delete');

  const [machines, setMachines] = useState([]);
  const [stats, setStats] = useState({ total: 0, setters: 0, hatchers: 0, active: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [machineTypeFilter, setMachineTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, limit: 25, total: 0, pages: 1 });

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [viewing, setViewing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const loadMachines = useCallback(async () => {
    if (!companyId || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setError('No operational Hatchery branch is assigned to your user account.');
      setMachines([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');
    try {
      const res = await hatcheryApi.listMachines(companyId, {
        branchId: activeBranchId || undefined,
        machineType: machineTypeFilter || undefined,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
        page,
        limit: 25,
      });
      setMachines(res?.machines || []);
      setStats(res?.stats || { total: 0, setters: 0, hatchers: 0, active: 0 });
      setPagination(res?.pagination || { page: 1, limit: 25, total: 0, pages: 1 });
    } catch (err) {
      setError(err?.message || 'Failed to load Hatchery machines.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, activeBranchId, machineTypeFilter, statusFilter, search, page]);

  useEffect(() => {
    loadMachines();
  }, [loadMachines]);

  const fetchNextCode = async (branchIdVal) => {
    if (!companyId || !branchIdVal) return;
    setLoadingCode(true);
    try {
      const res = await hatcheryApi.getNextMachineCode(companyId, { branchId: branchIdVal });
      setForm((prev) => ({ ...prev, machineCode: res?.code || '' }));
    } catch {
      // Optional manual entry fallback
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
    setEditing(null);
    setForm({ ...EMPTY_FORM, branchId: defaultBr });
    setFormError('');
    setModalOpen(true);
    if (defaultBr) {
      await fetchNextCode(defaultBr);
    }
  };

  const openEditModal = (machine) => {
    setEditing(machine);
    setFormError('');
    setForm({
      branchId: machine.branch?._id || machine.branch || '',
      machineCode: machine.machineCode || '',
      machineName: machine.machineName || '',
      machineType: machine.machineType || 'Setter',
      manufacturer: machine.manufacturer || '',
      modelNumber: machine.modelNumber || '',
      serialNumber: machine.serialNumber || '',
      installationDate: toInputDate(machine.installationDate),
      eggCapacity: machine.eggCapacity ?? '',
      trayCapacity: machine.trayCapacity ?? '',
      eggsPerTray: machine.eggsPerTray ?? '',
      trolleyCount: machine.trolleyCount ?? '',
      remarks: machine.remarks || '',
      status: machine.status || 'active',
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
    if (!form.machineName.trim()) {
      setFormError('Machine name is required.');
      return;
    }
    const eggCap = Number(form.eggCapacity);
    const trayCap = Number(form.trayCapacity);
    if (!Number.isInteger(eggCap) || eggCap < 1) {
      setFormError('Egg capacity must be a positive whole number.');
      return;
    }
    if (!Number.isInteger(trayCap) || trayCap < 1) {
      setFormError('Tray capacity must be a positive whole number.');
      return;
    }

    setSaving(true);
    setFormError('');
    try {
      const payload = {
        branchId: form.branchId,
        ...(!editing && form.machineCode.trim() ? { machineCode: form.machineCode.trim().toUpperCase() } : {}),
        machineName: form.machineName.trim(),
        machineType: form.machineType,
        manufacturer: form.manufacturer.trim(),
        modelNumber: form.modelNumber.trim(),
        serialNumber: form.serialNumber.trim(),
        installationDate: form.installationDate || null,
        eggCapacity: eggCap,
        trayCapacity: trayCap,
        eggsPerTray: form.eggsPerTray !== '' ? Number(form.eggsPerTray) : undefined,
        trolleyCount: form.trolleyCount !== '' ? Number(form.trolleyCount) : 0,
        remarks: form.remarks.trim(),
        status: form.status,
      };

      if (editing) {
        await hatcheryApi.updateMachine(companyId, editing._id, payload);
        notify.success('Hatchery machine updated.');
      } else {
        await hatcheryApi.createMachine(companyId, payload);
        notify.success('Hatchery machine created.');
      }
      setModalOpen(false);
      await loadMachines();
    } catch (err) {
      setFormError(err?.message || 'Failed to save Hatchery machine.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (machine) => {
    const nextStatus = machine.status === 'active' ? 'inactive' : 'active';
    try {
      await hatcheryApi.updateMachineStatus(companyId, machine._id, nextStatus);
      notify.success(`Machine marked ${nextStatus}.`);
      await loadMachines();
    } catch (err) {
      notify.error(err?.message || 'Failed to update machine status.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await hatcheryApi.deleteMachine(companyId, deleteTarget._id);
      notify.success('Machine deleted.');
      setDeleteTarget(null);
      await loadMachines();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete machine.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ padding: '1.25rem', maxWidth: '1240px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'var(--color-primary-light, #eff6ff)', color: 'var(--color-primary, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Cpu size={20} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 700 }}>Hatchery Machine Master</h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.84rem', color: 'var(--text-muted, #64748b)' }}>
              Manage Setter and Hatcher machines with egg/tray capacities per branch.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadMachines} title="Refresh">
            <RefreshCw size={15} />
          </button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} />
              <span>Add Machine</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem' }}>
        {[
          ['Total Machines', stats.total],
          ['Setters', stats.setters],
          ['Hatchers', stats.hatchers],
          ['Active Machines', stats.active],
        ].map(([label, value]) => (
          <div key={label} className="card" style={{ padding: '0.9rem 1rem' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--text-muted, #64748b)' }}>{label}</div>
            <div style={{ fontSize: '1.35rem', fontWeight: 700, marginTop: '0.2rem' }}>{value ?? 0}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="card" style={{ padding: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input
            type="text"
            className="form-control"
            style={{ paddingLeft: '2.2rem' }}
            placeholder="Search by code, name, manufacturer, model..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <select
          className="form-control"
          style={{ width: '160px' }}
          value={machineTypeFilter}
          onChange={(e) => {
            setMachineTypeFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Types</option>
          <option value="Setter">Setter</option>
          <option value="Hatcher">Hatcher</option>
        </select>
        <select
          className="form-control"
          style={{ width: '150px' }}
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All Status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading Hatchery machines..." />
      ) : machines.length === 0 ? (
        <EmptyState
          title="No Hatchery Machines Found"
          message="Create Setter and Hatcher machines for your authorized Hatchery branch."
        />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Machine Name</th>
                <th>Type</th>
                <th>Branch</th>
                <th>Manufacturer / Model</th>
                <th>Egg Capacity</th>
                <th>Tray Capacity</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {machines.map((m) => (
                <tr key={m._id}>
                  <td style={{ fontWeight: 600, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>{m.machineCode}</td>
                  <td style={{ fontWeight: 600 }}>{m.machineName}</td>
                  <td>
                    <span
                      style={{
                        padding: '0.18rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        background: m.machineType === 'Setter' ? '#eff6ff' : '#fef3c7',
                        color: m.machineType === 'Setter' ? '#1d4ed8' : '#b45309',
                      }}
                    >
                      {m.machineType}
                    </span>
                  </td>
                  <td>{m.branch ? `${m.branch.name} (${m.branch.code})` : '—'}</td>
                  <td>{[m.manufacturer, m.modelNumber].filter(Boolean).join(' / ') || '—'}</td>
                  <td>{Number(m.eggCapacity || 0).toLocaleString('en-IN')}</td>
                  <td>{Number(m.trayCapacity || 0).toLocaleString('en-IN')}</td>
                  <td>
                    <span
                      style={{
                        padding: '0.18rem 0.55rem',
                        borderRadius: '999px',
                        fontSize: '0.76rem',
                        fontWeight: 600,
                        background: m.status === 'active' ? '#dcfce7' : '#f1f5f9',
                        color: m.status === 'active' ? '#166534' : '#475569',
                      }}
                    >
                      {m.status === 'active' ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <div style={{ display: 'inline-flex', justifyContent: 'flex-end', gap: '0.35rem', width: '100%' }}>
                      <button type="button" className="btn-icon" title="View Details" aria-label={`View ${m.machineCode}`} onClick={() => setViewing(m)}>
                        <Eye size={15} />
                      </button>
                      {canUpdate && (
                        <>
                          <button type="button" className="btn-icon" style={{ color: '#2563eb' }} title="Edit Machine" aria-label={`Edit ${m.machineCode}`} onClick={() => openEditModal(m)}>
                            <Edit2 size={15} />
                          </button>
                          <button
                            type="button"
                            className="btn-icon"
                            style={{ color: m.status === 'active' ? '#d97706' : '#059669' }}
                            title={m.status === 'active' ? 'Deactivate' : 'Activate'}
                            aria-label={`${m.status === 'active' ? 'Deactivate' : 'Activate'} ${m.machineCode}`}
                            onClick={() => handleToggleStatus(m)}
                          >
                            <Power size={15} />
                          </button>
                        </>
                      )}
                      {canDelete && (
                        <button type="button" className="btn-icon" style={{ color: '#dc2626' }} title="Delete Machine" aria-label={`Delete ${m.machineCode}`} onClick={() => setDeleteTarget(m)}>
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {pagination.pages > 1 && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', borderTop: '1px solid var(--border-light, #e2e8f0)' }}>
              <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                Page {pagination.page} of {pagination.pages} ({pagination.total} total)
              </span>
              <div style={{ display: 'flex', gap: '0.4rem' }}>
                <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                  <ChevronLeft size={14} />
                </button>
                <button type="button" className="btn btn-secondary" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)}>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit Machine — ${editing.machineCode}` : 'Create Hatchery Machine'}
        size="lg"
      >
        <StepperForm steps={MACHINE_STEPS} getErrors={() => (form.machineName.trim() ? {} : { machineName: 'Machine name is required.' })} onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {formError && <ErrorBanner message={formError} />}

            <FormStep id="machine" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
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

              <AutoCodeField
                label="Machine Code"
                value={form.machineCode}
                onChange={(val) => setForm((p) => ({ ...p, machineCode: val }))}
                loading={loadingCode}
                disabled={Boolean(editing)}
                placeholder="Auto-generated"
              />

              <div className="form-group">
                <label className="form-label">Machine Name *</label>
                <input
                  type="text"
                  className="form-control"
                  data-field="machineName"
                  value={form.machineName}
                  onChange={(e) => setForm((p) => ({ ...p, machineName: e.target.value }))}
                  placeholder="e.g. Setter Unit 01"
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Machine Type *</label>
                <select
                  className="form-control"
                  value={form.machineType}
                  onChange={(e) => setForm((p) => ({ ...p, machineType: e.target.value }))}
                  required
                >
                  <option value="Setter">Setter</option>
                  <option value="Hatcher">Hatcher</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Manufacturer</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.manufacturer}
                  onChange={(e) => setForm((p) => ({ ...p, manufacturer: e.target.value }))}
                  placeholder="e.g. Chick Master / Jamesway"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Model Number</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.modelNumber}
                  onChange={(e) => setForm((p) => ({ ...p, modelNumber: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Serial Number</label>
                <input
                  type="text"
                  className="form-control"
                  value={form.serialNumber}
                  onChange={(e) => setForm((p) => ({ ...p, serialNumber: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Installation Date</label>
                <input
                  type="date"
                  className="form-control"
                  value={form.installationDate}
                  onChange={(e) => setForm((p) => ({ ...p, installationDate: e.target.value }))}
                />
              </div>

            </FormStep>

            <FormStep id="capacity" style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
              <div className="form-group">
                <label className="form-label">Egg Capacity *</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="form-control"
                  value={form.eggCapacity}
                  onChange={(e) => setForm((p) => ({ ...p, eggCapacity: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Tray Capacity *</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="form-control"
                  value={form.trayCapacity}
                  onChange={(e) => setForm((p) => ({ ...p, trayCapacity: e.target.value }))}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Eggs Per Tray</label>
                <input
                  type="number"
                  min={1}
                  step={1}
                  className="form-control"
                  value={form.eggsPerTray}
                  onChange={(e) => setForm((p) => ({ ...p, eggsPerTray: e.target.value }))}
                  placeholder="Auto if blank"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Trolley Count</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  className="form-control"
                  value={form.trolleyCount}
                  onChange={(e) => setForm((p) => ({ ...p, trolleyCount: e.target.value }))}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Status</label>
                <select
                  className="form-control"
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Remarks</label>
              <textarea
                rows={2}
                className="form-control"
                value={form.remarks}
                onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))}
              />
            </div>
            </FormStep>

            <FormStep id="review">
              <FormReview />
            </FormStep>
          </ModalBody>

          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <StepperActions disabled={saving}>
              <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Save size={15} />
                <span>{saving ? 'Saving...' : editing ? 'Update Machine' : 'Create Machine'}</span>
              </button>
            </StepperActions>
          </ModalFooter>
        </StepperForm>
      </Modal>

      {/* View Modal */}
      <Modal
        isOpen={Boolean(viewing)}
        onClose={() => setViewing(null)}
        title={`Machine Details — ${viewing?.machineCode || ''}`}
      >
        {viewing && (
          <>
            <ModalBody>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', fontSize: '0.9rem' }}>
                <div><strong>Machine Name:</strong> {viewing.machineName}</div>
                <div><strong>Type:</strong> {viewing.machineType}</div>
                <div><strong>Branch:</strong> {viewing.branch ? `${viewing.branch.name} (${viewing.branch.code})` : '—'}</div>
                <div><strong>Status:</strong> {viewing.status}</div>
                <div><strong>Manufacturer:</strong> {viewing.manufacturer || '—'}</div>
                <div><strong>Model Number:</strong> {viewing.modelNumber || '—'}</div>
                <div><strong>Serial Number:</strong> {viewing.serialNumber || '—'}</div>
                <div><strong>Installation Date:</strong> {formatDate(viewing.installationDate)}</div>
                <div><strong>Egg Capacity:</strong> {viewing.eggCapacity?.toLocaleString('en-IN')}</div>
                <div><strong>Tray Capacity:</strong> {viewing.trayCapacity?.toLocaleString('en-IN')}</div>
                <div><strong>Eggs / Tray:</strong> {viewing.eggsPerTray ?? '—'}</div>
                <div><strong>Trolley Count:</strong> {viewing.trolleyCount ?? 0}</div>
                <div style={{ gridColumn: '1 / -1' }}><strong>Remarks:</strong> {viewing.remarks || '—'}</div>
              </div>
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setViewing(null)}>
                Close
              </button>
            </ModalFooter>
          </>
        )}
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        title="Delete Hatchery Machine"
      >
        {deleteTarget && (
          <>
            <ModalBody>
              <p style={{ margin: 0 }}>
                Are you sure you want to delete machine <strong>{deleteTarget.machineName}</strong> ({deleteTarget.machineCode})?
              </p>
            </ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancel
              </button>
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
