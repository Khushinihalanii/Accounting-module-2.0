import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getLedgerReport } from '../../api/reports.js';
import { listLedgers } from '../../api/ledgers.js';
import { getVoucher } from '../../api/vouchers.js';
import VoucherDisplayModal from '../accounting/VoucherDisplayModal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  BookOpen,
  Calendar,
  CalendarDays,
  Printer,
  Eye,
  RotateCcw,
  AlertCircle,
  Building2,
  Layers,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Scale,
  Sparkles,
  Search,
} from 'lucide-react';

const CATEGORY_STYLES = {
  Payment: { bg: '#fef2f2', text: '#b91c1c', border: '#fecaca' },
  Receipt: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Journal: { bg: '#f5f3ff', text: '#6d28d9', border: '#ddd6fe' },
  Contra: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Sales: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
  Purchase: { bg: '#f0fdfa', text: '#0f766e', border: '#99f6e4' },
  'Credit Note': { bg: '#fdf2f8', text: '#be185d', border: '#fbcfe8' },
  'Debit Note': { bg: '#fff1f2', text: '#e11d48', border: '#fecdd3' },
};

const NATURE_COLORS = {
  Assets: { bg: '#eff6ff', text: '#1d4ed8', border: '#bfdbfe' },
  Liabilities: { bg: '#eef2ff', text: '#4338ca', border: '#c7d2fe' },
  Income: { bg: '#ecfdf5', text: '#047857', border: '#a7f3d0' },
  Expenses: { bg: '#fffbeb', text: '#b45309', border: '#fde68a' },
};

function formatDateLocal(date) {
  if (!date) return '';
  const d = new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDisplayDate(date) {
  if (!date) return '-';
  const d = new Date(date);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function formatCurrency(val) {
  return Number(val || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function LedgerReportPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [ledgers, setLedgers] = useState([]);
  const [selectedLedgerId, setSelectedLedgerId] = useState(searchParams.get('ledgerId') || '');
  const [loadingLedgers, setLoadingLedgers] = useState(false);

  const [reportData, setReportData] = useState(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [error, setError] = useState(null);

  // Filters
  const [fromDate, setFromDate] = useState(searchParams.get('fromDate') || '');
  const [toDate, setToDate] = useState(searchParams.get('toDate') || '');
  const [activePreset, setActivePreset] = useState(searchParams.get('preset') || 'all');

  // Modals
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState(null);

  // Permissions
  const canCreateVoucher = isSuperAdmin || hasPermission('vouchers.create');
  const canUpdateVoucher = isSuperAdmin || hasPermission('vouchers.update');
  const canCancelVoucher = isSuperAdmin || hasPermission('vouchers.delete');

  // 1. Fetch available ledgers for company
  useEffect(() => {
    if (!selectedCompany?._id) return;
    setLoadingLedgers(true);
    listLedgers(selectedCompany._id, { limit: 500 })
      .then((res) => {
        const data = res.data || res;
        const list = data.ledgers || [];
        setLedgers(list);

        // If no ledger selected yet, select first ledger or param
        const urlId = searchParams.get('ledgerId');
        if (urlId && list.some((l) => l._id === urlId)) {
          setSelectedLedgerId(urlId);
        } else if (!selectedLedgerId && list.length > 0) {
          setSelectedLedgerId(list[0]._id);
        }
      })
      .catch((err) => {
        console.warn('Failed to load ledgers for company:', err.message);
      })
      .finally(() => setLoadingLedgers(false));
  }, [selectedCompany]);

  // Format options for SearchableSelect
  const ledgerOptions = useMemo(() => {
    return ledgers.map((l) => {
      const groupName = l.group?.name || 'Primary';
      const codeStr = l.code ? ` [${l.code}]` : '';
      return {
        value: l._id,
        label: `${l.name}${codeStr} (${groupName})`,
        ledgerName: l.name,
        groupName,
      };
    });
  }, [ledgers]);

  // 2. Fetch Ledger Report
  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id || !selectedLedgerId) {
      setReportData(null);
      return;
    }

    setLoadingReport(true);
    setError(null);
    try {
      const params = {};
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;

      const res = await getLedgerReport(selectedCompany._id, selectedLedgerId, params);
      const data = res.data || res;
      setReportData(data);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to load Ledger Report');
      setReportData(null);
    } finally {
      setLoadingReport(false);
    }
  }, [selectedCompany, selectedLedgerId, fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Keep selectedLedgerId in sync when URL changes (e.g. Back/Forward navigation or direct link)
  useEffect(() => {
    const urlId = searchParams.get('ledgerId');
    if (urlId && urlId !== selectedLedgerId) {
      setSelectedLedgerId(urlId);
    }
  }, [searchParams]);

  // Handle Ledger Selection Change
  const handleLedgerChange = (valOrEvent) => {
    const newId =
      typeof valOrEvent === 'string'
        ? valOrEvent
        : valOrEvent?.target?.value !== undefined
        ? valOrEvent.target.value
        : valOrEvent?.value !== undefined
        ? valOrEvent.value
        : '';

    if (!newId || newId === selectedLedgerId) return;

    setSelectedLedgerId(newId);
    const newParams = new URLSearchParams(searchParams);
    newParams.set('ledgerId', newId);
    setSearchParams(newParams, { replace: true });
  };

  // Quick Period Presets
  const applyPreset = (preset) => {
    setActivePreset(preset);
    const now = new Date();

    if (preset === 'today') {
      const todayStr = formatDateLocal(now);
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (preset === 'yesterday') {
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      const yestStr = formatDateLocal(yest);
      setFromDate(yestStr);
      setToDate(yestStr);
    } else if (preset === 'this_week') {
      const day = now.getDay();
      const diff = now.getDate() - day + (day === 0 ? -6 : 1);
      const monday = new Date(now.setDate(diff));
      setFromDate(formatDateLocal(monday));
      setToDate(formatDateLocal(new Date()));
    } else if (preset === 'this_month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      setFromDate(formatDateLocal(firstDay));
      setToDate(formatDateLocal(now));
    } else if (preset === 'current_fy') {
      if (selectedCompany?.financialYearFrom) {
        setFromDate(formatDateLocal(selectedCompany.financialYearFrom));
      } else {
        const fyYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        setFromDate(formatDateLocal(new Date(fyYear, 3, 1)));
      }
      setToDate(formatDateLocal(now));
    } else if (preset === 'all') {
      setFromDate('');
      setToDate('');
    }
  };

  const handleCustomDateChange = (from, to) => {
    setActivePreset('custom');
    if (from !== undefined) setFromDate(from);
    if (to !== undefined) setToDate(to);
  };

  const handleResetFilters = () => {
    setFromDate('');
    setToDate('');
    setActivePreset('all');
  };

  // Open Voucher Display Modal
  const handleOpenVoucher = async (vchId) => {
    if (!vchId) return;
    try {
      const res = await getVoucher(selectedCompany._id, vchId);
      setSelectedVoucher(res.data?.voucher || res.voucher);
    } catch {
      setSelectedVoucher({ _id: vchId });
    }
    setDisplayModalOpen(true);
  };

  const handlePrint = () => {
    window.print();
  };

  if (!selectedCompany) {
    return (
      <div className="report-page-container">
        <div className="card" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
          <Building2 size={48} color="#94a3b8" style={{ margin: '0 auto 1rem' }} />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
            No Company Selected
          </h2>
          <p style={{ fontSize: '0.875rem', color: '#64748b', margin: '0.5rem auto 1.5rem', maxWidth: '420px' }}>
            Please select an active company from the top bar to inspect ledger reports.
          </p>
        </div>
      </div>
    );
  }

  const isReportMatching = reportData && String(reportData.ledger?._id) === String(selectedLedgerId);
  const activeLedgerFromList = ledgers.find((l) => String(l._id) === String(selectedLedgerId));
  const ledgerMeta = isReportMatching ? reportData.ledger : activeLedgerFromList;
  const groupMeta = ledgerMeta?.group;
  const natureColor = NATURE_COLORS[groupMeta?.nature] || NATURE_COLORS.Assets;

  const rawOpenAmt = Number(reportData?.openingBalance?.amount || 0);
  const openAmt = Math.abs(rawOpenAmt);
  const openType = openAmt === 0 ? 'Dr' : (reportData?.openingBalance?.type || 'Dr');

  const rawCloseAmt = Number(reportData?.closingBalance?.amount || 0);
  const closeAmt = Math.abs(rawCloseAmt);
  const closeType = closeAmt === 0 ? 'Dr' : (reportData?.closingBalance?.type || 'Dr');

  const periodLabel = fromDate && toDate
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
      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <h1 className="page-title">Ledger Report</h1>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                padding: '0.2rem 0.6rem',
                borderRadius: '9999px',
                background: '#eff6ff',
                color: '#2563eb',
                border: '1px solid #bfdbfe',
              }}
            >
              TallyPrime Ledger Vouchers
            </span>
          </div>
          <p className="page-subtitle">
            Account statement, running balances, and posted voucher entries for {selectedCompany.name}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handlePrint}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
            title="Print Ledger Statement"
          >
            <Printer size={16} />
            <span>Print Statement</span>
          </button>

          <Link
            to="/reports/daybook"
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
          >
            <CalendarDays size={16} />
            <span>Day Book</span>
          </Link>
        </div>
      </div>

      {/* Ledger Selector & Period Filter Bar */}
      <div
        className="card"
        style={{
          padding: '1.25rem',
          marginBottom: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}
      >
        {/* Row 1: Ledger Selector */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1rem' }}>
          <div style={{ flex: '1 1 320px', minWidth: '260px' }}>
            <label
              htmlFor="ledger-select"
              style={{
                display: 'block',
                fontSize: '0.78rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                marginBottom: '0.35rem',
              }}
            >
              Select Ledger Account
            </label>
            <SearchableSelect
              id="ledger-select"
              name="ledger"
              value={selectedLedgerId}
              onChange={handleLedgerChange}
              options={ledgerOptions}
              placeholder="Search & choose a ledger..."
              searchPlaceholder="Type ledger name or group..."
              noResultsText="No matching ledgers found"
            />
          </div>

          {/* Quick Period Buttons */}
          <div style={{ flex: '2 1 380px' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.78rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                marginBottom: '0.35rem',
              }}
            >
              Accounting Period
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.4rem' }}>
              {[
                { id: 'today', label: 'Today' },
                { id: 'yesterday', label: 'Yesterday' },
                { id: 'this_week', label: 'This Week' },
                { id: 'this_month', label: 'This Month' },
                { id: 'current_fy', label: 'Current FY' },
                { id: 'all', label: 'All Dates' },
              ].map((preset) => {
                const isActive = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset.id)}
                    style={{
                      padding: '0.3rem 0.65rem',
                      borderRadius: '6px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: isActive ? '1px solid #2563eb' : '1px solid #cbd5e1',
                      background: isActive ? '#eff6ff' : '#ffffff',
                      color: isActive ? '#1d4ed8' : '#475569',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Row 2: Custom Date Inputs & Active Ledger Badge */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.85rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid #f1f5f9',
          }}
        >
          {/* Custom Date Pickers */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => handleCustomDateChange(e.target.value, undefined)}
                style={{
                  padding: '0.42rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => handleCustomDateChange(undefined, e.target.value)}
                style={{
                  padding: '0.42rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                }}
              />
            </div>

            {(fromDate || toDate) && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleResetFilters}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem' }}
              >
                <RotateCcw size={14} />
                <span>Reset</span>
              </button>
            )}
          </div>

          {/* Ledger Details Pill */}
          {ledgerMeta && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span
                style={{
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  padding: '0.2rem 0.55rem',
                  borderRadius: '4px',
                  background: natureColor.bg,
                  color: natureColor.text,
                  border: `1px solid ${natureColor.border}`,
                }}
              >
                {groupMeta?.nature || 'Account'}
              </span>
              <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                Group: <strong style={{ color: '#1e293b' }}>{groupMeta?.name || 'Primary'}</strong>
              </span>
            </div>
          )}
        </div>
      </div>

      {/* KPI Stats Strip */}
      {isReportMatching && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: '1rem',
            marginBottom: '1.25rem',
          }}
        >
          {/* Opening Balance */}
          <div className="card" style={{ padding: '0.9rem 1.25rem' }}>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Opening Balance
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0f172a', marginTop: '0.2rem' }}>
              ₹{formatCurrency(openAmt)}
              <span
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  marginLeft: '0.35rem',
                  color: openType === 'Dr' ? '#b91c1c' : '#047857',
                }}
              >
                {openType}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.15rem' }}>
              Brought forward at period start
            </div>
          </div>

          {/* Total Debit */}
          <div className="card" style={{ padding: '0.9rem 1.25rem' }}>
            <div style={{ fontSize: '0.75rem', color: '#b91c1c', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Debit
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#b91c1c', marginTop: '0.2rem' }}>
              ₹{formatCurrency(reportData.totals?.totalDebit)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: '0.15rem' }}>
              Total posted debit entries
            </div>
          </div>

          {/* Total Credit */}
          <div className="card" style={{ padding: '0.9rem 1.25rem' }}>
            <div style={{ fontSize: '0.75rem', color: '#047857', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Credit
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#047857', marginTop: '0.2rem' }}>
              ₹{formatCurrency(reportData.totals?.totalCredit)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#059669', marginTop: '0.15rem' }}>
              Total posted credit entries
            </div>
          </div>

          {/* Closing Balance */}
          <div className="card" style={{ padding: '0.9rem 1.25rem', borderLeft: '4px solid #2563eb' }}>
            <div style={{ fontSize: '0.75rem', color: '#1e40af', fontWeight: 600, textTransform: 'uppercase' }}>
              Closing Balance
            </div>
            <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#1e40af', marginTop: '0.2rem' }}>
              ₹{formatCurrency(closeAmt)}
              <span
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  marginLeft: '0.35rem',
                  color: closeType === 'Dr' ? '#b91c1c' : '#047857',
                }}
              >
                {closeType}
              </span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.15rem' }}>
              Net closing position as of period end
            </div>
          </div>
        </div>
      )}

      {/* Main Table / Ledger Statement */}
      {loadingReport ? (
        <LoadingState message="Generating Ledger Statement..." />
      ) : error ? (
        <div
          className="card"
          style={{
            padding: '2rem',
            textAlign: 'center',
            color: '#b91c1c',
            border: '1px solid #fecaca',
            background: '#fef2f2',
          }}
        >
          <AlertCircle size={32} style={{ margin: '0 auto 0.5rem' }} />
          <div style={{ fontWeight: 700 }}>Error loading Ledger Report</div>
          <div style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>{error}</div>
        </div>
      ) : !selectedLedgerId ? (
        <div
          className="card"
          style={{
            padding: '3rem 2rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <BookOpen size={48} color="#94a3b8" />
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>
            Select a Ledger Account
          </div>
          <p style={{ fontSize: '0.85rem', color: '#64748b', maxWidth: '420px', margin: 0 }}>
            Choose a ledger from the dropdown above to view its complete date-wise transaction ledger statement.
          </p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          {/* Printable Report Title Strip */}
          <div
            style={{
              padding: '1rem 1.25rem',
              background: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.5rem',
            }}
          >
            <div>
              <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                {ledgerMeta?.name || 'Ledger Account'}
              </h2>
              <div style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '2px' }}>
                Under: <strong style={{ color: '#334155' }}>{groupMeta?.name || 'General'}</strong> ({groupMeta?.nature || 'Account'})
                {ledgerMeta?.code ? ` • Code: ${ledgerMeta.code}` : ''}
              </div>
            </div>

            <div style={{ fontSize: '0.82rem', color: '#475569', fontWeight: 600 }}>
              Period: <span style={{ color: '#0f172a' }}>{periodLabel}</span>
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', width: '110px', fontWeight: 700 }}>
                  Date
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', fontWeight: 700 }}>
                  Particulars / Counter Ledger
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', width: '130px', fontWeight: 700 }}>
                  Voucher Type
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', width: '140px', fontWeight: 700 }}>
                  Voucher No.
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', width: '130px', textAlign: 'right', fontWeight: 700 }}>
                  Debit (₹)
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', width: '130px', textAlign: 'right', fontWeight: 700 }}>
                  Credit (₹)
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', width: '150px', textAlign: 'right', fontWeight: 700 }}>
                  Running Balance
                </th>
                <th style={{ padding: '0.75rem 0.85rem', fontSize: '0.75rem', color: '#475569', width: '70px', textAlign: 'center', fontWeight: 700 }}>
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {/* Row 1: Opening Balance Row */}
              <tr
                style={{
                  background: '#f8fafc',
                  borderBottom: '1px solid #e2e8f0',
                  fontWeight: 600,
                }}
              >
                <td style={{ padding: '0.75rem 0.85rem', fontSize: '0.82rem', color: '#94a3b8', textAlign: 'center' }}>
                  —
                </td>
                <td style={{ padding: '0.75rem 0.85rem', fontSize: '0.86rem', color: '#0f172a' }}>
                  <strong>Opening Balance</strong>
                </td>
                <td style={{ padding: '0.75rem 0.85rem', color: '#94a3b8', fontSize: '0.82rem', textAlign: 'center' }}>
                  —
                </td>
                <td style={{ padding: '0.75rem 0.85rem', color: '#94a3b8', fontSize: '0.82rem', textAlign: 'center' }}>
                  —
                </td>
                <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#94a3b8', fontSize: '0.82rem' }}>
                  —
                </td>
                <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#94a3b8', fontSize: '0.82rem' }}>
                  —
                </td>
                <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>
                  ₹{formatCurrency(openAmt)}{' '}
                  <span
                    style={{
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: openType === 'Dr' ? '#b91c1c' : '#047857',
                    }}
                  >
                    {openType}
                  </span>
                </td>
                <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.82rem' }}>
                  —
                </td>
              </tr>

              {/* Transactions Rows */}
              {(reportData?.transactions || []).map((t, idx) => {
                const category = t.voucherType?.category || 'Journal';
                const catStyle = CATEGORY_STYLES[category] || { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };

                return (
                  <tr
                    key={t._id}
                    style={{
                      borderBottom: '1px solid #f1f5f9',
                      background: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                      transition: 'background 0.15s ease',
                    }}
                  >
                    {/* Date */}
                    <td style={{ padding: '0.75rem 0.85rem', fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                      {formatDisplayDate(t.date)}
                    </td>

                    {/* Particulars */}
                    <td style={{ padding: '0.75rem 0.85rem' }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 600, color: '#0f172a' }}>
                        {t.particulars}
                      </div>
                      {t.narration && (
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: '#94a3b8',
                            fontStyle: 'italic',
                            marginTop: '2px',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            maxWidth: '380px',
                          }}
                          title={t.narration}
                        >
                          {t.narration}
                        </div>
                      )}
                    </td>

                    {/* Voucher Type */}
                    <td style={{ padding: '0.75rem 0.85rem' }}>
                      <span
                        style={{
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          padding: '0.2rem 0.5rem',
                          borderRadius: '4px',
                          background: catStyle.bg,
                          color: catStyle.text,
                          border: `1px solid ${catStyle.border}`,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {t.voucherType?.name || category}
                      </span>
                    </td>

                    {/* Voucher Number */}
                    <td style={{ padding: '0.75rem 0.85rem' }}>
                      <span
                        onClick={() => handleOpenVoucher(t._id)}
                        style={{
                          fontSize: '0.85rem',
                          fontWeight: 700,
                          color: '#2563eb',
                          cursor: 'pointer',
                        }}
                        title="Click to view voucher details"
                      >
                        {t.voucherNumber}
                      </span>
                      {t.referenceNumber && (
                        <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                          Ref: {t.referenceNumber}
                        </div>
                      )}
                    </td>

                    {/* Debit */}
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontSize: '0.88rem', fontWeight: t.debit > 0 ? 700 : 400, color: t.debit > 0 ? '#0f172a' : '#94a3b8' }}>
                      {t.debit > 0 ? `₹${formatCurrency(t.debit)}` : '-'}
                    </td>

                    {/* Credit */}
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontSize: '0.88rem', fontWeight: t.credit > 0 ? 700 : 400, color: t.credit > 0 ? '#0f172a' : '#94a3b8' }}>
                      {t.credit > 0 ? `₹${formatCurrency(t.credit)}` : '-'}
                    </td>

                    {/* Running Balance */}
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>
                      ₹{formatCurrency(t.runningBalance)}{' '}
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: t.runningBalanceType === 'Dr' ? '#b91c1c' : '#047857',
                        }}
                      >
                        {t.runningBalanceType}
                      </span>
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center' }}>
                      <button
                        type="button"
                        onClick={() => handleOpenVoucher(t._id)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#64748b',
                          cursor: 'pointer',
                          padding: '0.25rem',
                        }}
                        title="View Voucher"
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {/* Empty transactions message if no movements */}
              {(reportData?.transactions || []).length === 0 && (
                <tr>
                  <td colSpan={8} style={{ padding: '2rem 1rem', textAlign: 'center', color: '#64748b', fontSize: '0.85rem' }}>
                    No posted voucher transactions recorded for this ledger within the selected period.
                  </td>
                </tr>
              )}
            </tbody>

            {/* Total / Closing Balance Footer */}
            <tfoot>
              {/* Movements Total */}
              <tr
                style={{
                  background: '#f8fafc',
                  borderTop: '2px solid #cbd5e1',
                  fontWeight: 700,
                  fontSize: '0.88rem',
                }}
              >
                <td style={{ padding: '0.75rem 0.85rem', textAlign: 'center', color: '#94a3b8' }}>—</td>
                <td colSpan={3} style={{ padding: '0.75rem 0.85rem', color: '#334155' }}>
                  Total Movements in Period ({reportData?.totals?.totalTransactions || 0} vouchers)
                </td>
                <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#b91c1c' }}>
                  ₹{formatCurrency(reportData?.totals?.totalDebit)}
                </td>
                <td style={{ padding: '0.75rem 0.85rem', textAlign: 'right', color: '#047857' }}>
                  ₹{formatCurrency(reportData?.totals?.totalCredit)}
                </td>
                <td colSpan={2}></td>
              </tr>

              {/* Closing Balance Row */}
              <tr
                style={{
                  background: '#f1f5f9',
                  borderTop: '1px solid #cbd5e1',
                  fontWeight: 800,
                  fontSize: '0.92rem',
                }}
              >
                <td style={{ padding: '0.85rem', textAlign: 'center', color: '#94a3b8' }}>—</td>
                <td colSpan={3} style={{ padding: '0.85rem 0.85rem', color: '#0f172a' }}>
                  Closing Balance as of{' '}
                  {reportData?.period?.toDate ? formatDisplayDate(reportData.period.toDate) : 'Period End'}
                </td>
                <td colSpan={2}></td>
                <td style={{ padding: '0.85rem 0.85rem', textAlign: 'right', color: '#1e40af' }}>
                  ₹{formatCurrency(closeAmt)}{' '}
                  <span
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: closeType === 'Dr' ? '#b91c1c' : '#047857',
                    }}
                  >
                    {closeType}
                  </span>
                </td>
                <td style={{ padding: '0.85rem', textAlign: 'center', color: '#94a3b8' }}>—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {/* Reusable Voucher Details Modal */}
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
          canPost={canCreateVoucher}
          canCancel={canCancelVoucher}
          canUpdate={canUpdateVoucher}
          onStatusChanged={() => {
            fetchReport();
          }}
        />
      )}
    </div>
  );
}

