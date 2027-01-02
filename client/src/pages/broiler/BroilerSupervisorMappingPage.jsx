import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Power, Eye, X } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import broilerApi from '../../api/broiler.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const MAPPING_STEPS = [
  { id: 'supervisor', title: 'Supervisor & Branch', subtitle: 'Employee, branch, FPO' },
  { id: 'route', title: 'Route & Date', subtitle: 'Route and start' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY = { branchId: '', fpoId: '', employeeId: '', routeName: '', effectiveFrom: '' };

export default function BroilerSupervisorMappingPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('broiler_masters.create');
  const canDisable = hasPermission('broiler_masters.disable');

  const [lookups, setLookups] = useState({ branches: [], fpos: [], employees: [] });
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const loadLookups = useCallback(async () => {
    if (!companyId) return;
    try { const r = await broilerApi.getLookups(companyId); setLookups(r || { branches: [], fpos: [], employees: [] }); } catch { /* ignore */ }
  }, [companyId]);

  const loadRows = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try { const r = await broilerApi.listSupervisorMappings(companyId); setItems(r?.items || []); }
    catch (e) { setError(e?.message || 'Failed to load supervisor mappings.'); }
    finally { setLoading(false); }
  }, [companyId]);

  useEffect(() => { loadLookups(); }, [loadLookups]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await broilerApi.createSupervisorMapping(companyId, { ...form, effectiveFrom: form.effectiveFrom || undefined });
      setModalOpen(false);
      setForm(EMPTY);
      loadRows();
    } catch (err) { setError(err?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const toggleStatus = async (r) => {
    if (!window.confirm(`Mark mapping as ${r.status === 'Active' ? 'Inactive' : 'Active'}?`)) return;
    try { await broilerApi.toggleSupervisorMappingStatus(companyId, r._id); loadRows(); }
    catch (err) { setError(err?.message || 'Status update failed.'); }
  };

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Supervisor Mapping</h2>
          <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>Assign existing Employees as field supervisors for FPO routes, villages &amp; members.</p>
        </div>
        {canCreate && <button type="button" className="btn btn-primary" onClick={() => { setForm(EMPTY); setError(''); setModalOpen(true); }}><Plus size={15} /> Add Mapping</button>}
      </div>

      {error && !modalOpen && <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflowX: 'auto' }}>
        <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr><th>Employee</th><th>FPO</th><th>Branch</th><th>Route</th><th>Effective From</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
          <tbody>
            {loading ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading mappings...</td></tr>
              : items.length === 0 ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No supervisor mappings found.</td></tr>
              : items.map((r) => (
                <tr key={r._id}>
                  <td><strong>{r.employeeId?.fullName || '—'}</strong> <span style={{ color: '#64748b', fontSize: '0.78rem' }}>{r.employeeId?.employeeCode}</span></td>
                  <td>{r.fpoId?.fpoName || '—'}</td>
                  <td>{r.branchId?.name || '—'}</td>
                  <td>{r.routeName || '—'}</td>
                  <td>{r.effectiveFrom ? new Date(r.effectiveFrom).toLocaleDateString('en-IN') : '—'}</td>
                  <td><span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: r.status === 'Active' ? '#dcfce7' : '#fee2e2', color: r.status === 'Active' ? '#166534' : '#991b1b' }}>{r.status}</span></td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <button type="button" className="btn btn-icon" title="View" onClick={() => setViewing(r)}><Eye size={15} /></button>
                    {canDisable && <button type="button" className="btn btn-icon" title="Toggle Status" onClick={() => toggleStatus(r)}><Power size={15} /></button>}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '540px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>Add Supervisor Mapping</h3><button type="button" className="btn btn-icon" onClick={() => setModalOpen(false)}><X size={18} /></button></div>
            {error && <div style={{ marginBottom: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}
            <StepperForm steps={MAPPING_STEPS} onSubmit={handleSave} style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <FormStep id="supervisor" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Employee (Supervisor) *</label><select className="form-input" value={form.employeeId} onChange={(e) => setForm((p) => ({ ...p, employeeId: e.target.value }))} required><option value="">Select Employee</option>{lookups.employees.map((em) => <option key={em._id} value={em._id}>{em.fullName} ({em.employeeCode})</option>)}</select></div>
              <div><label className="form-label">Branch *</label><select className="form-input" value={form.branchId} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))} required><option value="">Select Branch</option>{lookups.branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</select></div>
              <div><label className="form-label">FPO *</label><select className="form-input" value={form.fpoId} onChange={(e) => setForm((p) => ({ ...p, fpoId: e.target.value }))} required><option value="">Select FPO</option>{lookups.fpos.map((fp) => <option key={fp._id} value={fp._id}>{fp.fpoName}</option>)}</select></div>
              </FormStep>

              <FormStep id="route" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div><label className="form-label">Route Name</label><input className="form-input" value={form.routeName} onChange={(e) => setForm((p) => ({ ...p, routeName: e.target.value }))} placeholder="e.g. Route Kolar" /></div>
              <div><label className="form-label">Effective From</label><input className="form-input" type="date" value={form.effectiveFrom} onChange={(e) => setForm((p) => ({ ...p, effectiveFrom: e.target.value }))} /></div>
              </FormStep>

              <FormStep id="review">
                <FormReview />
              </FormStep>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <StepperActions disabled={saving}>
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Create Mapping'}</button>
                </StepperActions>
              </div>
            </StepperForm>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>{viewing.employeeId?.fullName || 'Mapping'}</h3><button type="button" className="btn btn-icon" onClick={() => setViewing(null)}><X size={18} /></button></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.88rem' }}>
              <div><strong>Employee Code:</strong> {viewing.employeeId?.employeeCode || '—'}</div>
              <div><strong>FPO:</strong> {viewing.fpoId?.fpoName || '—'}</div>
              <div><strong>Branch:</strong> {viewing.branchId?.name || '—'}</div>
              <div><strong>Route:</strong> {viewing.routeName || '—'}</div>
              <div><strong>Status:</strong> {viewing.status}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
