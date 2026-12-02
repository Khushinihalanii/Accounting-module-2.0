import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../components/common/Modal.jsx';
import {
  ShieldCheck,
  Check,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Edit2,
  Building2,
  Search,
  Layers,
  Clock,
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { ROLE_TEMPLATES, getTemplatePermissions, detectTemplateKey } from '../data/roleTemplates.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';

const ACTION_COLUMNS = [
  { key: 'view', label: 'View', width: '78px' },
  { key: 'create', label: 'Create', width: '78px' },
  { key: 'edit', label: 'Edit', width: '78px' },
  { key: 'delete', label: 'Delete', width: '78px' },
  { key: 'approve', label: 'Approve / Reject', width: '108px' },
  { key: 'export_import_print', label: 'Import / Export / Print', width: '132px' },
];

const MODE_LABELS = {
  no_access: { label: 'No Access', bg: '#f1f5f9', color: '#64748b', border: '#cbd5e1' },
  read_only: { label: 'Read Only', bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' },
  custom: { label: 'Custom Access', bg: '#fef3c7', color: '#b45309', border: '#fde68a' },
  full: { label: 'Full Access', bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' },
};

export default function RoleFormModal({ isOpen, onClose, role, duplicateFrom, onSuccess }) {
  const { isSuperAdmin } = useAuth();
  const { companies, selectedCompany } = useCompany();

  const isEditing = !!role;
  const isDuplicating = !!duplicateFrom;

  const [currentStep, setCurrentStep] = useState(1);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');
  const [targetCompanyId, setTargetCompanyId] = useState('');

  // Concrete selected permission keys (kept synchronized with high-level module action selections)
  const [selectedPermissions, setSelectedPermissions] = useState(new Set());
  // Tracks modules where user explicitly selected 'custom' access mode in dropdown
  const [explicitCustomModules, setExplicitCustomModules] = useState(new Set());

  // High-level 11 ERP module groups from backend
  const [highLevelModules, setHighLevelModules] = useState([]);
  const [allEligiblePerms, setAllEligiblePerms] = useState(new Set());
  const [companyPolicy, setCompanyPolicy] = useState(null);
  const [loadingRegistry, setLoadingRegistry] = useState(false);

  const [search, setSearch] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState({});

  useEffect(() => {
    if (isOpen) {
      const initialComp =
        role?.company?._id ||
        role?.company ||
        duplicateFrom?.company?._id ||
        duplicateFrom?.company ||
        selectedCompany?._id ||
        '';
      setTargetCompanyId(initialComp ? String(initialComp) : '');
    }
  }, [isOpen, role, duplicateFrom, selectedCompany?._id]);

  useEffect(() => {
    if (isOpen) {
      setLoadingRegistry(true);
      rolesApi
        .getPermissionsRegistry(targetCompanyId || undefined)
        .then((res) => {
          const mods = res.highLevelModules || [];
          setHighLevelModules(mods);
          const eligible = new Set(res.allPermissions || []);
          setAllEligiblePerms(eligible);
          setCompanyPolicy(res.companyPolicy || null);
          if (!isSuperAdmin && eligible.size > 0) {
            setSelectedPermissions((prev) => new Set(Array.from(prev).filter((p) => eligible.has(p))));
          }
        })
        .catch(() => setHighLevelModules([]))
        .finally(() => setLoadingRegistry(false));
    }
  }, [isOpen, targetCompanyId, isSuperAdmin]);

  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setError('');
      setValidationErrors({});
      setSearch('');
      setExplicitCustomModules(new Set());

      if (role) {
        setName(role.name || '');
        setDescription(role.description || '');
        setStatus(role.status || 'active');
        setSelectedPermissions(new Set(role.permissions || []));
      } else if (duplicateFrom) {
        setName(`${duplicateFrom.name} (Copy)`);
        setDescription(duplicateFrom.description || '');
        setStatus('active');
        setSelectedPermissions(new Set(duplicateFrom.permissions || []));
      } else {
        setName('');
        setDescription('');
        setStatus('active');
        const viewerPerms = getTemplatePermissions('viewer');
        setSelectedPermissions(new Set(viewerPerms));
      }
    }
  }, [isOpen, role, duplicateFrom]);

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return highLevelModules;
    return highLevelModules.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q)
    );
  }, [highLevelModules, search]);

  // Check if an action bucket cell is enabled for a given high-level module
  const isBucketChecked = (mod, bucketKey) => {
    const bucketPerms = mod.actionBuckets?.[bucketKey] || [];
    if (bucketPerms.length === 0) return false;
    return bucketPerms.some((p) => selectedPermissions.has(p));
  };

  // Compute Access Mode for a module row
  const getModuleAccessMode = (mod) => {
    const allPerms = mod.allPermissions || [];
    if (allPerms.length === 0) return 'no_access';

    const selectedInMod = allPerms.filter((p) => selectedPermissions.has(p));
    if (selectedInMod.length === 0) {
      return explicitCustomModules.has(mod.id) ? 'custom' : 'no_access';
    }

    const availableBuckets = ACTION_COLUMNS.filter(
      (col) => (mod.actionBuckets?.[col.key] || []).length > 0
    );
    const allBucketsSelected =
      availableBuckets.length > 0 &&
      availableBuckets.every((col) => isBucketChecked(mod, col.key));

    if (allBucketsSelected && selectedInMod.length === allPerms.length) {
      return explicitCustomModules.has(mod.id) ? 'custom' : 'full';
    }

    const viewPerms = mod.actionBuckets?.view || [];
    const nonViewPerms = allPerms.filter((p) => !viewPerms.includes(p));
    const hasAnyNonView = nonViewPerms.some((p) => selectedPermissions.has(p));
    const allViewSelected = viewPerms.length > 0 && viewPerms.every((p) => selectedPermissions.has(p));

    if (allViewSelected && !hasAnyNonView) {
      return explicitCustomModules.has(mod.id) ? 'custom' : 'read_only';
    }

    return 'custom';
  };

  const handleSetModuleAccessMode = (mod, mode) => {
    const allPerms = mod.allPermissions || [];
    const viewPerms = mod.actionBuckets?.view || [];

    if (mode === 'custom') {
      setExplicitCustomModules((prev) => {
        const next = new Set(prev);
        next.add(mod.id);
        return next;
      });
      return;
    }

    setExplicitCustomModules((prev) => {
      const next = new Set(prev);
      next.delete(mod.id);
      return next;
    });

    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      allPerms.forEach((p) => next.delete(p));
      if (mode === 'full') {
        allPerms.forEach((p) => next.add(p));
      } else if (mode === 'read_only') {
        (viewPerms.length > 0 ? viewPerms : allPerms.slice(0, 1)).forEach((p) => next.add(p));
      }
      return next;
    });
  };

  const handleToggleBucket = (mod, bucketKey) => {
    const bucketPerms = mod.actionBuckets?.[bucketKey] || [];
    if (bucketPerms.length === 0) return;

    const currentlyChecked = isBucketChecked(mod, bucketKey);

    setExplicitCustomModules((prev) => {
      const next = new Set(prev);
      next.add(mod.id);
      return next;
    });

    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (currentlyChecked) {
        bucketPerms.forEach((p) => next.delete(p));
      } else {
        bucketPerms.forEach((p) => next.add(p));
      }
      return next;
    });
  };

  const handleToggleModuleAll = (mod) => {
    const allPerms = mod.allPermissions || [];
    const isFull = allPerms.length > 0 && allPerms.every((p) => selectedPermissions.has(p));
    handleSetModuleAccessMode(mod, isFull ? 'no_access' : 'full');
  };

  const handleApplyTemplate = (templateKey) => {
    const templatePerms = getTemplatePermissions(templateKey);
    const filtered =
      !isSuperAdmin && allEligiblePerms.size > 0
        ? templatePerms.filter((p) => allEligiblePerms.has(p))
        : templatePerms;
    setExplicitCustomModules(new Set());
    setSelectedPermissions(new Set(filtered));
  };

  const handleSelectAllPermitted = () => {
    const all = new Set();
    highLevelModules.forEach((m) => {
      (m.allPermissions || []).forEach((p) => all.add(p));
    });
    setExplicitCustomModules(new Set());
    setSelectedPermissions(all);
  };

  const handleClearAll = () => {
    setExplicitCustomModules(new Set());
    setSelectedPermissions(new Set());
  };

  const handleProceedToReview = () => {
    const errors = {};
    if (!name.trim()) {
      errors.name = 'Role name is required.';
    } else if (name.trim().length > 100) {
      errors.name = 'Role name cannot exceed 100 characters.';
    }

    if (selectedPermissions.size === 0) {
      errors.permissions = 'Please assign access to at least one ERP module before saving.';
    }

    setValidationErrors(errors);
    if (Object.keys(errors).length === 0) {
      setCurrentStep(2);
    }
  };

  const handleSubmit = async () => {
    setError('');
    setSaving(true);
    try {
      const permsArray = Array.from(selectedPermissions);

      if (isEditing) {
        await rolesApi.update(role._id, {
          name: name.trim(),
          description: description.trim(),
          status,
          permissions: permsArray,
        });
      } else {
        await rolesApi.create({
          name: name.trim(),
          description: description.trim(),
          status,
          permissions: permsArray,
          company: targetCompanyId || (!isSuperAdmin ? selectedCompany?._id : null) || null,
        });
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save role.');
    } finally {
      setSaving(false);
    }
  };

  const currentTemplateKey = useMemo(
    () => detectTemplateKey(Array.from(selectedPermissions)),
    [selectedPermissions]
  );

  // Module summary for counter pill & Step 2 Review
  const moduleSummary = useMemo(() => {
    return highLevelModules.map((mod) => {
      const mode = getModuleAccessMode(mod);
      const grantedActions = ACTION_COLUMNS.filter((col) => isBucketChecked(mod, col.key));
      const enabledPermCount = (mod.allPermissions || []).filter((p) =>
        selectedPermissions.has(p)
      ).length;
      return {
        ...mod,
        mode,
        grantedActions,
        enabledPermCount,
      };
    });
  }, [highLevelModules, selectedPermissions, explicitCustomModules]);

  const activeModulesSummary = useMemo(
    () => moduleSummary.filter((m) => m.mode !== 'no_access' && m.enabledPermCount > 0),
    [moduleSummary]
  );

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEditing
          ? `Edit Role — ${role.name}`
          : isDuplicating
          ? `Duplicate Role — ${duplicateFrom.name}`
          : 'Create New Role'
      }
      maxWidth="1040px"
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '84vh',
          overflow: 'hidden',
        }}
      >
        {/* Sticky Scrollable Body */}
        <div
          className="modal-body"
          style={{
            padding: '1.25rem 1.5rem',
            overflowY: 'auto',
            flex: 1,
          }}
        >
          {/* Stepper Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: '1px solid var(--border-light, #e2e8f0)',
              paddingBottom: '0.9rem',
              marginBottom: '1.2rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '2rem' }}>
              <div
                style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}
                onClick={() => setCurrentStep(1)}
              >
                <div
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    backgroundColor: currentStep === 1 ? 'var(--color-primary, #2563eb)' : '#16a34a',
                    color: '#ffffff',
                  }}
                >
                  {currentStep > 1 ? <Check size={14} /> : '1'}
                </div>
                <span
                  style={{
                    fontSize: '0.9rem',
                    fontWeight: currentStep === 1 ? 600 : 500,
                    color: currentStep === 1 ? 'var(--text-main, #0f172a)' : 'var(--text-muted, #64748b)',
                  }}
                >
                  Role Details & Module Permissions
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <div
                  style={{
                    width: '26px',
                    height: '26px',
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    backgroundColor: currentStep === 2 ? 'var(--color-primary, #2563eb)' : '#e2e8f0',
                    color: currentStep === 2 ? '#ffffff' : '#64748b',
                  }}
                >
                  2
                </div>
                <span
                  style={{
                    fontSize: '0.9rem',
                    fontWeight: currentStep === 2 ? 600 : 500,
                    color: currentStep === 2 ? 'var(--text-main, #0f172a)' : 'var(--text-muted, #64748b)',
                  }}
                >
                  Review & Save
                </span>
              </div>
            </div>

            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted, #64748b)', fontWeight: 600 }}>
              Step {currentStep} of 2
            </div>
          </div>

          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '6px',
                color: '#b91c1c',
                fontSize: '0.85rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: Role Info & Clean 11-Module ERP Permission Matrix */}
          {currentStep === 1 && (
            <div>
              {/* Basic Info Card */}
              <div
                style={{
                  backgroundColor: 'var(--bg-card, #ffffff)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '8px',
                  padding: '1.15rem 1.25rem',
                  marginBottom: '1.15rem',
                }}
              >
                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '1rem' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Role Name <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      className={`form-input ${validationErrors.name ? 'is-invalid' : ''}`}
                      placeholder="e.g. Finance Manager, Billing Clerk, Inventory Supervisor"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (validationErrors.name) setValidationErrors((prev) => ({ ...prev, name: null }));
                      }}
                      disabled={role?.isSystem}
                    />
                    {validationErrors.name && (
                      <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                        {validationErrors.name}
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Role Status
                    </label>
                    <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.25rem' }}>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setStatus('active')}
                        style={{
                          flex: 1,
                          padding: '0.45rem',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          backgroundColor: status === 'active' ? '#dcfce7' : 'var(--bg-subtle, #f8fafc)',
                          color: status === 'active' ? '#16a34a' : '#64748b',
                          border: `1px solid ${status === 'active' ? '#86efac' : '#cbd5e1'}`,
                        }}
                      >
                        Active
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => setStatus('inactive')}
                        disabled={role?.isSystem}
                        style={{
                          flex: 1,
                          padding: '0.45rem',
                          fontSize: '0.8rem',
                          fontWeight: 600,
                          backgroundColor: status === 'inactive' ? '#fee2e2' : 'var(--bg-subtle, #f8fafc)',
                          color: status === 'inactive' ? '#dc2626' : '#64748b',
                          border: `1px solid ${status === 'inactive' ? '#fca5a5' : '#cbd5e1'}`,
                        }}
                      >
                        Inactive
                      </button>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: '0.9rem', display: 'grid', gridTemplateColumns: '1fr 1.5fr', gap: '1rem' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Building2 size={14} color="#2563eb" /> Company Ownership Scope
                    </label>
                    {isSuperAdmin && !isEditing ? (
                      <select
                        className="form-select"
                        value={targetCompanyId}
                        onChange={(e) => setTargetCompanyId(e.target.value)}
                      >
                        <option value="">Global Template (All Companies)</option>
                        {companies.map((c) => (
                          <option key={c._id} value={c._id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div
                        className="form-input"
                        style={{
                          backgroundColor: 'var(--bg-subtle, #f8fafc)',
                          color: 'var(--text-main, #334155)',
                          fontWeight: 600,
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                        }}
                      >
                        <Building2 size={14} color="#2563eb" />
                        <span>
                          {role?.company?.name ||
                            companies.find((c) => c._id === targetCompanyId)?.name ||
                            selectedCompany?.name ||
                            'Global Scope'}
                        </span>
                      </div>
                    )}
                    {companyPolicy && Array.isArray(companyPolicy.permissionCeilings) && !isSuperAdmin && (
                      <span style={{ fontSize: '0.72rem', color: '#2563eb', marginTop: '0.25rem', display: 'block' }}>
                        Company ceiling active: showing only permissions permitted for {companyPolicy.companyName}.
                      </span>
                    )}
                  </div>

                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Description (Optional)
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Brief description of this role's operational scope"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Quick Templates & Global Selection Toolbar */}
              <div
                style={{
                  backgroundColor: 'var(--bg-subtle, #f8fafc)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '8px',
                  padding: '0.8rem 1rem',
                  marginBottom: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-muted, #475569)' }}>
                    Presets:
                  </span>
                  {ROLE_TEMPLATES.map((tmpl) => (
                    <button
                      key={tmpl.key}
                      type="button"
                      className="btn"
                      onClick={() => handleApplyTemplate(tmpl.key)}
                      style={{
                        padding: '0.24rem 0.6rem',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                        borderRadius: '4px',
                        backgroundColor: currentTemplateKey === tmpl.key ? tmpl.badgeBg : 'var(--bg-card, #ffffff)',
                        color: tmpl.badgeColor,
                        border: `1px solid ${currentTemplateKey === tmpl.key ? tmpl.badgeColor : '#cbd5e1'}`,
                      }}
                    >
                      {tmpl.name}
                    </button>
                  ))}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ position: 'relative', width: '200px' }}>
                    <Search
                      size={13}
                      color="#94a3b8"
                      style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
                    />
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Search ERP modules..."
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      style={{ paddingLeft: '2rem', paddingTop: '0.3rem', paddingBottom: '0.3rem', fontSize: '0.78rem' }}
                    />
                  </div>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleSelectAllPermitted}
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem' }}
                  >
                    Select All Permitted
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleClearAll}
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem' }}
                  >
                    Clear All
                  </button>

                  <span
                    style={{
                      fontSize: '0.76rem',
                      fontWeight: 600,
                      color: activeModulesSummary.length > 0 ? '#16a34a' : '#dc2626',
                      backgroundColor: activeModulesSummary.length > 0 ? '#f0fdf4' : '#fef2f2',
                      padding: '0.26rem 0.65rem',
                      borderRadius: '9999px',
                      border: `1px solid ${activeModulesSummary.length > 0 ? '#bbf7d0' : '#fecaca'}`,
                    }}
                  >
                    {activeModulesSummary.length} / {highLevelModules.length} modules enabled
                  </span>
                </div>
              </div>

              {validationErrors.permissions && (
                <div style={{ color: '#dc2626', fontSize: '0.8rem', marginBottom: '0.6rem', fontWeight: 500 }}>
                  {validationErrors.permissions}
                </div>
              )}

              {/* Clean High-Level ERP Module Matrix */}
              <div
                style={{
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '8px',
                  overflowX: 'auto',
                  backgroundColor: 'var(--bg-card, #ffffff)',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                  <thead>
                    <tr style={{ backgroundColor: 'var(--bg-subtle, #f8fafc)', borderBottom: '1px solid var(--border-light, #e2e8f0)' }}>
                      <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 600, minWidth: '240px' }}>
                        ERP Module
                      </th>
                      <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', fontWeight: 600, width: '138px' }}>
                        Access Mode
                      </th>
                      {ACTION_COLUMNS.map((col) => (
                        <th
                          key={col.key}
                          style={{
                            padding: '0.75rem 0.4rem',
                            textAlign: 'center',
                            fontWeight: 600,
                            width: col.width,
                            fontSize: '0.78rem',
                          }}
                        >
                          {col.label}
                        </th>
                      ))}
                      <th style={{ padding: '0.75rem 0.6rem', textAlign: 'center', fontWeight: 600, width: '74px' }}>
                        Select All
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {loadingRegistry ? (
                      <tr>
                        <td colSpan={ACTION_COLUMNS.length + 3} style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                          Loading authorized ERP modules...
                        </td>
                      </tr>
                    ) : filteredModules.length === 0 ? (
                      <tr>
                        <td colSpan={ACTION_COLUMNS.length + 3} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                          No permitted ERP modules matched your search.
                        </td>
                      </tr>
                    ) : (
                      filteredModules.map((mod, idx) => {
                        const mode = getModuleAccessMode(mod);
                        const allPerms = mod.allPermissions || [];
                        const allChecked =
                          allPerms.length > 0 && allPerms.every((p) => selectedPermissions.has(p));

                        return (
                          <tr
                            key={mod.id}
                            style={{
                              borderBottom:
                                idx === filteredModules.length - 1
                                  ? 'none'
                                  : '1px solid var(--border-light, #f1f5f9)',
                              backgroundColor:
                                mode !== 'no_access'
                                  ? 'rgba(37, 99, 235, 0.025)'
                                  : 'transparent',
                            }}
                          >
                            <td style={{ padding: '0.75rem 1rem' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.15rem', flexWrap: 'wrap' }}>
                                <span style={{ fontWeight: 600, color: 'var(--text-main, #0f172a)' }}>
                                  {mod.name}
                                </span>
                                {mod.comingSoon && (
                                  <span
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.2rem',
                                      fontSize: '0.65rem',
                                      fontWeight: 600,
                                      padding: '0.1rem 0.4rem',
                                      borderRadius: '9999px',
                                      backgroundColor: '#f1f5f9',
                                      color: '#64748b',
                                    }}
                                  >
                                    <Clock size={10} /> Upcoming
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '0.74rem', color: 'var(--text-muted, #64748b)', lineHeight: 1.35 }}>
                                {mod.description}
                              </div>
                            </td>

                            <td style={{ padding: '0.5rem 0.6rem', textAlign: 'center' }}>
                              <select
                                aria-label={`${mod.name} Access Mode`}
                                className="form-select"
                                value={mode}
                                onChange={(e) => handleSetModuleAccessMode(mod, e.target.value)}
                                style={{
                                  fontSize: '0.75rem',
                                  padding: '0.28rem 0.45rem',
                                  minWidth: '124px',
                                  fontWeight: 600,
                                }}
                              >
                                <option value="no_access">No Access</option>
                                <option value="read_only">Read Only</option>
                                <option value="custom">Custom Access</option>
                                <option value="full">Full Access</option>
                              </select>
                            </td>

                            {ACTION_COLUMNS.map((col) => {
                              const bucketPerms = mod.actionBuckets?.[col.key] || [];
                              if (bucketPerms.length === 0) {
                                return (
                                  <td key={col.key} style={{ padding: '0.5rem', textAlign: 'center', color: '#cbd5e1' }}>
                                    —
                                  </td>
                                );
                              }
                              const checked = isBucketChecked(mod, col.key);
                              return (
                                <td key={col.key} style={{ padding: '0.5rem', textAlign: 'center' }}>
                                  <input
                                    type="checkbox"
                                    aria-label={`${mod.name} ${col.label}`}
                                    checked={checked}
                                    onChange={() => handleToggleBucket(mod, col.key)}
                                    style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                                  />
                                </td>
                              );
                            })}

                            <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                              <input
                                type="checkbox"
                                aria-label={`Select all ${mod.name}`}
                                checked={allChecked}
                                onChange={() => handleToggleModuleAll(mod)}
                                title={`Toggle all permitted actions for ${mod.name}`}
                                style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 2: Review & Save */}
          {currentStep === 2 && (
            <div>
              <div
                style={{
                  backgroundColor: 'var(--bg-card, #ffffff)',
                  border: '1px solid var(--border-light, #e2e8f0)',
                  borderRadius: '8px',
                  padding: '1.25rem',
                  marginBottom: '1.25rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                      <ShieldCheck size={20} color="#2563eb" />
                      <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: 'var(--text-main, #0f172a)' }}>
                        {name}
                      </h3>
                      <span
                        style={{
                          padding: '0.15rem 0.5rem',
                          borderRadius: '4px',
                          fontSize: '0.725rem',
                          fontWeight: 600,
                          backgroundColor: status === 'active' ? '#dcfce7' : '#fee2e2',
                          color: status === 'active' ? '#16a34a' : '#b91c1c',
                        }}
                      >
                        {status === 'active' ? 'Active' : 'Inactive'}
                      </span>
                    </div>
                    <p style={{ margin: 0, color: 'var(--text-muted, #64748b)', fontSize: '0.85rem' }}>
                      {description || 'No description provided.'}
                    </p>
                  </div>

                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setCurrentStep(1)}
                    style={{ fontSize: '0.78rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <Edit2 size={13} /> Edit Permissions
                  </button>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: '1rem',
                    marginTop: '1.1rem',
                    paddingTop: '1rem',
                    borderTop: '1px solid var(--border-light, #f1f5f9)',
                  }}
                >
                  <div style={{ backgroundColor: 'var(--bg-subtle, #f8fafc)', padding: '0.75rem 1rem', borderRadius: '6px' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, #64748b)' }}>Accessible ERP Modules</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#16a34a' }}>
                      {activeModulesSummary.length} / {highLevelModules.length}
                    </div>
                  </div>

                  <div style={{ backgroundColor: 'var(--bg-subtle, #f8fafc)', padding: '0.75rem 1rem', borderRadius: '6px' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, #64748b)' }}>Permission Grants</div>
                    <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#2563eb' }}>
                      {selectedPermissions.size}
                    </div>
                  </div>

                  <div style={{ backgroundColor: 'var(--bg-subtle, #f8fafc)', padding: '0.75rem 1rem', borderRadius: '6px' }}>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted, #64748b)' }}>Company Scope</div>
                    <div style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--text-main, #0f172a)', marginTop: '0.2rem' }}>
                      {role?.company?.name ||
                        companies.find((c) => c._id === targetCompanyId)?.name ||
                        selectedCompany?.name ||
                        'Global Template'}
                    </div>
                  </div>
                </div>
              </div>

              <h4 style={{ margin: '0 0 0.75rem 0', fontSize: '0.925rem', fontWeight: 600, color: 'var(--text-main, #0f172a)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Layers size={16} color="#2563eb" /> Selected ERP Modules & Access Levels ({activeModulesSummary.length})
              </h4>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                {activeModulesSummary.map((mod) => {
                  const badge = MODE_LABELS[mod.mode] || MODE_LABELS.custom;
                  return (
                    <div
                      key={mod.id}
                      style={{
                        backgroundColor: 'var(--bg-card, #ffffff)',
                        border: '1px solid var(--border-light, #e2e8f0)',
                        borderRadius: '6px',
                        padding: '0.85rem 1rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '1rem',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-main, #0f172a)', fontSize: '0.88rem' }}>
                          {mod.name}
                        </span>
                        <span
                          style={{
                            padding: '0.15rem 0.5rem',
                            borderRadius: '9999px',
                            fontSize: '0.72rem',
                            fontWeight: 700,
                            backgroundColor: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                        {mod.grantedActions.map((act) => (
                          <span
                            key={act.key}
                            style={{
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              border: '1px solid #bfdbfe',
                              padding: '0.15rem 0.5rem',
                              borderRadius: '4px',
                              fontSize: '0.725rem',
                              fontWeight: 500,
                            }}
                          >
                            {act.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Modal Footer */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            backgroundColor: 'var(--bg-subtle, #f8fafc)',
            borderTop: '1px solid var(--border-light, #e2e8f0)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexShrink: 0,
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            {currentStep === 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleProceedToReview}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
              >
                <span>Review Role</span>
                <ArrowRight size={15} />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setCurrentStep(1)}
                  disabled={saving}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                >
                  <ArrowLeft size={15} />
                  <span>Back to Matrix</span>
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSubmit}
                  disabled={saving}
                  style={{ minWidth: '125px' }}
                >
                  {saving ? 'Saving...' : isEditing ? 'Update Role' : 'Create Role'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
