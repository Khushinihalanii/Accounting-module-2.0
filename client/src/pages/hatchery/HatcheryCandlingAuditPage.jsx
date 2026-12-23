import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Eye, Plus, Search, Save, RefreshCw, AlertTriangle } from 'lucide-react';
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

export default function HatcheryCandlingAuditPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';
  const canCreate = hasPermission('hatchery_candling.create');

  const [audits, setAudits] = useState([]);
  const [batches, setBatches] = useState([]);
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
    candlingDate: getTodayKey(),
    eggsInspected: '',
    fertileEggs: '',
    infertileClearEggs: '0',
    earlyDeadEggs: '0',
    rottenExplodedEggs: '0',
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
      const [audRes, batchRes, lookupRes] = await Promise.all([
        hatcheryApi.candlingAudits.list(companyId, { branchId: branchQueryParam, search }),
        hatcheryApi.batches.list(companyId, { branchId: branchQueryParam, lifecycleStatus: 'In Setter', limit: 100 }).catch(() => ({})),
        hatcheryApi.getLookups(companyId, { branchId: branchQueryParam }).catch(() => ({})),
      ]);
      setAudits(audRes?.audits || []);
      setBatches(batchRes?.batches || []);
      setEmployees(lookupRes?.employees || []);
    } catch (err) {
      setError(err?.message || 'Failed to load candling audits.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, branchQueryParam, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedBatchDoc = useMemo(
    () => batches.find((b) => String(b._id) === String(form.batch)) || null,
    [batches, form.batch]
  );

  const reconciliation = useMemo(() => {
    const inspected = Number(form.eggsInspected || 0);
    const fertile = Number(form.fertileEggs || 0);
    const clear = Number(form.infertileClearEggs || 0);
    const earlyDead = Number(form.earlyDeadEggs || 0);
    const rotten = Number(form.rottenExplodedEggs || 0);
    const catSum = fertile + clear + earlyDead + rotten;
    const fertilityPct = inspected > 0 ? ((fertile / inspected) * 100).toFixed(2) : '0.00';
    const maxAllowed = selectedBatchDoc ? Number(selectedBatchDoc.eggsLoadedInSetter || 0) : null;
    return {
      inspected,
      catSum,
      diff: inspected - catSum,
      fertilityPct,
      exceedsBatch: maxAllowed !== null && inspected > maxAllowed,
      maxAllowed,
    };
  }, [form, selectedBatchDoc]);

  const openCreateModal = () => {
    const defaultBr = activeBranchId || authorizedBranches?.[0]?._id || '';
    setFormError('');
    setForm({
      branchId: defaultBr,
      batch: '',
      candlingDate: getTodayKey(),
      eggsInspected: '',
      fertileEggs: '',
      infertileClearEggs: '0',
      earlyDeadEggs: '0',
      rottenExplodedEggs: '0',
      performedByEmployee: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!form.branchId || !form.batch || !form.performedByEmployee) {
      return setFormError('Branch, Batch (In Setter), and Performed By are required.');
    }
    if (reconciliation.inspected <= 0) return setFormError('Eggs inspected must be greater than zero.');
    if (reconciliation.diff !== 0) {
      return setFormError(`Category totals (${reconciliation.catSum}) must equal Eggs Inspected (${reconciliation.inspected}).`);
    }
    if (reconciliation.exceedsBatch) {
      return setFormError(`Eggs inspected (${reconciliation.inspected}) cannot exceed eggs loaded in Setter (${reconciliation.maxAllowed}).`);
    }

    setSaving(true);
    try {
      await hatcheryApi.candlingAudits.create(companyId, {
        branchId: form.branchId,
        batch: form.batch,
        candlingDate: form.candlingDate,
        eggsInspected: Number(form.eggsInspected),
        fertileEggs: Number(form.fertileEggs),
        infertileClearEggs: Number(form.infertileClearEggs || 0),
        earlyDeadEggs: Number(form.earlyDeadEggs || 0),
        rottenExplodedEggs: Number(form.rottenExplodedEggs || 0),
        performedByEmployee: form.performedByEmployee,
        remarks: form.remarks.trim(),
      });
      notify.success('Candling audit saved; batch moved to Candling Completed.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to save candling audit.');
    } finally {
      setSaving(false);
    }
  };

  const branchBatches = useMemo(
    () => batches.filter((b) => !form.branchId || String(b.branch?._id || b.branch) === String(form.branchId)),
    [batches, form.branchId]
  );
  const branchEmployees = useMemo(
    () => employees.filter((emp) => !emp.branchId || !form.branchId || String(emp.branchId) === String(form.branchId)),
    [employees, form.branchId]
  );

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Eye size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Egg Candling & Fertility Audit</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Audit fertility %, clear eggs, early dead, and rotten/exploded losses for batches in Setter.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData}><RefreshCw size={15} /></button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /><span>Record Candling Audit</span>
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', gap: '0.75rem' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input type="text" className="form-control" style={{ paddingLeft: '2.2rem' }} placeholder="Search audit #, remarks..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading candling audits..." />
      ) : audits.length === 0 ? (
        <EmptyState title="No Candling Audits" message="Only batches in 'In Setter' stage are eligible for Candling & Fertility Audit." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Audit #</th>
                <th>Batch #</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Inspected</th>
                <th style={{ textAlign: 'right' }}>Fertile</th>
                <th style={{ textAlign: 'right' }}>Fertility %</th>
                <th style={{ textAlign: 'right' }}>Clear / Early Dead / Rotten</th>
                <th>Performed By</th>
              </tr>
            </thead>
            <tbody>
              {audits.map((a) => (
                <tr key={a._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{a.auditNumber}</td>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{a.batch?.batchNumber || '—'}</td>
                  <td>{a.candlingDateKey}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInt(a.eggsInspected)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(a.fertileEggs)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#2563eb' }}>{a.fertilityPct}%</td>
                  <td style={{ textAlign: 'right' }}>{a.infertileClearEggs} / {a.earlyDeadEggs} / {a.rottenExplodedEggs}</td>
                  <td>{a.performedByEmployee ? a.performedByEmployee.fullName : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Candling & Fertility Audit" size="lg">
        <form onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {formError && <ErrorBanner message={formError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select className="form-control" value={form.branchId} disabled={Boolean(activeBranchId)} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value, batch: '' }))} required>
                  <option value="">Select Branch...</option>
                  {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
              </div>
              <div className="form-group" style={{ gridColumn: 'span 2' }}>
                <label className="form-label">Batch (In Setter) *</label>
                <select
                  className="form-control"
                  value={form.batch}
                  onChange={(e) => {
                    const bId = e.target.value;
                    const bDoc = batches.find((b) => String(b._id) === String(bId));
                    setForm((p) => ({ ...p, batch: bId, eggsInspected: bDoc ? String(bDoc.eggsLoadedInSetter) : '' }));
                  }}
                  required
                >
                  <option value="">Select Batch in Setter...</option>
                  {branchBatches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.batchNumber} — Loaded: {formatInt(b.eggsLoadedInSetter)} eggs
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Candling Date *</label><input type="date" className="form-control" value={form.candlingDate} onChange={(e) => setForm((p) => ({ ...p, candlingDate: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Eggs Inspected *</label><input type="number" min={1} step={1} className="form-control" value={form.eggsInspected} onChange={(e) => setForm((p) => ({ ...p, eggsInspected: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Fertile Eggs *</label><input type="number" min={0} step={1} className="form-control" value={form.fertileEggs} onChange={(e) => setForm((p) => ({ ...p, fertileEggs: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Infertile / Clear Eggs</label><input type="number" min={0} step={1} className="form-control" value={form.infertileClearEggs} onChange={(e) => setForm((p) => ({ ...p, infertileClearEggs: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Early Dead Eggs</label><input type="number" min={0} step={1} className="form-control" value={form.earlyDeadEggs} onChange={(e) => setForm((p) => ({ ...p, earlyDeadEggs: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Rotten / Exploded Eggs</label><input type="number" min={0} step={1} className="form-control" value={form.rottenExplodedEggs} onChange={(e) => setForm((p) => ({ ...p, rottenExplodedEggs: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Calculated Fertility %</label><input type="text" className="form-control" value={`${reconciliation.fertilityPct}%`} disabled style={{ fontWeight: 700, color: '#047857', background: '#ecfdf5' }} /></div>
              <div className="form-group">
                <label className="form-label">Performed By *</label>
                <select className="form-control" value={form.performedByEmployee} onChange={(e) => setForm((p) => ({ ...p, performedByEmployee: e.target.value }))} required>
                  <option value="">Select Employee...</option>
                  {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
            </div>

            {form.eggsInspected !== '' && (
              <div style={{ padding: '0.6rem 0.85rem', borderRadius: '6px', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.5rem', background: reconciliation.diff === 0 && !reconciliation.exceedsBatch ? '#ecfdf5' : '#fef2f2', border: `1px solid ${reconciliation.diff === 0 && !reconciliation.exceedsBatch ? '#a7f3d0' : '#fecaca'}`, color: reconciliation.diff === 0 && !reconciliation.exceedsBatch ? '#047857' : '#b91c1c' }}>
                <AlertTriangle size={15} />
                <span>
                  {reconciliation.exceedsBatch
                    ? `Inspected (${reconciliation.inspected}) exceeds loaded eggs (${reconciliation.maxAllowed}).`
                    : reconciliation.diff === 0
                      ? `Reconciled (${reconciliation.catSum} = ${reconciliation.inspected}). Fertility: ${reconciliation.fertilityPct}%.`
                      : `Mismatch: Categories sum (${reconciliation.catSum}) differs from Inspected (${reconciliation.inspected}) by ${reconciliation.diff}.`}
                </span>
              </div>
            )}

            <div className="form-group"><label className="form-label">Remarks</label><textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} /></div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Saving...' : 'Save Candling Audit'}</span></button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
