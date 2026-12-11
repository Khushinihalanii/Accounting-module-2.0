import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Building2,
  Calendar,
  Clock,
  Coins,
  ArrowUpRight,
  ArrowDownRight,
  PlusCircle,
  CalendarDays,
  TrendingUp,
  TrendingDown,
  Scale,
  Wallet,
  RefreshCw,
  AlertCircle,
  BarChart3,
  FileText,
  Eye,
  Filter,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';
import { companiesApi } from '../api/companies.js';
import { groupsApi } from '../api/groups.js';
import { branchesApi } from '../api/branches.js';
import { usersApi } from '../api/users.js';
import { getDashboardSummary } from '../api/reports.js';
import { getVoucher } from '../api/vouchers.js';
import VoucherDisplayModal from './accounting/VoucherDisplayModal.jsx';
import { LoadingState } from '../components/common/Feedback.jsx';
import Badge from '../components/common/Badge.jsx';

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

function formatCurrency(val, symbol = '₹') {
  if (val === undefined || val === null || isNaN(Number(val))) return `${symbol} 0.00`;
  const num = Number(val);
  return `${symbol} ${Math.abs(num).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(date) {
  if (!date) return '-';
  const d = new Date(date);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const { companies, selectedCompany, loading: companyLoading } = useCompany();

  // Basic stats from previous version (preserved)
  const [stats, setStats] = useState({
    companiesCount: 0,
    groupsCount: 0,
    branchesCount: 0,
    usersCount: null,
  });

  const [lastEntryInfo, setLastEntryInfo] = useState({
    date: null,
    displayText: 'Loading...',
  });

  // Financial Dashboard State
  const [period, setPeriod] = useState('this_fy'); // 'this_month', 'this_quarter', 'this_fy', 'custom'
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [dashboardData, setDashboardData] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  // Chart View Tab ('all', 'bar', 'line')
  const [chartView, setChartView] = useState('all');
  const [hoveredBarIndex, setHoveredBarIndex] = useState(null);
  const [hoveredLineIndex, setHoveredLineIndex] = useState(null);

  // Voucher Detail Modal State
  const [selectedVoucher, setSelectedVoucher] = useState(null);
  const [displayModalOpen, setDisplayModalOpen] = useState(false);

  const canCreateCompany = hasPermission('companies.create');
  const canViewFinancialSummary =
    !isSuperAdmin && (hasPermission('reports.read') || hasPermission('ledgers.read'));
  const canViewLastEntry =
    !isSuperAdmin &&
    (hasPermission('reports.read') || hasPermission('vouchers.read') || hasPermission('ledgers.read'));

  // Load basic company counts & last entry (preserved functionality)
  useEffect(() => {
    let active = true;

    async function loadBasicData() {
      try {
        const canReadGroups = isSuperAdmin || hasPermission('groups.manage');
        const promises = [
          canReadGroups ? groupsApi.list().catch(() => ({ groups: [] })) : Promise.resolve({ groups: [] }),
        ];
        if (isSuperAdmin || hasPermission('users.read')) {
          promises.push(usersApi.list({ limit: 1 }).catch(() => ({ pagination: { total: 0 } })));
        }

        const [groupsRes, usersRes] = await Promise.all(promises);

        let branchesTotal = 0;
        if (
          selectedCompany &&
          !isSuperAdmin &&
          (hasPermission('branches.manage') || hasPermission('branches.read'))
        ) {
          const branchesRes = await branchesApi
            .listByCompany(selectedCompany._id)
            .catch(() => ({ branches: [] }));
          branchesTotal = branchesRes.branches?.length || 0;
        }

        if (active) {
          setStats({
            companiesCount: companies.length,
            groupsCount: groupsRes.groups?.length || 0,
            branchesCount: branchesTotal,
            usersCount: usersRes ? usersRes.pagination?.total : null,
          });
        }
      } catch (err) {
        console.error('Failed to load base dashboard data:', err);
      }
    }

    loadBasicData();
    return () => {
      active = false;
    };
  }, [companies, selectedCompany, isSuperAdmin, hasPermission]);

  // Load live last-entry-date for company operational users with access
  useEffect(() => {
    let active = true;
    if (isSuperAdmin || !selectedCompany || !canViewLastEntry) {
      setLastEntryInfo({
        date: null,
        displayText: isSuperAdmin
          ? 'Platform Scope'
          : !selectedCompany
            ? 'No company selected'
            : 'Scope Restricted',
      });
      return;
    }

    async function loadLastEntry() {
      try {
        const res = await companiesApi.getLastEntry(selectedCompany._id);
        if (active) {
          setLastEntryInfo({
            date: res.lastEntryDate,
            displayText: res.displayText || 'No entries yet',
            transaction: res.transaction,
          });
        }
      } catch {
        if (active) {
          setLastEntryInfo({ date: null, displayText: 'No entries yet' });
        }
      }
    }

    loadLastEntry();
    return () => {
      active = false;
    };
  }, [selectedCompany, isSuperAdmin, canViewLastEntry]);

  // Fetch live Dashboard Summary (KPIs, Charts, Receivables, Payables, Recent Transactions)
  const fetchSummary = useCallback(
    async (isManualRefresh = false) => {
      if (isSuperAdmin || !selectedCompany || !canViewFinancialSummary) {
        setDashboardData(null);
        setSummaryLoading(false);
        setSummaryError(null);
        return;
      }

      try {
        if (isManualRefresh) setRefreshing(true);
        else setSummaryLoading(true);

        setSummaryError(null);

        const params = { period };
        if (period === 'custom') {
          if (customFrom) params.customFrom = customFrom;
          if (customTo) params.customTo = customTo;
        }

        const res = await getDashboardSummary(selectedCompany._id, params);
        // apiRequest in client.js unwraps res.data, so payload can be res directly or res.data
        const payload = res?.data !== undefined ? res.data : res;

        if (payload && payload.kpi) {
          setDashboardData(payload);
          setSummaryError(null);
        } else {
          setDashboardData(null);
          setSummaryError(payload?.message || res?.message || 'Failed to fetch financial summary data.');
        }
      } catch (err) {
        console.error('Failed to fetch dashboard summary:', err);
        setDashboardData(null);
        setSummaryError(err.message || 'Unable to connect to financial reports server.');
      } finally {
        setSummaryLoading(false);
        setRefreshing(false);
      }
    },
    [selectedCompany, period, customFrom, customTo, isSuperAdmin, canViewFinancialSummary]
  );

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  // Open Voucher Detail Modal
  const handleViewVoucher = async (v) => {
    if (!selectedCompany || !v?.id) return;
    try {
      const res = await getVoucher(selectedCompany._id, v.id);
      setSelectedVoucher(res?.data?.voucher || res?.voucher || v);
    } catch {
      setSelectedVoucher(v);
    } finally {
      setDisplayModalOpen(true);
    }
  };

  if (companyLoading) {
    return <LoadingState message="Loading ERP Dashboard..." />;
  }

  // Dedicated Platform Administration Overview for Super Admin (strictly separated from financial accounting)
  if (isSuperAdmin) {
    return (
      <div className="content-scrollable">
        <div className="page-header" style={{ marginBottom: '1.25rem' }}>
          <div>
            <h1 className="page-title">Platform Administration Overview</h1>
            <p className="page-subtitle">
              Welcome back, {user?.name}. Manage tenant companies, initial Company Admins, CRM configuration, and global ERP settings.
            </p>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <Link
              to="/companies"
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
            >
              <PlusCircle size={16} />
              <span>Manage Companies</span>
            </Link>
            <Link
              to="/system-settings"
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
            >
              <span>System Settings</span>
            </Link>
          </div>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #2563eb' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Active Companies
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '0.35rem' }}>
              {stats.companiesCount}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.25rem' }}>
              Isolated multi-company tenants
            </div>
          </div>

          <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #7c3aed' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Company Groups
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '0.35rem' }}>
              {stats.groupsCount}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.25rem' }}>
              Corporate holdings & group mappings
            </div>
          </div>

          <div className="card" style={{ padding: '1.25rem', borderLeft: '4px solid #059669' }}>
            <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
              Platform & Admin Users
            </div>
            <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#0f172a', marginTop: '0.35rem' }}>
              {stats.usersCount ?? 0}
            </div>
            <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.25rem' }}>
              Super Admins & Company Admins
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: '1.25rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Registered Companies & Company Admin Coverage
            </h2>
            <Link to="/users" className="btn btn-secondary" style={{ fontSize: '0.78rem' }}>
              Provision Company Admin
            </Link>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Company Name</th>
                  <th>Location</th>
                  <th>Company Admins</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {companies.map((c) => (
                  <tr key={c._id}>
                    <td style={{ fontWeight: 600 }}>{c.name}</td>
                    <td>{[c.city, c.state].filter(Boolean).join(', ') || '-'}</td>
                    <td>
                      <span
                        style={{
                          fontSize: '0.75rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          backgroundColor: (c.companyAdminCount || 0) > 0 ? '#dcfce7' : '#fef3c7',
                          color: (c.companyAdminCount || 0) > 0 ? '#15803d' : '#b45309',
                        }}
                      >
                        {c.companyAdminCount || 0} Active Admin(s)
                      </span>
                    </td>
                    <td>
                      <Badge status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  const fyDisplay = selectedCompany?.financialYearFrom
    ? `FY: ${new Date(selectedCompany.financialYearFrom).getFullYear()}-${(
        new Date(selectedCompany.financialYearFrom).getFullYear() + 1
      )
        .toString()
        .slice(-2)}`
    : 'Not Set';

  const booksBeginningDisplay = selectedCompany?.booksBeginningFrom
    ? new Date(selectedCompany.booksBeginningFrom).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Not Set';

  const currencySymbol = dashboardData?.company?.currencySymbol || selectedCompany?.currencySymbol || '₹';
  const hasData = !summaryLoading && !!dashboardData && !!dashboardData.kpi;
  const kpi = dashboardData?.kpi;
  const receivables = dashboardData?.receivables;
  const payables = dashboardData?.payables;
  const chartData = dashboardData?.chartData || [];
  const recentTransactions = dashboardData?.recentTransactions || [];

  // Determine Net Performance Badge styling safely
  let netStatusLabel = 'UNAVAILABLE';
  let netStatusBg = '#f1f5f9';
  let netStatusColor = '#64748b';
  let netStatusBorder = '#cbd5e1';

  if (summaryLoading) {
    netStatusLabel = 'LOADING';
  } else if (!hasData) {
    netStatusLabel = 'UNAVAILABLE';
  } else if (kpi.netProfitLoss > 0 || kpi.isNetProfit) {
    netStatusLabel = 'PROFIT';
    netStatusBg = '#ecfdf5';
    netStatusColor = '#047857';
    netStatusBorder = '#a7f3d0';
  } else if (kpi.netProfitLoss < 0) {
    netStatusLabel = 'LOSS';
    netStatusBg = '#fef2f2';
    netStatusColor = '#b91c1c';
    netStatusBorder = '#fecaca';
  } else {
    netStatusLabel = 'BREAK-EVEN';
    netStatusBg = '#f1f5f9';
    netStatusColor = '#475569';
    netStatusBorder = '#e2e8f0';
  }

  return (
    <div className="content-scrollable">
      {/* 1. Header with Title & Quick Actions */}
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1 className="page-title">Enterprise Dashboard</h1>
          <p className="page-subtitle">
            Welcome back, {user?.name}. Here is an overview of your organization and active accounts.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          {(hasPermission('reports.read') || hasPermission('vouchers.read')) && selectedCompany && (
            <Link
              to="/reports/daybook"
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
            >
              <CalendarDays size={16} />
              <span>Day Book</span>
            </Link>
          )}

          {hasPermission('vouchers.create') && selectedCompany && (
            <Link
              to="/vouchers"
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
            >
              <FileText size={16} />
              <span>Voucher Entry</span>
            </Link>
          )}

          {canCreateCompany && (
            <Link
              to="/companies"
              className="btn btn-primary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
            >
              <PlusCircle size={16} />
              <span>New Company</span>
            </Link>
          )}
        </div>
      </div>

      {/* 2. Active Company Hero Card (Preserved & Enhanced) */}
      {selectedCompany ? (
        <div
          className="card"
          style={{
            padding: '1.5rem',
            marginBottom: '1.5rem',
            background: 'linear-gradient(to right, #ffffff, #f8fafc)',
            borderLeft: '4px solid #2563eb',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <h2 style={{ fontSize: '1.25rem', fontWeight: 700, color: '#0f172a' }}>
                  {selectedCompany.name}
                </h2>
                <Badge status={selectedCompany.status} />
              </div>
              <p style={{ fontSize: '0.875rem', color: '#64748b', marginTop: '0.2rem' }}>
                {selectedCompany.mailingName || selectedCompany.name}
                {selectedCompany.city ? ` • ${selectedCompany.city}, ${selectedCompany.state || selectedCompany.country}` : ''}
              </p>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {(hasPermission('companies.read') || hasPermission('companies.update')) && (
                <Link
                  to="/companies"
                  className="btn btn-secondary"
                  style={{ fontSize: '0.8rem', padding: '0.45rem 0.75rem' }}
                >
                  {hasPermission('companies.update') ? 'Alter Company Details' : 'View Company Details'}{' '}
                  <ArrowUpRight size={14} />
                </Link>
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1.25rem',
              marginTop: '1.5rem',
              paddingTop: '1.25rem',
              borderTop: '1px solid #e2e8f0',
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Calendar size={14} /> FINANCIAL YEAR
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '0.25rem' }}>
                {fyDisplay}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Clock size={14} /> BOOKS BEGINNING FROM
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '0.25rem' }}>
                {booksBeginningDisplay}
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Coins size={14} /> CURRENCY
              </div>
              <div style={{ fontWeight: 700, fontSize: '0.95rem', marginTop: '0.25rem' }}>
                {selectedCompany.currencySymbol || '₹'} ({selectedCompany.currencyCode || 'INR'})
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#64748b', fontSize: '0.78rem', fontWeight: 600 }}>
                <Clock size={14} /> LAST ENTRY DATE
              </div>
              <div
                style={{
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  marginTop: '0.25rem',
                  color: lastEntryInfo.date ? '#047857' : '#94a3b8',
                }}
              >
                {lastEntryInfo.displayText}
              </div>
            </div>
          </div>
        </div>
      ) : canCreateCompany ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', marginBottom: '1.75rem' }}>
          <Building2 size={40} color="#94a3b8" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#0f172a' }}>No Active Company Selected</h3>
          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.5rem auto 1.25rem', maxWidth: '420px' }}>
            Create your first company or select one from the company switcher in the top bar to get started.
          </p>
          <Link to="/companies" className="btn btn-primary">
            Create First Company
          </Link>
        </div>
      ) : companies.length > 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: '2.5rem', marginBottom: '1.75rem' }}>
          <Building2 size={40} color="#94a3b8" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#0f172a' }}>Select a Company</h3>
          <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0.5rem auto 0', maxWidth: '420px' }}>
            Choose an assigned company from the company switcher in the top bar to view its dashboard.
          </p>
        </div>
      ) : (
        <div className="card" style={{ padding: '2rem', marginBottom: '1.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
            <Building2 size={24} color="#64748b" />
            <h3 style={{ fontSize: '1.05rem', fontWeight: 600, color: '#0f172a', margin: 0 }}>
              No Company Assigned
            </h3>
          </div>
          <p style={{ fontSize: '0.875rem', color: '#64748b', margin: 0 }}>
            No company is currently assigned to your account. Please contact your administrator for company access.
          </p>
        </div>
      )}

      {/* 3. Interactive Period Filter Toolbar */}
      {selectedCompany && canViewFinancialSummary && (
        <div
          className="card"
          style={{
            padding: '0.85rem 1.25rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            backgroundColor: '#ffffff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#475569', fontSize: '0.82rem', fontWeight: 600 }}>
              <Filter size={15} />
              <span>PERIOD:</span>
            </div>

            <div style={{ display: 'inline-flex', background: '#f1f5f9', padding: '0.2rem', borderRadius: '6px' }}>
              {[
                { key: 'this_month', label: 'This Month' },
                { key: 'this_quarter', label: 'This Quarter' },
                { key: 'this_fy', label: 'This Financial Year' },
                { key: 'custom', label: 'Custom Range' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPeriod(tab.key)}
                  style={{
                    padding: '0.35rem 0.75rem',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    border: 'none',
                    borderRadius: '4px',
                    cursor: 'pointer',
                    background: period === tab.key ? '#ffffff' : 'transparent',
                    color: period === tab.key ? '#2563eb' : '#64748b',
                    boxShadow: period === tab.key ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                    transition: 'all 0.15s ease',
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Custom Range Inputs */}
            {period === 'custom' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginLeft: '0.4rem' }}>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  style={{
                    padding: '0.3rem 0.5rem',
                    fontSize: '0.78rem',
                    border: '1px solid #cbd5e1',
                    borderRadius: '4px',
                  }}
                  title="From Date"
                />
                <span style={{ fontSize: '0.78rem', color: '#94a3b8' }}>to</span>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  style={{
                    padding: '0.3rem 0.5rem',
                    fontSize: '0.78rem',
                    border: '1px solid #cbd5e1',
                    borderRadius: '4px',
                  }}
                  title="To Date"
                />
                <button
                  type="button"
                  onClick={() => fetchSummary()}
                  className="btn btn-secondary"
                  style={{ padding: '0.3rem 0.65rem', fontSize: '0.78rem' }}
                >
                  Apply
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {dashboardData?.period?.label && (
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#1e293b',
                  backgroundColor: '#f8fafc',
                  padding: '0.35rem 0.75rem',
                  borderRadius: '4px',
                  border: '1px solid #e2e8f0',
                }}
              >
                📅 {dashboardData.period.label}
              </div>
            )}

            <button
              type="button"
              onClick={() => fetchSummary(true)}
              className="btn btn-secondary"
              title="Refresh financial analytics"
              disabled={refreshing || summaryLoading}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.65rem',
                fontSize: '0.78rem',
              }}
            >
              <RefreshCw size={13} className={refreshing ? 'spin' : ''} />
              <span>{refreshing ? 'Updating...' : 'Refresh'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Summary Error Alert */}
      {summaryError && (
        <div
          className="card"
          style={{
            padding: '1rem',
            marginBottom: '1.25rem',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            fontSize: '0.85rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <AlertCircle size={18} />
            <span>{summaryError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchSummary(true)}
            className="btn btn-secondary"
            style={{ fontSize: '0.75rem', padding: '0.25rem 0.5rem' }}
          >
            Retry
          </button>
        </div>
      )}

      {/* 4. Four Main KPI Cards */}
      {selectedCompany && canViewFinancialSummary && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: '1rem',
            marginBottom: '1.5rem',
          }}
        >
          {/* Card 1: Total Revenue */}
          <div
            className="card"
            onClick={() => hasData && navigate('/reports/profit-loss')}
            style={{
              padding: '1.25rem',
              cursor: hasData ? 'pointer' : 'default',
              transition: 'all 0.15s ease',
              borderTop: '3px solid #10b981',
              position: 'relative',
            }}
            title={hasData ? 'Click to view full Profit & Loss statement' : ''}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em' }}>
                TOTAL REVENUE
              </div>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '8px',
                  backgroundColor: '#ecfdf5',
                  color: '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <TrendingUp size={18} />
              </div>
            </div>

            <div style={{ fontSize: '1.55rem', fontWeight: 800, color: '#0f172a', margin: '0.5rem 0 0.25rem' }}>
              {summaryLoading ? '...' : hasData ? formatCurrency(kpi.totalRevenue, currencySymbol) : '--'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem' }}>
              <span style={{ color: '#64748b' }}>Direct & Indirect Incomes</span>
              <span style={{ color: '#059669', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.15rem' }}>
                P&L Statement <ArrowUpRight size={12} />
              </span>
            </div>
          </div>

          {/* Card 2: Total Expenses */}
          <div
            className="card"
            onClick={() => hasData && navigate('/reports/profit-loss')}
            style={{
              padding: '1.25rem',
              cursor: hasData ? 'pointer' : 'default',
              transition: 'all 0.15s ease',
              borderTop: '3px solid #f59e0b',
              position: 'relative',
            }}
            title={hasData ? 'Click to view detailed expense ledger breakdown' : ''}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em' }}>
                TOTAL EXPENSES
              </div>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '8px',
                  backgroundColor: '#fffbeb',
                  color: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <TrendingDown size={18} />
              </div>
            </div>

            <div style={{ fontSize: '1.55rem', fontWeight: 800, color: '#0f172a', margin: '0.5rem 0 0.25rem' }}>
              {summaryLoading ? '...' : hasData ? formatCurrency(kpi.totalExpenses, currencySymbol) : '--'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem' }}>
              <span style={{ color: '#64748b' }}>Operating & Indirect Costs</span>
              <span style={{ color: '#d97706', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.15rem' }}>
                P&L Statement <ArrowUpRight size={12} />
              </span>
            </div>
          </div>

          {/* Card 3: Net Profit / Loss */}
          <div
            className="card"
            onClick={() => hasData && navigate('/reports/profit-loss')}
            style={{
              padding: '1.25rem',
              cursor: hasData ? 'pointer' : 'default',
              transition: 'all 0.15s ease',
              borderTop: `3px solid ${
                summaryLoading || !hasData
                  ? '#94a3b8'
                  : kpi.isNetProfit || kpi.netProfitLoss > 0
                  ? '#10b981'
                  : kpi.netProfitLoss < 0
                  ? '#ef4444'
                  : '#64748b'
              }`,
              position: 'relative',
            }}
            title={hasData ? 'Click to inspect bottom-line profit/loss performance' : ''}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em' }}>
                NET PERFORMANCE
              </div>
              <div
                style={{
                  padding: '0.2rem 0.5rem',
                  borderRadius: '4px',
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  letterSpacing: '0.05em',
                  backgroundColor: netStatusBg,
                  color: netStatusColor,
                  border: `1px solid ${netStatusBorder}`,
                }}
              >
                {netStatusLabel}
              </div>
            </div>

            <div
              style={{
                fontSize: '1.55rem',
                fontWeight: 800,
                color: summaryLoading || !hasData ? '#94a3b8' : netStatusColor,
                margin: '0.5rem 0 0.25rem',
              }}
            >
              {summaryLoading ? '...' : hasData ? formatCurrency(kpi.netProfitLoss, currencySymbol) : '--'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem' }}>
              <span style={{ color: '#64748b' }}>
                {summaryLoading
                  ? 'Computing performance...'
                  : !hasData
                  ? 'Performance data unavailable'
                  : kpi.totalRevenue > 0
                  ? `Net Margin: ${kpi.netMarginPercent}%`
                  : kpi.netProfitLoss < 0
                  ? 'Deficit recorded'
                  : 'Balanced'}
              </span>
              <span
                style={{
                  color: summaryLoading || !hasData ? '#64748b' : netStatusColor,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.15rem',
                }}
              >
                View Details <ArrowUpRight size={12} />
              </span>
            </div>
          </div>

          {/* Card 4: Cash & Bank Balance */}
          <div
            className="card"
            onClick={() => hasData && navigate('/reports/trial-balance')}
            style={{
              padding: '1.25rem',
              cursor: hasData ? 'pointer' : 'default',
              transition: 'all 0.15s ease',
              borderTop: '3px solid #3b82f6',
              position: 'relative',
            }}
            title={hasData ? 'Click to view Cash & Bank ledgers on Trial Balance' : ''}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em' }}>
                CASH & BANK BALANCE
              </div>
              <div
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '8px',
                  backgroundColor: '#eff6ff',
                  color: '#2563eb',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Wallet size={18} />
              </div>
            </div>

            <div style={{ fontSize: '1.55rem', fontWeight: 800, color: '#0f172a', margin: '0.5rem 0 0.25rem' }}>
              {summaryLoading ? (
                '...'
              ) : hasData ? (
                <>
                  {formatCurrency(kpi.cashAndBankBalance, currencySymbol)}{' '}
                  <span
                    style={{
                      fontSize: '0.9rem',
                      fontWeight: 700,
                      color: kpi.isOverdrawn ? '#b91c1c' : '#2563eb',
                    }}
                  >
                    {kpi.cashAndBankBalanceType}
                  </span>
                </>
              ) : (
                '--'
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem' }}>
              <span style={{ color: '#64748b' }}>
                {hasData
                  ? `Cash: ${formatCurrency(kpi.totalCash, currencySymbol)} ${kpi.cashBalanceType} • Bank: ${formatCurrency(kpi.totalBank, currencySymbol)} ${kpi.bankBalanceType}`
                  : 'Cash & Bank closing balances'}
              </span>
              <span style={{ color: '#2563eb', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.15rem' }}>
                Trial Balance <ArrowUpRight size={12} />
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 5. Financial Health Summary Card */}
      {selectedCompany && hasData && (
        <div
          className="card"
          style={{
            padding: '1.25rem 1.5rem',
            marginBottom: '1.5rem',
            background: 'linear-gradient(135deg, #f8fafc 0%, #ffffff 100%)',
            border: '1px solid #e2e8f0',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Scale size={18} color="#2563eb" />
              <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                Financial Health & Performance
              </h3>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '0.25rem 0.65rem',
                  borderRadius: '9999px',
                  backgroundColor: kpi.isNetProfit ? '#dcfce7' : kpi.netProfitLoss === 0 ? '#f1f5f9' : '#fee2e2',
                  color: kpi.isNetProfit ? '#15803d' : kpi.netProfitLoss === 0 ? '#475569' : '#b91c1c',
                }}
              >
                {kpi.isNetProfit
                  ? '● In Net Profit'
                  : kpi.netProfitLoss === 0
                  ? '● Operating at Break-even'
                  : '● Operating at Net Loss'}
              </span>
            </div>
          </div>

          {/* Income vs Expenses Visual Comparison Bar */}
          <div style={{ marginBottom: '1rem' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '0.75rem',
                color: '#64748b',
                marginBottom: '0.35rem',
              }}
            >
              <span>
                Income: <strong style={{ color: '#059669' }}>{formatCurrency(kpi.totalRevenue, currencySymbol)}</strong>
              </span>
              <span>
                Expenses: <strong style={{ color: '#d97706' }}>{formatCurrency(kpi.totalExpenses, currencySymbol)}</strong>
              </span>
            </div>

            <div
              style={{
                height: '10px',
                width: '100%',
                backgroundColor: '#e2e8f0',
                borderRadius: '9999px',
                overflow: 'hidden',
                display: 'flex',
              }}
            >
              {kpi.totalRevenue + kpi.totalExpenses > 0 ? (
                <>
                  <div
                    style={{
                      height: '100%',
                      width: `${(kpi.totalRevenue / (kpi.totalRevenue + kpi.totalExpenses)) * 100}%`,
                      backgroundColor: '#10b981',
                      transition: 'width 0.4s ease',
                    }}
                    title={`Income: ${formatCurrency(kpi.totalRevenue, currencySymbol)}`}
                  />
                  <div
                    style={{
                      height: '100%',
                      width: `${(kpi.totalExpenses / (kpi.totalRevenue + kpi.totalExpenses)) * 100}%`,
                      backgroundColor: '#ef4444',
                      transition: 'width 0.4s ease',
                    }}
                    title={`Expenses: ${formatCurrency(kpi.totalExpenses, currencySymbol)}`}
                  />
                </>
              ) : (
                <div style={{ height: '100%', width: '100%', backgroundColor: '#cbd5e1' }} />
              )}
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1rem',
              fontSize: '0.8rem',
              color: '#475569',
              borderTop: '1px solid #f1f5f9',
              paddingTop: '0.75rem',
            }}
          >
            <div>
              <span style={{ color: '#64748b' }}>Active Period Net:</span>{' '}
              <strong style={{ color: kpi.isNetProfit ? '#047857' : kpi.netProfitLoss === 0 ? '#0f172a' : '#b91c1c' }}>
                {kpi.isNetProfit ? '+' : ''}
                {formatCurrency(kpi.netProfitLoss, currencySymbol)}
              </strong>
            </div>

            <div>
              <span style={{ color: '#64748b' }}>Net Margin:</span>{' '}
              <strong>{kpi.netMarginPercent || 0}%</strong>
            </div>

            <div>
              <span style={{ color: '#64748b' }}>Cash & Bank Liquidity:</span>{' '}
              <strong style={{ color: kpi.isOverdrawn ? '#b91c1c' : '#047857' }}>
                {formatCurrency(kpi.cashAndBankBalance, currencySymbol)} ({kpi.cashAndBankBalanceType})
              </strong>
            </div>

            <div>
              <span style={{ color: '#64748b' }}>Comparison vs Prior:</span>{' '}
              {kpi.growth?.hasPriorData ? (
                <span>
                  Revenue {kpi.growth.revenueGrowth >= 0 ? '+' : ''}
                  {kpi.growth.revenueGrowth}% • Expense {kpi.growth.expenseGrowth >= 0 ? '+' : ''}
                  {kpi.growth.expenseGrowth}%
                </span>
              ) : (
                <span style={{ color: '#94a3b8' }}>First period recorded</span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. Interactive Financial Charts */}
      {selectedCompany && canViewFinancialSummary && (
        <div
          className="card"
          style={{
            padding: '1.25rem',
            marginBottom: '1.5rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1.25rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BarChart3 size={18} color="#2563eb" />
              <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                Monthly Financial Trends & Analytics
              </h3>
            </div>

            <div style={{ display: 'flex', gap: '0.35rem', background: '#f1f5f9', padding: '0.2rem', borderRadius: '6px' }}>
              <button
                type="button"
                onClick={() => setChartView('all')}
                style={{
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  background: chartView === 'all' ? '#ffffff' : 'transparent',
                  color: chartView === 'all' ? '#2563eb' : '#64748b',
                  boxShadow: chartView === 'all' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                All Charts
              </button>
              <button
                type="button"
                onClick={() => setChartView('bar')}
                style={{
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  background: chartView === 'bar' ? '#ffffff' : 'transparent',
                  color: chartView === 'bar' ? '#2563eb' : '#64748b',
                  boxShadow: chartView === 'bar' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                Income vs Expenses
              </button>
              <button
                type="button"
                onClick={() => setChartView('line')}
                style={{
                  padding: '0.3rem 0.65rem',
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer',
                  background: chartView === 'line' ? '#ffffff' : 'transparent',
                  color: chartView === 'line' ? '#2563eb' : '#64748b',
                  boxShadow: chartView === 'line' ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
              >
                Profit / Loss Trend
              </button>
            </div>
          </div>

          {/* Charts Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: chartView === 'all' ? 'repeat(auto-fit, minmax(440px, 1fr))' : '1fr',
              gap: '1.25rem',
            }}
          >
            {/* Chart 1: Income vs Expenses Bar Chart */}
            {(chartView === 'all' || chartView === 'bar') && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1rem',
                  backgroundColor: '#ffffff',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                    Income vs Expenses (Monthly)
                  </div>
                  <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.75rem' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#10b981' }}>
                      <span style={{ width: '8px', height: '8px', backgroundColor: '#10b981', borderRadius: '2px' }} />
                      Income
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#ef4444' }}>
                      <span style={{ width: '8px', height: '8px', backgroundColor: '#ef4444', borderRadius: '2px' }} />
                      Expenses
                    </span>
                  </div>
                </div>

                {summaryLoading ? (
                  <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b', fontSize: '0.85rem' }}>
                    Loading monthly chart...
                  </div>
                ) : chartData.length > 0 ? (
                  <MonthlyBarChart
                    data={chartData}
                    currencySymbol={currencySymbol}
                    hoveredIndex={hoveredBarIndex}
                    onHover={setHoveredBarIndex}
                  />
                ) : (
                  <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontSize: '0.85rem' }}>
                    No transaction data recorded for this period.
                  </div>
                )}
              </div>
            )}

            {/* Chart 2: Net Profit / Loss Trend Line Chart */}
            {(chartView === 'all' || chartView === 'line') && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1rem',
                  backgroundColor: '#ffffff',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '0.75rem',
                  }}
                >
                  <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b' }}>
                    Net Profit / Loss Trajectory
                  </div>
                  <div style={{ display: 'flex', gap: '0.75rem', fontSize: '0.75rem' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#2563eb' }}>
                      <span style={{ width: '8px', height: '8px', backgroundColor: '#2563eb', borderRadius: '2px' }} />
                      Net Trend
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', color: '#64748b' }}>
                      <span style={{ width: '8px', height: '2px', backgroundColor: '#94a3b8' }} />
                      Zero Line
                    </span>
                  </div>
                </div>

                {summaryLoading ? (
                  <div style={{ textAlign: 'center', padding: '3rem', color: '#64748b', fontSize: '0.85rem' }}>
                    Loading trajectory chart...
                  </div>
                ) : chartData.length > 0 ? (
                  <MonthlyTrendChart
                    data={chartData}
                    currencySymbol={currencySymbol}
                    hoveredIndex={hoveredLineIndex}
                    onHover={setHoveredLineIndex}
                  />
                ) : (
                  <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8', fontSize: '0.85rem' }}>
                    No transaction data recorded for this period.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 7. Receivables & Payables Summary (Side by side) */}
      {selectedCompany && canViewFinancialSummary && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            gap: '1.25rem',
            marginBottom: '1.5rem',
          }}
        >
          {/* Receivables Card */}
          <div
            className="card"
            style={{
              padding: '1.25rem',
              borderLeft: '4px solid #10b981',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em' }}>
                  ACCOUNTS RECEIVABLE (DEBTORS)
                </div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', margin: '0.4rem 0 0.2rem' }}>
                  {summaryLoading ? (
                    '...'
                  ) : hasData ? (
                    <>
                      {formatCurrency(receivables?.totalAmount ?? receivables?.total ?? 0, currencySymbol)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#059669' }}>Dr</span>
                    </>
                  ) : (
                    '--'
                  )}
                </div>
              </div>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: '#ecfdf5',
                  color: '#059669',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ArrowUpRight size={20} />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: '0.75rem',
                marginTop: '0.75rem',
                borderTop: '1px solid #f1f5f9',
                fontSize: '0.78rem',
              }}
            >
              <div>
                <span style={{ color: '#64748b' }}>Overdue:</span>{' '}
                <strong style={{ color: (receivables?.overdueAmount ?? receivables?.overdue ?? 0) > 0 ? '#b91c1c' : '#475569' }}>
                  {formatCurrency(receivables?.overdueAmount ?? receivables?.overdue ?? 0, currencySymbol)}
                </strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Active Debtors:</span>{' '}
                <strong>{receivables?.count || 0}</strong>
              </div>
            </div>

            <div style={{ marginTop: '0.75rem', textAlign: 'right' }}>
              <Link
                to="/reports/outstanding?type=receivables"
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: '#2563eb',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.2rem',
                }}
              >
                View Outstanding Receivables <ArrowUpRight size={13} />
              </Link>
            </div>
          </div>

          {/* Payables Card */}
          <div
            className="card"
            style={{
              padding: '1.25rem',
              borderLeft: '4px solid #f59e0b',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', letterSpacing: '0.05em' }}>
                  ACCOUNTS PAYABLE (CREDITORS)
                </div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#0f172a', margin: '0.4rem 0 0.2rem' }}>
                  {summaryLoading ? (
                    '...'
                  ) : hasData ? (
                    <>
                      {formatCurrency(payables?.totalAmount ?? payables?.total ?? 0, currencySymbol)}{' '}
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#d97706' }}>Cr</span>
                    </>
                  ) : (
                    '--'
                  )}
                </div>
              </div>
              <div
                style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: '#fffbeb',
                  color: '#d97706',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <ArrowDownRight size={20} />
              </div>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                paddingTop: '0.75rem',
                marginTop: '0.75rem',
                borderTop: '1px solid #f1f5f9',
                fontSize: '0.78rem',
              }}
            >
              <div>
                <span style={{ color: '#64748b' }}>Overdue:</span>{' '}
                <strong style={{ color: (payables?.overdueAmount ?? payables?.overdue ?? 0) > 0 ? '#b91c1c' : '#475569' }}>
                  {formatCurrency(payables?.overdueAmount ?? payables?.overdue ?? 0, currencySymbol)}
                </strong>
              </div>
              <div>
                <span style={{ color: '#64748b' }}>Active Creditors:</span>{' '}
                <strong>{payables?.count || 0}</strong>
              </div>
            </div>

            <div style={{ marginTop: '0.75rem', textAlign: 'right' }}>
              <Link
                to="/reports/outstanding?type=payables"
                style={{
                  fontSize: '0.75rem',
                  fontWeight: 600,
                  color: '#2563eb',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.2rem',
                }}
              >
                View Outstanding Payables <ArrowUpRight size={13} />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* 8. Recent Transactions Table */}
      {selectedCompany && canViewFinancialSummary && (
        <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '0.75rem',
              marginBottom: '1rem',
            }}
          >
            <div>
              <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>
                Recent Accounting Transactions
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.1rem' }}>
                Latest 5 posted vouchers in {selectedCompany.name}. Click row to inspect voucher details.
              </p>
            </div>

            <Link
              to="/reports/daybook"
              className="btn btn-secondary"
              style={{ fontSize: '0.78rem', padding: '0.35rem 0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
            >
              <CalendarDays size={14} /> View All in Day Book
            </Link>
          </div>

          {summaryLoading ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#64748b', fontSize: '0.85rem' }}>
              Loading recent transactions...
            </div>
          ) : !hasData && summaryError ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#991b1b', fontSize: '0.85rem' }}>
              <AlertCircle size={24} style={{ margin: '0 auto 0.5rem', display: 'block' }} />
              Unable to load recent transactions. Click Refresh to retry.
            </div>
          ) : recentTransactions.length > 0 ? (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                <thead>
                  <tr style={{ borderBottom: '2px solid #e2e8f0', textAlign: 'left', color: '#64748b', fontSize: '0.72rem', fontWeight: 700 }}>
                    <th style={{ padding: '0.6rem 0.75rem' }}>VOUCHER #</th>
                    <th style={{ padding: '0.6rem 0.75rem' }}>DATE</th>
                    <th style={{ padding: '0.6rem 0.75rem' }}>TYPE</th>
                    <th style={{ padding: '0.6rem 0.75rem' }}>PARTY / LEDGER</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'right' }}>AMOUNT</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>STATUS</th>
                    <th style={{ padding: '0.6rem 0.75rem', textAlign: 'center' }}>ACTION</th>
                  </tr>
                </thead>
                <tbody>
                  {recentTransactions.map((v) => {
                    const typeStyle = CATEGORY_STYLES[v.voucherCategory] || {
                      bg: '#f1f5f9',
                      text: '#475569',
                      border: '#cbd5e1',
                    };
                    return (
                      <tr
                        key={v.id}
                        onClick={() => handleViewVoucher(v)}
                        style={{
                          borderBottom: '1px solid #f1f5f9',
                          cursor: 'pointer',
                          transition: 'background-color 0.1s ease',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                      >
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: 700, fontFamily: 'monospace', color: '#1e40af' }}>
                          {v.voucherNumber}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', color: '#475569' }}>
                          {formatDate(v.date)}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '0.2rem 0.45rem',
                              borderRadius: '4px',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              backgroundColor: typeStyle.bg,
                              color: typeStyle.text,
                              border: `1px solid ${typeStyle.border}`,
                            }}
                          >
                            {v.voucherType}
                          </span>
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', fontWeight: 600, color: '#0f172a' }}>
                          <div>{v.party}</div>
                          {v.narration && (
                            <div style={{ fontSize: '0.72rem', color: '#94a3b8', fontWeight: 400, maxWidth: '280px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                              {v.narration}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', textAlign: 'right', fontWeight: 700, color: '#0f172a' }}>
                          {formatCurrency(v.amount, currencySymbol)}
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '0.15rem 0.45rem',
                              borderRadius: '4px',
                              fontSize: '0.68rem',
                              fontWeight: 700,
                              backgroundColor: '#ecfdf5',
                              color: '#047857',
                              border: '1px solid #a7f3d0',
                            }}
                          >
                            POSTED
                          </span>
                        </td>
                        <td style={{ padding: '0.65rem 0.75rem', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleViewVoucher(v);
                            }}
                            className="btn btn-secondary"
                            style={{ padding: '0.25rem 0.5rem', fontSize: '0.72rem' }}
                            title="Inspect complete voucher details"
                          >
                            <Eye size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '2.5rem', color: '#94a3b8' }}>
              <FileText size={36} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
              <p style={{ fontSize: '0.85rem', fontWeight: 500 }}>No posted transactions yet in this company.</p>
              {(isSuperAdmin || hasPermission('vouchers.create')) && (
                <Link to="/vouchers" className="btn btn-primary" style={{ marginTop: '0.75rem', display: 'inline-flex', fontSize: '0.8rem' }}>
                  Record First Voucher
                </Link>
              )}
            </div>
          )}
        </div>
      )}

      {/* 9. Read-only Voucher Details Modal */}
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
          canPost={false}
          canCancel={false}
          canUpdate={false}
        />
      )}
    </div>
  );
}

// Pure SVG Monthly Bar Chart Component (Zero external dependencies)
function MonthlyBarChart({ data, currencySymbol, hoveredIndex, onHover }) {
  const width = 500;
  const height = 210;
  const padLeft = 45;
  const padRight = 15;
  const padTop = 20;
  const padBottom = 35;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  const maxVal = Math.max(1000, ...data.map((d) => Math.max(d.income, d.expenses)));
  const stepW = chartW / data.length;
  const barW = Math.max(4, Math.min(14, (stepW - 6) / 2));

  // 4 Y-axis grid ticks
  const ticks = [0, maxVal * 0.33, maxVal * 0.66, maxVal];

  return (
    <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
      >
        {/* Horizontal Grid lines */}
        {ticks.map((t, idx) => {
          const y = padTop + chartH - (t / maxVal) * chartH;
          const displayVal =
            t >= 100000 ? `${(t / 100000).toFixed(1)}L` : t >= 1000 ? `${(t / 1000).toFixed(0)}k` : `${Math.round(t)}`;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="9"
                fill="#94a3b8"
                fontWeight="500"
              >
                {displayVal}
              </text>
            </g>
          );
        })}

        {/* Bars and X Labels */}
        {data.map((d, i) => {
          const groupCenter = padLeft + i * stepW + stepW / 2;
          const incH = (d.income / maxVal) * chartH;
          const expH = (d.expenses / maxVal) * chartH;

          const incX = groupCenter - barW - 1;
          const expX = groupCenter + 1;
          const incY = padTop + chartH - incH;
          const expY = padTop + chartH - expH;

          const isHovered = hoveredIndex === i;

          return (
            <g
              key={d.key || i}
              onMouseEnter={() => onHover(i)}
              onMouseLeave={() => onHover(null)}
              style={{ cursor: 'pointer' }}
            >
              {/* Highlight background column on hover */}
              {isHovered && (
                <rect
                  x={padLeft + i * stepW}
                  y={padTop}
                  width={stepW}
                  height={chartH}
                  fill="#f1f5f9"
                  opacity="0.6"
                  rx="4"
                />
              )}

              {/* Income Bar (Green) */}
              <rect
                x={incX}
                y={incY}
                width={barW}
                height={Math.max(incH, 1)}
                fill="#10b981"
                rx="2"
              />

              {/* Expense Bar (Red) */}
              <rect
                x={expX}
                y={expY}
                width={barW}
                height={Math.max(expH, 1)}
                fill="#ef4444"
                rx="2"
              />

              {/* Month Label */}
              <text
                x={groupCenter}
                y={height - padBottom + 16}
                textAnchor="middle"
                fontSize="9"
                fill={isHovered ? '#0f172a' : '#64748b'}
                fontWeight={isHovered ? 700 : 500}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Floating Tooltip */}
      {hoveredIndex !== null && data[hoveredIndex] && (
        <div
          style={{
            position: 'absolute',
            top: '8px',
            right: '12px',
            background: 'rgba(15, 23, 42, 0.92)',
            color: '#ffffff',
            padding: '0.45rem 0.75rem',
            borderRadius: '6px',
            fontSize: '0.75rem',
            pointerEvents: 'none',
            boxShadow: '0 4px 6px -1px rgba(0,0,0,0.2)',
            zIndex: 10,
          }}
        >
          <div style={{ fontWeight: 700, borderBottom: '1px solid #334155', paddingBottom: '0.2rem', marginBottom: '0.3rem' }}>
            {data[hoveredIndex].fullLabel}
          </div>
          <div style={{ color: '#34d399' }}>
            Income: {formatCurrency(data[hoveredIndex].income, currencySymbol)}
          </div>
          <div style={{ color: '#f87171' }}>
            Expenses: {formatCurrency(data[hoveredIndex].expenses, currencySymbol)}
          </div>
          <div style={{ color: data[hoveredIndex].net >= 0 ? '#60a5fa' : '#fbbf24', marginTop: '0.2rem', fontWeight: 600 }}>
            Net: {formatCurrency(data[hoveredIndex].net, currencySymbol)}{' '}
            {data[hoveredIndex].net >= 0 ? '(Profit)' : '(Loss)'}
          </div>
        </div>
      )}
    </div>
  );
}

// Pure SVG Monthly Net Profit / Loss Trend Chart Component (Zero external dependencies)
function MonthlyTrendChart({ data, currencySymbol, hoveredIndex, onHover }) {
  const width = 500;
  const height = 210;
  const padLeft = 45;
  const padRight = 15;
  const padTop = 20;
  const padBottom = 35;

  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;

  let minNet = Math.min(0, ...data.map((d) => d.net));
  let maxNet = Math.max(0, ...data.map((d) => d.net));

  if (minNet === 0 && maxNet === 0) {
    minNet = -1000;
    maxNet = 1000;
  } else if (minNet === maxNet) {
    minNet = minNet - 1000;
    maxNet = maxNet + 1000;
  }

  // Add 10% breathing room
  const range = maxNet - minNet || 1;
  const stepW = chartW / data.length;

  const zeroY = padTop + chartH - ((0 - minNet) / range) * chartH;

  // Calculate points (cx, cy)
  const points = data.map((d, i) => {
    const cx = padLeft + i * stepW + stepW / 2;
    const cy = padTop + chartH - ((d.net - minNet) / range) * chartH;
    return { ...d, cx, cy, index: i };
  });

  const pathD = points.reduce(
    (acc, pt, idx) => (idx === 0 ? `M ${pt.cx} ${pt.cy}` : `${acc} L ${pt.cx} ${pt.cy}`),
    ''
  );

  return (
    <div style={{ position: 'relative', width: '100%', overflowX: 'auto' }}>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
      >
        {/* Zero Baseline Line */}
        <line
          x1={padLeft}
          y1={zeroY}
          x2={width - padRight}
          y2={zeroY}
          stroke="#94a3b8"
          strokeDasharray="4 4"
          strokeWidth="1.5"
        />
        <text
          x={padLeft - 6}
          y={zeroY + 3}
          textAnchor="end"
          fontSize="9"
          fill="#64748b"
          fontWeight="600"
        >
          ₹0
        </text>

        {/* Trend Polyline */}
        <path d={pathD} fill="none" stroke="#2563eb" strokeWidth="2.5" strokeLinecap="round" />

        {/* Nodes and Hover Triggers */}
        {points.map((pt, i) => {
          const isHovered = hoveredIndex === i;
          const isProfit = pt.net >= 0;

          return (
            <g
              key={pt.key || i}
              onMouseEnter={() => onHover(i)}
              onMouseLeave={() => onHover(null)}
              style={{ cursor: 'pointer' }}
            >
              {/* Vertical guideline on hover */}
              {isHovered && (
                <line
                  x1={pt.cx}
                  y1={padTop}
                  x2={pt.cx}
                  y2={padTop + chartH}
                  stroke="#cbd5e1"
                  strokeDasharray="2 2"
                  strokeWidth="1"
                />
              )}

              {/* Outer halo */}
              <circle
                cx={pt.cx}
                cy={pt.cy}
                r={isHovered ? 7 : 4}
                fill={isProfit ? '#10b981' : '#ef4444'}
                stroke="#ffffff"
                strokeWidth={isHovered ? 2.5 : 1.5}
              />

              {/* Month Label */}
              <text
                x={pt.cx}
                y={height - padBottom + 16}
                textAnchor="middle"
                fontSize="9"
                fill={isHovered ? '#0f172a' : '#64748b'}
                fontWeight={isHovered ? 700 : 500}
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Floating Tooltip */}
      {hoveredIndex !== null && points[hoveredIndex] && (
        <div
          style={{
            position: 'absolute',
            top: '8px',
            right: '12px',
            background: 'rgba(15, 23, 42, 0.92)',
            color: '#ffffff',
            padding: '0.45rem 0.75rem',
            borderRadius: '6px',
            fontSize: '0.75rem',
            pointerEvents: 'none',
            boxShadow: '0 4px 6px -1px rgba(0,0,0,0.2)',
            zIndex: 10,
          }}
        >
          <div style={{ fontWeight: 700, borderBottom: '1px solid #334155', paddingBottom: '0.2rem', marginBottom: '0.3rem' }}>
            {points[hoveredIndex].fullLabel}
          </div>
          <div
            style={{
              color: points[hoveredIndex].net >= 0 ? '#34d399' : '#f87171',
              fontWeight: 700,
            }}
          >
            Net: {formatCurrency(points[hoveredIndex].net, currencySymbol)}{' '}
            {points[hoveredIndex].net >= 0 ? '(Profit)' : '(Loss)'}
          </div>
          <div style={{ color: '#94a3b8', fontSize: '0.7rem', marginTop: '0.15rem' }}>
            Income: {formatCurrency(points[hoveredIndex].income, currencySymbol)} • Exp:{' '}
            {formatCurrency(points[hoveredIndex].expenses, currencySymbol)}
          </div>
        </div>
      )}
    </div>
  );
}
