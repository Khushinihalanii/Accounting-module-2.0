import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { bankingApi } from '../../api/banking.js';
import { getVoucher } from '../../api/vouchers.js';
import VoucherDisplayModal from '../accounting/VoucherDisplayModal.jsx';
import ReportHeader from '../../components/common/ReportHeader.jsx';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import { computePeriodDates, FINANCIAL_YEARS, formatDateLocal } from '../../components/common/PeriodQuickFilter.jsx';
import {
  Wallet,
  Coins,
  Calendar,
  CalendarDays,
  Printer,
  Download,
  RotateCcw,
  Search,
  Building2,
  GitBranch,
  ArrowDownLeft,
  ArrowUpRight,
  Eye,
  FileText,
} from 'lucide-react';

function formatCurrency(val) {
  return Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDisplayDate(dateStr) {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export default function CashBookPage() {
  const { selectedCompany } = useCompany();
  const { selectedBranch, canAccessAllBranches } = useBranch();
  const { hasPermission } = useAuth();
  const canExport = hasPermission('reports.export') || hasPermission('banking.export');
  const canPrint = hasPermission('reports.print') || hasPermission('banking.print');
  const [searchParams, setSearchParams] = useSearchParams();

  // Cash Accounts / Ledgers state
  const [cashAccounts, setCashAccounts] = useState([]);
  const [selectedCashLedgerId, setSelectedCashLedgerId] = useState(searchParams.get('ledgerId') || 'all');
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  // Period / Date Filters
  const [fromDate, setFromDate] = useState(() => {
    return searchParams.get('fromDate') || '';
  });
  const [toDate, setToDate] = useState(() => {
    return searchParams.get('toDate') || '';
  });
  const [activePreset, setActivePreset] = useState(searchParams.get('preset') || 'current_fy');
  const [selectedFY, setSelectedFY] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Report Data
  const [bookData, setBookData] = useState({
    bookType: 'Cash Book',
    period: { fromDate: null, toDate: null },
    openingBalance: 0,
    totalDebit: 0,
    totalCredit: 0,
    closingBalance: 0,
    entries: [],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Voucher Detail Modal
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState(null);
  const [loadingVoucher, setLoadingVoucher] = useState(false);

  // Apply Date Preset
  const applyPreset = useCallback(
    (preset) => {
      setActivePreset(preset);
      setSelectedFY('');
      const dates = computePeriodDates(preset, selectedCompany);
      if (dates.from) setFromDate(dates.from);
      if (dates.to) setToDate(dates.to);
    },
    [selectedCompany]
  );

  // Initialize dates to current FY on first load
  useEffect(() => {
    if (selectedCompany && !fromDate && !toDate) {
      applyPreset('current_fy');
    }
  }, [selectedCompany, fromDate, toDate, applyPreset]);

  // Load Cash Accounts for company
  useEffect(() => {
    if (!selectedCompany?._id) return;
    setLoadingAccounts(true);
    bankingApi
      .getBankAccounts(selectedCompany._id, { includeInactive: false })
      .then((res) => {
        const list = res?.data?.cashAccounts || res?.cashAccounts || [];
        setCashAccounts(list);
      })
      .catch((err) => {
        console.warn('[CashBook] Failed to fetch cash accounts:', err.message);
      })
      .finally(() => setLoadingAccounts(false));
  }, [selectedCompany?._id]);

  // Fetch Cash Book data from API
  const fetchCashBook = useCallback(async () => {
    if (!selectedCompany?._id) return;
    setLoading(true);
    setError(null);

    try {
      const params = {
        ledgerId: selectedCashLedgerId,
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        search: searchTerm.trim() || undefined,
      };

      if (selectedBranch?._id) {
        params.branchId = selectedBranch._id;
      }

      const res = await bankingApi.getCashBook(selectedCompany._id, params);
      const data = res?.data || res;
      setBookData({
        bookType: data.bookType || 'Cash Book',
        period: data.period || { fromDate, toDate },
        openingBalance: data.openingBalance ?? 0,
        totalDebit: data.totalDebit ?? 0,
        totalCredit: data.totalCredit ?? 0,
        closingBalance: data.closingBalance ?? 0,
        entries: Array.isArray(data.entries) ? data.entries : [],
      });
    } catch (err) {
      console.error('[CashBook] Fetch error:', err);
      setError(err.message || 'Failed to fetch Cash Book records.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, selectedCashLedgerId, fromDate, toDate, searchTerm, selectedBranch?._id]);

  useEffect(() => {
    fetchCashBook();
  }, [fetchCashBook]);

  // Update URL search parameters when filters change
  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedCashLedgerId && selectedCashLedgerId !== 'all') params.set('ledgerId', selectedCashLedgerId);
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    if (activePreset && activePreset !== 'custom') params.set('preset', activePreset);
    setSearchParams(params, { replace: true });
  }, [selectedCashLedgerId, fromDate, toDate, activePreset, setSearchParams]);

  // Handle FY Dropdown change
  const handleFYChange = (fyValue) => {
    if (!fyValue) {
      setSelectedFY('');
      return;
    }
    const match = FINANCIAL_YEARS.find((f) => f.value === fyValue);
    if (match) {
      setSelectedFY(fyValue);
      setActivePreset('fy_dropdown');
      setFromDate(match.from);
      setToDate(match.to);
    }
  };

  // Open voucher modal on click
  const handleViewVoucher = async (voucherId) => {
    if (!voucherId || !selectedCompany?._id) return;
    setLoadingVoucher(true);
    try {
      const res = await getVoucher(selectedCompany._id, voucherId);
      setSelectedVoucher(res?.data?.voucher || res?.voucher || res);
      setDisplayModalOpen(true);
    } catch (err) {
      console.error('Failed to load voucher details:', err);
    } finally {
      setLoadingVoucher(false);
    }
  };

  // CSV Export
  const handleExportCSV = () => {
    if (!bookData.entries || bookData.entries.length === 0) return;

    const headers = [
      'Date',
      'Particulars',
      'Voucher Type',
      'Voucher Number',
      'Branch',
      'Reference / Instrument #',
      'Reference Date',
      'Debit (Inflow / Receipt)',
      'Credit (Outflow / Payment)',
      'Running Balance',
      'Narration',
    ];

    const rows = bookData.entries.map((e) => [
      formatDisplayDate(e.voucherDate),
      `"${(e.particulars || '').replace(/"/g, '""')}"`,
      `"${(e.voucherType || '').replace(/"/g, '""')}"`,
      `"${(e.voucherNumber || '').replace(/"/g, '""')}"`,
      `"${(e.branch?.name || '').replace(/"/g, '""')}"`,
      `"${(e.instrumentNumber || '').replace(/"/g, '""')}"`,
      e.instrumentDate ? formatDisplayDate(e.instrumentDate) : '',
      e.debit || 0,
      e.credit || 0,
      e.runningBalance || 0,
      `"${(e.narration || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [`# Cash Book - ${selectedCompany?.name || 'Company'}`, `# Period: ${fromDate || 'All'} to ${toDate || 'All'}`]
        .concat([headers.join(',')])
        .concat(rows.map((r) => r.join(',')))
        .join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `Cash_Book_${(selectedCompany?.name || 'Company').replace(/\s+/g, '_')}_${fromDate || 'start'}_to_${toDate || 'end'}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Print Handler
  const handlePrint = () => {
    window.print();
  };

  // Active cash account name
  const activeAccountName = useMemo(() => {
    if (selectedCashLedgerId === 'all') return 'All Cash Accounts';
    const acc = cashAccounts.find((a) => a._id === selectedCashLedgerId);
    return acc ? `${acc.name}${acc.code ? ` (${acc.code})` : ''}` : 'Cash Account';
  }, [selectedCashLedgerId, cashAccounts]);

  if (!selectedCompany) {
    return (
      <div className="report-page-container" style={{ padding: '2rem' }}>
        <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
          <Building2 size={48} color="#94a3b8" style={{ margin: '0 auto 1rem' }} />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>No Company Selected</h2>
          <p style={{ fontSize: '0.875rem', color: '#64748b', margin: '0.5rem auto 1.5rem', maxWidth: '420px' }}>
            Please select an active company from the top bar to inspect its Cash Book register.
          </p>
        </div>
      </div>
    );
  }

  const periodLabel =
    fromDate && toDate
      ? fromDate === toDate
        ? formatDisplayDate(fromDate)
        : `${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}`
      : fromDate
      ? `From ${formatDisplayDate(fromDate)}`
      : toDate
      ? `Up to ${formatDisplayDate(toDate)}`
      : 'All Recorded Dates';

  return (
    <div className="report-page-container">
      {/* 1. Header Section */}
      <ReportHeader
        icon={Wallet}
        iconBg="#ecfdf5"
        iconColor="#059669"
        title="Cash Book"
        subtitle={`Cash Account Transaction Register • ${selectedCompany.name}`}
        actions={
          <>
            {selectedBranch ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  backgroundColor: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#334155',
                }}
              >
                <GitBranch size={14} color="#64748b" />
                <span>Branch: {selectedBranch.name}</span>
              </div>
            ) : canAccessAllBranches ? (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#1d4ed8',
                }}
              >
                <Building2 size={14} color="#2563eb" />
                <span>All Branches (Consolidated)</span>
              </div>
            ) : null}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={fetchCashBook}
              title="Refresh Cash Book"
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <RotateCcw size={15} />
              <span>Refresh</span>
            </button>

            {canExport && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportCSV}
                disabled={bookData.entries.length === 0}
                title="Export transactions to CSV"
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Download size={15} />
                <span>Export CSV</span>
              </button>
            )}

            {canPrint && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePrint}
                title="Print Cash Book"
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
              >
                <Printer size={15} />
                <span>Print</span>
              </button>
            )}
          </>
        }
      />

      {error && <ErrorBanner message={error} onClose={() => setError(null)} style={{ marginBottom: '1.25rem' }} />}

      {/* 2. Filter Bar */}
      <div
        className="card report-filter-card"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          padding: '1.25rem',
          marginBottom: '1.5rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem', alignItems: 'flex-end' }}>
          {/* Cash Ledger Selector */}
          <div style={{ flex: '1 1 240px', minWidth: '220px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#475569',
                marginBottom: '0.35rem',
              }}
            >
              Select Cash Account
            </label>
            <select
              className="form-input"
              value={selectedCashLedgerId}
              onChange={(e) => setSelectedCashLedgerId(e.target.value)}
              disabled={loadingAccounts}
              style={{ width: '100%', height: '38px', fontSize: '0.875rem' }}
            >
              <option value="all">Consolidated (All Cash Accounts)</option>
              {cashAccounts.map((acc) => (
                <option key={acc._id} value={acc._id}>
                  {acc.name} {acc.code ? `(${acc.code})` : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Quick Date Presets */}
          <div style={{ flex: '2 1 360px', minWidth: '320px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#475569',
                marginBottom: '0.35rem',
              }}
            >
              Period Presets
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
              {[
                { key: 'today', label: 'Today' },
                { key: 'this_week', label: 'This Week' },
                { key: 'this_month', label: 'This Month' },
                { key: 'this_quarter', label: 'This Quarter' },
                { key: 'current_fy', label: 'Current FY' },
              ].map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p.key)}
                  style={{
                    padding: '0.4rem 0.75rem',
                    fontSize: '0.775rem',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: activePreset === p.key ? '1px solid #059669' : '1px solid #e2e8f0',
                    backgroundColor: activePreset === p.key ? '#ecfdf5' : '#ffffff',
                    color: activePreset === p.key ? '#047857' : '#64748b',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {p.label}
                </button>
              ))}

              {/* Financial Year Selector */}
              <select
                value={selectedFY}
                onChange={(e) => handleFYChange(e.target.value)}
                style={{
                  padding: '0.35rem 0.5rem',
                  fontSize: '0.775rem',
                  fontWeight: 600,
                  borderRadius: '6px',
                  border: activePreset === 'fy_dropdown' ? '1px solid #059669' : '1px solid #e2e8f0',
                  backgroundColor: activePreset === 'fy_dropdown' ? '#ecfdf5' : '#ffffff',
                  color: activePreset === 'fy_dropdown' ? '#047857' : '#64748b',
                  cursor: 'pointer',
                }}
              >
                <option value="">Specific FY...</option>
                {FINANCIAL_YEARS.map((fy) => (
                  <option key={fy.value} value={fy.value}>
                    {fy.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date Range Inputs */}
          <div className="report-date-range-group" style={{ display: 'flex', gap: '0.5rem', flex: '1 1 300px', minWidth: '290px' }}>
            <div className="report-date-input-wrapper" style={{ flex: 1, minWidth: '135px' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#475569',
                  marginBottom: '0.35rem',
                }}
              >
                From Date
              </label>
              <input
                type="date"
                className="form-input"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{ width: '100%', height: '38px', fontSize: '0.85rem' }}
              />
            </div>
            <div className="report-date-input-wrapper" style={{ flex: 1, minWidth: '135px' }}>
              <label
                style={{
                  display: 'block',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#475569',
                  marginBottom: '0.35rem',
                }}
              >
                To Date
              </label>
              <input
                type="date"
                className="form-input"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{ width: '100%', height: '38px', fontSize: '0.85rem' }}
              />
            </div>
          </div>

          {/* Search Input */}
          <div style={{ flex: '1 1 200px', minWidth: '180px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#475569',
                marginBottom: '0.35rem',
              }}
            >
              Filter / Search
            </label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                className="form-input"
                placeholder="Voucher #, Particulars, Ref..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{ width: '100%', height: '38px', paddingLeft: '2.25rem', fontSize: '0.85rem' }}
              />
              <Search
                size={15}
                color="#94a3b8"
                style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* 3. Summary Cards */}
      <div
        className="report-summary-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Opening Balance Card */}
        <div
          className="card"
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
            padding: '1rem 1.25rem',
            borderLeft: '4px solid #64748b',
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Opening Balance
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f172a', margin: '0.25rem 0' }}>
            ₹{formatCurrency(Math.abs(bookData.openingBalance))}
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                marginLeft: '0.35rem',
                color: bookData.openingBalance >= 0 ? '#15803d' : '#b91c1c',
              }}
            >
              {bookData.openingBalance >= 0 ? 'Dr' : 'Cr'}
            </span>
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            As of {fromDate ? formatDisplayDate(fromDate) : 'Start'}
          </div>
        </div>

        {/* Total Debit / Cash Inflows */}
        <div
          className="card"
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
            padding: '1rem 1.25rem',
            borderLeft: '4px solid #10b981',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: '#10b981',
              textTransform: 'uppercase',
            }}
          >
            <span>Total Debits (Cash Inflow)</span>
            <ArrowDownLeft size={16} />
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#047857', margin: '0.25rem 0' }}>
            +₹{formatCurrency(bookData.totalDebit)}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Cash Receipts & Deposits in period</div>
        </div>

        {/* Total Credit / Cash Outflows */}
        <div
          className="card"
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
            padding: '1rem 1.25rem',
            borderLeft: '4px solid #ef4444',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontSize: '0.75rem',
              fontWeight: 600,
              color: '#ef4444',
              textTransform: 'uppercase',
            }}
          >
            <span>Total Credits (Cash Outflow)</span>
            <ArrowUpRight size={16} />
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#b91c1c', margin: '0.25rem 0' }}>
            -₹{formatCurrency(bookData.totalCredit)}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Cash Payments & Withdrawals in period</div>
        </div>

        {/* Closing Balance Card */}
        <div
          className="card"
          style={{
            backgroundColor: '#ffffff',
            borderRadius: '10px',
            border: '1px solid #e2e8f0',
            padding: '1rem 1.25rem',
            borderLeft: '4px solid #059669',
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#059669', textTransform: 'uppercase' }}>
            Closing Balance
          </div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#047857', margin: '0.25rem 0' }}>
            ₹{formatCurrency(Math.abs(bookData.closingBalance))}
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                marginLeft: '0.35rem',
                color: bookData.closingBalance >= 0 ? '#15803d' : '#b91c1c',
              }}
            >
              {bookData.closingBalance >= 0 ? 'Dr' : 'Cr'}
            </span>
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            As of {toDate ? formatDisplayDate(toDate) : 'Present'}
          </div>
        </div>
      </div>

      {/* 4. Transactions Table */}
      <div
        className="card"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '10px',
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
        }}
      >
        {/* Table Title Bar */}
        <div
          style={{
            padding: '0.85rem 1.25rem',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.9rem' }}>
              {activeAccountName} Statement
            </span>
            <span
              style={{
                fontSize: '0.75rem',
                padding: '0.15rem 0.5rem',
                borderRadius: '12px',
                backgroundColor: '#e2e8f0',
                color: '#475569',
                fontWeight: 600,
              }}
            >
              {bookData.entries.length} {bookData.entries.length === 1 ? 'transaction' : 'transactions'}
            </span>
          </div>

          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>Period: {periodLabel}</div>
        </div>

        {/* Content State */}
        {loading ? (
          <div style={{ padding: '4rem 2rem', textAlign: 'center' }}>
            <LoadingState message="Fetching Cash Book records and calculating running balance..." />
          </div>
        ) : bookData.entries.length === 0 ? (
          <div style={{ padding: '4rem 2rem', textAlign: 'center' }}>
            <Wallet size={40} color="#cbd5e1" style={{ margin: '0 auto 0.75rem' }} />
            <div style={{ fontSize: '1rem', fontWeight: 600, color: '#475569', marginBottom: '0.25rem' }}>
              No Cash Transactions Found
            </div>
            <div style={{ fontSize: '0.825rem', color: '#94a3b8', maxWidth: '380px', margin: '0 auto' }}>
              {searchTerm
                ? 'No cash transactions match your search filter in this date range.'
                : 'There are no posted cash transactions recorded for this account in the selected period.'}
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.825rem' }}>
              <thead>
                <tr
                  style={{
                    backgroundColor: '#f8fafc',
                    borderBottom: '1px solid #e2e8f0',
                    color: '#475569',
                    fontSize: '0.75rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.025em',
                  }}
                >
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, width: '105px' }}>Date</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, minWidth: '220px' }}>Particulars</th>
                  <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, width: '130px' }}>Voucher No</th>
                  <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, width: '100px' }}>Vch Type</th>
                  {!selectedBranch && (
                    <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, width: '130px' }}>Branch</th>
                  )}
                  <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, width: '130px' }}>Ref / Inst #</th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right', width: '130px' }}>
                    Debit (Inflow)
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right', width: '130px' }}>
                    Credit (Outflow)
                  </th>
                  <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right', width: '140px' }}>
                    Running Balance
                  </th>
                </tr>
              </thead>
              <tbody>
                {/* Opening Balance Line */}
                <tr style={{ backgroundColor: '#fafafa', borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '0.65rem 1rem', color: '#64748b', fontStyle: 'italic' }}>
                    {fromDate ? formatDisplayDate(fromDate) : 'Start'}
                  </td>
                  <td colSpan={!selectedBranch ? 5 : 4} style={{ padding: '0.65rem 1rem', fontWeight: 600, color: '#334155' }}>
                    Opening Balance b/f
                  </td>
                  <td style={{ padding: '0.65rem 1rem', textAlign: 'right', color: '#94a3b8' }}>-</td>
                  <td style={{ padding: '0.65rem 1rem', textAlign: 'right', color: '#94a3b8' }}>-</td>
                  <td style={{ padding: '0.65rem 1rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                    ₹{formatCurrency(Math.abs(bookData.openingBalance))}{' '}
                    <span style={{ fontSize: '0.7rem', color: bookData.openingBalance >= 0 ? '#15803d' : '#b91c1c' }}>
                      {bookData.openingBalance >= 0 ? 'Dr' : 'Cr'}
                    </span>
                  </td>
                </tr>

                {/* Transaction Rows */}
                {bookData.entries.map((entry, idx) => {
                  const isDebit = entry.debit > 0;
                  const isCredit = entry.credit > 0;

                  return (
                    <tr
                      key={entry.id || idx}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        transition: 'background-color 0.15s ease',
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      {/* Date */}
                      <td style={{ padding: '0.65rem 1rem', color: '#475569', whiteSpace: 'nowrap' }}>
                        {formatDisplayDate(entry.voucherDate)}
                      </td>

                      {/* Particulars & Narration */}
                      <td style={{ padding: '0.65rem 1rem' }}>
                        <div style={{ fontWeight: 600, color: '#0f172a' }}>
                          {entry.particulars || 'Counter Account'}
                        </div>
                        {entry.narration && (
                          <div
                            style={{
                              fontSize: '0.725rem',
                              color: '#64748b',
                              marginTop: '0.15rem',
                              fontStyle: 'italic',
                            }}
                          >
                            {entry.narration}
                          </div>
                        )}
                      </td>

                      {/* Voucher Number (Click to view) */}
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          onClick={() => handleViewVoucher(entry.voucherId)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            color: '#2563eb',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            textDecoration: 'none',
                          }}
                          title="Click to view full voucher"
                        >
                          <span>{entry.voucherNumber}</span>
                          <Eye size={12} color="#3b82f6" />
                        </button>
                      </td>

                      {/* Voucher Type */}
                      <td style={{ padding: '0.65rem 0.75rem', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontSize: '0.725rem',
                            padding: '0.15rem 0.5rem',
                            borderRadius: '4px',
                            fontWeight: 600,
                            backgroundColor:
                              entry.voucherType === 'Payment'
                                ? '#fef2f2'
                                : entry.voucherType === 'Receipt'
                                ? '#ecfdf5'
                                : '#eff6ff',
                            color:
                              entry.voucherType === 'Payment'
                                ? '#b91c1c'
                                : entry.voucherType === 'Receipt'
                                ? '#047857'
                                : '#1d4ed8',
                          }}
                        >
                          {entry.voucherType}
                        </span>
                      </td>

                      {/* Branch (if in consolidated view) */}
                      {!selectedBranch && (
                        <td style={{ padding: '0.65rem 0.75rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                          {entry.branch ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                fontSize: '0.75rem',
                                color: '#475569',
                              }}
                            >
                              <GitBranch size={11} color="#94a3b8" />
                              {entry.branch.name}
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.725rem', color: '#94a3b8' }}>Main</span>
                          )}
                        </td>
                      )}

                      {/* Reference / Instrument # */}
                      <td style={{ padding: '0.65rem 0.75rem', color: '#475569', whiteSpace: 'nowrap' }}>
                        {entry.instrumentNumber ? (
                          <div>
                            <span style={{ fontWeight: 500 }}>{entry.instrumentNumber}</span>
                            {entry.instrumentDate && (
                              <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                                {formatDisplayDate(entry.instrumentDate)}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: '#cbd5e1' }}>-</span>
                        )}
                      </td>

                      {/* Debit (Inflow) */}
                      <td
                        style={{
                          padding: '0.65rem 1rem',
                          textAlign: 'right',
                          fontWeight: isDebit ? 600 : 400,
                          color: isDebit ? '#047857' : '#cbd5e1',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isDebit ? `₹${formatCurrency(entry.debit)}` : '-'}
                      </td>

                      {/* Credit (Outflow) */}
                      <td
                        style={{
                          padding: '0.65rem 1rem',
                          textAlign: 'right',
                          fontWeight: isCredit ? 600 : 400,
                          color: isCredit ? '#b91c1c' : '#cbd5e1',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {isCredit ? `₹${formatCurrency(entry.credit)}` : '-'}
                      </td>

                      {/* Running Balance */}
                      <td
                        style={{
                          padding: '0.65rem 1rem',
                          textAlign: 'right',
                          fontWeight: 700,
                          color: entry.runningBalance >= 0 ? '#0f172a' : '#b91c1c',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        ₹{formatCurrency(Math.abs(entry.runningBalance))}{' '}
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            color: entry.runningBalance >= 0 ? '#15803d' : '#b91c1c',
                          }}
                        >
                          {entry.runningBalance >= 0 ? 'Dr' : 'Cr'}
                        </span>
                      </td>
                    </tr>
                  );
                })}

                {/* Closing Balance Line */}
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #e2e8f0', fontWeight: 700 }}>
                  <td colSpan={!selectedBranch ? 6 : 5} style={{ padding: '0.75rem 1rem', color: '#0f172a' }}>
                    Total Period Activity & Closing Balance
                  </td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#047857' }}>
                    ₹{formatCurrency(bookData.totalDebit)}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#b91c1c' }}>
                    ₹{formatCurrency(bookData.totalCredit)}
                  </td>
                  <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#047857' }}>
                    ₹{formatCurrency(Math.abs(bookData.closingBalance))}{' '}
                    <span
                      style={{
                        fontSize: '0.75rem',
                        color: bookData.closingBalance >= 0 ? '#15803d' : '#b91c1c',
                      }}
                    >
                      {bookData.closingBalance >= 0 ? 'Dr' : 'Cr'}
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Voucher Detail Modal */}
      {displayModalOpen && selectedVoucher && (
        <VoucherDisplayModal
          isOpen={displayModalOpen}
          onClose={() => {
            setDisplayModalOpen(false);
            setSelectedVoucher(null);
          }}
          voucher={selectedVoucher}
          companyId={selectedCompany._id}
          selectedCompany={selectedCompany}
        />
      )}
    </div>
  );
}
