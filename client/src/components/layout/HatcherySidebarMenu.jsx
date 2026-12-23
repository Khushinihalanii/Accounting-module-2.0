import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Egg,
  LayoutDashboard,
  Settings,
  Layers,
  Cpu,
  Thermometer,
  Boxes,
  PackageCheck,
  Filter,
  Wind,
  Activity,
  Eye,
  ArrowRightLeft,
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

  const topItems = [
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
  ].filter((item) => canAccess(item.permission));

  const masterItems = [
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
      label: 'Temporary Inventory Masters',
      icon: Boxes,
      permission: 'hatchery_masters.read',
    },
  ].filter((item) => canAccess(item.permission));

  const operationItems = [
    {
      path: '/hatchery/egg-inward',
      label: 'Egg Inward',
      icon: PackageCheck,
      permission: 'hatchery_inward.read',
    },
    {
      path: '/hatchery/egg-grading',
      label: 'Egg Grading',
      icon: Filter,
      permission: 'hatchery_inward.read',
    },
    {
      path: '/hatchery/fumigation',
      label: 'Fumigation',
      icon: Wind,
      permission: 'hatchery_inward.read',
    },
  ].filter((item) => canAccess(item.permission));

  const lifecycleItems = [
    {
      path: '/hatchery/batches',
      label: 'Incubation Batches',
      icon: Layers,
      permission: 'hatchery_incubation.read',
    },
    {
      path: '/hatchery/setter-loading',
      label: 'Setter Loading',
      icon: Cpu,
      permission: 'hatchery_incubation.read',
    },
    {
      path: '/hatchery/environment-logs',
      label: 'Environment Logs',
      icon: Thermometer,
      permission: 'hatchery_incubation.read',
    },
    {
      path: '/hatchery/candling',
      label: 'Candling Audit',
      icon: Eye,
      permission: 'hatchery_candling.read',
    },
    {
      path: '/hatchery/hatcher-transfer',
      label: 'Hatcher Transfer',
      icon: ArrowRightLeft,
      permission: 'hatchery_incubation.read',
    },
  ].filter((item) => canAccess(item.permission));

  if (
    topItems.length === 0 &&
    masterItems.length === 0 &&
    operationItems.length === 0 &&
    lifecycleItems.length === 0
  ) {
    return null;
  }

  const sectionOpen = isOpen('hatchery_module');
  const mastersOpen = isOpen('hatchery_masters');
  const lifecycleOpen = isOpen('hatchery_lifecycle');
  const isSectionActive = location.pathname.startsWith('/hatchery');
  const isMastersActive = masterItems.some((item) => location.pathname.startsWith(item.path));
  const isLifecycleActive = lifecycleItems.some((item) => location.pathname.startsWith(item.path));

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
          {topItems.map((item) => {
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

          {masterItems.length > 0 && (
            <div className="nav-subblock">
              <button
                type="button"
                aria-expanded={mastersOpen}
                onClick={() => toggle('hatchery_masters')}
                className={`nav-item nav-group-toggle nav-group-toggle--level1 ${isMastersActive ? 'is-parent-active' : ''}`}
                title="Expand or collapse Masters"
              >
                <div className="nav-item-main">
                  <Layers size={15} aria-hidden="true" />
                  <span className="nav-item-label">Masters</span>
                </div>
                {mastersOpen ? (
                  <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                ) : (
                  <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                )}
              </button>

              {mastersOpen && (
                <div className="nav-subtree nav-subtree--leaf">
                  {masterItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={Boolean(item.end)}
                        title={item.label}
                        className={({ isActive }) => `nav-item nav-item--sub ${isActive ? 'active' : ''}`}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span className="nav-item-label">{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {operationItems.map((item) => {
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

          {lifecycleItems.length > 0 && (
            <div className="nav-subblock">
              <button
                type="button"
                aria-expanded={lifecycleOpen}
                onClick={() => toggle('hatchery_lifecycle')}
                className={`nav-item nav-group-toggle nav-group-toggle--level1 ${isLifecycleActive ? 'is-parent-active' : ''}`}
                title="Expand or collapse Incubation Lifecycle"
              >
                <div className="nav-item-main">
                  <Activity size={15} aria-hidden="true" />
                  <span className="nav-item-label">Incubation Lifecycle</span>
                </div>
                {lifecycleOpen ? (
                  <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                ) : (
                  <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                )}
              </button>

              {lifecycleOpen && (
                <div className="nav-subtree nav-subtree--leaf">
                  {lifecycleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.path}
                        to={item.path}
                        end={Boolean(item.end)}
                        title={item.label}
                        className={({ isActive }) => `nav-item nav-item--sub ${isActive ? 'active' : ''}`}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span className="nav-item-label">{item.label}</span>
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
  );
}
