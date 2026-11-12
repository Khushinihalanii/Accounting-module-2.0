import React, { useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Tag,
  Target,
  Building2,
  Network,
  GitBranch,
  Users,
  ShieldCheck,
  FolderTree,
  BookOpen,
  Receipt,
  Layers,
  BookOpenCheck,
  GitFork,
  BadgePercent,
  LogOut,
  FileText,
  CalendarDays,
  Scale,
  TrendingUp,
  FileSpreadsheet,
  FolderKanban,
  ChevronDown,
  ChevronRight,
  Calculator,
  Percent,
  CreditCard,
  Landmark,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Sidebar() {
  const { user, isSuperAdmin, hasPermission, logout } = useAuth();
  const location = useLocation();

  const isMasterRecordsActive = location.pathname.startsWith('/master-records');
  const [masterRecordsOpen, setMasterRecordsOpen] = useState(true);

  const generalNavItems = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  ];

  const companyNavItems = [
    { label: 'Company Management', path: '/companies', icon: Building2, permission: 'companies.read' },
    { label: 'Group Companies', path: '/groups', icon: Network, permission: 'groups.manage' },
    { label: 'Branch Management', path: '/branches', icon: GitBranch, permission: 'branches.manage' },
  ];

  const masterRecordsNavItems = [
    { label: 'Group Master', path: '/master-records/groups', icon: Layers, permission: 'accounting_groups.read' },
    { label: 'Accounts Master', path: '/master-records/accounts', icon: BookOpenCheck, permission: 'ledgers.read' },
    {
      label: 'Account Branch Mapping',
      path: '/master-records/account-branch-mapping',
      icon: GitFork,
      permission: ['branches.manage', 'branches.read', 'ledgers.read'],
    },
    {
      label: 'TDS Configuration',
      path: '/master-records/tds-configuration',
      icon: BadgePercent,
      permission: 'companies.read',
    },
    {
      label: 'Service Charges – Others',
      path: '/master-records/service-charges-others',
      icon: FileSpreadsheet,
      permission: 'companies.read',
    },
  ];

  const accountingNavItems = [
    { label: 'Accounting Groups', path: '/accounting/groups', icon: Layers, permission: 'accounting_groups.read' },
    { label: 'Chart of Accounts', path: '/accounting/chart-of-accounts', icon: FolderTree, permission: 'accounting_groups.read' },
    { label: 'Ledgers', path: '/accounting/ledgers', icon: BookOpen, permission: 'ledgers.read' },
    { label: 'Budgets', path: '/accounting/budgets', icon: Calculator, permission: ['budgets.read', 'accounting_groups.read'] },
    { label: 'Banking & BRS', path: '/accounting/banking', icon: Landmark, permission: ['banking.read', 'ledgers.read', 'vouchers.read', 'reports.read'] },
    { label: 'Interest Parameters', path: '/accounting/interest-parameters', icon: Percent, permission: ['interest_calculation.read', 'ledgers.read'] },
    { label: 'Cost Categories', path: '/accounting/cost-categories', icon: Tag, permission: 'cost_categories.read' },
    { label: 'Cost Centres', path: '/accounting/cost-centres', icon: Target, permission: 'cost_centres.read' },
    { label: 'Voucher Types', path: '/accounting/voucher-types', icon: Receipt, permission: 'voucher_types.read' },
  ];

  const transactionNavItems = [
    { label: 'Voucher Entry', path: '/vouchers', icon: FileText, permission: 'vouchers.read' },
  ];

  const reportNavItems = [
    {
      label: 'Balance Sheet',
      path: '/reports/balance-sheet',
      icon: FileSpreadsheet,
      permission: ['reports.read', 'ledgers.read'],
    },
    {
      label: 'Profit & Loss A/c',
      path: '/reports/profit-loss',
      icon: TrendingUp,
      permission: ['reports.read', 'ledgers.read'],
    },
    {
      label: 'Trial Balance',
      path: '/reports/trial-balance',
      icon: Scale,
      permission: ['reports.read', 'ledgers.read'],
    },
    {
      label: 'Budget vs Actual',
      path: '/reports/budget-vs-actual',
      icon: TrendingUp,
      permission: ['reports.read', 'budgets.read', 'ledgers.read'],
    },
    {
      label: 'Interest Calculation',
      path: '/reports/interest-calculation',
      icon: Percent,
      permission: ['reports.read', 'interest_calculation.read', 'ledgers.read'],
    },
    {
      label: 'Outstanding & Credit Limits',
      path: '/reports/outstanding',
      icon: CreditCard,
      permission: ['reports.read', 'credit_limits.read', 'ledgers.read'],
    },
    {
      label: 'Bank Reconciliation (BRS)',
      path: '/reports/bank-reconciliation',
      icon: Landmark,
      permission: ['reports.read', 'banking.read', 'ledgers.read'],
    },
    {
      label: 'Day Book',
      path: '/reports/daybook',
      icon: CalendarDays,
      permission: ['reports.read', 'vouchers.read'],
    },
    {
      label: 'Ledger Report',
      path: '/reports/ledger',
      icon: BookOpen,
      permission: ['reports.read', 'ledgers.read'],
    },
  ];

  const adminNavItems = [
    { label: 'User Management', path: '/users', icon: Users, permission: 'users.read' },
    { label: 'Role & Permissions', path: '/roles', icon: ShieldCheck, permission: 'roles.read' },
  ];

  const filterNav = (items) =>
    items.filter((item) => {
      if (!item.permission) return true;
      if (Array.isArray(item.permission)) {
        return isSuperAdmin || item.permission.some((p) => hasPermission(p));
      }
      return isSuperAdmin || hasPermission(item.permission);
    });

  const visibleGeneralNav = filterNav(generalNavItems);
  const visibleCompanyNav = filterNav(companyNavItems);
  const visibleMasterRecordsNav = filterNav(masterRecordsNavItems);
  const visibleAccountingNav = filterNav(accountingNavItems);
  const visibleTransactionNav = filterNav(transactionNavItems);
  const visibleReportNav = filterNav(reportNavItems);
  const visibleAdminNav = filterNav(adminNavItems);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="brand-badge">FIDS</div>
        <div>
          <div className="brand-title">Accounting ERP</div>
          <div className="brand-subtitle">Enterprise Edition</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {/* General Overview */}
        <div className="nav-section-title">General</div>
        {visibleGeneralNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {/* Company Management */}
        {visibleCompanyNav.length > 0 && (
          <>
            <div className="nav-section-title" style={{ marginTop: '0.85rem' }}>
              Company Management
            </div>
            {visibleCompanyNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </>
        )}

        {/* Financial Accounting */}
        {(visibleMasterRecordsNav.length > 0 || visibleAccountingNav.length > 0) && (
          <>
            <div className="nav-section-title" style={{ marginTop: '0.85rem' }}>
              Financial Accounting
            </div>

            {/* Master Records - Expandable Section */}
            {visibleMasterRecordsNav.length > 0 && (
              <div style={{ marginBottom: '0.35rem' }}>
                <button
                  type="button"
                  onClick={() => setMasterRecordsOpen((prev) => !prev)}
                  className={`nav-item ${isMasterRecordsActive ? 'active' : ''}`}
                  style={{
                    width: '100%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    border: 'none',
                    background: isMasterRecordsActive ? 'rgba(79, 70, 229, 0.12)' : 'transparent',
                    cursor: 'pointer',
                    textAlign: 'left',
                    padding: '0.55rem 0.75rem',
                  }}
                  title="Expand or collapse Master Records"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <FolderKanban
                      size={18}
                      style={{ color: isMasterRecordsActive ? '#4f46e5' : '#64748b' }}
                    />
                    <span style={{ fontWeight: 600, letterSpacing: '0.01em' }}>Master Records</span>
                  </div>
                  {masterRecordsOpen ? (
                    <ChevronDown size={15} style={{ color: '#64748b' }} />
                  ) : (
                    <ChevronRight size={15} style={{ color: '#64748b' }} />
                  )}
                </button>

                {masterRecordsOpen && (
                  <div
                    style={{
                      paddingLeft: '1.25rem',
                      marginTop: '0.2rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.15rem',
                    }}
                  >
                    {visibleMasterRecordsNav.map((subItem) => {
                      const SubIcon = subItem.icon;
                      return (
                        <NavLink
                          key={subItem.path}
                          to={subItem.path}
                          className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                          style={{ fontSize: '0.825rem', padding: '0.45rem 0.65rem' }}
                        >
                          <SubIcon size={16} />
                          <span>{subItem.label}</span>
                        </NavLink>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Accounting Masters */}
            {visibleAccountingNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </>
        )}

        {/* Transactions / Voucher Entry */}
        {visibleTransactionNav.length > 0 && (
          <>
            <div className="nav-section-title" style={{ marginTop: '0.85rem' }}>
              Transactions
            </div>
            {visibleTransactionNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </>
        )}

        {/* Accounting Reports */}
        {visibleReportNav.length > 0 && (
          <>
            <div className="nav-section-title" style={{ marginTop: '0.85rem' }}>
              Reports
            </div>
            {visibleReportNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </>
        )}

        {/* Administration */}
        {visibleAdminNav.length > 0 && (
          <>
            <div className="nav-section-title" style={{ marginTop: '0.85rem' }}>
              Administration
            </div>
            {visibleAdminNav.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                >
                  <Icon size={18} />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </>
        )}
      </nav>

      <div className="sidebar-footer">
        <div className="user-profile-badge">
          <div className="user-avatar">
            {(user?.name || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="user-info">
            <span className="user-name">{user?.name || 'User'}</span>
            <span className="user-role">
              {isSuperAdmin ? 'Super Admin' : user?.roles?.[0]?.name || 'Staff'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="btn btn-secondary"
          style={{ padding: '0.45rem', border: 'none', background: 'transparent', color: '#94a3b8' }}
          title="Sign out"
        >
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
}
