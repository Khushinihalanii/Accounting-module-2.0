import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { bankingApi } from '../../api/banking.js';
import { buildCsvText, downloadCsvBlob } from '../../utils/urlSanitizer.js';
import PeriodQuickFilter, { computePeriodDates, FINANCIAL_YEARS } from '../../components/common/PeriodQuickFilter.jsx';
import ReportHeader from '../../components/common/ReportHeader.jsx';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import UnauthorizedPage from '../UnauthorizedPage.jsx';
import { todayInput } from '../../utils/localDate.js';
import {
  Landmark,
  Calendar,
  Printer,
  Download,
  RotateCcw,
  BookOpen,
  ArrowDownLeft,
  ArrowUpRight,
  FileCheck,
  CheckCircle2,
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

export default function BankReconciliationReportPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const canOpenWorkbench = hasPermission('banking.read') || hasPermission('banking.update');
  const canExport = hasPermission('reports.export') || hasPermission('banking.export');
  const canPrint = hasPermission('reports.print') || hasPermission('banking.print');
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [bankAccounts, setBankAccounts] = useState([]);
  const [selectedBankLedgerId, setSelectedBankLedgerId] = useState('');
  const [asOfDate, setAsOfDate] = useState(() => todayInput());
  const [activePreset, setActivePreset] = useState('today');
  const [selectedFY, setSelectedFY] = useState('');

  const handleApplyPreset = (preset) => {
    setActivePreset(preset);
    setSelectedFY('');
    const { to } = computePeriodDates(preset, selectedCompany);
    if (to) setAsOfDate(to);
  };

  const handleFYChange = (fyValue) => {
    if (!fyValue) {
      setSelectedFY('');
      return;
    }
    const match = FINANCIAL_YEARS.find((f) => f.value === fyValue);
    if (match) {
      setSelectedFY(fyValue);
      setActivePreset('fy_dropdown');
      setAsOfDate(match.to);
    }
  };

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [reportData, setReportData] = useState({
    bankLedger: null,
    summary: {
      bookBalance: 0,
      chequesIssuedNotPresented: 0,
      depositsNotCredited: 0,
      bankStatementBalanceCalculated: 0,
    },
    pendingPayments: [],
    pendingReceipts: [],
  });

  // Load bank accounts
  useEffect(() => {
    if (!selectedCompany?._id) return;
    bankingApi
      .getBankAccounts(selectedCompany._id)
      .then((res) => {
        const list = res?.data?.bankAccounts || res?.bankAccounts || [];
        setBankAccounts(list);
        if (list.length > 0 && !selectedBankLedgerId) {
          setSelectedBankLedgerId(list[0]._id);
        }
      })
      .catch((err) => setError(err.message));
  }, [selectedCompany?._id, selectedBankLedgerId]);

  // Fetch BRS Report
  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id || !selectedBankLedgerId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const res = await bankingApi.getBrsReport(selectedCompany._id, {
        bankLedgerId: selectedBankLedgerId,
        asOfDate,
      });
      setReportData(res?.data || res || {});
    } catch (err) {
      setError(err.message || 'Failed to generate BRS Report.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, selectedBankLedgerId, asOfDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handlePrint = () => {
    window.print();
  };

  const handleExportCSV = () => {
    const summary = reportData.summary || {};
    const rows = [
      ['BANK RECONCILIATION STATEMENT'],
      ['Bank Account', reportData.bankLedger?.name || ''],
      ['As of Date', asOfDate],
      [''],
      ['Particulars', 'Amount (INR)'],
      ['Balance as per Company Books', summary.bookBalance],
      ['Add: Cheques Issued but Not Yet Presented for Payment', summary.chequesIssuedNotPresented],
      ['Less: Deposits Not Yet Cleared by Bank', summary.depositsNotCredited],
      ['Balance as per Bank Statement', summary.bankStatementBalanceCalculated],
    ];

    downloadCsvBlob(`BRS_Report_${asOfDate}.csv`, buildCsvText([], rows));
  };

  if (!hasPermission('banking.read') && !hasPermission('reports.read')) {
    return (
      <UnauthorizedPage
        reason="You do not have permission to see the bank reconciliation report."
        requiredPermission="banking.read or reports.read"
      />
    );
  }

  return (
    <div className="report-page-container">
      {/* Top Header */}
      <ReportHeader
        icon={FileCheck}
        title="Bank Reconciliation Statement (BRS)"
        subtitle="Official financial reconciliation statement showing book vs bank balance variance"
        actions={
          <>
            {canOpenWorkbench && (
              <button
                type="button"
                onClick={() => navigate('/accounting/banking?tab=reconciliation')}
                className="btn btn-secondary"
                style={{
                  fontSize: '0.825rem',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  color: '#1d4ed8',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Open BRS Workbench
              </button>
            )}

            {canExport && (
              <button
                type="button"
                onClick={handleExportCSV}
                className="btn btn-secondary"
                style={{
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Download size={14} />
                <span>CSV</span>
              </button>
            )}

            {canPrint && (
              <button
                type="button"
                onClick={handlePrint}
                className="btn btn-secondary"
                style={{
                  fontSize: '0.825rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
            )}

            <button
              type="button"
              onClick={fetchReport}
              className="btn btn-secondary"
              style={{
                fontSize: '0.825rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <RotateCcw size={14} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {error && <ErrorBanner error={error} onDismiss={() => setError(null)} />}

      {/* Filter Bar */}
      <div
        className="card report-filter-card no-print"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 10,
          padding: '1rem 1.25rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1.25rem',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'flex-start',
          flexWrap: 'wrap',
          gap: '1.25rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
            Bank Account
          </span>
          <select
            className="form-select"
            value={selectedBankLedgerId}
            onChange={(e) => setSelectedBankLedgerId(e.target.value)}
            style={{
              height: '36px',
              padding: '0.4rem 0.75rem',
              fontSize: '0.85rem',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              minWidth: 260,
              fontWeight: 600,
            }}
          >
            {bankAccounts.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name} ({b.bankingDetails?.accountNumber || 'Bank'})
              </option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
            Accounting Period
          </span>
          <PeriodQuickFilter
            activePreset={activePreset}
            selectedFY={selectedFY}
            onApplyPreset={handleApplyPreset}
            onFYChange={handleFYChange}
            label=""
          />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: '150px' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
            As of Date
          </span>
          <input
            type="date"
            className="form-input"
            value={asOfDate}
            onChange={(e) => { setAsOfDate(e.target.value); setActivePreset('custom'); setSelectedFY(''); }}
            style={{
              height: '36px',
              fontSize: '0.85rem',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
            }}
          />
        </div>
      </div>

      {loading ? (
        <div style={{ padding: '3rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <LoadingState message="Generating Bank Reconciliation Statement..." />
        </div>
      ) : (
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '2.5rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          {/* Statement Headings */}
          <div style={{ textAlign: 'center', marginBottom: '2rem', borderBottom: '2px solid #e2e8f0', paddingBottom: '1.25rem' }}>
            <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.35rem 0' }}>
              {selectedCompany?.name || 'Company'}
            </h2>
            <div style={{ fontSize: '1.1rem', fontWeight: 600, color: '#2563eb', marginBottom: '0.25rem' }}>
              Bank Reconciliation Statement
            </div>
            <div style={{ fontSize: '0.9rem', color: '#475569', fontWeight: 600 }}>
              Account: {reportData.bankLedger?.name} ({reportData.bankLedger?.bankingDetails?.accountNumber || 'Bank'})
            </div>
            <div style={{ fontSize: '0.825rem', color: '#64748b' }}>
              As at {formatDate(asOfDate)}
            </div>
          </div>

          {/* Statement Rows */}
          <div style={{ fontSize: '0.9rem', lineHeight: '1.6' }}>
            {/* 1. Book Balance */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '0.85rem 0',
                borderBottom: '1px solid #f1f5f9',
                fontWeight: 600,
              }}
            >
              <span>Balance as per Company Books:</span>
              <span style={{ color: (reportData.summary?.bookBalance || 0) >= 0 ? '#15803d' : '#b91c1c', fontWeight: 700 }}>
                ₹{formatCurrency(reportData.summary?.bookBalance)}
              </span>
            </div>

            {/* 2. Add: Cheques issued but not presented */}
            <div style={{ padding: '1rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#15803d', marginBottom: '0.5rem' }}>
                <span>Add: Cheques Issued but Not Yet Presented for Payment:</span>
                <span>₹{formatCurrency(reportData.summary?.chequesIssuedNotPresented)}</span>
              </div>
              {(reportData.pendingPayments || []).length === 0 ? (
                <div style={{ paddingLeft: '1.5rem', color: '#94a3b8', fontSize: '0.8rem', fontStyle: 'italic' }}>
                  Nil (No unpresented cheques on record)
                </div>
              ) : (
                reportData.pendingPayments.map((p) => (
                  <div
                    key={p.key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '0.35rem 1.5rem',
                      fontSize: '0.825rem',
                      color: '#475569',
                    }}
                  >
                    <span>
                      {formatDate(p.voucherDate)} • {p.particulars} (Chq: {p.instrumentNumber || p.voucherNumber})
                    </span>
                    <span>₹{formatCurrency(p.credit)}</span>
                  </div>
                ))
              )}
            </div>

            {/* 3. Less: Deposits not yet credited */}
            <div style={{ padding: '1rem 0', borderBottom: '1px solid #f1f5f9' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#b91c1c', marginBottom: '0.5rem' }}>
                <span>Less: Deposits / Cheques Received but Not Yet Credited by Bank:</span>
                <span>₹{formatCurrency(reportData.summary?.depositsNotCredited)}</span>
              </div>
              {(reportData.pendingReceipts || []).length === 0 ? (
                <div style={{ paddingLeft: '1.5rem', color: '#94a3b8', fontSize: '0.8rem', fontStyle: 'italic' }}>
                  Nil (No uncleared deposits on record)
                </div>
              ) : (
                reportData.pendingReceipts.map((r) => (
                  <div
                    key={r.key}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      padding: '0.35rem 1.5rem',
                      fontSize: '0.825rem',
                      color: '#475569',
                    }}
                  >
                    <span>
                      {formatDate(r.voucherDate)} • {r.particulars} (Ref: {r.instrumentNumber || r.voucherNumber})
                    </span>
                    <span>₹{formatCurrency(r.debit)}</span>
                  </div>
                ))
              )}
            </div>

            {/* 4. Calculated Bank Statement Balance */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '1.25rem 0',
                borderTop: '2px solid #0f172a',
                borderBottom: '2px solid #0f172a',
                fontWeight: 700,
                fontSize: '1.05rem',
                color: '#0f172a',
                marginTop: '1rem',
              }}
            >
              <span>Balance as per Bank Statement:</span>
              <span style={{ color: '#2563eb' }}>
                ₹{formatCurrency(reportData.summary?.bankStatementBalanceCalculated)}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

