import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Eye,
  Edit3,
  Power,
  Trash2,
  CheckCircle2,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useNotification } from '../../context/NotificationContext.jsx';
import { customersApi } from '../../api/customers.js';
import Badge from '../../components/common/Badge.jsx';
import Modal from '../../components/common/Modal.jsx';
import { LoadingState, EmptyState, AlertBanner } from '../../components/common/Feedback.jsx';
import CustomerFormModal from './CustomerFormModal.jsx';
import CustomerDisplayModal from './CustomerDisplayModal.jsx';
import ExportCsvButton from '../../components/common/ExportCsvButton.jsx';
import { fetchAllPages } from '../../utils/masterExport.js';
import { BUYER_COLUMNS } from '../../config/masterExportColumns.js';

export default function CustomersPage() {
  const { selectedCompany } = useCompany() || {};
  const { hasPermission } = useAuth();
  const { notify } = useNotification();

  const companyId = selectedCompany?._id || '';
  const canCreate = hasPermission('buyers.create');
  const canEdit = hasPermission('buyers.update');
  const canDelete = hasPermission('buyers.delete');
  const canApproveCredit = hasPermission('buyers.approve_credit');

  const [buyers, setBuyers] = useState([]);
  const [summary, setSummary] = useState({ total: 0, activeCount: 0, inactiveCount: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [mappingFilter, setMappingFilter] = useState('');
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
    const t = setTimeout(() => {
      setPage(1);
      setSearch(searchInput.trim());
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchBuyers = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const res = await customersApi.listBuyerProfiles(companyId, {
        search,
        mappingType: mappingFilter,
        status: statusFilter,
        page,
        limit: 15,
      });
      const d = res?.data || res || {};
      setBuyers(Array.isArray(d.buyers) ? d.buyers : []);
      if (d.summary) setSummary(d.summary);
      if (d.pagination) setPagination(d.pagination);
    } catch (err) {
      setError(err?.message || 'Failed to load Buyer Profiles.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, mappingFilter, statusFilter, page]);

  useEffect(() => {
    fetchBuyers();
  }, [fetchBuyers]);

  const handleOpenView = async (row) => {
    try {
      const res = await customersApi.getBuyerProfile(companyId, row._id);
      setViewTarget(res?.data || res || row);
    } catch {
      setViewTarget(row);
    }
  };

  const handleOpenEdit = async (row) => {
    try {
      const res = await customersApi.getBuyerProfile(companyId, row._id);
      setEditTarget(res?.data || res || row);
    } catch {
      setEditTarget(row);
    }
    setFormOpen(true);
  };

  const handleCreditDecision = async (buyer, decision) => {
    try {
      await customersApi.approveBuyerCreditLimit(companyId, buyer._id, decision);
      notify.success(`Credit limit ${decision.toLowerCase()} for ${buyer.customerName}.`);
      setViewTarget(null);
      await fetchBuyers();
    } catch (err) {
      notify.error(err?.message || 'Failed to update credit approval.');
    }
  };

  const handleToggleStatus = async (row) => {
    try {
      await customersApi.toggleStatus(companyId, row._id);
      notify.success(`Buyer "${row.customerName}" status updated.`);
      await fetchBuyers();
    } catch (err) {
      notify.error(err?.message || 'Failed to update buyer status.');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await customersApi.deleteBuyerProfile(companyId, deleteTarget._id);
      notify.success(`Buyer Profile "${deleteTarget.customerName}" deleted.`);
      setDeleteTarget(null);
      await fetchBuyers();
    } catch (err) {
      notify.error(err?.message || 'Failed to delete Buyer Profile.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div style={{ padding: '1.25rem 1.5rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.15rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Users size={22} color="#2563eb" />
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>Buyer Profile</h1>
          </div>
          <p style={{ margin: '0.2rem 0 0', fontSize: '0.84rem', color: '#64748b' }}>
            Manage Buyer Profiles, FPO mappings, credit limits, agreements, security cheques, and tax settings.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <ExportCsvButton
            filename="Buyer_Master_Export.csv"
            columns={BUYER_COLUMNS}
            recordLabel="buyers"
            companyId={companyId}
            load={() => fetchAllPages(
              (paging) => customersApi.listBuyerProfiles(companyId, { search: searchInput.trim(), mappingType: mappingFilter, status: statusFilter, ...paging }),
              (res) => res?.buyers
            )}
          />
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
              onClick={() => {
                setEditTarget(null);
                setFormOpen(true);
              }}
            >
              <Plus size={16} /> Add Buyer Profile
            </button>
          )}
        </div>
      </div>

      {/* Real DB Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.85rem', marginBottom: '1rem' }}>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Total Buyers</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', marginTop: '0.2rem' }}>{summary.total}</div>
        </div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Active</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#16a34a', marginTop: '0.2rem' }}>{summary.activeCount}</div>
        </div>
        <div className="card" style={{ padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Inactive</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#64748b', marginTop: '0.2rem' }}>{summary.inactiveCount}</div>
        </div>
      </div>

      {error && <div style={{ marginBottom: '0.9rem' }}><AlertBanner type="error" message={error} onDismiss={() => setError('')} /></div>}

      <div className="card" style={{ padding: '0.85rem 1rem', marginBottom: '1rem', display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
        <div style={{ position: 'relative', flex: '1 1 250px' }}>
          <Search size={15} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input className="form-control" style={{ paddingLeft: '2rem' }} placeholder="Search Accounting Code, Name, PAN, or Mobile..." value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
        </div>
        <select className="form-control" style={{ width: 'auto', minWidth: 150 }} value={mappingFilter} onChange={(e) => { setPage(1); setMappingFilter(e.target.value); }}>
          <option value="">All Mapping Types</option>
          <option value="Trader">Trader</option>
          <option value="FPO">FPO</option>
          <option value="Both">Both</option>
          <option value="Independent">Independent</option>
        </select>
        <select className="form-control" style={{ width: 'auto', minWidth: 130 }} value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }}>
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className="card" style={{ overflow: 'hidden' }}>
        {loading ? (
          <LoadingState message="Loading Buyer Profiles..." />
        ) : buyers.length === 0 ? (
          <div style={{ padding: '2rem' }}>
            <EmptyState
              icon={Users}
              title="No Buyer Profiles found"
              description="Add a new Buyer Profile to start managing buyer accounts, FPO mappings, and credit limits."
              actionLabel={canCreate ? 'Add Buyer Profile' : undefined}
              onAction={canCreate ? () => { setEditTarget(null); setFormOpen(true); } : undefined}
            />
          </div>
        ) : (
          <>
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Accounting Code</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Accounting Name</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Account Sub Type</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Mapping Type</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>Mobile</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'left' }}>PAN (Masked)</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Credit Limit</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Approval Status</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>Status</th>
                    <th style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {buyers.map((b) => (
                    <tr key={b._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace', fontWeight: 600 }}>{b.accountingCode || b.customerCode}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600, color: '#0f172a' }}>{b.customerName}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{b.accountSubType || b.customerType}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{b.mappingType || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem' }}>{b.mobile || '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', fontFamily: 'monospace' }}>{b.maskedPan || (b.pan ? `${b.pan.slice(0, 2)}••••••${b.pan.slice(-2)}` : '—')}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>{b.creditLimitProvided ? `₹${Number(b.creditLimit || 0).toLocaleString('en-IN')}` : '—'}</td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                        <Badge variant={b.creditLimitApprovalStatus === 'Approved' ? 'success' : b.creditLimitApprovalStatus === 'Rejected' ? 'danger' : 'secondary'}>
                          {b.creditLimitApprovalStatus || 'Not Required'}
                        </Badge>
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                        <Badge variant={b.status === 'Active' ? 'success' : 'secondary'}>{b.status}</Badge>
                      </td>
                      <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: '0.3rem' }}>
                          <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem' }} title="View Buyer Profile" onClick={() => handleOpenView(b)}>
                            <Eye size={14} />
                          </button>
                          {canEdit && (
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem' }} title="Edit Buyer Profile" onClick={() => handleOpenEdit(b)}>
                              <Edit3 size={14} />
                            </button>
                          )}
                          {canEdit && (
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem', color: b.status === 'Active' ? '#d97706' : '#16a34a' }} title={b.status === 'Active' ? 'Deactivate' : 'Activate'} onClick={() => handleToggleStatus(b)}>
                              <Power size={14} />
                            </button>
                          )}
                          {canApproveCredit && b.creditLimitProvided && b.creditLimitApprovalStatus === 'Pending' && (
                            <>
                              <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem', color: '#16a34a' }} title="Approve Credit Limit" onClick={() => handleCreditDecision(b, 'Approved')}>
                                <CheckCircle2 size={14} />
                              </button>
                              <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem', color: '#dc2626' }} title="Reject Credit Limit" onClick={() => handleCreditDecision(b, 'Rejected')}>
                                <XCircle size={14} />
                              </button>
                            </>
                          )}
                          {canDelete && (
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.28rem 0.45rem', color: '#dc2626' }} title="Delete Buyer Profile" onClick={() => setDeleteTarget(b)}>
                              <Trash2 size={14} />
                            </button>
                          )}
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

      <CustomerFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        companyId={companyId}
        initialCustomer={editTarget}
        onSuccess={() => {
          notify.success(editTarget ? 'Buyer Profile updated.' : 'Buyer Profile created.');
          fetchBuyers();
        }}
      />

      <CustomerDisplayModal
        isOpen={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        customer={viewTarget}
        canApproveCredit={canApproveCredit}
        onCreditDecision={handleCreditDecision}
      />

      <Modal isOpen={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)} title="Delete Buyer Profile" maxWidth="440px">
        <div style={{ padding: '1.2rem 1.5rem', fontSize: '0.9rem', color: '#334155' }}>
          Are you sure you want to delete <strong>{deleteTarget?.customerName}</strong> ({deleteTarget?.accountingCode || deleteTarget?.customerCode})? This action cannot be undone. Its ledger stays in the Chart of Accounts as inactive.
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.55rem', padding: '0.8rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>Cancel</button>
          <button type="button" className="btn btn-primary" disabled={deleting} style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }} onClick={handleConfirmDelete}>
            {deleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
