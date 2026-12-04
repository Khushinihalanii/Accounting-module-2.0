import React, { useState, useEffect } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { createVoucherType, updateVoucherType } from '../../api/voucherTypes.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  Shield,
  Hash,
  Sliders,
  AlertCircle,
  FileText,
  CheckCircle2,
  Info,
} from 'lucide-react';

const CATEGORY_OPTIONS = [
  { label: 'Contra (Cash/Bank Transfers)', value: 'Contra', nature: 'Accounting' },
  { label: 'Payment (Outflow of Cash/Bank)', value: 'Payment', nature: 'Accounting' },
  { label: 'Receipt (Inflow of Cash/Bank)', value: 'Receipt', nature: 'Accounting' },
  { label: 'Journal (Non-Cash Adjustments)', value: 'Journal', nature: 'Accounting' },
  { label: 'Sales (Billing/Invoicing)', value: 'Sales', nature: 'Accounting' },
  { label: 'Purchase (Inward Purchases)', value: 'Purchase', nature: 'Accounting' },
  { label: 'Credit Note (Sales Return/Allowance)', value: 'Credit Note', nature: 'Accounting' },
  { label: 'Debit Note (Purchase Return/Debit)', value: 'Debit Note', nature: 'Accounting' },
  { label: 'Receipt Note (Goods Inward Challan)', value: 'Receipt Note', nature: 'Inventory' },
  { label: 'Delivery Note (Goods Outward Challan)', value: 'Delivery Note', nature: 'Inventory' },
  { label: 'Rejections In (Customer Material Returns)', value: 'Rejections In', nature: 'Inventory' },
  { label: 'Rejections Out (Vendor Material Returns)', value: 'Rejections Out', nature: 'Inventory' },
  { label: 'Stock Journal (Warehouse Transfers/Mfg)', value: 'Stock Journal', nature: 'Inventory' },
  { label: 'Physical Stock (Count Reconciliation)', value: 'Physical Stock', nature: 'Inventory' },
  { label: 'Memorandum (Provisional Non-impacting)', value: 'Memorandum', nature: 'Non-Accounting' },
  { label: 'Reversing Journal (Auto-reversing)', value: 'Reversing Journal', nature: 'Non-Accounting' },
];

const NUMBERING_METHODS = [
  { label: 'Automatic (Sequential number generation)', value: 'Automatic' },
  { label: 'Automatic (Manual Override permitted)', value: 'Automatic (Manual Override)' },
  { label: 'Manual (User inputs voucher number)', value: 'Manual' },
  { label: 'None (No voucher numbering)', value: 'None' },
];

const RESTART_PERIODICITIES = [
  { label: 'Yearly (Resets every financial year - Standard)', value: 'Yearly' },
  { label: 'Monthly (Resets on 1st of each month)', value: 'Monthly' },
  { label: 'Weekly (Resets weekly)', value: 'Weekly' },
  { label: 'Daily (Resets daily)', value: 'Daily' },
  { label: 'Never (Continuous lifetime sequence)', value: 'Never' },
];

export default function VoucherTypeFormModal({
  isOpen,
  onClose,
  companyId,
  voucherType = null,
  onSaved,
}) {
  const isEditing = Boolean(voucherType);

  // Tab navigation
  const [activeTab, setActiveTab] = useState('general'); // 'general' | 'numbering' | 'behavior'

  // General Details
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
  const [category, setCategory] = useState('Payment');
  const [description, setDescription] = useState('');
  const [isActive, setIsActive] = useState(true);

  // Numbering Configuration
  const [numberingMethod, setNumberingMethod] = useState('Automatic');
  const [startingNumber, setStartingNumber] = useState('1');
  const [widthOfNumericalPart, setWidthOfNumericalPart] = useState('0');
  const [prefillWithZero, setPrefillWithZero] = useState(false);
  const [restartPeriodicity, setRestartPeriodicity] = useState('Yearly');
  const [prefix, setPrefix] = useState('');
  const [suffix, setSuffix] = useState('');
  const [preventDuplicates, setPreventDuplicates] = useState(true);

  // Voucher Behavior & Accounting Options
  const [allowZeroValuedTransactions, setAllowZeroValuedTransactions] = useState(false);
  const [isOptionalByDefault, setIsOptionalByDefault] = useState(false);
  const [allowNarrationPerLedger, setAllowNarrationPerLedger] = useState(false);
  const [allowCommonNarration, setAllowCommonNarration] = useState(true);
  const [printAfterSaving, setPrintAfterSaving] = useState(false);

  // UI state
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  useSyncNotification(error, 'error', 'Voucher Type Validation');

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setActiveTab('general');

    if (voucherType) {
      setName(voucherType.name || '');
      setAlias(voucherType.alias || '');
      setCategory(voucherType.category || 'Payment');
      setDescription(voucherType.description || '');
      setIsActive(voucherType.isActive !== false);

      setNumberingMethod(voucherType.numberingMethod || 'Automatic');
      setStartingNumber(String(voucherType.startingNumber || '1'));
      setWidthOfNumericalPart(String(voucherType.widthOfNumericalPart || '0'));
      setPrefillWithZero(Boolean(voucherType.prefillWithZero));
      setRestartPeriodicity(voucherType.restartPeriodicity || 'Yearly');
      setPrefix(voucherType.prefix || '');
      setSuffix(voucherType.suffix || '');
      setPreventDuplicates(voucherType.preventDuplicates !== false);

      setAllowZeroValuedTransactions(Boolean(voucherType.allowZeroValuedTransactions));
      setIsOptionalByDefault(Boolean(voucherType.isOptionalByDefault));
      setAllowNarrationPerLedger(Boolean(voucherType.allowNarrationPerLedger));
      setAllowCommonNarration(voucherType.allowCommonNarration !== false);
      setPrintAfterSaving(Boolean(voucherType.printAfterSaving));
    } else {
      setName('');
      setAlias('');
      setCategory('Payment');
      setDescription('');
      setIsActive(true);

      setNumberingMethod('Automatic');
      setStartingNumber('1');
      setWidthOfNumericalPart('0');
      setPrefillWithZero(false);
      setRestartPeriodicity('Yearly');
      setPrefix('');
      setSuffix('');
      setPreventDuplicates(true);

      setAllowZeroValuedTransactions(false);
      setIsOptionalByDefault(false);
      setAllowNarrationPerLedger(false);
      setAllowCommonNarration(true);
      setPrintAfterSaving(false);
    }
  }, [isOpen, voucherType]);

  // Compute live preview of numbering format
  const computeSampleVoucherNumber = () => {
    if (numberingMethod === 'None') return '(No Numbering)';
    if (numberingMethod === 'Manual') return '(Manual input by user during entry)';

    const num = parseInt(startingNumber, 10) || 1;
    const width = parseInt(widthOfNumericalPart, 10) || 0;
    let numStr = String(num);

    if (prefillWithZero && width > numStr.length) {
      numStr = numStr.padStart(width, '0');
    }

    return `${prefix || ''}${numStr}${suffix || ''}`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Voucher type name is required.');
      setActiveTab('general');
      return;
    }

    if (!category) {
      setError('Please select a voucher category.');
      setActiveTab('general');
      return;
    }

    const payload = {
      name: name.trim(),
      alias: alias.trim(),
      category,
      description: description.trim(),
      isActive,
      numberingMethod,
      preventDuplicates,
      startingNumber: Math.max(1, parseInt(startingNumber, 10) || 1),
      widthOfNumericalPart: Math.max(0, Math.min(10, parseInt(widthOfNumericalPart, 10) || 0)),
      prefillWithZero,
      restartPeriodicity,
      prefix: prefix.trim(),
      suffix: suffix.trim(),
      allowZeroValuedTransactions,
      isOptionalByDefault,
      allowNarrationPerLedger,
      allowCommonNarration,
      printAfterSaving,
    };

    setSubmitting(true);
    try {
      let saved;
      if (isEditing) {
        const res = await updateVoucherType(companyId, voucherType._id, payload);
        saved = res.data?.voucherType || res.voucherType;
      } else {
        const res = await createVoucherType(companyId, payload);
        saved = res.data?.voucherType || res.voucherType;
      }

      if (onSaved) onSaved(saved);
      onClose();
    } catch (err) {
      setError(err.response?.data?.error?.message || err.message || 'Operation failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? `Alter Voucher Type — ${voucherType.name}` : 'Create Voucher Type'}
      maxWidth="780px"
    >
      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
        {/* Navigation Tabs */}
        <div
          style={{
            display: 'flex',
            borderBottom: '1px solid #e2e8f0',
            backgroundColor: '#f8fafc',
            padding: '0 1.5rem',
            gap: '1rem',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            style={{
              padding: '0.85rem 0.5rem',
              fontSize: '0.875rem',
              fontWeight: activeTab === 'general' ? 700 : 500,
              color: activeTab === 'general' ? '#2563eb' : '#64748b',
              borderBottom: activeTab === 'general' ? '2.5px solid #2563eb' : '2.5px solid transparent',
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <FileText size={16} /> General Identity
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('numbering')}
            style={{
              padding: '0.85rem 0.5rem',
              fontSize: '0.875rem',
              fontWeight: activeTab === 'numbering' ? 700 : 500,
              color: activeTab === 'numbering' ? '#2563eb' : '#64748b',
              borderBottom: activeTab === 'numbering' ? '2.5px solid #2563eb' : '2.5px solid transparent',
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Hash size={16} /> Numbering Configuration
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('behavior')}
            style={{
              padding: '0.85rem 0.5rem',
              fontSize: '0.875rem',
              fontWeight: activeTab === 'behavior' ? 700 : 500,
              color: activeTab === 'behavior' ? '#2563eb' : '#64748b',
              borderBottom: activeTab === 'behavior' ? '2.5px solid #2563eb' : '2.5px solid transparent',
              background: 'none',
              borderTop: 'none',
              borderLeft: 'none',
              borderRight: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Sliders size={16} /> Behavior & Controls
          </button>
        </div>

        {/* Modal Body */}
        <div className="modal-body" style={{ padding: '1.5rem', overflowY: 'auto', flex: 1, minHeight: 0 }}>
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
                marginBottom: '1.25rem',
              }}
            >
              <AlertCircle size={16} />
              <span>{error}</span>
            </div>
          )}

          {/* TAB 1: GENERAL IDENTITY */}
          {activeTab === 'general' && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                columnGap: '1rem',
                rowGap: '1rem',
              }}
            >
              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Voucher Type Name <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., GST Tax Invoice, Petty Cash, Export Sales"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isEditing && voucherType?.isSystem}
                  required
                  autoFocus
                />
                {isEditing && voucherType?.isSystem && (
                  <div style={{ fontSize: '0.75rem', color: '#1d4ed8', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Shield size={13} /> Standard Predefined Voucher Type (Name and category are protected against alteration)
                  </div>
                )}
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Alias / Abbreviation
                </label>
                <input
                  type="text"
                  className="form-input"
                  placeholder="e.g., GST-INV, PC-PAY"
                  value={alias}
                  onChange={(e) => setAlias(e.target.value)}
                />
              </div>

              <div className="form-group" style={{ marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Voucher Category (Type of Voucher) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <select
                  className="form-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  disabled={isEditing && voucherType?.isSystem}
                  style={{ height: '40px' }}
                >
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>
                  Controls the fundamental accounting effect (debits/credits) and ledger behavior.
                </div>
              </div>

              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                  Description / Remarks
                </label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  placeholder="Optional operational purpose or internal guidelines for this voucher type"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  style={{ minHeight: '80px' }}
                />
              </div>

              <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <span>Active Voucher Type</span>
                  </label>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 3 }}>
                    Inactive voucher types are hidden from voucher entry menus while preserving historical transactions.
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: NUMBERING CONFIGURATION */}
          {activeTab === 'numbering' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Live Preview Banner */}
              <div
                style={{
                  padding: '1rem 1.25rem',
                  backgroundColor: '#eff6ff',
                  border: '1.5px solid #bfdbfe',
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#1e40af', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Numbering Format Preview
                  </div>
                  <div style={{ fontSize: '1.2rem', fontWeight: 700, color: '#1e3a8a', fontFamily: 'monospace', marginTop: 2 }}>
                    {computeSampleVoucherNumber()}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#2563eb', fontSize: '0.8rem', fontWeight: 600 }}>
                  <CheckCircle2 size={16} />
                  <span>Standard Numbering Pattern</span>
                </div>
              </div>

              {/* Numbering Form Grid */}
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
                  <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                    Method of Voucher Numbering <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select
                    className="form-select"
                    value={numberingMethod}
                    onChange={(e) => setNumberingMethod(e.target.value)}
                    style={{ height: '40px' }}
                  >
                    {NUMBERING_METHODS.map((m) => (
                      <option key={m.value} value={m.value}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>

                {numberingMethod !== 'None' && numberingMethod !== 'Manual' && (
                  <>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Starting Number
                      </label>
                      <input
                        type="number"
                        min="1"
                        className="form-input"
                        placeholder="1"
                        value={startingNumber}
                        onChange={(e) => setStartingNumber(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Restart Periodicity
                      </label>
                      <select
                        className="form-select"
                        value={restartPeriodicity}
                        onChange={(e) => setRestartPeriodicity(e.target.value)}
                        style={{ height: '40px' }}
                      >
                        {RESTART_PERIODICITIES.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Width of Numerical Part (0 for dynamic)
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="10"
                        className="form-input"
                        placeholder="e.g. 4 for 0001"
                        value={widthOfNumericalPart}
                        onChange={(e) => setWidthOfNumericalPart(e.target.value)}
                      />
                    </div>

                    <div className="form-group" style={{ marginBottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Prefill with Zero?
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: '40px' }}>
                        <input
                          type="checkbox"
                          id="prefillWithZero"
                          checked={prefillWithZero}
                          onChange={(e) => setPrefillWithZero(e.target.checked)}
                          style={{ width: 18, height: 18, cursor: 'pointer' }}
                        />
                        <label htmlFor="prefillWithZero" style={{ fontSize: '0.875rem', color: '#334155', cursor: 'pointer' }}>
                          Yes, pad with leading zeros
                        </label>
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Prefix Details
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., INV/26-27/, PAY/"
                        value={prefix}
                        onChange={(e) => setPrefix(e.target.value)}
                      />
                      <div style={{ fontSize: '0.725rem', color: '#64748b', marginTop: 4 }}>
                        Text prefixed before numerical voucher number
                      </div>
                    </div>

                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label className="form-label" style={{ fontWeight: 600, marginBottom: '0.375rem', display: 'block' }}>
                        Suffix Details
                      </label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="e.g., /MUM, /DEL"
                        value={suffix}
                        onChange={(e) => setSuffix(e.target.value)}
                      />
                      <div style={{ fontSize: '0.725rem', color: '#64748b', marginTop: 4 }}>
                        Text suffixed after numerical voucher number
                      </div>
                    </div>
                  </>
                )}

                <div className="form-group" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
                  <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={preventDuplicates}
                        onChange={(e) => setPreventDuplicates(e.target.checked)}
                        style={{ width: 16, height: 16 }}
                      />
                      <span>Prevent Duplicate Voucher Numbers</span>
                    </label>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 3 }}>
                      Strictly blocks creating or saving a voucher with an existing voucher number within this company and voucher type scope.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: BEHAVIOR & CONTROLS */}
          {activeTab === 'behavior' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem',
                padding: '1.25rem',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={allowZeroValuedTransactions}
                    onChange={(e) => setAllowZeroValuedTransactions(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span>Allow Zero-Valued Transactions</span>
                </label>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 3 }}>
                  Feature allowing saving vouchers with zero amount (e.g. warranty replacements, free samples, nil adjustment entries).
                </div>
              </div>

              <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={isOptionalByDefault}
                    onChange={(e) => setIsOptionalByDefault(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span>Make 'Optional' as Default</span>
                </label>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 3 }}>
                  Marks new vouchers of this type as provisional/optional by default until explicitly finalized.
                </div>
              </div>

              <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={allowNarrationPerLedger}
                    onChange={(e) => setAllowNarrationPerLedger(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span>Provide Narration for each Ledger in Voucher</span>
                </label>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 3 }}>
                  Enables entering individual remarks/notes on every debit/credit line item within the voucher.
                </div>
              </div>

              <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={allowCommonNarration}
                    onChange={(e) => setAllowCommonNarration(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span>Provide Common Narration</span>
                </label>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 3 }}>
                  Provides a global narration field summarizing the entire accounting voucher transaction.
                </div>
              </div>

              <div style={{ padding: '0.85rem 1rem', backgroundColor: '#f8fafc', borderRadius: 6, border: '1px solid #e2e8f0' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={printAfterSaving}
                    onChange={(e) => setPrintAfterSaving(e.target.checked)}
                    style={{ width: 16, height: 16 }}
                  />
                  <span>Print Voucher after Saving</span>
                </label>
                <div style={{ fontSize: '0.75rem', color: '#64748b', marginLeft: '1.6rem', marginTop: 3 }}>
                  Automatically triggers print or PDF invoice preview dialog immediately upon transaction post.
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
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
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Saving...' : isEditing ? 'Save Changes' : 'Create Voucher Type'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
