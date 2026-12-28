import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  Users,
  Briefcase,
  UserCheck,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { getAgeingReport } from '../../api/reports.js';
import { listBranches } from '../../api/branches.js';
import { branchGroupsApi } from '../../api/branchGroups.js';
import { accountBranchMappingsApi } from '../../api/accountBranchMappings.js';
import { listLedgers } from '../../api/ledgers.js';
import { LoadingState, ErrorBanner } from '../../components/common/Feedback.jsx';
import VoucherFormModal from '../accounting/VoucherFormModal.jsx';
import { todayInput } from '../../utils/localDate.js';

// Formatting helpers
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

const AGEING_PRESETS = {
  standard: [7, 15, 30, 90, 180, 365, 700, 1095],
  short_term: [7, 15, 22, 30, 45, 60, 90],
  long_term: [30, 60, 90, 180, 365, 730, 1095],
  quarterly: [90, 180, 270, 365],
};

// Same rules as the report itself: an income or expense ledger such as "Staff Salary" is never a party
function getPartyCategory(ledger) {
  const accType = (ledger.accountType || '').toLowerCase();
  if (['customer', 'vendor', 'employee'].includes(accType)) return accType;
  if (accType === 'bank' || accType === 'cash') return 'other';

  const ledgerName = (ledger.name || '').toLowerCase();
  const groupName = (ledger.group?.name || '').toLowerCase();
  const parentName = (ledger.group?.parent?.name || '').toLowerCase();
  for (const name of [groupName, parentName]) {
    if (/debtor|customer|buyer|(trade|accounts?|bills?)\s+receivable/.test(name)) return 'customer';
    if (/creditor|vendor|supplier|(trade|accounts?|bills?)\s+payable/.test(name)) return 'vendor';
  }
  if (!['Assets', 'Liabilities'].includes(ledger.group?.nature)) return 'other';

  if (/staff|employee|salary advance/.test(ledgerName)) return 'employee';
  if (/member|shareholder|society/.test(ledgerName)) return 'member';
  if (/staff|employee|salary|imprest/.test(groupName)) return 'employee';
  if (/member|society|shareholder/.test(groupName)) return 'member';
  return 'other';
}

export default function AgeingReportPage({ defaultType = null }) {
  const { selectedCompany } = useCompany();
  const { hasPermission, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Mode: 'register' (Stage A: Filter Config) | 'report' (Stage B: Generated Report)
  const [viewMode, setViewMode] = useState('register');

  // Active Report View in Stage B: 'consolidated' | 'detailed'
  const [activeReportTab, setActiveReportTab] = useState('consolidated');

  // Ageing Type: 'receivable' | 'payable'
  const initialType = defaultType || searchParams.get('type') || 'receivable';
  const [ageingType, setAgeingType] = useState(initialType);

  // Sub-Ledger Scope: 'all' | 'customer' | 'vendor' | 'employee' | 'member'
  const [subLedgerScope, setSubLedgerScope] = useState('all');

  // Filter States
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [selectedBranchGroup, setSelectedBranchGroup] = useState('all');
  const [selectedDivision, setSelectedDivision] = useState('all');
  const [selectedZone, setSelectedZone] = useState('all');
  const [branchwise, setBranchwise] = useState(false);

  const [ageingBasis, setAgeingBasis] = useState('due_date'); // 'due_date' | 'min_date'
  const [billType, setBillType] = useState('all');            // 'all' | 'debit' | 'credit'
  const [ageingFilter, setAgeingFilter] = useState('all');    // 'all' | 'due_overdue' | 'overdue' | 'due' | 'undue'
  const [asOfDate, setAsOfDate] = useState(() => todayInput());
  const [selectedPartyId, setSelectedPartyId] = useState('all');
  const [groupBy, setGroupBy] = useState('party');            // 'party' | 'control_account' | 'branch' | 'sub_ledger' | 'all'
  const [consolidateMainBuyer, setConsolidateMainBuyer] = useState(false);

  // Configurable Ageing Slabs (Default 8 ERP intervals)
  const customIntervalInputRef = useRef(null);
  const [intervals, setIntervals] = useState([7, 15, 30, 90, 180, 365, 700, 1095]);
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
  const [branchGroups, setBranchGroups] = useState([]);
  const [divisions, setDivisions] = useState([]);
  const [zones, setZones] = useState([]);
  const [ledgers, setLedgers] = useState([]);

  // Report Execution & Results Data
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [reportResult, setReportResult] = useState(null);
  const [detailSearch, setDetailSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState({});
  const [expandedParties, setExpandedParties] = useState({});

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
        const [bRes, bgRes, dRes, zRes, lRes] = await Promise.all([
          listBranches(selectedCompany._id).catch(() => ({ data: [] })),
          branchGroupsApi.listByCompany(selectedCompany._id).catch(() => ({ groups: [] })),
          accountBranchMappingsApi.listDivisions(selectedCompany._id).catch(() => ({ data: [] })),
          accountBranchMappingsApi.listZones(selectedCompany._id).catch(() => ({ data: [] })),
          listLedgers(selectedCompany._id, { limit: 1000, isActive: true }).catch(() => ({ data: [] })),
        ]);

        const rawB = bRes?.data || bRes || [];
        setBranches(Array.isArray(rawB) ? rawB : []);

        const rawBG = bgRes?.groups || bgRes?.data || [];
        setBranchGroups(Array.isArray(rawBG) ? rawBG : []);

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

  // Filtered party ledgers based on active ageingType and subLedgerScope
  const filteredParties = useMemo(() => {
    const allScope = ageingType === 'receivable' ? 'customer' : 'vendor';
    const wanted = subLedgerScope === 'all' ? allScope : subLedgerScope;
    return ledgers.filter((l) => getPartyCategory(l) === wanted);
  }, [ledgers, ageingType, subLedgerScope]);

  // Execute Ageing Report Generation
  const handleGenerateReport = async (targetTab = 'consolidated') => {
    if (!selectedCompany?._id) return;
    try {
      setLoading(true);
      setError(null);

      const params = {
        viewMode: targetTab,
        subLedgerScope,
        ageingType,
        ageingBasis,
        billType,
        ageingFilter,
        asOfDate,
        branchId: selectedBranch,
        branchGroupId: selectedBranchGroup !== 'all' ? selectedBranchGroup : undefined,
        divisionId: selectedDivision,
        zoneId: selectedZone,
        branchwise,
        groupBy,
        consolidateMainBuyer,
        periods: intervals.join(','),
      };

      if (selectedPartyId !== 'all') {
        params.partyId = selectedPartyId;
      }

      const res = await getAgeingReport(selectedCompany._id, params);
      const data = res?.data || res || {};

      setReportResult(data);
      setActiveReportTab(targetTab);
      setViewMode('report');
      setCollapsedGroups({});
      setExpandedParties({});
    } catch (err) {
      console.error('Failed to generate ageing report:', err);
      setError(err.message || 'Failed to generate ageing report. Please verify inputs.');
    } finally {
      setLoading(false);
    }
  };

  const activePreset = useMemo(() => {
    for (const [key, list] of Object.entries(AGEING_PRESETS)) {
      if (list.length === intervals.length && list.every((v, idx) => intervals[idx] === v)) {
        return key;
      }
    }
    return 'custom';
  }, [intervals]);

  // Preset Intervals Setter
  const applyPresetIntervals = (preset) => {
    if (preset === 'custom') {
      customIntervalInputRef.current?.focus();
      return;
    }
    if (AGEING_PRESETS[preset]) {
      setIntervals([...AGEING_PRESETS[preset]]);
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

  const togglePartyExpand = (partyId) => {
    setExpandedParties((prev) => ({
      ...prev,
      [partyId]: !prev[partyId],
    }));
  };

  const toggleGroupCollapse = (grpName) => {
    setCollapsedGroups((prev) => ({
      ...prev,
      [grpName]: !prev[grpName],
    }));
  };

  // Drill down from Consolidated View to Detailed View for a single party
  const handleDrilldownParty = (partyId) => {
    setSelectedPartyId(partyId);
    setActiveReportTab('detailed');
  };

  // Filter Consolidated Summaries by search term
  const displayedPartySummaries = useMemo(() => {
    if (!reportResult?.partySummaries) return [];
    if (!detailSearch.trim()) return reportResult.partySummaries;
    const term = detailSearch.toLowerCase();
    return reportResult.partySummaries.filter(
      (p) =>
        p.partyName?.toLowerCase().includes(term) ||
        p.partyCode?.toLowerCase().includes(term) ||
        p.controlAccount?.toLowerCase().includes(term) ||
        p.branchName?.toLowerCase().includes(term)
    );
  }, [reportResult, detailSearch]);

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

  // Export to Excel (.xlsx) using SheetJS with dual sheets (Consolidated + Detailed)
  const handleExportExcel = () => {
    if (!reportResult) return;
    const isRec = ageingType === 'receivable';
    const filename = `${isRec ? 'Receivable' : 'Payable'}_Ageing_Report_${asOfDate}.xlsx`;
    const wb = XLSX.utils.book_new();

    const bucketLabels = (reportResult.buckets || []).map((b) => `${b.label} (₹)`);

    // Sheet 1: Consolidated Ageing Summary
    const wsConsolidatedData = [
      [selectedCompany?.name || 'FIDS Accounting ERP'],
      [`${isRec ? 'Receivable' : 'Payable'} Consolidated Ageing Report`],
      [`As On Date: ${asOfDate}`, `Ageing Basis: ${ageingBasis === 'due_date' ? 'Due Date' : 'Min Date'}`, `Sub-Ledger: ${subLedgerScope.toUpperCase()}`],
      [],
      [
        'S.No',
        'A/c Code',
        'A/c Name',
        'Category',
        'Control A/c',
        'Branch',
        'Total Billed (₹)',
        'Total Settled (₹)',
        'Gross Pending (₹)',
        'Advances (₹)',
        'Net Outstanding (₹)',
        ...bucketLabels,
        'GL Balance (₹)',
        'GL Parity',
      ],
    ];

    (reportResult.partySummaries || []).forEach((p, idx) => {
      const bucketVals = (reportResult.buckets || []).map((bkt) => p.bucketTotals?.[bkt.key] || 0);
      wsConsolidatedData.push([
        idx + 1,
        p.partyCode || '',
        p.partyName || '',
        (p.subLedgerCategory || '').toUpperCase(),
        p.controlAccount || '',
        p.branchName || '',
        p.totalBilled || 0,
        p.totalAllocated || 0,
        p.totalPending || 0,
        p.totalAdvances || 0,
        p.netOutstanding || 0,
        ...bucketVals,
        p.ledgerBalance || 0,
        p.variance === 0 ? 'Balanced' : `Diff: ${p.variance}`,
      ]);
    });

    const grandBucketVals = (reportResult.buckets || []).map((bkt) => reportResult.grandTotals?.bucketTotals?.[bkt.key] || 0);
    wsConsolidatedData.push([
      '',
      '',
      'GRAND TOTAL',
      '',
      '',
      '',
      reportResult.grandTotals?.totalBilled || 0,
      reportResult.grandTotals?.totalAllocated || 0,
      reportResult.grandTotals?.totalPending || 0,
      reportResult.grandTotals?.totalAdvances || 0,
      reportResult.grandTotals?.netOutstanding || 0,
      ...grandBucketVals,
      reportResult.grandTotals?.totalLedgerBalance || 0,
      reportResult.grandTotals?.reconciliationVariance === 0 ? 'Balanced' : `Diff: ${reportResult.grandTotals?.reconciliationVariance}`,
    ]);

    const ws1 = XLSX.utils.aoa_to_sheet(wsConsolidatedData);
    XLSX.utils.book_append_sheet(wb, ws1, 'Consolidated Summary');

    // Sheet 2: Detailed Bills & Advances
    const wsDetailedData = [
      [selectedCompany?.name || 'FIDS Accounting ERP'],
      [`${isRec ? 'Receivable' : 'Payable'} Detailed Ageing Register`],
      [`As On Date: ${asOfDate}`, `Ageing Basis: ${ageingBasis === 'due_date' ? 'Due Date' : 'Min Date'}`],
      [],
      [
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
      ],
    ];

    for (const grp of reportResult.groupedData || []) {
      wsDetailedData.push([`>> ${grp.groupType}: ${grp.groupName}`]);
      for (const b of grp.bills || []) {
        const bucketVals = (reportResult.buckets || []).map((bkt) => b.bucketValues?.[bkt.key] || 0);
        wsDetailedData.push([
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
    }

    const ws2 = XLSX.utils.aoa_to_sheet(wsDetailedData);
    XLSX.utils.book_append_sheet(wb, ws2, 'Detailed Bills');

    XLSX.writeFile(wb, filename);
  };

  // Reset Filters to defaults
  const handleResetFilters = () => {
    setSelectedBranch('all');
    setSelectedBranchGroup('all');
    setSelectedDivision('all');
    setSelectedZone('all');
    setBranchwise(false);
    setSubLedgerScope('all');
    setAgeingBasis('due_date');
    setBillType('all');
    setAgeingFilter('all');
    setAsOfDate(todayInput());
    setSelectedPartyId('all');
    setGroupBy('party');
    setIntervals([7, 15, 30, 90, 180, 365, 700, 1095]);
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
                Consolidated &amp; Detailed Bill-Wise Ageing Analysis
              </p>
            </div>
          </div>
        </div>

        {/* Top Type Switcher & Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
          {/* Receivable vs Payable Switcher */}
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
              Receivables (Dr)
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
              Payables (Cr)
            </button>
          </div>

          {viewMode === 'report' && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setViewMode('register')}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem' }}
            >
              <Filter size={14} />
              <span>Modify Filters</span>
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} style={{ marginBottom: '1rem' }} />}

      {/* ========================================================================= */}
      {/* STAGE A: AGEING REGISTER / FILTER CONFIGURATION VIEW                     */}
      {/* ========================================================================= */}
      {viewMode === 'register' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Main Filter Grid Card */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '1.25rem',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1.25rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.65rem' }}>
              <Sliders size={16} style={{ color: '#0284c7' }} />
              <h2 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 600, color: '#1e293b' }}>
                Report Parameters & Organizational Scope
              </h2>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              {/* As On Date */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  As On Date *
                </label>
                <input
                  type="date"
                  className="form-control"
                  value={asOfDate}
                  onChange={(e) => setAsOfDate(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                />
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Point-in-time calculation strictly up to this calendar day
                </span>
              </div>

              {/* Sub-Ledger Scope Selector */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Sub-Ledger Scope
                </label>
                <select
                  className="form-control"
                  value={subLedgerScope}
                  onChange={(e) => setSubLedgerScope(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="all">All Sub-Ledgers (Combined)</option>
                  <option value="customer">Buyers / Customers (Debtors)</option>
                  <option value="vendor">Suppliers / Vendors (Creditors)</option>
                  <option value="employee">Staff / Employees (Advances & Loans)</option>
                  <option value="member">Members (Cooperative / Club / Shareholder)</option>
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Coverage across Customers, Vendors, Staff, or Members
                </span>
              </div>

              {/* Ageing Based On */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Ageing Based On
                </label>
                <select
                  className="form-control"
                  value={ageingBasis}
                  onChange={(e) => setAgeingBasis(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="due_date">Due Date (Credit Terms Compliance)</option>
                  <option value="min_date">Min Date (Earliest Doc Cycle Duration)</option>
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  {ageingBasis === 'due_date'
                    ? 'Evaluates days beyond agreed credit period'
                    : 'Evaluates total duration capital is tied up from earliest invoice date'}
                </span>
              </div>

              {/* Bill Type Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Bill Type
                </label>
                <select
                  className="form-control"
                  value={billType}
                  onChange={(e) => setBillType(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="all">All (Net Invoices - Adjustments)</option>
                  <option value="debit">Debit Transactions Only</option>
                  <option value="credit">Credit Transactions Only</option>
                </select>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  {ageingType === 'receivable' ? 'Invoices are Dr; Credit Notes are Cr' : 'Invoices are Cr; Debit Notes are Dr'}
                </span>
              </div>

              {/* Ageing Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Ageing Filter
                </label>
                <select
                  className="form-control"
                  value={ageingFilter}
                  onChange={(e) => setAgeingFilter(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="all">All Open Bills</option>
                  <option value="due_overdue">Due + Overdue (Age &ge; 0)</option>
                  <option value="overdue">Overdue Only (Age &gt; 0)</option>
                  <option value="due">Due Today Only (Age = 0)</option>
                  <option value="undue">Undue / Current (Within Credit Period)</option>
                </select>
              </div>

              {/* Specific Party Selector */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Party Account
                </label>
                <select
                  className="form-control"
                  value={selectedPartyId}
                  onChange={(e) => setSelectedPartyId(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="all">All Party Accounts</option>
                  {filteredParties.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} ({p.code || 'NO-CODE'})
                    </option>
                  ))}
                </select>
              </div>

              {/* Branch Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Branch
                </label>
                <select
                  className="form-control"
                  value={selectedBranch}
                  onChange={(e) => setSelectedBranch(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="all">All Branches (Consolidated)</option>
                  {branches.map((b) => (
                    <option key={b._id} value={b._id}>
                      {b.name} ({b.code})
                    </option>
                  ))}
                </select>
              </div>

              {/* Branch Group Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Branch Group
                </label>
                <select
                  className="form-control"
                  value={selectedBranchGroup}
                  onChange={(e) => setSelectedBranchGroup(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="all">All Groups</option>
                  {branchGroups.map((g) => (
                    <option key={g._id} value={g._id}>
                      {g.name} {g.code ? `(${g.code})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Grouping Filter */}
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '0.35rem' }}>
                  Grouping Option
                </label>
                <select
                  className="form-control"
                  value={groupBy}
                  onChange={(e) => setGroupBy(e.target.value)}
                  style={{ width: '100%', fontSize: '0.85rem' }}
                >
                  <option value="party">Party (Customer / Vendor / Staff / Member)</option>
                  <option value="sub_ledger">Sub-Ledger Category</option>
                  <option value="control_account">Control Account (Sundry Debtors / Creditors)</option>
                  <option value="branch">Branch</option>
                  <option value="all">Flat List (All Open Records)</option>
                </select>
              </div>
            </div>

            {/* Buyer Hierarchy Consolidation Option (For Receivables) */}
            {ageingType === 'receivable' && (
              <div
                style={{
                  marginTop: '1rem',
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 6,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.82rem', fontWeight: 600, color: '#1e293b' }}>
                  <input
                    type="checkbox"
                    checked={consolidateMainBuyer}
                    onChange={(e) => setConsolidateMainBuyer(e.target.checked)}
                    style={{ width: 16, height: 16, accentColor: '#0284c7' }}
                  />
                  <span>Consolidate Sub-Buyers under Main Buyer (Parent Grouping)</span>
                </label>
                <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Roll up retail counters, plants & traders under Main Buyer for group-level ageing analysis
                </span>
              </div>
            )}
          </div>

          {/* Configurable Ageing Slabs Configurator */}
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              padding: '1.25rem',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.65rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Clock size={16} style={{ color: '#059669' }} />
                <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 600, color: '#1e293b' }}>
                  Configurable Ageing Slabs & Intervals ({intervals.length + (ageingBasis === 'due_date' ? 2 : 1)} Buckets)
                </h3>
              </div>

              {/* Preset Buttons */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>Presets:</span>
                {[
                  { key: 'standard', label: 'Standard' },
                  { key: 'short_term', label: 'Short Term' },
                  { key: 'long_term', label: 'Long Term' },
                  { key: 'quarterly', label: 'Quarterly' },
                  { key: 'custom', label: 'Custom' },
                ].map((preset) => {
                  const isSelected = activePreset === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => applyPresetIntervals(preset.key)}
                      aria-pressed={isSelected}
                      style={{
                        padding: '0.22rem 0.65rem',
                        fontSize: '0.75rem',
                        fontWeight: isSelected ? 700 : 500,
                        color: isSelected ? '#0369a1' : '#475569',
                        backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                        borderColor: isSelected ? '#7dd3fc' : '#cbd5e1',
                      }}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <p style={{ fontSize: '0.78rem', color: '#64748b', marginBottom: '0.85rem' }}>
              Configurable cutoffs generate mutually exclusive non-overlapping slabs covering short-term, medium-term, and long-term (3+ years) overdue debt.
            </p>

            {/* Interval Tags */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              {ageingBasis === 'due_date' && (
                <div style={{ padding: '0.3rem 0.65rem', background: '#dcfce7', color: '#15803d', borderRadius: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                  Undue / Current (&lt; 0 Days)
                </div>
              )}

              {intervals.map((val, idx) => {
                const prev = idx === 0 ? 0 : intervals[idx - 1] + 1;
                return (
                  <div
                    key={val}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      background: '#f1f5f9',
                      border: '1px solid #cbd5e1',
                      padding: '0.3rem 0.65rem',
                      borderRadius: '4px',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: '#334155',
                    }}
                  >
                    <span>{prev} - {val} Days</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveInterval(val)}
                      title="Remove slab"
                      style={{ border: 'none', background: 'transparent', color: '#94a3b8', cursor: 'pointer', padding: 0, fontSize: '0.9rem', lineHeight: 1 }}
                    >
                      &times;
                    </button>
                  </div>
                );
              })}

              <div style={{ padding: '0.3rem 0.65rem', background: '#fee2e2', color: '#b91c1c', borderRadius: '4px', fontSize: '0.78rem', fontWeight: 600 }}>
                &gt; {intervals[intervals.length - 1]} Days (Long Term)
              </div>
            </div>

            {/* Custom Interval Input */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', maxWidth: '340px' }}>
              <input
                ref={customIntervalInputRef}
                type="number"
                className="form-control"
                placeholder="Add custom day cutoff (e.g. 120)"
                value={customIntervalInput}
                onChange={(e) => setCustomIntervalInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomInterval();
                  }
                }}
                style={{ fontSize: '0.82rem' }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAddCustomInterval}
                style={{ fontSize: '0.8rem', whiteSpace: 'nowrap' }}
              >
                + Add Slab
              </button>
            </div>
          </div>

          {/* Action Bar: Generate Reports */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              background: '#ffffff',
              padding: '1rem 1.25rem',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleResetFilters}
              style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem' }}
            >
              <RotateCcw size={14} />
              <span>Reset Defaults</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleGenerateReport('detailed')}
                disabled={loading}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.85rem', fontWeight: 600 }}
              >
                <FileText size={15} />
                <span>Generate Detailed View</span>
              </button>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => handleGenerateReport('consolidated')}
                disabled={loading}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.88rem', fontWeight: 600, padding: '0.55rem 1.25rem' }}
              >
                <TrendingUp size={15} />
                <span>Generate Consolidated View</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* STAGE B: REPORT VIEW (CONSOLIDATED OR DETAILED)                          */}
      {/* ========================================================================= */}
      {viewMode === 'report' && reportResult && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {/* Action Ribbon & View Mode Switcher */}
          <div
            style={{
              backgroundColor: '#ffffff',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              border: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
            }}
          >
            {/* View Mode Toggle */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ display: 'flex', background: '#f1f5f9', padding: '0.2rem', borderRadius: '6px' }}>
                <button
                  type="button"
                  onClick={() => setActiveReportTab('consolidated')}
                  style={{
                    border: 'none',
                    padding: '0.35rem 0.95rem',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    cursor: 'pointer',
                    background: activeReportTab === 'consolidated' ? '#ffffff' : 'transparent',
                    color: activeReportTab === 'consolidated' ? '#0f172a' : '#64748b',
                    boxShadow: activeReportTab === 'consolidated' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  Consolidated View (Summary)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveReportTab('detailed')}
                  style={{
                    border: 'none',
                    padding: '0.35rem 0.95rem',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    borderRadius: '4px',
                    cursor: 'pointer',
                    background: activeReportTab === 'detailed' ? '#ffffff' : 'transparent',
                    color: activeReportTab === 'detailed' ? '#0f172a' : '#64748b',
                    boxShadow: activeReportTab === 'detailed' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  Detailed View (Bill-wise)
                </button>
              </div>

              {/* Search Box */}
              <div style={{ position: 'relative', width: '220px' }}>
                <Search size={14} style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                <input
                  type="text"
                  placeholder="Filter records..."
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  style={{ width: '100%', paddingLeft: '2rem', paddingRight: '0.5rem', height: '32px', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                />
              </div>
            </div>

            {/* Actions: Refresh, Excel Export, Print */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => handleGenerateReport(activeReportTab)}
                title="Refresh Report"
                style={{ padding: '0.45rem', display: 'flex', alignItems: 'center' }}
              >
                <RefreshCw size={14} className={loading ? 'spin' : ''} />
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleExportExcel}
                style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.82rem' }}
              >
                <Download size={14} />
                <span>Export Excel</span>
              </button>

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

          {/* VIEW TAB 1: CONSOLIDATED AGEING REPORT */}
          {activeReportTab === 'consolidated' && (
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
                      <th style={{ padding: '0.65rem 0.5rem', width: '30px' }}></th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, whiteSpace: 'nowrap' }}>A/c Code</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, minWidth: '160px' }}>Party / Account Name</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, whiteSpace: 'nowrap' }}>Category</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, minWidth: '130px' }}>Control Account</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700 }}>Branch</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap' }}>Total Billed (₹)</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap' }}>Settled (₹)</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', color: '#0284c7' }}>Gross Pending (₹)</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', color: '#d97706' }}>Advances (₹)</th>
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', color: '#b91c1c' }}>Net Due (₹)</th>

                      {/* Dynamic Slabs */}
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
                      <th style={{ padding: '0.65rem 0.5rem', fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap' }}>GL Balance</th>
                    </tr>
                  </thead>

                  <tbody>
                    {displayedPartySummaries.length === 0 ? (
                      <tr>
                        <td colSpan={13 + (reportResult.buckets?.length || 0)} style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
                          No party records match the selected parameters.
                        </td>
                      </tr>
                    ) : (
                      displayedPartySummaries.map((p, idx) => {
                        const isExpanded = expandedParties[p.partyId];
                        return (
                          <React.Fragment key={p.partyId || idx}>
                            <tr
                              style={{
                                borderBottom: '1px solid #f1f5f9',
                                backgroundColor: idx % 2 === 0 ? '#ffffff' : '#fafafa',
                              }}
                            >
                              {/* Expand Chevron */}
                              <td style={{ padding: '0.55rem 0.4rem', textAlign: 'center' }}>
                                {(p.bills || []).length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => togglePartyExpand(p.partyId)}
                                    title="Expand underlying open bills inline"
                                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: '#64748b' }}
                                  >
                                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                  </button>
                                )}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', fontFamily: 'monospace', fontWeight: 600 }}>
                                <button
                                  type="button"
                                  onClick={() => handleDrilldownParty(p.partyId)}
                                  title="Drill down into Detailed View for this party"
                                  style={{ border: 'none', background: 'transparent', color: '#0284c7', textDecoration: 'underline', cursor: 'pointer', padding: 0, fontWeight: 600 }}
                                >
                                  {p.partyCode || '-'}
                                </button>
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600, color: '#0f172a' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    onClick={() => handleDrilldownParty(p.partyId)}
                                    title="Drill down into Detailed View for this party"
                                    style={{ border: 'none', background: 'transparent', color: 'inherit', textAlign: 'left', cursor: 'pointer', padding: 0, fontWeight: 600 }}
                                  >
                                    {p.partyName}
                                  </button>
                                  {p.isMainBuyer && (
                                    <span
                                      style={{
                                        fontSize: '0.68rem',
                                        fontWeight: 700,
                                        backgroundColor: '#eff6ff',
                                        color: '#1d4ed8',
                                        border: '1px solid #bfdbfe',
                                        padding: '1px 5px',
                                        borderRadius: 4,
                                      }}
                                    >
                                      Main Buyer
                                    </span>
                                  )}
                                  {p.territory && (
                                    <span style={{ fontSize: '0.68rem', color: '#64748b' }}>({p.territory})</span>
                                  )}
                                </div>
                                {p.billsCount > 0 && (
                                  <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 400 }}>
                                    ({p.billsCount} bills {p.subBuyers?.length > 0 ? `• ${p.subBuyers.length} sub-buyers consolidated` : ''})
                                  </span>
                                )}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', fontSize: '0.72rem', textTransform: 'capitalize', color: '#475569' }}>
                                {p.subLedgerCategory || 'General'}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', color: '#475569', fontSize: '0.75rem' }}>
                                {p.controlAccount}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', color: '#64748b', fontSize: '0.75rem' }}>
                                {p.branchName}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                                ₹{formatINR(p.totalBilled)}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>
                                ₹{formatINR(p.totalAllocated)}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                                ₹{formatINR(p.totalPending)}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#d97706' }}>
                                ₹{formatINR(p.totalAdvances)}
                              </td>

                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#b91c1c' }}>
                                ₹{formatINR(p.netOutstanding)}
                              </td>

                              {/* Dynamic Bucket Values */}
                              {(reportResult.buckets || []).map((b) => (
                                <td
                                  key={b.key}
                                  style={{
                                    padding: '0.55rem 0.5rem',
                                    textAlign: 'right',
                                    fontFamily: 'monospace',
                                    backgroundColor: b.isUndue ? '#f0fdf4' : undefined,
                                    color: (p.bucketTotals?.[b.key] || 0) > 0 ? (b.isUndue ? '#166534' : '#0f172a') : '#94a3b8',
                                  }}
                                >
                                  ₹{formatINR(p.bucketTotals?.[b.key] || 0)}
                                </td>
                              ))}

                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#334155' }}>
                                ₹{formatINR(p.ledgerBalance)}
                              </td>
                            </tr>

                            {/* Inline Expanded Bill Breakdown */}
                            {isExpanded && (
                              <tr style={{ backgroundColor: '#f8fafc' }}>
                                <td colSpan={13 + (reportResult.buckets?.length || 0)} style={{ padding: '0.75rem 1.25rem' }}>
                                  <div style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '6px', padding: '0.65rem' }}>
                                    {/* Consolidated Sub-Buyers Breakdown Table */}
                                    {p.subBuyers && p.subBuyers.length > 0 && (
                                      <div style={{ marginBottom: '0.75rem', paddingBottom: '0.75rem', borderBottom: '1px solid #e2e8f0' }}>
                                        <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e40af', marginBottom: '0.4rem' }}>
                                          Consolidated Sub-Buyers Breakdown ({p.subBuyers.length})
                                        </div>
                                        <table style={{ width: '100%', fontSize: '0.74rem', borderCollapse: 'collapse', backgroundColor: '#eff6ff', borderRadius: 4 }}>
                                          <thead>
                                            <tr style={{ borderBottom: '1px solid #bfdbfe', color: '#1e40af' }}>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Sub-Buyer</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Classification</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Territory</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'center' }}>Bills</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'right' }}>Pending (₹)</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'right' }}>Advance (₹)</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'right' }}>Net Due (₹)</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {p.subBuyers.map((sb, sbIdx) => (
                                              <tr key={sbIdx} style={{ borderBottom: '1px solid #dbeafe' }}>
                                                <td style={{ padding: '0.35rem', fontWeight: 600, color: '#1e3a8a' }}>{sb.partyName} ({sb.partyCode || 'No Code'})</td>
                                                <td style={{ padding: '0.35rem' }}>{sb.subBuyerType || 'Sub-Buyer'}</td>
                                                <td style={{ padding: '0.35rem', color: '#64748b' }}>{sb.territory || '-'}</td>
                                                <td style={{ padding: '0.35rem', textAlign: 'center' }}>{sb.billsCount}</td>
                                                <td style={{ padding: '0.35rem', textAlign: 'right', fontWeight: 600 }}>₹{formatINR(sb.totalPending)}</td>
                                                <td style={{ padding: '0.35rem', textAlign: 'right', color: '#15803d' }}>₹{formatINR(sb.totalAdvances)}</td>
                                                <td style={{ padding: '0.35rem', textAlign: 'right', fontWeight: 700, color: '#1d4ed8' }}>₹{formatINR(sb.netOutstanding)}</td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    )}

                                    <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.4rem' }}>
                                      Underlying Open Bills for {p.partyName}
                                    </div>
                                    <table style={{ width: '100%', fontSize: '0.74rem', borderCollapse: 'collapse' }}>
                                      <thead>
                                        <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                                          <th style={{ padding: '0.35rem', textAlign: 'left' }}>Doc No</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'left' }}>Doc Date</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'left' }}>Ref No</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'left' }}>Due Date</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'right' }}>Bill Amt</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'right' }}>Allocated</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'right' }}>Pending</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'center' }}>Age</th>
                                          <th style={{ padding: '0.35rem', textAlign: 'center' }}>Status</th>
                                        </tr>
                                      </thead>
                                      <tbody>
                                        {(p.bills || []).map((bill) => (
                                          <tr key={bill.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                            <td style={{ padding: '0.35rem', fontWeight: 600 }}>
                                              {bill.voucherId ? (
                                                <button
                                                  type="button"
                                                  onClick={() => setDrilldownVoucherId(bill.voucherId)}
                                                  style={{ border: 'none', background: 'transparent', color: '#0284c7', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                                                >
                                                  {bill.docNumber}
                                                </button>
                                              ) : (
                                                bill.docNumber
                                              )}
                                            </td>
                                            <td style={{ padding: '0.35rem' }}>{formatDate(bill.docDate)}</td>
                                            <td style={{ padding: '0.35rem' }}>{bill.refNumber}</td>
                                            <td style={{ padding: '0.35rem' }}>{formatDate(bill.dueDate)}</td>
                                            <td style={{ padding: '0.35rem', textAlign: 'right', fontFamily: 'monospace' }}>₹{formatINR(bill.billAmount)}</td>
                                            <td style={{ padding: '0.35rem', textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>₹{formatINR(bill.allocatedAmount)}</td>
                                            <td style={{ padding: '0.35rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>₹{formatINR(bill.pendingAmount)}</td>
                                            <td style={{ padding: '0.35rem', textAlign: 'center', fontFamily: 'monospace' }}>{bill.ageDays}d</td>
                                            <td style={{ padding: '0.35rem', textAlign: 'center' }}>
                                              <span style={{ padding: '0.15rem 0.4rem', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 600, background: bill.ageDays > 0 ? '#fee2e2' : '#f0fdf4', color: bill.ageDays > 0 ? '#b91c1c' : '#15803d' }}>
                                                {bill.status}
                                              </span>
                                              {bill.isPaymentHold && (
                                                <span
                                                  style={{
                                                    marginLeft: 4,
                                                    padding: '0.15rem 0.4rem',
                                                    borderRadius: '4px',
                                                    fontSize: '0.65rem',
                                                    fontWeight: 700,
                                                    backgroundColor: '#991b1b',
                                                    color: '#ffffff',
                                                  }}
                                                  title={`On Hold: ${bill.holdReason || 'Disputed'}`}
                                                >
                                                  HOLD
                                                </span>
                                              )}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>

                  {/* Grand Totals */}
                  {reportResult.grandTotals && (
                    <tfoot>
                      <tr style={{ backgroundColor: '#0f172a', color: '#ffffff', fontWeight: 700 }}>
                        <td colSpan={6} style={{ padding: '0.65rem 0.5rem', textAlign: 'right' }}>
                          GRAND TOTAL ({displayedPartySummaries.length} Parties):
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
                        <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#fbbf24' }}>
                          ₹{formatINR(reportResult.grandTotals?.totalAdvances)}
                        </td>
                        <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#f87171' }}>
                          ₹{formatINR(reportResult.grandTotals?.netOutstanding)}
                        </td>

                        {(reportResult.buckets || []).map((b) => (
                          <td
                            key={b.key}
                            style={{
                              padding: '0.65rem 0.5rem',
                              textAlign: 'right',
                              fontFamily: 'monospace',
                              color: b.isUndue ? '#4ade80' : '#ffffff',
                            }}
                          >
                            ₹{formatINR(reportResult.grandTotals?.bucketTotals?.[b.key] || 0)}
                          </td>
                        ))}

                        <td style={{ padding: '0.65rem 0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                          ₹{formatINR(reportResult.grandTotals?.totalLedgerBalance)}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

          {/* VIEW TAB 2: DETAILED BILL-WISE REPORT */}
          {activeReportTab === 'detailed' && (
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

                      {/* Dynamic Slabs */}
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
                              }}
                            >
                              <td colSpan={10} style={{ padding: '0.55rem 0.65rem', color: '#1e293b' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                  {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                                  <span>{grp.groupType}: {grp.groupName}</span>
                                  <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 500 }}>
                                    ({(grp.bills || []).length} open records)
                                  </span>
                                </div>
                              </td>
                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#0284c7' }}>
                                ₹{formatINR(grp.totalPending)}
                              </td>
                              <td></td>
                              {(reportResult.buckets || []).map((b) => (
                                <td
                                  key={b.key}
                                  style={{
                                    padding: '0.55rem 0.5rem',
                                    textAlign: 'right',
                                    fontFamily: 'monospace',
                                    fontWeight: 700,
                                  }}
                                >
                                  ₹{formatINR(grp.bucketTotals?.[b.key] || 0)}
                                </td>
                              ))}
                            </tr>

                            {/* Detailed Bill Rows */}
                            {!isCollapsed &&
                              (grp.bills || []).map((b) => (
                                <tr
                                  key={b.id}
                                  style={{
                                    borderBottom: '1px solid #f1f5f9',
                                  }}
                                >
                                  <td style={{ padding: '0.55rem 0.5rem', fontFamily: 'monospace', color: '#475569' }}>
                                    {b.partyCode || '-'}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600, color: '#0f172a' }}>
                                    {b.partyName}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', color: '#64748b' }}>
                                    {b.branchName}
                                  </td>

                                  {/* Clickable Voucher Number Link */}
                                  <td style={{ padding: '0.55rem 0.5rem', fontWeight: 600 }}>
                                    {b.voucherId ? (
                                      <button
                                        type="button"
                                        onClick={() => setDrilldownVoucherId(b.voucherId)}
                                        title="Click to view underlying voucher in audit modal"
                                        style={{
                                          border: 'none',
                                          background: 'transparent',
                                          color: '#0284c7',
                                          textDecoration: 'underline',
                                          cursor: 'pointer',
                                          padding: 0,
                                          fontWeight: 600,
                                        }}
                                      >
                                        {b.docNumber}
                                      </button>
                                    ) : (
                                      <span style={{ color: '#64748b' }}>{b.docNumber}</span>
                                    )}
                                  </td>

                                  <td style={{ padding: '0.55rem 0.5rem', whiteSpace: 'nowrap' }}>
                                    {formatDate(b.docDate)}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', fontFamily: 'monospace' }}>
                                    {b.refNumber || '-'}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', whiteSpace: 'nowrap' }}>
                                    {formatDate(b.refDate)}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', whiteSpace: 'nowrap' }}>
                                    {formatDate(b.dueDate)}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace' }}>
                                    ₹{formatINR(b.billAmount)}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', color: '#059669' }}>
                                    ₹{formatINR(b.allocatedAmount)}
                                  </td>
                                  <td style={{ padding: '0.55rem 0.5rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0284c7' }}>
                                    ₹{formatINR(b.pendingAmount)}
                                  </td>

                                  <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                    <span
                                      style={{
                                        padding: '0.2rem 0.45rem',
                                        borderRadius: '4px',
                                        fontSize: '0.72rem',
                                        fontWeight: 600,
                                        background: b.ageDays > 0 ? '#fee2e2' : b.ageDays === 0 ? '#fef3c7' : '#f0fdf4',
                                        color: b.ageDays > 0 ? '#b91c1c' : b.ageDays === 0 ? '#b45309' : '#15803d',
                                      }}
                                    >
                                      {b.ageDays}d
                                    </span>
                                  </td>

                                  {/* Slabs */}
                                  {(reportResult.buckets || []).map((bkt) => (
                                    <td
                                      key={bkt.key}
                                      style={{
                                        padding: '0.55rem 0.5rem',
                                        textAlign: 'right',
                                        fontFamily: 'monospace',
                                        backgroundColor: bkt.isUndue ? '#f0fdf4' : undefined,
                                        color: (b.bucketValues?.[bkt.key] || 0) > 0 ? (bkt.isUndue ? '#166534' : '#0f172a') : '#cbd5e1',
                                      }}
                                    >
                                      {(b.bucketValues?.[bkt.key] || 0) > 0 ? `₹${formatINR(b.bucketValues[bkt.key])}` : '-'}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                          </React.Fragment>
                        );
                      })
                    )}
                  </tbody>

                  {/* Grand Totals */}
                  {reportResult.grandTotals && (
                    <tfoot>
                      <tr style={{ backgroundColor: '#0f172a', color: '#ffffff', fontWeight: 700 }}>
                        <td colSpan={8} style={{ padding: '0.65rem 0.5rem', textAlign: 'right' }}>
                          GRAND TOTAL ({reportResult.detailedBills?.length || 0} Open Bills):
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
                              color: b.isUndue ? '#4ade80' : '#ffffff',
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
          )}

          {/* Unadjusted Advances Section */}
          {(reportResult.advances || []).length > 0 && (
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '8px',
                border: '1px solid #fed7aa',
                boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
                overflow: 'hidden',
                marginTop: '0.5rem',
              }}
            >
              <div
                style={{
                  background: '#fff7ed',
                  padding: '0.65rem 1rem',
                  borderBottom: '1px solid #fed7aa',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: '#c2410c', fontWeight: 700, fontSize: '0.85rem' }}>
                  <AlertCircle size={15} />
                  <span>Unadjusted Advances & On-Account Settlements (As of {asOfDate})</span>
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#b45309', fontFamily: 'monospace' }}>
                  Total Advances: ₹{formatINR(reportResult.grandTotals?.totalAdvances)}
                </div>
              </div>

              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.78rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#fffbeb', borderBottom: '1px solid #fde68a', color: '#92400e' }}>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>Party Code</th>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>Party Name</th>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>Category</th>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>Voucher No.</th>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>Date</th>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>Reference</th>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700 }}>Type</th>
                      <th style={{ padding: '0.55rem 0.65rem', fontWeight: 700, textAlign: 'right' }}>Unadjusted Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(reportResult.advances || []).map((adv, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid #fef3c7' }}>
                        <td style={{ padding: '0.5rem 0.65rem', fontFamily: 'monospace' }}>{adv.partyCode || '-'}</td>
                        <td style={{ padding: '0.5rem 0.65rem', fontWeight: 600 }}>{adv.partyName}</td>
                        <td style={{ padding: '0.5rem 0.65rem', textTransform: 'capitalize', color: '#78350f' }}>{adv.subLedgerCategory || 'General'}</td>
                        <td style={{ padding: '0.5rem 0.65rem', fontWeight: 600 }}>
                          {adv.voucherId ? (
                            <button
                              type="button"
                              onClick={() => setDrilldownVoucherId(adv.voucherId)}
                              style={{ border: 'none', background: 'transparent', color: '#0284c7', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                            >
                              {adv.voucherNumber}
                            </button>
                          ) : (
                            adv.voucherNumber
                          )}
                        </td>
                        <td style={{ padding: '0.5rem 0.65rem' }}>{formatDate(adv.date)}</td>
                        <td style={{ padding: '0.5rem 0.65rem' }}>{adv.reference}</td>
                        <td style={{ padding: '0.5rem 0.65rem' }}>{adv.allocationType || 'On Account'}</td>
                        <td style={{ padding: '0.5rem 0.65rem', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#c2410c' }}>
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

      {/* Voucher Drilldown Inspection Modal */}
      {drilldownVoucherId && (
        <VoucherFormModal
          isOpen={true}
          voucherId={drilldownVoucherId}
          companyId={selectedCompany?._id}
          readOnly={true}
          onClose={() => setDrilldownVoucherId(null)}
          onSuccess={() => setDrilldownVoucherId(null)}
        />
      )}
    </div>
  );
}
