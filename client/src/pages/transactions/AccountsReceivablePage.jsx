import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listBranches } from '../../api/branches.js';
import { receivableInvoicesApi } from '../../api/receivableInvoices.js';
import { outstandingApi } from '../../api/outstanding.js';
import { formatINR } from '../../utils/currency.js';
import ReceivableInvoiceModal from './ReceivableInvoiceModal.jsx';
import ReceivableInvoiceDisplayModal from './ReceivableInvoiceDisplayModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  ArrowDownLeft,
  Plus,
  Search,
  RefreshCw,
  Calendar,
  IndianRupee,
  TrendingDown,
  Clock,
  CheckCircle2,
  AlertCircle,
  Download,
  Receipt,
  Landmark,
  FileMinus2,
  Eye,
  Edit2,
  Trash2,
  Send,
  BookOpen,
  FileText,
} from 'lucide-react';

const isObjectIdString = (v) => Boolean(v && /^[a-fA-F0-9]{24}$/.test(String(v)));

export default function AccountsReceivablePage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch: activeBranchContext, canAccessAllBranches = true, authorizedBranches = [] } = useBranch() || {};
  const { hasPermission, isSuperAdmin } = useAuth();

  const canCreate = isSuperAdmin || hasPermission('vouchers.create') || hasPermission('transactions.create');
  const canUpdate = isSuperAdmin || hasPermission('vouchers.update') || hasPermission('vouchers.create');
  const canDelete = isSuperAdmin || hasPermission('vouchers.delete');

  const [activeTab, setActiveTab] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedBranch, setSelectedBranch] = useState(() =>
    !canAccessAllBranches && activeBranchContext?._id ? activeBranchContext._id : 'ALL'
  );
  const [selectedFinancialYear, setSelectedFinancialYear] = useState('ALL');
  const [availableFinancialYears, setAvailableFinancialYears] = useState([]);
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [dateRange, setDateRange] = useState({ start: '', end: '' });
  const [branches, setBranches] = useState([]);

  // Data States
  const [invoices, setInvoices] = useState([]);
  const [tabCounts, setTabCounts] = useState({ ALL: 0, PENDING: 0, OVERDUE: 0, SETTLED: 0, DRAFT: 0 });
  const [arSummary, setArSummary] = useState({
    totalReceivables: 0,
    notDueAmount: 0,
    overdueAmount: 0,
    collectionsMtd: 0,
  });
  const [ageingData, setAgeingData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useSyncNotification(error, 'error', 'Accounts Receivable Error');
  useSyncNotification(successMsg, 'success');

  // Modal States
  const [formOpen, setFormOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState(null);
  const [viewingInvoice, setViewingInvoice] = useState(null);
  const [viewingInitialTab, setViewingInitialTab] = useState('overview');
  const [downloadingId, setDownloadingId] = useState('');

  const companyId = selectedCompany?._id;

  const loadBranches = useCallback(async () => {
    if (!companyId) return;
    try {
      const res = await listBranches(companyId);
      const branchList = Array.isArray(res) ? res : res?.branches || res?.data || [];
      setBranches(branchList.length > 0 ? branchList : authorizedBranches);
    } catch {
      if (authorizedBranches?.length > 0) setBranches(authorizedBranches);
    }
  }, [companyId, authorizedBranches]);

  useEffect(() => {
    if (!canAccessAllBranches && activeBranchContext?._id && !isObjectIdString(selectedBranch)) {
      setSelectedBranch(activeBranchContext._id);
    }
  }, [canAccessAllBranches, activeBranchContext?._id, selectedBranch]);

  const loadInvoicesAndSummary = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError('');
    try {
      const validBranchId = isObjectIdString(selectedBranch) ? selectedBranch : '';
      const res = await receivableInvoicesApi.list(companyId, {
        search: searchTerm.trim(),
        ...(validBranchId ? { branch: validBranchId } : {}),
        ...(selectedFinancialYear !== 'ALL' ? { financialYear: selectedFinancialYear } : {}),
        status: selectedStatus,
        tab: activeTab === 'AGING' ? 'ALL' : activeTab,
        fromDate: dateRange.start,
        toDate: dateRange.end,
        limit: 100,
      });

      const data = res?.data || res;
      setInvoices(data?.invoices || []);
      if (data?.tabCounts) setTabCounts(data.tabCounts);
      if (data?.summary) setArSummary(data.summary);
      if (Array.isArray(data?.availableFinancialYears)) {
        setAvailableFinancialYears(data.availableFinancialYears);
      }

      if (activeTab === 'AGING') {
        const ageRes = await outstandingApi.getAgeingAnalysis(companyId, {
          type: 'receivable',
          ...(validBranchId ? { branch: validBranchId } : {}),
        });
        setAgeingData(ageRes?.data || ageRes || null);
      }
    } catch (err) {
      setError(err?.message || 'Failed to load Accounts Receivable data.');
    } finally {
      setLoading(false);
    }
  }, [companyId, searchTerm, selectedBranch, selectedFinancialYear, selectedStatus, activeTab, dateRange]);

  useEffect(() => {
    loadBranches();
  }, [loadBranches]);

  useEffect(() => {
    loadInvoicesAndSummary();
  }, [loadInvoicesAndSummary]);

  useEffect(() => {
    if (!successMsg) return;
    const t = setTimeout(() => setSuccessMsg(''), 4000);
    return () => clearTimeout(t);
  }, [successMsg]);

  const handleOpenView = async (inv, initialTab = 'overview') => {
    setViewingInitialTab(initialTab);
    try {
      const res = await receivableInvoicesApi.get(companyId, inv._id);
      setViewingInvoice(res?.data?.invoice || res?.invoice || inv);
    } catch {
      setViewingInvoice(inv);
    }
  };

  const handleViewPdf = async (inv) => {
    try {
      setDownloadingId(inv._id);
      setError('');
      await receivableInvoicesApi.previewPdf(companyId, inv._id);
    } catch (err) {
      setError(err?.message || `Failed to view PDF for ${inv.invoiceNumber}.`);
    } finally {
      setDownloadingId('');
    }
  };

  const handleDownloadPdf = async (inv) => {
    try {
      setDownloadingId(inv._id);
      setError('');
      await receivableInvoicesApi.downloadPdf(companyId, inv._id, inv.invoiceNumber);
    } catch (err) {
      setError(err?.message || `Failed to download PDF for ${inv.invoiceNumber}.`);
    } finally {
      setDownloadingId('');
    }
  };

  const handlePostDraft = async (inv) => {
    await receivableInvoicesApi.post(companyId, inv._id);
    setSuccessMsg(`Invoice ${inv.invoiceNumber} posted to Customer Ledger & Sales.`);
    await loadInvoicesAndSummary();
  };

  const handleCancelInvoice = async (inv, reason) => {
    await receivableInvoicesApi.cancel(companyId, inv._id, reason);
    setSuccessMsg(`Invoice ${inv.invoiceNumber} and linked voucher cancelled.`);
    await loadInvoicesAndSummary();
  };

  const handleDeleteDraft = async (inv) => {
    if (!window.confirm(`Delete draft invoice ${inv.invoiceNumber}?`)) return;
    try {
      await receivableInvoicesApi.delete(companyId, inv._id);
      setSuccessMsg(`Draft invoice ${inv.invoiceNumber} deleted.`);
      await loadInvoicesAndSummary();
    } catch (err) {
      setError(err?.message || 'Failed to delete draft invoice.');
    }
  };

  const handleExportCsv = () => {
    if (!invoices.length) return;
    const headers = ['Invoice Number', 'Date', 'Due Date', 'Customer', 'GSTIN', 'Taxable', 'GST', 'Total', 'Settled', 'Balance Due', 'Status'];
    const rows = invoices.map((inv) => [
      inv.invoiceNumber,
      new Date(inv.invoiceDate).toISOString().slice(0, 10),
      new Date(inv.dueDate).toISOString().slice(0, 10),
      `"${(inv.customerName || '').replace(/"/g, '""')}"`,
      inv.customerGstin || '',
      inv.taxableTotal || 0,
      inv.gstTotal || 0,
      inv.totalAmount || 0,
      inv.settledAmount || 0,
      inv.balanceDue || 0,
      inv.paymentStatus || inv.status,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receivable_invoices_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const metrics = useMemo(
    () => [
      {
        title: 'Total Receivables',
        value: formatINR(arSummary.totalReceivables),
        subtitle: 'Outstanding customer dues',
        icon: IndianRupee,
        color: '#2563eb',
        bg: '#eff6ff',
        borderColor: '#bfdbfe',
      },
      {
        title: 'Current / Not Due',
        value: formatINR(arSummary.notDueAmount),
        subtitle: 'Within agreed credit period',
        icon: Clock,
        color: '#059669',
        bg: '#ecfdf5',
        borderColor: '#a7f3d0',
      },
      {
        title: 'Overdue Receivables',
        value: formatINR(arSummary.overdueAmount),
        subtitle: 'Past payment due dates',
        icon: TrendingDown,
        color: '#dc2626',
        bg: '#fef2f2',
        borderColor: '#fecaca',
      },
      {
        title: 'Collections (MTD)',
        value: formatINR(arSummary.collectionsMtd),
        subtitle: 'Received in current month',
        icon: CheckCircle2,
        color: '#7c3aed',
        bg: '#f5f3ff',
        borderColor: '#ddd6fe',
      },
    ],
    [arSummary]
  );

  const tabs = [
    { id: 'ALL', label: 'All Invoices & Dues', count: tabCounts.ALL || 0 },
    { id: 'PENDING', label: 'Pending Payment', count: tabCounts.PENDING || 0 },
    { id: 'OVERDUE', label: 'Overdue Dues', count: tabCounts.OVERDUE || 0 },
    { id: 'SETTLED', label: 'Settled & Paid', count: tabCounts.SETTLED || 0 },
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
              background: 'linear-gradient(135deg, #2563eb 0%, #1e40af 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fff',
              boxShadow: '0 4px 6px -1px rgba(37, 99, 235, 0.2)',
            }}
          >
            <ArrowDownLeft size={22} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.01em' }}>
              Accounts Receivable
            </h1>
            <p style={{ margin: '0.15rem 0 0', fontSize: '0.85rem', color: '#64748b' }}>
              Centralized customer invoicing, receivables tracking, aging analysis and collection management
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadInvoicesAndSummary}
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
            onClick={() => navigate('/transaction/accounts-receivable/cash-receipt')}
          >
            <Receipt size={15} />
            <span>Cash Receipt</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#1d4ed8', borderColor: '#1d4ed8' }}
            onClick={() => navigate('/transaction/accounts-receivable/bank-receipt')}
          >
            <Landmark size={15} />
            <span>Bank Receipt</span>
          </button>

          <button
            type="button"
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#7c3aed', borderColor: '#7c3aed' }}
            onClick={() => navigate('/transaction/accounts-receivable/credit-note')}
          >
            <FileMinus2 size={15} />
            <span>Credit Note</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.55rem 1rem', fontSize: '0.85rem', fontWeight: 600, background: '#2563eb' }}
              onClick={() => {
                setEditingInvoice(null);
                setFormOpen(true);
              }}
            >
              <Plus size={15} />
              <span>New Receivable Invoice</span>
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
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
        {metrics.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={idx}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '10px',
                padding: '1.1rem 1.25rem',
                border: `1px solid ${card.borderColor}`,
                boxShadow: '0 1px 3px rgba(0, 0, 0, 0.05)',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.4rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.82rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  {card.title}
                </span>
                <div style={{ width: '30px', height: '30px', borderRadius: '6px', backgroundColor: card.bg, display: 'flex', alignItems: 'center', justifyContent: 'center', color: card.color }}>
                  <Icon size={16} />
                </div>
              </div>
              <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', letterSpacing: '-0.02em' }}>{card.value}</div>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>{card.subtitle}</span>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.35rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.35rem', flexWrap: 'wrap' }}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                padding: '0.5rem 0.9rem',
                fontSize: '0.83rem',
                fontWeight: isActive ? 600 : 500,
                color: isActive ? '#2563eb' : '#64748b',
                background: isActive ? '#eff6ff' : 'transparent',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              <span>{tab.label}</span>
              {tab.count !== null && (
                <span style={{ fontSize: '0.72rem', padding: '0.1rem 0.4rem', borderRadius: '999px', background: isActive ? '#bfdbfe' : '#f1f5f9', color: isActive ? '#1e40af' : '#64748b', fontWeight: 600 }}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {activeTab !== 'AGING' ? (
        <>
          {/* Filter Toolbar */}
          <div className="ar-filter-bar">
            <div className="ar-filter-search">
              <Search size={15} style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              <input
                type="text"
                className="form-input"
                placeholder="Search customer, invoice #, gst..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ paddingLeft: '2.25rem', height: '36px', fontSize: '0.83rem' }}
              />
            </div>

            {branches.length > 0 && (
              <select
                className="form-select ar-filter-select"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                style={{ width: '155px' }}
                aria-label="Filter by Branch"
              >
                {canAccessAllBranches && <option value="ALL">All Branches</option>}
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            )}

            <select
              className="form-select ar-filter-select"
              value={selectedFinancialYear}
              onChange={(e) => setSelectedFinancialYear(e.target.value)}
              style={{ width: '112px' }}
              aria-label="Filter by Financial Year"
            >
              <option value="ALL">All FYs</option>
              {availableFinancialYears.map((fy) => (
                <option key={fy} value={fy}>
                  FY {fy}
                </option>
              ))}
            </select>

            <select
              className="form-select ar-filter-select"
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              style={{ width: '136px' }}
              aria-label="Filter by Status"
            >
              <option value="ALL">All Statuses</option>
              <option value="PENDING">Pending Payment</option>
              <option value="PARTIAL">Partially Paid</option>
              <option value="OVERDUE">Overdue</option>
              <option value="PAID">Settled</option>
              <option value="DRAFT">Draft</option>
              <option value="CANCELLED">Cancelled</option>
            </select>

            <div className="ar-filter-dates">
              <Calendar size={14} />
              <input
                type="date"
                className="form-input ar-filter-date-input"
                value={dateRange.start}
                onChange={(e) => setDateRange((p) => ({ ...p, start: e.target.value }))}
                aria-label="From Date"
              />
              <span>to</span>
              <input
                type="date"
                className="form-input ar-filter-date-input"
                value={dateRange.end}
                onChange={(e) => setDateRange((p) => ({ ...p, end: e.target.value }))}
                aria-label="To Date"
              />
            </div>
          </div>

          {/* Invoices Table */}
          <div className="ar-table-card">
            <div className="ar-table-scroll">
              <table className="erp-table ar-invoices-table">
                <colgroup>
                  <col style={{ width: '205px' }} />
                  <col />
                  <col style={{ width: '135px' }} />
                  <col style={{ width: '162px' }} />
                  <col style={{ width: '162px' }} />
                  <col style={{ width: '124px' }} />
                  <col style={{ width: '208px' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Invoice # &amp; Date</th>
                    <th>Customer / Debtor Ledger</th>
                    <th>Branch</th>
                    <th style={{ textAlign: 'right' }}>Total Amount</th>
                    <th style={{ textAlign: 'right' }}>Balance Due</th>
                    <th style={{ textAlign: 'center' }}>Status</th>
                    <th style={{ textAlign: 'center' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                        Loading receivable invoices...
                      </td>
                    </tr>
                  ) : invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.65rem' }}>
                          <Receipt size={32} color="#94a3b8" />
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>No Receivable Invoices Found</div>
                          <div style={{ fontSize: '0.83rem', color: '#64748b' }}>
                            Click &ldquo;New Receivable Invoice&rdquo; to create and post a customer invoice.
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => {
                      const badge = getBadgeStyle(inv.paymentStatus || inv.status);
                      const invoiceDateText = new Date(inv.invoiceDate).toLocaleDateString('en-IN');
                      const dueDateText = new Date(inv.dueDate).toLocaleDateString('en-IN');
                      const dateLineText = `${invoiceDateText} • Due ${dueDateText}`;
                      const customerName = inv.customerName || inv.customerLedger?.name || '';
                      const customerMeta = `${inv.customerGstin || 'Unregistered'} • ${inv.billingType}`;
                      const branchName = inv.branch?.name || 'Head Office';
                      const branchTooltip = inv.branch?.name
                        ? inv.branch.code
                          ? `${inv.branch.name} (${inv.branch.code})`
                          : inv.branch.name
                        : 'Head Office';

                      return (
                        <tr key={inv._id}>
                          <td>
                            <div className="ar-invoice-number" title={inv.invoiceNumber}>
                              {inv.invoiceNumber}
                            </div>
                            <div className="ar-invoice-dates" title={dateLineText}>
                              {dateLineText}
                            </div>
                          </td>
                          <td>
                            <div className="ar-customer-name" title={customerName}>
                              {customerName}
                            </div>
                            <div className="ar-customer-meta" title={customerMeta}>
                              {customerMeta}
                            </div>
                          </td>
                          <td>
                            <span className="ar-branch-text" title={branchTooltip}>
                              {branchName}
                            </span>
                          </td>
                          <td className="ar-amount-cell" title={formatINR(inv.totalAmount)}>
                            {formatINR(inv.totalAmount)}
                          </td>
                          <td
                            className="ar-amount-cell"
                            style={{ color: inv.balanceDue > 0 ? '#dc2626' : '#059669' }}
                            title={formatINR(inv.balanceDue)}
                          >
                            {formatINR(inv.balanceDue)}
                          </td>
                          <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <span
                              className="ar-status-badge"
                              style={{ backgroundColor: badge.bg, color: badge.color }}
                            >
                              {inv.paymentStatus === 'Pending'
                                ? 'Posted'
                                : inv.paymentStatus === 'Partial'
                                ? 'Partially Paid'
                                : inv.paymentStatus || inv.status}
                            </span>
                          </td>
                          <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <div className="ar-actions-group">
                              <button type="button" className="btn btn-secondary ar-action-btn" title="View Details" aria-label={`View details for ${inv.invoiceNumber}`} onClick={() => handleOpenView(inv, 'overview')}>
                                <Eye size={14} />
                              </button>
                              {inv.status === 'posted' && (
                                <button type="button" className="btn btn-secondary ar-action-btn" style={{ color: '#1d4ed8' }} title="View Accounting Impact" aria-label={`View accounting impact for ${inv.invoiceNumber}`} onClick={() => handleOpenView(inv, 'accounting')}>
                                  <BookOpen size={14} />
                                </button>
                              )}
                              <button type="button" className="btn btn-secondary ar-action-btn" disabled={downloadingId === inv._id} title="View PDF" aria-label={`View PDF for ${inv.invoiceNumber}`} onClick={() => handleViewPdf(inv)}>
                                <FileText size={14} />
                              </button>
                              <button type="button" className="btn btn-secondary ar-action-btn" disabled={downloadingId === inv._id} title="Download PDF" aria-label={`Download PDF for ${inv.invoiceNumber}`} onClick={() => handleDownloadPdf(inv)}>
                                <Download size={14} />
                              </button>
                              {inv.status === 'draft' && canUpdate && (
                                <>
                                  <button
                                    type="button"
                                    className="btn btn-secondary ar-action-btn"
                                    title="Edit Draft"
                                    onClick={() => {
                                      setEditingInvoice(inv);
                                      setFormOpen(true);
                                    }}
                                  >
                                    <Edit2 size={14} />
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary ar-action-btn"
                                    style={{ color: '#059669' }}
                                    title="Post Draft"
                                    onClick={() => handlePostDraft(inv)}
                                  >
                                    <Send size={14} />
                                  </button>
                                </>
                              )}
                              {inv.status === 'draft' && canDelete && (
                                <button
                                  type="button"
                                  className="btn btn-secondary ar-action-btn"
                                  style={{ color: '#dc2626' }}
                                  title="Delete Draft"
                                  onClick={() => handleDeleteDraft(inv)}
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
          </div>
        </>
      ) : (
        /* Aging Analysis Matrix */
        <div style={{ backgroundColor: '#ffffff', borderRadius: '10px', border: '1px solid #e2e8f0', overflowX: 'auto' }}>
          <table className="erp-table">
            <thead>
              <tr>
                <th>Customer / Debtor</th>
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
                    No outstanding receivables for aging analysis.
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
                      <td style={{ textAlign: 'right', fontFamily: 'monospace', color: '#2563eb' }}>{formatINR(ageingData.columnTotals.totalOutstanding)}</td>
                    </tr>
                  )}
                </>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      <ReceivableInvoiceModal
        isOpen={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditingInvoice(null);
        }}
        companyId={companyId}
        selectedCompany={selectedCompany}
        selectedBranchId={activeBranchContext?._id || ''}
        editingInvoice={editingInvoice}
        onSaved={(saved) => {
          setSuccessMsg(`Receivable Invoice ${saved?.invoiceNumber || ''} saved successfully.`);
          loadInvoicesAndSummary();
        }}
        onViewPostedInvoice={(saved) => handleOpenView(saved, 'overview')}
      />

      <ReceivableInvoiceDisplayModal
        isOpen={Boolean(viewingInvoice)}
        onClose={() => setViewingInvoice(null)}
        invoice={viewingInvoice}
        initialTab={viewingInitialTab}
        companyId={companyId}
        selectedCompany={selectedCompany}
        onPostDraft={handlePostDraft}
        onCancelInvoice={handleCancelInvoice}
        onRecordReceipt={() => navigate('/transaction/accounts-receivable/cash-receipt')}
        canPost={canUpdate}
        canCancel={canDelete}
      />
    </div>
  );
}
