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

export default function UserFormModal({ isOpen, onClose, user, onSuccess }) {
  const isEditing = !!user;
  const { companies, selectedCompany } = useCompany();
  const { isSuperAdmin } = useAuth();
  const { settings } = useSystemSettings();
  const minPwdLen = settings?.security?.enforcePasswordMinLength || 8;

  // Form Fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [status, setStatus] = useState('active');
  const [selectedRoleId, setSelectedRoleId] = useState('');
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
          const list = isSuperAdmin ? rawList : rawList.filter((r) => r.key !== 'super_admin');
          setRoles(list);

          if (user) {
            setName(user.name || '');
            setEmail(user.email || '');
            setPassword('');
            setStatus(user.status || 'active');

            // Find role ID from user.roles
            const currentRole = (user.roles || [])[0];
            const currentRoleId =
              typeof currentRole === 'object' && currentRole !== null
                ? currentRole._id
                : currentRole;

            if (currentRoleId) {
              setSelectedRoleId(currentRoleId);
            } else if (list.length > 0) {
              const defaultRole = list.find((r) => r.key === 'viewer' && r.status === 'active') || list[0];
              setSelectedRoleId(defaultRole?._id || '');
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
            setPassword('');
            setStatus('active');
            const defaultRole = list.find((r) => r.key === 'viewer' && r.status === 'active') || list[0];
            setSelectedRoleId(defaultRole?._id || '');
            setAllBranchesAccess(false);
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

      // Load branches for target company
      if (targetCompanyId) {
        setLoadingBranches(true);
        branchesApi
          .listByCompany(targetCompanyId)
          .then((res) => {
            setAvailableBranches(res.branches || []);
          })
          .catch((err) => {
            console.warn('Failed to load branches for company:', err.message);
          })
          .finally(() => {
            setLoadingBranches(false);
          });
      } else {
        setAvailableBranches([]);
      }
    }
  }, [isOpen, user, targetCompanyId, isSuperAdmin]);

  // Selected role metadata
  const selectedRole = useMemo(() => {
    return roles.find((r) => r._id === selectedRoleId) || null;
  }, [roles, selectedRoleId]);

  const validate = () => {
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

    if (!selectedRoleId) {
      errors.role = 'Please assign a role to the user.';
    }

    const pickedRole = roles.find((r) => r._id === selectedRoleId);
    if (!targetCompanyId && pickedRole?.key !== 'super_admin') {
      errors.company = 'Please assign a company for this user.';
    }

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
        roles: selectedRoleId ? [selectedRoleId] : [],
        status,
        assignedCompanies: effectiveCompId ? [effectiveCompId] : [],
        allBranchesAccess: Boolean(allBranchesAccess),
        assignedBranches: allBranchesAccess ? [] : assignedBranches,
        defaultBranch: defaultBranch || null,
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
      <form onSubmit={handleSubmit}>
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

          {/* Full Name */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <UserIcon size={15} color="#475569" /> Full Name <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              type="text"
              className={`form-input ${validationErrors.name ? 'is-invalid' : ''}`}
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
              className={`form-input ${validationErrors.email ? 'is-invalid' : ''}`}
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

          {/* Password */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Lock size={15} color="#475569" /> Password{' '}
              {!isEditing && <span style={{ color: '#dc2626' }}>*</span>}
            </label>
            <input
              type="password"
              className={`form-input ${validationErrors.password ? 'is-invalid' : ''}`}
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

          {/* Assigned Role */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <ShieldCheck size={15} color="#2563eb" /> Assigned Role <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              className={`form-select ${validationErrors.role ? 'is-invalid' : ''}`}
              value={selectedRoleId}
              onChange={(e) => {
                setSelectedRoleId(e.target.value);
                if (validationErrors.role) setValidationErrors((prev) => ({ ...prev, role: null }));
              }}
              disabled={loadingRoles}
              style={{ width: '100%', fontSize: '0.9rem' }}
            >
              <option value="">-- Select a Role --</option>
              {roles.map((r) => (
                <option key={r._id} value={r._id} disabled={r.status === 'inactive'}>
                  {r.name} {r.status === 'inactive' ? '(Inactive)' : ''} {r.isSystem ? '★ System' : ''}
                </option>
              ))}
            </select>
            {validationErrors.role && (
              <span style={{ color: '#dc2626', fontSize: '0.78rem', marginTop: '0.25rem', display: 'block' }}>
                {validationErrors.role}
              </span>
            )}

            {/* Selected Role Summary Preview */}
            {selectedRole && (
              <div
                style={{
                  marginTop: '0.65rem',
                  padding: '0.75rem 0.9rem',
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.3rem' }}>
                  <span style={{ fontWeight: 600, color: '#0f172a' }}>{selectedRole.name}</span>
                  <span
                    style={{
                      padding: '0.15rem 0.45rem',
                      borderRadius: '4px',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      backgroundColor: selectedRole.status === 'active' ? '#dcfce7' : '#fee2e2',
                      color: selectedRole.status === 'active' ? '#16a34a' : '#b91c1c',
                    }}
                  >
                    {selectedRole.status === 'active' ? 'Active Role' : 'Inactive Role'}
                  </span>
                </div>
                <p style={{ margin: 0, color: '#475569', lineHeight: 1.4 }}>
                  {selectedRole.description || 'Standard role permissions.'}
                </p>
                <div style={{ marginTop: '0.45rem', display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#2563eb', fontSize: '0.75rem' }}>
                  <Info size={13} />
                  <span>
                    Permissions are managed in <strong>Role & Permission Management</strong>. Users inherit permissions from their assigned role.
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Account Status */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
            <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.4rem', display: 'block' }}>
              Account Status
            </label>
            <div style={{ display: 'flex', gap: '1.25rem' }}>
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

          {/* Branch Authorization Scope */}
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
              <GitBranch size={15} color="#4f46e5" /> Branch Authorization & Scope
            </label>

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

            {!allBranchesAccess && (
              <div style={{ marginTop: '0.5rem', borderTop: '1px solid #e2e8f0', paddingTop: '0.75rem' }}>
                <span
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: '#334155',
                    display: 'block',
                    marginBottom: '0.4rem',
                  }}
                >
                  Assigned Operational Branches:
                </span>
                {loadingBranches ? (
                  <span style={{ fontSize: '0.8rem', color: '#64748b' }}>Loading company branches...</span>
                ) : availableBranches.length === 0 ? (
                  <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
                    No branches configured for this company.
                  </span>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.75rem' }}>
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
                                setAssignedBranches((prev) => [...prev, b._id]);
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
                )}

                {/* Default Branch Selection */}
                {assignedBranches.length > 0 && (
                  <div style={{ marginTop: '0.6rem' }}>
                    <label
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        color: '#475569',
                        display: 'block',
                        marginBottom: '0.25rem',
                      }}
                    >
                      Default Branch on Login:
                    </label>
                    <select
                      className="form-select"
                      value={defaultBranch}
                      onChange={(e) => setDefaultBranch(e.target.value)}
                      style={{ fontSize: '0.82rem', width: '100%', padding: '0.35rem 0.6rem' }}
                    >
                      <option value="">-- No Default Branch --</option>
                      {availableBranches
                        .filter((b) => assignedBranches.includes(b._id))
                        .map((b) => (
                          <option key={b._id} value={b._id}>
                            {b.name} ({b.code})
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Company Scope Context */}
          <div className="form-group" style={{ marginBottom: '1.1rem' }}>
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
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Saving...' : isEditing ? 'Update User' : 'Create User'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
