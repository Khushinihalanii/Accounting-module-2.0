import React, { useState, useEffect, useCallback } from 'react';
import { Home, Plus, Search, Edit2, Trash2, Save } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { breederApi } from '../../api/breeder.js';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';

const SHED_TYPES = ['Brooding', 'Growing', 'Laying', 'Isolation', 'Deep Litter', 'Cage'];
const VENTILATION_TYPES = ['Open-Sided', 'Environment Controlled (EC)', 'Semi-EC', 'Tunnel'];

const EMPTY_FORM = {
  shedCode: '',
  shedName: '',
  branch: '',
  shedType: 'Laying',
  capacityBirds: 5000,
  areaSqFt: 8000,
  ventilationType: 'Open-Sided',
  warehouseBinTag: '',
  status: 'active',
  remarks: '',
};

export default function BreederShedsPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id;

  const canCreate = hasPermission('breeder_sheds.create');
  const canUpdate = hasPermission('breeder_sheds.update');
  const canDelete = hasPermission('breeder_sheds.delete');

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
      const [shedRes, lookupRes] = await Promise.all([
        breederApi.listSheds(companyId, { search: search || undefined, status: statusFilter || undefined }),
        breederApi.getLookups(companyId).catch(() => ({})),
      ]);
      const lookups = lookupRes?.data || lookupRes || {};
      setSheds(Array.isArray(shedRes) ? shedRes : shedRes?.data || []);
      setBranches(lookups.branches || []);
    } catch (err) {
      notify.error(err.message || 'Failed to load breeder sheds.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openCreateModal = async () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalOpen(true);
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await breederApi.getNextShedCode(companyId);
      setForm((prev) => ({ ...prev, shedCode: res?.code || res?.nextCode || res?.data?.code || '' }));
    } catch {
      // ignore
    } finally {
      setLoadingCode(false);
    }
  };

  const openEditModal = (shed) => {
    setEditing(shed);
    setFormError('');
    setForm({
      shedCode: shed.shedCode || '',
      shedName: shed.shedName || '',
      branch: shed.branch?._id || shed.branch || '',
      shedType: shed.shedType || 'Laying',
      capacityBirds: shed.capacityBirds ?? 5000,
      areaSqFt: shed.areaSqFt ?? 0,
      ventilationType: shed.ventilationType || 'Open-Sided',
      warehouseBinTag: shed.warehouseBinTag || '',
      status: shed.status || 'active',
      remarks: shed.remarks || '',
    });
    setModalOpen(true);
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
        capacityBirds: Number(form.capacityBirds),
        areaSqFt: Number(form.areaSqFt || 0),
      };
      if (editing?._id) {
        await breederApi.updateShed(companyId, editing._id, payload);
        notify.success('Breeder shed updated successfully.');
      } else {
        await breederApi.createShed(companyId, payload);
        notify.success('Breeder shed & linked Cost Centre created successfully.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err.message || 'Failed to save breeder shed.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (shed) => {
    if (!companyId) return;
    if (!window.confirm(`Delete shed "${shed.shedName}" (${shed.shedCode})?`)) return;
    try {
      await breederApi.deleteShed(companyId, shed._id);
      notify.success('Breeder shed deleted.');
      await loadData();
    } catch (err) {
      notify.error(err.message || 'Failed to delete shed.');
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
            <Home size={22} style={{ color: '#2563eb' }} />
            Shed Management
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>
            Manage breeder sheds under the Global Breeder Unit, with automatic Cost Centre linkage for accounting allocation.
          </p>
        </div>
        {canCreate && (
          <button type="button" className="btn btn-primary" onClick={openCreateModal} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <Plus size={16} />
            New Shed
          </button>
        )}
      </div>

      <div className="card" style={{ padding: '0.9rem 1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 360 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search by shed code, name, bin tag..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: '2rem', height: 36 }}
          />
        </div>
        <select className="form-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ width: 170, height: 36 }}>
          <option value="">All Statuses</option>
          <option value="active">Active</option>
          <option value="maintenance">Maintenance</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Shed Code</th>
                <th>Shed Name</th>
                <th>Type</th>
                <th>Capacity (Birds)</th>
                <th>Ventilation</th>
                <th>Linked Cost Centre</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Loading sheds...</td></tr>
              ) : sheds.length === 0 ? (
                <tr><td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>No breeder sheds found.</td></tr>
              ) : (
                sheds.map((s) => (
                  <tr key={s._id}>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4, fontSize: '0.8rem' }}>
                        {s.shedCode}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{s.shedName}</td>
                    <td>{s.shedType}</td>
                    <td>{Number(s.capacityBirds || 0).toLocaleString()}</td>
                    <td>{s.ventilationType}</td>
                    <td>
                      {s.costCentre ? (
                        <span style={{ fontSize: '0.78rem', fontFamily: 'monospace', backgroundColor: '#f3e8ff', color: '#6b21a8', padding: '2px 7px', borderRadius: 4 }}>
                          {s.costCentre.code || s.costCentre.name}
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>Unlinked</span>
                      )}
                    </td>
                    <td>
                      <span style={{
                        padding: '2px 8px',
                        borderRadius: 999,
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        backgroundColor: s.status === 'active' ? '#dcfce7' : s.status === 'maintenance' ? '#fef3c7' : '#f1f5f9',
                        color: s.status === 'active' ? '#166534' : s.status === 'maintenance' ? '#92400e' : '#475569',
                      }}>
                        {s.status}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canUpdate && (
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => openEditModal(s)} style={{ marginRight: 6 }}>
                          <Edit2 size={14} />
                        </button>
                      )}
                      {canDelete && (
                        <button type="button" className="btn btn-sm btn-secondary" onClick={() => handleDelete(s)} style={{ color: '#dc2626' }}>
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

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit Shed — ${editing.shedCode}` : 'New Breeder Shed'} size="md">
        <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
          {formError && (
            <div style={{ padding: '0.75rem', borderRadius: 6, backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: '0.85rem' }}>
              {formError}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
            <AutoCodeField
              label="Shed Code"
              value={form.shedCode}
              onChange={(val) => setForm((p) => ({ ...p, shedCode: val }))}
              loading={loadingCode}
              disabled={Boolean(editing)}
              required
            />
            <div>
              <label className="form-label">Shed Name *</label>
              <input className="form-input" value={form.shedName} onChange={(e) => setForm((p) => ({ ...p, shedName: e.target.value }))} required />
            </div>
            <div>
              <label className="form-label">Shed Type</label>
              <select className="form-select" value={form.shedType} onChange={(e) => setForm((p) => ({ ...p, shedType: e.target.value }))}>
                {SHED_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Capacity (Birds) *</label>
              <input type="number" min="1" className="form-input" value={form.capacityBirds} onChange={(e) => setForm((p) => ({ ...p, capacityBirds: e.target.value }))} required />
            </div>
            <div>
              <label className="form-label">Area (Sq. Ft.)</label>
              <input type="number" min="0" className="form-input" value={form.areaSqFt} onChange={(e) => setForm((p) => ({ ...p, areaSqFt: e.target.value }))} />
            </div>
            <div>
              <label className="form-label">Ventilation Type</label>
              <select className="form-select" value={form.ventilationType} onChange={(e) => setForm((p) => ({ ...p, ventilationType: e.target.value }))}>
                {VENTILATION_TYPES.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Branch</label>
              <select className="form-select" value={form.branch} onChange={(e) => setForm((p) => ({ ...p, branch: e.target.value }))}>
                <option value="">Default Unit Branch</option>
                {branches.map((b) => <option key={b._id} value={b._id}>{b.name} ({b.code})</option>)}
              </select>
            </div>
            <div>
              <label className="form-label">Status</label>
              <select className="form-select" value={form.status} onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}>
                <option value="active">Active</option>
                <option value="maintenance">Maintenance</option>
                <option value="inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Save size={15} /> {saving ? 'Saving...' : 'Save Shed'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
