import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  GitMerge,
  MapPin,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function FpoSidebarSection({ accordion, onNavigate }) {
  const { hasPermission } = useAuth();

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
    </>
  );
}
