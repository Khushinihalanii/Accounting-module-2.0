import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import * as XLSX from 'xlsx';
import {
  Target,
  Users,
  Layers,
  Search,
  Filter,
  RotateCcw,
  RefreshCw,
  Printer,
  Download,
  Calendar,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  IndianRupee,
  Building2,
  FileText,
  AlertCircle,
  TrendingUp,
  Receipt,
  PieChart,
  Eye,
  Sliders,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { costCentresApi } from '../../api/costCentres.js';
import { costCategoriesApi } from '../../api/costCategories.js';
import { listBranches } from '../../api/branches.js';
import { listLedgers } from '../../api/ledgers.js';
import VoucherFormModal from '../accounting/VoucherFormModal.jsx';
import { todayInput } from '../../utils/localDate.js';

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

export default function CostCentreReportsPage() {
  const { selectedCompany } = useCompany();
  const { hasPermission } = useAuth();
  const companyId = selectedCompany?._id;
  const canExport = hasPermission('reports.export') || hasPermission('cost_centres.export');
  const canPrint = hasPermission('reports.print') || hasPermission('cost_centres.print');

  // Active View Tab: 'person_wise' | 'expense_head_wise'
  const [activeTab, setActiveTab] = useState('person_wise');

  // Filter States
  const [fromDate, setFromDate] = useState(() => {
    const now = new Date();
    // Default to start of current Indian financial year (April 1st)
    const currentYear = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    return `${currentYear}-04-01`;
  });
  const [toDate, setToDate] = useState(() => todayInput());
  const [selectedBranch, setSelectedBranch] = useState('all');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedCentre, setSelectedCentre] = useState('all');
  const [selectedLedger, setSelectedLedger] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  // Masters
  const [branches, setBranches] = useState([]);
  const [categories, setCategories] = useState([]);
  const [centres, setCentres] = useState([]);
  const [expenseLedgers, setExpenseLedgers] = useState([]);

  // Report Data
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Expand / Collapse state for cards and sub-tables
  const [expandedCards, setExpandedCards] = useState({});
  const [expandedSubHeads, setExpandedSubHeads] = useState({});

  // Drilldown voucher modal
  const [drilldownVoucherId, setDrilldownVoucherId] = useState(null);

  // Load masters for dropdowns
  useEffect(() => {
    if (!companyId) return;
    Promise.all([
      listBranches(companyId).catch(() => ({ data: [] })),
      costCategoriesApi.list(companyId).catch(() => ({ data: [] })),
      costCentresApi.list(companyId).catch(() => ({ data: [] })),
      listLedgers(companyId, { limit: 1000, isActive: true }).catch(() => ({ data: [] })),
    ]).then(([bRes, cRes, ccRes, lRes]) => {
      const bList = bRes?.branches || bRes?.data || bRes || [];
      setBranches(Array.isArray(bList) ? bList : []);

      const catList = cRes?.data?.categories || cRes?.categories || cRes?.data || [];
      setCategories(Array.isArray(catList) ? catList : []);

      const centreList = ccRes?.data?.centres || ccRes?.centres || ccRes?.data || [];
      setCentres(Array.isArray(centreList) ? centreList : []);

      const ledList = lRes?.data?.ledgers || lRes?.ledgers || lRes?.data || [];
      const expLed = Array.isArray(ledList)
        ? ledList.filter((l) => {
            const grpNature = (l.group?.nature || '').toLowerCase();
            const grpName = (l.group?.name || '').toLowerCase();
            return grpNature.includes('expense') || grpName.includes('expense');
          })
        : [];
      setExpenseLedgers(expLed);
    });
  }, [companyId]);

  // Fetch report data
  const fetchReport = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);
    try {
      const params = {};
      if (fromDate) params.fromDate = fromDate;
      if (toDate) params.toDate = toDate;
      if (selectedBranch !== 'all') params.branchId = selectedBranch;
      if (selectedCategory !== 'all') params.categoryId = selectedCategory;
      if (selectedCentre !== 'all') params.centreId = selectedCentre;
      if (selectedLedger !== 'all') params.ledgerId = selectedLedger;
      if (searchTerm.trim()) params.search = searchTerm.trim();

      const res = await costCentresApi.getBidirectionalReport(companyId, params);
      const data = res.data || res;
      setReportData(data);
    } catch (err) {
      setError(err.message || 'Failed to load Cost Centre report.');
    } finally {
      setLoading(false);
    }
  }, [companyId, fromDate, toDate, selectedBranch, selectedCategory, selectedCentre, selectedLedger, searchTerm]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  // Toggle card expansion
  const toggleCard = (id) => {
    setExpandedCards((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const toggleSubHead = (id) => {
    setExpandedSubHeads((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const expandAll = () => {
    const list = activeTab === 'person_wise' ? (reportData?.personWise || []) : (reportData?.expenseHeadWise || []);
    const newCards = {};
    list.forEach((item) => {
      const id = item.centreId || item.ledgerId;
      newCards[id] = true;
    });
    setExpandedCards(newCards);
  };

  const collapseAll = () => {
    setExpandedCards({});
    setExpandedSubHeads({});
  };

  // Export to Excel
  const handleExportExcel = () => {
    if (!reportData) return;
    const wb = XLSX.utils.book_new();

    if (activeTab === 'person_wise') {
      const rows = [
        ['Person / Cost Centre Wise Expenditure Report'],
        [`Company: ${selectedCompany?.name || ''}`],
        [`Period: ${fromDate} to ${toDate}`],
        [],
        ['Cost Centre Code', 'Cost Centre / Person Name', 'Category', 'Expense Head Code', 'Expense Head Name', 'Voucher No', 'Date', 'Branch', 'Amount (INR)', 'Narration'],
      ];

      (reportData.personWise || []).forEach((p) => {
        p.expenseHeads.forEach((eh) => {
          eh.vouchers.forEach((v) => {
            rows.push([
              p.centreCode || '',
              p.centreName,
              p.categoryName,
              eh.ledgerCode || '',
              eh.ledgerName,
              v.voucherNumber,
              formatDate(v.date),
              v.branchName || '',
              v.allocatedAmount,
              v.narration || '',
            ]);
          });
        });
      });

      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Person-Wise Report');
      XLSX.writeFile(wb, `CostCentre_PersonWise_${fromDate}_to_${toDate}.xlsx`);
    } else {
      const rows = [
        ['Expense Head Wise Cost Centre Report'],
        [`Company: ${selectedCompany?.name || ''}`],
        [`Period: ${fromDate} to ${toDate}`],
        [],
        ['Expense Head Code', 'Expense Head Name', 'Cost Centre Code', 'Cost Centre / Person Name', 'Category', 'Voucher No', 'Date', 'Branch', 'Amount (INR)', 'Narration'],
      ];

      (reportData.expenseHeadWise || []).forEach((h) => {
        h.costCentres.forEach((cc) => {
          cc.vouchers.forEach((v) => {
            rows.push([
              h.ledgerCode || '',
              h.ledgerName,
              cc.centreCode || '',
              cc.centreName,
              cc.categoryName,
              v.voucherNumber,
              formatDate(v.date),
              v.branchName || '',
              v.allocatedAmount,
              v.narration || '',
            ]);
          });
        });
      });

      const ws = XLSX.utils.aoa_to_sheet(rows);
      XLSX.utils.book_append_sheet(wb, ws, 'Expense-Head-Wise Report');
      XLSX.writeFile(wb, `CostCentre_ExpenseHeadWise_${fromDate}_to_${toDate}.xlsx`);
    }
  };

  const summary = reportData?.summary || {
    totalExpenditure: 0,
    activeCentresCount: 0,
    activeExpenseHeadsCount: 0,
    vouchersCount: 0,
  };

  return (
    <div className="page-container" style={{ padding: '1.5rem', maxWidth: '1600px', margin: '0 auto' }}>
      {/* Breadcrumbs */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', color: '#64748b', marginBottom: '0.75rem' }}>
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>Dashboard</Link>
        <ChevronRight size={14} />
        <span>Financial Reports</span>
        <ChevronRight size={14} />
        <Link to="/accounting/cost-centres" style={{ color: '#64748b', textDecoration: 'none' }}>Cost Centres</Link>
        <ChevronRight size={14} />
        <span style={{ color: '#0f172a', fontWeight: 600 }}>Bidirectional Cost Centre Reports</span>
      </div>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              color: '#2563eb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Target size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
              Bidirectional Cost Centre Reporting
            </h1>
            <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b' }}>
              Analyze expenditure person-wise (by employee / entity) or expense-head-wise (by account ledger) with voucher drill-downs
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {canExport && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleExportExcel}
              disabled={loading || !reportData}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
            >
              <Download size={14} /> Export Excel
            </button>
          )}
          {canPrint && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => window.print()}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem' }}
            >
              <Printer size={14} /> Print
            </button>
          )}
        </div>
      </div>

      {/* Primary View Mode Switcher Tabs */}
      <div
        style={{
          display: 'flex',
          backgroundColor: '#f1f5f9',
          padding: '4px',
          borderRadius: 8,
          marginBottom: '1.25rem',
          maxWidth: '560px',
        }}
      >
        <button
          type="button"
          onClick={() => setActiveTab('person_wise')}
          style={{
            flex: 1,
            padding: '0.6rem 1rem',
            border: 'none',
            borderRadius: 6,
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: activeTab === 'person_wise' ? '#ffffff' : 'transparent',
            color: activeTab === 'person_wise' ? '#2563eb' : '#64748b',
            boxShadow: activeTab === 'person_wise' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          <Users size={16} />
          <span>Person / Entity-Wise Report</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('expense_head_wise')}
          style={{
            flex: 1,
            padding: '0.6rem 1rem',
            border: 'none',
            borderRadius: 6,
            fontWeight: 700,
            fontSize: '0.82rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            backgroundColor: activeTab === 'expense_head_wise' ? '#ffffff' : 'transparent',
            color: activeTab === 'expense_head_wise' ? '#2563eb' : '#64748b',
            boxShadow: activeTab === 'expense_head_wise' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
          }}
        >
          <Receipt size={16} />
          <span>Expense Head-Wise Report</span>
        </button>
      </div>

      {/* Filter Card */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1.25rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
          marginBottom: '1.25rem',
        }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', alignItems: 'flex-end' }}>
          {/* From Date */}
          <div>
            <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="form-input"
              style={{ fontSize: '0.82rem' }}
            />
          </div>

          {/* To Date */}
          <div>
            <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="form-input"
              style={{ fontSize: '0.82rem' }}
            />
          </div>

          {/* Branch */}
          <div>
            <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Branch</label>
            <select
              value={selectedBranch}
              onChange={(e) => setSelectedBranch(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.82rem' }}
            >
              <option value="all">All Branches</option>
              {branches.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          {/* Category */}
          <div>
            <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Cost Category</label>
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.82rem' }}
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Cost Centre / Person Filter */}
          <div>
            <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Cost Centre / Person</label>
            <select
              value={selectedCentre}
              onChange={(e) => setSelectedCentre(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.82rem' }}
            >
              <option value="all">All Cost Centres</option>
              {centres.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.name} ({c.code || 'No Code'})
                </option>
              ))}
            </select>
          </div>

          {/* Expense Head Filter */}
          <div>
            <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Expense Head</label>
            <select
              value={selectedLedger}
              onChange={(e) => setSelectedLedger(e.target.value)}
              className="form-select"
              style={{ fontSize: '0.82rem' }}
            >
              <option value="all">All Expense Heads</option>
              {expenseLedgers.map((l) => (
                <option key={l._id} value={l._id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>

          {/* Search Bar */}
          <div>
            <label className="form-label" style={{ fontSize: '0.78rem', fontWeight: 600 }}>Search Text</label>
            <div style={{ position: 'relative' }}>
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search person, voucher, note..."
                className="form-input"
                style={{ fontSize: '0.82rem', paddingRight: '2rem' }}
              />
              <Search size={14} color="#94a3b8" style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)' }} />
            </div>
          </div>

          {/* Filter Reset */}
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setFromDate('2026-04-01');
                setToDate(todayInput());
                setSelectedBranch('all');
                setSelectedCategory('all');
                setSelectedCentre('all');
                setSelectedLedger('all');
                setSearchTerm('');
              }}
              style={{ width: '100%', fontSize: '0.82rem', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
            >
              <RotateCcw size={14} /> Reset
            </button>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Total Allocated Expenditure
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#dc2626', marginTop: 4 }}>
            ₹{formatINR(summary.totalExpenditure)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
            Across {summary.vouchersCount || 0} posted voucher(s)
          </div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Active Persons / Centres
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#2563eb', marginTop: 4 }}>
            {summary.activeCentresCount || 0}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
            Incurred expenditures in period
          </div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Active Expense Heads
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#059669', marginTop: 4 }}>
            {summary.activeExpenseHeadsCount || 0}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
            Unique ledger accounts debited
          </div>
        </div>

        <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
            Average Spend Per Centre
          </div>
          <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', marginTop: 4 }}>
            ₹{formatINR(summary.activeCentresCount > 0 ? summary.totalExpenditure / summary.activeCentresCount : 0)}
          </div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: 2 }}>
            Per active person/centre
          </div>
        </div>
      </div>

      {/* Expand / Collapse Quick Controls */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
          {activeTab === 'person_wise' ? 'Person / Entity-Wise Breakdown' : 'Expense Head-Wise Breakdown'}
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={expandAll}
            style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
          >
            Expand All
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={collapseAll}
            style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
          >
            Collapse All
          </button>
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div style={{ padding: '4rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
          <div className="spinner" style={{ width: 32, height: 32, margin: '0 auto 12px auto' }} />
          <div style={{ fontWeight: 600, color: '#334155' }}>Generating Cost Centre report...</div>
        </div>
      ) : activeTab === 'person_wise' ? (
        /* ==============================================================
           TAB 1: PERSON / ENTITY-WISE REPORT
           ============================================================== */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {(!reportData?.personWise || reportData.personWise.length === 0) ? (
            <div style={{ padding: '3rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', color: '#64748b' }}>
              No cost centre allocations found for the selected period and parameters.
            </div>
          ) : (
            reportData.personWise.map((person) => {
              const isCardOpen = expandedCards[person.centreId];
              return (
                <div
                  key={person.centreId}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    overflow: 'hidden',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
                  }}
                >
                  {/* Person Card Header */}
                  <div
                    onClick={() => toggleCard(person.centreId)}
                    style={{
                      padding: '0.85rem 1.25rem',
                      backgroundColor: '#f8fafc',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                      borderBottom: isCardOpen ? '1px solid #e2e8f0' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button type="button" style={{ background: 'none', border: 'none', padding: 0, color: '#64748b', cursor: 'pointer' }}>
                        {isCardOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </button>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
                            {person.centreName}
                          </span>
                          {person.centreCode && (
                            <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', backgroundColor: '#e2e8f0', padding: '1px 6px', borderRadius: 4 }}>
                              {person.centreCode}
                            </span>
                          )}
                          <span style={{ fontSize: '0.72rem', backgroundColor: '#eff6ff', color: '#2563eb', padding: '1px 6px', borderRadius: 4 }}>
                            {person.categoryName}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
                          {person.expenseHeads.length} expense head(s) booked
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#dc2626' }}>
                        ₹{formatINR(person.totalAmount)}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        Total Spent by Person
                      </div>
                    </div>
                  </div>

                  {/* Expense Heads Sub-Table */}
                  {isCardOpen && (
                    <div style={{ padding: '0.75rem 1.25rem' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', backgroundColor: '#f1f5f9' }}>
                            <th style={{ padding: '0.5rem', width: '30px' }}></th>
                            <th style={{ padding: '0.5rem', textAlign: 'left', fontWeight: 700 }}>Expense Head (Ledger)</th>
                            <th style={{ padding: '0.5rem', textAlign: 'center', fontWeight: 700 }}>Vouchers Count</th>
                            <th style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700 }}>Allocated Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {person.expenseHeads.map((eh) => {
                            const subKey = `${person.centreId}_${eh.ledgerId}`;
                            const isSubOpen = expandedSubHeads[subKey];

                            return (
                              <React.Fragment key={subKey}>
                                <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                                  <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => toggleSubHead(subKey)}
                                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#64748b' }}
                                    >
                                      {isSubOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                  </td>
                                  <td style={{ padding: '0.5rem', fontWeight: 600, color: '#0f172a' }}>
                                    {eh.ledgerName} {eh.ledgerCode ? `(${eh.ledgerCode})` : ''}
                                  </td>
                                  <td style={{ padding: '0.5rem', textAlign: 'center', color: '#64748b' }}>
                                    {eh.vouchers.length}
                                  </td>
                                  <td style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700, color: '#0284c7' }}>
                                    ₹{formatINR(eh.headTotalAmount)}
                                  </td>
                                </tr>

                                {/* Detailed Vouchers for this head under this person */}
                                {isSubOpen && (
                                  <tr style={{ backgroundColor: '#f8fafc' }}>
                                    <td colSpan={4} style={{ padding: '0.5rem 1rem' }}>
                                      <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '0.5rem' }}>
                                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                                          Transactions for {eh.ledgerName} by {person.centreName}
                                        </div>
                                        <table style={{ width: '100%', fontSize: '0.74rem', borderCollapse: 'collapse' }}>
                                          <thead>
                                            <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Voucher No</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Date</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Type</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Branch</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Narration</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'right' }}>Amount (₹)</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {eh.vouchers.map((v, vIdx) => (
                                              <tr key={vIdx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '0.35rem', fontWeight: 600 }}>
                                                  <button
                                                    type="button"
                                                    onClick={() => setDrilldownVoucherId(v.voucherId)}
                                                    style={{ border: 'none', background: 'transparent', color: '#0284c7', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                                                  >
                                                    {v.voucherNumber}
                                                  </button>
                                                </td>
                                                <td style={{ padding: '0.35rem', color: '#475569' }}>{formatDate(v.date)}</td>
                                                <td style={{ padding: '0.35rem', color: '#475569' }}>{v.voucherType}</td>
                                                <td style={{ padding: '0.35rem', color: '#64748b' }}>{v.branchName || '-'}</td>
                                                <td style={{ padding: '0.35rem', color: '#64748b', fontStyle: 'italic' }}>{v.narration || '-'}</td>
                                                <td style={{ padding: '0.35rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                                                  ₹{formatINR(v.allocatedAmount)}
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
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* ==============================================================
           TAB 2: EXPENSE HEAD-WISE REPORT
           ============================================================== */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          {(!reportData?.expenseHeadWise || reportData.expenseHeadWise.length === 0) ? (
            <div style={{ padding: '3rem 1rem', textAlign: 'center', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0', color: '#64748b' }}>
              No expense head allocations found for the selected period and parameters.
            </div>
          ) : (
            reportData.expenseHeadWise.map((head) => {
              const isCardOpen = expandedCards[head.ledgerId];
              return (
                <div
                  key={head.ledgerId}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    overflow: 'hidden',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.02)',
                  }}
                >
                  {/* Expense Head Card Header */}
                  <div
                    onClick={() => toggleCard(head.ledgerId)}
                    style={{
                      padding: '0.85rem 1.25rem',
                      backgroundColor: '#f8fafc',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                      borderBottom: isCardOpen ? '1px solid #e2e8f0' : 'none',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button type="button" style={{ background: 'none', border: 'none', padding: 0, color: '#64748b', cursor: 'pointer' }}>
                        {isCardOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                      </button>
                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#0f172a' }}>
                            {head.ledgerName}
                          </span>
                          {head.ledgerCode && (
                            <span style={{ fontFamily: 'monospace', fontSize: '0.72rem', backgroundColor: '#e2e8f0', padding: '1px 6px', borderRadius: 4 }}>
                              {head.ledgerCode}
                            </span>
                          )}
                          <span style={{ fontSize: '0.72rem', backgroundColor: '#f0fdf4', color: '#166534', padding: '1px 6px', borderRadius: 4 }}>
                            Expense Head
                          </span>
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>
                          Incurred across {head.costCentres.length} person(s) / cost centre(s)
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#dc2626' }}>
                        ₹{formatINR(head.totalAmount)}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                        Total Spent on this Head
                      </div>
                    </div>
                  </div>

                  {/* Cost Centres Sub-Table */}
                  {isCardOpen && (
                    <div style={{ padding: '0.75rem 1.25rem' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#475569', backgroundColor: '#f1f5f9' }}>
                            <th style={{ padding: '0.5rem', width: '30px' }}></th>
                            <th style={{ padding: '0.5rem', textAlign: 'left', fontWeight: 700 }}>Person / Cost Centre</th>
                            <th style={{ padding: '0.5rem', textAlign: 'left', fontWeight: 700 }}>Category</th>
                            <th style={{ padding: '0.5rem', textAlign: 'center', fontWeight: 700 }}>Vouchers Count</th>
                            <th style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700 }}>Allocated Amount</th>
                          </tr>
                        </thead>
                        <tbody>
                          {head.costCentres.map((cc) => {
                            const subKey = `${head.ledgerId}_${cc.centreId}`;
                            const isSubOpen = expandedSubHeads[subKey];

                            return (
                              <React.Fragment key={subKey}>
                                <tr style={{ borderBottom: '1px solid #f1f5f9' }}>
                                  <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                                    <button
                                      type="button"
                                      onClick={() => toggleSubHead(subKey)}
                                      style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: '#64748b' }}
                                    >
                                      {isSubOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                    </button>
                                  </td>
                                  <td style={{ padding: '0.5rem', fontWeight: 600, color: '#0f172a' }}>
                                    {cc.centreName} {cc.centreCode ? `(${cc.centreCode})` : ''}
                                  </td>
                                  <td style={{ padding: '0.5rem', color: '#64748b' }}>
                                    {cc.categoryName}
                                  </td>
                                  <td style={{ padding: '0.5rem', textAlign: 'center', color: '#64748b' }}>
                                    {cc.vouchers.length}
                                  </td>
                                  <td style={{ padding: '0.5rem', textAlign: 'right', fontWeight: 700, color: '#0284c7' }}>
                                    ₹{formatINR(cc.centreTotalAmount)}
                                  </td>
                                </tr>

                                {/* Detailed Vouchers for this person under this expense head */}
                                {isSubOpen && (
                                  <tr style={{ backgroundColor: '#f8fafc' }}>
                                    <td colSpan={5} style={{ padding: '0.5rem 1rem' }}>
                                      <div style={{ backgroundColor: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 6, padding: '0.5rem' }}>
                                        <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                                          Transactions for {head.ledgerName} by {cc.centreName}
                                        </div>
                                        <table style={{ width: '100%', fontSize: '0.74rem', borderCollapse: 'collapse' }}>
                                          <thead>
                                            <tr style={{ borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Voucher No</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Date</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Type</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Branch</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'left' }}>Narration</th>
                                              <th style={{ padding: '0.35rem', textAlign: 'right' }}>Amount (₹)</th>
                                            </tr>
                                          </thead>
                                          <tbody>
                                            {cc.vouchers.map((v, vIdx) => (
                                              <tr key={vIdx} style={{ borderBottom: '1px solid #f1f5f9' }}>
                                                <td style={{ padding: '0.35rem', fontWeight: 600 }}>
                                                  <button
                                                    type="button"
                                                    onClick={() => setDrilldownVoucherId(v.voucherId)}
                                                    style={{ border: 'none', background: 'transparent', color: '#0284c7', textDecoration: 'underline', cursor: 'pointer', padding: 0 }}
                                                  >
                                                    {v.voucherNumber}
                                                  </button>
                                                </td>
                                                <td style={{ padding: '0.35rem', color: '#475569' }}>{formatDate(v.date)}</td>
                                                <td style={{ padding: '0.35rem', color: '#475569' }}>{v.voucherType}</td>
                                                <td style={{ padding: '0.35rem', color: '#64748b' }}>{v.branchName || '-'}</td>
                                                <td style={{ padding: '0.35rem', color: '#64748b', fontStyle: 'italic' }}>{v.narration || '-'}</td>
                                                <td style={{ padding: '0.35rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                                                  ₹{formatINR(v.allocatedAmount)}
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
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Voucher Drilldown Modal */}
      {drilldownVoucherId && (
        <VoucherFormModal
          isOpen={Boolean(drilldownVoucherId)}
          onClose={() => setDrilldownVoucherId(null)}
          voucherId={drilldownVoucherId}
          readOnly={true}
        />
      )}
    </div>
  );
}
