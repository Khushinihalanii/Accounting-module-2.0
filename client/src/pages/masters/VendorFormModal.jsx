import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { vendorsApi } from '../../api/vendors.js';
import { listLedgers } from '../../api/ledgers.js';
import { branchesApi } from '../../api/branches.js';
import { useBranch } from '../../context/BranchContext.jsx';
import { GST_STATE_MAP, normalizeIndianState } from '../../utils/gstUtils.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  Truck,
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
  Calendar,
} from 'lucide-react';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;

const STEPS = [
  { id: 1, label: 'Basic Details', icon: Truck, subtitle: 'Profile & Category' },
  { id: 2, label: 'GST & Compliance', icon: FileText, subtitle: 'GST, PAN & TDS' },
  { id: 3, label: 'Contact & Address', icon: MapPin, subtitle: 'Location & Phone' },
  { id: 4, label: 'Accounting & Bank', icon: Landmark, subtitle: 'Ledger & Banking' },
  { id: 5, label: 'Review & Create', icon: CheckCircle2, subtitle: 'Summary & Confirm' },
];

export default function VendorFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialVendor = null,
  onSuccess,
}) {
  const isEditing = Boolean(initialVendor?._id);
  const { selectedBranch } = useBranch();

  // Stepper state
  const [currentStep, setCurrentStep] = useState(1);
  const [stepError, setStepError] = useState(null);

  // Step 1: Basic Details
  const [vendorCode, setVendorCode] = useState('');
  const [branchId, setBranchId] = useState('');
  const [partyRole, setPartyRole] = useState('Supplier');
  const [vendorName, setVendorName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [vendorType, setVendorType] = useState('Regular');
  const [contactPerson, setContactPerson] = useState('');
  const [status, setStatus] = useState('Active');
  const [branches, setBranches] = useState([]);

  // Step 2: GST & Tax Compliance
  const [gstRegistrationType, setGstRegistrationType] = useState('Unregistered');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [tdsApplicable, setTdsApplicable] = useState(false);
  const [tdsSection, setTdsSection] = useState('194C');
  const [tdsRate, setTdsRate] = useState('2');
  const [msmeType, setMsmeType] = useState('Not Applicable');
  const [msmeUdyamNumber, setMsmeUdyamNumber] = useState('');

  // Step 3: Contact & Address
  const [mobile, setMobile] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [address, setAddress] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [country, setCountry] = useState('India');

  // Step 4: Accounting & Commercial
  const [linkedLedgerId, setLinkedLedgerId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceType, setOpeningBalanceType] = useState('Cr');
  const [creditLimit, setCreditLimit] = useState('0');
  const [creditPeriod, setCreditPeriod] = useState('30');
  const [paymentTerms, setPaymentTerms] = useState('30 Days Net Credit');

  // Step 4: Bank Details & Remarks
  const [bankName, setBankName] = useState('');
  const [accountHolderName, setAccountHolderName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankBranch, setBankBranch] = useState('');
  const [remarks, setRemarks] = useState('');

  // Masters & UI State
  const [ledgers, setLedgers] = useState([]);
  const [loadingLedgers, setLoadingLedgers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);

  useSyncNotification(stepError, 'error', 'Vendor Validation');
  useSyncNotification(apiError, 'error', 'Vendor Error');

  // Load candidate ledgers & unit branches for linking
  useEffect(() => {
    if (!companyId || !isOpen) return;
    setLoadingLedgers(true);
    Promise.all([
      listLedgers(companyId, { limit: 500 }).catch(() => ({ ledgers: [] })),
      branchesApi.listByCompany(companyId).catch(() => ({ branches: [] })),
    ])
      .then(([ledRes, brRes]) => {
        setLedgers(ledRes.data?.ledgers || ledRes.ledgers || []);
        setBranches(brRes.branches || []);
      })
      .finally(() => setLoadingLedgers(false));
  }, [companyId, isOpen]);

  // Initialize or reset form data
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(1);
    setStepError(null);
    setApiError(null);

    if (initialVendor) {
      setVendorCode(initialVendor.vendorCode || '');
      setBranchId(initialVendor.branchId?._id || initialVendor.branchId || '');
      setPartyRole(initialVendor.partyRole || 'Supplier');
      setVendorName(initialVendor.vendorName || '');
      setLegalName(initialVendor.legalName || '');
      setVendorType(initialVendor.vendorType || 'Regular');
      setContactPerson(initialVendor.contactPerson || '');
      setStatus(initialVendor.status || 'Active');

      setGstRegistrationType(initialVendor.gstRegistrationType || 'Unregistered');
      setGstin(initialVendor.gstin || '');
      setPan(initialVendor.pan || '');
      setTdsApplicable(Boolean(initialVendor.tdsApplicable));
      setTdsSection(initialVendor.tdsSection || '194C');
      setTdsRate(initialVendor.tdsRate !== undefined ? String(initialVendor.tdsRate) : '2');
      setMsmeType(initialVendor.msmeType || 'Not Applicable');
      setMsmeUdyamNumber(initialVendor.msmeUdyamNumber || '');

      setMobile(initialVendor.mobile || '');
      setAlternateMobile(initialVendor.alternateMobile || '');
      setEmail(initialVendor.email || '');
      setWebsite(initialVendor.website || '');
      setAddress(initialVendor.address || '');
      setAddressLine2(initialVendor.addressLine2 || '');
      setCity(initialVendor.city || '');
      setState(initialVendor.state || '');
      setStateCode(initialVendor.stateCode || '');
      setPinCode(initialVendor.pinCode || '');
      setCountry(initialVendor.country || 'India');

      setLinkedLedgerId(initialVendor.linkedLedgerId?._id || initialVendor.linkedLedgerId || '');
      setOpeningBalance(String(initialVendor.openingBalance !== undefined ? initialVendor.openingBalance : 0));
      setOpeningBalanceType(initialVendor.openingBalanceType || 'Cr');
      setCreditLimit(String(initialVendor.creditLimit !== undefined ? initialVendor.creditLimit : 0));
      setCreditPeriod(String(initialVendor.creditPeriod !== undefined ? initialVendor.creditPeriod : 30));
      setPaymentTerms(initialVendor.paymentTerms || '30 Days Net Credit');

      setBankName(initialVendor.bankName || '');
      setAccountHolderName(initialVendor.accountHolderName || '');
      setAccountNumber(initialVendor.accountNumber || '');
      setIfscCode(initialVendor.ifscCode || '');
      setBankBranch(initialVendor.bankBranch || '');
      setRemarks(initialVendor.remarks || '');
    } else {
      // New Party/Vendor: reset defaults
      setBranchId(selectedBranch?._id || '');
      setPartyRole('Supplier');
      setVendorName('');
      setLegalName('');
      setVendorType('Regular');
      setContactPerson('');
      setStatus('Active');

      setGstRegistrationType('Unregistered');
      setGstin('');
      setPan('');
      setTdsApplicable(false);
      setTdsSection('194C');
      setTdsRate('2');
      setMsmeType('Not Applicable');
      setMsmeUdyamNumber('');

      setMobile('');
      setAlternateMobile('');
      setEmail('');
      setWebsite('');
      setAddress('');
      setAddressLine2('');
      setCity('');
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
      setBankBranch('');
      setRemarks('');
    }
  }, [isOpen, initialVendor, companyId, selectedBranch?._id]);

  // Auto-preview unit-wise party code on create or when unit changes
  useEffect(() => {
    if (!isOpen || isEditing || !companyId) return;
    let active = true;
    vendorsApi
      .getNextCode(companyId, branchId || null)
      .then((res) => {
        if (!active) return;
        const next = res.data?.nextCode || res.nextCode;
        if (next) setVendorCode(next);
      })
      .catch(() => {
        if (active) setVendorCode('PTY-001');
      });
    return () => {
      active = false;
    };
  }, [isOpen, isEditing, companyId, branchId]);

  // Dynamic GSTIN sync with PAN, State & State Code
  const handleGstinChange = (value) => {
    const upper = value.trim().toUpperCase();
    setGstin(upper);

    // Auto-extract PAN from characters 3 to 12
    if (upper.length >= 12) {
      const extractedPan = upper.substring(2, 12);
      if (PAN_REGEX.test(extractedPan) && !pan) {
        setPan(extractedPan);
      }
    }

    // Auto-extract State Code and Name from first 2 digits
    if (upper.length >= 2) {
      const prefix = upper.substring(0, 2);
      if (/^\d{2}$/.test(prefix)) {
        setStateCode(prefix);
        const match = GST_STATE_MAP.find((s) => s.code === prefix);
        if (match && !state) {
          setState(match.name);
        }
      }
    }
  };

  // State dropdown selection sync
  const handleStateChange = (selectedStateName) => {
    setState(selectedStateName);
    const norm = normalizeIndianState(selectedStateName);
    if (norm.code) {
      setStateCode(norm.code);
    }
  };

  // Options for linked ledger dropdown
  const ledgerOptions = useMemo(() => {
    return ledgers
      .map((l) => {
        const type = l.accountType || 'General Ledger';
        const groupName = l.group?.name || l.group?.nature || 'General';
        const isCreditor = type === 'Vendor' || groupName.toLowerCase().includes('creditor');
        return {
          label: `${l.name} (${type} • ${groupName})`,
          value: l._id,
          isPreferred: isCreditor,
        };
      })
      .sort((a, b) => {
        if (a.isPreferred && !b.isPreferred) return -1;
        if (!a.isPreferred && b.isPreferred) return 1;
        return a.label.localeCompare(b.label);
      });
  }, [ledgers]);

  // Is GSTIN required based on GST registration type
  const isGstRequired = ['Regular', 'Composition', 'Registered'].includes(gstRegistrationType);

  // Validate specific step before proceeding
  const validateStep = (stepNumber) => {
    if (stepNumber === 1) {
      if (!vendorName.trim()) {
        return 'Vendor Display Name is required.';
      }
      return null;
    }

    if (stepNumber === 2) {
      if (isGstRequired) {
        if (!gstin.trim()) {
          return `GSTIN is required for "${gstRegistrationType}" registered vendors.`;
        }
        if (!GSTIN_REGEX.test(gstin.trim())) {
          return 'Invalid GSTIN format. 15 alphanumeric characters expected (e.g. 27ABCDE1234F1Z5).';
        }
        if (pan.trim() && gstin.trim().substring(2, 12) !== pan.trim()) {
          return 'PAN does not match characters 3 to 12 of GSTIN.';
        }
      } else if (gstin.trim()) {
        // Optional GSTIN entered
        if (!GSTIN_REGEX.test(gstin.trim())) {
          return 'Invalid GSTIN format. Please enter a valid 15-character GSTIN or leave blank for unregistered suppliers.';
        }
      }

      if (pan.trim() && !PAN_REGEX.test(pan.trim())) {
        return 'Invalid PAN format. 10 alphanumeric characters expected (e.g. ABCDE1234F).';
      }

      if (tdsApplicable) {
        if (!tdsSection.trim()) {
          return 'TDS Section is required when TDS is applicable.';
        }
        const tr = parseFloat(tdsRate);
        if (isNaN(tr) || tr < 0) {
          return 'TDS Rate (%) must be a non-negative number.';
        }
      }
      return null;
    }

    if (stepNumber === 3) {
      if (email.trim() && !EMAIL_REGEX.test(email.trim())) {
        return 'Invalid email address format (e.g. accounts@vendor.com).';
      }
      if (mobile.trim() && !PHONE_REGEX.test(mobile.trim())) {
        return 'Invalid mobile number format (7 to 15 digits expected).';
      }
      return null;
    }

    if (stepNumber === 4) {
      const ob = parseFloat(openingBalance);
      if (isNaN(ob) || ob < 0) {
        return 'Opening balance must be a non-negative number.';
      }
      const cl = parseFloat(creditLimit);
      if (isNaN(cl) || cl < 0) {
        return 'Credit limit must be a non-negative number.';
      }
      const cp = parseInt(creditPeriod, 10);
      if (isNaN(cp) || cp < 0) {
        return 'Credit period (days) must be a non-negative integer.';
      }
      return null;
    }

    return null;
  };

  // Move to next step
  const handleNext = () => {
    const errorMsg = validateStep(currentStep);
    if (errorMsg) {
      setStepError(errorMsg);
      return;
    }
    setStepError(null);
    setCurrentStep((prev) => Math.min(5, prev + 1));
  };

  // Move to previous step
  const handleBack = () => {
    setStepError(null);
    setCurrentStep((prev) => Math.max(1, prev - 1));
  };

  // Direct step navigation via stepper header
  const handleStepClick = (targetStep) => {
    if (targetStep === currentStep) return;

    // If moving forward, validate all steps in between
    if (targetStep > currentStep) {
      for (let s = currentStep; s < targetStep; s++) {
        const err = validateStep(s);
        if (err) {
          setCurrentStep(s);
          setStepError(err);
          return;
        }
      }
    }

    setStepError(null);
    setCurrentStep(targetStep);
  };

  // Final Form Submission
  const handleSubmit = async (e) => {
    e.preventDefault();

    // Verify all 4 input steps before submitting
    for (let s = 1; s <= 4; s++) {
      const err = validateStep(s);
      if (err) {
        setCurrentStep(s);
        setStepError(err);
        return;
      }
    }

    setSubmitting(true);
    setApiError(null);
    setStepError(null);

    const payload = {
      vendorCode: vendorCode.trim().toUpperCase(),
      branchId: branchId || null,
      partyRole,
      vendorName: vendorName.trim(),
      legalName: legalName.trim(),
      vendorType,
      contactPerson: contactPerson.trim(),
      status,

      mobile: mobile.trim(),
      alternateMobile: alternateMobile.trim(),
      email: email.trim().toLowerCase(),
      website: website.trim(),

      address: address.trim(),
      addressLine2: addressLine2.trim(),
      city: city.trim(),
      state: state.trim(),
      stateCode: stateCode.trim(),
      pinCode: pinCode.trim(),
      country: country.trim() || 'India',

      gstRegistrationType,
      gstin: gstin.trim().toUpperCase(),
      pan: pan.trim().toUpperCase(),
      tdsApplicable,
      tdsSection: tdsApplicable ? tdsSection.trim() : '',
      tdsRate: tdsApplicable ? parseFloat(tdsRate) || 0 : 0,
      msmeType,
      msmeUdyamNumber: msmeUdyamNumber.trim(),

      linkedLedgerId: linkedLedgerId || null,
      openingBalance: parseFloat(openingBalance) || 0,
      openingBalanceType,
      creditLimit: parseFloat(creditLimit) || 0,
      creditPeriod: parseInt(creditPeriod, 10) || 0,
      paymentTerms: paymentTerms.trim(),

      bankName: bankName.trim(),
      accountHolderName: accountHolderName.trim(),
      accountNumber: accountNumber.trim(),
      ifscCode: ifscCode.trim().toUpperCase(),
      bankBranch: bankBranch.trim(),
      remarks: remarks.trim(),
    };

    try {
      if (isEditing) {
        await vendorsApi.update(companyId, initialVendor._id, payload);
      } else {
        await vendorsApi.create(companyId, payload);
      }
      if (onSuccess) onSuccess();
      onClose();
    } catch (err) {
      setApiError(err.message || 'Failed to save vendor. Please check all steps and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Vendor: ${initialVendor?.vendorName || vendorName || ''}` : 'Add New Vendor / Supplier Master'}
      maxWidth="940px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(90vh, 760px)',
      }}
    >
      <form
        onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          minHeight: 0,
          overflow: 'hidden',
        }}
      >
        {/* Stepper Header Bar */}
        <div
          style={{
            padding: '0.85rem 1.25rem',
            backgroundColor: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              position: 'relative',
              gap: '0.5rem',
            }}
          >
            {STEPS.map((step, idx) => {
              const isCompleted = currentStep > step.id;
              const isCurrent = currentStep === step.id;
              const IconComp = step.icon;

              return (
                <div
                  key={step.id}
                  onClick={() => handleStepClick(step.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    flex: 1,
                    cursor: 'pointer',
                    userSelect: 'none',
                    opacity: isCurrent ? 1 : isCompleted ? 0.9 : 0.6,
                    transition: 'all 0.15s ease',
                  }}
                  title={`Step ${step.id}: ${step.label}`}
                >
                  {/* Step Icon Badge */}
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      flexShrink: 0,
                      backgroundColor: isCompleted
                        ? '#10b981'
                        : isCurrent
                        ? '#2563eb'
                        : '#e2e8f0',
                      color: isCompleted || isCurrent ? '#ffffff' : '#64748b',
                      boxShadow: isCurrent ? '0 0 0 3px rgba(37, 99, 235, 0.2)' : 'none',
                    }}
                  >
                    {isCompleted ? <Check size={16} strokeWidth={2.5} /> : step.id}
                  </div>

                  {/* Step Label & Subtitle */}
                  <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column' }}>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: isCurrent ? 700 : 600,
                        color: isCurrent ? '#1e293b' : isCompleted ? '#059669' : '#64748b',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {step.label}
                    </div>
                    <div
                      style={{
                        fontSize: '0.68rem',
                        color: '#94a3b8',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {step.subtitle}
                    </div>
                  </div>

                  {/* Connector line between steps */}
                  {idx < STEPS.length - 1 && (
                    <div
                      style={{
                        height: 2,
                        backgroundColor: currentStep > step.id ? '#10b981' : '#e2e8f0',
                        width: '1.25rem',
                        flexShrink: 0,
                        margin: '0 0.25rem',
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div
          className="modal-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '1.25rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          {/* Error Banners */}
          {(stepError || apiError) && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                color: '#b91c1c',
                fontSize: '0.85rem',
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <div style={{ flex: 1, fontWeight: 600 }}>{stepError || apiError}</div>
              <button
                type="button"
                onClick={() => {
                  setStepError(null);
                  setApiError(null);
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#991b1b',
                  cursor: 'pointer',
                  fontSize: '0.8rem',
                  textDecoration: 'underline',
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          {/* ========================================================
              STEP 1: BASIC DETAILS
              ======================================================== */}
          {currentStep === 1 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingBottom: '0.5rem',
                  borderBottom: '1px solid #e2e8f0',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: '#1e293b',
                }}
              >
                <Truck size={18} color="#2563eb" />
                <span>Step 1: Vendor Identification & Business Classification</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                {/* Vendor Code (Read-only & Permanently Locked) */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                    <label className="form-label" style={{ marginBottom: 0, fontWeight: 600 }}>Vendor Code</label>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        color: '#475569',
                        backgroundColor: '#e2e8f0',
                        padding: '2px 6px',
                        borderRadius: 4,
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      <Lock size={10} color="#475569" />
                      Permanently Locked
                    </span>
                  </div>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={vendorCode || (isEditing ? '' : 'Auto-generated on save')}
                      readOnly
                      disabled
                      placeholder="e.g. VND-0001"
                      className="form-input"
                      style={{
                        textTransform: 'uppercase',
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        backgroundColor: '#f1f5f9',
                        borderColor: '#cbd5e1',
                        color: '#334155',
                        cursor: 'not-allowed',
                        paddingRight: '2rem',
                      }}
                    />
                    <Lock
                      size={15}
                      color="#94a3b8"
                      style={{
                        position: 'absolute',
                        right: '10px',
                        top: '50%',
                        transform: 'translateY(-50%)',
                        pointerEvents: 'none',
                      }}
                    />
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Info size={12} color="#64748b" style={{ flexShrink: 0 }} />
                    <span>
                      {isEditing
                        ? 'Party Code is immutable and permanently locked by ERP sequence.'
                        : 'Unit-wise auto-generated Party code (e.g. JAM-PTY-001 or PTY-001). Locked on creation.'}
                    </span>
                  </div>
                </div>

                {/* Unit / Branch */}
                <div>
                  <label className="form-label">Unit / Branch</label>
                  <select
                    value={branchId}
                    onChange={(e) => setBranchId(e.target.value)}
                    className="form-select"
                  >
                    <option value="">Organization-Wide / Central (PTY-XXX)</option>
                    {branches.map((b) => (
                      <option key={b._id} value={b._id}>
                        {b.name} ({b.code})
                      </option>
                    ))}
                  </select>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                    {isEditing
                      ? 'Existing code remains unchanged even if unit/role is edited.'
                      : 'Determines unit prefix (e.g. JAM-PTY-001).'}
                  </div>
                </div>

                {/* Party Role */}
                <div>
                  <label className="form-label required">Party Role</label>
                  <select
                    value={partyRole}
                    onChange={(e) => setPartyRole(e.target.value)}
                    className="form-select"
                  >
                    <option value="Supplier">Supplier / Vendor</option>
                    <option value="Customer">Customer / Buyer</option>
                    <option value="Both">Both (Customer & Supplier — Single Code)</option>
                  </select>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                    Use "Both" for a party acting as customer and supplier under one code.
                  </div>
                </div>

                {/* Vendor Display Name */}
                <div>
                  <label className="form-label required">Vendor Display Name</label>
                  <input
                    type="text"
                    value={vendorName}
                    onChange={(e) => setVendorName(e.target.value)}
                    placeholder="e.g. Acme Industrial Supplies Pvt Ltd"
                    className="form-input"
                    autoFocus
                    required
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                    Primary name displayed on purchase vouchers & reports
                  </div>
                </div>

                {/* Legal / Trade Name */}
                <div>
                  <label className="form-label">Legal / Trade Name</label>
                  <input
                    type="text"
                    value={legalName}
                    onChange={(e) => setLegalName(e.target.value)}
                    placeholder="As registered in PAN / GST Certificate"
                    className="form-input"
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                    Official legal registered entity name
                  </div>
                </div>

                {/* Vendor Type */}
                <div>
                  <label className="form-label required">Vendor Type</label>
                  <select
                    value={vendorType}
                    onChange={(e) => setVendorType(e.target.value)}
                    className="form-select"
                  >
                    <option value="Regular">Regular Supplier</option>
                    <option value="Composition">Composition Dealer</option>
                    <option value="Registered">Registered Business</option>
                    <option value="Unregistered">Unregistered Supplier</option>
                    <option value="Import/Overseas">Import / Overseas Vendor</option>
                    <option value="Service Provider">Service Provider</option>
                    <option value="Contractor">Contractor / Sub-contractor</option>
                    <option value="Government">Government / Public Entity</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                {/* Primary Contact Person */}
                <div>
                  <label className="form-label">Primary Contact Person</label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="e.g. Rajesh Sharma"
                    className="form-input"
                  />
                </div>

                {/* Account Status */}
                <div>
                  <label className="form-label required">Account Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className="form-select"
                  >
                    <option value="Active">Active (Available for transactions)</option>
                    <option value="Inactive">Inactive (Disabled for new transactions)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================
              STEP 2: GST & TAX COMPLIANCE
              ======================================================== */}
          {currentStep === 2 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingBottom: '0.5rem',
                  borderBottom: '1px solid #e2e8f0',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: '#1e293b',
                }}
              >
                <FileText size={18} color="#2563eb" />
                <span>Step 2: GST & Statutory Tax Compliance</span>
              </div>

              {/* Dynamic GST Notice Card */}
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: isGstRequired ? '#eff6ff' : '#f8fafc',
                  border: isGstRequired ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                  borderRadius: 8,
                  fontSize: '0.82rem',
                  color: isGstRequired ? '#1e40af' : '#475569',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <Info size={18} style={{ flexShrink: 0 }} />
                <div>
                  {isGstRequired ? (
                    <span>
                      <strong>GST Registered Supplier:</strong> GSTIN is mandatory. Entering GSTIN will auto-derive PAN and State code.
                    </span>
                  ) : (
                    <span>
                      <strong>Unregistered / Consumer Supplier:</strong> GSTIN is optional. You may leave GSTIN blank.
                    </span>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                {/* GST Registration Type */}
                <div>
                  <label className="form-label required">GST Registration Type</label>
                  <select
                    value={gstRegistrationType}
                    onChange={(e) => setGstRegistrationType(e.target.value)}
                    className="form-select"
                  >
                    <option value="Unregistered">Unregistered Supplier</option>
                    <option value="Regular">Regular Taxable Person</option>
                    <option value="Composition">Composition Scheme</option>
                    <option value="Consumer">Consumer / End User</option>
                    <option value="Import/Overseas">Import / Overseas Vendor</option>
                    <option value="SEZ">Special Economic Zone (SEZ)</option>
                  </select>
                </div>

                {/* GSTIN */}
                <div>
                  <label className={`form-label ${isGstRequired ? 'required' : ''}`}>
                    GSTIN {isGstRequired ? '' : '(Optional)'}
                  </label>
                  <input
                    type="text"
                    value={gstin}
                    onChange={(e) => handleGstinChange(e.target.value)}
                    placeholder="e.g. 27ABCDE1234F1Z5"
                    className="form-input"
                    maxLength={15}
                    style={{ textTransform: 'uppercase', fontFamily: 'monospace', fontWeight: 600 }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                    15-character Indian GST Identification Number
                  </div>
                </div>

                {/* Permanent Account Number (PAN) */}
                <div>
                  <label className="form-label">Permanent Account Number (PAN)</label>
                  <input
                    type="text"
                    value={pan}
                    onChange={(e) => setPan(e.target.value.toUpperCase())}
                    placeholder="e.g. ABCDE1234F"
                    className="form-input"
                    maxLength={10}
                    style={{ textTransform: 'uppercase', fontFamily: 'monospace', fontWeight: 600 }}
                  />
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                    Auto-extracted from GSTIN characters 3-12 or manually entered
                  </div>
                </div>

                {/* MSME Classification */}
                <div>
                  <label className="form-label">MSME Classification</label>
                  <select
                    value={msmeType}
                    onChange={(e) => setMsmeType(e.target.value)}
                    className="form-select"
                  >
                    <option value="Not Applicable">Not Applicable</option>
                    <option value="Micro">Micro Enterprise</option>
                    <option value="Small">Small Enterprise</option>
                    <option value="Medium">Medium Enterprise</option>
                  </select>
                </div>

                {/* MSME Udyam Registration (Only if applicable) */}
                {msmeType !== 'Not Applicable' && (
                  <div>
                    <label className="form-label">MSME Udyam Number</label>
                    <input
                      type="text"
                      value={msmeUdyamNumber}
                      onChange={(e) => setMsmeUdyamNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. UDYAM-MH-01-0012345"
                      className="form-input"
                      style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                    />
                  </div>
                )}
              </div>

              {/* TDS Configuration Section */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1rem',
                  marginTop: '0.5rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.875rem', color: '#1e293b' }}>
                    <ShieldCheck size={16} color="#059669" />
                    <span>TDS (Tax Deducted at Source) Configuration</span>
                  </div>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={tdsApplicable}
                      onChange={(e) => setTdsApplicable(e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: '#2563eb' }}
                    />
                    <span>TDS Applicable on this Vendor</span>
                  </label>
                </div>

                {tdsApplicable ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem', paddingTop: '0.5rem', borderTop: '1px dashed #cbd5e1' }}>
                    <div>
                      <label className="form-label required">TDS Section</label>
                      <select
                        value={tdsSection}
                        onChange={(e) => setTdsSection(e.target.value)}
                        className="form-select"
                      >
                        <option value="194C">194C - Payments to Contractors</option>
                        <option value="194J">194J - Fees for Professional / Technical Services</option>
                        <option value="194H">194H - Commission or Brokerage</option>
                        <option value="194I">194I - Rent on Land / Building / Machinery</option>
                        <option value="194Q">194Q - Purchase of Goods</option>
                        <option value="194A">194A - Interest other than on securities</option>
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
                        placeholder="e.g. 2.0"
                        className="form-input"
                      />
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                    Check the box above if this vendor is subject to statutory TDS deduction under Indian Income Tax Act.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================
              STEP 3: CONTACT & ADDRESS
              ======================================================== */}
          {currentStep === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingBottom: '0.5rem',
                  borderBottom: '1px solid #e2e8f0',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: '#1e293b',
                }}
              >
                <MapPin size={18} color="#2563eb" />
                <span>Step 3: Contact Details & Official Address</span>
              </div>

              {/* Contact Sub-grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="form-label">Primary Mobile</label>
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Alternate Mobile / Phone</label>
                  <input
                    type="tel"
                    value={alternateMobile}
                    onChange={(e) => setAlternateMobile(e.target.value)}
                    placeholder="e.g. 022-28765432"
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Email Address</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="e.g. billing@vendor.com"
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Website</label>
                  <input
                    type="text"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="e.g. https://www.vendor.com"
                    className="form-input"
                  />
                </div>
              </div>

              {/* Address Sub-grid */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginTop: '0.25rem' }}>
                <div>
                  <label className="form-label">Address Line 1</label>
                  <input
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Premises / Street / Floor"
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">Address Line 2</label>
                  <input
                    type="text"
                    value={addressLine2}
                    onChange={(e) => setAddressLine2(e.target.value)}
                    placeholder="Area / Landmark / Industrial Estate"
                    className="form-input"
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="form-label">City / Town</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g. Mumbai"
                    className="form-input"
                  />
                </div>

                <div>
                  <label className="form-label">State / UT</label>
                  <select
                    value={state}
                    onChange={(e) => handleStateChange(e.target.value)}
                    className="form-select"
                  >
                    <option value="">-- Select State --</option>
                    {GST_STATE_MAP.map((st) => (
                      <option key={st.code} value={st.name}>
                        {st.name} ({st.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="form-label">State Code</label>
                  <input
                    type="text"
                    value={stateCode}
                    onChange={(e) => setStateCode(e.target.value)}
                    placeholder="e.g. 27"
                    className="form-input"
                    maxLength={2}
                    style={{ fontFamily: 'monospace' }}
                  />
                </div>

                <div>
                  <label className="form-label">PIN / Postal Code</label>
                  <input
                    type="text"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    placeholder="e.g. 400001"
                    className="form-input"
                    maxLength={10}
                  />
                </div>

                <div>
                  <label className="form-label">Country</label>
                  <input
                    type="text"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    placeholder="e.g. India"
                    className="form-input"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ========================================================
              STEP 4: ACCOUNTING & BANK DETAILS
              ======================================================== */}
          {currentStep === 4 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  paddingBottom: '0.5rem',
                  borderBottom: '1px solid #e2e8f0',
                  fontWeight: 700,
                  fontSize: '0.9rem',
                  color: '#1e293b',
                }}
              >
                <Landmark size={18} color="#2563eb" />
                <span>Step 4: Accounting Profile, Credit Terms & Bank Details</span>
              </div>

              {/* Sub-section: Commercial Terms */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1rem',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#334155', marginBottom: '0.75rem' }}>
                  Commercial Terms & Ledger Association
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  {/* Linked Ledger */}
                  <div>
                    <label className="form-label">Linked Accounting Ledger</label>
                    <SearchableSelect
                      options={ledgerOptions}
                      value={linkedLedgerId}
                      onChange={(val) => setLinkedLedgerId(val)}
                      placeholder={loadingLedgers ? 'Loading ledgers...' : '-- Select or Link Ledger --'}
                      disabled={loadingLedgers}
                    />
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                      Links transactions to general ledger under Sundry Creditors
                    </div>
                  </div>

                  {/* Opening Balance & Type */}
                  <div>
                    <label className="form-label">Opening Balance</label>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={openingBalance}
                        onChange={(e) => setOpeningBalance(e.target.value)}
                        placeholder="0.00"
                        className="form-input"
                        style={{ flex: 1 }}
                      />
                      <select
                        value={openingBalanceType}
                        onChange={(e) => setOpeningBalanceType(e.target.value)}
                        className="form-select"
                        style={{ width: '85px', flexShrink: 0 }}
                      >
                        <option value="Cr">Cr (Payable)</option>
                        <option value="Dr">Dr (Advance)</option>
                      </select>
                    </div>
                  </div>

                  {/* Credit Limit */}
                  <div>
                    <label className="form-label">Credit Limit (₹)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      placeholder="e.g. 500000"
                      className="form-input"
                    />
                  </div>

                  {/* Credit Period */}
                  <div>
                    <label className="form-label">Credit Period (Days)</label>
                    <input
                      type="number"
                      step="1"
                      min="0"
                      value={creditPeriod}
                      onChange={(e) => setCreditPeriod(e.target.value)}
                      placeholder="e.g. 30"
                      className="form-input"
                    />
                  </div>

                  {/* Payment Terms */}
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Payment Terms</label>
                    <input
                      type="text"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="e.g. 30 Days Net Credit, 2% cash discount within 10 days"
                      className="form-input"
                    />
                  </div>
                </div>
              </div>

              {/* Sub-section: Bank Account Details */}
              <div
                style={{
                  backgroundColor: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '1rem',
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#334155', marginBottom: '0.75rem' }}>
                  Bank Disbursement Account Details
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Bank Name</label>
                    <input
                      type="text"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                      placeholder="e.g. HDFC Bank Ltd"
                      className="form-input"
                    />
                  </div>

                  <div>
                    <label className="form-label">Account Beneficiary Name</label>
                    <input
                      type="text"
                      value={accountHolderName}
                      onChange={(e) => setAccountHolderName(e.target.value)}
                      placeholder="As per bank passbook"
                      className="form-input"
                    />
                  </div>

                  <div>
                    <label className="form-label">Bank Account Number</label>
                    <input
                      type="text"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                      placeholder="e.g. 50200012345678"
                      className="form-input"
                      style={{ fontFamily: 'monospace' }}
                    />
                  </div>

                  <div>
                    <label className="form-label">IFSC Code</label>
                    <input
                      type="text"
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                      placeholder="e.g. HDFC0001234"
                      className="form-input"
                      maxLength={11}
                      style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                    />
                  </div>

                  <div>
                    <label className="form-label">Bank Branch</label>
                    <input
                      type="text"
                      value={bankBranch}
                      onChange={(e) => setBankBranch(e.target.value)}
                      placeholder="e.g. Andheri East, Mumbai"
                      className="form-input"
                    />
                  </div>
                </div>
              </div>

              {/* Remarks */}
              <div>
                <label className="form-label">Internal Remarks & Notes</label>
                <textarea
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Additional commercial notes, compliance remarks, vendor agreements..."
                  rows={2}
                  className="form-input"
                  style={{ resize: 'vertical' }}
                />
              </div>
            </div>
          )}

          {/* ========================================================
              STEP 5: REVIEW & CONFIRM
              ======================================================== */}
          {currentStep === 5 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingBottom: '0.5rem',
                  borderBottom: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: '0.9rem', color: '#1e293b' }}>
                  <CheckCircle2 size={18} color="#059669" />
                  <span>Step 5: Review Vendor Details & Confirm Submission</span>
                </div>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  Click &apos;Edit&apos; on any section to modify before saving
                </span>
              </div>

              {/* Confirmation Banner */}
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: '#f0fdf4',
                  border: '1px solid #bbf7d0',
                  borderRadius: 8,
                  fontSize: '0.82rem',
                  color: '#166534',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <ShieldCheck size={20} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Ready to register vendor:</strong> Please review all entered details below.
                  Upon saving, the vendor will be recorded with permanently locked code <strong>{vendorCode || 'VND-XXXX'}</strong>.
                </div>
              </div>

              {/* 4 Review Cards in 2x2 Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(380px, 1fr))', gap: '1rem' }}>
                {/* Card 1: Basic Profile */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>
                      <Truck size={16} color="#2563eb" />
                      <span>1. Basic Profile</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepClick(1)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Vendor Code:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a' }}>{vendorCode || 'Auto-generated'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Display Name:</span>
                      <span style={{ fontWeight: 600, color: '#0f172a' }}>{vendorName || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Legal / Trade Name:</span>
                      <span style={{ color: '#0f172a' }}>{legalName || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Vendor Type:</span>
                      <span style={{ fontWeight: 600, color: '#2563eb' }}>{vendorType}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Contact Person:</span>
                      <span style={{ color: '#0f172a' }}>{contactPerson || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ color: '#64748b' }}>Status:</span>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 9999,
                          backgroundColor: status === 'Active' ? '#dcfce7' : '#fee2e2',
                          color: status === 'Active' ? '#166534' : '#991b1b',
                        }}
                      >
                        {status}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card 2: GST & Tax Compliance */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>
                      <FileText size={16} color="#059669" />
                      <span>2. GST & Compliance</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepClick(2)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>GST Type:</span>
                      <span style={{ fontWeight: 600, color: '#0f172a' }}>{gstRegistrationType}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>GSTIN:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 700, color: gstin ? '#0f172a' : '#94a3b8' }}>
                        {gstin || 'None (Unregistered)'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>PAN:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600, color: pan ? '#0f172a' : '#94a3b8' }}>
                        {pan || '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>MSME Classification:</span>
                      <span style={{ color: '#0f172a' }}>
                        {msmeType} {msmeUdyamNumber ? `(${msmeUdyamNumber})` : ''}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>TDS Applicable:</span>
                      <span style={{ fontWeight: 600, color: tdsApplicable ? '#059669' : '#64748b' }}>
                        {tdsApplicable ? `Yes (Sec ${tdsSection} @ ${tdsRate}%)` : 'No'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card 3: Contact & Address */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>
                      <MapPin size={16} color="#d97706" />
                      <span>3. Contact & Address</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepClick(3)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Mobile:</span>
                      <span style={{ color: '#0f172a' }}>{mobile || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Email:</span>
                      <span style={{ color: '#0f172a' }}>{email || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Address:</span>
                      <span style={{ color: '#0f172a', textAlign: 'right', maxWidth: '65%' }}>
                        {[address, addressLine2].filter(Boolean).join(', ') || '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>City & State:</span>
                      <span style={{ color: '#0f172a' }}>
                        {[city, state].filter(Boolean).join(', ') || '-'} {stateCode ? `(${stateCode})` : ''}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>PIN & Country:</span>
                      <span style={{ color: '#0f172a' }}>
                        {pinCode || '-'}, {country || 'India'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Card 4: Accounting & Banking */}
                <div
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: 8,
                    padding: '1rem',
                    boxShadow: '0 1px 3px rgba(0,0,0,0.03)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', borderBottom: '1px solid #f1f5f9', paddingBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.85rem', color: '#1e293b' }}>
                      <Landmark size={16} color="#7c3aed" />
                      <span>4. Accounting & Bank</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleStepClick(4)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#2563eb',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Edit3 size={13} /> Edit
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: '0.8rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Linked Ledger:</span>
                      <span style={{ fontWeight: 600, color: linkedLedgerId ? '#0f172a' : '#94a3b8' }}>
                        {ledgers.find((l) => l._id === linkedLedgerId)?.name || (linkedLedgerId ? 'Linked' : 'Not Linked')}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Opening Balance:</span>
                      <span style={{ fontWeight: 700, color: '#0f172a' }}>
                        ₹{parseFloat(openingBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })} ({openingBalanceType})
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Credit Limit / Terms:</span>
                      <span style={{ color: '#0f172a' }}>
                        ₹{parseFloat(creditLimit || 0).toLocaleString('en-IN')} • {creditPeriod || 0} Days
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Bank & A/C:</span>
                      <span style={{ color: '#0f172a' }}>
                        {bankName ? `${bankName} (${accountNumber ? `••••${accountNumber.slice(-4)}` : 'A/C'})` : '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>IFSC / Branch:</span>
                      <span style={{ fontFamily: 'monospace', color: '#0f172a' }}>
                        {[ifscCode, bankBranch].filter(Boolean).join(' • ') || '-'}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Stepper Navigation Footer */}
        <div
          className="modal-footer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0.85rem 1.25rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            flexShrink: 0,
          }}
        >
          {/* Left: Cancel button & Step counter */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
              style={{ padding: '0.5rem 1rem' }}
            >
              Cancel
            </button>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Step <strong>{currentStep}</strong> of <strong>5</strong>
            </span>
          </div>

          {/* Right: Previous, Next & Submit */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            {currentStep > 1 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleBack}
                disabled={submitting}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0.5rem 1rem',
                }}
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>
            )}

            {currentStep < 5 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNext}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0.5rem 1.25rem',
                  fontWeight: 600,
                }}
              >
                <span>Next: {STEPS[currentStep].label}</span>
                <ChevronRight size={16} />
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '0.5rem 1.5rem',
                  fontWeight: 700,
                  backgroundColor: '#059669',
                  borderColor: '#059669',
                }}
              >
                {submitting ? (
                  <>
                    <RefreshCw size={16} className="animate-spin" />
                    <span>Saving Vendor...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    <span>{isEditing ? 'Save Vendor Changes' : 'Create Vendor'}</span>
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
