import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getCashFlowReport } from '../../api/reports.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import Modal from '../../components/common/Modal.jsx';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Printer,
  Download,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Eye,
  FileText,
  Search,
  ArrowUpRight,
  ArrowDownLeft,
  DollarSign,
  Layers,
  Landmark,
  Wallet,
  ShieldCheck,
  ChevronRight,
  ChevronDown,
} from 'lucide-react';

function formatCurrency(val, symbol = '₹') {
  const num = Number(val || 0);
  const formatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${num < 0 ? '-' : ''}${symbol}${formatted}`;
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

export default function CashFlowPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Filters
  const [fromDate, setFromDate] = useState(() => {
    if (searchParams.get('fromDate')) return searchParams.get('fromDate');
    const now = new Date();
    const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return `${y}-04-01`;
  });

  const [toDate, setToDate] = useState(() => {
    if (searchParams.get('toDate')) return searchParams.get('toDate');
    return new Date().toISOString().split('T')[0];
  });

  const [preset, setPreset] = useState('this_fy');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

  // Drilldown modal state
  const [drilldownItem, setDrilldownItem] = useState(null);
  const [drilldownSearch, setDrilldownSearch] = useState('');

  // Apply preset dates
  const handlePresetChange = (selectedPreset) => {
    setPreset(selectedPreset);
    const now = new Date();
    const currentYear = now.getFullYear();
    const fyStartYear = now.getMonth() >= 3 ? currentYear : currentYear - 1;

    if (selectedPreset === 'this_fy') {
      setFromDate(`${fyStartYear}-04-01`);
      setToDate(new Date().toISOString().split('T')[0]);
    } else if (selectedPreset === 'full_fy') {
      setFromDate(`${fyStartYear}-04-01`);
      setToDate(`${fyStartYear + 1}-03-31`);
    } else if (selectedPreset === 'prev_fy') {
      setFromDate(`${fyStartYear - 1}-04-01`);
      setToDate(`${fyStartYear}-03-31`);
    } else if (selectedPreset === 'this_month') {
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
      const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];
      setFromDate(monthStart);
      setToDate(monthEnd);
    } else if (selectedPreset === 'this_quarter') {
      const q = Math.floor(now.getMonth() / 3);
      const qStart = new Date(now.getFullYear(), q * 3, 1).toISOString().split('T')[0];
      const qEnd = new Date(now.getFullYear(), (q + 1) * 3, 0).toISOString().split('T')[0];
      setFromDate(qStart);
      setToDate(qEnd);
    }
  };

  // Fetch report
  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setLoading(true);
      setError(null);
      const res = await getCashFlowReport(selectedCompany._id, { fromDate, toDate });
      const report = res.data || res;
      setData(report);
    } catch (err) {
      setError(err.message || 'Failed to generate Cash Flow Statement.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const currencySymbol = data?.company?.currencySymbol || selectedCompany?.currencySymbol || '₹';

  // Export to CSV
  const handleExportCSV = () => {
    if (!data) return;

    const rows = [
      ['Cash Flow Statement (Direct Method)'],
      ['Company', data.company.name],
      ['Period', `${data.period.fromDate} to ${data.period.toDate}`],
      [''],
      ['Particulars', 'Amount'],
      ['Opening Cash & Cash Equivalents', data.summary.openingCashBankBalance],
      [''],
      ['A. CASH FLOW FROM OPERATING ACTIVITIES'],
      ...data.operatingActivities.items.map((i) => [i.label, i.type === 'Outflow' ? -i.amount : i.amount]),
      ['Net Cash from Operating Activities', data.operatingActivities.netAmount],
      [''],
      ['B. CASH FLOW FROM INVESTING ACTIVITIES'],
      ...data.investingActivities.items.map((i) => [i.label, i.type === 'Outflow' ? -i.amount : i.amount]),
      ['Net Cash from Investing Activities', data.investingActivities.netAmount],
      [''],
      ['C. CASH FLOW FROM FINANCING ACTIVITIES'],
      ...data.financingActivities.items.map((i) => [i.label, i.type === 'Outflow' ? -i.amount : i.amount]),
      ['Net Cash from Financing Activities', data.financingActivities.netAmount],
      [''],
      ['Net Increase / (Decrease) in Cash', data.summary.netIncreaseInCash],
      ['Closing Cash & Cash Equivalents', data.summary.closingCashBankBalance],
      [''],
      ['CASH & BANK LEDGER RECONCILIATION'],
      ['Ledger Name', 'Type', 'Opening Balance', 'Total Inflows (Dr)', 'Total Outflows (Cr)', 'Closing Balance'],
      ...(data.ledgerReconciliation || []).map((l) => [
        l.ledgerName,
        l.accountType,
        l.openingBalance,
        l.totalInflows,
        l.totalOutflows,
        l.closingBalance,
      ]),
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Cash_Flow_Statement_${data.period.fromDate}_${data.period.toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Filtered drilldown vouchers
  const filteredDrilldownVouchers = useMemo(() => {
    if (!drilldownItem?.vouchers) return [];
    if (!drilldownSearch.trim()) return drilldownItem.vouchers;
    const q = drilldownSearch.toLowerCase();
    return drilldownItem.vouchers.filter(
      (v) =>
        (v.voucherNumber || '').toLowerCase().includes(q) ||
        (v.counterLedgerName || '').toLowerCase().includes(q) ||
        (v.cashBankLedgerName || '').toLowerCase().includes(q) ||
        (v.narration || '').toLowerCase().includes(q)
    );
  }, [drilldownItem, drilldownSearch]);

  return (
    <div className="page-container" style={{ padding: '1.25rem', maxWidth: '1280px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Cash Flow Statement
            </h1>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, padding: '0.15rem 0.5rem', borderRadius: '4px', backgroundColor: '#e0f2fe', color: '#0369a1' }}>
              Direct Method
            </span>
          </div>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            Operating, investing, and financing cash flows generated from posted double-entry accounting vouchers.
          </p>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={fetchReport}
            className="btn btn-secondary"
            title="Refresh Report"
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.825rem' }}
          >
            <RotateCcw size={14} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.825rem' }}
          >
            <Printer size={14} />
            <span>Print</span>
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={!data}
            className="btn btn-secondary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', padding: '0.45rem 0.75rem', fontSize: '0.825rem' }}
          >
            <Download size={14} />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div
        className="card"
        style={{
          padding: '0.75rem 1rem',
          marginBottom: '1.25rem',
          backgroundColor: '#ffffff',
          borderRadius: '8px',
          border: '1px solid #e2e8f0',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>Period:</span>
          {['this_fy', 'full_fy', 'this_quarter', 'this_month'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handlePresetChange(p)}
              style={{
                fontSize: '0.78rem',
                fontWeight: preset === p ? 600 : 500,
                padding: '0.3rem 0.65rem',
                borderRadius: '6px',
                border: '1px solid',
                borderColor: preset === p ? '#2563eb' : '#cbd5e1',
                backgroundColor: preset === p ? '#eff6ff' : '#ffffff',
                color: preset === p ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
              }}
            >
              {p === 'this_fy' && 'Current FY (YTD)'}
              {p === 'full_fy' && 'Full FY'}
              {p === 'this_quarter' && 'This Quarter'}
              {p === 'this_month' && 'This Month'}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>From:</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setPreset('custom');
                setFromDate(e.target.value);
              }}
              style={{
                fontSize: '0.8rem',
                padding: '0.3rem 0.5rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
              }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.75rem', color: '#64748b' }}>To:</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setPreset('custom');
                setToDate(e.target.value);
              }}
              style={{
                fontSize: '0.8rem',
                padding: '0.3rem 0.5rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
              }}
            />
          </div>
        </div>
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {loading && <LoadingState message="Calculating direct cash flows from posted vouchers..." />}

      {!loading && data && (
        <>
          {/* Key Metric KPI Cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '0.85rem',
              marginBottom: '1.25rem',
            }}
          >
            {/* Opening Cash */}
            <div className="card" style={{ padding: '0.85rem 1rem', borderLeft: '4px solid #64748b' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                Opening Cash & Bank
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginTop: '0.25rem' }}>
                {formatCurrency(data.summary.openingCashBankBalance, currencySymbol)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                As of {formatDate(data.period.fromDate)}
              </div>
            </div>

            {/* Operating Flow */}
            <div className="card" style={{ padding: '0.85rem 1rem', borderLeft: `4px solid ${data.summary.netOperatingCashFlow >= 0 ? '#10b981' : '#ef4444'}` }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                Operating Activities
              </div>
              <div
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  color: data.summary.netOperatingCashFlow >= 0 ? '#059669' : '#dc2626',
                  marginTop: '0.25rem',
                }}
              >
                {formatCurrency(data.summary.netOperatingCashFlow, currencySymbol)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                Customers, suppliers & expenses
              </div>
            </div>

            {/* Investing Flow */}
            <div className="card" style={{ padding: '0.85rem 1rem', borderLeft: `4px solid ${data.summary.netInvestingCashFlow >= 0 ? '#3b82f6' : '#8b5cf6'}` }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                Investing Activities
              </div>
              <div
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  color: data.summary.netInvestingCashFlow >= 0 ? '#2563eb' : '#6b21a8',
                  marginTop: '0.25rem',
                }}
              >
                {formatCurrency(data.summary.netInvestingCashFlow, currencySymbol)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                Fixed assets & investments
              </div>
            </div>

            {/* Financing Flow */}
            <div className="card" style={{ padding: '0.85rem 1rem', borderLeft: `4px solid ${data.summary.netFinancingCashFlow >= 0 ? '#f59e0b' : '#64748b'}` }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                Financing Activities
              </div>
              <div
                style={{
                  fontSize: '1.25rem',
                  fontWeight: 700,
                  color: data.summary.netFinancingCashFlow >= 0 ? '#d97706' : '#475569',
                  marginTop: '0.25rem',
                }}
              >
                {formatCurrency(data.summary.netFinancingCashFlow, currencySymbol)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                Loans & equity capital
              </div>
            </div>

            {/* Closing Cash */}
            <div className="card" style={{ padding: '0.85rem 1rem', borderLeft: '4px solid #2563eb', backgroundColor: '#f8fafc' }}>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                Closing Cash & Bank
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1e40af', marginTop: '0.25rem' }}>
                {formatCurrency(data.summary.closingCashBankBalance, currencySymbol)}
              </div>
              <div style={{ fontSize: '0.72rem', color: '#059669', display: 'flex', alignItems: 'center', gap: '0.25rem', marginTop: '0.2rem' }}>
                <CheckCircle2 size={12} />
                <span>Reconciled with GL</span>
              </div>
            </div>
          </div>

          {/* Direct Method Statement Table */}
          <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: '1.5rem', border: '1px solid #e2e8f0' }}>
            <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: '#0f172a', margin: 0 }}>
                  Statement of Cash Flows (Direct Method)
                </h3>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  For the period {formatDate(data.period.fromDate)} to {formatDate(data.period.toDate)}
                </span>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span>Internal Contra Transfers: <strong>{data.summary.internalTransfersCount}</strong></span>
                <span>(Excluded to avoid double counting)</span>
              </div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                  <th style={{ textAlign: 'left', padding: '0.65rem 1.25rem', fontWeight: 600, color: '#334155' }}>Particulars</th>
                  <th style={{ textAlign: 'center', padding: '0.65rem 1rem', fontWeight: 600, color: '#334155', width: '120px' }}>Nature</th>
                  <th style={{ textAlign: 'center', padding: '0.65rem 1rem', fontWeight: 600, color: '#334155', width: '100px' }}>Vouchers</th>
                  <th style={{ textAlign: 'right', padding: '0.65rem 1.25rem', fontWeight: 600, color: '#334155', width: '180px' }}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {/* SECTION A: OPERATING */}
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #e2e8f0', borderBottom: '1px solid #e2e8f0' }}>
                  <td colSpan={4} style={{ padding: '0.65rem 1.25rem', fontWeight: 700, color: '#0f172a' }}>
                    A. Cash Flow from Operating Activities
                  </td>
                </tr>
                {data.operatingActivities.items.map((item) => (
                  <tr key={item.code} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.65rem 1.25rem', paddingLeft: '2.25rem', color: '#1e293b' }}>
                      {item.label}
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.65rem 1rem' }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '0.15rem 0.4rem',
                          borderRadius: '4px',
                          backgroundColor: item.type === 'Inflow' ? '#ecfdf5' : '#fef2f2',
                          color: item.type === 'Inflow' ? '#047857' : '#b91c1c',
                        }}
                      >
                        {item.type}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.65rem 1rem' }}>
                      {item.vouchersCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => setDrilldownItem(item)}
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            border: '1px solid #cbd5e1',
                            backgroundColor: '#f8fafc',
                            cursor: 'pointer',
                            color: '#2563eb',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                          }}
                        >
                          <Eye size={12} />
                          <span>{item.vouchersCount}</span>
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>-</span>
                      )}
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        padding: '0.65rem 1.25rem',
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        color: item.type === 'Outflow' ? '#dc2626' : '#059669',
                      }}
                    >
                      {item.type === 'Outflow' ? `(${formatCurrency(item.amount, currencySymbol)})` : formatCurrency(item.amount, currencySymbol)}
                    </td>
                  </tr>
                ))}
                {/* Operating Net */}
                <tr style={{ backgroundColor: '#f0fdf4', borderTop: '1px solid #bbf7d0', borderBottom: '2px solid #cbd5e1' }}>
                  <td colSpan={3} style={{ padding: '0.65rem 1.25rem', fontWeight: 600, color: '#166534' }}>
                    Net Cash Flow from Operating Activities (A)
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      padding: '0.65rem 1.25rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: data.operatingActivities.netAmount >= 0 ? '#166534' : '#dc2626',
                    }}
                  >
                    {formatCurrency(data.operatingActivities.netAmount, currencySymbol)}
                  </td>
                </tr>

                {/* SECTION B: INVESTING */}
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <td colSpan={4} style={{ padding: '0.65rem 1.25rem', fontWeight: 700, color: '#0f172a' }}>
                    B. Cash Flow from Investing Activities
                  </td>
                </tr>
                {data.investingActivities.items.map((item) => (
                  <tr key={item.code} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.65rem 1.25rem', paddingLeft: '2.25rem', color: '#1e293b' }}>
                      {item.label}
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.65rem 1rem' }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '0.15rem 0.4rem',
                          borderRadius: '4px',
                          backgroundColor: item.type === 'Inflow' ? '#ecfdf5' : '#fef2f2',
                          color: item.type === 'Inflow' ? '#047857' : '#b91c1c',
                        }}
                      >
                        {item.type}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.65rem 1rem' }}>
                      {item.vouchersCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => setDrilldownItem(item)}
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            border: '1px solid #cbd5e1',
                            backgroundColor: '#f8fafc',
                            cursor: 'pointer',
                            color: '#2563eb',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                          }}
                        >
                          <Eye size={12} />
                          <span>{item.vouchersCount}</span>
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>-</span>
                      )}
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        padding: '0.65rem 1.25rem',
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        color: item.type === 'Outflow' ? '#dc2626' : '#059669',
                      }}
                    >
                      {item.type === 'Outflow' ? `(${formatCurrency(item.amount, currencySymbol)})` : formatCurrency(item.amount, currencySymbol)}
                    </td>
                  </tr>
                ))}
                {/* Investing Net */}
                <tr style={{ backgroundColor: '#eff6ff', borderTop: '1px solid #bfdbfe', borderBottom: '2px solid #cbd5e1' }}>
                  <td colSpan={3} style={{ padding: '0.65rem 1.25rem', fontWeight: 600, color: '#1e40af' }}>
                    Net Cash Flow from Investing Activities (B)
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      padding: '0.65rem 1.25rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: data.investingActivities.netAmount >= 0 ? '#1e40af' : '#dc2626',
                    }}
                  >
                    {formatCurrency(data.investingActivities.netAmount, currencySymbol)}
                  </td>
                </tr>

                {/* SECTION C: FINANCING */}
                <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                  <td colSpan={4} style={{ padding: '0.65rem 1.25rem', fontWeight: 700, color: '#0f172a' }}>
                    C. Cash Flow from Financing Activities
                  </td>
                </tr>
                {data.financingActivities.items.map((item) => (
                  <tr key={item.code} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: '0.65rem 1.25rem', paddingLeft: '2.25rem', color: '#1e293b' }}>
                      {item.label}
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.65rem 1rem' }}>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '0.15rem 0.4rem',
                          borderRadius: '4px',
                          backgroundColor: item.type === 'Inflow' ? '#ecfdf5' : '#fef2f2',
                          color: item.type === 'Inflow' ? '#047857' : '#b91c1c',
                        }}
                      >
                        {item.type}
                      </span>
                    </td>
                    <td style={{ textAlign: 'center', padding: '0.65rem 1rem' }}>
                      {item.vouchersCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => setDrilldownItem(item)}
                          style={{
                            fontSize: '0.75rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            border: '1px solid #cbd5e1',
                            backgroundColor: '#f8fafc',
                            cursor: 'pointer',
                            color: '#2563eb',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem',
                          }}
                        >
                          <Eye size={12} />
                          <span>{item.vouchersCount}</span>
                        </button>
                      ) : (
                        <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>-</span>
                      )}
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        padding: '0.65rem 1.25rem',
                        fontWeight: 500,
                        fontVariantNumeric: 'tabular-nums',
                        color: item.type === 'Outflow' ? '#dc2626' : '#059669',
                      }}
                    >
                      {item.type === 'Outflow' ? `(${formatCurrency(item.amount, currencySymbol)})` : formatCurrency(item.amount, currencySymbol)}
                    </td>
                  </tr>
                ))}
                {/* Financing Net */}
                <tr style={{ backgroundColor: '#fffbeb', borderTop: '1px solid #fde68a', borderBottom: '2px solid #cbd5e1' }}>
                  <td colSpan={3} style={{ padding: '0.65rem 1.25rem', fontWeight: 600, color: '#92400e' }}>
                    Net Cash Flow from Financing Activities (C)
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      padding: '0.65rem 1.25rem',
                      fontWeight: 700,
                      fontVariantNumeric: 'tabular-nums',
                      color: data.financingActivities.netAmount >= 0 ? '#92400e' : '#dc2626',
                    }}
                  >
                    {formatCurrency(data.financingActivities.netAmount, currencySymbol)}
                  </td>
                </tr>

                {/* NET SUMMARY LINES */}
                <tr style={{ backgroundColor: '#f1f5f9', borderTop: '2px solid #94a3b8' }}>
                  <td colSpan={3} style={{ padding: '0.75rem 1.25rem', fontWeight: 700, color: '#0f172a' }}>
                    Net Increase / (Decrease) in Cash and Cash Equivalents (A + B + C)
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      padding: '0.75rem 1.25rem',
                      fontWeight: 700,
                      fontSize: '0.95rem',
                      fontVariantNumeric: 'tabular-nums',
                      color: data.summary.netIncreaseInCash >= 0 ? '#059669' : '#dc2626',
                    }}
                  >
                    {formatCurrency(data.summary.netIncreaseInCash, currencySymbol)}
                  </td>
                </tr>
                <tr>
                  <td colSpan={3} style={{ padding: '0.65rem 1.25rem', color: '#475569', fontWeight: 500 }}>
                    Opening Cash & Cash Equivalents (as of {formatDate(data.period.fromDate)})
                  </td>
                  <td style={{ textAlign: 'right', padding: '0.65rem 1.25rem', fontVariantNumeric: 'tabular-nums', color: '#334155', fontWeight: 600 }}>
                    {formatCurrency(data.summary.openingCashBankBalance, currencySymbol)}
                  </td>
                </tr>
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #0f172a', borderBottom: '3px double #0f172a' }}>
                  <td colSpan={3} style={{ padding: '0.85rem 1.25rem', fontWeight: 800, color: '#0f172a', fontSize: '0.95rem' }}>
                    Closing Cash & Cash Equivalents (as of {formatDate(data.period.toDate)})
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      padding: '0.85rem 1.25rem',
                      fontWeight: 800,
                      fontSize: '1.05rem',
                      fontVariantNumeric: 'tabular-nums',
                      color: '#0f172a',
                    }}
                  >
                    {formatCurrency(data.summary.closingCashBankBalance, currencySymbol)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Cash & Bank Ledger Reconciliation Section */}
          <div className="card" style={{ padding: '1.25rem', border: '1px solid #e2e8f0', borderRadius: '8px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h4 style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0f172a', margin: 0 }}>
                  Cash & Bank Accounts General Ledger Reconciliation
                </h4>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                  Verification of opening balances, period debits (inflows), period credits (outflows), and closing balances.
                </p>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.3rem 0.65rem',
                  borderRadius: '20px',
                  backgroundColor: data.summary.isReconciled ? '#ecfdf5' : '#fef2f2',
                  color: data.summary.isReconciled ? '#047857' : '#b91c1c',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                }}
              >
                {data.summary.isReconciled ? (
                  <>
                    <CheckCircle2 size={14} />
                    <span>Closing Balances Reconciled 100% with General Ledger</span>
                  </>
                ) : (
                  <>
                    <AlertCircle size={14} />
                    <span>Reconciliation Variance Detected</span>
                  </>
                )}
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem', color: '#475569' }}>Ledger Name</th>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem', color: '#475569', width: '90px' }}>Type</th>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem', color: '#475569', width: '140px' }}>Group</th>
                    <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem', color: '#475569' }}>Opening Balance</th>
                    <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem', color: '#475569' }}>Inflows (Dr)</th>
                    <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem', color: '#475569' }}>Outflows (Cr)</th>
                    <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem', color: '#475569' }}>Closing Balance</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.ledgerReconciliation || []).map((l) => (
                    <tr key={l.ledgerId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#1e293b' }}>
                        {l.ledgerName}
                      </td>
                      <td style={{ padding: '0.5rem 0.75rem' }}>
                        <span
                          style={{
                            fontSize: '0.7rem',
                            padding: '0.1rem 0.35rem',
                            borderRadius: '3px',
                            backgroundColor: l.accountType === 'Bank' ? '#eff6ff' : '#f0fdf4',
                            color: l.accountType === 'Bank' ? '#1d4ed8' : '#15803d',
                          }}
                        >
                          {l.accountType}
                        </span>
                      </td>
                      <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>{l.groupName}</td>
                      <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>
                        {formatCurrency(l.openingBalance, currencySymbol)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums', color: '#059669' }}>
                        {formatCurrency(l.totalInflows, currencySymbol)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums', color: '#dc2626' }}>
                        {formatCurrency(l.totalOutflows, currencySymbol)}
                      </td>
                      <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>
                        {formatCurrency(l.closingBalance, currencySymbol)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Drilldown Modal */}
      {drilldownItem && (
        <Modal
          isOpen={Boolean(drilldownItem)}
          onClose={() => {
            setDrilldownItem(null);
            setDrilldownSearch('');
          }}
          title={`Source Vouchers Drill-Down: ${drilldownItem.label}`}
          size="large"
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ fontSize: '0.825rem', color: '#64748b' }}>
                Showing <strong>{filteredDrilldownVouchers.length}</strong> source voucher entries totalling{' '}
                <strong style={{ color: '#0f172a' }}>{formatCurrency(drilldownItem.amount, currencySymbol)}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', width: '220px' }}>
                <Search size={14} style={{ color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Filter vouchers..."
                  value={drilldownSearch}
                  onChange={(e) => setDrilldownSearch(e.target.value)}
                  style={{
                    width: '100%',
                    fontSize: '0.8rem',
                    padding: '0.3rem 0.5rem',
                    borderRadius: '4px',
                    border: '1px solid #cbd5e1',
                  }}
                />
              </div>
            </div>

            <div style={{ maxHeight: '420px', overflowY: 'auto', border: '1px solid #e2e8f0', borderRadius: '6px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #cbd5e1', position: 'sticky', top: 0 }}>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Date</th>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Voucher No</th>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Type</th>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Counter Ledger</th>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Cash/Bank Account</th>
                    <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Amount</th>
                    <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Narration</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredDrilldownVouchers.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '1.5rem', color: '#94a3b8' }}>
                        No vouchers match the filter.
                      </td>
                    </tr>
                  ) : (
                    filteredDrilldownVouchers.map((v, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '0.5rem 0.75rem', whiteSpace: 'nowrap' }}>{formatDate(v.date)}</td>
                        <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#2563eb' }}>
                          {v.voucherNumber}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>{v.voucherType}</td>
                        <td style={{ padding: '0.5rem 0.75rem', fontWeight: 500, color: '#1e293b' }}>
                          {v.counterLedgerName}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', color: '#475569' }}>{v.cashBankLedgerName}</td>
                        <td
                          style={{
                            textAlign: 'right',
                            padding: '0.5rem 0.75rem',
                            fontWeight: 600,
                            fontVariantNumeric: 'tabular-nums',
                            color: v.flowType === 'Outflow' ? '#dc2626' : '#059669',
                          }}
                        >
                          {formatCurrency(v.amount, currencySymbol)}
                        </td>
                        <td style={{ padding: '0.5rem 0.75rem', color: '#64748b', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {v.narration || '-'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setDrilldownItem(null);
                  setDrilldownSearch('');
                }}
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

