import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Bird, ShieldCheck, Dna, Home, ClipboardList, Wheat, Egg, Syringe, Truck, FileBarChart2, ChevronDown, ChevronRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';

/**
 * Expandable Breeder Module section for the main ERP sidebar.
 * Visible to both authorized Super Admin and authorized Breeder users
 * according to per-submodule RBAC permissions and company module visibility.
 */
export default function BreederSidebarMenu({ accordion }) {
  const { isAuthenticated, isSuperAdmin, isBreederSupervisor, hasPermission } = useAuth();
  const { isModuleVisible } = useSystemSettings();
  const location = useLocation();
  const { isOpen, toggle } = accordion;

  if (!isAuthenticated || isSuperAdmin || !isBreederSupervisor || !isModuleVisible('breeder')) {
    return null;
  }

  const items = [
    {
      path: '/breeder/unit-setup',
      label: 'Breeder Unit Setup',
      icon: ShieldCheck,
      permission: 'breeder_masters.read',
    },
    {
      path: '/breeder/breeds',
      label: 'Breed Master',
      icon: Dna,
      permission: 'breeder_masters.read',
    },
    {
      path: '/breeder/sheds',
      label: 'Breeder-Shed Master',
      icon: Home,
      permission: 'breeder_sheds.read',
    },
    {
      path: '/breeder/flocks',
      label: 'Flock / Batch Master',
      icon: Bird,
      permission: 'breeder_flocks.read',
    },
    {
      path: '/breeder/daily-performance',
      label: 'Daily Shed Performance',
      icon: ClipboardList,
      permission: 'breeder_production.read',
    },
    {
      path: '/breeder/feed-details',
      label: 'Shed Daily Feed Detail',
      icon: Wheat,
      permission: 'breeder_production.read',
    },
    {
      path: '/breeder/egg-grading',
      label: 'Daily Egg Grading',
      icon: Egg,
      permission: 'breeder_egg_grading.read',
    },
    {
      path: '/breeder/vaccination',
      label: 'Vaccination / Medicine Log',
      icon: Syringe,
      permission: 'breeder_vaccination.read',
    },
    {
      path: '/breeder/dispatch',
      label: 'Hatching Egg Dispatch',
      icon: Truck,
      permission: 'breeder_dispatch.read',
    },
    {
      path: '/breeder/reports',
      label: 'Breeder Reports',
      icon: FileBarChart2,
      permission: 'breeder_reports.read',
    },
  ].filter((item) => hasPermission(item.permission));

  if (items.length === 0) {
    return null;
  }

  const sectionOpen = isOpen('breeder_module');
  const isSectionActive = location.pathname.startsWith('/breeder');

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button
        type="button"
        onClick={() => toggle('breeder_module')}
        aria-expanded={sectionOpen}
        className="nav-section-header-btn"
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: isSectionActive ? 'rgba(59, 130, 246, 0.14)' : 'transparent',
          border: 'none',
          cursor: 'pointer',
          padding: '0.35rem 0.65rem',
        }}
        title="Expand or collapse Breeder"
      >
        <span
          className="nav-section-title"
          style={{
            padding: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            color: isSectionActive ? '#93c5fd' : undefined,
          }}
        >
          <Bird size={14} aria-hidden="true" />
          <span>Breeder</span>
        </span>
        {sectionOpen ? (
          <ChevronDown size={13} style={{ color: '#64748b' }} aria-hidden="true" />
        ) : (
          <ChevronRight size={13} style={{ color: '#64748b' }} aria-hidden="true" />
        )}
      </button>

      {sectionOpen && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
              >
                <Icon size={16} aria-hidden="true" />
                <span className="nav-item-label">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
}
