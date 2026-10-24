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
  HelpCircle,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';

const NATURE_COLORS = {
  Assets: { text: '#1d4ed8', bg: '#eff6ff' },
  Liabilities: { text: '#4338ca', bg: '#eef2ff' },
  Income: { text: '#047857', bg: '#ecfdf5' },
  Expenses: { text: '#b45309', bg: '#fffbeb' },
};

export default function LedgerFormModal({
  isOpen,
  onClose,
  companyId,
  ledger = null,
  onSaved,
  initialGroupId = null,
}) {
  const isEditing = Boolean(ledger);

  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [code, setCode] = useState('');
  const [groupId, setGroupId] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingBalanceType, setOpeningBalanceType] = useState('Dr');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  // Advanced Sections State
  const [activeTab, setActiveTab] = useState('mailing'); // 'mailing' | 'tax' | 'banking' | 'controls'

  // Mailing Details
  const [mailingName, setMailingName] = useState('');
  const [address, setAddress] = useState('');
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('');
  const [city, setCity] = useState('');
  const [pincode, setPincode] = useState('');

  // Tax Details
  const [panNumber, setPanNumber] = useState('');
  const [gstin, setGstin] = useState('');
  const [gstRegistrationType, setGstRegistrationType] = useState('Unregistered');

  // Banking Details
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [branchName, setBranchName] = useState('');

  // Accounting Controls
  const [maintainBalancesBillByBill, setMaintainBalancesBillByBill] = useState(false);
  const [defaultCreditPeriod, setDefaultCreditPeriod] = useState('0');
  const [costCentresApplicable, setCostCentresApplicable] = useState(false);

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

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Ledger name is required.');
      return;
    }

    if (!groupId) {
      setError('Please select an Accounting Group.');
      return;
    }

    const numBalance = parseFloat(openingBalance);
    if (isNaN(numBalance) || numBalance < 0) {
      setError('Opening balance must be zero or a positive amount.');
      return;
    }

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
      <form onSubmit={handleSubmit}>
        <div className="modal-body">
          {error && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '0.65rem 0.85rem',
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                borderRadius: 6,
                color: '#b91c1c',
                fontSize: '0.84rem',
                marginBottom: '1.25rem',
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {/* Primary Master Fields */}
          <div
            style={{
              padding: '1.25rem',
              backgroundColor: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: 'var(--radius-md)',
              marginBottom: '1.5rem',
            }}
          >
            <h4
              style={{
                fontSize: '0.78rem',
                fontWeight: 700,
                color: '#1e40af',
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                margin: '0 0 1rem',
                borderBottom: '1px solid #dbeafe',
                paddingBottom: '0.35rem',
              }}
            >
              Primary Identification & Group
            </h4>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
              }}
            >
              {/* Ledger Name - full width */}
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label required">Ledger Name</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., Raw Material Purchases, State Bank of India Current A/c"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (!mailingName || mailingName === name) {
                      setMailingName(e.target.value);
                    }
                  }}
                  disabled={isEditing && ledger?.isSystem}
                  required
                />
                {isEditing && ledger?.isSystem && (
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: '#1d4ed8',
                      marginTop: '0.35rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <Shield size={13} /> Tally Predefined Ledger (Name cannot be altered)
                  </div>
                )}
              </div>

              {/* Alias & Code */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Alias / Secondary Name</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., RMP, SBI-01"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Ledger Code / Account No.</label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., LED-1002"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </div>

              {/* Accounting Group (Under) - full width */}
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label required">Under (Accounting Group)</label>
                <SearchableSelect
                  options={groupOptions}
                  value={groupId}
                  onChange={handleGroupChange}
                  placeholder={loadingGroups ? 'Loading groups...' : 'Select or search accounting group...'}
                  searchPlaceholder="Search group by name, nature..."
                  disabled={loadingGroups}
                />
                {selectedGroupDoc && (
                  <div
                    style={{
                      marginTop: '0.45rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: '0.78rem',
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ color: '#64748b' }}>Group Nature:</span>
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

              {/* Opening Balance Amount */}
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label">Opening Balance Amount (₹)</label>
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
                <label className="form-label">Balance Nature (Dr / Cr)</label>
                <div style={{ display: 'flex', gap: '0.5rem', height: '40px' }}>
                  <button
                    type="button"
                    onClick={() => setOpeningBalanceType('Dr')}
                    style={{
                      flex: 1,
                      height: '40px',
                      padding: '0.55rem 0.75rem',
                      borderRadius: 'var(--radius-md)',
                      border: openingBalanceType === 'Dr' ? '2px solid #2563eb' : '1px solid var(--border-light)',
                      backgroundColor: openingBalanceType === 'Dr' ? '#eff6ff' : '#ffffff',
                      color: openingBalanceType === 'Dr' ? '#1d4ed8' : '#64748b',
                      fontWeight: 700,
                      fontSize: '0.875rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.15s ease',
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
                      padding: '0.55rem 0.75rem',
                      borderRadius: 'var(--radius-md)',
                      border: openingBalanceType === 'Cr' ? '2px solid #059669' : '1px solid var(--border-light)',
                      backgroundColor: openingBalanceType === 'Cr' ? '#ecfdf5' : '#ffffff',
                      color: openingBalanceType === 'Cr' ? '#047857' : '#64748b',
                      fontWeight: 700,
                      fontSize: '0.875rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    Cr (Credit)
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Tab Navigation */}
          <div
            style={{
              borderBottom: '1px solid var(--border-light)',
              display: 'flex',
              gap: '0.5rem',
              marginBottom: '1.25rem',
              overflowX: 'auto',
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab('mailing')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '0.65rem 0.95rem',
                border: 'none',
                borderBottom: activeTab === 'mailing' ? '2px solid #2563eb' : '2px solid transparent',
                backgroundColor: 'transparent',
                color: activeTab === 'mailing' ? '#2563eb' : '#64748b',
                fontWeight: activeTab === 'mailing' ? 600 : 500,
                fontSize: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap',
              }}
            >
              <MapPin size={15} /> Mailing & Contact
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tax')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '0.65rem 0.95rem',
                border: 'none',
                borderBottom: activeTab === 'tax' ? '2px solid #2563eb' : '2px solid transparent',
                backgroundColor: 'transparent',
                color: activeTab === 'tax' ? '#2563eb' : '#64748b',
                fontWeight: activeTab === 'tax' ? 600 : 500,
                fontSize: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap',
              }}
            >
              <FileText size={15} /> Statutory / GST
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('banking')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '0.65rem 0.95rem',
                border: 'none',
                borderBottom: activeTab === 'banking' ? '2px solid #2563eb' : '2px solid transparent',
                backgroundColor: 'transparent',
                color: activeTab === 'banking' ? '#2563eb' : '#64748b',
                fontWeight: activeTab === 'banking' ? 600 : 500,
                fontSize: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap',
              }}
            >
              <CreditCard size={15} /> Banking
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('controls')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '0.65rem 0.95rem',
                border: 'none',
                borderBottom: activeTab === 'controls' ? '2px solid #2563eb' : '2px solid transparent',
                backgroundColor: 'transparent',
                color: activeTab === 'controls' ? '#2563eb' : '#64748b',
                fontWeight: activeTab === 'controls' ? 600 : 500,
                fontSize: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                whiteSpace: 'nowrap',
              }}
            >
              <Sliders size={15} /> Accounting Controls
            </button>
          </div>

          {/* Tab 1: Mailing & Contact */}
          {activeTab === 'mailing' && (
            <div>
              <h4
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: '#1e40af',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  margin: '0 0 1rem',
                  borderBottom: '1px solid #dbeafe',
                  paddingBottom: '0.35rem',
                }}
              >
                Mailing & Location Details
              </h4>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  columnGap: '1rem',
                  rowGap: '1rem',
                }}
              >
                <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                  <label className="form-label">Mailing Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="Official name printed on invoices, letters, and statements"
                    value={mailingName}
                    onChange={(e) => setMailingName(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                  <label className="form-label">Registered Address</label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder="Premises / Building, Street, Area..."
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Country</label>
                  <input
                    type="text"
                    className="form-input"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">State / Region</label>
                  <SearchableSelect
                    id="ledger-state-select"
                    options={INDIAN_STATES}
                    value={state}
                    onChange={handleStateChange}
                    placeholder="Select State / UT..."
                    searchPlaceholder="Search 28 states & 8 UTs..."
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">City</label>
                  <SearchableSelect
                    id="ledger-city-select"
                    options={availableCities}
                    value={city}
                    onChange={setCity}
                    placeholder={state ? 'Select City...' : 'Select state first'}
                    disabledPlaceholder="Select state first"
                    disabled={!state}
                    searchPlaceholder="Search city or town..."
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">PIN / Postal Code</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g., 560068"
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Tab 2: Tax & Statutory */}
          {activeTab === 'tax' && (
            <div>
              <h4
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: '#1e40af',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  margin: '0 0 1rem',
                  borderBottom: '1px solid #dbeafe',
                  paddingBottom: '0.35rem',
                }}
              >
                Statutory & Tax Identification
              </h4>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  columnGap: '1rem',
                  rowGap: '1rem',
                }}
              >
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">PAN / IT No.</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g., ABCDE1234F"
                    maxLength={10}
                    value={panNumber}
                    onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">GST Registration Type</label>
                  <select
                    className="form-select"
                    value={gstRegistrationType}
                    onChange={(e) => setGstRegistrationType(e.target.value)}
                  >
                    <option value="Regular">Regular</option>
                    <option value="Composition">Composition</option>
                    <option value="Consumer">Consumer</option>
                    <option value="Unregistered">Unregistered</option>
                    <option value="Unknown">Unknown</option>
                  </select>
                </div>

                <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                  <label className="form-label">GSTIN / UIN</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="15-digit Goods & Services Tax Identification Number"
                    maxLength={15}
                    value={gstin}
                    onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  />
                  <div
                    style={{
                      fontSize: '0.75rem',
                      color: 'var(--text-muted)',
                      marginTop: '0.35rem',
                    }}
                  >
                    Format: 2 state code digits + 10 PAN chars + 1 entity code + 'Z' + 1 checksum (e.g., 29ABCDE1234F1Z5)
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: Banking */}
          {activeTab === 'banking' && (
            <div>
              <h4
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: '#1e40af',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  margin: '0 0 1rem',
                  borderBottom: '1px solid #dbeafe',
                  paddingBottom: '0.35rem',
                }}
              >
                Bank Account & Payment Routing
              </h4>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  columnGap: '1rem',
                  rowGap: '1rem',
                }}
              >
                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Bank Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g., State Bank of India, HDFC Bank"
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Bank A/c Number</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g., 0000001234567890"
                    value={accountNumber}
                    onChange={(e) => setAccountNumber(e.target.value)}
                  />
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">IFSC Code</label>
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
                  <label className="form-label">Branch Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g., Main Branch, Commercial Street"
                    value={branchName}
                    onChange={(e) => setBranchName(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Tab 4: Accounting Controls */}
          {activeTab === 'controls' && (
            <div>
              <h4
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  color: '#1e40af',
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
                  margin: '0 0 1rem',
                  borderBottom: '1px solid #dbeafe',
                  paddingBottom: '0.35rem',
                }}
              >
                Accounting Policy & Operational Controls
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div
                  style={{
                    padding: '1rem',
                    backgroundColor: '#f8fafc',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: 'var(--text-main)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={maintainBalancesBillByBill}
                      onChange={(e) => setMaintainBalancesBillByBill(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#2563eb', cursor: 'pointer' }}
                    />
                    <span>Maintain Balances Bill-by-Bill</span>
                  </label>
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      marginLeft: 'calc(18px + 0.65rem)',
                      marginTop: '0.25rem',
                    }}
                  >
                    Tracks invoice-by-invoice receivables / payables, aging schedules, and bill settlement references (Tally Bill-wise accounting).
                  </div>

                  {maintainBalancesBillByBill && (
                    <div
                      className="form-group"
                      style={{
                        marginTop: '0.85rem',
                        marginLeft: 'calc(18px + 0.65rem)',
                        maxWidth: '280px',
                        marginBottom: 0,
                      }}
                    >
                      <label className="form-label">Default Credit Period (Days)</label>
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
                </div>

                <div
                  style={{
                    padding: '1rem',
                    backgroundColor: '#f8fafc',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: 'var(--text-main)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={costCentresApplicable}
                      onChange={(e) => setCostCentresApplicable(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#2563eb', cursor: 'pointer' }}
                    />
                    <span>Cost Centres are Applicable</span>
                  </label>
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      marginLeft: 'calc(18px + 0.65rem)',
                      marginTop: '0.25rem',
                    }}
                  >
                    Enables allocating transaction amounts to specific revenue or expenditure cost centres.
                  </div>
                </div>

                <div
                  style={{
                    padding: '1rem',
                    backgroundColor: '#f8fafc',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid #e2e8f0',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      cursor: 'pointer',
                      fontWeight: 600,
                      fontSize: '0.875rem',
                      color: 'var(--text-main)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#2563eb', cursor: 'pointer' }}
                    />
                    <span>Active Status</span>
                  </label>
                  <div
                    style={{
                      fontSize: '0.8rem',
                      color: 'var(--text-muted)',
                      marginLeft: 'calc(18px + 0.65rem)',
                      marginTop: '0.25rem',
                    }}
                  >
                    Inactive ledgers are excluded from voucher entry selectors while preserving historical accounting records.
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: 0 }}>
                  <label className="form-label">Notes / Remarks</label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder="Optional internal remarks, credit rating notes, or accounting instructions"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Ledger'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
