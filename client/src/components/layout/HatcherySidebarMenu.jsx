import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Egg,
  LayoutDashboard,
  Settings,
  Cpu,
  Thermometer,
  Boxes,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';
import { HATCHERY_READ_PERMISSIONS } from '../../api/hatchery.js';

/**
 * Integrated Hatchery Module menu for the unified ERP Sidebar.
 * Visible to Super Admin, Company Admin, and authorized Hatchery roles
 * according to active role context permissions and company module visibility.
 */
export default function HatcherySidebarMenu({ accordion }) {
  const { isAuthenticated, hasPermission } = useAuth();
  const { isModuleVisible } = useSystemSettings();
  const location = useLocation();
  const { isOpen, toggle } = accordion;

  if (!isAuthenticated || !isModuleVisible('hatchery')) {
    return null;
  }

  const canAccess = (perm) => {
    if (Array.isArray(perm)) {
      return perm.some((p) => hasPermission(p));
    }
    return hasPermission(perm);
  };

  const items = [
    {
      path: '/hatchery',
      end: true,
      label: 'Hatchery Overview',
      icon: LayoutDashboard,
      permission: HATCHERY_READ_PERMISSIONS,
    },
    {
      path: '/hatchery/config',
      label: 'Hatchery Configuration',
      icon: Settings,
      permission: 'hatchery_masters.read',
    },
    {
      path: '/hatchery/machines',
      label: 'Machine Master',
      icon: Cpu,
      permission: 'hatchery_masters.read',
    },
    {
      path: '/hatchery/incubation-settings',
      label: 'Incubation Settings',
      icon: Thermometer,
      permission: 'hatchery_masters.read',
    },
    {
      path: '/hatchery/test-inventory',
      label: 'Temp. Inventory Masters',
      icon: Boxes,
      permission: 'hatchery_masters.read',
    },
  ].filter((item) => canAccess(item.permission));

  if (items.length === 0) {
    return null;
  }

  const sectionOpen = isOpen('hatchery_module');
  const isSectionActive = location.pathname.startsWith('/hatchery');

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button
        type="button"
        onClick={() => toggle('hatchery_module')}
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
        title="Expand or collapse Hatchery"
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
          <Egg size={14} aria-hidden="true" />
          <span>Hatchery</span>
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
                end={Boolean(item.end)}
                title={item.label}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
                style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
              >
                <Icon size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
                <span className="nav-item-label">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
}
