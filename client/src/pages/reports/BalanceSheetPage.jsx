import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getBalanceSheetReport } from '../../api/reports.js';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  FileSpreadsheet,
  Calendar,
  CalendarDays,
  Scale,
  TrendingUp,
  BookOpen,
  Printer,
  RotateCcw,
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  Folder,
  FolderOpen,
  Search,
  ExternalLink,
  Layers,
  Columns,
  List,
  ShieldCheck,
  Building2,
  HelpCircle,
} from 'lucide-react';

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

function formatAmountWithSign(val) {
  const num = Number(val || 0);
  const formatted = Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return num < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export default function BalanceSheetPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Filters state
  const [asOnDate, setAsOnDate] = useState(
    searchParams.get('asOnDate') || searchParams.get('toDate') || ''
  );
  const [activePreset, setActivePreset] = useState(
    searchParams.get('preset') || (asOnDate ? 'custom' : 'all')
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [hideZeroBalances, setHideZeroBalances] = useState(false);
  const [viewMode, setViewMode] = useState('horizontal'); // 'horizontal' (two-sided) | 'vertical' (statement)

  // Data state
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Expanded nodes map: Set of group IDs
  const [expandedNodes, setExpandedNodes] = useState(new Set());

  // 1. Fetch Balance Sheet Report
  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id) {
      setReportData(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (asOnDate) params.asOnDate = asOnDate;

      const res = await getBalanceSheetReport(selectedCompany._id, params);
      const data = res.data || res;
      setReportData(data);

      // Default: Expand root groups
      const initialExpanded = new Set();
      (data.liabilitiesAndEquity?.allGroups || []).forEach((g) => {
        initialExpanded.add(g._id.toString());
      });
      (data.assets?.allGroups || []).forEach((g) => {
        initialExpanded.add(g._id.toString());
      });
      setExpandedNodes(initialExpanded);
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          err.message ||
          'Failed to load Balance Sheet report'
      );
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, asOnDate]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Expand / Collapse group
  const toggleNode = (nodeId) => {
    setExpandedNodes((prev) => {
      const next = new Set(prev);
      const idStr = nodeId.toString();
      if (next.has(idStr)) {
        next.delete(idStr);
      } else {
        next.add(idStr);
      }
      return next;
    });
  };

  // Expand All / Collapse All
  const handleExpandAll = () => {
    if (!reportData) return;
    const allIds = new Set();
    const collectIds = (node) => {
      allIds.add(node._id.toString());
      if (node.subgroups && node.subgroups.length > 0) {
        node.subgroups.forEach(collectIds);
      }
    };
    (reportData.liabilitiesAndEquity?.allGroups || []).forEach(collectIds);
    (reportData.assets?.allGroups || []).forEach(collectIds);
    setExpandedNodes(allIds);
  };

  const handleCollapseAll = () => {
    setExpandedNodes(new Set());
  };

  // Presets
  const applyPreset = (preset) => {
    setActivePreset(preset);
    const now = new Date();

    if (preset === 'today') {
      const todayStr = formatDateLocal(now);
      setAsOnDate(todayStr);
    } else if (preset === 'yesterday') {
      const yest = new Date(now);
      yest.setDate(now.getDate() - 1);
      const yestStr = formatDateLocal(yest);
      setAsOnDate(yestStr);
    } else if (preset === 'this_week') {
      const todayStr = formatDateLocal(now);
      setAsOnDate(todayStr);
    } else if (preset === 'this_month') {
      const todayStr = formatDateLocal(now);
      setAsOnDate(todayStr);
    } else if (preset === 'current_fy') {
      const todayStr = formatDateLocal(now);
      setAsOnDate(todayStr);
    } else if (preset === 'all') {
      setAsOnDate('');
    }
  };

  const handleResetFilters = () => {
    setAsOnDate('');
    setActivePreset('all');
    setSearchTerm('');
    setHideZeroBalances(false);
  };

  // Drill-down to Ledger Report
  const handleLedgerClick = (ledger) => {
    if (!ledger) return;
    if (ledger._id === 'virtual-pl' || ledger.isPLLedger) {
      navigate('/reports/profit-loss');
      return;
    }
    const params = new URLSearchParams();
    params.set('ledgerId', ledger._id);
    if (asOnDate) params.set('toDate', asOnDate);
    navigate(`/reports/ledger?${params.toString()}`);
  };

  const handlePrint = () => {
    window.print();
  };

  // Filter hierarchy recursively based on searchTerm and hideZeroBalances
  const filterGroupNode = useCallback(
    (node) => {
      const term = searchTerm.trim().toLowerCase();

      // Check child ledgers
      let matchingLedgers = node.ledgers || [];
      if (hideZeroBalances) {
        matchingLedgers = matchingLedgers.filter((l) => l.closingBalance > 0);
      }
      if (term) {
        matchingLedgers = matchingLedgers.filter(
          (l) =>
            l.name.toLowerCase().includes(term) ||
            (l.code && l.code.toLowerCase().includes(term))
        );
      }

      // Check subgroups
      let matchingSubgroups = [];
      if (node.subgroups && node.subgroups.length > 0) {
        matchingSubgroups = node.subgroups
          .map(filterGroupNode)
          .filter((sub) => sub !== null);
      }

      // Group name match
      const isGroupNameMatch = term && node.name.toLowerCase().includes(term);

      // Keep this node if it has matching ledgers, matching subgroups, or if the group name matches
      if (
        isGroupNameMatch ||
        matchingLedgers.length > 0 ||
        matchingSubgroups.length > 0
      ) {
        return {
          ...node,
          ledgers: isGroupNameMatch ? node.ledgers : matchingLedgers,
          subgroups: matchingSubgroups,
        };
      }

      if (!term && !hideZeroBalances) {
        return node;
      }

      return null;
    },
    [searchTerm, hideZeroBalances]
  );

  const filteredLiabilitiesGroups = useMemo(() => {
    const rawGroups = reportData?.liabilitiesAndEquity?.allGroups || [];
    if (!searchTerm && !hideZeroBalances) return rawGroups;
    return rawGroups.map(filterGroupNode).filter((g) => g !== null);
  }, [reportData, filterGroupNode, searchTerm, hideZeroBalances]);

  const filteredAssetsGroups = useMemo(() => {
    const rawGroups = reportData?.assets?.allGroups || [];
    if (!searchTerm && !hideZeroBalances) return rawGroups;
    return rawGroups.map(filterGroupNode).filter((g) => g !== null);
  }, [reportData, filterGroupNode, searchTerm, hideZeroBalances]);

  // Recursive Table Row Renderer for a Group
  const renderGroupRows = (group, depth = 0, side = 'liabilities') => {
    const isExpanded = expandedNodes.has(group._id.toString());
    const hasChildren =
      (group.subgroups && group.subgroups.length > 0) ||
      (group.ledgers && group.ledgers.length > 0);

    const isAssets = side === 'assets';
    const amountColor = isAssets ? '#0369a1' : '#4338ca';

    const rows = [];

    // Group Header Row
    rows.push(
      <tr
        key={`group-${group._id}`}
        className="bs-group-row"
        style={{
          backgroundColor: depth === 0 ? '#f8fafc' : '#ffffff',
          borderBottom: '1px solid #e2e8f0',
          cursor: hasChildren ? 'pointer' : 'default',
          fontWeight: depth === 0 ? 700 : 600,
        }}
        onClick={() => hasChildren && toggleNode(group._id)}
      >
        <td
          style={{
            padding: '0.65rem 1rem',
            paddingLeft: `${depth * 20 + 14}px`,
            color: '#1e293b',
            fontSize: depth === 0 ? '0.9rem' : '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {hasChildren ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  color: '#64748b',
                }}
              >
                {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </span>
            ) : (
              <span style={{ width: 15 }} />
            )}

            {isExpanded ? (
              <FolderOpen size={16} style={{ color: isAssets ? '#0284c7' : '#6366f1', flexShrink: 0 }} />
            ) : (
              <Folder size={16} style={{ color: isAssets ? '#0284c7' : '#6366f1', flexShrink: 0 }} />
            )}

            <span style={{ letterSpacing: '-0.01em' }}>
              {group.name}
              {group.code && (
                <span style={{ fontSize: '0.72rem', color: '#64748b', marginLeft: 6, fontFamily: 'monospace' }}>
                  [{group.code}]
                </span>
              )}
            </span>

            {/* Child count */}
            <span
              style={{
                fontSize: '0.68rem',
                color: '#64748b',
                backgroundColor: '#f1f5f9',
                padding: '1px 5px',
                borderRadius: 4,
              }}
            >
              {group.totalLedgersCount}
            </span>
          </div>
        </td>

        <td
          style={{
            padding: '0.65rem 1rem',
            textAlign: 'right',
            fontWeight: 700,
            color: group.totalAmount !== 0 ? amountColor : '#94a3b8',
            fontSize: depth === 0 ? '0.9rem' : '0.85rem',
            width: '180px',
            whiteSpace: 'nowrap',
          }}
        >
          {group.totalAmount !== 0 ? (
            <>
              ₹{formatCurrency(Math.abs(group.totalAmount))}
              {group.totalAmount < 0 && (
                <span style={{ fontSize: '0.7rem', color: '#dc2626', marginLeft: 4 }}>
                  ({isAssets ? 'Cr' : 'Dr'})
                </span>
              )}
            </>
          ) : (
            '—'
          )}
        </td>
      </tr>
    );

    // If expanded, render child subgroups and ledgers
    if (isExpanded) {
      if (group.subgroups && group.subgroups.length > 0) {
        group.subgroups.forEach((sub) => {
          rows.push(...renderGroupRows(sub, depth + 1, side));
        });
      }

      if (group.ledgers && group.ledgers.length > 0) {
        const displayedLedgers = hideZeroBalances
          ? group.ledgers.filter((l) => l.closingBalance > 0)
          : group.ledgers;

        displayedLedgers.forEach((ledger) => {
          const isPL = ledger.isPLLedger;
          rows.push(
            <tr
              key={`ledger-${ledger._id}`}
              className="bs-ledger-row"
              onClick={() => handleLedgerClick(ledger)}
              style={{
                backgroundColor: isPL ? '#f0fdf4' : '#ffffff',
                borderBottom: '1px solid #f8fafc',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              title={
                isPL
                  ? 'Click to view Profit & Loss Account'
                  : `Click to drill down into Ledger Report for ${ledger.name}`
              }
            >
              <td
                style={{
                  padding: '0.5rem 1rem',
                  paddingLeft: `${(depth + 1) * 20 + 18}px`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    {isPL ? (
                      <TrendingUp size={14} style={{ color: '#16a34a', flexShrink: 0 }} />
                    ) : (
                      <BookOpen size={13} style={{ color: '#0284c7', flexShrink: 0 }} />
                    )}
                    <span
                      style={{
                        color: isPL ? '#15803d' : '#334155',
                        fontSize: '0.825rem',
                        fontWeight: isPL ? 700 : 500,
                      }}
                    >
                      {ledger.name}
                    </span>
                    {ledger.code && (
                      <span style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace' }}>
                        [{ledger.code}]
                      </span>
                    )}
                    {ledger.isBankOverdraft && (
                      <span
                        style={{
                          fontSize: '0.65rem',
                          padding: '1px 6px',
                          borderRadius: 4,
                          backgroundColor: '#fef3c7',
                          color: '#92400e',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                        }}
                      >
                        Bank Overdraft
                      </span>
                    )}
                    {isPL && (
                      <span
                        style={{
                          fontSize: '0.65rem',
                          padding: '1px 6px',
                          borderRadius: 4,
                          backgroundColor: ledger.currentPeriodNetProfit >= 0 ? '#dcfce7' : '#fee2e2',
                          color: ledger.currentPeriodNetProfit >= 0 ? '#166534' : '#991b1b',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                        }}
                      >
                        {ledger.currentPeriodNetProfit >= 0 ? 'Accumulated Net Profit' : 'Accumulated Net Loss'}
                      </span>
                    )}
                  </div>
                  <span
                    className="no-print"
                    style={{
                      fontSize: '0.7rem',
                      color: '#94a3b8',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 2,
                    }}
                  >
                    {isPL ? 'View P&L' : 'View'} <ExternalLink size={10} />
                  </span>
                </div>
              </td>

              <td
                style={{
                  padding: '0.5rem 1rem',
                  textAlign: 'right',
                  fontSize: '0.825rem',
                  color: ledger.closingBalance !== 0 ? '#0f172a' : '#94a3b8',
                  fontWeight: ledger.closingBalance !== 0 ? 600 : 400,
                  width: '180px',
                  whiteSpace: 'nowrap',
                }}
              >
                {ledger.closingBalance !== 0 ? (
                  <>
                    ₹{formatCurrency(ledger.closingBalance)}
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        marginLeft: 4,
                        color: ledger.closingBalanceType === 'Dr' ? '#0284c7' : '#6366f1',
                      }}
                    >
                      {ledger.closingBalanceType}
                    </span>
                  </>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          );
        });
      }
    }

    return rows;
  };

  const summary = reportData?.summary || {
    totalAssets: 0,
    totalLiabilities: 0,
    totalEquity: 0,
    totalLiabilitiesAndEquity: 0,
    difference: 0,
    isBalanced: true,
    accumulatedNetProfit: 0,
    isProfit: true,
    bankOverdraft: 0,
  };

  return (
    <div className="report-page-container">
      {/* 1. Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1rem',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1
              style={{
                fontSize: '1.5rem',
                fontWeight: 700,
                margin: 0,
                color: '#0f172a',
                letterSpacing: '-0.02em',
              }}
            >
              Balance Sheet
            </h1>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 12,
                backgroundColor: summary.isBalanced ? '#dcfce7' : '#fee2e2',
                color: summary.isBalanced ? '#15803d' : '#b91c1c',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              {summary.isBalanced ? (
                <>
                  <CheckCircle2 size={12} /> Balanced
                </>
              ) : (
                <>
                  <AlertCircle size={12} /> Imbalance ₹{formatCurrency(Math.abs(summary.difference))}
                </>
              )}
            </span>
          </div>

          <div
            style={{
              marginTop: 4,
              fontSize: '0.85rem',
              color: '#64748b',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span>
              Company: <strong>{selectedCompany?.name || 'Default Company'}</strong>
            </span>
            <span>•</span>
            <span>
              As on: <strong>{reportData?.period?.displayAsOnDate || (asOnDate ? formatDisplayDate(asOnDate) : 'All Dates')}</strong>
            </span>
            {selectedCompany?.financialYearFrom && (
              <>
                <span>•</span>
                <span>
                  FY: <strong>{formatDisplayDate(selectedCompany.financialYearFrom)}</strong>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Action and Navigation Links */}
        <div
          className="no-print"
          style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}
        >
          <Link
            to="/reports/profit-loss"
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.825rem',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              textDecoration: 'none',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              fontWeight: 600,
              borderRadius: 6,
            }}
          >
            <TrendingUp size={14} style={{ color: '#16a34a' }} /> Profit & Loss A/c
          </Link>

          <Link
            to="/reports/trial-balance"
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.825rem',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              textDecoration: 'none',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              fontWeight: 600,
              borderRadius: 6,
            }}
          >
            <Scale size={14} style={{ color: '#2563eb' }} /> Trial Balance
          </Link>

          <Link
            to="/reports/daybook"
            className="btn btn-secondary"
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.825rem',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              textDecoration: 'none',
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#334155',
              fontWeight: 600,
              borderRadius: 6,
            }}
          >
            <CalendarDays size={14} style={{ color: '#0891b2' }} /> Day Book
          </Link>

          <button
            type="button"
            onClick={handlePrint}
            className="btn btn-primary"
            style={{
              padding: '0.45rem 0.95rem',
              fontSize: '0.825rem',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              backgroundColor: '#2563eb',
              color: '#ffffff',
              border: 'none',
              fontWeight: 600,
              borderRadius: 6,
              cursor: 'pointer',
            }}
          >
            <Printer size={15} /> Print Statement
          </button>
        </div>
      </div>

      {/* 2. KPI Summary Cards */}
      <div
        className="bs-kpi-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '0.85rem',
          marginBottom: '1rem',
        }}
      >
        {/* Total Assets */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            borderLeft: '4px solid #0284c7',
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Total Assets
          </div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: '#0284c7',
              marginTop: 4,
              letterSpacing: '-0.02em',
            }}
          >
            ₹{formatCurrency(summary.totalAssets)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
            Debit Resources & Receivables
          </div>
        </div>

        {/* Total External Liabilities */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            borderLeft: '4px solid #6366f1',
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            External Liabilities
          </div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: '#6366f1',
              marginTop: 4,
              letterSpacing: '-0.02em',
            }}
          >
            ₹{formatCurrency(summary.totalLiabilities)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
            Loans & Current Payables
            {summary.bankOverdraft > 0 && ` (Incl. ₹${formatCurrency(summary.bankOverdraft)} Bank OD)`}
          </div>
        </div>

        {/* Total Equity / Net Worth */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            borderLeft: '4px solid #8b5cf6',
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Capital & Equity
          </div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: '#8b5cf6',
              marginTop: 4,
              letterSpacing: '-0.02em',
            }}
          >
            {formatAmountWithSign(summary.totalEquity)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
            Capital + Reserves + Net Profit
          </div>
        </div>

        {/* Total Liabilities & Equity */}
        <div
          style={{
            backgroundColor: '#ffffff',
            borderRadius: 8,
            padding: '1rem',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            borderLeft: '4px solid #0f172a',
          }}
        >
          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
            Total Liabilities & Equity
          </div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: '#0f172a',
              marginTop: 4,
              letterSpacing: '-0.02em',
            }}
          >
            ₹{formatCurrency(summary.totalLiabilitiesAndEquity)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 4 }}>
            Claims on Assets
          </div>
        </div>

        {/* Balance Status Card */}
        <div
          style={{
            backgroundColor: summary.isBalanced ? '#f0fdf4' : '#fff1f2',
            borderRadius: 8,
            padding: '1rem',
            border: summary.isBalanced ? '1px solid #bbf7d0' : '1px solid #fecdd3',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            borderLeft: summary.isBalanced ? '4px solid #16a34a' : '4px solid #dc2626',
          }}
        >
          <div
            style={{
              fontSize: '0.75rem',
              fontWeight: 600,
              color: summary.isBalanced ? '#166534' : '#991b1b',
              textTransform: 'uppercase',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            {summary.isBalanced ? <CheckCircle2 size={13} /> : <AlertCircle size={13} />}
            Balance Status
          </div>
          <div
            style={{
              fontSize: '1.35rem',
              fontWeight: 700,
              color: summary.isBalanced ? '#15803d' : '#b91c1c',
              marginTop: 4,
              letterSpacing: '-0.02em',
            }}
          >
            {summary.isBalanced ? 'Balanced' : `Diff: ₹${formatCurrency(Math.abs(summary.difference))}`}
          </div>
          <div
            style={{
              fontSize: '0.72rem',
              color: summary.isBalanced ? '#15803d' : '#b91c1c',
              marginTop: 4,
            }}
          >
            {summary.isBalanced
              ? 'Assets = Liabilities + Equity'
              : summary.difference > 0
              ? 'Assets exceed Liabilities & Equity'
              : 'Liabilities & Equity exceed Assets'}
          </div>
        </div>
      </div>

      {/* 3. Filter Bar & Controls */}
      <div
        className="no-print"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 8,
          border: '1px solid #e2e8f0',
          padding: '0.85rem 1rem',
          marginBottom: '1rem',
          boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          {/* Left: Presets and Date Picker */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Cut-off:
            </span>

            {[
              { id: 'today', label: 'Today' },
              { id: 'yesterday', label: 'Yesterday' },
              { id: 'this_week', label: 'This Week' },
              { id: 'this_month', label: 'This Month' },
              { id: 'current_fy', label: 'Current FY' },
              { id: 'all', label: 'All Dates' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => applyPreset(p.id)}
                style={{
                  padding: '0.35rem 0.7rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  borderRadius: 6,
                  border: '1px solid',
                  borderColor: activePreset === p.id ? '#2563eb' : '#cbd5e1',
                  backgroundColor: activePreset === p.id ? '#eff6ff' : '#ffffff',
                  color: activePreset === p.id ? '#1d4ed8' : '#475569',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {p.label}
              </button>
            ))}

            {/* As-on Date Picker */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginLeft: '0.45rem' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>As on:</span>
              <input
                type="date"
                value={asOnDate}
                onChange={(e) => {
                  setAsOnDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{
                  padding: '0.35rem 0.6rem',
                  fontSize: '0.78rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  color: '#1e293b',
                  backgroundColor: '#ffffff',
                  outline: 'none',
                }}
              />
            </div>

            {/* Reset */}
            {(asOnDate || searchTerm || hideZeroBalances) && (
              <button
                type="button"
                onClick={handleResetFilters}
                style={{
                  padding: '0.35rem 0.6rem',
                  fontSize: '0.75rem',
                  borderRadius: 6,
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#f8fafc',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                }}
                title="Reset filters"
              >
                <RotateCcw size={12} /> Reset
              </button>
            )}
          </div>

          {/* Right: Search, Zero-Balance Toggle, Expand/Collapse, View Mode */}
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.65rem' }}>
            {/* Search Input */}
            <div style={{ position: 'relative', width: 190 }}>
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#94a3b8',
                }}
              />
              <input
                type="text"
                placeholder="Search ledger / group..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.35rem 0.6rem 0.35rem 1.7rem',
                  fontSize: '0.78rem',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  color: '#1e293b',
                  outline: 'none',
                  backgroundColor: '#ffffff',
                }}
              />
            </div>

            {/* Hide Zero Balances Toggle */}
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: '0.78rem',
                color: '#475569',
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={hideZeroBalances}
                onChange={(e) => setHideZeroBalances(e.target.checked)}
                style={{ cursor: 'pointer', accentColor: '#2563eb' }}
              />
              Hide Zero Balances
            </label>

            {/* Expand / Collapse All */}
            <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #cbd5e1', borderRadius: 6 }}>
              <button
                type="button"
                onClick={handleExpandAll}
                style={{
                  padding: '0.35rem 0.55rem',
                  fontSize: '0.75rem',
                  border: 'none',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  cursor: 'pointer',
                  borderRight: '1px solid #cbd5e1',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                  borderTopLeftRadius: 5,
                  borderBottomLeftRadius: 5,
                }}
                title="Expand All Groups"
              >
                <ChevronsDown size={13} /> Expand
              </button>
              <button
                type="button"
                onClick={handleCollapseAll}
                style={{
                  padding: '0.35rem 0.55rem',
                  fontSize: '0.75rem',
                  border: 'none',
                  backgroundColor: '#ffffff',
                  color: '#475569',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
                  borderTopRightRadius: 5,
                  borderBottomRightRadius: 5,
                }}
                title="Collapse All Groups"
              >
                <ChevronsUp size={13} /> Collapse
              </button>
            </div>

            {/* View Mode Toggle: Two-Sided (Horizontal) vs Statement (Vertical) */}
            <div style={{ display: 'flex', alignItems: 'center', border: '1px solid #cbd5e1', borderRadius: 6 }}>
              <button
                type="button"
                onClick={() => setViewMode('horizontal')}
                style={{
                  padding: '0.35rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  border: 'none',
                  backgroundColor: viewMode === 'horizontal' ? '#eff6ff' : '#ffffff',
                  color: viewMode === 'horizontal' ? '#1d4ed8' : '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  borderTopLeftRadius: 5,
                  borderBottomLeftRadius: 5,
                  borderRight: '1px solid #cbd5e1',
                }}
                title="Horizontal Two-Sided View"
              >
                <Columns size={13} /> Two-Sided
              </button>
              <button
                type="button"
                onClick={() => setViewMode('vertical')}
                style={{
                  padding: '0.35rem 0.6rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  border: 'none',
                  backgroundColor: viewMode === 'vertical' ? '#eff6ff' : '#ffffff',
                  color: viewMode === 'vertical' ? '#1d4ed8' : '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  borderTopRightRadius: 5,
                  borderBottomRightRadius: 5,
                }}
                title="Vertical Statement View"
              >
                <List size={13} /> Statement
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Loading & Error States */}
      {loading && <LoadingState message="Calculating Balance Sheet position..." />}

      {error && !loading && (
        <div
          style={{
            padding: '1rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fee2e2',
            borderRadius: 8,
            color: '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            marginBottom: '1rem',
          }}
        >
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* 4. Report Views */}
      {!loading && !error && reportData && (
        <>
          {viewMode === 'horizontal' ? (
            /* ================================================================ */
            /* VIEW 1: TWO-SIDED HORIZONTAL VIEW                                */
            /* Left Side: Liabilities & Equity | Right Side: Assets            */
            /* ================================================================ */
            <div
              className="bs-horizontal-container"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '1rem',
                marginBottom: '1.5rem',
              }}
            >
              {/* LEFT COLUMN: LIABILITIES & EQUITY */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Header Banner */}
                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    padding: '0.75rem 1rem',
                    borderBottom: '2px solid #cbd5e1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <ShieldCheck size={16} style={{ color: '#4338ca' }} />
                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1e293b' }}>
                      Liabilities & Equity
                    </span>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Capital + Reserves + External Liabilities
                  </span>
                </div>

                {/* Table */}
                <div style={{ flex: 1, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                        <th style={{ padding: '0.55rem 1rem', fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
                          Particulars
                        </th>
                        <th
                          style={{
                            padding: '0.55rem 1rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#475569',
                            textAlign: 'right',
                            width: '180px',
                          }}
                        >
                          Amount (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLiabilitiesGroups.length === 0 ? (
                        <tr>
                          <td colSpan={2} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                            No liabilities or equity groups found.
                          </td>
                        </tr>
                      ) : (
                        filteredLiabilitiesGroups.map((g) => renderGroupRows(g, 0, 'liabilities'))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Left Total Bar */}
                <div
                  style={{
                    padding: '0.85rem 1rem',
                    backgroundColor: '#f8fafc',
                    borderTop: '2px solid #0f172a',
                    borderBottom: '3px double #0f172a',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontWeight: 800,
                    fontSize: '0.95rem',
                    color: '#0f172a',
                  }}
                >
                  <span>Total Liabilities & Equity</span>
                  <span style={{ color: '#4338ca' }}>
                    ₹{formatCurrency(summary.totalLiabilitiesAndEquity)}
                  </span>
                </div>
              </div>

              {/* RIGHT COLUMN: ASSETS */}
              <div
                style={{
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  overflow: 'hidden',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Header Banner */}
                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    padding: '0.75rem 1rem',
                    borderBottom: '2px solid #cbd5e1',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Building2 size={16} style={{ color: '#0284c7' }} />
                    <span style={{ fontWeight: 700, fontSize: '0.9rem', color: '#1e293b' }}>
                      Assets
                    </span>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Fixed Assets + Current Assets + Investments
                  </span>
                </div>

                {/* Table */}
                <div style={{ flex: 1, overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                    <thead>
                      <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                        <th style={{ padding: '0.55rem 1rem', fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
                          Particulars
                        </th>
                        <th
                          style={{
                            padding: '0.55rem 1rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#475569',
                            textAlign: 'right',
                            width: '180px',
                          }}
                        >
                          Amount (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAssetsGroups.length === 0 ? (
                        <tr>
                          <td colSpan={2} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                            No assets groups found.
                          </td>
                        </tr>
                      ) : (
                        filteredAssetsGroups.map((g) => renderGroupRows(g, 0, 'assets'))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Right Total Bar */}
                <div
                  style={{
                    padding: '0.85rem 1rem',
                    backgroundColor: '#f8fafc',
                    borderTop: '2px solid #0f172a',
                    borderBottom: '3px double #0f172a',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontWeight: 800,
                    fontSize: '0.95rem',
                    color: '#0f172a',
                  }}
                >
                  <span>Total Assets</span>
                  <span style={{ color: '#0284c7' }}>
                    ₹{formatCurrency(summary.totalAssets)}
                  </span>
                </div>
              </div>
            </div>
          ) : (
            /* ================================================================ */
            /* VIEW 2: STATEMENT VIEW (VERTICAL)                                */
            /* Section 1: Liabilities & Equity | Section 2: Assets             */
            /* ================================================================ */
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                overflow: 'hidden',
                marginBottom: '1.5rem',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                    <th style={{ padding: '0.65rem 1rem', fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                      Particulars
                    </th>
                    <th
                      style={{
                        padding: '0.65rem 1rem',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: '#475569',
                        textAlign: 'right',
                        width: '200px',
                      }}
                    >
                      Amount (₹)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* SECTION 1: LIABILITIES & EQUITY */}
                  <tr style={{ backgroundColor: '#e2e8f0', borderBottom: '2px solid #cbd5e1' }}>
                    <td colSpan={2} style={{ padding: '0.65rem 1rem', fontWeight: 800, fontSize: '0.85rem', color: '#1e293b' }}>
                      I. LIABILITIES & EQUITY
                    </td>
                  </tr>
                  {filteredLiabilitiesGroups.length === 0 ? (
                    <tr>
                      <td colSpan={2} style={{ padding: '1rem', textAlign: 'center', color: '#94a3b8' }}>
                        No liabilities or equity groups found.
                      </td>
                    </tr>
                  ) : (
                    filteredLiabilitiesGroups.map((g) => renderGroupRows(g, 0, 'liabilities'))
                  )}

                  {/* Liabilities Subtotal */}
                  <tr
                    style={{
                      backgroundColor: '#f8fafc',
                      borderTop: '2px solid #cbd5e1',
                      borderBottom: '2px solid #cbd5e1',
                      fontWeight: 800,
                    }}
                  >
                    <td style={{ padding: '0.75rem 1rem', color: '#0f172a', fontSize: '0.9rem' }}>
                      Total Liabilities & Equity
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#4338ca', fontSize: '0.9rem' }}>
                      ₹{formatCurrency(summary.totalLiabilitiesAndEquity)}
                    </td>
                  </tr>

                  {/* Spacer */}
                  <tr style={{ height: 16, backgroundColor: '#f8fafc' }}>
                    <td colSpan={2} />
                  </tr>

                  {/* SECTION 2: ASSETS */}
                  <tr style={{ backgroundColor: '#e2e8f0', borderBottom: '2px solid #cbd5e1' }}>
                    <td colSpan={2} style={{ padding: '0.65rem 1rem', fontWeight: 800, fontSize: '0.85rem', color: '#1e293b' }}>
                      II. ASSETS
                    </td>
                  </tr>
                  {filteredAssetsGroups.length === 0 ? (
                    <tr>
                      <td colSpan={2} style={{ padding: '1rem', textAlign: 'center', color: '#94a3b8' }}>
                        No assets groups found.
                      </td>
                    </tr>
                  ) : (
                    filteredAssetsGroups.map((g) => renderGroupRows(g, 0, 'assets'))
                  )}

                  {/* Assets Subtotal */}
                  <tr
                    style={{
                      backgroundColor: '#f8fafc',
                      borderTop: '2px solid #cbd5e1',
                      borderBottom: '3px double #0f172a',
                      fontWeight: 800,
                    }}
                  >
                    <td style={{ padding: '0.75rem 1rem', color: '#0f172a', fontSize: '0.9rem' }}>
                      Total Assets
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#0284c7', fontSize: '0.9rem' }}>
                      ₹{formatCurrency(summary.totalAssets)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* 5. Accounting Equation Reconciliation Footnote */}
          <div
            className="no-print"
            style={{
              backgroundColor: '#ffffff',
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              padding: '1rem 1.25rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
              fontSize: '0.825rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#475569' }}>
              <HelpCircle size={16} style={{ color: '#0284c7' }} />
              <span>
                <strong>Accounting Equation:</strong> Total Assets (₹{formatCurrency(summary.totalAssets)}) =
                External Liabilities (₹{formatCurrency(summary.totalLiabilities)}) + Equity ({formatAmountWithSign(summary.totalEquity)})
                {!summary.isBalanced && ` + Difference (₹${formatCurrency(summary.difference)})`}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <span style={{ color: '#64748b' }}>
                Accumulated Net P&L integrated into Capital:
                <strong style={{ color: summary.isProfit ? '#15803d' : '#b91c1c', marginLeft: 4 }}>
                  ₹{formatCurrency(Math.abs(summary.accumulatedNetProfit))} {summary.isProfit ? 'Profit' : 'Loss'}
                </strong>
              </span>
            </div>
          </div>
        </>
      )}

      {/* Print Specific Stylesheet */}
      <style>{`
        @media print {
          .no-print {
            display: none !important;
          }
          .report-page-container {
            padding: 0 !important;
            margin: 0 !important;
            background: #ffffff !important;
          }
          .bs-horizontal-container {
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 12px !important;
          }
          table {
            border: 1px solid #94a3b8 !important;
            page-break-inside: auto;
          }
          tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
          th, td {
            border: 1px solid #cbd5e1 !important;
            padding: 4px 8px !important;
          }
          .bs-group-row {
            background-color: #f1f5f9 !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .bs-ledger-row {
            background-color: #ffffff !important;
          }
        }

        @media (max-width: 900px) {
          .bs-horizontal-container {
            grid-template-columns: 1fr !important;
          }
        }

        .bs-ledger-row:hover {
          background-color: #f1f5f9 !important;
        }

        .bs-group-row:hover {
          background-color: #f1f5f9 !important;
        }
      `}</style>
    </div>
  );
}

