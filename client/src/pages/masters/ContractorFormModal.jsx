import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { contractorsApi } from '../../api/contractors.js';
import { listLedgers } from '../../api/ledgers.js';
import { tdsConfigurationsApi } from '../../api/tdsConfigurations.js';
import { GST_STATE_MAP, normalizeIndianState } from '../../utils/gstUtils.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  Briefcase,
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
} from 'lucide-react';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const STEPS = [
  { id: 1, label: 'Basic Details', icon: Briefcase, subtitle: 'Identity & Type' },
  { id: 2, label: 'GST & TDS', icon: FileText, subtitle: 'Sec 194C & Tax' },
  { id: 3, label: 'Contact & Address', icon: MapPin, subtitle: 'Location & Phone' },
  { id: 4, label: 'Accounting & Bank', icon: Landmark, subtitle: 'Ledger & Banking' },
  { id: 5, label: 'Review & Create', icon: CheckCircle2, subtitle: 'Summary & Confirm' },
];

export default function ContractorFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialContractor = null,
  onSuccess,
}) {
  const isEditing = Boolean(initialContractor?._id);

  // Stepper State
  const [currentStep, setCurrentStep] = useState(1);
  const [stepError, setStepError] = useState(null);

  // Step 1: Basic Details
  const [contractorCode, setContractorCode] = useState('');
  const [contractorName, setContractorName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [contractorType, setContractorType] = useState('Individual');
  const [contactPerson, setContactPerson] = useState('');
  const [status, setStatus] = useState('Active');

  // Step 2: GST & TDS Details
  const [gstRegistrationType, setGstRegistrationType] = useState('Unregistered');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [tdsApplicable, setTdsApplicable] = useState(true);
  const [tdsSection, setTdsSection] = useState('194C');
  const [tdsConfigurationId, setTdsConfigurationId] = useState('');
  const [contractorClassification, setContractorClassification] = useState('Individual_HUF');
  const [tdsRate, setTdsRate] = useState('1');
  const [lowerDeductionCertificate, setLowerDeductionCertificate] = useState('');
  const [labourLicenseNo, setLabourLicenseNo] = useState('');
  const [pfEsicRegistration, setPfEsicRegistration] = useState('');

  // Step 3: Contact & Address
  const [mobile, setMobile] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [addressLine1, setAddressLine1] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [district, setDistrict] = useState('');
  const [state, setState] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [country, setCountry] = useState('India');

  // Step 4: Accounting & Banking
  const [linkedLedgerId, setLinkedLedgerId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceType, setOpeningBalanceType] = useState('Cr'); // Default Credit for Creditor
  const [creditLimit, setCreditLimit] = useState('0');
  const [creditPeriod, setCreditPeriod] = useState('30');
  const [paymentTerms, setPaymentTerms] = useState('30 Days Net Credit');

  const [bankName, setBankName] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [branchName, setBranchName] = useState('');
  const [remarks, setRemarks] = useState('');

  // Supporting Masters
  const [ledgers, setLedgers] = useState([]);
  const [tdsRules, setTdsRules] = useState([]);
  const [loadingLedgers, setLoadingLedgers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);

  useSyncNotification(stepError, 'error', 'Contractor Validation');
  useSyncNotification(apiError, 'error', 'Contractor Error');

  // Load candidate ledgers and TDS configurations
  useEffect(() => {
    if (!companyId || !isOpen) return;

    setLoadingLedgers(true);
    listLedgers(companyId, { limit: 500, isActive: true })
      .then((res) => {
        setLedgers(res.data?.ledgers || res.ledgers || []);
      })
      .catch((err) => console.warn('Failed to load ledgers for contractor linkage:', err.message))
      .finally(() => setLoadingLedgers(false));

    tdsConfigurationsApi
      .listRules(companyId, { status: 'active', limit: 100 })
      .then((res) => {
        const rules = res.data?.rules || res.rules || res.data || [];
        setTdsRules(Array.isArray(rules) ? rules : []);
      })
      .catch((err) => console.warn('Failed to load TDS rules:', err.message));
  }, [companyId, isOpen]);

  // Initialize or reset form data
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(1);
    setStepError(null);
    setApiError(null);

    if (initialContractor) {
      setContractorCode(initialContractor.contractorCode || '');
      setContractorName(initialContractor.contractorName || '');
      setLegalName(initialContractor.legalName || '');
      setContractorType(initialContractor.contractorType || 'Individual');
      setContactPerson(initialContractor.contactPerson || '');
      setStatus(initialContractor.status || 'Active');

      setGstRegistrationType(initialContractor.gstRegistrationType || 'Unregistered');
      setGstin(initialContractor.gstin || '');
      setPan(initialContractor.pan || '');
      setTdsApplicable(initialContractor.tdsApplicable !== undefined ? initialContractor.tdsApplicable : true);
      setTdsSection(initialContractor.tdsSection || '194C');
      setTdsConfigurationId(initialContractor.tdsConfigurationId?._id || initialContractor.tdsConfigurationId || '');
      setContractorClassification(initialContractor.contractorClassification || 'Individual_HUF');
      setTdsRate(initialContractor.tdsRate !== undefined ? String(initialContractor.tdsRate) : '1');
      setLowerDeductionCertificate(initialContractor.lowerDeductionCertificate || '');
      setLabourLicenseNo(initialContractor.labourLicenseNo || '');
      setPfEsicRegistration(initialContractor.pfEsicRegistration || '');

      setMobile(initialContractor.mobile || '');
      setAlternateMobile(initialContractor.alternateMobile || '');
      setEmail(initialContractor.email || '');
      setWebsite(initialContractor.website || '');
      setAddressLine1(initialContractor.addressLine1 || initialContractor.address || '');
      setAddressLine2(initialContractor.addressLine2 || '');
      setCity(initialContractor.city || '');
      setDistrict(initialContractor.district || '');
      setState(initialContractor.state || '');
      setStateCode(initialContractor.stateCode || '');
      setPinCode(initialContractor.pinCode || '');
      setCountry(initialContractor.country || 'India');

      setLinkedLedgerId(initialContractor.linkedLedgerId?._id || initialContractor.linkedLedgerId || '');
      setOpeningBalance(String(initialContractor.openingBalance !== undefined ? initialContractor.openingBalance : 0));
      setOpeningBalanceType(initialContractor.openingBalanceType || 'Cr');
      setCreditLimit(String(initialContractor.creditLimit !== undefined ? initialContractor.creditLimit : 0));
      setCreditPeriod(String(initialContractor.creditPeriod !== undefined ? initialContractor.creditPeriod : 30));
      setPaymentTerms(initialContractor.paymentTerms || '30 Days Net Credit');

      setBankName(initialContractor.bankName || '');
      setAccountHolderName(initialContractor.accountHolderName || '');
      setAccountNumber(initialContractor.accountNumber || '');
      setIfscCode(initialContractor.ifscCode || '');
      setBranchName(initialContractor.branchName || initialContractor.bankBranch || '');
      setRemarks(initialContractor.remarks || '');
    } else {
      // Create Mode: fetch preview code
      setContractorCode('Generating...');
      setContractorName('');
      setLegalName('');
      setContractorType('Individual');
      setContactPerson('');
      setStatus('Active');

      setGstRegistrationType('Unregistered');
      setGstin('');
      setPan('');
      setTdsApplicable(true);
      setTdsSection('194C');
      setTdsConfigurationId('');
      setContractorClassification('Individual_HUF');
      setTdsRate('1');
      setLowerDeductionCertificate('');
      setLabourLicenseNo('');
      setPfEsicRegistration('');

      setMobile('');
      setAlternateMobile('');
      setEmail('');
      setWebsite('');
      setAddressLine1('');
      setAddressLine2('');
      setCity('');
      setDistrict('');
      setState('');
      setStateCode('');
      setPinCode('');
      setCountry('India');

      setLinkedLedgerId('');
      setOpeningBalance('0');
      setOpeningBalanceType('Cr');
      setCreditLimit('0');
      setCreditPeriod('30');
      setPaymentTerms('30 Days Net Credit');

      setBankName('');
      setAccountHolderName('');
      setAccountNumber('');
      setIfscCode('');
      setBranchName('');
      setRemarks('');

      if (companyId) {
        contractorsApi
          .getNextCode(companyId)
          .then((res) => {
            const nextCode = res.data?.nextCode || res.nextCode;
            if (nextCode) setContractorCode(nextCode);
          })
          .catch(() => setContractorCode('CON-0001 (Auto)'));
      }
    }
  }, [isOpen, initialContractor, companyId]);

  // Auto-sync Classification with Contractor Type & Section 194C rate suggestion
  useEffect(() => {
    if (['Company', 'LLP'].includes(contractorType)) {
      setContractorClassification('Company');
      if (tdsSection === '194C' && !isEditing) {
        setTdsRate('2');
      }
    } else if (['Partnership'].includes(contractorType)) {
      setContractorClassification('Partnership');
      if (tdsSection === '194C' && !isEditing) {
        setTdsRate('2');
      }
    } else {
      setContractorClassification('Individual_HUF');
      if (tdsSection === '194C' && !isEditing) {
        setTdsRate('1');
      }
    }
  }, [contractorType, tdsSection, isEditing]);

  // Handle GSTIN changes (Auto extract PAN & State Code)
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

  // Step Validations
  const validateCurrentStep = () => {
    setStepError(null);

    if (currentStep === 1) {
      if (!contractorName.trim()) {
        setStepError('Contractor Name is required.');
        return false;
      }
      return true;
    }

    if (currentStep === 2) {
      if (['Regular', 'Composition'].includes(gstRegistrationType)) {
        if (!gstin.trim()) {
          setStepError(`GSTIN is mandatory for "${gstRegistrationType}" registered contractors.`);
          return false;
        }
        if (!GSTIN_REGEX.test(gstin.trim())) {
          setStepError('Invalid GSTIN format. 15 alphanumeric characters expected (e.g. 24AABCA1234F1Z5).');
          return false;
        }
      }

      if (gstin.trim() && !GSTIN_REGEX.test(gstin.trim())) {
        setStepError('Invalid GSTIN format. 15 alphanumeric characters expected.');
        return false;
      }

      if (pan.trim() && !PAN_REGEX.test(pan.trim())) {
        setStepError('Invalid PAN format. 10 alphanumeric characters expected (e.g. ABCPS1234F).');
        return false;
      }

      if (tdsApplicable) {
        if (!tdsSection.trim()) {
          setStepError('TDS Section is required when TDS is applicable (e.g. 194C).');
          return false;
        }
        const rate = parseFloat(tdsRate);
        if (isNaN(rate) || rate < 0 || rate > 100) {
          setStepError('Valid TDS rate (0% - 100%) is required.');
          return false;
        }
      }

      return true;
    }

    if (currentStep === 3) {
      if (mobile.trim() && !PHONE_REGEX.test(mobile.trim())) {
        setStepError('Invalid mobile number format.');
        return false;
      }
      if (alternateMobile.trim() && !PHONE_REGEX.test(alternateMobile.trim())) {
        setStepError('Invalid alternate mobile number format.');
        return false;
      }
      if (email.trim() && !EMAIL_REGEX.test(email.trim())) {
        setStepError('Invalid email format.');
        return false;
      }
      return true;
    }

    if (currentStep === 4) {
      const ob = parseFloat(openingBalance);
      if (isNaN(ob) || ob < 0) {
        setStepError('Opening Balance must be a non-negative number.');
        return false;
      }
      const cl = parseFloat(creditLimit);
      if (isNaN(cl) || cl < 0) {
        setStepError('Credit Limit must be a non-negative number.');
        return false;
      }
      const cp = parseInt(creditPeriod, 10);
      if (isNaN(cp) || cp < 0) {
        setStepError('Credit Period must be a non-negative number of days.');
        return false;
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

  // Final Form Submission
  const handleSubmit = async () => {
    if (!validateCurrentStep()) return;

    setSubmitting(true);
    setApiError(null);

    const payload = {
      contractorName: contractorName.trim(),
      legalName: legalName.trim(),
      contractorType,
      contactPerson: contactPerson.trim(),
      status,

      gstRegistrationType,
      gstin: gstin.trim().toUpperCase(),
      pan: pan.trim().toUpperCase(),
      tdsApplicable,
      tdsSection: tdsSection.trim(),
      tdsConfigurationId: tdsConfigurationId || null,
      contractorClassification,
      tdsRate: tdsApplicable ? parseFloat(tdsRate) || 0 : 0,
      lowerDeductionCertificate: lowerDeductionCertificate.trim(),
      labourLicenseNo: labourLicenseNo.trim(),
      pfEsicRegistration: pfEsicRegistration.trim(),

      mobile: mobile.trim(),
      alternateMobile: alternateMobile.trim(),
      email: email.trim().toLowerCase(),
      website: website.trim(),
      addressLine1: addressLine1.trim(),
      addressLine2: addressLine2.trim(),
      city: city.trim(),
      district: district.trim(),
      state: state.trim(),
      stateCode: stateCode.trim(),
      pinCode: pinCode.trim(),
      country: country.trim() || 'India',

      linkedLedgerId: linkedLedgerId || null,
      openingBalance: parseFloat(openingBalance) || 0,
      openingBalanceType,
      creditLimit: parseFloat(creditLimit) || 0,
      creditPeriod: parseInt(creditPeriod, 10) || 30,
      paymentTerms: paymentTerms.trim(),

      bankName: bankName.trim(),
      accountHolderName: accountHolderName.trim(),
      accountNumber: accountNumber.trim(),
      ifscCode: ifscCode.trim().toUpperCase(),
      branchName: branchName.trim(),
      remarks: remarks.trim(),
    };

    try {
      if (isEditing) {
        await contractorsApi.update(companyId, initialContractor._id, payload);
      } else {
        await contractorsApi.create(companyId, payload);
      }
      onSuccess?.(isEditing ? 'Contractor updated successfully.' : 'Contractor created successfully.');
      onClose();
    } catch (err) {
      setApiError(err.message || 'Failed to save contractor record.');
    } finally {
      setSubmitting(false);
    }
  };

  // Ledger Select Options
  const ledgerOptions = useMemo(() => {
    const linked = initialContractor?.linkedLedgerId;
    const missing = linked?._id && !ledgers.some((l) => l._id === linked._id) ? [linked] : [];
    return [...ledgers, ...missing].map((l) => ({
      value: l._id,
      label: `${l.name} (${l.code || 'No Code'}) - ${l.group?.name || l.accountType || 'Ledger'}`,
    }));
  }, [ledgers, initialContractor]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Contractor: ${contractorName || contractorCode}` : 'Create New Contractor'}
      maxWidth="900px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(92vh, calc(100vh - 2rem))',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          overflow: 'hidden',
        }}
      >
        {/* Stepper Header Bar */}
        <div
          style={{
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            padding: '1rem 1.5rem',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              position: 'relative',
            }}
          >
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
                        backgroundColor: isCompleted ? '#10b981' : isCurrent ? '#2563eb' : '#ffffff',
                        border: isCompleted
                          ? '2px solid #10b981'
                          : isCurrent
                          ? '2px solid #2563eb'
                          : '2px solid #cbd5e1',
                        color: isCompleted || isCurrent ? '#ffffff' : '#64748b',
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
                          color: isCurrent ? '#1e293b' : isCompleted ? '#059669' : '#64748b',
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
                        backgroundColor: isCompleted ? '#10b981' : '#e2e8f0',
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
        <div
          className="modal-body"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '1.25rem 1.5rem',
          }}
        >
          {/* Validation Banner */}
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
              <div style={{ flex: 1 }}>{stepError}</div>
            </div>
          )}

          {/* API Error Banner */}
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
              <div style={{ flex: 1 }}>{apiError}</div>
            </div>
          )}

          {/* STEP 1: Basic Details */}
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
                  <strong>Contractor Code:</strong> Automatically generated and permanently locked by the ERP. It
                  cannot be manually edited or re-assigned.
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="form-label">
                    Contractor Code <span style={{ color: '#64748b', fontSize: '0.75rem' }}>(Locked)</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={contractorCode}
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
                  <label className="form-label required">Contractor Display Name</label>
                  <input
                    type="text"
                    value={contractorName}
                    onChange={(e) => setContractorName(e.target.value)}
                    placeholder="e.g. Sharma Labour Contractors"
                    className="form-input"
                    maxLength={150}
                  />
                </div>

                <div>
                  <label className="form-label">Legal / Trade Name</label>
                  <input
                    type="text"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="e.g. Sharma Labour Contracts & Services Pvt Ltd"
                    className="form-input"
                    maxLength={150}
                  />
                </div>

                <div>
                  <label className="form-label">Contractor Entity Type</label>
                  <select
                    value={contractorType}
                    onChange={(e) => setContractorType(e.target.value)}
                    className="form-select"
                  >
                    <option value="Individual">Individual / Proprietorship</option>
                    <option value="Company">Private / Public Limited Company</option>
                    <option value="Partnership">Partnership Firm</option>
                    <option value="LLP">Limited Liability Partnership (LLP)</option>
                    <option value="HUF">Hindu Undivided Family (HUF)</option>
                    <option value="Society/Trust">Society / Trust / AOP</option>
                    <option value="Other">Other / Subcontractor</option>
                  </select>
                </div>

                <div>
                  <label className="form-label">Primary Contact Person</label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="e.g. Ramesh Sharma"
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

          {/* STEP 2: GST & TDS Details */}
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
                  GST & PAN Identification
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">GST Registration Type</label>
                    <select
                      value={gstRegistrationType}
                      onChange={(e) => setGstRegistrationType(e.target.value)}
                      className="form-select"
                    >
                      <option value="Unregistered">Unregistered</option>
                      <option value="Regular">Regular Registered</option>
                      <option value="Composition">Composition Scheme</option>
                      <option value="Consumer">Consumer</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div>
                    <label
                      className={`form-label ${
                        ['Regular', 'Composition'].includes(gstRegistrationType) ? 'required' : ''
                      }`}
                    >
                      GSTIN
                    </label>
                    <input
                      type="text"
                      value={gstin}
                      onChange={(e) => handleGstinChange(e.target.value)}
                      placeholder="e.g. 24AABCA1234F1Z5"
                      className="form-input"
                      maxLength={15}
                    />
                  </div>

                  <div>
                    <label className="form-label">PAN Number</label>
                    <input
                      type="text"
                      value={pan}
                      onChange={(e) => setPan(e.target.value.toUpperCase())}
                      placeholder="e.g. ABCPS1234F"
                      className="form-input"
                      maxLength={10}
                    />
                  </div>
                </div>
              </div>

              {/* TDS & Section 194C Configuration Card */}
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
                      TDS Compliance (Section 194C / Work Contracts)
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
                      style={{ width: 16, height: 16, cursor: 'pointer' }}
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
                        <option value="194C">Section 194C - Payments to Contractors & Subcontractors</option>
                        <option value="194J">Section 194J - Technical / Professional Services</option>
                        <option value="194I">Section 194I - Rent on Equipment/Machinery</option>
                        <option value="194Q">Section 194Q - Purchase of Goods</option>
                        <option value="Other">Other Statutory Section</option>
                      </select>
                    </div>

                    <div>
                      <label className="form-label">TDS Statutory Rule / Configuration</label>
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
                      <label className="form-label required">Contractor Classification</label>
                      <select
                        value={contractorClassification}
                        onChange={(e) => setContractorClassification(e.target.value)}
                        className="form-select"
                      >
                        <option value="Individual_HUF">Individual / Sole Proprietor / HUF (1% Std)</option>
                        <option value="Company">Company / Corporate Entity (2% Std)</option>
                        <option value="Partnership">Partnership Firm / LLP (2% Std)</option>
                        <option value="Other">Other Entity</option>
                      </select>
                    </div>

                    <div>
                      <label className="form-label required">TDS Deduction Rate (%)</label>
                      <div style={{ position: 'relative' }}>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          max="100"
                          value={tdsRate}
                          onChange={(e) => setTdsRate(e.target.value)}
                          placeholder="e.g. 1.0 or 2.0"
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

                    <div>
                      <label className="form-label">Lower / Zero Deduction Certificate No.</label>
                      <input
                        type="text"
                        value={lowerDeductionCertificate}
                        onChange={(e) => setLowerDeductionCertificate(e.target.value)}
                        placeholder="Sec 197 Certificate No."
                        className="form-input"
                        maxLength={50}
                      />
                    </div>

                    <div>
                      <label className="form-label">Labour License Number</label>
                      <input
                        type="text"
                        value={labourLicenseNo}
                        onChange={(e) => setLabourLicenseNo(e.target.value)}
                        placeholder="e.g. LAB/GJ/2026/1234"
                        className="form-input"
                        maxLength={50}
                      />
                    </div>

                    <div>
                      <label className="form-label">PF & ESIC Registration No.</label>
                      <input
                        type="text"
                        value={pfEsicRegistration}
                        onChange={(e) => setPfEsicRegistration(e.target.value)}
                        placeholder="e.g. PF/12345/ESIC/6789"
                        className="form-input"
                        maxLength={50}
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: Contact & Address */}
          {currentStep === 3 && (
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
                  Communication Channels
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Primary Mobile Number</label>
                    <input
                      type="text"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="e.g. 9876543210"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>

                  <div>
                    <label className="form-label">Alternate Mobile / Phone</label>
                    <input
                      type="text"
                      value={alternateMobile}
                      onChange={(e) => setAlternateMobile(e.target.value)}
                      placeholder="e.g. 079-26543210"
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
                      placeholder="contractor@domain.com"
                      className="form-input"
                      maxLength={120}
                    />
                  </div>

                  <div>
                    <label className="form-label">Website</label>
                    <input
                      type="text"
                      value={website}
                      onChange={(e) => setWebsite(e.target.value)}
                      placeholder="https://contractor.example.com"
                      className="form-input"
                      maxLength={150}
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
                  Registered / Operating Address
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Address Line 1</label>
                    <input
                      type="text"
                      value={addressLine1}
                      onChange={(e) => setAddressLine1(e.target.value)}
                      placeholder="Premises, Plot, Street or Building"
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
                      placeholder="Locality, Landmark or Industrial Estate"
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
                      placeholder="City"
                      className="form-input"
                      maxLength={100}
                    />
                  </div>

                  <div>
                    <label className="form-label">District</label>
                    <input
                      type="text"
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      placeholder="District"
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
                        const normalized = normalizeIndianState(val);
                        if (normalized) setStateCode(normalized.code);
                      }}
                      placeholder="State"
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
                      placeholder="e.g. 24"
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
                      placeholder="e.g. 380001"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>

                  <div>
                    <label className="form-label">Country</label>
                    <input
                      type="text"
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      placeholder="India"
                      className="form-input"
                      maxLength={100}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: Accounting & Banking */}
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
                  Accounting & Sub-Ledger Integration
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Linked Accounting Ledger (Party Sub-Ledger)</label>
                    <SearchableSelect
                      options={ledgerOptions}
                      value={linkedLedgerId}
                      onChange={(val) => setLinkedLedgerId(val)}
                      placeholder={loadingLedgers ? 'Loading Ledgers...' : '-- Select or Link Existing Ledger --'}
                      disabled={loadingLedgers}
                    />
                    <div style={{ fontSize: '0.74rem', color: '#64748b', marginTop: 4 }}>
                      Associates this contractor with your general ledger (e.g. Sundry Creditors - Contractors).
                    </div>
                  </div>

                  <div>
                    <label className="form-label">Opening Balance (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={openingBalance}
                      onChange={(e) => setOpeningBalance(e.target.value)}
                      className="form-input"
                    />
                  </div>

                  <div>
                    <label className="form-label">Balance Type</label>
                    <select
                      value={openingBalanceType}
                      onChange={(e) => setOpeningBalanceType(e.target.value)}
                      className="form-select"
                    >
                      <option value="Cr">Cr (Credit - Payable to Contractor)</option>
                      <option value="Dr">Dr (Debit - Advance paid to Contractor)</option>
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Credit Limit (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      className="form-input"
                    />
                  </div>

                  <div>
                    <label className="form-label">Credit Period (Days)</label>
                    <input
                      type="number"
                      min="0"
                      value={creditPeriod}
                      onChange={(e) => setCreditPeriod(e.target.value)}
                      className="form-input"
                    />
                  </div>

                  <div>
                    <label className="form-label">Payment Terms</label>
                    <input
                      type="text"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="e.g. 15 Days after bill submission"
                      className="form-input"
                      maxLength={150}
                    />
                  </div>
                </div>
              </div>

              {/* Banking Details Card */}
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
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#1e293b' }}>
                    Banking & Direct Payout Details
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: '0.75rem', color: '#64748b' }}>
                    <ShieldCheck size={14} color="#059669" />
                    <span>Protected Sensitive Financial Data</span>
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Bank Name</label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. State Bank of India"
                      className="form-input"
                      maxLength={150}
                    />
                  </div>

                  <div>
                    <label className="form-label">Account Holder Name</label>
                    <input
                      type="text"
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      placeholder="e.g. Sharma Labour Contracts"
                      className="form-input"
                      maxLength={150}
                    />
                  </div>

                  <div>
                    <label className="form-label">Bank Account Number</label>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="Account Number"
                      className="form-input"
                      maxLength={50}
                    />
                  </div>

                  <div>
                    <label className="form-label">IFSC Code</label>
                    <input
                      type="text"
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      placeholder="e.g. SBIN0001234"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>

                  <div>
                    <label className="form-label">Branch Name</label>
                    <input
                      type="text"
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                      placeholder="Branch name"
                      className="form-input"
                      maxLength={150}
                    />
                  </div>

                  <div>
                    <label className="form-label">Internal Remarks</label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Contract terms, references, or internal notes"
                      className="form-input"
                      maxLength={500}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: Review & Create */}
          {currentStep === 5 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: 6,
                  padding: '0.85rem 1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  color: '#166534',
                  fontSize: '0.85rem',
                }}
              >
                <CheckCircle2 size={18} />
                <div>
                  Please review all contractor information before confirming. All entries are validated against
                  double-entry accounting and Section 194C TDS rules.
                </div>
              </div>

              {/* Review Sections */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1rem' }}>
                {/* 1. Basic Info Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                  }}
                >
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
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>
                      1. Basic Information
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(1)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Code:</span>
                      <span style={{ fontWeight: 600 }}>{contractorCode}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Contractor Name:</span>
                      <span style={{ fontWeight: 600 }}>{contractorName}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Legal Name:</span>
                      <span>{legalName || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Entity Type:</span>
                      <span>{contractorType}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Contact Person:</span>
                      <span>{contactPerson || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Status:</span>
                      <span style={{ color: status === 'Active' ? '#059669' : '#dc2626', fontWeight: 600 }}>
                        {status}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 2. Tax & TDS Compliance Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                  }}
                >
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
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>
                      2. GST & TDS Compliance
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(2)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>GST Type:</span>
                      <span>{gstRegistrationType}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>GSTIN:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{gstin || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>PAN:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{pan || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>TDS Applicable:</span>
                      <span style={{ fontWeight: 600, color: tdsApplicable ? '#059669' : '#64748b' }}>
                        {tdsApplicable ? `Yes (Sec ${tdsSection} @ ${tdsRate}%)` : 'No'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Classification:</span>
                      <span>{contractorClassification}</span>
                    </div>
                    {labourLicenseNo && (
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ color: '#64748b' }}>Labour License:</span>
                        <span>{labourLicenseNo}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Address & Contact Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                  }}
                >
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
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>
                      3. Address & Contact
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(3)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                      }}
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
                      <span>
                        {city || '-'}, {state || '-'} ({stateCode || '-'})
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Address:</span>
                      <span style={{ textAlign: 'right', maxWidth: '60%' }}>
                        {[addressLine1, addressLine2, pinCode].filter(Boolean).join(', ') || '-'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 4. Accounting & Banking Card */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                  }}
                >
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
                    <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>
                      4. Accounting & Bank
                    </div>
                    <button
                      type="button"
                      onClick={() => setCurrentStep(4)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 2,
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.82rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Linked Ledger:</span>
                      <span style={{ fontWeight: 600 }}>
                        {ledgerOptions.find((l) => l.value === linkedLedgerId)?.label ||
                          (linkedLedgerId ? 'Linked' : 'Not Linked')}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Opening Balance:</span>
                      <span style={{ fontWeight: 600 }}>
                        ₹{Number(openingBalance).toLocaleString('en-IN')} {openingBalanceType}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Credit Period:</span>
                      <span>{creditPeriod} Days</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Bank Name:</span>
                      <span>{bankName || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Account Number:</span>
                      <span style={{ fontFamily: 'monospace' }}>
                        {accountNumber ? `••••${accountNumber.slice(-4)}` : '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>IFSC Code:</span>
                      <span style={{ fontFamily: 'monospace' }}>{ifscCode || '-'}</span>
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
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.85rem',
                }}
              >
                <ChevronLeft size={16} /> Previous
              </button>
            )}

            {currentStep < STEPS.length ? (
              <button
                type="button"
                onClick={handleNext}
                className="btn btn-primary"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  fontSize: '0.85rem',
                }}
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
                  backgroundColor: '#10b981',
                  borderColor: '#10b981',
                }}
              >
                {submitting ? (
                  <>
                    <RefreshCw size={15} className="spin" /> Saving Contractor...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} /> {isEditing ? 'Save Changes' : 'Create Contractor'}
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
