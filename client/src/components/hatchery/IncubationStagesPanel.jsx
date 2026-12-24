import React, { useState, useEffect, useMemo } from 'react';
import {
  Thermometer,
  Eye,
  ArrowRightLeft,
  Save,
  AlertTriangle,
  ArrowRight,
  Clock,
  Egg,
} from 'lucide-react';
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

export function EnvironmentMonitoringStagePanel({
  companyId,
  branchId,
  batch,
  environmentLogs = [],
  machinesWithCapacity = [],
  employees = [],
  canCreate,
  onChanged,
  notify,
}) {
  const activeMachId = batch.hatcherMachine?._id || batch.hatcherMachine || batch.setterMachine?._id || batch.setterMachine || '';
  const branchMachines = useMemo(
    () => machinesWithCapacity.filter((m) => !branchId || String(m.branch) === String(branchId)),
    [machinesWithCapacity, branchId]
  );
  const branchEmployees = useMemo(
    () => employees.filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [employees, branchId]
  );

  const [form, setForm] = useState({
    machine: activeMachId,
    logDate: getTodayKey(),
    logTime: '08:00',
    dryBulbTemp: '',
    wetBulbTemp: '',
    tempUnit: batch.incubationSetting?.tempUnit || 'C',
    humidityPct: '',
    turningStatus: batch.hatcherMachine ? 'Not Applicable' : 'Auto',
    turningFrequencyCount: '',
    airflowObservation: '',
    co2Ppm: '',
    recordedByEmployee: '',
    remarks: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setForm((p) => ({ ...p, machine: activeMachId, tempUnit: batch.incubationSetting?.tempUnit || 'C' }));
  }, [batch._id, activeMachId]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!form.machine) return setFormError('Machine is required.');
    if (form.dryBulbTemp === '' || form.humidityPct === '') return setFormError('Dry bulb temp and humidity (%) are required.');

    setSaving(true);
    try {
      const res = await hatcheryApi.environmentLogs.create(companyId, {
        branchId,
        batch: batch._id,
        machine: form.machine,
        logDate: form.logDate,
        logTime: form.logTime,
        dryBulbTemp: Number(form.dryBulbTemp),
        wetBulbTemp: form.wetBulbTemp !== '' ? Number(form.wetBulbTemp) : null,
        tempUnit: form.tempUnit,
        humidityPct: Number(form.humidityPct),
        turningStatus: form.turningStatus,
        turningFrequencyCount: form.turningFrequencyCount !== '' ? Number(form.turningFrequencyCount) : null,
        airflowObservation: form.airflowObservation.trim(),
        co2Ppm: form.co2Ppm !== '' ? Number(form.co2Ppm) : null,
        recordedByEmployee: form.recordedByEmployee || null,
        remarks: form.remarks.trim(),
      });
      if (res?.log?.deviations?.hasDeviation) {
        notify.warning('Environment reading logged with configured tolerance deviation alert.');
      } else {
        notify.success('Environment reading logged within configured parameters.');
      }
      setForm((p) => ({ ...p, dryBulbTemp: '', wetBulbTemp: '', humidityPct: '', remarks: '' }));
      await onChanged(batch._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to save environment log.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ fontWeight: 700, fontSize: '0.95rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
        <Thermometer size={16} /><span>Daily Machine Environment Logs ({environmentLogs.length})</span>
      </div>

      {batch.incubationSetting && (
        <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '0.55rem 0.8rem', fontSize: '0.8rem' }}>
          <strong>Configured Standard ({batch.incubationSetting.settingCode}):</strong>{' '}
          Setter {batch.incubationSetting.setterTemperature}°{batch.incubationSetting.tempUnit} / {batch.incubationSetting.setterHumidityPct}% • Hatcher {batch.incubationSetting.hatcherTemperature}°{batch.incubationSetting.tempUnit} / {batch.incubationSetting.hatcherHumidityPct}%
        </div>
      )}

      {canCreate && (
        <form onSubmit={handleSave} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {formError && <ErrorBanner message={formError} />}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Machine *</label>
              <select className="form-control" value={form.machine} onChange={(e) => setForm((p) => ({ ...p, machine: e.target.value }))} required>
                <option value="">Select Machine...</option>
                {branchMachines.map((m) => <option key={m._id} value={m._id}>{m.machineName} ({m.machineCode} — {m.machineType})</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Date *</label><input type="date" className="form-control" value={form.logDate} onChange={(e) => setForm((p) => ({ ...p, logDate: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Time *</label><input type="time" className="form-control" value={form.logTime} onChange={(e) => setForm((p) => ({ ...p, logTime: e.target.value }))} required /></div>
            <div className="form-group">
              <label className="form-label">Dry Bulb Temp *</label>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <input type="number" step="0.01" className="form-control" value={form.dryBulbTemp} onChange={(e) => setForm((p) => ({ ...p, dryBulbTemp: e.target.value }))} required />
                <select className="form-control" style={{ width: '68px' }} value={form.tempUnit} onChange={(e) => setForm((p) => ({ ...p, tempUnit: e.target.value }))}><option value="C">°C</option><option value="F">°F</option></select>
              </div>
            </div>
            <div className="form-group"><label className="form-label">Wet Bulb Temp</label><input type="number" step="0.01" className="form-control" value={form.wetBulbTemp} onChange={(e) => setForm((p) => ({ ...p, wetBulbTemp: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Humidity (%) *</label><input type="number" step="0.1" min={0} max={100} className="form-control" value={form.humidityPct} onChange={(e) => setForm((p) => ({ ...p, humidityPct: e.target.value }))} required /></div>
            <div className="form-group">
              <label className="form-label">Turning Status</label>
              <select className="form-control" value={form.turningStatus} onChange={(e) => setForm((p) => ({ ...p, turningStatus: e.target.value }))}>
                <option value="Auto">Auto</option><option value="Active / On">Active / On</option><option value="Manual">Manual</option><option value="Paused / Off">Paused / Off</option><option value="Not Applicable">Not Applicable</option>
              </select>
            </div>
            <div className="form-group"><label className="form-label">Airflow / Damper</label><input type="text" className="form-control" value={form.airflowObservation} onChange={(e) => setForm((p) => ({ ...p, airflowObservation: e.target.value }))} /></div>
            <div className="form-group">
              <label className="form-label">Recorded By (Optional)</label>
              <select className="form-control" value={form.recordedByEmployee} onChange={(e) => setForm((p) => ({ ...p, recordedByEmployee: e.target.value }))}>
                <option value="">Select Employee...</option>
                {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Logging...' : 'Add Environment Log'}</span></button>
          </div>
        </form>
      )}

      {environmentLogs.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead><tr><th>Date / Time</th><th>Machine</th><th>Dry / Wet Bulb</th><th>Humidity</th><th>Turning & Airflow</th><th>Status</th><th>Recorded By</th></tr></thead>
            <tbody>
              {environmentLogs.map((l) => (
                <tr key={l._id}>
                  <td>{l.logDateKey} <strong>{l.logTime}</strong></td>
                  <td>{l.machine ? `${l.machine.machineCode} (${l.machinePhase})` : '—'}</td>
                  <td>{l.dryBulbTemp}°{l.tempUnit}{l.wetBulbTemp !== null && l.wetBulbTemp !== undefined ? ` / ${l.wetBulbTemp}°${l.tempUnit}` : ''}</td>
                  <td>{l.humidityPct}%</td>
                  <td>{l.turningStatus}{l.airflowObservation ? ` • ${l.airflowObservation}` : ''}</td>
                  <td>
                    {l.deviations?.hasDeviation ? (
                      <span style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }} title={(l.deviations.flags || []).join('; ')}>
                        <AlertTriangle size={13} /> Deviation
                      </span>
                    ) : <span style={{ color: '#047857', fontSize: '0.78rem', fontWeight: 600 }}>Within Config</span>}
                  </td>
                  <td>{l.recordedByEmployee?.fullName || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function CandlingStagePanel({
  companyId,
  branchId,
  batch,
  candlingAudits = [],
  employees = [],
  permissions,
  onChanged,
  onAdvanceStage,
  notify,
}) {
  const { canCreate, canTransition } = permissions;
  const branchEmployees = useMemo(
    () => employees.filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [employees, branchId]
  );

  const [form, setForm] = useState({
    candlingDate: getTodayKey(),
    eggsInspected: String(batch.eggsLoadedInSetter || ''),
    fertileEggs: '',
    infertileClearEggs: '0',
    earlyDeadEggs: '0',
    rottenExplodedEggs: '0',
    performedByEmployee: '',
    remarks: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setForm((p) => ({ ...p, eggsInspected: String(batch.eggsLoadedInSetter || '') }));
  }, [batch._id, batch.eggsLoadedInSetter]);

  const recon = useMemo(() => {
    const inspected = Number(form.eggsInspected || 0);
    const fertile = Number(form.fertileEggs || 0);
    const catSum = fertile + Number(form.infertileClearEggs || 0) + Number(form.earlyDeadEggs || 0) + Number(form.rottenExplodedEggs || 0);
    const fertilityPct = inspected > 0 ? ((fertile / inspected) * 100).toFixed(2) : '0.00';
    return {
      inspected,
      catSum,
      diff: inspected - catSum,
      fertilityPct,
      exceedsBatch: inspected > Number(batch.eggsLoadedInSetter || 0),
    };
  }, [form, batch.eggsLoadedInSetter]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (recon.inspected <= 0) return setFormError('Eggs inspected must be positive.');
    if (recon.diff !== 0) return setFormError(`Categories sum (${recon.catSum}) must equal Eggs Inspected (${recon.inspected}).`);
    if (recon.exceedsBatch) return setFormError(`Inspected exceeds loaded Setter quantity (${batch.eggsLoadedInSetter}).`);

    setSaving(true);
    try {
      await hatcheryApi.candlingAudits.create(companyId, {
        branchId,
        batch: batch._id,
        candlingDate: form.candlingDate,
        eggsInspected: Number(form.eggsInspected),
        fertileEggs: Number(form.fertileEggs),
        infertileClearEggs: Number(form.infertileClearEggs || 0),
        earlyDeadEggs: Number(form.earlyDeadEggs || 0),
        rottenExplodedEggs: Number(form.rottenExplodedEggs || 0),
        performedByEmployee: form.performedByEmployee || null,
        remarks: form.remarks.trim(),
      });
      notify.success('Candling Audit saved; batch moved to Candling Completed.');
      await onChanged(batch._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to record candling audit.');
    } finally {
      setSaving(false);
    }
  };

  const handleMarkReadyForTransfer = async () => {
    try {
      await hatcheryApi.batches.transitionLifecycle(companyId, batch._id, 'Ready for Transfer');
      notify.success(`Batch ${batch.batchNumber} marked Ready for Transfer.`);
      await onChanged(batch._id);
      if (onAdvanceStage) onAdvanceStage('hatcher_transfer');
    } catch (err) {
      notify.error(err?.message || 'Failed to advance lifecycle status.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <strong style={{ fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <Eye size={16} /><span>Candling & Fertility Audit</span>
          </strong>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Loaded in Setter: {formatInt(batch.eggsLoadedInSetter)} | Fertile: {formatInt(batch.fertileEggs)} ({batch.fertilityPct || 0}%)
          </div>
        </div>
        {batch.lifecycleStatus === 'Candling Completed' && canTransition && (
          <button type="button" className="btn btn-primary" onClick={handleMarkReadyForTransfer}>
            <ArrowRight size={15} /> <span>Mark Ready for Transfer</span>
          </button>
        )}
        {batch.lifecycleStatus === 'Ready for Transfer' && onAdvanceStage && (
          <button type="button" className="btn btn-primary" onClick={() => onAdvanceStage('hatcher_transfer')}>
            <span>Proceed to Hatcher Transfer →</span>
          </button>
        )}
      </div>

      {batch.lifecycleStatus === 'In Setter' && canCreate && (
        <form onSubmit={handleSave} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {formError && <ErrorBanner message={formError} />}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group"><label className="form-label">Candling Date *</label><input type="date" className="form-control" value={form.candlingDate} onChange={(e) => setForm((p) => ({ ...p, candlingDate: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Eggs Inspected *</label><input type="number" min={1} max={batch.eggsLoadedInSetter} step={1} className="form-control" value={form.eggsInspected} onChange={(e) => setForm((p) => ({ ...p, eggsInspected: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Fertile Eggs *</label><input type="number" min={0} step={1} className="form-control" value={form.fertileEggs} onChange={(e) => setForm((p) => ({ ...p, fertileEggs: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Infertile / Clear</label><input type="number" min={0} step={1} className="form-control" value={form.infertileClearEggs} onChange={(e) => setForm((p) => ({ ...p, infertileClearEggs: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Early Dead</label><input type="number" min={0} step={1} className="form-control" value={form.earlyDeadEggs} onChange={(e) => setForm((p) => ({ ...p, earlyDeadEggs: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Rotten / Exploded</label><input type="number" min={0} step={1} className="form-control" value={form.rottenExplodedEggs} onChange={(e) => setForm((p) => ({ ...p, rottenExplodedEggs: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Fertility %</label><input type="text" className="form-control" value={`${recon.fertilityPct}%`} disabled style={{ fontWeight: 700, color: '#047857', background: '#ecfdf5' }} /></div>
            <div className="form-group">
              <label className="form-label">Performed By (Optional)</label>
              <select className="form-control" value={form.performedByEmployee} onChange={(e) => setForm((p) => ({ ...p, performedByEmployee: e.target.value }))}>
                <option value="">Select Employee...</option>
                {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
          </div>
          {form.eggsInspected !== '' && (
            <div style={{ fontSize: '0.8rem', color: recon.diff === 0 && !recon.exceedsBatch ? '#047857' : '#b91c1c' }}>
              {recon.exceedsBatch ? 'Exceeds loaded quantity.' : recon.diff === 0 ? `Reconciled (${recon.catSum} = ${recon.inspected}). Fertility: ${recon.fertilityPct}%` : `Mismatch by ${recon.diff} eggs.`}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Saving...' : 'Complete Candling Audit'}</span></button>
          </div>
        </form>
      )}

      {candlingAudits.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead><tr><th>Audit #</th><th>Date</th><th style={{ textAlign: 'right' }}>Inspected</th><th style={{ textAlign: 'right' }}>Fertile (%)</th><th style={{ textAlign: 'right' }}>Clear / Early Dead / Rotten</th><th>Performed By</th></tr></thead>
            <tbody>
              {candlingAudits.map((c) => (
                <tr key={c._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{c.auditNumber}</td>
                  <td>{c.candlingDateKey}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(c.eggsInspected)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(c.fertileEggs)} ({c.fertilityPct}%)</td>
                  <td style={{ textAlign: 'right' }}>{c.infertileClearEggs} / {c.earlyDeadEggs} / {c.rottenExplodedEggs}</td>
                  <td>{c.performedByEmployee?.fullName || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function HatcherTransferStagePanel({
  companyId,
  branchId,
  batch,
  hatcherTransfers = [],
  machinesWithCapacity = [],
  employees = [],
  permissions,
  onChanged,
  notify,
}) {
  const { canCreate, canTransition } = permissions;
  const branchHatchers = useMemo(
    () => machinesWithCapacity.filter((m) => m.machineType === 'Hatcher' && (!branchId || String(m.branch) === String(branchId))),
    [machinesWithCapacity, branchId]
  );
  const branchEmployees = useMemo(
    () => employees.filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [employees, branchId]
  );

  const availableToTransfer = Math.max(
    0,
    Number(batch.fertileEggs || 0) - Number(batch.eggsTransferredToHatcher || 0)
  );
  const canTransferMore =
    ['Ready for Transfer', 'Transferred to Hatcher'].includes(batch.lifecycleStatus) &&
    availableToTransfer > 0;

  const [form, setForm] = useState({
    targetHatcherMachine: '',
    transferDate: getTodayKey(),
    transferTime: '10:00',
    eggsTransferred: String(availableToTransfer || ''),
    basketsUsed: '0',
    operatorEmployee: '',
    markInHatcher: true,
    remarks: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setForm((p) => ({
      ...p,
      targetHatcherMachine: p.targetHatcherMachine || branchHatchers[0]?._id || '',
      eggsTransferred: availableToTransfer > 0 ? String(availableToTransfer) : '',
    }));
  }, [batch._id, availableToTransfer, branchHatchers.length]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!form.targetHatcherMachine) return setFormError('Hatcher machine is required.');
    const qty = Number(form.eggsTransferred);
    if (!Number.isInteger(qty) || qty < 1 || qty > availableToTransfer) {
      return setFormError(`Transferred eggs (${qty}) must be between 1 and ${availableToTransfer}.`);
    }

    setSaving(true);
    try {
      await hatcheryApi.hatcherTransfers.create(companyId, {
        branchId,
        batch: batch._id,
        targetHatcherMachine: form.targetHatcherMachine,
        transferDate: form.transferDate,
        transferTime: form.transferTime,
        eggsTransferred: qty,
        basketsUsed: Number(form.basketsUsed || 0),
        operatorEmployee: form.operatorEmployee || null,
        markInHatcher: form.markInHatcher,
        remarks: form.remarks.trim(),
      });
      notify.success(`Transferred ${formatInt(qty)} eggs to Hatcher.`);
      await onChanged(batch._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to record hatcher transfer.');
    } finally {
      setSaving(false);
    }
  };

  const handleStartHatcherStage = async () => {
    try {
      await hatcheryApi.batches.transitionLifecycle(companyId, batch._id, 'In Hatcher');
      notify.success(`Batch ${batch.batchNumber} is now In Hatcher.`);
      await onChanged(batch._id);
    } catch (err) {
      notify.error(err?.message || 'Failed to start Hatcher stage.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <strong style={{ fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            <ArrowRightLeft size={16} /><span>Hatcher Transfer (Setter → Hatcher)</span>
          </strong>
          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Viable Fertile Eggs: {formatInt(batch.fertileEggs)} | Transferred: {formatInt(batch.eggsTransferredToHatcher)} | Remaining: {formatInt(availableToTransfer)}
          </div>
        </div>
        {batch.lifecycleStatus === 'Transferred to Hatcher' && canTransition && (
          <button type="button" className="btn btn-primary" onClick={handleStartHatcherStage}>
            <ArrowRight size={15} /> <span>Start Hatcher Stage (In Hatcher)</span>
          </button>
        )}
      </div>

      {canTransferMore && canCreate && (
        <form onSubmit={handleSave} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {formError && <ErrorBanner message={formError} />}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Target Hatcher Machine *</label>
              <select className="form-control" value={form.targetHatcherMachine} onChange={(e) => setForm((p) => ({ ...p, targetHatcherMachine: e.target.value }))} required>
                <option value="">Select Hatcher...</option>
                {branchHatchers.map((m) => <option key={m._id} value={m._id}>{m.machineName} ({m.machineCode}) — Free: {formatInt(m.availableCapacity)}/{formatInt(m.eggCapacity)}</option>)}
              </select>
            </div>
            <div className="form-group"><label className="form-label">Transfer Date *</label><input type="date" className="form-control" value={form.transferDate} onChange={(e) => setForm((p) => ({ ...p, transferDate: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Transfer Time *</label><input type="time" className="form-control" value={form.transferTime} onChange={(e) => setForm((p) => ({ ...p, transferTime: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Eggs Transferred *</label><input type="number" min={1} max={availableToTransfer} step={1} className="form-control" value={form.eggsTransferred} onChange={(e) => setForm((p) => ({ ...p, eggsTransferred: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Hatch Baskets</label><input type="number" min={0} step={1} className="form-control" value={form.basketsUsed} onChange={(e) => setForm((p) => ({ ...p, basketsUsed: e.target.value }))} /></div>
            <div className="form-group">
              <label className="form-label">Transfer Operator (Optional)</label>
              <select className="form-control" value={form.operatorEmployee} onChange={(e) => setForm((p) => ({ ...p, operatorEmployee: e.target.value }))}>
                <option value="">Select Operator...</option>
                {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
            <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', paddingTop: '1.4rem' }}>
              <input id="opsMarkInHatcher" type="checkbox" checked={form.markInHatcher} onChange={(e) => setForm((p) => ({ ...p, markInHatcher: e.target.checked }))} />
              <label htmlFor="opsMarkInHatcher" style={{ margin: 0, cursor: 'pointer', fontSize: '0.82rem' }}>Set batch status to In Hatcher</label>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Transferring...' : 'Confirm Hatcher Transfer'}</span></button>
          </div>
        </form>
      )}

      {hatcherTransfers.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead><tr><th>Transfer #</th><th>Date / Time</th><th>Setter → Hatcher</th><th style={{ textAlign: 'right' }}>Baskets</th><th style={{ textAlign: 'right' }}>Eggs</th><th>Operator</th></tr></thead>
            <tbody>
              {hatcherTransfers.map((t) => (
                <tr key={t._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{t.transferNumber}</td>
                  <td>{t.transferDateKey} {t.transferTime}</td>
                  <td>{t.sourceSetterMachine?.machineCode} → <strong>{t.targetHatcherMachine?.machineName} ({t.targetHatcherMachine?.machineCode})</strong></td>
                  <td style={{ textAlign: 'right' }}>{t.basketsUsed || 0}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(t.eggsTransferred)}</td>
                  <td>{t.operatorEmployee?.fullName || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function ChickPulloutStagePanel({
  companyId,
  branchId,
  batch,
  pullouts = [],
  employees = [],
  permissions,
  onChanged,
  onAdvanceStage,
  notify,
}) {
  const { canCreate, canUpdate } = permissions;
  const branchEmployees = useMemo(
    () => employees.filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [employees, branchId]
  );
  const savedPullout = pullouts[0] || null;
  const hatcherMachine = batch.hatcherMachine;
  const eggsTransferred = Number(batch.eggsTransferredToHatcher || 0);
  const totalEggsSet = Number(batch.totalEggsSet || 0);

  const [form, setForm] = useState({
    pulloutDate: getTodayKey(),
    pulloutTime: '10:00',
    operatorEmployee: '',
    totalChicksHathed: '',
    gradeASaleableDOCs: '',
    weakChicks: '0',
    deformedChicks: '0',
    unhatchedEggs: '0',
    rottenOrOtherWaste: '0',
    remarks: '',
  });
  const [correcting, setCorrecting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const recon = useMemo(() => {
    const totalChicksHathed = Number(form.totalChicksHathed || 0);
    const gradeA = Number(form.gradeASaleableDOCs || 0);
    const weak = Number(form.weakChicks || 0);
    const deformed = Number(form.deformedChicks || 0);
    const unhatched = Number(form.unhatchedEggs || 0);
    const waste = Number(form.rottenOrOtherWaste || 0);
    const chickCategoryTotal = gradeA + weak + deformed;
    const unhatchedWasteTotal = unhatched + waste;
    return {
      totalChicksHathed,
      gradeA,
      weak,
      deformed,
      unhatched,
      waste,
      chickCategoryTotal,
      unhatchedWasteTotal,
      hatchabilityPct: eggsTransferred > 0 ? ((totalChicksHathed / eggsTransferred) * 100).toFixed(2) : '0.00',
      saleableDocPct: totalEggsSet > 0 ? ((gradeA / totalEggsSet) * 100).toFixed(2) : '0.00',
      categoryExceeds: chickCategoryTotal > totalChicksHathed,
      chicksExceedEggs: totalChicksHathed > eggsTransferred,
      wasteExceedsEggs: unhatchedWasteTotal > eggsTransferred,
    };
  }, [form, eggsTransferred, totalEggsSet]);

  const startCorrection = () => {
    if (!savedPullout) return;
    setForm({
      pulloutDate: savedPullout.pulloutDateKey,
      pulloutTime: savedPullout.pulloutTime,
      operatorEmployee: savedPullout.operatorEmployee?._id || savedPullout.operatorEmployee || '',
      totalChicksHathed: String(savedPullout.totalChicksHathed),
      gradeASaleableDOCs: String(savedPullout.gradeASaleableDOCs),
      weakChicks: String(savedPullout.weakChicks),
      deformedChicks: String(savedPullout.deformedChicks),
      unhatchedEggs: String(savedPullout.unhatchedEggs),
      rottenOrOtherWaste: String(savedPullout.rottenOrOtherWaste),
      remarks: savedPullout.remarks || '',
    });
    setFormError('');
    setCorrecting(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (recon.categoryExceeds) {
      return setFormError(`Chick categories (${recon.chickCategoryTotal}) exceed total chicks hatched (${recon.totalChicksHathed}).`);
    }
    if (recon.chicksExceedEggs) {
      return setFormError(`Total chicks hatched (${recon.totalChicksHathed}) exceeds eggs transferred (${eggsTransferred}).`);
    }
    if (recon.wasteExceedsEggs) {
      return setFormError(`Unhatched eggs + waste (${recon.unhatchedWasteTotal}) exceeds eggs transferred (${eggsTransferred}).`);
    }

    const payload = {
      branchId,
      batch: batch._id,
      pulloutDate: form.pulloutDate,
      pulloutTime: form.pulloutTime,
      operatorEmployee: form.operatorEmployee || null,
      totalChicksHathed: Number(form.totalChicksHathed),
      gradeASaleableDOCs: Number(form.gradeASaleableDOCs),
      weakChicks: Number(form.weakChicks || 0),
      deformedChicks: Number(form.deformedChicks || 0),
      unhatchedEggs: Number(form.unhatchedEggs || 0),
      rottenOrOtherWaste: Number(form.rottenOrOtherWaste || 0),
      remarks: form.remarks.trim(),
    };

    setSaving(true);
    try {
      if (correcting && savedPullout) {
        await hatcheryApi.pullouts.update(companyId, savedPullout._id, {
          ...payload,
          expectedUpdatedAt: savedPullout.updatedAt,
        });
        notify.success('Chick pullout correction saved.');
      } else {
        await hatcheryApi.pullouts.create(companyId, payload);
        notify.success('Chick pullout & grading completed.');
      }
      setCorrecting(false);
      await onChanged(batch._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to save chick pullout.');
    } finally {
      setSaving(false);
    }
  };

  const showForm = !savedPullout || correcting;
  const canSubmit = correcting ? canUpdate : canCreate;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div>
        <strong style={{ fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <Egg size={16} /><span>Chick Pullout & Grading</span>
        </strong>
        <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.15rem' }}>
          Batch {batch.batchNumber} • Hatcher {hatcherMachine?.machineName || hatcherMachine?.machineCode || '—'} • Eggs transferred {formatInt(eggsTransferred)}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.65rem' }}>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#eff6ff', border: '1px solid #bfdbfe' }}>
          <div style={{ fontSize: '0.72rem', color: '#1d4ed8' }}>Incubation Batch</div>
          <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{batch.batchNumber}</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Hatcher Machine</div>
          <div style={{ fontWeight: 700 }}>{hatcherMachine?.machineName || hatcherMachine?.machineCode || '—'}</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Eggs Transferred</div>
          <div style={{ fontWeight: 700 }}>{formatInt(eggsTransferred)}</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Total Eggs Set</div>
          <div style={{ fontWeight: 700 }}>{formatInt(totalEggsSet)}</div>
        </div>
      </div>

      {savedPullout && !correcting && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.86rem' }}>Saved Pullout {savedPullout.pulloutNumber}</strong>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {canUpdate && batch.lifecycleStatus === 'Pullout Completed' && (
                <button type="button" className="btn btn-secondary" onClick={startCorrection}>
                  Correct Pullout
                </button>
              )}
              {batch.lifecycleStatus === 'Pullout Completed' && onAdvanceStage && (
                <button type="button" className="btn btn-primary" onClick={() => onAdvanceStage('vaccination_packing')}>
                  <span>Proceed to Vaccination & Packing</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Date / Time</th><th>Operator</th><th style={{ textAlign: 'right' }}>Hathed</th>
                  <th style={{ textAlign: 'right' }}>Grade-A</th><th style={{ textAlign: 'right' }}>Weak / Deformed</th>
                  <th style={{ textAlign: 'right' }}>Unhatched / Waste</th><th style={{ textAlign: 'right' }}>Hatchability</th>
                  <th style={{ textAlign: 'right' }}>Saleable DOC</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{savedPullout.pulloutDateKey} {savedPullout.pulloutTime}</td>
                  <td>{savedPullout.operatorEmployee?.fullName || '—'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(savedPullout.totalChicksHathed)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(savedPullout.gradeASaleableDOCs)}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(savedPullout.weakChicks)} / {formatInt(savedPullout.deformedChicks)}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(savedPullout.unhatchedEggs)} / {formatInt(savedPullout.rottenOrOtherWaste)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{savedPullout.hatchabilityPct}%</td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{savedPullout.saleableDocPct}%</td>
                </tr>
              </tbody>
            </table>
          </div>
          {savedPullout.remarks && (
            <div style={{ fontSize: '0.82rem', color: '#475569' }}><strong>Remarks:</strong> {savedPullout.remarks}</div>
          )}
        </div>
      )}

      {showForm && canSubmit && (
        <form onSubmit={handleSave} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {formError && <ErrorBanner message={formError} />}
          <strong style={{ fontSize: '0.86rem' }}>{correcting ? 'Correct Saved Pullout' : 'Pullout Basic Details'}</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group"><label className="form-label">Pullout Date *</label><input type="date" className="form-control" value={form.pulloutDate} onChange={(e) => setForm((p) => ({ ...p, pulloutDate: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Pullout Time *</label><input type="time" className="form-control" value={form.pulloutTime} onChange={(e) => setForm((p) => ({ ...p, pulloutTime: e.target.value }))} required /></div>
            <div className="form-group">
              <label className="form-label">Operator / Employee (Optional)</label>
              <select className="form-control" value={form.operatorEmployee} onChange={(e) => setForm((p) => ({ ...p, operatorEmployee: e.target.value }))}>
                <option value="">Select Operator...</option>
                {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
          </div>

          <strong style={{ fontSize: '0.86rem' }}>Pullout Results</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group"><label className="form-label">Total Chicks Hatched *</label><input type="number" min={0} step={1} className="form-control" value={form.totalChicksHathed} onChange={(e) => setForm((p) => ({ ...p, totalChicksHathed: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Grade-A Saleable DOCs *</label><input type="number" min={0} step={1} className="form-control" value={form.gradeASaleableDOCs} onChange={(e) => setForm((p) => ({ ...p, gradeASaleableDOCs: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Weak Chicks</label><input type="number" min={0} step={1} className="form-control" value={form.weakChicks} onChange={(e) => setForm((p) => ({ ...p, weakChicks: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Deformed Chicks</label><input type="number" min={0} step={1} className="form-control" value={form.deformedChicks} onChange={(e) => setForm((p) => ({ ...p, deformedChicks: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Unhatched / Dead-in-Shell</label><input type="number" min={0} step={1} className="form-control" value={form.unhatchedEggs} onChange={(e) => setForm((p) => ({ ...p, unhatchedEggs: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Rotten / Other Waste</label><input type="number" min={0} step={1} className="form-control" value={form.rottenOrOtherWaste} onChange={(e) => setForm((p) => ({ ...p, rottenOrOtherWaste: e.target.value }))} /></div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem' }}>
            <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
              <div style={{ fontSize: '0.72rem', color: '#047857' }}>Hatchability %</div>
              <div style={{ fontWeight: 700, color: '#047857' }}>{recon.hatchabilityPct}%</div>
              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>Hathed / Eggs transferred</div>
            </div>
            <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
              <div style={{ fontSize: '0.72rem', color: '#047857' }}>Saleable DOC %</div>
              <div style={{ fontWeight: 700, color: '#047857' }}>{recon.saleableDocPct}%</div>
              <div style={{ fontSize: '0.68rem', color: '#64748b' }}>Grade-A / Total eggs set</div>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Remarks</label>
            <textarea className="form-control" rows={3} value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            {correcting && (
              <button type="button" className="btn btn-secondary" onClick={() => setCorrecting(false)} disabled={saving}>Cancel</button>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={15} /> <span>{saving ? 'Saving...' : correcting ? 'Save Correction' : 'Complete Chick Pullout'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function FutureStagePlaceholderPanel({ stageTitle }) {
  return (
    <div style={{ padding: '1.25rem', borderRadius: '8px', background: '#f8fafc', border: '1px dashed #cbd5e1', display: 'flex', alignItems: 'center', gap: '0.75rem', color: '#475569' }}>
      <Clock size={22} color="#64748b" />
      <div>
        <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#0f172a' }}>{stageTitle} — Upcoming Hatchery Phase</div>
        <div style={{ fontSize: '0.83rem', marginTop: '0.15rem' }}>
          This final stage will attach directly to the same central Incubation Batch in the next implementation phase (DOC Stock & Dispatch).
        </div>
      </div>
    </div>
  );
}
