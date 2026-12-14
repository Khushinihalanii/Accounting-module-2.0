import React, { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Bird, Lock, Mail, ShieldAlert, ShieldCheck, LogOut } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useSystemSettings } from '../../context/SystemSettingsContext.jsx';

const REQUIRED_BREEDER_ENTRY_PERMS = [
  'breeder_masters.read',
  'breeder_sheds.read',
  'breeder_flocks.read',
  'breeder_production.read',
  'breeder_egg_grading.read',
  'breeder_vaccination.read',
  'breeder_dispatch.read',
  'breeder_reports.read',
];

function hasPermissionInUser(userObj, permission) {
  if (!userObj) return false;
  const perms = userObj.permissions || [];
  if (perms.includes(`-${permission}`)) return false;
  if (perms.includes(permission)) return true;
  const [mod] = permission.split('.');
  if (mod && perms.includes(`${mod}.manage`)) return true;
  return false;
}

function evaluateBreederAccess(userObj) {
  if (!userObj) {
    return { allowed: false, reason: '' };
  }
  if (userObj.status && userObj.status !== 'active') {
    return {
      allowed: false,
      reason: 'Access denied. Your user account is inactive or disabled.',
    };
  }
  if (userObj.isSuperAdmin) {
    return {
      allowed: false,
      reason:
        'Access denied. Super Admin accounts are restricted from the Breeder Application. Please sign in with an active Supervisor account.',
    };
  }
  if (!userObj.isBreederSupervisor) {
    return {
      allowed: false,
      reason:
        'Access denied. Breeder Application access is strictly limited to users assigned an active Supervisor role.',
    };
  }
  const hasCompany = Array.isArray(userObj.assignedCompanies) && userObj.assignedCompanies.length > 0;
  if (!hasCompany) {
    return {
      allowed: false,
      reason: 'Access denied. No active company is assigned to your Supervisor account.',
    };
  }
  const hasBreederPerm = REQUIRED_BREEDER_ENTRY_PERMS.some((perm) =>
    hasPermissionInUser(userObj, perm)
  );
  if (!hasBreederPerm) {
    return {
      allowed: false,
      reason:
        'Access denied. Your Supervisor role does not have the required Breeder permissions assigned.',
    };
  }
  return { allowed: true, reason: '' };
}

/**
 * Dedicated `/breeder/login` entry reusing the central ERP User & JWT auth flow,
 * enforcing strict Supervisor-only + Breeder permission + company access checks.
 */
export default function BreederLoginPage() {
  const { user, isAuthenticated, login, logout, connectionError } = useAuth();
  const { settings } = useSystemSettings();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const currentSessionEval = isAuthenticated ? evaluateBreederAccess(user) : { allowed: false, reason: '' };

  if (isAuthenticated && currentSessionEval.allowed) {
    const requestedPath = location.state?.from?.pathname;
    const safeTarget =
      requestedPath && requestedPath.startsWith('/breeder') && requestedPath !== '/breeder/login'
        ? requestedPath
        : '/breeder';
    return <Navigate to={safeTarget} replace />;
  }

  const displayedError = error || currentSessionEval.reason || connectionError?.message || '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (loading) return;
    setError('');
    setLoading(true);

    try {
      const loggedInUser = await login({ email, password });
      const accessCheck = evaluateBreederAccess(loggedInUser);
      if (!accessCheck.allowed) {
        await logout();
        setError(accessCheck.reason);
        return;
      }

      const requestedPath = location.state?.from?.pathname;
      const targetPath =
        requestedPath && requestedPath.startsWith('/breeder') && requestedPath !== '/breeder/login'
          ? requestedPath
          : '/breeder';
      navigate(targetPath, { replace: true });
    } catch (err) {
      setError(err.message || 'Authentication failed. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleClearCurrentSession = () => {
    setError('');
    logout();
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(145deg, #064e3b 0%, #0f172a 60%, #020617 100%)',
        padding: '1.5rem',
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: '430px',
          backgroundColor: '#ffffff',
          borderRadius: '16px',
          boxShadow: '0 24px 36px -8px rgba(0, 0, 0, 0.35)',
          padding: '2.25rem',
          borderTop: '4px solid #059669',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '1.75rem' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '54px',
              height: '54px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #059669, #10b981)',
              color: '#ffffff',
              marginBottom: '0.85rem',
            }}
          >
            <Bird size={28} aria-hidden="true" />
          </div>

          <h1 style={{ fontSize: '1.45rem', fontWeight: 700, color: '#0f172a', margin: '0 0 0.35rem' }}>
            {settings?.branding?.erpName || 'MPWPCL'} Breeder Portal
          </h1>
          <p style={{ fontSize: '0.84rem', color: '#64748b', margin: '0 0 0.65rem' }}>
            Dedicated Poultry Breeder Operations Entry
          </p>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              fontSize: '0.73rem',
              fontWeight: 700,
              padding: '3px 10px',
              borderRadius: 999,
              backgroundColor: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0',
            }}
          >
            <ShieldCheck size={13} aria-hidden="true" />
            Supervisor Role Required
          </span>
        </div>

        {displayedError && (
          <div
            role="alert"
            style={{
              padding: '0.85rem',
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: '8px',
              marginBottom: '1.25rem',
              fontSize: '0.84rem',
              color: '#b91c1c',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.55rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.5rem' }}>
              <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>{displayedError}</span>
            </div>
            {isAuthenticated && !currentSessionEval.allowed && (
              <button
                type="button"
                onClick={handleClearCurrentSession}
                className="btn btn-secondary"
                style={{
                  alignSelf: 'flex-start',
                  fontSize: '0.76rem',
                  padding: '0.3rem 0.65rem',
                  color: '#991b1b',
                  borderColor: '#fca5a5',
                }}
              >
                <LogOut size={13} /> Sign Out Current Session
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label required" htmlFor="breeder-login-email">
              Supervisor Email Address
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="breeder-login-email"
                type="text"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="supervisor@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="username"
              />
              <Mail
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <div className="form-group" style={{ marginBottom: '1.4rem' }}>
            <label className="form-label required" htmlFor="breeder-login-password">
              Password
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="breeder-login-password"
                type="password"
                required
                className="form-input"
                style={{ paddingLeft: '2.5rem' }}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <Lock
                size={16}
                color="#94a3b8"
                style={{ position: 'absolute', left: '0.85rem', top: '50%', transform: 'translateY(-50%)' }}
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="btn btn-primary"
            style={{
              width: '100%',
              padding: '0.75rem',
              fontSize: '0.95rem',
              backgroundColor: '#059669',
              borderColor: '#059669',
            }}
          >
            {loading ? <span className="loading-spinner" /> : 'Sign In to Breeder Workspace'}
          </button>
        </form>
      </div>
    </div>
  );
}
