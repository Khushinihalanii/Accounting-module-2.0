import React, { useState, useEffect, useMemo } from 'react';
import { Save, Layers, Cpu, PlusCircle, MinusCircle } from 'lucide-react';
import { hatcheryApi } from '../../api/hatchery.js';
import { ErrorBanner } from '../common/Feedback.jsx';

function getTodayKey() {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

function formatInt(v) {
  if (v === null || v === undefined || Number.isNaN(Number(v))) return '—';
  return Number(v).toLocaleString('en-IN');
}

export default function SetterLoadingStagePanel({
  companyId,
  branchId,
  batch,
  setterLoadings = [],
  eligibleGradingsForNewBatch = [],
  preselectedGradingId = '',
  machinesWithCapacity = [],
  incubationSettings = [],
  employees = [],
  canCreate,
  onBatchCreatedOrUpdated,
  onAdvanceStage,
  notify,
}) {
  const branchSetters = useMemo(
    () => machinesWithCapacity.filter((m) => m.machineType === 'Setter' && (!branchId || String(m.branch) === String(branchId))),
    [machinesWithCapacity, branchId]
  );
  const branchSettings = useMemo(
    () => incubationSettings.filter((s) => !branchId || String(s.branch?._id || s.branch) === String(branchId)),
    [incubationSettings, branchId]
  );
  const branchEmployees = useMemo(
    () => employees.filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [employees, branchId]
  );

  // Sub-state when creating a brand new Incubation Batch from approved Grading(s)
  const [batchForm, setBatchForm] = useState({
    batchName: '',
    settingDate: getTodayKey(),
    settingTime: '08:00',
    setterMachine: '',
    incubationSetting: '',
    remarks: '',
    sources: [{ eggGrading: '', eggsAllocated: '' }],
  });

  // Setter Loading form (used both for existing batch AND combined Create & Load!)
  const [loadForm, setLoadForm] = useState({
    setterMachine: '',
    loadingDate: getTodayKey(),
    loadingTime: '09:00',
    trolleyCode: '',
    traysLoaded: '0',
    eggsLoaded: '',
    operatorEmployee: '',
    remarks: '',
  });
  const [alsoLoadImmediately, setAlsoLoadImmediately] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setFormError('');
    if (!batch) {
      const pre = eligibleGradingsForNewBatch.find((g) => String(g._id) === String(preselectedGradingId)) || eligibleGradingsForNewBatch[0];
      const defSetter = branchSetters[0]?._id || '';
      const defProf = branchSettings.find((s) => s.isDefault)?._id || branchSettings[0]?._id || '';
      setBatchForm({
        batchName: '',
        settingDate: getTodayKey(),
        settingTime: '08:00',
        setterMachine: defSetter,
        incubationSetting: defProf,
        remarks: '',
        sources: pre
          ? [{ eggGrading: pre._id, eggsAllocated: String(pre.remainingSettableEggs || pre.settableEggs || '') }]
          : [{ eggGrading: '', eggsAllocated: '' }],
      });
      setLoadForm((p) => ({
        ...p,
        setterMachine: defSetter,
        eggsLoaded: pre ? String(pre.remainingSettableEggs || pre.settableEggs || '') : '',
      }));
    } else {
      const rem = Math.max(0, Number(batch.totalEggsSet) - Number(batch.eggsLoadedInSetter || 0));
      setLoadForm({
        setterMachine: batch.setterMachine?._id || batch.setterMachine || branchSetters[0]?._id || '',
        loadingDate: getTodayKey(),
        loadingTime: '09:00',
        trolleyCode: '',
        traysLoaded: '0',
        eggsLoaded: rem > 0 ? String(rem) : '',
        operatorEmployee: '',
        remarks: '',
      });
    }
  }, [batch?._id, batch?.eggsLoadedInSetter, preselectedGradingId, branchSetters.length, branchSettings.length]);

  const totalEggsInBatchSetup = useMemo(
    () => batchForm.sources.reduce((acc, s) => acc + Math.max(0, Number(s.eggsAllocated || 0)), 0),
    [batchForm.sources]
  );

  const handleCreateBatchAndOptionalLoad = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!batchForm.setterMachine) return setFormError('Primary Setter machine is required.');

    const cleanSources = [];
    const seen = new Set();
    for (const row of batchForm.sources) {
      if (!row.eggGrading) return setFormError('Select an approved Egg Grading source.');
      if (seen.has(row.eggGrading)) return setFormError('Duplicate grading lot in source allocation.');
      seen.add(row.eggGrading);
      const qty = Number(row.eggsAllocated);
      if (!Number.isInteger(qty) || qty < 1) return setFormError('Allocated quantity must be a positive integer.');
      cleanSources.push({ eggGrading: row.eggGrading, eggsAllocated: qty });
    }

    if (alsoLoadImmediately) {
      const loadQty = Number(loadForm.eggsLoaded || totalEggsInBatchSetup);
      if (!Number.isInteger(loadQty) || loadQty < 1 || loadQty > totalEggsInBatchSetup) {
        return setFormError(`Loaded eggs (${loadQty}) must be between 1 and ${totalEggsInBatchSetup}.`);
      }
      if (!loadForm.operatorEmployee) return setFormError('Assigned Operator is required to load the Setter.');
    }

    setSaving(true);
    try {
      const createdRes = await hatcheryApi.batches.create(companyId, {
        branchId,
        batchName: batchForm.batchName.trim(),
        settingDate: batchForm.settingDate,
        settingTime: batchForm.settingTime,
        setterMachine: batchForm.setterMachine,
        incubationSetting: batchForm.incubationSetting || null,
        sources: cleanSources,
        totalEggsSet: totalEggsInBatchSetup,
        remarks: batchForm.remarks.trim(),
      });
      const newBatch = createdRes?.batch || createdRes;

      if (alsoLoadImmediately && newBatch?._id) {
        const loadQty = Number(loadForm.eggsLoaded || totalEggsInBatchSetup);
        await hatcheryApi.setterLoadings.create(companyId, {
          branchId,
          batch: newBatch._id,
          setterMachine: loadForm.setterMachine || batchForm.setterMachine,
          loadingDate: loadForm.loadingDate || batchForm.settingDate,
          loadingTime: loadForm.loadingTime || '09:00',
          trolleyCode: loadForm.trolleyCode.trim(),
          traysLoaded: Number(loadForm.traysLoaded || 0),
          eggsLoaded: loadQty,
          operatorEmployee: loadForm.operatorEmployee,
          remarks: loadForm.remarks.trim(),
        });
        notify.success(`Batch ${newBatch.batchNumber} created and ${formatInt(loadQty)} eggs loaded into Setter.`);
      } else {
        notify.success(`Batch ${newBatch?.batchNumber} created (Ready for Setting).`);
      }
      await onBatchCreatedOrUpdated(newBatch?._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to create batch / record setter loading.');
    } finally {
      setSaving(false);
    }
  };

  const handleLoadExistingBatch = async (e) => {
    e.preventDefault();
    if (!companyId || !batch?._id || saving) return;
    setFormError('');

    const qty = Number(loadForm.eggsLoaded);
    const rem = Number(batch.totalEggsSet) - Number(batch.eggsLoadedInSetter || 0);
    if (!Number.isInteger(qty) || qty < 1) return setFormError('Loaded quantity must be a positive integer.');
    if (qty > rem) return setFormError(`Loaded eggs (${qty}) exceed remaining unloaded eggs (${rem}).`);
    if (!loadForm.setterMachine) return setFormError('Setter machine is required.');
    if (!loadForm.operatorEmployee) return setFormError('Assigned Operator is required.');

    setSaving(true);
    try {
      await hatcheryApi.setterLoadings.create(companyId, {
        branchId,
        batch: batch._id,
        setterMachine: loadForm.setterMachine,
        loadingDate: loadForm.loadingDate,
        loadingTime: loadForm.loadingTime,
        trolleyCode: loadForm.trolleyCode.trim(),
        traysLoaded: Number(loadForm.traysLoaded || 0),
        eggsLoaded: qty,
        operatorEmployee: loadForm.operatorEmployee,
        remarks: loadForm.remarks.trim(),
      });
      notify.success(`Loaded ${formatInt(qty)} eggs into Setter for batch ${batch.batchNumber}.`);
      await onBatchCreatedOrUpdated(batch._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to record setter loading.');
    } finally {
      setSaving(false);
    }
  };

  if (!batch) {
    return (
      <form onSubmit={handleCreateBatchAndOptionalLoad} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.92rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          <Layers size={16} /><span>Create Incubation Batch & Load Setter</span>
        </div>
        {formError && <ErrorBanner message={formError} />}

        <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group"><label className="form-label">Batch Name (Optional)</label><input type="text" className="form-control" value={batchForm.batchName} onChange={(e) => setBatchForm((p) => ({ ...p, batchName: e.target.value }))} placeholder="Auto-derived if blank" /></div>
            <div className="form-group"><label className="form-label">Setting Date *</label><input type="date" className="form-control" value={batchForm.settingDate} onChange={(e) => setBatchForm((p) => ({ ...p, settingDate: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Setting Time</label><input type="time" className="form-control" value={batchForm.settingTime} onChange={(e) => setBatchForm((p) => ({ ...p, settingTime: e.target.value }))} /></div>
            <div className="form-group">
              <label className="form-label">Primary Setter Machine *</label>
              <select
                className="form-control"
                value={batchForm.setterMachine}
                onChange={(e) => {
                  const mId = e.target.value;
                  setBatchForm((p) => ({ ...p, setterMachine: mId }));
                  setLoadForm((p) => ({ ...p, setterMachine: mId }));
                }}
                required
              >
                <option value="">Select Setter Machine...</option>
                {branchSetters.map((m) => <option key={m._id} value={m._id}>{m.machineName} ({m.machineCode}) — Free: {formatInt(m.availableCapacity)}/{formatInt(m.eggCapacity)}</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Incubation Profile</label>
              <select className="form-control" value={batchForm.incubationSetting} onChange={(e) => setBatchForm((p) => ({ ...p, incubationSetting: e.target.value }))}>
                <option value="">Branch Default</option>
                {branchSettings.map((s) => <option key={s._id} value={s._id}>{s.settingName} ({s.settingCode})</option>)}
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.25rem' }}>
            <strong style={{ fontSize: '0.83rem' }}>Source Graded Lots (Total Set: {formatInt(totalEggsInBatchSetup)})</strong>
            <button type="button" className="btn btn-secondary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.76rem' }} onClick={() => setBatchForm((p) => ({ ...p, sources: [...p.sources, { eggGrading: '', eggsAllocated: '' }] }))}>
              <PlusCircle size={13} /> <span>Add Lot</span>
            </button>
          </div>

          {batchForm.sources.map((src, idx) => (
            <div key={idx} style={{ display: 'grid', gridTemplateColumns: '1fr 150px auto', gap: '0.5rem', alignItems: 'center' }}>
              <select
                className="form-control"
                value={src.eggGrading}
                onChange={(e) => {
                  const gId = e.target.value;
                  const gDoc = eligibleGradingsForNewBatch.find((g) => String(g._id) === String(gId));
                  setBatchForm((p) => {
                    const next = [...p.sources];
                    next[idx] = { eggGrading: gId, eggsAllocated: gDoc ? String(gDoc.remainingSettableEggs) : '' };
                    return { ...p, sources: next };
                  });
                }}
                required
              >
                <option value="">Select Approved Grading...</option>
                {eligibleGradingsForNewBatch.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.gradingNumber} ({g.eggInward?.inwardNumber || ''}) — Available: {formatInt(g.remainingSettableEggs)}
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
                  const v = e.target.value;
                  setBatchForm((p) => {
                    const next = [...p.sources];
                    next[idx] = { ...next[idx], eggsAllocated: v };
                    return { ...p, sources: next };
                  });
                }}
                required
              />
              {batchForm.sources.length > 1 && (
                <button type="button" className="btn-icon" onClick={() => setBatchForm((p) => ({ ...p, sources: p.sources.filter((_, i) => i !== idx) }))}>
                  <MinusCircle size={15} color="#b91c1c" />
                </button>
              )}
            </div>
          ))}
        </div>

        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.85rem', cursor: 'pointer', margin: 0 }}>
            <input type="checkbox" checked={alsoLoadImmediately} onChange={(e) => setAlsoLoadImmediately(e.target.checked)} />
            <span>Also record physical Setter Loading now</span>
          </label>

          {alsoLoadImmediately && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.75rem' }}>
              <div className="form-group"><label className="form-label">Loading Date *</label><input type="date" className="form-control" value={loadForm.loadingDate} onChange={(e) => setLoadForm((p) => ({ ...p, loadingDate: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Loading Time *</label><input type="time" className="form-control" value={loadForm.loadingTime} onChange={(e) => setLoadForm((p) => ({ ...p, loadingTime: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Eggs Loaded *</label><input type="number" min={1} max={totalEggsInBatchSetup || undefined} step={1} className="form-control" value={loadForm.eggsLoaded} onChange={(e) => setLoadForm((p) => ({ ...p, eggsLoaded: e.target.value }))} placeholder={String(totalEggsInBatchSetup || '')} required /></div>
              <div className="form-group"><label className="form-label">Trays</label><input type="number" min={0} step={1} className="form-control" value={loadForm.traysLoaded} onChange={(e) => setLoadForm((p) => ({ ...p, traysLoaded: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Trolley Ref</label><input type="text" className="form-control" value={loadForm.trolleyCode} onChange={(e) => setLoadForm((p) => ({ ...p, trolleyCode: e.target.value }))} /></div>
              <div className="form-group">
                <label className="form-label">Operator *</label>
                <select className="form-control" value={loadForm.operatorEmployee} onChange={(e) => setLoadForm((p) => ({ ...p, operatorEmployee: e.target.value }))} required>
                  <option value="">Select Operator...</option>
                  {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
            </div>
          )}
        </div>

        {canCreate && (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={15} /> <span>{saving ? 'Saving...' : alsoLoadImmediately ? 'Create Batch & Load Setter' : 'Create Batch (Ready for Setting)'}</span>
            </button>
          </div>
        )}
      </form>
    );
  }

  const remainingToLoad = Math.max(0, Number(batch.totalEggsSet) - Number(batch.eggsLoadedInSetter || 0));
  const canLoadMore = ['Ready for Setting', 'In Setter'].includes(batch.lifecycleStatus) && remainingToLoad > 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <strong style={{ fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Cpu size={16} /><span>Setter Loading & Tray Allocation</span>
          </strong>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Total Set: {formatInt(batch.totalEggsSet)} | Loaded: {formatInt(batch.eggsLoadedInSetter)} | Remaining: {formatInt(remainingToLoad)}
          </div>
        </div>
        {batch.eggsLoadedInSetter > 0 && batch.lifecycleStatus === 'In Setter' && onAdvanceStage && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => onAdvanceStage('incubation_monitoring')}>
              <span>Open Monitoring →</span>
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onAdvanceStage('candling')}>
              <span>Proceed to Candling →</span>
            </button>
          </div>
        )}
      </div>

      {setterLoadings.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr><th>Loading #</th><th>Date / Time</th><th>Setter Machine</th><th>Trolley / Trays</th><th style={{ textAlign: 'right' }}>Eggs Loaded</th><th>Operator</th></tr>
            </thead>
            <tbody>
              {setterLoadings.map((l) => (
                <tr key={l._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{l.loadingNumber}</td>
                  <td>{l.loadingDateKey} {l.loadingTime}</td>
                  <td>{l.setterMachine ? `${l.setterMachine.machineName} (${l.setterMachine.machineCode})` : '—'}</td>
                  <td>{l.trolleyCode || '—'} / {l.traysLoaded || 0}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>{formatInt(l.eggsLoaded)}</td>
                  <td>{l.operatorEmployee?.fullName || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {canLoadMore && canCreate && (
        <form onSubmit={handleLoadExistingBatch} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>Load Eggs into Setter ({formatInt(remainingToLoad)} remaining)</div>
          {formError && <ErrorBanner message={formError} />}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Active Setter Machine *</label>
              <select className="form-control" value={loadForm.setterMachine} onChange={(e) => setLoadForm((p) => ({ ...p, setterMachine: e.target.value }))} required>
                <option value="">Select Setter Machine...</option>
                {branchSetters.map((m) => <option key={m._id} value={m._id}>{m.machineName} ({m.machineCode}) — Free: {formatInt(m.availableCapacity)}/{formatInt(m.eggCapacity)}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Loading Date *</label><input type="date" className="form-control" value={loadForm.loadingDate} onChange={(e) => setLoadForm((p) => ({ ...p, loadingDate: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Loading Time *</label><input type="time" className="form-control" value={loadForm.loadingTime} onChange={(e) => setLoadForm((p) => ({ ...p, loadingTime: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Eggs Loaded *</label><input type="number" min={1} max={remainingToLoad} step={1} className="form-control" value={loadForm.eggsLoaded} onChange={(e) => setLoadForm((p) => ({ ...p, eggsLoaded: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Trays Loaded</label><input type="number" min={0} step={1} className="form-control" value={loadForm.traysLoaded} onChange={(e) => setLoadForm((p) => ({ ...p, traysLoaded: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Trolley Ref</label><input type="text" className="form-control" value={loadForm.trolleyCode} onChange={(e) => setLoadForm((p) => ({ ...p, trolleyCode: e.target.value }))} /></div>
            <div className="form-group">
              <label className="form-label">Assigned Operator *</label>
              <select className="form-control" value={loadForm.operatorEmployee} onChange={(e) => setLoadForm((p) => ({ ...p, operatorEmployee: e.target.value }))} required>
                <option value="">Select Operator...</option>
                {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Remarks</label><input type="text" className="form-control" value={loadForm.remarks} onChange={(e) => setLoadForm((p) => ({ ...p, remarks: e.target.value }))} /></div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Loading...' : 'Save Setter Loading'}</span></button>
          </div>
        </form>
      )}
    </div>
  );
}
