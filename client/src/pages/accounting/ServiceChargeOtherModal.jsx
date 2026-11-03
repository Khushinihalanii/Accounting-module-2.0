import React, { useState, useEffect } from 'react';
import {
  X,
  FileSpreadsheet,
  Building2,
  GitBranch,
  ShieldAlert,
  Percent,
  CheckCircle2,
  Calendar,
  Layers,
  Sparkles,
  HelpCircle,
  ArrowRight,
  ArrowLeft,
  Check,
  Eye,
  Edit2,
  CheckCircle,
} from 'lucide-react';
import serviceChargesOthersApi from '../../api/serviceChargesOthers.js';
import { branchesApi } from '../../api/branches.js';
import { listLedgers } from '../../api/ledgers.js';
import tdsConfigurationsApi from '../../api/tdsConfigurations.js';

export const SERVICE_TYPE_PRESETS = [
  { code: 'MSC', label: 'Maintenance Services', category: 'Maintenance & Repairs' },
  { code: 'ITS', label: 'IT & Technical Services', category: 'Technology' },
  { code: 'PRF', label: 'Professional & Consulting Charges', category: 'Professional' },
  { code: 'SEC', label: 'Security & Surveillance Services', category: 'Administration' },
  { code: 'HKP', label: 'Housekeeping & Sanitation', category: 'Facility' },
  { code: 'LOG', label: 'Freight & Logistics Charges', category: 'Logistics' },
  { code: 'ADV', label: 'Advertising & Marketing Services', category: 'Marketing' },
  { code: 'OTH', label: 'Other Service Charges', category: 'General' },
];

export const POOJA_TYPE_OPTIONS = [
  { value: 'NONE', label: 'None / Not Applicable' },
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'MONTHLY', label: 'Monthly' },
  { value: 'QUARTERLY', label: 'Quarterly' },
  { value: 'ANNUALLY', label: 'Annually' },
  { value: 'SPECIAL', label: 'Special Occasion' },
];

export const SUBSCRIPTION_TYPE_OPTIONS = [
  { value: 'NONE', label: 'None / Non-Recurring' },
  { value: 'ONE_TIME', label: 'One Time' },
  { value: 'MONTHLY', label: 'Monthly Recurring' },
  { value: 'QUARTERLY', label: 'Quarterly Recurring' },
  { value: 'HALF_YEARLY', label: 'Half-Yearly Recurring' },
  { value: 'ANNUALLY', label: 'Annually Recurring' },
];

const STEPS = [
  {
    number: 1,
    title: 'General Info',
    subtitle: 'Code, Type & Ledger',
    icon: Layers,
  },
  {
    number: 2,
    title: 'TDS Configuration',
    subtitle: 'Section, Rate & Ledger',
    icon: Percent,
  },
  {
    number: 3,
    title: 'Extended Settings',
    subtitle: 'Pooja, Cycles & Tax',
    icon: Sparkles,
  },
  {
    number: 4,
    title: 'Review & Confirm',
    subtitle: 'Verify & Save Master',
    icon: Eye,
  },
];

export default function ServiceChargeOtherModal({
  isOpen,
  onClose,
  companyId,
  serviceCharge = null,
  onSaved,
}) {
  const isEditing = Boolean(serviceCharge?._id);

  // Stepper State (1, 2, 3, 4)
  const [currentStep, setCurrentStep] = useState(1);

  // Form State
  const [formData, setFormData] = useState({
    serviceCode: '',
    serviceName: '',
    serviceType: 'Maintenance Services',
    serviceTypeCode: 'MSC',
    branch: '',
    serviceProvider: '',
    expenseAccount: '',
    status: 'active',
    remarks: '',
    tdsApplicable: true,
    tdsConfiguration: '',
    serviceNature: '194C',
    tdsAccount: '',
    tdsPercentage: 2,
    effectiveFrom: '',
    effectiveTo: '',
    poojaType: 'NONE',
    subscriptionType: 'NONE',
    defaultTaxRate: 18,
  });

  // Reference master data
  const [branches, setBranches] = useState([]);
  const [expenseLedgers, setExpenseLedgers] = useState([]);
  const [vendorLedgers, setVendorLedgers] = useState([]);
  const [tdsLedgers, setTdsLedgers] = useState([]);
  const [tdsRules, setTdsRules] = useState([]);

  const [loadingCode, setLoadingCode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Fetch reference masters on open
  useEffect(() => {
    if (!isOpen || !companyId) return;

    let isMounted = true;

    async function loadMasterData() {
      try {
        const [branchRes, ledgerRes, tdsRulesRes] = await Promise.all([
          branchesApi.listByCompany(companyId).catch(() => []),
          listLedgers(companyId, { limit: 1000 }).catch(() => ({ ledgers: [] })),
          tdsConfigurationsApi.listRules(companyId, { limit: 100, status: 'active' }).catch(() => ({ rules: [] })),
        ]);

        if (!isMounted) return;

        const bList = Array.isArray(branchRes) ? branchRes : branchRes?.branches || [];
        setBranches(bList);

        const allLedgers = ledgerRes?.ledgers || (Array.isArray(ledgerRes) ? ledgerRes : []);

        // Filter Expense accounts
        const expenses = allLedgers.filter((l) => {
          const nature = l?.group?.nature?.toLowerCase() || '';
          return nature.includes('expense') || !['bank', 'cash', 'vendor', 'customer'].includes(l.accountType?.toLowerCase());
        });
        setExpenseLedgers(expenses.length > 0 ? expenses : allLedgers);

        // Filter Vendor accounts
        const vendors = allLedgers.filter((l) => l.accountType === 'Vendor' || l?.group?.nature?.toLowerCase() === 'liabilities');
        setVendorLedgers(vendors);

        // Filter TDS / Duty accounts
        const duties = allLedgers.filter((l) => {
          const name = l.name?.toLowerCase() || '';
          const grp = l?.group?.name?.toLowerCase() || '';
          return name.includes('tds') || grp.includes('duties') || grp.includes('taxes');
        });
        setTdsLedgers(duties.length > 0 ? duties : allLedgers);

        setTdsRules(tdsRulesRes?.rules || []);
      } catch (err) {
        console.error('Failed to load reference data for service charges:', err);
      }
    }

    loadMasterData();

    return () => {
      isMounted = false;
    };
  }, [isOpen, companyId]);

  // Initialize or fetch code
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(1); // Always reset to step 1 on open

    if (serviceCharge) {
      setFormData({
        serviceCode: serviceCharge.serviceCode || '',
        serviceName: serviceCharge.serviceName || '',
        serviceType: serviceCharge.serviceType || 'Maintenance Services',
        serviceTypeCode: serviceCharge.serviceTypeCode || 'MSC',
        branch: serviceCharge.branch?._id || serviceCharge.branch || '',
        serviceProvider: serviceCharge.serviceProvider?._id || serviceCharge.serviceProvider || '',
        expenseAccount: serviceCharge.expenseAccount?._id || serviceCharge.expenseAccount || '',
        status: serviceCharge.status || 'active',
        remarks: serviceCharge.remarks || '',
        tdsApplicable: serviceCharge.tdsApplicable !== false,
        tdsConfiguration: serviceCharge.tdsConfiguration?._id || serviceCharge.tdsConfiguration || '',
        serviceNature: serviceCharge.serviceNature || '',
        tdsAccount: serviceCharge.tdsAccount?._id || serviceCharge.tdsAccount || '',
        tdsPercentage: serviceCharge.tdsPercentage !== undefined ? serviceCharge.tdsPercentage : 0,
        effectiveFrom: serviceCharge.effectiveFrom ? serviceCharge.effectiveFrom.split('T')[0] : '',
        effectiveTo: serviceCharge.effectiveTo ? serviceCharge.effectiveTo.split('T')[0] : '',
        poojaType: serviceCharge.poojaType || 'NONE',
        subscriptionType: serviceCharge.subscriptionType || 'NONE',
        defaultTaxRate: serviceCharge.defaultTaxRate !== undefined ? serviceCharge.defaultTaxRate : 18,
      });
      setError('');
    } else {
      setLoadingCode(true);
      serviceChargesOthersApi
        .getNextCode(companyId)
        .then((res) => {
          setFormData((prev) => ({
            ...prev,
            serviceCode: res?.nextCode || 'SCO-0001',
            serviceName: '',
            serviceType: 'Maintenance Services',
            serviceTypeCode: 'MSC',
            branch: '',
            serviceProvider: '',
            expenseAccount: '',
            status: 'active',
            remarks: '',
            tdsApplicable: true,
            tdsConfiguration: '',
            serviceNature: '194C',
            tdsAccount: '',
            tdsPercentage: 2,
            effectiveFrom: new Date().toISOString().split('T')[0],
            effectiveTo: '',
            poojaType: 'NONE',
            subscriptionType: 'NONE',
            defaultTaxRate: 18,
          }));
        })
        .catch(() => {
          setFormData((prev) => ({
            ...prev,
            serviceCode: 'SCO-0001',
          }));
        })
        .finally(() => setLoadingCode(false));
      setError('');
    }
  }, [isOpen, serviceCharge, companyId]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value,
    }));
  };

  // Handle Preset Service Type Selection
  const handleServiceTypeChange = (e) => {
    const typeCode = e.target.value;
    const match = SERVICE_TYPE_PRESETS.find((p) => p.code === typeCode);
    if (match) {
      setFormData((prev) => ({
        ...prev,
        serviceTypeCode: match.code,
        serviceType: match.label,
        serviceName: prev.serviceName || match.label,
        serviceNature: match.code === 'MSC' || match.code === 'SEC' ? '194C' : match.code === 'PRF' || match.code === 'ITS' ? '194J' : prev.serviceNature,
        tdsPercentage: match.code === 'MSC' || match.code === 'SEC' ? 2 : match.code === 'PRF' || match.code === 'ITS' ? 10 : prev.tdsPercentage,
      }));
    }
  };

  // Handle Linked TDS Configuration Selection
  const handleTdsRuleChange = (e) => {
    const ruleId = e.target.value;
    const selectedRule = tdsRules.find((r) => r._id === ruleId);
    if (selectedRule) {
      setFormData((prev) => ({
        ...prev,
        tdsConfiguration: selectedRule._id,
        serviceNature: selectedRule.tdsNature || prev.serviceNature,
        tdsPercentage: selectedRule.tdsPercentage !== undefined ? selectedRule.tdsPercentage : prev.tdsPercentage,
        tdsAccount: selectedRule.tdsPayableLedger?._id || selectedRule.tdsPayableLedger || selectedRule.tdsAccount || prev.tdsAccount,
        effectiveFrom: selectedRule.effectiveFrom ? selectedRule.effectiveFrom.split('T')[0] : prev.effectiveFrom,
        effectiveTo: selectedRule.effectiveTo ? selectedRule.effectiveTo.split('T')[0] : prev.effectiveTo,
      }));
    } else {
      setFormData((prev) => ({
        ...prev,
        tdsConfiguration: '',
      }));
    }
  };

  // Step Validation
  const validateStep = (step) => {
    setError('');
    if (step === 1) {
      if (!formData.serviceCode.trim()) {
        setError('Service Code is required.');
        return false;
      }
      if (!formData.serviceName.trim()) {
        setError('Service Name is required.');
        return false;
      }
      if (!formData.expenseAccount) {
        setError('Expense Account ledger mapping is required.');
        return false;
      }
    }
    return true;
  };

  const handleNextStep = () => {
    if (validateStep(currentStep)) {
      setCurrentStep((prev) => Math.min(4, prev + 1));
    }
  };

  const handlePrevStep = () => {
    setError('');
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleStepClick = (stepNumber) => {
    if (stepNumber > currentStep) {
      if (!validateStep(currentStep)) return;
    }
    setError('');
    setCurrentStep(stepNumber);
  };

  // Final Form Submission
  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setError('');

    // Ensure Step 1 is valid
    if (!validateStep(1)) {
      setCurrentStep(1);
      return;
    }

    setSubmitting(true);

    const payload = {
      ...formData,
      branch: formData.branch || null,
      serviceProvider: formData.serviceProvider || null,
      tdsConfiguration: formData.tdsConfiguration || null,
      tdsAccount: formData.tdsAccount || null,
      tdsPercentage: Number(formData.tdsPercentage) || 0,
      defaultTaxRate: Number(formData.defaultTaxRate) || 0,
      effectiveFrom: formData.effectiveFrom || null,
      effectiveTo: formData.effectiveTo || null,
    };

    try {
      if (isEditing) {
        await serviceChargesOthersApi.updateCharge(companyId, serviceCharge._id, payload);
      } else {
        await serviceChargesOthersApi.createCharge(companyId, payload);
      }
      if (onSaved) onSaved();
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to save service charge master.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedBranchObj = branches.find((b) => b._id === formData.branch);
  const selectedExpenseObj = expenseLedgers.find((l) => l._id === formData.expenseAccount);
  const selectedVendorObj = vendorLedgers.find((v) => v._id === formData.serviceProvider);
  const selectedTdsAccountObj = tdsLedgers.find((l) => l._id === formData.tdsAccount);
  const selectedPoojaObj = POOJA_TYPE_OPTIONS.find((p) => p.value === formData.poojaType);
  const selectedSubscrObj = SUBSCRIPTION_TYPE_OPTIONS.find((s) => s.value === formData.subscriptionType);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(3px)',
        zIndex: 1050,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
      onClick={onClose}
    >
      <div
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '14px',
          width: '100%',
          maxWidth: '960px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          animation: 'fadeIn 0.2s ease-out',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.1rem 1.5rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 10,
                backgroundColor: '#eff6ff',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid #bfdbfe',
              }}
            >
              <FileSpreadsheet size={22} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 600, color: '#0f172a' }}>
                {isEditing ? 'Edit Service Charge Master' : 'Create Service Charge Master'}
              </h2>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                FIDS Service Charge Master (CM039) • Step {currentStep} of 4: {STEPS[currentStep - 1]?.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              padding: '6px',
              cursor: 'pointer',
              color: '#64748b',
              borderRadius: '6px',
            }}
          >
            <X size={20} />
          </button>
        </div>

        {/* STEPPER HEADER PROGRESS BAR (4 STEPS) */}
        <div
          style={{
            padding: '1rem 1.5rem',
            backgroundColor: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          {STEPS.map((step, idx) => {
            const isCompleted = currentStep > step.number;
            const isCurrent = currentStep === step.number;
            const StepIcon = step.icon;

            return (
              <React.Fragment key={step.number}>
                <div
                  onClick={() => handleStepClick(step.number)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    cursor: 'pointer',
                    opacity: isCurrent || isCompleted ? 1 : 0.6,
                    transition: 'all 0.2s ease',
                    flex: '0 0 auto',
                  }}
                >
                  <div
                    style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: '0.85rem',
                      backgroundColor: isCompleted
                        ? '#10b981'
                        : isCurrent
                        ? '#2563eb'
                        : '#f1f5f9',
                      color: isCompleted || isCurrent ? '#ffffff' : '#64748b',
                      border: isCurrent ? '2px solid #93c5fd' : 'none',
                      boxShadow: isCurrent ? '0 0 0 3px rgba(37, 99, 235, 0.15)' : 'none',
                      transition: 'all 0.2s ease',
                    }}
                  >
                    {isCompleted ? <Check size={16} /> : step.number}
                  </div>
                  <div>
                    <div
                      style={{
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        color: isCurrent ? '#1e293b' : isCompleted ? '#059669' : '#64748b',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '5px',
                      }}
                    >
                      <StepIcon size={14} style={{ color: isCurrent ? '#2563eb' : isCompleted ? '#10b981' : '#94a3b8' }} />
                      <span>{step.title}</span>
                    </div>
                    <div style={{ fontSize: '0.725rem', color: '#94a3b8' }}>
                      {step.subtitle}
                    </div>
                  </div>
                </div>

                {idx < STEPS.length - 1 && (
                  <div
                    style={{
                      flex: 1,
                      height: 2,
                      backgroundColor: currentStep > idx + 1 ? '#10b981' : '#e2e8f0',
                      margin: '0 0.85rem',
                      transition: 'background-color 0.25s ease',
                    }}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Modal Form Body */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div style={{ padding: '1.5rem', overflowY: 'auto', flex: 1 }}>
            {error && (
              <div
                style={{
                  padding: '0.85rem 1rem',
                  borderRadius: '8px',
                  backgroundColor: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#991b1b',
                  fontSize: '0.875rem',
                  marginBottom: '1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <ShieldAlert size={18} />
                <span>{error}</span>
              </div>
            )}

            {/* ================= STEP 1: GENERAL INFORMATION ================= */}
            {currentStep === 1 && (
              <div style={{ animation: 'fadeIn 0.25s ease-out' }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: '#2563eb',
                    marginBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Layers size={16} />
                  Step 1: General Information & Account Mapping
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem' }}>
                  {/* Service Code */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Service Code <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="text"
                      name="serviceCode"
                      value={formData.serviceCode}
                      onChange={handleChange}
                      placeholder="e.g. SCO-0001"
                      disabled={loadingCode}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        fontFamily: 'monospace',
                        fontWeight: 600,
                        backgroundColor: '#f8fafc',
                      }}
                    />
                    <span style={{ fontSize: '0.725rem', color: '#64748b', marginTop: '2px', display: 'block' }}>
                      Unique identifier for this service master
                    </span>
                  </div>

                  {/* Service Name */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Service Name <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <input
                      type="text"
                      name="serviceName"
                      value={formData.serviceName}
                      onChange={handleChange}
                      placeholder="e.g. Plant Maintenance & Servicing"
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                      }}
                    />
                    <span style={{ fontSize: '0.725rem', color: '#64748b', marginTop: '2px', display: 'block' }}>
                      Descriptive title for transactions and day books
                    </span>
                  </div>

                  {/* Service Type Preset */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Service Type (Preset)
                    </label>
                    <select
                      name="serviceTypeCode"
                      value={formData.serviceTypeCode}
                      onChange={handleServiceTypeChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      {SERVICE_TYPE_PRESETS.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.code} — {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Branch Selection */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Branch Allocation
                    </label>
                    <select
                      name="branch"
                      value={formData.branch}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <option value="">All Branches / Global Master</option>
                      {branches.map((b) => (
                        <option key={b._id} value={b._id}>
                          {b.code ? `[${b.code}] ` : ''}
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Expense Account (Required) */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Expense Account (Ledger) <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <select
                      name="expenseAccount"
                      value={formData.expenseAccount}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <option value="">Select Expense Ledger...</option>
                      {expenseLedgers.map((exp) => (
                        <option key={exp._id} value={exp._id}>
                          {exp.code ? `[${exp.code}] ` : ''}
                          {exp.name} {exp?.group?.name ? `(${exp.group.name})` : ''}
                        </option>
                      ))}
                    </select>
                    <span style={{ fontSize: '0.725rem', color: '#2563eb', marginTop: '2px', display: 'block' }}>
                      Debit expense posting destination
                    </span>
                  </div>

                  {/* Service Provider / Vendor (Optional) */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Default Service Provider (Vendor)
                    </label>
                    <select
                      name="serviceProvider"
                      value={formData.serviceProvider}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <option value="">None / Select on Transaction Entry</option>
                      {vendorLedgers.map((v) => (
                        <option key={v._id} value={v._id}>
                          {v.code ? `[${v.code}] ` : ''}
                          {v.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Status */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Master Status
                    </label>
                    <select
                      name="status"
                      value={formData.status}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <option value="active">Active (Usable in transactions)</option>
                      <option value="inactive">Inactive</option>
                    </select>
                  </div>

                  {/* Remarks */}
                  <div style={{ gridColumn: '1 / -1' }}>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Remarks / Scope Description
                    </label>
                    <textarea
                      name="remarks"
                      value={formData.remarks}
                      onChange={handleChange}
                      rows={2}
                      placeholder="Enter any notes, contract terms, or scope description..."
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        resize: 'vertical',
                      }}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* ================= STEP 2: TDS CONFIGURATION & INTEGRATION ================= */}
            {currentStep === 2 && (
              <div style={{ animation: 'fadeIn 0.25s ease-out' }}>
                <div
                  style={{
                    backgroundColor: '#f0fdfa',
                    padding: '1.25rem',
                    borderRadius: '10px',
                    border: '1px solid #ccfbf1',
                    marginBottom: '1.25rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1rem' }}>
                    <div
                      style={{
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        color: '#0d9488',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <Percent size={16} />
                      Step 2: TDS Information & Statutory Rules
                    </div>

                    {/* TDS Applicable Toggle */}
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.875rem', fontWeight: 600, color: '#134e4a' }}>
                      <input
                        type="checkbox"
                        name="tdsApplicable"
                        checked={formData.tdsApplicable}
                        onChange={handleChange}
                        style={{ width: 18, height: 18, accentColor: '#0d9488' }}
                      />
                      <span>TDS Applicable (Featzsoft YES / NO)</span>
                    </label>
                  </div>

                  {formData.tdsApplicable ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1.25rem' }}>
                      {/* Link to TDS Configuration Rule */}
                      <div style={{ gridColumn: '1 / -1' }}>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                          Link to TDS Configuration Rule (Auto-fills parameters)
                        </label>
                        <select
                          name="tdsConfiguration"
                          value={formData.tdsConfiguration}
                          onChange={handleTdsRuleChange}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.875rem',
                            backgroundColor: '#ffffff',
                          }}
                        >
                          <option value="">None / Custom TDS Setup</option>
                          {tdsRules.map((r) => (
                            <option key={r._id} value={r._id}>
                              {r.documentNumber} • {r.ruleName} ({r.tdsPercentage}%)
                            </option>
                          ))}
                        </select>
                        <span style={{ fontSize: '0.725rem', color: '#0d9488', marginTop: '2px', display: 'block' }}>
                          Selecting a configured TDS rule will automatically pull Section, Rate %, and Payable Ledger.
                        </span>
                      </div>

                      {/* Service Nature / Section */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                          Service Nature (TDS Section)
                        </label>
                        <input
                          type="text"
                          name="serviceNature"
                          value={formData.serviceNature}
                          onChange={handleChange}
                          placeholder="e.g. 194C, 194J, 194I"
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.875rem',
                          }}
                        />
                      </div>

                      {/* TDS Percentage */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                          TDS Percentage (%)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          name="tdsPercentage"
                          value={formData.tdsPercentage}
                          onChange={handleChange}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.875rem',
                          }}
                        />
                      </div>

                      {/* TDS Payable Account */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                          TDS Payable Account (Ledger)
                        </label>
                        <select
                          name="tdsAccount"
                          value={formData.tdsAccount}
                          onChange={handleChange}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.875rem',
                            backgroundColor: '#ffffff',
                          }}
                        >
                          <option value="">Select TDS Payable Ledger...</option>
                          {tdsLedgers.map((l) => (
                            <option key={l._id} value={l._id}>
                              {l.code ? `[${l.code}] ` : ''}
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Effect From */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                          Effect From Date
                        </label>
                        <input
                          type="date"
                          name="effectiveFrom"
                          value={formData.effectiveFrom}
                          onChange={handleChange}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.875rem',
                          }}
                        />
                      </div>

                      {/* Effect To */}
                      <div>
                        <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                          Effect To Date (Optional)
                        </label>
                        <input
                          type="date"
                          name="effectiveTo"
                          value={formData.effectiveTo}
                          onChange={handleChange}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            fontSize: '0.875rem',
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div style={{ padding: '1rem', textAlign: 'center', color: '#64748b', fontSize: '0.875rem' }}>
                      TDS deduction is not applicable for this service charge master.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= STEP 3: EXTENDED FEATZSOFT SETTINGS ================= */}
            {currentStep === 3 && (
              <div style={{ animation: 'fadeIn 0.25s ease-out' }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: '#7c3aed',
                    marginBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Sparkles size={16} />
                  Step 3: Extended Featzsoft Settings (CM039)
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
                  {/* Pooja Type */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Pooja Type (Featzsoft Reference)
                    </label>
                    <select
                      name="poojaType"
                      value={formData.poojaType}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      {POOJA_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <span style={{ fontSize: '0.725rem', color: '#64748b', marginTop: '2px', display: 'block' }}>
                      Special occasion or ritual cycle setting
                    </span>
                  </div>

                  {/* Subscription Type */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Subscription / Cycle Type
                    </label>
                    <select
                      name="subscriptionType"
                      value={formData.subscriptionType}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      {SUBSCRIPTION_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <span style={{ fontSize: '0.725rem', color: '#64748b', marginTop: '2px', display: 'block' }}>
                      Billing frequency for contract billing
                    </span>
                  </div>

                  {/* Default Tax Rate % */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Default GST Tax Rate (%)
                    </label>
                    <select
                      name="defaultTaxRate"
                      value={formData.defaultTaxRate}
                      onChange={handleChange}
                      style={{
                        width: '100%',
                        padding: '9px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                        backgroundColor: '#ffffff',
                      }}
                    >
                      <option value="18">18% GST (Standard Services)</option>
                      <option value="12">12% GST</option>
                      <option value="5">5% GST</option>
                      <option value="28">28% GST</option>
                      <option value="0">0% (Nil / Exempt)</option>
                    </select>
                    <span style={{ fontSize: '0.725rem', color: '#64748b', marginTop: '2px', display: 'block' }}>
                      Default applicable tax slab for voucher auto-calculation
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* ================= STEP 4: DEDICATED REVIEW & CONFIRMATION ================= */}
            {currentStep === 4 && (
              <div style={{ animation: 'fadeIn 0.25s ease-out' }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: '#059669',
                    marginBottom: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Eye size={16} />
                  Step 4: Review All Details Before Final Submission
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                  {/* Card 1: General Information Review */}
                  <div
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '0.75rem 1rem',
                        backgroundColor: '#f8fafc',
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.85rem', color: '#1e293b' }}>
                        <Layers size={16} style={{ color: '#2563eb' }} />
                        <span>General Information & Allocation</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(1)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#2563eb',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Edit2 size={13} />
                        <span>Edit Step 1</span>
                      </button>
                    </div>

                    <div style={{ padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Service Code</span>
                        <strong style={{ fontFamily: 'monospace', color: '#2563eb', fontSize: '0.9rem' }}>{formData.serviceCode}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Service Name</span>
                        <strong style={{ color: '#0f172a' }}>{formData.serviceName}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Service Type</span>
                        <strong style={{ color: '#334155' }}>[{formData.serviceTypeCode}] {formData.serviceType}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Expense Account (Ledger)</span>
                        <strong style={{ color: '#2563eb' }}>{selectedExpenseObj?.name || 'Not Selected'}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Branch Allocation</span>
                        <strong style={{ color: '#334155' }}>{selectedBranchObj?.name || 'All Branches (Global Master)'}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Default Vendor</span>
                        <strong style={{ color: '#334155' }}>{selectedVendorObj?.name || 'None (Selected at Entry)'}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Status</span>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '1px 8px',
                            borderRadius: '12px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            backgroundColor: formData.status === 'active' ? '#ecfdf5' : '#fef2f2',
                            color: formData.status === 'active' ? '#059669' : '#dc2626',
                          }}
                        >
                          {formData.status === 'active' ? 'ACTIVE' : 'INACTIVE'}
                        </span>
                      </div>
                      {formData.remarks && (
                        <div style={{ gridColumn: '1 / -1', marginTop: '4px' }}>
                          <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Remarks</span>
                          <span style={{ color: '#475569', fontStyle: 'italic' }}>"{formData.remarks}"</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card 2: TDS Configuration Review */}
                  <div
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '0.75rem 1rem',
                        backgroundColor: '#f8fafc',
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.85rem', color: '#1e293b' }}>
                        <Percent size={16} style={{ color: '#0d9488' }} />
                        <span>TDS Information & Rules</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(2)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#0d9488',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Edit2 size={13} />
                        <span>Edit Step 2</span>
                      </button>
                    </div>

                    <div style={{ padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>TDS Applicable</span>
                        <strong style={{ color: formData.tdsApplicable ? '#0d9488' : '#64748b' }}>
                          {formData.tdsApplicable ? 'YES (Enabled)' : 'NO'}
                        </strong>
                      </div>
                      {formData.tdsApplicable && (
                        <>
                          <div>
                            <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Service Nature / Section</span>
                            <strong style={{ color: '#0f766e' }}>{formData.serviceNature || '194C'}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>TDS Percentage</span>
                            <strong style={{ color: '#0f766e', fontSize: '0.95rem' }}>{formData.tdsPercentage}%</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>TDS Payable Account</span>
                            <strong style={{ color: '#0f766e' }}>{selectedTdsAccountObj?.name || 'Company Duties & Taxes'}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Effect From</span>
                            <strong>{formData.effectiveFrom || 'Immediate'}</strong>
                          </div>
                          <div>
                            <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Effect To</span>
                            <strong>{formData.effectiveTo || 'Indefinite'}</strong>
                          </div>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Card 3: Extended Settings Review */}
                  <div
                    style={{
                      backgroundColor: '#ffffff',
                      borderRadius: '10px',
                      border: '1px solid #e2e8f0',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        padding: '0.75rem 1rem',
                        backgroundColor: '#f8fafc',
                        borderBottom: '1px solid #e2e8f0',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 600, fontSize: '0.85rem', color: '#1e293b' }}>
                        <Sparkles size={16} style={{ color: '#7c3aed' }} />
                        <span>Extended Featzsoft Configuration (CM039)</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(3)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          color: '#7c3aed',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <Edit2 size={13} />
                        <span>Edit Step 3</span>
                      </button>
                    </div>

                    <div style={{ padding: '1rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Pooja Type</span>
                        <strong style={{ color: '#4c1d95' }}>{selectedPoojaObj?.label || formData.poojaType}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Subscription Type</span>
                        <strong style={{ color: '#4c1d95' }}>{selectedSubscrObj?.label || formData.subscriptionType}</strong>
                      </div>
                      <div>
                        <span style={{ color: '#64748b', fontSize: '0.75rem', textTransform: 'uppercase', display: 'block' }}>Default GST Tax Rate</span>
                        <strong style={{ color: '#4c1d95', fontSize: '0.95rem' }}>{formData.defaultTaxRate}% GST</strong>
                      </div>
                    </div>
                  </div>

                  {/* Confirmation note */}
                  <div
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: '8px',
                      backgroundColor: '#ecfdf5',
                      border: '1px solid #a7f3d0',
                      color: '#065f46',
                      fontSize: '0.825rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '8px',
                    }}
                  >
                    <CheckCircle size={18} style={{ color: '#059669', flexShrink: 0 }} />
                    <span>
                      All master details are verified. Click <strong>"{isEditing ? 'Confirm & Update Service Charge' : 'Confirm & Save Service Charge'}"</strong> below to finalize and persist this master record.
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer with Stepper Controls */}
          <div
            style={{
              padding: '1rem 1.5rem',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              backgroundColor: '#f8fafc',
            }}
          >
            {/* Left side: Step Indicator or Cancel */}
            <div>
              {currentStep > 1 ? (
                <button
                  type="button"
                  onClick={handlePrevStep}
                  disabled={submitting}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '0.875rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <ArrowLeft size={16} />
                  <span>Back</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  style={{
                    padding: '8px 16px',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '0.875rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
              )}
            </div>

            {/* Right side: Next Step or Save on Review step */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              {currentStep < 4 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  style={{
                    padding: '8px 20px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    boxShadow: '0 2px 4px rgba(37, 99, 235, 0.2)',
                  }}
                >
                  <span>
                    {currentStep === 3 ? 'Continue to Review (Step 4)' : `Continue to Step ${currentStep + 1}`}
                  </span>
                  <ArrowRight size={16} />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '8px 24px',
                    borderRadius: '6px',
                    border: 'none',
                    backgroundColor: '#059669',
                    color: '#ffffff',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    cursor: submitting ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    boxShadow: '0 2px 6px rgba(5, 150, 105, 0.3)',
                    opacity: submitting ? 0.7 : 1,
                  }}
                >
                  {submitting ? (
                    'Saving...'
                  ) : (
                    <>
                      <Check size={18} />
                      <span>{isEditing ? 'Confirm & Update Service Charge' : 'Confirm & Save Service Charge'}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
