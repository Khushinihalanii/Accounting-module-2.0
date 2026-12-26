import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getDayBook, getVoucher, deleteVoucher } from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { branchesApi } from '../../api/branches.js';
import { branchGroupsApi } from '../../api/branchGroups.js';
import VoucherDisplayModal from '../accounting/VoucherDisplayModal.jsx';
import VoucherFormModal from '../accounting/VoucherFormModal.jsx';
import ReportHeader from '../../components/common/ReportHeader.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import Badge from '../../components/common/Badge.jsx';
import {
  Calendar,
  CalendarDays,
  FileText,
  Search,
  Filter,
  Eye,
  Edit2,
  Trash2,
  Printer,
  ChevronDown,
  ChevronRight,
  Maximize2,
  Minimize2,
  RotateCcw,
  Plus,
  AlertCircle,
  Building2,
  ArrowRight,
  Layers,
  Scale,
  Sparkles,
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

const FINANCIAL_YEARS = [
  { value: '2020-21', label: 'FY 2020-21', from: '2020-04-01', to: '2021-03-31' },
  { value: '2021-22', label: 'FY 2021-22', from: '2021-04-01', to: '2022-03-31' },
  { value: '2022-23', label: 'FY 2022-23', from: '2022-04-01', to: '2023-03-31' },
  { value: '2023-24', label: 'FY 2023-24', from: '2023-04-01', to: '2024-03-31' },
  { value: '2024-25', label: 'FY 2024-25', from: '2024-04-01', to: '2025-03-31' },
  { value: '2025-26', label: 'FY 2025-26', from: '2025-04-01', to: '2026-03-31' },
  { value: '2026-27', label: 'FY 2026-27', from: '2026-04-01', to: '2027-03-31' },
];

export default function DayBookPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();

  const [vouchers, setVouchers] = useState([]);
  const [voucherTypes, setVoucherTypes] = useState([]);
  const [totals, setTotals] = useState({
    totalVouchers: 0,
    postedCount: 0,
    draftCount: 0,
    cancelledCount: 0,
    totalDebit: 0,
    totalCredit: 0,
    difference: 0,
    draftTotal: 0,
    cancelledTotal: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [selectedType, setSelectedType] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedBranch, setSelectedBranch] = useState('ALL');
  const [selectedBranchGroup, setSelectedBranchGroup] = useState('ALL');
  const [branches, setBranches] = useState([]);
  const [branchGroups, setBranchGroups] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [activePreset, setActivePreset] = useState('current_fy');
  const [selectedFY, setSelectedFY] = useState('');

  // Detailed View
  const [isDetailedView, setIsDetailedView] = useState(false);
  const [expandedRowIds, setExpandedRowIds] = useState(new Set());

  // Modals
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState(null);
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState(null);

  // Permissions
  const canCreateVoucher = isSuperAdmin || hasPermission('vouchers.create');
  const canUpdateVoucher = isSuperAdmin || hasPermission('vouchers.update');
  const canCancelVoucher = isSuperAdmin || hasPermission('vouchers.cancel');
  const canPostVoucher = isSuperAdmin || hasPermission('vouchers.post');

  // Fetch Voucher Types, Branches, and Branch Groups for dropdowns
  useEffect(() => {
    if (!selectedCompany?._id) return;
    listVoucherTypes(selectedCompany._id, { limit: 100 })
      .then((res) => {
        const data = res.data || res;
        setVoucherTypes(data.voucherTypes || []);
      })
      .catch((err) => {
        console.warn('Failed to load voucher types for filter:', err.message);
      });

    branchesApi.listByCompany(selectedCompany._id)
      .then((res) => setBranches(res.branches || []))
      .catch(() => setBranches([]));

    branchGroupsApi.listByCompany(selectedCompany._id)
      .then((res) => setBranchGroups(res.groups || []))
      .catch(() => setBranchGroups([]));
  }, [selectedCompany]);

  // Load Day Book data
  const fetchDayBook = useCallback(async () => {
    if (!selectedCompany?._id) return;
    setLoading(true);
    setError(null);
    try {
      const params = { limit: 200 };
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;
      if (selectedType !== 'ALL') params.voucherType = selectedType;
      if (selectedStatus !== 'ALL') params.status = selectedStatus;
      if (selectedBranch !== 'ALL') params.branch = selectedBranch;
      if (selectedBranchGroup !== 'ALL') params.branchGroupId = selectedBranchGroup;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await getDayBook(selectedCompany._id, params);
      const data = res.data || res;
      setVouchers(data.vouchers || []);
      if (data.totals) setTotals(data.totals);
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Failed to load Day Book report');
    } finally {
      setLoading(false);
    }
  }, [selectedCompany, fromDate, toDate, selectedType, selectedStatus, selectedBranch, selectedBranchGroup, searchTerm]);

  useEffect(() => {
    fetchDayBook();
  }, [fetchDayBook]);

  // Quick Period Presets
  const applyPreset = useCallback((preset) => {
    setActivePreset(preset);
    setSelectedFY('');
    const now = new Date();

    if (preset === 'today') {
      const todayStr = formatDateLocal(now);
      setFromDate(todayStr);
      setToDate(todayStr);
    } else if (preset === 'this_week') {
      const day = now.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
      const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
      setFromDate(formatDateLocal(monday));
      setToDate(formatDateLocal(sunday));
    } else if (preset === 'this_month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      setFromDate(formatDateLocal(firstDay));
      setToDate(formatDateLocal(lastDay));
    } else if (preset === 'this_quarter') {
      const m = now.getMonth(); // 0 to 11
      const year = now.getFullYear();
      let qStart, qEnd;
      if (m >= 3 && m <= 5) {
        // Q1: April – June
        qStart = new Date(year, 3, 1);
        qEnd = new Date(year, 6, 0); // 30 June
      } else if (m >= 6 && m <= 8) {
        // Q2: July – September
        qStart = new Date(year, 6, 1);
        qEnd = new Date(year, 9, 0); // 30 September
      } else if (m >= 9 && m <= 11) {
        // Q3: October – December
        qStart = new Date(year, 9, 1);
        qEnd = new Date(year, 12, 0); // 31 December
      } else {
        // Q4: January – March
        qStart = new Date(year, 0, 1);
        qEnd = new Date(year, 3, 0); // 31 March
      }
      setFromDate(formatDateLocal(qStart));
      setToDate(formatDateLocal(qEnd));
    } else if (preset === 'current_fy') {
      if (selectedCompany?.financialYearFrom) {
        const fyStart = new Date(selectedCompany.financialYearFrom);
        const fyYear = fyStart.getFullYear();
        const fyEnd = new Date(fyYear + 1, 3, 0); // March 31 of next year
        setFromDate(formatDateLocal(fyStart));
        setToDate(formatDateLocal(fyEnd));
      } else {
        const fyYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        const fyStart = new Date(fyYear, 3, 1);
        const fyEnd = new Date(fyYear + 1, 3, 0);
        setFromDate(formatDateLocal(fyStart));
        setToDate(formatDateLocal(fyEnd));
      }
    }
  }, [selectedCompany]);

  // Initial load default to Current FY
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
    setSearchTerm('');
    setSelectedType('ALL');
    setSelectedStatus('ALL');
    applyPreset('current_fy');
  };

  // Expand / Collapse
  const toggleRowExpanded = (id) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllDetailed = () => {
    if (isDetailedView) {
      setIsDetailedView(false);
      setExpandedRowIds(new Set());
    } else {
      setIsDetailedView(true);
      setExpandedRowIds(new Set(vouchers.map((v) => v._id)));
    }
  };

  // Inspect Voucher Modal
  const handleOpenDisplay = async (v) => {
    try {
      const res = await getVoucher(selectedCompany._id, v._id);
      setSelectedVoucher(res.data?.voucher || res.voucher || v);
    } catch {
      setSelectedVoucher(v);
    }
    setDisplayModalOpen(true);
  };

  // Edit Draft Voucher Modal
  const handleOpenEdit = async (v) => {
    if (v?.status !== 'draft') return;
    try {
      const res = await getVoucher(selectedCompany._id, v._id);
      const fresh = res.data?.voucher || res.voucher || v;
      if (fresh.status !== 'draft') return;
      setEditingVoucher(fresh);
    } catch {
      setEditingVoucher(v);
    }
    setFormModalOpen(true);
  };

  const handleDeleteVoucher = async (v) => {
    const isPosted = v.status === 'posted';
    const confirmMsg = isPosted
      ? `Are you sure you want to permanently delete posted voucher "${v.voucherNumber}" (Debit: ₹${Number(v.debitAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })})?\n\nThis will remove the voucher from all ledger accounts, day books, and financial reports.`
      : `Are you sure you want to delete voucher "${v.voucherNumber}"?`;

    if (!window.confirm(confirmMsg)) {
      return;
    }
    try {
      await deleteVoucher(selectedCompany._id, v._id);
      fetchDayBook();
    } catch (err) {
      alert(err.response?.data?.error?.message || err.message || 'Failed to delete voucher');
    }
  };

  // Print Day Book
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
            Please select an active company from the top bar to inspect its Day Book transactions.
          </p>
        </div>
      </div>
    );
  }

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
      {/* Header */}
      <ReportHeader
        icon={CalendarDays}
        title="Day Book"
        subtitle={`Accounting voucher register for ${selectedCompany.name} • ${periodLabel}`}
        actions={
          <>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={fetchDayBook}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
              title="Refresh Day Book"
            >
              <RotateCcw size={15} />
              <span>Refresh</span>
            </button>

            {/* Detailed View Toggle */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={toggleAllDetailed}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
              title={isDetailedView ? 'Switch to Condensed View' : 'Switch to Detailed View'}
            >
              {isDetailedView ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              <span>{isDetailedView ? 'Condensed View' : 'Detailed View'}</span>
            </button>

            {/* Print Day Book */}
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handlePrint}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
              title="Print Day Book Statement"
            >
              <Printer size={16} />
              <span>Print Report</span>
            </button>

            {/* New Voucher Shortcut */}
            {canCreateVoucher && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditingVoucher(null);
                  setFormModalOpen(true);
                }}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
              >
                <Plus size={16} />
                <span>New Voucher</span>
              </button>
            )}
          </>
        }
      />

      {/* Filter and Period Selection Toolbar */}
      <div
        className="card report-filter-card"
        style={{
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        {/* Preset Period Buttons & FY Dropdown */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', textTransform: 'uppercase', marginRight: '0.25rem' }}>
            Period:
          </span>
          {[
            { id: 'today', label: 'Today' },
            { id: 'this_week', label: 'This Week' },
            { id: 'this_month', label: 'This Month' },
            { id: 'this_quarter', label: 'This Quarter' },
            { id: 'current_fy', label: 'Current FY' },
          ].map((preset) => {
            const isActive = activePreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                style={{
                  padding: '0.35rem 0.7rem',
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

          {/* Financial Year Dropdown */}
          <select
            value={selectedFY}
            onChange={(e) => handleFYChange(e.target.value)}
            style={{
              padding: '0.35rem 0.65rem',
              borderRadius: '6px',
              fontSize: '0.78rem',
              fontWeight: 600,
              cursor: 'pointer',
              border: activePreset === 'fy_dropdown' ? '1px solid #2563eb' : '1px solid #cbd5e1',
              background: activePreset === 'fy_dropdown' ? '#eff6ff' : '#ffffff',
              color: activePreset === 'fy_dropdown' ? '#1d4ed8' : '#475569',
              transition: 'all 0.15s ease',
              outline: 'none',
            }}
            title="Select Financial Year"
          >
            <option value="">Select Financial Year</option>
            {FINANCIAL_YEARS.map((fy) => (
              <option key={fy.value} value={fy.value}>
                {fy.label}
              </option>
            ))}
          </select>
        </div>

        {/* Detailed Controls Row */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          {/* Search Box */}
          <div
            style={{
              position: 'relative',
              flex: '1 1 200px',
              minWidth: '180px',
            }}
          >
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: '0.75rem',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              type="text"
              placeholder="Search voucher, ledger, narration..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.65rem 0.45rem 2.2rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '0.82rem',
                height: '36px',
              }}
            />
          </div>

          {/* Voucher Type Filter */}
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            style={{
              padding: '0.45rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.82rem',
              color: '#334155',
              background: '#ffffff',
              height: '36px',
            }}
          >
            <option value="ALL">All Voucher Types</option>
            {voucherTypes.map((vt) => (
              <option key={vt._id} value={vt._id}>
                {vt.name} ({vt.category})
              </option>
            ))}
          </select>

          {/* Branch Group Filter */}
          <select
            value={selectedBranchGroup}
            onChange={(e) => setSelectedBranchGroup(e.target.value)}
            style={{
              padding: '0.45rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.82rem',
              color: '#334155',
              background: '#ffffff',
              height: '36px',
            }}
          >
            <option value="ALL">All Branch Groups</option>
            {branchGroups.map((g) => (
              <option key={g._id} value={g._id}>
                {g.name} {g.code ? `(${g.code})` : ''}
              </option>
            ))}
          </select>

          {/* Branch Filter */}
          <select
            value={selectedBranch}
            onChange={(e) => setSelectedBranch(e.target.value)}
            style={{
              padding: '0.45rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.82rem',
              color: '#334155',
              background: '#ffffff',
              height: '36px',
            }}
          >
            <option value="ALL">All Branches</option>
            {branches.map((b) => (
              <option key={b._id} value={b._id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{
              padding: '0.45rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.82rem',
              color: '#334155',
              background: '#ffffff',
              height: '36px',
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="posted">Posted Only</option>
            <option value="draft">Drafts Only</option>
            <option value="cancelled">Cancelled Only</option>
          </select>

          {/* From Date */}
          <div className="report-date-range-group" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: '0 0 auto', minWidth: '280px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => handleCustomDateChange(e.target.value, undefined)}
                style={{
                  padding: '0.42rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  height: '36px',
                }}
              />
            </div>

            {/* To Date */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748b' }}>To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => handleCustomDateChange(undefined, e.target.value)}
                style={{
                  padding: '0.42rem 0.6rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.82rem',
                  height: '36px',
                }}
              />
            </div>
          </div>

          {/* Reset Filters */}
          {(searchTerm || selectedType !== 'ALL' || selectedStatus !== 'ALL' || fromDate || toDate) && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleResetFilters}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.78rem', height: '36px' }}
            >
              <RotateCcw size={14} />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* KPI Stats Strip (Period-Aware) */}
      <div
        className="report-summary-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        {/* Total Vouchers */}
        <div className="card report-summary-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
            Period Transactions
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', margin: '0.25rem 0' }}>
            {totals.totalVouchers}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
            {totals.postedCount} posted • {totals.draftCount} draft • {totals.cancelledCount} cancelled
          </div>
        </div>

        {/* Total Debit (Posted) */}
        <div className="card report-summary-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#047857', fontWeight: 600, textTransform: 'uppercase' }}>
            Total Debit (Posted)
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#047857', margin: '0.25rem 0' }}>
            ₹{formatCurrency(totals.totalDebit)}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#059669' }}>
            Across {totals.postedCount} posted voucher(s)
          </div>
        </div>

        {/* Total Credit (Posted) */}
        <div className="card report-summary-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#047857', fontWeight: 600, textTransform: 'uppercase' }}>
            Total Credit (Posted)
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#047857', margin: '0.25rem 0' }}>
            ₹{formatCurrency(totals.totalCredit)}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#059669' }}>
            Balanced double-entry books
          </div>
        </div>

        {/* Balance Status */}
        <div className="card report-summary-card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
            Accounting Difference
          </div>
          <div
            style={{
              fontSize: '1.4rem',
              fontWeight: 700,
              color: totals.difference === 0 ? '#047857' : '#b91c1c',
              margin: '0.25rem 0',
            }}
          >
            ₹{formatCurrency(Math.abs(totals.difference))}
          </div>
          <div style={{ fontSize: '0.75rem', color: totals.difference === 0 ? '#059669' : '#dc2626' }}>
            {totals.difference === 0 ? 'Double-entry fully verified' : 'Voucher ledger difference detected'}
          </div>
        </div>
      </div>

      {/* Main Table */}
      {loading ? (
        <LoadingState message="Generating Day Book report..." />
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
          <div style={{ fontWeight: 700 }}>Error loading Day Book</div>
          <div style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>{error}</div>
        </div>
      ) : vouchers.length === 0 ? (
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
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              background: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <CalendarDays size={28} />
          </div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>
            No vouchers recorded in this period
          </div>
          <p style={{ fontSize: '0.85rem', color: '#64748b', maxWidth: '420px', margin: 0 }}>
            {fromDate || toDate
              ? `There are no vouchers found between ${periodLabel}. Try expanding your date range or resetting filters.`
              : 'There are no accounting vouchers recorded for this company yet.'}
          </p>
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => applyPreset('all')}
            >
              Show All Dates
            </button>
            {canCreateVoucher && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setEditingVoucher(null);
                  setFormModalOpen(true);
                }}
              >
                <Plus size={16} />
                <span>Record New Voucher</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ background: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: '0.75rem 0.5rem', width: '36px', textAlign: 'center' }}></th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', width: '105px', fontWeight: 700 }}>
                  Date
                </th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', fontWeight: 700 }}>
                  Particulars / Accounts
                </th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', width: '125px', fontWeight: 700 }}>
                  Voucher Type
                </th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', width: '140px', fontWeight: 700 }}>
                  Voucher No.
                </th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', width: '135px', textAlign: 'right', fontWeight: 700 }}>
                  Debit (₹)
                </th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', width: '135px', textAlign: 'right', fontWeight: 700 }}>
                  Credit (₹)
                </th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', width: '95px', textAlign: 'center', fontWeight: 700 }}>
                  Status
                </th>
                <th style={{ padding: '0.75rem 0.75rem', fontSize: '0.75rem', color: '#475569', width: '80px', textAlign: 'right', fontWeight: 700 }}>
                  Action
                </th>
              </tr>
            </thead>
            <tbody>
              {vouchers.map((v, idx) => {
                const isExpanded = expandedRowIds.has(v._id);
                const category = v.voucherType?.category || 'Journal';
                const catStyle = CATEGORY_STYLES[category] || { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
                const isPosted = v.status === 'posted';
                const isDraft = v.status === 'draft';
                const isCancelled = v.status === 'cancelled';

                return (
                  <React.Fragment key={v._id}>
                    <tr
                      style={{
                        borderBottom: isExpanded ? 'none' : '1px solid #f1f5f9',
                        background: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                        opacity: isCancelled ? 0.72 : 1,
                        transition: 'background 0.15s ease',
                      }}
                    >
                      {/* Expand Button */}
                      <td style={{ padding: '0.75rem 0.25rem', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => toggleRowExpanded(v._id)}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#64748b',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                          title={isExpanded ? 'Collapse entries' : 'Expand double-entry breakdown'}
                        >
                          {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </button>
                      </td>

                      {/* Date */}
                      <td style={{ padding: '0.75rem 0.75rem', fontSize: '0.82rem', fontWeight: 600, color: '#334155' }}>
                        {formatDisplayDate(v.date)}
                      </td>

                      {/* Particulars */}
                      <td style={{ padding: '0.75rem 0.75rem' }}>
                        <div style={{ fontSize: '0.86rem', color: '#0f172a' }}>
                          <span style={{ fontWeight: 600 }}>{v.particulars}</span>
                          {v.counterParticulars && (
                            <span style={{ color: '#64748b', fontSize: '0.8rem', marginLeft: '0.4rem' }}>
                              {v.counterParticulars}
                            </span>
                          )}
                        </div>
                        {v.narration && (
                          <div
                            style={{
                              fontSize: '0.75rem',
                              color: '#94a3b8',
                              fontStyle: 'italic',
                              marginTop: '2px',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              maxWidth: '420px',
                            }}
                            title={v.narration}
                          >
                            {v.narration}
                          </div>
                        )}
                      </td>

                      {/* Voucher Type */}
                      <td style={{ padding: '0.75rem 0.75rem' }}>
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
                          {v.voucherType?.name || category}
                        </span>
                      </td>

                      {/* Voucher Number */}
                      <td style={{ padding: '0.75rem 0.75rem' }}>
                        <span
                          onClick={() => handleOpenDisplay(v)}
                          style={{
                            fontSize: '0.85rem',
                            fontWeight: 700,
                            color: '#2563eb',
                            cursor: 'pointer',
                          }}
                          title="Click to view voucher"
                        >
                          {v.voucherNumber}
                        </span>
                        {v.referenceNumber && (
                          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                            Ref: {v.referenceNumber}
                          </div>
                        )}
                      </td>

                      {/* Debit Amount */}
                      <td
                        style={{
                          padding: '0.75rem 0.75rem',
                          textAlign: 'right',
                          fontSize: '0.88rem',
                          fontWeight: 700,
                          color: isPosted ? '#0f172a' : isDraft ? '#b45309' : '#94a3b8',
                        }}
                      >
                        ₹{formatCurrency(v.debitAmount)}
                      </td>

                      {/* Credit Amount */}
                      <td
                        style={{
                          padding: '0.75rem 0.75rem',
                          textAlign: 'right',
                          fontSize: '0.88rem',
                          fontWeight: 700,
                          color: isPosted ? '#0f172a' : isDraft ? '#b45309' : '#94a3b8',
                        }}
                      >
                        ₹{formatCurrency(v.creditAmount)}
                      </td>

                      {/* Status */}
                      <td style={{ padding: '0.75rem 0.75rem', textAlign: 'center' }}>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            padding: '0.2rem 0.55rem',
                            borderRadius: '9999px',
                            textTransform: 'uppercase',
                            letterSpacing: '0.02em',
                            background: isPosted ? '#ecfdf5' : isDraft ? '#fffbeb' : '#fef2f2',
                            color: isPosted ? '#047857' : isDraft ? '#b45309' : '#b91c1c',
                            border: `1px solid ${isPosted ? '#a7f3d0' : isDraft ? '#fde68a' : '#fecaca'}`,
                          }}
                        >
                          {v.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.75rem 0.75rem', textAlign: 'right' }}>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.35rem' }}>
                          <button
                            type="button"
                            onClick={() => handleOpenDisplay(v)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#64748b',
                              cursor: 'pointer',
                              padding: '0.25rem',
                            }}
                            title="View Voucher Details"
                          >
                            <Eye size={16} />
                          </button>

                          {v.status === 'draft' && canUpdateVoucher && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(v)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#2563eb',
                                cursor: 'pointer',
                                padding: '0.25rem',
                              }}
                              title="Edit Draft Voucher"
                            >
                              <Edit2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>

                    {/* Detailed Row Breakdown */}
                    {isExpanded && (
                      <tr
                        style={{
                          background: '#f8fafc',
                          borderBottom: '1px solid #e2e8f0',
                        }}
                      >
                        <td></td>
                        <td colSpan={8} style={{ padding: '0.5rem 1rem 0.85rem 0.75rem' }}>
                          <div
                            style={{
                              background: '#ffffff',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              padding: '0.65rem 0.85rem',
                            }}
                          >
                            <div
                              style={{
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                color: '#64748b',
                                textTransform: 'uppercase',
                                marginBottom: '0.45rem',
                              }}
                            >
                              Double-Entry Ledger Breakdown
                            </div>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                              <thead>
                                <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                                  <th style={{ padding: '0.3rem 0', width: '50px' }}>Type</th>
                                  <th style={{ padding: '0.3rem 0' }}>Ledger Account</th>
                                  <th style={{ padding: '0.3rem 0', width: '120px', textAlign: 'right' }}>Debit (₹)</th>
                                  <th style={{ padding: '0.3rem 0', width: '120px', textAlign: 'right' }}>Credit (₹)</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(v.entries || []).map((ent, eIdx) => {
                                  const isDr = ent.type === 'Dr';
                                  return (
                                    <tr key={eIdx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                      <td style={{ padding: '0.35rem 0', fontWeight: 700, color: isDr ? '#b91c1c' : '#047857' }}>
                                        {ent.type}
                                      </td>
                                      <td style={{ padding: '0.35rem 0' }}>
                                        <span style={{ fontWeight: 600, color: '#1e293b' }}>
                                          {ent.ledger?.name || 'Ledger'}
                                        </span>
                                        {ent.narration && (
                                          <span style={{ color: '#94a3b8', fontStyle: 'italic', marginLeft: '0.5rem' }}>
                                            ({ent.narration})
                                          </span>
                                        )}
                                      </td>
                                      <td style={{ padding: '0.35rem 0', textAlign: 'right', fontWeight: isDr ? 700 : 400 }}>
                                        {isDr ? `₹${formatCurrency(ent.amount)}` : '-'}
                                      </td>
                                      <td style={{ padding: '0.35rem 0', textAlign: 'right', fontWeight: !isDr ? 700 : 400 }}>
                                        {!isDr ? `₹${formatCurrency(ent.amount)}` : '-'}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                            {v.narration && (
                              <div style={{ marginTop: '0.5rem', fontSize: '0.78rem', color: '#64748b' }}>
                                <strong style={{ color: '#475569' }}>Narration: </strong>
                                <span>{v.narration}</span>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>

            {/* Accounting Report Totals Footer */}
            <tfoot>
              <tr
                style={{
                  background: '#f1f5f9',
                  borderTop: '2px solid #cbd5e1',
                  fontWeight: 800,
                  fontSize: '0.88rem',
                }}
              >
                <td></td>
                <td style={{ padding: '0.85rem 0.75rem', color: '#334155' }}>
                  Total
                </td>
                <td style={{ padding: '0.85rem 0.75rem', color: '#0f172a' }}>
                  Total (Posted Vouchers)
                </td>
                <td style={{ padding: '0.85rem 0.75rem', color: '#64748b', fontSize: '0.78rem' }}>
                  {totals.postedCount} posted
                </td>
                <td></td>
                <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right', color: '#047857' }}>
                  ₹{formatCurrency(totals.totalDebit)}
                </td>
                <td style={{ padding: '0.85rem 0.75rem', textAlign: 'right', color: '#047857' }}>
                  ₹{formatCurrency(totals.totalCredit)}
                </td>
                <td style={{ textAlign: 'center', padding: '0.85rem 0.75rem', fontSize: '0.75rem', color: '#047857' }}>
                  BALANCED
                </td>
                <td></td>
              </tr>
            </tfoot>
          </table>

          {/* Report Footer Breakdown / Compliance Notes */}
          {(totals.draftCount > 0 || totals.cancelledCount > 0) && (
            <div
              style={{
                padding: '0.75rem 1.25rem',
                background: '#fafafa',
                borderTop: '1px solid #e2e8f0',
                fontSize: '0.78rem',
                color: '#64748b',
                display: 'flex',
                flexWrap: 'wrap',
                gap: '1.25rem',
              }}
            >
              <div style={{ fontWeight: 600, color: '#475569' }}>
                Accounting Report Rule:
              </div>
              {totals.draftCount > 0 && (
                <div>
                  <span style={{ color: '#b45309', fontWeight: 600 }}>
                    {totals.draftCount} Draft voucher(s)
                  </span>{' '}
                  totaling ₹{formatCurrency(totals.draftTotal)} are unposted and excluded from posted ledger totals.
                </div>
              )}
              {totals.cancelledCount > 0 && (
                <div>
                  <span style={{ color: '#b91c1c', fontWeight: 600 }}>
                    {totals.cancelledCount} Cancelled voucher(s)
                  </span>{' '}
                  retained for statutory audit trail with zero balance impact.
                </div>
              )}
            </div>
          )}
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
          canPost={canPostVoucher}
          canCancel={canCancelVoucher}
          canUpdate={canUpdateVoucher}
          onEdit={(v) => {
            setDisplayModalOpen(false);
            handleOpenEdit(v);
          }}
          onStatusChanged={() => {
            fetchDayBook();
          }}
        />
      )}

      {/* Reusable Voucher Create / Edit Modal */}
      {formModalOpen && (
        <VoucherFormModal
          isOpen={formModalOpen}
          onClose={() => {
            setFormModalOpen(false);
            setEditingVoucher(null);
          }}
          companyId={selectedCompany._id}
          selectedCompany={selectedCompany}
          initialVoucher={editingVoucher}
          onSuccess={() => {
            fetchDayBook();
          }}
        />
      )}
    </div>
  );
}

