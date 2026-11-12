import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { outstandingApi } from '../../api/outstanding.js';
import { listLedgers } from '../../api/ledgers.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import {
  FileText,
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
  DollarSign,
  Clock,
  ShieldAlert,
  ArrowDownLeft,
  ArrowUpRight,
  Percent,
  History,
  TrendingUp,
  X,
  CreditCard,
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

function getCompanyFinancialYearInfo(company) {
  if (!company?.financialYearFrom) {
    const now = new Date();
    const startYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const endYear = startYear + 1;
    return {
      code: `${startYear}-${endYear}`,
      display: `FY ${startYear}–${String(endYear).slice(-2)}`,
    };
  }
  const d = new Date(company.financialYearFrom);
  const startYear = d.getFullYear();
  const endYear = startYear + 1;
  return {
    code: `${startYear}-${endYear}`,
    display: `FY ${startYear}–${String(endYear).slice(-2)}`,
  };
}

export default function OutstandingReportPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const currentFYInfo = useMemo(() => getCompanyFinancialYearInfo(selectedCompany), [selectedCompany]);

  // Active Tab: 'receivables' | 'payables' | 'ageing' | 'credit-limits' | 'overrides'
  const [activeTab, setActiveTab] = useState(() => searchParams.get('tab') || 'receivables');

  // Sub-view for receivables/payables: 'billwise' | 'partywise'
  const [subView, setSubView] = useState('billwise');

  // Filters
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [partyLedgerId, setPartyLedgerId] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  // Data states
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Outstanding Report Data
  const [reportData, setReportData] = useState({
    reportItems: [],
    advances: [],
    partySummaries: [],
    summary: {
      totalBilled: 0,
      totalSettled: 0,
      totalOutstanding: 0,
      totalAdvances: 0,
      netBalance: 0,
      overdueAmount: 0,
      notDueAmount: 0,
      totalBillsCount: 0,
      overdueBillsCount: 0,
      totalPartiesCount: 0,
      overduePartiesCount: 0,
    },
  });

  // Ageing Data
  const [ageingData, setAgeingData] = useState({
    rows: [],
    columnTotals: {
      notDue: 0,
      days0to30: 0,
      days31to60: 0,
      days61to90: 0,
      above90: 0,
      totalOutstanding: 0,
    },
  });

  // Credit Limits Data
  const [creditLimitData, setCreditLimitData] = useState({
    items: [],
    summary: {
      totalCreditExtended: 0,
      totalCreditUtilized: 0,
      totalAvailableCredit: 0,
      totalExceededAmount: 0,
      partiesCount: 0,
      partiesExceedingCount: 0,
      overallUtilizationPercentage: 0,
    },
  });

  // Overrides Data
  const [overridesData, setOverridesData] = useState({
    overrides: [],
    pagination: { total: 0, page: 1, limit: 50 },
  });

  // Party ledgers for dropdown
  const [candidateParties, setCandidateParties] = useState([]);

  // Expanded rows in party-wise view
  const [expandedPartyIds, setExpandedPartyIds] = useState(new Set());

  // Fetch Candidate Parties
  useEffect(() => {
    if (!selectedCompany?._id) return;
    listLedgers(selectedCompany._id, { limit: 500 })
      .then((res) => {
        const list = res.data?.ledgers || res.ledgers || [];
        const parties = list.filter((l) => {
          const type = (l.accountType || '').toLowerCase();
          const grp = (l.group?.name || '').toLowerCase();
          return type === 'customer' || type === 'vendor' || grp.includes('debtor') || grp.includes('creditor');
        });
        setCandidateParties(parties);
      })
      .catch(() => {});
  }, [selectedCompany?._id]);

  // Primary Fetch based on activeTab
  const fetchData = useCallback(async () => {
    if (!selectedCompany?._id) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      if (activeTab === 'receivables' || activeTab === 'payables') {
        const reportType = activeTab === 'receivables' ? 'receivable' : 'payable';
        const params = {
          type: reportType,
          asOfDate,
          status: statusFilter,
        };
        if (partyLedgerId !== 'all') params.partyLedgerId = partyLedgerId;
        if (search.trim()) params.search = search.trim();

        const res = await outstandingApi.getOutstandingReport(selectedCompany._id, params);
        const data = res?.data || res || {};
        setReportData({
          reportItems: Array.isArray(data.reportItems) ? data.reportItems : [],
          advances: Array.isArray(data.advances) ? data.advances : [],
          partySummaries: Array.isArray(data.partySummaries) ? data.partySummaries : [],
          summary: data.summary || {
            totalBilled: 0,
            totalSettled: 0,
            totalOutstanding: 0,
            totalAdvances: 0,
            netBalance: 0,
            overdueAmount: 0,
            notDueAmount: 0,
            totalBillsCount: 0,
            overdueBillsCount: 0,
            totalPartiesCount: 0,
            overduePartiesCount: 0,
          },
        });
      } else if (activeTab === 'ageing') {
        const params = {
          asOfDate,
        };
        if (partyLedgerId !== 'all') params.partyLedgerId = partyLedgerId;
        if (search.trim()) params.search = search.trim();

        const res = await outstandingApi.getAgeingAnalysis(selectedCompany._id, params);
        const data = res?.data || res || {};
        setAgeingData({
          rows: Array.isArray(data.rows) ? data.rows : [],
          columnTotals: data.columnTotals || {
            notDue: 0,
            days0to30: 0,
            days31to60: 0,
            days61to90: 0,
            above90: 0,
            totalOutstanding: 0,
          },
        });
      } else if (activeTab === 'credit-limits') {
        const params = {};
        if (search.trim()) params.search = search.trim();

        const res = await outstandingApi.getCreditLimitUtilization(selectedCompany._id, params);
        const data = res?.data || res || {};
        setCreditLimitData({
          items: Array.isArray(data.items) ? data.items : [],
          summary: data.summary || {
            totalCreditExtended: 0,
            totalCreditUtilized: 0,
            totalAvailableCredit: 0,
            totalExceededAmount: 0,
            partiesCount: 0,
            partiesExceedingCount: 0,
            overallUtilizationPercentage: 0,
          },
        });
      } else if (activeTab === 'overrides') {
        const params = { limit: 100 };
        if (partyLedgerId !== 'all') params.ledgerId = partyLedgerId;
        if (search.trim()) params.search = search.trim();

        const res = await outstandingApi.getCreditLimitOverrides(selectedCompany._id, params);
        const data = res?.data || res || {};
        setOverridesData({
          overrides: Array.isArray(data.overrides) ? data.overrides : [],
          pagination: data.pagination || { total: 0, page: 1, limit: 50 },
        });
      }
    } catch (err) {
      setError(err.message || 'Failed to load report data.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, activeTab, asOfDate, partyLedgerId, statusFilter, search]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Tab change handler
  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    setPartyLedgerId('all');
    setSearch('');
    setStatusFilter('all');
  };

  // Toggle party row expand
  const togglePartyExpand = (pId) => {
    setExpandedPartyIds((prev) => {
      const next = new Set(prev);
      if (next.has(pId)) next.delete(pId);
      else next.add(pId);
      return next;
    });
  };

  // Export to CSV
  const handleExportCSV = () => {
    let filename = `outstanding_${activeTab}_${asOfDate}.csv`;
    let headers = [];
    let rows = [];

    if (activeTab === 'receivables' || activeTab === 'payables') {
      headers = [
        'Party Name',
        'Party Code',
        'Bill Reference',
        'Voucher Number',
        'Bill Date',
        'Due Date',
        'Credit Period (Days)',
        'Original Amount',
        'Settled Amount',
        'Outstanding Amount',
        'Overdue Days',
        'Ageing Bucket',
        'Status',
      ];
      rows = (reportData.reportItems || []).map((b) => [
        `"${b.party?.name || ''}"`,
        `"${b.party?.code || ''}"`,
        `"${b.billReference || ''}"`,
        `"${b.voucherNumber || ''}"`,
        b.billDate ? b.billDate.slice(0, 10) : '',
        b.dueDate ? b.dueDate.slice(0, 10) : '',
        b.creditPeriod || 0,
        b.originalAmount,
        b.settledAmount,
        b.remainingAmount,
        b.overdueDays,
        b.ageingBucket,
        b.status,
      ]);
    } else if (activeTab === 'ageing') {
      headers = [
        'Party Name',
        'Credit Limit',
        'Not Due',
        '0-30 Days',
        '31-60 Days',
        '61-90 Days',
        'Above 90 Days',
        'Total Outstanding',
        'Unadjusted Advances',
        'Net Outstanding',
      ];
      rows = (ageingData.rows || []).map((r) => [
        `"${r.party?.name || ''}"`,
        r.creditLimit || 0,
        r.notDue,
        r.days0to30,
        r.days31to60,
        r.days61to90,
        r.above90,
        r.totalOutstanding,
        r.totalAdvances,
        r.netOutstanding,
      ]);
    } else if (activeTab === 'credit-limits') {
      headers = [
        'Party Name',
        'Account Type',
        'Credit Limit',
        'Enforcement Mode',
        'Net Outstanding',
        'Available Credit',
        'Exceeded Amount',
        'Utilization (%)',
        'Status',
      ];
      rows = (creditLimitData.items || []).map((i) => [
        `"${i.party?.name || ''}"`,
        `"${i.party?.accountType || ''}"`,
        i.creditLimit,
        i.creditLimitAction,
        i.netOutstanding,
        i.availableCredit ?? 'N/A',
        i.exceededAmount,
        i.utilizationPercentage,
        i.isExceeded ? 'EXCEEDED' : 'WITHIN LIMIT',
      ]);
    }

    if (rows.length === 0) return;

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="report-page-container" style={{ padding: '1.5rem', maxWidth: '1440px', margin: '0 auto' }}>
      {/* Header */}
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
                width: 34,
                height: 34,
                borderRadius: 8,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
              }}
            >
              <CreditCard size={18} />
            </div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Credit Limits & Outstanding Management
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
            Consolidated bills receivable, payable, credit limit utilization, overdue tracking & ageing analysis.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => navigate('/reports/interest-calculation')}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.825rem',
              backgroundColor: '#ecfdf5',
              border: '1px solid #a7f3d0',
              color: '#047857',
              fontWeight: 600,
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              cursor: 'pointer',
            }}
          >
            <Percent size={15} style={{ color: '#059669' }} />
            Interest Calculation
          </button>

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

          <button
            type="button"
            onClick={fetchData}
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.75rem',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              borderRadius: 6,
              cursor: 'pointer',
            }}
            title="Refresh"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {error && <ErrorBanner error={error} onDismiss={() => setError(null)} />}

      {/* KPI Cards (Synchronized with Tab) */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {activeTab === 'credit-limits' ? (
          <>
            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
                <CreditCard size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Credit Extended</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>₹{formatCurrency(creditLimitData.summary.totalCreditExtended)}</div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>across {creditLimitData.summary.partiesCount} parties</div>
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a' }}>
                <DollarSign size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Credit Utilized</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#15803d' }}>₹{formatCurrency(creditLimitData.summary.totalCreditUtilized)}</div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{creditLimitData.summary.overallUtilizationPercentage}% overall</div>
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626' }}>
                <AlertTriangle size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Exceeded Amount</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b91c1c' }}>₹{formatCurrency(creditLimitData.summary.totalExceededAmount)}</div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{creditLimitData.summary.partiesExceedingCount} party limit breaches</div>
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#475569' }}>
                <TrendingUp size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Available Credit</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#334155' }}>₹{formatCurrency(creditLimitData.summary.totalAvailableCredit)}</div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>unused headroom</div>
              </div>
            </div>
          </>
        ) : (
          <>
            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#eff6ff', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
                <DollarSign size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
                  {activeTab === 'payables' ? 'Total Payables' : 'Total Receivables'}
                </div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a' }}>
                  ₹{formatCurrency(reportData.summary.totalOutstanding)}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{reportData.summary.totalBillsCount} open bill(s)</div>
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#fef2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626' }}>
                <AlertTriangle size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Total Overdue</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b91c1c' }}>
                  ₹{formatCurrency(reportData.summary.overdueAmount)}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{reportData.summary.overdueBillsCount} overdue bill(s)</div>
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#16a34a' }}>
                <Clock size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Not Yet Due</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#15803d' }}>
                  ₹{formatCurrency(reportData.summary.notDueAmount)}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>within credit period</div>
              </div>
            </div>

            <div style={{ backgroundColor: '#ffffff', borderRadius: 8, padding: '1rem 1.25rem', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: '#fffbeb', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#d97706' }}>
                <History size={22} />
              </div>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>Unadjusted Advances</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b45309' }}>
                  ₹{formatCurrency(reportData.summary.totalAdvances)}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>unallocated receipts</div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Primary Tab Navigation & Filter Bar */}
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          padding: '0.875rem 1.25rem',
          border: '1px solid #e2e8f0',
          marginBottom: '1rem',
        }}
      >
        {/* Navigation Tabs */}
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => handleTabChange('receivables')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'receivables' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'receivables' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'receivables' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <ArrowDownLeft size={14} />
              Receivables (Bills Receivable)
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('payables')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'payables' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'payables' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'payables' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <ArrowUpRight size={14} />
              Payables (Bills Payable)
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('ageing')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'ageing' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'ageing' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'ageing' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Clock size={14} />
              Ageing Analysis
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('credit-limits')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'credit-limits' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'credit-limits' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'credit-limits' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <CreditCard size={14} />
              Credit Limit Utilization
            </button>

            <button
              type="button"
              onClick={() => handleTabChange('overrides')}
              style={{
                padding: '0.45rem 0.85rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                borderRadius: 6,
                border: activeTab === 'overrides' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                backgroundColor: activeTab === 'overrides' ? '#eff6ff' : '#ffffff',
                color: activeTab === 'overrides' ? '#1d4ed8' : '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <ShieldAlert size={14} />
              Overrides Audit Log
            </button>
          </div>

          {/* Sub-view toggle for Receivables/Payables */}
          {(activeTab === 'receivables' || activeTab === 'payables') && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button
                type="button"
                onClick={() => setSubView('billwise')}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.775rem',
                  fontWeight: 600,
                  borderRadius: 4,
                  border: subView === 'billwise' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                  backgroundColor: subView === 'billwise' ? '#eff6ff' : '#ffffff',
                  color: subView === 'billwise' ? '#1d4ed8' : '#475569',
                  cursor: 'pointer',
                }}
              >
                Bill-wise
              </button>
              <button
                type="button"
                onClick={() => setSubView('partywise')}
                style={{
                  padding: '0.35rem 0.65rem',
                  fontSize: '0.775rem',
                  fontWeight: 600,
                  borderRadius: 4,
                  border: subView === 'partywise' ? '1px solid #2563eb' : '1px solid #cbd5e1',
                  backgroundColor: subView === 'partywise' ? '#eff6ff' : '#ffffff',
                  color: subView === 'partywise' ? '#1d4ed8' : '#475569',
                  cursor: 'pointer',
                }}
              >
                Party-wise Summary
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
              placeholder="Search by party name, code, or bill ref..."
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

            {activeTab !== 'credit-limits' && (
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
                  {candidateParties.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {(activeTab === 'receivables' || activeTab === 'payables') && (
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
                  <option value="overdue">Overdue Only</option>
                  <option value="current">Not Yet Due</option>
                </select>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* TAB CONTENT */}
      {!selectedCompany?._id ? (
        <div style={{ padding: '3.5rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <CreditCard size={38} style={{ color: '#cbd5e1', marginBottom: '0.75rem' }} />
          <div style={{ fontWeight: 600, color: '#334155', fontSize: '1rem' }}>No Company Selected</div>
          <p style={{ fontSize: '0.875rem', color: '#94a3b8', margin: '0.35rem 0 0 0' }}>
            Please select an active company from the header dropdown to view credit limits and outstanding balances.
          </p>
        </div>
      ) : loading ? (
        <div style={{ padding: '3rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <LoadingState message="Reconciling bill-wise outstanding balances..." />
        </div>
      ) : (
        <>
          {/* TAB: RECEIVABLES / PAYABLES */}
          {(activeTab === 'receivables' || activeTab === 'payables') && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                overflow: 'hidden',
              }}
            >
              {subView === 'billwise' ? (
                // Bill-wise table
                reportData.reportItems.length === 0 ? (
                  <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    <FileText size={36} style={{ color: '#cbd5e1', marginBottom: '0.5rem' }} />
                    <div style={{ fontWeight: 600, color: '#334155' }}>No open bills found</div>
                    <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: '0.25rem 0 0 0' }}>
                      All bills are fully settled or no bills match the filter criteria.
                    </p>
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Ledger</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Bill Reference</th>
                          <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600 }}>Bill Date</th>
                          <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600 }}>Due Date</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Original Amount</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Settled</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Outstanding</th>
                          <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'center' }}>Overdue Days</th>
                          <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'center' }}>Ageing Bucket</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Status</th>
                          {activeTab === 'receivables' && (
                            <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Actions</th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.reportItems.map((item) => (
                          <tr key={item.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '0.75rem 1rem' }}>
                              <div style={{ fontWeight: 600, color: '#0f172a' }}>{item.party?.name}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                {item.party?.code ? `Code: ${item.party.code} • ` : ''}
                                Credit Limit: ₹{formatCurrency(item.party?.creditLimit || 0)}
                              </div>
                            </td>

                            <td style={{ padding: '0.75rem 1rem' }}>
                              <div style={{ fontWeight: 600, color: '#2563eb' }}>{item.billReference}</div>
                              {item.voucherNumber && item.voucherNumber !== item.billReference && (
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

                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#475569' }}>
                              ₹{formatCurrency(item.originalAmount)}
                            </td>

                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#059669' }}>
                              ₹{formatCurrency(item.settledAmount)}
                            </td>

                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                              ₹{formatCurrency(item.remainingAmount)}
                            </td>

                            <td style={{ padding: '0.75rem 0.75rem', textAlign: 'center' }}>
                              <span style={{ fontWeight: 600, color: item.overdueDays > 0 ? '#b91c1c' : '#64748b' }}>
                                {item.overdueDays > 0 ? `${item.overdueDays} days` : '0 days'}
                              </span>
                            </td>

                            <td style={{ padding: '0.75rem 0.75rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '2px 8px',
                                  borderRadius: 12,
                                  fontWeight: 500,
                                  backgroundColor: item.ageingBucket === 'Not Due' ? '#ecfdf5' : '#fef2f2',
                                  color: item.ageingBucket === 'Not Due' ? '#047857' : '#991b1b',
                                }}
                              >
                                {item.ageingBucket}
                              </span>
                            </td>

                            <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '2px 8px',
                                  borderRadius: 12,
                                  fontWeight: 600,
                                  backgroundColor: item.status === 'Overdue' ? '#fee2e2' : '#ecfdf5',
                                  color: item.status === 'Overdue' ? '#b91c1c' : '#047857',
                                }}
                              >
                                {item.status}
                              </span>
                            </td>

                            {activeTab === 'receivables' && (
                              <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                                {item.overdueDays > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/reports/interest-calculation?partyLedgerId=${item.party?._id}`)}
                                    className="btn btn-secondary"
                                    style={{
                                      fontSize: '0.75rem',
                                      padding: '2px 8px',
                                      backgroundColor: '#eff6ff',
                                      color: '#1d4ed8',
                                      border: '1px solid #bfdbfe',
                                      borderRadius: 4,
                                      cursor: 'pointer',
                                    }}
                                    title="Calculate overdue interest for this party"
                                  >
                                    Interest
                                  </button>
                                ) : (
                                  <span style={{ color: '#cbd5e1' }}>-</span>
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #e2e8f0', fontWeight: 700 }}>
                          <td colSpan={4} style={{ padding: '0.85rem 1rem' }}>
                            Total ({reportData.reportItems.length} bills)
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                            ₹{formatCurrency(reportData.summary.totalBilled)}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right', color: '#059669' }}>
                            ₹{formatCurrency(reportData.summary.totalSettled)}
                          </td>
                          <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                            ₹{formatCurrency(reportData.summary.totalOutstanding)}
                          </td>
                          <td colSpan={activeTab === 'receivables' ? 4 : 3}></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )
              ) : (
                // Party-wise Summary Table
                reportData.partySummaries.length === 0 ? (
                  <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                    No party summaries available.
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                      <thead>
                        <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                          <th style={{ padding: '0.75rem 1rem', width: 30 }}></th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Name</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Credit Limit</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Open Bills</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Outstanding</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Advances</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Net Balance</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Overdue Bills</th>
                          <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Limit Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {reportData.partySummaries.map((ps) => {
                          const isExpanded = expandedPartyIds.has(ps.party?._id);
                          return (
                            <React.Fragment key={ps.party?._id}>
                              <tr
                                style={{
                                  borderBottom: '1px solid #f1f5f9',
                                  cursor: 'pointer',
                                  backgroundColor: isExpanded ? '#f8fafc' : '#ffffff',
                                }}
                                onClick={() => togglePartyExpand(ps.party?._id)}
                              >
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center', color: '#64748b' }}>
                                  {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                                </td>
                                <td style={{ padding: '0.75rem 1rem' }}>
                                  <div style={{ fontWeight: 600, color: '#0f172a' }}>{ps.party?.name}</div>
                                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                    {ps.party?.accountType || 'Party'} • Credit Period: {ps.party?.creditPeriod || 0}d
                                  </div>
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#475569' }}>
                                  {ps.party?.creditLimit > 0 ? `₹${formatCurrency(ps.party.creditLimit)}` : 'No limit'}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center', fontWeight: 600 }}>
                                  {ps.billsCount}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 600 }}>
                                  ₹{formatCurrency(ps.totalOutstanding)}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#b45309' }}>
                                  {ps.totalAdvances > 0 ? `₹${formatCurrency(ps.totalAdvances)}` : '-'}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                                  ₹{formatCurrency(ps.netOutstanding)}
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                                  <span style={{ fontWeight: 600, color: ps.overdueCount > 0 ? '#b91c1c' : '#64748b' }}>
                                    {ps.overdueCount}
                                  </span>
                                </td>
                                <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                                  {ps.party?.creditLimit > 0 ? (
                                    <span
                                      style={{
                                        fontSize: '0.725rem',
                                        padding: '2px 8px',
                                        borderRadius: 12,
                                        fontWeight: 600,
                                        backgroundColor: ps.isExceeded ? '#fee2e2' : '#ecfdf5',
                                        color: ps.isExceeded ? '#b91c1c' : '#047857',
                                      }}
                                    >
                                      {ps.isExceeded ? `Exceeded ₹${formatCurrency(ps.exceededAmount)}` : 'Within Limit'}
                                    </span>
                                  ) : (
                                    <span style={{ color: '#94a3b8', fontSize: '0.75rem' }}>-</span>
                                  )}
                                </td>
                              </tr>
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )
              )}
            </div>
          )}

          {/* TAB: AGEING ANALYSIS MATRIX */}
          {activeTab === 'ageing' && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                overflow: 'hidden',
              }}
            >
              {ageingData.rows.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                  No ageing records available.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Ledger</th>
                        <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>Credit Limit</th>
                        <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'right', color: '#047857' }}>Not Due</th>
                        <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>0–30 Days</th>
                        <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>31–60 Days</th>
                        <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'right' }}>61–90 Days</th>
                        <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'right', color: '#b91c1c' }}>Above 90 Days</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Total Outstanding</th>
                        <th style={{ padding: '0.75rem 0.75rem', fontWeight: 600, textAlign: 'right', color: '#b45309' }}>Advances</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Net Balance</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ageingData.rows.map((row) => (
                        <tr key={row.party?._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.75rem 1rem' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{row.party?.name}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{row.party?.accountType || 'Party'}</div>
                          </td>
                          <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right', color: '#475569' }}>
                            {row.creditLimit > 0 ? `₹${formatCurrency(row.creditLimit)}` : '-'}
                          </td>
                          <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right', color: '#047857' }}>
                            ₹{formatCurrency(row.notDue)}
                          </td>
                          <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right' }}>
                            ₹{formatCurrency(row.days0to30)}
                          </td>
                          <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right' }}>
                            ₹{formatCurrency(row.days31to60)}
                          </td>
                          <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right' }}>
                            ₹{formatCurrency(row.days61to90)}
                          </td>
                          <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right', fontWeight: 600, color: '#b91c1c' }}>
                            ₹{formatCurrency(row.above90)}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                            ₹{formatCurrency(row.totalOutstanding)}
                          </td>
                          <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right', color: '#b45309' }}>
                            {row.totalAdvances > 0 ? `₹${formatCurrency(row.totalAdvances)}` : '-'}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: '#15803d' }}>
                            ₹{formatCurrency(row.netOutstanding)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot>
                      <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #e2e8f0', fontWeight: 700 }}>
                        <td colSpan={2} style={{ padding: '0.85rem 1rem' }}>
                          Grand Totals ({ageingData.rows.length} parties)
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right', color: '#047857' }}>
                          ₹{formatCurrency(ageingData.columnTotals.notDue)}
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right' }}>
                          ₹{formatCurrency(ageingData.columnTotals.days0to30)}
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right' }}>
                          ₹{formatCurrency(ageingData.columnTotals.days31to60)}
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right' }}>
                          ₹{formatCurrency(ageingData.columnTotals.days61to90)}
                        </td>
                        <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right', color: '#b91c1c' }}>
                          ₹{formatCurrency(ageingData.columnTotals.above90)}
                        </td>
                        <td style={{ padding: '0.85rem 1rem', textAlign: 'right' }}>
                          ₹{formatCurrency(ageingData.columnTotals.totalOutstanding)}
                        </td>
                        <td colSpan={2}></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB: CREDIT LIMIT UTILIZATION */}
          {activeTab === 'credit-limits' && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                overflow: 'hidden',
              }}
            >
              {creditLimitData.items.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                  No ledgers with configured credit limits found.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Ledger</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Credit Limit</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Mode</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Net Outstanding</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Available Credit</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Exceeded By</th>
                        <th style={{ padding: '0.75rem 1.5rem', fontWeight: 600, minWidth: 160 }}>Utilization</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'center' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {creditLimitData.items.map((i) => {
                        const pct = Math.min(100, Math.max(0, i.utilizationPercentage || 0));
                        return (
                          <tr key={i.party?._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '0.75rem 1rem' }}>
                              <div style={{ fontWeight: 600, color: '#0f172a' }}>{i.party?.name}</div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                                {i.party?.accountType || 'Party'} • {i.overrideCount > 0 ? `${i.overrideCount} override(s) on record` : 'No overrides'}
                              </div>
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 600 }}>
                              ₹{formatCurrency(i.creditLimit)}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  fontSize: '0.725rem',
                                  padding: '2px 8px',
                                  borderRadius: 12,
                                  fontWeight: 600,
                                  backgroundColor: i.creditLimitAction === 'block' ? '#fee2e2' : '#fef3c7',
                                  color: i.creditLimitAction === 'block' ? '#b91c1c' : '#b45309',
                                }}
                              >
                                {i.creditLimitAction === 'block' ? 'Strict Block' : 'Warning'}
                              </span>
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                              ₹{formatCurrency(i.netOutstanding)}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#047857' }}>
                              ₹{formatCurrency(i.availableCredit)}
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 600, color: i.exceededAmount > 0 ? '#b91c1c' : '#94a3b8' }}>
                              {i.exceededAmount > 0 ? `₹${formatCurrency(i.exceededAmount)}` : '-'}
                            </td>
                            <td style={{ padding: '0.75rem 1.5rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                <div style={{ flex: 1, height: 8, backgroundColor: '#f1f5f9', borderRadius: 4, overflow: 'hidden' }}>
                                  <div
                                    style={{
                                      width: `${pct}%`,
                                      height: '100%',
                                      backgroundColor: i.isExceeded ? '#dc2626' : pct > 80 ? '#d97706' : '#2563eb',
                                    }}
                                  />
                                </div>
                                <span style={{ fontSize: '0.75rem', fontWeight: 600, minWidth: 42 }}>
                                  {i.utilizationPercentage}%
                                </span>
                              </div>
                            </td>
                            <td style={{ padding: '0.75rem 1rem', textAlign: 'center' }}>
                              <span
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '2px 8px',
                                  borderRadius: 12,
                                  fontWeight: 600,
                                  backgroundColor: i.isExceeded ? '#fee2e2' : '#ecfdf5',
                                  color: i.isExceeded ? '#b91c1c' : '#047857',
                                }}
                              >
                                {i.isExceeded ? 'EXCEEDED' : 'NORMAL'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB: OVERRIDES AUDIT LOG */}
          {activeTab === 'overrides' && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                overflow: 'hidden',
              }}
            >
              {overridesData.overrides.length === 0 ? (
                <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                  <ShieldAlert size={36} style={{ color: '#cbd5e1', marginBottom: '0.5rem' }} />
                  <div style={{ fontWeight: 600, color: '#334155' }}>No credit limit overrides recorded</div>
                  <p style={{ fontSize: '0.85rem', color: '#94a3b8', margin: '0.25rem 0 0 0' }}>
                    When authorized personnel override a blocked credit limit when posting a voucher, the audit record will appear here.
                  </p>
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569' }}>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Timestamp</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Party Ledger</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Voucher Number</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Voucher Amount</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Credit Limit</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600, textAlign: 'right' }}>Exceeded By</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Override Reason</th>
                        <th style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>Authorized By</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overridesData.overrides.map((ov) => (
                        <tr key={ov._id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                          <td style={{ padding: '0.75rem 1rem', color: '#475569', fontSize: '0.8rem' }}>
                            {formatDate(ov.createdAt)}
                          </td>
                          <td style={{ padding: '0.75rem 1rem' }}>
                            <div style={{ fontWeight: 600, color: '#0f172a' }}>{ov.ledger?.name}</div>
                            {ov.ledger?.code && (
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Code: {ov.ledger.code}</div>
                            )}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', fontWeight: 600, color: '#2563eb' }}>
                            {ov.voucherNumber || ov.voucher?.voucherNumber || 'Voucher'}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 600 }}>
                            ₹{formatCurrency(ov.voucherAmount)}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#475569' }}>
                            ₹{formatCurrency(ov.creditLimit)}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', textAlign: 'right', fontWeight: 700, color: '#b91c1c' }}>
                            ₹{formatCurrency(ov.exceededAmount)}
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: '#334155', maxWidth: 260 }}>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '3px 8px',
                                borderRadius: 4,
                                backgroundColor: '#fef2f2',
                                color: '#991b1b',
                                fontSize: '0.8rem',
                              }}
                            >
                              {ov.overrideReason}
                            </span>
                          </td>
                          <td style={{ padding: '0.75rem 1rem', color: '#475569', fontSize: '0.8rem' }}>
                            {ov.overriddenBy?.name || 'Authorized User'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

