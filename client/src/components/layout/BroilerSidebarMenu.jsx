import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  Bird,
  LayoutDashboard,
  Layers,
  Users,
  Home,
  UserCheck,
  FileText,
  ArrowRightLeft,
  Wrench,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function BroilerSidebarMenu({ accordion }) {
  const { isAuthenticated, hasPermission } = useAuth();
  const location = useLocation();
  const { isOpen, toggle } = accordion;

  const canSeeMasters = hasPermission('broiler_masters.read');
  const canSeeTransfers = hasPermission('broiler_member_transfers.read');
  const canSeeMaint = hasPermission('broiler_shed_maintenance.read');
  if (!isAuthenticated || (!canSeeMasters && !canSeeTransfers && !canSeeMaint)) {
    return null;
  }

  const masterItems = [
    { path: '/commercial-broiler/masters/members', label: 'Member / Didi Master', icon: Users, permission: 'broiler_masters.read' },
    { path: '/commercial-broiler/masters/member-transfer', label: 'Member Transfer', icon: ArrowRightLeft, permission: 'broiler_member_transfers.read' },
    { path: '/commercial-broiler/masters/shg', label: 'SHG Master', icon: Layers, permission: 'broiler_masters.read' },
    { path: '/commercial-broiler/masters/sheds', label: 'Member Shed Master', icon: Home, permission: 'broiler_masters.read' },
    { path: '/commercial-broiler/masters/member-shed-maintenance', label: 'Member Shed Maintenance', icon: Wrench, permission: 'broiler_shed_maintenance.read' },
    { path: '/commercial-broiler/masters/supervisor-mapping', label: 'Supervisor Mapping', icon: UserCheck, permission: 'broiler_masters.read' },
    { path: '/commercial-broiler/masters/agreements', label: 'Agreement Master', icon: FileText, permission: 'broiler_masters.read' },
  ].filter((item) => hasPermission(item.permission));

  const sectionOpen = isOpen('broiler_module');
  const mastersOpen = isOpen('broiler_masters');
  const isSectionActive = location.pathname.startsWith('/commercial-broiler');
  const isMastersActive = masterItems.some((item) => location.pathname === item.path);

  return (
    <div style={{ marginTop: '0.5rem' }}>
      <button
        type="button"
        onClick={() => toggle('broiler_module')}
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
        title="Expand or collapse Commercial Broiler"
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
          <span>Commercial Broiler</span>
        </span>
        {sectionOpen ? (
          <ChevronDown size={13} style={{ color: '#64748b' }} aria-hidden="true" />
        ) : (
          <ChevronRight size={13} style={{ color: '#64748b' }} aria-hidden="true" />
        )}
      </button>

      {sectionOpen && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem', marginTop: '0.15rem' }}>
          {/* Dashboard */}
          <NavLink
            to="/commercial-broiler/dashboard"
            end
            title="Dashboard"
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            style={{ padding: '0.42rem 0.65rem', fontSize: '0.83rem' }}
          >
            <LayoutDashboard size={16} style={{ flexShrink: 0 }} aria-hidden="true" />
            <span className="nav-item-label">Dashboard</span>
          </NavLink>

          {/* Masters (collapsible group) */}
          {masterItems.length > 0 && (
            <div className="nav-subblock">
              <button
                type="button"
                aria-expanded={mastersOpen}
                onClick={() => toggle('broiler_masters')}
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
                        end
                        title={item.label}
                        className={({ isActive }) => `nav-item nav-item--sub ${isActive ? 'active' : ''}`}
                      >
                        <Icon size={14} style={{ flexShrink: 0 }} aria-hidden="true" />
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
