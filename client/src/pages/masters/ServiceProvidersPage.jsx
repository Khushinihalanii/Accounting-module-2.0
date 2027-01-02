import React, { useCallback, useEffect, useState } from 'react';
import { UserCheck, Plus, Search, Eye, Edit3, Power, ChevronLeft, ChevronRight } from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { serviceProvidersApi } from '../../api/serviceProviders.js';
import Badge from '../../components/common/Badge.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import ServiceProviderFormModal from './ServiceProviderFormModal.jsx';
import ServiceProviderDisplayModal from './ServiceProviderDisplayModal.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import DeleteRecordButton from '../../components/common/DeleteRecordButton.jsx';
import { fetchAllPages } from '../../utils/masterExport.js';
import { SERVICE_PROVIDER_COLUMNS } from '../../config/masterExportColumns.js';
import { PROVIDER_NAME_LABEL, providerName } from '../../utils/serviceProviderNames.js';

export default function ServiceProvidersPage() {
  const { selectedCompany } = useCompany() || {};
  const { hasPermission } = useAuth();
  const { notify } = useNotification();
  const companyId = selectedCompany?._id || '';

  const canCreate = hasPermission('service_providers.create');
  const canEdit = hasPermission('service_providers.update');
  const canToggle = hasPermission('service_providers.disable');

  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ total: 0, activeCount: 0, inactiveCount: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editTarget, setEditTarget] = useState(null);
  const [viewTarget, setViewTarget] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => { setPage(1); setSearch(searchInput.trim()); }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchRows = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const res = await serviceProvidersApi.list(companyId, { search, status: statusFilter, page, limit: 15 });
      const d = res?.data || res || {};
      setRows(Array.isArray(d.serviceProviders) ? d.serviceProviders : []);
      if (d.summary) setSummary(d.summary);
      if (d.pagination) setPagination(d.pagination);
    } catch (err) {
      setError(err?.message || 'Failed to load Service Provider Profiles.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, page]);

  useEffect(() => { fetchRows(); }, [fetchRows]);

  const openView = async (row) => {
    try { const r = await serviceProvidersApi.get(companyId, row._id); setViewTarget(r?.data || r || row); }
    catch { setViewTarget(row); }
  };
  const openEdit = async (row) => {
    try { const r = await serviceProvidersApi.get(companyId, row._id); setEditTarget(r?.data || r || row); }
    catch { setEditTarget(row); }
    setFormOpen(true);
  };
  const handleDeleted = async () => {
    if (rows.length === 1 && page > 1) setPage(page - 1);
    else await fetchRows();
  };
  const toggleStatus = async (row) => {
    try {
      await serviceProvidersApi.toggleStatus(companyId, row._id);
      notify.success(`Service Provider "${row.serviceProviderName}" status updated.`);
      await fetchRows();
    } catch (err) {
      notify.error(err?.message || 'Failed to update status.');
    }
  };

  return (
    <div style={{ padding: '1.25rem 1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.15rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <UserCheck size={22} color="#2563eb" />
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Service Provider Profile</h1>
          </div>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Manage Service Provider profiles linked to FPOs, SPOs, Villages, Bank details, and TDS configuration.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <ExportCsvButton
            filename="Service_Provider_Master_Export.csv"
            columns={SERVICE_PROVIDER_COLUMNS}
            recordLabel="service providers"
            companyId={companyId}
            load={() => fetchAllPages(
              (paging) => serviceProvidersApi.list(companyId, { search: searchInput.trim(), status: statusFilter, ...paging }),
              (res) => res?.serviceProviders
            )}
          />
          {canCreate && (
            <button type="button" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }} onClick={() => { setEditTarget(null); setFormOpen(true); }}>
              <Plus size={16} /> Add Service Provider
            </button>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', marginBottom: '1rem' }}>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}><div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Total Service Providers</div><div style={{ fontSize: '1.45rem', fontWeight: 700, marginTop: '0.2rem' }}>{summary.total}</div></div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}><div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Active</div><div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#16a34a', marginTop: '0.2rem' }}>{summary.activeCount}</div></div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}><div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Inactive</div><div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#64748b', marginTop: '0.2rem' }}>{summary.inactiveCount}</div></div>
      </div>

      {error && <div style={{ marginBottom: '0.9rem' }}><AlertBanner type="error" message={error} onDismiss={() => setError('')} /></div>}

      <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 250px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input className="form-control" style={{ paddingLeft: '2rem' }} placeholder="Search Account Code, Name, SPO Code, or Village..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
        </div>
        <select className="form-control" style={{ width: 'auto', minWidth: 135 }} value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}>
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        {loading ? (
          <LoadingState message="Loading Service Provider Profiles..." />
        ) : rows.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState icon={UserCheck} title="No Service Providers found" description="Create a Service Provider Profile to link SPOs, FPOs, and Villages." actionLabel={canCreate ? 'Add Service Provider' : undefined} onAction={canCreate ? () => { setEditTarget(null); setFormOpen(true); } : undefined} />
          </div>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Account Code</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>SPO Code</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>{PROVIDER_NAME_LABEL}</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>FPO Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Village</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Mobile</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>PAN (Masked)</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Status</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', fontWeight: 600 }}>{r.accountCode}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace' }}>{r.spoCode}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600, color: '#0f172a' }}>{providerName(r)}</td>
                      <td style={{ padding: '0.65rem 0.75rem', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.fpoName || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{r.villageCode ? `${r.villageCode} (${r.villageName})` : '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{r.mobile || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center', fontFamily: 'monospace' }}>{r.maskedPan || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}><Badge variant={r.status === 'Active' ? 'success' : 'secondary'}>{r.status}</Badge></td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                          <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem' }} title="View" onClick={() => openView(r)}><Eye size={14} /></button>
                          {canEdit && <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem' }} title="Edit" onClick={() => openEdit(r)}><Edit3 size={14} /></button>}
                          {canToggle && <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem', color: r.status === 'Active' ? '#d97706' : '#16a34a' }} title="Toggle Status" onClick={() => toggleStatus(r)}><Power size={14} /></button>}
                          {canToggle && <DeleteRecordButton label="Service Provider" name={`${providerName(r)} (${r.accountCode})`} style={{ padding: '0.28rem 0.45rem' }} onDelete={() => serviceProvidersApi.remove(companyId, r._id)} onDeleted={handleDeleted} />}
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

      <ServiceProviderFormModal isOpen={formOpen} onClose={() => setFormOpen(false)} companyId={companyId} initialData={editTarget} onSuccess={() => { notify.success(editTarget ? 'Service Provider updated.' : 'Service Provider created.'); fetchRows(); }} />
      <ServiceProviderDisplayModal isOpen={Boolean(viewTarget)} onClose={() => setViewTarget(null)} data={viewTarget} />
    </div>
  );
}
