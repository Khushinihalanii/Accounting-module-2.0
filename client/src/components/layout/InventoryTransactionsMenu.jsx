import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight, PackageCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';

const ITEMS = [
  { label: 'Goods Receipt Note (GRN)', path: '/inventory/goods-receipts', icon: PackageCheck, permission: 'purchasing.read' },
];

/** Sidebar section for stock transactions. */
export default function InventoryTransactionsMenu({ accordion }) {
  const { hasPermission } = useAuth();
  const { isModuleVisible } = useSystemSettings();
  const location = useLocation();
  const { isOpen, toggle } = accordion;

  const items = isModuleVisible('purchasing') ? ITEMS.filter((item) => hasPermission(item.permission)) : [];
  if (items.length === 0) return null;

  // Open while one of its pages is on screen, so the current page is always visible in the menu
  const active = items.some((item) => location.pathname.startsWith(item.path));
  const open = active || isOpen('inventory_transactions');

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => toggle('inventory_transactions')}
        className="nav-section-header-btn"
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          background: 'transparent', border: 'none', cursor: 'pointer', padding: '0.35rem 0.65rem',
        }}
        title="Expand or collapse Inventory Transactions"
      >
        <span className="nav-section-title" style={{ padding: 0 }}>Inventory Transactions</span>
        {open ? <ChevronDown size={13} style={{ color: '#64748b' }} /> : <ChevronRight size={13} style={{ color: '#64748b' }} />}
      </button>

      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
          {items.map(({ label, path, icon: Icon }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
            >
              <Icon size={16} />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      )}
    </div>
  );
}
