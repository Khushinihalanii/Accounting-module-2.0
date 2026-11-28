import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getProfitLossReport } from '../../api/reports.js';
import { branchesApi } from '../../api/branches.js';
import { branchGroupsApi } from '../../api/branchGroups.js';
import PeriodQuickFilter, { computePeriodDates, FINANCIAL_YEARS } from '../../components/common/PeriodQuickFilter.jsx';
import ReportHeader from '../../components/common/ReportHeader.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  CalendarDays,
  Scale,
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
  ArrowRight,
  Split,
  Columns,
  List,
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

export default function ProfitLossPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Filters state
  const [fromDate, setFromDate] = useState(searchParams.get('fromDate') || '');
  const [toDate, setToDate] = useState(searchParams.get('toDate') || '');
  const [activePreset, setActivePreset] = useState(searchParams.get('preset') || 'current_fy');
  const [selectedFY, setSelectedFY] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [hideZeroBalances, setHideZeroBalances] = useState(false);
  const [viewMode, setViewMode] = useState('statement'); // 'statement' (vertical) | 'tformat' (side-by-side)

  // Data state
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Expanded nodes map: Set of group IDs
  const [expandedNodes, setExpandedNodes] = useState(new Set());

  // Branch and Branch Group Filter States
  const [branches, setBranches] = useState([]);
  const [branchGroups, setBranchGroups] = useState([]);
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [selectedBranchGroup, setSelectedBranchGroup] = useState('all');

  useEffect(() => {
    if (!selectedCompany?._id) return;
    const fetchOrgFilters = async () => {
      try {
        const [bRes, bgRes] = await Promise.all([
          branchesApi.listByCompany(selectedCompany._id).catch(() => ({ branches: [] })),
          branchGroupsApi.listByCompany(selectedCompany._id).catch(() => ({ groups: [] })),
        ]);
        setBranches(bRes?.branches || []);
        setBranchGroups(bgRes?.groups || []);
      } catch (err) {
        console.error('Failed to load branches / branch groups for P&L:', err);
      }
    };
    fetchOrgFilters();
  }, [selectedCompany?._id]);

  // 1. Fetch Profit & Loss Report
  const fetchReport = useCallback(async () => {
    if (!selectedCompany?._id) {
      setReportData(null);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const params = {};
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;
      if (selectedBranch !== 'all') params.branchId = selectedBranch;
      if (selectedBranchGroup !== 'all') params.branchGroupId = selectedBranchGroup;

      const res = await getProfitLossReport(selectedCompany._id, params);
      const data = res.data || res;
      setReportData(data);

      // Default: Expand root groups
      const initialExpanded = new Set();
      (data.incomeHierarchy || []).forEach((r) => initialExpanded.add(r._id.toString()));
      (data.expenseHierarchy || []).forEach((r) => initialExpanded.add(r._id.toString()));
      setExpandedNodes(initialExpanded);
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          err.message ||
          'Failed to load Profit & Loss report'
      );
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, fromDate, toDate, selectedBranch, selectedBranchGroup]);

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
    const collectIds = (nodes) => {
      for (const n of nodes) {
        allIds.add(n._id.toString());
        if (n.subgroups && n.subgroups.length > 0) {
          collectIds(n.subgroups);
        }
      }
    };
    collectIds(reportData.incomeHierarchy || []);
    collectIds(reportData.expenseHierarchy || []);
    setExpandedNodes(allIds);
  };

  const handleCollapseAll = () => {
    setExpandedNodes(new Set());
  };

  // Period Presets
  const applyPreset = useCallback((preset) => {
    setActivePreset(preset);
    setSelectedFY('');
    const { from, to } = computePeriodDates(preset, selectedCompany);
    setFromDate(from);
    setToDate(to);
  }, [selectedCompany]);

  useEffect(() => {
    if (selectedCompany && activePreset === 'current_fy' && !fromDate && !toDate) {
      applyPreset('current_fy');
    }
  }, [selectedCompany, activePreset, fromDate, toDate, applyPreset]);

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

  const handleCustomDateChange = (from, to) => {
    setActivePreset('custom');
    setSelectedFY('');
    if (from !== undefined) setFromDate(from);
    if (to !== undefined) setToDate(to);
  };

  const handleResetFilters = () => {
    applyPreset('current_fy');
    setSelectedBranch('all');
    setSelectedBranchGroup('all');
  };

  // Drill-down to Ledger Report
  const handleLedgerClick = (ledgerId) => {
    const params = new URLSearchParams();
    params.set('ledgerId', ledgerId);
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    navigate(`/reports/ledger?${params.toString()}`);
  };

  const handlePrint = () => {
    window.print();
  };

  // Filter groups recursively based on search and hideZeroBalances
  const filterGroupNode = useCallback(
    (node) => {
      const term = searchTerm.trim().toLowerCase();

      let matchingLedgers = node.ledgers || [];
      if (hideZeroBalances) {
        matchingLedgers = matchingLedgers.filter((l) => Math.abs(l.netAmount) > 0);
      }
      if (term) {
        matchingLedgers = matchingLedgers.filter(
          (l) =>
            l.name.toLowerCase().includes(term) ||
            (l.code && l.code.toLowerCase().includes(term))
        );
      }

      let matchingSubgroups = [];
      if (node.subgroups && node.subgroups.length > 0) {
        matchingSubgroups = node.subgroups
          .map((sub) => filterGroupNode(sub))
          .filter(Boolean);
      }

      const isGroupMatching = term
        ? node.name.toLowerCase().includes(term) ||
          (node.code && node.code.toLowerCase().includes(term))
        : true;

      const hasActivity = !hideZeroBalances || Math.abs(node.totalAmount) > 0;

      if (
        matchingLedgers.length > 0 ||
        matchingSubgroups.length > 0 ||
        (isGroupMatching && hasActivity)
      ) {
        return {
          ...node,
          ledgers: term && !isGroupMatching ? matchingLedgers : node.ledgers,
          subgroups: matchingSubgroups,
        };
      }

      return null;
    },
    [searchTerm, hideZeroBalances]
  );

  const filterTree = useCallback(
    (groups) => {
      if (!groups) return [];
      if (!searchTerm && !hideZeroBalances) return groups;
      return groups.map((g) => filterGroupNode(g)).filter(Boolean);
    },
    [searchTerm, hideZeroBalances, filterGroupNode]
  );

  const filteredDirectIncome = useMemo(
    () => filterTree(reportData?.tradingAccount?.directIncome?.groups || []),
    [reportData, filterTree]
  );
  const filteredDirectExpenses = useMemo(
    () => filterTree(reportData?.tradingAccount?.directExpenses?.groups || []),
    [reportData, filterTree]
  );
  const filteredIndirectIncome = useMemo(
    () => filterTree(reportData?.profitLossAccount?.indirectIncome?.groups || []),
    [reportData, filterTree]
  );
  const filteredIndirectExpenses = useMemo(
    () => filterTree(reportData?.profitLossAccount?.indirectExpenses?.groups || []),
    [reportData, filterTree]
  );

  // Render group and ledger rows
  const renderGroupRows = (group, depth = 0, sectionType = 'income') => {
    const isExpanded = expandedNodes.has(group._id.toString());
    const hasChildren =
      (group.subgroups && group.subgroups.length > 0) ||
      (group.ledgers && group.ledgers.length > 0);

    const rows = [];
    const isIncome = sectionType === 'income';
    const amountColor = isIncome ? '#047857' : '#b45309';

    // Group Row
    rows.push(
      <tr
        key={`group-${group._id}`}
        style={{
          backgroundColor: depth === 0 ? '#f8fafc' : '#ffffff',
          fontWeight: 600,
          borderBottom: '1px solid #f1f5f9',
          cursor: hasChildren ? 'pointer' : 'default',
        }}
        onClick={() => hasChildren && toggleNode(group._id)}
      >
        <td
          style={{
            padding: '0.65rem 1rem',
            paddingLeft: `${depth * 20 + 16}px`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {hasChildren ? (
              <span style={{ color: '#64748b', display: 'inline-flex', alignItems: 'center' }}>
                {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </span>
            ) : (
              <span style={{ width: 15 }} />
            )}

            {isExpanded ? (
              <FolderOpen size={16} style={{ color: isIncome ? '#059669' : '#d97706' }} />
            ) : (
              <Folder size={16} style={{ color: '#64748b' }} />
            )}

            <span
              style={{
                color: depth === 0 ? '#0f172a' : '#1e293b',
                fontSize: depth === 0 ? '0.9rem' : '0.85rem',
                fontWeight: depth === 0 ? 700 : 600,
              }}
            >
              {group.name}
              {group.code && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    color: '#64748b',
                    marginLeft: 6,
                    fontWeight: 400,
                  }}
                >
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
            fontSize: '0.875rem',
            width: '200px',
          }}
        >
          {group.totalAmount !== 0 ? `₹${formatCurrency(group.totalAmount)}` : '—'}
        </td>
      </tr>
    );

    // If expanded, render child subgroups and ledgers
    if (isExpanded) {
      if (group.subgroups && group.subgroups.length > 0) {
        group.subgroups.forEach((sub) => {
          rows.push(...renderGroupRows(sub, depth + 1, sectionType));
        });
      }

      if (group.ledgers && group.ledgers.length > 0) {
        const displayedLedgers = hideZeroBalances
          ? group.ledgers.filter((l) => Math.abs(l.netAmount) > 0)
          : group.ledgers;

        displayedLedgers.forEach((ledger) => {
          rows.push(
            <tr
              key={`ledger-${ledger._id}`}
              className="pnl-ledger-row"
              onClick={() => handleLedgerClick(ledger._id)}
              style={{
                backgroundColor: '#ffffff',
                borderBottom: '1px solid #f8fafc',
                cursor: 'pointer',
                transition: 'background-color 0.15s ease',
              }}
              title={`Click to drill down into Ledger Report for ${ledger.name}`}
            >
              <td
                style={{
                  padding: '0.5rem 1rem',
                  paddingLeft: `${(depth + 1) * 20 + 20}px`,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <BookOpen size={13} style={{ color: '#0284c7', flexShrink: 0 }} />
                    <span style={{ color: '#334155', fontSize: '0.825rem', fontWeight: 500 }}>
                      {ledger.name}
                    </span>
                    {ledger.code && (
                      <span style={{ fontSize: '0.7rem', color: '#64748b', fontFamily: 'monospace' }}>
                        [{ledger.code}]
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
                    View <ExternalLink size={10} />
                  </span>
                </div>
              </td>

              <td
                style={{
                  padding: '0.5rem 1rem',
                  textAlign: 'right',
                  fontSize: '0.825rem',
                  color: ledger.netAmount !== 0 ? (isIncome ? '#047857' : '#b45309') : '#94a3b8',
                  fontWeight: ledger.netAmount !== 0 ? 600 : 400,
                  width: '200px',
                }}
              >
                {ledger.netAmount !== 0 ? `₹${formatCurrency(ledger.netAmount)}` : '—'}
              </td>
            </tr>
          );
        });
      }
    }

    return rows;
  };

  const summary = reportData?.summary || {
    totalDirectIncome: 0,
    totalDirectExpenses: 0,
    grossProfit: 0,
    grossLoss: 0,
    isGrossProfit: true,
    totalIndirectIncome: 0,
    totalIndirectExpenses: 0,
    totalIncome: 0,
    totalExpenses: 0,
    netProfit: 0,
    netLoss: 0,
    isNetProfit: true,
    grossMarginPercent: 0,
    netMarginPercent: 0,
  };

  return (
    <div className="report-page-container">
      {/* 1. Header Section */}
      <ReportHeader
        icon={TrendingUp}
        title="Profit & Loss A/c"
        badge={
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 12,
              backgroundColor: summary.isNetProfit ? '#dcfce7' : '#fee2e2',
              color: summary.isNetProfit ? '#15803d' : '#b91c1c',
              border: `1px solid ${summary.isNetProfit ? '#bbf7d0' : '#fecaca'}`,
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
            }}
          >
            {summary.isNetProfit ? 'Net Profit' : 'Net Loss'}
          </span>
        }
        subtitle={
          <span>
            Company: <strong>{selectedCompany?.name || 'Default Company'}</strong>
            {' • '}
            Period:{' '}
            <strong>
              {fromDate && toDate
                ? `${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}`
                : fromDate
                ? `From ${formatDisplayDate(fromDate)}`
                : toDate
                ? `Up to ${formatDisplayDate(toDate)}`
                : 'All Dates'}
            </strong>
            {selectedCompany?.financialYearFrom && (
              <>
                {' • '}
                FY Starting: <strong>{formatDisplayDate(selectedCompany.financialYearFrom)}</strong>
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
              title="Refresh Profit & Loss"
            >
              <RotateCcw size={14} />
              <span>Refresh</span>
            </button>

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
              <CalendarDays size={14} style={{ color: '#2563eb' }} /> Day Book
            </Link>

            <Link
              to="/reports/ledger"
              className="btn btn-secondary"
              style={{
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
              }}
            >
              <BookOpen size={14} style={{ color: '#0284c7' }} /> Ledger Report
            </Link>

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
            >
              <Printer size={14} /> Print Statement
            </button>
          </>
        }
      />

      {/* 2. Filter & Presets Toolbar */}
      <div
        className="card report-filter-card no-print"
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 10,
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
              Accounting Period
            </span>
            <PeriodQuickFilter
              activePreset={activePreset}
              selectedFY={selectedFY}
              onApplyPreset={applyPreset}
              onFYChange={handleFYChange}
              label=""
            />
          </div>

          {/* Branch & Branch Group Organization Filters */}
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ minWidth: '150px' }}>
              <span style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                Branch Group
              </span>
              <select
                className="form-select"
                value={selectedBranchGroup}
                onChange={(e) => setSelectedBranchGroup(e.target.value)}
                style={{ width: '100%', height: '34px', fontSize: '0.85rem' }}
              >
                <option value="all">All Groups</option>
                {branchGroups.map((g) => (
                  <option key={g._id} value={g._id}>
                    {g.name} {g.code ? `(${g.code})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ minWidth: '150px' }}>
              <span style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                Branch
              </span>
              <select
                className="form-select"
                value={selectedBranch}
                onChange={(e) => setSelectedBranch(e.target.value)}
                style={{ width: '100%', height: '34px', fontSize: '0.85rem' }}
              >
                <option value="all">All Branches (Consolidated)</option>
                {branches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Custom Date Inputs */}
          <div className="report-date-range-group" style={{ display: 'flex', alignItems: 'flex-end', gap: '0.5rem', minWidth: '290px' }}>
            <div className="report-date-input-wrapper" style={{ flex: 1, minWidth: '135px' }}>
              <span style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                From Date
              </span>
              <input
                type="date"
                className="form-input"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{ width: '100%', height: '34px', fontSize: '0.85rem' }}
              />
            </div>

            <div className="report-date-input-wrapper" style={{ flex: 1, minWidth: '135px' }}>
              <span style={{ display: 'block', fontSize: '0.78rem', fontWeight: 600, color: '#475569', marginBottom: '0.35rem', textTransform: 'uppercase' }}>
                To Date
              </span>
              <input
                type="date"
                className="form-input"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{ width: '100%', height: '34px', fontSize: '0.85rem' }}
              />
            </div>

            {(fromDate || toDate || selectedBranch !== 'all' || selectedBranchGroup !== 'all') && (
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
                title="Reset date filter"
              >
                <RotateCcw size={12} /> Clear
              </button>
            )}
          </div>
        </div>

        {/* Second Row: Search, View Controls, Expand/Collapse */}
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
          {/* Real-time search */}
          <div style={{ position: 'relative', width: '280px', maxWidth: '100%' }}>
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
              placeholder="Filter by group or ledger name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.35rem 0.65rem 0.35rem 2rem',
                fontSize: '0.8rem',
                border: '1px solid #cbd5e1',
                borderRadius: 5,
                outline: 'none',
              }}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                style={{
                  position: 'absolute',
                  right: 8,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  border: 'none',
                  background: 'transparent',
                  color: '#94a3b8',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                ×
              </button>
            )}
          </div>

          {/* View Mode & Expand/Collapse */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label
              style={{
                fontSize: '0.78rem',
                color: '#475569',
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                cursor: 'pointer',
                userSelect: 'none',
              }}
            >
              <input
                type="checkbox"
                checked={hideZeroBalances}
                onChange={(e) => setHideZeroBalances(e.target.checked)}
                style={{ cursor: 'pointer' }}
              />
              Hide Zero Balances
            </label>

            {/* View Layout Toggle */}
            <div style={{ display: 'flex', backgroundColor: '#f1f5f9', borderRadius: 6, padding: 2 }}>
              <button
                type="button"
                onClick={() => setViewMode('statement')}
                style={{
                  padding: '0.25rem 0.55rem',
                  fontSize: '0.75rem',
                  border: 'none',
                  borderRadius: 4,
                  fontWeight: viewMode === 'statement' ? 700 : 500,
                  backgroundColor: viewMode === 'statement' ? '#ffffff' : 'transparent',
                  color: viewMode === 'statement' ? '#2563eb' : '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  boxShadow: viewMode === 'statement' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                <List size={13} /> Statement
              </button>
              <button
                type="button"
                onClick={() => setViewMode('tformat')}
                style={{
                  padding: '0.25rem 0.55rem',
                  fontSize: '0.75rem',
                  border: 'none',
                  borderRadius: 4,
                  fontWeight: viewMode === 'tformat' ? 700 : 500,
                  backgroundColor: viewMode === 'tformat' ? '#ffffff' : 'transparent',
                  color: viewMode === 'tformat' ? '#2563eb' : '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  boxShadow: viewMode === 'tformat' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                <Columns size={13} /> Side-by-Side (T-Format)
              </button>
            </div>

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
                title="Expand all groups"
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
                title="Collapse all groups"
              >
                <ChevronsUp size={13} /> Collapse All
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Summary KPI Cards */}
      <div
        className="report-summary-grid no-print"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        {/* Total Income */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Total Income
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#047857', marginTop: 3 }}>
              ₹{formatCurrency(summary.totalIncome)}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
              Direct: ₹{formatCurrency(summary.totalDirectIncome)} • Indirect: ₹{formatCurrency(summary.totalIndirectIncome)}
            </div>
          </div>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#047857',
            }}
          >
            <TrendingUp size={22} />
          </div>
        </div>

        {/* Total Expenses */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              Total Expenses
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b45309', marginTop: 3 }}>
              ₹{formatCurrency(summary.totalExpenses)}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
              Direct: ₹{formatCurrency(summary.totalDirectExpenses)} • Indirect: ₹{formatCurrency(summary.totalIndirectExpenses)}
            </div>
          </div>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: '#fffbeb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#b45309',
            }}
          >
            <TrendingDown size={22} />
          </div>
        </div>

        {/* Gross Profit / Loss */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', textTransform: 'uppercase' }}>
              {summary.isGrossProfit ? 'Gross Profit' : 'Gross Loss'}
            </div>
            <div
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: summary.isGrossProfit ? '#1d4ed8' : '#e11d48',
                marginTop: 3,
              }}
            >
              ₹{formatCurrency(summary.isGrossProfit ? summary.grossProfit : summary.grossLoss)}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
              Gross Margin: {summary.grossMarginPercent}%
            </div>
          </div>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: summary.isGrossProfit ? '#eff6ff' : '#fff1f2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: summary.isGrossProfit ? '#1d4ed8' : '#e11d48',
            }}
          >
            <Layers size={22} />
          </div>
        </div>

        {/* Net Profit / Loss */}
        <div
          style={{
            backgroundColor: summary.isNetProfit ? '#f0fdf4' : '#fef2f2',
            border: `1px solid ${summary.isNetProfit ? '#bbf7d0' : '#fecaca'}`,
            borderRadius: 8,
            padding: '1rem 1.25rem',
            boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 700,
                color: summary.isNetProfit ? '#166534' : '#991b1b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              {summary.isNetProfit ? 'Net Profit' : 'Net Loss'}
            </div>
            <div
              style={{
                fontSize: '1.4rem',
                fontWeight: 800,
                color: summary.isNetProfit ? '#15803d' : '#b91c1c',
                marginTop: 3,
              }}
            >
              ₹{formatCurrency(summary.isNetProfit ? summary.netProfit : summary.netLoss)}
            </div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 600,
                color: summary.isNetProfit ? '#15803d' : '#b91c1c',
                marginTop: 2,
              }}
            >
              Net Margin: {summary.netMarginPercent}%
            </div>
          </div>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: summary.isNetProfit ? '#dcfce7' : '#fee2e2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: summary.isNetProfit ? '#15803d' : '#b91c1c',
            }}
          >
            {summary.isNetProfit ? <CheckCircle2 size={24} /> : <AlertCircle size={24} />}
          </div>
        </div>
      </div>

      {/* 4. Main Report Body */}
      {loading ? (
        <LoadingState message="Calculating Profit & Loss statement..." />
      ) : error ? (
        <div
          style={{
            padding: '2rem',
            textAlign: 'center',
            color: '#b91c1c',
            backgroundColor: '#fef2f2',
            borderRadius: 8,
            border: '1px solid #fecaca',
          }}
        >
          <AlertCircle size={24} style={{ margin: '0 auto 0.5rem' }} />
          <p style={{ fontWeight: 600 }}>{error}</p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={fetchReport}
            style={{ marginTop: '0.75rem' }}
          >
            Retry Loading
          </button>
        </div>
      ) : viewMode === 'statement' ? (
        /* ======================== 4A: VERTICAL STATEMENT LAYOUT ======================== */
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          {/* Printable Statement Header */}
          <div
            className="print-only"
            style={{
              display: 'none',
              padding: '1.5rem 1.5rem 1rem',
              borderBottom: '2px solid #0f172a',
              textAlign: 'center',
            }}
          >
            <h2 style={{ fontSize: '1.4rem', fontWeight: 800, margin: 0, color: '#0f172a' }}>
              {selectedCompany?.name}
            </h2>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, marginTop: 4 }}>
              Profit & Loss Statement
            </div>
            <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: 2 }}>
              Period:{' '}
              {fromDate && toDate
                ? `${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}`
                : 'All Dates'}
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <thead>
                <tr
                  style={{
                    backgroundColor: '#f8fafc',
                    borderBottom: '2px solid #cbd5e1',
                    color: '#334155',
                    fontSize: '0.78rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                  }}
                >
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 700 }}>Particulars</th>
                  <th style={{ padding: '0.75rem 1rem', textAlign: 'right', width: '220px', fontWeight: 700 }}>
                    Amount (₹)
                  </th>
                </tr>
              </thead>

              <tbody>
                {/* SECTION 1: TRADING ACCOUNT - DIRECT INCOMES / SALES */}
                <tr style={{ backgroundColor: '#f0fdf4', borderTop: '1px solid #bbf7d0', borderBottom: '1px solid #bbf7d0' }}>
                  <td colSpan={2} style={{ padding: '0.55rem 1rem', fontWeight: 700, color: '#166534', fontSize: '0.85rem' }}>
                    I. REVENUE FROM OPERATIONS & DIRECT INCOMES
                  </td>
                </tr>
                {filteredDirectIncome.length === 0 ? (
                  <tr>
                    <td style={{ padding: '0.5rem 1rem 0.5rem 2.5rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No direct income entries
                    </td>
                    <td style={{ padding: '0.5rem 1rem', textAlign: 'right', color: '#94a3b8' }}>—</td>
                  </tr>
                ) : (
                  filteredDirectIncome.map((g) => renderGroupRows(g, 0, 'income'))
                )}
                {/* Total Direct Income Row */}
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', fontWeight: 700 }}>
                  <td style={{ padding: '0.55rem 1rem 0.55rem 2rem', color: '#1e293b' }}>Total Revenue & Direct Income (A)</td>
                  <td style={{ padding: '0.55rem 1rem', textAlign: 'right', color: '#047857' }}>
                    ₹{formatCurrency(summary.totalDirectIncome)}
                  </td>
                </tr>

                {/* SECTION 2: TRADING ACCOUNT - DIRECT EXPENSES / PURCHASES */}
                <tr style={{ backgroundColor: '#fffbeb', borderTop: '2px solid #fde68a', borderBottom: '1px solid #fde68a' }}>
                  <td colSpan={2} style={{ padding: '0.55rem 1rem', fontWeight: 700, color: '#92400e', fontSize: '0.85rem' }}>
                    II. COST OF REVENUE & DIRECT EXPENSES
                  </td>
                </tr>
                {filteredDirectExpenses.length === 0 ? (
                  <tr>
                    <td style={{ padding: '0.5rem 1rem 0.5rem 2.5rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No direct expense entries
                    </td>
                    <td style={{ padding: '0.5rem 1rem', textAlign: 'right', color: '#94a3b8' }}>—</td>
                  </tr>
                ) : (
                  filteredDirectExpenses.map((g) => renderGroupRows(g, 0, 'expense'))
                )}
                {/* Total Direct Expenses Row */}
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', fontWeight: 700 }}>
                  <td style={{ padding: '0.55rem 1rem 0.55rem 2rem', color: '#1e293b' }}>Total Direct Expenses (B)</td>
                  <td style={{ padding: '0.55rem 1rem', textAlign: 'right', color: '#b45309' }}>
                    ₹{formatCurrency(summary.totalDirectExpenses)}
                  </td>
                </tr>

                {/* GROSS PROFIT / LOSS ROW */}
                <tr
                  style={{
                    backgroundColor: summary.isGrossProfit ? '#eff6ff' : '#fff1f2',
                    borderTop: '2px solid #0f172a',
                    borderBottom: '2px solid #0f172a',
                    fontWeight: 800,
                  }}
                >
                  <td style={{ padding: '0.75rem 1rem', fontSize: '0.9rem', color: summary.isGrossProfit ? '#1e40af' : '#9f1239' }}>
                    {summary.isGrossProfit ? 'GROSS PROFIT c/f (A - B)' : 'GROSS LOSS c/f (B - A)'}
                  </td>
                  <td
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      fontSize: '0.95rem',
                      color: summary.isGrossProfit ? '#1d4ed8' : '#e11d48',
                    }}
                  >
                    ₹{formatCurrency(summary.isGrossProfit ? summary.grossProfit : summary.grossLoss)}
                  </td>
                </tr>

                {/* SECTION 3: PROFIT & LOSS - INDIRECT INCOMES */}
                <tr style={{ backgroundColor: '#f0fdf4', borderTop: '1px solid #bbf7d0', borderBottom: '1px solid #bbf7d0' }}>
                  <td colSpan={2} style={{ padding: '0.55rem 1rem', fontWeight: 700, color: '#166534', fontSize: '0.85rem' }}>
                    III. INDIRECT & OTHER INCOMES
                  </td>
                </tr>
                {filteredIndirectIncome.length === 0 ? (
                  <tr>
                    <td style={{ padding: '0.5rem 1rem 0.5rem 2.5rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No indirect income entries
                    </td>
                    <td style={{ padding: '0.5rem 1rem', textAlign: 'right', color: '#94a3b8' }}>—</td>
                  </tr>
                ) : (
                  filteredIndirectIncome.map((g) => renderGroupRows(g, 0, 'income'))
                )}
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', fontWeight: 700 }}>
                  <td style={{ padding: '0.55rem 1rem 0.55rem 2rem', color: '#1e293b' }}>Total Indirect Income (C)</td>
                  <td style={{ padding: '0.55rem 1rem', textAlign: 'right', color: '#047857' }}>
                    ₹{formatCurrency(summary.totalIndirectIncome)}
                  </td>
                </tr>

                {/* SECTION 4: PROFIT & LOSS - INDIRECT EXPENSES */}
                <tr style={{ backgroundColor: '#fffbeb', borderTop: '2px solid #fde68a', borderBottom: '1px solid #fde68a' }}>
                  <td colSpan={2} style={{ padding: '0.55rem 1rem', fontWeight: 700, color: '#92400e', fontSize: '0.85rem' }}>
                    IV. OPERATING OVERHEADS & INDIRECT EXPENSES
                  </td>
                </tr>
                {filteredIndirectExpenses.length === 0 ? (
                  <tr>
                    <td style={{ padding: '0.5rem 1rem 0.5rem 2.5rem', color: '#94a3b8', fontStyle: 'italic' }}>
                      No indirect expense entries
                    </td>
                    <td style={{ padding: '0.5rem 1rem', textAlign: 'right', color: '#94a3b8' }}>—</td>
                  </tr>
                ) : (
                  filteredIndirectExpenses.map((g) => renderGroupRows(g, 0, 'expense'))
                )}
                <tr style={{ backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', borderBottom: '1px solid #e2e8f0', fontWeight: 700 }}>
                  <td style={{ padding: '0.55rem 1rem 0.55rem 2rem', color: '#1e293b' }}>Total Indirect Expenses (D)</td>
                  <td style={{ padding: '0.55rem 1rem', textAlign: 'right', color: '#b45309' }}>
                    ₹{formatCurrency(summary.totalIndirectExpenses)}
                  </td>
                </tr>
              </tbody>

              {/* FOOTER: NET PROFIT / NET LOSS */}
              <tfoot>
                <tr
                  style={{
                    backgroundColor: summary.isNetProfit ? '#ecfdf5' : '#fef2f2',
                    borderTop: '3px double #0f172a',
                    borderBottom: '3px double #0f172a',
                    fontWeight: 800,
                  }}
                >
                  <td
                    style={{
                      padding: '0.9rem 1rem',
                      fontSize: '0.95rem',
                      color: summary.isNetProfit ? '#065f46' : '#991b1b',
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {summary.isNetProfit ? 'NET PROFIT FOR THE PERIOD' : 'NET LOSS FOR THE PERIOD'}
                  </td>
                  <td
                    style={{
                      padding: '0.9rem 1rem',
                      textAlign: 'right',
                      fontSize: '1.15rem',
                      color: summary.isNetProfit ? '#047857' : '#b91c1c',
                    }}
                  >
                    ₹{formatCurrency(summary.isNetProfit ? summary.netProfit : summary.netLoss)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : (
        /* ======================== 4B: SIDE-BY-SIDE T-ACCOUNT LAYOUT ======================== */
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '1rem',
          }}
        >
          {/* LEFT: EXPENSES SIDE */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              overflow: 'hidden',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            }}
          >
            <div
              style={{
                backgroundColor: '#fffbeb',
                borderBottom: '2px solid #fde68a',
                padding: '0.75rem 1rem',
                fontWeight: 700,
                color: '#92400e',
                fontSize: '0.85rem',
                display: 'flex',
                justifyContent: 'space-between',
              }}
            >
              <span>PARTICULARS (EXPENSES)</span>
              <span>AMOUNT (₹)</span>
            </div>

            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <tbody>
                {/* Direct Expenses */}
                <tr style={{ backgroundColor: '#fef3c7', fontWeight: 700, fontSize: '0.8rem', color: '#78350f' }}>
                  <td colSpan={2} style={{ padding: '0.4rem 1rem' }}>To Direct Expenses</td>
                </tr>
                {filteredDirectExpenses.map((g) => renderGroupRows(g, 0, 'expense'))}

                {/* Gross Profit c/f if profit */}
                {summary.isGrossProfit && (
                  <tr style={{ backgroundColor: '#eff6ff', fontWeight: 700, borderTop: '1px solid #bfdbfe' }}>
                    <td style={{ padding: '0.55rem 1rem' }}>To Gross Profit c/f</td>
                    <td style={{ padding: '0.55rem 1rem', textAlign: 'right', color: '#1d4ed8' }}>
                      ₹{formatCurrency(summary.grossProfit)}
                    </td>
                  </tr>
                )}

                {/* Indirect Expenses */}
                <tr style={{ backgroundColor: '#fef3c7', fontWeight: 700, fontSize: '0.8rem', color: '#78350f', borderTop: '2px solid #cbd5e1' }}>
                  <td colSpan={2} style={{ padding: '0.4rem 1rem' }}>To Indirect Expenses</td>
                </tr>
                {filteredIndirectExpenses.map((g) => renderGroupRows(g, 0, 'expense'))}

                {/* Net Profit if profit */}
                {summary.isNetProfit && (
                  <tr style={{ backgroundColor: '#ecfdf5', fontWeight: 800, borderTop: '2px solid #0f172a' }}>
                    <td style={{ padding: '0.75rem 1rem', color: '#065f46' }}>To Net Profit</td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#047857', fontSize: '1rem' }}>
                      ₹{formatCurrency(summary.netProfit)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* RIGHT: INCOME SIDE */}
          <div
            style={{
              backgroundColor: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 8,
              overflow: 'hidden',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            }}
          >
            <div
              style={{
                backgroundColor: '#f0fdf4',
                borderBottom: '2px solid #bbf7d0',
                padding: '0.75rem 1rem',
                fontWeight: 700,
                color: '#166534',
                fontSize: '0.85rem',
                display: 'flex',
                justifyContent: 'space-between',
              }}
            >
              <span>PARTICULARS (INCOME)</span>
              <span>AMOUNT (₹)</span>
            </div>

            <table className="data-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
              <tbody>
                {/* Direct Income */}
                <tr style={{ backgroundColor: '#dcfce7', fontWeight: 700, fontSize: '0.8rem', color: '#14532d' }}>
                  <td colSpan={2} style={{ padding: '0.4rem 1rem' }}>By Direct Income / Sales</td>
                </tr>
                {filteredDirectIncome.map((g) => renderGroupRows(g, 0, 'income'))}

                {/* Gross Loss c/f if loss */}
                {!summary.isGrossProfit && (
                  <tr style={{ backgroundColor: '#fff1f2', fontWeight: 700, borderTop: '1px solid #fecdd3' }}>
                    <td style={{ padding: '0.55rem 1rem' }}>By Gross Loss c/f</td>
                    <td style={{ padding: '0.55rem 1rem', textAlign: 'right', color: '#e11d48' }}>
                      ₹{formatCurrency(summary.grossLoss)}
                    </td>
                  </tr>
                )}

                {/* Indirect Income */}
                <tr style={{ backgroundColor: '#dcfce7', fontWeight: 700, fontSize: '0.8rem', color: '#14532d', borderTop: '2px solid #cbd5e1' }}>
                  <td colSpan={2} style={{ padding: '0.4rem 1rem' }}>By Indirect Income</td>
                </tr>
                {filteredIndirectIncome.map((g) => renderGroupRows(g, 0, 'income'))}

                {/* Net Loss if loss */}
                {!summary.isNetProfit && (
                  <tr style={{ backgroundColor: '#fef2f2', fontWeight: 800, borderTop: '2px solid #0f172a' }}>
                    <td style={{ padding: '0.75rem 1rem', color: '#991b1b' }}>By Net Loss</td>
                    <td style={{ padding: '0.75rem 1rem', textAlign: 'right', color: '#b91c1c', fontSize: '1rem' }}>
                      ₹{formatCurrency(summary.netLoss)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Inline styles for hover interaction and printing */}
      <style>{`
        .pnl-ledger-row:hover {
          background-color: #f0fdfa !important;
        }
        @media print {
          .print-only {
            display: block !important;
          }
          .pnl-ledger-row {
            background-color: transparent !important;
          }
        }
      `}</style>
    </div>
  );
}

