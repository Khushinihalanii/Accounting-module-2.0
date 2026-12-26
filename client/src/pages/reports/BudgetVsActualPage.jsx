import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { budgetsApi } from '../../api/budgets.js';
import { buildCsvText, downloadCsvBlob } from '../../utils/urlSanitizer.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import PeriodQuickFilter, { computePeriodDates, FINANCIAL_YEARS } from '../../components/common/PeriodQuickFilter.jsx';
import ReportHeader from '../../components/common/ReportHeader.jsx';
import UnauthorizedPage from '../UnauthorizedPage.jsx';
import { todayInput } from '../../utils/localDate.js';
import {
  TrendingUp,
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
  Building2,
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
 * Helper to compute Financial Year code & label from company settings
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

export default function BudgetVsActualPage({ embedded = false }) {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const canExport = hasPermission('reports.export') || hasPermission('budgets.export');
  const canPrint = hasPermission('reports.print') || hasPermission('budgets.print');
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const currentFYInfo = useMemo(() => getCompanyFinancialYearInfo(selectedCompany), [selectedCompany]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reportItems, setReportItems] = useState([]);
  const [summary, setSummary] = useState({
    totalBudget: 0,
    totalActual: 0,
    remainingBudget: 0,
    overBudgetAmount: 0,
    overallUtilizationPercentage: 0,
    itemCount: 0,
    overBudgetCount: 0,
    underBudgetCount: 0,
    fullyUtilizedCount: 0,
  });

  // Filter Master Lists
  const [budgetsList, setBudgetsList] = useState([]);

  // Active Filters
  const [selectedBudgetId, setSelectedBudgetId] = useState(() => searchParams.get('budgetId') || 'all');
  // Initialize Financial Year directly from active company context
  const [selectedFY, setSelectedFY] = useState(() => currentFYInfo.code);
  const [allocationTypeFilter, setAllocationTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [activePreset, setActivePreset] = useState('full');
  const [selectedFYFilter, setSelectedFYFilter] = useState('');
  const [expandedRows, setExpandedRows] = useState(new Set());

  // Keep selectedFY synchronized when company changes
  useEffect(() => {
    if (selectedCompany?.financialYearFrom) {
      const fy = getCompanyFinancialYearInfo(selectedCompany);
      setSelectedFY(fy.code);
    }
  }, [selectedCompany?._id, selectedCompany?.financialYearFrom]);

  // Load budgets for dropdown filter
  useEffect(() => {
    if (!selectedCompany?._id) return;
    budgetsApi
      .list(selectedCompany._id, { limit: 100 })
      .then((res) => {
        const list = res.data?.budgets || res.budgets || [];
        setBudgetsList(list);
      })
      .catch(() => setBudgetsList([]));
  }, [selectedCompany?._id]);

  // Sync budgetId from URL if changed
  useEffect(() => {
    const bId = searchParams.get('budgetId');
    if (bId) {
      setSelectedBudgetId(bId);
    }
  }, [searchParams]);

  // Fetch Report Data
  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id) return;

    try {
      setLoading(true);
      setError(null);

      const params = {};
      if (selectedBudgetId !== 'all') params.budgetId = selectedBudgetId;
      if (selectedFY !== 'all') params.financialYear = selectedFY;
      if (allocationTypeFilter !== 'all') params.allocationType = allocationTypeFilter;
      if (statusFilter !== 'all') params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;

      const response = await budgetsApi.getBudgetVsActualReport(selectedCompany._id, params);
      const data = response.data || response;
      setReportItems(data.reportItems || []);
      setSummary(
        data.summary || {
          totalBudget: 0,
          totalActual: 0,
          remainingBudget: 0,
          overBudgetAmount: 0,
          overallUtilizationPercentage: 0,
          itemCount: 0,
          overBudgetCount: 0,
          underBudgetCount: 0,
          fullyUtilizedCount: 0,
        }
      );
    } catch (err) {
      setError(err.message || 'Failed to generate Budget vs Actual report.');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, selectedBudgetId, selectedFY, allocationTypeFilter, statusFilter, search, fromDate, toDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Toggle row expansion for period breakdowns
  const toggleRowExpand = (id) => {
    setExpandedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleExpandAll = () => {
    const allIds = new Set(reportItems.map((_, idx) => `item-${idx}`));
    setExpandedRows(allIds);
  };

  const handleCollapseAll = () => {
    setExpandedRows(new Set());
  };

  // Quick Period Presets
  const applyPeriodPreset = (preset) => {
    setActivePreset(preset);
    const startYear = currentFYInfo.startYear;
    const endYear = currentFYInfo.endYear;

    if (preset === 'full') {
      setFromDate('');
      setToDate('');
    } else if (preset === 'month') {
      const now = new Date();
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      const last = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      const fYear = first.getFullYear();
      const fMonth = String(first.getMonth() + 1).padStart(2, '0');
      const fDay = String(first.getDate()).padStart(2, '0');
      const lYear = last.getFullYear();
      const lMonth = String(last.getMonth() + 1).padStart(2, '0');
      const lDay = String(last.getDate()).padStart(2, '0');
      setFromDate(`${fYear}-${fMonth}-${fDay}`);
      setToDate(`${lYear}-${lMonth}-${lDay}`);
    } else if (preset === 'q1') {
      setFromDate(`${startYear}-04-01`);
      setToDate(`${startYear}-06-30`);
    } else if (preset === 'q2') {
      setFromDate(`${startYear}-07-01`);
      setToDate(`${startYear}-09-30`);
    } else if (preset === 'q3') {
      setFromDate(`${startYear}-10-01`);
      setToDate(`${startYear}-12-31`);
    } else if (preset === 'q4') {
      setFromDate(`${endYear}-01-01`);
      setToDate(`${endYear}-03-31`);
    }
  };

  const handleApplyPreset = useCallback((preset) => {
    setActivePreset(preset);
    setSelectedFYFilter('');
    const { from, to } = computePeriodDates(preset, selectedCompany);
    setFromDate(from);
    setToDate(to);
  }, [selectedCompany]);

  const handleFYChange = useCallback((fyValue) => {
    if (!fyValue) {
      setSelectedFYFilter('');
      return;
    }
    const match = FINANCIAL_YEARS.find((f) => f.value === fyValue);
    if (match) {
      setSelectedFYFilter(fyValue);
      setActivePreset('fy_dropdown');
      setFromDate(match.from);
      setToDate(match.to);
      setSelectedFY(`${match.from.slice(0, 4)}-${match.to.slice(0, 4)}`);
    }
  }, []);

  const handleResetFilters = () => {
    setSelectedBudgetId('all');
    setSelectedFY(currentFYInfo.code);
    setSelectedFYFilter('');
    setAllocationTypeFilter('all');
    setStatusFilter('all');
    setSearch('');
    setFromDate('');
    setToDate('');
    setActivePreset('full');
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.delete('budgetId');
      return p;
    });
  };

  // Print handler
  const handlePrint = () => {
    window.print();
  };

  // CSV Export handler
  const handleExportCSV = () => {
    if (reportItems.length === 0) return;

    const headers = [
      'Budget Name',
      'Financial Year',
      'Allocation Level',
      'Target Entity',
      'Target Code',
      'Budget Amount (INR)',
      'Actual Amount (INR)',
      'Variance (INR)',
      'Remaining (INR)',
      'Over Budget (INR)',
      'Utilization (%)',
      'Status',
    ];

    const rows = reportItems.map((item) => [
      item.budgetName || '',
      item.financialYear || '',
      item.allocationType || '',
      item.entityName || '',
      item.entityCode || '',
      item.budgetAmount || 0,
      item.actualAmount || 0,
      item.variance || 0,
      item.remainingAmount || 0,
      item.overBudgetAmount || 0,
      item.utilizationPercentage || 0,
      item.status || '',
    ]);

    downloadCsvBlob(
      `Budget_Vs_Actual_${selectedCompany?.name || 'Report'}_${todayInput()}.csv`,
      buildCsvText(headers, rows)
    );
  };

  // Helpers for Status Pill
  const renderStatusBadge = (status) => {
    if (status === 'Over Budget') {
      return (
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 12,
            backgroundColor: '#fef2f2',
            color: '#b91c1c',
            border: '1px solid #fecaca',
            display: 'inline-block',
            whiteSpace: 'nowrap',
          }}
        >
          Over Budget
        </span>
      );
    }
    if (status === 'Fully Utilized') {
      return (
        <span
          style={{
            fontSize: '0.72rem',
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 12,
            backgroundColor: '#eff6ff',
            color: '#1d4ed8',
            border: '1px solid #bfdbfe',
            display: 'inline-block',
            whiteSpace: 'nowrap',
          }}
        >
          Fully Utilized
        </span>
      );
    }
    return (
      <span
        style={{
          fontSize: '0.72rem',
          fontWeight: 700,
          padding: '2px 8px',
          borderRadius: 12,
          backgroundColor: '#ecfdf5',
          color: '#047857',
          border: '1px solid #a7f3d0',
          display: 'inline-block',
          whiteSpace: 'nowrap',
        }}
      >
        Under Budget
      </span>
    );
  };

  // Helpers for Progress Bar
  const renderProgressBar = (utilization, status) => {
    let barColor = '#10b981';
    if (status === 'Over Budget') {
      barColor = '#ef4444';
    } else if (utilization >= 85) {
      barColor = '#f59e0b';
    }
    const clampWidth = Math.min(100, Math.max(0, utilization));

    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            flex: 1,
            height: 6,
            backgroundColor: '#e2e8f0',
            borderRadius: 4,
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${clampWidth}%`,
              height: '100%',
              backgroundColor: barColor,
              borderRadius: 4,
              transition: 'width 0.25s ease',
            }}
          />
        </div>
        <span
          style={{
            fontSize: '0.75rem',
            fontWeight: 700,
            color: '#334155',
            width: 44,
            textAlign: 'right',
            fontFamily: 'monospace',
          }}
        >
          {utilization}%
        </span>
      </div>
    );
  };

  if (!hasPermission('budgets.read') && !hasPermission('reports.read')) {
    return (
      <UnauthorizedPage
        reason="You do not have permission to see the Budget vs Actual report."
        requiredPermission="budgets.read or reports.read"
      />
    );
  }

  return (
    <div className="report-page-container" style={embedded ? { padding: 0 } : undefined}>
      {/* Printable Statement Header (hidden on screen, shown when printing) */}
      <div
        className="only-print"
        style={{
          display: 'none',
          marginBottom: '1.5rem',
          borderBottom: '2px solid #0f172a',
          paddingBottom: '0.75rem',
        }}
      >
        <h1 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
          {selectedCompany?.name || 'Company'}
        </h1>
        <h2 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#475569', marginTop: 4 }}>
          Budget vs Actual Variance Report
        </h2>
        <div
          style={{
            fontSize: '0.8rem',
            color: '#64748b',
            marginTop: 6,
            display: 'flex',
            justifyContent: 'space-between',
          }}
        >
          <span>
            Financial Year:{' '}
            {selectedFY === 'all'
              ? 'All Fiscal Years'
              : selectedFY === currentFYInfo.code
              ? currentFYInfo.fullDisplay
              : `FY ${selectedFY}`}
          </span>
          <span>Generated: {new Date().toLocaleString('en-IN')}</span>
        </div>
      </div>

      {/* Screen Page Header & Action Bar */}
      <ReportHeader
        icon={TrendingUp}
        title="Budget vs Actual Report"
        badge={
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 12,
              backgroundColor: '#eff6ff',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            Variance Analysis
          </span>
        }
        subtitle={
          <span>
            Company: <strong>{selectedCompany?.name || 'Company'}</strong>
            {' • '}
            Financial Year:{' '}
            <strong style={{ color: '#1e40af' }}>
              {selectedFY === 'all'
                ? 'All Fiscal Years'
                : selectedFY === currentFYInfo.code
                ? currentFYInfo.fullDisplay
                : `FY ${selectedFY}`}
            </strong>
            {' • '}
            Period:{' '}
            <strong>
              {fromDate && toDate
                ? `${formatDate(fromDate)} to ${formatDate(toDate)}`
                : fromDate
                ? `From ${formatDate(fromDate)}`
                : toDate
                ? `Up to ${formatDate(toDate)}`
                : 'Full Term'}
            </strong>
          </span>
        }
        actions={
          <>
            {canExport && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportCSV}
                disabled={reportItems.length === 0}
                style={{
                  fontSize: '0.825rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  cursor: reportItems.length === 0 ? 'not-allowed' : 'pointer',
                  opacity: reportItems.length === 0 ? 0.6 : 1,
                }}
                title="Export CSV"
              >
                <Download size={14} style={{ color: '#059669' }} /> Export CSV
              </button>
            )}

            {canPrint && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePrint}
                style={{
                  fontSize: '0.825rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  cursor: 'pointer',
                }}
                title="Print formal statement"
              >
                <Printer size={14} /> Print Statement
              </button>
            )}

            <button
              type="button"
              className="btn btn-secondary"
              onClick={fetchReport}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.825rem',
              }}
              title="Refresh calculations"
            >
              <RotateCcw size={14} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/accounting/budgets')}
              style={{
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Plus size={14} /> Manage Budgets
            </button>
          </>
        }
      />

      {error && <ErrorBanner message={error} onDismiss={() => setError(null)} />}

      {/* 4 Executive KPI Summary Cards */}
      <div
        className="report-summary-grid no-print"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        {/* Total Budget Card */}
        <div
          className="card"
          style={{
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderLeft: '4px solid #3b82f6',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#64748b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Total Budget
            </div>
            <div
              style={{
                fontSize: '1.45rem',
                fontWeight: 800,
                color: '#1e3a8a',
                marginTop: 4,
                fontFamily: 'monospace',
              }}
            >
              ₹{formatCurrency(summary.totalBudget)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 3 }}>
              Across {summary.itemCount} allocated target(s)
            </div>
          </div>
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
            <Layers size={22} />
          </div>
        </div>

        {/* Total Actual Card */}
        <div
          className="card"
          style={{
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderLeft: '4px solid #6366f1',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#64748b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Total Actual (Posted)
            </div>
            <div
              style={{
                fontSize: '1.45rem',
                fontWeight: 800,
                color: '#0f172a',
                marginTop: 4,
                fontFamily: 'monospace',
              }}
            >
              ₹{formatCurrency(summary.totalActual)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#4f46e5', fontWeight: 600, marginTop: 3 }}>
              Utilization: {summary.overallUtilizationPercentage}%
            </div>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#eef2ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#4f46e5',
              flexShrink: 0,
            }}
          >
            <TrendingUp size={22} />
          </div>
        </div>

        {/* Remaining Budget Card */}
        <div
          className="card"
          style={{
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderLeft: '4px solid #10b981',
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#047857',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Remaining Budget
            </div>
            <div
              style={{
                fontSize: '1.45rem',
                fontWeight: 800,
                color: '#047857',
                marginTop: 4,
                fontFamily: 'monospace',
              }}
            >
              ₹{formatCurrency(summary.remainingBudget)}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#059669', marginTop: 3 }}>
              {summary.underBudgetCount} head(s) within cap
            </div>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#059669',
              flexShrink: 0,
            }}
          >
            <CheckCircle2 size={22} />
          </div>
        </div>

        {/* Over Budget Amount Card */}
        <div
          className="card"
          style={{
            padding: '1.1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderLeft: `4px solid ${summary.overBudgetAmount > 0 ? '#ef4444' : '#94a3b8'}`,
            backgroundColor: '#ffffff',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                color: summary.overBudgetAmount > 0 ? '#b91c1c' : '#64748b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Over Budget Amount
            </div>
            <div
              style={{
                fontSize: '1.45rem',
                fontWeight: 800,
                color: summary.overBudgetAmount > 0 ? '#b91c1c' : '#047857',
                marginTop: 4,
                fontFamily: 'monospace',
              }}
            >
              ₹{formatCurrency(summary.overBudgetAmount)}
            </div>
            <div
              style={{
                fontSize: '0.75rem',
                color: summary.overBudgetAmount > 0 ? '#dc2626' : '#64748b',
                marginTop: 3,
                fontWeight: summary.overBudgetAmount > 0 ? 600 : 400,
              }}
            >
              {summary.overBudgetCount > 0
                ? `${summary.overBudgetCount} head(s) exceeded budget`
                : 'No budget cap overruns'}
            </div>
          </div>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              backgroundColor: summary.overBudgetAmount > 0 ? '#fef2f2' : '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: summary.overBudgetAmount > 0 ? '#dc2626' : '#94a3b8',
              flexShrink: 0,
            }}
          >
            <AlertTriangle size={22} />
          </div>
        </div>
      </div>

      {/* Filter and Period Selection Toolbar Card */}
      <div
        className="card report-filter-card no-print"
        style={{
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
          backgroundColor: '#ffffff',
        }}
      >
        {/* Row 1: Dropdown Filters */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
            gap: '0.75rem',
          }}
        >
          {/* Financial Year Selector */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.35rem',
              }}
            >
              Financial Year
            </label>
            <select
              value={selectedFY}
              onChange={(e) => setSelectedFY(e.target.value)}
              className="form-select"
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem',
                fontSize: '0.825rem',
                fontWeight: 600,
                color: '#1e293b',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#ffffff',
                height: 36,
              }}
            >
              <option value={currentFYInfo.code}>
                {currentFYInfo.display} (Current FY)
              </option>
              <option value="2025-2026">FY 2025–26 (2025-2026)</option>
              <option value="2027-2028">FY 2027–28 (2027-2028)</option>
              {selectedFY &&
                !['all', currentFYInfo.code, '2025-2026', '2027-2028'].includes(selectedFY) && (
                  <option value={selectedFY}>FY {selectedFY}</option>
                )}
              <option value="all">All Fiscal Years</option>
            </select>
          </div>

          {/* Budget Dropdown */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.35rem',
              }}
            >
              Select Budget
            </label>
            <select
              value={selectedBudgetId}
              onChange={(e) => {
                setSelectedBudgetId(e.target.value);
                setSearchParams((prev) => {
                  const p = new URLSearchParams(prev);
                  if (e.target.value === 'all') p.delete('budgetId');
                  else p.set('budgetId', e.target.value);
                  return p;
                });
              }}
              className="form-select"
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem',
                fontSize: '0.825rem',
                fontWeight: 500,
                color: '#1e293b',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#ffffff',
                height: 36,
              }}
            >
              <option value="all">All Active Budgets</option>
              {budgetsList.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.financialYear})
                </option>
              ))}
            </select>
          </div>

          {/* Allocation Level Filter */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.35rem',
              }}
            >
              Allocation Level
            </label>
            <select
              value={allocationTypeFilter}
              onChange={(e) => setAllocationTypeFilter(e.target.value)}
              className="form-select"
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem',
                fontSize: '0.825rem',
                fontWeight: 500,
                color: '#1e293b',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#ffffff',
                height: 36,
              }}
            >
              <option value="all">All Levels</option>
              <option value="ledger">Ledger-wise</option>
              <option value="group">Group-wise</option>
              <option value="cost_centre">Cost Centre-wise</option>
              <option value="cost_category">Cost Category-wise</option>
            </select>
          </div>

          {/* Status Filter */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.35rem',
              }}
            >
              Status Filter
            </label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="form-select"
              style={{
                width: '100%',
                padding: '0.4rem 0.65rem',
                fontSize: '0.825rem',
                fontWeight: 500,
                color: '#1e293b',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                backgroundColor: '#ffffff',
                height: 36,
              }}
            >
              <option value="all">All Statuses</option>
              <option value="Under Budget">Under Budget</option>
              <option value="Over Budget">Over Budget</option>
              <option value="Fully Utilized">Fully Utilized</option>
            </select>
          </div>

          <div style={{ gridColumn: '1 / -1', marginBottom: '0.25rem' }}>
            <PeriodQuickFilter
              activePreset={activePreset}
              selectedFY={selectedFYFilter}
              onApplyPreset={handleApplyPreset}
              onFYChange={handleFYChange}
              label="Period Quick Filters:"
            />
          </div>

          {/* Date Range Inputs */}
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.35rem',
              }}
            >
              From Date
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setActivePreset('custom');
              }}
              style={{
                width: '100%',
                padding: '0.35rem 0.6rem',
                fontSize: '0.825rem',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                height: 36,
              }}
            />
          </div>

          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.72rem',
                fontWeight: 700,
                color: '#475569',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.35rem',
              }}
            >
              To Date
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setActivePreset('custom');
              }}
              style={{
                width: '100%',
                padding: '0.35rem 0.6rem',
                fontSize: '0.825rem',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                height: 36,
              }}
            />
          </div>
        </div>

        {/* Row 2: Period Presets, Search & Reset */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            paddingTop: '0.65rem',
            borderTop: '1px solid #f1f5f9',
            flexWrap: 'wrap',
          }}
        >
          {/* Quick Period Presets */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
            <span
              style={{
                fontSize: '0.8rem',
                fontWeight: 600,
                color: '#64748b',
                marginRight: 4,
              }}
            >
              Period:
            </span>
            {[
              { id: 'full', label: 'Full Budget Term' },
              { id: 'month', label: 'This Month' },
              { id: 'q1', label: 'Q1 (Apr–Jun)' },
              { id: 'q2', label: 'Q2 (Jul–Sep)' },
              { id: 'q3', label: 'Q3 (Oct–Dec)' },
              { id: 'q4', label: 'Q4 (Jan–Mar)' },
            ].map((p) => {
              const isActive = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPeriodPreset(p.id)}
                  style={{
                    padding: '0.3rem 0.65rem',
                    borderRadius: 5,
                    fontSize: '0.78rem',
                    fontWeight: isActive ? 700 : 500,
                    cursor: 'pointer',
                    border: isActive ? '1px solid #2563eb' : '1px solid #cbd5e1',
                    backgroundColor: isActive ? '#eff6ff' : '#ffffff',
                    color: isActive ? '#1d4ed8' : '#475569',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Search Bar & Reset */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ position: 'relative', width: 260 }}>
              <Search
                size={14}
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
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search target account or budget..."
                style={{
                  width: '100%',
                  padding: '0.35rem 0.6rem 0.35rem 2rem',
                  fontSize: '0.825rem',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  height: 34,
                }}
              />
            </div>

            {(selectedBudgetId !== 'all' ||
              selectedFY !== currentFYInfo.code ||
              allocationTypeFilter !== 'all' ||
              statusFilter !== 'all' ||
              search ||
              fromDate ||
              toDate) && (
              <button
                type="button"
                onClick={handleResetFilters}
                style={{
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  border: '1px solid #cbd5e1',
                  borderRadius: 5,
                  backgroundColor: '#f8fafc',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
                title="Reset all filters to current FY"
              >
                <RotateCcw size={12} /> Reset
              </button>
            )}

            {reportItems.some((i) => i.periodBreakdown?.length > 0) && (
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <button
                  type="button"
                  onClick={handleExpandAll}
                  style={{
                    padding: '0.3rem 0.6rem',
                    fontSize: '0.75rem',
                    border: '1px solid #cbd5e1',
                    borderRadius: 5,
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  Expand All
                </button>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  style={{
                    padding: '0.3rem 0.6rem',
                    fontSize: '0.75rem',
                    border: '1px solid #cbd5e1',
                    borderRadius: 5,
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    cursor: 'pointer',
                    fontWeight: 600,
                  }}
                >
                  Collapse All
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Budget vs Actual Report Table Container */}
      <div className="table-container" style={{ backgroundColor: '#ffffff', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '3.5rem 1rem', textAlign: 'center' }}>
            <LoadingState message="Calculating real-time actuals from posted vouchers..." />
          </div>
        ) : reportItems.length === 0 ? (
          <div
            style={{
              padding: '3rem 2rem',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                borderRadius: 28,
                backgroundColor: '#eff6ff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#2563eb',
                marginBottom: '1rem',
              }}
            >
              <TrendingUp size={28} />
            </div>
            <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.5rem 0' }}>
              No Budget Allocations Found
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#64748b', maxWidth: 480, margin: '0 0 1.25rem 0' }}>
              {search || statusFilter !== 'all' || allocationTypeFilter !== 'all' || selectedFY !== currentFYInfo.code
                ? 'No budget allocations match your active filter criteria. Try resetting your filters to see all available data.'
                : `No active budgets were found for ${currentFYInfo.fullDisplay}. Create a budget to monitor variances against actual posted vouchers.`}
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/accounting/budgets')}
                style={{ fontSize: '0.825rem', padding: '0.5rem 1rem' }}
              >
                <Plus size={14} /> Create Budget Master
              </button>
              {selectedFY !== 'all' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setSelectedFY('all')}
                  style={{ fontSize: '0.825rem', padding: '0.5rem 1rem' }}
                >
                  View All Fiscal Years
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ overflowX: 'auto', width: '100%' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th style={{ width: 42, textAlign: 'center' }}>#</th>
                  <th style={{ minWidth: 200 }}>Target Account / Entity</th>
                  <th style={{ width: 110 }}>Level</th>
                  <th style={{ minWidth: 160 }}>Budget Reference</th>
                  <th style={{ width: 130, textAlign: 'right' }}>Budget Amount</th>
                  <th style={{ width: 130, textAlign: 'right' }}>Actual Amount</th>
                  <th style={{ width: 130, textAlign: 'right' }}>Variance</th>
                  <th style={{ width: 130, textAlign: 'right' }}>Remaining</th>
                  <th style={{ width: 140, textAlign: 'center' }}>Utilization</th>
                  <th style={{ width: 110, textAlign: 'center' }}>Status</th>
                </tr>
              </thead>
              <tbody>
                {reportItems.map((item, idx) => {
                  const rowId = `item-${idx}`;
                  const isExpanded = expandedRows.has(rowId);
                  const hasBreakdown = item.periodBreakdown && item.periodBreakdown.length > 0;

                  let levelLabel = 'Ledger';
                  if (item.allocationType === 'group') levelLabel = 'Group';
                  else if (item.allocationType === 'cost_centre') levelLabel = 'Cost Centre';
                  else if (item.allocationType === 'cost_category') levelLabel = 'Cost Category';

                  return (
                    <React.Fragment key={rowId}>
                      <tr>
                        <td style={{ textAlign: 'center', color: '#94a3b8', fontWeight: 600 }}>
                          {idx + 1}
                        </td>

                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            {hasBreakdown && (
                              <button
                                type="button"
                                onClick={() => toggleRowExpand(rowId)}
                                style={{
                                  border: 'none',
                                  background: 'transparent',
                                  cursor: 'pointer',
                                  color: '#64748b',
                                  padding: 0,
                                  display: 'flex',
                                  alignItems: 'center',
                                }}
                                title="Toggle periodic breakdown"
                              >
                                {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                              </button>
                            )}
                            <div>
                              <div style={{ fontWeight: 700, color: '#0f172a' }}>{item.entityName}</div>
                              {item.entityCode && (
                                <div style={{ fontSize: '0.72rem', color: '#64748b', fontFamily: 'monospace' }}>
                                  [{item.entityCode}]
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        <td>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              padding: '2px 7px',
                              borderRadius: 4,
                              backgroundColor: '#f1f5f9',
                              color: '#334155',
                              border: '1px solid #e2e8f0',
                              textTransform: 'uppercase',
                              letterSpacing: '0.03em',
                            }}
                          >
                            {levelLabel}
                          </span>
                        </td>

                        <td>
                          <div style={{ fontWeight: 600, color: '#1e293b' }}>{item.budgetName}</div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                            FY {item.financialYear} • {item.budgetPeriod}
                          </div>
                        </td>

                        <td
                          style={{
                            textAlign: 'right',
                            fontFamily: 'monospace',
                            fontWeight: 600,
                            color: '#1e3a8a',
                          }}
                        >
                          ₹{formatCurrency(item.budgetAmount)}
                        </td>

                        <td
                          style={{
                            textAlign: 'right',
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            color: '#0f172a',
                          }}
                        >
                          ₹{formatCurrency(item.actualAmount)}
                        </td>

                        <td
                          style={{
                            textAlign: 'right',
                            fontFamily: 'monospace',
                            fontWeight: 700,
                            color: item.variance < 0 ? '#b91c1c' : '#047857',
                          }}
                        >
                          {item.variance < 0
                            ? `- ₹${formatCurrency(Math.abs(item.variance))}`
                            : `+ ₹${formatCurrency(item.variance)}`}
                        </td>

                        <td
                          style={{
                            textAlign: 'right',
                            fontFamily: 'monospace',
                            color: '#334155',
                            fontWeight: 500,
                          }}
                        >
                          ₹{formatCurrency(item.remainingAmount)}
                        </td>

                        <td>{renderProgressBar(item.utilizationPercentage, item.status)}</td>

                        <td style={{ textAlign: 'center' }}>{renderStatusBadge(item.status)}</td>
                      </tr>

                      {/* Periodic Sub-breakdown Details (if expanded) */}
                      {isExpanded && hasBreakdown && (
                        <tr style={{ backgroundColor: '#f8fafc' }}>
                          <td colSpan={10} style={{ padding: '0.85rem 1.25rem' }}>
                            <div
                              style={{
                                border: '1px solid #e2e8f0',
                                borderRadius: 8,
                                backgroundColor: '#ffffff',
                                padding: '0.75rem 1rem',
                              }}
                            >
                              <div
                                style={{
                                  fontSize: '0.72rem',
                                  fontWeight: 700,
                                  color: '#64748b',
                                  textTransform: 'uppercase',
                                  letterSpacing: '0.04em',
                                  marginBottom: '0.5rem',
                                }}
                              >
                                Periodic Breakdown Targets ({item.periodBreakdown.length} sub-periods)
                              </div>
                              <div
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                                  gap: '0.5rem',
                                }}
                              >
                                {item.periodBreakdown.map((pb, pbIdx) => (
                                  <div
                                    key={pbIdx}
                                    style={{
                                      padding: '0.45rem 0.65rem',
                                      border: '1px solid #e2e8f0',
                                      borderRadius: 6,
                                      backgroundColor: '#f8fafc',
                                      fontSize: '0.78rem',
                                    }}
                                  >
                                    <span style={{ fontWeight: 600, color: '#334155', display: 'block' }}>
                                      {pb.periodLabel}
                                    </span>
                                    <span
                                      style={{
                                        fontFamily: 'monospace',
                                        color: '#1e40af',
                                        fontWeight: 700,
                                        display: 'block',
                                        marginTop: 2,
                                      }}
                                    >
                                      ₹{formatCurrency(pb.amount)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr
                  style={{
                    backgroundColor: '#f8fafc',
                    borderTop: '2px solid #cbd5e1',
                    fontWeight: 700,
                    fontSize: '0.85rem',
                  }}
                >
                  <td colSpan={4} style={{ textAlign: 'right', textTransform: 'uppercase', padding: '0.75rem 1rem' }}>
                    Grand Totals ({reportItems.length} {reportItems.length === 1 ? 'Target' : 'Targets'}):
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontFamily: 'monospace',
                      fontWeight: 800,
                      color: '#1e3a8a',
                    }}
                  >
                    ₹{formatCurrency(summary.totalBudget)}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontFamily: 'monospace',
                      fontWeight: 800,
                      color: '#0f172a',
                    }}
                  >
                    ₹{formatCurrency(summary.totalActual)}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontFamily: 'monospace',
                      fontWeight: 800,
                      color: summary.totalBudget - summary.totalActual < 0 ? '#b91c1c' : '#047857',
                    }}
                  >
                    {summary.totalBudget - summary.totalActual < 0
                      ? `- ₹${formatCurrency(Math.abs(summary.totalBudget - summary.totalActual))}`
                      : `+ ₹${formatCurrency(summary.totalBudget - summary.totalActual)}`}
                  </td>
                  <td
                    style={{
                      textAlign: 'right',
                      fontFamily: 'monospace',
                      color: '#0f172a',
                      fontWeight: 700,
                    }}
                  >
                    ₹{formatCurrency(summary.remainingBudget)}
                  </td>
                  <td
                    style={{
                      textAlign: 'center',
                      fontFamily: 'monospace',
                      fontWeight: 800,
                      color: '#4f46e5',
                    }}
                  >
                    {summary.overallUtilizationPercentage}%
                  </td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
