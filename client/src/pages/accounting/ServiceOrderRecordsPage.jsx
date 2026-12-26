import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText,
  Plus,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Eye,
  Edit2,
  Trash2,
  AlertCircle,
  Calendar,
  Building2,
  TrendingUp,
  RefreshCw,
  Printer,
  ShieldAlert,
  Percent,
  Layers,
  ArrowRight,
  Clock,
  IndianRupee,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { serviceOrderRecordsApi } from '../../api/serviceOrderRecords.js';
import { branchesApi } from '../../api/branches.js';
import ServiceOrderRecordModal from './ServiceOrderRecordModal.jsx';
import Modal from '../../components/common/Modal.jsx';

const isAwaitingApproval = (sor) => ['draft', 'pending_approval'].includes(sor.status);

export default function ServiceOrderRecordsPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id || '';
  const canCreate = hasPermission('vouchers.create');
  const canEdit = hasPermission('vouchers.update');
  const canApprove = hasPermission('vouchers.approve');
  const canCancel = hasPermission('vouchers.cancel') || hasPermission('vouchers.reverse');

  const [branches, setBranches] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState('');

  const [records, setRecords] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, pages: 1 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSor, setEditingSor] = useState(null);
  const [viewingSor, setViewingSor] = useState(null);

  // Fetch branches
  useEffect(() => {
    if (!companyId) return;
    branchesApi
      .listByCompany(companyId)
      .then((res) => {
        const bList = res?.branches || res?.data?.branches || res?.data || [];
        setBranches(Array.isArray(bList) ? bList : []);
      })
      .catch(() => {});
  }, [companyId]);

  // Fetch SOR list
  const fetchRecords = useCallback(
    async (page = 1) => {
      if (!companyId) return;
      try {
        setLoading(true);
        setError('');
        const res = await serviceOrderRecordsApi.list(companyId, {
          page,
          limit: pagination.limit,
          status: statusFilter,
          branch: selectedBranch,
          search: search.trim(),
          startDate,
          endDate,
        });

        const list = Array.isArray(res) ? res : res?.records || res?.data || [];
        setRecords(list);
        if (res?.meta?.pagination) {
          setPagination(res.meta.pagination);
        } else {
          setPagination((prev) => ({
            ...prev,
            page,
            total: list.length,
            pages: Math.max(1, Math.ceil(list.length / prev.limit)),
          }));
        }
      } catch (err) {
        setError(err.message || 'Failed to fetch Service Order Records');
      } finally {
        setLoading(false);
      }
    },
    [companyId, selectedBranch, statusFilter, search, startDate, endDate, pagination.limit]
  );

  useEffect(() => {
    fetchRecords(1);
  }, [fetchRecords]);

  // Approve Action
  const handleApprove = async (sor) => {
    if (!window.confirm(`Approve Service Order Record "${sor.sorNumber}"?`)) return;
    try {
      setLoading(true);
      await serviceOrderRecordsApi.approve(companyId, sor._id, 'Approved by accounts officer');
      await fetchRecords(pagination.page);
    } catch (err) {
      alert(err.message || 'Approval failed');
    } finally {
      setLoading(false);
    }
  };

  // Cancel Action
  const handleCancel = async (sor) => {
    const reason = window.prompt(`Enter cancellation reason for "${sor.sorNumber}":`);
    if (reason === null) return;
    try {
      setLoading(true);
      await serviceOrderRecordsApi.cancel(companyId, sor._id, reason || 'Cancelled by user');
      await fetchRecords(pagination.page);
    } catch (err) {
      alert(err.message || 'Cancellation failed');
    } finally {
      setLoading(false);
    }
  };

  // Calculate summary metrics
  const totalSorCount = pagination.total || records.length;
  const totalBilledValue = records.reduce((sum, r) => sum + (r.totalAmount || 0), 0);
  const totalTdsDeducted = records.reduce((sum, r) => sum + (r.tdsAmount || 0), 0);
  const pendingApprovals = records.filter(isAwaitingApproval).length;

  const getStatusBadgeStyle = (status) => {
    switch (status) {
      case 'approved':
        return { backgroundColor: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe' };
      case 'billed':
        return { backgroundColor: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0' };
      case 'cancelled':
        return { backgroundColor: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca' };
      case 'draft':
      default:
        return { backgroundColor: '#fffbeb', color: '#b45309', border: '1px solid #fde68a' };
    }
  };

  return (
    <div style={{ padding: '1.25rem 1.75rem', width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}>
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              backgroundColor: '#eef2ff',
              color: '#4f46e5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <FileText size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Service Order Records (SOR)
            </h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Mandatory service expense routing, SAC verification, inline GST & TDS deduction
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fetchRecords(pagination.page)}
            disabled={loading}
            style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
            title="Refresh"
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setEditingSor(null);
                setIsModalOpen(true);
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', fontWeight: 700 }}
            >
              <Plus size={16} />
              <span>Create Service Order</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        {/* Total Orders */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <FileText size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Orders
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a' }}>{totalSorCount}</div>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Across branches</div>
          </div>
        </div>

        {/* Total Value */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: '#f0fdf4',
              color: '#16a34a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <TrendingUp size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Value (Page)
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#16a34a', fontFamily: 'monospace' }}>
              ₹{totalBilledValue.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Gross order value</div>
          </div>
        </div>

        {/* TDS Payable */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: '#faf5ff',
              color: '#9333ea',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <ShieldAlert size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              TDS Payable (Page)
            </div>
            <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#9333ea', fontFamily: 'monospace' }}>
              ₹{totalTdsDeducted.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Sec 194C / 194J / 194H</div>
          </div>
        </div>

        {/* Pending Approvals */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.85rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
          }}
        >
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: '#fffbeb',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Clock size={20} />
          </div>
          <div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Pending Approval
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#d97706' }}>{pendingApprovals}</div>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>Draft orders awaiting review</div>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '0.85rem 1rem',
          marginBottom: '1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.85rem',
          flexWrap: 'wrap',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <div style={{ display: 'flex', flex: 1, minWidth: 260, gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Search Input */}
          <div style={{ position: 'relative', flex: 1, minWidth: 220 }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            />
            <input
              type="text"
              placeholder="Search by SOR #, Vendor, Expense Head, SAC..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="form-input"
              style={{ paddingLeft: '2rem', fontSize: '0.8rem', width: '100%' }}
            />
          </div>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="form-select"
            style={{ fontSize: '0.8rem', minWidth: 140 }}
          >
            <option value="all">All Statuses</option>
            <option value="draft">Draft (Pending)</option>
            <option value="approved">Approved</option>
            <option value="billed">Billed (Voucher Created)</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {/* Branch Filter */}
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            className="form-select"
            style={{ fontSize: '0.8rem', minWidth: 150 }}
          >
            <option value="">All Branches</option>
            {branches.map((b) => (
              <option key={b._id || b.id} value={b._id || b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>

        {/* Date Filter */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem', color: '#475569' }}>
          <span>Date:</span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="form-input"
            style={{ fontSize: '0.78rem', padding: '0.25rem 0.5rem' }}
          />
          <span>to</span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="form-input"
            style={{ fontSize: '0.78rem', padding: '0.25rem 0.5rem' }}
          />
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div
          style={{
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#dc2626',
            padding: '0.75rem 1rem',
            borderRadius: 8,
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: '0.82rem',
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Table */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
        }}
      >
        <div style={{ overflowX: 'auto' }}>
          <table className="erp-table" style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>SOR # & Date</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Vendor / Service Provider</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>Expense Head</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>SAC Code</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Taxable (₹)</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>GST (₹)</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>TDS (₹)</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'right' }}>Net Payable (₹)</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'center' }}>Status</th>
                <th style={{ padding: '0.65rem 0.85rem', fontWeight: 700, textAlign: 'center' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading && records.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                    <RefreshCw size={24} className="spin" style={{ margin: '0 auto 8px' }} />
                    <div>Loading Service Order Records...</div>
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                    <FileText size={36} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
                    <div style={{ fontWeight: 700, fontSize: '0.95rem', color: '#334155' }}>
                      No Service Order Records Found
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: 4 }}>
                      Create an approved SOR before booking service expense vouchers.
                    </div>
                  </td>
                </tr>
              ) : (
                records.map((sor) => (
                  <tr
                    key={sor._id}
                    style={{ borderBottom: '1px solid #f1f5f9' }}
                    className="erp-table-row"
                  >
                    {/* SOR Number & Date */}
                    <td style={{ padding: '0.65rem 0.85rem' }}>
                      <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>
                        {sor.sorNumber}
                      </div>
                      <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                        {sor.orderDate ? new Date(sor.orderDate).toLocaleDateString('en-IN') : '-'}
                      </div>
                    </td>

                    {/* Vendor */}
                    <td style={{ padding: '0.65rem 0.85rem' }}>
                      <div style={{ fontWeight: 600, color: '#1e293b' }}>
                        {sor.vendorName || sor.vendor?.name || 'Unknown Vendor'}
                      </div>
                      {sor.vendorGstin && (
                        <div style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace' }}>
                          GSTIN: {sor.vendorGstin}
                        </div>
                      )}
                    </td>

                    {/* Expense Head */}
                    <td style={{ padding: '0.65rem 0.85rem' }}>
                      <div style={{ color: '#334155', fontWeight: 500 }}>
                        {sor.expenseLedgerName || sor.expenseLedger?.name || 'Expense Head'}
                      </div>
                      {sor.costCentreAllocations?.length > 0 && (
                        <div style={{ fontSize: '0.7rem', color: '#4f46e5' }}>
                          {sor.costCentreAllocations.length} Cost Centre(s) mapped
                        </div>
                      )}
                    </td>

                    {/* SAC Code */}
                    <td style={{ padding: '0.65rem 0.85rem', fontFamily: 'monospace', color: '#475569' }}>
                      {sor.sacCode || '—'}
                    </td>

                    {/* Taxable */}
                    <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 600 }}>
                      ₹{(sor.taxableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    {/* GST */}
                    <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontFamily: 'monospace', color: '#16a34a', fontWeight: 600 }}>
                      {sor.isGstExempt ? (
                        <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>EXEMPT</span>
                      ) : (
                        `₹${(sor.totalGstAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`
                      )}
                    </td>

                    {/* TDS */}
                    <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontFamily: 'monospace', color: '#9333ea', fontWeight: 600 }}>
                      {sor.tdsAmount > 0 ? (
                        <div>
                          <div>₹{sor.tdsAmount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
                          {sor.tdsSection && sor.tdsSection !== 'None' && (
                            <div style={{ fontSize: '0.68rem', color: '#6b7280' }}>
                              {sor.tdsSection.split('_')[0]} ({sor.tdsRate}%)
                            </div>
                          )}
                        </div>
                      ) : (
                        '—'
                      )}
                    </td>

                    {/* Net Payable */}
                    <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontFamily: 'monospace', color: '#2563eb', fontWeight: 800 }}>
                      ₹{(sor.netPayableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>

                    {/* Status */}
                    <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '0.2rem 0.6rem',
                          borderRadius: 20,
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          ...getStatusBadgeStyle(sor.status),
                        }}
                      >
                        {sor.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <button
                          type="button"
                          className="btn-icon"
                          onClick={() => setViewingSor(sor)}
                          style={{
                            border: '1px solid #e2e8f0',
                            borderRadius: 6,
                            padding: 5,
                            backgroundColor: '#ffffff',
                            color: '#475569',
                            cursor: 'pointer',
                          }}
                          title="View Details"
                        >
                          <Eye size={14} />
                        </button>

                        {canEdit && isAwaitingApproval(sor) && (
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() => {
                              setEditingSor(sor);
                              setIsModalOpen(true);
                            }}
                            style={{
                              border: '1px solid #bfdbfe',
                              borderRadius: 6,
                              padding: 5,
                              backgroundColor: '#eff6ff',
                              color: '#2563eb',
                              cursor: 'pointer',
                            }}
                            title="Edit Draft"
                          >
                            <Edit2 size={14} />
                          </button>
                        )}

                        {canApprove && isAwaitingApproval(sor) && (
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() => handleApprove(sor)}
                            style={{
                              border: '1px solid #bbf7d0',
                              borderRadius: 6,
                              padding: 5,
                              backgroundColor: '#f0fdf4',
                              color: '#16a34a',
                              cursor: 'pointer',
                            }}
                            title="Approve Order"
                          >
                            <CheckCircle2 size={14} />
                          </button>
                        )}

                        {canCancel && sor.status !== 'cancelled' && sor.status !== 'billed' && (
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() => handleCancel(sor)}
                            style={{
                              border: '1px solid #fecaca',
                              borderRadius: 6,
                              padding: 5,
                              backgroundColor: '#fef2f2',
                              color: '#dc2626',
                              cursor: 'pointer',
                            }}
                            title="Cancel Order"
                          >
                            <XCircle size={14} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {pagination.pages > 1 && (
          <div
            style={{
              padding: '0.75rem 1rem',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.78rem',
              color: '#64748b',
            }}
          >
            <span>
              Showing {records.length} of {pagination.total} records
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={pagination.page <= 1}
                onClick={() => fetchRecords(pagination.page - 1)}
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
              >
                Previous
              </button>
              <span>
                Page {pagination.page} of {pagination.pages}
              </span>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={pagination.page >= pagination.pages}
                onClick={() => fetchRecords(pagination.page + 1)}
                style={{ padding: '0.25rem 0.65rem', fontSize: '0.75rem' }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* SOR Create / Edit Modal */}
      {isModalOpen && (
        <ServiceOrderRecordModal
          isOpen
          onClose={() => {
            setIsModalOpen(false);
            setEditingSor(null);
          }}
          companyId={companyId}
          selectedBranchId={selectedBranch}
          editingSor={editingSor}
          onSaved={() => fetchRecords(pagination.page)}
        />
      )}

      {/* Details View Modal */}
      {viewingSor && (
        <Modal
          isOpen={Boolean(viewingSor)}
          onClose={() => setViewingSor(null)}
          title={`Service Order: ${viewingSor.sorNumber}`}
          maxWidth="680px"
        >
          <div style={{ padding: '0.5rem 0', fontSize: '0.82rem', color: '#334155' }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.75rem',
                backgroundColor: '#f8fafc',
                padding: '0.75rem 1rem',
                borderRadius: 8,
                marginBottom: '1rem',
                border: '1px solid #e2e8f0',
              }}
            >
              <div>
                <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                  Service Provider / Vendor
                </span>
                <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>
                  {viewingSor.vendorName || viewingSor.vendor?.name}
                </div>
                {viewingSor.vendorGstin && (
                  <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#64748b' }}>
                    GSTIN: {viewingSor.vendorGstin}
                  </div>
                )}
              </div>

              <div>
                <span style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                  Expense Head & Code
                </span>
                <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>
                  {viewingSor.expenseLedgerName || viewingSor.expenseLedger?.name}
                </div>
                <div style={{ fontSize: '0.72rem', fontFamily: 'monospace', color: '#4f46e5' }}>
                  SAC Code: {viewingSor.sacCode || '—'}
                </div>
              </div>
            </div>

            {viewingSor.description && (
              <div style={{ marginBottom: '1rem', padding: '0.65rem 0.85rem', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 6 }}>
                <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, display: 'block', marginBottom: 2 }}>
                  Scope of Work / Description:
                </span>
                <div style={{ color: '#1e293b' }}>{viewingSor.description}</div>
              </div>
            )}

            {/* Financial Breakdown */}
            <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden', marginBottom: '1rem' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>Taxable Amount:</td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600, fontFamily: 'monospace' }}>
                      ₹{(viewingSor.taxableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>
                      GST ({viewingSor.gstRate}%)
                      {viewingSor.isGstExempt && ' [EXEMPT]'}
                      {viewingSor.isRcm && ' [RCM]'}
                    </td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600, fontFamily: 'monospace', color: '#16a34a' }}>
                      + ₹{(viewingSor.totalGstAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>
                      TDS Deduction ({viewingSor.tdsSection} @ {viewingSor.tdsRate}%):
                    </td>
                    <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600, fontFamily: 'monospace', color: '#9333ea' }}>
                      - ₹{(viewingSor.tdsAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                  <tr style={{ backgroundColor: '#f8fafc', fontWeight: 800 }}>
                    <td style={{ padding: '0.65rem 0.75rem', color: '#0f172a' }}>Net Payable Amount:</td>
                    <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', color: '#2563eb', fontFamily: 'monospace', fontSize: '1rem' }}>
                      ₹{(viewingSor.netPayableAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Cost Centre Allocations */}
            {viewingSor.costCentreAllocations?.length > 0 && (
              <div style={{ marginBottom: '1rem' }}>
                <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>
                  Cost Centre Allocations:
                </span>
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 6, padding: '0.5rem 0.75rem', backgroundColor: '#f8fafc' }}>
                  {viewingSor.costCentreAllocations.map((a, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', padding: '2px 0' }}>
                      <span>{a.costCentre?.name || 'Cost Centre'} ({a.percentage || 100}%)</span>
                      <strong style={{ fontFamily: 'monospace' }}>₹{(a.amount || 0).toLocaleString('en-IN')}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewingSor(null)}
                style={{ fontSize: '0.8rem' }}
              >
                Close
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
