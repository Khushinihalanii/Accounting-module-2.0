import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Layers,
  Plus,
  Search,
  Eye,
  Trash2,
  Save,
  RefreshCw,
  ArrowRight,
  PlusCircle,
  MinusCircle,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { hatcheryApi } from '../../api/hatchery.js';
import Modal, { ModalBody, ModalFooter } from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';

const LIFECYCLE_COLORS = {
  'Ready for Setting': { bg: '#fffbeb', color: '#b45309' },
  'In Setter': { bg: '#eff6ff', color: '#1d4ed8' },
  'Candling Completed': { bg: '#f3e8ff', color: '#7e22ce' },
  'Ready for Transfer': { bg: '#fef3c7', color: '#92400e' },
  'Transferred to Hatcher': { bg: '#dcfce7', color: '#166534' },
  'In Hatcher': { bg: '#ecfdf5', color: '#047857' },
};

function getTodayKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

export default function HatcheryIncubationBatchesPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';

  const canCreate = hasPermission('hatchery_incubation.create');
  const canUpdate = hasPermission('hatchery_incubation.update') || hasPermission('hatchery_incubation.approve');
  const canDelete = hasPermission('hatchery_incubation.delete');

  const [batches, setBatches] = useState([]);
  const [stats, setStats] = useState({ total: 0, totalEggsSet: 0, byStatus: {} });
  const [eligibleGradings, setEligibleGradings] = useState([]);
  const [machines, setMachines] = useState([]);
  const [settings, setSettings] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [form, setForm] = useState({
    batchNumber: '',
    batchName: '',
    branchId: '',
    settingDate: getTodayKey(),
    settingTime: '08:00',
    setterMachine: '',
    incubationSetting: '',
    remarks: '',
    sources: [{ eggGrading: '', eggsAllocated: '' }],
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
      const [batchRes, machRes, setRes] = await Promise.all([
        hatcheryApi.batches.list(companyId, {
          branchId: branchQueryParam,
          search,
          lifecycleStatus: statusFilter,
        }),
        hatcheryApi.listMachines(companyId, { branchId: branchQueryParam, status: 'active', limit: 100 }).catch(() => ({})),
        hatcheryApi.listIncubationSettings(companyId, { branchId: branchQueryParam, status: 'active', limit: 100 }).catch(() => ({})),
      ]);
      setBatches(batchRes?.batches || []);
      setStats(batchRes?.stats || { total: 0, totalEggsSet: 0, byStatus: {} });
      setMachines(machRes?.machines || []);
      setSettings(setRes?.settings || []);
    } catch (err) {
      setError(err?.message || 'Failed to load Incubation Batches.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, branchQueryParam, search, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const loadBranchGradingsAndCode = async (brId) => {
    if (!companyId || !brId) return;
    setLoadingCode(true);
    try {
      const [codeRes, grdRes] = await Promise.all([
        hatcheryApi.batches.getNextCode(companyId, { branchId: brId }),
        hatcheryApi.batches.listEligibleGradings(companyId, { branchId: brId }),
      ]);
      setForm((p) => ({ ...p, batchNumber: codeRes?.code || '' }));
      setEligibleGradings(grdRes?.gradings || []);
    } catch {
      setEligibleGradings([]);
    } finally {
      setLoadingCode(false);
    }
  };

  const openCreateModal = async () => {
    const defaultBr = activeBranchId || authorizedBranches?.[0]?._id || '';
    const defaultSetters = machines.filter((m) => m.machineType === 'Setter' && (!defaultBr || String(m.branch?._id || m.branch) === String(defaultBr)));
    const defaultProfile = settings.find((s) => (!defaultBr || String(s.branch?._id || s.branch) === String(defaultBr)) && s.isDefault) || settings[0];
    setFormError('');
    setForm({
      batchNumber: '',
      batchName: '',
      branchId: defaultBr,
      settingDate: getTodayKey(),
      settingTime: '08:00',
      setterMachine: defaultSetters[0]?._id || '',
      incubationSetting: defaultProfile?._id || '',
      remarks: '',
      sources: [{ eggGrading: '', eggsAllocated: '' }],
    });
    setModalOpen(true);
    if (defaultBr) await loadBranchGradingsAndCode(defaultBr);
  };

  const totalEggsSetCalc = useMemo(
    () => form.sources.reduce((acc, s) => acc + Math.max(0, Number(s.eggsAllocated || 0)), 0),
    [form.sources]
  );

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!form.branchId) return setFormError('Branch is required.');
    if (!form.setterMachine) return setFormError('Planned Setter machine is required.');

    const cleanSources = [];
    const seen = new Set();
    for (const row of form.sources) {
      if (!row.eggGrading) return setFormError('Select an eligible approved Egg Grading for every source row.');
      if (seen.has(row.eggGrading)) return setFormError('Duplicate Egg Grading source in batch allocation.');
      seen.add(row.eggGrading);
      const qty = Number(row.eggsAllocated);
      if (!Number.isInteger(qty) || qty < 1) return setFormError('Each source allocation must be a positive whole integer.');
      const matched = eligibleGradings.find((g) => String(g._id) === String(row.eggGrading));
      if (matched && qty > Number(matched.remainingSettableEggs)) {
        return setFormError(`Allocated eggs (${qty}) exceed available balance (${matched.remainingSettableEggs}) on ${matched.gradingNumber}.`);
      }
      cleanSources.push({ eggGrading: row.eggGrading, eggsAllocated: qty });
    }

    setSaving(true);
    try {
      await hatcheryApi.batches.create(companyId, {
        branchId: form.branchId,
        batchName: form.batchName.trim(),
        settingDate: form.settingDate,
        settingTime: form.settingTime,
        setterMachine: form.setterMachine,
        incubationSetting: form.incubationSetting || null,
        sources: cleanSources,
        totalEggsSet: totalEggsSetCalc,
        remarks: form.remarks.trim(),
      });
      notify.success('Incubation Batch created and linked to Operational Batch & Cost Centre.');
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to create Incubation Batch.');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceLifecycle = async (batch, nextStatus) => {
    try {
      await hatcheryApi.batches.transitionLifecycle(companyId, batch._id, nextStatus);
      notify.success(`Batch ${batch.batchNumber} moved to ${nextStatus}.`);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Unable to transition lifecycle.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await hatcheryApi.batches.remove(companyId, deleteTarget._id);
      notify.success(`Deleted batch ${deleteTarget.batchNumber}.`);
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete incubation batch.');
    } finally {
      setDeleting(false);
    }
  };

  const branchSetters = useMemo(
    () => machines.filter((m) => m.machineType === 'Setter' && (!form.branchId || String(m.branch?._id || m.branch) === String(form.branchId))),
    [machines, form.branchId]
  );
  const branchSettings = useMemo(
    () => settings.filter((s) => !form.branchId || String(s.branch?._id || s.branch) === String(form.branchId)),
    [settings, form.branchId]
  );

  return (
    <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Layers size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Incubation Batches</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Central incubation batch connecting graded egg lots through Setter Loading, Candling, and Hatcher Transfer.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData}><RefreshCw size={15} /></button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /><span>Create Incubation Batch</span>
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Total Batches</div><div style={{ fontSize: '1.25rem', fontWeight: 700 }}>{stats.total}</div></div>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Total Eggs Set</div><div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#2563eb' }}>{formatInt(stats.totalEggsSet)}</div></div>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>In Setter</div><div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1d4ed8' }}>{stats.byStatus?.['In Setter'] || 0}</div></div>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Ready for Transfer</div><div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#92400e' }}>{stats.byStatus?.['Ready for Transfer'] || 0}</div></div>
        <div className="card" style={{ padding: '0.8rem 1rem' }}><div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Transferred / In Hatcher</div><div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#047857' }}>{(stats.byStatus?.['Transferred to Hatcher'] || 0) + (stats.byStatus?.['In Hatcher'] || 0)}</div></div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 240px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
          <input type="text" className="form-control" style={{ paddingLeft: '2.2rem' }} placeholder="Search batch #, name..." value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <select className="form-control" style={{ width: '210px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Lifecycle Stages</option>
          {Object.keys(LIFECYCLE_COLORS).map((st) => <option key={st} value={st}>{st}</option>)}
        </select>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading incubation batches..." />
      ) : batches.length === 0 ? (
        <EmptyState title="No Incubation Batches" message="Allocate approved settable egg gradings into an Incubation Batch to start incubation." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Batch #</th>
                <th>Setting Date</th>
                <th>Setter / Hatcher</th>
                <th style={{ textAlign: 'right' }}>Eggs Set / Loaded</th>
                <th style={{ textAlign: 'right' }}>Fertile (%)</th>
                <th style={{ textAlign: 'right' }}>Transferred</th>
                <th>Expected C / T / H</th>
                <th>Lifecycle Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {batches.map((b) => {
                const badge = LIFECYCLE_COLORS[b.lifecycleStatus] || { bg: '#f1f5f9', color: '#475569' };
                return (
                  <tr key={b._id}>
                    <td>
                      <Link to={`/hatchery/batches/${b._id}`} style={{ fontWeight: 700, fontFamily: 'monospace', color: '#2563eb', textDecoration: 'none' }}>
                        {b.batchNumber}
                      </Link>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>{b.branch ? `${b.branch.name} (${b.branch.code})` : ''}</div>
                    </td>
                    <td>{b.settingDateKey} {b.settingTime}</td>
                    <td>
                      <div>Setter: {b.setterMachine?.machineCode || '—'}</div>
                      {b.hatcherMachine && <div style={{ fontSize: '0.74rem', color: '#047857' }}>Hatcher: {b.hatcherMachine.machineCode}</div>}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInt(b.totalEggsSet)} / {formatInt(b.eggsLoadedInSetter)}</td>
                    <td style={{ textAlign: 'right' }}>{b.totalCandledEggs > 0 ? `${formatInt(b.fertileEggs)} (${b.fertilityPct}%)` : '—'}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatInt(b.eggsTransferredToHatcher)}</td>
                    <td style={{ fontSize: '0.76rem', color: '#475569' }}>
                      <div>C: {b.expectedCandlingDateKey}</div>
                      <div>T: {b.expectedTransferDateKey} | H: {b.expectedHatchDateKey}</div>
                    </td>
                    <td>
                      <span style={{ padding: '0.18rem 0.55rem', borderRadius: '999px', fontSize: '0.74rem', fontWeight: 600, background: badge.bg, color: badge.color, whiteSpace: 'nowrap' }}>
                        {b.lifecycleStatus}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem' }}>
                        <Link to={`/hatchery/batches/${b._id}`} className="btn-icon" title="View Batch Lifecycle & Reconciliation"><Eye size={15} /></Link>
                        {canUpdate && b.lifecycleStatus === 'Candling Completed' && (
                          <button type="button" className="btn-icon" title="Mark Ready for Transfer" onClick={() => handleAdvanceLifecycle(b, 'Ready for Transfer')}>
                            <ArrowRight size={15} color="#92400e" />
                          </button>
                        )}
                        {canUpdate && b.lifecycleStatus === 'Transferred to Hatcher' && (
                          <button type="button" className="btn-icon" title="Mark In Hatcher" onClick={() => handleAdvanceLifecycle(b, 'In Hatcher')}>
                            <ArrowRight size={15} color="#047857" />
                          </button>
                        )}
                        {canDelete && b.lifecycleStatus === 'Ready for Setting' && (
                          <button type="button" className="btn-icon" title="Delete" onClick={() => setDeleteTarget(b)}><Trash2 size={15} /></button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Incubation Batch" size="lg">
        <form onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
            {formError && <ErrorBanner message={formError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.8rem' }}>
              <AutoCodeField label="Batch Number" value={form.batchNumber} onChange={(v) => setForm((p) => ({ ...p, batchNumber: v }))} loading={loadingCode} disabled placeholder="Auto-generated" />
              <div className="form-group">
                <label className="form-label">Batch Name (Optional)</label>
                <input type="text" className="form-control" value={form.batchName} onChange={(e) => setForm((p) => ({ ...p, batchName: e.target.value }))} placeholder="Auto-derived if blank" />
              </div>
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select
                  className="form-control"
                  value={form.branchId}
                  disabled={Boolean(activeBranchId)}
                  onChange={async (e) => {
                    const br = e.target.value;
                    setForm((p) => ({ ...p, branchId: br, setterMachine: '', incubationSetting: '', sources: [{ eggGrading: '', eggsAllocated: '' }] }));
                    if (br) await loadBranchGradingsAndCode(br);
                  }}
                  required
                >
                  <option value="">Select Branch...</option>
                  {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Setting Date *</label>
                <input type="date" className="form-control" value={form.settingDate} onChange={(e) => setForm((p) => ({ ...p, settingDate: e.target.value }))} required />
              </div>
              <div className="form-group">
                <label className="form-label">Setting Time</label>
                <input type="time" className="form-control" value={form.settingTime} onChange={(e) => setForm((p) => ({ ...p, settingTime: e.target.value }))} />
              </div>
              <div className="form-group">
                <label className="form-label">Primary Setter Machine *</label>
                <select className="form-control" value={form.setterMachine} onChange={(e) => setForm((p) => ({ ...p, setterMachine: e.target.value }))} required>
                  <option value="">Select Setter Machine...</option>
                  {branchSetters.map((m) => <option key={m._id} value={m._id}>{m.machineName} ({m.machineCode}) — Cap: {formatInt(m.eggCapacity)}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Incubation Settings Profile</label>
                <select className="form-control" value={form.incubationSetting} onChange={(e) => setForm((p) => ({ ...p, incubationSetting: e.target.value }))}>
                  <option value="">Auto / Branch Default</option>
                  {branchSettings.map((s) => <option key={s._id} value={s._id}>{s.settingName} ({s.settingCode})</option>)}
                </select>
              </div>
            </div>

            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: '0.85rem' }}>Source Graded Egg Lots (Total Set: {formatInt(totalEggsSetCalc)})</strong>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setForm((p) => ({ ...p, sources: [...p.sources, { eggGrading: '', eggsAllocated: '' }] }))}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                >
                  <PlusCircle size={14} /><span>Add Source Lot</span>
                </button>
              </div>
              {form.sources.map((src, idx) => (
                <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 150px auto', gap: '0.5rem', alignItems: 'center' }}>
                  <select
                    className="form-control"
                    value={src.eggGrading}
                    onChange={(e) => {
                      const gId = e.target.value;
                      const gDoc = eligibleGradings.find((g) => String(g._id) === String(gId));
                      setForm((p) => {
                        const next = [...p.sources];
                        next[idx] = { eggGrading: gId, eggsAllocated: gDoc ? String(gDoc.remainingSettableEggs) : '' };
                        return { ...p, sources: next };
                      });
                    }}
                    required
                  >
                    <option value="">Select Approved Grading Lot...</option>
                    {eligibleGradings.map((g) => (
                      <option key={g._id} value={g._id}>
                        {g.gradingNumber} ({g.eggInward?.inwardNumber || ''}) — Available Settable: {formatInt(g.remainingSettableEggs)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    step={1}
                    className="form-control"
                    placeholder="Eggs Set"
                    value={src.eggsAllocated}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((p) => {
                        const next = [...p.sources];
                        next[idx] = { ...next[idx], eggsAllocated: val };
                        return { ...p, sources: next };
                      });
                    }}
                    required
                  />
                  {form.sources.length > 1 && (
                    <button
                      type="button"
                      className="btn-icon"
                      onClick={() => setForm((p) => ({ ...p, sources: p.sources.filter((_, i) => i !== idx) }))}
                    >
                      <MinusCircle size={16} color="#b91c1c" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <div className="form-group">
              <label className="form-label">Remarks</label>
              <textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} />
            </div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Creating...' : 'Create Incubation Batch'}</span></button>
          </ModalFooter>
        </form>
      </Modal>

      <Modal isOpen={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} title="Delete Incubation Batch" size="sm">
        {deleteTarget && (
          <>
            <ModalBody><p style={{ margin: 0 }}>Delete batch <strong>{deleteTarget.batchNumber}</strong>?</p></ModalBody>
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
