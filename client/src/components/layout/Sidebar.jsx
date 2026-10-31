import React from 'react';
import { NavLink } from 'react-router-dom';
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
  LogOut,
  FileText,
  CalendarDays,
  Scale,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Sidebar() {
  const { user, isSuperAdmin, hasPermission, logout } = useAuth();

  const generalNavItems = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  ];

  const companyNavItems = [
    { label: 'Company Management', path: '/companies', icon: Building2, permission: 'companies.read' },
    { label: 'Group Companies', path: '/groups', icon: Network, permission: 'groups.manage' },
    { label: 'Branch Management', path: '/branches', icon: GitBranch, permission: 'branches.manage' },
  ];

  const accountingNavItems = [
    { label: 'Chart of Accounts', path: '/accounting/chart-of-accounts', icon: FolderTree, permission: 'accounting_groups.read' },
    { label: 'Accounting Groups', path: '/accounting/groups', icon: Layers, permission: 'accounting_groups.read' },
    { label: 'Ledgers', path: '/accounting/ledgers', icon: BookOpen, permission: 'ledgers.read' },
    { label: 'Cost Categories', path: '/accounting/cost-categories', icon: Tag, permission: 'cost_categories.read' },
    { label: 'Cost Centres', path: '/accounting/cost-centres', icon: Target, permission: 'cost_centres.read' },
    { label: 'Voucher Types', path: '/accounting/voucher-types', icon: Receipt, permission: 'voucher_types.read' },
  ];

  const transactionNavItems = [
    { label: 'Voucher Entry', path: '/vouchers', icon: FileText, permission: 'vouchers.read' },
  ];

  const reportNavItems = [
    {
      label: 'Trial Balance',
      path: '/reports/trial-balance',
      icon: Scale,
      permission: ['reports.read', 'ledgers.read'],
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

        {/* Accounting Masters */}
        {visibleAccountingNav.length > 0 && (
          <>
            <div className="nav-section-title" style={{ marginTop: '0.85rem' }}>
              Accounting Masters
            </div>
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
