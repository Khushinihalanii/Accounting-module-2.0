import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  Plus,
  Search,
  RotateCcw,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ChevronRight,
  Download,
  Percent,
  Calendar,
  Building,
  Check,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { paymentTermsApi } from '../../api/paymentTerms.js';
import { listBranches } from '../../api/branches.js';
import PaymentTermModal from './PaymentTermModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';

export default function PaymentTermsPage() {
  const { selectedCompany } = useCompany();
  const companyId = selectedCompany?._id;
  const { hasPermission } = useAuth();

  const canCreate = hasPermission('companies.manage') || hasPermission('ledgers.create');
  const canUpdate = hasPermission('companies.manage') || hasPermission('ledgers.update');
  const canDelete = hasPermission('companies.manage') || hasPermission('ledgers.delete');

  const [paymentTerms, setPaymentTerms] = useState([]);
  const [stats, setStats] = useState({ total: 0, active: 0, inactive: 0 });
  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successToast] = useState(null);
  const setSuccessToast = useCallback((msg) => {
    if (msg) notify.success(msg);
  }, []);
  useSyncNotification(error, 'error', 'Payment Terms Error');

  // Filters
  const [search, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [applicableFilter, setApplicableFilter] = useState('All');
  const [branchFilter, setBranchFilter] = useState('All');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTerm, setSelectedTerm] = useState(null);
  const [termToDelete, setTermToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!successToast) return;
    const timer = setTimeout(() => setSuccessToast(null), 3500);
    return () => clearTimeout(timer);
  }, [successToast]);

  useEffect(() => {
    if (!companyId) return;
    listBranches(companyId)
      .then((res) => {
        if (res?.success) setBranches(res.data || []);
      })
      .catch((err) => console.warn('Could not load branches:', err));
  }, [companyId]);

  const fetchTerms = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (statusFilter !== 'All') params.status = statusFilter;
      if (applicableFilter !== 'All') params.applicableFor = applicableFilter;
      if (branchFilter !== 'All') params.branchId = branchFilter;
      params.limit = 100;

      const res = await paymentTermsApi.list(companyId, params);
      if (res?.success) {
        setPaymentTerms(res.data || []);
        if (res.stats) setStats(res.stats);
      } else {
        setError(res?.error?.message || 'Failed to load payment terms.');
      }
    } catch (err) {
      setError(err?.message || 'Network error fetching payment terms.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, statusFilter, applicableFilter, branchFilter]);

  useEffect(() => {
    fetchTerms();
  }, [fetchTerms]);

  const handleToggleStatus = async (term) => {
    if (!canUpdate) return;
    const newStatus = term.status === 'Active' ? 'Inactive' : 'Active';
    try {
      const res = await paymentTermsApi.toggleStatus(companyId, term._id, newStatus);
      if (res?.success) {
        setSuccessToast(`Term "${term.termName}" updated to ${newStatus}.`);
        fetchTerms();
      } else {
        alert(res?.error?.message || 'Failed to update status.');
      }
    } catch (err) {
      alert(err?.message || 'Network error updating status.');
    }
  };

  const confirmDelete = async () => {
    if (!termToDelete || !canDelete) return;
    setDeleting(true);
    try {
      const res = await paymentTermsApi.delete(companyId, termToDelete._id);
      if (res?.success) {
        setSuccessToast(`Payment term "${termToDelete.termName}" was deleted.`);
        setTermToDelete(null);
        fetchTerms();
      } else {
        alert(res?.error?.message || 'Failed to delete payment term.');
      }
    } catch (err) {
      alert(err?.message || 'Network error deleting payment term.');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCSV = () => {
    if (!paymentTerms.length) return;
    const headers = [
      'Term Code',
      'Term Name',
      'Credit Days',
      'Payment Due Days',
      'Grace Days',
      'Cash Discount %',
      'Discount Days',
      'Overdue Interest %',
      'Interest Type',
      'Applicable For',
      'Is Default',
      'Branch',
      'Status',
    ];

    const rows = paymentTerms.map((t) => [
      t.termCode || '',
      `"${(t.termName || '').replace(/"/g, '""')}"`,
      t.creditPeriodDays ?? 0,
      t.paymentDueDays ?? 0,
      t.gracePeriodDays ?? 0,
      t.cashDiscountPercentage ?? 0,
      t.discountEligibilityDays ?? 0,
      t.overdueInterestPercentage ?? 0,
      t.overdueInterestType || 'None',
      t.applicableFor || 'Both',
      t.isDefault ? 'Yes' : 'No',
      `"${(t.branchId?.name || 'All Branches').replace(/"/g, '""')}"`,
      t.status || 'Active',
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Payment_Terms_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const defaultTerm = paymentTerms.find((t) => t.isDefault);

  return (
    <div className="payment-terms-page" style={{ padding: '1.5rem', minHeight: '100%' }}>
      {successToast && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            backgroundColor: '#10b981',
            color: '#fff',
            padding: '0.75rem 1.25rem',
            borderRadius: 8,
            boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem',
            fontWeight: 500,
          }}
        >
          <CheckCircle2 size={18} />
          <span>{successToast}</span>
        </div>
      )}

      {/* Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8125rem', color: '#64748b', marginBottom: '1rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Home</Link>
        <ChevronRight size={14} />
        <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>Master Management</Link>
        <ChevronRight size={14} />
        <span style={{ color: '#1e293b', fontWeight: 600 }}>Payment Terms</span>
      </div>

      {/* Header Bar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 10,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Clock size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Payment Terms Master
            </h1>
            <p style={{ margin: '0.2rem 0 0 0', color: '#64748b', fontSize: '0.875rem' }}>
              Commercial credit periods, due date baselines, early discount policies, and overdue interest rules.
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <button
            onClick={handleExportCSV}
            disabled={!paymentTerms.length}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              backgroundColor: '#fff',
              color: '#334155',
              fontWeight: 500,
              fontSize: '0.875rem',
              cursor: paymentTerms.length ? 'pointer' : 'not-allowed',
              opacity: paymentTerms.length ? 1 : 0.6,
            }}
          >
            <Download size={16} />
            Export CSV
          </button>

          {canCreate && (
            <button
              onClick={() => {
                setSelectedTerm(null);
                setIsModalOpen(true);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                padding: '0.6rem 1.25rem',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.875rem',
                cursor: 'pointer',
                boxShadow: '0 2px 4px rgba(37,99,235,0.2)',
              }}
            >
              <Plus size={18} />
              Add Payment Term
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Total Terms</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', marginTop: '0.35rem' }}>
            {stats.total || paymentTerms.length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Active Terms</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#059669', marginTop: '0.35rem' }}>
            {stats.active || paymentTerms.filter((t) => t.status === 'Active').length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>Inactive Terms</div>
          <div style={{ fontSize: '1.75rem', fontWeight: 700, color: '#dc2626', marginTop: '0.35rem' }}>
            {stats.inactive || paymentTerms.filter((t) => t.status === 'Inactive').length}
          </div>
        </div>

        <div style={{ backgroundColor: '#fff', borderRadius: 12, padding: '1.25rem', border: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 500 }}>System Default Term</div>
          <div style={{ fontSize: '1.125rem', fontWeight: 700, color: '#2563eb', marginTop: '0.5rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {defaultTerm ? defaultTerm.termName : 'Not Set'}
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          backgroundColor: '#fff',
          borderRadius: 12,
          padding: '1rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flex: 1, minWidth: 260, position: 'relative' }}>
          <Search size={18} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            placeholder="Search by Term Name, Code or Description..."
            value={search}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{
              width: '100%',
              padding: '0.55rem 0.75rem 0.55rem 2.25rem',
              borderRadius: 8,
              border: '1px solid #cbd5e1',
              fontSize: '0.875rem',
              color: '#0f172a',
            }}
          />
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            style={{ padding: '0.55rem 0.75rem', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.875rem', backgroundColor: '#fff' }}
          >
            <option value="All">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Inactive">Inactive</option>
          </select>

          <select
            value={applicableFilter}
            onChange={(e) => setApplicableFilter(e.target.value)}
            style={{ padding: '0.55rem 0.75rem', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.875rem', backgroundColor: '#fff' }}
          >
            <option value="All">All Parties</option>
            <option value="Customer">Customers</option>
            <option value="Vendor">Vendors</option>
          </select>

          {branches.length > 0 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              style={{ padding: '0.55rem 0.75rem', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.875rem', backgroundColor: '#fff' }}
            >
              <option value="All">All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>{b.name}</option>
              ))}
            </select>
          )}

          {(search || statusFilter !== 'All' || applicableFilter !== 'All' || branchFilter !== 'All') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setStatusFilter('All');
                setApplicableFilter('All');
                setBranchFilter('All');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.55rem 0.75rem',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                color: '#64748b',
                fontSize: '0.875rem',
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={14} />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div style={{ backgroundColor: '#fff', borderRadius: 12, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <p>Loading Payment Terms...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#dc2626' }}>
            <AlertCircle size={36} style={{ margin: '0 auto 0.75rem auto' }} />
            <p style={{ fontWeight: 600 }}>Error Loading Data</p>
            <p style={{ fontSize: '0.875rem', color: '#64748b' }}>{error}</p>
          </div>
        ) : paymentTerms.length === 0 ? (
          <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center' }}>
            <Clock size={40} style={{ margin: '0 auto 1rem auto', color: '#94a3b8' }} />
            <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#1e293b', margin: '0 0 0.5rem 0' }}>
              No Payment Terms Found
            </h3>
            <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1.5rem' }}>
              Create standard credit day baselines and discount policies to link with invoices and customer/vendor masters.
            </p>
            {canCreate && (
              <button
                onClick={() => {
                  setSelectedTerm(null);
                  setIsModalOpen(true);
                }}
                style={{
                  padding: '0.6rem 1.25rem',
                  borderRadius: 8,
                  backgroundColor: '#2563eb',
                  color: '#fff',
                  fontWeight: 600,
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                Add Payment Term
              </button>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                  <th style={{ padding: '0.75rem 1rem' }}>Term Code</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Term Name</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Credit Days</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Grace Days</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Cash Discount</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Overdue Interest</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Applicable For</th>
                  <th style={{ padding: '0.75rem 1rem' }}>Status</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {paymentTerms.map((t) => (
                  <tr
                    key={t._id}
                    style={{ borderBottom: '1px solid #f1f5f9' }}
                    onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#fafafa')}
                    onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                  >
                    <td style={{ padding: '0.875rem 1rem', fontWeight: 600 }}>
                      <span
                        style={{
                          padding: '0.2rem 0.5rem',
                          backgroundColor: '#eff6ff',
                          color: '#2563eb',
                          borderRadius: 6,
                          fontFamily: 'monospace',
                          fontSize: '0.8125rem',
                        }}
                      >
                        {t.termCode}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span style={{ fontWeight: 600, color: '#0f172a' }}>{t.termName}</span>
                        {t.isDefault && (
                          <span
                            style={{
                              padding: '0.15rem 0.45rem',
                              backgroundColor: '#fef3c7',
                              color: '#b45309',
                              borderRadius: 4,
                              fontSize: '0.7rem',
                              fontWeight: 700,
                            }}
                          >
                            DEFAULT
                          </span>
                        )}
                      </div>
                      {t.description && (
                        <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
                          {t.description}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem', fontWeight: 600, color: '#1e293b' }}>
                      {t.creditPeriodDays} Days
                    </td>
                    <td style={{ padding: '0.875rem 1rem', color: '#64748b' }}>
                      {t.gracePeriodDays ? `${t.gracePeriodDays} Days` : '—'}
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      {t.cashDiscountPercentage > 0 ? (
                        <span style={{ color: '#16a34a', fontWeight: 600 }}>
                          {t.cashDiscountPercentage}% ({t.discountEligibilityDays}d)
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>None</span>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      {t.overdueInterestPercentage > 0 ? (
                        <span style={{ color: '#dc2626', fontWeight: 600 }}>
                          {t.overdueInterestPercentage}% ({t.overdueInterestType})
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8' }}>None</span>
                      )}
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <span style={{ fontSize: '0.8125rem', color: '#475569' }}>
                        {t.applicableFor === 'Both' ? 'Customers & Vendors' : `${t.applicableFor}s`}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1rem' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          padding: '0.2rem 0.55rem',
                          borderRadius: 12,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          backgroundColor: t.status === 'Active' ? '#ecfdf5' : '#fef2f2',
                          color: t.status === 'Active' ? '#059669' : '#dc2626',
                          border: `1px solid ${t.status === 'Active' ? '#a7f3d0' : '#fecaca'}`,
                        }}
                      >
                        {t.status === 'Active' ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                        {t.status}
                      </span>
                    </td>
                    <td style={{ padding: '0.875rem 1rem', textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        {canUpdate && (
                          <button
                            title="Edit Term"
                            onClick={() => {
                              setSelectedTerm(t);
                              setIsModalOpen(true);
                            }}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: '#2563eb',
                              cursor: 'pointer',
                            }}
                          >
                            <Edit2 size={15} />
                          </button>
                        )}
                        {canUpdate && (
                          <button
                            title={t.status === 'Active' ? 'Deactivate' : 'Activate'}
                            onClick={() => handleToggleStatus(t)}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: t.status === 'Active' ? '#f59e0b' : '#059669',
                              cursor: 'pointer',
                            }}
                          >
                            {t.status === 'Active' ? <XCircle size={15} /> : <CheckCircle2 size={15} />}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            title="Delete Term"
                            disabled={t.isDefault}
                            onClick={() => setTermToDelete(t)}
                            style={{
                              padding: '0.35rem',
                              borderRadius: 6,
                              border: '1px solid #e2e8f0',
                              backgroundColor: '#fff',
                              color: t.isDefault ? '#cbd5e1' : '#dc2626',
                              cursor: t.isDefault ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isModalOpen && (
        <PaymentTermModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setSelectedTerm(null);
          }}
          companyId={companyId}
          branches={branches}
          term={selectedTerm}
          onSuccess={(saved) => {
            setIsModalOpen(false);
            setSelectedTerm(null);
            setSuccessToast(selectedTerm ? `Term ${saved.termCode} updated.` : `Term ${saved.termCode} created.`);
            fetchTerms();
          }}
        />
      )}

      {termToDelete && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
          }}
        >
          <div
            style={{
              backgroundColor: '#fff',
              borderRadius: 12,
              padding: '1.5rem',
              maxWidth: 420,
              width: '90%',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem', color: '#dc2626' }}>
              <AlertCircle size={24} />
              <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 600, color: '#0f172a' }}>
                Delete Payment Term
              </h3>
            </div>
            <p style={{ fontSize: '0.875rem', color: '#64748b', margin: '0 0 1.25rem 0' }}>
              Are you sure you want to delete payment term <strong>{termToDelete.termName}</strong> ({termToDelete.termCode})?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                onClick={() => setTermToDelete(null)}
                style={{ padding: '0.5rem 1rem', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff' }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                style={{ padding: '0.5rem 1rem', borderRadius: 6, border: 'none', backgroundColor: '#dc2626', color: '#fff' }}
              >
                {deleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
