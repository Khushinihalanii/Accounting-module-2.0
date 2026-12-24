import React, { useState, useEffect, useMemo } from 'react';
import { Syringe, PackageCheck, Save, AlertCircle, ArrowRight } from 'lucide-react';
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

export default function VaccinationPackingStagePanel({
  companyId,
  branchId,
  batch,
  pullouts = [],
  vaccinationPackings = [],
  lookups = {},
  employees = [],
  permissions,
  onChanged,
  onAdvanceStage,
  notify,
}) {
  const { canCreate, canUpdate } = permissions;
  const savedPullout = pullouts[0] || null;
  const savedRecord = vaccinationPackings[0] || null;
  const availableSaleableChicks = Number(
    savedPullout?.gradeASaleableDOCs ?? savedRecord?.totalSaleableChicksAvailable ?? 0
  );

  const branchEmployees = useMemo(
    () => employees.filter((e) => !e.branchId || !branchId || String(e.branchId) === String(branchId)),
    [employees, branchId]
  );

  const vaccines = useMemo(
    () =>
      (lookups?.testInventoryMasters?.vaccine_item || []).filter(
        (v) => !branchId || String(v.branch) === String(branchId)
      ),
    [lookups, branchId]
  );

  const packingBoxes = useMemo(
    () =>
      (lookups?.testInventoryMasters?.packing_box_item || []).filter(
        (b) => !branchId || String(b.branch) === String(branchId)
      ),
    [lookups, branchId]
  );

  const [correcting, setCorrecting] = useState(false);
  const [form, setForm] = useState({
    vaccinationDate: getTodayKey(),
    vaccinationTime: '11:00',
    vaccineItem: '',
    vaccineQty: '',
    vaccineUnit: '',
    vaccinationDetails: '',
    packingBoxItem: '',
    chicksVaccinated: String(availableSaleableChicks || ''),
    boxesPacked: '',
    chicksPerBox: '100',
    extraBufferChicks: '0',
    packingDetails: '',
    performedByEmployee: '',
    remarks: '',
  });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    setCorrecting(false);
    setFormError('');
    setForm({
      vaccinationDate: getTodayKey(),
      vaccinationTime: '11:00',
      vaccineItem: vaccines[0]?._id || '',
      vaccineQty: '',
      vaccineUnit: vaccines[0]?.defaultUnit || '',
      vaccinationDetails: '',
      packingBoxItem: packingBoxes[0]?._id || '',
      chicksVaccinated: availableSaleableChicks > 0 ? String(availableSaleableChicks) : '0',
      boxesPacked:
        availableSaleableChicks > 0 ? String(Math.floor(availableSaleableChicks / 100)) : '0',
      chicksPerBox: '100',
      extraBufferChicks:
        availableSaleableChicks > 0 ? String(availableSaleableChicks % 100) : '0',
      packingDetails: '',
      performedByEmployee: '',
      remarks: '',
    });
  }, [batch._id, availableSaleableChicks, vaccines.length, packingBoxes.length]);

  const recon = useMemo(() => {
    const vaccinated = Number(form.chicksVaccinated || 0);
    const boxes = Number(form.boxesPacked || 0);
    const perBox = Number(form.chicksPerBox || 0);
    const buffer = Number(form.extraBufferChicks || 0);
    const totalPacked = boxes * perBox + buffer;
    return {
      vaccinated,
      boxes,
      perBox,
      buffer,
      totalPacked,
      unpackedSaleable: Math.max(0, availableSaleableChicks - totalPacked),
      vaccinatedExceeds: vaccinated > availableSaleableChicks,
      packedExceeds: totalPacked > availableSaleableChicks,
    };
  }, [form, availableSaleableChicks]);

  const startCorrection = () => {
    if (!savedRecord) return;
    setForm({
      vaccinationDate: savedRecord.vaccinationDateKey,
      vaccinationTime: savedRecord.vaccinationTime,
      vaccineItem: savedRecord.vaccineItem?._id || savedRecord.vaccineItem || '',
      vaccineQty: savedRecord.vaccineQty !== undefined ? String(savedRecord.vaccineQty) : '',
      vaccineUnit: savedRecord.vaccineUnit || '',
      vaccinationDetails: savedRecord.vaccinationDetails || '',
      packingBoxItem: savedRecord.packingBoxItem?._id || savedRecord.packingBoxItem || '',
      chicksVaccinated: String(savedRecord.chicksVaccinated ?? 0),
      boxesPacked: String(savedRecord.boxesPacked ?? 0),
      chicksPerBox: String(savedRecord.chicksPerBox ?? 0),
      extraBufferChicks: String(savedRecord.extraBufferChicks ?? 0),
      packingDetails: savedRecord.packingDetails || '',
      performedByEmployee:
        savedRecord.performedByEmployee?._id || savedRecord.performedByEmployee || '',
      remarks: savedRecord.remarks || '',
    });
    setFormError('');
    setCorrecting(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId || saving) return;
    setFormError('');

    if (recon.vaccinatedExceeds) {
      return setFormError(
        `Chicks vaccinated (${recon.vaccinated}) exceed available saleable Grade-A chicks (${availableSaleableChicks}).`
      );
    }
    if (recon.packedExceeds) {
      return setFormError(
        `Total chicks packed (${recon.totalPacked}) exceed available saleable Grade-A chicks (${availableSaleableChicks}).`
      );
    }
    if (recon.boxes > 0 && recon.perBox < 1) {
      return setFormError('Chicks per box must be at least 1 when boxes packed is greater than zero.');
    }
    if (recon.vaccinated > 0 && !form.vaccineItem) {
      return setFormError(
        'Select a Vaccine from Temporary Inventory Masters when recording vaccinated chicks.'
      );
    }
    if (recon.vaccinated === 0 && recon.totalPacked === 0) {
      return setFormError('Enter at least one vaccinated chick or packed chick count.');
    }

    const payload = {
      branchId,
      batch: batch._id,
      vaccinationDate: form.vaccinationDate,
      vaccinationTime: form.vaccinationTime,
      vaccineItem: form.vaccineItem || null,
      vaccineQty: form.vaccineQty !== '' ? Number(form.vaccineQty) : 0,
      vaccineUnit: form.vaccineUnit.trim(),
      vaccinationDetails: form.vaccinationDetails.trim(),
      packingBoxItem: form.packingBoxItem || null,
      chicksVaccinated: recon.vaccinated,
      boxesPacked: recon.boxes,
      chicksPerBox: recon.perBox,
      extraBufferChicks: recon.buffer,
      packingDetails: form.packingDetails.trim(),
      performedByEmployee: form.performedByEmployee || null,
      remarks: form.remarks.trim(),
    };

    setSaving(true);
    try {
      if (correcting && savedRecord) {
        await hatcheryApi.vaccinationPackings.update(companyId, savedRecord._id, {
          ...payload,
          expectedUpdatedAt: savedRecord.updatedAt,
        });
        notify.success('Vaccination & packing correction saved.');
      } else {
        await hatcheryApi.vaccinationPackings.create(companyId, payload);
        notify.success('Vaccination & packing recorded (no stock deductions applied).');
      }
      setCorrecting(false);
      await onChanged(batch._id);
    } catch (err) {
      setFormError(err?.message || 'Failed to save vaccination & packing.');
    } finally {
      setSaving(false);
    }
  };

  const showForm =
    (!savedRecord && batch.lifecycleStatus === 'Pullout Completed') ||
    (correcting && batch.lifecycleStatus === 'Vaccination & Packing Completed');
  const canSubmit = correcting ? canUpdate : canCreate;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
      <div>
        <strong style={{ fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
          <Syringe size={16} /><span>Vaccination & DOC Packing</span>
        </strong>
        <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.15rem' }}>
          Batch {batch.batchNumber} • Pullout {savedPullout?.pulloutNumber || '—'} • Available Saleable Grade-A Chicks: {formatInt(availableSaleableChicks)} (Temporary Inventory dropdowns only — no stock deduction)
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.65rem' }}>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#eff6ff', border: '1px solid #bfdbfe' }}>
          <div style={{ fontSize: '0.72rem', color: '#1d4ed8' }}>Incubation Batch</div>
          <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{batch.batchNumber}</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Pullout Reference</div>
          <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{savedPullout?.pulloutNumber || '—'}</div>
        </div>
        <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
          <div style={{ fontSize: '0.72rem', color: '#047857' }}>Saleable Grade-A Chicks</div>
          <div style={{ fontWeight: 700, color: '#047857' }}>{formatInt(availableSaleableChicks)}</div>
        </div>
        {savedRecord && (
          <div style={{ padding: '0.65rem', borderRadius: '6px', background: '#ecfdf5', border: '1px solid #a7f3d0' }}>
            <div style={{ fontSize: '0.72rem', color: '#047857' }}>Packed ({savedRecord.boxesPacked} boxes)</div>
            <div style={{ fontWeight: 700, color: '#047857' }}>{formatInt(savedRecord.totalChicksPacked)} chicks</div>
          </div>
        )}
      </div>

      {savedRecord && !correcting && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <strong style={{ fontSize: '0.86rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <PackageCheck size={15} color="#047857" />
              <span>Saved Record {savedRecord.recordNumber}</span>
            </strong>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {canUpdate && batch.lifecycleStatus === 'Vaccination & Packing Completed' && (
                <button type="button" className="btn btn-secondary" onClick={startCorrection}>
                  Correct Vaccination & Packing
                </button>
              )}
              {['Vaccination & Packing Completed', 'Partially Dispatched'].includes(batch.lifecycleStatus) && onAdvanceStage && (
                <button type="button" className="btn btn-primary" onClick={() => onAdvanceStage('doc_dispatch')}>
                  <span>Proceed to DOC Dispatch</span>
                  <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th>Date / Time</th>
                  <th>Vaccine</th>
                  <th style={{ textAlign: 'right' }}>Chicks Vaccinated</th>
                  <th>Packing Box</th>
                  <th style={{ textAlign: 'right' }}>Boxes × Per Box</th>
                  <th style={{ textAlign: 'right' }}>Buffer</th>
                  <th style={{ textAlign: 'right' }}>Total Packed</th>
                  <th>Staff</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>{savedRecord.vaccinationDateKey} {savedRecord.vaccinationTime}</td>
                  <td>
                    {savedRecord.vaccineItem?.name || savedRecord.vaccineNameSnapshot || '—'}
                    {savedRecord.vaccineQty > 0 ? ` (${savedRecord.vaccineQty} ${savedRecord.vaccineUnit || ''})` : ''}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatInt(savedRecord.chicksVaccinated)}</td>
                  <td>{savedRecord.packingBoxItem?.name || savedRecord.packingBoxNameSnapshot || '—'}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(savedRecord.boxesPacked)} × {formatInt(savedRecord.chicksPerBox)}</td>
                  <td style={{ textAlign: 'right' }}>{formatInt(savedRecord.extraBufferChicks)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#047857' }}>{formatInt(savedRecord.totalChicksPacked)}</td>
                  <td>{savedRecord.performedByEmployee?.fullName || '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {(savedRecord.vaccinationDetails || savedRecord.packingDetails || savedRecord.remarks) && (
            <div style={{ fontSize: '0.82rem', color: '#475569', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              {savedRecord.vaccinationDetails && <div><strong>Vaccination Details:</strong> {savedRecord.vaccinationDetails}</div>}
              {savedRecord.packingDetails && <div><strong>Packing Details:</strong> {savedRecord.packingDetails}</div>}
              {savedRecord.remarks && <div><strong>Remarks:</strong> {savedRecord.remarks}</div>}
            </div>
          )}
        </div>
      )}

      {showForm && canSubmit && (
        <form onSubmit={handleSave} style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '0.9rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          {formError && <ErrorBanner message={formError} />}
          {vaccines.length === 0 && (
            <div style={{ padding: '0.6rem 0.75rem', borderRadius: '6px', background: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.8rem', color: '#92400e', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <AlertCircle size={15} />
              <span>No active Vaccines found in Temporary Inventory Masters for this branch. Add a Vaccine under Masters → Temp. Inventory Masters if you want to record vaccinated chicks.</span>
            </div>
          )}

          <strong style={{ fontSize: '0.86rem' }}>{correcting ? 'Correct Vaccination & Packing Record' : 'Vaccination Details'}</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Vaccination Date *</label>
              <input type="date" className="form-control" value={form.vaccinationDate} onChange={(e) => setForm((p) => ({ ...p, vaccinationDate: e.target.value }))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Vaccination Time *</label>
              <input type="time" className="form-control" value={form.vaccinationTime} onChange={(e) => setForm((p) => ({ ...p, vaccinationTime: e.target.value }))} required />
            </div>
            <div className="form-group">
              <label className="form-label">Vaccine (Temp. Inventory Master)</label>
              <select
                className="form-control"
                value={form.vaccineItem}
                onChange={(e) => {
                  const vId = e.target.value;
                  const vDoc = vaccines.find((v) => String(v._id) === String(vId));
                  setForm((p) => ({ ...p, vaccineItem: vId, vaccineUnit: vDoc?.defaultUnit || p.vaccineUnit }));
                }}
              >
                <option value="">Select Vaccine...</option>
                {vaccines.map((v) => <option key={v._id} value={v._id}>{v.name} ({v.code})</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Vaccine Quantity Used</label>
              <input type="number" min="0" step="0.01" className="form-control" value={form.vaccineQty} onChange={(e) => setForm((p) => ({ ...p, vaccineQty: e.target.value }))} placeholder="0" />
            </div>
            <div className="form-group">
              <label className="form-label">Vaccine Unit</label>
              <input type="text" className="form-control" value={form.vaccineUnit} onChange={(e) => setForm((p) => ({ ...p, vaccineUnit: e.target.value }))} placeholder="doses, mL, vials" />
            </div>
            <div className="form-group">
              <label className="form-label">Chicks Vaccinated</label>
              <input type="number" min={0} max={availableSaleableChicks} step={1} className="form-control" value={form.chicksVaccinated} onChange={(e) => setForm((p) => ({ ...p, chicksVaccinated: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Staff / Employee (Optional)</label>
              <select className="form-control" value={form.performedByEmployee} onChange={(e) => setForm((p) => ({ ...p, performedByEmployee: e.target.value }))}>
                <option value="">Select Employee...</option>
                {branchEmployees.map((emp) => <option key={emp._id} value={emp._id}>{emp.fullName} ({emp.employeeCode})</option>)}
              </select>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Vaccination Details</label>
            <input type="text" className="form-control" value={form.vaccinationDetails} onChange={(e) => setForm((p) => ({ ...p, vaccinationDetails: e.target.value }))} placeholder="Strain, batch/lot info, route (e.g., Marek's SC / Spray)" />
          </div>

          <strong style={{ fontSize: '0.86rem' }}>DOC Packing Details</strong>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Packing Box Material (Optional)</label>
              <select className="form-control" value={form.packingBoxItem} onChange={(e) => setForm((p) => ({ ...p, packingBoxItem: e.target.value }))}>
                <option value="">Select Packing Box...</option>
                {packingBoxes.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label">Boxes Packed</label>
              <input type="number" min={0} step={1} className="form-control" value={form.boxesPacked} onChange={(e) => setForm((p) => ({ ...p, boxesPacked: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Chicks per Box</label>
              <input type="number" min={0} step={1} className="form-control" value={form.chicksPerBox} onChange={(e) => setForm((p) => ({ ...p, chicksPerBox: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Extra / Buffer Chicks</label>
              <input type="number" min={0} step={1} className="form-control" value={form.extraBufferChicks} onChange={(e) => setForm((p) => ({ ...p, extraBufferChicks: e.target.value }))} />
            </div>
            <div className="form-group">
              <label className="form-label">Total Chicks Packed</label>
              <input type="text" className="form-control" value={formatInt(recon.totalPacked)} disabled style={{ fontWeight: 700, color: recon.packedExceeds ? '#b91c1c' : '#047857', background: recon.packedExceeds ? '#fef2f2' : '#ecfdf5' }} />
            </div>
          </div>

          <div style={{ fontSize: '0.8rem', color: recon.vaccinatedExceeds || recon.packedExceeds ? '#b91c1c' : '#047857' }}>
            {recon.vaccinatedExceeds
              ? `Vaccinated (${formatInt(recon.vaccinated)}) exceeds available saleable chicks (${formatInt(availableSaleableChicks)}).`
              : recon.packedExceeds
                ? `Packed total (${formatInt(recon.totalPacked)}) exceeds available saleable chicks (${formatInt(availableSaleableChicks)}).`
                : `Reconciled against ${formatInt(availableSaleableChicks)} Grade-A chicks • Remaining unpacked: ${formatInt(recon.unpackedSaleable)}`}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem' }}>
            <div className="form-group">
              <label className="form-label">Packing Details</label>
              <input type="text" className="form-control" value={form.packingDetails} onChange={(e) => setForm((p) => ({ ...p, packingDetails: e.target.value }))} placeholder="Box labeling, grading notes, holding bay" />
            </div>
            <div className="form-group">
              <label className="form-label">Remarks</label>
              <input type="text" className="form-control" value={form.remarks} onChange={(e) => setForm((p) => ({ ...p, remarks: e.target.value }))} />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
            {correcting && (
              <button type="button" className="btn btn-secondary" onClick={() => setCorrecting(false)} disabled={saving}>Cancel</button>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              <Save size={15} /> <span>{saving ? 'Saving...' : correcting ? 'Save Correction' : 'Complete Vaccination & Packing'}</span>
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
