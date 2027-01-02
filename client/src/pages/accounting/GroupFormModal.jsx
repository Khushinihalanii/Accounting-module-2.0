import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import AutoCodeField from '../../components/common/AutoCodeField.jsx';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import { notify } from '../../utils/notificationStore.js';
import { MAIN_GROUPS, MAIN_GROUP_NATURE, describeGroup, statementOfNature } from '../../utils/chartOfAccounts.js';
import {
  Shield,
  Trash2,
  AlertTriangle,
  Info,
  Check,
  Sparkles,
  HelpCircle,
  FileText,
  Settings2,
  FolderTree,
  ChevronRight,
  ChevronLeft,
  Calendar,
  Layers,
  ArrowRight,
} from 'lucide-react';

const NATURE_OPTIONS = [
  { value: 'Assets', label: 'Assets (Balance Sheet)', nature: 'Assets', affectsGross: false },
  { value: 'Liabilities', label: 'Liabilities (Balance Sheet)', nature: 'Liabilities', affectsGross: false },
  { value: 'Direct Expenses', label: 'Direct Expenses (Trading Account)', nature: 'Expenses', affectsGross: true },
  { value: 'Indirect Expenses', label: 'Indirect Expenses (Profit & Loss Account)', nature: 'Expenses', affectsGross: false },
  { value: 'Direct Income', label: 'Direct Income (Trading Account)', nature: 'Income', affectsGross: true },
  { value: 'Indirect Income', label: 'Indirect Income (Profit & Loss Account)', nature: 'Income', affectsGross: false },
];

export default function GroupFormModal({
  isOpen,
  onClose,
  companyId,
  group = null,
  initialParentId = '',
  existingGroups = [],
  onSuccess,
}) {
  const isEditing = !!group;
  const isSystem = Boolean(group?.isSystem);

  // Stepper state
  const [currentStep, setCurrentStep] = useState(1); // 1: Basic Info, 2: Accounting Rules, 3: Additional Details

  // Step 1: Basic Information
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [code, setCode] = useState('');
  const [parent, setParent] = useState('');
  const [natureOption, setNatureOption] = useState('Assets');

  // Step 2: Accounting Configuration
  const [scheduleRequired, setScheduleRequired] = useState(false);
  const [scheduleNumber, setScheduleNumber] = useState('');
  const [mainGroup, setMainGroup] = useState('');
  const [subGroupCode, setSubGroupCode] = useState('');
  const [isSubLedger, setIsSubLedger] = useState(false);
  const [affectsGrossProfit, setAffectsGrossProfit] = useState(false);
  const [nettBalance, setNettBalance] = useState(false);

  // Step 3: Additional Details
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState('active');

  const [loading, setLoading] = useState(false);
  const [loadingCode, setLoadingCode] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useSyncNotification(error, 'error', 'Accounting Group Validation');

  // Fetch next available code
  const fetchNextCode = async () => {
    if (!companyId) return;
    setLoadingCode(true);
    try {
      const res = await accountingGroupsApi.getNextCode(companyId);
      if (res?.nextCode) {
        setCode(res.nextCode);
      }
    } catch (err) {
      console.warn('Could not auto-fetch group code:', err.message);
    } finally {
      setLoadingCode(false);
    }
  };

  // Resolve nature option string from a group object
  const resolveNatureOption = (nat, affectsGross) => {
    if (nat === 'Expenses') return affectsGross ? 'Direct Expenses' : 'Indirect Expenses';
    if (nat === 'Income') return affectsGross ? 'Direct Income' : 'Indirect Income';
    if (nat === 'Liabilities') return 'Liabilities';
    return 'Assets';
  };

  // Initialize or reset form fields
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(1);

    if (group) {
      setName(group.name || '');
      setAlias(group.alias || '');
      setCode(group.code || '');
      setParent(group.parent?._id || group.parent || '');
      const opt = resolveNatureOption(group.nature, group.affectsGrossProfit);
      setNatureOption(opt);
      setScheduleRequired(Boolean(group.scheduleRequired) || Boolean(group.scheduleNumber));
      setScheduleNumber(group.scheduleNumber || '');
      setMainGroup(group.mainGroup || '');
      setSubGroupCode(group.subGroupCode || '');
      setIsSubLedger(Boolean(group.isSubLedger));
      setAffectsGrossProfit(Boolean(group.affectsGrossProfit));
      setNettBalance(Boolean(group.nettBalance));
      setDescription(group.description || '');
      setStatus(group.status || 'active');
    } else {
      setName('');
      setAlias('');
      setCode('');
      setParent(initialParentId || '');
      setNatureOption('Assets');
      setScheduleRequired(false);
      setScheduleNumber('');
      setMainGroup('');
      setSubGroupCode('');
      setIsSubLedger(false);
      setAffectsGrossProfit(false);
      setNettBalance(false);
      setDescription('');
      setStatus('active');

      if (initialParentId) {
        const parentObj = existingGroups.find((g) => g._id === initialParentId);
        if (parentObj) {
          const opt = resolveNatureOption(parentObj.nature, parentObj.affectsGrossProfit);
          setNatureOption(opt);
          setAffectsGrossProfit(Boolean(parentObj.affectsGrossProfit));
        }
      }

      // Auto-fetch next sequential group code on create
      fetchNextCode();
    }

    setError('');
    setShowDeleteConfirm(false);
  }, [isOpen, group, initialParentId, companyId]);

  // When parent changes, inherit nature & affectsGrossProfit from parent
  const handleParentChange = (newParentId) => {
    setParent(newParentId);
    if (newParentId) {
      const parentObj = existingGroups.find((g) => g._id === newParentId);
      if (parentObj) {
        const opt = resolveNatureOption(parentObj.nature, parentObj.affectsGrossProfit);
        setNatureOption(opt);
        setAffectsGrossProfit(Boolean(parentObj.affectsGrossProfit));
      }
    }
  };

  // Handle nature selection change
  const handleNatureOptionChange = (selectedVal) => {
    setNatureOption(selectedVal);
    const matched = NATURE_OPTIONS.find((o) => o.value === selectedVal);
    if (matched) {
      setAffectsGrossProfit(matched.affectsGross);
    }
  };

  // The Main Group must fit the nature of the group; the choice is dropped when the nature changes
  const natureChoice = NATURE_OPTIONS.find((o) => o.value === natureOption) || NATURE_OPTIONS[0];
  const fittingMainGroup = MAIN_GROUP_NATURE[mainGroup] === natureChoice.nature ? mainGroup : '';
  const parentInfo = useMemo(
    () => (parent ? describeGroup(new Map(existingGroups.map((g) => [String(g._id), g])), parent) : null),
    [existingGroups, parent]
  );
  const mainGroupIsDirect = fittingMainGroup.startsWith('DIRECT') ? true : fittingMainGroup.startsWith('INDIRECT') ? false : null;

  // Filter available parent options to eliminate circular hierarchy
  const parentOptions = useMemo(() => {
    const descendantIds = new Set();
    if (group) {
      descendantIds.add(group._id);
      let added = true;
      while (added) {
        added = false;
        for (const g of existingGroups) {
          const pId = g.parent?._id || g.parent;
          if (pId && descendantIds.has(pId) && !descendantIds.has(g._id)) {
            descendantIds.add(g._id);
            added = true;
          }
        }
      }
    }

    const available = existingGroups.filter((g) => !descendantIds.has(g._id));

    return [
      { label: '■ Primary (Top-level Group)', value: '' },
      ...available.map((g) => {
        const optLabel = resolveNatureOption(g.nature, g.affectsGrossProfit);
        return {
          label: `${g.name} (${optLabel}${g.isSystem ? ' • System' : ''})`,
          value: g._id,
        };
      }),
    ];
  }, [existingGroups, group]);

  // Step Validation
  const validateCurrentStep = () => {
    setError('');
    if (currentStep === 1) {
      if (!name.trim()) {
        setError('Group Name is required.');
        return false;
      }
    }
    return true;
  };

  const handleNextStep = (e) => {
    e?.preventDefault();
    if (validateCurrentStep()) {
      setCurrentStep((prev) => Math.min(3, prev + 1));
    }
  };

  const handlePrevStep = () => {
    setError('');
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateCurrentStep()) return;

    setLoading(true);
    setError('');

    try {
      const matched = NATURE_OPTIONS.find((o) => o.value === natureOption) || NATURE_OPTIONS[0];

      const payload = {
        name: name.trim(),
        alias: alias.trim(),
        parent: parent || null,
        nature: matched.nature,
        affectsGrossProfit: Boolean(affectsGrossProfit),
        scheduleRequired: Boolean(scheduleRequired) || Boolean(scheduleNumber.trim()),
        scheduleNumber: scheduleNumber.trim(),
        mainGroup: fittingMainGroup,
        subGroupCode: subGroupCode.trim(),
        isSubLedger: Boolean(isSubLedger),
        nettBalance: Boolean(nettBalance),
        description: description.trim(),
        status,
        ...(isEditing ? {} : { autoGenerateCode: true }),
      };

      let result;
      if (isEditing) {
        result = await accountingGroupsApi.update(companyId, group._id, payload);
        notify.success(`Group "${result.group?.name || name.trim()}" updated successfully.`);
      } else {
        result = await accountingGroupsApi.create(companyId, payload);
        notify.success(`Group "${result.group?.name || name.trim()}" created successfully.`);
      }

      onSuccess(result.group);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save accounting group.');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!isEditing || isSystem) return;

    setDeleting(true);
    setError('');

    try {
      await accountingGroupsApi.delete(companyId, group._id);
      onSuccess(null, { deletedId: group._id });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to delete accounting group.');
      setShowDeleteConfirm(false);
    } finally {
      setDeleting(false);
    }
  };

  if (!isOpen) return null;

  const STEPS = [
    { number: 1, title: 'Basic Information', subtitle: 'Code, Name & Nature', icon: FolderTree },
    { number: 2, title: 'Accounting Rules', subtitle: 'Schedule & P&L Behavior', icon: Settings2 },
    { number: 3, title: 'Additional Details', subtitle: 'Notes & Status', icon: FileText },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Group Master — ${group.name}` : 'Create Accounting Group'}
      maxWidth="740px"
    >
      <form onSubmit={currentStep === 3 ? handleSubmit : handleNextStep} style={{ display: 'flex', flexDirection: 'column' }}>
        {/* ======================================================== */}
        {/* STEPPER HEADER (PINNED TOP) */}
        {/* ======================================================== */}
        <div
          style={{
            padding: '1rem 1.5rem',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
            {STEPS.map((step, idx) => {
              const isCompleted = step.number < currentStep;
              const isActive = step.number === currentStep;
              const StepIcon = step.icon;

              return (
                <React.Fragment key={step.number}>
                  {/* Step Node */}
                  <div
                    onClick={() => {
                      if (step.number < currentStep || validateCurrentStep()) {
                        setCurrentStep(step.number);
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      cursor: step.number <= currentStep ? 'pointer' : 'default',
                      userSelect: 'none',
                      zIndex: 2,
                    }}
                    title={step.title}
                  >
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.85rem',
                        fontWeight: 700,
                        backgroundColor: isCompleted ? '#10b981' : isActive ? '#2563eb' : '#ffffff',
                        color: isCompleted || isActive ? '#ffffff' : '#64748b',
                        border: isCompleted || isActive ? 'none' : '1.5px solid #cbd5e1',
                        boxShadow: isActive ? '0 0 0 4px rgba(37, 99, 235, 0.15)' : 'none',
                        transition: 'all 0.2s ease',
                      }}
                    >
                      {isCompleted ? <Check size={18} strokeWidth={2.5} /> : step.number}
                    </div>
                    <div>
                      <div
                        style={{
                          fontSize: '0.84rem',
                          fontWeight: isActive ? 700 : 600,
                          color: isActive ? '#1e293b' : isCompleted ? '#047857' : '#64748b',
                        }}
                      >
                        {step.title}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{step.subtitle}</div>
                    </div>
                  </div>

                  {/* Connecting Line */}
                  {idx < STEPS.length - 1 && (
                    <div
                      style={{
                        flex: 1,
                        height: 2,
                        backgroundColor: isCompleted ? '#10b981' : '#e2e8f0',
                        margin: '0 12px',
                        transition: 'background-color 0.2s ease',
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* ======================================================== */}
        {/* STEP CONTENT CONTAINER */}
        {/* ======================================================== */}
        <div className="modal-body" style={{ padding: '1.25rem', minHeight: 340, maxHeight: '68vh', overflowY: 'auto' }}>
          {error && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                padding: '0.65rem 0.85rem',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.84rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {isSystem && (
            <div
              style={{
                backgroundColor: '#eff6ff',
                border: '1px solid #bfdbfe',
                padding: '0.65rem 0.85rem',
                borderRadius: 6,
                color: '#1e40af',
                fontSize: '0.825rem',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <Shield size={16} style={{ flexShrink: 0, color: '#2563eb' }} />
              <div>
                <strong>Predefined System Group:</strong> Group Name, Parent, and Accounting Nature are system protected. Group code, schedule number, and presentation configurations can be edited.
              </div>
            </div>
          )}

          {/* -------------------------------------------------------- */}
          {/* STEP 1: BASIC INFORMATION */}
          {/* -------------------------------------------------------- */}
          {currentStep === 1 && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 2fr', gap: '0.75rem', marginBottom: '0.85rem' }}>
                <AutoCodeField
                  label="Group Code"
                  value={code}
                  loading={loadingCode}
                  isEditing={isEditing}
                  required={!isEditing}
                  hint="Common accounting group code (e.g. GRP-001)"
                />

                {/* Group Name */}
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label required">Group Name</label>
                  <input
                    type="text"
                    className="form-input"
                    required
                    disabled={isSystem}
                    placeholder="e.g. Factory Overheads, North Zone Debtors"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoFocus
                  />
                </div>
              </div>

              {/* Alias / Abbreviation */}
              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <label className="form-label">Alias / Abbreviation (Optional)</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. F-OVH, NZ-DEBT"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                />
              </div>

              {/* Parent Group Selection */}
              <div className="form-group" style={{ marginBottom: '0.85rem' }}>
                <label className="form-label required">Parent Group (Under)</label>
                {isSystem ? (
                  <input
                    type="text"
                    className="form-input"
                    disabled
                    value={group.parent ? `${group.parent.name} (${group.nature})` : 'Primary (Top-level Group)'}
                  />
                ) : (
                  <SearchableSelect
                    name="parent"
                    value={parent}
                    onChange={handleParentChange}
                    options={parentOptions}
                    placeholder="Select Parent Group"
                    searchPlaceholder="Search parent group..."
                  />
                )}
                <span className="form-hint" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  {parent
                    ? 'Sub-groups automatically inherit accounting nature and trading/P&L classification from their parent.'
                    : 'Primary creates a top-level classification on the Balance Sheet or P&L statement.'}
                </span>
              </div>

              {/* Nature of Group (Enhanced with Direct / Indirect Exp & Income) */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label required">Nature of Group</label>
                <select
                  className="form-select"
                  disabled={Boolean(parent) || isSystem}
                  value={natureOption}
                  onChange={(e) => handleNatureOptionChange(e.target.value)}
                >
                  {NATURE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                {Boolean(parent) && (
                  <span className="form-hint" style={{ fontSize: '0.72rem', color: '#4f46e5', fontWeight: 600 }}>
                    Automatically inherited from parent group: {natureOption}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* -------------------------------------------------------- */}
          {/* STEP 2: ACCOUNTING CONFIGURATION */}
          {/* -------------------------------------------------------- */}
          {currentStep === 2 && (
            <div>
              {/* Schedule No. (Highlighted & Prominent) */}
              <div
                style={{
                  padding: '1rem',
                  backgroundColor: '#f8fafc',
                  border: '1.5px solid #cbd5e1',
                  borderRadius: 8,
                  marginBottom: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                  <div>
                    <label className="form-label" style={{ fontWeight: 700, color: '#0f172a', marginBottom: 2 }}>
                      Schedule Number (Schedule No.)
                    </label>
                    <div style={{ fontSize: '0.74rem', color: '#64748b' }}>
                      Assign a statutory financial schedule or note code (e.g. Schedule 1, Note 5, Schedule III Div I)
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <input
                      type="checkbox"
                      id="scheduleRequired"
                      checked={scheduleRequired}
                      onChange={(e) => {
                        setScheduleRequired(e.target.checked);
                        if (!e.target.checked) setScheduleNumber('');
                      }}
                      style={{ width: 16, height: 16, cursor: 'pointer' }}
                    />
                    <label htmlFor="scheduleRequired" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                      Schedule Applicable
                    </label>
                  </div>
                </div>

                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g. Schedule 5, Note 3(a), SCH-01"
                  value={scheduleNumber}
                  onChange={(e) => {
                    const val = e.target.value;
                    setScheduleNumber(val);
                    if (val.trim()) setScheduleRequired(true);
                  }}
                  style={{ backgroundColor: '#ffffff' }}
                />
              </div>

              {/* Chart of Accounts: shown on every GL of this group */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="groupMainGroup">Main Group ({statementOfNature(natureChoice.nature)})</label>
                  <select
                    id="groupMainGroup"
                    className="form-select"
                    value={fittingMainGroup}
                    onChange={(e) => setMainGroup(e.target.value)}
                  >
                    <option value="">{parentInfo?.mainGroup ? `Same as parent: ${parentInfo.mainGroup}` : 'Not set'}</option>
                    {MAIN_GROUPS.filter((item) => MAIN_GROUP_NATURE[item] === natureChoice.nature).map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                  {mainGroupIsDirect !== null && mainGroupIsDirect !== Boolean(affectsGrossProfit) && (
                    <span className="form-hint" style={{ fontSize: '0.72rem', color: '#92400e' }}>
                      Profit & Loss treats this group as {affectsGrossProfit ? 'direct' : 'indirect'}. Main Group does not change that report.
                    </span>
                  )}
                </div>
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" htmlFor="groupSubGroupCode">Sub-Group Code</label>
                  <input
                    id="groupSubGroupCode"
                    type="text"
                    className="form-input"
                    maxLength={20}
                    placeholder={parentInfo?.subGroupCode ? `Same as parent: ${parentInfo.subGroupCode}` : 'e.g. 1110'}
                    value={subGroupCode}
                    onChange={(e) => setSubGroupCode(e.target.value)}
                  />
                  <span className="form-hint" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                    Code of the Chart of Accounts. The ERP&apos;s own Group Code stays as it is.
                  </span>
                </div>
              </div>

              {/* Behaves Like Sub-Ledger */}
              <div
                style={{
                  padding: '0.85rem 1rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  marginBottom: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                    Group behaves like Sub-Ledger?
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                    Consolidates group balances into a single net line item (standard for Sundry Debtors & Creditors).
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    id="isSubLedger"
                    checked={isSubLedger}
                    onChange={(e) => setIsSubLedger(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  <label htmlFor="isSubLedger" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                    {isSubLedger ? 'Yes' : 'No'}
                  </label>
                </div>
              </div>

              {/* Affects Gross Profit */}
              <div
                style={{
                  padding: '0.85rem 1rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  marginBottom: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                    Affects Gross Profit?
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                    Yes = Direct Revenue / Expense (Trading Account); No = Indirect (Profit & Loss Account).
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    id="affectsGrossProfit"
                    disabled={Boolean(parent) || isSystem || (natureOption === 'Assets' || natureOption === 'Liabilities')}
                    checked={affectsGrossProfit}
                    onChange={(e) => setAffectsGrossProfit(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  <label htmlFor="affectsGrossProfit" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                    {affectsGrossProfit ? 'Yes (Direct)' : 'No (Indirect)'}
                  </label>
                </div>
              </div>

              {/* Nett Debit/Credit Balance */}
              <div
                style={{
                  padding: '0.85rem 1rem',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                    Nett Debit / Credit Balance?
                  </div>
                  <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 2 }}>
                    Controls whether debit and credit balances are netted for financial reporting without restricting entries.
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <input
                    type="checkbox"
                    id="nettBalance"
                    checked={nettBalance}
                    onChange={(e) => setNettBalance(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  <label htmlFor="nettBalance" style={{ fontSize: '0.825rem', cursor: 'pointer', fontWeight: 600 }}>
                    {nettBalance ? 'Yes' : 'No'}
                  </label>
                </div>
              </div>
            </div>
          )}

          {/* -------------------------------------------------------- */}
          {/* STEP 3: ADDITIONAL DETAILS */}
          {/* -------------------------------------------------------- */}
          {currentStep === 3 && (
            <div>
              {/* Summary Preview Card */}
              <div
                style={{
                  padding: '0.85rem 1rem',
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 8,
                  marginBottom: '1rem',
                }}
              >
                <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase', marginBottom: 6 }}>
                  Group Summary Review
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: '0.825rem' }}>
                  <div>
                    <span style={{ color: '#64748b' }}>Code:</span> <strong>{code || '—'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Name:</span> <strong>{name}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Nature:</span> <strong>{natureOption}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Schedule No:</span> <strong>{scheduleNumber || 'None'}</strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Parent:</span>{' '}
                    <strong>
                      {parent ? existingGroups.find((g) => g._id === parent)?.name || 'Parent Group' : 'Primary'}
                    </strong>
                  </div>
                  <div>
                    <span style={{ color: '#64748b' }}>Sub-Ledger:</span> <strong>{isSubLedger ? 'Yes' : 'No'}</strong>
                  </div>
                </div>
              </div>

              {/* Description */}
              <div className="form-group" style={{ marginBottom: '1rem' }}>
                <label className="form-label">Description / Accounting Notes</label>
                <textarea
                  className="form-textarea"
                  rows="3"
                  placeholder="Optional operational or audit notes regarding this accounting group..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>

              {/* Status */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label required">Status</label>
                <select
                  className="form-select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  <option value="active">Active (Available for Ledgers & Transactions)</option>
                  <option value="inactive">Inactive (Restricted from New Ledger Creation)</option>
                </select>
                <span className="form-hint" style={{ fontSize: '0.72rem', color: '#64748b' }}>
                  Inactive groups are hidden from new ledger creation dropdowns to prevent misclassification.
                </span>
              </div>
            </div>
          )}
        </div>

        {/* ======================================================== */}
        {/* STEPPER FOOTER (PINNED BOTTOM) */}
        {/* ======================================================== */}
        <div className="modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          {/* Left Action: Delete / Cancel */}
          <div>
            {isEditing && !isSystem && currentStep === 1 && (
              <>
                {!showDeleteConfirm ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: '0.45rem 0.75rem', fontSize: '0.8rem' }}
                    onClick={() => setShowDeleteConfirm(true)}
                    disabled={loading || deleting}
                  >
                    <Trash2 size={14} /> Delete Group
                  </button>
                ) : (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: '0.8rem', color: '#b91c1c', fontWeight: 600 }}>Confirm delete?</span>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                      onClick={handleDelete}
                      disabled={deleting}
                    >
                      {deleting ? 'Deleting...' : 'Yes, Delete'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem' }}
                      onClick={() => setShowDeleteConfirm(false)}
                      disabled={deleting}
                    >
                      No
                    </button>
                  </div>
                )}
              </>
            )}

            {(!isEditing || isSystem || currentStep > 1) && (
              <button type="button" className="btn btn-secondary" onClick={onClose} disabled={loading || deleting}>
                Cancel
              </button>
            )}
          </div>

          {/* Right Actions: Back / Next / Submit */}
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {currentStep > 1 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePrevStep}
                disabled={loading || deleting}
                style={{ display: 'flex', alignItems: 'center', gap: 4 }}
              >
                <ChevronLeft size={16} /> Back
              </button>
            )}

            {currentStep < 3 ? (
              <button key="next"
                type="button"
                className="btn btn-primary"
                onClick={handleNextStep}
                disabled={loading || deleting}
                style={{ display: 'flex', alignItems: 'center', gap: 4 }}
              >
                Next <ChevronRight size={16} />
              </button>
            ) : (
              <button key="save"
                type="submit"
                className="btn btn-primary"
                disabled={loading || deleting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                {loading ? (
                  <span className="loading-spinner" />
                ) : (
                  <>
                    <Check size={16} />
                    {isEditing ? 'Save Changes' : 'Create Group'}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
