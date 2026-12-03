import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/auth.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(() => localStorage.getItem('fids_token'));
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);

  const logout = useCallback(() => {
    localStorage.removeItem('fids_token');
    localStorage.removeItem('fids_active_company_id');
    localStorage.removeItem('fids_active_branch_id');
    setToken(null);
    setUser(null);
    authApi.logout().catch(() => {});
  }, []);

  const loadSession = useCallback(async () => {
    try {
      setLoading(true);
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
        setUser(meData.user);
      } else {
        setUser(null);
      }
    } catch (err) {
      console.warn('[AuthContext] Session load failed:', err.message);
      logout();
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
    const data = await authApi.login(credentials);
    localStorage.setItem('fids_token', data.token);
    setToken(data.token);
    setUser(data.user);
    return data.user;
  };

  const hasPermission = (permission) => {
    if (!user) return false;
    if (user.isSuperAdmin) return true;
    const perms = user.permissions || [];
    if (perms.includes(permission)) return true;
    const [mod] = permission.split('.');
    if (mod && (perms.includes(`${mod}.manage`) || perms.includes('*'))) return true;
    if ((permission.startsWith('cost_categories.') || permission.startsWith('cost_centres.')) && perms.includes('ledgers.read')) return true;
    if ((permission.startsWith('tds_configuration.') || permission === 'tds_configuration') && (perms.includes('ledgers.read') || perms.includes('companies.read'))) return true;
    return false;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAuthenticated: !!user,
        isSuperAdmin: !!user?.isSuperAdmin,
        isCompanyAdmin: !!user?.isCompanyAdmin,
        loading,
        setupRequired,
        setSetupRequired,
        hasPermission,
        login,
        logout,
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
