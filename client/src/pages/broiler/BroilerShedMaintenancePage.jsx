import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Eye, Pencil, Send, CheckCircle2, XCircle, Trash2, Lock, X, History } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import api from '../../api/broilerShedMaintenance.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const MAINTENANCE_STEPS = [
  { id: 'document', title: 'Document & Member', subtitle: 'Branch, member, type' },
  { id: 'sheds', title: 'Shed Details', subtitle: 'One or more sheds' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY_DRAFT = {
  documentDate: new Date().toISOString().slice(0, 10),
  branchId: '',
  memberId: '',
  approvedByEmployeeId: '',
  maintenanceType: 'Square Feet Increase',
  capacityChange: '',
  remarks: '',
};

const EMPTY_SHED = {
  shedId: '', shedCode: '', shedName: '', roofType: '', floorType: '', ebPhase: '',
  waterSource: '', phValue: '', waterTanks: 0, shedType: 'Deep Litter', lengthFt: '', breadthFt: '',
};

const round2 = (n) => Math.round(n * 100) / 100;

export default function BroilerShedMaintenancePage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('broiler_shed_maintenance.create');
  const canUpdate = hasPermission('broiler_shed_maintenance.update');
  const canApprove = hasPermission('broiler_shed_maintenance.approve');

  const [options, setOptions] = useState({
    branches: [], employees: [], members: [],
    maintenanceTypes: ['Square Feet Increase'],
    roofTypes: [], floorTypes: [], ebPhases: [], waterSources: [],
    shedTypes: ['Deep Litter', 'Semi-Closed', 'EC', 'Other'],
  });
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [nextCode, setNextCode] = useState('');
  const [form, setForm] = useState(EMPTY_DRAFT);
  const [entries, setEntries] = useState([]);
  const [shedDraft, setShedDraft] = useState(EMPTY_SHED);
  const [saving, setSaving] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [histData, setHistData] = useState(null);

  const loadOptions = useCallback(async () => {
    if (!companyId) return;
    try { const r = await api.getOptions(companyId); if (r) setOptions((p) => ({ ...p, ...r })); } catch { /* ignore */ }
  }, [companyId]);

  const loadRows = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const r = await api.list(companyId, { search: search.trim(), status: statusFilter });
      setItems(r?.items || []);
    } catch (e) { setError(e?.message || 'Failed to load maintenance records.'); }
    finally { setLoading(false); }
  }, [companyId, search, statusFilter]);

  useEffect(() => { loadOptions(); }, [loadOptions]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const selectedMember = options.members.find((m) => String(m._id) === String(form.memberId)) || null;
  const eligibleMembers = form.branchId ? options.members.filter((m) => String(m.branchId) === String(form.branchId)) : options.members;

  const existingCap = selectedMember ? Math.max(Number(selectedMember.farmCapacitySqFt) || 0, Number(selectedMember.registeredShedCapacity) || 0) : 0;
  const totalShedCap = round2(entries.reduce((s, e) => s + (Number(e.shedAreaSqFt) || 0), 0));
  const changeVal = form.capacityChange === '' ? round2(Math.max(0, totalShedCap - existingCap)) : Number(form.capacityChange) || 0;
  const revisedCap = round2(Math.max(existingCap + changeVal, totalShedCap));
  const draftArea = (() => {
    const l = Number(shedDraft.lengthFt);
    const b = Number(shedDraft.breadthFt);
    return l > 0 && b > 0 ? round2(l * b) : 0;
  })();

  const openAdd = () => {
    setEditing(null); setForm(EMPTY_DRAFT); setEntries([]); setShedDraft(EMPTY_SHED); setError(''); setNextCode(''); setModalOpen(true);
    if (companyId) api.getNextCode(companyId).then((r) => setNextCode(r?.nextDocumentNumber || '')).catch(() => {});
  };

  const openEdit = (row) => {
    setEditing(row); setError(''); setShedDraft(EMPTY_SHED);
    setForm({
      documentDate: row.documentDate ? new Date(row.documentDate).toISOString().slice(0, 10) : EMPTY_DRAFT.documentDate,
      branchId: row.branchId?._id || row.branchId || '',
      memberId: row.memberId?._id || row.memberId || '',
      approvedByEmployeeId: row.approvedByEmployeeId?._id || row.approvedByEmployeeId || '',
      maintenanceType: row.maintenanceType || 'Square Feet Increase',
      capacityChange: row.capacityChange ?? '',
      remarks: row.remarks || '',
    });
    setEntries(row.shedEntries || []);
    setModalOpen(true);
  };

  const handleMemberSelect = (memberId) => {
    setForm((p) => ({ ...p, memberId }));
    const m = options.members.find((x) => String(x._id) === String(memberId));
    if (m && Array.isArray(m.sheds)) {
      setEntries(m.sheds.map((s) => ({
        shedId: s._id, shedCode: s.shedCode, shedName: s.shedName,
        roofType: s.roofType || '', floorType: s.floorType || '', ebPhase: s.ebPhase || '',
        waterSource: s.waterSource || '', phValue: s.phValue ?? '', waterTanks: s.waterTanks ?? 0,
        shedType: s.shedType || 'Deep Litter', lengthFt: s.lengthFt || '', breadthFt: s.widthFt || '',
        shedAreaSqFt: s.shedAreaSqFt || 0,
      })));
    } else {
      setEntries([]);
    }
  };

  const addShedEntry = () => {
    const l = Number(shedDraft.lengthFt);
    const b = Number(shedDraft.breadthFt);
    if (!shedDraft.shedName.trim()) { setError('Shed Name is required.'); return; }
    if (!Number.isFinite(l) || l <= 0 || !Number.isFinite(b) || b <= 0) { setError('Length and Breadth must be positive.'); return; }
    if (shedDraft.phValue !== '' && (Number(shedDraft.phValue) < 0 || Number(shedDraft.phValue) > 14)) { setError('pH must be 0–14.'); return; }
    const entry = { ...shedDraft, lengthFt: l, breadthFt: b, shedAreaSqFt: round2(l * b), waterTanks: Number(shedDraft.waterTanks) || 0, phValue: shedDraft.phValue === '' ? null : Number(shedDraft.phValue) };
    setError('');
    if (shedDraft._idx !== undefined) {
      setEntries((prev) => prev.map((x, i) => (i === shedDraft._idx ? entry : x)));
    } else {
      setEntries((prev) => [...prev, entry]);
    }
    setShedDraft(EMPTY_SHED);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.branchId || !form.memberId || entries.length === 0) {
      setError('Branch, Member, and at least one Shed entry are required.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        ...form,
        approvedByEmployeeId: form.approvedByEmployeeId || null,
        capacityChange: form.capacityChange === '' ? null : Number(form.capacityChange),
        shedEntries: entries.map(({ _idx, ...rest }) => rest),
      };
      if (editing) await api.update(companyId, editing._id, payload);
      else await api.create(companyId, payload);
      setModalOpen(false);
      loadRows();
    } catch (err) { setError(err?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const act = async (fn, msg) => {
    if (!window.confirm(msg)) return;
    try { await fn(); loadRows(); loadOptions(); }
    catch (err) { setError(err?.message || 'Action failed.'); }
  };

  const handleReject = async (row) => {
    const reason = window.prompt(`Rejection reason for ${row.documentNumber}:`);
    if (!reason || !reason.trim()) return;
    try { await api.reject(companyId, row._id, reason.trim()); loadRows(); }
    catch (err) { setError(err?.message || 'Reject failed.'); }
  };

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '1400px', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#64748b', marginBottom: '4px', letterSpacing: '0.02em' }}>
            Commercial Broiler / Masters / <span style={{ color: '#2563eb' }}>Member Shed Maintenance</span>
          </div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>Member Shed Maintenance</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Square Feet Increase &amp; shed specification maintenance with maker-checker approval.
          </p>
        </div>
        {canCreate && <button type="button" className="btn btn-primary" onClick={openAdd} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><Plus size={15} /> New Maintenance</button>}
      </div>

      {error && !modalOpen && <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '14px 16px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap', background: '#f8fafc' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
            <input className="form-input" style={{ paddingLeft: '32px' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search doc no., member code or name..." />
          </div>
          <select className="form-input" style={{ width: '170px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            {['Draft', 'Pending Approval', 'Approved', 'Rejected'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th>Doc No.</th><th>Date</th><th>Member</th><th>Type</th><th>Existing</th><th>Change</th><th>Revised</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading...</td></tr>
                : items.length === 0 ? <tr><td colSpan={9} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No maintenance records found.</td></tr>
                : items.map((r) => (
                  <tr key={r._id}>
                    <td><strong>{r.documentNumber}</strong></td>
                    <td>{r.documentDate ? new Date(r.documentDate).toLocaleDateString('en-IN') : '—'}</td>
                    <td>{r.memberNameSnapshot} <span style={{ color: '#64748b', fontSize: '0.76rem' }}>({r.memberCodeSnapshot})</span></td>
                    <td>{r.maintenanceType}</td>
                    <td>{r.existingFarmCapacity}</td>
                    <td>+{r.capacityChange}</td>
                    <td><strong>{r.revisedFarmCapacity}</strong></td>
                    <td><span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: '#f1f5f9', color: '#0f172a' }}>{r.status}</span></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-icon" title="View" onClick={() => setViewing(r)}><Eye size={14} /></button>
                      <button type="button" className="btn btn-icon" title="History" onClick={() => api.getHistory(companyId, r._id).then((res) => setHistData(res || null)).catch(() => {})}><History size={14} /></button>
                      {canUpdate && r.status === 'Draft' && <button type="button" className="btn btn-icon" title="Edit Draft" onClick={() => openEdit(r)}><Pencil size={14} /></button>}
                      {canCreate && r.status === 'Draft' && <button type="button" className="btn btn-icon" title="Submit" onClick={() => act(() => api.submit(companyId, r._id), `Submit ${r.documentNumber} for approval?`)}><Send size={14} color="#2563eb" /></button>}
                      {canApprove && ['Submitted', 'Pending Approval'].includes(r.status) && <button type="button" className="btn btn-icon" title="Approve" onClick={() => act(() => api.approve(companyId, r._id), `Approve ${r.documentNumber} and update farm capacity?`)}><CheckCircle2 size={14} color="#16a34a" /></button>}
                      {canApprove && ['Submitted', 'Pending Approval'].includes(r.status) && <button type="button" className="btn btn-icon" title="Reject" onClick={() => handleReject(r)}><XCircle size={14} color="#dc2626" /></button>}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '940px', width: '96%', maxHeight: '92vh', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>{editing ? `Edit Maintenance — ${editing.documentNumber}` : 'New Member Shed Maintenance'}</h3>
              <button type="button" className="btn btn-icon" onClick={() => setModalOpen(false)}><X size={18} /></button>
            </div>
            {error && <div style={{ marginBottom: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

            <StepperForm steps={MAINTENANCE_STEPS} getErrors={() => (entries.length ? {} : { shedEntries: 'Add at least one shed entry.' })} onSubmit={handleSave} style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <FormStep id="document">
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '10px' }}>
                <div><label className="form-label">Document No. <Lock size={11} /></label><input className="form-input" value={editing ? editing.documentNumber : nextCode || 'Loading...'} readOnly disabled style={{ background: '#f1f5f9', fontWeight: 700, fontFamily: 'monospace' }} /></div>
                <div><label className="form-label">Document Date *</label><input className="form-input" type="date" value={form.documentDate} onChange={(e) => setForm((p) => ({ ...p, documentDate: e.target.value }))} required /></div>
                <div><label className="form-label">Branch *</label><select className="form-input" value={form.branchId} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value, memberId: '' }))} required><option value="">Select Branch</option>{options.branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}</select></div>
                <div><label className="form-label">Member / Farm *</label><select className="form-input" value={form.memberId} onChange={(e) => handleMemberSelect(e.target.value)} required><option value="">Select Member</option>{eligibleMembers.map((m) => <option key={m._id} value={m._id}>{m.memberName} ({m.memberCode})</option>)}</select></div>
                <div><label className="form-label">Approved By (Employee)</label><select className="form-input" value={form.approvedByEmployeeId} onChange={(e) => setForm((p) => ({ ...p, approvedByEmployeeId: e.target.value }))}><option value="">Select Employee</option>{options.employees.map((em) => <option key={em._id} value={em._id}>{em.fullName} ({em.employeeCode})</option>)}</select></div>
                <div><label className="form-label">Maintenance Type *</label><select className="form-input" value={form.maintenanceType} onChange={(e) => setForm((p) => ({ ...p, maintenanceType: e.target.value }))}>{options.maintenanceTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                <div><label className="form-label">Farm Status <Lock size={11} /></label><input className="form-input" value={selectedMember?.farmStatus || '—'} readOnly disabled style={{ background: '#f1f5f9' }} /></div>
                <div><label className="form-label">Capacity Change (Sq.Ft.)</label><input className="form-input" type="number" min={0} step="0.01" value={form.capacityChange} onChange={(e) => setForm((p) => ({ ...p, capacityChange: e.target.value }))} placeholder="Auto from sheds" /></div>
              </div>
              </FormStep>

              <FormStep id="sheds" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div data-review-skip style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: '8px' }}>
                <div><label className="form-label">Shed Name *</label><input className="form-input" value={shedDraft.shedName} onChange={(e) => setShedDraft((p) => ({ ...p, shedName: e.target.value }))} /></div>
                <div><label className="form-label">Roof Type</label><select className="form-input" value={shedDraft.roofType} onChange={(e) => setShedDraft((p) => ({ ...p, roofType: e.target.value }))}><option value="">Select</option>{options.roofTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                <div><label className="form-label">Floor Type</label><select className="form-input" value={shedDraft.floorType} onChange={(e) => setShedDraft((p) => ({ ...p, floorType: e.target.value }))}><option value="">Select</option>{options.floorTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                <div><label className="form-label">EB Phase</label><select className="form-input" value={shedDraft.ebPhase} onChange={(e) => setShedDraft((p) => ({ ...p, ebPhase: e.target.value }))}><option value="">Select</option>{options.ebPhases.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                <div><label className="form-label">Water Source</label><select className="form-input" value={shedDraft.waterSource} onChange={(e) => setShedDraft((p) => ({ ...p, waterSource: e.target.value }))}><option value="">Select</option>{options.waterSources.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                <div><label className="form-label">pH (0–14)</label><input className="form-input" type="number" step="0.1" min={0} max={14} value={shedDraft.phValue} onChange={(e) => setShedDraft((p) => ({ ...p, phValue: e.target.value }))} /></div>
                <div><label className="form-label">Water Tanks</label><input className="form-input" type="number" min={0} value={shedDraft.waterTanks} onChange={(e) => setShedDraft((p) => ({ ...p, waterTanks: e.target.value }))} /></div>
                <div><label className="form-label">Shed Type</label><select className="form-input" value={shedDraft.shedType} onChange={(e) => setShedDraft((p) => ({ ...p, shedType: e.target.value }))}>{options.shedTypes.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
                <div><label className="form-label">Length *</label><input className="form-input" type="number" min={0.1} step="0.1" value={shedDraft.lengthFt} onChange={(e) => setShedDraft((p) => ({ ...p, lengthFt: e.target.value }))} /></div>
                <div><label className="form-label">Breadth *</label><input className="form-input" type="number" min={0.1} step="0.1" value={shedDraft.breadthFt} onChange={(e) => setShedDraft((p) => ({ ...p, breadthFt: e.target.value }))} /></div>
                <div><label className="form-label">Area (Sq.Ft.) <Lock size={10} /></label><input className="form-input" value={draftArea} readOnly disabled style={{ background: '#e2e8f0', fontWeight: 700 }} /></div>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
                  <button type="button" className="btn btn-primary" onClick={addShedEntry}>{shedDraft._idx !== undefined ? 'Update' : 'Add'}</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setShedDraft(EMPTY_SHED)}>Clear</button>
                </div>
              </div>

              <div data-field="shedEntries" style={{ overflowX: 'auto' }} data-review-label="Sheds" data-review-value={entries.map((s) => `${s.shedName} (${s.shedAreaSqFt} sq.ft)`).join(', ')}>
              <table className="table" style={{ width: '100%', fontSize: '0.8rem' }}>
                <thead><tr><th>Shed</th><th>Roof</th><th>Floor</th><th>EB</th><th>Water</th><th>pH</th><th>Tanks</th><th>L × B</th><th>Sq.Ft</th><th></th></tr></thead>
                <tbody>
                  {entries.length === 0 ? <tr><td colSpan={10} style={{ textAlign: 'center', color: '#64748b', padding: '12px' }}>No shed entries added yet.</td></tr> : entries.map((s, i) => (
                    <tr key={i}>
                      <td><strong>{s.shedName}</strong></td><td>{s.roofType || '—'}</td><td>{s.floorType || '—'}</td><td>{s.ebPhase || '—'}</td><td>{s.waterSource || '—'}</td>
                      <td>{s.phValue ?? '—'}</td><td>{s.waterTanks ?? 0}</td><td>{s.lengthFt} × {s.breadthFt}</td><td><strong>{s.shedAreaSqFt}</strong></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <button type="button" className="btn btn-icon" onClick={() => setShedDraft({ ...s, _idx: i })}><Pencil size={13} /></button>
                        <button type="button" className="btn btn-icon" onClick={() => setEntries((p) => p.filter((_, idx) => idx !== i))}><Trash2 size={13} /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
              </FormStep>

              <FormStep id="review" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <FormReview />
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', padding: '10px 14px', fontSize: '0.84rem' }}>
                <div><strong>Existing Capacity:</strong> {existingCap} sq.ft</div>
                <div><strong>Capacity Change:</strong> +{changeVal} sq.ft</div>
                <div><strong>Revised Capacity:</strong> {revisedCap} sq.ft</div>
                <div><strong>Total Shed-wise:</strong> {totalShedCap} sq.ft</div>
              </div>
              </FormStep>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: '#64748b' }}>
                <span>Note: SMS notifications are currently unavailable (no SMS service configured).</span>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Exit</button>
                  <StepperActions disabled={saving}>
                    <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Draft'}</button>
                  </StepperActions>
                </div>
              </div>
            </StepperForm>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '640px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}><h3 style={{ margin: 0 }}>{viewing.documentNumber} — {viewing.status}</h3><button type="button" className="btn btn-icon" onClick={() => setViewing(null)}><X size={18} /></button></div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.85rem' }}>
              <div><strong>Member:</strong> {viewing.memberNameSnapshot} ({viewing.memberCodeSnapshot})</div>
              <div><strong>Type:</strong> {viewing.maintenanceType}</div>
              <div><strong>Existing Capacity:</strong> {viewing.existingFarmCapacity} sq.ft</div>
              <div><strong>Change:</strong> +{viewing.capacityChange} sq.ft</div>
              <div><strong>Revised Capacity:</strong> {viewing.revisedFarmCapacity} sq.ft</div>
              <div><strong>Total Shed-wise:</strong> {viewing.totalShedCapacity} sq.ft</div>
              {viewing.rejectionReason && <div style={{ gridColumn: '1 / -1', color: '#991b1b' }}><strong>Rejection Reason:</strong> {viewing.rejectionReason}</div>}
            </div>
          </div>
        </div>
      )}

      {histData && (
        <div className="modal-overlay" onClick={() => setHistData(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px' }}><h3 style={{ margin: 0 }}>History — {histData.documentNumber}</h3><button type="button" className="btn btn-icon" onClick={() => setHistData(null)}><X size={18} /></button></div>
            {(histData.history || []).map((h, i) => (
              <div key={i} style={{ padding: '8px 10px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', marginBottom: '6px', fontSize: '0.82rem' }}>
                <strong>{h.action}</strong> ({h.fromStatus ? `${h.fromStatus} → ` : ''}{h.toStatus}) — {h.note}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
