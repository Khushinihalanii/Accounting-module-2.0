import React, { useState, useEffect, useMemo } from 'react';
import { Save, CheckCircle2, Trash2, Wind, AlertTriangle } from 'lucide-react';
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

export default function GradingFumigationStagePanel({
  companyId,
  branchId,
  inwardRecord,
  batchSourceGradings = [],
  gradingsForInward = [],
  fumigationsForLot = [],
  lookups,
  permissions,
  onChanged,
  onAdvanceStage,
  notify,
}) {
  const { canCreate, canUpdate, canApprove, canDelete } = permissions;
  const effectiveGradings = batchSourceGradings.length > 0 ? batchSourceGradings : gradingsForInward;

  const totalProcessedSoFar = useMemo(
    () => gradingsForInward.reduce((acc, g) => acc + Number(g.totalEggsProcessed || 0), 0),
    [gradingsForInward]
  );
  const remainingForGrading = inwardRecord
    ? Math.max(0, Number(inwardRecord.acceptedEggs || 0) - totalProcessedSoFar)
    : 0;

  const approvedGradingWithBalance = useMemo(
    () => effectiveGradings.find((g) => g.status === 'approved' && Number(g.settableEggs || 0) > 0),
    [effectiveGradings]
  );

  const [gradingForm, setGradingForm] = useState({
    gradingDate: getTodayKey(),
    totalEggsProcessed: '',
    settableEggs: '',
    crackedEggs: '0',
    dirtyEggs: '0',
    misshapenEggs: '0',
    otherRejectedEggs: '0',
    gradedByEmployee: '',
    remarks: '',
  });
  const [savingGrading, setSavingGrading] = useState(false);
  const [gradingError, setGradingError] = useState('');

  const [fumForm, setFumForm] = useState({
    fumigationDate: getTodayKey(),
    eggGrading: '',
    chemicalItem: '',
    quantity: '',
    unit: '',
    startTime: '08:00',
    endTime: '08:30',
    performedByEmployee: '',
    remarks: '',
  });
  const [savingFum, setSavingFum] = useState(false);
  const [fumError, setFumError] = useState('');

  useEffect(() => {
    setGradingForm((p) => ({
      ...p,
      totalEggsProcessed: remainingForGrading > 0 ? String(remainingForGrading) : '',
      settableEggs: remainingForGrading > 0 ? String(remainingForGrading) : '',
    }));
  }, [inwardRecord?._id, remainingForGrading]);

  const reconciliation = useMemo(() => {
    const total = Number(gradingForm.totalEggsProcessed || 0);
    const catSum =
      Number(gradingForm.settableEggs || 0) +
      Number(gradingForm.crackedEggs || 0) +
      Number(gradingForm.dirtyEggs || 0) +
      Number(gradingForm.misshapenEggs || 0) +
      Number(gradingForm.otherRejectedEggs || 0);
    return {
      total,
      catSum,
      diff: total - catSum,
      exceedsRemaining: total > remainingForGrading,
    };
  }, [gradingForm, remainingForGrading]);

  const handleCreateGrading = async (e, { finalize = false } = {}) => {
    if (e?.preventDefault) e.preventDefault();
    if (!inwardRecord || savingGrading) return;
    setGradingError('');
    if (reconciliation.total <= 0) return setGradingError('Total processed must be greater than zero.');
    if (reconciliation.diff !== 0) {
      return setGradingError(`Category totals (${reconciliation.catSum}) must equal Total Processed (${reconciliation.total}).`);
    }
    if (reconciliation.exceedsRemaining) {
      return setGradingError(`Total processed exceeds remaining inward accepted eggs (${remainingForGrading}).`);
    }
    setSavingGrading(true);
    try {
      await hatcheryApi.eggGradings.create(companyId, {
        branchId,
        gradingDate: gradingForm.gradingDate,
        eggInward: inwardRecord._id,
        totalEggsProcessed: Number(gradingForm.totalEggsProcessed),
        settableEggs: Number(gradingForm.settableEggs),
        crackedEggs: Number(gradingForm.crackedEggs || 0),
        dirtyEggs: Number(gradingForm.dirtyEggs || 0),
        misshapenEggs: Number(gradingForm.misshapenEggs || 0),
        otherRejectedEggs: Number(gradingForm.otherRejectedEggs || 0),
        gradedByEmployee: gradingForm.gradedByEmployee || null,
        remarks: gradingForm.remarks.trim(),
        finalize,
      });
      notify.success(finalize ? 'Egg grading saved & approved.' : 'Draft egg grading created.');
      await onChanged();
    } catch (err) {
      setGradingError(err?.message || 'Failed to save egg grading.');
    } finally {
      setSavingGrading(false);
    }
  };

  const handleApproveGrading = async (id) => {
    try {
      await hatcheryApi.eggGradings.approve(companyId, id);
      notify.success('Egg grading approved for Setter Loading.');
      await onChanged();
    } catch (err) {
      notify.error(err?.message || 'Failed to approve egg grading.');
    }
  };

  const handleDeleteGrading = async (id) => {
    try {
      await hatcheryApi.eggGradings.remove(companyId, id);
      notify.success('Draft grading deleted.');
      await onChanged();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete grading.');
    }
  };

  const handleCreateFumigation = async (e) => {
    e.preventDefault();
    if (savingFum) return;
    setFumError('');
    if (!fumForm.chemicalItem) return setFumError('Chemical from Temporary Masters is required.');
    if (!(Number(fumForm.quantity) > 0)) return setFumError('Quantity must be greater than zero.');
    if (!fumForm.unit.trim()) return setFumError('Unit is required.');
    if (fumForm.endTime <= fumForm.startTime) return setFumError('End time must be later than start time.');
    if (!fumForm.performedByEmployee) return setFumError('Performed By employee is required.');

    setSavingFum(true);
    try {
      await hatcheryApi.fumigations.create(companyId, {
        branchId,
        fumigationDate: fumForm.fumigationDate,
        eggGrading: fumForm.eggGrading || effectiveGradings[0]?._id || null,
        eggInward: inwardRecord?._id || effectiveGradings[0]?.eggInward?._id || effectiveGradings[0]?.eggInward || null,
        chemicalItem: fumForm.chemicalItem,
        quantity: Number(fumForm.quantity),
        unit: fumForm.unit.trim(),
        startTime: fumForm.startTime,
        endTime: fumForm.endTime,
        performedByEmployee: fumForm.performedByEmployee,
        remarks: fumForm.remarks.trim(),
      });
      notify.success('Fumigation log recorded (no stock deductions applied).');
      setFumForm((p) => ({ ...p, quantity: '', remarks: '' }));
      await onChanged();
    } catch (err) {
      setFumError(err?.message || 'Failed to save fumigation log.');
    } finally {
      setSavingFum(false);
    }
  };

  const chemicals = useMemo(
    () => (lookups?.testInventoryMasters?.fumigant_item || []).filter((c) => !branchId || String(c.branch) === String(branchId)),
    [lookups, branchId]
  );
  const employees = useMemo(
    () => (lookups?.employees || []).filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [lookups, branchId]
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Grading List + Next Action */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <strong style={{ fontSize: '0.95rem' }}>Egg Grading Records ({effectiveGradings.length})</strong>
          {inwardRecord && (
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
              Inward {inwardRecord.inwardNumber}: Accepted {formatInt(inwardRecord.acceptedEggs)} | Graded {formatInt(totalProcessedSoFar)} | Remaining {formatInt(remainingForGrading)}
            </div>
          )}
        </div>
        {approvedGradingWithBalance && onAdvanceStage && (
          <button type="button" className="btn btn-primary" onClick={() => onAdvanceStage('setter_loading')}>
            <span>Proceed to Setter Loading →</span>
          </button>
        )}
      </div>

      {effectiveGradings.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Grading #</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Processed</th>
                <th style={{ textAlign: 'right' }}>Settable</th>
                <th style={{ textAlign: 'right' }}>Cracked / Dirty / Other</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {effectiveGradings.map((g) => (
                <tr key={g._id}>
                  <td style={{ fontFamily: 'monospace', fontWeight: 700 }}>{g.gradingNumber}</td>
                  <td>{g.gradingDateKey}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(g.totalEggsProcessed)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(g.settableEggs)}</td>
                  <td style={{ textAlign: 'right' }}>{g.crackedEggs} / {g.dirtyEggs} / {(g.misshapenEggs || 0) + (g.otherRejectedEggs || 0)}</td>
                  <td>
                    <span style={{ padding: '0.15rem 0.5rem', borderRadius: '999px', fontSize: '0.74rem', fontWeight: 600, background: g.status === 'approved' ? '#ecfdf5' : '#fffbeb', color: g.status === 'approved' ? '#047857' : '#b45309' }}>
                      {g.status === 'approved' ? 'Approved' : 'Draft'}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem' }}>
                      {g.status === 'draft' && canApprove && (
                        <button type="button" className="btn btn-primary" style={{ padding: '0.2rem 0.55rem', fontSize: '0.75rem' }} onClick={() => handleApproveGrading(g._id)}>
                          <CheckCircle2 size={13} /> Approve
                        </button>
                      )}
                      {g.status === 'draft' && canDelete && (
                        <button type="button" className="btn-icon" onClick={() => handleDeleteGrading(g._id)} title="Delete Draft"><Trash2 size={14} /></button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Egg Grading Form when remaining accepted eggs exist */}
      {inwardRecord && remainingForGrading > 0 && (canCreate || canUpdate) && (
        <form onSubmit={(e) => handleCreateGrading(e, { finalize: false })} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <div style={{ fontWeight: 700, fontSize: '0.85rem' }}>Grade Remaining Accepted Eggs ({formatInt(remainingForGrading)} available)</div>
          {gradingError && <ErrorBanner message={gradingError} />}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group"><label className="form-label">Grading Date *</label><input type="date" className="form-control" value={gradingForm.gradingDate} onChange={(e) => setGradingForm((p) => ({ ...p, gradingDate: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Total Processed *</label><input type="number" min={1} max={remainingForGrading} step={1} className="form-control" value={gradingForm.totalEggsProcessed} onChange={(e) => setGradingForm((p) => ({ ...p, totalEggsProcessed: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Settable Eggs *</label><input type="number" min={0} step={1} className="form-control" value={gradingForm.settableEggs} onChange={(e) => setGradingForm((p) => ({ ...p, settableEggs: e.target.value }))} required /></div>
            <div className="form-group"><label className="form-label">Cracked</label><input type="number" min={0} step={1} className="form-control" value={gradingForm.crackedEggs} onChange={(e) => setGradingForm((p) => ({ ...p, crackedEggs: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Dirty</label><input type="number" min={0} step={1} className="form-control" value={gradingForm.dirtyEggs} onChange={(e) => setGradingForm((p) => ({ ...p, dirtyEggs: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Misshapen</label><input type="number" min={0} step={1} className="form-control" value={gradingForm.misshapenEggs} onChange={(e) => setGradingForm((p) => ({ ...p, misshapenEggs: e.target.value }))} /></div>
            <div className="form-group"><label className="form-label">Other Rejected</label><input type="number" min={0} step={1} className="form-control" value={gradingForm.otherRejectedEggs} onChange={(e) => setGradingForm((p) => ({ ...p, otherRejectedEggs: e.target.value }))} /></div>
            <div className="form-group">
              <label className="form-label">Graded By</label>
              <select className="form-control" value={gradingForm.gradedByEmployee} onChange={(e) => setGradingForm((p) => ({ ...p, gradedByEmployee: e.target.value }))}>
                <option value="">Select Employee...</option>
                {employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
          </div>
          {gradingForm.totalEggsProcessed !== '' && (
            <div style={{ fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', color: reconciliation.diff === 0 && !reconciliation.exceedsRemaining ? '#047857' : '#b91c1c' }}>
              <AlertTriangle size={14} />
              <span>{reconciliation.exceedsRemaining ? 'Exceeds available inward eggs.' : reconciliation.diff === 0 ? `Reconciled (${reconciliation.catSum} = ${reconciliation.total}).` : `Category mismatch by ${reconciliation.diff} eggs.`}</span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            <button type="submit" className="btn btn-secondary" disabled={savingGrading}><Save size={14} /> <span>Save Draft</span></button>
            {canApprove && (
              <button type="button" className="btn btn-primary" disabled={savingGrading} onClick={(e) => handleCreateGrading(e, { finalize: true })}>
                <CheckCircle2 size={14} /> <span>Save & Approve Grading</span>
              </button>
            )}
          </div>
        </form>
      )}

      {/* Fumigation Section */}
      <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ fontWeight: 700, fontSize: '0.88rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Wind size={15} /><span>Fumigation Logs ({fumigationsForLot.length})</span>
        </div>

        {fumigationsForLot.length > 0 && (
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead><tr><th>Fumigation #</th><th>Date & Time</th><th>Chemical</th><th>Quantity</th><th>Performed By</th></tr></thead>
              <tbody>
                {fumigationsForLot.map((f) => (
                  <tr key={f._id}>
                    <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{f.fumigationNumber}</td>
                    <td>{f.fumigationDateKey} ({f.startTime}–{f.endTime})</td>
                    <td>{f.chemicalItem ? `${f.chemicalItem.name} (${f.chemicalItem.code})` : f.chemicalNameSnapshot}</td>
                    <td>{f.quantity} {f.unit}</td>
                    <td>{f.performedByEmployee?.fullName || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {canCreate && (inwardRecord || effectiveGradings.length > 0) && (
          <form onSubmit={handleCreateFumigation} style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem', borderTop: '1px solid #e2e8f0', paddingTop: '0.7rem' }}>
            {fumError && <ErrorBanner message={fumError} />}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.7rem' }}>
              <div className="form-group"><label className="form-label">Fumigation Date *</label><input type="date" className="form-control" value={fumForm.fumigationDate} onChange={(e) => setFumForm((p) => ({ ...p, fumigationDate: e.target.value }))} required /></div>
              {effectiveGradings.length > 0 && (
                <div className="form-group">
                  <label className="form-label">Grading Lot</label>
                  <select className="form-control" value={fumForm.eggGrading} onChange={(e) => setFumForm((p) => ({ ...p, eggGrading: e.target.value }))}>
                    <option value="">Auto / All Linked</option>
                    {effectiveGradings.map((g) => <option key={g._id} value={g._id}>{g.gradingNumber}</option>)}
                  </select>
                </div>
              )}
              <div className="form-group">
                <label className="form-label">Chemical (Temp. Master) *</label>
                <select
                  className="form-control"
                  value={fumForm.chemicalItem}
                  onChange={(e) => {
                    const cId = e.target.value;
                    const cDoc = chemicals.find((c) => String(c._id) === String(cId));
                    setFumForm((p) => ({ ...p, chemicalItem: cId, unit: cDoc?.defaultUnit || p.unit }));
                  }}
                  required
                >
                  <option value="">Select Chemical...</option>
                  {chemicals.map((c) => <option key={c._id} value={c._id}>{c.name} ({c.code})</option>)}
                </select>
              </div>
              <div className="form-group"><label className="form-label">Quantity *</label><input type="number" step="0.01" min="0.01" className="form-control" value={fumForm.quantity} onChange={(e) => setFumForm((p) => ({ ...p, quantity: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">Unit *</label><input type="text" className="form-control" value={fumForm.unit} onChange={(e) => setFumForm((p) => ({ ...p, unit: e.target.value }))} placeholder="mL, L, g" required /></div>
              <div className="form-group"><label className="form-label">Start Time *</label><input type="time" className="form-control" value={fumForm.startTime} onChange={(e) => setFumForm((p) => ({ ...p, startTime: e.target.value }))} required /></div>
              <div className="form-group"><label className="form-label">End Time *</label><input type="time" className="form-control" value={fumForm.endTime} onChange={(e) => setFumForm((p) => ({ ...p, endTime: e.target.value }))} required /></div>
              <div className="form-group">
                <label className="form-label">Performed By *</label>
                <select className="form-control" value={fumForm.performedByEmployee} onChange={(e) => setFumForm((p) => ({ ...p, performedByEmployee: e.target.value }))} required>
                  <option value="">Select Employee...</option>
                  {employees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-secondary" disabled={savingFum}><Save size={14} /> <span>{savingFum ? 'Logging...' : 'Record Fumigation'}</span></button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
