import React, { useState, useEffect, useCallback } from 'react';
import { Plus, Edit2, Trash2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { inventoryMastersApi } from '../../api/inventory.js';
import GodownFormModal from './GodownFormModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function GodownMasterPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;

  const canCreate =
    hasPermission('inventory_management.create') ||
    hasPermission('ledgers.create') ||
    hasPermission('vouchers.create');
  const canEdit =
    hasPermission('inventory_management.update') ||
    hasPermission('ledgers.update') ||
    hasPermission('vouchers.update');
  const canDelete =
    hasPermission('inventory_management.delete') ||
    hasPermission('ledgers.delete') ||
    hasPermission('vouchers.delete');

  const [godowns, setGodowns] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToastState] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingGodown, setEditingGodown] = useState(null);

  useSyncNotification(error, 'error', 'Godown Master Error');

  const showToast = useCallback((msg) => {
    if (msg) {
      setToastState(msg);
      notify.success(msg);
    }
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToastState(''), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  const loadGodowns = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const whRes = await inventoryMastersApi.listWarehouses(companyId);
      setGodowns((whRes.data || whRes).warehouses || []);
    } catch (err) {
      setError(err.message || 'Failed to load Godown Master records.');
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    loadGodowns();
  }, [loadGodowns]);

  const handleOpenCreate = () => {
    setEditingGodown(null);
    setModalOpen(true);
  };

  const handleOpenEdit = (record) => {
    setEditingGodown(record);
    setModalOpen(true);
  };

  const handleDelete = async (record) => {
    if (!window.confirm(`Delete "${record.name}" (${record.code})? Code will not be reused.`)) {
      return;
    }
    setError('');
    try {
      await inventoryMastersApi.deleteWarehouse(companyId, record._id);
      showToast('Godown deleted.');
      loadGodowns();
    } catch (err) {
      setError(err.message || 'Failed to delete Godown.');
    }
  };

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            right: 24,
            backgroundColor: '#065f46',
            color: '#fff',
            padding: '0.75rem 1.25rem',
            borderRadius: 8,
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.85rem',
          }}
        >
          <CheckCircle2 size={16} />
          <span>{toast}</span>
        </div>
      )}

      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem' }}>
            Godown Master
          </h1>
          <p className="page-subtitle" style={{ margin: '0.2rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
            Manage Godown locations, FPO &amp; Branch mappings, geo-location details, and rent agreements.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOpenCreate}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Plus size={16} />
            <span>Add Godown</span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 8,
            color: '#b91c1c',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      <div className="table-container">
        <div style={{ overflowX: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th style={{ whiteSpace: 'nowrap' }}>Godown Code</th>
                <th style={{ whiteSpace: 'nowrap' }}>Godown Name</th>
                <th style={{ whiteSpace: 'nowrap' }}>Godown Type</th>
                <th style={{ whiteSpace: 'nowrap' }}>FPO (Code / Name)</th>
                <th style={{ whiteSpace: 'nowrap' }}>Branch (Code / Name)</th>
                <th style={{ whiteSpace: 'nowrap' }}>Location</th>
                <th style={{ whiteSpace: 'nowrap' }}>Rent Agreement</th>
                <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    Loading...
                  </td>
                </tr>
              ) : godowns.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: '#64748b' }}>
                    No godowns found. Click &quot;Add Godown&quot; to create one.
                  </td>
                </tr>
              ) : (
                godowns.map((g) => {
                  const fpoCode = g.fpoId?.fpoCode || g.fpoCode || '';
                  const fpoName = g.fpoId?.fpoName || g.fpoName || '';
                  const locationParts = [g.district, g.state, g.pinCode].filter(Boolean).join(', ');
                  return (
                    <tr key={g._id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            display: 'inline-block',
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            fontSize: '0.8rem',
                            backgroundColor: '#eff6ff',
                            color: '#1e40af',
                            padding: '2px 8px',
                            borderRadius: 4,
                          }}
                        >
                          {g.code}
                        </span>
                      </td>
                      <td style={{ fontWeight: 600, minWidth: 140 }}>
                        <div>{g.name}</div>
                        {g.isDefault && (
                          <span
                            style={{
                              display: 'inline-block',
                              marginTop: 2,
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              color: '#0369a1',
                              backgroundColor: '#e0f2fe',
                              padding: '1px 6px',
                              borderRadius: 4,
                            }}
                          >
                            Default
                          </span>
                        )}
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {g.godownType || <span style={{ color: '#94a3b8' }}>—</span>}
                      </td>
                      <td style={{ minWidth: 150 }}>
                        {fpoCode || fpoName ? (
                          <div>
                            <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{fpoCode || '—'}</span>
                            {fpoName && <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{fpoName}</div>}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>—</span>
                        )}
                      </td>
                      <td style={{ minWidth: 150 }}>
                        {g.branch ? (
                          <div>
                            <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{g.branch.code}</span>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{g.branch.name}</div>
                          </div>
                        ) : (
                          <span style={{ color: '#64748b' }}>Central / Unassigned (Legacy)</span>
                        )}
                      </td>
                      <td style={{ minWidth: 160 }}>
                        <div style={{ maxWidth: 260, whiteSpace: 'normal', fontSize: '0.82rem' }}>
                          <div>{g.address || '—'}</div>
                          {locationParts && (
                            <div style={{ fontSize: '0.74rem', color: '#64748b' }}>{locationParts}</div>
                          )}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {g.isRented ? (
                          <span className="badge badge-active">
                            Rented{g.rentAgreement?.fileName ? ` (${g.rentAgreement.fileName})` : ''}
                          </span>
                        ) : (
                          <span className="badge badge-neutral">Not Rented</span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.4rem' }}>
                          {canEdit && (
                            <button
                              type="button"
                              className="btn-icon"
                              onClick={() => handleOpenEdit(g)}
                              title="Edit Godown"
                              aria-label={`Edit ${g.code}`}
                            >
                              <Edit2 size={15} />
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              className="btn-icon"
                              onClick={() => handleDelete(g)}
                              style={{ color: '#dc2626' }}
                              title="Delete Godown"
                              aria-label={`Delete ${g.code}`}
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <GodownFormModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        companyId={companyId}
        godown={editingGodown}
        onSaved={(wasEditing) => {
          setModalOpen(false);
          showToast(wasEditing ? 'Godown updated (code preserved).' : 'Godown created with auto-generated code.');
          loadGodowns();
        }}
      />
    </div>
  );
}
