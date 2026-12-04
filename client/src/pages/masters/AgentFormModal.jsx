import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { agentsApi } from '../../api/agents.js';
import { listLedgers } from '../../api/ledgers.js';
import { listBranches } from '../../api/branches.js';
import { costCentresApi } from '../../api/costCentres.js';
import { tdsConfigurationsApi } from '../../api/tdsConfigurations.js';
import { GST_STATE_MAP, normalizeIndianState } from '../../utils/gstUtils.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  Contact,
  Building,
  Phone,
  Mail,
  MapPin,
  FileText,
  CreditCard,
  Landmark,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Info,
  Lock,
  ChevronRight,
  ChevronLeft,
  Check,
  Edit3,
  ShieldCheck,
  Percent,
  Calendar,
  Layers,
} from 'lucide-react';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const STEPS = [
  { id: 1, label: 'Basic Info', icon: Contact, subtitle: 'Identity & Type' },
  { id: 2, label: 'Contact & Location', icon: MapPin, subtitle: 'Address & Phone' },
  { id: 3, label: 'Tax & Commission', icon: Percent, subtitle: 'Slabs & Sec 194H' },
  { id: 4, label: 'Accounting Config', icon: Landmark, subtitle: 'Ledgers & Cost' },
  { id: 5, label: 'Review & Confirm', icon: CheckCircle2, subtitle: 'Summary & Save' },
];

export default function AgentFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialAgent = null,
  onSuccess,
}) {
  const isEditing = Boolean(initialAgent?._id);

  // Stepper State
  const [currentStep, setCurrentStep] = useState(1);
  const [stepError, setStepError] = useState(null);

  // Step 1: Basic Information
  const [agentCode, setAgentCode] = useState('');
  const [agentName, setAgentName] = useState('');
  const [agentType, setAgentType] = useState('Individual');
  const [contactPerson, setContactPerson] = useState('');
  const [status, setStatus] = useState('Active');

  // Step 2: Contact Information
  const [mobile, setMobile] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [country, setCountry] = useState('India');

  // Step 3: Tax & Commission Configuration
  const [pan, setPan] = useState('');
  const [gstin, setGstin] = useState('');
  const [commissionType, setCommissionType] = useState('Percentage');
  const [commissionRate, setCommissionRate] = useState('2.5');
  const [fixedCommissionAmount, setFixedCommissionAmount] = useState('0');
  const [commissionBasis, setCommissionBasis] = useState('Net Sales Amount');

  // TDS Section 194H
  const [tdsApplicable, setTdsApplicable] = useState(true);
  const [tdsSection, setTdsSection] = useState('194H');
  const [tdsRate, setTdsRate] = useState('5');
  const [tdsThreshold, setTdsThreshold] = useState('15000');
  const [tdsConfigurationId, setTdsConfigurationId] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState(new Date().toISOString().slice(0, 10));
  const [effectiveTo, setEffectiveTo] = useState('');

  // Step 4: Accounting Configuration
  const [commissionExpenseLedgerId, setCommissionExpenseLedgerId] = useState('');
  const [agentPayableLedgerId, setAgentPayableLedgerId] = useState('');
  const [tdsPayableLedgerId, setTdsPayableLedgerId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [costCentreId, setCostCentreId] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('15 Days Net Credit');
  const [remarks, setRemarks] = useState('');

  // Supporting Masters
  const [ledgers, setLedgers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [costCentres, setCostCentres] = useState([]);
  const [tdsRules, setTdsRules] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);

  useSyncNotification(stepError, 'error', 'Agent Validation');
  useSyncNotification(apiError, 'error', 'Agent Error');

  // Load masters for dropdowns
  useEffect(() => {
    if (!companyId || !isOpen) return;
    setLoadingMasters(true);

    Promise.all([
      listLedgers(companyId, { limit: 500 }).catch(() => ({ data: [] })),
      listBranches(companyId).catch(() => ({ data: [] })),
      costCentresApi.list(companyId, { limit: 200 }).catch(() => ({ data: [] })),
      tdsConfigurationsApi.listRules(companyId, { status: 'active', limit: 100 }).catch(() => ({ data: [] })),
    ])
      .then(([ledgersRes, branchesRes, costCentresRes, tdsRes]) => {
        setLedgers(ledgersRes.data?.ledgers || ledgersRes.ledgers || ledgersRes.data || []);
        setBranches(branchesRes.data?.branches || branchesRes.branches || branchesRes.data || []);
        setCostCentres(costCentresRes.data?.costCentres || costCentresRes.costCentres || costCentresRes.data || []);
        const rules = tdsRes.data?.rules || tdsRes.rules || tdsRes.data || [];
        setTdsRules(Array.isArray(rules) ? rules : []);
      })
      .finally(() => setLoadingMasters(false));
  }, [companyId, isOpen]);

  // Initialize or reset form data
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(1);
    setStepError(null);
    setApiError(null);

    if (initialAgent) {
      setAgentCode(initialAgent.agentCode || '');
      setAgentName(initialAgent.agentName || '');
      setAgentType(initialAgent.agentType || 'Individual');
      setContactPerson(initialAgent.contactPerson || '');
      setStatus(initialAgent.status || 'Active');

      setMobile(initialAgent.mobile || '');
      setAlternateMobile(initialAgent.alternateMobile || '');
      setEmail(initialAgent.email || '');
      setAddress(initialAgent.address || '');
      setAddressLine2(initialAgent.addressLine2 || '');
      setCity(initialAgent.city || '');
      setState(initialAgent.state || '');
      setStateCode(initialAgent.stateCode || '');
      setPinCode(initialAgent.pinCode || '');
      setCountry(initialAgent.country || 'India');

      setPan(initialAgent.pan || '');
      setGstin(initialAgent.gstin || '');
      setCommissionType(initialAgent.commissionType || 'Percentage');
      setCommissionRate(initialAgent.commissionRate !== undefined ? String(initialAgent.commissionRate) : '2.5');
      setFixedCommissionAmount(
        initialAgent.fixedCommissionAmount !== undefined ? String(initialAgent.fixedCommissionAmount) : '0'
      );
      setCommissionBasis(initialAgent.commissionBasis || 'Net Sales Amount');

      setTdsApplicable(initialAgent.tdsApplicable !== undefined ? initialAgent.tdsApplicable : true);
      setTdsSection(initialAgent.tdsSection || '194H');
      setTdsRate(initialAgent.tdsRate !== undefined ? String(initialAgent.tdsRate) : '5');
      setTdsThreshold(initialAgent.tdsThreshold !== undefined ? String(initialAgent.tdsThreshold) : '15000');
      setTdsConfigurationId(initialAgent.tdsConfigurationId?._id || initialAgent.tdsConfigurationId || '');
      setEffectiveFrom(
        initialAgent.effectiveFrom ? new Date(initialAgent.effectiveFrom).toISOString().slice(0, 10) : ''
      );
      setEffectiveTo(initialAgent.effectiveTo ? new Date(initialAgent.effectiveTo).toISOString().slice(0, 10) : '');

      setCommissionExpenseLedgerId(
        initialAgent.commissionExpenseLedgerId?._id || initialAgent.commissionExpenseLedgerId || ''
      );
      setAgentPayableLedgerId(
        initialAgent.agentPayableLedgerId?._id || initialAgent.agentPayableLedgerId || ''
      );
      setTdsPayableLedgerId(
        initialAgent.tdsPayableLedgerId?._id || initialAgent.tdsPayableLedgerId || ''
      );
      setBranchId(initialAgent.branchId?._id || initialAgent.branchId || '');
      setCostCentreId(initialAgent.costCentreId?._id || initialAgent.costCentreId || '');
      setPaymentTerms(initialAgent.paymentTerms || '15 Days Net Credit');
      setRemarks(initialAgent.remarks || '');
    } else {
      // Create Mode
      setAgentCode('Generating...');
      setAgentName('');
      setAgentType('Individual');
      setContactPerson('');
      setStatus('Active');

      setMobile('');
      setAlternateMobile('');
      setEmail('');
      setAddress('');
      setAddressLine2('');
      setCity('');
      setState('');
      setStateCode('');
      setPinCode('');
      setCountry('India');

      setPan('');
      setGstin('');
      setCommissionType('Percentage');
      setCommissionRate('2.5');
      setFixedCommissionAmount('0');
      setCommissionBasis('Net Sales Amount');

      setTdsApplicable(true);
      setTdsSection('194H');
      setTdsRate('5');
      setTdsThreshold('15000');
      setTdsConfigurationId('');
      setEffectiveFrom(new Date().toISOString().slice(0, 10));
      setEffectiveTo('');

      setCommissionExpenseLedgerId('');
      setAgentPayableLedgerId('');
      setTdsPayableLedgerId('');
      setBranchId('');
      setCostCentreId('');
      setPaymentTerms('15 Days Net Credit');
      setRemarks('');

      if (companyId) {
        agentsApi
          .getNextCode(companyId)
          .then((res) => {
            const nextCode = res.data?.nextCode || res.nextCode;
            if (nextCode) setAgentCode(nextCode);
          })
          .catch(() => setAgentCode('AGT-0001 (Auto)'));
      }
    }
  }, [isOpen, initialAgent, companyId]);

  // Handle GSTIN change
  const handleGstinChange = (val) => {
    const upper = val.toUpperCase().trim();
    setGstin(upper);

    if (upper.length >= 2) {
      const code = upper.substring(0, 2);
      setStateCode(code);
      const matchedState = GST_STATE_MAP.find((s) => s.code === code);
      if (matchedState) setState(matchedState.name);
    }

    if (upper.length >= 12) {
      const extractedPan = upper.substring(2, 12);
      if (PAN_REGEX.test(extractedPan)) {
        setPan(extractedPan);
      }
    }
  };

  // Step Validation
  const validateCurrentStep = () => {
    setStepError(null);

    if (currentStep === 1) {
      if (!agentName.trim()) {
        setStepError('Agent / Broker Name is required.');
        return false;
      }
      return true;
    }

    if (currentStep === 2) {
      if (mobile.trim() && !PHONE_REGEX.test(mobile.trim())) {
        setStepError('Invalid mobile number format.');
        return false;
      }
      if (alternateMobile.trim() && !PHONE_REGEX.test(alternateMobile.trim())) {
        setStepError('Invalid alternate phone format.');
        return false;
      }
      if (email.trim() && !EMAIL_REGEX.test(email.trim())) {
        setStepError('Invalid email format.');
        return false;
      }
      return true;
    }

    if (currentStep === 3) {
      if (pan.trim() && !PAN_REGEX.test(pan.trim())) {
        setStepError('Invalid PAN format. 10 alphanumeric characters expected (e.g. ABCDE1234F).');
        return false;
      }
      if (gstin.trim() && !GSTIN_REGEX.test(gstin.trim())) {
        setStepError('Invalid GSTIN format. 15 alphanumeric characters expected.');
        return false;
      }

      if (commissionType === 'Percentage') {
        const rate = parseFloat(commissionRate);
        if (isNaN(rate) || rate < 0 || rate > 100) {
          setStepError('Valid commission rate (0% - 100%) is required.');
          return false;
        }
      } else {
        const amt = parseFloat(fixedCommissionAmount);
        if (isNaN(amt) || amt < 0) {
          setStepError('Valid non-negative fixed commission amount is required.');
          return false;
        }
      }

      if (tdsApplicable) {
        const rate = parseFloat(tdsRate);
        if (isNaN(rate) || rate < 0 || rate > 100) {
          setStepError('Valid TDS rate (0% - 100%) is required.');
          return false;
        }
      }

      return true;
    }

    return true;
  };

  const handleNext = () => {
    if (validateCurrentStep()) {
      setCurrentStep((prev) => Math.min(STEPS.length, prev + 1));
    }
  };

  const handlePrev = () => {
    setStepError(null);
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  const handleJumpToStep = (stepId) => {
    if (stepId < currentStep) {
      setStepError(null);
      setCurrentStep(stepId);
    } else {
      if (validateCurrentStep()) {
        setCurrentStep(stepId);
      }
    }
  };

  // Submit Handler
  const handleSubmit = async () => {
    if (!validateCurrentStep()) return;

    setSubmitting(true);
    setApiError(null);

    const payload = {
      agentName: agentName.trim(),
      agentType,
      contactPerson: contactPerson.trim(),
      status,

      mobile: mobile.trim(),
      alternateMobile: alternateMobile.trim(),
      email: email.trim().toLowerCase(),
      address: address.trim(),
      addressLine2: addressLine2.trim(),
      city: city.trim(),
      state: state.trim(),
      stateCode: stateCode.trim(),
      pinCode: pinCode.trim(),
      country: country.trim() || 'India',

      pan: pan.trim().toUpperCase(),
      gstin: gstin.trim().toUpperCase(),

      commissionType,
      commissionRate: commissionType === 'Percentage' ? parseFloat(commissionRate) || 0 : 0,
      fixedCommissionAmount: commissionType === 'Fixed' ? parseFloat(fixedCommissionAmount) || 0 : 0,
      commissionBasis,

      tdsApplicable,
      tdsSection: tdsSection.trim(),
      tdsRate: tdsApplicable ? parseFloat(tdsRate) || 0 : 0,
      tdsThreshold: tdsApplicable ? parseFloat(tdsThreshold) || 0 : 0,
      tdsConfigurationId: tdsConfigurationId || null,
      effectiveFrom: effectiveFrom ? new Date(effectiveFrom) : new Date(),
      effectiveTo: effectiveTo ? new Date(effectiveTo) : null,

      commissionExpenseLedgerId: commissionExpenseLedgerId || null,
      agentPayableLedgerId: agentPayableLedgerId || null,
      tdsPayableLedgerId: tdsPayableLedgerId || null,
      branchId: branchId || null,
      costCentreId: costCentreId || null,
      paymentTerms: paymentTerms.trim(),
      remarks: remarks.trim(),
    };

    try {
      if (isEditing) {
        await agentsApi.update(companyId, initialAgent._id, payload);
      } else {
        await agentsApi.create(companyId, payload);
      }
      onSuccess?.(isEditing ? 'Agent updated successfully.' : 'Agent created successfully.');
      onClose();
    } catch (err) {
      setApiError(err.message || 'Failed to save agent record.');
    } finally {
      setSubmitting(false);
    }
  };

  // Select Options
  const ledgerOptions = useMemo(() => {
    return ledgers.map((l) => ({
      value: l._id,
      label: `${l.name} (${l.code || 'Ledger'}) - ${l.group?.name || l.accountType || ''}`,
    }));
  }, [ledgers]);

  const branchOptions = useMemo(() => {
    return branches.map((b) => ({
      value: b._id,
      label: `${b.name} (${b.code || 'Branch'})`,
    }));
  }, [branches]);

  const costCentreOptions = useMemo(() => {
    return costCentres.map((c) => ({
      value: c._id,
      label: `${c.name} (${c.code || 'Cost Centre'})`,
    }));
  }, [costCentres]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Agent / Broker: ${agentName || agentCode}` : 'Create New Agent / Broker'}
      maxWidth="900px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(92vh, calc(100vh - 2rem))',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
        {/* Stepper Header Bar */}
        <div style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0', padding: '1rem 1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
            {STEPS.map((step, idx) => {
              const isCompleted = step.id < currentStep;
              const isCurrent = step.id === currentStep;
              const StepIcon = step.icon;

              return (
                <React.Fragment key={step.id}>
                  <div
                    onClick={() => handleJumpToStep(step.id)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 4,
                      cursor: step.id <= currentStep ? 'pointer' : 'default',
                      zIndex: 2,
                    }}
                  >
                    <div
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: '50%',
                        backgroundColor: isCompleted ? 'var(--color-primary-light)' : isCurrent ? 'var(--color-primary)' : '#ffffff',
                        border: isCompleted || isCurrent
                          ? '2px solid var(--color-primary)'
                          : '2px solid #cbd5e1',
                        color: isCurrent ? '#ffffff' : isCompleted ? 'var(--color-primary)' : '#64748b',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 600,
                        fontSize: '0.85rem',
                        boxShadow: isCurrent ? '0 0 0 4px rgba(37, 99, 235, 0.15)' : 'none',
                        transition: 'all 0.2s',
                      }}
                    >
                      {isCompleted ? <Check size={18} strokeWidth={2.5} /> : <StepIcon size={17} />}
                    </div>
                    <div style={{ textAlign: 'center' }}>
                      <div
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: isCurrent ? 700 : 600,
                          color: isCurrent ? '#1e293b' : isCompleted ? 'var(--color-primary-text)' : '#64748b',
                        }}
                      >
                        {step.label}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: '#94a3b8' }}>{step.subtitle}</div>
                    </div>
                  </div>

                  {idx < STEPS.length - 1 && (
                    <div
                      style={{
                        flex: 1,
                        height: 2,
                        backgroundColor: isCompleted ? 'var(--color-primary)' : '#e2e8f0',
                        margin: '0 8px',
                        marginBottom: 20,
                        zIndex: 1,
                        transition: 'background-color 0.3s',
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="modal-body" style={{ flex: 1, overflowY: 'auto', padding: '1.25rem 1.5rem' }}>
          {stepError && (
            <div
              style={{
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 6,
                padding: '0.75rem 1rem',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                color: '#991b1b',
                fontSize: '0.85rem',
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <div>{stepError}</div>
            </div>
          )}

          {apiError && (
            <div
              style={{
                backgroundColor: '#fff1f2',
                border: '1px solid #fda4af',
                borderRadius: 6,
                padding: '0.75rem 1rem',
                marginBottom: '1.25rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.75rem',
                color: '#9f1239',
                fontSize: '0.85rem',
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <div>{apiError}</div>
            </div>
          )}

          {/* STEP 1: Basic Information */}
          {currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  backgroundColor: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: 6,
                  padding: '0.75rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  fontSize: '0.82rem',
                  color: '#1e40af',
                }}
              >
                <Lock size={16} />
                <div>
                  <strong>Agent Code:</strong> Auto-generated sequential code (e.g. AGT-0001). Permanently locked
                  and company-scoped.
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="form-label">
                    Agent Code <span style={{ color: '#64748b', fontSize: '0.75rem' }}>(Locked)</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={agentCode}
                      disabled
                      readOnly
                      className="form-input"
                      style={{
                        backgroundColor: '#f1f5f9',
                        color: '#475569',
                        fontWeight: 600,
                        cursor: 'not-allowed',
                        paddingRight: '2rem',
                      }}
                    />
                    <Lock
                      size={14}
                      style={{
                        position: 'absolute',
                        right: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: '#94a3b8',
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label className="form-label required">Agent / Broker Full Name</label>
                  <input
                    type="text"
                    value={agentName}
                    onChange={(e) => setAgentName(e.target.value)}
                    placeholder="e.g. Mehta Commercial Brokers / Rahul Sharma"
                    className="form-input"
                    maxLength={150}
                  />
                </div>

                <div>
                  <label className="form-label">Agent Category / Type</label>
                  <select
                    value={agentType}
                    onChange={(e) => setAgentType(e.target.value)}
                    className="form-select"
                  >
                    <option value="Individual">Individual Commercial Agent</option>
                    <option value="Broker">Broker / Commodity Broker</option>
                    <option value="Agency">Agency / Firm</option>
                    <option value="Corporate Agent">Corporate Brokerage Entity</option>
                    <option value="Commission Agent">Sales Commission Agent</option>
                    <option value="Other">Other Representative</option>
                  </select>
                </div>

                <div>
                  <label className="form-label">Primary Contact Person</label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="e.g. Kishore Mehta"
                    className="form-input"
                    maxLength={100}
                  />
                </div>

                <div>
                  <label className="form-label">Account Status</label>
                  <select value={status} onChange={(e) => setStatus(e.target.value)} className="form-select">
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: Contact Information */}
          {currentStep === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#1e293b' }}>
                  Communication Details
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Primary Mobile Number</label>
                    <input
                      type="text"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="e.g. 9820011223"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>

                  <div>
                    <label className="form-label">Alternate Phone</label>
                    <input
                      type="text"
                      value={alternateMobile}
                      onChange={(e) => setAlternateMobile(e.target.value)}
                      placeholder="e.g. 022-22667788"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>

                  <div>
                    <label className="form-label">Email Address</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="agent@brokerage.example.com"
                      className="form-input"
                      maxLength={120}
                    />
                  </div>
                </div>
              </div>

              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#1e293b' }}>
                  Operating Office / Residence Address
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Address Line 1</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Premises, Chamber, Street, or Road"
                      className="form-input"
                      maxLength={250}
                    />
                  </div>

                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Address Line 2</label>
                    <input
                      type="text"
                      value={addressLine2}
                      onChange={(e) => setAddressLine2(e.target.value)}
                      placeholder="Area, Landmark or Market Complex"
                      className="form-input"
                      maxLength={250}
                    />
                  </div>

                  <div>
                    <label className="form-label">City</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Mumbai / Delhi"
                      className="form-input"
                      maxLength={100}
                    />
                  </div>

                  <div>
                    <label className="form-label">State</label>
                    <input
                      type="text"
                      value={state}
                      onChange={(e) => {
                        const val = e.target.value;
                        setState(val);
                        const norm = normalizeIndianState(val);
                        if (norm) setStateCode(norm.code);
                      }}
                      placeholder="e.g. Maharashtra"
                      className="form-input"
                      maxLength={100}
                    />
                  </div>

                  <div>
                    <label className="form-label">State Code</label>
                    <input
                      type="text"
                      value={stateCode}
                      onChange={(e) => setStateCode(e.target.value)}
                      placeholder="e.g. 27"
                      className="form-input"
                      maxLength={10}
                    />
                  </div>

                  <div>
                    <label className="form-label">PIN Code</label>
                    <input
                      type="text"
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value)}
                      placeholder="e.g. 400001"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Tax & Commission Configuration */}
          {currentStep === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* PAN & GSTIN */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#1e293b' }}>
                  Tax & Statutory Identifiers
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">PAN Number</label>
                    <input
                      type="text"
                      value={pan}
                      onChange={(e) => setPan(e.target.value.toUpperCase())}
                      placeholder="e.g. ABCDE1234F"
                      className="form-input"
                      maxLength={10}
                    />
                  </div>

                  <div>
                    <label className="form-label">GSTIN (If Commission exceeds threshold)</label>
                    <input
                      type="text"
                      value={gstin}
                      onChange={(e) => handleGstinChange(e.target.value)}
                      placeholder="e.g. 27ABCDE1234F1Z5"
                      className="form-input"
                      maxLength={15}
                    />
                  </div>
                </div>
              </div>

              {/* Commission Structure Card */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#1e293b' }}>
                  Commission Schedule & Calculation Basis
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Commission Structure</label>
                    <select
                      value={commissionType}
                      onChange={(e) => setCommissionType(e.target.value)}
                      className="form-select"
                    >
                      <option value="Percentage">Percentage of Transaction Value (%)</option>
                      <option value="Fixed">Fixed Amount Schedule (₹)</option>
                    </select>
                  </div>

                  {commissionType === 'Percentage' ? (
                    <div>
                      <label className="form-label required">Commission Rate (%)</label>
                      <div style={{ position: 'relative' }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={commissionRate}
                          onChange={(e) => setCommissionRate(e.target.value)}
                          placeholder="e.g. 2.5"
                          className="form-input"
                          style={{ paddingRight: '2rem' }}
                        />
                        <Percent
                          size={14}
                          style={{
                            position: 'absolute',
                            right: 10,
                            top: '50%',
                            transform: 'translateY(-50%)',
                            color: '#94a3b8',
                          }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label className="form-label required">Fixed Commission Amount (₹)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={fixedCommissionAmount}
                        onChange={(e) => setFixedCommissionAmount(e.target.value)}
                        placeholder="e.g. 5000"
                        className="form-input"
                      />
                    </div>
                  )}

                  <div>
                    <label className="form-label">Commission Calculation Basis</label>
                    <select
                      value={commissionBasis}
                      onChange={(e) => setCommissionBasis(e.target.value)}
                      className="form-select"
                    >
                      <option value="Net Sales Amount">Net Sales Amount (After Discounts)</option>
                      <option value="Gross Sales / Invoice Value">Gross Sales / Full Invoice Value</option>
                      <option value="Eligible Basic Sales Value">Eligible Basic Sales (Excl. Taxes)</option>
                      <option value="Quantity / Unit Based">Quantity / Unit Based (Per Ton / Box)</option>
                      <option value="Per Transaction / Deal">Per Transaction / Deal</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* TDS Section 194H Card */}
              <div
                style={{
                  backgroundColor: '#fdfbf7',
                  border: '1px solid #fde68a',
                  borderRadius: 8,
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <ShieldCheck size={20} color="#b45309" />
                    <span style={{ fontWeight: 600, fontSize: '0.92rem', color: '#92400e' }}>
                      TDS Compliance (Section 194H - Commission & Brokerage)
                    </span>
                  </div>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.85rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      color: '#1e293b',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={tdsApplicable}
                      onChange={(e) => setTdsApplicable(e.target.checked)}
                      style={{ width: 16, height: 16, cursor: 'pointer', accentColor: 'var(--color-primary)' }}
                    />
                    TDS Applicable
                  </label>
                </div>

                {tdsApplicable && (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                      gap: '1rem',
                      paddingTop: '0.75rem',
                      borderTop: '1px dashed #fcd34d',
                    }}
                  >
                    <div>
                      <label className="form-label required">TDS Section</label>
                      <select
                        value={tdsSection}
                        onChange={(e) => setTdsSection(e.target.value)}
                        className="form-select"
                      >
                        <option value="194H">Section 194H - Commission or Brokerage (5% Std)</option>
                        <option value="194D">Section 194D - Insurance Commission</option>
                        <option value="194G">Section 194G - Lottery / Ticket Commission</option>
                        <option value="Other">Other Section</option>
                      </select>
                    </div>

                    <div>
                      <label className="form-label required">TDS Rate (%)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="100"
                        value={tdsRate}
                        onChange={(e) => setTdsRate(e.target.value)}
                        placeholder="e.g. 5.0"
                        className="form-input"
                      />
                    </div>

                    <div>
                      <label className="form-label">Statutory Exemption Threshold (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={tdsThreshold}
                        onChange={(e) => setTdsThreshold(e.target.value)}
                        placeholder="15000"
                        className="form-input"
                      />
                    </div>

                    <div>
                      <label className="form-label">TDS Configuration Rule</label>
                      <select
                        value={tdsConfigurationId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setTdsConfigurationId(id);
                          const matched = tdsRules.find((r) => r._id === id);
                          if (matched && matched.tdsPercentage !== undefined) {
                            setTdsRate(String(matched.tdsPercentage));
                          }
                        }}
                        className="form-select"
                      >
                        <option value="">-- Use Default Statutory Rates --</option>
                        {tdsRules.map((rule) => (
                          <option key={rule._id} value={rule._id}>
                            {rule.ruleName} ({rule.tdsNature} @ {rule.tdsPercentage}%)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="form-label">Effective From</label>
                      <input
                        type="date"
                        value={effectiveFrom}
                        onChange={(e) => setEffectiveFrom(e.target.value)}
                        className="form-input"
                      />
                    </div>

                    <div>
                      <label className="form-label">Effective To (Optional)</label>
                      <input
                        type="date"
                        value={effectiveTo}
                        onChange={(e) => setEffectiveTo(e.target.value)}
                        className="form-input"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 4: Accounting Configuration */}
          {currentStep === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1.25rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#1e293b' }}>
                  Commission & Payables Accounting Mapping
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Link this agent to actual General Ledger accounts for commission accrual, settlement, and TDS
                  statutory posting.
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Commission Expense Ledger</label>
                    <SearchableSelect
                      options={ledgerOptions}
                      value={commissionExpenseLedgerId}
                      onChange={(val) => setCommissionExpenseLedgerId(val)}
                      placeholder={loadingMasters ? 'Loading Ledgers...' : '-- Select Commission on Sales Account --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">Agent Payable / Creditor Ledger</label>
                    <SearchableSelect
                      options={ledgerOptions}
                      value={agentPayableLedgerId}
                      onChange={(val) => setAgentPayableLedgerId(val)}
                      placeholder={loadingMasters ? 'Loading Ledgers...' : '-- Select Agent Payable Account --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">TDS on Commission Payable Ledger</label>
                    <SearchableSelect
                      options={ledgerOptions}
                      value={tdsPayableLedgerId}
                      onChange={(val) => setTdsPayableLedgerId(val)}
                      placeholder={loadingMasters ? 'Loading Ledgers...' : '-- Select TDS 194H Payable Account --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">Default Operating Branch</label>
                    <SearchableSelect
                      options={branchOptions}
                      value={branchId}
                      onChange={(val) => setBranchId(val)}
                      placeholder={loadingMasters ? 'Loading Branches...' : '-- Select Assigned Operating Branch --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">Cost Centre Mapping</label>
                    <SearchableSelect
                      options={costCentreOptions}
                      value={costCentreId}
                      onChange={(val) => setCostCentreId(val)}
                      placeholder={loadingMasters ? 'Loading Cost Centres...' : '-- Select Sales / Brokerage Cost Centre --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">Payment Terms</label>
                    <input
                      type="text"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="e.g. 15 Days after Invoice Settlement"
                      className="form-input"
                      maxLength={150}
                    />
                  </div>

                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Internal Remarks</label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Commission terms, territory restrictions or notes"
                      className="form-input"
                      maxLength={500}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Review & Confirm */}
          {currentStep === 5 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  backgroundColor: 'var(--color-primary-light)',
                  border: '1px solid #bfdbfe',
                  borderRadius: 6,
                  padding: '0.85rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  color: 'var(--color-primary-text)',
                  fontSize: '0.85rem',
                }}
              >
                <CheckCircle2 size={18} />
                <div>
                  Please review the agent/broker configuration before confirming. These rules will govern commission
                  accrual and Section 194H TDS deductions in sales transactions.
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1rem' }}>
                {/* 1. Basic Info */}
                <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #f1f5f9',
                      paddingBottom: '0.5rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>1. Basic Info</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.75rem', cursor: 'pointer' }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Code:</span>
                      <span style={{ fontWeight: 600 }}>{agentCode}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Agent Name:</span>
                      <span style={{ fontWeight: 600 }}>{agentName}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Category:</span>
                      <span>{agentType}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Contact Person:</span>
                      <span>{contactPerson || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Status:</span>
                      <span style={{ color: status === 'Active' ? '#059669' : '#dc2626', fontWeight: 600 }}>{status}</span>
                    </div>
                  </div>
                </div>

                {/* 2. Contact & Hub */}
                <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #f1f5f9',
                      paddingBottom: '0.5rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>2. Contact & Location</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.75rem', cursor: 'pointer' }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Mobile:</span>
                      <span>{mobile || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Email:</span>
                      <span>{email || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>City / State:</span>
                      <span>{city || '-'}, {state || '-'} ({stateCode || '-'})</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Address:</span>
                      <span style={{ textAlign: 'right', maxWidth: '60%' }}>
                        {[address, addressLine2, pinCode].filter(Boolean).join(', ') || '-'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. Commission & TDS 194H */}
                <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #f1f5f9',
                      paddingBottom: '0.5rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>3. Commission & Sec 194H</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(3)}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.75rem', cursor: 'pointer' }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Commission Structure:</span>
                      <strong style={{ color: '#2563eb' }}>
                        {commissionType === 'Percentage' ? `${commissionRate}%` : `₹${fixedCommissionAmount} Fixed`}
                      </strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Commission Basis:</span>
                      <span>{commissionBasis}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>TDS Section 194H:</span>
                      <span style={{ fontWeight: 600, color: tdsApplicable ? '#059669' : '#64748b' }}>
                        {tdsApplicable ? `Yes (${tdsRate}% over ₹${Number(tdsThreshold).toLocaleString('en-IN')})` : 'No'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>PAN / GSTIN:</span>
                      <span style={{ fontFamily: 'monospace' }}>{pan || '-'}{gstin ? ` / ${gstin}` : ''}</span>
                    </div>
                  </div>
                </div>

                {/* 4. Accounting Config */}
                <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1rem' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      borderBottom: '1px solid #f1f5f9',
                      paddingBottom: '0.5rem',
                      marginBottom: '0.75rem',
                    }}
                  >
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>4. Accounting Config</span>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(4)}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.75rem', cursor: 'pointer' }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Expense Ledger:</span>
                      <span style={{ fontWeight: 600 }}>
                        {ledgerOptions.find((l) => l.value === commissionExpenseLedgerId)?.label ||
                          (commissionExpenseLedgerId ? 'Linked' : 'Not Linked')}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Payable Ledger:</span>
                      <span style={{ fontWeight: 600 }}>
                        {ledgerOptions.find((l) => l.value === agentPayableLedgerId)?.label ||
                          (agentPayableLedgerId ? 'Linked' : 'Not Linked')}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>TDS Payable Ledger:</span>
                      <span style={{ fontWeight: 600 }}>
                        {ledgerOptions.find((l) => l.value === tdsPayableLedgerId)?.label ||
                          (tdsPayableLedgerId ? 'Linked' : 'Not Linked')}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Payment Terms:</span>
                      <span>{paymentTerms}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer Controls */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            padding: '1rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn btn-secondary"
              style={{ fontSize: '0.85rem' }}
            >
              Cancel
            </button>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            {currentStep > 1 && (
              <button
                type="button"
                onClick={handlePrev}
                disabled={submitting}
                className="btn btn-secondary"
                style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.85rem' }}
              >
                <ChevronLeft size={16} /> Previous
              </button>
            )}

            {currentStep < STEPS.length ? (
              <button
                type="button"
                onClick={handleNext}
                className="btn btn-primary"
                style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.85rem' }}
              >
                Next <ChevronRight size={16} />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleSubmit}
                disabled={submitting}
                className="btn btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: '0.85rem',
                }}
              >
                {submitting ? (
                  <>
                    <RefreshCw size={15} className="spin" /> Saving Agent...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} /> {isEditing ? 'Save Changes' : 'Create Agent / Broker'}
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
