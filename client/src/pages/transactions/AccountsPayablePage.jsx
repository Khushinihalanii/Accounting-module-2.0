import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listBranches } from '../../api/branches.js';
import { vendorBillsApi } from '../../api/vendorBills.js';
import { outstandingApi } from '../../api/outstanding.js';
import { formatINR } from '../../utils/currency.js';
import { buildCsvText, downloadCsvBlob } from '../../utils/urlSanitizer.js';
import VendorBillModal from './VendorBillModal.jsx';
import VendorBillDisplayModal from './VendorBillDisplayModal.jsx';
import AdvanceTdsCalculatorModal from '../../components/accounting/AdvanceTdsCalculatorModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  ArrowUpRight,
  Plus,
  Search,
  RefreshCw,
  IndianRupee,
  TrendingUp,
  Clock,
  CheckCircle2,
  AlertCircle,
  Download,
  Wallet,
  Landmark,
  FileMinus,
  Eye,
  Edit2,
  Trash2,
  Send,
  Calculator,
} from 'lucide-react';

export default function AccountsPayablePage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch: activeBranchContext } = useBranch() || {};
  const { hasPermission, isSuperAdmin } = useAuth();

  const canCreate = isSuperAdmin || hasPermission('vouchers.create') || hasPermission('transactions.create');
  const canUpdate = isSuperAdmin || hasPermission('vouchers.update') || hasPermission('vouchers.create');
  const canDelete = isSuperAdmin || hasPermission('vouchers.delete');
  const canPost = isSuperAdmin || hasPermission('vouchers.post');
  const canCancel = isSuperAdmin || hasPermission('vouchers.cancel') || hasPermission('vouchers.reverse');

  const [activeTab, setActiveTab] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [branches, setBranches] = useState([]);

  // Data States
  const [bills, setBills] = useState([]);
  const [tabCounts, setTabCounts] = useState({ ALL: 0, PENDING: 0, OVERDUE: 0, SETTLED: 0, DRAFT: 0 });
  const [apSummary, setApSummary] = useState({
    totalPayables: 0,
    notDueAmount: 0,
    overdueAmount: 0,
    disbursementsMtd: 0,
  });
  const [ageingData, setAgeingData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useSyncNotification(error, 'error', 'Accounts Payable Error');
  useSyncNotification(successMsg, 'success');

  // Modal States
  const [formOpen, setFormOpen] = useState(false);
  const [editingBill, setEditingBill] = useState(null);
  const [viewingBill, setViewingBill] = useState(null);
  const [isAdvanceTdsOpen, setIsAdvanceTdsOpen] = useState(false);

  const companyId = selectedCompany?._id;

  const loadBranches = useCallback(async () => {
    if (!companyId) return;
    try {
      const res = await listBranches(companyId);
      const branchList = Array.isArray(res) ? res : res?.branches || res?.data || [];
      setBranches(branchList);
    } catch {}
  }, [companyId]);

  const loadBillsAndSummary = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const res = await vendorBillsApi.list(companyId, {
        search: searchTerm.trim(),
        ...(/^[a-fA-F0-9]{24}$/.test(selectedBranch) ? { branch: selectedBranch } : {}),
        status: selectedStatus,
        tab: activeTab === 'AGING' ? 'ALL' : activeTab,
        fromDate: dateRange.start,
        toDate: dateRange.end,
        limit: 100,
      });

      const data = res?.data || res;
      setBills(data?.bills || []);
      if (data?.tabCounts) setTabCounts(data.tabCounts);
      if (data?.summary) setApSummary(data.summary);

      if (activeTab === 'AGING') {
        const ageRes = await outstandingApi.getAgeingAnalysis(companyId, { type: 'payable' });
        setAgeingData(ageRes?.data || ageRes || null);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load Accounts Payable data.');
    } finally {
      setLoading(false);
    }
  }, [companyId, searchTerm, selectedBranch, selectedStatus, activeTab, dateRange]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadBillsAndSummary();
  }, [loadBillsAndSummary]);

  useEffect(() => {
    if (!successMsg) return;
    const t = setTimeout(() => setSuccessMsg(''), 4000);
    return () => clearTimeout(t);
  }, [successMsg]);

  const handleOpenView = async (bill) => {
    try {
      const res = await vendorBillsApi.get(companyId, bill._id);
      setViewingBill(res?.data?.bill || res?.bill || bill);
    } catch {
      setViewingBill(bill);
    }
  };

  const handlePostDraft = async (bill) => {
    await vendorBillsApi.post(companyId, bill._id);
    setSuccessMsg(`Vendor Bill ${bill.billNumber} posted to Vendor Ledger & Purchase.`);
    await loadBillsAndSummary();
  };

  const handleCancelBill = async (bill, reason) => {
    await vendorBillsApi.cancel(companyId, bill._id, reason);
    setSuccessMsg(`Vendor Bill ${bill.billNumber} and linked voucher cancelled.`);
    await loadBillsAndSummary();
  };

  const handleDeleteDraft = async (bill) => {
    if (!window.confirm(`Delete draft vendor bill ${bill.billNumber}?`)) return;
    try {
      await vendorBillsApi.delete(companyId, bill._id);
      setSuccessMsg(`Draft bill ${bill.billNumber} deleted.`);
      await loadBillsAndSummary();
    } catch (err) {
      setError(err?.message || 'Failed to delete draft bill.');
    }
  };

  const handleExportCsv = () => {
    if (!bills.length) return;
    const headers = ['Bill Number', 'Supplier Inv #', 'Date', 'Due Date', 'Vendor', 'GSTIN', 'Taxable', 'GST', 'Gross Total', 'TDS', 'Net Payable', 'Balance Due', 'Status'];
    const rows = bills.map((b) => [
      b.billNumber,
      b.vendorInvoiceNumber || '',
      new Date(b.billDate).toISOString().slice(0, 10),
      new Date(b.dueDate).toISOString().slice(0, 10),
      b.vendorName || '',
      b.vendorGstin || '',
      b.taxableTotal || 0,
      b.gstTotal || 0,
      b.totalAmount || 0,
      b.tdsAmount || 0,
      b.netPayableAmount || 0,
      b.balanceDue || 0,
      b.paymentStatus || b.status,
    ]);
    downloadCsvBlob(`vendor_bills_${new Date().toISOString().slice(0, 10)}.csv`, buildCsvText(headers, rows));
  };

  const metrics = useMemo(
    () => [
      {
        title: 'Total Payables',
        value: formatINR(apSummary.totalPayables),
        subtitle: 'Outstanding supplier liabilities',
        icon: IndianRupee,
        color: '#dc2626',
        bg: '#fef2f2',
        borderColor: '#fecaca',
      },
      {
        title: 'Current / Not Due',
        value: formatINR(apSummary.notDueAmount),
        subtitle: 'Within credit period',
        icon: Clock,
        color: '#059669',
        bg: '#ecfdf5',
        borderColor: '#a7f3d0',
      },
      {
        title: 'Overdue Payables',
        value: formatINR(apSummary.overdueAmount),
        subtitle: 'Past payment due dates',
        icon: TrendingUp,
        color: '#b45309',
        bg: '#fffbeb',
        borderColor: '#fde68a',
      },
      {
        title: 'Disbursements (MTD)',
        value: formatINR(apSummary.disbursementsMtd),
        subtitle: 'Paid to vendors this month',
        icon: CheckCircle2,
        color: '#2563eb',
        bg: '#eff6ff',
        borderColor: '#bfdbfe',
      },
    ],
    [apSummary]
  );

  const tabs = [
    { id: 'ALL', label: 'All Bills & Liabilities', count: tabCounts.ALL || 0 },
    { id: 'PENDING', label: 'Pending Payment', count: tabCounts.PENDING || 0 },
    { id: 'OVERDUE', label: 'Overdue Bills', count: tabCounts.OVERDUE || 0 },
    { id: 'SETTLED', label: 'Settled & Cleared', count: tabCounts.SETTLED || 0 },
    { id: 'DRAFT', label: 'Drafts', count: tabCounts.DRAFT || 0 },
    { id: 'AGING', label: 'Aging Analysis', count: null },
  ];

  const getBadgeStyle = (status) => {
    switch (status) {
      case 'Paid':
        return { bg: '#dcfce7', color: '#166534' };
      case 'Overdue':
        return { bg: '#fee2e2', color: '#991b1b' };
      case 'Partial':
        return { bg: '#fef3c7', color: '#92400e' };
      case 'Draft':
        return { bg: '#f1f5f9', color: '#475569' };
      case 'Cancelled':
        return { bg: '#fef2f2', color: '#b91c1c' };
      default:
        return { bg: '#eff6ff', color: '#1d4ed8' };
    }
  };

  return (
    <div style={{ padding: '1.25rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: '8px',
              background: 'linear-gradient(135deg, #dc2626 0%, #991b1b 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 4px 6px -1px rgba(220, 38, 38, 0.2)',
            }}
          >
            <ArrowUpRight size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
              Accounts Payable
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Centralized vendor liabilities, bills payable tracking, aging analysis and supplier payment management
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadBillsAndSummary}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.85rem', fontSize: '0.85rem' }}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleExportCsv}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.55rem 0.85rem', fontSize: '0.85rem' }}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#059669', borderColor: '#059669' }}
            onClick={() => navigate('/transaction/accounts-payable/cash-payment')}
          >
            <Wallet size={15} />
            <span>Cash Payment</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#0284c7', borderColor: '#0284c7' }}
            onClick={() => navigate('/transaction/accounts-payable/bank-payment')}
          >
            <Landmark size={15} />
            <span>Bank Payment</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#4f46e5', borderColor: '#4f46e5' }}
            onClick={() => setIsAdvanceTdsOpen(true)}
          >
            <Calculator size={15} />
            <span>TDS Advance Payment</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#b91c1c', borderColor: '#b91c1c' }}
            onClick={() => navigate('/transaction/accounts-payable/debit-note')}
          >
            <FileMinus size={15} />
            <span>Debit Note</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#dc2626', borderColor: '#dc2626' }}
              onClick={() => {
                setEditingBill(null);
                setFormOpen(true);
              }}
            >
              <Plus size={15} />
              <span>New Vendor Bill</span>
            </button>
          )}
        </div>
      </div>

      {successMsg && (
        <div style={{ padding: '0.75rem 1rem', backgroundColor: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '8px', color: '#065f46', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle2 size={16} />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div style={{ padding: '0.75rem 1rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', color: '#991b1b', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {/* Metrics Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
        {metrics.map((m) => {
          const Icon = m.icon;
          return (
            <div
              key={m.title}
              style={{
                background: '#ffffff',
                border: `1px solid ${m.borderColor}`,
                borderRadius: '8px',
                padding: '1rem 1.15rem',
                display: 'flex',
                alignItems: 'center',
                gap: '1rem',
                boxShadow: '0 1px 3px 0 rgba(0, 0, 0, 0.05)',
              }}
            >
              <div style={{ width: '44px', height: '44px', borderRadius: '8px', background: m.bg, color: m.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                <Icon size={22} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.02em' }}>{m.title}</div>
                <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', margin: '0.15rem 0' }}>{m.value}</div>
                <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{m.subtitle}</div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div style={{ borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                background: 'transparent',
                border: 'none',
                borderBottom: isActive ? '2px solid #dc2626' : '2px solid transparent',
                padding: '0.65rem 1rem',
                fontSize: '0.85rem',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? '#dc2626' : '#64748b',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.45rem', borderRadius: '10px', background: isActive ? '#fef2f2' : '#f1f5f9', color: isActive ? '#dc2626' : '#64748b', fontWeight: 600 }}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab !== 'AGING' ? (
        <>
          {/* Filter Bar */}
          <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', padding: '0.85rem 1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ position: 'relative', minWidth: '280px', flex: '1 1 280px' }}>
              <Search size={16} style={{ position: 'absolute', left: '0.75rem', top: '0.65rem', color: '#94a3b8' }} />
              <input
                type="text"
                placeholder="Search by vendor name, bill #, supplier invoice #, GSTIN..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="form-control"
                style={{ width: '100%', padding: '0.5rem 0.75rem 0.5rem 2.25rem', fontSize: '0.85rem', borderRadius: '6px', border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
              <select value={selectedBranch} onChange={(e) => setSelectedBranch(e.target.value)} className="form-control" style={{ fontSize: '0.82rem', padding: '0.48rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                <option value="ALL">All Branches (Consolidated)</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>

              <select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)} className="form-control" style={{ fontSize: '0.82rem', padding: '0.48rem 0.65rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}>
                <option value="ALL">All Status</option>
                <option value="UNPAID">Unpaid / Open</option>
                <option value="PARTIAL">Partially Paid</option>
                <option value="PAID">Paid / Cleared</option>
                <option value="OVERDUE">Overdue</option>
                <option value="DRAFT">Draft</option>
                <option value="CANCELLED">Cancelled</option>
              </select>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <input type="date" value={dateRange.start} onChange={(e) => setDateRange((p) => ({ ...p, start: e.target.value }))} className="form-control" style={{ fontSize: '0.8rem', padding: '0.45rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
                <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>to</span>
                <input type="date" value={dateRange.end} onChange={(e) => setDateRange((p) => ({ ...p, end: e.target.value }))} className="form-control" style={{ fontSize: '0.8rem', padding: '0.45rem 0.55rem', borderRadius: '6px', border: '1px solid #cbd5e1' }} />
              </div>
            </div>
          </div>

          {/* Vendor Bills Table */}
          <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #e2e8f0', overflowX: 'auto' }}>
            <table className="erp-table">
              <thead>
                <tr>
                  <th>Bill # & Date</th>
                  <th>Vendor / Supplier Ledger</th>
                  <th>Branch</th>
                  <th style={{ textAlign: 'right' }}>Gross / TDS</th>
                  <th style={{ textAlign: 'right' }}>Net Payable</th>
                  <th style={{ textAlign: 'right' }}>Balance Due</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                  <th style={{ textAlign: 'center' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading && bills.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                      Loading vendor bills...
                    </td>
                  </tr>
                ) : bills.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '3rem' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
                        <Wallet size={32} color="#94a3b8" />
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>No Vendor Bills Found</div>
                        <div style={{ fontSize: '0.83rem', color: '#64748b' }}>
                          Click &ldquo;New Vendor Bill&rdquo; to record supplier purchase/expense bills with GST & TDS.
                        </div>
                      </div>
                    </td>
                  </tr>
                ) : (
                  bills.map((bill) => {
                    const badge = getBadgeStyle(bill.paymentStatus || bill.status);
                    return (
                      <tr key={bill._id}>
                        <td>
                          <div style={{ fontWeight: 700, fontFamily: 'monospace', color: '#0f172a' }}>{bill.billNumber}</div>
                          <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                            {new Date(bill.billDate).toLocaleDateString('en-IN')}
                            {bill.vendorInvoiceNumber ? ` • Sup: ${bill.vendorInvoiceNumber}` : ''}
                          </div>
                        </td>
                        <td>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{bill.vendorName || bill.vendorLedger?.name}</div>
                          <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                            {bill.vendorGstin || 'Unregistered'} • Due {new Date(bill.dueDate).toLocaleDateString('en-IN')}
                          </div>
                        </td>
                        <td>{bill.branch?.name || 'Head Office'}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '0.8rem' }}>
                          <div>{formatINR(bill.totalAmount)}</div>
                          {bill.tdsAmount > 0 && (
                            <div style={{ fontSize: '0.72rem', color: '#7e22ce' }}>TDS: -{formatINR(bill.tdsAmount)}</div>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{formatINR(bill.netPayableAmount)}</td>
                        <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: bill.balanceDue > 0 ? '#dc2626' : '#059669' }}>
                          {formatINR(bill.balanceDue)}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ display: 'inline-block', padding: '0.2rem 0.55rem', borderRadius: '999px', fontSize: '0.72rem', fontWeight: 700, backgroundColor: badge.bg, color: badge.color }}>
                            {bill.paymentStatus || bill.status}
                          </span>
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                            <button type="button" className="btn btn-secondary" style={{ padding: '0.25rem 0.45rem' }} title="View Details" onClick={() => handleOpenView(bill)}>
                              <Eye size={14} />
                            </button>
                            {bill.status === 'draft' && canUpdate && (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  style={{ padding: '0.25rem 0.45rem' }}
                                  title="Edit Draft"
                                  onClick={() => {
                                    setEditingBill(bill);
                                    setFormOpen(true);
                                  }}
                                >
                                  <Edit2 size={14} />
                                </button>
                              </>
                            )}
                            {bill.status === 'draft' && canPost && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.25rem 0.45rem', color: '#059669' }}
                                title="Post Draft"
                                onClick={() => handlePostDraft(bill)}
                              >
                                <Send size={14} />
                              </button>
                            )}
                            {bill.status === 'draft' && canDelete && (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{ padding: '0.25rem 0.45rem', color: '#dc2626' }}
                                title="Delete Draft"
                                onClick={() => handleDeleteDraft(bill)}
                              >
                                <Trash2 size={14} />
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
        </>
      ) : (
        /* Aging Analysis Matrix */
        <div style={{ backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0', overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Vendor / Creditor</th>
                <th style={{ textAlign: 'right' }}>Not Due</th>
                <th style={{ textAlign: 'right' }}>0-30 Days</th>
                <th style={{ textAlign: 'right' }}>31-60 Days</th>
                <th style={{ textAlign: 'right' }}>61-90 Days</th>
                <th style={{ textAlign: 'right' }}>&gt;90 Days</th>
                <th style={{ textAlign: 'right' }}>Total Outstanding</th>
              </tr>
            </thead>
            <tbody>
              {(ageingData?.rows || []).length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                    No outstanding payables for aging analysis.
                  </td>
                </tr>
              ) : (
                <>
                  {ageingData.rows.map((r) => (
                    <tr key={r.party?._id}>
                      <td><strong>{r.party?.name}</strong></td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(r.notDue)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(r.days0to30)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(r.days31to60)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(r.days61to90)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', color: r.above90 > 0 ? '#dc2626' : 'inherit' }}>{formatINR(r.above90)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', fontWeight: 700 }}>{formatINR(r.totalOutstanding)}</td>
                    </tr>
                  ))}
                  {ageingData.columnTotals && (
                    <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                      <td>Total</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(ageingData.columnTotals.notDue)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(ageingData.columnTotals.days0to30)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(ageingData.columnTotals.days31to60)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(ageingData.columnTotals.days61to90)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(ageingData.columnTotals.above90)}</td>
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#dc2626' }}>{formatINR(ageingData.columnTotals.totalOutstanding)}</td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <VendorBillModal
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingBill(null);
        }}
        companyId={companyId}
        selectedCompany={selectedCompany}
        selectedBranchId={activeBranchContext?._id || ''}
        editingBill={editingBill}
        onSaved={(saved) => {
          setSuccessMsg(`Vendor Bill ${saved?.billNumber || ''} saved successfully.`);
          loadBillsAndSummary();
        }}
      />

      <VendorBillDisplayModal
        isOpen={Boolean(viewingBill)}
        onClose={() => setViewingBill(null)}
        bill={viewingBill}
        onPostDraft={handlePostDraft}
        onCancelBill={handleCancelBill}
        canPost={canPost}
        canCancel={canCancel}
      />
      <AdvanceTdsCalculatorModal
        isOpen={isAdvanceTdsOpen}
        onClose={() => setIsAdvanceTdsOpen(false)}
        companyId={companyId}
        branchId={activeBranchContext?._id || null}
        onTransactionSuccess={() => loadBillsAndSummary()}
        onAdvanceLinked={() => loadBillsAndSummary()}
      />
    </div>
  );
}
