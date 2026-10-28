import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Modal from '../components/common/Modal.jsx';
import { usersApi } from '../api/users.js';
import { rolesApi } from '../api/roles.js';
import { useCompany } from '../context/CompanyContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import {
  Shield,
  ShieldCheck,
  Key,
  ChevronDown,
  ChevronRight,
  Info,
  Building2,
  Plus,
  X,
  Search,
  Check,
  ArrowLeft,
  ArrowRight,
  Edit2,
  User as UserIcon,
  RotateCcw,
  CheckSquare,
  Square,
  AlertTriangle,
  Sliders,
  CheckCircle,
  HelpCircle,
} from 'lucide-react';

export default function UserFormModal({ isOpen, onClose, user, onSuccess }) {
  const isEditing = !!user;
  const { selectedCompany } = useCompany();
  const { isSuperAdmin: currentUserIsSuperAdmin, hasPermission } = useAuth();

  // Stepper state: 1 = User Information, 2 = Role Assignment & Permissions, 3 = Review & Create
  const [currentStep, setCurrentStep] = useState(1);

  // Step 1: User Information Form State
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [status, setStatus] = useState('active');

  // Step 2: Role Assignment State
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [availableRoles, setAvailableRoles] = useState([]);
  const [modulesRegistry, setModulesRegistry] = useState([]);
  const [showMultiRole, setShowMultiRole] = useState(false);

  // User-Specific Permissions State (Set of granted permission keys, e.g. "ledgers.read")
  const [userPermissions, setUserPermissions] = useState(new Set());

  // Search & Filter controls for permissions table
  const [moduleSearch, setModuleSearch] = useState('');
  const [accessFilter, setAccessFilter] = useState('all'); // 'all', 'accessible', 'no_access', 'customized'

  // Final confirmation modal state
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Validation & Submission States
  const [stepErrors, setStepErrors] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Primary selected role (first in array)
  const primaryRoleId = selectedRoles[0] || '';

  // Calculate default permissions granted by the currently selected roles
  const roleDefaultPermissions = useMemo(() => {
    const activeSelectedRoles = availableRoles.filter(
      (r) => selectedRoles.includes(r._id) && r.status !== 'inactive'
    );

    const isSuperAdminRole = activeSelectedRoles.some((r) => r.key === 'super_admin');
    const defaults = new Set();

    if (isSuperAdminRole) {
      // Super admin role grants all module actions
      modulesRegistry.forEach((mod) => {
        (mod.actions || []).forEach((act) => {
          defaults.add(act.permissionKey);
        });
      });
    } else {
      for (const r of activeSelectedRoles) {
        for (const p of r.permissions || []) {
          defaults.add(p);
        }
      }
    }

    return defaults;
  }, [selectedRoles, availableRoles, modulesRegistry]);

  // Load database roles & permissions registry when modal opens
  useEffect(() => {
    if (isOpen) {
      setCurrentStep(1);
      setShowConfirmModal(false);
      setError('');
      setStepErrors({});
      setModuleSearch('');
      setAccessFilter('all');

      Promise.all([
        rolesApi.list().catch(() => ({ roles: [] })),
        rolesApi.getPermissionsRegistry().catch(() => ({ modules: [] })),
      ]).then(([rolesRes, regRes]) => {
        const rolesList = rolesRes.roles || [];
        const modulesList = regRes.modules || [];
        setAvailableRoles(rolesList);
        setModulesRegistry(modulesList);

        if (user) {
          setName(user.name || '');
          setEmail(user.email || '');
          setPassword('');
          setConfirmPassword('');
          setStatus(user.status || 'active');

          const initialRoles = (user.roles || []).map((r) => r._id || r);
          setSelectedRoles(initialRoles);
          setShowMultiRole(initialRoles.length > 1);

          // Calculate initial user permissions from roles and overrides
          const activeUserRoles = rolesList.filter((r) => initialRoles.includes(r._id) && r.status !== 'inactive');
          const isSuper = activeUserRoles.some((r) => r.key === 'super_admin');

          const initialPerms = new Set();
          if (isSuper) {
            modulesList.forEach((mod) => {
              (mod.actions || []).forEach((act) => initialPerms.add(act.permissionKey));
            });
          } else {
            activeUserRoles.forEach((r) => {
              (r.permissions || []).forEach((p) => initialPerms.add(p));
            });
          }

          // Apply user-specific overrides
          (user.permissionOverrides || []).forEach((override) => {
            if (typeof override === 'string') {
              if (override.startsWith('-')) {
                initialPerms.delete(override.slice(1).trim());
              } else {
                initialPerms.add(override.trim());
              }
            }
          });

          setUserPermissions(initialPerms);
        } else {
          setName('');
          setEmail('');
          setPassword('');
          setConfirmPassword('');
          setStatus('active');
          setSelectedRoles([]);
          setShowMultiRole(false);
          setUserPermissions(new Set());
        }
      });
    }
  }, [isOpen, user]);

  // When role selection changes during creation, initialize permissions from role defaults
  const handlePrimaryRoleChange = (e) => {
    const roleId = e.target.value;
    let nextRoles = [];
    if (roleId) {
      if (showMultiRole) {
        const others = selectedRoles.filter((id) => id !== roleId);
        nextRoles = [roleId, ...others];
      } else {
        nextRoles = [roleId];
      }
    }
    setSelectedRoles(nextRoles);

    // Compute new role defaults
    const activeRoles = availableRoles.filter((r) => nextRoles.includes(r._id) && r.status !== 'inactive');
    const isSuper = activeRoles.some((r) => r.key === 'super_admin');
    const newDefaults = new Set();
    if (isSuper) {
      modulesRegistry.forEach((mod) => {
        (mod.actions || []).forEach((act) => newDefaults.add(act.permissionKey));
      });
    } else {
      activeRoles.forEach((r) => {
        (r.permissions || []).forEach((p) => newDefaults.add(p));
      });
    }

    // Set user permissions to new defaults
    setUserPermissions(new Set(newDefaults));

    if (stepErrors.roles) {
      setStepErrors((prev) => ({ ...prev, roles: null }));
    }
  };

  const handleToggleAdditionalRole = (roleId) => {
    const nextRoles = selectedRoles.includes(roleId)
      ? selectedRoles.filter((id) => id !== roleId)
      : [...selectedRoles, roleId];
    setSelectedRoles(nextRoles);

    // Merge role defaults into permissions
    const activeRoles = availableRoles.filter((r) => nextRoles.includes(r._id) && r.status !== 'inactive');
    const isSuper = activeRoles.some((r) => r.key === 'super_admin');
    const newDefaults = new Set();
    if (isSuper) {
      modulesRegistry.forEach((mod) => {
        (mod.actions || []).forEach((act) => newDefaults.add(act.permissionKey));
      });
    } else {
      activeRoles.forEach((r) => {
        (r.permissions || []).forEach((p) => newDefaults.add(p));
      });
    }
    setUserPermissions(new Set(newDefaults));

    if (stepErrors.roles) {
      setStepErrors((prev) => ({ ...prev, roles: null }));
    }
  };

  const selectedRoleObj = availableRoles.find((r) => r._id === primaryRoleId);

  // Check if current administrator has permission to grant a specific permission key
  const canAdminGrant = useCallback(
    (permissionKey) => {
      if (currentUserIsSuperAdmin) return true;
      return hasPermission(permissionKey);
    },
    [currentUserIsSuperAdmin, hasPermission]
  );

  // Reset to role default permissions
  const handleResetToRoleDefaults = () => {
    setUserPermissions(new Set(roleDefaultPermissions));
  };

  // Toggle a single action permission
  // Enforces View prerequisite:
  // - If View is unchecked, uncheck and disable Create, Edit, Delete for that module.
  // - If Create, Edit, or Delete is checked, auto-check View.
  const handleToggleActionPermission = (mod, actionObj, shouldGrant) => {
    if (!canAdminGrant(actionObj.permissionKey)) {
      alert(`Privilege escalation prevented: You cannot grant '${actionObj.name}' because your administrator account lacks this permission.`);
      return;
    }

    setUserPermissions((prev) => {
      const next = new Set(prev);
      const permKey = actionObj.permissionKey;

      if (shouldGrant) {
        next.add(permKey);
        // Prerequisite: If granting Create, Edit, or Delete, auto-grant View
        if (['create', 'update', 'edit', 'delete', 'archive'].includes(actionObj.key)) {
          const viewAct = mod.actions.find((a) => a.key === 'read' || a.key === 'view' || a.key === 'manage');
          if (viewAct && canAdminGrant(viewAct.permissionKey)) {
            next.add(viewAct.permissionKey);
          }
        }
      } else {
        next.delete(permKey);
        // Prerequisite: If revoking View, auto-revoke Create, Edit, Delete for this module
        if (['read', 'view', 'manage'].includes(actionObj.key)) {
          mod.actions.forEach((a) => {
            next.delete(a.permissionKey);
          });
        }
      }
      return next;
    });
  };

  // Quick module toggle: Grant all actions or revoke all actions for a module
  const handleToggleModuleAll = (mod, grantAll) => {
    setUserPermissions((prev) => {
      const next = new Set(prev);
      if (grantAll) {
        mod.actions.forEach((act) => {
          if (canAdminGrant(act.permissionKey)) {
            next.add(act.permissionKey);
          }
        });
      } else {
        mod.actions.forEach((act) => {
          next.delete(act.permissionKey);
        });
      }
      return next;
    });
  };

  // Global Select All: Grants all permissions across all modules (within admin's own permissions)
  const handleSelectAll = () => {
    setUserPermissions((prev) => {
      const next = new Set(prev);
      modulesRegistry.forEach((mod) => {
        (mod.actions || []).forEach((act) => {
          if (canAdminGrant(act.permissionKey)) {
            next.add(act.permissionKey);
          }
        });
      });
      return next;
    });
  };

  // Global Clear All: Revokes all permissions
  const handleClearAll = () => {
    setUserPermissions(new Set());
  };

  // Compute calculated module statuses, overrides, and KPIs
  const permissionsAnalysis = useMemo(() => {
    let totalActionsCount = 0;
    let totalGrantedCount = 0;
    let fullAccessModulesCount = 0;
    let customAccessModulesCount = 0;
    let viewOnlyModulesCount = 0;
    let noAccessModulesCount = 0;
    let addedOverridesCount = 0;
    let revokedOverridesCount = 0;

    const moduleStatusList = modulesRegistry.map((mod) => {
      const actions = (mod.actions || []).map((act) => {
        totalActionsCount++;
        const isGranted = userPermissions.has(act.permissionKey);
        const isDefault = roleDefaultPermissions.has(act.permissionKey);
        const canGrant = canAdminGrant(act.permissionKey);

        let overrideType = 'none'; // 'none', 'added', 'revoked'
        if (isGranted && !isDefault) {
          overrideType = 'added';
          addedOverridesCount++;
        } else if (!isGranted && isDefault) {
          overrideType = 'revoked';
          revokedOverridesCount++;
        }

        if (isGranted) totalGrantedCount++;

        return {
          ...act,
          granted: isGranted,
          isDefault,
          overrideType,
          canGrant,
        };
      });

      const grantedCount = actions.filter((a) => a.granted).length;
      const totalModActions = actions.length;

      // Identify standard CRUD actions
      const viewAct = actions.find((a) => a.key === 'read' || a.key === 'view' || a.key === 'manage');
      const createAct = actions.find((a) => a.key === 'create');
      const editAct = actions.find((a) => a.key === 'update' || a.key === 'edit');
      const deleteAct = actions.find((a) => a.key === 'delete' || a.key === 'archive');

      const isViewGranted = viewAct ? viewAct.granted : false;
      const isCreateGranted = createAct ? createAct.granted : false;
      const isEditGranted = editAct ? editAct.granted : false;
      const isDeleteGranted = deleteAct ? deleteAct.granted : false;

      // Module-level override detection
      const hasOverrides = actions.some((a) => a.overrideType !== 'none');

      let accessType = 'none';
      let accessLabel = 'No Access';
      let accessBadge = { bg: '#f8fafc', color: '#94a3b8', border: '#e2e8f0' };

      if (totalModActions > 0 && grantedCount === totalModActions) {
        accessType = 'full';
        accessLabel = 'Full Access';
        accessBadge = { bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' };
        fullAccessModulesCount++;
      } else if (grantedCount === 0) {
        accessType = 'none';
        accessLabel = 'No Access';
        accessBadge = { bg: '#f8fafc', color: '#94a3b8', border: '#e2e8f0' };
        noAccessModulesCount++;
      } else {
        const onlyView = actions.filter((a) => a.granted).every((a) => a.key === 'read' || a.key === 'view');
        if (onlyView) {
          accessType = 'view_only';
          accessLabel = 'View Only';
          accessBadge = { bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' };
          viewOnlyModulesCount++;
        } else {
          accessType = 'custom';
          accessLabel = 'Custom';
          accessBadge = { bg: '#fef3c7', color: '#92400e', border: '#fde68a' };
          customAccessModulesCount++;
        }
      }

      return {
        id: mod.id,
        name: mod.name,
        category: mod.category,
        actions,
        grantedCount,
        totalModActions,
        hasOverrides,
        viewAct,
        createAct,
        editAct,
        deleteAct,
        isViewGranted,
        isCreateGranted,
        isEditGranted,
        isDeleteGranted,
        accessType,
        accessLabel,
        accessBadge,
      };
    });

    const accessibleModulesCount = moduleStatusList.filter((m) => m.grantedCount > 0).length;

    // Build diff arrays for Review step and API payload
    const addedOverrides = [];
    const revokedOverrides = [];

    userPermissions.forEach((key) => {
      if (!roleDefaultPermissions.has(key)) {
        addedOverrides.push(key);
      }
    });

    roleDefaultPermissions.forEach((key) => {
      if (!userPermissions.has(key)) {
        revokedOverrides.push(key);
      }
    });

    const combinedPermissionOverrides = [
      ...addedOverrides,
      ...revokedOverrides.map((k) => `-${k}`),
    ];

    return {
      moduleStatusList,
      totalActionsCount,
      totalGrantedCount,
      accessibleModulesCount,
      totalModulesCount: moduleStatusList.length,
      fullAccessModulesCount,
      customAccessModulesCount,
      viewOnlyModulesCount,
      noAccessModulesCount,
      addedOverridesCount,
      revokedOverridesCount,
      totalOverridesCount: addedOverridesCount + revokedOverridesCount,
      addedOverrides,
      revokedOverrides,
      combinedPermissionOverrides,
    };
  }, [modulesRegistry, userPermissions, roleDefaultPermissions, canAdminGrant]);

  // Filtered module list based on search and access filter tab
  const filteredModules = useMemo(() => {
    return permissionsAnalysis.moduleStatusList.filter((mod) => {
      if (moduleSearch.trim()) {
        const q = moduleSearch.toLowerCase();
        const matchesName = mod.name.toLowerCase().includes(q);
        const matchesCat = (mod.category || '').toLowerCase().includes(q);
        if (!matchesName && !matchesCat) return false;
      }

      if (accessFilter === 'accessible') {
        return mod.grantedCount > 0;
      }
      if (accessFilter === 'no_access') {
        return mod.grantedCount === 0;
      }
      if (accessFilter === 'customized') {
        return mod.hasOverrides;
      }

      return true; // 'all'
    });
  }, [permissionsAnalysis.moduleStatusList, moduleSearch, accessFilter]);

  // Step 1 Validation
  const validateStep1 = () => {
    const errs = {};
    if (!name.trim()) {
      errs.name = 'Full name is required.';
    } else if (name.trim().length < 2) {
      errs.name = 'Full name must be at least 2 characters.';
    }

    const emailRegex = /^\S+@\S+\.\S+$/;
    if (!email.trim()) {
      errs.email = 'Email address is required.';
    } else if (!emailRegex.test(email.trim())) {
      errs.email = 'Please enter a valid email address.';
    }

    if (!isEditing) {
      if (!password) {
        errs.password = 'Password is required.';
      } else if (password.length < 8) {
        errs.password = 'Password must be at least 8 characters long.';
      }

      if (!confirmPassword) {
        errs.confirmPassword = 'Confirmation password is required.';
      } else if (password !== confirmPassword) {
        errs.confirmPassword = 'Passwords do not match.';
      }
    } else {
      if (password) {
        if (password.length < 8) {
          errs.password = 'New password must be at least 8 characters long.';
        }
        if (password !== confirmPassword) {
          errs.confirmPassword = 'Passwords do not match.';
        }
      }
    }

    setStepErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // Step 2 Validation
  const validateStep2 = () => {
    const errs = {};
    if (selectedRoles.length === 0) {
      errs.roles = 'Please select at least one assigned role.';
    }
    setStepErrors(errs);
    return Object.keys(errs).length === 0;
  };

  // Navigation handlers
  const handleNext = () => {
    setError('');
    if (currentStep === 1) {
      if (validateStep1()) {
        setCurrentStep(2);
      }
    } else if (currentStep === 2) {
      if (validateStep2()) {
        setCurrentStep(3); // Navigates to Review & Create WITHOUT saving!
      }
    }
  };

  const handleBack = () => {
    setError('');
    setStepErrors({});
    if (currentStep > 1) {
      setCurrentStep((prev) => prev - 1);
    }
  };

  // Open confirmation prompt before final save
  const handleInitiateSave = () => {
    if (!validateStep1()) {
      setCurrentStep(1);
      return;
    }
    if (!validateStep2()) {
      setCurrentStep(2);
      return;
    }
    setShowConfirmModal(true);
  };

  // Execute actual API persistence upon explicit confirmation
  const handleConfirmSave = async () => {
    setError('');
    setLoading(true);

    try {
      const targetCompanies = isEditing
        ? (user.assignedCompanies || []).map((c) => c._id || c)
        : selectedCompany?._id
        ? [selectedCompany._id]
        : [];

      if (isEditing) {
        const payload = {
          name: name.trim(),
          roles: selectedRoles,
          assignedCompanies:
            targetCompanies.length > 0
              ? targetCompanies
              : selectedCompany?._id
              ? [selectedCompany._id]
              : [],
          permissionOverrides: permissionsAnalysis.combinedPermissionOverrides,
        };
        if (password) payload.password = password;

        await usersApi.update(user._id, payload);

        if (status !== user.status) {
          await usersApi.updateStatus(user._id, status);
        }
      } else {
        await usersApi.create({
          name: name.trim(),
          email: email.trim().toLowerCase(),
          password,
          roles: selectedRoles,
          assignedCompanies: targetCompanies,
          permissionOverrides: permissionsAnalysis.combinedPermissionOverrides,
        });
      }

      setShowConfirmModal(false);
      onSuccess();
      onClose();
    } catch (err) {
      setShowConfirmModal(false);
      setError(err.message || 'Failed to save user. Please check validation requirements and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title={isEditing ? `Edit User — ${user.name}` : 'Create New User'}
        maxWidth="1020px"
        width="92vw"
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          {/* Horizontal 3-Step Wizard Progress Bar */}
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
            {/* Step 1 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                cursor: currentStep > 1 && !loading ? 'pointer' : 'default',
              }}
              onClick={() => {
                if (currentStep > 1 && !loading) setCurrentStep(1);
              }}
              title={currentStep > 1 ? 'Jump back to User Information' : undefined}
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
                  backgroundColor: currentStep === 1 ? '#2563eb' : currentStep > 1 ? '#16a34a' : '#e2e8f0',
                  color: currentStep >= 1 ? '#ffffff' : '#64748b',
                  transition: 'all 0.2s',
                }}
              >
                {currentStep > 1 ? <Check size={14} /> : '1'}
              </div>
              <span
                style={{
                  fontSize: '0.825rem',
                  fontWeight: currentStep === 1 ? 700 : 500,
                  color: currentStep === 1 ? '#0f172a' : currentStep > 1 ? '#16a34a' : '#64748b',
                }}
              >
                User Information
              </span>
            </div>

            {/* Connector Line 1-2 */}
            <div
              style={{
                flex: 1,
                height: '2px',
                backgroundColor: currentStep > 1 ? '#16a34a' : '#e2e8f0',
                margin: '0 0.85rem',
              }}
            />

            {/* Step 2 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                cursor: currentStep === 3 && !loading ? 'pointer' : 'default',
              }}
              onClick={() => {
                if (currentStep === 3 && !loading) setCurrentStep(2);
              }}
              title={currentStep === 3 ? 'Jump back to Role & Permissions' : undefined}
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
                  backgroundColor: currentStep === 2 ? '#2563eb' : currentStep > 2 ? '#16a34a' : '#e2e8f0',
                  color: currentStep >= 2 ? '#ffffff' : '#64748b',
                  transition: 'all 0.2s',
                }}
              >
                {currentStep > 2 ? <Check size={14} /> : '2'}
              </div>
              <span
                style={{
                  fontSize: '0.825rem',
                  fontWeight: currentStep === 2 ? 700 : 500,
                  color: currentStep === 2 ? '#0f172a' : currentStep > 2 ? '#16a34a' : '#64748b',
                }}
              >
                Role & Permissions
              </span>
            </div>

            {/* Connector Line 2-3 */}
            <div
              style={{
                flex: 1,
                height: '2px',
                backgroundColor: currentStep > 2 ? '#16a34a' : '#e2e8f0',
                margin: '0 0.85rem',
              }}
            />

            {/* Step 3 */}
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
                  backgroundColor: currentStep === 3 ? '#2563eb' : '#e2e8f0',
                  color: currentStep === 3 ? '#ffffff' : '#64748b',
                  transition: 'all 0.2s',
                }}
              >
                3
              </div>
              <span
                style={{
                  fontSize: '0.825rem',
                  fontWeight: currentStep === 3 ? 700 : 500,
                  color: currentStep === 3 ? '#0f172a' : '#64748b',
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

          {/* Wizard Body (Scrollable independently) */}
          <div
            style={{
              padding: '1.25rem 1.5rem',
              overflowY: 'auto',
              maxHeight: 'calc(86vh - 160px)',
              flex: 1,
            }}
          >
            {/* ================= STEP 1: USER INFORMATION ================= */}
            {currentStep === 1 && (
              <div>
                <div style={{ marginBottom: '1.25rem' }}>
                  <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                    User Account Information
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Configure basic identification, email login credentials, and account activity status.
                  </p>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                  <div className="form-group">
                    <label className="form-label required">Full Name</label>
                    <input
                      type="text"
                      required
                      className="form-input"
                      placeholder="e.g. Rahul Sharma"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        if (stepErrors.name) setStepErrors((prev) => ({ ...prev, name: null }));
                      }}
                      style={{ borderColor: stepErrors.name ? '#ef4444' : undefined }}
                    />
                    {stepErrors.name && (
                      <span style={{ fontSize: '0.725rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                        {stepErrors.name}
                      </span>
                    )}
                  </div>

                  <div className="form-group">
                    <label className="form-label required">Email Address</label>
                    <input
                      type="email"
                      required
                      disabled={isEditing}
                      className="form-input"
                      placeholder="user@company.com"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        if (stepErrors.email) setStepErrors((prev) => ({ ...prev, email: null }));
                      }}
                      style={{ borderColor: stepErrors.email ? '#ef4444' : undefined }}
                    />
                    {stepErrors.email && (
                      <span style={{ fontSize: '0.725rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                        {stepErrors.email}
                      </span>
                    )}
                    {isEditing && <span className="form-hint">Email address cannot be changed for existing users</span>}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '0.75rem' }}>
                  <div className="form-group">
                    <label className={`form-label ${isEditing ? '' : 'required'}`}>
                      {isEditing ? 'New Password' : 'Password'}
                    </label>
                    <input
                      type="password"
                      required={!isEditing}
                      className="form-input"
                      placeholder={isEditing ? 'Leave blank to keep existing' : 'Minimum 8 characters'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (stepErrors.password) setStepErrors((prev) => ({ ...prev, password: null }));
                      }}
                      style={{ borderColor: stepErrors.password ? '#ef4444' : undefined }}
                    />
                    {stepErrors.password && (
                      <span style={{ fontSize: '0.725rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                        {stepErrors.password}
                      </span>
                    )}
                  </div>

                  <div className="form-group">
                    <label className={`form-label ${isEditing && !password ? '' : 'required'}`}>
                      Confirm Password
                    </label>
                    <input
                      type="password"
                      required={!isEditing || !!password}
                      disabled={isEditing && !password}
                      className="form-input"
                      placeholder={isEditing && !password ? 'No password change' : 'Re-enter password'}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        if (stepErrors.confirmPassword) setStepErrors((prev) => ({ ...prev, confirmPassword: null }));
                      }}
                      style={{ borderColor: stepErrors.confirmPassword ? '#ef4444' : undefined }}
                    />
                    {stepErrors.confirmPassword && (
                      <span style={{ fontSize: '0.725rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                        {stepErrors.confirmPassword}
                      </span>
                    )}
                  </div>
                </div>

                <div className="form-group" style={{ marginTop: '0.75rem' }}>
                  <label className="form-label">Account Status</label>
                  <select
                    className="form-select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    style={{ fontSize: '0.875rem' }}
                  >
                    <option value="active">Active — User can authenticate and access authorized ERP modules</option>
                    <option value="disabled">Disabled — Account suspended, authentication blocked</option>
                  </select>
                </div>

                <div
                  style={{
                    marginTop: '1.25rem',
                    padding: '0.85rem',
                    backgroundColor: '#f8fafc',
                    borderRadius: '6px',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                  }}
                >
                  <Building2 size={20} color="#2563eb" />
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#64748b', display: 'block' }}>Company Scope</span>
                    <strong style={{ fontSize: '0.875rem', color: '#0f172a' }}>
                      {selectedCompany ? selectedCompany.name : 'All Companies (Global Administrator)'}
                    </strong>
                  </div>
                </div>
              </div>
            )}

            {/* ================= STEP 2: ROLE ASSIGNMENT & PERMISSIONS ================= */}
            {currentStep === 2 && (
              <div>
                <div style={{ marginBottom: '1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                      Role & Interactive Permission Assignment
                    </h3>
                    <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                      Select a role to populate baseline permissions, then customize individual permissions with user-specific overrides.
                    </p>
                  </div>

                  {permissionsAnalysis.totalOverridesCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetToRoleDefaults}
                      className="btn btn-secondary"
                      style={{
                        padding: '0.35rem 0.65rem',
                        fontSize: '0.75rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        color: '#d97706',
                        borderColor: '#fcd34d',
                        backgroundColor: '#fffbeb',
                      }}
                      title="Revert all customized permissions back to the assigned role defaults"
                    >
                      <RotateCcw size={13} /> Reset to Role Defaults ({permissionsAnalysis.totalOverridesCount} Overrides)
                    </button>
                  )}
                </div>

                {/* Role Selection Dropdown */}
                <div className="form-group" style={{ marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <label className="form-label required" style={{ margin: 0 }}>
                      Assigned Role
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowMultiRole((prev) => !prev)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      {showMultiRole ? 'Single Role Mode' : '+ Assign Multiple Roles'}
                    </button>
                  </div>

                  <select
                    id="assigned-role-select"
                    data-testid="assigned-role-select"
                    className="form-input"
                    required
                    value={primaryRoleId}
                    onChange={handlePrimaryRoleChange}
                    style={{
                      fontSize: '0.875rem',
                      fontWeight: 500,
                      color: primaryRoleId ? '#0f172a' : '#64748b',
                      borderColor: stepErrors.roles ? '#ef4444' : undefined,
                    }}
                  >
                    <option value="">-- Choose an Assigned Role --</option>
                    {availableRoles.map((role) => (
                      <option key={role._id} value={role._id} disabled={role.status === 'inactive'}>
                        {role.name} {role.description ? `(${role.description})` : ''} {role.status === 'inactive' ? '— Inactive' : ''}
                      </option>
                    ))}
                  </select>

                  {stepErrors.roles && (
                    <span style={{ fontSize: '0.725rem', color: '#dc2626', marginTop: '0.25rem', display: 'block' }}>
                      {stepErrors.roles}
                    </span>
                  )}

                  {/* Multi-role selection checkboxes */}
                  {showMultiRole && (
                    <div
                      style={{
                        marginTop: '0.65rem',
                        padding: '0.65rem',
                        border: '1px solid #e2e8f0',
                        borderRadius: '6px',
                        backgroundColor: '#f8fafc',
                      }}
                    >
                      <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569', marginBottom: '0.4rem' }}>
                        Select Additional Roles (Permissions will be merged):
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '0.4rem' }}>
                        {availableRoles
                          .filter((r) => r._id !== primaryRoleId)
                          .map((r) => (
                            <label
                              key={r._id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '0.45rem',
                                fontSize: '0.8rem',
                                cursor: r.status === 'inactive' ? 'not-allowed' : 'pointer',
                                opacity: r.status === 'inactive' ? 0.6 : 1,
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={selectedRoles.includes(r._id)}
                                disabled={r.status === 'inactive'}
                                onChange={() => handleToggleAdditionalRole(r._id)}
                              />
                              <span>{r.name}</span>
                            </label>
                          ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Dynamic Summary KPI Bar */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
                    gap: '0.5rem',
                    marginBottom: '1rem',
                  }}
                >
                  <div
                    style={{
                      padding: '0.6rem 0.75rem',
                      backgroundColor: '#f8fafc',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Accessible Modules</span>
                    <strong style={{ fontSize: '0.95rem', color: '#0f172a' }}>
                      {permissionsAnalysis.accessibleModulesCount} / {permissionsAnalysis.totalModulesCount}
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: '0.6rem 0.75rem',
                      backgroundColor: '#f8fafc',
                      borderRadius: '6px',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Total Actions</span>
                    <strong style={{ fontSize: '0.95rem', color: '#2563eb' }}>
                      {permissionsAnalysis.totalGrantedCount} / {permissionsAnalysis.totalActionsCount}
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: '0.6rem 0.75rem',
                      backgroundColor: '#f0fdf4',
                      borderRadius: '6px',
                      border: '1px solid #bbf7d0',
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', color: '#166534', display: 'block' }}>Full Access</span>
                    <strong style={{ fontSize: '0.95rem', color: '#15803d' }}>
                      {permissionsAnalysis.fullAccessModulesCount} Modules
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: '0.6rem 0.75rem',
                      backgroundColor: '#fffbeb',
                      borderRadius: '6px',
                      border: '1px solid #fde68a',
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', color: '#92400e', display: 'block' }}>Custom Access</span>
                    <strong style={{ fontSize: '0.95rem', color: '#b45309' }}>
                      {permissionsAnalysis.customAccessModulesCount} Modules
                    </strong>
                  </div>

                  <div
                    style={{
                      padding: '0.6rem 0.75rem',
                      backgroundColor: permissionsAnalysis.totalOverridesCount > 0 ? '#faf5ff' : '#f8fafc',
                      borderRadius: '6px',
                      border: `1px solid ${permissionsAnalysis.totalOverridesCount > 0 ? '#e9d5ff' : '#e2e8f0'}`,
                    }}
                  >
                    <span style={{ fontSize: '0.7rem', color: permissionsAnalysis.totalOverridesCount > 0 ? '#7e22ce' : '#64748b', display: 'block' }}>
                      User Overrides
                    </span>
                    <strong style={{ fontSize: '0.95rem', color: permissionsAnalysis.totalOverridesCount > 0 ? '#6b21a8' : '#0f172a' }}>
                      {permissionsAnalysis.totalOverridesCount > 0
                        ? `+${permissionsAnalysis.addedOverridesCount} / -${permissionsAnalysis.revokedOverridesCount}`
                        : '0 (Defaults)'}
                    </strong>
                  </div>
                </div>

                {/* Batch Actions & Table Header Bar */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    marginBottom: '0.75rem',
                    flexWrap: 'wrap',
                  }}
                >
                  {/* Search Bar */}
                  <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '180px' }}>
                    <Search
                      size={14}
                      color="#94a3b8"
                      style={{ position: 'absolute', left: '0.65rem', top: '50%', transform: 'translateY(-50%)' }}
                    />
                    <input
                      type="text"
                      placeholder="Search module by name or category..."
                      value={moduleSearch}
                      onChange={(e) => setModuleSearch(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '0.4rem 0.55rem 0.4rem 2rem',
                        fontSize: '0.775rem',
                        borderRadius: '5px',
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#ffffff',
                        outline: 'none',
                        boxSizing: 'border-box',
                      }}
                    />
                    {moduleSearch && (
                      <button
                        type="button"
                        onClick={() => setModuleSearch('')}
                        style={{
                          position: 'absolute',
                          right: '0.45rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          padding: 0,
                          color: '#94a3b8',
                        }}
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  {/* Filter Pills */}
                  <div
                    style={{
                      display: 'inline-flex',
                      gap: '0.2rem',
                      backgroundColor: '#f1f5f9',
                      padding: '0.2rem',
                      borderRadius: '5px',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setAccessFilter('all')}
                      style={{
                        padding: '0.25rem 0.55rem',
                        fontSize: '0.725rem',
                        fontWeight: 600,
                        borderRadius: '4px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: accessFilter === 'all' ? '#2563eb' : 'transparent',
                        color: accessFilter === 'all' ? '#ffffff' : '#475569',
                      }}
                    >
                      All ({permissionsAnalysis.totalModulesCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccessFilter('accessible')}
                      style={{
                        padding: '0.25rem 0.55rem',
                        fontSize: '0.725rem',
                        fontWeight: 600,
                        borderRadius: '4px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: accessFilter === 'accessible' ? '#2563eb' : 'transparent',
                        color: accessFilter === 'accessible' ? '#ffffff' : '#475569',
                      }}
                    >
                      Accessible ({permissionsAnalysis.accessibleModulesCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccessFilter('no_access')}
                      style={{
                        padding: '0.25rem 0.55rem',
                        fontSize: '0.725rem',
                        fontWeight: 600,
                        borderRadius: '4px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: accessFilter === 'no_access' ? '#2563eb' : 'transparent',
                        color: accessFilter === 'no_access' ? '#ffffff' : '#475569',
                      }}
                    >
                      No Access ({permissionsAnalysis.noAccessModulesCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setAccessFilter('customized')}
                      style={{
                        padding: '0.25rem 0.55rem',
                        fontSize: '0.725rem',
                        fontWeight: 600,
                        borderRadius: '4px',
                        border: 'none',
                        cursor: 'pointer',
                        backgroundColor: accessFilter === 'customized' ? '#2563eb' : 'transparent',
                        color: accessFilter === 'customized' ? '#ffffff' : '#475569',
                      }}
                    >
                      Customized ({permissionsAnalysis.moduleStatusList.filter((m) => m.hasOverrides).length})
                    </button>
                  </div>

                  {/* Batch Controls */}
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="btn btn-secondary"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.725rem' }}
                      title="Grant all module actions that you are authorized to assign"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={handleClearAll}
                      className="btn btn-secondary"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.725rem' }}
                      title="Clear all permissions"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                {/* Interactive Permissions Table */}
                {selectedRoles.length === 0 ? (
                  <div
                    style={{
                      textAlign: 'center',
                      padding: '2rem 1.5rem',
                      color: '#64748b',
                      fontSize: '0.85rem',
                      backgroundColor: '#f8fafc',
                      borderRadius: '6px',
                      border: '1px dashed #cbd5e1',
                    }}
                  >
                    <Info size={20} style={{ display: 'inline', marginRight: 8, verticalAlign: 'text-bottom', color: '#2563eb' }} />
                    Please select an assigned role above to load baseline permissions and enable customization.
                  </div>
                ) : filteredModules.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '1.5rem', color: '#94a3b8', fontSize: '0.825rem' }}>
                    No modules match your search or filter criteria.
                  </div>
                ) : (
                  <div
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: '6px',
                      overflowX: 'auto',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        fontSize: '0.8rem',
                        textAlign: 'left',
                      }}
                    >
                      <thead>
                        <tr style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                          <th style={{ padding: '0.6rem 0.85rem', fontWeight: 600, color: '#475569', fontSize: '0.75rem' }}>
                            Module & Category
                          </th>
                          <th style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: '#475569', fontSize: '0.75rem', textAlign: 'center', width: '68px' }}>
                            View
                          </th>
                          <th style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: '#475569', fontSize: '0.75rem', textAlign: 'center', width: '68px' }}>
                            Create
                          </th>
                          <th style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: '#475569', fontSize: '0.75rem', textAlign: 'center', width: '68px' }}>
                            Edit
                          </th>
                          <th style={{ padding: '0.6rem 0.5rem', fontWeight: 600, color: '#475569', fontSize: '0.75rem', textAlign: 'center', width: '68px' }}>
                            Delete
                          </th>
                          <th style={{ padding: '0.6rem 0.75rem', fontWeight: 600, color: '#475569', fontSize: '0.75rem', textAlign: 'center', width: '110px' }}>
                            Access Level
                          </th>
                          <th style={{ padding: '0.6rem 0.65rem', fontWeight: 600, color: '#475569', fontSize: '0.75rem', textAlign: 'center', width: '90px' }}>
                            Row Actions
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredModules.map((mod, idx) => {
                          const isAllModGranted = mod.grantedCount === mod.totalModActions && mod.totalModActions > 0;

                          return (
                            <tr
                              key={mod.id}
                              style={{
                                borderBottom: idx === filteredModules.length - 1 ? 'none' : '1px solid #f1f5f9',
                                backgroundColor: mod.hasOverrides ? '#faf5ff' : idx % 2 === 0 ? '#ffffff' : '#fcfcfd',
                                transition: 'background-color 0.15s ease',
                              }}
                            >
                              {/* Module title & category */}
                              <td style={{ padding: '0.55rem 0.85rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                  <span style={{ fontWeight: 600, color: mod.grantedCount > 0 ? '#0f172a' : '#64748b' }}>
                                    {mod.name}
                                  </span>
                                  {mod.hasOverrides && (
                                    <span
                                      style={{
                                        fontSize: '0.65rem',
                                        padding: '0.08rem 0.35rem',
                                        borderRadius: '3px',
                                        backgroundColor: '#f3e8ff',
                                        color: '#7e22ce',
                                        fontWeight: 700,
                                        border: '1px solid #e9d5ff',
                                      }}
                                      title="This module has custom user overrides differing from the role defaults"
                                    >
                                      Customized
                                    </span>
                                  )}
                                </div>
                                {mod.category && (
                                  <div style={{ fontSize: '0.68rem', color: '#94a3b8', marginTop: '0.1rem' }}>
                                    {mod.category}
                                  </div>
                                )}
                              </td>

                              {/* View Checkbox */}
                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>
                                {mod.viewAct ? (
                                  <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
                                    <input
                                      type="checkbox"
                                      checked={mod.viewAct.granted}
                                      disabled={!mod.viewAct.canGrant}
                                      onChange={(e) => handleToggleActionPermission(mod, mod.viewAct, e.target.checked)}
                                      style={{
                                        cursor: mod.viewAct.canGrant ? 'pointer' : 'not-allowed',
                                        transform: 'scale(1.15)',
                                      }}
                                      title={
                                        !mod.viewAct.canGrant
                                          ? 'You do not possess permission to grant this action'
                                          : mod.viewAct.overrideType === 'added'
                                          ? 'User-Specific Override: Added (+)'
                                          : mod.viewAct.overrideType === 'revoked'
                                          ? 'User-Specific Override: Revoked (-)'
                                          : 'Inherited from Role Default'
                                      }
                                    />
                                    {mod.viewAct.overrideType === 'added' && (
                                      <span style={{ fontSize: '0.6rem', color: '#16a34a', fontWeight: 700 }}>+custom</span>
                                    )}
                                    {mod.viewAct.overrideType === 'revoked' && (
                                      <span style={{ fontSize: '0.6rem', color: '#dc2626', fontWeight: 700 }}>-revoked</span>
                                    )}
                                  </div>
                                ) : (
                                  <span style={{ color: '#cbd5e1' }}>—</span>
                                )}
                              </td>

                              {/* Create Checkbox (disabled if View not granted) */}
                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>
                                {mod.createAct ? (
                                  <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
                                    <input
                                      type="checkbox"
                                      checked={mod.createAct.granted}
                                      disabled={!mod.isViewGranted || !mod.createAct.canGrant}
                                      onChange={(e) => handleToggleActionPermission(mod, mod.createAct, e.target.checked)}
                                      style={{
                                        cursor: mod.isViewGranted && mod.createAct.canGrant ? 'pointer' : 'not-allowed',
                                        opacity: !mod.isViewGranted ? 0.45 : 1,
                                        transform: 'scale(1.15)',
                                      }}
                                      title={
                                        !mod.isViewGranted
                                          ? 'View permission must be enabled before granting Create access'
                                          : !mod.createAct.canGrant
                                          ? 'You do not possess permission to grant this action'
                                          : mod.createAct.overrideType === 'added'
                                          ? 'User-Specific Override: Added (+)'
                                          : mod.createAct.overrideType === 'revoked'
                                          ? 'User-Specific Override: Revoked (-)'
                                          : 'Inherited from Role Default'
                                      }
                                    />
                                    {mod.createAct.overrideType === 'added' && (
                                      <span style={{ fontSize: '0.6rem', color: '#16a34a', fontWeight: 700 }}>+custom</span>
                                    )}
                                    {mod.createAct.overrideType === 'revoked' && (
                                      <span style={{ fontSize: '0.6rem', color: '#dc2626', fontWeight: 700 }}>-revoked</span>
                                    )}
                                  </div>
                                ) : (
                                  <span style={{ color: '#cbd5e1' }}>—</span>
                                )}
                              </td>

                              {/* Edit Checkbox (disabled if View not granted) */}
                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>
                                {mod.editAct ? (
                                  <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
                                    <input
                                      type="checkbox"
                                      checked={mod.editAct.granted}
                                      disabled={!mod.isViewGranted || !mod.editAct.canGrant}
                                      onChange={(e) => handleToggleActionPermission(mod, mod.editAct, e.target.checked)}
                                      style={{
                                        cursor: mod.isViewGranted && mod.editAct.canGrant ? 'pointer' : 'not-allowed',
                                        opacity: !mod.isViewGranted ? 0.45 : 1,
                                        transform: 'scale(1.15)',
                                      }}
                                      title={
                                        !mod.isViewGranted
                                          ? 'View permission must be enabled before granting Edit access'
                                          : !mod.editAct.canGrant
                                          ? 'You do not possess permission to grant this action'
                                          : mod.editAct.overrideType === 'added'
                                          ? 'User-Specific Override: Added (+)'
                                          : mod.editAct.overrideType === 'revoked'
                                          ? 'User-Specific Override: Revoked (-)'
                                          : 'Inherited from Role Default'
                                      }
                                    />
                                    {mod.editAct.overrideType === 'added' && (
                                      <span style={{ fontSize: '0.6rem', color: '#16a34a', fontWeight: 700 }}>+custom</span>
                                    )}
                                    {mod.editAct.overrideType === 'revoked' && (
                                      <span style={{ fontSize: '0.6rem', color: '#dc2626', fontWeight: 700 }}>-revoked</span>
                                    )}
                                  </div>
                                ) : (
                                  <span style={{ color: '#cbd5e1' }}>—</span>
                                )}
                              </td>

                              {/* Delete Checkbox (disabled if View not granted) */}
                              <td style={{ padding: '0.55rem 0.5rem', textAlign: 'center' }}>
                                {mod.deleteAct ? (
                                  <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center' }}>
                                    <input
                                      type="checkbox"
                                      checked={mod.deleteAct.granted}
                                      disabled={!mod.isViewGranted || !mod.deleteAct.canGrant}
                                      onChange={(e) => handleToggleActionPermission(mod, mod.deleteAct, e.target.checked)}
                                      style={{
                                        cursor: mod.isViewGranted && mod.deleteAct.canGrant ? 'pointer' : 'not-allowed',
                                        opacity: !mod.isViewGranted ? 0.45 : 1,
                                        transform: 'scale(1.15)',
                                      }}
                                      title={
                                        !mod.isViewGranted
                                          ? 'View permission must be enabled before granting Delete access'
                                          : !mod.deleteAct.canGrant
                                          ? 'You do not possess permission to grant this action'
                                          : mod.deleteAct.overrideType === 'added'
                                          ? 'User-Specific Override: Added (+)'
                                          : mod.deleteAct.overrideType === 'revoked'
                                          ? 'User-Specific Override: Revoked (-)'
                                          : 'Inherited from Role Default'
                                      }
                                    />
                                    {mod.deleteAct.overrideType === 'added' && (
                                      <span style={{ fontSize: '0.6rem', color: '#16a34a', fontWeight: 700 }}>+custom</span>
                                    )}
                                    {mod.deleteAct.overrideType === 'revoked' && (
                                      <span style={{ fontSize: '0.6rem', color: '#dc2626', fontWeight: 700 }}>-revoked</span>
                                    )}
                                  </div>
                                ) : (
                                  <span style={{ color: '#cbd5e1' }}>—</span>
                                )}
                              </td>

                              {/* Access Badge */}
                              <td style={{ padding: '0.55rem 0.75rem', textAlign: 'center' }}>
                                <span
                                  style={{
                                    display: 'inline-block',
                                    fontSize: '0.7rem',
                                    fontWeight: 600,
                                    padding: '0.15rem 0.5rem',
                                    borderRadius: '999px',
                                    backgroundColor: mod.accessBadge.bg,
                                    color: mod.accessBadge.color,
                                    border: `1px solid ${mod.accessBadge.border}`,
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {mod.accessLabel}
                                </span>
                              </td>

                              {/* Row Toggle All Action */}
                              <td style={{ padding: '0.55rem 0.65rem', textAlign: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => handleToggleModuleAll(mod, !isAllModGranted)}
                                  style={{
                                    background: 'none',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '4px',
                                    padding: '0.18rem 0.45rem',
                                    fontSize: '0.68rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                    color: isAllModGranted ? '#dc2626' : '#2563eb',
                                    backgroundColor: '#ffffff',
                                  }}
                                  title={isAllModGranted ? 'Revoke all actions for this module' : 'Grant all actions for this module'}
                                >
                                  {isAllModGranted ? 'Revoke' : 'Grant All'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                <div
                  style={{
                    marginTop: '0.75rem',
                    fontSize: '0.725rem',
                    color: '#64748b',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <Info size={13} color="#2563eb" />
                  <span>
                    Permissions modified here apply strictly as user-specific overrides and do not alter the underlying role definition.
                  </span>
                </div>
              </div>
            )}

            {/* ================= STEP 3: REVIEW & CONFIRM ================= */}
            {currentStep === 3 && (
              <div>
                <div style={{ marginBottom: '1.25rem' }}>
                  <h3 style={{ margin: '0 0 0.25rem 0', fontSize: '1rem', fontWeight: 600, color: '#0f172a' }}>
                    Review & Confirm User Configuration
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                    Review complete account details, role assignments, and permission overrides before saving.
                  </p>
                </div>

                {/* Section 1: User Information Review Card */}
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
                      <UserIcon size={16} color="#2563eb" /> 1. User Credentials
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
                      <Edit2 size={13} /> Edit Information
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem', fontSize: '0.825rem' }}>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Full Name</span>
                      <strong style={{ color: '#0f172a' }}>{name}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Email Address</span>
                      <strong style={{ color: '#0f172a' }}>{email}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Account Status</span>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '0.12rem 0.5rem',
                          borderRadius: '999px',
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          backgroundColor: status === 'active' ? '#dcfce7' : '#fee2e2',
                          color: status === 'active' ? '#15803d' : '#b91c1c',
                          border: `1px solid ${status === 'active' ? '#bbf7d0' : '#fecaca'}`,
                        }}
                      >
                        {status === 'active' ? 'Active' : 'Disabled'}
                      </span>
                    </div>
                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Password Status</span>
                      <span style={{ color: '#475569' }}>
                        {isEditing
                          ? password
                            ? 'Password will be updated (8+ chars)'
                            : 'Unchanged (retains current password)'
                          : '•••••••• (Configured)'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Section 2: Role & Scope Review Card */}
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
                      <Shield size={16} color="#2563eb" /> 2. Role Assignment & Company Context
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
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
                      <Edit2 size={13} /> Edit Role & Scope
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    <div style={{ fontSize: '0.825rem' }}>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block' }}>Company Scope</span>
                      <strong style={{ color: '#0f172a' }}>{selectedCompany ? selectedCompany.name : 'All Companies (Global)'}</strong>
                    </div>

                    <div>
                      <span style={{ color: '#64748b', fontSize: '0.725rem', display: 'block', marginBottom: '0.35rem' }}>
                        Assigned Role(s)
                      </span>
                      <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                        {availableRoles
                          .filter((r) => selectedRoles.includes(r._id))
                          .map((r) => (
                            <div
                              key={r._id}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.4rem',
                                padding: '0.3rem 0.6rem',
                                backgroundColor: '#f8fafc',
                                border: '1px solid #cbd5e1',
                                borderRadius: '5px',
                                fontSize: '0.8rem',
                              }}
                            >
                              <ShieldCheck size={14} color={r.isSystem ? '#2563eb' : '#7c3aed'} />
                              <strong style={{ color: '#0f172a' }}>{r.name}</strong>
                              <span
                                style={{
                                  fontSize: '0.65rem',
                                  padding: '0.05rem 0.35rem',
                                  borderRadius: '3px',
                                  backgroundColor: r.isSystem ? '#eff6ff' : '#f5f3ff',
                                  color: r.isSystem ? '#1d4ed8' : '#7c3aed',
                                  fontWeight: 700,
                                }}
                              >
                                {r.key}
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Section 3: Permission Overrides Diff Summary Card */}
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '1rem',
                    backgroundColor: permissionsAnalysis.totalOverridesCount > 0 ? '#faf5ff' : '#f8fafc',
                    marginBottom: '1rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Sliders size={16} color="#7c3aed" /> 3. User-Specific Permission Overrides
                    </span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#7c3aed',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.25rem',
                        padding: 0,
                      }}
                    >
                      <Edit2 size={13} /> Edit Permissions
                    </button>
                  </div>

                  {permissionsAnalysis.totalOverridesCount === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      <CheckCircle size={14} style={{ display: 'inline', color: '#16a34a', marginRight: 6, verticalAlign: 'text-bottom' }} />
                      Standard Role Baseline — No custom overrides configured. All permissions strictly adhere to role definitions.
                    </div>
                  ) : (
                    <div>
                      <p style={{ margin: '0 0 0.65rem 0', fontSize: '0.775rem', color: '#475569' }}>
                        This user has <strong>{permissionsAnalysis.totalOverridesCount}</strong> custom override(s) departing from role defaults:
                      </p>

                      {permissionsAnalysis.addedOverrides.length > 0 && (
                        <div style={{ marginBottom: '0.5rem' }}>
                          <span style={{ fontSize: '0.725rem', fontWeight: 700, color: '#166534', display: 'block', marginBottom: '0.25rem' }}>
                            Explicitly Added (+{permissionsAnalysis.addedOverrides.length}):
                          </span>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {permissionsAnalysis.addedOverrides.map((k) => (
                              <span
                                key={k}
                                style={{
                                  fontSize: '0.7rem',
                                  padding: '0.12rem 0.45rem',
                                  borderRadius: '4px',
                                  backgroundColor: '#dcfce7',
                                  color: '#15803d',
                                  border: '1px solid #bbf7d0',
                                  fontWeight: 600,
                                }}
                              >
                                + {k}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {permissionsAnalysis.revokedOverrides.length > 0 && (
                        <div>
                          <span style={{ fontSize: '0.725rem', fontWeight: 700, color: '#991b1b', display: 'block', marginBottom: '0.25rem' }}>
                            Explicitly Revoked (-{permissionsAnalysis.revokedOverrides.length}):
                          </span>
                          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
                            {permissionsAnalysis.revokedOverrides.map((k) => (
                              <span
                                key={k}
                                style={{
                                  fontSize: '0.7rem',
                                  padding: '0.12rem 0.45rem',
                                  borderRadius: '4px',
                                  backgroundColor: '#fee2e2',
                                  color: '#b91c1c',
                                  border: '1px solid #fecaca',
                                  fontWeight: 600,
                                }}
                              >
                                - {k}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Section 4: Effective Access Summary Card */}
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '6px',
                    padding: '1rem',
                    backgroundColor: '#ffffff',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                    <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Key size={16} color="#2563eb" /> 4. Effective Operational Scope Summary
                    </span>
                    <span
                      style={{
                        fontSize: '0.725rem',
                        padding: '0.15rem 0.5rem',
                        borderRadius: '999px',
                        backgroundColor: '#eff6ff',
                        color: '#1d4ed8',
                        border: '1px solid #bfdbfe',
                        fontWeight: 700,
                      }}
                    >
                      {permissionsAnalysis.accessibleModulesCount} of {permissionsAnalysis.totalModulesCount} Modules Accessible
                    </span>
                  </div>

                  <p style={{ margin: '0 0 0.65rem 0', fontSize: '0.775rem', color: '#64748b' }}>
                    Total of <strong>{permissionsAnalysis.totalGrantedCount}</strong> operational actions granted across authorized accounting modules.
                  </p>

                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                    {permissionsAnalysis.moduleStatusList
                      .filter((m) => m.grantedCount > 0)
                      .map((m) => (
                        <span
                          key={m.id}
                          style={{
                            fontSize: '0.725rem',
                            padding: '0.2rem 0.5rem',
                            borderRadius: '4px',
                            backgroundColor: '#f8fafc',
                            border: '1px solid #cbd5e1',
                            color: '#334155',
                            fontWeight: 500,
                          }}
                        >
                          ✓ {m.name} ({m.accessLabel})
                        </span>
                      ))}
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
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading}>
              Cancel
            </button>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {currentStep > 1 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleBack}
                  disabled={loading}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <ArrowLeft size={15} /> Back
                </button>
              )}

              {currentStep < 3 ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleNext}
                  disabled={loading}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  Next <ArrowRight size={15} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleInitiateSave}
                  disabled={loading}
                  style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  {isEditing ? 'Save Changes' : 'Create User'}
                </button>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Confirmation Dialog Before Final Save */}
      {showConfirmModal && (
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
              maxWidth: '480px',
              width: '100%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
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
              <CheckCircle size={18} color="#2563eb" />
              <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#0f172a' }}>
                {isEditing ? 'Confirm User Updates' : 'Confirm User Creation'}
              </h4>
            </div>

            <div style={{ padding: '1.25rem' }}>
              <p style={{ margin: '0 0 0.85rem 0', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
                Are you sure you want to {isEditing ? 'apply updates to' : 'create the account for'}{' '}
                <strong>{name}</strong> ({email})?
              </p>

              <div
                style={{
                  backgroundColor: '#f8fafc',
                  padding: '0.75rem',
                  borderRadius: '6px',
                  border: '1px solid #e2e8f0',
                  fontSize: '0.8rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.4rem',
                }}
              >
                <div>
                  <span style={{ color: '#64748b' }}>Assigned Role: </span>
                  <strong>{selectedRoleObj ? selectedRoleObj.name : 'Custom'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b' }}>Company Scope: </span>
                  <strong>{selectedCompany ? selectedCompany.name : 'All Companies'}</strong>
                </div>
                <div>
                  <span style={{ color: '#64748b' }}>Effective Actions: </span>
                  <strong>{permissionsAnalysis.totalGrantedCount} operational actions</strong>
                </div>
                {permissionsAnalysis.totalOverridesCount > 0 ? (
                  <div>
                    <span style={{ color: '#64748b' }}>Permission Customization: </span>
                    <strong style={{ color: '#7c3aed' }}>
                      {permissionsAnalysis.totalOverridesCount} overrides (+{permissionsAnalysis.addedOverridesCount} added, -{permissionsAnalysis.revokedOverridesCount} revoked)
                    </strong>
                  </div>
                ) : (
                  <div>
                    <span style={{ color: '#64748b' }}>Permission Customization: </span>
                    <strong style={{ color: '#16a34a' }}>Standard Role Defaults (0 overrides)</strong>
                  </div>
                )}
              </div>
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
                onClick={() => setShowConfirmModal(false)}
                disabled={loading}
              >
                Go Back to Review
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleConfirmSave}
                disabled={loading}
                style={{ minWidth: '110px' }}
              >
                {loading ? <span className="loading-spinner" /> : isEditing ? 'Confirm & Save' : 'Confirm & Create'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
