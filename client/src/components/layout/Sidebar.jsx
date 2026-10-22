import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  Network,
  GitBranch,
  Users,
  ShieldCheck,
  Settings,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Sidebar() {
  const { user, isSuperAdmin, hasPermission, logout } = useAuth();

  const navItems = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
    { label: 'Company Management', path: '/companies', icon: Building2, permission: 'companies.read' },
    { label: 'Group Companies', path: '/groups', icon: Network, permission: 'groups.manage' },
    { label: 'Branch Management', path: '/branches', icon: GitBranch, permission: 'branches.manage' },
    { label: 'User Management', path: '/users', icon: Users, permission: 'users.read' },
    { label: 'Role & Permissions', path: '/roles', icon: ShieldCheck, permission: 'roles.read' },
    { label: 'Settings & Health', path: '/settings', icon: Settings },
  ];

  const visibleNav = navItems.filter((item) => {
    if (!item.permission) return true;
    return isSuperAdmin || hasPermission(item.permission);
  });

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <div className="brand-badge">FIDS</div>
        <div>
          <div className="brand-title">Accounting ERP</div>
          <div className="brand-subtitle">Enterprise Edition</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-section-title">Navigation</div>
        {visibleNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <div className="sidebar-footer">
        <div className="user-profile-badge">
          <div className="user-avatar">
            {(user?.name || 'U').charAt(0).toUpperCase()}
          </div>
          <div className="user-info">
            <span className="user-name">{user?.name || 'User'}</span>
            <span className="user-role">
              {isSuperAdmin ? 'Super Admin' : user?.roles?.[0]?.name || 'Staff'}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="btn btn-secondary"
          style={{ padding: '0.45rem', border: 'none', background: 'transparent', color: '#94a3b8' }}
          title="Sign out"
        >
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
}
