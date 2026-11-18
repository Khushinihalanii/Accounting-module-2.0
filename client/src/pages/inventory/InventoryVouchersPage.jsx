import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  listInventoryVouchers,
  getInventoryVoucher,
  postInventoryVoucher,
  cancelInventoryVoucher,
} from '../../api/inventoryVouchers.js';
import { listBranches } from '../../api/branches.js';
import InventoryVoucherModal from './InventoryVoucherModal.jsx';
import InventoryVoucherDisplayModal from './InventoryVoucherDisplayModal.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  Boxes,
  Plus,
  Search,
  Filter,
  Eye,
  Ban,
  CheckCircle2,
  AlertCircle,
  XCircle,
  RotateCcw,
  Calendar,
  Layers,
  ArrowRightLeft,
  ArrowDownLeft,
  ArrowUpRight,
  ClipboardCheck,
  Scale,
  Link as LinkIcon,
  Link2,
} from 'lucide-react';

const VOUCHER_TYPE_CONFIG = {
  'Stock Receipt': {
    color: '#047857',
    bg: '#ecfdf5',
    border: '#a7f3d0',
    icon: ArrowDownLeft,
    label: 'Stock Receipt (Inward)',
  },
  'Stock Issue': {
    color: '#b45309',
    bg: '#fffbeb',
    border: '#fde68a',
    icon: ArrowUpRight,
    label: 'Stock Issue (Outward)',
  },
  'Stock Transfer': {
    color: '#1d4ed8',
    bg: '#eff6ff',
    border: '#bfdbfe',
    icon: ArrowRightLeft,
    label: 'Stock Transfer (Inter-Godown)',
  },
  'Stock Adjustment': {
    color: '#6d28d9',
    bg: '#f5f3ff',
    border: '#ddd6fe',
    icon: Scale,
    label: 'Stock Adjustment',
  },
  'Physical Stock Verification': {
    color: '#0f766e',
    bg: '#f0fdfa',
    border: '#99f6e4',
    icon: ClipboardCheck,
    label: 'Physical Verification',
  },
  'Stock Reconciliation': {
    color: '#be185d',
    bg: '#fdf2f8',
    border: '#fbcfe8',
    icon: RotateCcw,
    label: 'Stock Reconciliation',
  },
};

export default function InventoryVouchersPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();

  const [vouchers, setVouchers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [stats, setStats] = useState({
    totalCount: 0,
    postedCount: 0,
    draftCount: 0,
    cancelledCount: 0,
    totalQuantity: 0,
    totalValue: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [activeTab, setActiveTab] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedLinkingStatus, setSelectedLinkingStatus] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Modals
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [defaultVoucherType, setDefaultVoucherType] = useState('Stock Receipt');
  const [displayVoucher, setDisplayVoucher] = useState(null);
  const [cancelModalData, setCancelModalData] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [actionLoading, setActionLoading] = useState(false);

  const canCreate = isSuperAdmin || hasPermission('vouchers.create') || hasPermission('vouchers.manage');
  const canPost = isSuperAdmin || hasPermission('vouchers.post') || hasPermission('vouchers.manage');
  const canCancel = isSuperAdmin || hasPermission('vouchers.cancel') || hasPermission('vouchers.manage');

  const fetchVouchers = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setLoading(true);
      setError(null);
      const params = {};
      if (activeTab !== 'ALL') params.voucherType = activeTab;
      if (selectedBranch !== 'ALL') params.branchId = selectedBranch;
      if (selectedStatus !== 'ALL') params.status = selectedStatus;
      if (selectedLinkingStatus !== 'ALL') params.linkingStatus = selectedLinkingStatus;
      if (searchTerm) params.search = searchTerm;
      if (startDate) params.startDate = startDate;
      if (endDate) params.endDate = endDate;

      const [res, branchRes] = await Promise.all([
        listInventoryVouchers(selectedCompany._id, params),
        branches.length === 0 ? listBranches(selectedCompany._id) : Promise.resolve(null),
      ]);

      if (res.success) {
        const voucherList = Array.isArray(res.data) ? res.data : (res.data?.vouchers || []);
        setVouchers(voucherList);
        if (res.meta?.stats) {
          setStats(res.meta.stats);
        } else if (res.data?.stats) {
          setStats(res.data.stats);
        }
      } else {
        setError(res.message || 'Failed to fetch inventory vouchers');
      }

      if (branchRes?.success) {
        setBranches(branchRes.data || []);
      }
    } catch (err) {
      console.error('Error fetching inventory vouchers:', err);
      setError(err.message || 'Failed to load inventory vouchers');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, activeTab, selectedBranch, selectedStatus, selectedLinkingStatus, searchTerm, startDate, endDate, branches.length]);

  useEffect(() => {
    fetchVouchers();
  }, [fetchVouchers]);

  const handleOpenCreateModal = (type = 'Stock Receipt') => {
    setDefaultVoucherType(type);
    setIsCreateModalOpen(true);
  };

  const handleViewVoucher = async (v) => {
    try {
      setActionLoading(true);
      const res = await getInventoryVoucher(selectedCompany._id, v._id);
      if (res.success) {
        setDisplayVoucher(res.data);
      } else {
        alert(res.message || 'Failed to load voucher details');
      }
    } catch (err) {
      alert(err.message || 'Error loading voucher');
    } finally {
      setActionLoading(false);
    }
  };

  const handlePostVoucher = async (id) => {
    if (!window.confirm('Post this inventory voucher and update stock movements now?')) return;
    try {
      setActionLoading(true);
      const res = await postInventoryVoucher(selectedCompany._id, id);
      if (res.success) {
        alert('Inventory voucher posted successfully!');
        fetchVouchers();
        if (displayVoucher?._id === id) {
          setDisplayVoucher(res.data);
        }
      } else {
        alert(res.message || 'Failed to post voucher');
      }
    } catch (err) {
      alert(err.message || 'Error posting voucher');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelModalData) return;
    try {
      setActionLoading(true);
      const res = await cancelInventoryVoucher(selectedCompany._id, cancelModalData._id, cancelReason);
      if (res.success) {
        alert('Inventory voucher cancelled and stock movements rolled back.');
        setCancelModalData(null);
        setCancelReason('');
        fetchVouchers();
        if (displayVoucher?._id === cancelModalData._id) {
          setDisplayVoucher(null);
        }
      } else {
        alert(res.message || 'Failed to cancel voucher');
      }
    } catch (err) {
      alert(err.message || 'Error cancelling voucher');
    } finally {
      setActionLoading(false);
    }
  };

  const filteredVouchers = useMemo(() => {
    return vouchers;
  }, [vouchers]);

  return (
    <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
              }}
            >
              <Boxes size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#1e293b' }}>
                Inventory Voucher Operations
              </h1>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
                Independent stock movements, inter-godown transfers, physical verification & reconciliation
              </p>
            </div>
          </div>
        </div>

        {canCreate && (
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleOpenCreateModal('Stock Receipt')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.5rem 0.85rem' }}
            >
              <Plus size={15} />
              <span>Stock Receipt</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleOpenCreateModal('Stock Issue')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.5rem 0.85rem' }}
            >
              <ArrowUpRight size={15} />
              <span>Stock Issue</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleOpenCreateModal('Stock Transfer')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.5rem 0.85rem' }}
            >
              <ArrowRightLeft size={15} />
              <span>Transfer</span>
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => handleOpenCreateModal('Stock Adjustment')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.5rem 0.85rem' }}
            >
              <Scale size={15} />
              <span>Adjustment</span>
            </button>
          </div>
        )}
      </div>

      {/* Metric Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Total Inventory Vouchers</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#1e293b', marginTop: '0.2rem' }}>{stats.totalCount || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>All registered stock transactions</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#047857', textTransform: 'uppercase' }}>Posted Vouchers</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#047857', marginTop: '0.2rem' }}>{stats.postedCount || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>Stock movements active in godowns</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#b45309', textTransform: 'uppercase' }}>Draft Vouchers</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#b45309', marginTop: '0.2rem' }}>{stats.draftCount || 0}</div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>Unposted inventory drafts</div>
        </div>

        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem 1.1rem' }}>
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#4f46e5', textTransform: 'uppercase' }}>Total Valuation</div>
          <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#4f46e5', marginTop: '0.2rem' }}>
            ₹{(stats.totalValue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '0.15rem' }}>Total transacted stock value</div>
        </div>
      </div>

      {/* Tabs for Voucher Types */}
      <div style={{ display: 'flex', gap: '0.4rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.4rem', overflowX: 'auto' }}>
        {[
          { key: 'ALL', label: 'All Inventory Vouchers' },
          { key: 'Stock Receipt', label: 'Stock Receipt' },
          { key: 'Stock Issue', label: 'Stock Issue' },
          { key: 'Stock Transfer', label: 'Stock Transfer' },
          { key: 'Stock Adjustment', label: 'Stock Adjustment' },
          { key: 'Physical Stock Verification', label: 'Physical Verification' },
          { key: 'Stock Reconciliation', label: 'Stock Reconciliation' },
        ].map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              style={{
                background: isActive ? '#4f46e5' : 'transparent',
                color: isActive ? '#fff' : '#64748b',
                border: 'none',
                borderRadius: '6px',
                padding: '0.42rem 0.85rem',
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Filter Toolbar */}
      <div
        style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: '10px',
          padding: '0.85rem 1rem',
          display: 'flex',
          gap: '0.75rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <div style={{ flex: 1, minWidth: '220px', position: 'relative' }}>
          <Search size={15} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
          <input
            type="text"
            className="form-control"
            placeholder="Search by voucher #, reference, party..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ paddingLeft: '32px', fontSize: '0.82rem' }}
          />
        </div>

        <select
          className="form-control"
          style={{ width: '160px', fontSize: '0.82rem' }}
          value={selectedBranch}
          onChange={(e) => setSelectedBranch(e.target.value)}
        >
          <option value="ALL">All Branches</option>
          {branches.map((b) => (
            <option key={b._id} value={b._id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <select
          className="form-control"
          style={{ width: '140px', fontSize: '0.82rem' }}
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
        >
          <option value="ALL">All Status</option>
          <option value="posted">Posted</option>
          <option value="draft">Draft</option>
          <option value="cancelled">Cancelled</option>
        </select>

        <select
          className="form-control"
          style={{ width: '160px', fontSize: '0.82rem' }}
          value={selectedLinkingStatus}
          onChange={(e) => setSelectedLinkingStatus(e.target.value)}
        >
          <option value="ALL">All Link Status</option>
          <option value="unlinked">Unlinked</option>
          <option value="linked">Linked</option>
          <option value="partially_linked">Partially Linked</option>
          <option value="reversed">Reversed</option>
          <option value="exempt">Exempt</option>
        </select>

        <input
          type="date"
          className="form-control"
          style={{ width: '135px', fontSize: '0.82rem' }}
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          title="From Date"
        />

        <input
          type="date"
          className="form-control"
          style={{ width: '135px', fontSize: '0.82rem' }}
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          title="To Date"
        />

        {(searchTerm || selectedBranch !== 'ALL' || selectedStatus !== 'ALL' || selectedLinkingStatus !== 'ALL' || startDate || endDate) && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setSearchTerm('');
              setSelectedBranch('ALL');
              setSelectedStatus('ALL');
              setSelectedLinkingStatus('ALL');
              setStartDate('');
              setEndDate('');
            }}
            style={{ fontSize: '0.8rem', padding: '0.45rem 0.65rem' }}
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Table */}
      {loading ? (
        <LoadingState message="Loading inventory vouchers..." />
      ) : error ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: '#b91c1c', background: '#fef2f2', borderRadius: '8px' }}>
          <AlertCircle size={24} style={{ marginBottom: '0.5rem' }} />
          <div>{error}</div>
        </div>
      ) : filteredVouchers.length === 0 ? (
        <div style={{ padding: '3.5rem 1.5rem', textAlign: 'center', background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px' }}>
          <Boxes size={42} style={{ color: '#94a3b8', marginBottom: '0.75rem' }} />
          <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#1e293b' }}>No Inventory Vouchers Found</h3>
          <p style={{ margin: '0.35rem 0 1.25rem', fontSize: '0.85rem', color: '#64748b' }}>
            Create stock receipts, issues, inter-godown transfers or adjustments to track inventory transactions.
          </p>
          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => handleOpenCreateModal('Stock Receipt')}
              style={{ fontSize: '0.85rem' }}
            >
              <Plus size={16} style={{ marginRight: '0.35rem' }} />
              Create Stock Receipt
            </button>
          )}
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #e2e8f0', borderRadius: '10px', overflow: 'hidden' }}>
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', textAlign: 'left', color: '#475569' }}>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Voucher #</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Date</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Type</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Branch</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Godown / Warehouses</th>
                  <th style={{ padding: '0.75rem 0.85rem' }}>Party / Ref</th>
                  <th style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>Items</th>
                  <th style={{ padding: '0.75rem 0.85rem', textAlign: 'right' }}>Total Value</th>
                  <th style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>Status</th>
                  <th style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>Accounting Link</th>
                  <th style={{ padding: '0.75rem 0.85rem', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredVouchers.map((v) => {
                  const cfg = VOUCHER_TYPE_CONFIG[v.voucherType] || {
                    color: '#475569',
                    bg: '#f1f5f9',
                    border: '#cbd5e1',
                    label: v.voucherType,
                  };

                  const linkBadge =
                    v.linkingStatus === 'linked'
                      ? { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0', label: 'Linked' }
                      : v.linkingStatus === 'partially_linked'
                      ? { bg: '#fffbeb', text: '#b45309', border: '#fde68a', label: 'Partial' }
                      : v.linkingStatus === 'exempt'
                      ? { bg: '#f1f5f9', text: '#64748b', border: '#e2e8f0', label: 'Exempt' }
                      : { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca', label: 'Unlinked' };

                  return (
                    <tr
                      key={v._id}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = '#fff')}
                    >
                      <td style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#1e293b' }}>
                        {v.voucherNumber}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', color: '#64748b' }}>
                        {v.date ? new Date(v.date).toLocaleDateString('en-IN') : '-'}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem' }}>
                        <span
                          style={{
                            background: cfg.bg,
                            color: cfg.color,
                            border: `1px solid ${cfg.border}`,
                            borderRadius: '4px',
                            padding: '0.2rem 0.5rem',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                          }}
                        >
                          {v.voucherType}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', color: '#475569' }}>
                        {v.branch?.name || '-'}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', color: '#475569' }}>
                        {v.voucherType === 'Stock Transfer' ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <span>{v.sourceWarehouse?.name || 'Source'}</span>
                            <ArrowRightLeft size={12} style={{ color: '#94a3b8' }} />
                            <span>{v.destinationWarehouse?.name || 'Dest'}</span>
                          </div>
                        ) : (
                          <span>
                            {v.items?.[0]?.warehouse?.name || v.sourceWarehouse?.name || v.destinationWarehouse?.name || 'Main Godown'}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', color: '#475569' }}>
                        {v.party?.name || v.referenceNumber ? (
                          <div>
                            {v.party && <div style={{ fontWeight: 500 }}>{v.party.name}</div>}
                            {v.referenceNumber && (
                              <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>Ref: {v.referenceNumber}</div>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>-</span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center', fontWeight: 600 }}>
                        {v.items?.length || 0}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontWeight: 600, color: '#1e293b' }}>
                        ₹{(v.grandTotal || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>
                        <span
                          style={{
                            background: v.status === 'posted' ? '#ecfdf5' : v.status === 'draft' ? '#fffbeb' : '#fef2f2',
                            color: v.status === 'posted' ? '#047857' : v.status === 'draft' ? '#b45309' : '#b91c1c',
                            borderRadius: '4px',
                            padding: '0.2rem 0.45rem',
                            fontSize: '0.73rem',
                            fontWeight: 600,
                            textTransform: 'capitalize',
                          }}
                        >
                          {v.status}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>
                        <span
                          style={{
                            background: linkBadge.bg,
                            color: linkBadge.text,
                            border: `1px solid ${linkBadge.border}`,
                            borderRadius: '4px',
                            padding: '0.2rem 0.45rem',
                            fontSize: '0.73rem',
                            fontWeight: 600,
                          }}
                        >
                          {linkBadge.label}
                        </span>
                      </td>
                      <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => handleViewVoucher(v)}
                            title="View details"
                            style={{ padding: '0.3rem 0.45rem' }}
                          >
                            <Eye size={14} />
                          </button>
                          {v.status === 'draft' && canPost && (
                            <button
                              type="button"
                              className="btn btn-primary"
                              onClick={() => handlePostVoucher(v._id)}
                              title="Post voucher"
                              style={{ padding: '0.3rem 0.45rem' }}
                            >
                              <CheckCircle2 size={14} />
                            </button>
                          )}
                          {v.status === 'posted' && canCancel && (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => setCancelModalData(v)}
                              title="Cancel voucher"
                              style={{ padding: '0.3rem 0.45rem', color: '#dc2626' }}
                            >
                              <Ban size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {isCreateModalOpen && (
        <InventoryVoucherModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          defaultVoucherType={defaultVoucherType}
          onSuccess={() => {
            setIsCreateModalOpen(false);
            fetchVouchers();
          }}
        />
      )}

      {/* Display Modal */}
      {displayVoucher && (
        <InventoryVoucherDisplayModal
          isOpen={Boolean(displayVoucher)}
          onClose={() => setDisplayVoucher(null)}
          voucher={displayVoucher}
          onPostSuccess={() => {
            fetchVouchers();
          }}
          onCancelSuccess={() => {
            fetchVouchers();
          }}
        />
      )}

      {/* Cancel Confirmation Modal */}
      {cancelModalData && (
        <div className="modal-overlay" onClick={() => setCancelModalData(null)}>
          <div
            className="modal-content"
            style={{ maxWidth: '480px' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title" style={{ color: '#dc2626', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Ban size={18} />
                <span>Cancel Inventory Voucher</span>
              </div>
            </div>
            <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              <p style={{ margin: 0, fontSize: '0.85rem', color: '#475569' }}>
                Are you sure you want to cancel inventory voucher <strong>{cancelModalData.voucherNumber}</strong>?
                This will reverse all associated stock movements and restore godown quantities.
              </p>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.3rem' }}>
                  Reason for Cancellation *
                </label>
                <textarea
                  className="form-control"
                  rows={3}
                  placeholder="Enter reason for cancelling voucher..."
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  style={{ width: '100%', fontSize: '0.82rem' }}
                />
              </div>
            </div>
            <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', padding: '0.85rem 1rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCancelModalData(null)}
                disabled={actionLoading}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: '#dc2626', borderColor: '#dc2626' }}
                onClick={handleConfirmCancel}
                disabled={actionLoading || !cancelReason.trim()}
              >
                {actionLoading ? 'Cancelling...' : 'Confirm Cancellation'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
