import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../components/common/Modal.jsx';
import { usersApi } from '../api/users.js';
import { rolesApi } from '../api/roles.js';
import { branchesApi } from '../api/branches.js';
import { useCompany } from '../context/CompanyContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useSystemSettings } from '../context/SystemSettingsContext.jsx';
import {
  Shield,
  ShieldCheck,
  User as UserIcon,
  Mail,
  Lock,
  Building2,
  GitBranch,
  CheckCircle,
  AlertTriangle,
  Info,
} from 'lucide-react';
import StepperForm, { FormReview, FormStep, StepperActions } from '../components/common/StepperForm.jsx';

const USER_STEPS = [
  { id: 'identity', title: 'User Details', subtitle: 'Name, email, password' },
  { id: 'roles', title: 'Roles & Access', subtitle: 'Role, scope, status' },
  { id: 'company', title: 'Company & Branch', subtitle: 'Where they can work' },
  { id: 'review', title: 'Review & Save', subtitle: 'Check and save' },
];

export default function UserFormModal({ isOpen, onClose, user, onSuccess }) {
  const isEditing = !!user;
  const { companies, selectedCompany } = useCompany();
  const { user: currentAuthUser, isSuperAdmin } = useAuth();
  const canGrantAllBranches =
    isSuperAdmin || Boolean(currentAuthUser?.canAccessAllBranches || currentAuthUser?.allBranchesAccess);
  const { settings } = useSystemSettings();
  const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;

  // Form Fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [department, setDepartment] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('active');
  const [selectedRoleIds, setSelectedRoleIds] = useState([]);
  const [dataAccessScope, setDataAccessScope] = useState('role_default');
  const [reason, setReason] = useState('');
  const [targetCompanyId, setTargetCompanyId] = useState('');

  // Branch Access Fields
  const [allBranchesAccess, setAllBranchesAccess] = useState(false);
  const [assignedBranches, setAssignedBranches] = useState([]);
  const [defaultBranch, setDefaultBranch] = useState('');
  const [availableBranches, setAvailableBranches] = useState([]);
  const [loadingBranches, setLoadingBranches] = useState(false);

  // Available Roles
  const [roles, setRoles] = useState([]);
  const [loadingRoles, setLoadingRoles] = useState(false);

  // Submission State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState({});

  // Initialize targetCompanyId when modal opens
  useEffect(() => {
    if (isOpen) {
      const userFirstCompany =
        user?.assignedCompanies?.[0]?._id || user?.assignedCompanies?.[0] || '';
      const resolvedComp = isSuperAdmin
        ? userFirstCompany || selectedCompany?._id || ''
        : selectedCompany?._id || userFirstCompany || '';
      setTargetCompanyId(resolvedComp ? String(resolvedComp) : '');
    }
  }, [isOpen, user, selectedCompany?._id, isSuperAdmin]);

  // Fetch active roles & branches when modal opens or target company changes
  useEffect(() => {
    if (isOpen) {
      setLoadingRoles(true);
      setError('');
      setValidationErrors({});

      const roleQuery = targetCompanyId ? { companyId: targetCompanyId } : {};
      rolesApi
        .list(roleQuery)
        .then((res) => {
          const rawList = res.roles || [];
          const isEditingCanonicalSuper =
            Boolean(user) && String(user.email || '').trim().toLowerCase() === 'admin@fids.local';
          const list = isSuperAdmin
            ? rawList.filter(
                (r) =>
                  (r.key === 'super_admin' && isEditingCanonicalSuper) ||
                  r.key === 'company_admin' ||
                  r.key?.endsWith('_company_admin') ||
                  r.code === 'COMP_ADMIN'
              )
            : rawList.filter((r) => r.key !== 'super_admin');
          setRoles(list);

          if (user) {
            setName(user.name || '');
            setEmail(user.email || '');
            setEmployeeCode(user.employeeCode || '');
            setDepartment(user.department || '');
            setPassword('');
            setStatus(user.status || 'active');
            setDataAccessScope(user.dataAccessScope || 'role_default');
            setReason('');

            const existingRoleIds = (user.roles || [])
              .map((r) => (typeof r === 'object' && r !== null ? r._id : r))
              .filter(Boolean);

            if (existingRoleIds.length > 0) {
              setSelectedRoleIds(existingRoleIds);
            } else if (list.length > 0) {
              const defaultRole = isSuperAdmin
                ? list.find((r) => r.code === 'COMP_ADMIN' || r.key?.endsWith('_company_admin')) || list[0]
                : list.find((r) => !r.isSystem && r.status === 'active') || list[0];
              setSelectedRoleIds(defaultRole?._id ? [defaultRole._id] : []);
            } else {
              setSelectedRoleIds([]);
            }

            // Branch fields from existing user
            setAllBranchesAccess(Boolean(user.allBranchesAccess));
            const userBranches = (user.assignedBranches || []).map((b) => (typeof b === 'object' && b !== null ? b._id : b));
            setAssignedBranches(userBranches);
            setDefaultBranch(typeof user.defaultBranch === 'object' && user.defaultBranch !== null ? user.defaultBranch._id : user.defaultBranch || '');
          } else {
            // New user defaults
            setName('');
            setEmail('');
            setEmployeeCode('');
            setDepartment('');
            setPassword('');
            setStatus('active');
            setDataAccessScope('role_default');
            setReason('');
            const defaultRole = isSuperAdmin
              ? list.find((r) => r.code === 'COMP_ADMIN' || r.key?.endsWith('_company_admin')) || list[0]
              : list.find((r) => !r.isSystem && r.status === 'active') || list[0];
            setSelectedRoleIds(defaultRole?._id ? [defaultRole._id] : []);
            setAllBranchesAccess(isSuperAdmin && defaultRole?.code === 'COMP_ADMIN');
            setAssignedBranches([]);
            setDefaultBranch('');
          }
        })
        .catch((err) => {
          setError(`Failed to load roles: ${err.message}`);
        })
        .finally(() => {
          setLoadingRoles(false);
        });

      // Load branches for target company (Company Admin / operational staff only; Super Admin is restricted from company branch ops)
      if (targetCompanyId && !isSuperAdmin) {
        setLoadingBranches(true);
        branchesApi
          .listByCompany(targetCompanyId, { forAssignment: 'true' })
          .then((res) => {
            setAvailableBranches(res.branches || []);
          })
          .catch((err) => {
            console.warn('Failed to load branches for company:', err.message);
            setAvailableBranches([]);
          })
          .finally(() => {
            setLoadingBranches(false);
          });
      } else {
        setAvailableBranches([]);
      }
    }
  }, [isOpen, user, targetCompanyId, isSuperAdmin]);

  // Selected roles metadata & deterministic permission union preview
  const selectedRolesList = useMemo(() => {
    return roles.filter((r) => selectedRoleIds.includes(r._id));
  }, [roles, selectedRoleIds]);

  const isTargetSuperAdmin = useMemo(() => {
    return selectedRolesList.some((r) => r.key === 'super_admin');
  }, [selectedRolesList]);

  const aggregatedPermsCount = useMemo(() => {
    const union = new Set();
    selectedRolesList.forEach((r) => {
      if (r.status !== 'inactive') {
        (r.permissions || []).forEach((p) => union.add(p));
      }
    });
    return union.size;
  }, [selectedRolesList]);

  const collectErrors = () => {
    const errors = {};
    if (!name.trim()) errors.name = 'Full name is required.';
    if (!email.trim()) {
      errors.email = 'Email address is required.';
    } else if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      errors.email = 'Please enter a valid email address.';
    }

    if (!isEditing) {
      if (!password) {
        errors.password = 'Password is required for new user.';
      } else if (password.length < minPwdLen) {
        errors.password = `Password must be at least ${minPwdLen} characters long.`;
      }
    } else if (password && password.length < minPwdLen) {
      errors.password = `Password must be at least ${minPwdLen} characters long.`;
    }

    if (selectedRoleIds.length === 0) {
      errors.role = 'Please assign at least one role to the user.';
    }

    const pickedSuper = selectedRolesList.some((r) => r.key === 'super_admin');
    if (!targetCompanyId && !pickedSuper) {
      errors.company = 'Please assign a company for this user.';
    }

    return errors;
  };

  const validate = () => {
    const errors = collectErrors();
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!validate()) return;

    setLoading(true);
    try {
      const effectiveCompId = targetCompanyId || selectedCompany?._id || null;
      const payload = {
        name: name.trim(),
        email: email.trim().toLowerCase(),
        employeeCode: employeeCode.trim(),
        department: department.trim(),
        dataAccessScope,
        roles: selectedRoleIds,
        status,
        assignedCompanies: effectiveCompId ? [effectiveCompId] : [],
        allBranchesAccess: Boolean(allBranchesAccess),
        assignedBranches: allBranchesAccess ? [] : assignedBranches,
        defaultBranch: defaultBranch || null,
        reason: reason.trim(),
      };

      if (password) {
        payload.password = password;
      }

      if (isEditing) {
        await usersApi.update(user._id, payload);
      } else {
        await usersApi.create(payload);
      }

      onSuccess();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save user.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit User — ${user?.name}` : 'Create New User'}
      maxWidth="600px"
    >
      <StepperForm steps={USER_STEPS} getErrors={collectErrors} onErrors={setValidationErrors} onSubmit={handleSubmit}>
        <div className="modal-body" style={{ padding: '1.25rem 1.5rem', maxHeight: '78vh', overflowY: 'auto' }}>
          {error && (
            <div
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: '6px',
                color: '#b91c1c',
                fontSize: '0.85rem',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          )}

          <FormStep id="identity">
          {/* Full Name */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <UserIcon size={15} color="#475569" /> Full Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              data-field="name" className={`form-input ${validationErrors.name ? 'is-invalid' : ''}`}
              placeholder="e.g. Rahul Sharma"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (validationErrors.name) setValidationErrors((prev) => ({ ...prev, name: null }));
              }}
              required
            />
            {validationErrors.name && (
              <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                {validationErrors.name}
              </span>
            )}
          </div>

          {/* Email / Username */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Mail size={15} color="#475569" /> Email Address (Username) <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="email"
              data-field="email" className={`form-input ${validationErrors.email ? 'is-invalid' : ''}`}
              placeholder="e.g. rahul.sharma@example.com"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (validationErrors.email) setValidationErrors((prev) => ({ ...prev, email: null }));
              }}
              required
            />
            {validationErrors.email && (
              <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                {validationErrors.email}
              </span>
            )}
          </div>

          {/* Employee Code & Department */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginBottom: '1.1rem' }}>
            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>
                Employee Code
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. EMP-1042"
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                style={{ fontFamily: 'monospace' }}
              />
            </div>
            <div>
              <label className="form-label" style={{ fontWeight: 600 }}>
                Department
              </label>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. Finance & Accounts"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
              />
            </div>
          </div>

          {/* Password */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Lock size={15} color="#475569" /> Password{' '}
              {!isEditing && <span style={{ color: '#dc2626' }}>*</span>}
            </label>
            <input
              type="password"
              data-field="password" className={`form-input ${validationErrors.password ? 'is-invalid' : ''}`}
              placeholder={isEditing ? 'Leave blank to retain current password' : 'At least 8 characters'}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (validationErrors.password) setValidationErrors((prev) => ({ ...prev, password: null }));
              }}
              autoComplete="new-password"
            />
            {validationErrors.password ? (
              <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                {validationErrors.password}
              </span>
            ) : isEditing ? (
              <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem', display: 'block' }}>
                Only enter a new password if you want to change it.
              </span>
            ) : (
              <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem', display: 'block' }}>
                Must be at least 8 characters with letters and numbers.
              </span>
            )}
          </div>
          </FormStep>

          <FormStep id="roles">
          {/* Assigned Roles (Multi-Role Aggregation) */}
          <div data-field="role" data-review-checked className="form-group" style={{ marginBottom: '1.1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
              <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem', margin: 0 }}>
                <ShieldCheck size={15} color="#2563eb" /> Assigned Roles <span style={{ color: '#dc2626' }}>*</span>
              </label>
              {selectedRoleIds.length > 0 && (
                <span style={{ fontSize: '0.73rem', fontWeight: 700, color: '#1d4ed8', backgroundColor: '#eff6ff', padding: '1px 7px', borderRadius: '9999px' }}>
                  {selectedRoleIds.length} Role(s) • {aggregatedPermsCount} Effective Perms
                </span>
              )}
            </div>

            {loadingRoles ? (
              <div style={{ fontSize: '0.82rem', color: '#64748b' }}>Loading company roles...</div>
            ) : (
              <div
                style={{
                  border: `1px solid ${validationErrors.role ? '#fca5a5' : '#e2e8f0'}`,
                  borderRadius: '6px',
                  padding: '0.6rem',
                  backgroundColor: '#ffffff',
                  maxHeight: '175px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.35rem',
                }}
              >
                {roles.map((r) => {
                  const checked = selectedRoleIds.includes(r._id);
                  const disabled = r.status === 'inactive' && !checked;
                  return (
                    <label
                      key={r._id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.5rem',
                        padding: '0.38rem 0.6rem',
                        borderRadius: '5px',
                        border: `1px solid ${checked ? '#bfdbfe' : '#f1f5f9'}`,
                        backgroundColor: checked ? '#eff6ff' : '#f8fafc',
                        cursor: disabled ? 'not-allowed' : 'pointer',
                        opacity: disabled ? 0.6 : 1,
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.82rem', fontWeight: 600, color: '#0f172a' }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={disabled}
                          onChange={(e) => {
                            if (validationErrors.role) setValidationErrors((prev) => ({ ...prev, role: null }));
                            if (e.target.checked) {
                              setSelectedRoleIds((prev) => [...prev, r._id]);
                            } else {
                              setSelectedRoleIds((prev) => prev.filter((id) => id !== r._id));
                            }
                          }}
                          style={{ accentColor: '#2563eb' }}
                        />
                        {r.name}
                        {r.code && (
                          <code style={{ fontSize: '0.68rem', color: '#475569' }}>[{r.code}]</code>
                        )}
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.7rem' }}>
                        <span style={{ color: '#64748b' }}>{(r.permissions || []).length} perms</span>
                        {r.isSystem && (
                          <span style={{ color: '#1d4ed8', fontWeight: 700 }}>★ System</span>
                        )}
                        {r.status === 'inactive' && (
                          <span style={{ color: '#dc2626', fontWeight: 700 }}>(Inactive)</span>
                        )}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            {validationErrors.role && (
              <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                {validationErrors.role}
              </span>
            )}
          </div>

          {/* Data Access Scope Override */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600 }}>
              Data Access Scope Override
            </label>
            <select
              className="form-select"
              value={dataAccessScope}
              onChange={(e) => setDataAccessScope(e.target.value)}
            >
              <option value="role_default">Inherit from Assigned Role(s)</option>
              <option value="own_records">Own Records Only</option>
              <option value="assigned_records">Assigned Records</option>
              <option value="own_branch">Own Branch</option>
              <option value="selected_branches">Selected Branches</option>
              {canGrantAllBranches && (
                <option value="all_branches">All Branches (Consolidated)</option>
              )}
            </select>
          </div>

          {/* Account Status */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.4rem', display: 'block' }}>
              Account Status
            </label>
            <div data-field-label="Account Status" style={{ display: 'flex', gap: '1.25rem' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.85rem' }}>
                <input
                  type="radio"
                  name="status"
                  value="active"
                  checked={status === 'active'}
                  onChange={() => setStatus('active')}
                />
                <span style={{ fontWeight: 500, color: '#16a34a' }}>Active (Can login to ERP)</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', cursor: 'pointer', fontSize: '0.85rem' }}>
                <input
                  type="radio"
                  name="status"
                  value="disabled"
                  checked={status === 'disabled'}
                  onChange={() => setStatus('disabled')}
                />
                <span style={{ fontWeight: 500, color: '#dc2626' }}>Disabled (Access blocked)</span>
              </label>
            </div>
          </div>
          </FormStep>

          <FormStep id="company">
          {/* Company Scope Context (Placed before Branch Assignment so Company -> Branches flow is clear) */}
          <div data-field="company" className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Building2 size={15} color="#2563eb" /> Assigned Company
            </label>
            {isSuperAdmin ? (
              <select
                className={`form-select ${validationErrors.company ? 'is-invalid' : ''}`}
                value={targetCompanyId}
                onChange={(e) => {
                  setTargetCompanyId(e.target.value);
                  setAssignedBranches([]);
                  setDefaultBranch('');
                  if (validationErrors.company) setValidationErrors((prev) => ({ ...prev, company: null }));
                }}
              >
                <option value="">-- Global / No Specific Company (Super Admin only) --</option>
                {companies.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <div
                style={{
                  padding: '0.7rem 0.9rem',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontSize: '0.85rem',
                  color: '#1e40af',
                }}
              >
                <Building2 size={15} />
                <span>
                  Locked to Company:{' '}
                  <strong>
                    {companies.find((c) => c._id === targetCompanyId)?.name ||
                      selectedCompany?.name ||
                      'Assigned Company'}
                  </strong>
                </span>
              </div>
            )}
            {validationErrors.company && (
              <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                {validationErrors.company}
              </span>
            )}
          </div>

          {/* Branch Authorization Scope (Company Users Only; Super Admin is platform-only) */}
          {!isSuperAdmin && !isTargetSuperAdmin && (
            <div
              className="form-group"
              style={{
                marginBottom: '1.25rem',
                padding: '1rem',
                backgroundColor: '#f8fafc',
                borderRadius: '8px',
                border: '1px solid #e2e8f0',
              }}
            >
            <label
              className="form-label"
              style={{
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                marginBottom: '0.6rem',
              }}
            >
              <GitBranch size={15} color="#4f46e5" /> Branch Authorization &amp; Assignment
            </label>

            {canGrantAllBranches && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.5rem',
                  cursor: 'pointer',
                  marginBottom: '0.85rem',
                }}
              >
                <input
                  type="checkbox"
                  checked={allBranchesAccess}
                  onChange={(e) => setAllBranchesAccess(e.target.checked)}
                  style={{ marginTop: '0.2rem' }}
                />
                <div>
                  <span style={{ fontWeight: 600, fontSize: '0.85rem', color: '#1e1b4b' }}>
                    All Branches Access (Consolidated Admin View)
                  </span>
                  <span style={{ display: 'block', fontSize: '0.75rem', color: '#64748b', marginTop: '0.1rem' }}>
                    User can access and switch between all branches of this company, and access consolidated reporting.
                  </span>
                </div>
              </label>
            )}

            {!allBranchesAccess && (
              <div style={{ marginTop: '0.5rem', borderTop: canGrantAllBranches ? '1px solid #e2e8f0' : 'none', paddingTop: canGrantAllBranches ? '0.75rem' : 0 }}>
                {!targetCompanyId ? (
                  <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                    Select an Assigned Company above to load branches from Branch Master.
                  </span>
                ) : loadingBranches ? (
                  <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Loading company branches...</span>
                ) : availableBranches.length === 0 ? (
                  <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                    No branches exist under this company yet. Create branches in Branch Management first.
                  </span>
                ) : (
                  <>
                    <div style={{ marginBottom: '0.75rem' }}>
                      <label
                        htmlFor="user-default-branch-select"
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          color: '#334155',
                          display: 'block',
                          marginBottom: '0.3rem',
                        }}
                      >
                        Primary / Default Branch:
                      </label>
                      <select
                        id="user-default-branch-select"
                        className="form-select"
                        value={defaultBranch}
                        onChange={(e) => {
                          const nextBranchId = e.target.value;
                          setDefaultBranch(nextBranchId);
                          if (nextBranchId && !assignedBranches.includes(nextBranchId)) {
                            setAssignedBranches((prev) => [...prev, nextBranchId]);
                          }
                        }}
                        style={{ fontSize: '0.84rem', width: '100%', padding: '0.4rem 0.65rem' }}
                      >
                        <option value="">-- Select Primary / Default Branch --</option>
                        {availableBranches.map((b) => (
                          <option key={b._id} value={b._id}>
                            {b.name} ({b.code || 'BR'})
                          </option>
                        ))}
                      </select>
                    </div>

                    <span
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        color: '#334155',
                        display: 'block',
                        marginBottom: '0.35rem',
                      }}
                    >
                      Assigned Operational Branches ({assignedBranches.length} selected):
                    </span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      {availableBranches.map((b) => {
                        const isChecked = assignedBranches.includes(b._id);
                        return (
                          <label
                            key={b._id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              fontSize: '0.85rem',
                              cursor: 'pointer',
                              background: isChecked ? '#eef2ff' : '#ffffff',
                              padding: '0.35rem 0.6rem',
                              borderRadius: '4px',
                              border: `1px solid ${isChecked ? '#c7d2fe' : '#e2e8f0'}`,
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setAssignedBranches((prev) => (prev.includes(b._id) ? prev : [...prev, b._id]));
                                  if (!defaultBranch) {
                                    setDefaultBranch(b._id);
                                  }
                                } else {
                                  setAssignedBranches((prev) => prev.filter((id) => id !== b._id));
                                  if (defaultBranch === b._id) setDefaultBranch('');
                                }
                              }}
                            />
                            <span style={{ fontWeight: 500, color: isChecked ? '#3730a3' : '#334155' }}>
                              {b.name} <span style={{ color: '#64748b', fontSize: '0.78rem' }}>({b.code})</span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
            </div>
          )}

          <div className="form-group" style={{ marginBottom: '0.5rem' }}>
            <label className="form-label" style={{ fontWeight: 600 }}>
              Audit Change Note (Optional)
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="Reason for role or branch assignment changes..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          </FormStep>

          <FormStep id="review">
            <FormReview />
          </FormStep>
        </div>

        <div
          style={{
            padding: '0.85rem 1.5rem',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: '0.75rem',
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
            Cancel
          </button>
          <StepperActions disabled={loading}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? 'Saving...' : isEditing ? 'Update User' : 'Create User'}
            </button>
          </StepperActions>
        </div>
      </StepperForm>
    </Modal>
  );
}
