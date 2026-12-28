import React, { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ArrowLeftRight, Boxes, ChevronDown, ChevronRight, Layers, PackageCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';

const MASTERS_PATH = '/inventory/masters';

const TRANSACTION_ITEMS = [
  {
    path: '/inventory/goods-receipts',
    label: 'Goods Receipt Note (GRN)',
    icon: PackageCheck,
    module: 'purchasing',
    permission: 'purchasing.read',
  },
];

/**
 * Inventory Management module menu for the unified ERP Sidebar.
 * Structure:
 *  - Masters Record (the existing inventory masters page)
 *  - Inventory Transactions (Goods Receipt Note)
 */
export default function InventoryManagementMenu({ accordion }) {
  const { hasPermission } = useAuth();
  const { isModuleVisible } = useSystemSettings();
  const { pathname } = useLocation();
  const { isOpen, toggle, expandMany } = accordion;

  const isMastersActive = pathname.startsWith(MASTERS_PATH);
  const isTransactionsActive = TRANSACTION_ITEMS.some((item) => pathname.startsWith(item.path));

  // Show the current page in the menu when it is opened; the user can still collapse the menu afterwards
  useEffect(() => {
    if (isTransactionsActive) expandMany(['inventory_management', 'inventory_transactions']);
    else if (isMastersActive) expandMany(['inventory_management']);
  }, [isTransactionsActive, isMastersActive, expandMany]);

  const canAccess = (module, permission) => isModuleVisible(module) && hasPermission(permission);
  const showMasters = canAccess('inventory_management', 'inventory_management.read');
  const transactionItems = TRANSACTION_ITEMS.filter((item) => canAccess(item.module, item.permission));

  if (!showMasters && transactionItems.length === 0) return null;

  const sectionOpen = isOpen('inventory_management');
  const transactionsOpen = isOpen('inventory_transactions');
  const isSectionActive = isMastersActive || isTransactionsActive;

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
          {showMasters && (
            <NavLink
              to={MASTERS_PATH}
              title="Masters Record"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
            >
              <Layers size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
              <span className="nav-item-label">Masters Record</span>
            </NavLink>
          )}

          {transactionItems.length > 0 && (
            <div className="nav-subblock">
              <button
                type="button"
                aria-expanded={transactionsOpen}
                onClick={() => toggle('inventory_transactions')}
                className={`nav-item nav-group-toggle nav-group-toggle--level1 ${isTransactionsActive ? 'is-parent-active' : ''}`}
                title="Expand or collapse Inventory Transactions"
              >
                <div className="nav-item-main">
                  <ArrowLeftRight size={15} aria-hidden="true" />
                  <span className="nav-item-label">Inventory Transactions</span>
                </div>
                {transactionsOpen ? (
                  <ChevronDown size={13} className="nav-chevron" aria-hidden="true" />
                ) : (
                  <ChevronRight size={13} className="nav-chevron" aria-hidden="true" />
                )}
              </button>

              {transactionsOpen && (
                <div className="nav-subtree nav-subtree--leaf">
                  {transactionItems.map(({ path, label, icon: Icon }) => (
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
          )}
        </div>
      )}
    </div>
  );
}
