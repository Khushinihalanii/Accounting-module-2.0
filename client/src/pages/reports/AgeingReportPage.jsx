import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  Calendar,
  Layers,
  Search,
  Printer,
  Download,
  RotateCcw,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Filter,
  IndianRupee,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
  TrendingUp,
  Building2,
  GitBranch,
  Network,
  Scale,
  FileText,
  Sliders,
  CheckSquare,
  Square,
  Eye,
  RefreshCw,
  ExternalLink,
  ChevronLeft,
  AlertCircle,
  Hash,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getAgeingReport } from '../../api/reports.js';
import { listBranches } from '../../api/branches.js';
import { accountBranchMappingsApi } from '../../api/accountBranchMappings.js';
import { listLedgers } from '../../api/ledgers.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import VoucherFormModal from '../accounting/VoucherFormModal.jsx';

// Number and Date formatting helpers
function formatINR(val) {
  const num = Number(val) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatDate(dateStr) {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export default function AgeingReportPage({ defaultType = null }) {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Mode: 'register' (Stage A: Filter Config) | 'detailed' (Stage B: Generated Report)
  const [viewMode, setViewMode] = useState('register');

  // Ageing Type: 'receivable' | 'payable'
  const initialType = defaultType || searchParams.get('type') || 'receivable';
  const [ageingType, setAgeingType] = useState(initialType);

  // Filter States
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [selectedDivision, setSelectedDivision] = useState('all');
  const [selectedZone, setSelectedZone] = useState('all');
  const [branchwise, setBranchwise] = useState(false);

  const [ageingBasis, setAgeingBasis] = useState('due_date'); // 'due_date' | 'min_date'
  const [billType, setBillType] = useState('all');            // 'all' | 'debit' | 'credit'
  const [ageingFilter, setAgeingFilter] = useState('all');    // 'all' | 'due_overdue' | 'overdue' | 'due' | 'undue'
  const [asOfDate, setAsOfDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [partyType, setPartyType] = useState('all');
  const [selectedPartyId, setSelectedPartyId] = useState('all');
  const [groupBy, setGroupBy] = useState('party');            // 'party' | 'control_account' | 'branch' | 'all'

  // Configurable Ageing Intervals (Featzsoft standard reference: 7, 15, 22, 30, 45, 60, 90)
  const [intervals, setIntervals] = useState([7, 15, 22, 30, 45, 60, 90]);
  const [customIntervalInput, setCustomIntervalInput] = useState('');

  // Total Options
  const [totalsConfig, setTotalsConfig] = useState({
    controlAcTotal: true,
    branchwiseTotal: true,
    partywiseTotal: true,
    billwiseTotal: true,
    pageTotal: true,
    grandTotal: true,
  });

  // Metadata Dropdown Options
  const [branches, setBranches] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [zones, setZones] = useState([]);
  const [ledgers, setLedgers] = useState([]);

  // Report Execution & Results Data
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [reportResult, setReportResult] = useState(null);
  const [detailSearch, setDetailSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState({});

  // Voucher drilldown modal
  const [drilldownVoucherId, setDrilldownVoucherId] = useState(null);

  // Sync defaultType if prop changes
  useEffect(() => {
    if (defaultType) setAgeingType(defaultType);
  }, [defaultType]);

  // Load masters (branches, divisions, zones, ledgers)
  useEffect(() => {
    if (!selectedCompany?._id) return;
    const fetchMasters = async () => {
      try {
        const [bRes, dRes, zRes, lRes] = await Promise.all([
          listBranches(selectedCompany._id).catch(() => ({ data: [] })),
          accountBranchMappingsApi.listDivisions(selectedCompany._id).catch(() => ({ data: [] })),
          accountBranchMappingsApi.listZones(selectedCompany._id).catch(() => ({ data: [] })),
          listLedgers(selectedCompany._id, { limit: 1000, isActive: true }).catch(() => ({ data: [] })),
        ]);

        const rawB = bRes?.data || bRes || [];
        setBranches(Array.isArray(rawB) ? rawB : []);

        const rawD = dRes?.data || dRes || [];
        setDivisions(Array.isArray(rawD) ? rawD : []);

        const rawZ = zRes?.data || zRes || [];
        setZones(Array.isArray(rawZ) ? rawZ : []);

        const rawL = lRes?.data?.ledgers || lRes?.ledgers || lRes?.data || lRes || [];
        setLedgers(Array.isArray(rawL) ? rawL : []);
      } catch (err) {
        console.error('Failed to load ageing report masters:', err);
      }
    };
    fetchMasters();
  }, [selectedCompany]);

  // Filtered party ledgers based on active ageingType
  const filteredParties = useMemo(() => {
    const isRec = ageingType === 'receivable';
    return ledgers.filter((l) => {
      const accType = (l.accountType || '').toLowerCase();
      const gName = (l.group?.name || l.groupName || '').toLowerCase();
      if (isRec) {
        return (
          accType === 'customer' ||
          gName.includes('debtor') ||
          gName.includes('customer') ||
          gName.includes('receivable')
        );
      } else {
        return (
          accType === 'vendor' ||
          gName.includes('creditor') ||
          gName.includes('vendor') ||
          gName.includes('payable')
        );
      }
    });
  }, [ledgers, ageingType]);

  // Execute Ageing Report Generation
  const handleGenerateReport = async (targetView = 'detailed') => {
    if (!selectedCompany?._id) return;
    try {
      setLoading(true);
      setError(null);

      const params = {
        ageingType,
        ageingBasis,
        billType,
        ageingFilter,
        asOfDate,
        branchId: selectedBranch,
        divisionId: selectedDivision,
        zoneId: selectedZone,
        branchwise,
        groupBy,
        periods: intervals.join(','),
      };

      if (selectedPartyId !== 'all') {
        params.partyId = selectedPartyId;
      }
      if (partyType !== 'all') {
        params.partyType = partyType;
      }

      const res = await getAgeingReport(selectedCompany._id, params);
      const data = res?.data || res || {};

      setReportResult(data);
      setViewMode(targetView);
      setCollapsedGroups({});
    } catch (err) {
      console.error('Failed to generate ageing report:', err);
      setError(err.message || 'Failed to generate ageing report. Please verify inputs.');
    } finally {
      setLoading(false);
    }
  };

  // Preset Intervals Setter
  const applyPresetIntervals = (preset) => {
    if (preset === 'featzsoft') {
      setIntervals([7, 15, 22, 30, 45, 60, 90]);
    } else if (preset === 'monthly') {
      setIntervals([30, 60, 90, 120]);
    } else if (preset === 'fortnightly') {
      setIntervals([15, 30, 45, 60]);
    }
  };

  const handleAddCustomInterval = () => {
    const val = parseInt(customIntervalInput.trim(), 10);
    if (!isNaN(val) && val > 0 && !intervals.includes(val)) {
      const updated = [...intervals, val].sort((a, b) => a - b);
      setIntervals(updated);
      setCustomIntervalInput('');
    }
  };

  const handleRemoveInterval = (val) => {
    if (intervals.length <= 1) return;
    setIntervals(intervals.filter((i) => i !== val));
  };

  // Toggle group expansion in Detailed View
  const toggleGroupCollapse = (grpName) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [grpName]: !prev[grpName],
    }));
  };

  // Filter Detailed Bills by search term
  const displayedGroups = useMemo(() => {
    if (!reportResult?.groupedData) return [];
    if (!detailSearch.trim()) return reportResult.groupedData;

    const term = detailSearch.toLowerCase();
    return reportResult.groupedData
      .map((grp) => {
        const matchingBills = (grp.bills || []).filter(
          (b) =>
            b.partyName?.toLowerCase().includes(term) ||
            b.partyCode?.toLowerCase().includes(term) ||
            b.docNumber?.toLowerCase().includes(term) ||
            b.refNumber?.toLowerCase().includes(term) ||
            b.branchName?.toLowerCase().includes(term)
        );
        return {
          ...grp,
          bills: matchingBills,
        };
      })
      .filter((grp) => grp.bills.length > 0);
  }, [reportResult, detailSearch]);

  // Export to Excel (.xlsx) using SheetJS
  const handleExportExcel = () => {
    if (!reportResult) return;
    const isRec = ageingType === 'receivable';
    const filename = `${isRec ? 'Receivable' : 'Payable'}_Ageing_Report_${asOfDate}.xlsx`;

    const wb = XLSX.utils.book_new();

    // 1. Build Header rows
    const wsData = [
      [selectedCompany?.name || 'FIDS Accounting ERP'],
      [`${isRec ? 'Receivable' : 'Payable'} Detailed Ageing Report`],
      [`As On Date: ${asOfDate}`, `Ageing Basis: ${ageingBasis === 'due_date' ? 'Due Date' : 'Min Date'}`, `Bill Type: ${billType.toUpperCase()}`],
      [],
    ];

    // 2. Table Column Headers
    const bucketLabels = (reportResult.buckets || []).map((b) => `${b.label} (₹)`);
    const tableHeaders = [
      'A/c Code',
      'A/c Name',
      'Branch',
      'Doc. No.',
      'Doc. Date',
      'Ref. No.',
      'Ref. Date',
      'Due Date',
      'Bill Amount (₹)',
      'Allocated Amount (₹)',
      'Pending Amount (₹)',
      'Age (Days)',
      ...bucketLabels,
    ];
    wsData.push(tableHeaders);

    // 3. Rows
    for (const grp of reportResult.groupedData || []) {
      wsData.push([`>> ${grp.groupType}: ${grp.groupName}`]);
      for (const b of grp.bills || []) {
        const bucketVals = (reportResult.buckets || []).map((bkt) => b.bucketValues?.[bkt.key] || 0);
        wsData.push([
          b.partyCode || '',
          b.partyName || '',
          b.branchName || '',
          b.docNumber || '',
          formatDate(b.docDate),
          b.refNumber || '',
          formatDate(b.refDate),
          formatDate(b.dueDate),
          b.billAmount || 0,
          b.allocatedAmount || 0,
          b.pendingAmount || 0,
          b.ageDays || 0,
          ...bucketVals,
        ]);
      }
      // Group Subtotal Row
      const grpBucketVals = (reportResult.buckets || []).map((bkt) => grp.bucketTotals?.[bkt.key] || 0);
      wsData.push([
        '',
        `Subtotal - ${grp.groupName}`,
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        '',
        grp.totalPending || 0,
        '',
        ...grpBucketVals,
      ]);
      wsData.push([]);
    }

    // Grand Totals Row
    const grandBucketVals = (reportResult.buckets || []).map((bkt) => reportResult.grandTotals?.bucketTotals?.[bkt.key] || 0);
    wsData.push([
      '',
      'GRAND TOTAL',
      '',
      '',
      '',
      '',
      '',
      '',
      reportResult.grandTotals?.totalBilled || 0,
      reportResult.grandTotals?.totalAllocated || 0,
      reportResult.grandTotals?.totalPending || 0,
      '',
      ...grandBucketVals,
    ]);

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    XLSX.utils.book_append_sheet(wb, ws, 'Detailed Ageing');
    XLSX.writeFile(wb, filename);
  };

  // Reset Filters to Featzsoft defaults
  const handleResetFilters = () => {
    setSelectedBranch('all');
    setSelectedDivision('all');
    setSelectedZone('all');
    setBranchwise(false);
    setAgeingBasis('due_date');
    setBillType('all');
    setAgeingFilter('all');
    setAsOfDate(new Date().toISOString().split('T')[0]);
    setPartyType('all');
    setSelectedPartyId('all');
    setGroupBy('party');
    setIntervals([7, 15, 22, 30, 45, 60, 90]);
    setError(null);
  };

  return (
    <div className="ageing-report-container" style={{ padding: '1rem 1.4rem', maxWidth: '1600px', margin: '0 auto' }}>
      {/* 1. Header & Navigation Top Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '38px',
                height: '38px',
                borderRadius: '8px',
                background: ageingType === 'receivable' ? 'linear-gradient(135deg, #0284c7, #0369a1)' : 'linear-gradient(135deg, #b91c1c, #991b1b)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                boxShadow: '0 2px 4px rgba(0,0,0,0.1)',
              }}
            >
              <Clock size={20} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f172a' }}>
                {ageingType === 'receivable' ? 'Receivable Ageing Report' : 'Payable Ageing Report'}
              </h1>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                FeatzSoft-Reference Bill-wise Ageing Register & Multi-Bucket Statement
              </p>
            </div>
          </div>
        </div>

        {/* Top Type Switcher & View Mode Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Receivable vs Payable Pill Switcher */}
          <div style={{ display: 'flex', background: '#e2e8f0', padding: '0.2rem', borderRadius: '6px' }}>
            <button
              type="button"
              onClick={() => {
                setAgeingType('receivable');
                setViewMode('register');
              }}
              style={{
                border: 'none',
                padding: '0.35rem 0.85rem',
                fontSize: '0.82rem',
                fontWeight: 600,
                borderRadius: '4px',
                cursor: 'pointer',
                background: ageingType === 'receivable' ? '#ffffff' : 'transparent',
                color: ageingType === 'receivable' ? '#0369a1' : '#64748b',
                boxShadow: ageingType === 'receivable' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              Receivables
            </button>
            <button
              type="button"
              onClick={() => {
                setAgeingType('payable');
                setViewMode('register');
              }}
              style={{
                border: 'none',
                padding: '0.35rem 0.85rem',
                fontSize: '0.82rem',
                fontWeight: 600,
                borderRadius: '4px',
                cursor: 'pointer',
                background: ageingType === 'payable' ? '#ffffff' : 'transparent',
                color: ageingType === 'payable' ? '#b91c1c' : '#64748b',
                boxShadow: ageingType === 'payable' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
              }}
            >
              Payables
            </button>
          </div>

          {/* Toggle between Register Filter view and Detailed Report view */}
          {reportResult && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setViewMode(viewMode === 'register' ? 'detailed' : 'register')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.45rem 0.85rem' }}
            >
              {viewMode === 'register' ? <Eye size={14} /> : <Sliders size={14} />}
              <span>{viewMode === 'register' ? 'View Detailed Report' : 'Edit Register Filters'}</span>
            </button>
          )}

          {/* Back to Overview */}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate(ageingType === 'receivable' ? '/transaction/accounts-receivable' : '/transaction/accounts-payable')}
            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem', padding: '0.45rem 0.85rem' }}
          >
            <span>{ageingType === 'receivable' ? 'Receivables Overview' : 'Payables Overview'}</span>
          </button>
        </div>
      </div>

      {error && <ErrorBanner message={error} onClose={() => setError(null)} />}

      {/* ======================================================== */}
      {/* STAGE A: AGEING REGISTER / FILTER SCREEN (FEATZSOFT-ALIGNED) */}
      {/* ======================================================== */}
      {viewMode === 'register' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Filter Card */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.9rem', color: '#1e293b' }}>
                <Sliders size={16} color="#0284c7" />
                <span>Consolidated Ageing Register Filter Parameters</span>
              </div>
              <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                Select organizational scope, ageing basis, and dynamic bucket periods
              </div>
            </div>

            <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* SECTION 1: ORGANIZATION FILTERS */}
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.65rem' }}>
                  1. Organizational Hierarchy
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                  {/* Company */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Company</label>
                    <input
                      type="text"
                      className="form-control"
                      value={selectedCompany?.name || 'Primary Company'}
                      disabled
                      style={{ fontSize: '0.82rem', backgroundColor: '#f1f5f9', fontWeight: 600 }}
                    />
                  </div>

                  {/* Division */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Division</label>
                    <select
                      className="form-control"
                      value={selectedDivision}
                      onChange={(e) => setSelectedDivision(e.target.value)}
                      style={{ fontSize: '0.82rem' }}
                    >
                      <option value="all">-- All Divisions --</option>
                      {divisions.map((d) => (
                        <option key={d._id} value={d._id}>
                          {d.code} - {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Zone */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Zone</label>
                    <select
                      className="form-control"
                      value={selectedZone}
                      onChange={(e) => setSelectedZone(e.target.value)}
                      style={{ fontSize: '0.82rem' }}
                    >
                      <option value="all">-- All Zones --</option>
                      {zones.map((z) => (
                        <option key={z._id} value={z._id}>
                          {z.code} - {z.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Region & Territory (Context Badges) */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Region / Territory</label>
                    <div style={{ fontSize: '0.78rem', color: '#64748b', padding: '0.45rem 0.65rem', background: '#f8fafc', borderRadius: '4px', border: '1px solid #e2e8f0' }}>
                      Mapped to Branch Region / States
                    </div>
                  </div>

                  {/* Branch */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Branch</label>
                    <select
                      className="form-control"
                      value={selectedBranch}
                      onChange={(e) => setSelectedBranch(e.target.value)}
                      style={{ fontSize: '0.82rem' }}
                    >
                      <option value="all">-- Consolidated (All Branches) --</option>
                      {branches.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.code} - {b.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Branchwise Ageing Checkbox Toggle */}
                <div style={{ marginTop: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', fontWeight: 600, color: '#1e293b', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={branchwise}
                      onChange={(e) => setBranchwise(e.target.checked)}
                      style={{ cursor: 'pointer' }}
                    />
                    <span>Enable Branchwise Ageing Breakdown</span>
                  </label>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    (Presents ageing columns separated by branch while reconciling to consolidated totals)
                  </span>
                </div>
              </div>

              <hr style={{ border: 'none', borderTop: '1px solid #f1f5f9', margin: '0.25rem 0' }} />

              {/* SECTION 2: AGEING CRITERIA & BILL FILTERS */}
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.65rem' }}>
                  2. Ageing Calculation & Bill Filters
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                  {/* Ageing Based On */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Ageing Based On</label>
                    <select
                      className="form-control"
                      value={ageingBasis}
                      onChange={(e) => setAgeingBasis(e.target.value)}
                      style={{ fontSize: '0.82rem', fontWeight: 600, color: '#0284c7' }}
                    >
                      <option value="due_date">Due Date (Overdue Days past Credit Terms)</option>
                      <option value="min_date">Min Date (Total Age from Invoice / Bill Date)</option>
                    </select>
                  </div>

                  {/* Bill Type */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Bill Type</label>
                    <select
                      className="form-control"
                      value={billType}
                      onChange={(e) => setBillType(e.target.value)}
                      style={{ fontSize: '0.82rem' }}
                    >
                      <option value="all">All Bills</option>
                      <option value="debit">Debit (Invoices / Debit Notes)</option>
                      <option value="credit">Credit (Advances / Credit Notes)</option>
                    </select>
                  </div>

                  {/* Ageing Filter */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Ageing Filter</label>
                    <select
                      className="form-control"
                      value={ageingFilter}
                      onChange={(e) => setAgeingFilter(e.target.value)}
                      style={{ fontSize: '0.82rem' }}
                    >
                      <option value="all">All Bills</option>
                      <option value="due_overdue">Due + Overdue (Matured Bills)</option>
                      <option value="overdue">Overdue Strictly (Age &gt; 0)</option>
                      <option value="due">Due Today</option>
                      <option value="undue">Undue / Current (Within Terms)</option>
                    </select>
                  </div>

                  {/* As On Date */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>As On Date</label>
                    <input
                      type="date"
                      className="form-control"
                      value={asOfDate}
                      onChange={(e) => setAsOfDate(e.target.value)}
                      style={{ fontSize: '0.82rem', fontWeight: 600 }}
                    />
                  </div>

                  {/* Specific Party Filter */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>
                      {ageingType === 'receivable' ? 'Customer' : 'Vendor'} (Party)
                    </label>
                    <select
                      className="form-control"
                      value={selectedPartyId}
                      onChange={(e) => setSelectedPartyId(e.target.value)}
                      style={{ fontSize: '0.82rem' }}
                    >
                      <option value="all">-- All Parties ({filteredParties.length}) --</option>
                      {filteredParties.map((p) => (
                        <option key={p._id} value={p._id}>
                          {p.code ? `${p.code} - ` : ''}{p.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Ageing For / Grouping */}
                  <div>
                    <label className="form-label" style={{ fontSize: '0.8rem', fontWeight: 600 }}>Ageing For / Grouping</label>
                    <select
                      className="form-control"
                      value={groupBy}
                      onChange={(e) => setGroupBy(e.target.value)}
                      style={{ fontSize: '0.82rem', fontWeight: 600 }}
                    >
                      <option value="party">Party-Wise (Default)</option>
                      <option value="control_account">Control A/c (Sundry Debtors / Creditors)</option>
                      <option value="branch">Branch-Wise Grouping</option>
                      <option value="all">All (Flat Register)</option>
                    </select>
                  </div>
                </div>
              </div>

              <hr style={{ border: 'none', borderTop: '1px solid #f1f5f9', margin: '0.25rem 0' }} />

              {/* SECTION 3: AGEING PERIOD CONFIGURATION (FEATZSOFT REFERENCE: 7, 15, 22, 30, 45, 60, 90) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                    3. Ageing Period Configuration (Days)
                  </div>
                  {/* Presets */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Presets:</span>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => applyPresetIntervals('featzsoft')}
                      style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                    >
                      Featzsoft Standard (7, 15, 22, 30, 45, 60, 90)
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => applyPresetIntervals('monthly')}
                      style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                    >
                      Monthly (30, 60, 90, 120)
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => applyPresetIntervals('fortnightly')}
                      style={{ fontSize: '0.72rem', padding: '0.2rem 0.5rem' }}
                    >
                      Fortnightly (15, 30, 45, 60)
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', padding: '0.75rem', backgroundColor: '#f8fafc', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                  {intervals.map((days) => (
                    <div
                      key={days}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.25rem 0.55rem',
                        backgroundColor: '#ffffff',
                        border: '1px solid #cbd5e1',
                        borderRadius: '4px',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        color: '#0f172a',
                      }}
                    >
                      <span>{days} Days</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveInterval(days)}
                        title="Remove period"
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#94a3b8', padding: 0, display: 'flex' }}
                      >
                        ×
                      </button>
                    </div>
                  ))}

                  {/* Add Custom Period */}
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                    <input
                      type="number"
                      min="1"
                      placeholder="Add days (e.g. 180)"
                      value={customIntervalInput}
                      onChange={(e) => setCustomIntervalInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleAddCustomInterval()}
                      style={{ width: '130px', padding: '0.25rem 0.5rem', fontSize: '0.8rem', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={handleAddCustomInterval}
                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>

              <hr style={{ border: 'none', borderTop: '1px solid #f1f5f9', margin: '0.25rem 0' }} />

              {/* SECTION 4: TOTAL OPTIONS & REPORT PRESENTATION */}
              <div>
                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.65rem' }}>
                  4. Report Presentation & Subtotal Options
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={totalsConfig.controlAcTotal}
                      onChange={(e) => setTotalsConfig((p) => ({ ...p, controlAcTotal: e.target.checked }))}
                    />
                    <span>Control A/c wise Total</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={totalsConfig.branchwiseTotal}
                      onChange={(e) => setTotalsConfig((p) => ({ ...p, branchwiseTotal: e.target.checked }))}
                    />
                    <span>Branchwise Total</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={totalsConfig.partywiseTotal}
                      onChange={(e) => setTotalsConfig((p) => ({ ...p, partywiseTotal: e.target.checked }))}
                    />
                    <span>Party wise Total</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', color: '#334155', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={totalsConfig.grandTotal}
                      onChange={(e) => setTotalsConfig((p) => ({ ...p, grandTotal: e.target.checked }))}
                    />
                    <span>Grand Total Row</span>
                  </label>
                </div>
              </div>
            </div>

            {/* Filter Action Bar */}
            <div style={{ padding: '0.85rem 1.25rem', backgroundColor: '#f8fafc', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleResetFilters}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
              >
                <RotateCcw size={14} />
                <span>Reset Parameters</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleGenerateReport('detailed')}
                  disabled={loading}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    padding: '0.55rem 1.25rem',
                    background: ageingType === 'receivable' ? '#0284c7' : '#b91c1c',
                    borderColor: ageingType === 'receivable' ? '#0284c7' : '#b91c1c',
                  }}
                >
                  <FileText size={16} />
                  <span>{loading ? 'Calculating Ageing...' : 'Generate Detailed Ageing Report'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* STAGE B: GENERATED DETAILED AGEING REPORT (FEATZSOFT-ALIGNED) */}
      {/* ======================================================== */}
      {viewMode === 'detailed' && reportResult && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Action Toolbar */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setViewMode('register')}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem' }}
              >
                <ChevronLeft size={16} />
                <span>Back to Register Filters</span>
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.35rem 0.65rem', background: '#f1f5f9', borderRadius: '4px', fontSize: '0.78rem' }}>
                <span style={{ color: '#64748b' }}>As On:</span>
                <strong style={{ color: '#0f172a' }}>{formatDate(reportResult.meta?.asOfDate)}</strong>
                <span style={{ color: '#cbd5e1' }}>|</span>
                <span style={{ color: '#64748b' }}>Basis:</span>
                <strong style={{ color: '#0284c7' }}>{reportResult.meta?.ageingBasis === 'due_date' ? 'Due Date' : 'Min Date'}</strong>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              {/* Search in detailed bills */}
              <div style={{ position: 'relative' }}>
                <input
                  type="text"
                  placeholder="Search party, doc no, ref..."
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  style={{ width: '220px', padding: '0.4rem 0.65rem 0.4rem 1.85rem', fontSize: '0.8rem', borderRadius: '4px', border: '1px solid #cbd5e1' }}
                />
                <Search size={14} style={{ position: 'absolute', left: '0.55rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              </div>

              {/* Refresh */}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleGenerateReport('detailed')}
                disabled={loading}
                title="Refresh calculations"
                style={{ padding: '0.45rem', display: 'flex', alignItems: 'center' }}
              >
                <RefreshCw size={14} className={loading ? 'spin' : ''} />
              </button>

              {/* Excel Export */}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportExcel}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem' }}
              >
                <Download size={14} />
                <span>Export Excel</span>
              </button>

              {/* Print View */}
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => window.print()}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem' }}
              >
                <Printer size={14} />
                <span>Print</span>
              </button>
            </div>
          </div>

          {/* KPI Summary Cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.85rem' }}>
            <div style={{ background: '#ffffff', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Total Billed</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0f172a', marginTop: '0.2rem' }}>
                ₹{formatINR(reportResult.grandTotals?.totalBilled)}
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Allocated / Settled</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#059669', marginTop: '0.2rem' }}>
                ₹{formatINR(reportResult.grandTotals?.totalAllocated)}
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Gross Pending</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#0284c7', marginTop: '0.2rem' }}>
                ₹{formatINR(reportResult.grandTotals?.totalPending)}
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Unadjusted Advances</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#d97706', marginTop: '0.2rem' }}>
                ₹{formatINR(reportResult.grandTotals?.totalAdvances)}
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Net Outstanding</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#b91c1c', marginTop: '0.2rem' }}>
                ₹{formatINR(reportResult.grandTotals?.netOutstanding)}
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '0.85rem 1rem', borderRadius: '8px', border: '1px solid #e2e8f0', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>Overdue Amount</div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: '#dc2626', marginTop: '0.2rem' }}>
                ₹{formatINR(reportResult.grandTotals?.overdueAmount)}
              </div>
            </div>

            <div style={{ background: '#ffffff', padding: '0.85rem 1rem', borderRadius: '8px', border: reportResult.grandTotals?.reconciliationVariance === 0 ? '1px solid #bbf7d0' : '1px solid #fed7aa', boxShadow: '0 1px 2px rgba(0,0,0,0.03)' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Scale size={12} style={{ color: reportResult.grandTotals?.reconciliationVariance === 0 ? '#16a34a' : '#d97706' }} />
                <span>GL Parity</span>
              </div>
              <div style={{ fontSize: '1.15rem', fontWeight: 700, color: reportResult.grandTotals?.reconciliationVariance === 0 ? '#15803d' : '#b45309', marginTop: '0.2rem' }}>
                {reportResult.grandTotals?.reconciliationVariance === 0 ? 'Balanced' : `Diff: ₹${formatINR(reportResult.grandTotals?.reconciliationVariance)}`}
              </div>
            </div>
          </div>

          {/* Detailed Data Table */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
              overflow: 'hidden',
            }}
          >
            <div style={{ overflowX: 'auto', maxHeight: '720px' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.79rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #cbd5e1', color: '#334155', position: 'sticky', top: 0, zIndex: 10 }}>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, whiteSpace: 'nowrap' }}>A/c Code</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, minWidth: '150px' }}>A/c Name</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700 }}>Branch</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700 }}>Doc. No.</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, whiteSpace: 'nowrap' }}>Doc. Date</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700 }}>Ref. No.</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, whiteSpace: 'nowrap' }}>Ref. Date</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, whiteSpace: 'nowrap' }}>Due Date</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap' }}>Bill Amt (₹)</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap' }}>Allocated (₹)</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', color: '#0284c7' }}>Pending (₹)</th>
                    <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'center', whiteSpace: 'nowrap' }}>Age</th>

                    {/* Dynamic Bucket Columns */}
                    {(reportResult.buckets || []).map((b) => (
                      <th
                        key={b.key}
                        style={{
                          padding: '0.65rem 0.5rem',
                          fontWeight: 700,
                          textAlign: 'right',
                          whiteSpace: 'nowrap',
                          backgroundColor: b.isUndue ? '#f0fdf4' : undefined,
                          color: b.isUndue ? '#166534' : '#334155',
                        }}
                      >
                        {b.label}
                      </th>
                    ))}
                  </tr>
                </thead>

                <tbody>
                  {displayedGroups.length === 0 ? (
                    <tr>
                      <td colSpan={12 + (reportResult.buckets?.length || 0)} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                        No open bills match the selected ageing parameters.
                      </td>
                    </tr>
                  ) : (
                    displayedGroups.map((grp, grpIdx) => {
                      const isCollapsed = collapsedGroups[grp.groupName];
                      return (
                        <React.Fragment key={grp.groupName || grpIdx}>
                          {/* Group Header Row */}
                          <tr
                            onClick={() => toggleGroupCollapse(grp.groupName)}
                            style={{
                              backgroundColor: '#f1f5f9',
                              borderTop: '1px solid #cbd5e1',
                              borderBottom: '1px solid #cbd5e1',
                              cursor: 'pointer',
                              fontWeight: 700,
                              color: '#1e293b',
                            }}
                          >
                            <td colSpan={12 + (reportResult.buckets?.length || 0)} style={{ padding: '0.5rem 0.75rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                  {isCollapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
                                  <span>{grp.groupType}: {grp.groupName}</span>
                                  {grp.partyCode && <span style={{ fontSize: '0.72rem', color: '#64748b' }}>({grp.partyCode})</span>}
                                  <span style={{ fontSize: '0.72rem', background: '#e2e8f0', padding: '0.1rem 0.4rem', borderRadius: '4px', fontWeight: 600 }}>
                                    {grp.bills?.length || 0} Bills
                                  </span>
                                </div>
                                <div style={{ fontFamily: 'monospace', fontSize: '0.82rem', color: '#0284c7' }}>
                                  Pending: ₹{formatINR(grp.totalPending)}
                                </div>
                              </div>
                            </td>
                          </tr>

                          {/* Group Bills */}
                          {!isCollapsed &&
                            (grp.bills || []).map((bill, bIdx) => (
                              <tr
                                key={bill.id || bIdx}
                                style={{
                                  borderBottom: '1px solid #f1f5f9',
                                  backgroundColor: bIdx % 2 === 0 ? '#ffffff' : '#fafafa',
                                }}
                              >
                                <td style={{ padding: '0.45rem 0.5rem', fontFamily: 'monospace', color: '#475569' }}>
                                  {bill.partyCode || '-'}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontWeight: 600, color: '#0f172a' }}>
                                  {bill.partyName}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', color: '#475569' }}>
                                  {bill.branchName || 'Main'}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', fontWeight: 600 }}>
                                  {bill.voucherId ? (
                                    <button
                                      type="button"
                                      onClick={() => setDrilldownVoucherId(bill.voucherId)}
                                      style={{ border: 'none', background: 'transparent', color: '#0284c7', cursor: 'pointer', padding: 0, textDecoration: 'underline', fontWeight: 600 }}
                                    >
                                      {bill.docNumber}
                                    </button>
                                  ) : (
                                    bill.docNumber
                                  )}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap', color: '#475569' }}>
                                  {formatDate(bill.docDate)}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', color: '#334155' }}>
                                  {bill.refNumber || '-'}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap', color: '#475569' }}>
                                  {formatDate(bill.refDate)}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', whiteSpace: 'nowrap', color: '#475569' }}>
                                  {formatDate(bill.dueDate)}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                                  ₹{formatINR(bill.billAmount)}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>
                                  ₹{formatINR(bill.allocatedAmount)}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                                  ₹{formatINR(bill.pendingAmount)}
                                </td>
                                <td style={{ padding: '0.45rem 0.5rem', textAlign: 'center', fontWeight: 600, color: bill.ageDays > 0 ? '#dc2626' : '#166534' }}>
                                  {bill.ageDays} d
                                </td>

                                {/* Dynamic Bucket Amounts */}
                                {(reportResult.buckets || []).map((b) => {
                                  const val = bill.bucketValues?.[b.key] || 0;
                                  return (
                                    <td
                                      key={b.key}
                                      style={{
                                        padding: '0.45rem 0.5rem',
                                        textAlign: 'right',
                                        fontFamily: 'monospace',
                                        fontWeight: val > 0 ? 600 : 400,
                                        color: val > 0 ? (b.isUndue ? '#15803d' : '#0f172a') : '#cbd5e1',
                                      }}
                                    >
                                      {val > 0 ? `₹${formatINR(val)}` : '-'}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}

                          {/* Group Subtotal Row */}
                          {totalsConfig.partywiseTotal && (
                            <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0', fontWeight: 700, fontSize: '0.78rem' }}>
                              <td colSpan={10} style={{ padding: '0.45rem 0.75rem', textAlign: 'right', color: '#475569' }}>
                                Subtotal ({grp.groupName}):
                              </td>
                              <td style={{ padding: '0.45rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#0284c7' }}>
                                ₹{formatINR(grp.totalPending)}
                              </td>
                              <td></td>
                              {(reportResult.buckets || []).map((b) => (
                                <td
                                  key={b.key}
                                  style={{
                                    padding: '0.45rem 0.5rem',
                                    textAlign: 'right',
                                    fontFamily: 'monospace',
                                    color: grp.bucketTotals?.[b.key] > 0 ? '#0f172a' : '#94a3b8',
                                  }}
                                >
                                  ₹{formatINR(grp.bucketTotals?.[b.key] || 0)}
                                </td>
                              ))}
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>

                {/* Grand Total Row */}
                {totalsConfig.grandTotal && (
                  <tfoot>
                    <tr style={{ backgroundColor: '#0f172a', color: '#ffffff', fontWeight: 700, fontSize: '0.82rem' }}>
                      <td colSpan={8} style={{ padding: '0.65rem 0.75rem', textAlign: 'right' }}>
                        GRAND TOTAL:
                      </td>
                      <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                        ₹{formatINR(reportResult.grandTotals?.totalBilled)}
                      </td>
                      <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#34d399' }}>
                        ₹{formatINR(reportResult.grandTotals?.totalAllocated)}
                      </td>
                      <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#38bdf8' }}>
                        ₹{formatINR(reportResult.grandTotals?.totalPending)}
                      </td>
                      <td></td>
                      {(reportResult.buckets || []).map((b) => (
                        <td
                          key={b.key}
                          style={{
                            padding: '0.65rem 0.5rem',
                            textAlign: 'right',
                            fontFamily: 'monospace',
                            color: b.isUndue ? '#a7f3d0' : '#f8fafc',
                          }}
                        >
                          ₹{formatINR(reportResult.grandTotals?.bucketTotals?.[b.key] || 0)}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>

          {/* Unadjusted Advances Section */}
          {Array.isArray(reportResult.advances) && reportResult.advances.length > 0 && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '8px',
                border: '1px solid #fde68a',
                overflow: 'hidden',
              }}
            >
              <div style={{ padding: '0.65rem 1rem', backgroundColor: '#fef3c7', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', fontWeight: 700, color: '#92400e' }}>
                  <IndianRupee size={15} />
                  <span>Unadjusted Advances &amp; On-Account Receipts ({reportResult.advances.length} Records)</span>
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#b45309', fontFamily: 'monospace' }}>
                  Total Advances: ₹{formatINR(reportResult.grandTotals?.totalAdvances)}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.78rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fffbeb', borderBottom: '1px solid #fef08a', color: '#78350f' }}>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Party Name</th>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Voucher No.</th>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Date</th>
                      <th style={{ padding: '0.5rem 0.75rem' }}>Reference</th>
                      <th style={{ padding: '0.5rem 0.75rem', textAlign: 'right' }}>Advance Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportResult.advances.map((adv, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #fef3c7' }}>
                        <td style={{ padding: '0.45rem 0.75rem', fontWeight: 600 }}>{adv.partyName}</td>
                        <td style={{ padding: '0.45rem 0.75rem' }}>{adv.voucherNumber}</td>
                        <td style={{ padding: '0.45rem 0.75rem' }}>{formatDate(adv.date)}</td>
                        <td style={{ padding: '0.45rem 0.75rem', color: '#78350f' }}>{adv.reference}</td>
                        <td style={{ padding: '0.45rem 0.75rem', textAlign: 'right', fontWeight: 700, fontFamily: 'monospace', color: '#b45309' }}>
                          ₹{formatINR(adv.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Drilldown Voucher View Modal */}
      {drilldownVoucherId && (
        <VoucherFormModal
          isOpen={Boolean(drilldownVoucherId)}
          onClose={() => setDrilldownVoucherId(null)}
          voucherId={drilldownVoucherId}
          companyId={selectedCompany?._id}
          readOnly={true}
        />
      )}
    </div>
  );
}
