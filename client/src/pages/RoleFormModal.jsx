import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../components/common/Modal.jsx';
import Badge from '../components/common/Badge.jsx';
import {
  ShieldCheck,
  Key,
  Users,
  Check,
  ChevronRight,
  ChevronDown,
  Search,
  AlertTriangle,
  X,
  Lock,
  Info,
  CheckSquare,
  Square,
  Filter,
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { usersApi } from '../api/users.js';
import { PERMISSION_MODULES, ALL_REGISTERED_PERMISSIONS } from '../data/permissionRegistry.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';

export default function RoleFormModal({ isOpen, onClose, role, duplicateFrom, onSuccess }) {
  const { user: currentUser, isSuperAdmin, hasPermission } = useAuth();
  const { selectedCompany } = useCompany();

  const isEditing = !!role;
  const isDuplicating = !!duplicateFrom;

  // Stepper state (1: Basic Info, 2: Permissions, 3: Assign Users, 4: Review)
  const [currentStep, setCurrentStep] = useState(1);

  // Form Fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active'); // 'active' | 'inactive'
  const [selectedPermissions, setSelectedPermissions] = useState([]);
  const [selectedUserIds, setSelectedUserIds] = useState([]);

  // Available Data
  const [allUsers, setAllUsers] = useState([]);
  const [existingRoles, setExistingRoles] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  // UI state in Step 2 (Permissions)
  const [permissionSearch, setPermissionSearch] = useState('');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [expandedModules, setExpandedModules] = useState({});

  // UI state in Step 3 (Assign Users)
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('active');

  // Submission & Validation
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState({});
  const [isDirty, setIsDirty] = useState(false);

  // Initialize form state
  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setError('');
      setValidationErrors({});
      setIsDirty(false);

      // Load all available users and roles
      setLoadingUsers(true);
      Promise.all([
        usersApi.list({ limit: 200 }).catch(() => ({ users: [] })),
        rolesApi.list().catch(() => ({ roles: [] })),
      ])
        .then(([userRes, roleRes]) => {
          setAllUsers(userRes.users || []);
          setExistingRoles(roleRes.roles || []);
        })
        .finally(() => {
          setLoadingUsers(false);
        });

      if (role) {
        // Edit mode
        setName(role.name || '');
        setDescription(role.description || '');
        setStatus(role.status || 'active');
        setSelectedPermissions(role.permissions || []);

        // Load currently assigned users for this role
        rolesApi
          .getUsers(role._id)
          .then((res) => {
            setSelectedUserIds((res.users || []).map((u) => u._id));
          })
          .catch(() => {
            setSelectedUserIds([]);
          });
      } else if (duplicateFrom) {
        // Duplicate mode
        setName(`Copy of ${duplicateFrom.name}`);
        setDescription(duplicateFrom.description ? `Cloned from ${duplicateFrom.name}. ${duplicateFrom.description}` : '');
        setStatus('active');
        setSelectedPermissions(duplicateFrom.permissions || []);
        setSelectedUserIds([]);
      } else {
        // Create new role
        setName('');
        setDescription('');
        setStatus('active');
        // Default safe view permissions
        setSelectedPermissions([
          'companies.read',
          'accounting_groups.read',
          'ledgers.read',
          'transactions.read',
          'reports.read',
          'voucher_types.read',
          'vouchers.read',
        ]);
        setSelectedUserIds([]);
      }

      // Default all modules expanded
      const initialExpanded = {};
      PERMISSION_MODULES.forEach((m) => {
        initialExpanded[m.id] = true;
      });
      setExpandedModules(initialExpanded);
    }
  }, [isOpen, role, duplicateFrom]);

  // Handle Close with dirty check
  const handleRequestClose = () => {
    if (isDirty) {
      if (!window.confirm('You have unsaved changes. Are you sure you want to discard them?')) {
        return;
      }
    }
    onClose();
  };

  // Inline Validation for Step 1
  const validateStep1 = () => {
    const errors = {};
    const trimmed = name.trim();

    if (!trimmed) {
      errors.name = 'Role name is required.';
    } else if (trimmed.length > 100) {
      errors.name = 'Role name cannot exceed 100 characters.';
    } else {
      // Check duplicate against existing roles
      const duplicate = existingRoles.find(
        (r) =>
          r.name.toLowerCase() === trimmed.toLowerCase() &&
          (!isEditing || r._id !== role._id)
      );
      if (duplicate) {
        errors.name = `A role named "${trimmed}" already exists.`;
      }
    }

    if (description && description.length > 500) {
      errors.description = 'Description cannot exceed 500 characters.';
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  // Step 2: Permission handlers
  const togglePermission = (permId) => {
    setIsDirty(true);
    setSelectedPermissions((prev) =>
      prev.includes(permId) ? prev.filter((p) => p !== permId) : [...prev, permId]
    );
  };

  const selectAllPermissionsInModule = (modulePermissions) => {
    setIsDirty(true);
    const modulePermIds = modulePermissions.map((p) => p.id);
    setSelectedPermissions((prev) => Array.from(new Set([...prev, ...modulePermIds])));
  };

  const clearAllPermissionsInModule = (modulePermissions) => {
    setIsDirty(true);
    const modulePermIds = new Set(modulePermissions.map((p) => p.id));
    setSelectedPermissions((prev) => prev.filter((p) => !modulePermIds.has(p)));
  };

  const selectAllPermissionsGlobal = () => {
    setIsDirty(true);
    // If not super-admin, only select permissions the user is authorized to delegate
    if (!isSuperAdmin) {
      const allowed = ALL_REGISTERED_PERMISSIONS.filter((p) => currentUser?.permissions?.includes(p));
      setSelectedPermissions(allowed);
    } else {
      setSelectedPermissions(ALL_REGISTERED_PERMISSIONS);
    }
  };

  const clearAllPermissionsGlobal = () => {
    setIsDirty(true);
    setSelectedPermissions([]);
  };

  const toggleModuleAccordion = (moduleId) => {
    setExpandedModules((prev) => ({
      ...prev,
      [moduleId]: !prev[moduleId],
    }));
  };

  // Step 3: User picker handlers
  const toggleUserAssignment = (userId) => {
    setIsDirty(true);
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const selectAllFilteredUsers = (filteredUsersList) => {
    setIsDirty(true);
    const ids = filteredUsersList.map((u) => u._id);
    setSelectedUserIds((prev) => Array.from(new Set([...prev, ...ids])));
  };

  const clearSelectedUsers = () => {
    setIsDirty(true);
    setSelectedUserIds([]);
  };

  // Filtered permissions calculation
  const filteredModules = useMemo(() => {
    const searchLower = permissionSearch.trim().toLowerCase();

    return PERMISSION_MODULES.map((module) => {
      let perms = module.permissions;

      if (searchLower) {
        perms = perms.filter(
          (p) =>
            p.name.toLowerCase().includes(searchLower) ||
            p.id.toLowerCase().includes(searchLower) ||
            p.action.toLowerCase().includes(searchLower) ||
            module.name.toLowerCase().includes(searchLower)
        );
      }

      if (showSelectedOnly) {
        perms = perms.filter((p) => selectedPermissions.includes(p.id));
      }

      return {
        ...module,
        visiblePermissions: perms,
      };
    }).filter((m) => m.visiblePermissions.length > 0);
  }, [permissionSearch, showSelectedOnly, selectedPermissions]);

  // Filtered users calculation
  const filteredUsers = useMemo(() => {
    const searchLower = userSearch.trim().toLowerCase();

    return allUsers.filter((u) => {
      if (userStatusFilter && u.status !== userStatusFilter) {
        return false;
      }
      if (searchLower) {
        const nameMatch = u.name.toLowerCase().includes(searchLower);
        const emailMatch = u.email.toLowerCase().includes(searchLower);
        if (!nameMatch && !emailMatch) return false;
      }
      return true;
    });
  }, [allUsers, userSearch, userStatusFilter]);

  // Selected user objects for chips
  const selectedUserObjects = useMemo(() => {
    return allUsers.filter((u) => selectedUserIds.includes(u._id));
  }, [allUsers, selectedUserIds]);

  // Stepper Navigation
  const handleNext = () => {
    if (currentStep === 1) {
      if (!validateStep1()) return;
    }
    setCurrentStep((prev) => Math.min(prev + 1, 4));
  };

  const handlePrev = () => {
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  // Final Form Submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }

    if (status === 'inactive' && selectedUserIds.length > 0) {
      const confirmDeactive = window.confirm(
        `Warning: This role is marked as INACTIVE but has ${selectedUserIds.length} assigned user(s). Inactive roles will NOT grant any permissions to assigned users. Do you wish to proceed?`
      );
      if (!confirmDeactive) return;
    }

    setSaving(true);

    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        status,
        permissions: selectedPermissions,
        assignedUserIds: selectedUserIds,
        company: selectedCompany?._id || null,
      };

      if (isEditing) {
        await rolesApi.update(role._id, payload);
      } else {
        await rolesApi.create(payload);
      }

      setIsDirty(false);
      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save role configuration.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleRequestClose}
      title={
        isEditing
          ? `Edit Custom Role — ${role.name}`
          : isDuplicating
          ? `Duplicate Role — ${name || 'New Role'}`
          : 'Create New Custom Role'
      }
      maxWidth="860px"
    >
      <form onSubmit={handleSubmit}>
        {/* Stepper Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #e2e8f0',
            padding: '0.85rem 1.5rem',
            backgroundColor: '#f8fafc',
          }}
        >
          {[
            { step: 1, label: 'Basic Info', icon: ShieldCheck },
            { step: 2, label: 'Permissions', icon: Key },
            { step: 3, label: 'Assign Users', icon: Users },
            { step: 4, label: 'Review & Save', icon: Check },
          ].map((item, idx) => {
            const Icon = item.icon;
            const isActive = currentStep === item.step;
            const isCompleted = currentStep > item.step;

            return (
              <React.Fragment key={item.step}>
                <button
                  type="button"
                  onClick={() => {
                    if (item.step < currentStep || validateStep1()) {
                      setCurrentStep(item.step);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: isActive ? '#2563eb' : isCompleted ? '#16a34a' : '#94a3b8',
                    fontWeight: isActive || isCompleted ? 700 : 500,
                    fontSize: '0.85rem',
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
                      backgroundColor: isActive ? '#2563eb' : isCompleted ? '#dcfce7' : '#e2e8f0',
                      color: isActive ? '#ffffff' : isCompleted ? '#16a34a' : '#64748b',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                    }}
                  >
                    {isCompleted ? <Check size={14} /> : item.step}
                  </div>
                  <span>{item.label}</span>
                </button>
                {idx < 3 && <div style={{ flex: 1, height: '1px', backgroundColor: '#e2e8f0', margin: '0 0.5rem' }} />}
              </React.Fragment>
            );
          })}
        </div>

        <div className="modal-body" style={{ maxHeight: '66vh', overflowY: 'auto', padding: '1.25rem 1.5rem' }}>
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.75rem 1rem',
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

          {/* ================= STEP 1: BASIC INFORMATION ================= */}
          {currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label required">Role Name</label>
                  <span style={{ fontSize: '0.75rem', color: name.length > 90 ? '#dc2626' : '#94a3b8' }}>
                    {name.length} / 100
                  </span>
                </div>
                <input
                  type="text"
                  required
                  maxLength={100}
                  className={`form-input ${validationErrors.name ? 'is-invalid' : ''}`}
                  placeholder="e.g. Senior Tax Auditor, Purchase Executive"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setIsDirty(true);
                    if (validationErrors.name) {
                      setValidationErrors((prev) => ({ ...prev, name: null }));
                    }
                  }}
                  onBlur={validateStep1}
                />
                {validationErrors.name && (
                  <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                    {validationErrors.name}
                  </span>
                )}
                <span className="form-hint">
                  A unique, descriptive title for this security profile.
                </span>
              </div>

              <div className="form-group">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label">Description</label>
                  <span style={{ fontSize: '0.75rem', color: description.length > 450 ? '#dc2626' : '#94a3b8' }}>
                    {description.length} / 500
                  </span>
                </div>
                <textarea
                  className="form-input"
                  rows={3}
                  maxLength={500}
                  placeholder="Explain the operational purpose and authorization scope of this role..."
                  value={description}
                  onChange={(e) => {
                    setDescription(e.target.value);
                    setIsDirty(true);
                  }}
                />
                <span className="form-hint">
                  Helps administrators understand which tasks this role is designed to perform.
                </span>
              </div>

              {/* Status and Scope Configuration */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '1rem',
                  padding: '1rem',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                }}
              >
                <div>
                  <label className="form-label" style={{ marginBottom: '0.35rem' }}>Role Status</label>
                  <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.25rem' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                      <input
                        type="radio"
                        name="status"
                        value="active"
                        checked={status === 'active'}
                        onChange={() => {
                          setStatus('active');
                          setIsDirty(true);
                        }}
                      />
                      <span style={{ fontWeight: 600, color: '#16a34a' }}>Active</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.875rem' }}>
                      <input
                        type="radio"
                        name="status"
                        value="inactive"
                        checked={status === 'inactive'}
                        onChange={() => {
                          setStatus('inactive');
                          setIsDirty(true);
                        }}
                      />
                      <span style={{ fontWeight: 600, color: '#64748b' }}>Inactive</span>
                    </label>
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.35rem', display: 'block' }}>
                    {status === 'active'
                      ? 'Active roles grant their permissions to assigned users.'
                      : 'Inactive roles do NOT grant permissions, even if assigned to users.'}
                  </span>
                </div>

                <div>
                  <label className="form-label" style={{ marginBottom: '0.35rem' }}>Company Scope</label>
                  <div style={{ fontSize: '0.85rem', color: '#1e293b', fontWeight: 600, marginTop: '0.25rem' }}>
                    {selectedCompany ? selectedCompany.name : 'Global / Multi-Company Role'}
                  </div>
                  <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.35rem', display: 'block' }}>
                    {selectedCompany
                      ? 'This custom role is scoped to the active company workspace.'
                      : 'Applicable across all authorized companies.'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ================= STEP 2: MODULE & ACTION PERMISSIONS ================= */}
          {currentStep === 2 && (
            <div>
              {/* Permission Matrix Controls */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  marginBottom: '1rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: '2.4rem', height: '36px', fontSize: '0.85rem' }}
                    placeholder="Search permissions or modules..."
                    value={permissionSearch}
                    onChange={(e) => setPermissionSearch(e.target.value)}
                  />
                  <Search
                    size={15}
                    color="#94a3b8"
                    style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)' }}
                  />
                  {permissionSearch && (
                    <button
                      type="button"
                      onClick={() => setPermissionSearch('')}
                      style={{
                        position: 'absolute',
                        right: '0.6rem',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        background: 'none',
                        border: 'none',
                        color: '#94a3b8',
                        cursor: 'pointer',
                      }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                    onClick={selectAllPermissionsGlobal}
                  >
                    <CheckSquare size={14} /> Select All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                    onClick={clearAllPermissionsGlobal}
                  >
                    <Square size={14} /> Clear All
                  </button>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      color: '#475569',
                      marginLeft: '0.25rem',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={showSelectedOnly}
                      onChange={(e) => setShowSelectedOnly(e.target.checked)}
                    />
                    <span>Selected Only</span>
                  </label>
                </div>
              </div>

              {/* Selected Count Indicator */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '0.45rem 0.75rem',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '6px',
                  marginBottom: '1rem',
                  fontSize: '0.8rem',
                  color: '#1e40af',
                }}
              >
                <span>
                  <strong>{selectedPermissions.length}</strong> of{' '}
                  <strong>{ALL_REGISTERED_PERMISSIONS.length}</strong> total system permissions granted
                </span>
                <span style={{ fontSize: '0.75rem', color: '#3b82f6' }}>
                  Selecting View does not automatically grant Create / Edit / Delete
                </span>
              </div>

              {/* Module Accordions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {filteredModules.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                    No permissions match your filter.
                  </div>
                ) : (
                  filteredModules.map((module) => {
                    const isExpanded = !!expandedModules[module.id];
                    const selectedInModule = module.permissions.filter((p) =>
                      selectedPermissions.includes(p.id)
                    ).length;
                    const allInModuleSelected =
                      selectedInModule === module.permissions.length && module.permissions.length > 0;

                    return (
                      <div
                        key={module.id}
                        style={{
                          border: '1px solid #e2e8f0',
                          borderRadius: '6px',
                          overflow: 'hidden',
                          backgroundColor: '#ffffff',
                        }}
                      >
                        {/* Module Accordion Header */}
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.65rem 0.85rem',
                            backgroundColor: selectedInModule > 0 ? '#f8fafc' : '#ffffff',
                            cursor: 'pointer',
                            borderBottom: isExpanded ? '1px solid #e2e8f0' : 'none',
                          }}
                          onClick={() => toggleModuleAccordion(module.id)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            {isExpanded ? (
                              <ChevronDown size={16} color="#64748b" />
                            ) : (
                              <ChevronRight size={16} color="#64748b" />
                            )}
                            <div>
                              <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>
                                {module.name}
                              </span>
                              <span style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '0.5rem' }}>
                                ({selectedInModule} / {module.permissions.length} selected)
                              </span>
                            </div>
                          </div>

                          <div
                            style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.2rem 0.5rem', fontSize: '0.725rem' }}
                              onClick={() => selectAllPermissionsInModule(module.permissions)}
                            >
                              Select All
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              style={{ padding: '0.2rem 0.5rem', fontSize: '0.725rem' }}
                              onClick={() => clearAllPermissionsInModule(module.permissions)}
                            >
                              Clear
                            </button>
                          </div>
                        </div>

                        {/* Module Permissions Grid */}
                        {isExpanded && (
                          <div
                            style={{
                              padding: '0.75rem',
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                              gap: '0.5rem',
                              backgroundColor: '#ffffff',
                            }}
                          >
                            {module.visiblePermissions.map((perm) => {
                              const isChecked = selectedPermissions.includes(perm.id);
                              // Privilege delegation check: non-super admin cannot delegate what they do not have
                              const isDelegatable =
                                isSuperAdmin || (currentUser?.permissions || []).includes(perm.id);

                              return (
                                <label
                                  key={perm.id}
                                  style={{
                                    display: 'flex',
                                    alignItems: 'flex-start',
                                    gap: '0.5rem',
                                    padding: '0.5rem',
                                    borderRadius: '6px',
                                    border: `1px solid ${isChecked ? '#bfdbfe' : '#e2e8f0'}`,
                                    backgroundColor: isChecked ? '#eff6ff' : isDelegatable ? '#ffffff' : '#f8fafc',
                                    cursor: isDelegatable ? 'pointer' : 'not-allowed',
                                    opacity: isDelegatable ? 1 : 0.6,
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    disabled={!isDelegatable}
                                    onChange={() => togglePermission(perm.id)}
                                    style={{ marginTop: '0.2rem' }}
                                  />
                                  <div style={{ flex: 1 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                      <span
                                        style={{
                                          fontSize: '0.825rem',
                                          fontWeight: 600,
                                          color: isChecked ? '#1e3a8a' : '#334155',
                                        }}
                                      >
                                        {perm.name}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: '0.675rem',
                                          fontWeight: 700,
                                          padding: '0.1rem 0.35rem',
                                          borderRadius: '3px',
                                          backgroundColor: '#f1f5f9',
                                          color: '#475569',
                                        }}
                                      >
                                        {perm.action}
                                      </span>
                                    </div>
                                    <code style={{ fontSize: '0.7rem', color: '#64748b', display: 'block', marginTop: '0.15rem' }}>
                                      {perm.id}
                                    </code>
                                    {!isDelegatable && (
                                      <span style={{ fontSize: '0.68rem', color: '#b91c1c', display: 'flex', alignItems: 'center', gap: '0.2rem', marginTop: '0.2rem' }}>
                                        <Lock size={10} /> Not in your permission profile
                                      </span>
                                    )}
                                  </div>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ================= STEP 3: ASSIGN USERS ================= */}
          {currentStep === 3 && (
            <div>
              {/* Selected Users Chips Bar */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  padding: '0.75rem',
                  backgroundColor: '#f8fafc',
                  marginBottom: '1rem',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0f172a' }}>
                    Selected Users ({selectedUserIds.length})
                  </span>
                  {selectedUserIds.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                      onClick={clearSelectedUsers}
                    >
                      Clear Selection
                    </button>
                  )}
                </div>

                {selectedUserObjects.length === 0 ? (
                  <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                    No users selected yet. Select users below to assign them this role.
                  </span>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', maxHeight: '100px', overflowY: 'auto' }}>
                    {selectedUserObjects.map((u) => (
                      <span
                        key={u._id}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          backgroundColor: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '16px',
                          padding: '0.2rem 0.55rem',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: '#1e293b',
                        }}
                      >
                        <span>{u.name}</span>
                        <button
                          type="button"
                          onClick={() => toggleUserAssignment(u._id)}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            cursor: 'pointer',
                            color: '#94a3b8',
                            display: 'flex',
                          }}
                        >
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* User Search & Filter */}
              <div
                style={{
                  display: 'flex',
                  gap: '0.75rem',
                  alignItems: 'center',
                  marginBottom: '0.85rem',
                }}
              >
                <div style={{ position: 'relative', flex: 1 }}>
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: '2.4rem', height: '36px', fontSize: '0.85rem' }}
                    placeholder="Search users by name or email..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                  />
                  <Search
                    size={15}
                    color="#94a3b8"
                    style={{ position: 'absolute', left: '0.8rem', top: '50%', transform: 'translateY(-50%)' }}
                  />
                </div>

                <select
                  className="form-select"
                  style={{ width: '150px', height: '36px', fontSize: '0.85rem' }}
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value)}
                >
                  <option value="">All Statuses</option>
                  <option value="active">Active Only</option>
                  <option value="disabled">Disabled Only</option>
                </select>

                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                  onClick={() => selectAllFilteredUsers(filteredUsers)}
                >
                  Select All Filtered ({filteredUsers.length})
                </button>
              </div>

              {/* User Picker List */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  maxHeight: '260px',
                  overflowY: 'auto',
                }}
              >
                {filteredUsers.length === 0 ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                    No users found matching your criteria.
                  </div>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelected = selectedUserIds.includes(u._id);
                    const isDisabled = u.status === 'disabled';

                    return (
                      <div
                        key={u._id}
                        onClick={() => toggleUserAssignment(u._id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.55rem 0.85rem',
                          borderBottom: '1px solid #f1f5f9',
                          backgroundColor: isSelected ? '#eff6ff' : '#ffffff',
                          cursor: 'pointer',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => {}}
                            onClick={(e) => e.stopPropagation()}
                          />
                          <div className="user-avatar" style={{ width: '28px', height: '28px', fontSize: '0.75rem' }}>
                            {u.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#0f172a' }}>{u.name}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{u.email}</div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap' }}>
                            {(u.roles || []).map((r) => (
                              <span
                                key={r._id || r}
                                style={{
                                  fontSize: '0.68rem',
                                  padding: '0.1rem 0.35rem',
                                  borderRadius: '3px',
                                  backgroundColor: '#f1f5f9',
                                  color: '#475569',
                                  fontWeight: 600,
                                }}
                              >
                                {r.name || 'Role'}
                              </span>
                            ))}
                          </div>
                          <Badge status={u.status} />
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* ================= STEP 4: REVIEW & SAVE ================= */}
          {currentStep === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Summary Card */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1.25rem',
                  backgroundColor: '#f8fafc',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ShieldCheck size={22} color="#2563eb" />
                    <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>{name || 'Untitled Role'}</h3>
                  </div>
                  <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        padding: '0.2rem 0.5rem',
                        borderRadius: '4px',
                        backgroundColor: '#f5f3ff',
                        color: '#6d28d9',
                        border: '1px solid #ddd6fe',
                      }}
                    >
                      CUSTOM ROLE
                    </span>
                    <Badge status={status} />
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b', marginBottom: '0.85rem' }}>
                  {description || 'No description provided.'}
                </p>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem', fontSize: '0.8rem' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Permissions Granted:</span>{' '}
                    <strong>{selectedPermissions.length} permissions</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Assigned Staff:</span>{' '}
                    <strong>{selectedUserIds.length} users</strong>
                  </div>
                </div>
              </div>

              {/* Permissions Breakdown Preview */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1rem',
                  backgroundColor: '#ffffff',
                }}
              >
                <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem', fontWeight: 700, color: '#334155' }}>
                  Module Permissions Summary
                </h4>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {PERMISSION_MODULES.map((m) => {
                    const count = m.permissions.filter((p) => selectedPermissions.includes(p.id)).length;
                    if (count === 0) return null;
                    return (
                      <span
                        key={m.id}
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.25rem 0.55rem',
                          borderRadius: '4px',
                          backgroundColor: '#f1f5f9',
                          border: '1px solid #e2e8f0',
                          color: '#1e293b',
                        }}
                      >
                        <strong>{m.name}:</strong> {count}
                      </span>
                    );
                  })}
                </div>
              </div>

              {/* Assigned Users Preview */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1rem',
                  backgroundColor: '#ffffff',
                }}
              >
                <h4 style={{ margin: '0 0 0.5rem 0', fontSize: '0.85rem', fontWeight: 700, color: '#334155' }}>
                  Assigned Users ({selectedUserObjects.length})
                </h4>
                {selectedUserObjects.length === 0 ? (
                  <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                    No users are currently assigned to this role.
                  </span>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                    {selectedUserObjects.map((u) => (
                      <span
                        key={u._id}
                        style={{
                          fontSize: '0.78rem',
                          padding: '0.2rem 0.55rem',
                          borderRadius: '16px',
                          backgroundColor: '#eff6ff',
                          color: '#1e40af',
                          fontWeight: 600,
                        }}
                      >
                        {u.name} ({u.email})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div
          className="modal-footer"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '0.85rem 1.5rem',
          }}
        >
          <div>
            {currentStep > 1 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePrev}
                disabled={saving}
              >
                Previous
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={handleRequestClose}
              disabled={saving}
            >
              Cancel
            </button>

            {currentStep < 4 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNext}
              >
                Next <ChevronRight size={15} />
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? (
                  <span className="loading-spinner" />
                ) : isEditing ? (
                  'Save Role Changes'
                ) : (
                  'Save & Create Role'
                )}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
