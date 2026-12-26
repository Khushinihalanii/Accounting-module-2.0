import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useBranch } from '../../context/BranchContext.jsx';
import {
  listVouchers,
  getVoucher,
  deleteVoucher,
} from '../../api/vouchers.js';
import { listVoucherTypes } from '../../api/voucherTypes.js';
import { getVoucherDisplayLabel } from '../../utils/voucherUtils.js';
import { describeVoucher, isProvisionalVoucherType, postDraftVoucher, saveWarnings } from '../../utils/voucherEntry.js';
import VoucherFormModal from './VoucherFormModal.jsx';
import VoucherDisplayModal from './VoucherDisplayModal.jsx';
import { LoadingState } from '../../components/common/Feedback.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import {
  Plus,
  Search,
  Filter,
  FileText,
  Calendar,
  Eye,
  Edit2,
  Trash2,
  Send,
  Ban,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Clock,
  ArrowRight,
  Layers,
  Sparkles,
  RotateCcw,
  CalendarDays,
  GitBranch,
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

const PAGE_SIZE = 100;

export default function VouchersPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const { selectedBranch, isConsolidated, authorizedBranches } = useBranch();

  const [vouchers, setVouchers] = useState([]);
  const [voucherTypes, setVoucherTypes] = useState([]);
  const [stats, setStats] = useState({
    totalCount: 0,
    postedCount: 0,
    draftCount: 0,
    cancelledCount: 0,
    postedAmount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  useSyncNotification(error, 'error', 'Vouchers Error');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedType, setSelectedType] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedBranchFilter, setSelectedBranchFilter] = useState('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // The page number belongs to one set of filters; changing a filter starts again at page 1
  const filterKey = [selectedCompany?._id, selectedBranch?._id, searchTerm, selectedType, selectedStatus, selectedBranchFilter, fromDate, toDate].join('|');
  const [pageState, setPageState] = useState({ filterKey: '', page: 1 });
  const page = pageState.filterKey === filterKey ? pageState.page : 1;
  const goToPage = (next) => setPageState({ filterKey, page: next });
  const [total, setTotal] = useState(0);
  const latestRequestRef = useRef(0);
  const postLockRef = useRef(false);
  const [searchParams, setSearchParams] = useSearchParams();

  // Modals
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [selectedVoucher, setSelectedVoucher] = useState(null);
  const [editingVoucher, setEditingVoucher] = useState(null);

  // Permissions
  const canCreate = isSuperAdmin || hasPermission('vouchers.create');
  const canUpdate = isSuperAdmin || hasPermission('vouchers.update');
  const canDelete = isSuperAdmin || hasPermission('vouchers.delete');
  const canPost = isSuperAdmin || hasPermission('vouchers.post');
  const canCancel = isSuperAdmin || hasPermission('vouchers.cancel');
  const canCorrect = canUpdate && canPost && (canCancel || hasPermission('vouchers.reverse'));
  const canOverrideCredit = isSuperAdmin || hasPermission('credit_limits.override');

  const fetchVouchers = useCallback(async () => {
    if (!selectedCompany?._id) return;
    const request = ++latestRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const params = { limit: PAGE_SIZE, page };
      if (selectedType !== 'ALL') params.voucherType = selectedType;
      if (selectedStatus !== 'ALL') params.status = selectedStatus;
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;
      if (searchTerm.trim()) params.search = searchTerm.trim();
      if (selectedBranchFilter !== 'ALL') params.branch = selectedBranchFilter;

      const [vRes, vtRes] = await Promise.all([
        listVouchers(selectedCompany._id, params),
        listVoucherTypes(selectedCompany._id, { limit: 100 }),
      ]);

      if (request !== latestRequestRef.current) return;
      const vData = vRes.data || vRes;
      setVouchers(vData.vouchers || []);
      setTotal(vData.pagination?.total ?? (vData.vouchers || []).length);
      const lastPage = Math.max(1, vData.pagination?.totalPages || 1);
      if (page > lastPage) goToPage(lastPage);
      if (vData.stats) setStats(vData.stats);

      const vtData = vtRes.data || vtRes;
      setVoucherTypes(vtData.voucherTypes || []);
    } catch (err) {
      if (request !== latestRequestRef.current) return;
      setError(err.response?.data?.error?.message || err.message || 'Failed to load vouchers');
    } finally {
      if (request === latestRequestRef.current) setLoading(false);
    }
  }, [selectedCompany, selectedType, selectedStatus, selectedBranchFilter, selectedBranch, fromDate, toDate, searchTerm, page]);

  useEffect(() => {
    fetchVouchers();
  }, [fetchVouchers]);

  const handleOpenCreate = () => {
    setEditingVoucher(null);
    setFormModalOpen(true);
  };

  const handleOpenEdit = async (v) => {
    if (!v?._id || !selectedCompany?._id) return;
    if (v?.status === 'cancelled') {
      notify.error('Cancelled vouchers are archived for audit compliance and cannot be edited.');
      return;
    }
    try {
      const res = await getVoucher(selectedCompany._id, v._id);
      const fresh = res.data?.voucher || res.voucher || v;
      if (fresh.status === 'cancelled') {
        notify.error('Cancelled vouchers are archived for audit compliance and cannot be edited.');
        return;
      }
      setEditingVoucher(fresh);
      setFormModalOpen(true);
    } catch (err) {
      notify.error(err.response?.data?.error?.message || err.message || 'Failed to load voucher details for editing');
    }
  };

  // The entry pages send posted vouchers here to be corrected
  const correctId = searchParams.get('correct');
  useEffect(() => {
    if (!correctId || !selectedCompany?._id) return;
    setSearchParams({}, { replace: true });
    if (canCorrect) handleOpenEdit({ _id: correctId });
    else notify.error('You do not have permission to correct posted vouchers.');
  }, [correctId, selectedCompany?._id]);

  const handleOpenDisplay = async (v) => {
    try {
      const res = await getVoucher(selectedCompany._id, v._id);
      setSelectedVoucher(res.data?.voucher || res.voucher || v);
    } catch {
      setSelectedVoucher(v);
    }
    setDisplayModalOpen(true);
  };

  const handleDeleteVoucher = async (v) => {
    const isPosted = v.status === 'posted';
    const confirmMsg = isPosted
      ? `Are you sure you want to permanently delete posted voucher "${v.voucherNumber}" (Amount: ₹${Number(v.totalDebit || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })})?\n\nThis will remove the voucher from all ledger accounts, day books, and financial reports.`
      : `Are you sure you want to delete voucher "${v.voucherNumber}"?`;

    if (!window.confirm(confirmMsg)) {
      return;
    }
    try {
      await deleteVoucher(selectedCompany._id, v._id);
      notify.success(`Voucher "${v.voucherNumber}" deleted successfully.`);
      fetchVouchers();
    } catch (err) {
      notify.error(err.response?.data?.error?.message || err.message || 'Failed to delete voucher');
    }
  };

  const handlePostDirect = async (v) => {
    if (postLockRef.current) return;
    postLockRef.current = true;
    try {
      const result = await postDraftVoucher(selectedCompany._id, v._id, canOverrideCredit);
      notify.success(`${describeVoucher(v)} posted.`);
      const warnings = saveWarnings(result);
      if (warnings) notify.warning(warnings, { duration: 12000 });
      fetchVouchers();
    } catch (err) {
      notify.error(err.message || 'Failed to post voucher');
    } finally {
      postLockRef.current = false;
    }
  };

  const hasFilters = Boolean(
    searchTerm || selectedType !== 'ALL' || selectedStatus !== 'ALL' || selectedBranchFilter !== 'ALL' || fromDate || toDate
  );

  const handleResetFilters = () => {
    setSearchTerm('');
    setSelectedType('ALL');
    setSelectedStatus('ALL');
    setSelectedBranchFilter('ALL');
    setFromDate('');
    setToDate('');
  };

  return (
    <div className="content-scrollable">
      {/* Page Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Voucher Entry & Transactions</h1>
          <p className="page-subtitle">
            Double-entry accounting vouchers (Payment, Receipt, Journal, Contra, Sales, Purchase)
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleOpenCreate}
            style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', padding: '0.6rem 1.25rem' }}
          >
            <Plus size={18} />
            <span>New Voucher Entry</span>
          </button>
        )}
      </div>

      {/* KPI Stats Strip */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Total Vouchers */}
        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.78rem', color: '#64748b', fontWeight: 600 }}>Total Vouchers</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#0f172a', marginTop: '0.2rem' }}>
            {stats.totalCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '0.15rem' }}>
            Across all configured types
          </div>
        </div>

        {/* Posted Amount */}
        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.78rem', color: '#047857', fontWeight: 600 }}>Posted Total Value</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#047857', marginTop: '0.2rem' }}>
            ₹{Number(stats.postedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#059669', marginTop: '0.15rem' }}>
            {stats.postedCount} vouchers active
          </div>
        </div>

        {/* Drafts */}
        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.78rem', color: '#b45309', fontWeight: 600 }}>Draft Vouchers</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#b45309', marginTop: '0.2rem' }}>
            {stats.draftCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#d97706', marginTop: '0.15rem' }}>
            Pending review or posting
          </div>
        </div>

        {/* Cancelled */}
        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div style={{ fontSize: '0.78rem', color: '#b91c1c', fontWeight: 600 }}>Cancelled Vouchers</div>
          <div style={{ fontSize: '1.65rem', fontWeight: 800, color: '#b91c1c', marginTop: '0.2rem' }}>
            {stats.cancelledCount}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#dc2626', marginTop: '0.15rem' }}>
            Archived for audit trail
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div
        className="card"
        style={{
          padding: '1rem 1.25rem',
          marginBottom: '1.25rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.85rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', flex: 1 }}>
          {/* Search Input */}
          <div style={{ position: 'relative', minWidth: '220px', flex: 1 }}>
            <Search
              size={16}
              color="#94a3b8"
              style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }}
            />
            <input
              type="text"
              placeholder="Search voucher no, party, ledger, ref, narration..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: '100%',
                padding: '0.5rem 0.75rem 0.5rem 2.25rem',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
                fontSize: '0.85rem',
              }}
            />
          </div>

          {/* Voucher Type Filter */}
          <select
            value={selectedType}
            onChange={(e) => setSelectedType(e.target.value)}
            style={{
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
              background: '#ffffff',
            }}
          >
            <option value="ALL">All Voucher Types</option>
            {voucherTypes.map((vt) => (
              <option key={vt._id} value={vt._id}>
                {getVoucherDisplayLabel(vt, { showCategory: true })}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            style={{
              padding: '0.5rem 0.75rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
              background: '#ffffff',
            }}
          >
            <option value="ALL">All Statuses</option>
            <option value="posted">Posted Only</option>
            <option value="draft">Drafts Only</option>
            <option value="cancelled">Cancelled Only</option>
          </select>

          {/* Branch Filter (if multiple branches or in consolidated view) */}
          {(isConsolidated || authorizedBranches.length > 1) && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <GitBranch size={15} color="#64748b" />
              <select
                value={selectedBranchFilter}
                onChange={(e) => setSelectedBranchFilter(e.target.value)}
                style={{
                  padding: '0.5rem 0.65rem',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.85rem',
                  background: '#ffffff',
                }}
              >
                <option value="ALL">All Branches</option>
                {authorizedBranches.map((b) => (
                  <option key={b._id} value={b._id}>
                    {b.name} ({b.code || 'BR'})
                  </option>
                ))}
                <option value="legacy">Legacy (Unassigned)</option>
              </select>
            </div>
          )}

          {/* From Date */}
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            title="From Date"
            style={{
              padding: '0.5rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
            }}
          />

          {/* To Date */}
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            title="To Date"
            style={{
              padding: '0.5rem 0.65rem',
              borderRadius: '6px',
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
            }}
          />
        </div>

        {hasFilters && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleResetFilters}
            style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem' }}
          >
            <RotateCcw size={14} />
            <span>Reset Filters</span>
          </button>
        )}
      </div>

      {/* Consolidated View Banner */}
      {isConsolidated && (
        <div
          style={{
            marginBottom: '1rem',
            padding: '0.75rem 1rem',
            borderRadius: '6px',
            backgroundColor: '#eff6ff',
            border: '1px solid #bfdbfe',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '0.85rem',
            color: '#1e40af',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Layers size={18} color="#2563eb" />
            <span>
              <strong>Consolidated View (All Branches):</strong> Showing vouchers across all operational branches and legacy unassigned records. Select an operational branch to record or post new vouchers.
            </span>
          </div>
        </div>
      )}

      {/* Main Table / Data View */}
      {loading ? (
        <LoadingState message="Loading accounting vouchers..." />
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
          <div style={{ fontWeight: 700 }}>Error loading vouchers</div>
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
            <FileText size={28} />
          </div>
          <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#1e293b' }}>
            {hasFilters ? 'No vouchers match these filters' : 'No vouchers recorded yet'}
          </div>
          <p style={{ fontSize: '0.85rem', color: '#64748b', maxWidth: '420px', margin: 0 }}>
            {hasFilters
              ? 'Change the search text or the filters above, or use Reset Filters to see every voucher.'
              : 'Start recording business transactions with our double-entry voucher entry module.'}
          </p>
          {canCreate && !hasFilters && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleOpenCreate}
              style={{ marginTop: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Plus size={16} />
              <span>Record First Voucher</span>
            </button>
          )}
        </div>
      ) : (
        <div className="card vouchers-table-card">
          <div className="vouchers-table-scroll">
            <table className="vouchers-table">
              <colgroup>
                <col style={{ width: '106px' }} />
                <col style={{ width: '112px' }} />
                <col style={{ width: '156px' }} />
                <col style={{ width: '116px' }} />
                <col />
                <col style={{ width: '150px' }} />
                <col style={{ width: '122px' }} />
                <col style={{ width: '122px' }} />
              </colgroup>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Voucher Type</th>
                  <th>Voucher No.</th>
                  <th>Branch</th>
                  <th>Particulars / Ledgers</th>
                  <th style={{ textAlign: 'right' }}>Amount (₹)</th>
                  <th style={{ textAlign: 'center' }}>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {vouchers.map((v, idx) => {
                  const category = v.voucherType?.category || 'Journal';
                  const catStyle = CATEGORY_STYLES[category] || { bg: '#f1f5f9', text: '#475569', border: '#cbd5e1' };
                  const isPosted = v.status === 'posted';
                  const isDraft = v.status === 'draft';
                  const isProvisional = isDraft && isProvisionalVoucherType(v.voucherType);
                  const isCancelled = v.status === 'cancelled';

                  // Format particulars preview: e.g. "Rent Expenses A/c [Dr] / HDFC Bank [Cr]"
                  const drEntries = (v.entries || []).filter((e) => e.type === 'Dr');
                  const crEntries = (v.entries || []).filter((e) => e.type === 'Cr');
                  const drNames = drEntries.map((e) => e.ledger?.name || 'Ledger').join(', ');
                  const crNames = crEntries.map((e) => e.ledger?.name || 'Ledger').join(', ');
                  const particularsTitle = [drNames, crNames ? `To: ${crNames}` : ''].filter(Boolean).join(' / ');
                  const formattedAmount = `₹${Number(v.totalDebit || v.totalCredit || 0).toLocaleString('en-IN', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`;

                  return (
                    <tr
                      key={v._id}
                      className={idx % 2 === 1 ? 'is-alt' : ''}
                      style={{ opacity: isCancelled ? 0.7 : 1 }}
                    >
                      {/* Date */}
                      <td style={{ fontSize: '0.82rem', color: '#334155', fontWeight: 600, whiteSpace: 'nowrap' }}>
                        {v.date ? new Date(v.date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-'}
                      </td>

                      {/* Voucher Type */}
                      <td>
                        <span
                          className="voucher-type-badge"
                          style={{
                            background: catStyle.bg,
                            color: catStyle.text,
                            border: `1px solid ${catStyle.border}`,
                          }}
                          title={v.voucherType?.name || category}
                        >
                          {v.voucherType?.name || category}
                        </span>
                      </td>

                      {/* Voucher Number */}
                      <td>
                        <span
                          onClick={() => handleOpenDisplay(v)}
                          className="voucher-number-link"
                          title={v.voucherNumber}
                        >
                          {v.voucherNumber}
                        </span>
                        {v.referenceNumber && (
                          <div className="voucher-ref-text" title={`Ref: ${v.referenceNumber}`}>
                            Ref: {v.referenceNumber}
                          </div>
                        )}
                      </td>

                      {/* Branch */}
                      <td>
                        {v.branch ? (
                          <span
                            className="voucher-branch-badge"
                            title={`${v.branch.name} (${v.branch.code || 'BR'})`}
                          >
                            {v.branch.name}
                          </span>
                        ) : (
                          <span
                            className="voucher-branch-badge is-legacy"
                            title="Unassigned (Legacy)"
                          >
                            Unassigned (Legacy)
                          </span>
                        )}
                      </td>

                      {/* Particulars Ledgers */}
                      <td>
                        <div className="voucher-particulars-ledgers" title={particularsTitle || undefined}>
                          {drNames ? <span style={{ fontWeight: 600 }}>{drNames}</span> : <span style={{ color: '#94a3b8' }}>-</span>}
                          {crNames && (
                            <span style={{ color: '#64748b', fontSize: '0.8rem' }}>
                              {' '}
                              / To: {crNames}
                            </span>
                          )}
                        </div>
                        {v.narration && (
                          <div className="voucher-narration" title={v.narration}>
                            {v.narration}
                          </div>
                        )}
                      </td>

                      {/* Total Amount */}
                      <td
                        className="voucher-amount-cell"
                        style={{
                          color: isPosted ? '#0f172a' : isDraft ? '#b45309' : '#94a3b8',
                        }}
                        title={formattedAmount}
                      >
                        {formattedAmount}
                      </td>

                      {/* Status Badge */}
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <span
                          className="voucher-status-pill"
                          style={{
                            background: isPosted ? '#ecfdf5' : isDraft ? '#fffbeb' : '#fef2f2',
                            color: isPosted ? '#047857' : isDraft ? '#b45309' : '#b91c1c',
                            border: `1px solid ${isPosted ? '#a7f3d0' : isDraft ? '#fde68a' : '#fecaca'}`,
                          }}
                        >
                          {isProvisional ? 'provisional' : v.status}
                        </span>
                      </td>

                      {/* Actions */}
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div className="voucher-actions-group">
                          {/* View Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenDisplay(v)}
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#64748b',
                              cursor: 'pointer',
                              padding: '0.22rem',
                              borderRadius: '4px',
                            }}
                            title="View Voucher"
                          >
                            <Eye size={16} />
                          </button>

                          {/* Edit Voucher (Draft or Posted correction via reversal/repost) */}
                          {(isDraft ? canUpdate : isPosted && canCorrect) && (
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(v)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#2563eb',
                                cursor: 'pointer',
                                padding: '0.22rem',
                                borderRadius: '4px',
                              }}
                              title={isPosted ? 'Correct Voucher (reverse and post again)' : 'Edit Voucher'}
                              aria-label={isPosted ? 'Correct Voucher' : 'Edit Voucher'}
                            >
                              <Edit2 size={16} />
                            </button>
                          )}

                          {/* Post Draft Directly */}
                          {isDraft && canPost && !isProvisional && (
                            <button
                              type="button"
                              onClick={() => handlePostDirect(v)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#047857',
                                cursor: 'pointer',
                                padding: '0.22rem',
                                borderRadius: '4px',
                              }}
                              title="Post Draft to Books"
                            >
                              <Send size={16} />
                            </button>
                          )}

                          {/* Delete Voucher (Super Admin or authorized draft) */}
                          {(isSuperAdmin || (isDraft && canDelete)) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteVoucher(v)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#ef4444',
                                cursor: 'pointer',
                                padding: '0.22rem',
                                borderRadius: '4px',
                              }}
                              title={isSuperAdmin ? (isDraft ? 'Delete Draft Voucher' : 'Delete Voucher (Super Admin)') : 'Delete Draft Voucher'}
                            >
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
              padding: '0.75rem 1rem',
              borderTop: '1px solid #e2e8f0',
              fontSize: '0.82rem',
              color: '#475569',
            }}
          >
            <span>
              Showing {(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + vouchers.length} of {total} vouchers
            </span>
            {total > PAGE_SIZE && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" disabled={page <= 1} onClick={() => goToPage(page - 1)}>
                  Previous
                </button>
                <span>
                  Page {page} of {Math.ceil(total / PAGE_SIZE)}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={page * PAGE_SIZE >= total}
                  onClick={() => goToPage(page + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Voucher Form Modal */}
      {formModalOpen && (
        <VoucherFormModal
          isOpen={formModalOpen}
          onClose={() => {
            setFormModalOpen(false);
            setEditingVoucher(null);
          }}
          companyId={selectedCompany?._id}
          selectedCompany={selectedCompany}
          initialVoucher={editingVoucher}
          onSuccess={() => fetchVouchers()}
        />
      )}

      {/* Voucher Display Modal */}
      {displayModalOpen && selectedVoucher && (
        <VoucherDisplayModal
          isOpen={displayModalOpen}
          onClose={() => {
            setDisplayModalOpen(false);
            setSelectedVoucher(null);
          }}
          voucher={selectedVoucher}
          companyId={selectedCompany?._id}
          selectedCompany={selectedCompany}
          canPost={canPost}
          canCancel={canCancel}
          canUpdate={canUpdate}
          canCorrect={canCorrect}
          canOverrideCredit={canOverrideCredit}
          onEdit={(v) => {
            setEditingVoucher(v);
            setFormModalOpen(true);
          }}
          onStatusChanged={() => {
            fetchVouchers();
          }}
        />
      )}
    </div>
  );
}

