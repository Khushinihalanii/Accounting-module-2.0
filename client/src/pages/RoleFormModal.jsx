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
  RotateCcw,
  Sliders,
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { ROLE_TEMPLATES, getTemplatePermissions, detectTemplateKey } from '../data/roleTemplates.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';

export default function RoleFormModal({ isOpen, onClose, role, duplicateFrom, onSuccess }) {
  const { isSuperAdmin, hasPermission } = useAuth();
  const { selectedCompany } = useCompany();

  const isEditing = !!role;
  const isDuplicating = !!duplicateFrom;

  // Stepper state: 1 = Basic Information & Template, 2 = Review & Save
  const [currentStep, setCurrentStep] = useState(1);

  // Form Fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active'); // 'active' | 'inactive'
  const [selectedTemplateKey, setSelectedTemplateKey] = useState('viewer');

  // Existing permissions (when editing)
  const [existingPermissions, setExistingPermissions] = useState([]);
  const [reapplyTemplateConfirmed, setReapplyTemplateConfirmed] = useState(false);
  const [showReapplyConfirm, setShowReapplyConfirm] = useState(false);
  const [pendingReapplyTemplate, setPendingReapplyTemplate] = useState(null);

  // Dynamic modules registry for read-only preview
  const [modulesRegistry, setModulesRegistry] = useState([]);

  // Submission & Validation
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState({});

  // Fetch modules registry on open
  useEffect(() => {
    if (isOpen) {
      rolesApi
        .getPermissionsRegistry()
        .then((res) => {
          setModulesRegistry(res.modules || []);
        })
        .catch(() => setModulesRegistry([]));
    }
  }, [isOpen]);

  // Initialize or reset form state
  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setError('');
      setValidationErrors({});
      setReapplyTemplateConfirmed(false);
      setShowReapplyConfirm(false);
      setPendingReapplyTemplate(null);

      if (role) {
        setName(role.name || '');
        setDescription(role.description || '');
        setStatus(role.status || 'active');
        const rolePerms = role.permissions || [];
        setExistingPermissions(rolePerms);
        const detected = detectTemplateKey(rolePerms);
        setSelectedTemplateKey(detected !== 'custom' ? detected : 'viewer');
      } else if (duplicateFrom) {
        setName(`${duplicateFrom.name} (Copy)`);
        setDescription(duplicateFrom.description || '');
        setStatus('active');
        const rolePerms = duplicateFrom.permissions || [];
        setExistingPermissions(rolePerms);
        const detected = detectTemplateKey(rolePerms);
        setSelectedTemplateKey(detected !== 'custom' ? detected : 'viewer');
      } else {
        setName('');
        setDescription('');
        setStatus('active');
        setSelectedTemplateKey('viewer');
        setExistingPermissions([]);
      }
    }
  }, [isOpen, role, duplicateFrom]);

  // Selected template object
  const selectedTemplate = useMemo(() => {
    return ROLE_TEMPLATES.find((t) => t.key === selectedTemplateKey) || ROLE_TEMPLATES[0];
  }, [selectedTemplateKey]);

  // Effective permissions that will be saved
  const effectivePermissions = useMemo(() => {
    if (isEditing && !reapplyTemplateConfirmed) {
      return existingPermissions;
    }
    return getTemplatePermissions(selectedTemplateKey);
  }, [isEditing, reapplyTemplateConfirmed, existingPermissions, selectedTemplateKey]);

  // Group effective permissions by module for the read-only preview
  const permissionsByModule = useMemo(() => {
    const grantedSet = new Set(effectivePermissions);
    return modulesRegistry.map((mod) => {
      const actions = (mod.actions || []).map((act) => ({
        ...act,
        granted: grantedSet.has(act.permissionKey) || grantedSet.has(`${mod.id}.manage`),
      }));
      const grantedCount = actions.filter((a) => a.granted).length;
      return {
        id: mod.id,
        name: mod.name,
        category: mod.category,
        actions,
        grantedCount,
        totalActions: actions.length,
      };
    });
  }, [modulesRegistry, effectivePermissions]);

  // Step 1 Validation
  const validateStep1 = () => {
    const errors = {};
    if (!name.trim()) {
      errors.name = 'Role name is required.';
    } else if (name.trim().length < 2) {
      errors.name = 'Role name must be at least 2 characters.';
    } else if (name.trim().length > 100) {
      errors.name = 'Role name cannot exceed 100 characters.';
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Navigate to Review step (does NOT save!)
  const handleNext = () => {
    setError('');
    if (validateStep1()) {
      setCurrentStep(2);
    }
  };

  const handleBack = () => {
    setError('');
    setCurrentStep(1);
  };

  // Initiate explicit reapply template during edit
  const handleRequestReapplyTemplate = (newTemplateKey) => {
    if (newTemplateKey === selectedTemplateKey && reapplyTemplateConfirmed) return;
    setPendingReapplyTemplate(newTemplateKey);
    setShowReapplyConfirm(true);
  };

  const handleConfirmReapplyTemplate = () => {
    if (pendingReapplyTemplate) {
      setSelectedTemplateKey(pendingReapplyTemplate);
      setReapplyTemplateConfirmed(true);
    }
    setShowReapplyConfirm(false);
    setPendingReapplyTemplate(null);
  };

  // Final submit handler on Step 2
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setError('');

    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }

    setSaving(true);

    try {
      if (isEditing) {
        const payload = {
          name: name.trim(),
          description: description.trim(),
          status,
        };

        // Only reapply template if explicitly confirmed
        if (reapplyTemplateConfirmed) {
          payload.applyTemplate = true;
          payload.template = selectedTemplateKey;
        }

        await rolesApi.update(role._id, payload);
      } else {
        // Create new role with automatically assigned template permissions
        const payload = {
          name: name.trim(),
          description: description.trim(),
          status,
          company: selectedCompany?._id || null,
          template: selectedTemplateKey,
        };

        await rolesApi.create(payload);
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save role. Please check validation requirements.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={isEditing ? `Edit Role — ${role.name}` : isDuplicating ? `Duplicate Role — ${duplicateFrom.name}` : 'Create New Role'}
        maxWidth="780px"
        width="90vw"
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          {/* Stepper Progress Bar (2 Steps) */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.85rem 1.5rem',
              backgroundColor: '#f8fafc',
              borderBottom: '1px solid #e2e8f0',
              flexShrink: 0,
            }}
          >
            {/* Step 1 Pill */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                cursor: currentStep > 1 && !saving ? 'pointer' : 'default',
              }}
              onClick={() => {
                if (currentStep > 1 && !saving) setCurrentStep(1);
              }}
              title={currentStep > 1 ? 'Jump back to Basic Information' : undefined}
            >
              <div
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  backgroundColor: currentStep === 1 ? '#2563eb' : '#16a34a',
                  color: '#ffffff',
                  transition: 'all 0.2s',
                }}
              >
                {currentStep > 1 ? <Check size={14} /> : '1'}
              </div>
              <span
                style={{
                  fontSize: '0.825rem',
                  fontWeight: currentStep === 1 ? 700 : 500,
                  color: currentStep === 1 ? '#0f172a' : '#16a34a',
                }}
              >
                Role Information
              </span>
            </div>

            {/* Connector Line */}
            <div
              style={{
                flex: 1,
                height: '2px',
                backgroundColor: currentStep > 1 ? '#16a34a' : '#e2e8f0',
                margin: '0 1rem',
              }}
            />

            {/* Step 2 Pill */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <div
                style={{
                  width: '26px',
                  height: '26px',
                  borderRadius: '50%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  backgroundColor: currentStep === 2 ? '#2563eb' : '#e2e8f0',
                  color: currentStep === 2 ? '#ffffff' : '#64748b',
                  transition: 'all 0.2s',
                }}
              >
                2
              </div>
              <span
                style={{
                  fontSize: '0.825rem',
                  fontWeight: currentStep === 2 ? 700 : 500,
                  color: currentStep === 2 ? '#0f172a' : '#64748b',
                }}
              >
                Review & Confirm
              </span>
            </div>
          </div>

          {/* Error Banner */}
          {error && (
            <div
              style={{
                margin: '0.85rem 1.5rem 0 1.5rem',
                padding: '0.65rem 0.85rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '6px',
                color: '#dc2626',
                fontSize: '0.825rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertTriangle size={16} />
                <span>{error}</span>
              </div>
              <button
                type="button"
                onClick={() => setError('')}
                style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer', padding: 0 }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* Modal Body */}
          <div
            style={{
              padding: '1.25rem 1.5rem',
              overflowY: 'auto',
              maxHeight: 'calc(84vh - 160px)',
              flex: 1,
            }}
          >
            {/* ================= STEP 1: BASIC INFORMATION & TEMPLATE ================= */}
            {currentStep === 1 && (
              <div>
                <div style={{ marginBottom: '1.25rem' }}>
                  <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                    {isEditing ? 'Role Details' : 'Basic Information & Permission Template'}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    {isEditing
                      ? 'Modify role identification and status. Existing user assignments and permissions are preserved.'
                      : 'Define the role profile and select a standardized permission template. Permissions are applied automatically.'}
                  </p>
                </div>

                {/* Role Name */}
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label className="form-label required">Role Name</label>
                  <input
                    type="text"
                    required
                    className="form-input"
                    placeholder="e.g. Senior Auditor, Branch Accountant"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (validationErrors.name) setValidationErrors((prev) => ({ ...prev, name: null }));
                    }}
                    style={{ borderColor: validationErrors.name ? '#ef4444' : undefined }}
                  />
                  {validationErrors.name && (
                    <span style={{ fontSize: '0.725rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                      {validationErrors.name}
                    </span>
                  )}
                </div>

                {/* Description */}
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <label className="form-label">Description (Optional)</label>
                  <textarea
                    className="form-input"
                    rows={2}
                    placeholder="Describe the operational responsibilities of this role..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    style={{ resize: 'vertical' }}
                  />
                </div>

                {/* Status & Scope Grid */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '1.25rem' }}>
                  <div className="form-group">
                    <label className="form-label">Role Status</label>
                    <select
                      className="form-select"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="active">Active — Available for user assignments</option>
                      <option value="inactive">Inactive — Suspended (temporarily revokes permissions)</option>
                    </select>
                  </div>

                  <div className="form-group">
                    <label className="form-label">Company Scope</label>
                    <div
                      style={{
                        padding: '0.55rem 0.75rem',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: '5px',
                        fontSize: '0.85rem',
                        color: '#0f172a',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem',
                        minHeight: '38px',
                        boxSizing: 'border-box',
                      }}
                    >
                      <Building2 size={16} color="#2563eb" />
                      <span>{selectedCompany ? selectedCompany.name : 'All Companies (Global)'}</span>
                    </div>
                  </div>
                </div>

                {/* Permission Template Selection Section */}
                <div style={{ marginTop: '1.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '1.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <div>
                      <label className="form-label required" style={{ margin: 0, fontSize: '0.9rem' }}>
                        Default Permission Policy Template
                      </label>
                      <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.775rem', color: '#64748b' }}>
                        Select the authorization archetype. Predefined permission rules are assigned automatically.
                      </p>
                    </div>

                    {isEditing && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          padding: '0.15rem 0.5rem',
                          borderRadius: '4px',
                          backgroundColor: reapplyTemplateConfirmed ? '#dcfce7' : '#eff6ff',
                          color: reapplyTemplateConfirmed ? '#15803d' : '#1d4ed8',
                          border: `1px solid ${reapplyTemplateConfirmed ? '#bbf7d0' : '#bfdbfe'}`,
                        }}
                      >
                        {reapplyTemplateConfirmed ? 'Template Applied' : 'Custom Baseline Retained'}
                      </span>
                    )}
                  </div>

                  {/* Template Cards */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {ROLE_TEMPLATES.map((tmpl) => {
                      const isSelected = selectedTemplateKey === tmpl.key;

                      return (
                        <div
                          key={tmpl.key}
                          onClick={() => {
                            if (isEditing) {
                              handleRequestReapplyTemplate(tmpl.key);
                            } else {
                              setSelectedTemplateKey(tmpl.key);
                            }
                          }}
                          style={{
                            padding: '0.85rem 1rem',
                            borderRadius: '6px',
                            border: `2px solid ${isSelected ? tmpl.badgeColor : '#e2e8f0'}`,
                            backgroundColor: isSelected ? tmpl.badgeBg : '#ffffff',
                            cursor: 'pointer',
                            transition: 'all 0.15s ease',
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: '0.85rem',
                          }}
                        >
                          <input
                            type="radio"
                            name="roleTemplate"
                            checked={isSelected}
                            onChange={() => {
                              if (isEditing) {
                                handleRequestReapplyTemplate(tmpl.key);
                              } else {
                                setSelectedTemplateKey(tmpl.key);
                              }
                            }}
                            style={{ marginTop: '0.2rem', cursor: 'pointer' }}
                          />
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.2rem' }}>
                              <strong style={{ fontSize: '0.875rem', color: '#0f172a' }}>{tmpl.name}</strong>
                              <span
                                style={{
                                  fontSize: '0.675rem',
                                  padding: '0.1rem 0.4rem',
                                  borderRadius: '3px',
                                  fontWeight: 700,
                                  backgroundColor: tmpl.badgeBg,
                                  color: tmpl.badgeColor,
                                  border: `1px solid ${tmpl.badgeColor}40`,
                                }}
                              >
                                {tmpl.key.toUpperCase()}
                              </span>
                            </div>
                            <p style={{ margin: 0, fontSize: '0.78rem', color: '#475569', lineHeight: 1.4 }}>
                              {tmpl.description}
                            </p>
                            <div style={{ marginTop: '0.35rem', fontSize: '0.72rem', color: '#64748b' }}>
                              Grants <strong>{tmpl.permissions.length} standardized permissions</strong> across authorized modules.
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div
                    style={{
                      marginTop: '0.85rem',
                      padding: '0.65rem 0.85rem',
                      backgroundColor: '#f8fafc',
                      borderRadius: '5px',
                      border: '1px solid #e2e8f0',
                      fontSize: '0.75rem',
                      color: '#64748b',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}
                  >
                    <Info size={15} color="#2563eb" style={{ flexShrink: 0 }} />
                    <span>
                      Manual checkbox configuration during role creation has been replaced with centralized policies. Users can be assigned to this role separately via <strong>User Management</strong>.
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* ================= STEP 2: REVIEW & CONFIRM ================= */}
            {currentStep === 2 && (
              <div>
                <div style={{ marginBottom: '1.25rem' }}>
                  <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                    Review & Confirm Role Configuration
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Please review the role profile and effective permissions that will be applied before saving.
                  </p>
                </div>

                {/* Card 1: Role Profile Summary */}
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '1rem',
                    backgroundColor: '#ffffff',
                    marginBottom: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Shield size={16} color="#2563eb" /> Role Profile
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        padding: 0,
                      }}
                    >
                      <Edit2 size={13} /> Edit Basic Info
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem', fontSize: '0.825rem' }}>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Role Name</span>
                      <strong style={{ color: '#0f172a' }}>{name}</strong>
                    </div>

                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Status</span>
                      <Badge status={status} />
                    </div>

                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Company Scope</span>
                      <strong style={{ color: '#0f172a' }}>{selectedCompany ? selectedCompany.name : 'All Companies'}</strong>
                    </div>

                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Permission Template</span>
                      <span
                        style={{
                          display: 'inline-block',
                          fontSize: '0.725rem',
                          fontWeight: 700,
                          padding: '0.15rem 0.5rem',
                          borderRadius: '4px',
                          backgroundColor: selectedTemplate.badgeBg,
                          color: selectedTemplate.badgeColor,
                          border: `1px solid ${selectedTemplate.badgeColor}40`,
                        }}
                      >
                        {selectedTemplate.label}
                      </span>
                    </div>

                    {description && (
                      <div style={{ gridColumn: '1 / -1' }}>
                        <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Description</span>
                        <span style={{ color: '#334155' }}>{description}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Card 2: Permissions Preview Matrix */}
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '1rem',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <div>
                      <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <Key size={16} color="#2563eb" /> Read-Only Effective Permissions Preview
                      </span>
                      <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                        Total of <strong>{effectivePermissions.length} permissions</strong> assigned automatically via the <strong>{selectedTemplate.name}</strong> template.
                      </p>
                    </div>

                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.15rem 0.5rem',
                        borderRadius: '999px',
                        backgroundColor: '#eff6ff',
                        color: '#1d4ed8',
                        border: '1px solid #bfdbfe',
                      }}
                    >
                      {permissionsByModule.filter((m) => m.grantedCount > 0).length} of {permissionsByModule.length} Modules Accessible
                    </span>
                  </div>

                  {/* Accessible Modules Grid */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', maxHeight: '280px', overflowY: 'auto' }}>
                    {permissionsByModule.map((mod) => {
                      const isAccessible = mod.grantedCount > 0;
                      return (
                        <div
                          key={mod.id}
                          style={{
                            padding: '0.5rem 0.75rem',
                            backgroundColor: isAccessible ? '#f8fafc' : '#ffffff',
                            borderRadius: '5px',
                            border: '1px solid #e2e8f0',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            opacity: isAccessible ? 1 : 0.6,
                          }}
                        >
                          <div>
                            <span style={{ fontWeight: 600, fontSize: '0.8rem', color: isAccessible ? '#0f172a' : '#94a3b8' }}>
                              {mod.name}
                            </span>
                            {mod.category && (
                              <span style={{ fontSize: '0.675rem', color: '#94a3b8', marginLeft: '0.4rem' }}>
                                ({mod.category})
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: '0.35rem' }}>
                            {mod.actions.map((act) => (
                              <span
                                key={act.key}
                                style={{
                                  fontSize: '0.65rem',
                                  padding: '0.1rem 0.35rem',
                                  borderRadius: '3px',
                                  fontWeight: 600,
                                  backgroundColor: act.granted ? '#dcfce7' : '#f1f5f9',
                                  color: act.granted ? '#15803d' : '#94a3b8',
                                  border: `1px solid ${act.granted ? '#bbf7d0' : '#e2e8f0'}`,
                                }}
                              >
                                {act.granted ? '✓ ' : ''}{act.name || act.key}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Stepper Footer Action Bar */}
          <div
            className="modal-footer"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '0.85rem 1.5rem',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              flexShrink: 0,
            }}
          >
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {currentStep === 2 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleBack}
                  disabled={saving}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <ArrowLeft size={15} /> Back
                </button>
              )}

              {currentStep === 1 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleNext}
                  disabled={saving}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  Next <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSubmit}
                  disabled={saving}
                >
                  {saving ? (
                    <span className="loading-spinner" />
                  ) : isEditing ? (
                    'Save Role'
                  ) : (
                    'Create Role'
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Reapply Template Confirmation Dialog (Edit Mode) */}
      {showReapplyConfirm && pendingReapplyTemplate && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.65)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem',
          }}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '8px',
              maxWidth: '440px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              border: '1px solid #e2e8f0',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '1rem 1.25rem',
                borderBottom: '1px solid #e2e8f0',
                backgroundColor: '#f8fafc',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <RotateCcw size={18} color="#d97706" />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                Reapply Permission Template
              </h4>
            </div>

            <div style={{ padding: '1.25rem' }}>
              <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to reapply the <strong>{pendingReapplyTemplate.toUpperCase()}</strong> template to this role?
              </p>
              <p style={{ margin: 0, fontSize: '0.78rem', color: '#64748b', lineHeight: 1.4 }}>
                This will reset the role's baseline permissions to the standard rules for that template upon saving. Existing user assignments will not be removed.
              </p>
            </div>

            <div
              style={{
                padding: '0.85rem 1.25rem',
                backgroundColor: '#f8fafc',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.65rem',
              }}
            >
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setShowReapplyConfirm(false);
                  setPendingReapplyTemplate(null);
                }}
              >
                Keep Current
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmReapplyTemplate}
                style={{ backgroundColor: '#d97706', borderColor: '#b45309' }}
              >
                Confirm Template Change
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
