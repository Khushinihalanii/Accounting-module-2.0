import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/auth.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('fids_token'));
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const [pendingRoleSelection, setPendingRoleSelection] = useState(false);
  const [connectionError, setConnectionError] = useState(null);

  const logout = useCallback(() => {
    localStorage.removeItem('fids_token');
    localStorage.removeItem('fids_active_company_id');
    localStorage.removeItem('fids_active_branch_id');
    localStorage.removeItem('fids_active_role_context');
    setToken(null);
    setUser(null);
    setPendingRoleSelection(false);
    setConnectionError(null);
    authApi.logout().catch(() => {});
  }, []);

  const loadSession = useCallback(async () => {
    try {
      setLoading(true);
      setConnectionError(null);
      // Check setup status first
      const setupData = await authApi.getSetupStatus();
      if (!setupData.isSetupComplete) {
        setSetupRequired(true);
        setLoading(false);
        return;
      }

      setSetupRequired(false);
      const storedToken = localStorage.getItem('fids_token');
      if (storedToken) {
        const meData = await authApi.getMe();
        if (meData.user?.activeRoleContext) {
          localStorage.setItem('fids_active_role_context', meData.user.activeRoleContext);
        } else {
          localStorage.removeItem('fids_active_role_context');
        }
        setUser(meData.user);
      } else {
        localStorage.removeItem('fids_active_role_context');
        setUser(null);
      }
    } catch (err) {
      const transientCodes = new Set([
        'NETWORK_ERROR',
        'DATABASE_UNAVAILABLE',
        'DB_CONNECTING',
        'ATLAS_IP_NOT_WHITELISTED',
        'DNS_RESOLUTION_FAILED',
        'DATABASE_TIMEOUT',
        'CONNECTION_REFUSED',
        'CONNECTION_ERROR',
        'BACKEND_RESTARTING',
      ]);
      if (err?.status === 503 || err?.status === 0 || transientCodes.has(err?.code)) {
        console.warn('[AuthContext] Temporary backend/database unavailability:', err.message);
        setConnectionError({ code: err.code || 'DATABASE_UNAVAILABLE', message: err.message });
      } else {
        console.warn('[AuthContext] Session load failed:', err.message);
        logout();
      }
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    loadSession();

    const handleUnauthorized = () => {
      logout();
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, [loadSession, logout]);

  const login = async (credentials) => {
    const requestedContext = credentials?.roleContext || '';
    if (requestedContext) {
      localStorage.setItem('fids_active_role_context', requestedContext);
    } else {
      localStorage.removeItem('fids_active_role_context');
    }

    const data = await authApi.login({
      email: credentials.email,
      password: credentials.password,
      ...(requestedContext ? { roleContext: requestedContext } : {}),
    });
    setConnectionError(null);
    // Clear previous session's tenant selections so a new user never sends stale X-Company-Id / X-Branch-Id headers
    localStorage.removeItem('fids_active_company_id');
    localStorage.removeItem('fids_active_branch_id');
    localStorage.setItem('fids_token', data.token);
    if (data.user?.activeRoleContext) {
      localStorage.setItem('fids_active_role_context', data.user.activeRoleContext);
    }
    const availableContexts = Array.isArray(data.user?.availableRoleContexts)
      ? data.user.availableRoleContexts
      : [];
    const needsRoleChoice =
      !requestedContext && !credentials?.skipRolePrompt && availableContexts.length > 1;
    setPendingRoleSelection(needsRoleChoice);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const switchRoleContext = useCallback(async (nextContext) => {
    if (!nextContext) return null;
    localStorage.setItem('fids_active_role_context', nextContext);
    const meData = await authApi.getMe();
    if (meData.user?.activeRoleContext) {
      localStorage.setItem('fids_active_role_context', meData.user.activeRoleContext);
    }
    setPendingRoleSelection(false);
    setUser(meData.user);
    return meData.user;
  }, []);

  const clearPendingRoleSelection = useCallback(() => {
    setPendingRoleSelection(false);
  }, []);

  const changePassword = async (payload) => {
    const data = await authApi.changePassword(payload);
    if (data?.token) {
      localStorage.setItem('fids_token', data.token);
      setToken(data.token);
    }
    const meData = await authApi.getMe();
    setUser(meData.user);
    return data;
  };

  const hasPermission = (permission) => {
    if (!user) return false;
    const perms = user.permissions || [];
    if (perms.includes(`-${permission}`)) return false;
    if (perms.includes(permission)) return true;
    const [mod] = permission.split('.');
    if (mod && (perms.includes(`${mod}.manage`) || perms.includes('*'))) return true;
    if (!user.isSuperAdmin && (permission.startsWith('cost_categories.') || permission.startsWith('cost_centres.')) && perms.includes('ledgers.read')) return true;
    if (!user.isSuperAdmin && (permission.startsWith('tds_configuration.') || permission === 'tds_configuration') && perms.includes('ledgers.read')) return true;
    return false;
  };

  const getActiveRoleLabel = (appContext = null) => {
    if (!user) return '';
    if (user.isSuperAdmin) return 'Super Admin';
    const effectiveApp = appContext || (user.activeRoleContext === 'supervisor' ? 'breeder' : 'accounting');
    if (effectiveApp === 'breeder') {
      return user.breederActiveRole?.displayLabel || (user.isBreederSupervisor ? 'SUPERVISOR' : 'Breeder Staff');
    }
    return (
      user.accountingActiveRole?.displayLabel ||
      user.accountingActiveRole?.name ||
      user.roles?.[0]?.name ||
      'Staff'
    );
  };

  const activeRoleContext = user?.activeRoleContext || 'erp';
  const availableRoleContexts = Array.isArray(user?.availableRoleContexts) ? user.availableRoleContexts : [];
  const defaultLandingPath = activeRoleContext === 'supervisor' ? '/breeder' : '/';

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user,
        isSuperAdmin: !!user?.isSuperAdmin,
        isCompanyAdmin: !!user?.isCompanyAdmin,
        isBreederSupervisor: !!user?.isBreederSupervisor,
        activeRoleContext,
        availableRoleContexts,
        defaultLandingPath,
        pendingRoleSelection,
        breederActiveRole: user?.breederActiveRole || null,
        accountingActiveRole: user?.accountingActiveRole || null,
        loading,
        setupRequired,
        setSetupRequired,
        connectionError,
        hasPermission,
        getActiveRoleLabel,
        login,
        switchRoleContext,
        clearPendingRoleSelection,
        logout,
        changePassword,
        refreshUser: loadSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
