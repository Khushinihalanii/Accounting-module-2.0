import React, { useState, useEffect, useCallback } from 'react';
import { Layers, Plus, Search, Edit2, Trash2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { operationalBatchesApi } from '../../api/operationalBatches.js';
import { branchesApi } from '../../api/branches.js';
import OperationalBatchFormModal from './OperationalBatchFormModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function OperationalBatchesPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission, isSuperAdmin } = useAuth();

  const canCreate = isSuperAdmin || hasPermission('ledgers.create') || hasPermission('companies.create');
  const canUpdate = isSuperAdmin || hasPermission('ledgers.update') || hasPermission('companies.update');
  const canDelete = isSuperAdmin || hasPermission('ledgers.delete') || hasPermission('companies.update');

  const [batches, setBatches] = useState([]);
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast] = useState('');
  const setToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Operational Batches Error');

  const [search, setSearch] = useState('');
  const [branchFilter, setBranchFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState(null);

  const loadData = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const [res, branchRes] = await Promise.all([
        operationalBatchesApi.list(companyId, { search, branchId: branchFilter }),
        branchesApi.listByCompany(companyId).catch(() => ({ branches: [] })),
      ]);
      const data = res.data || res;
      setBatches(data.batches || []);
      setBranches(branchRes.branches || []);
    } catch (err) {
      setError(err.message || 'Failed to load operational batches.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, branchFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleDelete = async (batch) => {
    if (!window.confirm(`Delete batch "${batch.name}" (${batch.code})? Its code will not be reused.`)) return;
    try {
      await operationalBatchesApi.delete(companyId, batch._id);
      setToast(`Deleted ${batch.code}.`);
      loadData();
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {toast && (
        <div style={{ position: 'fixed', bottom: 24, right: 24, backgroundColor: '#065f46', color: '#fff', padding: '0.75rem 1.25rem', borderRadius: 8, zIndex: 9999, display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.85rem' }}>
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      )}

      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
            <Layers size={22} />
          </div>
          <div>
            <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem' }}>Operational Batches & Flocks</h1>
            <p className="page-subtitle" style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
              Unit-wise operational flocks, hatchery batches, and feed plant lots (e.g. JAM-BAT-001)
            </p>
          </div>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setEditingBatch(null);
              setModalOpen(true);
            }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={16} />
            <span>Add Batch / Flock</span>
          </button>
        )}
      </div>

      {error && (
        <div style={{ padding: '0.75rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, color: '#b91c1c', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 360 }}>
          <Search size={15} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-input"
            placeholder="Search by batch code, name, type..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ paddingLeft: '2rem', height: 36 }}
          />
        </div>

        <select className="form-select" value={branchFilter} onChange={(e) => setBranchFilter(e.target.value)} style={{ width: 220, height: 36 }}>
          <option value="all">All Units / Branches</option>
          {branches.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="table" style={{ width: '100%' }}>
            <thead>
              <tr>
                <th>Batch Code</th>
                <th>Name</th>
                <th>Type</th>
                <th>Unit / Branch</th>
                <th>Opening Qty</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>Loading batches...</td></tr>
              ) : batches.length === 0 ? (
                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>No operational batches found.</td></tr>
              ) : (
                batches.map((b) => (
                  <tr key={b._id}>
                    <td>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, backgroundColor: '#eff6ff', color: '#1e40af', padding: '2px 8px', borderRadius: 4, fontSize: '0.8rem' }}>
                        {b.code}
                      </span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{b.name}</td>
                    <td>{b.batchType}</td>
                    <td>{b.branch ? `${b.branch.name} (${b.branch.code})` : 'Organization-Level'}</td>
                    <td>{b.openingQuantity || 0}</td>
                    <td>{b.status}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {canUpdate && (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => {
                            setEditingBatch(b);
                            setModalOpen(true);
                          }}
                          style={{ marginRight: 6 }}
                        >
                          <Edit2 size={14} />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          className="btn btn-sm btn-secondary"
                          onClick={() => handleDelete(b)}
                          style={{ color: '#dc2626' }}
                        >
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

      <OperationalBatchFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        companyId={companyId}
        batch={editingBatch}
        onSuccess={() => {
          setToast(editingBatch ? 'Batch updated.' : 'Batch created with auto-generated code.');
          loadData();
        }}
      />
    </div>
  );
}
