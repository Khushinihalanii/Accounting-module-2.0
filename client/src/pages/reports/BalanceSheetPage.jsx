import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getBalanceSheetReport } from '../../api/reports.js';
import { listBranches } from '../../api/branches.js';
import PeriodQuickFilter, { computePeriodDates, FINANCIAL_YEARS } from '../../components/common/PeriodQuickFilter.jsx';
import ReportHeader from '../../components/common/ReportHeader.jsx';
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
  const { selectedBranch: activeBranchContext, canAccessAllBranches = true, authorizedBranches = [] } = useBranch();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Filters state
  const [asOnDate, setAsOnDate] = useState(
    searchParams.get('asOnDate') || searchParams.get('toDate') || ''
  );
  const [selectedFY, setSelectedFY] = useState(searchParams.get('financialYear') || '');
  const [branchFilter, setBranchFilter] = useState(searchParams.get('branch') || '');
  const [branches, setBranches] = useState([]);
  const [activePreset, setActivePreset] = useState(
    searchParams.get('preset') || (asOnDate ? 'custom' : 'all')
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [hideZeroBalances, setHideZeroBalances] = useState(false);
  const [showMovementColumns, setShowMovementColumns] = useState(false);
  const [viewMode, setViewMode] = useState('horizontal'); // 'horizontal' (two-sided) | 'vertical' (statement)

  // Data state
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Expanded nodes map: Set of group IDs
  const [expandedNodes, setExpandedNodes] = useState(new Set());

  // Load branches for active company
  useEffect(() => {
    let active = true;
    if (!selectedCompany?._id) {
      setBranches([]);
      return;
    }

    listBranches(selectedCompany._id)
      .then((res) => {
        if (!active) return;
        const list = res?.branches || res?.data || (Array.isArray(res) ? res : []);
        const filtered =
          !canAccessAllBranches && authorizedBranches.length > 0
            ? list.filter((b) =>
                authorizedBranches.some((ab) => (ab._id || ab).toString() === b._id.toString())
              )
            : list;
        setBranches(filtered);
      })
      .catch(() => {
        if (active) setBranches([]);
      });

    return () => {
      active = false;
    };
  }, [selectedCompany?._id, canAccessAllBranches, authorizedBranches]);

  // Enforce branch scope for branch-restricted users
  useEffect(() => {
    if (!canAccessAllBranches) {
      const fallbackId =
        activeBranchContext?._id ||
        (authorizedBranches[0]?._id || authorizedBranches[0] || '');
      if (fallbackId && branchFilter !== String(fallbackId)) {
        setBranchFilter(String(fallbackId));
      }
    }
  }, [canAccessAllBranches, activeBranchContext?._id, authorizedBranches, branchFilter]);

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
      if (selectedFY) params.financialYear = selectedFY;
      if (branchFilter && /^[a-fA-F0-9]{24}$/.test(branchFilter)) {
        params.branch = branchFilter;
      }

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
  }, [selectedCompany?._id, asOnDate, selectedFY, branchFilter]);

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
  const applyPreset = useCallback((preset) => {
    setActivePreset(preset);
    setSelectedFY('');
    const { to } = computePeriodDates(preset, selectedCompany);
    setAsOnDate(to);
  }, [selectedCompany]);

  useEffect(() => {
    if (selectedCompany && activePreset === 'current_fy' && !asOnDate) {
      applyPreset('current_fy');
    }
  }, [selectedCompany, activePreset, asOnDate, applyPreset]);

  const handleFYChange = (fyValue) => {
    if (!fyValue) {
      setSelectedFY('');
      return;
    }
    const match = FINANCIAL_YEARS.find((f) => f.value === fyValue);
    if (match) {
      setSelectedFY(fyValue);
      setActivePreset('fy_dropdown');
      setAsOnDate(match.to);
    }
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setHideZeroBalances(false);
    if (canAccessAllBranches) {
      setBranchFilter('');
    }
    applyPreset('current_fy');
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
    if (branchFilter && /^[a-fA-F0-9]{24}$/.test(branchFilter)) {
      params.set('branch', branchFilter);
    }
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
    const expectedType = isAssets ? 'Dr' : 'Cr';

    const groupClosingAmount =
      group.closingBalance !== undefined
        ? group.closingBalance
        : Math.abs(group.totalAmount || 0);
    const groupClosingType =
      group.closingBalanceType ||
      ((group.totalAmount || 0) >= 0 ? expectedType : isAssets ? 'Cr' : 'Dr');
    const isContraGroup = groupClosingAmount !== 0 && groupClosingType !== expectedType;
    const groupTitle = `Opening: ₹${formatCurrency(group.openingBalance || 0)} ${group.openingBalanceType || expectedType} | Total Dr: ₹${formatCurrency(group.totalDebit || 0)} | Total Cr: ₹${formatCurrency(group.totalCredit || 0)}${group.adjustmentAmount ? ` | Adj: ₹${formatCurrency(Math.abs(group.adjustmentAmount))}` : ''} | Closing: ₹${formatCurrency(groupClosingAmount)} ${groupClosingType}`;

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
        title={groupTitle}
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

        {showMovementColumns && (
          <>
            <td
              style={{
                padding: '0.65rem 0.65rem',
                textAlign: 'right',
                fontWeight: 600,
                color: (group.openingBalance || 0) !== 0 ? '#475569' : '#94a3b8',
                fontSize: '0.78rem',
                whiteSpace: 'nowrap',
              }}
            >
              ₹{formatCurrency(group.openingBalance || 0)}{' '}
              <span style={{ fontSize: '0.66rem', fontWeight: 700 }}>
                {group.openingBalanceType || expectedType}
              </span>
            </td>
            <td
              style={{
                padding: '0.65rem 0.65rem',
                textAlign: 'right',
                fontWeight: 600,
                color: (group.totalDebit || 0) !== 0 ? '#0369a1' : '#94a3b8',
                fontSize: '0.78rem',
                whiteSpace: 'nowrap',
              }}
            >
              ₹{formatCurrency(group.totalDebit || 0)}
            </td>
            <td
              style={{
                padding: '0.65rem 0.65rem',
                textAlign: 'right',
                fontWeight: 600,
                color: (group.totalCredit || 0) !== 0 ? '#6366f1' : '#94a3b8',
                fontSize: '0.78rem',
                whiteSpace: 'nowrap',
              }}
            >
              ₹{formatCurrency(group.totalCredit || 0)}
            </td>
          </>
        )}

        <td
          style={{
            padding: '0.65rem 1rem',
            textAlign: 'right',
            fontWeight: 700,
            color:
              groupClosingAmount === 0
                ? '#94a3b8'
                : isContraGroup
                ? '#dc2626'
                : amountColor,
            fontSize: depth === 0 ? '0.9rem' : '0.85rem',
            width: showMovementColumns ? '155px' : '185px',
            whiteSpace: 'nowrap',
          }}
        >
          ₹{formatCurrency(groupClosingAmount)}
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              marginLeft: 4,
              color:
                groupClosingAmount === 0
                  ? '#94a3b8'
                  : isContraGroup
                  ? '#dc2626'
                  : groupClosingType === 'Dr'
                  ? '#0284c7'
                  : '#6366f1',
            }}
          >
            {groupClosingType}
          </span>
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
          const ledgerClosingAmount = ledger.closingBalance ?? 0;
          const ledgerClosingType = ledger.closingBalanceType || expectedType;
          const isContraLedger = ledgerClosingAmount !== 0 && ledgerClosingType !== expectedType;
          const ledgerBreakdownTitle = isPL
            ? `Profit & Loss Account | Closing: ₹${formatCurrency(ledgerClosingAmount)} ${ledgerClosingType}`
            : `Opening: ₹${formatCurrency(ledger.openingBalance || 0)} ${ledger.openingBalanceType || expectedType} | Total Dr: ₹${formatCurrency(ledger.totalDebit || 0)} | Total Cr: ₹${formatCurrency(ledger.totalCredit || 0)}${ledger.adjustmentAmount ? ` | Adj: ₹${formatCurrency(Math.abs(ledger.adjustmentAmount))}` : ''} | Closing: ₹${formatCurrency(ledgerClosingAmount)} ${ledgerClosingType} — Click to drill down`;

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
              title={ledgerBreakdownTitle}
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

              {showMovementColumns && (
                <>
                  <td
                    style={{
                      padding: '0.5rem 0.65rem',
                      textAlign: 'right',
                      fontSize: '0.775rem',
                      color: (ledger.openingBalance || 0) !== 0 ? '#475569' : '#94a3b8',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ₹{formatCurrency(ledger.openingBalance || 0)}{' '}
                    <span style={{ fontSize: '0.65rem', fontWeight: 700 }}>
                      {ledger.openingBalanceType || expectedType}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: '0.5rem 0.65rem',
                      textAlign: 'right',
                      fontSize: '0.775rem',
                      color: (ledger.totalDebit || 0) !== 0 ? '#0369a1' : '#94a3b8',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ₹{formatCurrency(ledger.totalDebit || 0)}
                  </td>
                  <td
                    style={{
                      padding: '0.5rem 0.65rem',
                      textAlign: 'right',
                      fontSize: '0.775rem',
                      color: (ledger.totalCredit || 0) !== 0 ? '#6366f1' : '#94a3b8',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    ₹{formatCurrency(ledger.totalCredit || 0)}
                  </td>
                </>
              )}

              <td
                style={{
                  padding: '0.5rem 1rem',
                  textAlign: 'right',
                  fontSize: '0.825rem',
                  color:
                    ledgerClosingAmount === 0
                      ? '#94a3b8'
                      : isContraLedger
                      ? '#dc2626'
                      : '#0f172a',
                  fontWeight: ledgerClosingAmount !== 0 ? 600 : 400,
                  width: showMovementColumns ? '155px' : '185px',
                  whiteSpace: 'nowrap',
                }}
              >
                ₹{formatCurrency(ledgerClosingAmount)}
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    marginLeft: 4,
                    color:
                      ledgerClosingAmount === 0
                        ? '#94a3b8'
                        : isContraLedger
                        ? '#dc2626'
                        : ledgerClosingType === 'Dr'
                        ? '#0284c7'
                        : '#6366f1',
                  }}
                >
                  {ledgerClosingType}
                </span>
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
      {/* 1. Header Section */}
      <ReportHeader
        icon={FileSpreadsheet}
        title="Balance Sheet"
        badge={
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 12,
              backgroundColor: summary.isBalanced ? '#dcfce7' : '#fee2e2',
              color: summary.isBalanced ? '#15803d' : '#b91c1c',
              border: `1px solid ${summary.isBalanced ? '#bbf7d0' : '#fecaca'}`,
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
        }
        subtitle={
          <span>
            Company: <strong>{selectedCompany?.name || 'Default Company'}</strong>
            {' • '}
            Branch:{' '}
            <strong>
              {branchFilter
                ? branches.find((b) => String(b._id) === String(branchFilter))?.name || 'Selected Branch'
                : 'All Branches'}
            </strong>
            {' • '}
            As on: <strong>{reportData?.period?.displayAsOnDate || (asOnDate ? formatDisplayDate(asOnDate) : 'All Dates')}</strong>
            {(reportData?.period?.financialYear || selectedFY || selectedCompany?.financialYearFrom) && (
              <>
                {' • '}
                FY:{' '}
                <strong>
                  {reportData?.period?.financialYear ||
                    selectedFY ||
                    formatDisplayDate(selectedCompany.financialYearFrom)}
                </strong>
              </>
            )}
          </span>
        }
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={fetchReport}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.825rem' }}
              title="Refresh Balance Sheet"
            >
              <RotateCcw size={14} />
              <span>Refresh</span>
            </button>

            <Link
              to="/reports/profit-loss"
              className="btn btn-secondary"
              style={{
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <TrendingUp size={14} style={{ color: '#16a34a' }} /> Profit & Loss A/c
            </Link>

            <Link
              to="/reports/trial-balance"
              className="btn btn-secondary"
              style={{
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <Scale size={14} style={{ color: '#2563eb' }} /> Trial Balance
            </Link>

            <Link
              to="/reports/daybook"
              className="btn btn-secondary"
              style={{
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <CalendarDays size={14} style={{ color: '#0891b2' }} /> Day Book
            </Link>

            <button
              type="button"
              onClick={handlePrint}
              className="btn btn-secondary"
              style={{
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                cursor: 'pointer',
              }}
            >
              <Printer size={14} /> Print Statement
            </button>
          </>
        }
      />

      {/* 2. Filter Bar & Controls */}
      <div
        className="card report-filter-card no-print"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: 10,
          border: '1px solid #e2e8f0',
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'flex-start',
            gap: '1.25rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
              Cut-off Period
            </span>
            <PeriodQuickFilter
              activePreset={activePreset}
              selectedFY={selectedFY}
              onApplyPreset={applyPreset}
              onFYChange={handleFYChange}
              label=""
            />
          </div>

          {/* Branch Filter */}
          {branches.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: '175px' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
                Branch
              </span>
              <select
                className="form-select"
                value={branchFilter}
                disabled={!canAccessAllBranches && branches.length <= 1}
                onChange={(e) => setBranchFilter(e.target.value)}
                style={{ height: '34px', fontSize: '0.85rem' }}
                aria-label="Filter Balance Sheet by Branch"
              >
                {canAccessAllBranches && <option value="">All Branches</option>}
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} {b.code ? `(${b.code})` : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* As-on Date Picker */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', minWidth: '160px' }}>
            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase' }}>
              As On Date
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <input
                type="date"
                className="form-input"
                value={asOnDate}
                onChange={(e) => {
                  setAsOnDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{ height: '34px', fontSize: '0.85rem' }}
              />
              {(asOnDate || selectedFY || branchFilter || searchTerm || hideZeroBalances) && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleResetFilters}
                  style={{
                    height: '34px',
                    padding: '0 0.65rem',
                    fontSize: '0.78rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                  title="Reset filters"
                >
                  <RotateCcw size={12} /> Clear
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Second row: Search, Zero-Balance Toggle, Expand/Collapse, View Mode */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            marginTop: '0.65rem',
            paddingTop: '0.65rem',
            borderTop: '1px solid #f1f5f9',
            flexWrap: 'wrap',
          }}
        >
          {/* Search Input */}
          <div style={{ position: 'relative', width: 220, maxWidth: '100%' }}>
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
              placeholder="Search ledger / group..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.35rem 0.65rem 0.35rem 2rem',
                fontSize: '0.8rem',
                borderRadius: 5,
                border: '1px solid #cbd5e1',
                outline: 'none',
              }}
            />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            {/* Show Opening / Dr / Cr Breakdown Toggle */}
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
              title="Display Opening Balance, Total Debit, Total Credit, and Closing Balance columns"
            >
              <input
                type="checkbox"
                checked={showMovementColumns}
                onChange={(e) => setShowMovementColumns(e.target.checked)}
                style={{ cursor: 'pointer', accentColor: '#2563eb' }}
              />
              Show Opening / Dr / Cr
            </label>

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
            <div style={{ display: 'flex', gap: 4 }}>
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
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontWeight: 500,
                }}
                title="Expand All Groups"
              >
                <ChevronsDown size={13} /> Expand All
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
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontWeight: 500,
                }}
                title="Collapse All Groups"
              >
                <ChevronsUp size={13} /> Collapse All
              </button>
            </div>

            {/* View Mode Toggle: Two-Sided (Horizontal) vs Statement (Vertical) */}
            <div style={{ display: 'flex', backgroundColor: '#f1f5f9', borderRadius: 6, padding: 2 }}>
              <button
                type="button"
                onClick={() => setViewMode('horizontal')}
                style={{
                  padding: '0.25rem 0.55rem',
                  fontSize: '0.75rem',
                  border: 'none',
                  borderRadius: 4,
                  fontWeight: viewMode === 'horizontal' ? 700 : 500,
                  backgroundColor: viewMode === 'horizontal' ? '#ffffff' : 'transparent',
                  color: viewMode === 'horizontal' ? '#2563eb' : '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  boxShadow: viewMode === 'horizontal' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
                title="Horizontal Two-Sided View"
              >
                <Columns size={13} /> Two-Sided
              </button>
              <button
                type="button"
                onClick={() => setViewMode('vertical')}
                style={{
                  padding: '0.25rem 0.55rem',
                  fontSize: '0.75rem',
                  border: 'none',
                  borderRadius: 4,
                  fontWeight: viewMode === 'vertical' ? 700 : 500,
                  backgroundColor: viewMode === 'vertical' ? '#ffffff' : 'transparent',
                  color: viewMode === 'vertical' ? '#2563eb' : '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  boxShadow: viewMode === 'vertical' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
                title="Vertical Statement View"
              >
                <List size={13} /> Statement
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. KPI Summary Cards */}
      <div
        className="report-summary-grid bs-kpi-grid no-print"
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
                        {showMovementColumns && (
                          <>
                            <th style={{ padding: '0.55rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              Opening (₹)
                            </th>
                            <th style={{ padding: '0.55rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              Debit (₹)
                            </th>
                            <th style={{ padding: '0.55rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              Credit (₹)
                            </th>
                          </>
                        )}
                        <th
                          style={{
                            padding: '0.55rem 1rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#475569',
                            textAlign: 'right',
                            width: showMovementColumns ? '155px' : '185px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Closing Balance (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredLiabilitiesGroups.length === 0 ? (
                        <tr>
                          <td colSpan={showMovementColumns ? 5 : 2} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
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
                        {showMovementColumns && (
                          <>
                            <th style={{ padding: '0.55rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              Opening (₹)
                            </th>
                            <th style={{ padding: '0.55rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              Debit (₹)
                            </th>
                            <th style={{ padding: '0.55rem 0.65rem', fontSize: '0.72rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                              Credit (₹)
                            </th>
                          </>
                        )}
                        <th
                          style={{
                            padding: '0.55rem 1rem',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: '#475569',
                            textAlign: 'right',
                            width: showMovementColumns ? '155px' : '185px',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          Closing Balance (₹)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredAssetsGroups.length === 0 ? (
                        <tr>
                          <td colSpan={showMovementColumns ? 5 : 2} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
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
              <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f1f5f9', borderBottom: '1px solid #cbd5e1' }}>
                    <th style={{ padding: '0.65rem 1rem', fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>
                      Particulars
                    </th>
                    {showMovementColumns && (
                      <>
                        <th style={{ padding: '0.65rem 0.65rem', fontSize: '0.74rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          Opening (₹)
                        </th>
                        <th style={{ padding: '0.65rem 0.65rem', fontSize: '0.74rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          Debit (₹)
                        </th>
                        <th style={{ padding: '0.65rem 0.65rem', fontSize: '0.74rem', fontWeight: 700, color: '#475569', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          Credit (₹)
                        </th>
                      </>
                    )}
                    <th
                      style={{
                        padding: '0.65rem 1rem',
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        color: '#475569',
                        textAlign: 'right',
                        width: '200px',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Closing Balance (₹)
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {/* SECTION 1: LIABILITIES & EQUITY */}
                  <tr style={{ backgroundColor: '#e2e8f0', borderBottom: '2px solid #cbd5e1' }}>
                    <td colSpan={showMovementColumns ? 5 : 2} style={{ padding: '0.65rem 1rem', fontWeight: 800, fontSize: '0.85rem', color: '#1e293b' }}>
                      I. LIABILITIES & EQUITY
                    </td>
                  </tr>
                  {filteredLiabilitiesGroups.length === 0 ? (
                    <tr>
                      <td colSpan={showMovementColumns ? 5 : 2} style={{ padding: '1rem', textAlign: 'center', color: '#94a3b8' }}>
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
                    <td colSpan={showMovementColumns ? 4 : 1} style={{ padding: '0.75rem 1rem', color: '#0f172a', fontSize: '0.9rem' }}>
                      Total Liabilities & Equity
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#4338ca', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
                      ₹{formatCurrency(summary.totalLiabilitiesAndEquity)}
                    </td>
                  </tr>

                  {/* Spacer */}
                  <tr style={{ height: 16, backgroundColor: '#f8fafc' }}>
                    <td colSpan={showMovementColumns ? 5 : 2} />
                  </tr>

                  {/* SECTION 2: ASSETS */}
                  <tr style={{ backgroundColor: '#e2e8f0', borderBottom: '2px solid #cbd5e1' }}>
                    <td colSpan={showMovementColumns ? 5 : 2} style={{ padding: '0.65rem 1rem', fontWeight: 800, fontSize: '0.85rem', color: '#1e293b' }}>
                      II. ASSETS
                    </td>
                  </tr>
                  {filteredAssetsGroups.length === 0 ? (
                    <tr>
                      <td colSpan={showMovementColumns ? 5 : 2} style={{ padding: '1rem', textAlign: 'center', color: '#94a3b8' }}>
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
                    <td colSpan={showMovementColumns ? 4 : 1} style={{ padding: '0.75rem 1rem', color: '#0f172a', fontSize: '0.9rem' }}>
                      Total Assets
                    </td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#0284c7', fontSize: '0.9rem', whiteSpace: 'nowrap' }}>
                      ₹{formatCurrency(summary.totalAssets)}
                    </td>
                  </tr>
                </tbody>
              </table>
              </div>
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

