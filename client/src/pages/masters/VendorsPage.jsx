import React, { useCallback, useEffect, useState } from 'react';
import { Truck, Plus, Search, Eye, Edit3, Power, Trash2, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { vendorsApi } from '../../api/vendors.js';
import Badge from '../../components/common/Badge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import VendorFormModal from './VendorFormModal.jsx';
import VendorDisplayModal from './VendorDisplayModal.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import { fetchAllPages } from '../../utils/masterExport.js';
import { SUPPLIER_COLUMNS } from '../../config/masterExportColumns.js';

export default function VendorsPage() {
  const { selectedCompany } = useCompany() || {};
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id || '';

  const canCreate = hasPermission('suppliers.create');
  const canEdit = hasPermission('suppliers.update');
  const canDelete = hasPermission('suppliers.delete');

  const [suppliers, setSuppliers] = useState([]);
  const [summary, setSummary] = useState({ total: 0, activeCount: 0, inactiveCount: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [viewTarget, setViewTarget] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setSearch(searchInput.trim()); }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchSuppliers = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const res = await vendorsApi.listSupplierProfiles(companyId, { search, supplierCategory: categoryFilter, status: statusFilter, page, limit: 15 });
      const d = res?.data || res || {};
      setSuppliers(Array.isArray(d.suppliers) ? d.suppliers : []);
      if (d.summary) setSummary(d.summary);
      if (d.pagination) setPagination(d.pagination);
    } catch (err) {
      setError(err?.message || 'Failed to load Supplier Profiles.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, categoryFilter, statusFilter, page]);

  useEffect(() => { fetchSuppliers(); }, [fetchSuppliers]);

  const openView = async (row) => {
    try { const r = await vendorsApi.getSupplierProfile(companyId, row._id); setViewTarget(r?.data || r || row); }
    catch { setViewTarget(row); }
  };
  const openEdit = async (row) => {
    try { const r = await vendorsApi.getSupplierProfile(companyId, row._id); setEditTarget(r?.data || r || row); }
    catch { setEditTarget(row); }
    setFormOpen(true);
  };
  const handleToggleStatus = async (row) => {
    try {
      await vendorsApi.toggleSupplierStatus(companyId, row._id);
      notify.success(`Supplier "${row.vendorName}" status updated.`);
      await fetchSuppliers();
    } catch (err) {
      notify.error(err?.message || 'Failed to update supplier status.');
    }
  };
  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await vendorsApi.delete(companyId, deleteTarget._id);
      notify.success(`Supplier "${deleteTarget.vendorName}" deleted.`);
      setDeleteTarget(null);
      await fetchSuppliers();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete Supplier.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ padding: '1.25rem 1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.15rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Truck size={22} color="#2563eb" />
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Supplier Profile</h1>
          </div>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Centralized Supplier Profiles with GST/MSME compliance, bank IFSC lookup, TDS, and GL/Stock mapping.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <ExportCsvButton
            filename="Supplier_Master_Export.csv"
            columns={SUPPLIER_COLUMNS}
            recordLabel="suppliers"
            companyId={companyId}
            load={() => fetchAllPages(
              (paging) => vendorsApi.listSupplierProfiles(companyId, { search: searchInput.trim(), supplierCategory: categoryFilter, status: statusFilter, ...paging }),
              (res) => res?.suppliers
            )}
          />
          {canCreate && (
            <button type="button" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }} onClick={() => { setEditTarget(null); setFormOpen(true); }}>
              <Plus size={16} /> Add Supplier Profile
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', marginBottom: '1rem' }}>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}><div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Total Suppliers</div><div style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: '0.2rem' }}>{summary.total}</div></div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}><div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Active</div><div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#16a34a', marginTop: '0.2rem' }}>{summary.activeCount}</div></div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}><div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Inactive</div><div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#64748b', marginTop: '0.2rem' }}>{summary.inactiveCount}</div></div>
      </div>

      {error && <div style={{ marginBottom: '0.9rem' }}><AlertBanner type="error" message={error} onDismiss={() => setError('')} /></div>}

      <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 250px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input className="form-control" style={{ paddingLeft: '2rem' }} placeholder="Search AC Code, AC Name, PAN, or Mobile..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
        </div>
        <select className="form-control" style={{ width: 'auto', minWidth: 170 }} value={categoryFilter} onChange={(e) => { setPage(1); setCategoryFilter(e.target.value); }}>
          <option value="">All Categories</option>
          <option value="Feed Supplier">Feed Supplier</option>
          <option value="Medicine & Vaccine Supplier">Medicine &amp; Vaccine Supplier</option>
          <option value="Chicks / Birds Supplier">Chicks / Birds Supplier</option>
          <option value="Equipment Supplier">Equipment Supplier</option>
          <option value="Packaging Supplier">Packaging Supplier</option>
          <option value="Transport / Logistics">Transport / Logistics</option>
          <option value="Service Provider">Service Provider</option>
          <option value="Raw Material Supplier">Raw Material Supplier</option>
        </select>
        <select className="form-control" style={{ width: 'auto', minWidth: 130 }} value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}>
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        {loading ? (
          <LoadingState message="Loading Supplier Profiles..." />
        ) : suppliers.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState icon={Truck} title="No Supplier Profiles found" description="Create your first Supplier Profile to link suppliers across purchasing and accounting." actionLabel={canCreate ? 'Add Supplier Profile' : undefined} onAction={canCreate ? () => { setEditTarget(null); setFormOpen(true); } : undefined} />
          </div>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>AC Code</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>AC Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Category</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>GST Type</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>MSME</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Mobile</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>TDS</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Status</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {suppliers.map((s) => (
                    <tr key={s._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', fontWeight: 600 }}>{s.accountingCode || s.vendorCode}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600, color: '#0f172a' }}>{s.vendorName}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{s.supplierCategory || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{s.gstRegistrationType || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>{s.msmeRegistered ? s.msmeStatus : 'No'}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{s.mobile || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>{s.tdsApplicable ? s.tdsSection || 'Yes' : 'No'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}><Badge variant={s.status === 'Active' ? 'success' : 'secondary'}>{s.status}</Badge></td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                          <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem' }} title="View Supplier Profile" onClick={() => openView(s)}><Eye size={14} /></button>
                          {canEdit && <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem' }} title="Edit Supplier Profile" onClick={() => openEdit(s)}><Edit3 size={14} /></button>}
                          {canEdit && <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem', color: s.status === 'Active' ? '#d97706' : '#16a34a' }} title={s.status === 'Active' ? 'Deactivate' : 'Activate'} onClick={() => handleToggleStatus(s)}><Power size={14} /></button>}
                          {canDelete && <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem', color: '#dc2626' }} title="Delete Supplier" onClick={() => setDeleteTarget(s)}><Trash2 size={14} /></button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', borderTop: '1px solid #e2e8f0', fontSize: '0.8rem', color: '#64748b' }}>
              <span>Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> ({pagination.total} total)</span>
              <div style={{ display: 'inline-flex', gap: '0.4rem' }}>
                <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.55rem' }} disabled={pagination.page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={14} /> Prev</button>
                <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.55rem' }} disabled={pagination.page >= pagination.totalPages} onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}>Next <ChevronRight size={14} /></button>
              </div>
            </div>
          </>
        )}
      </div>

      <VendorFormModal isOpen={formOpen} onClose={() => setFormOpen(false)} companyId={companyId} initialVendor={editTarget} onSuccess={() => { notify.success(editTarget ? 'Supplier Profile updated.' : 'Supplier Profile created.'); fetchSuppliers(); }} />
      <VendorDisplayModal isOpen={Boolean(viewTarget)} onClose={() => setViewTarget(null)} vendor={viewTarget} />
      <Modal isOpen={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)} title="Delete Supplier Profile" maxWidth="440px">
        <div style={{ padding: '1.2rem 1.5rem', fontSize: '0.9rem' }}>Are you sure you want to delete <strong>{deleteTarget?.vendorName}</strong> ({deleteTarget?.accountingCode || deleteTarget?.vendorCode})? Its ledger stays in the Chart of Accounts as inactive.</div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', padding: '0.8rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={deleting} style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }} onClick={handleConfirmDelete}>{deleting ? 'Deleting...' : 'Delete'}</button>
        </div>
      </Modal>
    </div>
  );
}
