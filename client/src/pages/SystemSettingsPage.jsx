import React, { useState, useEffect, useCallback } from 'react';
import {
  Settings,
  Palette,
  Layout,
  Boxes,
  Briefcase,
  ShieldAlert,
  Building2,
  Save,
  RotateCcw,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import { systemSettingsApi } from '../api/systemSettings.js';
import { useSystemSettings } from '../context/SystemSettingsContext.jsx';
import { LoadingState, ErrorBanner } from '../components/common/Feedback.jsx';

const TABS = [
  { id: 'branding', label: 'ERP Branding', icon: Sparkles },
  { id: 'theme', label: 'Theme & Colors', icon: Palette },
  { id: 'layout', label: 'Layout & Nav', icon: Layout },
  { id: 'modules', label: 'Modules & Ceilings', icon: Boxes },
  { id: 'crm', label: 'CRM Config', icon: Briefcase },
  { id: 'security', label: 'Security & Limits', icon: ShieldAlert },
];

const DEFAULT_THEME = {
  mode: 'light',
  primaryColor: '#2563eb',
  secondaryColor: '#38bdf8',
  headerColor: '#ffffff',
  sidebarColor: '#0f172a',
  backgroundColor: '#f8fafc',
};

export default function SystemSettingsPage() {
  const { refreshContext, applyPreviewSettings } = useSystemSettings();

  const [activeTab, setActiveTab] = useState('branding');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingCompany, setSavingCompany] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(null);

  const [form, setForm] = useState(null);
  const [companies, setCompanies] = useState([]);
  const [configurableModules, setConfigurableModules] = useState([]);
  const [assignableCatalog, setAssignableCatalog] = useState([]);

  // Company-wise module & ceiling editor state
  const [selectedPolicyCompanyId, setSelectedPolicyCompanyId] = useState('');
  const [companyEnabledModules, setCompanyEnabledModules] = useState(null);
  const [companyCeilings, setCompanyCeilings] = useState(null);
  const [companyCrmOverride, setCompanyCrmOverride] = useState({
    enabled: false,
    pipelineName: 'Enterprise Sales Pipeline',
    leadStagesText: 'New, Qualified, Proposal, Negotiation, Won, Lost',
  });

  const hydrateCompanyPolicyState = useCallback((compId, companiesList, settingsData) => {
    const comp = companiesList.find((c) => c._id === compId);
    if (!comp) return;
    setCompanyEnabledModules(Array.isArray(comp.enabledModules) ? [...comp.enabledModules] : null);
    setCompanyCeilings(Array.isArray(comp.permissionCeilings) ? [...comp.permissionCeilings] : null);

    const crmOv = (settingsData?.crmConfig?.companyOverrides || []).find(
      (o) => String(o.company) === String(compId)
    );
    setCompanyCrmOverride({
      enabled: crmOv ? Boolean(crmOv.enabled) : Boolean(settingsData?.crmConfig?.enabled),
      pipelineName: crmOv?.pipelineName || settingsData?.crmConfig?.defaultPipelineName || 'Enterprise Sales Pipeline',
      leadStagesText: (
        crmOv?.leadStages ||
        settingsData?.crmConfig?.defaultLeadStages || ['New', 'Qualified', 'Proposal', 'Negotiation', 'Won', 'Lost']
      ).join(', '),
    });
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await systemSettingsApi.getAdminConfig();
      setForm(data.settings);
      setCompanies(data.companies || []);
      setConfigurableModules(data.configurableModules || []);
      setAssignableCatalog(data.assignablePermissionsCatalog || []);

      if ((data.companies || []).length > 0) {
        const firstId = selectedPolicyCompanyId || data.companies[0]._id;
        setSelectedPolicyCompanyId(firstId);
        hydrateCompanyPolicyState(firstId, data.companies, data.settings);
      }
    } catch (err) {
      setError(err.message || 'Failed to load System Settings.');
    } finally {
      setLoading(false);
    }
  }, [hydrateCompanyPolicyState, selectedPolicyCompanyId]);

  useEffect(() => {
    loadConfig();
  }, [loadConfig]);

  const handleSelectPolicyCompany = (compId) => {
    setSelectedPolicyCompanyId(compId);
    hydrateCompanyPolicyState(compId, companies, form);
  };

  const handleSaveGlobal = async (sectionsPayload) => {
    try {
      setSaving(true);
      setError(null);
      setSuccess(null);
      const data = await systemSettingsApi.updateAdminConfig(sectionsPayload);
      setForm(data.settings);
      setCompanies(data.companies || []);
      await refreshContext();
      setSuccess('Global ERP configuration saved and applied successfully.');
    } catch (err) {
      setError(err.message || 'Failed to save configuration.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCompanyPolicy = async () => {
    if (!selectedPolicyCompanyId) return;
    try {
      setSavingCompany(true);
      setError(null);
      setSuccess(null);
      await systemSettingsApi.updateCompanyPolicy(selectedPolicyCompanyId, {
        enabledModules: companyEnabledModules,
        permissionCeilings: companyCeilings,
        crmOverride: {
          enabled: companyCrmOverride.enabled,
          pipelineName: companyCrmOverride.pipelineName,
          leadStages: companyCrmOverride.leadStagesText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      });
      await loadConfig();
      await refreshContext();
      setSuccess('Company module & permission policy saved.');
    } catch (err) {
      setError(err.message || 'Failed to update company module configuration.');
    } finally {
      setSavingCompany(false);
    }
  };

  const handleLogoFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 250 * 1024) {
      setError('Logo file must be under 250 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({
        ...prev,
        branding: { ...prev.branding, logoUrl: String(reader.result || '') },
      }));
    };
    reader.readAsDataURL(file);
  };

  if (loading || !form) {
    return <LoadingState message="Loading Super Admin System Configuration..." />;
  }

  const allModuleIds = configurableModules.map((m) => m.id);
  const allAssignablePermKeys = assignableCatalog.flatMap((m) => m.actions.map((a) => a.permissionKey));

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Settings size={24} color="var(--color-primary)" /> System Settings & ERP Configuration
          </h1>
          <p className="page-subtitle">
            Super Admin Control Center — Branding, Theme, Layout, Company Modules, Permission Ceilings, CRM Settings & Security Limits.
          </p>
        </div>
      </div>

      <ErrorBanner error={error} onDismiss={() => setError(null)} />

      {success && (
        <div
          style={{
            backgroundColor: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            fontSize: '0.875rem',
            marginBottom: '1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <CheckCircle2 size={16} /> {success}
          </span>
          <button
            type="button"
            onClick={() => setSuccess(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#166534' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          flexWrap: 'wrap',
          marginBottom: '1.5rem',
          borderBottom: '1px solid var(--border-light)',
          paddingBottom: '0.75rem',
        }}
      >
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              className={active ? 'btn btn-primary' : 'btn btn-secondary'}
              onClick={() => setActiveTab(t.id)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.84rem' }}
            >
              <Icon size={15} /> {t.label}
            </button>
          );
        })}
      </div>

      {/* SECTION A: BRANDING */}
      {activeTab === 'branding' && (
        <div className="card" style={{ padding: '1.5rem' }}>
          <h3 style={{ margin: '0 0 1rem', fontSize: '1.05rem', fontWeight: 700 }}>A. ERP Branding & Identity</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
            <div>
              <label className="form-label">ERP Short Name / Badge *</label>
              <input
                type="text"
                className="form-input"
                value={form.branding?.erpName || ''}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    branding: { ...prev.branding, erpName: e.target.value },
                  }))
                }
                placeholder="FIDS"
              />
            </div>

            <div>
              <label className="form-label">ERP Title / Subtitle</label>
              <input
                type="text"
                className="form-input"
                value={form.branding?.erpSubtitle || ''}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    branding: { ...prev.branding, erpSubtitle: e.target.value },
                  }))
                }
                placeholder="Accounting ERP"
              />
            </div>

            <div>
              <label className="form-label">ERP Logo URL or Upload (&lt; 250 KB)</label>
              <input
                type="text"
                className="form-input"
                value={form.branding?.logoUrl || ''}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    branding: { ...prev.branding, logoUrl: e.target.value },
                  }))
                }
                placeholder="https://... or upload an image file"
              />
              <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', marginTop: '0.6rem' }}>
                <label className="btn btn-secondary" style={{ fontSize: '0.78rem', cursor: 'pointer' }}>
                  <Upload size={14} /> Upload Logo
                  <input type="file" accept="image/*" hidden onChange={handleLogoFileChange} />
                </label>
                {form.branding?.logoUrl && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.78rem', color: '#dc2626' }}
                    onClick={() =>
                      setForm((prev) => ({ ...prev, branding: { ...prev.branding, logoUrl: '' } }))
                    }
                  >
                    Clear Logo
                  </button>
                )}
              </div>
            </div>

            <div>
              <label className="form-label">Sidebar Brand Preview</label>
              <div
                style={{
                  backgroundColor: form.theme?.sidebarColor || '#0f172a',
                  padding: '0.9rem 1.15rem',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                }}
              >
                {form.branding?.logoUrl ? (
                  <img
                    src={form.branding.logoUrl}
                    alt="Preview"
                    style={{ width: '36px', height: '36px', objectFit: 'contain', borderRadius: '6px' }}
                  />
                ) : (
                  <div className="brand-badge">{form.branding?.erpName || 'FIDS'}</div>
                )}
                <div>
                  <div className="brand-title">
                    {form.branding?.logoUrl
                      ? `${form.branding?.erpName || 'FIDS'} ${form.branding?.erpSubtitle || ''}`.trim()
                      : form.branding?.erpSubtitle || 'Accounting ERP'}
                  </div>
                  <div className="brand-subtitle">Enterprise Edition</div>
                </div>
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => handleSaveGlobal({ branding: form.branding })}
            >
              <Save size={15} /> {saving ? 'Saving...' : 'Save Branding'}
            </button>
          </div>
        </div>
      )}

      {/* SECTION B: THEME SETTINGS */}
      {activeTab === 'theme' && (
        <div className="card" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700 }}>B. Theme & Color System</h3>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ fontSize: '0.8rem' }}
              onClick={() => {
                const updated = { ...form, theme: { ...DEFAULT_THEME } };
                setForm(updated);
                applyPreviewSettings(updated);
              }}
            >
              <RotateCcw size={14} /> Reset Default Colors
            </button>
          </div>

          <div style={{ marginBottom: '1.25rem' }}>
            <label className="form-label">Color Scheme Mode</label>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              {[
                { id: 'light', label: 'Light Mode' },
                { id: 'dark', label: 'Dark Mode' },
                { id: 'system', label: 'Follow System OS' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className={form.theme?.mode === m.id ? 'btn btn-primary' : 'btn btn-secondary'}
                  onClick={() => {
                    const nextTheme = { ...form.theme, mode: m.id };
                    const nextForm = { ...form, theme: nextTheme };
                    setForm(nextForm);
                    applyPreviewSettings(nextForm);
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
            {[
              { key: 'primaryColor', label: 'Primary Accent Color' },
              { key: 'secondaryColor', label: 'Secondary Highlight Color' },
              { key: 'headerColor', label: 'Header Background Color' },
              { key: 'sidebarColor', label: 'Sidebar Background Color' },
              { key: 'backgroundColor', label: 'App Workspace Background' },
            ].map((field) => (
              <div key={field.key} style={{ padding: '0.85rem', border: '1px solid var(--border-light)', borderRadius: '8px' }}>
                <label className="form-label" style={{ fontSize: '0.8rem' }}>{field.label}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginTop: '0.35rem' }}>
                  <input
                    type="color"
                    value={form.theme?.[field.key] || '#2563eb'}
                    onChange={(e) => {
                      const nextForm = {
                        ...form,
                        theme: { ...form.theme, [field.key]: e.target.value },
                      };
                      setForm(nextForm);
                      applyPreviewSettings(nextForm);
                    }}
                    style={{ width: '40px', height: '34px', border: 'none', background: 'none', cursor: 'pointer' }}
                  />
                  <input
                    type="text"
                    className="form-input"
                    value={form.theme?.[field.key] || ''}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        theme: { ...prev.theme, [field.key]: e.target.value },
                      }))
                    }
                    style={{ fontFamily: 'monospace', fontSize: '0.82rem' }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => handleSaveGlobal({ theme: form.theme })}
            >
              <Save size={15} /> {saving ? 'Saving...' : 'Save & Publish Theme'}
            </button>
          </div>
        </div>
      )}

      {/* SECTION C: LAYOUT CONFIGURATION */}
      {activeTab === 'layout' && (
        <div className="card" style={{ padding: '1.5rem' }}>
          <h3 style={{ margin: '0 0 1rem', fontSize: '1.05rem', fontWeight: 700 }}>C. Workspace Layout Configuration</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.25rem' }}>
            <div>
              <label className="form-label">Sidebar Width Style</label>
              <select
                className="form-select"
                value={form.layout?.sidebarStyle || 'expanded'}
                onChange={(e) => {
                  const next = { ...form, layout: { ...form.layout, sidebarStyle: e.target.value } };
                  setForm(next);
                  applyPreviewSettings(next);
                }}
              >
                <option value="expanded">Expanded (Default 260px)</option>
                <option value="compact">Compact (224px)</option>
              </select>
            </div>

            <div>
              <label className="form-label">Content Density</label>
              <select
                className="form-select"
                value={form.layout?.density || 'comfortable'}
                onChange={(e) => {
                  const next = { ...form, layout: { ...form.layout, density: e.target.value } };
                  setForm(next);
                  applyPreviewSettings(next);
                }}
              >
                <option value="comfortable">Comfortable</option>
                <option value="compact">Compact</option>
              </select>
            </div>

            <div>
              <label className="form-label">Navigation Style</label>
              <select
                className="form-select"
                value={form.layout?.navigationMode || 'sidebar'}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, layout: { ...prev.layout, navigationMode: e.target.value } }))
                }
              >
                <option value="sidebar">Standard Left ERP Sidebar</option>
                <option value="topbar_sidebar">Sidebar + Context Header</option>
              </select>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', paddingTop: '1.5rem' }}>
              <input
                id="showModuleBadges"
                type="checkbox"
                checked={form.layout?.showModuleBadges !== false}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    layout: { ...prev.layout, showModuleBadges: e.target.checked },
                  }))
                }
              />
              <label htmlFor="showModuleBadges" style={{ fontWeight: 500, cursor: 'pointer' }}>
                Show "Soon" badges on planned enterprise modules
              </label>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => handleSaveGlobal({ layout: form.layout })}
            >
              <Save size={15} /> {saving ? 'Saving...' : 'Save Layout Configuration'}
            </button>
          </div>
        </div>
      )}

      {/* SECTION D: GLOBAL & COMPANY-WISE MODULE & PERMISSION CEILING CONFIG */}
      {activeTab === 'modules' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          {/* Global Module Visibility */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <h3 style={{ margin: '0 0 0.75rem', fontSize: '1.05rem', fontWeight: 700 }}>
              D1. Global ERP Module Visibility Defaults
            </h3>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem', fontWeight: 600, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={form.modules?.showComingSoonModules !== false}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    modules: { ...prev.modules, showComingSoonModules: e.target.checked },
                  }))
                }
              />
              <span>Show Upcoming / Coming Soon Modules across ERP navigation</span>
            </label>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: '0.75rem' }}>
              {configurableModules.map((mod) => {
                const isEnabled = form.modules?.enabledModules?.[mod.id] !== false;
                return (
                  <label
                    key={mod.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.65rem 0.85rem',
                      border: '1px solid var(--border-light)',
                      borderRadius: '8px',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{mod.name}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {mod.comingSoon ? 'Coming Soon' : 'Core Module'}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={isEnabled}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          modules: {
                            ...prev.modules,
                            enabledModules: {
                              ...(prev.modules?.enabledModules || {}),
                              [mod.id]: e.target.checked,
                            },
                          },
                        }))
                      }
                    />
                  </label>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving}
                onClick={() => handleSaveGlobal({ modules: form.modules })}
              >
                <Save size={15} /> {saving ? 'Saving...' : 'Save Global Module Defaults'}
              </button>
            </div>
          </div>

          {/* Per-Company Module & Ceiling Configuration */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Building2 size={18} color="var(--color-primary)" /> D2. Company-Wise Module Access & Permission Ceilings
                </h3>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Assign which ERP modules and maximum permissions a Company Admin can delegate within that company.
                </p>
              </div>

              <select
                className="form-select"
                style={{ minWidth: '250px' }}
                value={selectedPolicyCompanyId}
                onChange={(e) => handleSelectPolicyCompany(e.target.value)}
                aria-label="Select Company for Module Configuration"
              >
                {companies.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} ({c.status})
                  </option>
                ))}
              </select>
            </div>

            {selectedPolicyCompanyId && (
              <>
                <div style={{ marginBottom: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <strong style={{ fontSize: '0.88rem' }}>Enabled Modules for Selected Company</strong>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
                      onClick={() =>
                        setCompanyEnabledModules(
                          companyEnabledModules === null ? [...allModuleIds] : null
                        )
                      }
                    >
                      {companyEnabledModules === null
                        ? 'Switch to Custom Module List'
                        : 'Reset to Default (All Standard Modules)'}
                    </button>
                  </div>

                  {companyEnabledModules === null ? (
                    <div style={{ padding: '0.75rem', backgroundColor: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '0.82rem' }}>
                      Default Mode: All globally active modules are enabled for this company. Click "Switch to Custom Module List" to customize.
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.55rem' }}>
                      {configurableModules.map((mod) => {
                        const checked = companyEnabledModules.includes(mod.id);
                        return (
                          <label
                            key={mod.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              padding: '0.5rem 0.7rem',
                              border: '1px solid var(--border-light)',
                              borderRadius: '6px',
                              fontSize: '0.82rem',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setCompanyEnabledModules((prev) => Array.from(new Set([...(prev || []), mod.id])));
                                } else {
                                  setCompanyEnabledModules((prev) => (prev || []).filter((id) => id !== mod.id));
                                }
                              }}
                            />
                            <span>{mod.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                    <strong style={{ fontSize: '0.88rem' }}>Company Permission Ceiling (Maximum Grantable Actions)</strong>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ fontSize: '0.75rem', padding: '0.25rem 0.6rem' }}
                      onClick={() =>
                        setCompanyCeilings(
                          companyCeilings === null ? [...allAssignablePermKeys] : null
                        )
                      }
                    >
                      {companyCeilings === null
                        ? 'Define Explicit Ceiling'
                        : 'Reset to Standard Ceiling'}
                    </button>
                  </div>

                  {companyCeilings === null ? (
                    <div style={{ padding: '0.75rem', backgroundColor: 'var(--bg-subtle)', borderRadius: '6px', fontSize: '0.82rem' }}>
                      Standard Ceiling Active: Company Admin can assign any permission from enabled modules (excluding Super Admin powers).
                    </div>
                  ) : (
                    <div style={{ maxHeight: '280px', overflowY: 'auto', border: '1px solid var(--border-light)', borderRadius: '8px', padding: '0.75rem' }}>
                      {assignableCatalog.map((mod) => (
                        <div key={mod.id} style={{ marginBottom: '0.75rem', paddingBottom: '0.55rem', borderBottom: '1px solid var(--border-light)' }}>
                          <div style={{ fontWeight: 600, fontSize: '0.82rem', marginBottom: '0.35rem' }}>{mod.name}</div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                            {mod.actions.map((act) => {
                              const checked = companyCeilings.includes(act.permissionKey);
                              return (
                                <label
                                  key={act.permissionKey}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '0.3rem',
                                    fontSize: '0.76rem',
                                    padding: '0.2rem 0.45rem',
                                    borderRadius: '4px',
                                    backgroundColor: 'var(--bg-subtle)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={(e) => {
                                      if (e.target.checked) {
                                        setCompanyCeilings((prev) => Array.from(new Set([...(prev || []), act.permissionKey])));
                                      } else {
                                        setCompanyCeilings((prev) => (prev || []).filter((p) => p !== act.permissionKey));
                                      }
                                    }}
                                  />
                                  <span>{act.key}</span>
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={savingCompany}
                    onClick={handleSaveCompanyPolicy}
                  >
                    <Save size={15} /> {savingCompany ? 'Saving Company Policy...' : 'Save Company Policy'}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* SECTION E: CRM CONFIGURATION (SETTINGS ONLY) */}
      {activeTab === 'crm' && (
        <div className="card" style={{ padding: '1.5rem' }}>
          <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.05rem', fontWeight: 700 }}>
            E. CRM Configuration (Settings Only)
          </h3>
          <div
            style={{
              padding: '0.7rem 0.9rem',
              backgroundColor: '#fffbeb',
              border: '1px solid #fde68a',
              borderRadius: '6px',
              fontSize: '0.8rem',
              color: '#92400e',
              marginBottom: '1.25rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <AlertTriangle size={15} />
            <span>
              Super Admin configuration surface only — operational CRM leads/deals workflows are marked as upcoming.
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
            <div>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, cursor: 'pointer', marginBottom: '0.75rem' }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.crmConfig?.enabled)}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      crmConfig: { ...prev.crmConfig, enabled: e.target.checked },
                    }))
                  }
                />
                <span>Enable CRM Feature & Pipeline Config Globally</span>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 500, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={Boolean(form.crmConfig?.autoAssignLeads)}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      crmConfig: { ...prev.crmConfig, autoAssignLeads: e.target.checked },
                    }))
                  }
                />
                <span>Default Auto-Assign Inbound Leads Preference</span>
              </label>
            </div>

            <div>
              <label className="form-label">Default Pipeline Name</label>
              <input
                type="text"
                className="form-input"
                value={form.crmConfig?.defaultPipelineName || ''}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    crmConfig: { ...prev.crmConfig, defaultPipelineName: e.target.value },
                  }))
                }
              />
            </div>

            <div style={{ gridColumn: '1 / -1' }}>
              <label className="form-label">Default Lead Stages (comma-separated)</label>
              <input
                type="text"
                className="form-input"
                value={(form.crmConfig?.defaultLeadStages || []).join(', ')}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    crmConfig: {
                      ...prev.crmConfig,
                      defaultLeadStages: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                    },
                  }))
                }
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => handleSaveGlobal({ crmConfig: form.crmConfig })}
            >
              <Save size={15} /> {saving ? 'Saving...' : 'Save CRM Configuration'}
            </button>
          </div>
        </div>
      )}

      {/* SECTION F: GLOBAL SYSTEM & SECURITY CONFIGURATION */}
      {activeTab === 'security' && (
        <div className="card" style={{ padding: '1.5rem' }}>
          <h3 style={{ margin: '0 0 1rem', fontSize: '1.05rem', fontWeight: 700 }}>
            F. Security Policies & Company Admin Capability Limits
          </h3>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', marginBottom: '1.25rem' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', fontWeight: 500 }}>
              <input
                type="checkbox"
                checked={form.security?.allowCompanyAdminCreateUsers !== false}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    security: { ...prev.security, allowCompanyAdminCreateUsers: e.target.checked },
                  }))
                }
              />
              <span>Allow Company Admins to create new user accounts within their assigned company</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', fontWeight: 500 }}>
              <input
                type="checkbox"
                checked={form.security?.allowCompanyAdminCreateRoles !== false}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    security: { ...prev.security, allowCompanyAdminCreateRoles: e.target.checked },
                  }))
                }
              />
              <span>Allow Company Admins to create custom roles within their assigned company</span>
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer', fontWeight: 500 }}>
              <input
                type="checkbox"
                checked={form.security?.allowCompanyAdminCloneRoles !== false}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    security: { ...prev.security, allowCompanyAdminCloneRoles: e.target.checked },
                  }))
                }
              />
              <span>Allow Company Admins to clone/duplicate existing roles</span>
            </label>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem' }}>
            <div>
              <label className="form-label">Max Custom Roles per Company</label>
              <input
                type="number"
                min={1}
                max={500}
                className="form-input"
                value={form.security?.maxCustomRolesPerCompany || 50}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    security: { ...prev.security, maxCustomRolesPerCompany: Number(e.target.value) },
                  }))
                }
              />
            </div>

            <div>
              <label className="form-label">Max Users per Company</label>
              <input
                type="number"
                min={1}
                max={10000}
                className="form-input"
                value={form.security?.maxUsersPerCompany || 500}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    security: { ...prev.security, maxUsersPerCompany: Number(e.target.value) },
                  }))
                }
              />
            </div>

            <div>
              <label className="form-label">Minimum Password Length</label>
              <input
                type="number"
                min={6}
                max={64}
                className="form-input"
                value={form.security?.enforcePasswordMinLength || 8}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    security: { ...prev.security, enforcePasswordMinLength: Number(e.target.value) },
                  }))
                }
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => handleSaveGlobal({ security: form.security })}
            >
              <Save size={15} /> {saving ? 'Saving...' : 'Save Security Policies'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
