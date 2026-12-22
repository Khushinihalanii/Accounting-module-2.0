import React, { useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Clock3,
  GitMerge,
  LayoutDashboard,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import Modal from '../common/Modal.jsx';

export default function FpoSidebarSection({ accordion, onNavigate }) {
  const { hasPermission } = useAuth();
  const [dashboardInfoOpen, setDashboardInfoOpen] = useState(false);

  const canViewFpo = hasPermission('fpo.read');
  const canViewBranchMapping = hasPermission('fpo_branch_mapping.read');
  const canViewVillages = hasPermission('village.read');
  if (!canViewFpo && !canViewBranchMapping && !canViewVillages) {
    return null;
  }

  const { isOpen, toggle } = accordion;

  return (
    <>
      <div style={{ marginTop: '0.4rem' }}>
        <button
          type="button"
          aria-expanded={isOpen('fpo_management')}
          onClick={() => toggle('fpo_management')}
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
          title="Expand or collapse FPO Management"
        >
          <span className="nav-section-title" style={{ padding: 0 }}>
            FPO Management
          </span>
          {isOpen('fpo_management') ? (
            <ChevronDown size={13} style={{ color: '#64748b' }} />
          ) : (
            <ChevronRight size={13} style={{ color: '#64748b' }} />
          )}
        </button>

        {isOpen('fpo_management') && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
            <button
              type="button"
              className="nav-link"
              onClick={() => setDashboardInfoOpen(true)}
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: 'transparent',
                border: 'none',
                textAlign: 'left',
                cursor: 'pointer',
                opacity: 0.78,
              }}
              title="FPO Dashboard (Future Module)"
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                <LayoutDashboard size={17} />
                <span>FPO Dashboard</span>
              </span>
              <span
                style={{
                  fontSize: '0.62rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '1px 6px',
                  borderRadius: '4px',
                  backgroundColor: 'rgba(148, 163, 184, 0.2)',
                  color: '#94a3b8',
                  letterSpacing: '0.04em',
                }}
              >
                Soon
              </span>
            </button>

            {canViewFpo && (
              <NavLink
                to="/fpo-management/fpo-master"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                onClick={onNavigate}
              >
                <Building2 size={17} />
                <span>FPO Master</span>
              </NavLink>
            )}

            {canViewBranchMapping && (
              <NavLink
                to="/fpo-management/branch-mapping"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                onClick={onNavigate}
              >
                <GitMerge size={17} />
                <span>FPO Branch Mapping</span>
              </NavLink>
            )}

            {canViewVillages && (
              <NavLink
                to="/fpo-management/villages"
                className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
                onClick={onNavigate}
              >
                <MapPin size={17} />
                <span>Village Mapping</span>
              </NavLink>
            )}
          </div>
        )}
      </div>

      <Modal
        isOpen={dashboardInfoOpen}
        onClose={() => setDashboardInfoOpen(false)}
        title="FPO Dashboard — Upcoming Module"
        maxWidth="460px"
      >
        <div style={{ padding: '1.25rem 1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
            <div style={{ padding: '0.5rem', borderRadius: '8px', background: '#eff6ff', color: '#2563eb', flexShrink: 0 }}>
              <Clock3 size={20} />
            </div>
            <div>
              <p style={{ margin: 0, fontWeight: 600, color: '#0f172a', fontSize: '0.94rem' }}>
                Planned for a Future FPO Phase
              </p>
              <p style={{ margin: '0.4rem 0 0', fontSize: '0.84rem', color: '#64748b', lineHeight: 1.5 }}>
                The FPO Dashboard will display consolidated analytics after future FPO operational modules are enabled.
                In Phase 1, please use <strong>FPO Master</strong> to manage FPO profiles, statutory registrations, and addresses.
              </p>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc' }}>
          <button type="button" className="btn btn-primary" onClick={() => setDashboardInfoOpen(false)}>
            Got it
          </button>
        </div>
      </Modal>
    </>
  );
}
