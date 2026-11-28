import React, { useState, useEffect, useMemo } from 'react';
import Modal from '../../components/common/Modal.jsx';
import SearchableSelect from '../../components/common/SearchableSelect.jsx';
import { vendorsApi } from '../../api/vendors.js';
import { listLedgers } from '../../api/ledgers.js';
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
} from 'lucide-react';

export default function VendorFormModal({
  isOpen,
  onClose,
  companyId,
  selectedCompany,
  initialVendor = null,
  onSuccess,
}) {
  const isEditing = Boolean(initialVendor?._id);

  // Form State
  const [vendorCode, setVendorCode] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [vendorType, setVendorType] = useState('Regular');
  const [contactPerson, setContactPerson] = useState('');
  const [status, setStatus] = useState('Active');

  // Contact
  const [mobile, setMobile] = useState('');
  const [alternateMobile, setAlternateMobile] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');

  // Address
  const [address, setAddress] = useState('');
  const [addressLine2, setAddressLine2] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [stateCode, setStateCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [country, setCountry] = useState('India');

  // Statutory & Tax
  const [gstRegistrationType, setGstRegistrationType] = useState('Unregistered');
  const [gstin, setGstin] = useState('');
  const [pan, setPan] = useState('');
  const [tdsApplicable, setTdsApplicable] = useState(false);
  const [tdsSection, setTdsSection] = useState('194C');
  const [tdsRate, setTdsRate] = useState('2');
  const [msmeType, setMsmeType] = useState('Not Applicable');
  const [msmeUdyamNumber, setMsmeUdyamNumber] = useState('');

  // Accounting & Commercial
  const [linkedLedgerId, setLinkedLedgerId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceType, setOpeningBalanceType] = useState('Cr');
  const [creditLimit, setCreditLimit] = useState('0');
  const [creditPeriod, setCreditPeriod] = useState('30');
  const [paymentTerms, setPaymentTerms] = useState('');

  // Bank Details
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
  const [error, setError] = useState(null);

  // Load candidate ledgers for linking
  useEffect(() => {
    if (!companyId || !isOpen) return;
    setLoadingLedgers(true);
    listLedgers(companyId, { limit: 500 })
      .then((res) => {
        setLedgers(res.data?.ledgers || res.ledgers || []);
      })
      .catch((err) => console.warn('Failed to load ledgers for vendor linkage:', err.message))
      .finally(() => setLoadingLedgers(false));
  }, [companyId, isOpen]);

  // Fetch next sequential code if creating new
  useEffect(() => {
    if (!isOpen) return;

    if (initialVendor) {
      setVendorCode(initialVendor.vendorCode || '');
      setVendorName(initialVendor.vendorName || '');
      setLegalName(initialVendor.legalName || '');
      setVendorType(initialVendor.vendorType || 'Regular');
      setContactPerson(initialVendor.contactPerson || '');
      setStatus(initialVendor.status || 'Active');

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

      setGstRegistrationType(initialVendor.gstRegistrationType || 'Unregistered');
      setGstin(initialVendor.gstin || '');
      setPan(initialVendor.pan || '');
      setTdsApplicable(Boolean(initialVendor.tdsApplicable));
      setTdsSection(initialVendor.tdsSection || '194C');
      setTdsRate(initialVendor.tdsRate !== undefined ? String(initialVendor.tdsRate) : '2');
      setMsmeType(initialVendor.msmeType || 'Not Applicable');
      setMsmeUdyamNumber(initialVendor.msmeUdyamNumber || '');

      setLinkedLedgerId(initialVendor.linkedLedgerId?._id || initialVendor.linkedLedgerId || '');
      setOpeningBalance(String(initialVendor.openingBalance !== undefined ? initialVendor.openingBalance : 0));
      setOpeningBalanceType(initialVendor.openingBalanceType || 'Cr');
      setCreditLimit(String(initialVendor.creditLimit !== undefined ? initialVendor.creditLimit : 0));
      setCreditPeriod(String(initialVendor.creditPeriod !== undefined ? initialVendor.creditPeriod : 30));
      setPaymentTerms(initialVendor.paymentTerms || '');

      setBankName(initialVendor.bankName || '');
      setAccountHolderName(initialVendor.accountHolderName || '');
      setAccountNumber(initialVendor.accountNumber || '');
      setIfscCode(initialVendor.ifscCode || '');
      setBankBranch(initialVendor.bankBranch || '');
      setRemarks(initialVendor.remarks || '');
      setError(null);
    } else {
      // Initialize defaults for new vendor
      setVendorName('');
      setLegalName('');
      setVendorType('Regular');
      setContactPerson('');
      setStatus('Active');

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

      setGstRegistrationType('Unregistered');
      setGstin('');
      setPan('');
      setTdsApplicable(false);
      setTdsSection('194C');
      setTdsRate('2');
      setMsmeType('Not Applicable');
      setMsmeUdyamNumber('');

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
      setError(null);

      // Auto-fetch next vendor code
      vendorsApi.getNextCode(companyId)
        .then((res) => {
          const next = res.data?.nextCode || res.nextCode;
          if (next) setVendorCode(next);
        })
        .catch(() => setVendorCode('VND-0001'));
    }
  }, [isOpen, initialVendor, companyId]);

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

  // Auto-sync PAN from GSTIN if typed
  const handleGstinChange = (val) => {
    const upper = val.toUpperCase();
    setGstin(upper);
    if (upper.length >= 2 && !stateCode) {
      setStateCode(upper.substring(0, 2));
    }
    if (upper.length >= 12 && !pan) {
      setPan(upper.substring(2, 12));
    }
  };

  // Form Validations
  const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
  const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

  const isGstRequired = ['Regular', 'Composition'].includes(gstRegistrationType);

  const validationHint = useMemo(() => {
    if (!vendorName.trim()) return 'Vendor Name is required.';
    if (pan.trim() && !PAN_REGEX.test(pan.trim())) return 'Invalid PAN format (e.g. ABCDE1234F).';
    if (isGstRequired && !gstin.trim()) return `GSTIN is required for ${gstRegistrationType} registration.`;
    if (gstin.trim() && !GSTIN_REGEX.test(gstin.trim())) return 'Invalid GSTIN format (15 characters expected).';
    if (gstin.trim() && pan.trim() && gstin.trim().substring(2, 12) !== pan.trim()) {
      return 'PAN does not match characters 3-12 of GSTIN.';
    }
    const ob = parseFloat(openingBalance);
    if (isNaN(ob) || ob < 0) return 'Opening balance must be a non-negative number.';
    return null;
  }, [vendorName, pan, gstin, isGstRequired, gstRegistrationType, openingBalance]);

  const isFormValid = !validationHint;

  // Submit Handler
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isFormValid || submitting) return;

    setSubmitting(true);
    setError(null);

    const payload = {
      vendorCode: vendorCode.trim().toUpperCase(),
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
      setError(err.message || 'Failed to save vendor. Please review form fields and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Edit Vendor: ${initialVendor?.vendorName || ''}` : 'Add New Vendor / Supplier Master'}
      maxWidth="920px"
      style={{
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'min(88vh, calc(100vh - 2rem))',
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
        <div
          className="modal-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '1.25rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.25rem',
          }}
        >
          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: '#b91c1c',
                fontSize: '0.85rem',
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0 }} />
              <span style={{ fontWeight: 600 }}>{error}</span>
            </div>
          )}

          {/* Section 1: Identification & General Profile */}
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.875rem', color: '#1e293b', marginBottom: '1rem' }}>
              <Truck size={16} color="#2563eb" />
              <span>Vendor Identification & Business Category</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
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
                      ? 'Vendor Code is immutable and permanently locked by ERP rules.'
                      : 'Auto-sequenced sequential unique identifier (VND-XXXX). Locked upon creation.'}
                  </span>
                </div>
              </div>

              <div>
                <label className="form-label required">Vendor Display Name</label>
                <input
                  type="text"
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. Acme Industrial Supplies Pvt Ltd"
                  className="form-input"
                  required
                />
              </div>

              <div>
                <label className="form-label">Legal / Trade Name</label>
                <input
                  type="text"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                  placeholder="As per GST Certificate / PAN"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label required">Vendor Type</label>
                <select value={vendorType} onChange={(e) => setVendorType(e.target.value)} className="form-select">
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

              <div>
                <label className="form-label required">Account Status</label>
                <select value={status} onChange={(e) => setStatus(e.target.value)} className="form-select">
                  <option value="Active">Active (Available for Vouchers)</option>
                  <option value="Inactive">Inactive (Suspended)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Statutory, GST & Tax Compliance */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.875rem', color: '#1e293b', marginBottom: '1rem' }}>
              <FileText size={16} color="#2563eb" />
              <span>Statutory, GST & Tax Compliance</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div>
                <label className="form-label required">GST Registration Type</label>
                <select
                  value={gstRegistrationType}
                  onChange={(e) => setGstRegistrationType(e.target.value)}
                  className="form-select"
                >
                  <option value="Regular">Regular</option>
                  <option value="Composition">Composition</option>
                  <option value="Unregistered">Unregistered</option>
                  <option value="Consumer">Consumer</option>
                  <option value="Overseas">Overseas</option>
                </select>
              </div>

              <div>
                <label className={`form-label ${isGstRequired ? 'required' : ''}`}>GSTIN (15 Digits)</label>
                <input
                  type="text"
                  value={gstin}
                  onChange={(e) => handleGstinChange(e.target.value)}
                  placeholder="e.g. 24AAACA1234A1Z5"
                  maxLength={15}
                  className="form-input"
                  style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                  required={isGstRequired}
                />
              </div>

              <div>
                <label className="form-label">PAN (10 Digits)</label>
                <input
                  type="text"
                  value={pan}
                  onChange={(e) => setPan(e.target.value.toUpperCase())}
                  placeholder="e.g. AAACA1234A"
                  maxLength={10}
                  className="form-input"
                  style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                />
              </div>

              <div>
                <label className="form-label">MSME Classification</label>
                <select value={msmeType} onChange={(e) => setMsmeType(e.target.value)} className="form-select">
                  <option value="Not Applicable">Not Applicable</option>
                  <option value="Micro">Micro Enterprise</option>
                  <option value="Small">Small Enterprise</option>
                  <option value="Medium">Medium Enterprise</option>
                </select>
              </div>

              {msmeType !== 'Not Applicable' && (
                <div>
                  <label className="form-label">MSME Udyam Number</label>
                  <input
                    type="text"
                    value={msmeUdyamNumber}
                    onChange={(e) => setMsmeUdyamNumber(e.target.value.toUpperCase())}
                    placeholder="UDYAM-GJ-01-0000000"
                    className="form-input"
                    style={{ textTransform: 'uppercase' }}
                  />
                </div>
              )}

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '1.25rem' }}>
                <input
                  type="checkbox"
                  id="tdsApplicableCheckbox"
                  checked={tdsApplicable}
                  onChange={(e) => setTdsApplicable(e.target.checked)}
                  style={{ width: 16, height: 16, cursor: 'pointer' }}
                />
                <label htmlFor="tdsApplicableCheckbox" style={{ fontSize: '0.85rem', fontWeight: 600, color: '#334155', cursor: 'pointer' }}>
                  Enable TDS Deduction
                </label>
              </div>

              {tdsApplicable && (
                <>
                  <div>
                    <label className="form-label">TDS Section</label>
                    <input
                      type="text"
                      value={tdsSection}
                      onChange={(e) => setTdsSection(e.target.value.toUpperCase())}
                      placeholder="e.g. 194C, 194J, 194Q"
                      className="form-input"
                      style={{ textTransform: 'uppercase' }}
                    />
                  </div>
                  <div>
                    <label className="form-label">TDS Rate (%)</label>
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
                </>
              )}
            </div>
          </div>

          {/* Section 3: Contact & Address */}
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.875rem', color: '#1e293b', marginBottom: '1rem' }}>
              <MapPin size={16} color="#2563eb" />
              <span>Contact & Address Credentials</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              <div>
                <label className="form-label">Mobile Number</label>
                <input
                  type="tel"
                  value={mobile}
                  onChange={(e) => setMobile(e.target.value)}
                  placeholder="e.g. 9876543210"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Alternate Mobile / Phone</label>
                <input
                  type="tel"
                  value={alternateMobile}
                  onChange={(e) => setAlternateMobile(e.target.value)}
                  placeholder="Optional landline / desk phone"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. billing@supplier.com"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Website</label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://supplier.com"
                  className="form-input"
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Address Line 1</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Premises, building, street or plot details..."
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Ahmedabad"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">State</label>
                <input
                  type="text"
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  placeholder="e.g. Gujarat"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">State Code</label>
                <input
                  type="text"
                  value={stateCode}
                  onChange={(e) => setStateCode(e.target.value)}
                  placeholder="e.g. 24"
                  maxLength={4}
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">PIN Code</label>
                <input
                  type="text"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="e.g. 380001"
                  maxLength={10}
                  className="form-input"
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
                />
              </div>
            </div>
          </div>

          {/* Section 4: Accounting Linkage & Commercial Terms */}
          <div style={{ backgroundColor: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.875rem', color: '#1e293b', marginBottom: '1rem' }}>
              <CreditCard size={16} color="#2563eb" />
              <span>Accounting Linkage, Opening Balance & Credit Policy</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div>
                <label className="form-label">Linked Control Ledger</label>
                <SearchableSelect
                  options={ledgerOptions}
                  value={linkedLedgerId}
                  onChange={setLinkedLedgerId}
                  placeholder="Select ledger (e.g. Sundry Creditors)..."
                  searchPlaceholder="Search vendor ledgers..."
                />
                <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 3 }}>
                  Map transactions to this General Ledger account
                </div>
              </div>

              <div>
                <label className="form-label">Opening Balance</label>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={openingBalance}
                    onChange={(e) => setOpeningBalance(e.target.value)}
                    placeholder="0.00"
                    className="form-input"
                    style={{ flex: 1, fontWeight: 700, fontFamily: 'monospace' }}
                  />
                  <select
                    value={openingBalanceType}
                    onChange={(e) => setOpeningBalanceType(e.target.value)}
                    className="form-select"
                    style={{ width: 80, fontWeight: 700 }}
                  >
                    <option value="Cr">Cr</option>
                    <option value="Dr">Dr</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="form-label">Credit Limit (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  placeholder="0.00 (0 for unlimited)"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Default Credit Period (Days)</label>
                <input
                  type="number"
                  min="0"
                  value={creditPeriod}
                  onChange={(e) => setCreditPeriod(e.target.value)}
                  placeholder="e.g. 30"
                  className="form-input"
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Commercial Payment Terms</label>
                <input
                  type="text"
                  value={paymentTerms}
                  onChange={(e) => setPaymentTerms(e.target.value)}
                  placeholder="e.g. 30 Days Net Credit from Goods Delivery Date"
                  className="form-input"
                />
              </div>
            </div>
          </div>

          {/* Section 5: Settlement Bank Account */}
          <div style={{ backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 8, padding: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingBottom: '0.75rem', borderBottom: '1px solid #e2e8f0', fontWeight: 700, fontSize: '0.875rem', color: '#1e293b', marginBottom: '1rem' }}>
              <Landmark size={16} color="#2563eb" />
              <span>Settlement Bank Account Details</span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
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
                <label className="form-label">Beneficiary Account Name</label>
                <input
                  type="text"
                  value={accountHolderName}
                  onChange={(e) => setAccountHolderName(e.target.value)}
                  placeholder="e.g. Acme Industrial Supplies Pvt Ltd"
                  className="form-input"
                />
              </div>

              <div>
                <label className="form-label">Account Number</label>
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
                  maxLength={11}
                  className="form-input"
                  style={{ textTransform: 'uppercase', fontFamily: 'monospace' }}
                />
              </div>

              <div>
                <label className="form-label">Branch Name</label>
                <input
                  type="text"
                  value={bankBranch}
                  onChange={(e) => setBankBranch(e.target.value)}
                  placeholder="e.g. Main Market Branch"
                  className="form-input"
                />
              </div>

              <div style={{ gridColumn: '1 / -1' }}>
                <label className="form-label">Operational Notes / Remarks</label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional internal remarks, contract number, or procurement notes..."
                  className="form-input"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer Controls - ALWAYS VISIBLE */}
        <div
          className="modal-footer"
          style={{
            flexShrink: 0,
            padding: '0.75rem 1.25rem',
            borderTop: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            boxShadow: '0 -2px 6px rgba(0,0,0,0.03)',
            zIndex: 10,
          }}
        >
          {/* Validation Status Indicator */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.78rem' }}>
            {validationHint ? (
              <span style={{ color: '#d97706', display: 'flex', alignItems: 'center', gap: 5 }}>
                <AlertCircle size={14} />
                <span>{validationHint}</span>
              </span>
            ) : (
              <span style={{ color: '#059669', display: 'flex', alignItems: 'center', gap: 5, fontWeight: 500 }}>
                <CheckCircle2 size={14} />
                <span>Ready to {isEditing ? 'update' : 'create'} vendor master</span>
              </span>
            )}
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="btn btn-secondary"
              style={{
                padding: '0.5rem 1.15rem',
                fontSize: '0.85rem',
                fontWeight: 500,
                cursor: submitting ? 'not-allowed' : 'pointer',
                borderRadius: '6px',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !isFormValid}
              className="btn btn-primary"
              style={{
                padding: '0.5rem 1.35rem',
                fontSize: '0.85rem',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                borderRadius: '6px',
                cursor: submitting || !isFormValid ? 'not-allowed' : 'pointer',
                backgroundColor: !isFormValid || submitting ? '#94a3b8' : '#2563eb',
                borderColor: !isFormValid || submitting ? '#94a3b8' : '#2563eb',
                color: '#ffffff',
                boxShadow: isFormValid && !submitting ? '0 1px 3px rgba(37, 99, 235, 0.3)' : 'none',
              }}
            >
              {submitting && (
                <RefreshCw size={14} style={{ animation: 'spin 0.8s linear infinite' }} />
              )}
              <span>{submitting ? 'Saving Vendor...' : isEditing ? 'Update Vendor' : 'Create Vendor'}</span>
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
