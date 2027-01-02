import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Search, Eye, Pencil, Power, X } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import broilerApi from '../../api/broiler.js';
import StepperForm, { FormReview, FormStep, StepperActions } from '../../components/common/StepperForm.jsx';

const SHG_STEPS = [
  { id: 'place', title: 'Branch & Village', subtitle: 'Where the group is' },
  { id: 'group', title: 'Group Details', subtitle: 'Name and leader' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

const EMPTY = { branchId: '', fpoId: '', villageId: '', shgName: '', leaderName: '', formationDate: '' };

export default function BroilerShgPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canCreate = hasPermission('broiler_masters.create');
  const canUpdate = hasPermission('broiler_masters.update');
  const canDisable = hasPermission('broiler_masters.disable');

  const [lookups, setLookups] = useState({ branches: [], fpos: [], villages: [] });
  const [items, setItems] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const loadLookups = useCallback(async () => {
    if (!companyId) return;
    try { const r = await broilerApi.getLookups(companyId); setLookups(r || { branches: [], fpos: [], villages: [] }); } catch { /* ignore */ }
  }, [companyId]);

  const loadRows = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const r = await broilerApi.listShgs(companyId, search.trim());
      const list = r?.items || [];
      setItems(statusFilter ? list.filter((x) => x.status === statusFilter) : list);
    } catch (e) { setError(e?.message || 'Failed to load SHGs.'); }
    finally { setLoading(false); }
  }, [companyId, search, statusFilter]);

  useEffect(() => { loadLookups(); }, [loadLookups]);
  useEffect(() => { loadRows(); }, [loadRows]);

  const openAdd = () => { setEditing(null); setForm(EMPTY); setError(''); setModalOpen(true); };
  const openEdit = (r) => {
    setEditing(r);
    setForm({
      branchId: r.branchId?._id || r.branchId || '',
      fpoId: r.fpoId?._id || r.fpoId || '',
      villageId: r.villageId?._id || r.villageId || '',
      shgName: r.shgName || '',
      leaderName: r.leaderName || '',
      formationDate: r.formationDate ? new Date(r.formationDate).toISOString().slice(0, 10) : '',
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, formationDate: form.formationDate || null };
      if (editing) await broilerApi.updateShg(companyId, editing._id, payload);
      else await broilerApi.createShg(companyId, payload);
      setModalOpen(false);
      loadRows();
    } catch (err) { setError(err?.message || 'Save failed.'); }
    finally { setSaving(false); }
  };

  const toggleStatus = async (r) => {
    if (!window.confirm(`Mark SHG ${r.shgCode} as ${r.status === 'Active' ? 'Inactive' : 'Active'}?`)) return;
    try { await broilerApi.toggleShgStatus(companyId, r._id); loadRows(); }
    catch (err) { setError(err?.message || 'Status update failed.'); }
  };

  return (
    <div style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>SHG Master</h2>
          <p style={{ margin: '3px 0 0', fontSize: '0.84rem', color: '#64748b' }}>Self Help Groups linked to FPO, Branch &amp; Village Master.</p>
        </div>
        {canCreate && <button type="button" className="btn btn-primary" onClick={openAdd}><Plus size={15} /> Add SHG</button>}
      </div>

      {error && !modalOpen && <div style={{ padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}

      <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
        <div style={{ display: 'flex', gap: '10px', padding: '12px 14px', borderBottom: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
            <Search size={15} color="#94a3b8" style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)' }} />
            <input className="form-input" style={{ paddingLeft: '32px' }} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search SHG code, name, leader..." />
          </div>
          <select className="form-input" style={{ width: '150px' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th>Code</th><th>SHG Name</th><th>Leader</th><th>FPO</th><th>Village</th><th>Status</th><th style={{ textAlign: 'right' }}>Actions</th></tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>Loading SHGs...</td></tr>
                : items.length === 0 ? <tr><td colSpan={7} style={{ textAlign: 'center', padding: '24px', color: '#64748b' }}>No SHGs found.</td></tr>
                : items.map((r) => (
                  <tr key={r._id}>
                    <td><strong>{r.shgCode}</strong></td>
                    <td>{r.shgName}</td>
                    <td>{r.leaderName || '—'}</td>
                    <td>{r.fpoId?.fpoName || '—'}</td>
                    <td>{r.villageId?.villageName || '—'}</td>
                    <td><span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 8px', borderRadius: '999px', background: r.status === 'Active' ? '#dcfce7' : '#fee2e2', color: r.status === 'Active' ? '#166534' : '#991b1b' }}>{r.status}</span></td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button type="button" className="btn btn-icon" title="View" onClick={() => setViewing(r)}><Eye size={15} /></button>
                      {canUpdate && <button type="button" className="btn btn-icon" title="Edit" onClick={() => openEdit(r)}><Pencil size={15} /></button>}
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
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
              <h3 style={{ margin: 0 }}>{editing ? `Edit SHG — ${editing.shgCode}` : 'Add SHG'}</h3>
              <button type="button" className="btn btn-icon" onClick={() => setModalOpen(false)}><X size={18} /></button>
            </div>
            {error && <div style={{ marginBottom: '10px', padding: '8px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>{error}</div>}
            <StepperForm steps={(editing ? SHG_STEPS.slice(1) : SHG_STEPS)} onSubmit={handleSave} style={{ flex: '0 0 auto', display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <FormStep id="place" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              {!editing && (
                <>
                  <div><label className="form-label">Branch *</label><select className="form-input" value={form.branchId} onChange={(e) => setForm((p) => ({ ...p, branchId: e.target.value }))} required><option value="">Select Branch</option>{lookups.branches.map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}</select></div>
                  <div><label className="form-label">FPO *</label><select className="form-input" value={form.fpoId} onChange={(e) => setForm((p) => ({ ...p, fpoId: e.target.value }))} required><option value="">Select FPO</option>{lookups.fpos.map((fp) => <option key={fp._id} value={fp._id}>{fp.fpoName}</option>)}</select></div>
                  <div style={{ gridColumn: '1 / -1' }}><label className="form-label">Village *</label><select className="form-input" value={form.villageId} onChange={(e) => setForm((p) => ({ ...p, villageId: e.target.value }))} required><option value="">Select Village</option>{lookups.villages.map((v) => <option key={v._id} value={v._id}>{v.villageName} ({v.villageCode})</option>)}</select></div>
                </>
              )}
              </FormStep>

              <FormStep id="group" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div><label className="form-label">SHG Name *</label><input className="form-input" value={form.shgName} onChange={(e) => setForm((p) => ({ ...p, shgName: e.target.value }))} required /></div>
              <div><label className="form-label">Leader Name</label><input className="form-input" value={form.leaderName} onChange={(e) => setForm((p) => ({ ...p, leaderName: e.target.value }))} /></div>
              <div><label className="form-label">Formation Date</label><input className="form-input" type="date" value={form.formationDate} onChange={(e) => setForm((p) => ({ ...p, formationDate: e.target.value }))} /></div>
              </FormStep>

              <FormStep id="review">
                <FormReview />
              </FormStep>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <StepperActions disabled={saving}>
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : editing ? 'Update SHG' : 'Create SHG'}</button>
                </StepperActions>
              </div>
            </StepperForm>
          </div>
        </div>
      )}

      {viewing && (
        <div className="modal-overlay" onClick={() => setViewing(null)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px', width: '95%', overflowY: 'auto', padding: '20px 24px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}><h3 style={{ margin: 0 }}>{viewing.shgName} ({viewing.shgCode})</h3><button type="button" className="btn btn-icon" onClick={() => setViewing(null)}><X size={18} /></button></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.88rem' }}>
              <div><strong>Leader:</strong> {viewing.leaderName || '—'}</div>
              <div><strong>FPO:</strong> {viewing.fpoId?.fpoName || '—'}</div>
              <div><strong>Branch:</strong> {viewing.branchId?.name || '—'}</div>
              <div><strong>Village:</strong> {viewing.villageId?.villageName || '—'}</div>
              <div><strong>Status:</strong> {viewing.status}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
