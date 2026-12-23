import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Cpu, Plus, Search, Save, RefreshCw } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import Modal, { ModalBody, ModalFooter } from '../../components/common/Modal.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';

function getTodayKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

export default function HatcherySetterLoadingPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';
  const canCreate = hasPermission('hatchery_incubation.create');

  const [loadings, setLoadings] = useState([]);
  const [batches, setBatches] = useState([]);
  const [machines, setMachines] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    branchId: '',
    batch: '',
    setterMachine: '',
    loadingDate: getTodayKey(),
    loadingTime: '09:00',
    trolleyCode: '',
    traysLoaded: '0',
    eggsLoaded: '',
    operatorEmployee: '',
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
      const [loadRes, batchRes, capRes, lookupRes] = await Promise.all([
        hatcheryApi.setterLoadings.list(companyId, { branchId: branchQueryParam, search }),
        hatcheryApi.batches.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({})),
        hatcheryApi.batches.getMachineCapacity(companyId, { branchId: branchQueryParam }).catch(() => ({})),
        hatcheryApi.getLookups(companyId, { branchId: branchQueryParam }).catch(() => ({})),
      ]);
      setLoadings(loadRes?.loadings || []);
      setBatches(batchRes?.batches || []);
      setMachines((capRes?.machines || []).filter((m) => m.machineType === 'Setter'));
      setEmployees(lookupRes?.employees || []);
    } catch (err) {
      setError(err?.message || 'Failed to load Setter Loadings.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, branchQueryParam, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const eligibleBatches = useMemo(
    () =>
      batches.filter(
        (b) =>
          (!form.branchId || String(b.branch?._id || b.branch) === String(form.branchId)) &&
          ['Ready for Setting', 'In Setter'].includes(b.lifecycleStatus) &&
          Number(b.totalEggsSet) - Number(b.eggsLoadedInSetter || 0) > 0
      ),
    [batches, form.branchId]
  );

  const selectedBatchDoc = useMemo(
    () => batches.find((b) => String(b._id) === String(form.batch)) || null,
    [batches, form.batch]
  );
  const selectedMachineDoc = useMemo(
    () => machines.find((m) => String(m._id) === String(form.setterMachine)) || null,
    [machines, form.setterMachine]
  );

  const openCreateModal = () => {
    const defaultBr = activeBranchId || authorizedBranches?.[0]?._id || '';
    setFormError('');
    setForm({
      branchId: defaultBr,
      batch: '',
      setterMachine: '',
      loadingDate: getTodayKey(),
      loadingTime: '09:00',
      trolleyCode: '',
      traysLoaded: '0',
      eggsLoaded: '',
      operatorEmployee: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!form.branchId || !form.batch || !form.setterMachine || !form.operatorEmployee) {
      return setFormError('Branch, Batch, Setter Machine, and Operator are required.');
    }
    const eggsQty = Number(form.eggsLoaded);
    if (!Number.isInteger(eggsQty) || eggsQty < 1) {
      return setFormError('Loaded egg quantity must be a positive integer.');
    }
    if (selectedBatchDoc) {
      const rem = Number(selectedBatchDoc.totalEggsSet) - Number(selectedBatchDoc.eggsLoadedInSetter || 0);
      if (eggsQty > rem) {
        return setFormError(`Loaded eggs (${eggsQty}) exceed remaining unloaded quantity (${rem}) on batch ${selectedBatchDoc.batchNumber}.`);
      }
    }
    if (selectedMachineDoc && eggsQty > Number(selectedMachineDoc.availableCapacity)) {
      return setFormError(`Loaded eggs (${eggsQty}) exceed available capacity (${selectedMachineDoc.availableCapacity}) in Setter ${selectedMachineDoc.machineCode}.`);
    }

    setSaving(true);
    try {
      await hatcheryApi.setterLoadings.create(companyId, {
        branchId: form.branchId,
        batch: form.batch,
        setterMachine: form.setterMachine,
        loadingDate: form.loadingDate,
        loadingTime: form.loadingTime,
        trolleyCode: form.trolleyCode.trim(),
        traysLoaded: Number(form.traysLoaded || 0),
        eggsLoaded: eggsQty,
        operatorEmployee: form.operatorEmployee,
        remarks: form.remarks.trim(),
      });
      notify.success('Setter loading recorded and batch status updated.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to record setter loading.');
    } finally {
      setSaving(false);
    }
  };

  const branchMachines = useMemo(
    () => machines.filter((m) => !form.branchId || String(m.branch) === String(form.branchId)),
    [machines, form.branchId]
  );
  const branchEmployees = useMemo(
    () => employees.filter((emp) => !emp.branchId || !form.branchId || String(emp.branchId) === String(form.branchId)),
    [employees, form.branchId]
  );

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Cpu size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Setter Loading & Tray Allocation</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Load incubation batch eggs into active Setter machines with capacity & tray validation.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData}><RefreshCw size={15} /></button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /><span>Load Setter</span>
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', gap: '0.75rem' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input type="text" className="form-control" style={{ paddingLeft: '2.2rem' }} placeholder="Search loading #, trolley..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading setter loadings..." />
      ) : loadings.length === 0 ? (
        <EmptyState title="No Setter Loadings" message="Select a batch in Ready for Setting / In Setter status to load eggs into a Setter machine." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Loading #</th>
                <th>Batch #</th>
                <th>Date & Time</th>
                <th>Setter Machine</th>
                <th>Trolley / Trays</th>
                <th style={{ textAlign: 'right' }}>Eggs Loaded</th>
                <th>Operator</th>
              </tr>
            </thead>
            <tbody>
              {loadings.map((l) => (
                <tr key={l._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{l.loadingNumber}</td>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{l.batch?.batchNumber || '—'}</td>
                  <td>{l.loadingDateKey} {l.loadingTime}</td>
                  <td>{l.setterMachine ? `${l.setterMachine.machineName} (${l.setterMachine.machineCode})` : '—'}</td>
                  <td>{l.trolleyCode || '—'} / {l.traysLoaded || 0} trays</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>{formatInt(l.eggsLoaded)}</td>
                  <td>{l.operatorEmployee ? `${l.operatorEmployee.fullName} (${l.operatorEmployee.employeeCode})` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Setter Loading" size="lg">
        <form onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {formError && <ErrorBanner message={formError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select className="form-control" value={form.branchId} disabled={Boolean(activeBranchId)} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value, batch: '', setterMachine: '' }))} required>
                  <option value="">Select Branch...</option>
                  {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">Incubation Batch *</label>
                <select
                  className="form-control"
                  value={form.batch}
                  onChange={(e) => {
                    const bId = e.target.value;
                    const bDoc = batches.find((b) => String(b._id) === String(bId));
                    const rem = bDoc ? Number(bDoc.totalEggsSet) - Number(bDoc.eggsLoadedInSetter || 0) : '';
                    setForm((p) => ({
                      ...p,
                      batch: bId,
                      setterMachine: bDoc?.setterMachine?._id || bDoc?.setterMachine || p.setterMachine,
                      eggsLoaded: rem !== '' ? String(rem) : '',
                    }));
                  }}
                  required
                >
                  <option value="">Select Eligible Batch...</option>
                  {eligibleBatches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.batchNumber} | {b.lifecycleStatus} | Remaining to load: {formatInt(Number(b.totalEggsSet) - Number(b.eggsLoadedInSetter || 0))} / {formatInt(b.totalEggsSet)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">Active Setter Machine *</label>
                <select className="form-control" value={form.setterMachine} onChange={(e) => setForm((p) => ({ ...p, setterMachine: e.target.value }))} required>
                  <option value="">Select Setter Machine...</option>
                  {branchMachines.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.machineName} ({m.machineCode}) — Available: {formatInt(m.availableCapacity)} / {formatInt(m.eggCapacity)} eggs
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Loading Date *</label><input type="date" className="form-control" value={form.loadingDate} onChange={(e) => setForm((p) => ({ ...p, loadingDate: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Loading Time *</label><input type="time" className="form-control" value={form.loadingTime} onChange={(e) => setForm((p) => ({ ...p, loadingTime: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Eggs Loaded *</label><input type="number" min={1} step={1} className="form-control" value={form.eggsLoaded} onChange={(e) => setForm((p) => ({ ...p, eggsLoaded: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Trays Loaded</label><input type="number" min={0} step={1} className="form-control" value={form.traysLoaded} onChange={(e) => setForm((p) => ({ ...p, traysLoaded: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Trolley / Rack Ref</label><input type="text" className="form-control" value={form.trolleyCode} onChange={(e) => setForm((p) => ({ ...p, trolleyCode: e.target.value }))} placeholder="e.g. TRL-A1" /></div>
              <div className="form-group">
                <label className="form-label">Assigned Operator *</label>
                <select className="form-control" value={form.operatorEmployee} onChange={(e) => setForm((p) => ({ ...p, operatorEmployee: e.target.value }))} required>
                  <option value="">Select Operator...</option>
                  {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
            </div>
            <div className="form-group"><label className="form-label">Remarks</label><textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} /></div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Loading...' : 'Save Setter Loading'}</span></button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
