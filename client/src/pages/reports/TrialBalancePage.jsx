import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getTrialBalanceReport } from '../../api/reports.js';
import { LoadingState } from '../../components/common/Feedback.jsx';
import {
  Scale,
  Calendar,
  CalendarDays,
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
  FileText,
  Search,
  ExternalLink,
  TrendingUp,
  TrendingDown,
  Layers,
} from 'lucide-react';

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

export default function TrialBalancePage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Filters state
  const [fromDate, setFromDate] = useState(searchParams.get('fromDate') || '');
  const [toDate, setToDate] = useState(searchParams.get('toDate') || '');
  const [activePreset, setActivePreset] = useState(searchParams.get('preset') || 'all');
  const [searchTerm, setSearchTerm] = useState('');
  const [hideZeroBalances, setHideZeroBalances] = useState(false);

  // Data state
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Expanded nodes map: Set of group IDs
  const [expandedNodes, setExpandedNodes] = useState(new Set());

  // 1. Fetch Trial Balance Report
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

      const res = await getTrialBalanceReport(selectedCompany._id, params);
      const data = res.data || res;
      setReportData(data);

      // Default: Expand root groups
      const initialExpanded = new Set();
      (data.hierarchy || []).forEach((r) => {
        initialExpanded.add(r._id.toString());
      });
      setExpandedNodes(initialExpanded);
    } catch (err) {
      setError(
        err.response?.data?.error?.message ||
          err.message ||
          'Failed to load Trial Balance report'
      );
      setReportData(null);
    } finally {
      setLoading(false);
    }
  }, [selectedCompany?._id, fromDate, toDate]);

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
    if (!reportData?.hierarchy) return;
    const allIds = new Set();
    const collectIds = (nodes) => {
      for (const n of nodes) {
        allIds.add(n._id.toString());
        if (n.subgroups && n.subgroups.length > 0) {
          collectIds(n.subgroups);
        }
      }
    };
    collectIds(reportData.hierarchy);
    setExpandedNodes(allIds);
  };

  const handleCollapseAll = () => {
    setExpandedNodes(new Set());
  };

  // Period Presets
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

  const handleResetFilters = () => {
    setFromDate('');
    setToDate('');
    setActivePreset('all');
    setSearchTerm('');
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

  // Filter hierarchy recursively based on searchTerm and hideZeroBalances
  const filterGroupNode = useCallback(
    (node) => {
      const term = searchTerm.trim().toLowerCase();

      // Check child ledgers
      let matchingLedgers = node.ledgers || [];
      if (hideZeroBalances) {
        matchingLedgers = matchingLedgers.filter(
          (l) => l.debitBalance > 0 || l.creditBalance > 0
        );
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
          .map((sub) => filterGroupNode(sub))
          .filter(Boolean);
      }

      const isGroupMatching = term
        ? node.name.toLowerCase().includes(term) ||
          (node.code && node.code.toLowerCase().includes(term))
        : true;

      const hasActivity =
        !hideZeroBalances || node.debitBalance > 0 || node.creditBalance > 0;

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

  const filteredHierarchy = useMemo(() => {
    if (!reportData?.hierarchy) return [];
    if (!searchTerm && !hideZeroBalances) return reportData.hierarchy;

    return reportData.hierarchy
      .map((root) => filterGroupNode(root))
      .filter(Boolean);
  }, [reportData?.hierarchy, searchTerm, hideZeroBalances, filterGroupNode]);

  // Render recursive group and ledger table rows
  const renderGroupRows = (group, depth = 0) => {
    const isExpanded = expandedNodes.has(group._id.toString());
    const natureStyle = NATURE_COLORS[group.nature] || {
      bg: '#f8fafc',
      text: '#475569',
      border: '#e2e8f0',
    };
    const hasChildren =
      (group.subgroups && group.subgroups.length > 0) ||
      (group.ledgers && group.ledgers.length > 0);

    const rows = [];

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
            paddingLeft: `${depth * 22 + 16}px`,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {hasChildren ? (
              <span
                style={{
                  color: '#64748b',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
              </span>
            ) : (
              <span style={{ width: 15 }} />
            )}

            {isExpanded ? (
              <FolderOpen size={16} style={{ color: '#0284c7' }} />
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

            {/* Nature Badge */}
            <span
              style={{
                fontSize: '0.65rem',
                fontWeight: 600,
                padding: '1px 6px',
                borderRadius: 4,
                backgroundColor: natureStyle.bg,
                color: natureStyle.text,
                border: `1px solid ${natureStyle.border}`,
                marginLeft: 4,
              }}
            >
              {group.nature}
            </span>

            {/* Ledger count */}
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

        {/* Group Debit Balance */}
        <td
          style={{
            padding: '0.65rem 1rem',
            textAlign: 'right',
            fontWeight: 700,
            color: group.debitBalance > 0 ? '#1d4ed8' : '#94a3b8',
            fontSize: '0.875rem',
          }}
        >
          {group.debitBalance > 0 ? `₹${formatCurrency(group.debitBalance)}` : '—'}
        </td>

        {/* Group Credit Balance */}
        <td
          style={{
            padding: '0.65rem 1rem',
            textAlign: 'right',
            fontWeight: 700,
            color: group.creditBalance > 0 ? '#047857' : '#94a3b8',
            fontSize: '0.875rem',
          }}
        >
          {group.creditBalance > 0 ? `₹${formatCurrency(group.creditBalance)}` : '—'}
        </td>
      </tr>
    );

    // If expanded, render child subgroups and ledgers
    if (isExpanded) {
      // 1. Child Subgroups
      if (group.subgroups && group.subgroups.length > 0) {
        group.subgroups.forEach((sub) => {
          rows.push(...renderGroupRows(sub, depth + 1));
        });
      }

      // 2. Direct Ledgers
      if (group.ledgers && group.ledgers.length > 0) {
        const displayedLedgers = hideZeroBalances
          ? group.ledgers.filter((l) => l.debitBalance > 0 || l.creditBalance > 0)
          : group.ledgers;

        displayedLedgers.forEach((ledger) => {
          rows.push(
            <tr
              key={`ledger-${ledger._id}`}
              className="trial-balance-ledger-row"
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
                  paddingLeft: `${(depth + 1) * 22 + 20}px`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <BookOpen size={13} style={{ color: '#0284c7', flexShrink: 0 }} />
                    <span
                      style={{
                        color: '#334155',
                        fontSize: '0.825rem',
                        fontWeight: 500,
                      }}
                    >
                      {ledger.name}
                    </span>
                    {ledger.code && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          color: '#64748b',
                          fontFamily: 'monospace',
                        }}
                      >
                        [{ledger.code}]
                      </span>
                    )}
                    {ledger.isSystem && (
                      <span
                        style={{
                          fontSize: '0.62rem',
                          padding: '1px 4px',
                          borderRadius: 3,
                          backgroundColor: '#f1f5f9',
                          color: '#64748b',
                        }}
                      >
                        System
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

              {/* Ledger Debit Balance */}
              <td
                style={{
                  padding: '0.5rem 1rem',
                  textAlign: 'right',
                  fontSize: '0.825rem',
                  color: ledger.debitBalance > 0 ? '#1d4ed8' : '#94a3b8',
                  fontWeight: ledger.debitBalance > 0 ? 600 : 400,
                }}
              >
                {ledger.debitBalance > 0 ? `₹${formatCurrency(ledger.debitBalance)}` : '—'}
              </td>

              {/* Ledger Credit Balance */}
              <td
                style={{
                  padding: '0.5rem 1rem',
                  textAlign: 'right',
                  fontSize: '0.825rem',
                  color: ledger.creditBalance > 0 ? '#047857' : '#94a3b8',
                  fontWeight: ledger.creditBalance > 0 ? 600 : 400,
                }}
              >
                {ledger.creditBalance > 0 ? `₹${formatCurrency(ledger.creditBalance)}` : '—'}
              </td>
            </tr>
          );
        });
      }
    }

    return rows;
  };

  const summary = reportData?.summary || {
    totalDebit: 0,
    totalCredit: 0,
    difference: 0,
    isBalanced: true,
    totalLedgersCount: 0,
    activeLedgersCount: 0,
  };

  return (
    <div className="report-page-container">
      {/* 1. Header Section */}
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
              Trial Balance
            </h1>
            <span
              style={{
                fontSize: '0.72rem',
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 12,
                backgroundColor: '#dbeafe',
                color: '#1e40af',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Statement of Balances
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
            </span>
            {selectedCompany?.financialYearFrom && (
              <>
                <span>•</span>
                <span>
                  FY Starting:{' '}
                  <strong>{formatDisplayDate(selectedCompany.financialYearFrom)}</strong>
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
            <CalendarDays size={14} style={{ color: '#2563eb' }} /> Day Book
          </Link>

          <Link
            to="/reports/ledger"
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
            <BookOpen size={14} style={{ color: '#0284c7' }} /> Ledger Report
          </Link>

          <button
            type="button"
            className="btn btn-secondary"
            onClick={handlePrint}
            style={{
              padding: '0.45rem 0.85rem',
              fontSize: '0.825rem',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              backgroundColor: '#ffffff',
              border: '1px solid #cbd5e1',
              color: '#1e293b',
              fontWeight: 600,
              borderRadius: 6,
              cursor: 'pointer',
            }}
          >
            <Printer size={14} /> Print Statement
          </button>
        </div>
      </div>

      {/* 2. Filter & Period Presets Bar */}
      <div
        className="no-print"
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '0.75rem 1rem',
          marginBottom: '1rem',
          boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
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
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.78rem',
                  fontWeight: activePreset === p.id ? 700 : 500,
                  borderRadius: 5,
                  border: `1px solid ${activePreset === p.id ? '#2563eb' : '#e2e8f0'}`,
                  backgroundColor: activePreset === p.id ? '#eff6ff' : '#ffffff',
                  color: activePreset === p.id ? '#1e40af' : '#475569',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Custom Date Inputs */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 500 }}>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{
                  padding: '0.3rem 0.5rem',
                  fontSize: '0.8rem',
                  border: '1px solid #cbd5e1',
                  borderRadius: 5,
                }}
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 500 }}>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setActivePreset('custom');
                }}
                style={{
                  padding: '0.3rem 0.5rem',
                  fontSize: '0.8rem',
                  border: '1px solid #cbd5e1',
                  borderRadius: 5,
                }}
              />
            </div>

            {(fromDate || toDate) && (
              <button
                type="button"
                onClick={handleResetFilters}
                style={{
                  padding: '0.3rem 0.6rem',
                  fontSize: '0.78rem',
                  border: '1px solid #e2e8f0',
                  borderRadius: 5,
                  backgroundColor: '#f8fafc',
                  color: '#64748b',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 3,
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
          <div
            style={{
              position: 'relative',
              width: '280px',
              maxWidth: '100%',
            }}
          >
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

          {/* Expand/Collapse and Filter toggles */}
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
                title="Expand all groups and subgroups"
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
        className="no-print"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        {/* Total Debit Balance Card */}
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
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#64748b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Total Debit Balance
            </div>
            <div
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: '#1d4ed8',
                marginTop: 3,
              }}
            >
              ₹{formatCurrency(summary.totalDebit)}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
              Sum of all debit-normal balances
            </div>
          </div>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#1d4ed8',
            }}
          >
            <TrendingUp size={22} />
          </div>
        </div>

        {/* Total Credit Balance Card */}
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
            <div
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#64748b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Total Credit Balance
            </div>
            <div
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: '#047857',
                marginTop: 3,
              }}
            >
              ₹{formatCurrency(summary.totalCredit)}
            </div>
            <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
              Sum of all credit-normal balances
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
            <TrendingDown size={22} />
          </div>
        </div>

        {/* Difference & Balance Status Card */}
        <div
          style={{
            backgroundColor: summary.isBalanced ? '#f0fdf4' : '#fef2f2',
            border: `1px solid ${summary.isBalanced ? '#bbf7d0' : '#fecaca'}`,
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
                fontWeight: 600,
                color: summary.isBalanced ? '#166534' : '#991b1b',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
              }}
            >
              Difference
            </div>
            <div
              style={{
                fontSize: '1.4rem',
                fontWeight: 700,
                color: summary.isBalanced ? '#15803d' : '#b91c1c',
                marginTop: 3,
              }}
            >
              ₹{formatCurrency(Math.abs(summary.difference))}
            </div>
            <div
              style={{
                fontSize: '0.72rem',
                fontWeight: 600,
                color: summary.isBalanced ? '#15803d' : '#b91c1c',
                marginTop: 2,
              }}
            >
              {summary.isBalanced
                ? 'Trial Balance is Balanced'
                : summary.difference > 0
                ? 'Excess Debit by ₹' + formatCurrency(summary.difference)
                : 'Excess Credit by ₹' + formatCurrency(Math.abs(summary.difference))}
            </div>
          </div>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 8,
              backgroundColor: summary.isBalanced ? '#dcfce7' : '#fee2e2',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: summary.isBalanced ? '#15803d' : '#b91c1c',
            }}
          >
            {summary.isBalanced ? <CheckCircle2 size={24} /> : <AlertCircle size={24} />}
          </div>
        </div>
      </div>

      {/* 4. Main Hierarchical Trial Balance Table */}
      {loading ? (
        <LoadingState message="Calculating Trial Balance balances..." />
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
      ) : (
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            overflow: 'hidden',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
          }}
        >
          {/* Printable Statement Header (hidden in screen, shown on print) */}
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
              Trial Balance Statement
            </div>
            <div style={{ fontSize: '0.85rem', color: '#475569', marginTop: 2 }}>
              Period:{' '}
              {fromDate && toDate
                ? `${formatDisplayDate(fromDate)} to ${formatDisplayDate(toDate)}`
                : 'All Dates'}
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table
              className="data-table"
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.85rem',
              }}
            >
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
                  <th
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'left',
                      fontWeight: 700,
                    }}
                  >
                    Particulars
                  </th>
                  <th
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      width: '200px',
                      fontWeight: 700,
                    }}
                  >
                    Debit Balance (₹)
                  </th>
                  <th
                    style={{
                      padding: '0.75rem 1rem',
                      textAlign: 'right',
                      width: '200px',
                      fontWeight: 700,
                    }}
                  >
                    Credit Balance (₹)
                  </th>
                </tr>
              </thead>

              <tbody>
                {filteredHierarchy.length === 0 ? (
                  <tr>
                    <td
                      colSpan={3}
                      style={{
                        padding: '3rem 1rem',
                        textAlign: 'center',
                        color: '#64748b',
                      }}
                    >
                      <Layers size={32} style={{ margin: '0 auto 0.5rem', color: '#94a3b8' }} />
                      <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>
                        No Matching Accounts Found
                      </div>
                      <div style={{ fontSize: '0.8rem', marginTop: 4 }}>
                        {searchTerm
                          ? `No group or ledger matched "${searchTerm}".`
                          : 'No accounting balances available for this period.'}
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredHierarchy.map((rootGroup) => renderGroupRows(rootGroup, 0))
                )}
              </tbody>

              {/* Grand Totals Footer */}
              <tfoot>
                {/* Difference Reconciliation Row if unbalanced */}
                {!summary.isBalanced && (
                  <tr
                    style={{
                      backgroundColor: '#fffbeb',
                      borderTop: '1px dashed #f59e0b',
                      color: '#b45309',
                      fontWeight: 600,
                      fontSize: '0.825rem',
                    }}
                  >
                    <td style={{ padding: '0.65rem 1rem 0.65rem 2rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <AlertCircle size={14} />
                        <span>Difference in Opening/Ledger Balances (Balancing Head)</span>
                      </div>
                    </td>
                    <td style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>
                      {summary.difference < 0
                        ? `₹${formatCurrency(Math.abs(summary.difference))}`
                        : '—'}
                    </td>
                    <td style={{ padding: '0.65rem 1rem', textAlign: 'right' }}>
                      {summary.difference > 0
                        ? `₹${formatCurrency(summary.difference)}`
                        : '—'}
                    </td>
                  </tr>
                )}

                {/* Grand Total Row */}
                <tr
                  style={{
                    backgroundColor: '#f8fafc',
                    borderTop: '2px solid #0f172a',
                    borderBottom: '3px double #0f172a',
                    fontWeight: 700,
                  }}
                >
                  <td
                    style={{
                      padding: '0.85rem 1rem',
                      fontSize: '0.9rem',
                      color: '#0f172a',
                      letterSpacing: '0.02em',
                      textTransform: 'uppercase',
                    }}
                  >
                    Grand Total
                  </td>

                  <td
                    style={{
                      padding: '0.85rem 1rem',
                      textAlign: 'right',
                      fontSize: '0.95rem',
                      color: '#1d4ed8',
                    }}
                  >
                    ₹{formatCurrency(summary.totalDebit)}
                  </td>

                  <td
                    style={{
                      padding: '0.85rem 1rem',
                      textAlign: 'right',
                      fontSize: '0.95rem',
                      color: '#047857',
                    }}
                  >
                    ₹{formatCurrency(summary.totalCredit)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* Inline styles for hover interaction */}
      <style>{`
        .trial-balance-ledger-row:hover {
          background-color: #f0fdfa !important;
        }
        @media print {
          .print-only {
            display: block !important;
          }
          .trial-balance-ledger-row {
            background-color: transparent !important;
          }
        }
      `}</style>
    </div>
  );
}

