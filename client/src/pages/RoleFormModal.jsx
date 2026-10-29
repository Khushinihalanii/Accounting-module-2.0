import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../components/common/Modal.jsx';
import Badge from '../components/common/Badge.jsx';
import {
  ShieldCheck,
  Shield,
  Key,
  Check,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  X,
  Info,
  Edit2,
  Building2,
  CheckCircle,
  Search,
  CheckSquare,
  Square,
  Sliders,
  Filter,
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { ROLE_TEMPLATES, getTemplatePermissions, detectTemplateKey } from '../data/roleTemplates.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';

// Standard action columns for the permission matrix
const ACTION_COLUMNS = [
  { key: 'view', label: 'View', width: '80px' },
  { key: 'create', label: 'Create', width: '80px' },
  { key: 'edit', label: 'Edit', width: '80px' },
  { key: 'delete', label: 'Delete', width: '80px' },
  { key: 'approve', label: 'Approve', width: '85px' },
  { key: 'export_print', label: 'Export / Print', width: '105px' },
];

export default function RoleFormModal({ isOpen, onClose, role, duplicateFrom, onSuccess }) {
  const { isSuperAdmin } = useAuth();
  const { selectedCompany } = useCompany();

  const isEditing = !!role;
  const isDuplicating = !!duplicateFrom;

  // Stepper state: 1 = Role Details & Dynamic Permission Matrix, 2 = Review & Save
  const [currentStep, setCurrentStep] = useState(1);

  // Form Fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active'); // 'active' | 'inactive'

  // Selected Permissions (Set of permission keys, e.g. "ledgers.read", "vouchers.create")
  const [selectedPermissions, setSelectedPermissions] = useState(new Set());

  // Dynamic modules registry from backend
  const [modulesRegistry, setModulesRegistry] = useState([]);
  const [loadingRegistry, setLoadingRegistry] = useState(false);

  // Filter & Search controls
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');

  // Submission & Validation
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState({});

  // Fetch modules registry on open
  useEffect(() => {
    if (isOpen) {
      setLoadingRegistry(true);
      rolesApi
        .getPermissionsRegistry()
        .then((res) => {
          setModulesRegistry(res.modules || []);
        })
        .catch(() => setModulesRegistry([]))
        .finally(() => setLoadingRegistry(false));
    }
  }, [isOpen]);

  // Initialize or reset form state
  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setError('');
      setValidationErrors({});
      setSearch('');
      setSelectedCategory('ALL');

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
        // Default to Viewer template permissions for new role
        const viewerPerms = getTemplatePermissions('viewer');
        setSelectedPermissions(new Set(viewerPerms));
      }
    }
  }, [isOpen, role, duplicateFrom]);

  // Extract unique categories from modules
  const categories = useMemo(() => {
    const cats = new Set(['ALL']);
    modulesRegistry.forEach((m) => {
      if (m.category) cats.add(m.category);
    });
    return Array.from(cats);
  }, [modulesRegistry]);

  // Filtered modules by search and category
  const filteredModules = useMemo(() => {
    return modulesRegistry.filter((m) => {
      if (selectedCategory !== 'ALL' && m.category !== selectedCategory) {
        return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchName = m.name.toLowerCase().includes(q);
        const matchDesc = (m.description || '').toLowerCase().includes(q);
        const matchAction = (m.actions || []).some(
          (a) => a.name.toLowerCase().includes(q) || a.permissionKey.toLowerCase().includes(q)
        );
        return matchName || matchDesc || matchAction;
      }
      return true;
    });
  }, [modulesRegistry, selectedCategory, search]);

  // Helper to map module actions to standard column types
  const getActionsForColumn = (module, columnKey) => {
    const acts = module.actions || [];
    if (columnKey === 'view') {
      return acts.filter((a) => a.actionType === 'view' || a.key === 'read');
    }
    if (columnKey === 'create') {
      return acts.filter((a) => a.actionType === 'create' || a.key === 'create');
    }
    if (columnKey === 'edit') {
      return acts.filter((a) => a.actionType === 'edit' || a.key === 'update' || a.key === 'manage');
    }
    if (columnKey === 'delete') {
      return acts.filter((a) => a.actionType === 'delete' || a.key === 'delete' || a.key === 'archive' || a.key === 'disable');
    }
    if (columnKey === 'approve') {
      return acts.filter((a) => a.actionType === 'approve' || a.key === 'approve');
    }
    if (columnKey === 'export_print') {
      return acts.filter((a) => a.actionType === 'export' || a.actionType === 'print' || a.key === 'export' || a.key === 'print');
    }
    return [];
  };

  // Toggle a single permission
  const handleTogglePermission = (permissionKey) => {
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (next.has(permissionKey)) {
        next.delete(permissionKey);
      } else {
        next.add(permissionKey);
      }
      return next;
    });
  };

  // Toggle all actions of a single module
  const handleToggleModuleAll = (module) => {
    const modulePermKeys = (module.actions || []).map((a) => a.permissionKey);
    const allChecked = modulePermKeys.every((k) => selectedPermissions.has(k));

    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      if (allChecked) {
        modulePermKeys.forEach((k) => next.delete(k));
      } else {
        modulePermKeys.forEach((k) => next.add(k));
      }
      return next;
    });
  };

  // Quick Preset Template selection
  const handleApplyTemplate = (templateKey) => {
    const templatePerms = getTemplatePermissions(templateKey);
    setSelectedPermissions(new Set(templatePerms));
  };

  // Select All across all modules
  const handleSelectAll = () => {
    const all = new Set();
    modulesRegistry.forEach((m) => {
      (m.actions || []).forEach((a) => {
        all.add(a.permissionKey);
      });
    });
    setSelectedPermissions(all);
  };

  // Clear All permissions
  const handleClearAll = () => {
    setSelectedPermissions(new Set());
  };

  // Validate step 1 before proceeding to review
  const handleProceedToReview = () => {
    const errors = {};
    if (!name.trim()) {
      errors.name = 'Role name is required.';
    } else if (name.trim().length > 100) {
      errors.name = 'Role name cannot exceed 100 characters.';
    }

    if (selectedPermissions.size === 0) {
      errors.permissions = 'Please select at least one permission for this role.';
    }

    setValidationErrors(errors);

    if (Object.keys(errors).length === 0) {
      setCurrentStep(2);
    }
  };

  // Final submission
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
          company: selectedCompany?._id || null,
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

  // Current detected template or custom
  const currentTemplateKey = useMemo(() => {
    return detectTemplateKey(Array.from(selectedPermissions));
  }, [selectedPermissions]);

  // Modules with enabled permissions for summary review
  const accessibleModulesSummary = useMemo(() => {
    return modulesRegistry
      .map((mod) => {
        const enabledActions = (mod.actions || []).filter((a) => selectedPermissions.has(a.permissionKey));
        return {
          ...mod,
          enabledActions,
        };
      })
      .filter((mod) => mod.enabledActions.length > 0);
  }, [modulesRegistry, selectedPermissions]);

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
      maxWidth="1020px"
    >
      <div className="modal-body" style={{ padding: '1.25rem 1.5rem', maxHeight: '82vh', overflowY: 'auto' }}>
        {/* Stepper Progress Bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #e2e8f0',
            paddingBottom: '1rem',
            marginBottom: '1.25rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '2rem' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                cursor: 'pointer',
              }}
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
                  backgroundColor: currentStep === 1 ? '#2563eb' : '#16a34a',
                  color: '#ffffff',
                }}
              >
                {currentStep > 1 ? <Check size={14} /> : '1'}
              </div>
              <span
                style={{
                  fontSize: '0.9rem',
                  fontWeight: currentStep === 1 ? 600 : 500,
                  color: currentStep === 1 ? '#0f172a' : '#64748b',
                }}
              >
                Role Details & Permission Matrix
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
                  backgroundColor: currentStep === 2 ? '#2563eb' : '#e2e8f0',
                  color: currentStep === 2 ? '#ffffff' : '#64748b',
                }}
              >
                2
              </div>
              <span
                style={{
                  fontSize: '0.9rem',
                  fontWeight: currentStep === 2 ? 600 : 500,
                  color: currentStep === 2 ? '#0f172a' : '#64748b',
                }}
              >
                Review & Save
              </span>
            </div>
          </div>

          <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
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

        {/* STEP 1: Details & Permission Matrix */}
        {currentStep === 1 && (
          <div>
            {/* Basic Information Card */}
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '1.25rem',
                marginBottom: '1.25rem',
              }}
            >
              <h4 style={{ margin: '0 0 1rem 0', fontSize: '0.925rem', fontWeight: 600, color: '#0f172a' }}>
                Basic Role Information
              </h4>

              <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr', gap: '1rem' }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600 }}>
                    Role Name <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <input
                    type="text"
                    className={`form-input ${validationErrors.name ? 'is-invalid' : ''}`}
                    placeholder="e.g. Senior Billing Accountant, Audit Reviewer"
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
                        backgroundColor: status === 'active' ? '#dcfce7' : '#f8fafc',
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
                        backgroundColor: status === 'inactive' ? '#fee2e2' : '#f8fafc',
                        color: status === 'inactive' ? '#dc2626' : '#64748b',
                        border: `1px solid ${status === 'inactive' ? '#fca5a5' : '#cbd5e1'}`,
                      }}
                    >
                      Inactive
                    </button>
                  </div>
                </div>
              </div>

              <div style={{ marginTop: '1rem' }}>
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Description (Optional)
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Summarize the operational scope and administrative responsibilities of this role"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
            </div>

            {/* Quick Templates & Presets Toolbar */}
            <div
              style={{
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '0.85rem 1rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#475569' }}>
                  Quick Preset Templates:
                </span>
                {ROLE_TEMPLATES.map((tmpl) => (
                  <button
                    key={tmpl.key}
                    type="button"
                    className="btn"
                    onClick={() => handleApplyTemplate(tmpl.key)}
                    style={{
                      padding: '0.25rem 0.65rem',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      borderRadius: '4px',
                      backgroundColor: currentTemplateKey === tmpl.key ? tmpl.badgeBg : '#ffffff',
                      color: tmpl.badgeColor,
                      border: `1px solid ${currentTemplateKey === tmpl.key ? tmpl.badgeColor : '#cbd5e1'}`,
                    }}
                  >
                    {tmpl.name}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleSelectAll}
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
                >
                  Select All
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleClearAll}
                  style={{ fontSize: '0.75rem', padding: '0.3rem 0.65rem' }}
                >
                  Clear All
                </button>
              </div>
            </div>

            {/* Search and Category Filter Bar */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
                marginBottom: '0.85rem',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
                <Search
                  size={14}
                  color="#94a3b8"
                  style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }}
                />
                <input
                  type="text"
                  className="form-input"
                  placeholder="Filter modules or actions..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  style={{ paddingLeft: '2.2rem', fontSize: '0.825rem' }}
                />
              </div>

              {/* Category Pills */}
              <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '2px' }}>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    style={{
                      padding: '0.25rem 0.6rem',
                      fontSize: '0.725rem',
                      fontWeight: selectedCategory === cat ? 600 : 500,
                      borderRadius: '12px',
                      border: '1px solid',
                      borderColor: selectedCategory === cat ? '#2563eb' : '#e2e8f0',
                      backgroundColor: selectedCategory === cat ? '#eff6ff' : '#ffffff',
                      color: selectedCategory === cat ? '#1d4ed8' : '#64748b',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: selectedPermissions.size > 0 ? '#16a34a' : '#dc2626',
                  backgroundColor: selectedPermissions.size > 0 ? '#f0fdf4' : '#fef2f2',
                  padding: '0.3rem 0.75rem',
                  borderRadius: '20px',
                  border: `1px solid ${selectedPermissions.size > 0 ? '#bbf7d0' : '#fecaca'}`,
                }}
              >
                {selectedPermissions.size} permissions selected
              </div>
            </div>

            {validationErrors.permissions && (
              <div style={{ color: '#dc2626', fontSize: '0.8rem', marginBottom: '0.5rem', fontWeight: 500 }}>
                {validationErrors.permissions}
              </div>
            )}

            {/* Dynamic Permission Table */}
            <div
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                overflow: 'hidden',
                backgroundColor: '#ffffff',
              }}
            >
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                <thead>
                  <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                    <th style={{ padding: '0.75rem 1rem', textAlign: 'left', fontWeight: 600, color: '#334155' }}>
                      Module & Responsibilities
                    </th>
                    {ACTION_COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        style={{
                          padding: '0.75rem 0.5rem',
                          textAlign: 'center',
                          fontWeight: 600,
                          color: '#334155',
                          width: col.width,
                        }}
                      >
                        {col.label}
                      </th>
                    ))}
                    <th
                      style={{
                        padding: '0.75rem 0.75rem',
                        textAlign: 'center',
                        fontWeight: 600,
                        color: '#334155',
                        width: '70px',
                      }}
                    >
                      All
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredModules.length === 0 ? (
                    <tr>
                      <td colSpan={ACTION_COLUMNS.length + 2} style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8' }}>
                        No modules match the filter criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredModules.map((mod, idx) => {
                      const modulePermKeys = (mod.actions || []).map((a) => a.permissionKey);
                      const enabledCount = modulePermKeys.filter((k) => selectedPermissions.has(k)).length;
                      const allChecked = modulePermKeys.length > 0 && enabledCount === modulePermKeys.length;

                      return (
                        <tr
                          key={mod.id}
                          style={{
                            borderBottom: idx === filteredModules.length - 1 ? 'none' : '1px solid #f1f5f9',
                            backgroundColor: enabledCount > 0 ? '#fafcff' : '#ffffff',
                          }}
                        >
                          <td style={{ padding: '0.75rem 1rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginBottom: '0.15rem' }}>
                              <span style={{ fontWeight: 600, color: '#0f172a' }}>{mod.name}</span>
                              <span
                                style={{
                                  fontSize: '0.675rem',
                                  padding: '0.1rem 0.4rem',
                                  borderRadius: '3px',
                                  backgroundColor: '#f1f5f9',
                                  color: '#64748b',
                                }}
                              >
                                {mod.category}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b', lineHeight: 1.3 }}>
                              {mod.description}
                            </div>
                          </td>

                          {ACTION_COLUMNS.map((col) => {
                            const acts = getActionsForColumn(mod, col.key);

                            if (acts.length === 0) {
                              return (
                                <td key={col.key} style={{ padding: '0.5rem', textAlign: 'center', color: '#cbd5e1' }}>
                                  —
                                </td>
                              );
                            }

                            return (
                              <td key={col.key} style={{ padding: '0.5rem', textAlign: 'center' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.2rem' }}>
                                  {acts.map((act) => {
                                    const isChecked = selectedPermissions.has(act.permissionKey);
                                    return (
                                      <label
                                        key={act.permissionKey}
                                        title={`${act.name}: ${act.description}`}
                                        style={{
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          cursor: 'pointer',
                                          padding: '0.2rem',
                                        }}
                                      >
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          onChange={() => handleTogglePermission(act.permissionKey)}
                                          style={{ cursor: 'pointer', width: '15px', height: '15px' }}
                                        />
                                      </label>
                                    );
                                  })}
                                </div>
                              </td>
                            );
                          })}

                          {/* Module All Toggle */}
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                            <input
                              type="checkbox"
                              checked={allChecked}
                              onChange={() => handleToggleModuleAll(mod)}
                              title="Toggle all actions for this module"
                              style={{ cursor: 'pointer', width: '15px', height: '15px' }}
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
            {/* Role Summary Card */}
            <div
              style={{
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '8px',
                padding: '1.25rem',
                marginBottom: '1.25rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
                    <ShieldCheck size={20} color="#2563eb" />
                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#0f172a' }}>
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
                    <span
                      style={{
                        padding: '0.15rem 0.5rem',
                        borderRadius: '4px',
                        fontSize: '0.725rem',
                        fontWeight: 600,
                        backgroundColor: '#f1f5f9',
                        color: '#475569',
                      }}
                    >
                      {currentTemplateKey !== 'custom' ? `Template: ${currentTemplateKey.toUpperCase()}` : 'Custom Profile'}
                    </span>
                  </div>
                  <p style={{ margin: 0, color: '#64748b', fontSize: '0.85rem' }}>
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
                  marginTop: '1.25rem',
                  paddingTop: '1rem',
                  borderTop: '1px solid #f1f5f9',
                }}
              >
                <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Total Permissions</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#2563eb' }}>
                    {selectedPermissions.size}
                  </div>
                </div>

                <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Accessible Modules</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#16a34a' }}>
                    {accessibleModulesSummary.length}
                  </div>
                </div>

                <div style={{ backgroundColor: '#f8fafc', padding: '0.75rem 1rem', borderRadius: '6px' }}>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>Restricted Modules</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#64748b' }}>
                    {modulesRegistry.length - accessibleModulesSummary.length}
                  </div>
                </div>
              </div>
            </div>

            {/* Detailed Module Permissions Review */}
            <h4 style={{ margin: '0 0 0.85rem 0', fontSize: '0.925rem', fontWeight: 600, color: '#0f172a' }}>
              Accessible Modules & Action Grants ({accessibleModulesSummary.length})
            </h4>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {accessibleModulesSummary.map((mod) => (
                <div
                  key={mod.id}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '0.85rem 1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 600, color: '#0f172a', fontSize: '0.85rem' }}>
                        {mod.name}
                      </span>
                      <span style={{ fontSize: '0.7rem', color: '#64748b' }}>({mod.category})</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                    {mod.enabledActions.map((act) => (
                      <span
                        key={act.permissionKey}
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
                        {act.name}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Modal Footer Controls */}
      <div
        style={{
          padding: '0.85rem 1.5rem',
          backgroundColor: '#f8fafc',
          borderTop: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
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
                style={{ minWidth: '120px' }}
              >
                {saving ? 'Saving...' : isEditing ? 'Update Role' : 'Create Role'}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
