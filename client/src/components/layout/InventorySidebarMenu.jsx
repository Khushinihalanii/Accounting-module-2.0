import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Boxes,
  Layers,
  MapPin,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';

/**
 * Inventory Management sidebar section with collapsible Masters submenu:
 * - Godown Master (/inventory/godowns)
 */
export default function InventorySidebarMenu({ accordion, onNavigate = null }) {
  const { isAuthenticated, isSuperAdmin, hasPermission } = useAuth();
  const { isModuleVisible } = useSystemSettings();
  const location = useLocation();
  const { isOpen, toggle } = accordion;

  if (!isAuthenticated || isSuperAdmin || !isModuleVisible('inventory_management')) {
    return null;
  }

  const canAccess = (perm) => {
    if (Array.isArray(perm)) {
      return perm.some((p) => hasPermission(p));
    }
    return hasPermission(perm);
  };

  const masterItems = [
    {
      path: '/inventory/godowns',
      label: 'Godown Master',
      icon: MapPin,
      permission: ['inventory_management.read', 'inventory_management.manage', 'ledgers.read', 'vouchers.read'],
    },
  ].filter((item) => canAccess(item.permission));

  if (masterItems.length === 0) {
    return null;
  }

  const sectionOpen = isOpen('inventory_module');
  const mastersOpen = isOpen('inventory_masters');
  const isSectionActive = location.pathname.startsWith('/inventory');
  const isMastersActive = masterItems.some((item) => location.pathname.startsWith(item.path));

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button
        type="button"
        onClick={() => toggle('inventory_module')}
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
        title="Expand or collapse Inventory Management"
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
          <Boxes size={14} aria-hidden="true" />
          <span>Inventory Management</span>
        </span>
        {sectionOpen ? (
          <ChevronDown size={13} style={{ color: '#64748b' }} aria-hidden="true" />
        ) : (
          <ChevronRight size={13} style={{ color: '#64748b' }} aria-hidden="true" />
        )}
      </button>

      {sectionOpen && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
          <div className="nav-subblock">
            <button
              type="button"
              aria-expanded={mastersOpen}
              onClick={() => toggle('inventory_masters')}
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
                      onClick={typeof onNavigate === 'function' ? onNavigate : undefined}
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
        </div>
      )}
    </div>
  );
}
