import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Search,
  Filter,
  Plus,
  ArrowRight,
  Download,
  Info,
  Clock,
  CheckCircle2,
  BookOpen,
  ArrowLeft,
  Layers,
  ChevronRight,
  ShieldAlert,
} from 'lucide-react';
import { useCompany } from '../../context/CompanyContext.jsx';
import Badge from '../../components/common/Badge.jsx';

export default function MasterPlaceholderPage({
  title = 'Master Directory',
  category = 'Party Masters',
  entityName = 'Entity',
  icon: Icon = Layers,
  description = 'Manage and configure master records for business operations.',
  codePrefix = 'MST-',
  defaultControlLedger = 'General Ledger',
  plannedFields = [],
  relatedLinks = [],
  phase = 'Phase 2 Pipeline',
}) {
  const { selectedCompany } = useCompany();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div style={{ maxWidth: 1400, margin: '0 auto' }}>
      {/* Breadcrumb Navigation */}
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
        <Link to="/master-management" style={{ color: '#64748b', textDecoration: 'none' }}>
          Master Management
        </Link>
        <ChevronRight size={13} />
        <span style={{ color: '#475569', fontWeight: 500 }}>{category}</span>
        <ChevronRight size={13} />
        <span style={{ color: '#0f172a', fontWeight: 600 }}>{title}</span>
      </div>

      {/* Page Header */}
      <div className="page-header" style={{ marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 10,
              backgroundColor: '#eff6ff',
              border: '1px solid #bfdbfe',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#2563eb',
            }}
          >
            <Icon size={24} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
              <h1 className="page-title" style={{ margin: 0, fontSize: '1.35rem' }}>
                {title}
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
                  backgroundColor: '#fef3c7',
                  color: '#92400e',
                  border: '1px solid #fde68a',
                }}
              >
                <Clock size={12} />
                <span>{phase}</span>
              </span>
            </div>
            <p className="page-subtitle" style={{ margin: '0.2rem 0 0', fontSize: '0.83rem', color: '#64748b' }}>
              {description}{' '}
              {selectedCompany && (
                <span style={{ color: '#0f172a', fontWeight: 600 }}>
                  — {selectedCompany.name}
                </span>
              )}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <Link
            to="/master-management"
            className="btn btn-secondary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.82rem' }}
          >
            <ArrowLeft size={14} />
            <span>Master Hub</span>
          </Link>
          <div style={{ position: 'relative' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowTooltip((p) => !p)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: '0.82rem',
                opacity: 0.85,
              }}
              title="Form modal will be enabled in Phase 2"
            >
              <Plus size={15} />
              <span>Add {entityName}</span>
            </button>
            {showTooltip && (
              <div
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '115%',
                  width: 260,
                  backgroundColor: '#1e293b',
                  color: '#ffffff',
                  padding: '0.65rem 0.85rem',
                  borderRadius: 6,
                  fontSize: '0.75rem',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                  zIndex: 20,
                  lineHeight: 1.4,
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <Info size={13} color="#38bdf8" />
                  <span>Phase 1 Architecture</span>
                </div>
                The navigation structure is established. Entry forms and data models are scheduled for Phase 2.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Notice Banner */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.75rem',
          padding: '0.75rem 1rem',
          backgroundColor: '#eff6ff',
          border: '1px solid #bfdbfe',
          borderRadius: 8,
          marginBottom: '1.25rem',
          fontSize: '0.825rem',
          color: '#1e40af',
        }}
      >
        <Info size={18} style={{ flexShrink: 0, color: '#2563eb' }} />
        <div style={{ flex: 1, lineHeight: 1.45 }}>
          <strong>Organized Master Management (Phase 1):</strong> This section is now actively configured in the ERP navigation hierarchy.
          Underlying double-entry accounting remains tied to existing <strong>Accounts Master</strong> and control ledgers without breaking existing vouchers or reporting.
        </div>
      </div>

      {/* Mock Toolbar */}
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1, minWidth: 260 }}>
          <div style={{ position: 'relative', width: '100%', maxWidth: 360 }}>
            <Search
              size={15}
              style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
            />
            <input
              type="text"
              placeholder={`Search ${entityName.toLowerCase()}s by name, code, PAN, GSTIN...`}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="form-input"
              style={{ paddingLeft: '2rem', height: 35, fontSize: '0.82rem' }}
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="form-input"
            style={{ width: 140, height: 35, fontSize: '0.82rem' }}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active Only</option>
            <option value="inactive">Inactive</option>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled
            style={{ height: 35, fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 5, opacity: 0.6 }}
            title="Export available in Phase 2"
          >
            <Download size={14} />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Main Empty State Content Shell */}
      <div
        style={{
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '3rem 2rem',
          textAlign: 'center',
          marginBottom: '1.5rem',
        }}
      >
        <div
          style={{
            width: 64,
            height: 64,
            borderRadius: '50%',
            backgroundColor: '#f1f5f9',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#64748b',
            marginBottom: '1rem',
          }}
        >
          <Icon size={32} />
        </div>
        <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.15rem', fontWeight: 700, color: '#0f172a' }}>
          No {entityName} Records Yet
        </h3>
        <p
          style={{
            margin: '0 auto 1.5rem',
            maxWidth: 520,
            fontSize: '0.85rem',
            color: '#64748b',
            lineHeight: 1.5,
          }}
        >
          The <strong>{title}</strong> shell has been registered in the ERP navigation system.
          Data schema definitions, auto-code sequencing ({codePrefix}0001), and dedicated form entry modals will be enabled in Phase 2.
        </p>

        <div style={{ display: 'inline-flex', gap: '0.75rem', flexWrap: 'wrap', justifyContent: 'center' }}>
          <Link
            to="/master-records/accounts"
            className="btn btn-secondary"
            style={{ fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <BookOpen size={14} />
            <span>View Current Accounts Master</span>
          </Link>
          <Link
            to="/master-management"
            className="btn btn-primary"
            style={{ fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <span>Explore All Masters</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      {/* Planned Specifications & Accounting Integration Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1.25rem',
          marginBottom: '1.5rem',
        }}
      >
        {/* Planned Schema Specifications */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.25rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.9rem',
              fontWeight: 700,
              color: '#0f172a',
              marginBottom: '0.85rem',
              borderBottom: '1px solid #f1f5f9',
              paddingBottom: '0.5rem',
            }}
          >
            <CheckCircle2 size={16} color="#059669" />
            <span>Planned Phase 2 Master Specifications</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {(plannedFields.length > 0
              ? plannedFields
              : [
                  'Entity Legal Name & Trade Name',
                  `System Generated Code (e.g. ${codePrefix}0001)`,
                  'GSTIN Identification & Filing Type',
                  'PAN & Tax Classification',
                  'Billing & Shipping Addresses',
                  'Contact Person, Email & Phone',
                  'Default Payment / Credit Terms',
                  'Bank Account & IFSC for Settlements',
                ]
            ).map((field, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontSize: '0.8rem',
                  color: '#475569',
                }}
              >
                <div style={{ width: 6, height: 6, borderRadius: '50%', backgroundColor: '#2563eb' }} />
                <span>{field}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Accounting Integration & Control Ledgers */}
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1.25rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.9rem',
              fontWeight: 700,
              color: '#0f172a',
              marginBottom: '0.85rem',
              borderBottom: '1px solid #f1f5f9',
              paddingBottom: '0.5rem',
            }}
          >
            <Layers size={16} color="#2563eb" />
            <span>Accounting & Sub-Ledger Integration</span>
          </div>

          <p style={{ fontSize: '0.8rem', color: '#64748b', lineHeight: 1.45, marginBottom: '0.75rem' }}>
            In our double-entry architecture, records in this master will automatically map to dedicated party sub-ledgers under:
          </p>

          <div
            style={{
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 6,
              padding: '0.65rem 0.85rem',
              marginBottom: '0.85rem',
            }}
          >
            <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, textTransform: 'uppercase' }}>
              Default Control Ledger Group
            </div>
            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#1e40af' }}>
              {defaultControlLedger}
            </div>
          </div>

          <div style={{ fontSize: '0.78rem', color: '#475569', lineHeight: 1.45 }}>
            Existing accounting voucher types (Payments, Receipts, Invoices, Notes) and Ageing reports will dynamically link with this master without data duplication.
          </div>
        </div>
      </div>

      {/* Related Live Accounting Modules */}
      {relatedLinks.length > 0 && (
        <div
          style={{
            backgroundColor: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: 8,
            padding: '1rem 1.25rem',
          }}
        >
          <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '0.65rem' }}>
            Quick Links to Related Live Modules:
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {relatedLinks.map((link, i) => {
              const LinkIcon = link.icon || ArrowRight;
              return (
                <Link
                  key={i}
                  to={link.path}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '0.4rem 0.75rem',
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 6,
                    fontSize: '0.78rem',
                    color: '#1e40af',
                    textDecoration: 'none',
                    fontWeight: 600,
                  }}
                >
                  <LinkIcon size={13} />
                  <span>{link.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
