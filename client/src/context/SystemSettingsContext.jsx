import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { systemSettingsApi } from '../api/systemSettings.js';
import { useAuth } from './AuthContext.jsx';
import { useCompany } from './CompanyContext.jsx';

const SystemSettingsContext = createContext(null);

const DEFAULT_SETTINGS = {
  branding: {
    erpName: 'FIDS',
    erpSubtitle: 'Accounting ERP',
    logoUrl: '',
    faviconUrl: '',
  },
  theme: {
    mode: 'light',
    primaryColor: '#2563eb',
    secondaryColor: '#38bdf8',
    headerColor: '#ffffff',
    sidebarColor: '#0f172a',
    backgroundColor: '#f8fafc',
  },
  layout: {
    sidebarStyle: 'expanded',
    navigationMode: 'sidebar',
    density: 'comfortable',
    showModuleBadges: true,
  },
  modules: {
    showComingSoonModules: true,
    enabledModules: {},
  },
  crmConfig: {
    enabled: false,
    defaultPipelineName: 'Enterprise Sales Pipeline',
    defaultLeadStages: ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost'],
  },
  security: {
    allowCompanyAdminCreateUsers: true,
    allowCompanyAdminCreateRoles: true,
    allowCompanyAdminCloneRoles: true,
    enforcePasswordMinLength: 8,
  },
};

function darkenHex(hex, percent = 15) {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex || '')) return '#1d4ed8';
  const num = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.floor(((num >> 16) & 255) * (1 - percent / 100)));
  const g = Math.max(0, Math.floor(((num >> 8) & 255) * (1 - percent / 100)));
  const b = Math.max(0, Math.floor((num & 255) * (1 - percent / 100)));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function applyThemeToDocument(settings) {
  if (typeof document === 'undefined' || !settings) return;
  const root = document.documentElement;
  const theme = settings.theme || DEFAULT_SETTINGS.theme;
  const layout = settings.layout || DEFAULT_SETTINGS.layout;
  const branding = settings.branding || DEFAULT_SETTINGS.branding;

  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const effectiveMode =
    theme.mode === 'system' ? (prefersDark ? 'dark' : 'light') : theme.mode || 'light';

  root.setAttribute('data-theme', effectiveMode);
  root.setAttribute('data-density', layout.density || 'comfortable');
  root.setAttribute('data-sidebar', layout.sidebarStyle || 'expanded');
  root.style.colorScheme = effectiveMode;

  const primary = theme.primaryColor || '#2563eb';
  const secondary = theme.secondaryColor || '#38bdf8';
  const sidebarBg = theme.sidebarColor || '#0f172a';
  const headerBg =
    effectiveMode === 'dark' && (!theme.headerColor || theme.headerColor.toLowerCase() === '#ffffff')
      ? '#111827'
      : theme.headerColor || '#ffffff';
  const appBg =
    effectiveMode === 'dark' && (!theme.backgroundColor || theme.backgroundColor.toLowerCase() === '#f8fafc')
      ? '#0b1120'
      : theme.backgroundColor || '#f8fafc';

  root.style.setProperty('--color-primary', primary);
  root.style.setProperty('--color-primary-hover', darkenHex(primary, 14));
  root.style.setProperty('--color-secondary', secondary);
  root.style.setProperty('--sidebar-active-text', secondary);
  root.style.setProperty('--sidebar-bg', sidebarBg);
  root.style.setProperty('--bg-header', headerBg);
  root.style.setProperty('--bg-app', appBg);

  if (effectiveMode === 'dark') {
    root.style.setProperty('--bg-card', '#111827');
    root.style.setProperty('--bg-subtle', '#1e293b');
    root.style.setProperty('--text-main', '#f1f5f9');
    root.style.setProperty('--text-muted', '#94a3b8');
    root.style.setProperty('--text-dim', '#64748b');
    root.style.setProperty('--border-light', '#1f2937');
    root.style.setProperty('--border-strong', '#334155');
    root.style.setProperty('--color-primary-light', 'rgba(37, 99, 235, 0.18)');
  } else {
    root.style.setProperty('--bg-card', '#ffffff');
    root.style.setProperty('--bg-subtle', '#f1f5f9');
    root.style.setProperty('--text-main', '#0f172a');
    root.style.setProperty('--text-muted', '#64748b');
    root.style.setProperty('--text-dim', '#94a3b8');
    root.style.setProperty('--border-light', '#e2e8f0');
    root.style.setProperty('--border-strong', '#cbd5e1');
    root.style.setProperty('--color-primary-light', '#eff6ff');
  }

  const titleName = branding.erpName || 'FIDS';
  const titleSub = branding.erpSubtitle || 'Accounting ERP';
  document.title = `${titleName} ${titleSub} — Enterprise Resource Management`;

  if (branding.faviconUrl) {
    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = branding.faviconUrl;
  }
}

export function SystemSettingsProvider({ children }) {
  const { isAuthenticated, isSuperAdmin, user, activeRoleContext } = useAuth();
  const { selectedCompany } = useCompany();

  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [moduleAccess, setModuleAccess] = useState({});
  const [activeCompanyPolicy, setActiveCompanyPolicy] = useState(null);
  const [loaded, setLoaded] = useState(false);

  const loadBootstrap = useCallback(async () => {
    try {
      const data = await systemSettingsApi.getBootstrap();
      if (data) {
        setSettings((prev) => {
          const merged = {
            ...prev,
            branding: { ...prev.branding, ...(data.branding || {}) },
            theme: { ...prev.theme, ...(data.theme || {}) },
            layout: { ...prev.layout, ...(data.layout || {}) },
          };
          applyThemeToDocument(merged);
          return merged;
        });
      }
    } catch {
      applyThemeToDocument(DEFAULT_SETTINGS);
    } finally {
      setLoaded(true);
    }
  }, []);

  const refreshContext = useCallback(async () => {
    if (!isAuthenticated) {
      setModuleAccess({});
      setActiveCompanyPolicy(null);
      return;
    }

    try {
      const data = await systemSettingsApi.getContext(selectedCompany?._id || '');
      if (data?.settings) {
        setSettings((prev) => {
          const merged = {
            ...prev,
            ...data.settings,
            branding: { ...prev.branding, ...(data.settings.branding || {}) },
            theme: { ...prev.theme, ...(data.settings.theme || {}) },
            layout: { ...prev.layout, ...(data.settings.layout || {}) },
            modules: { ...prev.modules, ...(data.settings.modules || {}) },
            crmConfig: { ...prev.crmConfig, ...(data.settings.crmConfig || {}) },
            security: { ...prev.security, ...(data.settings.security || {}) },
          };
          applyThemeToDocument(merged);
          return merged;
        });
      }
      setModuleAccess(data?.moduleAccess || {});
      setActiveCompanyPolicy(data?.activeCompanyPolicy || null);
    } catch {
      // Keep previous settings on transient error
    }
  }, [isAuthenticated, selectedCompany?._id, activeRoleContext, user?.permissions?.length]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    refreshContext();
  }, [refreshContext]);

  // Listen to OS color scheme changes when theme.mode === 'system'
  useEffect(() => {
    if (settings?.theme?.mode !== 'system' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeToDocument(settings);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [settings]);

  const applyPreviewSettings = useCallback((nextSettings) => {
    setSettings((prev) => {
      const merged = { ...prev, ...nextSettings };
      applyThemeToDocument(merged);
      return merged;
    });
  }, []);

  const isModuleVisible = useCallback(
    (moduleId) => {
      if (activeRoleContext === 'supervisor') {
        if (moduleId !== 'breeder') return false;
        return Boolean(moduleAccess?.breeder?.visible);
      }
      if (moduleId === 'system_settings') return Boolean(isSuperAdmin);
      if (moduleAccess && moduleAccess[moduleId] !== undefined) {
        return Boolean(moduleAccess[moduleId].visible);
      }
      return Boolean(isSuperAdmin);
    },
    [moduleAccess, isSuperAdmin, activeRoleContext]
  );

  return (
    <SystemSettingsContext.Provider
      value={{
        settings,
        moduleAccess,
        activeCompanyPolicy,
        loaded,
        refreshContext,
        applyPreviewSettings,
        isModuleVisible,
      }}
    >
      {children}
    </SystemSettingsContext.Provider>
  );
}

export function useSystemSettings() {
  const ctx = useContext(SystemSettingsContext);
  if (!ctx) {
    throw new Error('useSystemSettings must be used within SystemSettingsProvider');
  }
  return ctx;
}
