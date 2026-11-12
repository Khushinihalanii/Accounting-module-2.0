import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getGstReport } from '../../api/reports.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import {
  FileSpreadsheet,
  Calendar,
  Printer,
  Download,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  FileText,
  Search,
  ArrowUpRight,
  ArrowDownLeft,
  DollarSign,
  Layers,
  Scale,
  Building2,
  TrendingUp,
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

export default function GstReportsPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams] = useSearchParams();

  // Active Tab: 'overview' | 'gstr1' | 'gstr2' | 'duties-taxes'
  const [activeTab, setActiveTab] = useState('overview');

  // Filters
  const [fromDate, setFromDate] = useState(() => {
    const now = new Date();
    const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return `${y}-04-01`;
  });

  const [toDate, setToDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [preset, setPreset] = useState('this_fy');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState(null);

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

  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id) return;
    try {
      setLoading(true);
      setError(null);
      const res = await getGstReport(selectedCompany._id, { fromDate, toDate });
      const report = res.data || res;
      setData(report);
    } catch (err) {
      setError(err.message || 'Failed to generate GST Report.');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const currencySymbol = data?.company?.currencySymbol || '₹';

  // Export to CSV
  const handleExportCSV = () => {
    if (!data) return;
    let rows = [];
    if (activeTab === 'gstr1') {
      rows = [
        ['GSTR-1 Outward Supplies Report'],
        ['Company', data.company.name],
        ['GSTIN', data.company.gstin],
        ['Period', `${data.period.fromDate} to ${data.period.toDate}`],
        [''],
        ['Date', 'Voucher No', 'Party Name', 'Party GSTIN', 'Supply Type', 'Taxable Amount', 'CGST', 'SGST', 'IGST', 'Total Tax', 'Invoice Value'],
        ...(data.gstr1?.vouchers || []).map((v) => [
          v.date,
          v.voucherNumber,
          v.partyName,
          v.gstin,
          v.supplyType,
          v.taxableAmount,
          v.cgst,
          v.sgst,
          v.igst,
          v.totalTax,
          v.totalInvoiceValue,
        ]),
      ];
    } else {
      rows = [
        ['GST Tax Liability & Inward Supplies Summary'],
        ['Company', data.company.name],
        ['Period', `${data.period.fromDate} to ${data.period.toDate}`],
        ['Total Output GST', data.taxLiabilitySummary?.totalOutputTax],
        ['Total Input Tax Credit (ITC)', data.taxLiabilitySummary?.totalInputTaxCredit],
        ['Net GST Payable', data.taxLiabilitySummary?.netPayable],
      ];
    }

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `GST_Report_${activeTab}_${data.period.fromDate}_${data.period.toDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="page-container" style={{ padding: '1.25rem', maxWidth: '1280px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <h1 style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              GST Reports & Statutory Statements
            </h1>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, padding: '0.15rem 0.5rem', borderRadius: '4px', backgroundColor: '#ecfdf5', color: '#047857' }}>
              Statutory Return
            </span>
          </div>
          <p style={{ margin: '0.25rem 0 0', fontSize: '0.85rem', color: '#64748b' }}>
            GST output liability, input tax credits (ITC), GSTR-1 outward register, and duties ledger balances.
          </p>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            onClick={fetchReport}
            className="btn btn-secondary"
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
          marginBottom: '1rem',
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
              style={{ fontSize: '0.8rem', padding: '0.3rem 0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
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
              style={{ fontSize: '0.8rem', padding: '0.3rem 0.5rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
            />
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.35rem', borderBottom: '1px solid #e2e8f0', marginBottom: '1.25rem' }}>
        {[
          { key: 'overview', label: 'Tax Liability & Summary' },
          { key: 'gstr1', label: 'GSTR-1 (Outward / Sales)' },
          { key: 'gstr2', label: 'GSTR-2 / 3B (Inward / ITC)' },
          { key: 'duties-taxes', label: 'Duties & Taxes Accounts' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            style={{
              padding: '0.55rem 1rem',
              fontSize: '0.85rem',
              fontWeight: activeTab === tab.key ? 600 : 500,
              color: activeTab === tab.key ? '#2563eb' : '#64748b',
              border: 'none',
              borderBottom: activeTab === tab.key ? '2px solid #2563eb' : '2px solid transparent',
              background: 'transparent',
              cursor: 'pointer',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {loading && <LoadingState message="Calculating GST outward and inward statutory returns..." />}

      {!loading && data && (
        <>
          {/* TAB 1: OVERVIEW */}
          {activeTab === 'overview' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                <div className="card" style={{ padding: '1rem', borderLeft: '4px solid #ef4444' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                    Total Output GST (Sales)
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#b91c1c', marginTop: '0.35rem' }}>
                    {formatCurrency(data.taxLiabilitySummary?.totalOutputTax, currencySymbol)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                    CGST: {formatCurrency(data.gstr1?.summary?.cgst, currencySymbol)} | SGST: {formatCurrency(data.gstr1?.summary?.sgst, currencySymbol)} | IGST: {formatCurrency(data.gstr1?.summary?.igst, currencySymbol)}
                  </div>
                </div>

                <div className="card" style={{ padding: '1rem', borderLeft: '4px solid #10b981' }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                    Input Tax Credit (ITC Available)
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#047857', marginTop: '0.35rem' }}>
                    {formatCurrency(data.taxLiabilitySummary?.totalInputTaxCredit, currencySymbol)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                    CGST: {formatCurrency(data.gstr2?.summary?.cgst, currencySymbol)} | SGST: {formatCurrency(data.gstr2?.summary?.sgst, currencySymbol)} | IGST: {formatCurrency(data.gstr2?.summary?.igst, currencySymbol)}
                  </div>
                </div>

                <div className="card" style={{ padding: '1rem', borderLeft: `4px solid ${data.taxLiabilitySummary?.netPayable >= 0 ? '#f59e0b' : '#3b82f6'}` }}>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                    Net GST Payable / (Credit)
                  </div>
                  <div style={{ fontSize: '1.35rem', fontWeight: 700, color: data.taxLiabilitySummary?.netPayable >= 0 ? '#b45309' : '#1d4ed8', marginTop: '0.35rem' }}>
                    {formatCurrency(data.taxLiabilitySummary?.netPayable, currencySymbol)}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.2rem' }}>
                    {data.taxLiabilitySummary?.status}
                  </div>
                </div>
              </div>

              {/* Company GST Details Card */}
              <div className="card" style={{ padding: '1rem 1.25rem', marginBottom: '1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>{data.company.name}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>GSTIN: <strong>{data.company.gstin}</strong> | State: <strong>{data.company.state || 'Registered Unit'}</strong></div>
                </div>
                <div style={{ fontSize: '0.75rem', color: '#059669', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <CheckCircle2 size={14} />
                  <span>Calculated from posted accounting vouchers</span>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: GSTR-1 (OUTWARD) */}
          {activeTab === 'gstr1' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                  GSTR-1 Outward Invoices: {data.gstr1?.vouchers?.length || 0} vouchers
                </span>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Total Taxable: <strong>{formatCurrency(data.gstr1?.summary?.taxableAmount, currencySymbol)}</strong> | Total Tax: <strong>{formatCurrency(data.gstr1?.summary?.totalTax, currencySymbol)}</strong>
                </span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Date</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Voucher No</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Customer Name</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>GSTIN</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Type</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Taxable Val</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>CGST</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>SGST</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>IGST</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Total Tax</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Invoice Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.gstr1?.vouchers || []).length === 0 ? (
                      <tr>
                        <td colSpan={11} style={{ textAlign: 'center', padding: '1.5rem', color: '#94a3b8' }}>
                          No sales vouchers recorded in this period.
                        </td>
                      </tr>
                    ) : (
                      data.gstr1.vouchers.map((v, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.5rem 0.75rem', whiteSpace: 'nowrap' }}>{formatDate(v.date)}</td>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#2563eb' }}>{v.voucherNumber}</td>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 500 }}>{v.partyName}</td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>{v.gstin}</td>
                          <td style={{ padding: '0.5rem 0.75rem' }}>
                            <span style={{ fontSize: '0.68rem', padding: '0.1rem 0.35rem', borderRadius: '3px', backgroundColor: v.supplyType.includes('B2B') ? '#eff6ff' : '#f8fafc', color: v.supplyType.includes('B2B') ? '#1d4ed8' : '#475569' }}>
                              {v.supplyType}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.taxableAmount, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.cgst, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.sgst, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.igst, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontWeight: 600, color: '#b91c1c', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.totalTax, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.totalInvoiceValue, currencySymbol)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 3: GSTR-2 (INWARD / ITC) */}
          {activeTab === 'gstr2' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                  GSTR-2 / Inward Supplies: {data.gstr2?.vouchers?.length || 0} vouchers
                </span>
                <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Total Taxable: <strong>{formatCurrency(data.gstr2?.summary?.taxableAmount, currencySymbol)}</strong> | Eligible ITC: <strong>{formatCurrency(data.gstr2?.summary?.totalItc, currencySymbol)}</strong>
                </span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Date</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Voucher No</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Supplier Name</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Supplier GSTIN</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Taxable Val</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Input CGST</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Input SGST</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Input IGST</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Total ITC</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Invoice Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.gstr2?.vouchers || []).length === 0 ? (
                      <tr>
                        <td colSpan={10} style={{ textAlign: 'center', padding: '1.5rem', color: '#94a3b8' }}>
                          No purchase or expense vouchers with GST in this period.
                        </td>
                      </tr>
                    ) : (
                      data.gstr2.vouchers.map((v, i) => (
                        <tr key={i} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.5rem 0.75rem', whiteSpace: 'nowrap' }}>{formatDate(v.date)}</td>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#2563eb' }}>{v.voucherNumber}</td>
                          <td style={{ padding: '0.5rem 0.75rem', fontWeight: 500 }}>{v.partyName}</td>
                          <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>{v.gstin}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.taxableAmount, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.cgst, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.sgst, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.igst, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontWeight: 600, color: '#047857', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.totalItc, currencySymbol)}</td>
                          <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(v.totalInvoiceValue, currencySymbol)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 4: DUTIES & TAXES ACCOUNTS */}
          {activeTab === 'duties-taxes' && (
            <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
              <div style={{ padding: '0.75rem 1rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                  Duties & Taxes Statutory Head Balances
                </span>
              </div>
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Ledger Name</th>
                      <th style={{ textAlign: 'left', padding: '0.5rem 0.75rem' }}>Type</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Opening Balance</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Debits (Dr)</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Credits (Cr)</th>
                      <th style={{ textAlign: 'right', padding: '0.5rem 0.75rem' }}>Closing Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data.dutiesAndTaxesSummary || []).map((tl) => (
                      <tr key={tl.ledgerId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '0.5rem 0.75rem', fontWeight: 600, color: '#1e293b' }}>{tl.ledgerName}</td>
                        <td style={{ padding: '0.5rem 0.75rem', color: '#64748b' }}>{tl.type}</td>
                        <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums' }}>{formatCurrency(tl.openingBalance, currencySymbol)}</td>
                        <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums', color: '#047857' }}>{formatCurrency(tl.debits, currencySymbol)}</td>
                        <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontVariantNumeric: 'tabular-nums', color: '#b91c1c' }}>{formatCurrency(tl.credits, currencySymbol)}</td>
                        <td style={{ textAlign: 'right', padding: '0.5rem 0.75rem', fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: '#0f172a' }}>{formatCurrency(tl.closingBalance, currencySymbol)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

