import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Modal from '../../components/common/Modal.jsx';
import { useCompany } from '../../context/CompanyContext.jsx';
import { vendorsApi } from '../../api/vendors.js';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';
import { useSyncNotification } from '../../context/NotificationContext.jsx';
import {
  validateBankAccountName,
  validateBankAccountNumber,
  validateBankName,
} from '../../utils/bankValidation.js';
import { AlertCircle, Check, Eye, EyeOff, Lock, Search } from 'lucide-react';
import PartyLedgerField from './PartyLedgerField.jsx';
import { getOwnPartyLedger } from '../../utils/partyLedger.js';

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const GST_REQUIRED = new Set(['Regular', 'Composition']);

const STEPS = [
  { id: 1, title: 'Basic Info', subtitle: 'Code & identity' },
  { id: 2, title: 'Tax & MSME', subtitle: 'GST & Udyam' },
  { id: 3, title: 'Address', subtitle: 'Geo & PIN' },
  { id: 4, title: 'Contact', subtitle: 'Mobile & email' },
  { id: 5, title: 'Bank Details', subtitle: 'IFSC auto-fill' },
  { id: 6, title: 'Accounting & Review', subtitle: 'TDS & mapping' },
];

const EMPTY_FORM = {
  accountType: 'Supplier',
  supplierCategory: 'Feed Supplier',
  accountingCode: '',
  vendorName: '',
  fatherName: '',
  husbandName: '',
  dateOfBirth: '',
  pan: '',
  aadhaarNumber: '',
  gstRegistrationType: 'Unregistered',
  gstin: '',
  msmeRegistered: 'No',
  msmeStatus: '',
  msmeUdyamNumber: '',
  address: '',
  country: 'India',
  state: '',
  district: '',
  pinCode: '',
  contactPerson: '',
  mobile: '',
  email: '',
  accountHolderName: '',
  accountNumber: '',
  ifscCode: '',
  bankName: '',
  bankBranch: '',
  tdsApplicable: 'No',
  tdsSection: '',
  mappedLedgerIds: [],
  linkedLedgerId: '',
  mappedStockCategoryIds: [],
  mappedStockItemIds: [],
  billAllocationMethod: '',
};

function toDateInput(v) {
  if (!v) return '';
  try { return new Date(v).toISOString().slice(0, 10); } catch { return ''; }
}
function toIds(arr) {
  if (!Array.isArray(arr)) return [];
  return arr.map((x) => (x && typeof x === 'object' ? String(x._id || x.id) : String(x))).filter(Boolean);
}
function Err({ msg }) {
  return msg ? <div style={{ color: '#dc2626', fontSize: '0.73rem', marginTop: '0.2rem' }}>{msg}</div> : null;
}

function MultiList({ items, selectedIds, onToggle, getLabel, emptyText }) {
  if (!items || !items.length) {
    return <div style={{ padding: '0.6rem', border: '1px dashed #cbd5e1', borderRadius: 6, fontSize: '0.78rem', color: '#64748b' }}>{emptyText}</div>;
  }
  return (
    <div style={{ maxHeight: 130, overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: 6, padding: '0.4rem', display: 'flex', flexDirection: 'column', gap: '0.2rem', backgroundColor: '#fff' }}>
      {items.map((it) => {
        const id = String(it._id || it.id);
        const checked = selectedIds.includes(id);
        return (
          <label key={id} style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.79rem', cursor: 'pointer', padding: '0.18rem 0.3rem', borderRadius: 4, backgroundColor: checked ? '#eff6ff' : 'transparent' }}>
            <input type="checkbox" checked={checked} onChange={() => onToggle(id)} />
            <span>{getLabel(it)}</span>
          </label>
        );
      })}
    </div>
  );
}

export default function VendorFormModal({ isOpen, onClose, companyId, initialVendor = null, vendor = null, onSuccess }) {
  const { selectedCompany } = useCompany() || {};
  const activeSupplier = initialVendor || vendor;
  const isEditing = Boolean(activeSupplier?._id);
  const effectiveCompanyId = companyId || selectedCompany?._id || '';
  const ownLedger = getOwnPartyLedger(activeSupplier, 'Vendor');

  const [step, setStep] = useState(1);
  const [form, setForm] = useState(EMPTY_FORM);
  const [options, setOptions] = useState({
    ledgers: [],
    partyLedgers: [],
    stockCategories: [],
    stockItems: [],
    tdsSections: [],
    supplierCategories: ['Feed Supplier', 'Medicine & Vaccine Supplier', 'Chicks / Birds Supplier', 'Equipment Supplier', 'Packaging Supplier', 'Transport / Logistics', 'Service Provider', 'Raw Material Supplier', 'Other'],
    gstTypes: ['Regular', 'Composition', 'Consumer', 'Unregistered', 'Overseas', 'Unknown'],
    msmeStatuses: ['Micro', 'Small', 'Medium'],
    billAllocationMethods: ['New Ref', 'Agst Ref', 'Advance', 'On Account'],
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showAcct, setShowAcct] = useState(false);
  const [ifscLoading, setIfscLoading] = useState(false);
  const [ifscMsg, setIfscMsg] = useState({ type: '', text: '' });

  useSyncNotification(submitError || null, 'error', 'Supplier Profile Validation');

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(form.country || 'India'), [form.country]);
  const districtOptions = useMemo(() => getDistrictOptions(form.country || 'India', form.state), [form.country, form.state]);
  const availableItems = useMemo(() => {
    if (!form.mappedStockCategoryIds.length) return [];
    const allowed = new Set(form.mappedStockCategoryIds);
    return options.stockItems.filter((it) => it.category && allowed.has(String(it.category)));
  }, [options.stockItems, form.mappedStockCategoryIds]);

  const loadMeta = useCallback(async () => {
    if (!effectiveCompanyId) return;
    const [optRes, codeRes] = await Promise.allSettled([
      vendorsApi.getSupplierProfileOptions(effectiveCompanyId),
      !isEditing ? vendorsApi.getNextAccountingCode(effectiveCompanyId) : Promise.resolve(null),
    ]);
    if (optRes.status === 'fulfilled') {
      const d = optRes.value?.data || optRes.value || {};
      setOptions((prev) => ({
        ledgers: d.ledgers || [],
        partyLedgers: d.partyLedgers || [],
        stockCategories: d.stockCategories || [],
        stockItems: d.stockItems || [],
        tdsSections: d.tdsSections || [],
        supplierCategories: d.supplierCategories || prev.supplierCategories,
        gstTypes: d.gstTypes || prev.gstTypes,
        msmeStatuses: d.msmeStatuses || prev.msmeStatuses,
        billAllocationMethods: d.billAllocationMethods || prev.billAllocationMethods,
      }));
    }
    if (!isEditing && codeRes.status === 'fulfilled' && codeRes.value) {
      const nextCode = codeRes.value?.nextAccountingCode || codeRes.value?.data?.nextAccountingCode || '';
      if (nextCode) setForm((prev) => ({ ...prev, accountingCode: nextCode }));
    }
  }, [effectiveCompanyId, isEditing]);

  useEffect(() => {
    if (!isOpen) return;
    setStep(1);
    setErrors({});
    setSubmitError('');
    setIfscMsg({ type: '', text: '' });

    if (activeSupplier) {
      const ledgers = toIds(activeSupplier.mappedLedgerIds);
      const primary = activeSupplier.linkedLedgerId ? String(activeSupplier.linkedLedgerId?._id || activeSupplier.linkedLedgerId) : '';
      const merged = ledgers.length ? ledgers : primary ? [primary] : [];
      setForm({
        accountType: 'Supplier',
        supplierCategory: activeSupplier.supplierCategory || 'Feed Supplier',
        accountingCode: activeSupplier.accountingCode || '',
        vendorName: activeSupplier.vendorName || '',
        fatherName: activeSupplier.fatherName || '',
        husbandName: activeSupplier.husbandName || '',
        dateOfBirth: toDateInput(activeSupplier.dateOfBirth),
        pan: activeSupplier.pan || '',
        aadhaarNumber: activeSupplier.aadhaarNumber || '',
        gstRegistrationType: activeSupplier.gstRegistrationType || 'Unregistered',
        gstin: activeSupplier.gstin || '',
        msmeRegistered: activeSupplier.msmeRegistered ? 'Yes' : 'No',
        msmeStatus: activeSupplier.msmeStatus === 'Not Applicable' ? '' : activeSupplier.msmeStatus || '',
        msmeUdyamNumber: activeSupplier.msmeUdyamNumber || '',
        address: activeSupplier.address || '',
        country: activeSupplier.country || 'India',
        state: activeSupplier.state || '',
        district: activeSupplier.district || activeSupplier.city || '',
        pinCode: activeSupplier.pinCode || '',
        contactPerson: activeSupplier.contactPerson || '',
        mobile: activeSupplier.mobile || '',
        email: activeSupplier.email || '',
        accountHolderName: activeSupplier.accountHolderName || '',
        accountNumber: activeSupplier.accountNumber || '',
        ifscCode: activeSupplier.ifscCode || '',
        bankName: activeSupplier.bankName || '',
        bankBranch: activeSupplier.bankBranch || '',
        tdsApplicable: activeSupplier.tdsApplicable ? 'Yes' : 'No',
        tdsSection: activeSupplier.tdsSection || '',
        mappedLedgerIds: merged,
        linkedLedgerId: '',
        mappedStockCategoryIds: toIds(activeSupplier.mappedStockCategoryIds),
        mappedStockItemIds: toIds(activeSupplier.mappedStockItemIds),
        billAllocationMethod: activeSupplier.billAllocationMethod || '',
      });
    } else {
      setForm(EMPTY_FORM);
    }
    loadMeta();
  }, [isOpen, activeSupplier, loadMeta]);

  const setField = (key, value) => {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      if (key === 'country') { next.state = ''; next.district = ''; }
      if (key === 'state') { next.district = ''; }
      if (key === 'msmeRegistered' && value === 'No') { next.msmeStatus = ''; next.msmeUdyamNumber = ''; }
      if (key === 'tdsApplicable' && value === 'No') { next.tdsSection = ''; }
      return next;
    });
    setErrors((prev) => {
      const nextErr = { ...prev };
      if (key === 'accountHolderName') {
        const msg = validateBankAccountName(value, { required: true });
        if (msg) nextErr.accountHolderName = msg; else delete nextErr.accountHolderName;
      } else if (key === 'accountNumber') {
        const msg = validateBankAccountNumber(value, { required: true });
        if (msg) nextErr.accountNumber = msg; else delete nextErr.accountNumber;
      } else if (key === 'bankName') {
        const msg = validateBankName(value, { required: false });
        if (msg) nextErr.bankName = msg; else delete nextErr.bankName;
      } else {
        if (!prev[key]) return prev;
        delete nextErr[key];
      }
      return nextErr;
    });
    setSubmitError('');
  };

  const handleBankBlur = (key) => {
    const val = form[key];
    let msg = '';
    if (key === 'accountHolderName') msg = validateBankAccountName(val, { required: true });
    if (key === 'accountNumber') msg = validateBankAccountNumber(val, { required: true });
    if (key === 'bankName') msg = validateBankName(val, { required: false });
    setErrors((prev) => {
      const n = { ...prev };
      if (msg) n[key] = msg; else delete n[key];
      return n;
    });
  };

  const toggleMulti = (field, id) => {
    setForm((prev) => {
      const updated = prev[field].includes(id) ? prev[field].filter((x) => x !== id) : [...prev[field], id];
      const next = { ...prev, [field]: updated };
      if (field === 'mappedStockCategoryIds') {
        const allowed = new Set(updated);
        const validIds = new Set(options.stockItems.filter((it) => it.category && allowed.has(String(it.category))).map((it) => String(it._id)));
        next.mappedStockItemIds = prev.mappedStockItemIds.filter((iid) => validIds.has(iid));
      }
      return next;
    });
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const n = { ...prev }; delete n[field]; return n;
    });
  };

  const handleIfscLookup = async () => {
    const code = form.ifscCode.trim().toUpperCase();
    if (!IFSC_REGEX.test(code)) {
      setIfscMsg({ type: 'error', text: 'Enter a valid 11-character IFSC code.' });
      return;
    }
    setIfscLoading(true);
    setIfscMsg({ type: '', text: '' });
    try {
      const res = await vendorsApi.lookupIfsc(effectiveCompanyId, code);
      const d = res?.data || res;
      setForm((prev) => ({ ...prev, ifscCode: d?.ifsc || code, bankName: d?.bankName || prev.bankName, bankBranch: d?.bankBranch || prev.bankBranch }));
      setIfscMsg({ type: 'success', text: `Verified: ${d?.bankName || 'Bank'} — ${d?.bankBranch || 'Branch'}` });
    } catch (err) {
      setIfscMsg({ type: 'warning', text: err?.message || 'IFSC lookup unavailable. Enter Bank Name & Branch manually.' });
    } finally {
      setIfscLoading(false);
    }
  };

  const validateStep = (s) => {
    const e = {};
    if (s === 1) {
      if (!form.supplierCategory) e.supplierCategory = 'Supplier Category is required.';
      if (!form.vendorName.trim()) e.vendorName = 'AC Name is required.';
      if (!form.pan.trim()) e.pan = 'PAN Number is required.';
      else if (!PAN_REGEX.test(form.pan.trim().toUpperCase())) e.pan = 'PAN must follow ABCDE1234F format.';
      if (form.aadhaarNumber && !AADHAAR_REGEX.test(form.aadhaarNumber.trim())) e.aadhaarNumber = 'Aadhaar must be 12 numeric digits.';
    }
    if (s === 2) {
      if (!form.gstRegistrationType) e.gstRegistrationType = 'GST Type is required.';
      if (GST_REQUIRED.has(form.gstRegistrationType) && !form.gstin.trim()) e.gstin = 'GST Number is required for this GST Type.';
      else if (form.gstin && !GSTIN_REGEX.test(form.gstin.trim().toUpperCase())) e.gstin = 'Invalid 15-character GSTIN.';
      if (form.msmeRegistered === 'Yes') {
        if (!form.msmeStatus) e.msmeStatus = 'MSME Status is required.';
        if (!form.msmeUdyamNumber.trim()) e.msmeUdyamNumber = 'MSME Udyam Number is required.';
      }
    }
    if (s === 3) {
      if (!form.address.trim()) e.address = 'Address is required.';
      if (!form.country.trim()) e.country = 'Country is required.';
      if (!form.state.trim()) e.state = 'State Name is required.';
      if (!form.district.trim()) e.district = 'District is required.';
      if (!form.pinCode.trim()) e.pinCode = 'PIN Code is required.';
      else if (form.country.toLowerCase() === 'india' && !INDIAN_PIN_REGEX.test(form.pinCode.trim())) e.pinCode = 'PIN must be 6 digits.';
    }
    if (s === 4) {
      if (!form.mobile.trim()) e.mobile = 'Mobile Number is required.';
      else if (!MOBILE_REGEX.test(form.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.';
      if (form.email && !EMAIL_REGEX.test(form.email.trim())) e.email = 'Invalid email format.';
    }
    if (s === 5) {
      const holderErr = validateBankAccountName(form.accountHolderName, { required: true });
      if (holderErr) e.accountHolderName = holderErr;
      const numErr = validateBankAccountNumber(form.accountNumber, { required: true });
      if (numErr) e.accountNumber = numErr;
      const bNameErr = validateBankName(form.bankName, { required: false });
      if (bNameErr) e.bankName = bNameErr;
      if (!form.ifscCode.trim()) e.ifscCode = 'Bank IFSC is required.';
      else if (!IFSC_REGEX.test(form.ifscCode.trim().toUpperCase())) e.ifscCode = 'Invalid IFSC format.';
    }
    if (s === 6) {
      if (form.tdsApplicable === 'Yes' && !form.tdsSection) e.tdsSection = 'Select TDS Section.';
      if (!form.mappedLedgerIds.length) e.mappedLedgerIds = 'Select at least one General Ledger.';
      if (!form.mappedStockCategoryIds.length) e.mappedStockCategoryIds = 'Select at least one Stock Category.';
      if (!form.mappedStockItemIds.length) e.mappedStockItemIds = 'Select at least one Stock Item.';
      if (!form.billAllocationMethod) e.billAllocationMethod = 'Bill Allocation Method is required.';
    }
    setErrors((prev) => ({ ...prev, ...e }));
    if (Object.keys(e).length) { setSubmitError(Object.values(e)[0]); return false; }
    setSubmitError('');
    return true;
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (submitting) return;
    for (let s = 1; s <= 6; s++) {
      if (!validateStep(s)) { setStep(s); return; }
    }
    setSubmitting(true);
    setSubmitError('');
    try {
      const payload = {
        ...form,
        pan: form.pan.trim().toUpperCase(),
        gstin: form.gstin.trim().toUpperCase(),
        ifscCode: form.ifscCode.trim().toUpperCase(),
        msmeRegistered: form.msmeRegistered === 'Yes',
        msmeStatus: form.msmeRegistered === 'Yes' ? form.msmeStatus : 'Not Applicable',
        msmeUdyamNumber: form.msmeRegistered === 'Yes' ? form.msmeUdyamNumber.trim().toUpperCase() : '',
        tdsApplicable: form.tdsApplicable === 'Yes',
        tdsSection: form.tdsApplicable === 'Yes' ? form.tdsSection : '',
        linkedLedgerId: form.linkedLedgerId || null,
      };
      const res = isEditing
        ? await vendorsApi.updateSupplierProfile(effectiveCompanyId, activeSupplier._id, payload)
        : await vendorsApi.createSupplierProfile(effectiveCompanyId, payload);
      onSuccess?.(res?.data || res);
      onClose();
    } catch (err) {
      if (err?.details?.fieldErrors) setErrors(err.details.fieldErrors);
      setSubmitError(err?.message || 'Failed to save Supplier Profile.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Modal isOpen={isOpen} onClose={() => !submitting && onClose()} title={isEditing ? `Edit Supplier Profile — ${activeSupplier?.vendorName || ''}` : 'Add Supplier Profile'} maxWidth="940px" style={{ display: 'flex', flexDirection: 'column', maxHeight: 'min(92vh, calc(100vh - 2rem))' }}>
      <form onSubmit={handleSubmit} noValidate style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', padding: '0.75rem 1.25rem', borderBottom: '1px solid #e2e8f0', backgroundColor: '#f8fafc', overflowX: 'auto', flexShrink: 0 }}>
          {STEPS.map((st, idx) => {
            const active = step === st.id;
            const done = step > st.id;
            return (
              <React.Fragment key={st.id}>
                <button type="button" onClick={() => (st.id <= step || validateStep(step)) && setStep(st.id)} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', padding: '0.32rem 0.55rem', borderRadius: 8, border: active ? '1px solid #bfdbfe' : '1px solid transparent', backgroundColor: active ? '#eff6ff' : 'transparent', cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0 }}>
                  <span style={{ width: 22, height: 22, borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.72rem', fontWeight: 700, backgroundColor: active ? '#2563eb' : done ? '#dbeafe' : '#e2e8f0', color: active ? '#fff' : done ? '#1d4ed8' : '#475569' }}>
                    {done ? <Check size={12} /> : st.id}
                  </span>
                  <span style={{ textAlign: 'left' }}>
                    <span style={{ display: 'block', fontSize: '0.74rem', fontWeight: active ? 700 : 600, color: active ? '#1d4ed8' : '#334155' }}>{st.title}</span>
                    <span style={{ display: 'block', fontSize: '0.63rem', color: '#64748b' }}>{st.subtitle}</span>
                  </span>
                </button>
                {idx < STEPS.length - 1 && <span style={{ flex: 1, minWidth: 8, height: 2, backgroundColor: done ? '#60a5fa' : '#e2e8f0' }} />}
              </React.Fragment>
            );
          })}
        </div>

        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '1.2rem 1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {submitError && (
            <div style={{ padding: '0.65rem 0.9rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', borderRadius: 6, color: '#b91c1c', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <AlertCircle size={15} /> <span>{submitError}</span>
            </div>
          )}

          {step === 1 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <div><label className="form-label">Account Type <Lock size={11} /></label><input className="form-input" value="Supplier" readOnly disabled style={{ backgroundColor: '#f1f5f9' }} /></div>
              <div>
                <label className="form-label">Supplier Category <span style={{ color: '#dc2626' }}>*</span></label>
                <select className="form-input" value={form.supplierCategory} onChange={(e) => setField('supplierCategory', e.target.value)}>
                  {options.supplierCategories.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <Err msg={errors.supplierCategory} />
              </div>
              <div><label className="form-label">AC Code <Lock size={11} /></label><input className="form-input" value={form.accountingCode || 'Auto-generated'} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontFamily: 'monospace', fontWeight: 600 }} /></div>
              <div><label className="form-label">AC Name <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" value={form.vendorName} onChange={(e) => setField('vendorName', e.target.value)} placeholder="Supplier Name" /><Err msg={errors.vendorName} /></div>
              <div><label className="form-label">Father&apos;s Name</label><input className="form-input" value={form.fatherName} onChange={(e) => setField('fatherName', e.target.value)} placeholder="Optional" /></div>
              <div><label className="form-label">Husband&apos;s Name</label><input className="form-input" value={form.husbandName} onChange={(e) => setField('husbandName', e.target.value)} placeholder="Optional" /></div>
              <div><label className="form-label">Date of Birth</label><input type="date" className="form-input" value={form.dateOfBirth} onChange={(e) => setField('dateOfBirth', e.target.value)} /></div>
              <div><label className="form-label">PAN Number <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" value={form.pan} onChange={(e) => setField('pan', e.target.value.toUpperCase().slice(0, 10))} placeholder="ABCDE1234F" style={{ fontFamily: 'monospace' }} /><Err msg={errors.pan} /></div>
              <div><label className="form-label">Aadhaar Number</label><input className="form-input" inputMode="numeric" value={form.aadhaarNumber} onChange={(e) => setField('aadhaarNumber', e.target.value.replace(/\D/g, '').slice(0, 12))} placeholder="12-digit optional" style={{ fontFamily: 'monospace' }} /><Err msg={errors.aadhaarNumber} /></div>
            </div>
          )}

          {step === 2 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <div>
                <label className="form-label">GST Type <span style={{ color: '#dc2626' }}>*</span></label>
                <select className="form-input" value={form.gstRegistrationType} onChange={(e) => setField('gstRegistrationType', e.target.value)}>
                  {options.gstTypes.map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
                <Err msg={errors.gstRegistrationType} />
              </div>
              <div>
                <label className="form-label">GST Number {GST_REQUIRED.has(form.gstRegistrationType) && <span style={{ color: '#dc2626' }}>*</span>}</label>
                <input className="form-input" value={form.gstin} onChange={(e) => setField('gstin', e.target.value.toUpperCase().slice(0, 15))} placeholder="15-char GSTIN" style={{ fontFamily: 'monospace' }} />
                <Err msg={errors.gstin} />
              </div>
              <div>
                <label className="form-label">MSME Registered <span style={{ color: '#dc2626' }}>*</span></label>
                <select className="form-input" value={form.msmeRegistered} onChange={(e) => setField('msmeRegistered', e.target.value)}>
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>
              {form.msmeRegistered === 'Yes' && (
                <>
                  <div>
                    <label className="form-label">MSME Status <span style={{ color: '#dc2626' }}>*</span></label>
                    <select className="form-input" value={form.msmeStatus} onChange={(e) => setField('msmeStatus', e.target.value)}>
                      <option value="">Select Status</option>
                      {options.msmeStatuses.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                    <Err msg={errors.msmeStatus} />
                  </div>
                  <div>
                    <label className="form-label">MSME Udyam Number <span style={{ color: '#dc2626' }}>*</span></label>
                    <input className="form-input" value={form.msmeUdyamNumber} onChange={(e) => setField('msmeUdyamNumber', e.target.value.toUpperCase())} placeholder="UDYAM-MP-XX-XXXXXXX" style={{ fontFamily: 'monospace' }} />
                    <Err msg={errors.msmeUdyamNumber} />
                  </div>
                </>
              )}
            </div>
          )}

          {step === 3 && (
            <>
              <div><label className="form-label">Address <span style={{ color: '#dc2626' }}>*</span></label><textarea rows={2} className="form-input" value={form.address} onChange={(e) => setField('address', e.target.value)} placeholder="Complete supplier address" /><Err msg={errors.address} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div><label className="form-label">Country <span style={{ color: '#dc2626' }}>*</span></label><select className="form-input" value={form.country} onChange={(e) => setField('country', e.target.value)}>{countryOptions.map((c) => <option key={c} value={c}>{c}</option>)}</select><Err msg={errors.country} /></div>
                <div><label className="form-label">State Name <span style={{ color: '#dc2626' }}>*</span></label><select className="form-input" value={form.state} onChange={(e) => setField('state', e.target.value)}><option value="">Select State</option>{stateOptions.map((s) => <option key={s} value={s}>{s}</option>)}</select><Err msg={errors.state} /></div>
                <div><label className="form-label">District <span style={{ color: '#dc2626' }}>*</span></label><input list="sup-district-list" className="form-input" value={form.district} onChange={(e) => setField('district', e.target.value)} placeholder="Select or enter District" /><datalist id="sup-district-list">{districtOptions.map((d) => <option key={d} value={d} />)}</datalist><Err msg={errors.district} /></div>
                <div><label className="form-label">PIN Code <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" inputMode="numeric" value={form.pinCode} onChange={(e) => setField('pinCode', e.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="6-digit PIN" /><Err msg={errors.pinCode} /></div>
              </div>
            </>
          )}

          {step === 4 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <div><label className="form-label">Contact Person Name</label><input className="form-input" value={form.contactPerson} onChange={(e) => setField('contactPerson', e.target.value)} placeholder="Optional" /></div>
              <div><label className="form-label">Mobile Number <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" inputMode="numeric" value={form.mobile} onChange={(e) => setField('mobile', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="10-digit mobile" /><Err msg={errors.mobile} /></div>
              <div><label className="form-label">Email ID</label><input type="email" className="form-input" value={form.email} onChange={(e) => setField('email', e.target.value)} placeholder="Optional" /><Err msg={errors.email} /></div>
            </div>
          )}

          {step === 5 && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.85rem' }}>
              <div><label className="form-label">Bank Account Name <span style={{ color: '#dc2626' }}>*</span></label><input className="form-input" value={form.accountHolderName} onChange={(e) => setField('accountHolderName', e.target.value)} onBlur={() => handleBankBlur('accountHolderName')} placeholder="Account holder name" /><Err msg={errors.accountHolderName} /></div>
              <div>
                <label className="form-label">Bank Account Number <span style={{ color: '#dc2626' }}>*</span></label>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <input type={showAcct ? 'text' : 'password'} inputMode="numeric" className="form-input" value={form.accountNumber} onChange={(e) => setField('accountNumber', e.target.value)} onBlur={() => handleBankBlur('accountNumber')} placeholder="6–18 digit account number" style={{ fontFamily: 'monospace', flex: 1 }} />
                  <button type="button" className="btn btn-secondary" style={{ padding: '0 0.5rem' }} onClick={() => setShowAcct((v) => !v)}>{showAcct ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                </div>
                <Err msg={errors.accountNumber} />
              </div>
              <div>
                <label className="form-label">Bank IFSC <span style={{ color: '#dc2626' }}>*</span></label>
                <div style={{ display: 'flex', gap: '0.3rem' }}>
                  <input className="form-input" value={form.ifscCode} onChange={(e) => { setField('ifscCode', e.target.value.toUpperCase().slice(0, 11)); setIfscMsg({ type: '', text: '' }); }} placeholder="SBIN0001234" style={{ fontFamily: 'monospace', flex: 1 }} />
                  <button type="button" className="btn btn-secondary" onClick={handleIfscLookup} disabled={ifscLoading} style={{ padding: '0 0.6rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}><Search size={13} /> {ifscLoading ? '...' : 'Verify'}</button>
                </div>
                <Err msg={errors.ifscCode} />
                {ifscMsg.text && <div style={{ fontSize: '0.72rem', marginTop: '0.2rem', color: ifscMsg.type === 'success' ? '#16a34a' : ifscMsg.type === 'error' ? '#dc2626' : '#b45309' }}>{ifscMsg.text}</div>}
              </div>
              <div><label className="form-label">Bank Name</label><input className="form-input" value={form.bankName} onChange={(e) => setField('bankName', e.target.value)} onBlur={() => handleBankBlur('bankName')} placeholder="Auto-filled or manual" /><Err msg={errors.bankName} /></div>
              <div><label className="form-label">Bank Branch</label><input className="form-input" value={form.bankBranch} onChange={(e) => setField('bankBranch', e.target.value)} placeholder="Auto-filled or manual" /></div>
            </div>
          )}

          {step === 6 && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">TDS Applicable <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.tdsApplicable} onChange={(e) => setField('tdsApplicable', e.target.value)}>
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>
                {form.tdsApplicable === 'Yes' && (
                  <div>
                    <label className="form-label">TDS Under Section <span style={{ color: '#dc2626' }}>*</span></label>
                    <select className="form-input" value={form.tdsSection} onChange={(e) => setField('tdsSection', e.target.value)}>
                      <option value="">Select TDS Section</option>
                      {options.tdsSections.map((t) => <option key={t._id} value={t.tdsNature}>{t.tdsNature} — {t.ruleName} ({t.tdsPercentage}%)</option>)}
                    </select>
                    <Err msg={errors.tdsSection} />
                  </div>
                )}
                <div>
                  <label className="form-label">Bill Allocation Method <span style={{ color: '#dc2626' }}>*</span></label>
                  <select className="form-input" value={form.billAllocationMethod} onChange={(e) => setField('billAllocationMethod', e.target.value)}>
                    <option value="">Select Method</option>
                    {options.billAllocationMethods.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                  <Err msg={errors.billAllocationMethod} />
                </div>
                <PartyLedgerField ownLedger={ownLedger} ledgers={options.partyLedgers} groupName="Sundry Creditors" value={form.linkedLedgerId} onChange={(id) => setField('linkedLedgerId', id)} error={errors.linkedLedgerId} />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '0.85rem' }}>
                <div>
                  <label className="form-label">Profile Mapping — General Ledger <span style={{ color: '#dc2626' }}>*</span></label>
                  <MultiList items={options.ledgers} selectedIds={form.mappedLedgerIds} onToggle={(id) => toggleMulti('mappedLedgerIds', id)} getLabel={(l) => `${l.name}${l.code ? ` (${l.code})` : ''}`} emptyText="No General Ledgers found." />
                  <Err msg={errors.mappedLedgerIds} />
                </div>
                <div>
                  <label className="form-label">Profile Mapping — Stock Category <span style={{ color: '#dc2626' }}>*</span></label>
                  <MultiList items={options.stockCategories} selectedIds={form.mappedStockCategoryIds} onToggle={(id) => toggleMulti('mappedStockCategoryIds', id)} getLabel={(c) => `${c.name}${c.code ? ` (${c.code})` : ''}`} emptyText="No Stock Categories found." />
                  <Err msg={errors.mappedStockCategoryIds} />
                </div>
                <div>
                  <label className="form-label">Profile Mapping — Stock Item <span style={{ color: '#dc2626' }}>*</span></label>
                  <MultiList items={availableItems} selectedIds={form.mappedStockItemIds} onToggle={(id) => toggleMulti('mappedStockItemIds', id)} getLabel={(i) => `${i.name}${i.code ? ` (${i.code})` : ''}`} emptyText={form.mappedStockCategoryIds.length ? 'No Stock Items in selected categories.' : 'Select a Stock Category first.'} />
                  <Err msg={errors.mappedStockItemIds} />
                </div>
              </div>

              <div style={{ padding: '0.75rem 0.9rem', borderRadius: 8, backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.78rem', color: '#334155' }}>
                <strong>Review Summary:</strong> {form.vendorName || '—'} ({form.supplierCategory}) · GST: {form.gstRegistrationType}{form.gstin ? ` (${form.gstin})` : ''} · MSME: {form.msmeRegistered} · {form.district || '—'}, {form.state || '—'} · Mobile: {form.mobile || '—'} · Bank: {form.ifscCode || '—'}
              </div>
            </>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.85rem 1.5rem', borderTop: '1px solid #e2e8f0', backgroundColor: '#f8fafc', flexShrink: 0 }}>
          <span style={{ fontSize: '0.78rem', color: '#64748b' }}>Step {step} of {STEPS.length}</span>
          <div style={{ display: 'inline-flex', gap: '0.55rem' }}>
            <button type="button" className="btn btn-secondary" disabled={submitting} onClick={onClose}>Cancel</button>
            {step > 1 && <button type="button" className="btn btn-secondary" disabled={submitting} onClick={() => { setSubmitError(''); setStep((s) => s - 1); }}>Previous</button>}
            {step < STEPS.length ? (
              <button type="button" className="btn btn-primary" onClick={() => validateStep(step) && setStep((s) => s + 1)}>Next</button>
            ) : (
              <button type="submit" className="btn btn-primary" disabled={submitting}>{submitting ? 'Saving...' : isEditing ? 'Update Supplier Profile' : 'Save Supplier Profile'}</button>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}
