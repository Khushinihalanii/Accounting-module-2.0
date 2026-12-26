import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { transportersApi } from '../../api/transporters.js';
import { listLedgers } from '../../api/ledgers.js';
import { listBranches } from '../../api/branches.js';
import { costCentresApi } from '../../api/costCentres.js';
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
  Navigation,
  Layers,
} from 'lucide-react';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_REGEX = /^[0-9+\-\s()]{7,20}$/;
const TRANSIN_REGEX = /^[0-9A-Z]{15}$/;

const STEPS = [
  { id: 1, label: 'Basic Info', icon: Truck, subtitle: 'Identity & Mode' },
  { id: 2, label: 'Contact & Location', icon: MapPin, subtitle: 'Address & Phone' },
  { id: 3, label: 'Tax & Transit', icon: FileText, subtitle: 'GSTIN & TRANSIN' },
  { id: 4, label: 'Accounting Config', icon: Landmark, subtitle: 'Ledgers & Cost' },
  { id: 5, label: 'Review & Confirm', icon: CheckCircle2, subtitle: 'Summary & Save' },
];

export default function TransporterFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialTransporter = null,
  onSuccess,
}) {
  const isEditing = Boolean(initialTransporter?._id);

  // Stepper State
  const [currentStep, setCurrentStep] = useState(1);
  const [stepError, setStepError] = useState(null);

  // Step 1: Basic Information
  const [transporterCode, setTransporterCode] = useState('');
  const [transporterName, setTransporterName] = useState('');
  const [transporterType, setTransporterType] = useState('Company');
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

  // Step 3: Tax & Transport Information
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [transporterId, setTransporterId] = useState('');
  const [transportMode, setTransportMode] = useState('Road');
  const [defaultVehicleNumber, setDefaultVehicleNumber] = useState('');

  // Step 4: Accounting Configuration
  const [freightExpenseLedgerId, setFreightExpenseLedgerId] = useState('');
  const [freightPayableLedgerId, setFreightPayableLedgerId] = useState('');
  const [branchId, setBranchId] = useState('');
  const [costCentreId, setCostCentreId] = useState('');
  const [paymentTerms, setPaymentTerms] = useState('15 Days Net Credit');
  const [remarks, setRemarks] = useState('');

  // Supporting Masters
  const [ledgers, setLedgers] = useState([]);
  const [branches, setBranches] = useState([]);
  const [costCentres, setCostCentres] = useState([]);
  const [loadingMasters, setLoadingMasters] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState(null);

  useSyncNotification(stepError, 'error', 'Transporter Validation');
  useSyncNotification(apiError, 'error', 'Transporter Error');

  // Load masters for dropdowns
  useEffect(() => {
    if (!companyId || !isOpen) return;
    setLoadingMasters(true);

    Promise.all([
      listLedgers(companyId, { limit: 500, isActive: true }).catch(() => ({ data: [] })),
      listBranches(companyId).catch(() => ({ data: [] })),
      costCentresApi.list(companyId, { limit: 200 }).catch(() => ({ data: [] })),
    ])
      .then(([ledgersRes, branchesRes, costCentresRes]) => {
        setLedgers(ledgersRes.data?.ledgers || ledgersRes.ledgers || ledgersRes.data || []);
        setBranches(branchesRes.data?.branches || branchesRes.branches || branchesRes.data || []);
        setCostCentres(costCentresRes.data?.costCentres || costCentresRes.costCentres || costCentresRes.data || []);
      })
      .finally(() => setLoadingMasters(false));
  }, [companyId, isOpen]);

  // Initialize or reset form data
  useEffect(() => {
    if (!isOpen) return;

    setCurrentStep(1);
    setStepError(null);
    setApiError(null);

    if (initialTransporter) {
      setTransporterCode(initialTransporter.transporterCode || '');
      setTransporterName(initialTransporter.transporterName || '');
      setTransporterType(initialTransporter.transporterType || 'Company');
      setContactPerson(initialTransporter.contactPerson || '');
      setStatus(initialTransporter.status || 'Active');

      setMobile(initialTransporter.mobile || '');
      setAlternateMobile(initialTransporter.alternateMobile || '');
      setEmail(initialTransporter.email || '');
      setAddress(initialTransporter.address || initialTransporter.addressLine1 || '');
      setAddressLine2(initialTransporter.addressLine2 || '');
      setCity(initialTransporter.city || '');
      setState(initialTransporter.state || '');
      setStateCode(initialTransporter.stateCode || '');
      setPinCode(initialTransporter.pinCode || '');
      setCountry(initialTransporter.country || 'India');

      setGstin(initialTransporter.gstin || '');
      setPan(initialTransporter.pan || '');
      setTransporterId(initialTransporter.transporterId || '');
      setTransportMode(initialTransporter.transportMode || 'Road');
      setDefaultVehicleNumber(initialTransporter.defaultVehicleNumber || '');

      setFreightExpenseLedgerId(
        initialTransporter.freightExpenseLedgerId?._id || initialTransporter.freightExpenseLedgerId || ''
      );
      setFreightPayableLedgerId(
        initialTransporter.freightPayableLedgerId?._id || initialTransporter.freightPayableLedgerId || ''
      );
      setBranchId(initialTransporter.branchId?._id || initialTransporter.branchId || '');
      setCostCentreId(initialTransporter.costCentreId?._id || initialTransporter.costCentreId || '');
      setPaymentTerms(initialTransporter.paymentTerms || '15 Days Net Credit');
      setRemarks(initialTransporter.remarks || '');
    } else {
      // Create Mode
      setTransporterCode('Generating...');
      setTransporterName('');
      setTransporterType('Company');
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

      setGstin('');
      setPan('');
      setTransporterId('');
      setTransportMode('Road');
      setDefaultVehicleNumber('');

      setFreightExpenseLedgerId('');
      setFreightPayableLedgerId('');
      setBranchId('');
      setCostCentreId('');
      setPaymentTerms('15 Days Net Credit');
      setRemarks('');

      if (companyId) {
        transportersApi
          .getNextCode(companyId)
          .then((res) => {
            const nextCode = res.data?.nextCode || res.nextCode;
            if (nextCode) setTransporterCode(nextCode);
          })
          .catch(() => setTransporterCode('TRN-0001 (Auto)'));
      }
    }
  }, [isOpen, initialTransporter, companyId]);

  // Handle GSTIN Change (Auto extract PAN & State Code, auto-suggest TRANSIN if empty)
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

    if (!transporterId && upper.length === 15) {
      setTransporterId(upper);
    }
  };

  // Step Validation
  const validateCurrentStep = () => {
    setStepError(null);

    if (currentStep === 1) {
      if (!transporterName.trim()) {
        setStepError('Transporter Name is required.');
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
      if (gstin.trim() && !GSTIN_REGEX.test(gstin.trim())) {
        setStepError('Invalid GSTIN format. 15 alphanumeric characters expected.');
        return false;
      }
      if (pan.trim() && !PAN_REGEX.test(pan.trim())) {
        setStepError('Invalid PAN format. 10 alphanumeric characters expected (e.g. ABCDE1234F).');
        return false;
      }
      if (transporterId.trim() && !TRANSIN_REGEX.test(transporterId.trim())) {
        setStepError('Invalid Transporter ID / TRANSIN. E-Way Bill format requires 15 alphanumeric characters.');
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

  // Submit Handler
  const handleSubmit = async () => {
    if (!validateCurrentStep()) return;

    setSubmitting(true);
    setApiError(null);

    const payload = {
      transporterName: transporterName.trim(),
      transporterType,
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

      gstin: gstin.trim().toUpperCase(),
      pan: pan.trim().toUpperCase(),
      transporterId: transporterId.trim().toUpperCase(),
      transportMode,
      defaultVehicleNumber: defaultVehicleNumber.trim().toUpperCase(),

      freightExpenseLedgerId: freightExpenseLedgerId || null,
      freightPayableLedgerId: freightPayableLedgerId || null,
      branchId: branchId || null,
      costCentreId: costCentreId || null,
      paymentTerms: paymentTerms.trim(),
      remarks: remarks.trim(),
    };

    try {
      if (isEditing) {
        await transportersApi.update(companyId, initialTransporter._id, payload);
      } else {
        await transportersApi.create(companyId, payload);
      }
      onSuccess?.(isEditing ? 'Transporter updated successfully.' : 'Transporter created successfully.');
      onClose();
    } catch (err) {
      setApiError(err.message || 'Failed to save transporter record.');
    } finally {
      setSubmitting(false);
    }
  };

  // Select Options
  const ledgerOptions = useMemo(() => {
    const linked = [initialTransporter?.freightExpenseLedgerId, initialTransporter?.freightPayableLedgerId].filter(
      (l, i, all) => l?._id && !ledgers.some((x) => x._id === l._id) && all.findIndex((x) => x?._id === l._id) === i
    );
    return [...ledgers, ...linked].map((l) => ({
      value: l._id,
      label: `${l.name} (${l.code || 'Ledger'}) - ${l.group?.name || l.accountType || ''}`,
    }));
  }, [ledgers, initialTransporter]);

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
      title={isEditing ? `Edit Transporter: ${transporterName || transporterCode}` : 'Create New Transporter'}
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
                  <strong>Transporter Code:</strong> Auto-generated sequential code (e.g. TRN-0001). Permanently locked
                  and company-scoped.
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                <div>
                  <label className="form-label">
                    Transporter Code <span style={{ color: '#64748b', fontSize: '0.75rem' }}>(Locked)</span>
                  </label>
                  <div style={{ position: 'relative' }}>
                    <input
                      type="text"
                      value={transporterCode}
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
                  <label className="form-label required">Transporter Name</label>
                  <input
                    type="text"
                    value={transporterName}
                    onChange={(e) => setTransporterName(e.target.value)}
                    placeholder="e.g. VRL Logistics / Patel Roadways"
                    className="form-input"
                    maxLength={150}
                  />
                </div>

                <div>
                  <label className="form-label">Transporter Entity Type</label>
                  <select
                    value={transporterType}
                    onChange={(e) => setTransporterType(e.target.value)}
                    className="form-select"
                  >
                    <option value="Company">Private / Public Limited Company</option>
                    <option value="Fleet Owner">Fleet Owner (Multiple Vehicles)</option>
                    <option value="Individual">Individual Driver / Truck Owner</option>
                    <option value="Logistics Partner">3PL / Logistics Partner</option>
                    <option value="Proprietorship">Proprietorship Firm</option>
                    <option value="Partnership">Partnership Firm / LLP</option>
                    <option value="Other">Other Carrier</option>
                  </select>
                </div>

                <div>
                  <label className="form-label">Primary Contact Person</label>
                  <input
                    type="text"
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    placeholder="e.g. Rajesh Patel (Branch Mgr)"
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
                    <label className="form-label">Primary Mobile / Helpline</label>
                    <input
                      type="text"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="e.g. 9845012345"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>

                  <div>
                    <label className="form-label">Alternate Phone / Landline</label>
                    <input
                      type="text"
                      value={alternateMobile}
                      onChange={(e) => setAlternateMobile(e.target.value)}
                      placeholder="e.g. 0281-2456789"
                      className="form-input"
                      maxLength={20}
                    />
                  </div>

                  <div>
                    <label className="form-label">Booking / Tracking Email</label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="dispatch@transporter.example.com"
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
                  Operating Hub / Booking Office Address
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div style={{ gridColumn: 'span 2' }}>
                    <label className="form-label">Address Line 1</label>
                    <input
                      type="text"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Plot, Godown, Transport Nagar, or Street"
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
                      placeholder="Area, Landmark or Highway Road"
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
                      placeholder="e.g. Ahmedabad / Hubli"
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
                      placeholder="e.g. Gujarat / Karnataka"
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
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: Tax & Transport Information */}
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
                  GSTIN, PAN & E-Way Bill Compliance
                </div>
                <div
                  style={{
                    backgroundColor: '#fffbeb',
                    border: '1px solid #fef3c7',
                    borderRadius: 6,
                    padding: '0.65rem 0.85rem',
                    fontSize: '0.78rem',
                    color: '#92400e',
                  }}
                >
                  <strong>Note:</strong> GSTIN, PAN, and Transporter ID (TRANSIN) are distinct fields. Transporter ID
                  is specifically required for Part-B E-Way Bill conveyance assignment.
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">GSTIN (Optional if Unregistered)</label>
                    <input
                      type="text"
                      value={gstin}
                      onChange={(e) => handleGstinChange(e.target.value)}
                      placeholder="e.g. 24AABCV1234F1Z9"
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
                      placeholder="e.g. AABCV1234F"
                      className="form-input"
                      maxLength={10}
                    />
                  </div>

                  <div>
                    <label className="form-label">
                      Transporter ID / TRANSIN <span style={{ color: '#2563eb', fontSize: '0.75rem' }}>(E-Way Bill)</span>
                    </label>
                    <input
                      type="text"
                      value={transporterId}
                      onChange={(e) => setTransporterId(e.target.value.toUpperCase())}
                      placeholder="15-digit TRANSIN / GSTIN"
                      className="form-input"
                      maxLength={30}
                    />
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                      Issued by E-Way Bill portal for carrier assignment.
                    </div>
                  </div>
                </div>
              </div>

              {/* Transit & Vehicle Information */}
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
                  Transit Operations
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Primary Transport Mode</label>
                    <select
                      value={transportMode}
                      onChange={(e) => setTransportMode(e.target.value)}
                      className="form-select"
                    >
                      <option value="Road">Road Transportation (Truck / Trailer / Tempo)</option>
                      <option value="Rail">Rail Cargo (Indian Railways Container)</option>
                      <option value="Air">Air Freight / Express Cargo</option>
                      <option value="Ship">Coastal / Shipping Line</option>
                    </select>
                  </div>

                  <div>
                    <label className="form-label">Default Vehicle Number (Optional)</label>
                    <input
                      type="text"
                      value={defaultVehicleNumber}
                      onChange={(e) => setDefaultVehicleNumber(e.target.value.toUpperCase())}
                      placeholder="e.g. GJ-01-AB-1234"
                      className="form-input"
                      maxLength={30}
                    />
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                      Primary vehicle or fleet registration mark for dispatch notes.
                    </div>
                  </div>
                </div>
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
                  Freight & Payables Accounting Mapping
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Optionally map this transporter to actual General Ledger accounts for seamless freight booking and
                  payment reconciliation.
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
                  <div>
                    <label className="form-label">Freight Expense Ledger</label>
                    <SearchableSelect
                      options={ledgerOptions}
                      value={freightExpenseLedgerId}
                      onChange={(val) => setFreightExpenseLedgerId(val)}
                      placeholder={loadingMasters ? 'Loading Ledgers...' : '-- Select Freight Inward / Carriage Ledger --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">Freight Payable / Creditor Ledger</label>
                    <SearchableSelect
                      options={ledgerOptions}
                      value={freightPayableLedgerId}
                      onChange={(val) => setFreightPayableLedgerId(val)}
                      placeholder={loadingMasters ? 'Loading Ledgers...' : '-- Select Transporter Payable Account --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">Branch Mapping</label>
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
                      placeholder={loadingMasters ? 'Loading Cost Centres...' : '-- Select Logistics / Freight Cost Centre --'}
                      disabled={loadingMasters}
                    />
                  </div>

                  <div>
                    <label className="form-label">Payment Terms</label>
                    <input
                      type="text"
                      value={paymentTerms}
                      onChange={(e) => setPaymentTerms(e.target.value)}
                      placeholder="e.g. 15 Days after LR / Delivery"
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
                      placeholder="Route specialties, preferred rates or driver contacts"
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
                  Please review transporter details before saving. This record will be available in Purchase,
                  Dispatch, Freight Inward, and E-Way Bill documentation.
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
                      <span style={{ fontWeight: 600 }}>{transporterCode}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Transporter Name:</span>
                      <span style={{ fontWeight: 600 }}>{transporterName}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Entity Type:</span>
                      <span>{transporterType}</span>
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
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>2. Contact & Hub</span>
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
                      <span style={{ color: '#64748b' }}>Hub Address:</span>
                      <span style={{ textAlign: 'right', maxWidth: '60%' }}>
                        {[address, addressLine2, pinCode].filter(Boolean).join(', ') || '-'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* 3. Tax & Transport */}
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
                    <span style={{ fontWeight: 600, fontSize: '0.88rem', color: '#1e293b' }}>3. Tax & TRANSIN</span>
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
                      <span style={{ color: '#64748b' }}>GSTIN:</span>
                      <span style={{ fontFamily: 'monospace' }}>{gstin || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>PAN:</span>
                      <span style={{ fontFamily: 'monospace' }}>{pan || '-'}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Transporter ID:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#2563eb' }}>
                        {transporterId || '-'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Transport Mode:</span>
                      <span>{transportMode}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Default Vehicle:</span>
                      <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>{defaultVehicleNumber || '-'}</span>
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
                        {ledgerOptions.find((l) => l.value === freightExpenseLedgerId)?.label ||
                          (freightExpenseLedgerId ? 'Linked' : 'Not Linked')}
                      </span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748b' }}>Payable Ledger:</span>
                      <span style={{ fontWeight: 600 }}>
                        {ledgerOptions.find((l) => l.value === freightPayableLedgerId)?.label ||
                          (freightPayableLedgerId ? 'Linked' : 'Not Linked')}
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
                  backgroundColor: '#10b981',
                  borderColor: '#10b981',
                }}
              >
                {submitting ? (
                  <>
                    <RefreshCw size={15} className="spin" /> Saving Transporter...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} /> {isEditing ? 'Save Changes' : 'Create Transporter'}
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
