import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../components/common/Modal.jsx';
import {
  ShieldCheck,
  ShieldAlert,
  Check,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  Edit2,
  Building2,
  Search,
  Layers,
  Clock,
  ChevronDown,
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Lock,
  GitBranch,
  CheckCircle2,
  FolderTree,
} from 'lucide-react';
import { rolesApi } from '../api/roles.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCompany } from '../context/CompanyContext.jsx';

const WIZARD_STEPS = [
  { id: 1, title: 'Role Details' },
  { id: 2, title: 'Modules & Submodules' },
  { id: 3, title: 'CRUD Matrix' },
  { id: 4, title: 'Special Ops & Risk' },
  { id: 5, title: 'Data Scope' },
  { id: 6, title: 'Review & Save' },
];

const MATRIX_COLUMNS = [
  { key: 'view', label: 'View', opTypes: ['view'] },
  { key: 'create', label: 'Create', opTypes: ['create'] },
  { key: 'edit', label: 'Edit', opTypes: ['edit', 'manage_settings'] },
  { key: 'delete', label: 'Delete / Cancel', opTypes: ['delete', 'cancel'] },
  { key: 'approve', label: 'Approve', opTypes: ['approve'] },
  { key: 'reject', label: 'Reject / Rev', opTypes: ['reject', 'reverse'] },
  { key: 'post', label: 'Post', opTypes: ['post'] },
  { key: 'export_import', label: 'Export / Import', opTypes: ['export', 'import'] },
  { key: 'print_download', label: 'Print / DL', opTypes: ['print', 'download'] },
];

const MODE_LABELS = {
  no_access: { label: 'No Access', bg: '#f1f5f9', color: '#64748b', border: '#cbd5e1' },
  read_only: { label: 'Read Only', bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' },
  custom: { label: 'Custom', bg: '#fef3c7', color: '#b45309', border: '#fde68a' },
  full: { label: 'Full Access', bg: '#dcfce7', color: '#15803d', border: '#bbf7d0' },
};

const RISK_STYLES = {
  HIGH: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', dot: '#dc2626' },
  MEDIUM: { bg: '#fffbeb', color: '#b45309', border: '#fde68a', dot: '#d97706' },
  LOW: { bg: '#f0f9ff', color: '#0369a1', border: '#bae6fd', dot: '#0284c7' },
};

const DATA_SCOPE_OPTIONS = [
  {
    id: 'own_records',
    title: 'Own Records',
    description: 'Restrict data visibility to records created by the user.',
  },
  {
    id: 'assigned_records',
    title: 'Assigned Records',
    description: 'User can view and act on records assigned to them or their team.',
  },
  {
    id: 'own_branch',
    title: 'Own Branch',
    description: 'Scoped strictly to the user default / assigned branch only.',
  },
  {
    id: 'selected_branches',
    title: 'Selected Branches',
    description: 'Grant access only to explicitly selected operational branches below.',
  },
  {
    id: 'all_branches',
    title: 'All Branches (Consolidated)',
    description: 'Company-wide consolidated view across every active branch.',
    requiresAllBranches: true,
  },
];

const DEPARTMENT_SUGGESTIONS = [
  'Finance & Accounts',
  'Treasury & Banking',
  'Audit & Compliance',
  'Billing & Receivables',
  'Procurement & Payables',
  'Taxation & Statutory',
  'Operations & Branch Admin',
  'IT & Security',
];

function collectFeatureExecutableKeys(feature) {
  return (feature?.operations || [])
    .filter((o) => o.executable !== false && (!o.comingSoon || o.opType === 'view'))
    .map((o) => o.permissionKey);
}

function collectSubmoduleExecutableKeys(sub) {
  const keys = new Set();
  (sub?.features || []).forEach((f) => collectFeatureExecutableKeys(f).forEach((k) => keys.add(k)));
  return Array.from(keys);
}

function collectModuleExecutableKeys(mod) {
  const keys = new Set();
  (mod?.submodules || []).forEach((s) =>
    collectSubmoduleExecutableKeys(s).forEach((k) => keys.add(k))
  );
  return Array.from(keys);
}

export default function RoleFormModal({ isOpen, onClose, role, duplicateFrom, onSuccess }) {
  const { isSuperAdmin, user } = useAuth();
  const { companies, selectedCompany } = useCompany();
  const canGrantAllBranches = isSuperAdmin || Boolean(user?.canAccessAllBranches || user?.allBranchesAccess);

  const isEditing = !!role;
  const isDuplicating = !!duplicateFrom;

  const [currentStep, setCurrentStep] = useState(1);

  // Step 1: Role Details
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeManuallyEdited, setCodeManuallyEdited] = useState(false);
  const [department, setDepartment] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');
  const [targetCompanyId, setTargetCompanyId] = useState('');

  // Permissions & Tree State (Strictly collapsed by default: top-level modules only)
  const [selectedPermissions, setSelectedPermissions] = useState(new Set());
  const [expandedModules, setExpandedModules] = useState(new Set());
  const [expandedSubmodules, setExpandedSubmodules] = useState(new Set());
  const [expandedFeatures, setExpandedFeatures] = useState(new Set());
  const [expandedMatrixModules, setExpandedMatrixModules] = useState(new Set());
  const [highRiskAcknowledged, setHighRiskAcknowledged] = useState(false);

  // Step 5: Data Access Scope
  const [dataScopeType, setDataScopeType] = useState('own_branch');
  const [scopedBranchIds, setScopedBranchIds] = useState([]);

  // Step 6: Reason
  const [auditReason, setAuditReason] = useState('');

  // Registry from Backend
  const [moduleTree, setModuleTree] = useState([]);
  const [specialOperations, setSpecialOperations] = useState([]);
  const [companyBranches, setCompanyBranches] = useState([]);
  const [allEligiblePerms, setAllEligiblePerms] = useState(new Set());
  const [companyPolicy, setCompanyPolicy] = useState(null);
  const [loadingRegistry, setLoadingRegistry] = useState(false);

  const [treeSearch, setTreeSearch] = useState('');
  const [matrixSearch, setMatrixSearch] = useState('');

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
    if (!isOpen) return;
    setLoadingRegistry(true);
    rolesApi
      .getPermissionsRegistry(targetCompanyId || undefined)
      .then((res) => {
        const tree = res.moduleTree || [];
        setModuleTree(tree);
        setSpecialOperations(res.specialOperations || []);
        setCompanyBranches(res.companyBranches || []);
        const eligible = new Set(res.allPermissions || []);
        setAllEligiblePerms(eligible);
        if (!isSuperAdmin && eligible.size > 0) {
          setSelectedPermissions((prev) => new Set(Array.from(prev).filter((p) => eligible.has(p))));
        }
        setCompanyPolicy(res.companyPolicy || null);
      })
      .catch(() => {
        setModuleTree([]);
        setSpecialOperations([]);
      })
      .finally(() => setLoadingRegistry(false));
  }, [isOpen, targetCompanyId, isSuperAdmin]);

  useEffect(() => {
    if (!isOpen) return;
    setExpandedModules(new Set());
    setExpandedSubmodules(new Set());
    setExpandedFeatures(new Set());
    setExpandedMatrixModules(new Set());
    setCurrentStep(1);
    setError('');
    setValidationErrors({});
    setTreeSearch('');
    setMatrixSearch('');
    setAuditReason('');
    setExpandedMatrixModules(new Set());

    if (role) {
      setName(role.name || '');
      setCode(role.code || '');
      setCodeManuallyEdited(Boolean(role.code));
      setDepartment(role.department || '');
      setDescription(role.description || '');
      setStatus(role.status || 'active');
      setSelectedPermissions(new Set(role.permissions || []));
      setDataScopeType(role.dataAccessScope?.type || 'own_branch');
      setScopedBranchIds((role.dataAccessScope?.branchIds || []).map((b) => String(b._id || b)));
      setHighRiskAcknowledged(Boolean(role.highRiskAcknowledged));
    } else if (duplicateFrom) {
      const copyName = `${duplicateFrom.name} (Copy)`;
      setName(copyName);
      setCode(duplicateFrom.code ? `${duplicateFrom.code}_COPY` : '');
      setCodeManuallyEdited(false);
      setDepartment(duplicateFrom.department || '');
      setDescription(duplicateFrom.description || '');
      setStatus('active');
      setSelectedPermissions(new Set(duplicateFrom.permissions || []));
      setDataScopeType(duplicateFrom.dataAccessScope?.type || 'own_branch');
      setScopedBranchIds(
        (duplicateFrom.dataAccessScope?.branchIds || []).map((b) => String(b._id || b))
      );
      setHighRiskAcknowledged(false);
    } else {
      setName('');
      setCode('');
      setCodeManuallyEdited(false);
      setDepartment('Finance & Accounts');
      setDescription('');
      setStatus('active');
      setSelectedPermissions(new Set());
      setDataScopeType('own_branch');
      setScopedBranchIds([]);
      setHighRiskAcknowledged(false);
    }
  }, [isOpen, role, duplicateFrom]);

  // Auto-generate suggested uppercase role code as admin types Role Name
  const handleNameChange = (val) => {
    setName(val);
    if (validationErrors.name) setValidationErrors((prev) => ({ ...prev, name: null }));
    if (!isEditing && !codeManuallyEdited) {
      const suggested = val
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 28);
      setCode(suggested);
    }
  };

  // Filtered Module Trees for Step 2 & Step 3
  const filterTreeByQuery = (query) => {
    const q = query.trim().toLowerCase();
    if (!q) return moduleTree;
    return moduleTree
      .map((mod) => {
        const modHit =
          mod.name.toLowerCase().includes(q) || (mod.description || '').toLowerCase().includes(q);
        if (modHit) return mod;
        const matchedSubs = (mod.submodules || []).filter(
          (sub) =>
            sub.name.toLowerCase().includes(q) ||
            (sub.features || []).some((f) => f.name.toLowerCase().includes(q))
        );
        if (matchedSubs.length === 0) return null;
        return { ...mod, submodules: matchedSubs };
      })
      .filter(Boolean);
  };

  const filteredTree = useMemo(() => filterTreeByQuery(treeSearch), [moduleTree, treeSearch]);
  const filteredMatrixTree = useMemo(() => filterTreeByQuery(matrixSearch), [moduleTree, matrixSearch]);

  // Risk calculation from currently selected permissions
  const operationLookup = useMemo(() => {
    const map = new Map();
    moduleTree.forEach((m) =>
      (m.submodules || []).forEach((s) =>
        (s.features || []).forEach((f) =>
          (f.operations || []).forEach((o) => {
            if (!map.has(o.permissionKey)) {
              map.set(o.permissionKey, {
                ...o,
                moduleName: m.name,
                submoduleName: s.name,
                featureName: f.name,
              });
            }
          })
        )
      )
    );
    return map;
  }, [moduleTree]);

  const riskBreakdown = useMemo(() => {
    const high = [];
    const medium = [];
    const low = [];
    Array.from(selectedPermissions).forEach((perm) => {
      const meta = operationLookup.get(perm);
      const risk = meta?.risk || (perm.endsWith('.delete') || perm.endsWith('.approve') || perm.endsWith('.cancel') || perm.endsWith('.reverse') || perm.endsWith('.override') || perm.endsWith('.manage') ? 'HIGH' : perm.endsWith('.create') || perm.endsWith('.update') || perm.endsWith('.post') ? 'MEDIUM' : 'LOW');
      const entry = {
        permissionKey: perm,
        label: meta?.label || perm,
        moduleName: meta?.moduleName || perm.split('.')[0],
        risk,
      };
      if (risk === 'HIGH') high.push(entry);
      else if (risk === 'MEDIUM') medium.push(entry);
      else low.push(entry);
    });
    return { high, medium, low };
  }, [selectedPermissions, operationLookup]);

  // Toggle helpers
  const togglePermissionKeys = (keys, shouldEnable) => {
    setSelectedPermissions((prev) => {
      const next = new Set(prev);
      keys.forEach((k) => {
        if (shouldEnable) next.add(k);
        else next.delete(k);
      });
      return next;
    });
  };

  const getKeysSelectionState = (keys) => {
    if (!keys || keys.length === 0) return { checked: false, partial: false, count: 0 };
    const selectedCount = keys.filter((k) => selectedPermissions.has(k)).length;
    return {
      checked: selectedCount === keys.length,
      partial: selectedCount > 0 && selectedCount < keys.length,
      count: selectedCount,
    };
  };

  const getColumnKeysForList = (opsList, col) => {
    const keys = new Set();
    opsList.forEach((o) => {
      if (o.executable === false || (o.comingSoon && o.opType !== 'view')) return;
      if (col.opTypes.includes(o.opType)) keys.add(o.permissionKey);
    });
    return Array.from(keys);
  };

  const getAllOpsFromModule = (mod) =>
    (mod.submodules || []).flatMap((s) => (s.features || []).flatMap((f) => f.operations || []));

  const getAllOpsFromSubmodule = (sub) =>
    (sub.features || []).flatMap((f) => f.operations || []);

  const getNodeAccessMode = (execKeys, opsList) => {
    if (execKeys.length === 0) return 'no_access';
    const selectedCount = execKeys.filter((k) => selectedPermissions.has(k)).length;
    if (selectedCount === 0) return 'no_access';
    if (selectedCount === execKeys.length) return 'full';
    const viewKeys = opsList.filter((o) => o.opType === 'view').map((o) => o.permissionKey);
    const nonViewSelected = execKeys
      .filter((k) => !viewKeys.includes(k))
      .some((k) => selectedPermissions.has(k));
    if (!nonViewSelected && viewKeys.some((k) => selectedPermissions.has(k))) return 'read_only';
    return 'custom';
  };

  const handleSetNodeAccessMode = (execKeys, opsList, mode) => {
    if (mode === 'no_access') {
      togglePermissionKeys(execKeys, false);
    } else if (mode === 'full') {
      togglePermissionKeys(execKeys, true);
    } else if (mode === 'read_only') {
      const viewKeys = opsList
        .filter((o) => o.opType === 'view' && o.executable !== false)
        .map((o) => o.permissionKey);
      togglePermissionKeys(execKeys, false);
      togglePermissionKeys(viewKeys, true);
    }
  };

  const handleSelectAllPermitted = () => {
    const all = new Set();
    moduleTree.forEach((m) => {
      if (m.comingSoon) return; // Never select Coming Soon modules automatically
      collectModuleExecutableKeys(m).forEach((k) => all.add(k));
    });
    setSelectedPermissions(all);
  };

  const handleClearAll = () => {
    setSelectedPermissions(new Set());
  };

  const validateStep = (step) => {
    const errors = {};
    if (step === 1) {
      if (!name.trim()) {
        errors.name = 'Role name is required.';
      } else if (name.trim().length > 100) {
        errors.name = 'Role name cannot exceed 100 characters.';
      }
      if (code.trim() && !/^[A-Z0-9_-]{2,40}$/.test(code.trim().toUpperCase())) {
        errors.code = 'Role code must be 2–40 uppercase letters, digits, dashes, or underscores.';
      }
    }
    if (step === 3 && selectedPermissions.size === 0) {
      errors.permissions = 'Please assign at least one module or operation permission before proceeding.';
    }
    if (step === 4 && riskBreakdown.high.length > 0 && !highRiskAcknowledged) {
      errors.risk = 'Please acknowledge the high-risk permission security warning to proceed.';
    }
    if (step === 5 && dataScopeType === 'selected_branches' && scopedBranchIds.length === 0) {
      errors.dataScope = 'Please select at least one branch for Selected Branches scope.';
    }
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(6, prev + 1));
    }
  };

  const handleStepClick = (targetStepId) => {
    if (targetStepId <= currentStep) {
      setCurrentStep(targetStepId);
      return;
    }
    if (validateStep(currentStep)) {
      setCurrentStep(targetStepId);
    }
  };

  const handleSubmit = async () => {
    if (selectedPermissions.size === 0) {
      setError('At least one permission must be granted.');
      return;
    }
    if (riskBreakdown.high.length > 0 && !highRiskAcknowledged) {
      setCurrentStep(4);
      setValidationErrors({
        risk: 'Please acknowledge the high-risk permissions warning before saving.',
      });
      return;
    }

    setError('');
    setSaving(true);
    try {
      const permsArray = Array.from(selectedPermissions);
      const selectedModulesList = moduleTree
        .filter((m) => collectModuleExecutableKeys(m).some((k) => selectedPermissions.has(k)))
        .map((m) => m.id);
      const selectedSubmodulesList = [];
      moduleTree.forEach((m) =>
        (m.submodules || []).forEach((s) => {
          if (collectSubmoduleExecutableKeys(s).some((k) => selectedPermissions.has(k))) {
            selectedSubmodulesList.push(`${m.id}.${s.id}`);
          }
        })
      );

      const payload = {
        name: name.trim(),
        code: code.trim().toUpperCase(),
        department: department.trim(),
        description: description.trim(),
        status,
        permissions: permsArray,
        specialPermissions: riskBreakdown.high.map((h) => h.permissionKey),
        dataAccessScope: {
          type: dataScopeType,
          branchIds: dataScopeType === 'selected_branches' ? scopedBranchIds : [],
        },
        highRiskAcknowledged: riskBreakdown.high.length === 0 ? true : highRiskAcknowledged,
        moduleTreeSelections: {
          modules: selectedModulesList,
          submodules: selectedSubmodulesList,
        },
        schemaVersion: 2,
        reason: auditReason.trim(),
      };

      if (isEditing) {
        await rolesApi.update(role._id, payload);
      } else {
        await rolesApi.create({
          ...payload,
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

  // Summary counts for Review & Step 2/3 badges
  const summaryStats = useMemo(() => {
    const selectedModules = [];
    const selectedSubmodules = [];

    moduleTree.forEach((m) => {
      const mKeys = collectModuleExecutableKeys(m);
      const grantedInMod = mKeys.filter((k) => selectedPermissions.has(k));
      if (grantedInMod.length > 0) {
        selectedModules.push({
          ...m,
          grantedCount: grantedInMod.length,
          grantedKeys: grantedInMod,
        });
        (m.submodules || []).forEach((s) => {
          const sKeys = collectSubmoduleExecutableKeys(s);
          const grantedInSub = sKeys.filter((k) => selectedPermissions.has(k));
          if (grantedInSub.length > 0) {
            selectedSubmodules.push({
              moduleName: m.name,
              name: s.name,
              grantedCount: grantedInSub.length,
            });
          }
        });
      }
    });

    return {
      selectedModules,
      selectedSubmodules,
      totalPermissions: selectedPermissions.size,
      highRiskCount: riskBreakdown.high.length,
    };
  }, [moduleTree, selectedPermissions, riskBreakdown.high.length]);

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isEditing
          ? `Edit Role & Permissions — ${role.name}`
          : isDuplicating
          ? `Clone Role — ${duplicateFrom.name}`
          : 'Create Enterprise RBAC Role'
      }
      maxWidth="1180px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: '86vh', overflow: 'hidden' }}>
        {/* 6-Step Progress Stepper */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.5rem',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {WIZARD_STEPS.map((st, idx) => {
              const isActive = currentStep === st.id;
              const isCompleted = currentStep > st.id;
              return (
                <React.Fragment key={st.id}>
                  <button
                    type="button"
                    onClick={() => handleStepClick(st.id)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      padding: '0.32rem 0.65rem',
                      borderRadius: '9999px',
                      border: `1px solid ${
                        isActive ? '#2563eb' : isCompleted ? '#bbf7d0' : '#e2e8f0'
                      }`,
                      backgroundColor: isActive ? '#eff6ff' : isCompleted ? '#f0fdf4' : '#ffffff',
                      color: isActive ? '#1d4ed8' : isCompleted ? '#15803d' : '#64748b',
                      fontSize: '0.76rem',
                      fontWeight: isActive ? 700 : 600,
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        width: '18px',
                        height: '18px',
                        borderRadius: '50%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        backgroundColor: isActive ? '#2563eb' : isCompleted ? '#16a34a' : '#cbd5e1',
                        color: '#ffffff',
                      }}
                    >
                      {isCompleted ? <Check size={11} /> : st.id}
                    </span>
                    <span>{st.title}</span>
                  </button>
                  {idx < WIZARD_STEPS.length - 1 && (
                    <span style={{ color: '#cbd5e1', fontSize: '0.75rem' }}>›</span>
                  )}
                </React.Fragment>
              );
            })}
          </div>

          <div style={{ fontSize: '0.76rem', fontWeight: 700, color: '#2563eb', backgroundColor: '#eff6ff', padding: '0.25rem 0.65rem', borderRadius: '9999px', border: '1px solid #bfdbfe' }}>
            {selectedPermissions.size} Permissions • Risk:{' '}
            {riskBreakdown.high.length > 0 ? 'HIGH' : riskBreakdown.medium.length > 0 ? 'MEDIUM' : 'LOW'}
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="modal-body" style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1 }}>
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

          {/* STEP 1: Role Details */}
          {currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1.2rem 1.35rem',
                }}
              >
                <h4 style={{ margin: '0 0 0.9rem', fontSize: '0.95rem', fontWeight: 700, color: '#0f172a' }}>
                  1. Role Identity & Metadata
                </h4>

                <div style={{ display: 'grid', gridTemplateColumns: '1.5fr 1fr 1fr', gap: '1rem', marginBottom: '0.9rem' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Role Name <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="text"
                      className={`form-input ${validationErrors.name ? 'is-invalid' : ''}`}
                      placeholder="e.g. Finance Controller, Branch Accountant"
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      disabled={role?.isSystem}
                    />
                    {validationErrors.name && (
                      <span style={{ color: '#dc2626', fontSize: '0.76rem' }}>{validationErrors.name}</span>
                    )}
                  </div>

                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Unique Role Code
                    </label>
                    <input
                      type="text"
                      className={`form-input ${validationErrors.code ? 'is-invalid' : ''}`}
                      placeholder="e.g. FIN_CTRL"
                      value={code}
                      onChange={(e) => {
                        setCodeManuallyEdited(true);
                        setCode(e.target.value.toUpperCase());
                        if (validationErrors.code) setValidationErrors((p) => ({ ...p, code: null }));
                      }}
                      disabled={role?.isSystem}
                      style={{ fontFamily: 'monospace' }}
                    />
                    {validationErrors.code && (
                      <span style={{ color: '#dc2626', fontSize: '0.76rem' }}>{validationErrors.code}</span>
                    )}
                  </div>

                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Department
                    </label>
                    <input
                      type="text"
                      list="rbac-department-list"
                      className="form-input"
                      placeholder="e.g. Finance & Accounts"
                      value={department}
                      onChange={(e) => setDepartment(e.target.value)}
                    />
                    <datalist id="rbac-department-list">
                      {DEPARTMENT_SUGGESTIONS.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1.75fr 1fr', gap: '1rem' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Description
                    </label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Describe responsibilities, approval authority, and operational scope..."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div>
                    <label className="form-label" style={{ fontWeight: 600 }}>
                      Status
                    </label>
                    <select
                      className="form-select"
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      disabled={role?.isSystem}
                    >
                      <option value="active">Active (Grants Access)</option>
                      <option value="inactive">Inactive (Suspended)</option>
                    </select>
                  </div>
                </div>

                {/* Target Company Scope */}
                <div style={{ marginTop: '1rem', paddingTop: '0.9rem', borderTop: '1px solid #f1f5f9' }}>
                  <label className="form-label" style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Building2 size={14} color="#2563eb" /> Multi-Tenant Company Ownership
                  </label>
                  {isSuperAdmin && !isEditing ? (
                    <select
                      className="form-select"
                      value={targetCompanyId}
                      onChange={(e) => setTargetCompanyId(e.target.value)}
                    >
                      <option value="">-- Global Role (No specific company) --</option>
                      {companies.map((c) => (
                        <option key={c._id} value={c._id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div
                      style={{
                        padding: '0.5rem 0.8rem',
                        backgroundColor: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        borderRadius: '6px',
                        fontSize: '0.82rem',
                        color: '#1e40af',
                        fontWeight: 600,
                      }}
                    >
                      Isolated to Company:{' '}
                      {companies.find((c) => c._id === targetCompanyId)?.name ||
                        selectedCompany?.name ||
                        role?.company?.name ||
                        'Global System Role'}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Hierarchical Module & Submodule Selection Tree */}
          {currentStep === 2 && (
            <div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '0.75rem',
                  marginBottom: '0.9rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ position: 'relative', flex: 1, minWidth: '240px' }}>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Search ERP modules, submodules, or screens..."
                    style={{ paddingLeft: '2.2rem', height: '36px' }}
                    value={treeSearch}
                    onChange={(e) => setTreeSearch(e.target.value)}
                  />
                  <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '0.75rem', top: '50%', transform: 'translateY(-50%)' }} />
                </div>

                <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.76rem', padding: '0.35rem 0.65rem' }}
                    onClick={() => {
                      const allModIds = new Set();
                      const allSubIds = new Set();
                      const allFeatIds = new Set();
                      moduleTree.forEach((m) => {
                        allModIds.add(m.id);
                        (m.submodules || []).forEach((s) => {
                          allSubIds.add(`${m.id}::${s.id}`);
                          (s.features || []).forEach((f) => allFeatIds.add(`${m.id}::${s.id}::${f.id}`));
                        });
                      });
                      setExpandedModules(allModIds);
                      setExpandedSubmodules(allSubIds);
                      setExpandedFeatures(allFeatIds);
                    }}
                  >
                    <ChevronsDown size={13} /> Expand All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.76rem', padding: '0.35rem 0.65rem' }}
                    onClick={() => {
                      setExpandedModules(new Set());
                      setExpandedSubmodules(new Set());
                      setExpandedFeatures(new Set());
                    }}
                  >
                    <ChevronsUp size={13} /> Collapse All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.76rem', padding: '0.35rem 0.65rem', color: '#16a34a' }}
                    onClick={handleSelectAllPermitted}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.76rem', padding: '0.35rem 0.65rem', color: '#dc2626' }}
                    onClick={handleClearAll}
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              {loadingRegistry ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  Loading ERP Module Hierarchy...
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                  {filteredTree.map((mod) => {
                    const isExpanded = expandedModules.has(mod.id);
                    const modKeys = collectModuleExecutableKeys(mod);
                    const modState = getKeysSelectionState(modKeys);
                    return (
                      <div
                        key={mod.id}
                        style={{
                          border: `1px solid ${modState.checked || modState.partial ? '#bfdbfe' : '#e2e8f0'}`,
                          borderRadius: '8px',
                          backgroundColor: '#ffffff',
                          overflow: 'hidden',
                        }}
                      >
                        {/* Level 1: Module Row */}
                        <div
                          style={{
                            padding: '0.75rem 1rem',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '0.75rem',
                            backgroundColor: '#f8fafc',
                            borderBottom: isExpanded ? '1px solid #e2e8f0' : 'none',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: 1 }}>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedModules((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(mod.id)) next.delete(mod.id);
                                  else next.add(mod.id);
                                  return next;
                                })
                              }
                              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#475569', display: 'flex', padding: 2 }}
                              title={isExpanded ? 'Collapse Module' : 'Expand Module to view Submodules'}
                            >
                              {isExpanded ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                            </button>

                            <input
                              type="checkbox"
                              checked={modState.checked}
                              disabled={modKeys.length === 0}
                              onChange={(e) => togglePermissionKeys(modKeys, e.target.checked)}
                              style={{ width: '16px', height: '16px', accentColor: '#2563eb', cursor: 'pointer' }}
                            />

                            <div
                              onClick={() =>
                                setExpandedModules((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(mod.id)) next.delete(mod.id);
                                  else next.add(mod.id);
                                  return next;
                                })
                              }
                              style={{ cursor: 'pointer', flex: 1 }}
                            >
                              <div style={{ fontWeight: 700, fontSize: '0.9rem', color: '#0f172a' }}>
                                {mod.name}
                              </div>
                              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{mod.description}</div>
                            </div>
                          </div>

                          <div style={{ fontSize: '0.75rem', fontWeight: 600, color: modState.count > 0 ? '#2563eb' : '#94a3b8' }}>
                            {modState.count} / {modKeys.length} selected
                          </div>
                        </div>

                        {/* Level 2: Submodules */}
                        {isExpanded && (
                          <div style={{ padding: '0.7rem 1rem 0.8rem 2.25rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                            {(mod.submodules || []).map((sub) => {
                              const subUid = `${mod.id}::${sub.id}`;
                              const subExpanded = expandedSubmodules.has(subUid);
                              const subKeys = collectSubmoduleExecutableKeys(sub);
                              const subState = getKeysSelectionState(subKeys);
                              return (
                                <div
                                  key={sub.id}
                                  style={{
                                    border: '1px solid #e2e8f0',
                                    borderRadius: '6px',
                                    backgroundColor: '#ffffff',
                                    overflow: 'hidden',
                                  }}
                                >
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: '0.5rem',
                                      padding: '0.55rem 0.85rem',
                                      backgroundColor: '#f8fafc',
                                      borderBottom: subExpanded ? '1px solid #e2e8f0' : 'none',
                                    }}
                                  >
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedSubmodules((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(subUid)) next.delete(subUid);
                                            else next.add(subUid);
                                            return next;
                                          })
                                        }
                                        style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#475569', display: 'flex', padding: 2 }}
                                        title={subExpanded ? 'Collapse Submodule' : 'Expand Submodule to view Features'}
                                      >
                                        {subExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                      </button>
                                      <input
                                        type="checkbox"
                                        checked={subState.checked}
                                        disabled={subKeys.length === 0}
                                        onChange={(e) => togglePermissionKeys(subKeys, e.target.checked)}
                                        style={{ accentColor: '#2563eb', cursor: 'pointer' }}
                                      />
                                      <span
                                        onClick={() =>
                                          setExpandedSubmodules((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(subUid)) next.delete(subUid);
                                            else next.add(subUid);
                                            return next;
                                          })
                                        }
                                        style={{ fontWeight: 600, fontSize: '0.84rem', color: '#1e293b', cursor: 'pointer' }}
                                      >
                                        {sub.name}
                                      </span>
                                    </div>
                                    <span style={{ fontSize: '0.72rem', color: subState.count > 0 ? '#2563eb' : '#64748b', fontWeight: 600 }}>
                                      {subState.count}/{subKeys.length} selected
                                    </span>
                                  </div>

                                  {/* Level 3: Features / Screens */}
                                  {subExpanded && (
                                    <div style={{ padding: '0.55rem 0.85rem 0.65rem 2rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                                      {(sub.features || []).map((feat) => {
                                        const featUid = `${mod.id}::${sub.id}::${feat.id}`;
                                        const featExpanded = expandedFeatures.has(featUid);
                                        const fKeys = collectFeatureExecutableKeys(feat);
                                        const fState = getKeysSelectionState(fKeys);
                                        const ops = (feat.operations || []).filter((o) => o.executable !== false);

                                        return (
                                          <div
                                            key={feat.id}
                                            style={{
                                              border: `1px solid ${fState.checked ? '#93c5fd' : '#e2e8f0'}`,
                                              borderRadius: '6px',
                                              backgroundColor: '#ffffff',
                                            }}
                                          >
                                            <div
                                              style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                gap: '0.5rem',
                                                padding: '0.45rem 0.7rem',
                                                backgroundColor: fState.checked ? '#eff6ff' : '#fafafa',
                                                borderBottom: featExpanded ? '1px solid #e2e8f0' : 'none',
                                              }}
                                            >
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setExpandedFeatures((prev) => {
                                                      const next = new Set(prev);
                                                      if (next.has(featUid)) next.delete(featUid);
                                                      else next.add(featUid);
                                                      return next;
                                                    })
                                                  }
                                                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', display: 'flex', padding: 1 }}
                                                  title={featExpanded ? 'Hide Operations' : 'Expand Feature to select Operations'}
                                                >
                                                  {featExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                                </button>
                                                <input
                                                  type="checkbox"
                                                  checked={fState.checked}
                                                  disabled={fKeys.length === 0}
                                                  onChange={(e) => togglePermissionKeys(fKeys, e.target.checked)}
                                                  style={{ accentColor: '#2563eb', cursor: 'pointer' }}
                                                />
                                                <span
                                                  onClick={() =>
                                                    setExpandedFeatures((prev) => {
                                                      const next = new Set(prev);
                                                      if (next.has(featUid)) next.delete(featUid);
                                                      else next.add(featUid);
                                                      return next;
                                                    })
                                                  }
                                                  style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}
                                                >
                                                  {feat.name}
                                                </span>
                                              </div>
                                              <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                                                {fState.count}/{fKeys.length} actions
                                              </span>
                                            </div>

                                            {/* Level 4: Applicable Operations / Actions */}
                                            {featExpanded && (
                                              <div
                                                style={{
                                                  padding: '0.55rem 0.8rem 0.6rem 2rem',
                                                  display: 'flex',
                                                  flexWrap: 'wrap',
                                                  gap: '0.5rem 0.9rem',
                                                  backgroundColor: '#ffffff',
                                                }}
                                              >
                                                {ops.map((op) => {
                                                  const checked = selectedPermissions.has(op.permissionKey);
                                                  return (
                                                    <label
                                                      key={op.permissionKey}
                                                      style={{
                                                        display: 'inline-flex',
                                                        alignItems: 'center',
                                                        gap: '0.38rem',
                                                        fontSize: '0.76rem',
                                                        fontWeight: checked ? 600 : 500,
                                                        color: checked ? '#1e40af' : '#475569',
                                                        cursor: 'pointer',
                                                        padding: '0.2rem 0.5rem',
                                                        borderRadius: '4px',
                                                        backgroundColor: checked ? '#eff6ff' : '#f8fafc',
                                                        border: `1px solid ${checked ? '#93c5fd' : '#e2e8f0'}`,
                                                      }}
                                                    >
                                                      <input
                                                        type="checkbox"
                                                        checked={checked}
                                                        onChange={(e) => togglePermissionKeys([op.permissionKey], e.target.checked)}
                                                        style={{ accentColor: '#2563eb' }}
                                                      />
                                                      <span>{op.label}</span>
                                                    </label>
                                                  );
                                                })}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* STEP 3: CRUD Checklist Matrix */}
          {currentStep === 3 && (
            <div>
              {validationErrors.permissions && (
                <div style={{ padding: '0.6rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#b91c1c', fontSize: '0.8rem', marginBottom: '0.8rem' }}>
                  {validationErrors.permissions}
                </div>
              )}

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '0.75rem',
                  marginBottom: '0.85rem',
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ position: 'relative', flex: 1, minWidth: '220px' }}>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Filter matrix by module, submodule, or screen..."
                    style={{ paddingLeft: '2.2rem', height: '34px' }}
                    value={matrixSearch}
                    onChange={(e) => setMatrixSearch(e.target.value)}
                  />
                  <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: '0.7rem', top: '50%', transform: 'translateY(-50%)' }} />
                </div>

                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem' }}
                    onClick={() => setExpandedMatrixModules(new Set(moduleTree.map((m) => m.id)))}
                  >
                    <ChevronsDown size={13} /> Expand All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem' }}
                    onClick={() => setExpandedMatrixModules(new Set())}
                  >
                    <ChevronsUp size={13} /> Collapse All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem', color: '#16a34a' }}
                    onClick={handleSelectAllPermitted}
                  >
                    Select All
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.74rem', padding: '0.3rem 0.6rem', color: '#dc2626' }}
                    onClick={handleClearAll}
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              <div className="table-container" style={{ border: '1px solid #cbd5e1', borderRadius: '8px', overflowX: 'auto' }}>
                <table className="data-table" style={{ fontSize: '0.78rem', width: '100%' }}>
                  <thead>
                    <tr style={{ backgroundColor: '#f1f5f9' }}>
                      <th style={{ minWidth: '250px' }}>Module / Submodule / Feature</th>
                      {MATRIX_COLUMNS.map((col) => (
                        <th key={col.key} style={{ textAlign: 'center', minWidth: '68px', whiteSpace: 'nowrap', fontSize: '0.72rem' }}>
                          {col.label}
                        </th>
                      ))}
                      <th style={{ minWidth: '120px' }}>Access Mode</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMatrixTree.map((mod) => {
                      const isExpanded = expandedMatrixModules.has(mod.id);
                      const modOps = getAllOpsFromModule(mod);
                      const modExecKeys = collectModuleExecutableKeys(mod);
                      const modMode = getNodeAccessMode(modExecKeys, modOps);
                      const modeMeta = MODE_LABELS[modMode];

                      return (
                        <React.Fragment key={mod.id}>
                          {/* Level 1: Module Row */}
                          <tr style={{ backgroundColor: mod.comingSoon ? '#f8fafc' : '#eff6ff', fontWeight: 700 }}>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedMatrixModules((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(mod.id)) next.delete(mod.id);
                                      else next.add(mod.id);
                                      return next;
                                    })
                                  }
                                  style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', padding: 2, color: '#334155' }}
                                >
                                  {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                                </button>
                                <span>{mod.name}</span>
                                {mod.comingSoon && (
                                  <span style={{ fontSize: '0.62rem', backgroundColor: '#fef3c7', color: '#92400e', padding: '1px 5px', borderRadius: '4px' }}>
                                    Coming Soon
                                  </span>
                                )}
                              </div>
                            </td>

                            {MATRIX_COLUMNS.map((col) => {
                              const colKeys = getColumnKeysForList(modOps, col);
                              const colState = getKeysSelectionState(colKeys);
                              const disabled = colKeys.length === 0 || (mod.comingSoon && col.key !== 'view');
                              return (
                                <td key={col.key} style={{ textAlign: 'center' }}>
                                  {colKeys.length > 0 ? (
                                    <input
                                      type="checkbox"
                                      checked={colState.checked}
                                      disabled={disabled}
                                      onChange={(e) => togglePermissionKeys(colKeys, e.target.checked)}
                                      style={{ accentColor: '#2563eb', cursor: disabled ? 'not-allowed' : 'pointer' }}
                                      title={disabled ? 'Coming Soon (Unavailable)' : `Toggle ${col.label} across ${mod.name}`}
                                    />
                                  ) : (
                                    <span style={{ color: '#cbd5e1' }}>—</span>
                                  )}
                                </td>
                              );
                            })}

                            <td>
                              {mod.comingSoon ? (
                                <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: 600 }}>Locked</span>
                              ) : (
                                <select
                                  value={modMode}
                                  onChange={(e) => handleSetNodeAccessMode(modExecKeys, modOps, e.target.value)}
                                  style={{
                                    width: '100%',
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    padding: '0.2rem 0.4rem',
                                    borderRadius: '4px',
                                    backgroundColor: modeMeta.bg,
                                    color: modeMeta.color,
                                    border: `1px solid ${modeMeta.border}`,
                                  }}
                                >
                                  <option value="no_access">No Access</option>
                                  <option value="read_only">Read Only</option>
                                  <option value="custom">Custom</option>
                                  <option value="full">Full Access</option>
                                </select>
                              )}
                            </td>
                          </tr>

                          {/* Level 2 & Level 3: Submodules & Features */}
                          {isExpanded &&
                            (mod.submodules || []).map((sub) => {
                              const subOps = getAllOpsFromSubmodule(sub);
                              const subExecKeys = collectSubmoduleExecutableKeys(sub);
                              const subMode = getNodeAccessMode(subExecKeys, subOps);
                              const subModeMeta = MODE_LABELS[subMode];

                              return (
                                <React.Fragment key={sub.id}>
                                  <tr style={{ backgroundColor: '#f8fafc', fontWeight: 600 }}>
                                    <td style={{ paddingLeft: '1.85rem', color: '#1e293b' }}>
                                      ↳ {sub.name}
                                    </td>
                                    {MATRIX_COLUMNS.map((col) => {
                                      const colKeys = getColumnKeysForList(subOps, col);
                                      const colState = getKeysSelectionState(colKeys);
                                      const disabled = colKeys.length === 0 || (mod.comingSoon && col.key !== 'view');
                                      return (
                                        <td key={col.key} style={{ textAlign: 'center' }}>
                                          {colKeys.length > 0 ? (
                                            <input
                                              type="checkbox"
                                              checked={colState.checked}
                                              disabled={disabled}
                                              onChange={(e) => togglePermissionKeys(colKeys, e.target.checked)}
                                              style={{ accentColor: '#2563eb' }}
                                            />
                                          ) : (
                                            <span style={{ color: '#cbd5e1' }}>—</span>
                                          )}
                                        </td>
                                      );
                                    })}
                                    <td>
                                      {!mod.comingSoon && (
                                        <select
                                          value={subMode}
                                          onChange={(e) => handleSetNodeAccessMode(subExecKeys, subOps, e.target.value)}
                                          style={{
                                            width: '100%',
                                            fontSize: '0.7rem',
                                            fontWeight: 600,
                                            padding: '0.15rem 0.35rem',
                                            borderRadius: '4px',
                                            backgroundColor: subModeMeta.bg,
                                            color: subModeMeta.color,
                                            border: `1px solid ${subModeMeta.border}`,
                                          }}
                                        >
                                          <option value="no_access">No Access</option>
                                          <option value="read_only">Read Only</option>
                                          <option value="custom">Custom</option>
                                          <option value="full">Full Access</option>
                                        </select>
                                      )}
                                    </td>
                                  </tr>

                                  {(sub.features || []).map((feat) => {
                                    const featOps = feat.operations || [];
                                    const featExecKeys = collectFeatureExecutableKeys(feat);
                                    const featMode = getNodeAccessMode(featExecKeys, featOps);
                                    return (
                                      <tr key={feat.id} style={{ backgroundColor: '#ffffff' }}>
                                        <td style={{ paddingLeft: '3rem', color: '#475569' }}>• {feat.name}</td>
                                        {MATRIX_COLUMNS.map((col) => {
                                          const colKeys = getColumnKeysForList(featOps, col);
                                          const colState = getKeysSelectionState(colKeys);
                                          const disabled = colKeys.length === 0 || (mod.comingSoon && col.key !== 'view');
                                          return (
                                            <td key={col.key} style={{ textAlign: 'center' }}>
                                              {colKeys.length > 0 ? (
                                                <input
                                                  type="checkbox"
                                                  checked={colState.checked}
                                                  disabled={disabled}
                                                  onChange={(e) => togglePermissionKeys(colKeys, e.target.checked)}
                                                  style={{ accentColor: '#2563eb' }}
                                                  title={colKeys.join(', ')}
                                                />
                                              ) : (
                                                <span style={{ color: '#e2e8f0' }}>—</span>
                                              )}
                                            </td>
                                          );
                                        })}
                                        <td style={{ fontSize: '0.68rem', fontWeight: 600, color: MODE_LABELS[featMode].color }}>
                                          {MODE_LABELS[featMode].label}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </React.Fragment>
                              );
                            })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* STEP 4: Special Operations & Risk Classification */}
          {currentStep === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.85rem' }}>
                <div style={{ padding: '0.9rem 1rem', borderRadius: '8px', border: `1px solid ${RISK_STYLES.LOW.border}`, backgroundColor: RISK_STYLES.LOW.bg }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: RISK_STYLES.LOW.color }}>LOW RISK OPERATIONS</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 800, color: RISK_STYLES.LOW.color, marginTop: 4 }}>{riskBreakdown.low.length}</div>
                  <div style={{ fontSize: '0.72rem', color: '#475569' }}>View, Print, Export, Download</div>
                </div>
                <div style={{ padding: '0.9rem 1rem', borderRadius: '8px', border: `1px solid ${RISK_STYLES.MEDIUM.border}`, backgroundColor: RISK_STYLES.MEDIUM.bg }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: RISK_STYLES.MEDIUM.color }}>MEDIUM RISK OPERATIONS</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 800, color: RISK_STYLES.MEDIUM.color, marginTop: 4 }}>{riskBreakdown.medium.length}</div>
                  <div style={{ fontSize: '0.72rem', color: '#475569' }}>Create, Edit, Post, Reconcile, Import</div>
                </div>
                <div style={{ padding: '0.9rem 1rem', borderRadius: '8px', border: `1px solid ${RISK_STYLES.HIGH.border}`, backgroundColor: RISK_STYLES.HIGH.bg }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: RISK_STYLES.HIGH.color }}>HIGH RISK OPERATIONS</div>
                  <div style={{ fontSize: '1.4rem', fontWeight: 800, color: RISK_STYLES.HIGH.color, marginTop: 4 }}>{riskBreakdown.high.length}</div>
                  <div style={{ fontSize: '0.72rem', color: '#475569' }}>Delete, Cancel, Reverse, Approve, Override, Admin</div>
                </div>
              </div>

              {/* High-Risk Warning & Authorization Acknowledgment */}
              {riskBreakdown.high.length > 0 && (
                <div
                  style={{
                    padding: '1rem 1.15rem',
                    borderRadius: '8px',
                    backgroundColor: '#fef2f2',
                    border: '1px solid #fecaca',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#b91c1c', fontWeight: 700, fontSize: '0.88rem', marginBottom: '0.35rem' }}>
                    <ShieldAlert size={18} />
                    High-Risk Security Warning ({riskBreakdown.high.length} Critical Permissions Selected)
                  </div>
                  <p style={{ margin: '0 0 0.7rem', fontSize: '0.8rem', color: '#7f1d1d' }}>
                    This role grants high-impact accounting or administrative actions (such as deleting ledgers, cancelling/reversing vouchers, overriding credit limits, or managing security access). Every execution is permanently logged in the audit trail.
                  </p>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', fontWeight: 700, fontSize: '0.82rem', color: '#991b1b' }}>
                    <input
                      type="checkbox"
                      checked={highRiskAcknowledged}
                      onChange={(e) => {
                        setHighRiskAcknowledged(e.target.checked);
                        if (validationErrors.risk) setValidationErrors((p) => ({ ...p, risk: null }));
                      }}
                      style={{ width: '16px', height: '16px', accentColor: '#dc2626' }}
                    />
                    I confirm these high-risk privileges are authorized under company internal control policy.
                  </label>
                  {validationErrors.risk && (
                    <div style={{ color: '#dc2626', fontSize: '0.76rem', marginTop: '0.35rem' }}>
                      {validationErrors.risk}
                    </div>
                  )}
                </div>
              )}

              {/* Special Operations Interactive Controls */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ padding: '0.75rem 1rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.85rem', color: '#0f172a' }}>
                  Special & High-Risk Workflow Permissions
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '0.65rem', padding: '0.85rem' }}>
                  {specialOperations.map((sp) => {
                    const checked = selectedPermissions.has(sp.permissionKey);
                    const rs = RISK_STYLES[sp.risk] || RISK_STYLES.HIGH;
                    return (
                      <label
                        key={sp.permissionKey}
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: '0.6rem',
                          padding: '0.7rem 0.85rem',
                          borderRadius: '6px',
                          border: `1px solid ${checked ? rs.border : '#e2e8f0'}`,
                          backgroundColor: checked ? rs.bg : '#ffffff',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => togglePermissionKeys([sp.permissionKey], e.target.checked)}
                          style={{ marginTop: 3, accentColor: '#dc2626' }}
                        />
                        <div style={{ flex: 1 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a' }}>{sp.label}</span>
                            <span style={{ fontSize: '0.64rem', fontWeight: 800, padding: '1px 6px', borderRadius: '4px', backgroundColor: rs.bg, color: rs.color, border: `1px solid ${rs.border}` }}>
                              {sp.risk}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 2 }}>{sp.module}</div>
                          <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: 3 }}>{sp.warning}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Data Access Scope */}
          {currentStep === 5 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div style={{ fontSize: '0.85rem', color: '#475569' }}>
                Define default record-level and branch-level visibility boundaries enforced across ERP APIs for this role.
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.75rem' }}>
                {DATA_SCOPE_OPTIONS.map((opt) => {
                  const locked = opt.requiresAllBranches && !canGrantAllBranches;
                  const active = dataScopeType === opt.id;
                  return (
                    <label
                      key={opt.id}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '0.6rem',
                        padding: '0.9rem 1rem',
                        borderRadius: '8px',
                        border: `1.5px solid ${active ? '#2563eb' : '#e2e8f0'}`,
                        backgroundColor: locked ? '#f8fafc' : active ? '#eff6ff' : '#ffffff',
                        cursor: locked ? 'not-allowed' : 'pointer',
                        opacity: locked ? 0.65 : 1,
                      }}
                    >
                      <input
                        type="radio"
                        name="dataScopeType"
                        checked={active}
                        disabled={locked}
                        onChange={() => {
                          setDataScopeType(opt.id);
                          if (validationErrors.dataScope) setValidationErrors((p) => ({ ...p, dataScope: null }));
                        }}
                        style={{ marginTop: 3, accentColor: '#2563eb' }}
                      />
                      <div>
                        <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#0f172a', display: 'flex', alignItems: 'center', gap: 6 }}>
                          {opt.title}
                          {locked && <Lock size={12} color="#94a3b8" />}
                        </div>
                        <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: 3 }}>{opt.description}</div>
                      </div>
                    </label>
                  );
                })}
              </div>

              {dataScopeType === 'selected_branches' && (
                <div style={{ border: '1px solid #bfdbfe', borderRadius: '8px', padding: '1rem', backgroundColor: '#f8fafc' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.84rem', color: '#1e40af', marginBottom: '0.6rem' }}>
                    <GitBranch size={15} /> Select Authorized Branches
                  </div>
                  {companyBranches.length === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                      No branches configured for the selected company yet.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      {companyBranches.map((b) => {
                        const checked = scopedBranchIds.includes(b._id);
                        return (
                          <label
                            key={b._id}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              padding: '0.4rem 0.7rem',
                              borderRadius: '6px',
                              border: `1px solid ${checked ? '#2563eb' : '#cbd5e1'}`,
                              backgroundColor: checked ? '#eff6ff' : '#ffffff',
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                if (e.target.checked) {
                                  setScopedBranchIds((prev) => [...prev, b._id]);
                                } else {
                                  setScopedBranchIds((prev) => prev.filter((id) => id !== b._id));
                                }
                              }}
                              style={{ accentColor: '#2563eb' }}
                            />
                            {b.name} ({b.code})
                          </label>
                        );
                      })}
                    </div>
                  )}
                  {validationErrors.dataScope && (
                    <div style={{ color: '#dc2626', fontSize: '0.76rem', marginTop: '0.4rem' }}>
                      {validationErrors.dataScope}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 6: Review & Save Policy */}
          {currentStep === 6 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  padding: '1rem 1.25rem',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '1rem',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ShieldCheck size={20} color="#2563eb" />
                    <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>{name}</h3>
                    {code && (
                      <code style={{ fontSize: '0.74rem', backgroundColor: '#e2e8f0', padding: '1px 6px', borderRadius: '4px' }}>
                        {code}
                      </code>
                    )}
                    {department && (
                      <span style={{ fontSize: '0.74rem', color: '#475569', backgroundColor: '#ffffff', border: '1px solid #cbd5e1', padding: '1px 7px', borderRadius: '4px' }}>
                        {department}
                      </span>
                    )}
                  </div>
                  <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                    {description || 'Enterprise custom RBAC profile.'}
                  </p>
                </div>

                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ fontSize: '0.76rem', padding: '0.35rem 0.65rem' }}
                  onClick={() => setCurrentStep(1)}
                >
                  <Edit2 size={13} /> Edit Details
                </button>
              </div>

              {/* KPI Summary Strip */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.7rem' }}>
                <div style={{ padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>SELECTED MODULES</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>{summaryStats.selectedModules.length}</div>
                </div>
                <div style={{ padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>SUBMODULES</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a' }}>{summaryStats.selectedSubmodules.length}</div>
                </div>
                <div style={{ padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>TOTAL PERMISSIONS</div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#2563eb' }}>{summaryStats.totalPermissions}</div>
                </div>
                <div style={{ padding: '0.75rem', borderRadius: '6px', border: '1px solid #e2e8f0', backgroundColor: '#ffffff' }}>
                  <div style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>DATA SCOPE</div>
                  <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#1e40af', marginTop: 4 }}>
                    {DATA_SCOPE_OPTIONS.find((d) => d.id === dataScopeType)?.title}
                  </div>
                </div>
              </div>

              {/* Permission Summary by Module */}
              <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden' }}>
                <div style={{ padding: '0.7rem 1rem', backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.84rem', color: '#1e293b' }}>
                    Permission Summary ({summaryStats.selectedModules.length} Modules)
                  </span>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '0.72rem', padding: '0.25rem 0.55rem' }}
                    onClick={() => setCurrentStep(3)}
                  >
                    Edit Matrix
                  </button>
                </div>
                <div style={{ padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.6rem', maxHeight: '220px', overflowY: 'auto' }}>
                  {summaryStats.selectedModules.map((mod) => (
                    <div key={mod.id} style={{ padding: '0.6rem 0.85rem', border: '1px solid #e2e8f0', borderRadius: '6px', backgroundColor: '#ffffff' }}>
                      <div style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a', marginBottom: 4 }}>
                        {mod.name} ({mod.grantedCount} operations)
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
                        {mod.grantedKeys.map((k) => {
                          const meta = operationLookup.get(k);
                          return (
                            <span
                              key={k}
                              style={{
                                fontSize: '0.69rem',
                                padding: '0.12rem 0.45rem',
                                borderRadius: '4px',
                                backgroundColor: '#eff6ff',
                                color: '#1e40af',
                                border: '1px solid #bfdbfe',
                                fontWeight: 600,
                              }}
                            >
                              {meta?.label || k}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Audit Change Reason */}
              <div>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.82rem' }}>
                  Policy Change / Audit Note (Recorded in Immutable Audit Trail)
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder={isEditing ? 'Reason for modifying permissions or scope...' : 'Reason for creating this role...'}
                  value={auditReason}
                  onChange={(e) => setAuditReason(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div
          style={{
            padding: '0.85rem 1.5rem',
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <div>
            {currentStep > 1 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setCurrentStep((p) => Math.max(1, p - 1))}
                disabled={saving}
              >
                <ArrowLeft size={15} /> Previous
              </button>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.65rem' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            {currentStep < 6 ? (
              <button type="button" className="btn btn-primary" onClick={handleNext}>
                Next Step <ArrowRight size={15} />
              </button>
            ) : (
              <button type="button" className="btn btn-primary" onClick={handleSubmit} disabled={saving}>
                <CheckCircle2 size={15} />{' '}
                {saving ? 'Saving Policy...' : isEditing ? 'Save Role Policy' : isDuplicating ? 'Create Cloned Role' : 'Create Role Policy'}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
