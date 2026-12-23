import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Thermometer, Plus, Save, RefreshCw, AlertTriangle } from 'lucide-react';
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

export default function HatcheryEnvironmentLogsPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, authorizedBranches, isConsolidated, loadingBranches, hasNoAssignedBranches } = useBranch();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id;
  const activeBranchId = selectedBranch?._id || '';
  const canCreate = hasPermission('hatchery_incubation.create');

  const [logs, setLogs] = useState([]);
  const [batches, setBatches] = useState([]);
  const [machines, setMachines] = useState([]);
  const [employees, setEmployees] = useState([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [batchFilter, setBatchFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    branchId: '',
    batch: '',
    machine: '',
    logDate: getTodayKey(),
    logTime: '08:00',
    dryBulbTemp: '',
    wetBulbTemp: '',
    tempUnit: 'C',
    humidityPct: '',
    turningStatus: 'Auto',
    turningFrequencyCount: '',
    airflowObservation: '',
    co2Ppm: '',
    recordedByEmployee: '',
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
      const [logRes, batchRes, machRes, lookupRes] = await Promise.all([
        hatcheryApi.environmentLogs.list(companyId, { branchId: branchQueryParam, batch: batchFilter }),
        hatcheryApi.batches.list(companyId, { branchId: branchQueryParam, limit: 100 }).catch(() => ({})),
        hatcheryApi.listMachines(companyId, { branchId: branchQueryParam, status: 'active', limit: 100 }).catch(() => ({})),
        hatcheryApi.getLookups(companyId, { branchId: branchQueryParam }).catch(() => ({})),
      ]);
      setLogs(logRes?.logs || []);
      setBatches(batchRes?.batches || []);
      setMachines(machRes?.machines || []);
      setEmployees(lookupRes?.employees || []);
    } catch (err) {
      setError(err?.message || 'Failed to load environment logs.');
    } finally {
      setLoading(false);
    }
  }, [companyId, loadingBranches, hasNoAssignedBranches, branchQueryParam, batchFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeBatches = useMemo(
    () =>
      batches.filter(
        (b) =>
          (!form.branchId || String(b.branch?._id || b.branch) === String(form.branchId)) &&
          b.lifecycleStatus !== 'Ready for Setting'
      ),
    [batches, form.branchId]
  );

  const selectedBatchSetting = useMemo(() => {
    const bDoc = batches.find((b) => String(b._id) === String(form.batch));
    return bDoc?.incubationSetting || null;
  }, [batches, form.batch]);

  const openCreateModal = () => {
    const defaultBr = activeBranchId || authorizedBranches?.[0]?._id || '';
    setFormError('');
    setForm({
      branchId: defaultBr,
      batch: '',
      machine: '',
      logDate: getTodayKey(),
      logTime: '08:00',
      dryBulbTemp: '',
      wetBulbTemp: '',
      tempUnit: 'C',
      humidityPct: '',
      turningStatus: 'Auto',
      turningFrequencyCount: '',
      airflowObservation: '',
      co2Ppm: '',
      recordedByEmployee: '',
      remarks: '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');
    if (!form.branchId || !form.batch || !form.machine || !form.recordedByEmployee) {
      return setFormError('Branch, Batch, Machine, and Recorded By are required.');
    }
    if (form.dryBulbTemp === '' || form.humidityPct === '') {
      return setFormError('Dry bulb temperature and humidity (%) are required.');
    }

    setSaving(true);
    try {
      const res = await hatcheryApi.environmentLogs.create(companyId, {
        branchId: form.branchId,
        batch: form.batch,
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
        recordedByEmployee: form.recordedByEmployee,
        remarks: form.remarks.trim(),
      });
      if (res?.log?.deviations?.hasDeviation) {
        notify.warning('Environment log saved with configured tolerance deviations flagged.');
      } else {
        notify.success('Environment log recorded within configured parameters.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err?.message || 'Failed to save environment log.');
    } finally {
      setSaving(false);
    }
  };

  const branchMachines = useMemo(
    () => machines.filter((m) => !form.branchId || String(m.branch?._id || m.branch) === String(form.branchId)),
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
          <Thermometer size={22} color="var(--color-primary, #2563eb)" />
          <div>
            <h1 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 700 }}>Daily Machine Environment Logs</h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Record dry/wet bulb temp, humidity, turning, and airflow against configured Incubation Settings (multiple logs/day allowed).
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-secondary" onClick={loadData}><RefreshCw size={15} /></button>
          {canCreate && (
            <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Plus size={16} /><span>Log Environment Reading</span>
            </button>
          )}
        </div>
      </div>

      <div className="card" style={{ padding: '0.9rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <select className="form-control" style={{ width: '240px' }} value={batchFilter} onChange={(e) => setBatchFilter(e.target.value)}>
          <option value="">All Batches</option>
          {batches.map((b) => <option key={b._id} value={b._id}>{b.batchNumber} ({b.lifecycleStatus})</option>)}
        </select>
      </div>

      {error && <ErrorBanner message={error} />}

      {loading ? (
        <LoadingState message="Loading environment logs..." />
      ) : logs.length === 0 ? (
        <EmptyState title="No Environment Logs" message="Record dry bulb temp, humidity, turning, and airflow for active Setter/Hatcher batches." />
      ) : (
        <div className="card" style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Date / Time</th>
                <th>Batch #</th>
                <th>Machine</th>
                <th>Dry / Wet Bulb</th>
                <th>Humidity</th>
                <th>Turning & Airflow</th>
                <th>Deviation Check</th>
                <th>Recorded By</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l._id}>
                  <td>{l.logDateKey} <strong>{l.logTime}</strong></td>
                  <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{l.batch?.batchNumber || '—'}</td>
                  <td>{l.machine ? `${l.machine.machineCode} (${l.machinePhase})` : '—'}</td>
                  <td>{l.dryBulbTemp}°{l.tempUnit}{l.wetBulbTemp !== null && l.wetBulbTemp !== undefined ? ` / ${l.wetBulbTemp}°${l.tempUnit}` : ''}</td>
                  <td>{l.humidityPct}%</td>
                  <td>
                    <div>{l.turningStatus}{l.turningFrequencyCount !== null ? ` (${l.turningFrequencyCount}x)` : ''}</div>
                    {l.airflowObservation && <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{l.airflowObservation}</div>}
                  </td>
                  <td>
                    {l.deviations?.hasDeviation ? (
                      <div style={{ color: '#b91c1c', fontSize: '0.78rem', fontWeight: 600 }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}><AlertTriangle size={13} /> Deviation</span>
                        <div style={{ fontWeight: 400 }}>{(l.deviations.flags || []).join('; ')}</div>
                      </div>
                    ) : (
                      <span style={{ color: '#047857', fontSize: '0.78rem', fontWeight: 600 }}>Within Config</span>
                    )}
                  </td>
                  <td>{l.recordedByEmployee ? l.recordedByEmployee.fullName : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Record Machine Environment Log" size="lg">
        <form onSubmit={handleSave}>
          <ModalBody style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {formError && <ErrorBanner message={formError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.8rem' }}>
              <div className="form-group">
                <label className="form-label">Branch *</label>
                <select className="form-control" value={form.branchId} disabled={Boolean(activeBranchId)} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value, batch: '', machine: '' }))} required>
                  <option value="">Select Branch...</option>
                  {(authorizedBranches || []).map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Incubation Batch *</label>
                <select
                  className="form-control"
                  value={form.batch}
                  onChange={(e) => {
                    const bId = e.target.value;
                    const bDoc = batches.find((b) => String(b._id) === String(bId));
                    const activeMach = bDoc?.hatcherMachine?._id || bDoc?.hatcherMachine || bDoc?.setterMachine?._id || bDoc?.setterMachine || '';
                    setForm((p) => ({
                      ...p,
                      batch: bId,
                      machine: activeMach || p.machine,
                      tempUnit: bDoc?.incubationSetting?.tempUnit || p.tempUnit,
                    }));
                  }}
                  required
                >
                  <option value="">Select Active Batch...</option>
                  {activeBatches.map((b) => <option key={b._id} value={b._id}>{b.batchNumber} ({b.lifecycleStatus})</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label">Machine (Setter/Hatcher) *</label>
                <select className="form-control" value={form.machine} onChange={(e) => setForm((p) => ({ ...p, machine: e.target.value }))} required>
                  <option value="">Select Machine...</option>
                  {branchMachines.map((m) => <option key={m._id} value={m._id}>{m.machineName} ({m.machineCode} — {m.machineType})</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Date *</label><input type="date" className="form-control" value={form.logDate} onChange={(e) => setForm((p) => ({ ...p, logDate: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Time *</label><input type="time" className="form-control" value={form.logTime} onChange={(e) => setForm((p) => ({ ...p, logTime: e.target.value }))} required /></div>
              <div className="form-group">
                <label className="form-label">Dry Bulb Temp *</label>
                <div style={{ display: 'flex', gap: '0.4rem' }}>
                  <input type="number" step="0.01" className="form-control" value={form.dryBulbTemp} onChange={(e) => setForm((p) => ({ ...p, dryBulbTemp: e.target.value }))} required />
                  <select className="form-control" style={{ width: '75px' }} value={form.tempUnit} onChange={(e) => setForm((p) => ({ ...p, tempUnit: e.target.value }))}><option value="C">°C</option><option value="F">°F</option></select>
                </div>
              </div>
              <div className="form-group"><label className="form-label">Wet Bulb Temp</label><input type="number" step="0.01" className="form-control" value={form.wetBulbTemp} onChange={(e) => setForm((p) => ({ ...p, wetBulbTemp: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">Humidity (%) *</label><input type="number" step="0.1" min={0} max={100} className="form-control" value={form.humidityPct} onChange={(e) => setForm((p) => ({ ...p, humidityPct: e.target.value }))} required /></div>
              <div className="form-group">
                <label className="form-label">Turning Status</label>
                <select className="form-control" value={form.turningStatus} onChange={(e) => setForm((p) => ({ ...p, turningStatus: e.target.value }))}>
                  <option value="Auto">Auto</option>
                  <option value="Active / On">Active / On</option>
                  <option value="Manual">Manual</option>
                  <option value="Paused / Off">Paused / Off</option>
                  <option value="Not Applicable">Not Applicable</option>
                </select>
              </div>
              <div className="form-group"><label className="form-label">Turning Freq / Count</label><input type="number" min={0} step={1} className="form-control" value={form.turningFrequencyCount} onChange={(e) => setForm((p) => ({ ...p, turningFrequencyCount: e.target.value }))} /></div>
              <div className="form-group"><label className="form-label">CO2 (ppm)</label><input type="number" min={0} step={1} className="form-control" value={form.co2Ppm} onChange={(e) => setForm((p) => ({ ...p, co2Ppm: e.target.value }))} /></div>
              <div className="form-group">
                <label className="form-label">Recorded By *</label>
                <select className="form-control" value={form.recordedByEmployee} onChange={(e) => setForm((p) => ({ ...p, recordedByEmployee: e.target.value }))} required>
                  <option value="">Select Employee...</option>
                  {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
            </div>

            {selectedBatchSetting && (
              <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '0.6rem 0.8rem', fontSize: '0.8rem' }}>
                <strong>Configured Profile ({selectedBatchSetting.settingCode}):</strong>{' '}
                Setter {selectedBatchSetting.setterTemperature}°{selectedBatchSetting.tempUnit} / {selectedBatchSetting.setterHumidityPct}% • Hatcher {selectedBatchSetting.hatcherTemperature}°{selectedBatchSetting.tempUnit} / {selectedBatchSetting.hatcherHumidityPct}%
              </div>
            )}

            <div className="form-group"><label className="form-label">Airflow / Damper Observations</label><input type="text" className="form-control" value={form.airflowObservation} onChange={(e) => setForm((p) => ({ ...p, airflowObservation: e.target.value }))} placeholder="Damper % open, ventilation check..." /></div>
            <div className="form-group"><label className="form-label">Remarks</label><textarea rows={2} className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} /></div>
          </ModalBody>
          <ModalFooter>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}><Save size={15} /> <span>{saving ? 'Saving...' : 'Save Environment Log'}</span></button>
          </ModalFooter>
        </form>
      </Modal>
    </div>
  );
}
