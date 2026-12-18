import React, { useState, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Bird, LayoutDashboard, Home, TrendingUp, ClipboardList, Wheat, Egg, Syringe, Truck, FileBarChart2, LogOut, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';
import Topbar from './Topbar.jsx';

/**
 * Dedicated standalone shell for the separated Breeder Application (`/breeder`).
 * Uses shared Authentication, Company, Branch, and RBAC contexts while keeping
 * Breeder navigation isolated from Accounting ERP menus.
 */
export default function BreederAppLayout() {
  const { user, hasPermission, getActiveRoleLabel, logout } = useAuth();
  const canViewShedMaster = hasPermission('breeder_sheds.read');
  const canViewFlockMaster = hasPermission('breeder_flocks.read');
  const canViewBreedCurves = hasPermission('breeder_masters.read');
  const canViewDailyPerformance = hasPermission('breeder_production.read');
  const canViewEggGrading = hasPermission('breeder_egg_grading.read');
  const canViewVaccination = hasPermission('breeder_vaccination.read');
  const canViewDispatch = hasPermission('breeder_dispatch.read');
  const canViewReports = hasPermission('breeder_reports.read');
  const { settings } = useSystemSettings();
  const location = useLocation();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  useEffect(() => {
    setMobileSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileSidebarOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileSidebarOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileSidebarOpen]);

  return (
    <div className="app-container">
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {mobileSidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${mobileSidebarOpen ? 'mobile-open' : ''}`} aria-label="Breeder Navigation">
        <div className="sidebar-header">
          <div className="brand-badge" style={{ backgroundColor: '#059669' }}>
            <Bird size={18} color="#ffffff" aria-hidden="true" />
          </div>
          <div className="brand-text-wrap">
            <div className="brand-title">{settings?.branding?.erpName || 'MPWPCL'} Breeder</div>
            <div className="brand-subtitle">Breeder Application</div>
          </div>
          {mobileSidebarOpen && (
            <button
              type="button"
              className="sidebar-close-btn"
              onClick={() => setMobileSidebarOpen(false)}
              aria-label="Close navigation menu"
            >
              <X size={18} />
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          <NavLink
            to="/breeder"
            end
            className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
            style={{ padding: '0.45rem 0.65rem', fontSize: '0.84rem' }}
          >
            <LayoutDashboard size={16} aria-hidden="true" />
            <span className="nav-item-label">Breeder Home</span>
          </NavLink>

          {canViewShedMaster && (
            <NavLink
              to="/breeder/sheds"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <Home size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Breeder-Shed Master</span>
            </NavLink>
          )}

          {canViewFlockMaster && (
            <NavLink
              to="/breeder/flocks"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <Bird size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Breeder-Flock / Batch Master</span>
            </NavLink>
          )}

          {canViewBreedCurves && (
            <NavLink
              to="/breeder/breed-standard-curves"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              title="Breeder-Breed Standard Curve Master"
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <TrendingUp size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Breeder-Breed Standard Curve Master</span>
            </NavLink>
          )}

          {canViewDailyPerformance && (
            <NavLink
              to="/breeder/daily-performance"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <ClipboardList size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Daily Shed Performance</span>
            </NavLink>
          )}

          {canViewDailyPerformance && (
            <NavLink
              to="/breeder/feed-details"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <Wheat size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Shed Daily Feed Detail</span>
            </NavLink>
          )}

          {canViewEggGrading && (
            <NavLink
              to="/breeder/egg-grading"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <Egg size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Daily Egg Grading</span>
            </NavLink>
          )}

          {canViewVaccination && (
            <NavLink
              to="/breeder/vaccination"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <Syringe size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Vaccination / Medicine Log</span>
            </NavLink>
          )}

          {canViewDispatch && (
            <NavLink
              to="/breeder/dispatch"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <Truck size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Hatching Egg Dispatch</span>
            </NavLink>
          )}

          {canViewReports && (
            <NavLink
              to="/breeder/reports"
              className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.84rem', marginTop: '0.2rem', lineHeight: 1.3 }}
            >
              <FileBarChart2 size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
              <span className="nav-item-label">Breeder Reports</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          <div className="user-profile-badge">
            <div className="user-avatar">
              {(user?.name || 'U').charAt(0).toUpperCase()}
            </div>
            <div className="user-info">
              <span className="user-name">{user?.name || 'User'}</span>
              <span className="user-role">
                {getActiveRoleLabel('breeder')}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="sidebar-logout-btn"
            title="Sign out"
            aria-label="Sign out"
          >
            <LogOut size={16} aria-hidden="true" />
          </button>
        </div>
      </aside>

      <div className="main-wrapper">
        <Topbar
          mobileSidebarOpen={mobileSidebarOpen}
          onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        />
        <main id="main-content" className="content-scrollable" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
    </div>
  );
}
