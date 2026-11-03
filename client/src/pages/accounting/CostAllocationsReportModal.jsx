import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import Badge from '../../components/common/Badge.jsx';
import { LoadingState, EmptyState, ErrorBanner } from '../../components/common/Feedback.jsx';
import VoucherDisplayModal from './VoucherDisplayModal.jsx';
import { costCentresApi } from '../../api/costCentres.js';
import { costCategoriesApi } from '../../api/costCategories.js';
import { getVoucher } from '../../api/vouchers.js';
import {
  Layers,
  Search,
  Calendar,
  Filter,
  Eye,
  RefreshCw,
  FolderTree,
  Tag,
  Target,
  FileText,
  Hash,
  ArrowUpDown,
  Download,
  X,
  Building,
} from 'lucide-react';

export default function CostAllocationsReportModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialCategoryId = '',
  initialCentreId = '',
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [allocations, setAllocations] = useState([]);
  const [summary, setSummary] = useState({
    totalAllocatedAmount: 0,
    totalAllocations: 0,
    uniqueVouchersCount: 0,
    byCentre: [],
    byCategory: [],
  });

  // Filter master lists
  const [categories, setCategories] = useState([]);
  const [centres, setCentres] = useState([]);

  // Active filters
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(initialCategoryId);
  const [selectedCentre, setSelectedCentre] = useState(initialCentreId);
  const [datePreset, setDatePreset] = useState('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  // Drilldown Voucher State
  const [selectedVoucher, setSelectedVoucher] = useState(null);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);
  const [fetchingVoucherId, setFetchingVoucherId] = useState(null);

  // Sync initial props if modal re-opens
  useEffect(() => {
    if (isOpen) {
      if (initialCategoryId) setSelectedCategory(initialCategoryId);
      if (initialCentreId) setSelectedCentre(initialCentreId);
    }
  }, [isOpen, initialCategoryId, initialCentreId]);

  // Load Categories & Centres for filter options
  useEffect(() => {
    if (!isOpen || !companyId) return;

    let isMounted = true;
    Promise.all([
      costCategoriesApi.list(companyId, { status: 'active' }).catch(() => ({ categories: [] })),
      costCentresApi.list(companyId, { status: 'active' }).catch(() => ({ centres: [] })),
    ]).then(([catRes, cenRes]) => {
      if (!isMounted) return;
      setCategories(catRes.categories || []);
      setCentres(cenRes.centres || []);
    });

    return () => {
      isMounted = false;
    };
  }, [isOpen, companyId]);

  // Fetch Allocations Report
  const fetchAllocations = useCallback(async () => {
    if (!companyId) return;

    try {
      setLoading(true);
      setError(null);

      const params = {};
      if (search.trim()) params.search = search.trim();
      if (selectedCategory) params.categoryId = selectedCategory;
      if (selectedCentre) params.centreId = selectedCentre;
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;

      const res = await costCentresApi.getAllocations(companyId, params);
      const data = res.data || res;
      setAllocations(data.allocations || []);
      if (data.summary) {
        setSummary(data.summary);
      }
    } catch (err) {
      setError(err.message || 'Failed to load cost centre allocations.');
    } finally {
      setLoading(false);
    }
  }, [companyId, search, selectedCategory, selectedCentre, fromDate, toDate]);

  useEffect(() => {
    if (isOpen) {
      fetchAllocations();
    }
  }, [isOpen, fetchAllocations]);

  // Date Preset Handler
  const handleDatePresetChange = (preset) => {
    setDatePreset(preset);
    const now = new Date();
    const todayStr = now.toISOString().split('T')[0];

    switch (preset) {
      case 'today':
        setFromDate(todayStr);
        setToDate(todayStr);
        break;
      case 'yesterday': {
        const y = new Date(now);
        y.setDate(y.getDate() - 1);
        const yStr = y.toISOString().split('T')[0];
        setFromDate(yStr);
        setToDate(yStr);
        break;
      }
      case 'this_week': {
        const day = now.getDay();
        const diff = now.getDate() - day + (day === 0 ? -6 : 1);
        const monday = new Date(now.setDate(diff));
        setFromDate(monday.toISOString().split('T')[0]);
        setToDate(todayStr);
        break;
      }
      case 'this_month': {
        const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
        setFromDate(firstDay.toISOString().split('T')[0]);
        setToDate(todayStr);
        break;
      }
      case 'current_fy': {
        const currentYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
        const fyStart = new Date(currentYear, 3, 1);
        setFromDate(fyStart.toISOString().split('T')[0]);
        setToDate(todayStr);
        break;
      }
      case 'custom':
        break;
      case 'all':
      default:
        setFromDate('');
        setToDate('');
        break;
    }
  };

  const handleResetFilters = () => {
    setSearch('');
    setSelectedCategory('');
    setSelectedCentre('');
    setDatePreset('all');
    setFromDate('');
    setToDate('');
  };

  // Open Voucher Drill-down
  const handleDrilldownVoucher = async (voucherId) => {
    if (!voucherId) return;
    try {
      setFetchingVoucherId(voucherId);
      const res = await getVoucher(companyId, voucherId);
      const voucherData = res.data?.voucher || res.voucher || res;
      setSelectedVoucher(voucherData);
      setDisplayModalOpen(true);
    } catch (err) {
      setError(`Unable to open voucher #${voucherId}: ${err.message}`);
    } finally {
      setFetchingVoucherId(null);
    }
  };

  const formatCurrency = (amt) => {
    const val = parseFloat(amt) || 0;
    return '₹' + val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '-';
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Filtered centres based on selected category (if any)
  const filteredCentresForDropdown = useMemo(() => {
    if (!selectedCategory) return centres;
    return centres.filter(
      (c) => (typeof c.category === 'object' ? c.category?._id : c.category) === selectedCategory
    );
  }, [centres, selectedCategory]);

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Cost Centre Allocations Report"
        maxWidth="1260px"
        width="95vw"
        height="90vh"
        style={{ height: '90vh', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
          }}
        >
          {/* Top Fixed Section: Subtitle, KPIs, Filters */}
          <div
            style={{
              flexShrink: 0,
              padding: '0.85rem 1.5rem 0.65rem 1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              borderBottom: '1px solid #e2e8f0',
              backgroundColor: '#ffffff',
            }}
          >
            {/* Header Subtitle & Refresh button */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div>
                <div style={{ fontSize: '0.88rem', color: '#475569' }}>
                  Posted voucher allocations for{' '}
                  <strong style={{ color: '#0f172a' }}>{selectedCompany?.name}</strong>
                </div>
                <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: '0.1rem' }}>
                  Only posted accounting entries are included (drafts & cancelled vouchers excluded).
                </div>
              </div>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={fetchAllocations}
                disabled={loading}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', padding: '0.35rem 0.75rem' }}
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Refresh
              </button>
            </div>

            <ErrorBanner error={error} onDismiss={() => setError(null)} />

            {/* KPI Summary Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '0.75rem',
              }}
            >
              <div className="card" style={{ padding: '0.65rem 0.85rem', borderLeft: '4px solid #7c3aed', marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.72rem', color: '#6d28d9', fontWeight: 600, textTransform: 'uppercase' }}>
                    Total Allocated
                  </span>
                  <div
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      backgroundColor: '#ede9fe',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#7c3aed',
                    }}
                  >
                    <Layers size={13} />
                  </div>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginTop: '0.15rem' }}>
                  {formatCurrency(summary.totalAllocatedAmount)}
                </div>
                <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.1rem' }}>
                  From {summary.totalAllocations} allocation entries
                </div>
              </div>

              <div className="card" style={{ padding: '0.65rem 0.85rem', borderLeft: '4px solid #0284c7', marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.72rem', color: '#0369a1', fontWeight: 600, textTransform: 'uppercase' }}>
                    Total Allocations
                  </span>
                  <div
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      backgroundColor: '#e0f2fe',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#0284c7',
                    }}
                  >
                    <Target size={13} />
                  </div>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginTop: '0.15rem' }}>
                  {summary.totalAllocations}
                </div>
                <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.1rem' }}>
                  Across {summary.uniqueVouchersCount} unique posted vouchers
                </div>
              </div>

              <div className="card" style={{ padding: '0.65rem 0.85rem', borderLeft: '4px solid #16a34a', marginBottom: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '0.72rem', color: '#166534', fontWeight: 600, textTransform: 'uppercase' }}>
                    Centres Represented
                  </span>
                  <div
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '6px',
                      backgroundColor: '#dcfce7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#16a34a',
                    }}
                  >
                    <FolderTree size={13} />
                  </div>
                </div>
                <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a', marginTop: '0.15rem' }}>
                  {summary.byCentre?.length || 0}
                </div>
                <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '0.1rem' }}>
                  {summary.byCategory?.length || 0} categories active
                </div>
              </div>
            </div>

            {/* Filters Bar */}
            <div
              className="card"
              style={{
                padding: '0.6rem 0.85rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                backgroundColor: '#f8fafc',
                marginBottom: 0,
              }}
            >
              <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
                {/* Search */}
                <div style={{ position: 'relative', flex: 1, minWidth: '200px' }}>
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: '2.1rem', height: '34px', fontSize: '0.82rem' }}
                    placeholder="Search ledger, voucher #, category, centre..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                  <Search
                    size={14}
                    style={{
                      position: 'absolute',
                      left: '0.65rem',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      color: '#94a3b8',
                    }}
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      style={{
                        position: 'absolute',
                        right: '0.55rem',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94a3b8',
                        cursor: 'pointer',
                      }}
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {/* Category Filter */}
                <div style={{ minWidth: '170px' }}>
                  <select
                    className="form-input"
                    style={{ height: '34px', fontSize: '0.82rem' }}
                    value={selectedCategory}
                    onChange={(e) => {
                      setSelectedCategory(e.target.value);
                      setSelectedCentre('');
                    }}
                  >
                    <option value="">All Cost Categories</option>
                    {categories.map((cat) => (
                      <option key={cat._id} value={cat._id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Cost Centre Filter */}
                <div style={{ minWidth: '170px' }}>
                  <select
                    className="form-input"
                    style={{ height: '34px', fontSize: '0.82rem' }}
                    value={selectedCentre}
                    onChange={(e) => setSelectedCentre(e.target.value)}
                  >
                    <option value="">All Cost Centres</option>
                    {filteredCentresForDropdown.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Date Preset */}
                <div style={{ minWidth: '130px' }}>
                  <select
                    className="form-input"
                    style={{ height: '34px', fontSize: '0.82rem' }}
                    value={datePreset}
                    onChange={(e) => handleDatePresetChange(e.target.value)}
                  >
                    <option value="all">All Dates</option>
                    <option value="today">Today</option>
                    <option value="yesterday">Yesterday</option>
                    <option value="this_week">This Week</option>
                    <option value="this_month">This Month</option>
                    <option value="current_fy">Current FY</option>
                    <option value="custom">Custom Date</option>
                  </select>
                </div>

                {(search || selectedCategory || selectedCentre || datePreset !== 'all' || fromDate || toDate) && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleResetFilters}
                    style={{ height: '34px', fontSize: '0.78rem', padding: '0 0.65rem' }}
                  >
                    Reset
                  </button>
                )}
              </div>

              {/* Custom Date Inputs if 'custom' */}
              {datePreset === 'custom' && (
                <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap', paddingTop: '0.25rem' }}>
                  <span style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>Period:</span>
                  <input
                    type="date"
                    className="form-input"
                    style={{ width: '150px', height: '32px', fontSize: '0.8rem' }}
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                  />
                  <span style={{ fontSize: '0.76rem', color: '#64748b' }}>to</span>
                  <input
                    type="date"
                    className="form-input"
                    style={{ width: '150px', height: '32px', fontSize: '0.8rem' }}
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Scrollable Report Body */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              overflowX: 'auto',
              padding: '0.85rem 1.5rem',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {loading ? (
              <LoadingState message="Loading cost centre allocations..." />
            ) : allocations.length === 0 ? (
              <EmptyState
                icon={Layers}
                title="No Allocations Found"
                description="No posted vouchers match the selected cost centre and period filters."
                action={
                  (search || selectedCategory || selectedCentre || fromDate || toDate) && (
                    <button type="button" className="btn btn-secondary" onClick={handleResetFilters}>
                      Clear Filters
                    </button>
                  )
                }
              />
            ) : (
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', backgroundColor: '#ffffff' }}>
                <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                  <thead
                    style={{
                      position: 'sticky',
                      top: 0,
                      zIndex: 10,
                      backgroundColor: '#f8fafc',
                      boxShadow: '0 1px 0 #e2e8f0',
                    }}
                  >
                    <tr style={{ textAlign: 'left' }}>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc' }}>Cost Category</th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc' }}>Cost Centre</th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc' }}>Ledger Name</th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc' }}>Voucher #</th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc' }}>Date</th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc' }}>Type</th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc', textAlign: 'right' }}>
                        Allocated Amount
                      </th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc', textAlign: 'center' }}>
                        Allocation %
                      </th>
                      <th style={{ padding: '0.75rem 0.85rem', fontWeight: 600, color: '#475569', backgroundColor: '#f8fafc', textAlign: 'center' }}>
                        Action
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {allocations.map((row) => (
                      <tr
                        key={row.id}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          transition: 'background-color 0.15s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                      >
                        {/* Cost Category */}
                        <td style={{ padding: '0.65rem 0.85rem' }}>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              padding: '0.2rem 0.5rem',
                              borderRadius: '4px',
                              backgroundColor: '#f1f5f9',
                              color: '#334155',
                              fontSize: '0.78rem',
                              fontWeight: 500,
                            }}
                          >
                            <Tag size={12} color="#64748b" />
                            {row.costCategory?.name || 'Unassigned'}
                          </span>
                        </td>

                        {/* Cost Centre */}
                        <td style={{ padding: '0.65rem 0.85rem' }}>
                          <div style={{ fontWeight: 600, color: '#0f172a' }}>
                            {row.costCentre?.name || 'Unassigned'}
                          </div>
                          {row.costCentre?.code && (
                            <div style={{ fontSize: '0.72rem', color: '#64748b' }}>[{row.costCentre.code}]</div>
                          )}
                        </td>

                        {/* Ledger Name */}
                        <td style={{ padding: '0.65rem 0.85rem' }}>
                          <div style={{ color: '#0f172a', fontWeight: 500 }}>
                            {row.ledger?.name || 'Unknown Ledger'}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b' }}>
                            Row {row.entryType} ({formatCurrency(row.entryAmount)})
                          </div>
                        </td>

                        {/* Voucher Number Drill-down */}
                        <td style={{ padding: '0.65rem 0.85rem' }}>
                          <button
                            type="button"
                            onClick={() => handleDrilldownVoucher(row.voucherId)}
                            disabled={fetchingVoucherId === row.voucherId}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.25rem',
                              background: 'none',
                              border: 'none',
                              color: '#2563eb',
                              fontWeight: 600,
                              cursor: 'pointer',
                              textDecoration: 'underline',
                              padding: 0,
                              fontSize: '0.84rem',
                            }}
                            title="Click to view voucher details"
                          >
                            <Hash size={13} />
                            {row.voucherNumber}
                          </button>
                        </td>

                        {/* Voucher Date */}
                        <td style={{ padding: '0.65rem 0.85rem', color: '#475569', whiteSpace: 'nowrap' }}>
                          {formatDate(row.voucherDate)}
                        </td>

                        {/* Voucher Type */}
                        <td style={{ padding: '0.65rem 0.85rem' }}>
                          <span
                            style={{
                              padding: '0.2rem 0.45rem',
                              borderRadius: '4px',
                              backgroundColor: '#eef2ff',
                              color: '#4338ca',
                              fontSize: '0.74rem',
                              fontWeight: 600,
                            }}
                          >
                            {row.voucherType?.name || row.voucherType?.category || 'General'}
                          </span>
                        </td>

                        {/* Allocated Amount */}
                        <td
                          style={{
                            padding: '0.65rem 0.85rem',
                            textAlign: 'right',
                            fontWeight: 700,
                            color: '#0f172a',
                          }}
                        >
                          {formatCurrency(row.allocatedAmount)}
                        </td>

                        {/* Allocation % */}
                        <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                          <span
                            style={{
                              padding: '0.18rem 0.45rem',
                              borderRadius: '999px',
                              backgroundColor: '#ecfdf5',
                              color: '#047857',
                              fontSize: '0.74rem',
                              fontWeight: 600,
                            }}
                          >
                            {row.allocationPercentage !== null ? `${row.allocationPercentage}%` : '-'}
                          </span>
                        </td>

                        {/* Action Drilldown */}
                        <td style={{ padding: '0.65rem 0.85rem', textAlign: 'center' }}>
                          <button
                            type="button"
                            className="btn-icon"
                            onClick={() => handleDrilldownVoucher(row.voucherId)}
                            disabled={fetchingVoucherId === row.voucherId}
                            title="View Voucher Details"
                            style={{
                              color: '#2563eb',
                              cursor: 'pointer',
                              padding: '0.35rem',
                              borderRadius: '4px',
                              backgroundColor: '#eff6ff',
                              border: '1px solid #bfdbfe',
                            }}
                          >
                            <Eye size={14} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Pinned Bottom Footer Bar */}
          <div
            style={{
              flexShrink: 0,
              padding: '0.75rem 1.5rem',
              borderTop: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <div style={{ fontSize: '0.85rem', color: '#475569' }}>
                Total Allocated Amount:
                <strong style={{ marginLeft: '0.4rem', color: '#7c3aed', fontSize: '1rem', fontWeight: 800 }}>
                  {formatCurrency(summary.totalAllocatedAmount)}
                </strong>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                ({allocations.length} allocation {allocations.length === 1 ? 'row' : 'rows'} across {summary.uniqueVouchersCount} {summary.uniqueVouchersCount === 1 ? 'voucher' : 'vouchers'})
              </div>
            </div>

            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              style={{ fontSize: '0.82rem', padding: '0.45rem 1.25rem' }}
            >
              Close
            </button>
          </div>
        </div>
      </Modal>

      {/* Reusable Voucher Details Modal Drilldown */}
      {displayModalOpen && selectedVoucher && (
        <VoucherDisplayModal
          isOpen={displayModalOpen}
          onClose={() => {
            setDisplayModalOpen(false);
            setSelectedVoucher(null);
          }}
          voucher={selectedVoucher}
          companyId={companyId}
          selectedCompany={selectedCompany}
          canPost={false}
          canCancel={false}
          canUpdate={false}
        />
      )}
    </>
  );
}
