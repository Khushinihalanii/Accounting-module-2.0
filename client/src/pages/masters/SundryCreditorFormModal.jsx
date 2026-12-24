import React, { useEffect, useMemo, useState } from 'react';
import { X, Lock, ChevronLeft, ChevronRight, Check, Search, Loader2 } from 'lucide-react';
import sundryCreditorsApi from '../../api/sundryCreditors.js';
import { getCountryOptions, getStateOptions, getDistrictOptions } from '../../utils/geoMaster.js';

const STEPS = [
  { id: 1, title: 'Account & Statutory', subtitle: 'Type, Code & PAN' },
  { id: 2, title: 'Tax & MSME', subtitle: 'GST & Udyam' },
  { id: 3, title: 'Address & Contact', subtitle: 'Location & Mobile' },
  { id: 4, title: 'Bank Details', subtitle: 'IFSC & Branch' },
  { id: 5, title: 'Accounting & Tax', subtitle: 'TDS, GL & Bill Alloc' },
];

const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]{1}$/;
const AADHAAR_REGEX = /^\d{12}$/;
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const UDYAM_REGEX = /^UDYAM-[A-Z]{2}-\d{2}-\d{7}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MOBILE_REGEX = /^[6-9]\d{9}$/;
const INDIAN_PIN_REGEX = /^[1-9][0-9]{5}$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const EMPTY_FORM = {
  accountType: 'Creditor',
  partyType: '',
  accountSubType: '',
  accountCode: '',
  accountName: '',
  fatherName: '',
  husbandName: '',
  dateOfBirth: '',
  pan: '',
  aadhaarNumber: '',
  gstType: '',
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
  bankAccountName: '',
  bankAccountNumber: '',
  bankIfscCode: '',
  bankBranch: '',
  tdsApplicable: 'No',
  tdsConfigurationId: '',
  tdsSection: '',
  profileMapping: '',
  generalLedgerId: '',
  billAllocationMethod: '',
};

function toDateInput(v) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export default function SundryCreditorFormModal({ isOpen, onClose, companyId, initialData = null, onSaved }) {
  const isEdit = Boolean(initialData?._id);
  const [step, setStep] = useState(1);
  const [form, setForm] = useState(EMPTY_FORM);
  const [options, setOptions] = useState({
    partyTypes: [],
    accountSubTypes: [],
    gstTypes: [],
    gstRequiredTypes: ['Regular', 'Composition'],
    msmeStatuses: [],
    profileMappings: [],
    billAllocationMethods: [],
    ledgers: [],
    tdsSections: [],
  });
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [saving, setSaving] = useState(false);
  const [ifscLoading, setIfscLoading] = useState(false);
  const [ifscMsg, setIfscMsg] = useState('');

  const countryOptions = useMemo(() => getCountryOptions(), []);
  const stateOptions = useMemo(() => getStateOptions(form.country), [form.country]);
  const districtOptions = useMemo(() => getDistrictOptions(form.country, form.state), [form.country, form.state]);
  const gstRequired = useMemo(() => (options.gstRequiredTypes || []).includes(form.gstType), [options.gstRequiredTypes, form.gstType]);

  useEffect(() => {
    if (!isOpen || !companyId) return;
    setStep(1);
    setErrors({});
    setSubmitError('');
    setIfscMsg('');

    let active = true;
    sundryCreditorsApi.getOptions(companyId)
      .then((res) => {
        if (!active) return;
        const p = res?.data || res || {};
        setOptions({
          partyTypes: Array.isArray(p.partyTypes) ? p.partyTypes : [],
          accountSubTypes: Array.isArray(p.accountSubTypes) ? p.accountSubTypes : [],
          gstTypes: Array.isArray(p.gstTypes) ? p.gstTypes : [],
          gstRequiredTypes: Array.isArray(p.gstRequiredTypes) ? p.gstRequiredTypes : ['Regular', 'Composition'],
          msmeStatuses: Array.isArray(p.msmeStatuses) ? p.msmeStatuses : [],
          profileMappings: Array.isArray(p.profileMappings) ? p.profileMappings : [],
          billAllocationMethods: Array.isArray(p.billAllocationMethods) ? p.billAllocationMethods : [],
          ledgers: Array.isArray(p.ledgers) ? p.ledgers : [],
          tdsSections: Array.isArray(p.tdsSections) ? p.tdsSections : [],
        });
      })
      .catch(() => {});

    if (initialData?._id) {
      setForm({
        accountType: 'Creditor',
        partyType: initialData.partyType || '',
        accountSubType: initialData.accountSubType || '',
        accountCode: initialData.accountCode || '',
        accountName: initialData.accountName || '',
        fatherName: initialData.fatherName || '',
        husbandName: initialData.husbandName || '',
        dateOfBirth: toDateInput(initialData.dateOfBirth),
        pan: initialData.pan || '',
        aadhaarNumber: initialData.aadhaarNumber || '',
        gstType: initialData.gstType || '',
        gstin: initialData.gstin || '',
        msmeRegistered: initialData.msmeRegistered ? 'Yes' : 'No',
        msmeStatus: initialData.msmeStatus || '',
        msmeUdyamNumber: initialData.msmeUdyamNumber || '',
        address: initialData.address || '',
        country: initialData.country || 'India',
        state: initialData.state || '',
        district: initialData.district || '',
        pinCode: initialData.pinCode || '',
        contactPerson: initialData.contactPerson || '',
        mobile: initialData.mobile || '',
        email: initialData.email || '',
        bankAccountName: initialData.bankAccountName || '',
        bankAccountNumber: initialData.bankAccountNumber || '',
        bankIfscCode: initialData.bankIfscCode || '',
        bankBranch: initialData.bankBranch || '',
        tdsApplicable: initialData.tdsApplicable ? 'Yes' : 'No',
        tdsConfigurationId: (initialData.tdsConfigurationId && typeof initialData.tdsConfigurationId === 'object'
          ? initialData.tdsConfigurationId._id
          : initialData.tdsConfigurationId) || '',
        tdsSection: initialData.tdsSection || '',
        profileMapping: initialData.profileMapping || '',
        generalLedgerId: (initialData.generalLedgerId && typeof initialData.generalLedgerId === 'object'
          ? initialData.generalLedgerId._id
          : initialData.generalLedgerId) || '',
        billAllocationMethod: initialData.billAllocationMethod || '',
      });
    } else {
      setForm(EMPTY_FORM);
      sundryCreditorsApi.getNextCode(companyId)
        .then((res) => {
          if (!active) return;
          const code = res?.data?.nextAccountCode || res?.nextAccountCode || '';
          setForm((prev) => ({ ...prev, accountCode: code }));
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [isOpen, companyId, initialData]);

  if (!isOpen) return null;

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleLookupIfsc = async () => {
    const code = String(form.bankIfscCode || '').trim().toUpperCase();
    if (!IFSC_REGEX.test(code)) {
      setErrors((prev) => ({ ...prev, bankIfscCode: 'Enter a valid 11-character IFSC code.' }));
      return;
    }
    setIfscLoading(true);
    setIfscMsg('');
    try {
      const res = await sundryCreditorsApi.lookupIfsc(companyId, code);
      const d = res?.data || res || {};
      const branchLabel = [d.bankName, d.branch].filter(Boolean).join(' - ') || d.branch || '';
      setForm((prev) => ({ ...prev, bankIfscCode: code, bankBranch: branchLabel }));
      setIfscMsg(branchLabel ? `Auto-filled: ${branchLabel}` : 'IFSC verified.');
    } catch (err) {
      setIfscMsg(err?.response?.data?.message || err?.message || 'IFSC lookup unavailable — you may enter Bank Branch manually.');
    } finally {
      setIfscLoading(false);
    }
  };

  const validateStep = (s) => {
    const e = {};
    const isIndia = String(form.country || 'India').trim().toLowerCase() === 'india';

    if (s === 1) {
      if (!form.partyType) e.partyType = 'Party Type is required.';
      if (!form.accountSubType) e.accountSubType = 'Account Sub Type is required.';
      if (!form.accountName.trim()) e.accountName = 'Account Name is required.';
      if (!form.pan.trim()) e.pan = 'PAN Number is required.';
      else if (!PAN_REGEX.test(form.pan.trim().toUpperCase())) e.pan = 'Invalid PAN format (e.g. ABCDE1234F).';
      if (form.aadhaarNumber.trim() && !AADHAAR_REGEX.test(form.aadhaarNumber.trim())) e.aadhaarNumber = 'Aadhaar must be 12 digits.';
    }
    if (s === 2) {
      if (!form.gstType) e.gstType = 'GST Type is required.';
      else if (gstRequired) {
        if (!form.gstin.trim()) e.gstin = `GST Number is required for "${form.gstType}".`;
        else if (!GSTIN_REGEX.test(form.gstin.trim().toUpperCase())) e.gstin = 'Invalid 15-character GSTIN format.';
      }
      if (form.msmeRegistered === 'Yes') {
        if (!form.msmeStatus) e.msmeStatus = 'MSME Status is required.';
        if (!form.msmeUdyamNumber.trim()) e.msmeUdyamNumber = 'MSME Udyam Number is required.';
        else if (!UDYAM_REGEX.test(form.msmeUdyamNumber.trim().toUpperCase())) {
          e.msmeUdyamNumber = 'Expected format: UDYAM-XX-00-0000000.';
        }
      }
    }
    if (s === 3) {
      if (!form.address.trim()) e.address = 'Address is required.';
      if (!form.country.trim()) e.country = 'Country is required.';
      if (!form.state.trim()) e.state = 'State Name is required.';
      if (!form.district.trim()) e.district = 'District Name is required.';
      if (!form.pinCode.trim()) e.pinCode = 'PIN Code is required.';
      else if (isIndia && !INDIAN_PIN_REGEX.test(form.pinCode.trim())) e.pinCode = 'Enter a valid 6-digit Indian PIN Code.';
      if (!form.mobile.trim()) e.mobile = 'Mobile Number is required.';
      else if (isIndia && !MOBILE_REGEX.test(form.mobile.trim())) e.mobile = 'Enter a valid 10-digit Indian mobile number.';
      if (form.email.trim() && !EMAIL_REGEX.test(form.email.trim())) e.email = 'Enter a valid email address.';
    }
    if (s === 4) {
      if (!form.bankAccountName.trim()) e.bankAccountName = 'Bank Account Name is required.';
      if (!form.bankAccountNumber.trim()) e.bankAccountNumber = 'Bank Account Number is required.';
      if (!form.bankIfscCode.trim()) e.bankIfscCode = 'Bank IFSC Code is required.';
      else if (!IFSC_REGEX.test(form.bankIfscCode.trim().toUpperCase())) {
        e.bankIfscCode = 'Invalid IFSC format (e.g. SBIN0001234).';
      }
    }
    if (s === 5) {
      if (form.tdsApplicable === 'Yes' && !form.tdsConfigurationId && !form.tdsSection) {
        e.tdsSection = 'TDS Under Section is required when TDS Applicable is Yes.';
      }
      if (!form.profileMapping) e.profileMapping = 'Profile Mapping is required.';
      if (!form.generalLedgerId) e.generalLedgerId = 'General Ledger is required.';
      if (!form.billAllocationMethod) e.billAllocationMethod = 'Bill Allocation Method is required.';
    }

    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const handleNext = () => {
    if (validateStep(step)) setStep((s) => Math.min(5, s + 1));
  };

  const handlePrev = () => setStep((s) => Math.max(1, s - 1));

  const handleSubmit = async (e) => {
    e.preventDefault();
    for (let s = 1; s <= 5; s++) {
      if (!validateStep(s)) {
        setStep(s);
        return;
      }
    }
    setSaving(true);
    setSubmitError('');
    try {
      const payload = {
        ...form,
        pan: form.pan.trim().toUpperCase(),
        gstin: gstRequired ? form.gstin.trim().toUpperCase() : '',
        msmeRegistered: form.msmeRegistered === 'Yes',
        msmeStatus: form.msmeRegistered === 'Yes' ? form.msmeStatus : '',
        msmeUdyamNumber: form.msmeRegistered === 'Yes' ? form.msmeUdyamNumber.trim().toUpperCase() : '',
        bankIfscCode: form.bankIfscCode.trim().toUpperCase(),
        dateOfBirth: form.dateOfBirth || null,
        tdsApplicable: form.tdsApplicable === 'Yes',
        tdsConfigurationId: form.tdsApplicable === 'Yes' ? form.tdsConfigurationId || null : null,
        tdsSection: form.tdsApplicable === 'Yes' ? form.tdsSection : '',
      };
      if (isEdit) {
        await sundryCreditorsApi.update(companyId, initialData._id, payload);
      } else {
        await sundryCreditorsApi.create(companyId, payload);
      }
      if (onSaved) onSaved();
      onClose();
    } catch (err) {
      const details = err?.response?.data?.details || err?.details;
      if (details && typeof details === 'object') setErrors(details);
      setSubmitError(err?.response?.data?.message || err?.message || 'Failed to save Sundry Creditor Profile.');
    } finally {
      setSaving(false);
    }
  };

  const errTxt = (k) => (errors[k] ? <div style={{ color: '#dc2626', fontSize: '0.72rem', marginTop: '3px' }}>{errors[k]}</div> : null);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '880px', width: '96%', maxHeight: '92vh', display: 'flex', flexDirection: 'column', padding: 0, overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 22px', borderBottom: '1px solid #e2e8f0' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.12rem', fontWeight: 700, color: '#0f172a' }}>
              {isEdit ? `Edit Sundry Creditor — ${initialData.accountCode}` : 'Add Sundry Creditor Profile'}
            </h3>
            <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>Step {step} of {STEPS.length}: {STEPS[step - 1].title}</p>
          </div>
          <button type="button" className="btn btn-icon" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px', padding: '12px 22px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
          {STEPS.map((st) => {
            const done = step > st.id;
            const active = step === st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => { if (st.id < step || validateStep(step)) setStep(st.id); }}
                style={{
                  display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', borderRadius: '8px',
                  border: active ? '1.5px solid #2563eb' : '1px solid #e2e8f0',
                  background: active ? '#eff6ff' : done ? '#f0fdf4' : '#ffffff',
                  cursor: 'pointer', textAlign: 'left',
                }}
              >
                <span style={{
                  width: '22px', height: '22px', borderRadius: '999px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '0.72rem', fontWeight: 700, flexShrink: 0,
                  background: active ? '#2563eb' : done ? '#16a34a' : '#e2e8f0',
                  color: active || done ? '#ffffff' : '#475569',
                }}>
                  {done ? <Check size={12} /> : st.id}
                </span>
                <span style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{st.title}</div>
                  <div style={{ fontSize: '0.66rem', color: '#64748b', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{st.subtitle}</div>
                </span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ padding: '18px 22px', overflowY: 'auto', flex: 1 }}>
            {submitError && (
              <div style={{ marginBottom: '12px', padding: '10px 12px', borderRadius: '8px', background: '#fef2f2', border: '1px solid #fecaca', color: '#991b1b', fontSize: '0.82rem' }}>
                {submitError}
              </div>
            )}

            {step === 1 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div>
                  <label className="form-label">Account Type <Lock size={11} /></label>
                  <input className="form-input" value="Creditor" readOnly disabled style={{ backgroundColor: '#f1f5f9', fontWeight: 600 }} />
                </div>
                <div>
                  <label className="form-label">Party Type *</label>
                  <select className="form-input" value={form.partyType} onChange={(e) => setField('partyType', e.target.value)}>
                    <option value="">Select Party Type</option>
                    {options.partyTypes.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                  {errTxt('partyType')}
                </div>
                <div>
                  <label className="form-label">Account Sub Type *</label>
                  <select className="form-input" value={form.accountSubType} onChange={(e) => setField('accountSubType', e.target.value)}>
                    <option value="">Select Sub Type</option>
                    {options.accountSubTypes.map((p) => <option key={p} value={p}>{p}</option>)}
                  </select>
                  {errTxt('accountSubType')}
                </div>
                <div>
                  <label className="form-label">Account Code <Lock size={11} /></label>
                  <input className="form-input" value={form.accountCode || 'Auto-generated'} readOnly disabled style={{ backgroundColor: '#f1f5f9', fontWeight: 600 }} />
                </div>
                <div>
                  <label className="form-label">Account Name *</label>
                  <input className="form-input" value={form.accountName} onChange={(e) => setField('accountName', e.target.value)} placeholder="Enter Sundry Creditor account name" />
                  {errTxt('accountName')}
                </div>
                <div>
                  <label className="form-label">Father Name</label>
                  <input className="form-input" value={form.fatherName} onChange={(e) => setField('fatherName', e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="form-label">Husband Name</label>
                  <input className="form-input" value={form.husbandName} onChange={(e) => setField('husbandName', e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="form-label">Date of Birth</label>
                  <input className="form-input" type="date" value={form.dateOfBirth} onChange={(e) => setField('dateOfBirth', e.target.value)} />
                  {errTxt('dateOfBirth')}
                </div>
                <div>
                  <label className="form-label">PAN Number *</label>
                  <input className="form-input" maxLength={10} value={form.pan} onChange={(e) => setField('pan', e.target.value.toUpperCase())} placeholder="ABCDE1234F" />
                  {errTxt('pan')}
                </div>
                <div>
                  <label className="form-label">Aadhaar Number</label>
                  <input className="form-input" maxLength={12} value={form.aadhaarNumber} onChange={(e) => setField('aadhaarNumber', e.target.value.replace(/\D/g, ''))} placeholder="12-digit Aadhaar (optional)" />
                  {errTxt('aadhaarNumber')}
                </div>
              </div>
            )}

            {step === 2 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div>
                  <label className="form-label">GST Type *</label>
                  <select
                    className="form-input"
                    value={form.gstType}
                    onChange={(e) => {
                      const val = e.target.value;
                      const req = (options.gstRequiredTypes || []).includes(val);
                      setForm((prev) => ({ ...prev, gstType: val, gstin: req ? prev.gstin : '' }));
                      setErrors((prev) => { const n = { ...prev }; delete n.gstType; delete n.gstin; return n; });
                    }}
                  >
                    <option value="">Select GST Type</option>
                    {options.gstTypes.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                  {errTxt('gstType')}
                </div>

                {gstRequired && (
                  <div>
                    <label className="form-label">GST Number *</label>
                    <input className="form-input" maxLength={15} value={form.gstin} onChange={(e) => setField('gstin', e.target.value.toUpperCase())} placeholder="15-character GSTIN" />
                    {errTxt('gstin')}
                  </div>
                )}

                <div>
                  <label className="form-label">MSME Registered *</label>
                  <select
                    className="form-input"
                    value={form.msmeRegistered}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        msmeRegistered: val,
                        msmeStatus: val === 'Yes' ? prev.msmeStatus : '',
                        msmeUdyamNumber: val === 'Yes' ? prev.msmeUdyamNumber : '',
                      }));
                      setErrors((prev) => { const n = { ...prev }; delete n.msmeStatus; delete n.msmeUdyamNumber; return n; });
                    }}
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>

                {form.msmeRegistered === 'Yes' && (
                  <>
                    <div>
                      <label className="form-label">MSME Status *</label>
                      <select className="form-input" value={form.msmeStatus} onChange={(e) => setField('msmeStatus', e.target.value)}>
                        <option value="">Select MSME Status</option>
                        {options.msmeStatuses.map((m) => <option key={m} value={m}>{m}</option>)}
                      </select>
                      {errTxt('msmeStatus')}
                    </div>
                    <div>
                      <label className="form-label">MSME Udyam Number *</label>
                      <input className="form-input" maxLength={19} value={form.msmeUdyamNumber} onChange={(e) => setField('msmeUdyamNumber', e.target.value.toUpperCase())} placeholder="UDYAM-MP-01-0001234" />
                      {errTxt('msmeUdyamNumber')}
                    </div>
                  </>
                )}
              </div>
            )}

            {step === 3 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div style={{ gridColumn: '1 / -1' }}>
                  <label className="form-label">Address *</label>
                  <textarea className="form-input" rows={2} value={form.address} onChange={(e) => setField('address', e.target.value)} placeholder="Plot/Shop, Street, Locality" />
                  {errTxt('address')}
                </div>
                <div>
                  <label className="form-label">Country *</label>
                  <select className="form-input" value={form.country} onChange={(e) => setForm((p) => ({ ...p, country: e.target.value, state: '', district: '' }))}>
                    {countryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                  {errTxt('country')}
                </div>
                <div>
                  <label className="form-label">State Name *</label>
                  <select className="form-input" value={form.state} onChange={(e) => setForm((p) => ({ ...p, state: e.target.value, district: '' }))}>
                    <option value="">Select State</option>
                    {stateOptions.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  {errTxt('state')}
                </div>
                <div>
                  <label className="form-label">District Name *</label>
                  {districtOptions.length > 0 ? (
                    <select className="form-input" value={form.district} onChange={(e) => setField('district', e.target.value)}>
                      <option value="">Select District</option>
                      {districtOptions.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  ) : (
                    <input className="form-input" value={form.district} onChange={(e) => setField('district', e.target.value)} placeholder="Enter District" />
                  )}
                  {errTxt('district')}
                </div>
                <div>
                  <label className="form-label">PIN Code *</label>
                  <input className="form-input" maxLength={10} value={form.pinCode} onChange={(e) => setField('pinCode', e.target.value)} placeholder="e.g. 462001" />
                  {errTxt('pinCode')}
                </div>
                <div>
                  <label className="form-label">Contact Person Name</label>
                  <input className="form-input" value={form.contactPerson} onChange={(e) => setField('contactPerson', e.target.value)} placeholder="Optional" />
                </div>
                <div>
                  <label className="form-label">Mobile Number *</label>
                  <input className="form-input" maxLength={10} value={form.mobile} onChange={(e) => setField('mobile', e.target.value.replace(/\D/g, ''))} placeholder="10-digit mobile" />
                  {errTxt('mobile')}
                </div>
                <div>
                  <label className="form-label">Email ID</label>
                  <input className="form-input" type="email" value={form.email} onChange={(e) => setField('email', e.target.value)} placeholder="Optional" />
                  {errTxt('email')}
                </div>
              </div>
            )}

            {step === 4 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div>
                  <label className="form-label">Bank Account Name *</label>
                  <input className="form-input" value={form.bankAccountName} onChange={(e) => setField('bankAccountName', e.target.value)} placeholder="Account holder name" />
                  {errTxt('bankAccountName')}
                </div>
                <div>
                  <label className="form-label">Bank Account Number *</label>
                  <input className="form-input" value={form.bankAccountNumber} onChange={(e) => setField('bankAccountNumber', e.target.value)} placeholder="Account number" />
                  {errTxt('bankAccountNumber')}
                </div>
                <div>
                  <label className="form-label">Bank IFSC Code *</label>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input className="form-input" maxLength={11} value={form.bankIfscCode} onChange={(e) => setField('bankIfscCode', e.target.value.toUpperCase())} placeholder="SBIN0001234" />
                    <button type="button" className="btn btn-secondary" onClick={handleLookupIfsc} disabled={ifscLoading} title="Lookup IFSC">
                      {ifscLoading ? <Loader2 size={14} className="spin" /> : <Search size={14} />}
                    </button>
                  </div>
                  {errTxt('bankIfscCode')}
                  {ifscMsg && <div style={{ fontSize: '0.72rem', color: '#475569', marginTop: '3px' }}>{ifscMsg}</div>}
                </div>
                <div>
                  <label className="form-label">Bank Branch (Auto-filled)</label>
                  <input className="form-input" value={form.bankBranch} onChange={(e) => setField('bankBranch', e.target.value)} placeholder="Auto-filled via IFSC or manual" />
                </div>
              </div>
            )}

            {step === 5 && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '14px' }}>
                <div>
                  <label className="form-label">TDS Applicable *</label>
                  <select
                    className="form-input"
                    value={form.tdsApplicable}
                    onChange={(e) => {
                      const val = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        tdsApplicable: val,
                        tdsConfigurationId: val === 'Yes' ? prev.tdsConfigurationId : '',
                        tdsSection: val === 'Yes' ? prev.tdsSection : '',
                      }));
                      setErrors((prev) => { const n = { ...prev }; delete n.tdsSection; return n; });
                    }}
                  >
                    <option value="No">No</option>
                    <option value="Yes">Yes</option>
                  </select>
                </div>

                {form.tdsApplicable === 'Yes' && (
                  <div>
                    <label className="form-label">TDS Under Section *</label>
                    <select
                      className="form-input"
                      value={form.tdsConfigurationId}
                      onChange={(e) => {
                        const selected = options.tdsSections.find((t) => t._id === e.target.value);
                        setForm((prev) => ({
                          ...prev,
                          tdsConfigurationId: e.target.value,
                          tdsSection: selected ? (selected.tdsNature || selected.ruleName || '') : '',
                        }));
                        setErrors((prev) => { const n = { ...prev }; delete n.tdsSection; return n; });
                      }}
                    >
                      <option value="">Select TDS Section</option>
                      {options.tdsSections.map((t) => (
                        <option key={t._id} value={t._id}>
                          {t.tdsNature || t.ruleName}{t.tdsPercentage ? ` (${t.tdsPercentage}%)` : ''}
                        </option>
                      ))}
                    </select>
                    {errTxt('tdsSection')}
                  </div>
                )}

                <div>
                  <label className="form-label">Profile Mapping *</label>
                  <select className="form-input" value={form.profileMapping} onChange={(e) => setField('profileMapping', e.target.value)}>
                    <option value="">Select Profile Mapping</option>
                    {options.profileMappings.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                  {errTxt('profileMapping')}
                </div>

                <div>
                  <label className="form-label">General Ledger *</label>
                  <select className="form-input" value={form.generalLedgerId} onChange={(e) => setField('generalLedgerId', e.target.value)}>
                    <option value="">Select General Ledger</option>
                    {options.ledgers.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name}{l.code ? ` (${l.code})` : ''}{l.group?.name ? ` — ${l.group.name}` : ''}
                      </option>
                    ))}
                  </select>
                  {errTxt('generalLedgerId')}
                </div>

                <div>
                  <label className="form-label">Bill Allocation Method *</label>
                  <select className="form-input" value={form.billAllocationMethod} onChange={(e) => setField('billAllocationMethod', e.target.value)}>
                    <option value="">Select Method</option>
                    {options.billAllocationMethods.map((m) => <option key={m} value={m}>{m}</option>)}
                  </select>
                  {errTxt('billAllocationMethod')}
                </div>
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 22px', borderTop: '1px solid #e2e8f0', background: '#f8fafc' }}>
            <button type="button" className="btn btn-secondary" onClick={handlePrev} disabled={step === 1}>
              <ChevronLeft size={15} /> Previous
            </button>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="button" className="btn btn-secondary" onClick={onClose}>Cancel</button>
              {step < 5 ? (
                <button type="button" className="btn btn-primary" onClick={handleNext}>
                  Next <ChevronRight size={15} />
                </button>
              ) : (
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : isEdit ? 'Update Sundry Creditor' : 'Submit Sundry Creditor'}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
