import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { createLedger, updateLedger } from '../../api/ledgers.js';
import { accountingGroupsApi } from '../../api/accountingGroups.js';
import { INDIAN_STATES, getCitiesForState } from '../../data/indiaLocations.js';
import {
  Shield,
  MapPin,
  FileText,
  CreditCard,
  Sliders,
  AlertCircle,
  Check,
  ArrowRight,
  ArrowLeft,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { text: '#1d4ed8', bg: '#eff6ff' },
  Liabilities: { text: '#4338ca', bg: '#eef2ff' },
  Income: { text: '#047857', bg: '#ecfdf5' },
  Expenses: { text: '#b45309', bg: '#fffbeb' },
};

const STEPS = [
  {
    id: 'basic',
    stepNumber: 1,
    title: 'Basic Details',
    shortTitle: 'Basic Details',
    description: 'Core ledger identity, accounting group & opening balance',
    icon: FileText,
  },
  {
    id: 'mailing',
    stepNumber: 2,
    title: 'Mailing & Contact',
    shortTitle: 'Mailing & Contact',
    description: 'Mailing name, address, state & city location',
    icon: MapPin,
  },
  {
    id: 'statutory',
    stepNumber: 3,
    title: 'Statutory / GST',
    shortTitle: 'Statutory / GST',
    description: 'Tax registration type, PAN & GST identification',
    icon: Shield,
  },
  {
    id: 'banking_controls',
    stepNumber: 4,
    title: 'Banking & Controls',
    shortTitle: 'Banking & Controls',
    description: 'Bank particulars, bill-by-bill tracking & accounting controls',
    icon: CreditCard,
  },
];

export default function LedgerFormModal({
  isOpen,
  onClose,
  companyId,
  ledger = null,
  onSaved,
  initialGroupId = null,
}) {
  const isEditing = Boolean(ledger);

  // Stepper state
  const [currentStep, setCurrentStep] = useState(0);

  // Step 1: Basic Details
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [code, setCode] = useState('');
  const [groupId, setGroupId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceType, setOpeningBalanceType] = useState('Dr');

  // Step 2: Mailing Details
  const [mailingName, setMailingName] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');

  // Step 3: Tax Details
  const [panNumber, setPanNumber] = useState('');
  const [gstin, setGstin] = useState('');
  const [gstRegistrationType, setGstRegistrationType] = useState('Unregistered');

  // Step 4: Banking & Controls
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');

  const [maintainBalancesBillByBill, setMaintainBalancesBillByBill] = useState(false);
  const [defaultCreditPeriod, setDefaultCreditPeriod] = useState('0');
  const [costCentresApplicable, setCostCentresApplicable] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [description, setDescription] = useState('');

  // Data sources & UI states
  const [groups, setGroups] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Available cities dependent on selected state
  const availableCities = state ? getCitiesForState(state) : [];

  // Fetch groups on mount or company change
  useEffect(() => {
    if (!isOpen || !companyId) return;

    setLoadingGroups(true);
    accountingGroupsApi
      .list(companyId)
      .then((res) => {
        setGroups(res.groups || []);
      })
      .catch((err) => {
        setError('Failed to load accounting groups: ' + err.message);
      })
      .finally(() => setLoadingGroups(false));
  }, [isOpen, companyId]);

  // Pre-fill fields when opening in create or alter mode
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(0);
    setError(null);

    if (ledger) {
      setName(ledger.name || '');
      setAlias(ledger.alias || '');
      setCode(ledger.code || '');
      setGroupId(ledger.group?._id || ledger.group || '');
      setOpeningBalance(String(ledger.openingBalance || '0'));
      setOpeningBalanceType(ledger.openingBalanceType || 'Dr');
      setDescription(ledger.description || '');
      setIsActive(ledger.isActive !== false);

      // Mailing
      setMailingName(ledger.mailingDetails?.name || ledger.name || '');
      setAddress(ledger.mailingDetails?.address || '');
      setCountry(ledger.mailingDetails?.country || 'India');
      setState(ledger.mailingDetails?.state || '');
      setCity(ledger.mailingDetails?.city || '');
      setPincode(ledger.mailingDetails?.pincode || '');

      // Tax
      setPanNumber(ledger.taxDetails?.panNumber || '');
      setGstin(ledger.taxDetails?.gstin || '');
      setGstRegistrationType(ledger.taxDetails?.gstRegistrationType || 'Unregistered');

      // Banking
      setAccountNumber(ledger.bankingDetails?.accountNumber || '');
      setIfscCode(ledger.bankingDetails?.ifscCode || '');
      setBankName(ledger.bankingDetails?.bankName || '');
      setBranchName(ledger.bankingDetails?.branchName || '');

      // Controls
      setMaintainBalancesBillByBill(Boolean(ledger.maintainBalancesBillByBill));
      setDefaultCreditPeriod(String(ledger.defaultCreditPeriod || '0'));
      setCostCentresApplicable(Boolean(ledger.costCentresApplicable));
    } else {
      // Create defaults
      setName('');
      setAlias('');
      setCode('');
      setGroupId(initialGroupId || '');
      setOpeningBalance('0');
      setOpeningBalanceType('Dr');
      setDescription('');
      setIsActive(true);

      setMailingName('');
      setAddress('');
      setCountry('India');
      setState('');
      setCity('');
      setPincode('');

      setPanNumber('');
      setGstin('');
      setGstRegistrationType('Unregistered');

      setAccountNumber('');
      setIfscCode('');
      setBankName('');
      setBranchName('');

      setMaintainBalancesBillByBill(false);
      setDefaultCreditPeriod('0');
      setCostCentresApplicable(false);
    }
  }, [isOpen, ledger, initialGroupId]);

  // When group selection changes, auto-suggest Dr/Cr type
  const handleGroupChange = (newGroupId) => {
    setGroupId(newGroupId);
    if (!isEditing) {
      const selectedGroup = groups.find((g) => g._id === newGroupId);
      if (selectedGroup) {
        if (selectedGroup.nature === 'Assets' || selectedGroup.nature === 'Expenses') {
          setOpeningBalanceType('Dr');
        } else {
          setOpeningBalanceType('Cr');
        }

        // Default Bill-by-bill for Sundry Debtors and Creditors
        if (
          selectedGroup.name === 'Sundry Debtors' ||
          selectedGroup.name === 'Sundry Creditors' ||
          selectedGroup.isSubLedger
        ) {
          setMaintainBalancesBillByBill(true);
        }
      }
    }
  };

  const handleStateChange = (selectedState) => {
    setState(selectedState);
    setCity(''); // Reset dependent city when state changes
  };

  // Validate specific step
  const validateStep = (stepIndex) => {
    setError(null);

    // Step 0: Basic Details
    if (stepIndex === 0) {
      if (!name.trim()) {
        setError('Ledger name is required.');
        return false;
      }

      if (!groupId) {
        setError('Please select an Accounting Group.');
        return false;
      }

      const numBalance = parseFloat(openingBalance);
      if (isNaN(numBalance) || numBalance < 0) {
        setError('Opening balance must be zero or a positive amount.');
        return false;
      }

      return true;
    }

    // Step 1: Mailing & Contact
    if (stepIndex === 1) {
      return true;
    }

    // Step 2: Statutory / GST
    if (stepIndex === 2) {
      return true;
    }

    // Step 3: Banking & Controls
    if (stepIndex === 3) {
      // Complete form validation
      if (!name.trim()) {
        setError('Ledger name is required.');
        setCurrentStep(0);
        return false;
      }
      if (!groupId) {
        setError('Please select an Accounting Group.');
        setCurrentStep(0);
        return false;
      }
      const numBalance = parseFloat(openingBalance);
      if (isNaN(numBalance) || numBalance < 0) {
        setError('Opening balance must be zero or a positive amount.');
        setCurrentStep(0);
        return false;
      }
      return true;
    }

    return true;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setError(null);
      setCurrentStep((prev) => Math.min(prev + 1, STEPS.length - 1));
    }
  };

  const handlePrev = () => {
    setError(null);
    setCurrentStep((prev) => Math.max(prev - 1, 0));
  };

  const handleStepClick = (targetIndex) => {
    if (targetIndex === currentStep) return;

    if (targetIndex < currentStep) {
      setError(null);
      setCurrentStep(targetIndex);
      return;
    }

    // Moving forward: validate current step and any intermediate steps
    for (let i = currentStep; i < targetIndex; i++) {
      if (!validateStep(i)) {
        return;
      }
    }
    setError(null);
    setCurrentStep(targetIndex);
  };

  const handleSubmit = async (e) => {
    if (e) e.preventDefault();
    setError(null);

    // Full validation before submission
    if (!validateStep(3)) {
      return;
    }

    const numBalance = parseFloat(openingBalance) || 0;

    const payload = {
      name: name.trim(),
      alias: alias.trim(),
      code: code.trim(),
      group: groupId,
      openingBalance: numBalance,
      openingBalanceType,
      description: description.trim(),
      isActive,
      mailingDetails: {
        name: mailingName.trim() || name.trim(),
        address: address.trim(),
        country: country.trim() || 'India',
        state: state.trim(),
        city: city.trim(),
        pincode: pincode.trim(),
      },
      taxDetails: {
        panNumber: panNumber.trim().toUpperCase(),
        gstin: gstin.trim().toUpperCase(),
        gstRegistrationType,
      },
      bankingDetails: {
        accountNumber: accountNumber.trim(),
        ifscCode: ifscCode.trim().toUpperCase(),
        bankName: bankName.trim(),
        branchName: branchName.trim(),
      },
      maintainBalancesBillByBill,
      defaultCreditPeriod: Math.max(0, parseInt(defaultCreditPeriod, 10) || 0),
      costCentresApplicable,
    };

    setSubmitting(true);
    try {
      let savedLedger;
      if (isEditing) {
        const res = await updateLedger(companyId, ledger._id, payload);
        savedLedger = res.data?.ledger || res.ledger;
      } else {
        const res = await createLedger(companyId, payload);
        savedLedger = res.data?.ledger || res.ledger;
      }

      if (onSaved) onSaved(savedLedger);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (currentStep < STEPS.length - 1) {
      handleNext();
    } else {
      handleSubmit(e);
    }
  };

  if (!isOpen) return null;

  // Format group options for SearchableSelect
  const groupOptions = groups.map((g) => ({
    label: `${g.name} (${g.nature}${g.parent ? ` — under ${g.parent.name}` : ''})`,
    value: g._id,
  }));

  const selectedGroupDoc = groups.find((g) => g._id === groupId);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Alter Ledger — ${ledger.name}` : 'Create Ledger'}
      maxWidth="780px"
    >
      <form onSubmit={handleFormSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Stepper Header (Pinned at top of modal content) */}
        <div
          style={{
            padding: '1rem 1.5rem 0.85rem',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#ffffff',
            flexShrink: 0,
          }}
        >
          {/* Stepper Steps Row */}
          <div style={{ display: 'flex', alignItems: 'center', width: '100%', position: 'relative' }}>
            {STEPS.map((s, idx) => {
              const isCompleted = idx < currentStep;
              const isActiveStep = idx === currentStep;
              const isUpcoming = idx > currentStep;

              return (
                <React.Fragment key={s.id}>
                  <div
                    onClick={() => handleStepClick(idx)}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      cursor: isCompleted ? 'pointer' : 'default',
                      userSelect: 'none',
                      zIndex: 2,
                    }}
                    title={isCompleted ? `Go back to ${s.title}` : s.title}
                  >
                    <div
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: '0.82rem',
                        fontWeight: 700,
                        transition: 'all 0.2s ease',
                        backgroundColor: isCompleted ? '#10b981' : isActiveStep ? '#2563eb' : '#f8fafc',
                        color: isCompleted || isActiveStep ? '#ffffff' : '#64748b',
                        border: isUpcoming ? '1.5px solid #cbd5e1' : 'none',
                        boxShadow: isActiveStep ? '0 0 0 3px rgba(37, 99, 235, 0.2)' : 'none',
                      }}
                    >
                      {isCompleted ? <Check size={16} strokeWidth={2.5} /> : idx + 1}
                    </div>
                    <span
                      style={{
                        fontSize: '0.72rem',
                        marginTop: 6,
                        fontWeight: isActiveStep ? 700 : isCompleted ? 600 : 500,
                        color: isActiveStep ? '#1d4ed8' : isCompleted ? '#059669' : '#64748b',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {s.shortTitle}
                    </span>
                  </div>

                  {idx < STEPS.length - 1 && (
                    <div
                      style={{
                        flex: 1,
                        height: 2,
                        margin: '0 8px',
                        marginBottom: 20,
                        backgroundColor: idx < currentStep ? '#10b981' : '#e2e8f0',
                        transition: 'background-color 0.3s ease',
                      }}
                    />
                  )}
                </React.Fragment>
              );
            })}
          </div>

          {/* Active Step Title & Description */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '0.85rem',
              paddingTop: '0.75rem',
              borderTop: '1px solid #f1f5f9',
            }}
          >
            <div>
              <h4 style={{ margin: 0, fontSize: '0.925rem', fontWeight: 700, color: '#1e293b' }}>
                Step {currentStep + 1}: {STEPS[currentStep].title}
              </h4>
              <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                {STEPS[currentStep].description}
              </p>
            </div>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                color: '#2563eb',
                backgroundColor: '#eff6ff',
                padding: '2px 8px',
                borderRadius: 12,
                border: '1px solid #dbeafe',
                whiteSpace: 'nowrap',
              }}
            >
              Step {currentStep + 1} of {STEPS.length}
            </span>
          </div>
        </div>

        {/* Modal Body with Step Content */}
        <div className="modal-body" style={{ padding: '1.25rem 1.5rem', overflowY: 'auto', flex: 1, minHeight: 0 }}>
          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.85rem',
                marginBottom: '1rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* STEP 1: BASIC DETAILS */}
          {currentStep === 0 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              {/* Ledger Name - Spans full width */}
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Ledger Name <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., Raw Material Purchases, SBI Current A/c"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!mailingName || mailingName === name) {
                      setMailingName(e.target.value);
                    }
                  }}
                  disabled={isEditing && ledger?.isSystem}
                  required
                  autoFocus
                />
                {isEditing && ledger?.isSystem && (
                  <div style={{ fontSize: '0.75rem', color: '#1d4ed8', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Shield size={12} /> Tally Predefined Ledger (Name cannot be altered)
                  </div>
                )}
              </div>

              {/* Alias */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Alias</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Short name or abbreviation"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                />
              </div>

              {/* Code */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Ledger Code</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Optional internal code"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>

              {/* Accounting Group (Under) - Spans full width */}
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Under (Accounting Group) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <SearchableSelect
                  options={groupOptions}
                  value={groupId}
                  onChange={handleGroupChange}
                  placeholder={loadingGroups ? 'Loading groups...' : 'Select or search accounting group...'}
                  searchPlaceholder="Search group by name, nature..."
                  disabled={loadingGroups}
                />
                {selectedGroupDoc && (
                  <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', flexWrap: 'wrap' }}>
                    <span style={{ color: '#64748b' }}>Nature:</span>
                    <span
                      style={{
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: 4,
                        backgroundColor: NATURE_COLORS[selectedGroupDoc.nature]?.bg,
                        color: NATURE_COLORS[selectedGroupDoc.nature]?.text,
                      }}
                    >
                      {selectedGroupDoc.nature}
                    </span>
                    {selectedGroupDoc.affectsGrossProfit && (
                      <span style={{ color: '#b91c1c', fontWeight: 600 }}>• Affects Gross Profit</span>
                    )}
                    {selectedGroupDoc.isSubLedger && (
                      <span style={{ color: '#047857', fontWeight: 600 }}>• Sub-Ledger Behavior</span>
                    )}
                  </div>
                )}
              </div>

              {/* Opening Balance with Dr/Cr toggle */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Opening Balance Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="form-input"
                  placeholder="0.00"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                />
              </div>

              {/* Dr/Cr Selector */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Balance Nature (Dr / Cr)
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', height: '40px' }}>
                  <button
                    type="button"
                    onClick={() => setOpeningBalanceType('Dr')}
                    style={{
                      flex: 1,
                      height: '40px',
                      borderRadius: 6,
                      border: openingBalanceType === 'Dr' ? '2px solid #2563eb' : '1px solid #cbd5e1',
                      backgroundColor: openingBalanceType === 'Dr' ? '#eff6ff' : '#ffffff',
                      color: openingBalanceType === 'Dr' ? '#1d4ed8' : '#64748b',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.875rem',
                    }}
                  >
                    Dr (Debit)
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpeningBalanceType('Cr')}
                    style={{
                      flex: 1,
                      height: '40px',
                      borderRadius: 6,
                      border: openingBalanceType === 'Cr' ? '2px solid #059669' : '1px solid #cbd5e1',
                      backgroundColor: openingBalanceType === 'Cr' ? '#ecfdf5' : '#ffffff',
                      color: openingBalanceType === 'Cr' ? '#047857' : '#64748b',
                      fontWeight: 700,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.875rem',
                    }}
                  >
                    Cr (Credit)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: MAILING & CONTACT */}
          {currentStep === 1 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Mailing Name</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="Official name for invoices and letters"
                  value={mailingName}
                  onChange={(e) => setMailingName(e.target.value)}
                />
                <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                  Defaults to ledger name if left blank
                </span>
              </div>

              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Address</label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  placeholder="Premises / Building, Street, Area"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  style={{ minHeight: '80px' }}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Country</label>
                <input
                  type="text"
                  className="form-input"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>State / Region</label>
                <SearchableSelect
                  options={INDIAN_STATES}
                  value={state}
                  onChange={handleStateChange}
                  placeholder="Select State / UT..."
                  searchPlaceholder="Search 28 states & 8 UTs..."
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>City</label>
                <SearchableSelect
                  options={availableCities}
                  value={city}
                  onChange={setCity}
                  placeholder={state ? 'Select City...' : 'Select state first'}
                  disabledPlaceholder="Select state first"
                  disabled={!state}
                  searchPlaceholder="Search city..."
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>PIN / Postal Code</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="6 digit pincode"
                  value={pincode}
                  onChange={(e) => setPincode(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* STEP 3: STATUTORY / GST */}
          {currentStep === 2 && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>PAN / IT No.</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., ABCDE1234F"
                  maxLength={10}
                  value={panNumber}
                  onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                />
                <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                  10-character alphanumeric Permanent Account Number
                </span>
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>GST Registration Type</label>
                <select
                  className="form-select"
                  value={gstRegistrationType}
                  onChange={(e) => setGstRegistrationType(e.target.value)}
                  style={{ height: '40px' }}
                >
                  <option value="Regular">Regular</option>
                  <option value="Composition">Composition</option>
                  <option value="Consumer">Consumer</option>
                  <option value="Unregistered">Unregistered</option>
                  <option value="Unknown">Unknown</option>
                </select>
              </div>

              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>GSTIN / UIN</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="15-digit Goods & Services Tax Identification Number"
                  maxLength={15}
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                />
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>
                  Format: 2 state code digits + 10 PAN chars + 1 entity code + 'Z' + 1 checksum
                </div>
              </div>
            </div>
          )}

          {/* STEP 4: BANKING & ACCOUNTING CONTROLS */}
          {currentStep === 3 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Banking Details Card */}
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#f8fafc',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: '1rem', color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
                  <CreditCard size={18} />
                  <span>Banking Particulars</span>
                </div>

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                    columnGap: '1rem',
                    rowGap: '1rem',
                  }}
                >
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Bank Name</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., State Bank of India, HDFC"
                      value={bankName}
                      onChange={(e) => setBankName(e.target.value)}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Bank A/c Number</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Account number"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value)}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>IFSC Code</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., SBIN0001234"
                      maxLength={11}
                      value={ifscCode}
                      onChange={(e) => setIfscCode(e.target.value.toUpperCase())}
                    />
                  </div>

                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>Branch Name</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="e.g., Main Branch, Fort"
                      value={branchName}
                      onChange={(e) => setBranchName(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Accounting Controls Card */}
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: '#ffffff',
                  borderRadius: 8,
                  border: '1px solid #e2e8f0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1rem',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#1e3a8a', fontWeight: 600, fontSize: '0.9rem' }}>
                  <Sliders size={18} />
                  <span>Accounting Controls & Settings</span>
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={maintainBalancesBillByBill}
                      onChange={(e) => setMaintainBalancesBillByBill(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Maintain Balances Bill-by-Bill</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Tracks invoice-by-invoice receivables / payables, aging, and bill settlement references (Tally Bill-wise accounting).
                  </div>
                </div>

                {maintainBalancesBillByBill && (
                  <div className="form-group" style={{ maxWidth: 320, marginBottom: 0 }}>
                    <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                      Default Credit Period (Days)
                    </label>
                    <input
                      type="number"
                      min="0"
                      className="form-input"
                      placeholder="e.g., 30"
                      value={defaultCreditPeriod}
                      onChange={(e) => setDefaultCreditPeriod(e.target.value)}
                    />
                  </div>
                )}

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={costCentresApplicable}
                      onChange={(e) => setCostCentresApplicable(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Cost Centres are Applicable</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Enables allocating voucher amounts to cost centres / revenue departments.
                  </div>
                </div>

                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Active Ledger</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 4 }}>
                    Inactive ledgers are excluded from voucher entry dropdowns while preserving historical balances.
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                    Notes / Description
                  </label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder="Optional internal remarks or accounting notes"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    style={{ minHeight: '72px' }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer (Pinned with navigation buttons) */}
        <div
          className="modal-footer"
          style={{
            padding: '0.85rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            flexShrink: 0,
          }}
        >
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {currentStep > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handlePrev}
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <ArrowLeft size={15} /> Previous
              </button>
            )}
            {currentStep < STEPS.length - 1 ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleNext}
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                Next <ArrowRight size={15} />
              </button>
            ) : (
              <button
                type="submit"
                className="btn btn-primary"
                disabled={submitting}
                style={{ display: 'flex', alignItems: 'center', gap: 6 }}
              >
                {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Ledger'}
              </button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
