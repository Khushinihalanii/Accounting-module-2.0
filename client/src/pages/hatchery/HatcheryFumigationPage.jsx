import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Wind, Plus, Search, Trash2, Save, RefreshCw } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import Modal, { ModalBody, ModalFooter } from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';

function getTodayKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export default function HatcheryFumigationPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('hatchery_inward.create');
  const canDelete = hasPermission('hatchery_inward.delete');

  const [fumigations, setFumigations] = useState([]);
  const [inwards, setInwards] = useState([]);
  const [gradings, setGradings] = useState([]);
  const [chemicals, setChemicals] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    fumigationNumber: '',
    branchId: '',
    fumigationDate: getTodayKey(),
    eggInward: '',
    eggGrading: '',
    chemicalItem: '',
    quantity: '',
    unit: '',
    startTime: '08:00',
    endTime: '08:30',
    performedByEmployee: '',
    remarks: '',
  });

  const branchQueryParam = useMemo(
    () => (activeBranchId ? activeBranchId : isConsolidated ? 'all' : ''),
    [activeBranchId, isConsolidated]
  );

  const loadData = useCallback(async () => {
    if (!companyId || loadingBranches) {
      setLoading(false);
      return;
    }
    if (hasNoAssignedBranches) {
      setError('No operational Hatchery branch is assigned to your user account.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [fumRes, inwRes, grdRes, lookupRes] = await Promise.all([
        hatcheryApi.fumigations.list(companyId, { branchId: branchQueryParam, search }),
        hatcheryApi.eggInwards.list(companyId, { branchId: branchQueryParam, status: 'approved', limit: 100 }).catch(() => ({})),
        hatcheryApi.eggGradings.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({})),
        hatcheryApi.getLookups(companyId, { branchId: branchQueryParam }).catch(() => ({})),
      ]);
      setFumigations(fumRes?.fumigations || []);
      setInwards(inwRes?.inwards || []);
      setGradings(grdRes?.gradings || []);
      setChemicals(lookupRes?.testInventoryMasters?.fumigant_item || []);
      setEmployees(lookupRes?.employees || []);
    } catch (err) {
      setError(err?.message || 'Failed to load fumigation logs.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, branchQueryParam, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const fetchNextCode = async (branchId) => {
    if (!companyId || !branchId) return;
    setLoadingCode(true);
    try {
      const res = await hatcheryApi.fumigations.getNextCode(companyId, { branchId });
      setForm((p) => ({ ...p, fumigationNumber: res?.code || '' }));
    } catch {
      // ignore
    } finally {
      setLoadingCode(false);
    }
  };

  const openCreateModal = async () => {
    const defaultBr = activeBranchId || authorizedBranches?.[0]?._id || '';
    setFormError('');
    setForm({
      fumigationNumber: '',
      branchId: defaultBr,
      fumigationDate: getTodayKey(),
      eggInward: '',
      eggGrading: '',
      chemicalItem: '',
      quantity: '',
      unit: '',
      startTime: '08:00',
      endTime: '08:30',
      performedByEmployee: '',
      remarks: '',
    });
    setModalOpen(true);
    if (defaultBr) await fetchNextCode(defaultBr);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');

    if (!form.branchId) return setFormError('Branch is required.');
    if (!form.eggGrading && !form.eggInward) {
      return setFormError('Link at least an Egg Grading or approved Egg Inward record.');
    }
    if (!form.chemicalItem) return setFormError('Fumigation chemical is required.');
    if (!(Number(form.quantity) > 0)) return setFormError('Chemical quantity must be greater than zero.');
    if (!form.unit.trim()) return setFormError('Unit is required.');
    if (form.endTime <= form.startTime) return setFormError('End time must be later than start time.');
    if (!form.performedByEmployee) return setFormError('Performed By employee is required.');

    setSaving(true);
    try {
      await hatcheryApi.fumigations.create(companyId, {
        branchId: form.branchId,
        fumigationDate: form.fumigationDate,
        eggInward: form.eggInward || null,
        eggGrading: form.eggGrading || null,
        chemicalItem: form.chemicalItem,
        quantity: Number(form.quantity),
        unit: form.unit.trim(),
        startTime: form.startTime,
        endTime: form.endTime,
        performedByEmployee: form.performedByEmployee,
        remarks: form.remarks.trim(),
      });
      notify.success('Fumigation log recorded successfully (no stock deductions applied).');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to save fumigation log.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await hatcheryApi.fumigations.remove(companyId, deleteTarget._id);
      notify.success(`Deleted fumigation ${deleteTarget.fumigationNumber}.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete fumigation record.');
    } finally {
      setDeleting(false);
    }
  };

  const branchInwards = useMemo(
    () => inwards.filter((i) => !form.branchId || String(i.branch?._id || i.branch) === String(form.branchId)),
    [inwards, form.branchId]
  );
  const branchGradings = useMemo(
    () => gradings.filter((g) => !form.branchId || String(g.branch?._id || g.branch) === String(form.branchId)),
    [gradings, form.branchId]
  );
  const branchChemicals = useMemo(
    () => chemicals.filter((c) => !form.branchId || String(c.branch?._id || c.branch) === String(form.branchId)),
    [chemicals, form.branchId]
  );
  const branchEmployees = useMemo(
    () => employees.filter((emp) => !emp.branchId || !form.branchId || String(emp.branchId) === String(form.branchId)),
    [employees, form.branchId]
  );

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Wind size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Egg Fumigation</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Log fumigation treatments using Temporary Inventory chemical masters (zero stock deductions).
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData}><RefreshCw size={15} /></button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /><span>Log Fumigation</span>
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input type="text" className="form-control" style={{ paddingLeft: '2.2rem' }} placeholder="Search fumigation #, chemical..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading fumigation records..." />
      ) : fumigations.length === 0 ? (
        <EmptyState title="No Fumigation Records" message="Log egg fumigation treatments linked to Grading or approved Egg Inward entries." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Fumigation #</th>
                <th>Date</th>
                <th>Time Window</th>
                <th>Linked Inward / Grading</th>
                <th>Chemical</th>
                <th>Quantity</th>
                <th>Performed By</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {fumigations.map((f) => (
                <tr key={f._id}>
                  <td>
                    <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{f.fumigationNumber}</div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{f.branch ? `${f.branch.name} (${f.branch.code})` : ''}</div>
                  </td>
                  <td>{f.fumigationDateKey}</td>
                  <td>{f.startTime} – {f.endTime}</td>
                  <td>
                    {f.eggGrading && <div style={{ fontFamily: 'monospace', fontWeight: 600 }}>Grading: {f.eggGrading.gradingNumber}</div>}
                    {f.eggInward && <div style={{ fontFamily: 'monospace', fontSize: '0.78rem', color: '#475569' }}>Inward: {f.eggInward.inwardNumber}</div>}
                  </td>
                  <td>{f.chemicalItem ? `${f.chemicalItem.name} (${f.chemicalItem.code})` : f.chemicalNameSnapshot}</td>
                  <td style={{ fontWeight: 600 }}>{f.quantity} {f.unit}</td>
                  <td>{f.performedByEmployee ? `${f.performedByEmployee.fullName} (${f.performedByEmployee.employeeCode})` : '—'}</td>
                  <td>
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      {canDelete && (
                        <button type="button" className="btn-icon" title="Delete" onClick={() => setDeleteTarget(f)}><Trash2 size={15} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Egg Fumigation" size="lg">
        <form onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {formError && <ErrorBanner message={formError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <AutoCodeField label="Fumigation Number" value={form.fumigationNumber} onChange={(v) => setForm((p) => ({ ...p, fumigationNumber: v }))} loading={loadingCode} disabled placeholder="Auto-generated" />
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select
                  className="form-control"
                  value={form.branchId}
                  disabled={Boolean(activeBranchId)}
                  onChange={async (e) => {
                    const br = e.target.value;
                    setForm((p) => ({ ...p, branchId: br, eggInward: '', eggGrading: '', chemicalItem: '' }));
                    if (br) await fetchNextCode(br);
                  }}
                  required
                >
                  <option value="">Select Branch...</option>
                  {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Fumigation Date *</label>
                <input type="date" className="form-control" value={form.fumigationDate} onChange={(e) => setForm((p) => ({ ...p, fumigationDate: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Egg Grading Reference</label>
                <select
                  className="form-control"
                  value={form.eggGrading}
                  onChange={(e) => {
                    const gId = e.target.value;
                    const gDoc = branchGradings.find((g) => String(g._id) === String(gId));
                    setForm((p) => ({
                      ...p,
                      eggGrading: gId,
                      eggInward: gDoc?.eggInward?._id || gDoc?.eggInward || p.eggInward,
                    }));
                  }}
                >
                  <option value="">Select Grading (Optional)...</option>
                  {branchGradings.map((g) => <option key={g._id} value={g._id}>{g.gradingNumber} ({g.settableEggs} settable)</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Approved Egg Inward Reference</label>
                <select className="form-control" value={form.eggInward} onChange={(e) => setForm((p) => ({ ...p, eggInward: e.target.value }))}>
                  <option value="">Select Inward...</option>
                  {branchInwards.map((i) => <option key={i._id} value={i._id}>{i.inwardNumber} — {i.sourceName}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Fumigation Chemical (Temp. Master) *</label>
                <select
                  className="form-control"
                  value={form.chemicalItem}
                  onChange={(e) => {
                    const cId = e.target.value;
                    const cDoc = branchChemicals.find((c) => String(c._id) === String(cId));
                    setForm((p) => ({ ...p, chemicalItem: cId, unit: cDoc?.defaultUnit || p.unit }));
                  }}
                  required
                >
                  <option value="">Select Chemical...</option>
                  {branchChemicals.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Quantity *</label>
                <input type="number" step="0.01" min="0.01" className="form-control" value={form.quantity} onChange={(e) => setForm((p) => ({ ...p, quantity: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Unit *</label>
                <input type="text" className="form-control" value={form.unit} onChange={(e) => setForm((p) => ({ ...p, unit: e.target.value }))} placeholder="mL, Liters, g" required />
              </div>
              <div className="form-group">
                <label className="form-label">Start Time *</label>
                <input type="time" className="form-control" value={form.startTime} onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">End Time *</label>
                <input type="time" className="form-control" value={form.endTime} onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Performed By (Employee) *</label>
                <select className="form-control" value={form.performedByEmployee} onChange={(e) => setForm((p) => ({ ...p, performedByEmployee: e.target.value }))} required>
                  <option value="">Select Employee...</option>
                  {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Remarks</label>
              <textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} />
            </div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Saving...' : 'Save Fumigation Log'}</span></button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Fumigation Record" size="sm">
        {deleteTarget && (
          <>
            <ModalBody><p style={{ margin: 0 }}>Delete fumigation log <strong>{deleteTarget.fumigationNumber}</strong>?</p></ModalBody>
            <ModalFooter>
              <button type="button" className="btn btn-secondary" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button type="button" className="btn btn-danger" disabled={deleting} onClick={handleDelete}>{deleting ? 'Deleting...' : 'Delete'}</button>
            </ModalFooter>
          </>
        )}
      </Modal>
    </div>
  );
}
