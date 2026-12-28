import React, { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ArrowLeftRight, Boxes, ChevronDown, ChevronRight, Layers, PackageCheck, Scale, Tag, Warehouse } from 'lucide-react';
import { INVENTORY_MASTERS } from '../../config/inventoryMasters.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';

const MASTER_ICONS = { items: Boxes, warehouses: Warehouse, uoms: Scale, categories: Tag };

const MENU_GROUPS = [
  {
    key: 'inventory_masters',
    label: 'Masters Record',
    icon: Layers,
    items: INVENTORY_MASTERS.filter((master) => !master.hidden).map(({ key, path, label }) => ({
      path,
      label,
      icon: MASTER_ICONS[key],
      module: 'inventory_management',
      permission: 'inventory_management.read',
    })),
  },
  {
    key: 'inventory_transactions',
    label: 'Inventory Transactions',
    icon: ArrowLeftRight,
    items: [
      {
        path: '/inventory/goods-receipts',
        label: 'Goods Receipt Note (GRN)',
        icon: PackageCheck,
        module: 'purchasing',
        permission: 'purchasing.read',
      },
    ],
  },
];

/**
 * Inventory Management module menu for the unified ERP Sidebar.
 * Structure:
 *  - Masters Record (Stock Item Master; the other masters are hidden for now, see inventoryMasters.js)
 *  - Inventory Transactions (Goods Receipt Note)
 */
export default function InventoryManagementMenu({ accordion }) {
  const { hasPermission } = useAuth();
  const { isModuleVisible } = useSystemSettings();
  const { pathname } = useLocation();
  const { isOpen, toggle, expandMany } = accordion;

  const activeGroup = MENU_GROUPS.find((group) => group.items.some((item) => pathname.startsWith(item.path)))?.key;

  // Show the current page in the menu when it is opened; the user can still collapse the menu afterwards
  useEffect(() => {
    if (activeGroup) expandMany(['inventory_management', activeGroup]);
  }, [activeGroup, expandMany]);

  const groups = MENU_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isModuleVisible(item.module) && hasPermission(item.permission)),
  })).filter((group) => group.items.length > 0);

  if (groups.length === 0) return null;

  const sectionOpen = isOpen('inventory_management');
  const isSectionActive = Boolean(activeGroup);

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button
        type="button"
        onClick={() => toggle('inventory_management')}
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
          {groups.map(({ key, label: groupLabel, icon: GroupIcon, items }) => {
            const groupOpen = isOpen(key);
            return (
              <div key={key} className="nav-subblock">
                <button
                  type="button"
                  aria-expanded={groupOpen}
                  onClick={() => toggle(key)}
                  className={`nav-item nav-group-toggle nav-group-toggle--level1 ${activeGroup === key ? 'is-parent-active' : ''}`}
                  title={`Expand or collapse ${groupLabel}`}
                >
                  <div className="nav-item-main">
                    <GroupIcon size={15} aria-hidden="true" />
                    <span className="nav-item-label">{groupLabel}</span>
                  </div>
                  {groupOpen ? (
                    <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                  ) : (
                    <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                  )}
                </button>

                {groupOpen && (
                  <div className="nav-subtree nav-subtree--leaf">
                    {items.map(({ path, label, icon: Icon }) => (
                      <NavLink
                        key={path}
                        to={path}
                        title={label}
                        className={({ isActive }) => `nav-item nav-item--sub ${isActive ? 'active' : ''}`}
                      >
                        <Icon size={14} aria-hidden="true" />
                        <span className="nav-item-label">{label}</span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
