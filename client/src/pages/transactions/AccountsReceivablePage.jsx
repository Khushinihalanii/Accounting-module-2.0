import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { billAllocationLabel } from '../../utils/billAllocation.js';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { listBranches } from '../../api/branches.js';
import { receivableInvoicesApi } from '../../api/receivableInvoices.js';
import { outstandingApi } from '../../api/outstanding.js';
import { formatINR } from '../../utils/currency.js';
import { buildCsvText, downloadCsvBlob } from '../../utils/urlSanitizer.js';
import ReceivableInvoiceModal from './ReceivableInvoiceModal.jsx';
import ReceivableInvoiceDisplayModal from './ReceivableInvoiceDisplayModal.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  ArrowDownLeft,
  Plus,
  Search,
  RefreshCw,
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
  ChevronLeft,
  ChevronRight,
  RotateCcw,
} from 'lucide-react';

const isObjectIdString = (v) => Boolean(v && /^[a-fA-F0-9]{24}$/.test(String(v)));
const PAGE_LIMIT = 25;

export default function AccountsReceivablePage() {
  const navigate = useNavigate();
  const { selectedCompany } = useCompany();
  const { selectedBranch: activeBranchContext, canAccessAllBranches = true, authorizedBranches = [] } = useBranch() || {};
  const { hasPermission, isSuperAdmin } = useAuth();

  const canCreate = isSuperAdmin || hasPermission('vouchers.create') || hasPermission('transactions.create');
  const canUpdate = isSuperAdmin || hasPermission('vouchers.update') || hasPermission('vouchers.create');
  const canDelete = isSuperAdmin || hasPermission('vouchers.delete');
  const canPost = isSuperAdmin || hasPermission('vouchers.post');
  const canCancel = isSuperAdmin || hasPermission('vouchers.cancel') || hasPermission('vouchers.reverse');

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
  const [page, setPage] = useState(1);

  // Data States
  const [invoices, setInvoices] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: PAGE_LIMIT, totalPages: 1 });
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
        page,
        limit: PAGE_LIMIT,
      });

      const data = res?.data || res;
      setInvoices(data?.invoices || []);
      if (data?.pagination) {
        setPagination(data.pagination);
      } else {
        const count = (data?.invoices || []).length;
        setPagination({ total: count, page: 1, limit: PAGE_LIMIT, totalPages: 1 });
      }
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
  }, [companyId, searchTerm, selectedBranch, selectedFinancialYear, selectedStatus, activeTab, dateRange, page]);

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

  const handleFilterChange = (updater) => {
    setPage(1);
    updater();
  };

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
    (canAccessAllBranches && selectedBranch !== 'ALL') ||
    selectedFinancialYear !== 'ALL' ||
    selectedStatus !== 'ALL' ||
    dateRange.start ||
    dateRange.end
  );

  const handleResetFilters = () => {
    setSearchTerm('');
    if (canAccessAllBranches) {
      setSelectedBranch('ALL');
    } else if (activeBranchContext?._id) {
      setSelectedBranch(activeBranchContext._id);
    }
    setSelectedFinancialYear('ALL');
    setSelectedStatus('ALL');
    setDateRange({ start: '', end: '' });
    setPage(1);
  };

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
      inv.customerName || '',
      inv.customerGstin || '',
      inv.taxableTotal || 0,
      inv.gstTotal || 0,
      inv.totalAmount || 0,
      inv.settledAmount || 0,
      inv.balanceDue || 0,
      inv.paymentStatus || inv.status,
    ]);
    downloadCsvBlob(`receivable_invoices_${new Date().toISOString().slice(0, 10)}.csv`, buildCsvText(headers, rows));
  };

  const metrics = useMemo(
    () => [
      {
        title: 'Total Receivables',
        value: formatINR(arSummary.totalReceivables),
        subtitle: 'Outstanding customer dues',
        icon: IndianRupee,
        accent: '#2563eb',
        iconBg: '#eff6ff',
      },
      {
        title: 'Current / Not Due',
        value: formatINR(arSummary.notDueAmount),
        subtitle: 'Within agreed credit period',
        icon: Clock,
        accent: '#059669',
        iconBg: '#ecfdf5',
      },
      {
        title: 'Overdue Receivables',
        value: formatINR(arSummary.overdueAmount),
        subtitle: 'Past payment due dates',
        icon: TrendingDown,
        accent: '#dc2626',
        iconBg: '#fef2f2',
      },
      {
        title: 'Collections (MTD)',
        value: formatINR(arSummary.collectionsMtd),
        subtitle: 'Received in current month',
        icon: CheckCircle2,
        accent: '#4f46e5',
        iconBg: '#eef2ff',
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

  const getStatusBadgeInfo = (inv) => {
    const raw = inv.paymentStatus || inv.status;
    switch (raw) {
      case 'Paid':
        return { label: 'Paid', className: 'is-paid' };
      case 'Overdue':
        return { label: 'Overdue', className: 'is-overdue' };
      case 'Partial':
        return { label: 'Partially Paid', className: 'is-partial' };
      case 'Draft':
      case 'draft':
        return { label: 'Draft', className: 'is-draft' };
      case 'Cancelled':
      case 'cancelled':
        return { label: 'Cancelled', className: 'is-cancelled' };
      case 'Pending':
        return { label: 'Posted', className: 'is-posted' };
      default:
        return { label: raw || 'Posted', className: 'is-posted' };
    }
  };

  const totalCount = pagination.total || invoices.length;
  const currentPage = pagination.page || page;
  const totalPages = pagination.totalPages || 1;
  const startRow = totalCount === 0 ? 0 : (currentPage - 1) * PAGE_LIMIT + 1;
  const endRow = Math.min(totalCount, currentPage * PAGE_LIMIT);

  return (
    <div className="ar-page">
      {/* Page Header */}
      <div className="ar-header">
        <div className="ar-header-brand">
          <div className="ar-header-icon" aria-hidden="true">
            <ArrowDownLeft size={21} />
          </div>
          <div>
            <h1 className="ar-header-title">Accounts Receivable</h1>
            <p className="ar-header-subtitle">
              Customer invoicing, receivables tracking, aging analysis, and collection management
            </p>
          </div>
        </div>

        <div className="ar-header-actions">
          <button
            type="button"
            className="ar-action-btn ar-action-btn--neutral"
            onClick={loadInvoicesAndSummary}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} aria-hidden="true" />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            className="ar-action-btn ar-action-btn--neutral"
            onClick={handleExportCsv}
            disabled={!invoices.length}
          >
            <Download size={14} aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            className="ar-action-btn ar-action-btn--emerald"
            onClick={() => navigate('/transaction/accounts-receivable/cash-receipt')}
          >
            <Receipt size={14} aria-hidden="true" />
            <span>Cash Receipt</span>
          </button>

          <button
            type="button"
            className="ar-action-btn ar-action-btn--indigo"
            onClick={() => navigate('/transaction/accounts-receivable/bank-receipt')}
          >
            <Landmark size={14} aria-hidden="true" />
            <span>Bank Receipt</span>
          </button>

          <button
            type="button"
            className="ar-action-btn ar-action-btn--violet"
            onClick={() => navigate('/transaction/accounts-receivable/credit-note')}
          >
            <FileMinus2 size={14} aria-hidden="true" />
            <span>Credit Note</span>
          </button>

          {canCreate && (
            <button
              type="button"
              className="ar-action-btn ar-action-btn--primary"
              onClick={() => {
                setEditingInvoice(null);
                setFormOpen(true);
              }}
            >
              <Plus size={15} aria-hidden="true" />
              <span>New Receivable Invoice</span>
            </button>
          )}
        </div>
      </div>

      {/* Status Alerts */}
      {successMsg && (
        <div className="ar-alert ar-alert--success" role="status">
          <div className="ar-alert-main">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        </div>
      )}

      {error && (
        <div className="ar-alert ar-alert--error" role="alert">
          <div className="ar-alert-main">
            <AlertCircle size={16} aria-hidden="true" />
            <span>{error}</span>
          </div>
        </div>
      )}

      {/* KPI Metrics Cards */}
      <section aria-label="Accounts Receivable Summary Metrics" className="ar-kpi-grid">
        {metrics.map((card) => {
          const Icon = card.icon;
          return (
            <article
              key={card.title}
              className="ar-kpi-card"
              style={{
                '--kpi-accent': card.accent,
                '--kpi-icon-bg': card.iconBg,
              }}
            >
              <div className="ar-kpi-top">
                <span className="ar-kpi-title">{card.title}</span>
                <div className="ar-kpi-icon" aria-hidden="true">
                  <Icon size={16} />
                </div>
              </div>
              <div className="ar-kpi-value">{card.value}</div>
              <div className="ar-kpi-footer">
                <span className="ar-kpi-dot" aria-hidden="true" />
                <span>{card.subtitle}</span>
              </div>
            </article>
          );
        })}
      </section>

      {/* Navigation Tabs */}
      <div className="ar-tabs-wrap">
        <div className="ar-tabs-list" role="tablist" aria-label="Receivables View Tabs">
          {tabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() =>
                  handleFilterChange(() => {
                    setActiveTab(tab.id);
                  })
                }
                className={`ar-tab ${isActive ? 'is-active' : ''}`}
              >
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className="ar-tab-count">{tab.count}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {activeTab !== 'AGING' ? (
        <>
          {/* Structured Filter Toolbar */}
          <search>
            <form
              className="ar-filter-card"
              onSubmit={(e) => {
                e.preventDefault();
                loadInvoicesAndSummary();
              }}
              aria-label="Filter receivable invoices"
            >
              <div className="ar-filter-grid">
                <div className="ar-filter-field">
                  <label className="ar-filter-label" htmlFor="ar-filter-search">
                    Customer / Invoice # / GSTIN
                  </label>
                  <div className="ar-search-wrap">
                    <Search size={15} className="ar-search-icon" aria-hidden="true" />
                    <input
                      id="ar-filter-search"
                      type="search"
                      className="ar-filter-input ar-filter-input--search"
                      placeholder="Search customer, invoice #, GSTIN..."
                      value={searchTerm}
                      onChange={(e) => handleFilterChange(() => setSearchTerm(e.target.value))}
                    />
                  </div>
                </div>

                <div className="ar-filter-field">
                  <label className="ar-filter-label" htmlFor="ar-filter-branch">
                    Branch
                  </label>
                  <select
                    id="ar-filter-branch"
                    className="ar-filter-select"
                    value={selectedBranch}
                    onChange={(e) => handleFilterChange(() => setSelectedBranch(e.target.value))}
                    disabled={!canAccessAllBranches && branches.length <= 1}
                  >
                    {canAccessAllBranches && <option value="ALL">All Branches</option>}
                    {branches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name} ({b.code || 'BR'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="ar-filter-field">
                  <label className="ar-filter-label" htmlFor="ar-filter-fy">
                    Financial Year
                  </label>
                  <select
                    id="ar-filter-fy"
                    className="ar-filter-select"
                    value={selectedFinancialYear}
                    onChange={(e) => handleFilterChange(() => setSelectedFinancialYear(e.target.value))}
                  >
                    <option value="ALL">All FYs</option>
                    {availableFinancialYears.map((fy) => (
                      <option key={fy} value={fy}>
                        FY {fy}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="ar-filter-field">
                  <label className="ar-filter-label" htmlFor="ar-filter-status">
                    Payment Status
                  </label>
                  <select
                    id="ar-filter-status"
                    className="ar-filter-select"
                    value={selectedStatus}
                    onChange={(e) => handleFilterChange(() => setSelectedStatus(e.target.value))}
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="PENDING">Pending Payment</option>
                    <option value="PARTIAL">Partially Paid</option>
                    <option value="OVERDUE">Overdue</option>
                    <option value="PAID">Settled</option>
                    <option value="DRAFT">Draft</option>
                    <option value="CANCELLED">Cancelled</option>
                  </select>
                </div>

                <div className="ar-filter-field">
                  <label className="ar-filter-label" htmlFor="ar-filter-from">
                    From Date
                  </label>
                  <input
                    id="ar-filter-from"
                    type="date"
                    className="ar-filter-input"
                    value={dateRange.start}
                    onChange={(e) =>
                      handleFilterChange(() =>
                        setDateRange((p) => ({ ...p, start: e.target.value }))
                      )
                    }
                  />
                </div>

                <div className="ar-filter-field">
                  <label className="ar-filter-label" htmlFor="ar-filter-to">
                    To Date
                  </label>
                  <input
                    id="ar-filter-to"
                    type="date"
                    className="ar-filter-input"
                    value={dateRange.end}
                    onChange={(e) =>
                      handleFilterChange(() =>
                        setDateRange((p) => ({ ...p, end: e.target.value }))
                      )
                    }
                  />
                </div>

                <div className="ar-filter-field">
                  {hasActiveFilters && (
                    <button
                      type="button"
                      className="ar-filter-reset-btn"
                      onClick={handleResetFilters}
                      title="Clear active filters"
                    >
                      <RotateCcw size={13} style={{ marginRight: '0.3rem', verticalAlign: '-2px' }} aria-hidden="true" />
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </form>
          </search>

          {/* Invoices Table */}
          <div className="ar-table-card">
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="ar-invoices-caption"
              className="ar-table-scroll"
            >
              <table className="erp-table ar-table">
                <caption id="ar-invoices-caption" className="visually-hidden">
                  Receivable Invoices and Customer Dues
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Invoice # &amp; Date</th>
                    <th scope="col">Customer / Debtor Ledger</th>
                    <th scope="col">Branch</th>
                    <th scope="col" className="col-amount">Total Amount</th>
                    <th scope="col" className="col-amount">Balance Due</th>
                    <th scope="col" className="col-status">Payment Status</th>
                    <th scope="col" className="col-actions">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {loading && invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '2.75rem', color: '#64748b' }}>
                        Loading receivable invoices...
                      </td>
                    </tr>
                  ) : invoices.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem' }}>
                          <Receipt size={32} color="#94a3b8" aria-hidden="true" />
                          <div style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.95rem' }}>
                            No Receivable Invoices Found
                          </div>
                          <div style={{ fontSize: '0.83rem', color: '#64748b' }}>
                            {hasActiveFilters
                              ? 'Try adjusting or clearing your search and filter criteria.'
                              : 'Click "New Receivable Invoice" to create and post a customer invoice.'}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => {
                      const badge = getStatusBadgeInfo(inv);
                      const balance = Number(inv.balanceDue || 0);
                      return (
                        <tr key={inv._id}>
                          <td>
                            <div className="ar-inv-number">{inv.invoiceNumber}</div>
                            <div className="ar-inv-meta">
                              {new Date(inv.invoiceDate).toLocaleDateString('en-IN')} • Due{' '}
                              {new Date(inv.dueDate).toLocaleDateString('en-IN')}
                            </div>
                          </td>
                          <td>
                            <div className="ar-customer-name">
                              {inv.customerName || inv.customerLedger?.name || 'Standard Customer'}
                            </div>
                            <div className="ar-customer-meta">
                              {inv.customerGstin || 'Unregistered'} • {billAllocationLabel(inv.billingType) || 'Against Bill'}
                            </div>
                          </td>
                          <td>
                            <div className="ar-branch-cell">{inv.branch?.name || 'Head Office'}</div>
                          </td>
                          <td className="col-amount">
                            <span className="ar-money">{formatINR(inv.totalAmount)}</span>
                          </td>
                          <td className="col-amount">
                            <span className={`ar-money ${balance > 0 ? 'ar-money--due' : 'ar-money--settled'}`}>
                              {formatINR(inv.balanceDue)}
                            </span>
                          </td>
                          <td className="col-status">
                            <span className={`ar-status-badge ${badge.className}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="col-actions">
                            <div className="ar-actions-group">
                              <button
                                type="button"
                                className="ar-icon-btn"
                                title="View Details"
                                aria-label={`View details for ${inv.invoiceNumber}`}
                                onClick={() => handleOpenView(inv, 'overview')}
                              >
                                <Eye size={14} aria-hidden="true" />
                              </button>
                              {inv.status === 'posted' && (
                                <button
                                  type="button"
                                  className="ar-icon-btn ar-icon-btn--indigo"
                                  title="View Accounting Impact"
                                  aria-label={`View accounting impact for ${inv.invoiceNumber}`}
                                  onClick={() => handleOpenView(inv, 'accounting')}
                                >
                                  <BookOpen size={14} aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                className="ar-icon-btn"
                                disabled={downloadingId === inv._id}
                                title="View PDF"
                                aria-label={`View PDF for ${inv.invoiceNumber}`}
                                onClick={() => handleViewPdf(inv)}
                              >
                                <FileText size={14} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="ar-icon-btn"
                                disabled={downloadingId === inv._id}
                                title="Download PDF"
                                aria-label={`Download PDF for ${inv.invoiceNumber}`}
                                onClick={() => handleDownloadPdf(inv)}
                              >
                                <Download size={14} aria-hidden="true" />
                              </button>
                              {inv.status === 'draft' && canUpdate && (
                                <>
                                  <button
                                    type="button"
                                    className="ar-icon-btn"
                                    title="Edit Draft"
                                    aria-label={`Edit draft ${inv.invoiceNumber}`}
                                    onClick={() => {
                                      setEditingInvoice(inv);
                                      setFormOpen(true);
                                    }}
                                  >
                                    <Edit2 size={14} aria-hidden="true" />
                                  </button>
                                </>
                              )}
                              {inv.status === 'draft' && canPost && (
                                <button
                                  type="button"
                                  className="ar-icon-btn ar-icon-btn--emerald"
                                  title="Post Draft"
                                  aria-label={`Post draft ${inv.invoiceNumber}`}
                                  onClick={() => handlePostDraft(inv)}
                                >
                                  <Send size={14} aria-hidden="true" />
                                </button>
                              )}
                              {inv.status === 'draft' && canDelete && (
                                <button
                                  type="button"
                                  className="ar-icon-btn ar-icon-btn--danger"
                                  title="Delete Draft"
                                  aria-label={`Delete draft ${inv.invoiceNumber}`}
                                  onClick={() => handleDeleteDraft(inv)}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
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

            {totalCount > 0 && (
              <div className="ar-pagination">
                <div>
                  Showing <strong>{startRow}</strong>–<strong>{endRow}</strong> of{' '}
                  <strong>{totalCount}</strong> invoice{totalCount === 1 ? '' : 's'}
                </div>
                <div className="ar-pagination-controls">
                  <button
                    type="button"
                    className="ar-page-btn"
                    disabled={currentPage <= 1 || loading}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft size={14} aria-hidden="true" />
                    <span>Previous</span>
                  </button>
                  <span style={{ fontWeight: 600 }}>
                    Page {currentPage} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="ar-page-btn"
                    disabled={currentPage >= totalPages || loading}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    <span>Next</span>
                    <ChevronRight size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      ) : (
        /* Aging Analysis Matrix */
        <div className="ar-table-card">
          <div
            tabIndex={0}
            role="region"
            aria-labelledby="ar-aging-caption"
            className="ar-table-scroll"
          >
            <table className="erp-table ar-table">
              <caption id="ar-aging-caption" className="visually-hidden">
                Accounts Receivable Aging Analysis by Customer
              </caption>
              <thead>
                <tr>
                  <th scope="col">Customer / Debtor</th>
                  <th scope="col" className="col-amount">Not Due</th>
                  <th scope="col" className="col-amount">0–30 Days</th>
                  <th scope="col" className="col-amount">31–60 Days</th>
                  <th scope="col" className="col-amount">61–90 Days</th>
                  <th scope="col" className="col-amount">&gt;90 Days</th>
                  <th scope="col" className="col-amount">Total Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {(ageingData?.rows || []).length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: '2.75rem', color: '#64748b' }}>
                      No outstanding receivables for aging analysis.
                    </td>
                  </tr>
                ) : (
                  <>
                    {ageingData.rows.map((r) => (
                      <tr key={r.party?._id}>
                        <td>
                          <span className="ar-customer-name">{r.party?.name}</span>
                        </td>
                        <td className="num-col ar-money">{formatINR(r.notDue)}</td>
                        <td className="num-col ar-money">{formatINR(r.days0to30)}</td>
                        <td className="num-col ar-money">{formatINR(r.days31to60)}</td>
                        <td className="num-col ar-money">{formatINR(r.days61to90)}</td>
                        <td className={`num-col ar-money ${r.above90 > 0 ? 'ar-money--due' : ''}`}>
                          {formatINR(r.above90)}
                        </td>
                        <td className="num-col ar-money">{formatINR(r.totalOutstanding)}</td>
                      </tr>
                    ))}
                    {ageingData.columnTotals && (
                      <tr style={{ backgroundColor: '#f8fafc', fontWeight: 700 }}>
                        <td>Total</td>
                        <td className="num-col ar-money">{formatINR(ageingData.columnTotals.notDue)}</td>
                        <td className="num-col ar-money">{formatINR(ageingData.columnTotals.days0to30)}</td>
                        <td className="num-col ar-money">{formatINR(ageingData.columnTotals.days31to60)}</td>
                        <td className="num-col ar-money">{formatINR(ageingData.columnTotals.days61to90)}</td>
                        <td className="num-col ar-money ar-money--due">{formatINR(ageingData.columnTotals.above90)}</td>
                        <td className="num-col ar-money" style={{ color: '#2563eb' }}>
                          {formatINR(ageingData.columnTotals.totalOutstanding)}
                        </td>
                      </tr>
                    )}
                  </>
                )}
              </tbody>
            </table>
          </div>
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
        canPost={canPost}
        canCancel={canCancel}
      />
    </div>
  );
}
