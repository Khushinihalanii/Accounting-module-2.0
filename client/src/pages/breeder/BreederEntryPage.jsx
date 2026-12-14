import React from 'react';
import { Link } from 'react-router-dom';
import { Bird, ShieldCheck, Dna, Home, ArrowRight, KeyRound, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';

/**
 * Dedicated `/breeder` Application Entry & Workspace Overview (Separation Phase 1).
 * Reuses existing shared ERP JWT authentication, User session, and RBAC permissions.
 */
export default function BreederEntryPage() {
  const { user, isSuperAdmin, hasPermission } = useAuth();
  const { selectedCompany } = useCompany();

  const modules = [
    {
      title: 'Breeder Unit Setup',
      description: 'Configure the global singleton Breeder Unit (BRU-001), branch, 4 role godowns, and default GL ledgers.',
      path: '/breeder/unit-setup',
      icon: ShieldCheck,
      allowed: hasPermission('breeder_masters.read'),
    },
    {
      title: 'Breed Master',
      description: 'Manage parent stock strains, male:female ratios, lay/depletion milestones, and weekly KPI targets.',
      path: '/breeder/breeds',
      icon: Dna,
      allowed: hasPermission('breeder_masters.read'),
    },
    {
      title: 'Shed Management',
      description: 'Manage brooding, growing, and laying sheds with capacity limits and Cost Centre linkage.',
      path: '/breeder/sheds',
      icon: Home,
      allowed: hasPermission('breeder_sheds.read'),
    },
    {
      title: 'Flock / Batch Master',
      description: 'Manage breeder flocks with 1:1 Operational Batch ("Breeder Flock") linkage, housing, and closure.',
      path: '/breeder/flocks',
      icon: Bird,
      allowed: hasPermission('breeder_flocks.read'),
    },
  ].filter((m) => m.allowed);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.4rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.55rem', margin: 0 }}>
            <Bird size={24} style={{ color: '#059669' }} />
            MPWPCL Breeder Operations Workspace
          </h1>
          <p style={{ margin: '0.25rem 0 0', color: '#64748b', fontSize: '0.875rem' }}>
            Dedicated Breeder application entry separated from Accounting ERP navigation, powered by shared ERP Auth & RBAC.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 999,
              backgroundColor: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0',
            }}
          >
            <CheckCircle2 size={14} /> /breeder Entry Ready
          </span>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.75rem',
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: 999,
              backgroundColor: '#eff6ff',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe',
            }}
          >
            <KeyRound size={14} /> Shared ERP Auth ({isSuperAdmin ? 'Super Admin' : user?.email})
          </span>
        </div>
      </div>

      <div
        className="card"
        style={{
          padding: '1rem 1.25rem',
          backgroundColor: '#f8fafc',
          borderLeft: '4px solid #059669',
          fontSize: '0.86rem',
          color: '#334155',
        }}
      >
        <strong>Active Company Context:</strong>{' '}
        {selectedCompany ? `${selectedCompany.name} (${selectedCompany.code || selectedCompany._id})` : 'None selected'}.{' '}
        This dedicated <code>/breeder</code> route shares the central User directory, JWT session, Company scope, and RBAC permission engine while keeping Accounting ERP menus separate.
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
        {modules.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.path}
              to={item.path}
              className="card"
              style={{
                padding: '1.25rem',
                textDecoration: 'none',
                color: 'inherit',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: '0.85rem',
                border: '1px solid #e2e8f0',
                transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', marginBottom: '0.45rem' }}>
                  <Icon size={20} style={{ color: '#059669' }} />
                  <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700, color: '#0f172a' }}>{item.title}</h2>
                </div>
                <p style={{ margin: 0, fontSize: '0.82rem', color: '#64748b', lineHeight: 1.45 }}>
                  {item.description}
                </p>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', fontSize: '0.8rem', fontWeight: 600, color: '#059669' }}>
                Open Module <ArrowRight size={14} />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
