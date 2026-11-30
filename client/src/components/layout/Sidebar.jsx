import React, { useState, useEffect } from 'react';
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
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Sidebar() {
  const { user, isSuperAdmin, hasPermission, logout } = useAuth();
  const location = useLocation();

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

  const isSupportingMastersActive = [
    '/master-management/payment-terms',
    '/master-management/departments',
    '/master-management/locations',
  ].some((p) => location.pathname.startsWith(p)) || location.search.includes('tab=accounts');

  const isConfigurationsActive = [
    '/master-records/tds-configuration',
    '/master-management/gst-tax-configuration',
    '/master-records/service-charges-others',
  ].some((p) => location.pathname.startsWith(p));

  const isMasterRecordsActive =
    location.pathname.startsWith('/master-management') ||
    location.pathname.startsWith('/master-records') ||
    isAccountingMastersActive ||
    isPartyMastersActive ||
    isEmployeeMastersActive ||
    isSupportingMastersActive ||
    isConfigurationsActive;

  const isCompanyActive =
    ['/companies', '/groups', '/branches'].some((p) => location.pathname.startsWith(p)) ||
    isMasterRecordsActive;

  const isVouchersActive = location.pathname.startsWith('/vouchers');
  const isTransactionActive = location.pathname.startsWith('/transaction');
  const isArActive = location.pathname.startsWith('/transaction/accounts-receivable');
  const isApActive = location.pathname.startsWith('/transaction/accounts-payable');
  const isAccountingActive = location.pathname.startsWith('/accounting') || isVouchersActive || isTransactionActive;
  const isReportsActive = location.pathname.startsWith('/reports');
  const isAdminActive = ['/users', '/roles'].some((p) => location.pathname.startsWith(p));

  const [companyOpen, setCompanyOpen] = useState(true);
  const [masterRecordsOpen, setMasterRecordsOpen] = useState(isMasterRecordsActive);
  const [accountingMastersOpen, setAccountingMastersOpen] = useState(isAccountingMastersActive);
  const [partyMastersOpen, setPartyMastersOpen] = useState(isPartyMastersActive);
  const [employeeMastersOpen, setEmployeeMastersOpen] = useState(isEmployeeMastersActive);
  const [supportingMastersOpen, setSupportingMastersOpen] = useState(isSupportingMastersActive);
  const [configurationsOpen, setConfigurationsOpen] = useState(isConfigurationsActive);

  const [vouchersOpen, setVouchersOpen] = useState(true);
  const [transactionOpen, setTransactionOpen] = useState(true);
  const [arOpen, setArOpen] = useState(true);
  const [apOpen, setApOpen] = useState(true);
  const [accountingOpen, setAccountingOpen] = useState(true);
  const [reportsOpen, setReportsOpen] = useState(true);
  const [adminOpen, setAdminOpen] = useState(true);

  // Auto-expand sections when navigating to a child page
  useEffect(() => {
    if (isMasterRecordsActive) {
      setCompanyOpen(true);
      setMasterRecordsOpen(true);
      if (isAccountingMastersActive) setAccountingMastersOpen(true);
      if (isPartyMastersActive) setPartyMastersOpen(true);
      if (isEmployeeMastersActive) setEmployeeMastersOpen(true);
      if (isSupportingMastersActive) setSupportingMastersOpen(true);
      if (isConfigurationsActive) setConfigurationsOpen(true);
    }
    if (isCompanyActive) setCompanyOpen(true);
    if (isVouchersActive) setVouchersOpen(true);
    if (isTransactionActive) setTransactionOpen(true);
    if (isArActive) setArOpen(true);
    if (isApActive) setApOpen(true);
  }, [
    isMasterRecordsActive,
    isAccountingMastersActive,
    isPartyMastersActive,
    isEmployeeMastersActive,
    isSupportingMastersActive,
    isConfigurationsActive,
    isCompanyActive,
    isVouchersActive,
    isTransactionActive,
    isArActive,
    isApActive,
  ]);

  const generalNavItems = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
  ];

  // Company-Level Management
  const companyNavItems = [
    { label: 'Company Profile', path: '/companies', icon: Building2, permission: 'companies.read' },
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
    { label: 'Vendor / Supplier Master', path: '/master-management/vendors', icon: Truck, permission: 'ledgers.read' },
    { label: 'Customer / Buyer Master', path: '/master-management/customers', icon: Users, permission: 'ledgers.read' },
    { label: 'Contractor Master', path: '/master-management/contractors', icon: Briefcase, permission: 'ledgers.read' },
    { label: 'Transporter Master', path: '/master-management/transporters', icon: Truck, permission: 'ledgers.read' },
    { label: 'Agent / Broker Master', path: '/master-management/agents', icon: Contact, permission: 'ledgers.read' },
    { label: 'Contact Directory', path: '/master-management/contacts', icon: Users, permission: 'ledgers.read' },
  ];

  // C. Employee Masters
  const workforceNavItems = [
    { label: 'Employee Master', path: '/master-management/employees', icon: UserCheck, permission: 'ledgers.read' },
    { label: 'Employee Financial Profile', path: '/master-management/employee-financial-profile', icon: CreditCard, permission: 'ledgers.read' },
  ];

  // D. Supporting Masters
  const supportingMastersNavItems = [
    { label: 'Bank Master', path: '/accounting/banking?tab=accounts', icon: Landmark, permission: ['banking.read', 'ledgers.read'] },
    { label: 'Payment Terms', path: '/master-management/payment-terms', icon: Clock, permission: 'companies.read' },
    { label: 'Cost Centre', path: '/accounting/cost-centres', icon: Target, permission: 'cost_centres.read' },
    { label: 'Department', path: '/master-management/departments', icon: Building, permission: 'companies.read' },
    { label: 'Location', path: '/master-management/locations', icon: MapPin, permission: 'companies.read' },
    { label: 'Client Data Import', path: '/master-management/data-import', icon: Upload, permission: ['ledgers.create', 'companies.read'] },
  ];

  // E. Configurations
  const configurationsNavItems = [
    { label: 'TDS Configuration', path: '/master-records/tds-configuration', icon: BadgePercent, permission: 'companies.read' },
    { label: 'GST / Tax Configuration', path: '/master-management/gst-tax-configuration', icon: BadgePercent, permission: 'companies.read' },
    { label: 'Service Charges – Others', path: '/master-records/service-charges-others', icon: FileSpreadsheet, permission: 'companies.read' },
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

  // Transaction Submodules (FeatzSoft-aligned)
  const arNavItems = [
    {
      label: 'Cash Receipt',
      path: '/transaction/accounts-receivable/cash-receipt',
      icon: Receipt,
      permission: ['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read'],
    },
    {
      label: 'Bank Receipt',
      path: '/transaction/accounts-receivable/bank-receipt',
      icon: Landmark,
      permission: ['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read'],
    },
    {
      label: 'Credit Note',
      path: '/transaction/accounts-receivable/credit-note',
      icon: FileMinus2,
      permission: ['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read'],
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
      permission: ['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read'],
    },
    {
      label: 'Bank Payment',
      path: '/transaction/accounts-payable/bank-payment',
      icon: Landmark,
      permission: ['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read'],
    },
    {
      label: 'Debit Note',
      path: '/transaction/accounts-payable/debit-note',
      icon: FileMinus2,
      permission: ['vouchers.create', 'vouchers.read', 'transactions.read', 'ledgers.read'],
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
      permission: ['banking.read', 'ledgers.read', 'vouchers.read', 'reports.read'],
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
      label: 'Service Orders (SOR)',
      path: '/accounting/service-order-records',
      icon: FileSpreadsheet,
      permission: ['vouchers.read', 'ledgers.read'],
    },
    {
      label: 'Interest Calculation',
      path: '/accounting/interest-parameters',
      icon: Percent,
      permission: ['interest_calculation.read', 'reports.read', 'ledgers.read'],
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
  const visibleAccountingMastersNav = filterNav(accountingMastersNavItems);
  const visiblePartyMastersNav = filterNav(partyMastersNavItems);
  const visibleEmployeeMastersNav = filterNav(workforceNavItems);
  const visibleSupportingMastersNav = filterNav(supportingMastersNavItems);
  const visibleConfigurationsNav = filterNav(configurationsNavItems);
  const hasMasterRecordsVisible =
    visibleAccountingMastersNav.length > 0 ||
    visiblePartyMastersNav.length > 0 ||
    visibleEmployeeMastersNav.length > 0 ||
    visibleSupportingMastersNav.length > 0 ||
    visibleConfigurationsNav.length > 0;

  const visibleVoucherNav = filterNav(voucherNavItems);
  const visibleArNav = filterNav(arNavItems);
  const visibleApNav = filterNav(apNavItems);
  const visibleTransactionNav = [...visibleArNav, ...visibleApNav];
  const visibleAccountingNav = filterNav(financialAccountingNavItems);
  const visibleReportNav = filterNav(reportNavItems);
  const visibleAdminNav = filterNav(adminNavItems);

  return (
    <aside className="sidebar">
      <div className="sidebar-header" style={{ padding: '0.9rem 1.15rem' }}>
        <div className="brand-badge">FIDS</div>
        <div>
          <div className="brand-title">Accounting ERP</div>
          <div className="brand-subtitle">Enterprise Edition</div>
        </div>
      </div>

      <nav className="sidebar-nav" style={{ padding: '0.65rem 0.6rem', gap: '0.2rem' }}>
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

        {/* Company Management Section - Centralized Company, Org & Master Records */}
        {(visibleCompanyNav.length > 0 || hasMasterRecordsVisible) && (
          <div style={{ marginTop: '0.4rem' }}>
            <button
              type="button"
              onClick={() => setCompanyOpen((prev) => !prev)}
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
              {companyOpen ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {companyOpen && (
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

                {/* 2. Centralized Master Records Section */}
                {hasMasterRecordsVisible && (
                  <div style={{ marginTop: '0.2rem', marginBottom: '0.15rem' }}>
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
                        padding: '0.42rem 0.65rem',
                        fontSize: '0.83rem',
                      }}
                      title="Expand or collapse Master Records"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <FolderKanban
                          size={16}
                          style={{ color: isMasterRecordsActive ? '#4f46e5' : '#64748b' }}
                        />
                        <span style={{ fontWeight: 600 }}>Master Records</span>
                      </div>
                      {masterRecordsOpen ? (
                        <ChevronDown size={13} style={{ color: '#64748b' }} />
                      ) : (
                        <ChevronRight size={13} style={{ color: '#64748b' }} />
                      )}
                    </button>

                    {masterRecordsOpen && (
                      <div
                        style={{
                          paddingLeft: '0.85rem',
                          marginTop: '0.1rem',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.1rem',
                          borderLeft: '1px solid rgba(255, 255, 255, 0.08)',
                          marginLeft: '0.75rem',
                        }}
                      >
                        {/* A. Accounting Masters Sub-group */}
                        {visibleAccountingMastersNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem' }}>
                            <button
                              type="button"
                              onClick={() => setAccountingMastersOpen((prev) => !prev)}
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
                              {accountingMastersOpen ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {accountingMastersOpen && (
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
                              onClick={() => setPartyMastersOpen((prev) => !prev)}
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
                              {partyMastersOpen ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {partyMastersOpen && (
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
                              onClick={() => setEmployeeMastersOpen((prev) => !prev)}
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
                              {employeeMastersOpen ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {employeeMastersOpen && (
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

                        {/* D. Supporting Masters Sub-group */}
                        {visibleSupportingMastersNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem' }}>
                            <button
                              type="button"
                              onClick={() => setSupportingMastersOpen((prev) => !prev)}
                              className={`nav-item ${isSupportingMastersActive ? 'active' : ''}`}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                border: 'none',
                                background: isSupportingMastersActive ? 'rgba(79, 70, 229, 0.08)' : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                padding: '0.34rem 0.55rem',
                                fontSize: '0.79rem',
                              }}
                              title="Expand or collapse Supporting Masters"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                                <Landmark size={14} style={{ color: isSupportingMastersActive ? '#4f46e5' : '#64748b' }} />
                                <span style={{ fontWeight: 600 }}>Supporting Masters</span>
                              </div>
                              {supportingMastersOpen ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {supportingMastersOpen && (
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
                                {visibleSupportingMastersNav.map((subItem) => {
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

                        {/* E. Configurations Sub-group */}
                        {visibleConfigurationsNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem' }}>
                            <button
                              type="button"
                              onClick={() => setConfigurationsOpen((prev) => !prev)}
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
                              {configurationsOpen ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {configurationsOpen && (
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
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Financial Accounting Section */}
        {visibleAccountingNav.length > 0 && (
          <div style={{ marginTop: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setAccountingOpen((prev) => !prev)}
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
              {accountingOpen ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {accountingOpen && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>

                {/* Voucher Operations - Expandable Sub-group (Shifted below Master Records) */}
                {visibleVoucherNav.length > 0 && (
                  <div style={{ marginBottom: '0.15rem' }}>
                    <button
                      type="button"
                      onClick={() => setVouchersOpen((prev) => !prev)}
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
                      {vouchersOpen ? (
                        <ChevronDown size={13} style={{ color: '#64748b' }} />
                      ) : (
                        <ChevronRight size={13} style={{ color: '#64748b' }} />
                      )}
                    </button>

                    {vouchersOpen && (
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

                {/* Transaction - Expandable Sub-group (FeatzSoft-aligned) */}
                {visibleTransactionNav.length > 0 && (
                  <div style={{ marginBottom: '0.15rem' }}>
                    <button
                      type="button"
                      onClick={() => setTransactionOpen((prev) => !prev)}
                      className={`nav-item ${isTransactionActive ? 'active' : ''}`}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        border: 'none',
                        background: isTransactionActive ? 'rgba(79, 70, 229, 0.12)' : 'transparent',
                        cursor: 'pointer',
                        textAlign: 'left',
                        padding: '0.42rem 0.65rem',
                        fontSize: '0.83rem',
                      }}
                      title="Expand or collapse Transaction"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                        <ArrowLeftRight
                          size={16}
                          style={{ color: isTransactionActive ? '#4f46e5' : '#64748b' }}
                        />
                        <span style={{ fontWeight: 600 }}>Transaction</span>
                      </div>
                      {transactionOpen ? (
                        <ChevronDown size={13} style={{ color: '#64748b' }} />
                      ) : (
                        <ChevronRight size={13} style={{ color: '#64748b' }} />
                      )}
                    </button>

                    {transactionOpen && (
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
                        {/* Accounts Receivable nested expandable */}
                        <div style={{ marginBottom: '0.1rem' }}>
                          <button
                            type="button"
                            onClick={() => setArOpen((prev) => !prev)}
                            className={`nav-item ${isArActive ? 'active' : ''}`}
                            style={{
                              width: '100%',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              border: 'none',
                              background: isArActive ? 'rgba(79, 70, 229, 0.08)' : 'transparent',
                              cursor: 'pointer',
                              textAlign: 'left',
                              padding: '0.35rem 0.55rem',
                              fontSize: '0.8rem',
                            }}
                            title="Expand or collapse Accounts Receivable"
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                              <ArrowDownLeft
                                size={14}
                                style={{ color: isArActive ? '#4f46e5' : '#64748b' }}
                              />
                              <span style={{ fontWeight: 500 }}>Accounts Receivable</span>
                            </div>
                            {arOpen ? (
                              <ChevronDown size={12} style={{ color: '#64748b' }} />
                            ) : (
                              <ChevronRight size={12} style={{ color: '#64748b' }} />
                            )}
                          </button>

                          {arOpen && (
                            <div
                              style={{
                                paddingLeft: '0.85rem',
                                marginTop: '0.1rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.1rem',
                                borderLeft: '1px solid rgba(255, 255, 255, 0.06)',
                                marginLeft: '0.65rem',
                              }}
                            >
                              {visibleArNav.map((subItem) => {
                                const SubIcon = subItem.icon;
                                return (
                                  <NavLink
                                    key={subItem.path}
                                    to={subItem.path}
                                    end={subItem.path === '/transaction/accounts-receivable'}
                                    className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                                    style={{ fontSize: '0.78rem', padding: '0.32rem 0.5rem' }}
                                  >
                                    <SubIcon size={13} />
                                    <span>{subItem.label}</span>
                                  </NavLink>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Accounts Payable nested expandable */}
                        {visibleApNav.length > 0 && (
                          <div style={{ marginBottom: '0.1rem', marginTop: '0.15rem' }}>
                            <button
                              type="button"
                              onClick={() => setApOpen((prev) => !prev)}
                              className={`nav-item ${isApActive ? 'active' : ''}`}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                border: 'none',
                                background: isApActive ? 'rgba(79, 70, 229, 0.08)' : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                                padding: '0.35rem 0.55rem',
                                fontSize: '0.8rem',
                              }}
                              title="Expand or collapse Accounts Payable"
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                                <ArrowUpRight
                                  size={14}
                                  style={{ color: isApActive ? '#4f46e5' : '#64748b' }}
                                />
                                <span style={{ fontWeight: 500 }}>Accounts Payable</span>
                              </div>
                              {apOpen ? (
                                <ChevronDown size={12} style={{ color: '#64748b' }} />
                              ) : (
                                <ChevronRight size={12} style={{ color: '#64748b' }} />
                              )}
                            </button>

                            {apOpen && (
                              <div
                                style={{
                                  paddingLeft: '0.85rem',
                                  marginTop: '0.1rem',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '0.1rem',
                                  borderLeft: '1px solid rgba(255, 255, 255, 0.06)',
                                  marginLeft: '0.65rem',
                                }}
                              >
                                {visibleApNav.map((subItem) => {
                                  const SubIcon = subItem.icon;
                                  return (
                                    <NavLink
                                      key={subItem.path}
                                      to={subItem.path}
                                      end={subItem.path === '/transaction/accounts-payable'}
                                      className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                                      style={{ fontSize: '0.78rem', padding: '0.32rem 0.5rem' }}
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
              onClick={() => setReportsOpen((prev) => !prev)}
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
              {reportsOpen ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {reportsOpen && (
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

        {/* Administration Section */}
        {visibleAdminNav.length > 0 && (
          <div style={{ marginTop: '0.5rem' }}>
            <button
              type="button"
              onClick={() => setAdminOpen((prev) => !prev)}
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
              {adminOpen ? (
                <ChevronDown size={13} style={{ color: '#64748b' }} />
              ) : (
                <ChevronRight size={13} style={{ color: '#64748b' }} />
              )}
            </button>

            {adminOpen && (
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
      </nav>

      {/* Footer Profile */}
      <div className="sidebar-footer" style={{ padding: '0.75rem 1rem' }}>
        <div className="user-profile-badge">
          <div className="user-avatar" style={{ width: '28px', height: '28px', fontSize: '0.75rem' }}>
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
          style={{ padding: '0.4rem', border: 'none', background: 'transparent', color: '#94a3b8' }}
          title="Sign out"
        >
          <LogOut size={16} />
        </button>
      </div>
    </aside>
  );
}
