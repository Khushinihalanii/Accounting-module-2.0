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

export default function ServiceChargeOtherModal({
  isOpen,
  onClose,
  companyId,
  serviceCharge = null,
  onSaved,
}) {
  const isEditing = Boolean(serviceCharge?._id);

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

        // Filter Expense accounts (Expense nature or standard ledgers)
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
      // Auto-fetch next sequential code for new entry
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
        // Default smart TDS sections for standard service types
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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!formData.serviceCode.trim()) {
      setError('Service Code is required.');
      return;
    }
    if (!formData.serviceName.trim()) {
      setError('Service Name is required.');
      return;
    }
    if (!formData.expenseAccount) {
      setError('Expense Account ledger mapping is required.');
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
          borderRadius: '12px',
          width: '100%',
          maxWidth: '920px',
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
                width: 40,
                height: 40,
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
                Reference Featzsoft CM039 • Reusable master configuration for future service charge entries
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

        {/* Modal Body */}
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

            {/* SECTION 1: GENERAL INFORMATION */}
            <div style={{ marginBottom: '1.5rem' }}>
              <div
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: '#2563eb',
                  marginBottom: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Layers size={16} />
                Section A – General Information
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1rem' }}>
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
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                      fontFamily: 'monospace',
                      fontWeight: 600,
                      backgroundColor: '#f8fafc',
                    }}
                  />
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
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                    }}
                  />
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
                      padding: '8px 12px',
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
                      padding: '8px 12px',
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
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                      backgroundColor: '#ffffff',
                    }}
                  >
                    <option value="">None / Select on Transaction</option>
                    {vendorLedgers.map((v) => (
                      <option key={v._id} value={v._id}>
                        {v.code ? `[${v.code}] ` : ''}
                        {v.name}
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
                      padding: '8px 12px',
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
                      padding: '8px 12px',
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
                    placeholder="Enter any notes or terms applicable to this service charge..."
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                      resize: 'vertical',
                    }}
                  />
                </div>
              </div>
            </div>

            {/* SECTION 2: TDS CONFIGURATION INTEGRATION */}
            <div style={{ marginBottom: '1.5rem', backgroundColor: '#f8fafc', padding: '1.1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.85rem' }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: '#0891b2',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <Percent size={16} />
                  Section B – TDS Information & Integration
                </div>

                {/* TDS Applicable Toggle */}
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                  <input
                    type="checkbox"
                    name="tdsApplicable"
                    checked={formData.tdsApplicable}
                    onChange={handleChange}
                    style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                  />
                  <span>TDS Applicable (Featzsoft YES / NO)</span>
                </label>
              </div>

              {formData.tdsApplicable && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem', marginTop: '0.75rem' }}>
                  {/* Select from existing TDS Configuration Rule */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                      Link to TDS Configuration Rule
                    </label>
                    <select
                      name="tdsConfiguration"
                      value={formData.tdsConfiguration}
                      onChange={handleTdsRuleChange}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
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
                  </div>

                  {/* Service Nature / TDS Section */}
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
                        padding: '8px 12px',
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
                        padding: '8px 12px',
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
                        padding: '8px 12px',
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
                        padding: '8px 12px',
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
                        padding: '8px 12px',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.875rem',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* SECTION 3: ADDITIONAL FEATZSOFT CONFIGURATION */}
            <div>
              <div
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: '#7c3aed',
                  marginBottom: '0.85rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <Sparkles size={16} />
                Section C – Extended Master Settings (Featzsoft CM039)
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem' }}>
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
                      padding: '8px 12px',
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
                </div>

                {/* Subscr. Type */}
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
                      padding: '8px 12px',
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
                </div>

                {/* Default Tax % */}
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, color: '#334155', marginBottom: '4px' }}>
                    Default Tax Rate (%)
                  </label>
                  <select
                    name="defaultTaxRate"
                    value={formData.defaultTaxRate}
                    onChange={handleChange}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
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
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div
            style={{
              padding: '1rem 1.5rem',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px',
              backgroundColor: '#f8fafc',
            }}
          >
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
            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '8px 20px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: '#2563eb',
                color: '#ffffff',
                fontSize: '0.875rem',
                fontWeight: 600,
                cursor: submitting ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                opacity: submitting ? 0.7 : 1,
              }}
            >
              {submitting ? 'Saving...' : isEditing ? 'Update Service Charge' : 'Save Service Charge'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
