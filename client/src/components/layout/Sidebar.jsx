import React, { useEffect, useRef, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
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
  Wallet,
  Boxes,
  Link2,
  FileMinus2,
  ArrowLeftRight,
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  Truck,
  Briefcase,
  Contact,
  UserCheck,
  Building,
  MapPin,
  Settings,
  Repeat,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';
import { useSidebarAccordion } from '../../hooks/useSidebarAccordion.js';
import EnterpriseModulesMenu from './EnterpriseModulesMenu.jsx';
import InventoryManagementMenu from './InventoryManagementMenu.jsx';
import BreederSidebarMenu from './BreederSidebarMenu.jsx';
import HatcherySidebarMenu from './HatcherySidebarMenu.jsx';
import BroilerSidebarMenu from './BroilerSidebarMenu.jsx';

export default function Sidebar({ mobileOpen = false, onCloseMobile }) {
  const {
    user,
    isSuperAdmin,
    activeRoleContext,
    availableRoleContexts,
    switchRoleContext,
    hasPermission,
    getActiveRoleLabel,
    logout,
  } = useAuth();
  const { settings } = useSystemSettings();
  const location = useLocation();
  const navigate = useNavigate();
  const [switchingContext, setSwitchingContext] = useState(false);

  const isSupervisorContext = !isSuperAdmin && activeRoleContext === 'supervisor';

  const handleContextSwitch = async (ctx) => {
    if (!ctx || ctx.id === activeRoleContext || switchingContext) return;
    setSwitchingContext(true);
    try {
      const updated = await switchRoleContext(ctx.id);
      const nextPath = updated?.activeRoleContext === 'supervisor' ? '/breeder' : '/';
      navigate(nextPath, { replace: true });
    } finally {
      setSwitchingContext(false);
    }
  };

  // Collapsible sections state
  const isAccountingMastersActive = [
    '/master-records/groups',
    '/master-records/accounts',
    '/master-records/account-branch-mapping',
  ].some((p) => location.pathname.startsWith(p));

  const isPartyMastersActive = [
    '/master-management/vendors',
    '/master-management/customers',
    '/master-management/contractors',
    '/master-management/transporters',
    '/master-management/agents',
  ].some((p) => location.pathname.startsWith(p));

  const isEmployeeMastersActive = [
    '/master-management/employees',
    '/master-management/employee-financial-profile',
  ].some((p) => location.pathname.startsWith(p));

  const isConfigurationsActive = [
    '/master-records/tds-configuration',
    '/master-management/gst-tax-configuration',
    '/master-records/service-charges-others',
    '/master-management/batches',
  ].some((p) => location.pathname.startsWith(p));

  const isFpoMasterActive = location.pathname.startsWith('/fpo-management/fpo-master');
  const isVillageMasterActive = ['/master-records/villages', '/fpo-management/villages'].some((p) =>
    location.pathname.startsWith(p)
  );

  const isMasterRecordsActive =
    location.pathname.startsWith('/master-management') ||
    location.pathname.startsWith('/master-records') ||
    isAccountingMastersActive ||
    isPartyMastersActive ||
    isEmployeeMastersActive ||
    isConfigurationsActive ||
    isFpoMasterActive ||
    isVillageMasterActive;

  const isCompanyActive = ['/companies', '/groups', '/branches'].some((p) =>
    location.pathname.startsWith(p)
  );

  const isVouchersActive = location.pathname.startsWith('/vouchers');
  const isArActive = location.pathname.startsWith('/transaction/accounts-receivable');
  const isApActive =
    location.pathname.startsWith('/transaction/accounts-payable') ||
    location.pathname.startsWith('/accounting/service-order-records');
  const isTransactionActive = location.pathname.startsWith('/transaction') || isArActive || isApActive;
  const isAccountingActive =
    location.pathname.startsWith('/accounting') ||
    isVouchersActive ||
    isTransactionActive ||
    isMasterRecordsActive;
  const isReportsActive = location.pathname.startsWith('/reports');
  const isAdminActive = ['/users', '/roles', '/system-settings'].some((p) =>
    location.pathname.startsWith(p)
  );

  // Global collapsed-by-default accordion state across all ERP sections and nested submenus
  const accordion = useSidebarAccordion();
  const { isOpen, toggle, expandMany } = accordion;
  const hasMountedRef = useRef(false);

  // Preserve collapsed-by-default state on fresh load; expand parent chain only on in-app route navigation
  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    const keysToExpand = [];
    if (isMasterRecordsActive) {
      keysToExpand.push('financial_accounting', 'master_records');
      if (isAccountingMastersActive) keysToExpand.push('accounting_masters');
      if (isPartyMastersActive) keysToExpand.push('party_masters');
      if (isEmployeeMastersActive) keysToExpand.push('employee_masters');
      if (isConfigurationsActive) keysToExpand.push('configurations');
    }
    if (isCompanyActive) keysToExpand.push('company_management');
    if (isAccountingActive) keysToExpand.push('financial_accounting');
    if (isVouchersActive) keysToExpand.push('financial_accounting', 'voucher_operations');
    if (isTransactionActive) keysToExpand.push('financial_accounting', 'transactions');
    if (isArActive) keysToExpand.push('financial_accounting', 'transactions', 'accounts_receivable');
    if (isApActive) keysToExpand.push('financial_accounting', 'transactions', 'accounts_payable');
    if (isReportsActive) keysToExpand.push('reports_statements');
    if (location.pathname.startsWith('/breeder')) keysToExpand.push('breeder_module');
    if (location.pathname.startsWith('/hatchery')) {
      keysToExpand.push('hatchery_module');
      if (
        location.pathname.startsWith('/hatchery/machines') ||
        location.pathname.startsWith('/hatchery/incubation-settings') ||
        location.pathname.startsWith('/hatchery/test-inventory')
      ) {
        keysToExpand.push('hatchery_masters');
      }
    }
    if (location.pathname.startsWith('/commercial-broiler')) {
      keysToExpand.push('broiler_module');
      if (location.pathname.startsWith('/commercial-broiler/masters')) {
        keysToExpand.push('broiler_masters');
      }
    }
    if (isAdminActive) keysToExpand.push('administration');

    if (keysToExpand.length > 0) {
      expandMany(keysToExpand);
    }
  }, [location.pathname]);

  const generalNavItems = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  ];

  // Company-Level Management
  const companyNavItems = [
    { label: 'Company Profile', path: '/companies', icon: Building2, permission: ['companies.read', 'companies.create'] },
    { label: 'Group Management', path: '/groups', icon: Network, permission: 'groups.manage' },
    { label: 'Branch Management', path: '/branches', icon: GitBranch, permission: 'branches.manage' },
  ];

  // Master Records Categories (Centralized under Company Management)
  // A. Accounting Masters
  const accountingMastersNavItems = [
    { label: 'Group Master', path: '/master-records/groups', icon: Layers, permission: 'accounting_groups.read' },
    { label: 'Account / Ledger Master', path: '/master-records/accounts', icon: BookOpenCheck, permission: 'ledgers.read' },
    {
      label: 'Account Branch Mapping',
      path: '/master-records/account-branch-mapping',
      icon: GitFork,
      permission: ['branches.manage', 'branches.read', 'ledgers.read'],
    },
  ];

  // B. Party Masters
  const partyMastersNavItems = [
    { label: 'Supplier Profile', path: '/master-management/vendors', icon: Truck, permission: 'suppliers.read' },
    { label: 'Buyer Profile', path: '/master-management/customers', icon: Users, permission: 'buyers.read' },
    { label: 'Contractor Master', path: '/master-management/contractors', icon: Briefcase, permission: 'ledgers.read' },
    { label: 'Transporter Master', path: '/master-management/transporters', icon: Truck, permission: 'ledgers.read' },
    { label: 'Agent / Broker Master', path: '/master-management/agents', icon: Contact, permission: 'ledgers.read' },
  ];

  // C. Employee Masters
  const workforceNavItems = [
    { label: 'Employee Master', path: '/master-management/employees', icon: UserCheck, permission: 'employees.read' },
    { label: 'Employee Financial Profile', path: '/master-management/employee-financial-profile', icon: CreditCard, permission: 'employees.read' },
  ];

  // D. Configurations & Tools
  const configurationsNavItems = [
    { label: 'TDS Configuration', path: '/master-records/tds-configuration', icon: BadgePercent, permission: ['tds_configuration.read', 'ledgers.read'], companyUserOnly: true },
    { label: 'GST / Tax Configuration', path: '/master-management/gst-tax-configuration', icon: BadgePercent, permission: ['gst_configuration.read', 'ledgers.read'], companyUserOnly: true },
    { label: 'Service Charges – Others', path: '/master-records/service-charges-others', icon: FileSpreadsheet, permission: ['service_charges_others.read', 'ledgers.read'], companyUserOnly: true },
  ];

  // E. FPO Master & Village Master (inside Master Records)
  const fpoMastersNavItems = [
    { label: 'FPO Master', path: '/fpo-management/fpo-master', icon: Building2, permission: 'fpo.read' },
    { label: 'Village Master', path: '/master-records/villages', icon: MapPin, permission: 'village_master.read' },
    { label: 'Village Mapping', path: '/fpo-management/villages', icon: MapPin, permission: 'village.read' },
    { label: 'Service Provider Profile', path: '/master-management/service-providers', icon: UserCheck, permission: 'service_providers.read' },
    { label: 'Sundry Debtors Profile', path: '/master-management/sundry-debtors', icon: Users, permission: 'sundry_debtors.read' },
    { label: 'Sundry Creditor Profile', path: '/master-management/sundry-creditors', icon: Building2, permission: 'sundry_creditors.read' },
  ];

  // Voucher Operations Submodules
  // Note: Inventory Vouchers and Voucher Link Register are preserved in the codebase for future
  // module integration with the Inventory developer, but hidden from the current Accounting workspace navigation.
  const SHOW_INVENTORY_MODULE = false;

  const voucherNavItems = [
    { label: 'Accounting Vouchers', path: '/vouchers/accounting', icon: Scale, permission: 'vouchers.read' },
    ...(SHOW_INVENTORY_MODULE
      ? [
          { label: 'Inventory Vouchers', path: '/vouchers/inventory', icon: Boxes, permission: 'vouchers.read' },
          { label: 'Voucher Link Register', path: '/vouchers/link-register', icon: Link2, permission: 'vouchers.read' },
        ]
      : []),
  ];

  // Transaction Submodules
  const arNavItems = [
    {
      label: 'Cash Receipt',
      path: '/transaction/accounts-receivable/cash-receipt',
      icon: Receipt,
      permission: 'vouchers.create',
    },
    {
      label: 'Bank Receipt',
      path: '/transaction/accounts-receivable/bank-receipt',
      icon: Landmark,
      permission: 'vouchers.create',
    },
    {
      label: 'Credit Note',
      path: '/transaction/accounts-receivable/credit-note',
      icon: FileMinus2,
      permission: 'vouchers.create',
    },
    {
      label: 'Manual Bill Allocation',
      path: '/accounting/manual-bill-allocation',
      icon: Layers,
      permission: ['vouchers.read', 'ledgers.read'],
    },
    {
      label: 'Receivables Overview',
      path: '/transaction/accounts-receivable',
      icon: ArrowDownLeft,
      permission: ['transactions.read', 'ledgers.read', 'vouchers.read'],
    },
  ];

  const apNavItems = [
    {
      label: 'Cash Payment',
      path: '/transaction/accounts-payable/cash-payment',
      icon: Wallet,
      permission: 'vouchers.create',
    },
    {
      label: 'Bank Payment',
      path: '/transaction/accounts-payable/bank-payment',
      icon: Landmark,
      permission: 'vouchers.create',
    },
    {
      label: 'Debit Note',
      path: '/transaction/accounts-payable/debit-note',
      icon: FileMinus2,
      permission: 'vouchers.create',
    },
    {
      label: 'Service Orders (SOR)',
      path: '/accounting/service-order-records',
      icon: FileSpreadsheet,
      permission: ['vouchers.read', 'ledgers.read'],
    },
    {
      label: 'Payables Overview',
      path: '/transaction/accounts-payable',
      icon: ArrowUpRight,
      permission: ['transactions.read', 'ledgers.read', 'vouchers.read'],
    },
  ];

  // Financial Accounting Core Modules
  const financialAccountingNavItems = [
    { label: 'Ledgers & Reports', path: '/accounting/ledgers', icon: BookOpen, permission: 'ledgers.read' },
    {
      label: 'Banking & Reconciliation',
      path: '/accounting/banking',
      icon: Landmark,
      permission: ['banking.read', 'reports.read'],
    },
    {
      label: 'Credit Limits & Outstanding',
      path: '/accounting/outstanding',
      icon: CreditCard,
      permission: ['credit_limits.read', 'reports.read', 'ledgers.read'],
    },
    {
      label: 'Manual Bill Allocation & Hold',
      path: '/accounting/manual-bill-allocation',
      icon: Layers,
      permission: ['vouchers.read', 'ledgers.read'],
    },
    {
      label: 'Interest Calculation',
      path: '/accounting/interest-parameters',
      icon: Percent,
      permission: ['interest_calculation.read', 'ledgers.read'],
    },
    {
      label: 'Budget Management',
      path: '/accounting/budgets',
      icon: Calculator,
      permission: ['budgets.read', 'accounting_groups.read'],
    },
    { label: 'Cost Centres & Categories', path: '/accounting/cost-centres', icon: Target, permission: ['cost_centres.read', 'cost_categories.read'] },
    { label: 'Chart of Accounts', path: '/accounting/chart-of-accounts', icon: FolderTree, permission: 'accounting_groups.read' },
    { label: 'Voucher Types', path: '/accounting/voucher-types', icon: Receipt, permission: 'voucher_types.read' },
  ];

  // Dedicated Central Reports & Statements
  const reportNavItems = [
    {
      label: 'Day Book',
      path: '/reports/daybook',
      icon: CalendarDays,
      permission: ['reports.read', 'vouchers.read'],
    },
    {
      label: 'Cash Book',
      path: '/reports/cash-book',
      icon: Wallet,
      permission: ['reports.read', 'banking.read', 'ledgers.read'],
    },
    {
      label: 'Bank Book',
      path: '/reports/bank-book',
      icon: Landmark,
      permission: ['reports.read', 'banking.read', 'ledgers.read'],
    },
    {
      label: 'Ledger Report',
      path: '/reports/ledger',
      icon: BookOpen,
      permission: ['reports.read', 'ledgers.read'],
    },
    {
      label: 'Trial Balance',
      path: '/reports/trial-balance',
      icon: Scale,
      permission: ['reports.read', 'ledgers.read'],
    },
    {
      label: 'Profit & Loss Statement',
      path: '/reports/profit-loss',
      icon: TrendingUp,
      permission: ['reports.read', 'ledgers.read'],
    },
    {
      label: 'Balance Sheet',
      path: '/reports/balance-sheet',
      icon: FileSpreadsheet,
      permission: ['reports.read', 'ledgers.read'],
    },
    {
      label: 'Cash Flow Statement',
      path: '/reports/cash-flow',
      icon: Layers,
      permission: ['reports.read', 'ledgers.read', 'vouchers.read'],
    },
    {
      label: 'GST Reports',
      path: '/reports/gst',
      icon: BadgePercent,
      permission: ['reports.read', 'ledgers.read', 'vouchers.read'],
    },
    {
      label: 'Receivable Ageing',
      path: '/reports/receivable-ageing',
      icon: Clock,
      permission: ['reports.read', 'ledgers.read', 'vouchers.read'],
    },
    {
      label: 'Payable Ageing',
      path: '/reports/payable-ageing',
      icon: Clock,
      permission: ['reports.read', 'ledgers.read', 'vouchers.read'],
    },
    {
      label: 'Cost Centre Reports',
      path: '/reports/cost-centres',
      icon: Target,
      permission: ['cost_centres.read', 'reports.read', 'ledgers.read'],
    },
  ];

  const adminNavItems = [
    { label: 'User Management', path: '/users', icon: Users, permission: 'users.read' },
    { label: 'Role & Permissions', path: '/roles', icon: ShieldCheck, permission: 'roles.read' },
    { label: 'System Settings', path: '/system-settings', icon: Settings, superAdminOnly: true },
  ];

  const filterNav = (items) =>
    items.filter((item) => {
      if (item.superAdminOnly) return isSuperAdmin;
      if (item.companyUserOnly && isSuperAdmin) return false;
      if (!item.permission) return true;
      if (Array.isArray(item.permission)) {
        return item.permission.some((p) => hasPermission(p));
      }
      return hasPermission(item.permission);
    });

  const visibleGeneralNav = filterNav(generalNavItems);
  const visibleCompanyNav = filterNav(companyNavItems);
  const visibleAccountingMastersNav = filterNav(accountingMastersNavItems);
  const visiblePartyMastersNav = filterNav(partyMastersNavItems);
  const visibleEmployeeMastersNav = filterNav(workforceNavItems);
  const visibleConfigurationsNav = filterNav(configurationsNavItems);
  const visibleFpoMastersNav = filterNav(fpoMastersNavItems);
  const hasMasterRecordsVisible =
    visibleAccountingMastersNav.length > 0 ||
    visiblePartyMastersNav.length > 0 ||
    visibleEmployeeMastersNav.length > 0 ||
    visibleConfigurationsNav.length > 0 ||
    visibleFpoMastersNav.length > 0;

  const visibleVoucherNav = filterNav(voucherNavItems);
  const visibleArNav = filterNav(arNavItems);
  const visibleApNav = filterNav(apNavItems);
  const visibleTransactionNav = [...visibleArNav, ...visibleApNav];
  const visibleAccountingNav = filterNav(financialAccountingNavItems);
  const visibleReportNav = filterNav(reportNavItems);
  const visibleAdminNav = filterNav(adminNavItems);

  return (
    <aside className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Primary Navigation">
      <div className="sidebar-header">
        {settings?.branding?.logoUrl ? (
          <img
            src={settings.branding.logoUrl}
            alt={settings.branding.erpName || 'ERP Logo'}
            className="brand-logo-img"
          />
        ) : (
          <div className="brand-badge">{settings?.branding?.erpName || 'FIDS'}</div>
        )}
        <div className="brand-text-wrap">
          <div className="brand-title">
            {settings?.branding?.logoUrl
              ? `${settings?.branding?.erpName || 'FIDS'} ${settings?.branding?.erpSubtitle || ''}`.trim()
              : settings?.branding?.erpSubtitle || 'Accounting ERP'}
          </div>
          <div className="brand-subtitle">
            {isSupervisorContext ? 'Breeder Operations' : 'Enterprise Edition'}
          </div>
        </div>
        {typeof onCloseMobile === 'function' && (
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onCloseMobile}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        )}
      </div>

      <nav className="sidebar-nav" aria-label="Main Modules">
        {isSupervisorContext ? (
          <BreederSidebarMenu accordion={accordion} supervisorOnly />
        ) : (
          <>
            {/* General / Dashboard */}
            {visibleGeneralNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
            >
              <Icon size={16} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}

        {/* Company Management Section */}
        {visibleCompanyNav.length > 0 && (
          <div style={{ marginTop: '0.4rem' }}>
            <button
              type="button"
              aria-expanded={isOpen('company_management')}
              onClick={() => toggle('company_management')}
              className="nav-section-header-btn"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '0.35rem 0.65rem',
              }}
              title="Expand or collapse Company Management"
            >
              <span className="nav-section-title" style={{ padding: 0 }}>
                Company Management
              </span>
              {isOpen('company_management') ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {isOpen('company_management') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
                {/* 1. Company Profile, Group Management, Branch Management */}
                {visibleCompanyNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                      style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Financial Accounting Section (strictly excluded for platform Super Admin) */}
        {!isSuperAdmin && (visibleAccountingNav.length > 0 || hasMasterRecordsVisible || visibleVoucherNav.length > 0 || visibleTransactionNav.length > 0) && (
          <div style={{ marginTop: '0.5rem' }}>
            <button
              type="button"
              aria-expanded={isOpen('financial_accounting')}
              onClick={() => toggle('financial_accounting')}
              className="nav-section-header-btn"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '0.35rem 0.65rem',
              }}
              title="Expand or collapse Financial Accounting"
            >
              <span className="nav-section-title" style={{ padding: 0 }}>
                Financial Accounting
              </span>
              {isOpen('financial_accounting') ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {isOpen('financial_accounting') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>

                {/* 1. Master Records Sub-group (First submenu under Financial Accounting) */}
                {hasMasterRecordsVisible && (
                  <div className="nav-subblock">
                    <button
                      type="button"
                      aria-expanded={isOpen('master_records')}
                      onClick={() => toggle('master_records')}
                      className={`nav-item nav-group-toggle nav-group-toggle--level1 ${isMasterRecordsActive ? 'is-parent-active' : ''}`}
                      title="Expand or collapse Master Records"
                    >
                      <div className="nav-item-main">
                        <FolderKanban size={15} aria-hidden="true" />
                        <span className="nav-item-label">Master Records</span>
                      </div>
                      {isOpen('master_records') ? (
                        <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                      ) : (
                        <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                      )}
                    </button>

                    {isOpen('master_records') && (
                      <div className="nav-subtree">
                        {/* A. Accounting Masters Sub-group */}
                        {visibleAccountingMastersNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem' }}>
                            <button
                              type="button"
                              aria-expanded={isOpen('accounting_masters')}
                              onClick={() => toggle('accounting_masters')}
                              className={`nav-item ${isAccountingMastersActive ? 'active' : ''}`}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                border: 'none',
                                background: isAccountingMastersActive ? 'rgba(79, 70, 229, 0.08)' : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                padding: '0.34rem 0.55rem',
                                fontSize: '0.79rem',
                              }}
                              title="Expand or collapse Accounting Masters"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                                <Layers size={14} style={{ color: isAccountingMastersActive ? '#4f46e5' : '#64748b' }} />
                                <span style={{ fontWeight: 600 }}>Accounting Masters</span>
                              </div>
                              {isOpen('accounting_masters') ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {isOpen('accounting_masters') && (
                              <div
                                style={{
                                  paddingLeft: '0.8rem',
                                  marginTop: '0.1rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.1rem',
                                  borderLeft: '1px solid rgba(255, 255, 255, 0.06)',
                                  marginLeft: '0.65rem',
                                }}
                              >
                                {visibleAccountingMastersNav.map((subItem) => {
                                  const SubIcon = subItem.icon;
                                  return (
                                    <NavLink
                                      key={subItem.path}
                                      to={subItem.path}
                                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                                      style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem' }}
                                    >
                                      <SubIcon size={13} />
                                      <span>{subItem.label}</span>
                                    </NavLink>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* B. Party Masters Sub-group */}
                        {visiblePartyMastersNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem' }}>
                            <button
                              type="button"
                              aria-expanded={isOpen('party_masters')}
                              onClick={() => toggle('party_masters')}
                              className={`nav-item ${isPartyMastersActive ? 'active' : ''}`}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                border: 'none',
                                background: isPartyMastersActive ? 'rgba(79, 70, 229, 0.08)' : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                padding: '0.34rem 0.55rem',
                                fontSize: '0.79rem',
                              }}
                              title="Expand or collapse Party Masters"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                                <Users size={14} style={{ color: isPartyMastersActive ? '#4f46e5' : '#64748b' }} />
                                <span style={{ fontWeight: 600 }}>Party Masters</span>
                              </div>
                              {isOpen('party_masters') ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {isOpen('party_masters') && (
                              <div
                                style={{
                                  paddingLeft: '0.8rem',
                                  marginTop: '0.1rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.1rem',
                                  borderLeft: '1px solid rgba(255, 255, 255, 0.06)',
                                  marginLeft: '0.65rem',
                                }}
                              >
                                {visiblePartyMastersNav.map((subItem) => {
                                  const SubIcon = subItem.icon;
                                  return (
                                    <NavLink
                                      key={subItem.path}
                                      to={subItem.path}
                                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                                      style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem' }}
                                    >
                                      <SubIcon size={13} />
                                      <span>{subItem.label}</span>
                                    </NavLink>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* C. Employee Masters Sub-group */}
                        {visibleEmployeeMastersNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem' }}>
                            <button
                              type="button"
                              aria-expanded={isOpen('employee_masters')}
                              onClick={() => toggle('employee_masters')}
                              className={`nav-item ${isEmployeeMastersActive ? 'active' : ''}`}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                border: 'none',
                                background: isEmployeeMastersActive ? 'rgba(79, 70, 229, 0.08)' : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                padding: '0.34rem 0.55rem',
                                fontSize: '0.79rem',
                              }}
                              title="Expand or collapse Employee Masters"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                                <UserCheck size={14} style={{ color: isEmployeeMastersActive ? '#4f46e5' : '#64748b' }} />
                                <span style={{ fontWeight: 600 }}>Employee Masters</span>
                              </div>
                              {isOpen('employee_masters') ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {isOpen('employee_masters') && (
                              <div
                                style={{
                                  paddingLeft: '0.8rem',
                                  marginTop: '0.1rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.1rem',
                                  borderLeft: '1px solid rgba(255, 255, 255, 0.06)',
                                  marginLeft: '0.65rem',
                                }}
                              >
                                {visibleEmployeeMastersNav.map((subItem) => {
                                  const SubIcon = subItem.icon;
                                  return (
                                    <NavLink
                                      key={subItem.path}
                                      to={subItem.path}
                                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                                      style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem' }}
                                    >
                                      <SubIcon size={13} />
                                      <span>{subItem.label}</span>
                                    </NavLink>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {/* D. Configurations Sub-group */}
                        {visibleConfigurationsNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem' }}>
                            <button
                              type="button"
                              aria-expanded={isOpen('configurations')}
                              onClick={() => toggle('configurations')}
                              className={`nav-item ${isConfigurationsActive ? 'active' : ''}`}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                border: 'none',
                                background: isConfigurationsActive ? 'rgba(79, 70, 229, 0.08)' : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                padding: '0.34rem 0.55rem',
                                fontSize: '0.79rem',
                              }}
                              title="Expand or collapse Configurations"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                                <BadgePercent size={14} style={{ color: isConfigurationsActive ? '#4f46e5' : '#64748b' }} />
                                <span style={{ fontWeight: 600 }}>Configurations</span>
                              </div>
                              {isOpen('configurations') ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {isOpen('configurations') && (
                              <div
                                style={{
                                  paddingLeft: '0.8rem',
                                  marginTop: '0.1rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.1rem',
                                  borderLeft: '1px solid rgba(255, 255, 255, 0.06)',
                                  marginLeft: '0.65rem',
                                }}
                              >
                                {visibleConfigurationsNav.map((subItem) => {
                                  const SubIcon = subItem.icon;
                                  return (
                                    <NavLink
                                      key={subItem.path}
                                      to={subItem.path}
                                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                                      style={{ fontSize: '0.78rem', padding: '0.3rem 0.5rem' }}
                                    >
                                      <SubIcon size={13} />
                                      <span>{subItem.label}</span>
                                    </NavLink>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                        {/* E. FPO Master (direct link inside Master Records) */}
                        {visibleFpoMastersNav.map((subItem) => {
                          const SubIcon = subItem.icon;
                          return (
                            <NavLink
                              key={subItem.path}
                              to={subItem.path}
                              onClick={onCloseMobile}
                              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.55rem',
                                padding: '0.34rem 0.55rem',
                                fontSize: '0.79rem',
                                fontWeight: 600,
                                marginBottom: '0.1rem',
                              }}
                            >
                              <SubIcon size={14} style={{ color: isFpoMasterActive ? '#4f46e5' : '#64748b' }} />
                              <span>{subItem.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* 2. Voucher Operations - Expandable Sub-group */}
                {visibleVoucherNav.length > 0 && (
                  <div style={{ marginBottom: '0.15rem' }}>
                    <button
                      type="button"
                      aria-expanded={isOpen('voucher_operations')}
                      onClick={() => toggle('voucher_operations')}
                      className={`nav-item ${isVouchersActive ? 'active' : ''}`}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        border: 'none',
                        background: isVouchersActive ? 'rgba(79, 70, 229, 0.12)' : 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                        padding: '0.42rem 0.65rem',
                        fontSize: '0.83rem',
                      }}
                      title="Expand or collapse Voucher Operations"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <FileText
                          size={16}
                          style={{ color: isVouchersActive ? '#4f46e5' : '#64748b' }}
                        />
                        <span style={{ fontWeight: 600 }}>Voucher Operations</span>
                      </div>
                      {isOpen('voucher_operations') ? (
                        <ChevronDown size={13} style={{ color: '#64748b' }} />
                      ) : (
                        <ChevronRight size={13} style={{ color: '#64748b' }} />
                      )}
                    </button>

                    {isOpen('voucher_operations') && (
                      <div
                        style={{
                          paddingLeft: '1rem',
                          marginTop: '0.1rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.1rem',
                          borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
                          marginLeft: '0.75rem',
                        }}
                      >
                        {visibleVoucherNav.map((subItem) => {
                          const SubIcon = subItem.icon;
                          return (
                            <NavLink
                              key={subItem.path}
                              to={subItem.path}
                              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                              style={{ fontSize: '0.8rem', padding: '0.35rem 0.55rem' }}
                            >
                              <SubIcon size={14} />
                              <span>{subItem.label}</span>
                            </NavLink>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Transaction - Expandable Sub-group */}
                {visibleTransactionNav.length > 0 && (
                  <div className="nav-subblock">
                    <button
                      type="button"
                      aria-expanded={isOpen('transactions')}
                      onClick={() => toggle('transactions')}
                      className={`nav-item nav-group-toggle nav-group-toggle--level1 ${isTransactionActive ? 'is-parent-active' : ''}`}
                      title="Expand or collapse Transaction"
                    >
                      <div className="nav-item-main">
                        <ArrowLeftRight size={15} aria-hidden="true" />
                        <span className="nav-item-label">Transaction</span>
                      </div>
                      {isOpen('transactions') ? (
                        <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                      ) : (
                        <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                      )}
                    </button>

                    {isOpen('transactions') && (
                      <div className="nav-subtree">
                        {/* Accounts Receivable nested expandable */}
                        <div className="nav-subblock">
                          <button
                            type="button"
                            aria-expanded={isOpen('accounts_receivable')}
                            onClick={() => toggle('accounts_receivable')}
                            className={`nav-item nav-group-toggle ${isArActive ? 'is-parent-active' : ''}`}
                            title="Expand or collapse Accounts Receivable"
                          >
                            <div className="nav-item-main">
                              <ArrowDownLeft size={14} aria-hidden="true" />
                              <span className="nav-item-label">Accounts Receivable</span>
                            </div>
                            {isOpen('accounts_receivable') ? (
                              <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                            ) : (
                              <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                            )}
                          </button>

                          {isOpen('accounts_receivable') && (
                            <div className="nav-subtree nav-subtree--leaf">
                              {visibleArNav.map((subItem) => {
                                const SubIcon = subItem.icon;
                                return (
                                  <NavLink
                                    key={subItem.path}
                                    to={subItem.path}
                                    end={subItem.path === '/transaction/accounts-receivable'}
                                    className={({ isActive }) => `nav-item nav-item--sub ${isActive ? 'active' : ''}`}
                                    title={subItem.label}
                                  >
                                    <SubIcon size={14} aria-hidden="true" />
                                    <span className="nav-item-label">{subItem.label}</span>
                                  </NavLink>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Accounts Payable nested expandable */}
                        {visibleApNav.length > 0 && (
                          <div className="nav-subblock">
                            <button
                              type="button"
                              aria-expanded={isOpen('accounts_payable')}
                              onClick={() => toggle('accounts_payable')}
                              className={`nav-item nav-group-toggle ${isApActive ? 'is-parent-active' : ''}`}
                              title="Expand or collapse Accounts Payable"
                            >
                              <div className="nav-item-main">
                                <ArrowUpRight size={14} aria-hidden="true" />
                                <span className="nav-item-label">Accounts Payable</span>
                              </div>
                              {isOpen('accounts_payable') ? (
                                <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                              ) : (
                                <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                              )}
                            </button>

                            {isOpen('accounts_payable') && (
                              <div className="nav-subtree nav-subtree--leaf">
                                {visibleApNav.map((subItem) => {
                                  const SubIcon = subItem.icon;
                                  return (
                                    <NavLink
                                      key={subItem.path}
                                      to={subItem.path}
                                      end={subItem.path === '/transaction/accounts-payable'}
                                      className={({ isActive }) => `nav-item nav-item--sub ${isActive ? 'active' : ''}`}
                                      title={subItem.label}
                                    >
                                      <SubIcon size={14} aria-hidden="true" />
                                      <span className="nav-item-label">{subItem.label}</span>
                                    </NavLink>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Accounting Modules */}
                {visibleAccountingNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                      style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Reports & Statements Section */}
        {visibleReportNav.length > 0 && (
          <div style={{ marginTop: '0.5rem' }}>
            <button
              type="button"
              aria-expanded={isOpen('reports_statements')}
              onClick={() => toggle('reports_statements')}
              className="nav-section-header-btn"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '0.35rem 0.65rem',
              }}
              title="Expand or collapse Reports & Statements"
            >
              <span className="nav-section-title" style={{ padding: 0 }}>
                Reports & Statements
              </span>
              {isOpen('reports_statements') ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {isOpen('reports_statements') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
                {visibleReportNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                      style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Inventory Management (Masters Record, Inventory Transactions) */}
        <InventoryManagementMenu accordion={accordion} />

        {/* Breeder Module (Integrated Operational Module) */}
        <BreederSidebarMenu accordion={accordion} />

        {/* Hatchery Module (Integrated Operational Module) */}
        <HatcherySidebarMenu accordion={accordion} />

        {/* Commercial Broiler Division (Main Menu immediately below Hatchery) */}
        <BroilerSidebarMenu accordion={accordion} />

        {/* Planned ERP Modules */}
        <EnterpriseModulesMenu accordion={accordion} />

        {/* Administration Section */}
        {visibleAdminNav.length > 0 && (
          <div style={{ marginTop: '0.5rem' }}>
            <button
              type="button"
              aria-expanded={isOpen('administration')}
              onClick={() => toggle('administration')}
              className="nav-section-header-btn"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '0.35rem 0.65rem',
              }}
              title="Expand or collapse Administration"
            >
              <span className="nav-section-title" style={{ padding: 0 }}>
                Administration
              </span>
              {isOpen('administration') ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {isOpen('administration') && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
                {visibleAdminNav.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                      style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
                    >
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        )}
          </>
        )}
      </nav>

      {/* Multi-Role Active Context Switcher */}
      {availableRoleContexts.length > 1 && (
        <div
          className="sidebar-role-switcher"
          style={{
            margin: '0 0.75rem 0.55rem',
            padding: '0.5rem 0.6rem',
            borderRadius: '8px',
            backgroundColor: 'rgba(15, 23, 42, 0.55)',
            border: '1px solid rgba(148, 163, 184, 0.22)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.67rem',
              fontWeight: 700,
              letterSpacing: '0.05em',
              textTransform: 'uppercase',
              color: '#94a3b8',
              marginBottom: '0.35rem',
            }}
          >
            <Repeat size={11} aria-hidden="true" />
            <span>Switch Role Context</span>
          </div>
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            {availableRoleContexts.map((ctx) => {
              const isActiveCtx = ctx.id === activeRoleContext;
              return (
                <button
                  key={ctx.id}
                  type="button"
                  disabled={switchingContext || isActiveCtx}
                  onClick={() => handleContextSwitch(ctx)}
                  title={`Switch to ${ctx.label} (${ctx.id === 'supervisor' ? 'Breeder Only' : 'Accounting ERP'})`}
                  style={{
                    flex: 1,
                    padding: '0.32rem 0.45rem',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    borderRadius: '6px',
                    border: isActiveCtx
                      ? '1px solid rgba(56, 189, 248, 0.6)'
                      : '1px solid rgba(148, 163, 184, 0.22)',
                    backgroundColor: isActiveCtx
                      ? ctx.id === 'supervisor'
                        ? 'rgba(5, 150, 105, 0.28)'
                        : 'rgba(37, 99, 235, 0.28)'
                      : 'transparent',
                    color: isActiveCtx ? '#f8fafc' : '#cbd5e1',
                    cursor: isActiveCtx || switchingContext ? 'default' : 'pointer',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {ctx.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Profile */}
      <div className="sidebar-footer">
        <div className="user-profile-badge">
          <div className="user-avatar">
            {(user?.name || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="user-info">
            <span className="user-name">{user?.name || 'User'}</span>
            <span className="user-role">
              {getActiveRoleLabel()}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="sidebar-logout-btn"
          title="Sign out"
          aria-label="Sign out"
        >
          <LogOut size={16} aria-hidden="true" />
        </button>
      </div>
    </aside>
  );
}
