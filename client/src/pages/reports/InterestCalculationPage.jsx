import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { interestApi } from '../../api/interest.js';
import { listLedgers } from '../../api/ledgers.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import {
  Percent,
  Calendar,
  Layers,
  Search,
  Printer,
  Download,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Filter,
  Plus,
  BookOpen,
  ArrowDownLeft,
  ArrowUpRight,
  Send,
  History,
  FileText,
  DollarSign,
  Clock,
  X,
} from 'lucide-react';

function formatCurrency(val) {
  return Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  try {
    return new Date(dateStr).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

/**
 * Compute Financial Year info from company settings
 */
function getCompanyFinancialYearInfo(company) {
  if (!company?.financialYearFrom) {
    const now = new Date();
    const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const endYear = startYear + 1;
    return {
      startYear,
      endYear,
      code: `${startYear}-${endYear}`,
      shortCode: `${startYear}-${String(endYear).slice(-2)}`,
      display: `FY ${startYear}–${String(endYear).slice(-2)}`,
      fullDisplay: `FY ${startYear}–${String(endYear).slice(-2)} (${startYear}-${endYear})`,
      startDate: `${startYear}-04-01`,
      endDate: `${endYear}-03-31`,
    };
  }

  const d = new Date(company.financialYearFrom);
  const startYear = d.getFullYear();
  const endYear = startYear + 1;
  return {
    startYear,
    endYear,
    code: `${startYear}-${endYear}`,
    shortCode: `${startYear}-${String(endYear).slice(-2)}`,
    display: `FY ${startYear}–${String(endYear).slice(-2)}`,
    fullDisplay: `FY ${startYear}–${String(endYear).slice(-2)} (${startYear}-${endYear})`,
    startDate: `${startYear}-04-01`,
    endDate: `${endYear}-03-31`,
  };
}

export default function InterestCalculationPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const currentFYInfo = useMemo(() => getCompanyFinancialYearInfo(selectedCompany), [selectedCompany]);

  // View mode: 'detailed' | 'summary' | 'history'
  const [viewMode, setViewMode] = useState('detailed');

  // Filters
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [selectedFY, setSelectedFY] = useState(() => currentFYInfo.code);
  const [interestType, setInterestType] = useState('all');
  const [partyLedgerId, setPartyLedgerId] = useState('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Data states
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);
  const [reportItems, setReportItems] = useState([]);
  const [partySummaries, setPartySummaries] = useState([]);
  const [summary, setSummary] = useState({
    totalPrincipal: 0,
    totalInterest: 0,
    overdueBillsCount: 0,
    totalBillsCount: 0,
    overduePartiesCount: 0,
    totalPartiesCount: 0,
  });

  // Master lists for filters
  const [partyLedgersList, setPartyLedgersList] = useState([]);

  // Selection for Posting
  const [selectedItemIds, setSelectedItemIds] = useState(new Set());
  const [isPostModalOpen, setIsPostModalOpen] = useState(false);
  const [postingSubmitting, setPostingSubmitting] = useState(false);
  const [postError, setPostError] = useState(null);
  const [postVoucherDate, setPostVoucherDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [postNarration, setPostNarration] = useState('');

  // History states
  const [postingsHistory, setPostingsHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  // Expanded parties in summary view
  const [expandedPartyIds, setExpandedPartyIds] = useState(new Set());

  // Permissions
  const canPostVoucher =
    isSuperAdmin || hasPermission('interest_calculation.post_voucher') || hasPermission('vouchers.create');

  // Synchronize selectedFY when company changes
  useEffect(() => {
    if (selectedCompany?.financialYearFrom) {
      const fy = getCompanyFinancialYearInfo(selectedCompany);
      setSelectedFY(fy.code);
    }
  }, [selectedCompany]);

  // Load candidate party ledgers for dropdown
  useEffect(() => {
    if (!selectedCompany?._id) return;
    listLedgers(selectedCompany._id, { limit: 500 })
      .then((res) => {
        const list = res.data?.ledgers || res.ledgers || [];
        // Filter parties (Customers, Vendors, Sundry Debtors, Sundry Creditors)
        const parties = list.filter((l) => {
          const type = (l.accountType || '').toLowerCase();
          const grp = (l.group?.name || '').toLowerCase();
          return (
            type === 'customer' ||
            type === 'vendor' ||
            grp.includes('debtor') ||
            grp.includes('creditor')
          );
        });
        setPartyLedgersList(parties);
      })
      .catch(() => {});
  }, [selectedCompany?._id]);

  // Fetch Interest Calculation Report
  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id) return;

    try {
      setLoading(true);
      setError(null);

      const params = {
        asOfDate,
        interestType,
        financialYear: selectedFY,
      };
      if (partyLedgerId !== 'all') params.partyLedgerId = partyLedgerId;
      if (search.trim()) params.search = search.trim();

      const response = await interestApi.calculateInterest(selectedCompany._id, params);
      const data = response.data || response;

      setReportItems(data.reportItems || []);
      setPartySummaries(data.partySummaries || []);
      setSummary(
        data.summary || {
          totalPrincipal: 0,
          totalInterest: 0,
          overdueBillsCount: 0,
          totalBillsCount: 0,
          overduePartiesCount: 0,
          totalPartiesCount: 0,
        }
      );
      // Clear selection on re-fetch
      setSelectedItemIds(new Set());
    } catch (err) {
      setError(err.message || 'Failed to calculate interest report.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, asOfDate, interestType, partyLedgerId, selectedFY, search]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Fetch Posting History when tab selected
  const fetchHistory = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setHistoryLoading(true);
      const res = await interestApi.getPostingsHistory(selectedCompany._id, { limit: 100 });
      const data = res.data || res;
      setPostingsHistory(data.postings || []);
    } catch (err) {
      console.error('Failed to load interest history', err);
    } finally {
      setHistoryLoading(false);
    }
  }, [selectedCompany?._id]);

  useEffect(() => {
    if (viewMode === 'history') {
      fetchHistory();
    }
  }, [viewMode, fetchHistory]);

  // Selection handlers
  const eligibleItems = useMemo(() => {
    return reportItems.filter(
      (item) => (item.status === 'Overdue' || item.status === 'Partially Posted') && item.interestAmount > 0
    );
  }, [reportItems]);

  const handleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedItemIds(new Set(eligibleItems.map((item) => item.id)));
    } else {
      setSelectedItemIds(new Set());
    }
  };

  const handleToggleItem = (id) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Selected items array
  const selectedItems = useMemo(() => {
    return reportItems.filter((i) => selectedItemIds.has(i.id));
  }, [reportItems, selectedItemIds]);

  const selectedTotalInterest = useMemo(() => {
    return selectedItems.reduce((acc, i) => acc + (i.interestAmount || 0), 0);
  }, [selectedItems]);

  // Handle Voucher Posting Confirmation
  const handleConfirmPostVoucher = async () => {
    if (selectedItems.length === 0) return;

    try {
      setPostingSubmitting(true);
      setPostError(null);

      const itemsPayload = selectedItems.map((item) => ({
        partyId: item.party?._id,
        billReference: item.billReference,
        billDate: item.billDate,
        dueDate: item.dueDate,
        outstandingPrincipal: item.outstandingPrincipal,
        interestRate: item.rate,
        ratePeriod: item.ratePeriod,
        overdueDays: item.effectiveOverdueDays,
        interestAmount: item.interestAmount,
        interestType: item.interestType,
        ruleId: item.rule?._id,
        fromDate: item.dueDate,
        toDate: asOfDate,
      }));

      const res = await interestApi.postInterestVoucher(selectedCompany._id, {
        items: itemsPayload,
        voucherDate: postVoucherDate,
        narration: postNarration || `Interest charged for overdue bills up to ${asOfDate}`,
      });

      const data = res.data || res;
      setSuccessMessage(
        `Successfully posted ${data.count || 1} interest voucher(s) for ₹${formatCurrency(selectedTotalInterest)}!`
      );
      setIsPostModalOpen(false);
      setSelectedItemIds(new Set());
      fetchReport();
    } catch (err) {
      setPostError(err.message || 'Failed to post interest voucher.');
    } finally {
      setPostingSubmitting(false);
    }
  };

  // Toggle party row expand in Summary view
  const togglePartyExpand = (partyId) => {
    setExpandedPartyIds((prev) => {
      const next = new Set(prev);
      if (next.has(partyId)) next.delete(partyId);
      else next.add(partyId);
      return next;
    });
  };

  // Filter items by status if statusFilter != 'all'
  const filteredReportItems = useMemo(() => {
    if (statusFilter === 'all') return reportItems;
    return reportItems.filter((item) => item.status === statusFilter);
  }, [reportItems, statusFilter]);

  // Export to CSV
  const handleExportCSV = () => {
    if (reportItems.length === 0) return;

    const headers = [
      'Party Name',
      'Party Code',
      'Account Type',
      'Bill Reference',
      'Bill Date',
      'Due Date',
      'Outstanding Principal',
      'Rate (%)',
      'Rate Period',
      'Grace Period (Days)',
      'Raw Overdue Days',
      'Effective Overdue Days',
      'Calculated Interest',
      'Interest Type',
      'Status',
    ];

    const rows = reportItems.map((i) => [
      `"${i.party.name}"`,
      `"${i.party.code || ''}"`,
      `"${i.party.accountType || ''}"`,
      `"${i.billReference}"`,
      i.billDate ? i.billDate.slice(0, 10) : '',
      i.dueDate ? i.dueDate.slice(0, 10) : '',
      i.outstandingPrincipal.toFixed(2),
      i.rate,
      i.ratePeriod,
      i.gracePeriod,
      i.rawOverdueDays,
      i.effectiveOverdueDays,
      i.interestAmount.toFixed(2),
      i.interestType,
      i.status,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `interest_calculation_${selectedCompany?.name || 'report'}_${asOfDate}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Print view
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="report-page-container" style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
              }}
            >
              <Percent size={18} />
            </div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Interest Calculation
            </h1>
            <span
              style={{
                fontSize: '0.75rem',
                padding: '2px 8px',
                borderRadius: 12,
                backgroundColor: '#eff6ff',
                color: '#1d4ed8',
                fontWeight: 600,
                border: '1px solid #bfdbfe',
              }}
            >
              {currentFYInfo.display}
            </span>
          </div>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#64748b' }}>
            TallyPrime-inspired bill-wise overdue interest calculation, grace period reconciliation & voucher posting.
          </p>
        </div>

        {/* Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Post Voucher Button */}
          {canPostVoucher && (
            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={() => {
                setPostError(null);
                setPostNarration(`Interest charged for overdue bills up to ${asOfDate}`);
                setIsPostModalOpen(true);
              }}
              className="btn btn-primary"
              style={{
                padding: '0.45rem 0.95rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: selectedItems.length > 0 ? 'pointer' : 'not-allowed',
                backgroundColor: selectedItems.length > 0 ? '#16a34a' : '#94a3b8',
                color: '#ffffff',
                border: 'none',
              }}
              title={
                selectedItems.length === 0
                  ? 'Select one or more overdue bills to post accounting voucher'
                  : `Post accounting voucher for ${selectedItems.length} selected bill(s)`
              }
            >
              <Send size={15} />
              Post Voucher ({selectedItems.length})
            </button>
          )}

          {/* Manage Rules Button */}
          <button
            type="button"
            onClick={() => navigate('/accounting/interest-parameters')}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.825rem',
              backgroundColor: '#f8fafc',
              border: '1px solid #cbd5e1',
              color: '#334155',
              fontWeight: 600,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <Percent size={14} style={{ color: '#2563eb' }} />
            Configure Rules
          </button>

          {/* Export CSV */}
          <button
            type="button"
            onClick={handleExportCSV}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              fontSize: '0.825rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
            title="Export CSV"
          >
            <Download size={14} />
            CSV
          </button>

          {/* Print */}
          <button
            type="button"
            onClick={handlePrint}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              fontSize: '0.825rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
            title="Print Report"
          >
            <Printer size={14} />
          </button>

          {/* Refresh */}
          <button
            type="button"
            onClick={fetchReport}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
            }}
            title="Refresh calculation"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {/* Success Notification Alert */}
      {successMessage && (
        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: '#ecfdf5',
            border: '1px solid #a7f3d0',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            color: '#047857',
            fontSize: '0.875rem',
            marginBottom: '1rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
            <CheckCircle2 size={18} style={{ color: '#059669' }} />
            {successMessage}
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#059669' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Error Banner */}
      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* KPI / Executive Summary Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Total Outstanding Principal */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
              flexShrink: 0,
            }}
          >
            <DollarSign size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Total Outstanding
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>
              ₹{formatCurrency(summary.totalPrincipal)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              across {summary.totalBillsCount} bill(s)
            </div>
          </div>
        </div>

        {/* Total Calculated Interest */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#f0fdf4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#16a34a',
              flexShrink: 0,
            }}
          >
            <Percent size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Calculated Interest
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#15803d' }}>
              ₹{formatCurrency(summary.totalInterest)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              as on {formatDate(asOfDate)}
            </div>
          </div>
        </div>

        {/* Overdue Bills Count */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#fef2f2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#dc2626',
              flexShrink: 0,
            }}
          >
            <AlertTriangle size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Overdue Bills
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b91c1c' }}>
              {summary.overdueBillsCount}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              of {summary.totalBillsCount} open bill(s)
            </div>
          </div>
        </div>

        {/* Parties with Overdue */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            border: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#fffbeb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#d97706',
              flexShrink: 0,
            }}
          >
            <Clock size={22} />
          </div>
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Overdue Parties
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b45309' }}>
              {summary.overduePartiesCount}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
              of {summary.totalPartiesCount} party ledger(s)
            </div>
          </div>
        </div>
      </div>

      {/* View Mode Tabs & Filter Bar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          padding: '0.875rem 1.25rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
            borderBottom: '1px solid #f1f5f9',
            paddingBottom: '0.75rem',
            marginBottom: '0.75rem',
          }}
        >
          {/* View Mode Toggle Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              onClick={() => setViewMode('detailed')}
              style={{
                padding: '0.4rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: viewMode === 'detailed' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: viewMode === 'detailed' ? '#eff6ff' : '#ffffff',
                color: viewMode === 'detailed' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <FileText size={14} />
              Detailed (Bill-wise)
            </button>

            <button
              type="button"
              onClick={() => setViewMode('summary')}
              style={{
                padding: '0.4rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: viewMode === 'summary' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: viewMode === 'summary' ? '#eff6ff' : '#ffffff',
                color: viewMode === 'summary' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Layers size={14} />
              Summary (Party-wise)
            </button>

            <button
              type="button"
              onClick={() => setViewMode('history')}
              style={{
                padding: '0.4rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: viewMode === 'history' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: viewMode === 'history' ? '#eff6ff' : '#ffffff',
                color: viewMode === 'history' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <History size={14} />
              Postings History & Traceability
            </button>
          </div>

          {/* Quick Selection Summary when items selected */}
          {selectedItems.length > 0 && viewMode === 'detailed' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '0.35rem 0.85rem',
                borderRadius: 6,
                backgroundColor: '#f0fdf4',
                border: '1px solid #bbf7d0',
                fontSize: '0.825rem',
                color: '#15803d',
                fontWeight: 600,
              }}
            >
              <span>{selectedItems.length} bill(s) selected</span>
              <span>• Total: ₹{formatCurrency(selectedTotalInterest)}</span>
              <button
                type="button"
                onClick={() => setSelectedItemIds(new Set())}
                style={{
                  border: 'none',
                  background: 'transparent',
                  color: '#15803d',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                  textDecoration: 'underline',
                  padding: 0,
                }}
              >
                Clear
              </button>
            </div>
          )}
        </div>

        {/* Filter Controls */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
          }}
        >
          {/* Search */}
          <div style={{ position: 'relative', minWidth: 240, flex: 1, maxWidth: 320 }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              type="text"
              placeholder="Search by party or bill ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="form-input"
              style={{
                width: '100%',
                paddingLeft: 32,
                paddingRight: 10,
                paddingTop: 6,
                paddingBottom: 6,
                fontSize: '0.825rem',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
              }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            {/* As of Date */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>As-of Date:</span>
              <input
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            {/* Interest Type */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>Type:</span>
              <select
                value={interestType}
                onChange={(e) => setInterestType(e.target.value)}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                }}
              >
                <option value="all">All (Receivable & Payable)</option>
                <option value="receivable">Receivables (Customers)</option>
                <option value="payable">Payables (Vendors)</option>
              </select>
            </div>

            {/* Party Filter */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>Party:</span>
              <select
                value={partyLedgerId}
                onChange={(e) => setPartyLedgerId(e.target.value)}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  maxWidth: 180,
                }}
              >
                <option value="all">All Parties</option>
                {partyLedgersList.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Status Filter for Detailed View */}
            {viewMode === 'detailed' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>Status:</span>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  style={{
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.825rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <option value="all">All Statuses</option>
                  <option value="Overdue">Overdue</option>
                  <option value="In Grace Period">In Grace Period</option>
                  <option value="Not Due">Not Due</option>
                  <option value="Already Posted">Already Posted</option>
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* TAB CONTENT */}
      {viewMode === 'detailed' && (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            overflow: 'hidden',
          }}
        >
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center' }}>
              <LoadingState message="Calculating overdue interest on posted vouchers..." />
            </div>
          ) : filteredReportItems.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center' }}>
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  backgroundColor: '#f1f5f9',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#94a3b8',
                  marginBottom: '1rem',
                }}
              >
                <Percent size={24} />
              </div>
              <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#334155', margin: '0 0 0.5rem 0' }}>
                No bills or interest items found
              </h3>
              <p style={{ fontSize: '0.85rem', color: '#64748b', maxWidth: 460, margin: '0 auto 1.25rem auto' }}>
                There are no open bills with applicable interest rules for the selected company and filters. Configure
                interest parameters or post sales/purchase invoices to calculate interest.
              </p>
              <button
                type="button"
                onClick={() => navigate('/accounting/interest-parameters')}
                className="btn btn-primary"
                style={{
                  padding: '0.45rem 0.95rem',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  borderRadius: 6,
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Plus size={15} />
                Configure Interest Rules
              </button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                    <th style={{ padding: '0.75rem 0.75rem', width: 40, textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={
                          eligibleItems.length > 0 &&
                          eligibleItems.every((item) => selectedItemIds.has(item.id))
                        }
                        onChange={handleSelectAll}
                        disabled={eligibleItems.length === 0}
                        title="Select all eligible overdue bills"
                      />
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Ledger</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Bill Reference</th>
                    <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600 }}>Bill Date</th>
                    <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600 }}>Due Date</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Outstanding</th>
                    <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600 }}>Rate & Period</th>
                    <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'center' }}>Grace</th>
                    <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'center' }}>Overdue Days</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>
                      Interest (₹)
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredReportItems.map((item) => {
                    const isEligible =
                      (item.status === 'Overdue' || item.status === 'Partially Posted') &&
                      item.interestAmount > 0;
                    const isSelected = selectedItemIds.has(item.id);

                    // Badge color based on status
                    let badgeStyle = {
                      backgroundColor: '#f1f5f9',
                      color: '#475569',
                      border: '1px solid #cbd5e1',
                    };
                    if (item.status === 'Overdue') {
                      badgeStyle = {
                        backgroundColor: '#fef2f2',
                        color: '#b91c1c',
                        border: '1px solid #fecaca',
                      };
                    } else if (item.status === 'In Grace Period') {
                      badgeStyle = {
                        backgroundColor: '#fffbeb',
                        color: '#b45309',
                        border: '1px solid #fde68a',
                      };
                    } else if (item.status === 'Already Posted') {
                      badgeStyle = {
                        backgroundColor: '#f0fdf4',
                        color: '#15803d',
                        border: '1px solid #bbf7d0',
                      };
                    }

                    return (
                      <tr
                        key={item.id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: isSelected ? '#f0fdf4' : 'transparent',
                          transition: 'background-color 0.15s',
                        }}
                        onMouseEnter={(e) => {
                          if (!isSelected) e.currentTarget.style.backgroundColor = '#f8fafc';
                        }}
                        onMouseLeave={(e) => {
                          if (!isSelected) e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                      >
                        <td style={{ padding: '0.75rem 0.75rem', textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={!isEligible}
                            onChange={() => handleToggleItem(item.id)}
                            title={
                              !isEligible
                                ? item.status === 'Already Posted'
                                  ? 'Interest already posted'
                                  : 'Not eligible for posting'
                                : 'Select for interest voucher'
                            }
                          />
                        </td>

                        <td style={{ padding: '0.75rem 1rem' }}>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>{item.party.name}</div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {item.party.accountType || item.party.groupName || 'Party Ledger'}
                            {item.party.code ? ` • ${item.party.code}` : ''}
                          </div>
                        </td>

                        <td style={{ padding: '0.75rem 1rem' }}>
                          <div style={{ fontWeight: 600, color: '#2563eb' }}>{item.billReference}</div>
                          {item.voucherNumber && (
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                              Voucher: {item.voucherNumber}
                            </div>
                          )}
                        </td>

                        <td style={{ padding: '0.75rem 0.75rem', color: '#475569', fontSize: '0.8rem' }}>
                          {formatDate(item.billDate)}
                        </td>

                        <td style={{ padding: '0.75rem 0.75rem', color: '#475569', fontSize: '0.8rem' }}>
                          {formatDate(item.dueDate)}
                        </td>

                        <td
                          style={{
                            padding: '0.75rem 1rem',
                            textAlign: 'right',
                            fontWeight: 600,
                            color: '#0f172a',
                          }}
                        >
                          ₹{formatCurrency(item.outstandingPrincipal)}
                        </td>

                        <td style={{ padding: '0.75rem 0.75rem' }}>
                          <div style={{ fontWeight: 600, color: '#334155' }}>{item.rate}%</div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>/{item.ratePeriod}</div>
                        </td>

                        <td style={{ padding: '0.75rem 0.75rem', textAlign: 'center', fontSize: '0.8rem' }}>
                          {item.gracePeriod > 0 ? `${item.gracePeriod} d` : '-'}
                        </td>

                        <td style={{ padding: '0.75rem 0.75rem', textAlign: 'center' }}>
                          <div
                            style={{
                              fontWeight: 600,
                              color: item.effectiveOverdueDays > 0 ? '#b91c1c' : '#64748b',
                            }}
                          >
                            {item.effectiveOverdueDays} days
                          </div>
                          {item.rawOverdueDays !== item.effectiveOverdueDays && (
                            <div style={{ fontSize: '0.725rem', color: '#94a3b8' }}>
                              (Raw: {item.rawOverdueDays})
                            </div>
                          )}
                        </td>

                        <td
                          style={{
                            padding: '0.75rem 1rem',
                            textAlign: 'right',
                            fontWeight: 700,
                            color: item.interestAmount > 0 ? '#15803d' : '#94a3b8',
                          }}
                        >
                          ₹{formatCurrency(item.interestAmount)}
                        </td>

                        <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: '0.75rem',
                              padding: '2px 8px',
                              borderRadius: 12,
                              fontWeight: 600,
                              ...badgeStyle,
                            }}
                          >
                            {item.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr
                    style={{
                      backgroundColor: '#f8fafc',
                      borderTop: '2px solid #e2e8f0',
                      fontWeight: 700,
                      color: '#0f172a',
                    }}
                  >
                    <td colSpan={5} style={{ padding: '0.85rem 1rem' }}>
                      Total ({filteredReportItems.length} items)
                    </td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                      ₹
                      {formatCurrency(
                        filteredReportItems.reduce((acc, i) => acc + (i.outstandingPrincipal || 0), 0)
                      )}
                    </td>
                    <td colSpan={3}></td>
                    <td style={{ padding: '0.85rem 1rem', textAlign: 'right', color: '#15803d' }}>
                      ₹
                      {formatCurrency(
                        filteredReportItems.reduce((acc, i) => acc + (i.interestAmount || 0), 0)
                      )}
                    </td>
                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* SUMMARY BY PARTY TAB */}
      {viewMode === 'summary' && (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            overflow: 'hidden',
          }}
        >
          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center' }}>
              <LoadingState message="Aggregating interest by party..." />
            </div>
          ) : partySummaries.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
              No party interest summaries available.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                    <th style={{ padding: '0.75rem 1rem', width: 30 }}></th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Name</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Account Type</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Total Bills</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Overdue Bills</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>
                      Total Outstanding (₹)
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>
                      Calculated Interest (₹)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {partySummaries.map((ps) => {
                    const isExpanded = expandedPartyIds.has(ps.party._id);
                    return (
                      <React.Fragment key={ps.party._id}>
                        <tr
                          style={{
                            borderBottom: '1px solid #f1f5f9',
                            cursor: 'pointer',
                            backgroundColor: isExpanded ? '#f8fafc' : '#ffffff',
                          }}
                          onClick={() => togglePartyExpand(ps.party._id)}
                        >
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'center', color: '#64748b' }}>
                            {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          </td>
                          <td style={{ padding: '0.75rem 1rem' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{ps.party.name}</div>
                            {ps.party.code && (
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Code: {ps.party.code}</div>
                            )}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: '#475569' }}>
                            {ps.party.accountType || ps.party.groupName}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'center', fontWeight: 600 }}>
                            {ps.billCount}
                          </td>
                          <td
                            style={{
                              padding: '0.75rem 1rem',
                              textAlign: 'center',
                              fontWeight: 600,
                              color: ps.overdueCount > 0 ? '#b91c1c' : '#64748b',
                            }}
                          >
                            {ps.overdueCount}
                          </td>
                          <td
                            style={{
                              padding: '0.75rem 1rem',
                              textAlign: 'right',
                              fontWeight: 600,
                              color: '#0f172a',
                            }}
                          >
                            ₹{formatCurrency(ps.totalPrincipal)}
                          </td>
                          <td
                            style={{
                              padding: '0.75rem 1rem',
                              textAlign: 'right',
                              fontWeight: 700,
                              color: ps.totalInterest > 0 ? '#15803d' : '#94a3b8',
                            }}
                          >
                            ₹{formatCurrency(ps.totalInterest)}
                          </td>
                        </tr>

                        {/* Nested bill breakdown when expanded */}
                        {isExpanded && (
                          <tr>
                            <td colSpan={7} style={{ padding: '0.75rem 1.5rem', backgroundColor: '#f8fafc' }}>
                              <table
                                style={{
                                  width: '100%',
                                  borderCollapse: 'collapse',
                                  fontSize: '0.8rem',
                                  backgroundColor: '#ffffff',
                                  borderRadius: 6,
                                  overflow: 'hidden',
                                  border: '1px solid #e2e8f0',
                                }}
                              >
                                <thead>
                                  <tr style={{ backgroundColor: '#f1f5f9', color: '#475569' }}>
                                    <th style={{ padding: '0.5rem 0.75rem' }}>Bill Reference</th>
                                    <th style={{ padding: '0.5rem 0.75rem' }}>Bill Date</th>
                                    <th style={{ padding: '0.5rem 0.75rem' }}>Due Date</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Outstanding</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>Overdue Days</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Interest (₹)</th>
                                    <th style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>Status</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {ps.bills.map((b) => (
                                    <tr key={b.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                      <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#2563eb' }}>
                                        {b.billReference}
                                      </td>
                                      <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>
                                        {formatDate(b.billDate)}
                                      </td>
                                      <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>
                                        {formatDate(b.dueDate)}
                                      </td>
                                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'right', fontWeight: 600 }}>
                                        ₹{formatCurrency(b.outstandingPrincipal)}
                                      </td>
                                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                                        {b.effectiveOverdueDays} days
                                      </td>
                                      <td
                                        style={{
                                          padding: '0.5rem 0.75rem',
                                          textAlign: 'right',
                                          fontWeight: 700,
                                          color: b.interestAmount > 0 ? '#15803d' : '#94a3b8',
                                        }}
                                      >
                                        ₹{formatCurrency(b.interestAmount)}
                                      </td>
                                      <td style={{ padding: '0.5rem 0.75rem', textAlign: 'center' }}>
                                        <span
                                          style={{
                                            fontSize: '0.725rem',
                                            padding: '2px 6px',
                                            borderRadius: 10,
                                            fontWeight: 600,
                                            backgroundColor: b.status === 'Overdue' ? '#fee2e2' : '#f1f5f9',
                                            color: b.status === 'Overdue' ? '#b91c1c' : '#475569',
                                          }}
                                        >
                                          {b.status}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* POSTINGS HISTORY TAB */}
      {viewMode === 'history' && (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            overflow: 'hidden',
          }}
        >
          {historyLoading ? (
            <div style={{ padding: '3rem', textAlign: 'center' }}>
              <LoadingState message="Loading interest postings history..." />
            </div>
          ) : postingsHistory.length === 0 ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
              <History size={36} style={{ color: '#cbd5e1', marginBottom: '0.5rem' }} />
              <div style={{ fontWeight: 600, color: '#334155' }}>No interest vouchers posted yet</div>
              <p style={{ fontSize: '0.85rem', color: '#94a3b8', maxWidth: 400, margin: '0.5rem auto 0 auto' }}>
                When you post interest vouchers for overdue bills, complete audit records and links to the generated
                vouchers will appear here.
              </p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Posted On</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Ledger</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Bill Reference</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Period (From - To)</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Days Charged</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>
                      Interest Amount (₹)
                    </th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Voucher Generated</th>
                    <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Posted By</th>
                  </tr>
                </thead>
                <tbody>
                  {postingsHistory.map((post) => (
                    <tr key={post._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.75rem 1rem', color: '#475569' }}>
                        {formatDate(post.createdAt || post.postedAt)}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>
                          {post.partyLedger?.name || 'Party'}
                        </div>
                        {post.partyLedger?.code && (
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {post.partyLedger.code}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#2563eb' }}>
                        {post.billReference}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.8rem', color: '#475569' }}>
                        {formatDate(post.fromDate)} to {formatDate(post.toDate)}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                        {post.overdueDays} days
                      </td>
                      <td
                        style={{
                          padding: '0.75rem 1rem',
                          textAlign: 'right',
                          fontWeight: 700,
                          color: '#15803d',
                        }}
                      >
                        ₹{formatCurrency(post.interestAmount)}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        {post.voucher ? (
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>
                            {post.voucher.voucherNumber}
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>-</span>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', color: '#64748b', fontSize: '0.8rem' }}>
                        {post.postedBy?.name || 'System / Admin'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* POST VOUCHER CONFIRMATION MODAL */}
      {isPostModalOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              padding: '1.5rem',
              maxWidth: 580,
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: '1.25rem' }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 8,
                  backgroundColor: '#ecfdf5',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#16a34a',
                  flexShrink: 0,
                }}
              >
                <Send size={20} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
                  Review & Post Interest Voucher
                </h3>
                <p style={{ margin: 0, fontSize: '0.825rem', color: '#64748b' }}>
                  Generate balanced accounting voucher(s) for the reviewed interest charges.
                </p>
              </div>
            </div>

            {postError && (
              <div
                style={{
                  padding: '0.65rem 0.85rem',
                  backgroundColor: '#fee2e2',
                  color: '#b91c1c',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  marginBottom: '1rem',
                }}
              >
                {postError}
              </div>
            )}

            {/* Selected Summary Card */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                borderRadius: 6,
                padding: '0.85rem 1rem',
                border: '1px solid #e2e8f0',
                marginBottom: '1.25rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: '0.825rem', color: '#64748b' }}>Selected Bills:</span>
                <span style={{ fontSize: '0.825rem', fontWeight: 600, color: '#0f172a' }}>
                  {selectedItems.length} bill(s)
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                <span style={{ fontSize: '0.825rem', color: '#64748b' }}>As-of Calculation Date:</span>
                <span style={{ fontSize: '0.825rem', fontWeight: 600, color: '#0f172a' }}>
                  {formatDate(asOfDate)}
                </span>
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  borderTop: '1px solid #e2e8f0',
                  paddingTop: 6,
                  marginTop: 6,
                }}
              >
                <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#0f172a' }}>
                  Total Interest to Post:
                </span>
                <span style={{ fontSize: '1.1rem', fontWeight: 700, color: '#15803d' }}>
                  ₹{formatCurrency(selectedTotalInterest)}
                </span>
              </div>
            </div>

            {/* Form Fields */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '1.5rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Voucher Date
                </label>
                <input
                  type="date"
                  value={postVoucherDate}
                  onChange={(e) => setPostVoucherDate(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.65rem',
                    fontSize: '0.85rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                  }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                  Narration / Remarks
                </label>
                <textarea
                  rows={2}
                  value={postNarration}
                  onChange={(e) => setPostNarration(e.target.value)}
                  placeholder="Enter narration for the accounting voucher..."
                  style={{
                    width: '100%',
                    padding: '0.45rem 0.65rem',
                    fontSize: '0.85rem',
                    borderRadius: 6,
                    border: '1px solid #cbd5e1',
                    resize: 'none',
                  }}
                />
              </div>

              <div style={{ fontSize: '0.775rem', color: '#64748b', backgroundColor: '#eff6ff', padding: '0.65rem', borderRadius: 6 }}>
                💡 <b>Accounting Treatment:</b>
                <br />
                • For <b>Customer Receivables</b>: A balanced <b>Debit Note</b> is posted (Dr Customer, Cr Interest Received).
                <br />
                • For <b>Vendor Payables</b>: A balanced <b>Credit Note</b> is posted (Dr Interest Paid, Cr Vendor).
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                onClick={() => setIsPostModalOpen(false)}
                className="btn btn-secondary"
                disabled={postingSubmitting}
                style={{
                  padding: '0.45rem 0.95rem',
                  fontSize: '0.825rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPostVoucher}
                disabled={postingSubmitting}
                className="btn btn-primary"
                style={{
                  padding: '0.45rem 1.15rem',
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  borderRadius: 6,
                  border: 'none',
                  backgroundColor: '#16a34a',
                  color: '#ffffff',
                  cursor: postingSubmitting ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {postingSubmitting ? 'Posting Vouchers...' : `Confirm & Post Voucher (${selectedItems.length})`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

