import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { ArrowRightLeft, Plus, Search, Save, RefreshCw } from 'lucide-react';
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

export default function HatcheryHatcherTransferPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';
  const canCreate = hasPermission('hatchery_incubation.create');

  const [transfers, setTransfers] = useState([]);
  const [batches, setBatches] = useState([]);
  const [hatchers, setHatchers] = useState([]);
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
    targetHatcherMachine: '',
    transferDate: getTodayKey(),
    transferTime: '10:00',
    eggsTransferred: '',
    basketsUsed: '0',
    operatorEmployee: '',
    markInHatcher: false,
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
      const [trRes, batchRes, capRes, lookupRes] = await Promise.all([
        hatcheryApi.hatcherTransfers.list(companyId, { branchId: branchQueryParam, search }),
        hatcheryApi.batches.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({})),
        hatcheryApi.batches.getMachineCapacity(companyId, { branchId: branchQueryParam }).catch(() => ({})),
        hatcheryApi.getLookups(companyId, { branchId: branchQueryParam }).catch(() => ({})),
      ]);
      setTransfers(trRes?.transfers || []);
      setBatches(batchRes?.batches || []);
      setHatchers((capRes?.machines || []).filter((m) => m.machineType === 'Hatcher'));
      setEmployees(lookupRes?.employees || []);
    } catch (err) {
      setError(err?.message || 'Failed to load Hatcher Transfers.');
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
          ['Ready for Transfer', 'Transferred to Hatcher'].includes(b.lifecycleStatus) &&
          Number(b.fertileEggs || 0) - Number(b.eggsTransferredToHatcher || 0) > 0
      ),
    [batches, form.branchId]
  );

  const selectedBatchDoc = useMemo(
    () => batches.find((b) => String(b._id) === String(form.batch)) || null,
    [batches, form.batch]
  );
  const selectedHatcherDoc = useMemo(
    () => hatchers.find((m) => String(m._id) === String(form.targetHatcherMachine)) || null,
    [hatchers, form.targetHatcherMachine]
  );

  const openCreateModal = () => {
    const defaultBr = activeBranchId || authorizedBranches?.[0]?._id || '';
    setFormError('');
    setForm({
      branchId: defaultBr,
      batch: '',
      targetHatcherMachine: '',
      transferDate: getTodayKey(),
      transferTime: '10:00',
      eggsTransferred: '',
      basketsUsed: '0',
      operatorEmployee: '',
      markInHatcher: false,
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!form.branchId || !form.batch || !form.targetHatcherMachine || !form.operatorEmployee) {
      return setFormError('Branch, Batch, Target Hatcher Machine, and Operator are required.');
    }
    const qty = Number(form.eggsTransferred);
    if (!Number.isInteger(qty) || qty < 1) {
      return setFormError('Transferred egg quantity must be a positive integer.');
    }
    if (selectedBatchDoc) {
      const rem = Number(selectedBatchDoc.fertileEggs || 0) - Number(selectedBatchDoc.eggsTransferredToHatcher || 0);
      if (qty > rem) {
        return setFormError(`Transferred eggs (${qty}) exceed available viable fertile quantity (${rem}).`);
      }
    }
    if (selectedHatcherDoc && qty > Number(selectedHatcherDoc.availableCapacity)) {
      return setFormError(`Transferred eggs (${qty}) exceed available Hatcher capacity (${selectedHatcherDoc.availableCapacity}).`);
    }

    setSaving(true);
    try {
      await hatcheryApi.hatcherTransfers.create(companyId, {
        branchId: form.branchId,
        batch: form.batch,
        targetHatcherMachine: form.targetHatcherMachine,
        transferDate: form.transferDate,
        transferTime: form.transferTime,
        eggsTransferred: qty,
        basketsUsed: Number(form.basketsUsed || 0),
        operatorEmployee: form.operatorEmployee,
        markInHatcher: form.markInHatcher,
        remarks: form.remarks.trim(),
      });
      notify.success('Hatcher transfer recorded with Setter -> Hatcher traceability.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to record hatcher transfer.');
    } finally {
      setSaving(false);
    }
  };

  const branchHatchers = useMemo(
    () => hatchers.filter((m) => !form.branchId || String(m.branch) === String(form.branchId)),
    [hatchers, form.branchId]
  );
  const branchEmployees = useMemo(
    () => employees.filter((emp) => !emp.branchId || !form.branchId || String(emp.branchId) === String(form.branchId)),
    [employees, form.branchId]
  );

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <ArrowRightLeft size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Hatcher Transfer</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Transfer viable fertile eggs from Setter to Hatcher machines for Ready-for-Transfer batches.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData}><RefreshCw size={15} /></button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /><span>Transfer to Hatcher</span>
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', gap: '0.75rem' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input type="text" className="form-control" style={{ paddingLeft: '2.2rem' }} placeholder="Search transfer #, remarks..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading hatcher transfers..." />
      ) : transfers.length === 0 ? (
        <EmptyState title="No Hatcher Transfers" message="Batches must complete Candling and be marked Ready for Transfer before Hatcher Transfer." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Transfer #</th>
                <th>Batch #</th>
                <th>Date & Time</th>
                <th>Setter → Hatcher Traceability</th>
                <th style={{ textAlign: 'right' }}>Baskets</th>
                <th style={{ textAlign: 'right' }}>Eggs Transferred</th>
                <th>Operator</th>
              </tr>
            </thead>
            <tbody>
              {transfers.map((t) => (
                <tr key={t._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{t.transferNumber}</td>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{t.batch?.batchNumber || '—'}</td>
                  <td>{t.transferDateKey} {t.transferTime}</td>
                  <td>{t.sourceSetterMachine?.machineCode || '—'} → <strong>{t.targetHatcherMachine ? `${t.targetHatcherMachine.machineName} (${t.targetHatcherMachine.machineCode})` : '—'}</strong></td>
                  <td style={{ textAlign: 'right' }}>{t.basketsUsed || 0}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(t.eggsTransferred)}</td>
                  <td>{t.operatorEmployee ? t.operatorEmployee.fullName : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Hatcher Transfer" size="lg">
        <form onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {formError && <ErrorBanner message={formError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select className="form-control" value={form.branchId} disabled={Boolean(activeBranchId)} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value, batch: '', targetHatcherMachine: '' }))} required>
                  <option value="">Select Branch...</option>
                  {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">Batch (Ready for Transfer) *</label>
                <select
                  className="form-control"
                  value={form.batch}
                  onChange={(e) => {
                    const bId = e.target.value;
                    const bDoc = batches.find((b) => String(b._id) === String(bId));
                    const rem = bDoc ? Number(bDoc.fertileEggs || 0) - Number(bDoc.eggsTransferredToHatcher || 0) : '';
                    setForm((p) => ({ ...p, batch: bId, eggsTransferred: rem !== '' ? String(rem) : '' }));
                  }}
                  required
                >
                  <option value="">Select Eligible Batch...</option>
                  {eligibleBatches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.batchNumber} | Viable Fertile Balance: {formatInt(Number(b.fertileEggs || 0) - Number(b.eggsTransferredToHatcher || 0))} eggs
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">Target Hatcher Machine *</label>
                <select className="form-control" value={form.targetHatcherMachine} onChange={(e) => setForm((p) => ({ ...p, targetHatcherMachine: e.target.value }))} required>
                  <option value="">Select Hatcher Machine...</option>
                  {branchHatchers.map((m) => (
                    <option key={m._id} value={m._id}>
                      {m.machineName} ({m.machineCode}) — Available: {formatInt(m.availableCapacity)} / {formatInt(m.eggCapacity)} eggs
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Transfer Date *</label><input type="date" className="form-control" value={form.transferDate} onChange={(e) => setForm((p) => ({ ...p, transferDate: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Transfer Time *</label><input type="time" className="form-control" value={form.transferTime} onChange={(e) => setForm((p) => ({ ...p, transferTime: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Eggs Transferred *</label><input type="number" min={1} step={1} className="form-control" value={form.eggsTransferred} onChange={(e) => setForm((p) => ({ ...p, eggsTransferred: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Hatch Baskets Used</label><input type="number" min={0} step={1} className="form-control" value={form.basketsUsed} onChange={(e) => setForm((p) => ({ ...p, basketsUsed: e.target.value }))} /></div>
              <div className="form-group">
                <label className="form-label">Transfer Operator *</label>
                <select className="form-control" value={form.operatorEmployee} onChange={(e) => setForm((p) => ({ ...p, operatorEmployee: e.target.value }))} required>
                  <option value="">Select Operator...</option>
                  {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
              <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', paddingTop: '1.5rem' }}>
                <input id="markInHatcherChk" type="checkbox" checked={form.markInHatcher} onChange={(e) => setForm((p) => ({ ...p, markInHatcher: e.target.checked }))} />
                <label htmlFor="markInHatcherChk" style={{ margin: 0, cursor: 'pointer' }}>Immediately transition batch to In Hatcher</label>
              </div>
            </div>
            <div className="form-group"><label className="form-label">Remarks</label><textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} /></div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Saving...' : 'Confirm Hatcher Transfer'}</span></button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
