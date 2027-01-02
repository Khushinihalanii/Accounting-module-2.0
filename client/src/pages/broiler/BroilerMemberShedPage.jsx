import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Eye, Power, X } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import broilerApi from '../../api/broiler.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const MEMBER_SHED_STEPS = [
  { id: 'shed', title: 'Member & Shed', subtitle: 'Name and type' },
  { id: 'size', title: 'Size & Ownership', subtitle: 'Area and capacity' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY = { memberId: '', shedName: '', shedType: 'Deep Litter', shedAreaSqFt: '', maxBirdCapacity: '', ownershipType: 'Owned' };

export default function BroilerMemberShedPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('broiler_masters.create');
  const canDisable = hasPermission('broiler_masters.disable');

  const [lookups, setLookups] = useState({ members: [] });
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const loadLookups = useCallback(async () => {
    if (!companyId) return;
    try { const r = await broilerApi.getLookups(companyId); setLookups(r || { members: [] }); } catch { /* ignore */ }
  }, [companyId]);

  const loadRows = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const r = await broilerApi.listMemberSheds(companyId, search.trim());
      const list = r?.items || [];
      setItems(statusFilter ? list.filter((x) => x.status === statusFilter) : list);
    } catch (e) { setError(e?.message || 'Failed to load member sheds.'); }
    finally { setLoading(false); }
  }, [companyId, search, statusFilter]);

  useEffect(() => { loadLookups(); }, [loadLookups]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await broilerApi.createMemberShed(companyId, {
        ...form,
        shedAreaSqFt: Number(form.shedAreaSqFt),
        maxBirdCapacity: Number(form.maxBirdCapacity),
      });
      setModalOpen(false);
      setForm(EMPTY);
      loadRows();
    } catch (err) { setError(err?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const toggleStatus = async (r) => {
    if (!window.confirm(`Mark Shed ${r.shedCode} as ${r.status === 'Active' ? 'Inactive' : 'Active'}?`)) return;
    try { await broilerApi.toggleMemberShedStatus(companyId, r._id); loadRows(); }
    catch (err) { setError(err?.message || 'Status update failed.'); }
  };

  return (
    <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '18px', maxWidth: '1400px', width: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ fontSize: '0.74rem', fontWeight: 600, color: '#64748b', marginBottom: '4px', letterSpacing: '0.02em' }}>
            Commercial Broiler / Masters / <span style={{ color: '#2563eb' }}>Member Shed Master</span>
          </div>
          <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>Member Shed Master</h2>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#64748b' }}>Farmer-owned Commercial Broiler sheds (separate from Breeder unit sheds).</p>
        </div>
        {canCreate && <button type="button" className="btn btn-primary" onClick={() => { setForm(EMPTY); setError(''); setModalOpen(true); }} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}><Plus size={15} /> Add Member Shed</button>}
      </div>

      {error && !modalOpen && <div style={{ padding: '10px 14px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '14px 16px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap', background: '#f8fafc' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
            <input className="form-input" style={{ paddingLeft: '32px' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search shed code or name..." />
          </div>
          <select className="form-input" style={{ width: '160px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th>Shed Code</th><th>Shed Name</th><th>Member</th><th>Type</th><th>Area (Sq.Ft)</th><th>Max Birds</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={8} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading sheds...</td></tr>
                : items.length === 0 ? <tr><td colSpan={8} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No member sheds found.</td></tr>
                : items.map((r) => (
                  <tr key={r._id}>
                    <td><strong>{r.shedCode}</strong></td>
                    <td>{r.shedName}</td>
                    <td>{r.memberId?.memberName || '—'}</td>
                    <td>{r.shedType}</td>
                    <td>{r.shedAreaSqFt}</td>
                    <td>{r.maxBirdCapacity}</td>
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
      </div>

      {modalOpen && (
        <div className="modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '580px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>Add Member Shed</h3><button type="button" className="btn btn-icon" onClick={() => setModalOpen(false)}><X size={18} /></button></div>
            {error && <div style={{ marginBottom: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}
            <StepperForm steps={MEMBER_SHED_STEPS} onSubmit={handleSave} style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <FormStep id="shed" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Member *</label><select className="form-input" value={form.memberId} onChange={(e) => setForm((p) => ({ ...p, memberId: e.target.value }))} required><option value="">Select Member</option>{lookups.members.map((m) => <option key={m._id} value={m._id}>{m.memberName} ({m.memberCode})</option>)}</select></div>
              <div><label className="form-label">Shed Name *</label><input className="form-input" value={form.shedName} onChange={(e) => setForm((p) => ({ ...p, shedName: e.target.value }))} required /></div>
              <div><label className="form-label">Shed Type</label><select className="form-input" value={form.shedType} onChange={(e) => setForm((p) => ({ ...p, shedType: e.target.value }))}><option value="Deep Litter">Deep Litter</option><option value="Semi-Closed">Semi-Closed</option><option value="EC">EC</option><option value="Other">Other</option></select></div>
              </FormStep>

              <FormStep id="size" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div><label className="form-label">Area (Sq.Ft) *</label><input className="form-input" type="number" min={1} value={form.shedAreaSqFt} onChange={(e) => setForm((p) => ({ ...p, shedAreaSqFt: e.target.value }))} required /></div>
              <div><label className="form-label">Max Bird Capacity *</label><input className="form-input" type="number" min={1} value={form.maxBirdCapacity} onChange={(e) => setForm((p) => ({ ...p, maxBirdCapacity: e.target.value }))} required /></div>
              <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Ownership Type</label><select className="form-input" value={form.ownershipType} onChange={(e) => setForm((p) => ({ ...p, ownershipType: e.target.value }))}><option value="Owned">Owned</option><option value="Leased">Leased</option><option value="Family">Family</option></select></div>
              </FormStep>

              <FormStep id="review">
                <FormReview />
              </FormStep>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <StepperActions disabled={saving}>
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Create Shed'}</button>
                </StepperActions>
              </div>
            </StepperForm>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>{viewing.shedName} ({viewing.shedCode})</h3><button type="button" className="btn btn-icon" onClick={() => setViewing(null)}><X size={18} /></button></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.88rem' }}>
              <div><strong>Member:</strong> {viewing.memberId?.memberName || '—'}</div>
              <div><strong>Village:</strong> {viewing.villageId?.villageName || '—'}</div>
              <div><strong>Type:</strong> {viewing.shedType}</div>
              <div><strong>Area:</strong> {viewing.shedAreaSqFt} sq.ft</div>
              <div><strong>Capacity:</strong> {viewing.maxBirdCapacity} birds</div>
              <div><strong>Ownership:</strong> {viewing.ownershipType}</div>
              <div><strong>Status:</strong> {viewing.status}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
