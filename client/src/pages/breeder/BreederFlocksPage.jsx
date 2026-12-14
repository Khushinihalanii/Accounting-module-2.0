import React, { useState, useEffect, useCallback } from 'react';
import { Bird, Plus, Search, Edit2, Trash2, Save, CheckCircle2, ListPlus } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';

const LIFECYCLE_STAGES = [
  'Chick / Brooding',
  'Growing',
  'Pre-Lay',
  'Production / Laying',
  'Depleting',
  'Closed',
];

const EMPTY_FORM = {
  flockCode: '',
  flockName: '',
  breed: '',
  branch: '',
  hatchDate: '',
  placementDate: new Date().toISOString().slice(0, 10),
  openingMaleCount: 500,
  openingFemaleCount: 5000,
  liveMaleCount: 500,
  liveFemaleCount: 5000,
  lifecycleStage: 'Chick / Brooding',
  status: 'active',
  remarks: '',
  currentSheds: [],
};

export default function BreederFlocksPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;

  const canCreate = hasPermission('breeder_flocks.create');
  const canUpdate = hasPermission('breeder_flocks.update');
  const canClose = hasPermission('breeder_flocks.approve');
  const canDelete = hasPermission('breeder_flocks.delete');

  const [flocks, setFlocks] = useState([]);
  const [breeds, setBreeds] = useState([]);
  const [sheds, setSheds] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loadingCode, setLoadingCode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const [flockRes, breedRes, shedRes, lookupRes] = await Promise.all([
        breederApi.listFlocks(companyId, { search: search || undefined, status: statusFilter || undefined }),
        breederApi.listBreeds(companyId, { status: 'active' }).catch(() => []),
        breederApi.listSheds(companyId).catch(() => []),
        breederApi.getLookups(companyId).catch(() => ({})),
      ]);
      const lookups = lookupRes?.data || lookupRes || {};
      setFlocks(Array.isArray(flockRes) ? flockRes : flockRes?.data || []);
      setBreeds(Array.isArray(breedRes) ? breedRes : breedRes?.data || []);
      setSheds(Array.isArray(shedRes) ? shedRes : shedRes?.data || []);
      setBranches(lookups.branches || []);
    } catch (err) {
      notify.error(err.message || 'Failed to load breeder flocks.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = async () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      breed: breeds[0]?._id || '',
      placementDate: new Date().toISOString().slice(0, 10),
    });
    setFormError('');
    setModalOpen(true);
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await breederApi.getNextFlockCode(companyId);
      setForm((prev) => ({ ...prev, flockCode: res?.code || res?.nextCode || res?.data?.code || '' }));
    } catch {
      // ignore
    } finally {
      setLoadingCode(false);
    }
  };

  const openEditModal = (flock) => {
    setEditing(flock);
    setFormError('');
    setForm({
      flockCode: flock.flockCode || '',
      flockName: flock.flockName || '',
      breed: flock.breed?._id || flock.breed || '',
      branch: flock.branch?._id || flock.branch || '',
      hatchDate: flock.hatchDate ? new Date(flock.hatchDate).toISOString().slice(0, 10) : '',
      placementDate: flock.placementDate ? new Date(flock.placementDate).toISOString().slice(0, 10) : '',
      openingMaleCount: flock.openingMaleCount ?? 0,
      openingFemaleCount: flock.openingFemaleCount ?? 0,
      liveMaleCount: flock.liveMaleCount ?? 0,
      liveFemaleCount: flock.liveFemaleCount ?? 0,
      lifecycleStage: flock.lifecycleStage || 'Chick / Brooding',
      status: flock.status || 'active',
      remarks: flock.remarks || '',
      currentSheds: (flock.currentSheds || []).map((s) => ({
        shed: s.shed?._id || s.shed || '',
        maleCount: s.maleCount ?? 0,
        femaleCount: s.femaleCount ?? 0,
      })),
    });
    setModalOpen(true);
  };

  const addShedRow = () => {
    setForm((prev) => ({
      ...prev,
      currentSheds: [...prev.currentSheds, { shed: sheds[0]?._id || '', maleCount: 0, femaleCount: 0 }],
    }));
  };

  const updateShedRow = (idx, field, val) => {
    setForm((prev) => ({
      ...prev,
      currentSheds: prev.currentSheds.map((r, i) =>
        i === idx ? { ...r, [field]: field === 'shed' ? val : Number(val || 0) } : r
      ),
    }));
  };

  const removeShedRow = (idx) => {
    setForm((prev) => ({
      ...prev,
      currentSheds: prev.currentSheds.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!companyId) return;
    setSaving(true);
    setFormError('');
    try {
      const payload = {
        ...form,
        branch: form.branch || null,
        hatchDate: form.hatchDate || null,
        openingMaleCount: Number(form.openingMaleCount || 0),
        openingFemaleCount: Number(form.openingFemaleCount || 0),
        liveMaleCount: editing ? Number(form.liveMaleCount || 0) : Number(form.openingMaleCount || 0),
        liveFemaleCount: editing ? Number(form.liveFemaleCount || 0) : Number(form.openingFemaleCount || 0),
        currentSheds: form.currentSheds.filter((r) => Boolean(r.shed)),
      };
      if (editing?._id) {
        await breederApi.updateFlock(companyId, editing._id, payload);
        notify.success('Breeder flock updated successfully.');
      } else {
        await breederApi.createFlock(companyId, payload);
        notify.success('Breeder flock created & linked 1:1 with Operational Batch and Cost Centre.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || 'Failed to save breeder flock.');
    } finally {
      setSaving(false);
    }
  };

  const handleCloseFlock = async (flock) => {
    if (!companyId) return;
    if (!window.confirm(`Close flock "${flock.flockName}" (${flock.flockCode})? This marks both Flock and linked Operational Batch completed.`)) return;
    try {
      await breederApi.closeFlock(companyId, flock._id, {});
      notify.success('Breeder flock closed.');
      await loadData();
    } catch (err) {
      notify.error(err.message || 'Failed to close flock.');
    }
  };

  const handleDelete = async (flock) => {
    if (!companyId) return;
    if (!window.confirm(`Delete flock "${flock.flockName}" (${flock.flockCode})?`)) return;
    try {
      await breederApi.deleteFlock(companyId, flock._id);
      notify.success('Breeder flock deleted.');
      await loadData();
    } catch (err) {
      notify.error(err.message || 'Failed to delete flock.');
    }
  };

  if (!companyId) {
    return <div className="card" style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>Select a company first.</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.35rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
            <Bird size={22} style={{ color: '#2563eb' }} />
            Flock / Batch Management
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>
            Each Breeder Flock is automatically linked 1:1 with an ERP Operational Batch (&ldquo;Breeder Flock&rdquo;) and Cost Centre.
          </p>
        </div>
        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Plus size={16} />
            New Flock Batch
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '0.9rem 1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 360 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search by flock code or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: '2rem', height: 36 }}
          />
        </div>
        <select className="form-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 170, height: 36 }}>
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="closed">Closed</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Flock Code</th>
                <th>Flock Name</th>
                <th>Breed</th>
                <th>Stage</th>
                <th>Live Birds (M / F)</th>
                <th>Operational Batch</th>
                <th>Cost Centre</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Loading breeder flocks...</td></tr>
              ) : flocks.length === 0 ? (
                <tr><td colSpan={9} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>No breeder flocks found.</td></tr>
              ) : (
                flocks.map((f) => (
                  <tr key={f._id}>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4, fontSize: '0.8rem' }}>
                        {f.flockCode}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{f.flockName}</td>
                    <td>{f.breed?.breedName || f.breed?.breedCode || '-'}</td>
                    <td>{f.lifecycleStage}</td>
                    <td>{f.liveMaleCount} M / {f.liveFemaleCount} F</td>
                    <td>
                      {f.operationalBatch ? (
                        <span style={{ fontSize: '0.78rem', fontFamily: 'monospace', backgroundColor: '#ecfeff', color: '#0e7490', padding: '2px 7px', borderRadius: 4 }}>
                          {f.operationalBatch.code}
                        </span>
                      ) : '-'}
                    </td>
                    <td>
                      {f.costCentre ? (
                        <span style={{ fontSize: '0.78rem', fontFamily: 'monospace', backgroundColor: '#f3e8ff', color: '#6b21a8', padding: '2px 7px', borderRadius: 4 }}>
                          {f.costCentre.code || f.costCentre.name}
                        </span>
                      ) : '-'}
                    </td>
                    <td>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        backgroundColor: f.status === 'active' ? '#dcfce7' : f.status === 'closed' ? '#e2e8f0' : '#fef3c7',
                        color: f.status === 'active' ? '#166534' : f.status === 'closed' ? '#334155' : '#92400e',
                      }}>
                        {f.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canUpdate && f.status !== 'closed' && (
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEditModal(f)} style={{ marginRight: 6 }} title="Edit Flock">
                          <Edit2 size={14} />
                        </button>
                      )}
                      {canClose && f.status === 'active' && (
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleCloseFlock(f)} style={{ marginRight: 6, color: '#059669' }} title="Close Flock Batch">
                          <CheckCircle2 size={14} />
                        </button>
                      )}
                      {canDelete && f.status !== 'closed' && (
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleDelete(f)} style={{ color: '#dc2626' }} title="Delete Flock">
                          <Trash2 size={14} />
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit Flock — ${editing.flockCode}` : 'New Breeder Flock Batch'} size="lg">
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {formError && (
            <div style={{ padding: '0.75rem', borderRadius: 6, backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>
              {formError}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
            <AutoCodeField
              label="Flock Code"
              value={form.flockCode}
              onChange={(val) => setForm((p) => ({ ...p, flockCode: val }))}
              loading={loadingCode}
              disabled={Boolean(editing)}
              required
            />
            <div>
              <label className="form-label">Flock Name *</label>
              <input className="form-input" value={form.flockName} onChange={(e) => setForm((p) => ({ ...p, flockName: e.target.value }))} placeholder="e.g. Cobb Batch 2026-A" required />
            </div>
            <div>
              <label className="form-label">Breed *</label>
              <select className="form-select" value={form.breed} onChange={(e) => setForm((p) => ({ ...p, breed: e.target.value }))} required>
                <option value="">-- Select Breed --</option>
                {breeds.map((b) => <option key={b._id} value={b._id}>{b.breedName} ({b.breedCode})</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Placement Date *</label>
              <input type="date" className="form-input" value={form.placementDate} onChange={(e) => setForm((p) => ({ ...p, placementDate: e.target.value }))} required />
            </div>
            <div>
              <label className="form-label">Hatch Date</label>
              <input type="date" className="form-input" value={form.hatchDate} onChange={(e) => setForm((p) => ({ ...p, hatchDate: e.target.value }))} />
            </div>
            <div>
              <label className="form-label">Lifecycle Stage</label>
              <select className="form-select" value={form.lifecycleStage} onChange={(e) => setForm((p) => ({ ...p, lifecycleStage: e.target.value }))}>
                {LIFECYCLE_STAGES.filter((s) => s !== 'Closed').map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Opening Male Count</label>
              <input type="number" min="0" className="form-input" value={form.openingMaleCount} onChange={(e) => setForm((p) => ({ ...p, openingMaleCount: e.target.value }))} />
            </div>
            <div>
              <label className="form-label">Opening Female Count</label>
              <input type="number" min="0" className="form-input" value={form.openingFemaleCount} onChange={(e) => setForm((p) => ({ ...p, openingFemaleCount: e.target.value }))} />
            </div>
            <div>
              <label className="form-label">Branch</label>
              <select className="form-select" value={form.branch} onChange={(e) => setForm((p) => ({ ...p, branch: e.target.value }))}>
                <option value="">Default Unit Branch</option>
                {branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
              </select>
            </div>
          </div>

          <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <span style={{ fontWeight: 600, fontSize: '0.875rem' }}>Shed Housing Allocation (Optional)</span>
              <button type="button" className="btn btn-sm btn-secondary" onClick={addShedRow} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <ListPlus size={14} /> Assign Shed
              </button>
            </div>
            {form.currentSheds.length > 0 && (
              <table className="table" style={{ fontSize: '0.82rem' }}>
                <thead>
                  <tr>
                    <th>Shed</th>
                    <th>Male Birds</th>
                    <th>Female Birds</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {form.currentSheds.map((row, idx) => (
                    <tr key={idx}>
                      <td>
                        <select className="form-select" value={row.shed} onChange={(e) => updateShedRow(idx, 'shed', e.target.value)}>
                          <option value="">-- Select Shed --</option>
                          {sheds.filter((s) => s.status !== 'inactive').map((s) => (
                            <option key={s._id} value={s._id}>{s.shedName} ({s.shedCode}, cap {s.capacityBirds})</option>
                          ))}
                        </select>
                      </td>
                      <td><input type="number" min="0" className="form-input" value={row.maleCount} onChange={(e) => updateShedRow(idx, 'maleCount', e.target.value)} /></td>
                      <td><input type="number" min="0" className="form-input" value={row.femaleCount} onChange={(e) => updateShedRow(idx, 'femaleCount', e.target.value)} /></td>
                      <td><button type="button" className="btn btn-sm btn-secondary" onClick={() => removeShedRow(idx)} style={{ color: '#dc2626' }}>x</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Save size={15} /> {saving ? 'Saving...' : 'Save Flock Batch'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
