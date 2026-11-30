import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderTree,
  Users,
  Truck,
  Briefcase,
  Contact,
  UserCheck,
  CreditCard,
  Building2,
  GitBranch,
  Building,
  Target,
  MapPin,
  Landmark,
  Clock,
  BadgePercent,
  FileSpreadsheet,
  Search,
  ArrowRight,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  Layers,
  Sparkles,
  ChevronRight,
  Database,
  Upload,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';

export default function MasterManagementOverviewPage() {
  const { selectedCompany } = useCompany();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');

  const categories = [
    {
      id: 'party',
      title: 'Party Masters',
      description: 'Business entities, trading partners, commercial credit terms, and GST profiles.',
      icon: Users,
      badgeColor: '#eff6ff',
      badgeText: '#1e40af',
      items: [
        {
          name: 'Vendor / Supplier Master',
          description: 'Suppliers, procurement partners, TDS rules, and creditor accounts.',
          path: '/master-management/vendors',
          icon: Truck,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Customer / Buyer Master',
          description: 'Client debtors, credit limits, sales billing entities, and trade terms.',
          path: '/master-management/customers',
          icon: Users,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Contractor Master',
          description: 'Sub-contractors, labour contracts, work orders, and TDS 194C mapping.',
          path: '/master-management/contractors',
          icon: Briefcase,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Transporter Master',
          description: 'Logistics providers, fleet operators, E-Way Bill transporter IDs, and freight.',
          path: '/master-management/transporters',
          icon: Truck,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Agent / Broker Master',
          description: 'Commission agents, commercial brokers, brokerage rates, and 194H rules.',
          path: '/master-management/agents',
          icon: Contact,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Contact Master & Directory',
          description: 'Commercial representatives, party liaisons, email/phone directory, and primary contacts.',
          path: '/master-management/contacts',
          icon: Users,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
      ],
    },
    {
      id: 'workforce',
      title: 'Employee & Workforce',
      description: 'Internal staff personnel, department allocations, and employee financial profiles.',
      icon: UserCheck,
      badgeColor: '#f0fdf4',
      badgeText: '#15803d',
      items: [
        {
          name: 'Employee Master',
          description: 'Staff directory, payroll codes, department mapping, and personal details.',
          path: '/master-management/employees',
          icon: UserCheck,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Employee Financial Profile',
          description: 'Salary structures, payment modes, bank details, and accounting ledger mappings.',
          path: '/master-management/employee-financial-profile',
          icon: CreditCard,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
      ],
    },
    {
      id: 'org',
      title: 'Organizational Masters',
      description: 'Multi-branch corporate structures, cost centres, departments, and physical locations.',
      icon: Building2,
      badgeColor: '#faf5ff',
      badgeText: '#6b21a8',
      items: [
        {
          name: 'Branch Master',
          description: 'Operating corporate branches, GSTINs, and voucher numbering sequences.',
          path: '/branches',
          icon: GitBranch,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Department Master',
          description: 'Operational departments, divisional hierarchies, and expense centers.',
          path: '/master-management/departments',
          icon: Building,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Cost Centre Master',
          description: 'Multi-level cost centers, revenue allocations, and cost category trees.',
          path: '/accounting/cost-centres',
          icon: Target,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Location Master',
          description: 'Physical sites, warehouses, dispatch hubs, and territorial jurisdictions.',
          path: '/master-management/locations',
          icon: MapPin,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
      ],
    },
    {
      id: 'financial',
      title: 'Financial & Supporting Masters',
      description: 'Banking accounts, settlement payment terms, tax configurations, and statutory rules.',
      icon: Landmark,
      badgeColor: '#fffbeb',
      badgeText: '#92400e',
      items: [
        {
          name: 'Bank Master',
          description: 'Company bank accounts, IFSC codes, OD limits, and cheque book records.',
          path: '/accounting/banking?tab=accounts',
          icon: Landmark,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Payment Terms',
          description: 'Credit days definitions, grace periods, early payment discounts, and overdue policies.',
          path: '/master-management/payment-terms',
          icon: Clock,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'GST / Tax Configuration',
          description: 'GST rate slabs, HSN/SAC master lookup, RCM defaults, and tax mapping.',
          path: '/master-management/gst-tax-configuration',
          icon: BadgePercent,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'TDS Configuration',
          description: 'Statutory TDS sections, deduction rates, threshold limits, and exemption tracking.',
          path: '/master-records/tds-configuration',
          icon: FileSpreadsheet,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
        {
          name: 'Client Data Migration & Import',
          description: 'Bulk Excel/CSV upload of Customers with Buyer Hierarchy, Vendors with TDS, and Opening Balances.',
          path: '/master-management/data-import',
          icon: Upload,
          status: 'Active Module',
          isLive: true,
          liveBadge: 'Existing Live Module',
        },
      ],
    },
  ];

  // Filtering
  const filteredCategories = useMemo(() => {
    return categories
      .filter((cat) => selectedCategory === 'all' || cat.id === selectedCategory)
      .map((cat) => {
        if (!searchTerm.trim()) return cat;
        const matchingItems = cat.items.filter(
          (item) =>
            item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
            item.description.toLowerCase().includes(searchTerm.toLowerCase())
        );
        return { ...cat, items: matchingItems };
      })
      .filter((cat) => cat.items.length > 0);
  }, [searchTerm, selectedCategory]);

  const totalMasterCount = useMemo(() => {
    return categories.reduce((sum, cat) => sum + cat.items.length, 0);
  }, []);

  const liveMasterCount = useMemo(() => {
    return categories.reduce((sum, cat) => sum + cat.items.filter((i) => i.isLive).length, 0);
  }, []);

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {/* Breadcrumb */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.45rem',
          fontSize: '0.8rem',
          color: '#64748b',
          marginBottom: '0.85rem',
        }}
      >
        <Link to="/" style={{ color: '#64748b', textDecoration: 'none' }}>
          Dashboard
        </Link>
        <ChevronRight size={13} />
        <Link to="/companies" style={{ color: '#64748b', textDecoration: 'none' }}>
          Company Management
        </Link>
        <ChevronRight size={13} />
        <span style={{ color: '#0f172a', fontWeight: 600 }}>Master Records Directory</span>
      </div>

      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div
            style={{
              width: 46,
              height: 46,
              borderRadius: 12,
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Database size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem' }}>
                Master Management Hub
              </h1>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 12,
                  backgroundColor: '#ecfdf5',
                  color: '#047857',
                  border: '1px solid #a7f3d0',
                }}
              >
                <CheckCircle2 size={12} />
                <span>Phase 1 Configured</span>
              </span>
            </div>
            <p className="page-subtitle" style={{ margin: '0.2rem 0 0', fontSize: '0.83rem', color: '#64748b' }}>
              Centralized organizational directory for business entity masters, workforce, branches, and financial configurations
              {selectedCompany && (
                <span style={{ color: '#0f172a', fontWeight: 600 }}> — {selectedCompany.name}</span>
              )}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <Link
            to="/master-records/accounts"
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
          >
            <FolderTree size={14} />
            <span>Accounts Master</span>
          </Link>
          <Link
            to="/accounting/ledgers"
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
          >
            <span>Ledgers & Reports</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {/* KPI Stats Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Master Categories
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
              4 Groups
            </div>
          </div>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              backgroundColor: '#eff6ff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Layers size={18} />
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Total Master Modules
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#0f172a', marginTop: 2 }}>
              {totalMasterCount} Masters
            </div>
          </div>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              backgroundColor: '#f0fdf4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#16a34a',
            }}
          >
            <Database size={18} />
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Active Integrated Modules
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#047857', marginTop: 2 }}>
              {liveMasterCount} Active
            </div>
          </div>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              backgroundColor: '#ecfdf5',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#059669',
            }}
          >
            <CheckCircle2 size={18} />
          </div>
        </div>

        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <div style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Phase 1 Shells (Pipeline)
            </div>
            <div style={{ fontSize: '1.4rem', fontWeight: 700, color: '#b45309', marginTop: 2 }}>
              {totalMasterCount - liveMasterCount} Shells
            </div>
          </div>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              backgroundColor: '#fffbeb',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#d97706',
            }}
          >
            <Sparkles size={18} />
          </div>
        </div>
      </div>

      {/* Filter / Search Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '0.75rem 1rem',
          marginBottom: '1.25rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ position: 'relative', width: '100%', maxWidth: 380 }}>
          <Search
            size={15}
            style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
          />
          <input
            type="text"
            placeholder="Search master modules by name or description..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="form-input"
            style={{ paddingLeft: '2rem', height: 35, fontSize: '0.82rem' }}
          />
        </div>

        {/* Category Tabs */}
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            style={{
              padding: '0.35rem 0.75rem',
              fontSize: '0.78rem',
              fontWeight: 600,
              borderRadius: 6,
              border: selectedCategory === 'all' ? '1px solid #2563eb' : '1px solid #cbd5e1',
              backgroundColor: selectedCategory === 'all' ? '#eff6ff' : '#ffffff',
              color: selectedCategory === 'all' ? '#1e40af' : '#475569',
              cursor: 'pointer',
            }}
          >
            All Masters
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              style={{
                padding: '0.35rem 0.75rem',
                fontSize: '0.78rem',
                fontWeight: 600,
                borderRadius: 6,
                border: selectedCategory === cat.id ? '1px solid #2563eb' : '1px solid #cbd5e1',
                backgroundColor: selectedCategory === cat.id ? '#eff6ff' : '#ffffff',
                color: selectedCategory === cat.id ? '#1e40af' : '#475569',
                cursor: 'pointer',
              }}
            >
              {cat.title}
            </button>
          ))}
        </div>
      </div>

      {/* Master Categories Sections */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginBottom: '2rem' }}>
        {filteredCategories.map((category) => {
          const CategoryIcon = category.icon;
          return (
            <div
              key={category.id}
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 10,
                overflow: 'hidden',
                boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
              }}
            >
              {/* Category Header */}
              <div
                style={{
                  padding: '0.85rem 1.25rem',
                  borderBottom: '1px solid #e2e8f0',
                  backgroundColor: '#f8fafc',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: 6,
                      backgroundColor: category.badgeColor,
                      color: category.badgeText,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <CategoryIcon size={16} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                      {category.title}
                    </h2>
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>{category.description}</span>
                  </div>
                </div>

                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: 10,
                    backgroundColor: '#f1f5f9',
                    color: '#475569',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  {category.items.length} {category.items.length === 1 ? 'Entity' : 'Entities'}
                </span>
              </div>

              {/* Items Grid */}
              <div
                style={{
                  padding: '1.25rem',
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                  gap: '1rem',
                }}
              >
                {category.items.map((item, idx) => {
                  const ItemIcon = item.icon;
                  return (
                    <Link
                      key={idx}
                      to={item.path}
                      style={{
                        textDecoration: 'none',
                        color: 'inherit',
                        backgroundColor: '#ffffff',
                        border: '1px solid #e2e8f0',
                        borderRadius: 8,
                        padding: '1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        transition: 'all 0.15s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = '#93c5fd';
                        e.currentTarget.style.transform = 'translateY(-2px)';
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(37, 99, 235, 0.08)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = '#e2e8f0';
                        e.currentTarget.style.transform = 'none';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            marginBottom: '0.65rem',
                          }}
                        >
                          <div
                            style={{
                              width: 34,
                              height: 34,
                              borderRadius: 8,
                              backgroundColor: item.isLive ? '#ecfdf5' : '#eff6ff',
                              color: item.isLive ? '#047857' : '#2563eb',
                              border: '1px solid ' + (item.isLive ? '#a7f3d0' : '#bfdbfe'),
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <ItemIcon size={16} />
                          </div>

                          <span
                            style={{
                              fontSize: '0.68rem',
                              fontWeight: 600,
                              padding: '2px 7px',
                              borderRadius: 10,
                              backgroundColor: item.isLive ? '#dcfce7' : '#fef3c7',
                              color: item.isLive ? '#15803d' : '#92400e',
                              border: '1px solid ' + (item.isLive ? '#86efac' : '#fde68a'),
                            }}
                          >
                            {item.isLive ? 'Active Module' : 'Phase 1 Shell'}
                          </span>
                        </div>

                        <h3
                          style={{
                            margin: '0 0 0.35rem',
                            fontSize: '0.88rem',
                            fontWeight: 700,
                            color: '#0f172a',
                          }}
                        >
                          {item.name}
                        </h3>
                        <p
                          style={{
                            margin: 0,
                            fontSize: '0.78rem',
                            color: '#64748b',
                            lineHeight: 1.45,
                          }}
                        >
                          {item.description}
                        </p>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginTop: '0.85rem',
                          paddingTop: '0.65rem',
                          borderTop: '1px solid #f1f5f9',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          color: '#2563eb',
                        }}
                      >
                        <span>{item.isLive ? 'Open Module' : 'View Specification'}</span>
                        {item.isLive ? <ExternalLink size={13} /> : <ArrowRight size={13} />}
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Architecture Context Banner */}
      <div
        style={{
          backgroundColor: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '1.25rem',
          display: 'flex',
          gap: '1rem',
          alignItems: 'flex-start',
        }}
      >
        <ShieldCheck size={22} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: '0.8rem', color: '#475569', lineHeight: 1.5 }}>
          <strong style={{ color: '#0f172a' }}>Architectural Boundaries & ERP Integrity:</strong>
          <br />
          Master Management serves as an organizational and business entity classification layer.
          Existing core accounting structures (<strong>Accounts Master</strong>, <strong>Accounting Groups</strong>, <strong>Ledger Master</strong>, and <strong>Double-Entry Vouchers</strong>) remain the authoritative financial ledger of record.
          In Phase 1, navigation routes and UI shells are established; Phase 2 will introduce data schemas without breaking existing transactions.
        </div>
      </div>
    </div>
  );
}
